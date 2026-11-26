const TENANT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
function persistenceError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}
function durableErrorCode(code) {
  const value = String(code || '')
  return ['22023', '23503', '23505', '23514', '40001', '42501', '55000'].includes(value)
    ? value
    : 'AGREEMENT_REGISTRY_PERSISTENCE_UNAVAILABLE'
}

/** Atomically project client + agreement registers and preserve the workspace snapshot. */
export async function persistAgreementRegistryWorkspace({
  rpc, tenantId, actorId, expectedWorkspace = null, nextWorkspace,
} = {}) {
  if (typeof rpc !== 'function') throw persistenceError('AGREEMENT_REGISTRY_RPC_UNAVAILABLE', 'A durable agreement registry adapter is required.')
  const normalizedTenantId = String(tenantId || '').trim().toLowerCase()
  if (!TENANT_UUID.test(normalizedTenantId)) throw persistenceError('AGREEMENT_REGISTRY_TENANT_INVALID', 'A valid request-scoped tenant is required for agreement persistence.')
  const normalizedActorId = String(actorId || '').trim()
  if (!normalizedActorId || normalizedActorId.length > 120) throw persistenceError('AGREEMENT_REGISTRY_ACTOR_INVALID', 'An authenticated agreement actor is required.')
  if (expectedWorkspace !== null && !isRecord(expectedWorkspace)) throw persistenceError('AGREEMENT_REGISTRY_SNAPSHOT_INVALID', 'The expected workspace snapshot is invalid.')
  if (!isRecord(nextWorkspace) || !Array.isArray(nextWorkspace.clients) || !isRecord(nextWorkspace.workspaceData)
      || !Array.isArray(nextWorkspace.workspaceData.Agreements)) {
    throw persistenceError('AGREEMENT_REGISTRY_SNAPSHOT_INVALID', 'A workspace with client and agreement registers is required.')
  }
  if (nextWorkspace.workspaceData.Agreements.length > 10000) {
    throw persistenceError('AGREEMENT_REGISTRY_LIMIT_EXCEEDED', 'The agreement register exceeds the supported record limit.')
  }

  let response
  try {
    response = await rpc('recruitos_record_agreement_registry', {
      p_tenant_id: normalizedTenantId,
      p_expected_workspace: expectedWorkspace,
      p_next_workspace: nextWorkspace,
      p_actor_id: normalizedActorId,
    })
  } catch (cause) {
    throw persistenceError(durableErrorCode(cause?.code), 'Agreement changes could not be saved atomically.')
  }
  if (response?.error) throw persistenceError(durableErrorCode(response.error.code), 'Agreement changes could not be saved atomically.')
  if (response?.data?.ok !== true) throw persistenceError('AGREEMENT_REGISTRY_PERSISTENCE_INVALID', 'The agreement registry persistence service returned an invalid result.')
  return response.data
}
