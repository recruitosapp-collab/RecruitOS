import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = await readFile(new URL('./cloudStore.js', import.meta.url), 'utf8')

test('Node cloud persistence derives its tenant from the fail-closed configuration helper', () => {
  assert.match(source, /import \{ resolveConfiguredTenantId \} from '\.\/tenantIsolation\.js'/)
  assert.match(source, /export const tenantId = resolveConfiguredTenantId\(process\.env\.RECRUITOS_TENANT_ID/)
  assert.match(source, /requireExplicit: cloudPersistenceEnabled/)
  assert.doesNotMatch(source, /process\.env\.RECRUITOS_TENANT_ID\?\.trim\(\)\s*\|\|\s*defaultTenantId/)
})
