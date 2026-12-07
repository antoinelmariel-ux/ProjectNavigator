import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROJECT_VALIDATION_OUTDATED,
  PROJECT_VALIDATION_PRELIMINARY,
  PROJECT_VALIDATION_REJECTED,
  PROJECT_VALIDATION_VALIDATED,
  computeProjectValidationStatus,
  getProjectCompliancePerimeters
} from '../src/utils/projectValidationStatus.js';
import { withMeetingOrganized, withMeetingRequested } from '../src/utils/meetingRequests.js';

const COMPLIANCE_KEY = '__compliance_team_comments__';

const teams = [
  { id: 'quality', name: { fr: 'Qualité' } },
  { id: 'legal', name: { fr: 'Juridique' } },
  { id: 'idle', name: { fr: 'Non sollicitée' } }
];

const committeeConfig = {
  enabled: true,
  committees: [
    { id: 'committee-main', name: 'Comité principal', teamTriggers: { minTeamsCount: 1 } },
    {
      id: 'committee-optional',
      name: 'Comité optionnel',
      commentRequired: false,
      teamTriggers: { minTeamsCount: 1 }
    },
    { id: 'committee-never', name: 'Comité jamais déclenché' }
  ]
};

const buildProject = (statuses = {}, teamIds = ['quality', 'legal']) => ({
  id: 'p1',
  status: 'submitted',
  analysis: { teams: teamIds },
  answers: {
    [COMPLIANCE_KEY]: {
      teams: statuses.teams || {},
      committees: statuses.committees || {},
      forcedCommitteeIds: statuses.forcedCommitteeIds || []
    }
  }
});

const options = { teams, validationCommitteeConfig: committeeConfig };

test('périmètres : équipes sollicitées et comités déclenchés seulement', () => {
  const perimeters = getProjectCompliancePerimeters(buildProject(), options);
  assert.deepEqual(
    perimeters.map((entry) => `${entry.type}:${entry.id}:${entry.required}`),
    [
      'team:quality:true',
      'team:legal:true',
      'committee:committee-main:true',
      'committee:committee-optional:false'
    ]
  );
});

test('validé quand tous les avis requis sont favorables', () => {
  const project = buildProject({
    teams: { quality: { status: 'validated' }, legal: { status: 'validated_with_conditions' } },
    committees: { 'committee-main': { status: 'not_concerned' } }
  });

  const result = computeProjectValidationStatus(project, options);
  assert.equal(result.status, 'validated');
  assert.equal(result.requiredCount, 3);
  assert.equal(result.approvedCount, 3);
  assert.equal(result.conditionalCount, 1);
});

test('un comité sans commentaire requis ne bloque pas la validation', () => {
  const project = buildProject({
    teams: { quality: { status: 'validated' }, legal: { status: 'validated' } },
    committees: { 'committee-main': { status: 'validated' } }
  });

  assert.equal(computeProjectValidationStatus(project, options).status, 'validated');
});

test('un seul refus suffit à rendre le projet non validé', () => {
  const project = buildProject({
    teams: { quality: { status: 'validated' }, legal: { status: 'rejected' } },
    committees: { 'committee-main': { status: 'validated' } }
  });

  const result = computeProjectValidationStatus(project, options);
  assert.equal(result.status, 'rejected');
  assert.equal(result.rejectedCount, 1);
});

test('le refus d’un comité non bloquant compte aussi', () => {
  const project = buildProject({
    teams: { quality: { status: 'validated' }, legal: { status: 'validated' } },
    committees: { 'committee-main': { status: 'validated' }, 'committee-optional': { status: 'rejected' } }
  });

  assert.equal(computeProjectValidationStatus(project, options).status, 'rejected');
});

test('en attente : avis manquant ou demande d’informations', () => {
  const missing = buildProject({
    teams: { quality: { status: 'validated' } },
    committees: { 'committee-main': { status: 'validated' } }
  });
  assert.equal(computeProjectValidationStatus(missing, options).status, 'pending');

  const pendingInformation = buildProject({
    teams: { quality: { status: 'validated' }, legal: { status: 'pending_information' } },
    committees: { 'committee-main': { status: 'validated' } }
  });
  assert.equal(computeProjectValidationStatus(pendingInformation, options).status, 'pending');
});

test('aucun périmètre sollicité : pas de statut de validation', () => {
  const project = buildProject({}, []);
  const result = computeProjectValidationStatus(project, options);
  assert.equal(result.status, 'none');
  assert.equal(result.requiredCount, 0);
});

test('un comité ajouté manuellement devient un avis requis', () => {
  const project = buildProject(
    {
      teams: {},
      committees: { 'committee-never': { status: 'validated' } },
      forcedCommitteeIds: ['committee-never']
    },
    []
  );

  const result = computeProjectValidationStatus(project, options);
  assert.equal(result.status, 'validated');
  assert.equal(result.requiredCount, 1);
});

test('une équipe jamais notifiée (règle "notifyTeam: false") est considérée validée sous conditions', () => {
  const project = {
    id: 'p1',
    status: 'submitted',
    analysis: {
      teams: ['quality', 'legal'],
      notifiedTeams: ['legal'],
      questions: { quality: [{ text: { fr: 'Merci de fournir un document' } }] }
    },
    answers: {
      [COMPLIANCE_KEY]: {
        teams: { legal: { status: 'validated' } },
        committees: { 'committee-main': { status: 'validated' } }
      }
    }
  };

  const perimeters = getProjectCompliancePerimeters(project, options);
  const qualityPerimeter = perimeters.find((entry) => entry.id === 'quality');
  assert.equal(qualityPerimeter.status, 'validated_with_conditions');

  const result = computeProjectValidationStatus(project, options);
  assert.equal(result.status, 'validated');
  assert.equal(result.conditionalCount, 1);
});

test('commentaires de conformité absents ou mal formés : en attente', () => {
  assert.equal(
    computeProjectValidationStatus({ analysis: { teams: ['quality'] }, answers: {} }, options).status,
    'pending'
  );
  assert.equal(
    computeProjectValidationStatus(
      { analysis: { teams: ['quality'] }, answers: { [COMPLIANCE_KEY]: 'commentaire libre' } },
      options
    ).status,
    'pending'
  );
});

test('un avis favorable sur une demande préliminaire ne vaut jamais validation', () => {
  const project = {
    status: 'submitted',
    analysis: { teams: ['quality'] },
    answers: {
      __submission_kind__: 'preliminary',
      __compliance_team_comments__: { teams: { quality: { status: 'validated' } } }
    }
  };
  const options = { teams: [{ id: 'quality' }] };

  assert.equal(computeProjectValidationStatus(project, options).status, PROJECT_VALIDATION_PRELIMINARY);

  const finalProject = {
    ...project,
    answers: { ...project.answers, __submission_kind__: 'final' }
  };
  assert.equal(computeProjectValidationStatus(finalProject, options).status, PROJECT_VALIDATION_VALIDATED);

  // Un refus l'emporte toujours, préliminaire ou non.
  const rejected = {
    ...project,
    answers: {
      ...project.answers,
      __compliance_team_comments__: { teams: { quality: { status: 'rejected' } } }
    }
  };
  assert.equal(computeProjectValidationStatus(rejected, options).status, PROJECT_VALIDATION_REJECTED);
});

test('une validation portant sur un état dépassé du projet n’est plus une validation', () => {
  const options = { teams: [{ id: 'quality' }] };
  const build = (entry) => ({
    status: 'submitted',
    analysis: { teams: ['quality'] },
    answers: { __compliance_team_comments__: { teams: { quality: entry } } }
  });

  // Avis rendu sur la v2, mise à jour v3 qui touche ce périmètre : périmé.
  assert.equal(
    computeProjectValidationStatus(build({ status: 'validated', reviewedVersion: 2, needsReviewSince: 3 }), options).status,
    PROJECT_VALIDATION_OUTDATED
  );

  // La même mise à jour, sur un périmètre qu'elle ne touchait pas : la validation tient.
  assert.equal(
    computeProjectValidationStatus(build({ status: 'validated', reviewedVersion: 2 }), options).status,
    PROJECT_VALIDATION_VALIDATED
  );

  // L'expert a repris son avis après la mise à jour : la validation tient de nouveau.
  assert.equal(
    computeProjectValidationStatus(build({ status: 'validated', reviewedVersion: 3, needsReviewSince: 3 }), options).status,
    PROJECT_VALIDATION_VALIDATED
  );

  // Un avis rendu avant cette fonctionnalité n'a pas de version : il compte comme rendu sur la v1.
  assert.equal(
    computeProjectValidationStatus(build({ status: 'validated', needsReviewSince: 2 }), options).status,
    PROJECT_VALIDATION_OUTDATED
  );
  assert.equal(
    computeProjectValidationStatus(build({ status: 'validated' }), options).status,
    PROJECT_VALIDATION_VALIDATED
  );
});

test('une réunion demandée par un expert retient la validation jusqu’à ce qu’elle ait eu lieu', () => {
  const base = buildProject({
    teams: { quality: { status: 'validated' }, legal: { status: 'validated' } },
    committees: { 'committee-main': { status: 'validated' } }
  });
  const requested = withMeetingRequested(base.answers, {
    by: 'expert@example.com', teamId: 'quality', at: '2026-05-01T08:00:00.000Z'
  });
  const pending = computeProjectValidationStatus({ ...base, answers: requested }, options);
  assert.equal(pending.status, 'pending');
  assert.equal(pending.meetingPending, true);

  const organized = withMeetingOrganized(requested, {
    by: 'owner@example.com', scheduledAt: '2026-05-10T08:00:00.000Z', durationMinutes: 60
  });
  const before = computeProjectValidationStatus({ ...base, answers: organized }, {
    ...options, now: Date.parse('2026-05-10T08:30:00.000Z')
  });
  assert.equal(before.status, 'pending');
  const after = computeProjectValidationStatus({ ...base, answers: organized }, {
    ...options, now: Date.parse('2026-05-10T09:01:00.000Z')
  });
  assert.equal(after.status, 'validated');
  assert.equal(after.meetingPending, false);
});
