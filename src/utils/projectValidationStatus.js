import { getTriggeredValidationCommittees } from './validationCommittee.js';
import { resolveEffectiveTeamComplianceEntry } from './complianceAutoValidation.js';
import { isPreliminarySubmission } from './submissionKind.js';
import { isPerimeterReviewPending } from './perimeterReview.js';
import { getDeferredPerimeters } from './stagedConsultation.js';
import { getForcedCommitteeIds } from './committeeRequests.js';
import { isMeetingPending } from './meetingRequests.js';

export const COMPLIANCE_COMMENTS_KEY = '__compliance_team_comments__';

export const DEFAULT_COMMITTEE_ID = 'committee-default';

// Un périmètre (équipe experte ou comité) est considéré comme s'étant prononcé
// favorablement avec l'un de ces trois statuts. « pending_information » et
// l'absence de statut laissent le projet en attente.
export const APPROVING_COMPLIANCE_STATUSES = [
  'validated',
  'validated_with_conditions',
  'not_concerned'
];

export const PROJECT_VALIDATION_VALIDATED = 'validated';
export const PROJECT_VALIDATION_REJECTED = 'rejected';
export const PROJECT_VALIDATION_PENDING = 'pending';
export const PROJECT_VALIDATION_NONE = 'none';
// Un avis rendu sur une demande préliminaire est une orientation, pas une validation : même
// si tous les périmètres se sont prononcés favorablement, le projet n'est pas validé — il n'a
// jamais demandé à l'être, et sur un projet encore mouvant ce serait un tampon mensonger.
export const PROJECT_VALIDATION_PRELIMINARY = 'preliminary';
// Tous les avis requis sont favorables, mais l'un d'eux porte sur un état du projet que la
// dernière mise à jour a modifié : ce n'est plus une validation, c'est une validation périmée.
export const PROJECT_VALIDATION_OUTDATED = 'outdated';
// Le porteur n'a encore sollicité qu'une partie des périmètres (cf. stagedConsultation.js) :
// tant qu'un périmètre attend d'être sollicité, aucun verdict favorable n'est possible.
export const PROJECT_VALIDATION_PARTIAL = 'partial';

const readStatus = (entry) => (typeof entry?.status === 'string' ? entry.status : '');

const normalizeComplianceComments = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { teams: {}, committees: {}, forcedCommitteeIds: [] };
  }

  const teams = value.teams && typeof value.teams === 'object' ? value.teams : {};
  const committees = value.committees && typeof value.committees === 'object' ? value.committees : {};
  const legacyCommittee = value.committee && typeof value.committee === 'object' ? value.committee : null;

  return {
    teams,
    committees: legacyCommittee && !committees[DEFAULT_COMMITTEE_ID]
      ? { ...committees, [DEFAULT_COMMITTEE_ID]: legacyCommittee }
      : committees,
    forcedCommitteeIds: Array.isArray(value.forcedCommitteeIds) ? value.forcedCommitteeIds : []
  };
};

export const getProjectCompliancePerimeters = (project, options = {}) => {
  const teams = Array.isArray(options.teams) ? options.teams : [];
  const comments = normalizeComplianceComments(project?.answers?.[COMPLIANCE_COMMENTS_KEY]);
  const analysis = project?.analysis || {};
  const analysisTeamIds = Array.isArray(analysis.teams) ? analysis.teams : [];
  const relevantTeams = teams.filter((team) => team?.id && analysisTeamIds.includes(team.id));

  const triggeredCommittees = getTriggeredValidationCommittees(options.validationCommitteeConfig, {
    answers: project?.answers || {},
    analysis,
    relevantTeams,
    forcedCommitteeIds: getForcedCommitteeIds(project?.answers)
  });

  return [
    ...relevantTeams.map((team) => {
      const entry = resolveEffectiveTeamComplianceEntry(comments.teams?.[team.id], analysis, team.id);
      return {
        id: team.id,
        type: 'team',
        required: true,
        status: readStatus(entry),
        // L'entrée *brute* : un périmètre auto-validé a un statut effectif sans que personne ne
        // l'ait écrit, et il ne faut jamais attendre de lui une confirmation que personne ne
        // viendra donner.
        entry: comments.teams?.[team.id] || null,
        reviewPending: isPerimeterReviewPending(comments.teams?.[team.id])
      };
    }),
    ...triggeredCommittees.map((committee) => ({
      id: committee.id,
      type: 'committee',
      // Un comité dont la demande de commentaire est désactivée ne bloque pas la
      // validation, mais son refus éventuel compte quand même.
      required: committee?.commentRequired !== false,
      status: readStatus(comments.committees?.[committee.id]),
      entry: comments.committees?.[committee.id] || null,
      reviewPending: isPerimeterReviewPending(comments.committees?.[committee.id])
    }))
  ];
};

export const computeProjectValidationStatus = (project, options = {}) => {
  const perimeters = getProjectCompliancePerimeters(project, options);
  const requiredPerimeters = perimeters.filter((perimeter) => perimeter.required);

  const rejectedCount = perimeters.filter((perimeter) => perimeter.status === 'rejected').length;
  const approvedCount = requiredPerimeters.filter((perimeter) =>
    APPROVING_COMPLIANCE_STATUSES.includes(perimeter.status)
  ).length;
  const conditionalCount = requiredPerimeters.filter(
    (perimeter) => perimeter.status === 'validated_with_conditions'
  ).length;
  const deferredCount = getDeferredPerimeters(project, options).length;

  let status = PROJECT_VALIDATION_PENDING;

  if (rejectedCount > 0) {
    status = PROJECT_VALIDATION_REJECTED;
  } else if (requiredPerimeters.length === 0) {
    status = PROJECT_VALIDATION_NONE;
  } else if (deferredCount > 0) {
    status = PROJECT_VALIDATION_PARTIAL;
  } else if (approvedCount === requiredPerimeters.length) {
    if (isPreliminarySubmission(project)) {
      status = PROJECT_VALIDATION_PRELIMINARY;
    } else {
      status = perimeters.some((perimeter) => perimeter.reviewPending)
        ? PROJECT_VALIDATION_OUTDATED
        // Un expert a demandé une réunion qui n'a pas encore eu lieu (meetingRequests.js) : son
        // avis favorable tient toujours, mais le projet n'est pas « validé » avant d'en avoir parlé.
        : isMeetingPending(project?.answers, { now: options.now ?? Date.now() })
          ? PROJECT_VALIDATION_PENDING
          : PROJECT_VALIDATION_VALIDATED;
    }
  }

  return {
    status,
    requiredCount: requiredPerimeters.length,
    approvedCount,
    rejectedCount,
    conditionalCount,
    deferredCount,
    reviewPendingCount: perimeters.filter((perimeter) => perimeter.reviewPending).length,
    meetingPending: isMeetingPending(project?.answers, { now: options.now ?? Date.now() })
  };
};
