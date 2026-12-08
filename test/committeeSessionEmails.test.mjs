import test from 'node:test';
import assert from 'node:assert/strict';
import { describeCommitteeSessionForEmail } from '../src/utils/committeeSessionEmails.js';

const session = (location) => ({
  id: 's1',
  committeeId: 'c1',
  startAt: '2026-11-10T13:00:00.000Z',
  durationMinutes: 60,
  status: 'published',
  location
});

test('un e-mail du calendrier ne contient jamais le lien Teams ni la salle', () => {
  ['https://teams.microsoft.com/l/meetup-join/secret', 'Salle Pasteur, bâtiment B', ''].forEach((location) => {
    const text = describeCommitteeSessionForEmail(session(location));
    assert.match(text, /^Session: Tuesday,? 10 November 2026, /);
    assert.equal(text.includes('teams.microsoft.com'), false);
    assert.equal(text.includes('Pasteur'), false);
    assert.match(text, /How to join is in your Outlook invitation/);
  });
});

test('une séance annulée ne renvoie pas vers « comment rejoindre »', () => {
  const text = describeCommitteeSessionForEmail(session('https://teams.microsoft.com/l/meetup-join/secret'), { withJoinHint: false });
  assert.equal(text.includes('How to join'), false);
  assert.equal(text.includes('teams.microsoft.com'), false);
});

// L'heure d'un e-mail est celle de Paris, quel que soit le fuseau du poste de la personne dont
// l'action déclenche l'envoi. Chaque fuseau tourne dans son propre processus, comme un autre navigateur.
const EMAILS_MODULE_URL = new URL('../src/utils/committeeSessionEmails.js', import.meta.url).href;
const TIME_ZONES = [
  'Europe/Paris', 'UTC', 'Europe/London', 'America/New_York', 'America/Los_Angeles',
  'Asia/Tokyo', 'Asia/Kolkata', 'Australia/Sydney', 'Pacific/Kiritimati', 'Pacific/Pago_Pago'
];

const describeInTimeZone = async (timeZone, sessionInput) => {
  const { execFileSync } = await import('node:child_process');
  const script = `
    const { describeCommitteeSessionForEmail } = await import(${JSON.stringify(EMAILS_MODULE_URL)});
    const input = JSON.parse(process.argv[1]);
    process.stdout.write(JSON.stringify({
      offsetMinutes: new Date(input.startAt).getTimezoneOffset(),
      texts: [describeCommitteeSessionForEmail(input), describeCommitteeSessionForEmail(input, { withJoinHint: false })]
    }));
  `;
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script, JSON.stringify(sessionInput)], {
    env: { ...process.env, TZ: timeZone },
    encoding: 'utf8'
  }));
};

[
  { label: 'hiver (UTC+1)', startAt: '2026-12-09T14:30:00.000Z', expected: 'Session: Wednesday, 9 December 2026, 15:30–16:30 (Paris time).' },
  { label: 'été (UTC+2)', startAt: '2026-07-01T12:00:00.000Z', expected: 'Session: Wednesday, 1 July 2026, 14:00–15:00 (Paris time).' },
  { label: 'jour différent à Paris', startAt: '2026-12-31T23:30:00.000Z', expected: 'Session: Friday, 1 January 2027, 00:30–01:30 (Paris time).' }
].forEach(({ label, startAt, expected }) => {
  test(`un e-mail du calendrier donne l'heure de Paris, quel que soit le fuseau du poste — ${label}`, async () => {
    const results = [];
    for (const timeZone of TIME_ZONES) {
      results.push({ timeZone, ...(await describeInTimeZone(timeZone, { ...session(''), startAt })) });
    }
    assert.ok(new Set(results.map((result) => result.offsetMinutes)).size >= 8);
    results.forEach(({ timeZone, texts: [withHint, withoutHint] }) => {
      assert.ok(withHint.startsWith(expected), `${timeZone} : ${withHint}`);
      assert.equal(withoutHint, expected, timeZone);
    });
  });
});
