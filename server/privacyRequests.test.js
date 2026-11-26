import test from 'node:test'
import assert from 'node:assert/strict'
import { approveErasurePlan, buildAccessExportManifest, buildErasurePlan, createPrivacyRequest, summarizePrivacyRequest, transitionPrivacyRequest } from './privacyRequests.js'

const tenantId = 'tenant-1'
const actor = { id: 'privacy-manager', tenantId, permissions: ['privacy:receive', 'privacy:verify', 'privacy:review', 'privacy:approve', 'privacy:fulfill', 'privacy:manage', 'privacy:manage_hold'], roleId: 'privacy-manager' }
const t0 = '2026-11-26T10:00:00.000Z', t1 = '2026-11-26T10:01:00.000Z', t2 = '2026-11-26T10:02:00.000Z', t3 = '2026-11-26T10:03:00.000Z', t4 = '2026-11-26T10:04:00.000Z'

function request(overrides = {}) {
  return createPrivacyRequest({ id: 'privacy-1', tenantId, subjectRef: 'candidate:123', requesterRef: 'candidate:123', requesterType: 'data_subject', requestType: 'erasure', channel: 'portal', requestedCategories: ['profile', 'resume', 'applications', 'financial_references', 'audit_metadata'], policyVersion: 'policy-v1', privacyNoticeVersion: 'notice-v1', ...overrides }, actor, t0)
}
function reviewed(current) {
  let next = transitionPrivacyRequest(current, { type: 'verify_identity', method: 'existing_account', evidenceRef: 'proof:session-1' }, actor, t1)
  return transitionPrivacyRequest(next, { type: 'start_review' }, actor, t2)
}
function approvedErasure() { return transitionPrivacyRequest(reviewed(request()), { type: 'approve' }, actor, t3) }

test('creates a scoped request without inventing a due date', () => {
  const item = request({ requestType: 'access', requestedCategories: ['profile'] })
  assert.equal(item.status, 'received'); assert.equal(item.verificationStatus, 'pending'); assert.equal(item.dueAt, null); assert.equal(item.events.length, 1)
})
test('requires representative authority evidence and rejects PII fields/reason text', () => {
  assert.throws(() => request({ requesterType: 'authorised_representative' }), /authority evidence/i)
  assert.throws(() => request({ email: 'person@example.test' }), /unsupported request fields/i)
  assert.throws(() => request({ reasonCode: 'candidate wants deletion by phone' }), /unsupported/i)
})
test('validates request category scope and uniqueness', () => {
  assert.throws(() => request({ requestedCategories: ['profile', 'profile'] }), /invalid or duplicated/i)
  assert.throws(() => request({ requestedCategories: ['passwords'] }), /invalid or duplicated/i)
})
test('requires receive permission and matching tenant', () => {
  const input = { tenantId, subjectRef: 'candidate:1', requesterRef: 'candidate:1', requesterType: 'data_subject', requestType: 'access', channel: 'portal', requestedCategories: ['profile'], policyVersion: 'p1', privacyNoticeVersion: 'n1' }
  assert.throws(() => createPrivacyRequest(input, { id: 'reader', tenantId, permissions: [] }, t0), /privacy:receive/)
  assert.throws(() => transitionPrivacyRequest(request(), { type: 'cancel', reasonCode: 'duplicate' }, { id: 'foreign', tenantId: 'tenant-2', isOwner: true }, t1), /another tenant/i)
})
test('identity verification needs a supported method and opaque evidence reference', () => {
  assert.throws(() => transitionPrivacyRequest(request(), { type: 'verify_identity', method: 'unknown', evidenceRef: 'proof:1' }, actor, t1), /supported verification/i)
  assert.throws(() => transitionPrivacyRequest(request(), { type: 'verify_identity', method: 'existing_account', evidenceRef: 'person@example.test' }, actor, t1), /opaque reference/i)
})
test('representative verification must validate authority', () => {
  const item = request({ requesterType: 'authorised_representative', requesterRef: 'representative:1', authorityEvidenceRef: 'authority:1' })
  assert.throws(() => transitionPrivacyRequest(item, { type: 'verify_identity', method: 'existing_account', evidenceRef: 'proof:1' }, actor, t1), /authority evidence must be verified/i)
  const verified = transitionPrivacyRequest(item, { type: 'verify_identity', method: 'signed_authority', evidenceRef: 'authority-proof:1' }, actor, t1)
  assert.equal(verified.verificationStatus, 'verified')
  assert.ok(verified.events.at(-1).changedFields.includes('verificationMethod'))
})
test('failed identity verification rejects the request terminally', () => {
  const item = transitionPrivacyRequest(request(), { type: 'fail_identity', reasonCode: 'identity_not_verified', evidenceRef: 'proof:failed' }, actor, t1)
  assert.equal(item.status, 'rejected'); assert.equal(item.verificationStatus, 'failed')
  assert.throws(() => transitionPrivacyRequest(item, { type: 'verify_identity', method: 'existing_account', evidenceRef: 'proof:retry' }, actor, t2), /terminal/i)
})
test('blocks review and approval before identity verification', () => {
  assert.throws(() => transitionPrivacyRequest(request(), { type: 'start_review' }, actor, t1), /identity must be verified/i)
  assert.throws(() => transitionPrivacyRequest(request(), { type: 'approve' }, actor, t1), /verified requests under review/i)
})
test('supports explicit review, approval and erasure-plan approval before fulfilment', () => {
  let item = approvedErasure()
  const plan = buildErasurePlan(item, [{ recordRef: 'candidate:profile:1', category: 'profile', disposition: 'delete', reasonCode: 'no_longer_required' }], actor, t4)
  item = approveErasurePlan(item, plan, actor, '2026-11-26T10:05:00.000Z')
  assert.equal(item.erasurePlanRef, plan.planId)
  assert.throws(() => approveErasurePlan(item, plan, actor, '2026-11-26T10:05:30.000Z'), /already approved/i)
  item = transitionPrivacyRequest(item, { type: 'fulfill', actionType: 'erasure_plan_executed', completionRef: 'execution:1', erasurePlanRef: plan.planId }, actor, '2026-11-26T10:06:00.000Z')
  assert.equal(item.status, 'fulfilled'); assert.equal(item.fulfilledBy, actor.id)
})
test('legal hold blocks erasure planning and invalidates an approved plan but not access manifest', () => {
  let item = approvedErasure()
  item = transitionPrivacyRequest(item, { type: 'place_legal_hold', reasonCode: 'legal_claim', evidenceRef: 'hold:1' }, actor, t4)
  assert.throws(() => buildErasurePlan(item, [], actor, '2026-11-26T10:05:00.000Z'), /legal hold/i)
  let planned = approvedErasure()
  const oldPlan = buildErasurePlan(planned, [{ recordRef: 'candidate:profile:2', category: 'profile', disposition: 'delete', reasonCode: 'no_longer_required' }], actor, t4)
  planned = approveErasurePlan(planned, oldPlan, actor, '2026-11-26T10:05:00.000Z')
  planned = transitionPrivacyRequest(planned, { type: 'place_legal_hold', reasonCode: 'legal_claim', evidenceRef: 'hold:after-plan' }, actor, '2026-11-26T10:06:00.000Z')
  assert.equal(planned.erasurePlanRef, undefined)
  assert.throws(() => transitionPrivacyRequest(planned, { type: 'fulfill', actionType: 'erasure_plan_executed', completionRef: 'execution:old', erasurePlanRef: oldPlan.planId }, actor, '2026-11-26T10:07:00.000Z'), /active legal hold/i)
  let access = reviewed(request({ requestType: 'access', requestedCategories: ['profile'] }))
  access = transitionPrivacyRequest(access, { type: 'approve' }, actor, t3)
  access = transitionPrivacyRequest(access, { type: 'place_legal_hold', reasonCode: 'legal_claim', evidenceRef: 'hold:access' }, actor, t4)
  assert.doesNotThrow(() => buildAccessExportManifest(access, [{ recordRef: 'candidate:profile:1', category: 'profile' }], actor, '2026-11-26T10:05:00.000Z'))
})
test('erasure plan partitions deletion and retention without mutating data', () => {
  const item = approvedErasure()
  const plan = buildErasurePlan(item, [
    { recordRef: 'candidate:profile:1', category: 'profile', disposition: 'delete', reasonCode: 'no_longer_required' },
    { recordRef: 'invoice:1', category: 'financial_references', disposition: 'retain', reasonCode: 'statutory_accounting' },
    { recordRef: 'audit:1', category: 'audit_metadata', disposition: 'redact', reasonCode: 'minimise_personal_data' },
  ], actor, t4)
  assert.equal(plan.deleteCandidates.length, 1); assert.equal(plan.retainExceptions.length, 1); assert.equal(plan.redactCandidates.length, 1)
  assert.equal(plan.databaseMutationPerformed, false); assert.equal(plan.privateFileDeletionPerformed, false); assert.equal(plan.requiresHumanExecution, true)
})
test('protected financial/audit records cannot be deleted and all items need explicit review', () => {
  const item = approvedErasure()
  assert.throws(() => buildErasurePlan(item, [{ recordRef: 'invoice:1', category: 'financial_references', disposition: 'delete', reasonCode: 'no_longer_required' }], actor, t4), /unsafe deletion/i)
  assert.throws(() => buildErasurePlan(item, [{ recordRef: 'cv:1', category: 'resume' }], actor, t4), /reviewed as delete/i)
  assert.throws(() => buildErasurePlan(item, [{ recordRef: 'invoice:1', category: 'financial_references', disposition: 'retain', reasonCode: 'free text' }], actor, t4), /retention reason/i)
})
test('erasure plan approval rejects mismatched and unsafe plans', () => {
  const item = approvedErasure(), plan = buildErasurePlan(item, [{ recordRef: 'candidate:profile:1', category: 'profile', disposition: 'delete', reasonCode: 'no_longer_required' }], actor, t4)
  assert.throws(() => approveErasurePlan(item, { ...plan, tenantId: 'tenant-2' }, actor, '2026-11-26T10:05:00.000Z'), /does not match/i)
  assert.throws(() => approveErasurePlan(item, { ...plan, deleteCandidates: [{ recordRef: 'invoice:1', category: 'financial_references', reasonCode: 'no_longer_required' }] }, actor, '2026-11-26T10:05:00.000Z'), /cannot be deleted/i)
})
test('access manifest is scope-bound and never contains payload bytes', () => {
  let item = reviewed(request({ requestType: 'access', requestedCategories: ['profile', 'resume'] }))
  item = transitionPrivacyRequest(item, { type: 'approve' }, actor, t3)
  const manifest = buildAccessExportManifest(item, [{ recordRef: 'candidate:profile:1', category: 'profile' }, { recordRef: 'document:cv:1', category: 'resume' }], actor, t4)
  assert.equal(manifest.requiresEncryptedDelivery, true); assert.equal(manifest.payloadGenerated, false); assert.equal(manifest.deliveryPerformed, false)
  assert.equal('content' in manifest.items[0], false)
  assert.throws(() => buildAccessExportManifest(item, [{ recordRef: 'invoice:1', category: 'financial_references' }], actor, t4), /outside the approved request scope/i)
})
test('access fulfilment requires secure delivery and matching action type', () => {
  let item = reviewed(request({ requestType: 'access', requestedCategories: ['profile'] }))
  item = transitionPrivacyRequest(item, { type: 'approve' }, actor, t3)
  assert.throws(() => transitionPrivacyRequest(item, { type: 'fulfill', actionType: 'erasure_plan_executed', completionRef: 'delivery:1' }, actor, t4), /does not match/i)
  assert.throws(() => transitionPrivacyRequest(item, { type: 'fulfill', actionType: 'export_delivered', completionRef: 'delivery:1' }, actor, t4), /secure delivery/i)
  const fulfilled = transitionPrivacyRequest(item, { type: 'fulfill', actionType: 'export_delivered', completionRef: 'delivery:secure', deliveryMode: 'secure_portal' }, actor, t4)
  assert.equal(fulfilled.status, 'fulfilled')
  assert.ok(fulfilled.events.at(-1).changedFields.includes('fulfilmentAction'))
  assert.ok(fulfilled.events.at(-1).changedFields.includes('deliveryMode'))
})
test('summaries omit subject and requester references; history is chronological and terminal', () => {
  const item = request(), summary = summarizePrivacyRequest(item)
  assert.equal('subjectRef' in summary, false); assert.equal('requesterRef' in summary, false); assert.equal(summary.eventCount, 1)
  assert.throws(() => transitionPrivacyRequest(item, { type: 'cancel', reasonCode: 'duplicate' }, actor, '2026-11-26T09:59:00.000Z'), /chronological/i)
  const cancelled = transitionPrivacyRequest(item, { type: 'cancel', reasonCode: 'duplicate' }, actor, t1)
  assert.throws(() => transitionPrivacyRequest(cancelled, { type: 'start_review' }, actor, t2), /terminal/i)
})