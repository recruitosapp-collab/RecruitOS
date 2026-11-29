import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { WEBHOOK_EVENT_REGISTRY } from './publicApiRoutes.js';

test('invoice adjustment lifecycle is registered exactly once', () => {
  const types = WEBHOOK_EVENT_REGISTRY.map((event) => event.type);
  assert.equal(types.includes('invoice.created'), true);
  assert.equal(types.includes('invoice.updated'), true);
  assert.equal(types.includes('invoice.status_changed'), true);
  assert.equal(types.includes('invoice.adjustment.status_changed'), true);
  assert.equal(new Set(types).size, types.length);
});

test('OpenAPI and integration guide document the adjustment event and minimized payload', async () => {
  const yaml = await readFile(new URL('../docs/openapi/recruitos-v1.yaml', import.meta.url), 'utf8');
  const guide = await readFile(new URL('../docs/RecruitOS-Public-API-and-Webhooks.md', import.meta.url), 'utf8');
  assert.match(yaml, /invoice\.adjustment\.status_changed/);
  assert.match(yaml, /adjustment status changed/);
  assert.match(guide, /invoice\.adjustment\.status_changed/);
  assert.match(guide, /amount_minor/);
  assert.match(guide, /reason.*actor|actor.*reason/i);
});
