import { isValidRetentionDate } from './retentionDates.js'

export function linkedCandidateForDocument(document, candidates = []) {
  const linkedIds = [
    document.relatedRecordType === 'Candidates' ? document.relatedRecordId : null,
    document.candidateId,
    ...(Array.isArray(document.candidateIds) ? document.candidateIds : []),
  ].filter((id) => id != null).map(String)
  const idMatches = candidates.filter((candidate) => linkedIds.includes(String(candidate.id)))
  if (linkedIds.length) return idMatches.length === 1 ? idMatches[0] : null
  const names = new Set([document.candidate, document.relatedTo].filter(Boolean).map((name) => String(name).trim().toLowerCase()))
  const matches = candidates.filter((candidate) => names.has(String(candidate.name || '').trim().toLowerCase()))
  return matches.length === 1 ? matches[0] : null
}

export function candidateCvDeletionBlock(document, candidates, user, today = new Date().toISOString().slice(0, 10)) {
  if (document.type !== 'Candidate CV') return ''
  if (!user?.isOwner) return 'Only the workspace owner can delete candidate CVs.'
  const candidate = linkedCandidateForDocument(document, candidates)
  if (!candidate) return 'Link this CV to one candidate before deletion.'
  if (!isValidRetentionDate(candidate.retentionUntil)) return 'Set a valid candidate retention review date before deletion.'
  if (!isValidRetentionDate(today) || candidate.retentionUntil > today) return 'The candidate retention review date has not been reached.'
  if (document.retentionStatus !== 'Reviewed' || !document.retentionReviewBy) return 'An active workspace owner must review this CV before deletion.'
  return ''
}
