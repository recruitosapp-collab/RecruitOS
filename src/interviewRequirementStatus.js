const INTERVIEW_ADVANCEABLE_REQUIREMENT_STATUSES = new Set(['Active', 'In Progress', 'Candidates Submitted'])

export function isInterviewRequirementSelectable(requirement, selectedRequirementId = '') {
  if (!requirement) return false
  return INTERVIEW_ADVANCEABLE_REQUIREMENT_STATUSES.has(String(requirement.status || '').trim())
    || (selectedRequirementId !== '' && String(requirement.id) === String(selectedRequirementId))
}

export function nextRequirementStatusAfterInterview(requirement, { candidateStatus = '', targetStage = '' } = {}) {
  if (!requirement) return null
  const currentStatus = String(requirement.status || '').trim()
  if (!currentStatus) return null
  if (candidateStatus && INTERVIEW_ADVANCEABLE_REQUIREMENT_STATUSES.has(currentStatus)) return 'Interview'
  if (targetStage === 'Shortlisted' && ['Active', 'Candidates Submitted'].includes(currentStatus)) return 'In Progress'
  return null
}

export function canSyncInterviewRequirement(user) {
  return Boolean(user?.permissions?.modules?.includes('Requirements'))
}
