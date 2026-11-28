const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function projectOrigin(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

async function readJson(response, label) {
  try { return await response.json(); } catch { throw new Error(label + ' returned an invalid response.'); }
}

/** RPC-only tenant-scoped persistence for resumable data migration jobs. */
export function createDataMigrationRepository({
  supabaseUrl,
  serviceRoleKey,
  tenantId,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
} = {}) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  const tenant = String(tenantId || '').trim().toLowerCase();
  if (!secret) throw new Error('RecruitOS Supabase service key is required.');
  if (!UUID_PATTERN.test(tenant)) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS data migration fetch implementation is unavailable.');

  async function request(path, init = {}) {
    const response = await fetchImpl(new URL(path, origin), {
      ...init,
      headers: {
        apikey: secret,
        Authorization: 'Bearer ' + secret,
        Accept: 'application/json',
        ...init.headers,
      },
    });
    if (!response.ok) {
      const status = Number(response.status) || 502;
      const error = new Error('RecruitOS data migration persistence failed (HTTP ' + status + ').');
      error.status = status;
      throw error;
    }
    return response;
  }

  async function rpc(name, body) {
    const response = await request('/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return await readJson(response, 'RecruitOS data migration RPC');
  }

  return Object.freeze({
    tenantId: tenant,

    async createJob(input) {
      return await rpc('recruitos_create_data_migration_job', {
        p_tenant_id: tenant,
        p_actor_user_id: String(input.actorUserId),
        p_operation: input.operation,
        p_format: input.format,
        p_entity_type: input.entityType || null,
        p_source_system: input.sourceSystem || 'generic',
        p_idempotency_key: input.idempotencyKey,
        p_request_hash: input.requestHash,
        p_mapping: input.mapping || {},
        p_options: input.options || {},
      });
    },

    async getJob(jobId) {
      if (!UUID_PATTERN.test(String(jobId || ''))) return null;
      return await rpc('recruitos_get_data_migration_job', { p_tenant_id: tenant, p_job_id: jobId });
    },

    async listJobs(limit = 25) {
      const result = await rpc('recruitos_list_data_migration_jobs', { p_tenant_id: tenant, p_limit: limit });
      if (!Array.isArray(result)) throw new Error('RecruitOS data migration job list is invalid.');
      return result;
    },

    async listEvents(jobId, limit = 100) {
      if (!UUID_PATTERN.test(String(jobId || ''))) throw new Error('RecruitOS data migration job ID is invalid.');
      const result = await rpc('recruitos_read_data_migration_job_events', { p_tenant_id: tenant, p_job_id: jobId, p_limit: limit });
      if (!Array.isArray(result)) throw new Error('RecruitOS data migration audit history is invalid.');
      return result;
    },

    async appendChunk(jobId, kind, index, checksum, payload) {
      return await rpc('recruitos_append_data_migration_chunk', {
        p_tenant_id: tenant,
        p_job_id: jobId,
        p_chunk_kind: kind,
        p_chunk_index: index,
        p_checksum: checksum,
        p_payload: payload,
      });
    },

    async readChunks(jobId, kind, afterIndex = -1, limit = 100) {
      const result = await rpc('recruitos_read_data_migration_chunks', {
        p_tenant_id: tenant,
        p_job_id: jobId,
        p_chunk_kind: kind,
        p_after_index: afterIndex,
        p_limit: limit,
      });
      if (!Array.isArray(result)) throw new Error('RecruitOS data migration chunks are invalid.');
      return result;
    },

    async updateJob(jobId, actorUserId, status, progress = null, errorReport = null, result = null, eventType = 'job_updated') {
      return await rpc('recruitos_update_data_migration_job', {
        p_tenant_id: tenant,
        p_job_id: jobId,
        p_actor_user_id: String(actorUserId),
        p_status: status,
        p_progress: progress,
        p_error_report: errorReport,
        p_result: result,
        p_event_type: eventType,
      });
    },

    async readStoreSnapshot(storeKey) {
      if (!['workspace', 'documents', 'audit-events'].includes(storeKey)) throw new Error('Unsupported data migration store.');
      const url = new URL('/rest/v1/workspace_stores', origin);
      url.searchParams.set('select', 'tenant_id,store_key,payload,updated_at');
      url.searchParams.set('tenant_id', 'eq.' + tenant);
      url.searchParams.set('store_key', 'eq.' + storeKey);
      url.searchParams.set('limit', '1');
      const response = await request(url.pathname + url.search, { method: 'GET' });
      const rows = await readJson(response, 'RecruitOS workspace store');
      if (!Array.isArray(rows) || rows.length > 1) throw new Error('RecruitOS workspace store returned an unexpected result.');
      const row = rows[0] || null;
      if (row && (String(row.tenant_id).toLowerCase() !== tenant || row.store_key !== storeKey)) {
        throw new Error('RecruitOS workspace store escaped tenant scope.');
      }
      return { payload: row?.payload ?? null, updatedAt: row?.updated_at ?? null };
    },

    async applyImport(jobId, actorUserId, snapshots, workspace, documents, auditEvents, result) {
      try {
        return await rpc('recruitos_apply_data_migration_import', {
          p_tenant_id: tenant,
          p_job_id: jobId,
          p_actor_user_id: String(actorUserId),
          p_expected_workspace_updated_at: snapshots.workspace.updatedAt,
          p_expected_documents_updated_at: snapshots.documents.updatedAt,
          p_expected_audit_updated_at: snapshots.audit.updatedAt,
          p_workspace: workspace,
          p_documents: documents,
          p_audit_events: auditEvents,
          p_result: result,
        });
      } catch (error) {
        if (error.status === 400) { error.status = 409; error.code = 'DATA_MIGRATION_CONCURRENT_MODIFICATION'; }
        throw error;
      }
    },
  });
}
