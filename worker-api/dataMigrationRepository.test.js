import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createDataMigrationRepository, purgeExpiredDataMigrationPayloads } from './dataMigrationRepository.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const actorId = '00000000-0000-4000-8000-000000000002';
const encryptionKey = Buffer.alloc(32, 7).toString('base64');
const sourceChecksum = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

function repository(fetchImpl, overrides = {}) {
  return createDataMigrationRepository({
    supabaseUrl: 'https://example.supabase.co',
    serviceRoleKey: 'server-only',
    tenantId,
    encryptionKey,
    fetchImpl,
    cryptoImpl: webcrypto,
    ...overrides,
  });
}

function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}';
}

async function checksum(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = new Uint8Array(await webcrypto.subtle.digest('SHA-256', bytes));
  return [...digest].map((part) => part.toString(16).padStart(2, '0')).join('');
}

test('repository requires a valid tenant, server credential and 32-byte AES key', () => {
  assert.throws(() => createDataMigrationRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: '', tenantId, encryptionKey }), /service key/);
  assert.throws(() => createDataMigrationRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: 'server', tenantId: 'other', encryptionKey }), /tenant ID/);
  assert.throws(() => createDataMigrationRepository({ supabaseUrl: 'http://example.supabase.co', serviceRoleKey: 'server', tenantId, encryptionKey }), /HTTPS/);
});

test('repository rejects an invalid encryption key before any chunk reaches persistence', async () => {
  let calls = 0;
  const repo = repository(async () => { calls += 1; return Response.json({}); }, { encryptionKey: 'not-a-key' });
  await assert.rejects(() => repo.appendChunk('00000000-0000-4000-8000-000000000001', 'source', 0, sourceChecksum, { base64: 'YWJj' }), /32-byte key/);
  assert.equal(calls, 0);
});

test('job and chunk persistence use tenant RPCs and AES-GCM encrypt source bytes at rest', async () => {
  const calls = [];
  let encryptedPayload;
  const fetchImpl = async (url, init) => {
    const parsed = new URL(url);
    const body = init?.body ? JSON.parse(init.body) : null;
    calls.push({ url: parsed, init, body });
    if (parsed.pathname.endsWith('recruitos_append_data_migration_chunk_authorized')) {
      encryptedPayload = body.p_payload;
      return Response.json({ stored: true, duplicate: false, chunkIndex: 0 });
    }
    if (parsed.pathname.endsWith('recruitos_read_data_migration_chunks_authorized')) {
      return Response.json([{ chunkIndex: 0, checksum: sourceChecksum, payload: encryptedPayload }]);
    }
    return Response.json({ id: '00000000-0000-4000-8000-000000000001', tenant_id: tenantId, status: 'created' });
  };
  const repo = repository(fetchImpl);
  await repo.createJob({
    actorUserId: actorId, operation: 'import', format: 'csv', entityType: 'candidates',
    sourceSystem: 'generic', idempotencyKey: 'migration-12345678', requestHash: 'a'.repeat(64), mapping: {}, options: {},
  });
  await repo.appendChunk('00000000-0000-4000-8000-000000000001', 'source', 0, sourceChecksum, { base64: 'YWJj' }, actorId);
  assert.equal(calls[0].url.pathname, '/rest/v1/rpc/recruitos_create_data_migration_job_authorized');
  assert.equal(calls[0].body.p_tenant_id, tenantId);
  assert.equal(calls[0].body.p_actor_user_id, actorId);
  assert.equal(calls[1].url.pathname, '/rest/v1/rpc/recruitos_append_data_migration_chunk_authorized');
  assert.equal(calls[1].body.p_tenant_id, tenantId);
  assert.equal(calls[1].body.p_actor_user_id, actorId);
  assert.equal(calls[1].init.headers.Authorization, 'Bearer server-only');
  assert.equal(encryptedPayload.encryptionVersion, 2);
  assert.equal(encryptedPayload.algorithm, 'AES-256-GCM');
  assert.notEqual(encryptedPayload.ciphertext, 'YWJj');
  const chunks = await repo.readChunks('00000000-0000-4000-8000-000000000001', 'source', -1, 100, actorId);
  assert.deepEqual(chunks[0].payload, { base64: 'YWJj' });
});

test('preview JSON chunks are encrypted and checksum-verified after decryption', async () => {
  const items = [{ entityType: 'candidates', record: { id: 'candidate-1', name: 'Asha' } }];
  const digest = await checksum(canonicalJson(items));
  let encryptedPayload;
  const fetchImpl = async (url, init) => {
    const path = new URL(url).pathname;
    if (path.endsWith('recruitos_append_data_migration_chunk_authorized')) {
      encryptedPayload = JSON.parse(init.body).p_payload;
      return Response.json({ stored: true });
    }
    if (path.endsWith('recruitos_read_data_migration_chunks_authorized')) {
      return Response.json([{ chunkIndex: 0, checksum: digest, payload: encryptedPayload }]);
    }
    return Response.json({});
  };
  const repo = repository(fetchImpl);
  await repo.appendChunk('00000000-0000-4000-8000-000000000001', 'preview', 0, digest, { items }, actorId);
  assert.equal(encryptedPayload.encoding, 'json');
  const chunks = await repo.readChunks('00000000-0000-4000-8000-000000000001', 'preview', -1, 100, actorId);
  assert.deepEqual(chunks[0].payload, { items });
});

test('chunk retry uses the plaintext checksum for idempotency despite a fresh AES-GCM nonce', async () => {
  const payloads = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    payloads.push(body.p_payload);
    return Response.json({ stored: payloads.length === 1, duplicate: payloads.length > 1, chunkIndex: 0 });
  };
  const repo = repository(fetchImpl);
  const first = await repo.appendChunk('00000000-0000-4000-8000-000000000001', 'source', 0, sourceChecksum, { base64: 'YWJj' }, actorId);
  const second = await repo.appendChunk('00000000-0000-4000-8000-000000000001', 'source', 0, sourceChecksum, { base64: 'YWJj' }, actorId);
  assert.equal(first.stored, true);
  assert.equal(second.duplicate, true);
  assert.notEqual(payloads[0].iv, payloads[1].iv);
});

test('repository rejects plaintext checksum mismatch before persistence', async () => {
  let calls = 0;
  const repo = repository(async () => { calls += 1; return Response.json({}); });
  await assert.rejects(() => repo.appendChunk('00000000-0000-4000-8000-000000000001', 'source', 0, '0'.repeat(64), { base64: 'YWJj' }), /checksum/);
  assert.equal(calls, 0);
});

test('tampered ciphertext fails authenticated decryption and checksum verification', async () => {
  let encryptedPayload;
  const fetchImpl = async (url, init) => {
    const path = new URL(url).pathname;
    if (path.endsWith('recruitos_append_data_migration_chunk_authorized')) {
      encryptedPayload = JSON.parse(init.body).p_payload;
      return Response.json({ stored: true });
    }
    if (path.endsWith('recruitos_read_data_migration_chunks_authorized')) {
      const tampered = { ...encryptedPayload, ciphertext: encryptedPayload.ciphertext.slice(0, -4) + 'AAAA' };
      return Response.json([{ chunkIndex: 0, checksum: sourceChecksum, payload: tampered }]);
    }
    return Response.json({});
  };
  const repo = repository(fetchImpl);
  await repo.appendChunk('00000000-0000-4000-8000-000000000001', 'source', 0, sourceChecksum, { base64: 'YWJj' }, actorId);
  await assert.rejects(() => repo.readChunks('00000000-0000-4000-8000-000000000001', 'source', -1, 100, actorId), /authenticated decryption/);
});

test('workspace snapshots are read through a tenant-scoped RPC, not direct table REST', async () => {
  let call;
  const fetchImpl = async (url, init) => {
    call = { url: new URL(url), body: JSON.parse(init.body) };
    return Response.json({ payload: { candidates: [] }, updatedAt: '2026-11-28T00:00:00Z' });
  };
  const repo = repository(fetchImpl);
  const snapshot = await repo.readStoreSnapshot('workspace', actorId);
  assert.equal(call.url.pathname, '/rest/v1/rpc/recruitos_read_data_migration_store_snapshot_authorized');
  assert.equal(call.body.p_tenant_id, tenantId);
  assert.equal(call.body.p_actor_user_id, actorId);
  assert.equal(call.body.p_store_key, 'workspace');
  assert.deepEqual(snapshot, { payload: { candidates: [] }, updatedAt: '2026-11-28T00:00:00Z' });
  await assert.rejects(() => repo.readStoreSnapshot('users'), /Unsupported/);
});

test('job event reads remain tenant-scoped RPC calls', async () => {
  let call;
  const fetchImpl = async (url, init) => {
    call = { url: new URL(url), body: JSON.parse(init.body) };
    return Response.json([]);
  };
  const repo = repository(fetchImpl);
  const events = await repo.listEvents('00000000-0000-4000-8000-000000000001', 50, actorId);
  assert.deepEqual(events, []);
  assert.equal(call.url.pathname, '/rest/v1/rpc/recruitos_read_data_migration_job_events_authorized');
  assert.equal(call.body.p_tenant_id, tenantId);
  assert.equal(call.body.p_actor_user_id, actorId);
});

test('commit reconciliation uses a tenant-scoped serialized RPC and returns the authoritative job state', async () => {
  const jobId = '00000000-0000-4000-8000-000000000001';
  const job = { id: jobId, tenant_id: tenantId, operation: 'import', status: 'previewed' };
  let call;
  const repo = repository(async (url, init) => {
    call = { url: new URL(url), body: JSON.parse(init.body) };
    return Response.json({ settled: true, job });
  });
  const result = await repo.reconcileImportCommit(jobId, actorId);
  assert.equal(call.url.pathname, '/rest/v1/rpc/recruitos_reconcile_data_migration_import_authorized');
  assert.deepEqual(call.body, { p_tenant_id: tenantId, p_actor_user_id: actorId, p_job_id: jobId });
  assert.deepEqual(result, { settled: true, job });
});

test('commit reconciliation rejects invalid job IDs before persistence', async () => {
  let calls = 0;
  const repo = repository(async () => { calls += 1; return Response.json({ settled: true, job: null }); });
  await assert.rejects(() => repo.reconcileImportCommit('not-a-uuid'), /job ID is invalid/);
  assert.equal(calls, 0);
});

test('commit reconciliation fails closed on malformed RPC responses', async () => {
  const repo = repository(async () => Response.json({ settled: 'yes', job: null }));
  await assert.rejects(
    () => repo.reconcileImportCommit('00000000-0000-4000-8000-000000000001', actorId),
    /reconciliation response is invalid/,
  );
});

test('retention cleanup calls only the privileged payload-purge RPC', async () => {
  let call;
  const result = await purgeExpiredDataMigrationPayloads({
    supabaseUrl: 'https://example.supabase.co',
    serviceRoleKey: 'server-only',
    fetchImpl: async (url, init) => {
      call = { url: new URL(url), body: JSON.parse(init.body) };
      return Response.json({ deletedChunks: 12, expiredJobs: 4 });
    },
    limit: 50,
  });
  assert.equal(call.url.pathname, '/rest/v1/rpc/recruitos_purge_expired_data_migration_payloads');
  assert.deepEqual(call.body, { p_limit: 50 });
  assert.deepEqual(result, { deletedChunks: 12, expiredJobs: 4 });
});


test('tenant-derived encryption keys prevent another tenant from decrypting copied chunk ciphertext', async () => {
  let encryptedPayload;
  const repoA = repository(async (url, init) => {
    const path = new URL(url).pathname;
    if (path.endsWith('recruitos_append_data_migration_chunk_authorized')) {
      encryptedPayload = JSON.parse(init.body).p_payload;
      return Response.json({ stored: true });
    }
    return Response.json({});
  });
  await repoA.appendChunk('00000000-0000-4000-8000-000000000001', 'source', 0, sourceChecksum, { base64: 'YWJj' }, actorId);

  const otherTenant = 'e0f9f9aa-c0c4-4e50-9c1f-c9f20f1a30c2';
  const repoB = repository(async (url) => {
    if (new URL(url).pathname.endsWith('recruitos_read_data_migration_chunks_authorized')) {
      return Response.json([{ chunkIndex: 0, checksum: sourceChecksum, payload: encryptedPayload }]);
    }
    return Response.json({});
  }, { tenantId: otherTenant });
  await assert.rejects(() => repoB.readChunks('00000000-0000-4000-8000-000000000001', 'source', -1, 100, actorId), /authenticated decryption/);
});


test('validation error report chunks are encrypted and checksum-verified on paginated readback', async () => {
  const items = [
    { row: 1, entityType: 'candidates', field: 'password', message: 'Protected field is not allowed.' },
    { row: 2, entityType: 'candidates', field: 'candidateId', message: 'Related record was not found.' },
  ];
  const digest = await checksum(canonicalJson(items));
  let encryptedPayload;
  const fetchImpl = async (url, init) => {
    const path = new URL(url).pathname;
    if (path.endsWith('recruitos_append_data_migration_chunk_authorized')) {
      encryptedPayload = JSON.parse(init.body).p_payload;
      return Response.json({ stored: true, duplicate: false, chunkIndex: 0 });
    }
    if (path.endsWith('recruitos_read_data_migration_chunks_authorized')) {
      return Response.json([{ chunkIndex: 0, checksum: digest, payload: encryptedPayload }]);
    }
    return Response.json({});
  };
  const repo = repository(fetchImpl);
  await repo.appendChunk('00000000-0000-4000-8000-000000000001', 'errors', 0, digest, { items }, actorId);
  assert.equal(encryptedPayload.encoding, 'json');
  assert.notEqual(encryptedPayload.ciphertext, JSON.stringify(items));
  const chunks = await repo.readChunks('00000000-0000-4000-8000-000000000001', 'errors', -1, 1, actorId);
  assert.deepEqual(chunks[0].payload, { items });
});

test('private attachment manifests are encrypted and checksum-verified for resumable storage writes', async () => {
  const jobId = '00000000-0000-4000-8000-000000000001';
  const items = [{
    documentId: 'document-1',
    fileKey: '00000000-0000-4000-8000-000000000099',
    checksum: 'a'.repeat(64),
  }];
  const digest = await checksum(canonicalJson(items));
  let encryptedPayload;
  const repo = repository(async (url, init) => {
    const path = new URL(url).pathname;
    if (path.endsWith('recruitos_append_data_migration_chunk_authorized')) {
      encryptedPayload = JSON.parse(init.body).p_payload;
      return Response.json({ stored: true, duplicate: false, chunkIndex: 0 });
    }
    if (path.endsWith('recruitos_read_data_migration_chunks_authorized')) {
      return Response.json([{ chunkIndex: 0, checksum: digest, payload: encryptedPayload }]);
    }
    return Response.json({});
  });
  await repo.appendChunk(jobId, 'attachments', 0, digest, { items }, actorId);
  assert.equal(encryptedPayload.encoding, 'json');
  assert.notEqual(encryptedPayload.ciphertext, JSON.stringify(items));
  const chunks = await repo.readChunks(jobId, 'attachments', -1, 10, actorId);
  assert.deepEqual(chunks[0].payload, { items });
});

test('AES-GCM chunk authentication binds tenant, job, kind, index, checksum and encoding', async () => {
  const jobId = '00000000-0000-4000-8000-000000000001';
  let encryptedPayload;
  const writer = repository(async (url, init) => {
    if (new URL(url).pathname.endsWith('recruitos_append_data_migration_chunk_authorized')) {
      encryptedPayload = JSON.parse(init.body).p_payload;
      return Response.json({ stored: true });
    }
    return Response.json({});
  });
  await writer.appendChunk(jobId, 'source', 0, sourceChecksum, { base64: 'YWJj' }, actorId);

  const otherTenant = 'e0f9f9aa-c0c4-4e50-9c1f-c9f20f1a30c2';
  const mismatches = [
    { tenantId, jobId: '00000000-0000-4000-8000-000000000002', kind: 'source', index: 0, checksum: sourceChecksum },
    { tenantId, jobId, kind: 'artifact', index: 0, checksum: sourceChecksum },
    { tenantId, jobId, kind: 'attachments', index: 0, checksum: sourceChecksum },
    { tenantId, jobId, kind: 'source', index: 1, checksum: sourceChecksum },
    { tenantId, jobId, kind: 'source', index: 0, checksum: '0'.repeat(64) },
    { tenantId: otherTenant, jobId, kind: 'source', index: 0, checksum: sourceChecksum },
  ];
  for (const mismatch of mismatches) {
    const reader = repository(async (url) => {
      if (new URL(url).pathname.endsWith('recruitos_read_data_migration_chunks_authorized')) {
        return Response.json([{ chunkIndex: mismatch.index, checksum: mismatch.checksum, payload: encryptedPayload }]);
      }
      return Response.json({});
    }, { tenantId: mismatch.tenantId });
    await assert.rejects(
      () => reader.readChunks(mismatch.jobId, mismatch.kind, -1, 100, actorId),
      /authenticated decryption/,
      'must reject changed ' + JSON.stringify(mismatch),
    );
  }
});

test('repository rejects invalid chunk authentication context before persistence', async () => {
  let calls = 0;
  const repo = repository(async () => { calls += 1; return Response.json({}); });
  await assert.rejects(
    () => repo.appendChunk('not-a-uuid', 'source', 0, sourceChecksum, { base64: 'YWJj' }),
    /authentication context/,
  );
  await assert.rejects(
    () => repo.appendChunk('00000000-0000-4000-8000-000000000001', 'source', 1000, sourceChecksum, { base64: 'YWJj' }),
    /authentication context/,
  );
  assert.equal(calls, 0);
});

test('assertOwner requires a true repository-pinned integration-owner verification result', async () => {
  const actorId = '00000000-0000-4000-8000-000000000002';
  let call;
  const repo = repository(async (url, init) => {
    call = { url: new URL(url), method: init.method, body: JSON.parse(init.body) };
    return new Response('true', { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  assert.equal(await repo.assertOwner(actorId), true);
  assert.equal(call.url.pathname, '/rest/v1/rpc/recruitos_verify_integration_owner');
  assert.equal(call.method, 'POST');
  assert.deepEqual(call.body, { p_tenant_id: tenantId, p_actor_id: actorId });
});

test('assertOwner rejects a false owner-verification result', async () => {
  const repo = repository(async () => new Response('false', {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  }));
  await assert.rejects(
    () => repo.assertOwner('00000000-0000-4000-8000-000000000002'),
    (error) => error.status === 403,
  );
});

test('assertOwner rejects malformed actor IDs before making a database request', async () => {
  let calls = 0;
  const repo = repository(async () => { calls += 1; return new Response(null, { status: 204 }); });
  await assert.rejects(
    () => repo.assertOwner('not-a-uuid'),
    (error) => error.status === 403,
  );
  assert.equal(calls, 0);
});

test('assertOwner propagates database membership rejection for route-level 403 handling', async () => {
  const repo = repository(async () => new Response(JSON.stringify({ code: '42501' }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  }));
  await assert.rejects(
    () => repo.assertOwner('00000000-0000-4000-8000-000000000002'),
    (error) => error.status === 400,
  );
});



test('customer-facing repository operations require an authenticated owner UUID before any RPC', async () => {
  let calls = 0;
  const repo = repository(async () => { calls += 1; return Response.json({}); });
  const jobId = '00000000-0000-4000-8000-000000000001';
  await assert.rejects(() => repo.getJob(jobId), (error) => error.status === 403);
  await assert.rejects(() => repo.listJobs(25), (error) => error.status === 403);
  await assert.rejects(() => repo.listEvents(jobId, 25), (error) => error.status === 403);
  await assert.rejects(() => repo.readStoreSnapshot('workspace'), (error) => error.status === 403);
  await assert.rejects(() => repo.reconcileImportCommit(jobId), (error) => error.status === 403);
  assert.equal(calls, 0);
});

test('job read, list, update and import commit use only actor-authorized RPCs', async () => {
  const jobId = '00000000-0000-4000-8000-000000000001';
  const calls = [];
  const repo = repository(async (url, init) => {
    const path = new URL(url).pathname;
    const body = JSON.parse(init.body);
    calls.push({ path, body });
    return path.endsWith('recruitos_list_data_migration_jobs_authorized')
      ? Response.json([])
      : Response.json({ id: jobId, tenant_id: tenantId, status: 'completed' });
  });
  await repo.getJob(jobId, actorId);
  await repo.listJobs(10, actorId);
  await repo.updateJob(jobId, actorId, 'cancelled', {}, [], {}, 'job_cancelled');
  await repo.applyImport(jobId, actorId, {
    workspace: { updatedAt: 'workspace-v1' },
    documents: { updatedAt: 'documents-v1' },
    audit: { updatedAt: 'audit-v1' },
  }, { candidates: [] }, [], [], { totalImported: 0 });
  assert.deepEqual(calls.map((call) => call.path.split('/').pop()), [
    'recruitos_get_data_migration_job_authorized',
    'recruitos_list_data_migration_jobs_authorized',
    'recruitos_update_data_migration_job_authorized',
    'recruitos_apply_data_migration_import_authorized',
  ]);
  assert.ok(calls.every((call) => call.body.p_tenant_id === tenantId && call.body.p_actor_user_id === actorId));
});
