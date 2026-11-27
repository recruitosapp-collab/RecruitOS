import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareInterviewEvidenceInput, validateInterviewEvidenceSummary } from './interviewEvidenceSummary.js';

const notes = prepareInterviewEvidenceInput('Explained REST API design and pagination with a production example.\nCould not describe a rollback strategy for a failed deployment.');
const valid = {
  evidence: [
    { id: 'EV-001', sourceId: 'NOTE-001', quote: 'Explained REST API design and pagination with a production example.' },
    { id: 'EV-002', sourceId: 'NOTE-002', quote: 'Could not describe a rollback strategy for a failed deployment.' },
  ],
  summary: [{ text: 'The feedback records a concrete API design example and an unanswered deployment rollback topic.', evidenceIds: ['EV-001', 'EV-002'] }],
  strengths: [{ text: 'A production example was used when explaining API design.', evidenceIds: ['EV-001'] }],
  concerns: [{ text: 'The rollback strategy was not described in the feedback.', evidenceIds: ['EV-002'] }],
  conflicts: [],
  unknowns: ['No evidence was supplied about incident communication.'],
  followUpQuestions: ['How would you plan and verify a rollback after a failed deployment?'],
  recommendation: null,
};

const clone = () => JSON.parse(JSON.stringify(valid));

test('assigns deterministic source IDs to non-empty feedback lines', () => {
  assert.deepEqual(notes.notes.map((item) => item.id), ['NOTE-001', 'NOTE-002']);
});
test('rejects empty feedback', () => assert.throws(() => prepareInterviewEvidenceInput(' \n '), /at least one/i));
test('rejects more than 40 source notes', () => assert.throws(() => prepareInterviewEvidenceInput(Array(41).fill('A sufficiently detailed note.').join('\n')), /no more than 40/i));
test('rejects a source line over 2,400 characters', () => assert.throws(() => prepareInterviewEvidenceInput('x'.repeat(2401)), /each feedback note/i));
test('rejects combined feedback over 24,000 characters', () => assert.throws(() => prepareInterviewEvidenceInput(Array(11).fill('x'.repeat(2200)).join('\n')), /combined/i));
test('creates an instruction-safe local prompt with source notes', () => {
  assert.match(notes.prompt, /untrusted source data/i);
  assert.match(notes.prompt, /Do not score, rank/i);
  assert.match(notes.prompt, /NOTE-001/);
});
test('accepts an evidence-linked review-only summary', () => {
  const result = validateInterviewEvidenceSummary(JSON.stringify(valid), notes.notes);
  assert.equal(result.recommendation, null);
  assert.equal(result.reviewRequired, true);
  assert.equal(result.evidence.length, 2);
});
test('accepts a JSON markdown fence but not surrounding commentary', () => {
  const fence = String.fromCharCode(96).repeat(3);
  assert.equal(validateInterviewEvidenceSummary(fence + 'json\n' + JSON.stringify(valid) + '\n' + fence, notes.notes).summary.length, 1);
  assert.throws(() => validateInterviewEvidenceSummary('Here is the summary: ' + JSON.stringify(valid), notes.notes), /valid JSON/i);
});
test('rejects evidence linked to an unknown source note', () => {
  const value = clone(); value.evidence[0].sourceId = 'NOTE-999';
  assert.throws(() => validateInterviewEvidenceSummary(JSON.stringify(value), notes.notes), /unknown source/i);
});
test('rejects a quotation that is not an exact source substring', () => {
  const value = clone(); value.evidence[0].quote = 'Excellent REST API design';
  assert.throws(() => validateInterviewEvidenceSummary(JSON.stringify(value), notes.notes), /exactly match/i);
});
test('rejects factual statements without evidence references', () => {
  const value = clone(); value.summary[0].evidenceIds = [];
  assert.throws(() => validateInterviewEvidenceSummary(JSON.stringify(value), notes.notes), /must cite evidence/i);
});
test('rejects duplicate evidence identifiers', () => {
  const value = clone(); value.evidence[1].id = 'EV-001';
  assert.throws(() => validateInterviewEvidenceSummary(JSON.stringify(value), notes.notes), /unique/i);
});
test('rejects additional decision or score fields', () => {
  const value = { ...clone(), hiringScore: 82 };
  assert.throws(() => validateInterviewEvidenceSummary(JSON.stringify(value), notes.notes), /unsupported fields/i);
});
test('rejects a non-null recommendation', () => {
  const value = clone(); value.recommendation = 'Proceed to next round';
  assert.throws(() => validateInterviewEvidenceSummary(JSON.stringify(value), notes.notes), /recommendations and decisions/i);
});
test('rejects unreferenced evidence quotations', () => {
  const value = clone(); value.evidence.push({ id: 'EV-003', sourceId: 'NOTE-001', quote: 'REST API design and pagination' });
  assert.throws(() => validateInterviewEvidenceSummary(JSON.stringify(value), notes.notes), /must be used/i);
});
test('rejects duplicate source identifiers', () => {
  const duplicate = [{ id: 'NOTE-001', text: 'One source note with enough text.' }, { id: 'NOTE-001', text: 'A second source note with enough text.' }];
  assert.throws(() => validateInterviewEvidenceSummary(JSON.stringify(valid), duplicate), /source-note identifiers/i);
});
test('rejects oversized or malformed model output', () => {
  assert.throws(() => validateInterviewEvidenceSummary('x'.repeat(40001), notes.notes), /empty or too large/i);
  assert.throws(() => validateInterviewEvidenceSummary('{bad json}', notes.notes), /valid JSON/i);
});
