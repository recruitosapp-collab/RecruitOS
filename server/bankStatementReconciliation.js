import { randomUUID } from 'node:crypto'

const IMPORT_FIELDS = new Set([
  'id', 'fileName', 'accountLabel', 'currency', 'rows',
  'importedAt', 'importedBy', 'importedByName', 'createdAt', 'createdBy',
  'history', 'status', 'matchedCount', 'unmatchedCount', 'ignoredCount', 'duplicateCount', 'reversedCount',
])
const ROW_FIELDS = new Set([
  'id', 'transactionDate', 'valueDate', 'description', 'reference', 'amount',
  'direction', 'currency', 'balance', 'status', 'matchedCollectionId',
  'manualMatchReason', 'ignoreReason', 'reversalReason', 'matchedAt', 'matchedBy',
  'matchedByName', 'matchMethod', 'ignoredAt', 'ignoredBy', 'reversedAt',
  'reversedBy', 'duplicateOfRowId', 'duplicateReason',
])
const IMPORT_SERVER_FIELDS = [
  'importedAt', 'importedBy', 'importedByName', 'createdAt', 'createdBy',
  'history', 'status', 'matchedCount', 'unmatchedCount', 'ignoredCount', 'duplicateCount', 'reversedCount',
]
const ROW_SERVER_FIELDS = [
  'matchedAt', 'matchedBy', 'matchedByName', 'matchMethod',
  'ignoredAt', 'ignoredBy', 'reversedAt', 'reversedBy',
  'duplicateOfRowId', 'duplicateReason',
]
const ROW_FACT_FIELDS = [
  'transactionDate', 'valueDate', 'description', 'reference', 'amount',
  'direction', 'currency', 'balance',
]
const idOf = (value) => value?.id == null ? '' : String(value.id)
const same = (left, right) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null)
const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100
const cents = (value) => Math.round(Number(value) * 100)
const normalizedReference = (value) => String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
const currencyCode = (value) => {
  const match = String(value || '').trim().toUpperCase().match(/^([A-Z]{3})/)
  return match?.[1] || ''
}

function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(value + 'T00:00:00.000Z')
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function dateDistanceDays(left, right) {
  if (!validDateOnly(left) || !validDateOnly(right)) return Infinity
  return Math.abs(Date.parse(left + 'T00:00:00.000Z') - Date.parse(right + 'T00:00:00.000Z')) / 86_400_000
}

function receiptAmount(receipt) {
  const amount = Number(receipt?.received ?? receipt?.amount)
  return Number.isFinite(amount) && amount > 0 ? roundMoney(amount) : 0
}

function activeReceipt(receipt) {
  const status = String(receipt?.status || '').trim()
  return Boolean(receipt && !receipt.voidedAt && !['Voided', 'Pending', 'Overdue', 'Draft', 'Cancelled'].includes(status))
}

function matchedReceiptIds(imports) {
  const ids = new Set()
  for (const statement of Array.isArray(imports) ? imports : []) {
    for (const row of Array.isArray(statement?.rows) ? statement.rows : []) {
      if (row?.status === 'Matched' && row.matchedCollectionId) ids.add(String(row.matchedCollectionId))
    }
  }
  return ids
}

function duplicateKey(row, statement) {
  const reference = normalizedReference(row?.reference)
  if (!reference) return ''
  return [
    reference,
    cents(row.amount),
    row.transactionDate,
    currencyCode(row.currency || statement.currency),
    String(statement.accountLabel || '').trim().toUpperCase(),
    row.direction,
  ].join('|')
}

function validateRowFacts(row, statement) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return 'A bank statement row is invalid.'
  if (Object.keys(row).some((field) => !ROW_FIELDS.has(field))) return 'A bank statement row contains unsupported fields.'
  if (!/^[A-Za-z0-9:_-]{1,120}$/.test(idOf(row))) return 'Every bank statement row needs a valid ID.'
  if (!validDateOnly(row.transactionDate)) return 'Every bank statement row needs a valid transaction date.'
  if (row.valueDate && !validDateOnly(row.valueDate)) return 'A bank statement value date is invalid.'
  if (typeof row.description !== 'string' || !row.description.trim() || row.description.length > 500) return 'Bank statement descriptions must contain 1–500 characters.'
  if (typeof row.reference !== 'string' || row.reference.length > 120) return 'Bank transaction references must be 120 characters or fewer.'
  const amount = Number(row.amount)
  if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) return 'Bank statement amounts must be positive and limited to two decimal places.'
  if (!['Credit', 'Debit'].includes(row.direction)) return 'Bank statement direction must be Credit or Debit.'
  if (currencyCode(row.currency || statement.currency) !== currencyCode(statement.currency)) return 'Every bank statement row must use the statement currency.'
  if (row.balance !== undefined && row.balance !== null && row.balance !== '') {
    const balance = Number(row.balance)
    if (!Number.isFinite(balance) || Math.abs(balance * 100 - Math.round(balance * 100)) > 0.000001) return 'Bank statement balances must be valid values limited to two decimal places.'
  }
  return ''
}

function validateReceiptMatch(row, statement, collections, imports, actor) {
  const receiptId = String(row.matchedCollectionId || '').trim()
  if (!receiptId) return 'Choose a saved collection receipt to match this bank credit.'
  const receipt = collections.find((item) => idOf(item) === receiptId)
  if (!activeReceipt(receipt)) return 'A bank statement row can only match an active collection receipt in this workspace.'
  if (row.direction !== 'Credit') return 'Only incoming bank credits can be matched to client collection receipts.'
  if (cents(receiptAmount(receipt)) !== cents(row.amount)) return 'The bank credit amount must exactly equal the collection receipt amount.'
  if (currencyCode(receipt.currency || statement.currency) !== currencyCode(statement.currency)) return 'The bank credit and collection receipt currencies must match.'
  const used = matchedReceiptIds(imports)
  if (used.has(receiptId)) return 'This collection receipt is already matched to another bank statement row.'
  const reason = String(row.manualMatchReason || '').trim()
  if (reason.length < 8 || reason.length > 500) return 'Manual matches need an explanation of 8–500 characters.'
  if (dateDistanceDays(row.valueDate || row.transactionDate, receipt.receivedDate) > 7 && reason.length < 20) return 'A manual match more than seven days from the receipt date needs an explanation of at least 20 characters.'
  if (!actor?.id) return 'An authenticated workspace user is required to match a bank statement row.'
  return ''
}

export function validateBankStatementImports(nextWorkspace = {}, previousWorkspace = {}, actor = null) {
  try {
    const nextData = nextWorkspace?.workspaceData || {}
    const previousData = previousWorkspace?.workspaceData || {}
    const imports = nextData.BankStatementImports ?? []
    const previousImports = previousData.BankStatementImports ?? []
    const collections = Array.isArray(nextData.Collections) ? nextData.Collections : []
    if (!Array.isArray(imports) || !Array.isArray(previousImports)) return 'Bank statement imports must be stored as a list.'
    if (imports.length > 100 || previousImports.length > 100) return 'The workspace can retain up to 100 bank statement imports.'
    const previousById = new Map()
    for (const statement of previousImports) {
      const id = idOf(statement)
      if (!id || previousById.has(id)) return 'Existing bank statement imports need unique IDs.'
      previousById.set(id, statement)
    }
    const importIds = new Set()
    const rowIds = new Set()
    const nextActiveReceiptIds = new Set()
    const previousRowCount = previousImports.reduce((sum, statement) => sum + (Array.isArray(statement?.rows) ? statement.rows.length : 0), 0)
    const nextRowCount = imports.reduce((sum, statement) => sum + (Array.isArray(statement?.rows) ? statement.rows.length : 0), 0)
    if (nextRowCount > 10000 || previousRowCount > 10000) return 'The workspace can retain up to 10,000 bank statement rows.'

    for (const statement of imports) {
      if (!statement || typeof statement !== 'object' || Array.isArray(statement)) return 'A bank statement import is invalid.'
      if (Object.keys(statement).some((field) => !IMPORT_FIELDS.has(field))) return 'A bank statement import contains unsupported fields.'
      const id = idOf(statement)
      if (!/^[A-Za-z0-9:_-]{1,120}$/.test(id) || importIds.has(id)) return 'Bank statement import IDs must be valid and unique.'
      importIds.add(id)
      if (typeof statement.fileName !== 'string' || !statement.fileName.trim() || statement.fileName.length > 120) return 'A bank statement file name must contain 1–120 characters.'
      if (typeof statement.accountLabel !== 'string' || statement.accountLabel.length > 120) return 'A bank account label must be 120 characters or fewer.'
      if (!/^[A-Z]{3}$/.test(currencyCode(statement.currency))) return 'Choose a valid three-letter statement currency.'
      if (!Array.isArray(statement.rows) || statement.rows.length < 1 || statement.rows.length > 2000) return 'Each bank statement import must contain 1–2,000 rows.'
      const previous = previousById.get(id)
      if (!previous) {
        if (!actor?.id) return 'An authenticated workspace user is required to import a bank statement.'
        if (IMPORT_SERVER_FIELDS.some((field) => Object.hasOwn(statement, field))) return 'Bank statement import metadata and audit history are assigned by the server.'
      } else {
        if (['fileName', 'accountLabel', 'currency'].some((field) => !same(statement[field], previous[field]))) return 'Imported bank statement details are immutable.'
        if (IMPORT_SERVER_FIELDS.some((field) => Object.hasOwn(statement, field) && !same(statement[field], previous[field]))) return 'Bank statement import metadata and audit history cannot be changed.'
        if (!Array.isArray(previous.rows) || statement.rows.length !== previous.rows.length) return 'Imported bank statement rows cannot be added or removed.'
      }

      const previousRows = new Map((previous?.rows || []).map((row) => [idOf(row), row]))
      for (const row of statement.rows) {
        const rowError = validateRowFacts(row, statement)
        if (rowError) return rowError
        const rowId = idOf(row)
        const globalRowId = id + ':' + rowId
        if (rowIds.has(globalRowId)) return 'Bank statement row IDs must be unique within an import.'
        rowIds.add(globalRowId)
        const old = previousRows.get(rowId)
        if (!old) {
          if (previous) return 'Rows cannot be appended to an existing bank statement import; import a new statement instead.'
          if (['status', 'matchedCollectionId', 'manualMatchReason', 'ignoreReason', 'reversalReason', ...ROW_SERVER_FIELDS].some((field) => Object.hasOwn(row, field) && !['status'].includes(field))) return 'Bank statement match and audit fields are assigned through the review workflow.'
          if (row.status && row.status !== 'Unmatched') return 'New bank statement rows must start as Unmatched.'
          if (ROW_SERVER_FIELDS.some((field) => Object.hasOwn(row, field))) return 'Bank statement match metadata is assigned by the server.'
          continue
        }
        if (ROW_FACT_FIELDS.some((field) => !same(row[field], old[field]))) return 'Imported bank transaction facts are immutable.'
        if (ROW_SERVER_FIELDS.some((field) => Object.hasOwn(row, field) && !same(row[field], old[field]))) return 'Bank statement match audit fields cannot be changed.'
        const oldStatus = old.status || 'Unmatched'
        const nextStatus = row.status || oldStatus
        if (nextStatus !== oldStatus) {
          if (oldStatus === 'Unmatched' && nextStatus === 'Matched') {
            const matchError = validateReceiptMatch(row, statement, collections, previousImports, actor)
            if (matchError) return matchError
          } else if (oldStatus === 'Reversed' && nextStatus === 'Matched') {
            const matchError = validateReceiptMatch(row, statement, collections, previousImports, id, actor)
            if (matchError) return matchError
          } else if ((oldStatus === 'Unmatched' || oldStatus === 'Duplicate') && nextStatus === 'Ignored') {
            const reason = String(row.ignoreReason || '').trim()
            if (reason.length < 8 || reason.length > 500) return 'Ignoring a bank statement row needs a reason of 8–500 characters.'
            if (!actor?.id) return 'An authenticated workspace user is required to ignore a bank statement row.'
          } else if (oldStatus === 'Matched' && nextStatus === 'Reversed') {
            const reason = String(row.reversalReason || '').trim()
            if (!actor?.isOwner) return 'Only the agency owner can reverse a bank statement match.'
            if (reason.length < 8 || reason.length > 500) return 'Reversing a bank statement match needs a reason of 8–500 characters.'
          } else {
            return 'This bank statement row cannot make the requested status transition.'
          }
        } else {
          for (const field of ['matchedCollectionId', 'manualMatchReason', 'ignoreReason', 'reversalReason']) {
            if (!same(row[field], old[field])) return 'Bank statement match decisions are immutable after they are recorded.'
          }
        }
        if (nextStatus === 'Matched') {
          const receiptId = String(row.matchedCollectionId || '')
          if (!receiptId || nextActiveReceiptIds.has(receiptId)) return 'A collection receipt can only be matched to one bank statement row.'
          nextActiveReceiptIds.add(receiptId)
          const receipt = collections.find((item) => idOf(item) === receiptId)
          if (!activeReceipt(receipt) || cents(receiptAmount(receipt)) !== cents(row.amount) || currencyCode(receipt.currency || statement.currency) !== currencyCode(statement.currency)) {
            return 'A matched bank statement row must keep its active collection receipt, amount and currency unchanged. Reverse the match before correcting the receipt.'
          }
        }
      }
      if (previous && previousRows.size !== statement.rows.length) return 'Bank statement row history cannot be rewritten.'
    }

    for (const id of previousById.keys()) {
      if (!importIds.has(id)) return 'Bank statement import history cannot be deleted.'
    }
    return ''
  } catch (error) {
    return error?.message || 'Bank statement reconciliation data is invalid.'
  }
}

function findAutomaticReceipt(row, statement, collections, usedReceiptIds) {
  const reference = normalizedReference(row.reference)
  if (row.direction !== 'Credit' || !reference) return null
  const date = row.valueDate || row.transactionDate
  const matches = collections.filter((receipt) => activeReceipt(receipt)
    && !usedReceiptIds.has(idOf(receipt))
    && normalizedReference(receipt.paymentReference) === reference
    && cents(receiptAmount(receipt)) === cents(row.amount)
    && currencyCode(receipt.currency || statement.currency) === currencyCode(statement.currency)
    && dateDistanceDays(date, receipt.receivedDate) <= 7)
  return matches.length === 1 ? matches[0] : null
}

function summarizeRows(rows) {
  const summary = { matchedCount: 0, unmatchedCount: 0, ignoredCount: 0, duplicateCount: 0, reversedCount: 0 }
  for (const row of rows) {
    if (row.status === 'Matched') summary.matchedCount += 1
    else if (row.status === 'Unmatched') summary.unmatchedCount += 1
    else if (row.status === 'Ignored' || row.status === 'Not Applicable') summary.ignoredCount += 1
    else if (row.status === 'Duplicate') summary.duplicateCount += 1
    else if (row.status === 'Reversed') summary.reversedCount += 1
  }
  return {
    ...summary,
    status: summary.unmatchedCount || summary.duplicateCount || summary.reversedCount ? 'Needs Review' : 'Reconciled',
  }
}

export function applyBankStatementAudit(nextWorkspace = {}, previousWorkspace = {}, actor = null, at = new Date().toISOString()) {
  const nextData = nextWorkspace.workspaceData || {}
  const previousData = previousWorkspace?.workspaceData || {}
  const previousImports = Array.isArray(previousData.BankStatementImports) ? previousData.BankStatementImports : []
  const previousById = new Map(previousImports.map((statement) => [idOf(statement), statement]))
  const collections = Array.isArray(nextData.Collections) ? nextData.Collections : []
  const usedReceiptIds = matchedReceiptIds(nextData.BankStatementImports)
  const seenRows = new Map()
  for (const statement of previousImports) {
    for (const row of Array.isArray(statement.rows) ? statement.rows : []) {
      const key = duplicateKey(row, statement)
      if (key && !seenRows.has(key)) seenRows.set(key, { importId: idOf(statement), rowId: idOf(row) })
    }
  }
  const actorId = String(actor?.id || '')
  const actorName = String(actor?.name || 'Workspace user')
  const imports = (Array.isArray(nextData.BankStatementImports) ? nextData.BankStatementImports : []).map((statement) => {
    const id = idOf(statement) || randomUUID()
    const previous = previousById.get(id)
    const previousRows = new Map((previous?.rows || []).map((row) => [idOf(row), row]))
    const events = []
    const rows = statement.rows.map((row) => {
      const rowId = idOf(row) || randomUUID()
      const old = previousRows.get(rowId)
      if (old) {
        const oldStatus = old.status || 'Unmatched'
        const nextStatus = row.status || oldStatus
        if (nextStatus === oldStatus) return old
        if (nextStatus === 'Matched') {
          const receipt = collections.find((item) => idOf(item) === String(row.matchedCollectionId))
          usedReceiptIds.add(String(receipt.id))
          events.push({ at, by: actorId, action: 'manually_matched', rowId, collectionId: String(receipt.id) })
          return {
            ...old,
            status: 'Matched',
            matchedCollectionId: String(receipt.id),
            manualMatchReason: String(row.manualMatchReason || '').trim(),
            matchedAt: at,
            matchedBy: actorId,
            matchedByName: actorName,
            matchMethod: 'Manual',
          }
        }
        if (nextStatus === 'Ignored') {
          events.push({ at, by: actorId, action: 'ignored', rowId, reason: String(row.ignoreReason || '').trim() })
          return { ...old, status: 'Ignored', ignoreReason: String(row.ignoreReason || '').trim(), ignoredAt: at, ignoredBy: actorId }
        }
        if (nextStatus === 'Reversed') {
          events.push({ at, by: actorId, action: 'match_reversed', rowId, collectionId: String(old.matchedCollectionId || ''), reason: String(row.reversalReason || '').trim() })
          return { ...old, status: 'Reversed', reversalReason: String(row.reversalReason || '').trim(), reversedAt: at, reversedBy: actorId }
        }
        return old
      }

      const key = duplicateKey(row, statement)
      const duplicate = key ? seenRows.get(key) : null
      if (duplicate) {
        events.push({ at, by: actorId, action: 'duplicate_detected', rowId, duplicateOfRowId: duplicate.rowId })
        seenRows.set(key, duplicate)
        return { ...row, id: rowId, status: 'Duplicate', duplicateOfRowId: duplicate.rowId, duplicateReason: 'Same bank reference, amount, date and direction already imported.' }
      }
      seenRows.set(key, { importId: id, rowId })
      if (row.direction === 'Debit') {
        return { ...row, id: rowId, status: 'Not Applicable' }
      }
      const receipt = findAutomaticReceipt(row, statement, collections, usedReceiptIds)
      if (receipt) {
        usedReceiptIds.add(idOf(receipt))
        events.push({ at, by: 'system', action: 'automatically_matched', rowId, collectionId: idOf(receipt) })
        return {
          ...row,
          id: rowId,
          status: 'Matched',
          matchedCollectionId: idOf(receipt),
          matchedAt: at,
          matchedBy: 'system',
          matchedByName: 'Automatic reconciliation',
          matchMethod: 'Exact reference + amount + date',
        }
      }
      return { ...row, id: rowId, status: 'Unmatched' }
    })
    const summary = summarizeRows(rows)
    const history = previous
      ? [...(Array.isArray(previous.history) ? previous.history : []), ...events]
      : [{ at, by: actorId, action: 'imported', rowCount: rows.length }, ...events]
    return {
      ...previous,
      ...statement,
      id,
      importedAt: previous?.importedAt || at,
      importedBy: previous?.importedBy || actorId,
      importedByName: previous?.importedByName || actorName,
      createdAt: previous?.createdAt || at,
      createdBy: previous?.createdBy || actorId,
      rows,
      ...summary,
      history,
    }
  })
  return { ...nextWorkspace, workspaceData: { ...nextData, BankStatementImports: imports } }
}
