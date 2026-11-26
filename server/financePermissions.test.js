import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { roleCanApproveFinance, userCanApproveFinance, validateFinanceApprovalTransitions } from './financePermissions.js'

const actor = (roleId, isOwner = false) => ({ id: roleId, roleId, isOwner })
const workspace = (invoices = []) => ({ workspaceData: { Invoices: invoices } })
const invoice = (status = 'Draft', adjustments = []) => ({ id: 'invoice-1', invoice: 'INV-001', status, adjustments })
const note = (status) => ({ id: 'note-1', number: 'CN-001', kind: 'Credit', amount: 100, status })

test('preserves default finance approvers for legacy built-in roles', () => {
  for (const id of ['owner', 'super-admin', 'finance-manager']) {
    assert.equal(roleCanApproveFinance({ id, builtIn: true }), true)
  }
  assert.equal(roleCanApproveFinance({ id: 'account-manager', builtIn: true }), false)
  assert.equal(roleCanApproveFinance({ id: 'custom-finance', builtIn: false }), false)
})

test('an explicit owner-managed false overrides a built-in default', () => {
  assert.equal(roleCanApproveFinance({ id: 'finance-manager', builtIn: true, canApproveFinance: false }), false)
})

test('custom roles need an explicit finance approval grant', () => {
  assert.equal(roleCanApproveFinance({ id: 'custom-finance', builtIn: false, canApproveFinance: true }), true)
  assert.equal(roleCanApproveFinance({ id: 'custom-finance', builtIn: false }), false)
})

test('workspace owners always retain finance approval authority', () => {
  assert.equal(userCanApproveFinance(actor('owner', true), { id: 'owner', canApproveFinance: false }), true)
})

test('new invoices must start in Draft', () => {
  assert.equal(validateFinanceApprovalTransitions(workspace([invoice('Draft')]), null, actor('recruiter'), { id: 'recruiter' }), '')
  assert.match(validateFinanceApprovalTransitions(workspace([invoice('Sent')]), null, actor('recruiter'), { id: 'recruiter' }), /must start in Draft/)
})

test('requesting invoice approval does not require finance approval permission', () => {
  assert.equal(validateFinanceApprovalTransitions(workspace([invoice('Pending Approval')]), workspace([invoice('Draft')]), actor('account-manager'), { id: 'account-manager' }), '')
})

test('invoice approval requires a prior approval request and finance permission', () => {
  assert.match(validateFinanceApprovalTransitions(workspace([invoice('Approved')]), workspace([invoice('Pending Approval')]), actor('account-manager'), { id: 'account-manager' }), /cannot approve invoices/)
  assert.equal(validateFinanceApprovalTransitions(workspace([invoice('Approved')]), workspace([invoice('Pending Approval')]), actor('finance-manager'), { id: 'finance-manager', builtIn: true }), '')
})

test('invoice approval cannot skip the pending-approval state', () => {
  assert.match(validateFinanceApprovalTransitions(workspace([invoice('Approved')]), workspace([invoice('Draft')]), actor('finance-manager'), { id: 'finance-manager', builtIn: true }), /must be submitted/)
})

test('issuing an invoice requires prior approval and finance permission', () => {
  assert.match(validateFinanceApprovalTransitions(workspace([invoice('Sent')]), workspace([invoice('Approved')]), actor('account-manager'), { id: 'account-manager' }), /cannot issue invoices/)
  assert.equal(validateFinanceApprovalTransitions(workspace([invoice('Sent')]), workspace([invoice('Approved')]), actor('finance-manager'), { id: 'finance-manager', builtIn: true }), '')
})

test('invoice issue cannot skip approval', () => {
  assert.match(validateFinanceApprovalTransitions(workspace([invoice('Sent')]), workspace([invoice('Pending Approval')]), actor('finance-manager'), { id: 'finance-manager', builtIn: true }), /must be approved/)
})

test('collection-derived status changes do not require approval permission', () => {
  assert.equal(validateFinanceApprovalTransitions(workspace([invoice('Partially Paid')]), workspace([invoice('Sent')]), actor('account-manager'), { id: 'account-manager' }), '')
  assert.equal(validateFinanceApprovalTransitions(workspace([invoice('Overdue')]), workspace([invoice('Sent')]), actor('account-manager'), { id: 'account-manager' }), '')
})

test('credit/debit note approval and issue require finance permission', () => {
  const pending = invoice('Sent', [note('Pending Approval')])
  const approved = invoice('Sent', [note('Approved')])
  const issued = invoice('Sent', [note('Issued')])
  assert.match(validateFinanceApprovalTransitions(workspace([approved]), workspace([pending]), actor('account-manager'), { id: 'account-manager' }), /cannot approve credit\/debit notes/)
  assert.match(validateFinanceApprovalTransitions(workspace([issued]), workspace([approved]), actor('account-manager'), { id: 'account-manager' }), /cannot issue credit\/debit notes/)
  assert.equal(validateFinanceApprovalTransitions(workspace([approved]), workspace([pending]), actor('finance-manager'), { id: 'finance-manager', builtIn: true }), '')
  assert.equal(validateFinanceApprovalTransitions(workspace([issued]), workspace([approved]), actor('finance-manager'), { id: 'finance-manager', builtIn: true }), '')
})

test('unchanged historical approvals do not block unrelated workspace edits', () => {
  const historical = invoice('Sent', [note('Issued')])
  assert.equal(validateFinanceApprovalTransitions(workspace([historical]), workspace([historical]), actor('account-manager'), { id: 'account-manager' }), '')
})

test('custom finance approver can approve only when the role is explicitly granted', () => {
  const custom = { id: 'custom-finance', builtIn: false, canApproveFinance: true }
  assert.equal(validateFinanceApprovalTransitions(workspace([invoice('Approved')]), workspace([invoice('Pending Approval')]), actor('custom-finance'), custom), '')
})


test('Node workspace API enforces finance approval before persistence and audits role grants', async () => {
  const source = await readFile(new URL('./index.js', import.meta.url), 'utf8')
  assert.match(source, /validateFinanceApprovalTransitions\(merged, current, actor, roleFor\(actor\)\)/)
  assert.match(source, /if \(financeApprovalError\) return send\(response, 403/)
  assert.match(source, /canApproveFinance: userCanApproveFinance\(user, role\)/)
  assert.match(source, /'canManageTeam', 'canApproveFinance'/)
  const guard = source.indexOf('validateFinanceApprovalTransitions(merged, current, actor, roleFor(actor))')
  const cloudWrite = source.indexOf('writeCloudCollectionFinanceWorkspace(current, interviewAudited)')
  assert.ok(guard >= 0 && cloudWrite > guard, 'finance approval must be checked before the workspace persistence call')
})

test('owner-managed roles validate and expose finance approval capability', async () => {
  const source = await readFile(new URL('./index.js', import.meta.url), 'utf8')
  assert.match(source, /input\.canApproveFinance !== undefined && typeof input\.canApproveFinance !== 'boolean'/)
  assert.match(source, /canApproveFinance && \(!canEdit \|\| !modules\.includes\('Invoices'\)\)/)
  assert.match(source, /canApproveFinance: roleCanApproveFinance\(role\)/)
})

test('invoice and adjustment UI separates edit from finance approval actions', async () => {
  const workspaceUi = await readFile(new URL('../src/WorkspaceModules.jsx', import.meta.url), 'utf8')
  const adjustmentUi = await readFile(new URL('../src/InvoiceAdjustments.jsx', import.meta.url), 'utf8')
  assert.match(workspaceUi, /Can approve and issue invoices and credit\/debit notes/)
  assert.match(workspaceUi, /user\?\.permissions\?\.canApproveFinance === true && item\.status === 'Pending Approval'/)
  assert.match(workspaceUi, /user\?\.permissions\?\.canApproveFinance === true && item\.status === 'Approved'/)
  assert.match(adjustmentUi, /const canApproveFinance = user\?\.permissions\?\.canApproveFinance === true/)
  assert.match(adjustmentUi, /canApproveFinance && note\.status === 'Pending Approval'/)
  assert.match(adjustmentUi, /canApproveFinance && note\.status === 'Approved'/)
})
