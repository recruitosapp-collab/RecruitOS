import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCandidateWorkflowPayload } from './candidateRegistryPersistence.js';

const base = () => ({
  tenantId: '00000000-0000-4000-8000-000000000001',
  expectedWorkspace: { candidates: [] }, workspace: { candidates: [], requirements: [] }, auditEvents: [],
  candidateRows: [{ candidateRecordId: 'candidate-1', recordCode: 'CND-00001', fullName: 'Asha', emailNormalized: 'asha@example.com', needsReview: false, profileSnapshot: {} }],
  candidateSkills: [{ candidateRecordId: 'candidate-1', skillKey: 'react', skillLabel: 'React', position: 0 }],
  candidateEmployments: [{ candidateRecordId: 'candidate-1', position: 0, details: 'Acme · Engineer' }],
  candidateEducation: [{ candidateRecordId: 'candidate-1', position: 0, details: 'B.Tech' }],
  candidateEvents: [{ id: '00000000-0000-4000-8000-000000000002', candidateId: 'candidate-1', action: 'created', changedFields: ['name'], actorId: 'user-1', actorName: 'Owner', at: '2026-11-27T00:00:00.000Z' }],
  submissions: [], pipelineEvents: [],
});

test('maps candidate profile and child rows into one tenant-bound RPC payload', () => {
  const payload = buildCandidateWorkflowPayload(base());
  assert.equal(payload.p_tenant_id, base().tenantId);
  assert.equal(payload.p_candidates[0].candidate_record_id, 'candidate-1');
  assert.equal(payload.p_candidates[0].email_normalized, 'asha@example.com');
  assert.equal(payload.p_candidate_skills[0].skill_key, 'react');
  assert.equal(payload.p_candidate_employments[0].details, 'Acme · Engineer');
  assert.equal(payload.p_candidate_education[0].details, 'B.Tech');
  assert.deepEqual(payload.p_candidate_events[0].changed_fields, ['name']);
  assert.deepEqual(payload.p_pipeline_events, []);
});

test('maps pipeline submissions and events alongside profile changes', () => {
  const input = base();
  input.submissions = [{ submissionId: 'SUB-1', candidateRecordId: 'candidate-1', requirementRecordId: 'REQ-1', stage: 'Submitted', version: 1, serverCreated: true }];
  input.pipelineEvents = [{ id: '00000000-0000-4000-8000-000000000003', submissionId: 'SUB-1', candidateId: 'candidate-1', requirementId: 'REQ-1', stage: 'Submitted', action: 'submitted', actorId: 'user-1', actorName: 'Owner', at: '2026-11-27T00:00:00.000Z' }];
  const payload = buildCandidateWorkflowPayload(input);
  assert.equal(payload.p_submissions[0].submission_id, 'SUB-1');
  assert.equal(payload.p_pipeline_events[0].event_id, input.pipelineEvents[0].id);
});

test('allows initial workspace creation with a null expected snapshot', () => {
  const input = base();
  input.expectedWorkspace = null;
  assert.equal(buildCandidateWorkflowPayload(input).p_expected_workspace, null);
});

test('fails closed for missing tenant, malformed snapshots or empty event sets', () => {
  assert.throws(() => buildCandidateWorkflowPayload({ ...base(), tenantId: '' }), /tenant ID/i);
  assert.throws(() => buildCandidateWorkflowPayload({ ...base(), workspace: null }), /snapshots/i);
  assert.throws(() => buildCandidateWorkflowPayload({ ...base(), candidateEvents: [], candidateRows: [], candidateSkills: [], candidateEmployments: [], candidateEducation: [] }), /at least one/i);
});
