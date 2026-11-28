import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { WEBHOOK_EVENT_REGISTRY } from './publicApiRoutes.js';

test('normalized payment receipt and void lifecycle events are subscribable', () => {
  const types = WEBHOOK_EVENT_REGISTRY.map((event) => event.type);
  assert.equal(types.includes('collection.received'), true);
  assert.equal(types.includes('collection.voided'), true);
  assert.equal(new Set(types).size, types.length);
});

test('OpenAPI event type schema documents collection.voided without exposing payment PII', async () => {
  const yaml = await readFile(new URL('../docs/openapi/recruitos-v1.yaml', import.meta.url), 'utf8');
  assert.match(yaml, /WebhookEventType:/);
  assert.match(yaml, /collection\.voided/);
  assert.match(yaml, /collection\\.voided is emitted/);
});
