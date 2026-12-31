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
    assertIntegrationOwner: async (input) => { calls.assertOwner = input; return true; },
    rotateApiKey: async () => ({ revoked: true, key: { id: keyId } }),
    revokeApiKey: async () => ({ revoked: true }),
    createWebhookSubscription: async (input) => { calls.createWebhook = input; return { id: input.subscriptionId, name: input.name }; },
    listWebhookSubscriptions: async () => [],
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
  };
  return {
    repository, sessions, stores: ownerStores, tenantId, runtimeTenantId: tenantId,
    createStoresForTenant: () => workspaceStores,
    isPreview: false, env: { RECRUITOS_WEBHOOK_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', RECRUITOS_WEBHOOK_ALLOWED_HOSTS: 'hooks.acmeintegration.com' },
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

test('API key management requires an owner session and does not depend on webhook egress policy', async () => {
  const context = makeContext({ env: {} });
  const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/api-keys', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43), Origin: 'https://app.recruitos.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'ERP integration', roleId: 'owner', scopes: ['requirements:read'] }),
  }), context);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.match(body.token, /^ros_live_[0-9a-f-]{36}_[A-Za-z0-9_-]{43}$/);
  assert.equal(context.calls.createKey.secretHash.length, 64);
  const tokenPrefix = `ros_live_${body.key.id}_`;
  assert.ok(body.token.startsWith(tokenPrefix));
  const tokenSecret = body.token.slice(tokenPrefix.length);
  assert.equal(tokenSecret.length, 43);
  assert.equal(context.calls.createKey.secretHash.includes(tokenSecret), false);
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
    body: JSON.stringify({ name: 'ERP events', url: 'https://hooks.acmeintegration.com/recruitos', events: ['requirement.created', 'candidate.updated'] }),
  }), context);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.signingSecret.length, 43);
  assert.equal(context.calls.createWebhook.secretCiphertext.includes(body.signingSecret), false);
  assert.equal(context.calls.createWebhook.secretFingerprint.length, 64);
  assert.equal(body.warning.includes('not be shown again'), true);
});

test('webhook endpoint validation rejects private, localhost and non-HTTPS destinations', async () => {
  for (const url of ['http://hooks.acmeintegration.com', 'https://localhost/hook', 'https://127.0.0.1/hook', 'https://169.254.169.254/latest/meta-data', 'https://8.8.8.8/hook', 'https://hooks.acmeintegration.com/hook?token=secret']) {
    const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/webhooks', {
      method: 'POST',
      headers: { Cookie: 'recruitos_session=' + 's'.repeat(43), Origin: 'https://app.recruitos.test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'bad', url, events: ['test.ping'] }),
    }), makeContext());
    assert.equal(response.status, 400, url);
  }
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
  assert.equal(context.calls.enqueue.payload.requestedBy, undefined);
  assert.equal(WEBHOOK_EVENT_REGISTRY.some((item) => item.type === 'candidate.consent_withdrawn'), true);
});


test('public v1 rejects tenant selectors in headers and query parameters, including detail routes', async () => {
  for (const request of [
    new Request('https://api.recruitos.test/api/v1?tenant_id=' + tenantId, { headers: { Authorization: bearer } }),
    new Request('https://api.recruitos.test/api/v1/requirements/req-1?agencyId=' + tenantId, { headers: { Authorization: bearer } }),
    new Request('https://api.recruitos.test/api/v1/requirements', { headers: { Authorization: bearer, 'X-RecruitOS-Tenant-ID': tenantId } }),
    new Request('https://api.recruitos.test/api/v1/requirements', { headers: { Authorization: bearer, 'X-Tenant-ID': tenantId } }),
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
    body: JSON.stringify({ name: 'Preview receiver', url: 'https://hooks.acmeintegration.com/recruitos', events: ['test.ping'], environment: 'production' }),
  }), context);
  assert.equal(response.status, 201);
  assert.equal(context.calls.createWebhook.environment, 'preview');
});


test('webhook destinations must match the exact environment allowlist', async () => {
  const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/webhooks', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43), Origin: 'https://app.recruitos.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Unapproved', url: 'https://other-acmeintegration.com/recruitos', events: ['test.ping'] }),
  }), makeContext());
  assert.equal(response.status, 400);
});

test('webhook creation fails closed when the platform egress allowlist is malformed', async () => {
  const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/webhooks', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43), Origin: 'https://app.recruitos.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Bad policy', url: 'https://hooks.acmeintegration.com/recruitos', events: ['test.ping'] }),
  }), makeContext({ env: {
    RECRUITOS_WEBHOOK_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
    RECRUITOS_WEBHOOK_ALLOWED_HOSTS: 'localhost',
  } }));
  assert.equal(response.status, 503);
});


test('owner-only integration role list returns a minimal role projection', async () => {
  const context = makeContext({ stores: { readStore: async (key) => key === 'users'
    ? [{ id: ownerId, active: true, isOwner: true }]
    : [{ id: 'owner', name: 'Owner', active: true, modules: ['Requirements'], canEdit: true, canManageTeam: true, secretInternal: 'never-return' }] } });
  const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/roles', {
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43) },
  }), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.roles[0].id, 'owner');
  assert.ok(Array.isArray(body.roles[0].modules));
  assert.equal(body.roles[0].secretInternal, undefined);
  assert.deepEqual(context.calls.assertOwner, { tenantId, actorId: ownerId });
});

test('owner-only integration role list rejects an owner session without active workspace owner membership', async () => {
  const base = makeContext();
  const context = makeContext({ repository: {
    ...base.repository,
    assertIntegrationOwner: async () => false,
  } });
  const response = await handlePublicApiRoute(new Request('https://app.recruitos.test/api/integrations/roles', {
    headers: { Cookie: 'recruitos_session=' + 's'.repeat(43) },
  }), context);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, 'An active workspace owner membership is required.');
});


test('rejects invalid list query parameters before any tenant store read', async () => {
  for (const query of ['?unknown=1', '?page=1&page=2', '?per_page=0']) {
    let storeFactoryCalls = 0;
    let storeReads = 0;
    const context = makeContext({
      createStoresForTenant: () => {
        storeFactoryCalls += 1;
        return {
          readStore: async () => {
            storeReads += 1;
            return [];
          },
        };
      },
    });
    const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/requirements' + query, {
      headers: { Authorization: bearer },
    }), context);
    assert.equal(response.status, 400, query);
    assert.equal((await response.json()).error.code, 'INVALID_QUERY', query);
    assert.equal(storeFactoryCalls, 0, 'invalid list queries must be rejected before tenant store creation');
    assert.equal(storeReads, 0, 'invalid list queries must be rejected before tenant reads');
  }
});

test('requires the explicit candidate PII scope for candidate and submission text search before tenant reads', async () => {
  for (const resource of ['candidates', 'submissions']) {
    let storeFactoryCalls = 0;
    let storeReads = 0;
    const context = makeContext({
      createStoresForTenant: () => {
        storeFactoryCalls += 1;
        return {
          readStore: async () => {
            storeReads += 1;
            return resource === 'roles'
              ? [{ id: 'owner', active: true, modules: ['Candidates'] }]
              : {};
          },
        };
      },
    });
    context.repository.authenticateCredential = async () => ({
      tenant_id: tenantId,
      key_id: keyId,
      scopes: ['candidates:read'],
      role_id: 'owner',
      rate_limit_per_minute: 60,
      environment: 'production',
    });
    const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/' + resource + '?q=person%40example.test', {
      headers: { Authorization: bearer },
    }), context);
    assert.equal(response.status, 403, resource);
    assert.equal((await response.json()).error.code, 'INSUFFICIENT_SCOPE', resource);
    assert.equal(storeFactoryCalls, 0, 'PII-backed search must be rejected before tenant store creation');
    assert.equal(storeReads, 0, 'PII-backed search must be rejected before tenant reads');
  }
});


test('validates the maximum public list offset before tenant store creation', async () => {
  const boundary = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/requirements?page=500001&per_page=1', {
    headers: { Authorization: bearer },
  }), makeContext());
  assert.equal(boundary.status, 200);
  assert.equal((await boundary.json()).pagination.page, 500001);

  let storeFactoryCalls = 0;
  const beyond = makeContext({
    createStoresForTenant: () => {
      storeFactoryCalls += 1;
      return { readStore: async () => [] };
    },
  });
  const rejected = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/requirements?page=500002&per_page=1', {
    headers: { Authorization: bearer },
  }), beyond);
  assert.equal(rejected.status, 400);
  assert.equal((await rejected.json()).error.code, 'INVALID_QUERY');
  assert.equal(storeFactoryCalls, 0);
});
