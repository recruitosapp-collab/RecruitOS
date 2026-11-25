import test from 'node:test'
import assert from 'node:assert/strict'
import { readCloudStore, writeCloudStore, storeKeyForFile } from './cloudStore.js'

test('cloud store reads and writes fail closed without request-scoped tenant context', async () => {
  await assert.rejects(() => readCloudStore('/tmp/workspace.json'), /Tenant context is missing/)
  await assert.rejects(() => writeCloudStore('/tmp/workspace.json', { clients: [] }), /Tenant context is missing/)
})

test('cloud store accepts only the known persistence files', () => {
  assert.equal(storeKeyForFile('/tmp/workspace.json'), 'workspace')
  assert.throws(() => storeKeyForFile('/tmp/unknown.json'), /Unknown RecruitOS persistence store/)
})
