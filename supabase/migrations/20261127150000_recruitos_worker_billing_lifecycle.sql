-- RecruitOS Worker-native billing, plan-versioned entitlements, consent audit and Cashfree sandbox lifecycle.
-- Draft only. Do not apply to the shared/live Supabase project. Validate on disposable PostgreSQL first.
-- The migration deliberately seeds plan identities only; no provisional prices or plan versions are published.

create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  plan_code text not null unique check (plan_code ~ '^[a-z][a-z0-9_-]{1,31}$'),
  name text not null check (length(btrim(name)) between 1 and 80),
  active boolean not null default true,
  created_at timestamptz not null default statement_timestamp()
);

insert into public.plans (plan_code, name) values
  ('free', 'Free'),
  ('starter', 'Starter'),
  ('growth', 'Growth'),
  ('professional', 'Professional'),
  ('enterprise', 'Enterprise')
on conflict (plan_code) do nothing;

create table if not exists public.plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans(id) on delete restrict,
  version integer not null check (version > 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  effective_at timestamptz,
  currency text not null default 'INR' check (currency = 'INR'),
  monthly_price_paise bigint check (monthly_price_paise is null or monthly_price_paise >= 0),
  annual_price_paise bigint check (annual_price_paise is null or annual_price_paise >= 0),
  tax_percent numeric(5,2) not null default 18 check (tax_percent between 0 and 100),
  trial_days integer not null default 0 check (trial_days between 0 and 30),
  included_ai_credits integer check (included_ai_credits is null or included_ai_credits between 0 and 1000000),
  enforcement_enabled boolean not null default false,
  limits jsonb not null default '{}'::jsonb check (jsonb_typeof(limits) = 'object'),
  features jsonb not null default '{}'::jsonb check (jsonb_typeof(features) = 'object'),
  created_by text,
  created_at timestamptz not null default statement_timestamp(),
  unique (plan_id, version),
  unique (id, plan_id)
);

create table if not exists public.subscriptions (
  tenant_id uuid primary key references public.agencies(id) on delete cascade,
  plan_version_id uuid references public.plan_versions(id) on delete restrict,
  status text not null default 'free'
    check (status in ('free', 'trialing', 'active', 'past_due', 'grace_period', 'cancelled', 'expired', 'suspended')),
  billing_interval text check (billing_interval is null or billing_interval in ('monthly', 'annual')),
  trial_used boolean not null default false,
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz,
  grace_until timestamptz,
  cancel_at_period_end boolean not null default false,
  cancelled_at timestamptz,
  gateway text check (gateway is null or gateway = 'cashfree'),
  gateway_customer_id text,
  gateway_subscription_id text,
  last_payment_reference text,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  check ((status <> 'trialing') or (trial_used and trial_started_at is not null and trial_ends_at is not null)),
  check ((billing_interval is null) or (current_period_start is not null))
);

create table if not exists public.subscription_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete cascade,
  idempotency_key text not null check (length(btrim(idempotency_key)) between 1 and 128),
  event_type text not null check (length(btrim(event_type)) between 1 and 64),
  actor_id text,
  source text not null check (source in ('owner', 'cashfree', 'system', 'platform')),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, idempotency_key)
);

create table if not exists public.tenant_entitlement_overrides (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete cascade,
  override_key text not null check (length(btrim(override_key)) between 1 and 80),
  override_value jsonb not null,
  reason text not null check (length(btrim(reason)) between 3 and 300),
  effective_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz,
  actor_id text not null,
  created_at timestamptz not null default statement_timestamp(),
  check (expires_at is null or expires_at > effective_at)
);

create index if not exists tenant_entitlement_overrides_active_idx
  on public.tenant_entitlement_overrides (tenant_id, override_key, effective_at, expires_at);

create table if not exists public.usage_meters (
  tenant_id uuid not null references public.agencies(id) on delete cascade,
  meter_key text not null check (length(btrim(meter_key)) between 1 and 80),
  period_start timestamptz not null,
  period_end timestamptz not null,
  used_amount bigint not null default 0 check (used_amount >= 0),
  limit_snapshot bigint,
  updated_at timestamptz not null default statement_timestamp(),
  primary key (tenant_id, meter_key, period_start),
  check (period_end > period_start),
  check (limit_snapshot is null or limit_snapshot >= 0)
);

create table if not exists public.billing_orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete cascade,
  idempotency_key text not null check (length(btrim(idempotency_key)) between 1 and 128),
  order_id text not null unique check (order_id ~ '^rc_[a-f0-9]{32}$'),
  plan_version_id uuid not null references public.plan_versions(id) on delete restrict,
  billing_interval text not null check (billing_interval in ('monthly', 'annual')),
  subtotal_paise bigint not null check (subtotal_paise > 0),
  tax_paise bigint not null check (tax_paise >= 0),
  total_paise bigint not null check (total_paise = subtotal_paise + tax_paise and total_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  status text not null default 'prepared' check (status in ('prepared', 'created', 'paid', 'failed', 'expired', 'refunded')),
  gateway text not null default 'cashfree' check (gateway = 'cashfree'),
  gateway_order_id text unique,
  payment_session_id text,
  payment_reference text,
  failure_reason text,
  expires_at timestamptz not null,
  created_by text not null,
  created_at timestamptz not null default statement_timestamp(),
  paid_at timestamptz,
  unique (tenant_id, idempotency_key)
);

create index if not exists billing_orders_tenant_status_idx
  on public.billing_orders (tenant_id, status, created_at desc);

create table if not exists public.billing_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider = 'cashfree'),
  event_key text not null check (length(btrim(event_key)) between 1 and 128),
  tenant_id uuid references public.agencies(id) on delete set null,
  order_id text not null,
  event_type text not null,
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  outcome text not null,
  processed_at timestamptz not null default statement_timestamp(),
  created_at timestamptz not null default statement_timestamp(),
  unique (provider, event_key)
);

create table if not exists public.ai_credit_entitlement_snapshots (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete cascade,
  plan_version_id uuid not null references public.plan_versions(id) on delete restrict,
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  included_ai_credits integer check (included_ai_credits is null or included_ai_credits between 0 and 1000000),
  prior_usage_credits integer not null default 0 check (prior_usage_credits between 0 and 1000000),
  enforcement_enabled boolean not null,
  created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, month, plan_version_id),
  unique (id, tenant_id, plan_version_id)
);

create table if not exists public.ai_processing_consents (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete cascade,
  subject_ref uuid,
  purpose text not null check (purpose = 'external_ai_processing'),
  status text not null check (status in ('granted', 'withdrawn')),
  evidence_ref text not null check (length(btrim(evidence_ref)) between 1 and 200),
  recorded_by text not null,
  consented_at timestamptz not null,
  withdrawn_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  check ((status = 'granted' and withdrawn_at is null) or (status = 'withdrawn' and withdrawn_at is not null))
);

create unique index if not exists ai_processing_consents_active_subject_uidx
  on public.ai_processing_consents (tenant_id, purpose, coalesce(subject_ref, '00000000-0000-0000-0000-000000000000'::uuid))
  where status = 'granted' and withdrawn_at is null;

create table if not exists public.ai_processing_audit_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete cascade,
  generation_id text not null,
  actor_id text not null,
  task text not null,
  provider text not null,
  purpose text not null,
  subject_refs uuid[] not null default '{}',
  consent_refs uuid[] not null default '{}',
  allowed boolean not null,
  denial_code text,
  created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, generation_id)
);

create table if not exists public.billing_audit_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete cascade,
  actor_id text,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  changed_fields text[] not null default '{}',
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default statement_timestamp()
);

-- Version/snapshot linkage is nullable for legacy reservations and mandatory for the new Worker RPC.
alter table public.ai_credit_reservations enable row level security;
alter table public.ai_credit_reservations force row level security;
alter table public.ai_credit_reservations
  add column if not exists plan_version_id uuid,
  add column if not exists entitlement_snapshot_id uuid;

do $migration$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.ai_credit_reservations'::regclass
      and conname = 'ai_credit_reservations_plan_version_fk'
  ) then
    alter table public.ai_credit_reservations
      add constraint ai_credit_reservations_plan_version_fk
      foreign key (plan_version_id) references public.plan_versions(id) on delete restrict;
  end if;
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.ai_credit_reservations'::regclass
      and conname = 'ai_credit_reservations_entitlement_snapshot_fk'
  ) then
    alter table public.ai_credit_reservations
      add constraint ai_credit_reservations_entitlement_snapshot_fk
      foreign key (entitlement_snapshot_id) references public.ai_credit_entitlement_snapshots(id) on delete restrict;
  end if;
end;
$migration$;

create or replace function public.recruitos_guard_ai_credit_reservation_update()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
begin
  if row(
    new.id, new.tenant_id, new.generation_id, new.month, new.task, new.actor_id,
    new.bucket, new.credits, new.expires_at, new.credit_expires_at, new.created_at
  ) is distinct from row(
    old.id, old.tenant_id, old.generation_id, old.month, old.task, old.actor_id,
    old.bucket, old.credits, old.expires_at, old.credit_expires_at, old.created_at
  ) then
    raise exception 'AI credit reservation identity is immutable' using errcode = '23514';
  end if;
  if old.plan_version_id is not null and new.plan_version_id is distinct from old.plan_version_id then
    raise exception 'AI credit reservation plan version is immutable' using errcode = '23514';
  end if;
  if old.entitlement_snapshot_id is not null and new.entitlement_snapshot_id is distinct from old.entitlement_snapshot_id then
    raise exception 'AI credit reservation entitlement snapshot is immutable' using errcode = '23514';
  end if;
  if old.plan_version_id is null and new.plan_version_id is not null
    and (old.status <> 'reserved' or new.status <> 'reserved' or new.entitlement_snapshot_id is null) then
    raise exception 'AI credit reservation snapshot may only be bound once while reserved' using errcode = '23514';
  end if;
  if old.entitlement_snapshot_id is null and new.entitlement_snapshot_id is not null
    and (old.status <> 'reserved' or new.status <> 'reserved' or new.plan_version_id is null) then
    raise exception 'AI credit reservation snapshot may only be bound once while reserved' using errcode = '23514';
  end if;
  if old.status = 'reserved' and new.status = 'reserved' then
    if old.plan_version_id is null and old.entitlement_snapshot_id is null
      and new.plan_version_id is not null and new.entitlement_snapshot_id is not null
      and new.ledger_entry_id is not distinct from old.ledger_entry_id
      and new.settled_at is not distinct from old.settled_at then
      return new;
    end if;
    raise exception 'AI credit reservation may only receive one immutable snapshot binding' using errcode = '23514';
  end if;
  if old.status <> 'reserved' or new.status not in ('committed', 'released', 'expired')
    or old.settled_at is not null or new.settled_at is null
    or (new.status = 'committed' and (old.ledger_entry_id is not null or new.ledger_entry_id is null))
    or (new.status in ('released', 'expired') and new.ledger_entry_id is distinct from old.ledger_entry_id) then
    raise exception 'AI credit reservation transition is invalid' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function public.recruitos_reject_billing_event_mutation()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
begin
  raise exception 'RecruitOS billing and consent audit events are append-only' using errcode = '23514';
end;
$$;

revoke all on function public.recruitos_reject_billing_event_mutation() from public, anon, authenticated, service_role;

drop trigger if exists subscription_events_append_only on public.subscription_events;
create trigger subscription_events_append_only before update or delete on public.subscription_events
for each row execute function public.recruitos_reject_billing_event_mutation();

drop trigger if exists billing_webhook_events_append_only on public.billing_webhook_events;
create trigger billing_webhook_events_append_only before update or delete on public.billing_webhook_events
for each row execute function public.recruitos_reject_billing_event_mutation();

drop trigger if exists ai_processing_audit_events_append_only on public.ai_processing_audit_events;
create trigger ai_processing_audit_events_append_only before update or delete on public.ai_processing_audit_events
for each row execute function public.recruitos_reject_billing_event_mutation();

drop trigger if exists billing_audit_events_append_only on public.billing_audit_events;
create trigger billing_audit_events_append_only before update or delete on public.billing_audit_events
for each row execute function public.recruitos_reject_billing_event_mutation();

create or replace function public.recruitos_plan_version_guard()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'RecruitOS plan versions cannot be deleted' using errcode = '23514';
  end if;
  if row(
    new.id, new.plan_id, new.version, new.effective_at, new.currency,
    new.monthly_price_paise, new.annual_price_paise, new.tax_percent,
    new.trial_days, new.included_ai_credits, new.enforcement_enabled,
    new.limits, new.features, new.created_by, new.created_at
  ) is distinct from row(
    old.id, old.plan_id, old.version, old.effective_at, old.currency,
    old.monthly_price_paise, old.annual_price_paise, old.tax_percent,
    old.trial_days, old.included_ai_credits, old.enforcement_enabled,
    old.limits, old.features, old.created_by, old.created_at
  ) then
    raise exception 'RecruitOS plan version contents are immutable' using errcode = '23514';
  end if;
  if not ((old.status = 'draft' and new.status in ('published', 'retired'))
      or (old.status = 'published' and new.status = 'retired')
      or old.status = new.status) then
    raise exception 'RecruitOS plan version transition is invalid' using errcode = '23514';
  end if;
  if new.status = 'published' and new.effective_at is null then
    raise exception 'A published plan version requires an effective date' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.recruitos_plan_version_guard() from public, anon, authenticated, service_role;
drop trigger if exists plan_versions_immutable on public.plan_versions;
create trigger plan_versions_immutable before update or delete on public.plan_versions
for each row execute function public.recruitos_plan_version_guard();

-- All new billing/AI tables are private to the Worker service role. No browser role gets direct table access.
do $migration$
declare
  v_table text;
begin
  foreach v_table in array array[
    'plans', 'plan_versions', 'subscriptions', 'subscription_events',
    'tenant_entitlement_overrides', 'usage_meters', 'billing_orders',
    'billing_webhook_events', 'ai_credit_entitlement_snapshots',
    'ai_processing_consents', 'ai_processing_audit_events', 'billing_audit_events'
  ] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('alter table public.%I force row level security', v_table);
    execute format('revoke all on table public.%I from public, anon, authenticated', v_table);
  end loop;
end;
$migration$;

grant select on public.plans, public.plan_versions to service_role;
grant insert, select, update on public.plan_versions to service_role;
grant select, insert, update on public.subscriptions to service_role;
grant select, insert on public.subscription_events to service_role;
grant select, insert, update on public.tenant_entitlement_overrides to service_role;
grant select, insert, update on public.usage_meters to service_role;
grant select, insert, update on public.billing_orders to service_role;
grant select, insert on public.billing_webhook_events to service_role;
grant select, insert on public.ai_credit_entitlement_snapshots to service_role;
grant select, insert, update on public.ai_processing_consents to service_role;
grant select, insert on public.ai_processing_audit_events to service_role;
grant select, insert on public.billing_audit_events to service_role;

create or replace function public.recruitos_subscription_reconcile_v1(p_tenant_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_subscription public.subscriptions%rowtype;
  v_event_key text;
  v_event_type text;
begin
  if p_tenant_id is null then raise exception 'Tenant is required' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('billing:' || p_tenant_id::text));
  select * into v_subscription from public.subscriptions where tenant_id = p_tenant_id for update;
  if not found then return jsonb_build_object('changed', false, 'status', 'free'); end if;

  if v_subscription.status = 'trialing' and v_subscription.trial_ends_at <= v_now then
    v_event_type := 'trial_expired';
    v_event_key := 'system:trial-expired:' || v_subscription.trial_ends_at::text;
    update public.subscriptions set status = 'expired', updated_at = v_now
      where tenant_id = p_tenant_id;
  elsif v_subscription.status = 'active' and v_subscription.cancel_at_period_end
    and v_subscription.current_period_end is not null and v_subscription.current_period_end <= v_now then
    v_event_type := 'cancelled_at_period_end';
    v_event_key := 'system:cancelled:' || v_subscription.current_period_end::text;
    update public.subscriptions set status = 'cancelled', cancel_at_period_end = false,
      cancelled_at = coalesce(cancelled_at, v_now), updated_at = v_now
      where tenant_id = p_tenant_id;
  elsif v_subscription.status = 'active' and v_subscription.current_period_end is not null
    and v_subscription.current_period_end <= v_now then
    v_event_type := 'renewal_due';
    v_event_key := 'system:renewal-due:' || v_subscription.current_period_end::text;
    update public.subscriptions set status = 'grace_period', grace_until = v_now + interval '7 days', updated_at = v_now
      where tenant_id = p_tenant_id;
  elsif v_subscription.status in ('past_due', 'grace_period') and v_subscription.grace_until is not null
    and v_subscription.grace_until <= v_now then
    v_event_type := 'grace_expired';
    v_event_key := 'system:grace-expired:' || v_subscription.grace_until::text;
    update public.subscriptions set status = 'expired', updated_at = v_now
      where tenant_id = p_tenant_id;
  end if;

  if v_event_type is not null then
    insert into public.subscription_events (tenant_id, idempotency_key, event_type, source, metadata)
    values (p_tenant_id, v_event_key, v_event_type, 'system', jsonb_build_object('reconciledAt', v_now))
    on conflict (tenant_id, idempotency_key) do nothing;
    insert into public.billing_audit_events (tenant_id, action, entity_type, entity_id, changed_fields, metadata)
    values (p_tenant_id, v_event_type, 'subscription', p_tenant_id::text,
      array['status', 'current_period_end', 'grace_until'], jsonb_build_object('source', 'system'));
  end if;

  select * into v_subscription from public.subscriptions where tenant_id = p_tenant_id;
  return jsonb_build_object('changed', v_event_type is not null, 'status', v_subscription.status);
end;
$$;

create or replace function public.recruitos_get_billing_snapshot_v1(p_tenant_id uuid, p_actor_id text)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_subscription public.subscriptions%rowtype;
  v_version public.plan_versions%rowtype;
  v_plan_code text;
  v_plan_name text;
  v_overrides jsonb := '{}'::jsonb;
begin
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) = 0 then
    raise exception 'Billing identity is invalid' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.workspace_memberships m
    where m.tenant_id = p_tenant_id and m.user_id = p_actor_id and m.status = 'active'
  ) then raise exception 'Active workspace membership is required' using errcode = '42501'; end if;

  perform public.recruitos_subscription_reconcile_v1(p_tenant_id);
  select * into v_subscription from public.subscriptions where tenant_id = p_tenant_id;
  if found and v_subscription.status in ('active', 'trialing', 'grace_period')
    and v_subscription.plan_version_id is not null then
    select pv.* into v_version
    from public.plan_versions pv
    where pv.id = v_subscription.plan_version_id and pv.status = 'published'
      and pv.effective_at <= statement_timestamp();
    select p.plan_code, p.name into v_plan_code, v_plan_name
    from public.plans p where p.id = v_version.plan_id;
  else
    select pv.* into v_version
    from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where p.plan_code = 'free' and pv.status = 'published' and pv.effective_at <= statement_timestamp()
    order by pv.version desc limit 1;
    select p.plan_code, p.name into v_plan_code, v_plan_name
    from public.plans p where p.id = v_version.plan_id;
  end if;

  select coalesce(jsonb_object_agg(o.override_key, o.override_value), '{}'::jsonb)
    into v_overrides
  from public.tenant_entitlement_overrides o
  where o.tenant_id = p_tenant_id and o.effective_at <= statement_timestamp()
    and (o.expires_at is null or o.expires_at > statement_timestamp());

  return jsonb_build_object(
    'source', 'durable',
    'available', v_version.id is not null,
    'plan', case when v_version.id is null then null else jsonb_build_object(
      'id', v_plan_code, 'name', v_plan_name, 'version', v_version.version, 'status', v_version.status
    ) end,
    'subscription', case when v_subscription.tenant_id is null then jsonb_build_object(
      'status', 'free', 'planId', 'free', 'trialUsed', false
    ) else jsonb_build_object(
      'status', v_subscription.status, 'planId', coalesce(v_plan_code, 'free'),
      'billingInterval', v_subscription.billing_interval,
      'trialUsed', v_subscription.trial_used,
      'trialEndsAt', v_subscription.trial_ends_at,
      'currentPeriodStart', v_subscription.current_period_start,
      'currentPeriodEnd', v_subscription.current_period_end,
      'graceUntil', v_subscription.grace_until,
      'cancelAtPeriodEnd', v_subscription.cancel_at_period_end,
      'cancelledAt', v_subscription.cancelled_at
    ) end,
    'planVersionId', v_version.id,
    'planVersion', case when v_version.id is null then null else v_version.version::text end,
    'entitlements', case when v_version.id is null then '{}'::jsonb else jsonb_build_object(
      'limits', v_version.limits, 'features', v_version.features,
      'includedAiCredits', v_version.included_ai_credits
    ) end,
    'overrides', v_overrides
  );
end;
$$;

create or replace function public.recruitos_get_ai_credit_entitlement_snapshot_v1(
  p_tenant_id uuid, p_actor_id text, p_month text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_subscription public.subscriptions%rowtype;
  v_version public.plan_versions%rowtype;
  v_snapshot public.ai_credit_entitlement_snapshots%rowtype;
  v_plan_code text;
  v_usage integer := 0;
begin
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) = 0
    or p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
    or p_month <> to_char(v_now at time zone 'UTC', 'YYYY-MM') then
    raise exception 'AI entitlement snapshot identity is invalid' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.workspace_memberships m
    where m.tenant_id = p_tenant_id and m.user_id = p_actor_id and m.status = 'active'
  ) then raise exception 'Active workspace membership is required' using errcode = '42501'; end if;

  perform public.recruitos_subscription_reconcile_v1(p_tenant_id);
  select * into v_subscription from public.subscriptions where tenant_id = p_tenant_id;
  if found and v_subscription.status in ('active', 'trialing', 'grace_period')
    and v_subscription.plan_version_id is not null then
    select pv.* into v_version
    from public.plan_versions pv
    where pv.id = v_subscription.plan_version_id and pv.status = 'published'
      and pv.effective_at <= v_now;
    select p.plan_code into v_plan_code from public.plans p where p.id = v_version.plan_id;
  else
    select pv.* into v_version
    from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where p.plan_code = 'free' and pv.status = 'published' and pv.effective_at <= v_now
    order by pv.version desc limit 1;
    select p.plan_code into v_plan_code from public.plans p where p.id = v_version.plan_id;
  end if;
  if v_version.id is null then
    raise exception 'No published effective plan version is available' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select coalesce(sum(abs(credits_delta)), 0)::integer into v_usage
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and month = p_month
    and entry_type = 'usage' and bucket = 'included';

  insert into public.ai_credit_entitlement_snapshots
    (tenant_id, plan_version_id, month, included_ai_credits, prior_usage_credits, enforcement_enabled)
  values
    (p_tenant_id, v_version.id, p_month, v_version.included_ai_credits, v_usage, v_version.enforcement_enabled)
  on conflict (tenant_id, month, plan_version_id) do nothing;

  select * into v_snapshot from public.ai_credit_entitlement_snapshots
  where tenant_id = p_tenant_id and month = p_month and plan_version_id = v_version.id;

  return jsonb_build_object(
    'source', 'durable',
    'snapshotId', v_snapshot.id,
    'planId', v_plan_code,
    'planVersionId', v_version.id,
    'planVersion', v_version.version::text,
    'includedCredits', v_snapshot.included_ai_credits,
    'priorUsageCredits', v_snapshot.prior_usage_credits,
    'enforcementEnabled', v_snapshot.enforcement_enabled
  );
end;
$$;

create or replace function public.recruitos_authorize_ai_processing_v1(
  p_tenant_id uuid, p_actor_id text, p_generation_id text, p_task text,
  p_provider text, p_purpose text, p_subject_refs uuid[]
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_subjects uuid[];
  v_consents uuid[];
  v_event public.ai_processing_audit_events%rowtype;
  v_allowed boolean := false;
  v_denial text := 'AI_PROCESSING_CONSENT_REQUIRED';
begin
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) = 0
    or p_generation_id is null or length(btrim(p_generation_id)) not between 1 and 128
    or p_task not in ('match', 'jd', 'cv', 'email')
    or p_provider <> 'gemini' or p_purpose <> 'external_ai_processing'
    or coalesce(cardinality(p_subject_refs), 0) > 50 then
    raise exception 'AI processing authorization arguments are invalid' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.workspace_memberships m
    where m.tenant_id = p_tenant_id and m.user_id = p_actor_id and m.status = 'active'
  ) then raise exception 'Active workspace membership is required' using errcode = '42501'; end if;

  select coalesce(array_agg(distinct x order by x), '{}'::uuid[]) into v_subjects
  from unnest(coalesce(p_subject_refs, '{}'::uuid[])) as x;

  if cardinality(v_subjects) = 0 then
    select array[id] into v_consents
    from public.ai_processing_consents
    where tenant_id = p_tenant_id and subject_ref is null
      and purpose = p_purpose and status = 'granted' and withdrawn_at is null
    order by consented_at desc limit 1;
  else
    select coalesce(array_agg(c.id order by c.subject_ref), '{}'::uuid[]) into v_consents
    from public.ai_processing_consents c
    where c.tenant_id = p_tenant_id and c.subject_ref = any(v_subjects)
      and c.purpose = p_purpose and c.status = 'granted' and c.withdrawn_at is null;
  end if;

  v_allowed := cardinality(v_consents) > 0
    and (cardinality(v_subjects) = 0 or cardinality(v_consents) = cardinality(v_subjects));
  if v_allowed then v_denial := null; end if;

  insert into public.ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, consent_refs, allowed, denial_code)
  values
    (p_tenant_id, p_generation_id, p_actor_id, p_task, p_provider, p_purpose, v_subjects, v_consents, v_allowed, v_denial)
  on conflict (tenant_id, generation_id) do nothing
  returning * into v_event;

  if v_event.id is null then
    select * into v_event from public.ai_processing_audit_events
    where tenant_id = p_tenant_id and generation_id = p_generation_id;
    if v_event.actor_id <> p_actor_id or v_event.task <> p_task or v_event.provider <> p_provider
      or v_event.purpose <> p_purpose or v_event.subject_refs is distinct from v_subjects then
      raise exception 'AI generation consent audit idempotency conflict' using errcode = '23514';
    end if;
  end if;

  return jsonb_build_object(
    'allowed', v_event.allowed,
    'auditReference', v_event.id,
    'reason', v_event.denial_code
  );
end;
$$;

create or replace function public.recruitos_ai_credit_reserve_versioned_v1(
  p_tenant_id uuid, p_month text, p_task text, p_generation_id text,
  p_included_credits integer, p_prior_usage_credits integer, p_enforcement_enabled boolean,
  p_actor_id text, p_ttl_seconds integer, p_plan_version_id uuid, p_entitlement_snapshot_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_snapshot public.ai_credit_entitlement_snapshots%rowtype;
  v_result jsonb;
  v_reservation public.ai_credit_reservations%rowtype;
begin
  if p_tenant_id is null or p_plan_version_id is null or p_entitlement_snapshot_id is null
    or p_actor_id is null or length(btrim(p_actor_id)) = 0 then
    raise exception 'Versioned AI reservation requires a plan snapshot and actor' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspace_memberships m
    where m.tenant_id = p_tenant_id and m.user_id = p_actor_id and m.status = 'active') then
    raise exception 'Active workspace membership is required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_snapshot from public.ai_credit_entitlement_snapshots
  where id = p_entitlement_snapshot_id and tenant_id = p_tenant_id and plan_version_id = p_plan_version_id
    and month = p_month for share;
  if not found or v_snapshot.included_ai_credits is distinct from p_included_credits
    or v_snapshot.prior_usage_credits <> p_prior_usage_credits
    or v_snapshot.enforcement_enabled <> p_enforcement_enabled then
    raise exception 'AI reservation does not match its durable entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id, v_snapshot.included_ai_credits,
    v_snapshot.prior_usage_credits, v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );

  if coalesce((v_result->>'allowed')::boolean, false) then
    update public.ai_credit_reservations
      set plan_version_id = p_plan_version_id, entitlement_snapshot_id = p_entitlement_snapshot_id
    where tenant_id = p_tenant_id and generation_id = p_generation_id and status = 'reserved'
      and plan_version_id is null and entitlement_snapshot_id is null;
    select * into v_reservation from public.ai_credit_reservations
    where tenant_id = p_tenant_id and generation_id = p_generation_id;
    if v_reservation.plan_version_id is distinct from p_plan_version_id
      or v_reservation.entitlement_snapshot_id is distinct from p_entitlement_snapshot_id then
      raise exception 'AI reservation snapshot binding conflict' using errcode = '23514';
    end if;
    v_result := v_result || jsonb_build_object('planVersionId', v_reservation.plan_version_id,
      'entitlementSnapshotId', v_reservation.entitlement_snapshot_id);
  elsif coalesce((v_result->>'duplicate')::boolean, false) then
    select * into v_reservation from public.ai_credit_reservations
    where tenant_id = p_tenant_id and generation_id = p_generation_id;
    if found and (v_reservation.plan_version_id is distinct from p_plan_version_id
      or v_reservation.entitlement_snapshot_id is distinct from p_entitlement_snapshot_id) then
      return jsonb_build_object('allowed', false, 'duplicate', true, 'status', v_reservation.status,
        'reason', 'Generation key is bound to a different plan version or entitlement snapshot');
    end if;
  end if;
  return v_result;
end;
$$;

create or replace function public.recruitos_subscription_start_trial_v1(
  p_tenant_id uuid, p_actor_id text, p_plan_version_id uuid, p_idempotency_key text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_version public.plan_versions%rowtype;
  v_plan_code text;
  v_subscription public.subscriptions%rowtype;
  v_existing public.subscription_events%rowtype;
  v_days integer;
begin
  if p_tenant_id is null or p_plan_version_id is null or p_actor_id is null
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 128 then
    raise exception 'Trial request is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = p_tenant_id
    and m.user_id = p_actor_id and m.status = 'active' and m.role_key in ('owner', 'agency_owner', 'agency-owner')) then
    raise exception 'Workspace owner permission is required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('billing:' || p_tenant_id::text));
  select * into v_existing from public.subscription_events
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.event_type <> 'trial_started' or v_existing.actor_id is distinct from p_actor_id
      or v_existing.metadata->>'planVersionId' is distinct from p_plan_version_id::text then
      raise exception 'Trial idempotency conflict' using errcode = '23514';
    end if;
    select * into v_subscription from public.subscriptions where tenant_id = p_tenant_id;
    return jsonb_build_object('created', false, 'duplicate', true, 'subscription', to_jsonb(v_subscription));
  end if;

  select pv.* into v_version from public.plan_versions pv
  where pv.id = p_plan_version_id and pv.status = 'published' and pv.effective_at <= v_now;
  select p.plan_code into v_plan_code from public.plans p where p.id = v_version.plan_id;
  if v_version.id is null or v_plan_code in ('free', 'enterprise') or v_version.trial_days < 1 then
    raise exception 'Selected plan version is not eligible for a trial' using errcode = '22023';
  end if;

  insert into public.subscriptions (tenant_id, status, trial_used)
  values (p_tenant_id, 'free', false)
  on conflict (tenant_id) do nothing;
  select * into v_subscription from public.subscriptions where tenant_id = p_tenant_id for update;
  if v_subscription.trial_used or v_subscription.status not in ('free', 'expired', 'cancelled')
    or exists (select 1 from public.subscription_events e
      where e.tenant_id = p_tenant_id and e.event_type = 'payment_succeeded') then
    return jsonb_build_object('created', false, 'duplicate', false, 'reason', 'TRIAL_NOT_AVAILABLE');
  end if;

  v_days := least(30, greatest(1, v_version.trial_days));
  update public.subscriptions set
    plan_version_id = p_plan_version_id, status = 'trialing', trial_used = true,
    trial_started_at = v_now, trial_ends_at = v_now + make_interval(days => v_days),
    billing_interval = null, current_period_start = v_now, current_period_end = v_now + make_interval(days => v_days),
    grace_until = null, cancel_at_period_end = false, cancelled_at = null, updated_at = v_now
  where tenant_id = p_tenant_id returning * into v_subscription;

  insert into public.subscription_events (tenant_id, idempotency_key, event_type, actor_id, source, metadata)
  values (p_tenant_id, p_idempotency_key, 'trial_started', p_actor_id, 'owner',
    jsonb_build_object('planVersionId', p_plan_version_id, 'trialEndsAt', v_subscription.trial_ends_at));
  insert into public.billing_audit_events (tenant_id, actor_id, action, entity_type, entity_id, changed_fields, metadata)
  values (p_tenant_id, p_actor_id, 'trial_started', 'subscription', p_tenant_id::text,
    array['status', 'plan_version_id', 'trial_started_at', 'trial_ends_at'], jsonb_build_object('planVersionId', p_plan_version_id));
  return jsonb_build_object('created', true, 'duplicate', false, 'subscription', to_jsonb(v_subscription));
end;
$$;

create or replace function public.recruitos_subscription_cancel_v1(
  p_tenant_id uuid, p_actor_id text, p_at_period_end boolean, p_idempotency_key text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_subscription public.subscriptions%rowtype;
  v_existing public.subscription_events%rowtype;
begin
  if p_tenant_id is null or p_actor_id is null or p_at_period_end is null
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 128 then
    raise exception 'Subscription cancellation is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = p_tenant_id
    and m.user_id = p_actor_id and m.status = 'active' and m.role_key in ('owner', 'agency_owner', 'agency-owner')) then
    raise exception 'Workspace owner permission is required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('billing:' || p_tenant_id::text));
  select * into v_existing from public.subscription_events where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.event_type <> 'subscription_cancelled' or v_existing.actor_id is distinct from p_actor_id
      or coalesce((v_existing.metadata->>'atPeriodEnd')::boolean, false) is distinct from p_at_period_end then
      raise exception 'Cancellation idempotency conflict' using errcode = '23514';
    end if;
    select * into v_subscription from public.subscriptions where tenant_id = p_tenant_id;
    return jsonb_build_object('duplicate', true, 'subscription', to_jsonb(v_subscription));
  end if;
  select * into v_subscription from public.subscriptions where tenant_id = p_tenant_id for update;
  if not found then raise exception 'Subscription does not exist' using errcode = 'P0002'; end if;

  if v_subscription.status = 'trialing' or v_subscription.status in ('free', 'expired', 'cancelled') then
    update public.subscriptions set status = case when status = 'trialing' then 'cancelled' else status end,
      cancelled_at = case when status = 'trialing' then v_now else cancelled_at end,
      cancel_at_period_end = false, updated_at = v_now
    where tenant_id = p_tenant_id returning * into v_subscription;
  elsif v_subscription.status in ('past_due', 'grace_period') and v_subscription.grace_until > v_now then
    update public.subscriptions set cancel_at_period_end = true, updated_at = v_now
      where tenant_id = p_tenant_id returning * into v_subscription;
  elsif p_at_period_end and v_subscription.current_period_end > v_now then
    update public.subscriptions set cancel_at_period_end = true, updated_at = v_now
      where tenant_id = p_tenant_id returning * into v_subscription;
  else
    update public.subscriptions set status = 'cancelled', cancelled_at = v_now,
      cancel_at_period_end = false, updated_at = v_now
      where tenant_id = p_tenant_id returning * into v_subscription;
  end if;

  insert into public.subscription_events (tenant_id, idempotency_key, event_type, actor_id, source, metadata)
  values (p_tenant_id, p_idempotency_key, 'subscription_cancelled', p_actor_id, 'owner',
    jsonb_build_object('atPeriodEnd', p_at_period_end, 'effectiveAt', case when v_subscription.cancel_at_period_end then v_subscription.current_period_end else v_now end));
  insert into public.billing_audit_events (tenant_id, actor_id, action, entity_type, entity_id, changed_fields)
  values (p_tenant_id, p_actor_id, 'subscription_cancelled', 'subscription', p_tenant_id::text,
    array['status', 'cancel_at_period_end', 'cancelled_at']);
  return jsonb_build_object('duplicate', false, 'subscription', to_jsonb(v_subscription));
end;
$$;

create or replace function public.recruitos_subscription_switch_free_v1(
  p_tenant_id uuid, p_actor_id text, p_idempotency_key text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_subscription public.subscriptions%rowtype;
  v_existing public.subscription_events%rowtype;
begin
  if p_tenant_id is null or p_actor_id is null or p_idempotency_key is null
    or length(btrim(p_idempotency_key)) not between 1 and 128 then
    raise exception 'Free downgrade request is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = p_tenant_id
    and m.user_id = p_actor_id and m.status = 'active' and m.role_key in ('owner', 'agency_owner', 'agency-owner')) then
    raise exception 'Workspace owner permission is required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('billing:' || p_tenant_id::text));
  select * into v_existing from public.subscription_events where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.event_type <> 'downgrade_to_free_requested' or v_existing.actor_id is distinct from p_actor_id then
      raise exception 'Downgrade idempotency conflict' using errcode = '23514';
    end if;
    select * into v_subscription from public.subscriptions where tenant_id = p_tenant_id;
    return jsonb_build_object('duplicate', true, 'subscription', to_jsonb(v_subscription));
  end if;
  select * into v_subscription from public.subscriptions where tenant_id = p_tenant_id for update;
  if not found then
    insert into public.subscriptions (tenant_id, status) values (p_tenant_id, 'free') returning * into v_subscription;
  elsif v_subscription.status = 'active'
    and v_subscription.current_period_end is not null and v_subscription.current_period_end > v_now then
    update public.subscriptions set cancel_at_period_end = true, updated_at = v_now
      where tenant_id = p_tenant_id returning * into v_subscription;
  elsif v_subscription.status in ('past_due', 'grace_period')
    and v_subscription.grace_until is not null and v_subscription.grace_until > v_now then
    update public.subscriptions set cancel_at_period_end = true, updated_at = v_now
      where tenant_id = p_tenant_id returning * into v_subscription;
  else
    update public.subscriptions set status = 'free', plan_version_id = null, billing_interval = null,
      current_period_start = v_now, current_period_end = null, grace_until = null,
      cancel_at_period_end = false, cancelled_at = case when status = 'trialing' then v_now else cancelled_at end,
      updated_at = v_now
      where tenant_id = p_tenant_id returning * into v_subscription;
  end if;

  insert into public.subscription_events (tenant_id, idempotency_key, event_type, actor_id, source, metadata)
  values (p_tenant_id, p_idempotency_key, 'downgrade_to_free_requested', p_actor_id, 'owner',
    jsonb_build_object('effectiveAt', case when v_subscription.cancel_at_period_end then v_subscription.current_period_end else v_now end));
  insert into public.billing_audit_events (tenant_id, actor_id, action, entity_type, entity_id, changed_fields)
  values (p_tenant_id, p_actor_id, 'downgrade_to_free_requested', 'subscription', p_tenant_id::text,
    array['status', 'plan_version_id', 'cancel_at_period_end', 'current_period_end']);
  return jsonb_build_object('duplicate', false, 'subscription', to_jsonb(v_subscription));
end;
$$;

create or replace function public.recruitos_billing_prepare_cashfree_order_v1(
  p_tenant_id uuid, p_actor_id text, p_plan_version_id uuid,
  p_billing_interval text, p_idempotency_key text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_version public.plan_versions%rowtype;
  v_plan_code text;
  v_subscription public.subscriptions%rowtype;
  v_existing public.billing_orders%rowtype;
  v_subtotal bigint;
  v_tax bigint;
  v_total bigint;
  v_order_id text;
  v_order public.billing_orders%rowtype;
begin
  if p_tenant_id is null or p_actor_id is null or p_plan_version_id is null
    or p_billing_interval not in ('monthly', 'annual')
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 128 then
    raise exception 'Cashfree order request is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = p_tenant_id
    and m.user_id = p_actor_id and m.status = 'active' and m.role_key in ('owner', 'agency_owner', 'agency-owner')) then
    raise exception 'Workspace owner permission is required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('billing:' || p_tenant_id::text));
  select * into v_existing from public.billing_orders where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.plan_version_id <> p_plan_version_id or v_existing.billing_interval <> p_billing_interval
      or v_existing.created_by is distinct from p_actor_id then
      raise exception 'Cashfree order idempotency conflict' using errcode = '23514';
    end if;
    if v_existing.status in ('prepared', 'created') and v_existing.expires_at <= v_now then
      update public.billing_orders set status = 'expired'
        where id = v_existing.id returning * into v_existing;
    end if;
    return jsonb_build_object('duplicate', true, 'orderId', v_existing.order_id,
      'totalPaise', v_existing.total_paise, 'amountInr', v_existing.total_paise::numeric / 100,
      'status', v_existing.status, 'paymentSessionId', v_existing.payment_session_id);
  end if;

  select pv.* into v_version from public.plan_versions pv
  where pv.id = p_plan_version_id and pv.status = 'published' and pv.effective_at <= v_now;
  select p.plan_code into v_plan_code from public.plans p where p.id = v_version.plan_id;
  if v_version.id is null or v_plan_code in ('free', 'enterprise') then
    raise exception 'Selected plan version is not purchasable' using errcode = '22023';
  end if;
  select * into v_subscription from public.subscriptions where tenant_id = p_tenant_id for update;
  if found and v_subscription.status in ('active', 'trialing', 'past_due', 'grace_period')
    and coalesce(v_subscription.current_period_end, v_now + interval '1 second') > v_now then
    raise exception 'An active subscription already has paid-through access' using errcode = '23514';
  end if;

  v_subtotal := case when p_billing_interval = 'annual' then v_version.annual_price_paise else v_version.monthly_price_paise end;
  if v_subtotal is null or v_subtotal <= 0 then raise exception 'Published plan version has no approved price' using errcode = '22023'; end if;
  v_tax := round(v_subtotal * v_version.tax_percent / 100.0)::bigint;
  v_total := v_subtotal + v_tax;
  v_order_id := 'rc_' || replace(gen_random_uuid()::text, '-', '');

  insert into public.billing_orders
    (tenant_id, idempotency_key, order_id, plan_version_id, billing_interval,
     subtotal_paise, tax_paise, total_paise, status, expires_at, created_by)
  values
    (p_tenant_id, p_idempotency_key, v_order_id, p_plan_version_id, p_billing_interval,
     v_subtotal, v_tax, v_total, 'prepared', v_now + interval '30 minutes', p_actor_id)
  returning * into v_order;

  insert into public.billing_audit_events (tenant_id, actor_id, action, entity_type, entity_id, changed_fields, metadata)
  values (p_tenant_id, p_actor_id, 'cashfree_order_prepared', 'billing_order', v_order.order_id,
    array['status', 'plan_version_id', 'billing_interval', 'total_paise'],
    jsonb_build_object('totalPaise', v_total, 'currency', 'INR'));
  return jsonb_build_object('duplicate', false, 'orderId', v_order.order_id,
    'totalPaise', v_order.total_paise, 'amountInr', v_order.total_paise::numeric / 100,
    'status', v_order.status);
end;
$$;

create or replace function public.recruitos_billing_attach_cashfree_order_v1(
  p_tenant_id uuid, p_order_id text, p_gateway_order_id text, p_payment_session_id text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_order public.billing_orders%rowtype;
begin
  if p_tenant_id is null or p_order_id is null or p_gateway_order_id is null
    or p_gateway_order_id <> p_order_id
    or p_payment_session_id is null or length(p_payment_session_id) > 2048 then
    raise exception 'Cashfree order attachment is invalid' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('billing:' || p_tenant_id::text));
  select * into v_order from public.billing_orders
    where tenant_id = p_tenant_id and order_id = p_order_id for update;
  if not found then raise exception 'Prepared billing order was not found' using errcode = 'P0002'; end if;
  if v_order.gateway_order_id is not null then
    if v_order.gateway_order_id <> p_gateway_order_id or v_order.payment_session_id <> p_payment_session_id then
      raise exception 'Cashfree order attachment conflicts with the existing provider order' using errcode = '23514';
    end if;
    return jsonb_build_object('attached', false, 'duplicate', true, 'status', v_order.status);
  end if;
  if v_order.status <> 'prepared' or v_order.expires_at <= statement_timestamp() then
    raise exception 'Billing order is not attachable' using errcode = '23514';
  end if;
  update public.billing_orders set status = 'created', gateway_order_id = p_gateway_order_id,
    payment_session_id = p_payment_session_id
    where id = v_order.id returning * into v_order;
  return jsonb_build_object('attached', true, 'duplicate', false, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_billing_fail_cashfree_order_v1(
  p_tenant_id uuid, p_order_id text, p_reason text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_order public.billing_orders%rowtype;
begin
  if p_tenant_id is null or p_order_id is null or p_reason is null or length(btrim(p_reason)) not between 1 and 200 then
    raise exception 'Cashfree order failure is invalid' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('billing:' || p_tenant_id::text));
  update public.billing_orders set status = 'failed', failure_reason = btrim(p_reason)
  where tenant_id = p_tenant_id and order_id = p_order_id and status = 'prepared'
  returning * into v_order;
  if v_order.id is null then
    select * into v_order from public.billing_orders where tenant_id = p_tenant_id and order_id = p_order_id;
  end if;
  if v_order.id is null then raise exception 'Billing order was not found' using errcode = 'P0002'; end if;
  return jsonb_build_object('failed', v_order.status = 'failed', 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_webhook_apply_v1(
  p_event_key text, p_event_type text, p_order_id text, p_payment_status text,
  p_payment_reference text, p_amount_paise bigint, p_currency text,
  p_payload_sha256 text, p_signature_verified boolean
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_tenant uuid;
  v_now timestamptz := statement_timestamp();
  v_order public.billing_orders%rowtype;
  v_version public.plan_versions%rowtype;
  v_subscription public.subscriptions%rowtype;
  v_event public.billing_webhook_events%rowtype;
  v_end timestamptz;
begin
  if p_event_key is null or length(btrim(p_event_key)) not between 1 and 128
    or p_event_type not in ('PAYMENT_SUCCESS', 'PAYMENT_FAILED')
    or p_order_id is null or length(btrim(p_order_id)) not between 3 and 45
    or p_payment_status not in ('SUCCESS', 'FAILED', 'REFUNDED')
    or p_amount_paise is null or p_amount_paise <= 0 or p_currency <> 'INR'
    or p_payload_sha256 !~ '^[0-9a-f]{64}$' or p_signature_verified is distinct from true then
    raise exception 'Cashfree webhook event is invalid or unverified' using errcode = '22023';
  end if;

  select tenant_id into v_tenant from public.billing_orders
    where order_id = p_order_id;
  if v_tenant is null then raise exception 'Cashfree order reference was not found' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtext('billing:' || v_tenant::text));
  select * into v_order from public.billing_orders
    where tenant_id = v_tenant and order_id = p_order_id
    for update;
  if not found then raise exception 'Cashfree order reference was not found' using errcode = 'P0002'; end if;
  if v_order.total_paise <> p_amount_paise or v_order.currency <> p_currency then
    raise exception 'Cashfree amount or currency does not match the durable order' using errcode = '23514';
  end if;

  insert into public.billing_webhook_events
    (provider, event_key, tenant_id, order_id, event_type, payload_sha256, outcome)
  values ('cashfree', p_event_key, v_tenant, v_order.order_id, p_event_type, p_payload_sha256, p_event_type)
  on conflict (provider, event_key) do nothing
  returning * into v_event;
  if v_event.id is null then
    select * into v_event from public.billing_webhook_events where provider = 'cashfree' and event_key = p_event_key;
    if v_event.payload_sha256 <> p_payload_sha256 or v_event.order_id <> v_order.order_id then
      raise exception 'Cashfree webhook idempotency key conflicts with another payload' using errcode = '23514';
    end if;
    return jsonb_build_object('applied', false, 'duplicate', true, 'outcome', v_event.outcome);
  end if;

  if p_event_type = 'PAYMENT_SUCCESS' then
    if p_payment_status <> 'SUCCESS' or p_payment_reference is null or length(btrim(p_payment_reference)) = 0 then
      raise exception 'Successful Cashfree event requires a verified payment reference' using errcode = '22023';
    end if;
    if v_order.status = 'paid' then
      return jsonb_build_object('applied', false, 'duplicate', true, 'outcome', 'already_paid');
    end if;
    if v_order.status <> 'created' or v_order.expires_at <= v_now then
      raise exception 'Cashfree order is not payable or has expired' using errcode = '23514';
    end if;
    select * into v_version from public.plan_versions where id = v_order.plan_version_id and status = 'published';
    if not found then raise exception 'Paid plan version is no longer published' using errcode = '23514'; end if;
    v_end := case when v_order.billing_interval = 'annual' then v_now + interval '1 year' else v_now + interval '1 month' end;

    update public.billing_orders set status = 'paid', payment_reference = p_payment_reference, paid_at = v_now
      where id = v_order.id;
    insert into public.subscriptions
      (tenant_id, plan_version_id, status, billing_interval, current_period_start, current_period_end,
       grace_until, cancel_at_period_end, gateway, last_payment_reference, updated_at)
    values
      (v_tenant, v_order.plan_version_id, 'active', v_order.billing_interval, v_now, v_end,
       null, false, 'cashfree', p_payment_reference, v_now)
    on conflict (tenant_id) do update set
      plan_version_id = excluded.plan_version_id, status = 'active', billing_interval = excluded.billing_interval,
      current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end,
      grace_until = null, cancel_at_period_end = false, cancelled_at = null,
      gateway = 'cashfree', last_payment_reference = excluded.last_payment_reference, updated_at = v_now;

    insert into public.subscription_events (tenant_id, idempotency_key, event_type, source, metadata)
    values (v_tenant, 'cashfree:' || p_event_key, 'payment_succeeded', 'cashfree',
      jsonb_build_object('orderId', v_order.order_id, 'paymentReference', p_payment_reference, 'planVersionId', v_order.plan_version_id));
    insert into public.billing_audit_events (tenant_id, action, entity_type, entity_id, changed_fields, metadata)
    values (v_tenant, 'payment_succeeded', 'subscription', v_tenant::text,
      array['status', 'plan_version_id', 'current_period_end'],
      jsonb_build_object('orderId', v_order.order_id, 'paymentReference', p_payment_reference));
    return jsonb_build_object('applied', true, 'duplicate', false, 'outcome', 'payment_succeeded');
  elsif p_event_type = 'PAYMENT_FAILED' then
    if p_payment_status <> 'FAILED' then raise exception 'Failed event status is invalid' using errcode = '22023'; end if;
    if v_order.status in ('paid', 'refunded', 'failed', 'expired') then
      return jsonb_build_object('applied', false, 'duplicate', true, 'outcome', 'order_already_settled');
    end if;
    update public.billing_orders set status = 'failed', failure_reason = 'Cashfree reported payment failure'
      where id = v_order.id and status in ('created', 'prepared');
    update public.subscriptions set status = case when status = 'active' then 'grace_period' else status end,
      grace_until = case when status = 'active' then v_now + interval '7 days' else grace_until end,
      updated_at = v_now
      where tenant_id = v_tenant;
    insert into public.subscription_events (tenant_id, idempotency_key, event_type, source, metadata)
    values (v_tenant, 'cashfree:' || p_event_key, 'payment_failed', 'cashfree',
      jsonb_build_object('orderId', v_order.order_id, 'paymentReference', p_payment_reference));
    return jsonb_build_object('applied', true, 'duplicate', false, 'outcome', 'payment_failed');
  end if;
end;
$$;

create or replace function public.recruitos_ai_credit_refund_v1(
  p_tenant_id uuid, p_actor_id text, p_generation_id text, p_credits integer,
  p_reason text, p_idempotency_key text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_original public.ai_credit_ledger%rowtype;
  v_existing public.ai_credit_ledger%rowtype;
  v_refunded integer := 0;
  v_entry public.ai_credit_ledger%rowtype;
begin
  if p_tenant_id is null or p_actor_id is null or p_generation_id is null
    or p_credits is null or p_credits < 1 or p_credits > 1000000
    or p_reason is null or length(btrim(p_reason)) not between 3 and 300
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 128 then
    raise exception 'AI credit refund request is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = p_tenant_id
    and m.user_id = p_actor_id and m.status = 'active' and m.role_key in ('owner', 'agency_owner', 'agency-owner')) then
    raise exception 'Workspace owner permission is required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_existing from public.ai_credit_ledger where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.entry_type <> 'refund' or v_existing.reference_id is distinct from p_generation_id
      or v_existing.credits_delta <> p_credits or v_existing.reason is distinct from btrim(p_reason)
      or v_existing.actor_id is distinct from p_actor_id then
      raise exception 'AI credit refund idempotency conflict' using errcode = '23514';
    end if;
    return jsonb_build_object('duplicate', true, 'entry', to_jsonb(v_existing));
  end if;

  select * into v_original from public.ai_credit_ledger
    where tenant_id = p_tenant_id and entry_type = 'usage'
      and reference_id = p_generation_id and credits_delta < 0
    order by created_at desc limit 1;
  if not found then raise exception 'Committed AI generation usage was not found' using errcode = 'P0002'; end if;

  select coalesce(sum(credits_delta), 0)::integer into v_refunded
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and entry_type = 'refund'
    and reference_id = p_generation_id and credits_delta > 0;
  if v_refunded + p_credits > abs(v_original.credits_delta) then
    raise exception 'AI credit refund exceeds the original charge' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key,
     reference_id, reason, actor_id, expires_at)
  values
    (p_tenant_id, 'refund', v_original.bucket, p_credits, v_original.month,
     p_idempotency_key, p_generation_id, btrim(p_reason), p_actor_id, v_original.expires_at)
  returning * into v_entry;

  insert into public.billing_audit_events (tenant_id, actor_id, action, entity_type, entity_id, changed_fields, metadata)
  values (p_tenant_id, p_actor_id, 'ai_credit_refunded', 'ai_generation', p_generation_id,
    array['credits_delta'], jsonb_build_object('credits', p_credits, 'bucket', v_original.bucket));
  return jsonb_build_object('duplicate', false, 'entry', to_jsonb(v_entry));
end;
$$;

create or replace function public.recruitos_ai_credit_adjust_v1(
  p_tenant_id uuid, p_actor_id text, p_credits_delta integer,
  p_reason text, p_idempotency_key text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_entry public.ai_credit_ledger%rowtype;
  v_existing public.ai_credit_ledger%rowtype;
begin
  if p_tenant_id is null or p_actor_id is null or p_credits_delta is null
    or p_credits_delta = 0 or abs(p_credits_delta) > 1000000
    or p_reason is null or length(btrim(p_reason)) not between 3 and 300
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 128 then
    raise exception 'AI credit adjustment request is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = p_tenant_id
    and m.user_id = p_actor_id and m.status = 'active' and m.role_key in ('owner', 'agency_owner', 'agency-owner')) then
    raise exception 'Workspace owner permission is required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_existing from public.ai_credit_ledger where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.entry_type <> 'admin_adjustment' or v_existing.bucket <> 'admin'
      or v_existing.credits_delta <> p_credits_delta or v_existing.reason is distinct from btrim(p_reason)
      or v_existing.actor_id is distinct from p_actor_id then
      raise exception 'AI credit adjustment idempotency conflict' using errcode = '23514';
    end if;
    return jsonb_build_object('duplicate', true, 'entry', to_jsonb(v_existing));
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, reason, actor_id)
  values
    (p_tenant_id, 'admin_adjustment', 'admin', p_credits_delta,
     to_char(statement_timestamp() at time zone 'UTC', 'YYYY-MM'),
     p_idempotency_key, btrim(p_reason), p_actor_id)
  returning * into v_entry;

  insert into public.billing_audit_events (tenant_id, actor_id, action, entity_type, entity_id, changed_fields, metadata)
  values (p_tenant_id, p_actor_id, 'ai_credit_adjusted', 'ai_credit_ledger', v_entry.id::text,
    array['credits_delta', 'bucket'], jsonb_build_object('creditsDelta', p_credits_delta));
  return jsonb_build_object('duplicate', false, 'entry', to_jsonb(v_entry));
end;
$$;

-- Restrict every RPC to the Worker service role. SECURITY INVOKER and fixed search paths are intentional.
revoke all on function public.recruitos_subscription_reconcile_v1(uuid) from public, anon, authenticated;
revoke all on function public.recruitos_get_billing_snapshot_v1(uuid, text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_credit_entitlement_snapshot_v1(uuid, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_ai_processing_v1(uuid, text, text, text, text, text, uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned_v1(uuid, text, text, text, integer, integer, boolean, text, integer, uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_start_trial_v1(uuid, text, uuid, text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_cancel_v1(uuid, text, boolean, text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_switch_free_v1(uuid, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_billing_prepare_cashfree_order_v1(uuid, text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_billing_attach_cashfree_order_v1(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_billing_fail_cashfree_order_v1(uuid, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_webhook_apply_v1(text, text, text, text, text, bigint, text, text, boolean) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_v1(uuid, text, text, integer, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_adjust_v1(uuid, text, integer, text, text) from public, anon, authenticated;

grant execute on function public.recruitos_subscription_reconcile_v1(uuid) to service_role;
grant execute on function public.recruitos_get_billing_snapshot_v1(uuid, text) to service_role;
grant execute on function public.recruitos_get_ai_credit_entitlement_snapshot_v1(uuid, text, text) to service_role;
grant execute on function public.recruitos_authorize_ai_processing_v1(uuid, text, text, text, text, text, uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned_v1(uuid, text, text, text, integer, integer, boolean, text, integer, uuid, uuid) to service_role;
grant execute on function public.recruitos_subscription_start_trial_v1(uuid, text, uuid, text) to service_role;
grant execute on function public.recruitos_subscription_cancel_v1(uuid, text, boolean, text) to service_role;
grant execute on function public.recruitos_subscription_switch_free_v1(uuid, text, text) to service_role;
grant execute on function public.recruitos_billing_prepare_cashfree_order_v1(uuid, text, uuid, text, text) to service_role;
grant execute on function public.recruitos_billing_attach_cashfree_order_v1(uuid, text, text, text) to service_role;
grant execute on function public.recruitos_billing_fail_cashfree_order_v1(uuid, text, text) to service_role;
grant execute on function public.recruitos_cashfree_webhook_apply_v1(text, text, text, text, text, bigint, text, text, boolean) to service_role;
grant execute on function public.recruitos_ai_credit_refund_v1(uuid, text, text, integer, text, text) to service_role;
grant execute on function public.recruitos_ai_credit_adjust_v1(uuid, text, integer, text, text) to service_role;

comment on table public.plan_versions is
  'Immutable versioned commercial and feature-entitlement snapshot. No draft plan version grants access or authorizes checkout.';
comment on table public.ai_credit_entitlement_snapshots is
  'Immutable monthly plan-version snapshot bound to each durable Worker AI generation reservation.';
comment on table public.billing_webhook_events is
  'Append-only Cashfree sandbox webhook idempotency and payload digest ledger; raw webhook bodies are never stored.';
comment on table public.ai_processing_audit_events is
  'Metadata-only external AI consent audit. Prompt, resume text and generated content are never stored.';
