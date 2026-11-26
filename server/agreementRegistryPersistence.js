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
    : 'REQUIREMENT_REGISTRY_PERSISTENCE_UNAVAILABLE'
}

/** Atomically project client, agreement, requirement and linked finance registers. */
export async function persistAgreementRegistryWorkspace({
  rpc, tenantId, actorId, expectedWorkspace = null, nextWorkspace,
} = {}) {
  if (typeof rpc !== 'function') throw persistenceError('REQUIREMENT_REGISTRY_RPC_UNAVAILABLE', 'A durable requirement registry adapter is required.')
  const normalizedTenantId = String(tenantId || '').trim().toLowerCase()
  if (!TENANT_UUID.test(normalizedTenantId)) throw persistenceError('REQUIREMENT_REGISTRY_TENANT_INVALID', 'A valid request-scoped tenant is required for requirement persistence.')
  const normalizedActorId = String(actorId || '').trim()
  if (!normalizedActorId || normalizedActorId.length > 120) throw persistenceError('REQUIREMENT_REGISTRY_ACTOR_INVALID', 'An authenticated requirement actor is required.')
  if (expectedWorkspace !== null && !isRecord(expectedWorkspace)) throw persistenceError('REQUIREMENT_REGISTRY_SNAPSHOT_INVALID', 'The expected workspace snapshot is invalid.')
  if (!isRecord(nextWorkspace) || !Array.isArray(nextWorkspace.clients) || !Array.isArray(nextWorkspace.requirements)
      || !isRecord(nextWorkspace.workspaceData) || !Array.isArray(nextWorkspace.workspaceData.Agreements)) {
    throw persistenceError('REQUIREMENT_REGISTRY_SNAPSHOT_INVALID', 'A workspace with client, agreement and requirement registers is required.')
  }
  if (nextWorkspace.requirements.length > 10000 || nextWorkspace.workspaceData.Agreements.length > 10000) {
    throw persistenceError('REQUIREMENT_REGISTRY_LIMIT_EXCEEDED', 'The requirement or agreement register exceeds the supported record limit.')
  }

  let response
  try {
    response = await rpc('recruitos_record_requirement_registry', {
      p_tenant_id: normalizedTenantId,
      p_expected_workspace: expectedWorkspace,
      p_next_workspace: nextWorkspace,
      p_actor_id: normalizedActorId,
    })
  } catch (cause) {
    throw persistenceError(durableErrorCode(cause?.code), 'Requirement changes could not be saved atomically.')
  }
  if (response?.error) throw persistenceError(durableErrorCode(response.error.code), 'Requirement changes could not be saved atomically.')
  if (response?.data?.ok !== true || Number(response?.data?.requirement_count) !== nextWorkspace.requirements.length) throw persistenceError('REQUIREMENT_REGISTRY_PERSISTENCE_INVALID', 'The requirement registry persistence service returned an invalid result.')
  return response.data
}
