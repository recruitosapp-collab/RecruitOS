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
    : 'CLIENT_REGISTRY_PERSISTENCE_UNAVAILABLE'
}

/** Atomic tenant-scoped client CRM persistence through a server-only RPC. */
export async function persistClientRegistryWorkspace({
  rpc, tenantId, actorId, expectedWorkspace = null, nextWorkspace,
} = {}) {
  if (typeof rpc !== 'function') throw persistenceError('CLIENT_REGISTRY_RPC_UNAVAILABLE', 'A durable client registry persistence adapter is required.')
  const normalizedTenantId = String(tenantId || '').trim().toLowerCase()
  if (!TENANT_UUID.test(normalizedTenantId)) throw persistenceError('CLIENT_REGISTRY_TENANT_INVALID', 'A valid request-scoped tenant is required for client registry persistence.')
  const normalizedActorId = String(actorId || '').trim()
  if (!normalizedActorId || normalizedActorId.length > 120) throw persistenceError('CLIENT_REGISTRY_ACTOR_INVALID', 'An authenticated client registry actor is required.')
  if (expectedWorkspace !== null && !isRecord(expectedWorkspace)) throw persistenceError('CLIENT_REGISTRY_SNAPSHOT_INVALID', 'The expected workspace snapshot is invalid.')
  if (!isRecord(nextWorkspace) || !Array.isArray(nextWorkspace.clients) || !isRecord(nextWorkspace.workspaceData)) {
    throw persistenceError('CLIENT_REGISTRY_SNAPSHOT_INVALID', 'A workspace with a client register is required.')
  }
  if (nextWorkspace.clients.length > 10000) throw persistenceError('CLIENT_REGISTRY_LIMIT_EXCEEDED', 'The client register exceeds the supported record limit.')

  let response
  try {
    response = await rpc('recruitos_record_client_registry', {
      p_tenant_id: normalizedTenantId,
      p_expected_workspace: expectedWorkspace,
      p_next_workspace: nextWorkspace,
      p_actor_id: normalizedActorId,
    })
  } catch (cause) {
    throw persistenceError(durableErrorCode(cause?.code), 'Client CRM changes could not be saved atomically.')
  }
  if (response?.error) throw persistenceError(durableErrorCode(response.error.code), 'Client CRM changes could not be saved atomically.')
  if (response?.data?.ok !== true) throw persistenceError('CLIENT_REGISTRY_PERSISTENCE_INVALID', 'The client registry persistence service returned an invalid result.')
  return response.data
}
