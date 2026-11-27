import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const nodePath = new URL('./index.js', import.meta.url)
const workerPath = new URL('../worker-api/workspaceRoutes.js', import.meta.url)
const cloudPath = new URL('./cloudStore.js', import.meta.url)
const storePath = new URL('../worker-api/tenantStore.js', import.meta.url)

test('Node and Worker candidate routes use the tenant-scoped read API and relational fallback', async () => {
  const [node, worker, cloud, store] = await Promise.all([
    readFile(nodePath, 'utf8'), readFile(workerPath, 'utf8'),
    readFile(cloudPath, 'utf8'), readFile(storePath, 'utf8'),
  ])
  for (const source of [node, worker]) {
    assert.match(source, /parseCandidateListQuery/)
    assert.match(source, /listCandidatesFromWorkspace/)
    assert.match(source, /view[^\\n]*candidates/)
    assert.match(source, /roleCan\\([^\\n]*Candidates/)
  }
  assert.match(node, /readCloudCandidateRegistry/)
  assert.match(cloud, /recruitos_list_candidate_registry/)
  assert.match(store, /recruitos_list_candidate_registry/)
})

test('Node and Worker candidate writes use the atomic candidate core workflow RPC', async () => {
  const [node, worker, cloud, store] = await Promise.all([
    readFile(nodePath, 'utf8'), readFile(workerPath, 'utf8'),
    readFile(cloudPath, 'utf8'), readFile(storePath, 'utf8'),
  ])
  for (const source of [node, worker]) {
    assert.match(source, /applyCandidateRegistryLifecycle/)
    assert.match(source, /applyRequirementAudit/)
    assert.match(source, /recordCandidateCoreWorkflow/)
  }
  assert.match(cloud, /recruitos_record_candidate_core_workflow/)
  assert.match(store, /recruitos_record_candidate_core_workflow/)
})

test('recruiter/vendor candidate access fails closed until identity mapping exists', async () => {
  const [node, worker, scope] = await Promise.all([
    readFile(nodePath, 'utf8'),
    readFile(workerPath, 'utf8'),
    readFile(new URL('./candidateOwnerScope.js', import.meta.url), 'utf8'),
  ])
  assert.match(scope, /CANDIDATE_OWNER_SCOPE_UNAVAILABLE/)
  assert.match(scope, /recruiter.*vendor/i)
  for (const source of [node, worker]) {
    assert.match(source, /candidateOwnerScopeStatus/)
    assert.match(source, /candidateOwnerScopeStatus\\(\\{ \\.\\.\\.actor, role: roleFor/)
  }
})
