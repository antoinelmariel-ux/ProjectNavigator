import test from 'node:test';
import assert from 'node:assert/strict';
import { stampReviewedVersions, getStatusHistory } from '../src/utils/perimeterReview.js';

const wrap = (entry) => ({ teams: { a: entry }, committees: {} });

test('un changement de statut est ajouté à l\'historique, un simple commentaire non', () => {
  const first = stampReviewedVersions(wrap({ status: 'pending_information', comment: 'q' }), wrap(undefined), 1, '2026-01-01T10:00:00Z');
  assert.deepEqual(getStatusHistory(first.teams.a), [{ status: 'pending_information', at: '2026-01-01T10:00:00Z' }]);
  const second = stampReviewedVersions(wrap({ status: 'validated', comment: 'q' }), first, 1, '2026-01-05T10:00:00Z');
  assert.equal(getStatusHistory(second.teams.a).length, 2);
  const third = stampReviewedVersions(wrap({ status: 'validated', comment: 'autre' }), second, 1, '2026-01-06T10:00:00Z');
  assert.equal(getStatusHistory(third.teams.a).length, 2);
  const kept = stampReviewedVersions(wrap({ status: 'validated', comment: 'autre' }), third, 1, '2026-01-07T10:00:00Z');
  assert.equal(getStatusHistory(kept.teams.a).length, 2);
});
