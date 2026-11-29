import test from 'node:test';
import assert from 'node:assert/strict';
import { dedupeRecentActivities } from './recentActivity.js';

test('deduplicates identical activity events', () => {
  const event = { id: 'ACT-1', title: 'Interview scheduled', detail: 'Candidate A · Recruiter', at: '2026-11-29T10:00:00.000Z' };
  assert.deepEqual(dedupeRecentActivities([event, { ...event }]), [event]);
});

test('keeps distinct events and sorts newest first', () => {
  const older = { id: 'ACT-1', title: 'Interview scheduled', detail: 'Candidate A', at: '2026-11-28T10:00:00.000Z' };
  const newer = { id: 'ACT-2', title: 'Candidate updated', detail: 'Candidate B', at: '2026-11-29T10:00:00.000Z' };
  const sameTimeDifferentEvent = { id: 'ACT-3', title: 'Client created', detail: 'Client C', at: newer.at };
  assert.deepEqual(dedupeRecentActivities([older, newer, sameTimeDifferentEvent]), [newer, sameTimeDifferentEvent, older]);
});

test('filters invalid timestamps and limits the dashboard to five events', () => {
  const events = Array.from({ length: 7 }, (_, index) => ({
    id: String(index),
    title: 'Update',
    detail: String(index),
    at: new Date(Date.UTC(2026, 10, 29, index)).toISOString(),
  }));
  events.push({ id: 'bad', title: 'Bad', detail: '', at: 'not-a-date' });
  const result = dedupeRecentActivities(events);
  assert.equal(result.length, 5);
  assert.equal(result[0].id, '6');
  assert.equal(result.some((item) => item.id === 'bad'), false);
});
