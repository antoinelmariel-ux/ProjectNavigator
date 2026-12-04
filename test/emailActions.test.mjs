import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMAIL_ACTION_ACTIVITY,
  EMAIL_ACTION_MEETING,
  readEmailAction
} from '../src/utils/emailActions.js';
import { buildActionsBlock } from '../src/utils/notificationTemplates.js';
import { listCommitteeParticipants } from '../src/utils/validationCommittee.js';

test('réponses données d’un clic depuis un mail', () => {
  assert.deepEqual(readEmailAction('?projectId=p1&meetingResponse=yes&meetingTeam=quality'), {
    kind: EMAIL_ACTION_MEETING, answer: 'yes', teamId: 'quality', committeeId: ''
  });
  assert.deepEqual(readEmailAction('?meetingResponse=yes&meetingCommittee=cvc'), {
    kind: EMAIL_ACTION_MEETING, answer: 'yes', teamId: '', committeeId: 'cvc'
  });
  assert.deepEqual(readEmailAction(new URLSearchParams('meetingResponse=no')), {
    kind: EMAIL_ACTION_MEETING, answer: 'no', teamId: '', committeeId: ''
  });
  assert.deepEqual(readEmailAction('?projectActivity=active'), { kind: EMAIL_ACTION_ACTIVITY });
  assert.equal(readEmailAction('?meetingResponse=maybe'), null);
  assert.equal(readEmailAction('?projectActivity=inactive'), null);
  assert.equal(readEmailAction(''), null);
});

test('boutons d’un mail : liens http(s) seulement, textes échappés', () => {
  assert.equal(buildActionsBlock([]), '');
  assert.equal(buildActionsBlock([{ label: 'X', url: 'javascript:alert(1)' }]), '');
  const html = buildActionsBlock([
    { label: 'Oui <b>', url: 'https://example.com/?a=1&b=2' },
    { label: 'Non', url: 'https://example.com/', tone: 'secondary' }
  ]);
  assert.match(html, /data-cn-actions="true"/);
  assert.match(html, /Oui &lt;b&gt;/);
  assert.match(html, /href="https:\/\/example.com\/\?a=1&amp;b=2"/);
  assert.equal((html.match(/<a /g) || []).length, 2);
});

test('participants d’un comité : présidence d’abord, sans doublon', () => {
  assert.deepEqual(listCommitteeParticipants({
    presidentEmail: 'Chair@Example.com',
    vicePresidentEmail: 'vice@example.com',
    emails: ['member@example.com', 'chair@example.com']
  }), [
    { email: 'chair@example.com', role: 'president' },
    { email: 'vice@example.com', role: 'vicePresident' },
    { email: 'member@example.com' }
  ]);
  assert.deepEqual(listCommitteeParticipants(null), []);
});
