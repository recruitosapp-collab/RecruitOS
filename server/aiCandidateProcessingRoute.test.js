import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const [server, assistant] = await Promise.all([
  readFile(new URL('./index.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/AIAssistant.jsx', import.meta.url), 'utf8'),
])

const routeStart = server.indexOf("if (request.method === 'POST' && url.pathname === '/api/ai/generate')")
const routeEnd = server.indexOf("return send(response, 404, { error: 'AI endpoint not found.' })", routeStart)
const route = routeStart >= 0 && routeEnd > routeStart ? server.slice(routeStart, routeEnd) : ''

test('match and CV routes resolve candidate data server-side and reject client-built prompts', () => {
  assert.ok(route)
  assert.match(route, /Object\.hasOwn\(input, 'prompt'\)/)
  assert.match(route, /buildCandidateMatchPrompt\(\{ workspace, requirementId: input\.requirementId, candidateIds: input\.candidateIds \}\)/)
  assert.match(route, /buildCandidateCvPrompt\(\{ workspace, candidateId: input\.candidateId, cvText: input\.cvText \}\)/)
  assert.match(route, /AI_CANDIDATE_PROMPT_NOT_ACCEPTED/)
})

test('candidate processing consent audit is persisted before local Ollama is called', () => {
  const audit = route.indexOf("auditEvent(actor, 'processing_started'")
  const model = route.indexOf("fetch('http://127.0.0.1:11434/api/tags'")
  assert.ok(audit >= 0 && model > audit)
  assert.match(route, /AI_PROCESSING_AUDIT_UNAVAILABLE/)
  assert.match(route, /candidate_ai_consent_verified/)
})

test('browser sends workspace candidate IDs, not candidate prompts, for match and CV tasks', () => {
  assert.match(assistant, /candidateIds: eligibleAiCandidates\.slice\(0, 50\)\.map/)
  assert.match(assistant, /candidateId: String\(selectedCvCandidate\.id\)/)
  assert.match(assistant, /cvText: resumeText\.slice\(0, 80_000\)/)
  const generateStart = assistant.indexOf('const generate =')
  const matchStart = assistant.indexOf("if (task === 'match') {", generateStart)
  const cvStart = assistant.indexOf("} else if (task === 'cv') {", matchStart)
  const otherStart = assistant.indexOf('} else {', cvStart + 1)
  const matchBranch = matchStart >= 0 && cvStart > matchStart ? assistant.slice(matchStart, cvStart) : ''
  const cvBranch = cvStart >= 0 && otherStart > cvStart ? assistant.slice(cvStart, otherStart) : ''
  assert.doesNotMatch(matchBranch, /prompt/)
  assert.doesNotMatch(cvBranch, /prompt/)
})
