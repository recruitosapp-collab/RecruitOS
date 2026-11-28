import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePublicApiRoute, WEBHOOK_EVENT_REGISTRY } from './publicApiRoutes.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const keyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ownerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const bearer = 'Bearer ros_live_' + keyId + '_' + 'a'.repeat(43);

function makeContext(overrides = {}) {
  const calls = {};
  const repository = {
    authenticateCredential: async (input) => {
      calls.auth = input;
      return {
        tenant_id: tenantId, key_id: keyId, scopes: ['requirements:read'],
        role_id: 'owner', rate_limit_per_minute: 60, environment: 'production',
      };
    },
    consumeRateLimit: async () => ({ allowed: true, remaining: 59, retry_after_seconds: 60, reset_at: '2026-11-28T04:00:00.000Z' }),
    createApiKey: async (input) => { calls.createKey = input; return { id: input.keyId, name: input.name, key_prefix: input.keyPrefix }; },
    listApiKeys: async () => [],
    rotateApiKey: async () => ({ revoked: true, key: { id: keyId } }),
    revokeApiKey: async () => ({ revoked: true }),
    createWebhookSubscription: async (input) => { calls.createWebhook = input; return { id: input.subscriptionId, name: input.name }; },
    listWebhookSubscriptions: async () => [{ id: keyId, endpoint_url: 'https://hooks.partner.com/recruitos' }],
    rotateWebhookSecret: async () => ({ rotated: true, subscription: { id: keyId } }),
    revokeWebhookSubscription: async () => ({ revoked: true }),
    enqueueWebhookEvent: async (input) => { calls.enqueue = input; return { queued: 1 }; },
    listWebhookDeliveries: async () => [],
  };
  const sessions = { get: async () => ({ userId: ownerId, expiresAt: Date.now() + 60_000 }) };
  const ownerStores = {
    readStore: async (key) => key === 'users'
      ? [{ id: ownerId, active: true, isOwner: true }]
      : [{ id: 'owner', active: true, modules: ['Requirements', 'Candidates', 'Leads & CRM'] }],
  };
  const workspaceStores = {
    readStore: async (key) => {
      if (key === 'roles') return [{ id: 'owner', active: true, modules: ['Requirements', 'Candidates', 'Leads & CRM'] }];
      if (key === 'settings') return {};
      if (key === 'workspace') return {
        requirements: [
          { id: 'req-1', title: 'SDR', status: 'Open', clientId: 'client-1', secretInternal: 'never-return' },
          { id: 'req-2', title: 'Recruiter', status: 'Closed', clientId: 'client-2' },
        ],
        candidates: [{ id: 'candidate-1', name: 'A Candidate', email: 'person@example.test', phone: '+911234567890', consentStatus: 'Granted' }],
      };
      return null;
    },
    listRequirementRegistry: async (query) => ({
      rows: [], total: 0, page: query.page, pageSize: query.pageSize,
      projectionReady: false, source: 'workspace_compatibility',
    }),
    listCandidateRegistry: async (query) => ({
      rows: [], total: 0, page: query.page, pageSize: query.pageSize,
      projectionReady: false, source: 'workspace_compatibility',
    }),
    listInterviewRegistry: async (query) => ({
      rows: [], total: 0, page: query.page, pageSize: query.pageSize,
      projectionReady: false, source: 'workspace_compatibility',
    }),
  };
  return {
    repository, sessions, stores: ownerStores, tenantId, runtimeTenantId: tenantId,
    createStoresForTenant: () => workspaceStores,
    isPreview: false, env: {
      RECRUITOS_WEBHOOK_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      RECRUITOS_WEBHOOK_ALLOWED_HOSTS: 'hooks.partner.com',
    },
    cryptoImpl: globalThis.crypto, now: () => Date.now(), calls,
    ...overrides,
  };
}

test('public v1 API authenticates a hashed bearer credential and returns bounded tenant records', async () => {
  const context = makeContext();
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/requirements?status=Open&per_page=1', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.version, 'v1');
  assert.equal(body.data.length, 1);
  assert.equal(body.data[0].title, 'SDR');
  assert.equal(body.data[0].secretInternal, undefined);
  assert.equal(body.pagination.total, 1);
  assert.equal(context.calls.auth.environment, 'production');
  assert.equal(context.calls.auth.secretHash.length, 64);
  assert.equal(context.calls.auth.secretHash.includes('a'.repeat(43)), false);
  assert.equal(response.headers.get('x-ratelimit-remaining'), '59');
});

test('public API rejects missing credentials, unsupported methods and insufficient scopes', async () => {
  const missing = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/requirements'), makeContext());
  assert.equal(missing.status, 401);
  const method = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/requirements', { method: 'POST', headers: { Authorization: bearer } }), makeContext());
  assert.equal(method.status, 405);
  const context = makeContext({
    repository: {
      ...makeContext().repository,
      authenticateCredential: async () => ({ tenant_id: tenantId, key_id: keyId, scopes: ['candidates:read'], role_id: 'owner', rate_limit_per_minute: 60, environment: 'production' }),
    },
  });
  const denied = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/requirements', { headers: { Authorization: bearer } }), context);
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).error.code, 'INSUFFICIENT_SCOPE');
});

test('public API enforces tenant role modules and preview credential isolation', async () => {
  const roleContext = makeContext({
    createStoresForTenant: () => ({ readStore: async (key) => key === 'roles' ? [{ id: 'owner', modules: ['Candidates'] }] : key === 'workspace' ? { requirements: [] } : {} }),
  });
  const roleDenied = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/requirements', { headers: { Authorization: bearer } }), roleContext);
  assert.equal(roleDenied.status, 403);
  assert.equal((await roleDenied.json()).error.code, 'ROLE_FORBIDDEN');

  const preview = makeContext({ isPreview: true, runtimeTenantId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' });
  const previewDenied = await handlePublicApiRoute(new Request('https://preview.recruitos.test/api/v1/requirements', { headers: { Authorization: bearer } }), preview);
  assert.equal(previewDenied.status, 403);
  assert.equal((await previewDenied.json()).error.code, 'TENANT_ENVIRONMENT_MISMATCH');
});

test('public API rate limiting fails closed and returns Retry-After', async () => {
  const context = makeContext({
    repository: {
      ...makeContext().repository,
      consumeRateLimit: async () => ({ allowed: false, remaining: 0, retry_after_seconds: 17 }),
    },
  });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/requirements', { headers: { Authorization: bearer } }), context);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('retry-after'), '17');
});

test('candidate PII is excluded unless the separate PII scope is granted', async () => {
  const context = makeContext({
    repository: {
      ...makeContext().repository,
      authenticateCredential: async () => ({ tenant_id: tenantId, key_id: keyId, scopes: ['candidates:read'], role_id: 'owner', rate_limit_per_minute: 60, environment: 'production' }),
    },
  });
  const hidden = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/candidates', { headers: { Authorization: bearer } }), context);
  assert.equal((await hidden.json()).data[0].phone, undefined);
  const piiContext = makeContext({
    repository: {
      ...makeContext().repository,
      authenticateCredential: async () => ({ tenant_id: tenantId, key_id: keyId, scopes: ['candidates:read', 'candidates:pii:read'], role_id: 'owner', rate_limit_per_minute: 60, environment: 'production' }),
    },
  });
  const visible = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/candidates', { headers: { Authorization: bearer } }), piiContext);
  const candidate = (await visible.json()).data[0];
  assert.equal(candidate.name, 'A Candidate');
  assert.equal(candidate.phone, '+911234567890');
});

test('API key management requires an owner session and returns the raw token once', async () => {
  const context = makeContext();
  const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/api-keys', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43), Origin: 'https://app.recruitos.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'ERP integration', roleId: 'owner', scopes: ['requirements:read'] }),
  }), context);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.match(body.token, /^ros_live_[0-9a-f-]{36}_[A-Za-z0-9_-]{43}$/);
  assert.equal(context.calls.createKey.secretHash.length, 64);
  assert.equal(context.calls.createKey.secretHash.includes(body.token.split('_').at(-1)), false);
  assert.equal(body.warning.includes('not be shown again'), true);
});

test('integration mutations reject cross-origin requests', async () => {
  const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/api-keys', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43), Origin: 'https://attacker.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'bad', roleId: 'owner', scopes: ['requirements:read'] }),
  }), makeContext());
  assert.equal(response.status, 403);
});

test('webhook subscription encrypts its signing secret and only returns it once', async () => {
  const context = makeContext();
  const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/webhooks', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43), Origin: 'https://app.recruitos.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'ERP events', url: 'https://hooks.partner.com/recruitos', events: ['requirement.created', 'candidate.updated'] }),
  }), context);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.signingSecret.length, 43);
  assert.equal(context.calls.createWebhook.secretCiphertext.includes(body.signingSecret), false);
  assert.equal(context.calls.createWebhook.secretFingerprint.length, 64);
  assert.equal(body.warning.includes('not be shown again'), true);
});

test('webhook endpoint validation rejects private, localhost and non-HTTPS destinations', async () => {
  for (const url of ['http://hooks.partner.com', 'https://localhost/hook', 'https://127.0.0.1/hook', 'https://169.254.169.254/latest/meta-data', 'https://8.8.8.8/hook', 'https://hooks.partner.com/hook?token=secret']) {
    const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/webhooks', {
      method: 'POST',
      headers: { Cookie: 'recruitos_session=' + 's'.repeat(43), Origin: 'https://app.recruitos.test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'bad', url, events: ['test.ping'] }),
    }), makeContext());
    assert.equal(response.status, 400, url);
  }
});

test('webhook creation fails closed when the platform egress allowlist is missing or invalid', async () => {
  const baseRequest = () => new Request('https://app.recruitos.test/api/integrations/webhooks', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43), Origin: 'https://app.recruitos.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'ERP events', url: 'https://hooks.partner.com/recruitos', events: ['test.ping'] }),
  });
  const missing = makeContext({ env: { RECRUITOS_WEBHOOK_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=' } });
  const missingResponse = await handlePublicApiRoute(baseRequest(), missing);
  assert.equal(missingResponse.status, 503);
  assert.equal((await missingResponse.json()).error.code, 'WEBHOOK_EGRESS_POLICY_NOT_CONFIGURED');
  assert.equal(missing.calls.createWebhook, undefined);

  const invalid = makeContext({ env: {
    RECRUITOS_WEBHOOK_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
    RECRUITOS_WEBHOOK_ALLOWED_HOSTS: '*.example.com',
  } });
  const invalidResponse = await handlePublicApiRoute(baseRequest(), invalid);
  assert.equal(invalidResponse.status, 503);
  assert.equal((await invalidResponse.json()).error.code, 'WEBHOOK_EGRESS_POLICY_NOT_CONFIGURED');
});

test('webhook creation rejects hosts outside the exact platform allowlist', async () => {
  const context = makeContext({ env: {
    RECRUITOS_WEBHOOK_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
    RECRUITOS_WEBHOOK_ALLOWED_HOSTS: 'api.partner.com',
  } });
  const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/webhooks', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43), Origin: 'https://app.recruitos.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'ERP events', url: 'https://hooks.partner.com/recruitos', events: ['test.ping'] }),
  }), context);
  assert.equal(response.status, 400);
  assert.equal(context.calls.createWebhook, undefined);
});

test('webhook test event is queued with a unique idempotency key', async () => {
  const context = makeContext();
  const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/webhooks/' + keyId + '/test', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43), Origin: 'https://app.recruitos.test' },
  }), context);
  assert.equal(response.status, 202);
  assert.equal(context.calls.enqueue.eventType, 'test.ping');
  assert.equal(context.calls.enqueue.idempotencyKey.startsWith('test:'), true);
  assert.equal(WEBHOOK_EVENT_REGISTRY.some((item) => item.type === 'candidate.consent_withdrawn'), true);
});


test('webhook test enqueue is blocked after a destination is removed from the platform allowlist', async () => {
  const context = makeContext({ env: {
    RECRUITOS_WEBHOOK_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
    RECRUITOS_WEBHOOK_ALLOWED_HOSTS: 'api.partner.com',
  } });
  const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/webhooks/' + keyId + '/test', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43), Origin: 'https://app.recruitos.test' },
  }), context);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, 'WEBHOOK_DESTINATION_NOT_ALLOWED');
  assert.equal(context.calls.enqueue, undefined);
});

test('public v1 rejects tenant selectors in headers and query parameters, including detail routes', async () => {
  for (const request of [
    new Request('https://api.recruitos.test/api/v1?tenant_id=' + tenantId, { headers: { Authorization: bearer } }),
    new Request('https://api.recruitos.test/api/v1/requirements/req-1?agencyId=' + tenantId, { headers: { Authorization: bearer } }),
    new Request('https://api.recruitos.test/api/v1/requirements', { headers: { Authorization: bearer, 'X-RecruitOS-Tenant-ID': tenantId } }),
  ]) {
    const response = await handlePublicApiRoute(request, makeContext());
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, 'PUBLIC_API_TENANT_SELECTOR_NOT_ALLOWED');
  }
});

test('production public API rejects a credential whose tenant is the isolated Preview tenant', async () => {
  const previewTenantId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const context = makeContext({
    env: { RECRUITOS_WEBHOOK_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', RECRUITOS_PREVIEW_TENANT_ID: previewTenantId },
    repository: {
      ...makeContext().repository,
      authenticateCredential: async () => ({ tenant_id: previewTenantId, key_id: keyId, scopes: ['requirements:read'], role_id: 'owner', rate_limit_per_minute: 60, environment: 'production' }),
    },
  });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/requirements', { headers: { Authorization: bearer } }), context);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error.code, 'TENANT_ENVIRONMENT_MISMATCH');
});

test('webhook subscriptions inherit the trusted Worker environment, not request input', async () => {
  const context = makeContext({ isPreview: true });
  const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/webhooks', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43), Origin: 'https://app.recruitos.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Preview receiver', url: 'https://hooks.partner.com/recruitos', events: ['test.ping'], environment: 'production' }),
  }), context);
  assert.equal(response.status, 201);
  assert.equal(context.calls.createWebhook.environment, 'preview');
});


test('integration role catalog is owner-only and returns only active role ids, names and modules', async () => {
  const context = makeContext({
    stores: {
      readStore: async (key) => key === 'users'
        ? [{ id: ownerId, active: true, isOwner: true }]
        : [
          { id: 'owner', name: 'Workspace Owner', active: true, modules: ['Requirements', 'Candidates'], internalSecret: 'never-return' },
          { id: 'disabled', name: 'Disabled Role', active: false, modules: ['Invoices'] },
          { id: 'bad', name: 'Bad Role', active: true, modules: 'not-an-array' },
        ],
    },
  });
  const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/roles', {
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43) },
  }), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.roles, [{ id: 'owner', name: 'Workspace Owner', modules: ['Requirements', 'Candidates'] }]);
  assert.equal(JSON.stringify(body).includes('never-return'), false);
});

test('integration role catalog rejects non-owner sessions and non-GET methods', async () => {
  const denied = makeContext({
    stores: { readStore: async (key) => key === 'users'
      ? [{ id: ownerId, active: true, isOwner: false }]
      : [{ id: 'owner', active: true, modules: ['Requirements'] }] },
  });
  const forbidden = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/roles', {
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43) },
  }), denied);
  assert.equal(forbidden.status, 403);

  const method = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/roles', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43) },
  }), makeContext());
  assert.equal(method.status, 405);
  assert.equal(method.headers.get('allow'), 'GET');
});
