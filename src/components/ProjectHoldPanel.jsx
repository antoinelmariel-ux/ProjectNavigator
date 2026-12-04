import React, { useMemo, useState } from '../react.js';
import { Pause, Play, XCircle, Clock } from './icons.js';
import { requestConfirmation } from './ConfirmDialog.jsx';
import {
  PROJECT_HOLD_CANCELLED,
  PROJECT_HOLD_STANDBY,
  PROJECT_LIFECYCLE_ABANDONED,
  getAbandonDate,
  getActivityCheck,
  getProjectHold,
  getProjectLifecycleState,
  isActivityConfirmationAwaited
} from '../utils/projectHold.js';
import { getDisplayNameFromEmail } from './committee/committeeFormat.js';

const formatDate = (iso, language) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(language || 'fr', { dateStyle: 'long' });
};

// Où en est le projet pour son porteur : en cours, en standby, annulé, ou considéré comme
// abandonné faute de réponse à la relance d'inactivité (projectHold.js). Le porteur déclare et
// réactive ; un expert lit seulement.
export const ProjectHoldPanel = ({
  projectStatus,
  answers,
  canManage = false,
  onSetHold,
  onResume,
  onConfirmActivity,
  language,
  t
}) => {
  const project = useMemo(() => ({ status: projectStatus, answers }), [answers, projectStatus]);
  const hold = useMemo(() => getProjectHold(answers), [answers]);
  const lifecycle = useMemo(() => getProjectLifecycleState(project), [project]);
  const isAwaitingConfirmation = useMemo(() => isActivityConfirmationAwaited(project), [project]);
  const [feedback, setFeedback] = useState('');

  if (projectStatus !== 'submitted') {
    return null;
  }

  const askHold = async (state) => {
    const isCancel = state === PROJECT_HOLD_CANCELLED;
    const answer = await requestConfirmation({
      title: t(isCancel ? 'projectHold.confirmCancel.title' : 'projectHold.confirmStandby.title'),
      message: t(isCancel ? 'projectHold.confirmCancel.message' : 'projectHold.confirmStandby.message'),
      confirmLabel: t(isCancel ? 'projectHold.confirmCancel.confirm' : 'projectHold.confirmStandby.confirm'),
      cancelLabel: t('projectHold.keepGoing'),
      tone: isCancel ? 'danger' : 'warning',
      reason: { label: t('projectHold.noteLabel'), placeholder: t('projectHold.notePlaceholder'), required: false }
    });
    if (!answer) {
      return;
    }
    const ok = await onSetHold?.(state, typeof answer === 'object' ? answer.reason || '' : '');
    setFeedback(ok ? t(isCancel ? 'projectHold.feedback.cancelled' : 'projectHold.feedback.standby') : t('projectHold.feedback.failed'));
  };

  const handleResume = () => {
    const ok = onResume?.();
    setFeedback(ok ? t('projectHold.feedback.resumed') : t('projectHold.feedback.failed'));
  };

  const handleConfirm = () => {
    const result = onConfirmActivity?.();
    setFeedback(result?.ok ? t('projectHold.feedback.confirmed') : t('projectHold.feedback.failed'));
  };

  const feedbackLine = feedback
    ? <p className="m-0 mt-2 text-xs font-medium" role="status" aria-live="polite">{feedback}</p>
    : null;

  if (hold) {
    const isCancelled = hold.state === PROJECT_HOLD_CANCELLED;
    return (
      <section
        className={`rounded-2xl border px-5 py-4 text-sm ${isCancelled ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}
        data-testid="project-hold-banner"
        data-hold-state={hold.state}
        aria-labelledby="project-hold-heading"
      >
        <h2 id="project-hold-heading" className="m-0 flex items-center gap-2 text-base font-bold">
          {isCancelled ? <XCircle className="h-5 w-5" aria-hidden="true" /> : <Pause className="h-5 w-5" aria-hidden="true" />}
          {t(isCancelled ? 'projectHold.cancelledTitle' : 'projectHold.standbyTitle')}
        </h2>
        <p className="m-0 mt-1">
          {t('projectHold.declaredBy', {
            person: getDisplayNameFromEmail(hold.by) || hold.by || '—',
            date: formatDate(hold.at, language)
          })}
        </p>
        {hold.note && <p className="m-0 mt-1 whitespace-pre-line italic">« {hold.note} »</p>}
        <p className="m-0 mt-1 text-xs">{t(canManage ? 'projectHold.ownerHint' : 'projectHold.expertHint')}</p>
        {canManage && (
          <button
            type="button"
            onClick={handleResume}
            className="mt-3 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-gray-800 shadow-sm ring-1 ring-gray-300 hover:bg-gray-50"
            data-testid="project-resume-button"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {t('projectHold.resumeButton')}
          </button>
        )}
        {feedbackLine}
      </section>
    );
  }

  if (lifecycle === PROJECT_LIFECYCLE_ABANDONED || isAwaitingConfirmation) {
    const isAbandoned = lifecycle === PROJECT_LIFECYCLE_ABANDONED;
    const activity = getActivityCheck(answers);
    return (
      <section
        className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-900"
        data-testid="project-activity-banner"
        data-abandoned={isAbandoned ? 'true' : 'false'}
        aria-labelledby="project-activity-heading"
      >
        <h2 id="project-activity-heading" className="m-0 flex items-center gap-2 text-base font-bold">
          <Clock className="h-5 w-5" aria-hidden="true" />
          {t(isAbandoned ? 'projectHold.abandonedTitle' : 'projectHold.awaitingTitle')}
        </h2>
        <p className="m-0 mt-1">
          {isAbandoned
            ? t('projectHold.abandonedText', { date: formatDate(activity.reminderSentAt, language) })
            : t('projectHold.awaitingText', { date: formatDate(getAbandonDate(project), language) })}
        </p>
        {canManage && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleConfirm}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              data-testid="project-activity-confirm"
            >
              {t('projectHold.confirmActivityButton')}
            </button>
            <button
              type="button"
              onClick={() => askHold(PROJECT_HOLD_STANDBY)}
              className="rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100"
            >
              {t('projectHold.standbyButton')}
            </button>
            <button
              type="button"
              onClick={() => askHold(PROJECT_HOLD_CANCELLED)}
              className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
            >
              {t('projectHold.cancelButton')}
            </button>
          </div>
        )}
        {feedbackLine}
      </section>
    );
  }

  if (!canManage) {
    return null;
  }

  return (
    <div
      className="flex flex-wrap items-center justify-end gap-2 text-xs text-gray-600"
      data-testid="project-hold-actions"
    >
      <span>{t('projectHold.actionsHint')}</span>
      <button
        type="button"
        onClick={() => askHold(PROJECT_HOLD_STANDBY)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50"
        data-testid="project-standby-button"
      >
        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
        {t('projectHold.standbyButton')}
      </button>
      <button
        type="button"
        onClick={() => askHold(PROJECT_HOLD_CANCELLED)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50"
        data-testid="project-cancel-button"
      >
        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
        {t('projectHold.cancelButton')}
      </button>
      {feedback && <span role="status" aria-live="polite" className="font-medium">{feedback}</span>}
    </div>
  );
};
