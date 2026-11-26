import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { applyBankStatementAudit, validateBankStatementImports } from './bankStatementReconciliation.js'
import { parseBankStatementCsv } from '../src/bankStatementCsv.js'

const at = '2026-11-26T06:00:00.000Z'
const actor = { id: 'finance-1', name: 'Finance Manager', isOwner: false }
const owner = { id: 'owner-1', name: 'Agency Owner', isOwner: true }
const receipt = (overrides = {}) => ({
  id: 'receipt-1',
  received: 100,
  receivedDate: '2026-11-26',
  paymentReference: 'UTR-123',
  paymentMethod: 'Bank Transfer',
  currency: 'INR',
  status: 'Collected',
  ...overrides,
})
const base = (overrides = {}) => ({
  clients: [{ id: 'client-1', company: 'Acme Ltd' }],
  workspaceData: {
    Collections: [receipt()],
    BankStatementImports: [],
    ...overrides,
  },
})
const row = (overrides = {}) => ({
  id: 'row-1',
  transactionDate: '2026-11-26',
  valueDate: '',
  description: 'Acme Ltd payment',
  reference: 'UTR123',
  amount: 100,
  direction: 'Credit',
  currency: 'INR',
  status: 'Unmatched',
  ...overrides,
})
const statement = (rows = [row()], overrides = {}) => ({
  id: 'statement-1',
  fileName: 'bank-november.csv',
  accountLabel: 'HDFC current account',
  currency: 'INR',
  rows,
  ...overrides,
})
const withImport = (workspace = base(), value = statement()) => ({
  ...workspace,
  workspaceData: { ...workspace.workspaceData, BankStatementImports: [...(workspace.workspaceData.BankStatementImports || []), value] },
})
const replaceRows = (workspace, rows, importId = 'statement-1') => ({
  ...workspace,
  workspaceData: {
    ...workspace.workspaceData,
    BankStatementImports: workspace.workspaceData.BankStatementImports.map((item) => item.id === importId ? { ...item, rows } : item),
  },
})

test('accepts a bounded tenant-local CSV statement with immutable transaction facts', () => {
  assert.equal(validateBankStatementImports(withImport(), base(), actor), '')
})

test('rejects missing actor when a new statement is imported', () => {
  assert.match(validateBankStatementImports(withImport(), base(), null), /authenticated workspace user/)
})

test('rejects forged import metadata and server audit history', () => {
  assert.match(validateBankStatementImports(withImport(base(), statement([row()], { importedBy: 'attacker' })), base(), actor), /assigned by the server/)
})

test('rejects malformed statement rows, unsupported fields and invalid amounts', () => {
  assert.match(validateBankStatementImports(withImport(base(), statement([row({ amount: -1 })])), base(), actor), /positive and limited to two decimal places/)
  assert.match(validateBankStatementImports(withImport(base(), statement([row({ unexpected: true })])), base(), actor), /unsupported fields/)
  assert.match(validateBankStatementImports(withImport(base(), statement([row({ transactionDate: '26-11-2026' })])), base(), actor), /transaction date/)
})

test('rejects mixed currencies within a statement', () => {
  assert.match(validateBankStatementImports(withImport(base(), statement([row({ currency: 'USD' })])), base(), actor), /statement currency/)
})

test('automatically matches only a unique exact reference, amount, currency and date-window receipt', () => {
  const next = withImport()
  assert.equal(validateBankStatementImports(next, base(), actor), '')
  const audited = applyBankStatementAudit(next, base(), actor, at)
  const [saved] = audited.workspaceData.BankStatementImports
  assert.equal(saved.rows[0].status, 'Matched')
  assert.equal(saved.rows[0].matchedCollectionId, 'receipt-1')
  assert.equal(saved.rows[0].matchMethod, 'Exact reference + amount + date')
  assert.equal(saved.matchedCount, 1)
  assert.equal(saved.status, 'Reconciled')
})

test('does not auto-match when the bank reference differs or is absent', () => {
  const audited = applyBankStatementAudit(withImport(base(), statement([row({ reference: 'OTHER' })])), base(), actor, at)
  assert.equal(audited.workspaceData.BankStatementImports[0].rows[0].status, 'Unmatched')
})

test('does not change payment receipts or invoice balances when a bank row is matched', () => {
  const previous = base()
  const next = withImport(previous)
  const audited = applyBankStatementAudit(next, previous, actor, at)
  assert.deepEqual(audited.workspaceData.Collections, previous.workspaceData.Collections)
})

test('uses the bank account label when identifying duplicate statement rows', () => {
  const previous = base({ Collections: [] })
  const first = applyBankStatementAudit(withImport(previous, statement([row({ reference: 'UTR-SAME' })], { accountLabel: 'Account A' })), previous, actor, at)
  const secondStatement = statement([row({ id: 'row-2', reference: 'UTR-SAME' })], { id: 'statement-2', fileName: 'second.csv', accountLabel: 'Account B' })
  const next = {
    ...first,
    workspaceData: { ...first.workspaceData, BankStatementImports: [...first.workspaceData.BankStatementImports, secondStatement] },
  }
  const audited = applyBankStatementAudit(next, first, actor, at)
  assert.equal(audited.workspaceData.BankStatementImports[1].rows[0].status, 'Unmatched')
})

test('does not match a pending collection record as a received payment', () => {
  const previous = base({ Collections: [receipt({ status: 'Pending' })] })
  const audited = applyBankStatementAudit(withImport(previous), previous, actor, at)
  assert.equal(audited.workspaceData.BankStatementImports[0].rows[0].status, 'Unmatched')
})

test('requires a longer explanation when a manual match is more than seven days apart', () => {
  const previous = base({ Collections: [receipt({ receivedDate: '2026-11-01' })] })
  const imported = applyBankStatementAudit(withImport(previous, statement([row({ reference: '' })])), previous, actor, at)
  const saved = imported.workspaceData.BankStatementImports[0].rows[0]
  const shortReason = { ...saved, status: 'Matched', matchedCollectionId: 'receipt-1', manualMatchReason: 'Checked UTR' }
  assert.match(validateBankStatementImports(replaceRows(imported, [shortReason]), imported, actor), /at least 20 characters/)
  const detailedReason = { ...shortReason, manualMatchReason: 'Bank narration and client remittance were checked against the statement and ledger' }
  assert.equal(validateBankStatementImports(replaceRows(imported, [detailedReason]), imported, actor), '')
})

test('does not auto-match a reference outside the seven-day settlement window', () => {
  const previous = base({ Collections: [receipt({ receivedDate: '2026-11-01' })] })
  const audited = applyBankStatementAudit(withImport(previous, statement([row({ transactionDate: '2026-11-26' })])), previous, actor, at)
  assert.equal(audited.workspaceData.BankStatementImports[0].rows[0].status, 'Unmatched')
})

test('does not auto-match an ambiguous reference shared by multiple receipts', () => {
  const previous = base({ Collections: [receipt(), receipt({ id: 'receipt-2' })] })
  const audited = applyBankStatementAudit(withImport(previous), previous, actor, at)
  assert.equal(audited.workspaceData.BankStatementImports[0].rows[0].status, 'Unmatched')
})

test('flags duplicate statement transactions instead of matching them twice', () => {
  const duplicate = row({ id: 'row-2' })
  const audited = applyBankStatementAudit(withImport(base(), statement([row(), duplicate])), base(), actor, at)
  const saved = audited.workspaceData.BankStatementImports[0]
  assert.equal(saved.rows[0].status, 'Matched')
  assert.equal(saved.rows[1].status, 'Duplicate')
  assert.equal(saved.rows[1].duplicateOfRowId, 'row-1')
  assert.equal(saved.duplicateCount, 1)
  assert.equal(saved.status, 'Needs Review')
})

test('keeps debit transactions as non-applicable evidence rather than collection receipts', () => {
  const audited = applyBankStatementAudit(withImport(base(), statement([row({ direction: 'Debit', reference: 'DEBIT-1' })])), base(), actor, at)
  assert.equal(audited.workspaceData.BankStatementImports[0].rows[0].status, 'Not Applicable')
})

test('manual matching requires a reason and exact amount/currency', () => {
  const imported = applyBankStatementAudit(withImport(base({ Collections: [receipt({ received: 101 })] }), statement([row({ reference: '' })])), base({ Collections: [receipt({ received: 101 })] }), actor, at)
  const saved = imported.workspaceData.BankStatementImports[0]
  const candidate = { ...saved.rows[0], status: 'Matched', matchedCollectionId: 'receipt-1', manualMatchReason: 'Bank narration and client remittance confirmed' }
  const next = replaceRows(imported, [candidate])
  assert.equal(validateBankStatementImports(next, imported, actor), '')
  assert.match(validateBankStatementImports(replaceRows(imported, [{ ...candidate, manualMatchReason: 'short' }]), imported, actor), /8–500 characters/)
  assert.match(validateBankStatementImports(replaceRows(imported, [{ ...candidate, amount: 100 }]), imported, actor), /transaction facts are immutable/)
  const amountMismatchBase = base({ Collections: [receipt({ received: 99 })] })
  const amountMismatchImport = applyBankStatementAudit(withImport(amountMismatchBase, statement([row({ reference: '' })])), amountMismatchBase, actor, at)
  const amountMismatchRow = { ...amountMismatchImport.workspaceData.BankStatementImports[0].rows[0], status: 'Matched', matchedCollectionId: 'receipt-1', manualMatchReason: 'Bank narration and client remittance confirmed' }
  assert.match(validateBankStatementImports(replaceRows(amountMismatchImport, [amountMismatchRow]), amountMismatchImport, actor), /amount must exactly equal/)
  assert.match(validateBankStatementImports(replaceRows(imported, [{ ...candidate, currency: 'USD' }]), imported, actor), /statement currency/)
})

test('stamps manual match actor and time on the server', () => {
  const imported = applyBankStatementAudit(withImport(base(), statement([row({ reference: '' })])), base(), actor, at)
  const saved = imported.workspaceData.BankStatementImports[0]
  const candidate = { ...saved.rows[0], status: 'Matched', matchedCollectionId: 'receipt-1', manualMatchReason: 'Bank narration and client remittance confirmed' }
  const audited = applyBankStatementAudit(replaceRows(imported, [candidate]), imported, actor, at)
  const matched = audited.workspaceData.BankStatementImports[0].rows[0]
  assert.equal(matched.matchedBy, actor.id)
  assert.equal(matched.matchedAt, at)
  assert.equal(matched.matchMethod, 'Manual')
})

test('prevents one collection receipt from being matched to multiple bank rows', () => {
  const previous = base({ BankStatementImports: [statement([row({ status: 'Matched', matchedCollectionId: 'receipt-1', matchedAt: at, matchedBy: actor.id, matchedByName: actor.name, matchMethod: 'Manual', manualMatchReason: 'Prior reviewed match' })]) })
  const next = withImport(previous, statement([row({ id: 'row-2', reference: '' })], { id: 'statement-2', fileName: 'bank-december.csv' }))
  const imported = applyBankStatementAudit(next, previous, actor, at)
  const newImport = imported.workspaceData.BankStatementImports[1]
  const candidate = { ...newImport.rows[0], status: 'Matched', matchedCollectionId: 'receipt-1', manualMatchReason: 'Second statement reviewed' }
  assert.match(validateBankStatementImports(replaceRows(imported, [candidate], 'statement-2'), imported, actor), /already matched/)
})

test('requires a reason to ignore unmatched or duplicate rows', () => {
  const imported = applyBankStatementAudit(withImport(base(), statement([row({ reference: 'NO-MATCH' })])), base(), actor, at)
  const saved = imported.workspaceData.BankStatementImports[0]
  assert.match(validateBankStatementImports(replaceRows(imported, [{ ...saved.rows[0], status: 'Ignored', ignoreReason: 'no' }]), imported, actor), /8–500 characters/)
  const next = replaceRows(imported, [{ ...saved.rows[0], status: 'Ignored', ignoreReason: 'Bank debit belongs to an unrelated transfer' }])
  assert.equal(validateBankStatementImports(next, imported, actor), '')
})

test('only the agency owner can reverse a match and a reason is mandatory', () => {
  const imported = applyBankStatementAudit(withImport(), base(), actor, at)
  const saved = imported.workspaceData.BankStatementImports[0]
  const reversed = { ...saved.rows[0], status: 'Reversed', reversalReason: 'Original receipt reference was incorrectly mapped' }
  assert.match(validateBankStatementImports(replaceRows(imported, [reversed]), imported, actor), /Only the agency owner/)
  assert.match(validateBankStatementImports(replaceRows(imported, [{ ...reversed, reversalReason: 'short' }]), imported, owner), /8–500 characters/)
  assert.equal(validateBankStatementImports(replaceRows(imported, [reversed]), imported, owner), '')
})

test('allows a reviewed owner reversal followed by a new audited manual match', () => {
  const imported = applyBankStatementAudit(withImport(), base(), actor, at)
  const saved = imported.workspaceData.BankStatementImports[0]
  const reversed = { ...saved.rows[0], status: 'Reversed', reversalReason: 'Original receipt reference was incorrectly mapped' }
  const reversedWorkspace = replaceRows(imported, [reversed])
  const reversedAudited = applyBankStatementAudit(reversedWorkspace, imported, owner, at)
  const rematched = { ...reversedAudited.workspaceData.BankStatementImports[0].rows[0], status: 'Matched', matchedCollectionId: 'receipt-2', manualMatchReason: 'Corrected to the verified second receipt' }
  const withSecondReceipt = {
    ...reversedAudited,
    workspaceData: {
      ...reversedAudited.workspaceData,
      Collections: [...reversedAudited.workspaceData.Collections, receipt({ id: 'receipt-2', paymentReference: 'OTHER-REF' })],
    },
  }
  const next = replaceRows(withSecondReceipt, [rematched])
  assert.equal(validateBankStatementImports(next, withSecondReceipt, owner), '')
  const audited = applyBankStatementAudit(next, withSecondReceipt, owner, at)
  assert.equal(audited.workspaceData.BankStatementImports[0].rows[0].matchedCollectionId, 'receipt-2')
  assert.equal(audited.workspaceData.BankStatementImports[0].rows[0].matchMethod, 'Manual')
})

test('prevents voiding or changing a receipt while an active bank match references it', () => {
  const imported = applyBankStatementAudit(withImport(), base(), actor, at)
  const voided = { ...receipt(), status: 'Voided', voidedAt: at, voidReason: 'Correction' }
  const next = {
    ...imported,
    workspaceData: { ...imported.workspaceData, Collections: [voided] },
  }
  assert.match(validateBankStatementImports(next, imported, owner), /keep its active collection receipt/)
})

test('prevents editing, appending to or deleting imported statement rows', () => {
  const imported = applyBankStatementAudit(withImport(), base(), actor, at)
  const saved = imported.workspaceData.BankStatementImports[0]
  assert.match(validateBankStatementImports(replaceRows(imported, [{ ...saved.rows[0], description: 'Changed' }]), imported, actor), /transaction facts are immutable/)
  assert.match(validateBankStatementImports(replaceRows(imported, [...saved.rows, row({ id: 'row-2' })]), imported, actor), /cannot be added or removed/)
  assert.match(validateBankStatementImports({ ...imported, workspaceData: { ...imported.workspaceData, BankStatementImports: [] } }, imported, actor), /cannot be deleted/)
})

test('CSV parser accepts quoted narration, common date formats and two-column credits/debits', () => {
  const parsed = parseBankStatementCsv('Date,Narration,UTR,Credit,Debit,Currency\n26/11/2026,"ACME, monthly payment",UTR-123,100.00,,INR\n2026-11-27,Office supplies,DB-1,,20.50,INR')
  assert.equal(parsed.rows.length, 2)
  assert.equal(parsed.rows[0].description, 'ACME, monthly payment')
  assert.equal(parsed.rows[0].direction, 'Credit')
  assert.equal(parsed.rows[1].direction, 'Debit')
  assert.equal(parsed.currency, 'INR')
})

test('CSV parser rejects missing required columns, malformed dates and conflicting directions', () => {
  assert.throws(() => parseBankStatementCsv('Narration,Credit,Debit\nAcme,10,'), /date and description/)
  assert.throws(() => parseBankStatementCsv('Date,Description,Credit,Debit\n31/02/2026,Acme,10,'), /transaction date is invalid/)
  assert.throws(() => parseBankStatementCsv('Date,Description,Amount,Direction\n26/11/2026,Acme,10,DR'), /amount sign conflicts/)
  assert.throws(() => parseBankStatementCsv('Date,Description,Credit,Debit\n26/11/2026,Acme,10,5'), /one positive Credit or Debit/)
})

test('CSV parser rejects mixed currencies and unclosed quoted fields', () => {
  assert.throws(() => parseBankStatementCsv('Date,Description,Credit,Debit,Currency\n26/11/2026,Acme,10,,INR\n27/11/2026,Acme,10,,USD'), /Mixed-currency/)
  assert.throws(() => parseBankStatementCsv('Date,Description,Credit,Debit\n26/11/2026,"Acme,10,'), /unclosed quoted field/)
})

test('workspace route, role mapping, entitlement, backup compatibility and UI response wiring are present', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const server = await readFile(join(root, 'server/index.js'), 'utf8')
  const app = await readFile(join(root, 'src/App.jsx'), 'utf8')
  const ui = await readFile(join(root, 'src/WorkspaceModules.jsx'), 'utf8')
  assert.match(server, /import \{ applyBankStatementAudit, validateBankStatementImports \} from '\.\/bankStatementReconciliation\.js'/)
  assert.match(server, /BankStatementImports: 'Collections'/)
  assert.match(server, /'BankStatementImports'/)
  assert.match(server, /advanced_finance/)
  assert.match(server, /validateBankStatementImports\(merged, current, actor\)/)
  assert.match(server, /applyBankStatementAudit\(followUpAudited, current, actor\)/)
  assert.match(server, /bankStatementImports: savedBankStatementImports/)
  assert.match(server, /key === 'BankStatementImports' && payload\.workspace\.workspaceData\[key\] === undefined/)
  assert.ok(server.includes("if (!Array.isArray(input.workspaceData?.BankStatementImports))"))
  assert.ok(server.includes("merged.workspaceData.BankStatementImports = current?.workspaceData?.BankStatementImports || []"))
  assert.match(app, /BankStatementImports: \[\]/)
  assert.match(app, /result\?\.bankStatementImports/)
  assert.match(ui, /BankStatementReconciliation from '\.\/BankStatementReconciliation\.jsx'/)
  assert.match(ui, /BankStatementReconciliation imports=/)
})
