export function nextRequirementStatusAfterPlacement(requirement, placements = []) {
  if (!requirement) return null

  const currentStatus = String(requirement.status || '').trim()
  if (!currentStatus || ['Filled', 'Closed', 'Cancelled', 'On Hold'].includes(currentStatus)) return null

  const requirementId = String(requirement.id ?? '')
  if (!requirementId) return null

  const linkedPlacements = placements.filter((placement) => String(placement.requirementId ?? '') === requirementId)
  const joinedPlacements = linkedPlacements.filter((placement) => placement.status === 'Joined')
  // A candidate can occupy only one opening for this requirement, even if duplicate
  // placement records exist. Fall back to placement identity for legacy rows without
  // a candidate ID so those rows remain countable.
  const joinedCount = new Set(joinedPlacements.map((placement, index) => {
    const candidateId = String(placement.candidateId ?? '').trim()
    if (candidateId) return `candidate:${candidateId}`
    const placementId = String(placement.id ?? '').trim()
    return placementId ? `placement:${placementId}` : `row:${index}`
  })).size
  const openings = Math.max(1, Number(requirement.openings) || 1)

  if (joinedCount >= openings) return 'Filled'
  if (linkedPlacements.some((placement) => ['Offer Extended', 'Offer Accepted'].includes(placement.status))) return 'Offer'
  return null
}

export function advanceCandidateSubmissionsForPlacement(submissions = [], { requirementId, status, at = '', by = '' } = {}) {
  const linkedRequirementId = String(requirementId ?? '').trim()
  if (!linkedRequirementId || !Array.isArray(submissions)) return Array.isArray(submissions) ? submissions : []

  const targetStage = ['Offer Extended', 'Offer Accepted'].includes(status)
    ? 'Offer'
    : status === 'Joined' ? 'Placed' : ''
  if (!targetStage) return submissions

  let changed = false
  const updatedSubmissions = submissions.map((submission) => {
    if (String(submission.requirementId ?? '').trim() !== linkedRequirementId || submission.stage === targetStage) return submission
    changed = true
    return {
      ...submission,
      stage: targetStage,
      updatedAt: at,
      stageHistory: [...(Array.isArray(submission.stageHistory) ? submission.stageHistory : []), { stage: targetStage, at, by }],
    }
  })

  // Preserve reference identity when the placement does not change any submission.
  // Callers can use this to avoid needless state updates and rerenders.
  return changed ? updatedSubmissions : submissions
}
