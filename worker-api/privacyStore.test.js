import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrivacyRepository } from './privacyStore.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const requestId = '1f2d0b4a-5e9a-4c6d-9d0b-8c9a4e0a1234';
const eventId = '2f2d0b4a-5e9a-4c6d-9d0b-8c9a4e0a1234';
const baseRequest = {
  id: requestId, tenantId, subjectRef: 'candidate:CND-00001', requesterRef: 'candidate:CND-00001',
  requesterType: 'data_subject', requestType: 'access', channel: 'portal',
  requestedCategories: ['profile'], policyVersion: 'policy-v1', privacyNoticeVersion: 'notice-v1',
  status: 'received', verificationStatus: 'pending', receivedAt: '2026-11-28T00:00:00.000Z',
  dueAt: null, createdAt: '2026-11-28T00:00:00.000Z', updatedAt: '2026-11-28T00:00:00.000Z',
  events: [{ id: eventId, type: 'request_received', at: '2026-11-28T00:00:00.000Z', actorId: 'actor-1', changedFields: ['status'] }],
};

function response(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}

test('pins every privacy RPC to the configured tenant and keeps the service key server-side', async () => {
  const calls = [];
  const repository = createPrivacyRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'server-only-test-secret',
    tenantId,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init });
      return response({ saved: true, duplicate: false, request: baseRequest });
    },
  });
  const created = await repository.createRequest({ request: baseRequest, idempotencyKey: 'privacy-test-key-0001', requestHash: 'a'.repeat(64) });
  assert.equal(calls[0].url.endsWith('/rest/v1/rpc/recruitos_privacy_create_request'), true);
  assert.equal(JSON.parse(calls[0].init.body).p_tenant_id, tenantId);
  assert.equal(JSON.parse(calls[0].init.body).p_idempotency_key, 'privacy-test-key-0001');
  assert.equal(JSON.parse(calls[0].init.body).p_request_hash, 'a'.repeat(64));
  assert.equal(created.duplicate, false);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer server-only-test-secret');
  assert.equal(JSON.stringify(calls[0].init.body).includes('SUPABASE_SECRET_KEY'), false);
});

test('rejects cross-tenant request payloads before issuing an RPC', async () => {
  let calls = 0;
  const repository = createPrivacyRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co', serviceRoleKey: 'secret', tenantId,
    fetchImpl: async () => { calls++; return response(baseRequest); },
  });
  await assert.rejects(() => repository.createRequest({ request: { ...baseRequest, tenantId: '00000000-0000-4000-8000-000000000001' }, idempotencyKey: 'privacy-test-key-0001', requestHash: 'a'.repeat(64) }), /outside the configured tenant/i);
  assert.equal(calls, 0);
});

test('validates list filters and complete bounded results', async () => {
  let args;
  const repository = createPrivacyRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co', serviceRoleKey: 'secret', tenantId,
    fetchImpl: async (_url, init) => { args = JSON.parse(init.body); return response({ items: [baseRequest], total: 1 }); },
  });
  const page = await repository.listRequests({ status: 'received', requestType: 'access', limit: 25, offset: 0 });
  assert.equal(page.total, 1);
  assert.equal(page.items.length, 1);
  assert.equal(args.p_tenant_id, tenantId);
  assert.equal(args.p_limit, 25);
  assert.equal(args.p_offset, 0);
  await assert.rejects(() => repository.listRequests({ limit: 51 }), /query is invalid/i);
});

test('returns null only for a missing request and rejects mismatched IDs', async () => {
  const repository = createPrivacyRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co', serviceRoleKey: 'secret', tenantId,
    fetchImpl: async () => response(baseRequest),
  });
  await assert.rejects(() => repository.getRequest('00000000-0000-4000-8000-000000000001'), /unexpected ID/i);
});

test('requires one appended event and sends the expected timestamp/count for optimistic concurrency', async () => {
  const nextEvent = { id: '3f2d0b4a-5e9a-4c6d-9d0b-8c9a4e0a1234', type: 'identity_verified', at: '2026-11-28T00:01:00.000Z', actorId: 'actor-1', changedFields: ['verificationStatus'] };
  const nextRequest = { ...baseRequest, verificationStatus: 'verified', updatedAt: nextEvent.at, events: [...baseRequest.events, nextEvent] };
  let args;
  const repository = createPrivacyRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co', serviceRoleKey: 'secret', tenantId,
    fetchImpl: async (_url, init) => {
      args = JSON.parse(init.body);
      return response({ saved: true, duplicate: false, request: nextRequest });
    },
  });
  const result = await repository.transitionRequest({
    requestId, expectedUpdatedAt: baseRequest.updatedAt, expectedEventCount: 1,
    request: nextRequest, appendedEvents: [nextEvent],
  });
  assert.equal(result.saved, true);
  assert.equal(args.p_expected_event_count, 1);
  assert.equal(args.p_expected_updated_at, baseRequest.updatedAt);
  assert.equal(args.p_events.length, 1);
});

test('rejects an invalid Supabase origin before creating a repository', () => {
  assert.throws(() => createPrivacyRepository({
    supabaseUrl: 'http://recruitos-staging.supabase.co', serviceRoleKey: 'secret', tenantId,
    fetchImpl: async () => response(baseRequest),
  }), /HTTPS project origin/i);
});


test('returns the original request on an exact idempotent retry', async () => {
  const existing = { ...baseRequest, id: '4f2d0b4a-5e9a-4c6d-9d0b-8c9a4e0a1234' };
  const repository = createPrivacyRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co', serviceRoleKey: 'secret', tenantId,
    fetchImpl: async () => response({ saved: true, duplicate: true, request: existing }),
  });
  const result = await repository.createRequest({ request: baseRequest, idempotencyKey: 'privacy-test-key-0001', requestHash: 'a'.repeat(64) });
  assert.equal(result.duplicate, true);
  assert.equal(result.request.id, existing.id);
});

test('rejects reuse of an idempotency key with different content', async () => {
  const repository = createPrivacyRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co', serviceRoleKey: 'secret', tenantId,
    fetchImpl: async () => response({ message: 'idempotency key conflict' }, 409),
  });
  await assert.rejects(
    () => repository.createRequest({ request: baseRequest, idempotencyKey: 'privacy-test-key-0001', requestHash: 'a'.repeat(64) }),
    (error) => error.status === 409,
  );
});
