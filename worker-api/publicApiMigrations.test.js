import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const credentialsSql = readFileSync(new URL('../supabase/migrations/20261128160000_recruitos_public_api_credentials.sql', import.meta.url), 'utf8');
const webhooksSql = readFileSync(new URL('../supabase/migrations/20261128161000_recruitos_webhook_delivery.sql', import.meta.url), 'utf8');
const outboxSql = readFileSync(new URL('../supabase/migrations/20261128162000_recruitos_webhook_workspace_outbox_trigger.sql', import.meta.url), 'utf8');
const ownerMembershipSql = readFileSync(new URL('../supabase/migrations/20261129160000_recruitos_integration_owner_membership_check.sql', import.meta.url), 'utf8');

test('owner membership verifier reuses the canonical owner guard and is executable only by the Worker service role', () => {
  assert.match(ownerMembershipSql, /create or replace function public\\.recruitos_verify_integration_owner\\(p_tenant_id uuid, p_actor_id uuid\\)/i);
  assert.match(ownerMembershipSql, /security definer[\\s\\S]*set search_path = pg_catalog, pg_temp/i);
  assert.match(ownerMembershipSql, /perform public\\.recruitos_assert_integration_owner\\(p_tenant_id, p_actor_id\\)/i);
  assert.match(ownerMembershipSql, /when insufficient_privilege then return false/i);
  assert.match(ownerMembershipSql, /revoke all on function public\\.recruitos_verify_integration_owner\\(uuid, uuid\\) from public, anon, authenticated, service_role/i);
  assert.match(ownerMembershipSql, /grant execute on function public\\.recruitos_verify_integration_owner\\(uuid, uuid\\) to service_role/i);
});

test('API credentials schema stores only hashes, scopes and bounded rate-limit metadata', () => {
  assert.match(credentialsSql, /secret_hash text not null check \(secret_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/);
  assert.match(credentialsSql, /credential_type in \('api_key', 'oauth_access_token'\)/);
  assert.match(credentialsSql, /environment in \('production', 'preview'\)/);
  assert.match(credentialsSql, /rate_limit_per_minute between 1 and 600/);
  assert.match(credentialsSql, /recruitos_public_api_rate_limits/);
  assert.match(credentialsSql, /recruitos_authenticate_public_api_credential/);
  assert.match(credentialsSql, /workspace_memberships m where m\.tenant_id = v_key\.tenant_id/);
});

test('API credential and webhook persistence tables enable RLS and revoke direct client/service-role table access', () => {
  for (const table of [
    'recruitos_public_api_keys', 'recruitos_public_api_rate_limits',
    'recruitos_integration_audit_events', 'recruitos_webhook_subscriptions',
    'recruitos_webhook_events', 'recruitos_webhook_deliveries',
    'recruitos_webhook_delivery_attempts',
  ]) {
    const sql = table.startsWith('recruitos_webhook') ? webhooksSql : credentialsSql;
    assert.match(sql, new RegExp('alter table public\\.' + table + ' enable row level security', 'i'));
    assert.match(sql, new RegExp('revoke all on table public\\.' + table + ' from public, anon, authenticated, service_role', 'i'));
  }
});

test('webhook delivery uses claim leases, idempotent outbox, bounded retries and metadata-only attempt logs', () => {
  assert.match(webhooksSql, /unique \(tenant_id, idempotency_key\)/);
  assert.match(webhooksSql, /unique \(subscription_id, event_id\)/);
  assert.match(webhooksSql, /for update of d skip locked/i);
  assert.match(webhooksSql, /attempt_count = d\.attempt_count \+ 1/);
  assert.match(webhooksSql, /v_delivery\.attempt_count < 8/);
  assert.match(webhooksSql, /CLAIM_EXPIRED_MAX_ATTEMPTS/);
  assert.match(webhooksSql, /status in \('pending', 'retrying', 'processing'\)/);
  assert.match(webhooksSql, /recruitos_webhook_delivery_attempts/);
  assert.match(webhooksSql, /response bodies and signing secrets are never persisted/i);
});

test('workspace writes enqueue minimized webhook events transactionally', () => {
  assert.match(outboxSql, /after insert or update on public\.workspace_stores/i);
  assert.match(outboxSql, /when \(new\.store_key = 'workspace'\)/i);
  assert.match(outboxSql, /recruitos_enqueue_webhook_event/);
  assert.match(outboxSql, /changed_fields/);
  assert.match(outboxSql, /recruitos_revoke_integrations_on_membership_change/);
  assert.match(outboxSql, /after update or delete on public\.workspace_memberships/i);
  assert.doesNotMatch(outboxSql, /new->>'email'|new->>'phone'/i);
});


test('public API credential migration has one complete definition per RPC', () => {
  const prefix = 'create or replace function public.';
  const names = credentialsSql.split('\n')
    .filter((line) => line.startsWith(prefix))
    .map((line) => line.slice(prefix.length).split('(')[0]);
  assert.equal(names.length, 7);
  assert.equal(new Set(names).size, names.length);
  assert.equal(credentialsSql.includes("or p_new_secret_hash is null or p_new_secret_hash !~ '^[0-9a-f]{64}$' then"), true);
  assert.equal(credentialsSql.trimEnd().endsWith("'Append-only metadata-only audit trail for API credential, webhook subscription and delivery lifecycle.';"), true);
});

test('webhook subscriptions and delivery claims are isolated by deployment environment', () => {
  assert.equal(webhooksSql.includes("environment text not null check (environment in ('production', 'preview'))"), true);
  assert.equal(webhooksSql.includes('p_environment text'), true);
  assert.equal(webhooksSql.includes('and s.environment = p_environment'), true);
  assert.equal(webhooksSql.includes('update public.recruitos_webhook_deliveries d'), true);
  assert.equal(webhooksSql.includes('from public.recruitos_webhook_subscriptions s'), true);
  assert.equal(webhooksSql.includes('recruitos_claim_due_webhook_deliveries(text, integer)'), true);
  assert.equal(webhooksSql.includes("p_environment text default 'production'"), false);
});

test('collection.received emits only for received-state or received-amount transitions', () => {
  assert.equal(outboxSql.includes("if p_resource_type = 'Collection' then"), true);
  assert.equal(outboxSql.includes('v_new_received_amount > v_old_received_amount'), true);
  assert.equal(outboxSql.includes("v_new_status in ('received', 'collected', 'paid', 'success', 'succeeded')"), true);
  assert.equal(outboxSql.includes('new.role_key is not distinct from old.role_key'), true);
});
