import {
  MEETING_ANSWER_NO,
  MEETING_ANSWER_YES,
  MEETING_COMMITTEE_PARAM,
  MEETING_RESPONSE_PARAM,
  MEETING_TEAM_PARAM
} from './meetingRequests.js';

// Réponses données d'un clic depuis un mail. Le mail ne peut rien enregistrer lui-même : ses
// boutons ouvrent l'application avec un paramètre, et c'est l'application qui enregistre la
// réponse, sous l'identité de la personne connectée, après avoir vérifié qu'elle a le droit de
// la donner.
export const PROJECT_ACTIVITY_PARAM = 'projectActivity';
export const PROJECT_ACTIVITY_CONFIRM = 'active';

export const EMAIL_ACTION_MEETING = 'meeting-response';
export const EMAIL_ACTION_ACTIVITY = 'activity-confirm';

export const EMAIL_ACTION_PARAM_NAMES = [
  MEETING_RESPONSE_PARAM,
  MEETING_TEAM_PARAM,
  MEETING_COMMITTEE_PARAM,
  PROJECT_ACTIVITY_PARAM
];

const MAX_PARAM_LENGTH = 200;

const readParam = (params, name) => {
  const value = params.get(name);
  const text = typeof value === 'string' ? value.trim() : '';
  return text && text.length <= MAX_PARAM_LENGTH ? text : '';
};

export const readEmailAction = (search) => {
  let params;
  try {
    params = search instanceof URLSearchParams ? search : new URLSearchParams(search || '');
  } catch {
    return null;
  }
  const meetingAnswer = readParam(params, MEETING_RESPONSE_PARAM);
  if (meetingAnswer === MEETING_ANSWER_YES || meetingAnswer === MEETING_ANSWER_NO) {
    return {
      kind: EMAIL_ACTION_MEETING,
      answer: meetingAnswer,
      teamId: readParam(params, MEETING_TEAM_PARAM),
      committeeId: readParam(params, MEETING_COMMITTEE_PARAM)
    };
  }
  if (readParam(params, PROJECT_ACTIVITY_PARAM) === PROJECT_ACTIVITY_CONFIRM) {
    return { kind: EMAIL_ACTION_ACTIVITY };
  }
  return null;
};
