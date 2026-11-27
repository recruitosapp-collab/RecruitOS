import { buildCandidateWorkflowPayload } from '../server/candidateRegistryPersistence.js'
import { normalizeCandidateRegistryPage } from '../server/candidateRegistryQuery.js'

const STORE_KEYS = new Set([
  'users',
  'workspace',
  'documents',
  'roles',
  'sessions',
  'audit-events',
  'settings',
]);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeProjectUrl(value) {
  let url;
  try {
    url = new URL(String(value || '').trim());
  } catch {
    throw new Error('RecruitOS Supabase URL is invalid.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

function validateStoreKey(storeKey) {
  if (!STORE_KEYS.has(storeKey)) throw new Error('Unknown RecruitOS persistence store.');
}

async function assertSuccessful(response) {
  if (!response?.ok) {
    throw new Error(`RecruitOS cloud store request failed (HTTP ${Number(response?.status) || 502}).`);
  }
}

/**
 * Worker-native, tenant-scoped access to RecruitOS workspace_stores.
 * The service-role key stays inside this server-side closure and is never
 * returned, logged, or copied into client-visible response data.
 */
export function createTenantStoreRepository({
  supabaseUrl,
  serviceRoleKey,
  tenantId,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
}) {
  const projectUrl = normalizeProjectUrl(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  if (!secret) throw new Error('RecruitOS Supabase service key is required.');
  if (!UUID_PATTERN.test(String(tenantId || '').trim())) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS cloud store fetch implementation is unavailable.');

  async function request(path, init) {
    const response = await fetchImpl(new URL(path, projectUrl), {
      ...init,
      headers: {
        apikey: secret,
        Authorization: `Bearer ${secret}`,
        Accept: 'application/json',
        ...init?.headers,
      },
    });
    await assertSuccessful(response);
    return response;
  }

  return Object.freeze({
    async readStore(storeKey) {
      validateStoreKey(storeKey);
      const url = new URL('/rest/v1/workspace_stores', projectUrl);
      url.searchParams.set('select', 'payload');
      url.searchParams.set('tenant_id', `eq.${tenantId}`);
      url.searchParams.set('store_key', `eq.${storeKey}`);
      const response = await request(url.pathname + url.search, { method: 'GET' });
      let rows;
      try {
        rows = await response.json();
      } catch {
        throw new Error('RecruitOS cloud store returned an invalid response.');
      }
      if (!Array.isArray(rows) || rows.length > 1) throw new Error('RecruitOS cloud store returned an unexpected result.');
      return rows[0]?.payload ?? null;
    },


    async bootstrapOwner(user) {
      if (!user || typeof user !== 'object' || Array.isArray(user)) throw new Error('RecruitOS owner account is invalid.');
      const response = await request('/rest/v1/rpc/recruitos_bootstrap_workspace_owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenantId, p_user: user }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS owner bootstrap returned an invalid response.'); }
      if (!result || typeof result !== 'object' || typeof result.created !== 'boolean' || !Array.isArray(result.users)) {
        throw new Error('RecruitOS owner bootstrap returned an unexpected result.');
      }
      return { created: result.created, reason: result.reason || null, users: result.users };
    },


    async replaceUsers(expectedUsers, users) {
      if (!Array.isArray(expectedUsers) || !Array.isArray(users)) throw new Error('RecruitOS user collections must be arrays.');
      const response = await request('/rest/v1/rpc/recruitos_replace_workspace_users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenantId, p_expected_users: expectedUsers, p_users: users }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS user update returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS user update returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null };
    },


    async recordCandidatePipeline({
      expectedWorkspace, workspace, auditEvents, submissions = [], pipelineEvents = [],
      candidateRows = [], candidateSkills = [], candidateEmployments = [],
      candidateEducation = [], candidateEvents = [],
    }) {
      const payload = buildCandidateWorkflowPayload({
        tenantId, expectedWorkspace, workspace, auditEvents, submissions, pipelineEvents,
        candidateRows, candidateSkills, candidateEmployments, candidateEducation, candidateEvents,
      });
      const response = await request('/rest/v1/rpc/recruitos_record_candidate_workflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS candidate workflow RPC returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS candidate workflow RPC returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null, duplicate: result.duplicate === true };
    },

    async listCandidateRegistry(query) {
      if (!query || typeof query !== 'object'
        || !Number.isInteger(query.page) || query.page < 1
        || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
        || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
        || String(query.query || '').length > 120) {
        throw new Error('RecruitOS candidate registry query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_list_candidate_registry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenantId,
          p_query: String(query.query || ''),
          p_status: query.status || null,
          p_recruiter_id: query.recruiterId || null,
          p_vendor_id: query.vendorId || null,
          p_limit: query.pageSize,
          p_offset: query.offset,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS candidate registry returned an invalid response.'); }
      return normalizeCandidateRegistryPage(result, query);
    },

    async writeStore(storeKey, payload) {
      validateStoreKey(storeKey);
      const url = new URL('/rest/v1/workspace_stores', projectUrl);
      url.searchParams.set('on_conflict', 'tenant_id,store_key');
      const body = JSON.stringify([{
        tenant_id: tenantId,
        store_key: storeKey,
        payload,
        updated_at: now().toISOString(),
      }]);
      await request(url.pathname + url.search, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body,
      });
    },
  });
}

export { STORE_KEYS };
