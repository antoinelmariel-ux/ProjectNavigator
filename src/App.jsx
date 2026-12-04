import React, { useCallback, useEffect, useMemo, useRef, useState, Suspense } from './react.js';
import { AnnotationLayer } from './components/AnnotationLayer.jsx';
import { ImpersonationBanner } from './components/ImpersonationBanner.jsx';
import { AdminConsoleBanner } from './components/AdminConsoleBanner.jsx';
import {
  LazyBackOffice,
  LazyProjectShowcase,
  LazyAdminProjectsConsole,
  LazyHomeScreen,
  LazyInspirationForm,
  LazyInspirationDetail,
  LazyQuestionnaireScreen,
  LazySynthesisReport,
  LazyOnboardingScreen,
  LoadingFallback
} from './lazyComponents.jsx';
import { Calendar, ChevronRight, Link, Lock, MessageSquare, Settings, Sparkles, UserCircle } from './components/icons.js';
import { buttonClass } from './utils/buttonStyles.js';
import { useModalDialog } from './hooks/useModalDialog.js';
import { ConfirmDialogHost, requestConfirmation } from './components/ConfirmDialog.jsx';
import { MandatoryQuestionsSummary } from './components/MandatoryQuestionsSummary.jsx';
import { SubmissionCancelledNotice } from './components/SubmissionCancelledNotice.jsx';
import { ActivityScopeSelector } from './components/ActivityScopeSelector.jsx';
import { useLanguage, LanguageContext } from './i18n/LanguageContext.jsx';
import { SUPPORTED_LANGUAGES, LANGUAGE_LABELS, getLocaleTag } from './i18n/languages.js';
import { initialQuestions } from './data/questions.js';
import { initialRules } from './data/rules.js';
import { initialRiskLevelRules } from './data/riskLevelRules.js';
import { initialRiskWeights } from './data/riskWeights.js';
import { initialTeams } from './data/teams.js';
import { initialShowcaseThemes } from './data/showcaseThemes.js';
import { initialShowcaseTemplates } from './data/showcaseTemplates.js';
import { initialCurrencies } from './data/currencies.js';
import {
  buildCurrencyRatesSnapshot,
  normalizeCurrencyTable,
  setCurrencyQuestionDefaults,
  setCurrencyTable
} from './utils/currencies.js';
import { initialOnboardingTourConfig } from './data/onboardingTour.js';
import { initialValidationCommitteeConfig } from './data/validationCommitteeConfig.js';
import { initialAdminEmails } from './data/adminEmails.js';
import { initialTechnicalContactEmails } from './data/technicalContactEmails.js';
import { flushPersistedState, loadPersistedState, persistState } from './utils/storage.js';
import { shouldShowQuestion as shouldShowQuestionBase, withActivityScope } from './utils/questions.js';
import {
  computeMandatoryProgress,
  getMissingMandatoryQuestions,
  isAnswerProvided
} from './utils/mandatoryQuestions.js';
import { getMissingForPreliminaryRequest, getProjectReadiness } from './utils/projectReadiness.js';
import {
  getLastSentSnapshot,
  getSubmissionHistory,
  getSubmissionVersion,
  recordSubmission
} from './utils/submissionHistory.js';
import { diffAnswers, getNarrativeQuestionIds } from './utils/answersDiff.js';
import { computePerimeterImpact } from './utils/perimeterImpact.js';
import {
  CONFIRMATION_REEXAMINING,
  getFinalValidationRoundStatus,
  hasLaunchReminderBeenSent,
  markLaunchReminderSent,
  startFinalValidationRound,
  isLaunchSettled,
  isPerimeterOpinionCurrent,
  withPerimeterConfirmation
} from './utils/finalValidationRound.js';
import {
  getDueLaunchReminder,
  getLaunchConfirmationSignal,
  normalizeLaunchReminderDays
} from './utils/launchConfirmation.js';
import { isProjectLaunched, withProjectLaunch, withoutProjectLaunch } from './utils/projectLaunch.js';
import { computeProjectValidationStatus, getProjectCompliancePerimeters } from './utils/projectValidationStatus.js';
import { isCompleteValidationReached, resolveCompleteValidationCopyRecipients } from './utils/completeValidation.js';
import {
  COMMITTEE_REQUESTS_KEY,
  getForcedCommitteeIds,
  isCommitteeRequested,
  withCommitteeRequestWithdrawn,
  withCommitteeRequested
} from './utils/committeeRequests.js';
import {
  PERIMETER_TYPE_COMMITTEE,
  PERIMETER_TYPE_TEAM,
  STAGED_CONSULTATION_KEY,
  buildPerimeterKey,
  getDeferredPerimeterKeys,
  getDeferredPerimeters,
  getSolicitablePerimeters,
  getStagedConsultation,
  withPerimetersSolicited,
  withStagedConsultationClosed,
  withStagedConsultationStart
} from './utils/stagedConsultation.js';
import { stampReviewedVersions, withNeedsReviewSince } from './utils/perimeterReview.js';
import {
  SUBMISSION_KIND_PRELIMINARY,
  getSubmissionKind,
  isPreliminarySubmission,
  isProjectOpenForEditing,
  normalizeSubmissionKind,
  withSubmissionKind
} from './utils/submissionKind.js';
import { analyzeAnswers as analyzeAnswersBase, resolveProjectAnalysis } from './utils/rules.js';
import { extractProjectName } from './utils/projects.js';
import { createDemoProject, demoProjectAnswersSnapshot } from './data/demoProject.js';
import { normalizeRiskWeighting } from './utils/risk.js';
import { normalizeEmail } from './utils/normalizeEmail.js';
import { normalizeProjectEntry, normalizeProjectsCollection } from './utils/projectNormalization.js';
import {
  createDefaultProjectFiltersConfig,
  normalizeProjectFilterConfig,
  stripRetiredProjectFilterFields
} from './utils/projectFilters.js';
import { filterOnboardingStepsForAudience, normalizeOnboardingConfig } from './utils/onboarding.js';
import {
  buildExpertTourAnswers,
  buildExpertTourTeams,
  EXPERT_TOUR_PROJECT_ID,
  EXPERT_TOUR_STAGE_CLAIMED,
  EXPERT_TOUR_STAGE_OPEN,
  EXPERT_TOUR_STAGE_REVIEW,
  isExpertTourStep,
  pickExpertTourTeamId
} from './utils/expertTourDemo.js';
import {
  createDefaultInspirationFiltersConfig,
  createDefaultInspirationFormConfig,
  normalizeInspirationFiltersConfig,
  normalizeInspirationFormConfig
} from './utils/inspirationConfig.js';
import {
  getRequestableValidationCommittees,
  listCommitteeParticipants,
  normalizeValidationCommitteeConfig
} from './utils/validationCommittee.js';
import {
  SHOWCASE_SHARE_PARAM,
  LEGACY_SHOWCASE_SHARE_PARAMS,
  encodeShowcaseShareToken,
  isSharedShowcaseSearch,
  readShowcaseShareToken
} from './utils/showcaseShareLink.js';
import {
  FOCUS_KIND_COMMITTEE,
  FOCUS_KIND_NOTE,
  FOCUS_KIND_TEAM,
  FOCUS_MESSAGE_OPINION,
  appendNotificationFocus,
  buildComplianceChangeMessage,
  combineComplianceChangeMessages,
  getNotificationFocusView,
  getShowcaseNoteReplyTarget,
  readNotificationFocus
} from './utils/notificationLinks.js';
import { resolveTeamRecipients } from './utils/teamMemberRules.js';
import { isTeamAutoValidated, resolveEffectiveTeamComplianceEntry } from './utils/complianceAutoValidation.js';
import {
  MEETING_ANSWER_NO,
  MEETING_ANSWER_YES,
  MEETING_COMMITTEE_PARAM,
  MEETING_REQUESTS_KEY,
  MEETING_RESPONSE_PARAM,
  MEETING_TEAM_PARAM,
  buildMeetingAttendees,
  getMeetingRequest,
  isMeetingRequestOpen,
  withMeetingOrganized,
  withMeetingRequested,
  withMeetingResponse
} from './utils/meetingRequests.js';
import { buildMeetingIcs } from './utils/meetingInvitation.js';
import {
  ACTIVITY_CHECK_KEY,
  PROJECT_HOLD_CANCELLED,
  PROJECT_HOLD_KEY,
  PROJECT_HOLD_STANDBY,
  PROJECT_LIFECYCLE_ACTIVE,
  getProjectLifecycleState,
  isActivityReminderDue,
  isEligibleForActivityCheck,
  isProjectOnHold,
  isProjectOutOfCircuit,
  withActivityConfirmed,
  withActivityReminderSent,
  withProjectHold,
  withProjectResumed
} from './utils/projectHold.js';
import {
  EMAIL_ACTION_ACTIVITY,
  EMAIL_ACTION_MEETING,
  EMAIL_ACTION_PARAM_NAMES,
  PROJECT_ACTIVITY_CONFIRM,
  PROJECT_ACTIVITY_PARAM,
  readEmailAction
} from './utils/emailActions.js';
import { normalizeTeamContacts } from './utils/teamContacts.js';
import {
  FOLLOWER_ACTION_ADD,
  applyFollowerAction,
  preservePerimeterFollowers
} from './utils/perimeterFollowers.js';
import {
  CLAIM_ACTION_CLAIM,
  CLAIM_ACTION_IMPLICIT,
  CLAIM_ACTION_REASSIGN,
  CLAIM_ACTION_RELEASE,
  CLAIM_ACTION_TAKEOVER,
  CLAIM_ACTION_TRANSFER,
  applyClaimAction,
  getClaimStaleness,
  getPerimeterClaim,
  getPerimeterClaimHistory,
  getUnclaimedReminderState,
  hasActivePerimeterClaim,
  isTeamContact,
  markClaimReminderSent,
  markUnclaimedReminderSent,
  resolveClaimAwareRecipients,
  resolveClaimCopyRecipients
} from './utils/projectClaims.js';
import {
  applyAbsenceSubstitution,
  normalizeAbsence,
  normalizeTeamPreferences,
  setTeamPreference
} from './utils/teamMemberProfile.js';
import { normalizeRulesTeamReferences } from './utils/teamIds.js';
import { MANUAL_TEAM_REQUESTS_KEY, addManualTeamRequest, normalizeManualTeamRequests, removeManualTeamRequest } from './utils/manualTeamRequests.js';
import {
  canPermanentlyDeleteProject,
  isProjectInOwnerTrash,
  isProjectTrashed,
  isRespondingExpert,
  withProjectPurgedByOwner,
  withProjectRestored,
  withProjectTrashed
} from './utils/projectTrash.js';
import { canQuestionHaveDoubt, withQuestionDoubt, withoutQuestionDoubt, getOpenQuestionDoubts } from './utils/questionDoubts.js';
import { getCurrentUser, getRealUser } from './utils/spContext.js';
import { isImpersonating } from './utils/impersonation.js';
import { ensureSynthesisSeenRecord, getSynthesisSeenAt, markSynthesisSeen } from './utils/synthesisSeen.js';
import { buildAdminConsoleUrl, isAdminConsoleActive } from './utils/adminConsole.js';
import { dataProvider } from './utils/dataProvider.js';
import { inspirationDataProvider, buildOnboardingDemoInspirations } from './utils/inspirationDataProvider.js';
import { projectMembersProvider } from './utils/projectMembersProvider.js';
import { userProfileProvider } from './utils/userProfileProvider.js';
import { showcaseStickyNotesProvider } from './utils/showcaseStickyNotesProvider.js';
import { complianceCommentsProvider } from './utils/complianceCommentsProvider.js';
import { filesIndexProvider } from './utils/filesIndexProvider.js';
import { rulesProvider } from './utils/rulesProvider.js';
import { sampleProjectsProvider } from './utils/sampleProjectsProvider.js';
import { teamsProvider } from './utils/teamsProvider.js';
import { committeesProvider } from './utils/committeesProvider.js';
import { faqProvider } from './utils/faqProvider.js';
import {
  normalizeSessions as normalizeCommitteeSessions,
  listUnbookedTriggeredProjectIds,
  getFreeMinutesAhead,
  isCommitteeChair,
  buildSessionTimeline,
  getCommitteeChairEmails,
  applyCommitteePassageDecision,
  getCurrentPassageSessionId,
  isLatestProjectPassage,
  getDueOwnerReminder,
  getPlanningReminderSession,
  isSessionPast,
  removeUpcomingProjectPassages,
  stampCommitteeOpinionSessions
} from './utils/committeeSessions.js';
import { committeeSessionsProvider } from './utils/committeeSessionsProvider.js';
import { committeeInvitationsProvider } from './utils/committeeInvitationsProvider.js';
import { projectActivityProvider } from './utils/projectActivityProvider.js';
import { buildProjectActivityRow, getReminderSentAtToAdopt, selectProjectActivityRowsToSync } from './utils/projectActivitySync.js';
import { applyProjectMembers, computeSessionInvitations, selectInvitationsToSync } from './utils/committeeInvitations.js';
import { describeCommitteeSessionForEmail } from './utils/committeeSessionEmails.js';
import { useCommitteeSessionActions } from './hooks/useCommitteeSessionActions.js';
import { CommitteeAgendaScreen } from './components/committee/CommitteeAgendaScreen.jsx';
import { CommitteeAgendaParticipantView } from './components/committee/CommitteeAgendaParticipantView.jsx';
import { MyCommitteePassagesScreen } from './components/committee/MyCommitteePassagesScreen.jsx';
import {
  buildParticipantAgenda,
  countUpcomingUserPassages,
  getCommitteePassageHint,
  hasUserCommitteePassages,
  listUserCommitteePassages
} from './utils/userCommitteePassages.js';
import { normalizeFaqEntries } from './utils/faqEntries.js';
import { normalizeHelpManuals } from './utils/helpManuals.js';
import { normalizeProjectSearchConfig } from './utils/projectSearch.js';
import { projectSearchConfigStore } from './utils/projectSearchConfigProvider.js';
import { mergeComplianceComments } from './utils/mergeComplianceComments.js';
import { createAutosaveQueue } from './utils/autosaveQueue.js';
import { createRetryQueue } from './utils/retryQueue.js';
import {
  diagnoseSharePointInstallation,
  publishReferentialSettings,
  reinitializeSharePointConfiguration
} from './utils/sharePointSetup.js';
import { isSharePointMode, withWebViewEnv } from './config/sharepointConfig.js';
import { REFERENTIAL_FILES, loadReferentials } from './utils/referentialStore.js';
import { listPossiblyDeletedProjects, mergeServerAndLocalProjects } from './utils/syncMerge.js';
import { queueNotification } from './utils/notificationQueue.js';
import { MESSAGE_FIRST_NOTIFICATION_TYPES, NOTIFICATION_TYPES, buildNotification, escapeHtml } from './utils/notificationTemplates.js';
import { buildNotificationGroupKey } from './utils/notificationGrouping.js';
import { resolveLocalizedText } from './utils/localizedContent.js';
import { DEFAULT_LANGUAGE } from './i18n/languages.js';
import HEADER_LOGO_PATH from './components/logo.png';
import { injectStyles } from './styles/injectStyles.js';
import { loadShowcaseStyles } from './styles/loadShowcaseStyles.js';
import { scrollAppTo } from './utils/scrollContainer.js';
import { openStaticPage, staticPageLinkProps } from './utils/staticPages.js';
import { normalizeEnvironmentBanner, getEnvironmentBannerText } from './utils/environmentBanner.js';
import { loadReportingHierarchy, normalizeTeamVisibility } from './utils/reportingHierarchy.js';
import { StaticPageDialog } from './components/StaticPageDialog.jsx';

const APP_VERSION = 'v1.0.385';

class AdminBackOfficeErrorBoundary extends React.Component {
  static contextType = LanguageContext;

  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      console.error('Erreur lors du chargement du back-office :', error);
    }
  }

  handleRecovery = () => {
    this.setState({ hasError: false });
    if (typeof this.props.onRecover === 'function') {
      this.props.onRecover();
    }
  };

  render() {
    if (this.state.hasError) {
      const t = this.context && typeof this.context.t === 'function' ? this.context.t : (key) => key;
      return (
        <div className="rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-red-700">{t('app.backOfficeErrorBoundary.title')}</h2>
          <p className="mt-2 text-sm text-gray-600">{t('app.backOfficeErrorBoundary.message')}</p>
          <button
            type="button"
            onClick={this.handleRecovery}
            className="mt-4 inline-flex items-center rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
          >
            {t('app.backOfficeErrorBoundary.backButton')}
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

const resolveShowcaseDisplayMode = (value) => {
  if (value === 'light') {
    return 'light';
  }
  if (value === 'full') {
    return 'full';
  }
  return null;
};

const ensureTourGuideAssets = async () => {
  if (typeof window === 'undefined') {
    return false;
  }

  if (window.TourGuideClient) {
    return true;
  }

  const [, { default: tourGuideCss }] = await Promise.all([
    import(/* webpackChunkName: "tourguide" */ './vendor/tourguide.js'),
    import(/* webpackChunkName: "tourguide" */ './styles/tourguide.css?raw')
  ]);
  injectStyles('tourguide', tourGuideCss);
  return typeof window.TourGuideClient === 'function';
};

const ANNOTATION_COLORS = [
  '#2563eb',
  '#ec4899',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#0ea5e9',
  '#14b8a6',
  '#ef4444',
  '#ea580c'
];

const BACK_OFFICE_PASSWORD_HASH = '3c5b8c6aaa89db61910cdfe32f1bdb193d1923146dbd6a7b0634a32ab73ac1af';
const BACK_OFFICE_PASSWORD_FALLBACK_DIGEST = '86ceec83';

const computeBackOfficePasswordDigest = async (value) => {
  if (typeof value !== 'string' || value.length === 0) {
    return '';
  }

  const globalCrypto =
    typeof globalThis !== 'undefined' && typeof globalThis.crypto !== 'undefined'
      ? globalThis.crypto
      : undefined;

  const hasSubtleCrypto =
    !!globalCrypto?.subtle && typeof TextEncoder !== 'undefined';

  if (hasSubtleCrypto) {
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(value);
      const digest = await globalCrypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('');
    } catch (error) {
      // Fallback defined below
    }
  }

  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }

  return hash.toString(16).padStart(8, '0');
};

const verifyBackOfficePassword = async (value) => {
  const digest = await computeBackOfficePasswordDigest(value);

  if (!digest) {
    return false;
  }

  if (digest.length === BACK_OFFICE_PASSWORD_HASH.length) {
    return digest === BACK_OFFICE_PASSWORD_HASH;
  }

  return digest === BACK_OFFICE_PASSWORD_FALLBACK_DIGEST;
};

const COMPLIANCE_COMMENTS_KEY = '__compliance_team_comments__';
const PUBLIC_VISIBILITY_KEY = '__public_visibility__';
const SHOWCASE_COMMENT_EDIT_DEBOUNCE_MS = 1200;
const SHOWCASE_COMMENT_IDLE_NOTIFY_MS = 30000;
const MAX_DELETION_CHECKS = 50;

const REFERENTIAL_SELECTION_KEYS = Object.keys(REFERENTIAL_FILES);
const REFERENTIAL_FILE_NAME_TO_KEY = Object.fromEntries(
  Object.entries(REFERENTIAL_FILES).map(([key, definition]) => [definition.file, key])
);
const buildReferentialFlags = (value) =>
  REFERENTIAL_SELECTION_KEYS.reduce((acc, key) => {
    acc[key] = value;
    return acc;
  }, {});
const buildFullReferentialSelection = () => buildReferentialFlags(true);

// Libellés (en anglais, comme le reste des gabarits de notification) des statuts de validation
// posés par une équipe/un comité conformité sur le rapport de synthèse — voir COMMENT_STATUS_OPTIONS
// dans SynthesisReport.jsx pour les valeurs sources.
const COMPLIANCE_STATUS_EMAIL_LABELS = {
  validated: 'Validated',
  validated_with_conditions: 'Validated with conditions',
  pending_information: 'Pending information',
  not_concerned: 'Not concerned',
  rejected: 'Rejected'
};

// Motifs de reprise d'un projet déjà pris en charge (voir CLAIM_REASONS dans projectClaims.js),
// en anglais eux aussi puisqu'ils partent dans l'extrait de la notification.
const CLAIM_REASON_EMAIL_LABELS = {
  absence: 'Absence',
  workload: 'Workload',
  departure: 'Departure',
  other: 'Other reason'
};

const normalizeRecipientList = (emails = []) => {
  const unique = new Set();
  (Array.isArray(emails) ? emails : []).forEach((email) => {
    const normalized = normalizeEmail(email);
    if (normalized) {
      unique.add(normalized);
    }
  });
  return Array.from(unique);
};

const cloneDeep = (value) => {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch (error) {
      // Fallback to JSON strategy below
    }
  }

  try {
    return JSON.parse(JSON.stringify(value));
  } catch (error) {
    return value;
  }
};

const clamp01 = (value) => {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return 0;
  }

  if (value < 0) {
    return 0;
  }

  if (value > 1) {
    return 1;
  }

  return value;
};

const createAnnotationId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  return `note-${Date.now()}-${Math.round(Math.random() * 100000)}`;
};


const formatSyncStatusLabel = (syncStatus, t) => {
  const state = syncStatus?.state;
  if (state === 'syncing') return t('app.sync.syncing');
  if (state === 'offline') return t('app.sync.offline');
  if (state === 'conflict') return t('app.sync.conflict');
  return t('app.sync.synced');
};

const formatSyncMeta = (syncStatus, t, language) => {
  if (!syncStatus?.updatedAt) return '';

  const date = new Date(syncStatus.updatedAt);
  const time = Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString(getLocaleTag(language), { hour: '2-digit', minute: '2-digit' });

  if (!time) return '';
  if (syncStatus.updatedBy) {
    return t('app.sync.lastModifiedBy', { user: syncStatus.updatedBy, time });
  }
  return t('app.sync.lastModifiedAt', { time });
};

const createInspirationId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  return `inspiration-${Date.now()}-${Math.round(Math.random() * 100000)}`;
};

const buildThreadReplyMailKey = (projectId, focus) => (
  focus?.message && focus.message !== FOCUS_MESSAGE_OPINION
    ? [projectId || '', focus.kind, focus.id, focus.message].join('|')
    : ''
);

// Un post-it n'existe que dans le mode d'affichage où il a été posé (sa portée) : le lien d'un
// mail qui en parle rouvre la vitrine dans ce mode-là, faute de quoi il n'y serait pas.
const buildNoteLinkParams = (note) => (
  note?.scope === 'display-light' ? { showcaseMode: 'light' } : undefined
);

const buildAnnotationContextKey = ({ screen, projectId, scope }) => {
  const base = screen === 'showcase' ? `showcase:${projectId || 'unknown'}` : screen;

  if (screen === 'showcase' && scope) {
    return `${base}:${scope}`;
  }

  return base || 'global';
};

const restoreShowcaseQuestions = (currentQuestions, referenceQuestions = initialQuestions) => {
  if (!Array.isArray(currentQuestions)) {
    return referenceQuestions;
  }

  const nextQuestions = currentQuestions.slice();
  let changed = false;

  referenceQuestions.forEach((referenceQuestion, referenceIndex) => {
    if (!referenceQuestion || !referenceQuestion.showcase) {
      return;
    }

    const existingIndex = nextQuestions.findIndex((item) => item && item.id === referenceQuestion.id);

    if (existingIndex === -1) {
      const clonedQuestion = cloneDeep(referenceQuestion);
      const insertionIndex = Math.min(referenceIndex, nextQuestions.length);
      nextQuestions.splice(insertionIndex, 0, clonedQuestion);
      changed = true;
      return;
    }

    const existingQuestion = nextQuestions[existingIndex];
    const existingShowcaseMeta = existingQuestion && existingQuestion.showcase;
    const referenceShowcaseMeta = referenceQuestion.showcase;

    const showcaseMetaDiffers =
      !existingShowcaseMeta ||
      JSON.stringify(existingShowcaseMeta) !== JSON.stringify(referenceShowcaseMeta);

    if (showcaseMetaDiffers) {
      nextQuestions[existingIndex] = {
        ...existingQuestion,
        showcase: cloneDeep(referenceShowcaseMeta)
      };
      changed = true;
    }
  });

  return changed ? nextQuestions : currentQuestions;
};


const areAnswersEqual = (previousValue, nextValue) => {
  if (previousValue === nextValue) {
    return true;
  }

  if (Array.isArray(previousValue) && Array.isArray(nextValue)) {
    try {
      return JSON.stringify(previousValue) === JSON.stringify(nextValue);
    } catch (error) {
      if (previousValue.length !== nextValue.length) {
        return false;
      }
      return previousValue.every((entry, index) => entry === nextValue[index]);
    }
  }

  if (
    previousValue &&
    nextValue &&
    typeof previousValue === 'object' &&
    typeof nextValue === 'object'
  ) {
    try {
      return JSON.stringify(previousValue) === JSON.stringify(nextValue);
    } catch (error) {
      return false;
    }
  }

  return false;
};

const findQuestionById = (questions, id) => {
  if (!Array.isArray(questions)) {
    return null;
  }

  return questions.find(question => question?.id === id) || null;
};

const normalizeMilestoneListValue = (value) => {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map(item => ({
      date: typeof item?.date === 'string' ? item.date.trim() : '',
      description: typeof item?.description === 'string' ? item.description.trim() : ''
    }))
    .filter(entry => entry.date.length > 0 || entry.description.length > 0)
    .map(entry => ({
      date: entry.date,
      description: entry.description
    }));
};

const areMilestoneListsEqual = (previousValue, nextValue) => {
  if (previousValue.length !== nextValue.length) {
    return false;
  }

  return previousValue.every((entry, index) => {
    const nextEntry = nextValue[index];
    if (!nextEntry) {
      return false;
    }

    return entry.date === nextEntry.date && entry.description === nextEntry.description;
  });
};

const applyAnswerUpdates = (
  prevAnswers = {},
  updates,
  questions,
  predicate,
  options = {}
) => {
  if (!updates || typeof updates !== 'object') {
    return { nextAnswers: prevAnswers, changed: false };
  }

  const entries = Object.entries(updates);
  if (entries.length === 0) {
    return { nextAnswers: prevAnswers, changed: false };
  }

  const nextAnswers = { ...prevAnswers };
  let changed = false;

  entries.forEach(([questionId, value]) => {
    if (!questionId) {
      return;
    }

    const question = findQuestionById(questions, questionId);
    const questionType = question?.type;

    if (questionType === 'milestone_list') {
      const normalizedValue = normalizeMilestoneListValue(value);
      const previousRawValue = nextAnswers[questionId];
      const previousValue = Array.isArray(previousRawValue)
        ? normalizeMilestoneListValue(previousRawValue)
        : [];
      const previousRawJson = JSON.stringify(Array.isArray(previousRawValue) ? previousRawValue : []);
      const normalizedJson = JSON.stringify(normalizedValue);

      if (normalizedValue.length > 0) {
        if (!areMilestoneListsEqual(previousValue, normalizedValue) || previousRawJson !== normalizedJson) {
          changed = true;
          nextAnswers[questionId] = normalizedValue;
        }
      } else if (questionId in nextAnswers) {
        changed = true;
        delete nextAnswers[questionId];
      }

      return;
    }

    if (Array.isArray(value)) {
      const filtered = value
        .map(item => (typeof item === 'string' ? item.trim() : item))
        .filter(item => {
          if (typeof item === 'string') {
            return item.length > 0;
          }
          return item !== null && item !== undefined;
        });

      const previousValue = nextAnswers[questionId];
      const arraysAreEqual = Array.isArray(previousValue)
        && previousValue.length === filtered.length
        && previousValue.every((item, index) => item === filtered[index]);

      if (filtered.length > 0) {
        if (!arraysAreEqual) {
          changed = true;
        }
        nextAnswers[questionId] = filtered;
      } else if (questionId in nextAnswers) {
        changed = true;
        delete nextAnswers[questionId];
      }

      return;
    }

    if (value === null || value === undefined) {
      if (questionId in nextAnswers) {
        changed = true;
        delete nextAnswers[questionId];
      }
      return;
    }

    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.length > 0) {
        if (nextAnswers[questionId] !== value) {
          changed = true;
          nextAnswers[questionId] = value;
        }
      } else if (questionId in nextAnswers) {
        changed = true;
        delete nextAnswers[questionId];
      }
      return;
    }

    if (nextAnswers[questionId] !== value) {
      changed = true;
      nextAnswers[questionId] = value;
    }
  });

  if (!changed) {
    return { nextAnswers: prevAnswers, changed: false };
  }

  const canEvaluatePredicate = typeof predicate === 'function';
  const shouldPreserveQuestion = typeof options.shouldPreserveQuestion === 'function'
    ? options.shouldPreserveQuestion
    : null;
  const questionsToRemove = Array.isArray(questions) && canEvaluatePredicate
    ? questions
        .filter(question => {
          if (!question || !question.id) {
            return false;
          }

          const wasVisible = predicate(question, prevAnswers);
          const isVisible = predicate(question, nextAnswers);

          if (isVisible) {
            return false;
          }

          if (shouldPreserveQuestion && shouldPreserveQuestion(question, {
            prevAnswers,
            nextAnswers
          })) {
            return false;
          }

          if (wasVisible) {
            return true;
          }

          return isAnswerProvided(nextAnswers[question.id]) || isAnswerProvided(prevAnswers[question.id]);
        })
        .map(question => question.id)
    : [];

  if (questionsToRemove.length > 0) {
    questionsToRemove.forEach(questionId => {
      if (questionId in nextAnswers) {
        changed = true;
        delete nextAnswers[questionId];
      }
    });
  }

  return { nextAnswers, changed };
};

const resolveFallbackQuestionsLength = (savedState, currentQuestionsLength = initialQuestions.length) => {
  if (savedState && Array.isArray(savedState.questions) && savedState.questions.length > 0) {
    return savedState.questions.length;
  }

  return currentQuestionsLength;
};

const buildInitialProjectsState = () => {
  const savedState = loadPersistedState();

  const providerProjects = typeof dataProvider?.listProjectsSync === 'function'
    ? normalizeProjectsCollection(dataProvider.listProjectsSync(), initialQuestions.length)
    : [];

  if (!savedState) {
    if (Array.isArray(providerProjects) && providerProjects.length > 0) {
      return providerProjects;
    }

    // En mode SharePoint, l’hydratation serveur arrive juste après : ne pas semer de
    // projet de démo, sinon l’autosave peut l’écrire pour de vrai avant que le serveur réponde.
    return isSharePointMode() ? [] : [createDemoProject()];
  }

  const fallbackQuestions = Array.isArray(savedState.questions) ? savedState.questions : initialQuestions;
  const fallbackRules = Array.isArray(savedState.rules)
    ? normalizeRulesTeamReferences(savedState.rules)
    : initialRules;
  const fallbackRiskLevelRules = Array.isArray(savedState.riskLevelRules)
    ? savedState.riskLevelRules
    : initialRiskLevelRules;
  const fallbackRiskWeights = savedState && typeof savedState.riskWeights === 'object'
    ? normalizeRiskWeighting(savedState.riskWeights)
    : initialRiskWeights;
  const fallbackQuestionsLength = resolveFallbackQuestionsLength(savedState, fallbackQuestions.length);

  const normalizedProjects = normalizeProjectsCollection(savedState.projects, fallbackQuestionsLength)
    || normalizeProjectsCollection(savedState.submittedProjects, fallbackQuestionsLength);

  if (normalizedProjects && normalizedProjects.length > 0) {
    return normalizedProjects;
  }

  if (Array.isArray(providerProjects) && providerProjects.length > 0) {
    return providerProjects;
  }

  if (isSharePointMode()) {
    return [];
  }

  return [createDemoProject({
    questions: fallbackQuestions,
    rules: fallbackRules,
    riskLevelRules: fallbackRiskLevelRules,
    riskWeights: fallbackRiskWeights
  })];
};

const getStoredInspirationProjects = () => {
  const savedState = loadPersistedState();
  if (savedState && Array.isArray(savedState.inspirationProjects)) {
    return cloneDeep(savedState.inspirationProjects);
  }

  // En mode SharePoint la lecture est asynchrone : l’hydratation réconcilie ensuite.
  return typeof inspirationDataProvider?.listInspirationsSync === 'function'
    ? cloneDeep(inspirationDataProvider.listInspirationsSync())
    : [];
};

const buildInitialOnboardingConfig = () => {
  const savedState = loadPersistedState();
  if (savedState && savedState.onboardingTourConfig) {
    return normalizeOnboardingConfig(savedState.onboardingTourConfig);
  }

  return cloneDeep(initialOnboardingTourConfig);
};

// Seuils de rappel avant lancement, côté référentiel publié comme les autres réglages globaux :
// une organisation qui prépare ses lancements deux mois à l'avance n'a pas les mêmes repères
// qu'une autre qui décide en trois semaines.
const buildInitialLaunchReminderDays = () => {
  const savedState = loadPersistedState();
  return normalizeLaunchReminderDays(savedState?.launchReminderDays);
};

const buildInitialValidationCommitteeConfig = () => {
  const savedState = loadPersistedState();
  if (savedState && savedState.validationCommitteeConfig) {
    return normalizeValidationCommitteeConfig(savedState.validationCommitteeConfig);
  }

  return normalizeValidationCommitteeConfig(initialValidationCommitteeConfig);
};

const buildInitialAdminEmailsState = () => {
  const savedState = loadPersistedState();
  if (savedState && Array.isArray(savedState.adminEmails)) {
    return savedState.adminEmails;
  }

  return cloneDeep(initialAdminEmails);
};

const buildInitialTeamVisibility = () => normalizeTeamVisibility(loadPersistedState()?.teamVisibility);

const buildInitialHelpManuals = () => normalizeHelpManuals(loadPersistedState()?.helpManuals);
// Sur SharePoint, le cache local est partagé par tous les sites du tenant (même origine) : une bande
// lue depuis lui s'afficherait en production après un passage sur la démo. Seul settings.json du site
// courant fait foi.
const ENVIRONMENT_BANNER_STYLES = {
  amber: { backgroundColor: '#fbbf24', color: '#451a03' },
  violet: { backgroundColor: '#7c3aed', color: '#ffffff' },
  blue: { backgroundColor: '#1d4ed8', color: '#ffffff' },
  rose: { backgroundColor: '#be123c', color: '#ffffff' }
};
const buildInitialEnvironmentBanner = () =>
  normalizeEnvironmentBanner(isSharePointMode() ? null : loadPersistedState()?.environmentBanner);
const buildInitialProjectSearchDefaults = () => normalizeProjectSearchConfig(loadPersistedState()?.projectSearchDefaults);

const buildInitialTechnicalContactEmailsState = () => {
  const savedState = loadPersistedState();
  if (savedState && Array.isArray(savedState.technicalContactEmails)) {
    return savedState.technicalContactEmails;
  }

  return cloneDeep(initialTechnicalContactEmails);
};

// Projets types du banc d'essai du back-office : jeux de reponses nommes, partages par
// l'equipe conformite, qu'un expert charge pour voir ce que les regles produisent.
const buildInitialComplianceSampleProjectsState = () => {
  const savedState = loadPersistedState();
  if (savedState && Array.isArray(savedState.complianceSampleProjects)) {
    return savedState.complianceSampleProjects;
  }

  return [];
};

// Séances des comités (committeeSessions.js). En mode SharePoint elles viennent de la liste
// CN_CommitteeSessions (hydratation) ; en local elles vivent dans cette tranche.
const buildInitialCommitteeSessionsState = () => {
  const savedState = loadPersistedState();
  return savedState ? normalizeCommitteeSessions(savedState.committeeSessions) : [];
};

// FAQ de la fenêtre d'aide, éditée dans le back-office. En mode SharePoint elle vient de la
// liste CN_Faq (hydratation) ; en local elle vit dans cette tranche de complianceNavigatorState.
const buildInitialFaqEntriesState = () => {
  const savedState = loadPersistedState();
  return savedState ? normalizeFaqEntries(savedState.faqEntries) : [];
};

const isOnboardingProject = (project) => {
  if (!project || typeof project !== 'object') {
    return false;
  }

  const { id } = project;
  if (typeof id !== 'string' || id.length === 0) {
    return false;
  }

  return id === 'onboarding-demo' || id.startsWith('tour-');
};

const sanitizeRestoredProjects = (projects) => {
  if (!Array.isArray(projects)) {
    return [];
  }

  const restored = projects.filter(project => !isOnboardingProject(project));

  if (restored.length === 0) {
    return [];
  }

  return cloneDeep(restored);
};

export const App = () => {
  const { language, setLanguage, t } = useLanguage();
  const [mode, setMode] = useState('user');
  const [screen, setScreen] = useState('home');
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [analysis, setAnalysis] = useState(null);
  const [projects, setProjects] = useState(buildInitialProjectsState);
  const projectsRef = useRef(projects);
  const openedProjectAnswersRef = useRef(null);
  const showcaseOpenedAnswersRef = useRef(null);
  const [inspirationProjects, setInspirationProjects] = useState(() => []);
  const [hasLoadedInspirationProjects, setHasLoadedInspirationProjects] = useState(false);
  const [onboardingTourConfig, setOnboardingTourConfig] = useState(buildInitialOnboardingConfig);
  const [activeInspirationId, setActiveInspirationId] = useState(null);
  const [activeProjectId, setActiveProjectId] = useState(null);
  const [synthesisFocusPerimeter, setSynthesisFocusPerimeter] = useState(null);
  const [validationError, setValidationError] = useState(null);
  const [saveFeedback, setSaveFeedback] = useState(null);
  const [submittedProjectNotice, setSubmittedProjectNotice] = useState(null);
  const [cancelledSubmissionNotice, setCancelledSubmissionNotice] = useState(null);
  const [showcaseProjectContext, setShowcaseProjectContext] = useState(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [publishedReferentialSignatures, setPublishedReferentialSignatures] = useState(null);
  const [referentialPublishState, setReferentialPublishState] = useState({});
  const [syncStatus, setSyncStatus] = useState({ state: 'synced', updatedAt: null, updatedBy: '' });
  const [isOnline, setIsOnline] = useState(
    () => typeof navigator === 'undefined' || navigator.onLine !== false
  );
  const [returnToSynthesisAfterEdit, setReturnToSynthesisAfterEdit] = useState(false);
  const [isOnboardingActive, setIsOnboardingActive] = useState(false);
  const [onboardingStepId, setOnboardingStepId] = useState(null);
  const [tourGuideStatus, setTourGuideStatus] = useState('loading');
  const tourInstanceRef = useRef(null);
  const onboardingStateRef = useRef(null);
  const onboardingDemoDataRef = useRef(null);
  const isOnboardingActiveRef = useRef(false);

  const [questions, setQuestions] = useState(() => restoreShowcaseQuestions(initialQuestions));
  const [rules, setRules] = useState(initialRules);
  const [riskLevelRules, setRiskLevelRules] = useState(initialRiskLevelRules);
  const [riskWeights, setRiskWeights] = useState(() => normalizeRiskWeighting(initialRiskWeights));
  const [teams, setTeams] = useState(initialTeams);
  const [showcaseThemes, setShowcaseThemes] = useState(initialShowcaseThemes);
  const [showcaseTemplates, setShowcaseTemplates] = useState(initialShowcaseTemplates);
  const [currencies, setCurrencies] = useState(initialCurrencies);
  const [projectFilters, setProjectFiltersState] = useState(() => createDefaultProjectFiltersConfig());
  const [inspirationFilters, setInspirationFilters] = useState(() => createDefaultInspirationFiltersConfig());
  const [inspirationFormFields, setInspirationFormFields] = useState(() => createDefaultInspirationFormConfig());
  const [homeView, setHomeView] = useState('platform');
  const [isHydrated, setIsHydrated] = useState(false);
  const [sharePointSync, setSharePointSync] = useState(() =>
    isSharePointMode() ? { state: 'loading', message: '' } : { state: 'local-only', message: '' }
  );
  const [persistenceError, setPersistenceError] = useState(false);
  const [validationCommitteeConfig, setValidationCommitteeConfig] = useState(buildInitialValidationCommitteeConfig);
  const [launchReminderDays, setLaunchReminderDays] = useState(buildInitialLaunchReminderDays);
  const [adminEmails, setAdminEmails] = useState(buildInitialAdminEmailsState);
  const [technicalContactEmails, setTechnicalContactEmails] = useState(buildInitialTechnicalContactEmailsState);
  const [teamVisibility, setTeamVisibility] = useState(buildInitialTeamVisibility);
  const [helpManuals, setHelpManualsState] = useState(buildInitialHelpManuals);
  // Configuration par défaut de la recherche de projets, proposée par un administrateur à tous les
  // experts (settings.json) ; chacun la personnalise ensuite dans son profil.
  const [projectSearchDefaults, setProjectSearchDefaults] = useState(buildInitialProjectSearchDefaults);
  const [environmentBanner, setEnvironmentBanner] = useState(buildInitialEnvironmentBanner);
  const [complianceSampleProjects, setComplianceSampleProjects] = useState(buildInitialComplianceSampleProjectsState);
  const [faqEntries, setFaqEntries] = useState(buildInitialFaqEntriesState);
  const [committeeSessions, setCommitteeSessions] = useState(buildInitialCommitteeSessionsState);
  // État des invitations Outlook (CN_CommitteeInvitations), par id d'invitation : ce que le flux
  // en a fait. Vide hors mode SharePoint, où aucun flux n'envoie quoi que ce soit.
  const [committeeInvitationRecords, setCommitteeInvitationRecords] = useState({});
  const [areCommitteeInvitationsLoaded, setAreCommitteeInvitationsLoaded] = useState(false);
  const committeeInvitationRecordsRef = useRef(committeeInvitationRecords);
  committeeInvitationRecordsRef.current = committeeInvitationRecords;
  // Relance d'inactivité en mode SharePoint (CN_ProjectActivity, projectActivitySync.js) : une
  // ligne par projet, par id. `null` tant que la liste n'a pas été lue — ou si elle ne peut pas
  // l'être (pas encore créée) : la relance reste alors faite par l'application, comme en local.
  const [projectActivityRecords, setProjectActivityRecords] = useState(null);
  const [isBackOfficeUnlocked, setIsBackOfficeUnlocked] = useState(false);
  const [backOfficeAuthError, setBackOfficeAuthError] = useState(null);
  const [isBackOfficePromptOpen, setIsBackOfficePromptOpen] = useState(false);
  const [backOfficePromptValue, setBackOfficePromptValue] = useState('');
  const [backOfficePromptError, setBackOfficePromptError] = useState('');

  const normalizedOnboardingConfig = useMemo(
    () => normalizeOnboardingConfig(onboardingTourConfig),
    [onboardingTourConfig]
  );
  const normalizedAdminEmails = useMemo(
    () => (Array.isArray(adminEmails) ? adminEmails.map(normalizeEmail).filter(Boolean) : []),
    [adminEmails]
  );
  const normalizedTechnicalContactEmails = useMemo(
    () => (Array.isArray(technicalContactEmails) ? technicalContactEmails.map(normalizeEmail).filter(Boolean) : []),
    [technicalContactEmails]
  );
  // Les contacts techniques ont les mêmes droits que les administrateurs (accès back-office
  // sans mot de passe, « Voir en tant que », etc.) — seule la liste des destinataires des
  // rapports de plantage automatiques (main.jsx) distingue les deux listes.
  const normalizedAdminRightsEmails = useMemo(
    () => Array.from(new Set([...normalizedAdminEmails, ...normalizedTechnicalContactEmails])),
    [normalizedAdminEmails, normalizedTechnicalContactEmails]
  );
  // Résolu par main.jsx avant le premier rendu : référence stable pour toute la vie de l’app.
  // En simulation « Voir en tant que », c'est déjà l'identité simulée qui sort d'ici — toute la
  // logique de rôles en découle sans autre point de branchement.
  const currentUser = getCurrentUser();
  const isSimulatedSession = isImpersonating();
  // Fenêtre ouverte depuis le back-office (voir adminConsole.js) : seule à donner la main sur
  // tous les projets, brouillons des autres compris. Fixée par main.jsx avant le premier rendu.
  const isAdminConsole = isAdminConsoleActive();
  const realUserEmail = useMemo(
    () => normalizeEmail(getRealUser()?.mail || getRealUser()?.userPrincipalName || ''),
    []
  );
  const currentUserEmail = useMemo(
    () => normalizeEmail(currentUser?.mail || currentUser?.userPrincipalName || ''),
    [currentUser]
  );
  const [reportingHierarchy, setReportingHierarchy] = useState(() => ({ status: 'idle', people: [], isPartial: false }));
  const reportingHierarchyRequestRef = useRef(0);
  const loadTeamHierarchy = useCallback((force = false) => {
    const requestId = reportingHierarchyRequestRef.current + 1;
    reportingHierarchyRequestRef.current = requestId;
    if (!currentUserEmail) {
      setReportingHierarchy({ status: 'ready', people: [], isPartial: false });
      return;
    }
    setReportingHierarchy((prev) => ({ ...prev, status: 'loading' }));
    loadReportingHierarchy(currentUserEmail, { force })
      .then((result) => {
        if (reportingHierarchyRequestRef.current === requestId) {
          setReportingHierarchy({ status: 'ready', people: result.people, isPartial: result.isPartial });
        }
      })
      .catch((error) => {
        console.warn('Organigramme indisponible :', error);
        if (reportingHierarchyRequestRef.current === requestId) {
          setReportingHierarchy((prev) => ({ ...prev, status: 'error' }));
        }
      });
  }, [currentUserEmail]);
  useEffect(() => {
    loadTeamHierarchy(false);
    return () => {
      reportingHierarchyRequestRef.current += 1;
    };
  }, [loadTeamHierarchy]);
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
  const isCurrentUserAdmin = useMemo(
    () => !!currentUserEmail && normalizedAdminRightsEmails.includes(currentUserEmail),
    [currentUserEmail, normalizedAdminRightsEmails]
  );
  // Hors SharePoint (poste local, `file://`, recette), il n'existe aucune session SPO pour
  // désigner qui que ce soit : le cadenas reste donc visible pour tout le monde et c'est le
  // mot de passe partagé qui fait foi. En mode SharePoint le bouton reste réservé aux
  // personnes déjà désignées (admin, contact d'équipe, membre de comité).
  const isSharedPasswordEntryAvailable = !isSharePointMode();

  // Contacts d'équipe conformité / membres de comité de validation : accès restreint au
  // back-office (cf. allowedTabIds dans BackOffice.jsx) sans passer par le mot de passe partagé.
  const hasScopedBackOfficeAccess = useMemo(() => {
    if (!currentUserEmail) {
      return false;
    }
    const isTeamContact = (Array.isArray(teams) ? teams : []).some((team) => (
      Array.isArray(team?.contacts) && team.contacts.some((contact) => normalizeEmail(contact) === currentUserEmail)
    ));
    if (isTeamContact) {
      return true;
    }
    return normalizeValidationCommitteeConfig(validationCommitteeConfig).committees.some((committee) => (
      Array.isArray(committee?.emails) && committee.emails.some((email) => normalizeEmail(email) === currentUserEmail)
    ));
  }, [currentUserEmail, teams, validationCommitteeConfig]);

  // Droits pleins sur le back-office, au sens où BackOffice.jsx les entend (pas de vue restreinte,
  // `allowedTabIds` nul) : un administrateur désigné, ou — hors SharePoint seulement — une
  // personne entrée par le mot de passe partagé sans être contact d'équipe ni membre de comité.
  // Le calendrier des comités s'aligne dessus : sinon le back-office affichait l'onglet du comité
  // sans permettre de planifier une séance ni de désigner un président.
  const hasFullBackOfficeRights = isCurrentUserAdmin
    || (isSharedPasswordEntryAvailable && isBackOfficeUnlocked && !hasScopedBackOfficeAccess);

  // Profil personnel (périmètre d'activité + langue préférée), chargé une fois depuis
  // SharePoint (ou le mock en dev). `userProfileLoadFailed` évite de bloquer toute l'app
  // derrière l'onboarding si le profil est simplement injoignable (coupure réseau).
  const [userProfile, setUserProfile] = useState(null);
  const [isUserProfileLoaded, setIsUserProfileLoaded] = useState(false);
  const [userProfileLoadFailed, setUserProfileLoadFailed] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  // Information non bloquante (guide indisponible…) : un bandeau qu'on ferme, à la place de
  // `window.alert`, qui figeait la page et affichait le nom du site SharePoint.
  const [appNotice, setAppNotice] = useState('');
  const [profileDraftScope, setProfileDraftScope] = useState([]);
  const [profileDraftTeamPreferences, setProfileDraftTeamPreferences] = useState({});
  const [profileDraftAbsence, setProfileDraftAbsence] = useState({ from: '', to: '', backupEmail: '' });
  const activityScope = userProfile?.activityScope;

  // Profils de tout le monde, et non du seul utilisateur connecté : les copies volontaires
  // d'annonce de prise en charge et les absences/suppléances se lisent dans le profil des
  // *autres* membres de l'équipe (voir teamMemberProfile.js).
  const [userProfilesByEmail, setUserProfilesByEmail] = useState(() => new Map());

  useEffect(() => {
    if (isProfileModalOpen) {
      setProfileDraftScope(userProfile?.activityScope || []);
      setProfileDraftTeamPreferences(normalizeTeamPreferences(userProfile?.teamPreferences));
      const absence = normalizeAbsence(userProfile?.absence);
      setProfileDraftAbsence({
        from: absence?.from || '',
        to: absence?.to || '',
        backupEmail: absence?.backupEmail || ''
      });
    }
  }, [isProfileModalOpen, userProfile]);

  // Injecte le périmètre d'activité de la personne connectée dans les réponses avant toute
  // évaluation de condition, sans jamais le persister dans les réponses réelles d'un projet.
  // Le moteur de conditions convertit les montants avec la table de devises courante : elle lui
  // est confiée avant toute évaluation, et les deux fonctions ci-dessous changent d'identité
  // quand elle bouge pour que les analyses en aval se recalculent.
  const currencyContextKey = useMemo(() => {
    setCurrencyTable(currencies);
    setCurrencyQuestionDefaults(questions);
    return {};
  }, [currencies, questions]);
  const shouldShowQuestion = useCallback(
    (question, answersForEvaluation) =>
      shouldShowQuestionBase(question, withActivityScope(answersForEvaluation, activityScope)),
    [activityScope, currencyContextKey]
  );
  const analyzeAnswers = useCallback(
    (answersForEvaluation, rulesArg, riskLevelRulesArg, riskWeightsArg) =>
      analyzeAnswersBase(
        withActivityScope(answersForEvaluation, activityScope),
        rulesArg,
        riskLevelRulesArg,
        riskWeightsArg
      ),
    [activityScope, currencyContextKey]
  );

  const backOfficePromptResolverRef = useRef(null);
  const [adminView, setAdminView] = useState('home');
  const showcaseShareInputRef = useRef(null);
  const [showcaseDisplayMode, setShowcaseDisplayMode] = useState('full');
  const [showcaseDisplayModeLock, setShowcaseDisplayModeLock] = useState(null);
  const [showcaseShareMode, setShowcaseShareMode] = useState('full');
  const [showcaseShareCommentsEnabled, setShowcaseShareCommentsEnabled] = useState(false);
  const [showcaseShareAnnotationVisibility, setShowcaseShareAnnotationVisibility] = useState('all');
  const [isShowcaseSharedView, setIsShowcaseSharedView] = useState(
    () => (typeof window === 'undefined' ? false : isSharedShowcaseSearch(window.location.search))
  );
  const [showcaseCommentsEnabled, setShowcaseCommentsEnabled] = useState(false);
  const [showcaseAnnotationVisibilityMode, setShowcaseAnnotationVisibilityMode] = useState('all');
  const previousScreenRef = useRef(null);
  const pendingShowcaseDisplayModeRef = useRef(null);
  const [isAnnotationModeEnabled, setIsAnnotationModeEnabled] = useState(false);
  const [isAnnotationPaused, setIsAnnotationPaused] = useState(false);
  const [annotationNotes, setAnnotationNotes] = useState([]);
  const [annotationSources, setAnnotationSources] = useState({ session: ANNOTATION_COLORS[0] });
  const [showcaseAnnotationScope, setShowcaseAnnotationScope] = useState('display-full');
  const [autoFocusAnnotationId, setAutoFocusAnnotationId] = useState(null);
  const [isShowcaseEditing, setIsShowcaseEditing] = useState(false);
  const [isShowcaseShareOpen, setIsShowcaseShareOpen] = useState(false);
  const [showcaseShareFeedback, setShowcaseShareFeedback] = useState('');
  const [sharePointReinitState, setSharePointReinitState] = useState({
    inProgress: false,
    message: '',
    status: 'idle'
  });
  const [sharePointPublishSettingsState, setSharePointPublishSettingsState] = useState({
    inProgress: false,
    message: '',
    status: 'idle'
  });
  const [publishSettingsSelection, setPublishSettingsSelection] = useState(buildFullReferentialSelection);
  const [sharePointReinitSelection, setSharePointReinitSelection] = useState(() => ({
    ...buildFullReferentialSelection(),
    rules: true,
    teams: true,
    committees: true
  }));
  const annotationNotesRef = useRef(annotationNotes);
  const pendingShowcaseProjectIdRef = useRef(null);
  const pendingCommitteeAgendaRef = useRef(null);
  const committeeAgendaReturnRef = useRef(null);
  const [committeeAgendaSessionId, setCommitteeAgendaSessionId] = useState(null);
  const pendingProjectViewRef = useRef(null);
  const pendingNotificationFocusRef = useRef(null);
  // Réponse donnée d'un clic dans un mail (« je souhaite être invité », « mon projet est toujours
  // en cours ») : enregistrée à l'arrivée, sous l'identité de la personne connectée, sur le projet
  // que le lien ouvre.
  const pendingEmailActionRef = useRef(null);
  // Destinataires du mail principal d'une réponse de fil (au porteur ou à l'équipe), pour que le
  // mail « réponse à votre message » ne parte pas une seconde fois aux mêmes personnes.
  const lastThreadReplyMailRef = useRef({ key: '', emails: [] });
  const [pendingShowcaseNoteFocus, setPendingShowcaseNoteFocus] = useState(null);
  const pendingShowcaseSharedRef = useRef(false);
  const pendingShowcaseCommentsRef = useRef(false);
  const pendingShowcaseAnnotationVisibilityRef = useRef('all');
  const autosaveQueueRef = useRef(null);
  const autosaveTimeoutRef = useRef(null);
  const showcaseCommentNotificationTimeoutsRef = useRef(new Map());
  const editedAnnotationNoteIdsRef = useRef(new Set());
  const projectMembersQueueRef = useRef(null);
  const stickyNotesQueueRef = useRef(null);
  const complianceCommentsQueueRef = useRef(null);
  const filesIndexQueueRef = useRef(null);
  const userProfileQueueRef = useRef(null);
  const projectSearchConfigQueueRef = useRef(null);
  const rulesQueueRef = useRef(null);
  const sampleProjectsQueueRef = useRef(null);
  const committeeInvitationsQueueRef = useRef(null);
  const projectActivityQueueRef = useRef(null);
  const teamsQueueRef = useRef(null);
  const committeesQueueRef = useRef(null);
  const faqQueueRef = useRef(null);
  const inspirationsQueueRef = useRef(null);
  // Métadonnées SharePoint (spItemId/RowVersion/SortOrder) par id de règle/équipe — jamais
  // injectées dans l'objet applicatif consommé par le moteur de règles (rules.js).
  const ruleServerMetaRef = useRef(new Map());
  const sampleProjectServerMetaRef = useRef(new Map());
  const teamServerMetaRef = useRef(new Map());
  const committeeServerMetaRef = useRef(new Map());
  // Vrai quand CN_Committees est vide alors que settings.json porte encore des comités (ancien
  // format) : un administrateur les recopie alors dans la liste, une seule fois.
  const committeesNeedSeedRef = useRef(false);
  const faqServerMetaRef = useRef(new Map());
  const loadedProjectMembersRef = useRef(new Set());
  const loadedStickyNotesRef = useRef(new Set());

  // Un projet chargé depuis le serveur n’embarque pas ses membres (CN_Projects n’a pas de
  // colonne dédiée) : on les charge à part, une seule fois par projet, à son ouverture.
  const loadProjectMembersIfNeeded = useCallback((projectId) => {
    if (!projectId || loadedProjectMembersRef.current.has(projectId) || !isSharePointMode()) {
      return;
    }

    loadedProjectMembersRef.current.add(projectId);

    projectMembersProvider
      .listMembers(projectId)
      .then((members) => {
        if (!Array.isArray(members)) {
          return;
        }
        setProjects((prevProjects) => prevProjects.map((project) => (
          project.id === projectId
            ? { ...project, sharedWith: members.map((member) => member.email) }
            : project
        )));
      })
      .catch((error) => {
        loadedProjectMembersRef.current.delete(projectId);
        if (typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn('[Membres] Chargement SharePoint impossible :', error);
        }
      });
  }, []);

  useEffect(() => {
    if (activeProjectId) {
      loadProjectMembersIfNeeded(activeProjectId);
    }
  }, [activeProjectId, loadProjectMembersIfNeeded]);

  const loadInspirationProjectsIfNeeded = useCallback(() => {
    if (hasLoadedInspirationProjects) {
      return;
    }

    setInspirationProjects(getStoredInspirationProjects());
    setHasLoadedInspirationProjects(true);

    if (isSharePointMode() && typeof inspirationDataProvider.listInspirations === 'function') {
      inspirationDataProvider
        .listInspirations()
        .then((entries) => {
          if (Array.isArray(entries) && entries.length > 0) {
            setInspirationProjects(entries);
          }
        })
        .catch((error) => {
          if (typeof console !== 'undefined' && typeof console.warn === 'function') {
            console.warn('[Inspirations] Chargement SharePoint impossible :', error);
          }
        });
    }
  }, [hasLoadedInspirationProjects]);

  const handleHomeViewChange = useCallback((nextHomeView) => {
    if (nextHomeView === 'inspiration') {
      loadInspirationProjectsIfNeeded();
    }

    setHomeView(nextHomeView);
  }, [loadInspirationProjectsIfNeeded]);

  const buildProjectUrl = useCallback((projectId, view) => {
    if (typeof window === 'undefined' || !window.location) {
      return '';
    }
    try {
      const url = new URL(window.location.href);
      url.hash = '';
      url.search = '';
      if (projectId) {
        url.searchParams.set('projectId', projectId);
      }
      if (view) {
        url.searchParams.set('view', view);
      }
      return withWebViewEnv(url.toString());
    } catch {
      return '';
    }
  }, []);

  // Lien d'un mail qui relaie un message : le projet, l'écran où vit ce message (« Enjeux du
  // projet » pour un périmètre, la vitrine pour un post-it) et le message lui-même.
  const buildNotificationUrl = useCallback((projectId, view, focus, urlParams) => {
    const focusView = getNotificationFocusView(focus);
    const resolvedView = view || (focusView === 'synthesis' ? 'synthesis' : undefined);
    const baseUrl = buildProjectUrl(projectId, resolvedView);
    if (!baseUrl) {
      return '';
    }
    let url = appendNotificationFocus(baseUrl, focus);
    if (urlParams && typeof urlParams === 'object') {
      try {
        const parsed = new URL(url);
        Object.entries(urlParams).forEach(([key, value]) => {
          if (typeof value === 'string' && value) {
            parsed.searchParams.set(key, value);
          }
        });
        url = parsed.toString();
      } catch {
        // URL inchangée : le lien ouvre au moins le projet.
      }
    }
    return url;
  }, [buildProjectUrl]);

  const buildCommitteeSessionUrl = useCallback((sessionId) => {
    if (typeof window === 'undefined' || !window.location || !sessionId) {
      return '';
    }
    try {
      const url = new URL(window.location.href);
      url.hash = '';
      url.search = '';
      url.searchParams.set('committeeSession', sessionId);
      return withWebViewEnv(url.toString());
    } catch {
      return '';
    }
  }, []);

  // Point d’entrée unique de toutes les notifications. L’app n’envoie jamais d’e-mail :
  // elle dépose une demande dans CN_NotificationsQueue, traitée par un flux Power Automate.
  const notify = useCallback((descriptor = {}) => {
    const project = descriptor.project || {};
    const actorEmail = currentUserEmail;
    const includeActor = descriptor.includeActor === true;

    const to = normalizeRecipientList(descriptor.to || []).filter(
      (email) => includeActor || email !== actorEmail
    );
    const cc = normalizeRecipientList(descriptor.cc || []).filter(
      (email) => (includeActor || email !== actorEmail) && !to.includes(email)
    );

    if (to.length === 0 && cc.length === 0) {
      return [];
    }

    const occurredAt = new Date().toISOString();
    const appUrl = descriptor.appUrl || buildNotificationUrl(project.id, descriptor.view, descriptor.focus, descriptor.urlParams);
    const actions = (Array.isArray(descriptor.actions) ? descriptor.actions : []).map((action) => ({
      label: action?.label || '',
      tone: action?.tone || 'primary',
      url: action?.url || buildNotificationUrl(
        project.id,
        descriptor.view,
        descriptor.focus,
        { ...(descriptor.urlParams || {}), ...(action?.urlParams || {}) }
      )
    }));
    const templateInput = {
      type: descriptor.type,
      projectName: project.projectName,
      projectId: project.id,
      actorName: currentUserDisplayName,
      actorEmail,
      ownerEmail: project.ownerEmail,
      teamNames: descriptor.teamNames,
      excerpt: descriptor.excerpt,
      appUrl,
      occurredAt,
      actions
    };

    let notification;
    try {
      notification = buildNotification(templateInput);
    } catch (error) {
      console.error('[Notification] Gabarit introuvable :', error);
      return [];
    }

    // Les mails qui relaient un message écrit coup sur coup se regroupent dans la file : même
    // fil (ou même vitrine), mêmes destinataires, une ligne en attente qui reçoit les suivants.
    // Le lien du mail regroupé mène au premier message du lot.
    const focusKind = descriptor.focus?.kind || '';
    const group = MESSAGE_FIRST_NOTIFICATION_TYPES.has(descriptor.type) && project.id
      ? {
        key: buildNotificationGroupKey({
          type: descriptor.type,
          projectId: project.id,
          target: focusKind === FOCUS_KIND_NOTE ? 'showcase' : `${focusKind}:${descriptor.focus?.id || ''}`,
          to,
          cc
        }),
        message: {
          id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          actorName: currentUserDisplayName || '',
          actorEmail,
          text: typeof descriptor.excerpt === 'string' ? descriptor.excerpt : '',
          at: occurredAt,
          appUrl
        },
        render: (messages) => buildNotification({
          ...templateInput,
          appUrl: messages[0]?.appUrl || appUrl,
          messages
        })
      }
      : null;

    // Volontairement non bloquant : l’échec d’une notification ne doit jamais
    // annuler l’action métier de l’utilisateur.
    queueNotification({
      subject: notification.subject,
      body: notification.body,
      actionType: notification.actionType,
      to,
      cc,
      projectId: project.id || '',
      group
    }).catch((error) => {
      console.warn('[Notification] Mise en file impossible :', error);
    });
    return [...to, ...cc];
  }, [buildNotificationUrl, currentUserDisplayName, currentUserEmail]);

  const buildOwnerNotificationRecipients = useCallback((project) => {
    const owner = normalizeEmail(project?.ownerEmail);
    const sharedWith = Array.isArray(project?.sharedWith) ? project.sharedWith : [];
    const coOwners = normalizeRecipientList(sharedWith).filter((email) => email !== owner);

    return {
      to: owner ? [owner] : [],
      cc: coOwners
    };
  }, []);

  const notifyOwnerAndCoOwners = useCallback((project, type, options = {}) => {
    if (!project) {
      return [];
    }

    const recipients = buildOwnerNotificationRecipients(project);
    return notify({
      type,
      project,
      to: recipients.to,
      cc: recipients.cc,
      ...options
    });
  }, [buildOwnerNotificationRecipients, notify]);

  const committeesById = useMemo(
    () => normalizeValidationCommitteeConfig(validationCommitteeConfig).committees.reduce((acc, committee) => {
      acc[committee.id] = committee;
      return acc;
    }, {}),
    [validationCommitteeConfig]
  );

  // Qui est prévenu de quoi (docs/specs/calendrier-comites.md §11) : le président et le
  // co-président de ce que fait un chef de projet, le chef de projet de ce que fait le
  // président, tous les inscrits d'une séance qui bouge. Réordonner ou changer les invités ne
  // prévient personne : le chef de projet bloque de toute façon toute la séance.
  const handleCommitteeSessionEvent = useCallback(({ action, before, after, result, committee }) => {
    const findProject = (projectId) => projectsRef.current.find((project) => project?.id === projectId) || null;
    const chairs = getCommitteeChairEmails(committee);
    const teamNames = committee?.name ? [committee.name] : [];
    const sessionText = describeCommitteeSessionForEmail(after || before);
    const passage = (after?.agenda || []).find((entry) => entry.id === action.passageId)
      || (before?.agenda || []).find((entry) => entry.id === action.passageId)
      || (action.type === 'book' ? (after?.agenda || [])[after.agenda.length - 1] : null);
    const project = passage ? findProject(passage.projectId) : null;
    const isOwnerSide = project
      ? [project.ownerEmail, ...(Array.isArray(project.sharedWith) ? project.sharedWith : [])]
        .map(normalizeEmail)
        .includes(currentUserEmail)
      : false;

    const toChairs = (excerpt, type = NOTIFICATION_TYPES.COMMITTEE_PASSAGE_CHANGED_CHAIRS) => {
      if (!project || chairs.length === 0) {
        return;
      }
      notify({ type, project, to: chairs, teamNames, excerpt, appUrl: buildCommitteeSessionUrl(after?.id || before?.id) });
    };
    const toOwner = (excerpt, targetProject = project, type = NOTIFICATION_TYPES.COMMITTEE_PASSAGE_CHANGED_OWNER) => {
      if (!targetProject) {
        return;
      }
      const recipients = buildOwnerNotificationRecipients(targetProject);
      notify({ type, project: targetProject, ...recipients, teamNames, excerpt, view: 'synthesis' });
    };
    const toAllRegistered = (excerpt) => {
      (after?.agenda || before?.agenda || []).forEach((entry) => {
        toOwner(excerpt, findProject(entry.projectId), NOTIFICATION_TYPES.COMMITTEE_SESSION_CHANGED);
      });
    };
    const extension = result?.extendedBy > 0
      ? ` The session now lasts ${after.durationMinutes} minutes (extended by ${result.extendedBy}).`
      : '';

    switch (action.type) {
      case 'book': {
        const text = action.isMove
          ? `Moved to another session. ${sessionText}`
          : `Registered for a committee session. ${sessionText}`;
        if (isOwnerSide) {
          toChairs(text);
        } else {
          toOwner(`${text} Keep the whole session slot free: the running order may change.`);
        }
        break;
      }
      case 'unbook':
        if (action.isMove) {
          break;
        }
        if (isOwnerSide) {
          toChairs(`Withdrawn from the session. ${sessionText}`);
        } else {
          toOwner(`Your presentation was cancelled. ${sessionText}${action.reason ? ` Reason: ${action.reason}` : ''}`);
        }
        break;
      case 'setMinutes':
        toOwner(`Time given to your presentation: ${passage?.minutes || action.minutes} minutes. ${sessionText}`);
        break;
      case 'requestTime':
        toChairs(`${passage?.timeRequest?.minutes || action.minutes} more minutes requested. ${sessionText}\n${action.note || ''}`, NOTIFICATION_TYPES.COMMITTEE_TIME_REQUESTED);
        break;
      case 'decideTimeRequest':
        toOwner(action.accept
          ? `Your request for more time was accepted: your presentation now lasts ${passage?.minutes} minutes. ${sessionText}`
          : `Your request for more time was refused. ${sessionText}`);
        break;
      case 'requestRepresentation':
        toOwner(`The committee asks you to present the project again once you have reviewed the points raised. Register for a new session from the project’s stakes page. ${sessionText}`);
        break;
      case 'update': {
        const moved = before?.startAt !== after?.startAt || before?.location !== after?.location;
        const resized = before?.durationMinutes !== after?.durationMinutes;
        if (after?.status !== 'draft' && (moved || resized)) {
          toAllRegistered(`The session was ${moved ? 'moved' : 'changed'}. ${sessionText}`);
        }
        break;
      }
      case 'cancel':
        if (before?.status === 'published') {
          toAllRegistered(`The session was cancelled. Register your project for another session. ${describeCommitteeSessionForEmail(before, { withJoinHint: false })}`);
        }
        break;
      default:
        break;
    }

    if (extension && action.type !== 'update') {
      toAllRegistered(`${extension.trim()} ${sessionText}`);
    }
  }, [buildCommitteeSessionUrl, buildOwnerNotificationRecipients, currentUserEmail, notify]);

  // Invitations Outlook des chefs de projet (étape 2) : après chaque changement de séance, on décrit
  // dans CN_CommitteeInvitations les invitations telles qu'elles doivent être ; le flux Power
  // Automate fait le reste. Rien n'est écrit hors mode SharePoint ni en simulation d'identité.
  // Les co-porteurs ne sont chargés qu'à l'ouverture d'un projet : on les relit ici pour chaque
  // projet de la séance, sinon l'invitation partirait au porteur seul. Lecture en échec : le projet
  // est écarté, donc ni invité ni annulé (jamais réécrit « porteur seul »).
  const loadInvitationProjects = useCallback(async (sessions) => {
    const projectsById = new Map(projectsRef.current
      .filter((project) => project?.id && !isProjectTrashed(project))
      .map((project) => [project.id, project]));
    if (!isSharePointMode()) {
      return projectsById;
    }
    const projectIds = new Set();
    sessions.filter(Boolean).forEach((session) => {
      (Array.isArray(session.agenda) ? session.agenda : []).forEach((passage) => {
        if (passage?.kind !== 'topic' && projectsById.has(passage?.projectId)) {
          projectIds.add(passage.projectId);
        }
      });
    });
    const membersByProjectId = new Map();
    await Promise.all(Array.from(projectIds).map(async (projectId) => {
      try {
        const members = await projectMembersProvider.listMembers(projectId);
        membersByProjectId.set(projectId, Array.isArray(members) ? members.map((member) => member.email) : null);
      } catch (error) {
        membersByProjectId.set(projectId, null);
        if (typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn('[Invitations] Membres du projet illisibles :', error);
        }
      }
    }));
    return applyProjectMembers(projectsById, membersByProjectId);
  }, []);

  const handleCommitteeSessionChanged = useCallback(async ({ before, after, committee }) => {
    const queue = committeeInvitationsQueueRef.current;
    if (!queue) {
      return;
    }
    const projectsById = await loadInvitationProjects([before, after]);
    selectInvitationsToSync(computeSessionInvitations({
      before,
      after,
      committee,
      projectsById,
      buildProjectUrl: (projectId) => buildProjectUrl(projectId, 'synthesis'),
      buildAgendaUrl: buildCommitteeSessionUrl,
      recordsById: committeeInvitationRecordsRef.current
    }), committeeInvitationRecordsRef.current).forEach((invitation) => queue.enqueue(invitation));
  }, [buildCommitteeSessionUrl, buildProjectUrl, loadInvitationProjects]);

  const {
    runAction: runCommitteeSessionAction,
    createSessions: createCommitteeSessions,
    deleteDraftSession: deleteCommitteeDraftSession,
    movePassage: moveCommitteePassage,
    sessionsRef: committeeSessionsRef
  } = useCommitteeSessionActions({
    sessions: committeeSessions,
    setSessions: setCommitteeSessions,
    committeesById,
    currentUserEmail,
    isAdmin: hasFullBackOfficeRights,
    onEvent: isSimulatedSession ? null : handleCommitteeSessionEvent,
    onSessionChanged: isSimulatedSession ? null : handleCommitteeSessionChanged
  });

  // Un projet mis à la corbeille ou dont le comité n'est plus déclenché libère ses passages à
  // venir ; le président et le co-président en sont prévenus comme d'une désinscription.
  const releaseProjectCommitteePassages = useCallback(async (projectId, committeeId = '') => {
    const targets = removeUpcomingProjectPassages(committeeSessionsRef.current, projectId, { committeeId });
    for (const { session, passageIds } of targets) {
      for (const passageId of passageIds) {
        await runCommitteeSessionAction(session.id, { type: 'unbook', passageId });
      }
    }
  }, [committeeSessionsRef, runCommitteeSessionAction]);

  const notifyThreadLastAuthor = useCallback((payload = {}) => {
    const targetEmail = normalizeEmail(payload.targetEmail);
    if (!targetEmail || targetEmail === currentUserEmail) {
      return;
    }
    if (Array.isArray(payload.alreadyNotified) && payload.alreadyNotified.includes(targetEmail)) {
      return;
    }

    notify({
      type: payload.type,
      project: payload.project,
      to: [targetEmail],
      excerpt: payload.excerpt,
      focus: payload.focus,
      urlParams: payload.urlParams
    });
  }, [currentUserEmail, notify]);



  const isAnnotationUiInteraction = useCallback((event) => {
    const path = typeof event?.composedPath === 'function' ? event.composedPath() : [];
    if (Array.isArray(path) && path.length > 0) {
      return path.some(node => node instanceof Element && node.dataset?.annotationUi === 'true');
    }

    const target = event?.target;
    const element = target instanceof Element ? target : target?.parentElement;
    if (element?.closest) {
      return Boolean(element.closest('[data-annotation-ui="true"]'));
    }

    return false;
  }, []);

  useEffect(() => () => {
    showcaseCommentNotificationTimeoutsRef.current.forEach((timeoutId) => {
      clearTimeout(timeoutId);
    });
    showcaseCommentNotificationTimeoutsRef.current.clear();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const handleBeforeUnload = (event) => {
      if (!hasUnsavedChanges) {
        return undefined;
      }

      const message = t('app.beforeUnload.message');
      event.preventDefault();
      event.returnValue = message;
      return message;
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [hasUnsavedChanges, t]);

  // Signature par référentiel-fichier (questions.json, risk-level-rules.json,
  // risk-weighting.json, showcase-themes.json, settings.json — voir REFERENTIAL_FILES dans
  // referentialStore.js). `rules`/`teams` en sont délibérément absents : ils se synchronisent
  // déjà tout seuls, ligne par ligne, via rulesQueueRef/teamsQueueRef.
  const referentialSignatures = useMemo(() => ({
    questions: JSON.stringify(questions),
    riskLevelRules: JSON.stringify(riskLevelRules),
    riskWeights: JSON.stringify(riskWeights),
    showcaseThemes: JSON.stringify(showcaseThemes),
    showcaseTemplates: JSON.stringify(showcaseTemplates),
    currencies: JSON.stringify(currencies),
    settings: JSON.stringify({
      adminEmails,
      technicalContactEmails,
      onboardingTourConfig,
      validationCommitteesEnabled: validationCommitteeConfig.enabled !== false,
      launchReminderDays,
      inspirationFormFields,
      projectFilters,
      inspirationFilters,
      teamVisibility,
      helpManuals,
      projectSearchDefaults,
      environmentBanner
    })
  }), [
    questions,
    riskLevelRules,
    riskWeights,
    showcaseThemes,
    showcaseTemplates,
    currencies,
    adminEmails,
    technicalContactEmails,
    onboardingTourConfig,
    validationCommitteeConfig.enabled,
    launchReminderDays,
    inspirationFormFields,
    projectFilters,
    inspirationFilters,
    teamVisibility,
    helpManuals,
    projectSearchDefaults,
    environmentBanner
  ]);

  useEffect(() => {
    if (isHydrated && publishedReferentialSignatures === null) {
      setPublishedReferentialSignatures(referentialSignatures);
    }
  }, [isHydrated, publishedReferentialSignatures, referentialSignatures]);

  // Un référentiel reste « non publié » tant que sa signature courante diverge de la dernière
  // signature effectivement envoyée à SharePoint — mise à jour clé par clé par
  // handlePublishSingleReferential, handlePublishReferentialSettings et
  // handleSharePointReinitialization, jamais en bloc, pour qu'un push partiel (un seul onglet,
  // ou une sélection restreinte) ne masque pas les autres référentiels toujours en attente.
  const unpublishedReferentials = useMemo(() => {
    if (!publishedReferentialSignatures) {
      return buildReferentialFlags(false);
    }
    const result = {};
    REFERENTIAL_SELECTION_KEYS.forEach((key) => {
      result[key] = referentialSignatures[key] !== publishedReferentialSignatures[key];
    });
    return result;
  }, [referentialSignatures, publishedReferentialSignatures]);

  const hasUnpublishedConfigChanges = useMemo(
    () => Object.values(unpublishedReferentials).some(Boolean),
    [unpublishedReferentials]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !isSharePointMode()) {
      return undefined;
    }

    const handleConfigBeforeUnload = (event) => {
      if (!hasUnpublishedConfigChanges) {
        return undefined;
      }

      const message = t('app.reinit.beforeUnloadMessage');
      event.preventDefault();
      event.returnValue = message;
      return message;
    };

    window.addEventListener('beforeunload', handleConfigBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleConfigBeforeUnload);
    };
  }, [hasUnpublishedConfigChanges, t]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const { search, hash } = window.location;
    const params = new URLSearchParams(search || '');
    // Lien partagé récent : tout est dans le jeton opaque. Un jeton retouché à la main ne se
    // décode pas et n'ouvre donc aucune vitrine, plutôt que de retomber sur le mode complet.
    const sharedLink = params.get(SHOWCASE_SHARE_PARAM) ? readShowcaseShareToken(search || '') : null;
    let projectId = sharedLink?.projectId || params.get('projectId') || params.get('showcase');
    const rawView = params.get('view');
    const rawShowcaseMode = params.get('showcaseMode');
    const resolvedShowcaseMode = sharedLink
      ? sharedLink.displayMode
      : resolveShowcaseDisplayMode(rawShowcaseMode);
    const rawShowcaseShared = params.get('showcaseShared');
    const rawShowcaseComments = params.get('showcaseComments');
    const rawShowcaseAnnotationVisibility = params.get('showcaseAnnotationVisibility');
    const isSharedView = sharedLink
      ? true
      : rawShowcaseShared === '1' || rawShowcaseShared === 'true';
    const hasCommentsEnabled = sharedLink
      ? sharedLink.commentsEnabled
      : rawShowcaseComments === '1' || rawShowcaseComments === 'true';
    const hasMineOnlyAnnotationVisibility = sharedLink
      ? sharedLink.annotationVisibility === 'mine'
      : rawShowcaseAnnotationVisibility === 'mine';

    if (!projectId && typeof hash === 'string' && hash.length > 1) {
      const normalizedHash = hash.slice(1);
      if (normalizedHash.startsWith('showcase=')) {
        projectId = normalizedHash.replace(/^showcase=/, '');
      } else if (normalizedHash.startsWith('showcase:')) {
        projectId = normalizedHash.replace(/^showcase:/, '');
      }
    }

    const committeeSessionParam = params.get('committeeSession');
    if (committeeSessionParam) {
      pendingCommitteeAgendaRef.current = committeeSessionParam;
    }

    if (projectId) {
      pendingShowcaseProjectIdRef.current = projectId;
      pendingProjectViewRef.current = rawView === 'synthesis' || rawView === 'questionnaire' ? rawView : null;
      // Un lien partagé de vitrine ne vise jamais un message : seule une notification le fait.
      pendingNotificationFocusRef.current = sharedLink ? null : readNotificationFocus(params);
      pendingEmailActionRef.current = sharedLink ? null : readEmailAction(params);
      if (pendingEmailActionRef.current) {
        try {
          const cleanedUrl = new URL(window.location.href);
          EMAIL_ACTION_PARAM_NAMES.forEach((name) => cleanedUrl.searchParams.delete(name));
          window.history.replaceState(window.history.state, '', cleanedUrl.toString());
        } catch {
          // URL laissée telle quelle : rejouer la même réponse ne change rien.
        }
      }
    }

    if (resolvedShowcaseMode) {
      pendingShowcaseDisplayModeRef.current = resolvedShowcaseMode;
    }

    if (isSharedView) {
      pendingShowcaseSharedRef.current = true;
    }

    if (hasCommentsEnabled) {
      pendingShowcaseCommentsRef.current = true;
    }

    if (hasMineOnlyAnnotationVisibility) {
      pendingShowcaseAnnotationVisibilityRef.current = 'mine';
    }
  }, []);

  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  // Les projets à la corbeille restent dans `projects` (ils y sont persistés comme les autres),
  // mais aucun écran ni aucune passe de relance ne doit les traiter comme vivants : l'accueil les
  // reçoit à part, pour la corbeille du porteur et « Abandonnés » côté experts.
  const liveProjects = useMemo(() => projects.filter((project) => !isProjectTrashed(project)), [projects]);
  const trashedProjects = useMemo(() => projects.filter((project) => isProjectTrashed(project)), [projects]);

  useEffect(() => {
    if (!showcaseProjectContext) {
      return;
    }

    loadShowcaseStyles().catch((error) => {
      console.error('Feuilles de style de la vitrine indisponibles :', error);
    });
  }, [showcaseProjectContext]);

  useEffect(() => {
    annotationNotesRef.current = annotationNotes;
  }, [annotationNotes]);

  useEffect(() => {
    isOnboardingActiveRef.current = isOnboardingActive;
  }, [isOnboardingActive]);

  useEffect(() => {
    if (isOnboardingActive) {
      return;
    }

    setProjects(prevProjects => {
      if (!Array.isArray(prevProjects) || prevProjects.length === 0) {
        return prevProjects;
      }

      const containsOnboardingProjects = prevProjects.some(isOnboardingProject);
      if (!containsOnboardingProjects) {
        return prevProjects;
      }

      const sanitizedProjects = prevProjects.filter(project => !isOnboardingProject(project));

      if (sanitizedProjects.length === 0) {
        return buildInitialProjectsState();
      }

      return cloneDeep(sanitizedProjects);
    });
  }, [isOnboardingActive, setProjects]);

  useEffect(() => {
    if (mode !== 'admin') {
      setAdminView('home');
    }
  }, [mode]);

const updateProjectFilters = useCallback((updater) => {
  setProjectFiltersState(prevConfig => {
    const currentConfig = normalizeProjectFilterConfig(prevConfig);
    const nextConfig = typeof updater === 'function' ? updater(currentConfig) : updater;
    return normalizeProjectFilterConfig(nextConfig);
  });
}, []);

  const updateInspirationFilters = useCallback((updater) => {
    setInspirationFilters(prevConfig => {
      const currentConfig = normalizeInspirationFiltersConfig(prevConfig);
      const nextConfig = typeof updater === 'function' ? updater(currentConfig) : updater;
      return normalizeInspirationFiltersConfig(nextConfig);
    });
  }, []);

  const updateInspirationFormFields = useCallback((updater) => {
    setInspirationFormFields(prevConfig => {
      const currentConfig = normalizeInspirationFormConfig(prevConfig);
      const nextConfig = typeof updater === 'function' ? updater(currentConfig) : updater;
      return normalizeInspirationFormConfig(nextConfig);
    });
  }, []);

  useEffect(() => {
    if (!Array.isArray(showcaseThemes) || showcaseThemes.length === 0) {
      return;
    }

    setQuestions((previousQuestions) => {
      const nextQuestions = Array.isArray(previousQuestions)
        ? previousQuestions.slice()
        : [];
      const themeQuestionIndex = nextQuestions.findIndex(question => question?.id === 'showcaseTheme');

      if (themeQuestionIndex === -1) {
        return previousQuestions;
      }

      const themeOptions = showcaseThemes
        .map(theme => (typeof theme?.label === 'string' && theme.label.trim().length > 0
          ? theme.label.trim()
          : typeof theme?.id === 'string'
            ? theme.id
            : ''))
        .filter(option => option.length > 0);

      const existingOptions = Array.isArray(nextQuestions[themeQuestionIndex]?.options)
        ? nextQuestions[themeQuestionIndex].options
        : [];

      const existingHasStructuredOptions = existingOptions.some((option) => {
        if (!option || typeof option !== 'object' || Array.isArray(option)) {
          return false;
        }

        const hasSubOptions = Array.isArray(option.subOptions) && option.subOptions.length > 0;
        const hasDefinedSubType = option.subType === 'choice' || option.subType === 'multi_choice';

        return hasSubOptions || hasDefinedSubType;
      });

      if (existingHasStructuredOptions) {
        return previousQuestions;
      }

      if (
        themeOptions.length === existingOptions.length &&
        themeOptions.every((option, index) => option === existingOptions[index])
      ) {
        return previousQuestions;
      }

      const existingThemeQuestion = nextQuestions[themeQuestionIndex] || {};

      nextQuestions[themeQuestionIndex] = {
        ...existingThemeQuestion,
        options: themeOptions
      };

      return nextQuestions;
    });
  }, [setQuestions, showcaseThemes]);

  useEffect(() => {
    try {
      const savedState = loadPersistedState();
      if (!savedState) {
        return;
      }

      const fallbackQuestions = Array.isArray(savedState.questions) ? savedState.questions : questions;
      const fallbackRules = Array.isArray(savedState.rules)
        ? normalizeRulesTeamReferences(savedState.rules)
        : rules;
      const fallbackRiskLevelRules = Array.isArray(savedState.riskLevelRules)
        ? savedState.riskLevelRules
        : riskLevelRules;
      const fallbackRiskWeights = savedState && typeof savedState.riskWeights === 'object'
        ? normalizeRiskWeighting(savedState.riskWeights)
        : riskWeights;
      const fallbackQuestionsLength = resolveFallbackQuestionsLength(savedState, fallbackQuestions.length);

      if (savedState.mode === 'admin') {
        setMode('user');
      } else if (savedState.mode) {
        setMode(savedState.mode);
      }
      if (savedState.screen) setScreen(savedState.screen);
      if (typeof savedState.currentQuestionIndex === 'number' && savedState.currentQuestionIndex >= 0) {
        setCurrentQuestionIndex(savedState.currentQuestionIndex);
      }
      if (savedState.answers && typeof savedState.answers === 'object') setAnswers(savedState.answers);
      if (typeof savedState.analysis !== 'undefined') setAnalysis(savedState.analysis);
      if (Array.isArray(savedState.projects)) {
        const normalized = normalizeProjectsCollection(savedState.projects, fallbackQuestionsLength);
        if (normalized && normalized.length > 0) {
          setProjects(normalized);
        } else {
          setProjects(isSharePointMode() ? [] : [createDemoProject({
            questions: fallbackQuestions,
            rules: fallbackRules,
            riskLevelRules: fallbackRiskLevelRules,
            riskWeights: fallbackRiskWeights
          })]);
        }
      } else if (Array.isArray(savedState.submittedProjects)) {
        const normalized = normalizeProjectsCollection(savedState.submittedProjects, fallbackQuestionsLength);
        if (normalized && normalized.length > 0) {
          setProjects(normalized);
        } else {
          setProjects(isSharePointMode() ? [] : [createDemoProject({
            questions: fallbackQuestions,
            rules: fallbackRules,
            riskLevelRules: fallbackRiskLevelRules,
            riskWeights: fallbackRiskWeights
          })]);
        }
      }
      if (typeof savedState.activeProjectId === 'string') setActiveProjectId(savedState.activeProjectId);
      if (typeof savedState.activeInspirationId === 'string') setActiveInspirationId(savedState.activeInspirationId);
      // « Mon équipe » ne se rouvre jamais tout seul : on revient sur l'accueil par ses propres
      // projets, et la vue équipe reste un choix explicite de la session en cours.
      if (typeof savedState.homeView === 'string') setHomeView(savedState.homeView === 'team' ? 'platform' : savedState.homeView);
      if (Array.isArray(savedState.questions)) {
        setQuestions(restoreShowcaseQuestions(savedState.questions));
      }
      if (Array.isArray(savedState.rules)) {
        setRules(normalizeRulesTeamReferences(savedState.rules));
      }
      if (Array.isArray(savedState.riskLevelRules)) setRiskLevelRules(savedState.riskLevelRules);
      if (savedState && typeof savedState.riskWeights === 'object') {
        setRiskWeights(normalizeRiskWeighting(savedState.riskWeights));
      }
      if (Array.isArray(savedState.teams)) setTeams(savedState.teams);
      if (Array.isArray(savedState.showcaseThemes)) setShowcaseThemes(savedState.showcaseThemes);
      if (Array.isArray(savedState.showcaseTemplates)) setShowcaseTemplates(savedState.showcaseTemplates);
      if (Array.isArray(savedState.currencies)) setCurrencies(normalizeCurrencyTable(savedState.currencies));
      if (savedState && typeof savedState.projectFilters === 'object') {
        setProjectFiltersState(normalizeProjectFilterConfig(stripRetiredProjectFilterFields(savedState.projectFilters)));
      }
      if (savedState && typeof savedState.inspirationFilters === 'object') {
        setInspirationFilters(normalizeInspirationFiltersConfig(savedState.inspirationFilters));
      }
      if (savedState && typeof savedState.inspirationFormFields === 'object') {
        setInspirationFormFields(normalizeInspirationFormConfig(savedState.inspirationFormFields));
      }
      if (savedState && savedState.onboardingTourConfig) {
        setOnboardingTourConfig(normalizeOnboardingConfig(savedState.onboardingTourConfig));
      }
    } catch (error) {
      if (typeof console !== 'undefined' && typeof console.warn === 'function') {
        console.warn('[Hydration] Échec du chargement de l’état local :', error);
      }
    } finally {
      setIsHydrated(true);
    }
  }, []);

  // Cache d’abord, serveur ensuite : l’hydratation locale ci-dessus a déjà peint l’écran,
  // on réconcilie ensuite avec SharePoint sans jamais bloquer le premier rendu.
  useEffect(() => {
    if (!isHydrated || !isSharePointMode()) {
      return undefined;
    }

    let cancelled = false;

    const applyReferentials = (slices) => {
      if (Array.isArray(slices.questions)) setQuestions(restoreShowcaseQuestions(slices.questions));
      if (Array.isArray(slices.riskLevelRules)) setRiskLevelRules(slices.riskLevelRules);
      if (slices.riskWeights && typeof slices.riskWeights === 'object') {
        setRiskWeights(normalizeRiskWeighting(slices.riskWeights));
      }
      if (Array.isArray(slices.showcaseThemes)) setShowcaseThemes(slices.showcaseThemes);
      if (Array.isArray(slices.showcaseTemplates)) setShowcaseTemplates(slices.showcaseTemplates);
      if (Array.isArray(slices.currencies)) setCurrencies(normalizeCurrencyTable(slices.currencies));
      if (Array.isArray(slices.adminEmails)) setAdminEmails(slices.adminEmails);
      if (Array.isArray(slices.technicalContactEmails)) setTechnicalContactEmails(slices.technicalContactEmails);
      if (slices.teamVisibility && typeof slices.teamVisibility === 'object') {
        setTeamVisibility(normalizeTeamVisibility(slices.teamVisibility));
      }
      if (slices.helpManuals && typeof slices.helpManuals === 'object') {
        setHelpManualsState(normalizeHelpManuals(slices.helpManuals));
      }
      // Clé absente = pas de bande (et non « on garde celle du cache »).
      setEnvironmentBanner(normalizeEnvironmentBanner(slices.environmentBanner));
      if (slices.projectSearchDefaults !== undefined) {
        setProjectSearchDefaults(normalizeProjectSearchConfig(slices.projectSearchDefaults));
      }
      if (Array.isArray(slices.complianceSampleProjects)) setComplianceSampleProjects(slices.complianceSampleProjects);
      if (slices.projectFilters && typeof slices.projectFilters === 'object') {
        setProjectFiltersState(normalizeProjectFilterConfig(stripRetiredProjectFilterFields(slices.projectFilters)));
      }
      if (slices.inspirationFilters && typeof slices.inspirationFilters === 'object') {
        setInspirationFilters(normalizeInspirationFiltersConfig(slices.inspirationFilters));
      }
      if (slices.inspirationFormFields) {
        setInspirationFormFields(normalizeInspirationFormConfig(slices.inspirationFormFields));
      }
      if (slices.onboardingTourConfig) {
        setOnboardingTourConfig(normalizeOnboardingConfig(slices.onboardingTourConfig));
      }
      // Ancien format : settings.json portait les comités eux-mêmes. Repli tant que CN_Committees
      // est vide (voir hydrateFromSharePoint) ; l'interrupteur, lui, a sa propre clé.
      if (slices.validationCommitteeConfig) {
        setValidationCommitteeConfig(normalizeValidationCommitteeConfig(slices.validationCommitteeConfig));
      }
      if (typeof slices.validationCommitteesEnabled === 'boolean') {
        setValidationCommitteeConfig((previous) => ({
          ...normalizeValidationCommitteeConfig(previous),
          enabled: slices.validationCommitteesEnabled
        }));
      }
      if (slices.launchReminderDays) {
        setLaunchReminderDays(normalizeLaunchReminderDays(slices.launchReminderDays));
      }
    };

    const hydrateFromSharePoint = async () => {
      try {
        let rulesFetchFailed = false;
        let teamsFetchFailed = false;

        const [
          serverProjects,
          referentials,
          complianceCommentsByProject,
          ruleEntries,
          teamEntries,
          sampleEntries,
          faqServerEntries,
          serverCommitteeSessions,
          serverCommitteeInvitations,
          committeeEntries,
          serverProjectActivity
        ] =
          await Promise.all([
            dataProvider.listProjects(),
            loadReferentials(),
            // Chargées à part et protégées par leur propre repli : un souci sur l'une de ces
            // listes (pas encore créée, droits insuffisants) ne doit pas empêcher les projets et
            // référentiels de se charger normalement.
            complianceCommentsProvider.listAllComments().catch(() => ({})),
            rulesProvider.listAllRules().catch(() => {
              rulesFetchFailed = true;
              return [];
            }),
            teamsProvider.listAllTeams().catch(() => {
              teamsFetchFailed = true;
              return [];
            }),
            sampleProjectsProvider.listAllSampleProjects().catch(() => []),
            // Échec de lecture = on garde la FAQ locale ; une liste vide est, elle, une FAQ vide.
            faqProvider.listAllFaqEntries().catch(() => null),
            // Échec de lecture (liste pas encore créée) = on garde les séances locales.
            committeeSessionsProvider ? committeeSessionsProvider.listAllSessions().catch(() => null) : null,
            committeeInvitationsProvider ? committeeInvitationsProvider.listAllInvitations().catch(() => null) : null,
            // `null` = échec de lecture (liste pas encore créée, droits) : on garde les comités
            // locaux ou de l'ancien settings.json plutôt que de les confondre avec une liste vide.
            committeesProvider.listAllCommittees().catch(() => null),
            projectActivityProvider ? projectActivityProvider.listAll().catch(() => null) : null
          ]);

        if (cancelled) {
          return;
        }

        applyReferentials(referentials.slices);

        // Liste vide = jamais publiée (pas encore d'admin cliqué sur « Publier la
        // configuration ») plutôt qu'un référentiel volontairement vidé : on garde alors les
        // règles/équipes locales (défauts ou cache) au lieu d'écraser avec un tableau vide.
        if (ruleEntries.length > 0) {
          ruleServerMetaRef.current = new Map(ruleEntries.map(({ rule, meta }) => [rule.id, meta]));
          setRules(normalizeRulesTeamReferences(ruleEntries.map(({ rule }) => rule)));
        }
        if (teamEntries.length > 0) {
          teamServerMetaRef.current = new Map(teamEntries.map(({ team, meta }) => [team.id, meta]));
          setTeams(teamEntries.map(({ team }) => team));
        }
        if (Array.isArray(committeeEntries)) {
          if (committeeEntries.length > 0) {
            committeeServerMetaRef.current = new Map(
              committeeEntries.map(({ committee, meta }) => [committee.id, meta])
            );
            setValidationCommitteeConfig((previous) => ({
              ...normalizeValidationCommitteeConfig(previous),
              committees: normalizeValidationCommitteeConfig({
                committees: committeeEntries.map(({ committee }) => committee)
              }).committees
            }));
          } else if (
            Array.isArray(referentials.slices.validationCommitteeConfig?.committees)
            && referentials.slices.validationCommitteeConfig.committees.length > 0
          ) {
            committeesNeedSeedRef.current = true;
          }
        }

        // Les projets types, eux, peuvent légitimement être vides (aucun expert n'en a encore
        // enregistré) : on reflète la liste telle quelle, y compris vide, contrairement aux
        // règles/équipes dont un tableau vide signifierait « référentiel jamais publié ».
        sampleProjectServerMetaRef.current = new Map(sampleEntries.map(({ sample, meta }) => [sample.id, meta]));
        setComplianceSampleProjects(sampleEntries.map(({ sample }) => sample));

        if (Array.isArray(serverCommitteeSessions)) {
          setCommitteeSessions(normalizeCommitteeSessions(serverCommitteeSessions));
        }
        if (Array.isArray(serverCommitteeInvitations)) {
          setCommitteeInvitationRecords(serverCommitteeInvitations.reduce((acc, record) => {
            acc[record.id] = record;
            return acc;
          }, {}));
          setAreCommitteeInvitationsLoaded(true);
        }

        if (Array.isArray(serverProjectActivity)) {
          setProjectActivityRecords(serverProjectActivity.reduce((acc, record) => {
            acc[record.projectId] = record;
            return acc;
          }, {}));
        }

        if (Array.isArray(faqServerEntries)) {
          faqServerMetaRef.current = new Map(faqServerEntries.map(({ entry, meta }) => [entry.id, meta]));
          setFaqEntries(faqServerEntries.map(({ entry }) => entry));
        }

        const fallbackQuestionsLength = Array.isArray(referentials.slices.questions)
          ? referentials.slices.questions.length
          : initialQuestions.length;
        const normalizedServerProjects = (
          normalizeProjectsCollection(serverProjects, fallbackQuestionsLength) || []
        ).map((project) => ({
          ...project,
          answers: {
            ...project.answers,
            [COMPLIANCE_COMMENTS_KEY]: mergeComplianceComments(
              project.answers?.[COMPLIANCE_COMMENTS_KEY],
              complianceCommentsByProject[project.id]
            )
          }
        }));

        // Un projet déjà confirmé par le serveur puis absent de la liste n'est retiré du cache
        // que si une lecture ciblée confirme qu'il n'existe plus. Toute erreur le conserve.
        const suspectProjects = listPossiblyDeletedProjects(
          normalizedServerProjects,
          projectsRef.current
        ).slice(0, MAX_DELETION_CHECKS);
        const confirmedDeletedIds = (await Promise.all(suspectProjects.map(async (project) => {
          try {
            return (await dataProvider.projectExists(project.id)) === false ? project.id : null;
          } catch {
            return null;
          }
        }))).filter(Boolean);

        if (cancelled) {
          return;
        }

        setProjects((previousProjects) =>
          mergeServerAndLocalProjects(normalizedServerProjects, previousProjects, confirmedDeletedIds)
        );

        const warnings = [];
        if (referentials.missing.length > 0) {
          warnings.push(
            t('app.banners.missingConfigWarning', { files: referentials.missing.join(', ') })
          );
        }
        if (referentials.errors.length > 0) {
          warnings.push(
            t('app.banners.unreadableFilesWarning', {
              files: referentials.errors.map((entry) => entry.file).join(', ')
            })
          );
        }
        if (rulesFetchFailed || teamsFetchFailed) {
          // Un échec réel de récupération (droits, réseau) ne doit jamais se confondre avec une
          // liste CN_Rules/CN_Teams légitimement vide : dans ce cas les règles/équipes affichées
          // (et donc l'audit de traductions) restent celles du cache local/des fichiers de
          // secours, pas celles de SharePoint — on le signale plutôt que de le masquer.
          const labels = [
            rulesFetchFailed ? t('app.banners.rulesTeamsSource.rules') : null,
            teamsFetchFailed ? t('app.banners.rulesTeamsSource.teams') : null
          ].filter(Boolean);
          warnings.push(t('app.banners.rulesTeamsFetchFailedWarning', { lists: labels.join(', ') }));
        }

        setSharePointSync({
          state: warnings.length > 0 ? 'partial' : 'synced',
          message: warnings.join(' · ')
        });
      } catch (error) {
        if (cancelled) {
          return;
        }
        const expired = error && error.name === 'SessionExpiredError';
        setSharePointSync({
          state: expired ? 'session-expired' : 'error',
          message: expired ? '' : (error && error.message) || t('app.banners.unknownError')
        });
      }
    };

    hydrateFromSharePoint();

    return () => {
      cancelled = true;
    };
  }, [isHydrated, t]);

  // Chargé une fois au démarrage (mock ou SharePoint réel) : indépendant de l'effet
  // ci-dessus, qui ne tourne qu'en mode SharePoint. `null` = pas encore de profil enregistré
  // pour cette personne, ce qui déclenche l'onboarding (voir `shouldShowOnboarding` plus bas).
  useEffect(() => {
    if (!isHydrated || !currentUserEmail) {
      return undefined;
    }

    let cancelled = false;

    userProfileProvider.getProfile(currentUserEmail)
      .then((profile) => {
        if (cancelled) return;
        setUserProfile(profile);
        setIsUserProfileLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        // Ne jamais bloquer toute l'app derrière l'onboarding à cause d'une coupure réseau.
        setUserProfileLoadFailed(true);
        setIsUserProfileLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [isHydrated, currentUserEmail]);

  // Best-effort : sans cette table, les copies volontaires et les suppléances ne s'appliquent
  // simplement pas (personne n'est notifié à tort, et aucun écran ne casse).
  useEffect(() => {
    if (!isHydrated) {
      return undefined;
    }

    let cancelled = false;

    Promise.resolve(userProfileProvider.listAllProfiles?.() || [])
      .then((profiles) => {
        if (cancelled || !Array.isArray(profiles)) return;
        setUserProfilesByEmail(new Map(
          profiles
            .filter((profile) => normalizeEmail(profile?.email))
            .map((profile) => [normalizeEmail(profile.email), profile])
        ));
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isHydrated, userProfile]);

  useEffect(() => {
    if (homeView === 'inspiration' || screen === 'inspiration-form' || screen === 'inspiration-detail') {
      loadInspirationProjectsIfNeeded();
    }
  }, [homeView, screen, loadInspirationProjectsIfNeeded]);

  const persistDefaults = useMemo(() => ({
    questions: JSON.stringify(restoreShowcaseQuestions(initialQuestions)),
    rules: JSON.stringify(initialRules),
    riskLevelRules: JSON.stringify(initialRiskLevelRules),
    riskWeights: JSON.stringify(normalizeRiskWeighting(initialRiskWeights)),
    teams: JSON.stringify(initialTeams),
    showcaseThemes: JSON.stringify(initialShowcaseThemes),
    showcaseTemplates: JSON.stringify(initialShowcaseTemplates),
    currencies: JSON.stringify(initialCurrencies)
  }), []);

  const buildPersistPayload = useCallback(() => {
    // Données utilisateur : toujours persistées.
    const payload = {
      projects,
      inspirationProjects,
      activeProjectId,
      activeInspirationId,
      homeView,
      projectFilters,
      inspirationFilters,
      inspirationFormFields,
      onboardingTourConfig,
      validationCommitteeConfig,
      launchReminderDays,
      adminEmails,
      technicalContactEmails,
      teamVisibility,
      helpManuals,
      projectSearchDefaults,
      environmentBanner,
      complianceSampleProjects,
      faqEntries,
      committeeSessions
    };

    // Référentiels volumineux : persistés seulement s’ils diffèrent du défaut
    // (l’hydratation retombe sur le défaut quand la clé est absente).
    const referentials = {
      questions,
      rules,
      riskLevelRules,
      riskWeights,
      teams,
      showcaseThemes,
      showcaseTemplates,
      currencies
    };
    Object.entries(referentials).forEach(([key, value]) => {
      if (JSON.stringify(value) !== persistDefaults[key]) {
        payload[key] = value;
      }
    });

    return payload;
  }, [
    projects,
    inspirationProjects,
    activeProjectId,
    activeInspirationId,
    homeView,
    questions,
    rules,
    riskLevelRules,
    riskWeights,
    teams,
    showcaseThemes,
    showcaseTemplates,
    currencies,
    projectFilters,
    inspirationFilters,
    inspirationFormFields,
    onboardingTourConfig,
    validationCommitteeConfig,
    launchReminderDays,
    adminEmails,
    technicalContactEmails,
    teamVisibility,
    helpManuals,
    projectSearchDefaults,
    environmentBanner,
    complianceSampleProjects,
    faqEntries,
    committeeSessions,
    persistDefaults
  ]);

  const isUnmountedRef = useRef(false);
  const persistNow = useCallback(() => {
    persistState(buildPersistPayload()).then((result) => {
      if (!isUnmountedRef.current) {
        setPersistenceError(!(result && result.ok));
      }
    });
  }, [buildPersistPayload]);

  // Flush synchrone : l’écriture IndexedDB de persistNow est asynchrone et peut mourir avec
  // l’onglet, flushPersistedState la double d’une copie localStorage tant qu’elle n’est pas
  // confirmée.
  const flushNow = useCallback(() => {
    flushPersistedState(buildPersistPayload());
  }, [buildPersistPayload]);

  // Le debounce ci-dessous attend 400ms pour éviter d’écrire à chaque frappe. L’effet
  // suivant garde toujours la dernière version de flushNow disponible pour un flush
  // immédiat si l’onglet se ferme avant que ce délai ne s’écoule.
  const persistNowRef = useRef(null);
  useEffect(() => {
    persistNowRef.current = isHydrated ? flushNow : null;
  }, [isHydrated, flushNow]);

  useEffect(() => {
    if (!isHydrated) {
      return undefined;
    }

    const timerId = setTimeout(persistNow, 400);

    return () => clearTimeout(timerId);
  }, [isHydrated, persistNow]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    // pagehide se déclenche de façon fiable à la fermeture/navigation (y compris sur
    // mobile) ; beforeunload en complément pour les navigateurs plus anciens. Sans ce
    // flush, une modification faite dans les 400ms précédant la fermeture serait perdue.
    const flushPendingChanges = () => {
      if (persistNowRef.current) {
        persistNowRef.current();
      }
    };

    window.addEventListener('pagehide', flushPendingChanges);
    window.addEventListener('beforeunload', flushPendingChanges);

    return () => {
      window.removeEventListener('pagehide', flushPendingChanges);
      window.removeEventListener('beforeunload', flushPendingChanges);
      // Démontage du web part : SharePoint change de page sans pagehide (navigation SPA).
      isUnmountedRef.current = true;
      flushPendingChanges();
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    let disposed = false;

    const preloadTourGuide = () => {
      ensureTourGuideAssets()
        .then((isReady) => {
          if (!disposed) {
            setTourGuideStatus(isReady ? 'ready' : 'error');
          }
        })
        .catch(() => {
          if (!disposed) {
            setTourGuideStatus('error');
          }
        });
    };

    if (window.TourGuideClient) {
      setTourGuideStatus('ready');
      return () => {
        disposed = true;
      };
    }

    setTourGuideStatus('loading');

    const schedulePreload =
      typeof window.requestIdleCallback === 'function'
        ? () => window.requestIdleCallback(preloadTourGuide, { timeout: 1500 })
        : () => window.setTimeout(preloadTourGuide, 200);

    const cancelPreload =
      typeof window.cancelIdleCallback === 'function'
        ? (id) => window.cancelIdleCallback(id)
        : (id) => window.clearTimeout(id);

    const preloadId = schedulePreload();

    return () => {
      disposed = true;
      cancelPreload(preloadId);
    };
  }, []);

  const noop = useCallback(() => {}, []);

  const computeDemoData = useCallback(() => {
    const answers = cloneDeep(demoProjectAnswersSnapshot) || {};
    const visibleQuestions = questions.filter(question => shouldShowQuestion(question, answers));
    const analysisResult = analyzeAnswers(answers, rules, riskLevelRules, riskWeights);
    const relevantTeamsList = Array.isArray(teams)
      ? teams.filter(team => (analysisResult?.teams || []).includes(team.id))
      : [];
    const timelineDetails = analysisResult?.timeline?.details || [];
    const projectName = typeof answers.projectName === 'string' && answers.projectName.trim().length > 0
      ? answers.projectName.trim()
      : t('app.demoProjectName');

    return {
      answers,
      analysis: analysisResult,
      questions: visibleQuestions.length > 0 ? visibleQuestions : questions,
      projectName,
      relevantTeams: relevantTeamsList,
      timelineDetails
    };
  }, [analyzeAnswers, questions, riskLevelRules, riskWeights, rules, shouldShowQuestion, t, teams]);

  const getDemoData = useCallback(() => {
    if (!onboardingDemoDataRef.current) {
      onboardingDemoDataRef.current = computeDemoData();
    }

    return onboardingDemoDataRef.current;
  }, [computeDemoData]);

  // Parcours « Revoir et valider un projet » : le temps de ses étapes, l'utilisateur est contact
  // d'une équipe que le projet d'exemple déclenche, dans les props de l'accueil et de la synthèse
  // seulement — le référentiel des équipes n'est jamais modifié.
  const isExpertTourActive = isOnboardingActive && isExpertTourStep(onboardingStepId);
  const expertTourTeamId = useMemo(
    () => (isExpertTourActive ? pickExpertTourTeamId(getDemoData().relevantTeams, currentUserEmail) : ''),
    [isExpertTourActive, getDemoData, currentUserEmail]
  );
  const screenTeams = useMemo(
    () => (isExpertTourActive ? buildExpertTourTeams(teams, expertTourTeamId, currentUserEmail) : teams),
    [isExpertTourActive, teams, expertTourTeamId, currentUserEmail]
  );

  const buildOnboardingAnnotationNotes = useCallback((projectContext) => {
    if (!projectContext) {
      return [];
    }

    const projectId = projectContext.projectId || 'unknown';
    const contextId = buildAnnotationContextKey({
      screen: 'showcase',
      projectId,
      scope: showcaseAnnotationScope
    });
    const sourceId = 'onboarding-demo';
    const color = registerAnnotationSource(sourceId, ANNOTATION_COLORS[3]);
    // Identifiant technique qui sert à retrouver ces notes ; il s'affichait tel quel en tête
    // des post-its d'exemple.
    const sourceLabel = t('onboarding.demoPostItAuthor');

    return [
      {
        id: createAnnotationId(),
        x: 0.22,
        y: 0.25,
        sectionId: 'hero',
        sectionX: 0.25,
        sectionY: 0.2,
        text: '💡 À montrer en mode Light pour aller droit au message.',
        status: 'open',
        replies: [],
        attachments: [],
        color,
        contextId,
        projectId,
        projectName: projectContext.projectName || '',
        sourceId,
        sourceLabel
      },
      {
        id: createAnnotationId(),
        x: 0.68,
        y: 0.42,
        sectionId: 'solution',
        sectionX: 0.65,
        sectionY: 0.4,
        text: 'Ajouter une capture ici pour illustrer la solution.',
        status: 'open',
        replies: [],
        attachments: [],
        color,
        contextId,
        projectId,
        projectName: projectContext.projectName || '',
        sourceId,
        sourceLabel
      },
      {
        id: createAnnotationId(),
        x: 0.3,
        y: 0.75,
        sectionId: 'timeline',
        sectionX: 0.35,
        sectionY: 0.2,
        text: t('app.demoTimelineAnnotation'),
        status: 'open',
        replies: [],
        attachments: [],
        color,
        contextId,
        projectId,
        projectName: projectContext.projectName || '',
        sourceId,
        sourceLabel
      }
    ];
  }, [registerAnnotationSource, showcaseAnnotationScope, t]);

  const buildOnboardingProjects = useCallback((demoData) => {
    const baseAnswers = cloneDeep(demoData?.answers || demoProjectAnswersSnapshot || {});
    const now = Date.now();

    const createEntry = (config) => {
      const offsetMs = typeof config.offsetMs === 'number' ? config.offsetMs : 0;
      const timestamp = config.timestamp || new Date(now - offsetMs).toISOString();
      const answersPatch = config.answers || {};
      const answers = cloneDeep({ ...baseAnswers, ...answersPatch });
      if (config.projectName) {
        answers.projectName = config.projectName;
      }

      const projectName = typeof answers.projectName === 'string' && answers.projectName.trim().length > 0
        ? answers.projectName.trim()
        : t('home.projectNameFallback');

      const analysisResult = analyzeAnswers(answers, rules, riskLevelRules, riskWeights);
      const visibleQuestions = questions.filter(question => shouldShowQuestion(question, answers));
      const {
        totalMandatoryQuestions: totalQuestions,
        answeredMandatoryQuestions: answeredQuestions
      } = computeMandatoryProgress(visibleQuestions, answers);
      const status = config.status || 'draft';

      return {
        id: config.id,
        projectName,
        answers,
        analysis: analysisResult,
        status,
        lastUpdated: config.lastUpdated || timestamp,
        generatedAt: config.generatedAt || timestamp,
        submittedAt: status === 'submitted' ? (config.submittedAt || timestamp) : undefined,
        totalQuestions,
        answeredQuestions: Math.min(answeredQuestions, totalQuestions || answeredQuestions),
        lastQuestionIndex:
          typeof config.lastQuestionIndex === 'number'
            ? config.lastQuestionIndex
            : (status === 'submitted' && totalQuestions > 0
              ? totalQuestions - 1
              : Math.max(totalQuestions - 2, 0)),
        isDemo: true
      };
    };

    return [
      createEntry({
        id: 'tour-draft-1',
        projectName: 'Atlas Connect',
        status: 'draft',
        offsetMs: 86400000,
        answers: {
          teamLead: 'Léa Martin',
          teamLeadTeam: 'Digital'
        }
      }),
      createEntry({
        id: 'tour-submitted',
        projectName: 'Pulse Live',
        status: 'submitted',
        offsetMs: 432000000,
        answers: {
          teamLead: 'Noah Carpentier',
          teamLeadTeam: 'Marketing'
        }
      }),
      createEntry({
        id: 'tour-draft-demo',
        projectName: demoData?.projectName || 'Impact 360',
        status: 'draft',
        offsetMs: 172800000,
        answers: {}
      })
    ];
  }, [analyzeAnswers, currentUserEmail, questions, riskLevelRules, riskWeights, rules, shouldShowQuestion, t]);

  const restoreOnboardingSnapshot = useCallback(() => {
    const snapshot = onboardingStateRef.current;
    onboardingStateRef.current = null;
    onboardingDemoDataRef.current = null;

    if (!snapshot) {
      setMode('user');
      setAdminView('home');
      setScreen('home');
      setAnswers({});
      setAnalysis(null);
      setProjects(buildInitialProjectsState());
      setProjectFiltersState(createDefaultProjectFiltersConfig());
      setCurrentQuestionIndex(0);
      setValidationError(null);
      setSaveFeedback(null);
      setActiveProjectId(null);
      setShowcaseProjectContext(null);
      setHasUnsavedChanges(false);
      setBackOfficeAuthError(null);
      setIsBackOfficeUnlocked(false);
      setAnnotationNotes([]);
      setAnnotationSources({ session: ANNOTATION_COLORS[0] });
      setIsAnnotationModeEnabled(false);
      setIsAnnotationPaused(false);
      setShowcaseAnnotationScope('display-full');
      return;
    }

    setMode(snapshot.mode || 'user');
    setAdminView(snapshot.adminView || 'home');
    setScreen(snapshot.screen || 'home');
    setAnswers(snapshot.answers || {});
    setAnalysis(typeof snapshot.analysis !== 'undefined' ? snapshot.analysis : null);
    const restoredProjects = sanitizeRestoredProjects(snapshot.projects);
    setProjects(
      restoredProjects.length > 0
        ? restoredProjects
        : buildInitialProjectsState()
    );
    setProjectFiltersState(
      snapshot.projectFilters
        ? normalizeProjectFilterConfig(stripRetiredProjectFilterFields(snapshot.projectFilters))
        : createDefaultProjectFiltersConfig()
    );
    setCurrentQuestionIndex(
      typeof snapshot.currentQuestionIndex === 'number' && snapshot.currentQuestionIndex >= 0
        ? snapshot.currentQuestionIndex
        : 0
    );
    setValidationError(snapshot.validationError || null);
    setSaveFeedback(snapshot.saveFeedback || null);
    setActiveProjectId(typeof snapshot.activeProjectId === 'string' ? snapshot.activeProjectId : null);
    setShowcaseProjectContext(snapshot.showcaseProjectContext || null);
    setHasUnsavedChanges(Boolean(snapshot.hasUnsavedChanges));
    setBackOfficeAuthError(snapshot.backOfficeAuthError || null);
    setIsBackOfficeUnlocked(Boolean(snapshot.isBackOfficeUnlocked));
    setAnnotationNotes(Array.isArray(snapshot.annotationNotes) ? snapshot.annotationNotes : []);
    setAnnotationSources(snapshot.annotationSources || { session: ANNOTATION_COLORS[0] });
    setIsAnnotationModeEnabled(Boolean(snapshot.isAnnotationModeEnabled));
    setIsAnnotationPaused(Boolean(snapshot.isAnnotationPaused));
    setShowcaseAnnotationScope(snapshot.showcaseAnnotationScope || 'display-full');
  }, [
    setActiveProjectId,
    setAdminView,
    setAnalysis,
    setAnswers,
    setBackOfficeAuthError,
    setCurrentQuestionIndex,
    setHasUnsavedChanges,
    setIsBackOfficeUnlocked,
    setMode,
    setProjectFiltersState,
    setProjects,
    setSaveFeedback,
    setScreen,
    setShowcaseProjectContext,
    setValidationError,
    setAnnotationNotes,
    setAnnotationSources,
    setIsAnnotationModeEnabled,
    setIsAnnotationPaused,
    setShowcaseAnnotationScope
  ]);

  const finishOnboarding = useCallback((options = {}) => {
    const { shouldLoadIndex = false } = options || {};
    const snapshotExists = Boolean(onboardingStateRef.current);
    const wasOnboardingActive = isOnboardingActiveRef.current;

    if (!wasOnboardingActive && !snapshotExists) {
      return;
    }

    isOnboardingActiveRef.current = false;
    setIsOnboardingActive(false);
    setOnboardingStepId(null);

    const tourInstance = tourInstanceRef.current;
    tourInstanceRef.current = null;

    if (tourInstance && typeof tourInstance.stop === 'function') {
      try {
        tourInstance.stop();
      } catch (error) {
        if (typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn('[Onboarding] Impossible de stopper le guide :', error);
        }
      }
    }

    if (snapshotExists) {
      restoreOnboardingSnapshot();
    }

    if (shouldLoadIndex && typeof window !== 'undefined') {
      const redirect = () => {
        try {
          if (window.location) {
            const homeUrl = withWebViewEnv(`${window.location.origin}${window.location.pathname}`);
            if (typeof window.location.assign === 'function') {
              window.location.assign(homeUrl);
            } else {
              window.location.href = homeUrl;
            }
          }
        } catch (error) {
          if (typeof console !== 'undefined' && typeof console.warn === 'function') {
            console.warn('[Onboarding] Impossible de charger la page d’accueil :', error);
          }
        }
      };

      if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => redirect());
      } else if (typeof window.setTimeout === 'function') {
        window.setTimeout(() => redirect(), 0);
      }
    }
  }, [restoreOnboardingSnapshot]);

  const handleOnboardingStepEnter = useCallback((stepId) => {
    if (!stepId) {
      return;
    }

    const demoData = getDemoData();

    const openDemoShowcase = () => {
      openProjectShowcase({
        projectId: null,
        projectName: demoData.projectName,
        answers: cloneDeep(demoData.answers),
        analysis: demoData.analysis,
        relevantTeams: demoData.relevantTeams,
        questions: demoData.questions,
        timelineDetails: demoData.timelineDetails,
        status: 'draft'
      });
      setHasUnsavedChanges(false);
    };

    const ensureShowcaseTopVisible = () => {
      if (typeof window === 'undefined') {
        return;
      }

      const scrollToTop = () => {
        try {
          if (typeof document !== 'undefined') {
            const topSection = document.querySelector('[data-tour-id="showcase-preview"]');
            if (topSection && typeof topSection.scrollIntoView === 'function') {
              topSection.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' });
              return;
            }
          }

          scrollAppTo({ top: 0, behavior: 'smooth' });
        } catch (error) {
          scrollAppTo({ top: 0 });
        }
      };

      if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => {
          if (typeof window.setTimeout === 'function') {
            window.setTimeout(scrollToTop, 0);
          } else {
            scrollToTop();
          }
        });
        return;
      }

      if (typeof window.setTimeout === 'function') {
        window.setTimeout(scrollToTop, 0);
        return;
      }

      scrollToTop();
    };

    const openExpertTourSynthesis = (stage) => {
      setShowcaseProjectContext(null);
      setActiveProjectId(EXPERT_TOUR_PROJECT_ID);
      setAnswers(buildExpertTourAnswers(cloneDeep(demoData.answers), {
        teamId: pickExpertTourTeamId(demoData.relevantTeams, currentUserEmail),
        userEmail: currentUserEmail,
        userName: currentUserDisplayName,
        stage,
        messages: {
          ownerName: t('onboarding.expertTourDemo.ownerName'),
          ownerReply: t('onboarding.expertTourDemo.ownerReply'),
          expertQuestion: t('onboarding.expertTourDemo.expertQuestion'),
          formName: t('onboarding.expertTourDemo.formName'),
          opinion: t('onboarding.expertTourDemo.opinion')
        }
      }));
      setAnalysis(demoData.analysis);
      setCurrentQuestionIndex(0);
      setValidationError(null);
      setScreen('synthesis');
      setSaveFeedback(null);
      setHasUnsavedChanges(false);
    };

    const shouldOpenShareModal = stepId === 'showcase-share-settings';

    if (!shouldOpenShareModal && isShowcaseShareOpen) {
      setIsShowcaseShareOpen(false);
      setShowcaseShareFeedback('');
    }

    switch (stepId) {
      case 'expert-intro':
      case 'expert-tabs':
      case 'expert-end':
      case 'welcome':
      case 'quick-intro':
      case 'create-project': {
        setScreen('home');
        setHomeView('platform');
        setShowcaseProjectContext(null);
        setActiveProjectId(null);
        setValidationError(null);
        setSaveFeedback(null);
        setHasUnsavedChanges(false);
        break;
      }
      case 'question-overview':
      case 'question-guidance':
      case 'question-summary':
      case 'question-answer-types':
      case 'quick-questionnaire': {
        setShowcaseProjectContext(null);
        setScreen('questionnaire');
        setActiveProjectId('onboarding-demo');
        setAnswers(cloneDeep(demoData.answers));
        setCurrentQuestionIndex(0);
        setAnalysis(null);
        setValidationError(null);
        setSaveFeedback(null);
        setHasUnsavedChanges(false);
        break;
      }
      case 'question-doubt': {
        setShowcaseProjectContext(null);
        setScreen('questionnaire');
        setActiveProjectId('onboarding-demo');
        const doubtAnswers = cloneDeep(demoData.answers);
        setAnswers(doubtAnswers);
        const visibleQuestions = questions.filter(q => shouldShowQuestion(q, doubtAnswers));
        const doubtIndex = visibleQuestions.findIndex(q => canQuestionHaveDoubt(q));
        setCurrentQuestionIndex(doubtIndex >= 0 ? doubtIndex : 0);
        setAnalysis(null);
        setValidationError(null);
        setSaveFeedback(null);
        setHasUnsavedChanges(false);
        break;
      }
      case 'questionnaire-finish': {
        setShowcaseProjectContext(null);
        setScreen('questionnaire');
        setActiveProjectId('onboarding-demo');
        setAnswers(cloneDeep(demoData.answers));
        setAnalysis(null);
        setValidationError(null);
        setSaveFeedback(null);
        setHasUnsavedChanges(false);
        const totalQuestionsCount = Array.isArray(demoData.questions) && demoData.questions.length > 0
          ? demoData.questions.length
          : questions.length;
        const finishButtonIndex = totalQuestionsCount > 1 ? totalQuestionsCount - 2 : 0;
        setCurrentQuestionIndex(finishButtonIndex);
        break;
      }
      case 'compliance-missing-info': {
        setShowcaseProjectContext(null);
        setAnswers(cloneDeep(demoData.answers));
        setAnalysis(null);
        setActiveProjectId('onboarding-demo');
        setCurrentQuestionIndex(0);
        setValidationError(null);
        setScreen('mandatory-summary');
        setSaveFeedback(null);
        setHasUnsavedChanges(false);
        break;
      }
      case 'compliance-report-top':
      case 'compliance-readiness':
      case 'compliance-teams':
      case 'compliance-risks':
      case 'compliance-submit':
      case 'compliance-save':
      case 'compliance-showcase-button':
      case 'compliance-delays':
      case 'compliance-cancel-submission':
      case 'compliance-exchanges':
      case 'compliance-committees':
      case 'project-share-member':
      case 'quick-analysis':
      case 'quick-experts': {
        setShowcaseProjectContext(null);
        setAnswers(cloneDeep(demoData.answers));
        setAnalysis(demoData.analysis);
        setCurrentQuestionIndex(0);
        setValidationError(null);
        setScreen('synthesis');
        setSaveFeedback(null);
        setHasUnsavedChanges(false);
        break;
      }
      case 'expert-perimeter':
      case 'expert-showcase-button':
      case 'expert-answers':
      case 'expert-claim': {
        openExpertTourSynthesis(EXPERT_TOUR_STAGE_OPEN);
        break;
      }
      // Une fois le projet pris en charge, le bloc de prise en charge offre « Transférer à… ».
      case 'expert-handover':
      case 'expert-followers':
      case 'expert-exchange':
      case 'expert-opinion':
      case 'expert-preliminary-request':
      case 'expert-final-request':
      case 'expert-staged-consultation': {
        openExpertTourSynthesis(EXPERT_TOUR_STAGE_CLAIMED);
        break;
      }
      // Un avis rendu puis rendu caduc par une mise à jour : c'est ce qu'affiche « à revoir ».
      case 'expert-project-evolves': {
        openExpertTourSynthesis(EXPERT_TOUR_STAGE_REVIEW);
        break;
      }
      case 'expert-showcase':
      case 'showcase-top':
      case 'quick-showcase': {
        openDemoShowcase();
        ensureShowcaseTopVisible();
        break;
      }
      case 'showcase-bottom':
      case 'showcase-edit-trigger':
      case 'showcase-edit-topbar':
      case 'showcase-edit':
      case 'showcase-custom-sections':
      case 'showcase-save-edits':
      case 'showcase-usage-mode-selection':
      case 'showcase-back-to-report':
      case 'expert-back-to-report':
      case 'quick-showcase-edit':
      case 'project-early-feedback': {
        openDemoShowcase();
        break;
      }
      case 'showcase-share-settings': {
        openDemoShowcase();
        setShowcaseShareMode(showcaseDisplayMode === 'light' ? 'light' : 'full');
        setShowcaseShareCommentsEnabled(true);
        setShowcaseShareAnnotationVisibility('all');
        setIsShowcaseShareOpen(true);
        setShowcaseShareFeedback('');
        setIsAnnotationModeEnabled(false);
        setIsAnnotationPaused(false);
        break;
      }
      case 'showcase-comment-button': {
        openDemoShowcase();
        setIsShowcaseShareOpen(false);
        setShowcaseShareFeedback('');
        setIsAnnotationModeEnabled(false);
        setIsAnnotationPaused(false);
        break;
      }
      case 'showcase-comments-postits':
      case 'quick-postits': {
        openDemoShowcase();
        setIsShowcaseShareOpen(false);
        setShowcaseShareFeedback('');
        setIsAnnotationModeEnabled(true);
        setIsAnnotationPaused(false);
        setAnnotationNotes(buildOnboardingAnnotationNotes({
          projectId: 'unknown',
          projectName: demoData.projectName
        }));
        break;
      }
      case 'project-inspiration':
      case 'home-goodbye':
      case 'quick-end':
      case 'create-end':
      case 'compliance-committee-passages':
      case 'validate-end':
      case 'showcase-end':
      case 'inspiration-end': {
        setShowcaseProjectContext(null);
        setScreen('home');
        setHomeView('platform');
        setActiveProjectId(null);
        setValidationError(null);
        setSaveFeedback(null);
        setHasUnsavedChanges(false);
        break;
      }
      // La séquence « Trouver l'inspiration » bascule l'accueil sur l'onglet Inspiration :
      // le bouton d'ajout et les inspirations elles-mêmes n'existent pas dans l'autre vue.
      case 'project-filters':
      case 'inspiration-toggle':
      case 'inspiration-add':
      case 'inspiration-content':
      case 'inspiration-visibility': {
        setShowcaseProjectContext(null);
        setScreen('home');
        setHomeView('inspiration');
        setActiveProjectId(null);
        setValidationError(null);
        setSaveFeedback(null);
        setHasUnsavedChanges(false);
        break;
      }
      default:
        break;
    }
  }, [
    getDemoData,
    openProjectShowcase,
    screen,
    questions,
    currentUserEmail,
    currentUserDisplayName,
    t,
    setActiveProjectId,
    setAnalysis,
    setAnswers,
    setAnnotationNotes,
    setIsAnnotationModeEnabled,
    setIsAnnotationPaused,
    setCurrentQuestionIndex,
    setHasUnsavedChanges,
    setHomeView,
    setIsShowcaseShareOpen,
    setSaveFeedback,
    setScreen,
    setShowcaseShareCommentsEnabled,
    setShowcaseShareFeedback,
    setShowcaseShareMode,
    setShowcaseProjectContext,
    setValidationError,
    buildOnboardingAnnotationNotes,
    showcaseDisplayMode,
    isShowcaseShareOpen,
    shouldShowQuestion
  ]);

  const handleStartOnboarding = useCallback(() => {
    if (isOnboardingActive) {
      return;
    }

    if (typeof window === 'undefined') {
      return;
    }

    if (typeof window.TourGuideClient !== 'function') {
      ensureTourGuideAssets()
        .then((isReady) => {
          setTourGuideStatus(isReady ? 'ready' : 'error');
          if (!isReady) {
            setAppNotice(t('app.nav.guideTemporarilyUnavailable'));
          }
        })
        .catch(() => {
          setTourGuideStatus('error');
          setAppNotice(t('app.nav.guideTemporarilyUnavailable'));
        });
      return;
    }

    onboardingStateRef.current = {
      mode,
      screen,
      adminView,
      answers: cloneDeep(answers),
      analysis: cloneDeep(analysis),
      projects: cloneDeep(projects),
      projectFilters: cloneDeep(projectFilters),
      currentQuestionIndex,
      validationError: cloneDeep(validationError),
      saveFeedback: cloneDeep(saveFeedback),
      activeProjectId,
      showcaseProjectContext: cloneDeep(showcaseProjectContext),
      hasUnsavedChanges,
      backOfficeAuthError,
      isBackOfficeUnlocked,
      annotationNotes: cloneDeep(annotationNotes),
      annotationSources: cloneDeep(annotationSources),
      isAnnotationModeEnabled,
      isAnnotationPaused,
      showcaseAnnotationScope
    };

    const demoData = getDemoData();
    onboardingDemoDataRef.current = demoData;
    const onboardingProjects = buildOnboardingProjects(demoData);

    isOnboardingActiveRef.current = true;
    setIsOnboardingActive(true);
    setOnboardingStepId(null);
    setMode('user');
    setAdminView('home');
    setScreen('home');
    setShowcaseProjectContext(null);
    setActiveProjectId(null);
    setAnswers({});
    setAnalysis(null);
    setValidationError(null);
    setSaveFeedback(null);
    setHasUnsavedChanges(false);
    setBackOfficeAuthError(null);
    setIsBackOfficeUnlocked(false);
    setAnnotationNotes([]);
    setAnnotationSources({ session: ANNOTATION_COLORS[0] });
    setIsAnnotationModeEnabled(false);
    setIsAnnotationPaused(false);
    setShowcaseAnnotationScope('display-full');
    setProjects(onboardingProjects);
    setProjectFiltersState(createDefaultProjectFiltersConfig());

    const {
      steps,
      labels,
      allowClose,
      showStepDots
    } = normalizedOnboardingConfig;

    if (!Array.isArray(steps) || steps.length === 0) {
      setAppNotice(t('app.onboardingTourEmpty'));
      return;
    }

    const resolvedLabels = {
      next: resolveLocalizedText(labels.next, language),
      prev: resolveLocalizedText(labels.prev, language),
      close: resolveLocalizedText(labels.close, language),
      finish: resolveLocalizedText(labels.finish, language)
    };
    const resolvedSteps = filterOnboardingStepsForAudience(steps, {
      isComplianceActor: hasScopedBackOfficeAccess
    }).map((step) => ({
      ...step,
      title: resolveLocalizedText(step.title, language),
      content: resolveLocalizedText(step.content, language),
      actions: (step.actions || []).map((action) => ({
        ...action,
        label: resolveLocalizedText(action.label, language)
      }))
    }));

    const tour = new window.TourGuideClient({
      steps: resolvedSteps,
      labels: resolvedLabels,
      allowClose,
      showStepDots,
      // Le même bouton d'aide que sur l'écran d'accueil : lancer la visite guidée, c'est déjà
      // chercher de l'aide, et la FAQ ne doit pas devenir inaccessible pendant le guide.
      helpLink: {
        href: '#faq',
        onClick: () => openStaticPage('faq'),
        label: t('onboarding.helpButton'),
        ariaLabel: t('onboarding.helpButtonAriaLabel')
      }
    });

    tour.on('stepChange', ({ step }) => {
      const stepId = step?.id || null;
      handleOnboardingStepEnter(stepId);
      setOnboardingStepId(stepId);
    });

    tour.on('close', () => {
      finishOnboarding({ shouldLoadIndex: true });
    });

    tour.on('finish', () => {
      finishOnboarding({ shouldLoadIndex: true });
    });

    tour.start();
    tourInstanceRef.current = tour;
  }, [
    isOnboardingActive,
    mode,
    screen,
    t,
    language,
    adminView,
    answers,
    analysis,
    projects,
    projectFilters,
    currentQuestionIndex,
    validationError,
    saveFeedback,
    activeProjectId,
    showcaseProjectContext,
    hasUnsavedChanges,
    backOfficeAuthError,
    isBackOfficeUnlocked,
    annotationNotes,
    annotationSources,
    isAnnotationModeEnabled,
    isAnnotationPaused,
    showcaseAnnotationScope,
    getDemoData,
    buildOnboardingProjects,
    normalizedOnboardingConfig,
    hasScopedBackOfficeAccess,
    handleOnboardingStepEnter,
    finishOnboarding,
    setMode,
    setAdminView,
    setScreen,
    setShowcaseProjectContext,
    setActiveProjectId,
    setAnswers,
    setAnalysis,
    setValidationError,
    setSaveFeedback,
    setHasUnsavedChanges,
    setBackOfficeAuthError,
    setIsBackOfficeUnlocked,
    setAnnotationNotes,
    setAnnotationSources,
    setIsAnnotationModeEnabled,
    setIsAnnotationPaused,
    setShowcaseAnnotationScope,
    setProjects,
    setProjectFiltersState
  ]);

  useEffect(() => () => {
    if (tourInstanceRef.current && typeof tourInstanceRef.current.stop === 'function') {
      try {
        tourInstanceRef.current.stop();
      } catch (error) {
        if (typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn('[Onboarding] Nettoyage du guide impossible :', error);
        }
      }
    }
    tourInstanceRef.current = null;
  }, []);

  useEffect(() => {
    autosaveQueueRef.current = createAutosaveQueue({
      processItem: async (item) => {
        if (item?.action === 'delete') {
          await dataProvider.deleteProject(item.project.id);
          return { updatedAt: null, updatedBy: '' };
        }

        const expectedRowVersion = item?.expectedRowVersion;
        return dataProvider.upsertProject(item.project, {
          expectedRowVersion,
          userEmail: currentUserEmail
        });
      },
      onStatusChange: (state, details = {}) => {
        setSyncStatus({
          state,
          updatedAt: details.updatedAt || null,
          updatedBy: details.updatedBy || ''
        });

        if (state === 'synced' && details.projectId && details.updatedAt) {
          setProjects((prevProjects) => prevProjects.map((project) => {
            if (project.id !== details.projectId) {
              return project;
            }
            return {
              ...project,
              rowVersion: project.rowVersion ? project.rowVersion + 1 : 1,
              lastUpdated: details.updatedAt
            };
          }));
        }
      }
    });

    return () => {
      if (autosaveTimeoutRef.current) {
        clearTimeout(autosaveTimeoutRef.current);
      }
    };
  }, [currentUserEmail]);

  useEffect(() => {
    projectMembersQueueRef.current = createRetryQueue({
      processItem: (payload) => {
        if (payload.action === 'removeAllForProject') {
          return projectMembersProvider.removeAllForProject(payload.projectId);
        }
        return payload.action === 'remove'
          ? projectMembersProvider.removeMember(payload.projectId, payload.email)
          : projectMembersProvider.addMember(payload.projectId, payload.email);
      },
      getItemKey: (payload) => (
        payload.action === 'removeAllForProject'
          ? `${payload.projectId}::__all__`
          : `${payload.projectId}::${payload.email}`
      )
    });

    stickyNotesQueueRef.current = createRetryQueue({
      processItem: (payload) => {
        if (payload.action === 'removeAllForProject') {
          return showcaseStickyNotesProvider.removeAllForProject(payload.projectId);
        }
        if (payload.action === 'removeNote') {
          return showcaseStickyNotesProvider.removeNote(payload.id);
        }
        return showcaseStickyNotesProvider.upsertNote(payload, { userEmail: currentUserEmail });
      },
      getItemKey: (payload) => (
        payload.action === 'removeAllForProject' ? `${payload.projectId}::__all__` : payload.id
      )
    });

    complianceCommentsQueueRef.current = createRetryQueue({
      processItem: (payload) => (
        payload.action === 'removeAllForProject'
          ? complianceCommentsProvider.removeAllForProject(payload.projectId)
          : complianceCommentsProvider.upsertComment(
            payload.projectId,
            payload.targetType,
            payload.targetId,
            payload.entry,
            { userEmail: payload.userEmail }
          )
      ),
      getItemKey: (payload) => (
        payload.action === 'removeAllForProject'
          ? `${payload.projectId}::__all__`
          : `${payload.projectId}::${payload.targetType}:${payload.targetId}`
      )
    });

    filesIndexQueueRef.current = createRetryQueue({
      processItem: (payload) => filesIndexProvider.removeAllForProject(payload.projectId),
      getItemKey: (payload) => `${payload.projectId}::__all__`
    });

    userProfileQueueRef.current = createRetryQueue({
      processItem: (payload) => userProfileProvider.saveProfile(payload.email, payload.patch),
      getItemKey: (payload) => payload.email
    });

    projectSearchConfigQueueRef.current = createRetryQueue({
      processItem: (payload) => projectSearchConfigStore.save(payload.email, payload.config),
      getItemKey: (payload) => payload.email
    });

    inspirationsQueueRef.current = createRetryQueue({
      processItem: (payload) => inspirationDataProvider.upsertInspiration(payload.inspiration, { userEmail: currentUserEmail }),
      getItemKey: (payload) => payload.inspiration.id
    });

    rulesQueueRef.current = createRetryQueue({
      processItem: async (payload) => {
        if (payload.action === 'remove') {
          await rulesProvider.removeRule(payload.ruleId);
          ruleServerMetaRef.current.delete(payload.ruleId);
          return;
        }
        const { rule, meta } = await rulesProvider.saveRule(payload.rule, {
          sortOrder: payload.sortOrder,
          userEmail: currentUserEmail
        });
        ruleServerMetaRef.current.set(rule.id, meta);
      },
      getItemKey: (payload) => (payload.action === 'remove' ? payload.ruleId : payload.rule.id)
    });

    committeeInvitationsQueueRef.current = committeeInvitationsProvider
      ? createRetryQueue({
        processItem: async (invitation) => {
          const { record } = await committeeInvitationsProvider.syncInvitation(invitation, { userEmail: currentUserEmail });
          if (record) {
            setCommitteeInvitationRecords((prev) => ({ ...prev, [invitation.id]: record }));
          }
        },
        getItemKey: (invitation) => invitation.id
      })
      : null;

    projectActivityQueueRef.current = projectActivityProvider
      ? createRetryQueue({
        processItem: async (row) => {
          const { record } = await projectActivityProvider.syncRow(row, { userEmail: currentUserEmail });
          if (record) {
            setProjectActivityRecords((prev) => ({ ...(prev || {}), [row.projectId]: record }));
          }
        },
        getItemKey: (row) => row.projectId
      })
      : null;

    sampleProjectsQueueRef.current = createRetryQueue({
      processItem: async (payload) => {
        if (payload.action === 'remove') {
          await sampleProjectsProvider.removeSampleProject(payload.sampleId);
          sampleProjectServerMetaRef.current.delete(payload.sampleId);
          return;
        }
        const { sample, meta } = await sampleProjectsProvider.saveSampleProject(payload.sample, {
          sortOrder: payload.sortOrder,
          userEmail: currentUserEmail
        });
        sampleProjectServerMetaRef.current.set(sample.id, meta);
      },
      getItemKey: (payload) => (payload.action === 'remove' ? payload.sampleId : payload.sample.id)
    });

    faqQueueRef.current = createRetryQueue({
      processItem: async (payload) => {
        if (payload.action === 'remove') {
          await faqProvider.removeFaqEntry(payload.faqId);
          faqServerMetaRef.current.delete(payload.faqId);
          return;
        }
        const { entry, meta } = await faqProvider.saveFaqEntry(payload.entry, {
          sortOrder: payload.sortOrder,
          userEmail: currentUserEmail
        });
        faqServerMetaRef.current.set(entry.id, meta);
      },
      getItemKey: (payload) => (payload.action === 'remove' ? payload.faqId : payload.entry.id)
    });

    teamsQueueRef.current = createRetryQueue({
      processItem: async (payload) => {
        if (payload.action === 'remove') {
          await teamsProvider.removeTeam(payload.teamId);
          teamServerMetaRef.current.delete(payload.teamId);
          return;
        }
        const { team, meta } = await teamsProvider.saveTeam(payload.team, {
          sortOrder: payload.sortOrder,
          userEmail: currentUserEmail
        });
        teamServerMetaRef.current.set(team.id, meta);
      },
      getItemKey: (payload) => (payload.action === 'remove' ? payload.teamId : payload.team.id)
    });

    committeesQueueRef.current = createRetryQueue({
      processItem: async (payload) => {
        if (payload.action === 'remove') {
          await committeesProvider.removeCommittee(payload.committeeId);
          committeeServerMetaRef.current.delete(payload.committeeId);
          return;
        }
        const { committee, meta } = await committeesProvider.saveCommittee(payload.committee, {
          sortOrder: payload.sortOrder,
          userEmail: currentUserEmail
        });
        committeeServerMetaRef.current.set(committee.id, meta);
      },
      getItemKey: (payload) => (payload.action === 'remove' ? payload.committeeId : payload.committee.id)
    });
  }, [currentUserEmail]);

  // Migration : CN_Committees vide alors que settings.json porte encore les comités. Un
  // administrateur les recopie dans la liste (upsert par CommitteeId, donc sans risque si deux
  // administrateurs le font en même temps), puis la liste fait foi.
  useEffect(() => {
    if (
      !committeesNeedSeedRef.current
      || !isSharePointMode()
      || !isCurrentUserAdmin
      || !(sharePointSync.state === 'synced' || sharePointSync.state === 'partial')
    ) {
      return;
    }
    committeesNeedSeedRef.current = false;
    normalizeValidationCommitteeConfig(validationCommitteeConfig).committees.forEach((committee, index) => {
      committeeServerMetaRef.current.set(committee.id, { sortOrder: (index + 1) * 1000 });
      committeesQueueRef.current?.enqueue({ action: 'save', committee, sortOrder: (index + 1) * 1000 });
    });
  }, [isCurrentUserAdmin, sharePointSync.state, validationCommitteeConfig]);

  // Mise à jour optimiste immédiate (l'écran d'onboarding/le profil réagit tout de suite),
  // écriture réelle passée par la file d'attente avec réessais (voir plus haut).
  const handleSaveUserProfile = useCallback((patch) => {
    if (!currentUserEmail) {
      return;
    }
    setUserProfile((prev) => ({
      activityScope: [],
      preferredLanguage: '',
      hasCompletedOnboarding: false,
      ...prev,
      ...patch
    }));
    userProfileQueueRef.current?.enqueue({ email: currentUserEmail, patch });
  }, [currentUserEmail]);

  const handleSaveProfileFromModal = useCallback(() => {
    const absence = normalizeAbsence(profileDraftAbsence);
    handleSaveUserProfile({
      activityScope: profileDraftScope,
      preferredLanguage: language,
      teamPreferences: normalizeTeamPreferences(profileDraftTeamPreferences),
      absence: absence
        ? { ...absence, updatedByEmail: currentUserEmail, updatedAt: new Date().toISOString() }
        : null
    });
    setIsProfileModalOpen(false);
  }, [
    currentUserEmail,
    handleSaveUserProfile,
    language,
    profileDraftAbsence,
    profileDraftScope,
    profileDraftTeamPreferences
  ]);

  const handleToggleProfileTeamCopy = useCallback((teamId, enabled) => {
    setProfileDraftTeamPreferences((previous) => setTeamPreference(previous, teamId, { claimCopy: enabled }));
  }, []);

  const handleToggleProfileCompleteValidationCopy = useCallback((teamId, enabled) => {
    setProfileDraftTeamPreferences((previous) => setTeamPreference(previous, teamId, { completeValidationCopy: enabled }));
  }, []);

  // Une absence imprévue n'est jamais déclarée par l'absent : un administrateur (ou un collègue
  // via le back-office) doit pouvoir la renseigner à sa place. La file de profils accepte déjà
  // une adresse arbitraire, et saveProfile fusionne avec la ligne existante — le périmètre
  // d'activité et la langue de la personne ne sont donc pas écrasés.
  const handleSaveMemberAbsence = useCallback((email, absence) => {
    const targetEmail = normalizeEmail(email);
    if (!targetEmail || isSimulatedSession) {
      return;
    }

    const normalized = normalizeAbsence(absence);
    const patch = {
      absence: normalized
        ? { ...normalized, updatedByEmail: currentUserEmail, updatedAt: new Date().toISOString() }
        : null
    };

    setUserProfilesByEmail((previous) => {
      const next = new Map(previous);
      next.set(targetEmail, { ...(previous.get(targetEmail) || { email: targetEmail }), ...patch });
      return next;
    });

    if (targetEmail === currentUserEmail) {
      setUserProfile((prev) => ({ ...(prev || {}), ...patch }));
    }

    userProfileQueueRef.current?.enqueue({ email: targetEmail, patch });
  }, [currentUserEmail, isSimulatedSession]);

  // Équipes expertes dont la personne connectée est contact : c'est le périmètre de ses réglages
  // de copie et le vivier de suppléants possibles pour son absence.
  const currentUserTeams = useMemo(
    () => teams.filter((team) => isTeamContact(team, currentUserEmail)),
    [currentUserEmail, teams]
  );

  const profileBackupCandidates = useMemo(() => {
    const candidates = new Map();
    currentUserTeams.forEach((team) => {
      normalizeTeamContacts(team).forEach((contact) => {
        const key = normalizeEmail(contact);
        if (key && key !== currentUserEmail && !candidates.has(key)) {
          candidates.set(key, contact);
        }
      });
    });
    return Array.from(candidates.values()).sort((a, b) => a.localeCompare(b));
  }, [currentUserEmail, currentUserTeams]);

  // Un seul écouteur global : au retour de connexion, on rejoue uniquement ce qui était en
  // attente dans chaque file (jamais un renvoi de l'état complet, pour ne jamais écraser un
  // changement fait par quelqu'un d'autre pendant la coupure).
  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const handleOnline = () => {
      setIsOnline(true);
      autosaveQueueRef.current?.flush();
      projectMembersQueueRef.current?.flush();
      stickyNotesQueueRef.current?.flush();
      complianceCommentsQueueRef.current?.flush();
      filesIndexQueueRef.current?.flush();
      userProfileQueueRef.current?.flush();
      projectSearchConfigQueueRef.current?.flush();
      rulesQueueRef.current?.flush();
      teamsQueueRef.current?.flush();
      committeesQueueRef.current?.flush();
      sampleProjectsQueueRef.current?.flush();
      committeeInvitationsQueueRef.current?.flush();
      projectActivityQueueRef.current?.flush();
      faqQueueRef.current?.flush();
      inspirationsQueueRef.current?.flush();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const tourContext = useMemo(
    () => (isOnboardingActive ? { isActive: true, activeStep: onboardingStepId } : null),
    [isOnboardingActive, onboardingStepId]
  );

  const activeQuestions = useMemo(
    () => questions.filter(q => shouldShowQuestion(q, answers)),
    [questions, answers, shouldShowQuestion]
  );

  // Trois listes : toutes les questions obligatoires (ce que le questionnaire signale), le socle
  // (ce qui bloque une demande d'avis préliminaire), et ce qui manque pour une demande de
  // validation, où un « je ne sais pas encore » ne passe plus.
  const unansweredMandatoryQuestions = useMemo(
    () => getMissingMandatoryQuestions(activeQuestions, answers),
    [activeQuestions, answers]
  );

  const unansweredPreliminaryQuestions = useMemo(
    () => getMissingForPreliminaryRequest(activeQuestions, answers),
    [activeQuestions, answers]
  );

  const unansweredFinalMandatoryQuestions = useMemo(
    () => getMissingMandatoryQuestions(activeQuestions, answers, { rejectUnknown: true }),
    [activeQuestions, answers]
  );

  // Les retours reçus sur la vitrine sont un signal de réflexion, pas de conformité : on ne
  // compte que les post-its écrits par quelqu'un d'autre que la personne qui regarde, et
  // seulement ceux encore ouverts.
  const showcaseFeedbackCounts = useMemo(() => {
    const viewerEmail = normalizeEmail(currentUserEmail || '');

    return annotationNotes.reduce((acc, note) => {
      const projectKey = typeof note?.projectId === 'string' ? note.projectId : '';
      if (!projectKey || note?.status === 'closed' || normalizeEmail(note?.sourceEmail || '') === viewerEmail) {
        return acc;
      }

      acc[projectKey] = (acc[projectKey] || 0) + 1;
      return acc;
    }, {});
  }, [annotationNotes, currentUserEmail]);

  const showcaseFeedbackCount = activeProjectId ? (showcaseFeedbackCounts[activeProjectId] || 0) : 0;

  // Périmètres concernés par un tour de confirmation : ceux qui se sont réellement prononcés.
  // L'entrée brute (et non l'entrée effective) exclut d'office les périmètres auto-validés, dont
  // personne ne viendra jamais confirmer l'avis.
  const buildRoundPerimeters = useCallback((project) => getProjectCompliancePerimeters(project, {
    teams,
    validationCommitteeConfig
  }).map((perimeter) => ({
    id: perimeter.id,
    type: perimeter.type,
    hasOpinion: Boolean(perimeter.entry?.status),
    isOpinionCurrent: isPerimeterOpinionCurrent(project, perimeter.entry),
    entry: perimeter.entry
  })), [teams, validationCommitteeConfig]);

  const getLaunchSettled = useCallback((project) => isLaunchSettled(
    computeProjectValidationStatus(project, { teams, validationCommitteeConfig }),
    buildRoundPerimeters(project)
  ), [buildRoundPerimeters, teams, validationCommitteeConfig]);

  // Une modification qui fait que le projet ne déclenche plus un comité où il est inscrit : le
  // passage n'est pas retiré en silence, le chef de projet confirme (ou corrige sa réponse).
  const orphanCommitteePassages = useMemo(() => {
    if (!activeProjectId || !analysis || committeeSessions.length === 0) {
      return [];
    }
    const triggeredCommitteeIds = new Set(
      getProjectCompliancePerimeters({ answers, analysis }, { teams, validationCommitteeConfig })
        .filter((perimeter) => perimeter.type === 'committee')
        .map((perimeter) => perimeter.id)
    );
    const now = new Date();
    return committeeSessions
      .filter((session) => session.status !== 'cancelled' && !isSessionPast(session, now)
        && !triggeredCommitteeIds.has(session.committeeId))
      .flatMap((session) => session.agenda
        .filter((passage) => passage.projectId === activeProjectId)
        .map((passage) => ({ session, passage, committee: committeesById[session.committeeId] || null })));
  }, [activeProjectId, analysis, answers, committeeSessions, committeesById, teams, validationCommitteeConfig]);

  const projectReadiness = useMemo(
    () => getProjectReadiness(activeQuestions, answers),
    [activeQuestions, answers]
  );

  const openQuestionDoubts = useMemo(
    () => getOpenQuestionDoubts(answers, activeQuestions),
    [answers, activeQuestions]
  );

  // L'écran intermédiaire ne retient que ce qui bloque la première porte (le socle) : une
  // question exigible plus tard au stade déclaré ne doit pas barrer l'accès à la vitrine.
  const pendingMandatoryQuestions = useMemo(
    () =>
      unansweredPreliminaryQuestions.map(question => ({
        question,
        position: activeQuestions.findIndex(item => item.id === question.id) + 1
      })),
    [unansweredPreliminaryQuestions, activeQuestions]
  );

  const hasIncompleteAnswers = useMemo(
    () => unansweredMandatoryQuestions.length > 0,
    [unansweredMandatoryQuestions]
  );

  const teamLeadTeamOptions = useMemo(() => {
    const leadTeamQuestion = questions.find(question => question?.id === 'teamLeadTeam');
    if (!leadTeamQuestion || !Array.isArray(leadTeamQuestion.options)) {
      return [];
    }

    const sanitized = leadTeamQuestion.options
      .map(option => (typeof option === 'string' ? option.trim() : ''))
      .filter(option => option.length > 0);

    return Array.from(new Set(sanitized));
  }, [questions]);

  useEffect(() => {
    if (!isHydrated) return;
    if (activeQuestions.length === 0) return;
    if (currentQuestionIndex >= activeQuestions.length) {
      setCurrentQuestionIndex(activeQuestions.length - 1);
    }
  }, [activeQuestions.length, currentQuestionIndex, isHydrated]);

  useEffect(() => {
    if (screen !== 'questionnaire' && screen !== 'synthesis') {
      setSaveFeedback(null);
    }
    if (screen !== 'home') {
      setSubmittedProjectNotice(null);
    }
  }, [screen]);

  // Chaque écran principal démarre en haut de page : sans ce reset, un écran atteint alors
  // qu'on avait défilé loin dans le précédent (ex. bas d'un long back-office) s'ouvrirait
  // au milieu de son propre contenu. La questionnaire, la vitrine et le formulaire
  // d'inspiration gèrent déjà leur propre défilement plus finement (par question, etc.) ;
  // ce filet ne fait alors que confirmer un état déjà en place.
  useEffect(() => {
    scrollAppTo({ top: 0, left: 0, behavior: 'auto' });
  }, [screen, mode, adminView]);

  const activeProject = useMemo(
    () => projects.find(project => project.id === activeProjectId) || null,
    [projects, activeProjectId]
  );
  // Ouvrir les enjeux d'un projet vaut lecture de ce qui y a été écrit : la pastille de la carte
  // du porteur s'éteint, et la visite suivante ne marque « nouveau » que ce qui arrive après.
  // Marqué à l'entrée et à la sortie, pour couvrir ce qui arrive pendant la lecture. La date de
  // la visite précédente est lue pendant le rendu, avant ce marquage : c'est elle qui dit ce qui
  // est nouveau pendant toute cette visite.
  const isSynthesisScreen = screen === 'synthesis';
  const synthesisLastVisitAt = useMemo(() => {
    if (!isSynthesisScreen || !activeProjectId || !currentUserEmail) {
      return '';
    }
    return getSynthesisSeenAt(ensureSynthesisSeenRecord(currentUserEmail), activeProjectId);
  }, [activeProjectId, currentUserEmail, isSynthesisScreen]);
  useEffect(() => {
    if (!isSynthesisScreen || !activeProjectId) {
      return undefined;
    }
    markSynthesisSeen(currentUserEmail, activeProjectId);
    return () => markSynthesisSeen(currentUserEmail, activeProjectId);
  }, [activeProjectId, currentUserEmail, isSynthesisScreen]);
  // Un projet ouvert depuis le cache local (lien d'e-mail, accueil) copie ses réponses dans `answers`
  // avant que SharePoint ait répondu ; la liste `projects` se met ensuite à jour mais cette copie
  // restait figée sur l'ancienne version. Tant que personne n'y a touché (même référence qu'à
  // l'ouverture), on la réaligne sur le projet à jour ; une copie déjà modifiée n'est jamais écrasée.
  useEffect(() => {
    const opened = openedProjectAnswersRef.current;
    if (!opened || !activeProject || answers !== opened || hasUnsavedChanges) {
      return;
    }

    const fresh = activeProject.answers;
    if (!fresh || fresh === opened) {
      return;
    }

    openedProjectAnswersRef.current = fresh;
    if (JSON.stringify(fresh) === JSON.stringify(opened)) {
      return;
    }

    const freshAnalysis = resolveProjectAnalysis(
      activeProject,
      (a) => analyzeAnswers(a, rules, riskLevelRules, riskWeights)
    );
    setAnswers(fresh);
    setAnalysis(freshAnalysis);
  }, [
    activeProject,
    analyzeAnswers,
    answers,
    hasUnsavedChanges,
    riskLevelRules,
    riskWeights,
    rules
  ]);

  // Même réalignement pour la vitrine, qui garde un instantané des réponses pris à l'ouverture :
  // un lien direct (`?sv=`, `?showcase=`) l'ouvre sans passer par la synthèse, donc sans copie de
  // travail ni `activeProjectId`. Seule une vitrine encore bâtie sur les réponses du projet
  // (même référence qu'à l'ouverture) est remplacée, et jamais pendant qu'on l'édite.
  useEffect(() => {
    const opened = showcaseOpenedAnswersRef.current;
    if (!opened || !showcaseProjectContext || showcaseProjectContext.answers !== opened || isShowcaseEditing) {
      return;
    }

    const project = projects.find((entry) => entry?.id === showcaseProjectContext.projectId);
    const fresh = project?.answers;
    if (!fresh || fresh === opened) {
      return;
    }

    showcaseOpenedAnswersRef.current = fresh;
    if (JSON.stringify(fresh) === JSON.stringify(opened)) {
      return;
    }

    const freshAnalysis = resolveProjectAnalysis(
      project,
      (a) => analyzeAnswers(a, rules, riskLevelRules, riskWeights)
    );
    const freshQuestions = questions.filter((question) => shouldShowQuestion(question, fresh));
    setShowcaseProjectContext((previous) => {
      if (!previous || previous.answers !== opened) {
        return previous;
      }

      return {
        ...previous,
        status: project.status || previous.status,
        answers: fresh,
        analysis: freshAnalysis,
        relevantTeams: teams.filter((team) => (freshAnalysis?.teams || []).includes(team.id)),
        questions: freshQuestions,
        timelineDetails: freshAnalysis?.timeline?.details || [],
        hasIncompleteAnswers: freshQuestions.length > 0
          ? getMissingMandatoryQuestions(freshQuestions, fresh).length > 0
          : Object.keys(fresh).length === 0
      };
    });
  }, [
    analyzeAnswers,
    isShowcaseEditing,
    projects,
    questions,
    riskLevelRules,
    riskWeights,
    rules,
    shouldShowQuestion,
    showcaseProjectContext,
    teams
  ]);

  const activeInspirationProject = useMemo(
    () => inspirationProjects.find(project => project.id === activeInspirationId) || null,
    [inspirationProjects, activeInspirationId]
  );
  const displayedInspirationProjects = useMemo(
    () => (isOnboardingActive && inspirationProjects.length === 0
      ? buildOnboardingDemoInspirations()
      : inspirationProjects),
    [isOnboardingActive, inspirationProjects]
  );

  // Ce qui a bougé depuis ce que les experts ont reçu. Calculé sur `answers` (le tampon d'édition
  // en cours) et non sur les réponses persistées, pour que le bandeau suive la frappe.
  const activeProjectSubmissionHistory = useMemo(
    () => getSubmissionHistory(activeProject?.answers),
    [activeProject]
  );

  const pendingProjectChanges = useMemo(() => {
    if (!activeProject || activeProject.status !== 'submitted' || !activeProjectSubmissionHistory.snapshot) {
      return [];
    }

    return diffAnswers(activeProjectSubmissionHistory.snapshot, answers, questions, language);
  }, [activeProject, activeProjectSubmissionHistory, answers, questions, language]);

  const activeProjectRoundStatus = useMemo(
    () => getFinalValidationRoundStatus(activeProject?.answers, buildRoundPerimeters(activeProject)),
    [activeProject, buildRoundPerimeters]
  );

  const launchSignalsByProject = useMemo(() => liveProjects.reduce((acc, project) => {
    if (!project?.id || project.status !== 'submitted' || isProjectOutOfCircuit(project)) {
      return acc;
    }

    acc[project.id] = getLaunchConfirmationSignal({
      answers: project.answers,
      roundStatus: getFinalValidationRoundStatus(project.answers, buildRoundPerimeters(project)),
      isSettled: getLaunchSettled(project),
      reminderDays: launchReminderDays
    });
    return acc;
  }, {}), [liveProjects, buildRoundPerimeters, getLaunchSettled, launchReminderDays]);


  const activeProjectName = useMemo(() => {
    if (typeof activeProject?.projectName === 'string' && activeProject.projectName.trim().length > 0) {
      return activeProject.projectName.trim();
    }

    return extractProjectName(answers, questions);
  }, [activeProject, answers, questions]);

  // Signature du contenu réellement synchronisable du projet actif (ou, à défaut, du premier
  // projet) — délibérément SANS rowVersion/lastUpdated. Ces deux champs sont réécrits par
  // `onStatusChange` ci-dessous à chaque synchronisation réussie (pour que le prochain envoi
  // porte la bonne version) : les inclure ici créerait une boucle sans fin (une synchronisation
  // change rowVersion -> le projet change -> l'effet se redéclenche -> nouvelle synchronisation
  // -> ...), qui se manifestait par un statut « Synchronisation… » clignotant en continu dans
  // le pied de page. Deux chaînes identiques étant égales par valeur, cette signature ne
  // change (et ne redéclenche l'effet) que si le contenu utile a vraiment changé.
  const projectSyncSignature = useMemo(() => {
    const projectToSync = activeProject || projects[0];
    if (!projectToSync || projectToSync.isDemo) {
      return '';
    }

    return JSON.stringify({
      id: projectToSync.id,
      projectName: projectToSync.projectName,
      answers: projectToSync.answers,
      analysis: projectToSync.analysis,
      status: projectToSync.status,
      totalQuestions: projectToSync.totalQuestions,
      answeredQuestions: projectToSync.answeredQuestions,
      lastQuestionIndex: projectToSync.lastQuestionIndex,
      ownerEmail: projectToSync.ownerEmail,
      sharedWith: projectToSync.sharedWith,
      submittedAt: projectToSync.submittedAt
    });
  }, [activeProject, projects]);

  useEffect(() => {
    if (!isHydrated || isOnboardingActive || !autosaveQueueRef.current || !projectSyncSignature) {
      return undefined;
    }

    if (autosaveTimeoutRef.current) {
      clearTimeout(autosaveTimeoutRef.current);
    }

    autosaveTimeoutRef.current = setTimeout(() => {
      const projectToSync = projectsRef.current.find(project => project.id === activeProjectId)
        || projectsRef.current[0];
      if (!projectToSync) {
        return;
      }

      const expectedRowVersion = typeof projectToSync.rowVersion === 'number'
        ? projectToSync.rowVersion
        : undefined;

      autosaveQueueRef.current.enqueue({
        project: projectToSync,
        expectedRowVersion
      });
    }, 700);

    return () => {
      if (autosaveTimeoutRef.current) {
        clearTimeout(autosaveTimeoutRef.current);
        autosaveTimeoutRef.current = null;
      }
    };
  }, [projectSyncSignature, activeProjectId, isHydrated, isOnboardingActive]);

  const activeShowcaseProjectId = showcaseProjectContext?.projectId || null;

  // Les post-its ne sont sauvegardés nulle part par défaut (ni SharePoint, ni localStorage) :
  // on les charge une fois par projet, à l’ouverture de sa vitrine.
  const loadStickyNotesIfNeeded = useCallback((projectId) => {
    if (!projectId || loadedStickyNotesRef.current.has(projectId) || !isSharePointMode()) {
      return;
    }

    loadedStickyNotesRef.current.add(projectId);

    showcaseStickyNotesProvider
      .listNotes(projectId)
      .then((notes) => {
        if (!Array.isArray(notes) || notes.length === 0) {
          return;
        }
        setAnnotationNotes((prevNotes) => [
          ...prevNotes.filter((note) => note?.projectId !== projectId),
          ...notes.map((note) => ({
            ...note,
            contextId: buildAnnotationContextKey({ screen: 'showcase', projectId, scope: note.scope })
          }))
        ]);
      })
      .catch((error) => {
        loadedStickyNotesRef.current.delete(projectId);
        if (typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn('[Post-its] Chargement SharePoint impossible :', error);
        }
      });
  }, []);

  useEffect(() => {
    if (activeShowcaseProjectId) {
      loadStickyNotesIfNeeded(activeShowcaseProjectId);
    }
  }, [activeShowcaseProjectId, loadStickyNotesIfNeeded]);

  const activeShowcaseProject = useMemo(
    () => projects.find(project => project?.id === activeShowcaseProjectId) || null,
    [activeShowcaseProjectId, projects]
  );
  const canManageProject = useCallback((project) => {
    if (!project) {
      return false;
    }

    if (isAdminMode || isAdminConsole) {
      return true;
    }

    if (!currentUserEmail) {
      return false;
    }

    const ownerEmail = normalizeEmail(project.ownerEmail || '');
    const sharedWith = Array.isArray(project.sharedWith) ? project.sharedWith : [];
    const isCoOwner = sharedWith.some(entry => normalizeEmail(entry) === currentUserEmail);

    return ownerEmail === currentUserEmail || isCoOwner;
  }, [currentUserEmail, isAdminConsole, isAdminMode]);
  const canSetProjectVisibility = useCallback((project) => {
    if (!project) {
      return false;
    }

    if (isAdminMode) {
      return true;
    }

    if (!currentUserEmail) {
      return false;
    }

    const ownerEmail = normalizeEmail(project.ownerEmail || '');
    if (ownerEmail === currentUserEmail) {
      return true;
    }

    return normalizeValidationCommitteeConfig(validationCommitteeConfig).committees.some((committee) => {
      const committeeEmails = Array.isArray(committee?.emails) ? committee.emails : [];
      return committeeEmails.some((email) => normalizeEmail(email) === currentUserEmail);
    });
  }, [currentUserEmail, isAdminMode, validationCommitteeConfig]);
  // Ouvrir une vitrine n'est pas la posséder : un manager (onglet « Mon équipe ») ou le lecteur
  // d'un projet rendu visible à tous la consultent, seuls le porteur et ses co-porteurs l'éditent.
  // Une vitrine sans projet enregistré est celle qu'on est en train de créer.
  const canEditShowcaseProject = useMemo(() => {
    const projectId = showcaseProjectContext?.projectId;
    if (!projectId) {
      return true;
    }
    const project = projects.find((entry) => entry?.id === projectId);
    return !project || canManageProject(project);
  }, [showcaseProjectContext?.projectId, projects, canManageProject]);
  const canCloseAnnotationNotes = useMemo(
    () => canManageProject(activeShowcaseProject),
    [activeShowcaseProject, canManageProject]
  );

  const activeAnnotationContextKey = useMemo(
    () => buildAnnotationContextKey({
      screen,
      projectId: activeShowcaseProjectId,
      scope: showcaseAnnotationScope
    }),
    [activeShowcaseProjectId, screen, showcaseAnnotationScope]
  );

  useEffect(() => {
    if (!isOnboardingActive || onboardingStepId !== 'showcase-comments-postits') {
      return;
    }

    if (screen !== 'showcase') {
      return;
    }

    const hasOnboardingNotes = annotationNotes.some(note => note?.sourceId === 'onboarding-demo');
    if (hasOnboardingNotes) {
      return;
    }

    const demoData = getDemoData();
    setIsAnnotationModeEnabled(true);
    setIsAnnotationPaused(false);
    setAnnotationNotes(buildOnboardingAnnotationNotes({
      projectId: showcaseProjectContext?.projectId || 'unknown',
      projectName: demoData.projectName
    }));
  }, [
    annotationNotes,
    buildOnboardingAnnotationNotes,
    getDemoData,
    isOnboardingActive,
    onboardingStepId,
    screen,
    setAnnotationNotes,
    setIsAnnotationModeEnabled,
    setIsAnnotationPaused,
    showcaseProjectContext
  ]);

  const registerAnnotationSource = useCallback((sourceId, preferredColor) => {
    if (!sourceId) {
      return ANNOTATION_COLORS[0];
    }

    let resolvedColor = ANNOTATION_COLORS[0];

    setAnnotationSources(prevSources => {
      if (prevSources[sourceId]) {
        resolvedColor = prevSources[sourceId];
        return prevSources;
      }

      const usedColors = new Set(Object.values(prevSources));

      if (preferredColor && !usedColors.has(preferredColor)) {
        resolvedColor = preferredColor;
      } else {
        const availableColor = ANNOTATION_COLORS.find(color => !usedColors.has(color));
        resolvedColor = availableColor || ANNOTATION_COLORS[0];
      }

      return { ...prevSources, [sourceId]: resolvedColor };
    });

    return resolvedColor;
  }, []);

  const resolveAnnotationTarget = useCallback((clientX, clientY, targetElement = null) => {
    if (typeof document === 'undefined') {
      return { sectionId: null, sectionX: null, sectionY: null };
    }

    const activeTarget = targetElement instanceof Element
      ? targetElement
      : document.elementFromPoint(clientX, clientY);

    const sectionElement = activeTarget?.closest('[data-showcase-section]');

    if (!sectionElement) {
      return { sectionId: null, sectionX: null, sectionY: null };
    }

    const rect = sectionElement.getBoundingClientRect();
    const sectionWidth = rect?.width || 1;
    const sectionHeight = rect?.height || 1;

    return {
      sectionId: sectionElement.getAttribute('data-showcase-section') || null,
      sectionX: clamp01((clientX - rect.left) / sectionWidth),
      sectionY: clamp01((clientY - rect.top) / sectionHeight)
    };
  }, []);

  const handleAddAnnotationNote = useCallback((clientX, clientY, targetElement = null) => {
    if (screen !== 'showcase' || !showcaseProjectContext || isAnnotationPaused) {
      return;
    }

    const width = typeof window !== 'undefined' ? window.innerWidth || 1 : 1;
    const height = typeof window !== 'undefined' ? window.innerHeight || 1 : 1;
    const x = clamp01(clientX / width);
    const y = clamp01(clientY / height);
    const sourceId = currentUserDisplayName || 'session';
    const color = registerAnnotationSource(sourceId);
    const { sectionId, sectionX, sectionY } = resolveAnnotationTarget(clientX, clientY, targetElement);

    const newNoteId = createAnnotationId();
    const newNote = {
      id: newNoteId,
      x,
      y,
      sectionId,
      sectionX: sectionX ?? x,
      sectionY: sectionY ?? y,
      text: '',
      status: 'open',
      replies: [],
      attachments: [],
      color,
      contextId: activeAnnotationContextKey,
      projectId: showcaseProjectContext.projectId || 'unknown',
      projectName: showcaseProjectContext.projectName || '',
      scope: showcaseAnnotationScope,
      sourceId,
      sourceEmail: currentUserEmail
    };

    setAnnotationNotes(prevNotes => [...prevNotes, newNote]);
    setAutoFocusAnnotationId(newNoteId);

    stickyNotesQueueRef.current?.enqueue(newNote);
  }, [
    activeAnnotationContextKey,
    currentUserDisplayName,
    currentUserEmail,
    isAnnotationPaused,
    registerAnnotationSource,
    resolveAnnotationTarget,
    screen,
    showcaseAnnotationScope,
    showcaseProjectContext
  ]);

  // Le post-it est sauvegardé pendant la frappe (court délai), mais le chef de projet n'est prévenu
  // qu'une fois, quand l'auteur a fini : en quittant le post-it, ou faute de quoi après un long
  // silence. Un mail par pause de frappe envoyait des textes à moitié écrits, et chaque retouche
  // ultérieure en renvoyait un. `notifiedAt` (porté par le post-it, donc synchronisé) l'empêche.
  const commitAnnotationNote = useCallback((noteId) => {
    const timeoutKey = `${showcaseProjectContext?.projectId || 'showcase'}:${noteId}`;
    const pendingNotification = showcaseCommentNotificationTimeoutsRef.current.get(timeoutKey);
    if (pendingNotification) {
      clearTimeout(pendingNotification);
      showcaseCommentNotificationTimeoutsRef.current.delete(timeoutKey);
    }

    // Entrer dans un post-it sans le modifier, puis en sortir, ne prévient personne.
    if (!editedAnnotationNoteIdsRef.current.has(noteId)) {
      return;
    }
    const note = (annotationNotesRef.current || []).find((entry) => entry?.id === noteId);
    const commentText = typeof note?.text === 'string' ? note.text.trim() : '';
    if (!note || !commentText || note.notifiedAt) {
      return;
    }
    editedAnnotationNoteIdsRef.current.delete(noteId);

    const notifiedNote = { ...note, notifiedAt: new Date().toISOString() };
    annotationNotesRef.current = (annotationNotesRef.current || []).map((entry) => (
      entry?.id === noteId ? notifiedNote : entry
    ));
    setAnnotationNotes((prevNotes) => prevNotes.map((entry) => (
      entry?.id === noteId ? { ...entry, notifiedAt: notifiedNote.notifiedAt } : entry
    )));
    stickyNotesQueueRef.current?.enqueue(notifiedNote);

    const project = projects.find((entry) => entry?.id === showcaseProjectContext?.projectId)
      || (showcaseProjectContext
        ? {
          id: showcaseProjectContext.projectId,
          projectName: showcaseProjectContext.projectName,
          ownerEmail: showcaseProjectContext.ownerEmail || '',
          sharedWith: Array.isArray(showcaseProjectContext.sharedWith) ? showcaseProjectContext.sharedWith : []
        }
        : null);

    notifyOwnerAndCoOwners(project, NOTIFICATION_TYPES.SHOWCASE_COMMENT, {
      excerpt: commentText,
      focus: { kind: FOCUS_KIND_NOTE, id: noteId },
      urlParams: buildNoteLinkParams(note)
    });
  }, [notifyOwnerAndCoOwners, projects, showcaseProjectContext]);

  const handleAnnotationTextChange = useCallback((noteId, text) => {
    editedAnnotationNoteIdsRef.current.add(noteId);
    setAnnotationNotes(prevNotes => prevNotes.map(note => (
      note?.id === noteId
        ? (note.status === 'closed' ? note : { ...note, text })
        : note
    )));

    const saveKey = `${showcaseProjectContext?.projectId || 'showcase'}:${noteId}:save`;
    const existingSave = showcaseCommentNotificationTimeoutsRef.current.get(saveKey);
    if (existingSave) {
      clearTimeout(existingSave);
    }
    showcaseCommentNotificationTimeoutsRef.current.set(saveKey, setTimeout(() => {
      showcaseCommentNotificationTimeoutsRef.current.delete(saveKey);
      const note = (annotationNotesRef.current || []).find((entry) => entry?.id === noteId);
      if (note) {
        stickyNotesQueueRef.current?.enqueue(note);
      }
    }, SHOWCASE_COMMENT_EDIT_DEBOUNCE_MS));

    const timeoutKey = `${showcaseProjectContext?.projectId || 'showcase'}:${noteId}`;
    const existingTimeout = showcaseCommentNotificationTimeoutsRef.current.get(timeoutKey);
    if (existingTimeout) {
      clearTimeout(existingTimeout);
    }
    showcaseCommentNotificationTimeoutsRef.current.set(timeoutKey, setTimeout(() => {
      showcaseCommentNotificationTimeoutsRef.current.delete(timeoutKey);
      commitAnnotationNoteRef.current?.(noteId);
    }, SHOWCASE_COMMENT_IDLE_NOTIFY_MS));
  }, [showcaseProjectContext]);

  const commitAnnotationNoteRef = useRef(commitAnnotationNote);
  useEffect(() => {
    commitAnnotationNoteRef.current = commitAnnotationNote;
  }, [commitAnnotationNote]);

  const handleCloseAnnotationNote = useCallback((noteId) => {
    const current = (annotationNotesRef.current || []).find((entry) => entry?.id === noteId);
    if (!current || current.status === 'closed') {
      return;
    }

    const closedNote = {
      ...current,
      status: 'closed',
      closedAt: new Date().toISOString(),
      closedBy: currentUserDisplayName || t('app.genericUserFallback')
    };

    setAnnotationNotes(prevNotes => prevNotes.map(note => (
      note?.id === noteId ? closedNote : note
    )));

    stickyNotesQueueRef.current?.enqueue(closedNote);
  }, [currentUserDisplayName, t]);

  const canDeleteAnnotationNote = useCallback((note) => {
    if (!note) {
      return false;
    }
    if (canCloseAnnotationNotes) {
      return true;
    }
    const authorEmail = typeof note.sourceEmail === 'string' ? note.sourceEmail.trim().toLowerCase() : '';
    const viewerEmail = typeof currentUserEmail === 'string' ? currentUserEmail.trim().toLowerCase() : '';
    return authorEmail.length > 0 && authorEmail === viewerEmail;
  }, [canCloseAnnotationNotes, currentUserEmail]);

  const handleDeleteAnnotationNote = useCallback((noteId) => {
    const current = (annotationNotesRef.current || []).find((entry) => entry?.id === noteId);
    if (!current || !canDeleteAnnotationNote(current)) {
      return;
    }

    setAnnotationNotes(prevNotes => prevNotes.filter(note => note?.id !== noteId));

    stickyNotesQueueRef.current?.enqueue({ action: 'removeNote', id: noteId, projectId: current.projectId });
  }, [canDeleteAnnotationNote]);

  const handleAddAnnotationReply = useCallback((noteId, replyText) => {
    if (!replyText) {
      return;
    }

    const trimmed = replyText.trim();
    if (!trimmed) {
      return;
    }

    const current = (annotationNotesRef.current || []).find((entry) => entry?.id === noteId);
    if (!current || current.status === 'closed') {
      return;
    }

    const reply = {
      id: createAnnotationId(),
      text: trimmed,
      author: currentUserDisplayName || t('app.genericUserFallback'),
      authorEmail: currentUserEmail,
      createdAt: new Date().toISOString(),
      attachments: []
    };

    const existingReplies = Array.isArray(current.replies) ? current.replies : [];
    const lastReplyAuthor = normalizeEmail(getShowcaseNoteReplyTarget(current));
    const updatedNote = { ...current, replies: [...existingReplies, reply] };

    setAnnotationNotes(prevNotes => prevNotes.map(note => (
      note?.id === noteId ? updatedNote : note
    )));

    stickyNotesQueueRef.current?.enqueue(updatedNote);

    notifyThreadLastAuthor({
      targetEmail: lastReplyAuthor,
      type: NOTIFICATION_TYPES.SHOWCASE_COMMENT_REPLY,
      project: {
        id: showcaseProjectContext?.projectId || activeProjectId,
        projectName: showcaseProjectContext?.projectName || activeProjectName,
        ownerEmail: showcaseProjectContext?.ownerEmail || ''
      },
      excerpt: typeof reply?.text === 'string' ? reply.text : '',
      focus: { kind: FOCUS_KIND_NOTE, id: noteId, message: reply?.id || '' },
      urlParams: buildNoteLinkParams(updatedNote)
    });
  }, [
    activeProjectId,
    activeProjectName,
    currentUserEmail,
    notifyThreadLastAuthor,
    showcaseProjectContext,
    t
  ]);

  // Un post-it visé par un lien de mail qui n'apparaît jamais (supprimé, ou pas encore chargé
  // depuis SharePoint au bout de ce délai) : la vitrine reste ouverte, sans plus chercher.
  useEffect(() => {
    if (!pendingShowcaseNoteFocus) {
      return undefined;
    }
    const timeoutId = setTimeout(() => setPendingShowcaseNoteFocus(null), 15000);
    return () => clearTimeout(timeoutId);
  }, [pendingShowcaseNoteFocus]);

  const handleToggleAnnotationMode = useCallback(() => {
    setIsAnnotationModeEnabled(prev => {
      const next = !prev;

      if (!next) {
        setIsAnnotationPaused(false);
      }

      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    if (!isAnnotationModeEnabled || isAnnotationPaused || screen !== 'showcase') {
      return undefined;
    }

    const handleDocumentDoubleClick = (event) => {
      const target = event?.target;

      if (isAnnotationUiInteraction(event)) {
        return;
      }

      window.getSelection?.()?.removeAllRanges();
      handleAddAnnotationNote(event.clientX, event.clientY, target);
    };

    window.addEventListener('dblclick', handleDocumentDoubleClick, true);

    return () => {
      window.removeEventListener('dblclick', handleDocumentDoubleClick, true);
    };
  }, [handleAddAnnotationNote, isAnnotationModeEnabled, isAnnotationPaused, isAnnotationUiInteraction, screen]);

  const isAdminMode = mode === 'admin';
  const isAdminBackOfficeView = isAdminMode && adminView === 'back-office';
  // Un lien de vitrine partagée doit rester consultable par quelqu'un sans profil enregistré
  // (destinataire externe) : ne jamais lui imposer l'onboarding avant de voir la vitrine.
  const isOpeningSharedShowcaseLink = Boolean(pendingShowcaseProjectIdRef.current) || screen === 'showcase';
  // Un lien de vitrine partagée ouvre la vitrine seule : la navigation de l'app n'a rien à
  // proposer au destinataire externe. Elle réapparaît dès qu'il referme la vitrine.
  const shouldHideMainNav = isShowcaseSharedView && (screen === 'showcase' || !isHydrated);
  // En simulation, valider l'onboarding serait de toute façon bloqué par le verrou d'écriture :
  // on ne piège pas le testeur derrière un écran qu'il ne peut pas franchir.
  const shouldShowOnboarding = isHydrated
    && isUserProfileLoaded
    && !userProfileLoadFailed
    && (!userProfile || !userProfile.hasCompletedOnboarding)
    && !isOpeningSharedShowcaseLink
    && !isSimulatedSession
    && !isAdminConsole;
  // Une soumission annulée redevient modifiable par son porteur, exactement comme un
  // brouillon — c'est le sens même de l'annulation, pas un simple retrait de la file
  // compliance.
  const isActiveProjectEditable = !activeProject
    || (canManageProject(activeProject) && isProjectOpenForEditing(activeProject))
    || isAdminMode
    || isAdminConsole;
  // Dans le parcours expert, la synthèse est lue comme par un expert : ni modifiable, ni le
  // panneau du porteur.
  const isSynthesisEditable = isActiveProjectEditable && !isExpertTourActive;

  const annotationOffsetClass = isAnnotationModeEnabled && screen === 'showcase'
    ? 'pt-20 lg:pt-24'
    : '';

  const handleAnswer = useCallback((questionId, answer) => {
    const previousValue = answers[questionId];
    let answerChanged = !areAnswersEqual(previousValue, answer);
    const nextAnswers = { ...answers, [questionId]: answer };

    const questionsToRemove = questions
      .filter(q => !shouldShowQuestion(q, nextAnswers))
      .map(q => q.id);

    let nextAnswersSnapshot = null;

    if (questionsToRemove.length === 0) {
      if (answerChanged) {
        nextAnswersSnapshot = nextAnswers;
      }
    } else {
      const sanitizedAnswers = { ...nextAnswers };
      let removedExistingAnswer = false;
      questionsToRemove.forEach(qId => {
        if (Object.prototype.hasOwnProperty.call(sanitizedAnswers, qId)) {
          if (Object.prototype.hasOwnProperty.call(answers, qId)) {
            removedExistingAnswer = true;
          }
          delete sanitizedAnswers[qId];
        }
      });

      if (!answerChanged) {
        if (removedExistingAnswer) {
          answerChanged = true;
        } else {
          const prevKeys = Object.keys(answers);
          const nextKeys = Object.keys(sanitizedAnswers);
          if (prevKeys.length !== nextKeys.length) {
            answerChanged = true;
          } else if (nextKeys.some(key => !areAnswersEqual(answers[key], sanitizedAnswers[key]))) {
            answerChanged = true;
          }
        }
      }

      if (answerChanged) {
        nextAnswersSnapshot = sanitizedAnswers;
      }
    }

    if (!answerChanged || !nextAnswersSnapshot) {
      setValidationError(prev => {
        if (!prev) return null;
        return prev.questionId === questionId ? null : prev;
      });
      return;
    }

    setAnswers(nextAnswersSnapshot);
    setHasUnsavedChanges(true);

    const updatedAnalysis = Object.keys(nextAnswersSnapshot).length > 0
      ? analyzeAnswers(nextAnswersSnapshot, rules, riskLevelRules, riskWeights)
      : null;

    setAnalysis(updatedAnalysis);

    const relevantQuestions = questions.filter(question => shouldShowQuestion(question, nextAnswersSnapshot));
    const {
      totalMandatoryQuestions: totalMandatoryQuestionsCount,
      answeredMandatoryQuestions: answeredQuestionsCount
    } = computeMandatoryProgress(relevantQuestions, nextAnswersSnapshot);
    const inferredName = extractProjectName(nextAnswersSnapshot, questions);
    const normalizedInferredName = typeof inferredName === 'string' ? inferredName.trim() : '';

    if (activeProjectId && isActiveProjectEditable) {
      setProjects(prevProjects => {
        const projectIndex = prevProjects.findIndex(project => project.id === activeProjectId);
        if (projectIndex === -1) {
          return prevProjects;
        }

        const project = prevProjects[projectIndex];
        if (!project) {
          return prevProjects;
        }

        const canUpdateProject = isProjectOpenForEditing(project) || isAdminMode || isAdminConsole;
        if (!canUpdateProject) {
          return prevProjects;
        }

        const totalQuestions = totalMandatoryQuestionsCount;
        const sanitizedName = normalizedInferredName.length > 0
          ? normalizedInferredName
          : project.projectName;
        const lastQuestionIndex = totalQuestions > 0
          ? Math.min(Math.max(project.lastQuestionIndex ?? totalQuestions - 1, 0), totalQuestions - 1)
          : project.lastQuestionIndex ?? 0;

        const updatedProject = {
          ...project,
          answers: nextAnswersSnapshot,
          analysis: updatedAnalysis,
          projectName: sanitizedName,
          totalQuestions,
          answeredQuestions: Math.min(answeredQuestionsCount, totalQuestions || answeredQuestionsCount),
          lastQuestionIndex,
          lastUpdated: new Date().toISOString()
        };

        const nextProjects = prevProjects.slice();
        nextProjects[projectIndex] = updatedProject;
        return nextProjects;
      });
    }

    setValidationError(prev => {
      if (!prev) return null;
      return prev.questionId === questionId ? null : prev;
    });
  }, [
    activeProjectId,
    analyzeAnswers,
    answers,
    extractProjectName,
    isActiveProjectEditable,
    isAdminMode,
    questions,
    riskLevelRules,
    riskWeights,
    rules,
    setHasUnsavedChanges,
    shouldShowQuestion
  ]);

  const handleUpdateAnswers = useCallback((updates) => {
    if (!isActiveProjectEditable) {
      return;
    }

    let sanitizedResult = null;

    setAnswers(prevAnswers => {
      const { nextAnswers, changed } = applyAnswerUpdates(prevAnswers, updates, questions, shouldShowQuestion);
      if (!changed) {
        return prevAnswers;
      }
      sanitizedResult = nextAnswers;
      return nextAnswers;
    });

    if (sanitizedResult) {
      const updatedAnalysis = analyzeAnswers(sanitizedResult, rules, riskLevelRules, riskWeights);
      setAnalysis(updatedAnalysis);
      setValidationError(null);
      setHasUnsavedChanges(true);

      if (activeProjectId) {
        setProjects(prevProjects => {
          const projectIndex = prevProjects.findIndex(project => project.id === activeProjectId);
          if (projectIndex === -1) {
            return prevProjects;
          }

          const project = prevProjects[projectIndex];
          if (!project) {
            return prevProjects;
          }

          const canUpdateProject = isProjectOpenForEditing(project) || isAdminMode || isAdminConsole;
          if (!canUpdateProject) {
            return prevProjects;
          }

          const relevantQuestions = questions.filter(question => shouldShowQuestion(question, sanitizedResult));
          const {
            totalMandatoryQuestions: totalQuestions,
            answeredMandatoryQuestions: answeredQuestionsCount
          } = computeMandatoryProgress(relevantQuestions, sanitizedResult);
          const inferredName = extractProjectName(sanitizedResult, questions);
          const sanitizedName = inferredName && inferredName.trim().length > 0
            ? inferredName.trim()
            : project.projectName;
          const lastQuestionIndex = totalQuestions > 0
            ? Math.min(Math.max(project.lastQuestionIndex ?? totalQuestions - 1, 0), totalQuestions - 1)
            : project.lastQuestionIndex ?? 0;

          const updatedProject = {
            ...project,
            answers: sanitizedResult,
            analysis: updatedAnalysis,
            projectName: sanitizedName,
            totalQuestions,
            answeredQuestions: Math.min(answeredQuestionsCount, totalQuestions || answeredQuestionsCount),
            lastQuestionIndex,
            lastUpdated: new Date().toISOString()
          };

          const nextProjects = prevProjects.slice();
          nextProjects[projectIndex] = updatedProject;
          return nextProjects;
        });
      }
    }
  }, [
    activeProjectId,
    analyzeAnswers,
    extractProjectName,
    isActiveProjectEditable,
    isAdminMode,
    setHasUnsavedChanges,
    questions,
    riskLevelRules,
    riskWeights,
    rules,
    shouldShowQuestion
  ]);

  // Destinataires « équipe » d'un projet, avec substitution des absents par leur suppléant.
  // La substitution ne change que les destinataires, jamais les accès (même invariant que le
  // routage par membre de teamMemberRules.js).
  const resolveTeamMailRecipients = useCallback((team, projectAnswers) => normalizeRecipientList(
    applyAbsenceSubstitution(resolveTeamRecipients(team, projectAnswers || {}), {
      team,
      profiles: userProfilesByEmail
    })
  ), [userProfilesByEmail]);

  // Événements de prise en charge. Trois régimes très différents, volontairement :
  //   - revendiquer : aucun e-mail, sauf aux membres qui ont coché la copie dans leur profil ;
  //   - reprendre / réattribuer : e-mail systématique et non désactivable au référent
  //     dépossédé, l'équipe en copie — une reprise silencieuse est ce qui casserait la
  //     confiance dans tout le dispositif ;
  //   - libérer : e-mail à l'équipe, puisque le projet redevient l'affaire de tous.
  const notifyPerimeterClaimEvent = useCallback((project, team, {
    action,
    previousClaim = null,
    nextClaim = null,
    reason = '',
    reasonNote = ''
  } = {}) => {
    if (!project || !team) {
      return;
    }

    const projectAnswers = project.answers && typeof project.answers === 'object' ? project.answers : {};
    const teamNames = [resolveLocalizedText(team.name, DEFAULT_LANGUAGE)].filter(Boolean);
    const reasonLabel = CLAIM_REASON_EMAIL_LABELS[reason] || '';
    const excerpt = [reasonLabel ? `Reason: ${reasonLabel}` : '', reasonNote || '']
      .filter(Boolean)
      .join('\n');

    if ((action === CLAIM_ACTION_TAKEOVER || action === CLAIM_ACTION_REASSIGN) && previousClaim?.assigneeEmail) {
      const to = normalizeRecipientList([previousClaim.assigneeEmail]);
      const cc = resolveTeamMailRecipients(team, projectAnswers).filter((email) => !to.includes(email));
      notify({
        type: NOTIFICATION_TYPES.PERIMETER_TAKEN_OVER,
        project,
        to,
        cc,
        teamNames,
        excerpt,
        view: 'synthesis'
      });
      return;
    }

    // Un transfert ne prévient que le destinataire : le cédant en est l'auteur et l'équipe n'a
    // pas à être sollicitée pour une passation décidée entre deux collègues.
    if (action === CLAIM_ACTION_TRANSFER) {
      const to = normalizeRecipientList(applyAbsenceSubstitution([nextClaim?.assigneeEmail || ''], {
        team,
        profiles: userProfilesByEmail
      }));
      if (to.length > 0) {
        notify({
          type: NOTIFICATION_TYPES.PERIMETER_TRANSFERRED,
          project,
          to,
          teamNames,
          excerpt: reasonNote || '',
          view: 'synthesis'
        });
      }
      return;
    }

    if (action === CLAIM_ACTION_RELEASE) {
      notify({
        type: NOTIFICATION_TYPES.PERIMETER_RELEASED,
        project,
        to: resolveTeamMailRecipients(team, projectAnswers),
        teamNames,
        excerpt,
        view: 'synthesis'
      });
      return;
    }

    // Les copies partent en `to` et non en `cc` : il n'y a pas de destinataire principal (le
    // nouveau référent est l'auteur de l'action, que `notify` retire de la liste), et une file
    // de notifications sans destinataire principal n'a pas de sens pour le flux Power Automate.
    // Le corps du message dit explicitement que rien n'est attendu du lecteur.
    const copies = normalizeRecipientList(resolveClaimCopyRecipients(team, projectAnswers, {
      assigneeEmail: nextClaim?.assigneeEmail || '',
      profiles: userProfilesByEmail
    }));

    if (copies.length === 0) {
      return;
    }

    notify({
      type: NOTIFICATION_TYPES.PERIMETER_CLAIMED,
      project,
      to: copies,
      teamNames,
      view: 'synthesis'
    });
  }, [notify, resolveTeamMailRecipients, userProfilesByEmail]);

  // Validation complète : le projet vient de passer à `validated` à la suite de cet avis. Prévient
  // le porteur et les co-porteurs, puis, en copie facultative, les référents qui l'ont demandé
  // dans leur profil (équipes dont ils se sont saisis uniquement). Seule la transition notifie.
  const notifyCompleteValidation = useCallback((previousProject, nextProject) => {
    if (isSimulatedSession || !previousProject || !nextProject) {
      return;
    }

    const options = { teams, validationCommitteeConfig };
    if (!isCompleteValidationReached(previousProject, nextProject, options)) {
      return;
    }

    notifyOwnerAndCoOwners(nextProject, NOTIFICATION_TYPES.PROJECT_FULLY_VALIDATED_OWNER, { view: 'synthesis' });

    const ownerSide = new Set([
      normalizeEmail(nextProject.ownerEmail),
      ...(Array.isArray(nextProject.sharedWith) ? nextProject.sharedWith : []).map(normalizeEmail)
    ]);
    const copiesByEmail = new Map();
    resolveCompleteValidationCopyRecipients(nextProject, { teams, profiles: userProfilesByEmail })
      .filter(({ email }) => !ownerSide.has(email))
      .forEach(({ email, teamId }) => {
        const teamName = resolveLocalizedText(teams.find((team) => team?.id === teamId)?.name, DEFAULT_LANGUAGE);
        copiesByEmail.set(email, [...(copiesByEmail.get(email) || []), teamName].filter(Boolean));
      });

    copiesByEmail.forEach((teamNames, email) => {
      notify({
        type: NOTIFICATION_TYPES.PROJECT_FULLY_VALIDATED_TEAM,
        project: nextProject,
        to: [email],
        teamNames,
        view: 'synthesis'
      });
    });
  }, [isSimulatedSession, notify, notifyOwnerAndCoOwners, teams, userProfilesByEmail, validationCommitteeConfig]);

  // Revendiquer / reprendre / libérer un périmètre. Une seule action pour les trois, parce que
  // l'écriture est la même : l'état vit dans le commentaire de conformité de l'équipe
  // (answers['__compliance_team_comments__'].teams[teamId].claim), est répercuté dans
  // CN_ComplianceComments par la file de réessais, et l'e-mail dépend du seul verbe utilisé.
  // La reprise n'est protégée par aucune permission : tout contact de l'équipe peut reprendre
  // (un verrou que seul l'absent pourrait ouvrir est exactement le mode de défaillance à
  // éviter), un administrateur aussi, pour traiter un départ depuis le back-office.
  const handlePerimeterClaimAction = useCallback((projectId, teamId, action, options = {}) => {
    if (!projectId || !teamId || !action || isSimulatedSession) {
      return;
    }

    const project = projects.find((entry) => entry?.id === projectId);
    const team = teams.find((entry) => entry?.id === teamId);
    if (!project || !team) {
      return;
    }

    if (!isTeamContact(team, currentUserEmail) && !isAdminMode) {
      return;
    }

    const isRelease = action === CLAIM_ACTION_RELEASE;
    const assigneeEmail = isRelease
      ? ''
      : (normalizeEmail(options.assigneeEmail) || currentUserEmail);

    if (!isRelease && !isTeamContact(team, assigneeEmail)) {
      return;
    }

    // Seul le référent actuel (ou un administrateur) donne un périmètre, et à quelqu'un d'autre.
    if (action === CLAIM_ACTION_TRANSFER) {
      const currentClaim = getPerimeterClaim(
        project.answers?.[COMPLIANCE_COMMENTS_KEY]?.teams?.[teamId]
      );
      if (
        !currentClaim
        || currentClaim.assigneeEmail === assigneeEmail
        || (currentClaim.assigneeEmail !== currentUserEmail && !isAdminMode)
      ) {
        return;
      }
    }

    const projectAnswers = project.answers && typeof project.answers === 'object' ? project.answers : {};
    const rawComments = projectAnswers[COMPLIANCE_COMMENTS_KEY];
    const comments = rawComments && typeof rawComments === 'object' && !Array.isArray(rawComments)
      ? rawComments
      : {};
    const teamEntries = comments.teams && typeof comments.teams === 'object' && !Array.isArray(comments.teams)
      ? comments.teams
      : {};
    const baseEntry = teamEntries[teamId] && typeof teamEntries[teamId] === 'object' && !Array.isArray(teamEntries[teamId])
      ? teamEntries[teamId]
      : {};
    const previousClaim = getPerimeterClaim(baseEntry);

    const now = new Date().toISOString();
    const nextEntry = applyClaimAction(baseEntry, {
      action,
      assigneeEmail,
      assigneeName: assigneeEmail === currentUserEmail
        ? currentUserDisplayName
        : (typeof options.assigneeName === 'string' ? options.assigneeName : ''),
      actorEmail: currentUserEmail,
      reason: options.reason || '',
      reasonNote: options.reasonNote || '',
      now
    });

    // Rien n'a bougé (re-revendication de ce qu'on suit déjà, libération d'un périmètre libre) :
    // pas d'écriture, pas d'e-mail, pas de ligne d'historique.
    if (nextEntry === baseEntry) {
      return;
    }

    // La fusion est refaite dans l'updater, à partir de l'état courant : plusieurs actions
    // enchaînées (réattribution en série depuis le back-office) ne doivent pas se recouvrir en
    // repartant chacune du même instantané de `projects`.
    const mergeEntry = (sourceAnswers) => {
      const currentAnswers = sourceAnswers && typeof sourceAnswers === 'object' ? sourceAnswers : {};
      const currentRaw = currentAnswers[COMPLIANCE_COMMENTS_KEY];
      const currentComments = currentRaw && typeof currentRaw === 'object' && !Array.isArray(currentRaw)
        ? currentRaw
        : {};
      const currentTeams = currentComments.teams && typeof currentComments.teams === 'object' && !Array.isArray(currentComments.teams)
        ? currentComments.teams
        : {};
      return {
        ...currentAnswers,
        [COMPLIANCE_COMMENTS_KEY]: { ...currentComments, teams: { ...currentTeams, [teamId]: nextEntry } }
      };
    };

    setProjects((prevProjects) => prevProjects.map((entry) => (
      entry?.id === projectId
        ? { ...entry, answers: mergeEntry(entry.answers), lastUpdated: now }
        : entry
    )));

    if (projectId === activeProjectId) {
      setAnswers((prevAnswers) => mergeEntry(prevAnswers));
    }

    complianceCommentsQueueRef.current?.enqueue({
      projectId,
      targetType: 'team',
      targetId: teamId,
      entry: nextEntry,
      userEmail: currentUserEmail
    });

    notifyPerimeterClaimEvent(project, team, {
      action,
      previousClaim,
      nextClaim: getPerimeterClaim(nextEntry),
      reason: options.reason || '',
      reasonNote: options.reasonNote || ''
    });
  }, [
    activeProjectId,
    currentUserDisplayName,
    currentUserEmail,
    isAdminMode,
    isSimulatedSession,
    notifyPerimeterClaimEvent,
    projects,
    teams
  ]);

  // Ajouter (ou retirer) un collègue de l'équipe au suivi d'un périmètre. Même logique d'écriture
  // que la prise en charge : l'état vit dans l'entrée de conformité de l'équipe, part vers
  // CN_ComplianceComments par la file de réessais. La personne doit déjà être contact de
  // l'équipe — l'ajout élargit les destinataires, jamais les accès. Elle seule est prévenue de
  // l'ajout ; un retrait ne déclenche aucun e-mail.
  const handlePerimeterFollowerAction = useCallback((projectId, teamId, action, email) => {
    if (!projectId || !teamId || !action || isSimulatedSession) {
      return;
    }

    const project = projects.find((entry) => entry?.id === projectId);
    const team = teams.find((entry) => entry?.id === teamId);
    const followerEmail = normalizeEmail(email);
    if (!project || !team || !followerEmail) {
      return;
    }

    if (!isTeamContact(team, currentUserEmail) && !isAdminMode) {
      return;
    }

    if (action === FOLLOWER_ACTION_ADD && !isTeamContact(team, followerEmail)) {
      return;
    }

    const projectAnswers = project.answers && typeof project.answers === 'object' ? project.answers : {};
    const rawComments = projectAnswers[COMPLIANCE_COMMENTS_KEY];
    const baseEntry = rawComments?.teams?.[teamId] && typeof rawComments.teams[teamId] === 'object'
      && !Array.isArray(rawComments.teams[teamId])
      ? rawComments.teams[teamId]
      : {};

    const now = new Date().toISOString();
    const nextEntry = applyFollowerAction(baseEntry, {
      action,
      email: followerEmail,
      actorEmail: currentUserEmail,
      now
    });

    if (nextEntry === baseEntry) {
      return;
    }

    const mergeEntry = (sourceAnswers) => {
      const currentAnswers = sourceAnswers && typeof sourceAnswers === 'object' ? sourceAnswers : {};
      const currentRaw = currentAnswers[COMPLIANCE_COMMENTS_KEY];
      const currentComments = currentRaw && typeof currentRaw === 'object' && !Array.isArray(currentRaw)
        ? currentRaw
        : {};
      const currentTeams = currentComments.teams && typeof currentComments.teams === 'object' && !Array.isArray(currentComments.teams)
        ? currentComments.teams
        : {};
      return {
        ...currentAnswers,
        [COMPLIANCE_COMMENTS_KEY]: { ...currentComments, teams: { ...currentTeams, [teamId]: nextEntry } }
      };
    };

    setProjects((prevProjects) => prevProjects.map((entry) => (
      entry?.id === projectId
        ? { ...entry, answers: mergeEntry(entry.answers), lastUpdated: now }
        : entry
    )));

    if (projectId === activeProjectId) {
      setAnswers((prevAnswers) => mergeEntry(prevAnswers));
    }

    complianceCommentsQueueRef.current?.enqueue({
      projectId,
      targetType: 'team',
      targetId: teamId,
      entry: nextEntry,
      userEmail: currentUserEmail
    });

    if (action === FOLLOWER_ACTION_ADD) {
      const to = normalizeRecipientList(applyAbsenceSubstitution([followerEmail], {
        team,
        profiles: userProfilesByEmail
      }));
      if (to.length > 0) {
        notify({
          type: NOTIFICATION_TYPES.PERIMETER_FOLLOWER_ADDED,
          project,
          to,
          teamNames: [resolveLocalizedText(team.name, DEFAULT_LANGUAGE)].filter(Boolean),
          view: 'synthesis'
        });
      }
    }
  }, [
    activeProjectId,
    currentUserEmail,
    isAdminMode,
    isSimulatedSession,
    notify,
    projects,
    teams,
    userProfilesByEmail
  ]);

  // Revendication implicite (décision produit) : poster un commentaire de conformité, changer un
  // statut ou répondre dans le fil vaut prise en charge du périmètre. Sans cela, le référent
  // reste « libre » chez les autres alors que le travail est déjà fait, et la file « À prendre »
  // ne se vide jamais. Trois garde-fous :
  //   - seul un contact de l'équipe revendique (le porteur qui répond ne revendique rien) ;
  //   - un périmètre déjà pris par quelqu'un d'autre n'est jamais repris en silence : le
  //     commentaire passe, la prise en charge ne bouge pas ;
  //   - seules les actions « côté conformité » comptent : un statut, un commentaire racine, ou
  //     une réponse écrite par la personne elle-même — pas une réponse du porteur.
  const injectImplicitClaims = useCallback((nextValue, project) => {
    if (!nextValue || typeof nextValue !== 'object' || Array.isArray(nextValue) || !currentUserEmail) {
      return { value: nextValue, claimedTeamIds: [] };
    }

    const nextTeams = nextValue.teams && typeof nextValue.teams === 'object' && !Array.isArray(nextValue.teams)
      ? nextValue.teams
      : null;

    if (!nextTeams) {
      return { value: nextValue, claimedTeamIds: [] };
    }

    const previousComments = project?.answers?.[COMPLIANCE_COMMENTS_KEY];
    const previousTeams = previousComments?.teams && typeof previousComments.teams === 'object'
      ? previousComments.teams
      : {};

    const now = new Date().toISOString();
    const claimedTeamIds = [];
    const restoredTeamIds = [];
    const patchedTeams = { ...nextTeams };

    Object.entries(nextTeams).forEach(([teamId, entry]) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        return;
      }

      const team = teams.find((candidate) => candidate?.id === teamId);
      if (!team || !isTeamContact(team, currentUserEmail)) {
        return;
      }

      const previousEntry = previousTeams[teamId] && typeof previousTeams[teamId] === 'object'
        ? previousTeams[teamId]
        : {};

      // L'éditeur de la synthèse reconstruit l'entrée à partir d'un brouillon qui ne connaît pas
      // la prise en charge : si elle s'est perdue en route, on la restaure depuis l'état
      // précédent. C'est App qui fait autorité sur ce champ, jamais le formulaire.
      const previousClaim = getPerimeterClaim(previousEntry);
      const restoredEntry = !getPerimeterClaim(entry) && previousClaim
        ? { ...entry, claim: previousClaim, claimHistory: getPerimeterClaimHistory(previousEntry) }
        : entry;

      const keepRestoredEntry = () => {
        if (restoredEntry !== entry) {
          patchedTeams[teamId] = restoredEntry;
          restoredTeamIds.push(teamId);
        }
      };

      // Un périmètre déjà suivi par quelqu'un d'autre n'est jamais repris en silence : le
      // commentaire passe, la prise en charge ne bouge pas.
      const claim = getPerimeterClaim(restoredEntry);
      if (claim && claim.assigneeEmail !== currentUserEmail) {
        keepRestoredEntry();
        return;
      }

      const previousReplyIds = new Set(
        (Array.isArray(previousEntry.replies) ? previousEntry.replies : []).map((reply) => reply?.id)
      );
      const hasOwnNewReply = (Array.isArray(entry.replies) ? entry.replies : []).some((reply) => (
        !previousReplyIds.has(reply?.id) && normalizeEmail(reply?.authorEmail) === currentUserEmail
      ));
      const hasComplianceAction = entry.status !== previousEntry.status
        || entry.comment !== previousEntry.comment
        || hasOwnNewReply;

      if (!hasComplianceAction) {
        keepRestoredEntry();
        return;
      }

      const claimedEntry = applyClaimAction(restoredEntry, {
        action: CLAIM_ACTION_IMPLICIT,
        assigneeEmail: currentUserEmail,
        assigneeName: currentUserDisplayName,
        actorEmail: currentUserEmail,
        now
      });

      if (claimedEntry !== restoredEntry) {
        patchedTeams[teamId] = claimedEntry;
        claimedTeamIds.push(teamId);
      } else {
        keepRestoredEntry();
      }
    });

    if (claimedTeamIds.length === 0 && restoredTeamIds.length === 0) {
      return { value: nextValue, claimedTeamIds: [] };
    }

    return { value: { ...nextValue, teams: patchedTeams }, claimedTeamIds };
  }, [currentUserDisplayName, currentUserEmail, teams]);

  // Relance du référent d'un projet pris en charge mais sans action depuis le délai configuré
  // par l'équipe (3 jours ouvrés par défaut). En mode local/mock (pas de serveur), c'est le seul
  // mécanisme disponible : la passe est faite par la session de n'importe quel contact de
  // l'équipe qui ouvre l'app — y compris quelqu'un d'autre que le référent, justement parce
  // qu'un référent absent n'ouvre rien. `reminderSentAt`, réarmé par toute nouvelle activité sur
  // le périmètre, rend la passe idempotente ; le garde-fou de session évite en plus de la rejouer
  // à chaque rendu.
  // En mode SharePoint, ce même calcul est repris par le flux Power Automate « CN – Relance des
  // dossiers pris en charge » (voir PREPARATION-SHAREPOINT-POWERAUTOMATE.md), qui tourne sans
  // dépendre de l'ouverture de l'app par qui que ce soit. Les deux mécanismes lisent/écrivent le
  // même `ClaimJson.claim.reminderSentAt` sur la ligne racine CN_ComplianceComments, donc les
  // laisser actifs tous les deux enverrait régulièrement la relance en double (l'un dès qu'un
  // contact ouvre l'app, l'autre chaque jour) : on désactive donc la passe côté app dès que
  // `isSharePointMode()` est vrai, pour ne garder qu'une seule source d'envoi.
  const claimRemindersSentRef = useRef(new Set());

  useEffect(() => {
    if (!isHydrated || !currentUserEmail || isSimulatedSession || projects.length === 0 || isSharePointMode()) {
      return;
    }

    const now = new Date().toISOString();
    const dueReminders = [];

    projects.forEach((project) => {
      if (!project?.id || project.status !== 'submitted' || isProjectTrashed(project) || isProjectOutOfCircuit(project)) {
        return;
      }

      const rawComments = project.answers?.[COMPLIANCE_COMMENTS_KEY];
      const teamEntries = rawComments?.teams && typeof rawComments.teams === 'object' && !Array.isArray(rawComments.teams)
        ? rawComments.teams
        : {};

      Object.entries(teamEntries).forEach(([teamId, entry]) => {
        const team = teams.find((candidate) => candidate?.id === teamId);
        if (!team || !isTeamContact(team, currentUserEmail)) {
          return;
        }

        const staleness = getClaimStaleness(entry, { team, project, now });
        if (!staleness.isReminderDue) {
          return;
        }

        const guardKey = `${project.id}::${teamId}::${staleness.lastActivityAt}`;
        if (claimRemindersSentRef.current.has(guardKey)) {
          return;
        }
        claimRemindersSentRef.current.add(guardKey);
        dueReminders.push({ project, team, teamId, entry, staleness });
      });
    });

    if (dueReminders.length === 0) {
      return;
    }

    dueReminders.forEach(({ project, team, teamId, entry, staleness }) => {
      const remindedEntry = markClaimReminderSent(entry, now);

      setProjects((prevProjects) => prevProjects.map((candidate) => {
        if (candidate?.id !== project.id) {
          return candidate;
        }
        const candidateAnswers = candidate.answers && typeof candidate.answers === 'object' ? candidate.answers : {};
        const candidateComments = candidateAnswers[COMPLIANCE_COMMENTS_KEY];
        const comments = candidateComments && typeof candidateComments === 'object' && !Array.isArray(candidateComments)
          ? candidateComments
          : {};
        const currentTeams = comments.teams && typeof comments.teams === 'object' && !Array.isArray(comments.teams)
          ? comments.teams
          : {};
        return {
          ...candidate,
          answers: {
            ...candidateAnswers,
            [COMPLIANCE_COMMENTS_KEY]: { ...comments, teams: { ...currentTeams, [teamId]: remindedEntry } }
          }
        };
      }));

      if (project.id === activeProjectId) {
        setAnswers((prevAnswers) => {
          const comments = prevAnswers?.[COMPLIANCE_COMMENTS_KEY];
          if (!comments || typeof comments !== 'object' || Array.isArray(comments)) {
            return prevAnswers;
          }
          const currentTeams = comments.teams && typeof comments.teams === 'object' ? comments.teams : {};
          return {
            ...prevAnswers,
            [COMPLIANCE_COMMENTS_KEY]: { ...comments, teams: { ...currentTeams, [teamId]: remindedEntry } }
          };
        });
      }

      complianceCommentsQueueRef.current?.enqueue({
        projectId: project.id,
        targetType: 'team',
        targetId: teamId,
        entry: remindedEntry,
        userEmail: currentUserEmail
      });

      notify({
        type: NOTIFICATION_TYPES.PERIMETER_STALE_REMINDER,
        project,
        to: [staleness.claim.assigneeEmail],
        teamNames: [resolveLocalizedText(team.name, DEFAULT_LANGUAGE)].filter(Boolean),
        excerpt: `No action recorded for ${staleness.businessDaysSinceActivity} business days.`,
        view: 'synthesis',
        // Le référent est presque toujours la personne connectée quand elle ouvre l'app :
        // sans ceci, `notify` retirerait le seul destinataire de la relance.
        includeActor: true
      });
    });
  }, [
    activeProjectId,
    currentUserEmail,
    isHydrated,
    isSimulatedSession,
    notify,
    projects,
    teams
  ]);

  // Relance, une seule fois, d'une équipe sollicitée que personne n'a prise en charge ni commencé
  // à traiter, au bout du délai `ClaimReminderDays` de l'équipe. Même régime que la relance du
  // référent inactif ci-dessus : passe côté app en mode local uniquement (en SharePoint, une seule
  // source d'envoi), faite par la session de n'importe quel contact de l'équipe qui ouvre l'app.
  // Les périmètres différés (consultation par vagues) et auto-validés ne sont pas concernés.
  const unclaimedRemindersSentRef = useRef(new Set());

  useEffect(() => {
    if (!isHydrated || !currentUserEmail || isSimulatedSession || projects.length === 0 || isSharePointMode()) {
      return;
    }

    const now = new Date().toISOString();
    const dueReminders = [];

    projects.forEach((project) => {
      if (!project?.id || project.status !== 'submitted' || isProjectTrashed(project) || isProjectOutOfCircuit(project)) {
        return;
      }

      const analysisTeamIds = Array.isArray(project.analysis?.teams) ? project.analysis.teams : [];
      const manualRequests = normalizeManualTeamRequests(project.answers?.[MANUAL_TEAM_REQUESTS_KEY]);
      const deferredKeys = getDeferredPerimeterKeys(project, { teams, validationCommitteeConfig });
      const rawComments = project.answers?.[COMPLIANCE_COMMENTS_KEY];
      const teamEntries = rawComments?.teams && typeof rawComments.teams === 'object' && !Array.isArray(rawComments.teams)
        ? rawComments.teams
        : {};
      const sentAt = getSubmissionHistory(project.answers).lastSentAt || project.submittedAt || '';

      teams.forEach((team) => {
        const teamId = team?.id;
        const manualRequest = manualRequests.find((request) => request.teamId === teamId);
        if (!teamId || !isTeamContact(team, currentUserEmail)) {
          return;
        }
        const isInAnalysis = analysisTeamIds.includes(teamId);
        if (!isInAnalysis && !manualRequest) {
          return;
        }
        if (deferredKeys.has(buildPerimeterKey(PERIMETER_TYPE_TEAM, teamId)) && !manualRequest) {
          return;
        }

        const entry = resolveEffectiveTeamComplianceEntry(teamEntries[teamId], project.analysis, teamId, language);
        const state = getUnclaimedReminderState(entry, {
          team,
          solicitedAt: isInAnalysis ? sentAt : manualRequest.requestedAt || sentAt,
          now
        });
        if (!state.isReminderDue) {
          return;
        }

        const guardKey = `${project.id}::${teamId}::${state.referenceAt}`;
        if (unclaimedRemindersSentRef.current.has(guardKey)) {
          return;
        }
        unclaimedRemindersSentRef.current.add(guardKey);
        dueReminders.push({ project, team, teamId, entry: teamEntries[teamId], state });
      });
    });

    dueReminders.forEach(({ project, team, teamId, entry, state }) => {
      const remindedEntry = markUnclaimedReminderSent(entry, now);

      setProjects((prevProjects) => prevProjects.map((candidate) => {
        if (candidate?.id !== project.id) {
          return candidate;
        }
        const candidateAnswers = candidate.answers && typeof candidate.answers === 'object' ? candidate.answers : {};
        const candidateComments = candidateAnswers[COMPLIANCE_COMMENTS_KEY];
        const comments = candidateComments && typeof candidateComments === 'object' && !Array.isArray(candidateComments)
          ? candidateComments
          : {};
        const currentTeams = comments.teams && typeof comments.teams === 'object' && !Array.isArray(comments.teams)
          ? comments.teams
          : {};
        return {
          ...candidate,
          answers: {
            ...candidateAnswers,
            [COMPLIANCE_COMMENTS_KEY]: { ...comments, teams: { ...currentTeams, [teamId]: remindedEntry } }
          }
        };
      }));

      if (project.id === activeProjectId) {
        setAnswers((prevAnswers) => {
          const comments = prevAnswers?.[COMPLIANCE_COMMENTS_KEY];
          const base = comments && typeof comments === 'object' && !Array.isArray(comments) ? comments : {};
          const currentTeams = base.teams && typeof base.teams === 'object' ? base.teams : {};
          return {
            ...prevAnswers,
            [COMPLIANCE_COMMENTS_KEY]: { ...base, teams: { ...currentTeams, [teamId]: remindedEntry } }
          };
        });
      }

      const recipients = resolveTeamMailRecipients(team, project.answers || {});
      if (recipients.length > 0) {
        notify({
          type: NOTIFICATION_TYPES.PERIMETER_UNCLAIMED_REMINDER,
          project,
          to: recipients,
          teamNames: [resolveLocalizedText(team.name, DEFAULT_LANGUAGE)].filter(Boolean),
          excerpt: `No one has taken this project in charge for ${state.businessDaysSinceReference} business days.`,
          view: 'synthesis',
          includeActor: true
        });
      }
    });
  }, [
    activeProjectId,
    currentUserEmail,
    isHydrated,
    isSimulatedSession,
    language,
    notify,
    projects,
    resolveTeamMailRecipients,
    teams,
    validationCommitteeConfig
  ]);

  // Rappel au porteur quand la date de lancement qu'il a déclarée approche et qu'aucune
  // confirmation finale n'a été demandée. Même mécanique que la relance des prises en charge :
  // sans serveur, la passe tourne dans la session de celui qui ouvre l'app — ici le porteur
  // lui-même, puisque c'est lui qui décide de lancer — et `remindersSent` la rend idempotente.
  const launchRemindersSentRef = useRef(new Set());

  useEffect(() => {
    if (!isHydrated || !currentUserEmail || isSimulatedSession || projects.length === 0 || isSharePointMode()) {
      return;
    }

    projects.forEach((project) => {
      if (!project?.id || project.status !== 'submitted' || isProjectTrashed(project) || isProjectOutOfCircuit(project)
        || !canManageProject(project)) {
        return;
      }

      const roundStatus = getFinalValidationRoundStatus(project.answers, buildRoundPerimeters(project));
      const dueThreshold = getDueLaunchReminder({
        answers: project.answers,
        roundStatus,
        isSettled: getLaunchSettled(project),
        reminderDays: launchReminderDays
      });

      if (dueThreshold === null || hasLaunchReminderBeenSent(project.answers, dueThreshold)) {
        return;
      }

      const guardKey = `${project.id}:${dueThreshold}`;
      if (launchRemindersSentRef.current.has(guardKey)) {
        return;
      }
      launchRemindersSentRef.current.add(guardKey);

      const remindedAnswers = markLaunchReminderSent(project.answers || {}, dueThreshold);

      setProjects((prevProjects) => prevProjects.map((entry) => (
        entry?.id === project.id ? { ...entry, answers: remindedAnswers } : entry
      )));

      if (project.id === activeProjectId) {
        setAnswers((prevAnswers) => markLaunchReminderSent(prevAnswers, dueThreshold));
      }

      const owners = buildOwnerNotificationRecipients(project);
      notify({
        type: NOTIFICATION_TYPES.FINAL_CONFIRMATION_REMINDER,
        project,
        to: owners.to,
        cc: owners.cc,
        excerpt: `Launch in ${dueThreshold} day(s) or less.`,
        view: 'synthesis',
        // Le porteur est presque toujours la personne connectée quand elle ouvre l'app : sans
        // ceci, `notify` retirerait le seul destinataire du rappel.
        includeActor: true
      });
    });
  }, [
    activeProjectId,
    buildOwnerNotificationRecipients,
    buildRoundPerimeters,
    canManageProject,
    currentUserEmail,
    getLaunchSettled,
    isHydrated,
    isSimulatedSession,
    launchReminderDays,
    notify,
    projects
  ]);

  // Rappels du calendrier des comités : J-7 et J-1 au chef de projet, et au président quand la
  // dernière séance publiée approche. Pas de serveur avant le flux planifié (spec §13, étape 3) :
  // la passe tourne dans la session de la personne concernée, et le marqueur est posé sur la
  // séance *avant* l'envoi — relu sur le serveur en mode SharePoint, il empêche deux sessions
  // d'envoyer le même rappel.
  const committeeRemindersInFlightRef = useRef(new Set());

  useEffect(() => {
    if (!isHydrated || !currentUserEmail || isSimulatedSession || committeeSessions.length === 0) {
      return;
    }

    const now = new Date();
    const inFlight = committeeRemindersInFlightRef.current;
    const tasks = [];

    committeeSessions.forEach((session) => {
      if (session.status !== 'published' || isSessionPast(session, now)) {
        return;
      }
      const committee = committeesById[session.committeeId];
      buildSessionTimeline(session).forEach(({ passage }) => {
        const project = projects.find((entry) => entry?.id === passage.projectId);
        if (!project || isProjectTrashed(project) || !canManageProject(project)) {
          return;
        }
        const reminder = getDueOwnerReminder(session, passage, now);
        const guardKey = `${session.id}:${passage.id}:${reminder}`;
        if (!reminder || inFlight.has(guardKey)) {
          return;
        }
        inFlight.add(guardKey);
        tasks.push(async () => {
          const result = await runCommitteeSessionAction(session.id, { type: 'markReminderSent', passageId: passage.id, reminder });
          if (!result.ok) {
            return;
          }
          const owners = buildOwnerNotificationRecipients(project);
          notify({
            type: NOTIFICATION_TYPES.COMMITTEE_PASSAGE_REMINDER,
            project,
            ...owners,
            teamNames: committee?.name ? [committee.name] : [],
            excerpt: describeCommitteeSessionForEmail(session),
            view: 'synthesis',
            includeActor: true
          });
        });
      });
    });

    Object.values(committeesById).forEach((committee) => {
      const chairs = getCommitteeChairEmails(committee);
      if (!chairs.includes(currentUserEmail)) {
        return;
      }
      const lastSession = getPlanningReminderSession(committeeSessions, committee.id, now);
      const guardKey = lastSession ? `planning:${lastSession.id}` : '';
      if (!lastSession || inFlight.has(guardKey)) {
        return;
      }
      inFlight.add(guardKey);
      tasks.push(async () => {
        const result = await runCommitteeSessionAction(lastSession.id, { type: 'markPlanningReminderSent' });
        if (!result.ok) {
          return;
        }
        notify({
          type: NOTIFICATION_TYPES.COMMITTEE_PLANNING_REMINDER,
          project: { projectName: committee.name || committee.id },
          to: chairs,
          teamNames: committee.name ? [committee.name] : [],
          excerpt: `Last published session. ${describeCommitteeSessionForEmail(lastSession, { withJoinHint: false })}`,
          appUrl: buildCommitteeSessionUrl(lastSession.id),
          includeActor: true
        });
      });
    });

    tasks.reduce((chain, task) => chain.then(task), Promise.resolve()).catch((error) => {
      console.warn('[Comités] Rappels impossibles :', error);
    });
  }, [
    buildCommitteeSessionUrl,
    buildOwnerNotificationRecipients,
    canManageProject,
    committeeSessions,
    committeesById,
    currentUserEmail,
    isHydrated,
    isSimulatedSession,
    notify,
    projects,
    runCommitteeSessionAction
  ]);

  // Réconciliation des invitations Outlook (étapes 2 et 3) après le chargement, puis à chaque
  // changement de la configuration des comités : une invitation peut devoir changer sans qu'aucune
  // séance n'ait bougé (membre ajouté au comité, projet renommé, co-porteur ajouté, réunion Teams
  // créée par le flux dont le lien doit rejoindre les invitations des chefs de projet). On ne
  // compare qu'à ce qui est en mémoire et l'on n'écrit que les différences : la passe peut tourner
  // dans la session de n'importe qui sans multiplier les écritures.
  const committeeInvitationsReconciledRef = useRef('');

  useEffect(() => {
    const queue = committeeInvitationsQueueRef.current;
    if (!queue || !areCommitteeInvitationsLoaded || isSimulatedSession
      || !['synced', 'partial'].includes(sharePointSync.state)) {
      return;
    }
    const signature = JSON.stringify(Object.values(committeesById).map((committee) => [committee.id, committee.name, committee.emails]));
    if (committeeInvitationsReconciledRef.current === signature) {
      return;
    }
    committeeInvitationsReconciledRef.current = signature;

    const now = new Date();
    const upcomingSessions = committeeSessionsRef.current.filter((session) => !isSessionPast(session, now));
    loadInvitationProjects(upcomingSessions).then((projectsById) => {
      upcomingSessions.forEach((session) => {
        selectInvitationsToSync(computeSessionInvitations({
          after: session,
          committee: committeesById[session.committeeId] || null,
          projectsById,
          buildProjectUrl: (projectId) => buildProjectUrl(projectId, 'synthesis'),
          buildAgendaUrl: buildCommitteeSessionUrl,
          recordsById: committeeInvitationRecordsRef.current,
          now
        }), committeeInvitationRecordsRef.current).forEach((invitation) => queue.enqueue(invitation));
      });
    });
  }, [
    areCommitteeInvitationsLoaded,
    buildCommitteeSessionUrl,
    buildProjectUrl,
    committeeSessionsRef,
    committeesById,
    loadInvitationProjects,
    isSimulatedSession,
    sharePointSync.state
  ]);

  // `silent` : la modification d'une réponse déjà envoyée (threadReplyEdit.js) est enregistrée
  // et recopiée dans CN_ComplianceComments comme le reste, mais ne notifie personne.
  const handleUpdateComplianceComments = useCallback((updates, { silent = false } = {}) => {
    if (!activeProjectId || !updates || typeof updates !== 'object') {
      return;
    }

    const projectBeforeUpdate = projects.find((entry) => entry?.id === activeProjectId);
    const { value: claimAwareComments, claimedTeamIds } = isSimulatedSession
      ? { value: updates[COMPLIANCE_COMMENTS_KEY], claimedTeamIds: [] }
      : injectImplicitClaims(updates[COMPLIANCE_COMMENTS_KEY], projectBeforeUpdate);
    // Un avis porte la version du projet sur laquelle il a été rendu : c'est ce qui permet, plus
    // tard, de distinguer une validation encore valable d'une validation périmée.
    const versionedComments = stampReviewedVersions(
      preservePerimeterFollowers(claimAwareComments, projectBeforeUpdate?.answers?.[COMPLIANCE_COMMENTS_KEY]),
      projectBeforeUpdate?.answers?.[COMPLIANCE_COMMENTS_KEY],
      getSubmissionVersion(projectBeforeUpdate)
    );
    // Un avis de comité rendu pendant ou après un passage du projet est rattaché à cette séance.
    const sessionLinkedComments = stampCommitteeOpinionSessions(
      versionedComments,
      projectBeforeUpdate?.answers?.[COMPLIANCE_COMMENTS_KEY],
      (committeeId) => getCurrentPassageSessionId(committeeSessionsRef.current, activeProjectId, committeeId)
    );
    const effectiveUpdates = COMPLIANCE_COMMENTS_KEY in updates
      ? { ...updates, [COMPLIANCE_COMMENTS_KEY]: sessionLinkedComments }
      : updates;

    let sanitizedResult = null;

    setAnswers(prevAnswers => {
      const nextAnswers = { ...prevAnswers };
      Object.entries(effectiveUpdates).forEach(([key, value]) => {
        if (value === null || value === undefined) {
          delete nextAnswers[key];
        } else {
          nextAnswers[key] = value;
        }
      });
      sanitizedResult = nextAnswers;
      return nextAnswers;
    });

    if (sanitizedResult) {
      const project = projects.find((entry) => entry?.id === activeProjectId);
      const nextComments = sanitizedResult?.[COMPLIANCE_COMMENTS_KEY];

      if (project && nextComments && typeof nextComments === 'object' && !Array.isArray(nextComments)) {
        const isOwnerOrCoOwner = normalizeEmail(project.ownerEmail) === currentUserEmail
          || (Array.isArray(project.sharedWith)
            && project.sharedWith.some((email) => normalizeEmail(email) === currentUserEmail));

        const teamEntries = nextComments.teams && typeof nextComments.teams === 'object' ? nextComments.teams : {};
        const committeeEntries = nextComments.committees && typeof nextComments.committees === 'object' ? nextComments.committees : {};

        // Miroir best-effort vers CN_ComplianceComments : la fiche projet reste la source
        // de lecture de l’UI (zéro changement de comportement), ce n’est qu’une copie
        // durable et indépendante par commentaire (permissions, flux Power Automate).
        const previousComments = project.answers && typeof project.answers === 'object'
          ? project.answers[COMPLIANCE_COMMENTS_KEY]
          : null;
        const previousTeamEntries = previousComments?.teams && typeof previousComments.teams === 'object'
          ? previousComments.teams
          : {};
        const previousCommitteeEntries = previousComments?.committees && typeof previousComments.committees === 'object'
          ? previousComments.committees
          : {};

        const collectChangedEntries = (entries, previousEntries) =>
          Object.entries(entries).filter(
            ([targetId, entry]) => JSON.stringify(entry) !== JSON.stringify(previousEntries[targetId])
          );

        const mirrorChangedEntries = (changedEntries, targetType) => {
          changedEntries.forEach(([targetId, entry]) => {
            complianceCommentsQueueRef.current?.enqueue({
              projectId: activeProjectId,
              targetType,
              targetId,
              entry,
              userEmail: currentUserEmail
            });
          });
        };

        const changedTeamEntries = collectChangedEntries(teamEntries, previousTeamEntries);
        const changedCommitteeEntries = collectChangedEntries(committeeEntries, previousCommitteeEntries);

        mirrorChangedEntries(changedTeamEntries, 'team');
        mirrorChangedEntries(changedCommitteeEntries, 'committee');

        // Ce que la personne vient d'écrire, repris en tête du mail, et l'endroit exact où son
        // lien mène : la réponse ajoutée au fil si c'en est une, sinon l'avis (statut et/ou
        // commentaire — un statut changé sans commentaire est repris aussi).
        const changeMessages = [
          ...changedTeamEntries.map(([teamId, entry]) => ({
            ...buildComplianceChangeMessage({
              kind: FOCUS_KIND_TEAM,
              id: teamId,
              previousEntry: previousTeamEntries[teamId],
              nextEntry: entry,
              statusLabels: COMPLIANCE_STATUS_EMAIL_LABELS
            }),
            label: resolveLocalizedText(teams.find((team) => team?.id === teamId)?.name, DEFAULT_LANGUAGE),
            perimeterId: teamId,
            perimeterKind: FOCUS_KIND_TEAM
          })),
          ...changedCommitteeEntries.map(([committeeId, entry]) => ({
            ...buildComplianceChangeMessage({
              kind: FOCUS_KIND_COMMITTEE,
              id: committeeId,
              previousEntry: previousCommitteeEntries[committeeId],
              nextEntry: entry,
              statusLabels: COMPLIANCE_STATUS_EMAIL_LABELS
            }),
            label: committeesById[committeeId]?.name || '',
            perimeterId: committeeId,
            perimeterKind: FOCUS_KIND_COMMITTEE
          }))
        ].filter((message) => message.isMeaningful);
        const { text: commentExcerpt, focus: commentFocus } = combineComplianceChangeMessages(changeMessages);
        let mainRecipients = [];

        if (silent || changeMessages.length === 0) {
          // Modification silencieuse d'une réponse déjà envoyée (threadReplyEdit.js), ou rien qu'un
          // lecteur attende (confirmation de revue, pièce jointe seule, prise en charge…) : pas de
          // mail. Les copies de prise en charge implicite ci-dessous restent traitées à part.
        } else if (isOwnerOrCoOwner) {
          // Une fois le périmètre pris en charge, les échanges ne partent plus qu'à son
          // référent : c'est tout l'objet de la revendication côté volume d'e-mails. Seuls les
          // périmètres où quelque chose a réellement été écrit sont prévenus.
          const changedTeamIds = changeMessages
            .filter((message) => message.perimeterKind === FOCUS_KIND_TEAM)
            .map((message) => message.perimeterId);
          const changedCommitteeIds = changeMessages
            .filter((message) => message.perimeterKind === FOCUS_KIND_COMMITTEE)
            .map((message) => message.perimeterId);
          // Une équipe dont personne n'a pris le périmètre en charge n'est pas prévenue : le projet
          // l'attend dans « À prendre », pastille comprise, et le prendre en charge suffit à lire
          // ce que le chef de projet a écrit. Les comités, eux, ne se prennent pas en charge.
          const teamRecipients = changedTeamIds
            .flatMap((teamId) => {
              const team = teams.find((entry) => entry?.id === teamId);
              if (!team || !hasActivePerimeterClaim(team, teamEntries[teamId])) {
                return [];
              }
              return resolveClaimAwareRecipients(
                team,
                project?.answers || {},
                getPerimeterClaim(teamEntries[teamId]),
                { profiles: userProfilesByEmail }
              );
            });
          const committeeRecipients = changedCommitteeIds
            .flatMap((committeeId) => {
              const committee = normalizeValidationCommitteeConfig(validationCommitteeConfig).committees
                .find((entry) => entry?.id === committeeId);
              return Array.isArray(committee?.emails) ? committee.emails : [];
            });
          const recipients = normalizeRecipientList([...teamRecipients, ...committeeRecipients])
            .filter((email) => email !== currentUserEmail);

          if (recipients.length > 0) {
            const teamNames = changedTeamIds
              .map((teamId) => resolveLocalizedText(teams.find((entry) => entry?.id === teamId)?.name, DEFAULT_LANGUAGE))
              .filter(Boolean);

            mainRecipients = notify({
              type: NOTIFICATION_TYPES.SYNTHESIS_COMMENT_TO_TEAM,
              project,
              to: recipients,
              teamNames,
              excerpt: commentExcerpt,
              focus: commentFocus
            });
          }
        } else {
          mainRecipients = notifyOwnerAndCoOwners(project, NOTIFICATION_TYPES.SYNTHESIS_COMMENT_TO_OWNER, {
            excerpt: commentExcerpt,
            focus: commentFocus
          });
        }

        lastThreadReplyMailRef.current = {
          key: buildThreadReplyMailKey(activeProjectId, commentFocus),
          emails: Array.isArray(mainRecipients) ? mainRecipients : []
        };

        // Prises en charge implicites déclenchées par cette écriture : seules les copies
        // volontaires reçoivent un e-mail (voir notifyPerimeterClaimEvent).
        (silent ? [] : claimedTeamIds).forEach((teamId) => {
          const team = teams.find((entry) => entry?.id === teamId);
          if (!team) {
            return;
          }
          notifyPerimeterClaimEvent(project, team, {
            action: CLAIM_ACTION_IMPLICIT,
            previousClaim: null,
            nextClaim: getPerimeterClaim(teamEntries[teamId])
          });
        });
      }

      if (!silent && project) {
        notifyCompleteValidation(project, { ...project, answers: sanitizedResult });
      }

      setHasUnsavedChanges(true);
      setProjects(prevProjects => {
        const projectIndex = prevProjects.findIndex(project => project.id === activeProjectId);
        if (projectIndex === -1) {
          return prevProjects;
        }

        const currentProject = prevProjects[projectIndex];
        if (!currentProject) {
          return prevProjects;
        }

        const updatedProject = {
          ...currentProject,
          answers: sanitizedResult,
          lastUpdated: new Date().toISOString()
        };

        const nextProjects = prevProjects.slice();
        nextProjects[projectIndex] = updatedProject;
        return nextProjects;
      });
    }
  }, [
    activeProjectId,
    committeeSessionsRef,
    committeesById,
    currentUserEmail,
    injectImplicitClaims,
    isSimulatedSession,
    notify,
    notifyCompleteValidation,
    notifyOwnerAndCoOwners,
    notifyPerimeterClaimEvent,
    projects,
    setHasUnsavedChanges,
    teams,
    userProfilesByEmail,
    validationCommitteeConfig
  ]);

  // Décision du comité saisie depuis l'ordre du jour : c'est l'avis du comité du projet (celui de
  // « Enjeux du projet »), pas une copie. Écrit sur un projet identifié, qui n'est pas forcément
  // le projet actif, par le même chemin d'horodatage/miroir que handleUpdateComplianceComments.
  const handleSetCommitteePassageDecision = useCallback(({ projectId, committeeId, sessionId, status, comment }) => {
    if (isSimulatedSession || !projectId || !committeeId || !sessionId) {
      return { ok: false, error: 'forbidden' };
    }
    const committee = committeesById[committeeId] || null;
    if (!(hasFullBackOfficeRights || isCommitteeChair(committee, currentUserEmail))) {
      return { ok: false, error: 'forbidden' };
    }
    const project = projects.find((entry) => entry?.id === projectId);
    if (!project) {
      return { ok: false, error: 'notFound' };
    }

    const previousComments = project.answers?.[COMPLIANCE_COMMENTS_KEY];
    const isLatest = isLatestProjectPassage(committeeSessionsRef.current, projectId, committeeId, sessionId);
    const decided = applyCommitteePassageDecision(previousComments, { committeeId, sessionId, isLatest, status, comment });
    const nextComments = stampReviewedVersions(decided, previousComments, getSubmissionVersion(project));
    const nextEntry = nextComments?.committees?.[committeeId];
    const previousEntry = previousComments?.committees?.[committeeId];
    const nextAnswers = { ...(project.answers || {}), [COMPLIANCE_COMMENTS_KEY]: nextComments };

    if (projectId === activeProjectId) {
      setAnswers(nextAnswers);
    }
    setHasUnsavedChanges(true);
    setProjects((prevProjects) => prevProjects.map((entry) => (
      entry.id === projectId
        ? { ...entry, answers: { ...(entry.answers || {}), [COMPLIANCE_COMMENTS_KEY]: nextComments }, lastUpdated: new Date().toISOString() }
        : entry
    )));

    if (nextEntry && JSON.stringify(nextEntry) !== JSON.stringify(previousEntry)) {
      complianceCommentsQueueRef.current?.enqueue({
        projectId,
        targetType: 'committee',
        targetId: committeeId,
        entry: nextEntry,
        userEmail: currentUserEmail
      });
      if (isLatest) {
        // Ré-enregistrer la même décision (seul l'historique de séance bouge) ne prévient personne.
        const decisionMessage = buildComplianceChangeMessage({
          kind: FOCUS_KIND_COMMITTEE,
          id: committeeId,
          previousEntry,
          nextEntry,
          statusLabels: COMPLIANCE_STATUS_EMAIL_LABELS
        });
        if (decisionMessage.isMeaningful && decisionMessage.text) {
          notifyOwnerAndCoOwners(project, NOTIFICATION_TYPES.SYNTHESIS_COMMENT_TO_OWNER, {
            excerpt: decisionMessage.text,
            focus: decisionMessage.focus
          });
        }
        notifyCompleteValidation(project, { ...project, answers: nextAnswers });
      }
    }
    return { ok: true };
  }, [
    activeProjectId,
    committeeSessionsRef,
    committeesById,
    currentUserEmail,
    hasFullBackOfficeRights,
    isSimulatedSession,
    notifyCompleteValidation,
    notifyOwnerAndCoOwners,
    projects,
    setHasUnsavedChanges
  ]);

  const handleComplianceReplyNotification = useCallback((payload = {}) => {
    const projectId = payload.projectId || activeProjectId;
    const focus = {
      kind: payload.targetType === 'committee' ? FOCUS_KIND_COMMITTEE : FOCUS_KIND_TEAM,
      id: payload.targetId,
      message: payload.replyId || ''
    };
    const replyMailKey = buildThreadReplyMailKey(projectId, focus);
    // Même règle que le mail principal : quand le côté chef de projet écrit sur un périmètre d'équipe
    // que personne n'a pris en charge, aucun membre de l'équipe n'est prévenu. (Un expert qui répond
    // prend lui-même le périmètre en charge : la règle ne le concerne pas.)
    if (payload.targetType !== 'committee') {
      const team = teams.find((entry) => entry?.id === payload.targetId);
      const project = projectsRef.current.find((entry) => entry?.id === projectId);
      const entry = project?.answers?.[COMPLIANCE_COMMENTS_KEY]?.teams?.[payload.targetId];
      if (
        team
        && !isTeamContact(team, currentUserEmail)
        && isTeamContact(team, payload.lastAuthorEmail)
        && !hasActivePerimeterClaim(team, entry)
      ) {
        return;
      }
    }
    notifyThreadLastAuthor({
      targetEmail: payload.lastAuthorEmail,
      type: NOTIFICATION_TYPES.SYNTHESIS_COMMENT_REPLY,
      project: {
        id: projectId,
        projectName: payload.projectName,
        ownerEmail: payload.ownerEmail || ''
      },
      excerpt: payload.message || '',
      focus,
      alreadyNotified: replyMailKey && lastThreadReplyMailRef.current.key === replyMailKey
        ? lastThreadReplyMailRef.current.emails
        : []
    });
  }, [activeProjectId, currentUserEmail, notifyThreadLastAuthor, teams]);

  // Signaler un doute sur une question, sans jamais remplacer la réponse elle-même : le porteur
  // garde sa vraie réponse et ajoute, en texte libre, ce qui le fait douter. La note n'est ni
  // notifiée ni envoyée à une équipe (les experts la lisent dans « Rappel de vos réponses ») et ne
  // bloque que la validation définitive, jamais un avis technique (cf. mandatoryQuestions.js).
  const handleSetQuestionDoubt = useCallback((questionId, text) => {
    const nextAnswers = withQuestionDoubt(answers, questionId, text);
    setAnswers(nextAnswers);
    setHasUnsavedChanges(true);

    if (activeProjectId && isActiveProjectEditable) {
      setProjects((prevProjects) => prevProjects.map((project) => (
        project.id === activeProjectId
          ? { ...project, answers: nextAnswers, lastUpdated: new Date().toISOString() }
          : project
      )));
    }
  }, [activeProjectId, answers, isActiveProjectEditable, setHasUnsavedChanges]);

  // Décocher « J'ai un doute » efface la note entièrement : ce n'est pas la réponse qui
  // disparaît, seulement le signalement d'incertitude qui portait sur elle.
  const handleClearQuestionDoubt = useCallback((questionId) => {
    const nextAnswers = withoutQuestionDoubt(answers, questionId);
    setAnswers(nextAnswers);
    setHasUnsavedChanges(true);

    if (activeProjectId && isActiveProjectEditable) {
      setProjects((prevProjects) => prevProjects.map((project) => (
        project.id === activeProjectId
          ? { ...project, answers: nextAnswers, lastUpdated: new Date().toISOString() }
          : project
      )));
    }
  }, [activeProjectId, answers, isActiveProjectEditable, setHasUnsavedChanges]);

  // Porteur de projet ou expert Compliance ajoutant à la main une équipe que le moteur de
  // règles n'a pas identifiée (cf. manualTeamRequests.js) : la demande est persistée à part de
  // `analysis.teams`, pour survivre à un recalcul de l'analyse, puis l'équipe est notifiée
  // exactement comme si elle avait été déclenchée par une règle.
  const handleRequestAdditionalTeam = useCallback((teamId) => {
    if (!activeProjectId) {
      return;
    }

    const project = projects.find((entry) => entry?.id === activeProjectId);
    const team = teams.find((entry) => entry?.id === teamId);
    if (!project || !team) {
      return;
    }

    const existingRequests = normalizeManualTeamRequests(project.answers?.[MANUAL_TEAM_REQUESTS_KEY]);
    if (existingRequests.some((entry) => entry.teamId === teamId)) {
      return;
    }

    const nextRequests = addManualTeamRequest(existingRequests, {
      teamId,
      requestedBy: currentUserEmail
    });

    setAnswers((prevAnswers) => ({
      ...prevAnswers,
      [MANUAL_TEAM_REQUESTS_KEY]: nextRequests
    }));
    setHasUnsavedChanges(true);
    setProjects((prevProjects) => prevProjects.map((entry) => {
      if (entry.id !== activeProjectId) {
        return entry;
      }
      return {
        ...entry,
        answers: {
          ...entry.answers,
          [MANUAL_TEAM_REQUESTS_KEY]: nextRequests
        },
        lastUpdated: new Date().toISOString()
      };
    }));

    const teamRecipients = normalizeRecipientList(resolveTeamMailRecipients(team, project.answers || {}));
    if (teamRecipients.length > 0) {
      notify({
        type: NOTIFICATION_TYPES.TEAM_MANUALLY_REQUESTED,
        project,
        to: teamRecipients,
        teamNames: [resolveLocalizedText(team.name, DEFAULT_LANGUAGE)].filter(Boolean),
        view: 'synthesis'
      });
    }
  }, [activeProjectId, currentUserEmail, notify, projects, resolveTeamMailRecipients, setHasUnsavedChanges, teams]);

  const handleRemoveAdditionalTeam = useCallback((teamId) => {
    if (!activeProjectId) {
      return;
    }

    const project = projects.find((entry) => entry?.id === activeProjectId);
    if (!project) {
      return;
    }

    const existingRequests = normalizeManualTeamRequests(project.answers?.[MANUAL_TEAM_REQUESTS_KEY]);
    if (!existingRequests.some((entry) => entry.teamId === teamId)) {
      return;
    }

    const nextRequests = removeManualTeamRequest(existingRequests, teamId);

    setAnswers((prevAnswers) => ({
      ...prevAnswers,
      [MANUAL_TEAM_REQUESTS_KEY]: nextRequests
    }));
    setHasUnsavedChanges(true);
    setProjects((prevProjects) => prevProjects.map((entry) => (
      entry.id === activeProjectId
        ? {
          ...entry,
          answers: { ...entry.answers, [MANUAL_TEAM_REQUESTS_KEY]: nextRequests },
          lastUpdated: new Date().toISOString()
        }
        : entry
    )));
  }, [activeProjectId, projects, setHasUnsavedChanges]);

  const handleAddSharedMember = useCallback((email) => {
    if (!activeProjectId) {
      return;
    }

    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) {
      return;
    }

    // La notification est calculée hors du setter : React peut rejouer une fonction de
    // mise à jour d’état, ce qui enverrait le message en double.
    const targetProject = projects.find((project) => project?.id === activeProjectId);
    const alreadyShared = (Array.isArray(targetProject?.sharedWith) ? targetProject.sharedWith : [])
      .some((entry) => normalizeEmail(entry) === normalizedEmail);

    if (!targetProject || alreadyShared) {
      return;
    }

    setProjects(prevProjects => prevProjects.map(project => {
      if (project.id !== activeProjectId) {
        return project;
      }

      const existingShared = Array.isArray(project.sharedWith) ? project.sharedWith : [];
      if (existingShared.some(entry => normalizeEmail(entry) === normalizedEmail)) {
        return project;
      }

      return {
        ...project,
        ownerEmail: project.ownerEmail || currentUserEmail || '',
        sharedWith: [...existingShared, normalizedEmail],
        lastUpdated: new Date().toISOString()
      };
    }));

    notify({
      type: NOTIFICATION_TYPES.PROJECT_SHARED,
      project: {
        ...targetProject,
        ownerEmail: targetProject.ownerEmail || currentUserEmail || ''
      },
      to: [normalizedEmail]
    });

    projectMembersQueueRef.current?.enqueue({
      action: 'add',
      projectId: activeProjectId,
      email: normalizedEmail
    });
  }, [activeProjectId, currentUserEmail, notify, projects]);

  const handleRemoveSharedMember = useCallback((email) => {
    if (!activeProjectId) {
      return;
    }

    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) {
      return;
    }

    setProjects(prevProjects => prevProjects.map(project => {
      if (project.id !== activeProjectId) {
        return project;
      }

      const existingShared = Array.isArray(project.sharedWith) ? project.sharedWith : [];
      const nextShared = existingShared.filter(entry => normalizeEmail(entry) !== normalizedEmail);
      if (nextShared.length === existingShared.length) {
        return project;
      }

      return {
        ...project,
        sharedWith: nextShared,
        lastUpdated: new Date().toISOString()
      };
    }));

    projectMembersQueueRef.current?.enqueue({
      action: 'remove',
      projectId: activeProjectId,
      email: normalizedEmail
    });
  }, [activeProjectId]);

  const buildDefaultAnswers = useCallback(() => {
    if (currentUserDisplayName) {
      return { teamLead: currentUserDisplayName };
    }
    return {};
  }, [currentUserDisplayName]);

  const resetProjectState = useCallback(() => {
    setAnswers(buildDefaultAnswers());
    setCurrentQuestionIndex(0);
    setAnalysis(null);
    setValidationError(null);
    setActiveProjectId(null);
    setHasUnsavedChanges(false);
    setReturnToSynthesisAfterEdit(false);
  }, [buildDefaultAnswers, setHasUnsavedChanges]);

  const openBackOfficePrompt = useCallback(() => new Promise((resolve) => {
    backOfficePromptResolverRef.current = resolve;
    setBackOfficePromptValue('');
    setBackOfficePromptError('');
    setIsBackOfficePromptOpen(true);
  }), []);

  const closeBackOfficePrompt = useCallback((result = false) => {
    setIsBackOfficePromptOpen(false);
    setBackOfficePromptValue('');
    setBackOfficePromptError('');
    const resolver = backOfficePromptResolverRef.current;
    backOfficePromptResolverRef.current = null;
    if (typeof resolver === 'function') {
      resolver(result);
    }
  }, []);

  const handleBackOfficePromptSubmit = useCallback(async (event) => {
    event.preventDefault();
    const trimmed = backOfficePromptValue.trim();
    if (!trimmed) {
      setBackOfficePromptError(t('app.backOfficeAuth.emptyPasswordError'));
      return;
    }

    const isValid = await verifyBackOfficePassword(trimmed);

    if (isValid) {
      setIsBackOfficeUnlocked(true);
      setBackOfficeAuthError(null);
      closeBackOfficePrompt(true);
      return;
    }

    setIsBackOfficeUnlocked(false);
    setBackOfficeAuthError(t('app.backOfficeAuth.incorrectPassword'));
    setBackOfficePromptError(t('app.backOfficeAuth.incorrectPassword'));
  }, [backOfficePromptValue, closeBackOfficePrompt, t]);

  const requestAdminAccess = useCallback(async () => {
    if (isAdminMode) {
      setIsBackOfficeUnlocked(true);
      setBackOfficeAuthError(null);
      return true;
    }

    if (isCurrentUserAdmin || hasScopedBackOfficeAccess) {
      setIsBackOfficeUnlocked(true);
      setBackOfficeAuthError(null);
      return true;
    }

    if (isBackOfficeUnlocked) {
      setBackOfficeAuthError(null);
      return true;
    }

    setBackOfficeAuthError(null);
    return openBackOfficePrompt();
  }, [
    isAdminMode,
    isCurrentUserAdmin,
    hasScopedBackOfficeAccess,
    isBackOfficeUnlocked,
    openBackOfficePrompt,
    setBackOfficeAuthError,
    setIsBackOfficeUnlocked
  ]);

  const handleBackOfficeClick = useCallback(async () => {
    const hasAccess = await requestAdminAccess();
    if (!hasAccess) {
      return;
    }

    setMode('admin');
    setAdminView('back-office');
  }, [requestAdminAccess, setMode]);

  const handleActivateAdminOnHome = useCallback(async () => {
    const hasAccess = await requestAdminAccess();
    if (!hasAccess) {
      return;
    }

    setMode('admin');
    setAdminView('back-office');
  }, [requestAdminAccess, setMode]);

  const handleReturnToProjectMode = useCallback(() => {
    setMode('user');
    setAdminView('home');
    setBackOfficeAuthError(null);
  }, [setBackOfficeAuthError, setMode]);

  const handleCreateNewProject = useCallback(() => {
    const defaultAnswers = buildDefaultAnswers();
    const projectId = `project-${Date.now()}`;
    const now = new Date().toISOString();
    const relevantQuestions = questions.filter(question => shouldShowQuestion(question, defaultAnswers));
    const { totalMandatoryQuestions, answeredMandatoryQuestions } =
      computeMandatoryProgress(relevantQuestions, defaultAnswers);
    const computedAnalysis = Object.keys(defaultAnswers).length > 0
      ? analyzeAnswers(defaultAnswers, rules, riskLevelRules, riskWeights)
      : null;
    const inferredName = extractProjectName(defaultAnswers, questions);
    const projectName = inferredName && inferredName.trim().length > 0 ? inferredName.trim() : t('home.projectNameFallback');

    setAnswers(defaultAnswers);
    setCurrentQuestionIndex(0);
    setAnalysis(computedAnalysis);
    setValidationError(null);
    setHasUnsavedChanges(false);
    setReturnToSynthesisAfterEdit(false);

    setProjects(upsertProject({
      id: projectId,
      projectName,
      answers: defaultAnswers,
      analysis: computedAnalysis,
      status: 'draft',
      lastUpdated: now,
      lastQuestionIndex: 0,
      totalQuestions: totalMandatoryQuestions,
      answeredQuestions: Math.min(answeredMandatoryQuestions, totalMandatoryQuestions || answeredMandatoryQuestions),
      ownerEmail: currentUserEmail || '',
      sharedWith: []
    }));
    setActiveProjectId(projectId);
    setScreen('questionnaire');
  }, [
    analyzeAnswers,
    buildDefaultAnswers,
    currentUserEmail,
    extractProjectName,
    questions,
    riskLevelRules,
    riskWeights,
    rules,
    setHasUnsavedChanges,
    t,
    shouldShowQuestion,
    upsertProject
  ]);

  const handleStartInspirationProject = useCallback(() => {
    const now = new Date().toISOString();
    const draftId = createInspirationId();
    const baseInspirationProjects = hasLoadedInspirationProjects
      ? inspirationProjects
      : getStoredInspirationProjects();

    setInspirationProjects([{
      id: draftId,
      title: '',
      labName: '',
      target: '',
      typology: '',
      therapeuticArea: '',
      country: '',
      description: '',
      link: '',
      review: '',
      documents: [],
      visibility: 'personal',
      createdAt: now,
      updatedAt: now,
      ownerEmail: currentUserEmail || '',
      teamLead: currentUserDisplayName || ''
    }, ...(Array.isArray(baseInspirationProjects) ? baseInspirationProjects : [])]);
    setHasLoadedInspirationProjects(true);

    setActiveInspirationId(draftId);
    setScreen('inspiration-form');
  }, [currentUserDisplayName, currentUserEmail, hasLoadedInspirationProjects, inspirationProjects]);

  const handleSaveInspirationProject = useCallback((projectId, updates) => {
    if (!projectId || !updates) {
      return;
    }

    let savedEntry = null;

    setInspirationProjects((prev) => (Array.isArray(prev) ? prev : []).map((project) => {
      if (!project || project.id !== projectId) {
        return project;
      }

      savedEntry = {
        ...project,
        ...updates,
        updatedAt: new Date().toISOString()
      };
      return savedEntry;
    }));

    if (savedEntry) {
      inspirationsQueueRef.current?.enqueue({ inspiration: savedEntry });
    }

    setScreen('home');
    handleHomeViewChange('inspiration');
  }, [handleHomeViewChange]);

  const handleCancelInspirationForm = useCallback(() => {
    if (activeInspirationProject) {
      const hasContent = [
        activeInspirationProject.title,
        activeInspirationProject.labName,
        activeInspirationProject.target,
        activeInspirationProject.typology,
        activeInspirationProject.therapeuticArea,
        activeInspirationProject.country,
        activeInspirationProject.description,
        activeInspirationProject.link,
        activeInspirationProject.review
      ].some((value) => typeof value === 'string' && value.trim().length > 0)
        || (Array.isArray(activeInspirationProject.documents)
          && activeInspirationProject.documents.length > 0);

      if (!hasContent) {
        setInspirationProjects((prev) =>
          (Array.isArray(prev) ? prev : []).filter((project) => project?.id !== activeInspirationProject.id)
        );
      }
    }

    setScreen('home');
    handleHomeViewChange('inspiration');
  }, [activeInspirationProject, handleHomeViewChange]);

  const handleOpenInspirationProject = useCallback((projectId) => {
    if (!projectId) {
      return;
    }
    setActiveInspirationId(projectId);
    setScreen('inspiration-detail');
  }, []);

  const handleUpdateInspirationProject = useCallback((projectId, updates) => {
    if (!projectId || !updates) {
      return;
    }

    let savedEntry = null;

    setInspirationProjects((prev) => (Array.isArray(prev) ? prev : []).map((project) => {
      if (!project || project.id !== projectId) {
        return project;
      }

      savedEntry = { ...project, ...updates };
      return savedEntry;
    }));

    if (savedEntry) {
      inspirationsQueueRef.current?.enqueue({ inspiration: savedEntry });
    }
  }, []);

  const navigateToSynthesis = useCallback(() => {
    const result = analyzeAnswers(answers, rules, riskLevelRules, riskWeights);
    setAnalysis(result);
    setValidationError(null);
    setReturnToSynthesisAfterEdit(false);
    setScreen('synthesis');
  }, [analyzeAnswers, answers, riskLevelRules, riskWeights, rules]);

  const handleBack = useCallback(() => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex(currentQuestionIndex - 1);
    }
    setValidationError(null);
  }, [currentQuestionIndex]);

  const handleRestart = useCallback(() => {
    resetProjectState();
    setScreen('questionnaire');
  }, [resetProjectState]);

  const handleOpenProject = useCallback((projectId, options = {}) => {
    if (!projectId) {
      return;
    }

    const project = projects.find(item => item.id === projectId);
    if (!project) {
      return;
    }

    const projectAnswers = project.answers || {};
    const derivedQuestions = questions.filter(q => shouldShowQuestion(q, projectAnswers));
    const derivedAnalysis = resolveProjectAnalysis(
      project,
      (a) => analyzeAnswers(a, rules, riskLevelRules, riskWeights)
    );
    const {
      totalMandatoryQuestions: totalQuestions,
      answeredMandatoryQuestions: answeredQuestionsCount
    } = computeMandatoryProgress(derivedQuestions, projectAnswers);
    // Reprise d'un projet : on ramène le porteur sur la première question réellement due à son
    // stade, pas sur la première question obligatoire toutes phases confondues.
    const missingMandatory = getMissingMandatoryQuestions(derivedQuestions, projectAnswers);
    const rawIndex = typeof project.lastQuestionIndex === 'number' ? project.lastQuestionIndex : 0;
    const sanitizedIndex = totalQuestions > 0 ? Math.min(Math.max(rawIndex, 0), totalQuestions - 1) : 0;
    const firstMissingId = missingMandatory[0]?.id;
    const missingIndex = firstMissingId
      ? derivedQuestions.findIndex(question => question.id === firstMissingId)
      : -1;
    const isResumableProject = isProjectOpenForEditing(project);
    const startingIndex = missingIndex >= 0 ? missingIndex : isResumableProject ? sanitizedIndex : 0;

    openedProjectAnswersRef.current = projectAnswers;
    setAnswers(projectAnswers);
    setAnalysis(derivedAnalysis);
    setCurrentQuestionIndex(startingIndex);
    setValidationError(null);
    setActiveProjectId(project.id);

    setProjects(prevProjects => prevProjects.map(entry => {
      if (entry.id !== project.id) {
        return entry;
      }

      return {
        ...entry,
        analysis: derivedAnalysis,
        totalQuestions,
        answeredQuestions: Math.min(
          answeredQuestionsCount,
          totalQuestions || answeredQuestionsCount
        ),
        lastQuestionIndex: sanitizedIndex
      };
    }));

    const forcedView = typeof options?.view === 'string' ? options.view : null;

    let targetScreen = null;
    if (forcedView === 'synthesis' || forcedView === 'questionnaire' || forcedView === 'mandatory-summary') {
      targetScreen = forcedView;
    }

    if (!targetScreen) {
      targetScreen = project.status === 'draft' ? 'questionnaire' : 'synthesis';
    }

    setSynthesisFocusPerimeter(
      options?.focusPerimeter?.id && options?.focusPerimeter?.type
        ? {
          type: options.focusPerimeter.type,
          id: options.focusPerimeter.id,
          ...(options.focusPerimeter.message ? { message: options.focusPerimeter.message } : {})
        }
        : null
    );

    setScreen(targetScreen);
    setHasUnsavedChanges(false);
  }, [
    analyzeAnswers,
    projects,
    questions,
    resolveProjectAnalysis,
    setHasUnsavedChanges,
    riskLevelRules,
    riskWeights,
    rules,
    shouldShowQuestion
  ]);


  const handleReintegrateProjectInCommittee = useCallback((projectId, committeeId) => {
    if (!projectId || !committeeId) {
      return;
    }

    const currentProject = projectsRef.current.find((project) => project?.id === projectId) || null;
    const currentComments = currentProject?.answers?.[COMPLIANCE_COMMENTS_KEY];
    const alreadyForced = Array.isArray(currentComments?.forcedCommitteeIds)
      && currentComments.forcedCommitteeIds.includes(committeeId);

    if (currentProject && !alreadyForced) {
      const committee = committeesById[committeeId];
      notifyOwnerAndCoOwners(currentProject, NOTIFICATION_TYPES.COMMITTEE_REINTEGRATION, {
        teamNames: [committee?.name || committeeId],
        view: 'synthesis'
      });
    }

    setProjects(prevProjects => prevProjects.map((project) => {
      if (!project || project.id !== projectId) {
        return project;
      }

      const answers = project.answers && typeof project.answers === 'object' ? project.answers : {};
      const rawComments = answers[COMPLIANCE_COMMENTS_KEY];
      const comments = rawComments && typeof rawComments === 'object' && !Array.isArray(rawComments)
        ? rawComments
        : {};
      const forcedCommitteeIds = Array.isArray(comments.forcedCommitteeIds)
        ? comments.forcedCommitteeIds.filter((id) => typeof id === 'string' && id.trim().length > 0)
        : [];

      const nextForcedCommitteeIds = forcedCommitteeIds.includes(committeeId)
        ? forcedCommitteeIds
        : [...forcedCommitteeIds, committeeId];

      return {
        ...project,
        answers: {
          ...answers,
          [COMPLIANCE_COMMENTS_KEY]: {
            ...comments,
            forcedCommitteeIds: nextForcedCommitteeIds
          }
        },
        lastUpdated: new Date().toISOString()
      };
    }));
  }, [committeesById, notifyOwnerAndCoOwners]);

  // Depuis la synthèse, `answers` est la copie de travail du projet ouvert : le handler ci-dessus
  // ne met à jour que `projects`, il faut donc aussi refléter le comité forcé ici pour que le
  // bloc comité apparaisse immédiatement.
  const handleReintegrateActiveProjectInCommittee = useCallback((committeeId) => {
    if (!activeProjectId || !committeeId) {
      return;
    }

    handleReintegrateProjectInCommittee(activeProjectId, committeeId);
    setAnswers((prevAnswers) => {
      const rawComments = prevAnswers?.[COMPLIANCE_COMMENTS_KEY];
      const comments = rawComments && typeof rawComments === 'object' && !Array.isArray(rawComments)
        ? rawComments
        : {};
      const forcedCommitteeIds = Array.isArray(comments.forcedCommitteeIds) ? comments.forcedCommitteeIds : [];
      if (forcedCommitteeIds.includes(committeeId)) {
        return prevAnswers;
      }
      return {
        ...prevAnswers,
        [COMPLIANCE_COMMENTS_KEY]: {
          ...comments,
          forcedCommitteeIds: [...forcedCommitteeIds, committeeId]
        }
      };
    });
  }, [activeProjectId, handleReintegrateProjectInCommittee]);

  // Le porteur sollicite un comité ouvert à la demande (cf. committeeRequests.js). La demande
  // vaut sollicitation : sur une consultation par vagues, le comité entre dans les périmètres
  // sollicités, sinon sa séance ne serait pas réservable.
  const applyCommitteeRequestAnswers = useCallback((projectId, nextAnswers) => {
    const patch = { [COMMITTEE_REQUESTS_KEY]: nextAnswers[COMMITTEE_REQUESTS_KEY] };
    if (nextAnswers[STAGED_CONSULTATION_KEY] !== undefined) {
      patch[STAGED_CONSULTATION_KEY] = nextAnswers[STAGED_CONSULTATION_KEY];
    }

    setAnswers((prevAnswers) => ({ ...prevAnswers, ...patch }));
    setHasUnsavedChanges(true);
    setProjects((prevProjects) => prevProjects.map((entry) => (
      entry?.id === projectId
        ? { ...entry, answers: { ...entry.answers, ...patch }, lastUpdated: new Date().toISOString() }
        : entry
    )));
  }, [setHasUnsavedChanges]);

  const handleRequestCommittee = useCallback((committeeId) => {
    const project = projectsRef.current.find((entry) => entry?.id === activeProjectId);
    if (!project || !committeeId || project.status !== 'submitted' || !canManageProject(project)) {
      return null;
    }

    const projectAnswers = project.answers && typeof project.answers === 'object' ? project.answers : {};
    const analysisTeamIds = Array.isArray(project.analysis?.teams) ? project.analysis.teams : [];
    const isRequestable = getRequestableValidationCommittees(validationCommitteeConfig, {
      answers: projectAnswers,
      analysis: project.analysis || {},
      relevantTeams: teams.filter((team) => team?.id && analysisTeamIds.includes(team.id)),
      forcedCommitteeIds: getForcedCommitteeIds(projectAnswers)
    }).some((committee) => committee.id === committeeId);
    if (!isRequestable) {
      return null;
    }

    const requestedAnswers = withCommitteeRequested(projectAnswers, committeeId, { by: currentUserEmail });
    const nextAnswers = withPerimetersSolicited(requestedAnswers, {
      keys: [buildPerimeterKey(PERIMETER_TYPE_COMMITTEE, committeeId)],
      solicitableKeys: getSolicitablePerimeters(
        { ...project, answers: requestedAnswers },
        { teams, validationCommitteeConfig }
      ).map((perimeter) => perimeter.key),
      by: currentUserEmail
    });

    applyCommitteeRequestAnswers(project.id, nextAnswers);
    return nextAnswers;
  }, [
    activeProjectId,
    applyCommitteeRequestAnswers,
    canManageProject,
    currentUserEmail,
    teams,
    validationCommitteeConfig
  ]);

  // Retirer la demande libère les passages à venir du projet dans ce comité — sauf si le comité
  // reste déclenché autrement (critères automatiques, réintégration par un expert) : le passage
  // garde alors tout son sens.
  const handleWithdrawCommitteeRequest = useCallback(async (committeeId) => {
    const project = projectsRef.current.find((entry) => entry?.id === activeProjectId);
    if (!project || !committeeId || !canManageProject(project) || !isCommitteeRequested(project.answers, committeeId)) {
      return null;
    }

    const projectAnswers = project.answers && typeof project.answers === 'object' ? project.answers : {};
    const nextAnswers = withCommitteeRequestWithdrawn(projectAnswers, committeeId);
    const stillTriggered = getSolicitablePerimeters(
      { ...project, answers: nextAnswers },
      { teams, validationCommitteeConfig }
    ).some((perimeter) => perimeter.key === buildPerimeterKey(PERIMETER_TYPE_COMMITTEE, committeeId));

    if (!stillTriggered) {
      await releaseProjectCommitteePassages(project.id, committeeId);
    }
    applyCommitteeRequestAnswers(project.id, nextAnswers);
    return nextAnswers;
  }, [
    activeProjectId,
    applyCommitteeRequestAnswers,
    canManageProject,
    releaseProjectCommitteePassages,
    teams,
    validationCommitteeConfig
  ]);

  const trashResponseOptions = useMemo(() => ({
    contactsByTeamId: (Array.isArray(teams) ? teams : []).reduce((acc, team) => {
      if (team?.id) {
        acc[team.id] = normalizeTeamContacts(team);
      }
      return acc;
    }, {}),
    emailsByCommitteeId: normalizeValidationCommitteeConfig(validationCommitteeConfig).committees.reduce((acc, committee) => {
      if (committee?.id) {
        acc[committee.id] = Array.isArray(committee.emails) ? committee.emails : [];
      }
      return acc;
    }, {})
  }), [teams, validationCommitteeConfig]);

  const persistProjectAnswersPatch = useCallback((targetProject, nextAnswers) => {
    const updatedProject = {
      ...targetProject,
      answers: nextAnswers,
      lastUpdated: new Date().toISOString()
    };

    setProjects(prevProjects => prevProjects.map(project => (
      project.id === targetProject.id ? updatedProject : project
    )));

    const expectedRowVersion = typeof updatedProject.rowVersion === 'number' ? updatedProject.rowVersion : undefined;
    autosaveQueueRef.current?.enqueue({ project: updatedProject, expectedRowVersion });
    return updatedProject;
  }, []);

  // Écrit un ou plusieurs marqueurs de niveau projet (réunion demandée, standby…) sur n'importe
  // quel projet, actif ou non. Le projet actif est aussi mis à jour dans `answers`, sinon la
  // synchronisation suivante réécrirait l'ancienne valeur.
  const applyProjectAnswersPatch = useCallback((projectId, patch) => {
    const targetProject = projectsRef.current.find((entry) => entry?.id === projectId);
    if (!targetProject || !patch || typeof patch !== 'object') {
      return null;
    }
    const now = new Date().toISOString();
    const updatedProject = {
      ...targetProject,
      answers: { ...(targetProject.answers || {}), ...patch },
      lastUpdated: now
    };
    setProjects((prevProjects) => prevProjects.map((entry) => (
      entry?.id === projectId
        ? { ...entry, answers: { ...(entry.answers || {}), ...patch }, lastUpdated: now }
        : entry
    )));
    if (projectId === activeProjectId) {
      setAnswers((prevAnswers) => ({ ...(prevAnswers || {}), ...patch }));
      setHasUnsavedChanges(true);
    } else {
      const expectedRowVersion = typeof updatedProject.rowVersion === 'number' ? updatedProject.rowVersion : undefined;
      autosaveQueueRef.current?.enqueue({ project: updatedProject, expectedRowVersion });
    }
    return updatedProject;
  }, [activeProjectId, setHasUnsavedChanges]);

  const getProjectExpertTeams = useCallback((project) => {
    const analysisTeamIds = Array.isArray(project?.analysis?.teams) ? project.analysis.teams : [];
    return (Array.isArray(teams) ? teams : []).filter((team) => team?.id && analysisTeamIds.includes(team.id));
  }, [teams]);

  const isContactOfTeam = useCallback((team, email) => Boolean(email) && normalizeTeamContacts(team)
    .some((contact) => normalizeEmail(contact) === email), []);

  // Comités de validation déclenchés sur le projet et déjà sollicités (pas ceux qu'une
  // consultation par vagues garde pour plus tard) : leurs membres sont des experts du projet.
  const getProjectMeetingCommittees = useCallback((project) => {
    const deferredKeys = new Set(
      getDeferredPerimeters(project, { teams, validationCommitteeConfig }).map((perimeter) => perimeter.key)
    );
    return getSolicitablePerimeters(project, { teams, validationCommitteeConfig })
      .filter((perimeter) => perimeter.type === PERIMETER_TYPE_COMMITTEE && !deferredKeys.has(perimeter.key))
      .map((perimeter) => perimeter.committee)
      .filter((committee) => committee?.id);
  }, [teams, validationCommitteeConfig]);

  const isMemberOfCommittee = useCallback((committee, email) => Boolean(email)
    && listCommitteeParticipants(committee).some((participant) => participant.email === email), []);

  // « Réunion demandée » (meetingRequests.js). L'expert (contact d'une équipe ou membre d'un
  // comité) qui la demande bascule lui-même dans l'état ; les experts des autres équipes du
  // projet — sauf celles validées automatiquement, où personne n'écrira jamais, et celles que la
  // consultation par vagues n'a pas encore sollicitées — et les membres des comités déclenchés
  // reçoivent un mail avec deux boutons de réponse. Le porteur est prévenu à l'ouverture de la
  // demande, une seule fois.
  const handleRequestMeeting = useCallback(({ teamId = '', committeeId = '' } = {}) => {
    const project = projectsRef.current.find((entry) => entry?.id === activeProjectId);
    if (!project || project.status !== 'submitted' || isProjectTrashed(project) || isSimulatedSession) {
      return null;
    }
    const projectTeams = getProjectExpertTeams(project);
    const projectCommittees = getProjectMeetingCommittees(project);
    const team = teamId ? projectTeams.find((entry) => entry.id === teamId) : null;
    const committee = !team && committeeId ? projectCommittees.find((entry) => entry.id === committeeId) : null;
    const isAllowed = team
      ? isContactOfTeam(team, currentUserEmail) || isCurrentUserAdmin
      : Boolean(committee) && (isMemberOfCommittee(committee, currentUserEmail) || isCurrentUserAdmin);
    if (!isAllowed) {
      return null;
    }
    const requesterPerimeterName = team
      ? resolveLocalizedText(team.name, DEFAULT_LANGUAGE)
      : committee.name;

    const projectAnswers = project.answers || {};
    const wasOpen = isMeetingRequestOpen(projectAnswers);
    const alreadyNotified = new Set(wasOpen ? getMeetingRequest(projectAnswers)?.notified || [] : []);
    const deferredKeys = new Set(
      getDeferredPerimeters(project, { teams, validationCommitteeConfig }).map((perimeter) => perimeter.key)
    );
    const teamEntries = projectAnswers[COMPLIANCE_COMMENTS_KEY]?.teams || {};
    const ownerSide = new Set(normalizeRecipientList([
      project.ownerEmail,
      ...(Array.isArray(project.sharedWith) ? project.sharedWith : [])
    ]));
    // Une personne n'est informée qu'une fois, au titre du premier périmètre trouvé (ses équipes
    // d'abord) : un expert d'une équipe qui siège aussi au comité ne reçoit pas deux mails.
    const assigned = new Set([currentUserEmail, ...alreadyNotified, ...ownerSide]);
    const takeNew = (emails) => normalizeRecipientList(emails).filter((email) => {
      if (assigned.has(email)) {
        return false;
      }
      assigned.add(email);
      return true;
    });
    const teamRecipients = projectTeams
      .filter((other) => other.id !== team?.id
        && !isTeamAutoValidated(project.analysis, other.id)
        && !deferredKeys.has(buildPerimeterKey(PERIMETER_TYPE_TEAM, other.id)))
      .map((other) => ({
        perimeter: { teamId: other.id },
        name: resolveLocalizedText(other.name, DEFAULT_LANGUAGE),
        focus: { kind: FOCUS_KIND_TEAM, id: other.id },
        emails: takeNew(resolveClaimAwareRecipients(
          other,
          projectAnswers,
          getPerimeterClaim(teamEntries[other.id]),
          { profiles: userProfilesByEmail }
        ))
      }));
    const committeeRecipients = projectCommittees
      .map((other) => ({
        perimeter: { committeeId: other.id },
        name: other.name,
        focus: { kind: FOCUS_KIND_COMMITTEE, id: other.id },
        emails: takeNew(listCommitteeParticipants(other).map((participant) => participant.email))
      }));
    const recipientsByPerimeter = [...teamRecipients, ...committeeRecipients]
      .filter((entry) => entry.emails.length > 0);

    const nextAnswers = withMeetingRequested(projectAnswers, {
      by: currentUserEmail,
      teamId: team?.id || '',
      committeeId: committee?.id || '',
      notified: recipientsByPerimeter.flatMap((entry) => entry.emails)
    });
    const updatedProject = applyProjectAnswersPatch(project.id, { [MEETING_REQUESTS_KEY]: nextAnswers[MEETING_REQUESTS_KEY] });
    if (!updatedProject) {
      return null;
    }

    recipientsByPerimeter.forEach(({ perimeter, name, focus, emails }) => {
      const perimeterParams = perimeter.teamId
        ? { [MEETING_TEAM_PARAM]: perimeter.teamId }
        : { [MEETING_COMMITTEE_PARAM]: perimeter.committeeId };
      notify({
        type: NOTIFICATION_TYPES.MEETING_REQUESTED_TEAM,
        project: updatedProject,
        to: emails,
        teamNames: [name].filter(Boolean),
        view: 'synthesis',
        focus,
        actions: [
          {
            label: 'I want to be invited',
            urlParams: { [MEETING_RESPONSE_PARAM]: MEETING_ANSWER_YES, ...perimeterParams }
          },
          {
            label: 'I do not need to attend a meeting on this project',
            tone: 'secondary',
            urlParams: { [MEETING_RESPONSE_PARAM]: MEETING_ANSWER_NO, ...perimeterParams }
          }
        ]
      });
    });
    if (!wasOpen) {
      notifyOwnerAndCoOwners(updatedProject, NOTIFICATION_TYPES.MEETING_REQUESTED_OWNER, {
        view: 'synthesis',
        teamNames: [requesterPerimeterName].filter(Boolean)
      });
    }
    return nextAnswers;
  }, [
    activeProjectId,
    applyProjectAnswersPatch,
    currentUserEmail,
    getProjectExpertTeams,
    getProjectMeetingCommittees,
    isContactOfTeam,
    isCurrentUserAdmin,
    isMemberOfCommittee,
    isSimulatedSession,
    notify,
    notifyOwnerAndCoOwners,
    teams,
    userProfilesByEmail,
    validationCommitteeConfig
  ]);

  // Réponse d'un expert à une demande de réunion, depuis la synthèse ou d'un clic dans le mail.
  // Renvoie la raison d'un refus pour que l'arrivée par lien puisse l'expliquer.
  const handleRespondToMeeting = useCallback((projectId, answer, { teamId = '', committeeId = '' } = {}) => {
    const project = projectsRef.current.find((entry) => entry?.id === projectId);
    if (!project || isProjectTrashed(project) || project.status !== 'submitted') {
      return { ok: false, reason: 'unavailable' };
    }
    if (isSimulatedSession) {
      return { ok: false, reason: 'simulation' };
    }
    // Le périmètre du lien d'abord (celui au titre duquel la personne a été informée), sinon
    // n'importe lequel des siens : une équipe, puis un comité.
    const myTeams = getProjectExpertTeams(project).filter((entry) => isContactOfTeam(entry, currentUserEmail));
    const myCommittees = getProjectMeetingCommittees(project)
      .filter((entry) => isMemberOfCommittee(entry, currentUserEmail));
    const linkedTeam = teamId ? myTeams.find((entry) => entry.id === teamId) : null;
    const linkedCommittee = committeeId ? myCommittees.find((entry) => entry.id === committeeId) : null;
    const perimeter = linkedTeam
      ? { teamId: linkedTeam.id }
      : linkedCommittee
        ? { committeeId: linkedCommittee.id }
        : myTeams[0]
          ? { teamId: myTeams[0].id }
          : myCommittees[0]
            ? { committeeId: myCommittees[0].id }
            : null;
    if (!perimeter) {
      return { ok: false, reason: 'notExpert' };
    }
    if (!isMeetingRequestOpen(project.answers)) {
      return { ok: false, reason: 'closed' };
    }
    const nextAnswers = withMeetingResponse(project.answers, { email: currentUserEmail, answer, ...perimeter });
    applyProjectAnswersPatch(project.id, { [MEETING_REQUESTS_KEY]: nextAnswers[MEETING_REQUESTS_KEY] });
    return { ok: true };
  }, [
    applyProjectAnswersPatch,
    currentUserEmail,
    getProjectExpertTeams,
    getProjectMeetingCommittees,
    isContactOfTeam,
    isMemberOfCommittee,
    isSimulatedSession
  ]);

  // « Organiser une réunion avec les Experts Internes » : un fichier .ics que le porteur ouvre
  // dans Outlook (obligatoires : ceux qui ont demandé la réunion ; facultatifs : les experts
  // informés qui n'ont pas répondu). La demande est close dès que le fichier est produit ; le
  // porteur peut le télécharger à nouveau tant que la réunion n'a pas eu lieu.
  const handleOrganizeMeeting = useCallback(({ scheduledAt, durationMinutes } = {}) => {
    const project = projectsRef.current.find((entry) => entry?.id === activeProjectId);
    if (!project || !canManageProject(project) || !getMeetingRequest(project.answers)) {
      return false;
    }
    const start = new Date(scheduledAt);
    if (Number.isNaN(start.getTime())) {
      return false;
    }
    const ownerEmails = normalizeRecipientList([project.ownerEmail, ...(Array.isArray(project.sharedWith) ? project.sharedWith : [])]);
    const attendees = buildMeetingAttendees(project.answers, { exclude: [currentUserEmail] });
    const projectUrl = buildProjectUrl(project.id, 'synthesis');
    const projectName = project.projectName || t('synthesisReport.meeting.untitledProject');
    const subject = t('synthesisReport.meeting.ics.subject', { project: projectName });
    const description = t('synthesisReport.meeting.ics.description', { project: projectName, url: projectUrl });
    const ics = buildMeetingIcs({
      uid: `meeting-${project.id}-${getMeetingRequest(project.answers)?.requestedAt || Date.now()}@project-navigator`,
      organizerEmail: currentUserEmail,
      organizerName: currentUserDisplayName,
      required: [...attendees.required, ...ownerEmails.filter((email) => email !== currentUserEmail)],
      optional: attendees.optional,
      subject,
      description,
      htmlDescription: `<p>${escapeHtml(t('synthesisReport.meeting.ics.htmlIntro', { project: projectName }))}</p>`
        + (projectUrl ? `<p><a href="${escapeHtml(projectUrl)}">${escapeHtml(t('synthesisReport.meeting.ics.projectLink'))}</a></p>` : ''),
      url: projectUrl,
      start,
      durationMinutes
    });
    if (!ics || typeof document === 'undefined') {
      return false;
    }
    try {
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const href = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = href;
      link.download = 'reunion-experts.ics';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (error) {
      console.warn('[Réunion] Invitation impossible à produire :', error);
      return false;
    }
    if (typeof window !== 'undefined') {
      window.__cnLastMeetingInvitation = ics;
    }
    if (isMeetingRequestOpen(project.answers) && !isSimulatedSession) {
      const nextAnswers = withMeetingOrganized(project.answers, {
        by: currentUserEmail,
        scheduledAt: start.toISOString(),
        durationMinutes
      });
      applyProjectAnswersPatch(project.id, { [MEETING_REQUESTS_KEY]: nextAnswers[MEETING_REQUESTS_KEY] });
    }
    return true;
  }, [
    activeProjectId,
    applyProjectAnswersPatch,
    buildProjectUrl,
    canManageProject,
    currentUserDisplayName,
    currentUserEmail,
    isSimulatedSession,
    t
  ]);

  // Tous les experts du projet : les équipes sollicitées (pas celles validées automatiquement ni
  // celles qu'une consultation par vagues n'a pas encore sollicitées), avec leur routage par
  // membre et leurs absences, plus les membres des comités déclenchés. Le porteur et ses
  // co-porteurs n'en font pas partie.
  const notifyProjectExperts = useCallback((project, type, options = {}) => {
    if (!project) {
      return [];
    }
    const deferredKeys = new Set(
      getDeferredPerimeters(project, { teams, validationCommitteeConfig }).map((perimeter) => perimeter.key)
    );
    const perimeters = getSolicitablePerimeters(project, { teams, validationCommitteeConfig })
      .filter((perimeter) => !deferredKeys.has(perimeter.key));
    const recipients = perimeters.flatMap((perimeter) => (perimeter.type === PERIMETER_TYPE_TEAM
      ? resolveTeamMailRecipients(perimeter.team, project.answers || {})
      : (Array.isArray(perimeter.committee?.emails) ? perimeter.committee.emails : [])));
    const ownerSide = new Set(normalizeRecipientList([
      project.ownerEmail,
      ...(Array.isArray(project.sharedWith) ? project.sharedWith : [])
    ]));
    const to = normalizeRecipientList(recipients).filter((email) => !ownerSide.has(email));
    if (to.length === 0) {
      return [];
    }
    return notify({
      type,
      project,
      to,
      view: 'synthesis',
      teamNames: perimeters.map((perimeter) => (perimeter.type === PERIMETER_TYPE_TEAM
        ? resolveLocalizedText(perimeter.team?.name, DEFAULT_LANGUAGE)
        : perimeter.committee?.name)).filter(Boolean),
      ...options
    });
  }, [notify, resolveTeamMailRecipients, teams, validationCommitteeConfig]);

  // Standby / annulation déclarés par le porteur (projectHold.js), à tout moment après l'envoi.
  // Tous les experts du projet sont prévenus ; une annulation libère aussi les passages en comité
  // à venir, comme une mise à la corbeille.
  const handleSetProjectHold = useCallback(async (projectId, state, note = '') => {
    const project = projectsRef.current.find((entry) => entry?.id === projectId);
    if (!project || project.status !== 'submitted' || isProjectTrashed(project)
      || !canManageProject(project) || isSimulatedSession
      || (state !== PROJECT_HOLD_STANDBY && state !== PROJECT_HOLD_CANCELLED)) {
      return false;
    }
    const nextAnswers = withProjectHold(project.answers, { state, by: currentUserEmail, note });
    const updatedProject = applyProjectAnswersPatch(project.id, { [PROJECT_HOLD_KEY]: nextAnswers[PROJECT_HOLD_KEY] });
    if (!updatedProject) {
      return false;
    }
    notifyProjectExperts(updatedProject, state === PROJECT_HOLD_CANCELLED
      ? NOTIFICATION_TYPES.PROJECT_CANCELLED_BY_OWNER_TEAM
      : NOTIFICATION_TYPES.PROJECT_ON_HOLD_TEAM, { excerpt: note });
    if (state === PROJECT_HOLD_CANCELLED) {
      await releaseProjectCommitteePassages(project.id);
    }
    return true;
  }, [
    applyProjectAnswersPatch,
    canManageProject,
    currentUserEmail,
    isSimulatedSession,
    notifyProjectExperts,
    releaseProjectCommitteePassages
  ]);

  // Réactiver un projet en standby, annulé, ou considéré comme abandonné faute de réponse à la
  // relance : la réactivation vaut aussi confirmation d'activité. Les experts sont prévenus
  // seulement si le projet était sorti de leur circuit.
  const handleResumeProject = useCallback((projectId) => {
    const project = projectsRef.current.find((entry) => entry?.id === projectId);
    if (!project || project.status !== 'submitted' || isProjectTrashed(project)
      || !canManageProject(project) || isSimulatedSession) {
      return false;
    }
    const wasOutOfCircuit = getProjectLifecycleState(project) !== PROJECT_LIFECYCLE_ACTIVE;
    const resumed = withProjectResumed(project.answers, { by: currentUserEmail });
    const confirmed = withActivityConfirmed(resumed, { by: currentUserEmail });
    const patch = { [ACTIVITY_CHECK_KEY]: confirmed[ACTIVITY_CHECK_KEY] };
    if (resumed[PROJECT_HOLD_KEY] !== undefined) {
      patch[PROJECT_HOLD_KEY] = resumed[PROJECT_HOLD_KEY];
    }
    const updatedProject = applyProjectAnswersPatch(project.id, patch);
    if (updatedProject && wasOutOfCircuit) {
      notifyProjectExperts(updatedProject, NOTIFICATION_TYPES.PROJECT_RESUMED_TEAM);
    }
    return Boolean(updatedProject);
  }, [applyProjectAnswersPatch, canManageProject, currentUserEmail, isSimulatedSession, notifyProjectExperts]);

  // « Mon projet est toujours en cours » : depuis le mail de relance ou depuis l'application.
  const handleConfirmProjectActivity = useCallback((projectId) => {
    const project = projectsRef.current.find((entry) => entry?.id === projectId);
    if (!project || project.status !== 'submitted' || isProjectTrashed(project)) {
      return { ok: false, reason: 'unavailable' };
    }
    if (isSimulatedSession) {
      return { ok: false, reason: 'simulation' };
    }
    if (!canManageProject(project)) {
      return { ok: false, reason: 'notOwner' };
    }
    if (isProjectOnHold(project)) {
      return { ok: false, reason: 'onHold' };
    }
    return handleResumeProject(projectId) ? { ok: true } : { ok: false, reason: 'unavailable' };
  }, [canManageProject, handleResumeProject, isSimulatedSession]);

  // Relance d'inactivité (projectHold.js). En mode SharePoint, c'est un flux Power Automate
  // planifié qui l'envoie (CN_ProjectActivity, projectActivitySync.js) : l'application ne fait
  // que tenir la liste à jour et recopier dans le projet la date de relance écrite par le flux.
  // Hors SharePoint — ou tant que la liste ne peut pas être lue —, la passe tourne dans la
  // session de quiconque ouvre l'application et touche au projet : porteur, co-porteur, expert
  // d'une équipe du projet, puisque le porteur inactif est justement celui qui ne l'ouvre pas.
  // Pas un administrateur à ce seul titre : sa session écrirait dans tous les projets à la fois.
  // La date de relance, écrite avant l'envoi, rend la passe idempotente.
  const activityReminderActions = useMemo(() => [
    {
      label: 'My project is still in progress',
      urlParams: { [PROJECT_ACTIVITY_PARAM]: PROJECT_ACTIVITY_CONFIRM }
    },
    { label: 'Put it on standby or cancel it', tone: 'secondary' }
  ], []);
  const isActivityReminderSessionReady = isHydrated && !isSimulatedSession && !isOnboardingActive
    && Boolean(currentUserEmail)
    && ['local-only', 'synced', 'partial'].includes(sharePointSync.state);
  const isProjectActivityConcerned = useCallback((project) => canManageProject(project)
    || getProjectExpertTeams(project).some((team) => isContactOfTeam(team, currentUserEmail)),
  [canManageProject, currentUserEmail, getProjectExpertTeams, isContactOfTeam]);
  const isProjectValidatedForActivity = useCallback(
    (project) => computeProjectValidationStatus(project, { teams, validationCommitteeConfig }).status === 'validated',
    [teams, validationCommitteeConfig]
  );

  const activityReminderSentRef = useRef(new Set());
  useEffect(() => {
    if (!isActivityReminderSessionReady || projectActivityRecords !== null) {
      return;
    }
    const now = Date.now();
    liveProjects.forEach((project) => {
      if (!project?.id || activityReminderSentRef.current.has(project.id) || !isProjectActivityConcerned(project)) {
        return;
      }
      if (!isActivityReminderDue(project, { now, isValidated: isProjectValidatedForActivity(project) })) {
        return;
      }
      activityReminderSentRef.current.add(project.id);
      const nextAnswers = withActivityReminderSent(project.answers, { at: new Date(now).toISOString() });
      const updatedProject = applyProjectAnswersPatch(project.id, { [ACTIVITY_CHECK_KEY]: nextAnswers[ACTIVITY_CHECK_KEY] });
      if (!updatedProject) {
        return;
      }
      notifyOwnerAndCoOwners(updatedProject, NOTIFICATION_TYPES.PROJECT_ACTIVITY_CHECK_OWNER, {
        view: 'synthesis',
        includeActor: true,
        actions: activityReminderActions
      });
    });
  }, [
    activityReminderActions,
    applyProjectAnswersPatch,
    isActivityReminderSessionReady,
    isProjectActivityConcerned,
    isProjectValidatedForActivity,
    liveProjects,
    notifyOwnerAndCoOwners,
    projectActivityRecords
  ]);

  // Le mail que le flux déposera tel quel dans CN_NotificationsQueue : préparé ici, parce que
  // seule l'application sait le rédiger. Sans date ni auteur, puisqu'il part plus tard.
  const buildActivityReminderMail = useCallback((project) => {
    const recipients = buildOwnerNotificationRecipients(project);
    const view = 'synthesis';
    const notification = buildNotification({
      type: NOTIFICATION_TYPES.PROJECT_ACTIVITY_CHECK_OWNER,
      projectName: project.projectName,
      projectId: project.id,
      actorName: 'Project Navigator',
      actorEmail: '',
      ownerEmail: project.ownerEmail,
      appUrl: buildNotificationUrl(project.id, view),
      occurredAt: '',
      actions: activityReminderActions.map((action) => ({
        label: action.label,
        tone: action.tone || 'primary',
        url: buildNotificationUrl(project.id, view, undefined, action.urlParams || {})
      }))
    });
    return { ...recipients, subject: notification.subject, body: notification.body, notificationType: notification.actionType };
  }, [activityReminderActions, buildNotificationUrl, buildOwnerNotificationRecipients]);

  // Synchronisation de CN_ProjectActivity : seules les lignes qui ont changé sont écrites, et
  // seulement par une session concernée par le projet (pas un administrateur à ce seul titre).
  useEffect(() => {
    const queue = projectActivityQueueRef.current;
    if (!queue || !isActivityReminderSessionReady || projectActivityRecords === null) {
      return;
    }
    const rows = projects
      .filter((project) => project?.id && project.status === 'submitted' && !project.isDemo)
      .filter((project) => isProjectActivityConcerned(project))
      .map((project) => {
        const isTracked = isEligibleForActivityCheck(project, {
          isTrashed: isProjectTrashed(project),
          isValidated: isProjectValidatedForActivity(project)
        });
        const recipients = buildOwnerNotificationRecipients(project);
        return { project, isTracked, recipients };
      });
    const candidates = rows.map(({ project, isTracked, recipients }) => buildProjectActivityRow({
      project,
      isTracked,
      to: recipients.to,
      cc: recipients.cc
    }));
    const changedIds = new Set(selectProjectActivityRowsToSync(candidates, projectActivityRecords).map((row) => row.projectId));
    rows
      .filter(({ project }) => changedIds.has(project.id))
      .forEach(({ project, isTracked }) => {
        const mail = buildActivityReminderMail(project);
        queue.enqueue(buildProjectActivityRow({ project, isTracked, ...mail }));
      });
  }, [
    buildActivityReminderMail,
    buildOwnerNotificationRecipients,
    isActivityReminderSessionReady,
    isProjectActivityConcerned,
    isProjectValidatedForActivity,
    projectActivityRecords,
    projects
  ]);

  // La relance envoyée par le flux est recopiée dans le marqueur du projet : c'est lui que
  // lisent l'abandon à J+15, les badges et l'onglet « Abandonnés / en standby ».
  const adoptedActivityReminderRef = useRef(new Map());
  useEffect(() => {
    if (!isActivityReminderSessionReady || !projectActivityRecords) {
      return;
    }
    liveProjects.forEach((project) => {
      const at = getReminderSentAtToAdopt(project, projectActivityRecords[project?.id]);
      if (!at || adoptedActivityReminderRef.current.get(project.id) === at || !isProjectActivityConcerned(project)) {
        return;
      }
      adoptedActivityReminderRef.current.set(project.id, at);
      const nextAnswers = withActivityReminderSent(project.answers, { at });
      applyProjectAnswersPatch(project.id, { [ACTIVITY_CHECK_KEY]: nextAnswers[ACTIVITY_CHECK_KEY] });
    });
  }, [applyProjectAnswersPatch, isActivityReminderSessionReady, isProjectActivityConcerned, liveProjects, projectActivityRecords]);

  // Supprimer un projet le met à la corbeille (voir `projectTrash.js`) : la ligne reste, marquée,
  // et sort de toutes les listes et files compliance. Un projet encore `submitted` garde son
  // statut, pour qu'une restauration le remette exactement où il était.
  const handleDeleteProject = useCallback((projectId) => {
    if (!projectId) {
      return;
    }

    const targetProject = projectsRef.current.find((project) => project?.id === projectId);
    if (!targetProject || isProjectTrashed(targetProject)) {
      return;
    }

    if (targetProject.status !== 'draft' && !canManageProject(targetProject)) {
      return;
    }

    persistProjectAnswersPatch(targetProject, withProjectTrashed(targetProject.answers, { by: currentUserEmail }));
    setActiveProjectId(prev => (prev === projectId ? null : prev));
    releaseProjectCommitteePassages(projectId);
  }, [canManageProject, currentUserEmail, persistProjectAnswersPatch, releaseProjectCommitteePassages]);

  // La console d'administration voit toute la corbeille, y compris les projets que leur porteur
  // en a déjà retirés parce qu'un expert y avait répondu (« Abandonnés »).
  const isRecoverableFromTrash = useCallback(
    (project) => (isAdminConsole ? isProjectTrashed(project) : isProjectInOwnerTrash(project)),
    [isAdminConsole]
  );

  const handleRestoreProject = useCallback((projectId) => {
    const targetProject = projectsRef.current.find((project) => project?.id === projectId);
    if (!targetProject || !isRecoverableFromTrash(targetProject)) {
      return;
    }

    if (targetProject.status !== 'draft' && !canManageProject(targetProject)) {
      return;
    }

    persistProjectAnswersPatch(targetProject, withProjectRestored(targetProject.answers));
  }, [canManageProject, isRecoverableFromTrash, persistProjectAnswersPatch]);

  // Suppression définitive depuis la corbeille. Tant qu'aucun expert n'a répondu, c'est une
  // suppression réelle et persistée (sans appel serveur, le projet réapparaîtrait au prochain
  // rechargement en mode SharePoint, le serveur faisant autorité à l'hydratation). Dès qu'un
  // expert a donné une réponse ou un avis, ce travail n'appartient plus au seul porteur : le
  // projet quitte sa corbeille mais reste visible des experts, dans « Abandonnés ».
  const handlePermanentlyDeleteProject = useCallback((projectId) => {
    const targetProject = projectsRef.current.find((project) => project?.id === projectId);
    if (!targetProject || !isRecoverableFromTrash(targetProject)) {
      return;
    }

    if (targetProject.status !== 'draft' && !canManageProject(targetProject)) {
      return;
    }

    if (!isAdminConsole && !canPermanentlyDeleteProject(targetProject, trashResponseOptions)) {
      persistProjectAnswersPatch(targetProject, withProjectPurgedByOwner(targetProject.answers, { by: currentUserEmail }));
      return;
    }

    setProjects(prevProjects => prevProjects.filter(project => project.id !== projectId));
    setActiveProjectId(prev => (prev === projectId ? null : prev));

    autosaveQueueRef.current?.enqueue({ project: targetProject, action: 'delete' });
    // Données satellites (membres, commentaires compliance, post-its de la vitrine) : des lignes
    // séparées, indexées par ProjectId dans des listes à part — supprimer le projet ne les
    // efface pas automatiquement côté serveur, elles resteraient orphelines sans ce nettoyage
    // explicite.
    projectMembersQueueRef.current?.enqueue({ action: 'removeAllForProject', projectId });
    complianceCommentsQueueRef.current?.enqueue({ action: 'removeAllForProject', projectId });
    stickyNotesQueueRef.current?.enqueue({ action: 'removeAllForProject', projectId });
    filesIndexQueueRef.current?.enqueue({ projectId });
  }, [canManageProject, currentUserEmail, isAdminConsole, isRecoverableFromTrash, persistProjectAnswersPatch, trashResponseOptions]);

  const handleToggleProjectVisibility = useCallback((projectId) => {
    if (!projectId) {
      return;
    }

    const targetProject = projects.find((project) => project?.id === projectId);
    if (!targetProject || targetProject.status !== 'submitted' || !canSetProjectVisibility(targetProject)) {
      return;
    }

    const isCurrentlyPublic = targetProject.answers?.[PUBLIC_VISIBILITY_KEY] === true;
    const updatedProject = {
      ...targetProject,
      answers: {
        ...(targetProject.answers || {}),
        [PUBLIC_VISIBILITY_KEY]: !isCurrentlyPublic
      },
      lastUpdated: new Date().toISOString()
    };

    setProjects(prevProjects => prevProjects.map(project => (
      project.id === projectId ? updatedProject : project
    )));

    const expectedRowVersion = typeof updatedProject.rowVersion === 'number' ? updatedProject.rowVersion : undefined;
    autosaveQueueRef.current?.enqueue({
      project: updatedProject,
      expectedRowVersion
    });
  }, [canSetProjectVisibility, projects]);

  const handleDuplicateProject = useCallback((projectId) => {
    if (!projectId) {
      return null;
    }

    // Identifiant et nom sont calculés ici pour pouvoir être rendus à l’appelant :
    // l’updater de setProjects s’exécute pendant le rendu, trop tard pour en lire le résultat.
    const knownProjects = projectsRef.current || [];
    const source = knownProjects.find(project => project?.id === projectId);
    if (!source) {
      return null;
    }

    const duplicateId = `project-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const baseName = typeof source.projectName === 'string' && source.projectName.trim().length > 0
      ? source.projectName.trim()
      : t('home.projectNameFallback');
    const nameWithoutCopyPrefix = baseName.replace(/^\[Copie\]\s*/i, '').trim();
    const duplicateName = `[Copie] ${nameWithoutCopyPrefix.length > 0 ? nameWithoutCopyPrefix : baseName}`;

    setProjects(prevProjects => {
      const sourceProject = prevProjects.find(project => project.id === projectId);
      if (!sourceProject) {
        return prevProjects;
      }

      const answersClone = sourceProject.answers && typeof sourceProject.answers === 'object'
        ? JSON.parse(JSON.stringify(sourceProject.answers))
        : {};

      // Un projet dupliqué est un nouveau projet à évaluer : les échanges/décisions des
      // experts et comités de conformité, ainsi que la visibilité publique de la vitrine
      // du projet source, ne doivent pas être hérités (les post-its, eux, ne le sont déjà
      // pas : ils sont chargés par id de projet réel, jamais copiés).
      delete answersClone[COMPLIANCE_COMMENTS_KEY];
      delete answersClone[PUBLIC_VISIBILITY_KEY];

      if (currentUserDisplayName) {
        answersClone.teamLead = currentUserDisplayName;
      }

      const relevantQuestions = questions.filter(question => shouldShowQuestion(question, answersClone));
      const {
        totalMandatoryQuestions: derivedTotalQuestions,
        answeredMandatoryQuestions: derivedAnsweredQuestions
      } = computeMandatoryProgress(relevantQuestions, answersClone);
      const totalQuestions = derivedTotalQuestions > 0
        ? derivedTotalQuestions
        : typeof sourceProject.totalQuestions === 'number' && sourceProject.totalQuestions > 0
          ? sourceProject.totalQuestions
          : 0;

      const answeredQuestionsCount = derivedTotalQuestions > 0
        ? derivedAnsweredQuestions
        : typeof sourceProject.answeredQuestions === 'number'
          ? Math.min(sourceProject.answeredQuestions, totalQuestions || sourceProject.answeredQuestions)
          : 0;

      const computedAnalysis = Object.keys(answersClone).length > 0
        ? analyzeAnswers(answersClone, rules, riskLevelRules, riskWeights)
        : null;

      const duplicateEntry = {
        id: duplicateId,
        projectName: duplicateName,
        answers: answersClone,
        analysis: computedAnalysis,
        status: 'draft',
        lastUpdated: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        lastQuestionIndex: 0,
        totalQuestions,
        answeredQuestions: Math.min(answeredQuestionsCount, totalQuestions || answeredQuestionsCount),
        ownerEmail: currentUserEmail || '',
        sharedWith: []
      };

      return [duplicateEntry, ...prevProjects];
    });

    return { id: duplicateId, projectName: duplicateName };
  }, [
    analyzeAnswers,
    currentUserDisplayName,
    currentUserEmail,
    questions,
    riskLevelRules,
    riskWeights,
    rules,
    shouldShowQuestion,
    t
  ]);

  const openProjectShowcase = useCallback((context = {}) => {
    const {
      projectId = null,
      projectName: providedProjectName,
      status: providedStatus,
      answers: providedAnswers,
      analysis: providedAnalysis,
      relevantTeams: providedRelevantTeams,
      questions: providedQuestions,
      timelineDetails: providedTimelineDetails
    } = context || {};

    const project = projectId ? projects.find(item => item.id === projectId) : null;
    const answersSource = providedAnswers || project?.answers || {};
    const visibleQuestions = Array.isArray(providedQuestions) && providedQuestions.length > 0
      ? providedQuestions
      : questions.filter(question => shouldShowQuestion(question, answersSource));
    const computedAnalysis = providedAnalysis
      || (project && !providedAnswers
        ? resolveProjectAnalysis(project, (a) => analyzeAnswers(a, rules, riskLevelRules, riskWeights))
        : (Object.keys(answersSource).length > 0
          ? analyzeAnswers(answersSource, rules, riskLevelRules, riskWeights)
          : null));
    const relevantTeamsList = Array.isArray(providedRelevantTeams) && providedRelevantTeams.length > 0
      ? providedRelevantTeams
      : teams.filter(team => (computedAnalysis?.teams || []).includes(team.id));
    const timelineDetailsList = Array.isArray(providedTimelineDetails)
      ? providedTimelineDetails
      : computedAnalysis?.timeline?.details || [];

    const normalizedProjectName = typeof providedProjectName === 'string' && providedProjectName.trim().length > 0
      ? providedProjectName.trim()
      : (typeof project?.projectName === 'string' && project.projectName.trim().length > 0
        ? project.projectName.trim()
        : extractProjectName(answersSource, questions));

    const resolvedProjectName = normalizedProjectName && normalizedProjectName.length > 0
      ? normalizedProjectName
      : t('home.projectNameFallback');
    const resolvedStatus = providedStatus || project?.status || 'draft';

    const {
      totalMandatoryQuestions: totalQuestions,
      answeredMandatoryQuestions: answeredQuestionsCount
    } = computeMandatoryProgress(visibleQuestions, answersSource);

    const hasShowcaseIncompleteAnswers = visibleQuestions.length > 0
      ? getMissingMandatoryQuestions(visibleQuestions, answersSource).length > 0
      : Object.keys(answersSource).length === 0;


    if (projectId) {
      setProjects(prevProjects => prevProjects.map(entry => {
        if (entry.id !== projectId) {
          return entry;
        }

        return {
          ...entry,
          analysis: computedAnalysis,
          totalQuestions,
          answeredQuestions: Math.min(
            answeredQuestionsCount,
            totalQuestions || answeredQuestionsCount
          )
        };
      }));
    }

    const pendingShowcaseMode = pendingShowcaseDisplayModeRef.current;
    const resolvedShowcaseMode = resolveShowcaseDisplayMode(pendingShowcaseMode) || 'full';
    const pendingSharedView = Boolean(pendingShowcaseSharedRef.current);
    const pendingComments = Boolean(pendingShowcaseCommentsRef.current);
    const pendingAnnotationVisibility = pendingShowcaseAnnotationVisibilityRef.current === 'mine' ? 'mine' : 'all';
    const resolvedDisplayModeLock = pendingSharedView
      ? resolvedShowcaseMode
      : resolvedShowcaseMode === 'light'
        ? 'light'
        : null;

    pendingShowcaseDisplayModeRef.current = null;
    pendingShowcaseSharedRef.current = false;
    pendingShowcaseCommentsRef.current = false;
    pendingShowcaseAnnotationVisibilityRef.current = 'all';
    setShowcaseDisplayMode(resolvedShowcaseMode);
    setShowcaseDisplayModeLock(resolvedDisplayModeLock);
    setIsShowcaseSharedView(pendingSharedView);
    setShowcaseCommentsEnabled(pendingComments);
    setShowcaseAnnotationVisibilityMode(pendingAnnotationVisibility);

    showcaseOpenedAnswersRef.current = project && project.answers === answersSource ? answersSource : null;
    setShowcaseProjectContext({
      projectId: projectId || null,
      projectName: resolvedProjectName,
      status: resolvedStatus,
      answers: answersSource,
      analysis: computedAnalysis,
      relevantTeams: relevantTeamsList,
      questions: visibleQuestions.length > 0 ? visibleQuestions : questions,
      timelineDetails: timelineDetailsList,
      hasIncompleteAnswers: hasShowcaseIncompleteAnswers
    });
    previousScreenRef.current = screen;
    setScreen('showcase');
  }, [
    analyzeAnswers,
    projects,
    questions,
    resolveProjectAnalysis,
    riskLevelRules,
    riskWeights,
    rules,
    screen,
    shouldShowQuestion,
    t,
    teams
  ]);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    const pendingProjectId = pendingShowcaseProjectIdRef.current;
    if (!pendingProjectId) {
      return;
    }

    // Les réglages d'un lien partagé ne valent que pour la vitrine qu'il ouvre. Restés armés, ils
    // s'appliquaient à la prochaine vitrine ouverte — celle du projet que la personne crée ensuite,
    // qu'elle voyait alors sans menu ni édition, comme un destinataire externe.
    const discardPendingSharedShowcase = () => {
      pendingShowcaseDisplayModeRef.current = null;
      pendingShowcaseSharedRef.current = false;
      pendingShowcaseCommentsRef.current = false;
      pendingShowcaseAnnotationVisibilityRef.current = 'all';
      setIsShowcaseSharedView(false);
    };

    const matchingProject = projects.find(project => project?.id === pendingProjectId);
    if (!matchingProject) {
      // Une fois la liste réellement chargée, un projet introuvable a été supprimé définitivement
      // (ou n'a jamais existé) : le lien aboutit à une annonce plutôt qu'à un accueil muet. Tant que
      // le serveur n'a pas répondu, ou s'il a échoué, on ne conclut rien.
      if (['local-only', 'synced', 'partial'].includes(sharePointSync.state)) {
        pendingShowcaseProjectIdRef.current = null;
        pendingProjectViewRef.current = null;
        pendingNotificationFocusRef.current = null;
        discardPendingSharedShowcase();
        setCancelledSubmissionNotice({ projectName: '', reason: 'missing' });
        previousScreenRef.current = null;
        setScreen('submission-cancelled');
      }
      return;
    }

    pendingShowcaseProjectIdRef.current = null;
    const pendingView = pendingProjectViewRef.current;
    pendingProjectViewRef.current = null;
    const pendingFocus = pendingNotificationFocusRef.current;
    pendingNotificationFocusRef.current = null;
    // Lien d'un mail qui relaie un message : la carte du périmètre visé, et dans cette carte
    // l'avis ou la réponse précise. Une cible qui n'existe plus retombe sur la carte, puis sur
    // le haut de la page (SynthesisReport).
    const focusPerimeter = pendingFocus && (pendingFocus.kind === FOCUS_KIND_TEAM || pendingFocus.kind === FOCUS_KIND_COMMITTEE)
      ? { type: pendingFocus.kind, id: pendingFocus.id, message: pendingFocus.message || '' }
      : null;

    // Un projet à la corbeille ne s'ouvre plus par lien, vitrine partagée comprise : seul un expert
    // qui y a répondu en garde la synthèse, comme dans son onglet « Abandonnés ».
    if (isProjectTrashed(matchingProject)) {
      discardPendingSharedShowcase();
      if (pendingView === 'synthesis' && isRespondingExpert(matchingProject, currentUserEmail, trashResponseOptions)) {
        handleOpenProject(pendingProjectId, { view: 'synthesis', focusPerimeter });
        return;
      }
      setCancelledSubmissionNotice({ projectName: matchingProject.projectName || '', reason: 'trashed' });
      previousScreenRef.current = null;
      setScreen('submission-cancelled');
      return;
    }

    // Un lien de notification envoyé avant l'annulation de la soumission ne doit jamais
    // exposer le projet (synthèse ou vitrine) : la personne qui clique dessus atterrit sur
    // une annonce dédiée, sans plus de détail.
    if (matchingProject.status === 'cancelled') {
      discardPendingSharedShowcase();
      setCancelledSubmissionNotice({ projectName: matchingProject.projectName || '' });
      previousScreenRef.current = null;
      setScreen('submission-cancelled');
      return;
    }

    // Réponse donnée d'un clic dans un mail : enregistrée d'abord, puis le projet s'ouvre au tour
    // suivant de cet effet, avec la réponse déjà dans ses données (l'ouvrir tout de suite
    // chargerait l'état d'avant, que la synchronisation réécrirait par-dessus).
    const pendingEmailAction = pendingEmailActionRef.current;
    if (pendingEmailAction) {
      pendingEmailActionRef.current = null;
      let result = { ok: false, reason: 'unavailable' };
      if (pendingEmailAction.kind === EMAIL_ACTION_MEETING) {
        result = handleRespondToMeeting(matchingProject.id, pendingEmailAction.answer, {
          teamId: pendingEmailAction.teamId,
          committeeId: pendingEmailAction.committeeId
        });
        setAppNotice(result.ok
          ? t(pendingEmailAction.answer === MEETING_ANSWER_YES
            ? 'synthesisReport.meeting.notices.answeredYes'
            : 'synthesisReport.meeting.notices.answeredNo')
          : t(`synthesisReport.meeting.notices.${result.reason}`));
      } else if (pendingEmailAction.kind === EMAIL_ACTION_ACTIVITY) {
        result = handleConfirmProjectActivity(matchingProject.id);
        setAppNotice(t(result.ok ? 'projectHold.notices.activityConfirmed' : `projectHold.notices.${result.reason}`));
      }
      if (result.ok) {
        pendingShowcaseProjectIdRef.current = pendingProjectId;
        pendingProjectViewRef.current = pendingView || 'synthesis';
        pendingNotificationFocusRef.current = pendingFocus;
        return;
      }
    }

    if (pendingView === 'synthesis' || (pendingView === 'questionnaire' && isAdminConsole)) {
      discardPendingSharedShowcase();
      handleOpenProject(pendingProjectId, {
        view: pendingView,
        focusPerimeter: pendingView === 'synthesis' ? focusPerimeter : null
      });
    } else {
      openProjectShowcase({ projectId: pendingProjectId });
      if (pendingFocus?.kind === FOCUS_KIND_NOTE) {
        setIsAnnotationModeEnabled(true);
        setIsAnnotationPaused(false);
        setPendingShowcaseNoteFocus({ noteId: pendingFocus.id, replyId: pendingFocus.message || '' });
      }
    }
  }, [
    currentUserEmail,
    handleConfirmProjectActivity,
    handleOpenProject,
    handleRespondToMeeting,
    isAdminConsole,
    isHydrated,
    openProjectShowcase,
    projects,
    sharePointSync.state,
    t,
    trashResponseOptions
  ]);

  const handleOpenProjectInNewTab = useCallback((projectId, view) => {
    const baseUrl = buildProjectUrl(projectId, view);
    if (!baseUrl || typeof window === 'undefined') {
      return;
    }

    window.open(buildAdminConsoleUrl(baseUrl), '_blank', 'noopener');
  }, [buildProjectUrl]);

  const handleShowProjectShowcase = useCallback((projectId) => {
    if (!projectId) {
      return;
    }

    openProjectShowcase({ projectId });
  }, [openProjectShowcase]);

  // Page « Ordre du jour » d'une séance de comité (docs/specs/calendrier-comites.md §7).
  const handleOpenCommitteeAgenda = useCallback((sessionId) => {
    if (!sessionId) {
      return;
    }
    committeeAgendaReturnRef.current = mode === 'admin' && adminView === 'back-office'
      ? { kind: 'back-office' }
      : { kind: 'screen', screen: screen === 'committee-agenda' ? 'home' : screen };
    setCommitteeAgendaSessionId(sessionId);
    setMode('user');
    setAdminView('home');
    setScreen('committee-agenda');
  }, [adminView, mode, screen]);

  const handleCloseCommitteeAgenda = useCallback(() => {
    const target = committeeAgendaReturnRef.current;
    committeeAgendaReturnRef.current = null;
    if (target?.kind === 'back-office') {
      setMode('admin');
      setAdminView('back-office');
      setScreen('home');
      return;
    }
    setScreen(target?.screen && target.screen !== 'committee-agenda' ? target.screen : 'home');
  }, []);

  // « Mes passages en comité » : les passages de la personne quand elle n'est pas membre du
  // comité — porteur, invité, intervenant d'un sujet. Accès discret (barre de navigation, profil,
  // bloc comité de la synthèse, rappel à l'accueil autour d'une séance).
  const userCommitteePassages = useMemo(() => listUserCommitteePassages({
    sessions: committeeSessions,
    projects: liveProjects,
    email: currentUserEmail,
    now: new Date()
  }), [committeeSessions, currentUserEmail, liveProjects]);
  const hasCommitteePassages = hasUserCommitteePassages(userCommitteePassages);
  const upcomingCommitteePassagesCount = countUpcomingUserPassages(userCommitteePassages);
  const committeePassageHint = useMemo(
    () => getCommitteePassageHint(userCommitteePassages, new Date()),
    [userCommitteePassages]
  );

  const handleOpenMyCommitteePassages = useCallback(() => {
    setIsProfileModalOpen(false);
    setMode('user');
    setAdminView('home');
    setScreen('committee-passages');
  }, []);

  useEffect(() => {
    const pendingSessionId = pendingCommitteeAgendaRef.current;
    if (!isHydrated || !pendingSessionId || !['local-only', 'synced', 'partial'].includes(sharePointSync.state)) {
      return;
    }
    pendingCommitteeAgendaRef.current = null;
    committeeAgendaReturnRef.current = { kind: 'screen', screen: 'home' };
    setCommitteeAgendaSessionId(pendingSessionId);
    setScreen('committee-agenda');
  }, [isHydrated, sharePointSync.state]);

  // Projets qui déclenchent chaque comité : la demande que le président compare au temps libre,
  // et les projets qu'il peut inscrire lui-même depuis l'ordre du jour.
  const committeeTriggeredProjectsById = useMemo(() => {
    const byCommittee = {};
    liveProjects.forEach((project) => {
      if (!project?.id || project.status === 'cancelled' || isProjectOutOfCircuit(project)) {
        return;
      }
      getProjectCompliancePerimeters(project, { teams, validationCommitteeConfig })
        .filter((perimeter) => perimeter.type === 'committee')
        .forEach((perimeter) => {
          byCommittee[perimeter.id] = [...(byCommittee[perimeter.id] || []), project];
        });
    });
    return byCommittee;
  }, [liveProjects, teams, validationCommitteeConfig]);

  const committeeDemandById = useMemo(() => {
    const now = new Date();
    return Object.keys(committeesById).reduce((acc, committeeId) => {
      const triggered = committeeTriggeredProjectsById[committeeId] || [];
      const unbookedIds = new Set(listUnbookedTriggeredProjectIds(
        triggered.map((project) => project.id),
        committeeSessions,
        committeeId,
        now
      ));
      const unbookedProjects = triggered
        .filter((project) => unbookedIds.has(project.id))
        .map((project) => {
          const isDraft = project.status === 'draft';
          return {
            id: project.id,
            name: project.projectName || project.id,
            ownerEmail: project.ownerEmail || '',
            isDraft,
            url: isDraft ? '' : buildProjectUrl(project.id, 'synthesis')
          };
        });
      acc[committeeId] = {
        unbooked: unbookedProjects.length,
        unbookedProjects,
        freeMinutes: getFreeMinutesAhead(committeeSessions, committeeId, now)
      };
      return acc;
    }, {});
  }, [buildProjectUrl, committeeSessions, committeeTriggeredProjectsById, committeesById]);

  const handleOpenActiveProjectShowcase = useCallback((payload = {}) => {
    const projectId = payload?.projectId || activeProjectId || null;

    openProjectShowcase({
      ...payload,
      projectId
    });
  }, [activeProjectId, openProjectShowcase]);

  // Fin du questionnaire : la vitrine s'ouvre en plein écran et rien n'y dit que le projet
  // n'est qu'un brouillon que la compliance n'a pas vu. Le bandeau le dit, une fois, pour le
  // projet qu'on vient de décrire, et disparaît dès qu'on quitte la vitrine.
  const [showcaseNextStepProjectId, setShowcaseNextStepProjectId] = useState(null);
  useEffect(() => {
    if (screen !== 'showcase' && showcaseNextStepProjectId) {
      setShowcaseNextStepProjectId(null);
    }
  }, [screen, showcaseNextStepProjectId]);

  // Sortie de questionnaire : la vitrine est la destination par défaut, l'outil servant d'abord
  // à penser le projet. Tout projet a sa vitrine ; un modèle de vitrine en adapte la structure.
  const navigateToProjectShowcase = useCallback(() => {
    const result = analyzeAnswers(answers, rules, riskLevelRules, riskWeights);
    setAnalysis(result);
    setValidationError(null);
    setReturnToSynthesisAfterEdit(false);
    setShowcaseNextStepProjectId(activeProjectId || null);

    openProjectShowcase({
      projectId: activeProjectId,
      answers,
      analysis: result
    });
  }, [
    activeProjectId,
    analyzeAnswers,
    answers,
    openProjectShowcase,
    riskLevelRules,
    riskWeights,
    rules
  ]);

  const leaveQuestionnaireForShowcase = useCallback(() => {
    if (unansweredPreliminaryQuestions.length > 0) {
      setValidationError(null);
      setReturnToSynthesisAfterEdit(false);
      setScreen('mandatory-summary');
      return;
    }

    navigateToProjectShowcase();
  }, [navigateToProjectShowcase, unansweredPreliminaryQuestions]);

  const handleNext = useCallback(() => {
    if (currentQuestionIndex < activeQuestions.length - 1) {
      setCurrentQuestionIndex(currentQuestionIndex + 1);
      setValidationError(null);
      return;
    }

    leaveQuestionnaireForShowcase();
  }, [activeQuestions, currentQuestionIndex, leaveQuestionnaireForShowcase]);

  const handleCloseProjectShowcase = useCallback(() => {
    setShowcaseProjectContext(null);
    setShowcaseDisplayMode('full');
    setShowcaseDisplayModeLock(null);
    setIsShowcaseSharedView(false);
    setShowcaseCommentsEnabled(false);
    setShowcaseAnnotationVisibilityMode('all');
    if (previousScreenRef.current) {
      setScreen(previousScreenRef.current);
    } else {
      setScreen('home');
    }
    previousScreenRef.current = null;
  }, []);

  const handleReturnToComplianceReport = useCallback(() => {
    if (showcaseProjectContext?.projectId) {
      const { projectId } = showcaseProjectContext;
      setShowcaseProjectContext(null);
      setIsShowcaseSharedView(false);
      setShowcaseCommentsEnabled(false);
      setShowcaseAnnotationVisibilityMode('all');
      previousScreenRef.current = null;
      handleOpenProject(projectId, { view: 'synthesis' });
      return;
    }

    setShowcaseProjectContext(null);
    setIsShowcaseSharedView(false);
    setShowcaseCommentsEnabled(false);
    setShowcaseAnnotationVisibilityMode('all');

    // Le bouton annonce les enjeux : revenir au questionnaire (écran d'où l'on vient
    // désormais en fin de formulaire) serait un autre écran que celui promis.
    if (previousScreenRef.current && previousScreenRef.current !== 'questionnaire') {
      setScreen(previousScreenRef.current);
    } else {
      setScreen('synthesis');
    }

    previousScreenRef.current = null;
  }, [handleOpenProject, showcaseProjectContext, setScreen]);

  const handleUpdateProjectShowcaseAnswers = useCallback((updates) => {
    const projectId = showcaseProjectContext?.projectId;
    const project = projectId ? projects.find(entry => entry.id === projectId) : null;

    // Le contexte vitrine ne porte que le statut : on lui adjoint les réponses du projet pour
    // que `isProjectOpenForEditing` puisse y lire le type de soumission.
    const isEditableContext = (status) => isProjectOpenForEditing({ status, answers: project?.answers });

    if (
      !showcaseProjectContext ||
      !projectId ||
      (!isEditableContext(showcaseProjectContext.status) && !isAdminMode && !isAdminConsole)
      || !canManageProject(project)
      || !project
      || (!isProjectOpenForEditing(project) && !isAdminMode && !isAdminConsole)
    ) {
      return;
    }

    // Le patch est calculé ici, avant tout setState, plutôt que dans le
    // callback fonctionnel de setProjects : React n'exécute pas forcément ce
    // callback de façon synchrone, donc muter une variable extérieure depuis
    // celui-ci pour la relire juste après (comme c'était fait auparavant)
    // laissait souvent showcaseProjectContext (et donc l'affichage de la
    // vitrine) figé sur les anciennes réponses après un enregistrement.
    const { nextAnswers, changed } = applyAnswerUpdates(
      project.answers || {},
      updates,
      questions,
      shouldShowQuestion,
      {
        shouldPreserveQuestion: (question) => !question?.showcase
      }
    );
    if (!changed) {
      return;
    }

    const relevantQuestions = questions.filter(question => shouldShowQuestion(question, nextAnswers));
    const {
      totalMandatoryQuestions: totalQuestions,
      answeredMandatoryQuestions: answeredQuestions
    } = computeMandatoryProgress(relevantQuestions, nextAnswers);

    const updatedAnalysis = analyzeAnswers(nextAnswers, rules, riskLevelRules, riskWeights);
    const timelineDetails = updatedAnalysis?.timeline?.details || [];
    const relevantTeamsIds = Array.isArray(updatedAnalysis?.teams) ? updatedAnalysis.teams : [];
    const relevantTeams = teams.filter(team => relevantTeamsIds.includes(team.id));
    const inferredName = extractProjectName(nextAnswers, questions);
    const sanitizedName = inferredName && inferredName.trim().length > 0
      ? inferredName.trim()
      : project.projectName;

    const lastQuestionIndex = totalQuestions > 0
      ? Math.min(Math.max(project.lastQuestionIndex ?? totalQuestions - 1, 0), totalQuestions - 1)
      : project.lastQuestionIndex ?? 0;

    const contextPatch = {
      projectName: sanitizedName,
      answers: nextAnswers,
      analysis: updatedAnalysis,
      relevantTeams,
      timelineDetails,
      questions: relevantQuestions.length > 0 ? relevantQuestions : null
    };

    const now = new Date().toISOString();

    const updatedProject = {
      ...project,
      answers: nextAnswers,
      analysis: updatedAnalysis,
      projectName: sanitizedName,
      totalQuestions,
      answeredQuestions: Math.min(answeredQuestions, totalQuestions || answeredQuestions),
      lastQuestionIndex,
      lastUpdated: now
    };

    setProjects(prevProjects => {
      if (!prevProjects.some(entry => entry.id === projectId)) {
        return prevProjects;
      }

      return [updatedProject, ...prevProjects.filter(entry => entry.id !== projectId)];
    });

    setShowcaseProjectContext(prev => {
      if (!prev || prev.projectId !== projectId) {
        return prev;
      }

      return {
        ...prev,
        ...contextPatch,
        questions: contextPatch.questions ? contextPatch.questions : prev.questions
      };
    });

    setHasUnsavedChanges(true);
  }, [
    analyzeAnswers,
    canManageProject,
    extractProjectName,
    isAdminMode,
    setHasUnsavedChanges,
    projects,
    questions,
    riskLevelRules,
    riskWeights,
    rules,
    showcaseProjectContext,
    shouldShowQuestion,
    teams
  ]);

  const upsertProject = useCallback((entry) => {
    return prevProjects => {
      if (!entry || !entry.id) {
        return prevProjects;
      }

      // La date de création n'est posée qu'à la première insertion : un projet déjà présent sans
      // elle (créé avant qu'on la retienne) reste « inconnue » plutôt que de dater d'aujourd'hui.
      const previous = prevProjects.find(project => project.id === entry.id);
      const createdAt = entry.createdAt || previous?.createdAt || (previous ? null : new Date().toISOString());
      const filtered = prevProjects.filter(project => project.id !== entry.id);
      return [createdAt ? { ...entry, createdAt } : entry, ...filtered];
    };
  }, []);

  const handleSaveProject = useCallback((payload = {}) => {
    const baseAnswers = payload.answers && typeof payload.answers === 'object' ? payload.answers : answers;
    const status = payload.status === 'submitted' ? 'submitted' : 'draft';
    const sanitizedAnswers = status === 'submitted'
      ? recordSubmission(withSubmissionKind(baseAnswers || {}, payload.submissionKind), {
        kind: normalizeSubmissionKind(payload.submissionKind),
        narrativeQuestionIds: Array.isArray(payload.narrativeQuestionIds) ? payload.narrativeQuestionIds : [],
        changes: Array.isArray(payload.changes) ? payload.changes : [],
        currencyRates: buildCurrencyRatesSnapshot()
      })
      : (baseAnswers || {});
    const projectId = activeProjectId || payload.id || `project-${Date.now()}`;
    const relevantQuestions = questions.filter(question => shouldShowQuestion(question, sanitizedAnswers));
    const existingProject = projects.find(project => project?.id === projectId);
    const {
      totalMandatoryQuestions: derivedTotalQuestions,
      answeredMandatoryQuestions: answeredQuestionsCount
    } = computeMandatoryProgress(relevantQuestions, sanitizedAnswers);
    const computedTotalQuestions = typeof payload.totalQuestions === 'number'
      ? payload.totalQuestions
      : derivedTotalQuestions;
    const totalQuestions = computedTotalQuestions > 0 ? computedTotalQuestions : 0;
    const now = new Date().toISOString();

    let computedAnalysis = null;
    if (payload.analysis && typeof payload.analysis === 'object') {
      computedAnalysis = payload.analysis;
    } else if (Object.keys(sanitizedAnswers).length > 0) {
      computedAnalysis = analyzeAnswers(sanitizedAnswers, rules, riskLevelRules, riskWeights);
    }

    if (status === 'submitted' && !computedAnalysis) {
      return null;
    }

    const inferredName = extractProjectName(sanitizedAnswers, questions);
    const projectNameRaw = typeof payload.projectName === 'string' ? payload.projectName : inferredName;
    const sanitizedName =
      projectNameRaw && projectNameRaw.trim().length > 0 ? projectNameRaw.trim() : t('home.projectNameFallback');

    let lastQuestionIndex =
      typeof payload.lastQuestionIndex === 'number' ? payload.lastQuestionIndex : currentQuestionIndex;
    if (status === 'submitted' && totalQuestions > 0) {
      lastQuestionIndex = totalQuestions - 1;
    }

    const clampedLastIndex = totalQuestions > 0
      ? Math.min(Math.max(lastQuestionIndex, 0), totalQuestions - 1)
      : 0;

    const entry = {
      id: projectId,
      projectName: sanitizedName,
      answers: sanitizedAnswers,
      analysis: computedAnalysis,
      status,
      lastUpdated: now,
      lastQuestionIndex: clampedLastIndex,
      totalQuestions,
      answeredQuestions: Math.min(answeredQuestionsCount, totalQuestions || answeredQuestionsCount),
      ownerEmail: existingProject?.ownerEmail || currentUserEmail || '',
      sharedWith: Array.isArray(existingProject?.sharedWith) ? existingProject.sharedWith : []
    };

    if (status === 'submitted') {
      // Une mise à jour n'est pas une nouvelle soumission : la carte continue d'annoncer la date
      // à laquelle la compliance a découvert le projet. Les dates d'envoi successives vivent dans
      // l'historique de soumission.
      entry.submittedAt = existingProject?.status === 'submitted' && existingProject?.submittedAt
        ? existingProject.submittedAt
        : now;
      // Les clés méta ajoutées ici (type de soumission, historique) doivent rejoindre l'état
      // d'édition : sans cela la prochaine réponse saisie réécrirait le projet à partir d'un
      // `answers` qui ne les contient pas, et les effacerait.
      setAnswers(sanitizedAnswers);
    }

    setProjects(upsertProject(entry));
    setActiveProjectId(projectId);

    if (computedAnalysis) {
      setAnalysis(computedAnalysis);
    }

    setHasUnsavedChanges(false);

    return entry;
  }, [
    activeProjectId,
    activeQuestions.length,
    analyzeAnswers,
    answers,
    currentQuestionIndex,
    currentUserEmail,
    extractProjectName,
    projects,
    questions,
    riskLevelRules,
    riskWeights,
    rules,
    setHasUnsavedChanges,
    shouldShowQuestion,
    t,
    upsertProject
  ]);

  // `notifiedTeams` (et non `teams`) respecte le drapeau `notifyTeam` de chaque règle :
  // un administrateur peut décider qu’une règle mobilise une équipe sans la notifier.
  const notifyProjectSubmission = useCallback((project) => {
    // Une consultation par vagues ne prévient que les périmètres retenus : les autres ne
    // découvriront le projet que le jour où le porteur les sollicitera.
    const deferredKeys = getDeferredPerimeterKeys(project, { teams, validationCommitteeConfig });
    const notifiedTeams = (Array.isArray(project?.analysis?.notifiedTeams)
      ? project.analysis.notifiedTeams
      : [])
      .filter((teamId) => !deferredKeys.has(buildPerimeterKey(PERIMETER_TYPE_TEAM, teamId)))
      .map((teamId) => teams.find((entry) => entry?.id === teamId))
      .filter(Boolean);
    const teamNames = notifiedTeams.map((team) => resolveLocalizedText(team.name, DEFAULT_LANGUAGE)).filter(Boolean);
    // La première notification part à toute l'équipe, jamais au seul référent : on ne peut pas
    // revendiquer un projet dont on n'a pas entendu parler. Seule la substitution des absents
    // par leur suppléant s'applique ici.
    const teamRecipients = normalizeRecipientList(
      notifiedTeams.flatMap((team) => resolveTeamMailRecipients(team, project?.answers || {}))
    );

    const isPreliminary = isPreliminarySubmission(project);

    if (teamRecipients.length > 0) {
      notify({
        type: isPreliminary
          ? NOTIFICATION_TYPES.PROJECT_PRELIMINARY_TEAM
          : NOTIFICATION_TYPES.PROJECT_SUBMITTED_TEAM,
        project,
        to: teamRecipients,
        teamNames,
        // Les équipes conformité doivent atterrir directement sur le rapport de synthèse
        // (leur outil de revue), pas sur le showcase — cf. le lien générique de `notify`.
        view: 'synthesis'
      });
    }

    const owners = buildOwnerNotificationRecipients(project);
    notify({
      type: isPreliminary
        ? NOTIFICATION_TYPES.PROJECT_PRELIMINARY_OWNER
        : NOTIFICATION_TYPES.PROJECT_SUBMITTED_OWNER,
      project,
      to: owners.to,
      cc: owners.cc,
      teamNames,
      // Le porteur qui soumet doit recevoir sa propre confirmation.
      includeActor: true
    });
  }, [buildOwnerNotificationRecipients, notify, resolveTeamMailRecipients, teams, validationCommitteeConfig]);

  const buildChangeSummary = useCallback((changes) => changes
    .slice(0, 8)
    .map((change) => {
      const label = resolveLocalizedText(change.question?.question, DEFAULT_LANGUAGE) || change.questionId;
      const before = change.previousLabel || '—';
      const after = change.currentLabel || '—';
      return `${label} : ${before} → ${after}`;
    })
    .join('\n'), []);

  // Une mise à jour ne notifie que les périmètres qu'elle change réellement. Trois cas parlent —
  // équipe nouvellement déclenchée, règles changées, équipe qui n'est plus concernée — et chacun
  // a son message ; le quatrième, « rien ne bouge pour cette équipe », est le silence, et c'est
  // lui qui rend le droit de modifier un projet soumis tenable pour les experts.
  const notifyProjectUpdate = useCallback((project, impact, changeSummary) => {
    const projectAnswers = project?.answers && typeof project.answers === 'object' ? project.answers : {};
    const comments = projectAnswers[COMPLIANCE_COMMENTS_KEY];
    const teamEntries = comments?.teams && typeof comments.teams === 'object' ? comments.teams : {};

    const notifyBucket = (teamIds, type, { claimAware }) => {
      const bucketTeams = teamIds
        .map((teamId) => teams.find((entry) => entry?.id === teamId))
        .filter(Boolean);

      if (bucketTeams.length === 0) {
        return [];
      }

      const teamNames = bucketTeams
        .map((team) => resolveLocalizedText(team.name, DEFAULT_LANGUAGE))
        .filter(Boolean);

      const recipients = normalizeRecipientList(bucketTeams.flatMap((team) => (
        claimAware
          ? resolveClaimAwareRecipients(
            team,
            projectAnswers,
            getPerimeterClaim(teamEntries[team.id]),
            { profiles: userProfilesByEmail }
          )
          // Une équipe qui découvre le projet ne peut pas l'avoir pris en charge : sa première
          // sollicitation part à toute l'équipe, comme à la soumission initiale.
          : resolveTeamMailRecipients(team, projectAnswers)
      )));

      if (recipients.length > 0) {
        notify({ type, project, to: recipients, teamNames, excerpt: changeSummary, view: 'synthesis' });
      }

      return teamNames;
    };

    const isPreliminary = isPreliminarySubmission(project);
    const notifiedNames = [
      ...notifyBucket(
        impact.added,
        isPreliminary ? NOTIFICATION_TYPES.PROJECT_PRELIMINARY_TEAM : NOTIFICATION_TYPES.PROJECT_SUBMITTED_TEAM,
        { claimAware: false }
      ),
      ...notifyBucket(impact.changed, NOTIFICATION_TYPES.PROJECT_UPDATED_TEAM, { claimAware: true }),
      ...notifyBucket(impact.removed, NOTIFICATION_TYPES.PROJECT_PERIMETER_DROPPED_TEAM, { claimAware: true })
    ];

    const owners = buildOwnerNotificationRecipients(project);
    notify({
      type: NOTIFICATION_TYPES.PROJECT_UPDATE_SENT_OWNER,
      project,
      to: owners.to,
      cc: owners.cc,
      teamNames: notifiedNames,
      excerpt: changeSummary,
      includeActor: true
    });
  }, [
    buildOwnerNotificationRecipients,
    notify,
    resolveTeamMailRecipients,
    teams,
    userProfilesByEmail
  ]);

  const handleSubmitProject = useCallback((payload = {}) => {
    if (autosaveQueueRef.current && autosaveQueueRef.current.size() > 0) {
      setSaveFeedback({
        status: 'error',
        message: t('app.submit.syncing')
      });
      return null;
    }

    const submissionKind = normalizeSubmissionKind(payload.submissionKind);
    // Un avis préliminaire n'exige que le socle (palier d'orientation), quel que soit le stade
    // déclaré ; une demande de validation exige tout, et une réponse ferme partout.
    const blockingQuestions = submissionKind === SUBMISSION_KIND_PRELIMINARY
      ? unansweredPreliminaryQuestions
      : unansweredFinalMandatoryQuestions;

    if (blockingQuestions.length > 0) {
      setSaveFeedback({
        status: 'error',
        message: submissionKind === SUBMISSION_KIND_PRELIMINARY
          ? t('app.submit.missingMandatory')
          : t('app.submit.missingForValidation')
      });
      setScreen('synthesis');
      return null;
    }

    const baseAnswers = payload.answers && typeof payload.answers === 'object' ? payload.answers : answers;
    const solicitableKeys = getSolicitablePerimeters(
      { answers: baseAnswers, analysis: payload.analysis || analysis },
      { teams, validationCommitteeConfig }
    ).map((perimeter) => perimeter.key);
    const stagedAnswers = submissionKind === SUBMISSION_KIND_PRELIMINARY && Array.isArray(payload.solicitedPerimeterKeys)
      ? withStagedConsultationStart(baseAnswers, {
        solicitedKeys: payload.solicitedPerimeterKeys.filter((key) => solicitableKeys.includes(key)),
        solicitableKeys,
        by: currentUserEmail
      })
      : withStagedConsultationClosed(baseAnswers, { solicitableKeys, by: currentUserEmail });

    const entry = handleSaveProject({ ...payload, answers: stagedAnswers, status: 'submitted', submissionKind });
    if (entry) {
      notifyProjectSubmission(entry);
      setValidationError(null);
      const isPreliminary = submissionKind === SUBMISSION_KIND_PRELIMINARY;
      setSaveFeedback({
        status: 'success',
        message: [
          t(isPreliminary ? 'home.preliminaryNoticePrefix' : 'home.submissionNoticePrefix'),
          entry.projectName,
          t(isPreliminary ? 'home.preliminaryNoticeSuffix' : 'home.submissionNoticeSuffix')
        ].join(' ')
      });
      scrollAppTo({ top: 0, behavior: 'smooth' });
    }
  }, [
    analysis,
    answers,
    currentUserEmail,
    handleSaveProject,
    notifyProjectSubmission,
    t,
    teams,
    unansweredFinalMandatoryQuestions,
    unansweredPreliminaryQuestions,
    validationCommitteeConfig
  ]);

  const handleSendProjectUpdate = useCallback((options = {}) => {
    if (autosaveQueueRef.current && autosaveQueueRef.current.size() > 0) {
      setSaveFeedback({ status: 'error', message: t('app.submit.syncing') });
      return null;
    }

    const project = projectsRef.current.find((entry) => entry?.id === activeProjectId);
    if (!project || project.status !== 'submitted' || !canManageProject(project)) {
      return null;
    }

    const projectAnswers = project.answers && typeof project.answers === 'object' ? project.answers : {};
    const snapshot = getLastSentSnapshot(projectAnswers);
    const nextAnalysis = analyzeAnswers(projectAnswers, rules, riskLevelRules, riskWeights);
    const stagedOptions = { teams, validationCommitteeConfig };
    const previousStaged = getStagedConsultation(projectAnswers);
    const previouslySolicitedKeys = new Set(previousStaged.solicited);
    const solicitKeys = Array.isArray(options?.solicitKeys) ? options.solicitKeys : [];
    const currentAnswers = solicitKeys.length > 0
      ? withPerimetersSolicited(projectAnswers, {
        keys: solicitKeys,
        solicitableKeys: getSolicitablePerimeters({ answers: projectAnswers, analysis: nextAnalysis }, stagedOptions)
          .map((perimeter) => perimeter.key),
        by: currentUserEmail
      })
      : projectAnswers;
    const deferredKeysAfter = getDeferredPerimeterKeys({ answers: currentAnswers, analysis: nextAnalysis }, stagedOptions);
    const teamKey = (teamId) => buildPerimeterKey(PERIMETER_TYPE_TEAM, teamId);
    // Une équipe encore « à solliciter ensuite » n'a rien reçu : ni mise à jour, ni avis de
    // retrait ne la concernent. Une équipe sollicitée par cet envoi le découvre en entier.
    const wasSolicited = (teamId) => !previousStaged.isActive || previouslySolicitedKeys.has(teamKey(teamId));
    const newlySolicitedTeamIds = solicitKeys
      .filter((key) => key.startsWith(`${PERIMETER_TYPE_TEAM}:`) && !previouslySolicitedKeys.has(key))
      .map((key) => key.slice(PERIMETER_TYPE_TEAM.length + 1))
      .filter((teamId) => (Array.isArray(nextAnalysis?.notifiedTeams) ? nextAnalysis.notifiedTeams : []).includes(teamId));

    // Sans instantané — projet soumis avant cette fonctionnalité — on ne peut pas savoir ce qui a
    // changé. Toutes les équipes du périmètre sont alors invitées à ré-examiner : deviner un état
    // d'origine laisserait passer en silence exactement le changement qu'il fallait signaler.
    const impact = snapshot
      ? computePerimeterImpact(analyzeAnswers(snapshot, rules, riskLevelRules, riskWeights), nextAnalysis)
      : {
        byTeam: {},
        added: [],
        changed: Array.isArray(nextAnalysis?.teams) ? nextAnalysis.teams : [],
        removed: [],
        unchanged: [],
        riskLevelChanged: false,
        hasImpact: true
      };

    const isNewlySolicited = (teamId) => newlySolicitedTeamIds.includes(teamId);
    const stagedImpact = {
      ...impact,
      added: Array.from(new Set([
        ...impact.added.filter((teamId) => !deferredKeysAfter.has(teamKey(teamId))),
        ...newlySolicitedTeamIds
      ])),
      changed: impact.changed.filter((teamId) => wasSolicited(teamId) && !isNewlySolicited(teamId)),
      removed: impact.removed.filter((teamId) => wasSolicited(teamId))
    };

    const changes = diffAnswers(snapshot || {}, currentAnswers, questions, language);
    const nextVersion = getSubmissionVersion(project) + 1;
    const impactedTeamIds = [...stagedImpact.changed, ...stagedImpact.removed];

    let answersForUpdate = currentAnswers;
    if (impactedTeamIds.length > 0) {
      const comments = currentAnswers[COMPLIANCE_COMMENTS_KEY];
      const teamEntries = comments?.teams && typeof comments.teams === 'object' ? comments.teams : {};
      const stampedTeams = impactedTeamIds.reduce((acc, teamId) => {
        if (!teamEntries[teamId]) {
          return acc;
        }
        acc[teamId] = withNeedsReviewSince(teamEntries[teamId], nextVersion);
        return acc;
      }, { ...teamEntries });

      answersForUpdate = {
        ...currentAnswers,
        [COMPLIANCE_COMMENTS_KEY]: { ...(comments || {}), teams: stampedTeams }
      };
    }

    const entry = handleSaveProject({
      id: project.id,
      projectName: project.projectName,
      answers: answersForUpdate,
      analysis: nextAnalysis,
      status: 'submitted',
      submissionKind: getSubmissionKind(project),
      narrativeQuestionIds: getNarrativeQuestionIds(changes),
      changes: changes.map((change) => ({
        questionId: change.questionId,
        label: resolveLocalizedText(change.question?.question, DEFAULT_LANGUAGE) || change.questionId,
        previousLabel: change.previousLabel,
        currentLabel: change.currentLabel,
        narrative: change.narrative
      }))
    });

    if (!entry) {
      return null;
    }

    notifyProjectUpdate(entry, stagedImpact, buildChangeSummary(changes));
    setSaveFeedback({
      status: 'success',
      message: solicitKeys.length > 0
        ? t('app.submit.perimetersSolicited')
        : impact.hasImpact
          ? t('app.submit.sentWithImpact')
          : t('app.submit.sentWithoutImpact')
    });

    return entry;
  }, [
    activeProjectId,
    analyzeAnswers,
    buildChangeSummary,
    canManageProject,
    currentUserEmail,
    handleSaveProject,
    language,
    notifyProjectUpdate,
    questions,
    riskLevelRules,
    riskWeights,
    rules,
    t,
    teams,
    validationCommitteeConfig
  ]);

  // Solliciter la vague suivante. Si le projet a bougé depuis le dernier envoi, ces
  // modifications partent avec — les périmètres déjà consultés doivent les voir, et ceux qu'on
  // sollicite découvrent le projet dans son état présent. Sinon, seuls les nouveaux périmètres
  // sont prévenus : rien n'a changé pour les autres, et le numéro de version ne bouge pas.
  const handleSolicitDeferredPerimeters = useCallback((keys) => {
    const project = projectsRef.current.find((entry) => entry?.id === activeProjectId);
    const solicitKeys = Array.isArray(keys) ? keys.filter((key) => typeof key === 'string') : [];
    if (!project || !isPreliminarySubmission(project) || !canManageProject(project) || solicitKeys.length === 0) {
      return null;
    }

    const projectAnswers = project.answers && typeof project.answers === 'object' ? project.answers : {};
    const snapshot = getLastSentSnapshot(projectAnswers);
    if (!snapshot || diffAnswers(snapshot, projectAnswers, questions, language).length > 0) {
      return handleSendProjectUpdate({ solicitKeys });
    }

    const stagedOptions = { teams, validationCommitteeConfig };
    const previousStaged = getStagedConsultation(projectAnswers);
    const nextAnswers = withPerimetersSolicited(projectAnswers, {
      keys: solicitKeys,
      solicitableKeys: getSolicitablePerimeters(project, stagedOptions).map((perimeter) => perimeter.key),
      by: currentUserEmail
    });
    if (nextAnswers === projectAnswers) {
      return null;
    }

    const updatedProject = { ...project, answers: nextAnswers, lastUpdated: new Date().toISOString() };
    setAnswers(nextAnswers);
    setProjects((prevProjects) => prevProjects.map((entry) => (entry?.id === project.id ? updatedProject : entry)));

    const notifiedTeamIds = Array.isArray(project.analysis?.notifiedTeams) ? project.analysis.notifiedTeams : [];
    const solicitedTeams = solicitKeys
      .filter((key) => key.startsWith(`${PERIMETER_TYPE_TEAM}:`) && !previousStaged.solicited.includes(key))
      .map((key) => key.slice(PERIMETER_TYPE_TEAM.length + 1))
      .filter((teamId) => notifiedTeamIds.includes(teamId))
      .map((teamId) => teams.find((team) => team?.id === teamId))
      .filter(Boolean);
    const teamNames = solicitedTeams.map((team) => resolveLocalizedText(team.name, DEFAULT_LANGUAGE)).filter(Boolean);
    const recipients = normalizeRecipientList(
      solicitedTeams.flatMap((team) => resolveTeamMailRecipients(team, nextAnswers))
    );

    if (recipients.length > 0) {
      notify({
        type: NOTIFICATION_TYPES.PROJECT_PRELIMINARY_TEAM,
        project: updatedProject,
        to: recipients,
        teamNames,
        view: 'synthesis'
      });
    }

    setSaveFeedback({ status: 'success', message: t('app.submit.perimetersSolicited') });
    return updatedProject;
  }, [
    activeProjectId,
    canManageProject,
    currentUserEmail,
    handleSendProjectUpdate,
    language,
    notify,
    questions,
    resolveTeamMailRecipients,
    t,
    teams,
    validationCommitteeConfig
  ]);

  // Le dernier tour est demandé par le porteur, jamais déclenché tout seul : lui seul sait qu'il
  // lance. L'application se contente de le lui rappeler quand la date qu'il a annoncée approche.
  // Constater qu'un projet est parti n'est pas un privilège de porteur : un expert du périmètre
  // qui a vu la campagne sortir est souvent le mieux placé, et un administrateur doit pouvoir
  // corriger. La déclaration reste bornée aux gens réellement dans la boucle de ce projet.
  const canDeclareProjectLaunch = useCallback((project) => {
    if (!project || project.status !== 'submitted') {
      return false;
    }

    if (isCurrentUserAdmin || isAdminMode || isAdminConsole || canManageProject(project)) {
      return true;
    }

    if (!currentUserEmail) {
      return false;
    }

    const analysisTeamIds = Array.isArray(project.analysis?.teams) ? project.analysis.teams : [];
    const isTeamContact = (Array.isArray(teams) ? teams : []).some((team) => (
      analysisTeamIds.includes(team?.id)
      && Array.isArray(team?.contacts)
      && team.contacts.some((contact) => normalizeEmail(contact) === currentUserEmail)
    ));

    if (isTeamContact) {
      return true;
    }

    return normalizeValidationCommitteeConfig(validationCommitteeConfig).committees.some((committee) => (
      Array.isArray(committee?.emails)
      && committee.emails.some((email) => normalizeEmail(email) === currentUserEmail)
    ));
  }, [
    canManageProject,
    currentUserEmail,
    isAdminMode,
    isCurrentUserAdmin,
    teams,
    validationCommitteeConfig
  ]);

  const handleDeclareProjectLaunch = useCallback((launched) => {
    const project = projectsRef.current.find((entry) => entry?.id === activeProjectId);
    if (!project || !canDeclareProjectLaunch(project)) {
      return;
    }

    const nextAnswers = launched
      ? withProjectLaunch(project.answers || {}, { by: currentUserEmail })
      : withoutProjectLaunch(project.answers || {}, { by: currentUserEmail });

    setAnswers(nextAnswers);
    setProjects((prevProjects) => prevProjects.map((entry) => (
      entry?.id === project.id
        ? { ...entry, answers: nextAnswers, lastUpdated: new Date().toISOString() }
        : entry
    )));

    if (!launched) {
      return;
    }

    const roundStatus = getFinalValidationRoundStatus(nextAnswers, buildRoundPerimeters({ ...project, answers: nextAnswers }));
    if (roundStatus.isComplete || getLaunchSettled({ ...project, answers: nextAnswers })) {
      return;
    }

    // Un projet parti sans confirmation complète : le seul constat de manquement du dispositif,
    // et il ne part que parce que quelqu'un l'a déclaré.
    const unconfirmedTeamIds = [...roundStatus.pending, ...roundStatus.reexamining];
    const unconfirmedTeams = unconfirmedTeamIds
      .map((teamId) => teams.find((entry) => entry?.id === teamId))
      .filter(Boolean);

    // Côté équipes, ceux qui ont rendu l'avis : le référent et ses suiveurs, ou l'équipe routée à
    // défaut — jamais la liste brute des contacts, qui ignorait le mode « jamais contacté », les
    // suppléants des absents et la prise en charge. Les administrateurs restent prévenus : c'est le
    // seul constat de manquement du dispositif.
    const nextComments = nextAnswers?.[COMPLIANCE_COMMENTS_KEY];
    const nextTeamEntries = nextComments?.teams && typeof nextComments.teams === 'object' ? nextComments.teams : {};
    const recipients = normalizeRecipientList([
      ...unconfirmedTeams.flatMap((team) => resolveClaimAwareRecipients(
        team,
        nextAnswers,
        getPerimeterClaim(nextTeamEntries[team.id]),
        { profiles: userProfilesByEmail }
      )),
      ...adminEmails
    ]);

    if (recipients.length === 0) {
      return;
    }

    notify({
      type: NOTIFICATION_TYPES.PROJECT_LAUNCHED_WITHOUT_CONFIRMATION,
      project: { ...project, answers: nextAnswers },
      to: recipients,
      teamNames: unconfirmedTeams
        .map((team) => resolveLocalizedText(team.name, DEFAULT_LANGUAGE))
        .filter(Boolean),
      view: 'synthesis'
    });
  }, [
    activeProjectId,
    adminEmails,
    buildRoundPerimeters,
    canDeclareProjectLaunch,
    currentUserEmail,
    getLaunchSettled,
    notify,
    teams,
    userProfilesByEmail
  ]);

  const handleRequestFinalValidation = useCallback(() => {
    const project = projectsRef.current.find((entry) => entry?.id === activeProjectId);
    if (!project || project.status !== 'submitted' || !canManageProject(project)) {
      return null;
    }

    const roundPerimeters = buildRoundPerimeters(project).filter((perimeter) => perimeter.hasOpinion);
    const perimeters = roundPerimeters.filter((perimeter) => !perimeter.isOpinionCurrent);
    if (perimeters.length === 0) {
      return null;
    }
    const nextAnswers = startFinalValidationRound(project.answers || {}, {
      by: currentUserEmail,
      version: getSubmissionVersion(project)
    });

    setAnswers(nextAnswers);
    setProjects((prevProjects) => prevProjects.map((entry) => (
      entry?.id === project.id
        ? { ...entry, answers: nextAnswers, lastUpdated: new Date().toISOString() }
        : entry
    )));

    const teamPerimeters = perimeters.filter((perimeter) => perimeter.type === 'team');
    const committeePerimeters = perimeters.filter((perimeter) => perimeter.type === 'committee');

    const teamRecipients = teamPerimeters.flatMap((perimeter) => {
      const team = teams.find((entry) => entry?.id === perimeter.id);
      if (!team) {
        return [];
      }
      // La confirmation est demandée à qui a rendu l'avis : le routage par membre et la prise en
      // charge s'appliquent, comme pour tout échange qui suit la première sollicitation.
      return resolveClaimAwareRecipients(
        team,
        project.answers || {},
        getPerimeterClaim(perimeter.entry),
        { profiles: userProfilesByEmail }
      );
    });

    const committeeRecipients = committeePerimeters.flatMap((perimeter) => {
      const committee = normalizeValidationCommitteeConfig(validationCommitteeConfig).committees
        .find((entry) => entry?.id === perimeter.id);
      return Array.isArray(committee?.emails) ? committee.emails : [];
    });

    const recipients = normalizeRecipientList([...teamRecipients, ...committeeRecipients]);

    if (recipients.length > 0) {
      notify({
        type: NOTIFICATION_TYPES.FINAL_CONFIRMATION_REQUESTED,
        project: { ...project, answers: nextAnswers },
        to: recipients,
        teamNames: teamPerimeters
          .map((perimeter) => resolveLocalizedText(teams.find((entry) => entry?.id === perimeter.id)?.name, DEFAULT_LANGUAGE))
          .filter(Boolean),
        view: 'synthesis'
      });
    }

    setSaveFeedback({
      status: 'success',
      message: recipients.length > 0
        ? t('app.finalRound.requested')
        : t(roundPerimeters.length > 0 && perimeters.length === 0
          ? 'app.finalRound.requestedAllUnchanged'
          : 'app.finalRound.requestedWithoutRecipients')
    });

    return nextAnswers;
  }, [
    activeProjectId,
    buildRoundPerimeters,
    canManageProject,
    currentUserEmail,
    notify,
    t,
    teams,
    userProfilesByEmail,
    validationCommitteeConfig
  ]);

  // Deux boutons, deux minutes : confirmer, ou dire qu'on doit réexaminer. Un « je dois
  // réexaminer » remet le périmètre dans le même état qu'une mise à jour qui l'aurait touché —
  // même signal, même conséquence sur le badge — et prévient le porteur.
  const handlePerimeterConfirmation = useCallback(({ targetId, targetType, state }) => {
    const project = projectsRef.current.find((entry) => entry?.id === activeProjectId);
    if (!project || !targetId) {
      return;
    }

    const roundStatus = getFinalValidationRoundStatus(project.answers, buildRoundPerimeters(project));
    if (!roundStatus.isRequested) {
      return;
    }

    const section = targetType === 'committee' ? 'committees' : 'teams';
    const comments = project.answers?.[COMPLIANCE_COMMENTS_KEY];
    const sectionEntries = comments?.[section] && typeof comments[section] === 'object' ? comments[section] : {};
    const currentEntry = sectionEntries[targetId];
    if (!currentEntry) {
      return;
    }

    const isReexamining = state === CONFIRMATION_REEXAMINING;
    let nextEntry = withPerimeterConfirmation(currentEntry, {
      round: roundStatus.round,
      state,
      by: currentUserEmail
    });

    if (isReexamining) {
      nextEntry = withNeedsReviewSince(nextEntry, getSubmissionVersion(project));
    }

    handleUpdateComplianceComments({
      [COMPLIANCE_COMMENTS_KEY]: {
        ...(comments || {}),
        [section]: { ...sectionEntries, [targetId]: nextEntry }
      }
    });

    if (isReexamining) {
      const owners = buildOwnerNotificationRecipients(project);
      notify({
        type: NOTIFICATION_TYPES.FINAL_CONFIRMATION_REEXAMINING,
        project,
        to: owners.to,
        cc: owners.cc
      });
    }
  }, [
    activeProjectId,
    buildOwnerNotificationRecipients,
    buildRoundPerimeters,
    currentUserEmail,
    handleUpdateComplianceComments,
    notify
  ]);

  const handleDismissSaveFeedback = useCallback(() => {
    setSaveFeedback(null);
  }, []);

  const handleDismissSubmittedProjectNotice = useCallback(() => {
    setSubmittedProjectNotice(null);
  }, []);

  // Annuler une soumission n'envoie volontairement aucune notification (contrairement à
  // `notifyProjectSubmission`) : c'est un retrait discret, pas un événement à relayer aux
  // équipes compliance. Le projet garde son historique (réponses, analyse figée, date de
  // soumission) — seul son statut change, ce qui le sort de toutes les listes filtrées sur
  // `status === 'submitted'` (file compliance, projets publics, etc.).
  const handleCancelProjectSubmission = useCallback((projectId) => {
    if (!projectId) {
      return;
    }

    const targetProject = projectsRef.current.find((project) => project?.id === projectId);
    if (!targetProject || targetProject.status !== 'submitted' || !canManageProject(targetProject)) {
      return;
    }

    const now = new Date().toISOString();
    const updatedProject = {
      ...targetProject,
      status: 'cancelled',
      cancelledAt: now,
      lastUpdated: now
    };

    setProjects((prevProjects) => prevProjects.map((project) => (
      project.id === projectId ? updatedProject : project
    )));

    const expectedRowVersion = typeof updatedProject.rowVersion === 'number' ? updatedProject.rowVersion : undefined;
    autosaveQueueRef.current?.enqueue({
      project: updatedProject,
      expectedRowVersion
    });
  }, [canManageProject]);

  const handleReturnHomeFromCancelledSubmissionNotice = useCallback(() => {
    setCancelledSubmissionNotice(null);
    setScreen('home');
  }, []);

  const handleBackToQuestionnaire = useCallback(() => {
    const firstMissing = unansweredPreliminaryQuestions[0] || unansweredMandatoryQuestions[0];
    if (firstMissing) {
      const firstMissingId = firstMissing.id;
      const targetIndex = activeQuestions.findIndex(question => question.id === firstMissingId);
      if (targetIndex >= 0) {
        setCurrentQuestionIndex(targetIndex);
      }
    } else if (activeQuestions.length > 0) {
      const lastIndex = activeQuestions.length - 1;
      setCurrentQuestionIndex(prevIndex => {
        if (prevIndex > lastIndex) {
          return lastIndex;
        }
        return prevIndex;
      });
    }
    setValidationError(null);
    setScreen('questionnaire');
  }, [activeQuestions, unansweredMandatoryQuestions, unansweredPreliminaryQuestions]);

  const handleNavigateToQuestion = useCallback((questionId) => {
    const targetIndex = activeQuestions.findIndex(question => question.id === questionId);
    if (targetIndex >= 0) {
      setCurrentQuestionIndex(targetIndex);
    }
    setValidationError(null);
    setScreen('questionnaire');
  }, [activeQuestions]);

  const handleNavigateToQuestionFromReport = useCallback((questionId) => {
    setReturnToSynthesisAfterEdit(true);
    handleNavigateToQuestion(questionId);
  }, [handleNavigateToQuestion]);

  const handleReturnToSynthesisFromQuestionnaire = useCallback(() => {
    navigateToSynthesis();
  }, [navigateToSynthesis]);

  const handleProceedToShowcase = useCallback(() => {
    navigateToProjectShowcase();
  }, [navigateToProjectShowcase]);

  const syncStatusLabel = formatSyncStatusLabel(syncStatus, t);
  const syncStatusMeta = formatSyncMeta(syncStatus, t, language);

  const showcaseProjectId = showcaseProjectContext?.projectId || '';
  const canShareActiveProjectShowcase = useMemo(
    () => !isShowcaseSharedView && (isOnboardingActive || canManageProject(activeShowcaseProject)),
    [activeShowcaseProject, canManageProject, isOnboardingActive, isShowcaseSharedView]
  );
  const canConfigureActiveProjectShowcaseModes = useMemo(
    () => !isShowcaseSharedView && (isOnboardingActive || canManageProject(activeShowcaseProject)),
    [activeShowcaseProject, canManageProject, isOnboardingActive, isShowcaseSharedView]
  );
  const buildShowcaseShareUrl = useCallback((shareMode) => {
    if (!showcaseProjectId || typeof window === 'undefined') {
      return '';
    }

    const token = encodeShowcaseShareToken({
      projectId: showcaseProjectId,
      displayMode: shareMode === 'light' ? 'light' : 'full',
      commentsEnabled: showcaseShareCommentsEnabled,
      annotationVisibility: showcaseShareAnnotationVisibility === 'mine' ? 'mine' : 'all'
    });

    if (!token) {
      return '';
    }

    const url = new URL(window.location.href);
    // Le lien ne doit plus rien laisser paraître du mode d'affichage : on retire les anciens
    // paramètres (et le fragment `#showcase=`) pour ne laisser que le jeton.
    ['projectId', 'showcase', 'view', ...LEGACY_SHOWCASE_SHARE_PARAMS, SHOWCASE_SHARE_PARAM]
      .forEach((param) => url.searchParams.delete(param));
    url.searchParams.set(SHOWCASE_SHARE_PARAM, token);
    url.hash = '';
    return withWebViewEnv(url.toString());
  }, [showcaseProjectId, showcaseShareAnnotationVisibility, showcaseShareCommentsEnabled]);

  const showcaseShareUrl = useMemo(
    () => buildShowcaseShareUrl(showcaseShareMode),
    [buildShowcaseShareUrl, showcaseShareMode]
  );

  const handleOpenShowcaseShare = useCallback(() => {
    if (!showcaseProjectId || !canShareActiveProjectShowcase) {
      return;
    }

    setShowcaseShareMode(showcaseDisplayMode === 'light' ? 'light' : 'full');
    setShowcaseShareCommentsEnabled(false);
        setShowcaseShareAnnotationVisibility('all');
    setIsShowcaseShareOpen(true);
    setShowcaseShareFeedback('');
  }, [canShareActiveProjectShowcase, showcaseDisplayMode, showcaseProjectId]);

  const handleCloseShowcaseShare = useCallback(() => {
    setIsShowcaseShareOpen(false);
    setShowcaseShareFeedback('');
  }, []);
  const showcaseShareDialogRef = useModalDialog({
    isOpen: isShowcaseShareOpen && canShareActiveProjectShowcase,
    onClose: handleCloseShowcaseShare
  });
  const profileDialogRef = useModalDialog({
    isOpen: isProfileModalOpen,
    onClose: () => setIsProfileModalOpen(false)
  });
  const backOfficePromptDialogRef = useModalDialog({
    isOpen: isBackOfficePromptOpen,
    onClose: () => closeBackOfficePrompt(false)
  });

  useEffect(() => {
    if (!isShowcaseShareOpen) {
      return;
    }

    if (showcaseShareInputRef.current && typeof showcaseShareInputRef.current.focus === 'function') {
      showcaseShareInputRef.current.focus();
    }
  }, [isShowcaseShareOpen]);

  const handleCopyShowcaseLink = useCallback(async () => {
    if (!showcaseShareUrl) {
      return;
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(showcaseShareUrl);
        setShowcaseShareFeedback(t('app.showcaseShare.linkCopied'));
        return;
      }
    } catch (error) {
      // Fallback below.
    }

    if (typeof document !== 'undefined') {
      const input = document.getElementById('showcase-share-link');
      if (input && typeof input.select === 'function') {
        input.select();
        const copied = document.execCommand && document.execCommand('copy');
        if (copied) {
          setShowcaseShareFeedback(t('app.showcaseShare.linkCopied'));
          return;
        }
      }
    }

    setShowcaseShareFeedback(t('app.showcaseShare.copyFailed'));
  }, [showcaseShareUrl, t]);

  const handleDownloadShowcaseShortcut = useCallback(() => {
    if (!showcaseShareUrl || typeof window === 'undefined') {
      return;
    }

    // Un fichier .url (Internet Shortcut) est classé par Chrome/Edge parmi les extensions a
    // risque : quand il est genere cote client (blob, sans en-tetes serveur), le navigateur le
    // bloque et le fichier atterrit renomme en .download au lieu du raccourci attendu. Un .html
    // avec une redirection meta-refresh n'est pas concerne par ce blocage et fonctionne sur tous
    // les postes (le raccourci .url n'existait de toute facon que sous Windows).
    const escapedUrl = showcaseShareUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    const escapedLabel = showcaseShareUrl.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const shortcutContent = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<meta http-equiv="refresh" content="0; url=${escapedUrl}" />
<title>Vitrine du projet</title>
</head>
<body>
<p>Ouverture de la vitrine du projet... Si rien ne se passe, <a href="${escapedUrl}">cliquez ici</a> (${escapedLabel}).</p>
</body>
</html>
`;
    const blob = new Blob([shortcutContent], { type: 'text/html' });
    const fileName = `raccourci-showcase-${showcaseProjectId || 'projet'}.html`;
    const downloadUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');

    anchor.href = downloadUrl;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(downloadUrl);
    setShowcaseShareFeedback(t('app.showcaseShare.shortcutDownloaded'));
  }, [showcaseProjectId, showcaseShareUrl, t]);

  const handleToggleSharePointReinitSelection = useCallback((key) => {
    setSharePointReinitSelection((previous) => ({ ...previous, [key]: !previous[key] }));
  }, []);

  const handleSharePointReinitialization = useCallback(async () => {
    const selectedFileKeys = new Set(
      REFERENTIAL_SELECTION_KEYS.filter((key) => sharePointReinitSelection[key])
    );
    const includeRules = sharePointReinitSelection.rules !== false;
    const includeTeams = sharePointReinitSelection.teams !== false;
    const includeCommittees = sharePointReinitSelection.committees !== false;
    const signatureSnapshot = referentialSignatures;

    if (selectedFileKeys.size === 0 && !includeRules && !includeTeams && !includeCommittees) {
      setSharePointReinitState({
        inProgress: false,
        message: t('app.reinit.nothingSelected'),
        status: 'error'
      });
      return;
    }

    setSharePointReinitState({
      inProgress: true,
      message: t('app.reinit.checking'),
      status: 'pending'
    });

    try {
      const diagnostic = await diagnoseSharePointInstallation();
      const alreadyPublished = diagnostic.files.filter(
        (entry) => entry.present && selectedFileKeys.has(REFERENTIAL_FILE_NAME_TO_KEY[entry.name])
      );

      if (alreadyPublished.length > 0) {
        const confirmed = await requestConfirmation({
          title: t('common.confirmations.publishOverwrite.title'),
          message: `${t('app.reinit.confirmOverwritePrefix', { count: alreadyPublished.length }).trim()} ${t('app.reinit.confirmOverwriteSuffix')}`,
          confirmLabel: t('common.confirmations.publishOverwrite.confirm'),
          tone: 'warning'
        });

        if (!confirmed) {
          setSharePointReinitState({
            inProgress: false,
            message: t('app.reinit.cancelledPublish'),
            status: 'idle'
          });
          return;
        }
      }

      setSharePointReinitState({
        inProgress: true,
        message: t('app.reinit.publishing'),
        status: 'pending'
      });

      const summary = await reinitializeSharePointConfiguration(
        {
          questions,
          rules,
          teams,
          committees: normalizeValidationCommitteeConfig(validationCommitteeConfig).committees,
          riskLevelRules,
          riskWeights,
          projectFilters,
          inspirationFilters,
          inspirationFormFields,
          onboardingTourConfig,
          validationCommitteesEnabled: validationCommitteeConfig.enabled !== false,
          launchReminderDays,
          showcaseThemes,
          showcaseTemplates,
          currencies,
          adminEmails,
          technicalContactEmails,
          teamVisibility,
          helpManuals,
          projectSearchDefaults,
          environmentBanner,
          userEmail: currentUserEmail
        },
        { files: selectedFileKeys, rules: includeRules, teams: includeTeams, committees: includeCommittees }
      );

      const details = summary.lists
        .map((entry) => `${entry.name}: ${entry.count}`)
        .join(' · ');

      setSharePointReinitState({
        inProgress: false,
        message: t('app.reinit.publishedSuccess', { library: summary.libraryName, details }),
        status: 'success'
      });
      setPublishedReferentialSignatures((previous) => {
        const next = { ...(previous || {}) };
        selectedFileKeys.forEach((key) => {
          next[key] = signatureSnapshot[key];
        });
        return next;
      });
    } catch (error) {
      setSharePointReinitState({
        inProgress: false,
        message: error?.message || t('app.reinit.failedGeneric'),
        status: 'error'
      });
    }
  }, [
    adminEmails,
    technicalContactEmails,
    teamVisibility,
    helpManuals,
    projectSearchDefaults,
    environmentBanner,
    launchReminderDays,
    currentUserEmail,
    inspirationFilters,
    inspirationFormFields,
    onboardingTourConfig,
    projectFilters,
    questions,
    referentialSignatures,
    riskLevelRules,
    riskWeights,
    rules,
    sharePointReinitSelection,
    showcaseThemes,
    showcaseTemplates,
    currencies,
    t,
    teams,
    validationCommitteeConfig
  ]);

  const handleTogglePublishSettingsSelection = useCallback((key) => {
    setPublishSettingsSelection((previous) => ({ ...previous, [key]: !previous[key] }));
  }, []);

  const handlePublishReferentialSettings = useCallback(async () => {
    const selectedKeys = new Set(
      REFERENTIAL_SELECTION_KEYS.filter((key) => publishSettingsSelection[key])
    );
    const signatureSnapshot = referentialSignatures;

    if (selectedKeys.size === 0) {
      setSharePointPublishSettingsState({
        inProgress: false,
        message: t('app.publishSettings.nothingSelected'),
        status: 'error'
      });
      return;
    }

    setSharePointPublishSettingsState({
      inProgress: true,
      message: t('app.publishSettings.checking'),
      status: 'pending'
    });

    try {
      const diagnostic = await diagnoseSharePointInstallation();
      const alreadyPublished = diagnostic.files.filter(
        (entry) => entry.present && selectedKeys.has(REFERENTIAL_FILE_NAME_TO_KEY[entry.name])
      );

      if (alreadyPublished.length > 0) {
        const confirmed = await requestConfirmation({
          title: t('common.confirmations.publishOverwrite.title'),
          message: `${t('app.publishSettings.confirmOverwritePrefix', { count: alreadyPublished.length }).trim()} ${t('app.publishSettings.confirmOverwriteSuffix')}`,
          confirmLabel: t('common.confirmations.publishOverwrite.confirm'),
          tone: 'warning'
        });

        if (!confirmed) {
          setSharePointPublishSettingsState({
            inProgress: false,
            message: t('app.publishSettings.cancelledPublish'),
            status: 'idle'
          });
          return;
        }
      }

      setSharePointPublishSettingsState({
        inProgress: true,
        message: t('app.publishSettings.publishing'),
        status: 'pending'
      });

      const summary = await publishReferentialSettings(
        {
          questions,
          riskLevelRules,
          riskWeights,
          projectFilters,
          inspirationFilters,
          inspirationFormFields,
          onboardingTourConfig,
          validationCommitteesEnabled: validationCommitteeConfig.enabled !== false,
          launchReminderDays,
          showcaseThemes,
          showcaseTemplates,
          currencies,
          adminEmails,
          technicalContactEmails,
          teamVisibility,
          helpManuals,
          projectSearchDefaults,
          environmentBanner
        },
        selectedKeys
      );

      const details = summary.lists
        .map((entry) => `${entry.name}: ${entry.count}`)
        .join(' · ');

      setSharePointPublishSettingsState({
        inProgress: false,
        message: t('app.publishSettings.publishedSuccess', { library: summary.libraryName, details }),
        status: 'success'
      });
      setPublishedReferentialSignatures((previous) => {
        const next = { ...(previous || {}) };
        selectedKeys.forEach((key) => {
          next[key] = signatureSnapshot[key];
        });
        return next;
      });
    } catch (error) {
      setSharePointPublishSettingsState({
        inProgress: false,
        message: error?.message || t('app.publishSettings.failedGeneric'),
        status: 'error'
      });
    }
  }, [
    adminEmails,
    technicalContactEmails,
    teamVisibility,
    helpManuals,
    projectSearchDefaults,
    environmentBanner,
    launchReminderDays,
    inspirationFilters,
    inspirationFormFields,
    onboardingTourConfig,
    projectFilters,
    publishSettingsSelection,
    questions,
    referentialSignatures,
    riskLevelRules,
    riskWeights,
    showcaseThemes,
    showcaseTemplates,
    currencies,
    t,
    validationCommitteeConfig
  ]);

  // Publie un seul référentiel-fichier depuis l'onglet qui l'édite (Questions, Niveaux de
  // risque, Pondérations, Thèmes de vitrine, ou l'un des quatre onglets qui alimentent
  // settings.json) — même route que le bouton groupé de l'onglet Administrateurs, mais sans
  // diagnostic ni confirmation préalables pour rester rapide dans le flux d'édition courant.
  const handlePublishSingleReferential = useCallback(async (key) => {
    if (!REFERENTIAL_SELECTION_KEYS.includes(key)) {
      return;
    }

    const signatureSnapshot = referentialSignatures[key];

    setReferentialPublishState((previous) => ({
      ...previous,
      [key]: { inProgress: true, message: t('app.publishSettings.publishing'), status: 'pending' }
    }));

    try {
      await publishReferentialSettings(
        {
          questions,
          riskLevelRules,
          riskWeights,
          projectFilters,
          inspirationFilters,
          inspirationFormFields,
          onboardingTourConfig,
          validationCommitteesEnabled: validationCommitteeConfig.enabled !== false,
          launchReminderDays,
          showcaseThemes,
          showcaseTemplates,
          currencies,
          adminEmails,
          technicalContactEmails,
          teamVisibility,
          helpManuals,
          projectSearchDefaults,
          environmentBanner
        },
        new Set([key])
      );

      setPublishedReferentialSignatures((previous) => ({
        ...(previous || {}),
        [key]: signatureSnapshot
      }));
      setReferentialPublishState((previous) => ({
        ...previous,
        [key]: { inProgress: false, message: t('app.publishSettings.itemPublishedSuccess'), status: 'success' }
      }));
    } catch (error) {
      setReferentialPublishState((previous) => ({
        ...previous,
        [key]: {
          inProgress: false,
          message: error?.message || t('app.publishSettings.failedGeneric'),
          status: 'error'
        }
      }));
    }
  }, [
    adminEmails,
    technicalContactEmails,
    teamVisibility,
    helpManuals,
    projectSearchDefaults,
    environmentBanner,
    launchReminderDays,
    inspirationFilters,
    inspirationFormFields,
    onboardingTourConfig,
    projectFilters,
    questions,
    referentialSignatures,
    riskLevelRules,
    riskWeights,
    showcaseThemes,
    showcaseTemplates,
    currencies,
    t,
    validationCommitteeConfig
  ]);

  return (
    <div className={`flex min-h-screen flex-col ${annotationOffsetClass}`}>
      {isSimulatedSession && (
        <ImpersonationBanner simulatedEmail={currentUserEmail} realEmail={realUserEmail} />
      )}
      {isAdminConsole && <AdminConsoleBanner adminEmail={realUserEmail} />}

      {appNotice && (
        <div
          role="status"
          className="w-full border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          data-testid="app-notice"
        >
          <div className="mx-auto flex max-w-3xl items-start justify-between gap-3">
            <span>{appNotice}</span>
            <button
              type="button"
              onClick={() => setAppNotice('')}
              className="whitespace-nowrap rounded-lg border border-amber-300 px-2 py-0.5 text-xs font-medium hover:bg-amber-100"
            >
              {t('app.banners.close')}
            </button>
          </div>
        </div>
      )}

      {!isOnline && (
        <div
          role="alert"
          className="sticky top-0 z-50 w-full border-b border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800"
        >
          <div className="mx-auto max-w-2xl">{t('app.banners.offline')}</div>
        </div>
      )}

      {sharePointSync.state === 'loading' && (
        <div
          role="status"
          className="sticky top-0 z-50 w-full border-b border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800"
        >
          <div className="mx-auto max-w-2xl">{t('app.banners.syncing')}</div>
        </div>
      )}

      {sharePointSync.state === 'partial' && (
        <div
          role="status"
          className="sticky top-0 z-50 w-full border-b border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800"
        >
          <div className="mx-auto max-w-2xl">
            {t('app.banners.partialPrefix')}{sharePointSync.message}{t('app.banners.partialSuffix')}
          </div>
        </div>
      )}

      {sharePointSync.state === 'error' && (
        <div
          role="alert"
          className="sticky top-0 z-50 w-full border-b border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <div className="mx-auto max-w-2xl">
            {t('app.banners.errorPrefix')}{sharePointSync.message}{t('app.banners.errorSuffix')}
          </div>
        </div>
      )}

      {sharePointSync.state === 'session-expired' && (
        <div
          role="alert"
          className="sticky top-0 z-50 w-full border-b border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <div className="mx-auto max-w-2xl">
            {t('app.banners.sessionExpired')}{' '}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="font-medium underline"
            >
              {t('app.banners.reloadPage')}
            </button>{' '}
            {t('app.banners.reconnectSuffix')}
          </div>
        </div>
      )}

      {persistenceError && (
        <div
          role="alert"
          className="sticky top-0 z-50 w-full border-b border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-900"
        >
          <div className="mx-auto flex max-w-2xl items-start justify-between gap-3">
            <span>{t('app.banners.persistenceError')}</span>
            <button
              type="button"
              onClick={() => setPersistenceError(false)}
              className="whitespace-nowrap rounded-lg border border-yellow-300 px-2 py-0.5 text-xs font-medium hover:bg-yellow-100"
            >
              {t('app.banners.close')}
            </button>
          </div>
        </div>
      )}
      {orphanCommitteePassages.length > 0 && activeProject && canManageProject(activeProject)
        && (screen === 'questionnaire' || screen === 'synthesis') && (
        <div role="alert" className="w-full border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" data-testid="committee-orphan-passages">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
            <span>
              {t('committeeSessions.orphan.message', {
                committees: Array.from(new Set(orphanCommitteePassages.map((entry) => entry.committee?.name || entry.session.committeeId))).join(', ')
              })}
            </span>
            <button
              type="button"
              onClick={() => {
                orphanCommitteePassages.forEach(({ session, passage }) => {
                  runCommitteeSessionAction(session.id, { type: 'unbook', passageId: passage.id });
                });
              }}
              className="whitespace-nowrap rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-amber-100"
            >
              {t('committeeSessions.orphan.release')}
            </button>
          </div>
          <p className="mx-auto mt-1 max-w-3xl text-xs text-amber-800">{t('committeeSessions.orphan.hint')}</p>
        </div>
      )}
      <AnnotationLayer
        isActive={isAnnotationModeEnabled && screen === 'showcase'}
        suppressIntro={isOnboardingActive || Boolean(pendingShowcaseNoteFocus)}
        hideToolbar={isOnboardingActive && onboardingStepId === 'showcase-back-to-report'}
        projectName={showcaseProjectContext?.projectName || ''}
        onExit={handleToggleAnnotationMode}
        isEditing={isShowcaseEditing}
        notes={annotationNotes}
        activeContextId={activeAnnotationContextKey}
        sourceColors={annotationSources}
        autoFocusNoteId={autoFocusAnnotationId}
        onAutoFocusComplete={() => setAutoFocusAnnotationId(null)}
        focusNote={pendingShowcaseNoteFocus}
        onFocusNoteHandled={() => setPendingShowcaseNoteFocus(null)}
        canCloseNotes={canCloseAnnotationNotes}
        noteVisibilityMode={isShowcaseSharedView ? showcaseAnnotationVisibilityMode : 'all'}
        currentSourceId={currentUserDisplayName || ''}
        onNoteChange={handleAnnotationTextChange}
        onNoteCommit={commitAnnotationNote}
        onNoteClose={handleCloseAnnotationNote}
        onNoteDelete={handleDeleteAnnotationNote}
        canDeleteNote={canDeleteAnnotationNote}
        onNoteReply={handleAddAnnotationReply}
      />

      <div id="tour-onboarding-anchor" className="sr-only" aria-hidden="true">
        {t('app.nav.guideLabel')}
      </div>
      {environmentBanner.enabled && !shouldHideMainNav && (
        <div
          data-testid="environment-banner"
          role="note"
          className="px-4 py-1 text-center text-xs font-semibold tracking-wide"
          style={ENVIRONMENT_BANNER_STYLES[environmentBanner.tone] || ENVIRONMENT_BANNER_STYLES.amber}
        >
          {getEnvironmentBannerText(environmentBanner, t('app.environmentBanner.defaultLabel'))}
        </div>
      )}
      {!shouldShowOnboarding && !shouldHideMainNav && (
      <nav className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-3 sm:py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3 self-center">
              <button
                type="button"
                onClick={() => setScreen('home')}
                className="flex items-center space-x-3 rounded-lg bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                aria-label={t('app.nav.logoHomeAriaLabel')}
                title={t('app.nav.logoHomeAriaLabel')}
              >
                <img
                  src={HEADER_LOGO_PATH}
                  alt=""
                  className="h-12 w-auto shrink-0 object-contain"
                  aria-hidden="true"
                />
                <h1 className="text-lg font-bold text-gray-800 sm:text-xl">Project Navigator</h1>
              </button>
            </div>

            <div
              className="flex flex-row flex-wrap items-center justify-center gap-2 sm:gap-3 lg:justify-end"
              role="group"
              aria-label={t('app.nav.groupAriaLabel')}
            >
              {screen === 'showcase' && (
                <button
                  type="button"
                  onClick={handleToggleAnnotationMode}
                  className={`order-first sm:order-last inline-flex h-10 px-4 items-center justify-center gap-2 rounded-lg border text-blue-700 shadow-sm transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    isAnnotationModeEnabled ? 'bg-blue-50 border-blue-200' : 'bg-white border-blue-100'
                  }`}
                  aria-pressed={isAnnotationModeEnabled}
                  aria-label={isAnnotationModeEnabled ? t('app.nav.annotationOn') : t('app.nav.annotationOff')}
                  title={isAnnotationModeEnabled ? t('app.nav.annotationOn') : t('app.nav.annotationOff')}
                  data-annotation-ui="true"
                  data-tour-id="showcase-comment-toggle"
                >
                  <MessageSquare className="h-5 w-5" />
                  <span className="hidden sm:inline">{t('app.nav.commentLabel')}</span>
                </button>
              )}
              {screen === 'showcase' && canShareActiveProjectShowcase && (
                <button
                  type="button"
                  onClick={handleOpenShowcaseShare}
                  className="order-first sm:order-last inline-flex h-10 px-4 items-center justify-center gap-2 rounded-lg border bg-white border-blue-100 text-blue-700 shadow-sm transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  aria-label={t('app.nav.shareShowcase')}
                  title={t('app.nav.shareShowcase')}
                  data-tour-id="showcase-share-trigger"
                >
                  <Link className="h-5 w-5" />
                  <span className="hidden sm:inline">{t('app.nav.shareSrOnly')}</span>
                </button>
              )}
              {mode === 'user' && screen === 'showcase' && showcaseProjectContext && (
                <button
                  type="button"
                  onClick={handleReturnToComplianceReport}
                  className="px-4 py-2 rounded-lg font-medium text-sm sm:text-base transition-all bg-blue-600 text-white"
                  aria-label={t('app.nav.returnToReport')}
                  title={t('app.nav.returnToReport')}
                  data-tour-id="showcase-back-to-report"
                >
                  {t('app.nav.reportSummaryLabel')}
                </button>
              )}
              {mode === 'user' && screen === 'home' && (
                <button
                  type="button"
                  onClick={handleStartOnboarding}
                  className={`px-4 py-2 rounded-lg font-medium text-sm sm:text-base transition-all flex items-center justify-center gap-2 ${
                    isOnboardingActive
                      ? 'bg-blue-600 text-white'
                      : tourGuideStatus === 'ready'
                        ? 'bg-white text-blue-600 border border-blue-200 hover:bg-blue-50'
                        : 'bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed'
                  }`}
                  disabled={tourGuideStatus !== 'ready' || isOnboardingActive}
                  data-tour-id="nav-onboarding-trigger"
                  aria-live="polite"
                  aria-label={
                    tourGuideStatus === 'loading'
                      ? t('app.nav.guideLoadingAria')
                      : tourGuideStatus === 'error'
                        ? t('app.nav.guideErrorAria')
                        : t('app.nav.guideLaunchAria')
                  }
                  title={
                    tourGuideStatus === 'error'
                      ? t('app.nav.guideErrorTitle')
                      : undefined
                  }
                >
                  {tourGuideStatus === 'loading' ? (
                    <span className="loading-spinner" aria-hidden="true" />
                  ) : (
                    <Sparkles className="text-lg sm:text-xl" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">
                    {tourGuideStatus === 'loading'
                      ? t('app.nav.guidePreparing')
                      : tourGuideStatus === 'error'
                        ? t('app.nav.guideUnavailable')
                        : t('app.nav.guideLabel')}
                  </span>
                </button>
              )}
              {mode === 'user' && screen !== 'home' && (
                <button
                  type="button"
                  onClick={() => setScreen('home')}
                  className={`px-4 py-2 rounded-lg font-medium text-sm sm:text-base transition-all bg-gray-100 text-gray-700 hover:bg-gray-200`}
                  aria-pressed={false}
                  aria-label={t('app.nav.backToHomeAriaLabel')}
                >
                  {t('app.nav.backToHomeLabel')}
                </button>
              )}
              {mode === 'user' && screen === 'home' && (
                <a
                  href="https://forms.cloud.microsoft/e/92Dm7HM5du"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-medium text-sm sm:text-base transition-all text-white bg-gradient-to-r from-pink-500 via-red-500 to-yellow-500 hover:from-pink-600 hover:via-red-600 hover:to-yellow-600 focus-visible:ring-pink-400"
                  aria-label={t('app.nav.feedbackAriaLabel')}
                >
                  <Sparkles className="text-lg sm:text-xl" aria-hidden="true" />
                  <span className="hidden sm:inline">{t('app.nav.feedbackLabel')}</span>
                </a>
              )}
              {mode === 'admin' && (
                <button
                  type="button"
                  onClick={handleReturnToProjectMode}
                  className={`px-4 py-2 rounded-lg font-medium text-sm sm:text-base transition-all ${
                    mode === 'user'
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                  aria-pressed={mode === 'user'}
                  aria-label={t('app.nav.switchToProjectModeAriaLabel')}
                >
                  {t('app.nav.switchToProjectModeLabel')}
                </button>
              )}
              {!isAdminMode && (isCurrentUserAdmin || hasScopedBackOfficeAccess || isSharedPasswordEntryAvailable) && (
                <button
                  type="button"
                  onClick={handleActivateAdminOnHome}
                  className={`px-4 py-2 rounded-lg font-medium text-sm sm:text-base transition-all flex items-center justify-center ${
                    isAdminBackOfficeView
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                  aria-pressed={isAdminBackOfficeView}
                  aria-label={t('app.nav.accessBackOffice')}
                  title={t('app.nav.accessBackOffice')}
                >
                  <Lock className="text-lg sm:text-xl" />
                  <span className="sr-only">{t('app.nav.accessBackOffice')}</span>
                </button>
              )}
              {isAdminMode && screen === 'home' && !isAdminBackOfficeView && (
                <button
                  type="button"
                  onClick={handleBackOfficeClick}
                  className={`px-4 py-2 rounded-lg font-medium text-sm sm:text-base transition-all flex items-center justify-center gap-3 ${
                    isAdminBackOfficeView
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                  aria-pressed={isAdminBackOfficeView}
                  aria-label={t('app.nav.accessBackOffice')}
                  title={t('app.nav.accessBackOffice')}
                >
                  <span>{t('app.nav.accessBackOffice')}</span>
                  <Settings className="text-lg sm:text-xl" aria-hidden="true" />
                </button>
              )}
              {backOfficeAuthError && (
                <p className="w-full text-sm text-red-600 sm:w-auto" role="alert">
                  {backOfficeAuthError}
                </p>
              )}
              {mode === 'user' && screen === 'home'
                && (hasCommitteePassages || onboardingStepId === 'compliance-committee-passages') && (
                <button
                  type="button"
                  onClick={handleOpenMyCommitteePassages}
                  className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border bg-white border-gray-200 text-gray-700 shadow-sm transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  aria-label={t('committeeSessions.myPassages.navAriaLabel', { count: upcomingCommitteePassagesCount })}
                  title={t('committeeSessions.myPassages.title')}
                  data-tour-id="nav-committee-passages"
                  data-testid="nav-committee-passages"
                >
                  <Calendar className="h-5 w-5" aria-hidden="true" />
                  {upcomingCommitteePassagesCount > 0 && (
                    <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-xs font-bold text-white" aria-hidden="true">
                      {upcomingCommitteePassagesCount}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsProfileModalOpen(true)}
                className="order-last inline-flex h-10 w-10 shrink-0 items-center justify-center self-center rounded-full border bg-white border-gray-200 text-gray-700 shadow-sm transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                aria-label={t('profile.openButtonAriaLabel')}
                title={t('profile.openButtonAriaLabel')}
                data-testid="nav-profile-button"
              >
                <UserCircle className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>
      </nav>
      )}
      {screen === 'showcase'
        && showcaseNextStepProjectId
        && showcaseProjectContext?.projectId === showcaseNextStepProjectId
        && (showcaseProjectContext?.status || 'draft') === 'draft'
        && !isShowcaseSharedView
        && !isOnboardingActive && (
        <div
          role="status"
          className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-amber-900"
          data-testid="showcase-next-step"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
            <div className="text-sm">
              <p className="font-semibold">{t('app.showcaseNextStep.title')}</p>
              <p className="mt-0.5 text-amber-800">{t('app.showcaseNextStep.body')}</p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleReturnToComplianceReport}
                className={buttonClass('primary', 'md')}
              >
                {t('app.showcaseNextStep.action')}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setShowcaseNextStepProjectId(null)}
                className={buttonClass('ghost', 'md')}
              >
                {t('app.showcaseNextStep.dismiss')}
              </button>
            </div>
          </div>
        </div>
      )}

      {isProfileModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start sm:items-center justify-center px-4 py-6 bg-black bg-opacity-50 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-modal-title"
          ref={profileDialogRef}
        >
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full my-4 sm:my-8 p-6 sm:p-8 space-y-6 overflow-y-auto hv-modal-panel">
            <div className="text-center">
              <h2 id="profile-modal-title" className="text-xl font-semibold text-gray-800">
                {t('profile.title')}
              </h2>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium text-gray-700">{t('profile.scopeSection.heading')}</p>
              <ActivityScopeSelector value={profileDraftScope} onChange={setProfileDraftScope} />
            </div>
            <div className="space-y-2">
              <label htmlFor="profile-language-select" className="text-sm font-medium text-gray-700">
                {t('profile.languageSection.heading')}
              </label>
              <select
                id="profile-language-select"
                value={language}
                onChange={(event) => setLanguage(event.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
              >
                {SUPPORTED_LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {LANGUAGE_LABELS[code]}
                  </option>
                ))}
              </select>
            </div>
            {currentUserTeams.length > 0 && (
              <div className="space-y-3 border-t border-gray-100 pt-5">
                <p className="text-sm font-medium text-gray-700">{t('profile.claimCopySection.heading')}</p>
                <div className="space-y-2" role="list">
                  {currentUserTeams.map((team) => {
                    const teamLabel = resolveLocalizedText(team.name, language) || team.id;
                    return (
                      <div key={`profile-claim-copy-${team.id}`} role="listitem">
                        <label className="flex items-start gap-2 text-sm text-gray-700">
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={normalizeTeamPreferences(profileDraftTeamPreferences)[team.id]?.claimCopy !== false}
                            onChange={(event) => handleToggleProfileTeamCopy(team.id, event.target.checked)}
                          />
                          <span>{t('profile.claimCopySection.teamLabel', { team: teamLabel })}</span>
                        </label>
                        <label className="mt-1 flex items-start gap-2 text-sm text-gray-700">
                          <input
                            type="checkbox"
                            className="mt-1"
                            data-testid={`profile-complete-validation-copy-${team.id}`}
                            checked={normalizeTeamPreferences(profileDraftTeamPreferences)[team.id]?.completeValidationCopy === true}
                            onChange={(event) => handleToggleProfileCompleteValidationCopy(team.id, event.target.checked)}
                          />
                          <span>{t('profile.completeValidationSection.teamLabel', { team: teamLabel })}</span>
                        </label>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3">
                  <p className="text-sm font-medium text-gray-700">{t('profile.absenceSection.heading')}</p>
                  <p className="text-xs text-gray-500">{t('profile.absenceSection.description')}</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="text-xs font-medium text-gray-600">
                      {t('profile.absenceSection.fromLabel')}
                      <input
                        type="date"
                        value={profileDraftAbsence.from}
                        onChange={(event) => setProfileDraftAbsence((previous) => ({ ...previous, from: event.target.value }))}
                        className="mt-1 w-full rounded-lg border border-gray-300 px-2 py-1.5 text-sm text-gray-700"
                      />
                    </label>
                    <label className="text-xs font-medium text-gray-600">
                      {t('profile.absenceSection.toLabel')}
                      <input
                        type="date"
                        value={profileDraftAbsence.to}
                        onChange={(event) => setProfileDraftAbsence((previous) => ({ ...previous, to: event.target.value }))}
                        className="mt-1 w-full rounded-lg border border-gray-300 px-2 py-1.5 text-sm text-gray-700"
                      />
                    </label>
                  </div>
                  <label className="block text-xs font-medium text-gray-600">
                    {t('profile.absenceSection.backupLabel')}
                    <select
                      value={profileDraftAbsence.backupEmail}
                      onChange={(event) => setProfileDraftAbsence((previous) => ({ ...previous, backupEmail: event.target.value }))}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-2 py-1.5 text-sm text-gray-700"
                    >
                      <option value="">{t('profile.absenceSection.backupNone')}</option>
                      {profileBackupCandidates.map((candidate) => (
                        <option key={`profile-backup-${candidate}`} value={candidate}>{candidate}</option>
                      ))}
                    </select>
                  </label>
                  {profileDraftAbsence.backupEmail && (
                    <p className="text-xs text-gray-500">{t('profile.absenceSection.backupHint')}</p>
                  )}
                </div>
              </div>
            )}
            {hasCommitteePassages && (
              <button
                type="button"
                onClick={handleOpenMyCommitteePassages}
                className="inline-flex items-center gap-2 text-sm font-semibold text-blue-700 hover:text-blue-800"
                data-testid="profile-committee-passages"
              >
                <Calendar className="h-4 w-4" aria-hidden="true" />
                {t('committeeSessions.myPassages.profileLink')}
              </button>
            )}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsProfileModalOpen(false)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg font-medium text-gray-700 transition-all"
              >
                {t('profile.closeButton')}
              </button>
              <button
                type="button"
                onClick={handleSaveProfileFromModal}
                disabled={profileDraftScope.length === 0}
                className={`px-4 py-2 rounded-lg font-medium text-white transition-all ${
                  profileDraftScope.length === 0 ? 'bg-gray-300 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {t('profile.saveButton')}
              </button>
            </div>
          </div>
        </div>
      )}

      {isShowcaseShareOpen && canShareActiveProjectShowcase && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6 bg-black bg-opacity-50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="showcase-share-title"
          ref={showcaseShareDialogRef}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 sm:p-8 space-y-4 hv-modal-panel"
            data-tour-id="showcase-share-dialog"
          >
            <div className="text-center">
              <h2 id="showcase-share-title" className="text-xl font-semibold text-gray-800">
                {t('app.showcaseShare.title')}
              </h2>
              <p className="mt-2 text-sm text-gray-600">{t('app.showcaseShare.description')}</p>
            </div>
            <div className="space-y-3">
              <label htmlFor="showcase-share-link" className="text-sm font-medium text-gray-700">
                {t('app.showcaseShare.linkLabel')}
              </label>
              <input
                id="showcase-share-link"
                type="text"
                value={showcaseShareUrl}
                ref={showcaseShareInputRef}
                readOnly
                className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800"
              />
              {showcaseShareFeedback && (
                <p className="text-sm text-blue-600">{showcaseShareFeedback}</p>
              )}
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium text-gray-700">{t('app.showcaseShare.displayModeLabel')}</p>
              <div className="inline-flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowcaseShareMode('full')}
                  className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                    showcaseShareMode === 'full'
                      ? 'border-blue-200 bg-blue-50 text-blue-700 shadow-sm'
                      : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                  }`}
                  aria-pressed={showcaseShareMode === 'full'}
                >
                  {t('app.showcaseShare.fullMode')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowcaseShareMode('light')}
                  className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                    showcaseShareMode === 'light'
                      ? 'border-blue-200 bg-blue-50 text-blue-700 shadow-sm'
                      : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                  }`}
                  aria-pressed={showcaseShareMode === 'light'}
                >
                  {t('app.showcaseShare.lightMode')}
                </button>
              </div>
              <p className="text-xs text-gray-500">{t('app.showcaseShare.lightModeHint')}</p>
            </div>
            <div className="space-y-2">
              <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-gray-300 text-blue-600"
                  checked={showcaseShareCommentsEnabled}
                  onChange={(event) => setShowcaseShareCommentsEnabled(event.target.checked)}
                />
                {t('app.showcaseShare.commentsEnabledLabel')}
              </label>
              <p className="text-xs text-gray-500">{t('app.showcaseShare.commentsHint')}</p>
              {showcaseShareCommentsEnabled && (
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">{t('app.showcaseShare.postItVisibilityLabel')}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setShowcaseShareAnnotationVisibility('all')}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        showcaseShareAnnotationVisibility === 'all'
                          ? 'border-blue-200 bg-blue-50 text-blue-700'
                          : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                      }`}
                      aria-pressed={showcaseShareAnnotationVisibility === 'all'}
                    >
                      {t('app.showcaseShare.allPostIts')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowcaseShareAnnotationVisibility('mine')}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        showcaseShareAnnotationVisibility === 'mine'
                          ? 'border-blue-200 bg-blue-50 text-blue-700'
                          : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                      }`}
                      aria-pressed={showcaseShareAnnotationVisibility === 'mine'}
                    >
                      {t('app.showcaseShare.onlyMyPostIts')}
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={handleCopyShowcaseLink}
                className="px-4 py-2 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
              >
                {t('app.showcaseShare.copyLink')}
              </button>
              <button
                type="button"
                onClick={handleDownloadShowcaseShortcut}
                className="px-4 py-2 bg-white text-blue-700 font-medium rounded-lg border border-blue-200 hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
              >
                {t('app.showcaseShare.downloadShortcut')}
              </button>
            </div>
            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleCloseShowcaseShare}
                className="text-sm text-gray-500 hover:text-gray-700"
              >
                {t('app.showcaseShare.close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {isBackOfficePromptOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="backoffice-auth-title"
          ref={backOfficePromptDialogRef}
        >
          <div className="absolute inset-0 bg-gray-900/50" onClick={() => closeBackOfficePrompt(false)} aria-hidden="true" />
          <form
            onSubmit={handleBackOfficePromptSubmit}
            className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="text-center">
              <h2 id="backoffice-auth-title" className="text-xl font-semibold text-gray-800">
                {t('app.backOfficeAuth.title')}
              </h2>
              <p className="mt-2 text-sm text-gray-600">{t('app.backOfficeAuth.description')}</p>
            </div>
            <div className="mt-5 space-y-3">
              <label htmlFor="backoffice-password" className="text-sm font-medium text-gray-700">
                {t('app.backOfficeAuth.passwordLabel')}
              </label>
              <input
                id="backoffice-password"
                type="password"
                value={backOfficePromptValue}
                onChange={(event) => setBackOfficePromptValue(event.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                placeholder={t('app.backOfficeAuth.passwordPlaceholder')}
              />
              {backOfficePromptError && (
                <p className="text-sm text-red-600" role="alert">
                  {backOfficePromptError}
                </p>
              )}
            </div>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={() => closeBackOfficePrompt(false)}
                className="px-4 py-2 bg-white text-gray-700 font-medium rounded-lg border border-gray-200 hover:bg-gray-50"
              >
                {t('app.backOfficeAuth.cancel')}
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700"
              >
                {t('app.backOfficeAuth.unlock')}
              </button>
            </div>
          </form>
        </div>
      )}

      <main id="main-content" tabIndex="-1" className="flex-1 focus:outline-none">
        {!isHydrated ? (
          <div className="flex min-h-[60vh] items-center justify-center">
            <LoadingFallback
              label={t('app.loading.homeLabel')}
              hint={t('app.loading.homeHint')}
            />
          </div>
        ) : shouldShowOnboarding ? (
          <Suspense fallback={(<LoadingFallback label={t('app.loading.screenLabel')} hint={t('app.loading.screenHint')} />)}>
            <LazyOnboardingScreen
              onComplete={(scope) => handleSaveUserProfile({ activityScope: scope })}
              onStartTour={() => {
                handleSaveUserProfile({ hasCompletedOnboarding: true });
                handleStartOnboarding();
              }}
              onSkipTour={() => handleSaveUserProfile({ hasCompletedOnboarding: true })}
            />
          </Suspense>
        ) : isAdminBackOfficeView ? (
          <AdminBackOfficeErrorBoundary onRecover={handleReturnToProjectMode}>
            <Suspense
              fallback={(
                <LoadingFallback
                  label={t('app.loading.backOfficeLabel')}
                  hint={t('app.loading.backOfficeHint')}
                />
              )}
            >
              <LazyBackOffice
                launchSignals={launchSignalsByProject}
                launchReminderDays={launchReminderDays}
                setLaunchReminderDays={setLaunchReminderDays}
                projects={liveProjects}
                questions={questions}
                setQuestions={setQuestions}
                rules={rules}
                setRules={setRules}
                riskLevelRules={riskLevelRules}
                setRiskLevelRules={setRiskLevelRules}
                riskWeights={riskWeights}
                setRiskWeights={setRiskWeights}
                teams={teams}
                setTeams={setTeams}
                showcaseThemes={showcaseThemes}
                setShowcaseThemes={setShowcaseThemes}
                showcaseTemplates={showcaseTemplates}
                setShowcaseTemplates={setShowcaseTemplates}
                currencies={currencies}
                setCurrencies={setCurrencies}
                projectFilters={projectFilters}
                setProjectFilters={updateProjectFilters}
                inspirationFilters={inspirationFilters}
                setInspirationFilters={updateInspirationFilters}
                inspirationFormFields={inspirationFormFields}
                setInspirationFormFields={updateInspirationFormFields}
                onboardingTourConfig={onboardingTourConfig}
                setOnboardingTourConfig={setOnboardingTourConfig}
                validationCommitteeConfig={validationCommitteeConfig}
                setValidationCommitteeConfig={setValidationCommitteeConfig}
                adminEmails={adminEmails}
                setAdminEmails={setAdminEmails}
                technicalContactEmails={technicalContactEmails}
                setTechnicalContactEmails={setTechnicalContactEmails}
                teamVisibility={teamVisibility}
                setTeamVisibility={(next) => setTeamVisibility(normalizeTeamVisibility(next))}
                environmentBanner={environmentBanner}
                setEnvironmentBanner={(next) => setEnvironmentBanner(normalizeEnvironmentBanner(next))}
                complianceSampleProjects={complianceSampleProjects}
                setComplianceSampleProjects={setComplianceSampleProjects}
                currentUserEmail={currentUserEmail}
                isCurrentUserAdmin={isCurrentUserAdmin}
                activityScope={activityScope}
                onSharePointReinitialize={handleSharePointReinitialization}
                sharePointReinitializeState={sharePointReinitState}
                sharePointReinitSelection={sharePointReinitSelection}
                onToggleSharePointReinitSelection={handleToggleSharePointReinitSelection}
                onPublishReferentialSettings={handlePublishReferentialSettings}
                publishReferentialSettingsState={sharePointPublishSettingsState}
                publishSettingsSelection={publishSettingsSelection}
                onTogglePublishSettingsSelection={handleTogglePublishSettingsSelection}
                unpublishedReferentials={unpublishedReferentials}
                referentialPublishState={referentialPublishState}
                onPublishSingleReferential={handlePublishSingleReferential}
                sampleProjectsQueueRef={sampleProjectsQueueRef}
                sampleProjectServerMetaRef={sampleProjectServerMetaRef}
                rulesQueueRef={rulesQueueRef}
                teamsQueueRef={teamsQueueRef}
                committeesQueueRef={committeesQueueRef}
                committeeServerMetaRef={committeeServerMetaRef}
                ruleServerMetaRef={ruleServerMetaRef}
                teamServerMetaRef={teamServerMetaRef}
                helpManuals={helpManuals}
                projectSearchDefaults={projectSearchDefaults}
                setProjectSearchDefaults={(next) => setProjectSearchDefaults(normalizeProjectSearchConfig(next))}
                projectSearchConfigQueueRef={projectSearchConfigQueueRef}
                setHelpManuals={(next) => setHelpManualsState(normalizeHelpManuals(next))}
                faqEntries={faqEntries}
                setFaqEntries={setFaqEntries}
                faqQueueRef={faqQueueRef}
                faqServerMetaRef={faqServerMetaRef}
                userProfilesByEmail={userProfilesByEmail}
                onSaveMemberAbsence={handleSaveMemberAbsence}
                onPerimeterClaimAction={handlePerimeterClaimAction}
                committeeSessions={committeeSessions}
                committeeDemandById={committeeDemandById}
                onCreateCommitteeSessions={createCommitteeSessions}
                onCommitteeSessionAction={runCommitteeSessionAction}
                onDeleteCommitteeDraftSession={deleteCommitteeDraftSession}
                onOpenCommitteeAgenda={handleOpenCommitteeAgenda}
                committeeSearchProjects={projects}
              />
            </Suspense>
          </AdminBackOfficeErrorBoundary>
        ) : screen === 'home' && isAdminConsole ? (
          <Suspense fallback={(<LoadingFallback label={t('app.loading.screenLabel')} hint={t('app.loading.screenHint')} />)}>
            <LazyAdminProjectsConsole
              projects={projects}
              isProjectsLoading={sharePointSync.state === 'loading'}
              canPermanentlyDeleteProject={(project) => canPermanentlyDeleteProject(project, trashResponseOptions)}
              onOpenProject={handleOpenProjectInNewTab}
              onShowProjectShowcase={(projectId) => handleOpenProjectInNewTab(projectId, null)}
              onCancelProjectSubmission={handleCancelProjectSubmission}
              onDeleteProject={handleDeleteProject}
              onRestoreProject={handleRestoreProject}
              onPermanentlyDeleteProject={handlePermanentlyDeleteProject}
            />
          </Suspense>
        ) : screen === 'home' ? (
          <Suspense fallback={(<LoadingFallback label={t('app.loading.screenLabel')} hint={t('app.loading.screenHint')} />)}>
            <LazyHomeScreen
            projects={liveProjects}
            trashedProjects={trashedProjects}
            onRestoreProject={handleRestoreProject}
            onPermanentlyDeleteProject={handlePermanentlyDeleteProject}
            canPermanentlyDeleteProject={(project) => canPermanentlyDeleteProject(project, trashResponseOptions)}
            showcaseFeedbackCounts={showcaseFeedbackCounts}
            launchSignals={launchSignalsByProject}
            projectFilters={projectFilters}
            teamLeadOptions={teamLeadTeamOptions}
            teams={screenTeams}
            questions={questions}
            inspirationProjects={displayedInspirationProjects}
            inspirationFilters={inspirationFilters}
            validationCommitteeConfig={validationCommitteeConfig}
            currentUser={currentUser}
            homeView={homeView}
            onHomeViewChange={handleHomeViewChange}
            committeePassageHint={isOnboardingActive ? null : committeePassageHint}
            committeesById={committeesById}
            onOpenCommitteeAgenda={handleOpenCommitteeAgenda}
            onOpenMyCommitteePassages={handleOpenMyCommitteePassages}
            reportingHierarchy={reportingHierarchy}
            teamVisibility={teamVisibility}
            onRetryReportingHierarchy={() => loadTeamHierarchy(true)}
            onStartInspirationProject={handleStartInspirationProject}
            onOpenInspirationProject={handleOpenInspirationProject}
            onStartNewProject={handleCreateNewProject}
            onOpenProject={handleOpenProject}
            onDeleteProject={handleDeleteProject}
            submittedProjectNotice={submittedProjectNotice}
            onDismissSubmittedProjectNotice={handleDismissSubmittedProjectNotice}
            onShowProjectShowcase={handleShowProjectShowcase}
            onDuplicateProject={handleDuplicateProject}
            onCancelProjectSubmission={handleCancelProjectSubmission}
            onReintegrateProjectInCommittee={handleReintegrateProjectInCommittee}
            onToggleProjectVisibility={handleToggleProjectVisibility}
            canSetProjectVisibility={canSetProjectVisibility}
            isAdminMode={isAdminMode}
            tourContext={tourContext}
            isProjectsLoading={sharePointSync.state === 'loading'}
            onPerimeterClaimAction={handlePerimeterClaimAction}
            isClaimActionAvailable={!isSimulatedSession}
            />
          </Suspense>
        ) : screen === 'inspiration-form' ? (
          <Suspense fallback={(<LoadingFallback label={t('app.loading.inspirationFormLabel')} hint={t('app.loading.inspirationFormHint')} />)}>
            <LazyInspirationForm
            project={activeInspirationProject}
            formConfig={inspirationFormFields}
            existingProjects={inspirationProjects}
            onSave={handleSaveInspirationProject}
            onCancel={handleCancelInspirationForm}
            />
          </Suspense>
        ) : screen === 'inspiration-detail' ? (
          <Suspense fallback={(<LoadingFallback label={t('app.loading.inspirationDetailLabel')} hint={t('app.loading.inspirationDetailHint')} />)}>
            <LazyInspirationDetail
            project={activeInspirationProject}
            formConfig={inspirationFormFields}
            onBack={() => {
              setScreen('home');
              handleHomeViewChange('inspiration');
            }}
            onUpdate={handleUpdateInspirationProject}
            />
          </Suspense>
        ) : screen === 'questionnaire' ? (
          <Suspense fallback={(<LoadingFallback label={t('app.loading.questionnaireLabel')} hint={t('app.loading.questionnaireHint')} />)}>
            <LazyQuestionnaireScreen
            questions={activeQuestions}
            currentIndex={currentQuestionIndex}
            answers={answers}
            onAnswer={handleAnswer}
            onNext={handleNext}
            onBack={handleBack}
            onNavigateToQuestion={handleNavigateToQuestion}
            saveFeedback={saveFeedback}
            onDismissSaveFeedback={handleDismissSaveFeedback}
            validationError={validationError}
            onReturnToSynthesis={
              returnToSynthesisAfterEdit ? handleReturnToSynthesisFromQuestionnaire : undefined
            }
            isReturnToSynthesisRequested={returnToSynthesisAfterEdit}
            tourContext={tourContext}
            onFinish={leaveQuestionnaireForShowcase}
            projectId={activeProjectId}
            onSetQuestionDoubt={handleSetQuestionDoubt}
            onClearQuestionDoubt={handleClearQuestionDoubt}
            />
          </Suspense>
        ) : screen === 'mandatory-summary' ? (
          <MandatoryQuestionsSummary
            pendingQuestions={pendingMandatoryQuestions}
            totalQuestions={activeQuestions.length}
            onBackToQuestionnaire={handleBackToQuestionnaire}
            onNavigateToQuestion={handleNavigateToQuestion}
            onProceedToShowcase={handleProceedToShowcase}
          />
        ) : screen === 'submission-cancelled' ? (
          <SubmissionCancelledNotice
            projectName={cancelledSubmissionNotice?.projectName || ''}
            reason={cancelledSubmissionNotice?.reason || 'cancelled'}
            onBackToHome={handleReturnHomeFromCancelledSubmissionNotice}
          />
        ) : screen === 'synthesis' ? (
          <Suspense fallback={(<LoadingFallback label={t('app.loading.synthesisLabel')} hint={t('app.loading.synthesisHint')} />)}>
            <LazySynthesisReport
              answers={answers}
              analysis={analysis}
              teams={screenTeams}
              questions={activeQuestions}
              projectStatus={activeProject?.status || null}
              projectId={activeProjectId}
              lastVisitAt={tourContext || isExpertTourActive ? '' : synthesisLastVisitAt}
              projectName={activeProjectName}
              onOpenProjectShowcase={handleOpenActiveProjectShowcase}
              isProjectEditable={isSynthesisEditable}
              onRestart={handleRestart}
              onBack={isSynthesisEditable ? handleBackToQuestionnaire : undefined}
              onUpdateAnswers={isSynthesisEditable ? handleUpdateAnswers : undefined}
              onUpdateComplianceComments={isExpertTourActive ? noop : activeProjectId ? handleUpdateComplianceComments : undefined}
              onComplianceReplyNotification={isExpertTourActive ? undefined : handleComplianceReplyNotification}
              currentUser={currentUser}
              sharedMembers={activeProject?.sharedWith || []}
              ownerEmail={activeProject?.ownerEmail || ''}
              onShareProjectMember={isOnboardingActive || (activeProjectId && canManageProject(activeProject)) ? handleAddSharedMember : undefined}
              onRemoveProjectMember={isOnboardingActive || (activeProjectId && canManageProject(activeProject)) ? handleRemoveSharedMember : undefined}
              onSubmitProject={handleSubmitProject}
              onNavigateToQuestion={handleNavigateToQuestionFromReport}
              isExistingProject={Boolean(activeProjectId)}
              saveFeedback={saveFeedback}
              onDismissSaveFeedback={handleDismissSaveFeedback}
              isAdminMode={isAdminMode}
              isAdminConsole={isAdminConsole}
              hasIncompleteAnswers={hasIncompleteAnswers}
              tourContext={tourContext}
              validationCommitteeConfig={validationCommitteeConfig}
              adminEmails={normalizedAdminRightsEmails}
              focusPerimeter={synthesisFocusPerimeter}
              onFocusPerimeterHandled={() => setSynthesisFocusPerimeter(null)}
              onPerimeterClaimAction={isExpertTourActive ? noop : activeProjectId ? handlePerimeterClaimAction : undefined}
              onPerimeterFollowerAction={isExpertTourActive ? noop : activeProjectId ? handlePerimeterFollowerAction : undefined}
              isClaimActionAvailable={!isSimulatedSession}
              onRequestAdditionalTeam={activeProjectId && !isExpertTourActive ? handleRequestAdditionalTeam : undefined}
              onRemoveAdditionalTeam={activeProjectId && !isExpertTourActive ? handleRemoveAdditionalTeam : undefined}
              readiness={projectReadiness}
              openQuestionDoubts={openQuestionDoubts}
              submissionKind={getSubmissionKind(activeProject)}
              showcaseFeedbackCount={showcaseFeedbackCount}
              pendingChanges={pendingProjectChanges}
              hasSentSnapshot={Boolean(activeProjectSubmissionHistory.snapshot)}
              submissionVersion={getSubmissionVersion(activeProject)}
              lastSentAt={activeProjectSubmissionHistory.lastSentAt}
              onSendUpdate={activeProjectId ? handleSendProjectUpdate : undefined}
              onSolicitPerimeters={activeProjectId ? handleSolicitDeferredPerimeters : undefined}
              submissionHistory={activeProjectSubmissionHistory}
              launchSignal={activeProjectId ? (launchSignalsByProject[activeProjectId] || 'none') : 'none'}
              roundStatus={activeProjectRoundStatus}
              onRequestFinalValidation={activeProjectId ? handleRequestFinalValidation : undefined}
              onPerimeterConfirmation={activeProjectId ? handlePerimeterConfirmation : undefined}
              isLaunched={isProjectLaunched(activeProject?.answers)}
              canDeclareLaunch={canDeclareProjectLaunch(activeProject)}
              onDeclareLaunch={activeProjectId ? handleDeclareProjectLaunch : undefined}
              onReintegrateInCommittee={activeProjectId && !isSimulatedSession ? handleReintegrateActiveProjectInCommittee : undefined}
              onRequestCommittee={activeProjectId && !isSimulatedSession && !isExpertTourActive ? handleRequestCommittee : undefined}
              onWithdrawCommitteeRequest={activeProjectId && !isSimulatedSession && !isExpertTourActive ? handleWithdrawCommitteeRequest : undefined}
              onRequestMeeting={activeProjectId && !isSimulatedSession && !isExpertTourActive && !isOnboardingActive ? handleRequestMeeting : undefined}
              onRespondToMeeting={activeProjectId && !isSimulatedSession && !isExpertTourActive && !isOnboardingActive
                ? (answer, perimeter) => handleRespondToMeeting(activeProjectId, answer, perimeter)
                : undefined}
              onOrganizeMeeting={activeProjectId && !isExpertTourActive && !isOnboardingActive ? handleOrganizeMeeting : undefined}
              onSetProjectHold={activeProjectId && !isSimulatedSession && !isExpertTourActive && !isOnboardingActive
                ? (state, note) => handleSetProjectHold(activeProjectId, state, note)
                : undefined}
              onResumeProject={activeProjectId && !isSimulatedSession ? () => handleResumeProject(activeProjectId) : undefined}
              onConfirmProjectActivity={activeProjectId && !isSimulatedSession ? () => handleConfirmProjectActivity(activeProjectId) : undefined}
              committeeSessions={isOnboardingActive ? [] : committeeSessions}
              committeeInvitationRecords={committeeInvitationRecords}
              canBookCommitteeSessions={Boolean(activeProject) && canManageProject(activeProject) && !isOnboardingActive}
              onCommitteeSessionAction={activeProjectId && !isOnboardingActive ? runCommitteeSessionAction : undefined}
              onMoveCommitteePassage={moveCommitteePassage}
              onOpenCommitteeAgenda={handleOpenCommitteeAgenda}
              onOpenMyCommitteePassages={handleOpenMyCommitteePassages}
            />
          </Suspense>
        ) : screen === 'committee-agenda' ? (
          (() => {
            const agendaSession = committeeSessions.find((session) => session.id === committeeAgendaSessionId) || null;
            const agendaCommittee = agendaSession ? committeesById[agendaSession.committeeId] || null : null;
            const isAgendaChair = hasFullBackOfficeRights || isCommitteeChair(agendaCommittee, currentUserEmail);
            const isAgendaMember = (agendaCommittee?.emails || []).map(normalizeEmail).includes(currentUserEmail);
            const participantAgenda = !isAgendaChair && !isAgendaMember
              ? buildParticipantAgenda({ session: agendaSession, sessions: committeeSessions, projects: liveProjects, email: currentUserEmail })
              : null;
            if (participantAgenda) {
              return (
                <CommitteeAgendaParticipantView
                  agenda={participantAgenda}
                  committee={agendaCommittee}
                  invitationRecords={committeeInvitationRecords}
                  onOpenSynthesis={(projectId) => handleOpenProject(projectId, {
                    view: 'synthesis',
                    focusPerimeter: agendaCommittee ? { type: 'committee', id: agendaCommittee.id } : null
                  })}
                  onOpenMyPassages={handleOpenMyCommitteePassages}
                  onBack={handleCloseCommitteeAgenda}
                />
              );
            }
            return (
              <CommitteeAgendaScreen
                session={agendaSession}
                committee={agendaCommittee}
                sessions={committeeSessions}
                projects={liveProjects}
                teams={teams}
                validationCommitteeConfig={validationCommitteeConfig}
                candidateProjects={agendaCommittee ? committeeTriggeredProjectsById[agendaCommittee.id] || [] : []}
                invitationRecords={committeeInvitationRecords}
                isChair={isAgendaChair}
                canView={isAgendaChair || isAgendaMember}
                onRunAction={runCommitteeSessionAction}
                onSetProjectDecision={handleSetCommitteePassageDecision}
                onMovePassage={moveCommitteePassage}
                onOpenSynthesis={(projectId) => handleOpenProject(projectId, {
                  view: 'synthesis',
                  focusPerimeter: agendaCommittee ? { type: 'committee', id: agendaCommittee.id } : null
                })}
                onOpenShowcase={handleShowProjectShowcase}
                onBack={handleCloseCommitteeAgenda}
              />
            );
          })()
        ) : screen === 'committee-passages' ? (
          <MyCommitteePassagesScreen
            passages={userCommitteePassages}
            committeesById={committeesById}
            invitationRecords={committeeInvitationRecords}
            onOpenAgenda={handleOpenCommitteeAgenda}
            onOpenSynthesis={(projectId, committeeId) => handleOpenProject(projectId, {
              view: 'synthesis',
              focusPerimeter: committeeId ? { type: 'committee', id: committeeId } : null
            })}
            onBack={() => setScreen('home')}
          />
        ) : screen === 'showcase' ? (
          showcaseProjectContext ? (
            <div className="space-y-4">
              {showcaseProjectContext.status !== 'draft' && showcaseProjectContext.status !== 'cancelled'
                && !(isProjectOpenForEditing({
                  status: showcaseProjectContext.status,
                  answers: showcaseProjectContext.answers
                }) && canEditShowcaseProject) && (
                <div className="rounded-xl border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
                  {isAdminMode || isAdminConsole
                    ? t('app.showcaseStatus.adminEditable')
                    : t('app.showcaseStatus.readOnly')}
                </div>
              )}
              <Suspense
                fallback={(
                  <LoadingFallback
                    label={t('app.loading.showcaseLabel')}
                    hint={t('app.loading.showcaseHint')}
                  />
                )}
              >
                <LazyProjectShowcase
                  projectId={showcaseProjectContext.projectId || null}
                  projectName={showcaseProjectContext.projectName}
                  onClose={handleCloseProjectShowcase}
                  analysis={showcaseProjectContext.analysis}
                  relevantTeams={showcaseProjectContext.relevantTeams}
                  questions={showcaseProjectContext.questions}
                  answers={showcaseProjectContext.answers}
                  timelineDetails={showcaseProjectContext.timelineDetails}
                  showcaseThemes={showcaseThemes}
                  showcaseTemplates={showcaseTemplates}
                  hasIncompleteAnswers={Boolean(showcaseProjectContext.hasIncompleteAnswers)}
                  initialDisplayMode={showcaseDisplayMode}
                  displayModeLock={showcaseDisplayModeLock}
                  hideEditBar={isShowcaseSharedView}
                  canConfigureDisplayModes={canConfigureActiveProjectShowcaseModes}
                  hideNotice={isShowcaseSharedView}
                  onUpdateAnswers={
                    isShowcaseSharedView
                      ? undefined
                      : isOnboardingActive
                        ? noop
                        : (isProjectOpenForEditing({
                          status: showcaseProjectContext.status,
                          answers: showcaseProjectContext.answers
                        }) && canEditShowcaseProject) || isAdminMode || isAdminConsole
                          ? handleUpdateProjectShowcaseAnswers
                          : undefined
                  }
                  tourContext={tourContext}
                  onDisplayModeChange={setShowcaseDisplayMode}
                  onAnnotationScopeChange={setShowcaseAnnotationScope}
                  onEditingStateChange={setIsShowcaseEditing}
                />
              </Suspense>
            </div>
          ) : null
      ) : null}
    </main>

    {screen === 'showcase' && isShowcaseSharedView && showcaseCommentsEnabled && (
      <button
        type="button"
        onClick={handleToggleAnnotationMode}
        className={`fixed bottom-6 right-6 z-40 inline-flex items-center gap-2 rounded-full border px-4 py-3 text-sm font-semibold shadow-lg transition hover:shadow-xl ${
          isAnnotationModeEnabled
            ? 'border-blue-200 bg-blue-600 text-white'
            : 'border-blue-100 bg-white text-blue-700'
        }`}
        aria-pressed={isAnnotationModeEnabled}
        aria-label={isAnnotationModeEnabled ? t('app.floatingComments.close') : t('app.floatingComments.open')}
        title={isAnnotationModeEnabled ? t('app.floatingComments.close') : t('app.floatingComments.open')}
        data-annotation-ui="true"
      >
        <MessageSquare className="h-4 w-4" />
        <span>{t('app.floatingComments.label')}</span>
      </button>
    )}

    <footer className="shrink-0 bg-white border-t border-gray-200" aria-label={t('app.footer.ariaLabel')}>
      <p className="text-xs text-gray-400 text-center py-4">
        Project Navigator · Version {APP_VERSION} · {syncStatusLabel}{syncStatusMeta ? ` · ${syncStatusMeta}` : ''} ·{' '}
        <a
          {...staticPageLinkProps('mentions-legales')}
          className="underline hover:text-gray-500"
        >
          {t('app.footer.legalNotice')}
        </a>
      </p>
    </footer>
    <StaticPageDialog faqEntries={faqEntries} helpManuals={helpManuals} isExpert={hasScopedBackOfficeAccess} />
    <ConfirmDialogHost />
    </div>
  );
};
