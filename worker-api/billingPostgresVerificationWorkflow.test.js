import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workflow = await readFile(new URL('../.github/workflows/billing-postgres-verify.yml', import.meta.url), 'utf8');
const assertions = await readFile(new URL('../supabase/verification/billing_refund_release_assertions.sql', import.meta.url), 'utf8');

test('billing PostgreSQL verification is manual-only', () => {
  assert.match(workflow, /^on:\s*\n\s+workflow_dispatch:\s*$/m);
  assert.doesNotMatch(workflow, /^\s+(?:pull_request|push|schedule):/m);
});

test('workflow uses a pinned Supabase CLI action and no hosted secrets', () => {
  assert.match(workflow, /uses: supabase\/setup-cli@[0-9a-f]{40}/);
  assert.match(workflow, /version: 3\.4\.0/);
  assert.doesNotMatch(workflow, /\$\{\{\s*secrets\./);
});

test('workflow refuses linked projects and disables local seed before startup', () => {
  assert.match(workflow, /supabase\/\.temp\/project-ref/);
  assert.match(workflow, /SUPABASE_ACCESS_TOKEN:\s*""/);
  assert.match(workflow, /SUPABASE_DB_PASSWORD:\s*""/);
  assert.match(workflow, /enabled = false/);
});

test('all database commands explicitly target the disposable local stack', () => {
  assert.match(workflow, /supabase start --exclude studio,functions,analytics,pooler,realtime,mail/);
  assert.doesNotMatch(workflow, /--exclude[^\n]*\b(?:auth|storage)\b/);
  assert.match(workflow, /supabase migration list --local/);
  assert.match(workflow, /supabase db query --local --read-only --file/);
  assert.match(workflow, /supabase stop --no-backup/);
  assert.doesNotMatch(workflow, /--remote|supabase link/i);
});

test('workflow runs every billing and refund postflight', () => {
  for (const path of [
    'billing_invoice_refund_registry_postflight.sql',
    'cashfree_refund_webhook_postflight.sql',
    'billing_refund_dual_control_postflight.sql',
    'billing_refund_terminal_source_guard_postflight.sql',
    'billing_refund_release_assertions.sql',
  ]) {
    assert.ok(workflow.includes(path), path);
  }
});

test('release assertions are one read-only query and cover the critical security boundaries', () => {
  const sql = assertions.replace(/^\s*--.*$/gm, '').trim();
  assert.match(sql, /^with\s+/i);
  assert.doesNotMatch(sql, /\b(?:insert\s+into|update\s+public\.|delete\s+from|alter\s+table|create\s+(?:table|trigger|function)|drop\s+(?:table|trigger|function)|truncate\s+table|grant\s+|revoke\s+)\b/i);
  for (const token of [
    'billing_refund_accounts_append_only',
    'billing_refund_accounts_source_guard',
    'billing_refund_events_dual_control',
    'billing_refund_events_source_guard',
    'billing_refund_provider_events_append_only',
    'recruitos_validate_billing_refund_account_source',
    'relforcerowsecurity',
    'recruitos_reconcile_cashfree_refund_webhook',
    'service_role_only',
    'cashfree_order_intents',
    'cashfree_webhook_events',
  ]) {
    assert.ok(assertions.includes(token), token);
  }
});

test('release assertions use real PostgreSQL catalog relations and signature resolvers', () => {
  assert.ok(assertions.includes('join pg_catalog.pg_namespace namespace_row on namespace_row.oid = table_row.relnamespace'));
  assert.ok(assertions.includes('pg_catalog.to_regclass('));
  assert.ok(assertions.includes('pg_catalog.to_regprocedure('));
  for (const invalid of ['pg_catalog.pg_namespace_row', 'relnamespace_row', 'pg_catalog.to_regproc_row', 'pg_catalog.to_regclass_row']) {
    assert.equal(assertions.includes(invalid), false, invalid);
  }
});


test('release assertions cover refund-account immutability, source validation and interactive refund RPCs', () => {
  assert.ok(assertions.includes('pg_catalog.count(*) = 8 and pg_catalog.bool_and(trigger_enabled)'));
  assert.ok(assertions.includes('pg_catalog.count(*) = 6 and pg_catalog.bool_and(function_security_valid)'));
  assert.ok(assertions.includes('pg_catalog.count(*) = 6 and pg_catalog.bool_and(service_role_only)'));
  for (const signature of [
    'recruitos_register_billing_refund_account(uuid,uuid,text,text,bigint,bigint,uuid)',
    'recruitos_apply_billing_refund_event(uuid,uuid,text,uuid,text,bigint,text,uuid,text,text,text,text,text,text,text)',
    'recruitos_prepare_cashfree_refund(uuid,text,uuid,bigint)',
  ]) {
    assert.ok(assertions.includes(signature), signature);
  }
});


test('release assertions verify refund idempotency and provider replay constraints', () => {
  for (const token of [
    'billing_refund_events_idempotency_uq',
    'billing_refund_events_transition_uq',
    'billing_refund_events_sequence_uq',
    'billing_refund_provider_events_idempotency_uq',
    'billing_refund_events_provider_refund_uq',
    'billing_refund_events_provider_key_uq',
    'pg_catalog.pg_constraint',
    'pg_catalog.pg_index',
    'pg_catalog.pg_get_indexdef',
    'pg_catalog.pg_get_functiondef',
    'refund_webhook_contract',
    'payment.provider_order_reference = trim(p_order_id)',
    'payment.payment_reference = trim(p_cf_payment_id)',
    'submitted.provider_refund_id = trim(p_merchant_refund_id)',
    'cashfree-refund-webhook:',
  ]) {
    assert.ok(assertions.includes(token), token);
  }
  assert.ok(assertions.includes('pg_catalog.count(*) = 4 and pg_catalog.bool_and(constraint_valid)'));
  assert.ok(assertions.includes('pg_catalog.count(*) = 2 and pg_catalog.bool_and(index_valid)'));
});


test('release assertions verify owner and tenant scoping in interactive refund RPCs and webhook joins', () => {
  for (const token of [
    'refund_owner_rpc_functions',
    'refund_owner_rpc_contract',
    'recruitos_assert_subscription_owner(p_tenant_id, p_registered_by::text)',
    'recruitos_assert_subscription_owner(p_tenant_id, p_actor_id::text)',
    'recruitos_assert_subscription_owner(p_tenant_id, v_actor_id::text)',
    'where e.tenant_id = p_tenant_id and e.refund_id = p_refund_id',
    'account.tenant_id = submitted.tenant_id',
    'payment.tenant_id = submitted.tenant_id',
    'interactive refund RPCs recheck owner identity and scope every lookup by tenant',
  ]) {
    assert.ok(assertions.includes(token), token);
  }
});


test('release assertions cover AI credit, consent and Cashfree top-up table isolation and guard triggers', () => {
  for (const token of [
    'ai_credit_ledger',
    'ai_credit_reservations',
    'ai_credit_entitlement_snapshots',
    'ai_credit_reservation_entitlement_links',
    'ai_credit_reservation_audit_events',
    'ai_credit_reservation_allocations',
    'ai_processing_consent_events',
    'cashfree_ai_credit_topup_order_intents',
    'ai_credit_purchase_events',
    'ai_credit_reservation_update_guard',
    'ai_credit_reservation_allocations_append_only',
    'ai_credit_purchase_ledger_link_guard',
    'ai_processing_consent_events_append_only',
    'ai_credit_topup_package_version_guard',
    'AI credit, consent and top-up tables deny direct anon/authenticated access',
  ]) assert.ok(assertions.includes(token), token);
  assert.ok(assertions.includes('pg_catalog.count(*) = 14 and pg_catalog.bool_and(table_exists and rls_enabled and rls_mode_valid)'));
  assert.ok(assertions.includes('pg_catalog.count(*) = 13 and pg_catalog.bool_and(trigger_enabled)'));
});

test('AI credit and consent RPC inventory checks function existence, security mode and service-role-only execution', () => {
  for (const signature of [
    'recruitos_ai_credit_reserve(uuid,text,text,text,integer,integer,boolean,text,integer)',
    'recruitos_ai_credit_settle_reservation(uuid,text,text)',
    'recruitos_ai_credit_refund(uuid,text,text,text,text)',
    'recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,integer)',
    'recruitos_ai_credit_settle_versioned(uuid,text,text)',
    'recruitos_ai_credit_grant_admin(uuid,text,integer,text,text,timestamptz)',
    'recruitos_ai_credit_revoke_admin(uuid,text,uuid,integer,text,text)',
    'recruitos_cashfree_apply_ai_credit_topup_payment_event(uuid,text,text,text,text,bigint,text,text)',
    'recruitos_set_ai_processing_consent(uuid,text,text,uuid,text,text,text,text,text,text)',
    'recruitos_read_ai_processing_consent(uuid,text,uuid)',
  ]) assert.ok(assertions.includes(signature), signature);
  assert.ok(assertions.includes('pg_catalog.count(*) = 16 and pg_catalog.bool_and(function_security_valid)'));
  assert.ok(assertions.includes('pg_catalog.count(*) = 16 and pg_catalog.bool_and(service_role_only)'));
  const rpcState = assertions.slice(assertions.indexOf('rpc_state as ('), assertions.indexOf('expected_constraints'));
  assert.match(rpcState, /proc_row\.oid is not null\s+and\s+proc_row\.prosecdef/);
  const aiRpcState = assertions.slice(assertions.indexOf('ai_rpc_state as ('), assertions.indexOf('expected_ai_constraints'));
  assert.match(aiRpcState, /proc_row\.oid is not null/);
});

test('AI credit reservation, settlement, refund and admin adjustments assert tenant locking and idempotency', () => {
  for (const token of [
    'ai_credit_ledger_tenant_id_uidx',
    'UNIQUE (tenant_id, generation_id)',
    'UNIQUE (tenant_id, reservation_id)',
    'UNIQUE (tenant_id, idempotency_key)',
    'pg_advisory_xact_lock',
    'ai-generation:',
    'recruitos_assert_ai_consent_owner(p_tenant_id, p_actor_id)',
    'where l.tenant_id = p_tenant_id and l.generation_id = p_generation_id',
    'where l.tenant_id = p_tenant_id and l.idempotency_key = p_idempotency_key',
    'recruitos_assert_subscription_owner(p_tenant_id, p_actor_id)',
    'where s.tenant_id = p_tenant_id and s.id = p_snapshot_id and s.actor_id = p_actor_id',
    'AI reserve/settle/refund/admin RPCs serialize and scope mutations by tenant',
  ]) assert.ok(assertions.includes(token), token);
});

test('Cashfree AI top-up and AI processing consent contracts are tenant-bound and replay-safe', () => {
  for (const token of [
    'cashfree-ai-topup:',
    'p_provider_event_key',
    'p_payload_sha256',
    'p_amount_paise',
    'p_currency',
    'where o.tenant_id = p_tenant_id and o.order_id = p_order_id',
    'p_request_hash',
    'e.idempotency_key = p_idempotency_key',
    'AI processing consent RPC rechecks Owner and tenant-scoped request idempotency',
    'Sensitive AI consent and top-up tables deny direct service_role reads',
  ]) assert.ok(assertions.includes(token), token);
});
