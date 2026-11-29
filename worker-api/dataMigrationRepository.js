const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

function normalizeActorUserId(value) {
  const actor = String(value || '').trim().toLowerCase();
  if (!UUID_PATTERN.test(actor)) {
    const error = new Error('Authenticated workspace owner ID is invalid.');
    error.status = 403;
    throw error;
  }
  return actor;
}

function projectOrigin(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

function decodeBase64(value) {
  if (typeof value !== 'string' || !BASE64_PATTERN.test(value)) throw new Error('Migration chunk base64 is invalid.');
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  if (encodeBase64(bytes) !== value) throw new Error('Migration chunk base64 is not canonical.');
  return bytes;
}

function encodeBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map((item) => canonicalJson(item)).join(',') + ']';
  return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}';
}

async function digestHex(bytes, cryptoImpl) {
  const digest = new Uint8Array(await cryptoImpl.subtle.digest('SHA-256', bytes));
  return [...digest].map((value) => value.toString(16).padStart(2, '0')).join('');
}

function decodeEncryptionKey(value) {
  const encoded = String(value || '').trim();
  if (!BASE64_PATTERN.test(encoded)) throw new Error('RecruitOS data migration encryption key must be a base64-encoded 32-byte key.');
  const raw = decodeBase64(encoded);
  if (raw.length !== 32) throw new Error('RecruitOS data migration encryption key must be a base64-encoded 32-byte key.');
  return raw;
}

async function loadEncryptionKey(value, tenantId, cryptoImpl) {
  if (!cryptoImpl?.subtle || typeof cryptoImpl.subtle.importKey !== 'function'
    || typeof cryptoImpl.subtle.deriveKey !== 'function' || typeof cryptoImpl.subtle.encrypt !== 'function'
    || typeof cryptoImpl.subtle.decrypt !== 'function' || typeof cryptoImpl.getRandomValues !== 'function') {
    throw new Error('RecruitOS data migration requires WebCrypto HKDF and AES-GCM.');
  }
  const material = await cryptoImpl.subtle.importKey('raw', decodeEncryptionKey(value), 'HKDF', false, ['deriveKey']);
  return await cryptoImpl.subtle.deriveKey({
    name: 'HKDF',
    hash: 'SHA-256',
    salt: new TextEncoder().encode('recruitos-data-migration:' + tenantId),
    info: new TextEncoder().encode('chunk-encryption:v2'),
  }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function chunkPlaintext(kind, payload) {
  if (kind === 'source' || kind === 'artifact') {
    if (!payload || typeof payload.base64 !== 'string') throw new Error('File migration chunk payload is invalid.');
    return { encoding: 'base64', bytes: decodeBase64(payload.base64) };
  }
  if (kind === 'preview' || kind === 'errors' || kind === 'attachments') {
    if (!payload || !Array.isArray(payload.items)) {
      const label = kind === 'errors' ? 'Validation error' : kind === 'attachments' ? 'Attachment manifest' : 'Preview';
      throw new Error(label + ' migration chunk payload is invalid.');
    }
    return { encoding: 'json', bytes: new TextEncoder().encode(canonicalJson(payload.items)) };
  }
  throw new Error('Unsupported data migration chunk kind.');
}

function chunkAdditionalData(context) {
  const tenantId = String(context?.tenantId || '').trim().toLowerCase();
  const jobId = String(context?.jobId || '').trim().toLowerCase();
  const kind = String(context?.kind || '');
  const index = context?.index;
  const checksum = String(context?.checksum || '').trim().toLowerCase();
  const encoding = String(context?.encoding || '');
  if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(jobId)
    || !['source','preview','artifact','errors','attachments'].includes(kind)
    || !Number.isInteger(index) || index < 0 || index >= 1000
    || !/^[0-9a-f]{64}$/.test(checksum) || !['base64','json'].includes(encoding)) {
    throw new Error('Migration chunk authentication context is invalid.');
  }
  return new TextEncoder().encode(canonicalJson({
    domain: 'recruitos-data-migration-chunk',
    encryptionVersion: 2,
    algorithm: 'AES-256-GCM',
    tenantId,
    jobId,
    kind,
    index,
    checksum,
    encoding,
  }));
}

async function encryptChunk(kind, payload, key, cryptoImpl, context) {
  const plain = chunkPlaintext(kind, payload);
  const iv = cryptoImpl.getRandomValues(new Uint8Array(12));
  const additionalData = chunkAdditionalData({ ...context, kind, encoding: plain.encoding });
  const ciphertext = new Uint8Array(await cryptoImpl.subtle.encrypt(
    { name: 'AES-GCM', iv, tagLength: 128, additionalData }, key, plain.bytes,
  ));
  return {
    encryptionVersion: 2,
    algorithm: 'AES-256-GCM',
    encoding: plain.encoding,
    iv: encodeBase64(iv),
    ciphertext: encodeBase64(ciphertext),
  };
}

async function decryptChunk(kind, encrypted, checksum, key, cryptoImpl, context) {
  if (!encrypted || encrypted.encryptionVersion !== 2 || encrypted.algorithm !== 'AES-256-GCM'
    || !['base64','json'].includes(encrypted.encoding)) {
    throw new Error('Stored data migration chunk is not encrypted with a supported version.');
  }
  let plaintext;
  try {
    const iv = decodeBase64(encrypted.iv);
    const ciphertext = decodeBase64(encrypted.ciphertext);
    if (iv.length !== 12) throw new Error('Invalid AES-GCM IV.');
    const additionalData = chunkAdditionalData({ ...context, kind, checksum, encoding: encrypted.encoding });
    plaintext = new Uint8Array(await cryptoImpl.subtle.decrypt(
      { name: 'AES-GCM', iv, tagLength: 128, additionalData }, key, ciphertext,
    ));
  } catch {
    throw new Error('Stored data migration chunk failed authenticated decryption.');
  }
  let payload;
  let checksumBytes;
  if (kind === 'source' || kind === 'artifact') {
    if (encrypted.encoding !== 'base64') throw new Error('Stored file chunk encoding is invalid.');
    payload = { base64: encodeBase64(plaintext) };
    checksumBytes = plaintext;
  } else if (kind === 'preview' || kind === 'errors' || kind === 'attachments') {
    if (encrypted.encoding !== 'json') throw new Error('Stored JSON chunk encoding is invalid.');
    let items;
    try { items = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext)); }
    catch { throw new Error('Stored JSON chunk is invalid.'); }
    if (!Array.isArray(items)) throw new Error('Stored JSON chunk is not an array.');
    payload = { items };
    checksumBytes = new TextEncoder().encode(canonicalJson(items));
  } else {
    throw new Error('Unsupported data migration chunk kind.');
  }
  if (await digestHex(checksumBytes, cryptoImpl) !== String(checksum || '')) {
    throw new Error('Stored data migration chunk checksum does not match its plaintext.');
  }
  return payload;
}

async function readJson(response, label) {
  try { return await response.json(); } catch { throw new Error(label + ' returned an invalid response.'); }
}

function createRequestClient({ supabaseUrl, serviceRoleKey, fetchImpl = globalThis.fetch }) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  if (!secret) throw new Error('RecruitOS Supabase service key is required.');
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

  return { request, rpc };
}

/** RPC-only tenant-scoped persistence. Source, preview, error-report and export chunks are AES-GCM encrypted before Postgres storage. */
export function createDataMigrationRepository({
  supabaseUrl,
  serviceRoleKey,
  tenantId,
  encryptionKey,
  fetchImpl = globalThis.fetch,
  cryptoImpl = globalThis.crypto,
} = {}) {
  const tenant = String(tenantId || '').trim().toLowerCase();
  if (!UUID_PATTERN.test(tenant)) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  const client = createRequestClient({ supabaseUrl, serviceRoleKey, fetchImpl });
  const keyPromise = loadEncryptionKey(encryptionKey, tenant, cryptoImpl);

  return Object.freeze({
    tenantId: tenant,

    // Reuse the same database owner invariant as Public API key management:
    // active owner membership AND an active owner snapshot in this tenant.
    // The tenant is always pinned by this repository instance, never supplied by the browser.
    async assertOwner(actorUserId) {
      const actor = String(actorUserId || '').trim().toLowerCase();
      if (!UUID_PATTERN.test(actor)) {
        const error = new Error('Active workspace owner membership is required.');
        error.status = 403;
        throw error;
      }
      const response = await client.request('/rest/v1/rpc/recruitos_verify_integration_owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenant, p_actor_id: actor }),
      });
      const verified = await readJson(response, 'RecruitOS integration owner verification');
      if (verified !== true) {
        const error = new Error('Active workspace owner membership is required.');
        error.status = 403;
        throw error;
      }
      return true;
    },

    async createJob(input) {
      const actorUserId = normalizeActorUserId(input.actorUserId);
      return await client.rpc('recruitos_create_data_migration_job_authorized', {
        p_tenant_id: tenant,
        p_actor_user_id: actorUserId,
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

    async getJob(jobId, actorUserId) {
      if (!UUID_PATTERN.test(String(jobId || ''))) return null;
      const actor = normalizeActorUserId(actorUserId);
      return await client.rpc('recruitos_get_data_migration_job_authorized', { p_tenant_id: tenant, p_actor_user_id: actor, p_job_id: jobId });
    },

    async listJobs(limit = 25, actorUserId) {
      const actor = normalizeActorUserId(actorUserId);
      const result = await client.rpc('recruitos_list_data_migration_jobs_authorized', { p_tenant_id: tenant, p_actor_user_id: actor, p_limit: limit });
      if (!Array.isArray(result)) throw new Error('RecruitOS data migration job list is invalid.');
      return result;
    },

    async listEvents(jobId, limit = 100, actorUserId) {
      if (!UUID_PATTERN.test(String(jobId || ''))) throw new Error('RecruitOS data migration job ID is invalid.');
      const actor = normalizeActorUserId(actorUserId);
      const result = await client.rpc('recruitos_read_data_migration_job_events_authorized', { p_tenant_id: tenant, p_actor_user_id: actor, p_job_id: jobId, p_limit: limit });
      if (!Array.isArray(result)) throw new Error('RecruitOS data migration audit history is invalid.');
      return result;
    },

    async appendChunk(jobId, kind, index, checksum, payload, actorUserId) {
      const normalizedJobId = String(jobId || '').trim().toLowerCase();
      const normalizedChecksum = String(checksum || '').trim().toLowerCase();
      if (!UUID_PATTERN.test(normalizedJobId) || !['source','preview','artifact','errors','attachments'].includes(kind)
        || !Number.isInteger(index) || index < 0 || index >= 1000
        || !/^[0-9a-f]{64}$/.test(normalizedChecksum)) {
        throw new Error('Migration chunk authentication context is invalid.');
      }
      const key = await keyPromise;
      const plain = chunkPlaintext(kind, payload);
      if (await digestHex(plain.bytes, cryptoImpl) !== normalizedChecksum) {
        throw new Error('Migration chunk checksum does not match its plaintext.');
      }
      const context = { tenantId: tenant, jobId: normalizedJobId, index, checksum: normalizedChecksum };
      const encrypted = await encryptChunk(kind, payload, key, cryptoImpl, context);
      const actor = normalizeActorUserId(actorUserId);
      return await client.rpc('recruitos_append_data_migration_chunk_authorized', {
        p_tenant_id: tenant,
        p_actor_user_id: actor,
        p_job_id: normalizedJobId,
        p_chunk_kind: kind,
        p_chunk_index: index,
        p_checksum: normalizedChecksum,
        p_payload: encrypted,
      });
    },

    async readChunks(jobId, kind, afterIndex = -1, limit = 100, actorUserId) {
      const normalizedJobId = String(jobId || '').trim().toLowerCase();
      if (!UUID_PATTERN.test(normalizedJobId) || !['source','preview','artifact','errors','attachments'].includes(kind)) {
        throw new Error('Unsupported data migration chunk context.');
      }
      const actor = normalizeActorUserId(actorUserId);
      const result = await client.rpc('recruitos_read_data_migration_chunks_authorized', {
        p_tenant_id: tenant,
        p_actor_user_id: actor,
        p_job_id: normalizedJobId,
        p_chunk_kind: kind,
        p_after_index: afterIndex,
        p_limit: limit,
      });
      if (!Array.isArray(result)) throw new Error('RecruitOS data migration chunks are invalid.');
      const key = await keyPromise;
      return await Promise.all(result.map(async (chunk) => ({
        ...chunk,
        payload: await decryptChunk(kind, chunk.payload, chunk.checksum, key, cryptoImpl, {
          tenantId: tenant, jobId: normalizedJobId, index: chunk.chunkIndex,
        }),
      })));
    },

    async updateJob(jobId, actorUserId, status, progress = null, errorReport = null, result = null, eventType = 'job_updated') {
      const actor = normalizeActorUserId(actorUserId);
      return await client.rpc('recruitos_update_data_migration_job_authorized', {
        p_tenant_id: tenant,
        p_actor_user_id: actor,
        p_job_id: jobId,
        p_status: status,
        p_progress: progress,
        p_error_report: errorReport,
        p_result: result,
        p_event_type: eventType,
      });
    },

    async readStoreSnapshot(storeKey, actorUserId) {
      if (!['workspace', 'documents', 'audit-events'].includes(storeKey)) throw new Error('Unsupported data migration store.');
      const actor = normalizeActorUserId(actorUserId);
      const snapshot = await client.rpc('recruitos_read_data_migration_store_snapshot_authorized', {
        p_tenant_id: tenant,
        p_actor_user_id: actor,
        p_store_key: storeKey,
      });
      if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
        throw new Error('RecruitOS workspace store snapshot is invalid.');
      }
      return { payload: snapshot.payload ?? null, updatedAt: snapshot.updatedAt ?? null };
    },

    async reconcileImportCommit(jobId, actorUserId) {
      const normalizedJobId = String(jobId || '').trim().toLowerCase();
      if (!UUID_PATTERN.test(normalizedJobId)) throw new Error('RecruitOS data migration job ID is invalid.');
      const actor = normalizeActorUserId(actorUserId);
      const result = await client.rpc('recruitos_reconcile_data_migration_import_authorized', {
        p_tenant_id: tenant,
        p_actor_user_id: actor,
        p_job_id: normalizedJobId,
      });
      if (!result || typeof result !== 'object' || Array.isArray(result)
        || typeof result.settled !== 'boolean'
        || (result.job !== null && result.job !== undefined
          && (typeof result.job !== 'object' || Array.isArray(result.job)))) {
        throw new Error('RecruitOS data migration commit reconciliation response is invalid.');
      }
      return { settled: result.settled, job: result.job || null };
    },

    async applyImport(jobId, actorUserId, snapshots, workspace, documents, auditEvents, result) {
      const actor = normalizeActorUserId(actorUserId);
      try {
        return await client.rpc('recruitos_apply_data_migration_import_authorized', {
          p_tenant_id: tenant,
          p_actor_user_id: actor,
          p_job_id: jobId,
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

/** Platform-only retention RPC. It purges expired encrypted payload chunks, never reads or exports tenant records. */
export async function purgeExpiredDataMigrationPayloads({
  supabaseUrl,
  serviceRoleKey,
  fetchImpl = globalThis.fetch,
  limit = 100,
} = {}) {
  const client = createRequestClient({ supabaseUrl, serviceRoleKey, fetchImpl });
  return await client.rpc('recruitos_purge_expired_data_migration_payloads', { p_limit: limit });
}
