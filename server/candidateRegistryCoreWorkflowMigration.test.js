import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const migrationPath = new URL('../supabase/migrations/20261127071000_recruitos_candidate_registry_core_links.sql', import.meta.url)

test('candidate core workflow migration pins core RPC and trigger search paths', async () => {
  const sql = await readFile(migrationPath, 'utf8')
  assert.match(sql, /alter function %s set search_path = pg_catalog, pg_temp/i)
  for (const name of [
    'recruitos_record_candidate_workflow',
    'recruitos_record_candidate_pipeline',
    'recruitos_record_recruitment_workflow',
    'recruitos_record_placement_workflow',
    'recruitos_guard_candidate_identity',
    'recruitos_guard_interview_mutation',
    'recruitos_guard_placement_mutation',
    'recruitos_guard_recruiter_incentive_mutation',
  ]) assert.match(sql, new RegExp(name))
})

test('candidate core workflow migration adds tenant-composite foreign keys without validating legacy rows', async () => {
  const sql = await readFile(migrationPath, 'utf8')
  assert.equal((sql.match(/foreign key \(tenant_id,/gi) || []).length >= 17, true)
  assert.match(sql, /references public\.candidates\(tenant_id, candidate_id\).*not valid/gi)
  assert.match(sql, /references public\.requirements\(tenant_id, requirement_id\).*not valid/gi)
  assert.match(sql, /references public\.clients\(tenant_id, client_id\).*not valid/gi)
})

test('requirement status sync is server-attributed and append-only', async () => {
  const sql = await readFile(migrationPath, 'utf8')
  assert.match(sql, /recruitos_sync_requirement_status_from_workspace_store/)
  assert.match(sql, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/)
  assert.match(sql, /insert into public\.requirement_events/)
  assert.match(sql, /'status_changed'/)
  assert.match(sql, /workspace_stores_requirement_status_sync/)
})

test('candidate, interview, placement and incentive writes compose in one transaction', async () => {
  const sql = await readFile(migrationPath, 'utf8')
  const requirementCall = sql.indexOf('public.recruitos_record_requirement_registry(')
  const candidateCall = sql.indexOf('public.recruitos_record_candidate_workflow(')
  const placementCall = sql.indexOf('public.recruitos_record_placement_workflow(', candidateCall + 1)
  assert.ok(requirementCall >= 0)
  assert.ok(candidateCall > requirementCall)
  assert.ok(placementCall > candidateCall)
  assert.match(sql, /p_project_requirements/)
  assert.match(sql, /p_workspace, p_workspace, '\[\]'::jsonb, '\[\]'::jsonb, '\[\]'::jsonb/)
  assert.match(sql, /errcode = '40001'/)
  assert.match(sql, /grant execute on function %s to service_role/)
})
