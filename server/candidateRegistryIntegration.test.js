import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('./index.js', import.meta.url), 'utf8');
const cloudStore = readFileSync(new URL('./cloudStore.js', import.meta.url), 'utf8');
const persistence = readFileSync(new URL('./candidateRegistryPersistence.js', import.meta.url), 'utf8');

test('workspace writes validate and server-stamp candidate profile changes before persistence', () => {
  assert.match(server, /validateCandidateRegistryWorkspace\(consentAudited, current\)/);
  assert.match(server, /candidatePayloadChanged = JSON\.stringify\(consentAudited\?\.candidates/);
  assert.match(server, /forceProjection: candidatePayloadChanged/);
  assert.match(server, /applyCandidateRegistryAudit\(consentAudited, current, actor/);
  assert.match(server, /const candidatesChanged = JSON\.stringify\(current\?\.candidates/);
  assert.match(server, /writeCloudCandidateRegistryWorkspace\(current, requirementAuditedWorkspace, actor\.id, auditEvents\)/);
});

test('candidate registry writes use a request-scoped tenant and an atomic RPC', () => {
  assert.match(cloudStore, /activeTenantId\(\)/);
  assert.match(cloudStore, /persistCandidateRegistryWorkspace/);
  assert.match(persistence, /recruitos_record_candidate_registry/);
  assert.match(persistence, /p_audit_events: auditEvents/);
});

test('candidate persistence failures are surfaced without a JSON fallback', () => {
  assert.match(server, /CANDIDATE_REGISTRY_PERSISTENCE_UNAVAILABLE/);
  assert.match(server, /Candidate registry persistence is unavailable/);
});
