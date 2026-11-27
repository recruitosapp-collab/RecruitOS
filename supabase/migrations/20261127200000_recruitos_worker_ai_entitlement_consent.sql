-- RecruitOS Worker-native AI entitlement snapshots, consent authorization and versioned reservation linkage.
-- Draft only. Apply after PR #118/#132 reservation and ledger migrations in disposable PostgreSQL staging.
do $migration$
begin
  if pg_catalog.to_regclass('public.ai_credit_ledger') is null
    or pg_catalog.to_regclass('public.ai_credit_reservations') is null
    or pg_catalog.to_regclass('public.workspace_memberships') is null
    or pg_catalog.to_regclass('public.agencies') is null then
    raise exception 'Apply tenant, ledger and durable reservation migrations before this migration';
  end if;
end;
$migration$;

create table if not exists public.plans (
  id text primary key check (id ~ '^[a-z][a-z0-9_-]{0,63}$'),
  name text not null check (char_length(trim(name)) between 1 and 100),
  status text not null default 'draft' check (status in ('draft', 'active', 'retired')),
  created_at timestamptz not null default statement_timestamp()
);
create table if not exists public.plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_id text not null references public.plans(id) on delete restrict,
  version integer not null check (version > 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  effective_at timestamptz not null default statement_timestamp(),
  currency text not null default 'INR' check (currency = 'INR'),
  monthly_price_paise bigint check (monthly_price_paise is null or monthly_price_paise >= 0),
  annual_price_paise bigint check (annual_price_paise is null or annual_price_paise >= 0),
  included_ai_credits integer check (included_ai_credits is null or included_ai_credits between 0 and 1000000),
  enforcement_enabled boolean not null default false,
  trial_days integer not null default 0 check (trial_days between 0 and 30),
  entitlements jsonb not null default '{}'::jsonb check (jsonb_typeof(entitlements) = 'object'),
  created_at timestamptz not null default statement_timestamp(),
  unique (plan_id, version), unique (id, plan_id, version)
);
create table if not exists public.subscriptions (
  tenant_id uuid primary key references public.agencies(id) on delete restrict,
  plan_version_id uuid not null references public.plan_versions(id) on delete restrict,
  status text not null check (status in ('free', 'trialing', 'active', 'past_due', 'grace_period', 'cancelled', 'expired')),
  billing_interval text check (billing_interval is null or billing_interval in ('monthly', 'annual')),
  trial_used boolean not null default false,
  trial_started_at timestamptz, trial_ends_at timestamptz,
  current_period_start timestamptz, current_period_end timestamptz, grace_ends_at timestamptz,
  cancel_at_period_end boolean not null default false, cancelled_at timestamptz,
  provider text check (provider is null or provider = 'cashfree'),
  provider_customer_id text, provider_subscription_id text,
  revision bigint not null default 1 check (revision > 0),
  created_at timestamptz not null default statement_timestamp(), updated_at timestamptz not null default statement_timestamp(),
  check ((status = 'trialing' and trial_ends_at is not null and trial_used) or status <> 'trialing')
);
create or replace function public.recruitos_bump_subscription_revision()
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $
begin
  if (to_jsonb(new) - 'revision' - 'updated_at') is distinct from (to_jsonb(old) - 'revision' - 'updated_at') then
    new.revision := old.revision + 1;
    new.updated_at := statement_timestamp();
  end if;
  return new;
end;
$;
revoke all on function public.recruitos_bump_subscription_revision() from public, anon, authenticated;
drop trigger if exists subscriptions_revision_guard on public.subscriptions;
create trigger subscriptions_revision_guard before update on public.subscriptions
for each row execute function public.recruitos_bump_subscription_revision();

create table if not exists public.subscription_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  actor_id text,
  event_type text not null check (event_type in ('trial_started', 'trial_expired', 'plan_changed', 'cancelled', 'renewed', 'payment_failed', 'grace_started', 'downgraded')),
  from_status text, to_status text,
  plan_version_id uuid references public.plan_versions(id) on delete restrict,
  idempotency_key text not null check (length(btrim(idempotency_key)) between 8 and 128),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default statement_timestamp(), unique (tenant_id, idempotency_key)
);
create table if not exists public.tenant_entitlement_overrides (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  override_key text not null check (length(btrim(override_key)) between 1 and 100),
  value jsonb not null,
  reason text not null check (length(btrim(reason)) between 3 and 500),
  starts_at timestamptz not null default statement_timestamp(), ends_at timestamptz,
  actor_id text not null,
  idempotency_key text not null check (length(btrim(idempotency_key)) between 8 and 128),
  created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, idempotency_key), check (ends_at is null or ends_at > starts_at)
);
create table if not exists public.usage_meters (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  meter_key text not null, period_start date not null, period_end date not null,
  used bigint not null default 0 check (used >= 0), limit_snapshot bigint check (limit_snapshot is null or limit_snapshot >= 0),
  updated_at timestamptz not null default statement_timestamp(),
  primary key (tenant_id, meter_key, period_start), check (period_end > period_start)
);
create table if not exists public.ai_credit_entitlement_snapshots (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  actor_id text not null, month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  subscription_revision bigint not null,
  plan_version_id uuid not null references public.plan_versions(id) on delete restrict,
  plan_id text not null, plan_version integer not null,
  included_credits integer check (included_credits is null or included_credits between 0 and 1000000),
  prior_usage_credits integer not null default 0 check (prior_usage_credits between 0 and 1000000),
  enforcement_enabled boolean not null,
  created_at timestamptz not null default statement_timestamp(), expires_at timestamptz not null,
  unique (tenant_id, actor_id, month, subscription_revision), unique (tenant_id, id), check (expires_at > created_at)
);
create table if not exists public.ai_credit_reservation_entitlement_links (
  tenant_id uuid not null, generation_id text not null, reservation_id uuid not null,
  snapshot_id uuid not null, plan_id text not null, plan_version integer not null, actor_id text not null,
  created_at timestamptz not null default statement_timestamp(), primary key (tenant_id, generation_id),
  foreign key (tenant_id, reservation_id) references public.ai_credit_reservations(tenant_id, id) on delete restrict,
  foreign key (tenant_id, snapshot_id) references public.ai_credit_entitlement_snapshots(tenant_id, id) on delete restrict
);
create table if not exists public.ai_credit_reservation_audit_events (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.agencies(id) on delete restrict,
  generation_id text not null, reservation_id uuid not null, snapshot_id uuid not null,
  event_type text not null check (event_type in ('reserved', 'committed', 'released', 'expired', 'refunded')),
  actor_id text not null, created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, generation_id, event_type),
  foreign key (tenant_id, reservation_id) references public.ai_credit_reservations(tenant_id, id) on delete restrict,
  foreign key (tenant_id, snapshot_id) references public.ai_credit_entitlement_snapshots(tenant_id, id) on delete restrict
);
create table if not exists public.ai_processing_consents (
  tenant_id uuid not null references public.agencies(id) on delete restrict, subject_ref uuid not null,
  purpose text not null check (purpose = 'external_ai_processing'),
  status text not null check (status in ('granted', 'withdrawn')),
  consent_version text not null, evidence_ref text not null, actor_id text not null,
  granted_at timestamptz, withdrawn_at timestamptz, updated_at timestamptz not null default statement_timestamp(),
  primary key (tenant_id, subject_ref, purpose),
  check ((status = 'granted' and granted_at is not null and withdrawn_at is null) or (status = 'withdrawn' and withdrawn_at is not null))
);
create table if not exists public.tenant_ai_processing_consents (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  purpose text not null check (purpose = 'external_ai_processing'),
  status text not null check (status in ('granted', 'withdrawn')),
  consent_version text not null,
  evidence_ref text not null,
  actor_id text not null,
  granted_at timestamptz,
  withdrawn_at timestamptz,
  updated_at timestamptz not null default statement_timestamp(),
  primary key (tenant_id, purpose),
  check ((status = 'granted' and granted_at is not null and withdrawn_at is null)
    or (status = 'withdrawn' and withdrawn_at is not null))
);

create table if not exists public.ai_processing_audit_events (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.agencies(id) on delete restrict,
  actor_id text not null, generation_id uuid not null,
  task text not null check (task in ('match', 'jd', 'cv', 'email')),
  provider text not null check (provider = 'gemini'), purpose text not null check (purpose = 'external_ai_processing'),
  subject_refs uuid[] not null default '{}', allowed boolean not null,
  created_at timestamptz not null default statement_timestamp(), unique (tenant_id, generation_id, purpose)
);

do $rls$
declare t text;
begin
  foreach t in array array['plans','plan_versions','subscriptions','subscription_events','tenant_entitlement_overrides','usage_meters',
    'ai_credit_entitlement_snapshots','ai_credit_reservation_entitlement_links','ai_credit_reservation_audit_events','ai_processing_consents','tenant_ai_processing_consents','ai_processing_audit_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end;
$rls$;
grant select on public.plans, public.plan_versions, public.subscriptions, public.tenant_entitlement_overrides, public.usage_meters,
  public.ai_credit_entitlement_snapshots, public.ai_credit_reservation_entitlement_links, public.ai_credit_reservation_audit_events,
  public.ai_processing_consents, public.ai_processing_audit_events to service_role;
grant select, insert on public.ai_credit_entitlement_snapshots, public.ai_credit_reservation_entitlement_links,
  public.ai_credit_reservation_audit_events, public.ai_processing_audit_events to service_role;
grant select on public.subscriptions, public.tenant_entitlement_overrides, public.usage_meters to service_role;
grant select, insert on public.subscription_events to service_role;

create or replace function public.recruitos_reject_billing_history_mutation()
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
begin raise exception 'RecruitOS billing and AI audit history is append-only' using errcode = '23514'; end;
$$;
revoke all on function public.recruitos_reject_billing_history_mutation() from public, anon, authenticated, service_role;
do $triggers$
declare t text;
begin
  foreach t in array array['subscription_events','ai_credit_entitlement_snapshots','ai_credit_reservation_entitlement_links','ai_credit_reservation_audit_events','ai_processing_audit_events'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_append_only', t);
    execute format('create trigger %I before update or delete on public.%I for each row execute function public.recruitos_reject_billing_history_mutation()', t || '_append_only', t);
  end loop;
end;
$triggers$;

create or replace function public.recruitos_get_ai_credit_snapshot(p_tenant_id uuid, p_actor_id text, p_generation_id uuid, p_month text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare
  v_subscription public.subscriptions%rowtype; v_plan public.plan_versions%rowtype;
  v_snapshot public.ai_credit_entitlement_snapshots%rowtype;
  v_prior_usage integer := 0; v_legacy_usage integer := 0; v_month_end timestamptz;
begin
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
    or p_generation_id is null or p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
    or p_month <> to_char(statement_timestamp() at time zone 'UTC', 'YYYY-MM') then
    raise exception 'Invalid AI entitlement snapshot request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = p_tenant_id and m.user_id = p_actor_id and m.status = 'active') then
    raise exception 'Active tenant membership is required' using errcode = '42501';
  end if;
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for share;
  if not found then return jsonb_build_object('available', false, 'reason', 'SUBSCRIPTION_NOT_PROVISIONED'); end if;
  if v_subscription.status not in ('free','trialing','active','past_due','grace_period')
    or (v_subscription.status = 'trialing' and (v_subscription.trial_ends_at is null or v_subscription.trial_ends_at <= statement_timestamp()))
    or (v_subscription.status in ('past_due','grace_period') and (v_subscription.grace_ends_at is null or v_subscription.grace_ends_at <= statement_timestamp()))
    or (v_subscription.status = 'active' and v_subscription.current_period_end is not null and v_subscription.current_period_end <= statement_timestamp()) then
    return jsonb_build_object('available', false, 'reason', 'SUBSCRIPTION_NOT_ENTITLED');
  end if;
  select * into v_plan from public.plan_versions pv where pv.id = v_subscription.plan_version_id
    and pv.status in ('published','retired') and pv.effective_at <= statement_timestamp();
  if not found then return jsonb_build_object('available', false, 'reason', 'PLAN_VERSION_NOT_PUBLISHED'); end if;
  select case
    when coalesce(ws.payload #>> array['billing','aiUsageMonthly',p_month,'creditsUsed'], '') ~ '^(0|[1-9][0-9]{0,6})$'
      then (ws.payload #>> array['billing','aiUsageMonthly',p_month,'creditsUsed'])::integer else 0 end
  into v_legacy_usage from public.workspace_stores ws where ws.tenant_id = p_tenant_id and ws.store_key = 'settings';
  v_legacy_usage := coalesce(v_legacy_usage, 0);
  select coalesce(greatest(0, -sum(l.credits_delta)), 0)::integer into v_prior_usage
  from public.ai_credit_ledger l where l.tenant_id = p_tenant_id and l.month = p_month and l.entry_type = 'usage' and l.bucket = 'included';
  v_month_end := ((to_date(p_month || '-01', 'YYYY-MM-DD') + interval '1 month')::timestamp at time zone 'UTC');
  insert into public.ai_credit_entitlement_snapshots
    (tenant_id, actor_id, month, subscription_revision, plan_version_id, plan_id, plan_version, included_credits, prior_usage_credits, enforcement_enabled, expires_at)
  values (p_tenant_id, p_actor_id, p_month, v_subscription.revision, v_plan.id, v_plan.plan_id, v_plan.version,
    v_plan.included_ai_credits, greatest(v_prior_usage, v_legacy_usage), v_plan.enforcement_enabled, v_month_end)
  on conflict (tenant_id, actor_id, month, subscription_revision) do nothing;
  select * into v_snapshot from public.ai_credit_entitlement_snapshots s
  where s.tenant_id = p_tenant_id and s.actor_id = p_actor_id and s.month = p_month and s.subscription_revision = v_subscription.revision;
  return jsonb_build_object('available', true, 'snapshotId', v_snapshot.id, 'planId', v_snapshot.plan_id,
    'planVersion', v_snapshot.plan_id || ':' || v_snapshot.plan_version::text, 'includedCredits', v_snapshot.included_credits,
    'priorUsageCredits', v_snapshot.prior_usage_credits, 'enforcementEnabled', v_snapshot.enforcement_enabled);
end;
$$;

create or replace function public.recruitos_authorize_ai_processing(p_tenant_id uuid, p_actor_id text, p_generation_id uuid,
  p_task text, p_provider text, p_purpose text, p_subject_refs uuid[] default '{}')
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_allowed boolean := false; v_audit public.ai_processing_audit_events%rowtype; v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
begin
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
    or p_generation_id is null or p_task is null or p_task not in ('match','jd','cv','email')
    or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
    or cardinality(v_refs) > 50 or (cardinality(v_refs) = 0 and p_task <> 'jd')
    or cardinality(v_refs) <> (select count(distinct x) from unnest(v_refs) x) then
    raise exception 'Invalid AI processing consent request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = p_tenant_id and m.user_id = p_actor_id and m.status = 'active') then
    raise exception 'Active tenant membership is required' using errcode = '42501';
  end if;
  v_allowed := exists (
    select 1 from public.tenant_ai_processing_consents tc
    where tc.tenant_id = p_tenant_id and tc.purpose = p_purpose and tc.status = 'granted'
      and tc.withdrawn_at is null and tc.evidence_ref <> '' and tc.consent_version <> ''
  ) and (
    cardinality(v_refs) = 0 or not exists (
      select 1 from unnest(v_refs) r(subject_ref) where not exists (
        select 1 from public.ai_processing_consents c where c.tenant_id = p_tenant_id and c.subject_ref = r.subject_ref
          and c.purpose = p_purpose and c.status = 'granted' and c.withdrawn_at is null and c.evidence_ref <> '' and c.consent_version <> ''
      )
    )
  );
  insert into public.ai_processing_audit_events (tenant_id, actor_id, generation_id, task, provider, purpose, subject_refs, allowed)
  values (p_tenant_id, p_actor_id, p_generation_id, p_task, p_provider, p_purpose, v_refs, v_allowed)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  select * into v_audit from public.ai_processing_audit_events a
  where a.tenant_id = p_tenant_id and a.generation_id = p_generation_id and a.purpose = p_purpose;
  if v_audit.actor_id <> p_actor_id or v_audit.task <> p_task or v_audit.provider <> p_provider
    or v_audit.subject_refs is distinct from v_refs or v_audit.allowed <> v_allowed then
    raise exception 'AI processing consent idempotency conflict' using errcode = '23505';
  end if;
  return jsonb_build_object('allowed', v_audit.allowed, 'auditReference', v_audit.id,
    'reason', case when v_audit.allowed then null else 'EXTERNAL_AI_PROCESSING_CONSENT_REQUIRED' end);
end;
$$;

create or replace function public.recruitos_ai_credit_reserve_versioned(p_tenant_id uuid, p_snapshot_id uuid, p_task text,
  p_generation_id text, p_actor_id text, p_ttl_seconds integer default 900)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_snapshot public.ai_credit_entitlement_snapshots%rowtype; v_result jsonb; v_reservation_id uuid; v_existing public.ai_credit_reservation_entitlement_links%rowtype;
begin
  if p_tenant_id is null or p_snapshot_id is null or p_generation_id is null or p_actor_id is null
    or length(btrim(p_actor_id)) not between 1 and 128 or p_task is null or p_task not in ('match','jd','cv','email')
    or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_snapshot from public.ai_credit_entitlement_snapshots s
  where s.tenant_id = p_tenant_id and s.id = p_snapshot_id and s.actor_id = p_actor_id
    and s.month = to_char(statement_timestamp() at time zone 'UTC', 'YYYY-MM') and s.expires_at > statement_timestamp() for share;
  if not found then raise exception 'Durable AI entitlement snapshot is unavailable' using errcode = 'P0002'; end if;
  v_result := public.recruitos_ai_credit_reserve(p_tenant_id, v_snapshot.month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits, v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds);
  -- Reconcile reservations expired by the base RPC while it held the same tenant lock.
  insert into public.ai_credit_reservation_audit_events
    (tenant_id, generation_id, reservation_id, snapshot_id, event_type, actor_id)
  select l.tenant_id, l.generation_id, l.reservation_id, l.snapshot_id, 'expired', l.actor_id
  from public.ai_credit_reservation_entitlement_links l
  join public.ai_credit_reservations r on r.tenant_id = l.tenant_id and r.id = l.reservation_id
  where l.tenant_id = p_tenant_id and r.status = 'expired'
  on conflict (tenant_id, generation_id, event_type) do nothing;
  if coalesce((v_result->>'allowed')::boolean, false) then
    v_reservation_id := nullif(v_result->>'reservationId', '')::uuid;
    if v_reservation_id is null then raise exception 'Reservation ID missing from base RPC' using errcode = '23514'; end if;
    insert into public.ai_credit_reservation_entitlement_links (tenant_id, generation_id, reservation_id, snapshot_id, plan_id, plan_version, actor_id)
    values (p_tenant_id, p_generation_id, v_reservation_id, v_snapshot.id, v_snapshot.plan_id, v_snapshot.plan_version, p_actor_id)
    on conflict (tenant_id, generation_id) do nothing;
    select * into v_existing from public.ai_credit_reservation_entitlement_links l where l.tenant_id = p_tenant_id and l.generation_id = p_generation_id;
    if v_existing.reservation_id <> v_reservation_id or v_existing.snapshot_id <> v_snapshot.id or v_existing.actor_id <> p_actor_id then
      raise exception 'AI reservation entitlement linkage conflict' using errcode = '23505';
    end if;
    insert into public.ai_credit_reservation_audit_events (tenant_id, generation_id, reservation_id, snapshot_id, event_type, actor_id)
    values (p_tenant_id, p_generation_id, v_reservation_id, v_snapshot.id, 'reserved', p_actor_id)
    on conflict (tenant_id, generation_id, event_type) do nothing;
  elsif coalesce((v_result->>'duplicate')::boolean, false) then
    select * into v_existing from public.ai_credit_reservation_entitlement_links l where l.tenant_id = p_tenant_id and l.generation_id = p_generation_id;
    if not found or v_existing.snapshot_id <> v_snapshot.id or v_existing.actor_id <> p_actor_id then
      raise exception 'Existing AI generation has no matching entitlement snapshot' using errcode = '23514';
    end if;
  end if;
  return v_result;
end;
$$;

create or replace function public.recruitos_ai_credit_settle_versioned(p_tenant_id uuid, p_generation_id text, p_outcome text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_link public.ai_credit_reservation_entitlement_links%rowtype; v_result jsonb; v_status text;
begin
  if p_tenant_id is null or p_generation_id is null or length(btrim(p_generation_id)) not between 1 and 128
    or p_outcome is null or p_outcome not in ('success','failure') then
    raise exception 'Invalid versioned AI settlement request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_link from public.ai_credit_reservation_entitlement_links l
  where l.tenant_id = p_tenant_id and l.generation_id = p_generation_id for share;
  if not found then raise exception 'AI reservation entitlement linkage is missing' using errcode = 'P0002'; end if;
  v_result := public.recruitos_ai_credit_settle_reservation(p_tenant_id, p_generation_id, p_outcome);
  v_status := v_result->>'status';
  if v_status in ('committed','released','expired') then
    insert into public.ai_credit_reservation_audit_events (tenant_id, generation_id, reservation_id, snapshot_id, event_type, actor_id)
    values (p_tenant_id, p_generation_id, v_link.reservation_id, v_link.snapshot_id, v_status, v_link.actor_id)
    on conflict (tenant_id, generation_id, event_type) do nothing;
  end if;
  return v_result;
end;
$$;

create or replace function public.recruitos_ai_credit_refund(p_tenant_id uuid, p_generation_id text, p_actor_id text, p_reason text, p_idempotency_key text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_original public.ai_credit_ledger%rowtype; v_link public.ai_credit_reservation_entitlement_links%rowtype;
  v_existing public.ai_credit_ledger%rowtype; v_entry public.ai_credit_ledger%rowtype;
begin
  if p_tenant_id is null or p_generation_id is null or length(btrim(p_generation_id)) not between 1 and 128
    or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
    or p_reason is null or length(btrim(p_reason)) not between 3 and 500
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid AI credit refund request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = p_tenant_id and m.user_id = p_actor_id and m.status = 'active') then
    raise exception 'Active tenant membership is required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.workspace_stores ws cross join lateral jsonb_array_elements(case when jsonb_typeof(ws.payload) = 'array' then ws.payload else '[]'::jsonb end) u
    where ws.tenant_id = p_tenant_id and ws.store_key = 'users' and u->>'id' = p_actor_id and u->>'isOwner' = 'true') then
    raise exception 'Workspace owner approval is required for AI refunds' using errcode = '42501';
  end if;
  select * into v_original from public.ai_credit_ledger l where l.tenant_id = p_tenant_id
    and l.idempotency_key = 'ai-generation:' || p_generation_id and l.entry_type = 'usage' and l.credits_delta < 0;
  if not found then raise exception 'Committed AI generation usage was not found' using errcode = 'P0002'; end if;
  select * into v_link from public.ai_credit_reservation_entitlement_links l where l.tenant_id = p_tenant_id and l.generation_id = p_generation_id;
  if not found then raise exception 'AI generation entitlement audit link is missing' using errcode = 'P0002'; end if;
  select * into v_existing from public.ai_credit_ledger l where l.tenant_id = p_tenant_id and l.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.entry_type <> 'refund' or v_existing.reference_id is distinct from p_generation_id
      or v_existing.bucket is distinct from v_original.bucket or v_existing.credits_delta <> abs(v_original.credits_delta)
      or v_existing.reason is distinct from p_reason or v_existing.actor_id is distinct from p_actor_id then
      raise exception 'AI refund idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('allowed', true, 'duplicate', true, 'status', 'refunded', 'entry', to_jsonb(v_existing));
  end if;
  if exists (select 1 from public.ai_credit_ledger l where l.tenant_id = p_tenant_id and l.entry_type = 'refund' and l.reference_id = p_generation_id) then
    raise exception 'AI generation has already been refunded' using errcode = '23505';
  end if;
  insert into public.ai_credit_ledger (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, reference_id, reason, actor_id, expires_at)
  values (p_tenant_id, 'refund', v_original.bucket, abs(v_original.credits_delta), v_original.month, p_idempotency_key, p_generation_id, btrim(p_reason), p_actor_id, v_original.expires_at)
  returning * into v_entry;
  insert into public.ai_credit_reservation_audit_events (tenant_id, generation_id, reservation_id, snapshot_id, event_type, actor_id)
  values (p_tenant_id, p_generation_id, v_link.reservation_id, v_link.snapshot_id, 'refunded', p_actor_id)
  on conflict (tenant_id, generation_id, event_type) do nothing;
  return jsonb_build_object('allowed', true, 'duplicate', false, 'status', 'refunded', 'entry', to_jsonb(v_entry));
end;
$$;

revoke all on function public.recruitos_get_ai_credit_snapshot(uuid,text,uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_settle_versioned(uuid,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund(uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_get_ai_credit_snapshot(uuid,text,uuid,text) to service_role;
grant execute on function public.recruitos_authorize_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,integer) to service_role;
grant execute on function public.recruitos_ai_credit_settle_versioned(uuid,text,text) to service_role;
grant execute on function public.recruitos_ai_credit_refund(uuid,text,text,text,text) to service_role;

comment on table public.ai_credit_entitlement_snapshots is 'Immutable tenant/actor/month snapshot of the published plan version used by Worker-native AI reservations.';
comment on table public.ai_processing_audit_events is 'Metadata-only audit of external AI processing authorization; prompt and document content are never stored.';
