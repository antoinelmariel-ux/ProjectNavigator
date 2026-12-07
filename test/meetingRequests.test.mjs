import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MEETING_ANSWER_NO,
  MEETING_ANSWER_YES,
  MEETING_REQUESTS_KEY,
  buildMeetingAttendees,
  getMeetingRequest,
  getMeetingRequestedCommitteeIds,
  getMeetingRequestedTeamIds,
  getMeetingRequesters,
  getMeetingResponse,
  isMeetingPending,
  isMeetingRequestOpen,
  withMeetingOrganized,
  withMeetingRequested,
  withMeetingResponse
} from '../src/utils/meetingRequests.js';

const AT = '2026-05-01T08:00:00.000Z';

test('sans marqueur : aucune réunion, rien en attente', () => {
  assert.equal(getMeetingRequest({}), null);
  assert.equal(isMeetingRequestOpen({}), false);
  assert.equal(isMeetingPending({}), false);
  assert.deepEqual(buildMeetingAttendees({}), { required: [], optional: [] });
});

test('le demandeur est inscrit « oui », les experts informés restent à répondre', () => {
  const answers = withMeetingRequested({ other: 1 }, {
    by: 'Alice@Example.com', teamId: 'quality', notified: ['bob@example.com', 'alice@example.com', 'carol@example.com'], at: AT
  });
  assert.equal(answers.other, 1);
  const round = getMeetingRequest(answers);
  assert.equal(round.requestedBy, 'alice@example.com');
  assert.deepEqual(round.notified, ['bob@example.com', 'carol@example.com']);
  assert.equal(getMeetingResponse(answers, 'alice@example.com').answer, MEETING_ANSWER_YES);
  assert.deepEqual(getMeetingRequestedTeamIds(answers), ['quality']);
  assert.equal(isMeetingPending(answers), true);
});

test('oui = obligatoire, sans réponse = facultatif, non = pas invité', () => {
  let answers = withMeetingRequested({}, { by: 'alice@example.com', teamId: 'quality', notified: ['bob@example.com', 'carol@example.com', 'dan@example.com'], at: AT });
  answers = withMeetingResponse(answers, { email: 'bob@example.com', answer: MEETING_ANSWER_YES, teamId: 'legal' });
  answers = withMeetingResponse(answers, { email: 'carol@example.com', answer: MEETING_ANSWER_NO, teamId: 'it' });
  assert.deepEqual(getMeetingRequesters(answers).map((entry) => entry.email), ['alice@example.com', 'bob@example.com']);
  assert.deepEqual(getMeetingRequestedTeamIds(answers), ['quality', 'legal']);
  assert.deepEqual(buildMeetingAttendees(answers), {
    required: ['alice@example.com', 'bob@example.com'],
    optional: ['dan@example.com']
  });
  assert.deepEqual(buildMeetingAttendees(answers, { exclude: ['ALICE@example.com'] }).required, ['bob@example.com']);
});

test('une réponse n’a d’effet que sur un tour ouvert', () => {
  assert.deepEqual(withMeetingResponse({}, { email: 'bob@example.com', answer: MEETING_ANSWER_YES }), {});
  const requested = withMeetingRequested({}, { by: 'alice@example.com', at: AT });
  const organized = withMeetingOrganized(requested, { by: 'owner@example.com', scheduledAt: '2026-05-10T08:00:00.000Z' });
  assert.equal(withMeetingResponse(organized, { email: 'bob@example.com', answer: MEETING_ANSWER_YES }), organized);
  assert.equal(withMeetingResponse(requested, { email: 'bob@example.com', answer: 'maybe' }), requested);
});

test('organiser ferme le tour ; la réunion reste « en attente » jusqu’à sa fin', () => {
  const requested = withMeetingRequested({}, { by: 'alice@example.com', teamId: 'quality', at: AT });
  const organized = withMeetingOrganized(requested, {
    by: 'owner@example.com', scheduledAt: '2026-05-10T08:00:00.000Z', durationMinutes: 45
  });
  assert.equal(isMeetingRequestOpen(organized), false);
  assert.deepEqual(getMeetingRequestedTeamIds(organized), []);
  assert.equal(getMeetingRequest(organized).durationMinutes, 45);
  assert.equal(isMeetingPending(organized, { now: Date.parse('2026-05-10T08:44:00.000Z') }), true);
  assert.equal(isMeetingPending(organized, { now: Date.parse('2026-05-10T08:46:00.000Z') }), false);
  assert.equal(withMeetingOrganized(organized, { by: 'x@example.com' }), organized);
});

test('une nouvelle demande après une réunion organisée ouvre un nouveau tour et archive l’ancien', () => {
  const first = withMeetingOrganized(
    withMeetingRequested({}, { by: 'alice@example.com', at: AT }),
    { by: 'owner@example.com', scheduledAt: '2026-05-10T08:00:00.000Z' }
  );
  const second = withMeetingRequested(first, { by: 'bob@example.com', teamId: 'legal', at: '2026-06-01T08:00:00.000Z' });
  const round = getMeetingRequest(second);
  assert.equal(round.requestedBy, 'bob@example.com');
  assert.equal(round.organizedAt, '');
  assert.equal(round.history.length, 1);
  assert.equal(round.history[0].requestedBy, 'alice@example.com');
  assert.equal(getMeetingResponse(second, 'alice@example.com'), null);
  assert.equal(Array.isArray(second[MEETING_REQUESTS_KEY].history), true);
});

test('rejoindre un tour ouvert garde son ouverture et ses informés', () => {
  const first = withMeetingRequested({}, { by: 'alice@example.com', notified: ['bob@example.com'], at: AT });
  const joined = withMeetingRequested(first, { by: 'bob@example.com', teamId: 'legal', notified: ['carol@example.com'] });
  const round = getMeetingRequest(joined);
  assert.equal(round.requestedAt, AT);
  assert.equal(round.requestedBy, 'alice@example.com');
  assert.deepEqual(round.notified, ['carol@example.com']);
  assert.equal(getMeetingResponse(joined, 'bob@example.com').answer, MEETING_ANSWER_YES);
});

test('les membres d’un comité demandent et répondent au titre du comité', () => {
  let answers = withMeetingRequested({}, {
    by: 'chair@example.com', committeeId: 'cvc', notified: ['bob@example.com', 'member@example.com'], at: AT
  });
  assert.equal(getMeetingRequest(answers).requestedByCommitteeId, 'cvc');
  assert.equal(getMeetingRequest(answers).requestedByTeamId, '');
  assert.deepEqual(getMeetingRequestedCommitteeIds(answers), ['cvc']);
  assert.deepEqual(getMeetingRequestedTeamIds(answers), []);

  answers = withMeetingResponse(answers, { email: 'member@example.com', answer: MEETING_ANSWER_YES, committeeId: 'cvc2' });
  answers = withMeetingResponse(answers, { email: 'bob@example.com', answer: MEETING_ANSWER_YES, teamId: 'legal', committeeId: 'cvc' });
  assert.deepEqual(getMeetingResponse(answers, 'bob@example.com'), {
    answer: MEETING_ANSWER_YES, at: getMeetingResponse(answers, 'bob@example.com').at, teamId: 'legal', committeeId: ''
  });
  assert.deepEqual(getMeetingRequestedCommitteeIds(answers), ['cvc', 'cvc2']);
  assert.deepEqual(getMeetingRequestedTeamIds(answers), ['legal']);
  assert.deepEqual(buildMeetingAttendees(answers).required, ['chair@example.com', 'member@example.com', 'bob@example.com']);

  const organized = withMeetingOrganized(answers, { by: 'owner@example.com', scheduledAt: '2026-05-10T08:00:00.000Z' });
  assert.deepEqual(getMeetingRequestedCommitteeIds(organized), []);
});
