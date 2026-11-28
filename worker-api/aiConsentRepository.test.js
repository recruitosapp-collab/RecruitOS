import test from 'node:test'
import assert from 'node:assert/strict'
import { createAiCreditReservationRepository } from './aiCreditRepository.js'

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
const subjectRef = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const auditReference = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

function repository(reply, calls = []) {
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init, body: JSON.parse(init.body) })
    return { ok: true, status: 200, json: async () => reply }
  }
  return { client: createAiCreditReservationRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'server-only-test-key',
    tenantId,
    fetchImpl,
  }), calls }
}

test('reads tenant and candidate consent without returning evidence references', async () => {
  const { client, calls } = repository({
    tenant: { status: 'granted', consentVersion: 'v1' },
    candidate: { subjectRef, status: 'withdrawn', consentVersion: 'v1' },
  })
  const result = await client.readConsent({ actorId: 'owner-1', subjectRef })
  assert.equal(result.tenant.status, 'granted')
  assert.equal(result.candidate.status, 'withdrawn')
  assert.equal(calls[0].body.p_tenant_id, tenantId)
  assert.equal(calls[0].body.p_subject_ref, subjectRef)
  assert.equal(JSON.stringify(result).includes('evidenceRef'), false)
})

test('writes tenant-bound consent with request hashes and idempotency', async () => {
  const { client, calls } = repository({
    allowed: true, duplicate: false, scope: 'candidate', subjectRef, status: 'granted',
    consentVersion: 'v1', auditReference, recordedAt: '2026-11-28T07:00:00Z',
  })
  const result = await client.setConsent({
    actorId: 'owner-1', scope: 'candidate', subjectRef, action: 'grant',
    consentVersion: 'v1', evidenceRef: 'CONSENT-DOC-123',
    evidenceRefHash: 'a'.repeat(64), idempotencyKey: 'consent-key-1234', requestHash: 'b'.repeat(64),
  })
  assert.equal(result.allowed, true)
  assert.equal(calls[0].body.p_tenant_id, tenantId)
  assert.equal(calls[0].body.p_subject_ref, subjectRef)
  assert.equal(calls[0].body.p_evidence_ref_hash, 'a'.repeat(64))
  assert.equal(calls[0].body.p_request_hash, 'b'.repeat(64))
  assert.equal(calls[0].url.endsWith('/rpc/recruitos_set_ai_processing_consent'), true)
})

test('rejects invalid candidate references and evidence hashes before RPC', async () => {
  const { client, calls } = repository({})
  await assert.rejects(() => client.setConsent({
    actorId: 'owner-1', scope: 'candidate', subjectRef: 'candidate-1', action: 'grant',
    consentVersion: 'v1', evidenceRef: 'CONSENT-DOC-123',
    evidenceRefHash: 'a'.repeat(64), idempotencyKey: 'consent-key-1234', requestHash: 'b'.repeat(64),
  }), /invalid/i)
  await assert.rejects(() => client.setConsent({
    actorId: 'owner-1', scope: 'tenant', subjectRef: null, action: 'grant',
    consentVersion: 'v1', evidenceRef: 'CONSENT-DOC-123',
    evidenceRefHash: 'not-a-hash', idempotencyKey: 'consent-key-1234', requestHash: 'b'.repeat(64),
  }), /invalid/i)
  assert.equal(calls.length, 0)
})

test('rejects malformed consent RPC responses rather than assuming a grant', async () => {
  const { client } = repository({
    allowed: true, duplicate: false, scope: 'tenant', subjectRef: null, status: 'withdrawn',
    consentVersion: 'v1', auditReference, recordedAt: '2026-11-28T07:00:00Z',
  })
  await assert.rejects(() => client.setConsent({
    actorId: 'owner-1', scope: 'tenant', subjectRef: null, action: 'grant',
    consentVersion: 'v1', evidenceRef: 'CONSENT-DOC-123',
    evidenceRefHash: 'a'.repeat(64), idempotencyKey: 'consent-key-1234', requestHash: 'b'.repeat(64),
  }), /invalid result/i)
})
