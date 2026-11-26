const DEFAULT_AGREEMENT_APPROVER_ROLE_IDS = new Set(['owner', 'super-admin'])

export function roleCanApproveAgreements(role) {
  if (!role) return false
  if (typeof role.canApproveAgreements === 'boolean') return role.canApproveAgreements
  return Boolean(role.builtIn && DEFAULT_AGREEMENT_APPROVER_ROLE_IDS.has(role.id))
}

export function userCanApproveAgreements(user, role) {
  return Boolean(user?.isOwner || user?.roleId === 'owner' || roleCanApproveAgreements(role))
}
