import { normalizeEmail } from './normalizeEmail.js';
import { getActivityCheck, getLastProjectActivityAt } from './projectHold.js';

// Relance d'inactivité confiée à Power Automate (mode SharePoint) : l'application tient à jour,
// dans CN_ProjectActivity, une ligne par projet envoyé — suivi ou non, date de la dernière
// action, destinataires et mail tout prêt — et un flux planifié chaque jour envoie la relance
// des lignes suivies restées 30 jours sans action, puis écrit `ReminderSentAt`. L'application
// recopie ensuite cette date dans le marqueur du projet (`__activity_check__`), si bien que
// tout le reste (abandon à J+15, badges, onglet « Abandonnés / en standby ») ne change pas.

const toText = (value) => (typeof value === 'string' ? value.trim() : '');
const toTime = (value) => {
  const text = toText(value);
  if (!text) {
    return null;
  }
  const time = Date.parse(text);
  return Number.isFinite(time) ? time : null;
};
// SharePoint rend une date sans millisecondes : on compare à la seconde, sinon chaque lecture
// paraîtrait différente de ce qui vient d'être écrit.
const toIsoSeconds = (value) => {
  const time = typeof value === 'number' ? value : toTime(value);
  return time === null || !Number.isFinite(time)
    ? ''
    : new Date(Math.floor(time / 1000) * 1000).toISOString().replace('.000Z', 'Z');
};
const toEmailList = (value) => {
  const list = Array.isArray(value) ? value : String(value || '').split(/[;,]/);
  return Array.from(new Set(list.map((email) => normalizeEmail(email)).filter(Boolean))).sort();
};

export const buildProjectActivityRow = ({
  project,
  isTracked = false,
  to = [],
  cc = [],
  subject = '',
  body = '',
  notificationType = ''
} = {}) => {
  const lastActivity = getLastProjectActivityAt(project);
  return {
    projectId: toText(project?.id),
    projectName: toText(project?.projectName),
    isTracked: Boolean(isTracked),
    lastActivityAt: lastActivity === null ? '' : toIsoSeconds(lastActivity),
    toEmails: toEmailList(to),
    ccEmails: toEmailList(cc).filter((email) => !toEmailList(to).includes(email)),
    subject: toText(subject),
    body: String(body || ''),
    notificationType: toText(notificationType)
  };
};

// Ce qui justifie une réécriture. Le corps du mail n'en fait pas partie : il dérive du reste,
// et deux sessions différentes ne doivent pas se renvoyer la ligne pour une virgule.
export const getProjectActivityFingerprint = (row) => JSON.stringify([
  toText(row?.projectId),
  toText(row?.projectName),
  Boolean(row?.isTracked),
  toIsoSeconds(row?.lastActivityAt),
  toEmailList(row?.toEmails),
  toEmailList(row?.ccEmails)
]);

// Les lignes à écrire : celles qui diffèrent de ce qui est enregistré. Un projet non suivi qui
// n'a jamais eu de ligne n'en reçoit pas (rien à dire au flux).
export const selectProjectActivityRowsToSync = (rows = [], recordsByProjectId = {}) => (Array.isArray(rows) ? rows : [])
  .filter((row) => row?.projectId)
  .filter((row) => {
    const record = recordsByProjectId[row.projectId];
    if (!record) {
      return row.isTracked;
    }
    return getProjectActivityFingerprint(record) !== getProjectActivityFingerprint(row);
  });

// La date de relance écrite par le flux, si elle est plus récente que celle du projet.
export const getReminderSentAtToAdopt = (project, record) => {
  const flowAt = toTime(record?.reminderSentAt);
  if (flowAt === null) {
    return '';
  }
  const projectAt = toTime(getActivityCheck(project?.answers).reminderSentAt);
  return projectAt === null || flowAt > projectAt + 999 ? new Date(flowAt).toISOString() : '';
};
