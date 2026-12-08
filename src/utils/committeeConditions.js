import { applyConditionGroups, normalizeConditionGroups } from './conditionGroups.js';
import { sanitizeRuleCondition } from './ruleConditions.js';
import { evaluateRule } from './rules.js';
import { getRiskWeightKey } from './risk.js';

// Conditions propres aux comités de validation : en plus des conditions « réponse » et
// « comparaison de dates » des règles, une condition peut porter sur ce que l'analyse a produit
// — une règle déclenchée, les risques identifiés, les équipes impliquées. Elles vivent dans les
// mêmes groupes (ET entre groupes, ET/OU dans un groupe), ce qui permet d'écrire « la réponse à
// la question 1 est X ET au moins 4 équipes sont impliquées ». Elles n'existent que pour les
// comités : une règle ne peut pas dépendre des règles déclenchées, l'analyse n'existe qu'après.
export const COMMITTEE_CONDITION_TYPES = ['question', 'timing', 'rule', 'risk', 'teams'];

export const COMMITTEE_NUMBER_OPERATORS = ['gte', 'gt', 'equals', 'lte', 'lt'];
export const RULE_CONDITION_OPERATORS = ['triggered', 'not_triggered'];
export const TEAM_CONDITION_OPERATORS = ['includes', 'not_includes'];
export const RISK_CONDITION_METRICS = ['score', 'count'];
export const RISK_CONDITION_LEVELS = ['', 'low', 'medium', 'high'];
export const TEAM_CONDITION_METRICS = ['count', 'team'];

const sanitizeText = (value) => (typeof value === 'string' ? value.trim() : '');

const sanitizeNumberValue = (value) => {
  if (value === undefined || value === null || value === '') {
    return '';
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : '';
};

const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

export const sanitizeCommitteeCondition = (condition = {}) => {
  const type = condition?.type;

  if (type === 'rule') {
    return {
      type: 'rule',
      ruleId: sanitizeText(condition.ruleId),
      operator: pick(condition.operator, RULE_CONDITION_OPERATORS, 'triggered')
    };
  }

  if (type === 'risk') {
    return {
      type: 'risk',
      metric: pick(condition.metric, RISK_CONDITION_METRICS, 'score'),
      level: pick(condition.level, RISK_CONDITION_LEVELS, ''),
      operator: pick(condition.operator, COMMITTEE_NUMBER_OPERATORS, 'gte'),
      value: sanitizeNumberValue(condition.value)
    };
  }

  if (type === 'teams') {
    const metric = pick(condition.metric, TEAM_CONDITION_METRICS, 'count');
    if (metric === 'team') {
      return {
        type: 'teams',
        metric,
        operator: pick(condition.operator, TEAM_CONDITION_OPERATORS, 'includes'),
        teamId: sanitizeText(condition.teamId)
      };
    }
    return {
      type: 'teams',
      metric,
      operator: pick(condition.operator, COMMITTEE_NUMBER_OPERATORS, 'gte'),
      value: sanitizeNumberValue(condition.value)
    };
  }

  return sanitizeRuleCondition(condition);
};

export const createEmptyCommitteeCondition = (type = 'question') => {
  if (type === 'rule' || type === 'risk' || type === 'teams') {
    return sanitizeCommitteeCondition({ type });
  }
  return sanitizeRuleCondition({ type: type === 'timing' ? 'timing' : 'question' });
};

export const normalizeCommitteeConditionGroups = (entity = {}) =>
  normalizeConditionGroups(entity, sanitizeCommitteeCondition);

export const applyCommitteeConditionGroups = (entity = {}, groups = []) =>
  applyConditionGroups(entity, groups, sanitizeCommitteeCondition);

export const isAnalysisCondition = (condition) =>
  condition?.type === 'rule' || condition?.type === 'risk' || condition?.type === 'teams';

const compareNumbers = (actual, operator, expected) => {
  switch (operator) {
    case 'gt':
      return actual > expected;
    case 'equals':
      return actual === expected;
    case 'lte':
      return actual <= expected;
    case 'lt':
      return actual < expected;
    case 'gte':
    default:
      return actual >= expected;
  }
};

const getTriggeredRuleIds = (analysis) =>
  (Array.isArray(analysis?.triggeredRules) ? analysis.triggeredRules : [])
    .map((rule) => (typeof rule === 'string' ? rule : rule?.id))
    .filter((id) => typeof id === 'string' && id.length > 0);

// Les équipes impliquées sont celles que l'appelant a déjà résolues (`relevantTeams`, celles de
// l'analyse présentes dans le référentiel, comme pour le critère historique « nombre minimal
// d'équipes ») ; à défaut, celles de l'analyse.
const getInvolvedTeamIds = (context) => {
  if (Array.isArray(context?.relevantTeams)) {
    return Array.from(new Set(
      context.relevantTeams
        .map((team) => (typeof team === 'string' ? team : team?.id))
        .filter((id) => typeof id === 'string' && id.length > 0)
    ));
  }
  const analysisTeams = Array.isArray(context?.analysis?.teams) ? context.analysis.teams : [];
  return Array.from(new Set(analysisTeams.filter((id) => typeof id === 'string' && id.length > 0)));
};

export const measureRisks = (analysis, { metric = 'score', level = '' } = {}) => {
  const risks = (Array.isArray(analysis?.risks) ? analysis.risks : [])
    .filter((risk) => risk && typeof risk === 'object')
    .filter((risk) => !level || getRiskWeightKey(risk.level) === level);
  if (metric === 'count') {
    return risks.length;
  }
  return risks.reduce((total, risk) => total + (Number.isFinite(risk.weight) ? risk.weight : 0), 0);
};

// Une condition sur l'analyse encore incomplète (pas de règle, pas de seuil, pas d'équipe
// choisie) n'est jamais remplie : sinon un comité déclencherait sur tous les projets pendant
// que l'administrateur la remplit.
export const evaluateCommitteeCondition = (condition, context = {}) => {
  const sanitized = sanitizeCommitteeCondition(condition);
  const analysis = context?.analysis || {};

  if (sanitized.type === 'rule') {
    if (!sanitized.ruleId) {
      return false;
    }
    const isTriggered = getTriggeredRuleIds(analysis).includes(sanitized.ruleId);
    return sanitized.operator === 'not_triggered' ? !isTriggered : isTriggered;
  }

  if (sanitized.type === 'risk') {
    if (sanitized.value === '') {
      return false;
    }
    return compareNumbers(measureRisks(analysis, sanitized), sanitized.operator, sanitized.value);
  }

  if (sanitized.type === 'teams') {
    const teamIds = getInvolvedTeamIds(context);
    if (sanitized.metric === 'team') {
      if (!sanitized.teamId) {
        return false;
      }
      const isInvolved = teamIds.includes(sanitized.teamId);
      return sanitized.operator === 'not_includes' ? !isInvolved : isInvolved;
    }
    if (sanitized.value === '') {
      return false;
    }
    return compareNumbers(teamIds.length, sanitized.operator, sanitized.value);
  }

  return evaluateRule({ conditionGroups: [{ logic: 'all', conditions: [sanitized] }] }, context?.answers || {})
    .triggered;
};

// Même lecture que `evaluateRule` : chaque groupe doit être rempli, un groupe vide l'est.
export const evaluateCommitteeConditionGroups = (groups, context = {}) => {
  const conditionGroups = Array.isArray(groups) ? groups : [];
  return conditionGroups.every((group) => {
    const conditions = Array.isArray(group?.conditions) ? group.conditions : [];
    if (conditions.length === 0) {
      return true;
    }
    const results = conditions.map((condition) => evaluateCommitteeCondition(condition, context));
    return group.logic === 'any' ? results.some(Boolean) : results.every(Boolean);
  });
};

export const hasCommitteeConditions = (groups) =>
  (Array.isArray(groups) ? groups : []).some(
    (group) => Array.isArray(group?.conditions) && group.conditions.length > 0
  );
