export function findPlacementForInvoiceCandidate(placements = [], candidate, clientName = '') {
  const normalizedClient = String(clientName ?? '').trim()
  const candidateId = String(candidate?.id ?? '').trim()
  const candidateName = String(candidate?.name ?? '').trim()
  if (!normalizedClient || (!candidateId && !candidateName) || !Array.isArray(placements)) return null

  return placements.find((placement) => {
    if (String(placement.client ?? '').trim() !== normalizedClient) return false

    const placementCandidateId = String(placement.candidateId ?? '').trim()
    if (candidateId && placementCandidateId) return placementCandidateId === candidateId

    return Boolean(candidateName) && String(placement.candidate ?? '').trim() === candidateName
  }) || null
}
