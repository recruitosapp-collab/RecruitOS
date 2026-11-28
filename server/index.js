import { createServer } from 'node:http'
import { listRequirementsFromWorkspace, parseRequirementListQuery } from './requirementRegistryQuery.js'
import { listPlacementsFromWorkspace, parsePlacementListQuery } from './placementRegistryQuery.js'
import { applyCandidateRegistryLifecycle } from './candidateRegistryValidation.js'
import { applyCandidateConsentAction, enforceCandidateConsentBoundary } from '../src/candidateConsent.js'
import { listCandidatesFromWorkspace, parseCandidateListQuery } from './candidateRegistryQuery.js'
import { listSubmissionsFromWorkspace, parseSubmissionListQuery } from './submissionRegistryQuery.js'
import { extractResumeText, MAX_RESUME_BYTES } from './resumeTextExtraction.js'
import { isValidRetentionDate, validateCandidatePrivacyDates } from '../src/retentionDates.js'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { promisify } from 'node:util'
import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { deletePrivateFile, readPrivateFile, writePrivateFile } from './privateFileStorage.js'
import { validateFinanceWorkspace } from './financeValidation.js'
import { applyReplacementGuaranteeLifecycle } from './replacementGuarantees.js'
import { applyOfferDocumentLifecycle } from './offerDocumentLifecycle.js'
import { applyInterviewLifecycle } from './interviewLifecycle.js'
import { applyCandidateSubmissionLifecycle } from './candidateSubmissionLifecycle.js'
import { toPlacementPersistenceRows } from './placementPersistence.js'
import { applyRecruiterIncentiveLifecycle } from './recruiterIncentiveLifecycle.js'
import { toRecruiterIncentivePersistenceRows } from './recruiterIncentivePersistence.js'
import { applyVendorPayoutLifecycle } from './vendorPayoutLifecycle.js'
import { toVendorPayoutPersistenceRows } from './vendorPayoutPersistence.js'
import { listFinanceRegistryFromWorkspace, parseFinanceRegistryQuery } from './financeRegistryQuery.js'
import { exportAgreementsFromWorkspace, listAgreementsFromWorkspace, parseAgreementExportQuery, parseAgreementListQuery } from './agreementRegistryQuery.js'
import { agreementRegistryCsvFilename, buildAgreementRegistryCsv } from './agreementRegistryExport.js'
import { cloudPersistenceEnabled, tenantId, readCloudStore, writeCloudStore, readCloudCandidateRegistry, readCloudSubmissionRegistry, readCloudRequirementRegistry, readCloudInterviewRegistry, readCloudPlacementRegistry, readCloudAgreementRegistry, readCloudAgreementRegistryExport, readCloudFinanceRegistry, recordCloudCandidatePipeline, recordCloudCandidateConsentAndAudit, recordCloudRecruitmentWorkflow, recordCloudPlacementWorkflow, readCloudAiCreditLedger, recordCloudAiCreditUsage, adjustCloudAiCreditLedger, importCloudAiCreditLedger, bootstrapCloudWorkspaceOwner } from './cloudStore.js'
import { countActiveJobs, evaluateActiveJobLimit, evaluateSeatLimit, getFeatureAccess, isModuleEnabled, getLimitStatus, getPublicDraftPlans, resolveWorkspaceEntitlements } from './entitlementService.js'
import { getAiUsageMonth, normalizeAiMonthlyUsage, recordAiCreditUsage, evaluateAiCreditLimit } from './aiCreditUsage.js'
import { getAiCreditLedgerBalances, createAiUsageLedgerEntries, createAiCreditAdjustment, appendAiCreditLedgerEntry, normalizeAiCreditLedger } from './aiCreditLedger.js'
import { startTrial, switchToFree, subscriptionSummary } from './subscriptionLifecycle.js'
import { resolveRequestTenant } from './tenantIsolation.js'
import { cashfreeConfig, createCashfreeOrder, fetchCashfreeOrder, fetchCashfreePayments, verifyCashfreeWebhookFromConfig } from './cashfreeGateway.js'
import { quotePaidPlan, matchVerifiedCashfreePayment } from './cashfreeSubscriptionService.js'
import { activatePaidSubscription, createBillingInvoice } from './billingLifecycle.js'
import { bootstrapPlatformAdmins, syncCurrentTenantMemberships, platformAdminForEmail, listPlatformWorkspaces, getPlatformWorkspaceDetails, getPlatformWorkspaceControls, updatePlatformWorkspaceControls, setPlatformWorkspacePlan, managePlatformWorkspaceTrial, adjustPlatformWorkspaceCredits, listPlatformWorkspaceAudit, writePlatformAdminAudit } from './platformAdmin.js'

const scrypt = promisify(scryptCallback)
const port = Number(process.env.RECRUITOS_API_PORT || process.env.PORT || 4174)
const dataFile = resolve(process.env.RECRUITOS_DATA_FILE || 'data/users.json')
const workspaceFile = resolve(dirname(dataFile), 'workspace.json')
const documentsFile = resolve(dirname(dataFile), 'documents.json')
const rolesFile = resolve(dirname(dataFile), 'roles.json')
const sessionsFile = resolve(dirname(dataFile), 'sessions.json')
const auditFile = resolve(dirname(dataFile), 'audit-events.json')
const settingsFile = resolve(dirname(dataFile), 'settings.json')
const privateDocumentsDirectory = resolve(dirname(dataFile), 'private-documents')
const sessionTtlMs = 8 * 60 * 60 * 1000
const sessions = new Map()
let sessionsQueue = Promise.resolve()
let auditQueue = Promise.resolve()
const loginAttempts = new Map()
const allowedOrigins = new Set((process.env.RECRUITOS_ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(','))
let workspaceQueue = Promise.resolve()
let documentsQueue = Promise.resolve()
let aiUsageQueue = Promise.resolve()
let subscriptionQueue = Promise.resolve()
const aiCreditReservations = new Map()
const workspaceDataFields = ['Agreements', 'Placements', 'Invoices', 'Collections', 'Recruiters', 'Vendors']
const allModules = ['Dashboard', 'Leads & CRM', 'Agreements', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Invoices', 'Documents', 'Collections', 'Recruiters', 'Vendors', 'Reports', 'AI Assistant', 'Settings']
const defaultRoles = [
  { id: 'owner', name: 'Agency Owner', description: 'Agency owner with full workspace control.', modules: allModules, canEdit: true, canManageTeam: true, builtIn: true },
  { id: 'super-admin', name: 'Super Admin', description: 'Workspace operations and team administration.', modules: allModules, canEdit: true, canManageTeam: true, builtIn: true },
  { id: 'business-development-manager', name: 'Business Development Manager', description: 'Lead pipeline and client growth.', modules: ['Dashboard', 'Leads & CRM', 'Agreements', 'Reports'], canEdit: true, canManageTeam: false, builtIn: true },
  { id: 'account-manager', name: 'Account Manager', description: 'Client relationships and active hiring accounts.', modules: ['Dashboard', 'Leads & CRM', 'Agreements', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Invoices', 'Documents'], canEdit: true, canManageTeam: false, builtIn: true },
  { id: 'recruitment-manager', name: 'Recruitment Manager', description: 'Recruitment delivery and recruiter workload.', modules: ['Dashboard', 'Leads & CRM', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Documents', 'Recruiters', 'Reports'], canEdit: true, canManageTeam: true, builtIn: true },
  { id: 'recruiter', name: 'Recruiter', description: 'Assigned roles, candidates and interviews.', modules: ['Dashboard', 'Leads & CRM', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Documents'], canEdit: true, canManageTeam: false, builtIn: true },
  { id: 'finance-manager', name: 'Finance Manager', description: 'Invoices, collections and finance reports.', modules: ['Dashboard', 'Leads & CRM', 'Agreements', 'Invoices', 'Documents', 'Collections', 'Reports'], canEdit: true, canManageTeam: false, builtIn: true },
  { id: 'operations-executive', name: 'Operations Executive', description: 'Workspace coordination and operations support.', modules: ['Dashboard', 'Leads & CRM', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Invoices', 'Documents', 'Collections', 'Vendors'], canEdit: true, canManageTeam: false, builtIn: true },
  { id: 'viewer', name: 'Viewer', description: 'Read-only access to permitted workspace modules.', modules: allModules.filter((module) => module !== 'Settings'), canEdit: false, canManageTeam: false, builtIn: true },
]

if (!cloudPersistenceEnabled) await mkdir(dirname(dataFile), { recursive: true })
if (process.env.NODE_ENV === 'production' && !process.env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY) {
  throw new Error('Production requires RECRUITOS_DOCUMENT_ENCRYPTION_KEY.')
}
let users = await readStore(dataFile) ?? []
if (!Array.isArray(users)) throw new Error('RecruitOS user store is invalid.')

const platformBootstrap = await bootstrapPlatformAdmins()
const membershipSync = await syncCurrentTenantMemberships(users)
if (platformBootstrap.seeded) console.log(`RecruitOS platform admins bootstrapped: ${platformBootstrap.seeded}`)
if (membershipSync.synced) console.log(`RecruitOS tenant memberships synchronized: ${membershipSync.synced}`)

const persistedSessions = await readStore(sessionsFile)
if (Array.isArray(persistedSessions)) {
  for (const entry of persistedSessions) {
    if (!Array.isArray(entry) || entry.length !== 2 || !/^[a-f0-9]{64}$/.test(entry[0])) continue
    const session = entry[1]
    if (session && Number(session.expiresAt) > Date.now() && users.some((user) => user.id === session.userId && user.active)) sessions.set(entry[0], session)
  }
}

const persistedRoles = await readStore(rolesFile)
let roles = Array.isArray(persistedRoles) ? persistedRoles : defaultRoles
if (persistedRoles === null) await writeStore(rolesFile, roles)
let rolesChanged = false
roles = roles.map((role) => {
  if (role.builtIn && ['owner', 'super-admin'].includes(role.id) && Array.isArray(role.modules) && !role.modules.includes('AI Assistant')) {
    rolesChanged = true
    return { ...role, modules: [...role.modules, 'AI Assistant'] }
  }
  return role
})
if (rolesChanged) await writeStore(rolesFile, roles)
if (!Array.isArray(persistedSessions) || sessions.size !== persistedSessions.length) await writeStore(sessionsFile, [...sessions.entries()])

function send(response, status, body, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers })
  response.end(JSON.stringify(body))
}

function sendText(response, status, body, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers })
  response.end(body)
}

async function bodyOf(request, maxBytes = 512_000) {
  let body = ''
  for await (const chunk of request) {
    body += chunk
    if (body.length > maxBytes) throw Object.assign(new Error('Request is too large.'), { status: 413 })
  }
  try { return body ? JSON.parse(body) : {} } catch { throw Object.assign(new Error('Invalid JSON.'), { status: 400 }) }
}

function cookieOf(request, name) {
  const part = (request.headers.cookie || '').split(';').map((value) => value.trim()).find((value) => value.startsWith(`${name}=`))
  return part ? decodeURIComponent(part.slice(name.length + 1)) : ''
}

const sessionDigest = (token) => createHash('sha256').update(token).digest('hex')

async function persistSessions() {
  const snapshot = [...sessions.entries()]
  const next = sessionsQueue.then(() => writeStore(sessionsFile, snapshot))
  sessionsQueue = next.catch(() => {})
  return next
}

async function createSession(user) {
  const token = randomBytes(32).toString('base64url')
  sessions.set(sessionDigest(token), { userId: user.id, expiresAt: Date.now() + sessionTtlMs })
  try { await persistSessions() } catch (error) { sessions.delete(sessionDigest(token)); throw error }
  return token
}

function revokeUserSessions(userId) {
  let changed = false
  for (const [digest, session] of sessions) {
    if (session.userId === userId) { sessions.delete(digest); changed = true }
  }
  return changed
}

function roleFor(user) {
  return roles.find((role) => role.id === user.roleId) || roles.find((role) => role.name === user.role) || roles.find((role) => role.id === 'viewer')
}

function publicUser(user) {
  const role = roleFor(user)
  return {
    id: user.id, name: user.name, email: user.email, role: role?.name || 'Viewer', roleId: role?.id || 'viewer',
    isOwner: Boolean(user.isOwner), reportsToId: user.reportsToId || null,
    permissions: { modules: role?.modules || [], canEdit: Boolean(role?.canEdit), canManageTeam: Boolean(role?.canManageTeam) || Boolean(user.isOwner) },
  }
}

const workspaceModuleForField = { clients: 'Leads & CRM', requirements: 'Requirements', candidates: 'Candidates', interviews: 'Interviews' }
const workspaceModuleForRecord = { Agreements: 'Agreements', Placements: 'Placements', Invoices: 'Invoices', Collections: 'Collections', Recruiters: 'Recruiters', Vendors: 'Vendors' }
const documentModule = { 'Client Agreement': 'Agreements', 'Vendor Agreement': 'Vendors', 'Job Description': 'Requirements', 'Candidate CV': 'Candidates', 'Placement Offer Letter': 'Placements', Invoice: 'Invoices' }

function roleCan(user, module, action = 'read') {
  const role = roleFor(user)
  if (!role?.modules.includes(module)) return false
  if (action === 'read') return true
  return Boolean(user.isOwner || role.canEdit)
}

function workspaceVisibleTo(workspace, user, planEnforcement = null) {
  if (!workspace) return null
  const planAllows = (module) => planEnforcement?.enabled !== true || isModuleEnabled(planEnforcement.entitlements, module)
  return {
    clients: roleCan(user, workspaceModuleForField.clients) && planAllows(workspaceModuleForField.clients) ? workspace.clients || [] : [],
    requirements: roleCan(user, workspaceModuleForField.requirements) && planAllows(workspaceModuleForField.requirements) ? workspace.requirements || [] : [],
    candidates: roleCan(user, workspaceModuleForField.candidates) && planAllows(workspaceModuleForField.candidates) ? workspace.candidates || [] : [],
    interviews: roleCan(user, workspaceModuleForField.interviews) && planAllows(workspaceModuleForField.interviews) ? workspace.interviews || [] : [],
    workspaceData: Object.fromEntries(workspaceDataFields.map((key) => [key, roleCan(user, workspaceModuleForRecord[key]) && planAllows(workspaceModuleForRecord[key]) ? workspace.workspaceData?.[key] || [] : []])),
  }
}

function mergeWorkspaceForRole(input, current, user, planEnforcement = null) {
  const planAllows = (module) => planEnforcement?.enabled !== true || isModuleEnabled(planEnforcement.entitlements, module)
  if (!current) {
    if (!user.isOwner) return null
    const initial = { ...input }
    for (const [key, module] of Object.entries(workspaceModuleForField)) {
      if (!planAllows(module)) initial[key] = []
    }
    initial.workspaceData = { ...(input.workspaceData || {}) }
    for (const [key, module] of Object.entries(workspaceModuleForRecord)) {
      if (!planAllows(module)) initial.workspaceData[key] = []
    }
    return initial
  }
  if (user.isOwner) {
    const merged = { ...current }
    for (const [key, module] of Object.entries(workspaceModuleForField)) if (planAllows(module) && Array.isArray(input[key])) merged[key] = input[key]
    merged.workspaceData = { ...(current.workspaceData || {}) }
    for (const [key, module] of Object.entries(workspaceModuleForRecord)) if (planAllows(module) && Array.isArray(input.workspaceData?.[key])) merged.workspaceData[key] = input.workspaceData[key]
    return merged
  }
  const merged = { ...current }
  for (const [key, module] of Object.entries(workspaceModuleForField)) {
    if (roleCan(user, module, 'write') && planAllows(module) && Array.isArray(input[key])) merged[key] = input[key]
  }
  merged.workspaceData = { ...(current.workspaceData || {}) }
  for (const [key, module] of Object.entries(workspaceModuleForRecord)) {
    if (roleCan(user, module, 'write') && planAllows(module) && Array.isArray(input.workspaceData?.[key])) merged.workspaceData[key] = input.workspaceData[key]
  }
  return merged
}

function documentAllowed(document, user, action = 'read') {
  const module = document.type === 'Invoice' && document.relatedRecordType === 'Vendors' ? 'Vendors' : documentModule[document.type]
  return Boolean(module && roleCan(user, module, action))
}

const candidateRetentionFields = ['retentionStatus', 'retentionReviewAt', 'retentionReviewBy', 'retentionReason']

function preserveCandidateRetentionFields(document, existing, actor) {
  if (document.type !== 'Candidate CV' || actor.isOwner) return document
  const safe = { ...document }
  for (const field of candidateRetentionFields) {
    if (existing && Object.hasOwn(existing, field)) safe[field] = existing[field]
    else delete safe[field]
  }
  return safe
}

function candidateForDocument(document, candidates = []) {
  const linkedIds = [
    document.relatedRecordType === 'Candidates' ? document.relatedRecordId : null,
    document.candidateId,
    ...(Array.isArray(document.candidateIds) ? document.candidateIds : []),
  ].filter((id) => id != null).map(String)
  const idMatches = candidates.filter((candidate) => linkedIds.includes(String(candidate.id)))
  if (linkedIds.length) return idMatches.length === 1 ? idMatches[0] : null
  const candidateNames = new Set([document.candidate, document.relatedTo].filter(Boolean).map((name) => String(name).trim().toLowerCase()))
  const nameMatches = candidates.filter((candidate) => candidateNames.has(String(candidate.name || '').trim().toLowerCase()))
  return nameMatches.length === 1 ? nameMatches[0] : null
}

async function backupSnapshot() {
  const currentDocuments = await readStore(documentsFile) || []
  const savedDocuments = await secureDocumentList(currentDocuments)
  if (currentDocuments.some((document) => typeof document.fileData === 'string')) await writeStore(documentsFile, savedDocuments)
  const settings = await readStore(settingsFile) || {}
  const aiCreditLedger = cloudPersistenceEnabled
    ? await readCloudAiCreditLedger()
    : normalizeAiCreditLedger(settings.billing?.aiCreditLedger || [])
  return {
    schemaVersion: 'recruitos-backup-v1',
    exportedAt: new Date().toISOString(),
    workspace: await readStore(workspaceFile) || { clients: [], requirements: [], candidates: [], interviews: [], workspaceData: Object.fromEntries(workspaceDataFields.map((key) => [key, []])) },
    documents: await Promise.all(savedDocuments.map(async (document) => document.privateFile
      ? { ...document, fileData: await readPrivateFile(document.privateFileKey || document.id, privateDocumentsDirectory, document.mimeType) }
      : document)),
    roles,
    settings,
    aiCreditLedger,
    auditEvents: await readStore(auditFile) || [],
    userDirectory: users.map((user) => ({ ...publicUser(user), active: user.active, createdAt: user.createdAt })),
  }
}

function validBackupPayload(payload) {
  if (!payload || payload.schemaVersion !== 'recruitos-backup-v1' || !payload.workspace || typeof payload.workspace !== 'object' || Array.isArray(payload.workspace)) return false
  if (!['clients', 'requirements', 'candidates', 'interviews'].every((key) => Array.isArray(payload.workspace[key]))) return false
  if (!payload.workspace.workspaceData || typeof payload.workspace.workspaceData !== 'object' || Array.isArray(payload.workspace.workspaceData)) return false
  if (!workspaceDataFields.every((key) => Array.isArray(payload.workspace.workspaceData[key]))) return false
  if (!Array.isArray(payload.documents) || payload.documents.some((document) => !document || (typeof document.id !== 'string' && typeof document.id !== 'number') || typeof document.title !== 'string' || !documentModule[document.type])) return false
  if (payload.documents.some((document) => typeof document.fileData === 'string' && document.fileData.length > 22_000_000)) return false
  if (!Array.isArray(payload.roles) || !payload.roles.some((role) => role?.id === 'owner')) return false
  if (payload.settings !== undefined && (!payload.settings || typeof payload.settings !== 'object' || Array.isArray(payload.settings))) return false
  if (payload.aiCreditLedger !== undefined && (!Array.isArray(payload.aiCreditLedger) || payload.aiCreditLedger.some((entry) => !entry || typeof entry.idempotencyKey !== 'string' || typeof entry.type !== 'string' || typeof entry.bucket !== 'string' || !Number.isInteger(entry.creditsDelta) || typeof entry.month !== 'string'))) return false
  const roleIds = new Set()
  const roleNames = new Set()
  for (const role of payload.roles) {
    if (!role || typeof role.id !== 'string' || typeof role.name !== 'string' || !Array.isArray(role.modules) || role.modules.some((module) => !allModules.includes(module))) return false
    if (roleIds.has(role.id) || roleNames.has(role.name.toLowerCase())) return false
    roleIds.add(role.id); roleNames.add(role.name.toLowerCase())
  }
  return users.every((user) => roleIds.has(user.roleId))
}

async function restoreStore(file, value) {
  if (value === null) { await unlink(file).catch((error) => { if (error.code !== 'ENOENT') throw error }); return }
  await writeStore(file, value)
}

async function protectDocumentFile(document, existing = null) {
  const protectedDocument = { ...document }
  if (typeof protectedDocument.fileData === 'string') {
    const fileMetadata = await writePrivateFile(protectedDocument.fileData, privateDocumentsDirectory)
    delete protectedDocument.fileData
    Object.assign(protectedDocument, fileMetadata)
  } else if (existing?.privateFile || protectedDocument.privateFile) {
    protectedDocument.privateFile = true
    protectedDocument.privateFileKey = existing?.privateFileKey || protectedDocument.privateFileKey
  }
  return protectedDocument
}

async function secureDocumentList(documents) {
  return Promise.all(documents.map((document) => protectDocumentFile(document)))
}

async function hydratePrivateDocuments(documents) {
  return Promise.all(documents.map(async (document) => document.privateFile
    ? { ...document, fileData: await readPrivateFile(document.privateFileKey || document.id, privateDocumentsDirectory, document.mimeType) }
    : document))
}

async function deleteRemovedDocumentFiles(previous, next) {
  const retained = new Set(next.filter((document) => document.privateFile).map((document) => String(document.privateFileKey || document.id)))
  await Promise.all(previous.filter((document) => document.privateFile && !retained.has(String(document.privateFileKey || document.id))).map((document) => deletePrivateFile(document.privateFileKey || document.id, privateDocumentsDirectory)))
}

function userForRequest(request) {
  const token = cookieOf(request, 'recruitos_session')
  const digest = token ? sessionDigest(token) : ''
  const session = sessions.get(digest)
  if (!session || session.expiresAt <= Date.now()) { if (sessions.delete(digest)) persistSessions().catch((error) => console.error('Could not persist expired session cleanup:', error)); return null }
  return users.find((candidate) => candidate.id === session.userId && candidate.active) || null
}

function validManager(managerId, targetUserId = null) {
  if (!managerId) return true
  if (managerId === targetUserId) return false
  let cursor = users.find((user) => user.id === managerId)
  const seen = new Set()
  while (cursor) {
    if (cursor.id === targetUserId || seen.has(cursor.id)) return false
    seen.add(cursor.id)
    cursor = users.find((user) => user.id === cursor.reportsToId)
  }
  return users.some((user) => user.id === managerId && user.active)
}

async function persistUsers() {
  if (cloudPersistenceEnabled) return writeCloudStore(dataFile, users)
  const temp = `${dataFile}.tmp`
  await writeFile(temp, JSON.stringify(users, null, 2), { mode: 0o600 })
  await rename(temp, dataFile)
}

function monthlyAiUsageFromLedger(ledger, month) {
  const entries = ledger.filter((entry) => entry.month === month && entry.type === 'usage')
  const creditsUsed = entries.reduce((sum, entry) => sum + Math.abs(entry.creditsDelta), 0)
  const byTask = entries.reduce((result, entry) => { const task = entry.task || 'other'; result[task] = (result[task] || 0) + Math.abs(entry.creditsDelta); return result }, {})
  return { month, creditsUsed, byTask, updatedAt: entries.at(-1)?.createdAt || null }
}

async function reserveAiCredit(month) {
  const next = aiUsageQueue.then(async () => {
    const settings = await readStore(settingsFile) || {}
    const billing = settings.billing || {}
    const { entitlements } = resolveWorkspaceEntitlements(settings)
    const usage = cloudPersistenceEnabled ? monthlyAiUsageFromLedger(await readCloudAiCreditLedger(), month) : normalizeAiMonthlyUsage(billing, month)
    const reserved = aiCreditReservations.get(month) || 0
    const check = evaluateAiCreditLimit(entitlements.includedAiCredits, usage.creditsUsed, reserved)
    if (billing.enforcementEnabled === true && !check.allowed) return { allowed: false, usage, check, enforced: true }
    aiCreditReservations.set(month, reserved + 1)
    return { allowed: true, usage, check, enforced: billing.enforcementEnabled === true }
  })
  aiUsageQueue = next.catch(() => {})
  return next
}

async function releaseAiCreditReservation(month) {
  const next = aiUsageQueue.then(() => {
    const current = aiCreditReservations.get(month) || 0
    if (current <= 1) aiCreditReservations.delete(month)
    else aiCreditReservations.set(month, current - 1)
  })
  aiUsageQueue = next.catch(() => {})
  return next
}

async function commitAiCreditUsage(month, task, generationId) {
  const next = aiUsageQueue.then(async () => {
    if (cloudPersistenceEnabled) {
      const settings = await readStore(settingsFile) || {}
      const billing = settings.billing || {}
      const { entitlements } = resolveWorkspaceEntitlements(settings)
      const priorUsage = normalizeAiMonthlyUsage(billing, month).creditsUsed
      const cloudResult = await recordCloudAiCreditUsage({ month, task, generationId, includedCredits: entitlements.includedAiCredits ?? 0, priorUsageCredits: priorUsage, enforcementEnabled: billing.enforcementEnabled === true })
      return { duplicate: cloudResult.duplicate, blocked: cloudResult.blocked === true, entry: cloudResult.entry }
    }
    const settings = await readStore(settingsFile) || {}
    const billing = settings.billing || {}
    const ledger = normalizeAiCreditLedger(billing.aiCreditLedger || [])
    const existing = ledger.find((entry) => entry.idempotencyKey === 'ai-generation:' + generationId)
    if (existing) return { duplicate: true, entry: existing }
    const { entitlements } = resolveWorkspaceEntitlements(settings)
    const ledgerResult = createAiUsageLedgerEntries({ ledger, month, task, generationId, includedCredits: entitlements.includedAiCredits, priorUsageCredits: normalizeAiMonthlyUsage(billing, month).creditsUsed, at: new Date(), idFactory: randomUUID })
    settings.billing = { ...recordAiCreditUsage(billing, task, month), aiCreditLedger: ledgerResult.ledger }
    await writeStore(settingsFile, settings)
    return { duplicate: ledgerResult.duplicate, entry: ledgerResult.usageEntry }
  })
  aiUsageQueue = next.catch(() => {})
  const result = await next
  const current = aiCreditReservations.get(month) || 0
  if (current <= 1) aiCreditReservations.delete(month)
  else aiCreditReservations.set(month, current - 1)
  return result
}
async function readStore(file) {
  if (cloudPersistenceEnabled) return readCloudStore(file)
  return readFile(file, 'utf8').then(JSON.parse).catch((error) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
}

async function writeStore(file, value) {
  if (cloudPersistenceEnabled) return writeCloudStore(file, value)
  const temp = `${file}.tmp`
  await writeFile(temp, JSON.stringify(value), { mode: 0o600 })
  await rename(temp, file)
}

function auditEvent(actor, action, entityType, entityId, changedFields = []) {
  return { id: randomUUID(), actorId: actor?.id || null, actorName: actor?.name || 'System', action, entityType, entityId: String(entityId || ''), changedFields: [...new Set(changedFields)], at: new Date().toISOString() }
}

function workspaceAuditDiff(before, after, actor) {
  if (!before) return [auditEvent(actor, 'initialized', 'Workspace', 'main', Object.keys(after || {}))]
  const events = []
  const collections = [
    ...[['clients', 'Client'], ['requirements', 'Requirement'], ['candidates', 'Candidate'], ['interviews', 'Interview']].map(([key, label]) => [key, label, before[key], after?.[key]]),
    ...[['Agreements', 'Agreement'], ['Placements', 'Placement'], ['Invoices', 'Invoice'], ['Collections', 'Collection'], ['Recruiters', 'Recruiter'], ['Vendors', 'Vendor']].map(([key, label]) => [key, label, before.workspaceData?.[key], after?.workspaceData?.[key]]),
  ]
  for (const [, label, oldRows, newRows] of collections) {
    if (!Array.isArray(oldRows) || !Array.isArray(newRows)) continue
    const oldById = new Map(oldRows.filter((row) => row?.id != null).map((row) => [String(row.id), row]))
    const newById = new Map(newRows.filter((row) => row?.id != null).map((row) => [String(row.id), row]))
    for (const [id, record] of newById) {
      const previous = oldById.get(id)
      if (!previous) events.push(auditEvent(actor, 'created', label, id, Object.keys(record)))
      else {
        const changedFields = [...new Set([...Object.keys(previous), ...Object.keys(record)])].filter((field) => JSON.stringify(previous[field]) !== JSON.stringify(record[field]))
        if (changedFields.length) events.push(auditEvent(actor, 'updated', label, id, changedFields))
      }
    }
    for (const id of oldById.keys()) if (!newById.has(id)) events.push(auditEvent(actor, 'deleted', label, id))
  }
  return events
}

function documentAuditDiff(before = [], after = [], actor) {
  const oldById = new Map(before.filter((row) => row?.id != null).map((row) => [String(row.id), row]))
  const newById = new Map(after.filter((row) => row?.id != null).map((row) => [String(row.id), row]))
  const events = []
  for (const [id, document] of newById) {
    const previous = oldById.get(id)
    const safeFields = ['type', 'relatedRecordType', 'relatedRecordId', 'clientId', 'candidateId', 'vendorId', 'retentionStatus', 'retentionReviewAt', 'retentionReviewBy', 'retentionReason']
    if (!previous) events.push(auditEvent(actor, 'uploaded_or_created', 'Document', id, safeFields.filter((key) => document[key] != null)))
    else {
      const changed = safeFields.filter((key) => JSON.stringify(previous[key]) !== JSON.stringify(document[key]))
      if (changed.length || previous.content !== document.content || previous.fileData !== document.fileData || previous.privateFile !== document.privateFile || previous.fileSize !== document.fileSize) events.push(auditEvent(actor, 'updated', 'Document', id, [...changed, ...(previous.content !== document.content ? ['content'] : []), (previous.fileData !== document.fileData || previous.privateFile !== document.privateFile || previous.fileSize !== document.fileSize) ? ['file'] : []].flat()))
    }
  }
  for (const [id] of oldById) {
    if (newById.has(id)) continue
    events.push(auditEvent(actor, 'deleted', 'Document', id, ['type', 'relatedRecordType', 'relatedRecordId', 'candidateId', 'candidateIds', 'retentionStatus', 'retentionReviewAt', 'retentionReviewBy', 'retentionReason']))
  }
  return events
}

async function persistAuditEvents(events) {
  if (!events.length) return
  const next = auditQueue.then(async () => {
    const current = await readStore(auditFile) || []
    await writeStore(auditFile, [...current, ...events])
  })
  auditQueue = next.catch(() => {})
  return next
}

function queueWrite(queueName, operation) {
  const previous = queueName === 'workspace' ? workspaceQueue : documentsQueue
  const next = previous.then(operation)
  if (queueName === 'workspace') workspaceQueue = next.catch(() => {})
  else documentsQueue = next.catch(() => {})
  return next
}

function sessionCookie(token, maxAge) {
  return `recruitos_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`
}

async function finalizeCashfreeSubscriptionPayment(saved, pendingPayment, verified, actor = null) {
  const billing = saved.billing || {}
  if (pendingPayment.status === 'paid') return { alreadyPaid: true, pendingPayment, subscription: billing.subscription || null }
  const activated = activatePaidSubscription({
    planId: pendingPayment.planId,
    billingInterval: pendingPayment.billingInterval,
    now: verified.paidAt || new Date(),
    paymentReference: verified.paymentReference,
    provider: 'cashfree',
  })
  if (!activated.ok) throw Object.assign(new Error(activated.error), { code: activated.code, status: 409 })
  const invoice = createBillingInvoice({
    invoiceId: randomUUID(),
    subscription: activated.subscription,
    planId: pendingPayment.planId,
    billingInterval: pendingPayment.billingInterval,
    issuedAt: verified.paidAt || new Date(),
    amountInr: pendingPayment.subtotalInr,
    gstPercent: pendingPayment.gstPercent,
    paymentReference: verified.paymentReference,
    provider: 'cashfree',
  })
  invoice.status = 'paid'
  invoice.paidAt = verified.paidAt || new Date().toISOString()
  const updatedPending = { ...pendingPayment, status: 'paid', paymentReference: verified.paymentReference, paidAt: invoice.paidAt, verifiedAt: new Date().toISOString() }
  const pendingPayments = (billing.pendingPayments || []).map((item) => item.orderId === pendingPayment.orderId ? updatedPending : item)
  saved.billing = { ...billing, subscription: activated.subscription, planId: activated.subscription.planId, pendingPayments, invoices: [...(billing.invoices || []), invoice] }
  await writeStore(settingsFile, saved)
  await persistAuditEvents([auditEvent(actor, 'activated', 'Paid Subscription', pendingPayment.planId, ['status', 'planId', 'billingInterval', 'paymentReference'])])
  const { plan, entitlements } = resolveWorkspaceEntitlements(saved)
  return { alreadyPaid: false, pendingPayment: updatedPending, subscription: activated.subscription, plan: { id: plan.id, name: plan.name }, entitlements, invoice }
}

async function rawBodyOf(request, maxBytes = 512_000) {
  let body = ''
  for await (const chunk of request) {
    body += chunk
    if (body.length > maxBytes) throw Object.assign(new Error('Request is too large.'), { status: 413 })
  }
  return body
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`)
  if (!url.pathname.startsWith('/api/')) return send(response, 404, { error: 'Not found.' })
  if (request.headers.origin && !allowedOrigins.has(request.headers.origin)) return send(response, 403, { error: 'Origin is not allowed.' })
  const tenantContext = resolveRequestTenant(request, tenantId)
  if (tenantContext.error) return send(response, 403, { error: tenantContext.error })
  if (cloudPersistenceEnabled && !url.pathname.startsWith('/api/platform-admin') && !url.pathname.startsWith('/api/auth') && url.pathname !== '/api/health') {
    try {
      const controls = await getPlatformWorkspaceControls(tenantId)
      if (controls.status === 'suspended') {
        const currentActor = userForRequest(request)
        const bypass = currentActor && await platformAdminForEmail(currentActor.email)
        if (!bypass) return send(response, 423, { error: 'This workspace is suspended by platform administration. Contact support.' })
      }
    } catch (controlError) {
      const message = String(controlError.message || '')
      if (message.includes('platform_workspace_controls') && (message.includes('does not exist') || message.includes('schema cache') || message.includes('42P01'))) {
        console.warn('Platform workspace controls migration is not installed; suspension enforcement is unavailable.')
      } else {
        console.error('Workspace control check failed:', controlError)
        return send(response, 503, { error: 'Workspace control status could not be verified. Try again later.' })
      }
    }
  }

  try {
    if (request.method === 'GET' && url.pathname === '/api/health') return send(response, 200, { status: 'ok' })
    if (request.method === 'GET' && url.pathname === '/api/auth/setup-status') return send(response, 200, { setupRequired: users.length === 0 })
    if (request.method === 'GET' && url.pathname === '/api/audit') {
      const actor = userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!actor.isOwner) return send(response, 403, { error: 'Only the workspace owner can read the audit log.' })
      const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 100))
      const events = await readStore(auditFile) || []
      return send(response, 200, { events: events.slice(-limit).reverse() })
    }

    if (request.method === 'POST' && url.pathname === '/api/auth/setup') {
      if (users.length) return send(response, 409, { error: 'Workspace admin is already set up.' })
      const input = await bodyOf(request)
      if (process.env.NODE_ENV === 'production') {
        const expectedSetupToken = process.env.RECRUITOS_SETUP_TOKEN || ''
        const providedSetupToken = String(input.setupToken || '')
        if (!expectedSetupToken) return send(response, 503, { error: 'Owner setup is not configured. Contact the workspace administrator.' })
        const expectedBytes = Buffer.from(expectedSetupToken)
        const providedBytes = Buffer.from(providedSetupToken)
        if (expectedBytes.length !== providedBytes.length || !timingSafeEqual(expectedBytes, providedBytes)) {
          return send(response, 403, { error: 'The owner setup code is invalid.' })
        }
      }
      const name = String(input.name || '').trim().slice(0, 100)
      const email = String(input.email || '').trim().toLowerCase().slice(0, 254)
      const password = String(input.password || '')
      if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 12 || password.length > 256) {
        return send(response, 400, { error: 'Enter a name, valid email, and password of at least 12 characters.' })
      }
      const salt = randomBytes(16).toString('hex')
      const passwordHash = (await scrypt(password, salt, 64)).toString('hex')
      const user = { id: randomUUID(), name, email, roleId: 'owner', isOwner: true, reportsToId: null, salt, passwordHash, active: true, createdAt: new Date().toISOString() }
      if (cloudPersistenceEnabled) {
        const bootstrap = await bootstrapCloudWorkspaceOwner(user)
        if (!bootstrap.created) return send(response, 409, { error: 'Workspace admin is already set up.' })
        users = bootstrap.users
      } else {
        users.push(user)
        await persistUsers()
        await syncCurrentTenantMemberships(users)
      }
      await persistAuditEvents([auditEvent(user, 'initialized', 'WorkspaceOwner', user.id, ['account', 'owner_role'])])
      const token = await createSession(user)
      return send(response, 201, { user: publicUser(user) }, { 'Set-Cookie': sessionCookie(token, sessionTtlMs / 1000) })
    }

    if (request.method === 'POST' && url.pathname === '/api/auth/login') {
      const key = request.socket.remoteAddress || 'local'
      const attempt = loginAttempts.get(key) || { count: 0, resetAt: Date.now() + 60_000 }
      if (attempt.resetAt < Date.now()) { attempt.count = 0; attempt.resetAt = Date.now() + 60_000 }
      if (attempt.count >= 8) return send(response, 429, { error: 'Too many attempts. Wait one minute and try again.' })
      const input = await bodyOf(request)
      const email = String(input.email || '').trim().toLowerCase()
      const password = String(input.password || '').slice(0, 256)
      const user = users.find((candidate) => candidate.email === email && candidate.active)
      const salt = user?.salt || 'recruitos-invalid-user-salt'
      const actual = await scrypt(password, salt, 64)
      const expected = Buffer.from(user?.passwordHash || '0'.repeat(128), 'hex')
      if (!user || !timingSafeEqual(actual, expected)) {
        attempt.count += 1
        loginAttempts.set(key, attempt)
        return send(response, 401, { error: 'Email or password is incorrect.' })
      }
      loginAttempts.delete(key)
      const token = await createSession(user)
      return send(response, 200, { user: publicUser(user) }, { 'Set-Cookie': sessionCookie(token, sessionTtlMs / 1000) })
    }

    if (request.method === 'GET' && url.pathname === '/api/auth/session') {
      const user = userForRequest(request)
      if (!user) return send(response, 401, { error: 'Sign in required.' })
      return send(response, 200, { user: publicUser(user) })
    }

    if (url.pathname.startsWith('/api/platform-admin')) {
      const actor = userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!cloudPersistenceEnabled) return send(response, 503, { error: 'Platform admin is available only with cloud persistence configured.' })
      if (request.method === 'GET' && url.pathname === '/api/platform-admin/status') {
        const isPlatformAdmin = await platformAdminForEmail(actor.email)
        return send(response, 200, { enabled: true, isPlatformAdmin, email: actor.email })
      }
      if (!await platformAdminForEmail(actor.email)) return send(response, 403, { error: 'Platform administrator access is required.' })
      if (request.method === 'GET' && url.pathname === '/api/platform-admin/workspaces') {
        const workspaces = await listPlatformWorkspaces()
        await writePlatformAdminAudit({ actorEmail: actor.email, action: 'list_workspaces', entityType: 'Workspace', details: { count: workspaces.length } })
        return send(response, 200, { workspaces })
      }
      const controlsMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/controls$/i)
      if (request.method === 'GET' && controlsMatch) {
        const controls = await getPlatformWorkspaceControls(controlsMatch[1])
        await writePlatformAdminAudit({ actorEmail: actor.email, action: 'view_workspace_controls', entityType: 'WorkspaceControls', entityId: controlsMatch[1], targetTenantId: controlsMatch[1] })
        return send(response, 200, { controls })
      }
      if (request.method === 'PATCH' && controlsMatch) {
        const input = await bodyOf(request)
        const controls = await updatePlatformWorkspaceControls({ targetTenantId: controlsMatch[1], actorEmail: actor.email, status: input.status, featureOverrides: input.featureOverrides, reason: input.reason })
        await writePlatformAdminAudit({ actorEmail: actor.email, action: 'update_workspace_controls', entityType: 'WorkspaceControls', entityId: controlsMatch[1], targetTenantId: controlsMatch[1], details: { status: controls.status, featureOverrides: controls.feature_overrides, reason: controls.reason } })
        return send(response, 200, { controls })
      }
      const planMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/plan$/i)
      if (request.method === 'PATCH' && planMatch) {
        const input = await bodyOf(request)
        const result = await setPlatformWorkspacePlan({ targetTenantId: planMatch[1], planId: input.planId, actorEmail: actor.email, reason: input.reason })
        await writePlatformAdminAudit({ actorEmail: actor.email, action: 'change_workspace_plan', entityType: 'WorkspacePlan', entityId: planMatch[1], targetTenantId: planMatch[1], details: { ...result, reason: input.reason } })
        return send(response, 200, { result })
      }
      const trialMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/trial$/i)
      if (request.method === 'PATCH' && trialMatch) {
        const input = await bodyOf(request)
        const result = await managePlatformWorkspaceTrial({ targetTenantId: trialMatch[1], action: input.action, days: input.days, actorEmail: actor.email, reason: input.reason })
        await writePlatformAdminAudit({ actorEmail: actor.email, action: input.action === 'extend' ? 'extend_workspace_trial' : 'end_workspace_trial', entityType: 'WorkspaceTrial', entityId: trialMatch[1], targetTenantId: trialMatch[1], details: { ...result, reason: input.reason } })
        return send(response, 200, { result })
      }
      const creditsMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/credits$/i)
      if (request.method === 'POST' && creditsMatch) {
        const input = await bodyOf(request)
        const result = await adjustPlatformWorkspaceCredits({ targetTenantId: creditsMatch[1], creditsDelta: input.creditsDelta, reason: input.reason, actorEmail: actor.email })
        await writePlatformAdminAudit({ actorEmail: actor.email, action: 'adjust_workspace_ai_credits', entityType: 'AiCreditAdjustment', entityId: creditsMatch[1], targetTenantId: creditsMatch[1], details: { creditsDelta: input.creditsDelta, reason: input.reason } })
        return send(response, 200, { result })
      }
      const auditMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/audit$/i)
      if (request.method === 'GET' && auditMatch) {
        const events = await listPlatformWorkspaceAudit(auditMatch[1], url.searchParams.get('limit'))
        return send(response, 200, { events })
      }
      const detailMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/details$/i)
      if (request.method === 'GET' && detailMatch) {
        const details = await getPlatformWorkspaceDetails(detailMatch[1])
        if (!details) return send(response, 404, { error: 'Workspace not found.' })
        await writePlatformAdminAudit({ actorEmail: actor.email, action: 'view_workspace_details', entityType: 'Workspace', entityId: detailMatch[1], targetTenantId: detailMatch[1] })
        return send(response, 200, { details })
      }
      return send(response, 404, { error: 'Not found.' })
    }

    if (url.pathname.startsWith('/api/roles')) {
      const actor = userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!actor.isOwner) return send(response, 403, { error: 'Only the workspace owner can manage role definitions.' })
      if (request.method === 'GET' && url.pathname === '/api/roles') return send(response, 200, { roles })
      if (request.method === 'POST' && url.pathname === '/api/roles') {
        const input = await bodyOf(request)
        const name = String(input.name || '').trim().slice(0, 80)
        const modules = Array.isArray(input.modules) ? [...new Set(input.modules.filter((item) => allModules.includes(item)))] : []
        if (!name || roles.some((role) => role.name.toLowerCase() === name.toLowerCase())) return send(response, 400, { error: 'Enter a unique role name.' })
        const role = { id: randomUUID(), name, description: String(input.description || '').trim().slice(0, 240), modules, canEdit: Boolean(input.canEdit), canManageTeam: Boolean(input.canManageTeam), builtIn: false }
        roles.push(role)
        await writeStore(rolesFile, roles)
        await persistAuditEvents([auditEvent(actor, 'created', 'Role', role.id, ['name', 'description', 'modules', 'canEdit', 'canManageTeam'])])
        return send(response, 201, { role })
      }
      const roleMatch = url.pathname.match(/^\/api\/roles\/([\w-]+)$/)
      if (roleMatch && request.method === 'PATCH') {
        const role = roles.find((item) => item.id === roleMatch[1])
        if (!role) return send(response, 404, { error: 'Role not found.' })
        const previous = { ...role, modules: [...role.modules] }
        const input = await bodyOf(request)
        if (input.name !== undefined) {
          const name = String(input.name).trim().slice(0, 80)
          if (!name || roles.some((item) => item.id !== role.id && item.name.toLowerCase() === name.toLowerCase())) return send(response, 400, { error: 'Enter a unique role name.' })
          role.name = name
        }
        if (input.description !== undefined) role.description = String(input.description).trim().slice(0, 240)
        if (input.modules !== undefined) {
          if (!Array.isArray(input.modules) || input.modules.some((item) => !allModules.includes(item))) return send(response, 400, { error: 'Role includes an unknown module.' })
          role.modules = [...new Set(input.modules)]
        }
        if (input.canEdit !== undefined) role.canEdit = Boolean(input.canEdit)
        if (input.canManageTeam !== undefined) role.canManageTeam = Boolean(input.canManageTeam)
        if (role.id === 'owner') { role.modules = allModules; role.canEdit = true; role.canManageTeam = true }
        await writeStore(rolesFile, roles)
        const changedFields = ['name', 'description', 'modules', 'canEdit', 'canManageTeam'].filter((field) => JSON.stringify(previous[field]) !== JSON.stringify(role[field]))
        if (changedFields.length) await persistAuditEvents([auditEvent(actor, 'updated', 'Role', role.id, changedFields)])
        return send(response, 200, { role })
      }
      if (roleMatch && request.method === 'DELETE') {
        const role = roles.find((item) => item.id === roleMatch[1])
        if (!role) return send(response, 404, { error: 'Role not found.' })
        if (role.id === 'owner') return send(response, 400, { error: 'The owner role cannot be removed.' })
        if (users.some((user) => user.roleId === role.id)) return send(response, 400, { error: 'Reassign team members before removing this role.' })
        roles = roles.filter((item) => item.id !== role.id)
        await writeStore(rolesFile, roles)
        await persistAuditEvents([auditEvent(actor, 'deleted', 'Role', role.id, ['role_definition'])])
        return send(response, 200, { ok: true })
      }
      return send(response, 404, { error: 'Not found.' })
    }

    if (url.pathname.startsWith('/api/users')) {
      const actor = userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!publicUser(actor).permissions.canManageTeam) return send(response, 403, { error: 'Your role cannot manage workspace users.' })
      if (request.method === 'GET' && url.pathname === '/api/users') {
        return send(response, 200, { users: users.map((user) => ({ ...publicUser(user), active: user.active })), roles: roles.map(({ id, name, modules, canEdit }) => ({ id, name, modules, canEdit })) })
      }
      if (request.method === 'POST' && url.pathname === '/api/users') {
        const input = await bodyOf(request)
        const name = String(input.name || '').trim().slice(0, 100)
        const email = String(input.email || '').trim().toLowerCase().slice(0, 254)
        const password = String(input.password || '')
        const roleId = String(input.roleId || '')
        const reportsToId = input.reportsToId ? String(input.reportsToId) : null
        if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 12 || password.length > 256 || !roles.some((role) => role.id === roleId) || roleId === 'owner' || !validManager(reportsToId)) {
          return send(response, 400, { error: 'Enter a name, valid email, 12-character password, and valid role.' })
        }
        if (users.some((user) => user.email === email)) return send(response, 409, { error: 'That email already has an account.' })
        const billingSettings = await readStore(settingsFile) || {}
        if (billingSettings.billing?.enforcementEnabled === true) {
          const { entitlements } = resolveWorkspaceEntitlements(billingSettings)
          const activeSeats = users.filter((user) => user.active).length
          const seatCheck = evaluateSeatLimit(entitlements, activeSeats, activeSeats + 1)
          if (!seatCheck.allowed) return send(response, 409, { error: 'Seat limit reached for this plan. Upgrade the plan or deactivate an existing member before adding another.', code: 'SEAT_LIMIT', limit: seatCheck.limit, current: seatCheck.current, requested: seatCheck.next })
        }
        const salt = randomBytes(16).toString('hex')
        const passwordHash = (await scrypt(password, salt, 64)).toString('hex')
        const user = { id: randomUUID(), name, email, roleId, reportsToId, isOwner: false, salt, passwordHash, active: true, createdAt: new Date().toISOString() }
        users.push(user)
        await persistUsers()
      await syncCurrentTenantMemberships(users)
        await persistAuditEvents([auditEvent(actor, 'created', 'User', user.id, ['name', 'email', 'roleId', 'reportsToId'])])
        return send(response, 201, { user: { ...publicUser(user), active: true } })
      }
      const match = url.pathname.match(/^\/api\/users\/([\w-]+)$/)
      if (match && request.method === 'PATCH') {
        const target = users.find((user) => user.id === match[1])
        if (!target) return send(response, 404, { error: 'User not found.' })
        const previous = { roleId: target.roleId, reportsToId: target.reportsToId || null, active: target.active }
        const input = await bodyOf(request)
        if (input.roleId !== undefined) {
          if (!roles.some((role) => role.id === input.roleId)) return send(response, 400, { error: 'Choose a valid role.' })
          if (target.isOwner && input.roleId !== 'owner') return send(response, 400, { error: 'The workspace owner cannot be assigned another role.' })
          if (!target.isOwner && input.roleId === 'owner') return send(response, 400, { error: 'The owner role is reserved for the workspace owner.' })
          target.roleId = input.roleId
        }
        if (input.reportsToId !== undefined) {
          const reportsToId = input.reportsToId ? String(input.reportsToId) : null
          if (!validManager(reportsToId, target.id)) return send(response, 400, { error: 'Choose a manager without creating a reporting loop.' })
          if (target.isOwner && reportsToId) return send(response, 400, { error: 'The workspace owner cannot report to another member.' })
          target.reportsToId = reportsToId
        }
        if (input.active !== undefined) {
          if (target.id === actor.id && input.active === false) return send(response, 400, { error: 'You cannot deactivate your own account.' })
          if (target.isOwner && input.active === false) return send(response, 400, { error: 'The workspace owner cannot be deactivated.' })
          if (input.active === true && !target.active) {
            const billingSettings = await readStore(settingsFile) || {}
            if (billingSettings.billing?.enforcementEnabled === true) {
              const { entitlements } = resolveWorkspaceEntitlements(billingSettings)
              const activeSeats = users.filter((user) => user.active).length
              const seatCheck = evaluateSeatLimit(entitlements, activeSeats, activeSeats + 1)
              if (!seatCheck.allowed) return send(response, 409, { error: 'Seat limit reached for this plan. Upgrade the plan or deactivate an existing member before activating this account.', code: 'SEAT_LIMIT', limit: seatCheck.limit, current: seatCheck.current, requested: seatCheck.next })
            }
          }
          target.active = Boolean(input.active)
          if (!target.active && revokeUserSessions(target.id)) await persistSessions()
        }
        await persistUsers()
      await syncCurrentTenantMemberships(users)
        const changedFields = ['roleId', 'reportsToId', 'active'].filter((field) => previous[field] !== (field === 'reportsToId' ? target[field] || null : target[field]))
        if (changedFields.length) await persistAuditEvents([auditEvent(actor, 'updated', 'User', target.id, changedFields)])
        return send(response, 200, { user: { ...publicUser(target), active: target.active } })
      }
      if (match && request.method === 'DELETE') {
        const target = users.find((user) => user.id === match[1])
        if (!target) return send(response, 404, { error: 'User not found.' })
        if (target.id === actor.id) return send(response, 400, { error: 'You cannot remove your own account.' })
        if (target.isOwner) return send(response, 400, { error: 'The workspace owner cannot be removed.' })
        if (users.some((user) => user.reportsToId === target.id)) return send(response, 400, { error: 'Reassign this member’s direct reports before removing them.' })
        users = users.filter((user) => user.id !== target.id)
        if (revokeUserSessions(target.id)) await persistSessions()
        await persistUsers()
      await syncCurrentTenantMemberships(users)
        await persistAuditEvents([auditEvent(actor, 'deleted', 'User', target.id, ['user_account'])])
        return send(response, 200, { ok: true })
      }
      return send(response, 404, { error: 'Not found.' })
    }

    if (url.pathname === '/api/backup' || url.pathname === '/api/backup/restore') {
      const actor = userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!actor.isOwner) return send(response, 403, { error: 'Only the workspace owner can manage backups.' })
      if (request.method === 'GET' && url.pathname === '/api/backup') {
        await persistAuditEvents([auditEvent(actor, 'exported', 'Workspace backup', 'main', ['workspace', 'documents', 'settings', 'roles', 'audit_history', 'user_directory', 'ai_credit_ledger'])])
        return send(response, 200, { backup: await backupSnapshot() })
      }
      if (request.method === 'POST' && url.pathname === '/api/backup/restore') {
        const input = await bodyOf(request, 50_000_000)
        if (!validBackupPayload(input.backup)) return send(response, 400, { error: 'This backup is invalid, incomplete, or incompatible with the current workspace.' })
        const previous = { workspace: await readStore(workspaceFile), documents: await readStore(documentsFile), roles, settings: await readStore(settingsFile) }
        const restoredRoles = input.backup.roles.map((role) => role.id === 'owner' ? { ...role, modules: allModules, canEdit: true, canManageTeam: true } : role)
        try {
          await writeStore(workspaceFile, input.backup.workspace)
          const restoredDocuments = await secureDocumentList(input.backup.documents)
          await writeStore(documentsFile, restoredDocuments)
          roles = restoredRoles
          await writeStore(rolesFile, roles)
          if (input.backup.settings || Array.isArray(input.backup.aiCreditLedger)) {
            const restoredSettings = { ...(input.backup.settings || await readStore(settingsFile) || {}) }
            restoredSettings.billing = { ...(restoredSettings.billing || {}) }
            if (Array.isArray(input.backup.aiCreditLedger)) {
              if (cloudPersistenceEnabled) delete restoredSettings.billing.aiCreditLedger
              else restoredSettings.billing.aiCreditLedger = normalizeAiCreditLedger(input.backup.aiCreditLedger)
            }
            await writeStore(settingsFile, restoredSettings)
          }
          if (Array.isArray(input.backup.aiCreditLedger)) {
            if (cloudPersistenceEnabled) await importCloudAiCreditLedger(input.backup.aiCreditLedger)
          }
        } catch (error) {
          roles = previous.roles
          await Promise.allSettled([restoreStore(workspaceFile, previous.workspace), restoreStore(documentsFile, previous.documents), writeStore(rolesFile, previous.roles), restoreStore(settingsFile, previous.settings)])
          throw error
        }
        await deleteRemovedDocumentFiles(previous.documents || [], await readStore(documentsFile) || [])
        await persistAuditEvents([auditEvent(actor, 'restored', 'Workspace', 'main', ['workspace', 'documents', 'role_definitions', 'ai_credit_ledger'])])
        return send(response, 200, { ok: true, restoredAt: new Date().toISOString() })
      }
      return send(response, 404, { error: 'Not found.' })
    }

    if (request.method === 'POST' && url.pathname === '/api/billing/cashfree/webhook') {
      const config = cashfreeConfig()
      if (!config.enabled) return send(response, 503, { error: 'Cashfree is not configured.', code: 'CASHFREE_NOT_CONFIGURED' })
      const rawBody = await rawBodyOf(request)
      if (!verifyCashfreeWebhookFromConfig(config, request.headers, rawBody)) return send(response, 401, { error: 'Invalid Cashfree webhook signature.' })
      let event
      try { event = JSON.parse(rawBody) } catch { return send(response, 400, { error: 'Invalid webhook JSON.' }) }
      const orderId = event?.data?.order?.order_id || event?.data?.order_id
      if (!orderId) return send(response, 400, { error: 'Webhook order ID is missing.' })
      const next = subscriptionQueue.then(async () => {
        const saved = await readStore(settingsFile) || {}
        const pendingPayment = saved.billing?.pendingPayments?.find((item) => item.orderId === String(orderId))
        if (!pendingPayment) return { status: 200, body: { ok: true, ignored: true, reason: 'Unknown order.' } }
        if (pendingPayment.status === 'paid') return { status: 200, body: { ok: true, alreadyPaid: true } }
        const order = await fetchCashfreeOrder(config, String(orderId))
        const payments = await fetchCashfreePayments(config, String(orderId))
        const verified = matchVerifiedCashfreePayment({ pendingPayment, order, payments })
        if (!verified.ok) return { status: 400, body: { error: 'Payment verification failed.', code: verified.code } }
        if (!verified.paid) return { status: 200, body: { ok: true, paymentStatus: verified.paymentStatus, orderStatus: verified.orderStatus } }
        const result = await finalizeCashfreeSubscriptionPayment(saved, pendingPayment, verified)
        return { status: 200, body: { ok: true, activated: !result.alreadyPaid, plan: result.plan, subscription: result.subscription } }
      })
      subscriptionQueue = next.catch(() => {})
      const result = await next
      return send(response, result.status, result.body)
    }

    if (url.pathname === '/api/billing/subscription') {
      const actor = userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!actor.isOwner) return send(response, 403, { error: 'Only the workspace owner can manage the subscription.' })
      if (request.method === 'GET') {
        const saved = await readStore(settingsFile) || {}
        const billing = saved.billing || {}
        const subscription = billing.subscription || { status: 'free', planId: billing.planId || 'free', trialUsed: false }
        const summary = subscriptionSummary(subscription)
        if (summary.trialExpired && billing.subscription) {
          saved.billing = { ...billing, subscription: summary, planId: 'free' }
          await writeStore(settingsFile, saved)
          await persistAuditEvents([auditEvent(actor, 'expired', 'Subscription', 'workspace', ['status', 'planId'])])
        }
        const { plan, entitlements } = resolveWorkspaceEntitlements(saved)
        return send(response, 200, { subscription: summary, plan: { id: plan.id, name: plan.name }, entitlements, publicPlans: getPublicDraftPlans(), checkoutAvailable: cashfreeConfig().enabled, checkoutMode: cashfreeConfig().mode, billingInvoices: billing.invoices || [], trialPolicy: { days: 14, noCardRequired: true, automaticDowngrade: 'free', autoCharge: false } })
      }
      if (request.method === 'POST') {
        const input = await bodyOf(request)
        const action = String(input.action || '')
        const next = subscriptionQueue.then(async () => {
          const saved = await readStore(settingsFile) || {}
          const billing = saved.billing || {}
          const current = billing.subscription || { status: 'free', planId: billing.planId || 'free', trialUsed: false }
          let subscriptionResult
          if (action === 'start_trial') {
            subscriptionResult = startTrial(current, String(input.planId || 'growth'))
            if (!subscriptionResult.ok) return { status: 409, body: subscriptionResult }
            saved.billing = { ...billing, subscription: subscriptionResult.subscription, planId: subscriptionResult.subscription.planId }
            await writeStore(settingsFile, saved)
            await persistAuditEvents([auditEvent(actor, 'started', 'Subscription trial', subscriptionResult.subscription.planId, ['status', 'planId', 'trialStartedAt', 'trialEndsAt'])])
            const { plan, entitlements } = resolveWorkspaceEntitlements(saved)
            return { status: 201, body: { ok: true, subscription: subscriptionSummary(subscriptionResult.subscription), plan: { id: plan.id, name: plan.name }, entitlements } }
          }
          if (action === 'switch_to_free') {
            const updated = switchToFree(current)
            saved.billing = { ...billing, subscription: updated, planId: 'free' }
            await writeStore(settingsFile, saved)
            await persistAuditEvents([auditEvent(actor, 'changed', 'Subscription', 'workspace', ['status', 'planId'])])
            return { status: 200, body: { ok: true, subscription: updated, plan: { id: 'free', name: 'Free' } } }
          }
          if (action === 'start_checkout') {
            const config = cashfreeConfig()
            if (!config.enabled) return { status: 503, body: { error: 'Cashfree checkout is not configured yet.', code: 'CASHFREE_NOT_CONFIGURED' } }
            const quote = quotePaidPlan(String(input.planId || ''), String(input.billingInterval || 'monthly'))
            if (!quote.ok) return { status: 400, body: { error: 'Invalid plan or billing interval.', code: quote.code } }
            if (['active', 'past_due', 'grace_period'].includes(current.status) && current.planId !== 'free') return { status: 409, body: { error: 'A paid subscription already exists. Use plan-change billing flow instead.', code: 'PAID_SUBSCRIPTION_EXISTS' } }
            const orderId = `rc_${randomUUID().replaceAll('-', '')}`.slice(0, 45)
            const appUrl = String(process.env.RECRUITOS_APP_URL || request.headers.origin || [...allowedOrigins][0] || '').replace(/\/$/, '')
            const apiUrl = String(process.env.RECRUITOS_API_URL || '').replace(/\/$/, '')
            if (!appUrl) return { status: 503, body: { error: 'Application return URL is not configured.', code: 'RETURN_URL_NOT_CONFIGURED' } }
            const returnUrl = `${appUrl}/?order_id={order_id}`
            const notifyUrl = apiUrl ? `${apiUrl}/api/billing/cashfree/webhook` : undefined
            let order
            try {
              order = await createCashfreeOrder(config, {
                orderId, amountInr: quote.totalInr, customerId: String(tenantId || actor.id),
                customerName: String(input.customerName || actor.name || '').slice(0, 100),
                customerEmail: String(input.customerEmail || actor.email || ''),
                customerPhone: String(input.customerPhone || ''),
                returnUrl, notifyUrl, idempotencyKey: orderId,
                orderNote: `RecruitOS ${quote.planName} ${quote.billingInterval} subscription`,
              })
            } catch (error) {
              return { status: error.status || 502, body: { error: error.message || 'Cashfree order creation failed.', code: error.code || 'CASHFREE_ORDER_FAILED' } }
            }
            if (!order.payment_session_id) return { status: 502, body: { error: 'Cashfree did not return a payment session.', code: 'PAYMENT_SESSION_MISSING' } }
            const pendingPayment = { ...quote, orderId, paymentSessionId: order.payment_session_id, status: 'pending', createdAt: new Date().toISOString(), expiresAt: order.order_expiry_time || null }
            saved.billing = { ...billing, pendingPayments: [...(billing.pendingPayments || []), pendingPayment] }
            await writeStore(settingsFile, saved)
            await persistAuditEvents([auditEvent(actor, 'checkout_started', 'Subscription Checkout', orderId, ['planId', 'billingInterval', 'totalInr'])])
            return { status: 201, body: { ok: true, orderId, paymentSessionId: order.payment_session_id, mode: config.mode, quote } }
          }
          if (action === 'verify_checkout') {
            const orderId = String(input.orderId || '')
            const pendingPayment = billing.pendingPayments?.find((item) => item.orderId === orderId)
            if (!pendingPayment) return { status: 404, body: { error: 'Checkout order was not found.', code: 'ORDER_NOT_FOUND' } }
            if (pendingPayment.status === 'paid') return { status: 200, body: { ok: true, alreadyPaid: true, subscription: current } }
            const config = cashfreeConfig()
            if (!config.enabled) return { status: 503, body: { error: 'Cashfree is not configured.', code: 'CASHFREE_NOT_CONFIGURED' } }
            let order, payments
            try {
              order = await fetchCashfreeOrder(config, orderId)
              payments = await fetchCashfreePayments(config, orderId)
            } catch (error) {
              return { status: error.status || 502, body: { error: error.message || 'Payment verification failed.', code: error.code || 'CASHFREE_VERIFY_FAILED' } }
            }
            const verified = matchVerifiedCashfreePayment({ pendingPayment, order, payments })
            if (!verified.ok) return { status: 409, body: { error: 'Payment details do not match our checkout record.', code: verified.code } }
            if (!verified.paid) return { status: 200, body: { ok: true, paid: false, paymentStatus: verified.paymentStatus, orderStatus: verified.orderStatus } }
            const result = await finalizeCashfreeSubscriptionPayment(saved, pendingPayment, verified, actor)
            return { status: 200, body: { ok: true, paid: true, alreadyPaid: result.alreadyPaid, subscription: subscriptionSummary(result.subscription), plan: result.plan, entitlements: result.entitlements, invoice: result.invoice } }
          }
          if (action === 'change_plan') {
            const planId = String(input.planId || '')
            if (planId === 'free') {
              const updated = switchToFree(current)
              saved.billing = { ...billing, subscription: updated, planId: 'free' }
              await writeStore(settingsFile, saved)
              await persistAuditEvents([auditEvent(actor, 'changed', 'Subscription', 'workspace', ['status', 'planId'])])
              return { status: 200, body: { ok: true, subscription: updated, plan: { id: 'free', name: 'Free' } } }
            }
            return { status: 409, body: { error: 'Paid plan activation requires a verified Cashfree checkout. Start checkout first.', code: 'CHECKOUT_REQUIRED' } }
          }
          return { status: 400, body: { error: 'Unsupported subscription action.' } }
        })
        subscriptionQueue = next.catch(() => {})
        const result = await next
        return send(response, result.status, result.body)
      }
      return send(response, 405, { error: 'Method not allowed.' })
    }

    if (url.pathname === '/api/billing/ai-ledger') {
      const actor = userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!actor.isOwner) return send(response, 403, { error: 'Only the workspace owner can view or adjust AI credit ledger entries.' })
      const savedSettings = await readStore(settingsFile) || {}
      const ledger = cloudPersistenceEnabled ? await readCloudAiCreditLedger() : normalizeAiCreditLedger(savedSettings.billing?.aiCreditLedger || [])
      if (request.method === 'GET') {
        const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit')) || 50))
        const entries = [...ledger].reverse().slice(0, limit)
        return send(response, 200, { entries, summary: getAiCreditLedgerBalances(ledger, { month: getAiUsageMonth() }), totalEntries: ledger.length })
      }
      if (request.method === 'POST') {
        const input = await bodyOf(request)
        const creditsDelta = Number(input.creditsDelta)
        const reason = String(input.reason || '').trim()
        const idempotencyKey = String(input.idempotencyKey || randomUUID()).trim().slice(0, 110)
        if (!Number.isInteger(creditsDelta) || creditsDelta === 0 || Math.abs(creditsDelta) > 10_000 || reason.length < 3 || reason.length > 300) return send(response, 400, { error: 'Enter a whole-number adjustment between -10,000 and 10,000 and a reason between 3 and 300 characters.' })
        const adjustmentKey = 'admin-adjustment:' + idempotencyKey
        let result
        let resultLedger
        if (cloudPersistenceEnabled) {
          result = await adjustCloudAiCreditLedger({ creditsDelta, reason, actorId: actor.id, idempotencyKey: adjustmentKey })
          resultLedger = await readCloudAiCreditLedger()
        } else {
          const next = aiUsageQueue.then(async () => {
            const freshSettings = await readStore(settingsFile) || {}
            const freshLedger = normalizeAiCreditLedger(freshSettings.billing?.aiCreditLedger || [])
            const adjustment = createAiCreditAdjustment({ creditsDelta, reason, actorId: actor.id, id: randomUUID(), idempotencyKey: adjustmentKey })
            const appended = appendAiCreditLedgerEntry(freshLedger, adjustment)
            if (appended.duplicate) return { duplicate: true, entry: appended.entry, ledger: freshLedger }
            freshSettings.billing = { ...(freshSettings.billing || {}), aiCreditLedger: appended.ledger }
            await writeStore(settingsFile, freshSettings)
            return { duplicate: false, entry: adjustment, ledger: appended.ledger }
          })
          aiUsageQueue = next.catch(() => {})
          result = await next
          resultLedger = result.ledger
        }
        if (!result.duplicate) await persistAuditEvents([auditEvent(actor, 'adjusted', 'AI credit ledger', result.entry.id, ['creditsDelta', 'reason'])])
        return send(response, result.duplicate ? 200 : 201, { ok: true, duplicate: result.duplicate, entry: result.entry, summary: getAiCreditLedgerBalances(resultLedger, { month: getAiUsageMonth() }) })
      }
      return send(response, 405, { error: 'Method not allowed.' })
    }

    if (request.method === 'GET' && url.pathname === '/api/billing/entitlements') {
      const actor = userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      const savedSettings = await readStore(settingsFile) || {}
      const savedWorkspace = await readStore(workspaceFile) || {}
      const billing = savedSettings.billing || {}
      const subscription = billing.subscription ? subscriptionSummary(billing.subscription) : { status: 'free', planId: billing.planId || 'free', trialUsed: false, daysRemaining: 0, trialExpired: false }
      if (subscription.trialExpired && billing.subscription) {
        savedSettings.billing = { ...billing, subscription, planId: 'free' }
        await writeStore(settingsFile, savedSettings)
        await persistAuditEvents([auditEvent(actor, 'expired', 'Subscription', 'workspace', ['status', 'planId'])])
      }
      const { plan, entitlements, planCatalogueVersion, isDraftCatalogue } = resolveWorkspaceEntitlements(savedSettings)
      const activeJobs = countActiveJobs(savedWorkspace.requirements || [])
      const aiUsageMonth = getAiUsageMonth()
      const ledger = cloudPersistenceEnabled ? await readCloudAiCreditLedger() : normalizeAiCreditLedger(savedSettings.billing?.aiCreditLedger || [])
      const aiUsage = cloudPersistenceEnabled ? monthlyAiUsageFromLedger(ledger, aiUsageMonth) : normalizeAiMonthlyUsage(savedSettings.billing || {}, aiUsageMonth)
      const usage = { seats: users.filter((user) => user.active).length, activeJobs, storageBytes: null, aiCredits: aiUsage.creditsUsed }
      const enforcementEnabled = savedSettings.billing?.enforcementEnabled === true
      const aiCreditLimit = entitlements.includedAiCredits
      const aiCreditsRemaining = aiCreditLimit == null ? null : Math.max(0, Number(aiCreditLimit) - aiUsage.creditsUsed)
      const aiLedgerSummary = getAiCreditLedgerBalances(ledger, { month: aiUsageMonth })
      return send(response, 200, {
        plan: { id: plan.id, name: plan.name, status: plan.status },
        subscription,
        entitlements,
        access: getFeatureAccess(entitlements),
        limitStatus: getLimitStatus(entitlements, usage),
        usage,
        aiCredits: { month: aiUsageMonth, used: aiUsage.creditsUsed, limit: aiCreditLimit, remaining: aiCreditsRemaining, byTask: aiUsage.byTask, updatedAt: aiUsage.updatedAt, unit: 'successful_generation', ledger: aiLedgerSummary },
        catalogue: { version: planCatalogueVersion, draft: isDraftCatalogue, publicPlans: getPublicDraftPlans() },
        enforcement: { enabled: enforcementEnabled, activeJobs: enforcementEnabled, reason: enforcementEnabled ? 'Workspace SaaS enforcement is enabled.' : 'Draft SaaS entitlements are informational; current workspace features are not blocked.' },
      })
    }

    if (url.pathname === '/api/settings') {
      const actor = userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      const saved = await readStore(settingsFile) || {}
      if (request.method === 'GET') {
        const permittedFields = actor.isOwner
          ? Object.keys(saved)
          : roleCan(actor, 'Invoices')
            ? ['workspace', 'legalName', 'businessAddress', 'gstin', 'bankDetails', 'paymentTerms', 'timezone', 'fiscalYear', 'currency', 'notifications', 'followUpReminder']
            : ['workspace', 'timezone', 'notifications', 'followUpReminder']
        return send(response, 200, { settings: Object.fromEntries(permittedFields.filter((key) => key in saved).map((key) => [key, saved[key]])) })
      }
      if (request.method === 'PUT') {
        if (!actor.isOwner) return send(response, 403, { error: 'Only the workspace owner can change agency defaults.' })
        const input = await bodyOf(request)
        const next = input.settings
        const fields = ['workspace', 'legalName', 'businessAddress', 'gstin', 'bankDetails', 'paymentTerms', 'timezone', 'fiscalYear', 'currency', 'notifications', 'followUpReminder']
        if (!next || typeof next !== 'object' || Array.isArray(next) || fields.some((key) => key in next && (typeof next[key] !== 'string' || next[key].length > 2_000))) return send(response, 400, { error: 'Agency settings are invalid.' })
        const updated = { ...saved, ...Object.fromEntries(fields.filter((key) => key in next).map((key) => [key, next[key]])) }
        await writeStore(settingsFile, updated)
        const changedFields = fields.filter((key) => JSON.stringify(saved[key] ?? null) !== JSON.stringify(updated[key] ?? null))
        if (changedFields.length) await persistAuditEvents([auditEvent(actor, 'updated', 'Agency settings', 'main', changedFields)])
        return send(response, 200, { ok: true })
      }
      return send(response, 405, { error: 'Method not allowed.' })
    }

    if (url.pathname.startsWith('/api/ai/')) {
      const actor = userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!roleCan(actor, 'AI Assistant')) return send(response, 403, { error: 'Ask the workspace owner to enable AI Assistant for your role.' })
      if (request.method === 'POST' && url.pathname === '/api/ai/extract-resume') {
        const input = await bodyOf(request, Math.ceil(MAX_RESUME_BYTES * 4 / 3) + 1_024)
        if (typeof input.fileName !== 'string' || !input.fileName.trim() || input.fileName.length > 180 || typeof input.dataUrl !== 'string') {
          return send(response, 400, { error: 'Choose a PDF, DOCX or UTF-8 TXT resume file.' })
        }
        const extracted = extractResumeText({ dataUrl: input.dataUrl, fileName: input.fileName })
        await persistAuditEvents([auditEvent(actor, 'extracted', 'Resume text', 'local-preview', ['format', 'character_count', 'local_only'])])
        return send(response, 200, extracted)
      }
      if (request.method === 'GET' && url.pathname === '/api/ai/models') {
        try {
          const responseFromModel = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(4_000) })
          if (!responseFromModel.ok) return send(response, 503, { error: 'Local AI service is not responding. Start Ollama on this device.' })
          const result = await responseFromModel.json()
          return send(response, 200, { models: (Array.isArray(result.models) ? result.models : []).map((model) => model.name).filter(Boolean) })
        } catch { return send(response, 503, { error: 'Local AI service is unavailable. Install and start Ollama; RecruitOS sends prompts only to this computer.' }) }
      }
      if (request.method === 'POST' && url.pathname === '/api/ai/generate') {
        const input = await bodyOf(request, 300_000)
        const model = typeof input.model === 'string' ? input.model : ''
        const task = ['match', 'jd', 'cv', 'email'].includes(input.task) ? input.task : ''
        const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : ''
        if (!model || model.length > 200 || !task || !prompt || prompt.length > 250_000) return send(response, 400, { error: 'Choose a model and task, and provide a prompt within the size limit.' })
        const usageMonth = getAiUsageMonth()
        const reservation = await reserveAiCredit(usageMonth)
        if (!reservation.allowed) {
          return send(response, 429, { error: 'Monthly AI credits exhausted for this plan.', code: 'AI_CREDITS_EXHAUSTED', limit: reservation.check.limit, used: reservation.check.used, remaining: reservation.check.remaining })
        }
        let creditCommitted = false
        try {
          const modelListResponse = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(4_000) })
          if (!modelListResponse.ok) return send(response, 503, { error: 'Local AI service is not responding. Start Ollama on this device.' })
          const modelList = await modelListResponse.json()
          const availableModels = (Array.isArray(modelList.models) ? modelList.models : []).map((item) => item.name)
          if (!availableModels.includes(model)) return send(response, 400, { error: 'That model is not installed in local Ollama.' })
          const generated = await fetch('http://127.0.0.1:11434/api/chat', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(120_000),
            body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], stream: false }),
          })
          if (!generated.ok) return send(response, 502, { error: 'The local model could not generate a response.' })
          const result = await generated.json()
          const usageCommit = await commitAiCreditUsage(usageMonth, task, String(input.idempotencyKey || randomUUID()).slice(0, 128))
          creditCommitted = true
          if (usageCommit.blocked) return send(response, 429, { error: 'Monthly AI credits exhausted for this plan.', code: 'AI_CREDITS_EXHAUSTED' })
          const generatedAt = new Date().toISOString()
          await persistAuditEvents([auditEvent(actor, 'generated', 'AI draft', task, ['task', 'model', 'local_only', 'ai_credit'])]).catch(() => {})
          return send(response, 200, { content: String(result.message?.content || ''), model, task, generatedAt, aiCredit: { charged: usageCommit.duplicate ? 0 : 1, duplicate: usageCommit.duplicate, month: usageMonth } })
        } catch (error) {
          return send(response, error.name === 'TimeoutError' ? 504 : 503, { error: error.name === 'TimeoutError' ? 'The local model took too long. Try a smaller model or shorter prompt.' : 'Local Ollama is unavailable. No remote AI service was contacted.' })
        } finally {
          if (!creditCommitted) await releaseAiCreditReservation(usageMonth)
        }
      }
      return send(response, 404, { error: 'AI endpoint not found.' })
    }

    const consentRoute = url.pathname.match(/^\/api\/candidates\/([^/]+)\/consent$/)
    if (url.pathname === '/api/workspace' || url.pathname.startsWith('/api/documents') || consentRoute) {
      const actor = userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })

      if (consentRoute) {
        if (request.method !== 'POST') return send(response, 405, { error: 'Method not allowed.' })
        if (!roleCan(actor, 'Candidates', 'write')) return send(response, 403, { error: 'This role cannot manage candidate consent.' })
        if (!cloudPersistenceEnabled) return send(response, 503, { error: 'Atomic candidate consent persistence is not configured.', code: 'CANDIDATE_CONSENT_PERSISTENCE_UNAVAILABLE' })
        let input
        try { input = await bodyOf(request, 32_000) } catch (error) { return send(response, error.status || 400, { error: error.message || 'Invalid JSON.' }) }
        let candidateId
        try { candidateId = decodeURIComponent(consentRoute[1]) } catch { return send(response, 400, { error: 'Candidate ID is invalid.' }) }
        if (!candidateId.trim() || candidateId.length > 128) return send(response, 400, { error: 'Candidate ID is invalid.' })
        let failure = null
        let saved = null
        try {
          await queueWrite('workspace', async () => {
            const current = await readStore(workspaceFile)
            if (!current || typeof current !== 'object' || Array.isArray(current)) {
              failure = { status: 503, body: { error: 'Candidate workspace is unavailable.' } }
              return
            }
            const settings = await readStore(settingsFile) || {}
            const { entitlements } = resolveWorkspaceEntitlements(settings)
            const enforcementEnabled = settings.billing?.enforcementEnabled === true
            if (enforcementEnabled && !isModuleEnabled(entitlements, 'Candidates')) {
              failure = { status: 403, body: { error: 'Candidate consent management is not included in this workspace plan.' } }
              return
            }
            const instant = new Date()
            if (!Number.isFinite(instant.getTime())) {
              failure = { status: 503, body: { error: 'Candidate consent clock is unavailable.' } }
              return
            }
            const consentResult = applyCandidateConsentAction(current, candidateId, input, actor, () => instant.getTime(), settings.timezone || 'Asia/Kolkata')
            if (!consentResult.ok) {
              failure = { status: consentResult.status || 400, body: { error: consentResult.error } }
              return
            }
            let today
            try { today = new Intl.DateTimeFormat('en-CA', { timeZone: settings.timezone || 'Asia/Kolkata' }).format(instant) }
            catch {
              failure = { status: 400, body: { error: 'Workspace time zone is invalid.' } }
              return
            }
            const submissionResult = applyCandidateSubmissionLifecycle(consentResult.workspace, current, actor, {
              at: instant.toISOString(), today, idFactory: randomUUID,
            })
            if (!submissionResult.ok) {
              failure = { status: submissionResult.status || 400, body: { error: submissionResult.error } }
              return
            }
            const interviewResult = applyInterviewLifecycle(submissionResult.workspace, current, actor, {
              at: instant.toISOString(), today, timeZone: String(settings.timezone || 'Asia/Kolkata'), idFactory: randomUUID,
            })
            if (!interviewResult.ok) {
              failure = { status: interviewResult.status || 400, body: { error: interviewResult.error } }
              return
            }
            const candidateResult = applyCandidateRegistryLifecycle(interviewResult.workspace, current, actor, {
              at: instant.toISOString(), idFactory: randomUUID, allowConsentEvidenceChange: true,
            })
            if (!candidateResult.ok) {
              failure = { status: candidateResult.status || 400, body: { error: candidateResult.error } }
              return
            }
            if (candidateResult.candidateEvents.length) {
              const registry = await readCloudCandidateRegistry({ page: 1, pageSize: 1, offset: 0, query: '' })
              if (!registry?.projectionReady) {
                failure = { status: 503, body: { error: 'Candidate registry projection is incomplete. Reconcile it in staging before recording consent.', code: 'CANDIDATE_REGISTRY_INCOMPLETE' } }
                return
              }
            }
            const historyEvent = consentResult.candidate.consentHistory?.at(-1)
            if (!historyEvent || !['captured', 'withdrawn'].includes(historyEvent.action)
              || historyEvent.actorId !== actor.id || !historyEvent.id || !historyEvent.at) {
              failure = { status: 409, body: { error: 'Candidate consent event could not be verified.' } }
              return
            }
            const consentEvent = {
              event_id: historyEvent.id,
              candidate_record_id: candidateId,
              action: historyEvent.action,
              method: historyEvent.method || null,
              purpose_codes: Array.isArray(historyEvent.purposes) ? historyEvent.purposes : [],
              notice_version: historyEvent.noticeVersion || null,
              evidence_reference: historyEvent.evidenceReference || null,
              consent_date: historyEvent.consentDate || null,
              reason: historyEvent.reason || null,
              actor_id: actor.id,
              actor_name: String(actor.name || 'Workspace member').slice(0, 120),
              occurred_at: historyEvent.at,
            }
            const interviewAuditEvents = workspaceAuditDiff(current, candidateResult.workspace, actor)
              .filter((event) => String(event.entityType || '').toLowerCase() === 'interview')
            const persisted = await recordCloudCandidateConsentAndAudit({
              expectedWorkspace: current,
              workspace: candidateResult.workspace,
              auditEvents: consentResult.auditEvents,
              consentEvent,
              candidateRows: candidateResult.candidateRows,
              candidateSkills: candidateResult.candidateSkills,
              candidateEmployments: candidateResult.candidateEmployments,
              candidateEducation: candidateResult.candidateEducation,
              candidateEvents: candidateResult.candidateEvents,
              submissions: submissionResult.changedSubmissions,
              pipelineEvents: submissionResult.events,
              interviews: interviewResult.changedInterviews,
              interviewEvents: interviewResult.events,
              interviewAuditEvents,
            })
            if (!persisted.saved) {
              failure = { status: 409, body: { error: 'Candidate, consent, pipeline or interview data changed concurrently. Reload and retry.' } }
              return
            }
            const finalCandidate = candidateResult.workspace.candidates.find((candidate) => String(candidate?.id ?? '') === candidateId)
            const canReadInterviews = roleCan(actor, 'Interviews')
              && (!enforcementEnabled || isModuleEnabled(entitlements, 'Interviews'))
            saved = { candidate: finalCandidate, interviews: canReadInterviews ? candidateResult.workspace.interviews : null }
          })
        } catch {
          return send(response, 503, { error: 'Candidate consent could not be saved. Verify the consent ledger migration and retry.', code: 'CANDIDATE_CONSENT_PERSISTENCE_UNAVAILABLE' })
        }
        if (failure) return send(response, failure.status, failure.body)
        if (!saved) return send(response, 503, { error: 'Candidate consent could not be saved.' })
        return send(response, 200, saved)
      }

      if (url.pathname === '/api/workspace' && request.method === 'GET') {
        const billingSettings = await readStore(settingsFile) || {}
        const { entitlements } = resolveWorkspaceEntitlements(billingSettings)
        const planEnforcement = { enabled: billingSettings.billing?.enforcementEnabled === true, entitlements }
        if (url.searchParams.get('view') === 'agreements') {
          if (!roleCan(actor, 'Agreements')) return send(response, 403, { error: 'Your role cannot read agreement records.' })
          if (planEnforcement.enabled && !isModuleEnabled(entitlements, 'Agreements')) return send(response, 403, { error: 'Agreement records are not available on the current plan.' })
          if (url.searchParams.has('export')) {
            if (url.searchParams.get('export') !== 'csv') return send(response, 400, { error: 'Agreement export format is invalid.' })
            if (!roleCan(actor, 'Agreements', 'export')) return send(response, 403, { error: 'Your role cannot export agreement records.' })
            const parsedExport = parseAgreementExportQuery(url.searchParams)
            if (!parsedExport.ok) return send(response, 400, { error: parsedExport.error })
            try {
              let exportResult = null
              if (cloudPersistenceEnabled) exportResult = await readCloudAgreementRegistryExport(parsedExport.value)
              if (exportResult?.tooMany) return send(response, 413, { error: 'Agreement export exceeds the 5000-record limit. Narrow the filters and retry.', code: 'AGREEMENT_EXPORT_LIMIT_EXCEEDED', maxRows: 5000 })
              let exportRows
              if (exportResult?.projectionReady) exportRows = exportResult.rows
              else {
                const compatibility = exportAgreementsFromWorkspace(await readStore(workspaceFile), parsedExport.value)
                if (compatibility.tooMany) return send(response, 413, { error: 'Agreement export exceeds the 5000-record limit. Narrow the filters and retry.', code: 'AGREEMENT_EXPORT_LIMIT_EXCEEDED', maxRows: 5000 })
                exportRows = compatibility.rows
              }
              await persistAuditEvents([auditEvent(actor, 'exported', 'Agreement Registry', 'agreements', ['csv', 'records:' + exportRows.length])])
              return sendText(response, 200, buildAgreementRegistryCsv(exportRows), {
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': 'attachment; filename="' + agreementRegistryCsvFilename() + '"',
              })
            } catch {
              return send(response, 503, { error: 'Agreement CSV export could not be generated. Verify the export migration and audit store, then retry.', code: 'AGREEMENT_EXPORT_UNAVAILABLE' })
            }
          }
          const parsed = parseAgreementListQuery(url.searchParams)
          if (!parsed.ok) return send(response, 400, { error: parsed.error })
          try {
            if (cloudPersistenceEnabled) {
              const registryPage = await readCloudAgreementRegistry(parsed.value)
              if (registryPage.projectionReady) return send(response, 200, registryPage)
            }
            return send(response, 200, listAgreementsFromWorkspace(await readStore(workspaceFile), parsed.value))
          } catch {
            return send(response, 503, { error: 'Agreement registry could not be loaded. Apply the agreement registry read migration and reconcile legacy records before paging.', code: 'AGREEMENT_REGISTRY_READ_UNAVAILABLE' })
          }
        }
        if (url.searchParams.get('view') === 'submissions') {
          if (!roleCan(actor, 'Candidates')) return send(response, 403, { error: 'Your role cannot read candidate submission records.' })
          if (planEnforcement.enabled && !isModuleEnabled(entitlements, 'Candidates')) return send(response, 403, { error: 'Candidate submission records are not available on the current plan.' })
          const parsed = parseSubmissionListQuery(url.searchParams)
          if (!parsed.ok) return send(response, 400, { error: parsed.error })
          try {
            if (cloudPersistenceEnabled) {
              const page = await readCloudSubmissionRegistry(parsed.value)
              if (page.projectionReady) return send(response, 200, page)
            }
            return send(response, 200, listSubmissionsFromWorkspace(await readStore(workspaceFile), parsed.value))
          } catch {
            return send(response, 503, { error: 'Submission registry could not be loaded. Apply the submission registry read migration and reconcile the pipeline projection.', code: 'SUBMISSION_REGISTRY_READ_UNAVAILABLE' })
          }
        }
        if (url.searchParams.get('view') === 'candidates') {
          if (!roleCan(actor, 'Candidates')) return send(response, 403, { error: 'Your role cannot read candidate records.' })
          if (planEnforcement.enabled && !isModuleEnabled(entitlements, 'Candidates')) {
            return send(response, 403, { error: 'Candidate records are not available on the current plan.' })
          }
          const parsed = parseCandidateListQuery(url.searchParams)
          if (!parsed.ok) return send(response, 400, { error: parsed.error })
          try {
            if (cloudPersistenceEnabled) {
              const registryPage = await readCloudCandidateRegistry(parsed.value)
              if (registryPage.projectionReady) return send(response, 200, registryPage)
            }
            return send(response, 200, listCandidatesFromWorkspace(await readStore(workspaceFile), parsed.value))
          } catch {
            return send(response, 503, { error: 'Candidate registry could not be loaded. Apply the candidate registry read migration and retry.', code: 'CANDIDATE_REGISTRY_READ_UNAVAILABLE' })
          }
        }
        if (url.searchParams.get('view') === 'requirements') {
          if (!roleCan(actor, 'Requirements')) return send(response, 403, { error: 'Your role cannot read requirement records.' })
          if (planEnforcement.enabled && !isModuleEnabled(entitlements, 'Requirements')) {
            return send(response, 403, { error: 'Requirement records are not available on the current plan.' })
          }
          const parsed = parseRequirementListQuery(url.searchParams)
          if (!parsed.ok) return send(response, 400, { error: parsed.error })
          try {
            if (cloudPersistenceEnabled) {
              const registryPage = await readCloudRequirementRegistry(parsed.value)
              if (registryPage.projectionReady) return send(response, 200, registryPage)
            }
            return send(response, 200, listRequirementsFromWorkspace(await readStore(workspaceFile), parsed.value))
          } catch {
            return send(response, 503, { error: 'Requirement registry could not be loaded. Apply the requirement registry read migration and retry.', code: 'REQUIREMENT_REGISTRY_READ_UNAVAILABLE' })
          }
        }
        if (url.searchParams.get('view') === 'interviews') {
          if (!roleCan(actor, 'Interviews')) return send(response, 403, { error: 'Your role cannot read interview records.' })
          if (planEnforcement.enabled && !isModuleEnabled(entitlements, 'Interviews')) {
            return send(response, 403, { error: 'Interview records are not available on the current plan.' })
          }
          const parsed = parseInterviewListQuery(url.searchParams)
          if (!parsed.ok) return send(response, 400, { error: parsed.error })
          try {
            if (cloudPersistenceEnabled) {
              const registryPage = await readCloudInterviewRegistry(parsed.value)
              if (registryPage.projectionReady) return send(response, 200, registryPage)
            }
            return send(response, 200, listInterviewsFromWorkspace(await readStore(workspaceFile), parsed.value))
          } catch {
            return send(response, 503, { error: 'Interview registry could not be loaded. Apply the interview registry read migration and retry.', code: 'INTERVIEW_REGISTRY_READ_UNAVAILABLE' })
          }
        }
        if (url.searchParams.get('view') === 'placements') {
          if (!roleCan(actor, 'Placements')) return send(response, 403, { error: 'Your role cannot read placement records.' })
          if (planEnforcement.enabled && !isModuleEnabled(entitlements, 'Placements')) {
            return send(response, 403, { error: 'Placement records are not available on the current plan.' })
          }
          const parsed = parsePlacementListQuery(url.searchParams)
          if (!parsed.ok) return send(response, 400, { error: parsed.error })
          try {
            if (cloudPersistenceEnabled) {
              const registryPage = await readCloudPlacementRegistry(parsed.value)
              if (registryPage.projectionReady) return send(response, 200, registryPage)
            }
            return send(response, 200, listPlacementsFromWorkspace(await readStore(workspaceFile), parsed.value))
          } catch {
            return send(response, 503, { error: 'Placement registry could not be loaded. Apply the placement registry read migration and retry.', code: 'PLACEMENT_REGISTRY_READ_UNAVAILABLE' })
          }
        }
        for (const view of ['invoices', 'collections']) {
          if (url.searchParams.get('view') !== view) continue
          const module = view === 'invoices' ? 'Invoices' : 'Collections'
          if (!roleCan(actor, module)) return send(response, 403, { error: 'Your role cannot read ' + view + ' records.' })
          if (planEnforcement.enabled && !isModuleEnabled(entitlements, module)) {
            return send(response, 403, { error: view === 'invoices' ? 'Invoice records are not available on the current plan.' : 'Collection records are not available on the current plan.' })
          }
          const parsed = parseFinanceRegistryQuery(url.searchParams, view)
          if (!parsed.ok) return send(response, 400, { error: parsed.error })
          try {
            if (cloudPersistenceEnabled) {
              const registryPage = await readCloudFinanceRegistry(parsed.value)
              if (registryPage.projectionReady) return send(response, 200, registryPage)
            }
            return send(response, 200, listFinanceRegistryFromWorkspace(await readStore(workspaceFile), parsed.value))
          } catch {
            return send(response, 503, { error: 'Finance registry could not be loaded. Reconcile the workspace register and verify the finance registry read migration.', code: 'FINANCE_REGISTRY_READ_UNAVAILABLE' })
          }
        }
        return send(response, 200, { workspace: workspaceVisibleTo(await readStore(workspaceFile), actor, planEnforcement) })
      }
      if (url.pathname === '/api/workspace' && request.method === 'PUT') {
        const input = await bodyOf(request, 10_000_000)
        if (!input.workspace || typeof input.workspace !== 'object' || Array.isArray(input.workspace)) return send(response, 400, { error: 'Workspace data is invalid.' })
        let denied = false
        let consentBoundaryError = ''
        let financeError = ''
        let replacementError = null
        let offerError = null
        let interviewError = null
        let submissionError = null
        let submissionConflict = false
        let submissionPersistenceError = false
        let interviewPersistenceError = false
        let placementPersistenceError = false
        let placementConflictReason = ''
        let placementValidationError = ''
        let incentiveError = null
        let incentiveValidationError = ''
        let incentivePersistenceError = false
        let incentiveConflictReason = ''
        let vendorPayoutError = null
        let vendorPayoutValidationError = ''
        let vendorPayoutPersistenceError = false
        let vendorPayoutConflictReason = ''
        let recruitmentConflictReason = ''
        let auditPersistedAtomically = false
        let activeJobLimitError = null
        let auditEvents = []
        let savedWorkspace = null
        await queueWrite('workspace', async () => {
          const current = await readStore(workspaceFile)
          const billingSettings = await readStore(settingsFile) || {}
          const { entitlements } = resolveWorkspaceEntitlements(billingSettings)
          const planEnforcement = { enabled: billingSettings.billing?.enforcementEnabled === true, entitlements }
          let merged = mergeWorkspaceForRole(input.workspace, current, actor, planEnforcement)
          if (!merged) { denied = true; return }
          const consentBoundary = enforceCandidateConsentBoundary(merged, current)
          if (consentBoundary.error) { consentBoundaryError = consentBoundary.error; return }
          merged = consentBoundary.workspace
          if (billingSettings.billing?.enforcementEnabled === true) {
            const check = evaluateActiveJobLimit(entitlements, current?.requirements || [], merged.requirements || [])
            if (!check.allowed) {
              activeJobLimitError = { error: 'Active job limit reached for this plan. Close, fill, cancel, or put a job on hold before adding another.', code: 'ACTIVE_JOB_LIMIT', limit: check.limit, current: check.current, requested: check.next }
              return
            }
          }
          const now = new Date()
          let today = now.toISOString().slice(0, 10)
          try { today = new Intl.DateTimeFormat('en-CA', { timeZone: String(billingSettings.timezone || 'Asia/Kolkata') }).format(now) } catch {}
          const replacementResult = applyReplacementGuaranteeLifecycle(merged, current, actor, {
            at: now.toISOString(),
            today,
            idFactory: randomUUID,
          })
          if (!replacementResult.ok) { replacementError = replacementResult; return }
          const offerResult = applyOfferDocumentLifecycle(replacementResult.workspace, current, actor, {
            at: now.toISOString(),
            idFactory: randomUUID,
          })
          if (!offerResult.ok) { offerError = offerResult; return }
          const submissionResult = applyCandidateSubmissionLifecycle(offerResult.workspace, current, actor, {
            at: now.toISOString(),
            today,
            idFactory: randomUUID,
          })
          if (!submissionResult.ok) { submissionError = submissionResult; return }
          const interviewResult = applyInterviewLifecycle(submissionResult.workspace, current, actor, {
            at: now.toISOString(),
            today,
            timeZone: String(billingSettings.timezone || 'Asia/Kolkata'),
            idFactory: randomUUID,
          })
          if (!interviewResult.ok) { interviewError = interviewResult; return }
          const candidateResult = applyCandidateRegistryLifecycle(interviewResult.workspace, current, actor, {
            at: now.toISOString(),
            idFactory: randomUUID,
          })
          if (!candidateResult.ok) { submissionError = candidateResult; return }
          const incentiveResult = applyRecruiterIncentiveLifecycle(candidateResult.workspace, current, actor, {
            at: now.toISOString(),
            idFactory: randomUUID,
          })
          if (!incentiveResult.ok) { incentiveError = incentiveResult; return }
          const vendorPayoutResult = applyVendorPayoutLifecycle(incentiveResult.workspace, current, actor, {
            at: now.toISOString(),
            today,
            idFactory: randomUUID,
            documents: [],
          })
          if (!vendorPayoutResult.ok) { vendorPayoutError = vendorPayoutResult; return }
          const validatedWorkspace = vendorPayoutResult.workspace
          financeError = validateCandidatePrivacyDates(validatedWorkspace.candidates || []) || validateFinanceWorkspace(validatedWorkspace, current)
          if (financeError) return
          auditEvents = workspaceAuditDiff(current, validatedWorkspace, actor)
          let placementProjection = null
          let incentiveProjection = null
          let vendorPayoutProjection = null
          if (cloudPersistenceEnabled) {
            try {
              placementProjection = toPlacementPersistenceRows({
                previousWorkspace: current,
                workspace: validatedWorkspace,
                actor,
                at: now.toISOString(),
              })
            } catch (error) {
              placementValidationError = error?.message || 'Placement persistence validation failed.'
              return
            }
            if (incentiveResult.hasChanges) {
              try {
                incentiveProjection = toRecruiterIncentivePersistenceRows(incentiveResult)
              } catch (error) {
                incentiveValidationError = error?.message || 'Recruiter incentive persistence validation failed.'
                return
              }
            }
            if (vendorPayoutResult.hasChanges) {
              try {
                vendorPayoutProjection = toVendorPayoutPersistenceRows(vendorPayoutResult)
              } catch (error) {
                vendorPayoutValidationError = error?.message || 'Vendor payout persistence validation failed.'
                return
              }
            }
          }
          if (cloudPersistenceEnabled && candidateResult.candidateEvents.length
            && (interviewResult.events.length || placementProjection?.hasChanges || incentiveProjection?.hasChanges || vendorPayoutProjection?.hasChanges)) {
            submissionError = { status: 409, error: 'Save candidate profile and pipeline changes separately from interview, placement or incentive changes so each relational transaction remains atomic.' }
            return
          }
          if (cloudPersistenceEnabled && !candidateResult.candidateEvents.length
            && (interviewResult.events.length || placementProjection?.hasChanges || incentiveProjection?.hasChanges || vendorPayoutProjection?.hasChanges)) {
            try {
              const candidatePage = await readCloudCandidateRegistry({ query: '', status: null, recruiterId: null, vendorId: null, page: 1, pageSize: 1, offset: 0 })
              if (!candidatePage.projectionReady) {
                submissionError = { status: 503, error: 'Candidate registry reconciliation is incomplete. Backfill and verify candidate profile IDs before recording interview, placement or incentive changes.', code: 'CANDIDATE_REGISTRY_RECONCILIATION_REQUIRED' }
                return
              }
            } catch {
              submissionError = { status: 503, error: 'Candidate registry readiness could not be verified. Apply and verify the candidate registry read migration before recording interview or placement changes.', code: 'CANDIDATE_REGISTRY_READ_UNAVAILABLE' }
              return
            }
          }
          if (placementProjection?.hasChanges || incentiveProjection?.hasChanges || vendorPayoutProjection?.hasChanges) {
            try {
              const persisted = await recordCloudPlacementWorkflow({
                expectedWorkspace: current,
                workspace: validatedWorkspace,
                auditEvents,
                submissions: submissionResult.changedSubmissions,
                pipelineEvents: submissionResult.events,
                interviews: interviewResult.changedInterviews,
                interviewEvents: interviewResult.events,
                placementRows: placementProjection.placementRows,
                offerDocumentRows: placementProjection.offerDocumentRows,
                offerDocumentEvents: placementProjection.offerDocumentEvents,
                guaranteeRows: placementProjection?.guaranteeRows || [],
                guaranteeEvents: placementProjection?.guaranteeEvents || [],
                deletedPlacementIds: placementProjection?.deletedPlacementIds || [],
                incentiveRows: incentiveProjection?.incentiveRows || [],
                incentiveEvents: incentiveProjection?.incentiveEventRows || [],
                vendorPayoutRows: vendorPayoutProjection?.payoutRows || [],
                vendorPayoutEvents: vendorPayoutProjection?.eventRows || [],
                vendorPayoutPayments: vendorPayoutProjection?.paymentRows || [],
              })
              if (!persisted.saved) {
                if (persisted.reason === 'vendor_payout_invalid') {
                  vendorPayoutValidationError = 'Vendor payout ledger rejected invalid terms, payment facts or event metadata.'
                  return
                }
                if (['vendor_payout_conflict', 'vendor_payout_link_conflict'].includes(persisted.reason)) {
                  vendorPayoutConflictReason = persisted.reason
                  return
                }
                if (persisted.reason === 'incentive_invalid') {
                  incentiveValidationError = 'Recruiter incentive ledger rejected an invalid amount, status or event snapshot.'
                  return
                }
                if (['incentive_conflict', 'incentive_link_conflict'].includes(persisted.reason)) {
                  incentiveConflictReason = persisted.reason
                  return
                }
                placementConflictReason = persisted.reason || 'conflict'
                return
              }
              auditPersistedAtomically = true
            } catch {
              if (placementProjection?.hasChanges) placementPersistenceError = true
              if (incentiveProjection?.hasChanges) incentivePersistenceError = true
              if (vendorPayoutProjection?.hasChanges) vendorPayoutPersistenceError = true
              return
            }
          } else if (interviewResult.events.length && cloudPersistenceEnabled) {
            try {
              const persisted = await recordCloudRecruitmentWorkflow({
                expectedWorkspace: current,
                workspace: validatedWorkspace,
                auditEvents,
                submissions: submissionResult.changedSubmissions,
                pipelineEvents: submissionResult.events,
                interviews: interviewResult.changedInterviews,
                interviewEvents: interviewResult.events,
              })
              if (!persisted.saved) { recruitmentConflictReason = persisted.reason || 'conflict'; return }
              auditPersistedAtomically = true
            } catch {
              interviewPersistenceError = true
              return
            }
          } else if ((candidateResult.candidateEvents.length || submissionResult.events.length) && cloudPersistenceEnabled) {
            try {
              const persisted = await recordCloudCandidatePipeline({
                expectedWorkspace: current,
                workspace: validatedWorkspace,
                auditEvents,
                submissions: submissionResult.changedSubmissions,
                pipelineEvents: submissionResult.events,
                candidateRows: candidateResult.candidateRows,
                candidateSkills: candidateResult.candidateSkills,
                candidateEmployments: candidateResult.candidateEmployments,
                candidateEducation: candidateResult.candidateEducation,
                candidateEvents: candidateResult.candidateEvents,
              })
              if (!persisted.saved) { submissionConflict = true; return }
              auditPersistedAtomically = true
            } catch {
              submissionPersistenceError = true
              return
            }
          } else {
            await writeStore(workspaceFile, validatedWorkspace)
          }
          savedWorkspace = workspaceVisibleTo(validatedWorkspace, actor, planEnforcement)
        })
        if (denied) return send(response, 403, { error: 'This role cannot modify workspace records or initialize the workspace.' })
        if (consentBoundaryError) return send(response, 400, { error: consentBoundaryError })
        if (activeJobLimitError) return send(response, 409, activeJobLimitError)
        if (replacementError) return send(response, replacementError.status || 400, { error: replacementError.error })
        if (offerError) return send(response, offerError.status || 400, { error: offerError.error })
        if (submissionError) return send(response, submissionError.status || 400, { error: submissionError.error })
        if (interviewError) return send(response, interviewError.status || 400, { error: interviewError.error })
        if (placementValidationError) return send(response, 400, { error: placementValidationError })
        if (incentiveError) return send(response, incentiveError.status || 400, { error: incentiveError.error })
        if (vendorPayoutError) return send(response, vendorPayoutError.status || 400, { error: vendorPayoutError.error, code: 'VENDOR_PAYOUT_INVALID' })
        if (vendorPayoutValidationError) return send(response, 400, { error: vendorPayoutValidationError, code: 'VENDOR_PAYOUT_INVALID' })
        if (vendorPayoutConflictReason) return send(response, 409, { error: 'Vendor payout or payment changed concurrently or conflicts with its joined placement. Reload and resolve the conflict.', code: 'VENDOR_PAYOUT_CONFLICT' })
        if (vendorPayoutPersistenceError) return send(response, 503, { error: 'Vendor payout relational persistence is unavailable. Apply and verify the vendor payout ledger migration.', code: 'VENDOR_PAYOUT_PERSISTENCE_UNAVAILABLE' })
        if (incentiveValidationError) return send(response, 400, { error: incentiveValidationError })
        if (incentiveConflictReason) return send(response, 409, { error: 'Recruiter incentive changed concurrently or conflicts with its joined placement. Reload and resolve the conflict.', code: 'RECRUITER_INCENTIVE_CONFLICT' })
        if (financeError) return send(response, 400, { error: financeError })
        if (submissionConflict) return send(response, 409, { error: 'Workspace changed while the candidate pipeline was being saved. Reload and retry.', code: 'WORKSPACE_CONFLICT' })
        if (submissionPersistenceError) return send(response, 503, { error: 'Candidate profile and pipeline relational persistence is unavailable. Apply the candidate registry and pipeline migrations before changing profiles or submissions.', code: 'CANDIDATE_PIPELINE_PERSISTENCE_UNAVAILABLE' })
        if (recruitmentConflictReason === 'schedule_conflict') return send(response, 409, { error: 'The interview slot conflicts with another scheduled candidate or interviewer. Choose a different slot.', code: 'INTERVIEW_SCHEDULE_CONFLICT' })
        if (recruitmentConflictReason === 'interview_conflict') return send(response, 409, { error: 'The interview reference or event already exists with different data. Reload and resolve the conflict.', code: 'INTERVIEW_RECORD_CONFLICT' })
        if (recruitmentConflictReason) return send(response, 409, { error: 'Workspace changed while interview or pipeline changes were being saved. Reload and retry.', code: 'WORKSPACE_CONFLICT' })
        if (placementConflictReason && ['placement_conflict', 'placement_link_conflict', 'placement_event_conflict'].includes(placementConflictReason)) return send(response, 409, { error: 'A placement, offer-document or replacement guarantee record changed concurrently or conflicts with existing history. Reload and resolve the conflict.', code: 'PLACEMENT_RECORD_CONFLICT' })
        if (placementConflictReason) return send(response, 409, { error: 'Workspace changed while offer or placement changes were being saved. Reload and retry.', code: 'WORKSPACE_CONFLICT' })
        if (placementPersistenceError) return send(response, 503, { error: 'Offer, placement and replacement guarantee persistence is unavailable. Apply and verify the placement lifecycle migration before changing placements.', code: 'PLACEMENT_PERSISTENCE_UNAVAILABLE' })
        if (incentivePersistenceError) return send(response, 503, { error: 'Recruiter incentive relational persistence is unavailable. Apply and verify the recruiter incentive ledger migration before changing incentives.', code: 'RECRUITER_INCENTIVE_PERSISTENCE_UNAVAILABLE' })
        if (interviewPersistenceError) return send(response, 503, { error: 'Interview relational persistence is unavailable. Apply and verify the interview lifecycle migration before changing interviews.', code: 'INTERVIEW_PERSISTENCE_UNAVAILABLE' })
        if (!auditPersistedAtomically) await persistAuditEvents(auditEvents)
        return send(response, 200, { ok: true, workspace: savedWorkspace })
      }
      if (url.pathname === '/api/documents' && request.method === 'GET') {
        let documents = null
        await queueWrite('documents', async () => {
          documents = await readStore(documentsFile)
          if (documents !== null) {
            const secured = await secureDocumentList(documents)
            if (documents.some((document) => typeof document.fileData === 'string')) await writeStore(documentsFile, secured)
            documents = await hydratePrivateDocuments(secured)
          }
        })
        return send(response, 200, { documents: (documents || []).filter((document) => documentAllowed(document, actor)), initialized: documents !== null })
      }
      if (url.pathname === '/api/documents' && request.method === 'PUT') {
        if (!publicUser(actor).permissions.canEdit) return send(response, 403, { error: 'This role has read-only access.' })
        const input = await bodyOf(request, 24_000_000)
        if (!Array.isArray(input.documents)) return send(response, 400, { error: 'Document list is invalid.' })
        let auditEvents = []
        await queueWrite('documents', async () => {
          const current = await readStore(documentsFile)
          if (current === null) {
            const allowed = await Promise.all(input.documents.filter((document) => documentAllowed(document, actor, 'write')).map(async (document) => protectDocumentFile(preserveCandidateRetentionFields(document, null, actor))))
            await writeStore(documentsFile, allowed)
            auditEvents = documentAuditDiff([], allowed, actor)
          } else {
            const preserved = current.filter((document) => !documentAllowed(document, actor, 'write') || (document.type === 'Candidate CV' && !actor.isOwner))
            const existingById = new Map(current.filter((document) => document?.id != null).map((document) => [String(document.id), document]))
            const allowed = await Promise.all(input.documents.filter((document) => documentAllowed(document, actor, 'write')).map(async (document) => {
              const existing = existingById.get(String(document.id))
              return protectDocumentFile(preserveCandidateRetentionFields(document, existing, actor), existing)
            }))
            const allowedIds = new Set(allowed.filter((document) => document?.id != null).map((document) => String(document.id)))
            const retained = preserved.filter((document) => !documentAllowed(document, actor, 'write') || !allowedIds.has(String(document.id)))
            const nextDocuments = [...allowed, ...retained]
            await writeStore(documentsFile, nextDocuments)
            await deleteRemovedDocumentFiles(current, nextDocuments)
            auditEvents = documentAuditDiff(current, nextDocuments, actor)
          }
        })
        await persistAuditEvents(auditEvents)
        return send(response, 200, { ok: true })
      }
      if (url.pathname === '/api/documents' && request.method === 'POST') {
        if (!publicUser(actor).permissions.canEdit) return send(response, 403, { error: 'This role has read-only access.' })
        const input = await bodyOf(request, 24_000_000)
        const document = input.document
        if (!document || (typeof document.id !== 'string' && typeof document.id !== 'number') || typeof document.title !== 'string') return send(response, 400, { error: 'Document record is invalid.' })
        if (!documentAllowed(document, actor, 'write')) return send(response, 403, { error: 'This role cannot manage this document type.' })
        if (typeof document.fileData === 'string' && document.fileData.length > 22_000_000) return send(response, 413, { error: 'Uploaded file exceeds the 15 MB limit.' })
        let auditEvents = []
        let deniedRetention = false
        await queueWrite('documents', async () => {
          const current = await readStore(documentsFile) || []
          const existing = current.find((item) => String(item.id) === String(document.id))
          if (document.type === 'Candidate CV' && !actor.isOwner && candidateRetentionFields.some((field) => JSON.stringify(existing?.[field] ?? null) !== JSON.stringify(document[field] ?? null))) {
            deniedRetention = true
            return
          }
          const safeDocument = await protectDocumentFile(preserveCandidateRetentionFields(document, existing, actor), existing)
          const next = [safeDocument, ...current.filter((item) => String(item.id) !== String(document.id))]
          await writeStore(documentsFile, next)
          await deleteRemovedDocumentFiles(current, next)
          auditEvents = documentAuditDiff(current, next, actor)
        })
        if (deniedRetention) return send(response, 403, { error: 'Only the workspace owner can update candidate CV retention reviews.' })
        await persistAuditEvents(auditEvents)
        return send(response, 200, { ok: true })
      }
      if (url.pathname === '/api/documents/retention/review-required' && request.method === 'POST') {
        if (!roleCan(actor, 'Candidates', 'write')) return send(response, 403, { error: 'This role cannot manage candidate CV retention.' })
        const input = await bodyOf(request)
        const ids = input.documentIds
        if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100
          || ids.some((id) => (typeof id !== 'string' && typeof id !== 'number') || !String(id).trim())
          || new Set(ids.map(String)).size !== ids.length) {
          return send(response, 400, { error: 'Provide 1–100 unique candidate CV document IDs.' })
        }
        let updatedDocuments = null
        let auditEvents = []
        await queueWrite('documents', async () => {
          const current = await readStore(documentsFile) || []
          const selected = ids.map((id) => current.find((document) => String(document.id) === String(id)))
          if (selected.some((document) => !document || document.type !== 'Candidate CV' || !documentAllowed(document, actor, 'write'))) return
          const at = new Date().toISOString()
          const selectedIds = new Set(ids.map(String))
          const next = current.map((document) => selectedIds.has(String(document.id))
            ? { ...document, retentionStatus: 'Review Required', retentionReviewAt: at, retentionReviewBy: null, retentionReason: 'Candidate consent withdrawn' }
            : document)
          await writeStore(documentsFile, next)
          updatedDocuments = next.filter((document) => selectedIds.has(String(document.id)))
          auditEvents = documentAuditDiff(current, next, actor)
        })
        if (!updatedDocuments) return send(response, 404, { error: 'One or more candidate CV documents were not found or cannot be updated.' })
        await persistAuditEvents(auditEvents)
        return send(response, 200, { documents: updatedDocuments })
      }
      const retentionRoute = url.pathname.match(/^\/api\/documents\/([^/]+)\/retention$/)
      if (retentionRoute && request.method === 'PATCH') {
        const input = await bodyOf(request)
        if (!['Reviewed', 'Review Required'].includes(input.status)) return send(response, 400, { error: 'Choose a valid candidate CV review status.' })
        if (input.status === 'Reviewed' && !actor.isOwner) return send(response, 403, { error: 'Only the workspace owner can complete a candidate CV review.' })
        if (input.status === 'Review Required' && !roleCan(actor, 'Candidates', 'write')) return send(response, 403, { error: 'This role cannot manage candidate CV retention.' })
        const id = decodeURIComponent(retentionRoute[1])
        let updated = null
        let auditEvents = []
        await queueWrite('documents', async () => {
          const current = await readStore(documentsFile) || []
          const target = current.find((item) => String(item.id) === id)
          if (!target || target.type !== 'Candidate CV' || !documentAllowed(target, actor, 'write')) return
          const at = new Date().toISOString()
          updated = { ...target, retentionStatus: input.status, retentionReviewAt: at, retentionReviewBy: input.status === 'Reviewed' ? actor.id : null, retentionReason: input.status === 'Reviewed' ? 'Owner completed review' : input.reason === 'Candidate consent withdrawn' ? 'Candidate consent withdrawn' : 'Review reopened' }
          const next = current.map((item) => String(item.id) === id ? updated : item)
          await writeStore(documentsFile, next)
          auditEvents = documentAuditDiff(current, next, actor)
        })
        if (!updated) return send(response, 404, { error: 'Candidate CV not found.' })
        await persistAuditEvents(auditEvents)
        return send(response, 200, { document: updated })
      }
      const documentRoute = url.pathname.match(/^\/api\/documents\/([^/]+)$/)
      if (documentRoute && request.method === 'DELETE') {
        if (!publicUser(actor).permissions.canEdit) return send(response, 403, { error: 'This role has read-only access.' })
        const id = decodeURIComponent(documentRoute[1])
        let denied = false
        let deniedStatus = 0
        let denialMessage = ''
        let notFound = false
        let auditEvents = []
        await queueWrite('documents', async () => {
          const current = await readStore(documentsFile) || []
          const target = current.find((document) => String(document.id) === id)
          if (!target) { notFound = true; return }
          if (!documentAllowed(target, actor, 'write')) { denied = true; return }
          if (target.type === 'Candidate CV') {
            if (!actor.isOwner) { denied = true; denialMessage = 'Only the workspace owner can delete candidate CVs.'; return }
            const workspace = await readStore(workspaceFile) || {}
            const candidate = candidateForDocument(target, workspace.candidates || [])
            if (!candidate) { deniedStatus = 409; denialMessage = 'Link this CV to one candidate before deletion.'; return }
            const today = new Date().toISOString().slice(0, 10)
            if (!isValidRetentionDate(candidate.retentionUntil)) { deniedStatus = 409; denialMessage = 'Set a valid candidate retention review date before deleting this CV.'; return }
            if (candidate.retentionUntil > today) { deniedStatus = 409; denialMessage = 'The candidate retention review date has not been reached.'; return }
            const reviewer = users.find((user) => user.id === target.retentionReviewBy && user.isOwner && user.active)
            if (target.retentionStatus !== 'Reviewed' || !reviewer) { deniedStatus = 409; denialMessage = 'An active workspace owner must review this CV before deletion.'; return }
          }
          const next = current.filter((document) => String(document.id) !== id)
          await writeStore(documentsFile, next)
          await deleteRemovedDocumentFiles(current, next)
          auditEvents = documentAuditDiff(current, next, actor)
        })
        if (notFound) return send(response, 404, { error: 'Document not found.' })
        if (denied) return send(response, 403, { error: denialMessage || 'This role cannot delete this document type.' })
        if (deniedStatus) return send(response, deniedStatus, { error: denialMessage })
        await persistAuditEvents(auditEvents)
        return send(response, 200, { ok: true })
      }
      return send(response, 404, { error: 'Not found.' })
    }

    if (request.method === 'POST' && url.pathname === '/api/auth/logout') {
      const token = cookieOf(request, 'recruitos_session')
      if (sessions.delete(token ? sessionDigest(token) : '')) await persistSessions()
      return send(response, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) })
    }
    return send(response, 404, { error: 'Not found.' })
  } catch (error) {
    console.error('RecruitOS API request failed:', error)
    const status = error.status || (error instanceof TypeError ? 400 : 500)
    return send(response, status, { error: status < 500 ? error.message : 'Request could not be completed.' })
  }
})

const host = process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'
server.listen(port, host, () => console.log(`RecruitOS API listening on port ${port}`))
