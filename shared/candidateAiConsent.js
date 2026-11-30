const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function isValidCandidateConsentDate(value, today = new Date().toISOString().slice(0, 10)) {
  const date = String(value || '').trim()
  if (!ISO_DATE.test(date)) return false
  const parsed = new Date(date + 'T00:00:00.000Z')
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) return false
  const maximum = new Date(String(today) + 'T00:00:00.000Z')
  if (Number.isNaN(maximum.valueOf())) return false
  maximum.setUTCDate(maximum.getUTCDate() + 1)
  return date <= maximum.toISOString().slice(0, 10)
}

export function hasCandidateAiProcessingConsent(candidate, today = new Date().toISOString().slice(0, 10)) {
  if (!candidate || typeof candidate !== 'object') return false
  if (candidate.consentStatus !== 'Captured' || candidate.consentWithdrawnAt) return false
  if (!isValidCandidateConsentDate(candidate.consentDate, today)) return false
  if (candidate.aiProcessingConsentStatus !== 'Captured' || candidate.aiProcessingConsentWithdrawnAt) return false
  if (!isValidCandidateConsentDate(candidate.aiProcessingConsentDate, today)) return false
  const evidenceRef = String(candidate.aiProcessingConsentEvidenceRef || '').trim()
  return evidenceRef.length >= 3 && evidenceRef.length <= 128 && !/[\u0000-\u001f\u007f]/.test(evidenceRef)
}
