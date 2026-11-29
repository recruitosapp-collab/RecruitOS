import test from 'node:test';
import assert from 'node:assert/strict';
import { WEBHOOK_EVENT_REGISTRY } from './publicApiRoutes.js';

test('public webhook registry exposes precise recruiter and vendor lifecycle events', () => {
  const types = new Set(WEBHOOK_EVENT_REGISTRY.map((event) => event.type));
  for (const type of [
    'recruiter.created',
    'recruiter.updated',
    'recruiter.status_changed',
    'recruiter.archived',
    'vendor.created',
    'vendor.updated',
    'vendor.status_changed',
    'vendor.archived',
  ]) {
    assert.equal(types.has(type), true, type);
  }
});
