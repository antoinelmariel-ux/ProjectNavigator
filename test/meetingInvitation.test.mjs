import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMeetingIcs,
  escapeIcsText,
  foldIcsLine,
  formatIcsUtc,
  getDefaultMeetingStart
} from '../src/utils/meetingInvitation.js';

const unfold = (ics) => ics.replace(/\r\n /g, '');

test('dates iCalendar en UTC', () => {
  assert.equal(formatIcsUtc(new Date('2026-05-10T08:05:09.000Z')), '20260510T080509Z');
  assert.equal(formatIcsUtc('pas une date'), '');
});

test('échappement des textes', () => {
  assert.equal(escapeIcsText('a;b,c\\d\nline'), 'a\\;b\\,c\\\\d\\nline');
});

test('lignes repliées à 75 octets, jamais au milieu d’un caractère', () => {
  const line = `DESCRIPTION:${'é'.repeat(80)}`;
  const folded = foldIcsLine(line);
  const encoder = new TextEncoder();
  folded.split('\r\n').forEach((part) => assert.ok(encoder.encode(part).length <= 75, part));
  assert.equal(folded.replace(/\r\n /g, ''), line);
});

test('obligatoires et facultatifs, sans doublon ni adresse invalide', () => {
  const ics = buildMeetingIcs({
    uid: 'meeting-p1',
    organizerEmail: 'Owner@Example.com',
    organizerName: 'Owner "Name"',
    required: ['alice@example.com', 'ALICE@example.com', 'pas-un-mail'],
    optional: ['bob@example.com', 'alice@example.com'],
    subject: 'Réunion ; projet, test',
    description: 'Lien : https://example.com/app?projectId=p1',
    url: 'https://example.com/app?projectId=p1',
    start: '2026-05-10T08:00:00.000Z',
    durationMinutes: 90,
    now: new Date('2026-05-01T00:00:00.000Z')
  });
  const text = unfold(ics);
  assert.ok(ics.endsWith('\r\n'));
  assert.match(text, /^BEGIN:VCALENDAR\r\n/);
  assert.match(text, /METHOD:REQUEST/);
  assert.match(text, /DTSTART:20260510T080000Z/);
  assert.match(text, /DTEND:20260510T093000Z/);
  assert.match(text, /SUMMARY:Réunion \\; projet\\, test/);
  assert.match(text, /ORGANIZER;CN="Owner Name":mailto:owner@example.com/);
  assert.equal((text.match(/ROLE=REQ-PARTICIPANT/g) || []).length, 1);
  assert.match(text, /ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:alice@example.com/);
  assert.equal((text.match(/ROLE=OPT-PARTICIPANT/g) || []).length, 1);
  assert.match(text, /ROLE=OPT-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:bob@example.com/);
  assert.match(text, /URL:https:\/\/example.com\/app\?projectId=p1/);
});

test('pas de fichier sans date de début valide', () => {
  assert.equal(buildMeetingIcs({ start: 'n’importe quoi' }), '');
});

test('proposition par défaut : prochain jour ouvré à 10 h', () => {
  const friday = new Date(2026, 4, 8, 15, 0);
  const proposed = getDefaultMeetingStart(friday);
  assert.equal(proposed.getDay(), 1);
  assert.equal(proposed.getHours(), 10);
  assert.equal(proposed.getMinutes(), 0);
  const tuesday = getDefaultMeetingStart(new Date(2026, 4, 4, 9, 0));
  assert.equal(tuesday.getDate(), 5);
});
