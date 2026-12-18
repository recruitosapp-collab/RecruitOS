const CLOSED_REQUIREMENT_STATUSES = new Set(['closed', 'filled', 'cancelled', 'on hold', 'inactive'])

export function isSelectableInterviewRequirement(requirement, selectedRequirementId = '') {
  if (!requirement || typeof requirement !== 'object') return false
  const selected = selectedRequirementId !== '' && selectedRequirementId != null
    && String(requirement.id) === String(selectedRequirementId)
  const status = String(requirement.status || '').trim().toLowerCase().replace(/[-_]+/g, ' ')
  return selected || !CLOSED_REQUIREMENT_STATUSES.has(status)
}

export function selectableInterviewRequirements(requirements, selectedRequirementId = '') {
  if (!Array.isArray(requirements)) return []
  return requirements.filter((requirement) => isSelectableInterviewRequirement(requirement, selectedRequirementId))
}
