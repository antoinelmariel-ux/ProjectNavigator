import { normalizeEmail } from './normalizeEmail.js';

// « Réunion demandée » : un expert demande à réunir les experts du projet avec le porteur. Le
// marqueur vit dans les réponses du projet (`__meeting_requests__`, sans nouvelle colonne
// SharePoint, comme tous les marqueurs de niveau projet) et ne touche jamais à l'avis rendu :
// un expert qui a validé et veut quand même en parler garde sa validation.
//
// Une « demande » est un tour : elle s'ouvre avec le premier expert qui la fait, chaque expert
// informé répond oui (il veut être invité) ou non (il n'a pas besoin d'y participer), et elle
// se ferme quand le porteur organise la réunion. Une nouvelle demande après coup ouvre un
// nouveau tour ; l'ancien part dans l'historique. Les réponses sont personnelles (une adresse,
// pas une équipe) parce que l'invitation l'est : on invite des gens, pas des périmètres. Chaque
// réponse garde le périmètre au titre duquel la personne répond : une équipe (`teamId`) ou un
// comité de validation (`committeeId`), dont les membres sont des experts du projet comme les autres.
export const MEETING_REQUESTS_KEY = '__meeting_requests__';

export const MEETING_ANSWER_YES = 'yes';
export const MEETING_ANSWER_NO = 'no';
const ANSWERS = [MEETING_ANSWER_YES, MEETING_ANSWER_NO];

export const MEETING_RESPONSE_PARAM = 'meetingResponse';
export const MEETING_TEAM_PARAM = 'meetingTeam';
export const MEETING_COMMITTEE_PARAM = 'meetingCommittee';

export const DEFAULT_MEETING_DURATION_MINUTES = 60;
const MAX_HISTORY = 10;

const toText = (value) => (typeof value === 'string' ? value.trim() : '');
const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const toTime = (value) => {
  const time = Date.parse(toText(value));
  return Number.isFinite(time) ? time : null;
};
const toEmailList = (value) => Array.from(new Set(
  (Array.isArray(value) ? value : []).map((email) => normalizeEmail(email)).filter(Boolean)
));

const normalizeResponses = (value) => {
  if (!isPlainObject(value)) {
    return {};
  }
  return Object.entries(value).reduce((acc, [rawEmail, entry]) => {
    const email = normalizeEmail(rawEmail);
    const answer = toText(entry?.answer);
    if (!email || !ANSWERS.includes(answer)) {
      return acc;
    }
    acc[email] = {
      answer,
      at: toText(entry?.at),
      teamId: toText(entry?.teamId),
      committeeId: toText(entry?.committeeId)
    };
    return acc;
  }, {});
};

const normalizeRound = (value) => {
  if (!isPlainObject(value) || !toText(value.requestedAt)) {
    return null;
  }
  const durationMinutes = Number(value.durationMinutes);
  return {
    requestedAt: toText(value.requestedAt),
    requestedBy: normalizeEmail(value.requestedBy || ''),
    requestedByTeamId: toText(value.requestedByTeamId),
    requestedByCommitteeId: toText(value.requestedByCommitteeId),
    notified: toEmailList(value.notified),
    responses: normalizeResponses(value.responses),
    organizedAt: toText(value.organizedAt),
    organizedBy: normalizeEmail(value.organizedBy || ''),
    scheduledAt: toText(value.scheduledAt),
    durationMinutes: Number.isFinite(durationMinutes) && durationMinutes > 0
      ? Math.round(durationMinutes)
      : DEFAULT_MEETING_DURATION_MINUTES
  };
};

export const getMeetingRequest = (answers) => {
  const raw = answers?.[MEETING_REQUESTS_KEY];
  const round = normalizeRound(raw);
  if (!round) {
    return null;
  }
  const history = (Array.isArray(raw?.history) ? raw.history : []).map(normalizeRound).filter(Boolean);
  return { ...round, history };
};

// Une réponse vaut au titre d'un seul périmètre : l'équipe d'abord, sinon le comité.
const buildResponse = (answer, at, { teamId = '', committeeId = '' } = {}) => {
  const team = toText(teamId);
  return { answer, at, teamId: team, committeeId: team ? '' : toText(committeeId) };
};

const serialize = (round, history) => {
  const { history: _ignored, ...rest } = round;
  return history.length > 0 ? { ...rest, history: history.slice(-MAX_HISTORY) } : rest;
};

// Le tour en cours n'est fermé que lorsque le porteur a organisé la réunion.
export const isMeetingRequestOpen = (answers) => {
  const round = getMeetingRequest(answers);
  return Boolean(round) && !round.organizedAt;
};

export const getMeetingRequesters = (answers) => {
  const round = getMeetingRequest(answers);
  if (!round) {
    return [];
  }
  return Object.entries(round.responses)
    .filter(([, entry]) => entry.answer === MEETING_ANSWER_YES)
    .map(([email, entry]) => ({ email, teamId: entry.teamId, committeeId: entry.committeeId, at: entry.at }));
};

// Une réunion est « en attente » tant que le tour est ouvert avec au moins une demande, ou
// qu'une fois organisée, l'heure de fin prévue n'est pas passée. C'est ce qui empêche un
// verdict « validé » de tomber avant la réunion qu'un expert a demandée.
export const isMeetingPending = (answers, { now = Date.now() } = {}) => {
  const round = getMeetingRequest(answers);
  if (!round || getMeetingRequesters(answers).length === 0) {
    return false;
  }
  if (!round.organizedAt) {
    return true;
  }
  const start = toTime(round.scheduledAt);
  if (start === null) {
    return false;
  }
  return start + round.durationMinutes * 60000 > now;
};

// Équipes dont au moins un contact a demandé la réunion dans le tour en cours (ouvert).
export const getMeetingRequestedTeamIds = (answers) => {
  if (!isMeetingRequestOpen(answers)) {
    return [];
  }
  return Array.from(new Set(getMeetingRequesters(answers).map((entry) => entry.teamId).filter(Boolean)));
};

// Comités dont au moins un membre a demandé la réunion dans le tour en cours (ouvert).
export const getMeetingRequestedCommitteeIds = (answers) => {
  if (!isMeetingRequestOpen(answers)) {
    return [];
  }
  return Array.from(new Set(getMeetingRequesters(answers).map((entry) => entry.committeeId).filter(Boolean)));
};

export const getMeetingResponse = (answers, email) => {
  const round = getMeetingRequest(answers);
  const normalized = normalizeEmail(email || '');
  if (!round || !normalized) {
    return null;
  }
  return round.responses[normalized] || null;
};

// Ouvre un tour (ou rejoint celui qui est ouvert) au nom de `by`, qui veut évidemment être
// invité. `notified` : les experts à qui l'on vient d'annoncer la demande, pour savoir plus
// tard qui n'a pas répondu (ils seront invités en facultatif).
export const withMeetingRequested = (answers, {
  by,
  teamId = '',
  committeeId = '',
  notified = [],
  at = new Date().toISOString()
} = {}) => {
  const email = normalizeEmail(by || '');
  if (!email) {
    return answers;
  }
  const current = getMeetingRequest(answers);
  const history = current ? current.history : [];
  const isOpen = Boolean(current) && !current.organizedAt;
  const base = isOpen
    ? current
    : {
      requestedAt: at,
      requestedBy: email,
      requestedByTeamId: toText(teamId),
      requestedByCommitteeId: toText(teamId) ? '' : toText(committeeId),
      notified: [],
      responses: {},
      organizedAt: '',
      organizedBy: '',
      scheduledAt: '',
      durationMinutes: DEFAULT_MEETING_DURATION_MINUTES
    };
  const nextHistory = !isOpen && current ? [...history, serialize(current, [])] : history;
  const next = {
    ...base,
    notified: toEmailList([...base.notified, ...notified]).filter((entry) => entry !== email),
    responses: { ...base.responses, [email]: buildResponse(MEETING_ANSWER_YES, at, { teamId, committeeId }) }
  };
  return { ...(answers || {}), [MEETING_REQUESTS_KEY]: serialize(next, nextHistory) };
};

// Réponse d'un expert informé : oui, il bascule en « Réunion demandée » ; non, il n'a pas
// besoin d'y participer. Sans tour ouvert, rien ne change (un lien de mail trop ancien).
export const withMeetingResponse = (answers, {
  email,
  answer,
  teamId = '',
  committeeId = '',
  at = new Date().toISOString()
} = {}) => {
  const normalized = normalizeEmail(email || '');
  const current = getMeetingRequest(answers);
  if (!normalized || !ANSWERS.includes(answer) || !current || current.organizedAt) {
    return answers;
  }
  const next = {
    ...current,
    responses: { ...current.responses, [normalized]: buildResponse(answer, at, { teamId, committeeId }) }
  };
  return { ...(answers || {}), [MEETING_REQUESTS_KEY]: serialize(next, current.history) };
};

export const withMeetingOrganized = (answers, {
  by,
  scheduledAt = '',
  durationMinutes = DEFAULT_MEETING_DURATION_MINUTES,
  at = new Date().toISOString()
} = {}) => {
  const current = getMeetingRequest(answers);
  if (!current || current.organizedAt) {
    return answers;
  }
  const next = {
    ...current,
    organizedAt: at,
    organizedBy: normalizeEmail(by || ''),
    scheduledAt: toText(scheduledAt),
    durationMinutes: Number(durationMinutes) > 0 ? Math.round(Number(durationMinutes)) : DEFAULT_MEETING_DURATION_MINUTES
  };
  return { ...(answers || {}), [MEETING_REQUESTS_KEY]: serialize(next, current.history) };
};

// Participants de l'invitation : obligatoires, ceux qui ont demandé la réunion ; facultatifs,
// les experts informés qui n'ont pas encore répondu. Ceux qui ont dit ne pas avoir besoin d'y
// participer ne sont pas invités.
export const buildMeetingAttendees = (answers, { exclude = [] } = {}) => {
  const round = getMeetingRequest(answers);
  if (!round) {
    return { required: [], optional: [] };
  }
  const excluded = new Set(toEmailList(exclude));
  const required = getMeetingRequesters(answers).map((entry) => entry.email).filter((email) => !excluded.has(email));
  const responded = new Set(Object.keys(round.responses));
  const optional = round.notified.filter((email) => !responded.has(email) && !excluded.has(email));
  return { required, optional };
};
