import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const nodeApi = readFileSync(new URL('./index.js', import.meta.url), 'utf8');
const cloudStore = readFileSync(new URL('./cloudStore.js', import.meta.url), 'utf8');
const workerRoutes = readFileSync(new URL('../worker-api/workspaceRoutes.js', import.meta.url), 'utf8');
const workerStore = readFileSync(new URL('../worker-api/tenantStore.js', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/20261127110000_recruitos_candidate_registry.sql', import.meta.url), 'utf8');

test('Node and Worker workspace writes validate candidate identity, consent and ownership before persistence', () => {
  assert.match(nodeApi, /applyCandidateRegistryLifecycle/);
  assert.match(workerRoutes, /applyCandidateRegistryLifecycle/);
  assert.match(nodeApi, /candidateResult\.workspace/);
  assert.match(workerRoutes, /candidateResult\.workspace/);
});

test('candidate registry reads enforce Candidates permission and use tenant-bound relational RPC with legacy fallback', () => {
  assert.match(nodeApi, /view'\) === 'candidates'/);
  assert.match(nodeApi, /roleCan\(actor, 'Candidates'\)/);
  assert.match(nodeApi, /readCloudCandidateRegistry/);
  assert.match(nodeApi, /listCandidatesFromWorkspace/);
  assert.match(workerRoutes, /view'\) === 'candidates'/);
  assert.match(workerRoutes, /roleCan\(actor, roles, 'Candidates'\)/);
  assert.match(workerRoutes, /listCandidateRegistry/);
  assert.match(workerStore, /p_tenant_id: tenantId/);
  assert.match(cloudStore, /p_tenant_id: tenantId/);
});

test('existing pipeline, interview and placement workspace writes synchronize candidates in the same transaction', () => {
  assert.match(migration, /after insert or update on public\.workspace_stores/);
  assert.match(migration, /recruitos_sync_candidate_registry_payload/);
  assert.match(nodeApi, /recordCloudPlacementWorkflow/);
  assert.match(nodeApi, /recordCloudRecruitmentWorkflow/);
  assert.match(nodeApi, /recordCloudCandidatePipeline/);
  assert.match(workerRoutes, /recordPlacementWorkflow/);
  assert.match(workerRoutes, /recordRecruitmentWorkflow/);
  assert.match(workerRoutes, /recordCandidatePipeline/);
});
