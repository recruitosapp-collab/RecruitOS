const DEFAULT_AGREEMENT_APPROVER_ROLE_IDS = new Set(['owner', 'super-admin'])

export function roleCanApproveAgreements(role) {
  if (!role) return false
  const configured = typeof role.canApproveAgreements === 'boolean'
    ? role.canApproveAgreements
    : Boolean(role.builtIn && DEFAULT_AGREEMENT_APPROVER_ROLE_IDS.has(role.id))
  return Boolean(configured && role.canEdit && Array.isArray(role.modules) && role.modules.includes('Agreements'))
}

export function userCanApproveAgreements(user, role) {
  return Boolean(user?.isOwner || user?.roleId === 'owner' || roleCanApproveAgreements(role))
}
