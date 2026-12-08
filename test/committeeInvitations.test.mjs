import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyProjectMembers,
  buildInvitationId,
  computeSessionInvitations,
  getInvitationFingerprint,
  getInvitationSyncState
} from '../src/utils/committeeInvitations.js';
import { applySessionAction } from '../src/utils/committeeSessions.js';
import { SharePointCommitteeInvitationsProvider } from '../src/utils/committeeInvitationsProvider.js';
import { resetSpRestClient } from '../src/utils/spRestClient.js';

const now = new Date('2026-11-02T09:00:00Z');
const committee = { id: 'c1', name: 'Comité Éthique', presidentEmail: 'p@lfb.fr' };
const projectsById = new Map([
  ['p1', { id: 'p1', projectName: 'Projet A', ownerEmail: 'Owner@lfb.fr', sharedWith: ['co@lfb.fr'] }],
  ['p2', { id: 'p2', projectName: 'Projet <B>', ownerEmail: 'b@lfb.fr' }]
]);
const session = (overrides = {}) => ({
  id: 's1',
  committeeId: 'c1',
  startAt: '2026-11-10T13:00:00.000Z',
  durationMinutes: 60,
  status: 'published',
  location: 'https://teams.microsoft.com/l/meetup-join/abc',
  agenda: [
    { id: 'x1', projectId: 'p1', minutes: 20, guests: ['guest@lfb.fr', 'owner@lfb.fr'] },
    { id: 'x2', projectId: 'p2', minutes: 20 }
  ],
  ...overrides
});
const compute = (before, after) => computeSessionInvitations({
  before,
  after,
  committee,
  projectsById,
  buildProjectUrl: (id) => `https://app/?projectId=${id}`,
  now
});

test('une invitation par passage, sur toute la séance, au porteur, aux co-porteurs et aux invités', () => {
  const [first, second] = compute(null, session());
  assert.equal(first.id, buildInvitationId('s1', 'x1'));
  assert.equal(first.status, 'active');
  assert.deepEqual(first.attendees, ['owner@lfb.fr', 'co@lfb.fr', 'guest@lfb.fr']);
  assert.equal(first.startAt, '2026-11-10T13:00:00.000Z');
  assert.equal(first.endAt, '2026-11-10T14:00:00.000Z');
  assert.equal(first.subject, '[Comité Éthique] Presentation of Projet A');
  assert.match(first.bodyHtml, /keep the whole session free/);
  assert.match(first.bodyHtml, /https:\/\/teams\.microsoft\.com/);
  assert.match(second.bodyHtml, /Projet &lt;B&gt;/);
});

test('les membres lus à la demande rejoignent les invités, un projet dont la lecture échoue n’est pas décidé', () => {
  const withMembers = applyProjectMembers(projectsById, new Map([
    ['p1', ['co2@lfb.fr', 'co@lfb.fr']],
    ['p2', null]
  ]));
  assert.equal(withMembers.has('p2'), false);
  assert.deepEqual(projectsById.get('p1').sharedWith, ['co@lfb.fr']);
  const [first, ...rest] = computeSessionInvitations({
    after: session(),
    committee,
    projectsById: withMembers,
    now
  }).filter((invitation) => invitation.kind === 'presentation');
  assert.deepEqual(first.attendees, ['owner@lfb.fr', 'co@lfb.fr', 'co2@lfb.fr', 'guest@lfb.fr']);
  assert.equal(rest.length, 0);

  const bare = applyProjectMembers(new Map([['p2', projectsById.get('p2')]]), new Map([['p2', ['co3@lfb.fr']]]));
  assert.deepEqual(bare.get('p2').sharedWith, ['co3@lfb.fr']);
});

test('réordonner ou changer une durée ne change aucune invitation', () => {
  const before = session();
  const reordered = applySessionAction(before, { type: 'reorder', passageId: 'x2', direction: 'up' }, { isChair: true, now }).session;
  const resized = applySessionAction(reordered, { type: 'setMinutes', passageId: 'x1', minutes: 30 }, { isChair: true, now }).session;
  const fingerprints = (value) => compute(null, value).map(getInvitationFingerprint).sort();
  assert.deepEqual(fingerprints(resized), fingerprints(before));
});

test('une désinscription annule l’invitation du passage, et seulement celle-là', () => {
  const before = session();
  const after = applySessionAction(before, { type: 'unbook', passageId: 'x2' }, { now }).session;
  const changes = compute(before, after);
  assert.deepEqual(changes.map((entry) => [entry.passageId, entry.status]), [['x1', 'active'], ['x2', 'cancelled']]);
});

test('une séance annulée ou repassée en brouillon annule toutes ses invitations ; une séance passée n’en touche aucune', () => {
  const before = session();
  const cancelled = applySessionAction(before, { type: 'cancel' }, { isChair: true, now }).session;
  assert.deepEqual(compute(before, cancelled).map((entry) => entry.status), ['cancelled', 'cancelled']);
  assert.deepEqual(compute(null, session({ status: 'draft' })).map((entry) => entry.status), ['cancelled', 'cancelled']);
  assert.deepEqual(compute(null, session({ startAt: '2026-10-01T13:00:00.000Z' })), []);
});

test('déplacer la séance change le créneau de chaque invitation', () => {
  const before = session();
  const moved = applySessionAction(before, { type: 'update', patch: { startAt: '2026-11-12T13:00:00.000Z' } }, { isChair: true, now }).session;
  const changes = compute(before, moved);
  assert.deepEqual(changes.map((entry) => entry.startAt), ['2026-11-12T13:00:00.000Z', '2026-11-12T13:00:00.000Z']);
});

test('état de synchronisation : en attente tant que le flux n’a pas traité la dernière révision', () => {
  assert.equal(getInvitationSyncState({ revision: 2, processedRevision: 1 }), 'pending');
  assert.equal(getInvitationSyncState({ revision: 2, processedRevision: 2 }), 'done');
  assert.equal(getInvitationSyncState({ revision: 2, processedRevision: 2, syncState: 'error' }), 'error');
});

const makeResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name) => (String(name).toLowerCase() === 'content-type' ? 'application/json;odata=nometadata' : null) },
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body ?? ''))
});

const withFetch = async (handler, fn) => {
  const previous = globalThis.window;
  globalThis.window = {
    location: { origin: 'https://lfb1.sharepoint.com', pathname: '/sites/PN/CN-App/index.aspx', protocol: 'https:', hostname: 'lfb1.sharepoint.com' },
    fetch: async (url, init = {}) => handler(url, init)
  };
  resetSpRestClient();
  try {
    return await fn();
  } finally {
    globalThis.window = previous;
    resetSpRestClient();
  }
};

test('syncInvitation : n’écrit que ce qui a changé, et incrémente la révision qui déclenche le flux', async () => {
  const [invitation] = compute(null, session());
  const existingRow = {
    Id: 4,
    'odata.etag': '"3"',
    InvitationId: invitation.id,
    Status: 'active',
    Subject: invitation.subject,
    BodyHtml: invitation.bodyHtml,
    StartAt: invitation.startAt,
    EndAt: invitation.endAt,
    Location: invitation.location,
    Attendees: invitation.attendees.join(';'),
    Revision: 2,
    ProcessedRevision: 2
  };
  const writes = [];
  const handler = (row) => (url, init) => {
    if (url.endsWith('/_api/contextinfo')) {
      return makeResponse(200, { FormDigestValue: 'D', FormDigestTimeoutSeconds: 1800 });
    }
    if (init.method === 'POST') {
      writes.push({ merge: init.headers?.['X-HTTP-Method'] === 'MERGE', body: JSON.parse(init.body) });
      return makeResponse(init.headers?.['X-HTTP-Method'] === 'MERGE' ? 204 : 201, { Id: 9 });
    }
    return makeResponse(200, { value: row ? [row] : [] });
  };

  const unchanged = await withFetch(handler(existingRow), () => new SharePointCommitteeInvitationsProvider().syncInvitation(invitation));
  assert.equal(unchanged.written, false);
  assert.equal(writes.length, 0);

  const moved = { ...invitation, startAt: '2026-11-12T13:00:00.000Z', endAt: '2026-11-12T14:00:00.000Z' };
  const result = await withFetch(handler(existingRow), () => new SharePointCommitteeInvitationsProvider().syncInvitation(moved));
  assert.equal(result.written, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].merge, true);
  assert.equal(writes[0].body.Revision, 3);
  assert.equal(writes[0].body.StartAt, '2026-11-12T13:00:00.000Z');
  assert.equal('OutlookEventId' in writes[0].body, false);
  assert.equal('ProcessedRevision' in writes[0].body, false);

  writes.length = 0;
  const neverCreated = await withFetch(handler(null), () => new SharePointCommitteeInvitationsProvider().syncInvitation({ ...invitation, status: 'cancelled' }));
  assert.equal(neverCreated.written, false);
  assert.equal(writes.length, 0);

  const created = await withFetch(handler(null), () => new SharePointCommitteeInvitationsProvider().syncInvitation(invitation));
  assert.equal(created.written, true);
  assert.equal(writes[0].body.Revision, 1);
  assert.equal(writes[0].body.ProcessedRevision, 0);
  assert.equal(writes[0].body.Attendees, 'owner@lfb.fr;co@lfb.fr;guest@lfb.fr');
});

test('un passage dont le projet est introuvable n’est ni invité ni annulé', () => {
  const before = session({ agenda: [...session().agenda, { id: 'x3', projectId: 'unknown', minutes: 20 }] });
  const after = applySessionAction(before, { type: 'setGuests', passageId: 'x1', guests: ['new@lfb.fr'] }, { now }).session;
  assert.deepEqual(compute(before, after).map((entry) => entry.passageId), ['x1', 'x2']);
});

test('un sujet hors projet invite ses intervenants, et seulement s’il en a', () => {
  const before = session();
  const withoutPresenter = applySessionAction(before, { type: 'addTopic', passageId: 't1', title: 'Point RGPD', minutes: 10 }, { isChair: true, now }).session;
  assert.deepEqual(compute(before, withoutPresenter).map((entry) => entry.passageId), ['x1', 'x2']);

  const withPresenter = applySessionAction(withoutPresenter, {
    type: 'updateTopic',
    passageId: 't1',
    patch: { presenterEmails: ['DPO@lfb.fr'] }
  }, { isChair: true, now }).session;
  const topicInvitation = compute(withoutPresenter, withPresenter).find((entry) => entry.passageId === 't1');
  assert.equal(topicInvitation.status, 'active');
  assert.deepEqual(topicInvitation.attendees, ['dpo@lfb.fr']);
  assert.equal(topicInvitation.subject, '[Comité Éthique] Agenda item: Point RGPD');
  assert.equal(topicInvitation.startAt, '2026-11-10T13:00:00.000Z');
  assert.equal(topicInvitation.projectId, '');

  const presenterRemoved = applySessionAction(withPresenter, { type: 'updateTopic', passageId: 't1', patch: { presenterEmails: [] } }, { isChair: true, now }).session;
  assert.equal(compute(withPresenter, presenterRemoved).find((entry) => entry.passageId === 't1').status, 'cancelled');

  const topicRemoved = applySessionAction(withPresenter, { type: 'unbook', passageId: 't1' }, { isChair: true, now }).session;
  assert.equal(compute(withPresenter, topicRemoved).find((entry) => entry.passageId === 't1').status, 'cancelled');
});

test('étape 3 : une invitation des membres par séance publiée, avec le lien vers l’ordre du jour', async () => {
  const { buildMembersInvitationId } = await import('../src/utils/committeeInvitations.js');
  const withMembers = { ...committee, emails: ['p@lfb.fr', 'Membre@lfb.fr'] };
  const computeFor = (before, after) => computeSessionInvitations({
    before,
    after,
    committee: withMembers,
    projectsById,
    buildAgendaUrl: (id) => `https://app/?committeeSession=${id}`,
    now
  });

  const [members] = computeFor(null, session());
  assert.equal(members.id, buildMembersInvitationId('s1'));
  assert.equal(members.kind, 'members');
  assert.deepEqual(members.attendees, ['p@lfb.fr', 'membre@lfb.fr']);
  assert.equal(members.subject, '[Comité Éthique] Committee session');
  assert.match(members.bodyHtml, /committeeSession=s1/);
  assert.match(members.bodyHtml, /not updated when a project is added or removed/);

  // Inscrire ou retirer un projet ne change pas l'invitation des membres.
  const unbooked = applySessionAction(session(), { type: 'unbook', passageId: 'x2' }, { now }).session;
  const membersAfter = computeFor(session(), unbooked).find((entry) => entry.kind === 'members');
  assert.equal(getInvitationFingerprint(membersAfter), getInvitationFingerprint(members));

  // Annuler la séance annule aussi l'invitation des membres.
  const cancelled = applySessionAction(session(), { type: 'cancel' }, { isChair: true, now }).session;
  assert.equal(computeFor(session(), cancelled).find((entry) => entry.kind === 'members').status, 'cancelled');
});

test('étape 3 : sans lieu saisi, les passages reprennent le lien de la réunion Teams créée par le flux', async () => {
  const { buildMembersInvitationId, getEffectiveSessionLocation } = await import('../src/utils/committeeInvitations.js');
  const recordsById = { [buildMembersInvitationId('s1')]: { onlineMeetingUrl: 'https://teams.microsoft.com/l/meetup-join/created-by-flow' } };
  const withoutLocation = session({ location: '' });
  assert.equal(getEffectiveSessionLocation(withoutLocation, recordsById), 'https://teams.microsoft.com/l/meetup-join/created-by-flow');
  assert.equal(getEffectiveSessionLocation(session(), recordsById), 'https://teams.microsoft.com/l/meetup-join/abc');

  const [passage] = computeSessionInvitations({ after: withoutLocation, committee, projectsById, recordsById, now });
  assert.equal(passage.location, 'Microsoft Teams');
  assert.match(passage.bodyHtml, /<a href="https:\/\/teams\.microsoft\.com\/l\/meetup-join\/created-by-flow">Join the meeting<\/a>/);
});

test('le lieu Outlook garde un nom lisible, le lien Teams reste dans le corps', async () => {
  const { formatInvitationLocation } = await import('../src/utils/committeeInvitations.js');
  assert.equal(formatInvitationLocation('https://teams.microsoft.com/l/meetup-join/abc'), 'Microsoft Teams');
  assert.equal(formatInvitationLocation('https://zoom.us/j/123'), 'Online meeting');
  assert.equal(formatInvitationLocation('  Salle Pasteur, bâtiment B '), 'Salle Pasteur, bâtiment B');
  assert.equal(formatInvitationLocation(''), '');

  const invitations = compute(null, session());
  invitations.forEach((invitation) => assert.equal(invitation.location, 'Microsoft Teams'));
  const passage = invitations.find((invitation) => invitation.kind === 'presentation');
  assert.match(passage.bodyHtml, /meetup-join\/abc">Join the meeting/);

  // Sans lieu saisi, l'invitation des membres ne porte pas le lien : c'est le flux qui l'ajoute
  // au corps, si bien que l'arrivée du lien ne change pas l'invitation (aucune mise à jour).
  const { buildMembersInvitationId } = await import('../src/utils/committeeInvitations.js');
  const withoutLocation = session({ location: '' });
  const membersBefore = computeSessionInvitations({ after: withoutLocation, committee: { ...committee, emails: ['m@lfb.fr'] }, projectsById, now })
    .find((invitation) => invitation.kind === 'members');
  const membersAfter = computeSessionInvitations({
    after: withoutLocation,
    committee: { ...committee, emails: ['m@lfb.fr'] },
    projectsById,
    recordsById: { [buildMembersInvitationId('s1')]: { onlineMeetingUrl: 'https://teams.microsoft.com/l/meetup-join/created-by-flow' } },
    now
  }).find((invitation) => invitation.kind === 'members');
  assert.ok(membersBefore);
  assert.equal(membersBefore.location, '');
  assert.equal(getInvitationFingerprint(membersAfter), getInvitationFingerprint(membersBefore));
});

test('réconciliation : seules les invitations qui diffèrent de ce qui est enregistré sont réécrites', async () => {
  const { selectInvitationsToSync } = await import('../src/utils/committeeInvitations.js');
  const [first, second] = compute(null, session());
  const recordsById = {
    [first.id]: { ...first, revision: 1, processedRevision: 1 },
    [second.id]: { ...second, attendees: ['b@lfb.fr', 'ancien@lfb.fr'] }
  };
  assert.deepEqual(selectInvitationsToSync([first, second], recordsById).map((entry) => entry.id), [second.id]);

  const cancelledNeverCreated = { ...first, id: 's1::ghost', status: 'cancelled' };
  const cancelledAlready = { ...first, status: 'cancelled' };
  assert.deepEqual(selectInvitationsToSync([cancelledNeverCreated], recordsById), []);
  assert.deepEqual(selectInvitationsToSync([cancelledAlready], { [first.id]: { ...first, status: 'cancelled' } }), []);
  assert.deepEqual(selectInvitationsToSync([cancelledAlready], recordsById).map((entry) => entry.status), ['cancelled']);
});

test('les invitations des porteurs et des intervenants pointent vers leur créneau dans l’ordre du jour', () => {
  const withTopic = session({
    agenda: [
      { id: 'x1', projectId: 'p1', minutes: 20 },
      { id: 't1', kind: 'topic', title: 'Charte', presenterEmails: ['speaker@lfb.fr'], minutes: 10 }
    ]
  });
  const invitations = computeSessionInvitations({
    before: null,
    after: withTopic,
    committee,
    projectsById,
    buildProjectUrl: (id) => `https://app/?projectId=${id}`,
    buildAgendaUrl: (id) => `https://app/?committeeSession=${id}`,
    now
  });
  const passage = invitations.find((entry) => entry.id === buildInvitationId('s1', 'x1'));
  const topic = invitations.find((entry) => entry.id === buildInvitationId('s1', 't1'));
  assert.ok(passage.bodyHtml.includes('href="https://app/?committeeSession=s1"'));
  assert.ok(topic.bodyHtml.includes('href="https://app/?committeeSession=s1"'));
});

// Le texte de l'invitation entre dans son empreinte : s'il dépendait du fuseau du poste, chaque
// ouverture de l'application depuis un autre fuseau réécrirait (et renverrait) toutes les
// invitations à venir. Chaque fuseau tourne dans son propre processus, comme un autre navigateur.
const INVITATION_MODULE_URL = new URL('../src/utils/committeeInvitations.js', import.meta.url).href;
const OTHER_TIME_ZONES = [
  'Europe/Paris',
  'UTC',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
  'Asia/Tokyo',
  'Asia/Kolkata',
  'Australia/Sydney',
  'Pacific/Kiritimati',
  'Pacific/Pago_Pago'
];

const computeInvitationsInTimeZone = async (timeZone, sessionInput) => {
  const { execFileSync } = await import('node:child_process');
  const script = `
    const { computeSessionInvitations, getInvitationFingerprint } = await import(${JSON.stringify(INVITATION_MODULE_URL)});
    const input = JSON.parse(process.argv[1]);
    const invitations = computeSessionInvitations({
      after: input.session,
      committee: input.committee,
      projectsById: new Map(input.projects),
      buildProjectUrl: (id) => 'https://example.sharepoint.com/sites/x/SitePages/App.aspx?projectId=' + id,
      buildAgendaUrl: (id) => 'https://example.sharepoint.com/sites/x/SitePages/App.aspx?committeeSession=' + id,
      now: new Date(input.now)
    });
    process.stdout.write(JSON.stringify({
      offsetMinutes: new Date(input.session.startAt).getTimezoneOffset(),
      invitations: invitations.map((invitation) => ({ id: invitation.id, bodyHtml: invitation.bodyHtml, fingerprint: getInvitationFingerprint(invitation) }))
    }));
  `;
  const output = execFileSync(process.execPath, ['--input-type=module', '-e', script, JSON.stringify({
    session: sessionInput,
    committee: { ...committee, emails: ['member@lfb.fr'] },
    projects: Array.from(projectsById.entries()),
    now: '2026-06-01T09:00:00Z'
  })], { env: { ...process.env, TZ: timeZone }, encoding: 'utf8' });
  return JSON.parse(output);
};

const timeZoneCases = [
  { label: 'hiver (UTC+1)', startAt: '2026-12-09T14:30:00.000Z', expected: 'Wednesday, 9 December 2026, 15:30–16:30 (Paris time)' },
  { label: 'été (UTC+2)', startAt: '2026-07-01T12:00:00.000Z', expected: 'Wednesday, 1 July 2026, 14:00–15:00 (Paris time)' },
  { label: 'jour différent à Paris', startAt: '2026-12-31T23:30:00.000Z', expected: 'Friday, 1 January 2027, 00:30–01:30 (Paris time)' }
];

timeZoneCases.forEach(({ label, startAt, expected }) => {
  test(`invitations: same text and fingerprint whatever the viewer's time zone — ${label}`, async () => {
    const sessionInput = {
      ...session({ startAt, durationMinutes: 60 }),
      agenda: [
        { id: 'x1', projectId: 'p1', minutes: 20 },
        { id: 't1', kind: 'topic', title: 'Point divers', presenterEmails: ['speaker@lfb.fr'], minutes: 10 }
      ]
    };
    const results = [];
    for (const timeZone of OTHER_TIME_ZONES) {
      const result = await computeInvitationsInTimeZone(timeZone, sessionInput);
      results.push({ timeZone, offsetMinutes: result.offsetMinutes, invitations: result.invitations });
    }
    // Les fuseaux ont bien été appliqués : les processus ne sont pas tous à la même heure locale.
    assert.ok(new Set(results.map((result) => result.offsetMinutes)).size >= 8);
    const [reference] = results;
    assert.equal(reference.invitations.length, 3);
    reference.invitations.forEach((invitation) => {
      assert.ok(invitation.bodyHtml.includes(`Session${invitation.id.endsWith('::members') ? ' of' : ':'}`));
      assert.ok(invitation.bodyHtml.includes(expected), `${invitation.id} : ${invitation.bodyHtml}`);
    });
    results.slice(1).forEach(({ timeZone, invitations }) => {
      assert.deepEqual(invitations, reference.invitations, `différence avec ${timeZone}`);
    });
  });
});
