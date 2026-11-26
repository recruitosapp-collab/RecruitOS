import { createClient } from '@supabase/supabase-js'
import { basename, resolve } from 'node:path'
import { currentTenantId } from './tenantContext.js'
import { persistBankStatementWorkspace } from './bankStatementPersistence.js'
import { persistCollectionFinanceWorkspace } from './collectionFinancePersistence.js'
import { persistClientRegistryWorkspace } from './clientRegistryPersistence.js'
import { persistAgreementRegistryWorkspace } from './agreementRegistryPersistence.js'
import { persistCandidateRegistryWorkspace } from './candidateRegistryPersistence.js'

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

function activeTenantId() {
  return currentTenantId() || tenantId
}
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

export async function readCloudStore(filePath) {
  const storeKey = storeKeyForFile(filePath)
  const { data, error } = await supabase
    .from('workspace_stores')
    .select('payload')
    .eq('tenant_id', activeTenantId())
    .eq('store_key', storeKey)
    .maybeSingle()
  if (error) throw new Error(`Could not read RecruitOS cloud store (${storeKey}): ${error.message}`)
  return data?.payload ?? null
}

export async function writeCloudStore(filePath, payload) {
  const storeKey = storeKeyForFile(filePath)
  const { error } = await supabase
    .from('workspace_stores')
    .upsert({ tenant_id: activeTenantId(), store_key: storeKey, payload, updated_at: new Date().toISOString() }, { onConflict: 'tenant_id,store_key' })
  if (error) throw new Error(`Could not save RecruitOS cloud store (${storeKey}): ${error.message}`)
}

export async function writeCloudBankStatementWorkspace(expectedWorkspace, nextWorkspace) {
  if (!cloudPersistenceEnabled || !supabase) {
    const error = new Error('Durable bank statement persistence is unavailable.')
    error.code = 'BANK_STATEMENT_PERSISTENCE_UNAVAILABLE'
    throw error
  }
  return persistBankStatementWorkspace({
    rpc: (name, args) => supabase.rpc(name, args),
    tenantId: activeTenantId(),
    expectedWorkspace: expectedWorkspace ?? null,
    nextWorkspace,
  })
}


export async function writeCloudCollectionFinanceWorkspace(expectedWorkspace, nextWorkspace) {
  if (!cloudPersistenceEnabled || !supabase) {
    const error = new Error('Durable collection finance persistence is unavailable.')
    error.code = 'COLLECTION_FINANCE_PERSISTENCE_UNAVAILABLE'
    throw error
  }
  return persistCollectionFinanceWorkspace({
    rpc: (name, args) => supabase.rpc(name, args),
    tenantId: activeTenantId(),
    expectedWorkspace: expectedWorkspace ?? null,
    nextWorkspace,
  })
}


export async function writeCloudClientRegistryWorkspace(expectedWorkspace, nextWorkspace, actorId) {
  if (!cloudPersistenceEnabled || !supabase) {
    const error = new Error('Durable client CRM persistence is unavailable.')
    error.code = 'CLIENT_REGISTRY_PERSISTENCE_UNAVAILABLE'
    throw error
  }
  return persistClientRegistryWorkspace({
    rpc: (name, args) => supabase.rpc(name, args),
    tenantId: activeTenantId(),
    actorId,
    expectedWorkspace: expectedWorkspace ?? null,
    nextWorkspace,
  })
}

export async function writeCloudAgreementRegistryWorkspace(expectedWorkspace, nextWorkspace, actorId) {
  if (!cloudPersistenceEnabled || !supabase) {
    const error = new Error('Durable agreement registry persistence is unavailable.')
    error.code = 'AGREEMENT_REGISTRY_PERSISTENCE_UNAVAILABLE'
    throw error
  }
  return persistAgreementRegistryWorkspace({
    rpc: (name, args) => supabase.rpc(name, args),
    tenantId: activeTenantId(),
    actorId,
    expectedWorkspace: expectedWorkspace ?? null,
    nextWorkspace,
  })
}

export async function writeCloudCandidateRegistryWorkspace(expectedWorkspace, nextWorkspace, actorId, auditEvents) {
  if (!cloudPersistenceEnabled || !supabase) {
    const error = new Error('Durable candidate registry persistence is unavailable.')
    error.code = 'CANDIDATE_REGISTRY_PERSISTENCE_UNAVAILABLE'
    throw error
  }
  return persistCandidateRegistryWorkspace({
    rpc: (name, args) => supabase.rpc(name, args),
    tenantId: activeTenantId(),
    actorId,
    expectedWorkspace: expectedWorkspace ?? null,
    nextWorkspace,
    auditEvents,
  })
}
