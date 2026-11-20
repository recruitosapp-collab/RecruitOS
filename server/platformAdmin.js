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
  const rows = membershipRows(users)
  if (!rows.length) return { enabled: true, synced: 0 }
  const { error } = await supabase.from('workspace_memberships').upsert(rows, { onConflict: 'tenant_id,user_id' })
  if (error) throw new Error('Workspace membership sync failed: ' + error.message)
  const currentIds = new Set(rows.map((row) => row.user_id))
  const { data: existing, error: lookupError } = await supabase.from('workspace_memberships').select('user_id').eq('tenant_id', tenantId)
  if (lookupError) throw new Error('Workspace membership reconciliation failed: ' + lookupError.message)
  const removedIds = (existing || []).map((row) => row.user_id).filter((id) => !currentIds.has(id))
  if (removedIds.length) {
    const { error: suspendError } = await supabase.from('workspace_memberships').update({ status: 'suspended', updated_at: new Date().toISOString() }).eq('tenant_id', tenantId).in('user_id', removedIds)
    if (suspendError) throw new Error('Could not suspend removed workspace memberships: ' + suspendError.message)
  }
  return { enabled: true, synced: rows.length, suspended: removedIds.length }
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
    entity_id: entityId == null ? null : String(entityId),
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
  const users = Array.isArray(storeMap.get('users')) ? storeMap.get('users') : []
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
