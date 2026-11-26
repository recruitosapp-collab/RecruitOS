import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { applyCollectionFollowUpAudit, validateCollectionFollowUps } from './collectionFollowUps.js'

const at = '2026-11-26T04:00:00.000Z'
const actor = { id: 'user-1', name: 'Finance Owner' }
const base = () => ({
  clients: [{ id: 'client-1', company: 'Acme Ltd' }],
  workspaceData: {
    Invoices: [{ id: 'inv-1', invoice: 'INV-001', clientId: 'client-1', client: 'Acme Ltd', amount: 1000, status: 'Sent', dueDate: '2026-11-20', adjustments: [] }],
    Collections: [],
    CollectionFollowUps: [],
  },
})
const draft = (overrides = {}) => ({
  id: 'fu-new',
  invoiceId: 'inv-1',
  clientId: 'client-1',
  outcome: 'No Answer',
  note: 'Called accounts payable',
  nextFollowUpDate: '2026-11-27',
  ...overrides,
})
const withFollowUp = (item, workspace = base()) => ({
  ...workspace,
  workspaceData: { ...workspace.workspaceData, CollectionFollowUps: [item] },
})

test('accepts an invoice-linked follow-up for an outstanding invoice in the same workspace', () => {
  assert.equal(validateCollectionFollowUps(withFollowUp(draft()), base(), actor, at), '')
})

test('rejects invoice or client IDs that are not present in the tenant workspace', () => {
  assert.match(validateCollectionFollowUps(withFollowUp(draft({ invoiceId: 'other-invoice' })), base(), actor, at), /exists in this workspace/)
  assert.match(validateCollectionFollowUps(withFollowUp(draft({ clientId: 'other-client' })), base(), actor, at), /exists in this workspace/)
})

test('rejects a client ID that does not match the invoice client even when names are similar', () => {
  const workspace = base()
  workspace.clients.push({ id: 'client-2', company: 'Acme Ltd' })
  assert.match(validateCollectionFollowUps(withFollowUp(draft({ clientId: 'client-2' }), workspace), workspace, actor, at), /must match the linked invoice client/)
})

test('rejects ambiguous legacy invoice-to-client name links', () => {
  const workspace = base()
  delete workspace.workspaceData.Invoices[0].clientId
  workspace.clients.push({ id: 'client-2', company: 'Acme Ltd' })
  assert.match(validateCollectionFollowUps(withFollowUp(draft(), workspace), workspace, actor, at), /must match the linked invoice client/)
})

test('rejects drafts, cancelled, credited and fully paid invoices', () => {
  for (const status of ['Draft', 'Approved', 'Cancelled', 'Credited', 'Paid']) {
    const workspace = base()
    workspace.workspaceData.Invoices[0].status = status
    workspace.workspaceData.Collections.push({ id: 'receipt-1', invoiceId: 'inv-1', received: 1000, status: 'Collected' })
    assert.match(validateCollectionFollowUps(withFollowUp(draft(), workspace), workspace, actor, at), /issued invoices|outstanding balance/)
  }
})

test('reconciles legacy and split allocations while ignoring voided receipts', () => {
  const workspace = base()
  workspace.workspaceData.Invoices[0].status = 'Partially Paid'
  workspace.workspaceData.Collections.push(
    { id: 'legacy', invoiceId: 'inv-1', received: 300, status: 'Partial' },
    { id: 'split', received: 200, allocations: [{ invoiceId: 'inv-1', amount: 200 }], status: 'Partial' },
    { id: 'voided', invoiceId: 'inv-1', received: 500, voidedAt: at, status: 'Voided' },
  )
  assert.equal(validateCollectionFollowUps(withFollowUp(draft(), workspace), workspace, actor, at), '')
  workspace.workspaceData.Collections[1].allocations[0].amount = 700
  assert.match(validateCollectionFollowUps(withFollowUp(draft(), workspace), workspace, actor, at), /no outstanding balance/)
})

test('requires a supported outcome and bounded notes', () => {
  assert.match(validateCollectionFollowUps(withFollowUp(draft({ outcome: 'Paid' })), base(), actor, at), /supported collection follow-up outcome/)
  assert.match(validateCollectionFollowUps(withFollowUp(draft({ note: 'x'.repeat(1001) })), base(), actor, at), /1,000 characters/)
})

test('Promise to Pay requires a valid promised date and a later next action', () => {
  assert.match(validateCollectionFollowUps(withFollowUp(draft({ outcome: 'Promise to Pay' })), base(), actor, at), /promised payment date/)
  assert.match(validateCollectionFollowUps(withFollowUp(draft({ outcome: 'Promise to Pay', promisedPaymentDate: '2026-11-28', nextFollowUpDate: '' })), base(), actor, at), /needs a next follow-up date/)
  assert.match(validateCollectionFollowUps(withFollowUp(draft({ outcome: 'Promise to Pay', promisedPaymentDate: '2026-11-29', nextFollowUpDate: '2026-11-28' })), base(), actor, at), /cannot be earlier/)
  assert.equal(validateCollectionFollowUps(withFollowUp(draft({ outcome: 'Promise to Pay', promisedPaymentDate: '2026-11-28', nextFollowUpDate: '2026-11-29' })), base(), actor, at), '')
})

test('Disputed and Escalated outcomes require a reason and a next follow-up date', () => {
  assert.match(validateCollectionFollowUps(withFollowUp(draft({ outcome: 'Disputed', note: 'Issue' })), base(), actor, at), /at least 8 characters/)
  assert.match(validateCollectionFollowUps(withFollowUp(draft({ outcome: 'Escalated', nextFollowUpDate: '' })), base(), actor, at), /need a next follow-up date/)
  assert.equal(validateCollectionFollowUps(withFollowUp(draft({ outcome: 'Disputed', note: 'Invoice amount disputed', nextFollowUpDate: '2026-11-30' })), base(), actor, at), '')
})

test('rejects invalid or past next-action dates', () => {
  assert.match(validateCollectionFollowUps(withFollowUp(draft({ nextFollowUpDate: '2026-02-30' })), base(), actor, at), /valid date today or later/)
  assert.match(validateCollectionFollowUps(withFollowUp(draft({ nextFollowUpDate: '2026-11-25' })), base(), actor, at), /valid date today or later/)
})

test('existing events accept a client echo without audit fields but reject business or audit changes', () => {
  const existing = { id: 'fu-new', invoiceId: 'inv-1', clientId: 'client-1', outcome: 'No Answer', note: 'Called', nextFollowUpDate: '', promisedPaymentDate: '', ownerId: 'user-1', ownerName: 'Finance Owner', contactedAt: at, createdAt: at, createdBy: 'user-1', invoiceNumberSnapshot: 'INV-001', clientNameSnapshot: 'Acme Ltd', history: [{ at, by: 'user-1', action: 'recorded' }] }
  const previous = withFollowUp(existing)
  const clientEcho = withFollowUp({ id: existing.id, invoiceId: existing.invoiceId, clientId: existing.clientId, outcome: existing.outcome, note: existing.note, nextFollowUpDate: existing.nextFollowUpDate, promisedPaymentDate: existing.promisedPaymentDate }, previous)
  assert.equal(validateCollectionFollowUps(clientEcho, previous, actor, at), '')
  assert.match(validateCollectionFollowUps(withFollowUp({ ...clientEcho.workspaceData.CollectionFollowUps[0], note: 'Changed note' }, previous), previous, actor, at), /immutable/)
  assert.match(validateCollectionFollowUps(withFollowUp({ ...existing, ownerId: 'attacker' }, previous), previous, actor, at), /cannot be changed/)
  const removed = { ...previous, workspaceData: { ...previous.workspaceData, CollectionFollowUps: [] } }
  assert.match(validateCollectionFollowUps(removed, previous, actor, at), /cannot be deleted/)
})

test('protects linked invoice and client records from deletion', () => {
  const existing = { id: 'fu-new', invoiceId: 'inv-1', clientId: 'client-1', outcome: 'No Answer', note: '', nextFollowUpDate: '', promisedPaymentDate: '', ownerId: 'user-1', ownerName: 'Finance Owner', contactedAt: at, createdAt: at, createdBy: 'user-1', invoiceNumberSnapshot: 'INV-001', clientNameSnapshot: 'Acme Ltd', history: [{ at, by: 'user-1', action: 'recorded' }] }
  const previous = withFollowUp(existing)
  const noInvoice = { ...previous, workspaceData: { ...previous.workspaceData, Invoices: [] } }
  assert.match(validateCollectionFollowUps(noInvoice, previous, actor, at), /Invoices linked/)
  const noClient = { ...previous, clients: [] }
  assert.match(validateCollectionFollowUps(noClient, previous, actor, at), /Clients linked/)
  const relinked = { ...previous, workspaceData: { ...previous.workspaceData, Invoices: [{ ...previous.workspaceData.Invoices[0], clientId: 'client-2' }] }, clients: [...previous.clients, { id: 'client-2', company: 'Other Ltd' }] }
  assert.match(validateCollectionFollowUps(relinked, previous, actor, at), /Invoice client linkage cannot change/)
})

test('rejects client-supplied owner, timestamp and audit fields on new events', () => {
  assert.match(validateCollectionFollowUps(withFollowUp(draft({ ownerId: 'attacker' })), base(), actor, at), /assigned by the server/)
  assert.match(validateCollectionFollowUps(withFollowUp(draft({ history: [] })), base(), actor, at), /assigned by the server/)
})

test('requires an authenticated actor for a new collection follow-up', () => {
  assert.match(validateCollectionFollowUps(withFollowUp(draft()), base(), null, at), /authenticated workspace user/)
})

test('server audit preserves the stable client ID and stamps owner, time, snapshots and immutable history', () => {
  const next = withFollowUp(draft())
  const audited = applyCollectionFollowUpAudit(next, base(), actor, at)
  const [saved] = audited.workspaceData.CollectionFollowUps
  assert.equal(saved.id, 'fu-new')
  assert.equal(saved.ownerId, actor.id)
  assert.equal(saved.ownerName, actor.name)
  assert.equal(saved.createdBy, actor.id)
  assert.equal(saved.contactedAt, at)
  assert.equal(saved.invoiceNumberSnapshot, 'INV-001')
  assert.equal(saved.clientNameSnapshot, 'Acme Ltd')
  assert.deepEqual(saved.history, [{ at, by: actor.id, action: 'recorded' }])
})

test('workspace API validates and returns stamped follow-ups before persisting tenant-scoped workspace data', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const source = await readFile(join(root, 'server/index.js'), 'utf8')
  assert.match(source, /import \{ applyCollectionFollowUpAudit, validateCollectionFollowUps \} from '\.\/collectionFollowUps\.js'/)
  assert.match(source, /const workspaceDataFields = \[[^\]]*'CollectionFollowUps'/)
  assert.match(source, /CollectionFollowUps: 'Collections'/)
  assert.match(source, /'Invoices', 'Collections', 'CollectionFollowUps'/)
  const validationIndex = source.indexOf('collectionFollowUpError = validateCollectionFollowUps(merged, current, actor)')
  const auditIndex = source.indexOf('applyCollectionFollowUpAudit(financeAudited, current, actor)')
  const persistIndex = source.indexOf('await writeStore(workspaceFile, interviewAudited)')
  const responseIndex = source.indexOf('collectionFollowUps: savedCollectionFollowUps')
  assert.ok(validationIndex >= 0 && auditIndex > validationIndex && persistIndex > auditIndex && responseIndex > persistIndex)
  const storage = await readFile(join(root, 'src/workspaceStorage.js'), 'utf8')
  const app = await readFile(join(root, 'src/App.jsx'), 'utf8')
  const ui = await readFile(join(root, 'src/WorkspaceModules.jsx'), 'utf8')
  assert.match(storage, /return result/)
  assert.match(app, /savedById/)
  assert.match(ui, /Invoice follow-up log/)
  assert.match(ui, /Collection follow-ups due/)
})
