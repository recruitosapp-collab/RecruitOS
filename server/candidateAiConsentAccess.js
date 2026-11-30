import { isValidCandidateConsentDate } from '../shared/candidateAiConsent.js'

const AI_CONSENT_FIELDS = [
  'aiProcessingConsentStatus',
  'aiProcessingConsentDate',
  'aiProcessingConsentEvidenceRef',
  'aiProcessingConsentWithdrawnAt',
]

export function preserveCandidateAiConsentFields(incomingCandidates, existingCandidates, isOwner, now = new Date().toISOString()) {
  if (!Array.isArray(incomingCandidates)) return incomingCandidates
  if (isOwner) return incomingCandidates
  const existingById = new Map((Array.isArray(existingCandidates) ? existingCandidates : [])
    .filter((candidate) => candidate && candidate.id != null)
    .map((candidate) => [String(candidate.id), candidate]))

  return incomingCandidates.map((candidate) => {
    if (!candidate || typeof candidate !== 'object') return candidate
    const existing = candidate.id == null ? null : existingById.get(String(candidate.id))
    const safe = { ...candidate }
    const withdrawalRequested = candidate.consentStatus === 'Withdrawn'
      || Boolean(candidate.consentWithdrawnAt)
      || candidate.aiProcessingConsentStatus === 'Withdrawn'

    if (withdrawalRequested) {
      safe.aiProcessingConsentStatus = 'Withdrawn'
      safe.aiProcessingConsentDate = existing?.aiProcessingConsentDate || ''
      safe.aiProcessingConsentEvidenceRef = existing?.aiProcessingConsentEvidenceRef || ''
      safe.aiProcessingConsentWithdrawnAt = existing?.aiProcessingConsentStatus === 'Withdrawn'
        ? existing.aiProcessingConsentWithdrawnAt || now
        : now
      return safe
    }

    if (candidate.consentStatus !== 'Captured' || !isValidCandidateConsentDate(candidate.consentDate, String(now).slice(0, 10))) {
      safe.aiProcessingConsentStatus = 'Not captured'
      safe.aiProcessingConsentDate = ''
      safe.aiProcessingConsentEvidenceRef = ''
      safe.aiProcessingConsentWithdrawnAt = ''
      return safe
    }

    for (const field of AI_CONSENT_FIELDS) {
      if (existing && Object.hasOwn(existing, field)) safe[field] = existing[field]
      else delete safe[field]
    }
    return safe
  })
}


export function candidateAiConsentVisibleTo(candidate, isOwner) {
  if (!candidate || typeof candidate !== 'object' || isOwner) return candidate
  return {
    ...candidate,
    aiProcessingConsentEvidenceRef: candidate.aiProcessingConsentEvidenceRef ? 'recorded' : '',
  }
}
