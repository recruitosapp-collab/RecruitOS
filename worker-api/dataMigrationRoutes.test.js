import test from 'node:test';
import assert from 'node:assert/strict';
import { handleDataMigrationRoute } from './dataMigrationRoutes.js';
import { serializeXlsx } from './dataMigrationFormats.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const jobId = '00000000-0000-4000-8000-000000000001';

function harness({ owner = true, membershipOwner = true, ownerAssertionAvailable = true, isPreview = false, workspace = null, documents = [] } = {}) {
  const jobs = new Map();
  const chunks = new Map();
  const filesWritten = [];
  const filesRemoved = [];
  const storePayloads = {
    workspace: workspace || { clients: [], requirements: [], candidates: [], submissions: [], interviews: [], workspaceData: {} },
    documents,
    'audit-events': [],
  };
  const user = { id: '00000000-0000-4000-8000-000000000002', name: 'Workspace Owner', active: true, isOwner: owner };
  let ownerAssertionCalls = 0;
  const actorCalls = [];
  function assertActor(method, actorUserId) {
    actorCalls.push({ method, actorUserId });
    if (actorUserId !== user.id) throw Object.assign(new Error('Authenticated owner actor is required for every migration RPC.'), { status: 403 });
  }
  const repository = {
    tenantId,
    async assertOwner(actorId) {
      ownerAssertionCalls += 1;
      if (!ownerAssertionAvailable) throw Object.assign(new Error('Owner membership RPC unavailable.'), { status: 503 });
      if (!membershipOwner || actorId !== user.id) throw Object.assign(new Error('Active workspace owner membership is required.'), { status: 400 });
      return true;
    },
    async createJob(input) {
      assertActor('createJob', input.actorUserId);
      const existing = [...jobs.values()].find((item) => item.idempotency_key === input.idempotencyKey);
      if (existing) {
        if (existing.request_hash !== input.requestHash) {
          throw Object.assign(new Error('Idempotency key was already used for a different data migration request.'), { status: 409 });
        }
        return { ...existing, created: false };
      }
      const job = {
        id: jobId, tenant_id: tenantId, actor_user_id: input.actorUserId,
        operation: input.operation, format: input.format, entity_type: input.entityType,
        source_system: input.sourceSystem, status: 'created', mapping: input.mapping,
        options: input.options, idempotency_key: input.idempotencyKey, request_hash: input.requestHash,
        progress: {}, error_report: [], result: {},
        expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(), created_at: new Date().toISOString(),
      };
      jobs.set(jobId, job);
      return job;
    },
    async getJob(id, actorUserId) { assertActor('getJob', actorUserId); return jobs.get(id) || null; },
    async reconcileImportCommit(id, actorUserId) { assertActor('reconcileImportCommit', actorUserId); return { settled: true, job: jobs.get(id) || null }; },
    async listJobs(limit, actorUserId) { assertActor('listJobs', actorUserId); return [...jobs.values()].slice(0, limit || 25); },
    async listEvents(id, limit, actorUserId) { assertActor('listEvents', actorUserId); return []; },
    async appendChunk(id, kind, index, checksum, payload, actorUserId) {
      assertActor('appendChunk', actorUserId);
      const key = id + ':' + kind + ':' + index;
      const existing = chunks.get(key);
      if (existing) {
        if (existing.checksum !== checksum) throw new Error('Chunk conflict.');
        return { stored: false, duplicate: true, chunkIndex: index };
      }
      chunks.set(key, { chunkIndex: index, checksum, payload });
      const job = jobs.get(id);
      if (kind === 'source') {
        job.status = 'uploading';
        job.progress = { ...job.progress, sourceChunks: (job.progress.sourceChunks || 0) + 1 };
      } else if (kind === 'artifact') {
        job.progress = { ...job.progress, artifactChunks: (job.progress.artifactChunks || 0) + 1 };
      } else if (kind === 'attachments') {
        job.progress = { ...job.progress, attachmentChunks: (job.progress.attachmentChunks || 0) + 1 };
      } else if (kind === 'errors') {
        job.progress = { ...job.progress, errorChunks: (job.progress.errorChunks || 0) + 1 };
      }
      return { stored: true, duplicate: false, chunkIndex: index };
    },
    async readChunks(id, kind, after = -1, limit = 100, actorUserId) {
      assertActor('readChunks', actorUserId);
      return [...chunks.entries()].filter(([key, item]) => key.startsWith(id + ':' + kind + ':') && item.chunkIndex > after)
        .map(([, item]) => item).sort((a, b) => a.chunkIndex - b.chunkIndex).slice(0, limit);
    },
    async updateJob(id, actorId, status, progress, errors, result) {
      assertActor('updateJob', actorId);
      const job = jobs.get(id);
      job.status = status;
      if (progress) job.progress = progress;
      if (errors) job.error_report = errors;
      if (result) job.result = result;
      return job;
    },
    async readStoreSnapshot(key, actorUserId) {
      assertActor('readStoreSnapshot', actorUserId);
      return { payload: storePayloads[key] ?? null, updatedAt: key + '-version-1' };
    },
    async applyImport(id, actorId, snapshots, workspaceValue, documentsValue, auditValue, result) {
      assertActor('applyImport', actorId);
      storePayloads.workspace = workspaceValue;
      storePayloads.documents = documentsValue;
      storePayloads['audit-events'] = auditValue;
      const job = jobs.get(id);
      job.status = 'completed';
      job.result = result;
      return { ...job, duplicate: false };
    },
  };
  const deps = {
    tenantId, isPreview, repository,
    sessions: { async get() { return { userId: '00000000-0000-4000-8000-000000000002', expiresAt: Date.now() + 60_000 }; }, async revoke() {} },
    stores: { async readStore(key) { return key === 'users' ? [user] : storePayloads[key] ?? null; } },
    files: {
      async read() { return 'data:text/plain;base64,QQ=='; },
      async write(dataUrl, fileKey) {
        filesWritten.push({ dataUrl, fileKey });
        return { privateFile: true, privateFileKey: fileKey || '00000000-0000-4000-8000-000000000099', fileSize: 1, mimeType: 'text/plain' };
      },
      async remove(fileKey) { filesRemoved.push(fileKey); return { deleted: true }; },
    },
    backupIntegrity: { async sign() { return { signature: 'test-signature' }; }, async verify() { return true; } },
  };
  return { deps, repository, jobs, chunks, storePayloads, actorCalls, filesWritten, filesRemoved, get ownerAssertionCalls() { return ownerAssertionCalls; } };
}

function request(path, method = 'GET', body = undefined, extraHeaders = {}) {
  return new Request('https://recruitos.test' + path, {
    method,
    headers: {
      cookie: 'recruitos_session=test-session',
      origin: 'https://recruitos.test',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...extraHeaders,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}


test('data migration requires an active owner membership even when the legacy owner snapshot remains true', async () => {
  const h = harness({ owner: true, membershipOwner: false });
  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs'),
    h.deps,
  );
  assert.equal(response.status, 403);
  assert.equal(h.ownerAssertionCalls, 1);
  assert.equal(h.jobs.size, 0);
});

test('data migration fails closed when active owner membership verification is unavailable', async () => {
  const h = harness({ owner: true, ownerAssertionAvailable: false });
  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs'),
    h.deps,
  );
  assert.equal(response.status, 503);
  assert.equal(h.ownerAssertionCalls, 1);
  assert.equal(h.jobs.size, 0);
});

async function createImportJob(h, format = 'csv', entityType = 'candidates', options = {}, sourceSystem = 'generic', mapping = {}) {
  const placeholderManifest = {
    totalBytes: 1, chunkCount: 1, chunkSha256s: ['a'.repeat(64)], sha256: 'a'.repeat(64),
  };
  const response = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs', 'POST', {
    operation: 'import', format, entityType, sourceSystem, mapping,
    options: { ...options, sourceManifest: placeholderManifest },
    idempotencyKey: 'import-job-12345678',
  }, { 'idempotency-key': 'import-job-12345678' }), h.deps);
  assert.equal(response.status, 200);
  return (await response.json()).job;
}

async function digest(bytes) {
  const value = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...value].map((part) => part.toString(16).padStart(2, '0')).join('');
}

async function sourceManifest(bytes) {
  const chunkBytes = 256 * 1024;
  const chunkCount = Math.ceil(bytes.length / chunkBytes);
  const chunkSha256s = [];
  for (let index = 0; index < chunkCount; index += 1) {
    chunkSha256s.push(await digest(bytes.slice(index * chunkBytes, Math.min(bytes.length, (index + 1) * chunkBytes))));
  }
  return { totalBytes: bytes.length, chunkCount, chunkSha256s, sha256: await digest(bytes) };
}

async function uploadBytes(h, id, bytes) {
  const manifest = await sourceManifest(bytes);
  const job = h.jobs.get(id);
  job.options = { ...job.options, sourceManifest: manifest };
  const chunkBytes = 256 * 1024;
  const count = manifest.chunkCount;
  for (let index = 0; index < count; index += 1) {
    const part = bytes.slice(index * chunkBytes, Math.min(bytes.length, (index + 1) * chunkBytes));
    const binary = [...part].map((value) => String.fromCharCode(value)).join('');
    const response = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + id + '/chunks', 'POST', {
      chunkIndex: index, contentBase64: btoa(binary), sha256: manifest.chunkSha256s[index],
    }), h.deps);
    assert.ok([200, 201].includes(response.status));
  }
}

async function uploadText(h, id, text) {
  await uploadBytes(h, id, new TextEncoder().encode(text));
}


async function prepareAuthorizedAttachmentImport(h) {
  const job = await createImportJob(h, 'json', null, {
    includeDocuments: true, includeAttachments: true, confirmSensitiveData: true,
  });
  const archive = {
    archiveType: 'recruitos-data-archive', schemaVersion: '1.0.0',
    source: { system: 'RecruitOS', environment: 'production' },
    records: { clients: [], requirements: [], candidates: [], interviews: [] },
    documents: [{ id: 'doc-1', title: 'Resume', privateFile: true, attachmentDataUrl: 'data:text/plain;base64,QQ==' }],
    integrity: { signature: 'test-signature' },
  };
  await uploadText(h, job.id, JSON.stringify(archive));
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps,
  );
  assert.equal(preview.status, 200);
  assert.equal((await preview.json()).summary.errorRows, 0);
  return job;
}

test('import jobs require a bounded immutable source manifest and bind it to idempotency', async () => {
  const h = harness();
  const base = {
    operation: 'import', format: 'csv', entityType: 'candidates', sourceSystem: 'generic',
    mapping: {}, options: {}, idempotencyKey: 'manifest-job-12345678',
  };
  const missing = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs', 'POST', base, { 'idempotency-key': base.idempotencyKey }),
    h.deps,
  );
  assert.equal(missing.status, 400);

  const bytesA = new TextEncoder().encode('id,name,email\ncandidate-1,Asha,asha@example.test\n');
  const manifestA = await sourceManifest(bytesA);
  const firstBody = { ...base, options: { sourceManifest: manifestA } };
  const first = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs', 'POST', firstBody, { 'idempotency-key': base.idempotencyKey }),
    h.deps,
  );
  assert.equal(first.status, 200);
  const repeated = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs', 'POST', firstBody, { 'idempotency-key': base.idempotencyKey }),
    h.deps,
  );
  assert.equal(repeated.status, 200);
  assert.equal((await repeated.json()).idempotent, true);

  const invalidManifestKey = 'invalid-manifest-12345678';
  const invalidManifest = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs', 'POST', {
      ...base,
      idempotencyKey: invalidManifestKey,
      options: { sourceManifest: { ...manifestA, tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' } },
    }, { 'idempotency-key': invalidManifestKey }),
    h.deps,
  );
  assert.equal(invalidManifest.status, 400);

  const bytesB = new TextEncoder().encode('id,name,email\ncandidate-2,Neha,neha@example.test\n');
  const secondBody = { ...base, options: { sourceManifest: await sourceManifest(bytesB) } };
  const second = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs', 'POST', secondBody, { 'idempotency-key': base.idempotencyKey }),
    h.deps,
  );
  assert.equal(second.status, 409);
});

test('source manifest rejects chunk substitution and incomplete uploads remain resumable', async () => {
  const h = harness();
  const job = await createImportJob(h);
  const expected = new TextEncoder().encode('expected file contents');
  h.jobs.get(job.id).options.sourceManifest = await sourceManifest(expected);
  const wrong = new TextEncoder().encode('different file content');
  const wrongBinary = [...wrong].map((value) => String.fromCharCode(value)).join('');
  const rejected = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/chunks', 'POST', {
      chunkIndex: 0, contentBase64: btoa(wrongBinary), sha256: await digest(wrong),
    }),
    h.deps,
  );
  assert.equal(rejected.status, 400);
  assert.equal((await rejected.json()).code, 'DATA_MIGRATION_SOURCE_CHUNK_MISMATCH');

  const multi = harness();
  const multiJob = await createImportJob(multi);
  const large = new Uint8Array(300_000).fill(65);
  const manifest = await sourceManifest(large);
  multi.jobs.get(multiJob.id).options.sourceManifest = manifest;
  const secondPart = large.slice(256 * 1024);
  const secondBinary = [...secondPart].map((value) => String.fromCharCode(value)).join('');
  const outOfOrder = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + multiJob.id + '/chunks', 'POST', {
      chunkIndex: 1, contentBase64: btoa(secondBinary), sha256: manifest.chunkSha256s[1],
    }),
    multi.deps,
  );
  assert.equal(outOfOrder.status, 409);
  assert.equal((await outOfOrder.json()).code, 'DATA_MIGRATION_SOURCE_CHUNK_OUT_OF_ORDER');

  const firstPart = large.slice(0, 256 * 1024);
  const firstBinary = [...firstPart].map((value) => String.fromCharCode(value)).join('');
  const upload = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + multiJob.id + '/chunks', 'POST', {
      chunkIndex: 0, contentBase64: btoa(firstBinary), sha256: manifest.chunkSha256s[0],
    }),
    multi.deps,
  );
  assert.equal(upload.status, 201);
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + multiJob.id + '/preview', 'POST', {}),
    multi.deps,
  );
  assert.equal(preview.status, 409);
  assert.equal((await preview.json()).code, 'DATA_MIGRATION_SOURCE_UPLOAD_INCOMPLETE');
  assert.equal(multi.jobs.get(multiJob.id).status, 'uploading');

  const mismatchHarness = harness();
  const mismatchJob = await createImportJob(mismatchHarness);
  const completeBytes = new TextEncoder().encode('id,name,email\ncandidate-9,Test,test@example.test\n');
  const wrongWholeDigest = await sourceManifest(completeBytes);
  wrongWholeDigest.sha256 = '0'.repeat(64);
  mismatchHarness.jobs.get(mismatchJob.id).options.sourceManifest = wrongWholeDigest;
  const completeBinary = [...completeBytes].map((value) => String.fromCharCode(value)).join('');
  const completeUpload = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + mismatchJob.id + '/chunks', 'POST', {
      chunkIndex: 0, contentBase64: btoa(completeBinary), sha256: wrongWholeDigest.chunkSha256s[0],
    }),
    mismatchHarness.deps,
  );
  assert.equal(completeUpload.status, 201);
  const mismatchedPreview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + mismatchJob.id + '/preview', 'POST', {}),
    mismatchHarness.deps,
  );
  assert.equal(mismatchedPreview.status, 400);
  assert.equal((await mismatchedPreview.json()).code, 'DATA_MIGRATION_SOURCE_FILE_MISMATCH');
  assert.equal(mismatchHarness.jobs.get(mismatchJob.id).status, 'failed');
});

test('data migration routes are owner-only and same-origin for mutations', async () => {
  const nonOwner = harness({ owner: false });
  const denied = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs'), nonOwner.deps);
  assert.equal(denied.status, 403);

  const owner = harness();
  const missingOrigin = new Request('https://recruitos.test/api/integrations/data-migration/jobs', {
    method: 'POST', headers: { cookie: 'recruitos_session=test-session', 'content-type': 'application/json' }, body: '{}',
  });
  const csrf = await handleDataMigrationRoute(missingOrigin, owner.deps);
  assert.equal(csrf.status, 403);
});

test('XLSX relationship validation reports the original worksheet row number', async () => {
  const h = harness();
  const job = await createImportJob(h, 'xlsx', 'submissions');
  await uploadBytes(h, job.id, serializeXlsx([
    { id: 'submission-1', candidateId: 'missing-candidate' },
  ]));
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
    h.deps,
  );
  const body = await preview.json();
  assert.equal(preview.status, 200);
  assert.equal(body.summary.errorRows, 1);
  assert.equal(body.errors[0].row, 2);
  assert.equal(body.errors[0].field, 'candidateId');
});

test('CSV relationship validation preserves physical line numbers after blank rows', async () => {
  const h = harness();
  const job = await createImportJob(h, 'csv', 'submissions');
  await uploadText(h, job.id, 'id,candidateId\r\n\r\nsubmission-1,missing-candidate\r\n');
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
    h.deps,
  );
  const body = await preview.json();
  assert.equal(preview.status, 200);
  assert.equal(body.summary.errorRows, 1);
  assert.equal(body.errors[0].row, 3);
  assert.equal(body.errors[0].field, 'candidateId');
});

test('CSV duplicate samples preserve the original physical source line after blank rows', async () => {
  const h = harness({ workspace: {
    clients: [], requirements: [],
    candidates: [{ id: 'existing-1', name: 'Existing', email: 'asha@example.test' }],
    interviews: [], workspaceData: {},
  } });
  const job = await createImportJob(h, 'csv', 'candidates');
  await uploadText(h, job.id, 'id,name,email\n\nnew-id,Asha Duplicate,asha@example.test\n');
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
    h.deps,
  );
  const body = await preview.json();
  assert.equal(preview.status, 200);
  assert.equal(body.summary.duplicateRows, 1);
  assert.equal(body.summary.duplicateSamples[0].row, 3);
  assert.equal(body.duplicates[0].row, 3);
});

test('CSV import supports preview, duplicate detection and explicit atomic commit', async () => {
  const h = harness();
  const job = await createImportJob(h);
  await uploadText(h, job.id, 'id,name,email\ncandidate-1,Asha Rao,asha@example.test\n');
  const preview = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  assert.equal(preview.status, 200);
  const previewBody = await preview.json();
  assert.equal(previewBody.summary.validRows, 1);
  assert.equal(previewBody.summary.errorRows, 0);

  const commit = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps);
  assert.equal(commit.status, 200);
  assert.equal(h.storePayloads.workspace.candidates.length, 1);
  assert.equal(h.storePayloads.workspace.candidates[0].id, 'candidate-1');
  assert.equal(h.storePayloads['audit-events'].length, 1);
});

test('JSON archive preserves stable nested submission IDs and validates cross-entity relationships', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null);
  const archive = {
    archiveType: 'recruitos-data-archive', schemaVersion: '1.0.0',
    source: { system: 'RecruitOS', environment: 'production' },
    records: {
      clients: [{ id: 'client-1', company: 'Acme' }],
      requirements: [{ id: 'requirement-1', title: 'Engineer', clientId: 'client-1' }],
      candidates: [{ id: 'candidate-1', name: 'Asha', submissions: [{ id: 'submission-1', requirementId: 'requirement-1', clientId: 'client-1' }] }],
      interviews: [{ id: 'interview-1', candidateId: 'candidate-1', requirementId: 'requirement-1', submissionId: 'submission-1' }],
    },
    documents: [], integrity: { signature: 'test-signature' },
  };
  await uploadText(h, job.id, JSON.stringify(archive));
  const preview = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  const body = await preview.json();
  assert.equal(body.summary.errorRows, 0);
  const commit = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps);
  assert.equal(commit.status, 200);
  assert.equal(h.storePayloads.workspace.submissions[0].id, 'submission-1');
  assert.equal(h.storePayloads.workspace.submissions[0].candidateId, 'candidate-1');
  assert.equal(h.storePayloads.workspace.candidates[0].submissions, undefined);
  assert.equal(h.storePayloads.workspace.interviews[0].submissionId, 'submission-1');
});

test('JSON import merges matching top-level and nested submission IDs when populated fields agree', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null);
  const archive = {
    records: {
      requirements: [{ id: 'requirement-1', title: 'Engineer' }],
      candidates: [{
        id: 'candidate-1', name: 'Asha',
        submissions: [{ id: 'submission-1', requirementId: 'requirement-1', stage: 'screening' }],
      }],
      submissions: [{
        id: 'submission-1', candidateId: 'candidate-1', requirementId: 'requirement-1',
      }],
    },
  };
  await uploadText(h, job.id, JSON.stringify(archive));
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
    h.deps,
  );
  const previewBody = await preview.json();
  assert.equal(preview.status, 200);
  assert.equal(previewBody.summary.errorRows, 0);
  assert.equal(previewBody.summary.validRows, 3);
  const commit = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }),
    h.deps,
  );
  assert.equal(commit.status, 200);
  assert.equal(h.storePayloads.workspace.submissions.length, 1);
  assert.equal(h.storePayloads.workspace.submissions[0].id, 'submission-1');
  assert.equal(h.storePayloads.workspace.submissions[0].stage, 'screening');
  assert.equal(h.storePayloads.workspace.submissions[0].candidateId, 'candidate-1');
});

test('JSON import rejects conflicting top-level and nested submission IDs', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null);
  const archive = {
    records: {
      requirements: [{ id: 'requirement-1', title: 'Engineer' }],
      candidates: [{
        id: 'candidate-1', name: 'Asha',
        submissions: [{ id: 'submission-1', requirementId: 'requirement-1', stage: 'screening' }],
      }],
      submissions: [{
        id: 'submission-1', candidateId: 'candidate-1', requirementId: 'requirement-1', stage: 'interview',
      }],
    },
  };
  await uploadText(h, job.id, JSON.stringify(archive));
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
    h.deps,
  );
  const body = await preview.json();
  assert.equal(preview.status, 400);
  assert.match(body.error, /Conflicting duplicate submission ID: submission-1/);
  assert.equal(h.storePayloads.workspace.submissions.length, 0);
  assert.equal([...h.jobs.values()][0].status, 'failed');
});

test('generic ATS external IDs accept hyphens and preserve stable external references', async () => {
  const h = harness();
  const job = await createImportJob(h, 'csv', 'candidates', {}, 'generic-ats');
  await uploadText(h, job.id,
    'Candidate ID,Candidate Name,Email Address\nATS-123,Asha Rao,asha@example.test\n');
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
    h.deps,
  );
  const body = await preview.json();
  assert.equal(preview.status, 200);
  assert.equal(body.summary.validRows, 1);
  assert.equal(body.summary.errorRows, 0);
  const commit = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }),
    h.deps,
  );
  assert.equal(commit.status, 200);
  assert.equal(h.storePayloads.workspace.candidates[0].id, 'ATS-123');
  assert.equal(h.storePayloads.workspace.candidates[0].externalRefs['generic-ats'], 'ATS-123');
});

test('stable and external IDs reject control characters without rejecting ordinary hyphens', async () => {
  const cases = [
    { sourceSystem: 'generic-ats', header: 'Candidate ID,Candidate Name,Email Address', value: 'ATS-\u0001-123', expected: 'external record ID' },
    { sourceSystem: 'generic', header: 'id,name,email', value: 'candidate-\u0001', expected: 'stable record ID' },
  ];
  for (const item of cases) {
    const h = harness();
    const job = await createImportJob(h, 'csv', 'candidates', {}, item.sourceSystem);
    await uploadText(h, job.id, item.header + '\n' + item.value + ',Asha Rao,asha@example.test\n');
    const preview = await handleDataMigrationRoute(
      request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
      h.deps,
    );
    const body = await preview.json();
    assert.equal(preview.status, 200);
    assert.equal(body.summary.validRows, 0);
    assert.equal(body.summary.errorRows, 1);
    assert.match(body.errors[0].message, new RegExp(item.expected));
  }
});

test('CSV preview skips duplicate candidate emails without overwriting existing records', async () => {
  const h = harness({ workspace: {
    clients: [], requirements: [], candidates: [{ id: 'existing-1', name: 'Asha Rao', email: 'asha@example.test' }],
    interviews: [], workspaceData: {},
  } });
  const job = await createImportJob(h);
  await uploadText(h, job.id, 'id,name,email\nnew-id,Asha Duplicate,asha@example.test\n');
  const preview = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  const body = await preview.json();
  assert.equal(body.summary.duplicateRows, 1);
  assert.equal(body.summary.validRows, 0);
  const commit = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps);
  assert.equal(commit.status, 200);
  assert.equal(h.storePayloads.workspace.candidates.length, 1);
});

test('candidate duplicate detection checks phone even when email is different', async () => {
  const h = harness({ workspace: {
    clients: [], requirements: [],
    candidates: [{ id: 'existing-phone', name: 'Existing Candidate', email: 'existing@example.test', phone: '+91 98765-43210' }],
    interviews: [], workspaceData: {},
  } });
  const job = await createImportJob(h);
  await uploadText(h, job.id,
    'id,name,email,phone\nnew-candidate,Asha Rao,asha.new@example.test,919876543210\n');
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
    h.deps,
  );
  const body = await preview.json();
  assert.equal(preview.status, 200);
  assert.equal(body.summary.duplicateRows, 1);
  assert.equal(body.summary.validRows, 0);
});

test('candidate duplicate detection catches phone collisions within one import despite different emails', async () => {
  const h = harness();
  const job = await createImportJob(h);
  await uploadText(h, job.id,
    'id,name,email,phone\nfirst,Asha Rao,asha.one@example.test,+91 98765-43210\nsecond,Asha Rao,asha.two@example.test,919876543210\n');
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
    h.deps,
  );
  const body = await preview.json();
  assert.equal(preview.status, 200);
  assert.equal(body.summary.duplicateRows, 1);
  assert.equal(body.summary.validRows, 1);
  const commit = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }),
    h.deps,
  );
  assert.equal(commit.status, 200);
  assert.equal(h.storePayloads.workspace.candidates.length, 1);
  assert.equal(h.storePayloads.workspace.candidates[0].id, 'first');
});

test('import commit rejects stale previews when workspace or documents change', async () => {
  for (const changedStore of ['workspace', 'documents']) {
    const h = harness();
    const originalRead = h.repository.readStoreSnapshot.bind(h.repository);
    let reads = 0;
    h.repository.readStoreSnapshot = async (key, actorUserId) => {
      const snapshot = await originalRead(key, actorUserId);
      if (key !== changedStore) return snapshot;
      reads += 1;
      return { ...snapshot, updatedAt: changedStore + '-version-' + reads };
    };
    const job = await createImportJob(h);
    await uploadText(h, job.id, 'id,name,email\ncandidate-stale,Asha Rao,asha.stale@example.test\n');
    const preview = await handleDataMigrationRoute(
      request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
      h.deps,
    );
    assert.equal(preview.status, 200, changedStore + ' preview');
    const commit = await handleDataMigrationRoute(
      request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }),
      h.deps,
    );
    assert.equal(commit.status, 409, changedStore + ' stale commit');
    assert.equal((await commit.json()).code, 'DATA_MIGRATION_PREVIEW_STALE');
    assert.equal(h.storePayloads.workspace.candidates.length, 0);
  }
});

test('field mapping rejects reserved record_json metadata targets', async () => {
  const h = harness();
  for (const [index, target] of ['record_json', 'recordJson'].entries()) {
    const idempotencyKey = 'reserved-target-' + index + '-12345678';
    const response = await handleDataMigrationRoute(
      request('/api/integrations/data-migration/jobs', 'POST', {
        operation: 'import',
        format: 'csv',
        entityType: 'candidates',
        sourceSystem: 'generic',
        mapping: { 'Source payload': target },
        options: { sourceManifest: { totalBytes: 1, chunkCount: 1, chunkSha256s: ['a'.repeat(64)], sha256: 'a'.repeat(64) } },
        idempotencyKey,
      }, { 'idempotency-key': idempotencyKey }),
      h.deps,
    );
    assert.equal(response.status, 400, target);
  }
});

test('credential-like source headers and mapped credential targets are validation errors', async () => {
  const h = harness();
  const job = await createImportJob(h);
  await uploadText(h, job.id, 'id,API Key\ncandidate-1,secret-value\n');
  const preview = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  const body = await preview.json();
  assert.equal(body.summary.errorRows, 1);
  assert.equal(h.storePayloads.workspace.candidates.length, 0);
});

test('signed Preview JSON archive cannot be imported into a production Worker', async () => {
  const h = harness({ isPreview: false });
  const job = await createImportJob(h, 'json', null);
  const archive = {
    archiveType: 'recruitos-data-archive', schemaVersion: '1.0.0',
    source: { system: 'RecruitOS', environment: 'preview' },
    records: { clients: [], requirements: [], candidates: [{ id: 'preview-candidate', name: 'Preview' }], interviews: [] },
    documents: [], integrity: { signature: 'test-signature' },
  };
  await uploadText(h, job.id, JSON.stringify(archive));
  const response = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  assert.equal(response.status, 403);
  assert.equal(h.storePayloads.workspace.candidates.length, 0);
});

test('signed Production JSON archive cannot be imported into a Preview Worker', async () => {
  const h = harness({ isPreview: true });
  const job = await createImportJob(h, 'json', null);
  const archive = {
    archiveType: 'recruitos-data-archive', schemaVersion: '1.0.0',
    source: { system: 'RecruitOS', environment: 'production' },
    records: { clients: [], requirements: [], candidates: [{ id: 'production-candidate', name: 'Production' }], interviews: [] },
    documents: [], integrity: { signature: 'test-signature' },
  };
  await uploadText(h, job.id, JSON.stringify(archive));
  const response = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'PRODUCTION_ARCHIVE_TO_PREVIEW_BLOCKED');
  assert.equal(h.storePayloads.workspace.candidates.length, 0);
});

test('JSON export removes protected identifiers and signs provenance without tenant IDs', async () => {
  const h = harness({ workspace: {
    clients: [{ id: 'client-1', company: 'Acme', ownerId: 'recruiter-1', ownerName: 'Asha', metadata: { ownerId: 'private-user-1' } }], requirements: [], interviews: [],
    candidates: [{ id: 'candidate-1', name: 'Asha', passwordHash: 'never-export', sessionToken: 'never-export', serviceRoleKey: 'never-export', supabaseServiceKey: 'never-export', serviceKey: 'never-export', supabaseKey: 'never-export', accessKey: 'never-export', privateKey: 'never-export', privateFileUrl: 'https://private.example/file?token=never-export', signedUrl: 'https://private.example/signed', objectKey: 'tenant/private/file', tenantId, userId: '00000000-0000-4000-8000-000000000002', actorId: '00000000-0000-4000-8000-000000000002', ownerId: '00000000-0000-4000-8000-000000000002', agencyId: 'agency-1', externalAgencyId: 'external-agency-1', organizationId: 'org-1', workspaceId: 'workspace-1', roleId: 'admin', jobRoleId: 'job-role-1', jobRoleKey: 'job-role-sdr', membershipId: 'membership-1', createdBy: '00000000-0000-4000-8000-000000000002', updatedBy: '00000000-0000-4000-8000-000000000002', assignedToUserId: '00000000-0000-4000-8000-000000000002', isOwner: true, permissions: ['admin'], secretaryName: 'Operations', email: 'asha@example.test' }],
    workspaceData: { Recruiters: [{ id: 'recruiter-1', name: 'Asha' }] },
  } });
  const response = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs', 'POST', {
    operation: 'export', format: 'json', sourceSystem: 'RecruitOS', mapping: {}, options: {}, idempotencyKey: 'export-job-12345678',
  }, { 'idempotency-key': 'export-job-12345678' }), h.deps);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.job.status, 'completed');
  const downloaded = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + body.job.id + '/download'), h.deps);
  const chunkBody = await downloaded.json();
  const bytes = Uint8Array.from(atob(chunkBody.chunks[0].payload.base64), (char) => char.charCodeAt(0));
  const archive = JSON.parse(new TextDecoder().decode(bytes));
  assert.equal(archive.source.environment, 'production');
  assert.deepEqual(Object.keys(archive.source).sort(), ['environment','system']);
  assert.equal(archive.records.candidates[0].passwordHash, undefined);
  assert.equal(archive.records.candidates[0].sessionToken, undefined);
  assert.equal(archive.records.candidates[0].serviceRoleKey, undefined);
  assert.equal(archive.records.candidates[0].supabaseServiceKey, undefined);
  assert.equal(archive.records.candidates[0].serviceKey, undefined);
  assert.equal(archive.records.candidates[0].supabaseKey, undefined);
  assert.equal(archive.records.candidates[0].accessKey, undefined);
  assert.equal(archive.records.candidates[0].privateKey, undefined);
  assert.equal(archive.records.candidates[0].privateFileUrl, undefined);
  assert.equal(archive.records.candidates[0].signedUrl, undefined);
  assert.equal(archive.records.candidates[0].objectKey, undefined);
  assert.equal(archive.records.candidates[0].tenantId, undefined);
  assert.equal(archive.records.candidates[0].agencyId, undefined);
  assert.equal(archive.records.candidates[0].organizationId, undefined);
  assert.equal(archive.records.candidates[0].workspaceId, undefined);
  assert.equal(archive.records.candidates[0].roleId, undefined);
  assert.equal(archive.records.candidates[0].jobRoleId, 'job-role-1');
  assert.equal(archive.records.candidates[0].jobRoleKey, 'job-role-sdr');
  assert.equal(archive.records.candidates[0].externalAgencyId, 'external-agency-1');
  assert.equal(archive.records.candidates[0].membershipId, undefined);
  assert.equal(archive.records.candidates[0].userId, undefined);
  assert.equal(archive.records.candidates[0].actorId, undefined);
  assert.equal(archive.records.candidates[0].ownerId, undefined);
  assert.equal(archive.records.candidates[0].createdBy, undefined);
  assert.equal(archive.records.candidates[0].updatedBy, undefined);
  assert.equal(archive.records.candidates[0].assignedToUserId, undefined);
  assert.equal(archive.records.candidates[0].isOwner, undefined);
  assert.equal(archive.records.candidates[0].permissions, undefined);
  assert.equal(archive.records.candidates[0].ownerId, undefined);
  assert.equal(archive.records.clients[0].ownerId, 'recruiter-1');
  assert.equal(archive.records.clients[0].ownerName, 'Asha');
  assert.equal(archive.records.clients[0].metadata.ownerId, undefined);
  assert.equal(archive.records.candidates[0].secretaryName, 'Operations');
  assert.equal(archive.integrity.signature, 'test-signature');
});

test('job audit history is read through the tenant-scoped repository', async () => {
  const h = harness();
  const job = await createImportJob(h);
  h.repository.listEvents = async (id) => [{ id: 'event-1', tenant_id: tenantId, job_id: id, event_type: 'job_created' }];
  const response = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/events'), h.deps);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.events[0].event_type, 'job_created');
});

test('signed CSV round-trip preserves numeric stable IDs and relationship types', async () => {
  const source = harness({ workspace: {
    clients: [{ id: 1, company: 'Acme' }],
    requirements: [{ id: 2, title: 'Engineer', clientId: 1 }],
    candidates: [], interviews: [], workspaceData: {},
  } });
  const exportResponse = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs', 'POST', {
    operation: 'export', format: 'csv', entityType: 'requirements', sourceSystem: 'RecruitOS', mapping: {}, options: {},
    idempotencyKey: 'typed-export-12345678',
  }, { 'idempotency-key': 'typed-export-12345678' }), source.deps);
  const exportBody = await exportResponse.json();
  const download = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + exportBody.job.id + '/download'), source.deps);
  const downloadBody = await download.json();
  const csvBytes = Uint8Array.from(atob(downloadBody.chunks[0].payload.base64), (char) => char.charCodeAt(0));
  const csv = new TextDecoder().decode(csvBytes);

  const target = harness({ workspace: {
    clients: [{ id: 1, company: 'Acme' }],
    requirements: [], candidates: [], interviews: [], workspaceData: {},
  } });
  const importJob = await createImportJob(target, 'csv', 'requirements');
  await uploadText(target, importJob.id, csv);
  const preview = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + importJob.id + '/preview', 'POST', {}), target.deps);
  assert.equal((await preview.json()).summary.errorRows, 0);
  const commit = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + importJob.id + '/commit', 'POST', { confirm: true }), target.deps);
  assert.equal(commit.status, 200);
  assert.equal(typeof target.storePayloads.workspace.requirements[0].id, 'number');
  assert.equal(typeof target.storePayloads.workspace.requirements[0].clientId, 'number');
});

test('private attachment import requires explicit authorization and re-encrypts in target storage', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null, { includeDocuments: true, includeAttachments: true, confirmSensitiveData: true });
  const archive = {
    archiveType: 'recruitos-data-archive', schemaVersion: '1.0.0',
    source: { system: 'RecruitOS', environment: 'production' },
    records: { clients: [], requirements: [], candidates: [], interviews: [] },
    documents: [{ id: 'doc-1', title: 'Resume', privateFile: true, attachmentAvailable: false, attachmentMissing: true, attachmentDataUrl: 'data:text/plain;base64,QQ==' }],
    integrity: { signature: 'test-signature' },
  };
  await uploadText(h, job.id, JSON.stringify(archive));
  const preview = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  assert.equal(preview.status, 200);
  assert.equal((await preview.json()).summary.errorRows, 0);
  const commit = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps);
  assert.equal(commit.status, 200);
  const manifest = h.chunks.get(job.id + ':attachments:0').payload.items[0];
  assert.equal(h.storePayloads.documents[0].privateFileKey, manifest.fileKey);
  assert.equal(h.filesWritten[0].fileKey, manifest.fileKey);
  assert.equal(h.storePayloads.documents[0].attachmentDataUrl, undefined);
  assert.equal(h.storePayloads.documents[0].attachmentAvailable, true);
  assert.equal(h.storePayloads.documents[0].attachmentMissing, undefined);
});

test('attachment manifest is durable before storage write and retries reuse the same private object ID', async () => {
  const h = harness();
  const job = await prepareAuthorizedAttachmentImport(h);
  const originalWrite = h.deps.files.write;
  const attemptedKeys = [];
  const simulatedStorage = new Map();
  let loseFirstResponse = true;
  h.deps.files.write = async (dataUrl, fileKey) => {
    attemptedKeys.push(fileKey);
    simulatedStorage.set(fileKey, dataUrl);
    if (loseFirstResponse) {
      loseFirstResponse = false;
      throw new Error('simulated storage response loss after object acceptance');
    }
    return await originalWrite(dataUrl, fileKey);
  };

  const first = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps,
  );
  assert.equal(first.status, 503);
  const manifest = h.chunks.get(job.id + ':attachments:0').payload.items[0];
  assert.equal(attemptedKeys[0], manifest.fileKey);
  assert.equal(simulatedStorage.get(manifest.fileKey), 'data:text/plain;base64,QQ==');
  assert.equal(h.filesRemoved.length, 0);
  assert.equal(h.jobs.get(job.id).status, 'previewed');

  const second = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps,
  );
  assert.equal(second.status, 200);
  assert.equal(attemptedKeys[1], manifest.fileKey);
  assert.equal(h.storePayloads.documents[0].privateFileKey, manifest.fileKey);
  assert.equal(h.filesRemoved.length, 0);
});

test('import commit reconciles a lost RPC response without deleting committed private files', async () => {
  const h = harness();
  const job = await prepareAuthorizedAttachmentImport(h);
  let removeCalls = 0;
  h.deps.files.remove = async () => { removeCalls += 1; return { deleted: true }; };
  const apply = h.repository.applyImport.bind(h.repository);
  h.repository.applyImport = async (...args) => {
    await apply(...args);
    throw new Error('simulated connection loss after committed transaction');
  };

  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps,
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.recoveredCommitResponse, true);
  assert.equal(body.job.status, 'completed');
  const committedManifest = h.chunks.get(job.id + ':attachments:0').payload.items[0];
  assert.equal(h.storePayloads.documents[0].privateFileKey, committedManifest.fileKey);
  assert.equal(removeCalls, 0);
});

test('import commit preserves staged files when serialized reconciliation is unavailable', async () => {
  const h = harness();
  const job = await prepareAuthorizedAttachmentImport(h);
  let removeCalls = 0;
  h.repository.applyImport = async () => {
    throw new Error('connection reset while awaiting transaction result');
  };
  h.repository.reconcileImportCommit = async () => {
    throw new Error('reconciliation RPC unavailable');
  };
  h.deps.files.remove = async () => { removeCalls += 1; return { deleted: true }; };

  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps,
  );
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.code, 'DATA_MIGRATION_COMMIT_OUTCOME_UNKNOWN');
  assert.equal(body.jobId, job.id);
  assert.equal(body.stagedFileCount, 1);
  assert.equal(removeCalls, 0);
  assert.equal(h.storePayloads.documents.length, 0);
});

test('confirmed rollback retains the durable attachment manifest for same-job retry', async () => {
  const h = harness();
  const job = await prepareAuthorizedAttachmentImport(h);
  let removeCalls = 0;
  h.repository.applyImport = async () => {
    throw Object.assign(new Error('gateway timed out after transaction dispatch'), { status: 502 });
  };
  h.deps.files.remove = async () => { removeCalls += 1; return { deleted: true }; };

  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps,
  );
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.code, 'DATA_MIGRATION_COMMIT_NOT_APPLIED');
  assert.equal(body.jobId, job.id);
  assert.equal(body.observedJobStatus, 'previewed');
  assert.equal(body.attachmentsRetainedForRetry, true);
  assert.equal(removeCalls, 0);
  assert.equal(h.chunks.has(job.id + ':attachments:0'), true);
  assert.equal(h.storePayloads.documents.length, 0);
});

test('import commit retains staged files when serialized reconciliation does not confirm a settled job state', async () => {
  const h = harness();
  const job = await prepareAuthorizedAttachmentImport(h);
  let removeCalls = 0;
  h.repository.applyImport = async () => {
    throw new Error('connection reset while awaiting transaction result');
  };
  h.repository.reconcileImportCommit = async () => ({ settled: false, job: h.jobs.get(job.id) });
  h.deps.files.remove = async () => { removeCalls += 1; return { deleted: true }; };

  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps,
  );
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.code, 'DATA_MIGRATION_COMMIT_OUTCOME_UNKNOWN');
  assert.equal(body.observedJobStatus, 'previewed');
  assert.equal(removeCalls, 0);
  assert.equal(h.storePayloads.documents.length, 0);
});

test('confirmed transaction conflict retains staged attachments until the owner cancels the job', async () => {
  const h = harness();
  const job = await prepareAuthorizedAttachmentImport(h);
  let removeCalls = 0;
  h.repository.applyImport = async () => {
    throw Object.assign(new Error('workspace changed during transaction'), { status: 409 });
  };
  h.deps.files.remove = async () => { removeCalls += 1; return { deleted: true }; };

  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps,
  );
  const body = await response.json();
  assert.equal(response.status, 409);
  assert.equal(body.attachmentsRetainedForRetry, true);
  assert.equal(removeCalls, 0);
  assert.equal(h.storePayloads.documents.length, 0);

  const cancelled = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/cancel', 'POST', {}), h.deps,
  );
  assert.equal(cancelled.status, 200);
  assert.equal((await cancelled.json()).job.status, 'cancelled');
  assert.equal(removeCalls, 1);
});

test('expired import jobs still allow owner cancellation to clean staged private attachments', async () => {
  const h = harness();
  const job = await prepareAuthorizedAttachmentImport(h);
  h.repository.applyImport = async () => {
    throw Object.assign(new Error('workspace changed during transaction'), { status: 409 });
  };

  const conflict = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps,
  );
  assert.equal(conflict.status, 409);
  const manifest = h.chunks.get(job.id + ':attachments:0').payload.items[0];
  assert.ok(manifest.fileKey);

  h.jobs.get(job.id).expires_at = new Date(Date.now() - 1_000).toISOString();
  const expiredRead = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id, 'GET'), h.deps,
  );
  assert.equal(expiredRead.status, 410);
  let removeCalls = 0;
  h.deps.files.remove = async (fileKey) => {
    assert.equal(fileKey, manifest.fileKey);
    removeCalls += 1;
    return removeCalls === 1 ? { deleted: true } : { deleted: false, missing: true, status: 404 };
  };

  const first = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/cancel', 'POST', {}), h.deps,
  );
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.equal(firstBody.jobExpired, true);
  assert.equal(firstBody.attachmentCleanup.removed, 1);
  assert.equal(removeCalls, 1);

  const retry = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/cancel', 'POST', {}), h.deps,
  );
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).jobExpired, true);
  assert.equal(removeCalls, 2);
});

test('cancelled attachment cleanup can be retried after a transient Storage failure', async () => {
  const h = harness();
  const job = await prepareAuthorizedAttachmentImport(h);
  const fileKey = '00000000-0000-4000-8000-000000000099';
  await h.repository.appendChunk(job.id, 'attachments', 0, 'a'.repeat(64), {
    items: [{ documentId: 'document-1', fileKey }],
  }, '00000000-0000-4000-8000-000000000002');
  let removeCalls = 0;
  h.deps.files.remove = async () => {
    removeCalls += 1;
    if (removeCalls === 1) throw Object.assign(new Error('Storage temporarily unavailable'), { status: 503 });
    return { deleted: true };
  };

  const first = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/cancel', 'POST', {}), h.deps,
  );
  assert.equal(first.status, 503);
  assert.equal(h.jobs.get(job.id).status, 'cancelled');

  const second = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/cancel', 'POST', {}), h.deps,
  );
  assert.equal(second.status, 200);
  assert.equal((await second.json()).job.progress.attachmentsCleanedAt !== undefined, true);
  assert.equal(removeCalls, 2);
});

test('authorized JSON export marks included private attachments available', async () => {
  const h = harness({ documents: [{
    id: 'doc-1', title: 'Resume', privateFile: true,
    privateFileKey: '00000000-0000-4000-8000-000000000099',
    mimeType: 'text/plain', fileSize: 1,
  }] });
  const idempotencyKey = 'export-attachment-12345678';
  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs', 'POST', {
      operation: 'export', format: 'json', sourceSystem: 'RecruitOS', mapping: {},
      options: { includeDocuments: true, includeAttachments: true, confirmSensitiveData: true },
      idempotencyKey,
    }, { 'idempotency-key': idempotencyKey }),
    h.deps,
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.job.status, 'completed');
  const chunk = h.chunks.get(jobId + ':artifact:0');
  assert.ok(chunk);
  const binary = atob(chunk.payload.base64);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const archive = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  assert.equal(archive.documents[0].attachmentAvailable, true);
  assert.equal(archive.documents[0].attachmentMissing, false);
  assert.equal(archive.documents[0].attachmentDataUrl, 'data:text/plain;base64,QQ==');
  assert.equal(archive.documents[0].privateFileKey, undefined);
});

test('document attachment export requires explicit authorization', async () => {
  const h = harness({ documents: [{ id: 'doc-1', title: 'Resume', privateFile: true, privateFileKey: '00000000-0000-4000-8000-000000000099', mimeType: 'text/plain' }] });
  const response = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs', 'POST', {
    operation: 'export', format: 'json', sourceSystem: 'RecruitOS', mapping: {},
    options: { includeDocuments: true, includeAttachments: true, confirmSensitiveData: false },
    idempotencyKey: 'export-doc-12345678',
  }, { 'idempotency-key': 'export-doc-12345678' }), h.deps);
  assert.equal(response.status, 400);
});


test('generic ATS adapter maps common headers and preserves external candidate IDs for relationships', async () => {
  const h = harness();
  const job = await createImportJob(h, 'csv', 'candidates', {}, 'generic-ats');
  await uploadText(h, job.id, 'Candidate ID,Candidate Name,Email Address\nATS-C-100,Asha Rao,asha@example.test\n');
  const preview = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  const previewBody = await preview.json();
  assert.equal(previewBody.summary.errorRows, 0);
  assert.equal(previewBody.summary.validRows, 1);
  const commit = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps);
  assert.equal(commit.status, 200);
  assert.equal(h.storePayloads.workspace.candidates[0].id, 'ATS-C-100');
  assert.equal(h.storePayloads.workspace.candidates[0].name, 'Asha Rao');
  assert.equal(h.storePayloads.workspace.candidates[0].email, 'asha@example.test');
  assert.equal(h.storePayloads.workspace.candidates[0].externalRefs['generic-ats'], 'ATS-C-100');
});

test('generic ATS JSON adapter preserves stable IDs and resolves imported relationships', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null, {}, 'generic-ats');
  const archive = {
    records: {
      candidates: [{ externalId: 'ATS-C-1', name: 'Asha' }],
      requirements: [{ externalId: 'ATS-J-1', title: 'Engineer' }],
      interviews: [{ externalId: 'ATS-I-1', candidateId: 'ATS-C-1', requirementId: 'ATS-J-1', status: 'scheduled' }],
    },
  };
  await uploadText(h, job.id, JSON.stringify(archive));
  const preview = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  const previewBody = await preview.json();
  assert.equal(previewBody.summary.errorRows, 0);
  const commit = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps);
  assert.equal(commit.status, 200);
  assert.equal(h.storePayloads.workspace.candidates[0].id, 'ATS-C-1');
  assert.equal(h.storePayloads.workspace.requirements[0].id, 'ATS-J-1');
  assert.equal(h.storePayloads.workspace.interviews[0].candidateId, 'ATS-C-1');
  assert.equal(h.storePayloads.workspace.interviews[0].requirementId, 'ATS-J-1');
});

test('vendor-specific source labels and protected field mappings are rejected', async () => {
  const h = harness();
  const vendor = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs', 'POST', {
    operation: 'import', format: 'csv', entityType: 'candidates', sourceSystem: 'salesforce',
    mapping: {}, options: { sourceManifest: { totalBytes: 1, chunkCount: 1, chunkSha256s: ['a'.repeat(64)], sha256: 'a'.repeat(64) } }, idempotencyKey: 'vendor-job-12345678',
  }, { 'idempotency-key': 'vendor-job-12345678' }), h.deps);
  assert.equal(vendor.status, 400);
  const protectedMapping = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs', 'POST', {
    operation: 'import', format: 'csv', entityType: 'candidates', sourceSystem: 'generic',
    mapping: { 'Tenant': 'tenantId' }, options: { sourceManifest: { totalBytes: 1, chunkCount: 1, chunkSha256s: ['a'.repeat(64)], sha256: 'a'.repeat(64) } }, idempotencyKey: 'protected-job-12345678',
  }, { 'idempotency-key': 'protected-job-12345678' }), h.deps);
  assert.equal(protectedMapping.status, 400);
});

test('header and body idempotency keys must match', async () => {
  const h = harness();
  const response = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs', 'POST', {
    operation: 'import', format: 'csv', entityType: 'candidates', sourceSystem: 'generic',
    mapping: {}, options: { sourceManifest: { totalBytes: 1, chunkCount: 1, chunkSha256s: ['a'.repeat(64)], sha256: 'a'.repeat(64) } }, idempotencyKey: 'body-key-12345678',
  }, { 'idempotency-key': 'header-key-12345678' }), h.deps);
  assert.equal(response.status, 400);
});

test('signed RecruitOS archive provenance rejects tenant identifiers and unsupported source fields', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null);
  const archive = {
    archiveType: 'recruitos-data-archive', schemaVersion: '1.0.0',
    source: { system: 'RecruitOS', tenantId: '00000000-0000-4000-8000-000000000099', environment: 'production' },
    records: { clients: [], requirements: [], candidates: [], interviews: [] },
    documents: [], integrity: { signature: 'test-signature' },
  };
  await uploadText(h, job.id, JSON.stringify(archive));
  const response = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  assert.equal(response.status, 400);
});

test('generic JSON imports cannot smuggle private attachment data URLs', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null, { includeDocuments: true, includeAttachments: true, confirmSensitiveData: true }, 'generic');
  const archive = {
    records: { candidates: [] },
    documents: [{ id: 'external-doc-1', title: 'Resume', attachmentDataUrl: 'data:text/plain;base64,QQ==' }],
  };
  await uploadText(h, job.id, JSON.stringify(archive));
  const response = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  assert.equal(response.status, 400);
});

test('preview chunks are split by encrypted payload byte budget, not only row count', async () => {
  const h = harness();
  const job = await createImportJob(h);
  const rows = Array.from({ length: 180 }, (_, index) => ({
    id: 'candidate-' + index, name: 'Candidate ' + index, notes: 'x'.repeat(1800),
  }));
  await uploadText(h, job.id, 'record_json\n' + rows.map((row) => '"' + JSON.stringify(row).replace(/"/g, '""') + '"').join('\n') + '\n');
  const response = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  assert.equal(response.status, 200);
  const previewChunks = [...h.chunks.entries()].filter(([key]) => key.endsWith(':preview:0') || key.includes(':preview:'));
  assert.ok(previewChunks.length > 1);
  for (const [, chunk] of previewChunks) {
    assert.ok(new TextEncoder().encode(JSON.stringify(chunk.payload)).length < 450_000);
    assert.ok(chunk.payload.items.length <= 100);
  }
});


test('validation errors are stored in encrypted resumable pages and block import commit', async () => {
  const h = harness();
  const job = await createImportJob(h);
  const rows = Array.from({ length: 1001 }, (_, index) => 'Candidate ' + index + ',secret-' + index);
  await uploadText(h, job.id, 'name,password\n' + rows.join('\n') + '\n');
  const preview = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  assert.equal(preview.status, 200);
  const previewBody = await preview.json();
  assert.equal(previewBody.summary.errorRows, 1001);
  assert.equal(previewBody.summary.errorChunks, 3);
  assert.equal(previewBody.job.error_report.length, 20);
  assert.equal(previewBody.job.progress.errorChunks, 3);
  const first = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/errors?after=-1&limit=1'), h.deps);
  const firstBody = await first.json();
  assert.equal(first.status, 200);
  assert.equal(firstBody.errors.length, 500);
  assert.equal(firstBody.done, false);
  assert.equal(firstBody.totalErrors, 1001);
  const second = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/errors?after=0&limit=1'), h.deps);
  const secondBody = await second.json();
  assert.equal(secondBody.errors.length, 500);
  assert.equal(secondBody.nextAfter, 1);
  assert.equal(secondBody.done, false);
  const third = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/errors?after=1&limit=1'), h.deps);
  const thirdBody = await third.json();
  assert.equal(thirdBody.errors.length, 1);
  assert.equal(thirdBody.done, true);
  const commit = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps);
  assert.equal(commit.status, 409);
  assert.equal((await commit.json()).errorCount, 1001);
  assert.equal(h.storePayloads.workspace.candidates.length, 0);
});

test('document metadata is available only through explicitly authorized JSON archives', async () => {
  const h = harness();
  const idempotencyKey = 'document-tabular-12345678';
  const tabular = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs', 'POST', {
    operation: 'export', format: 'csv', entityType: 'documents', sourceSystem: 'generic',
    mapping: {}, options: {}, idempotencyKey,
  }, { 'idempotency-key': idempotencyKey }), h.deps);
  assert.equal(tabular.status, 400);
  const jsonKey = 'document-json-12345678';
  const jsonWithoutConsent = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs', 'POST', {
    operation: 'export', format: 'json', entityType: 'documents', sourceSystem: 'generic',
    mapping: {}, options: {}, idempotencyKey: jsonKey,
  }, { 'idempotency-key': jsonKey }), h.deps);
  assert.equal(jsonWithoutConsent.status, 400);
});

test('relationship validation distinguishes candidate IDs from nested submission IDs', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null);
  const archive = { records: {
    candidates: [{ id: 'candidate-1', name: 'Asha', submissions: [{ id: 'submission-1' }] }],
    interviews: [{ id: 'interview-1', candidateId: 'submission-1', submissionId: 'submission-1' }],
  } };
  await uploadText(h, job.id, JSON.stringify(archive));
  const preview = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  const body = await preview.json();
  assert.equal(preview.status, 200);
  assert.equal(body.summary.errorRows, 1);
  assert.ok(body.errors.some((item) => item.field === 'candidateId'));
  assert.ok(!body.errors.some((item) => item.field === 'submissionId'));
});

test('duplicate candidate name and current company alone do not suppress distinct source records', async () => {
  const h = harness();
  const job = await createImportJob(h);
  await uploadText(h, job.id,
    'id,name,currentCompany,email,phone\n' +
    'candidate-a,Asha Rao,Acme,,\n' +
    'candidate-b,Asha Rao,Acme,,\n');
  const preview = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps);
  const body = await preview.json();
  assert.equal(preview.status, 200);
  assert.equal(body.summary.duplicateRows, 0);
  assert.equal(body.summary.validRows, 2);
});

test('attachment authorization applies only to document records, never candidate fields', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null, { includeDocuments: true, includeAttachments: true, confirmSensitiveData: true });
  const archive = {
    archiveType: 'recruitos-data-archive', schemaVersion: '1.0.0',
    source: { system: 'RecruitOS', environment: 'production' },
    records: {
      clients: [], requirements: [],
      candidates: [{ id: 'candidate-1', name: 'Asha', attachmentDataUrl: 'data:text/plain;base64,QQ==' }],
      interviews: [],
    },
    documents: [],
    integrity: { signature: 'test-signature' },
  };
  await uploadText(h, job.id, JSON.stringify(archive));
  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
    h.deps,
  );
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Sensitive credential\/session or attachment field/);
});


test('JSON import rejects Supabase service keys and access keys in business records', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null);
  await uploadText(h, job.id, JSON.stringify({
    records: { candidates: [{ id: 'candidate-1', supabaseServiceKey: 'never-import', accessKey: 'never-import' }] },
  }));
  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
    h.deps,
  );
  assert.equal(response.status, 400);
  assert.ok((await response.json()).error.includes('Sensitive credential/session or attachment field'));
  assert.deepEqual(h.storePayloads.workspace.candidates, []);
});


test('top-level submissions import with stable candidate, requirement and interview relationships', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null);
  const archive = { records: {
    clients: [{ id: 'client-1', company: 'Acme' }],
    requirements: [{ id: 'requirement-1', title: 'Engineer', clientId: 'client-1' }],
    candidates: [{ id: 'candidate-1', name: 'Asha' }],
    submissions: [{
      id: 'submission-1', candidateId: 'candidate-1', requirementId: 'requirement-1',
      clientId: 'client-1', stage: 'screening', status: 'active',
    }],
    interviews: [{
      id: 'interview-1', candidateId: 'candidate-1', requirementId: 'requirement-1',
      submissionId: 'submission-1', status: 'scheduled',
    }],
  } };
  await uploadText(h, job.id, JSON.stringify(archive));
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps,
  );
  const previewBody = await preview.json();
  assert.equal(preview.status, 200);
  assert.equal(previewBody.summary.errorRows, 0);
  const commit = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps,
  );
  assert.equal(commit.status, 200);
  assert.equal(h.storePayloads.workspace.submissions.length, 1);
  assert.equal(h.storePayloads.workspace.submissions[0].id, 'submission-1');
  assert.equal(h.storePayloads.workspace.submissions[0].candidateId, 'candidate-1');
  assert.equal(h.storePayloads.workspace.interviews[0].submissionId, 'submission-1');
  assert.equal(h.storePayloads.workspace.candidates[0].submissions, undefined);
});

test('generic ATS CSV submission imports retain source IDs and validate candidate/job relationships', async () => {
  const h = harness({ workspace: {
    clients: [], requirements: [{ id: 'requirement-1', title: 'Engineer' }],
    candidates: [{ id: 'candidate-1', name: 'Asha' }], interviews: [], workspaceData: {},
  } });
  const job = await createImportJob(h, 'csv', 'submissions', {}, 'generic-ats');
  await uploadText(h, job.id,
    'Submission ID,Candidate ID,Job ID,Submission Stage,Submission Status\n'
    + 'ATS-S-100,candidate-1,requirement-1,screening,active\n');
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps,
  );
  const previewBody = await preview.json();
  assert.equal(preview.status, 200);
  assert.equal(previewBody.summary.errorRows, 0);
  const commit = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps,
  );
  assert.equal(commit.status, 200);
  assert.equal(h.storePayloads.workspace.submissions[0].id, 'ATS-S-100');
  assert.equal(h.storePayloads.workspace.submissions[0].externalRefs['generic-ats'], 'ATS-S-100');
});

test('JSON export emits one top-level submissions collection and de-duplicates repeated stable IDs', async () => {
  const h = harness({ workspace: {
    clients: [], requirements: [{ id: 'requirement-1', title: 'Engineer' }],
    candidates: [{
      id: 'candidate-1', name: 'Asha',
      submissions: [
        { id: 'submission-1', requirementId: 'requirement-1', stage: 'screening' },
        { id: 'submission-1', requirementId: 'requirement-1', stage: 'screening' },
      ],
    }],
    interviews: [], workspaceData: {},
  } });
  const response = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs', 'POST', {
    operation: 'export', format: 'json', sourceSystem: 'RecruitOS', mapping: {}, options: {},
    idempotencyKey: 'submission-export-12345678',
  }, { 'idempotency-key': 'submission-export-12345678' }), h.deps);
  assert.equal(response.status, 200);
  const body = await response.json();
  const downloaded = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + body.job.id + '/download'), h.deps,
  );
  const chunkBody = await downloaded.json();
  const bytes = Uint8Array.from(atob(chunkBody.chunks[0].payload.base64), (character) => character.charCodeAt(0));
  const archive = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  assert.equal(archive.records.submissions.length, 1);
  assert.equal(archive.records.submissions[0].id, 'submission-1');
  assert.equal(archive.records.submissions[0].candidateId, 'candidate-1');
  assert.equal(archive.records.candidates[0].submissions, undefined);
  assert.equal(archive.recordCounts.submissions, 1);
});

test('JSON export rejects conflicting records that reuse the same submission ID', async () => {
  const h = harness({ workspace: {
    clients: [], requirements: [],
    candidates: [{
      id: 'candidate-1', name: 'Asha',
      submissions: [
        { id: 'submission-1', stage: 'screening' },
        { id: 'submission-1', stage: 'interview' },
      ],
    }],
    interviews: [], workspaceData: {},
  } });
  const response = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs', 'POST', {
    operation: 'export', format: 'json', sourceSystem: 'RecruitOS', mapping: {}, options: {},
    idempotencyKey: 'submission-conflict-12345678',
  }, { 'idempotency-key': 'submission-conflict-12345678' }), h.deps);
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Conflicting duplicate submission ID/);
  assert.equal([...h.jobs.values()][0].status, 'failed');
});


test('JSON archive rejects a nested submission linked to a different parent candidate', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null);
  await uploadText(h, job.id, JSON.stringify({ records: {
    candidates: [{
      id: 'candidate-1', name: 'Asha',
      submissions: [{ id: 'submission-1', candidateId: 'candidate-2' }],
    }],
  } }));
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps,
  );
  const body = await preview.json();
  assert.notEqual(preview.status, 200);
  assert.match(body.error, /does not match its parent candidate/);
  assert.equal(h.storePayloads.workspace.candidates.length, 0);
});


test('client owner and requirement recruiter relationships are validated against recruiter records', async () => {
  const invalid = harness();
  const invalidJob = await createImportJob(invalid, 'json', null);
  await uploadText(invalid, invalidJob.id, JSON.stringify({
    records: {
      clients: [{ id: 'client-1', company: 'Acme', ownerId: 'missing-recruiter' }],
      requirements: [{
        id: 'requirement-1', title: 'Engineer',
        recruiterId: 'missing-recruiter',
        assignedRecruiterId: 'missing-assignee',
        accountManagerId: 'missing-manager',
      }],
      recruiters: [],
    },
  }));
  const invalidPreview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + invalidJob.id + '/preview', 'POST', {}),
    invalid.deps,
  );
  const invalidBody = await invalidPreview.json();
  assert.equal(invalidPreview.status, 200);
  assert.equal(invalidBody.summary.errorRows, 4);
  assert.deepEqual(
    invalidBody.errors.map((item) => item.field).sort(),
    ['accountManagerId', 'assignedRecruiterId', 'ownerId', 'recruiterId'],
  );
  assert.equal(invalid.storePayloads.workspace.clients.length, 0);

  const valid = harness();
  const validJob = await createImportJob(valid, 'json', null);
  await uploadText(valid, validJob.id, JSON.stringify({
    records: {
      recruiters: [{ id: 'recruiter-1', name: 'Asha' }],
      clients: [{ id: 'client-1', company: 'Acme', ownerId: 'recruiter-1', ownerName: 'Asha' }],
      requirements: [{
        id: 'requirement-1', title: 'Engineer',
        recruiterId: 'recruiter-1',
        assignedRecruiterId: 'recruiter-1',
        accountManagerId: 'recruiter-1',
      }],
    },
  }));
  const validPreview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + validJob.id + '/preview', 'POST', {}),
    valid.deps,
  );
  const validBody = await validPreview.json();
  assert.equal(validPreview.status, 200);
  assert.equal(validBody.summary.errorRows, 0);
  const commit = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + validJob.id + '/commit', 'POST', { confirm: true }),
    valid.deps,
  );
  assert.equal(commit.status, 200);
  assert.equal(valid.storePayloads.workspace.clients[0].ownerId, 'recruiter-1');
  assert.equal(valid.storePayloads.workspace.requirements[0].assignedRecruiterId, 'recruiter-1');
  assert.equal(valid.storePayloads.workspace.requirements[0].accountManagerId, 'recruiter-1');
});

test('generic CRM recruiter-owner alias preserves a client-to-recruiter relationship', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null, {}, 'generic-crm');
  await uploadText(h, job.id, JSON.stringify({
    records: {
      clients: [{ externalId: 'CRM-C-1', 'Company Name': 'Acme', 'Recruiter Owner ID': 'CRM-R-1' }],
      recruiters: [{ externalId: 'CRM-R-1', name: 'Asha Rao' }],
    },
  }));
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
    h.deps,
  );
  const previewBody = await preview.json();
  assert.equal(preview.status, 200);
  assert.equal(previewBody.summary.errorRows, 0);
  const commit = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }),
    h.deps,
  );
  assert.equal(commit.status, 200);
  assert.equal(h.storePayloads.workspace.clients[0].id, 'CRM-C-1');
  assert.equal(h.storePayloads.workspace.clients[0].ownerId, 'CRM-R-1');
  assert.equal(h.storePayloads.workspace.workspaceData.Recruiters[0].id, 'CRM-R-1');
});


test('client recruiter-owner exception never permits nested user owner IDs', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null);
  await uploadText(h, job.id, JSON.stringify({
    records: {
      clients: [{
        id: 'client-1',
        company: 'Acme',
        ownerId: 'recruiter-1',
        metadata: { ownerId: 'private-user-1' },
      }],
      recruiters: [{ id: 'recruiter-1', name: 'Asha' }],
    },
  }));
  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
    h.deps,
  );
  const body = await response.json();
  assert.equal(response.status, 400);
  assert.match(body.error, /record\.metadata\.ownerId/);
  assert.equal(h.storePayloads.workspace.clients.length, 0);
});


test('ambiguous CRM Owner ID is not assumed to be a RecruitOS recruiter link', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null, {}, 'generic-crm');
  await uploadText(h, job.id, JSON.stringify({
    records: {
      clients: [{ id: 'client-1', company: 'Acme', 'Owner ID': 'crm-user-1' }],
      recruiters: [{ id: 'recruiter-1', name: 'Asha' }],
    },
  }));
  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
    h.deps,
  );
  const body = await response.json();
  assert.equal(response.status, 400);
  assert.match(body.error, /record\.Owner ID/);
  assert.equal(h.storePayloads.workspace.clients.length, 0);
});


test('custom client recruiter-owner mapping is accepted and preserves the stable relationship', async () => {
  const h = harness({
    workspace: {
      clients: [], requirements: [], candidates: [], interviews: [],
      workspaceData: { Recruiters: [{ id: 'recruiter-1', name: 'Asha Rao' }] },
    },
  });
  const job = await createImportJob(
    h, 'csv', 'clients', {}, 'generic-crm',
    { 'CRM Account Owner': 'ownerId' },
  );
  await uploadText(h, job.id, 'Company Name,CRM Account Owner\nAcme,recruiter-1');
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps,
  );
  const previewBody = await preview.json();
  assert.equal(preview.status, 200);
  assert.equal(previewBody.summary.errorRows, 0);
  const commit = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps,
  );
  assert.equal(commit.status, 200);
  assert.equal(h.storePayloads.workspace.clients[0].ownerId, 'recruiter-1');
});

test('JSON custom owner mapping remains limited to root-level client records', async () => {
  const valid = harness();
  const validJob = await createImportJob(
    valid, 'json', null, {}, 'generic-crm',
    { 'CRM Account Owner': 'ownerId' },
  );
  await uploadText(valid, validJob.id, JSON.stringify({
    records: {
      clients: [{ id: 'client-1', company: 'Acme', 'CRM Account Owner': 'recruiter-1' }],
      recruiters: [{ id: 'recruiter-1', name: 'Asha Rao' }],
    },
  }));
  const validPreview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + validJob.id + '/preview', 'POST', {}), valid.deps,
  );
  assert.equal(validPreview.status, 200);
  assert.equal((await validPreview.json()).summary.errorRows, 0);

  const invalid = harness();
  const invalidJob = await createImportJob(
    invalid, 'json', null, {}, 'generic-crm',
    { 'CRM Account Owner': 'ownerId' },
  );
  await uploadText(invalid, invalidJob.id, JSON.stringify({
    records: {
      candidates: [{ id: 'candidate-1', name: 'Asha Rao', 'CRM Account Owner': 'recruiter-1' }],
      recruiters: [{ id: 'recruiter-1', name: 'Asha Rao' }],
    },
  }));
  const invalidPreview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + invalidJob.id + '/preview', 'POST', {}), invalid.deps,
  );
  assert.equal(invalidPreview.status, 400);
  assert.match((await invalidPreview.json()).error, /cannot be imported without authorization/i);
  assert.equal(invalid.storePayloads.workspace.candidates.length, 0);
});


test('custom client recruiter-owner mapping works in XLSX imports', async () => {
  const h = harness({
    workspace: {
      clients: [], requirements: [], candidates: [], interviews: [],
      workspaceData: { Recruiters: [{ id: 'recruiter-1', name: 'Asha Rao' }] },
    },
  });
  const job = await createImportJob(
    h, 'xlsx', 'clients', {}, 'generic-crm',
    { 'CRM Account Owner': 'ownerId' },
  );
  const bytes = serializeXlsx([
    { 'Company Name': 'Acme', 'CRM Account Owner': 'recruiter-1' },
  ]);
  await uploadBytes(h, job.id, bytes);
  const preview = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}), h.deps,
  );
  const previewBody = await preview.json();
  assert.equal(preview.status, 200);
  assert.equal(previewBody.summary.errorRows, 0);
  const commit = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/commit', 'POST', { confirm: true }), h.deps,
  );
  assert.equal(commit.status, 200);
  assert.equal(h.storePayloads.workspace.clients[0].ownerId, 'recruiter-1');
});

test('nested document attachment payloads are rejected even when top-level attachment export is authorized', async () => {
  const h = harness();
  const job = await createImportJob(h, 'json', null, {
    includeDocuments: true,
    includeAttachments: true,
    confirmSensitiveData: true,
  });
  const archive = {
    archiveType: 'recruitos-data-archive',
    schemaVersion: '1.0.0',
    source: { system: 'RecruitOS', environment: 'production' },
    records: { clients: [], requirements: [], candidates: [], interviews: [] },
    documents: [{
      id: 'doc-nested-attachment',
      title: 'Resume',
      metadata: { attachmentDataUrl: 'data:text/plain;base64,QQ==' },
    }],
    integrity: { signature: 'test-signature' },
  };
  await uploadText(h, job.id, JSON.stringify(archive));

  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id + '/preview', 'POST', {}),
    h.deps,
  );
  const body = await response.json();
  assert.equal(response.status, 400);
  assert.match(body.error, /attachment field/);
  assert.equal(h.storePayloads.documents.length, 0);
});


test('a migration job from another tenant is indistinguishable from a missing job', async () => {
  const h = harness();
  const job = await createImportJob(h);
  h.jobs.get(job.id).tenant_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + job.id),
    h.deps,
  );

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'Data migration job was not found.' });
  assert.deepEqual(h.storePayloads.workspace.candidates, []);
});


test('every Data Migration persistence operation is bound to the authenticated owner actor', async () => {
  const h = harness();
  const listResponse = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs'),
    h.deps,
  );
  assert.equal(listResponse.status, 200);
  const idempotencyKey = 'owner-bound-export-123456';
  const response = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs', 'POST', {
      operation: 'export', format: 'json', sourceSystem: 'RecruitOS', mapping: {}, options: {}, idempotencyKey,
    }, { 'idempotency-key': idempotencyKey }),
    h.deps,
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.job.status, 'completed');
  const download = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + body.job.id + '/download'),
    h.deps,
  );
  assert.equal(download.status, 200);
  const events = await handleDataMigrationRoute(
    request('/api/integrations/data-migration/jobs/' + body.job.id + '/events'),
    h.deps,
  );
  assert.equal(events.status, 200);
  const expected = new Set(['listJobs', 'createJob', 'readStoreSnapshot', 'appendChunk', 'updateJob', 'getJob', 'readChunks', 'listEvents']);
  for (const method of expected) assert.ok(h.actorCalls.some((call) => call.method === method), method + ' must carry the actor');
  assert.ok(h.actorCalls.length >= expected.size);
  assert.ok(h.actorCalls.every((call) => call.actorUserId === '00000000-0000-4000-8000-000000000002'));
});


for (const changedStore of ['workspace', 'documents']) {
  test('JSON export refuses a non-repeatable ' + changedStore + ' snapshot before persisting an artifact', async () => {
    const h = harness({ documents: [{ id: 'document-1', title: 'Resume', relatedTo: 'candidate-1' }] });
    const originalRead = h.repository.readStoreSnapshot.bind(h.repository);
    let reads = 0;
    h.repository.readStoreSnapshot = async (key, actorUserId) => {
      const snapshot = await originalRead(key, actorUserId);
      if (key !== changedStore) return snapshot;
      reads += 1;
      return { ...snapshot, updatedAt: reads === 1 ? changedStore + '-version-1' : changedStore + '-version-2' };
    };
    const idempotencyKey = 'export-snapshot-' + changedStore;
    const response = await handleDataMigrationRoute(request('/api/integrations/data-migration/jobs', 'POST', {
      operation: 'export',
      format: 'json',
      sourceSystem: 'generic',
      mapping: {},
      options: { includeDocuments: changedStore === 'documents' },
      idempotencyKey,
    }, { 'idempotency-key': idempotencyKey }), h.deps);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, 'DATA_MIGRATION_EXPORT_SNAPSHOT_STALE');
    assert.equal(reads, 2);
    assert.equal(h.chunks.size, 0);
    assert.equal([...h.jobs.values()][0].status, 'failed');
  });
}
