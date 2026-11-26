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
 * Atomically stores the workspace snapshot and its normalized bank statement
 * projection. The tenant ID is supplied only by the server's request context.
 */
export async function persistBankStatementWorkspace({
  rpc,
  tenantId,
  expectedWorkspace = null,
  nextWorkspace,
} = {}) {
  if (typeof rpc !== 'function') {
    throw persistenceError('BANK_STATEMENT_RPC_UNAVAILABLE', 'A durable bank statement persistence adapter is required.')
  }

  const normalizedTenantId = String(tenantId || '').trim().toLowerCase()
  if (!TENANT_UUID.test(normalizedTenantId)) {
    throw persistenceError('BANK_STATEMENT_TENANT_INVALID', 'A valid request-scoped tenant is required for bank statement persistence.')
  }
  if (expectedWorkspace !== null && !isRecord(expectedWorkspace)) {
    throw persistenceError('BANK_STATEMENT_SNAPSHOT_INVALID', 'The expected workspace snapshot is invalid.')
  }
  if (!isRecord(nextWorkspace) || !isRecord(nextWorkspace.workspaceData)) {
    throw persistenceError('BANK_STATEMENT_SNAPSHOT_INVALID', 'The next workspace snapshot is invalid.')
  }

  if (!Array.isArray(nextWorkspace.workspaceData.Collections)) {
    throw persistenceError('BANK_STATEMENT_SNAPSHOT_INVALID', 'The workspace collection register is invalid.')
  }
  const imports = nextWorkspace.workspaceData.BankStatementImports
  if (!Array.isArray(imports) || imports.length > 100) {
    throw persistenceError('BANK_STATEMENT_LIMIT_EXCEEDED', 'The workspace bank statement import list is invalid or exceeds its limit.')
  }
  let rowCount = 0
  for (const statement of imports) {
    if (!isRecord(statement) || !Array.isArray(statement.rows)) {
      throw persistenceError('BANK_STATEMENT_SNAPSHOT_INVALID', 'Every bank statement import must contain a row list.')
    }
    if (statement.rows.length < 1 || statement.rows.length > 2_000) {
      throw persistenceError('BANK_STATEMENT_LIMIT_EXCEEDED', 'Each bank statement import must contain between one and 2,000 rows.')
    }
    rowCount += statement.rows.length
    if (rowCount > 10_000) {
      throw persistenceError('BANK_STATEMENT_LIMIT_EXCEEDED', 'The workspace bank statement row limit has been exceeded.')
    }
  }

  let response
  try {
    response = await rpc('recruitos_record_bank_statement_reconciliation', {
      p_tenant_id: normalizedTenantId,
      p_expected_workspace: expectedWorkspace,
      p_next_workspace: nextWorkspace,
    })
  } catch (cause) {
    throw persistenceError(
      cause?.code || 'BANK_STATEMENT_PERSISTENCE_UNAVAILABLE',
      'Bank statement reconciliation could not be saved atomically.',
    )
  }

  if (response?.error) {
    throw persistenceError(
      response.error.code || 'BANK_STATEMENT_PERSISTENCE_UNAVAILABLE',
      'Bank statement reconciliation could not be saved atomically.',
    )
  }
  if (response?.data?.ok !== true) {
    throw persistenceError('BANK_STATEMENT_PERSISTENCE_INVALID', 'The bank statement persistence service returned an invalid result.')
  }

  return response.data
}
