import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./index.js', import.meta.url), 'utf8');

test('interview summaries require both AI Assistant and Interviews read permission', () => {
  assert.match(source, /if \(task === 'interview'\) \{[\s\S]*?roleCan\(actor, 'Interviews'\)/);
});
test('interview task builds its prompt from bounded server-side source notes', () => {
  assert.match(source, /prepareInterviewEvidenceInput\(input\.interviewNotes\)/);
  assert.match(source, /task === 'interview'[\s\S]*?prompt = prepared\.prompt/);
});
test('interview output is evidence-validated before it is returned', () => {
  assert.match(source, /validateInterviewEvidenceSummary\(content, interviewSourceNotes\)/);
  assert.match(source, /AI_INTERVIEW_EVIDENCE_INVALID/);
});
test('interview note content is not added to audit fields or persistence calls', () => {
  assert.match(source, /auditFields = \['task', 'model', 'local_only', 'ai_credit', \.\.\.\(task === 'interview'/);
  assert.doesNotMatch(source, /auditEvent\([^\n]*interviewNotes/);
});
test('the local AI generation allowlist includes the interview task', () => {
  assert.match(source, /\['match', 'jd', 'cv', 'email', 'interview'\]/);
});

const uiSource = readFileSync(new URL('../src/AIAssistant.jsx', import.meta.url), 'utf8');

test('interview summary task is disabled in the UI without Interviews permission', () => {
  assert.match(uiSource, /disabled=\{key === 'interview' && !user\?\.permissions\?\.modules\?\.includes\('Interviews'\)\}/);
});
test('interview feedback input is bounded in the UI', () => {
  assert.match(uiSource, /maxLength=\{24000\} value=\{interviewNotes\}/);
});
