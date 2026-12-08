import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyCommitteeCondition,
  evaluateCommitteeCondition,
  evaluateCommitteeConditionGroups,
  measureRisks,
  normalizeCommitteeConditionGroups,
  sanitizeCommitteeCondition
} from '../src/utils/committeeConditions.js';
import {
  getRequestableValidationCommittees,
  getTriggeredValidationCommittees,
  normalizeValidationCommitteeConfig
} from '../src/utils/validationCommittee.js';
import { normalizeRuleConditionGroups } from '../src/utils/ruleConditions.js';

const team = (id) => ({ id, name: id });

const context = (overrides = {}) => ({
  answers: {},
  analysis: { risks: [], triggeredRules: [], teams: [] },
  relevantTeams: [],
  ...overrides
});

const config = (committee) => ({ enabled: true, committees: [{ id: 'comite', name: 'Comité', ...committee }] });

const triggeredIds = (committee, ctx) =>
  getTriggeredValidationCommittees(config(committee), ctx).map((entry) => entry.id);

test('les conditions sur l’analyse survivent à la normalisation du comité (stockage, rechargement)', () => {
  const groups = [{
    logic: 'all',
    conditions: [
      { type: 'question', question: 'q1', operator: 'equals', value: 'X' },
      { type: 'teams', metric: 'count', operator: 'gte', value: '4' },
      { type: 'rule', ruleId: 'R1', operator: 'not_triggered' },
      { type: 'risk', metric: 'count', level: 'high', operator: 'gt', value: 0 }
    ]
  }];
  const normalized = normalizeValidationCommitteeConfig(config({ conditionGroups: groups }));
  const conditions = normalized.committees[0].conditionGroups[0].conditions;
  assert.deepEqual(conditions.map((condition) => condition.type), ['question', 'teams', 'rule', 'risk']);
  assert.equal(conditions[1].value, 4);
  assert.equal(conditions[2].operator, 'not_triggered');
  assert.equal(conditions[3].level, 'high');

  const again = normalizeValidationCommitteeConfig(normalized);
  assert.deepEqual(again.committees[0].conditionGroups, normalized.committees[0].conditionGroups);
});

test('les règles, elles, ne connaissent toujours pas ces conditions', () => {
  const [group] = normalizeRuleConditionGroups({ conditionGroups: [{ conditions: [{ type: 'teams', value: 4 }] }] });
  assert.equal(group.conditions[0].type, 'question');
});

test('« réponse à la question 1 = X ET au moins 4 équipes impliquées »', () => {
  const committee = {
    conditionGroups: [{
      logic: 'all',
      conditions: [
        { type: 'question', question: 'q1', operator: 'equals', value: 'X' },
        { type: 'teams', metric: 'count', operator: 'gte', value: 4 }
      ]
    }]
  };
  const fourTeams = ['a', 'b', 'c', 'd'].map(team);

  assert.deepEqual(triggeredIds(committee, context({ answers: { q1: 'X' }, relevantTeams: fourTeams })), ['comite']);
  assert.deepEqual(triggeredIds(committee, context({ answers: { q1: 'X' }, relevantTeams: fourTeams.slice(0, 3) })), []);
  assert.deepEqual(triggeredIds(committee, context({ answers: { q1: 'Y' }, relevantTeams: fourTeams })), []);
});

test('une équipe précise impliquée, ou pas', () => {
  const ctx = context({ relevantTeams: [team('legal'), team('data')] });
  assert.equal(evaluateCommitteeCondition({ type: 'teams', metric: 'team', teamId: 'legal' }, ctx), true);
  assert.equal(evaluateCommitteeCondition({ type: 'teams', metric: 'team', teamId: 'hr' }, ctx), false);
  assert.equal(
    evaluateCommitteeCondition({ type: 'teams', metric: 'team', operator: 'not_includes', teamId: 'hr' }, ctx),
    true
  );
});

test('sans `relevantTeams`, les équipes de l’analyse comptent', () => {
  const ctx = { answers: {}, analysis: { teams: ['a', 'b', 'a'] } };
  assert.equal(evaluateCommitteeCondition({ type: 'teams', operator: 'equals', value: 2 }, ctx), true);
});

test('règle déclenchée / non déclenchée', () => {
  const ctx = context({ analysis: { triggeredRules: [{ id: 'R1' }], risks: [] } });
  assert.equal(evaluateCommitteeCondition({ type: 'rule', ruleId: 'R1' }, ctx), true);
  assert.equal(evaluateCommitteeCondition({ type: 'rule', ruleId: 'R2' }, ctx), false);
  assert.equal(evaluateCommitteeCondition({ type: 'rule', ruleId: 'R2', operator: 'not_triggered' }, ctx), true);
});

test('risques identifiés : score total ou nombre, tous niveaux ou un seul', () => {
  const analysis = {
    risks: [
      { level: 'high', weight: 3 },
      { level: 'Élevé', weight: 3 },
      { level: 'medium', weight: 2 },
      { level: 'low', weight: 1 }
    ]
  };
  assert.equal(measureRisks(analysis, { metric: 'score' }), 9);
  assert.equal(measureRisks(analysis, { metric: 'count' }), 4);
  assert.equal(measureRisks(analysis, { metric: 'count', level: 'high' }), 2);
  assert.equal(measureRisks(analysis, { metric: 'score', level: 'medium' }), 2);

  const ctx = context({ analysis });
  assert.equal(evaluateCommitteeCondition({ type: 'risk', metric: 'score', operator: 'gte', value: 9 }, ctx), true);
  assert.equal(evaluateCommitteeCondition({ type: 'risk', metric: 'score', operator: 'gt', value: 9 }, ctx), false);
  assert.equal(
    evaluateCommitteeCondition({ type: 'risk', metric: 'count', level: 'high', operator: 'gte', value: 1 }, ctx),
    true
  );
  assert.equal(
    evaluateCommitteeCondition({ type: 'risk', metric: 'count', level: 'low', operator: 'lt', value: 1 }, ctx),
    false
  );
});

test('une condition sur l’analyse incomplète n’est jamais remplie', () => {
  const ctx = context({ relevantTeams: [team('a')], analysis: { triggeredRules: [{ id: 'R1' }], risks: [{ weight: 5 }] } });
  ['rule', 'risk', 'teams'].forEach((type) => {
    assert.equal(evaluateCommitteeCondition(createEmptyCommitteeCondition(type), ctx), false, type);
  });
  assert.equal(evaluateCommitteeCondition({ type: 'teams', metric: 'team', teamId: '' }, ctx), false);
  assert.deepEqual(
    triggeredIds({ conditionGroups: [{ logic: 'all', conditions: [createEmptyCommitteeCondition('teams')] }] }, ctx),
    []
  );
});

test('les groupes gardent la grammaire des règles : ET entre groupes, ET/OU dedans', () => {
  const ctx = context({
    answers: { q1: 'X' },
    relevantTeams: [team('a'), team('b')],
    analysis: { triggeredRules: [{ id: 'R1' }], risks: [{ level: 'high', weight: 3 }] }
  });
  const groups = normalizeCommitteeConditionGroups({
    conditionGroups: [
      { logic: 'any', conditions: [{ type: 'rule', ruleId: 'R9' }, { type: 'question', question: 'q1', value: 'X' }] },
      { logic: 'all', conditions: [{ type: 'risk', metric: 'count', level: 'high', value: 1 }] }
    ]
  });
  assert.equal(evaluateCommitteeConditionGroups(groups, ctx), true);
  assert.equal(
    evaluateCommitteeConditionGroups(
      [...groups, { logic: 'all', conditions: [{ type: 'teams', operator: 'gte', value: 3 }] }],
      ctx
    ),
    false
  );
});

test('les critères autonomes historiques restent en OU avec les conditions', () => {
  const committee = {
    teamTriggers: { minTeamsCount: 2 },
    conditionGroups: [{ logic: 'all', conditions: [{ type: 'rule', ruleId: 'R1' }] }]
  };
  assert.deepEqual(triggeredIds(committee, context({ relevantTeams: [team('a'), team('b')] })), ['comite']);
  assert.deepEqual(
    triggeredIds(committee, context({ analysis: { triggeredRules: [{ id: 'R1' }], risks: [] } })),
    ['comite']
  );
  assert.deepEqual(triggeredIds(committee, context()), []);
});

test('les mêmes conditions servent au déclenchement à la demande du porteur', () => {
  const committee = {
    onDemand: {
      enabled: true,
      conditionGroups: [{ logic: 'all', conditions: [{ type: 'teams', operator: 'gte', value: 2 }] }]
    }
  };
  const ids = (ctx) => getRequestableValidationCommittees(config(committee), ctx).map((entry) => entry.id);
  assert.deepEqual(ids(context({ relevantTeams: [team('a'), team('b')] })), ['comite']);
  assert.deepEqual(ids(context({ relevantTeams: [team('a')] })), []);
});

test('le type d’une condition inconnue retombe sur une condition « réponse »', () => {
  assert.equal(sanitizeCommitteeCondition({ type: 'whatever' }).type, 'question');
  assert.equal(sanitizeCommitteeCondition({ type: 'risk', metric: 'nope', operator: 'nope' }).metric, 'score');
});

test('la carte « score de risque total minimal » compare la somme des poids, pas le plus petit risque', () => {
  const committee = { riskTriggers: { minRiskScore: 3 } };
  const withRisks = (weights) => context({ analysis: { risks: weights.map((weight) => ({ level: 'low', weight })) } });

  assert.deepEqual(triggeredIds(committee, withRisks([1, 5])), ['comite']);
  assert.deepEqual(triggeredIds(committee, withRisks([1, 2])), ['comite']);
  assert.deepEqual(triggeredIds(committee, withRisks([1, 1])), []);
  assert.deepEqual(triggeredIds(committee, withRisks([])), []);
});
