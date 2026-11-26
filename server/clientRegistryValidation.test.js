import test from 'node:test'
import assert from 'node:assert/strict'
import { applyClientAudit, validateClientWorkspace } from './clientRegistryValidation.js'

const client = (overrides = {}) => ({
  id: 'client-1', recordCode: 'CLT-001', company: 'Northstar Systems',
  status: 'Lead', leadStage: 'New', contacts: [], activities: [], ...overrides,
})
const workspace = (clients = [client()], workspaceData = {}) => ({ clients, workspaceData })

test('accepts a valid client register and server-stamps new records', () => {
  const next = workspace([client({ activities: [{ id: 'browser-id', action: 'Lead created', details: '', at: '2026-11-27T00:00:00.000Z' }] })])
  const audited = applyClientAudit(next, null, { id: 'user-1' }, { at: '2026-11-27T00:01:00.000Z', createId: () => 'server-id' })
  assert.equal(validateClientWorkspace(audited), '')
  assert.equal(audited.clients[0].createdBy, 'user-1')
  assert.equal(audited.clients[0].activities[0].by, 'user-1')
  assert.equal(audited.clients[0].activities[0].at, '2026-11-27T00:01:00.000Z')
})

test('rejects duplicate client IDs and codes', () => {
  assert.match(validateClientWorkspace(workspace([client(), client() ])), /IDs/)
  assert.match(validateClientWorkspace(workspace([client(), client({ id: 'client-2', company: 'Other', recordCode: 'clt-001' })])), /codes/)
})

test('rejects malformed company, status and follow-up date', () => {
  assert.match(validateClientWorkspace(workspace([client({ company: ' ' })])), /company name/)
  assert.match(validateClientWorkspace(workspace([client({ status: 'Unknown' })])), /status/)
  assert.match(validateClientWorkspace(workspace([client({ followUp: '2026-02-30' })])), /calendar date/)
})

test('rejects invalid and duplicate contact identities', () => {
  assert.match(validateClientWorkspace(workspace([client({ contacts: [{ id: 'x', name: 'A' }, { id: 'x', name: 'B' }] })])), /unique/)
  assert.match(validateClientWorkspace(workspace([client({ contacts: [{ id: 'primary', name: 'A' }] })])), /different from primary/)
})

test('allows contact removal as a retained soft-delete while preserving activity history', () => {
  const previous = workspace([client({ contacts: [{ id: 'contact-1', name: 'Asha', title: 'HR', email: 'asha@example.com', phone: '' }] })])
  assert.equal(validateClientWorkspace(workspace([client()]), previous), '')
})

test('preserves existing client activity history as append-only', () => {
  const previous = workspace([client({
    contacts: [{ id: 'contact-1', name: 'Asha', title: 'HR', email: 'asha@example.com', phone: '' }],
    activities: [{ id: 'activity-1', action: 'Lead created', details: '', at: '2026-11-26T00:00:00.000Z', by: 'user-1' }],
  })])
  assert.match(validateClientWorkspace(workspace([client({ contacts: [{ id: 'contact-1', name: 'Changed', title: 'HR', email: 'asha@example.com', phone: '' }] })]), previous), /contact facts are immutable/)
  const activityOnlyPrevious = workspace([client({ activities: [{ id: 'activity-1', action: 'Lead created', details: '', at: '2026-11-26T00:00:00.000Z', by: 'user-1' }] })])
  assert.match(validateClientWorkspace(workspace([client({ activities: [] })]), activityOnlyPrevious), /activity history is append-only/)
})

test('rejects removal of a client and mutation of an assigned client code', () => {
  const previous = workspace([client()])
  assert.match(validateClientWorkspace(workspace([]), previous), /cannot be deleted/)
  assert.match(validateClientWorkspace(workspace([client({ recordCode: 'CLT-002' })]), previous), /cannot be changed/)
  const legacy = workspace([client({ recordCode: '' })])
  assert.match(validateClientWorkspace(workspace([client()]), legacy), /cannot be changed/)
})

test('rejects unresolved invoice and payment client references', () => {
  assert.match(validateClientWorkspace(workspace([client()], { Invoices: [{ clientId: 'missing', client: 'Other' }] }), null), /invoice references a client/)
  assert.match(validateClientWorkspace(workspace([client()], { Collections: [{ clientId: 'missing' }] }), null), /payment receipt references a client/)
})

test('allows historical invoice company snapshots to differ while requiring an explicit client ID', () => {
  assert.equal(validateClientWorkspace(workspace([client()], { Invoices: [{ clientId: 'client-1', client: 'Former Company Name' }] }), null), '')
  assert.match(validateClientWorkspace(workspace([client()], { Invoices: [{ clientId: 'missing', client: 'Former Company Name' }] }), null), /invoice references a client/)
})

test('preserves unchanged audit metadata and stamps only changed client snapshots', () => {
  const previous = workspace([client({
    createdAt: '2026-11-20T00:00:00.000Z', createdBy: 'creator',
    updatedAt: '2026-11-25T00:00:00.000Z', updatedBy: 'editor',
    activities: [{ id: 'activity-1', action: 'Lead created', details: '', at: '2026-11-20T00:00:00.000Z', by: 'creator' }],
  })])
  const unchanged = applyClientAudit(workspace([client(previous.clients[0])]), previous, { id: 'other' }, { at: '2026-11-27T00:00:00.000Z' })
  assert.equal(unchanged.clients[0].updatedBy, 'editor')
  const changed = applyClientAudit(workspace([client({ ...previous.clients[0], city: 'Delhi' })]), previous, { id: 'other' }, { at: '2026-11-27T00:00:00.000Z' })
  assert.equal(changed.clients[0].updatedBy, 'other')
  assert.equal(changed.clients[0].updatedAt, '2026-11-27T00:00:00.000Z')
})

test('labels pre-existing client records without actor history as legacy imports', () => {
  const previous = workspace([client()])
  const audited = applyClientAudit(workspace([client()]), previous, { id: 'finance-user' }, { at: '2026-11-27T00:00:00.000Z' })
  assert.equal(audited.clients[0].createdBy, 'legacy-import')
  assert.equal(audited.clients[0].updatedBy, 'legacy-import')
})

test('does not trust browser-supplied client audit metadata', () => {
  const audited = applyClientAudit(workspace([client({
    createdAt: '1900-01-01T00:00:00.000Z', createdBy: 'attacker',
    updatedAt: '1900-01-01T00:00:00.000Z', updatedBy: 'attacker',
  })]), null, { id: 'trusted-user' }, { at: '2026-11-27T00:00:00.000Z' })
  assert.equal(audited.clients[0].createdBy, 'trusted-user')
  assert.equal(audited.clients[0].updatedBy, 'trusted-user')
})
