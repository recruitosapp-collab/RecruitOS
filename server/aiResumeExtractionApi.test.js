import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const api = await readFile(new URL('./index.js', import.meta.url), 'utf8')
const ui = await readFile(new URL('../src/AIAssistant.jsx', import.meta.url), 'utf8')

test('resume extraction is behind authenticated AI workspace authorization', () => {
  const ai = api.indexOf("url.pathname.startsWith('/api/ai/')")
  const actor = api.indexOf('const actor = await authenticatedUser(request)', ai)
  const permission = api.indexOf("roleCan(actor, 'AI Assistant')", actor)
  const route = api.indexOf("url.pathname === '/api/ai/extract-resume'", permission)
  assert.ok(ai >= 0 && actor > ai && permission > actor && route > permission)
})

test('extraction route is bounded, metadata-audited and does not persist files or spend AI credits', () => {
  const start = api.indexOf("url.pathname === '/api/ai/extract-resume'")
  const end = api.indexOf("url.pathname === '/api/ai/models'", start)
  const route = api.slice(start, end)
  assert.match(route, /MAX_RESUME_BYTES/)
  assert.match(route, /extractResumeText/)
  assert.match(route, /persistAuditEvents/)
  assert.match(route, /local_only/)
  assert.doesNotMatch(route, /writePrivateFile|reserveAiCredit|commitAiCreditUsage|fetch\(/)
})

test('AI workspace exposes supported file types and keeps extraction separate from generation', () => {
  assert.match(ui, /accept="\.pdf,\.docx,\.txt/)
  assert.match(ui, /\/api\/ai\/extract-resume/)
  assert.match(ui, /The file itself is not saved/)
  assert.match(ui, /Generate draft/)
  const start = ui.indexOf('const handleResumeUpload')
  const end = ui.indexOf('const buildPrompt', start)
  const handler = ui.slice(start, end)
  assert.doesNotMatch(handler, /setDocuments|writeDocument|\/api\/ai\/generate/)
})
