const scopedRoles = new Set(['recruiter', 'vendor'])

export function candidateOwnerScopeStatus(user) {
  if (!user || typeof user !== 'object') {
    return { ok: false, code: 'CANDIDATE_OWNER_SCOPE_UNAVAILABLE', error: 'Candidate ownership scope could not be resolved.' }
  }
  if (user.isOwner) return { ok: true, scope: 'agency' }
  const role = String(user.role || '').trim().toLowerCase()
  if (!scopedRoles.has(role)) return { ok: true, scope: 'agency' }
  return {
    ok: false,
    scope: role,
    code: 'CANDIDATE_OWNER_SCOPE_UNAVAILABLE',
    error: 'Candidate access for recruiter/vendor accounts is blocked until the account is explicitly linked to its recruiter/vendor record. Ask the workspace owner to complete that mapping.',
  }
}
