import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVITY_CHECK_KEY,
  PROJECT_HOLD_CANCELLED,
  PROJECT_HOLD_KEY,
  PROJECT_HOLD_STANDBY,
  PROJECT_LIFECYCLE_ABANDONED,
  PROJECT_LIFECYCLE_ACTIVE,
  getAbandonDate,
  getLastProjectActivityAt,
  getProjectHold,
  getProjectHoldHistory,
  getProjectLifecycleState,
  isActivityConfirmationAwaited,
  isActivityReminderDue,
  isProjectAbandonedForInactivity,
  isProjectOutOfCircuit,
  withActivityConfirmed,
  withActivityReminderSent,
  withProjectHold,
  withProjectResumed
} from '../src/utils/projectHold.js';

const DAY = 24 * 60 * 60 * 1000;
const SUBMITTED_AT = '2026-01-01T08:00:00.000Z';
const t0 = Date.parse(SUBMITTED_AT);

const buildProject = (answers = {}, extra = {}) => ({
  id: 'p1',
  status: 'submitted',
  submittedAt: SUBMITTED_AT,
  lastUpdated: '2026-12-01T00:00:00.000Z',
  answers,
  ...extra
});

test('standby puis réactivation : l’état part, l’historique reste', () => {
  const held = withProjectHold({ q: 1 }, { state: PROJECT_HOLD_STANDBY, by: 'Owner@Example.com', note: ' budget gelé ', at: '2026-02-01T00:00:00.000Z' });
  assert.equal(held.q, 1);
  assert.deepEqual(getProjectHold(held), { state: 'standby', at: '2026-02-01T00:00:00.000Z', by: 'owner@example.com', note: 'budget gelé' });
  assert.equal(getProjectLifecycleState(buildProject(held)), PROJECT_HOLD_STANDBY);
  assert.equal(isProjectOutOfCircuit(buildProject(held)), true);

  const resumed = withProjectResumed(held, { by: 'owner@example.com', at: '2026-03-01T00:00:00.000Z' });
  assert.equal(getProjectHold(resumed), null);
  assert.deepEqual(getProjectHoldHistory(resumed).map((entry) => `${entry.action}:${entry.state}`), ['set:standby', 'resumed:standby']);
  assert.equal(getProjectLifecycleState(buildProject(resumed)), PROJECT_LIFECYCLE_ACTIVE);
});

test('un état inconnu n’est pas enregistré, réactiver un projet actif ne change rien', () => {
  const answers = { q: 1 };
  assert.equal(withProjectHold(answers, { state: 'paused' }), answers);
  assert.equal(withProjectResumed(answers), answers);
  assert.equal(getProjectHold({ [PROJECT_HOLD_KEY]: { state: 'cancelled' } }), null);
  assert.equal(getProjectHold(withProjectHold({}, { state: PROJECT_HOLD_CANCELLED })).state, 'cancelled');
});

test('la dernière action vient des marqueurs, jamais de lastUpdated ni des relances', () => {
  const project = buildProject({
    __compliance_team_comments__: {
      teams: { quality: { statusUpdatedAt: '2026-02-01T00:00:00.000Z', claim: { reminderSentAt: '2026-06-01T00:00:00.000Z' } } }
    },
    [ACTIVITY_CHECK_KEY]: { reminderSentAt: '2026-07-01T00:00:00.000Z' }
  });
  assert.equal(getLastProjectActivityAt(project), Date.parse('2026-02-01T00:00:00.000Z'));
  assert.equal(getLastProjectActivityAt({ answers: {} }), null);
});

test('relance due après 30 jours sans action, une seule fois par période d’inactivité', () => {
  const project = buildProject();
  assert.equal(isActivityReminderDue(project, { now: t0 + 29 * DAY }), false);
  assert.equal(isActivityReminderDue(project, { now: t0 + 30 * DAY }), true);
  const reminded = buildProject(withActivityReminderSent({}, { at: new Date(t0 + 30 * DAY).toISOString() }));
  assert.equal(isActivityReminderDue(reminded, { now: t0 + 60 * DAY }), false);
});

test('pas de relance : brouillon, démo, corbeille, validé, standby', () => {
  const now = t0 + 40 * DAY;
  assert.equal(isActivityReminderDue(buildProject({}, { status: 'draft' }), { now }), false);
  assert.equal(isActivityReminderDue(buildProject({}, { isDemo: true }), { now }), false);
  assert.equal(isActivityReminderDue(buildProject(), { now, isTrashed: true }), false);
  assert.equal(isActivityReminderDue(buildProject(), { now, isValidated: true }), false);
  assert.equal(isActivityReminderDue(buildProject(withProjectHold({}, { state: PROJECT_HOLD_STANDBY, at: SUBMITTED_AT })), { now }), false);
});

test('sans réponse 15 jours après la relance : abandonné ; une confirmation lève l’abandon', () => {
  const remindedAt = t0 + 30 * DAY;
  const answers = withActivityReminderSent({}, { at: new Date(remindedAt).toISOString() });
  const project = buildProject(answers);
  assert.equal(isActivityConfirmationAwaited(project, { now: remindedAt + 14 * DAY }), true);
  assert.equal(isProjectAbandonedForInactivity(project, { now: remindedAt + 14 * DAY }), false);
  assert.equal(isProjectAbandonedForInactivity(project, { now: remindedAt + 15 * DAY }), true);
  assert.equal(getProjectLifecycleState(project, { now: remindedAt + 15 * DAY }), PROJECT_LIFECYCLE_ABANDONED);
  assert.equal(isActivityConfirmationAwaited(project, { now: remindedAt + 15 * DAY }), false);
  assert.equal(getAbandonDate(project), new Date(remindedAt + 15 * DAY).toISOString());

  const confirmed = buildProject(withActivityConfirmed(answers, { by: 'owner@example.com', at: new Date(remindedAt + 20 * DAY).toISOString() }));
  assert.equal(isProjectAbandonedForInactivity(confirmed, { now: remindedAt + 21 * DAY }), false);
  assert.equal(getProjectLifecycleState(confirmed, { now: remindedAt + 21 * DAY }), PROJECT_LIFECYCLE_ACTIVE);
  assert.equal(isActivityReminderDue(confirmed, { now: remindedAt + 49 * DAY }), false);
  assert.equal(isActivityReminderDue(confirmed, { now: remindedAt + 50 * DAY }), true);
});

test('n’importe quelle action après la relance lève aussi l’abandon', () => {
  const remindedAt = t0 + 30 * DAY;
  const project = buildProject({
    ...withActivityReminderSent({}, { at: new Date(remindedAt).toISOString() }),
    __compliance_team_comments__: { teams: { quality: { messages: [{ createdAt: new Date(remindedAt + DAY).toISOString() }] } } }
  });
  assert.equal(isProjectAbandonedForInactivity(project, { now: remindedAt + 20 * DAY }), false);
  assert.equal(isActivityConfirmationAwaited(project, { now: remindedAt + 2 * DAY }), false);
});
