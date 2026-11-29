import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduledInterviewsInPeriod } from './interviewMetrics.js';

test('counts only scheduled interviews and supports legacy date fields', () => {
  const interviews = [
    { id: 'date', status: 'Scheduled', date: '2026-11-29' },
    { id: 'scheduled-at', status: 'scheduled', scheduledAt: '2026-11-29T10:00:00Z' },
    { id: 'legacy-date', status: 'Scheduled', interviewDate: '2026-11-30' },
    { id: 'awaiting', status: 'Awaiting Feedback', date: '2026-11-29' },
    { id: 'cancelled', status: 'Cancelled', date: '2026-11-29' },
    { id: 'completed', status: 'Completed', date: '2026-11-29' },
    { id: 'outside', status: 'Scheduled', date: '2026-12-02' },
  ];
  const result = scheduledInterviewsInPeriod(interviews, (value) => {
    const date = String(value || '').slice(0, 10);
    return date >= '2026-11-01' && date < '2026-12-01';
  });
  assert.deepEqual(result.map((item) => item.id), ['date', 'scheduled-at', 'legacy-date']);
});

test('handles empty collections and preserves an all-time predicate', () => {
  assert.deepEqual(scheduledInterviewsInPeriod(null), []);
  assert.deepEqual(scheduledInterviewsInPeriod([{ id: 'x', status: 'Cancelled' }]), []);
  assert.deepEqual(scheduledInterviewsInPeriod([{ id: 'y', status: 'Scheduled' }]).map((item) => item.id), ['y']);
});
