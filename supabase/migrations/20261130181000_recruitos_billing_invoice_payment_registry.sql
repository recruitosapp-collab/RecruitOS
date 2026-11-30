-- RecruitOS normalized SaaS invoice and verified-payment source registry.
-- Source-only migration: do not apply to shared Preview or Production.
-- Every registration RPC requires service_role plus a current tenant Owner assertion.
-- This records immutable issued-invoice and independently verified captured-payment facts.
-- No checkout, Cashfree request, webhook verification, or refund operation is performed.

create table public.billing_invoices (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  id uuid not null,
  invoice_number text not null check (length(trim(invoice_number)) between 1 and 80),
  plan_code text not null check (plan_code ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  plan_version integer not null check (plan_version > 0),
  billing_period_start date not null,
  billing_period_end date not null,
  currency text not null check (currency = 'INR'),
  subtotal_paise bigint not null check (subtotal_paise between 0 and 9007199254740991),
  gst_amount_paise bigint not null check (gst_amount_paise between 0 and 9007199254740991),
  total_amount_paise bigint not null check (total_amount_paise between 1 and 9007199254740991),
  issued_at timestamptz not null,
  due_at timestamptz not null,
  invoice_snapshot jsonb not null,
  registered_by uuid not null,
  registered_at timestamptz not null default clock_timestamp(),
  constraint billing_invoices_pk primary key (tenant_id, id),
  constraint billing_invoices_number_uq unique (tenant_id, invoice_number),
  constraint billing_invoices_period_ck check (billing_period_end >= billing_period_start),
  constraint billing_invoices_due_ck check (due_at >= issued_at),
  constraint billing_invoices_total_ck check (total_amount_paise::numeric = subtotal_paise::numeric + gst_amount_paise::numeric),
  constraint billing_invoices_snapshot_ck check (
    jsonb_typeof(invoice_snapshot) = 'object'
    and jsonb_typeof(invoice_snapshot -> 'billTo') = 'object'
    and jsonb_typeof(invoice_snapshot -> 'lineItems') = 'array'
    and pg_column_size(invoice_snapshot) <= 65536
  )
);

create table public.billing_payments (
  tenant_id uuid not null,
  invoice_id uuid not null,
  payment_reference text not null check (length(trim(payment_reference)) between 1 and 160),
  provider_code text not null check (provider_code ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  provider_order_reference text not null check (length(trim(provider_order_reference)) between 1 and 160),
  currency text not null check (currency = 'INR'),
  paid_amount_paise bigint not null check (paid_amount_paise between 1 and 9007199254740991),
  gst_amount_paise bigint not null check (gst_amount_paise between 0 and paid_amount_paise),
  paid_at timestamptz not null,
  verified_by uuid not null,
  verification_reference text not null check (length(trim(verification_reference)) between 1 and 120),
  registered_at timestamptz not null default clock_timestamp(),
  constraint billing_payments_pk primary key (tenant_id, invoice_id, payment_reference),
  constraint billing_payments_invoice_fk foreign key (tenant_id, invoice_id)
    references public.billing_invoices (tenant_id, id) on delete restrict,
  constraint billing_payments_provider_reference_uq unique (tenant_id, provider_code, payment_reference)
);

create index billing_payments_invoice_paid_idx
  on public.billing_payments (tenant_id, invoice_id, paid_at, payment_reference);

alter table public.billing_invoices enable row level security;
alter table public.billing_invoices force row level security;
alter table public.billing_payments enable row level security;
alter table public.billing_payments force row level security;
revoke all on table public.billing_invoices, public.billing_payments from public, anon, authenticated, service_role;
grant select on table public.billing_invoices, public.billing_payments to service_role;

create or replace function public.recruitos_reject_billing_invoice_payment_mutation()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
begin
  raise exception 'Issued SaaS invoice and verified payment facts are append-only';
end;
$$;

create trigger billing_invoices_append_only
before update or delete on public.billing_invoices
for each row execute function public.recruitos_reject_billing_invoice_payment_mutation();

create trigger billing_payments_append_only
before update or delete on public.billing_payments
for each row execute function public.recruitos_reject_billing_invoice_payment_mutation();

create or replace function public.recruitos_register_billing_invoice(
  p_tenant_id uuid, p_invoice_id uuid, p_invoice_number text,
  p_plan_code text, p_plan_version integer, p_billing_period_start date,
  p_billing_period_end date, p_currency text, p_subtotal_paise bigint,
  p_gst_amount_paise bigint, p_total_amount_paise bigint,
  p_issued_at timestamptz, p_due_at timestamptz, p_invoice_snapshot jsonb,
  p_registered_by uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_invoice public.billing_invoices%rowtype;
  v_line jsonb;
  v_line_count integer;
  v_subtotal numeric := 0;
  v_gst numeric := 0;
  v_total numeric := 0;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required';
  end if;
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_registered_by::text);
  if p_tenant_id is null or p_invoice_id is null or p_registered_by is null
     or p_invoice_number is null or length(trim(p_invoice_number)) not between 1 and 80
     or p_plan_code is null or p_plan_code !~ '^[a-z0-9][a-z0-9_-]{0,63}$'
     or p_plan_version is null or p_plan_version < 1
     or p_billing_period_start is null or p_billing_period_end is null
     or p_billing_period_end < p_billing_period_start
     or p_currency is distinct from 'INR'
     or p_subtotal_paise is null or p_subtotal_paise < 0 or p_subtotal_paise > 9007199254740991
     or p_gst_amount_paise is null or p_gst_amount_paise < 0 or p_gst_amount_paise > 9007199254740991
     or p_total_amount_paise is null or p_total_amount_paise < 1 or p_total_amount_paise > 9007199254740991
     or p_total_amount_paise::numeric <> p_subtotal_paise::numeric + p_gst_amount_paise::numeric
     or p_issued_at is null or p_due_at is null or p_due_at < p_issued_at
     or p_invoice_snapshot is null or jsonb_typeof(p_invoice_snapshot) is distinct from 'object'
     or jsonb_typeof(p_invoice_snapshot -> 'billTo') is distinct from 'object'
     or jsonb_typeof(p_invoice_snapshot -> 'lineItems') is distinct from 'array'
     or pg_column_size(p_invoice_snapshot) > 65536 then
    raise exception 'Invalid issued SaaS invoice snapshot';
  end if;

  v_line_count := jsonb_array_length(p_invoice_snapshot -> 'lineItems');
  if v_line_count < 1 or v_line_count > 100 then
    raise exception 'Invoice snapshot must contain between 1 and 100 line items';
  end if;
  for v_line in select value from jsonb_array_elements(p_invoice_snapshot -> 'lineItems')
  loop
    if jsonb_typeof(v_line) is distinct from 'object'
       or length(trim(coalesce(v_line ->> 'description', ''))) not between 1 and 240
       or coalesce(v_line ->> 'subtotalPaise', '') !~ '^[0-9]{1,16}$'
       or coalesce(v_line ->> 'gstAmountPaise', '') !~ '^[0-9]{1,16}$'
       or coalesce(v_line ->> 'totalPaise', '') !~ '^[0-9]{1,16}$' then
      raise exception 'Invalid SaaS invoice line item';
    end if;
    if (v_line ->> 'totalPaise')::numeric <>
       (v_line ->> 'subtotalPaise')::numeric + (v_line ->> 'gstAmountPaise')::numeric then
      raise exception 'SaaS invoice line item arithmetic is invalid';
    end if;
    v_subtotal := v_subtotal + (v_line ->> 'subtotalPaise')::numeric;
    v_gst := v_gst + (v_line ->> 'gstAmountPaise')::numeric;
    v_total := v_total + (v_line ->> 'totalPaise')::numeric;
  end loop;
  if v_subtotal <> p_subtotal_paise or v_gst <> p_gst_amount_paise or v_total <> p_total_amount_paise then
    raise exception 'SaaS invoice line items do not reconcile to header totals';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'billing-invoice-id:' || p_tenant_id::text || ':' || p_invoice_id::text, 0
  ));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'billing-invoice-number:' || p_tenant_id::text || ':' || trim(p_invoice_number), 0
  ));

  insert into public.billing_invoices (
    tenant_id, id, invoice_number, plan_code, plan_version, billing_period_start,
    billing_period_end, currency, subtotal_paise, gst_amount_paise, total_amount_paise,
    issued_at, due_at, invoice_snapshot, registered_by
  ) values (
    p_tenant_id, p_invoice_id, trim(p_invoice_number), p_plan_code, p_plan_version,
    p_billing_period_start, p_billing_period_end, p_currency, p_subtotal_paise,
    p_gst_amount_paise, p_total_amount_paise, p_issued_at, p_due_at,
    p_invoice_snapshot, p_registered_by
  ) on conflict (tenant_id, id) do nothing;
  get diagnostics v_inserted = row_count;

  select * into v_invoice from public.billing_invoices
  where tenant_id = p_tenant_id and id = p_invoice_id for update;
  if not found then raise exception 'Issued SaaS invoice registration failed'; end if;
  if v_invoice.invoice_number is distinct from trim(p_invoice_number)
     or v_invoice.plan_code is distinct from p_plan_code
     or v_invoice.plan_version is distinct from p_plan_version
     or v_invoice.billing_period_start is distinct from p_billing_period_start
     or v_invoice.billing_period_end is distinct from p_billing_period_end
     or v_invoice.currency is distinct from p_currency
     or v_invoice.subtotal_paise is distinct from p_subtotal_paise
     or v_invoice.gst_amount_paise is distinct from p_gst_amount_paise
     or v_invoice.total_amount_paise is distinct from p_total_amount_paise
     or v_invoice.issued_at is distinct from p_issued_at
     or v_invoice.due_at is distinct from p_due_at
     or v_invoice.invoice_snapshot is distinct from p_invoice_snapshot
     or v_invoice.registered_by is distinct from p_registered_by then
    raise exception 'SaaS invoice identity was reused with different immutable facts';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'invoice', pg_catalog.to_jsonb(v_invoice));
end;
$$;

create or replace function public.recruitos_register_billing_payment(
  p_tenant_id uuid, p_invoice_id uuid, p_payment_reference text,
  p_provider_code text, p_provider_order_reference text, p_currency text,
  p_paid_amount_paise bigint, p_gst_amount_paise bigint, p_paid_at timestamptz,
  p_verified_by uuid, p_verification_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_invoice public.billing_invoices%rowtype;
  v_payment public.billing_payments%rowtype;
  v_paid_total numeric := 0;
  v_gst_total numeric := 0;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required';
  end if;
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_verified_by::text);
  if p_tenant_id is null or p_invoice_id is null or p_verified_by is null
     or p_payment_reference is null or length(trim(p_payment_reference)) not between 1 and 160
     or p_provider_code is null or p_provider_code !~ '^[a-z0-9][a-z0-9_-]{0,39}$'
     or p_provider_order_reference is null or length(trim(p_provider_order_reference)) not between 1 and 160
     or p_currency is distinct from 'INR'
     or p_paid_amount_paise is null or p_paid_amount_paise < 1 or p_paid_amount_paise > 9007199254740991
     or p_gst_amount_paise is null or p_gst_amount_paise < 0 or p_gst_amount_paise > p_paid_amount_paise
     or p_paid_at is null
     or p_verification_reference is null or length(trim(p_verification_reference)) not between 1 and 120 then
    raise exception 'Invalid verified SaaS payment snapshot';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'billing-payment-invoice:' || p_tenant_id::text || ':' || p_invoice_id::text, 0
  ));
  select * into v_invoice from public.billing_invoices
  where tenant_id = p_tenant_id and id = p_invoice_id for update;
  if not found then raise exception 'Issued SaaS invoice was not found'; end if;
  if p_currency is distinct from v_invoice.currency then
    raise exception 'Payment currency does not match the issued invoice';
  end if;

  insert into public.billing_payments (
    tenant_id, invoice_id, payment_reference, provider_code, provider_order_reference,
    currency, paid_amount_paise, gst_amount_paise, paid_at, verified_by, verification_reference
  ) values (
    p_tenant_id, p_invoice_id, trim(p_payment_reference), p_provider_code,
    trim(p_provider_order_reference), p_currency, p_paid_amount_paise,
    p_gst_amount_paise, p_paid_at, p_verified_by, trim(p_verification_reference)
  ) on conflict (tenant_id, invoice_id, payment_reference) do nothing;
  get diagnostics v_inserted = row_count;

  select * into v_payment from public.billing_payments
  where tenant_id = p_tenant_id and invoice_id = p_invoice_id
    and payment_reference = trim(p_payment_reference) for update;
  if not found then raise exception 'Verified SaaS payment registration failed'; end if;
  if v_payment.provider_code is distinct from p_provider_code
     or v_payment.provider_order_reference is distinct from trim(p_provider_order_reference)
     or v_payment.currency is distinct from p_currency
     or v_payment.paid_amount_paise is distinct from p_paid_amount_paise
     or v_payment.gst_amount_paise is distinct from p_gst_amount_paise
     or v_payment.paid_at is distinct from p_paid_at
     or v_payment.verified_by is distinct from p_verified_by
     or v_payment.verification_reference is distinct from trim(p_verification_reference) then
    raise exception 'Provider payment reference was reused with different verified facts';
  end if;

  select coalesce(sum(paid_amount_paise), 0), coalesce(sum(gst_amount_paise), 0)
  into v_paid_total, v_gst_total
  from public.billing_payments
  where tenant_id = p_tenant_id and invoice_id = p_invoice_id;
  if v_paid_total > v_invoice.total_amount_paise or v_gst_total > v_invoice.gst_amount_paise then
    raise exception 'Verified payments exceed the issued invoice or GST balance';
  end if;
  if v_paid_total = v_invoice.total_amount_paise and v_gst_total <> v_invoice.gst_amount_paise then
    raise exception 'Fully paid invoice GST allocation must equal issued invoice GST';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'payment', pg_catalog.to_jsonb(v_payment));
end;
$$;

alter table public.billing_refund_accounts
  add constraint billing_refund_accounts_invoice_fk
  foreign key (tenant_id, invoice_id)
  references public.billing_invoices (tenant_id, id)
  on delete restrict not valid;

alter table public.billing_refund_accounts
  add constraint billing_refund_accounts_payment_fk
  foreign key (tenant_id, invoice_id, payment_reference)
  references public.billing_payments (tenant_id, invoice_id, payment_reference)
  on delete restrict not valid;

create or replace function public.recruitos_validate_billing_refund_account_source()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_payment public.billing_payments%rowtype;
begin
  select * into v_payment from public.billing_payments
  where tenant_id = new.tenant_id and invoice_id = new.invoice_id
    and payment_reference = new.payment_reference;
  if not found then raise exception 'Refund account requires a registered verified payment'; end if;
  if new.currency is distinct from v_payment.currency
     or new.paid_amount_paise is distinct from v_payment.paid_amount_paise
     or new.gst_amount_paise is distinct from v_payment.gst_amount_paise then
    raise exception 'Refund account snapshot must exactly match the verified payment';
  end if;
  return new;
end;
$$;

create trigger billing_refund_accounts_source_guard
before insert on public.billing_refund_accounts
for each row execute function public.recruitos_validate_billing_refund_account_source();

revoke all on function public.recruitos_reject_billing_invoice_payment_mutation() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_register_billing_invoice(uuid, uuid, text, text, integer, date, date, text, bigint, bigint, bigint, timestamptz, timestamptz, jsonb, uuid) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_register_billing_payment(uuid, uuid, text, text, text, text, bigint, bigint, timestamptz, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_validate_billing_refund_account_source() from public, anon, authenticated, service_role;
grant execute on function public.recruitos_register_billing_invoice(uuid, uuid, text, text, integer, date, date, text, bigint, bigint, bigint, timestamptz, timestamptz, jsonb, uuid) to service_role;
grant execute on function public.recruitos_register_billing_payment(uuid, uuid, text, text, text, text, bigint, bigint, timestamptz, uuid, text) to service_role;
