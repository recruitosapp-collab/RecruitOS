import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const serverSource = await readFile(new URL('./index.js', import.meta.url), 'utf8')
const inventory = await readFile(new URL('../docs/cloudflare-api-route-parity-inventory.md', import.meta.url), 'utf8')
const workerSource = await readFile(new URL('../worker.js', import.meta.url), 'utf8')
const workerTests = await readFile(new URL('../worker.test.js', import.meta.url), 'utf8')

const structuralPrefixes = new Set(['/api/', '/api/ai/', '/api/auth', '/api/platform-admin'])
const localOllamaUpstreamPaths = new Set(['/api/tags', '/api/chat'])
const literalPaths = [...new Set(
  [...serverSource.matchAll(/[\x27\x22\x60](\/api\/[^\x27\x22\x60\s]*)[\x27\x22\x60]/g)].map((match) => match[1]),
)].filter((path) => !structuralPrefixes.has(path) && !localOllamaUpstreamPaths.has(path)).sort()

const dynamicMatcherNames = [...serverSource.matchAll(/const\s+(\w+)\s*=\s*url\.pathname\.match\(/g)]
  .map((match) => match[1])
  .sort()
const expectedDynamicMatcherNames = [
  'auditMatch',
  'controlsMatch',
  'creditsMatch',
  'detailMatch',
  'documentRoute',
  'match',
  'planMatch',
  'retentionRoute',
  'roleMatch',
  'trialMatch',
]

const dynamicTemplates = [
  '/api/platform-admin/workspaces/:tenantId/controls',
  '/api/platform-admin/workspaces/:tenantId/plan',
  '/api/platform-admin/workspaces/:tenantId/trial',
  '/api/platform-admin/workspaces/:tenantId/credits',
  '/api/platform-admin/workspaces/:tenantId/audit',
  '/api/platform-admin/workspaces/:tenantId/details',
  '/api/roles/:id',
  '/api/users/:id',
  '/api/documents/:id/retention',
  '/api/documents/:id',
]

test('every literal API path in server/index.js is recorded in the Worker parity inventory', () => {
  const missing = literalPaths.filter((path) => !inventory.includes(path))
  assert.deepEqual(missing, [], `Undocumented Node API path(s): ${missing.join(', ')}`)
})

test('every dynamic route matcher in server/index.js is enumerated and documented', () => {
  assert.deepEqual(dynamicMatcherNames, expectedDynamicMatcherNames)
  const missing = dynamicTemplates.filter((path) => !inventory.includes(path))
  assert.deepEqual(missing, [], `Undocumented dynamic Node API path(s): ${missing.join(', ')}`)
})

test('local Ollama upstream paths are not treated as RecruitOS API endpoints', () => {
  assert.match(serverSource, /127\.0\.0\.1:11434\/api\/tags/)
  assert.match(serverSource, /127\.0\.0\.1:11434\/api\/chat/)
  assert.ok(!literalPaths.includes('/api/tags'))
  assert.ok(!literalPaths.includes('/api/chat'))
})

test('new resume extraction and document retention endpoints are included in the parity inventory', () => {
  assert.ok(literalPaths.includes('/api/ai/extract-resume'))
  assert.ok(literalPaths.includes('/api/documents/retention/review-required'))
})

test('the production /api/health alias is Worker-native and has no-upstream regression coverage', () => {
  assert.match(workerSource, /incomingUrl\.pathname === '\/api\/edge-health' \|\| incomingUrl\.pathname === '\/api\/health'/)
  assert.match(workerTests, /serves the production \/api\/health endpoint from Cloudflare without contacting Render/)
  assert.match(workerTests, /restricts \/api\/health to GET/)
})
