import test from 'node:test'
import assert from 'node:assert/strict'
import { clientFormStatusOptions } from '../src/clientStatusOptions.js'

test('client form status choices preserve every supported persisted status', () => {
  assert.deepEqual([...clientFormStatusOptions], ['Lead', 'Active', 'Paused', 'Inactive'])
  assert.equal(clientFormStatusOptions.includes('All'), false)
})
