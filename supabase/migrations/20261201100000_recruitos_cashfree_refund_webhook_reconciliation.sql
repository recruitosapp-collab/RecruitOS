-- Cashfree refund webhook reconciliation for the normalized invoice/refund registry.
-- Source-only migration. Do not apply to Production or shared Preview.
-- The provider webhook supplies no tenant identity: the RPC resolves exactly one tenant
-- from the stored Cashfree order, payment and submitted merchant refund references.
-- No provider request or refund initiation is performed by this migration.

begin;

alter table public.billing_refund_events
  alter column actor_id drop not null;

alter table public.billing_refund_events
  add column if not exists event_source text not null default 'workspace_owner';

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conname = 'billing_refund_events_actor_source_ck'
      and conrelid = 'public.billing_refund_events'::regclass
  ) then
    alter table public.billing_refund_events
      add constraint billing_refund_events_actor_source_ck
      check (
        (event_source = 'workspace_owner' and actor_id is not null)
        or (event_source = 'cashfree_webhook' and actor_id is null)
      );
  end if;
end;
$$;

create table if not exists public.billing_refund_provider_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  invoice_id uuid not null,
  payment_reference text not null,
  refund_id uuid not null,
  provider_code text not null default 'cashfree' check (provider_code = 'cashfree'),
  provider_order_reference text not null check (length(trim(provider_order_reference)) between 1 and 160),
  cf_payment_id text not null check (cf_payment_id ~ '^[0-9]{1,32}$'),
  merchant_refund_id text not null check (merchant_refund_id ~ '^[A-Za-z0-9_-]{3,40}$'),
  provider_refund_id text not null check (provider_refund_id ~ '^[0-9]{1,32}$'),
  event_kind text not null check (event_kind = 'refund_status'),
  provider_status text not null check (provider_status in (
    'SUCCESS', 'PENDING', 'PENDING_APPROVAL', 'CANCELLED', 'ONHOLD', 'REJECTED'
  )),
  amount_paise bigint not null check (amount_paise between 1 and 9007199254740991),
  currency text not null check (currency = 'INR'),
  event_time timestamptz not null,
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  idempotency_key text not null check (length(trim(idempotency_key)) between 1 and 120),
  outcome text not null check (outcome in (
    'pending', 'applied_success', 'applied_failure', 'duplicate', 'stale', 'conflict'
  )),
  result_event_id uuid,
  received_at timestamptz not null default clock_timestamp(),
  constraint billing_refund_provider_events_idempotency_uq
    unique (tenant_id, idempotency_key),
  constraint billing_refund_provider_events_account_fk
    foreign key (tenant_id, invoice_id, payment_reference)
    references public.billing_refund_accounts (tenant_id, invoice_id, payment_reference)
    on delete restrict,
  constraint billing_refund_provider_events_payment_fk
    foreign key (tenant_id, invoice_id, payment_reference)
    references public.billing_payments (tenant_id, invoice_id, payment_reference)
    on delete restrict,
  constraint billing_refund_provider_events_result_fk
    foreign key (result_event_id)
    references public.billing_refund_events (id)
    on delete restrict
);

create index if not exists billing_refund_provider_events_refund_time_idx
  on public.billing_refund_provider_events (tenant_id, refund_id, event_time desc, id desc);

alter table public.billing_refund_provider_events enable row level security;
alter table public.billing_refund_provider_events force row level security;
revoke all on table public.billing_refund_provider_events from public, anon, authenticated, service_role;
grant select on table public.billing_refund_provider_events to service_role;

drop policy if exists billing_refund_provider_events_service_select
  on public.billing_refund_provider_events;
create policy billing_refund_provider_events_service_select
  on public.billing_refund_provider_events
  for select to service_role using (true);

drop trigger if exists billing_refund_provider_events_append_only
  on public.billing_refund_provider_events;
create trigger billing_refund_provider_events_append_only
before update or delete on public.billing_refund_provider_events
for each row execute function public.recruitos_reject_billing_refund_mutation();

create or replace function public.recruitos_reconcile_cashfree_refund_webhook(
  p_order_id text,
  p_cf_payment_id text,
  p_merchant_refund_id text,
  p_provider_refund_id text,
  p_refund_status text,
  p_amount_paise bigint,
  p_currency text,
  p_event_kind text,
  p_event_time timestamptz,
  p_payload_sha256 text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_match_count integer := 0;
  v_match record;
  v_account public.billing_refund_accounts%rowtype;
  v_existing public.billing_refund_provider_events%rowtype;
  v_success public.billing_refund_events%rowtype;
  v_failed public.billing_refund_events%rowtype;
  v_latest_event_time timestamptz;
  v_provider_id_conflict boolean := false;
  v_outcome text;
  v_result_event_id uuid;
  v_next_sequence integer;
  v_idempotency_key text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required';
  end if;

  if p_order_id is null or length(trim(p_order_id)) not between 1 and 160
     or p_order_id ~ '[[:cntrl:]]'
     or p_cf_payment_id is null or p_cf_payment_id !~ '^[0-9]{1,32}$'
     or p_merchant_refund_id is null or p_merchant_refund_id !~ '^[A-Za-z0-9_-]{3,40}$'
     or p_provider_refund_id is null or p_provider_refund_id !~ '^[0-9]{1,32}$'
     or p_refund_status is null or p_refund_status not in (
       'SUCCESS', 'PENDING', 'PENDING_APPROVAL', 'CANCELLED', 'ONHOLD', 'REJECTED'
     )
     or p_amount_paise is null or p_amount_paise < 1 or p_amount_paise > 9007199254740991
     or p_currency is distinct from 'INR'
     or p_event_kind is distinct from 'refund_status'
     or p_event_time is null
     or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'Invalid Cashfree refund webhook projection';
  end if;

  v_idempotency_key := 'cashfree-refund-webhook:' || p_payload_sha256;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'cashfree-refund:' || trim(p_order_id) || ':' || trim(p_cf_payment_id) || ':' || trim(p_merchant_refund_id), 0
  ));

  select count(*)::integer into v_match_count
  from public.billing_refund_events submitted
  join public.billing_refund_accounts account
    on account.tenant_id = submitted.tenant_id
   and account.invoice_id = submitted.invoice_id
   and account.payment_reference = submitted.payment_reference
  join public.billing_payments payment
    on payment.tenant_id = submitted.tenant_id
   and payment.invoice_id = submitted.invoice_id
   and payment.payment_reference = submitted.payment_reference
  where submitted.event_type = 'refund_submitted'
    and submitted.provider_refund_id = trim(p_merchant_refund_id)
    and payment.provider_code = 'cashfree'
    and payment.provider_order_reference = trim(p_order_id)
    and payment.payment_reference = trim(p_cf_payment_id)
    and account.currency = 'INR'
    and payment.currency = 'INR'
    and account.paid_amount_paise = payment.paid_amount_paise
    and account.gst_amount_paise = payment.gst_amount_paise;

  if v_match_count = 0 then
    return pg_catalog.jsonb_build_object('found', false, 'ignored', true);
  end if;
  if v_match_count <> 1 then
    raise exception using errcode = '23505', message = 'Cashfree refund identity is ambiguous';
  end if;

  select
    submitted.tenant_id,
    submitted.invoice_id,
    submitted.payment_reference,
    submitted.refund_id,
    submitted.amount_paise,
    submitted.currency,
    payment.provider_order_reference
  into v_match
  from public.billing_refund_events submitted
  join public.billing_refund_accounts account
    on account.tenant_id = submitted.tenant_id
   and account.invoice_id = submitted.invoice_id
   and account.payment_reference = submitted.payment_reference
  join public.billing_payments payment
    on payment.tenant_id = submitted.tenant_id
   and payment.invoice_id = submitted.invoice_id
   and payment.payment_reference = submitted.payment_reference
  where submitted.event_type = 'refund_submitted'
    and submitted.provider_refund_id = trim(p_merchant_refund_id)
    and payment.provider_code = 'cashfree'
    and payment.provider_order_reference = trim(p_order_id)
    and payment.payment_reference = trim(p_cf_payment_id)
    and account.currency = 'INR'
    and payment.currency = 'INR'
    and account.paid_amount_paise = payment.paid_amount_paise
    and account.gst_amount_paise = payment.gst_amount_paise
  limit 1;

  select * into v_existing
  from public.billing_refund_provider_events
  where tenant_id = v_match.tenant_id
    and idempotency_key = v_idempotency_key
  for update;

  if found then
    if v_existing.invoice_id is distinct from v_match.invoice_id
       or v_existing.payment_reference is distinct from v_match.payment_reference
       or v_existing.refund_id is distinct from v_match.refund_id
       or v_existing.provider_order_reference is distinct from trim(p_order_id)
       or v_existing.cf_payment_id is distinct from trim(p_cf_payment_id)
       or v_existing.merchant_refund_id is distinct from trim(p_merchant_refund_id)
       or v_existing.provider_refund_id is distinct from trim(p_provider_refund_id)
       or v_existing.provider_status is distinct from p_refund_status
       or v_existing.amount_paise is distinct from p_amount_paise
       or v_existing.currency is distinct from p_currency
       or v_existing.event_time is distinct from p_event_time
       or v_existing.payload_sha256 is distinct from p_payload_sha256 then
      raise exception using errcode = '23505', message = 'Cashfree refund idempotency key conflicts with stored event';
    end if;
    return pg_catalog.jsonb_build_object(
      'found', true, 'duplicate', true, 'outcome', v_existing.outcome
    );
  end if;

  select * into v_account
  from public.billing_refund_accounts
  where tenant_id = v_match.tenant_id
    and invoice_id = v_match.invoice_id
    and payment_reference = v_match.payment_reference
  for update;

  if v_account.currency is distinct from p_currency
     or v_match.currency is distinct from p_currency
     or v_match.amount_paise is distinct from p_amount_paise then
    raise exception using errcode = '23514', message = 'Cashfree refund amount or currency does not match the submitted refund';
  end if;

  if not exists (
    select 1 from public.billing_refund_events
    where tenant_id = v_match.tenant_id and refund_id = v_match.refund_id
      and event_type = 'refund_requested' and amount_paise = p_amount_paise and currency = p_currency
  ) or not exists (
    select 1 from public.billing_refund_events
    where tenant_id = v_match.tenant_id and refund_id = v_match.refund_id
      and event_type = 'refund_approved' and amount_paise = p_amount_paise and currency = p_currency
  ) then
    raise exception using errcode = '23514', message = 'Cashfree refund is missing its approved request history';
  end if;

  select exists (
    select 1 from public.billing_refund_provider_events
    where tenant_id = v_match.tenant_id
      and refund_id = v_match.refund_id
      and provider_refund_id <> trim(p_provider_refund_id)
  ) into v_provider_id_conflict;

  select max(event_time) into v_latest_event_time
  from public.billing_refund_provider_events
  where tenant_id = v_match.tenant_id and refund_id = v_match.refund_id;

  select * into v_success
  from public.billing_refund_events
  where tenant_id = v_match.tenant_id and refund_id = v_match.refund_id
    and event_type = 'refund_succeeded';
  if not found then v_success := null; end if;

  select * into v_failed
  from public.billing_refund_events
  where tenant_id = v_match.tenant_id and refund_id = v_match.refund_id
    and event_type = 'refund_failed';
  if not found then v_failed := null; end if;

  if v_provider_id_conflict then
    v_outcome := 'conflict';
  elsif p_refund_status in ('PENDING', 'PENDING_APPROVAL', 'ONHOLD') then
    if v_success.id is not null or v_failed.id is not null
       or (v_latest_event_time is not null and p_event_time <= v_latest_event_time) then
      v_outcome := 'stale';
    else
      v_outcome := 'pending';
    end if;
  elsif p_refund_status = 'SUCCESS' then
    if v_success.id is not null then
      v_outcome := 'duplicate';
      v_result_event_id := v_success.id;
    elsif v_failed.id is not null then
      v_outcome := case when v_latest_event_time is not null and p_event_time <= v_latest_event_time
        then 'stale' else 'conflict' end;
      v_result_event_id := v_failed.id;
    else
      v_outcome := 'applied_success';
    end if;
  else
    if v_failed.id is not null then
      v_outcome := 'duplicate';
      v_result_event_id := v_failed.id;
    elsif v_success.id is not null then
      v_outcome := case when v_latest_event_time is not null and p_event_time <= v_latest_event_time
        then 'stale' else 'conflict' end;
      v_result_event_id := v_success.id;
    else
      v_outcome := 'applied_failure';
    end if;
  end if;

  if v_outcome = 'applied_success' or v_outcome = 'applied_failure' then
    select coalesce(max(sequence_no), 0) + 1 into v_next_sequence
    from public.billing_refund_events
    where tenant_id = v_match.tenant_id and refund_id = v_match.refund_id;

    insert into public.billing_refund_events (
      tenant_id, invoice_id, payment_reference, refund_id, sequence_no,
      event_type, amount_paise, currency, idempotency_key, actor_id,
      provider_refund_id, event_source
    ) values (
      v_match.tenant_id, v_match.invoice_id, v_match.payment_reference, v_match.refund_id,
      v_next_sequence,
      case when v_outcome = 'applied_success' then 'refund_succeeded' else 'refund_failed' end,
      p_amount_paise, p_currency,
      'billing-refund:' || v_match.refund_id::text || case when v_outcome = 'applied_success' then ':succeeded' else ':failed' end,
      null, trim(p_merchant_refund_id), 'cashfree_webhook'
    ) returning id into v_result_event_id;
  end if;

  insert into public.billing_refund_provider_events (
    tenant_id, invoice_id, payment_reference, refund_id, provider_code,
    provider_order_reference, cf_payment_id, merchant_refund_id, provider_refund_id,
    event_kind, provider_status, amount_paise, currency, event_time,
    payload_sha256, idempotency_key, outcome, result_event_id
  ) values (
    v_match.tenant_id, v_match.invoice_id, v_match.payment_reference, v_match.refund_id, 'cashfree',
    trim(p_order_id), trim(p_cf_payment_id), trim(p_merchant_refund_id), trim(p_provider_refund_id),
    p_event_kind, p_refund_status, p_amount_paise, p_currency, p_event_time,
    p_payload_sha256, v_idempotency_key, v_outcome, v_result_event_id
  );

  return pg_catalog.jsonb_build_object(
    'found', true,
    'duplicate', v_outcome = 'duplicate',
    'outcome', v_outcome
  );
end;
$$;

revoke all on function public.recruitos_reconcile_cashfree_refund_webhook(
  text, text, text, text, text, bigint, text, text, timestamptz, text
) from public, anon, authenticated;
grant execute on function public.recruitos_reconcile_cashfree_refund_webhook(
  text, text, text, text, text, bigint, text, text, timestamptz, text
) to service_role;

comment on function public.recruitos_reconcile_cashfree_refund_webhook(
  text, text, text, text, text, bigint, text, text, timestamptz, text
) is
  'Service-role-only Cashfree refund webhook reconciliation. Tenant is resolved from the exact persisted order, cf_payment_id and submitted merchant refund_id; no caller tenant or actor is accepted.';

comment on table public.billing_refund_provider_events is
  'Append-only, payload-hash-idempotent Cashfree refund webhook evidence. Stores references and status only, never raw provider payloads.';

commit;
