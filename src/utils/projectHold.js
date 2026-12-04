import { normalizeEmail } from './normalizeEmail.js';

// Un projet envoyé peut être mis en standby ou annulé par son porteur, à tout moment. Comme les
// autres marqueurs de niveau projet, l'état vit dans les réponses (`__project_hold__`, sans
// nouvelle colonne SharePoint). Ce n'est pas la corbeille : le projet reste dans « Mes projets »
// avec son badge, garde son statut et ses avis, et le porteur peut le réactiver.
//
// À côté, une relance d'inactivité (`__activity_check__`) : après 30 jours sans aucune action
// sur un projet envoyé qui n'est ni validé, ni en standby, ni annulé, le porteur reçoit un mail
// pour confirmer d'un clic que son projet est toujours en cours. Sans réponse 15 jours plus
// tard, le projet est considéré comme abandonné. Cet abandon n'est écrit nulle part : il se
// déduit des dates, et la moindre action sur le projet le lève.
export const PROJECT_HOLD_KEY = '__project_hold__';
export const ACTIVITY_CHECK_KEY = '__activity_check__';

export const PROJECT_HOLD_STANDBY = 'standby';
export const PROJECT_HOLD_CANCELLED = 'cancelled';
const HOLD_STATES = [PROJECT_HOLD_STANDBY, PROJECT_HOLD_CANCELLED];

// État affiché d'un projet sur ce cycle de vie.
export const PROJECT_LIFECYCLE_ACTIVE = 'active';
export const PROJECT_LIFECYCLE_STANDBY = PROJECT_HOLD_STANDBY;
export const PROJECT_LIFECYCLE_CANCELLED = PROJECT_HOLD_CANCELLED;
export const PROJECT_LIFECYCLE_ABANDONED = 'abandoned';

export const INACTIVITY_REMINDER_DAYS = 30;
export const ABANDON_AFTER_REMINDER_DAYS = 15;

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_HISTORY = 20;

const toText = (value) => (typeof value === 'string' ? value.trim() : '');
const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const toTime = (value) => {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
};
const toNow = (now) => (now instanceof Date ? now.getTime() : Number.isFinite(now) ? now : Date.now());

const normalizeHistoryEntry = (entry) => (isPlainObject(entry) && toText(entry.at)
  ? {
    action: toText(entry.action),
    state: toText(entry.state),
    at: toText(entry.at),
    by: normalizeEmail(entry.by || ''),
    note: toText(entry.note)
  }
  : null);

const readHoldRaw = (answers) => (isPlainObject(answers?.[PROJECT_HOLD_KEY]) ? answers[PROJECT_HOLD_KEY] : null);

const readHistory = (raw) => (Array.isArray(raw?.history) ? raw.history : [])
  .map(normalizeHistoryEntry)
  .filter(Boolean);

export const getProjectHold = (answers) => {
  const raw = readHoldRaw(answers);
  const state = toText(raw?.state);
  if (!raw || !HOLD_STATES.includes(state) || !toText(raw.at)) {
    return null;
  }
  return {
    state,
    at: toText(raw.at),
    by: normalizeEmail(raw.by || ''),
    note: toText(raw.note)
  };
};

export const getProjectHoldHistory = (answers) => readHistory(readHoldRaw(answers));

export const isProjectOnHold = (project) => getProjectHold(project?.answers) !== null;

export const withProjectHold = (answers, { state, by = '', note = '', at = new Date().toISOString() } = {}) => {
  if (!HOLD_STATES.includes(state)) {
    return answers;
  }
  const raw = readHoldRaw(answers);
  const history = [...readHistory(raw), { action: 'set', state, at, by: normalizeEmail(by), note: toText(note) }]
    .slice(-MAX_HISTORY);
  return {
    ...(answers || {}),
    [PROJECT_HOLD_KEY]: { state, at, by: normalizeEmail(by), note: toText(note), history }
  };
};

// Réactiver garde l'historique (qui a mis en standby, quand, pourquoi) ; l'état disparaît.
export const withProjectResumed = (answers, { by = '', at = new Date().toISOString() } = {}) => {
  const current = getProjectHold(answers);
  if (!current) {
    return answers;
  }
  const raw = readHoldRaw(answers);
  const history = [...readHistory(raw), { action: 'resumed', state: current.state, at, by: normalizeEmail(by), note: '' }]
    .slice(-MAX_HISTORY);
  return { ...(answers || {}), [PROJECT_HOLD_KEY]: { history } };
};

export const getActivityCheck = (answers) => {
  const raw = isPlainObject(answers?.[ACTIVITY_CHECK_KEY]) ? answers[ACTIVITY_CHECK_KEY] : {};
  return {
    reminderSentAt: toText(raw.reminderSentAt),
    confirmedAt: toText(raw.confirmedAt),
    confirmedBy: normalizeEmail(raw.confirmedBy || '')
  };
};

export const withActivityReminderSent = (answers, { at = new Date().toISOString() } = {}) => ({
  ...(answers || {}),
  [ACTIVITY_CHECK_KEY]: { ...getActivityCheck(answers), reminderSentAt: at }
});

export const withActivityConfirmed = (answers, { by = '', at = new Date().toISOString() } = {}) => ({
  ...(answers || {}),
  [ACTIVITY_CHECK_KEY]: { ...getActivityCheck(answers), confirmedAt: at, confirmedBy: normalizeEmail(by) }
});

// Ce qui compte comme une action sur le projet : chaque date posée par quelqu'un dans les
// marqueurs du projet (envoi, mise à jour, avis, message du fil, prise en charge, réunion,
// tour de confirmation, lancement, standby, confirmation d'activité…). Pas `lastUpdated` : il
// change à chaque sauvegarde automatique, y compris celle qui enregistre la relance. Les dates
// de relance (toute propriété dont le nom contient « reminder ») ne sont pas des actions.
const ACTIVITY_MARKER_KEYS = [
  '__compliance_team_comments__',
  '__submission_history__',
  '__final_validation_round__',
  '__project_launch__',
  '__committee_requests__',
  '__compliance_manual_teams__',
  '__staged_consultation__',
  '__meeting_requests__',
  PROJECT_HOLD_KEY,
  ACTIVITY_CHECK_KEY
];

const collectTimestamps = (value, into, depth = 0) => {
  if (depth > 8 || value === null || typeof value !== 'object') {
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry) => collectTimestamps(entry, into, depth + 1));
    return;
  }
  Object.entries(value).forEach(([key, entry]) => {
    if (/reminder/i.test(key)) {
      return;
    }
    if (typeof entry === 'string' && /At$/.test(key)) {
      const time = toTime(entry);
      if (time !== null) {
        into.push(time);
      }
      return;
    }
    collectTimestamps(entry, into, depth + 1);
  });
};

export const getLastProjectActivityAt = (project) => {
  const times = [];
  const submittedAt = toTime(project?.submittedAt);
  if (submittedAt !== null) {
    times.push(submittedAt);
  }
  const answers = isPlainObject(project?.answers) ? project.answers : {};
  ACTIVITY_MARKER_KEYS.forEach((key) => collectTimestamps(answers[key], times));
  return times.length > 0 ? Math.max(...times) : null;
};

// Le projet est-il dans le périmètre de la relance ? Envoyé, ni à la corbeille, ni en standby,
// ni annulé, ni validé (`isValidated` : le verdict calculé par l'appelant, qui a les équipes).
export const isEligibleForActivityCheck = (project, { isTrashed = false, isValidated = false } = {}) => (
  project?.status === 'submitted'
  && !project?.isDemo
  && !isTrashed
  && !isValidated
  && !isProjectOnHold(project)
);

export const isActivityReminderDue = (project, { now, isTrashed = false, isValidated = false } = {}) => {
  if (!isEligibleForActivityCheck(project, { isTrashed, isValidated })) {
    return false;
  }
  const lastActivity = getLastProjectActivityAt(project);
  if (lastActivity === null) {
    return false;
  }
  const nowMs = toNow(now);
  if (nowMs - lastActivity < INACTIVITY_REMINDER_DAYS * DAY_MS) {
    return false;
  }
  const reminderSentAt = toTime(getActivityCheck(project?.answers).reminderSentAt);
  return reminderSentAt === null || reminderSentAt < lastActivity;
};

// Abandon déduit : relance envoyée, aucune action depuis, et 15 jours écoulés. Une relance
// suivie d'une action (une confirmation d'un clic suffit) ne compte plus.
export const isProjectAbandonedForInactivity = (project, { now, isTrashed = false } = {}) => {
  if (project?.status !== 'submitted' || isTrashed || isProjectOnHold(project)) {
    return false;
  }
  const reminderSentAt = toTime(getActivityCheck(project?.answers).reminderSentAt);
  if (reminderSentAt === null) {
    return false;
  }
  const lastActivity = getLastProjectActivityAt(project);
  if (lastActivity !== null && lastActivity > reminderSentAt) {
    return false;
  }
  return toNow(now) - reminderSentAt >= ABANDON_AFTER_REMINDER_DAYS * DAY_MS;
};

export const getAbandonDate = (project) => {
  const reminderSentAt = toTime(getActivityCheck(project?.answers).reminderSentAt);
  return reminderSentAt === null ? '' : new Date(reminderSentAt + ABANDON_AFTER_REMINDER_DAYS * DAY_MS).toISOString();
};

// Une relance est partie et attend la réponse du porteur (le projet n'est pas encore abandonné).
export const isActivityConfirmationAwaited = (project, { now } = {}) => {
  if (project?.status !== 'submitted' || isProjectOnHold(project)) {
    return false;
  }
  const reminderSentAt = toTime(getActivityCheck(project?.answers).reminderSentAt);
  if (reminderSentAt === null) {
    return false;
  }
  const lastActivity = getLastProjectActivityAt(project);
  return !(lastActivity !== null && lastActivity > reminderSentAt)
    && !isProjectAbandonedForInactivity(project, { now });
};

export const getProjectLifecycleState = (project, { now, isTrashed = false } = {}) => {
  const hold = getProjectHold(project?.answers);
  if (hold) {
    return hold.state;
  }
  return isProjectAbandonedForInactivity(project, { now, isTrashed })
    ? PROJECT_LIFECYCLE_ABANDONED
    : PROJECT_LIFECYCLE_ACTIVE;
};

// Les projets qui sortent du circuit des experts (onglet « Abandonnés / en standby »).
export const isProjectOutOfCircuit = (project, { now } = {}) =>
  getProjectLifecycleState(project, { now }) !== PROJECT_LIFECYCLE_ACTIVE;
