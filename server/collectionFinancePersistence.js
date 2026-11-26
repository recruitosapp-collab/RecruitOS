const TENANT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function persistenceError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

/**
 * Atomically stores the tenant workspace collection snapshot and its normalized
 * payments/allocation ledger. The tenant ID is supplied by server request context.
 */
export async function persistCollectionFinanceWorkspace({
  rpc,
  tenantId,
  expectedWorkspace = null,
  nextWorkspace,
} = {}) {
  if (typeof rpc !== 'function') {
    throw persistenceError('COLLECTION_FINANCE_RPC_UNAVAILABLE', 'A durable collection finance persistence adapter is required.')
  }

  const normalizedTenantId = String(tenantId || '').trim().toLowerCase()
  if (!TENANT_UUID.test(normalizedTenantId)) {
    throw persistenceError('COLLECTION_FINANCE_TENANT_INVALID', 'A valid request-scoped tenant is required for collection finance persistence.')
  }
  if (expectedWorkspace !== null && !isRecord(expectedWorkspace)) {
    throw persistenceError('COLLECTION_FINANCE_SNAPSHOT_INVALID', 'The expected workspace snapshot is invalid.')
  }
  if (!isRecord(nextWorkspace) || !isRecord(nextWorkspace.workspaceData)) {
    throw persistenceError('COLLECTION_FINANCE_SNAPSHOT_INVALID', 'The next workspace snapshot is invalid.')
  }

  const { Collections: collections, Invoices: invoices, BankStatementImports: imports = [] } = nextWorkspace.workspaceData
  if (!Array.isArray(collections) || !Array.isArray(invoices) || !Array.isArray(imports)) {
    throw persistenceError('COLLECTION_FINANCE_SNAPSHOT_INVALID', 'Invoice, collection and bank statement registers must be arrays.')
  }
  if (collections.length > 10_000 || invoices.length > 10_000 || imports.length > 100) {
    throw persistenceError('COLLECTION_FINANCE_LIMIT_EXCEEDED', 'The collection finance workspace exceeds its supported record limit.')
  }

  const paymentIds = new Set()
  for (const payment of collections) {
    const id = payment?.id == null ? '' : String(payment.id).trim()
    if (!isRecord(payment) || !id || id.length > 120 || paymentIds.has(id)) {
      throw persistenceError('COLLECTION_FINANCE_SNAPSHOT_INVALID', 'Payment receipt IDs must be present, valid and unique.')
    }
    paymentIds.add(id)
    if (Array.isArray(payment.allocations) && (payment.allocations.length < 1 || payment.allocations.length > 50)) {
      throw persistenceError('COLLECTION_FINANCE_LIMIT_EXCEEDED', 'Each split payment must contain between one and 50 invoice allocations.')
    }
  }

  let response
  try {
    response = await rpc('recruitos_record_collection_finance', {
      p_tenant_id: normalizedTenantId,
      p_expected_workspace: expectedWorkspace,
      p_next_workspace: nextWorkspace,
    })
  } catch (cause) {
    throw persistenceError(
      cause?.code || 'COLLECTION_FINANCE_PERSISTENCE_UNAVAILABLE',
      'Collection finance changes could not be saved atomically.',
    )
  }

  if (response?.error) {
    throw persistenceError(
      response.error.code || 'COLLECTION_FINANCE_PERSISTENCE_UNAVAILABLE',
      'Collection finance changes could not be saved atomically.',
    )
  }
  if (response?.data?.ok !== true) {
    throw persistenceError('COLLECTION_FINANCE_PERSISTENCE_INVALID', 'The collection finance persistence service returned an invalid result.')
  }

  return response.data
}
