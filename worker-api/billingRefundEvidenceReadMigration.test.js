import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261201110000_recruitos_cashfree_refund_evidence_read.sql', import.meta.url), 'utf8');
const functionBody = migration.match(/create or replace function public\.recruitos_billing_refund_provider_evidence_read\([\s\S]*?as \$\$([\s\S]*?)\$\$;/i)?.[1] || '';

test('refund evidence projection is service-role-only and reasserts the current Owner', () => {
  assert.match(functionBody, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/);
  assert.match(functionBody, /perform public\.recruitos_assert_subscription_owner\(p_tenant_id, p_actor_id\)/);
  assert.match(migration, /security definer\s+set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /revoke all on function public\.recruitos_billing_refund_provider_evidence_read\(uuid, text, integer\)[\s\S]*?from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.recruitos_billing_refund_provider_evidence_read\(uuid, text, integer\)[\s\S]*?to service_role/i);
});

test('refund evidence query is tenant- and invoice-scoped, bounded and limited to pending/conflict', () => {
  assert.match(functionBody, /provider\.tenant_id = p_tenant_id/);
  assert.match(functionBody, /invoice\.tenant_id = provider\.tenant_id/);
  assert.match(functionBody, /invoice\.id = provider\.invoice_id/);
  assert.match(functionBody, /provider\.outcome in \('pending', 'conflict'\)/);
  assert.match(functionBody, /p_limit not between 1 and 100/);
  assert.match(functionBody, /limit p_limit \+ 1/);
});

test('public projection omits provider IDs, payment/order references, tenant IDs and payload hashes', () => {
  for (const safeKey of ['invoiceNumber', 'providerStatus', 'outcome', 'amountPaise', 'currency', 'eventTime', 'receivedAt']) {
    assert.match(functionBody, new RegExp("'" + safeKey + "'"));
  }
  assert.doesNotMatch(functionBody, /jsonb_build_object\([\s\S]{0,600}'(?:tenantId|actorId|providerOrderReference|cfPaymentId|merchantRefundId|providerRefundId|payloadSha256)'/i);
  assert.doesNotMatch(migration, /grant select on table public\.billing_refund_provider_events/i);
});
