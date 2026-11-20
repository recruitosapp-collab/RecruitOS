import { cloudPersistenceEnabled, supabase, tenantId } from './cloudStore.js'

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
