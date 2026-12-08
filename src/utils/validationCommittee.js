import {
  applyCommitteeConditionGroups,
  evaluateCommitteeConditionGroups,
  hasCommitteeConditions,
  normalizeCommitteeConditionGroups
} from './committeeConditions.js';
import { SUPPORTED_LANGUAGES } from '../i18n/languages.js';

export const DEFAULT_COMMITTEE_ID = 'committee-default';

// Stocke la sélection telle quelle (un tableau vide reste vide) : c'est au moment de vérifier
// si une langue est acceptée, pas à la sauvegarde, que "rien de coché" doit se lire comme
// "toutes les langues acceptées" (voir isLanguageAcceptedBy dans translationAudit.js).
const sanitizeAcceptedLanguages = (value) =>
  Array.isArray(value) ? value.filter((code) => SUPPORTED_LANGUAGES.includes(code)) : [];

const sanitizeTextValue = (value) => (typeof value === 'string' ? value.trim() : '');

const normalizeEmails = (value) => {
  if (Array.isArray(value)) {
    return value
      .map((entry) => sanitizeTextValue(entry))
      .filter((entry) => entry.length > 0);
  }

  if (typeof value === 'string') {
    return value
      .split(/[,;\n]/)
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
  }

  return [];
};

const normalizeRuleTriggers = (value) => {
  const ruleIds = Array.isArray(value?.ruleIds)
    ? value.ruleIds.filter((id) => typeof id === 'string' && id.trim().length > 0)
    : [];
  const matchMode = value?.matchMode === 'all' ? 'all' : 'any';

  return {
    matchMode,
    ruleIds
  };
};

const normalizeRiskTriggers = (value) => {
  const rawMinRiskScore = value?.minRiskScore;
  const minRiskScore = rawMinRiskScore === null || rawMinRiskScore === undefined || rawMinRiskScore === ''
    ? null
    : Number.isFinite(Number(rawMinRiskScore))
      ? Math.max(0, Number(rawMinRiskScore))
      : null;

  return {
    minRiskScore
  };
};

const normalizeTeamTriggers = (value) => {
  const rawMinTeamsCount = value?.minTeamsCount;
  const minTeamsCount = rawMinTeamsCount === null || rawMinTeamsCount === undefined || rawMinTeamsCount === ''
    ? null
    : Number.isFinite(Number(rawMinTeamsCount))
      ? Math.max(1, Number(rawMinTeamsCount))
      : null;

  return {
    minTeamsCount
  };
};

const normalizeCommentRequirement = (value) => value !== false;

const normalizeDefaultPassageMinutes = (value) => {
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return 20;
  }
  return Math.max(10, Math.round(minutes / 5) * 5);
};

// Déclenchement à la demande du porteur : mêmes critères que le déclenchement automatique, mais
// ils disent quand le porteur a le droit de solliciter le comité, pas quand celui-ci s'impose.
// Sans critère, un comité ouvert à la demande est toujours sollicitable.
const normalizeOnDemand = (value) => {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return applyCommitteeConditionGroups(
    {
      enabled: source.enabled === true,
      ruleTriggers: normalizeRuleTriggers(source.ruleTriggers),
      riskTriggers: normalizeRiskTriggers(source.riskTriggers),
      teamTriggers: normalizeTeamTriggers(source.teamTriggers)
    },
    normalizeCommitteeConditionGroups(source)
  );
};

const normalizeCommittee = (value = {}, index = 0) => {
  const id = sanitizeTextValue(value?.id) || `committee-${index + 1}`;
  // Ne pas trim() la valeur brute ici : cette normalisation tourne à chaque frappe (via
  // updateValidationCommitteeConfig), donc trim() effacerait un espace juste tapé (espace de
  // fin toujours retiré au rendu suivant) et rendrait impossible la saisie de noms à plusieurs
  // mots. On ne retombe sur le nom par défaut que si le nom est réellement vide une fois trim.
  const rawName = typeof value?.name === 'string' ? value.name : '';
  const name = rawName.trim().length > 0 ? rawName : `Comité ${index + 1}`;
  const emails = normalizeEmails(value?.emails ?? value?.contacts);
  const conditionGroups = normalizeCommitteeConditionGroups(value);

  return applyCommitteeConditionGroups(
    {
      id,
      name,
      emails,
      commentRequired: normalizeCommentRequirement(value?.commentRequired),
      // Calendrier des séances (committeeSessions.js) : qui anime, et la durée par défaut d'un
      // passage. Le président et le co-président sont choisis parmi les membres.
      presidentEmail: sanitizeTextValue(value?.presidentEmail).toLowerCase(),
      vicePresidentEmail: sanitizeTextValue(value?.vicePresidentEmail).toLowerCase(),
      defaultPassageMinutes: normalizeDefaultPassageMinutes(value?.defaultPassageMinutes),
      acceptedLanguages: sanitizeAcceptedLanguages(value?.acceptedLanguages),
      ruleTriggers: normalizeRuleTriggers(value?.ruleTriggers),
      riskTriggers: normalizeRiskTriggers(value?.riskTriggers),
      teamTriggers: normalizeTeamTriggers(value?.teamTriggers),
      onDemand: normalizeOnDemand(value?.onDemand)
    },
    conditionGroups
  );
};

const buildDefaultCommittee = (value = {}) =>
  normalizeCommittee(
    {
      id: DEFAULT_COMMITTEE_ID,
      name: 'Comité de validation',
      ...value
    },
    0
  );

export const normalizeValidationCommitteeConfig = (value = {}) => {
  const hasCommittees = Array.isArray(value?.committees);
  const committees = hasCommittees
    ? value.committees.map((committee, index) => normalizeCommittee(committee, index))
    : [buildDefaultCommittee(value)];

  return {
    enabled: value?.enabled !== false,
    committees
  };
};

const getMinimumRiskScore = (risks) => {
  if (!Array.isArray(risks) || risks.length === 0) {
    return 0;
  }

  const weights = risks
    .map((risk) => (Number.isFinite(risk?.weight) ? risk.weight : null))
    .filter((weight) => weight !== null);

  if (weights.length === 0) {
    return 0;
  }

  return Math.min(...weights);
};

// Deux familles de critères, qui se cumulent en OU : les critères autonomes historiques (règles
// ciblées, score de risque minimal, nombre minimal d'équipes — chacun suffit à lui seul) et les
// conditions de déclenchement, qui combinent en ET/OU des réponses, des dates, des règles
// déclenchées, des risques et des équipes impliquées (committeeConditions.js).
const evaluateCommitteeTriggers = (committee, context = {}) => {
  const analysis = context?.analysis || {};
  const relevantTeams = Array.isArray(context?.relevantTeams) ? context.relevantTeams : [];
  const risks = Array.isArray(analysis?.risks) ? analysis.risks : [];
  const triggeredRuleIds = Array.isArray(analysis?.triggeredRules)
    ? analysis.triggeredRules
        .map((rule) => rule?.id)
        .filter((id) => typeof id === 'string')
    : [];
  const conditionGroups = normalizeCommitteeConditionGroups(committee);

  const triggers = [];

  if (committee.ruleTriggers.ruleIds.length > 0) {
    const ruleMatches = committee.ruleTriggers.ruleIds.map((ruleId) => triggeredRuleIds.includes(ruleId));
    triggers.push(
      ruleMatches.some(Boolean)
    );
  }

  if (committee.riskTriggers.minRiskScore !== null && committee.riskTriggers.minRiskScore !== undefined) {
    const minimumRiskScore = getMinimumRiskScore(risks);
    triggers.push(minimumRiskScore >= committee.riskTriggers.minRiskScore);
  }

  if (committee.teamTriggers.minTeamsCount) {
    triggers.push(relevantTeams.length >= committee.teamTriggers.minTeamsCount);
  }

  if (hasCommitteeConditions(conditionGroups)) {
    triggers.push(evaluateCommitteeConditionGroups(conditionGroups, context));
  }

  return { hasTriggers: triggers.length > 0, matched: triggers.some(Boolean) };
};

const shouldTriggerCommittee = (committee, context = {}) => evaluateCommitteeTriggers(committee, context).matched;

// Le porteur peut-il solliciter ce comité ? Il faut qu'il soit ouvert à la demande et que les
// critères posés pour cela, s'il y en a, soient remplis.
export const isCommitteeRequestableByOwner = (committee, context = {}) => {
  const onDemand = committee?.onDemand;
  if (!onDemand || onDemand.enabled !== true) {
    return false;
  }
  const evaluation = evaluateCommitteeTriggers(onDemand, context);
  return !evaluation.hasTriggers || evaluation.matched;
};

// Les comités que le porteur peut solliciter maintenant : ouverts à la demande, critères remplis,
// et pas déjà déclenchés (automatiquement, par un expert ou par une demande précédente).
export const getRequestableValidationCommittees = (config, context = {}) => {
  const normalized = normalizeValidationCommitteeConfig(config);
  if (!normalized.enabled) {
    return [];
  }

  const alreadyTriggeredIds = new Set(
    getTriggeredValidationCommittees(normalized, context).map((committee) => committee.id)
  );

  return normalized.committees.filter(
    (committee) => !alreadyTriggeredIds.has(committee.id) && isCommitteeRequestableByOwner(committee, context)
  );
};

export const getTriggeredValidationCommittees = (config, context = {}) => {
  const normalized = normalizeValidationCommitteeConfig(config);
  if (!normalized.enabled) {
    return [];
  }

  const forcedCommitteeIds = Array.isArray(context?.forcedCommitteeIds)
    ? context.forcedCommitteeIds.filter((id) => typeof id === 'string' && id.trim().length > 0)
    : [];

  return normalized.committees.filter(
    (committee) => forcedCommitteeIds.includes(committee.id) || shouldTriggerCommittee(committee, context)
  );
};

// Qui siège dans un comité, pour l'annoncer avant de le solliciter : le président, puis le
// co-président, puis les autres membres dans l'ordre du back-office. Un président choisi hors
// de la liste des membres reste affiché : c'est lui qui anime la séance.
export const listCommitteeParticipants = (committee) => {
  const president = typeof committee?.presidentEmail === 'string' ? committee.presidentEmail.trim().toLowerCase() : '';
  const vicePresident = typeof committee?.vicePresidentEmail === 'string'
    ? committee.vicePresidentEmail.trim().toLowerCase()
    : '';
  const members = normalizeEmails(committee?.emails ?? committee?.contacts);
  const seen = new Set();
  const participants = [];
  const push = (email, role) => {
    if (!email || seen.has(email)) {
      return;
    }
    seen.add(email);
    participants.push(role ? { email, role } : { email });
  };
  push(president, 'president');
  push(vicePresident, 'vicePresident');
  members.forEach((email) => push(email.toLowerCase(), ''));
  return participants;
};
