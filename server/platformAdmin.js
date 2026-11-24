import { randomUUID } from 'node:crypto'
import { cloudPersistenceEnabled, supabase, tenantId } from './cloudStore.js'
import { subscriptionSummary } from './subscriptionLifecycle.js'

export function normalizeAdminEmails(value = '') {
  return [...new Set(String(value).split(',').map((email) => email.trim().toLowerCase()).filter((email) => /^\S+@\S+\.\S+$/.test(email)))]
}

export function membershipRows(users, currentTenantId = tenantId) {
  return (Array.isArray(users) ? users : []).filter((user) => user?.id && user?.email).map((user) => ({
    tenant_id: currentTenantId,
    user_id: String(user.id),
    role_key: user.isOwner ? 'owner' : String(user.roleId || user.role || 'viewer'),
    status: user.active === false ? 'suspended' : 'active',
    updated_at: new Date().toISOString(),
  }))
}

export function membershipReconciliation(users, existingMemberships, currentTenantId = tenantId) {
  const rows = membershipRows(users, currentTenantId)
  const currentIds = new Set(rows.map((row) => row.user_id))
  const suspendedUserIds = [...new Set((Array.isArray(existingMemberships) ? existingMemberships : [])
    .map((row) => String(row?.user_id || ''))
    .filter((id) => id && !currentIds.has(id)))]
  return { rows, suspendedUserIds }
}

export function isActivePlatformAdmin(row, email) {
  return Boolean(row && row.status === 'active' && String(row.email || '').trim().toLowerCase() === String(email || '').trim().toLowerCase())
}

export async function bootstrapPlatformAdmins() {
  if (!cloudPersistenceEnabled) return { enabled: false, seeded: 0 }
  const emails = normalizeAdminEmails(process.env.RECRUITOS_PLATFORM_ADMIN_EMAILS)
  if (!emails.length) return { enabled: true, seeded: 0 }
  const rows = emails.map((email) => ({ email, status: 'active', created_by_email: 'environment-bootstrap' }))
  const { error } = await supabase.from('platform_admins').upsert(rows, { onConflict: 'email', ignoreDuplicates: true })
  if (error) throw new Error('Platform admin bootstrap failed: ' + error.message)
  return { enabled: true, seeded: rows.length }
}

export async function syncCurrentTenantMemberships(users) {
  if (!cloudPersistenceEnabled) return { enabled: false, synced: 0 }
  const { data: existing, error: lookupError } = await supabase.from('workspace_memberships').select('user_id').eq('tenant_id', tenantId)
  if (lookupError) throw new Error('Workspace membership reconciliation failed: ' + lookupError.message)
  const { rows, suspendedUserIds } = membershipReconciliation(users, existing)
  if (rows.length) {
    const { error } = await supabase.from('workspace_memberships').upsert(rows, { onConflict: 'tenant_id,user_id' })
    if (error) throw new Error('Workspace membership sync failed: ' + error.message)
  }
  if (suspendedUserIds.length) {
    const { error: suspendError } = await supabase.from('workspace_memberships').update({ status: 'suspended', updated_at: new Date().toISOString() }).eq('tenant_id', tenantId).in('user_id', suspendedUserIds)
    if (suspendError) throw new Error('Could not suspend removed workspace memberships: ' + suspendError.message)
  }
  return { enabled: true, synced: rows.length, suspended: suspendedUserIds.length }
}

export async function platformAdminForEmail(email) {
  if (!cloudPersistenceEnabled || !email) return false
  const normalized = String(email).trim().toLowerCase()
  const { data, error } = await supabase.from('platform_admins').select('email,status').eq('email', normalized).maybeSingle()
  if (error) throw new Error('Platform admin authorization lookup failed: ' + error.message)
  return isActivePlatformAdmin(data, normalized)
}

export async function listPlatformWorkspaces() {
  if (!cloudPersistenceEnabled) throw new Error('Platform admin requires cloud persistence.')
  const { data: agencies, error: agenciesError } = await supabase.from('agencies').select('id,name,created_at,updated_at').order('created_at', { ascending: false })
  if (agenciesError) throw new Error('Could not list platform workspaces: ' + agenciesError.message)
  const { data: stores, error: storesError } = await supabase.from('workspace_stores').select('tenant_id,store_key,updated_at')
  if (storesError) throw new Error('Could not read workspace store metadata: ' + storesError.message)
  const { data: memberships, error: membershipsError } = await supabase.from('workspace_memberships').select('tenant_id,status')
  if (membershipsError) throw new Error('Could not read workspace membership metadata: ' + membershipsError.message)
  const storesByTenant = new Map()
  for (const row of stores || []) {
    const current = storesByTenant.get(row.tenant_id) || { storeKeys: [], lastUpdatedAt: null }
    current.storeKeys.push(row.store_key)
    if (!current.lastUpdatedAt || row.updated_at > current.lastUpdatedAt) current.lastUpdatedAt = row.updated_at
    storesByTenant.set(row.tenant_id, current)
  }
  const memberCounts = new Map()
  for (const row of memberships || []) if (row.status === 'active') memberCounts.set(row.tenant_id, (memberCounts.get(row.tenant_id) || 0) + 1)
  return (agencies || []).map((agency) => ({
    id: agency.id,
    name: agency.name,
    createdAt: agency.created_at,
    updatedAt: agency.updated_at,
    activeMembers: memberCounts.get(agency.id) || 0,
    stores: storesByTenant.get(agency.id)?.storeKeys || [],
    lastUpdatedAt: storesByTenant.get(agency.id)?.lastUpdatedAt || agency.updated_at || null,
    isCurrentTenant: agency.id === tenantId,
  }))
}

export async function writePlatformAdminAudit({ actorEmail, action, entityType, entityId = null, targetTenantId = null, details = {} }) {
  if (!cloudPersistenceEnabled) return
  const { error } = await supabase.from('platform_admin_audit_events').insert({
    actor_email: String(actorEmail || '').trim().toLowerCase(),
    action,
    entity_type: entityType,
    entity_id: entityId == null ? 'platform' : String(entityId),
    target_tenant_id: targetTenantId,
    details,
  })
  if (error) throw new Error('Could not record platform admin audit event: ' + error.message)
}

const validTenantId = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''))

export async function getPlatformWorkspaceDetails(targetTenantId) {
  if (!cloudPersistenceEnabled) throw new Error('Platform admin requires cloud persistence.')
  if (!validTenantId(targetTenantId)) throw new Error('Invalid workspace ID.')
  const { data: agency, error: agencyError } = await supabase.from('agencies').select('id,name,created_at,updated_at').eq('id', targetTenantId).maybeSingle()
  if (agencyError) throw new Error('Could not verify workspace: ' + agencyError.message)
  if (!agency) return null

  const { data: stores, error: storesError } = await supabase.from('workspace_stores').select('store_key,payload,updated_at').eq('tenant_id', targetTenantId)
  if (storesError) throw new Error('Could not read workspace summary: ' + storesError.message)
  const storeMap = new Map((stores || []).map((row) => [row.store_key, row.payload]))
  const settings = storeMap.get('settings') || {}
  const workspace = storeMap.get('workspace') || {}
  const rawSubscription = settings.billing?.subscription || null
  const subscription = rawSubscription ? subscriptionSummary(rawSubscription) : null
  const billingPlanId = subscription?.planId || settings.billing?.planId || settings.billingPlanId || 'free'
  const { data: memberships, error: membersError } = await supabase.from('workspace_memberships').select('role_key,status').eq('tenant_id', targetTenantId)
  if (membersError) throw new Error('Could not read workspace member summary: ' + membersError.message)
  const activeMemberships = (memberships || []).filter((row) => row.status === 'active')
  const roleCounts = activeMemberships.reduce((result, row) => {
    const role = row.role_key || 'unknown'
    result[role] = (result[role] || 0) + 1
    return result
  }, {})
  const { data: ledger, error: ledgerError } = await supabase.from('ai_credit_ledger').select('entry_type,bucket,credits_delta,month,created_at,expires_at').eq('tenant_id', targetTenantId).order('created_at', { ascending: true }).limit(10000)
  if (ledgerError) throw new Error('Could not read AI credit summary: ' + ledgerError.message)
  const now = new Date().toISOString()
  const validLedger = (ledger || []).filter((entry) => !entry.expires_at || entry.expires_at > now)
  const creditBuckets = { included: 0, purchased: 0, admin: 0, unmetered: 0 }
  for (const entry of validLedger) if (Object.hasOwn(creditBuckets, entry.bucket)) creditBuckets[entry.bucket] += Number(entry.credits_delta) || 0
  const month = now.slice(0, 7)
  const currentMonthUsage = (ledger || []).filter((entry) => entry.entry_type === 'usage' && entry.month === month).reduce((sum, entry) => sum + Math.abs(Number(entry.credits_delta) || 0), 0)
  const requirements = Array.isArray(workspace.requirements) ? workspace.requirements : []
  const candidates = Array.isArray(workspace.candidates) ? workspace.candidates : []
  const activeJobs = requirements.filter((item) => !['Closed', 'Filled', 'Cancelled', 'On Hold'].includes(item?.status)).length
  return {
    workspace: { id: agency.id, name: agency.name, createdAt: agency.created_at, updatedAt: agency.updated_at },
    plan: { planId: billingPlanId, subscriptionStatus: subscription?.status || 'free', billingInterval: subscription?.billingInterval || null,
      trialStartedAt: subscription?.trialStartedAt || null, trialEndsAt: subscription?.trialEndsAt || null,
      trialUsed: Boolean(subscription?.trialUsed || subscription?.trialStartedAt), periodEnd: subscription?.currentPeriodEnd || null },
    members: { active: activeMemberships.length, suspended: (memberships || []).filter((row) => row.status === 'suspended').length, roleCounts },
    usage: { activeJobs, candidates: candidates.length, stores: (stores || []).map((row) => row.store_key), lastUpdatedAt: (stores || []).reduce((latest, row) => !latest || row.updated_at > latest ? row.updated_at : latest, null) },
    aiCredits: { totalBalance: Object.values(creditBuckets).reduce((sum, value) => sum + value, 0), buckets: creditBuckets, usedThisMonth: currentMonthUsage, ledgerEntries: (ledger || []).length },
  }
}

const platformFeatureKeys = new Set([
  'dashboard', 'crm', 'agreements', 'requirements', 'ats', 'interviews', 'placements',
  'replacementTracking', 'invoices', 'collections', 'recruiterManagement', 'vendorManagement',
  'hierarchy', 'rolePermissions', 'reports', 'exports', 'bulkOperations', 'automation',
])
const validPlatformPlanIds = new Set(['free', 'starter', 'growth', 'professional', 'enterprise'])

async function ensureTargetWorkspaceExists(targetTenantId) {
  const { data, error } = await supabase.from('agencies').select('id').eq('id', targetTenantId).maybeSingle()
  if (error) throw new Error('Could not verify target workspace: ' + error.message)
  if (!data) throw Object.assign(new Error('Workspace not found.'), { status: 404 })
  return data
}

async function targetWorkspaceStore(targetTenantId, storeKey) {
  const { data, error } = await supabase.from('workspace_stores').select('payload,updated_at')
    .eq('tenant_id', targetTenantId).eq('store_key', storeKey).maybeSingle()
  if (error) throw new Error('Could not read target workspace store: ' + error.message)
  return data || null
}

async function saveTargetWorkspaceStore(targetTenantId, storeKey, payload) {
  const { error } = await supabase.from('workspace_stores').upsert({
    tenant_id: targetTenantId, store_key: storeKey, payload, updated_at: new Date().toISOString(),
  }, { onConflict: 'tenant_id,store_key' })
  if (error) throw new Error('Could not save target workspace store: ' + error.message)
}

export async function getPlatformWorkspaceControls(targetTenantId) {
  if (!cloudPersistenceEnabled) throw new Error('Platform admin requires cloud persistence.')
  if (!validTenantId(targetTenantId)) throw new Error('Invalid workspace ID.')
  await ensureTargetWorkspaceExists(targetTenantId)
  const { data, error } = await supabase.from('platform_workspace_controls').select('*').eq('tenant_id', targetTenantId).maybeSingle()
  if (error) throw new Error('Could not read workspace controls: ' + error.message)
  return data || { tenant_id: targetTenantId, status: 'active', feature_overrides: {}, reason: null, suspended_at: null, suspended_by_email: null }
}

export async function updatePlatformWorkspaceControls({ targetTenantId, actorEmail, status, featureOverrides, reason }) {
  if (!validTenantId(targetTenantId)) throw new Error('Invalid workspace ID.')
  if (status !== undefined && !['active', 'suspended'].includes(status)) throw new TypeError('Choose active or suspended status.')
  if (featureOverrides !== undefined) {
    if (!featureOverrides || typeof featureOverrides !== 'object' || Array.isArray(featureOverrides)
      || Object.keys(featureOverrides).some((key) => !platformFeatureKeys.has(key))
      || Object.values(featureOverrides).some((value) => typeof value !== 'boolean' && !['basic', 'limited', 'standard', 'full', 'configurable', 'advanced'].includes(value))) {
      throw new TypeError('Feature overrides contain an invalid key or value.')
    }
  }
  const cleanReason = reason == null ? null : String(reason).trim().slice(0, 300)
  if ((status !== undefined || (featureOverrides && Object.keys(featureOverrides).length)) && (!cleanReason || cleanReason.length < 3)) {
    throw new TypeError('A reason of at least 3 characters is required for this control change.')
  }
  const prior = await getPlatformWorkspaceControls(targetTenantId)
  const next = {
    tenant_id: targetTenantId,
    status: status ?? prior.status,
    feature_overrides: featureOverrides ?? prior.feature_overrides ?? {},
    reason: cleanReason ?? prior.reason ?? null,
    suspended_at: status === 'suspended' ? (prior.status === 'suspended' ? prior.suspended_at : new Date().toISOString()) : null,
    suspended_by_email: status === 'suspended' ? String(actorEmail || '').trim().toLowerCase() : null,
    updated_at: new Date().toISOString(),
    updated_by_email: String(actorEmail || '').trim().toLowerCase(),
  }
  const { error } = await supabase.from('platform_workspace_controls').upsert(next, { onConflict: 'tenant_id' })
  if (error) throw new Error('Could not update workspace controls: ' + error.message)
  if (featureOverrides !== undefined) {
    const store = await targetWorkspaceStore(targetTenantId, 'settings')
    const settings = store?.payload || {}
    const billing = settings.billing || {}
    await saveTargetWorkspaceStore(targetTenantId, 'settings', { ...settings, billing: { ...billing, platformEntitlementOverrides: { ...(billing.platformEntitlementOverrides || {}), features: next.feature_overrides } } })
  }
  return next
}

export async function setPlatformWorkspacePlan({ targetTenantId, planId, actorEmail, reason }) {
  if (!validTenantId(targetTenantId)) throw new Error('Invalid workspace ID.')
  await ensureTargetWorkspaceExists(targetTenantId)
  if (!validPlatformPlanIds.has(planId)) throw new TypeError('Choose a valid RecruitOS plan.')
  const cleanReason = String(reason || '').trim()
  if (cleanReason.length < 3 || cleanReason.length > 300) throw new TypeError('Plan change reason must be between 3 and 300 characters.')
  const store = await targetWorkspaceStore(targetTenantId, 'settings')
  const settings = store?.payload || {}
  const billing = settings.billing || {}
  const now = new Date().toISOString()
  const priorSubscription = billing.subscription || {}
  const subscription = planId === 'free'
    ? switchToFree(priorSubscription, new Date(now))
    : {
      ...subscriptionSummary(priorSubscription),
      status: 'active',
      planId,
      billingInterval: null,
      startedAt: priorSubscription.startedAt || now,
      currentPeriodStart: now,
      currentPeriodEnd: null,
      cancelledAt: null,
      updatedAt: now,
    }
  const nextSettings = { ...settings, billing: { ...billing, planId, subscription, platformPlanOverrideReason: cleanReason, platformPlanOverrideByEmail: String(actorEmail || '').trim().toLowerCase() } }
  await saveTargetWorkspaceStore(targetTenantId, 'settings', nextSettings)
  return { planId, subscriptionStatus: subscription.status, updatedAt: now }
}

export async function managePlatformWorkspaceTrial({ targetTenantId, action, days, actorEmail, reason }) {
  if (!validTenantId(targetTenantId)) throw new Error('Invalid workspace ID.')
  await ensureTargetWorkspaceExists(targetTenantId)
  const store = await targetWorkspaceStore(targetTenantId, 'settings')
  const settings = store?.payload || {}
  const billing = settings.billing || {}
  const current = subscriptionSummary(billing.subscription || {})
  const cleanReason = String(reason || '').trim()
  if (cleanReason.length < 3 || cleanReason.length > 300) throw new TypeError('Trial management reason must be between 3 and 300 characters.')
  const now = new Date()
  let subscription
  if (action === 'end') {
    if (current.status !== 'trialing') throw new TypeError('Only an active trial can be ended.')
    subscription = switchToFree(current, now)
  } else if (action === 'extend') {
    const extensionDays = Number(days)
    if (current.status !== 'trialing' || !current.trialEndsAt) throw new TypeError('Only an active trial can be extended.')
    if (!Number.isInteger(extensionDays) || extensionDays < 1 || extensionDays > 30) throw new TypeError('Trial extension must be 1 to 30 days.')
    const end = new Date(new Date(current.trialEndsAt).getTime() + extensionDays * 86400000).toISOString()
    subscription = { ...current, trialEndsAt: end, currentPeriodEnd: end, updatedAt: now.toISOString() }
  } else throw new TypeError('Choose extend or end.')
  await saveTargetWorkspaceStore(targetTenantId, 'settings', { ...settings, billing: { ...billing, planId: subscription.planId, subscription, platformTrialOverrideReason: cleanReason, platformTrialOverrideByEmail: String(actorEmail || '').trim().toLowerCase() } })
  return { action, trialEndsAt: subscription.trialEndsAt, status: subscription.status, updatedAt: subscription.updatedAt }
}

export async function adjustPlatformWorkspaceCredits({ targetTenantId, creditsDelta, reason, actorEmail }) {
  if (!validTenantId(targetTenantId)) throw new Error('Invalid workspace ID.')
  await ensureTargetWorkspaceExists(targetTenantId)
  const delta = Number(creditsDelta)
  const cleanReason = String(reason || '').trim()
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 10000) throw new TypeError('Credit adjustment must be a non-zero integer between -10,000 and 10,000.')
  if (cleanReason.length < 3 || cleanReason.length > 300) throw new TypeError('Reason must be between 3 and 300 characters.')
  if (delta < 0) {
    const { data: entries, error: balanceError } = await supabase.from('ai_credit_ledger').select('bucket,credits_delta,expires_at').eq('tenant_id', targetTenantId)
    if (balanceError) throw new Error('Could not verify AI credit balance: ' + balanceError.message)
    const now = new Date().toISOString()
    const adminBalance = (entries || []).filter((entry) => entry.bucket === 'admin' && (!entry.expires_at || entry.expires_at > now)).reduce((sum, entry) => sum + (Number(entry.credits_delta) || 0), 0)
    if (Math.abs(delta) > adminBalance) throw new TypeError('Cannot remove more than the existing platform-admin granted credit balance.')
  }
  const idempotencyKey = 'platform-admin:' + randomUUID()
  const { data, error } = await supabase.rpc('recruitos_ai_credit_adjust', {
    p_tenant_id: targetTenantId,
    p_credits_delta: delta,
    p_reason: cleanReason,
    p_actor_id: String(actorEmail || '').trim().toLowerCase(),
    p_idempotency_key: idempotencyKey,
  })
  if (error) throw new Error('Could not adjust workspace AI credits: ' + error.message)
  return data
}

export async function listPlatformWorkspaceAudit(targetTenantId, limit = 100) {
  if (!validTenantId(targetTenantId)) throw new Error('Invalid workspace ID.')
  await ensureTargetWorkspaceExists(targetTenantId)
  const boundedLimit = Math.min(500, Math.max(1, Number(limit) || 100))
  const { data, error } = await supabase.from('platform_admin_audit_events').select('*')
    .eq('target_tenant_id', targetTenantId).order('created_at', { ascending: false }).limit(boundedLimit)
  if (error) throw new Error('Could not read workspace audit history: ' + error.message)
  return data || []
}
