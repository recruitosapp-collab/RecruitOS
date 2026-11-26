import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('workspace writes validate and server-stamp requirements before durable persistence', async () => {
  const server = await readFile(new URL('./index.js', import.meta.url), 'utf8')
  const persistence = await readFile(new URL('./agreementRegistryPersistence.js', import.meta.url), 'utf8')
  for (const token of [
    "from './requirementRegistryValidation.js'",
    'applyRequirementAudit(agreementLinkedWorkspace, current, actor)',
    'validateRequirementWorkspace(requirementAuditedWorkspace, current)',
    'writeCloudAgreementRegistryWorkspace(current, requirementAuditedWorkspace, actor.id)',
    'agreementRegistryChanged || requirementsChanged',
    'requirementRegistryPersistenceUsed',
    'savedRequirements = requirementAuditedWorkspace.requirements',
  ]) assert.ok(server.includes(token), token)
  assert.ok(persistence.includes("recruitos_record_requirement_registry"), 'agreement/client/finance adapter now invokes the composed requirement RPC')
})

test('requirement transaction composes the existing client/agreement/finance RPC', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261127043000_recruitos_requirement_registry.sql', import.meta.url), 'utf8')
  assert.ok(migration.includes('public.recruitos_record_agreement_registry(p_tenant_id, p_expected_workspace, p_next_workspace, p_actor_id)'))
  assert.ok(migration.includes('foreign key (tenant_id, client_id)'))
  assert.ok(migration.includes('foreign key (tenant_id, agreement_id, agreement_version)'))
  assert.ok(migration.includes('requirement_events'))
})
