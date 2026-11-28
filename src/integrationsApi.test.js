import test from 'node:test';
import assert from 'node:assert/strict';
import {
  API_SCOPE_DEFINITIONS,
  IntegrationRequestError,
  integrationRequest,
  roleSupportsScope,
  validateApiKeyDraft,
  validateWebhookDraft,
} from './integrationsApi.js';

const ownerRole = { id: 'owner', modules: ['Leads & CRM', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Invoices', 'Collections', 'Agreements', 'Recruiters', 'Vendors'] };

test('scope options match the public API allowlist and require the separate candidate PII scope', () => {
  assert.equal(API_SCOPE_DEFINITIONS.length, 12);
  assert.equal(roleSupportsScope(ownerRole, 'candidates:read'), true);
  assert.equal(roleSupportsScope({ modules: ['Requirements'] }, 'candidates:read'), false);
  assert.equal(validateApiKeyDraft({ name: 'ERP', roleId: 'owner', scopes: ['candidates:pii:read'], rateLimitPerMinute: 60 }).error, 'Candidate contact details also require candidates:read.');
});

test('API key validation bounds name, scopes, expiry and per-minute rate limit', () => {
  const valid = validateApiKeyDraft({ name: ' ERP connector ', roleId: 'owner', scopes: ['requirements:read'], rateLimitPerMinute: 60, expiresAt: '' });
  assert.deepEqual(valid.value, { name: 'ERP connector', roleId: 'owner', scopes: ['requirements:read'], rateLimitPerMinute: 60, expiresAt: null });
  assert.match(validateApiKeyDraft({ name: '', roleId: 'owner', scopes: ['requirements:read'], rateLimitPerMinute: 60 }).error, /key name/);
  assert.match(validateApiKeyDraft({ name: 'ERP', roleId: 'owner', scopes: [], rateLimitPerMinute: 60 }).error, /scopes/);
  assert.match(validateApiKeyDraft({ name: 'ERP', roleId: 'owner', scopes: ['requirements:read', 'requirements:read'], rateLimitPerMinute: 60 }).error, /scopes/);
  assert.match(validateApiKeyDraft({ name: 'ERP', roleId: 'owner', scopes: ['requirements:read'], rateLimitPerMinute: 601 }).error, /1 to 600/);
  assert.match(validateApiKeyDraft({ name: 'ERP', roleId: 'owner', scopes: ['requirements:read'], rateLimitPerMinute: 60, expiresAt: '2020-01-01' }, Date.parse('2026-01-01')).error, /future/);
});

test('API key expiry is normalized to UTC and capped at 365 days', () => {
  const now = Date.parse('2026-01-01T00:00:00.000Z');
  const valid = validateApiKeyDraft({ name: 'ERP', roleId: 'owner', scopes: ['requirements:read'], rateLimitPerMinute: 1, expiresAt: '2026-02-01T12:00' }, now);
  assert.equal(valid.value.expiresAt, new Date('2026-02-01T12:00').toISOString());
  assert.match(validateApiKeyDraft({ name: 'ERP', roleId: 'owner', scopes: ['requirements:read'], rateLimitPerMinute: 1, expiresAt: '2027-01-02T00:00' }, now).error, /365 days/);
});

test('webhook validation rejects unsafe URL classes and invalid event sets', () => {
  for (const url of [
    'http://hooks.example.com/events',
    'https://localhost/events',
    'https://127.0.0.1/events',
    'https://169.254.169.254/latest/meta-data',
    'https://[::1]/events',
    'https://hooks.example.com:8443/events',
    'https://user:pass@hooks.example.com/events',
    'https://hooks.example.com/events?secret=x',
    'https://hooks.example.com/events#fragment',
    'https://receiver.test/events',
  ]) assert.ok(validateWebhookDraft({ name: 'Receiver', url, events: ['candidate.updated'] }).error, url);
  assert.ok(validateWebhookDraft({ name: 'Receiver', url: 'https://hooks.example.com/events', events: [] }).error);
  assert.equal(validateWebhookDraft({ name: 'Receiver', url: 'https://hooks.example.com/events', events: ['candidate.updated', 'test.ping'] }).value.events.length, 2);
});

test('management helper sends only same-origin credentials and never adds tenant or bearer selectors', async () => {
  let call;
  const result = await integrationRequest('/api/integrations/api-keys', { method: 'POST', body: { name: 'ERP' } }, async (url, init) => {
    call = { url, init };
    return new Response(JSON.stringify({ key: { id: 'key-1' } }), { status: 201, headers: { 'Content-Type': 'application/json' } });
  });
  assert.equal(result.key.id, 'key-1');
  assert.equal(call.url, '/api/integrations/api-keys');
  assert.equal(call.init.credentials, 'same-origin');
  assert.equal(call.init.headers['Content-Type'], 'application/json');
  assert.equal(call.init.headers.Authorization, undefined);
  assert.equal(call.init.headers['X-RecruitOS-Tenant-ID'], undefined);
  assert.equal(call.init.body, JSON.stringify({ name: 'ERP' }));
});

test('management helper rejects external paths before calling fetch', async () => {
  let called = false;
  await assert.rejects(integrationRequest('https://attacker.test/api/integrations/api-keys', {}, async () => { called = true; }), /same-origin/);
  assert.equal(called, false);
});

test('management helper preserves HTTP 501 and 503 disabled/unavailable states', async () => {
  await assert.rejects(
    integrationRequest('/api/integrations/webhooks', {}, async () => new Response(JSON.stringify({ error: 'Worker route disabled.' }), { status: 501 })),
    (error) => error instanceof IntegrationRequestError && error.status === 501,
  );
  await assert.rejects(
    integrationRequest('/api/integrations/webhooks', {}, async () => new Response(JSON.stringify({ error: 'Migration not ready.' }), { status: 503 })),
    (error) => error instanceof IntegrationRequestError && error.status === 503,
  );
});
