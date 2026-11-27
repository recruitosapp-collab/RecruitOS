import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createBillingInvoicePaymentRepository } from './billingInvoicePaymentRepository.js'

const TENANT = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
const INVOICE = 'd8c0e3f2-8b7c-4e4a-8a2a-55b3d51f7c01'
const ACTOR = 'a7d0a4c8-5b1f-4a9b-9e7a-1c2d3e4f5a61'
function fakeSupabase(result = { data: { duplicate: false }, error: null }) {
  const calls = []
  return { calls, client: { async rpc(name, args) { calls.push({ name, args }); return result } } }
}
const lines = [{ description: 'RecruitOS Growth subscription', subtotalPaise: 149900, gstAmountPaise: 26982, totalPaise: 176882 }]
const invoiceInput = (overrides = {}) => ({
  invoiceId: INVOICE, registeredBy: ACTOR, invoiceNumber: 'ROS-2026-0001', planCode: 'growth', planVersion: 1,
  billingPeriodStart: '2026-11-01', billingPeriodEnd: '2026-11-30', currency: 'INR',
  subtotalPaise: 149900, gstAmountPaise: 26982, totalAmountPaise: 176882,
  issuedAt: '2026-11-01T00:00:00.000Z', dueAt: '2026-11-01T00:00:00.000Z',
  invoiceSnapshot: { billTo: { legalName: 'Example Agency' }, lineItems: lines }, ...overrides,
})
const paymentInput = (overrides = {}) => ({
  invoiceId: INVOICE, paymentReference: 'cf-payment-0001', providerCode: 'cashfree',
  providerOrderReference: 'cf-order-0001', currency: 'INR', paidAmountPaise: 176882,
  gstAmountPaise: 26982, paidAt: '2026-11-01T00:01:00.000Z', verifiedBy: ACTOR,
  verificationReference: 'server-fetch:payment-0001', ...overrides,
})

test('repository closes every RPC over one validated tenant UUID', async () => {
  const fake = fakeSupabase()
  const repo = createBillingInvoicePaymentRepository({ supabase: fake.client, tenantId: TENANT.toUpperCase() })
  await repo.registerInvoiceSnapshot(invoiceInput())
  await repo.registerVerifiedPayment(paymentInput())
  assert.equal(fake.calls[0].args.p_tenant_id, TENANT)
  assert.equal(fake.calls[1].args.p_tenant_id, TENANT)
})

test('invoice registration maps immutable financial and plan snapshot fields', async () => {
  const fake = fakeSupabase()
  const repo = createBillingInvoicePaymentRepository({ supabase: fake.client, tenantId: TENANT })
  await repo.registerInvoiceSnapshot(invoiceInput())
  assert.equal(fake.calls[0].name, 'recruitos_register_billing_invoice')
  assert.equal(fake.calls[0].args.p_invoice_number, 'ROS-2026-0001')
  assert.equal(fake.calls[0].args.p_plan_code, 'growth')
  assert.equal(fake.calls[0].args.p_total_amount_paise, 176882)
  assert.deepEqual(fake.calls[0].args.p_invoice_snapshot, invoiceInput().invoiceSnapshot)
})

test('invoice registration rejects header or line-item arithmetic mismatch before RPC', async () => {
  const fake = fakeSupabase()
  const repo = createBillingInvoicePaymentRepository({ supabase: fake.client, tenantId: TENANT })
  await assert.rejects(repo.registerInvoiceSnapshot(invoiceInput({ totalAmountPaise: 176883 })), /header arithmetic/)
  await assert.rejects(repo.registerInvoiceSnapshot(invoiceInput({ invoiceSnapshot: { billTo: {}, lineItems: [{ ...lines[0], gstAmountPaise: 1 }] } })), /line items do not reconcile/)
  assert.equal(fake.calls.length, 0)
})

test('invoice registration requires bounded bill-to and line-item snapshots', async () => {
  const fake = fakeSupabase()
  const repo = createBillingInvoicePaymentRepository({ supabase: fake.client, tenantId: TENANT })
  await assert.rejects(repo.registerInvoiceSnapshot(invoiceInput({ invoiceSnapshot: { lineItems: lines } })), /bill-to/)
  await assert.rejects(repo.registerInvoiceSnapshot(invoiceInput({ invoiceSnapshot: { billTo: {}, lineItems: [] } })), /between 1 and 100/)
  await assert.rejects(repo.registerInvoiceSnapshot(invoiceInput({ invoiceSnapshot: { billTo: {}, lineItems: lines, note: 'x'.repeat(70000) } })), /64 KB/)
  assert.equal(fake.calls.length, 0)
})

test('invoice registration rejects invalid dates, numbering and plan identity', async () => {
  const fake = fakeSupabase()
  const repo = createBillingInvoicePaymentRepository({ supabase: fake.client, tenantId: TENANT })
  await assert.rejects(repo.registerInvoiceSnapshot(invoiceInput({ billingPeriodStart: '2026-02-30' })), /valid YYYY-MM-DD/)
  await assert.rejects(repo.registerInvoiceSnapshot(invoiceInput({ invoiceNumber: 'bad number' })), /unsupported characters/)
  await assert.rejects(repo.registerInvoiceSnapshot(invoiceInput({ planCode: 'Growth' })), /Plan code/)
  await assert.rejects(repo.registerInvoiceSnapshot(invoiceInput({ dueAt: '2026-10-31T00:00:00.000Z' })), /cannot precede/)
  assert.equal(fake.calls.length, 0)
})

test('verified payment registration carries provider and verification attribution', async () => {
  const fake = fakeSupabase()
  const repo = createBillingInvoicePaymentRepository({ supabase: fake.client, tenantId: TENANT })
  await repo.registerVerifiedPayment(paymentInput())
  assert.equal(fake.calls[0].name, 'recruitos_register_billing_payment')
  assert.equal(fake.calls[0].args.p_payment_reference, 'cf-payment-0001')
  assert.equal(fake.calls[0].args.p_provider_order_reference, 'cf-order-0001')
  assert.equal(fake.calls[0].args.p_verification_reference, 'server-fetch:payment-0001')
  assert.equal(fake.calls[0].args.p_paid_amount_paise, 176882)
})

test('payment registration rejects invalid currency, paise, GST and verification reference', async () => {
  const fake = fakeSupabase()
  const repo = createBillingInvoicePaymentRepository({ supabase: fake.client, tenantId: TENANT })
  await assert.rejects(repo.registerVerifiedPayment(paymentInput({ currency: 'USD' })), /Only INR/)
  await assert.rejects(repo.registerVerifiedPayment(paymentInput({ paidAmountPaise: 1.5 })), /safe integer/)
  await assert.rejects(repo.registerVerifiedPayment(paymentInput({ gstAmountPaise: 200000 })), /cannot exceed/)
  await assert.rejects(repo.registerVerifiedPayment(paymentInput({ verificationReference: '' })), /verification reference/)
  assert.equal(fake.calls.length, 0)
})

test('payment registration rejects non-canonical timestamps and malformed references', async () => {
  const fake = fakeSupabase()
  const repo = createBillingInvoicePaymentRepository({ supabase: fake.client, tenantId: TENANT })
  await assert.rejects(repo.registerVerifiedPayment(paymentInput({ paidAt: '2026-11-01T00:01:00+05:30' })), /canonical UTC/)
  await assert.rejects(repo.registerVerifiedPayment(paymentInput({ providerCode: 'Cashfree' })), /provider code/)
  await assert.rejects(repo.registerVerifiedPayment(paymentInput({ paymentReference: '' })), /payment reference/)
  assert.equal(fake.calls.length, 0)
})

test('storage errors are sanitized without leaking upstream provider details', async () => {
  const fake = fakeSupabase({ data: null, error: new Error('secret provider response') })
  const repo = createBillingInvoicePaymentRepository({ supabase: fake.client, tenantId: TENANT })
  await assert.rejects(repo.registerVerifiedPayment(paymentInput()), (error) => error.message === 'Billing invoice/payment storage operation failed.' && error.cause === undefined)
})

test('migration defines tenant-scoped immutable invoice/payment source facts', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261127093500_recruitos_billing_invoice_payment_registry.sql', import.meta.url), 'utf8')
  assert.match(sql, /primary key \\(tenant_id, id\\)/i)
  assert.match(sql, /unique \\(tenant_id, invoice_number\\)/i)
  assert.match(sql, /billing_payments_invoice_fk[\\s\\S]*?references public\\.billing_invoices/i)
  assert.match(sql, /unique \\(tenant_id, provider_code, payment_reference\\)/i)
  assert.match(sql, /billing_invoices_append_only[\\s\\S]*?before update or delete/i)
  assert.match(sql, /billing_payments_append_only[\\s\\S]*?before update or delete/i)
})

test('refund accounts gain composite invoice/payment FKs and exact snapshot matching', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261127093500_recruitos_billing_invoice_payment_registry.sql', import.meta.url), 'utf8')
  assert.match(sql, /billing_refund_accounts_invoice_fk[\\s\\S]*?foreign key \\(tenant_id, invoice_id\\)[\\s\\S]*?not valid/i)
  assert.match(sql, /billing_refund_accounts_payment_fk[\\s\\S]*?foreign key \\(tenant_id, invoice_id, payment_reference\\)[\\s\\S]*?not valid/i)
  assert.match(sql, /recruitos_validate_billing_refund_account_source[\\s\\S]*?paid_amount_paise is distinct from v_payment\\.paid_amount_paise/i)
})

test('privileged RPCs pin search paths and payment registration serializes invoice balance', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261127093500_recruitos_billing_invoice_payment_registry.sql', import.meta.url), 'utf8')
  assert.equal((sql.match(/set search_path = pg_catalog, pg_temp/gi) || []).length, 4)
  assert.match(sql, /recruitos_register_billing_payment[\\s\\S]*?pg_advisory_xact_lock[\\s\\S]*?for update[\\s\\S]*?sum\\(paid_amount_paise\\)/i)
  assert.match(sql, /revoke all on table public\\.billing_invoices, public\\.billing_payments from public, anon, authenticated/i)
  assert.match(sql, /grant select on table public\\.billing_invoices, public\\.billing_payments to service_role/i)
})

test('postflight is read-only and reports RLS, grants, FK validation and orphan counts', () => {
  const sql = readFileSync(new URL('../supabase/verification/billing_invoice_payment_registry_postflight.sql', import.meta.url), 'utf8')
  const executable = sql.replace(/^\\s*--.*$/gm, '').trim()
  assert.match(executable, /^with\\b[\\s\\S]*?select\\b/i)
  assert.doesNotMatch(executable, /^\\s*(insert|update|delete|alter|create|drop|grant|revoke|call|do)\\b/im)
  assert.match(sql, /relforcerowsecurity/i)
  assert.match(sql, /has_table_privilege/i)
  assert.match(sql, /convalidated/i)
  assert.match(sql, /refund_accounts_missing_invoice/i)
  assert.match(sql, /refund_accounts_missing_payment/i)
})


test('SQL requires GST allocation to reconcile when the invoice is fully paid', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261127093500_recruitos_billing_invoice_payment_registry.sql', import.meta.url), 'utf8')
  assert.match(sql, /v_paid_total = v_invoice\\.total_amount_paise[\\s\\S]*?v_gst_total <> v_invoice\\.gst_amount_paise/)
})


test('postflight explicitly reports missing tables, constraints, functions and triggers', () => {
  const sql = readFileSync(new URL('../supabase/verification/billing_invoice_payment_registry_postflight.sql', import.meta.url), 'utf8')
  for (const expected of ['expected_tables', 'expected_constraints', 'expected_functions', 'expected_triggers']) assert.ok(sql.includes(expected))
})
