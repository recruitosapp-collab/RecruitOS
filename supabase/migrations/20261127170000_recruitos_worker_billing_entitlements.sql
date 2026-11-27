-- RecruitOS Worker-native, plan-versioned billing/AI entitlement foundation.
-- Draft migration: apply only to a disposable non-production database after the
-- reservation migration chain has been reviewed. No plan prices or plans are seeded:
-- PRD pricing/credit assumptions remain provisional until commercial approval.

do $guard$
begin
  if pg_catalog.to_regclass('public.agencies') is null
    or pg_catalog.to_regclass('public.ai_credit_ledger') is null
    or pg_catalog.to_regclass('public.ai_credit_reservations') is null then
    raise exception 'RecruitOS agency and durable AI-credit reservation foundations must exist first';
  end if;
end;
$guard$;

create table if not exists public.recruitos_plan_versions (
  plan_code text not null check (plan_code ~ '^[a-z][a-z0-9_-]{1,31}$'),
  version integer not null check (version > 0),
  status text not null default 'draft' check (status in ('draft', 'active', 'retired')),
  currency text not null default 'INR' check (currency = 'INR'),
  monthly_price_paise bigint check (monthly_price_paise is null or monthly_price_paise >= 0),
  annual_price_paise bigint check (annual_price_paise is null or annual_price_paise >= 0),
  tax_rate_bps integer not null default 1800 check (tax_rate_bps between 0 and 10000),
  trial_days integer not null default 0 check (trial_days between 0 and 30),
  included_ai_credits integer check (included_ai_credits is null or included_ai_credits between 0 and 1000000),
  limits jsonb not null default '{}'::jsonb check (jsonb_typeof(limits) = 'object'),
  features jsonb not null default '{}'::jsonb check (jsonb_typeof(features) = 'object'),
  checkout_enabled boolean not null default false,
  enforcement_enabled boolean not null default false,
  created_at timestamptz not null default statement_timestamp(),
  created_by text,
  primary key (plan_code, version)
);

create table if not exists public.recruitos_tenant_subscriptions (
  tenant_id uuid primary key references public.agencies(id) on delete restrict,
  plan_code text not null,
  plan_version integer not null,
  status text not null check (status in ('trialing', 'active', 'past_due', 'grace_period', 'cancelled', 'expired', 'suspended')),
  billing_interval text not null check (billing_interval in ('free', 'monthly', 'annual')),
  trial_used boolean not null default false,
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  cancelled_at timestamptz,
  grace_until timestamptz,
  gateway_customer_id text,
  gateway_subscription_id text,
  latest_order_id text,
  version bigint not null default 1 check (version > 0),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  foreign key (plan_code, plan_version)
    references public.recruitos_plan_versions(plan_code, version) on delete restrict,
  check ((status = 'trialing' and trial_started_at is not null and trial_ends_at is not null)
      or status <> 'trialing'),
  check (grace_until is null or status in ('past_due', 'grace_period'))
);

create table if not exists public.recruitos_entitlement_snapshots (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  plan_code text not null,
  plan_version integer not null,
  subscription_version bigint not null,
  source text not null check (source in ('trial', 'free', 'paid', 'renewal', 'grace', 'system')),
  included_ai_credits integer check (included_ai_credits is null or included_ai_credits between 0 and 1000000),
  enforcement_enabled boolean not null,
  entitlements jsonb not null check (jsonb_typeof(entitlements) = 'object'),
  effective_at timestamptz not null default statement_timestamp(),
  created_at timestamptz not null default statement_timestamp(),
  foreign key (plan_code, plan_version)
    references public.recruitos_plan_versions(plan_code, version) on delete restrict,
  unique (tenant_id, id)
);

create index if not exists recruitos_entitlement_snapshots_latest_idx
  on public.recruitos_entitlement_snapshots (tenant_id, effective_at desc, created_at desc);

create table if not exists public.recruitos_subscription_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  idempotency_key text not null check (length(btrim(idempotency_key)) between 1 and 128),
  event_type text not null check (event_type in ('trial_started', 'switched_to_free', 'cancel_scheduled', 'trial_expired', 'grace_expired', 'subscription_expired')),
  actor_id text,
  from_plan_code text,
  from_plan_version integer,
  to_plan_code text not null,
  to_plan_version integer not null,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, idempotency_key),
  foreign key (from_plan_code, from_plan_version)
    references public.recruitos_plan_versions(plan_code, version) on delete restrict,
  foreign key (to_plan_code, to_plan_version)
    references public.recruitos_plan_versions(plan_code, version) on delete restrict
);

create table if not exists public.recruitos_subject_consents (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  subject_type text not null check (subject_type in ('workspace', 'candidate')),
  subject_id uuid not null,
  purpose text not null check (purpose = 'external_ai_processing'),
  status text not null check (status in ('granted', 'withdrawn', 'expired')),
  consent_version text not null check (length(btrim(consent_version)) between 1 and 80),
  evidence_reference text not null check (length(btrim(evidence_reference)) between 1 and 128),
  granted_at timestamptz not null,
  expires_at timestamptz,
  withdrawn_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  check ((status = 'granted' and withdrawn_at is null) or status <> 'granted'),
  unique (tenant_id, subject_type, subject_id, purpose, consent_version)
);

create index if not exists recruitos_subject_consents_lookup_idx
  on public.recruitos_subject_consents (tenant_id, subject_type, subject_id, purpose, status);

create table if not exists public.recruitos_ai_processing_audit_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  generation_id uuid not null,
  actor_id text not null,
  task text not null check (task in ('match', 'jd', 'cv', 'email')),
  provider text not null check (provider = 'gemini'),
  purpose text not null check (purpose = 'external_ai_processing'),
  subject_refs jsonb not null check (jsonb_typeof(subject_refs) = 'array'),
  consent_refs jsonb not null check (jsonb_typeof(consent_refs) = 'array'),
  created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, generation_id)
);

create table if not exists public.recruitos_usage_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  idempotency_key text not null check (length(btrim(idempotency_key)) between 1 and 128),
  meter_key text not null check (meter_key in ('seats', 'active_jobs', 'storage_bytes', 'ai_credits')),
  period_start date not null,
  period_end date not null,
  delta bigint not null check (delta <> 0 and abs(delta) <= 1000000000000),
  limit_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(limit_snapshot) = 'object'),
  actor_id text,
  created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, idempotency_key),
  check (period_end > period_start)
);

create table if not exists public.recruitos_usage_meters (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  meter_key text not null check (meter_key in ('seats', 'active_jobs', 'storage_bytes', 'ai_credits')),
  period_start date not null,
  period_end date not null,
  used bigint not null default 0 check (used >= 0),
  limit_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(limit_snapshot) = 'object'),
  updated_at timestamptz not null default statement_timestamp(),
  primary key (tenant_id, meter_key, period_start, period_end),
  check (period_end > period_start)
);

alter table public.ai_credit_reservations
  add column if not exists entitlement_snapshot_id uuid,
  add column if not exists plan_code text,
  add column if not exists plan_version integer;

do $constraints$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.ai_credit_reservations'::regclass
      and conname = 'ai_credit_reservations_entitlement_snapshot_fkey'
  ) then
    alter table public.ai_credit_reservations
      add constraint ai_credit_reservations_entitlement_snapshot_fkey
      foreign key (tenant_id, entitlement_snapshot_id)
      references public.recruitos_entitlement_snapshots(tenant_id, id)
      on delete restrict not valid;
  end if;
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.ai_credit_reservations'::regclass
      and conname = 'ai_credit_reservations_snapshot_identity_check'
  ) then
    alter table public.ai_credit_reservations
      add constraint ai_credit_reservations_snapshot_identity_check
      check (
        (entitlement_snapshot_id is null and plan_code is null and plan_version is null)
        or (entitlement_snapshot_id is not null and plan_code is not null and plan_version is not null and plan_version > 0)
      ) not valid;
  end if;
end;
$constraints$;

create or replace function public.recruitos_reject_billing_history_mutation()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $function$
begin
  raise exception 'RecruitOS billing history is append-only' using errcode = '55000';
end;
$function$;

revoke all on function public.recruitos_reject_billing_history_mutation()
  from public, anon, authenticated, service_role;

drop trigger if exists recruitos_plan_versions_immutable on public.recruitos_plan_versions;
create trigger recruitos_plan_versions_immutable
before update or delete on public.recruitos_plan_versions
for each row execute function public.recruitos_reject_billing_history_mutation();

drop trigger if exists recruitos_entitlement_snapshots_immutable on public.recruitos_entitlement_snapshots;
create trigger recruitos_entitlement_snapshots_immutable
before update or delete on public.recruitos_entitlement_snapshots
for each row execute function public.recruitos_reject_billing_history_mutation();

drop trigger if exists recruitos_subscription_events_immutable on public.recruitos_subscription_events;
create trigger recruitos_subscription_events_immutable
before update or delete on public.recruitos_subscription_events
for each row execute function public.recruitos_reject_billing_history_mutation();

drop trigger if exists recruitos_ai_processing_audit_immutable on public.recruitos_ai_processing_audit_events;
create trigger recruitos_ai_processing_audit_immutable
before update or delete on public.recruitos_ai_processing_audit_events
for each row execute function public.recruitos_reject_billing_history_mutation();

drop trigger if exists recruitos_usage_events_immutable on public.recruitos_usage_events;
create trigger recruitos_usage_events_immutable
before update or delete on public.recruitos_usage_events
for each row execute function public.recruitos_reject_billing_history_mutation();

do $security$
declare
  v_table text;
begin
  foreach v_table in array array[
    'recruitos_plan_versions',
    'recruitos_tenant_subscriptions',
    'recruitos_entitlement_snapshots',
    'recruitos_subscription_events',
    'recruitos_subject_consents',
    'recruitos_ai_processing_audit_events',
    'recruitos_usage_events',
    'recruitos_usage_meters'
  ] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('alter table public.%I force row level security', v_table);
    execute format('revoke all on table public.%I from public, anon, authenticated', v_table);
    execute format('grant select, insert, update on table public.%I to service_role', v_table);
  end loop;
end;
$security$;

create or replace function public.recruitos_billing_publish_snapshot(
  p_tenant_id uuid,
  p_plan_code text,
  p_plan_version integer,
  p_subscription_version bigint,
  p_source text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_plan public.recruitos_plan_versions%rowtype;
  v_snapshot_id uuid;
begin
  select * into v_plan
  from public.recruitos_plan_versions
  where plan_code = p_plan_code and version = p_plan_version and status = 'active';
  if not found then
    raise exception 'RecruitOS plan version is not active' using errcode = '23514';
  end if;
  insert into public.recruitos_entitlement_snapshots (
    tenant_id, plan_code, plan_version, subscription_version, source,
    included_ai_credits, enforcement_enabled, entitlements
  ) values (
    p_tenant_id, p_plan_code, p_plan_version, p_subscription_version, p_source,
    v_plan.included_ai_credits, v_plan.enforcement_enabled,
    jsonb_build_object('limits', v_plan.limits, 'features', v_plan.features,
      'includedAiCredits', v_plan.included_ai_credits, 'planCode', v_plan.plan_code,
      'planVersion', v_plan.version)
  ) returning id into v_snapshot_id;
  return v_snapshot_id;
end;
$function$;

revoke all on function public.recruitos_billing_publish_snapshot(uuid, text, integer, bigint, text)
  from public, anon, authenticated, service_role;

create or replace function public.recruitos_billing_get_snapshot(p_tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_subscription public.recruitos_tenant_subscriptions%rowtype;
  v_snapshot public.recruitos_entitlement_snapshots%rowtype;
  v_plan public.recruitos_plan_versions%rowtype;
begin
  if p_tenant_id is null then raise exception 'Tenant is required' using errcode = '22023'; end if;
  select * into v_subscription from public.recruitos_tenant_subscriptions where tenant_id = p_tenant_id;
  if not found then
    return jsonb_build_object('ready', false, 'reason', 'SUBSCRIPTION_NOT_INITIALIZED');
  end if;
  if v_subscription.status not in ('active', 'trialing', 'grace_period')
    or (v_subscription.status = 'trialing' and v_subscription.trial_ends_at <= statement_timestamp())
    or (v_subscription.cancel_at_period_end and v_subscription.current_period_end <= statement_timestamp())
    or (v_subscription.status = 'grace_period' and v_subscription.grace_until <= statement_timestamp()) then
    return jsonb_build_object('ready', false, 'reason', 'SUBSCRIPTION_NOT_ACTIVE');
  end if;
  select * into v_snapshot
  from public.recruitos_entitlement_snapshots
  where tenant_id = p_tenant_id and effective_at <= statement_timestamp()
  order by effective_at desc, created_at desc
  limit 1;
  if not found then
    return jsonb_build_object('ready', false, 'reason', 'ENTITLEMENT_SNAPSHOT_MISSING');
  end if;
  select * into v_plan
  from public.recruitos_plan_versions
  where plan_code = v_subscription.plan_code and version = v_subscription.plan_version;
  if not found then
    return jsonb_build_object('ready', false, 'reason', 'PLAN_VERSION_MISSING');
  end if;
  return jsonb_build_object(
    'ready', true,
    'subscription', jsonb_build_object(
      'planCode', v_subscription.plan_code, 'planVersion', v_subscription.plan_version,
      'status', v_subscription.status, 'billingInterval', v_subscription.billing_interval,
      'trialUsed', v_subscription.trial_used, 'trialStartedAt', v_subscription.trial_started_at,
      'trialEndsAt', v_subscription.trial_ends_at, 'currentPeriodStart', v_subscription.current_period_start,
      'currentPeriodEnd', v_subscription.current_period_end, 'cancelAtPeriodEnd', v_subscription.cancel_at_period_end,
      'cancelledAt', v_subscription.cancelled_at, 'graceUntil', v_subscription.grace_until,
      'version', v_subscription.version
    ),
    'plan', jsonb_build_object('code', v_plan.plan_code, 'version', v_plan.version, 'status', v_plan.status),
    'snapshot', jsonb_build_object(
      'id', v_snapshot.id, 'planCode', v_snapshot.plan_code, 'planVersion', v_snapshot.plan_version,
      'includedAiCredits', v_snapshot.included_ai_credits, 'enforcementEnabled', v_snapshot.enforcement_enabled,
      'entitlements', v_snapshot.entitlements, 'effectiveAt', v_snapshot.effective_at
    )
  );
end;
$function$;

create or replace function public.recruitos_billing_get_ai_credit_snapshot(
  p_tenant_id uuid,
  p_month text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_entitlement_snapshots%rowtype;
  v_subscription public.recruitos_tenant_subscriptions%rowtype;
  v_used integer := 0;
begin
  if p_tenant_id is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])
  select coalesce(sum(-credits_delta), 0)::integer into v_used
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and month = p_month and entry_type = 'usage'
    and bucket = 'included' and credits_delta < 0;
  return jsonb_build_object(
    'ready', true, 'source', 'durable', 'snapshotId', v_snapshot.id,
    'planId', v_snapshot.plan_code, 'planVersion', v_snapshot.plan_version::text,
    'includedCredits', v_snapshot.included_ai_credits,
    'priorUsageCredits', v_used, 'enforcementEnabled', v_snapshot.enforcement_enabled
  );
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_with_snapshot(
  p_tenant_id uuid,
  p_month text,
  p_task text,
  p_generation_id text,
  p_included_credits integer,
  p_prior_usage_credits integer,
  p_enforcement_enabled boolean,
  p_actor_id text,
  p_ttl_seconds integer,
  p_entitlement_snapshot_id uuid,
  p_plan_code text,
  p_plan_version integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_entitlement_snapshots%rowtype;
  v_result jsonb;
  v_existing public.ai_credit_reservations%rowtype;
begin
  if p_tenant_id is null or p_entitlement_snapshot_id is null
    or p_plan_code is null or p_plan_version is null or p_plan_version < 1 then
    raise exception 'Plan-versioned AI reservation identity is required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_snapshot
  from public.recruitos_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_entitlement_snapshot_id
    and plan_code = p_plan_code and plan_version = p_plan_version
    and effective_at <= statement_timestamp();
  if not found then raise exception 'AI entitlement snapshot does not belong to tenant or plan' using errcode = '23514'; end if;
  if v_snapshot.included_ai_credits is distinct from p_included_credits
    or v_snapshot.enforcement_enabled is distinct from p_enforcement_enabled then
    raise exception 'AI reservation does not match the durable entitlement snapshot' using errcode = '23514';
  end if;
  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id, p_included_credits,
    p_prior_usage_credits, p_enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result->>'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_entitlement_snapshot_id,
        plan_code = p_plan_code,
        plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id and status = 'reserved';
    if not found then raise exception 'AI reservation snapshot binding failed' using errcode = '23514'; end if;
  elsif coalesce((v_result->>'duplicate')::boolean, false) then
    select * into v_existing from public.ai_credit_reservations
    where tenant_id = p_tenant_id and generation_id = p_generation_id;
    if found and (
      v_existing.entitlement_snapshot_id is distinct from p_entitlement_snapshot_id
      or v_existing.plan_code is distinct from p_plan_code
      or v_existing.plan_version is distinct from p_plan_version
    ) then
      raise exception 'Duplicate AI generation conflicts with its original entitlement snapshot' using errcode = '23514';
    end if;
  end if;
  return v_result || jsonb_build_object(
    'entitlementSnapshotId', p_entitlement_snapshot_id,
    'planCode', p_plan_code, 'planVersion', p_plan_version
  );
end;
$function$;

create or replace function public.recruitos_authorize_external_ai_processing(
  p_tenant_id uuid,
  p_actor_id text,
  p_generation_id uuid,
  p_task text,
  p_provider text,
  p_purpose text,
  p_subject_refs uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_refs uuid[] := coalesce(p_subject_refs, array[]::uuid[]);
  v_consent_refs uuid[];
  v_audit_id uuid;
begin
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) < 1
    or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
    or p_provider <> 'gemini' or p_purpose <> 'external_ai_processing'
    or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI consent authorization request' using errcode = '22023';
  end if;
  if cardinality(v_refs) = 0 then
    perform 1 from public.recruitos_subject_consents
    where tenant_id = p_tenant_id and subject_type = 'workspace'
      and subject_id = p_tenant_id and purpose = p_purpose and status = 'granted'
      and withdrawn_at is null and (expires_at is null or expires_at > statement_timestamp())
    for share;
    select array_agg(id) into v_consent_refs
    from public.recruitos_subject_consents
    where tenant_id = p_tenant_id and subject_type = 'workspace'
      and subject_id = p_tenant_id and purpose = p_purpose and status = 'granted'
      and withdrawn_at is null and (expires_at is null or expires_at > statement_timestamp());
  else
    perform 1 from public.recruitos_subject_consents
    where tenant_id = p_tenant_id and subject_type = 'candidate'
      and subject_id = any(v_refs) and purpose = p_purpose and status = 'granted'
      and withdrawn_at is null and (expires_at is null or expires_at > statement_timestamp())
    for share;
    select array_agg(c.id order by c.subject_id) into v_consent_refs
    from public.recruitos_subject_consents c
    where c.tenant_id = p_tenant_id and c.subject_type = 'candidate'
      and c.subject_id = any(v_refs) and c.purpose = p_purpose and c.status = 'granted'
      and c.withdrawn_at is null and (c.expires_at is null or c.expires_at > statement_timestamp());
    if coalesce(cardinality(v_consent_refs), 0) <> cardinality(v_refs) then
      return jsonb_build_object('allowed', false, 'reason', 'CONSENT_MISSING_OR_WITHDRAWN');
    end if;
  end if;
  if coalesce(cardinality(v_consent_refs), 0) = 0 then
    return jsonb_build_object('allowed', false, 'reason', 'CONSENT_MISSING_OR_WITHDRAWN');
  end if;
  insert into public.recruitos_ai_processing_audit_events (
    tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, consent_refs
  ) values (
    p_tenant_id, p_generation_id, p_actor_id, p_task, p_provider, p_purpose,
    to_jsonb(v_refs), to_jsonb(v_consent_refs)
  ) on conflict (tenant_id, generation_id) do nothing
  returning id into v_audit_id;
  if v_audit_id is null then
    select id into v_audit_id
    from public.recruitos_ai_processing_audit_events
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and actor_id = p_actor_id and task = p_task and provider = p_provider
      and purpose = p_purpose and subject_refs = to_jsonb(v_refs);
    if not found then raise exception 'AI generation consent audit conflicts with an existing event' using errcode = '23514'; end if;
  end if;
  return jsonb_build_object('allowed', true, 'auditReference', v_audit_id);
end;
$function$;

create or replace function public.recruitos_billing_start_trial(
  p_tenant_id uuid,
  p_plan_code text,
  p_plan_version integer,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_plan public.recruitos_plan_versions%rowtype;
  v_subscription public.recruitos_tenant_subscriptions%rowtype;
  v_event public.recruitos_subscription_events%rowtype;
  v_snapshot_id uuid;
  v_version bigint;
begin
  if p_tenant_id is null or p_plan_code is null or p_plan_version is null
    or p_actor_id is null or length(btrim(p_actor_id)) < 1
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) < 1 or length(p_idempotency_key) > 128 then
    raise exception 'Invalid trial request' using errcode = '22023';
  end if;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then raise exception 'Tenant not found' using errcode = '23503'; end if;
  perform pg_advisory_xact_lock(hashtext('billing-subscription:' || p_tenant_id::text));
  select * into v_event from public.recruitos_subscription_events
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if found then
    if v_event.event_type <> 'trial_started' or v_event.actor_id <> p_actor_id or v_event.to_plan_code <> p_plan_code
      or v_event.to_plan_version <> p_plan_version then
      raise exception 'Trial idempotency key conflicts with original plan transition' using errcode = '23514';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'eventId', v_event.id);
  end if;
  select * into v_plan from public.recruitos_plan_versions
  where plan_code = p_plan_code and version = p_plan_version and status = 'active';
  if not found or v_plan.trial_days < 1 then
    return jsonb_build_object('ok', false, 'code', 'PLAN_NOT_TRIAL_ELIGIBLE');
  end if;
  select * into v_subscription from public.recruitos_tenant_subscriptions
  where tenant_id = p_tenant_id for update;
  if found and (v_subscription.trial_used or v_subscription.status in ('active', 'trialing', 'past_due', 'grace_period')) then
    return jsonb_build_object('ok', false, 'code', 'TRIAL_ALREADY_USED_OR_SUBSCRIPTION_ACTIVE');
  end if;
  v_version := coalesce(v_subscription.version, 0) + 1;
  if v_subscription.tenant_id is null then
    insert into public.recruitos_tenant_subscriptions (
      tenant_id, plan_code, plan_version, status, billing_interval, trial_used,
      trial_started_at, trial_ends_at, current_period_start, current_period_end, version
    ) values (
      p_tenant_id, p_plan_code, p_plan_version, 'trialing', 'monthly', true,
      statement_timestamp(), statement_timestamp() + make_interval(days => v_plan.trial_days),
      statement_timestamp(), statement_timestamp() + make_interval(days => v_plan.trial_days), v_version
    ) returning * into v_subscription;
  else
    update public.recruitos_tenant_subscriptions
    set plan_code = p_plan_code, plan_version = p_plan_version, status = 'trialing',
        billing_interval = 'monthly', trial_used = true, trial_started_at = statement_timestamp(),
        trial_ends_at = statement_timestamp() + make_interval(days => v_plan.trial_days),
        current_period_start = statement_timestamp(),
        current_period_end = statement_timestamp() + make_interval(days => v_plan.trial_days),
        cancel_at_period_end = false, cancelled_at = null, grace_until = null,
        version = v_version, updated_at = statement_timestamp()
    where tenant_id = p_tenant_id returning * into v_subscription;
  end if;
  v_snapshot_id := public.recruitos_billing_publish_snapshot(p_tenant_id, p_plan_code, p_plan_version, v_version, 'trial');
  insert into public.recruitos_subscription_events (
    tenant_id, idempotency_key, event_type, actor_id, to_plan_code, to_plan_version, metadata
  ) values (
    p_tenant_id, p_idempotency_key, 'trial_started', p_actor_id, p_plan_code, p_plan_version,
    jsonb_build_object('trialDays', v_plan.trial_days, 'snapshotId', v_snapshot_id)
  ) returning * into v_event;
  return jsonb_build_object('ok', true, 'duplicate', false, 'subscription', to_jsonb(v_subscription), 'snapshotId', v_snapshot_id);
end;
$function$;

create or replace function public.recruitos_billing_switch_to_free(
  p_tenant_id uuid,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_plan public.recruitos_plan_versions%rowtype;
  v_subscription public.recruitos_tenant_subscriptions%rowtype;
  v_event public.recruitos_subscription_events%rowtype;
  v_snapshot_id uuid;
  v_version bigint;
  v_from_code text;
  v_from_version integer;
begin
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) < 1
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) < 1 or length(p_idempotency_key) > 128 then
    raise exception 'Invalid free-plan transition request' using errcode = '22023';
  end if;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then raise exception 'Tenant not found' using errcode = '23503'; end if;
  perform pg_advisory_xact_lock(hashtext('billing-subscription:' || p_tenant_id::text));
  select * into v_event from public.recruitos_subscription_events
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if found then
    if v_event.event_type <> 'switched_to_free' or v_event.actor_id <> p_actor_id or v_event.to_plan_code <> 'free' then
      raise exception 'Free-plan idempotency key conflicts with original transition' using errcode = '23514';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'eventId', v_event.id);
  end if;
  select * into v_plan from public.recruitos_plan_versions
  where plan_code = 'free' and status = 'active'
  order by version desc limit 1;
  if not found then return jsonb_build_object('ok', false, 'code', 'FREE_PLAN_NOT_ACTIVE'); end if;
  select * into v_subscription from public.recruitos_tenant_subscriptions
  where tenant_id = p_tenant_id for update;
  v_from_code := v_subscription.plan_code;
  v_from_version := v_subscription.plan_version;
  v_version := coalesce(v_subscription.version, 0) + 1;
  if v_subscription.tenant_id is null then
    insert into public.recruitos_tenant_subscriptions (
      tenant_id, plan_code, plan_version, status, billing_interval, version
    ) values (p_tenant_id, 'free', v_plan.version, 'active', 'free', v_version)
    returning * into v_subscription;
  else
    update public.recruitos_tenant_subscriptions
    set plan_code = 'free', plan_version = v_plan.version, status = 'active',
        billing_interval = 'free', trial_started_at = null, trial_ends_at = null,
        current_period_start = statement_timestamp(), current_period_end = null,
        cancel_at_period_end = false, cancelled_at = null, grace_until = null,
        version = v_version, updated_at = statement_timestamp()
    where tenant_id = p_tenant_id returning * into v_subscription;
  end if;
  v_snapshot_id := public.recruitos_billing_publish_snapshot(p_tenant_id, 'free', v_plan.version, v_version, 'free');
  insert into public.recruitos_subscription_events (
    tenant_id, idempotency_key, event_type, actor_id, from_plan_code, from_plan_version,
    to_plan_code, to_plan_version, metadata
  ) values (
    p_tenant_id, p_idempotency_key, 'switched_to_free', p_actor_id, v_from_code, v_from_version,
    'free', v_plan.version, jsonb_build_object('snapshotId', v_snapshot_id, 'dataPreserved', true)
  ) returning * into v_event;
  return jsonb_build_object('ok', true, 'duplicate', false, 'subscription', to_jsonb(v_subscription), 'snapshotId', v_snapshot_id);
end;
$function$;

create or replace function public.recruitos_billing_cancel_at_period_end(
  p_tenant_id uuid,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_subscription public.recruitos_tenant_subscriptions%rowtype;
  v_event public.recruitos_subscription_events%rowtype;
begin
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) < 1
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) < 1 or length(p_idempotency_key) > 128 then
    raise exception 'Invalid cancellation request' using errcode = '22023';
  end if;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then raise exception 'Tenant not found' using errcode = '23503'; end if;
  perform pg_advisory_xact_lock(hashtext('billing-subscription:' || p_tenant_id::text));
  select * into v_event from public.recruitos_subscription_events
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if found then
    if v_event.event_type <> 'cancel_scheduled' or v_event.actor_id <> p_actor_id then
      raise exception 'Cancellation idempotency key conflicts with original transition' using errcode = '23514';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'eventId', v_event.id);
  end if;
  select * into v_subscription from public.recruitos_tenant_subscriptions
  where tenant_id = p_tenant_id for update;
  if not found or v_subscription.status not in ('active', 'trialing')
    or v_subscription.current_period_end is null then
    return jsonb_build_object('ok', false, 'code', 'SUBSCRIPTION_NOT_CANCELLABLE');
  end if;
  update public.recruitos_tenant_subscriptions
  set cancel_at_period_end = true, cancelled_at = statement_timestamp(),
      version = version + 1, updated_at = statement_timestamp()
  where tenant_id = p_tenant_id returning * into v_subscription;
  insert into public.recruitos_subscription_events (
    tenant_id, idempotency_key, event_type, actor_id, from_plan_code, from_plan_version,
    to_plan_code, to_plan_version, metadata
  ) values (
    p_tenant_id, p_idempotency_key, 'cancel_scheduled', p_actor_id,
    v_subscription.plan_code, v_subscription.plan_version,
    v_subscription.plan_code, v_subscription.plan_version,
    jsonb_build_object('effectiveAt', v_subscription.current_period_end, 'dataPreserved', true)
  ) returning * into v_event;
  return jsonb_build_object('ok', true, 'duplicate', false, 'subscription', to_jsonb(v_subscription));
end;
$function$;

create or replace function public.recruitos_billing_reconcile_lifecycle(p_tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_subscription public.recruitos_tenant_subscriptions%rowtype;
  v_after public.recruitos_tenant_subscriptions%rowtype;
  v_result jsonb;
  v_key text;
  v_transition text;
begin
  if p_tenant_id is null then raise exception 'Tenant is required' using errcode = '22023'; end if;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then raise exception 'Tenant not found' using errcode = '23503'; end if;
  perform pg_advisory_xact_lock(hashtext('billing-subscription:' || p_tenant_id::text));
  select * into v_subscription from public.recruitos_tenant_subscriptions where tenant_id = p_tenant_id for update;
  if not found then return jsonb_build_object('ok', true, 'changed', false, 'reason', 'NO_SUBSCRIPTION'); end if;
  if v_subscription.status = 'trialing' and v_subscription.trial_ends_at <= statement_timestamp() then
    v_transition := 'trial_expired';
    v_key := 'system:trial-expired:' || v_subscription.trial_ends_at::text;
  elsif v_subscription.cancel_at_period_end and v_subscription.current_period_end <= statement_timestamp() then
    v_transition := 'subscription_expired';
    v_key := 'system:cancel-expired:' || v_subscription.current_period_end::text;
  elsif v_subscription.status in ('past_due', 'grace_period') and v_subscription.grace_until <= statement_timestamp() then
    v_transition := 'grace_expired';
    v_key := 'system:grace-expired:' || v_subscription.grace_until::text;
  else
    return jsonb_build_object('ok', true, 'changed', false, 'reason', 'NO_TRANSITION_DUE');
  end if;
  v_result := public.recruitos_billing_switch_to_free(p_tenant_id, 'system:lifecycle', v_key);
  if coalesce((v_result->>'ok')::boolean, false) then
    select * into v_after from public.recruitos_tenant_subscriptions where tenant_id = p_tenant_id;
    insert into public.recruitos_subscription_events (
      tenant_id, idempotency_key, event_type, actor_id, from_plan_code, from_plan_version,
      to_plan_code, to_plan_version, metadata
    ) values (
      p_tenant_id, 'lifecycle:' || v_key, v_transition, 'system:lifecycle',
      v_subscription.plan_code, v_subscription.plan_version,
      v_after.plan_code, v_after.plan_version,
      jsonb_build_object('effectiveAt', statement_timestamp(), 'dataPreserved', true)
    ) on conflict (tenant_id, idempotency_key) do nothing;
  end if;
  return v_result || jsonb_build_object('transition', v_transition, 'dataPreserved', true);
end;
$function$;

create or replace function public.recruitos_billing_record_usage(
  p_tenant_id uuid,
  p_meter_key text,
  p_period_start date,
  p_period_end date,
  p_delta bigint,
  p_limit_snapshot jsonb,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_event public.recruitos_usage_events%rowtype;
  v_meter public.recruitos_usage_meters%rowtype;
  v_inserted uuid;
begin
  if p_tenant_id is null or p_meter_key not in ('seats', 'active_jobs', 'storage_bytes', 'ai_credits')
    or p_period_start is null or p_period_end is null or p_period_end <= p_period_start
    or p_delta is null or p_delta = 0 or abs(p_delta) > 1000000000000
    or p_limit_snapshot is null or jsonb_typeof(p_limit_snapshot) <> 'object'
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) < 1 or length(p_idempotency_key) > 128 then
    raise exception 'Invalid usage meter event' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('billing-usage:' || p_tenant_id::text));
  insert into public.recruitos_usage_events (
    tenant_id, idempotency_key, meter_key, period_start, period_end, delta, limit_snapshot, actor_id
  ) values (
    p_tenant_id, p_idempotency_key, p_meter_key, p_period_start, p_period_end, p_delta, p_limit_snapshot, p_actor_id
  ) on conflict (tenant_id, idempotency_key) do nothing returning id into v_inserted;
  if v_inserted is null then
    select * into v_event from public.recruitos_usage_events
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_event.meter_key is distinct from p_meter_key or v_event.period_start is distinct from p_period_start
      or v_event.period_end is distinct from p_period_end or v_event.delta is distinct from p_delta
      or v_event.limit_snapshot is distinct from p_limit_snapshot
      or v_event.actor_id is distinct from p_actor_id then
      raise exception 'Usage idempotency key conflicts with original event' using errcode = '23514';
    end if;
    select * into v_meter from public.recruitos_usage_meters
    where tenant_id = p_tenant_id and meter_key = p_meter_key
      and period_start = p_period_start and period_end = p_period_end;
    return jsonb_build_object('ok', true, 'duplicate', true, 'used', coalesce(v_meter.used, 0));
  end if;
  insert into public.recruitos_usage_meters (
    tenant_id, meter_key, period_start, period_end, used, limit_snapshot, updated_at
  ) values (
    p_tenant_id, p_meter_key, p_period_start, p_period_end, greatest(0, p_delta), p_limit_snapshot, statement_timestamp()
  ) on conflict (tenant_id, meter_key, period_start, period_end)
  do update set used = greatest(0, public.recruitos_usage_meters.used + p_delta),
    limit_snapshot = excluded.limit_snapshot, updated_at = statement_timestamp()
  returning * into v_meter;
  return jsonb_build_object('ok', true, 'duplicate', false, 'used', v_meter.used, 'limitSnapshot', v_meter.limit_snapshot);
end;
$function$;

do $grants$
declare
  v_signature text;
begin
  foreach v_signature in array array[
    'public.recruitos_billing_get_snapshot(uuid)',
    'public.recruitos_billing_get_ai_credit_snapshot(uuid,text)',
    'public.recruitos_ai_credit_reserve_with_snapshot(uuid,text,text,text,integer,integer,boolean,text,integer,uuid,text,integer)',
    'public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[])',
    'public.recruitos_billing_start_trial(uuid,text,integer,text,text)',
    'public.recruitos_billing_switch_to_free(uuid,text,text)',
    'public.recruitos_billing_cancel_at_period_end(uuid,text,text)',
    'public.recruitos_billing_reconcile_lifecycle(uuid)',
    'public.recruitos_billing_record_usage(uuid,text,date,date,bigint,jsonb,text,text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', v_signature);
    execute format('grant execute on function %s to service_role', v_signature);
  end loop;
end;
$grants$;

    or p_month <> to_char(statement_timestamp() at time zone 'UTC', 'YYYY-MM') then
    raise exception 'Invalid AI entitlement snapshot request' using errcode = '22023';
  end if;
  perform public.recruitos_billing_reconcile_lifecycle(p_tenant_id);
  select * into v_subscription from public.recruitos_tenant_subscriptions where tenant_id = p_tenant_id;
  if not found or v_subscription.status not in ('active', 'trialing', 'grace_period')
    or (v_subscription.status = 'trialing' and v_subscription.trial_ends_at <= statement_timestamp())
    or (v_subscription.cancel_at_period_end and v_subscription.current_period_end <= statement_timestamp())
    or (v_subscription.status = 'grace_period' and v_subscription.grace_until <= statement_timestamp()) then
    return jsonb_build_object('ready', false, 'reason', 'SUBSCRIPTION_NOT_ACTIVE');
  end if;
  select * into v_snapshot
  from public.recruitos_entitlement_snapshots
  where tenant_id = p_tenant_id and effective_at <= statement_timestamp()
    and plan_code = v_subscription.plan_code and plan_version = v_subscription.plan_version
  order by effective_at desc, created_at desc
  limit 1;
  if not found then return jsonb_build_object('ready', false, 'reason', 'ENTITLEMENT_SNAPSHOT_MISSING'); end if;
  select coalesce(sum(-credits_delta), 0)::integer into v_used
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and month = p_month and entry_type = 'usage'
    and bucket = 'included' and credits_delta < 0;
  return jsonb_build_object(
    'ready', true, 'source', 'durable', 'snapshotId', v_snapshot.id,
    'planId', v_snapshot.plan_code, 'planVersion', v_snapshot.plan_version::text,
    'includedCredits', v_snapshot.included_ai_credits,
    'priorUsageCredits', v_used, 'enforcementEnabled', v_snapshot.enforcement_enabled
  );
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_with_snapshot(
  p_tenant_id uuid,
  p_month text,
  p_task text,
  p_generation_id text,
  p_included_credits integer,
  p_prior_usage_credits integer,
  p_enforcement_enabled boolean,
  p_actor_id text,
  p_ttl_seconds integer,
  p_entitlement_snapshot_id uuid,
  p_plan_code text,
  p_plan_version integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_entitlement_snapshots%rowtype;
  v_result jsonb;
  v_existing public.ai_credit_reservations%rowtype;
begin
  if p_tenant_id is null or p_entitlement_snapshot_id is null
    or p_plan_code is null or p_plan_version is null or p_plan_version < 1 then
    raise exception 'Plan-versioned AI reservation identity is required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_snapshot
  from public.recruitos_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_entitlement_snapshot_id
    and plan_code = p_plan_code and plan_version = p_plan_version
    and effective_at <= statement_timestamp();
  if not found then raise exception 'AI entitlement snapshot does not belong to tenant or plan' using errcode = '23514'; end if;
  if v_snapshot.included_ai_credits is distinct from p_included_credits
    or v_snapshot.enforcement_enabled is distinct from p_enforcement_enabled then
    raise exception 'AI reservation does not match the durable entitlement snapshot' using errcode = '23514';
  end if;
  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id, p_included_credits,
    p_prior_usage_credits, p_enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result->>'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_entitlement_snapshot_id,
        plan_code = p_plan_code,
        plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id and status = 'reserved';
    if not found then raise exception 'AI reservation snapshot binding failed' using errcode = '23514'; end if;
  elsif coalesce((v_result->>'duplicate')::boolean, false) then
    select * into v_existing from public.ai_credit_reservations
    where tenant_id = p_tenant_id and generation_id = p_generation_id;
    if found and (
      v_existing.entitlement_snapshot_id is distinct from p_entitlement_snapshot_id
      or v_existing.plan_code is distinct from p_plan_code
      or v_existing.plan_version is distinct from p_plan_version
    ) then
      raise exception 'Duplicate AI generation conflicts with its original entitlement snapshot' using errcode = '23514';
    end if;
  end if;
  return v_result || jsonb_build_object(
    'entitlementSnapshotId', p_entitlement_snapshot_id,
    'planCode', p_plan_code, 'planVersion', p_plan_version
  );
end;
$function$;

create or replace function public.recruitos_authorize_external_ai_processing(
  p_tenant_id uuid,
  p_actor_id text,
  p_generation_id uuid,
  p_task text,
  p_provider text,
  p_purpose text,
  p_subject_refs uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_refs uuid[] := coalesce(p_subject_refs, array[]::uuid[]);
  v_consent_refs uuid[];
  v_audit_id uuid;
begin
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) < 1
    or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
    or p_provider <> 'gemini' or p_purpose <> 'external_ai_processing'
    or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI consent authorization request' using errcode = '22023';
  end if;
  if cardinality(v_refs) = 0 then
    select array_agg(id) into v_consent_refs
    from public.recruitos_subject_consents
    where tenant_id = p_tenant_id and subject_type = 'workspace'
      and subject_id = p_tenant_id and purpose = p_purpose and status = 'granted'
      and withdrawn_at is null and (expires_at is null or expires_at > statement_timestamp());
  else
    select array_agg(c.id order by c.subject_id) into v_consent_refs
    from public.recruitos_subject_consents c
    where c.tenant_id = p_tenant_id and c.subject_type = 'candidate'
      and c.subject_id = any(v_refs) and c.purpose = p_purpose and c.status = 'granted'
      and c.withdrawn_at is null and (c.expires_at is null or c.expires_at > statement_timestamp());
    if coalesce(cardinality(v_consent_refs), 0) <> cardinality(v_refs) then
      return jsonb_build_object('allowed', false, 'reason', 'CONSENT_MISSING_OR_WITHDRAWN');
    end if;
  end if;
  if coalesce(cardinality(v_consent_refs), 0) = 0 then
    return jsonb_build_object('allowed', false, 'reason', 'CONSENT_MISSING_OR_WITHDRAWN');
  end if;
  insert into public.recruitos_ai_processing_audit_events (
    tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, consent_refs
  ) values (
    p_tenant_id, p_generation_id, p_actor_id, p_task, p_provider, p_purpose,
    to_jsonb(v_refs), to_jsonb(v_consent_refs)
  ) on conflict (tenant_id, generation_id) do nothing
  returning id into v_audit_id;
  if v_audit_id is null then
    select id into v_audit_id
    from public.recruitos_ai_processing_audit_events
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and actor_id = p_actor_id and task = p_task and provider = p_provider
      and purpose = p_purpose and subject_refs = to_jsonb(v_refs);
    if not found then raise exception 'AI generation consent audit conflicts with an existing event' using errcode = '23514'; end if;
  end if;
  return jsonb_build_object('allowed', true, 'auditReference', v_audit_id);
end;
$function$;

create or replace function public.recruitos_billing_start_trial(
  p_tenant_id uuid,
  p_plan_code text,
  p_plan_version integer,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_plan public.recruitos_plan_versions%rowtype;
  v_subscription public.recruitos_tenant_subscriptions%rowtype;
  v_event public.recruitos_subscription_events%rowtype;
  v_snapshot_id uuid;
  v_version bigint;
begin
  if p_tenant_id is null or p_plan_code is null or p_plan_version is null
    or p_actor_id is null or length(btrim(p_actor_id)) < 1
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) < 1 or length(p_idempotency_key) > 128 then
    raise exception 'Invalid trial request' using errcode = '22023';
  end if;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then raise exception 'Tenant not found' using errcode = '23503'; end if;
  perform pg_advisory_xact_lock(hashtext('billing-subscription:' || p_tenant_id::text));
  select * into v_event from public.recruitos_subscription_events
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if found then return jsonb_build_object('ok', true, 'duplicate', true, 'eventId', v_event.id); end if;
  select * into v_plan from public.recruitos_plan_versions
  where plan_code = p_plan_code and version = p_plan_version and status = 'active';
  if not found or v_plan.trial_days < 1 then
    return jsonb_build_object('ok', false, 'code', 'PLAN_NOT_TRIAL_ELIGIBLE');
  end if;
  select * into v_subscription from public.recruitos_tenant_subscriptions
  where tenant_id = p_tenant_id for update;
  if found and (v_subscription.trial_used or v_subscription.status in ('active', 'trialing', 'past_due', 'grace_period')) then
    return jsonb_build_object('ok', false, 'code', 'TRIAL_ALREADY_USED_OR_SUBSCRIPTION_ACTIVE');
  end if;
  v_version := coalesce(v_subscription.version, 0) + 1;
  if v_subscription.tenant_id is null then
    insert into public.recruitos_tenant_subscriptions (
      tenant_id, plan_code, plan_version, status, billing_interval, trial_used,
      trial_started_at, trial_ends_at, current_period_start, current_period_end, version
    ) values (
      p_tenant_id, p_plan_code, p_plan_version, 'trialing', 'monthly', true,
      statement_timestamp(), statement_timestamp() + make_interval(days => v_plan.trial_days),
      statement_timestamp(), statement_timestamp() + make_interval(days => v_plan.trial_days), v_version
    ) returning * into v_subscription;
  else
    update public.recruitos_tenant_subscriptions
    set plan_code = p_plan_code, plan_version = p_plan_version, status = 'trialing',
        billing_interval = 'monthly', trial_used = true, trial_started_at = statement_timestamp(),
        trial_ends_at = statement_timestamp() + make_interval(days => v_plan.trial_days),
        current_period_start = statement_timestamp(),
        current_period_end = statement_timestamp() + make_interval(days => v_plan.trial_days),
        cancel_at_period_end = false, cancelled_at = null, grace_until = null,
        version = v_version, updated_at = statement_timestamp()
    where tenant_id = p_tenant_id returning * into v_subscription;
  end if;
  v_snapshot_id := public.recruitos_billing_publish_snapshot(p_tenant_id, p_plan_code, p_plan_version, v_version, 'trial');
  insert into public.recruitos_subscription_events (
    tenant_id, idempotency_key, event_type, actor_id, to_plan_code, to_plan_version, metadata
  ) values (
    p_tenant_id, p_idempotency_key, 'trial_started', p_actor_id, p_plan_code, p_plan_version,
    jsonb_build_object('trialDays', v_plan.trial_days, 'snapshotId', v_snapshot_id)
  ) returning * into v_event;
  return jsonb_build_object('ok', true, 'duplicate', false, 'subscription', to_jsonb(v_subscription), 'snapshotId', v_snapshot_id);
end;
$function$;

create or replace function public.recruitos_billing_switch_to_free(
  p_tenant_id uuid,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_plan public.recruitos_plan_versions%rowtype;
  v_subscription public.recruitos_tenant_subscriptions%rowtype;
  v_event public.recruitos_subscription_events%rowtype;
  v_snapshot_id uuid;
  v_version bigint;
  v_from_code text;
  v_from_version integer;
begin
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) < 1
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) < 1 or length(p_idempotency_key) > 128 then
    raise exception 'Invalid free-plan transition request' using errcode = '22023';
  end if;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then raise exception 'Tenant not found' using errcode = '23503'; end if;
  perform pg_advisory_xact_lock(hashtext('billing-subscription:' || p_tenant_id::text));
  select * into v_event from public.recruitos_subscription_events
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if found then return jsonb_build_object('ok', true, 'duplicate', true, 'eventId', v_event.id); end if;
  select * into v_plan from public.recruitos_plan_versions
  where plan_code = 'free' and status = 'active'
  order by version desc limit 1;
  if not found then return jsonb_build_object('ok', false, 'code', 'FREE_PLAN_NOT_ACTIVE'); end if;
  select * into v_subscription from public.recruitos_tenant_subscriptions
  where tenant_id = p_tenant_id for update;
  v_from_code := v_subscription.plan_code;
  v_from_version := v_subscription.plan_version;
  v_version := coalesce(v_subscription.version, 0) + 1;
  if v_subscription.tenant_id is null then
    insert into public.recruitos_tenant_subscriptions (
      tenant_id, plan_code, plan_version, status, billing_interval, version
    ) values (p_tenant_id, 'free', v_plan.version, 'active', 'free', v_version)
    returning * into v_subscription;
  else
    update public.recruitos_tenant_subscriptions
    set plan_code = 'free', plan_version = v_plan.version, status = 'active',
        billing_interval = 'free', trial_started_at = null, trial_ends_at = null,
        current_period_start = statement_timestamp(), current_period_end = null,
        cancel_at_period_end = false, cancelled_at = null, grace_until = null,
        version = v_version, updated_at = statement_timestamp()
    where tenant_id = p_tenant_id returning * into v_subscription;
  end if;
  v_snapshot_id := public.recruitos_billing_publish_snapshot(p_tenant_id, 'free', v_plan.version, v_version, 'free');
  insert into public.recruitos_subscription_events (
    tenant_id, idempotency_key, event_type, actor_id, from_plan_code, from_plan_version,
    to_plan_code, to_plan_version, metadata
  ) values (
    p_tenant_id, p_idempotency_key, 'switched_to_free', p_actor_id, v_from_code, v_from_version,
    'free', v_plan.version, jsonb_build_object('snapshotId', v_snapshot_id, 'dataPreserved', true)
  ) returning * into v_event;
  return jsonb_build_object('ok', true, 'duplicate', false, 'subscription', to_jsonb(v_subscription), 'snapshotId', v_snapshot_id);
end;
$function$;

create or replace function public.recruitos_billing_cancel_at_period_end(
  p_tenant_id uuid,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_subscription public.recruitos_tenant_subscriptions%rowtype;
  v_event public.recruitos_subscription_events%rowtype;
begin
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) < 1
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) < 1 or length(p_idempotency_key) > 128 then
    raise exception 'Invalid cancellation request' using errcode = '22023';
  end if;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then raise exception 'Tenant not found' using errcode = '23503'; end if;
  perform pg_advisory_xact_lock(hashtext('billing-subscription:' || p_tenant_id::text));
  select * into v_event from public.recruitos_subscription_events
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if found then return jsonb_build_object('ok', true, 'duplicate', true, 'eventId', v_event.id); end if;
  select * into v_subscription from public.recruitos_tenant_subscriptions
  where tenant_id = p_tenant_id for update;
  if not found or v_subscription.status not in ('active', 'trialing')
    or v_subscription.current_period_end is null then
    return jsonb_build_object('ok', false, 'code', 'SUBSCRIPTION_NOT_CANCELLABLE');
  end if;
  update public.recruitos_tenant_subscriptions
  set cancel_at_period_end = true, cancelled_at = statement_timestamp(),
      version = version + 1, updated_at = statement_timestamp()
  where tenant_id = p_tenant_id returning * into v_subscription;
  insert into public.recruitos_subscription_events (
    tenant_id, idempotency_key, event_type, actor_id, from_plan_code, from_plan_version,
    to_plan_code, to_plan_version, metadata
  ) values (
    p_tenant_id, p_idempotency_key, 'cancel_scheduled', p_actor_id,
    v_subscription.plan_code, v_subscription.plan_version,
    v_subscription.plan_code, v_subscription.plan_version,
    jsonb_build_object('effectiveAt', v_subscription.current_period_end, 'dataPreserved', true)
  ) returning * into v_event;
  return jsonb_build_object('ok', true, 'duplicate', false, 'subscription', to_jsonb(v_subscription));
end;
$function$;

create or replace function public.recruitos_billing_reconcile_lifecycle(p_tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_subscription public.recruitos_tenant_subscriptions%rowtype;
  v_key text;
  v_transition text;
begin
  if p_tenant_id is null then raise exception 'Tenant is required' using errcode = '22023'; end if;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then raise exception 'Tenant not found' using errcode = '23503'; end if;
  perform pg_advisory_xact_lock(hashtext('billing-subscription:' || p_tenant_id::text));
  select * into v_subscription from public.recruitos_tenant_subscriptions where tenant_id = p_tenant_id for update;
  if not found then return jsonb_build_object('ok', true, 'changed', false, 'reason', 'NO_SUBSCRIPTION'); end if;
  if v_subscription.status = 'trialing' and v_subscription.trial_ends_at <= statement_timestamp() then
    v_transition := 'trial_expired';
    v_key := 'system:trial-expired:' || v_subscription.trial_ends_at::text;
  elsif v_subscription.cancel_at_period_end and v_subscription.current_period_end <= statement_timestamp() then
    v_transition := 'subscription_expired';
    v_key := 'system:cancel-expired:' || v_subscription.current_period_end::text;
  elsif v_subscription.status in ('past_due', 'grace_period') and v_subscription.grace_until <= statement_timestamp() then
    v_transition := 'grace_expired';
    v_key := 'system:grace-expired:' || v_subscription.grace_until::text;
  else
    return jsonb_build_object('ok', true, 'changed', false, 'reason', 'NO_TRANSITION_DUE');
  end if;
  return public.recruitos_billing_switch_to_free(p_tenant_id, 'system:lifecycle', v_key)
    || jsonb_build_object('transition', v_transition, 'dataPreserved', true);
end;
$function$;

create or replace function public.recruitos_billing_record_usage(
  p_tenant_id uuid,
  p_meter_key text,
  p_period_start date,
  p_period_end date,
  p_delta bigint,
  p_limit_snapshot jsonb,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_event public.recruitos_usage_events%rowtype;
  v_meter public.recruitos_usage_meters%rowtype;
  v_inserted uuid;
begin
  if p_tenant_id is null or p_meter_key not in ('seats', 'active_jobs', 'storage_bytes', 'ai_credits')
    or p_period_start is null or p_period_end is null or p_period_end <= p_period_start
    or p_delta is null or p_delta = 0 or abs(p_delta) > 1000000000000
    or p_limit_snapshot is null or jsonb_typeof(p_limit_snapshot) <> 'object'
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) < 1 or length(p_idempotency_key) > 128 then
    raise exception 'Invalid usage meter event' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('billing-usage:' || p_tenant_id::text));
  insert into public.recruitos_usage_events (
    tenant_id, idempotency_key, meter_key, period_start, period_end, delta, limit_snapshot, actor_id
  ) values (
    p_tenant_id, p_idempotency_key, p_meter_key, p_period_start, p_period_end, p_delta, p_limit_snapshot, p_actor_id
  ) on conflict (tenant_id, idempotency_key) do nothing returning id into v_inserted;
  if v_inserted is null then
    select * into v_event from public.recruitos_usage_events
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_event.meter_key is distinct from p_meter_key or v_event.period_start is distinct from p_period_start
      or v_event.period_end is distinct from p_period_end or v_event.delta is distinct from p_delta
      or v_event.limit_snapshot is distinct from p_limit_snapshot then
      raise exception 'Usage idempotency key conflicts with original event' using errcode = '23514';
    end if;
    select * into v_meter from public.recruitos_usage_meters
    where tenant_id = p_tenant_id and meter_key = p_meter_key
      and period_start = p_period_start and period_end = p_period_end;
    return jsonb_build_object('ok', true, 'duplicate', true, 'used', coalesce(v_meter.used, 0));
  end if;
  insert into public.recruitos_usage_meters (
    tenant_id, meter_key, period_start, period_end, used, limit_snapshot, updated_at
  ) values (
    p_tenant_id, p_meter_key, p_period_start, p_period_end, greatest(0, p_delta), p_limit_snapshot, statement_timestamp()
  ) on conflict (tenant_id, meter_key, period_start, period_end)
  do update set used = greatest(0, public.recruitos_usage_meters.used + p_delta),
    limit_snapshot = excluded.limit_snapshot, updated_at = statement_timestamp()
  returning * into v_meter;
  return jsonb_build_object('ok', true, 'duplicate', false, 'used', v_meter.used, 'limitSnapshot', v_meter.limit_snapshot);
end;
$function$;

do $grants$
declare
  v_signature text;
begin
  foreach v_signature in array array[
    'public.recruitos_billing_get_snapshot(uuid)',
    'public.recruitos_billing_get_ai_credit_snapshot(uuid,text)',
    'public.recruitos_ai_credit_reserve_with_snapshot(uuid,text,text,text,integer,integer,boolean,text,integer,uuid,text,integer)',
    'public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[])',
    'public.recruitos_billing_start_trial(uuid,text,integer,text,text)',
    'public.recruitos_billing_switch_to_free(uuid,text,text)',
    'public.recruitos_billing_cancel_at_period_end(uuid,text,text)',
    'public.recruitos_billing_reconcile_lifecycle(uuid)',
    'public.recruitos_billing_record_usage(uuid,text,date,date,bigint,jsonb,text,text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', v_signature);
    execute format('grant execute on function %s to service_role', v_signature);
  end loop;
end;
$grants$;
