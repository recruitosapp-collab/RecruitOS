import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/20261130170000_recruitos_platform_admin_plan_catalogue_workflow.sql', import.meta.url), 'utf8');

test('plan catalogue approval and idempotency tables remain server-only', () => {
  assert.match(sql, /recruitos_billing_business_owner_approvers/);
  assert.match(sql, /recruitos_billing_commercial_approvals/);
  assert.match(sql, /platform_admin_plan_catalogue_commands/);
  assert.match(sql, /force row level security/i);
  assert.match(sql, /revoke all on table public\.recruitos_billing_commercial_approvals from public, anon, authenticated, service_role/i);
});

test('publishing requires a distinct active business owner and exact approved terms', () => {
  assert.match(sql, /a\.approved_terms = v_terms/);
  assert.match(sql, /v_approval\.approved_by_email = v_actor_email/);
  assert.match(sql, /recruitos_billing_business_owner_approvers/);
  assert.match(sql, /consumed_at is null/);
  assert.match(sql, /interval '90 days'/);
  assert.match(sql, /plan_version_published/);
});

test('draft saves and publication use idempotency and append platform audit records', () => {
  assert.match(sql, /platform-plan-catalogue-save:/);
  assert.match(sql, /platform-plan-catalogue-publish:/);
  assert.match(sql, /platform_admin_audit_events/);
  assert.match(sql, /draft_revision = draft_revision \+ 1/);
});

test('no business owner or approval records are seeded', () => {
  assert.doesNotMatch(sql, /insert into public\.recruitos_billing_business_owner_approvers/i);
  assert.doesNotMatch(sql, /insert into public\.recruitos_billing_commercial_approvals/i);
  assert.doesNotMatch(sql, /values\s*\(\s*'starter'/i);
  assert.doesNotMatch(sql, /values\s*\(\s*'growth'/i);
});
