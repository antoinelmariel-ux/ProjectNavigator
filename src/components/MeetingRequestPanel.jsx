import React, { useMemo, useState } from '../react.js';
import { Calendar, Download, Users } from './icons.js';
import {
  MEETING_ANSWER_NO,
  MEETING_ANSWER_YES,
  buildMeetingAttendees,
  getMeetingRequest,
  getMeetingRequesters,
  getMeetingResponse,
  isMeetingPending
} from '../utils/meetingRequests.js';
import { getDefaultMeetingStart } from '../utils/meetingInvitation.js';
import { getDisplayNameFromEmail } from './committee/committeeFormat.js';

const DURATION_OPTIONS = [30, 45, 60, 90, 120];

const pad = (value) => String(value).padStart(2, '0');
const toDateInput = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const toTimeInput = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

const formatDateTime = (iso, language) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleString(language || 'fr', { dateStyle: 'long', timeStyle: 'short' });
};

const personLabel = (email) => getDisplayNameFromEmail(email) || email;

// « Réunion demandée » dans « Enjeux du projet » : un expert la demande, les autres experts
// disent s'ils veulent être invités, le porteur l'organise (fichier Outlook). Des boutons, jamais
// des boutons radio (voir CLAUDE.md : une automatisation « premier radio » s'y prendrait).
export const MeetingRequestPanel = ({
  answers,
  currentUserEmail,
  expertTeamIds = [],
  expertCommitteeIds = [],
  teamNamesById = {},
  committeeNamesById = {},
  canOrganize = false,
  canRequest = false,
  onRequest,
  onRespond,
  onOrganize,
  language,
  t
}) => {
  const round = useMemo(() => getMeetingRequest(answers), [answers]);
  const requesters = useMemo(() => getMeetingRequesters(answers), [answers]);
  const myResponse = useMemo(() => getMeetingResponse(answers, currentUserEmail), [answers, currentUserEmail]);
  const attendees = useMemo(
    () => buildMeetingAttendees(answers, { exclude: [currentUserEmail] }),
    [answers, currentUserEmail]
  );
  const [isFormOpen, setIsFormOpen] = useState(false);
  const defaultStart = useMemo(() => getDefaultMeetingStart(new Date()), []);
  const [dateValue, setDateValue] = useState(() => toDateInput(defaultStart));
  const [timeValue, setTimeValue] = useState(() => toTimeInput(defaultStart));
  const [duration, setDuration] = useState(60);
  const [feedback, setFeedback] = useState('');

  const isOpen = Boolean(round) && !round.organizedAt;
  const isOrganizedAndUpcoming = Boolean(round?.organizedAt) && isMeetingPending(answers);
  // Au titre de quel périmètre la personne demande ou répond : son équipe d'abord, sinon son comité.
  const myPerimeter = expertTeamIds[0]
    ? { teamId: expertTeamIds[0] }
    : expertCommitteeIds[0]
      ? { committeeId: expertCommitteeIds[0] }
      : null;
  const isExpert = Boolean(myPerimeter);

  if (!round && !(canRequest && isExpert)) {
    return null;
  }
  if (round?.organizedAt && !isOrganizedAndUpcoming && !(canRequest && isExpert)) {
    return null;
  }

  const requestersText = requesters
    .map((entry) => {
      const perimeterName = entry.teamId ? teamNamesById[entry.teamId] : committeeNamesById[entry.committeeId];
      return perimeterName ? `${personLabel(entry.email)} (${perimeterName})` : personLabel(entry.email);
    })
    .join(', ');

  const handleSubmitOrganize = (event) => {
    event.preventDefault();
    const start = new Date(`${dateValue}T${timeValue || '10:00'}`);
    if (Number.isNaN(start.getTime())) {
      setFeedback(t('synthesisReport.meeting.organize.invalidDate'));
      return;
    }
    const ok = typeof onOrganize === 'function' && onOrganize({ scheduledAt: start.toISOString(), durationMinutes: duration });
    setFeedback(ok ? t('synthesisReport.meeting.organize.downloaded') : t('synthesisReport.meeting.organize.failed'));
    if (ok) {
      setIsFormOpen(false);
    }
  };

  return (
    <section
      className="mb-4 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900"
      aria-labelledby="meeting-request-heading"
      data-testid="meeting-request-panel"
    >
      <h3 id="meeting-request-heading" className="m-0 flex items-center gap-2 text-sm font-semibold">
        <Users className="h-4 w-4" aria-hidden="true" />
        {t('synthesisReport.meeting.title')}
        {isOpen && requesters.length > 0 && (
          <span className="rounded-full bg-violet-200 px-2 py-0.5 text-[11px] font-bold text-violet-900" data-testid="meeting-requested-badge">
            {t('synthesisReport.meeting.requestedBadge')}
          </span>
        )}
      </h3>

      {!round || (round.organizedAt && !isOrganizedAndUpcoming) ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 text-xs text-violet-900/80">{t('synthesisReport.meeting.requestHint')}</p>
          <button
            type="button"
            onClick={() => onRequest?.(myPerimeter)}
            className="rounded-lg bg-violet-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-800"
            data-testid="meeting-request-button"
          >
            {t('synthesisReport.meeting.requestButton')}
          </button>
        </div>
      ) : null}

      {isOpen && (
        <div className="mt-2 space-y-2">
          <p className="m-0" data-testid="meeting-requesters">
            {t('synthesisReport.meeting.requestedBy', {
              people: requestersText,
              date: formatDateTime(round.requestedAt, language)
            })}
          </p>

          {isExpert && (
            <div className="flex flex-wrap items-center gap-2" data-testid="meeting-expert-response">
              {myResponse?.answer === MEETING_ANSWER_YES ? (
                <>
                  <span className="text-xs font-semibold">{t('synthesisReport.meeting.youAskedToBeInvited')}</span>
                  <button
                    type="button"
                    onClick={() => onRespond?.(MEETING_ANSWER_NO, myPerimeter)}
                    className="rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100"
                  >
                    {t('synthesisReport.meeting.changeToNo')}
                  </button>
                </>
              ) : (
                <>
                  {myResponse?.answer === MEETING_ANSWER_NO && (
                    <span className="text-xs font-semibold">{t('synthesisReport.meeting.youDeclined')}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => onRespond?.(MEETING_ANSWER_YES, myPerimeter)}
                    className="rounded-lg bg-violet-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-800"
                    data-testid="meeting-answer-yes"
                  >
                    {t('synthesisReport.meeting.answerYes')}
                  </button>
                  {!myResponse && (
                    <button
                      type="button"
                      onClick={() => onRespond?.(MEETING_ANSWER_NO, myPerimeter)}
                      className="rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100"
                      data-testid="meeting-answer-no"
                    >
                      {t('synthesisReport.meeting.answerNo')}
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {canOrganize && (
            <div className="space-y-2" data-testid="meeting-organize">
              {!isFormOpen ? (
                <button
                  type="button"
                  onClick={() => { setIsFormOpen(true); setFeedback(''); }}
                  className="inline-flex items-center gap-2 rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800"
                  data-testid="meeting-organize-button"
                >
                  <Calendar className="h-4 w-4" aria-hidden="true" />
                  {t('synthesisReport.meeting.organizeButton')}
                </button>
              ) : (
                <form onSubmit={handleSubmitOrganize} className="space-y-3 rounded-lg border border-violet-200 bg-white p-3 text-gray-800">
                  <div className="flex flex-wrap gap-3">
                    <label className="text-xs font-semibold text-gray-700">
                      {t('synthesisReport.meeting.organize.dateLabel')}
                      <input
                        type="date"
                        value={dateValue}
                        onChange={(event) => setDateValue(event.target.value)}
                        className="mt-1 block rounded-lg border border-gray-300 px-2 py-1 text-sm"
                        required
                      />
                    </label>
                    <label className="text-xs font-semibold text-gray-700">
                      {t('synthesisReport.meeting.organize.timeLabel')}
                      <input
                        type="time"
                        value={timeValue}
                        onChange={(event) => setTimeValue(event.target.value)}
                        className="mt-1 block rounded-lg border border-gray-300 px-2 py-1 text-sm"
                        required
                      />
                    </label>
                    <label className="text-xs font-semibold text-gray-700">
                      {t('synthesisReport.meeting.organize.durationLabel')}
                      <select
                        value={duration}
                        onChange={(event) => setDuration(Number(event.target.value))}
                        className="mt-1 block rounded-lg border border-gray-300 px-2 py-1 text-sm"
                      >
                        {DURATION_OPTIONS.map((minutes) => (
                          <option key={minutes} value={minutes}>
                            {t('synthesisReport.meeting.organize.durationOption', { count: minutes })}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="text-xs text-gray-700" data-testid="meeting-attendees">
                    <p className="m-0">
                      <span className="font-semibold">{t('synthesisReport.meeting.organize.requiredLabel')}</span>{' '}
                      {attendees.required.length > 0 ? attendees.required.map(personLabel).join(', ') : '—'}
                    </p>
                    <p className="m-0 mt-1">
                      <span className="font-semibold">{t('synthesisReport.meeting.organize.optionalLabel')}</span>{' '}
                      {attendees.optional.length > 0 ? attendees.optional.map(personLabel).join(', ') : '—'}
                    </p>
                  </div>
                  <p className="m-0 text-xs text-gray-600">{t('synthesisReport.meeting.organize.teamsHint')}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-2 rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800"
                      data-testid="meeting-download-ics"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {t('synthesisReport.meeting.organize.downloadButton')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsFormOpen(false)}
                      className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                    >
                      {t('synthesisReport.meeting.organize.cancel')}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {isOrganizedAndUpcoming && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2" data-testid="meeting-organized">
          <p className="m-0">
            {round.scheduledAt
              ? t('synthesisReport.meeting.organizedFor', { date: formatDateTime(round.scheduledAt, language) })
              : t('synthesisReport.meeting.organized')}
          </p>
          {canOrganize && (
            <button
              type="button"
              onClick={() => {
                const ok = onOrganize?.({ scheduledAt: round.scheduledAt, durationMinutes: round.durationMinutes });
                setFeedback(ok ? t('synthesisReport.meeting.organize.downloaded') : t('synthesisReport.meeting.organize.failed'));
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('synthesisReport.meeting.downloadAgain')}
            </button>
          )}
        </div>
      )}

      {feedback && (
        <p className="m-0 mt-2 text-xs font-medium text-violet-900" role="status" aria-live="polite">{feedback}</p>
      )}
    </section>
  );
};
