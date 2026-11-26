import test from 'node:test'
import assert from 'node:assert/strict'
import { persistClientRegistryWorkspace } from './clientRegistryPersistence.js'

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
const workspace = { clients: [], workspaceData: {} }

test('calls the client registry RPC with the request-scoped tenant and server actor', async () => {
  let call
  const result = await persistClientRegistryWorkspace({
    rpc: async (name, args) => { call = { name, args }; return { data: { ok: true, client_count: 0 } } },
    tenantId: tenantId.toUpperCase(), actorId: 'user-1', expectedWorkspace: null, nextWorkspace: workspace,
  })
  assert.equal(call.name, 'recruitos_record_client_registry')
  assert.equal(call.args.p_tenant_id, tenantId)
  assert.equal(call.args.p_actor_id, 'user-1')
  assert.equal(result.ok, true)
})

test('rejects invalid tenant, actor and workspace before calling RPC', async () => {
  const rpc = async () => { throw new Error('must not be called') }
  await assert.rejects(() => persistClientRegistryWorkspace({ rpc, tenantId: 'tenant', actorId: 'u', nextWorkspace: workspace }), { code: 'CLIENT_REGISTRY_TENANT_INVALID' })
  await assert.rejects(() => persistClientRegistryWorkspace({ rpc, tenantId, actorId: '', nextWorkspace: workspace }), { code: 'CLIENT_REGISTRY_ACTOR_INVALID' })
  await assert.rejects(() => persistClientRegistryWorkspace({ rpc, tenantId, actorId: 'u', nextWorkspace: {} }), { code: 'CLIENT_REGISTRY_SNAPSHOT_INVALID' })
})

test('fails closed when RPC is unavailable or returns an error', async () => {
  await assert.rejects(() => persistClientRegistryWorkspace({ tenantId, actorId: 'u', nextWorkspace: workspace }), { code: 'CLIENT_REGISTRY_RPC_UNAVAILABLE' })
  await assert.rejects(() => persistClientRegistryWorkspace({
    rpc: async () => ({ error: { code: '40001' } }), tenantId, actorId: 'u', nextWorkspace: workspace,
  }), { code: '40001' })
})

test('maps missing RPC schema errors to a client registry unavailable code', async () => {
  await assert.rejects(() => persistClientRegistryWorkspace({
    rpc: async () => ({ error: { code: 'PGRST202' } }), tenantId, actorId: 'u', nextWorkspace: workspace,
  }), { code: 'CLIENT_REGISTRY_PERSISTENCE_UNAVAILABLE' })
})

test('rejects a malformed successful RPC response', async () => {
  await assert.rejects(() => persistClientRegistryWorkspace({
    rpc: async () => ({ data: { ok: false } }), tenantId, actorId: 'u', nextWorkspace: workspace,
  }), { code: 'CLIENT_REGISTRY_PERSISTENCE_INVALID' })
})
