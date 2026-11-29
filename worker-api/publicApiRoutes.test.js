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
  assert.deepEqual(context.calls.enqueue.payload, { message: 'RecruitOS webhook test delivery.' });
  assert.equal(JSON.stringify(context.calls.enqueue.payload).includes(ownerId), false);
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

test('public v1 invoice detail uses a bounded tenant RPC and excludes client/candidate data', async () => {
  const context = makeRegistryContext({ scope:'invoices:read', module:'Invoices', method:'listFinanceRegistry',
    detail:{ projectionReady:true, record:{ id:'invoice-1', invoice:'INV-001', clientId:'client-1', agreementId:'agreement-1',
      issued:'2026-11-01', dueDate:'2026-12-01', currency:'INR', subtotal:1000, tax:180, tds:0, total:1180,
      balance:1180, creditBalance:0, status:'Sent', lineItemCount:2, adjustmentCount:0 } } });
  const response=await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/invoices/invoice-1',{headers:{Authorization:bearer}}),context);
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.data.invoiceNumber,'INV-001'); assert.equal(body.data.total,1180);
  assert.equal(body.data.lineItemCount,2); assert.equal(body.data.adjustmentCount,0); assert.equal(body.data.creditBalance,0);
  assert.equal(body.data.clientName,undefined); assert.equal(body.data.candidateIds,undefined);
  assert.deepEqual(context.financeRegistryDetail,{view:'invoices',id:'invoice-1'}); assert.equal(context.workspaceReads,0);
});

test('public v1 collection detail exposes payment/follow-up IDs but not owner names or notes', async () => {
  const context=makeRegistryContext({scope:'collections:read',module:'Collections',method:'listFinanceRegistry',
    detail:{projectionReady:true,record:{id:'receipt-1',invoiceId:'invoice-1',clientId:'client-1',paymentReference:'UTR-001',
      received:500,currency:'INR',paymentMethod:'Bank transfer',status:'Partial',receivedAt:'2026-11-27T10:00:00.000Z',
      followUpOwnerId:'finance-1',followUpDate:'2026-11-28',createdAt:'2026-11-27T10:00:00.000Z'}}});
  const response=await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/collections/receipt-1',{headers:{Authorization:bearer}}),context);
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.data.reference,'UTR-001'); assert.equal(body.data.amount,500);
  assert.equal(body.data.collectionOwnerId,'finance-1'); assert.equal(body.data.nextFollowUpAt,'2026-11-28');
  assert.equal(body.data.followUpOwner,undefined); assert.equal(body.data.followUpNote,undefined);
  assert.equal(context.workspaceReads,0);
});

test('finance detail errors and incomplete or mismatched projections fail closed without snapshot fallback', async () => {
  const cases=[{detail:new Error('database unavailable'),expected:503},
    {detail:{projectionReady:false,record:null},expected:503},
    {detail:{projectionReady:true,record:{id:'another-invoice'}},expected:503},
    {detail:{projectionReady:true,record:null},expected:404}];
  for(const item of cases){
    const context=makeRegistryContext({scope:'invoices:read',module:'Invoices',method:'listFinanceRegistry',detail:item.detail});
    const response=await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/invoices/invoice-1',{headers:{Authorization:bearer}}),context);
    assert.equal(response.status,item.expected); assert.equal(context.workspaceReads,0);
  }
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


function makeRegistryContext({ scope, module, method, page, detail = { projectionReady: false, record: null }, workspace = { workspaceData: {} }, scopes = null, modules = null }) {
  const context = makeContext();
  context.repository.authenticateCredential = async () => ({
    tenant_id: tenantId,
    key_id: keyId,
    scopes: scopes || [scope],
    role_id: 'owner',
    rate_limit_per_minute: 60,
    environment: 'production',
  });
  context.registryQuery = null;
  context.registryDetail = null;
  context.clientRegistryDetail = null;
  context.placementRegistryDetail = null;
  context.requirementRegistryDetail = null;
  context.financeRegistryDetail = null;
  context.workspaceReads = 0;
  context.createStoresForTenant = () => ({
    readStore: async (key) => {
      if (key === 'roles') return [{ id: 'owner', active: true, modules: modules || [module] }];
      if (key === 'settings') return {};
      if (key === 'workspace') {
        context.workspaceReads += 1;
        return workspace;
      }
      return null;
    },
    [method]: async (query) => {
      context.registryQuery = query;
      if (page instanceof Error) throw page;
      return page;
    },
    getRequirementRegistryRecord: async (id) => {
      context.requirementRegistryDetail = id;
      if (detail instanceof Error) throw detail;
      return detail;
    },
    getPartnerRegistryRecord: async (view, id) => {
      context.registryDetail = { view, id };
      if (detail instanceof Error) throw detail;
      return detail;
    },
    getClientRegistryRecord: async (id) => {
      context.clientRegistryDetail = id;
      if (detail instanceof Error) throw detail;
      return detail;
    },
    getPlacementRegistryRecord: async (id, options) => {
      context.placementRegistryDetail = { id, options };
      if (detail instanceof Error) throw detail;
      return detail;
    },
    getFinanceRegistryRecord: async (view, id) => {
      context.financeRegistryDetail = { view, id };
      if (detail instanceof Error) throw detail;
      return detail;
    },
  });
  return context;
}

test('public v1 placement list uses the tenant registry and keeps candidate names out of the projection', async () => {
  const context = makeRegistryContext({
    scope: 'placements:read',
    module: 'Placements',
    method: 'listPlacementRegistry',
    page: {
      rows: [{
        id: 'placement-1', recordCode: 'PLC-1', candidateId: 'candidate-1',
        clientId: 'client-1', requirementId: 'requirement-1', recruiterId: 'recruiter-1',
        vendorId: 'vendor-1', status: 'Joined', offerDate: '2026-01-01',
        joiningDate: '2026-02-01', currency: 'INR', guaranteeDays: 90,
        guaranteeUntil: '2026-05-02', replacementCaseStatus: 'Not applicable',
        candidate: 'Private Candidate Name',
      }],
      total: 1, page: 1, pageSize: 25, projectionReady: true, source: 'relational',
    },
  });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/placements?status=Joined&case_status=Not%20applicable&client_id=client-1&candidate_id=candidate-1&date_from=2026-01-01&date_to=2026-12-31', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data[0].placementCode, 'PLC-1');
  assert.equal(body.data[0].candidateId, 'candidate-1');
  assert.equal(body.data[0].guaranteeEndDate, '2026-05-02');
  assert.equal(body.data[0].candidate, undefined);
  assert.equal(context.registryQuery.caseStatus, 'Not applicable');
  assert.equal(context.registryQuery.candidateId, 'candidate-1');
  assert.equal(context.registryQuery.clientId, 'client-1');
  assert.equal(context.workspaceReads, 0);
});

test('public v1 agreement list uses the tenant registry and maps commercial fields', async () => {
  const context = makeRegistryContext({
    scope: 'agreements:read',
    module: 'Agreements',
    method: 'listAgreementRegistry',
    page: {
      rows: [{
        id: 'agreement-1', recordCode: 'AGR-1', clientId: 'client-1', client: 'Client One',
        agreement: 'Master Services Agreement', type: 'MSA', status: 'Active',
        feeModel: 'percentage', feeRate: 8.33, fixedFee: 0, paymentTerms: '60 days',
        replacementDays: 90, startDate: '2026-01-01', endDate: '2027-01-01',
        currency: 'INR', currentVersion: 2, versionCount: 2, eventCount: 3,
      }],
      total: 1, page: 1, pageSize: 25, projectionReady: true, source: 'relational',
    },
  });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/agreements?status=Active&type=MSA&client_id=client-1&effective_from=2026-01-01&expiry_to=2027-12-31', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data[0].agreementCode, 'AGR-1');
  assert.equal(body.data[0].name, 'Master Services Agreement');
  assert.equal(body.data[0].feePercent, 8.33);
  assert.equal(context.registryQuery.type, 'MSA');
  assert.equal(context.registryQuery.clientId, 'client-1');
  assert.equal(context.registryQuery.effectiveFrom, '2026-01-01');
  assert.equal(context.registryQuery.expiryTo, '2027-12-31');
  assert.equal(context.workspaceReads, 0);
});

test('public v1 invoice and collection lists use bounded finance registry views', async () => {
  const invoiceContext = makeRegistryContext({
    scope: 'invoices:read',
    module: 'Invoices',
    method: 'listFinanceRegistry',
    page: {
      rows: [{
        id: 'invoice-1', invoice: 'INV-001', clientId: 'client-1', agreementId: 'agreement-1',
        issued: '2026-01-01', dueDate: '2026-02-01', currency: 'INR',
        subtotal: 1000, tax: 180, tds: 0, total: 1180, balance: 1180, creditBalance: 0, status: 'Sent',
      }],
      total: 1, page: 1, pageSize: 25, projectionReady: true, source: 'normalized_finance',
    },
  });
  const invoiceResponse = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/invoices?status=Sent&client_id=client-1&agreement_id=agreement-1&date_from=2026-01-01', {
    headers: { Authorization: bearer },
  }), invoiceContext);
  assert.equal(invoiceResponse.status, 200);
  const invoice = (await invoiceResponse.json()).data[0];
  assert.equal(invoice.invoiceNumber, 'INV-001');
  assert.equal(invoice.issueDate, '2026-01-01');
  assert.equal(invoice.total, 1180);
  assert.equal(invoice.creditBalance, 0);
  assert.equal(invoiceContext.registryQuery.view, 'invoices');
  assert.equal(invoiceContext.registryQuery.agreementId, 'agreement-1');
  assert.equal(invoiceContext.workspaceReads, 0);

  const collectionContext = makeRegistryContext({
    scope: 'collections:read',
    module: 'Collections',
    method: 'listFinanceRegistry',
    page: {
      rows: [{
        id: 'collection-1', invoiceId: 'invoice-1', clientId: 'client-1',
        paymentReference: 'UTR-001', received: 500, currency: 'INR',
        paymentMethod: 'Bank transfer', status: 'Collected', receivedAt: '2026-02-01',
        followUpOwnerId: 'user-1', followUpDate: '2026-02-03',
      }],
      total: 1, page: 1, pageSize: 25, projectionReady: true, source: 'normalized_finance',
    },
  });
  const collectionResponse = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/collections?status=Collected&invoice_id=invoice-1&owner_id=user-1&follow_up_from=2026-02-01', {
    headers: { Authorization: bearer },
  }), collectionContext);
  assert.equal(collectionResponse.status, 200);
  const collection = (await collectionResponse.json()).data[0];
  assert.equal(collection.reference, 'UTR-001');
  assert.equal(collection.amount, 500);
  assert.equal(collection.method, 'Bank transfer');
  assert.equal(collection.collectionOwnerId, 'user-1');
  assert.equal(collection.nextFollowUpAt, '2026-02-03');
  assert.equal(collectionContext.registryQuery.view, 'collections');
  assert.equal(collectionContext.registryQuery.ownerId, 'user-1');
  assert.equal(collectionContext.workspaceReads, 0);
});

test('finance list reads fail closed on a stale projection without workspace fallback', async () => {
  for (const [resource, scope, module] of [
    ['invoices', 'invoices:read', 'Invoices'],
    ['collections', 'collections:read', 'Collections'],
  ]) {
    const context = makeRegistryContext({
      scope, module, method: 'listFinanceRegistry',
      page: { rows: [], total: 0, page: 1, pageSize: 25, projectionReady: false, source: 'workspace_compatibility' },
    });
    const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/' + resource, {
      headers: { Authorization: bearer },
    }), context);
    assert.equal(response.status, 503);
    assert.equal(context.workspaceReads, 0);
  }
});

test('placement and invoice free-text search requires candidate PII scope before any registry read', async () => {
  for (const [resource, scope, module, method] of [
    ['placements', 'placements:read', 'Placements', 'listPlacementRegistry'],
    ['invoices', 'invoices:read', 'Invoices', 'listFinanceRegistry'],
  ]) {
    const context = makeRegistryContext({
      scope, module, method,
      page: { rows: [], total: 0, page: 1, pageSize: 25, projectionReady: true },
    });
    const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/' + resource + '?q=private-candidate', {
      headers: { Authorization: bearer },
    }), context);
    assert.equal(response.status, 403, resource);
    assert.equal((await response.json()).error.code, 'PII_SEARCH_SCOPE_REQUIRED', resource);
    assert.equal(context.registryQuery, null, resource);
  }
});

test('agreement list falls back only on an explicit empty incomplete-projection marker', async () => {
  const context = makeRegistryContext({
    scope: 'agreements:read',
    module: 'Agreements',
    method: 'listAgreementRegistry',
    page: { rows: [], total: 0, page: 1, pageSize: 25, projectionReady: false },
    workspace: {
      workspaceData: {
        Agreements: [{
          id: 'agreement-legacy', recordCode: 'AGR-LEGACY', clientId: 'client-1',
          name: 'Legacy MSA', type: 'MSA', status: 'Active', currency: 'INR',
          startDate: '2026-01-01', endDate: '2027-01-01', currentVersion: 1,
        }],
      },
    },
  });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/agreements', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data[0].name, 'Legacy MSA');
  assert.equal(context.workspaceReads, 1);
});

test('agreement registry RPC failure returns 503 without reading a compatibility snapshot', async () => {
  const context = makeRegistryContext({
    scope: 'agreements:read',
    module: 'Agreements',
    method: 'listAgreementRegistry',
    page: new Error('database unavailable'),
  });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/agreements', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, 'REGISTRY_UNAVAILABLE');
  assert.equal(context.workspaceReads, 0);
});


test('public v1 submission list uses the normalized tenant registry and exposes only safe pipeline history', async () => {
  const context = makeRegistryContext({
    scope: 'submissions:read',
    module: 'Candidates',
    method: 'listSubmissionRegistry',
    page: {
      rows: [{
        id: 'submission-1', submissionId: 'submission-1', candidateId: 'candidate-1',
        requirementId: 'requirement-1', clientId: 'client-1', recruiterId: 'recruiter-1',
        vendorId: 'vendor-1', stage: 'Screening', status: 'Screening',
        pipelineHistory: [{
          eventId: '00000000-0000-4000-8000-000000000001', fromStage: 'Submitted', toStage: 'Screening',
          action: 'stage_changed', occurredAt: '2026-11-27T10:00:00.000Z', notes: 'private note',
        }],
      }],
      total: 1, page: 1, pageSize: 25, projectionReady: true, source: 'relational',
    },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/submissions?status=Screening&client_id=client-1&requirement_id=requirement-1&candidate_id=candidate-1&recruiter_id=recruiter-1&vendor_id=vendor-1',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data[0].submissionId, 'submission-1');
  assert.equal(body.data[0].status, 'Screening');
  assert.equal(body.data[0].candidateName, undefined);
  assert.equal(body.data[0].pipelineHistory.length, 1);
  assert.equal(body.data[0].pipelineHistory[0].toStage, 'Screening');
  assert.equal(body.data[0].pipelineHistory[0].notes, undefined);
  assert.equal(context.registryQuery.candidateId, 'candidate-1');
  assert.equal(context.registryQuery.vendorId, 'vendor-1');
  assert.equal(context.workspaceReads, 0);
});

test('submission list uses the complete compatibility register only for the explicit empty projection marker', async () => {
  const context = makeRegistryContext({
    scope: 'submissions:read',
    module: 'Candidates',
    method: 'listSubmissionRegistry',
    page: { rows: [], total: 0, page: 1, pageSize: 25, projectionReady: false, source: 'workspace_compatibility' },
    workspace: {
      candidates: [{
        id: 'candidate-1',
        name: 'Private Candidate',
        submissions: [{
          id: 'submission-1', requirementId: 'requirement-1', clientId: 'client-1',
          stage: 'Submitted', updatedAt: '2026-11-27T10:00:00.000Z',
          stageHistory: [{ id: '00000000-0000-4000-8000-000000000001', stage: 'Submitted', action: 'submitted', at: '2026-11-27T10:00:00.000Z', notes: 'private note' }],
        }],
      }],
    },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/submissions?candidate_id=candidate-1',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data[0].candidateId, 'candidate-1');
  assert.equal(body.data[0].candidateName, undefined);
  assert.equal(body.data[0].pipelineHistory[0].notes, undefined);
  assert.equal(context.workspaceReads, 1);
});

test('submission list rejects unknown and repeated query parameters before registry access', async () => {
  const context = makeRegistryContext({
    scope: 'submissions:read', module: 'Candidates', method: 'listSubmissionRegistry',
    page: { rows: [], total: 0, page: 1, pageSize: 25, projectionReady: true },
  });
  for (const query of ['q=private', 'status=Screening&status=Joined', 'unknown=value']) {
    const response = await handlePublicApiRoute(new Request(
      'https://api.recruitos.test/api/v1/submissions?' + query,
      { headers: { Authorization: bearer } },
    ), context);
    assert.equal(response.status, 400, query);
  }
  assert.equal(context.registryQuery, null);
});


test('public v1 recruiter list uses the bounded partner registry and omits personal names', async () => {
  const context = makeRegistryContext({
    scope: 'recruiters:read', module: 'Recruiters', method: 'listPartnerRegistry',
    page: {
      rows: [{
        id: 'recruiter-1', recruiterCode: 'REC-001', status: 'Active',
        specialties: ['SaaS'], target: 8, name: 'Private Recruiter', email: 'private@example.test',
      }],
      total: 1, page: 1, pageSize: 25, projectionReady: true,
    },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/recruiters?q=REC-001&status=Active',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data[0].recruiterCode, 'REC-001');
  assert.deepEqual(body.data[0].specialties, ['SaaS']);
  assert.equal(body.data[0].name, undefined);
  assert.equal(body.data[0].email, undefined);
  assert.equal(context.registryQuery.view, 'recruiters');
  assert.equal(context.registryQuery.query, 'rec-001');
  assert.equal(context.workspaceReads, 0);
});

test('public v1 vendor list uses the bounded partner registry and omits contact and tax data', async () => {
  const context = makeRegistryContext({
    scope: 'vendors:read', module: 'Vendors', method: 'listPartnerRegistry',
    page: {
      rows: [{
        id: 'vendor-1', vendorCode: 'VEN-001', companyName: 'Northstar Talent',
        status: 'Active', specialty: 'IT', commissionPercent: 50,
        name: 'Private Contact', email: 'contact@example.test', gstin: 'PRIVATE',
      }],
      total: 1, page: 1, pageSize: 25, projectionReady: true,
    },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/vendors?q=Northstar&status=Active',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data[0].vendorCode, 'VEN-001');
  assert.equal(body.data[0].companyName, 'Northstar Talent');
  assert.equal(body.data[0].commissionPercent, 50);
  assert.equal(body.data[0].name, undefined);
  assert.equal(body.data[0].email, undefined);
  assert.equal(body.data[0].gstin, undefined);
  assert.equal(context.registryQuery.view, 'vendors');
  assert.equal(context.workspaceReads, 0);
});

test('partner registry failures fail closed without loading the compatibility workspace', async () => {
  for (const [resource, scope, module] of [
    ['recruiters', 'recruiters:read', 'Recruiters'],
    ['vendors', 'vendors:read', 'Vendors'],
  ]) {
    const context = makeRegistryContext({
      scope, module, method: 'listPartnerRegistry', page: new Error('database unavailable'),
    });
    const response = await handlePublicApiRoute(new Request(
      'https://api.recruitos.test/api/v1/' + resource,
      { headers: { Authorization: bearer } },
    ), context);
    assert.equal(response.status, 503, resource);
    assert.equal((await response.json()).error.code, 'REGISTRY_UNAVAILABLE', resource);
    assert.equal(context.workspaceReads, 0, resource);
  }
});

test('partner compatibility fallback remains field-minimized and duplicate filters are rejected', async () => {
  const context = makeRegistryContext({
    scope: 'vendors:read', module: 'Vendors', method: 'listPartnerRegistry',
    page: { rows: [], total: 0, page: 1, pageSize: 25, projectionReady: false },
    workspace: {
      workspaceData: {
        Vendors: [{
          id: 'vendor-1', vendorCode: 'VEN-001', companyName: 'Northstar Talent',
          name: 'Private Contact', email: 'private@example.test', status: 'Active',
        }],
      },
    },
  });
  const fallback = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/vendors?q=Northstar',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(fallback.status, 200);
  const row = (await fallback.json()).data[0];
  assert.equal(row.companyName, 'Northstar Talent');
  assert.equal(row.name, undefined);
  assert.equal(row.email, undefined);
  assert.equal(context.workspaceReads, 1);

  context.registryQuery = null;
  const repeated = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/vendors?status=Active&status=Pending',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(repeated.status, 400);
  assert.equal(context.registryQuery, null);
});

test('public v1 client detail uses the bounded tenant RPC and never loads the workspace snapshot', async () => {
  const context = makeRegistryContext({
    scope: 'clients:read', module: 'Leads & CRM', method: 'listClientRegistry',
    detail: {
      projectionReady: true,
      record: {
        id: 'client-1', clientCode: 'CLI-001', companyName: 'Acme India', name: 'Acme India',
        industry: 'Technology', companySize: '51-200', status: 'Active',
        pipelineStage: 'Qualified', ownerId: 'owner-1', source: 'Referral',
        createdAt: null, updatedAt: null,
      },
    },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/clients/client-1',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.companyName, 'Acme India');
  assert.equal(body.data.email, undefined);
  assert.equal(body.data.gstin, undefined);
  assert.equal(context.clientRegistryDetail, 'client-1');
  assert.equal(context.workspaceReads, 0);
});

test('client detail uses compatibility snapshot only for the explicit incomplete marker', async () => {
  const context = makeRegistryContext({
    scope: 'clients:read', module: 'Leads & CRM', method: 'listClientRegistry',
    detail: { projectionReady: false, record: null },
    workspace: { clients: [{
      id: 'client-1', recordCode: 'CLI-001', company: 'Acme India', status: 'Active',
      leadStage: 'Qualified', email: 'private@example.test', phone: '+911234567890',
      gstin: 'PRIVATE-GSTIN', billingAddress: 'Private address', notes: 'Private notes',
    }] },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/clients/client-1',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.companyName, 'Acme India');
  assert.equal(body.data.email, undefined);
  assert.equal(body.data.phone, undefined);
  assert.equal(body.data.gstin, undefined);
  assert.equal(body.data.billingAddress, undefined);
  assert.equal(body.data.notes, undefined);
  assert.equal(context.workspaceReads, 1);
});

test('client detail RPC errors and missing records fail closed without snapshot fallback', async () => {
  const failed = makeRegistryContext({
    scope: 'clients:read', module: 'Leads & CRM', method: 'listClientRegistry',
    detail: new Error('database unavailable'),
  });
  const failedResponse = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/clients/client-1',
    { headers: { Authorization: bearer } },
  ), failed);
  assert.equal(failedResponse.status, 503);
  assert.equal((await failedResponse.json()).error.code, 'REGISTRY_UNAVAILABLE');
  assert.equal(failed.workspaceReads, 0);

  const missing = makeRegistryContext({
    scope: 'clients:read', module: 'Leads & CRM', method: 'listClientRegistry',
    detail: { projectionReady: true, record: null },
  });
  const missingResponse = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/clients/missing',
    { headers: { Authorization: bearer } },
  ), missing);
  assert.equal(missingResponse.status, 404);
  assert.equal(missing.workspaceReads, 0);
});

test('public v1 recruiter detail uses the bounded partner RPC and never loads the workspace snapshot', async () => {
  const context = makeRegistryContext({
    scope: 'recruiters:read', module: 'Recruiters', method: 'listPartnerRegistry',
    detail: {
      projectionReady: true,
      record: { id: 'recruiter-1', recruiterCode: 'REC-001', status: 'Active', specialties: ['SaaS'], target: 8, createdAt: null, updatedAt: null },
    },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/recruiters/recruiter-1',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.recruiterCode, 'REC-001');
  assert.equal(body.data.name, undefined);
  assert.deepEqual(context.registryDetail, { view: 'recruiters', id: 'recruiter-1' });
  assert.equal(context.workspaceReads, 0);
});

test('public v1 vendor detail uses the bounded partner RPC and omits contact and tax data', async () => {
  const context = makeRegistryContext({
    scope: 'vendors:read', module: 'Vendors', method: 'listPartnerRegistry',
    detail: {
      projectionReady: true,
      record: { id: 'vendor-1', vendorCode: 'VEN-001', companyName: 'Northstar Talent', status: 'Active', specialty: 'IT', commissionPercent: 50, createdAt: null, updatedAt: null },
    },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/vendors/vendor-1',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.companyName, 'Northstar Talent');
  assert.equal(body.data.email, undefined);
  assert.equal(body.data.gstin, undefined);
  assert.equal(context.workspaceReads, 0);
});

test('partner detail uses compatibility snapshot only for the explicit incomplete marker', async () => {
  const context = makeRegistryContext({
    scope: 'vendors:read', module: 'Vendors', method: 'listPartnerRegistry',
    detail: { projectionReady: false, record: null },
    workspace: { workspaceData: { Vendors: [{ id: 'vendor-1', vendorCode: 'VEN-001', companyName: 'Northstar Talent', status: 'Active', email: 'private@example.test' }] } },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/vendors/vendor-1',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 200);
  const row = (await response.json()).data;
  assert.equal(row.companyName, 'Northstar Talent');
  assert.equal(row.email, undefined);
  assert.equal(context.workspaceReads, 1);
});

test('partner detail RPC errors and missing records fail closed without snapshot fallback', async () => {
  const failed = makeRegistryContext({
    scope: 'recruiters:read', module: 'Recruiters', method: 'listPartnerRegistry',
    detail: new Error('database unavailable'),
  });
  const failedResponse = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/recruiters/recruiter-1',
    { headers: { Authorization: bearer } },
  ), failed);
  assert.equal(failedResponse.status, 503);
  assert.equal((await failedResponse.json()).error.code, 'REGISTRY_UNAVAILABLE');
  assert.equal(failed.workspaceReads, 0);

  const missing = makeRegistryContext({
    scope: 'vendors:read', module: 'Vendors', method: 'listPartnerRegistry',
    detail: { projectionReady: true, record: null },
  });
  const missingResponse = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/vendors/missing',
    { headers: { Authorization: bearer } },
  ), missing);
  assert.equal(missingResponse.status, 404);
  assert.equal(missing.workspaceReads, 0);
});


test('public v1 requirement detail uses the bounded tenant RPC and returns a safe detailed projection', async () => {
  const context = makeRegistryContext({
    scope: 'requirements:read',
    module: 'Requirements',
    method: 'listRequirementRegistry',
    detail: {
      projectionReady: true,
      record: {
        id: 'req-1', recordCode: 'REQ-001', title: 'Sales Development Representative',
        clientId: 'client-1', client: 'Acme India', agreementId: null, agreementVersion: null,
        agreementName: '', status: 'Open', priority: 'High', location: 'Bengaluru', openings: 2,
        skills: ['SaaS'], minExperience: 1, maxExperience: 4, salaryMinMinor: '50000000',
        salaryMaxMinor: '90000000', currency: 'INR', billingTerms: '8.33%', tatDays: 30,
        dueDate: '2026-12-31', description: 'Outbound sales role', recruiterId: 'rec-1',
        accountManagerId: 'manager-1', candidateSubmissionCount: 4, interviewCount: 2,
        history: [{ eventId: '00000000-0000-4000-8000-000000000001', type: 'status_changed',
          fromStatus: 'In Progress', toStatus: 'Open', changedFields: ['status'],
          occurredAt: '2026-11-28T10:00:00.000Z', actorId: 'must-not-leak' }],
        createdAt: '2026-11-01T09:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z',
        actorId: 'must-not-leak', eventSnapshot: { private: true },
      },
    },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/requirements/req-1',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.description, 'Outbound sales role');
  assert.equal(body.data.salaryMinMinor, '50000000');
  assert.equal(body.data.assignedRecruiterId, 'rec-1');
  assert.equal(body.data.history[0].eventId, '00000000-0000-4000-8000-000000000001');
  assert.equal(body.data.history[0].actorId, undefined);
  assert.equal(body.data.eventSnapshot, undefined);
  assert.equal(context.requirementRegistryDetail, 'req-1');
  assert.equal(context.workspaceReads, 0);
});

test('requirement detail falls back only for the explicit empty incomplete-projection marker', async () => {
  const context = makeRegistryContext({
    scope: 'requirements:read',
    module: 'Requirements',
    method: 'listRequirementRegistry',
    detail: { projectionReady: false, record: null },
    workspace: { requirements: [{
      id: 'req-1', recordCode: 'REQ-001', role: 'SDR', status: 'Open', priority: 'High',
      description: 'Compatibility job description', billingTerms: '8.33%', recruiterId: 'rec-1',
    }] },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/requirements/req-1',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.description, 'Compatibility job description');
  assert.equal(body.data.assignedRecruiterId, 'rec-1');
  assert.equal(context.workspaceReads, 1);
});

test('requirement detail RPC errors and missing records fail closed without workspace fallback', async () => {
  const failed = makeRegistryContext({
    scope: 'requirements:read', module: 'Requirements', method: 'listRequirementRegistry',
    detail: new Error('database unavailable'),
  });
  const failedResponse = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/requirements/req-1',
    { headers: { Authorization: bearer } },
  ), failed);
  assert.equal(failedResponse.status, 503);
  assert.equal((await failedResponse.json()).error.code, 'REGISTRY_UNAVAILABLE');
  assert.equal(failed.workspaceReads, 0);

  const missing = makeRegistryContext({
    scope: 'requirements:read', module: 'Requirements', method: 'listRequirementRegistry',
    detail: { projectionReady: true, record: null },
  });
  const missingResponse = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/requirements/missing',
    { headers: { Authorization: bearer } },
  ), missing);
  assert.equal(missingResponse.status, 404);
  assert.equal(missing.workspaceReads, 0);
});

test('requirement detail rejects overlong and control-character IDs before RPC access', async () => {
  const context = makeRegistryContext({
    scope: 'requirements:read', module: 'Requirements', method: 'listRequirementRegistry',
    detail: { projectionReady: true, record: null },
  });
  for (const id of [' req-1', 'req-1%0A', 'r'.repeat(121)]) {
    const response = await handlePublicApiRoute(new Request(
      'https://api.recruitos.test/api/v1/requirements/' + id,
      { headers: { Authorization: bearer } },
    ), context);
    assert.equal(response.status, 400);
  }
  assert.equal(context.requirementRegistryDetail, null);
  assert.equal(context.workspaceReads, 0);
});

test('malformed requirement detail adapter results return 503 without snapshot fallback', async () => {
  const context = makeRegistryContext({
    scope: 'requirements:read', module: 'Requirements', method: 'listRequirementRegistry',
    detail: { projectionReady: true, record: [] },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/requirements/req-1',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 503);
  assert.equal(context.workspaceReads, 0);
});


function makeCandidateDetailContext({ scopes = ['candidates:read'], detail, workspace } = {}) {
  const context = makeContext();
  const authenticate = context.repository.authenticateCredential;
  context.repository = { ...context.repository, authenticateCredential: async (input) => ({ ...await authenticate(input), scopes }) };
  let workspaceReads = 0;
  const detailCalls = [];
  context.createStoresForTenant = () => ({
    readStore: async (key) => {
      if (key === 'roles') return [{ id: 'owner', active: true, modules: ['Candidates'] }];
      if (key === 'settings') return {};
      if (key === 'workspace') { workspaceReads += 1; return workspace || { candidates: [] }; }
      return null;
    },
    getCandidateRegistryRecord: async (id, options) => {
      detailCalls.push({ id, options });
      if (detail instanceof Error) throw detail;
      return detail;
    },
  });
  context.candidateWorkspaceReads = () => workspaceReads;
  context.candidateDetailCalls = () => detailCalls;
  return context;
}
const candidateDetailBase = {
  id: 'candidate-1', recordCode: 'CND-00001', role: 'Software Engineer', experience: '5 years',
  status: 'Sourced', source: 'Direct', recruiterId: 'recruiter-1', vendorId: null, skills: ['Node.js'],
  consentStatus: 'Not captured', consentDate: null, needsReview: false,
  history: [{ eventId: '00000000-0000-4000-8000-000000000001', action: 'created', changedFields: ['name', 'skills'], occurredAt: '2026-11-28T10:00:00.000Z' }],
  createdAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z',
};
const candidateDetailPii = {
  name: 'A Candidate', email: 'candidate@example.test', phone: '+919876543210',
  location: 'Delhi', workHistory: ['Engineer at Example'], education: ['B.Tech'],
  consentWithdrawnAt: null, retentionUntil: null,
};
test('candidate detail uses the normalized registry and excludes PII without the separate scope', async () => {
  const context = makeCandidateDetailContext({ detail: { projectionReady: true, record: candidateDetailBase } });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/candidates/candidate-1', { headers: { Authorization: bearer } }), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.candidateCode, 'CND-00001');
  assert.equal(body.data.name, undefined);
  assert.equal(body.data.email, undefined);
  assert.equal(body.data.phone, undefined);
  assert.equal(body.data.history[0].actorName, undefined);
  assert.deepEqual(context.candidateDetailCalls(), [{ id: 'candidate-1', options: { includePii: false } }]);
  assert.equal(context.candidateWorkspaceReads(), 0);
});
test('candidate detail includes extended profile data only with candidates:pii:read', async () => {
  const context = makeCandidateDetailContext({
    scopes: ['candidates:read', 'candidates:pii:read'],
    detail: { projectionReady: true, record: { ...candidateDetailBase, ...candidateDetailPii } },
  });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/candidates/candidate-1', { headers: { Authorization: bearer } }), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.name, 'A Candidate');
  assert.deepEqual(body.data.workHistory, ['Engineer at Example']);
  assert.equal(body.data.location, 'Delhi');
  assert.deepEqual(context.candidateDetailCalls(), [{ id: 'candidate-1', options: { includePii: true } }]);
});
test('candidate detail compatibility fallback exposes metadata-only profile history', async () => {
  const candidate = {
    id: 'candidate-1', recordCode: 'CND-00001', name: 'A Candidate', email: 'candidate@example.test',
    phone: '+919876543210', location: 'Delhi', experience: '5 years', role: 'Engineer',
    status: 'Sourced', source: 'Direct', skills: ['Node.js'], workHistory: ['Engineer at Example'],
    education: ['B.Tech'], consentStatus: 'Not captured',
    activities: [{ id: 'ACT-00000000-0000-4000-8000-000000000001', action: 'Candidate profile created',
      details: 'name, skills', at: '2026-11-28T10:00:00.000Z', actorId: 'private-actor-id', actorName: 'Private Actor' }],
  };
  const context = makeCandidateDetailContext({ detail: { projectionReady: false, record: null }, workspace: { candidates: [candidate] } });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/candidates/candidate-1', { headers: { Authorization: bearer } }), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.name, undefined);
  assert.equal(body.data.history[0].eventId, '00000000-0000-4000-8000-000000000001');
  assert.deepEqual(body.data.history[0].changedFields, ['name', 'skills']);
  assert.equal(body.data.history[0].actorId, undefined);
  assert.equal(body.data.history[0].actorName, undefined);
  assert.equal(context.candidateWorkspaceReads(), 1);
});
test('candidate detail RPC errors and malformed results fail closed without snapshot fallback', async () => {
  const failed = makeCandidateDetailContext({ detail: new Error('database unavailable') });
  const failedResponse = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/candidates/candidate-1', { headers: { Authorization: bearer } }), failed);
  assert.equal(failedResponse.status, 503);
  assert.equal(failed.candidateWorkspaceReads(), 0);
  const malformed = makeCandidateDetailContext({ detail: { projectionReady: true, record: [] } });
  const malformedResponse = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/candidates/candidate-1', { headers: { Authorization: bearer } }), malformed);
  assert.equal(malformedResponse.status, 503);
  assert.equal(malformed.candidateWorkspaceReads(), 0);
});
test('candidate detail returns 404 for missing rows and rejects invalid IDs before RPC access', async () => {
  const missing = makeCandidateDetailContext({ detail: { projectionReady: true, record: null } });
  const missingResponse = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/candidates/missing', { headers: { Authorization: bearer } }), missing);
  assert.equal(missingResponse.status, 404);
  const invalid = makeCandidateDetailContext({ detail: { projectionReady: true, record: null } });
  const invalidResponse = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/candidates/candidate%0A1', { headers: { Authorization: bearer } }), invalid);
  assert.equal(invalidResponse.status, 400);
  assert.equal(invalid.candidateDetailCalls().length, 0);
});


test('public v1 submission detail uses the normalized tenant registry and sanitizes pipeline history', async () => {
  const base = makeContext();
  const calls = {};
  const record = {
    id: 'submission-1', submissionId: 'submission-1', candidateId: 'candidate-1',
    requirementId: 'requirement-1', clientId: 'client-1', recruiterId: null, vendorId: null,
    source: 'Direct', stage: 'Screening', status: 'Screening',
    submittedAt: '2026-11-28T10:00:00.000Z', createdAt: '2026-11-28T10:00:00.000Z',
    updatedAt: '2026-11-29T10:00:00.000Z',
    pipelineHistory: [{
      eventId: '00000000-0000-4000-8000-000000000001', fromStage: 'Submitted',
      toStage: 'Screening', action: 'stage_changed', occurredAt: '2026-11-29T10:00:00.000Z',
      actorName: 'Private Actor', notes: 'private pipeline note',
    }],
    candidateName: 'A Candidate',
  };
  const context = makeContext({
    repository: {
      ...base.repository,
      authenticateCredential: async () => ({
        tenant_id: tenantId, key_id: keyId,
        scopes: ['submissions:read', 'candidates:read', 'candidates:pii:read'],
        role_id: 'owner', rate_limit_per_minute: 60, environment: 'production',
      }),
    },
    createStoresForTenant: () => ({
      readStore: async (key) => key === 'roles'
        ? [{ id: 'owner', active: true, modules: ['Candidates'] }]
        : key === 'settings' ? {} : null,
      getSubmissionRegistryRecord: async (id, options) => {
        calls.id = id; calls.options = options;
        return { projectionReady: true, record };
      },
    }),
  });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/submissions/submission-1', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.candidateName, 'A Candidate');
  assert.equal(body.data.pipelineHistory[0].actorName, undefined);
  assert.equal(body.data.pipelineHistory[0].notes, undefined);
  assert.equal(calls.id, 'submission-1');
  assert.equal(calls.options.includeCandidatePii, true);
});

test('public v1 submission detail omits candidate name when the separate PII scope is absent', async () => {
  const base = makeContext();
  const calls = {};
  const context = makeContext({
    repository: {
      ...base.repository,
      authenticateCredential: async () => ({
        tenant_id: tenantId, key_id: keyId, scopes: ['submissions:read'],
        role_id: 'owner', rate_limit_per_minute: 60, environment: 'production',
      }),
    },
    createStoresForTenant: () => ({
      readStore: async (key) => key === 'roles'
        ? [{ id: 'owner', active: true, modules: ['Candidates'] }]
        : key === 'settings' ? {} : null,
      getSubmissionRegistryRecord: async (_id, options) => {
        calls.includeCandidatePii = options.includeCandidatePii;
        return { projectionReady: true, record: {
          id: 'submission-1', submissionId: 'submission-1', candidateId: 'candidate-1',
          requirementId: 'requirement-1', clientId: null, recruiterId: null, vendorId: null,
          source: 'Direct', stage: 'Submitted', status: 'Submitted', submittedAt: null,
          createdAt: null, updatedAt: null, pipelineHistory: [],
        } };
      },
    }),
  });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/submissions/submission-1', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.candidateName, undefined);
  assert.equal(calls.includeCandidatePii, false);
});

test('public v1 submission detail fails closed on registry errors and invalid encoded path separators', async () => {
  const base = makeContext();
  let called = false;
  const context = makeContext({
    repository: {
      ...base.repository,
      authenticateCredential: async () => ({
        tenant_id: tenantId, key_id: keyId, scopes: ['submissions:read'],
        role_id: 'owner', rate_limit_per_minute: 60, environment: 'production',
      }),
    },
    createStoresForTenant: () => ({
      readStore: async (key) => key === 'roles'
        ? [{ id: 'owner', active: true, modules: ['Candidates'] }]
        : key === 'settings' ? {} : null,
      getSubmissionRegistryRecord: async () => { called = true; throw new Error('private database details'); },
    }),
  });
  const invalid = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/submissions/a%2Fb', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(invalid.status, 400);
  assert.equal(called, false);
  const failed = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/submissions/submission-1', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(failed.status, 503);
  assert.equal((await failed.json()).error.code, 'REGISTRY_UNAVAILABLE');
});


test('public v1 placement detail uses the bounded tenant RPC and sanitizes lifecycle history', async () => {
  const context = makeRegistryContext({
    scope: 'placements:read', module: 'Placements', method: 'listPlacementRegistry',
    page: { rows: [], total: 0, page: 1, pageSize: 25, projectionReady: true },
    detail: {
      projectionReady: true,
      record: {
        id: 'placement-1', recordCode: 'PLC-001', placementCode: 'PLC-001',
        candidateId: 'candidate-1', candidateCode: 'CAN-001', clientId: 'client-1',
        clientName: 'Acme India', requirementId: 'req-1', role: 'Sales',
        recruiterId: 'recruiter-1', vendorId: null, status: 'Joined',
        offeredCtc: 900000, placementFee: 74970, currency: 'INR',
        offerDate: '2026-11-01', joiningDate: '2026-11-15', guaranteeDays: 90,
        guaranteeEndDate: '2027-02-13',
        offerChecklist: [{ id: 'id-proof', label: 'Identity proof', required: true, done: true, completedAt: '2026-11-02T10:00:00Z', completedBy: 'private-actor' }],
        offerChecklistHistory: [{
          eventId: '00000000-0000-4000-8000-000000000001', documentId: 'id-proof',
          action: 'document_completed', label: 'Identity proof', occurredAt: '2026-11-02T10:00:00Z',
          actorName: 'Private Actor',
        }],
        replacementCaseStatus: 'Not applicable', replacementCaseId: null,
        replacementReportedAt: null, replacementOpenedAt: null, replacementClosedAt: null,
        replacementCaseHistory: [{
          eventId: '00000000-0000-4000-8000-000000000002', action: 'note_added',
          fromStatus: 'Not applicable', toStatus: 'Not applicable',
          occurredAt: '2026-11-03T10:00:00Z', reason: 'private', note: 'private', actorName: 'Private Actor',
        }],
        createdAt: '2026-11-01T10:00:00Z', updatedAt: '2026-11-15T10:00:00Z',
      },
    },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/placements/placement-1',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 200);
  const data = (await response.json()).data;
  assert.equal(data.placementCode, 'PLC-001');
  assert.equal(data.clientName, 'Acme India');
  assert.equal(data.candidateName, undefined);
  assert.equal(data.offerChecklist[0].completedBy, undefined);
  assert.equal(data.offerChecklistHistory[0].actorName, undefined);
  assert.equal(data.replacementCaseHistory[0].reason, undefined);
  assert.equal(data.replacementCaseHistory[0].note, undefined);
  assert.deepEqual(context.placementRegistryDetail, {
    id: 'placement-1', options: { includeCandidatePii: false },
  });
  assert.equal(context.workspaceReads, 0);
});

test('placement candidate name requires both candidate PII scopes and Candidates role access', async () => {
  const context = makeRegistryContext({
    scope: 'placements:read', scopes: ['placements:read', 'candidates:read', 'candidates:pii:read'],
    module: 'Placements', modules: ['Placements', 'Candidates'], method: 'listPlacementRegistry',
    page: { rows: [], total: 0, page: 1, pageSize: 25, projectionReady: true },
    detail: {
      projectionReady: true,
      record: {
        id: 'placement-1', placementCode: 'PLC-001', candidateId: 'candidate-1',
        candidateName: 'A Candidate', clientId: 'client-1', clientName: 'Acme India',
        status: 'Joined', currency: 'INR', guaranteeDays: 90,
        offerChecklist: [], offerChecklistHistory: [], replacementCaseStatus: 'Not applicable',
        replacementCaseHistory: [], createdAt: '2026-11-01T10:00:00Z', updatedAt: '2026-11-15T10:00:00Z',
      },
    },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/placements/placement-1',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.candidateName, 'A Candidate');
  assert.equal(context.placementRegistryDetail.options.includeCandidatePii, true);
});

test('placement detail falls back only on an explicit empty marker and strips private history fields', async () => {
  const context = makeRegistryContext({
    scope: 'placements:read', module: 'Placements', method: 'listPlacementRegistry',
    detail: { projectionReady: false, record: null },
    workspace: {
      workspaceData: {
        Placements: [{
          id: 'placement-1', placementCode: 'PLC-001', candidateId: 'candidate-1',
          candidate: 'Private Candidate', clientId: 'client-1', client: 'Acme India',
          status: 'Joined', currency: 'INR', guaranteeDays: 90,
          offerChecklist: [{ id: 'id-proof', label: 'Identity proof', required: true, done: true, completedAt: '2026-11-02T10:00:00Z', completedBy: 'private-actor' }],
          offerChecklistHistory: [{
            id: '00000000-0000-4000-8000-000000000001', documentId: 'id-proof',
            action: 'document_completed', label: 'Identity proof', at: '2026-11-02T10:00:00Z',
            actorId: 'private-actor', actorName: 'Private Actor',
          }],
          replacementCaseStatus: 'Reported',
          replacementCaseHistory: [{
            id: '00000000-0000-4000-8000-000000000002', action: 'reported',
            fromStatus: 'Not applicable', toStatus: 'Reported', at: '2026-11-03T10:00:00Z',
            reason: 'private reason', note: 'private note', actorName: 'Private Actor',
          }],
          createdAt: '2026-11-01T10:00:00Z', updatedAt: '2026-11-15T10:00:00Z',
        }],
      },
    },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/placements/placement-1',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 200);
  const data = (await response.json()).data;
  assert.equal(data.candidateName, undefined);
  assert.equal(data.offerChecklist[0].completedBy, undefined);
  assert.equal(data.offerChecklistHistory[0].actorName, undefined);
  assert.equal(data.replacementCaseHistory[0].reason, undefined);
  assert.equal(data.replacementCaseHistory[0].note, undefined);
  assert.equal(context.workspaceReads, 1);
});

test('placement detail RPC errors and missing records fail closed without snapshot fallback', async () => {
  const failed = makeRegistryContext({
    scope: 'placements:read', module: 'Placements', method: 'listPlacementRegistry',
    detail: new Error('database unavailable'),
  });
  const failedResponse = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/placements/placement-1',
    { headers: { Authorization: bearer } },
  ), failed);
  assert.equal(failedResponse.status, 503);
  assert.equal((await failedResponse.json()).error.code, 'REGISTRY_UNAVAILABLE');
  assert.equal(failed.workspaceReads, 0);

  const missing = makeRegistryContext({
    scope: 'placements:read', module: 'Placements', method: 'listPlacementRegistry',
    detail: { projectionReady: true, record: null },
  });
  const missingResponse = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/placements/missing',
    { headers: { Authorization: bearer } },
  ), missing);
  assert.equal(missingResponse.status, 404);
  assert.equal(missing.workspaceReads, 0);
});

test('placement detail rejects path separators and invalid IDs before registry access', async () => {
  const context = makeRegistryContext({
    scope: 'placements:read', module: 'Placements', method: 'listPlacementRegistry',
    page: { rows: [], total: 0, page: 1, pageSize: 25, projectionReady: true },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/placements/bad%2Fid',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 400);
  assert.equal(context.placementRegistryDetail, null);
  assert.equal(context.workspaceReads, 0);
});


test('placement detail rejects a mismatched registry ID without falling back', async () => {
  const context = makeRegistryContext({
    scope: 'placements:read', module: 'Placements', method: 'listPlacementRegistry',
    detail: { projectionReady: true, record: { id: 'another-placement' } },
  });
  const response = await handlePublicApiRoute(new Request(
    'https://api.recruitos.test/api/v1/placements/placement-1',
    { headers: { Authorization: bearer } },
  ), context);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, 'REGISTRY_UNAVAILABLE');
  assert.equal(context.workspaceReads, 0);
});


test('agreement detail uses the normalized tenant RPC and returns bounded commercial version history', async () => {
  const context = makeContext();
  context.repository.authenticateCredential = async () => ({
    tenant_id: tenantId, key_id: keyId, scopes: ['agreements:read'],
    role_id: 'owner', rate_limit_per_minute: 60, environment: 'production',
  });
  let workspaceRead = false;
  context.createStoresForTenant = () => ({
    readStore: async (key) => {
      if (key === 'roles') return [{ id: 'owner', active: true, modules: ['Agreements'] }];
      if (key === 'settings') return {};
      if (key === 'workspace') { workspaceRead = true; return { workspaceData: { Agreements: [] } }; }
      return null;
    },
    getAgreementRegistryRecord: async (id) => ({
      projectionReady: true,
      record: {
        id, agreementCode: 'AGR-001', clientId: 'client-1', clientName: 'Acme India',
        name: 'Master Services Agreement', type: 'MSA', status: 'Active', currency: 'INR',
        feeModel: 'Contingency percentage', feePercent: 8.33, fixedFee: 0,
        retainerAmount: 0, shortlistAmount: 0, completionAmount: 0, staffingRate: 0,
        staffingUnit: '', paymentTerms: '60 days', replacementDays: 90, noticePeriod: '',
        effectiveDate: '2026-01-01', expiryDate: '2026-12-31', annualValue: 0,
        currentVersion: 1, approvedAt: '2026-01-01T10:00:00Z', versionCount: 1,
        eventCount: 1, latestEventAt: '2026-01-01T10:00:00Z',
        versions: [{
          version: 1, status: 'Active', createdAt: '2026-01-01T10:00:00Z',
          terms: {
            agreement: 'Master Services Agreement', type: 'MSA', feeModel: 'Contingency percentage',
            feeRate: 8.33, fixedFee: 0, retainerAmount: 0, shortlistAmount: 0,
            completionAmount: 0, staffingRate: 0, staffingUnit: '', paymentTerms: '60 days',
            replacementDays: 90, noticePeriod: '', startDate: '2026-01-01',
            endDate: '2026-12-31', annualValue: 0, currency: 'INR', status: 'Active',
          },
        }],
        history: [{ eventId: '00000000-0000-4000-8000-000000000001', status: 'Active', occurredAt: '2026-01-01T10:00:00Z' }],
      },
    }),
  });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/agreements/agreement-1', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.agreementCode, 'AGR-001');
  assert.equal(body.data.versions.length, 1);
  assert.equal(body.data.history.length, 1);
  assert.equal(workspaceRead, false);
});

test('agreement detail fails closed on RPC errors without loading the compatibility workspace', async () => {
  const context = makeContext();
  context.repository.authenticateCredential = async () => ({
    tenant_id: tenantId, key_id: keyId, scopes: ['agreements:read'],
    role_id: 'owner', rate_limit_per_minute: 60, environment: 'production',
  });
  let workspaceRead = false;
  context.createStoresForTenant = () => ({
    readStore: async (key) => {
      if (key === 'roles') return [{ id: 'owner', active: true, modules: ['Agreements'] }];
      if (key === 'settings') return {};
      if (key === 'workspace') { workspaceRead = true; return { workspaceData: { Agreements: [] } }; }
      return null;
    },
    getAgreementRegistryRecord: async () => { throw new Error('database unavailable'); },
  });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/agreements/agreement-1', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, 'REGISTRY_UNAVAILABLE');
  assert.equal(workspaceRead, false);
});

test('agreement detail permits only an explicit empty incomplete-projection compatibility fallback', async () => {
  const context = makeContext();
  context.repository.authenticateCredential = async () => ({
    tenant_id: tenantId, key_id: keyId, scopes: ['agreements:read'],
    role_id: 'owner', rate_limit_per_minute: 60, environment: 'production',
  });
  context.createStoresForTenant = () => ({
    readStore: async (key) => {
      if (key === 'roles') return [{ id: 'owner', active: true, modules: ['Agreements'] }];
      if (key === 'settings') return {};
      if (key === 'workspace') return { workspaceData: { Agreements: [{
        id: 'agreement-1', recordCode: 'AGR-001', clientId: 'client-1',
        agreement: 'Master Services Agreement', type: 'MSA', status: 'Active',
        startDate: '2026-01-01', endDate: '2026-12-31', currency: 'INR',
        feeModel: 'Contingency percentage', feeRate: 8.33, fixedFee: 0,
        paymentTerms: '60 days', replacementDays: 90, currentVersion: 1,
        versions: [], approvalHistory: [],
      }] } };
      return null;
    },
    getAgreementRegistryRecord: async () => ({ projectionReady: false, record: null }),
  });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/agreements/agreement-1', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.agreementCode, 'AGR-001');
});


test('public API handler does not claim neighboring version or integration paths', async () => {
  for (const path of [
    '/api/v10',
    '/api/v1evil',
    '/api/integrationsx',
    '/api/integrations/api-keys-extra',
    '/api/integrations/webhooks-extra',
  ]) {
    const response = await handlePublicApiRoute(new Request('https://app.recruitos.test' + path), makeContext());
    assert.equal(response, null, path);
  }
});
