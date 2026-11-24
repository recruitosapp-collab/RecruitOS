import { createServer } from 'node:http'
import { dispatchNodeHandler } from './cloudflareHttp.js'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { promisify } from 'node:util'
import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { deletePrivateFile, readPrivateFile, writePrivateFile } from './privateFileStorage.js'
import { validateFinanceWorkspace } from './financeValidation.js'
import { cloudPersistenceEnabled, readCloudStore, writeCloudStore, supabase, tenantId } from './cloudStore.js'
import { createTenantRequestHandler } from './tenantRequest.js'
import { createTenantAuthStateProxy, replaceTenantAuthStateValue } from './tenantAuthState.js'
import { currentTenantId, runWithTenant } from './tenantContext.js'
import { runWithTenantAuthState } from './tenantAuthState.js'
import { resolveTenantMembership } from './tenantAccess.js'
import { enqueueTenantQueue as enqueueTenantQueueOperation } from './tenantQueue.js'
import { createSession as createSessionOperation, revokeUserSessions as revokeUserSessionsOperation, resolveSessionUser, revokeSession } from './sessionLifecycle.js'
import { sendInvitationEmail } from './invitationEmail.js'
import { cashfreeConfiguration, createCashfreeOrder, fetchCashfreeOrderPayments, verifyCashfreeWebhook, parseCashfreePaymentWebhook, cashfreePayloadHash } from './cashfreePayments.js'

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
const legacySessions = new Map()
const legacyAuthState = { users: null, sessions: legacySessions, roles: null, loginAttempts: null }
const sessions = createTenantAuthStateProxy('sessions', legacyAuthState)
const sessionsQueues = new Map()
const auditQueues = new Map()
const legacyLoginAttempts = new Map()
legacyAuthState.loginAttempts = legacyLoginAttempts
const loginAttempts = createTenantAuthStateProxy('loginAttempts', legacyAuthState)
const platformAuthAttempts = new Map()
const platformAuthAttemptLimit = 8
const platformAuthWindowMs = 60_000
function platformAuthAttemptState(request, scope = 'login') {
  const key = (request.socket.remoteAddress || 'local') + ':' + scope
  const now = Date.now()
  const current = platformAuthAttempts.get(key)
  if (current && current.resetAt <= now) platformAuthAttempts.delete(key)
  if (platformAuthAttempts.size > 5000) {
    for (const [attemptKey, value] of platformAuthAttempts) if (value.resetAt <= now) platformAuthAttempts.delete(attemptKey)
    while (platformAuthAttempts.size > 5000) platformAuthAttempts.delete(platformAuthAttempts.keys().next().value)
  }
  const attempt = platformAuthAttempts.get(key) || { count: 0, resetAt: now + platformAuthWindowMs }
  if (attempt.count >= platformAuthAttemptLimit) return { blocked: true, retryAfter: Math.max(1, Math.ceil((attempt.resetAt - Date.now()) / 1000)) }
  return { blocked: false, key, attempt }
}
function recordPlatformAuthFailure(request, scope = 'login') {
  const state = platformAuthAttemptState(request, scope)
  if (state.blocked) return state
  state.attempt.count += 1
  platformAuthAttempts.set(state.key, state.attempt)
  return { blocked: state.attempt.count >= platformAuthAttemptLimit, retryAfter: Math.max(1, Math.ceil((state.attempt.resetAt - Date.now()) / 1000)) }
}
function clearPlatformAuthAttempts(request, scope = 'login') {
  platformAuthAttempts.delete((request.socket.remoteAddress || 'local') + ':' + scope)
}
const allowedOrigins = new Set((process.env.RECRUITOS_ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(','))
const workspaceQueues = new Map()
const documentsQueues = new Map()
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
  { id: 'vendor', name: 'Vendor Partner', description: 'Restricted vendor portal access to the vendor’s own relationship.', modules: ['Vendors'], canEdit: false, canManageTeam: false, builtIn: true },
]

if (!cloudPersistenceEnabled) await mkdir(dirname(dataFile), { recursive: true })
if (process.env.NODE_ENV === 'production' && !process.env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY) {
  throw new Error('Production requires RECRUITOS_DOCUMENT_ENCRYPTION_KEY.')
}
const legacyUsers = await readStore(dataFile) ?? []
if (!Array.isArray(legacyUsers)) throw new Error('RecruitOS user store is invalid.')
legacyAuthState.users = legacyUsers
const users = createTenantAuthStateProxy('users', legacyAuthState)

const persistedSessions = await readStore(sessionsFile)
if (Array.isArray(persistedSessions)) {
  for (const entry of persistedSessions) {
    if (!Array.isArray(entry) || entry.length !== 2 || !/^[a-f0-9]{64}$/.test(entry[0])) continue
    const session = entry[1]
    if (session && Number(session.expiresAt) > Date.now() && users.some((user) => user.id === session.userId && user.active)) sessions.set(entry[0], session)
  }
}

const persistedRoles = await readStore(rolesFile)
const legacyRoles = Array.isArray(persistedRoles) ? persistedRoles : defaultRoles
legacyAuthState.roles = legacyRoles
const roles = createTenantAuthStateProxy('roles', legacyAuthState)
if (persistedRoles === null) await writeStore(rolesFile, roles)
let rolesChanged = false
replaceTenantAuthStateValue('roles', roles.map((role) => {
  if (role.builtIn && ['owner', 'super-admin'].includes(role.id) && Array.isArray(role.modules) && !role.modules.includes('AI Assistant')) {
    rolesChanged = true
    return { ...role, modules: [...role.modules, 'AI Assistant'] }
  }
  return role
}), legacyAuthState)
if (rolesChanged) await writeStore(rolesFile, roles)
if (!Array.isArray(persistedSessions) || sessions.size !== persistedSessions.length) await writeStore(sessionsFile, [...sessions.entries()])

function send(response, status, body, headers = {}) {
  const securityHeaders = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Resource-Policy': 'same-origin',
    ...(process.env.NODE_ENV === 'production' ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
    ...headers,
  }
  response.writeHead(status, securityHeaders)
  response.end(JSON.stringify(body))
}
async function bodyOf(request, maxBytes = 512_000) {
  let body = ''
  for await (const chunk of request) {
    body += chunk
    if (body.length > maxBytes) throw Object.assign(new Error('Request is too large.'), { status: 413 })
  }
  try { return body ? JSON.parse(body) : {} } catch { throw Object.assign(new Error('Invalid JSON.'), { status: 400 }) }
}

async function rawBodyOf(request, maxBytes = 512_000) {
  let body = ''
  for await (const chunk of request) {
    body += chunk.toString('utf8')
    if (body.length > maxBytes) throw Object.assign(new Error('Request is too large.'), { status: 413 })
  }
  return body
}

function cookieOf(request, name) {
  const part = (request.headers.cookie || '').split(';').map((value) => value.trim()).find((value) => value.startsWith(`${name}=`))
  return part ? decodeURIComponent(part.slice(name.length + 1)) : ''
}

const sessionDigest = (token) => createHash('sha256').update(token).digest('hex')

function tenantQueueKey() {
  return currentTenantId() || tenantId || 'legacy-default'
}

function enqueueTenantQueue(queueMap, operation) {
  return enqueueTenantQueueOperation(queueMap, tenantQueueKey(), operation)
}

async function persistSessions(digest, session, operation = 'snapshot') {
  const tenantId = currentTenantId()
  if (tenantId && cloudPersistenceEnabled && supabase && operation === 'snapshot') return
  if (tenantId && cloudPersistenceEnabled && supabase && operation !== 'snapshot') {
    if (operation === 'delete') {
      const { error } = await supabase.rpc('recruitos_revoke_tenant_session', { p_tenant_id: tenantId, p_token_digest: digest })
      if (error) throw new Error('Could not revoke durable tenant session.')
      return
    }
    const { error } = await supabase.rpc('recruitos_upsert_tenant_session', {
      p_tenant_id: tenantId,
      p_token_digest: digest,
      p_app_user_id: session.userId,
      p_expires_at: new Date(session.expiresAt).toISOString(),
    })
    if (error) throw new Error('Could not persist durable tenant session.')
    return
  }
  return enqueueTenantQueue(sessionsQueues, () => writeStore(sessionsFile, [...sessions.entries()]))
}

async function createSession(user) {
  return createSessionOperation({ user, sessions, digestToken: sessionDigest, ttlMs: sessionTtlMs, persist: persistSessions })
}

async function revokeUserSessions(userId) {
  const result = revokeUserSessionsOperation({ userId, sessions })
  if (!result.changed) return false
  const tenantId = currentTenantId()
  if (tenantId && cloudPersistenceEnabled && supabase) {
    const { error } = await supabase.rpc('recruitos_revoke_tenant_user_sessions', { p_tenant_id: tenantId, p_app_user_id: userId })
    if (error) throw new Error('Could not revoke durable tenant user sessions.')
  } else {
    await persistSessions()
  }
  return true
}

function roleFor(user) {
  return roles.find((role) => role.id === user.roleId) || roles.find((role) => role.name === user.role) || roles.find((role) => role.id === 'viewer')
}

function platformMembershipRoleFor(user) {
  if (user?.roleId === 'vendor' || user?.vendorRecordId) return 'vendor'
  if (user?.isOwner || user?.roleId === 'owner') return 'owner'
  const role = roleFor(user)
  if (role?.canManageTeam) return 'admin'
  if (role?.modules?.some((module) => ['Candidates', 'Requirements', 'Interviews'].includes(module))) return 'recruiter'
  return 'viewer'
}

const platformAdminEmails = new Set((process.env.RECRUITOS_PLATFORM_ADMIN_EMAILS || '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean))
function isPlatformAdminEmail(email) { return platformAdminEmails.has(String(email || '').trim().toLowerCase()) }

async function createTenantNotification(tenantId, recipientUserId, category, title, message, data = {}) {
  if (!tenantId || !recipientUserId || !cloudPersistenceEnabled || !supabase) return
  try {
    await supabase.rpc('recruitos_create_tenant_notification', {
      p_tenant_id: tenantId, p_recipient_app_user_id: recipientUserId, p_category: category,
      p_title: title, p_message: message, p_data: data,
    })
  } catch {}
}

async function persistPlatformAuditEvent(actor, action, tenantId, details = {}, entityType = 'Tenant', entityId = null) {
  return supabase.from('platform_admin_audit_events').insert({
    actor_email: actor.email,
    action,
    entity_type: entityType,
    entity_id: entityId == null ? (tenantId == null ? String(details.code || action) : String(tenantId)) : String(entityId),
    target_tenant_id: tenantId,
    details,
  })
}

async function refundAiReservation(tenantId, reservationId, appUserId) {
  if (!tenantId || !reservationId || !cloudPersistenceEnabled || !supabase) return
  const { data, error } = await supabase.rpc('recruitos_refund_ai_credits', { p_tenant_id: tenantId, p_reservation_id: reservationId, p_app_user_id: appUserId })
  if (error || data !== true) throw new Error('AI credit refund could not be confirmed.')
}

function publicUser(user) {
  const role = roleFor(user)
  const isPlatformAdmin = Boolean(user.isPlatformAdmin) || isPlatformAdminEmail(user.email)
  return {
    id: user.id, name: user.name, email: user.email, role: isPlatformAdmin ? 'Platform Admin' : role?.name || 'Viewer', roleId: role?.id || 'viewer',
    isOwner: Boolean(user.isOwner), isPlatformAdmin, reportsToId: user.reportsToId || null,
    permissions: { modules: role?.modules || [], canEdit: Boolean(role?.canEdit), canManageTeam: Boolean(role?.canManageTeam) || Boolean(user.isOwner) },
  }
}

const workspaceModuleForField = { clients: 'Leads & CRM', requirements: 'Requirements', candidates: 'Candidates', interviews: 'Interviews' }
const workspaceModuleForRecord = { Agreements: 'Agreements', Placements: 'Placements', Invoices: 'Invoices', Collections: 'Collections', Recruiters: 'Recruiters', Vendors: 'Vendors' }
const documentModule = { 'Client Agreement': 'Agreements', 'Vendor Agreement': 'Vendors', 'Job Description': 'Requirements', 'Interview Summary': 'Interviews', 'AI Extraction': 'Documents', 'Email Draft': 'Documents', 'Match Report': 'Requirements', 'Candidate CV': 'Candidates', 'Placement Offer Letter': 'Placements', Invoice: 'Invoices' }

function roleCan(user, module, action = 'read') {
  const role = roleFor(user)
  if (!role?.modules.includes(module)) return false
  if (action === 'read') return true
  return Boolean(user.isOwner || role.canEdit)
}

function planFeatureEnabled(entitlements, feature) {
  return !entitlements || entitlements.features?.[feature] !== false
}

function workspaceDataFeature(key) {
  if (key === 'Vendors') return 'vendor_management'
  if (['Invoices', 'Collections'].includes(key)) return 'advanced_finance'
  return null
}

function workspaceVisibleTo(workspace, user, entitlements = null) {
  if (!workspace) return null
  if (user?.roleId === 'vendor' || user?.vendorRecordId) {
    const vendorFields = ['id','recordCode','name','companyName','vendorName','contactName','email','contactEmail','phone','mobile','website','address','city','state','country','specialization','services','status','joinedAt','createdAt','updatedAt']
    const ownVendor = (workspace.workspaceData?.Vendors || []).filter((row) => String(row.id) === String(user.vendorRecordId)).map((row) => Object.fromEntries(vendorFields.filter((field) => Object.hasOwn(row,field)).map((field) => [field,row[field]])))
    return { clients: [], requirements: [], candidates: [], interviews: [], workspaceData: Object.fromEntries(workspaceDataFields.map((key) => [key, key === 'Vendors' ? ownVendor : []])) }
  }
  return {
    clients: roleCan(user, workspaceModuleForField.clients) ? workspace.clients || [] : [],
    requirements: roleCan(user, workspaceModuleForField.requirements) ? workspace.requirements || [] : [],
    candidates: roleCan(user, workspaceModuleForField.candidates) ? workspace.candidates || [] : [],
    interviews: roleCan(user, workspaceModuleForField.interviews) ? workspace.interviews || [] : [],
    workspaceData: Object.fromEntries(workspaceDataFields.map((key) => {
      const feature = workspaceDataFeature(key)
      return [key, roleCan(user, workspaceModuleForRecord[key]) && (!feature || planFeatureEnabled(entitlements, feature)) ? workspace.workspaceData?.[key] || [] : []]
    })),
  }
}
function mergeWorkspaceForRole(input, current, user, entitlements = null) {
  if (!current && !user.isOwner) return null
  const merged = user.isOwner ? { ...input } : { ...current }
  if (current && !user.isOwner) {
    for (const [key, module] of Object.entries(workspaceModuleForField)) {
      if (roleCan(user, module, 'write') && Array.isArray(input[key])) merged[key] = input[key]
    }
  }
  merged.workspaceData = { ...(current?.workspaceData || {}) }
  if (user.isOwner) merged.workspaceData = { ...(input.workspaceData || {}) }
  else {
    for (const [key, module] of Object.entries(workspaceModuleForRecord)) {
      if (roleCan(user, module, 'write') && Array.isArray(input.workspaceData?.[key])) merged.workspaceData[key] = input.workspaceData[key]
    }
  }
  for (const key of workspaceDataFields) {
    const feature = workspaceDataFeature(key)
    if (feature && !planFeatureEnabled(entitlements, feature)) merged.workspaceData[key] = current?.workspaceData?.[key] || []
  }
  return merged
}

function documentPlanFeatures(document) {
  const features = []
  if (document.type === 'Vendor Agreement' || document.relatedRecordType === 'Vendors') features.push('vendor_management')
  if (document.type === 'Invoice' || document.relatedRecordType === 'Invoices' || document.relatedRecordType === 'Collections') features.push('advanced_finance')
  return features
}

function documentAllowed(document, user, action = 'read', entitlements = null) {
  if (user?.vendorRecordId && !(document.relatedRecordType === 'Vendors' && String(document.relatedRecordId) === String(user.vendorRecordId))) return false
  const module = document.type === 'Invoice' && document.relatedRecordType === 'Vendors' ? 'Vendors' : documentModule[document.type]
  const features = documentPlanFeatures(document)
  return Boolean(module && roleCan(user, module, action) && features.every((feature) => planFeatureEnabled(entitlements, feature)))
}

const candidateRetentionFields = ['retentionStatus', 'retentionReviewAt', 'retentionReviewBy', 'retentionReason']

function dataUrlFileBytes(value) {
  if (typeof value !== 'string') return 0
  const match = /^data:[\w.+-]+\/[\w.+-]+;base64,([A-Za-z0-9+/]*={0,2})$/.exec(value)
  return match ? Buffer.from(match[1], 'base64').length : 0
}

function documentStorageBytes(document) {
  return Math.max(Number(document?.fileSize) || 0, dataUrlFileBytes(document?.fileData))
}

function documentsStorageBytes(documents) {
  return (Array.isArray(documents) ? documents : []).reduce((sum, document) => sum + documentStorageBytes(document), 0)
}

function activeRequirementCount(requirements) {
  const inactiveStatuses = new Set(['closed', 'cancelled', 'canceled', 'on hold', 'hold', 'filled', 'completed', 'inactive'])
  return (Array.isArray(requirements) ? requirements : []).filter((requirement) => !inactiveStatuses.has(String(requirement?.status || '').trim().toLowerCase())).length
}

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
  return {
    schemaVersion: 'recruitos-backup-v1',
    exportedAt: new Date().toISOString(),
    workspace: await readStore(workspaceFile) || { clients: [], requirements: [], candidates: [], interviews: [], workspaceData: Object.fromEntries(workspaceDataFields.map((key) => [key, []])) },
    documents: await Promise.all(savedDocuments.map(async (document) => document.privateFile
      ? { ...document, fileData: await readPrivateFile(document.privateFileKey || document.id, privateDocumentsDirectory, document.mimeType) }
      : document)),
    roles,
    settings: await readStore(settingsFile) || {},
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
    if (protectedDocument.fileSize == null && existing?.fileSize != null) protectedDocument.fileSize = existing.fileSize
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

async function userForRequest(request) {
  const tenantId = currentTenantId()
  const load = tenantId && cloudPersistenceEnabled && supabase
    ? async (digest) => {
        if (!digest) return null
        const { data, error } = await supabase.from('platform_tenant_sessions')
          .select('app_user_id,expires_at')
          .eq('tenant_id', tenantId)
          .eq('token_digest', digest)
          .gt('expires_at', new Date().toISOString())
          .maybeSingle()
        if (error) throw Object.assign(new Error('Tenant session service is unavailable.'), { status: 503 })
        return data ? { userId: data.app_user_id, expiresAt: new Date(data.expires_at).getTime() } : null
      }
    : undefined
  const actor = await resolveSessionUser({ token: cookieOf(request, 'recruitos_session'), sessions, digestToken: sessionDigest, users, persist: persistSessions, load })
  if (!actor || actor.roleId !== 'vendor') return actor
  if (!actor.vendorRecordId || !tenantId || !cloudPersistenceEnabled || !supabase) return null
  const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners')
    .select('id,status').eq('tenant_id', tenantId).eq('vendor_record_id', String(actor.vendorRecordId)).maybeSingle()
  if (partnerError) throw Object.assign(new Error('Vendor access could not be verified.'), { status: 503 })
  if (!partner || partner.status !== 'active') return null
  const { data: member, error: memberError } = await supabase.from('platform_tenant_vendor_members')
    .select('id,status').eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).eq('app_user_id', actor.id).maybeSingle()
  if (memberError) throw Object.assign(new Error('Vendor membership could not be verified.'), { status: 503 })
  if (!member || member.status !== 'active') return null
  const workspace = await readStore(workspaceFile) || {}
  const vendorRecord = (workspace.workspaceData?.Vendors || []).find((item) => String(item.id) === String(actor.vendorRecordId))
  if (!vendorRecord || vendorRecord.status !== 'Active') return null
  return actor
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
  for (const [id] of oldById) if (!newById.has(id)) events.push(auditEvent(actor, 'deleted', 'Document', id, ['type', 'relatedRecordType', 'relatedRecordId']))
  return events
}

async function persistAuditEvents(events) {
  if (!events.length) return
  return enqueueTenantQueue(auditQueues, async () => {
    const current = await readStore(auditFile) || []
    await writeStore(auditFile, [...current, ...events])
  })
}

function queueWrite(queueName, operation) {
  const queueMap = queueName === 'workspace' ? workspaceQueues : documentsQueues
  return enqueueTenantQueue(queueMap, operation)
}

function sessionCookie(token, maxAge) {
  return `recruitos_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`
}

async function withTenantAuthContext(request, tenantId, callback) {
  if (!cloudPersistenceEnabled || !supabase) throw Object.assign(new Error('Tenant authentication requires cloud persistence.'), { status: 503 })
  if (!tenantId) throw Object.assign(new Error('Tenant ID is required.'), { status: 400 })
  return runWithTenant(tenantId, () => runWithTenantAuthState(tenantId, async () => ({
    users: await readStore(dataFile) || [],
    roles: await readStore(rolesFile) || defaultRoles,
    sessions: new Map((await readStore(sessionsFile) || []).filter((entry) => Array.isArray(entry) && entry.length === 2)),
    loginAttempts: new Map(),
  }), callback))
}
function tenantIdFromRequest(request) { return String(request.headers['x-recruitos-tenant-id'] || '').trim() }

const coreRequestHandler = async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`)
  if (!url.pathname.startsWith('/api/')) return send(response, 404, { error: 'Not found.' })
  if (request.headers.origin && !allowedOrigins.has(request.headers.origin)) return send(response, 403, { error: 'Origin is not allowed.' })

  try {
    if (request.method === 'POST' && url.pathname === '/api/webhooks/cashfree') {
      const config = cashfreeConfiguration()
      if (!config || !cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Cashfree webhook verification and cloud persistence are not configured.' })
      const rawBody = await rawBodyOf(request, 256_000)
      const signature = request.headers['x-webhook-signature']
      const timestamp = request.headers['x-webhook-timestamp']
      if (!verifyCashfreeWebhook({ signature, timestamp, rawBody, secret: config.webhookSecret })) return send(response, 401, { error: 'Invalid Cashfree webhook signature.' })
      let payload
      try { payload = JSON.parse(rawBody) } catch { return send(response, 400, { error: 'Invalid webhook JSON.' }) }
      const event = parseCashfreePaymentWebhook(payload, rawBody)
      if (!event.orderId || !Number.isFinite(event.amount) || event.amount <= 0 || !event.eventKey) return send(response, 400, { error: 'Cashfree webhook is missing payment details.' })
      const { data, error } = await supabase.rpc('recruitos_process_cashfree_payment_event', {
        p_event_key: event.eventKey,
        p_event_type: event.type,
        p_order_id: event.orderId,
        p_payment_id: event.paymentId || null,
        p_payment_status: event.status,
        p_amount: event.amount,
        p_currency: event.currency,
        p_paid_at: event.paidAt,
        p_payload_hash: cashfreePayloadHash(rawBody),
      })
      if (error) return send(response, 503, { error: 'Cashfree payment event could not be processed.' })
      return send(response, 200, { ok: true, result: data })
    }
    if (request.method === 'GET' && url.pathname === '/api/tenant/resolve') {
      const slug = String(url.searchParams.get('slug') || '').trim().toLowerCase()
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return send(response, 400, { error: 'Enter a valid workspace slug.' })
      if (!cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Workspace lookup requires cloud tenant registry.' })
      const { data, error } = await supabase.from('platform_tenants').select('id,name,slug,status').eq('slug',slug).maybeSingle()
      if (error) return send(response, 503, { error: 'Workspace lookup is unavailable.' })
      if (!data || data.status !== 'active') return send(response, 404, { error: 'Workspace not found or not active.' })
      return send(response, 200, { tenant: { id: data.id, name: data.name, slug: data.slug } })
    }

    if (request.method === 'GET' && url.pathname === '/api/health') return send(response, 200, { status: 'ok' })
    if (request.method === 'GET' && url.pathname === '/api/auth/setup-status') { const tenantId = tenantIdFromRequest(request); const setupCodeRequired = process.env.NODE_ENV === 'production'; if (tenantId) return withTenantAuthContext(request, tenantId, async () => send(response, 200, { setupRequired: users.length === 0, setupCodeRequired, tenantId })); return send(response, 200, { setupRequired: users.length === 0, setupCodeRequired }) }
    if (request.method === 'GET' && url.pathname === '/api/audit') {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!actor.isOwner) return send(response, 403, { error: 'Only the workspace owner can read the audit log.' })
      const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 100))
      const events = await readStore(auditFile) || []
      return send(response, 200, { events: events.slice(-limit).reverse() })
    }

    if (request.method === 'POST' && url.pathname === '/api/auth/setup') {
      const authAttempt = platformAuthAttemptState(request, 'setup')
      if (authAttempt.blocked) return send(response, 429, { error: 'Too many setup attempts. Wait before trying again.' }, { 'Retry-After': String(authAttempt.retryAfter) })
      if (tenantIdFromRequest(request)) return send(response, 403, { error: 'Tenant owner provisioning must be performed by a Platform Admin through the tenant provisioning endpoint.' })
      if (users.length) return send(response, 409, { error: 'Workspace admin is already set up.' })
      const input = await bodyOf(request)
      if (process.env.NODE_ENV === 'production') {
        const expectedSetupToken = process.env.RECRUITOS_SETUP_TOKEN || ''
        const providedSetupToken = String(input.setupToken || '')
        if (!expectedSetupToken) return send(response, 503, { error: 'Owner setup is not configured. Contact the workspace administrator.' })
        const expectedBytes = Buffer.from(expectedSetupToken)
        const providedBytes = Buffer.from(providedSetupToken)
        if (expectedBytes.length !== providedBytes.length || !timingSafeEqual(expectedBytes, providedBytes)) {
          recordPlatformAuthFailure(request, 'setup')
          return send(response, 403, { error: 'The owner setup code is invalid.' })
        }
      }
      const name = String(input.name || '').trim().slice(0, 100)
      const email = String(input.email || '').trim().toLowerCase().slice(0, 254)
      const password = String(input.password || '')
      if (process.env.NODE_ENV === 'production' && !isPlatformAdminEmail(email)) {
        return send(response, 403, { error: 'Initial hosted setup is restricted to the configured RecruitOS platform administrator email.' })
      }
      if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 12 || password.length > 256) {
        return send(response, 400, { error: 'Enter a name, valid email, and password of at least 12 characters.' })
      }
      const salt = randomBytes(16).toString('hex')
      const passwordHash = (await scrypt(password, salt, 64)).toString('hex')
      const user = { id: randomUUID(), name, email, roleId: 'owner', isOwner: true, isPlatformAdmin: isPlatformAdminEmail(email), reportsToId: null, salt, passwordHash, active: true, createdAt: new Date().toISOString() }
      clearPlatformAuthAttempts(request, 'setup')
      users.push(user)
      await persistUsers()
      await persistAuditEvents([auditEvent(user, 'initialized', 'WorkspaceOwner', user.id, ['account', 'owner_role'])])
      const token = await createSession(user)
      return send(response, 201, { user: publicUser(user) }, { 'Set-Cookie': sessionCookie(token, sessionTtlMs / 1000) })
    }

    if (request.method === 'POST' && url.pathname === '/api/auth/login') {
      const tenantId = tenantIdFromRequest(request)
      if (!tenantId) {
        const authAttempt = platformAuthAttemptState(request)
        if (authAttempt.blocked) return send(response, 429, { error: 'Too many sign-in attempts. Wait before trying again.' }, { 'Retry-After': String(authAttempt.retryAfter) })
        const input = await bodyOf(request)
        const email = String(input.email || '').trim().toLowerCase()
        const password = String(input.password || '').slice(0, 256)
        const user = users.find((candidate) => candidate.email === email && candidate.active && (candidate.isPlatformAdmin || isPlatformAdminEmail(candidate.email)))
        const salt = user?.salt || 'recruitos-invalid-user-salt'
        const actual = await scrypt(password, salt, 64)
        const expected = Buffer.from(user?.passwordHash || '0'.repeat(128), 'hex')
        if (!user || !timingSafeEqual(actual, expected)) {
          recordPlatformAuthFailure(request)
          return send(response, 401, { error: 'Email or password is incorrect.' })
        }
        clearPlatformAuthAttempts(request)
        const token = await createSession(user)
        return send(response, 200, { user: publicUser(user), platformAdminSession: true }, { 'Set-Cookie': sessionCookie(token, sessionTtlMs / 1000) })
      }
      return withTenantAuthContext(request, tenantId, async () => {
        const key = request.socket.remoteAddress || 'local'
        const attempt = loginAttempts.get(key) || { count: 0, resetAt: Date.now() + 60_000 }
        if (attempt.resetAt < Date.now()) { attempt.count = 0; attempt.resetAt = Date.now() + 60_000 }
        if (attempt.count >= 8) return send(response, 429, { error: 'Too many attempts. Wait one minute and try again.' }, { 'Retry-After': String(Math.max(1, Math.ceil((attempt.resetAt - Date.now()) / 1000))) })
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
        const membership = await resolveTenantMembership({ supabase, actor: user, requestedTenantId: tenantId })
        if (!membership.ok) return send(response, membership.status, { error: membership.error })
        loginAttempts.delete(key)
        const token = await createSession(user)
        return send(response, 200, { user: publicUser(user), tenantId, membership: membership.membership }, { 'Set-Cookie': sessionCookie(token, sessionTtlMs / 1000) })
      })
    }

    if (request.method === 'GET' && url.pathname === '/api/auth/session') {
      const tenantId = tenantIdFromRequest(request)
      if (!tenantId) {
        const user = await userForRequest(request)
        if (!user || !(user.isPlatformAdmin || isPlatformAdminEmail(user.email))) return send(response, 401, { error: 'Platform Admin sign-in required.' })
        return send(response, 200, { user: publicUser(user), platformAdminSession: true })
      }
      return withTenantAuthContext(request, tenantId, async () => {
        const user = await userForRequest(request)
        if (!user) return send(response, 401, { error: 'Sign in required.' })
        const membership = await resolveTenantMembership({ supabase, actor: user, requestedTenantId: tenantId })
        if (!membership.ok) return send(response, membership.status, { error: membership.error })
        return send(response, 200, { user: publicUser(user), tenantId, membership: membership.membership })
      })
    }

    if (url.pathname === '/api/notifications' || url.pathname.startsWith('/api/notifications/')) {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      const tenantId = currentTenantId()
      if (!tenantId || !cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Notifications require cloud tenant context.' })
      if (request.method === 'GET' && url.pathname === '/api/notifications') {
        const { data, error } = await supabase.from('platform_tenant_notifications').select('id,category,title,message,data,read_at,created_at')
          .eq('tenant_id', tenantId).eq('recipient_app_user_id', actor.id).order('created_at', { ascending: false }).limit(100)
        if (error) return send(response, 503, { error: 'Notifications could not be loaded.' })
        const { count: unreadCount, error: unreadError } = await supabase.from('platform_tenant_notifications').select('id', { count: 'exact', head: true })
          .eq('tenant_id', tenantId).eq('recipient_app_user_id', actor.id).is('read_at', null)
        if (unreadError) return send(response, 503, { error: 'Unread notification count could not be loaded.' })
        return send(response, 200, { notifications: data || [], unreadCount: unreadCount || 0 })
      }
      if (request.method === 'PATCH' && url.pathname === '/api/notifications/read-all') {
        const { error } = await supabase.from('platform_tenant_notifications').update({ read_at: new Date().toISOString() })
          .eq('tenant_id', tenantId).eq('recipient_app_user_id', actor.id).is('read_at', null)
        if (error) return send(response, 503, { error: 'Notifications could not be marked as read.' })
        return send(response, 200, { ok: true })
      }
      const notificationMatch = url.pathname.match(/^\/api\/notifications\/([0-9a-f-]{36})\/read$/i)
      if (notificationMatch && request.method === 'PATCH') {
        const { data, error } = await supabase.from('platform_tenant_notifications').update({ read_at: new Date().toISOString() })
          .eq('tenant_id', tenantId).eq('recipient_app_user_id', actor.id).eq('id', notificationMatch[1]).is('read_at', null)
          .select('id').maybeSingle()
        if (error) return send(response, 503, { error: 'Notification could not be marked as read.' })
        if (!data) return send(response, 404, { error: 'Unread notification not found.' })
        return send(response, 200, { ok: true })
      }
      return send(response, 405, { error: 'Method not allowed.' })
    }

    if (url.pathname === '/api/subscription/change-requests' || url.pathname.startsWith('/api/subscription/change-requests/')) {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      const tenantId = currentTenantId()
      if (!tenantId || !cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Plan change requests require cloud tenant context.' })
      if (request.method === 'GET' && url.pathname === '/api/subscription/change-requests') {
        if (!publicUser(actor).permissions.canManageTeam) return send(response, 403, { error: 'Only workspace owners and team admins can view plan change requests.' })
        const { data, error } = await supabase.from('platform_subscription_change_requests').select('*')
          .eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(100)
        if (error) return send(response, 503, { error: 'Plan change requests could not be loaded.' })
        return send(response, 200, { requests: data || [] })
      }
      if (request.method === 'POST' && url.pathname === '/api/subscription/change-requests') {
        if (!actor.isOwner) return send(response, 403, { error: 'Only the workspace owner can request a plan change.' })
        const input = await bodyOf(request, 22_000_000)
        const requestedPlanCode = String(input.planCode || '').trim().toLowerCase()
        const billingInterval = String(input.billingInterval || 'monthly')
        const message = String(input.message || '').trim().slice(0, 500)
        if (!['monthly','annual'].includes(billingInterval)) return send(response, 400, { error: 'Billing interval must be monthly or annual.' })
        const { data, error } = await supabase.rpc('recruitos_create_subscription_change_request', {
          p_tenant_id: tenantId, p_requester_app_user_id: actor.id, p_requested_plan_code: requestedPlanCode, p_billing_interval: billingInterval, p_message: message,
        })
        if (error) return send(response, error.code === '23505' ? 409 : 400, { error: error.code === '23505' ? 'A pending plan-change request already exists.' : 'Plan change request could not be submitted.' })
        await persistPlatformAuditEvent(actor, 'subscription.change_requested', tenantId, { requested_plan_code: requestedPlanCode, billing_interval: billingInterval, request_id: data?.id })
        return send(response, 201, { request: data, message: 'Request submitted. Billing and plan activation require Platform Admin review.' })
      }
      const requestMatch = url.pathname.match(/^\/api\/subscription\/change-requests\/([0-9a-f-]{36})$/i)
      if (requestMatch && request.method === 'DELETE') {
        if (!actor.isOwner) return send(response, 403, { error: 'Only the workspace owner can cancel a plan change request.' })
        const { data, error } = await supabase.from('platform_subscription_change_requests')
          .update({ status: 'cancelled', updated_at: new Date().toISOString() })
          .eq('tenant_id', tenantId).eq('id', requestMatch[1]).eq('status', 'pending')
          .select('id').maybeSingle()
        if (error) return send(response, 503, { error: 'Plan change request could not be cancelled.' })
        if (!data) return send(response, 404, { error: 'Pending request not found.' })
        await persistPlatformAuditEvent(actor, 'subscription.change_cancelled', tenantId, { request_id: data.id })
        return send(response, 200, { ok: true })
      }
      return send(response, 405, { error: 'Method not allowed.' })
    }

    if (request.method === 'POST' && url.pathname === '/api/subscription/checkout') {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!actor.isOwner) return send(response, 403, { error: 'Only the workspace owner can start subscription checkout.' })
      const tenantId = currentTenantId()
      if (!tenantId || !cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Subscription checkout requires cloud tenant context.' })
      const input = await bodyOf(request, 16_000)
      const planCode = String(input.planCode || '').trim().toLowerCase()
      const billingInterval = String(input.billingInterval || 'monthly')
      const phone = String(input.phone || '').replace(/\D/g, '').slice(-10)
      if (!['monthly','annual'].includes(billingInterval) || !/^\d{10}$/.test(phone)) return send(response, 400, { error: 'Choose a billing interval and provide a valid 10-digit customer phone number.' })
      const config = cashfreeConfiguration()
      if (!config) return send(response, 503, { error: 'Cashfree credentials are not configured. Checkout is unavailable.' })
      const appUrl = String(process.env.RECRUITOS_APP_URL || '').trim().replace(/\/$/, '')
      if (!appUrl || !/^https?:\/\//i.test(appUrl) || (process.env.NODE_ENV === 'production' && !appUrl.startsWith('https://'))) return send(response, 503, { error: 'RECRUITOS_APP_URL must be configured as the public HTTPS application URL.' })
      const { data: tenant, error: tenantError } = await supabase.from('platform_tenants').select('id,name,billing_email,status,plan_code').eq('id', tenantId).maybeSingle()
      if (tenantError || !tenant) return send(response, 503, { error: 'Tenant billing details could not be loaded.' })
      if (tenant.status !== 'active') return send(response, 403, { error: 'Only active workspaces can start checkout.' })
      const { data: plan, error: planError } = await supabase.from('platform_plans').select('code,name,monthly_price_inr,annual_price_inr,active,seat_limit,storage_limit_bytes,active_job_limit,candidate_limit').eq('code', planCode).eq('active', true).maybeSingle()
      if (planError || !plan) return send(response, 400, { error: 'The selected plan is unavailable.' })
      const amount = billingInterval === 'annual' ? plan.annual_price_inr : plan.monthly_price_inr
      if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) return send(response, 400, { error: 'The selected plan does not have a configured price for this billing interval.' })
      const [seatResult, invitationResult, targetWorkspace, targetDocuments] = await Promise.all([
        supabase.from('platform_tenant_memberships').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'active'),
        supabase.from('platform_tenant_invitations').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'pending').gt('expires_at', new Date().toISOString()),
        readStore(workspaceFile),
        readStore(documentsFile),
      ])
      if (seatResult.error || invitationResult.error) return send(response, 503, { error: 'Plan usage could not be checked before checkout.' })
      const currentSeats = Number(seatResult.count || 0) + Number(invitationResult.count || 0)
      const activeJobs = activeRequirementCount(targetWorkspace?.requirements)
      const candidateCount = Array.isArray(targetWorkspace?.candidates) ? targetWorkspace.candidates.length : 0
      const storageBytes = documentsStorageBytes(targetDocuments || [])
      if (plan.seat_limit != null && currentSeats > Number(plan.seat_limit)) return send(response, 409, { error: 'The selected plan seat limit is below current active seats and pending invitations.' })
      if (plan.active_job_limit != null && activeJobs > Number(plan.active_job_limit)) return send(response, 409, { error: 'The selected plan active-job limit is below current usage.' })
      if (plan.candidate_limit != null && candidateCount > Number(plan.candidate_limit)) return send(response, 409, { error: 'The selected plan candidate limit is below current usage.' })
      if (plan.storage_limit_bytes != null && storageBytes > Number(plan.storage_limit_bytes)) return send(response, 409, { error: 'The selected plan storage limit is below current usage.' })
      if (planCode === tenant.plan_code) {
        const { data: currentSubscription } = await supabase.from('platform_subscriptions').select('status,ends_at').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(1).maybeSingle()
        if (currentSubscription?.status === 'active' && currentSubscription.ends_at && new Date(currentSubscription.ends_at).getTime() > Date.now()) return send(response, 409, { error: 'This plan is already active. Renewal checkout will be available closer to expiry.' })
      }
      const orderId = 'recruos_' + tenantId.replace(/-/g, '').slice(0, 12) + '_' + randomUUID().replace(/-/g, '').slice(0, 16)
      const { data: payment, error: paymentError } = await supabase.from('platform_subscription_payments').insert({
        tenant_id: tenantId, plan_code: planCode, billing_interval: billingInterval, amount_inr: Number(amount), currency: 'INR', order_id: orderId, provider: 'cashfree', status: 'pending', metadata: { phone },
      }).select('id,tenant_id,plan_code,billing_interval,amount_inr,currency,order_id,status,created_at').single()
      if (paymentError || !payment) return send(response, 503, { error: 'Payment record could not be created. Apply the subscription payments migration first.' })
      try {
        const order = await createCashfreeOrder({
          orderId, amount: Number(amount), tenantId, customerName: actor.name, customerEmail: tenant.billing_email || actor.email, customerPhone: phone,
          returnUrl: appUrl + '/billing/return?order_id={order_id}',
          notifyUrl: process.env.RECRUITOS_CASHFREE_WEBHOOK_URL || undefined,
        })
        const { data: updatedPayment, error: updateError } = await supabase.from('platform_subscription_payments').update({
          provider_order_id: String(order.providerOrderId), payment_session_id: order.paymentSessionId, provider_payment_status: order.orderStatus, updated_at: new Date().toISOString(),
        }).eq('id', payment.id).select('id,order_id,amount_inr,currency,plan_code,billing_interval,status').single()
        if (updateError || !updatedPayment) return send(response, 503, { error: 'Cashfree order was created but payment session could not be saved.' })
        await persistAuditEvents([auditEvent(actor, 'created', 'Subscription payment', payment.id, ['plan_code','billing_interval','amount_inr','order_id'])])
        return send(response, 201, { payment: updatedPayment, paymentSessionId: order.paymentSessionId, provider: 'cashfree', environment: config.mode, checkoutReady: true })
      } catch (error) {
        await supabase.from('platform_subscription_payments').update({ status: 'failed', failure_reason: error.code || 'provider_error', updated_at: new Date().toISOString() }).eq('id', payment.id)
        return send(response, error.code === 'PAYMENT_NOT_CONFIGURED' ? 503 : 502, { error: error.code === 'PAYMENT_NOT_CONFIGURED' ? 'Cashfree credentials are not configured.' : 'Payment checkout could not be initialized.' })
      }
    }

    if (request.method === 'POST' && url.pathname === '/api/subscription/payments/reconcile') {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!actor.isOwner) return send(response, 403, { error: 'Only the workspace owner can reconcile a subscription payment.' })
      const tenantId = currentTenantId()
      if (!tenantId || !cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Payment reconciliation requires cloud tenant context.' })
      const input = await bodyOf(request, 8_000)
      const orderId = String(input.orderId || '').trim()
      if (!orderId || orderId.length > 100) return send(response, 400, { error: 'Provide a valid payment order ID.' })
      const { data: payment, error: paymentError } = await supabase.from('platform_subscription_payments')
        .select('id,tenant_id,plan_code,billing_interval,amount_inr,currency,order_id,status,provider_payment_status,activated_subscription_id')
        .eq('tenant_id', tenantId).eq('order_id', orderId).maybeSingle()
      if (paymentError) return send(response, 503, { error: 'Payment record could not be loaded.' })
      if (!payment) return send(response, 404, { error: 'Payment order not found in this workspace.' })
      if (payment.status === 'success' && payment.activated_subscription_id) return send(response, 200, { status: 'success', payment, reconciled: false })
      try {
        const providerPayments = await fetchCashfreeOrderPayments({ orderId })
        const successful = providerPayments.find(item => ['SUCCESS','PAID'].includes(String(item.payment_status || '').toUpperCase()))
        if (!successful) {
          const latest = providerPayments[0]
          const { data: updated } = await supabase.from('platform_subscription_payments').update({
            provider_payment_status: latest?.payment_status || payment.provider_payment_status,
            status: ['FAILED','CANCELLED'].includes(String(latest?.payment_status || '').toUpperCase()) ? 'failed' : payment.status,
            updated_at: new Date().toISOString(),
          }).eq('id', payment.id).select('id,order_id,plan_code,billing_interval,amount_inr,status,provider_payment_status').single()
          return send(response, 200, { status: updated?.status || payment.status, payment: updated || payment, reconciled: false, providerStatus: latest?.payment_status || 'PENDING' })
        }
        const paidAt = successful.payment_time && Number.isFinite(Date.parse(successful.payment_time)) ? new Date(successful.payment_time).toISOString() : null
        const eventKey = 'cashfree:return:' + String(successful.cf_payment_id) + ':' + randomUUID()
        const { data: result, error: rpcError } = await supabase.rpc('recruitos_process_cashfree_payment_event', {
          p_event_key: eventKey, p_event_type: 'CUSTOMER_RETURN_RECONCILIATION', p_order_id: orderId,
          p_payment_id: String(successful.cf_payment_id), p_payment_status: String(successful.payment_status || '').toUpperCase(),
          p_amount: Number(successful.payment_amount), p_currency: String(successful.payment_currency || 'INR').toUpperCase(),
          p_paid_at: paidAt, p_payload_hash: cashfreePayloadHash(JSON.stringify(successful)),
        })
        if (rpcError) return send(response, 503, { error: 'Payment activation could not be confirmed.' })
        const { data: updated } = await supabase.from('platform_subscription_payments').select('id,order_id,plan_code,billing_interval,amount_inr,status,provider_payment_status,activated_subscription_id,paid_at').eq('id',payment.id).single()
        await persistAuditEvents([auditEvent(actor, 'payment.return_reconciled', 'Subscription payment', payment.id, ['order_id','provider_payment_id','result'])])
        const activationStatus = result?.outcome === 'activation_blocked' ? 'activation_blocked' : updated?.status || 'success'
        return send(response, 200, { status: activationStatus, payment: updated || payment, reconciled: true, result })
      } catch (error) {
        return send(response, error.code === 'PAYMENT_NOT_CONFIGURED' ? 503 : 502, { error: error.code === 'PAYMENT_NOT_CONFIGURED' ? 'Cashfree credentials are not configured.' : 'Payment status could not be confirmed with Cashfree.' })
      }
    }

    if (request.method === 'GET' && url.pathname === '/api/subscription/payments') {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!publicUser(actor).permissions.canManageTeam) return send(response, 403, { error: 'Only workspace owners and team admins can view subscription payments.' })
      const tenantId = currentTenantId()
      if (!tenantId || !cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Payment history requires cloud tenant context.' })
      const { data, error } = await supabase.from('platform_subscription_payments')
        .select('id,plan_code,billing_interval,amount_inr,currency,order_id,status,provider_payment_status,created_at,paid_at,failure_reason')
        .eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(100)
      if (error) return send(response, 503, { error: 'Payment history could not be loaded. Apply the subscription payments migration first.' })
      return send(response, 200, { payments: data || [] })
    }

    if (request.method === 'GET' && url.pathname === '/api/subscription/plans') {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!currentTenantId() || !cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Plan catalog requires cloud tenant context.' })
      const { data, error } = await supabase.from('platform_plans')
        .select('code,name,description,active,seat_limit,storage_limit_bytes,active_job_limit,candidate_limit,monthly_ai_credits,monthly_price_inr,annual_price_inr,features')
        .eq('active', true).order('monthly_price_inr', { ascending: true })
      if (error) return send(response, 503, { error: 'Plan catalog could not be loaded.' })
      return send(response, 200, { plans: data || [] })
    }

    if (request.method === 'GET' && url.pathname === '/api/subscription') {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      const tenantId = currentTenantId()
      if (!tenantId || !cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Subscription details require cloud tenant context.' })
      const { data: tenant, error: tenantError } = await supabase.from('platform_tenants')
        .select('id,name,slug,status,plan_code,billing_email,created_at').eq('id', tenantId).maybeSingle()
      if (tenantError || !tenant) return send(response, 503, { error: 'Tenant subscription details could not be loaded.' })
      const { data: plan, error: planError } = await supabase.from('platform_plans')
        .select('code,name,active,seat_limit,storage_limit_bytes,active_job_limit,candidate_limit,monthly_ai_credits,monthly_price_inr,annual_price_inr,features').eq('code', tenant.plan_code).maybeSingle()
      if (planError || !plan) return send(response, 503, { error: 'Tenant plan details could not be loaded.' })
      const { data: subscriptionRows, error: subscriptionError } = await supabase.from('platform_subscriptions')
        .select('id,plan_code,status,billing_interval,starts_at,ends_at,provider,created_at')
        .eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(1)
      if (subscriptionError) return send(response, 503, { error: 'Subscription record could not be loaded.' })
      const subscription = subscriptionRows?.[0] || null
      const monthStart = new Date()
      monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0)
      const { data: creditUsage, error: creditError } = await supabase.rpc('recruitos_get_ai_monthly_usage', { p_tenant_id: tenantId })
      if (creditError) return send(response, 503, { error: 'AI credit usage could not be loaded.' })
      const creditsSpent = Number(creditUsage?.spent || 0)
      const creditsTopups = Number(creditUsage?.topups || 0)
      const creditsRemaining = Number(creditUsage?.remaining || 0)
      const subscriptionExpired = Boolean(subscription?.ends_at && new Date(subscription.ends_at).getTime() <= Date.now())
      const { count: activeSeats, error: seatsError } = await supabase.from('platform_tenant_memberships')
        .select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'active')
      if (seatsError) return send(response, 503, { error: 'Seat usage could not be loaded.' })
      const { count: pendingInvitations, error: invitationsError } = await supabase.from('platform_tenant_invitations')
        .select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'pending').gt('expires_at', new Date().toISOString())
      if (invitationsError) return send(response, 503, { error: 'Pending invitations could not be loaded.' })
      const storedDocuments = await readStore(documentsFile) || []
      const storageUsedBytes = documentsStorageBytes(storedDocuments)
      const currentWorkspace = await readStore(workspaceFile) || {}
      const activeJobsUsed = activeRequirementCount(currentWorkspace.requirements)
      const candidatesUsed = Array.isArray(currentWorkspace.candidates) ? currentWorkspace.candidates.length : 0
      return send(response, 200, {
        tenant, plan, subscription,
        usage: {
          seats: { used: activeSeats || 0, pendingInvitations: pendingInvitations || 0, limit: plan.seat_limit, available: plan.seat_limit == null ? null : Math.max(0, plan.seat_limit - (activeSeats || 0) - (pendingInvitations || 0)) },
          ai: { monthlyLimit: plan.monthly_ai_credits, topups: creditsTopups, spent: creditsSpent, remaining: creditsRemaining, periodStart: monthStart.toISOString() },
          storage: { usedBytes: storageUsedBytes, limitBytes: plan.storage_limit_bytes, availableBytes: plan.storage_limit_bytes == null ? null : Math.max(0, plan.storage_limit_bytes - storageUsedBytes) },
          activeJobs: { used: activeJobsUsed, limit: plan.active_job_limit, available: plan.active_job_limit == null ? null : Math.max(0, plan.active_job_limit - activeJobsUsed) },
          candidates: { used: candidatesUsed, limit: plan.candidate_limit, available: plan.candidate_limit == null ? null : Math.max(0, plan.candidate_limit - candidatesUsed) },
        },
        entitlements: { features: plan.features || {}, aiSuiteEnabled: Boolean(plan.features?.ai_suite) && (!subscription || (['trial','active','past_due'].includes(subscription.status) && !subscriptionExpired)) },
      })
    }

    // Platform tenant registry: server-only access, allowlisted Platform Admin.
    if (url.pathname.startsWith('/api/platform/tenants') || url.pathname === '/api/platform/plans' || url.pathname.startsWith('/api/platform/plans/') || url.pathname === '/api/platform/audit' || url.pathname === '/api/platform/usage' || url.pathname.startsWith('/api/platform/payments') || url.pathname === '/api/platform/payment-events' || url.pathname === '/api/platform/subscription-change-requests' || url.pathname.startsWith('/api/platform/subscription-change-requests/')) {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!actor.isPlatformAdmin && !isPlatformAdminEmail(actor.email)) return send(response, 403, { error: 'Platform Admin access required.' })
      if (!cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Platform registry requires configured cloud persistence.' })

      const paymentReconcileMatch = url.pathname.match(/^\/api\/platform\/payments\/([0-9a-f-]{36})\/reconcile$/i)
      if (paymentReconcileMatch && request.method === 'POST') {
        const { data: payment, error: paymentError } = await supabase.from('platform_subscription_payments')
          .select('id,tenant_id,plan_code,billing_interval,amount_inr,currency,order_id,status,provider_payment_status,activated_subscription_id')
          .eq('id', paymentReconcileMatch[1]).maybeSingle()
        if (paymentError) return send(response, 503, { error: 'Payment record could not be loaded.' })
        if (!payment) return send(response, 404, { error: 'Subscription payment not found.' })
        if (payment.status === 'success' && payment.activated_subscription_id) return send(response, 200, { payment, reconciled: false, reason: 'already_successful' })
        try {
          const providerPayments = await fetchCashfreeOrderPayments({ orderId: payment.order_id })
          const summaries = providerPayments.map((item) => ({ paymentId: item.cf_payment_id == null ? null : String(item.cf_payment_id), status: String(item.payment_status || '').toUpperCase(), amount: Number(item.payment_amount), currency: String(item.payment_currency || 'INR').toUpperCase(), paymentTime: item.payment_time || null }))
          const successful = providerPayments.find((item) => ['SUCCESS','PAID'].includes(String(item.payment_status || '').toUpperCase()))
          if (!successful) return send(response, 200, { payment, reconciled: false, providerPayments: summaries })
          const event = summaries.find((item) => item.paymentId === String(successful.cf_payment_id))
          const paidAt = successful.payment_time && Number.isFinite(Date.parse(successful.payment_time)) ? new Date(successful.payment_time).toISOString() : null
          const eventKey = 'cashfree:reconcile:' + String(successful.cf_payment_id) + ':' + randomUUID()
          const { data: result, error: rpcError } = await supabase.rpc('recruitos_process_cashfree_payment_event', {
            p_event_key: eventKey, p_event_type: 'ADMIN_RECONCILIATION', p_order_id: payment.order_id,
            p_payment_id: String(successful.cf_payment_id), p_payment_status: String(successful.payment_status || '').toUpperCase(),
            p_amount: Number(successful.payment_amount), p_currency: String(successful.payment_currency || 'INR').toUpperCase(),
            p_paid_at: paidAt, p_payload_hash: cashfreePayloadHash(JSON.stringify(successful)),
          })
          if (rpcError) return send(response, 503, { error: 'Payment reconciliation could not be recorded.' })
          await persistPlatformAuditEvent(actor, 'payment.reconciled', payment.tenant_id, { payment_id: payment.id, order_id: payment.order_id, provider_payment_id: String(successful.cf_payment_id), result })
          return send(response, 200, { payment, reconciled: true, providerPayment: event || summaries[0] || null, result })
        } catch (error) {
          return send(response, error.code === 'PAYMENT_NOT_CONFIGURED' ? 503 : 502, { error: error.code === 'PAYMENT_NOT_CONFIGURED' ? 'Cashfree credentials are not configured.' : 'Cashfree reconciliation failed.' })
        }
      }

      if (request.method === 'GET' && url.pathname === '/api/platform/payments') {
        const status = String(url.searchParams.get('status') || 'all')
        const tenantIdFilter = String(url.searchParams.get('tenantId') || '').trim()
        if (!['all','pending','success','failed','expired'].includes(status)) return send(response, 400, { error: 'Invalid payment status filter.' })
        if (tenantIdFilter && !/^[0-9a-f-]{36}$/i.test(tenantIdFilter)) return send(response, 400, { error: 'Tenant ID must be a valid UUID.' })
        let query = supabase.from('platform_subscription_payments')
          .select('id,tenant_id,plan_code,billing_interval,amount_inr,currency,order_id,provider_order_id,status,provider_payment_status,provider_payment_id,created_at,paid_at,failure_reason,activated_subscription_id')
          .order('created_at', { ascending: false }).limit(500)
        if (status !== 'all') query = query.eq('status', status)
        if (tenantIdFilter) query = query.eq('tenant_id', tenantIdFilter)
        const { data, error } = await query
        if (error) return send(response, 503, { error: 'Subscription payments could not be loaded. Apply the payment migration first.' })
        const tenantIds = [...new Set((data || []).map((payment) => payment.tenant_id).filter(Boolean))]
        const { data: tenants, error: tenantsError } = tenantIds.length ? await supabase.from('platform_tenants').select('id,name,slug').in('id', tenantIds) : { data: [], error: null }
        if (tenantsError) return send(response, 503, { error: 'Payment tenant details could not be loaded.' })
        const tenantMap = new Map((tenants || []).map((tenant) => [tenant.id, tenant]))
        return send(response, 200, { payments: (data || []).map((payment) => ({ ...payment, tenant: tenantMap.get(payment.tenant_id) || null })) })
      }

      if (request.method === 'GET' && url.pathname === '/api/platform/payment-events') {
        const outcome = String(url.searchParams.get('outcome') || 'all')
        const tenantIdFilter = String(url.searchParams.get('tenantId') || '').trim()
        if (!['all','received','processed','duplicate_payment','unmatched','rejected','failed'].includes(outcome)) return send(response, 400, { error: 'Invalid payment-event outcome filter.' })
        if (tenantIdFilter && !/^[0-9a-f-]{36}$/i.test(tenantIdFilter)) return send(response, 400, { error: 'Tenant ID must be a valid UUID.' })
        let query = supabase.from('platform_cashfree_webhook_events')
          .select('event_key,event_type,order_id,payload_hash,outcome,received_at,processed_at,details')
          .order('received_at', { ascending: false }).limit(500)
        if (outcome !== 'all') query = query.eq('outcome', outcome)
        if (tenantIdFilter) {
          const { data: payments, error: paymentError } = await supabase.from('platform_subscription_payments').select('order_id').eq('tenant_id', tenantIdFilter)
          if (paymentError) return send(response, 503, { error: 'Tenant payment orders could not be loaded.' })
          const orderIds = (payments || []).map((payment) => payment.order_id)
          if (!orderIds.length) return send(response, 200, { events: [] })
          query = query.in('order_id', orderIds)
        }
        const { data, error } = await query
        if (error) return send(response, 503, { error: 'Payment webhook events could not be loaded. Apply the payment migration first.' })
        return send(response, 200, { events: data || [] })
      }

      if (request.method === 'GET' && url.pathname === '/api/platform/plans') {
        const includeInactive = url.searchParams.get('includeInactive') === 'true'
        let query = supabase.from('platform_plans').select('*').order('code')
        if (!includeInactive) query = query.eq('active', true)
        const { data, error } = await query
        if (error) return send(response, 503, { error: 'Could not load platform plans.' })
        return send(response, 200, { plans: data || [] })
      }

      if (request.method === 'POST' && url.pathname === '/api/platform/plans') {
        const input = await bodyOf(request, 16_000)
        const code = String(input.code || '').trim().toLowerCase()
        const name = String(input.name || '').trim().slice(0, 100)
        const active = input.active === undefined ? true : input.active
        const seatLimit = input.seatLimit == null ? null : Number(input.seatLimit)
        const storageLimitBytes = input.storageLimitBytes == null ? null : Number(input.storageLimitBytes)
        const activeJobLimit = input.activeJobLimit == null ? null : Number(input.activeJobLimit)
        const candidateLimit = input.candidateLimit == null ? null : Number(input.candidateLimit)
        const monthlyAiCredits = Number(input.monthlyAiCredits ?? 0)
        const monthlyPriceInr = input.monthlyPriceInr == null ? null : Number(input.monthlyPriceInr)
        const annualPriceInr = input.annualPriceInr == null ? null : Number(input.annualPriceInr)
        const features = input.features && typeof input.features === 'object' && !Array.isArray(input.features) ? input.features : null
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code) || !name || (seatLimit !== null && (!Number.isInteger(seatLimit) || seatLimit < 1)) || (storageLimitBytes !== null && (!Number.isSafeInteger(storageLimitBytes) || storageLimitBytes < 1)) || (activeJobLimit !== null && (!Number.isInteger(activeJobLimit) || activeJobLimit < 1)) || (candidateLimit !== null && (!Number.isInteger(candidateLimit) || candidateLimit < 1)) || !Number.isInteger(monthlyAiCredits) || monthlyAiCredits < 0 || monthlyAiCredits > 1_000_000 || (monthlyPriceInr !== null && (!Number.isInteger(monthlyPriceInr) || monthlyPriceInr < 0)) || (annualPriceInr !== null && (!Number.isInteger(annualPriceInr) || annualPriceInr < 0)) || (monthlyPriceInr === null && annualPriceInr !== null) || (monthlyPriceInr !== null && annualPriceInr !== null && annualPriceInr > monthlyPriceInr * 12) || typeof active !== 'boolean' || !features || Object.values(features).some((value) => typeof value !== 'boolean')) return send(response, 400, { error: 'Provide a valid plan code, name, active flag, prices, limits, credits, and boolean feature flags.' })
        const { data, error } = await supabase.from('platform_plans').insert({ code, name, active, seat_limit: seatLimit, storage_limit_bytes: storageLimitBytes, active_job_limit: activeJobLimit, candidate_limit: candidateLimit, monthly_ai_credits: monthlyAiCredits, monthly_price_inr: monthlyPriceInr, annual_price_inr: annualPriceInr, features }).select('*').single()
        if (error) return send(response, error.code === '23505' ? 409 : 400, { error: error.code === '23505' ? 'Plan code already exists.' : 'Plan could not be created.' })
        await persistPlatformAuditEvent(actor, 'plan.created', null, { code, name, seat_limit: seatLimit, storage_limit_bytes: storageLimitBytes, monthly_ai_credits: monthlyAiCredits, features }, 'PlatformPlan', code)
        return send(response, 201, { plan: data })
      }

      const planMatch = url.pathname.match(/^\/api\/platform\/plans\/([a-z0-9-]+)$/)
      if (planMatch && request.method === 'PATCH') {
        const input = await bodyOf(request, 16_000)
        const { data: current, error: currentError } = await supabase.from('platform_plans').select('*').eq('code', planMatch[1]).maybeSingle()
        if (currentError) return send(response, 503, { error: 'Plan could not be loaded.' })
        if (!current) return send(response, 404, { error: 'Plan not found.' })
        const name = input.name === undefined ? current.name : String(input.name || '').trim().slice(0, 100)
        if (input.active !== undefined && typeof input.active !== 'boolean') return send(response, 400, { error: 'Plan active flag must be boolean.' })
        const active = input.active === undefined ? current.active : input.active
        const seatLimit = input.seatLimit === undefined ? current.seat_limit : input.seatLimit == null ? null : Number(input.seatLimit)
        const storageLimitBytes = input.storageLimitBytes === undefined ? current.storage_limit_bytes : input.storageLimitBytes == null ? null : Number(input.storageLimitBytes)
        const activeJobLimit = input.activeJobLimit === undefined ? current.active_job_limit : input.activeJobLimit == null ? null : Number(input.activeJobLimit)
        const candidateLimit = input.candidateLimit === undefined ? current.candidate_limit : input.candidateLimit == null ? null : Number(input.candidateLimit)
        const monthlyAiCredits = input.monthlyAiCredits === undefined ? current.monthly_ai_credits : Number(input.monthlyAiCredits)
        const monthlyPriceInr = input.monthlyPriceInr === undefined ? current.monthly_price_inr : input.monthlyPriceInr == null ? null : Number(input.monthlyPriceInr)
        const annualPriceInr = input.annualPriceInr === undefined ? current.annual_price_inr : input.annualPriceInr == null ? null : Number(input.annualPriceInr)
        const features = input.features === undefined ? current.features : input.features
        if (!name || (seatLimit !== null && (!Number.isInteger(seatLimit) || seatLimit < 1)) || (storageLimitBytes !== null && (!Number.isSafeInteger(storageLimitBytes) || storageLimitBytes < 1)) || (activeJobLimit !== null && (!Number.isInteger(activeJobLimit) || activeJobLimit < 1)) || (candidateLimit !== null && (!Number.isInteger(candidateLimit) || candidateLimit < 1)) || !Number.isInteger(monthlyAiCredits) || monthlyAiCredits < 0 || monthlyAiCredits > 1_000_000 || (monthlyPriceInr !== null && (!Number.isInteger(monthlyPriceInr) || monthlyPriceInr < 0)) || (annualPriceInr !== null && (!Number.isInteger(annualPriceInr) || annualPriceInr < 0)) || (monthlyPriceInr === null && annualPriceInr !== null) || (monthlyPriceInr !== null && annualPriceInr !== null && annualPriceInr > monthlyPriceInr * 12) || !features || typeof features !== 'object' || Array.isArray(features) || Object.values(features).some((value) => typeof value !== 'boolean')) return send(response, 400, { error: 'Plan values are invalid.' })
        const { data, error } = await supabase.rpc('recruitos_update_platform_plan', { p_code: planMatch[1], p_name: name, p_active: active, p_seat_limit: seatLimit, p_storage_limit_bytes: storageLimitBytes, p_active_job_limit: activeJobLimit, p_candidate_limit: candidateLimit, p_monthly_ai_credits: monthlyAiCredits, p_monthly_price_inr: monthlyPriceInr, p_annual_price_inr: annualPriceInr, p_features: features })
        if (error) return send(response, error.code === 'P0002' ? 404 : error.code === 'P0001' ? 409 : 400, { error: error.code === 'P0002' ? 'Plan not found.' : error.code === 'P0001' ? 'Plan change conflicts with active tenant usage.' : 'Plan could not be updated.' })
        await persistPlatformAuditEvent(actor, 'plan.updated', null, { code: planMatch[1], changes: input }, 'PlatformPlan', planMatch[1])
        return send(response, 200, { plan: data })
      }

      if (request.method === 'GET' && url.pathname === '/api/platform/subscription-change-requests') {
        const status = String(url.searchParams.get('status') || 'pending')
        if (!['pending','approved','rejected','cancelled','all'].includes(status)) return send(response, 400, { error: 'Invalid request status.' })
        let query = supabase.from('platform_subscription_change_requests').select('*').order('created_at', { ascending: false }).limit(200)
        if (status !== 'all') query = query.eq('status', status)
        const { data, error } = await query
        if (error) return send(response, 503, { error: 'Subscription change requests could not be loaded.' })
        return send(response, 200, { requests: data || [] })
      }

      const changeRequestMatch = url.pathname.match(/^\/api\/platform\/subscription-change-requests\/([0-9a-f-]{36})$/i)
      if (changeRequestMatch && request.method === 'PATCH') {
        const input = await bodyOf(request, 16_000)
        const status = String(input.status || '')
        if (!['approved','rejected'].includes(status)) return send(response, 400, { error: 'Review status must be approved or rejected.' })
        const adminNotes = String(input.adminNotes || '').trim().slice(0, 1000)
        const { data, error } = await supabase.from('platform_subscription_change_requests')
          .update({ status, admin_notes: adminNotes, reviewed_by_platform_admin_email: actor.email, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq('id', changeRequestMatch[1]).eq('status', 'pending').select('*').maybeSingle()
        if (error) return send(response, 503, { error: 'Subscription change request could not be reviewed.' })
        if (!data) return send(response, 404, { error: 'Pending subscription change request not found.' })
        await persistPlatformAuditEvent(actor, 'subscription.change_reviewed', data.tenant_id, { request_id: data.id, status, requested_plan_code: data.requested_plan_code, billing_interval: data.billing_interval, admin_notes: adminNotes })
        return send(response, 200, { request: data, message: status === 'approved' ? 'Request approved. Plan activation and billing must be completed separately.' : 'Request rejected.' })
      }

      if (request.method === 'GET' && url.pathname === '/api/platform/audit') {
        const tenantId = String(url.searchParams.get('tenantId') || '').trim()
        const action = String(url.searchParams.get('action') || '').trim().slice(0, 100)
        let query = supabase.from('platform_admin_audit_events').select('*').order('created_at', { ascending: false }).limit(200)
        if (tenantId) query = query.eq('target_tenant_id', tenantId)
        if (action) query = query.eq('action', action)
        const { data, error } = await query
        if (error) return send(response, 503, { error: 'Platform audit history could not be loaded.' })
        return send(response, 200, { events: data || [] })
      }

      if (request.method === 'GET' && url.pathname === '/api/platform/usage') {
        const { data, error } = await supabase.rpc('recruitos_platform_usage_summary')
        if (error) return send(response, 503, { error: 'Platform usage summary could not be loaded.' })
        return send(response, 200, { summary: data || {} })
      }

      if (request.method === 'GET' && url.pathname === '/api/platform/tenants') {
        const { data, error } = await supabase.from('platform_tenants').select('*').order('created_at', { ascending: false }).limit(500)
        if (error) return send(response, 503, { error: 'Could not load tenant registry.' })
        return send(response, 200, { tenants: data || [] })
      }

      if (request.method === 'POST' && url.pathname === '/api/platform/tenants') {
        const input = await bodyOf(request, 32_000)
        const name = String(input.name || '').trim().slice(0, 200)
        const slug = String(input.slug || '').trim().toLowerCase().slice(0, 80)
        const planCode = String(input.planCode || 'free').trim().toLowerCase()
        const billingEmail = String(input.billingEmail || '').trim().toLowerCase().slice(0, 254) || null
        if (!name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return send(response, 400, { error: 'Provide a tenant name and valid slug (lowercase letters, numbers, hyphens).' })
        if (billingEmail && !/^\S+@\S+\.\S+$/.test(billingEmail)) return send(response, 400, { error: 'Billing email is invalid.' })
        const { data: plan, error: planError } = await supabase.from('platform_plans').select('code').eq('code', planCode).eq('active', true).maybeSingle()
        if (planError || !plan) return send(response, 400, { error: 'Selected plan is not available.' })
        const { data: created, error } = await supabase.rpc('recruitos_create_tenant_with_subscription', {
          p_name: name, p_slug: slug, p_plan_code: planCode, p_billing_email: billingEmail, p_actor_email: actor.email,
        })
        if (error || !created?.length) return send(response, error?.code === '23505' ? 409 : 503, { error: error?.code === '23505' ? 'Tenant slug already exists.' : 'Tenant and trial subscription could not be created.' })
        const tenantId = created[0].tenant_id
        const { data, error: loadError } = await supabase.from('platform_tenants').select('*').eq('id', tenantId).single()
        if (loadError || !data) return send(response, 503, { error: 'Tenant was created but its registry record could not be loaded.' })
        await persistPlatformAuditEvent(actor, 'tenant.created', tenantId, { slug, plan_code: planCode, subscription_id: created[0].subscription_id, trial_ends_at: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString() })
        return send(response, 201, { tenant: data, subscription: { id: created[0].subscription_id, status: created[0].subscription_status, trialDays: 14 } })
      }

      const provisionMatch = url.pathname.match(/^\/api\/platform\/tenants\/([0-9a-f-]{36})\/provision-owner$/i)
      if (provisionMatch && request.method === 'POST') {
        const tenantId = provisionMatch[1]
        const { data: tenant, error: tenantError } = await supabase.from('platform_tenants').select('*').eq('id', tenantId).maybeSingle()
        if (tenantError) return send(response, 503, { error: 'Tenant could not be loaded.' })
        if (!tenant) return send(response, 404, { error: 'Tenant not found.' })
        if (tenant.status !== 'pending') return send(response, 409, { error: 'Only pending tenants can be provisioned.' })
        const input = await bodyOf(request, 32_000)
        const name = String(input.name || '').trim().slice(0, 100)
        const email = String(input.email || '').trim().toLowerCase().slice(0, 254)
        const password = String(input.password || '')
        if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 12 || password.length > 256) return send(response, 400, { error: 'Provide owner name, valid email, and a password of at least 12 characters.' })
        return withTenantAuthContext(request, tenantId, async () => {
          if (users.length) return send(response, 409, { error: 'Tenant already has users; owner provisioning is not allowed.' })
          const salt = randomBytes(16).toString('hex')
          const passwordHash = (await scrypt(password, salt, 64)).toString('hex')
          const { data: reservation, error: reservationError } = await supabase.rpc('recruitos_begin_tenant_owner_provisioning', { p_tenant_id: tenantId })
          if (reservationError || !reservation) return send(response, reservationError?.code === '55000' ? 409 : 503, { error: 'Tenant provisioning could not be reserved. Refresh tenant status and retry.' })
          const owner = { id: randomUUID(), name, email, roleId: 'owner', isOwner: true, isPlatformAdmin: false, reportsToId: null, salt, passwordHash, active: true, createdAt: new Date().toISOString() }
          users.push(owner)
          try {
            await persistUsers()
          } catch {
            users.splice(users.findIndex((user) => user.id === owner.id), 1)
            try { await persistUsers() } catch {}
            await supabase.rpc('recruitos_cancel_tenant_owner_provisioning', { p_tenant_id: tenantId })
            return send(response, 503, { error: 'Owner account could not be saved; provisioning reservation was cancelled.' })
          }
          const { data: provisionResult, error: provisionError } = await supabase.rpc('recruitos_provision_tenant_owner', { p_tenant_id: tenantId, p_app_user_id: owner.id, p_email: email })
          if (provisionError || !provisionResult?.length || provisionResult[0]?.tenant_status !== 'active') {
            users.splice(users.findIndex((user) => user.id === owner.id), 1)
            let userRollbackSucceeded = false
            try { await persistUsers(); userRollbackSucceeded = true } catch {}
            const { error: cancelError } = await supabase.rpc('recruitos_cancel_tenant_owner_provisioning', { p_tenant_id: tenantId })
            const isConflict = provisionError?.code === '23505' || provisionError?.code === '55000'
            const rollbackWarning = !userRollbackSucceeded || cancelError ? ' Manual recovery may be required.' : ''
            return send(response, isConflict ? 409 : 503, { error: `Owner membership and tenant activation could not be finalized. Rollback attempted.${rollbackWarning}` })
          }
          await persistPlatformAuditEvent(actor, 'tenant.owner_provisioned', tenantId, { owner_email: email })
          const token = await createSession(owner)
          return send(response, 201, { tenantId, user: publicUser(owner), membership: { tenant_id: tenantId, app_user_id: owner.id, role_code: 'owner', status: 'active' } }, { 'Set-Cookie': sessionCookie(token, sessionTtlMs / 1000) })
        })
      }

      const cancelProvisionMatch = url.pathname.match(/^\/api\/platform\/tenants\/([0-9a-f-]{36})\/cancel-provisioning$/i)
      if (cancelProvisionMatch && request.method === 'POST') {
        const tenantId = cancelProvisionMatch[1]
        const { data: tenant, error: tenantError } = await supabase.from('platform_tenants').select('id,status').eq('id', tenantId).maybeSingle()
        if (tenantError) return send(response, 503, { error: 'Tenant could not be loaded.' })
        if (!tenant) return send(response, 404, { error: 'Tenant not found.' })
        if (tenant.status !== 'provisioning') return send(response, 409, { error: 'Tenant is not in provisioning state.' })
        return withTenantAuthContext(request, tenantId, async () => {
          if (users.length) return send(response, 409, { error: 'Tenant user records exist. Owner-store cleanup must be reviewed before cancelling provisioning.' })
          const { data: cancelled, error: cancelError } = await supabase.rpc('recruitos_cancel_tenant_owner_provisioning', { p_tenant_id: tenantId })
          if (cancelError || !cancelled) return send(response, 503, { error: 'Provisioning reservation could not be cancelled.' })
          await persistPlatformAuditEvent(actor, 'tenant.owner_provisioning_cancelled', tenantId, { recovery: true })
          return send(response, 200, { tenantId, status: 'pending' })
        })
      }

      const ownerInviteMatch = url.pathname.match(/^\/api\/platform\/tenants\/([0-9a-f-]{36})\/invite-owner$/i)
      if (ownerInviteMatch && request.method === 'POST') {
        const input = await bodyOf(request, 16_000)
        const email = String(input.email || '').trim().toLowerCase().slice(0, 254)
        if (!/^\S+@\S+\.\S+$/.test(email)) return send(response, 400, { error: 'Provide a valid owner email.' })
        const { data: tenant, error: tenantError } = await supabase.from('platform_tenants').select('id,name,status,plan_code').eq('id', ownerInviteMatch[1]).maybeSingle()
        if (tenantError) return send(response, 503, { error: 'Tenant could not be loaded.' })
        if (!tenant) return send(response, 404, { error: 'Tenant not found.' })
        if (!['pending','provisioning'].includes(tenant.status)) return send(response, 409, { error: 'Owner invitation is only available before tenant activation.' })
        const token = randomBytes(32).toString('base64url')
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
        const { data: createdInvitation, error } = await supabase.rpc('recruitos_create_tenant_invitation', {
          p_tenant_id: tenant.id, p_email: email, p_role_code: 'owner', p_app_role_id: 'owner',
          p_token_digest: sessionDigest(token), p_invited_by_app_user_id: actor.id, p_expires_at: expiresAt,
        })
        const createdRow = createdInvitation?.[0]
        const invitation = createdRow ? { ...createdRow, id: createdRow.invitation_id } : null
        if (error || !invitation) return send(response, error?.code === '23505' ? 409 : error?.code === 'P0001' ? 402 : 503, { error: error?.code === '23505' ? 'A pending invitation already exists for this owner email.' : error?.code === 'P0001' ? 'The plan seat limit does not allow owner invitation.' : 'Owner invitation could not be created.' })
        await persistPlatformAuditEvent(actor, 'tenant.owner_invited', tenant.id, { email, invitation_id: invitation.id, expires_at: expiresAt })
        const emailDelivery = await sendInvitationEmail({ email, tenantName: tenant.name, roleName: 'Agency Owner', token, expiresAt, invitedByName: actor.name })
        return send(response, 201, { tenant, invitation, ...(emailDelivery.sent ? {} : { token }), acceptPath: '/invite/accept', delivery: emailDelivery.sent ? 'email' : 'manual', message: emailDelivery.sent ? 'Owner invitation email sent.' : 'Invitation created. Copy and securely share the token; email delivery is unavailable.' })
      }

      const creditTopupMatch = url.pathname.match(/^\/api\/platform\/tenants\/([0-9a-f-]{36})\/credits$/i)
      if (creditTopupMatch && request.method === 'POST') {
        const input = await bodyOf(request, 16_000)
        const amount = Number(input.credits)
        const reason = String(input.reason || 'Platform Admin credit top-up').trim().slice(0, 200)
        const referenceId = String(input.referenceId || randomUUID()).slice(0, 100)
        if (!Number.isInteger(amount) || amount < 1 || amount > 1_000_000) return send(response, 400, { error: 'Top-up credits must be an integer between 1 and 1,000,000.' })
        const { data: tenant, error: tenantError } = await supabase.from('platform_tenants').select('id,status').eq('id', creditTopupMatch[1]).maybeSingle()
        if (tenantError) return send(response, 503, { error: 'Tenant could not be loaded.' })
        if (!tenant) return send(response, 404, { error: 'Tenant not found.' })
        const { data, error } = await supabase.rpc('recruitos_admin_topup_ai_credits', {
          p_tenant_id: tenant.id, p_amount: amount, p_actor_email: actor.email, p_reference_id: referenceId,
        })
        if (error) return send(response, error.code === '23505' ? 409 : 503, { error: error.code === '23505' ? 'This top-up reference has already been used.' : 'AI credit top-up could not be recorded.' })
        await persistPlatformAuditEvent(actor, 'tenant.ai_credit_topup', tenant.id, { credits: amount, reference_id: referenceId, reason })
        return send(response, 201, { ledgerEntry: data, creditsAdded: amount })
      }

      const tenantIdMatch = url.pathname.match(/^\/api\/platform\/tenants\/([0-9a-f-]{36})$/i)
      if (tenantIdMatch && request.method === 'PATCH') {
        const input = await bodyOf(request, 32_000)
        const updates = {}
        if (input.status !== undefined) {
          if (!['pending','active','suspended','closed'].includes(input.status)) return send(response, 400, { error: 'Invalid tenant status.' })
          if (input.status === 'active') {
            const { count, error: ownerCheckError } = await supabase.from('platform_tenant_memberships').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantIdMatch[1]).eq('role_code', 'owner').eq('status', 'active')
            if (ownerCheckError) return send(response, 503, { error: 'Tenant owner status could not be verified.' })
            if (!count) return send(response, 409, { error: 'A tenant must have an active owner before it can be activated. Send the owner invitation first.' })
          }
          updates.status = input.status
        }
        if (input.planCode !== undefined) {
          const code = String(input.planCode).trim().toLowerCase()
          const { data: plan, error: planError } = await supabase.from('platform_plans').select('code').eq('code', code).eq('active', true).maybeSingle()
          if (planError || !plan) return send(response, 400, { error: 'Selected plan is not available.' })
          updates.plan_code = code
        }
        if (input.billingEmail !== undefined) {
          const email = String(input.billingEmail || '').trim().toLowerCase()
          if (email && !/^\S+@\S+\.\S+$/.test(email)) return send(response, 400, { error: 'Billing email is invalid.' })
          updates.billing_email = email || null
        }
        if (!Object.keys(updates).length) return send(response, 400, { error: 'No supported tenant fields provided.' })
        updates.updated_at = new Date().toISOString()
        const billingEmailSet = Object.hasOwn(updates, 'billing_email')
        const { data: updateResult, error } = await supabase.rpc('recruitos_update_tenant_admin', {
          p_tenant_id: tenantIdMatch[1],
          p_status: updates.status || null,
          p_plan_code: updates.plan_code || null,
          p_billing_email: updates.billing_email || null,
          p_billing_email_set: billingEmailSet,
        })
        if (error || !updateResult?.tenant) return send(response, error?.code === 'P0002' ? 404 : 400, { error: error?.code === 'P0002' ? 'Tenant not found.' : 'Tenant could not be updated.' })
        await persistPlatformAuditEvent(actor, 'tenant.updated', updateResult.tenant.id, { ...updates, subscription: updateResult.subscription ? { id: updateResult.subscription.id, plan_code: updateResult.subscription.plan_code, status: updateResult.subscription.status } : null })
        return send(response, 200, { tenant: updateResult.tenant, subscription: updateResult.subscription })
      }
      return send(response, 405, { error: 'Method not allowed.' })
    }

    const vendorPortalRoute = url.pathname === '/api/vendor/portal'
    const vendorSubmissionsRoute = url.pathname === '/api/vendor/submissions'
    const vendorTeamRoute = url.pathname === '/api/vendor/team/invitations'
    const vendorTeamInvitationMatch = url.pathname.match(/^\/api\/vendor\/team\/invitations\/([0-9a-f-]{36})$/i)
    const vendorSubmissionMatch = url.pathname.match(/^\/api\/vendor\/submissions\/([0-9a-f-]{36})$/i)
    const vendorSubmissionCvMatch = url.pathname.match(/^\/api\/vendor\/submissions\/([0-9a-f-]{36})\/cv$/i)
    const vendorSubmissionMessagesMatch = url.pathname.match(/^\/api\/vendor\/submissions\/([0-9a-f-]{36})\/messages$/i)
    const vendorSubmissionImportMatch = url.pathname.match(/^\/api\/vendor\/submissions\/([0-9a-f-]{36})\/import$/i)
    if (vendorPortalRoute || vendorSubmissionsRoute || vendorSubmissionMatch || vendorSubmissionCvMatch || vendorSubmissionMessagesMatch || vendorSubmissionImportMatch || vendorTeamRoute || vendorTeamInvitationMatch) {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      const tenantId = currentTenantId()
      if (!tenantId || !cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Vendor portal requires cloud persistence.' })

      if (vendorSubmissionImportMatch && request.method === 'POST') {
        if (!publicUser(actor).permissions.canManageTeam) return send(response, 403, { error: 'Only agency owners and team admins can import vendor candidates.' })
        const input = await bodyOf(request, 4_000)
        const ownershipValidUntil = String(input.ownershipValidUntil || '').trim()
        const today = new Date().toISOString().slice(0, 10)
        if (ownershipValidUntil && (!/^\d{4}-\d{2}-\d{2}$/.test(ownershipValidUntil) || ownershipValidUntil < today)) {
          return send(response, 400, { error: 'Ownership valid-until date must be today or a future date.' })
        }
        const { data: submission, error: submissionError } = await supabase.from('platform_tenant_vendor_submissions')
          .select('id,vendor_partner_id,requirement_id,candidate_name,candidate_email,candidate_phone,candidate_location,experience_years,current_company,notes,consent_recorded_at,status,candidate_record_id')
          .eq('tenant_id', tenantId).eq('id', vendorSubmissionImportMatch[1]).maybeSingle()
        if (submissionError) return send(response, 503, { error: 'Vendor candidate submission could not be loaded.' })
        if (!submission) return send(response, 404, { error: 'Vendor candidate submission not found.' })
        if (['rejected','withdrawn'].includes(submission.status)) return send(response, 409, { error: 'Rejected or withdrawn vendor submissions cannot be imported.' })
        const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners')
          .select('vendor_name,vendor_record_id').eq('tenant_id', tenantId).eq('id', submission.vendor_partner_id).maybeSingle()
        if (partnerError || !partner) return send(response, 503, { error: 'Vendor partner could not be resolved for candidate attribution.' })
        let candidate = null
        let duplicateConflict = false
        let ownershipConflict = false
        await queueWrite('workspace', async () => {
          const current = await readStore(workspaceFile) || {}
          const candidates = Array.isArray(current.candidates) ? current.candidates : []
          const bySubmission = candidates.find((item) => String(item.vendorSubmissionId || '') === String(submission.id) || (Array.isArray(item.vendorSubmissionIds) && item.vendorSubmissionIds.map(String).includes(String(submission.id))))
          if (bySubmission) { candidate = bySubmission; return }
          const existing = candidates.find((item) => String(item.email || '').trim().toLowerCase() === submission.candidate_email)
          if (existing && String(existing.vendorId || '') !== String(partner.vendor_record_id)) {
            duplicateConflict = true
            return
          }
          const requirement = (current.requirements || []).find((item) => String(item.id) === String(submission.requirement_id))
          const at = new Date().toISOString()
          const submissionEntry = {
            id: 'SUB-' + submission.id, requirementId: submission.requirement_id,
            requirementCode: requirement?.recordCode || '', requirement: requirement?.role || 'Vendor submission',
            client: requirement?.client || '', stage: 'Submitted', notes: submission.notes || '',
            createdAt: at, updatedAt: at, stageHistory: [{ stage: 'Submitted', at, by: actor.name || 'Agency admin' }],
          }
          const activity = { id: 'ACT-' + submission.id, action: 'Vendor candidate imported', details: 'Imported from ' + partner.vendor_name, at, by: actor.name || 'Agency admin' }
          if (existing) {
            const existingSubmissions = Array.isArray(existing.submissions) ? existing.submissions : []
            if (!existingSubmissions.some((item) => String(item.requirementId) === String(submission.requirement_id))) {
              candidate = { ...existing, submissions: [submissionEntry, ...existingSubmissions], vendorSubmissionIds: [...new Set([...(existing.vendorSubmissionIds || [existing.vendorSubmissionId].filter(Boolean)).map(String), String(submission.id)])], updatedAt: at, activities: [activity, ...(existing.activities || [])] }
              await writeStore(workspaceFile, { ...current, candidates: candidates.map((item) => item.id === existing.id ? candidate : item), requirements: (current.requirements || []).map((item) => item.id === requirement?.id && ['Active','In Progress'].includes(item.status) ? { ...item, status: 'Candidates Submitted' } : item) })
            } else {
              ownershipConflict = true
            }
            return
          }
          const year = new Date().getFullYear()
          const highest = candidates.reduce((max, item) => {
            const match = String(item.recordCode || '').match(new RegExp('^CND-' + year + '-(\\\\d+)        const submissionId = vendorSubmissionMessagesMatch[1]
        const { data: submission, error: submissionError } = await supabase.from('platform_tenant_vendor_submissions')
          .select('id,vendor_partner_id').eq('tenant_id', tenantId).eq('id', submissionId).maybeSingle()
        if (submissionError) return send(response, 503, { error: 'Candidate submission could not be loaded.' })
        if (!submission) return send(response, 404, { error: 'Candidate submission not found.' })
        let authorRole = 'agency'
        if (actor.roleId === 'vendor') {
          const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners')
            .select('id').eq('tenant_id', tenantId).eq('vendor_record_id', String(actor.vendorRecordId)).maybeSingle()
          if (partnerError) return send(response, 503, { error: 'Vendor relationship could not be verified.' })
          if (!partner || partner.id !== submission.vendor_partner_id) return send(response, 404, { error: 'Candidate submission not found in your vendor account.' })
          const { data: vendorMember, error: vendorMemberError } = await supabase.from('platform_tenant_vendor_members')
            .select('role_code,status').eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).eq('app_user_id', actor.id).maybeSingle()
          if (vendorMemberError) return send(response, 503, { error: 'Vendor membership could not be verified.' })
          if (!vendorMember || vendorMember.status !== 'active') return send(response, 403, { error: 'Your vendor membership is not active.' })
          if (request.method === 'POST' && vendorMember.role_code === 'vendor_viewer') return send(response, 403, { error: 'Vendor viewer access is read-only and cannot send messages.' })
          authorRole = 'vendor'
        } else if (!publicUser(actor).permissions.canManageTeam) {
          return send(response, 403, { error: 'Only the submitting vendor and agency owners/admins can access this conversation.' })
        }
        if (request.method === 'GET') {
          const { data, error } = await supabase.from('platform_tenant_vendor_submission_messages')
            .select('id,author_role,message,created_at').eq('tenant_id', tenantId).eq('submission_id', submission.id).eq('vendor_partner_id', submission.vendor_partner_id)
            .order('created_at', { ascending: true }).limit(200)
          if (error) return send(response, 503, { error: 'Submission messages could not be loaded. Apply the vendor messaging migration first.' })
          return send(response, 200, { messages: data || [] })
        }
        const input = await bodyOf(request, 6_000)
        const message = String(input.message || '').trim()
        if (!message || message.length > 2000) return send(response, 400, { error: 'Message must contain between 1 and 2,000 characters.' })
        const { data, error } = await supabase.from('platform_tenant_vendor_submission_messages').insert({
          tenant_id: tenantId, submission_id: submission.id, vendor_partner_id: submission.vendor_partner_id,
          author_app_user_id: actor.id, author_role: authorRole, message,
        }).select('id,author_role,message,created_at').single()
        if (error) return send(response, 503, { error: 'Submission message could not be saved. Apply the vendor messaging migration first.' })
        if (authorRole === 'vendor') {
          for (const recipient of users.filter((memberUser) => memberUser.id !== actor.id && memberUser.active !== false && publicUser(memberUser).permissions.canManageTeam)) {
            await createTenantNotification(tenantId, recipient.id, 'vendor', 'Vendor sent a candidate update', 'A vendor sent a message about a candidate submission.', { submissionId: submission.id, messageId: data.id })
          }
        } else {
          const { data: members } = await supabase.from('platform_tenant_vendor_members').select('app_user_id')
            .eq('tenant_id', tenantId).eq('vendor_partner_id', submission.vendor_partner_id).eq('status', 'active')
          for (const member of members || []) {
            await createTenantNotification(tenantId, member.app_user_id, 'vendor', 'Agency replied to a candidate submission', 'The agency sent a message about your candidate submission.', { submissionId: submission.id, messageId: data.id })
          }
        }
        await persistAuditEvents([auditEvent(actor, 'messaged', 'Vendor candidate submission', submission.id, ['message'])]).catch(() => {})
        return send(response, 201, { message: data })
      }

      if (vendorSubmissionCvMatch && request.method === 'GET') {
        const { data: submission, error } = await supabase.from('platform_tenant_vendor_submissions')
          .select('id,vendor_partner_id,cv_file_key,cv_file_name,cv_file_mime_type,cv_file_size')
          .eq('tenant_id', tenantId).eq('id', vendorSubmissionCvMatch[1]).maybeSingle()
        if (error) return send(response, 503, { error: 'Candidate CV metadata could not be loaded.' })
        if (!submission || !submission.cv_file_key) return send(response, 404, { error: 'No CV is attached to this candidate submission.' })
        if (actor.roleId === 'vendor') {
          const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners')
            .select('id').eq('tenant_id', tenantId).eq('vendor_record_id', String(actor.vendorRecordId)).maybeSingle()
          if (partnerError) return send(response, 503, { error: 'Vendor relationship could not be verified.' })
          if (!partner || partner.id !== submission.vendor_partner_id) return send(response, 404, { error: 'Candidate submission not found in your vendor account.' })
        } else if (!publicUser(actor).permissions.canManageTeam) {
          return send(response, 403, { error: 'Only the submitting vendor and agency owners/admins can access this CV.' })
        }
        try {
          const dataUrl = await readPrivateFile(submission.cv_file_key, privateDocumentsDirectory, submission.cv_file_mime_type || 'application/octet-stream')
          return send(response, 200, { fileName: submission.cv_file_name || 'candidate-cv', mimeType: submission.cv_file_mime_type || 'application/octet-stream', fileSize: submission.cv_file_size || 0, dataUrl })
        } catch {
          return send(response, 503, { error: 'The encrypted candidate CV could not be retrieved.' })
        }
      }

      if (vendorTeamRoute || vendorTeamInvitationMatch) {
        if (actor.roleId !== 'vendor' || !actor.vendorRecordId) return send(response, 403, { error: 'Only invited vendor users can access vendor team invitations.' })
        const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners')
          .select('id,vendor_name,status').eq('tenant_id', tenantId).eq('vendor_record_id', String(actor.vendorRecordId)).maybeSingle()
        if (partnerError) return send(response, 503, { error: 'Vendor relationship could not be verified.' })
        if (!partner || partner.status !== 'active') return send(response, 403, { error: 'This vendor relationship is not active.' })
        const { data: member, error: memberError } = await supabase.from('platform_tenant_vendor_members')
          .select('id,status,role_code').eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).eq('app_user_id', actor.id).maybeSingle()
        if (memberError) return send(response, 503, { error: 'Vendor membership could not be verified.' })
        if (!member || member.status !== 'active' || member.role_code !== 'vendor_owner') return send(response, 403, { error: 'Only the vendor owner can manage users for this vendor relationship.' })
        if (vendorTeamRoute && request.method === 'GET') {
          await supabase.from('platform_tenant_vendor_invitations').update({ status: 'expired', updated_at: new Date().toISOString() })
            .eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).eq('status', 'pending').lte('expires_at', new Date().toISOString())
          const { data, error } = await supabase.from('platform_tenant_vendor_invitations')
            .select('id,email,role_code,status,expires_at,accepted_at,created_at')
            .eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).order('created_at', { ascending: false }).limit(100)
          if (error) return send(response, 503, { error: 'Vendor team invitations could not be loaded.' })
          return send(response, 200, { invitations: data || [] })
        }
        if (vendorTeamRoute && request.method === 'POST') {
          const input = await bodyOf(request, 8_000)
          const email = String(input.email || '').trim().toLowerCase().slice(0, 254)
          const roleCode = String(input.roleCode || 'vendor_recruiter')
          if (!/^\S+@\S+\.\S+$/.test(email) || !['vendor_recruiter','vendor_viewer'].includes(roleCode)) return send(response, 400, { error: 'Provide a valid email and a recruiter or viewer vendor role.' })
          if (users.some((item) => String(item.email || '').toLowerCase() === email)) return send(response, 409, { error: 'This email already has an account in this agency tenant.' })
          const token = randomBytes(32).toString('base64url')
          const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
          const { data: created, error } = await supabase.rpc('recruitos_create_vendor_invitation', {
            p_tenant_id: tenantId, p_vendor_partner_id: partner.id, p_email: email, p_role_code: roleCode,
            p_token_digest: sessionDigest(token), p_invited_by_app_user_id: actor.id, p_expires_at: expiresAt,
          })
          if (error || !created?.length) return send(response, error?.code === '23505' ? 409 : 503, { error: error?.code === '23505' ? 'A pending invitation already exists for this email.' : 'Vendor team invitation could not be created.' })
          await persistAuditEvents([auditEvent(actor, 'created', 'Vendor team invitation', created[0].invitation_id, ['email','role_code','vendor_partner_id','expires_at'])]).catch(() => {})
          const workspace = await readStore(workspaceFile) || {}
          const emailDelivery = await sendInvitationEmail({ email, tenantName: String(workspace?.workspaceSettings?.workspace || partner.vendor_name || 'RecruitOS Vendor'), roleName: roleCode.replaceAll('_', ' '), token, expiresAt, invitedByName: actor.name })
          return send(response, 201, { invitation: created[0], ...(emailDelivery.sent ? {} : { token }), acceptPath: '/invite/accept', delivery: emailDelivery.sent ? 'email' : 'manual', message: emailDelivery.sent ? 'Vendor team invitation email sent.' : 'Vendor team invitation created. Copy and securely share the token.' })
        }
        if (vendorTeamInvitationMatch && request.method === 'DELETE') {
          const invitationId = vendorTeamInvitationMatch[1]
          const { data, error } = await supabase.from('platform_tenant_vendor_invitations').update({ status: 'revoked', updated_at: new Date().toISOString() })
            .eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).eq('id', invitationId).eq('status', 'pending').select('id,email').maybeSingle()
          if (error) return send(response, 503, { error: 'Vendor team invitation could not be revoked.' })
          if (!data) return send(response, 404, { error: 'Pending vendor team invitation not found.' })
          await persistAuditEvents([auditEvent(actor, 'revoked', 'Vendor team invitation', data.id, ['status'])]).catch(() => {})
          return send(response, 200, { ok: true })
        }
        return send(response, 405, { error: 'Method not allowed.' })
      }

      if (vendorPortalRoute) {
        if (actor.roleId !== 'vendor' || !actor.vendorRecordId) return send(response, 403, { error: 'This endpoint is reserved for an invited vendor account.' })
        const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners')
          .select('id,vendor_record_id,vendor_name,status').eq('tenant_id', tenantId).eq('vendor_record_id', String(actor.vendorRecordId)).maybeSingle()
        if (partnerError) return send(response, 503, { error: 'Vendor relationship could not be verified.' })
        if (!partner || partner.status !== 'active') return send(response, 403, { error: 'This vendor relationship is not active.' })
        const { data: member, error: memberError } = await supabase.from('platform_tenant_vendor_members')
          .select('id,status,role_code').eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).eq('app_user_id', actor.id).maybeSingle()
        if (memberError) return send(response, 503, { error: 'Vendor membership could not be verified.' })
        if (!member || member.status !== 'active') return send(response, 403, { error: 'Your vendor membership is not active.' })
        const workspace = await readStore(workspaceFile) || {}
        const requirements = (workspace.requirements || []).filter((item) => item.vendorShared === true && ['Active','In Progress','Candidates Submitted','Interview','Offer'].includes(item.status))
          .map((item) => ({
            id: String(item.id), recordCode: item.recordCode || '', role: item.role || '', location: item.location || '',
            openings: Math.max(0, Number(item.openings) || 0), priority: item.priority || 'Medium',
            skills: Array.isArray(item.skills) ? item.skills : String(item.skills || '').split(',').map((skill) => skill.trim()).filter(Boolean),
            minExperience: Number(item.minExperience) || 0, maxExperience: Number(item.maxExperience) || 0,
            salaryMin: Number(item.salaryMin) || 0, salaryMax: Number(item.salaryMax) || 0,
            description: item.description || '', dueDate: item.dueDate || '', status: item.status,
          }))
        const { data: submissions, error: submissionsError } = await supabase.from('platform_tenant_vendor_submissions')
          .select('id,requirement_id,candidate_name,candidate_email,candidate_phone,candidate_location,experience_years,current_company,status,review_note,cv_file_name,cv_file_size,created_at,updated_at')
          .eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).order('created_at', { ascending: false }).limit(200)
        if (submissionsError) return send(response, 503, { error: 'Vendor submissions could not be loaded. Apply the vendor submissions migration first.' })
        return send(response, 200, { vendor: { id: partner.vendor_record_id, name: partner.vendor_name, memberRole: member.role_code }, requirements, submissions: submissions || [] })
      }

      if (vendorSubmissionsRoute && request.method === 'POST') {
        if (actor.roleId !== 'vendor' || !actor.vendorRecordId) return send(response, 403, { error: 'Only invited vendor users can submit candidates.' })
        const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners')
          .select('id,status').eq('tenant_id', tenantId).eq('vendor_record_id', String(actor.vendorRecordId)).maybeSingle()
        if (partnerError) return send(response, 503, { error: 'Vendor relationship could not be verified.' })
        if (!partner || partner.status !== 'active') return send(response, 403, { error: 'This vendor relationship is not active.' })
        const { data: member, error: memberError } = await supabase.from('platform_tenant_vendor_members')
          .select('id,status,role_code').eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).eq('app_user_id', actor.id).maybeSingle()
        if (memberError) return send(response, 503, { error: 'Vendor membership could not be verified.' })
        if (!member || member.status !== 'active') return send(response, 403, { error: 'Your vendor membership is not active.' })
        if (member.role_code === 'vendor_viewer') return send(response, 403, { error: 'Your vendor viewer role is read-only and cannot submit candidates.' })
        const input = await bodyOf(request, 22_000_000)
        const requirementId = String(input.requirementId || '').slice(0, 100)
        const name = String(input.name || '').trim().slice(0, 120)
        const email = String(input.email || '').trim().toLowerCase().slice(0, 254)
        const phone = String(input.phone || '').trim().slice(0, 24)
        const location = String(input.location || '').trim().slice(0, 120)
        const currentCompany = String(input.currentCompany || '').trim().slice(0, 150)
        const notes = String(input.notes || '').trim().slice(0, 1000)
        const cvDataUrl = typeof input.cvDataUrl === 'string' ? input.cvDataUrl : ''
        const cvFileName = String(input.cvFileName || '').replace(/[^\w .()-]/g, '_').trim().slice(0, 180)
        const experienceYears = Number(input.experienceYears)
        if (!requirementId || name.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || !/^[+0-9() .-]{7,24}$/.test(phone) || !Number.isFinite(experienceYears) || experienceYears < 0 || experienceYears > 60 || input.consentConfirmed !== true) {
          return send(response, 400, { error: 'Enter valid candidate details and confirm the candidate has consented to this submission.' })
        }
        const workspace = await readStore(workspaceFile) || {}
        const requirement = (workspace.requirements || []).find((item) => String(item.id) === requirementId && item.vendorShared === true && ['Active','In Progress','Candidates Submitted','Interview','Offer'].includes(item.status))
        if (!requirement) return send(response, 404, { error: 'This requirement is not currently shared with vendors.' })
        const existingAgencyCandidate = (workspace.candidates || []).find((person) => String(person.email || '').trim().toLowerCase() === email)
        if (existingAgencyCandidate) return send(response, 409, { error: 'This candidate already exists in the agency candidate records. Ask the agency team to reconcile ownership instead of submitting a duplicate.' })
        let cvFile = null
        if (cvDataUrl) {
          const cvMatch = /^data:(application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document);base64,([A-Za-z0-9+/]*={0,2})$/.exec(cvDataUrl)
          if (!cvMatch) return send(response, 400, { error: 'Attach a PDF, DOC or DOCX CV file.' })
          const mimeType = cvMatch[1]
          const extension = (cvFileName.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase()
          const allowedExtensions = { 'application/pdf': 'pdf', 'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx' }
          if (extension !== allowedExtensions[mimeType]) return send(response, 400, { error: 'The CV file extension does not match its file type.' })
          const byteLength = Buffer.from(cvMatch[2], 'base64').length
          if (!byteLength || byteLength > 15 * 1024 * 1024) return send(response, 413, { error: 'CV files must be between 1 byte and 15 MB.' })
          try {
            cvFile = await writePrivateFile(cvDataUrl, privateDocumentsDirectory)
          } catch (error) {
            return send(response, error.status || 503, { error: error.message || 'The encrypted CV file could not be stored.' })
          }
          if (cvFile.mimeType !== mimeType) {
            await deletePrivateFile(cvFile.privateFileKey, privateDocumentsDirectory).catch(() => {})
            return send(response, 400, { error: 'The CV file type could not be verified.' })
          }
        }
        const emailDigest = createHash('sha256').update(tenantId + ':' + requirementId + ':' + email).digest('hex')
        const { data: submission, error } = await supabase.from('platform_tenant_vendor_submissions').insert({
          tenant_id: tenantId, vendor_partner_id: partner.id, requirement_id: requirementId,
          candidate_name: name, candidate_email: email, candidate_email_digest: emailDigest,
          candidate_phone: phone, candidate_location: location || null, experience_years: experienceYears,
          current_company: currentCompany || null, notes: notes || null, consent_confirmed: true,
          consent_recorded_at: new Date().toISOString(), submitted_by_app_user_id: actor.id, status: 'submitted',
          cv_file_key: cvFile?.privateFileKey || null, cv_file_name: cvFile ? cvFileName : null,
          cv_file_mime_type: cvFile?.mimeType || null, cv_file_size: cvFile?.fileSize || null,
        }).select('id,requirement_id,candidate_name,candidate_email,candidate_phone,candidate_location,experience_years,current_company,status,cv_file_name,cv_file_size,created_at').single()
        if (error) {
          if (cvFile?.privateFileKey) await deletePrivateFile(cvFile.privateFileKey, privateDocumentsDirectory).catch(() => {})
          return send(response, error.code === '23505' ? 409 : 503, { error: error.code === '23505' ? 'This candidate has already been submitted for this requirement. Duplicate submission is blocked.' : 'Candidate submission could not be saved. Apply the vendor submissions migration first.' })
        }
        await persistAuditEvents([auditEvent(actor, 'submitted', 'Vendor candidate', submission.id, ['requirement_id','candidate_email','consent_confirmed'])]).catch(() => {})
        for (const recipient of users.filter((memberUser) => memberUser.id !== actor.id && memberUser.active !== false && publicUser(memberUser).permissions.canManageTeam)) {
          await createTenantNotification(tenantId, recipient.id, 'vendor', 'Vendor candidate submitted', name + ' was submitted for ' + (requirement.role || 'an open requirement') + '.', { submissionId: submission.id, vendorPartnerId: partner.id })
        }
        return send(response, 201, { submission })
      }

      if (vendorSubmissionsRoute && request.method === 'GET') {
        if (!publicUser(actor).permissions.canManageTeam) return send(response, 403, { error: 'Only agency owners and team admins can review vendor submissions.' })
        const { data, error } = await supabase.from('platform_tenant_vendor_submissions')
          .select('id,vendor_partner_id,requirement_id,candidate_name,candidate_email,candidate_phone,candidate_location,experience_years,current_company,notes,status,review_note,cv_file_name,cv_file_size,created_at,updated_at')
          .eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(500)
        if (error) return send(response, 503, { error: 'Vendor submissions could not be loaded. Apply the vendor submissions migration first.' })
        const partnerIds = [...new Set((data || []).map((item) => item.vendor_partner_id))]
        const { data: partners, error: partnersError } = partnerIds.length
          ? await supabase.from('platform_tenant_vendor_partners').select('id,vendor_name,vendor_record_id').eq('tenant_id', tenantId).in('id', partnerIds)
          : { data: [], error: null }
        if (partnersError) return send(response, 503, { error: 'Vendor partner names could not be loaded.' })
        const names = new Map((partners || []).map((item) => [item.id, item]))
        const agencyWorkspace = await readStore(workspaceFile) || {}
        const requirements = new Map((agencyWorkspace.requirements || []).map((item) => [String(item.id), item]))
        return send(response, 200, { submissions: (data || []).map((item) => ({ ...item, vendor: names.get(item.vendor_partner_id)?.vendor_name || 'Vendor', requirement: requirements.get(String(item.requirement_id))?.role || 'Requirement' })) })
      }

      if (vendorSubmissionMatch && request.method === 'PATCH') {
        if (!publicUser(actor).permissions.canManageTeam) return send(response, 403, { error: 'Only agency owners and team admins can review vendor submissions.' })
        const input = await bodyOf(request, 4_000)
        const status = String(input.status || '')
        const allowedStatuses = ['reviewing','shortlisted','rejected','withdrawn','hired']
        if (!allowedStatuses.includes(status)) return send(response, 400, { error: 'Choose a valid vendor submission status.' })
        const reviewNote = String(input.reviewNote || '').trim().slice(0, 1000)
        const { data, error } = await supabase.from('platform_tenant_vendor_submissions').update({
          status, review_note: reviewNote || null, reviewed_by_app_user_id: actor.id,
          reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        }).eq('tenant_id', tenantId).eq('id', vendorSubmissionMatch[1]).select('id,vendor_partner_id,status').maybeSingle()
        if (error) return send(response, 503, { error: 'Vendor submission status could not be updated.' })
        if (!data) return send(response, 404, { error: 'Vendor submission not found in this agency.' })
        await persistAuditEvents([auditEvent(actor, 'updated', 'Vendor candidate submission', data.id, ['status','review_note'])]).catch(() => {})
        const { data: partner } = await supabase.from('platform_tenant_vendor_partners').select('vendor_name').eq('tenant_id', tenantId).eq('id', data.vendor_partner_id).maybeSingle()
        const { data: vendorMembers } = await supabase.from('platform_tenant_vendor_members').select('app_user_id').eq('tenant_id', tenantId).eq('vendor_partner_id', data.vendor_partner_id).eq('status', 'active')
        const submissionLabel = { reviewing: 'under review', shortlisted: 'shortlisted', rejected: 'not selected', withdrawn: 'withdrawn', hired: 'marked as hired' }[data.status] || data.status
        for (const vendorMember of vendorMembers || []) {
          await createTenantNotification(tenantId, vendorMember.app_user_id, 'vendor', 'Candidate submission updated', 'The agency marked your candidate submission as ' + submissionLabel + '.', { submissionId: data.id, status: data.status })
        }
        return send(response, 200, { ok: true, status: data.status, vendor: partner?.vendor_name || 'Vendor' })
      }
      return send(response, 405, { error: 'Method not allowed.' })
    }

    const vendorApiParts = url.pathname.split('/').filter(Boolean)
    const vendorApiRoute = (vendorApiParts[0] === 'api' && vendorApiParts[1] === 'vendors' && vendorApiParts.length === 4 && vendorApiParts[3] === 'invitations')
    const vendorInvitationRevokeRoute = (vendorApiParts[0] === 'api' && vendorApiParts[1] === 'vendor' && vendorApiParts[2] === 'invitations' && vendorApiParts.length === 4)
    if (vendorApiRoute || vendorInvitationRevokeRoute) {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!publicUser(actor).permissions.canManageTeam) return send(response, 403, { error: 'Only agency owners and team admins can invite vendor partners.' })
      const tenantId = currentTenantId()
      if (!tenantId || !cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Vendor invitations require cloud persistence.' })
      if (vendorApiRoute && request.method === 'POST') {
        const vendorRecordId = vendorApiParts[2]
        const workspace = await readStore(workspaceFile)
        const vendor = (workspace?.workspaceData?.Vendors || []).find((item) => String(item.id) === vendorRecordId)
        if (!vendor) return send(response, 404, { error: 'Vendor record not found in this agency workspace.' })
        if (vendor.status !== 'Active') return send(response, 409, { error: 'Only an active/empanelled vendor can be invited.' })
        const input = await bodyOf(request, 16_000)
        const email = String(input.email || vendor.email || vendor.contactEmail || '').trim().toLowerCase().slice(0,254)
        const roleCode = String(input.roleCode || 'vendor_recruiter')
        if (!/^\S+@\S+\.\S+$/.test(email) || !['vendor_owner','vendor_recruiter','vendor_viewer'].includes(roleCode)) return send(response, 400, { error: 'Provide a valid email and vendor role.' })
        if (users.some((u) => u.email.toLowerCase() === email)) return send(response, 409, { error: 'This email already has an account in the agency workspace. Use vendor membership reconciliation.' })
        const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners').upsert({
          tenant_id: tenantId, vendor_record_id: vendorRecordId, vendor_name: String(vendor.name || vendor.companyName || vendor.vendorName || 'Vendor').slice(0,200),
          contact_email: email, status: 'invited', created_by_app_user_id: actor.id, updated_at: new Date().toISOString(),
        }, { onConflict: 'tenant_id,vendor_record_id' }).select('*').single()
        if (partnerError || !partner) return send(response, 503, { error: 'Vendor partner relationship could not be synchronized. Apply the vendor foundation migration first.' })
        const token = randomBytes(32).toString('base64url')
        const expiresAt = new Date(Date.now() + 7*24*60*60*1000).toISOString()
        const { data: created, error } = await supabase.rpc('recruitos_create_vendor_invitation', {
          p_tenant_id: tenantId, p_vendor_partner_id: partner.id, p_email: email, p_role_code: roleCode,
          p_token_digest: sessionDigest(token), p_invited_by_app_user_id: actor.id, p_expires_at: expiresAt,
        })
        if (error || !created?.length) return send(response, error?.code === '23505' ? 409 : 503, { error: error?.code === '23505' ? 'A pending invitation already exists for this vendor and email.' : 'Vendor invitation could not be created.' })
        await persistAuditEvents([auditEvent(actor,'created','Vendor invitation',created[0].invitation_id,['email','role_code','vendor_partner_id','expires_at'])])
        const emailDelivery = await sendInvitationEmail({ email, tenantName: String(workspace?.workspaceSettings?.workspace || 'RecruitOS Agency'), roleName: roleCode.replaceAll('_',' '), token, expiresAt, invitedByName: actor.name })
        return send(response, 201, { vendorPartner: partner, invitation: created[0], ...(emailDelivery.sent ? {} : { token }), acceptPath: '/invite/accept', delivery: emailDelivery.sent ? 'email' : 'manual', message: emailDelivery.sent ? 'Vendor invitation email sent.' : 'Vendor invitation created. Copy and securely share the token; email delivery is unavailable.' })
      }
      if (vendorApiRoute && request.method === 'GET') {
        const vendorRecordId = vendorApiParts[2]
        const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners').select('id').eq('tenant_id',tenantId).eq('vendor_record_id',vendorRecordId).maybeSingle()
        if (partnerError) return send(response,503,{error:'Vendor partner could not be loaded.'})
        if (!partner) return send(response,404,{error:'Vendor partner relationship not found.'})
        await supabase.from('platform_tenant_vendor_invitations').update({status:'expired',updated_at:new Date().toISOString()}).eq('tenant_id',tenantId).eq('vendor_partner_id',partner.id).eq('status','pending').lte('expires_at',new Date().toISOString())
        const {data,error}=await supabase.from('platform_tenant_vendor_invitations').select('id,email,role_code,status,expires_at,accepted_at,created_at').eq('tenant_id',tenantId).eq('vendor_partner_id',partner.id).order('created_at',{ascending:false}).limit(100)
        if(error)return send(response,503,{error:'Vendor invitations could not be loaded.'})
        return send(response,200,{invitations:data||[]})
      }
      if (vendorInvitationRevokeRoute && request.method === 'DELETE') {
        const invitationId = vendorApiParts[3]
        const {data,error}=await supabase.from('platform_tenant_vendor_invitations').update({status:'revoked',updated_at:new Date().toISOString()}).eq('tenant_id',tenantId).eq('id',invitationId).eq('status','pending').select('id,email').maybeSingle()
        if(error)return send(response,503,{error:'Vendor invitation could not be revoked.'})
        if(!data)return send(response,404,{error:'Pending vendor invitation not found.'})
        await persistAuditEvents([auditEvent(actor,'revoked','Vendor invitation',data.id,['status'])])
        return send(response,200,{ok:true})
      }
      return send(response,405,{error:'Method not allowed.'})
    }

    if ((url.pathname === '/api/team/invitations' || url.pathname.startsWith('/api/team/invitations/')) && url.pathname !== '/api/team/invitations/accept') {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!publicUser(actor).permissions.canManageTeam) return send(response, 403, { error: 'Only workspace owners and team admins can manage invitations.' })
      const tenantId = currentTenantId()
      if (!tenantId || !cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Tenant invitations require cloud persistence.' })

      if (request.method === 'GET' && url.pathname === '/api/team/invitations') {
        await supabase.from('platform_tenant_invitations').update({ status: 'expired', updated_at: new Date().toISOString() })
          .eq('tenant_id', tenantId).eq('status', 'pending').lte('expires_at', new Date().toISOString())
        const { data, error } = await supabase.from('platform_tenant_invitations')
          .select('id,email,role_code,app_role_id,status,expires_at,accepted_at,created_at')
          .eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(200)
        if (error) return send(response, 503, { error: 'Invitations could not be loaded.' })
        return send(response, 200, { invitations: data || [] })
      }

      if (request.method === 'POST' && url.pathname === '/api/team/invitations') {
        const input = await bodyOf(request, 16_000)
        const email = String(input.email || '').trim().toLowerCase().slice(0, 254)
        const roleId = String(input.roleId || '')
        const selectedRole = roles.find((role) => role.id === roleId)
        if (!/^\\S+@\\S+\\.\\S+$/.test(email) || !selectedRole || selectedRole.id === 'owner' || selectedRole.id === 'vendor') return send(response, 400, { error: 'Provide a valid email and agency team role. Vendor users must be invited from the Vendors module.' })
        if (users.some((user) => user.email.toLowerCase() === email)) return send(response, 409, { error: 'This email already belongs to a workspace member.' })
        const roleCode = selectedRole.canManageTeam ? 'admin' : selectedRole.modules.some((module) => ['Candidates','Requirements','Interviews'].includes(module)) ? 'recruiter' : 'viewer'
        const seatLimit = request.tenantEntitlements?.seatLimit
        if (Number.isInteger(seatLimit) && seatLimit > 0) {
          const { count, error: countError } = await supabase.from('platform_tenant_invitations').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'pending')
          if (countError) return send(response, 503, { error: 'Pending invitations could not be counted for seat-limit enforcement.' })
          const activeSeats = users.filter((member) => member.active !== false).length
          if (activeSeats + (count || 0) >= seatLimit) return send(response, 402, { error: 'The workspace has reached its plan seat limit. Upgrade the plan before inviting another member.' })
        }
        const token = randomBytes(32).toString('base64url')
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
        const { data: createdInvitation, error } = await supabase.rpc('recruitos_create_tenant_invitation', {
          p_tenant_id: tenantId, p_email: email, p_role_code: roleCode, p_app_role_id: roleId,
          p_token_digest: sessionDigest(token), p_invited_by_app_user_id: actor.id, p_expires_at: expiresAt,
        })
        const createdRow = createdInvitation?.[0]
        const data = createdRow ? { ...createdRow, id: createdRow.invitation_id } : null
        if (error || !data) return send(response, error?.code === '23505' ? 409 : error?.code === 'P0001' ? 402 : 503, {
          error: error?.code === '23505' ? 'A pending invitation already exists for this email.' : error?.code === 'P0001' ? 'The workspace has reached its plan seat limit.' : 'Invitation could not be created.'
        })
        await persistAuditEvents([auditEvent(actor, 'created', 'Team invitation', data.id, ['email','role_code','app_role_id','expires_at'])])
        const { data: tenantMeta } = await supabase.from('platform_tenants').select('name').eq('id', tenantId).maybeSingle()
        const emailDelivery = await sendInvitationEmail({ email, tenantName: tenantMeta?.name || 'RecruitOS workspace', roleName: selectedRole.name, token, expiresAt, invitedByName: actor.name })
        return send(response, 201, { invitation: data, ...(emailDelivery.sent ? {} : { token }), acceptPath: '/invite/accept', delivery: emailDelivery.sent ? 'email' : 'manual', message: emailDelivery.sent ? 'Invitation email sent.' : 'Invitation created. Copy and securely share the token; email delivery is unavailable.' })
      }

      const invitationMatch = url.pathname.match(/^\/api\/team\/invitations\/([0-9a-f-]{36})$/i)
      if (invitationMatch && request.method === 'DELETE') {
        const { data, error } = await supabase.from('platform_tenant_invitations')
          .update({ status: 'revoked', updated_at: new Date().toISOString() })
          .eq('tenant_id', tenantId).eq('id', invitationMatch[1]).eq('status', 'pending')
          .select('id,email').maybeSingle()
        if (error) return send(response, 503, { error: 'Invitation could not be revoked.' })
        if (!data) return send(response, 404, { error: 'Pending invitation not found.' })
        await persistAuditEvents([auditEvent(actor, 'revoked', 'Team invitation', data.id, ['status'])])
        return send(response, 200, { ok: true })
      }
      return send(response, 405, { error: 'Method not allowed.' })
    }

    if (request.method === 'POST' && url.pathname === '/api/team/invitations/accept') {
      const input = await bodyOf(request, 16_000)
      const token = String(input.token || '').trim()
      const name = String(input.name || '').trim().slice(0, 100)
      const password = String(input.password || '')
      if (token.length < 32 || !name || password.length < 12 || password.length > 256) return send(response, 400, { error: 'Provide a valid invitation token, name, and password of at least 12 characters.' })
      const digest = sessionDigest(token)
      const { data: teamInvitation, error: invitationError } = await supabase.from('platform_tenant_invitations').select('*').eq('token_digest', digest).maybeSingle()
      if (invitationError) return send(response, 503, { error: 'Invitation could not be verified.' })
      let invitation = teamInvitation
      let vendorInvitation = null
      if (!invitation) {
        const { data: foundVendorInvitation, error: vendorInvitationError } = await supabase.from('platform_tenant_vendor_invitations').select('*').eq('token_digest', digest).maybeSingle()
        if (vendorInvitationError) return send(response, 503, { error: 'Vendor invitation could not be verified. Apply the vendor invitation migration first.' })
        vendorInvitation = foundVendorInvitation
        if (vendorInvitation) {
          const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners').select('id,vendor_record_id,vendor_name,status').eq('tenant_id',vendorInvitation.tenant_id).eq('id',vendorInvitation.vendor_partner_id).maybeSingle()
          if (partnerError || !partner) return send(response, 503, { error: 'Vendor relationship could not be loaded.' })
          invitation = { ...vendorInvitation, role_code: 'vendor', app_role_id: 'vendor', vendor_partner_id: partner.id, vendor_record_id: partner.vendor_record_id, vendor_name: partner.vendor_name, invited_by_app_user_id: vendorInvitation.invited_by_app_user_id }
        }
      }
      if (!invitation || invitation.status !== 'pending') return send(response, 404, { error: 'Invitation is invalid, already used, or revoked.' })
      if (new Date(invitation.expires_at).getTime() <= Date.now()) {
        await supabase.from(vendorInvitation ? 'platform_tenant_vendor_invitations' : 'platform_tenant_invitations').update({ status: 'expired', updated_at: new Date().toISOString() }).eq('id', invitation.id).eq('status', 'pending')
        return send(response, 410, { error: 'Invitation has expired. Ask the workspace admin to send a new invitation.' })
      }
      const tenantId = invitation.tenant_id
      return withTenantAuthContext(request, tenantId, async () => {
        if (users.some((user) => user.email.toLowerCase() === invitation.email.toLowerCase())) return send(response, 409, { error: 'An account for this email already exists. Sign in and ask the admin to reconcile membership.' })
        const roleId = invitation.role_code === 'vendor' ? 'vendor' : invitation.role_code === 'owner' ? 'owner' : roles.some((role) => role.id === invitation.app_role_id && role.id !== 'owner')
          ? invitation.app_role_id
          : roles.find((role) => role.id === (invitation.role_code === 'admin' ? 'super-admin' : invitation.role_code === 'recruiter' ? 'recruitment-manager' : 'viewer'))?.id || 'viewer'
        const salt = randomBytes(16).toString('hex')
        const passwordHash = (await scrypt(password, salt, 64)).toString('hex')
        const user = { id: randomUUID(), name, email: invitation.email, roleId, isOwner: invitation.role_code === 'owner', isPlatformAdmin: false, reportsToId: null, ...(vendorInvitation ? { vendorPartnerId: invitation.vendor_partner_id, vendorRecordId: invitation.vendor_record_id, vendorRoleCode: vendorInvitation.role_code } : {}), salt, passwordHash, active: true, createdAt: new Date().toISOString() }
        users.push(user)
        try { await persistUsers() } catch {
          users.splice(users.findIndex((item) => item.id === user.id), 1)
          try { await persistUsers() } catch {}
          return send(response, 503, { error: 'Account could not be saved. Please retry.' })
        }
        const { data: accepted, error: acceptError } = vendorInvitation
          ? await supabase.rpc('recruitos_accept_vendor_invitation', { p_invitation_id: invitation.id, p_token_digest: digest, p_app_user_id: user.id, p_email: user.email })
          : await supabase.rpc('recruitos_accept_tenant_invitation', { p_invitation_id: invitation.id, p_token_digest: digest, p_app_user_id: user.id, p_email: user.email })
        if (acceptError || !accepted?.length) {
          users.splice(users.findIndex((item) => item.id === user.id), 1)
          let rollbackOk = false
          try { await persistUsers(); rollbackOk = true } catch {}
          return send(response, acceptError?.code === '23505' ? 409 : 503, { error: rollbackOk ? 'Invitation acceptance failed; account creation was rolled back.' : 'Invitation acceptance failed and account rollback needs administrator recovery.' })
        }
        let auditLogged = true
        try { await persistAuditEvents([auditEvent(user, 'accepted', vendorInvitation ? 'Vendor invitation' : 'Team invitation', invitation.id, ['membership'])]) } catch {
          auditLogged = false
          console.error('Invitation accepted but tenant audit event persistence failed', { tenantId, invitationId: invitation.id })
        }
        if (invitation.invited_by_app_user_id && invitation.invited_by_app_user_id !== user.id) await createTenantNotification(tenantId, invitation.invited_by_app_user_id, 'team', 'Invitation accepted', `${user.name} accepted the ${vendorInvitation ? 'vendor' : 'workspace'} invitation.`, { invitationId: invitation.id, userId: user.id })
        try {
          const sessionToken = await createSession(user)
          return send(response, 201, { tenantId, user: publicUser(user), membership: accepted[0], sessionCreated: true, auditLogged, ...(auditLogged ? {} : { message: 'Invitation accepted. Continue to your workspace.' }) }, { 'Set-Cookie': sessionCookie(sessionToken, sessionTtlMs / 1000) })
        } catch {
          return send(response, 201, { tenantId, user: publicUser(user), membership: accepted[0], sessionCreated: false, auditLogged, message: 'Invitation accepted. Please sign in to continue.' })
        }
      })
    }

    if (url.pathname.startsWith('/api/roles')) {
      const actor = await userForRequest(request)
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
        replaceTenantAuthStateValue('roles', roles.filter((item) => item.id !== role.id), { users: legacyUsers, sessions: legacySessions, roles: legacyRoles, loginAttempts: legacyLoginAttempts })
        await writeStore(rolesFile, roles)
        await persistAuditEvents([auditEvent(actor, 'deleted', 'Role', role.id, ['role_definition'])])
        return send(response, 200, { ok: true })
      }
      return send(response, 404, { error: 'Not found.' })
    }

    if (url.pathname.startsWith('/api/users')) {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!publicUser(actor).permissions.canManageTeam) return send(response, 403, { error: 'Your role cannot manage workspace users.' })
      if (request.method === 'GET' && url.pathname === '/api/users') {
        return send(response, 200, { users: users.map((user) => ({ ...publicUser(user), reportsToId: planFeatureEnabled(request.tenantEntitlements, 'team_hierarchy') ? user.reportsToId || null : null, active: user.active })), roles: roles.map(({ id, name, modules, canEdit }) => ({ id, name, modules, canEdit })) })
      }
      if (request.method === 'POST' && url.pathname === '/api/users') {
        const input = await bodyOf(request)
        const name = String(input.name || '').trim().slice(0, 100)
        const email = String(input.email || '').trim().toLowerCase().slice(0, 254)
        const password = String(input.password || '')
        const roleId = String(input.roleId || '')
        const reportsToId = input.reportsToId ? String(input.reportsToId) : null
        if (reportsToId && !planFeatureEnabled(request.tenantEntitlements, 'team_hierarchy')) return send(response, 402, { error: 'Team hierarchy is not included in the current plan.' })
        const seatLimit = request.tenantEntitlements?.seatLimit
        const activeSeatCount = users.filter((member) => member.active !== false).length
        if (Number.isInteger(seatLimit) && seatLimit > 0 && activeSeatCount >= seatLimit) return send(response, 402, { error: 'The workspace has reached its plan seat limit. Upgrade the plan to add another member.' })
        if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 12 || password.length > 256 || !roles.some((role) => role.id === roleId) || roleId === 'owner' || !validManager(reportsToId)) {
          return send(response, 400, { error: 'Enter a name, valid email, 12-character password, and valid role.' })
        }
        if (users.some((user) => user.email === email)) return send(response, 409, { error: 'That email already has an account.' })
        const salt = randomBytes(16).toString('hex')
        const passwordHash = (await scrypt(password, salt, 64)).toString('hex')
        const user = { id: randomUUID(), name, email, roleId, reportsToId, isOwner: false, salt, passwordHash, active: true, createdAt: new Date().toISOString() }
        users.push(user)
        await persistUsers()
        const membershipSync = await syncPlatformTenantMembership(user, 'active')
        if (!membershipSync.ok) {
          replaceTenantAuthStateValue('users', users.filter((item) => item.id !== user.id), { users: legacyUsers, sessions: legacySessions, roles: legacyRoles, loginAttempts: legacyLoginAttempts })
          try { await persistUsers() } catch {}
          return send(response, 503, { error: 'Team member was not created because tenant membership could not be synchronized. The local user write was rolled back.' })
        }
        await persistAuditEvents([auditEvent(actor, 'created', 'User', user.id, ['name', 'email', 'roleId', 'reportsToId'])])
        const tenantId = currentTenantId()
        for (const recipient of users.filter((member) => member.id !== user.id && publicUser(member).permissions.canManageTeam && member.active !== false)) {
          await createTenantNotification(tenantId, recipient.id, 'team', 'New team member added', `${user.name} was added to the workspace.`, { userId: user.id })
        }
        return send(response, 201, { user: { ...publicUser(user), active: true } })
      }
      const match = url.pathname.match(/^\/api\/users\/([\w-]+)$/)
      if (match && request.method === 'PATCH') {
        const target = users.find((user) => user.id === match[1])
        if (!target) return send(response, 404, { error: 'User not found.' })
        const previous = { roleId: target.roleId, reportsToId: target.reportsToId || null, active: target.active }
        const previousUserSnapshot = { ...target }
        const input = await bodyOf(request)
        if (input.roleId !== undefined) {
          if (!roles.some((role) => role.id === input.roleId)) return send(response, 400, { error: 'Choose a valid role.' })
          if (target.isOwner && input.roleId !== 'owner') return send(response, 400, { error: 'The workspace owner cannot be assigned another role.' })
          if (!target.isOwner && input.roleId === 'owner') return send(response, 400, { error: 'The owner role is reserved for the workspace owner.' })
          target.roleId = input.roleId
        }
        if (input.reportsToId !== undefined) {
          const reportsToId = input.reportsToId ? String(input.reportsToId) : null
          if (reportsToId && reportsToId !== (target.reportsToId || null) && !planFeatureEnabled(request.tenantEntitlements, 'team_hierarchy')) return send(response, 402, { error: 'Team hierarchy is not included in the current plan.' })
          if (!validManager(reportsToId, target.id)) return send(response, 400, { error: 'Choose a manager without creating a reporting loop.' })
          if (target.isOwner && reportsToId) return send(response, 400, { error: 'The workspace owner cannot report to another member.' })
          target.reportsToId = reportsToId
        }
        if (input.active !== undefined) {
          if (target.id === actor.id && input.active === false) return send(response, 400, { error: 'You cannot deactivate your own account.' })
          if (target.isOwner && input.active === false) return send(response, 400, { error: 'The workspace owner cannot be deactivated.' })
          target.active = Boolean(input.active)
          if (!target.active && await revokeUserSessions(target.id)) await persistSessions()
        }
        await persistUsers()
        const membershipSync = await syncPlatformTenantMembership(target, target.active ? 'active' : 'disabled')
        if (!membershipSync.ok) {
          Object.assign(target, previousUserSnapshot)
          try { await persistUsers() } catch {}
          return send(response, 503, { error: 'Member changes were not applied because tenant membership could not be synchronized. User data was rolled back.' })
        }
        const changedFields = ['roleId', 'reportsToId', 'active'].filter((field) => previous[field] !== (field === 'reportsToId' ? target[field] || null : target[field]))
        if (changedFields.length) await persistAuditEvents([auditEvent(actor, 'updated', 'User', target.id, changedFields)])
        if (changedFields.length && target.active !== false) await createTenantNotification(currentTenantId(), target.id, 'team', 'Your workspace access changed', 'Your role or account status was updated by a workspace administrator.', { changedFields })
        return send(response, 200, { user: { ...publicUser(target), active: target.active } })
      }
      if (match && request.method === 'DELETE') {
        const target = users.find((user) => user.id === match[1])
        if (!target) return send(response, 404, { error: 'User not found.' })
        if (target.id === actor.id) return send(response, 400, { error: 'You cannot remove your own account.' })
        if (target.isOwner) return send(response, 400, { error: 'The workspace owner cannot be removed.' })
        if (users.some((user) => user.reportsToId === target.id)) return send(response, 400, { error: 'Reassign this member’s direct reports before removing them.' })
        const membershipSync = await syncPlatformTenantMembership(target, 'disabled')
        if (!membershipSync.ok) return send(response, 503, { error: 'Member could not be removed because tenant membership could not be synchronized.' })
        replaceTenantAuthStateValue('users', users.filter((user) => user.id !== target.id), { users: legacyUsers, sessions: legacySessions, roles: legacyRoles, loginAttempts: legacyLoginAttempts })
        if (await revokeUserSessions(target.id)) await persistSessions()
        try {
          await persistUsers()
        } catch (error) {
          users.push(target)
          await syncPlatformTenantMembership(target, 'active').catch(() => {})
          try { await persistUsers() } catch {}
          throw error
        }
        await persistAuditEvents([auditEvent(actor, 'deleted', 'User', target.id, ['user_account'])])
        return send(response, 200, { ok: true })
      }
      return send(response, 404, { error: 'Not found.' })
    }

    if (url.pathname === '/api/backup' || url.pathname === '/api/backup/restore') {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!actor.isOwner) return send(response, 403, { error: 'Only the workspace owner can manage backups.' })
      if (request.method === 'GET' && url.pathname === '/api/backup') {
        await persistAuditEvents([auditEvent(actor, 'exported', 'Workspace backup', 'main', ['workspace', 'documents', 'settings', 'roles', 'audit_history', 'user_directory'])])
        return send(response, 200, { backup: await backupSnapshot() })
      }
      if (request.method === 'POST' && url.pathname === '/api/backup/restore') {
        const input = await bodyOf(request, 50_000_000)
        if (!validBackupPayload(input.backup)) return send(response, 400, { error: 'This backup is invalid, incomplete, or incompatible with the current workspace.' })
        const backupData = input.backup.workspace.workspaceData || {}
        if (!planFeatureEnabled(request.tenantEntitlements, 'vendor_management') && (backupData.Vendors?.length || input.backup.documents.some((document) => document.type === 'Vendor Agreement' || document.relatedRecordType === 'Vendors'))) return send(response, 402, { error: 'Backup contains vendor-management data not included in the current plan.' })
        if (!planFeatureEnabled(request.tenantEntitlements, 'advanced_finance') && ((backupData.Invoices?.length || backupData.Collections?.length) || input.backup.documents.some((document) => document.type === 'Invoice' || ['Invoices','Collections'].includes(document.relatedRecordType)))) return send(response, 402, { error: 'Backup contains advanced-finance data not included in the current plan.' })
        const storageLimit = request.tenantEntitlements?.storageLimitBytes
        if (Number.isFinite(Number(storageLimit)) && Number(storageLimit) > 0 && documentsStorageBytes(input.backup.documents) > storageLimit) return send(response, 402, { error: 'Backup restore exceeds workspace storage quota. Upgrade the plan or remove files from the backup.' })
        const previous = { workspace: await readStore(workspaceFile), documents: await readStore(documentsFile), roles, settings: await readStore(settingsFile) }
        const restoredRoles = input.backup.roles.map((role) => role.id === 'owner' ? { ...role, modules: allModules, canEdit: true, canManageTeam: true } : role)
        try {
          await writeStore(workspaceFile, input.backup.workspace)
          const restoredDocuments = await secureDocumentList(input.backup.documents)
          await writeStore(documentsFile, restoredDocuments)
          replaceTenantAuthStateValue('roles', restoredRoles, { users: legacyUsers, sessions: legacySessions, roles: legacyRoles, loginAttempts: legacyLoginAttempts })
          await writeStore(rolesFile, roles)
          if (input.backup.settings) await writeStore(settingsFile, input.backup.settings)
        } catch (error) {
          replaceTenantAuthStateValue('roles', previous.roles, { users: legacyUsers, sessions: legacySessions, roles: legacyRoles, loginAttempts: legacyLoginAttempts })
          await Promise.allSettled([restoreStore(workspaceFile, previous.workspace), restoreStore(documentsFile, previous.documents), writeStore(rolesFile, previous.roles), restoreStore(settingsFile, previous.settings)])
          throw error
        }
        await deleteRemovedDocumentFiles(previous.documents || [], await readStore(documentsFile) || [])
        await persistAuditEvents([auditEvent(actor, 'restored', 'Workspace', 'main', ['workspace', 'documents', 'role_definitions'])])
        return send(response, 200, { ok: true, restoredAt: new Date().toISOString() })
      }
      return send(response, 404, { error: 'Not found.' })
    }

    if (url.pathname === '/api/settings') {
      const actor = await userForRequest(request)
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
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!roleCan(actor, 'AI Assistant')) return send(response, 403, { error: 'Ask the workspace owner to enable AI Assistant for your role.' })
      if (request.method === 'GET' && url.pathname === '/api/ai/models') {
        const models = []
        const openAiKey = process.env.RECRUITOS_OPENAI_API_KEY?.trim()
        if (openAiKey) {
          const configured = String(process.env.RECRUITOS_OPENAI_MODELS || process.env.RECRUITOS_OPENAI_MODEL || 'gpt-4.1-mini').split(',').map(value => value.trim()).filter(Boolean)
          models.push(...configured.map(model => 'openai:' + model))
        }
        let localUnavailable = false
        try {
          const responseFromModel = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(4_000) })
          if (responseFromModel.ok) {
            const result = await responseFromModel.json()
            models.push(...(Array.isArray(result.models) ? result.models : []).map(model => model.name).filter(Boolean))
          } else localUnavailable = true
        } catch { localUnavailable = true }
        return send(response, 200, { models: [...new Set(models)], providers: { openai: Boolean(openAiKey), ollama: !localUnavailable }, localUnavailable })
      }
      if (request.method === 'POST' && url.pathname === '/api/ai/generate') {
        const input = await bodyOf(request, 300_000)
        const model = typeof input.model === 'string' ? input.model : ''
        const task = ['match', 'jd', 'cv', 'email', 'interview', 'extract'].includes(input.task) ? input.task : ''
        const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : ''
        if (!model || model.length > 200 || !task || !prompt || prompt.length > 250_000) return send(response, 400, { error: 'Choose a model and task, and provide a prompt within the size limit.' })
        const tenantId = currentTenantId()
        const aiCreditCost = ({ match: 3, cv: 2, jd: 1, email: 1, interview: 3, extract: 2 })[task]
        let creditReservationId = null
        let creditsRemaining = null
        if (tenantId && cloudPersistenceEnabled && supabase) {
          const { data: reservation, error: creditError } = await supabase.rpc('recruitos_consume_ai_credits', {
            p_tenant_id: tenantId, p_app_user_id: actor.id, p_credit_cost: aiCreditCost, p_task: task, p_model: model,
          })
          if (creditError) return send(response, 503, { error: 'AI credit reservation could not be completed. Retry later.' })
          const creditResult = reservation?.[0]
          if (!creditResult?.ok) return send(response, 402, { error: creditResult?.error_code === 'credits_exhausted' ? 'Monthly AI credits are exhausted. Upgrade the plan or wait for the next billing period.' : 'AI usage is not available for this workspace subscription.' })
          creditReservationId = creditResult.reservation_id
          creditsRemaining = creditResult.remaining
        }
        try {
          if (model.startsWith('openai:')) {
            const openAiKey = process.env.RECRUITOS_OPENAI_API_KEY?.trim()
            if (!openAiKey) { await refundAiReservation(tenantId, creditReservationId, actor.id); return send(response, 503, { error: 'OpenAI provider is not configured on the server.' }) }
            const openAiModel = model.slice('openai:'.length).trim()
            if (!openAiModel || openAiModel.length > 200) { await refundAiReservation(tenantId, creditReservationId, actor.id); return send(response, 400, { error: 'Invalid OpenAI model selection.' }) }
            const generated = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + openAiKey, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(120_000), body: JSON.stringify({ model: openAiModel, messages: [{ role: 'user', content: prompt }], stream: false }) })
            if (!generated.ok) { await refundAiReservation(tenantId, creditReservationId, actor.id); return send(response, 502, { error: 'The configured OpenAI model could not generate a response.' }) }
            const result = await generated.json()
            const generatedAt = new Date().toISOString()
            const content = String(result.choices?.[0]?.message?.content || '')
            await persistAuditEvents([auditEvent(actor, 'generated', 'AI draft', task, ['task', 'model', 'provider'])])
            return send(response, 200, { content, model, task, generatedAt, creditsUsed: tenantId ? aiCreditCost : 0, creditsRemaining })
          }
          const modelListResponse = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(4_000) })
          if (!modelListResponse.ok) { await refundAiReservation(tenantId, creditReservationId, actor.id); return send(response, 503, { error: 'Local AI service is not responding. Start Ollama on this device.' }) }
          const modelList = await modelListResponse.json()
          const availableModels = (Array.isArray(modelList.models) ? modelList.models : []).map((item) => item.name)
          if (!availableModels.includes(model)) { await refundAiReservation(tenantId, creditReservationId, actor.id); return send(response, 400, { error: 'That model is not installed in local Ollama.' }) }
          const generated = await fetch('http://127.0.0.1:11434/api/chat', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(120_000),
            body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], stream: false }),
          })
          if (!generated.ok) { await refundAiReservation(tenantId, creditReservationId, actor.id); return send(response, 502, { error: 'The local model could not generate a response.' }) }
          const result = await generated.json()
          const generatedAt = new Date().toISOString()
          await persistAuditEvents([auditEvent(actor, 'generated', 'AI draft', task, ['task', 'model', 'local_only'])])
          return send(response, 200, { content: String(result.message?.content || ''), model, task, generatedAt, creditsUsed: tenantId ? aiCreditCost : 0, creditsRemaining })
        } catch (error) {
          await refundAiReservation(tenantId, creditReservationId, actor.id).catch(() => {})
          const providerIsOpenAI = model.startsWith('openai:')
          return send(response, error.name === 'TimeoutError' ? 504 : 503, { error: error.name === 'TimeoutError' ? (providerIsOpenAI ? 'The cloud AI provider timed out. Try a shorter prompt or another model.' : 'The local model took too long. Try a smaller model or shorter prompt.') : (providerIsOpenAI ? 'The configured OpenAI provider is unavailable.' : 'Local Ollama is unavailable. No remote AI service was contacted.') })
        }
      }
      return send(response, 404, { error: 'AI endpoint not found.' })
    }

    if (request.method === 'POST' && url.pathname === '/api/interviews/reminder') {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!publicUser(actor).permissions.canEdit) return send(response, 403, { error: 'This role cannot send interview reminders.' })
      if (!process.env.RESEND_API_KEY || !process.env.RECRUITOS_EMAIL_FROM) return send(response, 503, { error: 'Interview email reminders are not configured.' })
      const input = await bodyOf(request, 8_000)
      const interviewId = String(input.interviewId || '')
      const workspace = await readStore(workspaceFile) || {}
      const interview = (workspace.interviews || []).find(item => String(item.id) === interviewId)
      if (!interview) return send(response, 404, { error: 'Interview record not found.' })
      if (!['Scheduled','Awaiting Feedback'].includes(interview.status)) return send(response, 409, { error: 'Only scheduled interviews can receive reminders.' })
      const candidate = (workspace.candidates || []).find(person => String(person.id) === String(interview.candidateId)) || (workspace.candidates || []).find(person => person.name === interview.candidate)
      const email = String(candidate?.email || '').trim()
      if (!/^\S+@\S+\.\S+$/.test(email)) return send(response, 400, { error: 'The linked candidate does not have a valid email address.' })
      if (candidate?.consentStatus === 'Withdrawn') return send(response, 403, { error: 'Candidate consent is withdrawn; email reminder is blocked.' })
      const appName = process.env.RECRUITOS_EMAIL_BRAND || 'RecruitOS'
      const safe = value => String(value || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
      const dateLabel = interview.date ? new Date(interview.date + 'T00:00:00').toLocaleDateString('en-IN',{dateStyle:'full',timeZone:'Asia/Kolkata'}) : 'Date to be confirmed'
      const timeLabel = interview.time || 'Time to be confirmed'
      const role = interview.role || 'the role'
      let meetingUrl = ''
      try { const parsedMeetingUrl = new URL(String(interview.meetingLink || '')); if (['http:','https:'].includes(parsedMeetingUrl.protocol)) meetingUrl = parsedMeetingUrl.href } catch {}
      const details = [
        'Interview reminder',
        '',
        'Hello ' + (candidate?.name || interview.candidate || 'Candidate') + ',',
        '',
        'This is a reminder for your interview for ' + role + (interview.client ? ' with ' + interview.client : '') + '.',
        'Date: ' + dateLabel,
        'Time: ' + timeLabel + ' (India time)',
        'Type: ' + (interview.type || 'Interview'),
        interview.interviewer ? 'Interviewer: ' + interview.interviewer : '',
        meetingUrl ? 'Meeting link: ' + meetingUrl : '',
        '',
        'If you need to reschedule, please reply to this email.',
        'Regards, ' + appName,
      ].filter(Boolean).join('\n')
      const html = '<div style="font-family:Arial,sans-serif;line-height:1.6"><h2>Interview reminder</h2><p>Hello ' + safe(candidate?.name || interview.candidate) + ',</p><p>This is a reminder for your interview for <strong>' + safe(role) + '</strong>' + (interview.client ? ' with ' + safe(interview.client) : '') + '.</p><ul><li><strong>Date:</strong> ' + safe(dateLabel) + '</li><li><strong>Time:</strong> ' + safe(timeLabel) + ' (India time)</li><li><strong>Type:</strong> ' + safe(interview.type || 'Interview') + '</li>' + (interview.interviewer ? '<li><strong>Interviewer:</strong> ' + safe(interview.interviewer) + '</li>' : '') + (meetingUrl ? '<li><strong>Meeting link:</strong> <a href="' + safe(meetingUrl) + '">' + safe(meetingUrl) + '</a></li>' : '') + '</ul><p>If you need to reschedule, please reply to this email.</p><p>Regards,<br>' + safe(appName) + '</p></div>'
      const responseFromMail = await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:process.env.RECRUITOS_EMAIL_FROM,to:[email],subject:'Interview reminder — '+role,html,text:details}),signal:AbortSignal.timeout(10000)})
      if (!responseFromMail.ok) return send(response, 502, { error: 'Interview reminder email could not be delivered.' })
      const at = new Date().toISOString()
      await queueWrite('workspace', async () => {
        const current = await readStore(workspaceFile) || {}
        await writeStore(workspaceFile, { ...current, interviews: (current.interviews || []).map(item => String(item.id) === interviewId ? { ...item, reminderSentAt: at, reminderSentBy: actor.id } : item) })
      })
      await persistAuditEvents([auditEvent(actor, 'sent', 'Interview reminder', interviewId, ['recipient','interview_date','interview_time'])])
      return send(response, 200, { ok: true, sentAt: at, recipient: email })
    }

    if (url.pathname === '/api/workspace' || url.pathname.startsWith('/api/documents')) {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      const tenantId = currentTenantId()
      if (url.pathname === '/api/workspace' && request.method === 'GET') {
        return send(response, 200, { workspace: workspaceVisibleTo(await readStore(workspaceFile), actor, request.tenantEntitlements) })
      }
      if (url.pathname === '/api/workspace' && request.method === 'PUT') {
        const input = await bodyOf(request, 10_000_000)
        if (!input.workspace || typeof input.workspace !== 'object' || Array.isArray(input.workspace)) return send(response, 400, { error: 'Workspace data is invalid.' })
        let denied = false
        let financeError = ''
        let planLimitError = ''
        let auditEvents = []
        let changedVendorRecords = []
        await queueWrite('workspace', async () => {
          const current = await readStore(workspaceFile)
          const merged = mergeWorkspaceForRole(input.workspace, current, actor, request.tenantEntitlements)
          if (!merged) { denied = true; return }
          const currentActiveJobs = activeRequirementCount(current?.requirements)
          const nextActiveJobs = activeRequirementCount(merged.requirements)
          const activeJobLimit = request.tenantEntitlements?.activeJobLimit
          if (Number.isInteger(activeJobLimit) && activeJobLimit > 0 && nextActiveJobs > activeJobLimit && nextActiveJobs > currentActiveJobs) {
            planLimitError = 'The workspace has reached its active-job limit. Upgrade the plan or close existing jobs before adding more.'
            return
          }
          const currentCandidates = Array.isArray(current?.candidates) ? current.candidates.length : 0
          const nextCandidates = Array.isArray(merged.candidates) ? merged.candidates.length : 0
          const candidateLimit = request.tenantEntitlements?.candidateLimit
          if (Number.isInteger(candidateLimit) && candidateLimit > 0 && nextCandidates > candidateLimit && nextCandidates > currentCandidates) {
            planLimitError = 'The workspace has reached its candidate limit. Upgrade the plan or remove duplicates before adding more.'
            return
          }
          const previousVendors = new Map((current?.workspaceData?.Vendors || []).map((vendor) => [String(vendor.id), vendor]))
          changedVendorRecords = (merged.workspaceData?.Vendors || []).filter((vendor) => {
            const previous = previousVendors.get(String(vendor.id))
            return previous && previous.status !== vendor.status
          })
          if (changedVendorRecords.length && !publicUser(actor).permissions.canManageTeam) {
            denied = true
            return
          }
          financeError = validateFinanceWorkspace(merged, current)
          if (financeError) return
          await writeStore(workspaceFile, merged)
          auditEvents = workspaceAuditDiff(current, merged, actor)
        })
        if (denied) return send(response, 403, { error: 'This role cannot modify workspace records or initialize the workspace.' })
        if (planLimitError) return send(response, 402, { error: planLimitError })
        if (financeError) return send(response, 400, { error: financeError })
        if (changedVendorRecords.length && tenantId && cloudPersistenceEnabled && supabase) {
          for (const vendor of changedVendorRecords) {
            const vendorRecordId = String(vendor.id)
            const nextPartnerStatus = vendor.status === 'Active' ? 'active' : vendor.status === 'Removed' ? 'removed' : 'suspended'
            const { data: partner, error: partnerLookupError } = await supabase.from('platform_tenant_vendor_partners')
              .select('id,status').eq('tenant_id', tenantId).eq('vendor_record_id', vendorRecordId).maybeSingle()
            if (partnerLookupError) return send(response, 503, { error: 'Vendor status was saved, but its access state could not be synchronized. Vendor API access remains blocked by the agency record status.' })
            if (!partner || partner.status === nextPartnerStatus) continue
            const { data: vendorMembers, error: memberLookupError } = await supabase.from('platform_tenant_vendor_members')
              .select('app_user_id').eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id)
            if (memberLookupError) return send(response, 503, { error: 'Vendor status was saved, but vendor memberships could not be loaded.' })
            const { error: partnerUpdateError } = await supabase.from('platform_tenant_vendor_partners')
              .update({ status: nextPartnerStatus, updated_at: new Date().toISOString() }).eq('tenant_id', tenantId).eq('id', partner.id)
            if (partnerUpdateError) return send(response, 503, { error: 'Vendor status was saved, but partner access could not be synchronized.' })
            const memberStatus = nextPartnerStatus === 'active' ? 'active' : 'disabled'
            const { error: vendorMemberUpdateError } = await supabase.from('platform_tenant_vendor_members')
              .update({ status: memberStatus, updated_at: new Date().toISOString() }).eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id)
            if (vendorMemberUpdateError) return send(response, 503, { error: 'Vendor partner status was updated, but member access could not be synchronized.' })
            const appUserIds = (vendorMembers || []).map((member) => member.app_user_id).filter(Boolean)
            if (appUserIds.length) {
              const { error: tenantMembershipError } = await supabase.from('platform_tenant_memberships')
                .update({ status: memberStatus, updated_at: new Date().toISOString() }).eq('tenant_id', tenantId).eq('role_code', 'vendor').in('app_user_id', appUserIds)
              if (tenantMembershipError) return send(response, 503, { error: 'Vendor partner status was updated, but tenant memberships could not be synchronized.' })
              if (memberStatus === 'disabled') {
                for (const appUserId of appUserIds) {
                  const { error: revokeError } = await supabase.rpc('recruitos_revoke_tenant_user_sessions', { p_tenant_id: tenantId, p_app_user_id: appUserId })
                  if (revokeError) return send(response, 503, { error: 'Vendor access was blocked, but one or more durable sessions could not be revoked.' })
                }
              }
            }
            await persistAuditEvents([auditEvent(actor, nextPartnerStatus === 'active' ? 'reactivated' : 'suspended', 'Vendor partner', vendorRecordId, ['status'])])
          }
        }
        await persistAuditEvents(auditEvents)
        return send(response, 200, { ok: true })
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
        return send(response, 200, { documents: (documents || []).filter((document) => documentAllowed(document, actor, 'read', request.tenantEntitlements) && (!actor.vendorRecordId || (document.relatedRecordType === 'Vendors' && String(document.relatedRecordId) === String(actor.vendorRecordId)))), initialized: documents !== null })
      }
      if (url.pathname === '/api/documents' && request.method === 'PUT') {
        if (!publicUser(actor).permissions.canEdit) return send(response, 403, { error: 'This role has read-only access.' })
        const input = await bodyOf(request, 24_000_000)
        if (!Array.isArray(input.documents)) return send(response, 400, { error: 'Document list is invalid.' })
        let auditEvents = []
        let storageExceeded = false
        await queueWrite('documents', async () => {
          const current = await readStore(documentsFile)
          const storageLimit = request.tenantEntitlements?.storageLimitBytes
          if (current === null) {
            const rawAllowed = input.documents.filter((document) => documentAllowed(document, actor, 'write', request.tenantEntitlements)).map((document) => preserveCandidateRetentionFields(document, null, actor))
            if (Number.isFinite(Number(storageLimit)) && Number(storageLimit) > 0 && documentsStorageBytes(rawAllowed) > storageLimit) { storageExceeded = true; return }
            const allowed = await Promise.all(rawAllowed.map(async (document) => protectDocumentFile(document)))
            await writeStore(documentsFile, allowed)
            auditEvents = documentAuditDiff([], allowed, actor)
          } else {
            const preserved = current.filter((document) => !documentAllowed(document, actor, 'write', request.tenantEntitlements) || (document.type === 'Candidate CV' && !actor.isOwner))
            const existingById = new Map(current.filter((document) => document?.id != null).map((document) => [String(document.id), document]))
            const rawAllowed = input.documents.filter((document) => documentAllowed(document, actor, 'write', request.tenantEntitlements)).map((document) => {
              const existing = existingById.get(String(document.id))
              const safe = preserveCandidateRetentionFields(document, existing, actor)
              if (safe.fileSize == null && existing?.fileSize != null) safe.fileSize = existing.fileSize
              return safe
            })
            const rawIds = new Set(rawAllowed.filter((document) => document?.id != null).map((document) => String(document.id)))
            const retained = preserved.filter((document) => !documentAllowed(document, actor, 'write', request.tenantEntitlements) || !rawIds.has(String(document.id)))
            if (Number.isFinite(Number(storageLimit)) && Number(storageLimit) > 0 && documentsStorageBytes([...rawAllowed, ...retained]) > storageLimit) { storageExceeded = true; return }
            const allowed = await Promise.all(rawAllowed.map(async (document) => {
              const existing = existingById.get(String(document.id))
              return protectDocumentFile(document, existing)
            }))
            const allowedIds = new Set(allowed.filter((document) => document?.id != null).map((document) => String(document.id)))
            const nextDocuments = [...allowed, ...retained]
            await writeStore(documentsFile, nextDocuments)
            await deleteRemovedDocumentFiles(current, nextDocuments)
            auditEvents = documentAuditDiff(current, nextDocuments, actor)
          }
        })
        if (storageExceeded) return send(response, 402, { error: 'Workspace storage quota exceeded. Upgrade the plan or remove unused files.' })
        await persistAuditEvents(auditEvents)
        return send(response, 200, { ok: true })
      }
      if (url.pathname === '/api/documents' && request.method === 'POST') {
        if (!publicUser(actor).permissions.canEdit) return send(response, 403, { error: 'This role has read-only access.' })
        const input = await bodyOf(request, 24_000_000)
        const document = input.document
        if (!document || (typeof document.id !== 'string' && typeof document.id !== 'number') || typeof document.title !== 'string') return send(response, 400, { error: 'Document record is invalid.' })
        if (!documentAllowed(document, actor, 'write', request.tenantEntitlements)) return send(response, 403, { error: 'This role cannot manage this document type.' })
        if (typeof document.fileData === 'string' && document.fileData.length > 22_000_000) return send(response, 413, { error: 'Uploaded file exceeds the 15 MB limit.' })
        let auditEvents = []
        let deniedRetention = false
        let storageExceeded = false
        await queueWrite('documents', async () => {
          const current = await readStore(documentsFile) || []
          const existing = current.find((item) => String(item.id) === String(document.id))
          if (document.type === 'Candidate CV' && !actor.isOwner && candidateRetentionFields.some((field) => JSON.stringify(existing?.[field] ?? null) !== JSON.stringify(document[field] ?? null))) {
            deniedRetention = true
            return
          }
          const safeInput = preserveCandidateRetentionFields(document, existing, actor)
          if (safeInput.fileSize == null && existing?.fileSize != null) safeInput.fileSize = existing.fileSize
          const nextRaw = [safeInput, ...current.filter((item) => String(item.id) !== String(document.id))]
          const storageLimit = request.tenantEntitlements?.storageLimitBytes
          if (Number.isFinite(Number(storageLimit)) && Number(storageLimit) > 0 && documentsStorageBytes(nextRaw) > storageLimit) { storageExceeded = true; return }
          const safeDocument = await protectDocumentFile(safeInput, existing)
          const next = [safeDocument, ...current.filter((item) => String(item.id) !== String(document.id))]
          await writeStore(documentsFile, next)
          await deleteRemovedDocumentFiles(current, next)
          auditEvents = documentAuditDiff(current, next, actor)
        })
        if (deniedRetention) return send(response, 403, { error: 'Only the workspace owner can update candidate CV retention reviews.' })
        if (storageExceeded) return send(response, 402, { error: 'Workspace storage quota exceeded. Upgrade the plan or remove unused files.' })
        await persistAuditEvents(auditEvents)
        return send(response, 200, { ok: true })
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
          if (!target || target.type !== 'Candidate CV' || !documentAllowed(target, actor, 'write', request.tenantEntitlements)) return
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
          if (!documentAllowed(target, actor, 'write', request.tenantEntitlements)) { denied = true; return }
          if (target.type === 'Candidate CV') {
            if (!actor.isOwner) { denied = true; denialMessage = 'Only the workspace owner can delete candidate CVs.'; return }
            const workspace = await readStore(workspaceFile) || {}
            const candidate = candidateForDocument(target, workspace.candidates || [])
            if (!candidate) { deniedStatus = 409; denialMessage = 'Link this CV to one candidate before deletion.'; return }
            const today = new Date().toISOString().slice(0, 10)
            if (!candidate.retentionUntil) { deniedStatus = 409; denialMessage = 'Set the candidate retention review date before deleting this CV.'; return }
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
      const tenantId = tenantIdFromRequest(request)
      if (!tenantId) {
        const token = cookieOf(request, 'recruitos_session')
        const user = await userForRequest(request)
        if (user && (user.isPlatformAdmin || isPlatformAdminEmail(user.email))) await revokeSession({ token, sessions, digestToken: sessionDigest, persist: persistSessions })
        return send(response, 200, { ok: true, platformAdminSession: true }, { 'Set-Cookie': sessionCookie('', 0) })
      }
      return withTenantAuthContext(request, tenantId, async () => {
        const token = cookieOf(request, 'recruitos_session')
        await revokeSession({ token, sessions, digestToken: sessionDigest, persist: persistSessions, durable: cloudPersistenceEnabled && Boolean(supabase) })
        return send(response, 200, { ok: true, tenantId }, { 'Set-Cookie': sessionCookie('', 0) })
      })
    }
    return send(response, 404, { error: 'Not found.' })
  } catch (error) {
    console.error('RecruitOS API request failed:', error)
    return send(response, error.status || 500, { error: error.status ? error.message : 'Request could not be completed.' })
  }
}

export const tenantAwareApiHandler = createTenantRequestHandler({
  supabase,
  authenticate: userForRequest,
  loadTenantAuthState: async () => ({
    users: await readStore(dataFile) || [],
    roles: await readStore(rolesFile) || defaultRoles,
    sessions: new Map((await readStore(sessionsFile) || []).filter((entry) => Array.isArray(entry) && entry.length === 2)),
    loginAttempts: new Map(),
  }),
  required: process.env.NODE_ENV === 'production' || process.env.RECRUITOS_REQUIRE_TENANT_CONTEXT === 'true',
  handler: coreRequestHandler,
})

export async function handleCloudflareRequest(request) {
  return dispatchNodeHandler(request, tenantAwareApiHandler)
}

// The same route handlers run on Node for local development and on Cloudflare
// Workers through handleCloudflareRequest. Never open a listening socket in Workers.
if (process.env.RECRUITOS_CLOUDFLARE !== 'true') {
  const server = createServer(tenantAwareApiHandler)
  const host = process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'
  server.listen(port, host, () => console.log(`RecruitOS API listening on port ${port}`))
}
))
            return match ? Math.max(max, Number(match[1])) : max
          }, 0)
          const candidateId = randomUUID()
          const recordCode = 'CND-' + year + '-' + String(highest + 1).padStart(4, '0')
          candidate = {
            id: candidateId, recordCode, name: submission.candidate_name, role: requirement?.role || 'Vendor submission',
            email: submission.candidate_email, phone: submission.candidate_phone, location: submission.candidate_location || '',
            experience: String(submission.experience_years || 0) + ' years', skills: [], status: 'Sourced',
            source: 'Vendor', recruiter: '', currentCompany: submission.current_company || '',
            consentStatus: 'Captured', consentDate: submission.consent_recorded_at ? String(submission.consent_recorded_at).slice(0, 10) : today,
            retentionUntil: '', vendorId: partner.vendor_record_id, vendorName: partner.vendor_name,
            ownershipVendorId: ownershipValidUntil ? partner.vendor_record_id : '', ownershipVendorName: ownershipValidUntil ? partner.vendor_name : '',
            ownershipStartDate: ownershipValidUntil ? today : '', ownershipValidUntil: ownershipValidUntil || '',
            ownershipStatus: ownershipValidUntil ? 'Active' : 'Not claimed',
            vendorSubmissionId: submission.id, vendorSubmissionIds: [submission.id],
            submissions: [submissionEntry], activities: [activity], workHistory: [], education: [],
            createdAt: at, updatedAt: at,
          }
          const nextRequirements = (current.requirements || []).map((item) => item.id === requirement?.id && ['Active','In Progress'].includes(item.status) ? { ...item, status: 'Candidates Submitted' } : item)
          await writeStore(workspaceFile, { ...current, candidates: [candidate, ...candidates], requirements: nextRequirements })
        })
        if (duplicateConflict) return send(response, 409, { error: 'This email already belongs to an agency candidate with a different vendor attribution. Reconcile ownership before importing.' })
        if (ownershipConflict) return send(response, 409, { error: 'This candidate already has a submission for this requirement in the agency workspace.' })
        if (!candidate) return send(response, 503, { error: 'Candidate could not be imported into the agency workspace.' })
        const importedAt = new Date().toISOString()
        const { error: linkError } = await supabase.from('platform_tenant_vendor_submissions').update({
          candidate_record_id: String(candidate.id), candidate_imported_at: importedAt, updated_at: importedAt,
        }).eq('tenant_id', tenantId).eq('id', submission.id)
        if (linkError) return send(response, 503, { error: 'Candidate was added to the agency workspace, but the vendor submission link could not be synchronized. Retry import to repair the link.' })
        await persistAuditEvents([auditEvent(actor, 'imported', 'Vendor candidate', submission.id, ['candidate_record_id','candidate_imported_at'])]).catch(() => {})
        return send(response, 200, { ok: true, candidateId: candidate.id, recordCode: candidate.recordCode || '', alreadyImported: Boolean(submission.candidate_record_id) })
      }

      if (vendorSubmissionMessagesMatch && ['GET','POST'].includes(request.method)) {
        const submissionId = vendorSubmissionMessagesMatch[1]
        const { data: submission, error: submissionError } = await supabase.from('platform_tenant_vendor_submissions')
          .select('id,vendor_partner_id').eq('tenant_id', tenantId).eq('id', submissionId).maybeSingle()
        if (submissionError) return send(response, 503, { error: 'Candidate submission could not be loaded.' })
        if (!submission) return send(response, 404, { error: 'Candidate submission not found.' })
        let authorRole = 'agency'
        if (actor.roleId === 'vendor') {
          const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners')
            .select('id').eq('tenant_id', tenantId).eq('vendor_record_id', String(actor.vendorRecordId)).maybeSingle()
          if (partnerError) return send(response, 503, { error: 'Vendor relationship could not be verified.' })
          if (!partner || partner.id !== submission.vendor_partner_id) return send(response, 404, { error: 'Candidate submission not found in your vendor account.' })
          const { data: vendorMember, error: vendorMemberError } = await supabase.from('platform_tenant_vendor_members')
            .select('role_code,status').eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).eq('app_user_id', actor.id).maybeSingle()
          if (vendorMemberError) return send(response, 503, { error: 'Vendor membership could not be verified.' })
          if (!vendorMember || vendorMember.status !== 'active') return send(response, 403, { error: 'Your vendor membership is not active.' })
          if (request.method === 'POST' && vendorMember.role_code === 'vendor_viewer') return send(response, 403, { error: 'Vendor viewer access is read-only and cannot send messages.' })
          authorRole = 'vendor'
        } else if (!publicUser(actor).permissions.canManageTeam) {
          return send(response, 403, { error: 'Only the submitting vendor and agency owners/admins can access this conversation.' })
        }
        if (request.method === 'GET') {
          const { data, error } = await supabase.from('platform_tenant_vendor_submission_messages')
            .select('id,author_role,message,created_at').eq('tenant_id', tenantId).eq('submission_id', submission.id).eq('vendor_partner_id', submission.vendor_partner_id)
            .order('created_at', { ascending: true }).limit(200)
          if (error) return send(response, 503, { error: 'Submission messages could not be loaded. Apply the vendor messaging migration first.' })
          return send(response, 200, { messages: data || [] })
        }
        const input = await bodyOf(request, 6_000)
        const message = String(input.message || '').trim()
        if (!message || message.length > 2000) return send(response, 400, { error: 'Message must contain between 1 and 2,000 characters.' })
        const { data, error } = await supabase.from('platform_tenant_vendor_submission_messages').insert({
          tenant_id: tenantId, submission_id: submission.id, vendor_partner_id: submission.vendor_partner_id,
          author_app_user_id: actor.id, author_role: authorRole, message,
        }).select('id,author_role,message,created_at').single()
        if (error) return send(response, 503, { error: 'Submission message could not be saved. Apply the vendor messaging migration first.' })
        if (authorRole === 'vendor') {
          for (const recipient of users.filter((memberUser) => memberUser.id !== actor.id && memberUser.active !== false && publicUser(memberUser).permissions.canManageTeam)) {
            await createTenantNotification(tenantId, recipient.id, 'vendor', 'Vendor sent a candidate update', 'A vendor sent a message about a candidate submission.', { submissionId: submission.id, messageId: data.id })
          }
        } else {
          const { data: members } = await supabase.from('platform_tenant_vendor_members').select('app_user_id')
            .eq('tenant_id', tenantId).eq('vendor_partner_id', submission.vendor_partner_id).eq('status', 'active')
          for (const member of members || []) {
            await createTenantNotification(tenantId, member.app_user_id, 'vendor', 'Agency replied to a candidate submission', 'The agency sent a message about your candidate submission.', { submissionId: submission.id, messageId: data.id })
          }
        }
        await persistAuditEvents([auditEvent(actor, 'messaged', 'Vendor candidate submission', submission.id, ['message'])]).catch(() => {})
        return send(response, 201, { message: data })
      }

      if (vendorSubmissionCvMatch && request.method === 'GET') {
        const { data: submission, error } = await supabase.from('platform_tenant_vendor_submissions')
          .select('id,vendor_partner_id,cv_file_key,cv_file_name,cv_file_mime_type,cv_file_size')
          .eq('tenant_id', tenantId).eq('id', vendorSubmissionCvMatch[1]).maybeSingle()
        if (error) return send(response, 503, { error: 'Candidate CV metadata could not be loaded.' })
        if (!submission || !submission.cv_file_key) return send(response, 404, { error: 'No CV is attached to this candidate submission.' })
        if (actor.roleId === 'vendor') {
          const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners')
            .select('id').eq('tenant_id', tenantId).eq('vendor_record_id', String(actor.vendorRecordId)).maybeSingle()
          if (partnerError) return send(response, 503, { error: 'Vendor relationship could not be verified.' })
          if (!partner || partner.id !== submission.vendor_partner_id) return send(response, 404, { error: 'Candidate submission not found in your vendor account.' })
        } else if (!publicUser(actor).permissions.canManageTeam) {
          return send(response, 403, { error: 'Only the submitting vendor and agency owners/admins can access this CV.' })
        }
        try {
          const dataUrl = await readPrivateFile(submission.cv_file_key, privateDocumentsDirectory, submission.cv_file_mime_type || 'application/octet-stream')
          return send(response, 200, { fileName: submission.cv_file_name || 'candidate-cv', mimeType: submission.cv_file_mime_type || 'application/octet-stream', fileSize: submission.cv_file_size || 0, dataUrl })
        } catch {
          return send(response, 503, { error: 'The encrypted candidate CV could not be retrieved.' })
        }
      }

      if (vendorTeamRoute || vendorTeamInvitationMatch) {
        if (actor.roleId !== 'vendor' || !actor.vendorRecordId) return send(response, 403, { error: 'Only invited vendor users can access vendor team invitations.' })
        const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners')
          .select('id,vendor_name,status').eq('tenant_id', tenantId).eq('vendor_record_id', String(actor.vendorRecordId)).maybeSingle()
        if (partnerError) return send(response, 503, { error: 'Vendor relationship could not be verified.' })
        if (!partner || partner.status !== 'active') return send(response, 403, { error: 'This vendor relationship is not active.' })
        const { data: member, error: memberError } = await supabase.from('platform_tenant_vendor_members')
          .select('id,status,role_code').eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).eq('app_user_id', actor.id).maybeSingle()
        if (memberError) return send(response, 503, { error: 'Vendor membership could not be verified.' })
        if (!member || member.status !== 'active' || member.role_code !== 'vendor_owner') return send(response, 403, { error: 'Only the vendor owner can manage users for this vendor relationship.' })
        if (vendorTeamRoute && request.method === 'GET') {
          await supabase.from('platform_tenant_vendor_invitations').update({ status: 'expired', updated_at: new Date().toISOString() })
            .eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).eq('status', 'pending').lte('expires_at', new Date().toISOString())
          const { data, error } = await supabase.from('platform_tenant_vendor_invitations')
            .select('id,email,role_code,status,expires_at,accepted_at,created_at')
            .eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).order('created_at', { ascending: false }).limit(100)
          if (error) return send(response, 503, { error: 'Vendor team invitations could not be loaded.' })
          return send(response, 200, { invitations: data || [] })
        }
        if (vendorTeamRoute && request.method === 'POST') {
          const input = await bodyOf(request, 8_000)
          const email = String(input.email || '').trim().toLowerCase().slice(0, 254)
          const roleCode = String(input.roleCode || 'vendor_recruiter')
          if (!/^\S+@\S+\.\S+$/.test(email) || !['vendor_recruiter','vendor_viewer'].includes(roleCode)) return send(response, 400, { error: 'Provide a valid email and a recruiter or viewer vendor role.' })
          if (users.some((item) => String(item.email || '').toLowerCase() === email)) return send(response, 409, { error: 'This email already has an account in this agency tenant.' })
          const token = randomBytes(32).toString('base64url')
          const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
          const { data: created, error } = await supabase.rpc('recruitos_create_vendor_invitation', {
            p_tenant_id: tenantId, p_vendor_partner_id: partner.id, p_email: email, p_role_code: roleCode,
            p_token_digest: sessionDigest(token), p_invited_by_app_user_id: actor.id, p_expires_at: expiresAt,
          })
          if (error || !created?.length) return send(response, error?.code === '23505' ? 409 : 503, { error: error?.code === '23505' ? 'A pending invitation already exists for this email.' : 'Vendor team invitation could not be created.' })
          await persistAuditEvents([auditEvent(actor, 'created', 'Vendor team invitation', created[0].invitation_id, ['email','role_code','vendor_partner_id','expires_at'])]).catch(() => {})
          const workspace = await readStore(workspaceFile) || {}
          const emailDelivery = await sendInvitationEmail({ email, tenantName: String(workspace?.workspaceSettings?.workspace || partner.vendor_name || 'RecruitOS Vendor'), roleName: roleCode.replaceAll('_', ' '), token, expiresAt, invitedByName: actor.name })
          return send(response, 201, { invitation: created[0], ...(emailDelivery.sent ? {} : { token }), acceptPath: '/invite/accept', delivery: emailDelivery.sent ? 'email' : 'manual', message: emailDelivery.sent ? 'Vendor team invitation email sent.' : 'Vendor team invitation created. Copy and securely share the token.' })
        }
        if (vendorTeamInvitationMatch && request.method === 'DELETE') {
          const invitationId = vendorTeamInvitationMatch[1]
          const { data, error } = await supabase.from('platform_tenant_vendor_invitations').update({ status: 'revoked', updated_at: new Date().toISOString() })
            .eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).eq('id', invitationId).eq('status', 'pending').select('id,email').maybeSingle()
          if (error) return send(response, 503, { error: 'Vendor team invitation could not be revoked.' })
          if (!data) return send(response, 404, { error: 'Pending vendor team invitation not found.' })
          await persistAuditEvents([auditEvent(actor, 'revoked', 'Vendor team invitation', data.id, ['status'])]).catch(() => {})
          return send(response, 200, { ok: true })
        }
        return send(response, 405, { error: 'Method not allowed.' })
      }

      if (vendorPortalRoute) {
        if (actor.roleId !== 'vendor' || !actor.vendorRecordId) return send(response, 403, { error: 'This endpoint is reserved for an invited vendor account.' })
        const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners')
          .select('id,vendor_record_id,vendor_name,status').eq('tenant_id', tenantId).eq('vendor_record_id', String(actor.vendorRecordId)).maybeSingle()
        if (partnerError) return send(response, 503, { error: 'Vendor relationship could not be verified.' })
        if (!partner || partner.status !== 'active') return send(response, 403, { error: 'This vendor relationship is not active.' })
        const { data: member, error: memberError } = await supabase.from('platform_tenant_vendor_members')
          .select('id,status,role_code').eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).eq('app_user_id', actor.id).maybeSingle()
        if (memberError) return send(response, 503, { error: 'Vendor membership could not be verified.' })
        if (!member || member.status !== 'active') return send(response, 403, { error: 'Your vendor membership is not active.' })
        const workspace = await readStore(workspaceFile) || {}
        const requirements = (workspace.requirements || []).filter((item) => item.vendorShared === true && ['Active','In Progress','Candidates Submitted','Interview','Offer'].includes(item.status))
          .map((item) => ({
            id: String(item.id), recordCode: item.recordCode || '', role: item.role || '', location: item.location || '',
            openings: Math.max(0, Number(item.openings) || 0), priority: item.priority || 'Medium',
            skills: Array.isArray(item.skills) ? item.skills : String(item.skills || '').split(',').map((skill) => skill.trim()).filter(Boolean),
            minExperience: Number(item.minExperience) || 0, maxExperience: Number(item.maxExperience) || 0,
            salaryMin: Number(item.salaryMin) || 0, salaryMax: Number(item.salaryMax) || 0,
            description: item.description || '', dueDate: item.dueDate || '', status: item.status,
          }))
        const { data: submissions, error: submissionsError } = await supabase.from('platform_tenant_vendor_submissions')
          .select('id,requirement_id,candidate_name,candidate_email,candidate_phone,candidate_location,experience_years,current_company,status,review_note,cv_file_name,cv_file_size,created_at,updated_at')
          .eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).order('created_at', { ascending: false }).limit(200)
        if (submissionsError) return send(response, 503, { error: 'Vendor submissions could not be loaded. Apply the vendor submissions migration first.' })
        return send(response, 200, { vendor: { id: partner.vendor_record_id, name: partner.vendor_name, memberRole: member.role_code }, requirements, submissions: submissions || [] })
      }

      if (vendorSubmissionsRoute && request.method === 'POST') {
        if (actor.roleId !== 'vendor' || !actor.vendorRecordId) return send(response, 403, { error: 'Only invited vendor users can submit candidates.' })
        const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners')
          .select('id,status').eq('tenant_id', tenantId).eq('vendor_record_id', String(actor.vendorRecordId)).maybeSingle()
        if (partnerError) return send(response, 503, { error: 'Vendor relationship could not be verified.' })
        if (!partner || partner.status !== 'active') return send(response, 403, { error: 'This vendor relationship is not active.' })
        const { data: member, error: memberError } = await supabase.from('platform_tenant_vendor_members')
          .select('id,status,role_code').eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id).eq('app_user_id', actor.id).maybeSingle()
        if (memberError) return send(response, 503, { error: 'Vendor membership could not be verified.' })
        if (!member || member.status !== 'active') return send(response, 403, { error: 'Your vendor membership is not active.' })
        if (member.role_code === 'vendor_viewer') return send(response, 403, { error: 'Your vendor viewer role is read-only and cannot submit candidates.' })
        const input = await bodyOf(request, 22_000_000)
        const requirementId = String(input.requirementId || '').slice(0, 100)
        const name = String(input.name || '').trim().slice(0, 120)
        const email = String(input.email || '').trim().toLowerCase().slice(0, 254)
        const phone = String(input.phone || '').trim().slice(0, 24)
        const location = String(input.location || '').trim().slice(0, 120)
        const currentCompany = String(input.currentCompany || '').trim().slice(0, 150)
        const notes = String(input.notes || '').trim().slice(0, 1000)
        const cvDataUrl = typeof input.cvDataUrl === 'string' ? input.cvDataUrl : ''
        const cvFileName = String(input.cvFileName || '').replace(/[^\w .()-]/g, '_').trim().slice(0, 180)
        const experienceYears = Number(input.experienceYears)
        if (!requirementId || name.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || !/^[+0-9() .-]{7,24}$/.test(phone) || !Number.isFinite(experienceYears) || experienceYears < 0 || experienceYears > 60 || input.consentConfirmed !== true) {
          return send(response, 400, { error: 'Enter valid candidate details and confirm the candidate has consented to this submission.' })
        }
        const workspace = await readStore(workspaceFile) || {}
        const requirement = (workspace.requirements || []).find((item) => String(item.id) === requirementId && item.vendorShared === true && ['Active','In Progress','Candidates Submitted','Interview','Offer'].includes(item.status))
        if (!requirement) return send(response, 404, { error: 'This requirement is not currently shared with vendors.' })
        const existingAgencyCandidate = (workspace.candidates || []).find((person) => String(person.email || '').trim().toLowerCase() === email)
        if (existingAgencyCandidate) return send(response, 409, { error: 'This candidate already exists in the agency candidate records. Ask the agency team to reconcile ownership instead of submitting a duplicate.' })
        let cvFile = null
        if (cvDataUrl) {
          const cvMatch = /^data:(application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document);base64,([A-Za-z0-9+/]*={0,2})$/.exec(cvDataUrl)
          if (!cvMatch) return send(response, 400, { error: 'Attach a PDF, DOC or DOCX CV file.' })
          const mimeType = cvMatch[1]
          const extension = (cvFileName.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase()
          const allowedExtensions = { 'application/pdf': 'pdf', 'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx' }
          if (extension !== allowedExtensions[mimeType]) return send(response, 400, { error: 'The CV file extension does not match its file type.' })
          const byteLength = Buffer.from(cvMatch[2], 'base64').length
          if (!byteLength || byteLength > 15 * 1024 * 1024) return send(response, 413, { error: 'CV files must be between 1 byte and 15 MB.' })
          try {
            cvFile = await writePrivateFile(cvDataUrl, privateDocumentsDirectory)
          } catch (error) {
            return send(response, error.status || 503, { error: error.message || 'The encrypted CV file could not be stored.' })
          }
          if (cvFile.mimeType !== mimeType) {
            await deletePrivateFile(cvFile.privateFileKey, privateDocumentsDirectory).catch(() => {})
            return send(response, 400, { error: 'The CV file type could not be verified.' })
          }
        }
        const emailDigest = createHash('sha256').update(tenantId + ':' + requirementId + ':' + email).digest('hex')
        const { data: submission, error } = await supabase.from('platform_tenant_vendor_submissions').insert({
          tenant_id: tenantId, vendor_partner_id: partner.id, requirement_id: requirementId,
          candidate_name: name, candidate_email: email, candidate_email_digest: emailDigest,
          candidate_phone: phone, candidate_location: location || null, experience_years: experienceYears,
          current_company: currentCompany || null, notes: notes || null, consent_confirmed: true,
          consent_recorded_at: new Date().toISOString(), submitted_by_app_user_id: actor.id, status: 'submitted',
          cv_file_key: cvFile?.privateFileKey || null, cv_file_name: cvFile ? cvFileName : null,
          cv_file_mime_type: cvFile?.mimeType || null, cv_file_size: cvFile?.fileSize || null,
        }).select('id,requirement_id,candidate_name,candidate_email,candidate_phone,candidate_location,experience_years,current_company,status,cv_file_name,cv_file_size,created_at').single()
        if (error) {
          if (cvFile?.privateFileKey) await deletePrivateFile(cvFile.privateFileKey, privateDocumentsDirectory).catch(() => {})
          return send(response, error.code === '23505' ? 409 : 503, { error: error.code === '23505' ? 'This candidate has already been submitted for this requirement. Duplicate submission is blocked.' : 'Candidate submission could not be saved. Apply the vendor submissions migration first.' })
        }
        await persistAuditEvents([auditEvent(actor, 'submitted', 'Vendor candidate', submission.id, ['requirement_id','candidate_email','consent_confirmed'])]).catch(() => {})
        for (const recipient of users.filter((memberUser) => memberUser.id !== actor.id && memberUser.active !== false && publicUser(memberUser).permissions.canManageTeam)) {
          await createTenantNotification(tenantId, recipient.id, 'vendor', 'Vendor candidate submitted', name + ' was submitted for ' + (requirement.role || 'an open requirement') + '.', { submissionId: submission.id, vendorPartnerId: partner.id })
        }
        return send(response, 201, { submission })
      }

      if (vendorSubmissionsRoute && request.method === 'GET') {
        if (!publicUser(actor).permissions.canManageTeam) return send(response, 403, { error: 'Only agency owners and team admins can review vendor submissions.' })
        const { data, error } = await supabase.from('platform_tenant_vendor_submissions')
          .select('id,vendor_partner_id,requirement_id,candidate_name,candidate_email,candidate_phone,candidate_location,experience_years,current_company,notes,status,review_note,cv_file_name,cv_file_size,created_at,updated_at')
          .eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(500)
        if (error) return send(response, 503, { error: 'Vendor submissions could not be loaded. Apply the vendor submissions migration first.' })
        const partnerIds = [...new Set((data || []).map((item) => item.vendor_partner_id))]
        const { data: partners, error: partnersError } = partnerIds.length
          ? await supabase.from('platform_tenant_vendor_partners').select('id,vendor_name,vendor_record_id').eq('tenant_id', tenantId).in('id', partnerIds)
          : { data: [], error: null }
        if (partnersError) return send(response, 503, { error: 'Vendor partner names could not be loaded.' })
        const names = new Map((partners || []).map((item) => [item.id, item]))
        const agencyWorkspace = await readStore(workspaceFile) || {}
        const requirements = new Map((agencyWorkspace.requirements || []).map((item) => [String(item.id), item]))
        return send(response, 200, { submissions: (data || []).map((item) => ({ ...item, vendor: names.get(item.vendor_partner_id)?.vendor_name || 'Vendor', requirement: requirements.get(String(item.requirement_id))?.role || 'Requirement' })) })
      }

      if (vendorSubmissionMatch && request.method === 'PATCH') {
        if (!publicUser(actor).permissions.canManageTeam) return send(response, 403, { error: 'Only agency owners and team admins can review vendor submissions.' })
        const input = await bodyOf(request, 4_000)
        const status = String(input.status || '')
        const allowedStatuses = ['reviewing','shortlisted','rejected','withdrawn','hired']
        if (!allowedStatuses.includes(status)) return send(response, 400, { error: 'Choose a valid vendor submission status.' })
        const reviewNote = String(input.reviewNote || '').trim().slice(0, 1000)
        const { data, error } = await supabase.from('platform_tenant_vendor_submissions').update({
          status, review_note: reviewNote || null, reviewed_by_app_user_id: actor.id,
          reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        }).eq('tenant_id', tenantId).eq('id', vendorSubmissionMatch[1]).select('id,vendor_partner_id,status').maybeSingle()
        if (error) return send(response, 503, { error: 'Vendor submission status could not be updated.' })
        if (!data) return send(response, 404, { error: 'Vendor submission not found in this agency.' })
        await persistAuditEvents([auditEvent(actor, 'updated', 'Vendor candidate submission', data.id, ['status','review_note'])]).catch(() => {})
        const { data: partner } = await supabase.from('platform_tenant_vendor_partners').select('vendor_name').eq('tenant_id', tenantId).eq('id', data.vendor_partner_id).maybeSingle()
        const { data: vendorMembers } = await supabase.from('platform_tenant_vendor_members').select('app_user_id').eq('tenant_id', tenantId).eq('vendor_partner_id', data.vendor_partner_id).eq('status', 'active')
        const submissionLabel = { reviewing: 'under review', shortlisted: 'shortlisted', rejected: 'not selected', withdrawn: 'withdrawn', hired: 'marked as hired' }[data.status] || data.status
        for (const vendorMember of vendorMembers || []) {
          await createTenantNotification(tenantId, vendorMember.app_user_id, 'vendor', 'Candidate submission updated', 'The agency marked your candidate submission as ' + submissionLabel + '.', { submissionId: data.id, status: data.status })
        }
        return send(response, 200, { ok: true, status: data.status, vendor: partner?.vendor_name || 'Vendor' })
      }
      return send(response, 405, { error: 'Method not allowed.' })
    }

    const vendorApiParts = url.pathname.split('/').filter(Boolean)
    const vendorApiRoute = (vendorApiParts[0] === 'api' && vendorApiParts[1] === 'vendors' && vendorApiParts.length === 4 && vendorApiParts[3] === 'invitations')
    const vendorInvitationRevokeRoute = (vendorApiParts[0] === 'api' && vendorApiParts[1] === 'vendor' && vendorApiParts[2] === 'invitations' && vendorApiParts.length === 4)
    if (vendorApiRoute || vendorInvitationRevokeRoute) {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!publicUser(actor).permissions.canManageTeam) return send(response, 403, { error: 'Only agency owners and team admins can invite vendor partners.' })
      const tenantId = currentTenantId()
      if (!tenantId || !cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Vendor invitations require cloud persistence.' })
      if (vendorApiRoute && request.method === 'POST') {
        const vendorRecordId = vendorApiParts[2]
        const workspace = await readStore(workspaceFile)
        const vendor = (workspace?.workspaceData?.Vendors || []).find((item) => String(item.id) === vendorRecordId)
        if (!vendor) return send(response, 404, { error: 'Vendor record not found in this agency workspace.' })
        if (vendor.status !== 'Active') return send(response, 409, { error: 'Only an active/empanelled vendor can be invited.' })
        const input = await bodyOf(request, 16_000)
        const email = String(input.email || vendor.email || vendor.contactEmail || '').trim().toLowerCase().slice(0,254)
        const roleCode = String(input.roleCode || 'vendor_recruiter')
        if (!/^\S+@\S+\.\S+$/.test(email) || !['vendor_owner','vendor_recruiter','vendor_viewer'].includes(roleCode)) return send(response, 400, { error: 'Provide a valid email and vendor role.' })
        if (users.some((u) => u.email.toLowerCase() === email)) return send(response, 409, { error: 'This email already has an account in the agency workspace. Use vendor membership reconciliation.' })
        const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners').upsert({
          tenant_id: tenantId, vendor_record_id: vendorRecordId, vendor_name: String(vendor.name || vendor.companyName || vendor.vendorName || 'Vendor').slice(0,200),
          contact_email: email, status: 'invited', created_by_app_user_id: actor.id, updated_at: new Date().toISOString(),
        }, { onConflict: 'tenant_id,vendor_record_id' }).select('*').single()
        if (partnerError || !partner) return send(response, 503, { error: 'Vendor partner relationship could not be synchronized. Apply the vendor foundation migration first.' })
        const token = randomBytes(32).toString('base64url')
        const expiresAt = new Date(Date.now() + 7*24*60*60*1000).toISOString()
        const { data: created, error } = await supabase.rpc('recruitos_create_vendor_invitation', {
          p_tenant_id: tenantId, p_vendor_partner_id: partner.id, p_email: email, p_role_code: roleCode,
          p_token_digest: sessionDigest(token), p_invited_by_app_user_id: actor.id, p_expires_at: expiresAt,
        })
        if (error || !created?.length) return send(response, error?.code === '23505' ? 409 : 503, { error: error?.code === '23505' ? 'A pending invitation already exists for this vendor and email.' : 'Vendor invitation could not be created.' })
        await persistAuditEvents([auditEvent(actor,'created','Vendor invitation',created[0].invitation_id,['email','role_code','vendor_partner_id','expires_at'])])
        const emailDelivery = await sendInvitationEmail({ email, tenantName: String(workspace?.workspaceSettings?.workspace || 'RecruitOS Agency'), roleName: roleCode.replaceAll('_',' '), token, expiresAt, invitedByName: actor.name })
        return send(response, 201, { vendorPartner: partner, invitation: created[0], ...(emailDelivery.sent ? {} : { token }), acceptPath: '/invite/accept', delivery: emailDelivery.sent ? 'email' : 'manual', message: emailDelivery.sent ? 'Vendor invitation email sent.' : 'Vendor invitation created. Copy and securely share the token; email delivery is unavailable.' })
      }
      if (vendorApiRoute && request.method === 'GET') {
        const vendorRecordId = vendorApiParts[2]
        const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners').select('id').eq('tenant_id',tenantId).eq('vendor_record_id',vendorRecordId).maybeSingle()
        if (partnerError) return send(response,503,{error:'Vendor partner could not be loaded.'})
        if (!partner) return send(response,404,{error:'Vendor partner relationship not found.'})
        await supabase.from('platform_tenant_vendor_invitations').update({status:'expired',updated_at:new Date().toISOString()}).eq('tenant_id',tenantId).eq('vendor_partner_id',partner.id).eq('status','pending').lte('expires_at',new Date().toISOString())
        const {data,error}=await supabase.from('platform_tenant_vendor_invitations').select('id,email,role_code,status,expires_at,accepted_at,created_at').eq('tenant_id',tenantId).eq('vendor_partner_id',partner.id).order('created_at',{ascending:false}).limit(100)
        if(error)return send(response,503,{error:'Vendor invitations could not be loaded.'})
        return send(response,200,{invitations:data||[]})
      }
      if (vendorInvitationRevokeRoute && request.method === 'DELETE') {
        const invitationId = vendorApiParts[3]
        const {data,error}=await supabase.from('platform_tenant_vendor_invitations').update({status:'revoked',updated_at:new Date().toISOString()}).eq('tenant_id',tenantId).eq('id',invitationId).eq('status','pending').select('id,email').maybeSingle()
        if(error)return send(response,503,{error:'Vendor invitation could not be revoked.'})
        if(!data)return send(response,404,{error:'Pending vendor invitation not found.'})
        await persistAuditEvents([auditEvent(actor,'revoked','Vendor invitation',data.id,['status'])])
        return send(response,200,{ok:true})
      }
      return send(response,405,{error:'Method not allowed.'})
    }

    if ((url.pathname === '/api/team/invitations' || url.pathname.startsWith('/api/team/invitations/')) && url.pathname !== '/api/team/invitations/accept') {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!publicUser(actor).permissions.canManageTeam) return send(response, 403, { error: 'Only workspace owners and team admins can manage invitations.' })
      const tenantId = currentTenantId()
      if (!tenantId || !cloudPersistenceEnabled || !supabase) return send(response, 503, { error: 'Tenant invitations require cloud persistence.' })

      if (request.method === 'GET' && url.pathname === '/api/team/invitations') {
        await supabase.from('platform_tenant_invitations').update({ status: 'expired', updated_at: new Date().toISOString() })
          .eq('tenant_id', tenantId).eq('status', 'pending').lte('expires_at', new Date().toISOString())
        const { data, error } = await supabase.from('platform_tenant_invitations')
          .select('id,email,role_code,app_role_id,status,expires_at,accepted_at,created_at')
          .eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(200)
        if (error) return send(response, 503, { error: 'Invitations could not be loaded.' })
        return send(response, 200, { invitations: data || [] })
      }

      if (request.method === 'POST' && url.pathname === '/api/team/invitations') {
        const input = await bodyOf(request, 16_000)
        const email = String(input.email || '').trim().toLowerCase().slice(0, 254)
        const roleId = String(input.roleId || '')
        const selectedRole = roles.find((role) => role.id === roleId)
        if (!/^\\S+@\\S+\\.\\S+$/.test(email) || !selectedRole || selectedRole.id === 'owner' || selectedRole.id === 'vendor') return send(response, 400, { error: 'Provide a valid email and agency team role. Vendor users must be invited from the Vendors module.' })
        if (users.some((user) => user.email.toLowerCase() === email)) return send(response, 409, { error: 'This email already belongs to a workspace member.' })
        const roleCode = selectedRole.canManageTeam ? 'admin' : selectedRole.modules.some((module) => ['Candidates','Requirements','Interviews'].includes(module)) ? 'recruiter' : 'viewer'
        const seatLimit = request.tenantEntitlements?.seatLimit
        if (Number.isInteger(seatLimit) && seatLimit > 0) {
          const { count, error: countError } = await supabase.from('platform_tenant_invitations').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'pending')
          if (countError) return send(response, 503, { error: 'Pending invitations could not be counted for seat-limit enforcement.' })
          const activeSeats = users.filter((member) => member.active !== false).length
          if (activeSeats + (count || 0) >= seatLimit) return send(response, 402, { error: 'The workspace has reached its plan seat limit. Upgrade the plan before inviting another member.' })
        }
        const token = randomBytes(32).toString('base64url')
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
        const { data: createdInvitation, error } = await supabase.rpc('recruitos_create_tenant_invitation', {
          p_tenant_id: tenantId, p_email: email, p_role_code: roleCode, p_app_role_id: roleId,
          p_token_digest: sessionDigest(token), p_invited_by_app_user_id: actor.id, p_expires_at: expiresAt,
        })
        const createdRow = createdInvitation?.[0]
        const data = createdRow ? { ...createdRow, id: createdRow.invitation_id } : null
        if (error || !data) return send(response, error?.code === '23505' ? 409 : error?.code === 'P0001' ? 402 : 503, {
          error: error?.code === '23505' ? 'A pending invitation already exists for this email.' : error?.code === 'P0001' ? 'The workspace has reached its plan seat limit.' : 'Invitation could not be created.'
        })
        await persistAuditEvents([auditEvent(actor, 'created', 'Team invitation', data.id, ['email','role_code','app_role_id','expires_at'])])
        const { data: tenantMeta } = await supabase.from('platform_tenants').select('name').eq('id', tenantId).maybeSingle()
        const emailDelivery = await sendInvitationEmail({ email, tenantName: tenantMeta?.name || 'RecruitOS workspace', roleName: selectedRole.name, token, expiresAt, invitedByName: actor.name })
        return send(response, 201, { invitation: data, ...(emailDelivery.sent ? {} : { token }), acceptPath: '/invite/accept', delivery: emailDelivery.sent ? 'email' : 'manual', message: emailDelivery.sent ? 'Invitation email sent.' : 'Invitation created. Copy and securely share the token; email delivery is unavailable.' })
      }

      const invitationMatch = url.pathname.match(/^\/api\/team\/invitations\/([0-9a-f-]{36})$/i)
      if (invitationMatch && request.method === 'DELETE') {
        const { data, error } = await supabase.from('platform_tenant_invitations')
          .update({ status: 'revoked', updated_at: new Date().toISOString() })
          .eq('tenant_id', tenantId).eq('id', invitationMatch[1]).eq('status', 'pending')
          .select('id,email').maybeSingle()
        if (error) return send(response, 503, { error: 'Invitation could not be revoked.' })
        if (!data) return send(response, 404, { error: 'Pending invitation not found.' })
        await persistAuditEvents([auditEvent(actor, 'revoked', 'Team invitation', data.id, ['status'])])
        return send(response, 200, { ok: true })
      }
      return send(response, 405, { error: 'Method not allowed.' })
    }

    if (request.method === 'POST' && url.pathname === '/api/team/invitations/accept') {
      const input = await bodyOf(request, 16_000)
      const token = String(input.token || '').trim()
      const name = String(input.name || '').trim().slice(0, 100)
      const password = String(input.password || '')
      if (token.length < 32 || !name || password.length < 12 || password.length > 256) return send(response, 400, { error: 'Provide a valid invitation token, name, and password of at least 12 characters.' })
      const digest = sessionDigest(token)
      const { data: teamInvitation, error: invitationError } = await supabase.from('platform_tenant_invitations').select('*').eq('token_digest', digest).maybeSingle()
      if (invitationError) return send(response, 503, { error: 'Invitation could not be verified.' })
      let invitation = teamInvitation
      let vendorInvitation = null
      if (!invitation) {
        const { data: foundVendorInvitation, error: vendorInvitationError } = await supabase.from('platform_tenant_vendor_invitations').select('*').eq('token_digest', digest).maybeSingle()
        if (vendorInvitationError) return send(response, 503, { error: 'Vendor invitation could not be verified. Apply the vendor invitation migration first.' })
        vendorInvitation = foundVendorInvitation
        if (vendorInvitation) {
          const { data: partner, error: partnerError } = await supabase.from('platform_tenant_vendor_partners').select('id,vendor_record_id,vendor_name,status').eq('tenant_id',vendorInvitation.tenant_id).eq('id',vendorInvitation.vendor_partner_id).maybeSingle()
          if (partnerError || !partner) return send(response, 503, { error: 'Vendor relationship could not be loaded.' })
          invitation = { ...vendorInvitation, role_code: 'vendor', app_role_id: 'vendor', vendor_partner_id: partner.id, vendor_record_id: partner.vendor_record_id, vendor_name: partner.vendor_name, invited_by_app_user_id: vendorInvitation.invited_by_app_user_id }
        }
      }
      if (!invitation || invitation.status !== 'pending') return send(response, 404, { error: 'Invitation is invalid, already used, or revoked.' })
      if (new Date(invitation.expires_at).getTime() <= Date.now()) {
        await supabase.from(vendorInvitation ? 'platform_tenant_vendor_invitations' : 'platform_tenant_invitations').update({ status: 'expired', updated_at: new Date().toISOString() }).eq('id', invitation.id).eq('status', 'pending')
        return send(response, 410, { error: 'Invitation has expired. Ask the workspace admin to send a new invitation.' })
      }
      const tenantId = invitation.tenant_id
      return withTenantAuthContext(request, tenantId, async () => {
        if (users.some((user) => user.email.toLowerCase() === invitation.email.toLowerCase())) return send(response, 409, { error: 'An account for this email already exists. Sign in and ask the admin to reconcile membership.' })
        const roleId = invitation.role_code === 'vendor' ? 'vendor' : invitation.role_code === 'owner' ? 'owner' : roles.some((role) => role.id === invitation.app_role_id && role.id !== 'owner')
          ? invitation.app_role_id
          : roles.find((role) => role.id === (invitation.role_code === 'admin' ? 'super-admin' : invitation.role_code === 'recruiter' ? 'recruitment-manager' : 'viewer'))?.id || 'viewer'
        const salt = randomBytes(16).toString('hex')
        const passwordHash = (await scrypt(password, salt, 64)).toString('hex')
        const user = { id: randomUUID(), name, email: invitation.email, roleId, isOwner: invitation.role_code === 'owner', isPlatformAdmin: false, reportsToId: null, ...(vendorInvitation ? { vendorPartnerId: invitation.vendor_partner_id, vendorRecordId: invitation.vendor_record_id, vendorRoleCode: vendorInvitation.role_code } : {}), salt, passwordHash, active: true, createdAt: new Date().toISOString() }
        users.push(user)
        try { await persistUsers() } catch {
          users.splice(users.findIndex((item) => item.id === user.id), 1)
          try { await persistUsers() } catch {}
          return send(response, 503, { error: 'Account could not be saved. Please retry.' })
        }
        const { data: accepted, error: acceptError } = vendorInvitation
          ? await supabase.rpc('recruitos_accept_vendor_invitation', { p_invitation_id: invitation.id, p_token_digest: digest, p_app_user_id: user.id, p_email: user.email })
          : await supabase.rpc('recruitos_accept_tenant_invitation', { p_invitation_id: invitation.id, p_token_digest: digest, p_app_user_id: user.id, p_email: user.email })
        if (acceptError || !accepted?.length) {
          users.splice(users.findIndex((item) => item.id === user.id), 1)
          let rollbackOk = false
          try { await persistUsers(); rollbackOk = true } catch {}
          return send(response, acceptError?.code === '23505' ? 409 : 503, { error: rollbackOk ? 'Invitation acceptance failed; account creation was rolled back.' : 'Invitation acceptance failed and account rollback needs administrator recovery.' })
        }
        let auditLogged = true
        try { await persistAuditEvents([auditEvent(user, 'accepted', vendorInvitation ? 'Vendor invitation' : 'Team invitation', invitation.id, ['membership'])]) } catch {
          auditLogged = false
          console.error('Invitation accepted but tenant audit event persistence failed', { tenantId, invitationId: invitation.id })
        }
        if (invitation.invited_by_app_user_id && invitation.invited_by_app_user_id !== user.id) await createTenantNotification(tenantId, invitation.invited_by_app_user_id, 'team', 'Invitation accepted', `${user.name} accepted the ${vendorInvitation ? 'vendor' : 'workspace'} invitation.`, { invitationId: invitation.id, userId: user.id })
        try {
          const sessionToken = await createSession(user)
          return send(response, 201, { tenantId, user: publicUser(user), membership: accepted[0], sessionCreated: true, auditLogged, ...(auditLogged ? {} : { message: 'Invitation accepted. Continue to your workspace.' }) }, { 'Set-Cookie': sessionCookie(sessionToken, sessionTtlMs / 1000) })
        } catch {
          return send(response, 201, { tenantId, user: publicUser(user), membership: accepted[0], sessionCreated: false, auditLogged, message: 'Invitation accepted. Please sign in to continue.' })
        }
      })
    }

    if (url.pathname.startsWith('/api/roles')) {
      const actor = await userForRequest(request)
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
        replaceTenantAuthStateValue('roles', roles.filter((item) => item.id !== role.id), { users: legacyUsers, sessions: legacySessions, roles: legacyRoles, loginAttempts: legacyLoginAttempts })
        await writeStore(rolesFile, roles)
        await persistAuditEvents([auditEvent(actor, 'deleted', 'Role', role.id, ['role_definition'])])
        return send(response, 200, { ok: true })
      }
      return send(response, 404, { error: 'Not found.' })
    }

    if (url.pathname.startsWith('/api/users')) {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!publicUser(actor).permissions.canManageTeam) return send(response, 403, { error: 'Your role cannot manage workspace users.' })
      if (request.method === 'GET' && url.pathname === '/api/users') {
        return send(response, 200, { users: users.map((user) => ({ ...publicUser(user), reportsToId: planFeatureEnabled(request.tenantEntitlements, 'team_hierarchy') ? user.reportsToId || null : null, active: user.active })), roles: roles.map(({ id, name, modules, canEdit }) => ({ id, name, modules, canEdit })) })
      }
      if (request.method === 'POST' && url.pathname === '/api/users') {
        const input = await bodyOf(request)
        const name = String(input.name || '').trim().slice(0, 100)
        const email = String(input.email || '').trim().toLowerCase().slice(0, 254)
        const password = String(input.password || '')
        const roleId = String(input.roleId || '')
        const reportsToId = input.reportsToId ? String(input.reportsToId) : null
        if (reportsToId && !planFeatureEnabled(request.tenantEntitlements, 'team_hierarchy')) return send(response, 402, { error: 'Team hierarchy is not included in the current plan.' })
        const seatLimit = request.tenantEntitlements?.seatLimit
        const activeSeatCount = users.filter((member) => member.active !== false).length
        if (Number.isInteger(seatLimit) && seatLimit > 0 && activeSeatCount >= seatLimit) return send(response, 402, { error: 'The workspace has reached its plan seat limit. Upgrade the plan to add another member.' })
        if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 12 || password.length > 256 || !roles.some((role) => role.id === roleId) || roleId === 'owner' || !validManager(reportsToId)) {
          return send(response, 400, { error: 'Enter a name, valid email, 12-character password, and valid role.' })
        }
        if (users.some((user) => user.email === email)) return send(response, 409, { error: 'That email already has an account.' })
        const salt = randomBytes(16).toString('hex')
        const passwordHash = (await scrypt(password, salt, 64)).toString('hex')
        const user = { id: randomUUID(), name, email, roleId, reportsToId, isOwner: false, salt, passwordHash, active: true, createdAt: new Date().toISOString() }
        users.push(user)
        await persistUsers()
        const membershipSync = await syncPlatformTenantMembership(user, 'active')
        if (!membershipSync.ok) {
          replaceTenantAuthStateValue('users', users.filter((item) => item.id !== user.id), { users: legacyUsers, sessions: legacySessions, roles: legacyRoles, loginAttempts: legacyLoginAttempts })
          try { await persistUsers() } catch {}
          return send(response, 503, { error: 'Team member was not created because tenant membership could not be synchronized. The local user write was rolled back.' })
        }
        await persistAuditEvents([auditEvent(actor, 'created', 'User', user.id, ['name', 'email', 'roleId', 'reportsToId'])])
        const tenantId = currentTenantId()
        for (const recipient of users.filter((member) => member.id !== user.id && publicUser(member).permissions.canManageTeam && member.active !== false)) {
          await createTenantNotification(tenantId, recipient.id, 'team', 'New team member added', `${user.name} was added to the workspace.`, { userId: user.id })
        }
        return send(response, 201, { user: { ...publicUser(user), active: true } })
      }
      const match = url.pathname.match(/^\/api\/users\/([\w-]+)$/)
      if (match && request.method === 'PATCH') {
        const target = users.find((user) => user.id === match[1])
        if (!target) return send(response, 404, { error: 'User not found.' })
        const previous = { roleId: target.roleId, reportsToId: target.reportsToId || null, active: target.active }
        const previousUserSnapshot = { ...target }
        const input = await bodyOf(request)
        if (input.roleId !== undefined) {
          if (!roles.some((role) => role.id === input.roleId)) return send(response, 400, { error: 'Choose a valid role.' })
          if (target.isOwner && input.roleId !== 'owner') return send(response, 400, { error: 'The workspace owner cannot be assigned another role.' })
          if (!target.isOwner && input.roleId === 'owner') return send(response, 400, { error: 'The owner role is reserved for the workspace owner.' })
          target.roleId = input.roleId
        }
        if (input.reportsToId !== undefined) {
          const reportsToId = input.reportsToId ? String(input.reportsToId) : null
          if (reportsToId && reportsToId !== (target.reportsToId || null) && !planFeatureEnabled(request.tenantEntitlements, 'team_hierarchy')) return send(response, 402, { error: 'Team hierarchy is not included in the current plan.' })
          if (!validManager(reportsToId, target.id)) return send(response, 400, { error: 'Choose a manager without creating a reporting loop.' })
          if (target.isOwner && reportsToId) return send(response, 400, { error: 'The workspace owner cannot report to another member.' })
          target.reportsToId = reportsToId
        }
        if (input.active !== undefined) {
          if (target.id === actor.id && input.active === false) return send(response, 400, { error: 'You cannot deactivate your own account.' })
          if (target.isOwner && input.active === false) return send(response, 400, { error: 'The workspace owner cannot be deactivated.' })
          target.active = Boolean(input.active)
          if (!target.active && await revokeUserSessions(target.id)) await persistSessions()
        }
        await persistUsers()
        const membershipSync = await syncPlatformTenantMembership(target, target.active ? 'active' : 'disabled')
        if (!membershipSync.ok) {
          Object.assign(target, previousUserSnapshot)
          try { await persistUsers() } catch {}
          return send(response, 503, { error: 'Member changes were not applied because tenant membership could not be synchronized. User data was rolled back.' })
        }
        const changedFields = ['roleId', 'reportsToId', 'active'].filter((field) => previous[field] !== (field === 'reportsToId' ? target[field] || null : target[field]))
        if (changedFields.length) await persistAuditEvents([auditEvent(actor, 'updated', 'User', target.id, changedFields)])
        if (changedFields.length && target.active !== false) await createTenantNotification(currentTenantId(), target.id, 'team', 'Your workspace access changed', 'Your role or account status was updated by a workspace administrator.', { changedFields })
        return send(response, 200, { user: { ...publicUser(target), active: target.active } })
      }
      if (match && request.method === 'DELETE') {
        const target = users.find((user) => user.id === match[1])
        if (!target) return send(response, 404, { error: 'User not found.' })
        if (target.id === actor.id) return send(response, 400, { error: 'You cannot remove your own account.' })
        if (target.isOwner) return send(response, 400, { error: 'The workspace owner cannot be removed.' })
        if (users.some((user) => user.reportsToId === target.id)) return send(response, 400, { error: 'Reassign this member’s direct reports before removing them.' })
        const membershipSync = await syncPlatformTenantMembership(target, 'disabled')
        if (!membershipSync.ok) return send(response, 503, { error: 'Member could not be removed because tenant membership could not be synchronized.' })
        replaceTenantAuthStateValue('users', users.filter((user) => user.id !== target.id), { users: legacyUsers, sessions: legacySessions, roles: legacyRoles, loginAttempts: legacyLoginAttempts })
        if (await revokeUserSessions(target.id)) await persistSessions()
        try {
          await persistUsers()
        } catch (error) {
          users.push(target)
          await syncPlatformTenantMembership(target, 'active').catch(() => {})
          try { await persistUsers() } catch {}
          throw error
        }
        await persistAuditEvents([auditEvent(actor, 'deleted', 'User', target.id, ['user_account'])])
        return send(response, 200, { ok: true })
      }
      return send(response, 404, { error: 'Not found.' })
    }

    if (url.pathname === '/api/backup' || url.pathname === '/api/backup/restore') {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!actor.isOwner) return send(response, 403, { error: 'Only the workspace owner can manage backups.' })
      if (request.method === 'GET' && url.pathname === '/api/backup') {
        await persistAuditEvents([auditEvent(actor, 'exported', 'Workspace backup', 'main', ['workspace', 'documents', 'settings', 'roles', 'audit_history', 'user_directory'])])
        return send(response, 200, { backup: await backupSnapshot() })
      }
      if (request.method === 'POST' && url.pathname === '/api/backup/restore') {
        const input = await bodyOf(request, 50_000_000)
        if (!validBackupPayload(input.backup)) return send(response, 400, { error: 'This backup is invalid, incomplete, or incompatible with the current workspace.' })
        const backupData = input.backup.workspace.workspaceData || {}
        if (!planFeatureEnabled(request.tenantEntitlements, 'vendor_management') && (backupData.Vendors?.length || input.backup.documents.some((document) => document.type === 'Vendor Agreement' || document.relatedRecordType === 'Vendors'))) return send(response, 402, { error: 'Backup contains vendor-management data not included in the current plan.' })
        if (!planFeatureEnabled(request.tenantEntitlements, 'advanced_finance') && ((backupData.Invoices?.length || backupData.Collections?.length) || input.backup.documents.some((document) => document.type === 'Invoice' || ['Invoices','Collections'].includes(document.relatedRecordType)))) return send(response, 402, { error: 'Backup contains advanced-finance data not included in the current plan.' })
        const storageLimit = request.tenantEntitlements?.storageLimitBytes
        if (Number.isFinite(Number(storageLimit)) && Number(storageLimit) > 0 && documentsStorageBytes(input.backup.documents) > storageLimit) return send(response, 402, { error: 'Backup restore exceeds workspace storage quota. Upgrade the plan or remove files from the backup.' })
        const previous = { workspace: await readStore(workspaceFile), documents: await readStore(documentsFile), roles, settings: await readStore(settingsFile) }
        const restoredRoles = input.backup.roles.map((role) => role.id === 'owner' ? { ...role, modules: allModules, canEdit: true, canManageTeam: true } : role)
        try {
          await writeStore(workspaceFile, input.backup.workspace)
          const restoredDocuments = await secureDocumentList(input.backup.documents)
          await writeStore(documentsFile, restoredDocuments)
          replaceTenantAuthStateValue('roles', restoredRoles, { users: legacyUsers, sessions: legacySessions, roles: legacyRoles, loginAttempts: legacyLoginAttempts })
          await writeStore(rolesFile, roles)
          if (input.backup.settings) await writeStore(settingsFile, input.backup.settings)
        } catch (error) {
          replaceTenantAuthStateValue('roles', previous.roles, { users: legacyUsers, sessions: legacySessions, roles: legacyRoles, loginAttempts: legacyLoginAttempts })
          await Promise.allSettled([restoreStore(workspaceFile, previous.workspace), restoreStore(documentsFile, previous.documents), writeStore(rolesFile, previous.roles), restoreStore(settingsFile, previous.settings)])
          throw error
        }
        await deleteRemovedDocumentFiles(previous.documents || [], await readStore(documentsFile) || [])
        await persistAuditEvents([auditEvent(actor, 'restored', 'Workspace', 'main', ['workspace', 'documents', 'role_definitions'])])
        return send(response, 200, { ok: true, restoredAt: new Date().toISOString() })
      }
      return send(response, 404, { error: 'Not found.' })
    }

    if (url.pathname === '/api/settings') {
      const actor = await userForRequest(request)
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
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!roleCan(actor, 'AI Assistant')) return send(response, 403, { error: 'Ask the workspace owner to enable AI Assistant for your role.' })
      if (request.method === 'GET' && url.pathname === '/api/ai/models') {
        const models = []
        const openAiKey = process.env.RECRUITOS_OPENAI_API_KEY?.trim()
        if (openAiKey) {
          const configured = String(process.env.RECRUITOS_OPENAI_MODELS || process.env.RECRUITOS_OPENAI_MODEL || 'gpt-4.1-mini').split(',').map(value => value.trim()).filter(Boolean)
          models.push(...configured.map(model => 'openai:' + model))
        }
        let localUnavailable = false
        try {
          const responseFromModel = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(4_000) })
          if (responseFromModel.ok) {
            const result = await responseFromModel.json()
            models.push(...(Array.isArray(result.models) ? result.models : []).map(model => model.name).filter(Boolean))
          } else localUnavailable = true
        } catch { localUnavailable = true }
        return send(response, 200, { models: [...new Set(models)], providers: { openai: Boolean(openAiKey), ollama: !localUnavailable }, localUnavailable })
      }
      if (request.method === 'POST' && url.pathname === '/api/ai/generate') {
        const input = await bodyOf(request, 300_000)
        const model = typeof input.model === 'string' ? input.model : ''
        const task = ['match', 'jd', 'cv', 'email', 'interview', 'extract'].includes(input.task) ? input.task : ''
        const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : ''
        if (!model || model.length > 200 || !task || !prompt || prompt.length > 250_000) return send(response, 400, { error: 'Choose a model and task, and provide a prompt within the size limit.' })
        const tenantId = currentTenantId()
        const aiCreditCost = ({ match: 3, cv: 2, jd: 1, email: 1, interview: 3, extract: 2 })[task]
        let creditReservationId = null
        let creditsRemaining = null
        if (tenantId && cloudPersistenceEnabled && supabase) {
          const { data: reservation, error: creditError } = await supabase.rpc('recruitos_consume_ai_credits', {
            p_tenant_id: tenantId, p_app_user_id: actor.id, p_credit_cost: aiCreditCost, p_task: task, p_model: model,
          })
          if (creditError) return send(response, 503, { error: 'AI credit reservation could not be completed. Retry later.' })
          const creditResult = reservation?.[0]
          if (!creditResult?.ok) return send(response, 402, { error: creditResult?.error_code === 'credits_exhausted' ? 'Monthly AI credits are exhausted. Upgrade the plan or wait for the next billing period.' : 'AI usage is not available for this workspace subscription.' })
          creditReservationId = creditResult.reservation_id
          creditsRemaining = creditResult.remaining
        }
        try {
          if (model.startsWith('openai:')) {
            const openAiKey = process.env.RECRUITOS_OPENAI_API_KEY?.trim()
            if (!openAiKey) { await refundAiReservation(tenantId, creditReservationId, actor.id); return send(response, 503, { error: 'OpenAI provider is not configured on the server.' }) }
            const openAiModel = model.slice('openai:'.length).trim()
            if (!openAiModel || openAiModel.length > 200) { await refundAiReservation(tenantId, creditReservationId, actor.id); return send(response, 400, { error: 'Invalid OpenAI model selection.' }) }
            const generated = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + openAiKey, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(120_000), body: JSON.stringify({ model: openAiModel, messages: [{ role: 'user', content: prompt }], stream: false }) })
            if (!generated.ok) { await refundAiReservation(tenantId, creditReservationId, actor.id); return send(response, 502, { error: 'The configured OpenAI model could not generate a response.' }) }
            const result = await generated.json()
            const generatedAt = new Date().toISOString()
            const content = String(result.choices?.[0]?.message?.content || '')
            await persistAuditEvents([auditEvent(actor, 'generated', 'AI draft', task, ['task', 'model', 'provider'])])
            return send(response, 200, { content, model, task, generatedAt, creditsUsed: tenantId ? aiCreditCost : 0, creditsRemaining })
          }
          const modelListResponse = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(4_000) })
          if (!modelListResponse.ok) { await refundAiReservation(tenantId, creditReservationId, actor.id); return send(response, 503, { error: 'Local AI service is not responding. Start Ollama on this device.' }) }
          const modelList = await modelListResponse.json()
          const availableModels = (Array.isArray(modelList.models) ? modelList.models : []).map((item) => item.name)
          if (!availableModels.includes(model)) { await refundAiReservation(tenantId, creditReservationId, actor.id); return send(response, 400, { error: 'That model is not installed in local Ollama.' }) }
          const generated = await fetch('http://127.0.0.1:11434/api/chat', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(120_000),
            body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], stream: false }),
          })
          if (!generated.ok) { await refundAiReservation(tenantId, creditReservationId, actor.id); return send(response, 502, { error: 'The local model could not generate a response.' }) }
          const result = await generated.json()
          const generatedAt = new Date().toISOString()
          await persistAuditEvents([auditEvent(actor, 'generated', 'AI draft', task, ['task', 'model', 'local_only'])])
          return send(response, 200, { content: String(result.message?.content || ''), model, task, generatedAt, creditsUsed: tenantId ? aiCreditCost : 0, creditsRemaining })
        } catch (error) {
          await refundAiReservation(tenantId, creditReservationId, actor.id).catch(() => {})
          const providerIsOpenAI = model.startsWith('openai:')
          return send(response, error.name === 'TimeoutError' ? 504 : 503, { error: error.name === 'TimeoutError' ? (providerIsOpenAI ? 'The cloud AI provider timed out. Try a shorter prompt or another model.' : 'The local model took too long. Try a smaller model or shorter prompt.') : (providerIsOpenAI ? 'The configured OpenAI provider is unavailable.' : 'Local Ollama is unavailable. No remote AI service was contacted.') })
        }
      }
      return send(response, 404, { error: 'AI endpoint not found.' })
    }

    if (request.method === 'POST' && url.pathname === '/api/interviews/reminder') {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      if (!publicUser(actor).permissions.canEdit) return send(response, 403, { error: 'This role cannot send interview reminders.' })
      if (!process.env.RESEND_API_KEY || !process.env.RECRUITOS_EMAIL_FROM) return send(response, 503, { error: 'Interview email reminders are not configured.' })
      const input = await bodyOf(request, 8_000)
      const interviewId = String(input.interviewId || '')
      const workspace = await readStore(workspaceFile) || {}
      const interview = (workspace.interviews || []).find(item => String(item.id) === interviewId)
      if (!interview) return send(response, 404, { error: 'Interview record not found.' })
      if (!['Scheduled','Awaiting Feedback'].includes(interview.status)) return send(response, 409, { error: 'Only scheduled interviews can receive reminders.' })
      const candidate = (workspace.candidates || []).find(person => String(person.id) === String(interview.candidateId)) || (workspace.candidates || []).find(person => person.name === interview.candidate)
      const email = String(candidate?.email || '').trim()
      if (!/^\S+@\S+\.\S+$/.test(email)) return send(response, 400, { error: 'The linked candidate does not have a valid email address.' })
      if (candidate?.consentStatus === 'Withdrawn') return send(response, 403, { error: 'Candidate consent is withdrawn; email reminder is blocked.' })
      const appName = process.env.RECRUITOS_EMAIL_BRAND || 'RecruitOS'
      const safe = value => String(value || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
      const dateLabel = interview.date ? new Date(interview.date + 'T00:00:00').toLocaleDateString('en-IN',{dateStyle:'full',timeZone:'Asia/Kolkata'}) : 'Date to be confirmed'
      const timeLabel = interview.time || 'Time to be confirmed'
      const role = interview.role || 'the role'
      let meetingUrl = ''
      try { const parsedMeetingUrl = new URL(String(interview.meetingLink || '')); if (['http:','https:'].includes(parsedMeetingUrl.protocol)) meetingUrl = parsedMeetingUrl.href } catch {}
      const details = [
        'Interview reminder',
        '',
        'Hello ' + (candidate?.name || interview.candidate || 'Candidate') + ',',
        '',
        'This is a reminder for your interview for ' + role + (interview.client ? ' with ' + interview.client : '') + '.',
        'Date: ' + dateLabel,
        'Time: ' + timeLabel + ' (India time)',
        'Type: ' + (interview.type || 'Interview'),
        interview.interviewer ? 'Interviewer: ' + interview.interviewer : '',
        meetingUrl ? 'Meeting link: ' + meetingUrl : '',
        '',
        'If you need to reschedule, please reply to this email.',
        'Regards, ' + appName,
      ].filter(Boolean).join('\n')
      const html = '<div style="font-family:Arial,sans-serif;line-height:1.6"><h2>Interview reminder</h2><p>Hello ' + safe(candidate?.name || interview.candidate) + ',</p><p>This is a reminder for your interview for <strong>' + safe(role) + '</strong>' + (interview.client ? ' with ' + safe(interview.client) : '') + '.</p><ul><li><strong>Date:</strong> ' + safe(dateLabel) + '</li><li><strong>Time:</strong> ' + safe(timeLabel) + ' (India time)</li><li><strong>Type:</strong> ' + safe(interview.type || 'Interview') + '</li>' + (interview.interviewer ? '<li><strong>Interviewer:</strong> ' + safe(interview.interviewer) + '</li>' : '') + (meetingUrl ? '<li><strong>Meeting link:</strong> <a href="' + safe(meetingUrl) + '">' + safe(meetingUrl) + '</a></li>' : '') + '</ul><p>If you need to reschedule, please reply to this email.</p><p>Regards,<br>' + safe(appName) + '</p></div>'
      const responseFromMail = await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:process.env.RECRUITOS_EMAIL_FROM,to:[email],subject:'Interview reminder — '+role,html,text:details}),signal:AbortSignal.timeout(10000)})
      if (!responseFromMail.ok) return send(response, 502, { error: 'Interview reminder email could not be delivered.' })
      const at = new Date().toISOString()
      await queueWrite('workspace', async () => {
        const current = await readStore(workspaceFile) || {}
        await writeStore(workspaceFile, { ...current, interviews: (current.interviews || []).map(item => String(item.id) === interviewId ? { ...item, reminderSentAt: at, reminderSentBy: actor.id } : item) })
      })
      await persistAuditEvents([auditEvent(actor, 'sent', 'Interview reminder', interviewId, ['recipient','interview_date','interview_time'])])
      return send(response, 200, { ok: true, sentAt: at, recipient: email })
    }

    if (url.pathname === '/api/workspace' || url.pathname.startsWith('/api/documents')) {
      const actor = await userForRequest(request)
      if (!actor) return send(response, 401, { error: 'Sign in required.' })
      const tenantId = currentTenantId()
      if (url.pathname === '/api/workspace' && request.method === 'GET') {
        return send(response, 200, { workspace: workspaceVisibleTo(await readStore(workspaceFile), actor, request.tenantEntitlements) })
      }
      if (url.pathname === '/api/workspace' && request.method === 'PUT') {
        const input = await bodyOf(request, 10_000_000)
        if (!input.workspace || typeof input.workspace !== 'object' || Array.isArray(input.workspace)) return send(response, 400, { error: 'Workspace data is invalid.' })
        let denied = false
        let financeError = ''
        let planLimitError = ''
        let auditEvents = []
        let changedVendorRecords = []
        await queueWrite('workspace', async () => {
          const current = await readStore(workspaceFile)
          const merged = mergeWorkspaceForRole(input.workspace, current, actor, request.tenantEntitlements)
          if (!merged) { denied = true; return }
          const currentActiveJobs = activeRequirementCount(current?.requirements)
          const nextActiveJobs = activeRequirementCount(merged.requirements)
          const activeJobLimit = request.tenantEntitlements?.activeJobLimit
          if (Number.isInteger(activeJobLimit) && activeJobLimit > 0 && nextActiveJobs > activeJobLimit && nextActiveJobs > currentActiveJobs) {
            planLimitError = 'The workspace has reached its active-job limit. Upgrade the plan or close existing jobs before adding more.'
            return
          }
          const currentCandidates = Array.isArray(current?.candidates) ? current.candidates.length : 0
          const nextCandidates = Array.isArray(merged.candidates) ? merged.candidates.length : 0
          const candidateLimit = request.tenantEntitlements?.candidateLimit
          if (Number.isInteger(candidateLimit) && candidateLimit > 0 && nextCandidates > candidateLimit && nextCandidates > currentCandidates) {
            planLimitError = 'The workspace has reached its candidate limit. Upgrade the plan or remove duplicates before adding more.'
            return
          }
          const previousVendors = new Map((current?.workspaceData?.Vendors || []).map((vendor) => [String(vendor.id), vendor]))
          changedVendorRecords = (merged.workspaceData?.Vendors || []).filter((vendor) => {
            const previous = previousVendors.get(String(vendor.id))
            return previous && previous.status !== vendor.status
          })
          if (changedVendorRecords.length && !publicUser(actor).permissions.canManageTeam) {
            denied = true
            return
          }
          financeError = validateFinanceWorkspace(merged, current)
          if (financeError) return
          await writeStore(workspaceFile, merged)
          auditEvents = workspaceAuditDiff(current, merged, actor)
        })
        if (denied) return send(response, 403, { error: 'This role cannot modify workspace records or initialize the workspace.' })
        if (planLimitError) return send(response, 402, { error: planLimitError })
        if (financeError) return send(response, 400, { error: financeError })
        if (changedVendorRecords.length && tenantId && cloudPersistenceEnabled && supabase) {
          for (const vendor of changedVendorRecords) {
            const vendorRecordId = String(vendor.id)
            const nextPartnerStatus = vendor.status === 'Active' ? 'active' : vendor.status === 'Removed' ? 'removed' : 'suspended'
            const { data: partner, error: partnerLookupError } = await supabase.from('platform_tenant_vendor_partners')
              .select('id,status').eq('tenant_id', tenantId).eq('vendor_record_id', vendorRecordId).maybeSingle()
            if (partnerLookupError) return send(response, 503, { error: 'Vendor status was saved, but its access state could not be synchronized. Vendor API access remains blocked by the agency record status.' })
            if (!partner || partner.status === nextPartnerStatus) continue
            const { data: vendorMembers, error: memberLookupError } = await supabase.from('platform_tenant_vendor_members')
              .select('app_user_id').eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id)
            if (memberLookupError) return send(response, 503, { error: 'Vendor status was saved, but vendor memberships could not be loaded.' })
            const { error: partnerUpdateError } = await supabase.from('platform_tenant_vendor_partners')
              .update({ status: nextPartnerStatus, updated_at: new Date().toISOString() }).eq('tenant_id', tenantId).eq('id', partner.id)
            if (partnerUpdateError) return send(response, 503, { error: 'Vendor status was saved, but partner access could not be synchronized.' })
            const memberStatus = nextPartnerStatus === 'active' ? 'active' : 'disabled'
            const { error: vendorMemberUpdateError } = await supabase.from('platform_tenant_vendor_members')
              .update({ status: memberStatus, updated_at: new Date().toISOString() }).eq('tenant_id', tenantId).eq('vendor_partner_id', partner.id)
            if (vendorMemberUpdateError) return send(response, 503, { error: 'Vendor partner status was updated, but member access could not be synchronized.' })
            const appUserIds = (vendorMembers || []).map((member) => member.app_user_id).filter(Boolean)
            if (appUserIds.length) {
              const { error: tenantMembershipError } = await supabase.from('platform_tenant_memberships')
                .update({ status: memberStatus, updated_at: new Date().toISOString() }).eq('tenant_id', tenantId).eq('role_code', 'vendor').in('app_user_id', appUserIds)
              if (tenantMembershipError) return send(response, 503, { error: 'Vendor partner status was updated, but tenant memberships could not be synchronized.' })
              if (memberStatus === 'disabled') {
                for (const appUserId of appUserIds) {
                  const { error: revokeError } = await supabase.rpc('recruitos_revoke_tenant_user_sessions', { p_tenant_id: tenantId, p_app_user_id: appUserId })
                  if (revokeError) return send(response, 503, { error: 'Vendor access was blocked, but one or more durable sessions could not be revoked.' })
                }
              }
            }
            await persistAuditEvents([auditEvent(actor, nextPartnerStatus === 'active' ? 'reactivated' : 'suspended', 'Vendor partner', vendorRecordId, ['status'])])
          }
        }
        await persistAuditEvents(auditEvents)
        return send(response, 200, { ok: true })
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
        return send(response, 200, { documents: (documents || []).filter((document) => documentAllowed(document, actor, 'read', request.tenantEntitlements) && (!actor.vendorRecordId || (document.relatedRecordType === 'Vendors' && String(document.relatedRecordId) === String(actor.vendorRecordId)))), initialized: documents !== null })
      }
      if (url.pathname === '/api/documents' && request.method === 'PUT') {
        if (!publicUser(actor).permissions.canEdit) return send(response, 403, { error: 'This role has read-only access.' })
        const input = await bodyOf(request, 24_000_000)
        if (!Array.isArray(input.documents)) return send(response, 400, { error: 'Document list is invalid.' })
        let auditEvents = []
        let storageExceeded = false
        await queueWrite('documents', async () => {
          const current = await readStore(documentsFile)
          const storageLimit = request.tenantEntitlements?.storageLimitBytes
          if (current === null) {
            const rawAllowed = input.documents.filter((document) => documentAllowed(document, actor, 'write', request.tenantEntitlements)).map((document) => preserveCandidateRetentionFields(document, null, actor))
            if (Number.isFinite(Number(storageLimit)) && Number(storageLimit) > 0 && documentsStorageBytes(rawAllowed) > storageLimit) { storageExceeded = true; return }
            const allowed = await Promise.all(rawAllowed.map(async (document) => protectDocumentFile(document)))
            await writeStore(documentsFile, allowed)
            auditEvents = documentAuditDiff([], allowed, actor)
          } else {
            const preserved = current.filter((document) => !documentAllowed(document, actor, 'write', request.tenantEntitlements) || (document.type === 'Candidate CV' && !actor.isOwner))
            const existingById = new Map(current.filter((document) => document?.id != null).map((document) => [String(document.id), document]))
            const rawAllowed = input.documents.filter((document) => documentAllowed(document, actor, 'write', request.tenantEntitlements)).map((document) => {
              const existing = existingById.get(String(document.id))
              const safe = preserveCandidateRetentionFields(document, existing, actor)
              if (safe.fileSize == null && existing?.fileSize != null) safe.fileSize = existing.fileSize
              return safe
            })
            const rawIds = new Set(rawAllowed.filter((document) => document?.id != null).map((document) => String(document.id)))
            const retained = preserved.filter((document) => !documentAllowed(document, actor, 'write', request.tenantEntitlements) || !rawIds.has(String(document.id)))
            if (Number.isFinite(Number(storageLimit)) && Number(storageLimit) > 0 && documentsStorageBytes([...rawAllowed, ...retained]) > storageLimit) { storageExceeded = true; return }
            const allowed = await Promise.all(rawAllowed.map(async (document) => {
              const existing = existingById.get(String(document.id))
              return protectDocumentFile(document, existing)
            }))
            const allowedIds = new Set(allowed.filter((document) => document?.id != null).map((document) => String(document.id)))
            const nextDocuments = [...allowed, ...retained]
            await writeStore(documentsFile, nextDocuments)
            await deleteRemovedDocumentFiles(current, nextDocuments)
            auditEvents = documentAuditDiff(current, nextDocuments, actor)
          }
        })
        if (storageExceeded) return send(response, 402, { error: 'Workspace storage quota exceeded. Upgrade the plan or remove unused files.' })
        await persistAuditEvents(auditEvents)
        return send(response, 200, { ok: true })
      }
      if (url.pathname === '/api/documents' && request.method === 'POST') {
        if (!publicUser(actor).permissions.canEdit) return send(response, 403, { error: 'This role has read-only access.' })
        const input = await bodyOf(request, 24_000_000)
        const document = input.document
        if (!document || (typeof document.id !== 'string' && typeof document.id !== 'number') || typeof document.title !== 'string') return send(response, 400, { error: 'Document record is invalid.' })
        if (!documentAllowed(document, actor, 'write', request.tenantEntitlements)) return send(response, 403, { error: 'This role cannot manage this document type.' })
        if (typeof document.fileData === 'string' && document.fileData.length > 22_000_000) return send(response, 413, { error: 'Uploaded file exceeds the 15 MB limit.' })
        let auditEvents = []
        let deniedRetention = false
        let storageExceeded = false
        await queueWrite('documents', async () => {
          const current = await readStore(documentsFile) || []
          const existing = current.find((item) => String(item.id) === String(document.id))
          if (document.type === 'Candidate CV' && !actor.isOwner && candidateRetentionFields.some((field) => JSON.stringify(existing?.[field] ?? null) !== JSON.stringify(document[field] ?? null))) {
            deniedRetention = true
            return
          }
          const safeInput = preserveCandidateRetentionFields(document, existing, actor)
          if (safeInput.fileSize == null && existing?.fileSize != null) safeInput.fileSize = existing.fileSize
          const nextRaw = [safeInput, ...current.filter((item) => String(item.id) !== String(document.id))]
          const storageLimit = request.tenantEntitlements?.storageLimitBytes
          if (Number.isFinite(Number(storageLimit)) && Number(storageLimit) > 0 && documentsStorageBytes(nextRaw) > storageLimit) { storageExceeded = true; return }
          const safeDocument = await protectDocumentFile(safeInput, existing)
          const next = [safeDocument, ...current.filter((item) => String(item.id) !== String(document.id))]
          await writeStore(documentsFile, next)
          await deleteRemovedDocumentFiles(current, next)
          auditEvents = documentAuditDiff(current, next, actor)
        })
        if (deniedRetention) return send(response, 403, { error: 'Only the workspace owner can update candidate CV retention reviews.' })
        if (storageExceeded) return send(response, 402, { error: 'Workspace storage quota exceeded. Upgrade the plan or remove unused files.' })
        await persistAuditEvents(auditEvents)
        return send(response, 200, { ok: true })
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
          if (!target || target.type !== 'Candidate CV' || !documentAllowed(target, actor, 'write', request.tenantEntitlements)) return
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
          if (!documentAllowed(target, actor, 'write', request.tenantEntitlements)) { denied = true; return }
          if (target.type === 'Candidate CV') {
            if (!actor.isOwner) { denied = true; denialMessage = 'Only the workspace owner can delete candidate CVs.'; return }
            const workspace = await readStore(workspaceFile) || {}
            const candidate = candidateForDocument(target, workspace.candidates || [])
            if (!candidate) { deniedStatus = 409; denialMessage = 'Link this CV to one candidate before deletion.'; return }
            const today = new Date().toISOString().slice(0, 10)
            if (!candidate.retentionUntil) { deniedStatus = 409; denialMessage = 'Set the candidate retention review date before deleting this CV.'; return }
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
      const tenantId = tenantIdFromRequest(request)
      if (!tenantId) {
        const token = cookieOf(request, 'recruitos_session')
        const user = await userForRequest(request)
        if (user && (user.isPlatformAdmin || isPlatformAdminEmail(user.email))) await revokeSession({ token, sessions, digestToken: sessionDigest, persist: persistSessions })
        return send(response, 200, { ok: true, platformAdminSession: true }, { 'Set-Cookie': sessionCookie('', 0) })
      }
      return withTenantAuthContext(request, tenantId, async () => {
        const token = cookieOf(request, 'recruitos_session')
        await revokeSession({ token, sessions, digestToken: sessionDigest, persist: persistSessions, durable: cloudPersistenceEnabled && Boolean(supabase) })
        return send(response, 200, { ok: true, tenantId }, { 'Set-Cookie': sessionCookie('', 0) })
      })
    }
    return send(response, 404, { error: 'Not found.' })
  } catch (error) {
    console.error('RecruitOS API request failed:', error)
    return send(response, error.status || 500, { error: error.status ? error.message : 'Request could not be completed.' })
  }
}

export const tenantAwareApiHandler = createTenantRequestHandler({
  supabase,
  authenticate: userForRequest,
  loadTenantAuthState: async () => ({
    users: await readStore(dataFile) || [],
    roles: await readStore(rolesFile) || defaultRoles,
    sessions: new Map((await readStore(sessionsFile) || []).filter((entry) => Array.isArray(entry) && entry.length === 2)),
    loginAttempts: new Map(),
  }),
  required: process.env.NODE_ENV === 'production' || process.env.RECRUITOS_REQUIRE_TENANT_CONTEXT === 'true',
  handler: coreRequestHandler,
})

export async function handleCloudflareRequest(request) {
  return dispatchNodeHandler(request, tenantAwareApiHandler)
}

// The same route handlers run on Node for local development and on Cloudflare
// Workers through handleCloudflareRequest. Never open a listening socket in Workers.
if (process.env.RECRUITOS_CLOUDFLARE !== 'true') {
  const server = createServer(tenantAwareApiHandler)
  const host = process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'
  server.listen(port, host, () => console.log(`RecruitOS API listening on port ${port}`))
}
