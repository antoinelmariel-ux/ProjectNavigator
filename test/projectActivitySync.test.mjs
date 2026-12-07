import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProjectActivityRow,
  getProjectActivityFingerprint,
  getReminderSentAtToAdopt,
  selectProjectActivityRowsToSync
} from '../src/utils/projectActivitySync.js';
import { ACTIVITY_CHECK_KEY } from '../src/utils/projectHold.js';

const project = {
  id: 'p1',
  projectName: 'Projet',
  status: 'submitted',
  submittedAt: '2026-10-01T09:30:00.456Z',
  answers: {}
};

test('la ligne porte la dernière action à la seconde et des destinataires normalisés', () => {
  const row = buildProjectActivityRow({
    project,
    isTracked: true,
    to: ['Owner@Company.com'],
    cc: ['co@company.com', 'owner@company.com'],
    subject: 'Sujet',
    body: '<p>x</p>',
    notificationType: 'Is your project still in progress?'
  });
  assert.equal(row.projectId, 'p1');
  assert.equal(row.lastActivityAt, '2026-10-01T09:30:00Z');
  assert.deepEqual(row.toEmails, ['owner@company.com']);
  assert.deepEqual(row.ccEmails, ['co@company.com']);
  assert.equal(row.isTracked, true);
});

test('une ligne relue de SharePoint (sans millisecondes, sans corps) ne paraît pas modifiée', () => {
  const row = buildProjectActivityRow({ project, isTracked: true, to: ['owner@company.com'], body: '<p>x</p>' });
  const record = {
    projectId: 'p1',
    projectName: 'Projet',
    isTracked: true,
    lastActivityAt: '2026-10-01T09:30:00Z',
    toEmails: ['owner@company.com'],
    ccEmails: [],
    reminderSentAt: '2026-11-01T06:00:00Z'
  };
  assert.equal(getProjectActivityFingerprint(record), getProjectActivityFingerprint(row));
  assert.deepEqual(selectProjectActivityRowsToSync([row], { p1: record }), []);
});

test('seules les lignes modifiées sont écrites ; un projet non suivi sans ligne n’en crée pas', () => {
  const tracked = buildProjectActivityRow({ project, isTracked: true, to: ['owner@company.com'] });
  const untracked = buildProjectActivityRow({ project: { ...project, id: 'p2' }, isTracked: false });
  const stopped = buildProjectActivityRow({ project: { ...project, id: 'p3' }, isTracked: false });
  const records = {
    p3: { ...stopped, isTracked: true }
  };
  assert.deepEqual(
    selectProjectActivityRowsToSync([tracked, untracked, stopped], records).map((row) => row.projectId),
    ['p1', 'p3']
  );
});

test('la date de relance du flux n’est reprise que si elle est plus récente', () => {
  assert.equal(getReminderSentAtToAdopt(project, { reminderSentAt: '' }), '');
  assert.equal(getReminderSentAtToAdopt(project, { reminderSentAt: '2026-11-01T06:00:00Z' }), '2026-11-01T06:00:00.000Z');
  const reminded = { ...project, answers: { [ACTIVITY_CHECK_KEY]: { reminderSentAt: '2026-11-01T06:00:00.300Z' } } };
  assert.equal(getReminderSentAtToAdopt(reminded, { reminderSentAt: '2026-11-01T06:00:00Z' }), '');
  assert.equal(getReminderSentAtToAdopt(reminded, { reminderSentAt: '2026-12-02T06:00:00Z' }), '2026-12-02T06:00:00.000Z');
});
