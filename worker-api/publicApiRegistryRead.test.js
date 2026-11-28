import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePublicApiRoute } from './publicApiRoutes.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const keyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const bearer = 'Bearer ' + ['ros', 'live', keyId, 'a'.repeat(43)].join('_');
const ownerRole = {
  id: 'owner', active: true,
  modules: ['Leads & CRM', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Invoices', 'Collections', 'Agreements', 'Recruiters', 'Vendors'],
};

function harness({ scopes = ['requirements:read'], role = ownerRole, workspace = { requirements: [], candidates: [], interviews: [], workspaceData: {} }, registries = {} } = {}) {
  const reads = [];
  const calls = { clients: [], requirements: [], candidates: [], interviews: [] };
  const stores = {
    async readStore(key) {
      reads.push(key);
      if (key === 'roles') return [role];
      if (key === 'settings') return {};
      if (key === 'workspace') return workspace;
      return null;
    },
    async listClientRegistry(query) {
      calls.clients.push(query);
      if (registries.clients instanceof Error) throw registries.clients;
      return registries.clients || { rows: [], total: 0, page: query.page, pageSize: query.pageSize, projectionReady: false, source: 'workspace_compatibility' };
    },
    async listRequirementRegistry(query) {
      calls.requirements.push(query);
      if (registries.requirements instanceof Error) throw registries.requirements;
      return registries.requirements || { rows: [], total: 0, page: query.page, pageSize: query.pageSize, projectionReady: false, source: 'workspace_compatibility' };
    },
    async listCandidateRegistry(query) {
      calls.candidates.push(query);
      if (registries.candidates instanceof Error) throw registries.candidates;
      return registries.candidates || { rows: [], total: 0, page: query.page, pageSize: query.pageSize, projectionReady: false, source: 'workspace_compatibility' };
    },
    async listInterviewRegistry(query) {
      calls.interviews.push(query);
      if (registries.interviews instanceof Error) throw registries.interviews;
      return registries.interviews || { rows: [], total: 0, page: query.page, pageSize: query.pageSize, projectionReady: false, source: 'workspace_compatibility' };
    },
  };
  const context = {
    repository: {
      async authenticateCredential() {
        return { tenant_id: tenantId, key_id: keyId, scopes, role_id: role.id, rate_limit_per_minute: 60, environment: 'production' };
      },
      async consumeRateLimit() {
        return { allowed: true, remaining: 59, retry_after_seconds: 60, reset_at: '2026-11-28T10:00:00.000Z' };
      },
    },
    createStoresForTenant: () => stores,
    runtimeTenantId: tenantId,
    isPreview: false,
    env: {},
    cryptoImpl: globalThis.crypto,
    now: () => Date.parse('2026-11-28T10:00:00.000Z'),
  };
  return { context, stores, reads, calls };
}

function request(path) {
  return new Request('https://api.recruitos.test' + path, { headers: { Authorization: bearer } });
}

test('clients use the normalized tenant registry and expose only the approved CRM projection', async () => {
  const h = harness({
    scopes: ['clients:read'],
    registries: { clients: {
      rows: [{
        id: 'client-1', clientCode: 'CLI-001', companyName: 'Acme India', name: 'Acme India',
        industry: 'Technology', companySize: '51-200', status: 'Active', pipelineStage: 'Qualified',
        ownerId: 'owner-1', source: 'Referral', createdAt: '2026-11-20T00:00:00.000Z',
        updatedAt: '2026-11-28T00:00:00.000Z', email: 'private@example.test',
        phone: '+911234567890', gstin: 'PRIVATE-GSTIN', billingAddress: 'Private address', notes: 'Private notes',
      }],
      total: 1, page: 2, pageSize: 10, projectionReady: true, source: 'relational',
    } },
  });
  const response = await handlePublicApiRoute(request('/api/v1/clients?q=acme&status=Active&lead_stage=Qualified&owner_id=owner-1&follow_up_from=2026-11-01&follow_up_to=2026-11-30&page=2&per_page=10'), h.context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data[0].clientCode, 'CLI-001');
  assert.equal(body.data[0].companyName, 'Acme India');
  assert.equal(body.data[0].pipelineStage, 'Qualified');
  assert.equal(body.pagination.total, 1);
  assert.equal(h.calls.clients[0].leadStage, 'Qualified');
  assert.equal(h.calls.clients[0].ownerId, 'owner-1');
  assert.equal(h.calls.clients[0].followUpFrom, '2026-11-01');
  assert.equal(h.calls.clients[0].followUpTo, '2026-11-30');
  for (const field of ['email', 'phone', 'gstin', 'billingAddress', 'notes']) assert.equal(body.data[0][field], undefined);
  assert.equal(h.reads.includes('workspace'), false);
});

test('client compatibility fallback requires an explicit empty incomplete marker and excludes contact search', async () => {
  const h = harness({
    scopes: ['clients:read'],
    workspace: {
      clients: [{
        id: 'legacy-client', recordCode: 'CLI-LEGACY', company: 'Legacy Acme',
        industry: 'Technology', status: 'Lead', leadStage: 'Contacted',
        email: 'private@example.test', phone: '+911234567890', gstin: 'PRIVATE-GSTIN',
        billingAddress: 'Private address', notes: 'Private notes',
      }],
      requirements: [], candidates: [], interviews: [], workspaceData: {},
    },
  });
  const response = await handlePublicApiRoute(request('/api/v1/clients?q=legacy%20acme'), h.context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data[0].companyName, 'Legacy Acme');
  for (const field of ['email', 'phone', 'gstin', 'billingAddress', 'notes']) assert.equal(body.data[0][field], undefined);
  const privateSearch = await handlePublicApiRoute(request('/api/v1/clients?q=private%40example.test'), h.context);
  assert.equal((await privateSearch.json()).pagination.total, 0);
  assert.equal(h.reads.includes('workspace'), true);
});

test('client registry errors fail closed without reading the compatibility workspace', async () => {
  const h = harness({ scopes: ['clients:read'], registries: { clients: new Error('private SQL error') } });
  const response = await handlePublicApiRoute(request('/api/v1/clients'), h.context);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, 'REGISTRY_UNAVAILABLE');
  assert.equal(h.reads.includes('workspace'), false);
});

test('requirements use the tenant relational registry and map the public v1 projection', async () => {
  const h = harness();
  h.stores.listRequirementRegistry = async (query) => {
    h.calls.requirements.push(query);
    return {
      rows: [{
        id: 'req-1', recordCode: 'REQ-001', role: 'Platform Engineer',
        clientId: 'client-1', status: 'Open', priority: 'High', openings: 2,
        skills: ['Cloudflare'], salaryMin: '1200000', salaryMax: '1800000',
        recruiterId: 'recruiter-1', accountManagerId: 'manager-1',
        createdAt: '2026-11-27T10:00:00.000Z', updatedAt: '2026-11-28T09:00:00.000Z',
      }],
      total: 1, page: query.page, pageSize: query.pageSize, projectionReady: true, source: 'relational',
    };
  };
  const response = await handlePublicApiRoute(request('/api/v1/requirements?q=platform&status=Open&priority=High&client_id=client-1&recruiter_id=recruiter-1&account_manager_id=manager-1&due_from=2026-11-01&due_to=2026-11-30&page=2&per_page=10'), h.context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data[0].requirementCode, 'REQ-001');
  assert.equal(body.data[0].title, 'Platform Engineer');
  assert.equal(body.data[0].minSalary, '1200000');
  assert.equal(body.pagination.total, 1);
  assert.equal(h.calls.requirements[0].page, 2);
  assert.equal(h.calls.requirements[0].pageSize, 10);
  assert.equal(h.calls.requirements[0].clientId, 'client-1');
  assert.equal(h.calls.requirements[0].recruiterId, 'recruiter-1');
  assert.equal(h.calls.requirements[0].accountManagerId, 'manager-1');
  assert.equal(h.reads.includes('workspace'), false);
});

test('candidate name/contact search is denied without the separate PII scope', async () => {
  const h = harness({ scopes: ['candidates:read'] });
  const response = await handlePublicApiRoute(request('/api/v1/candidates?q=asha'), h.context);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error.code, 'PII_SEARCH_SCOPE_REQUIRED');
  assert.equal(h.calls.candidates.length, 0);
  assert.equal(h.reads.includes('workspace'), false);
});

test('candidate relational reads expose contact fields only with the PII scope', async () => {
  const row = {
    id: 'candidate-1', recordCode: 'CND-001', name: 'Asha Rao',
    email: 'asha@example.test', phone: '+919876543210',
    role: 'Engineer', experience: '5 years', status: 'Sourced',
    recruiterId: 'recruiter-1', vendorId: null, skills: ['React'],
    needsReview: false, createdAt: '2026-11-27T10:00:00.000Z', updatedAt: '2026-11-28T09:00:00.000Z',
  };
  const h = harness({
    scopes: ['candidates:read', 'candidates:pii:read'],
    registries: { candidates: { rows: [row], total: 1, page: 1, pageSize: 25, projectionReady: true, source: 'relational' } },
  });
  const response = await handlePublicApiRoute(request('/api/v1/candidates?q=asha&recruiter_id=recruiter-1'), h.context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data[0].candidateCode, 'CND-001');
  assert.equal(body.data[0].name, 'Asha Rao');
  assert.equal(body.data[0].email, 'asha@example.test');
  assert.equal(body.data[0].phone, '+919876543210');
  assert.equal(h.calls.candidates[0].recruiterId, 'recruiter-1');
  assert.equal(h.reads.includes('workspace'), false);

  const restricted = harness({
    scopes: ['candidates:read'],
    registries: { candidates: { rows: [row], total: 1, page: 1, pageSize: 25, projectionReady: true, source: 'relational' } },
  });
  const restrictedResponse = await handlePublicApiRoute(request('/api/v1/candidates'), restricted.context);
  assert.equal(restrictedResponse.status, 200);
  const restrictedBody = await restrictedResponse.json();
  assert.equal(restrictedBody.data[0].candidateCode, 'CND-001');
  assert.equal(restrictedBody.data[0].name, undefined);
  assert.equal(restrictedBody.data[0].email, undefined);
  assert.equal(restrictedBody.data[0].phone, undefined);
});

test('interviews use the normalized registry with bounded relationship and date filters', async () => {
  const h = harness({ scopes: ['interviews:read', 'candidates:read', 'candidates:pii:read'] });
  h.stores.listInterviewRegistry = async (query) => {
    h.calls.interviews.push(query);
    return {
      rows: [{
        id: 'interview-1', recordCode: 'INT-001', candidateId: 'candidate-1',
        candidate: 'Asha Rao', candidateCode: 'CND-001', requirementId: 'req-1',
        clientId: 'client-1', client: 'Acme', role: 'Platform Engineer', round: 'Technical',
        date: '2026-11-28', time: '15:30', timeZone: 'Asia/Kolkata', durationMinutes: 30,
        startAtUtc: '2026-11-28T10:00:00.000Z', endAtUtc: '2026-11-28T10:30:00.000Z',
        type: 'Video', interviewer: 'Panel', status: 'Scheduled', outcome: 'Positive',
        createdAt: '2026-11-27T10:00:00.000Z', updatedAt: '2026-11-28T09:00:00.000Z', history: [],
      }],
      total: 1, page: query.page, pageSize: query.pageSize, projectionReady: true, source: 'relational',
    };
  };
  const response = await handlePublicApiRoute(request('/api/v1/interviews?status=Scheduled&outcome=Positive&type=Video&candidate_id=candidate-1&requirement_id=req-1&interviewer=Panel&date_from=2026-11-28&date_to=2026-11-30'), h.context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data[0].scheduledAt, '2026-11-28T10:00:00.000Z');
  assert.equal(body.data[0].candidateId, 'candidate-1');
  assert.equal(body.data[0].timeZone, 'Asia/Kolkata');
  assert.equal(h.calls.interviews[0].outcome, 'Positive');
  assert.equal(h.calls.interviews[0].type, 'Video');
  assert.equal(h.calls.interviews[0].candidateId, 'candidate-1');
  assert.equal(h.calls.interviews[0].requirementId, 'req-1');
  assert.equal(h.calls.interviews[0].dateFrom, '2026-11-28');
  assert.equal(h.reads.includes('workspace'), false);
});

test('submission candidate-name search requires the PII scope before reading the workspace', async () => {
  const h = harness({ scopes: ['submissions:read'] });
  const response = await handlePublicApiRoute(request('/api/v1/submissions?q=asha'), h.context);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error.code, 'PII_SEARCH_SCOPE_REQUIRED');
  assert.equal(h.reads.includes('workspace'), false);
});

test('public v1 pagination stays within the relational registry page bound', async () => {
  const h = harness();
  const response = await handlePublicApiRoute(request('/api/v1/requirements?per_page=51'), h.context);
  assert.equal(response.status, 400);
  assert.equal(h.calls.requirements.length, 0);
});

test('interview free-text search is not exposed while the registry index includes private feedback', async () => {
  const h = harness({ scopes: ['interviews:read', 'candidates:read', 'candidates:pii:read'] });
  const response = await handlePublicApiRoute(request('/api/v1/interviews?q=asha'), h.context);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, 'INVALID_QUERY');
  assert.equal(h.calls.interviews.length, 0);
});

test('an explicitly incomplete relational projection falls back to the complete tenant workspace', async () => {
  const h = harness({
    workspace: {
      requirements: [{ id: 'legacy-1', recordCode: 'REQ-LEGACY', role: 'Legacy Engineer', status: 'Open', priority: 'High', skills: [], createdAt: '2026-11-27T10:00:00.000Z' }],
      candidates: [], interviews: [], workspaceData: {},
    },
  });
  const response = await handlePublicApiRoute(request('/api/v1/requirements?status=Open'), h.context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data[0].requirementCode, 'REQ-LEGACY');
  assert.equal(body.data[0].title, 'Legacy Engineer');
  assert.equal(body.pagination.total, 1);
  assert.equal(h.reads.includes('workspace'), true);
});

test('registry persistence errors fail closed without compatibility fallback', async () => {
  const h = harness({ registries: { requirements: new Error('private database detail') } });
  const response = await handlePublicApiRoute(request('/api/v1/requirements'), h.context);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error.code, 'REGISTRY_UNAVAILABLE');
  assert.doesNotMatch(body.error.message, /private database detail/);
  assert.equal(h.reads.includes('workspace'), false);
});

test('resource-specific validation rejects invalid dates and unrelated filters before RPC access', async () => {
  const h = harness();
  const invalidDate = await handlePublicApiRoute(request('/api/v1/requirements?due_from=2026-02-31'), h.context);
  assert.equal(invalidDate.status, 400);
  const unrelated = await handlePublicApiRoute(request('/api/v1/candidates?priority=High'), h.context);
  assert.equal(unrelated.status, 400);
  assert.equal(h.calls.requirements.length, 0);
  assert.equal(h.calls.candidates.length, 0);
});

test('role and plan authorization run before normalized registry access', async () => {
  const roleDenied = harness({ role: { ...ownerRole, modules: ['Candidates'] } });
  const roleResponse = await handlePublicApiRoute(request('/api/v1/requirements'), roleDenied.context);
  assert.equal(roleResponse.status, 403);
  assert.equal(roleDenied.calls.requirements.length, 0);

  const planDenied = harness();
  planDenied.stores.readStore = async (key) => {
    planDenied.reads.push(key);
    if (key === 'roles') return [ownerRole];
    if (key === 'settings') return { billing: { enforcementEnabled: true, entitlementOverrides: { features: { requirements: false } } } };
    return null;
  };
  const planResponse = await handlePublicApiRoute(request('/api/v1/requirements'), planDenied.context);
  assert.equal(planResponse.status, 403);
  assert.equal(planDenied.calls.requirements.length, 0);
});
