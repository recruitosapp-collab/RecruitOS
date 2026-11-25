import { createClient } from '@supabase/supabase-js'
import { basename, resolve } from 'node:path'
import { isValidTenantId, requireTenantId } from './tenantContext.js'

const localDefaultTenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
const storeKeyByFileName = new Map([
  ['users.json', 'users'],
  ['workspace.json', 'workspace'],
  ['documents.json', 'documents'],
  ['roles.json', 'roles'],
  ['sessions.json', 'sessions'],
  ['audit-events.json', 'audit-events'],
  ['settings.json', 'settings'],
])

const projectUrl = process.env.SUPABASE_URL?.trim()
const secretKey = process.env.SUPABASE_SECRET_KEY?.trim()
export const tenantId = process.env.RECRUITOS_PLATFORM_ADMIN_TENANT_ID?.trim() || process.env.RECRUITOS_TENANT_ID?.trim() || (process.env.NODE_ENV === 'production' ? null : localDefaultTenantId)
export const privateDocumentsBucket = process.env.RECRUITOS_PRIVATE_DOCUMENTS_BUCKET?.trim() || 'recruitos-private-documents'
export const cloudPersistenceEnabled = Boolean(projectUrl && secretKey)

if (process.env.NODE_ENV === 'production' && !cloudPersistenceEnabled) {
  throw new Error('Production requires SUPABASE_URL and SUPABASE_SECRET_KEY; local file persistence is disabled.')
}
if (process.env.NODE_ENV === 'production' && !tenantId) {
  throw new Error('Production requires RECRUITOS_PLATFORM_ADMIN_TENANT_ID (or legacy RECRUITOS_TENANT_ID) for Platform Admin state.')
}
if (process.env.NODE_ENV === 'production' && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantId)) {
  throw new Error('Platform Admin tenant ID must be a valid UUID.')
}

export const supabase = cloudPersistenceEnabled
  ? createClient(projectUrl, secretKey, { auth: { autoRefreshToken: false, persistSession: false } })
  : null

export function storeKeyForFile(filePath) {
  const key = storeKeyByFileName.get(basename(resolve(filePath)))
  if (!key) throw new Error('Unknown RecruitOS persistence store.')
  return key
}

/**
 * Creates the server-side workspace-store adapter. The tenant is resolved for
 * every operation, after any asynchronous work in the caller, rather than
 * captured when the adapter is created. Production uses requireTenantId(), so
 * only the active AsyncLocalStorage request context can select a tenant.
 */
export function createCloudStoreRepository({ client, resolveTenantId = requireTenantId } = {}) {
  if (typeof resolveTenantId !== 'function') throw new TypeError('A tenant-context resolver is required.')

  function tenantForOperation() {
    const scopedTenantId = resolveTenantId()
    if (!isValidTenantId(scopedTenantId)) {
      throw new Error('Tenant context is missing or invalid; refusing tenant-scoped data access.')
    }
    return scopedTenantId
  }

  return Object.freeze({
    async readStore(filePath) {
      const scopedTenantId = tenantForOperation()
      const storeKey = storeKeyForFile(filePath)
      if (!client) throw new Error('RecruitOS cloud persistence is not configured.')
      const { data, error } = await client
        .from('workspace_stores')
        .select('payload')
        .eq('tenant_id', scopedTenantId)
        .eq('store_key', storeKey)
        .maybeSingle()
      if (error) throw new Error(`Could not read RecruitOS cloud store (${storeKey}): ${error.message}`)
      return data?.payload ?? null
    },

    async writeStore(filePath, payload) {
      const scopedTenantId = tenantForOperation()
      const storeKey = storeKeyForFile(filePath)
      if (!client) throw new Error('RecruitOS cloud persistence is not configured.')
      const { error } = await client
        .from('workspace_stores')
        .upsert({ tenant_id: scopedTenantId, store_key: storeKey, payload, updated_at: new Date().toISOString() }, { onConflict: 'tenant_id,store_key' })
      if (error) throw new Error(`Could not save RecruitOS cloud store (${storeKey}): ${error.message}`)
    },
  })
}

const cloudStoreRepository = createCloudStoreRepository({ client: supabase })

export async function readCloudStore(filePath) {
  return cloudStoreRepository.readStore(filePath)
}

export async function writeCloudStore(filePath, payload) {
  return cloudStoreRepository.writeStore(filePath, payload)
}
