import React, { useState, useCallback, useEffect, useRef, useMemo } from '../react.js';
import { useStableList } from '../hooks/useStableList.js';
import { isPerimeterStatusSettled } from '../utils/perimeterResolution.js';
import {
  FileText,
  Users,
  AlertTriangle,
  Sparkles,
  CheckCircle,
  Mail,
  Info,
  Edit,
  MessageSquare,
  UserCircle
} from './icons.js';
import { formatAnswer } from '../utils/questions.js';
import { getQuestionDoubtText, hasQuestionDoubt } from '../utils/questionDoubts.js';
import { FOCUS_MESSAGE_OPINION } from '../utils/notificationLinks.js';
import { revealLinkTarget } from '../utils/linkTarget.js';
import { computeRankingRecommendations, normalizeRankingConfig } from '../utils/ranking.js';
import { resolveLocalizedText } from '../utils/localizedContent.js';
import { renderTextWithLinks } from '../utils/linkify.js';
import { ProjectShowcase } from './ProjectShowcase.jsx';
import { RichTextEditor } from './RichTextEditor.jsx';
import { PeoplePicker } from './PeoplePicker.jsx';
import { CommitteeSessionPanel } from './committee/CommitteeSessionPanel.jsx';
import { isCommitteeChair, removeUpcomingProjectPassages } from '../utils/committeeSessions.js';
import { getCommitteeRequests, getRequestedCommitteeIds } from '../utils/committeeRequests.js';
import { requestConfirmation } from './ConfirmDialog.jsx';
import { UploadProgressBar } from './UploadProgressBar.jsx';
import { extractProjectName } from '../utils/projects.js';
import { getTeamPriority } from '../utils/projectExport.js';
import { normalizeAnalysis } from '../utils/rules.js';
import {
  DEFAULT_COMMITTEE_ID,
  getRequestableValidationCommittees,
  getTriggeredValidationCommittees,
  listCommitteeParticipants,
  normalizeValidationCommitteeConfig
} from '../utils/validationCommittee.js';
import { getDisplayNameFromEmail } from './committee/committeeFormat.js';
import { MeetingRequestPanel } from './MeetingRequestPanel.jsx';
import { ProjectHoldPanel } from './ProjectHoldPanel.jsx';
import { getMeetingRequestedCommitteeIds, getMeetingRequestedTeamIds } from '../utils/meetingRequests.js';
import { normalizeTeamContacts } from '../utils/teamContacts.js';
import { resolveTeamRecipients } from '../utils/teamMemberRules.js';
import {
  FOLLOWER_ACTION_ADD,
  FOLLOWER_ACTION_REMOVE,
  getPerimeterFollowers,
  resolveTeamFollowerContacts
} from '../utils/perimeterFollowers.js';
import {
  getAdminProxy,
  isAdminAuthoredMessage,
  resolveAdminProxyForSave
} from '../utils/adminProxyOpinion.js';
import {
  CLAIM_ACTION_CLAIM,
  CLAIM_ACTION_RELEASE,
  CLAIM_ACTION_TAKEOVER,
  CLAIM_ACTION_TRANSFER,
  CLAIM_REASONS,
  getPerimeterClaim,
  hasActivePerimeterClaim,
  getPerimeterClaimHistory,
  isClaimedBy,
  isClaimedByOther
} from '../utils/projectClaims.js';
import { createAttachmentFromFile } from '../utils/documentStore.js';
import { normalizeEmail } from '../utils/normalizeEmail.js';
import { applyThreadReplyEdit, canEditThreadReply } from '../utils/threadReplyEdit.js';
import { stripRichTextToPlainText } from '../utils/richText.js';
import { useTranslation } from '../i18n/LanguageContext.jsx';
import { ProjectReadinessPanel } from './ProjectReadinessPanel.jsx';
import { SUBMISSION_KIND_FINAL, SUBMISSION_KIND_PRELIMINARY } from '../utils/submissionKind.js';
import { getReviewedVersion, getStatusHistory, isPerimeterReviewPending } from '../utils/perimeterReview.js';
import { CONFIRMATION_CONFIRMED, CONFIRMATION_REEXAMINING } from '../utils/finalValidationRound.js';
import { normalizeSubmissionHistory } from '../utils/submissionHistory.js';
import { getLocaleTag, LANGUAGE_LABELS } from '../i18n/languages.js';
import { isLanguageAcceptedBy, normalizeAcceptedLanguages } from '../utils/translationAudit.js';
import { isTeamAutoValidated, resolveEffectiveTeamComplianceEntry } from '../utils/complianceAutoValidation.js';
import { MANUAL_TEAM_REQUESTS_KEY, normalizeManualTeamRequests } from '../utils/manualTeamRequests.js';
import { getAppScrollTopForElement, scrollAppTo } from '../utils/scrollContainer.js';
import { foldThreadMessages } from '../utils/threadFold.js';
import {
  PERIMETER_TYPE_COMMITTEE,
  PERIMETER_TYPE_TEAM,
  buildPerimeterKey,
  getSolicitablePerimeters,
  getStagedConsultation
} from '../utils/stagedConsultation.js';

const formatNumber = (value, options = {}, language) => {
  return Number(value).toLocaleString(getLocaleTag(language), options);
};

const formatTimestamp = (value, language) => {
  if (!value) {
    return '';
  }

  try {
    return new Date(value).toLocaleString(getLocaleTag(language), {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch (error) {
    return '';
  }
};

const formatCriterionScore = (value) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return '—';
  }

  if (numeric >= 3) return '+++';
  if (numeric >= 2) return '++';
  if (numeric >= 1) return '+';
  return '—';
};

const COMPLIANCE_COMMENTS_KEY = '__compliance_team_comments__';
const TOUR_STEP_SCROLL_TARGETS = {
  'compliance-report': '[data-tour-id="synthesis-summary"]',
  'compliance-report-top': '[data-tour-id="synthesis-summary"]',
  'quick-analysis': '[data-tour-id="synthesis-summary"]',
  'compliance-teams': '[data-tour-id="synthesis-teams"]',
  'compliance-risks': '[data-tour-id="synthesis-risks"]',
  'compliance-delays': '[data-tour-id="synthesis-vigilance"]',
  'compliance-exchanges': '[data-tour-id="synthesis-team-exchange"]',
  'quick-experts': '[data-tour-id="synthesis-team-exchange"]',
  'compliance-committees': '[data-tour-id="synthesis-committees"]',
  'project-share-member': '[data-tour-id="synthesis-share-member"]'
};
const TEAM_EXCHANGE_TOUR_STEPS = new Set(['compliance-exchanges', 'quick-experts']);
// Une étape du tour qui pointe une section repliée ne montrerait que son en-tête : on ouvre
// la section concernée avant que le tooltip se place, comme on déplie déjà les équipes pour
// les étapes « échanges ».
const SECTION_TOUR_STEPS = {
  'compliance-teams': 'teams',
  'compliance-exchanges': 'teams',
  'quick-experts': 'teams',
  'compliance-risks': 'risks',
  'compliance-delays': 'vigilance',
  'compliance-committees': 'committees'
};

// Les sections de la synthèse sont des accordéons : seules les équipes sont ouvertes au
// chargement. Rien n'est caché — le titre porte son compteur et reste dans le sommaire — mais
// la page ne s'ouvre plus sur six sections dépliées d'affilée, toutes de même poids visuel.
// Le bouton est enveloppé dans le <h2> (motif ARIA « accordéon ») : le titre reste un titre
// pour la navigation au lecteur d'écran tout en étant l'élément cliquable.
const CollapsibleSection = ({
  sectionId,
  headingId,
  tourId,
  icon,
  title,
  isOpen,
  onToggle,
  children
}) => (
  <section
    id={sectionId}
    className="mb-4"
    aria-labelledby={headingId}
    data-tour-id={tourId}
    style={{ scrollMarginTop: '1.5rem' }}
  >
    <h2 id={headingId} style={{ margin: 0 }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={`${sectionId}-panel`}
        className="flex w-full items-center gap-3 rounded-lg border border-gray-200 bg-white px-5 py-4 text-left transition-colors hover:bg-gray-50"
      >
        <svg
          className="h-4 w-4 flex-shrink-0 text-gray-400 transition-transform duration-200"
          style={{ transform: isOpen ? undefined : 'rotate(-90deg)' }}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
        {icon}
        <span className="text-lg font-bold text-gray-800">{title}</span>
      </button>
    </h2>
    {isOpen && (
      <div id={`${sectionId}-panel`} className="mt-3">
        {children}
      </div>
    )}
  </section>
);
const COMMENT_STATUS_OPTIONS = [
  {
    value: 'validated',
    labelKey: 'statusValidated',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200'
  },
  {
    value: 'validated_with_conditions',
    labelKey: 'statusValidatedWithConditions',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200'
  },
  {
    value: 'pending_information',
    labelKey: 'statusPendingInformation',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200'
  },
  {
    value: 'not_concerned',
    labelKey: 'statusNotConcerned',
    badgeClass: 'bg-gray-100 text-gray-700 border-gray-200'
  },
  {
    value: 'rejected',
    labelKey: 'statusRejected',
    badgeClass: 'bg-red-100 text-red-800 border-red-200'
  }
];

const getTeamId = (team) => team?.id;

const TEAM_STATUS_RANK = {
  pending_information: 0,
  rejected: 0,
  '': 1,
  validated_with_conditions: 1,
  validated: 2,
  not_concerned: 3
};

const TEAM_PRIORITY_RANK = {
  critical: 0,
  elevated: 1,
  standard: 2
};

// Le liseré de gauche d'une carte d'équipe, et la pastille qui le rappelle dans le résumé
// replié. Un périmètre sans avis n'est pas une absence de signal : l'équipe a été sollicitée
// et n'a pas encore répondu, donc bleu (« en cours côté experts ») plutôt que le gris qui le
// rendait invisible sur fond blanc. « En attente d'informations » passe en ambre, la couleur
// de ce qui est attendu du porteur — c'est bien lui que ce statut relance.
const TEAM_STATUS_ACCENT_COLOR = {
  pending_information: '#f59e0b',
  rejected: '#f87171',
  '': '#93c5fd',
  validated_with_conditions: '#fbbf24',
  validated: '#34d399',
  not_concerned: '#d1d5db'
};

const TEAM_STATUS_SUMMARY_ORDER = [
  { value: 'pending_information', labelKey: 'statusPendingInformation' },
  { value: 'rejected', labelKey: 'statusRejected' },
  { value: '', labelKey: 'statusNone' },
  { value: 'validated_with_conditions', labelKey: 'statusValidatedWithConditions' },
  { value: 'validated', labelKey: 'statusValidated' },
  { value: 'not_concerned', labelKey: 'statusNotConcerned' }
];

const formatWeeksValue = (weeks, language, t) => {
  if (weeks === undefined || weeks === null) {
    return '-';
  }

  const rounded = Math.round(weeks * 10) / 10;
  const hasDecimal = Math.abs(rounded - Math.round(rounded)) > 0.0001;

  return t('synthesisReport.weeksValueTemplate', {
    value: formatNumber(
      rounded,
      { minimumFractionDigits: hasDecimal ? 1 : 0, maximumFractionDigits: hasDecimal ? 1 : 0 },
      language
    )
  });
};

const formatDaysValue = (days, language, t) => {
  if (days === undefined || days === null) {
    return '-';
  }

  return t('synthesisReport.daysValueTemplate', { value: formatNumber(Math.round(days), {}, language) });
};

const isAnswerProvided = (value) => {
  if (Array.isArray(value)) {
    return value.length > 0;
  }

  if (typeof value === 'string') {
    return value.trim().length > 0;
  }

  return value !== null && value !== undefined;
};

const formatStatusDay = (value, language) => {
  try {
    return new Date(value).toLocaleDateString(getLocaleTag(language), {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch (error) {
    return '';
  }
};

const buildStatusHistoryTitle = (entry, t, language) => {
  const history = getStatusHistory(entry);
  if (history.length === 0) {
    return undefined;
  }
  const lines = history.map((item) => {
    const label = getCommentStatusMeta(item.status, t)?.label || item.status;
    return `${formatStatusDay(item.at, language)} : ${label}`;
  });
  return [t('synthesisReport.statusHistoryTitle'), ...lines].join('\n');
};

const StatusHistoryButton = ({ entry, t, language, testId }) => {
  const [isOpen, setIsOpen] = useState(false);
  const history = getStatusHistory(entry);
  if (history.length === 0) {
    return null;
  }
  const panelId = `${testId}-panel`;
  return (
    <div className="w-full">
      <button
        type="button"
        onClick={() => setIsOpen((value) => !value)}
        aria-expanded={isOpen}
        aria-controls={panelId}
        data-testid={testId}
        className="text-xs text-gray-500 underline underline-offset-2 hover:text-gray-800"
      >
        {t('synthesisReport.statusHistoryButton', { count: history.length })}
      </button>
      {isOpen && (
        <ol id={panelId} data-testid={panelId} className="mt-2 space-y-2 border-l-2 border-gray-200 pl-3 text-xs text-gray-700">
          {[...history].reverse().map((item, index) => {
            const meta = getCommentStatusMeta(item.status, t);
            const text = item.comment ? stripRichTextToPlainText(item.comment).trim() : '';
            return (
              <li key={`${item.at}-${index}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-gray-500">{formatStatusDay(item.at, language)}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${meta?.badgeClass || ''}`}>
                    {meta?.label || item.status}
                  </span>
                </div>
                {text && <p className="m-0 mt-1 whitespace-pre-wrap text-gray-600">{text}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};

const getCommentStatusMeta = (status, t) => {
  const option = COMMENT_STATUS_OPTIONS.find((entry) => entry.value === status);
  return option ? { ...option, label: t(`synthesisReport.${option.labelKey}`) } : null;
};

const normalizeCommentAttachments = (value) => {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((attachment, index) => ({
      id: typeof attachment?.id === 'string' && attachment.id.trim().length > 0
        ? attachment.id
        : `attachment-${index}`,
      name: typeof attachment?.name === 'string' ? attachment.name : 'Pièce jointe',
      url: typeof attachment?.url === 'string' ? attachment.url : '',
      type: typeof attachment?.type === 'string' ? attachment.type : '',
      size: Number.isFinite(Number(attachment?.size)) ? Number(attachment.size) : 0
    }))
    .filter((attachment) => attachment.url.trim().length > 0);
};

const normalizeCommentEntry = (entry) => {
  const comment = typeof entry?.comment === 'string' ? entry.comment : '';
  const statusCandidate = typeof entry?.status === 'string' ? entry.status : '';
  const status = COMMENT_STATUS_OPTIONS.some((option) => option.value === statusCandidate)
    ? statusCandidate
    : '';
  const replies = Array.isArray(entry?.replies)
    ? entry.replies
        .map((reply, index) => ({
          id: typeof reply?.id === 'string' && reply.id.trim().length > 0
            ? reply.id
            : `reply-${index}`,
          message: typeof reply?.message === 'string' ? reply.message : '',
          authorName: typeof reply?.authorName === 'string' ? reply.authorName : '',
          authorEmail: typeof reply?.authorEmail === 'string' ? reply.authorEmail : '',
          createdAt: typeof reply?.createdAt === 'string' ? reply.createdAt : '',
          ...(typeof reply?.editedAt === 'string' && reply.editedAt ? { editedAt: reply.editedAt } : {}),
          attachments: normalizeCommentAttachments(reply?.attachments)
        }))
        .filter((reply) => reply.message.trim().length > 0 || reply.authorName || reply.authorEmail)
    : [];

  // La prise en charge du périmètre (voir projectClaims.js) et ses suiveurs ne sont pas édités
  // ici, mais ils vivent dans la même entrée : sans ces champs, chaque enregistrement de commentaire ou de
  // réponse — qui repart de cette normalisation — effacerait le référent du périmètre.
  const claim = getPerimeterClaim(entry);
  const claimHistory = getPerimeterClaimHistory(entry);
  const followers = getPerimeterFollowers(entry);
  const adminProxy = getAdminProxy(entry);

  return {
    comment,
    status,
    statusUpdatedAt: typeof entry?.statusUpdatedAt === 'string' ? entry.statusUpdatedAt : '',
    ...(getStatusHistory(entry).length > 0 ? { statusHistory: getStatusHistory(entry) } : {}),
    attachments: normalizeCommentAttachments(entry?.attachments),
    replies,
    ...(claim ? { claim } : {}),
    ...(claimHistory.length > 0 ? { claimHistory } : {}),
    ...(followers.length > 0 ? { followers } : {}),
    ...(adminProxy ? { adminProxy } : {})
  };
};

const normalizeReplyDraft = (value) => {
  if (!value || typeof value !== 'object') {
    return { message: '', attachments: [] };
  }

  return {
    message: typeof value.message === 'string' ? value.message : '',
    attachments: normalizeCommentAttachments(value.attachments)
  };
};

const normalizeComplianceComments = (value) => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const teams = value.teams && typeof value.teams === 'object' ? value.teams : {};
    const committees =
      value.committees && typeof value.committees === 'object' ? value.committees : {};
    const legacyCommittee =
      value.committee && typeof value.committee === 'object' ? value.committee : null;

    return {
      teams,
      committees: legacyCommittee && !committees[DEFAULT_COMMITTEE_ID]
        ? {
          ...committees,
          [DEFAULT_COMMITTEE_ID]: legacyCommittee
        }
        : committees,
      forcedCommitteeIds: Array.isArray(value.forcedCommitteeIds) ? value.forcedCommitteeIds : [],
      legacy: typeof value.legacy === 'string' ? value.legacy : ''
    };
  }

  if (typeof value === 'string') {
    return {
      teams: {},
      committees: {},
      forcedCommitteeIds: [],
      legacy: value
    };
  }

  return {
    teams: {},
    committees: {},
    forcedCommitteeIds: [],
    legacy: ''
  };
};

const buildComplianceCommentDrafts = (comments, teams, committees, analysis, language) => {
  const teamDrafts = {};
  const committeeDrafts = {};

  (Array.isArray(teams) ? teams : []).forEach((team) => {
    if (!team?.id) {
      return;
    }
    teamDrafts[team.id] = normalizeCommentEntry(
      resolveEffectiveTeamComplianceEntry(comments?.teams?.[team.id], analysis, team.id, language)
    );
  });

  (Array.isArray(committees) ? committees : []).forEach((committee) => {
    if (!committee?.id) {
      return;
    }
    committeeDrafts[committee.id] = normalizeCommentEntry(comments?.committees?.[committee.id]);
  });

  return {
    teams: teamDrafts,
    committees: committeeDrafts
  };
};

const formatOverviewValue = (question, answer, missingInfoLabel, language) => {
  const formatted = formatAnswer(question, answer, language);

  if (typeof formatted === 'string') {
    if (formatted.trim().length > 0) {
      return formatted;
    }
  } else if (formatted) {
    return formatted;
  }

  return question?.required ? missingInfoLabel : '';
};

const formatRiskTimingViolation = (violation, language, t) => {
  if (!violation) {
    return '';
  }

  const actualParts = [];
  if (typeof violation.actualWeeks === 'number') {
    actualParts.push(formatWeeksValue(violation.actualWeeks, language, t));
  }
  if (typeof violation.actualDays === 'number') {
    actualParts.push(formatDaysValue(violation.actualDays, language, t));
  }

  const requiredParts = [];
  if (typeof violation.requiredWeeks === 'number') {
    requiredParts.push(t('synthesisReport.weeksValueTemplate', { value: formatNumber(violation.requiredWeeks, {}, language) }));
  }
  if (typeof violation.requiredDays === 'number') {
    requiredParts.push(t('synthesisReport.daysValueTemplate', { value: formatNumber(violation.requiredDays, {}, language) }));
  }

  if (actualParts.length === 0 && requiredParts.length === 0) {
    return '';
  }

  const actualText = actualParts.length > 0 ? actualParts.join(' / ') : t('synthesisReport.delayNotCalculated');

  if (requiredParts.length === 0) {
    return t('synthesisReport.delayObservedTemplate', { actual: actualText });
  }

  return t('synthesisReport.delayObservedWithMinimumTemplate', {
    actual: actualText,
    required: requiredParts.join(' / ')
  });
};

const formatTimingRequirementSummary = (questionBank, constraint, language, t) => {
  if (!constraint || typeof constraint !== 'object') {
    return '';
  }

  const startId = constraint.startQuestion;
  const endId = constraint.endQuestion;
  const minimumWeeks =
    typeof constraint.minimumWeeks === 'number' ? constraint.minimumWeeks : undefined;
  const minimumDays =
    typeof constraint.minimumDays === 'number' ? constraint.minimumDays : undefined;

  const startLabel = resolveQuestionLabel(questionBank, startId, language);
  const endLabel = resolveQuestionLabel(questionBank, endId, language);

  const startDisplay = startLabel || startId || '';
  const endDisplay = endLabel || endId || '';

  const requirementParts = [];
  if (minimumWeeks !== undefined) {
    requirementParts.push(t('synthesisReport.weeksValueTemplate', { value: formatNumber(minimumWeeks, {}, language) }));
  }
  if (minimumDays !== undefined) {
    requirementParts.push(t('synthesisReport.daysValueTemplate', { value: formatNumber(minimumDays, {}, language) }));
  }

  const hasRequirement = requirementParts.length > 0;
  const hasStart = startDisplay.length > 0;
  const hasEnd = endDisplay.length > 0;

  if (!hasRequirement && !hasStart && !hasEnd) {
    return '';
  }

  if (hasRequirement && hasStart && hasEnd) {
    return t('synthesisReport.respectMinimumBetweenTemplate', {
      requirement: requirementParts.join(' / '),
      start: startDisplay,
      end: endDisplay
    });
  }

  if (hasRequirement && hasStart && !hasEnd) {
    return t('synthesisReport.respectMinimumAfterTemplate', {
      requirement: requirementParts.join(' / '),
      start: startDisplay
    });
  }

  if (hasRequirement && !hasStart && hasEnd) {
    return t('synthesisReport.respectMinimumBeforeTemplate', {
      requirement: requirementParts.join(' / '),
      end: endDisplay
    });
  }

  if (hasRequirement) {
    return t('synthesisReport.respectMinimumGenericTemplate', { requirement: requirementParts.join(' / ') });
  }

  if (hasStart && hasEnd) {
    return t('synthesisReport.monitorDelayBetweenTemplate', { start: startDisplay, end: endDisplay });
  }

  if (hasStart || hasEnd) {
    return t('synthesisReport.monitorDateTemplate', { value: hasStart ? startDisplay : endDisplay });
  }

  return '';
};

const formatVigilanceStatusMessage = (alert, language, t) => {
  if (!alert || typeof alert !== 'object') {
    return '';
  }

  if (alert.status === 'unknown') {
    return t('synthesisReport.missingDatesMessage');
  }

  if (alert.status === 'satisfied' && alert.diff) {
    const parts = [];
    if (typeof alert.diff.diffInWeeks === 'number') {
      parts.push(formatWeeksValue(alert.diff.diffInWeeks, language, t));
    }
    if (typeof alert.diff.diffInDays === 'number') {
      parts.push(formatDaysValue(alert.diff.diffInDays, language, t));
    }

    if (parts.length === 0) {
      return t('synthesisReport.delayCompliantMessage');
    }

    return t('synthesisReport.delayObservedAnticipateTemplate', { parts: parts.join(' / ') });
  }

  return '';
};

const resolveQuestionLabel = (questionBank, questionId, language) => {
  if (!questionId) {
    return '';
  }

  const collection = Array.isArray(questionBank) ? questionBank : [];
  const match = collection.find(question => question?.id === questionId);

  return resolveLocalizedText(match?.question, language) || questionId;
};

const normalizeTeamQuestionForDisplay = (entry, language) => {
  if (typeof entry === 'string') {
    return { text: entry, timingViolation: null };
  }

  if (entry && typeof entry === 'object') {
    return {
      text: resolveLocalizedText(entry.text, language),
      timingViolation:
        entry.timingViolation && typeof entry.timingViolation === 'object'
          ? entry.timingViolation
          : null
    };
  }

  return { text: '', timingViolation: null };
};

const formatTeamQuestionTimingMessage = (questionBank, violation, language, t) => {
  if (!violation) {
    return '';
  }

  const base = formatRiskTimingViolation(violation, language, t);
  if (!base) {
    return '';
  }

  const startLabel = resolveQuestionLabel(questionBank, violation.startQuestion, language);
  const endLabel = resolveQuestionLabel(questionBank, violation.endQuestion, language);

  if (startLabel || endLabel) {
    const safeStart = startLabel || violation.startQuestion || t('synthesisReport.startFallback');
    const safeEnd = endLabel || violation.endQuestion || t('synthesisReport.endFallback');
    return t('synthesisReport.delayBetweenTemplate', { start: safeStart, end: safeEnd, base });
  }

  return base;
};

export const SynthesisReport = ({
  answers,
  analysis: providedAnalysis,
  teams,
  questions,
  projectStatus,
  projectId,
  lastVisitAt = '',
  projectName: providedProjectName,
  onOpenProjectShowcase,
  canOpenProjectShowcase = true,
  isProjectEditable = true,
  onRestart,
  onBack,
  onUpdateAnswers,
  onUpdateComplianceComments,
  onComplianceReplyNotification,
  currentUser = null,
  sharedMembers = [],
  ownerEmail = '',
  adminEmails = [],
  onShareProjectMember,
  onRemoveProjectMember,
  onSubmitProject,
  onNavigateToQuestion,
  saveFeedback,
  onDismissSaveFeedback,
  isAdminMode = false,
  isAdminConsole = false,
  tourContext = null,
  hasIncompleteAnswers = false,
  validationCommitteeConfig = null,
  focusPerimeter = null,
  committeeSessions = [],
  committeeInvitationRecords = {},
  canBookCommitteeSessions = false,
  onCommitteeSessionAction,
  onMoveCommitteePassage,
  onOpenCommitteeAgenda,
  onOpenMyCommitteePassages,
  onFocusPerimeterHandled,
  onPerimeterClaimAction,
  onPerimeterFollowerAction,
  isClaimActionAvailable = true,
  onRequestAdditionalTeam,
  onRemoveAdditionalTeam,
  readiness = null,
  openQuestionDoubts = [],
  submissionKind = SUBMISSION_KIND_FINAL,
  showcaseFeedbackCount = 0,
  pendingChanges = [],
  hasSentSnapshot = false,
  submissionVersion = 0,
  lastSentAt = '',
  onSendUpdate,
  onSolicitPerimeters,
  submissionHistory = null,
  launchSignal = '',
  roundStatus = null,
  onRequestFinalValidation,
  onPerimeterConfirmation,
  isLaunched = false,
  canDeclareLaunch = false,
  onDeclareLaunch,
  onReintegrateInCommittee,
  onRequestCommittee,
  onWithdrawCommitteeRequest,
  onRequestMeeting,
  onRespondToMeeting,
  onOrganizeMeeting,
  onSetProjectHold,
  onResumeProject,
  onConfirmProjectActivity
}) => {
  const { t, language } = useTranslation();
  const [isShowcaseFallbackOpen, setIsShowcaseFallbackOpen] = useState(false);
  const [isOverviewOpen, setIsOverviewOpen] = useState(false);
  const [isAnswersPanelOpen, setIsAnswersPanelOpen] = useState(false);
  const answersPanelCloseRef = useRef(null);
  const answersPanelTriggerRef = useRef(null);
  const [openSections, setOpenSections] = useState({
    teams: true,
    risks: false,
    vigilance: false,
    committees: false
  });
  const toggleSection = useCallback((key) => {
    setOpenSections((previous) => ({ ...previous, [key]: !previous[key] }));
  }, []);
  const openSection = useCallback((key) => {
    setOpenSections((previous) => (previous[key] ? previous : { ...previous, [key]: true }));
  }, []);
  const showcaseFallbackRef = useRef(null);
  const complianceCommentFeedbackTimeoutRef = useRef(null);
  const [expandedThreads, setExpandedThreads] = useState({});
  const [complianceReplyDrafts, setComplianceReplyDrafts] = useState({});
  const [replyEdit, setReplyEdit] = useState(null);
  const [teamCollapsedOverrides, setTeamCollapsedOverrides] = useState({});
  const [riskExpandOverrides, setRiskExpandOverrides] = useState({});
  const [openTeamCommentEditors, setOpenTeamCommentEditors] = useState({});
  const [closedCommitteeEditors, setClosedCommitteeEditors] = useState({});
  const [openTeamReplyBoxes, setOpenTeamReplyBoxes] = useState({});
  const [shareMemberFeedback, setShareMemberFeedback] = useState('');
  const [additionalTeamSelection, setAdditionalTeamSelection] = useState('');
  // `analysis` peut arriver à null (projet créé mais sans réponse : resolveProjectAnalysis ne
  // recalcule rien) ou incomplet (analyse figée d'un projet soumis avec une ancienne version du
  // référentiel). Sans cette normalisation, `analysis.risks` faisait tomber tout l'écran dans
  // l'ErrorBoundary global (« Affichage interrompu ») au lieu d'afficher une synthèse vide.
  const analysis = useMemo(() => normalizeAnalysis(providedAnalysis), [providedAnalysis]);
  const normalizedSubmissionHistory = useMemo(
    () => normalizeSubmissionHistory(submissionHistory),
    [submissionHistory]
  );
  useEffect(() => {
    if (!tourContext?.isActive) {
      return;
    }

    if (typeof document === 'undefined') {
      return;
    }

    const selector = TOUR_STEP_SCROLL_TARGETS[tourContext.activeStep];
    if (!selector) {
      return;
    }

    const element = document.querySelector(selector);
    if (element && typeof element.scrollIntoView === 'function') {
      // Centré quand il tient à l'écran : aligné en haut, il y restait collé, coupé de l'en-tête
      // de l'équipe qui lui donne son sens.
      const rect = element.getBoundingClientRect();
      if (rect.height < window.innerHeight * 0.8) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        scrollAppTo({ top: getAppScrollTopForElement(element, 32), behavior: 'smooth' });
      }
    }
    // teamCollapsedOverrides : le fil d'échanges n'entre dans le DOM qu'une fois l'équipe
    // dépliée par l'effet ci-dessous, donc après ce premier passage.
  }, [tourContext, teamCollapsedOverrides]);
  useEffect(() => {
    if (!tourContext?.isActive) {
      return;
    }

    const sectionKey = SECTION_TOUR_STEPS[tourContext.activeStep];
    if (sectionKey) {
      openSection(sectionKey);
    }
  }, [tourContext, openSection]);
  // Mémoïsé : une nouvelle référence de tableau à chaque rendu casserait l'effet plus bas qui
  // dépend de relevantTeams pour reconstruire complianceCommentDrafts — sans ça, n'importe quel
  // rendu non lié (ex : déplier une équipe) écrase le statut/commentaire en cours de saisie en
  // le retombant sur la dernière valeur persistée avant que l'utilisateur ait pu l'enregistrer.
  const analysisTeamIds = analysis?.teams;
  // Une équipe non identifiée par le moteur de règles peut être ajoutée à la main (porteur de
  // projet ou expert Compliance, cf. manualTeamRequests.js) : son bloc doit alors apparaître
  // dans la synthèse au même titre qu'une équipe déclenchée par `analysisTeamIds`.
  const manualTeamRequests = useMemo(
    () => normalizeManualTeamRequests(answers?.[MANUAL_TEAM_REQUESTS_KEY]),
    [answers]
  );
  const manualTeamIds = useMemo(
    () => new Set(manualTeamRequests.map((entry) => entry.teamId)),
    [manualTeamRequests]
  );
  const relevantTeams = useMemo(
    () => teams.filter(team => (analysisTeamIds || []).includes(team.id) || manualTeamIds.has(team.id)),
    [teams, analysisTeamIds, manualTeamIds]
  );
  // Les équipes sont repliées par défaut : sans ce dépliage, les étapes du tour qui montrent
  // le fil d'échanges avec les experts pointeraient un élément absent du DOM.
  useEffect(() => {
    if (!tourContext?.isActive || !TEAM_EXCHANGE_TOUR_STEPS.has(tourContext.activeStep)) {
      return;
    }

    setTeamCollapsedOverrides((previous) => {
      const next = { ...previous };
      let hasChanged = false;
      relevantTeams.forEach((team) => {
        if (next[team.id] !== false) {
          next[team.id] = false;
          hasChanged = true;
        }
      });
      return hasChanged ? next : previous;
    });
  }, [tourContext, relevantTeams]);
  const sharedTeamBlocks = useMemo(() => {
    const blocks = Array.isArray(analysis?.sharedTeamBlocks) ? analysis.sharedTeamBlocks : [];
    return blocks.map((block) => {
      const teamIds = Array.isArray(block?.teamIds) ? block.teamIds : [];
      const teamNames = teamIds
        .map((teamId) => resolveLocalizedText(teams.find((team) => team?.id === teamId)?.name, language) || teamId)
        .filter(Boolean);
      const formattedQuestions = Array.isArray(block?.questions)
        ? block.questions
            .map((entry) => normalizeTeamQuestionForDisplay(entry, language))
            .filter((question) => (question.text || '').trim().length > 0)
        : [];
      return {
        ...block,
        ruleName: resolveLocalizedText(block?.ruleName, language),
        teamNames,
        questions: formattedQuestions
      };
    });
  }, [analysis?.sharedTeamBlocks, teams, language]);
  const hasSaveFeedback = Boolean(saveFeedback?.message);
  const isSaveSuccess = saveFeedback?.status === 'success';
  const complianceComments = useMemo(
    () => normalizeComplianceComments(answers?.[COMPLIANCE_COMMENTS_KEY]),
    [answers]
  );
  const getStoredTeamStatus = useCallback(
    (teamId) => normalizeCommentEntry(
      resolveEffectiveTeamComplianceEntry(complianceComments.teams?.[teamId], analysis, teamId, language)
    ).status,
    [complianceComments, analysis, language]
  );
  const teamStatusSummary = useMemo(() => {
    const counts = {};
    relevantTeams.forEach((team) => {
      const status = getStoredTeamStatus(team.id);
      counts[status] = (counts[status] || 0) + 1;
    });
    return counts;
  }, [relevantTeams, getStoredTeamStatus]);
  const toggleTeamCollapsed = useCallback((teamId, currentlyCollapsed) => {
    setTeamCollapsedOverrides((prev) => ({ ...prev, [teamId]: !currentlyCollapsed }));
  }, []);
  const toggleTeamCommentEditor = useCallback((teamId) => {
    setOpenTeamCommentEditors((prev) => ({ ...prev, [teamId]: !prev[teamId] }));
  }, []);
  const toggleTeamReplyBox = useCallback((teamId) => {
    setOpenTeamReplyBoxes((prev) => ({ ...prev, [teamId]: !prev[teamId] }));
  }, []);
  const [complianceCommentDrafts, setComplianceCommentDrafts] = useState(() =>
    buildComplianceCommentDrafts(complianceComments, relevantTeams, [], analysis, language)
  );
  const [complianceCommentFeedback, setComplianceCommentFeedback] = useState(null);
  const updateComplianceComments =
    typeof onUpdateComplianceComments === 'function' ? onUpdateComplianceComments : onUpdateAnswers;
  const canSaveComplianceComment = typeof updateComplianceComments === 'function';
  // Reprise depuis la synthèse : panneau déplié en place plutôt qu'une modale, mais avec le
  // même motif obligatoire qu'ailleurs — une reprise notifie la personne dépossédée.
  const [claimTakeoverTeamId, setClaimTakeoverTeamId] = useState('');
  const [claimTakeoverReason, setClaimTakeoverReason] = useState(CLAIM_REASONS[0]);
  const [claimTakeoverNote, setClaimTakeoverNote] = useState('');

  const handleClaimAction = useCallback((teamId, action, options = {}) => {
    if (typeof onPerimeterClaimAction !== 'function' || !projectId || !teamId) {
      return;
    }
    onPerimeterClaimAction(projectId, teamId, action, options);
  }, [onPerimeterClaimAction, projectId]);

  const [followerDrafts, setFollowerDrafts] = useState({});

  const [claimTransferTeamId, setClaimTransferTeamId] = useState('');
  const [claimTransferTarget, setClaimTransferTarget] = useState('');
  const [claimTransferNote, setClaimTransferNote] = useState('');

  const handleOpenClaimTransfer = useCallback((teamId) => {
    setClaimTransferTarget('');
    setClaimTransferNote('');
    setClaimTransferTeamId(teamId);
  }, []);

  const handleConfirmClaimTransfer = useCallback(() => {
    if (!claimTransferTeamId || !claimTransferTarget) {
      return;
    }
    handleClaimAction(claimTransferTeamId, CLAIM_ACTION_TRANSFER, {
      assigneeEmail: claimTransferTarget,
      reasonNote: claimTransferNote.trim()
    });
    setClaimTransferTeamId('');
  }, [claimTransferNote, claimTransferTarget, claimTransferTeamId, handleClaimAction]);

  const handleFollowerAction = useCallback((teamId, action, email) => {
    if (typeof onPerimeterFollowerAction !== 'function' || !projectId || !teamId || !email) {
      return;
    }
    onPerimeterFollowerAction(projectId, teamId, action, email);
    if (action === FOLLOWER_ACTION_ADD) {
      setFollowerDrafts((prev) => ({ ...prev, [teamId]: '' }));
    }
  }, [onPerimeterFollowerAction, projectId]);

  const handleOpenClaimTakeover = useCallback((teamId) => {
    setClaimTakeoverReason(CLAIM_REASONS[0]);
    setClaimTakeoverNote('');
    setClaimTakeoverTeamId(teamId);
  }, []);

  const handleConfirmClaimTakeover = useCallback(() => {
    if (!claimTakeoverTeamId) {
      return;
    }
    handleClaimAction(claimTakeoverTeamId, CLAIM_ACTION_TAKEOVER, {
      reason: claimTakeoverReason,
      reasonNote: claimTakeoverNote.trim()
    });
    setClaimTakeoverTeamId('');
  }, [claimTakeoverNote, claimTakeoverReason, claimTakeoverTeamId, handleClaimAction]);

  const currentUserEmail = useMemo(
    () => normalizeEmail(currentUser?.mail || currentUser?.userPrincipalName || ''),
    [currentUser]
  );
  const currentUserDisplayName = useMemo(() => {
    const firstName = typeof currentUser?.givenName === 'string' ? currentUser.givenName.trim() : '';
    const lastName = typeof currentUser?.surname === 'string' ? currentUser.surname.trim() : '';
    const combined = `${firstName} ${lastName}`.trim();
    if (combined) {
      return combined;
    }
    const displayName = typeof currentUser?.displayName === 'string' ? currentUser.displayName.trim() : '';
    if (displayName) {
      return displayName;
    }
    return currentUserEmail;
  }, [currentUser, currentUserEmail]);
  const normalizedAdminEmails = useMemo(
    () => (Array.isArray(adminEmails) ? adminEmails.map(normalizeEmail).filter(Boolean) : []),
    [adminEmails]
  );
  const canBypassCompliancePerimeter = useMemo(
    () => (isAdminMode || isAdminConsole) && !!currentUserEmail && normalizedAdminEmails.includes(currentUserEmail),
    [isAdminMode, isAdminConsole, currentUserEmail, normalizedAdminEmails]
  );
  const complianceTeamIdsForUser = useMemo(() => {
    if (!currentUserEmail) {
      return new Set();
    }

    const matched = new Set();
    relevantTeams.forEach((team) => {
      const contacts = normalizeTeamContacts(team);
      const isMember = contacts.some((contact) => normalizeEmail(contact) === currentUserEmail);
      if (isMember && team?.id) {
        matched.add(team.id);
      }
    });
    return matched;
  }, [currentUserEmail, relevantTeams]);
  const normalizedSharedMembers = useMemo(
    () => (Array.isArray(sharedMembers) ? sharedMembers.filter(Boolean) : []),
    [sharedMembers]
  );
  const normalizedOwnerEmail = useMemo(() => normalizeEmail(ownerEmail), [ownerEmail]);
  const canReplyAsProjectContributor = useMemo(() => {
    if (!currentUserEmail) {
      return isProjectEditable && !projectId;
    }

    const isOwner = normalizedOwnerEmail.length > 0 && normalizedOwnerEmail === currentUserEmail;
    const isCoOwner = normalizedSharedMembers.some((member) => normalizeEmail(member) === currentUserEmail);
    return isOwner || isCoOwner || (isProjectEditable && !projectId);
  }, [currentUserEmail, isProjectEditable, normalizedOwnerEmail, normalizedSharedMembers, projectId]);
  const overviewTitleLabel = canReplyAsProjectContributor
    ? t('synthesisReport.overviewTitle')
    : t('synthesisReport.overviewTitleReader');
  // Un expert Compliance, ici, est un contact d'une équipe quelconque du référentiel — pas
  // seulement des équipes déjà pertinentes pour ce projet (`complianceTeamIdsForUser`) : c'est
  // justement lui qui peut repérer qu'une équipe absente de l'analyse devrait être sollicitée.
  const isComplianceExpertUser = useMemo(() => {
    if (!currentUserEmail) {
      return false;
    }
    return teams.some((team) => normalizeTeamContacts(team).some((contact) => normalizeEmail(contact) === currentUserEmail));
  }, [currentUserEmail, teams]);
  const canRequestAdditionalTeam =
    typeof onRequestAdditionalTeam === 'function'
    && (canBypassCompliancePerimeter || isComplianceExpertUser || canReplyAsProjectContributor);
  const normalizedValidationCommitteeConfig = useMemo(
    () => normalizeValidationCommitteeConfig(validationCommitteeConfig),
    [validationCommitteeConfig]
  );
  const validationCommittees = normalizedValidationCommitteeConfig.committees;
  const forcedCommitteeIds = useMemo(
    () => Array.from(new Set([
      ...(Array.isArray(complianceComments.forcedCommitteeIds) ? complianceComments.forcedCommitteeIds : []),
      ...getRequestedCommitteeIds(answers)
    ])),
    [answers, complianceComments.forcedCommitteeIds]
  );
  const triggeredValidationCommittees = useMemo(
    () =>
      getTriggeredValidationCommittees(normalizedValidationCommitteeConfig, {
        answers,
        analysis,
        relevantTeams,
        forcedCommitteeIds
      }),
    [analysis, answers, forcedCommitteeIds, normalizedValidationCommitteeConfig, relevantTeams]
  );
  const requiredValidationCommittees = useMemo(
    () => triggeredValidationCommittees.filter((committee) => committee.commentRequired),
    [triggeredValidationCommittees]
  );
  const committeeIdsForUser = useMemo(() => {
    const matched = new Set();
    if (!currentUserEmail) {
      return matched;
    }
    validationCommittees.forEach((committee) => {
      const isMember = (Array.isArray(committee?.emails) ? committee.emails : [])
        .some((email) => normalizeEmail(email) === currentUserEmail);
      if (isMember && committee?.id) {
        matched.add(committee.id);
      }
    });
    return matched;
  }, [currentUserEmail, validationCommittees]);
  // Expert = contact d'une équipe ou membre d'un comité qui n'est pas porteur du projet.
  const isExpertViewer = !canReplyAsProjectContributor
    && (isComplianceExpertUser || committeeIdsForUser.size > 0);
  // « Nouveau » = écrit par quelqu'un d'autre depuis la visite précédente de cette personne
  // (synthesisSeen.js, lu par App.jsx avant de marquer la visite en cours).
  const isNewSinceLastVisit = useCallback(
    (date, authorEmail) => Boolean(lastVisitAt)
      && typeof date === 'string'
      && date > lastVisitAt
      && normalizeEmail(authorEmail) !== currentUserEmail,
    [currentUserEmail, lastVisitAt]
  );
  const teamsWithNews = useMemo(() => {
    const ids = new Set();
    if (!lastVisitAt) {
      return ids;
    }
    relevantTeams.forEach((team) => {
      const entry = complianceComments.teams?.[team.id];
      const replies = Array.isArray(entry?.replies) ? entry.replies : [];
      const hasNewReply = replies.some((reply) => isNewSinceLastVisit(reply?.createdAt, reply?.authorEmail));
      const hasOpinion = Boolean(entry?.status) || Boolean(String(entry?.comment || '').trim());
      const hasNewOpinion = hasOpinion
        && !complianceTeamIdsForUser.has(team.id)
        && isNewSinceLastVisit(entry?.statusUpdatedAt, '');
      if (hasNewReply || hasNewOpinion) {
        ids.add(team.id);
      }
    });
    return ids;
  }, [complianceComments, complianceTeamIdsForUser, isNewSinceLastVisit, lastVisitAt, relevantTeams]);
  // Chaque risque se lit dans la carte de l'équipe qui le porte ; seuls ceux qu'aucune équipe
  // affichée ne porte gardent une section à part.
  const risksByTeamId = useMemo(() => {
    const displayedTeamIds = new Set(relevantTeams.map((team) => team.id));
    const byTeam = new Map();
    const unattached = [];
    (Array.isArray(analysis?.risks) ? analysis.risks : []).forEach((risk, index) => {
      const teamId = risk?.teamId || (Array.isArray(risk?.teams) ? risk.teams[0] : null);
      const keyed = { risk, key: `${teamId || 'none'}-${risk?.id || index}` };
      if (teamId && displayedTeamIds.has(teamId)) {
        byTeam.set(teamId, [...(byTeam.get(teamId) || []), keyed]);
      } else {
        unattached.push(keyed);
      }
    });
    return { byTeam, unattached };
  }, [analysis, relevantTeams]);
  const rankedRelevantTeams = useMemo(() => {
    return [...relevantTeams].sort((a, b) => {
      const newsRankA = teamsWithNews.has(a.id) ? 0 : 1;
      const newsRankB = teamsWithNews.has(b.id) ? 0 : 1;
      if (newsRankA !== newsRankB) {
        return newsRankA - newsRankB;
      }
      const statusRankA = TEAM_STATUS_RANK[getStoredTeamStatus(a.id)] ?? 1;
      const statusRankB = TEAM_STATUS_RANK[getStoredTeamStatus(b.id)] ?? 1;
      if (statusRankA !== statusRankB) {
        return statusRankA - statusRankB;
      }
      const priorityRankA = TEAM_PRIORITY_RANK[getTeamPriority(analysis, a.id)] ?? 1;
      const priorityRankB = TEAM_PRIORITY_RANK[getTeamPriority(analysis, b.id)] ?? 1;
      return priorityRankA - priorityRankB;
    });
  }, [relevantTeams, getStoredTeamStatus, analysis, teamsWithNews]);
  // Enregistrer un avis change le rang de la carte (un avis validé descend) : trié en direct,
  // la carte que l'expert vient de traiter quitterait l'écran. L'ordre par urgence ne
  // s'applique donc qu'à l'ouverture de la synthèse, les cartes restent en place ensuite ; le
  // liseré et le résumé replié disent le nouveau statut.
  const { items: sortedRelevantTeams } = useStableList(rankedRelevantTeams, {
    getId: getTeamId,
    resetKey: String(projectId ?? '')
  });
  const orderedRelevantTeams = useMemo(() => {
    if (!isExpertViewer) {
      return sortedRelevantTeams;
    }
    const mine = sortedRelevantTeams.filter((team) => complianceTeamIdsForUser.has(team.id));
    const others = sortedRelevantTeams.filter((team) => !complianceTeamIdsForUser.has(team.id));
    return [...mine, ...others];
  }, [isExpertViewer, sortedRelevantTeams, complianceTeamIdsForUser]);
  const ownTeams = useMemo(
    () => (isExpertViewer ? orderedRelevantTeams.filter((team) => complianceTeamIdsForUser.has(team.id)) : []),
    [complianceTeamIdsForUser, isExpertViewer, orderedRelevantTeams]
  );
  const otherTeams = useMemo(
    () => (isExpertViewer ? orderedRelevantTeams.filter((team) => !complianceTeamIdsForUser.has(team.id)) : []),
    [complianceTeamIdsForUser, isExpertViewer, orderedRelevantTeams]
  );
  const expertPerimeterNames = useMemo(() => {
    if (!isExpertViewer) {
      return [];
    }
    const teamNames = relevantTeams
      .filter((team) => complianceTeamIdsForUser.has(team.id))
      .map((team) => resolveLocalizedText(team.name, language));
    const committeeNames = validationCommittees
      .filter((committee) => committeeIdsForUser.has(committee.id))
      .map((committee) => committee.name);
    return [...teamNames, ...committeeNames].filter(Boolean);
  }, [isExpertViewer, relevantTeams, complianceTeamIdsForUser, validationCommittees, committeeIdsForUser, language]);
  const hasOpenedOverviewForExpertRef = useRef(false);
  useEffect(() => {
    if (!isExpertViewer || hasOpenedOverviewForExpertRef.current) {
      return;
    }
    hasOpenedOverviewForExpertRef.current = true;
    setIsOverviewOpen(true);
  }, [isExpertViewer]);
  // Parcours expert du guide : l'étape qui montre l'éditeur d'avis pointerait sinon un
  // formulaire fermé.
  useEffect(() => {
    if (!tourContext?.isActive) {
      return;
    }
    if (tourContext.activeStep === 'expert-opinion' && complianceTeamIdsForUser.size > 0) {
      setOpenTeamCommentEditors((previous) => {
        const missing = Array.from(complianceTeamIdsForUser).filter((teamId) => !previous[teamId]);
        if (missing.length === 0) {
          return previous;
        }
        const next = { ...previous };
        missing.forEach((teamId) => {
          next[teamId] = true;
        });
        return next;
      });
    }
  }, [tourContext, complianceTeamIdsForUser]);
  const hasOpenedOwnCommitteesRef = useRef(false);
  useEffect(() => {
    if (!isExpertViewer || committeeIdsForUser.size === 0 || hasOpenedOwnCommitteesRef.current) {
      return;
    }
    hasOpenedOwnCommitteesRef.current = true;
    openSection('committees');
  }, [isExpertViewer, committeeIdsForUser, openSection]);
  const reintegrableCommittees = useMemo(() => {
    if (!currentUserEmail || projectStatus !== 'submitted' || typeof onReintegrateInCommittee !== 'function') {
      return [];
    }
    return validationCommittees.filter(
      (committee) =>
        (Array.isArray(committee?.emails) ? committee.emails : []).some(
          (email) => normalizeEmail(email) === currentUserEmail
        )
        && !triggeredValidationCommittees.some((entry) => entry.id === committee.id)
    );
  }, [currentUserEmail, onReintegrateInCommittee, projectStatus, triggeredValidationCommittees, validationCommittees]);

  // Le porteur peut solliciter lui-même un comité ouvert à la demande (committeeRequests.js), sur
  // un projet déjà envoyé : les critères posés par le back-office disent quand il en a le droit.
  const canManageCommitteeRequests = projectStatus === 'submitted'
    && isProjectEditable
    && typeof onRequestCommittee === 'function';
  const requestableCommittees = useMemo(
    () => (canManageCommitteeRequests
      ? getRequestableValidationCommittees(normalizedValidationCommitteeConfig, {
        answers,
        analysis,
        relevantTeams,
        forcedCommitteeIds
      })
      : []),
    [analysis, answers, canManageCommitteeRequests, forcedCommitteeIds, normalizedValidationCommitteeConfig, relevantTeams]
  );
  const committeeRequests = useMemo(() => getCommitteeRequests(answers), [answers]);
  const meetingRequestedTeamIds = useMemo(() => new Set(getMeetingRequestedTeamIds(answers)), [answers]);
  const meetingRequestedCommitteeIds = useMemo(() => new Set(getMeetingRequestedCommitteeIds(answers)), [answers]);
  const meetingTeamNamesById = useMemo(() => relevantTeams.reduce((acc, team) => {
    if (team?.id) {
      acc[team.id] = resolveLocalizedText(team.name, language) || team.id;
    }
    return acc;
  }, {}), [language, relevantTeams]);
  const meetingCommitteeNamesById = useMemo(() => triggeredValidationCommittees.reduce((acc, committee) => {
    if (committee?.id) {
      acc[committee.id] = committee.name || committee.id;
    }
    return acc;
  }, {}), [triggeredValidationCommittees]);
  const meetingExpertTeamIds = useMemo(
    () => relevantTeams.map((team) => team?.id).filter((teamId) => complianceTeamIdsForUser.has(teamId)),
    [complianceTeamIdsForUser, relevantTeams]
  );
  // Présidence comprise : l'application informe tous les participants d'un comité.
  const meetingExpertCommitteeIds = useMemo(
    () => (currentUserEmail ? triggeredValidationCommittees : [])
      .filter((committee) => committee?.id && listCommitteeParticipants(committee)
        .some((participant) => participant.email === currentUserEmail))
      .map((committee) => committee.id),
    [currentUserEmail, triggeredValidationCommittees]
  );
  const handleWithdrawCommitteeRequest = useCallback(async (committee) => {
    if (typeof onWithdrawCommitteeRequest !== 'function') {
      return;
    }
    const hasUpcomingPassage = Boolean(projectId)
      && removeUpcomingProjectPassages(committeeSessions, projectId, { committeeId: committee.id }).length > 0;
    if (hasUpcomingPassage) {
      const confirmed = await requestConfirmation({
        title: t('committeeSessions.request.withdrawConfirm.title', { name: committee.name }),
        message: t('committeeSessions.request.withdrawConfirm.message'),
        confirmLabel: t('committeeSessions.request.withdrawConfirm.confirm'),
        cancelLabel: t('committeeSessions.request.withdrawConfirm.keep'),
        tone: 'danger'
      });
      if (!confirmed) {
        return;
      }
    }
    onWithdrawCommitteeRequest(committee.id);
  }, [committeeSessions, onWithdrawCommitteeRequest, projectId, t]);

  // Consultation par vagues (cf. stagedConsultation.js) : les périmètres que le porteur peut
  // choisir de solliciter, ceux qui attendent encore, et la vague de chacun des autres.
  const stagedConsultation = useMemo(() => getStagedConsultation(answers), [answers]);
  const solicitablePerimeters = useMemo(
    () => getSolicitablePerimeters({ answers, analysis }, {
      teams,
      validationCommitteeConfig: normalizedValidationCommitteeConfig
    }).map((perimeter) => ({
      key: perimeter.key,
      type: perimeter.type,
      id: perimeter.id,
      name: perimeter.type === PERIMETER_TYPE_TEAM
        ? (resolveLocalizedText(perimeter.team?.name, language) || perimeter.id)
        : (perimeter.committee?.name || perimeter.id)
    })),
    [analysis, answers, language, normalizedValidationCommitteeConfig, teams]
  );
  const deferredPerimeters = useMemo(() => {
    if (!stagedConsultation.isActive) {
      return [];
    }
    const solicited = new Set(stagedConsultation.solicited);
    return solicitablePerimeters.filter((perimeter) => !solicited.has(perimeter.key));
  }, [solicitablePerimeters, stagedConsultation]);
  const deferredPerimeterKeys = useMemo(
    () => new Set(deferredPerimeters.map((perimeter) => perimeter.key)),
    [deferredPerimeters]
  );
  const perimeterWaveByKey = useMemo(() => stagedConsultation.waves.reduce((acc, wave, index) => {
    wave.perimeters.forEach((key) => {
      if (!acc[key]) {
        acc[key] = { number: index + 1, at: wave.at };
      }
    });
    return acc;
  }, {}), [stagedConsultation]);
  const isPreliminaryRequest = projectStatus === 'submitted' && submissionKind === SUBMISSION_KIND_PRELIMINARY;
  const canSolicitPerimeters = isPreliminaryRequest
    && isProjectEditable
    && typeof onSolicitPerimeters === 'function';
  const hasSolicitedOpinion = useMemo(() => solicitablePerimeters.some((perimeter) => {
    if (deferredPerimeterKeys.has(perimeter.key)) {
      return false;
    }
    const entry = perimeter.type === PERIMETER_TYPE_TEAM
      ? complianceComments.teams?.[perimeter.id]
      : complianceComments.committees?.[perimeter.id];
    const status = typeof entry?.status === 'string' ? entry.status.trim() : '';
    const comment = typeof entry?.comment === 'string' ? entry.comment.trim() : '';
    return status.length > 0 || comment.length > 0;
  }), [complianceComments, deferredPerimeterKeys, solicitablePerimeters]);
  // Un expert d'un périmètre sollicité en premier doit savoir que d'autres attendent son avis.
  const isFirstWaveExpert = deferredPerimeters.length > 0 && (
    Array.from(complianceTeamIdsForUser).some(
      (teamId) => !deferredPerimeterKeys.has(buildPerimeterKey(PERIMETER_TYPE_TEAM, teamId))
    )
    || triggeredValidationCommittees.some((committee) => (
      !deferredPerimeterKeys.has(buildPerimeterKey(PERIMETER_TYPE_COMMITTEE, committee.id))
      && (Array.isArray(committee?.emails) ? committee.emails : [])
        .some((email) => normalizeEmail(email) === currentUserEmail)
    ))
  );
  const formatWaveDate = useCallback((value) => {
    if (!value) {
      return '';
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? ''
      : new Intl.DateTimeFormat(getLocaleTag(language), { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
  }, [language]);
  const renderPerimeterStage = (perimeterKey, hasOpinion) => {
    if (deferredPerimeterKeys.has(perimeterKey)) {
      return (
        <div className="mt-3 rounded-xl border border-dashed border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-700" role="status">
          <p className="font-semibold text-gray-800">{t('synthesisReport.stagedConsultation.deferredTitle')}</p>
          <p className="mt-1">{t('synthesisReport.stagedConsultation.deferredHint')}</p>
          {canSolicitPerimeters && (
            <button
              type="button"
              onClick={() => onSolicitPerimeters([perimeterKey])}
              className="mt-2 rounded-lg border border-blue-200 bg-white px-2 py-1 font-semibold text-blue-700 hover:bg-blue-50"
            >
              {t('synthesisReport.stagedConsultation.solicitNow')}
            </button>
          )}
        </div>
      );
    }
    const wave = perimeterWaveByKey[perimeterKey];
    if (!wave || hasOpinion) {
      return null;
    }
    return (
      <p className="mt-3 text-xs text-gray-600">
        {t('synthesisReport.stagedConsultation.solicitedWave', { wave: wave.number, date: formatWaveDate(wave.at) })}
      </p>
    );
  };

  const resolveTeamLabel = useCallback(
    (teamId) => {
      if (!teamId) {
        return '';
      }

      const teamMatch = teams.find(team => team?.id === teamId);
      return resolveLocalizedText(teamMatch?.name, language) || teamId;
    },
    [teams, language]
  );

  const normalizedProjectStatus =
    typeof projectStatus === 'string' ? projectStatus.toLowerCase() : null;
  const statusLabelMap = {
    draft: t('synthesisReport.statusDraft'),
    submitted: t('synthesisReport.statusSubmitted'),
    cancelled: t('synthesisReport.statusCancelled')
  };
  const statusClassMap = {
    draft: 'bg-yellow-100 text-yellow-800 border border-yellow-200',
    submitted: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
    cancelled: 'bg-gray-100 text-gray-700 border border-gray-200'
  };
  const projectStatusLabel = normalizedProjectStatus
    ? statusLabelMap[normalizedProjectStatus] || projectStatus
    : null;
  const projectStatusClasses = normalizedProjectStatus
    ? statusClassMap[normalizedProjectStatus] || 'bg-gray-100 text-gray-700 border border-gray-200'
    : '';

  const priorityColors = {
    critical: 'bg-red-100 text-red-800 border-red-300',
    elevated: 'bg-orange-100 text-orange-800 border-orange-300',
    standard: 'bg-blue-100 text-blue-800 border-blue-300'
  };

  const riskColors = {
    high: 'bg-red-50 border-red-300 text-red-900',
    medium: 'bg-orange-50 border-orange-300 text-orange-900',
    low: 'bg-green-50 border-green-300 text-green-900'
  };

  const riskLevelLabels = {
    high: t('backOffice.ruleEditor.riskLevelHigh'),
    medium: t('backOffice.ruleEditor.riskLevelMedium'),
    low: t('backOffice.ruleEditor.riskLevelLow')
  };

  const riskPriorityLabels = {
    critical: t('backOffice.ruleEditor.riskPriorityToAnticipateUrgently'),
    elevated: t('backOffice.ruleEditor.riskPriorityToAnticipate'),
    standard: t('backOffice.ruleEditor.riskPriorityToDo')
  };

  const vigilanceStatusClasses = {
    satisfied: 'bg-emerald-50 border-emerald-300 text-emerald-900',
    unknown: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    breach: 'bg-red-50 border-red-300 text-red-900'
  };


  const rankingQuestions = useMemo(
    () => (Array.isArray(questions) ? questions.filter(question => question?.type === 'ranking') : []),
    [questions]
  );

  const rankingResults = useMemo(() => {
    return rankingQuestions
      .map(question => {
        const config = normalizeRankingConfig(question.rankingConfig || {}, language);
        const answer = answers?.[question.id];
        const recommendations = computeRankingRecommendations(answer, config, 3, language);
        const formattedAnswer = formatAnswer(question, answer, language);
        const prioritizedOrder = Array.isArray(answer?.prioritized)
          ? answer.prioritized
          : config.criteria.map(item => item.id);
        const ignoredSet = new Set(Array.isArray(answer?.ignored) ? answer.ignored : []);
        const orderedCriteria = prioritizedOrder
          .map(id => config.criteria.find(criterion => criterion.id === id))
          .filter(Boolean)
          .filter(criterion => !ignoredSet.has(criterion.id));
        const ignoredCriteria = config.criteria.filter(criterion => ignoredSet.has(criterion.id));

        return {
          question,
          config,
          recommendations,
          formattedAnswer,
          orderedCriteria,
          ignoredCriteria
        };
      })
      .filter(entry => entry.recommendations.length > 0 && entry.formattedAnswer);
  }, [answers, rankingQuestions, language]);

  const timelineDetails = analysis?.timeline?.details || [];
  const vigilanceAlerts = (Array.isArray(analysis?.timeline?.vigilance)
    ? analysis.timeline.vigilance
    : [])
    .filter(alert => alert && alert.status !== 'breach')
    .map(alert => ({
      ...alert,
      requirementSummary: formatTimingRequirementSummary(questions, alert.timingConstraint, language, t),
      statusMessage: formatVigilanceStatusMessage(alert, language, t)
    }));

  const extractedProjectName = extractProjectName(answers, questions);
  const effectiveProjectName =
    typeof providedProjectName === 'string' && providedProjectName.trim().length > 0
      ? providedProjectName.trim()
      : extractedProjectName;

  const scrollShowcaseIntoView = useCallback(() => {
    const node = showcaseFallbackRef.current;

    if (node) {
      if (typeof node.scrollIntoView === 'function') {
        node.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }

    scrollAppTo({ top: 0, behavior: 'smooth' });
  }, [showcaseFallbackRef]);

  useEffect(() => {
    if (!isShowcaseFallbackOpen) {
      return;
    }

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        scrollShowcaseIntoView();
      });
    } else {
      scrollShowcaseIntoView();
    }
  }, [isShowcaseFallbackOpen, scrollShowcaseIntoView]);

  useEffect(() => {
    setComplianceCommentDrafts(
      buildComplianceCommentDrafts(complianceComments, relevantTeams, validationCommittees, analysis, language)
    );
  }, [complianceComments, relevantTeams, validationCommittees, analysis, language]);

  useEffect(() => {
    return () => {
      if (complianceCommentFeedbackTimeoutRef.current) {
        clearTimeout(complianceCommentFeedbackTimeoutRef.current);
      }
    };
  }, []);

  const scheduleComplianceFeedback = useCallback((targetId, message, durationMs = 4000) => {
    if (complianceCommentFeedbackTimeoutRef.current) {
      clearTimeout(complianceCommentFeedbackTimeoutRef.current);
    }

    setComplianceCommentFeedback({ targetId, message });

    complianceCommentFeedbackTimeoutRef.current = setTimeout(() => {
      setComplianceCommentFeedback(null);
    }, durationMs);
  }, []);

  const handleComplianceCommentSubmit = useCallback(
    ({ event, targetId, targetType }) => {
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }

      if (!canSaveComplianceComment) {
        return;
      }

      const isCommittee = targetType === 'committee';
      if (isCommittee && !canBypassCompliancePerimeter && !committeeIdsForUser.has(targetId)) {
        return;
      }
      const currentEntry = isCommittee
        ? complianceCommentDrafts.committees?.[targetId]
        : complianceCommentDrafts.teams?.[targetId];

      if (!currentEntry) {
        return;
      }

      const normalizedDraft =
        typeof currentEntry.comment === 'string' ? currentEntry.comment.replace(/\r\n/g, '\n') : '';
      const trimmedDraft = normalizedDraft.trim();
      const adminProxy = resolveAdminProxyForSave({
        canBypass: canBypassCompliancePerimeter,
        isPerimeterMember: isCommittee ? committeeIdsForUser.has(targetId) : complianceTeamIdsForUser.has(targetId),
        email: currentUserEmail
      });
      const nextEntry = {
        comment: trimmedDraft,
        status: currentEntry.status,
        statusUpdatedAt: new Date().toISOString(),
        replies: Array.isArray(currentEntry.replies) ? currentEntry.replies : [],
        attachments: normalizeCommentAttachments(currentEntry.attachments),
        ...(adminProxy ? { adminProxy } : {})
      };

      const nextComments = {
        teams: { ...(complianceComments?.teams || {}) },
        committees: { ...(complianceComments?.committees || {}) },
        forcedCommitteeIds: complianceComments?.forcedCommitteeIds || [],
        legacy: complianceComments?.legacy || ''
      };

      if (isCommittee && targetId) {
        nextComments.committees[targetId] = nextEntry;
      } else if (targetId) {
        nextComments.teams[targetId] = nextEntry;
      }

      updateComplianceComments({
        [COMPLIANCE_COMMENTS_KEY]: nextComments
      });

      setComplianceCommentDrafts((prev) => {
        const nextDrafts = {
          ...prev,
          teams: { ...(prev?.teams || {}) },
          committees: { ...(prev?.committees || {}) }
        };
        if (isCommittee && targetId) {
          nextDrafts.committees[targetId] = nextEntry;
        } else if (targetId) {
          nextDrafts.teams[targetId] = nextEntry;
        }
        return nextDrafts;
      });

      if (!isCommittee && targetId) {
        setTeamCollapsedOverrides((prev) => {
          if (!(targetId in prev)) {
            return prev;
          }
          const next = { ...prev };
          delete next[targetId];
          return next;
        });
        setOpenTeamCommentEditors((prev) => ({ ...prev, [targetId]: false }));
      }
      if (isCommittee && targetId) {
        const hasSavedContent = Boolean(currentEntry.status)
          || trimmedDraft.length > 0
          || normalizeCommentAttachments(currentEntry.attachments).length > 0;
        setClosedCommitteeEditors((prev) => ({ ...prev, [targetId]: hasSavedContent }));
      }

      const savedMessage = (trimmedDraft.length > 0 || normalizeCommentAttachments(currentEntry.attachments).length > 0)
        ? t('synthesisReport.commentSavedMessage')
        : t('synthesisReport.commentClearedMessage');

      // Rendre un avis sur son dernier périmètre ouvert fait passer le projet dans « Traités » :
      // on le dit ici, là où l'expert vient de cliquer, plutôt que de le laisser le découvrir
      // en revenant sur l'accueil.
      const myPerimeters = [
        ...Array.from(complianceTeamIdsForUser).map((id) => ({ type: 'team', id })),
        ...triggeredValidationCommittees
          .filter((committee) => committeeIdsForUser.has(committee.id))
          .map((committee) => ({ type: 'committee', id: committee.id }))
      ];
      const closesLastOpenPerimeter = !adminProxy
        && targetId
        && isPerimeterStatusSettled(currentEntry.status)
        && myPerimeters.some((perimeter) => perimeter.type === (isCommittee ? 'committee' : 'team') && perimeter.id === targetId)
        && myPerimeters.every((perimeter) => {
          if (perimeter.type === (isCommittee ? 'committee' : 'team') && perimeter.id === targetId) {
            return true;
          }
          return isPerimeterStatusSettled(
            perimeter.type === 'committee'
              ? complianceComments?.committees?.[perimeter.id]?.status
              : getStoredTeamStatus(perimeter.id)
          );
        });

      scheduleComplianceFeedback(
        `${targetType}-${targetId || 'committee'}`,
        closesLastOpenPerimeter
          ? `${savedMessage} ${t(isPreliminaryRequest
            ? 'synthesisReport.projectPreliminaryOpinionMessage'
            : 'synthesisReport.projectTreatedMessage')}`
          : savedMessage,
        closesLastOpenPerimeter ? 9000 : 4000
      );
    },
    [
      getStoredTeamStatus,
      isPreliminaryRequest,
      triggeredValidationCommittees,
      canSaveComplianceComment,
      canBypassCompliancePerimeter,
      committeeIdsForUser,
      complianceTeamIdsForUser,
      currentUserEmail,
      effectiveProjectName,
      complianceCommentDrafts,
      complianceComments,
      updateComplianceComments,
      scheduleComplianceFeedback,
      t
    ]
  );

  const handleComplianceCommentChange = useCallback(
    ({ targetId, targetType, field, value }) => {
      setComplianceCommentDrafts((prev) => {
        const nextDrafts = {
          ...prev,
          teams: { ...(prev?.teams || {}) },
          committees: { ...(prev?.committees || {}) }
        };
        if (targetType === 'committee' && targetId) {
          nextDrafts.committees[targetId] = {
            ...prev?.committees?.[targetId],
            [field]: value
          };
        } else if (targetId) {
          nextDrafts.teams[targetId] = {
            ...prev?.teams?.[targetId],
            [field]: value
          };
        }
        return nextDrafts;
      });

      if (complianceCommentFeedback) {
        if (complianceCommentFeedbackTimeoutRef.current) {
          clearTimeout(complianceCommentFeedbackTimeoutRef.current);
          complianceCommentFeedbackTimeoutRef.current = null;
        }
        setComplianceCommentFeedback(null);
      }
    },
    [complianceCommentFeedback]
  );

  // Sur SharePoint, le fichier part dans la bibliothèque CN-Documents et seul un lien est
  // conservé dans le commentaire ; hors SharePoint, createAttachmentFromFile retombe sur
  // une data URL comme auparavant.
  const [commentUploadProgress, setCommentUploadProgress] = useState(null);

  const uploadCommentAttachments = useCallback(async (files, { entityType, feedbackTargetId }) => {
    const safeFiles = Array.isArray(files) ? files : Array.from(files || []);
    const progressByFile = safeFiles.map(() => 0);
    setCommentUploadProgress({ targetId: feedbackTargetId, value: 0 });

    const uploads = await Promise.all(
      safeFiles.map(async (file, index) => {
        try {
          const attachment = await createAttachmentFromFile(file, {
            entityType,
            entityId: projectId || 'sans-projet',
            id: `attachment-${Date.now()}-${index}`,
            onProgress: (fraction) => {
              progressByFile[index] = fraction;
              setCommentUploadProgress({
                targetId: feedbackTargetId,
                value: progressByFile.reduce((sum, value) => sum + value, 0) / progressByFile.length
              });
            }
          });
          return {
            id: attachment.id,
            name: attachment.name,
            type: attachment.mimeType || '',
            size: attachment.size,
            url: attachment.url
          };
        } catch (error) {
          setComplianceCommentFeedback({
            targetId: feedbackTargetId,
            message: error?.message || t('synthesisReport.uploadFailedMessage')
          });
          return null;
        }
      })
    );

    setCommentUploadProgress(null);
    return uploads.filter(Boolean);
  }, [projectId, t]);



  const handleComplianceCommentFilesChange = useCallback(async ({ targetId, targetType, files }) => {
    const safeFiles = Array.isArray(files) ? files : Array.from(files || []);
    if (safeFiles.length === 0) {
      return;
    }

    const nextAttachments = await uploadCommentAttachments(safeFiles, {
      entityType: 'compliance-comment',
      feedbackTargetId: targetId
    });
    if (nextAttachments.length === 0) {
      return;
    }

    setComplianceCommentDrafts((prev) => {
      const nextDrafts = {
        ...prev,
        teams: { ...(prev?.teams || {}) },
        committees: { ...(prev?.committees || {}) }
      };

      if (targetType === 'committee' && targetId) {
        const current = normalizeCommentEntry(prev?.committees?.[targetId]);
        nextDrafts.committees[targetId] = {
          ...current,
          attachments: [...normalizeCommentAttachments(current.attachments), ...nextAttachments]
        };
      } else if (targetId) {
        const current = normalizeCommentEntry(prev?.teams?.[targetId]);
        nextDrafts.teams[targetId] = {
          ...current,
          attachments: [...normalizeCommentAttachments(current.attachments), ...nextAttachments]
        };
      }

      return nextDrafts;
    });
  }, [uploadCommentAttachments]);

  const handleComplianceCommentAttachmentRemove = useCallback(({ targetId, targetType, attachmentId }) => {
    setComplianceCommentDrafts((prev) => {
      const nextDrafts = {
        ...prev,
        teams: { ...(prev?.teams || {}) },
        committees: { ...(prev?.committees || {}) }
      };

      if (targetType === 'committee' && targetId) {
        const current = normalizeCommentEntry(prev?.committees?.[targetId]);
        nextDrafts.committees[targetId] = {
          ...current,
          attachments: normalizeCommentAttachments(current.attachments).filter((attachment) => attachment.id !== attachmentId)
        };
      } else if (targetId) {
        const current = normalizeCommentEntry(prev?.teams?.[targetId]);
        nextDrafts.teams[targetId] = {
          ...current,
          attachments: normalizeCommentAttachments(current.attachments).filter((attachment) => attachment.id !== attachmentId)
        };
      }

      return nextDrafts;
    });
  }, []);

  const handleComplianceReplyChange = useCallback((threadKey, value) => {
    setComplianceReplyDrafts(prev => ({
      ...prev,
      [threadKey]: {
        ...normalizeReplyDraft(prev?.[threadKey]),
        message: value
      }
    }));
  }, []);

  const handleComplianceReplyFilesChange = useCallback(async (threadKey, files) => {
    const safeFiles = Array.isArray(files) ? files : Array.from(files || []);
    if (safeFiles.length === 0) {
      return;
    }

    const nextAttachments = await uploadCommentAttachments(safeFiles, {
      entityType: 'compliance-reply',
      feedbackTargetId: threadKey
    });
    if (nextAttachments.length === 0) {
      return;
    }

    setComplianceReplyDrafts((prev) => {
      const current = normalizeReplyDraft(prev?.[threadKey]);
      return {
        ...prev,
        [threadKey]: {
          ...current,
          attachments: [...current.attachments, ...nextAttachments]
        }
      };
    });
  }, [uploadCommentAttachments]);

  const handleComplianceReplyAttachmentRemove = useCallback((threadKey, attachmentId) => {
    setComplianceReplyDrafts((prev) => {
      const current = normalizeReplyDraft(prev?.[threadKey]);
      return {
        ...prev,
        [threadKey]: {
          ...current,
          attachments: current.attachments.filter((attachment) => attachment.id !== attachmentId)
        }
      };
    });
  }, []);

  const handleComplianceReplySubmit = useCallback(
    ({ targetId, targetType }) => {
      if (!canSaveComplianceComment) {
        return;
      }

      const isPerimeterMember = targetType === 'committee'
        ? committeeIdsForUser.has(targetId)
        : complianceTeamIdsForUser.has(targetId);
      if (!canBypassCompliancePerimeter && !isPerimeterMember && !canReplyAsProjectContributor) {
        return;
      }

      const threadKey = `${targetType}-${targetId}`;
      const draft = normalizeReplyDraft(complianceReplyDrafts[threadKey]);
      const trimmed = draft.message.trim();

      if (!trimmed && draft.attachments.length === 0) {
        return;
      }

      const sourceEntry = targetType === 'committee'
        ? complianceComments.committees?.[targetId]
        : complianceComments.teams?.[targetId];
      const normalizedEntry = normalizeCommentEntry(sourceEntry);
      const reply = {
        id: `reply-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        message: trimmed,
        authorName: currentUserDisplayName || t('synthesisReport.defaultUserLabel'),
        authorEmail: currentUserEmail,
        createdAt: new Date().toISOString(),
        attachments: draft.attachments
      };
      const nextEntry = {
        ...normalizedEntry,
        replies: [...(normalizedEntry.replies || []), reply]
      };

      const nextComments = {
        teams: { ...(complianceComments?.teams || {}) },
        committees: { ...(complianceComments?.committees || {}) },
        forcedCommitteeIds: complianceComments?.forcedCommitteeIds || [],
        legacy: complianceComments?.legacy || ''
      };

      if (targetType === 'committee') {
        nextComments.committees[targetId] = nextEntry;
      } else {
        nextComments.teams[targetId] = nextEntry;
      }

      updateComplianceComments({
        [COMPLIANCE_COMMENTS_KEY]: nextComments
      });

      if (typeof onComplianceReplyNotification === 'function') {
        const lastExistingReply = Array.isArray(normalizedEntry.replies) && normalizedEntry.replies.length > 0
          ? normalizedEntry.replies[normalizedEntry.replies.length - 1]
          : null;
        onComplianceReplyNotification({
          targetId,
          targetType,
          replyId: reply.id,
          message: trimmed,
          projectName: effectiveProjectName,
          lastAuthorEmail: lastExistingReply?.authorEmail || '',
          lastAuthorName: lastExistingReply?.authorName || ''
        });
      }

      setComplianceReplyDrafts(prev => ({
        ...prev,
        [threadKey]: { message: '', attachments: [] }
      }));

      if (targetType === 'team' && targetId) {
        setOpenTeamReplyBoxes((prev) => ({ ...prev, [targetId]: false }));
      }

      scheduleComplianceFeedback(threadKey, t('synthesisReport.replyAddedMessage'));
    },
    [
      canSaveComplianceComment,
      canBypassCompliancePerimeter,
      canReplyAsProjectContributor,
      committeeIdsForUser,
      complianceTeamIdsForUser,
      complianceComments,
      complianceReplyDrafts,
      currentUserDisplayName,
      t,
      currentUserEmail,
      effectiveProjectName,
      onComplianceReplyNotification,
      updateComplianceComments,
      scheduleComplianceFeedback
    ]
  );

  const canReplyInThread = useCallback((targetType, targetId) => {
    if (!canSaveComplianceComment) {
      return false;
    }
    const isPerimeterMember = targetType === 'committee'
      ? committeeIdsForUser.has(targetId)
      : complianceTeamIdsForUser.has(targetId);
    return canBypassCompliancePerimeter || isPerimeterMember || canReplyAsProjectContributor;
  }, [
    canSaveComplianceComment,
    canBypassCompliancePerimeter,
    canReplyAsProjectContributor,
    committeeIdsForUser,
    complianceTeamIdsForUser
  ]);

  const getThreadSourceEntry = useCallback((targetType, targetId) => (
    targetType === 'committee'
      ? complianceComments.committees?.[targetId]
      : complianceComments.teams?.[targetId]
  ), [complianceComments]);

  const isReplyEditable = useCallback((targetType, targetId, replyId) => (
    canReplyInThread(targetType, targetId)
    && canEditThreadReply(normalizeCommentEntry(getThreadSourceEntry(targetType, targetId)).replies, replyId, currentUserEmail)
  ), [canReplyInThread, getThreadSourceEntry, currentUserEmail]);

  // Modifier sa réponse n'est pas une nouvelle activité : ni notification (`silent`), ni
  // relance du point « nouveau » côté expert/porteur, qui lisent `createdAt`.
  const handleComplianceReplyEditSubmit = useCallback(({ targetId, targetType, replyId, message }) => {
    if (!canReplyInThread(targetType, targetId)) {
      return;
    }

    const normalizedEntry = normalizeCommentEntry(getThreadSourceEntry(targetType, targetId));
    const nextReplies = applyThreadReplyEdit(normalizedEntry.replies, replyId, {
      message,
      userEmail: currentUserEmail
    });

    setReplyEdit(null);
    if (!nextReplies) {
      return;
    }

    const nextComments = {
      teams: { ...(complianceComments?.teams || {}) },
      committees: { ...(complianceComments?.committees || {}) },
      forcedCommitteeIds: complianceComments?.forcedCommitteeIds || [],
      legacy: complianceComments?.legacy || ''
    };
    const nextEntry = { ...normalizedEntry, replies: nextReplies };
    if (targetType === 'committee') {
      nextComments.committees[targetId] = nextEntry;
    } else {
      nextComments.teams[targetId] = nextEntry;
    }

    updateComplianceComments({ [COMPLIANCE_COMMENTS_KEY]: nextComments }, { silent: true });
    scheduleComplianceFeedback(`${targetType}-${targetId}`, t('synthesisReport.replyEditedMessage'));
  }, [
    canReplyInThread,
    complianceComments,
    currentUserEmail,
    getThreadSourceEntry,
    scheduleComplianceFeedback,
    t,
    updateComplianceComments
  ]);

  const renderThreadMessageBody = (message, { targetType, targetId, preview }) => {
    const isEditing = replyEdit?.replyId === message.id
      && replyEdit?.targetType === targetType
      && replyEdit?.targetId === targetId;
    const isReply = !message.id.startsWith('comment-');

    if (isEditing) {
      const hasAttachments = normalizeCommentAttachments(message.attachments).length > 0;
      const canSave = (replyEdit.value.trim().length > 0 || hasAttachments)
        && replyEdit.value.trim() !== message.message.trim();
      return (
        <div className="mt-2 space-y-2">
          <RichTextEditor
            id={`compliance-reply-edit-${message.id}`}
            compact
            value={replyEdit.value}
            onChange={(value) => setReplyEdit((prev) => (prev ? { ...prev, value } : prev))}
          />
          <p className="text-[11px] text-gray-500">{t('synthesisReport.editReplyNoNotificationHint')}</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canSave}
              onClick={() => handleComplianceReplyEditSubmit({
                targetId,
                targetType,
                replyId: message.id,
                message: replyEdit.value
              })}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                canSave ? 'bg-blue-600 text-white hover:bg-blue-700' : 'bg-gray-100 text-gray-400 cursor-not-allowed'
              }`}
            >
              {t('synthesisReport.saveReplyEditButton')}
            </button>
            <button
              type="button"
              onClick={() => setReplyEdit(null)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100"
            >
              {t('synthesisReport.cancelReplyEditButton')}
            </button>
          </div>
        </div>
      );
    }

    const canEdit = isReply && isReplyEditable(targetType, targetId, message.id);
    return (
      <>
        <p className="mt-1 text-sm text-gray-700 whitespace-pre-line">
          {renderTextWithLinks(preview)}
        </p>
        {(message.editedAt || canEdit) && (
          <div className="mt-1 flex items-center gap-2 text-[11px] text-gray-400">
            {message.editedAt && (
              <span
                data-testid="compliance-reply-edited"
                title={t('synthesisReport.replyEditedAt', { date: formatTimestamp(message.editedAt, language) })}
              >
                {t('synthesisReport.replyEditedLabel')}
              </span>
            )}
            {canEdit && (
              <button
                type="button"
                data-testid="compliance-reply-edit"
                onClick={() => setReplyEdit({ targetType, targetId, replyId: message.id, value: message.message })}
                className="font-semibold text-blue-600 hover:text-blue-700"
              >
                {t('synthesisReport.editReplyButton')}
              </button>
            )}
          </div>
        )}
      </>
    );
  };


  const getThreadMessages = useCallback((entry, authorLabel) => {
    const normalized = normalizeCommentEntry(entry);
    const messages = [];

    if (normalized.comment.trim().length > 0 || normalizeCommentAttachments(normalized.attachments).length > 0) {
      messages.push({
        id: `comment-${authorLabel || 'team'}`,
        message: normalized.comment,
        authorName: authorLabel || t('synthesisReport.defaultTeamLabel'),
        authorEmail: '',
        createdAt: '',
        attachments: normalizeCommentAttachments(normalized.attachments),
        adminProxy: normalized.adminProxy || null
      });
    }

    normalized.replies.forEach((reply) => {
      messages.push({
        id: reply.id,
        message: reply.message,
        authorName: reply.authorName || reply.authorEmail || t('synthesisReport.defaultUserLabel'),
        authorEmail: reply.authorEmail || '',
        createdAt: reply.createdAt,
        editedAt: reply.editedAt || '',
        attachments: normalizeCommentAttachments(reply.attachments)
      });
    });

    return messages;
  }, [t]);

  const revealTimeoutRef = useRef(null);
  const revealTeamTarget = useCallback((teamId, elementId) => {
    openSection('teams');
    setTeamCollapsedOverrides((previous) => ({ ...previous, [teamId]: false }));
    setExpandedThreads((previous) => ({ ...previous, [`team-${teamId}`]: true }));
    if (typeof document === 'undefined') {
      return;
    }
    let attempts = 0;
    clearTimeout(revealTimeoutRef.current);
    const tryReveal = () => {
      attempts += 1;
      const element = document.getElementById(elementId) || document.getElementById(`compliance-team-block-${teamId}`);
      if (element && (document.getElementById(elementId) || attempts >= 20)) {
        revealLinkTarget(element);
        return;
      }
      if (attempts < 20) {
        revealTimeoutRef.current = setTimeout(tryReveal, 100);
      }
    };
    revealTimeoutRef.current = setTimeout(tryReveal, 50);
  }, [openSection]);
  useEffect(() => () => clearTimeout(revealTimeoutRef.current), []);
  useEffect(() => {
    if (isAnswersPanelOpen) {
      answersPanelCloseRef.current?.focus();
    }
  }, [isAnswersPanelOpen]);
  const toggleThreadExpanded = useCallback((threadKey) => {
    setExpandedThreads(prev => ({
      ...prev,
      [threadKey]: true
    }));
  }, []);

  // Ouverture ciblée depuis la liste des projets à traiter (bouton "Ouvrir" côté expert/comité) :
  // on déplie le bloc concerné, on force le fil de discussion complet ouvert (sinon la réponse du
  // porteur peut être hors des deux derniers messages affichés), puis on scrolle vers la dernière
  // réponse du porteur si elle existe, sinon vers l'en-tête du bloc.
  const focusRevealTimeoutRef = useRef(null);
  useEffect(() => () => clearTimeout(focusRevealTimeoutRef.current), []);

  useEffect(() => {
    if (!focusPerimeter?.id || !focusPerimeter?.type) {
      return;
    }

    // Lien d'un mail qui relaie un message : l'avis du périmètre (`opinion`) ou une réponse
    // précise du fil. La cible peut ne plus exister (réponse supprimée, avis effacé) : on se
    // rabat alors sur la carte du périmètre, et faute de carte la page reste en haut.
    const targetMessage = typeof focusPerimeter.message === 'string' ? focusPerimeter.message : '';
    const candidateIds = [];

    if (focusPerimeter.type === 'team') {
      const team = relevantTeams.find((entry) => entry.id === focusPerimeter.id);
      if (team) {
        // La section est un accordéon : sans ça, le bloc visé n'est pas dans le DOM et le
        // lien de notification « ouvrir ce périmètre » n'ouvre rien.
        openSection('teams');
        setTeamCollapsedOverrides((prev) => ({ ...prev, [focusPerimeter.id]: false }));
        setExpandedThreads((prev) => ({ ...prev, [`team-${focusPerimeter.id}`]: true }));

        if (targetMessage === FOCUS_MESSAGE_OPINION) {
          candidateIds.push(`compliance-opinion-team-${focusPerimeter.id}`);
        } else if (targetMessage) {
          candidateIds.push(`compliance-message-${targetMessage}`);
        } else {
          const storedEntry = normalizeCommentEntry(complianceComments.teams?.[focusPerimeter.id]);
          const teamDisplayName = resolveLocalizedText(team.name, language);
          const teamContactEmailSet = new Set(
            normalizeTeamContacts(team).map((contact) => normalizeEmail(contact))
          );
          const ownerMessages = getThreadMessages(storedEntry, teamDisplayName).filter(
            (message) => !message.id.startsWith('comment-') && !teamContactEmailSet.has(normalizeEmail(message.authorEmail))
          );
          const lastOwnerMessage = ownerMessages[ownerMessages.length - 1];
          if (lastOwnerMessage) {
            candidateIds.push(`compliance-message-${lastOwnerMessage.id}`);
          }
        }
        candidateIds.push(`compliance-team-block-${focusPerimeter.id}`);
      }
    } else if (focusPerimeter.type === 'committee') {
      openSection('committees');
      setExpandedThreads((prev) => ({ ...prev, [`committee-${focusPerimeter.id}`]: true }));
      if (targetMessage === FOCUS_MESSAGE_OPINION) {
        candidateIds.push(`compliance-opinion-committee-${focusPerimeter.id}`);
      } else if (targetMessage) {
        candidateIds.push(`compliance-message-${targetMessage}`);
      }
      candidateIds.push(`compliance-committee-block-${focusPerimeter.id}`);
    }

    onFocusPerimeterHandled?.();

    if (candidateIds.length === 0 || typeof document === 'undefined') {
      return;
    }

    // Les sections et cartes dépliées ci-dessus ne sont dans le DOM qu'au rendu suivant : on
    // laisse quelques essais à la cible exacte avant de se contenter de la carte. Le minuteur
    // vit hors du cycle de l'effet : `onFocusPerimeterHandled` remet la cible à null, ce qui
    // relance l'effet, et un nettoyage lié à ce cycle annulerait le défilement avant qu'il ait lieu.
    let attempts = 0;
    clearTimeout(focusRevealTimeoutRef.current);
    const tryReveal = () => {
      attempts += 1;
      const isLastAttempt = attempts >= 20;
      const ids = isLastAttempt ? candidateIds : candidateIds.slice(0, 1);
      const element = ids.map((id) => document.getElementById(id)).find(Boolean);
      if (element) {
        if (targetMessage) {
          revealLinkTarget(element);
        } else if (typeof element.scrollIntoView === 'function') {
          element.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }
      if (!isLastAttempt) {
        focusRevealTimeoutRef.current = setTimeout(tryReveal, 100);
      }
    };
    focusRevealTimeoutRef.current = setTimeout(tryReveal, 50);
    // Une seule fois par arrivée : `complianceComments` & co. ne sont lus que pour choisir la cible.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusPerimeter]);

  const handleShareMemberAdd = useCallback((emails) => {
    if (typeof onShareProjectMember !== 'function') {
      return;
    }

    const normalized = normalizeEmail(Array.isArray(emails) ? emails[0] : emails);
    if (!normalized) {
      return;
    }

    onShareProjectMember(normalized);
    setShareMemberFeedback(t('synthesisReport.memberAddedTemplate', { email: normalized }));
  }, [onShareProjectMember, t]);

  const handleShareMemberRemove = useCallback((email) => {
    if (typeof onRemoveProjectMember !== 'function') {
      return;
    }

    onRemoveProjectMember(email);
  }, [onRemoveProjectMember]);

  const handleOpenShowcase = useCallback(() => {
    if (!canOpenProjectShowcase) {
      return;
    }

    if (typeof onOpenProjectShowcase === 'function') {
      onOpenProjectShowcase({
        projectId,
        projectName: effectiveProjectName,
        status: projectStatus,
        answers,
        analysis,
        relevantTeams,
        questions,
        timelineDetails
      });
      return;
    }

    setIsShowcaseFallbackOpen(true);

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        scrollShowcaseIntoView();
      });
    } else {
      scrollShowcaseIntoView();
    }
  }, [
    analysis,
    answers,
    effectiveProjectName,
    onOpenProjectShowcase,
    canOpenProjectShowcase,
    projectId,
    projectStatus,
    questions,
    relevantTeams,
    scrollShowcaseIntoView,
    timelineDetails
  ]);

  const handleCloseShowcase = useCallback(() => {
    setIsShowcaseFallbackOpen(false);
  }, []);

  const legacyComplianceComment = complianceComments.legacy?.trim() || '';
  const hasLegacyComplianceComment = legacyComplianceComment.length > 0;
  const committeeCommentMap = useMemo(() => {
    const nextMap = {};
    validationCommittees.forEach((committee) => {
      if (!committee?.id) {
        return;
      }
      nextMap[committee.id] = normalizeCommentEntry(complianceComments.committees?.[committee.id]);
    });
    return nextMap;
  }, [complianceComments.committees, validationCommittees]);
  const triggeredCommitteeIds = useMemo(
    () => new Set(triggeredValidationCommittees.map((committee) => committee.id)),
    [triggeredValidationCommittees]
  );
  const requiredCommitteeIds = useMemo(
    () => new Set(requiredValidationCommittees.map((committee) => committee.id)),
    [requiredValidationCommittees]
  );
  const committeesToDisplay = validationCommittees.filter((committee) => {
    if (canBypassCompliancePerimeter) {
      return true;
    }
    const hasComment = committeeCommentMap[committee.id]?.comment?.trim().length > 0;
    return triggeredCommitteeIds.has(committee.id) || hasComment;
  });
  if (isExpertViewer) {
    committeesToDisplay.sort(
      (a, b) => Number(committeeIdsForUser.has(b.id)) - Number(committeeIdsForUser.has(a.id))
    );
  }
  const shouldShowCommitteeSection = committeesToDisplay.length > 0 || requestableCommittees.length > 0;
  const shouldShowComplianceCommentsSection =
    canBypassCompliancePerimeter || relevantTeams.length > 0 || shouldShowCommitteeSection || hasLegacyComplianceComment;

  const getComplianceFeedbackMessage = useCallback(
    (targetId) => (complianceCommentFeedback?.targetId === targetId ? complianceCommentFeedback.message : null),
    [complianceCommentFeedback]
  );

  const teamsAvailableForRequest = useMemo(
    () => teams.filter((team) => team?.id && !relevantTeams.some((relevantTeam) => relevantTeam.id === team.id)),
    [teams, relevantTeams]
  );

  const handleRequestAdditionalTeam = useCallback(() => {
    if (typeof onRequestAdditionalTeam !== 'function' || !additionalTeamSelection) {
      return;
    }

    const requestedTeam = teams.find((team) => team?.id === additionalTeamSelection);
    onRequestAdditionalTeam(additionalTeamSelection);
    setAdditionalTeamSelection('');
    scheduleComplianceFeedback(
      'additional-team-request',
      t('synthesisReport.teamRequestSentMessage', {
        team: requestedTeam ? resolveLocalizedText(requestedTeam.name, language) : ''
      })
    );
  }, [additionalTeamSelection, language, onRequestAdditionalTeam, scheduleComplianceFeedback, t, teams]);

  const handleSubmitProject = useCallback((kind = SUBMISSION_KIND_FINAL, solicitedPerimeterKeys) => {
    if (!onSubmitProject) {
      return;
    }

    onSubmitProject({
      projectName: effectiveProjectName,
      answers,
      analysis,
      relevantTeams,
      timelineDetails,
      submissionKind: kind,
      ...(Array.isArray(solicitedPerimeterKeys) ? { solicitedPerimeterKeys } : {})
    });
  }, [analysis, answers, effectiveProjectName, onSubmitProject, relevantTeams, timelineDetails]);

  const handleSubmitPreliminary = useCallback(
    (solicitedPerimeterKeys) => handleSubmitProject(SUBMISSION_KIND_PRELIMINARY, solicitedPerimeterKeys),
    [handleSubmitProject]
  );

  const handleSubmitFinal = useCallback(
    () => handleSubmitProject(SUBMISSION_KIND_FINAL),
    [handleSubmitProject]
  );

  const renderTeamRisk = ({ risk, key }, { isCollapsedByDefault }) => {
    const isExpanded = riskExpandOverrides[key] !== undefined ? riskExpandOverrides[key] : !isCollapsedByDefault;
    const levelLabel = String(riskLevelLabels[risk.level] || risk.level).replace(/\s*\(.*\)\s*$/, '');
    const priorityLabel = riskPriorityLabels[risk.priority] || risk.priority;
    const descriptionText = resolveLocalizedText(risk.description, language);
    const mitigationText = resolveLocalizedText(risk.mitigation, language);
    const timingViolationMessage = formatRiskTimingViolation(risk.timingViolation, language, t);
    const toggle = () => setRiskExpandOverrides((previous) => ({ ...previous, [key]: !isExpanded }));
    const chips = (
      <>
        <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${riskColors[risk.level] || ''}`}>{levelLabel}</span>
        {priorityLabel && (
          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${priorityColors[risk.priority] || ''}`}>{priorityLabel}</span>
        )}
      </>
    );
    if (!isExpanded) {
      return (
        <div
          key={key}
          role="group"
          aria-label={t('synthesisReport.riskAriaLabelTemplate', { level: levelLabel })}
          className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700"
          data-testid={`team-risk-${key}`}
        >
          <button
            type="button"
            onClick={toggle}
            aria-expanded="false"
            title={t('synthesisReport.riskExpandAction')}
            className="inline-flex items-center gap-2 text-sm font-semibold text-gray-900"
          >
            <span aria-hidden="true" className="text-gray-500">▸</span>
            {t('synthesisReport.riskCardLabel')}
          </button>
          {chips}
          <span className="min-w-0 text-gray-900">{renderTextWithLinks(descriptionText)}</span>
        </div>
      );
    }
    return (
      <div
        key={key}
        role="group"
        aria-label={t('synthesisReport.riskAriaLabelTemplate', { level: levelLabel })}
        className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3"
        data-testid={`team-risk-${key}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggle}
            aria-expanded="true"
            className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500"
          >
            <span aria-hidden="true">▾</span>
            {t('synthesisReport.riskCardLabel')}
          </button>
          {chips}
        </div>
        <p className="text-base font-semibold text-gray-900">{renderTextWithLinks(descriptionText)}</p>
        {timingViolationMessage && (
          <p className="text-xs text-red-600">{timingViolationMessage}</p>
        )}
        {mitigationText && (
          <p className="text-sm leading-relaxed text-gray-700">
            <span className="font-semibold">{t('synthesisReport.riskMitigationLabel')}</span>{' '}
            {renderTextWithLinks(mitigationText)}
          </p>
        )}
      </div>
    );
  };

  const formMissingCount = Array.isArray(readiness?.levels)
    ? (readiness.levels.find((level) => level.id === 'advice')?.missing?.length || 0)
    : 0;

  const renderMaturingTeams = () => {
    const isSubmitted = normalizedProjectStatus === 'submitted';
    const linkClass = 'font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-800';
    const newsEntries = [];
    const unwrittenTeams = [];
    let teamsWithPointsCount = 0;
    orderedRelevantTeams.forEach((team) => {
      const teamName = resolveLocalizedText(team.name, language);
      const entry = complianceComments.teams?.[team.id];
      const replies = Array.isArray(entry?.replies) ? entry.replies : [];
      const contacts = new Set(normalizeTeamContacts(team).map((contact) => normalizeEmail(contact)));
      const hasPoints = Array.isArray(analysis.questions?.[team.id]) && analysis.questions[team.id].length > 0;
      if (hasPoints) {
        teamsWithPointsCount += 1;
      }
      if (teamsWithNews.has(team.id)) {
        const newReplies = replies.filter((reply) => isNewSinceLastVisit(reply?.createdAt, reply?.authorEmail));
        const latestReply = newReplies[newReplies.length - 1];
        const target = latestReply
          ? {
            elementId: `compliance-message-${latestReply.id}`,
            date: latestReply.createdAt,
            author: contacts.has(normalizeEmail(latestReply.authorEmail))
              ? t('synthesisReport.expertAuthorLabel')
              : (latestReply.authorName || latestReply.authorEmail || '')
          }
          : { elementId: `compliance-opinion-team-${team.id}`, date: entry?.statusUpdatedAt, author: t('synthesisReport.expertAuthorLabel') };
        newsEntries.push({ team, teamName, ...target });
      } else if (
        isSubmitted
        && hasPoints
        && !getStoredTeamStatus(team.id)
        && !replies.some((reply) => normalizeEmail(reply?.authorEmail) === currentUserEmail)
      ) {
        unwrittenTeams.push({ team, teamName });
      }
    });
    return (
      <div className="flex flex-col gap-1.5">
        <p className="m-0 text-xs font-semibold uppercase tracking-wide text-gray-500">
          {newsEntries.length > 0 ? t('synthesisReport.sinceLastVisitLabel') : t('synthesisReport.teamsLabel')}
        </p>
        {newsEntries.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-gray-700" data-testid="stakes-since-last-visit">
            {newsEntries.map((news) => (
              <li key={news.team.id} data-testid={`stakes-news-${news.team.id}`}>
                <strong className="text-gray-900">{news.teamName}</strong>
                {' · '}
                {t('synthesisReport.newsEntryTemplate', {
                  author: news.author,
                  date: news.date ? formatTimestamp(news.date, language) : ''
                })}
                <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                  {t('synthesisReport.newBadge')}
                </span>
                {' — '}
                <a
                  href={`#${news.elementId}`}
                  onClick={(event) => {
                    event.preventDefault();
                    revealTeamTarget(news.team.id, news.elementId);
                  }}
                  className={linkClass}
                >
                  {t('synthesisReport.readAction')}
                </a>
              </li>
            ))}
          </ul>
        )}
        {unwrittenTeams.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-gray-700">
            {unwrittenTeams.map((entry) => (
              <li key={entry.team.id} data-testid={`stakes-unwritten-${entry.team.id}`}>
                <strong className="text-gray-900">{entry.teamName}</strong>
                {' · '}
                {t('synthesisReport.notWrittenYet')}
                {' — '}
                <a
                  href={`#team-points-${entry.team.id}`}
                  onClick={(event) => {
                    event.preventDefault();
                    revealTeamTarget(entry.team.id, `team-points-${entry.team.id}`);
                  }}
                  className={linkClass}
                >
                  {t('synthesisReport.seePointsAction')}
                </a>
              </li>
            ))}
          </ul>
        )}
        {!isSubmitted && teamsWithPointsCount > 0 && (
          <p className="m-0 text-sm text-gray-700">
            {t('synthesisReport.pointsReceivedTemplate', { count: teamsWithPointsCount })}
          </p>
        )}
        {isSubmitted && newsEntries.length === 0 && unwrittenTeams.length === 0 && (
          <p className="m-0 text-sm text-gray-700">{t('synthesisReport.noNewsSinceLastVisit')}</p>
        )}
      </div>
    );
  };

  const requestKindLabel = submissionKind === SUBMISSION_KIND_PRELIMINARY
    ? t('synthesisReport.requestPreliminaryLabel')
    : t('synthesisReport.requestFinalLabel');
  const requestMetaLine = [
    requestKindLabel,
    lastSentAt ? t('synthesisReport.sentOnTemplate', { date: formatTimestamp(lastSentAt, language) }) : '',
    submissionVersion > 0 ? t('synthesisReport.versionTemplate', { version: submissionVersion }) : ''
  ].filter(Boolean).join(' · ');

  const openAnswersPanel = (trigger) => {
    answersPanelTriggerRef.current = trigger || null;
    setIsAnswersPanelOpen(true);
  };
  const closeAnswersPanel = () => {
    setIsAnswersPanelOpen(false);
    const trigger = answersPanelTriggerRef.current;
    if (trigger && typeof trigger.focus === 'function') {
      trigger.focus();
    }
  };

  const renderAnswerCards = () => (Array.isArray(questions) ? questions : []).map(q => {
                    if (!q || typeof q !== 'object') {
                      return null;
                    }

                    const answerValue = answers[q.id];
                    // Le doute ne remplace jamais la réponse : c'est une note à part, affichée en
                    // plus de la valeur donnée, jamais à sa place — y compris quand cette valeur
                    // est encore vide.
                    const hasDoubt = hasQuestionDoubt(answers, q.id);
                    const doubtText = getQuestionDoubtText(answers, q.id);
                    const shouldRenderCard = isAnswerProvided(answerValue) || q.required || hasDoubt;

                    if (!shouldRenderCard) {
                      return null;
                    }

                    const missingInfoLabel = t('synthesisReport.missingInfoLabel');
                    const displayValue = formatOverviewValue(q, answerValue, missingInfoLabel, language);
                    const questionText = resolveLocalizedText(q.question, language);

                    return (
                      <div key={q.id} className="bg-white rounded-lg p-4 border border-gray-200">
                        <div className="flex items-start justify-between gap-3 mb-1">
                          <p className="m-0 text-sm text-gray-600">{questionText}</p>
                          {typeof onNavigateToQuestion === 'function' && isProjectEditable && (
                            <button
                              type="button"
                              onClick={() => onNavigateToQuestion(q.id)}
                              className="flex items-center justify-center w-8 h-8 rounded-full border border-gray-200 text-gray-500 hover:text-blue-600 hover:border-blue-200 hover:bg-blue-50 transition-colors"
                              aria-label={t('synthesisReport.editAnswerAriaLabelTemplate', { question: questionText })}
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        {(() => {
                          const resolvedValue = displayValue || missingInfoLabel;
                          const isMissingInfo = resolvedValue === missingInfoLabel;
                          const answerFiles = q.type === 'file'
                            ? (Array.isArray(answerValue) ? answerValue : answerValue ? [answerValue] : [])
                                .filter((file) => file && typeof file === 'object' && typeof file.url === 'string' && file.url.trim().length > 0)
                            : [];

                          return (
                            <>
                              {answerFiles.length > 0 ? (
                                <ul className="space-y-1">
                                  {answerFiles.map((file, index) => (
                                    <li key={`${file.url}-${index}`} className="font-semibold text-gray-900">
                                      <a
                                        href={file.url.trim()}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-blue-600 underline"
                                      >
                                        {file.name || resolvedValue}
                                      </a>
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <p
                                  className={`m-0 font-semibold whitespace-pre-line ${
                                    isMissingInfo ? 'text-rose-400' : 'text-gray-900'
                                  }`}
                                >
                                  {renderTextWithLinks(resolvedValue)}
                                </p>
                              )}
                              {hasDoubt && (
                                <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                                  <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                                    <AlertTriangle className="w-4 h-4 shrink-0" />
                                    {t('synthesisReport.overviewDoubtHeading')}
                                  </p>
                                  {doubtText.trim().length > 0 && (
                                    <p className="mt-1 text-xs text-amber-800 whitespace-pre-line">
                                      {doubtText}
                                    </p>
                                  )}
                                  {/* La validation définitive n'accepte aucun doute : le dire ici,
                                      là où le porteur relit ses réponses, plutôt qu'au moment où
                                      le bouton est grisé. */}
                                  <p className="mt-1 text-xs text-amber-700">
                                    {canReplyAsProjectContributor
                                      ? t('synthesisReport.overviewDoubtBlocksValidation')
                                      : t('synthesisReport.overviewDoubtRaisedByOwner')}
                                  </p>
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    );
                  });

  const renderOpinionsSummary = () => {
    const givenCount = ['validated', 'validated_with_conditions', 'not_concerned', 'rejected']
      .reduce((sum, status) => sum + (teamStatusSummary[status] || 0), 0);
    const pendingCount = teamStatusSummary.pending_information || 0;
    const awaitedCount = teamStatusSummary[''] || 0;
    const chipClass = 'rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-700';
    return (
      <div className="mb-4 flex flex-col gap-2" data-testid="stakes-opinions-summary">
        <h2 className="m-0 text-lg font-bold text-gray-800">{t('synthesisReport.opinionsTitle')}</h2>
        <p className="m-0 text-sm text-gray-600">{requestMetaLine}</p>
        <div className="flex flex-wrap gap-1.5">
          {givenCount > 0 && <span className={chipClass}>{t('synthesisReport.opinionsGivenTemplate', { count: givenCount })}</span>}
          {pendingCount > 0 && <span className={chipClass}>{t('synthesisReport.opinionsPendingInfoTemplate', { count: pendingCount })}</span>}
          {awaitedCount > 0 && <span className={chipClass}>{t('synthesisReport.opinionsAwaitedTemplate', { count: awaitedCount })}</span>}
        </div>
        <button
          type="button"
          onClick={() => handleNavigateToSection('teams', 'synthesis-section-teams')}
          className="self-start text-sm font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-800"
        >
          {t('synthesisReport.opinionsDetailAction')}
        </button>
      </div>
    );
  };

  const renderProjectSteps = () => {
    const isSubmitted = normalizedProjectStatus === 'submitted';
    const steps = ['draft', 'preliminary', 'validation', 'launch'];
    const currentStep = isLaunched || roundStatus?.isRequested
      ? 'launch'
      : isSubmitted
        ? (submissionKind === SUBMISSION_KIND_PRELIMINARY ? 'preliminary' : 'validation')
        : 'draft';
    const currentIndex = steps.indexOf(currentStep);
    const labels = {
      draft: t('synthesisReport.stepDraft'),
      preliminary: t('synthesisReport.stepPreliminary'),
      validation: t('synthesisReport.stepValidation'),
      launch: t('synthesisReport.stepLaunch')
    };
    return (
      <ol
        aria-label={t('synthesisReport.stepsAriaLabel')}
        className="m-0 flex list-none flex-wrap items-center gap-x-2.5 gap-y-1 p-0 px-1 text-xs"
      >
        {steps.map((step, index) => {
          const isCurrent = index === currentIndex;
          const isDone = index < currentIndex;
          return (
            <React.Fragment key={step}>
              {index > 0 && <li aria-hidden="true" className="h-px w-6 bg-slate-300" />}
              <li
                aria-current={isCurrent ? 'step' : undefined}
                className={`flex items-center gap-2 ${isCurrent ? 'font-semibold text-blue-800' : isDone ? 'text-gray-700' : 'text-gray-500'}`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 rounded-full ${isCurrent ? 'bg-blue-600' : isDone ? 'bg-gray-500' : 'border-2 border-gray-400'}`}
                />
                {labels[step]}
                {isCurrent && <span className="font-normal">{t('synthesisReport.stepCurrentSuffix')}</span>}
              </li>
            </React.Fragment>
          );
        })}
      </ol>
    );
  };

  const teamsHeadingLabel = t('synthesisReport.teamsHeadingLabel');
  const headingProjectName = stripRichTextToPlainText(effectiveProjectName).trim();

  const handleNavigateToSection = useCallback((key, elementId) => {
    if (key === 'overview') {
      setIsOverviewOpen(true);
    } else {
      openSection(key);
    }

    if (typeof document === 'undefined') {
      return;
    }

    // Le panneau n'entre dans le DOM qu'au rendu suivant : viser l'ancre tout de suite
    // calerait le défilement sur la hauteur repliée de la section.
    const timeoutId = setTimeout(() => {
      const element = document.getElementById(elementId);
      if (element && typeof element.scrollIntoView === 'function') {
        element.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 50);

    return () => clearTimeout(timeoutId);
  }, [openSection]);

  // « 5 sans statut » ne résumait rien : le nombre total est déjà dans le titre de la section,
  // et cette pastille grise par défaut occupait la place de celles qui, elles, disent quelque
  // chose. La ligne disparaît donc tant qu'aucun avis n'a été rendu.
  const teamStatusSummaryEntries = useMemo(
    () => TEAM_STATUS_SUMMARY_ORDER.filter(
      (entry) => entry.value !== '' && (teamStatusSummary[entry.value] || 0) > 0
    ),
    [teamStatusSummary]
  );


  return (
    <div className={`min-h-screen bg-gradient-to-br from-blue-50 to-blue-100 px-4 py-6 sm:px-8 sm:py-10 ${isAnswersPanelOpen ? 'cn-answers-panel-open' : ''}`}>
      {/* Titre, rail et colonne forment une seule cible pour le tour guidé : l'étape qui
          présente les enjeux décrit les trois ensemble. */}
      <div className="max-w-6xl mx-auto" data-tour-id="synthesis-summary">
      {/* Le titre couvre toute la largeur : sur mobile les deux colonnes s'empilent, et le
          rail se retrouverait sinon au-dessus du nom de l'écran. */}
      <div className="max-w-6xl mx-auto mb-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl font-bold text-gray-800 sm:text-4xl">
              {t('synthesisReport.title')}
              {headingProjectName.length > 0 && (
                <React.Fragment>
                  <span className="text-gray-300 font-normal" aria-hidden="true"> — </span>
                  <span className="text-blue-700">{headingProjectName}</span>
                </React.Fragment>
              )}
            </h1>
            {projectStatusLabel && !(isProjectEditable && normalizedProjectStatus !== 'cancelled') && (
              <span
                className={`inline-flex items-center self-start rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wide ${projectStatusClasses}`}
              >
                {t('synthesisReport.statusLabelTemplate', { status: projectStatusLabel })}
              </span>
            )}
            {!isProjectEditable && (
              <p className="text-sm text-gray-500">
                {isExpertViewer
                  ? (expertPerimeterNames.length > 0
                    ? t('synthesisReport.expertViewNoticeTemplate', { perimeters: expertPerimeterNames.join(', ') })
                    : t('synthesisReport.expertViewNoticeGeneric'))
                  : t('synthesisReport.notEditableNotice')}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center w-full lg:w-auto">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-all w-full sm:w-auto text-center"
                >
                  {t('synthesisReport.editAnswersAction')}
                </button>
              )}
              {(onShareProjectMember || onRemoveProjectMember) && (
                <button
                  type="button"
                  onClick={() => {
                    const element = typeof document !== 'undefined' ? document.getElementById('synthesis-share-section') : null;
                    if (element) {
                      revealLinkTarget(element);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-all w-full sm:w-auto text-center"
                >
                  {t('synthesisReport.membersButtonTemplate', { count: 1 + normalizedSharedMembers.length })}
                </button>
              )}
              {canOpenProjectShowcase && (
                <button
                  type="button"
                  onClick={handleOpenShowcase}
                  className="px-4 py-2 bg-white border border-blue-200 text-blue-600 hover:bg-blue-50 rounded-lg font-medium transition-all flex items-center justify-center w-full sm:w-auto text-sm sm:text-base"
                  data-tour-id="synthesis-showcase"
                >
                  <Sparkles className="w-4 h-4 mr-2" />
                  {t('synthesisReport.projectShowcaseButton')}
                </button>
              )}
            </div>

          </div>
        </div>
      </div>
      {/* Deux colonnes, comme le questionnaire : le rail porte ce qu'il faut décider (palier
          atteint, action, sommaire) et reste visible au défilement, la colonne de droite porte
          ce qu'il faut lire. Avant, l'action principale disparaissait dès qu'on descendait
          consulter ses risques. */}
      <div className="max-w-6xl mx-auto flex flex-col gap-4">
        <ProjectHoldPanel
          projectStatus={projectStatus}
          answers={answers}
          canManage={isProjectEditable && typeof onSetProjectHold === 'function'}
          onSetHold={onSetProjectHold}
          onResume={onResumeProject}
          onConfirmActivity={onConfirmProjectActivity}
          language={language}
          t={t}
        />
        {isProjectEditable && (
          <>
            {renderProjectSteps()}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start" data-testid="stakes-top">
              <section
                aria-labelledby="stakes-maturing-heading"
                className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-xl"
              >
                <h2 id="stakes-maturing-heading" className="m-0 text-lg font-bold text-gray-800">
                  {t('synthesisReport.maturingTitle')}
                </h2>
                {renderMaturingTeams()}
                <div className="flex flex-col gap-1.5 border-t border-gray-100 pt-3">
                  <p className="m-0 text-xs font-semibold uppercase tracking-wide text-gray-500">{t('synthesisReport.showcaseLabel')}</p>
                  <p className="m-0 text-sm text-gray-700">
                    {showcaseFeedbackCount > 0
                      ? t('synthesisReport.showcaseFeedbackTemplate', { count: showcaseFeedbackCount })
                      : `${t('synthesisReport.showcaseInviteHint')} ${t('synthesisReport.showcaseNoFeedback')}`}
                  </p>
                  {canOpenProjectShowcase && (
                    <button
                      type="button"
                      onClick={handleOpenShowcase}
                      className="self-start rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                    >
                      {t('synthesisReport.openShowcaseAction')}
                    </button>
                  )}
                </div>
                <div className="flex flex-col gap-1.5 border-t border-gray-100 pt-3">
                  <p className="m-0 text-xs font-semibold uppercase tracking-wide text-gray-500">{t('synthesisReport.formLabel')}</p>
                  <p className="m-0 text-sm text-gray-700">
                    {formMissingCount === 0 && openQuestionDoubts.length === 0
                      ? t('synthesisReport.formComplete')
                      : [
                        formMissingCount > 0 ? t('synthesisReport.formMissingTemplate', { count: formMissingCount }) : '',
                        openQuestionDoubts.length > 0 ? t('synthesisReport.formDoubtsTemplate', { count: openQuestionDoubts.length }) : ''
                      ].filter(Boolean).join(' · ')}
                  </p>
                  {typeof onBack === 'function' && (
                    <button
                      type="button"
                      onClick={onBack}
                      className="self-start rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                    >
                      {t('synthesisReport.editAnswersAction')}
                    </button>
                  )}
                </div>
              </section>
              <div className="rounded-2xl bg-white shadow-xl">
                <ProjectReadinessPanel
                  readiness={readiness}
                  openQuestionDoubts={openQuestionDoubts}
                  isSubmitted={normalizedProjectStatus === 'submitted'}
                  submissionKind={submissionKind}
                  notifiedTeamNames={relevantTeams.map((team) => resolveLocalizedText(team.name, language))}
                  onSubmitPreliminary={handleSubmitPreliminary}
                  onSubmitFinal={handleSubmitFinal}
                  onNavigateToQuestion={onNavigateToQuestion}
                  pendingChanges={pendingChanges}
                  hasSentSnapshot={hasSentSnapshot}
                  submissionVersion={submissionVersion}
                  lastSentAt={lastSentAt}
                  onSendUpdate={onSendUpdate}
                  solicitablePerimeters={solicitablePerimeters}
                  deferredPerimeters={deferredPerimeters}
                  hasSolicitedOpinion={hasSolicitedOpinion}
                  onSolicitPerimeters={canSolicitPerimeters ? onSolicitPerimeters : undefined}
                  onEditProject={onBack}
                  launchSignal={launchSignal}
                  roundStatus={roundStatus}
                  onRequestFinalValidation={onRequestFinalValidation}
                  isLaunched={isLaunched}
                  canDeclareLaunch={canDeclareLaunch}
                  onDeclareLaunch={onDeclareLaunch}
                  opinionsSummary={renderOpinionsSummary()}
                />
              </div>
            </div>
          </>
        )}

        {isExpertViewer && normalizedProjectStatus === 'submitted' && (
          <p
            role="status"
            className="m-0 flex flex-wrap items-center gap-2.5 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700"
            data-testid="stakes-request-banner"
          >
            <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800">{requestKindLabel}</span>
            <span>
              {submissionKind === SUBMISSION_KIND_PRELIMINARY
                ? t('synthesisReport.requestPreliminaryHint')
                : t('synthesisReport.requestFinalHint')}
            </span>
            {lastSentAt && (
              <span className="text-gray-500">· {t('synthesisReport.sentOnTemplate', { date: formatTimestamp(lastSentAt, language) })}</span>
            )}
          </p>
        )}

        {!isProjectEditable && canDeclareLaunch && typeof onDeclareLaunch === 'function' && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-700">
            <span className="font-semibold text-gray-900">
              {isLaunched ? t('synthesisReport.launchDeclaredTitle') : t('synthesisReport.launchQuestionTitle')}
            </span>
            <span className="text-xs text-gray-500">
              {isLaunched ? t('synthesisReport.launchDeclaredHint') : t('synthesisReport.launchQuestionHint')}
            </span>
            <button
              type="button"
              onClick={() => onDeclareLaunch(!isLaunched)}
              className="ml-auto px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-gray-800 hover:bg-gray-100 transition-all"
            >
              {isLaunched
                ? t('synthesisReport.readiness.launch.revertLaunchAction')
                : t('synthesisReport.readiness.launch.declareLaunchAction')}
            </button>
          </div>
        )}
        <div
          className="w-full min-w-0 bg-white rounded-2xl shadow-xl p-6 sm:p-8 mb-6"
          role="region"
          aria-label={t('synthesisReport.projectSynthesisAriaLabel')}
        >

          {/* Un seul endroit pour ce message : il était rendu à l'identique en tête des
              équipes et en tête des risques. */}
          {hasIncompleteAnswers && (
            <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <Info className="mt-0.5 h-5 w-5 flex-shrink-0" />
              <p>{t('synthesisReport.incompleteAnswersMessage')}</p>
            </div>
          )}

          {hasSaveFeedback && (
            <div className="mb-6" role="status" aria-live="polite">
              <div
                className={`flex items-start gap-3 rounded-xl border p-4 text-sm ${
                  isSaveSuccess
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {isSaveSuccess ? (
                  <CheckCircle className="mt-0.5 h-5 w-5" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-5 w-5" />
                )}
                <div className="flex-1">
                  <p className="font-medium">{saveFeedback.message}</p>
                </div>
                {typeof onDismissSaveFeedback === 'function' && (
                  <button
                    type="button"
                    onClick={onDismissSaveFeedback}
                    className="text-xs font-semibold uppercase tracking-wide text-current hover:underline focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-white focus:ring-current rounded"
                  >
                    {t('synthesisReport.closeButton')}
                  </button>
                )}
              </div>
            </div>
          )}


          <CollapsibleSection
            sectionId="synthesis-section-teams"
            headingId="teams-heading"
            tourId="synthesis-teams"
            icon={<Users className="w-5 h-5 flex-shrink-0 text-blue-600" aria-hidden="true" />}
            title={t('synthesisReport.teamsHeadingTemplate', { label: teamsHeadingLabel, count: relevantTeams.length })}
            isOpen={openSections.teams}
            onToggle={() => toggleSection('teams')}
          >
            {teamStatusSummaryEntries.length > 0 && (
              <div className="mb-4 flex flex-wrap gap-2">
                {teamStatusSummaryEntries.map((entry) => (
                  <span
                    key={entry.value}
                    className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-xs font-semibold text-gray-700"
                  >
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: TEAM_STATUS_ACCENT_COLOR[entry.value] }} />
                    {teamStatusSummary[entry.value]} {t(`synthesisReport.${entry.labelKey}`).toLowerCase()}
                  </span>
                ))}
              </div>
            )}
            {projectStatus === 'submitted' && (
              <MeetingRequestPanel
                answers={answers}
                currentUserEmail={currentUserEmail}
                expertTeamIds={meetingExpertTeamIds}
                expertCommitteeIds={meetingExpertCommitteeIds}
                teamNamesById={meetingTeamNamesById}
                committeeNamesById={meetingCommitteeNamesById}
                canRequest={typeof onRequestMeeting === 'function'}
                canOrganize={isProjectEditable && typeof onOrganizeMeeting === 'function'}
                onRequest={onRequestMeeting}
                onRespond={onRespondToMeeting}
                onOrganize={onOrganizeMeeting}
                language={language}
                t={t}
              />
            )}
            {isFirstWaveExpert && (
              <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900" role="status">
                {t('synthesisReport.stagedConsultation.firstWaveBanner', {
                  perimeters: deferredPerimeters.map((perimeter) => perimeter.name).join(', ')
                })}
              </div>
            )}
            <div className="grid grid-cols-1 gap-4">
              {sharedTeamBlocks.map((block) => (
                <div
                  key={`shared-${block.ruleId || block.ruleName}`}
                  className="bg-blue-50 rounded-xl p-6 border-2 border-blue-200"
                  role="article"
                  aria-label={t('synthesisReport.sharedBlockAriaLabelTemplate', { ruleName: block.ruleName || t('synthesisReport.ruleFallback') })}
                >
                  <h3 className="text-lg font-bold text-blue-900">
                    {block.ruleName || t('synthesisReport.unnamedRuleFallback')}
                  </h3>
                  <p className="mt-2 text-sm text-blue-800">
                    {t('synthesisReport.sharedBlockForTemplate', { teamNames: block.teamNames.join(' · ') })}
                  </p>
                  {block.questions.length > 0 && (
                    <div className="mt-4">
                      <h4 className="text-sm font-semibold text-blue-900 mb-2">{t('synthesisReport.pointsToPrepareSharedTitle')}</h4>
                      <ul className="space-y-1">
                        {block.questions.map((question, idx) => (
                          <li key={idx} className="text-sm text-blue-900 flex">
                            <span className="mr-2">•</span>
                            <span>{renderTextWithLinks(question.text)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ))}
              {(() => {
                const renderTeamCard = (team) => {
                const teamPriority = getTeamPriority(analysis, team.id);
                const teamQuestions = analysis.questions?.[team.id];
                // Les membres réellement sollicités pour ce projet : une équipe peut router
                // ses sollicitations selon des critères par membre (cf. teamMemberRules.js).
                // Dès qu'un membre a pris le projet en charge, le porteur n'a plus une liste
                // d'adresses mais un interlocuteur nommé — c'est le gain le plus visible de la
                // prise en charge côté porteur.
                const teamClaim = getPerimeterClaim(complianceComments.teams?.[team.id]);
                const teamClaimAssigneeLabel = teamClaim
                  ? (teamClaim.assigneeName || teamClaim.assigneeEmail)
                  : '';
                // Les collègues ajoutés au suivi du projet (perimeterFollowers.js) reçoivent les
                // notifications en plus du référent : ils font donc partie de la ligne de contact.
                const teamFollowerContacts = resolveTeamFollowerContacts(team, answers);
                const teamFollowerEntries = getPerimeterFollowers(complianceComments.teams?.[team.id]);
                // Ajouter quelqu'un qui reçoit déjà tout garde son sens : l'ajout tient encore
                // quand un collègue prend ensuite le projet en charge.
                const teamFollowerEmailSet = new Set(teamFollowerContacts.map((contact) => normalizeEmail(contact)));
                const teamFollowerCandidates = normalizeTeamContacts(team).filter((contact) => {
                  const key = normalizeEmail(contact);
                  return !teamFollowerEmailSet.has(key) && key !== teamClaim?.assigneeEmail;
                });
                const teamContactLabel = teamClaim
                  ? [
                    teamClaim.assigneeName
                      ? `${teamClaim.assigneeName} (${teamClaim.assigneeEmail})`
                      : teamClaim.assigneeEmail,
                    ...teamFollowerContacts.filter((contact) => normalizeEmail(contact) !== teamClaim.assigneeEmail)
                  ].join(' · ')
                  : resolveTeamRecipients(team, answers).join(' · ');
                const isTeamClaimMine = isClaimedBy(teamClaim, currentUserEmail);
                const isTeamClaimTaken = isClaimedByOther(teamClaim, currentUserEmail);
                const canActOnTeamClaim = isClaimActionAvailable
                  && typeof onPerimeterClaimAction === 'function'
                  && complianceTeamIdsForUser.has(team.id);
                const canManageTeamFollowers = isClaimActionAvailable
                  && typeof onPerimeterFollowerAction === 'function'
                  && (complianceTeamIdsForUser.has(team.id) || canBypassCompliancePerimeter);
                const teamFollowerDraft = followerDrafts[team.id] || '';
                const canTransferTeamClaim = canActOnTeamClaim
                  && Boolean(teamClaim)
                  && (isTeamClaimMine || canBypassCompliancePerimeter);
                const teamTransferCandidates = canTransferTeamClaim
                  ? normalizeTeamContacts(team).filter((contact) => normalizeEmail(contact) !== teamClaim.assigneeEmail)
                  : [];
                const formattedTeamQuestions = Array.isArray(teamQuestions)
                  ? teamQuestions
                      .map((entry) => normalizeTeamQuestionForDisplay(entry, language))
                      .filter(question => (question.text || '').trim().length > 0)
                  : [];

                const storedEntry = normalizeCommentEntry(
                  resolveEffectiveTeamComplianceEntry(complianceComments.teams?.[team.id], analysis, team.id, language)
                );
                const draftEntry = complianceCommentDrafts.teams?.[team.id] || storedEntry;
                const headerStatusMeta = getCommentStatusMeta(storedEntry.status, t);
                const isDirty =
                  draftEntry.comment !== storedEntry.comment
                  || draftEntry.status !== storedEntry.status
                  || JSON.stringify(normalizeCommentAttachments(draftEntry.attachments))
                    !== JSON.stringify(normalizeCommentAttachments(storedEntry.attachments));
                const feedbackMessage = getComplianceFeedbackMessage(`team-${team.id}`);
                const uploadProgress = commentUploadProgress?.targetId === `team-${team.id}` ? commentUploadProgress.value : null;
                const canEditTeamComment = canBypassCompliancePerimeter || complianceTeamIdsForUser.has(team.id);
                // Tant que l'expert n'a rien rendu, le porteur ne doit pas voir une case vide :
                // une carte « avis » vide se lit comme un tampon manquant et transforme un
                // échange en formalité de validation. Les périmètres auto-validés gardent
                // volontairement leur affichage actuel — personne n'y écrira jamais, leur carte
                // est le seul message compliance qui existe pour eux.
                const hasExpertOpinion = storedEntry.comment.trim().length > 0
                  || normalizeCommentAttachments(storedEntry.attachments).length > 0
                  || storedEntry.status.length > 0;
                const isAutoValidatedPerimeter = isTeamAutoValidated(analysis, team.id);
                const rawTeamEntry = complianceComments.teams?.[team.id];
                // « À ré-examiner » : l'avis existe toujours, mais il porte sur un état du projet
                // qu'une mise à jour a modifié dans le périmètre de cette équipe.
                const isTeamReviewPending = isPerimeterReviewPending(rawTeamEntry);
                // Un tour de confirmation est ouvert et cet avis n'a pas encore été confirmé :
                // c'est la seule chose qu'on demande à l'expert à ce stade.
                const isTeamConfirmationPending = Boolean(roundStatus?.isRequested)
                  && roundStatus.pending.includes(team.id);
                const narrativeChangesForTeam = normalizedSubmissionHistory.narrativeChanges
                  .filter((change) => change.version > (getReviewedVersion(rawTeamEntry) || 1)).length;
                const shouldShowOpinionCard = hasExpertOpinion || isAutoValidatedPerimeter || canEditTeamComment;
                const canReplyTeamThread = canEditTeamComment || canReplyAsProjectContributor;
                const threadKey = `team-${team.id}`;
                const teamDisplayName = resolveLocalizedText(team.name, language);
                const threadMessages = getThreadMessages(storedEntry, teamDisplayName);
                const teamContactEmailSet = new Set(
                  normalizeTeamContacts(team).map((contact) => normalizeEmail(contact))
                );
                // La carte de validation (avis + statut) est affichée à part ; ce fil ne
                // couvre que les échanges de discussion qui suivent (expert <-> porteur).
                const replyMessages = threadMessages.filter((message) => !message.id.startsWith('comment-'));
                const isThreadExpanded = Boolean(expandedThreads[threadKey]);
                const isThreadMessageNew = (message) => isNewSinceLastVisit(message.createdAt, message.authorEmail);
                const { visible: visibleMessages, hiddenCount: hiddenMessageCount } = foldThreadMessages(replyMessages, {
                  isExpanded: isThreadExpanded,
                  isNewMessage: isThreadMessageNew
                });
                const hasTeamNews = teamsWithNews.has(team.id);
                const teamRisks = risksByTeamId.byTeam.get(team.id) || [];
                // Repliée après la première lecture : dès qu'on a échangé avec l'équipe (un message,
                // ou l'avis qu'on a soi-même rendu), la carte du risque tient en une ligne.
                const hasWrittenToTeam = replyMessages.some((message) => normalizeEmail(message.authorEmail) === currentUserEmail)
                  || (canEditTeamComment && hasExpertOpinion);
                const composerPlaceholder = isExpertViewer && canEditTeamComment
                  ? t('synthesisReport.composerExpertPlaceholder')
                  : t('synthesisReport.composerOwnerPlaceholder', { team: teamDisplayName });
                const lastThreadMessage = replyMessages[replyMessages.length - 1];
                const lastMessageAuthor = !lastThreadMessage
                  ? ''
                  : normalizeEmail(lastThreadMessage.authorEmail) === currentUserEmail
                    ? t('synthesisReport.rowAuthorYou')
                    : teamContactEmailSet.has(normalizeEmail(lastThreadMessage.authorEmail))
                      ? t('synthesisReport.expertAuthorLabel')
                      : t('synthesisReport.rowAuthorOwner');
                const teamRowSummary = [
                  teamRisks.length > 0 ? t('synthesisReport.rowRisksTemplate', { count: teamRisks.length }) : '',
                  formattedTeamQuestions.length > 0 ? t('synthesisReport.rowPointsTemplate', { count: formattedTeamQuestions.length }) : '',
                  lastThreadMessage
                    ? t('synthesisReport.rowLastMessageTemplate', {
                      author: lastMessageAuthor,
                      date: lastThreadMessage.createdAt ? formatTimestamp(lastThreadMessage.createdAt, language) : ''
                    })
                    : t('synthesisReport.rowNoMessage')
                ].filter(Boolean).join(' · ');
                const isCommentEditorOpen = Boolean(openTeamCommentEditors[team.id]);
                const isReplyBoxOpen = Boolean(openTeamReplyBoxes[team.id]);
                const isTeamCollapsed = teamCollapsedOverrides[team.id] !== undefined
                  ? teamCollapsedOverrides[team.id]
                  : !((isExpertViewer && complianceTeamIdsForUser.has(team.id)) || teamsWithNews.has(team.id));
                const teamPerimeterKey = buildPerimeterKey(PERIMETER_TYPE_TEAM, team.id);
                const isTeamDeferred = deferredPerimeterKeys.has(teamPerimeterKey);

                return (
                  <div
                    key={team.id}
                    id={`compliance-team-block-${team.id}`}
                    data-tour-id={complianceTeamIdsForUser.has(team.id) ? 'synthesis-team-card' : undefined}
                    className="bg-white rounded-xl border border-gray-200 transition-colors hover:border-blue-200 overflow-hidden"
                    role="article"
                    aria-label={t('synthesisReport.teamAriaLabelTemplate', { teamName: teamDisplayName })}
                  >
                    <button
                      type="button"
                      onClick={() => toggleTeamCollapsed(team.id, isTeamCollapsed)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left hover:bg-gray-50 transition-colors"
                      aria-expanded={!isTeamCollapsed}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-gray-500">
                          <svg
                            className="h-4 w-4 transition-transform duration-200"
                            style={{ transform: isTeamCollapsed ? 'rotate(-90deg)' : undefined }}
                            viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                          >
                            <polyline points="6 9 12 15 18 9" />
                          </svg>
                        </span>
                        <div className="min-w-0 sm:flex sm:items-baseline sm:gap-4">
                          <h3 className="m-0 shrink-0 text-base font-semibold text-gray-900">{resolveLocalizedText(team.name, language)}</h3>
                          <p className="m-0 text-xs text-gray-500" data-testid={`team-row-summary-${team.id}`}>
                            {teamClaim && isTeamCollapsed && `${teamClaimAssigneeLabel} · `}
                            {teamRowSummary}
                          </p>
                        </div>
                      </div>
                      {/* Une seule marque de sévérité dans l'en-tête : la bordure de gauche et
                          le statut suffisent. La priorité ne s'affiche que lorsqu'elle sort de
                          l'ordinaire, et le détail reste dans la carte dépliée. */}
                      <div className="flex flex-shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center">
                        {hasTeamNews && (
                          <span
                            className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900"
                            data-testid={`team-news-badge-${team.id}`}
                          >
                            {t('synthesisReport.newBadge')}
                          </span>
                        )}
                        {meetingRequestedTeamIds.has(team.id) && (
                          <span
                            className="rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800"
                            data-testid={`team-meeting-badge-${team.id}`}
                          >
                            {t('synthesisReport.meeting.requestedBadge')}
                          </span>
                        )}
                        {isTeamDeferred ? (
                          <span className="px-3 py-1 rounded-full text-xs font-semibold border border-gray-300 bg-gray-50 text-gray-700">
                            {t('synthesisReport.stagedConsultation.deferredBadge')}
                          </span>
                        ) : headerStatusMeta && (
                          <span
                            className={`px-3 py-1 rounded-full text-xs font-semibold border ${headerStatusMeta.badgeClass}`}
                            title={buildStatusHistoryTitle(storedEntry, t, language)}
                            data-testid={`team-status-badge-${team.id}`}
                          >
                            {headerStatusMeta.label}
                          </span>
                        )}
                        {teamPriority !== 'standard' && (
                          <span className={`px-3 py-1 rounded-full text-xs font-semibold border ${priorityColors[teamPriority]}`}>
                            {riskPriorityLabels[teamPriority] || teamPriority}
                          </span>
                        )}
                      </div>
                    </button>

                    {/* Enregistrer referme l'éditeur et replie la carte : le message affiché à côté du
                        bouton d'enregistrement disparaît avec eux. On le redit sous l'en-tête, qui reste
                        visible, là où l'expert vient de cliquer. */}
                    {feedbackMessage && !isCommentEditorOpen && (
                      <p
                        className="mx-6 mb-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
                        role="status"
                        aria-live="polite"
                      >
                        <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{feedbackMessage}</span>
                      </p>
                    )}

                    {!isTeamCollapsed && (
                      <div className="border-t border-gray-100 px-5 pb-5 pt-4">
                        <p className="m-0 text-xs text-gray-500">{renderTextWithLinks(resolveLocalizedText(team.expertise, language))}</p>
                        {teamContactLabel && (
                          <div className="mt-1 flex items-center gap-1.5 text-xs text-gray-500">
                            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                            {renderTextWithLinks(teamContactLabel)}
                          </div>
                        )}
                        {renderPerimeterStage(teamPerimeterKey, hasExpertOpinion)}

                        {canRequestAdditionalTeam
                          && typeof onRemoveAdditionalTeam === 'function'
                          && manualTeamIds.has(team.id)
                          && !(analysisTeamIds || []).includes(team.id)
                          && !hasExpertOpinion
                          && !storedEntry.status
                          && replyMessages.length === 0 && (
                          <div className="mt-3">
                            <button
                              type="button"
                              onClick={() => {
                                onRemoveAdditionalTeam(team.id);
                                scheduleComplianceFeedback(
                                  'additional-team-request',
                                  t('synthesisReport.teamRemovedMessage', { team: teamDisplayName })
                                );
                              }}
                              className="inline-flex items-center rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors"
                            >
                              {t('synthesisReport.removeAdditionalTeamButton')}
                            </button>
                          </div>
                        )}

                        {(teamClaim || canActOnTeamClaim) && (
                          <div
                            className="mt-3 space-y-1 text-xs text-gray-600"
                            data-tour-id="synthesis-team-claim"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-gray-800">{t('synthesisReport.claim.label')}</span>
                              <span>
                                {!teamClaim
                                  ? t('synthesisReport.claim.unassigned')
                                  : isTeamClaimMine
                                    ? t('synthesisReport.claim.assignedToYou')
                                    : t('synthesisReport.claim.assignedTo', { person: teamClaimAssigneeLabel })}
                              </span>
                              {canActOnTeamClaim && !teamClaim && (
                                <button
                                  type="button"
                                  onClick={() => handleClaimAction(team.id, CLAIM_ACTION_CLAIM)}
                                  className="rounded-lg border border-blue-200 bg-white px-2 py-1 font-semibold text-blue-700 hover:bg-blue-50"
                                >
                                  {t('synthesisReport.claim.claimButton')}
                                </button>
                              )}
                              {canActOnTeamClaim && isTeamClaimMine && (
                                <button
                                  type="button"
                                  onClick={() => handleClaimAction(team.id, CLAIM_ACTION_RELEASE)}
                                  className="rounded-lg border border-gray-300 bg-white px-2 py-1 font-semibold text-gray-700 hover:bg-gray-100"
                                >
                                  {t('synthesisReport.claim.releaseButton')}
                                </button>
                              )}
                              {canTransferTeamClaim && teamTransferCandidates.length > 0 && claimTransferTeamId !== team.id && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenClaimTransfer(team.id)}
                                  className="rounded-lg border border-blue-200 bg-white px-2 py-1 font-semibold text-blue-700 hover:bg-blue-50"
                                >
                                  {t('synthesisReport.claim.transferButton')}
                                </button>
                              )}
                              {canActOnTeamClaim && isTeamClaimTaken && claimTakeoverTeamId !== team.id && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenClaimTakeover(team.id)}
                                  className="rounded-lg border border-amber-200 bg-white px-2 py-1 font-semibold text-amber-700 hover:bg-amber-50"
                                >
                                  {t('synthesisReport.claim.takeOverButton')}
                                </button>
                              )}
                            </div>
                            {canActOnTeamClaim && !teamClaim && (
                              <p className="text-gray-500">{t('synthesisReport.claim.implicitHint')}</p>
                            )}
                            {canActOnTeamClaim && isTeamClaimTaken && claimTakeoverTeamId !== team.id && (
                              <p className="text-gray-500">
                                {t('synthesisReport.claim.takenHint', { person: teamClaimAssigneeLabel })}
                              </p>
                            )}
                            {claimTransferTeamId === team.id && (
                              <div className="space-y-2 rounded-lg border border-blue-200 bg-white p-2" data-testid={`claim-transfer-panel-${team.id}`}>
                                <label className="block space-y-1">
                                  <span className="font-semibold text-gray-800">{t('synthesisReport.claim.transferTargetLabel')}</span>
                                  <select
                                    value={claimTransferTarget}
                                    onChange={(event) => setClaimTransferTarget(event.target.value)}
                                    className="w-full rounded-lg border border-gray-300 bg-white px-2 py-1 text-xs text-gray-700"
                                  >
                                    <option value="">{t('synthesisReport.claim.transferTargetPlaceholder')}</option>
                                    {teamTransferCandidates.map((contact) => (
                                      <option key={`transfer-candidate-${team.id}-${contact}`} value={contact}>{contact}</option>
                                    ))}
                                  </select>
                                </label>
                                <label className="block space-y-1">
                                  <span className="font-medium text-gray-700">{t('synthesisReport.claim.transferNoteLabel')}</span>
                                  <textarea
                                    value={claimTransferNote}
                                    onChange={(event) => setClaimTransferNote(event.target.value)}
                                    rows={2}
                                    className="w-full rounded-lg border border-gray-300 px-2 py-1.5 text-xs text-gray-700"
                                  />
                                </label>
                                <p className="text-gray-500">{t('synthesisReport.claim.transferNotice')}</p>
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setClaimTransferTeamId('')}
                                    className="rounded-lg border border-gray-300 px-2 py-1 font-medium text-gray-700 hover:bg-gray-50"
                                  >
                                    {t('synthesisReport.claim.cancelButton')}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!claimTransferTarget}
                                    onClick={handleConfirmClaimTransfer}
                                    className="rounded-lg bg-blue-600 px-2 py-1 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    {t('synthesisReport.claim.transferConfirm')}
                                  </button>
                                </div>
                              </div>
                            )}
                            {claimTakeoverTeamId === team.id && (
                              <div className="space-y-2 rounded-lg border border-amber-200 bg-white p-2">
                                <p className="font-semibold text-gray-800">{t('synthesisReport.claim.takeOverReasonLabel')}</p>
                                <div className="flex flex-wrap gap-1.5">
                                  {CLAIM_REASONS.map((reason) => (
                                    <button
                                      key={`synthesis-takeover-${team.id}-${reason}`}
                                      type="button"
                                      aria-pressed={claimTakeoverReason === reason}
                                      onClick={() => setClaimTakeoverReason(reason)}
                                      className={`rounded-full border px-2 py-1 font-semibold transition-colors ${
                                        claimTakeoverReason === reason
                                          ? 'border-blue-600 bg-blue-600 text-white'
                                          : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                                      }`}
                                    >
                                      {t(`synthesisReport.claim.reason.${reason}`)}
                                    </button>
                                  ))}
                                </div>
                                <label className="block space-y-1">
                                  <span className="font-medium text-gray-700">{t('synthesisReport.claim.takeOverNoteLabel')}</span>
                                  <textarea
                                    value={claimTakeoverNote}
                                    onChange={(event) => setClaimTakeoverNote(event.target.value)}
                                    rows={2}
                                    className="w-full rounded-lg border border-gray-300 px-2 py-1.5 text-xs text-gray-700"
                                  />
                                </label>
                                <p className="text-amber-800">{t('synthesisReport.claim.takeOverNotice')}</p>
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setClaimTakeoverTeamId('')}
                                    className="rounded-lg border border-gray-300 px-2 py-1 font-medium text-gray-700 hover:bg-gray-50"
                                  >
                                    {t('synthesisReport.claim.cancelButton')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleConfirmClaimTakeover}
                                    className="rounded-lg bg-blue-600 px-2 py-1 font-semibold text-white hover:bg-blue-700"
                                  >
                                    {t('synthesisReport.claim.takeOverConfirm')}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {(canManageTeamFollowers || teamFollowerContacts.length > 0) && (
                          <div
                            className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-600"
                            data-testid={`team-followers-${team.id}`}
                            data-tour-id="synthesis-team-followers"
                            title={canManageTeamFollowers && teamFollowerCandidates.length > 0 ? t('synthesisReport.followers.hint') : undefined}
                          >
                            <span className="text-gray-700">{t('synthesisReport.followers.label')}</span>
                            {teamFollowerContacts.length === 0 ? (
                              <span className="text-gray-500">{t('synthesisReport.followers.none')}</span>
                            ) : (
                              <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                                {teamFollowerContacts.map((contact) => {
                                  const followerEntry = teamFollowerEntries.find(
                                    (entry) => entry.email === normalizeEmail(contact)
                                  );
                                  return (
                                    <li
                                      key={`follower-${team.id}-${contact}`}
                                      className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-1 text-blue-800"
                                      title={followerEntry?.addedByEmail
                                        ? t('synthesisReport.followers.addedBy', { person: followerEntry.addedByEmail })
                                        : undefined}
                                    >
                                      <span>{contact}</span>
                                      {canManageTeamFollowers && (
                                        <button
                                          type="button"
                                          onClick={() => handleFollowerAction(team.id, FOLLOWER_ACTION_REMOVE, contact)}
                                          className="rounded-full px-1 font-semibold text-blue-700 hover:bg-blue-100"
                                          aria-label={t('synthesisReport.followers.removeButton', { person: contact })}
                                        >
                                          ×
                                        </button>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                            {canManageTeamFollowers && teamFollowerCandidates.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <select
                                  value={teamFollowerDraft}
                                  onChange={(event) => {
                                    const { value } = event.target;
                                    setFollowerDrafts((prev) => ({ ...prev, [team.id]: value }));
                                  }}
                                  aria-label={t('synthesisReport.followers.selectLabel')}
                                  className="rounded-lg border border-gray-300 bg-white px-2 py-1 text-xs text-gray-700"
                                >
                                  <option value="">{t('synthesisReport.followers.selectPlaceholder')}</option>
                                  {teamFollowerCandidates.map((contact) => (
                                    <option key={`follower-candidate-${team.id}-${contact}`} value={contact}>{contact}</option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={!teamFollowerDraft}
                                  onClick={() => handleFollowerAction(team.id, FOLLOWER_ACTION_ADD, teamFollowerDraft)}
                                  className="rounded-lg border border-blue-200 bg-white px-2 py-1 font-semibold text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {t('synthesisReport.followers.addButton')}
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {isExpertViewer && complianceTeamIdsForUser.has(team.id) && (
                          <div
                            className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-600"
                            data-testid={`owner-answers-${team.id}`}
                            data-tour-id="synthesis-owner-answers"
                          >
                            <span className="font-semibold text-gray-900">{t('synthesisReport.ownerAnswersTitle')}</span>
                            <span className={openQuestionDoubts.length > 0 ? 'font-semibold text-amber-800' : ''}>
                              {openQuestionDoubts.length > 0
                                ? t('synthesisReport.ownerAnswersDoubtsTemplate', { count: openQuestionDoubts.length })
                                : t('synthesisReport.ownerAnswersNoDoubt')}
                            </span>
                            <button
                              type="button"
                              onClick={(event) => openAnswersPanel(event.currentTarget)}
                              aria-expanded={isAnswersPanelOpen}
                              aria-controls="owner-answers-panel"
                              className="ml-auto font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-800"
                            >
                              {t('synthesisReport.seeAllAnswersAction')}
                            </button>
                          </div>
                        )}

                        {teamRisks.length > 0 && (
                          <div className="mt-4 flex flex-col gap-2" data-testid={`team-risks-${team.id}`}>
                            {teamRisks.map((entry) => renderTeamRisk(entry, { isCollapsedByDefault: hasWrittenToTeam }))}
                          </div>
                        )}

                        {formattedTeamQuestions.length > 0 && (
                          <div id={`team-points-${team.id}`} className="mt-4 rounded-xl border-2 border-blue-200 bg-blue-50 px-4 py-3" data-testid={`team-points-${team.id}`}>
                            <h4 className="mb-2 mt-0 text-xs font-semibold uppercase tracking-wide text-blue-800">
                              {canEditTeamComment && !canReplyAsProjectContributor
                                ? t('synthesisReport.pointsToPrepareExpertTitle')
                                : t('synthesisReport.pointsToPrepareOwnerTitle', { team: teamDisplayName })}
                            </h4>
                            <ul className="space-y-1">
                              {formattedTeamQuestions.map((question, idx) => {
                                const timingMessage = formatTeamQuestionTimingMessage(questions, question.timingViolation, language, t);
                                return (
                                  <li key={idx} className="text-sm text-gray-900 flex flex-col">
                                    <div className="flex">
                                      <span className="text-blue-500 mr-2">•</span>
                                      <span>{renderTextWithLinks(question.text)}</span>
                                    </div>
                                    {timingMessage && (
                                      <span className="ml-5 text-xs text-yellow-600 mt-1">⚠️ {timingMessage}</span>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}

                        {shouldShowComplianceCommentsSection && (
                          <div className="mt-6 border-t border-gray-200 pt-4 space-y-4" data-tour-id="synthesis-team-exchange">
                            {!isLanguageAcceptedBy(team.acceptedLanguages, language) && (
                              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
                                {t('synthesisReport.teamAcceptedLanguagesNoticeTemplate', {
                                  languages: normalizeAcceptedLanguages(team.acceptedLanguages)
                                    .map((code) => LANGUAGE_LABELS[code])
                                    .join(', ')
                                })}
                              </div>
                            )}

                            {isTeamConfirmationPending && canEditTeamComment && (
                              <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                                <p className="text-sm font-semibold text-blue-900">
                                  {t('synthesisReport.confirmationRequestedTitle')}
                                </p>
                                <p className="mt-1 text-xs text-blue-800">
                                  {t('synthesisReport.confirmationRequestedHint')}
                                </p>
                                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                                  <button
                                    type="button"
                                    onClick={() => onPerimeterConfirmation?.({
                                      targetId: team.id,
                                      targetType: 'team',
                                      state: CONFIRMATION_CONFIRMED
                                    })}
                                    className="px-4 py-2 rounded-lg font-semibold text-sm bg-emerald-600 text-white hover:bg-emerald-700 transition-all"
                                  >
                                    {t('synthesisReport.confirmOpinionAction')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onPerimeterConfirmation?.({
                                      targetId: team.id,
                                      targetType: 'team',
                                      state: CONFIRMATION_REEXAMINING
                                    })}
                                    className="px-4 py-2 rounded-lg font-semibold text-sm border border-amber-300 bg-white text-amber-800 hover:bg-amber-50 transition-all"
                                  >
                                    {t('synthesisReport.needReviewAction')}
                                  </button>
                                </div>
                              </div>
                            )}

                            {isTeamReviewPending && (
                              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3" role="alert" data-tour-id="synthesis-team-review">
                                <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                                  <AlertTriangle className="w-4 h-4" />
                                  {t('synthesisReport.reviewPendingBadge')}
                                </p>
                                <p className="mt-1 text-xs text-amber-800">
                                  {t('synthesisReport.reviewPendingHint')}
                                </p>
                                {normalizedSubmissionHistory.lastChanges.length > 0 && (
                                  <>
                                    <p className="mt-2 text-xs font-semibold text-amber-900">
                                      {t('synthesisReport.lastUpdateChangesHeading')}
                                    </p>
                                    <ul className="mt-1 space-y-0.5">
                                      {normalizedSubmissionHistory.lastChanges.slice(0, 6).map((change) => (
                                        <li key={change.questionId} className="text-xs text-amber-800">
                                          {change.label} : {change.previousLabel || '—'} → {change.currentLabel || '—'}
                                        </li>
                                      ))}
                                    </ul>
                                  </>
                                )}
                              </div>
                            )}

                            {narrativeChangesForTeam > 0 && (
                              <p className="text-xs text-gray-500">
                                {t('synthesisReport.narrativeChangesSinceReview', { count: narrativeChangesForTeam })}
                              </p>
                            )}

                            {shouldShowOpinionCard && (
                            <section
                              id={`compliance-opinion-team-${team.id}`}
                              aria-labelledby={`team-opinion-heading-${team.id}`}
                              className="rounded-xl border border-blue-200 bg-blue-50/60 p-3"
                              data-testid={`team-opinion-block-${team.id}`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                  <h4
                                    id={`team-opinion-heading-${team.id}`}
                                    className="m-0 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-blue-700"
                                  >
                                    <CheckCircle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                                    {t('synthesisReport.opinionBlockTitle')}
                                  </h4>
                                  {hasExpertOpinion && (
                                    <>
                                  <span className="text-blue-300" aria-hidden="true">·</span>
                                    {storedEntry.adminProxy ? (
                                      <span
                                        className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900"
                                        data-testid={`admin-proxy-badge-${team.id}`}
                                      >
                                        <UserCircle className="w-3 h-3" />
                                        {t('synthesisReport.adminRoleLabel')}
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                                        <UserCircle className="w-3 h-3" />
                                        {t('synthesisReport.expertRoleLabel')}
                                      </span>
                                    )}
                                    </>
                                  )}
                                </div>
                                {canEditTeamComment && (
                                  <button
                                    type="button"
                                    onClick={() => toggleTeamCommentEditor(team.id)}
                                    className={isCommentEditorOpen
                                      ? 'rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50'
                                      : hasExpertOpinion
                                        ? 'rounded-lg border border-blue-300 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100'
                                        : 'rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700'}
                                    aria-expanded={isCommentEditorOpen}
                                    data-testid={`team-opinion-toggle-${team.id}`}
                                  >
                                    {isCommentEditorOpen
                                      ? t('synthesisReport.closeToggle')
                                      : hasExpertOpinion
                                        ? t('synthesisReport.editCommentToggle')
                                        : t('synthesisReport.giveOpinionAction')}
                                  </button>
                                )}
                              </div>
                              <StatusHistoryButton
                                entry={storedEntry}
                                t={t}
                                language={language}
                                testId={`team-status-history-${team.id}`}
                              />
                              {canEditTeamComment && isCommentEditorOpen ? (
                              <div data-tour-id="synthesis-team-opinion">
                                  <form
                                    onSubmit={(event) =>
                                      handleComplianceCommentSubmit({ event, targetId: team.id, targetType: 'team' })
                                    }
                                    className="mt-3 space-y-3"
                                  >
                                    {canBypassCompliancePerimeter && !complianceTeamIdsForUser.has(team.id) && (
                                      <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="note">
                                        {t('synthesisReport.adminProxyEditorNotice')}
                                      </p>
                                    )}
                                    <p className="m-0 text-xs text-blue-900/80" data-testid={`team-opinion-editor-hint-${team.id}`}>
                                      {t('synthesisReport.opinionEditorHint')}
                                    </p>
                                    <div>
                                      <label className="block text-sm font-medium text-gray-700" htmlFor={`compliance-status-${team.id}`}>
                                        {t('synthesisReport.statusFieldLabel')}
                                      </label>
                                      <select
                                        id={`compliance-status-${team.id}`}
                                        value={draftEntry.status}
                                        onChange={(event) =>
                                          handleComplianceCommentChange({
                                            targetId: team.id,
                                            targetType: 'team',
                                            field: 'status',
                                            value: event.target.value
                                          })
                                        }
                                        className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                                      >
                                        <option value="">{t('synthesisReport.selectStatusOption')}</option>
                                        {COMMENT_STATUS_OPTIONS.map((option) => (
                                          <option key={`status-${team.id}-${option.value}`} value={option.value}>
                                            {t(`synthesisReport.${option.labelKey}`)}
                                          </option>
                                        ))}
                                      </select>
                                      {draftEntry.status === 'pending_information' && (
                                        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="note">
                                          {t('synthesisReport.pendingInformationEditorHint')}
                                        </p>
                                      )}
                                    </div>
                                    <div>
                                      <label className="block text-sm font-medium text-gray-700" htmlFor={`compliance-comment-${team.id}`}>
                                        {t('synthesisReport.commentFieldLabel')}
                                      </label>
                                      <RichTextEditor
                                        id={`compliance-comment-${team.id}`}
                                        compact
                                        placeholder={t('synthesisReport.teamCommentPlaceholder')}
                                        value={draftEntry.comment}
                                        onChange={(value) =>
                                          handleComplianceCommentChange({
                                            targetId: team.id,
                                            targetType: 'team',
                                            field: 'comment',
                                            value
                                          })
                                        }
                                      />
                                      <input
                                        type="file"
                                        multiple
                                        className="mt-2 block w-full text-xs text-gray-600"
                                        onChange={(event) => {
                                          handleComplianceCommentFilesChange({
                                            targetId: team.id,
                                            targetType: 'team',
                                            files: event.target.files
                                          });
                                          event.target.value = '';
                                        }}
                                      />
                                      {normalizeCommentAttachments(draftEntry.attachments).length > 0 && (
                                        <ul className="mt-2 space-y-1 text-xs">
                                          {normalizeCommentAttachments(draftEntry.attachments).map((attachment) => (
                                            <li key={attachment.id} className="flex items-center justify-between gap-2">
                                              <a href={attachment.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
                                                {attachment.name}
                                              </a>
                                              <button
                                                type="button"
                                                className="text-red-600"
                                                onClick={() => handleComplianceCommentAttachmentRemove({ targetId: team.id, targetType: 'team', attachmentId: attachment.id })}
                                              >{t('synthesisReport.removeButton')}</button>
                                            </li>
                                          ))}
                                        </ul>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-3">
                                      <button
                                        type="submit"
                                        className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
                                          canSaveComplianceComment && isDirty
                                            ? 'bg-blue-600 text-white hover:bg-blue-700'
                                            : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                                        }`}
                                        disabled={!canSaveComplianceComment || !isDirty}
                                      >
                                        {t('synthesisReport.saveCommentButton')}
                                      </button>
                                      {uploadProgress !== null && (
                                        <UploadProgressBar value={uploadProgress} label={t('synthesisReport.uploadingLabel')} />
                                      )}
                                      {feedbackMessage && (
                                        <span className="text-xs font-medium text-emerald-700">
                                          {feedbackMessage}
                                        </span>
                                      )}
                                    </div>
                                  </form>
                              </div>
                              ) : (hasExpertOpinion || isAutoValidatedPerimeter) ? (
                              <>
                              {(storedEntry.comment.trim().length > 0 || normalizeCommentAttachments(storedEntry.attachments).length > 0) ? (
                                <>
                                  <p className="mt-2 text-sm text-gray-700 whitespace-pre-line">
                                    {renderTextWithLinks(storedEntry.comment.trim())}
                                  </p>
                                  {normalizeCommentAttachments(storedEntry.attachments).length > 0 && (
                                    <ul className="mt-2 space-y-1 text-xs">
                                      {normalizeCommentAttachments(storedEntry.attachments).map((attachment) => (
                                        <li key={attachment.id}>
                                          <a href={attachment.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
                                            {attachment.name}
                                          </a>
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </>
                              ) : (
                                <p className="mt-2 text-sm text-gray-500">{t('synthesisReport.noCommentYet')}</p>
                              )}
                              {storedEntry.adminProxy && (
                                <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900" role="note">
                                  {t('synthesisReport.adminProxyOpinionNotice', {
                                    email: storedEntry.adminProxy.email,
                                    date: storedEntry.adminProxy.at ? formatTimestamp(storedEntry.adminProxy.at, language) : '—'
                                  })}
                                </p>
                              )}
                              </>
                              ) : (
                                <p className="mt-2 text-sm text-gray-600">{t('synthesisReport.noOpinionYetForExpert')}</p>
                              )}
                              {!isCommentEditorOpen && reintegrableCommittees.length > 0 && canEditTeamComment && (
                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                {canEditTeamComment && reintegrableCommittees.map((committee) => (
                                  <button
                                    key={`reintegrate-${team.id}-${committee.id}`}
                                    type="button"
                                    onClick={() => onReintegrateInCommittee(committee.id)}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700 shadow-sm transition-colors hover:border-amber-300 hover:bg-amber-100"
                                  >
                                    {reintegrableCommittees.length > 1
                                      ? t('synthesisReport.reintegrateInCommitteeNamed', { name: committee.name || committee.id })
                                      : t('synthesisReport.reintegrateInCommittee')}
                                  </button>
                                ))}
                                </div>
                              )}
                            </section>
                            )}

                            {(canReplyTeamThread || replyMessages.length > 0) && (
                            <section
                              aria-labelledby={`team-exchanges-heading-${team.id}`}
                              className="rounded-xl border border-gray-200 bg-white p-3"
                              data-testid={`team-exchanges-block-${team.id}`}
                            >
                              <h4
                                id={`team-exchanges-heading-${team.id}`}
                                className="m-0 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-600"
                              >
                                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                                {isExpertViewer && canEditTeamComment
                                  ? t('synthesisReport.exchangesWithOwnerTitle')
                                  : t('synthesisReport.exchangesWithTeamTitle', { team: teamDisplayName })}
                                {replyMessages.length > 0 && (
                                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-600">
                                    {replyMessages.length}
                                  </span>
                                )}
                              </h4>
                              <p className="mt-1 mb-0 text-xs text-gray-500">
                                {isExpertViewer && canEditTeamComment
                                  ? t('synthesisReport.exchangesExpertHint')
                                  : hasExpertOpinion || isAutoValidatedPerimeter
                                    ? t('synthesisReport.exchangesOwnerHint')
                                    : t('synthesisReport.exchangeInProgressHint')}
                              </p>
                              {replyMessages.length > 0 && (
                              <div className="mt-3" data-tour-id="synthesis-team-thread">
                                <div className="space-y-2">
                                  {hiddenMessageCount > 0 && (
                                    <div className="flex items-center gap-3 text-xs text-gray-500">
                                      <span aria-hidden="true" className="h-px flex-1 bg-gray-200" />
                                      <button
                                        type="button"
                                        onClick={() => toggleThreadExpanded(threadKey)}
                                        aria-expanded="false"
                                        className="font-semibold text-blue-600 underline underline-offset-2 hover:text-blue-700"
                                        data-testid={`thread-older-${threadKey}`}
                                      >
                                        {t('synthesisReport.showOlderMessages', { count: hiddenMessageCount })}
                                      </button>
                                      <span aria-hidden="true" className="h-px flex-1 bg-gray-200" />
                                    </div>
                                  )}
                                  {visibleMessages.map((message) => {
                                    const preview = message.message.trim();
                                    const isMessageNew = isThreadMessageNew(message);
                                    const isExpertAuthor = teamContactEmailSet.has(normalizeEmail(message.authorEmail));
                                    const isAdminAuthor = isAdminAuthoredMessage({
                                      authorEmail: message.authorEmail,
                                      adminEmails: normalizedAdminEmails,
                                      memberEmails: [...teamContactEmailSet]
                                    });
                                    const roleLabel = t(
                                      isAdminAuthor
                                        ? 'synthesisReport.adminRoleLabel'
                                        : isExpertAuthor ? 'synthesisReport.expertRoleLabel' : 'synthesisReport.projectOwnerRoleLabel'
                                    );

                                    return (
                                      <div
                                        key={message.id}
                                        id={`compliance-message-${message.id}`}
                                        data-cn-new-message={isMessageNew ? 'true' : undefined}
                                        className={`flex ${isExpertAuthor ? 'justify-start' : 'justify-end'}`}
                                      >
                                        <div
                                          className={`max-w-[85%] rounded-lg border p-3 ${
                                            isExpertAuthor ? 'border-blue-200 bg-blue-50/60' : 'border-gray-200 bg-gray-50'
                                          }`}
                                        >
                                          <div className="flex flex-wrap items-center gap-2 text-xs">
                                            <span className={`font-semibold ${isExpertAuthor ? 'text-blue-700' : 'text-gray-600'}`}>
                                              {message.authorName || message.authorEmail || t('synthesisReport.defaultUserLabel')}
                                            </span>
                                            <span
                                              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                                isAdminAuthor
                                                  ? 'bg-amber-100 text-amber-900'
                                                  : isExpertAuthor ? 'bg-blue-100 text-blue-800' : 'bg-gray-200 text-gray-700'
                                              }`}
                                            >
                                              {roleLabel}
                                            </span>
                                            {message.createdAt && (
                                              <span className="text-gray-400">{formatTimestamp(message.createdAt, language)}</span>
                                            )}
                                            {isMessageNew && (
                                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                                                {t('synthesisReport.newBadge')}
                                              </span>
                                            )}
                                          </div>
                                          {renderThreadMessageBody(message, { targetType: 'team', targetId: team.id, preview })}
                                          {normalizeCommentAttachments(message.attachments).length > 0 && (
                                            <ul className="mt-2 space-y-1 text-xs">
                                              {normalizeCommentAttachments(message.attachments).map((attachment) => (
                                                <li key={attachment.id}>
                                                  <a href={attachment.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
                                                    {attachment.name}
                                                  </a>
                                                </li>
                                              ))}
                                            </ul>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                              )}
                              {canReplyTeamThread && (
                              <div className={replyMessages.length > 0 ? 'mt-3 border-t border-gray-100 pt-3' : 'mt-2'}>
                                <div className="flex flex-wrap items-center gap-2">
                                {isReplyBoxOpen ? (
                                  <button
                                    type="button"
                                    onClick={() => toggleTeamReplyBox(team.id)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                                  >
                                    {t('synthesisReport.closeToggle')}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => toggleTeamReplyBox(team.id)}
                                    aria-label={`${t('synthesisReport.replyToggle')} : ${composerPlaceholder}`}
                                    className="min-w-[14rem] flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-left text-sm text-gray-500 hover:border-blue-300"
                                    data-testid={`team-composer-${team.id}`}
                                  >
                                    <MessageSquare className="mr-2 inline h-4 w-4 text-gray-400" aria-hidden="true" />
                                    {composerPlaceholder}
                                  </button>
                                )}
                                </div>
                                {isReplyBoxOpen && (
                                  <div className="mt-3">
                                    <RichTextEditor
                                      id={`${threadKey}-reply-editor`}
                                      compact
                                      value={normalizeReplyDraft(complianceReplyDrafts[threadKey]).message}
                                      onChange={(value) => handleComplianceReplyChange(threadKey, value)}
                                      placeholder={t('synthesisReport.replyPlaceholder')}
                                    />
                                    <input
                                      type="file"
                                      multiple
                                      className="mt-2 block w-full text-xs text-gray-600"
                                      onChange={(event) => {
                                        handleComplianceReplyFilesChange(threadKey, event.target.files);
                                        event.target.value = '';
                                      }}
                                    />
                                    {normalizeReplyDraft(complianceReplyDrafts[threadKey]).attachments.length > 0 && (
                                      <ul className="mt-2 space-y-1 text-xs">
                                        {normalizeReplyDraft(complianceReplyDrafts[threadKey]).attachments.map((attachment) => (
                                          <li key={attachment.id} className="flex items-center justify-between gap-2">
                                            <a href={attachment.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
                                              {attachment.name}
                                            </a>
                                            <button type="button" className="text-red-600" onClick={() => handleComplianceReplyAttachmentRemove(threadKey, attachment.id)}>{t('synthesisReport.removeButton')}</button>
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                    {!complianceTeamIdsForUser.has(team.id)
                                      && canReplyAsProjectContributor
                                      && !hasActivePerimeterClaim(team, complianceComments.teams?.[team.id]) && (
                                      <p className="mt-2 text-xs text-gray-600" role="note" data-testid={`unclaimed-reply-hint-${team.id}`}>
                                        {t('synthesisReport.unclaimedReplyNoMailHint')}
                                      </p>
                                    )}
                                    <div className="mt-2 flex items-center gap-3">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleComplianceReplySubmit({ targetId: team.id, targetType: 'team' })
                                        }
                                        className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
                                          canSaveComplianceComment
                                          && (normalizeReplyDraft(complianceReplyDrafts[threadKey]).message.trim().length > 0
                                            || normalizeReplyDraft(complianceReplyDrafts[threadKey]).attachments.length > 0)
                                            ? 'bg-blue-600 text-white hover:bg-blue-700'
                                            : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                                        }`}
                                        disabled={
                                          !canSaveComplianceComment
                                          || (normalizeReplyDraft(complianceReplyDrafts[threadKey]).message.trim().length === 0
                                            && normalizeReplyDraft(complianceReplyDrafts[threadKey]).attachments.length === 0)
                                        }
                                      >
                                        {t('synthesisReport.sendReplyButton')}
                                      </button>
                                      {uploadProgress !== null && (
                                        <UploadProgressBar value={uploadProgress} label={t('synthesisReport.uploadingLabel')} />
                                      )}
                                      {feedbackMessage && (
                                        <span className="text-xs font-medium text-emerald-700">
                                          {feedbackMessage}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                              )}
                            </section>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              };
                if (!isExpertViewer || ownTeams.length === 0) {
                  return orderedRelevantTeams.map(renderTeamCard);
                }
                return (
                  <>
                    <section data-testid="stakes-own-team" aria-labelledby="stakes-own-team-heading" className="flex flex-col gap-3">
                      <h3 id="stakes-own-team-heading" className="text-xs font-semibold uppercase tracking-wide text-blue-800">
                        {ownTeams.length > 1 ? t('synthesisReport.ownTeamsHeading') : t('synthesisReport.ownTeamHeading')}
                      </h3>
                      {ownTeams.map(renderTeamCard)}
                    </section>
                    {otherTeams.length > 0 && (
                      <section data-testid="stakes-other-teams" aria-labelledby="stakes-other-teams-heading" className="flex flex-col gap-3">
                        <h3 id="stakes-other-teams-heading" className="text-sm font-semibold text-gray-700">
                          {t('synthesisReport.otherTeamsHeadingTemplate', { count: otherTeams.length })}
                        </h3>
                        {otherTeams.map(renderTeamCard)}
                      </section>
                    )}
                  </>
                );
              })()}
            </div>
            {canRequestAdditionalTeam && (
              <div className="mt-4 rounded-xl border border-dashed border-gray-300 bg-white p-4">
                <label htmlFor="additional-team-select" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('synthesisReport.requestAdditionalTeamLabel')}
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    id="additional-team-select"
                    value={additionalTeamSelection}
                    onChange={(event) => setAdditionalTeamSelection(event.target.value)}
                    className="w-full sm:flex-1 px-3 py-2 border-2 border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">{t('synthesisReport.requestAdditionalTeamPlaceholder')}</option>
                    {teamsAvailableForRequest.map((team) => (
                      <option key={team.id} value={team.id}>
                        {resolveLocalizedText(team.name, language)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleRequestAdditionalTeam}
                    disabled={!additionalTeamSelection}
                    className={`inline-flex items-center justify-center px-4 py-2 rounded-lg font-medium text-white transition-all ${
                      additionalTeamSelection ? 'bg-blue-600 hover:bg-blue-700' : 'bg-gray-300 cursor-not-allowed'
                    }`}
                  >
                    {t('synthesisReport.requestAdditionalTeamButton')}
                  </button>
                </div>
                {getComplianceFeedbackMessage('additional-team-request') && (
                  <p className="mt-2 text-sm text-emerald-700" role="status" aria-live="polite">
                    {getComplianceFeedbackMessage('additional-team-request')}
                  </p>
                )}
              </div>
            )}
          </CollapsibleSection>

          {risksByTeamId.unattached.length > 0 && (
            <CollapsibleSection
              sectionId="synthesis-section-risks"
              headingId="risks-heading"
              tourId="synthesis-risks"
              icon={<AlertTriangle className="w-5 h-5 flex-shrink-0 text-red-500" aria-hidden="true" />}
              title={t('synthesisReport.otherRisksHeadingTemplate', { count: risksByTeamId.unattached.length })}
              isOpen={openSections.risks}
              onToggle={() => toggleSection('risks')}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {risksByTeamId.unattached.map(({ risk }, idx) => {
                  const timingViolationMessage = formatRiskTimingViolation(risk.timingViolation, language, t);
                  const riskDescriptionText = resolveLocalizedText(risk.description, language);
                  const riskMitigationText = resolveLocalizedText(risk.mitigation, language);

                  return (
                    <div
                      key={idx}
                      className={`p-4 rounded-xl border ${riskColors[risk.level]}`}
                      role="article"
                      aria-label={t('synthesisReport.riskAriaLabelTemplate', { level: riskLevelLabels[risk.level] || risk.level })}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <span className="text-sm font-semibold text-gray-700">{riskLevelLabels[risk.level] || risk.level}</span>
                        <span className={`px-3 py-1 rounded-full text-xs font-semibold border ${priorityColors[risk.priority]}`}>
                          {riskPriorityLabels[risk.priority] || risk.priority}
                        </span>
                      </div>
                      <p className="text-gray-800 font-medium">{renderTextWithLinks(riskDescriptionText)}</p>
                      {timingViolationMessage && (
                        <p className="text-xs text-red-600 mt-2">{timingViolationMessage}</p>
                      )}
                      <p className="text-xs text-gray-600 mt-2">
                        <span className="font-semibold text-gray-700">{t('synthesisReport.referentTeamLabel')}</span>{' '}
                        {(() => {
                          const rawTeamId = risk.teamId || (Array.isArray(risk.teams) ? risk.teams[0] : null);
                          return rawTeamId ? resolveTeamLabel(rawTeamId) : t('synthesisReport.teamNotProvided');
                        })()}
                      </p>
                      <p className="text-sm text-gray-600 mt-2">
                        <span className="font-semibold text-gray-700">{t('synthesisReport.mitigationLabel')}</span>{' '}
                        {renderTextWithLinks(riskMitigationText)}
                      </p>
                    </div>
                  );
                })}
              </div>
            </CollapsibleSection>
          )}

          {rankingResults.map(result => (
            <section key={result.question.id} aria-labelledby={`ranking-${result.question.id}`} className="mb-4 rounded-xl border border-gray-200 bg-white px-5 py-4">
              <h2
                id={`ranking-${result.question.id}`}
                className="text-lg font-bold text-gray-800 mb-2 flex items-center gap-2"
              >
                <Sparkles className="w-5 h-5 flex-shrink-0 text-indigo-600" aria-hidden="true" />
                {result.config.title}
              </h2>
              <p className="text-sm text-gray-600 mb-4">{t('synthesisReport.declaredPrioritiesTemplate', { answer: result.formattedAnswer })}</p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {result.recommendations.map(recommendation => (
                  <article
                    key={recommendation.id}
                    className="p-4 border border-gray-200 rounded-xl bg-white shadow-sm space-y-3"
                    aria-label={t('synthesisReport.recommendationAriaLabelTemplate', { name: recommendation.name })}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-lg font-semibold text-gray-900">{recommendation.name}</h4>
                        {recommendation.previousProject && (
                          <p className="text-xs text-gray-600">{t('synthesisReport.recentProjectTemplate', { value: recommendation.previousProject })}</p>
                        )}
                        {recommendation.opinion && (
                          <p className="text-xs text-gray-600">{t('synthesisReport.globalOpinionTemplate', { value: recommendation.opinion })}</p>
                        )}
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-semibold text-gray-500 uppercase">{t('synthesisReport.scoreLabel')}</span>
                        <p className="text-xl font-bold text-indigo-700">{formatNumber(recommendation.score, { maximumFractionDigits: 1 }, language)}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {result.orderedCriteria.map(criterion => (
                        <span
                          key={`${recommendation.id}-${criterion.id}`}
                          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100"
                        >
                          {criterion.label}{t('synthesisReport.criterionLabelSeparator')}<span className="text-gray-900">{formatCriterionScore(recommendation.scores?.[criterion.id])}</span>
                        </span>
                      ))}
                      {result.ignoredCriteria.map(criterion => (
                        <span
                          key={`${recommendation.id}-${criterion.id}-ignored`}
                          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium rounded-full bg-gray-100 text-gray-500 border border-gray-200"
                        >
                          {t('synthesisReport.criterionIgnoredTemplate', { label: criterion.label })}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-col gap-1 text-sm text-gray-700">
                      {recommendation.contact && (
                        <div className="flex items-center gap-2 text-blue-700">
                          <Mail className="w-4 h-4" />
                          {renderTextWithLinks(recommendation.contact)}
                        </div>
                      )}
                      {recommendation.website && (
                        <a
                          href={recommendation.website}
                          className="text-sm text-blue-600 underline"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {t('synthesisReport.visitWebsiteLink')}
                        </a>
                      )}
                      {recommendation.notes && (
                        <p className="text-xs text-gray-600 mt-1">{renderTextWithLinks(recommendation.notes)}</p>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}

          {vigilanceAlerts.length > 0 && (
            <CollapsibleSection
              sectionId="synthesis-section-vigilance"
              headingId="vigilance-heading"
              tourId="synthesis-vigilance"
              icon={<CheckCircle className="w-5 h-5 flex-shrink-0 text-emerald-500" aria-hidden="true" />}
              title={t('synthesisReport.vigilanceHeadingTemplate', { count: vigilanceAlerts.length })}
              isOpen={openSections.vigilance}
              onToggle={() => toggleSection('vigilance')}
            >
              <div className="space-y-3">
                {vigilanceAlerts.map(alert => {
                  const priorityClass = priorityColors[alert.priority] || 'bg-emerald-100 text-emerald-800 border-emerald-300';
                  const statusClass = vigilanceStatusClasses[alert.status] || vigilanceStatusClasses.unknown;
                  const alertRuleName = resolveLocalizedText(alert.ruleName, language);
                  const alertRiskDescription = resolveLocalizedText(alert.riskDescription, language);
                  const title = alertRiskDescription.trim().length > 0
                    ? alertRiskDescription
                    : alertRuleName;
                  const teamLabel = resolveTeamLabel(alert.teamId);

                  return (
                    <div
                      key={alert.id || `${alert.ruleId}-${alert.riskId || 'risk'}`}
                      className={`p-4 rounded-xl border ${statusClass}`}
                      role="article"
                      aria-label={t('synthesisReport.vigilanceAriaLabelTemplate', { ruleName: alertRuleName })}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <span className="text-sm font-semibold text-gray-700">{alertRuleName}</span>
                        {alert.priority && (
                          <span className={`px-3 py-1 rounded-full text-xs font-semibold border ${priorityClass}`}>
                            {riskPriorityLabels[alert.priority] || alert.priority}
                          </span>
                        )}
                      </div>
                      <p className="text-gray-800 font-medium">{renderTextWithLinks(title)}</p>
                      {alert.requirementSummary && (
                        <p className="text-xs text-emerald-800 mt-2">{alert.requirementSummary}</p>
                      )}
                      {alert.statusMessage && (
                        <p className="text-xs text-gray-600 mt-2">{alert.statusMessage}</p>
                      )}
                      {teamLabel && (
                        <p className="text-xs text-gray-600 mt-2">
                          <span className="font-semibold text-gray-700">{t('synthesisReport.referentTeamLabel')}</span>{' '}
                          {teamLabel}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </CollapsibleSection>
          )}

          {shouldShowCommitteeSection && (
            <CollapsibleSection
              sectionId="synthesis-section-committees"
              headingId="compliance-comments-heading"
              tourId="synthesis-committees"
              icon={<Info className="w-5 h-5 flex-shrink-0 text-blue-600" aria-hidden="true" />}
              title={committeesToDisplay.length > 0
                ? t('synthesisReport.committeeOpinionsTemplate', { count: committeesToDisplay.length })
                : t('committeeSessions.request.sectionTitle')}
              isOpen={openSections.committees}
              onToggle={() => toggleSection('committees')}
            >
              <div className="rounded-xl border border-blue-200 bg-white p-6 space-y-6">
                <div className="space-y-4">
                  {requestableCommittees.length > 0 && (
                    <div
                      className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900"
                      data-testid="committee-request-block"
                    >
                      <p className="font-medium">{t('committeeSessions.request.title')}</p>
                      <ul className="mt-3 space-y-2">
                        {requestableCommittees.map((committee) => {
                          const participants = listCommitteeParticipants(committee);
                          const participantsId = `committee-request-participants-${committee.id}`;
                          return (
                            <li
                              key={`requestable-${committee.id}`}
                              className="rounded-lg border border-blue-100 bg-white px-3 py-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold">{committee.name}</span>
                                <button
                                  type="button"
                                  onClick={() => onRequestCommittee(committee.id)}
                                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                                  data-testid={`committee-request-${committee.id}`}
                                  aria-describedby={participantsId}
                                >
                                  {t('committeeSessions.request.requestButton', { name: committee.name })}
                                </button>
                              </div>
                              <p
                                id={participantsId}
                                className="mt-1 mb-0 text-xs text-blue-900/80"
                                data-testid={`committee-request-participants-${committee.id}`}
                              >
                                <span className="font-semibold">
                                  {t('committeeSessions.request.participantsLabel', { count: participants.length })}
                                </span>{' '}
                                {participants.length > 0
                                  ? participants.map((participant, index) => (
                                    <React.Fragment key={participant.email}>
                                      {index > 0 && ', '}
                                      <span title={participant.email}>
                                        {getDisplayNameFromEmail(participant.email) || participant.email}
                                        {participant.role && ` (${t(`committeeSessions.request.roles.${participant.role}`)})`}
                                      </span>
                                    </React.Fragment>
                                  ))
                                  : t('committeeSessions.request.noParticipants')}
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                  {requiredValidationCommittees.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                      <p className="font-medium">{t('synthesisReport.requiredCommitteesTitle', { count: requiredValidationCommittees.length })}</p>
                      <ul className="mt-2 list-disc pl-5 space-y-1">
                        {requiredValidationCommittees.map((committee) => (
                          <li key={`required-${committee.id}`}>{committee.name}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {committeesToDisplay.map((committee) => {
                    const committeeCommentEntry = committeeCommentMap[committee.id] || normalizeCommentEntry();
                    const committeeDraft = complianceCommentDrafts.committees?.[committee.id] || committeeCommentEntry;
                    const feedbackMessage = getComplianceFeedbackMessage(`committee-${committee.id}`);
                    const uploadProgress = commentUploadProgress?.targetId === `committee-${committee.id}` ? commentUploadProgress.value : null;
                    const canEditCommitteeOpinion = canBypassCompliancePerimeter || committeeIdsForUser.has(committee.id);
                    const canReplyCommitteeThread = canEditCommitteeOpinion || canReplyAsProjectContributor;
                    const committeeStatusMeta = getCommentStatusMeta(
                      canEditCommitteeOpinion ? committeeDraft.status : committeeCommentEntry.status,
                      t
                    );
                    const isRequired = requiredCommitteeIds.has(committee.id);
                    const isDirty =
                      committeeDraft.comment !== committeeCommentEntry.comment
                      || committeeDraft.status !== committeeCommentEntry.status
                      || JSON.stringify(normalizeCommentAttachments(committeeDraft.attachments))
                        !== JSON.stringify(normalizeCommentAttachments(committeeCommentEntry.attachments));
                    const threadKey = `committee-${committee.id}`;
                    const threadMessages = getThreadMessages(committeeCommentEntry, committee.name);
                    const isThreadExpanded = Boolean(expandedThreads[threadKey]);
                    const isThreadMessageNew = (message) => !message.id.startsWith('comment-')
                      && isNewSinceLastVisit(message.createdAt, message.authorEmail);
                    const {
                      pinned: pinnedMessages,
                      visible: foldedMessages,
                      hiddenCount: hiddenMessageCount
                    } = foldThreadMessages(threadMessages, { isExpanded: isThreadExpanded, isNewMessage: isThreadMessageNew });
                    const renderCommitteeMessage = (message) => {
                      const preview = message.message.trim();
                      const isMessageNew = isThreadMessageNew(message);
                      return (
                        <div
                          key={message.id}
                          data-cn-new-message={isMessageNew ? 'true' : undefined}
                        id={message.id.startsWith('comment-')
                          ? `compliance-opinion-committee-${committee.id}`
                          : `compliance-message-${message.id}`}
                        className="rounded-lg bg-white border border-gray-200 p-3"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
                          <span className="font-semibold text-gray-700">{message.authorName}</span>
                          {(message.adminProxy || isAdminAuthoredMessage({
                            authorEmail: message.authorEmail,
                            adminEmails: normalizedAdminEmails
                          })) && (
                            <span
                              className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900"
                              title={message.adminProxy
                                ? t('synthesisReport.adminProxyOpinionNotice', {
                                  email: message.adminProxy.email,
                                  date: message.adminProxy.at ? formatTimestamp(message.adminProxy.at, language) : '—'
                                })
                                : undefined}
                            >
                              {t('synthesisReport.adminRoleLabel')}
                            </span>
                          )}
                          {isMessageNew && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                              {t('synthesisReport.newBadge')}
                            </span>
                          )}
                          {message.createdAt && <span>{formatTimestamp(message.createdAt, language)}</span>}
                        </div>
                        {renderThreadMessageBody(message, { targetType: 'committee', targetId: committee.id, preview })}
                        {normalizeCommentAttachments(message.attachments).length > 0 && (
                          <ul className="mt-2 space-y-1 text-xs">
                            {normalizeCommentAttachments(message.attachments).map((attachment) => (
                              <li key={attachment.id}>
                                <a href={attachment.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
                                  {attachment.name}
                                </a>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      );
                    };

                    return (
                      <article
                        key={committee.id}
                        id={`compliance-committee-block-${committee.id}`}
                        className="rounded-xl border border-gray-200 p-4 bg-gray-50"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-semibold text-gray-800">{committee.name}</h3>
                            <p className="text-xs text-gray-500">
                              {isRequired
                                ? t('synthesisReport.committeeRequiredHint')
                                : t('synthesisReport.committeeOptionalHint')}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {meetingRequestedCommitteeIds.has(committee.id) && (
                              <span
                                className="rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800"
                                data-testid={`committee-meeting-badge-${committee.id}`}
                              >
                                {t('synthesisReport.meeting.requestedBadge')}
                              </span>
                            )}
                            {canManageCommitteeRequests
                              && typeof onWithdrawCommitteeRequest === 'function'
                              && committeeRequests[committee.id] && (
                              <button
                                type="button"
                                onClick={() => handleWithdrawCommitteeRequest(committee)}
                                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                                data-testid={`committee-request-withdraw-${committee.id}`}
                              >
                                {t('committeeSessions.request.withdrawButton')}
                              </button>
                            )}
                            {deferredPerimeterKeys.has(buildPerimeterKey(PERIMETER_TYPE_COMMITTEE, committee.id)) ? (
                              <span className="px-3 py-1 rounded-full text-xs font-semibold border border-gray-300 bg-white text-gray-700">
                                {t('synthesisReport.stagedConsultation.deferredBadge')}
                              </span>
                            ) : committeeStatusMeta && (
                              <span
                                className={`px-3 py-1 rounded-full text-xs font-semibold border ${committeeStatusMeta.badgeClass}`}
                                title={buildStatusHistoryTitle(committeeCommentEntry, t, language)}
                              >
                                {committeeStatusMeta.label}
                              </span>
                            )}
                          </div>
                        </div>
                        {renderPerimeterStage(
                          buildPerimeterKey(PERIMETER_TYPE_COMMITTEE, committee.id),
                          committeeCommentEntry.status.length > 0 || committeeCommentEntry.comment.trim().length > 0
                        )}

                        {projectId && typeof onCommitteeSessionAction === 'function' && (
                          triggeredCommitteeIds.has(committee.id)
                          || committeeSessions.some((session) => session.committeeId === committee.id
                            && session.agenda.some((passage) => passage.projectId === projectId))
                        ) && (
                          <CommitteeSessionPanel
                            committee={committee}
                            projectId={projectId}
                            sessions={committeeSessions}
                            committeeEntry={complianceComments.committees?.[committee.id] || null}
                            invitationRecords={committeeInvitationRecords}
                            isDeferred={deferredPerimeterKeys.has(buildPerimeterKey(PERIMETER_TYPE_COMMITTEE, committee.id))}
                            canBook={canBookCommitteeSessions || canBypassCompliancePerimeter || isCommitteeChair(committee, currentUserEmail)}
                            isChair={canBypassCompliancePerimeter || isCommitteeChair(committee, currentUserEmail)}
                            canViewAgenda={canBypassCompliancePerimeter || committeeIdsForUser.has(committee.id) || canBookCommitteeSessions}
                            onRunAction={onCommitteeSessionAction}
                            onMovePassage={onMoveCommitteePassage}
                            onOpenAgenda={onOpenCommitteeAgenda}
                            onOpenMyPassages={canBookCommitteeSessions ? onOpenMyCommitteePassages : undefined}
                            renderStatusLabel={(status) => getCommentStatusMeta(status, t)?.label || status}
                          />
                        )}

                        {!isLanguageAcceptedBy(committee.acceptedLanguages, language) && (
                          <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
                            {t('synthesisReport.committeeAcceptedLanguagesNoticeTemplate', {
                              languages: normalizeAcceptedLanguages(committee.acceptedLanguages)
                                .map((code) => LANGUAGE_LABELS[code])
                                .join(', ')
                            })}
                          </div>
                        )}

                        <section
                          aria-labelledby={`committee-opinion-heading-${committee.id}`}
                          className="mt-4 space-y-3 rounded-xl border border-blue-200 bg-blue-50/60 p-3"
                          data-testid={`committee-opinion-block-${committee.id}`}
                        >
                          <h4
                            id={`committee-opinion-heading-${committee.id}`}
                            className="m-0 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-blue-700"
                          >
                            <CheckCircle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                            {t('synthesisReport.committeeOpinionBlockTitle')}
                          </h4>
                          <StatusHistoryButton
                            entry={committeeCommentEntry}
                            t={t}
                            language={language}
                            testId={`committee-status-history-${committee.id}`}
                          />
                          {pinnedMessages.map(renderCommitteeMessage)}
                          {pinnedMessages.length === 0 && !canEditCommitteeOpinion && (
                            <p className="m-0 text-sm text-gray-500">
                              {t('synthesisReport.noCommitteeCommentYet')}
                            </p>
                          )}
                          {canEditCommitteeOpinion && closedCommitteeEditors[committee.id] ? (
                            <div className="mt-4 flex flex-wrap items-center gap-3" data-testid={`committee-opinion-saved-${committee.id}`}>
                              <span role="status" className="text-xs font-medium text-emerald-700">
                                ✓ {feedbackMessage || t('synthesisReport.commentSavedMessage')}
                              </span>
                              <button
                                type="button"
                                onClick={() => setClosedCommitteeEditors((prev) => ({ ...prev, [committee.id]: false }))}
                                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                              >
                                {t('synthesisReport.editCommentToggle')}
                              </button>
                            </div>
                          ) : canEditCommitteeOpinion ? (
                            <form
                              onSubmit={(event) =>
                                handleComplianceCommentSubmit({
                                  event,
                                  targetId: committee.id,
                                  targetType: 'committee'
                                })
                              }
                              className="mt-4 space-y-3"
                            >
                              {canBypassCompliancePerimeter && !committeeIdsForUser.has(committee.id) && (
                                <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="note">
                                  {t('synthesisReport.adminProxyEditorNotice')}
                                </p>
                              )}
                              <div>
                                <label
                                  className="block text-sm font-medium text-gray-700"
                                  htmlFor={`compliance-committee-status-${committee.id}`}
                                >
                                  {t('synthesisReport.statusFieldLabel')}
                                </label>
                                <select
                                  id={`compliance-committee-status-${committee.id}`}
                                  value={committeeDraft.status}
                                  onChange={(event) =>
                                    handleComplianceCommentChange({
                                      targetId: committee.id,
                                      targetType: 'committee',
                                      field: 'status',
                                      value: event.target.value
                                    })
                                  }
                                  className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                                >
                                  <option value="">{t('synthesisReport.selectStatusOption')}</option>
                                  {COMMENT_STATUS_OPTIONS.map((option) => (
                                    <option key={`status-committee-${committee.id}-${option.value}`} value={option.value}>
                                      {t(`synthesisReport.${option.labelKey}`)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label
                                  className="block text-sm font-medium text-gray-700"
                                  htmlFor={`compliance-committee-comment-${committee.id}`}
                                >
                                  {t('synthesisReport.commentFieldLabel')}
                                </label>
                                <RichTextEditor
                                  id={`compliance-committee-comment-${committee.id}`}
                                  compact
                                  placeholder={t('synthesisReport.committeeCommentPlaceholder')}
                                  value={committeeDraft.comment}
                                  onChange={(value) =>
                                    handleComplianceCommentChange({
                                      targetId: committee.id,
                                      targetType: 'committee',
                                      field: 'comment',
                                      value
                                    })
                                  }
                                />
                                <input
                                  type="file"
                                  multiple
                                  className="mt-2 block w-full text-xs text-gray-600"
                                  onChange={(event) => {
                                    handleComplianceCommentFilesChange({
                                      targetId: committee.id,
                                      targetType: 'committee',
                                      files: event.target.files
                                    });
                                    event.target.value = '';
                                  }}
                                />
                                {normalizeCommentAttachments(committeeDraft.attachments).length > 0 && (
                                  <ul className="mt-2 space-y-1 text-xs">
                                    {normalizeCommentAttachments(committeeDraft.attachments).map((attachment) => (
                                      <li key={attachment.id} className="flex items-center justify-between gap-2">
                                        <a href={attachment.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
                                          {attachment.name}
                                        </a>
                                        <button
                                          type="button"
                                          className="text-red-600"
                                          onClick={() => handleComplianceCommentAttachmentRemove({ targetId: committee.id, targetType: 'committee', attachmentId: attachment.id })}
                                        >{t('synthesisReport.removeButton')}</button>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                <p className="text-xs text-gray-500">
                                  {t('synthesisReport.committeeSavedNote')}
                                </p>
                                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                  <button
                                    type="submit"
                                    className={`px-4 py-2 rounded-lg font-semibold text-sm transition-all ${
                                      canSaveComplianceComment && isDirty
                                        ? 'bg-blue-600 text-white hover:bg-blue-700'
                                        : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                                    }`}
                                    disabled={!canSaveComplianceComment || !isDirty}
                                  >
                                    {t('synthesisReport.saveCommentButton')}
                                  </button>
                                  {uploadProgress !== null && (
                                    <UploadProgressBar value={uploadProgress} label={t('synthesisReport.uploadingLabel')} />
                                  )}
                                  {feedbackMessage && (
                                    <span className="text-xs font-medium text-emerald-700">
                                      {feedbackMessage}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </form>
                          ) : null}
                        </section>

                        {(canReplyCommitteeThread || foldedMessages.length > 0 || hiddenMessageCount > 0) && (
                        <section
                          aria-labelledby={`committee-exchanges-heading-${committee.id}`}
                          className="mt-4 space-y-3 rounded-xl border border-gray-200 bg-white p-3"
                          data-testid={`committee-exchanges-block-${committee.id}`}
                        >
                          <div>
                            <h4
                              id={`committee-exchanges-heading-${committee.id}`}
                              className="m-0 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-600"
                            >
                              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                              {t('synthesisReport.committeeExchangesTitle')}
                            </h4>
                            <p className="mt-1 mb-0 text-xs text-gray-500">{t('synthesisReport.committeeExchangesHint')}</p>
                          </div>
                          {hiddenMessageCount > 0 && (
                            <div className="flex items-center gap-3 text-xs text-gray-500">
                              <span aria-hidden="true" className="h-px flex-1 bg-gray-200" />
                              <button
                                type="button"
                                onClick={() => toggleThreadExpanded(threadKey)}
                                aria-expanded="false"
                                className="font-semibold text-blue-600 underline underline-offset-2 hover:text-blue-700"
                                data-testid={`thread-older-${threadKey}`}
                              >
                                {t('synthesisReport.showOlderMessages', { count: hiddenMessageCount })}
                              </button>
                              <span aria-hidden="true" className="h-px flex-1 bg-gray-200" />
                            </div>
                          )}
                          {foldedMessages.map(renderCommitteeMessage)}
                        {canReplyCommitteeThread && (
                        <div className="border-t border-gray-200 pt-3">
                          <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide">
                            {t('synthesisReport.replyFieldLabel')}
                          </label>
                          <RichTextEditor
                            id={`${threadKey}-reply-editor`}
                            compact
                            value={normalizeReplyDraft(complianceReplyDrafts[threadKey]).message}
                            onChange={(value) => handleComplianceReplyChange(threadKey, value)}
                            placeholder={t('synthesisReport.replyPlaceholder')}
                          />
                          <input
                            type="file"
                            multiple
                            className="mt-2 block w-full text-xs text-gray-600"
                            onChange={(event) => {
                              handleComplianceReplyFilesChange(threadKey, event.target.files);
                              event.target.value = '';
                            }}
                          />
                          {normalizeReplyDraft(complianceReplyDrafts[threadKey]).attachments.length > 0 && (
                            <ul className="mt-2 space-y-1 text-xs">
                              {normalizeReplyDraft(complianceReplyDrafts[threadKey]).attachments.map((attachment) => (
                                <li key={attachment.id} className="flex items-center justify-between gap-2">
                                  <a href={attachment.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
                                    {attachment.name}
                                  </a>
                                  <button type="button" className="text-red-600" onClick={() => handleComplianceReplyAttachmentRemove(threadKey, attachment.id)}>{t('synthesisReport.removeButton')}</button>
                                </li>
                              ))}
                            </ul>
                          )}
                          <div className="mt-2 flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                handleComplianceReplySubmit({ targetId: committee.id, targetType: 'committee' })
                              }
                              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
                                canSaveComplianceComment
                                && (normalizeReplyDraft(complianceReplyDrafts[threadKey]).message.trim().length > 0
                                  || normalizeReplyDraft(complianceReplyDrafts[threadKey]).attachments.length > 0)
                                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                                  : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                              }`}
                              disabled={
                                !canSaveComplianceComment
                                || (normalizeReplyDraft(complianceReplyDrafts[threadKey]).message.trim().length === 0
                                  && normalizeReplyDraft(complianceReplyDrafts[threadKey]).attachments.length === 0)
                              }
                            >
                              {t('synthesisReport.sendReplyButton')}
                            </button>
                            {uploadProgress !== null && (
                              <UploadProgressBar value={uploadProgress} label={t('synthesisReport.uploadingLabel')} />
                            )}
                            {feedbackMessage && (
                              <span className="text-xs font-medium text-emerald-700">
                                {feedbackMessage}
                              </span>
                            )}
                          </div>
                        </div>
                        )}
                        </section>
                        )}
                      </article>
                    );
                  })}
                </div>

                {hasLegacyComplianceComment && (
                  <div className="rounded-xl border border-dashed border-gray-300 p-4 text-sm text-gray-600">
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                      {t('synthesisReport.legacyCommentLabel')}
                    </p>
                    <p className="mt-2 whitespace-pre-line text-gray-700">
                      {renderTextWithLinks(legacyComplianceComment)}
                    </p>
                  </div>
                )}
              </div>
            </CollapsibleSection>
          )}

          {/* Le partage est de la logistique de projet, pas un enjeu : il descend sous les
              sections plutôt que de s'intercaler entre le titre et ce qu'il faut décider. */}
          {(onShareProjectMember || onRemoveProjectMember) && (
            <div id="synthesis-share-section" className="mb-4 rounded-xl border border-gray-200 bg-gray-50 p-4" data-tour-id="synthesis-share-member">
              <div>
                <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-600">
                  {t('synthesisReport.shareSectionTitle')}
                </h2>
                <p className="text-xs text-gray-500 mt-1">
                  {t('synthesisReport.shareSectionHint')}
                </p>
              </div>
              <div className="mt-3">
                <PeoplePicker
                  multiple={false}
                  value={[]}
                  onChange={handleShareMemberAdd}
                  context={`Partage de projet : ${effectiveProjectName}`}
                  placeholder="prenom.nom@lfb.fr"
                  ariaLabel={t('synthesisReport.shareSectionTitle')}
                />
              </div>
              {shareMemberFeedback && (
                <p className="mt-2 text-xs text-emerald-600">{shareMemberFeedback}</p>
              )}
              {normalizedSharedMembers.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {normalizedSharedMembers.map((member) => (
                    <span
                      key={member}
                      className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700"
                    >
                      {member}
                      {typeof onRemoveProjectMember === 'function' && (
                        <button
                          type="button"
                          onClick={() => handleShareMemberRemove(member)}
                          className="rounded-full p-0.5 text-blue-700 hover:bg-blue-100"
                          aria-label={t('synthesisReport.removeMemberAriaLabel', { member })}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <section
            id="synthesis-section-overview"
            className="mb-4"
            aria-labelledby="overview-heading"
            style={{ scrollMarginTop: '1.5rem' }}
          >
            <h2 id="overview-heading" style={{ margin: 0 }} data-tour-id="synthesis-overview">
              <button
                type="button"
                onClick={() => setIsOverviewOpen((previous) => !previous)}
                className="flex w-full items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-5 py-4 text-left transition-colors hover:bg-gray-100"
                aria-expanded={isOverviewOpen}
                aria-controls="overview-panel"
              >
                <svg
                  className="h-4 w-4 flex-shrink-0 text-gray-400 transition-transform duration-200"
                  style={{ transform: isOverviewOpen ? undefined : 'rotate(-90deg)' }}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
                <FileText className="w-5 h-5 flex-shrink-0 text-blue-600" aria-hidden="true" />
                <span className="text-lg font-bold text-gray-800">
                  {overviewTitleLabel}
                </span>
                <span className="ml-auto text-sm font-medium text-blue-600">
                  {isOverviewOpen ? t('synthesisReport.overviewHide') : t('synthesisReport.overviewShow')}
                </span>
              </button>
            </h2>
            {isOverviewOpen && (
              <div
                id="overview-panel"
                className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-5 sm:p-6"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {renderAnswerCards()}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
      </div>
      {isAnswersPanelOpen && (
        <aside
          id="owner-answers-panel"
          aria-labelledby="owner-answers-panel-title"
          data-testid="owner-answers-panel"
          className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-gray-200 bg-white shadow-2xl sm:w-[28rem]"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.defaultPrevented) {
              event.preventDefault();
              closeAnswersPanel();
            }
          }}
        >
          <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-5 py-4">
            <div>
              <h2 id="owner-answers-panel-title" className="m-0 text-lg font-bold text-gray-900">{overviewTitleLabel}</h2>
              <p className="m-0 mt-1 text-xs text-gray-500">{t('synthesisReport.answersPanelHint')}</p>
            </div>
            <button
              ref={answersPanelCloseRef}
              type="button"
              onClick={closeAnswersPanel}
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              {t('synthesisReport.closeButton')}
            </button>
          </div>
          <div className="flex-1 overflow-y-auto bg-blue-50 p-4">
            <div className="grid grid-cols-1 gap-3">
              {renderAnswerCards()}
            </div>
          </div>
        </aside>
      )}
      {isShowcaseFallbackOpen && (
        <div ref={showcaseFallbackRef}>
          <ProjectShowcase
            projectName={effectiveProjectName}
            onClose={handleCloseShowcase}
            analysis={analysis}
            relevantTeams={relevantTeams}
            questions={questions}
            answers={answers}
            timelineDetails={timelineDetails}
            onUpdateAnswers={onUpdateAnswers}
          />
        </div>
      )}
    </div>
  );
};
