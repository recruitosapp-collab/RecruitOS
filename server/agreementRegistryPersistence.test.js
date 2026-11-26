import test from 'node:test'
import assert from 'node:assert/strict'
import { persistAgreementRegistryWorkspace } from './agreementRegistryPersistence.js'

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
const workspace = { clients: [], requirements: [], workspaceData: { Agreements: [] } }

test('calls the requirement registry RPC with request-scoped tenant and authenticated actor', async () => {
  let call
  const result = await persistAgreementRegistryWorkspace({
    rpc: async (name, args) => { call = { name, args }; return { data: { ok: true, requirement_count: 0 } } },
    tenantId: tenantId.toUpperCase(), actorId: 'user-1', expectedWorkspace: null, nextWorkspace: workspace,
  })
  assert.equal(call.name, 'recruitos_record_requirement_registry')
  assert.equal(call.args.p_tenant_id, tenantId)
  assert.equal(call.args.p_actor_id, 'user-1')
  assert.equal(result.ok, true)
})

test('rejects invalid tenant, actor and workspace before calling RPC', async () => {
  const rpc = async () => { throw new Error('must not be called') }
  await assert.rejects(() => persistAgreementRegistryWorkspace({ rpc, tenantId: 'tenant', actorId: 'u', nextWorkspace: workspace }), { code: 'REQUIREMENT_REGISTRY_TENANT_INVALID' })
  await assert.rejects(() => persistAgreementRegistryWorkspace({ rpc, tenantId, actorId: '', nextWorkspace: workspace }), { code: 'REQUIREMENT_REGISTRY_ACTOR_INVALID' })
  await assert.rejects(() => persistAgreementRegistryWorkspace({ rpc, tenantId, actorId: 'u', nextWorkspace: {} }), { code: 'REQUIREMENT_REGISTRY_SNAPSHOT_INVALID' })
  await assert.rejects(() => persistAgreementRegistryWorkspace({ rpc, tenantId, actorId: 'u', nextWorkspace: { clients: [], workspaceData: { Agreements: [] } } }), { code: 'REQUIREMENT_REGISTRY_SNAPSHOT_INVALID' })
})

test('fails closed when the RPC is unavailable or returns a database error', async () => {
  await assert.rejects(() => persistAgreementRegistryWorkspace({ tenantId, actorId: 'u', nextWorkspace: workspace }), { code: 'REQUIREMENT_REGISTRY_RPC_UNAVAILABLE' })
  await assert.rejects(() => persistAgreementRegistryWorkspace({
    rpc: async () => ({ error: { code: '40001' } }), tenantId, actorId: 'u', nextWorkspace: workspace,
  }), { code: '40001' })
})

test('maps missing RPC/schema errors to an unavailable code', async () => {
  await assert.rejects(() => persistAgreementRegistryWorkspace({
    rpc: async () => ({ error: { code: 'PGRST202' } }), tenantId, actorId: 'u', nextWorkspace: workspace,
  }), { code: 'REQUIREMENT_REGISTRY_PERSISTENCE_UNAVAILABLE' })
})

test('rejects a malformed successful RPC response', async () => {
  await assert.rejects(() => persistAgreementRegistryWorkspace({
    rpc: async () => ({ data: { ok: false } }), tenantId, actorId: 'u', nextWorkspace: workspace,
  }), { code: 'REQUIREMENT_REGISTRY_PERSISTENCE_INVALID' })
})
