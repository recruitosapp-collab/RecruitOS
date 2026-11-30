-- RecruitOS SaaS billing refund ledger, ordered before the normalized invoice/payment registry.
-- Source-only migration: do not apply to shared Preview or Production.
-- Every write RPC requires service_role plus a current tenant Owner assertion.
-- This records immutable verified INR payment snapshots and append-only refund transitions.
-- No payment-provider operation is performed by these RPCs.

create table if not exists public.billing_refund_accounts (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  invoice_id uuid not null,
  payment_reference text not null check (length(trim(payment_reference)) between 1 and 160),
  currency text not null check (currency = 'INR'),
  paid_amount_paise bigint not null check (paid_amount_paise between 1 and 9007199254740991),
  gst_amount_paise bigint not null default 0 check (gst_amount_paise between 0 and paid_amount_paise),
  registered_by uuid not null,
  registered_at timestamptz not null default clock_timestamp(),
  primary key (tenant_id, invoice_id, payment_reference)
);

create table if not exists public.billing_refund_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  invoice_id uuid not null,
  payment_reference text not null,
  refund_id uuid not null,
  sequence_no integer not null check (sequence_no > 0),
  event_type text not null check (event_type in (
    'refund_requested', 'refund_approved', 'refund_submitted',
    'refund_succeeded', 'refund_failed', 'refund_tax_reviewed'
  )),
  amount_paise bigint not null check (amount_paise between 1 and 9007199254740991),
  currency text not null check (currency = 'INR'),
  idempotency_key text not null check (length(trim(idempotency_key)) between 1 and 200),
  actor_id uuid not null,
  reason text,
  approval_reference text,
  provider_refund_id text,
  provider_idempotency_key text,
  tax_disposition text,
  tax_review_reference text,
  credit_note_reference text,
  created_at timestamptz not null default clock_timestamp(),
  constraint billing_refund_events_account_fk
    foreign key (tenant_id, invoice_id, payment_reference)
    references public.billing_refund_accounts (tenant_id, invoice_id, payment_reference)
    on delete restrict,
  constraint billing_refund_events_idempotency_uq unique (tenant_id, idempotency_key),
  constraint billing_refund_events_transition_uq
    unique (tenant_id, refund_id, event_type),
  constraint billing_refund_events_sequence_uq
    unique (tenant_id, refund_id, sequence_no),
  constraint billing_refund_events_reason_ck
    check (reason is null or length(trim(reason)) between 3 and 300),
  constraint billing_refund_events_approval_ck
    check (approval_reference is null or length(trim(approval_reference)) between 1 and 80),
  constraint billing_refund_events_provider_id_ck
    check (provider_refund_id is null or length(trim(provider_refund_id)) between 1 and 160),
  constraint billing_refund_events_provider_key_ck
    check (provider_idempotency_key is null or length(trim(provider_idempotency_key)) between 1 and 128),
  constraint billing_refund_events_tax_disposition_ck
    check (tax_disposition is null or tax_disposition in ('credit_note_issued', 'no_adjustment_required', 'not_applicable')),
  constraint billing_refund_events_tax_reference_ck
    check (tax_review_reference is null or length(trim(tax_review_reference)) between 1 and 100),
  constraint billing_refund_events_credit_note_ck
    check (credit_note_reference is null or length(trim(credit_note_reference)) between 1 and 100)
);

create index if not exists billing_refund_events_invoice_sequence_idx
  on public.billing_refund_events (tenant_id, invoice_id, payment_reference, sequence_no);
create index if not exists billing_refund_events_tenant_created_idx
  on public.billing_refund_events (tenant_id, created_at desc);
create unique index if not exists billing_refund_events_provider_refund_uq
  on public.billing_refund_events (tenant_id, provider_refund_id)
  where event_type = 'refund_submitted' and provider_refund_id is not null;
create unique index if not exists billing_refund_events_provider_key_uq
  on public.billing_refund_events (tenant_id, provider_idempotency_key)
  where event_type = 'refund_submitted' and provider_idempotency_key is not null;

alter table public.billing_refund_accounts enable row level security;
alter table public.billing_refund_accounts force row level security;
alter table public.billing_refund_events enable row level security;
alter table public.billing_refund_events force row level security;
revoke all on table public.billing_refund_accounts, public.billing_refund_events from public, anon, authenticated, service_role;
grant select on table public.billing_refund_accounts, public.billing_refund_events to service_role;

create or replace function public.recruitos_reject_billing_refund_mutation()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
begin
  raise exception 'Billing refund history is append-only';
end;
$$;

create or replace function public.recruitos_register_billing_refund_account(
  p_tenant_id uuid,
  p_invoice_id uuid,
  p_payment_reference text,
  p_currency text,
  p_paid_amount_paise bigint,
  p_gst_amount_paise bigint,
  p_registered_by uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_account public.billing_refund_accounts%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required';
  end if;
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_registered_by::text);
  if p_tenant_id is null or p_invoice_id is null or p_registered_by is null
     or p_payment_reference is null or length(trim(p_payment_reference)) < 1 or length(trim(p_payment_reference)) > 160
     or p_currency is distinct from 'INR'
     or p_paid_amount_paise is null or p_paid_amount_paise < 1 or p_paid_amount_paise > 9007199254740991
     or p_gst_amount_paise is null or p_gst_amount_paise < 0 or p_gst_amount_paise > p_paid_amount_paise then
    raise exception 'Invalid verified billing refund account snapshot';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'billing-refund-account:' || p_tenant_id::text || ':' || p_invoice_id::text || ':' || trim(p_payment_reference), 0
  ));

  insert into public.billing_refund_accounts (
    tenant_id, invoice_id, payment_reference, currency,
    paid_amount_paise, gst_amount_paise, registered_by
  ) values (
    p_tenant_id, p_invoice_id, trim(p_payment_reference), p_currency,
    p_paid_amount_paise, p_gst_amount_paise, p_registered_by
  ) on conflict (tenant_id, invoice_id, payment_reference) do nothing;
  get diagnostics v_inserted = row_count;

  select * into v_account
  from public.billing_refund_accounts
  where tenant_id = p_tenant_id
    and invoice_id = p_invoice_id
    and payment_reference = trim(p_payment_reference)
  for update;

  if v_account.currency is distinct from p_currency
     or v_account.paid_amount_paise is distinct from p_paid_amount_paise
     or v_account.gst_amount_paise is distinct from p_gst_amount_paise then
    raise exception 'Verified billing refund account snapshot is immutable';
  end if;

  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'account', pg_catalog.to_jsonb(v_account));
end;
$$;

create or replace function public.recruitos_apply_billing_refund_event(
  p_tenant_id uuid,
  p_invoice_id uuid,
  p_payment_reference text,
  p_refund_id uuid,
  p_event_type text,
  p_amount_paise bigint,
  p_idempotency_key text,
  p_actor_id uuid,
  p_reason text default null,
  p_approval_reference text default null,
  p_provider_refund_id text default null,
  p_provider_idempotency_key text default null,
  p_tax_disposition text default null,
  p_tax_review_reference text default null,
  p_credit_note_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_account public.billing_refund_accounts%rowtype;
  v_existing public.billing_refund_events%rowtype;
  v_request public.billing_refund_events%rowtype;
  v_approved public.billing_refund_events%rowtype;
  v_submitted public.billing_refund_events%rowtype;
  v_succeeded public.billing_refund_events%rowtype;
  v_failed public.billing_refund_events%rowtype;
  v_tax_review public.billing_refund_events%rowtype;
  v_event public.billing_refund_events%rowtype;
  v_has_request boolean := false;
  v_has_approved boolean := false;
  v_has_submitted boolean := false;
  v_has_succeeded boolean := false;
  v_has_failed boolean := false;
  v_has_tax_review boolean := false;
  v_committed_paise bigint := 0;
  v_sequence integer := 1;
  v_suffix text;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required';
  end if;
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id::text);
  if p_tenant_id is null or p_invoice_id is null or p_payment_reference is null or p_event_type is null
     or length(trim(p_payment_reference)) < 1 or length(trim(p_payment_reference)) > 160
     or p_refund_id is null or p_actor_id is null
     or p_event_type not in ('refund_requested', 'refund_approved', 'refund_submitted', 'refund_succeeded', 'refund_failed', 'refund_tax_reviewed')
     or p_amount_paise is null or p_amount_paise < 1 or p_amount_paise > 9007199254740991
     or p_idempotency_key is null or length(trim(p_idempotency_key)) < 1 or length(trim(p_idempotency_key)) > 200 then
    raise exception 'Invalid billing refund event arguments';
  end if;

  v_suffix := case p_event_type
    when 'refund_requested' then 'requested'
    when 'refund_approved' then 'approved'
    when 'refund_submitted' then 'submitted'
    when 'refund_succeeded' then 'succeeded'
    when 'refund_failed' then 'failed'
    when 'refund_tax_reviewed' then 'tax-reviewed'
  end;
  if p_idempotency_key <> 'billing-refund:' || p_refund_id::text || ':' || v_suffix then
    raise exception 'Invalid billing refund idempotency key';
  end if;

  if (p_event_type = 'refund_requested') is distinct from (p_reason is not null)
     or (p_event_type = 'refund_approved') is distinct from (p_approval_reference is not null)
     or (p_event_type in ('refund_submitted', 'refund_succeeded', 'refund_failed')) is distinct from (p_provider_refund_id is not null)
     or (p_event_type = 'refund_submitted') is distinct from (p_provider_idempotency_key is not null)
     or (p_event_type = 'refund_tax_reviewed') is distinct from (p_tax_disposition is not null)
     or (p_event_type = 'refund_tax_reviewed') is distinct from (p_tax_review_reference is not null) then
    raise exception 'Billing refund event contains fields for another transition';
  end if;
  if p_reason is not null and length(trim(p_reason)) not between 3 and 300 then raise exception 'Invalid refund reason'; end if;
  if p_approval_reference is not null and length(trim(p_approval_reference)) not between 1 and 80 then raise exception 'Invalid refund approval reference'; end if;
  if p_provider_refund_id is not null and length(trim(p_provider_refund_id)) not between 1 and 160 then raise exception 'Invalid provider refund ID'; end if;
  if p_provider_idempotency_key is not null and length(trim(p_provider_idempotency_key)) not between 1 and 128 then raise exception 'Invalid provider idempotency key'; end if;
  if p_tax_review_reference is not null and length(trim(p_tax_review_reference)) not between 1 and 100 then raise exception 'Invalid tax review reference'; end if;
  if p_credit_note_reference is not null and length(trim(p_credit_note_reference)) not between 1 and 100 then raise exception 'Invalid credit note reference'; end if;
  if p_event_type <> 'refund_succeeded' and p_event_type <> 'refund_tax_reviewed' and p_credit_note_reference is not null then
    raise exception 'Credit note reference is not valid for this refund transition';
  end if;
  if p_event_type = 'refund_tax_reviewed' and p_tax_disposition not in ('credit_note_issued', 'no_adjustment_required', 'not_applicable') then
    raise exception 'Invalid refund tax disposition';
  end if;

  -- Serialize a refund ID across every payment in the tenant before taking the
  -- invoice/payment balance lock. Every transition uses this lock order.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'billing-refund-id:' || p_tenant_id::text || ':' || p_refund_id::text, 0
  ));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'billing-refund:' || p_tenant_id::text || ':' || p_invoice_id::text || ':' || trim(p_payment_reference), 0
  ));

  select * into v_account
  from public.billing_refund_accounts
  where tenant_id = p_tenant_id
    and invoice_id = p_invoice_id
    and payment_reference = trim(p_payment_reference)
  for update;
  if not found then raise exception 'Verified paid invoice/payment snapshot was not registered'; end if;

  select * into v_existing
  from public.billing_refund_events
  where tenant_id = p_tenant_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_existing.invoice_id is distinct from p_invoice_id
       or v_existing.payment_reference is distinct from trim(p_payment_reference)
       or v_existing.refund_id is distinct from p_refund_id
       or v_existing.event_type is distinct from p_event_type
       or v_existing.amount_paise is distinct from p_amount_paise
       or v_existing.actor_id is distinct from p_actor_id
       or v_existing.reason is distinct from nullif(trim(p_reason), '')
       or v_existing.approval_reference is distinct from nullif(trim(p_approval_reference), '')
       or v_existing.provider_refund_id is distinct from nullif(trim(p_provider_refund_id), '')
       or v_existing.provider_idempotency_key is distinct from nullif(trim(p_provider_idempotency_key), '')
       or v_existing.tax_disposition is distinct from p_tax_disposition
       or v_existing.tax_review_reference is distinct from nullif(trim(p_tax_review_reference), '')
       or v_existing.credit_note_reference is distinct from nullif(trim(p_credit_note_reference), '') then
      raise exception 'Billing refund idempotency key was reused with different details';
    end if;
    return pg_catalog.jsonb_build_object('duplicate', true, 'event', pg_catalog.to_jsonb(v_existing));
  end if;

  if exists (
    select 1 from public.billing_refund_events e
    where e.tenant_id = p_tenant_id and e.refund_id = p_refund_id
      and (e.invoice_id <> p_invoice_id or e.payment_reference <> trim(p_payment_reference))
  ) then
    raise exception 'Refund ID is already attached to another invoice/payment';
  end if;

  select * into v_request from public.billing_refund_events
  where tenant_id = p_tenant_id and invoice_id = p_invoice_id
    and payment_reference = trim(p_payment_reference) and refund_id = p_refund_id
    and event_type = 'refund_requested';
  v_has_request := found;
  select * into v_approved from public.billing_refund_events
  where tenant_id = p_tenant_id and invoice_id = p_invoice_id
    and payment_reference = trim(p_payment_reference) and refund_id = p_refund_id
    and event_type = 'refund_approved';
  v_has_approved := found;
  select * into v_submitted from public.billing_refund_events
  where tenant_id = p_tenant_id and invoice_id = p_invoice_id
    and payment_reference = trim(p_payment_reference) and refund_id = p_refund_id
    and event_type = 'refund_submitted';
  v_has_submitted := found;
  select * into v_succeeded from public.billing_refund_events
  where tenant_id = p_tenant_id and invoice_id = p_invoice_id
    and payment_reference = trim(p_payment_reference) and refund_id = p_refund_id
    and event_type = 'refund_succeeded';
  v_has_succeeded := found;
  select * into v_failed from public.billing_refund_events
  where tenant_id = p_tenant_id and invoice_id = p_invoice_id
    and payment_reference = trim(p_payment_reference) and refund_id = p_refund_id
    and event_type = 'refund_failed';
  v_has_failed := found;
  select * into v_tax_review from public.billing_refund_events
  where tenant_id = p_tenant_id and invoice_id = p_invoice_id
    and payment_reference = trim(p_payment_reference) and refund_id = p_refund_id
    and event_type = 'refund_tax_reviewed';
  v_has_tax_review := found;

  if p_event_type = 'refund_requested' then
    if v_has_request or v_has_approved or v_has_submitted or v_has_succeeded or v_has_failed or v_has_tax_review then
      raise exception 'Refund request already exists';
    end if;
    if p_amount_paise > v_account.paid_amount_paise then raise exception 'Refund request exceeds the verified payment'; end if;
  elsif p_event_type = 'refund_approved' then
    if not v_has_request or v_has_approved or p_amount_paise <> v_request.amount_paise then
      raise exception 'Refund cannot be approved in its current state';
    end if;
    select coalesce(sum(a.amount_paise), 0) into v_committed_paise
    from public.billing_refund_events a
    where a.tenant_id = p_tenant_id and a.invoice_id = p_invoice_id
      and a.payment_reference = trim(p_payment_reference) and a.event_type = 'refund_approved'
      and not exists (
        select 1 from public.billing_refund_events f
        where f.tenant_id = a.tenant_id and f.invoice_id = a.invoice_id
          and f.payment_reference = a.payment_reference and f.refund_id = a.refund_id
          and f.event_type = 'refund_failed'
      );
    if v_committed_paise + p_amount_paise > v_account.paid_amount_paise then
      raise exception 'Refund approval exceeds the remaining verified paid balance';
    end if;
  elsif p_event_type = 'refund_submitted' then
    if not v_has_request or not v_has_approved or v_has_submitted or v_has_succeeded or v_has_failed
       or p_amount_paise <> v_request.amount_paise then
      raise exception 'Refund cannot be submitted before approval';
    end if;
  elsif p_event_type in ('refund_succeeded', 'refund_failed') then
    if not v_has_submitted or v_has_succeeded or v_has_failed
       or p_amount_paise <> v_request.amount_paise
       or p_provider_refund_id is distinct from v_submitted.provider_refund_id then
      raise exception 'Provider refund outcome does not match a pending submission';
    end if;
    if p_event_type = 'refund_failed' and p_credit_note_reference is not null then
      raise exception 'Failed refunds cannot carry a credit note reference';
    end if;
  elsif p_event_type = 'refund_tax_reviewed' then
    if not v_has_succeeded or v_has_tax_review or p_amount_paise <> v_request.amount_paise then
      raise exception 'Refund tax review requires one successful, unreviewed refund';
    end if;
    if v_account.gst_amount_paise > 0 then
      if p_tax_disposition not in ('credit_note_issued', 'no_adjustment_required') then
        raise exception 'GST refund requires an explicit finance tax disposition';
      end if;
    elsif p_tax_disposition <> 'not_applicable' then
      raise exception 'Non-GST refund must use not_applicable tax disposition';
    end if;
    if (p_tax_disposition = 'credit_note_issued') is distinct from (p_credit_note_reference is not null) then
      raise exception 'Credit note reference must match the tax disposition';
    end if;
  end if;

  select coalesce(max(sequence_no), 0) + 1 into v_sequence
  from public.billing_refund_events
  where tenant_id = p_tenant_id and invoice_id = p_invoice_id
    and payment_reference = trim(p_payment_reference) and refund_id = p_refund_id;

  insert into public.billing_refund_events (
    tenant_id, invoice_id, payment_reference, refund_id, sequence_no,
    event_type, amount_paise, currency, idempotency_key, actor_id,
    reason, approval_reference, provider_refund_id, provider_idempotency_key,
    tax_disposition, tax_review_reference, credit_note_reference
  ) values (
    p_tenant_id, p_invoice_id, trim(p_payment_reference), p_refund_id, v_sequence,
    p_event_type, p_amount_paise, v_account.currency, trim(p_idempotency_key), p_actor_id,
    nullif(trim(p_reason), ''), nullif(trim(p_approval_reference), ''),
    nullif(trim(p_provider_refund_id), ''), nullif(trim(p_provider_idempotency_key), ''),
    p_tax_disposition, nullif(trim(p_tax_review_reference), ''), nullif(trim(p_credit_note_reference), '')
  ) returning * into v_event;
  get diagnostics v_inserted = row_count;

  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'event', pg_catalog.to_jsonb(v_event));
end;
$$;

create trigger billing_refund_accounts_append_only
before update or delete on public.billing_refund_accounts
for each row execute function public.recruitos_reject_billing_refund_mutation();
create trigger billing_refund_events_append_only
before update or delete on public.billing_refund_events
for each row execute function public.recruitos_reject_billing_refund_mutation();

revoke all on function public.recruitos_reject_billing_refund_mutation() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_register_billing_refund_account(uuid, uuid, text, text, bigint, bigint, uuid) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_apply_billing_refund_event(uuid, uuid, text, uuid, text, bigint, text, uuid, text, text, text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.recruitos_register_billing_refund_account(uuid, uuid, text, text, bigint, bigint, uuid) to service_role;
grant execute on function public.recruitos_apply_billing_refund_event(uuid, uuid, text, uuid, text, bigint, text, uuid, text, text, text, text, text, text, text) to service_role;

comment on table public.billing_refund_accounts is
  'Immutable server-attested snapshot of a verified INR subscription invoice payment. This bridge remains until normalized billing_invoices/billing_payments are introduced.';
comment on table public.billing_refund_events is
  'Append-only tenant-scoped SaaS refund events. Atomic state transitions, idempotency and refundable-balance reservation are enforced by service-role-only RPCs.';
comment on function public.recruitos_register_billing_refund_account(uuid, uuid, text, text, bigint, bigint, uuid) is
  'Registers an immutable verified INR payment snapshot only after current tenant Owner authorization; no provider operation is performed.';
comment on function public.recruitos_apply_billing_refund_event(uuid, uuid, text, uuid, text, bigint, text, uuid, text, text, text, text, text, text, text) is
  'Appends one atomic, idempotent refund transition under invoice/payment locks after current tenant Owner authorization; it never contacts a payment provider.';