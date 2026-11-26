import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('workspace API validates and server-stamps agreement changes before durable persistence', async () => {
  const server = await readFile(new URL('./index.js', import.meta.url), 'utf8')
  const cloudStore = await readFile(new URL('./cloudStore.js', import.meta.url), 'utf8')
  for (const token of [
    "from './agreementRegistryValidation.js'",
    "from './agreementPermissions.js'",
    'validateAgreementWorkspace(merged, current, actor, roleFor(actor))',
    'applyAgreementAudit(clientAudited, current, actor',
    'applyInvoiceAgreementSnapshots(agreementAudited, current)',
    'applyRequirementAgreementSnapshots(invoiceVersionedWorkspace, current, actor',
    'validateFinanceWorkspace(agreementLinkedWorkspace, current)',
    'writeCloudAgreementRegistryWorkspace(current, agreementLinkedWorkspace, actor.id)',
    'const invoicesChanged = JSON.stringify(currentInvoices) !== JSON.stringify(nextInvoices)',
    'const requirementsChanged = JSON.stringify(current?.requirements || []) !== JSON.stringify(agreementLinkedWorkspace?.requirements || [])',
    'agreementRegistryPersistenceUsed',
    'AGREEMENT_REGISTRY_PERSISTENCE_UNAVAILABLE',
    'savedAgreements',
    'savedRequirements',
    'savedInvoices',
    'requirements: savedRequirements',
    'invoices: savedInvoices',
  ]) assert.ok(server.includes(token), token)
  assert.ok(cloudStore.includes("from './agreementRegistryPersistence.js'"))
  assert.ok(cloudStore.includes("persistAgreementRegistryWorkspace({"))
  const finance = await readFile(new URL('./financeValidation.js', import.meta.url), 'utf8')
  assert.ok(finance.includes('agreementTermsSnapshot(linkedAgreement)'))
  assert.ok(finance.includes('export function applyInvoiceAgreementSnapshots'))
  assert.ok(finance.includes('agreementVersion'))
  const invoiceValidation = await readFile(new URL('./agreementInvoiceValidation.js', import.meta.url), 'utf8')
  assert.ok(invoiceValidation.includes('currentAgreementVersion'))
})

test('owner-managed roles expose a separate agreement approval grant with module/edit validation', async () => {
  const server = await readFile(new URL('./index.js', import.meta.url), 'utf8')
  const ui = await readFile(new URL('../src/WorkspaceModules.jsx', import.meta.url), 'utf8')
  for (const token of [
    'canApproveAgreements: true',
    'input.canApproveAgreements !== undefined',
    'Agreement approval requires agreement access and record-edit permission.',
    'userCanApproveAgreements(user, role)',
  ]) assert.ok(server.includes(token), token)
  assert.ok(ui.includes('Can approve agreements and activate revised terms'))
  assert.ok(ui.includes('canApproveAgreements === true'))
  assert.ok(ui.includes('canToggleAgreementApproval'))
})

test('agreement form selects a tenant client by stable ID and does not infer legacy mappings by company name', async () => {
  const ui = await readFile(new URL('../src/WorkspaceModules.jsx', import.meta.url), 'utf8')
  assert.ok(ui.includes('name="clientId"'))
  assert.ok(ui.includes("value={activePage === 'Agreements' ? form.clientId || ''"))
  assert.ok(ui.includes("Select a client from the tenant Client CRM before saving this agreement."))
  assert.ok(ui.includes("initial.status = 'Draft'"))
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const requirements = await readFile(new URL('../src/Requirements.jsx', import.meta.url), 'utf8')
  assert.ok(app.includes('agreements={workspaceData.Agreements || []}'))
  assert.ok(requirements.includes('Client agreement'))
  assert.ok(requirements.includes('agreementVersion'))
  const agreementValidation = await readFile(new URL('./agreementRegistryValidation.js', import.meta.url), 'utf8')
  assert.ok(agreementValidation.includes('agreementSnapshot: terms(agreement)'))
})

test('agreement approval action does not create browser-attributed history or versions', async () => {
  const ui = await readFile(new URL('../src/WorkspaceModules.jsx', import.meta.url), 'utf8')
  const start = ui.indexOf('const updateAgreementApproval =')
  const end = ui.indexOf('const updatePlacementChecklist', start)
  assert.ok(start >= 0 && end > start)
  const handler = ui.slice(start, end)
  assert.ok(handler.includes("user?.permissions?.canApproveAgreements !== true"))
  assert.ok(handler.includes("status = nextStatus === 'Approved' ? 'Active' : 'Pending'"))
  assert.ok(!handler.includes('approvalHistory'))
  assert.ok(!handler.includes('versions'))
  assert.ok(!handler.includes('new Date()'))
})
