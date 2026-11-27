import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const nodeApi = read('./index.js');
const cloudStore = read('./cloudStore.js');
const workerRoutes = read('../worker-api/workspaceRoutes.js');
const tenantStore = read('../worker-api/tenantStore.js');
const validation = read('./candidateRegistryValidation.js');
const pipeline = read('./candidateSubmissionLifecycle.js');
const candidateUi = read('../src/Candidates.jsx');

test('Node and Worker APIs authorize candidate registry reads before tenant-scoped persistence', () => {
  assert.match(nodeApi, /view'\) === 'candidates'/);
  assert.match(nodeApi, /roleCan\(actor, 'Candidates'\)/);
  assert.match(nodeApi, /isModuleEnabled\(entitlements, 'Candidates'\)/);
  assert.match(nodeApi, /readCloudCandidateRegistry\(parsed\.value\)/);
  assert.match(workerRoutes, /view'\) === 'candidates'/);
  assert.match(workerRoutes, /roleCan\(actor, roles, 'Candidates'\)/);
  assert.match(workerRoutes, /isModuleEnabled\(entitlements, 'Candidates'\)/);
  assert.match(workerRoutes, /stores\.listCandidateRegistry\(parsed\.value\)/);
  assert.match(cloudStore, /p_tenant_id: tenantId/);
  assert.match(tenantStore, /p_tenant_id: tenant/);
});

test('candidate profile, submission and interview/placement writes share normalized projection payloads', () => {
  assert.match(nodeApi, /applyCandidateRegistryLifecycle/);
  assert.match(nodeApi, /candidateRows: candidateResult\.candidateRows/g);
  assert.match(workerRoutes, /applyCandidateRegistryLifecycle/);
  assert.match(workerRoutes, /candidateRows: candidateResult\.candidateRows/g);
  assert.match(nodeApi, /candidateResult = applyCandidateRegistryLifecycle[\\s\\S]{0,240}allowConsentWithdrawal: true/);
  assert.match(workerRoutes, /candidateResult = applyCandidateRegistryLifecycle[\\s\\S]{0,260}allowConsentWithdrawal: true/);
  assert.match(cloudStore, /buildCandidateWorkflowPayload/);
  assert.match(cloudStore, /recruitos_record_candidate_workflow/);
  assert.match(cloudStore, /recruitos_record_candidate_recruitment_workflow/);
  assert.match(cloudStore, /recruitos_record_candidate_placement_workflow/);
  assert.match(tenantStore, /buildCandidateWorkflowPayload/);
  assert.match(tenantStore, /recruitos_record_candidate_workflow/);
  assert.match(tenantStore, /recruitos_record_candidate_recruitment_workflow/);
  assert.match(tenantStore, /recruitos_record_candidate_placement_workflow/);
});

test('consent, attribution, ownership and conflict protections remain server-owned', () => {
  assert.match(validation, /withdrawal must pass through the server-stamped consent workflow/);
  assert.match(validation, /options.allowConsentWithdrawal === true/);
  assert.match(validation, /New candidate profiles cannot self-assert captured consent/);
  assert.match(validation, /Candidate source and vendor attribution cannot change after a requirement submission/);
  assert.match(validation, /must resolve uniquely inside this workspace/);
  assert.match(pipeline, /consent/i);
  assert.match(read('./interviewLifecycle.js'), /consentWithdrawnAt: at/);
  assert.match(candidateUi, /readOnly disabled/);
  assert.match(candidateUi, /recordConsentWithdrawal\(selected\)/);
  assert.match(pipeline, /conflict/i);
});
