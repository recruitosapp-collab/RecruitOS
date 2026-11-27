import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCandidateCoreWorkflowPayload } from './candidateCoreWorkflowPersistence.js'

const base = {
  tenantId: 'tenant-a',
  actorId: 'owner-1',
  projectRequirements: false,
  expectedWorkspace: { candidates: [], requirements: [] },
  workspace: { candidates: [], requirements: [] },
  auditEvents: [],
  candidateRows: [],
  candidateSkills: [],
  candidateEmployments: [],
  candidateEducation: [],
  candidateEvents: [{ id: 'event-1', candidateId: 'candidate-1', action: 'updated', changedFields: ['status'], actorId: 'owner-1', actorName: 'Owner', at: '2026-11-27T10:00:00.000Z' }],
  submissions: [],
  pipelineEvents: [],
}

test('candidate core payload composes empty downstream modules without changing candidate RPC fields', () => {
  const payload = buildCandidateCoreWorkflowPayload(base)
  assert.equal(payload.p_tenant_id, 'tenant-a')
  assert.equal(payload.p_actor_id, 'owner-1')
  assert.equal(payload.p_project_requirements, false)
  assert.deepEqual(payload.p_candidate_events, [{
    event_id: 'event-1',
    candidate_record_id: 'candidate-1',
    action: 'updated',
    changed_fields: ['status'],
    actor_id: 'owner-1',
    actor_name: 'Owner',
    occurred_at: '2026-11-27T10:00:00.000Z',
  }])
  for (const key of [
    'p_interviews', 'p_interview_events', 'p_placements', 'p_offer_documents',
    'p_offer_document_events', 'p_guarantees', 'p_guarantee_events',
    'p_deleted_placement_ids', 'p_recruiter_incentives', 'p_recruiter_incentive_events',
  ]) assert.deepEqual(payload[key], [])
})

test('candidate core payload rejects incomplete interview and incentive event sets', () => {
  assert.throws(() => buildCandidateCoreWorkflowPayload({
    ...base,
    interviews: [{ id: 'interview-1' }],
  }), /interview event payload is incomplete/)
  assert.throws(() => buildCandidateCoreWorkflowPayload({
    ...base,
    incentiveRows: [{ id: 'incentive-1' }],
  }), /incentive event payload is incomplete/)
})

test('candidate core payload maps interview rows through the shared persistence mapper', () => {
  const payload = buildCandidateCoreWorkflowPayload({
    ...base,
    interviews: [{ id: 'interview-1', candidateId: 'candidate-1', requirementId: 'req-1', clientId: 'client-1', status: 'Scheduled', scheduledAt: '2026-11-28T10:00:00.000Z' }],
    interviewEvents: [{ id: 'event-2', interviewId: 'interview-1', candidateId: 'candidate-1', requirementId: 'req-1', clientId: 'client-1', action: 'scheduled', at: '2026-11-27T10:00:00.000Z', actorId: 'owner-1', actorName: 'Owner' }],
  })
  assert.equal(payload.p_interviews.length, 1)
  assert.equal(payload.p_interview_events.length, 1)
  assert.equal(payload.p_interviews[0].tenant_id, undefined)
})
