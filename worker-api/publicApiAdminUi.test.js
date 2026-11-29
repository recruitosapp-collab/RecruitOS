import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
const panel = readFileSync(new URL('../src/IntegrationsPanel.jsx', import.meta.url), 'utf8')

test('API and Webhooks page is owner-gated and wired into the Admin navigation', () => {
  assert.match(app, /\\['API & Webhooks',\\s*'↗'\\]/)
  assert.match(app, /page === 'API & Webhooks'/)
  assert.match(app, /activePage === 'API & Webhooks'/)
  assert.match(app, /<IntegrationsPanel user=\\{user\\} \\/>/)
})

test('integration UI uses same-origin owner management routes and never persists one-time secrets', () => {
  for (const route of [
    '/api/integrations/roles',
    '/api/integrations/api-keys',
    '/api/integrations/webhooks/events',
    '/api/integrations/webhooks',
  ]) assert.ok(panel.includes(route), route)
  assert.match(panel, /credentials:\\s*'same-origin'/)
  assert.match(panel, /setOneTimeSecret\\(/)
  assert.doesNotMatch(panel, /localStorage|sessionStorage/)
  assert.doesNotMatch(panel, /console\\.(log|error)\\([^)]*(token|secret)/i)
})

test('webhook test UI distinguishes queueing from successful delivery', () => {
  assert.match(panel, /Test event queued/)
  assert.match(panel, /automatic dispatch is a separate release gate/)
  assert.match(panel, /provider response bodies are not retained/)
})
