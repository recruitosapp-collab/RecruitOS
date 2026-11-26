import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const api = await readFile(new URL('./index.js', import.meta.url), 'utf8')
const ui = await readFile(new URL('../src/AIAssistant.jsx', import.meta.url), 'utf8')

test('resume extraction is behind authenticated AI workspace authorization', () => {
  const ai = api.indexOf("url.pathname.startsWith('/api/ai/')")
  const actor = api.indexOf('const actor = userForRequest(request)', ai)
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


test('structured resume validation is behind authenticated AI workspace authorization', () => {
  const ai = api.indexOf("url.pathname.startsWith('/api/ai/')")
  const actor = api.indexOf('const actor = userForRequest(request)', ai)
  const permission = api.indexOf("roleCan(actor, 'AI Assistant')", actor)
  const route = api.indexOf("url.pathname === '/api/ai/validate-resume-profile'", permission)
  assert.ok(ai >= 0 && actor > ai && permission > actor && route > permission)
})

test('profile validation is bounded, metadata-audited and does not persist data or spend credits', () => {
  const start = api.indexOf("url.pathname === '/api/ai/validate-resume-profile'")
  const end = api.indexOf("url.pathname === '/api/ai/models'", start)
  const route = api.slice(start, end)
  assert.match(route, /bodyOf\(request, 210_000\)/)
  assert.match(route, /sourceText.length > 80_000/)
  assert.match(route, /content.length > 120_000/)
  assert.match(route, /validateResumeProfileDraft/)
  assert.match(route, /persistAuditEvents/)
  assert.match(route, /field_count/)
  assert.doesNotMatch(route, /writePrivateFile|reserveAiCredit|commitAiCreditUsage|fetch\(/)
})

test('AI workspace asks for field-level source evidence and never imports a candidate', () => {
  assert.match(ui, /\/api\/ai\/validate-resume-profile/)
  assert.match(ui, /Validate profile evidence/)
  assert.match(ui, /exact quotation/)
  assert.match(ui, /This profile is not saved or imported/)
  const start = ui.indexOf('const validateResumeProfile')
  const end = ui.indexOf('const saveJobDescription', start)
  const handler = ui.slice(start, end)
  assert.doesNotMatch(handler, /setDocuments|writeDocument|\/api\/ai\/generate/)
})


test('locks the source and draft while profile evidence validation is in flight', () => {
  assert.match(ui, /disabled=\{profileValidating\} value=\{resumeText\}/)
  assert.match(ui, /disabled=\{profileValidating\} value=\{result\}/)
  assert.match(ui, /disabled=\{resumeExtracting \|\| profileValidating\}/)
})
