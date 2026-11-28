import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantStoreRepository } from './tenantStore.js';
import { applyCandidateConsentAction } from '../src/candidateConsent.js';
import { applyCandidateRegistryLifecycle } from '../server/candidateRegistryValidation.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const actor = { id: 'owner-1', name: 'Workspace Owner' };
const expectedWorkspace = {
  clients: [], requirements: [], interviews: [],
  workspaceData: { Recruiters: [], Vendors: [] },
  candidates: [{
    id: 'candidate-1', recordCode: 'CND-0001', name: 'Candidate One', role: 'Engineer',
    email: 'candidate@example.test', phone: '+919876543210', location: 'Delhi',
    source: 'Direct', status: 'Sourced', submissions: [],
    consentStatus: 'Not captured', consentDate: '',
  }],
};
const consentResult = applyCandidateConsentAction(expectedWorkspace, 'candidate-1', {
  action: 'capture', consentDate: '2026-11-27', method: 'Email',
  purposes: ['recruitment_and_job_matching'], noticeVersion: 'privacy-notice-v1',
}, actor, () => Date.parse('2026-11-28T00:00:00.000Z'), 'Asia/Kolkata');
assert.equal(consentResult.ok, true);
const candidateResult = applyCandidateRegistryLifecycle(consentResult.workspace, expectedWorkspace, actor, {
  at: '2026-11-28T00:00:00.000Z',
  idFactory: () => '4a20d13b-1e3d-4d7f-9f9d-43b0c2a3b782',
  allowConsentEvidenceChange: true,
});
assert.equal(candidateResult.ok, true);
const historyEvent = consentResult.candidate.consentHistory.at(-1);
const consentEvent = {
  event_id: historyEvent.id,
  candidate_record_id: 'candidate-1',
  action: historyEvent.action,
  method: historyEvent.method,
  purpose_codes: historyEvent.purposes,
  notice_version: historyEvent.noticeVersion,
  evidence_reference: historyEvent.evidenceReference || null,
  consent_date: historyEvent.consentDate,
  reason: null,
  actor_id: actor.id,
  actor_name: actor.name,
  occurred_at: historyEvent.at,
};
const transaction = {
  expectedWorkspace,
  workspace: candidateResult.workspace,
  auditEvents: consentResult.auditEvents,
  consentEvent,
  candidateRows: candidateResult.candidateRows,
  candidateSkills: candidateResult.candidateSkills,
  candidateEmployments: candidateResult.candidateEmployments,
  candidateEducation: candidateResult.candidateEducation,
  candidateEvents: candidateResult.candidateEvents,
  submissions: [],
  pipelineEvents: [],
  interviews: [],
  interviewEvents: [],
  interviewAuditEvents: [],
};

test('tenant store sends consent, candidate projection and interview arrays through the configured tenant RPC', async () => {
  let call;
  const repository = createTenantStoreRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'test-service-role',
    tenantId,
    fetchImpl: async (url, init) => {
      call = { url: new URL(url), init };
      return new Response(JSON.stringify({ saved: true, duplicate: false, event_id: consentEvent.event_id }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  const result = await repository.writeCandidateConsentAndAudit(transaction);
  assert.equal(result.saved, true);
  assert.equal(call.url.pathname, '/rest/v1/rpc/recruitos_record_candidate_consent');
  const body = JSON.parse(call.init.body);
  assert.equal(body.p_tenant_id, tenantId);
  assert.deepEqual(body.p_expected_workspace, transaction.expectedWorkspace);
  assert.deepEqual(body.p_workspace, transaction.workspace);
  assert.deepEqual(body.p_audit_events, transaction.auditEvents);
  assert.deepEqual(body.p_consent_event, consentEvent);
  assert.equal(body.p_recruitment.candidates.length, 1);
  assert.equal(body.p_recruitment.candidate_events.length, 1);
  assert.deepEqual(body.p_recruitment.interviews, []);
  assert.deepEqual(body.p_recruitment.interview_events, []);
});

test('tenant store rejects malformed consent transaction input before network access', async () => {
  let called = false;
  const repository = createTenantStoreRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'test-service-role',
    tenantId,
    fetchImpl: async () => { called = true; return new Response('{}', { status: 200 }); },
  });
  await assert.rejects(() => repository.writeCandidateConsentAndAudit({
    expectedWorkspace: null, workspace: {}, auditEvents: [], consentEvent: {},
  }), /transaction is invalid/i);
  assert.equal(called, false);
});
