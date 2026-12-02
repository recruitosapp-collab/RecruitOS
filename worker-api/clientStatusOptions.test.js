import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { clientFormStatusOptions } from '../src/clientStatusOptions.js'

test('client form status choices preserve every supported persisted status', () => {
  assert.deepEqual(clientFormStatusOptions, ['Lead', 'Active', 'Paused', 'Inactive'])
  assert.equal(clientFormStatusOptions.includes('All'), false)

  const component = readFileSync(new URL('../src/ClientsCRM.jsx', import.meta.url), 'utf8')
  assert.match(component, /import\s+\{\s*clientFormStatusOptions\s*\}\s+from\s+['"]\.\/clientStatusOptions['"]/)
  assert.match(component, /clientFormStatusOptions\.map/)
})
