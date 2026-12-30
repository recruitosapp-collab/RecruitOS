export function nextRequirementStatusAfterPlacement(requirement, placements = []) {
  if (!requirement) return null

  const currentStatus = String(requirement.status || '').trim()
  if (!currentStatus || ['Filled', 'Closed', 'Cancelled', 'On Hold'].includes(currentStatus)) return null

  const requirementId = String(requirement.id ?? '')
  if (!requirementId) return null

  const linkedPlacements = placements.filter((placement) => String(placement.requirementId ?? '') === requirementId)
  const joinedCount = linkedPlacements.filter((placement) => placement.status === 'Joined').length
  const openings = Math.max(1, Number(requirement.openings) || 1)

  if (joinedCount >= openings) return 'Filled'
  if (linkedPlacements.some((placement) => ['Offer Extended', 'Offer Accepted'].includes(placement.status))) return 'Offer'
  return null
}
