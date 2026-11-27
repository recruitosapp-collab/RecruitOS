import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Node workspace API enforces Candidates read permission before serving candidate pages', () => {
  const source = read('./index.js');
  assert.match(source, /url\.searchParams\.get\('view'\) === 'candidates'/);
  assert.match(source, /roleCan\(actor, 'Candidates'\)/);
  assert.match(source, /isModuleEnabled\(entitlements, 'Candidates'\)/);
  assert.match(source, /readCloudCandidateRegistry\(parsed\.value\)/);
  assert.match(source, /listCandidatesFromWorkspace\(await readStore\(workspaceFile\), parsed\.value\)/);
});

test('Node cloud adapter uses the configured tenant and validates the read RPC envelope', () => {
  const source = read('./cloudStore.js');
  assert.match(source, /supabase\.rpc\('recruitos_list_candidate_registry'/);
  assert.match(source, /p_tenant_id: tenantId/);
  assert.match(source, /normalizeCandidateRegistryPage\(data, query\)/);
});

test('Worker workspace route enforces role and plan access before candidate reads', () => {
  const source = read('../worker-api/workspaceRoutes.js');
  assert.match(source, /url\.searchParams\.get\('view'\) === 'candidates'/);
  assert.match(source, /roleCan\(actor, roles, 'Candidates'\)/);
  assert.match(source, /isModuleEnabled\(entitlements, 'Candidates'\)/);
  assert.match(source, /stores\.listCandidateRegistry\(parsed\.value\)/);
  assert.match(source, /listCandidatesFromWorkspace\(compatibilityWorkspace, parsed\.value\)/);
});

test('Worker repository never accepts a tenant ID from candidate list query parameters', () => {
  const source = read('../worker-api/tenantStore.js');
  assert.match(source, /p_tenant_id: tenant/);
  assert.match(source, /buildCandidateWorkflowPayload\(\{\s*tenantId: tenant/);
  assert.match(source, /recruitos_list_candidate_registry/);
  assert.doesNotMatch(source, /p_tenant_id: query\./);
});

test('ATS directory exposes recruiter and vendor filters and resets pagination when they change', () => {
  const source = read('../src/Candidates.jsx');
  assert.match(source, /recruiterId: recruiterFilter/);
  assert.match(source, /vendorId: vendorFilter/);
  assert.match(source, /Filter candidates by recruiter/);
  assert.match(source, /Filter candidates by vendor/);
  assert.match(source, /setRecruiterFilter\(event\.target\.value\)/);
  assert.match(source, /setVendorFilter\(event\.target\.value\)/);
  assert.match(source, /\[search, statusFilter, recruiterFilter, vendorFilter, currentPage, pageSize/);
});

test('ATS directory uses server-side filters and pagination rather than slicing the full candidate array', () => {
  const source = read('../src/Candidates.jsx');
  assert.match(source, /fetch\('\/api\/workspace\?' \+ params\.toString\(\)/);
  assert.match(source, /view: 'candidates'/);
  assert.match(source, /setPageRows\(data\.rows\)/);
  assert.match(source, /Math\.ceil\(total \/ pageSize\)/);
  assert.match(source, /Candidate list unavailable/);
  assert.doesNotMatch(source, /const filtered = useMemo\(\(\) => \{[\s\S]*?return candidates\.filter/);
});


test('interview, placement and incentive writes wait for a complete candidate registry projection', () => {
  const node = read('./index.js');
  const worker = read('../worker-api/workspaceRoutes.js');
  assert.match(node, /CANDIDATE_REGISTRY_RECONCILIATION_REQUIRED/);
  assert.match(node, /readCloudCandidateRegistry\(\{ query: '', status: null, recruiterId: null, vendorId: null, page: 1, pageSize: 1, offset: 0 \}\)/);
  assert.match(worker, /CANDIDATE_REGISTRY_RECONCILIATION_REQUIRED/);
  assert.match(worker, /stores\.listCandidateRegistry\(\{ query: '', status: null, recruiterId: null, vendorId: null, page: 1, pageSize: 1, offset: 0 \}\)/);
});

test('candidate profile edits cannot share a write with interview, placement or incentive changes', () => {
  const node = read('./index.js');
  const worker = read('../worker-api/workspaceRoutes.js');
  assert.match(node, /Save candidate profile and pipeline changes separately from interview, placement or incentive changes/);
  assert.match(worker, /CANDIDATE_WORKFLOW_COMBINATION_UNSUPPORTED/);
});


test('candidate profile UI cannot locally assert or withdraw consent', () => {
  const ui = read('../src/Candidates.jsx');
  assert.match(ui, /Consent status<input[^>]*disabled readOnly/);
  assert.match(ui, /Consent date<input[^>]*disabled readOnly/);
  assert.doesNotMatch(ui, /recordConsentWithdrawal/);
  assert.match(ui, /Consent changes require the server-mediated evidence workflow/);
});
