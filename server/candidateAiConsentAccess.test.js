import test from 'node:test'
import assert from 'node:assert/strict'
import { preserveCandidateAiConsentFields } from './candidateAiConsentAccess.js'

const existing = {
  id: 'c-1',
  consentStatus: 'Captured',
  consentDate: '2026-11-21',
  aiProcessingConsentStatus: 'Captured',
  aiProcessingConsentDate: '2026-11-21',
  aiProcessingConsentEvidenceRef: 'SIGNED-CONSENT-001',
  aiProcessingConsentWithdrawnAt: '',
}

test('workspace Owner can update candidate AI consent fields', () => {
  const incoming = [{ ...existing, aiProcessingConsentEvidenceRef: 'SIGNED-CONSENT-002' }]
  const result = preserveCandidateAiConsentFields(incoming, [existing], true, '2026-12-01T00:00:00Z')
  assert.equal(result[0].aiProcessingConsentEvidenceRef, 'SIGNED-CONSENT-002')
})

test('non-Owner cannot grant or rewrite candidate AI consent', () => {
  const incoming = [{ ...existing, aiProcessingConsentStatus: 'Not captured', aiProcessingConsentEvidenceRef: 'FORGED' }]
  const result = preserveCandidateAiConsentFields(incoming, [existing], false, '2026-12-01T00:00:00Z')
  assert.equal(result[0].aiProcessingConsentStatus, 'Captured')
  assert.equal(result[0].aiProcessingConsentEvidenceRef, 'SIGNED-CONSENT-001')
})

test('non-Owner can withdraw candidate AI consent and server timestamps it', () => {
  const incoming = [{ ...existing, aiProcessingConsentStatus: 'Withdrawn', aiProcessingConsentWithdrawnAt: 'client-time' }]
  const result = preserveCandidateAiConsentFields(incoming, [existing], false, '2026-12-01T01:02:03Z')
  assert.equal(result[0].aiProcessingConsentStatus, 'Withdrawn')
  assert.equal(result[0].aiProcessingConsentEvidenceRef, 'SIGNED-CONSENT-001')
  assert.equal(result[0].aiProcessingConsentWithdrawnAt, '2026-12-01T01:02:03Z')
})

test('general candidate consent withdrawal also withdraws AI processing consent', () => {
  const incoming = [{ ...existing, consentStatus: 'Withdrawn', consentWithdrawnAt: 'client-time' }]
  const result = preserveCandidateAiConsentFields(incoming, [existing], false, '2026-12-01T02:03:04Z')
  assert.equal(result[0].aiProcessingConsentStatus, 'Withdrawn')
  assert.equal(result[0].aiProcessingConsentWithdrawnAt, '2026-12-01T02:03:04Z')
})

test('non-Owner cannot grant AI consent while creating a candidate', () => {
  const incoming = [{ id: 'c-new', aiProcessingConsentStatus: 'Captured', aiProcessingConsentDate: '2026-11-30', aiProcessingConsentEvidenceRef: 'SIGNED-CONSENT-NEW' }]
  const result = preserveCandidateAiConsentFields(incoming, [], false, '2026-12-01T00:00:00Z')
  assert.equal(result[0].aiProcessingConsentStatus, 'Not captured')
  assert.equal(result[0].aiProcessingConsentDate, '')
  assert.equal(result[0].aiProcessingConsentEvidenceRef, '')
})


test('non-Owner resetting general consent clears AI consent to prevent later reactivation', () => {
  const incoming = [{ ...existing, consentStatus: 'Not captured', consentDate: '' }]
  const result = preserveCandidateAiConsentFields(incoming, [existing], false, '2026-12-01T03:00:00Z')
  assert.equal(result[0].aiProcessingConsentStatus, 'Not captured')
  assert.equal(result[0].aiProcessingConsentDate, '')
  assert.equal(result[0].aiProcessingConsentEvidenceRef, '')
  assert.equal(result[0].aiProcessingConsentWithdrawnAt, '')
})


test('non-Owner candidate views expose evidence presence but not the evidence reference', async () => {
  const { candidateAiConsentVisibleTo } = await import('./candidateAiConsentAccess.js')
  const visible = candidateAiConsentVisibleTo(existing, false)
  assert.equal(visible.aiProcessingConsentEvidenceRef, 'recorded')
  assert.equal(candidateAiConsentVisibleTo(existing, true).aiProcessingConsentEvidenceRef, 'SIGNED-CONSENT-001')
})
