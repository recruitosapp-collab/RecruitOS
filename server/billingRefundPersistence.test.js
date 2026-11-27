import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createBillingRefundRepository } from './billingRefundRepository.js'

const TENANT = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
const INVOICE = 'd8c0e3f2-8b7c-4e4a-8a2a-55b3d51f7c01'
const REFUND = 'e7d0a4c8-5b1f-4a9b-9e7a-1c2d3e4f5a60'
const ACTOR = 'a7d0a4c8-5b1f-4a9b-9e7a-1c2d3e4f5a61'

function fakeSupabase({ rows = [], rpcResult = { data: { duplicate: false }, error: null } } = {}) {
  const calls = []
  const query = {
    filters: [],
    select(columns) { this.columns = columns; return this },
    eq(column, value) { this.filters.push([column, value]); return this },
    order(column, options) { this.ordering = [column, options]; return this },
    limit(value) { this.pageLimit = value; return this },
    then(resolve, reject) {
      const result = { data: rows.slice(0, this.pageLimit), error: null }
      return Promise.resolve(result).then(resolve, reject)
    },
  }
  const client = {
    async rpc(name, args) { calls.push({ kind: 'rpc', name, args }); return rpcResult },
    from(table) { calls.push({ kind: 'from', table }); return query },
  }
  return { client, calls, query }
}

const requestEvent = (overrides = {}) => ({
  invoiceId: INVOICE,
  paymentReference: 'cf-payment-verified-1',
  refundId: REFUND,
  type: 'refund_requested',
  amountPaise: 50000,
  currency: 'INR',
  idempotencyKey: 'billing-refund:' + REFUND + ':requested',
  actorId: ACTOR,
  reason: 'Customer requested a verified refund',
  ...overrides,
})

test('repository requires a valid tenant UUID and a server-side Supabase client', () => {
  const fake = fakeSupabase()
  assert.throws(() => createBillingRefundRepository({ supabase: fake.client, tenantId: 'not-a-uuid' }), /Tenant ID must be a UUID/)
  assert.throws(() => createBillingRefundRepository({ supabase: {}, tenantId: TENANT }), /server-side Supabase client/)
})

test('invoice snapshot registration closes over tenant and uses integer paise', async () => {
  const fake = fakeSupabase()
  const repository = createBillingRefundRepository({ supabase: fake.client, tenantId: TENANT })
  await repository.registerInvoiceSnapshot({
    invoiceId: INVOICE, paymentReference: ' cf-payment-verified-1 ', paidAmountPaise: 176900,
    gstAmountPaise: 27000, registeredBy: ACTOR,
  })
  assert.equal(fake.calls[0].name, 'recruitos_register_billing_refund_account')
  assert.equal(fake.calls[0].args.p_tenant_id, TENANT)
  assert.equal(fake.calls[0].args.p_invoice_id, INVOICE)
  assert.equal(fake.calls[0].args.p_payment_reference, 'cf-payment-verified-1')
  assert.equal(fake.calls[0].args.p_paid_amount_paise, 176900)
})

test('invoice snapshot rejects invalid currency, unsafe paise and GST above payment', async () => {
  const fake = fakeSupabase()
  const repository = createBillingRefundRepository({ supabase: fake.client, tenantId: TENANT })
  const base = { invoiceId: INVOICE, paymentReference: 'payment-1', paidAmountPaise: 1000, gstAmountPaise: 100, registeredBy: ACTOR }
  await assert.rejects(repository.registerInvoiceSnapshot({ ...base, currency: 'USD' }), /Only verified INR/)
  await assert.rejects(repository.registerInvoiceSnapshot({ ...base, paidAmountPaise: 1.5 }), /safe integer/)
  await assert.rejects(repository.registerInvoiceSnapshot({ ...base, gstAmountPaise: 1001 }), /cannot exceed/)
  assert.equal(fake.calls.length, 0)
})

test('event persistence sends only the repository tenant and validated transition fields', async () => {
  const fake = fakeSupabase()
  const repository = createBillingRefundRepository({ supabase: fake.client, tenantId: TENANT })
  await repository.appendEvent({ invoiceId: INVOICE, paymentReference: 'cf-payment-verified-1', event: requestEvent() })
  const call = fake.calls[0]
  assert.equal(call.name, 'recruitos_apply_billing_refund_event')
  assert.equal(call.args.p_tenant_id, TENANT)
  assert.equal(call.args.p_refund_id, REFUND)
  assert.equal(call.args.p_event_type, 'refund_requested')
  assert.equal(call.args.p_amount_paise, 50000)
  assert.equal(call.args.p_reason, 'Customer requested a verified refund')
  assert.equal('tenantId' in call.args, false)
})

test('event persistence rejects cross-invoice, cross-payment, invalid actor and changed idempotency key', async () => {
  const fake = fakeSupabase()
  const repository = createBillingRefundRepository({ supabase: fake.client, tenantId: TENANT })
  await assert.rejects(repository.appendEvent({ invoiceId: INVOICE, paymentReference: 'payment-1', event: requestEvent({ invoiceId: '00000000-0000-4000-8000-000000000001' }) }), /invoice does not match/)
  await assert.rejects(repository.appendEvent({ invoiceId: INVOICE, paymentReference: 'payment-1', event: requestEvent({ paymentReference: 'other-payment' }) }), /payment does not match/)
  await assert.rejects(repository.appendEvent({ invoiceId: INVOICE, paymentReference: 'cf-payment-verified-1', event: requestEvent({ actorId: 'invalid' }) }), /Refund actor ID must be a UUID/)
  await assert.rejects(repository.appendEvent({ invoiceId: INVOICE, paymentReference: 'cf-payment-verified-1', event: requestEvent({ idempotencyKey: 'arbitrary' }) }), /idempotency key is invalid/)
  assert.equal(fake.calls.length, 0)
})

test('event persistence rejects non-INR and unsafe paise values before RPC', async () => {
  const fake = fakeSupabase()
  const repository = createBillingRefundRepository({ supabase: fake.client, tenantId: TENANT })
  await assert.rejects(repository.appendEvent({ invoiceId: INVOICE, paymentReference: 'cf-payment-verified-1', event: requestEvent({ currency: 'USD' }) }), /currency must be INR/)
  await assert.rejects(repository.appendEvent({ invoiceId: INVOICE, paymentReference: 'cf-payment-verified-1', event: requestEvent({ amountPaise: Number.MAX_SAFE_INTEGER + 1 }) }), /safe integer/)
  assert.equal(fake.calls.length, 0)
})

test('event reads always filter by tenant, invoice and payment and order by sequence', async () => {
  const row = { tenant_id: TENANT, invoice_id: INVOICE, payment_reference: 'payment-1', sequence_no: 1 }
  const fake = fakeSupabase({ rows: [row] })
  const repository = createBillingRefundRepository({ supabase: fake.client, tenantId: TENANT })
  const result = await repository.listEvents({ invoiceId: INVOICE, paymentReference: 'payment-1' })
  assert.equal(result.events.length, 1)
  assert.deepEqual(fake.query.filters, [['tenant_id', TENANT], ['invoice_id', INVOICE], ['payment_reference', 'payment-1']])
  assert.deepEqual(fake.query.ordering, ['sequence_no', { ascending: true }])
  assert.equal(fake.query.pageLimit, 251)
  assert.equal(result.truncated, false)
  await assert.rejects(repository.listEvents({ invoiceId: INVOICE, paymentReference: 'payment-1', limit: 1000 }), /between 1 and 999/)
})

test('event reads fail closed on cross-tenant rows and signal truncation', async () => {
  const fake = fakeSupabase({ rows: [{ tenant_id: '00000000-0000-4000-8000-000000000000', invoice_id: INVOICE, payment_reference: 'payment-1' }] })
  const repository = createBillingRefundRepository({ supabase: fake.client, tenantId: TENANT })
  await assert.rejects(repository.listEvents({ invoiceId: INVOICE, paymentReference: 'payment-1' }), /outside the requested scope/)

  const rows = Array.from({ length: 3 }, (_, index) => ({ tenant_id: TENANT, invoice_id: INVOICE, payment_reference: 'payment-1', sequence_no: index + 1 }))
  const full = fakeSupabase({ rows })
  const fullRepository = createBillingRefundRepository({ supabase: full.client, tenantId: TENANT })
  const truncated = await fullRepository.listEvents({ invoiceId: INVOICE, paymentReference: 'payment-1', limit: 2 })
  assert.equal(truncated.events.length, 2)
  assert.equal(truncated.truncated, true)
})

test('repository propagates storage failure without leaking provider or credential values', async () => {
  const fake = fakeSupabase({ rpcResult: { data: null, error: new Error('sensitive upstream detail') } })
  const repository = createBillingRefundRepository({ supabase: fake.client, tenantId: TENANT })
  await assert.rejects(repository.registerInvoiceSnapshot({
    invoiceId: INVOICE, paymentReference: 'payment-1', paidAmountPaise: 1000,
    gstAmountPaise: 0, registeredBy: ACTOR,
  }), (error) => error.message === 'Billing refund storage operation failed.' && error.cause === undefined)
})

test('SQL migration defines tenant-scoped immutable accounts and append-only events', () => {
  const migration = readFileSync(new URL('../supabase/migrations/20261127084500_recruitos_billing_refund_ledger.sql', import.meta.url), 'utf8')
  assert.match(migration, /billing_refund_accounts[\s\S]*?references public\.agencies\(id\) on delete restrict/i)
  assert.match(migration, /billing_refund_events_account_fk[\s\S]*?references public\.billing_refund_accounts/i)
  assert.match(migration, /unique \(tenant_id, idempotency_key\)/i)
  assert.match(migration, /unique \(tenant_id, refund_id, event_type\)/i)
  assert.match(migration, /unique \(tenant_id, refund_id, sequence_no\)/i)
  assert.match(migration, /billing_refund_accounts_append_only[\s\S]*?before update or delete/i)
  assert.match(migration, /billing_refund_events_append_only[\s\S]*?before update or delete/i)
})

test('SQL migration forces RLS and grants only service-role read plus RPC execution', () => {
  const migration = readFileSync(new URL('../supabase/migrations/20261127084500_recruitos_billing_refund_ledger.sql', import.meta.url), 'utf8')
  assert.equal((migration.match(/enable row level security/gi) || []).length, 2)
  assert.equal((migration.match(/force row level security/gi) || []).length, 2)
  assert.match(migration, /revoke all on table public\.billing_refund_accounts, public\.billing_refund_events from public, anon, authenticated/i)
  assert.match(migration, /grant select on table public\.billing_refund_accounts, public\.billing_refund_events to service_role/i)
  assert.match(migration, /auth\.role\(\)[\s\S]{0,100}service_role/i)
  assert.match(migration, /revoke execute[\s\S]*?from public, anon, authenticated/i)
  assert.match(migration, /grant execute[\s\S]*?to service_role/i)
})

test('SQL migration pins privileged function paths and serializes invoice payment transitions', () => {
  const migration = readFileSync(new URL('../supabase/migrations/20261127084500_recruitos_billing_refund_ledger.sql', import.meta.url), 'utf8')
  assert.equal((migration.match(/set search_path = pg_catalog, pg_temp/gi) || []).length, 3)
  assert.match(migration, /billing-refund-id:[\s\S]*?pg_advisory_xact_lock[\s\S]*?billing-refund:/i)
  assert.match(migration, /from public\.billing_refund_accounts[\s\S]*?for update/i)
  assert.match(migration, /sum\(a\.amount_paise\)[\s\S]*?refund_failed/i)
  assert.match(migration, /max\(sequence_no\)[\s\S]*?insert into public\.billing_refund_events/i)
})

test('SQL migration enforces paise bounds, provider uniqueness and all lifecycle states', () => {
  const migration = readFileSync(new URL('../supabase/migrations/20261127084500_recruitos_billing_refund_ledger.sql', import.meta.url), 'utf8')
  for (const type of ['refund_requested', 'refund_approved', 'refund_submitted', 'refund_succeeded', 'refund_failed', 'refund_tax_reviewed']) assert.ok(migration.includes(type))
  assert.match(migration, /9007199254740991/)
  assert.match(migration, /billing_refund_events_provider_refund_uq/)
  assert.match(migration, /where event_type = 'refund_submitted' and provider_refund_id is not null/i)
  assert.match(migration, /billing_refund_events_provider_key_uq/)
  assert.match(migration, /where event_type = 'refund_submitted' and provider_idempotency_key is not null/i)
  assert.match(migration, /remaining verified paid balance/)
  assert.match(migration, /GST refund requires an explicit finance tax disposition/)
  assert.match(migration, /Credit note reference must match the tax disposition/)
})

test('postflight is catalog-only and checks RLS, privileges, function paths and triggers', () => {
  const sql = readFileSync(new URL('../supabase/verification/billing_refund_ledger_postflight.sql', import.meta.url), 'utf8')
  const executable = sql.replace(/^\s*--.*$/gm, '').trim()
  assert.match(executable, /^select\b/i)
  assert.doesNotMatch(executable, /^\s*(insert|update|delete|alter|create|drop|grant|revoke|call|do)\b/im)
  assert.match(sql, /relrowsecurity/i)
  assert.match(sql, /relforcerowsecurity/i)
  assert.match(sql, /has_function_privilege/i)
  assert.match(sql, /proconfig/i)
  assert.match(sql, /pg_trigger/i)
})