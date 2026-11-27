-- Worker-native, plan-versioned AI entitlement, consent, reservation provenance and refund boundary.
-- Draft only: execute in a disposable non-production PostgreSQL database after replaying
-- the exact AI ledger + reservation + semantic migrations. Never apply to shared/production.
do $migration$
begin
  if pg_catalog.to_regclass('public.ai_credit_ledger') is null
     or pg_catalog.to_regclass('public.ai_credit_reservations') is null then
    raise exception 'AI credit ledger and reservation migrations must be installed first';
  end if;
end;
$migration$;

create table if not exists public.recruitos_ai_entitlement_snapshots (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  plan_id text not null check (length(btrim(plan_id)) between 1 and 64),
  plan_version text not null check (length(btrim(plan_version)) between 1 and 128),
  included_credits integer check (included_credits is null or included_credits between 0 and 1000000),
  prior_usage_credits integer not null default 0 check (prior_usage_credits between 0 and 1000000),
  enforcement_enabled boolean not null,
  effective_at timestamptz not null,
  expires_at timestamptz,
  created_by text not null check (length(btrim(created_by)) between 1 and 128),
  idempotency_key text not null check (length(btrim(idempotency_key)) between 1 and 160),
  created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, id),
  unique (tenant_id, idempotency_key),
  check (expires_at is null or expires_at > effective_at)
);
create index if not exists recruitos_ai_entitlement_snapshot_current_idx
  on public.recruitos_ai_entitlement_snapshots (tenant_id, month, effective_at desc, created_at desc);

alter table public.recruitos_ai_entitlement_snapshots enable row level security;
alter table public.recruitos_ai_entitlement_snapshots force row level security;
revoke all on table public.recruitos_ai_entitlement_snapshots from public, anon, authenticated, service_role;
grant select on table public.recruitos_ai_entitlement_snapshots to service_role;

alter table public.ai_credit_reservations
  add column if not exists entitlement_snapshot_id uuid,
  add column if not exists plan_id text,
  add column if not exists plan_version text;

alter table public.ai_credit_reservations
  add constraint ai_credit_reservation_entitlement_snapshot_fk
  foreign key (tenant_id, entitlement_snapshot_id)
  references public.recruitos_ai_entitlement_snapshots (tenant_id, id);

alter table public.ai_credit_reservations
  add constraint ai_credit_reservation_snapshot_metadata_ck
  check (
    (entitlement_snapshot_id is null and plan_id is null and plan_version is null)
    or (entitlement_snapshot_id is not null and plan_id is not null and plan_version is not null)
  );

alter table public.ai_credit_ledger
  add column if not exists entitlement_snapshot_id uuid,
  add column if not exists plan_id text,
  add column if not exists plan_version text;

alter table public.ai_credit_ledger
  add constraint ai_credit_ledger_entitlement_snapshot_fk
  foreign key (tenant_id, entitlement_snapshot_id)
  references public.recruitos_ai_entitlement_snapshots (tenant_id, id);

create or replace function public.recruitos_reject_ai_billing_history_mutation()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $function$
begin
  raise exception 'AI entitlement and consent history is append-only' using errcode = '55000';
end;
$function$;
revoke all on function public.recruitos_reject_ai_billing_history_mutation() from public, anon, authenticated, service_role;

drop trigger if exists recruitos_ai_entitlement_snapshot_append_only on public.recruitos_ai_entitlement_snapshots;
create trigger recruitos_ai_entitlement_snapshot_append_only
before update or delete on public.recruitos_ai_entitlement_snapshots
for each row execute function public.recruitos_reject_ai_billing_history_mutation();

create table if not exists public.recruitos_external_ai_consent_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  subject_ref uuid not null,
  purpose text not null check (purpose = 'external_ai_processing'),
  event_type text not null check (event_type in ('granted', 'withdrawn')),
  source_event_id text not null check (length(btrim(source_event_id)) between 1 and 160),
  evidence_reference text,
  actor_id text not null check (length(btrim(actor_id)) between 1 and 128),
  idempotency_key text not null check (length(btrim(idempotency_key)) between 1 and 160),
  created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, idempotency_key),
  check (event_type <> 'granted' or (evidence_reference is not null and length(btrim(evidence_reference)) between 1 and 160))
);
create index if not exists recruitos_external_ai_consent_latest_idx
  on public.recruitos_external_ai_consent_events (tenant_id, subject_ref, purpose, created_at desc);

alter table public.recruitos_external_ai_consent_events enable row level security;
alter table public.recruitos_external_ai_consent_events force row level security;
revoke all on table public.recruitos_external_ai_consent_events from public, anon, authenticated, service_role;
grant select on table public.recruitos_external_ai_consent_events to service_role;
drop trigger if exists recruitos_external_ai_consent_append_only on public.recruitos_external_ai_consent_events;
create trigger recruitos_external_ai_consent_append_only
before update or delete on public.recruitos_external_ai_consent_events
for each row execute function public.recruitos_reject_ai_billing_history_mutation();

create table if not exists public.recruitos_ai_processing_audit_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  generation_id uuid not null,
  actor_id text not null check (length(btrim(actor_id)) between 1 and 128),
  task text not null check (task in ('match', 'jd', 'cv', 'email')),
  provider text not null check (provider = 'gemini'),
  purpose text not null check (purpose = 'external_ai_processing'),
  subject_refs uuid[] not null default '{}',
  allowed boolean not null,
  denial_reason text,
  idempotency_key text not null check (length(btrim(idempotency_key)) between 1 and 160),
  created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, generation_id, purpose),
  unique (tenant_id, idempotency_key)
);
alter table public.recruitos_ai_processing_audit_events enable row level security;
alter table public.recruitos_ai_processing_audit_events force row level security;
revoke all on table public.recruitos_ai_processing_audit_events from public, anon, authenticated, service_role;
grant select on table public.recruitos_ai_processing_audit_events to service_role;
drop trigger if exists recruitos_ai_processing_audit_append_only on public.recruitos_ai_processing_audit_events;
create trigger recruitos_ai_processing_audit_append_only
before update or delete on public.recruitos_ai_processing_audit_events
for each row execute function public.recruitos_reject_ai_billing_history_mutation();

create table if not exists public.recruitos_ai_credit_refund_audit_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  generation_id text not null,
  ledger_entry_id uuid not null,
  actor_id text not null,
  reason text not null check (length(btrim(reason)) between 3 and 300),
  idempotency_key text not null,
  created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, generation_id),
  unique (tenant_id, idempotency_key),
  foreign key (tenant_id, ledger_entry_id) references public.ai_credit_ledger (tenant_id, id)
);
alter table public.recruitos_ai_credit_refund_audit_events enable row level security;
alter table public.recruitos_ai_credit_refund_audit_events force row level security;
revoke all on table public.recruitos_ai_credit_refund_audit_events from public, anon, authenticated, service_role;
grant select on table public.recruitos_ai_credit_refund_audit_events to service_role;
drop trigger if exists recruitos_ai_credit_refund_audit_append_only on public.recruitos_ai_credit_refund_audit_events;
create trigger recruitos_ai_credit_refund_audit_append_only
before update or delete on public.recruitos_ai_credit_refund_audit_events
for each row execute function public.recruitos_reject_ai_billing_history_mutation();

create or replace function public.recruitos_guard_ai_credit_reservation_update()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $function$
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

  if old.status = 'reserved' and new.status = 'reserved'
     and old.entitlement_snapshot_id is null and new.entitlement_snapshot_id is not null
     and old.plan_id is null and new.plan_id is not null
     and old.plan_version is null and new.plan_version is not null
     and old.settled_at is null and new.settled_at is null
     and old.ledger_entry_id is null and new.ledger_entry_id is null then
    return new;
  end if;

  if old.status <> 'reserved' or new.status not in ('committed', 'released', 'expired')
     or old.entitlement_snapshot_id is distinct from new.entitlement_snapshot_id
     or old.plan_id is distinct from new.plan_id
     or old.plan_version is distinct from new.plan_version then
    raise exception 'AI credit reservation transition is invalid' using errcode = '23514';
  end if;
  return new;
end;
$function$;

create or replace function public.recruitos_ai_credit_ledger_bind_snapshot()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_generation_id text;
begin
  if new.entry_type = 'usage' and new.idempotency_key like 'ai-generation:%' then
    v_generation_id := substring(new.idempotency_key from length('ai-generation:') + 1);
    select * into v_reservation
    from public.ai_credit_reservations
    where tenant_id = new.tenant_id and generation_id = v_generation_id
    for update;
    if found and v_reservation.entitlement_snapshot_id is not null then
      new.entitlement_snapshot_id := v_reservation.entitlement_snapshot_id;
      new.plan_id := v_reservation.plan_id;
      new.plan_version := v_reservation.plan_version;
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function public.recruitos_ai_credit_ledger_bind_snapshot() from public, anon, authenticated, service_role;
drop trigger if exists recruitos_ai_credit_ledger_snapshot_provenance on public.ai_credit_ledger;
create trigger recruitos_ai_credit_ledger_snapshot_provenance
before insert on public.ai_credit_ledger
for each row execute function public.recruitos_ai_credit_ledger_bind_snapshot();

create or replace function public.recruitos_create_ai_entitlement_snapshot(
  p_tenant_id uuid,
  p_month text,
  p_plan_id text,
  p_plan_version text,
  p_included_credits integer,
  p_prior_usage_credits integer,
  p_enforcement_enabled boolean,
  p_effective_at timestamptz,
  p_expires_at timestamptz,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_row public.recruitos_ai_entitlement_snapshots%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2]) or length(btrim(p_plan_id)) not between 1 and 64
     or p_plan_version is null or length(btrim(p_plan_version)) not between 1 and 128
     or (p_included_credits is not null and p_included_credits not between 0 and 1000000)
     or p_prior_usage_credits is null or p_prior_usage_credits not between 0 and 1000000
     or p_enforcement_enabled is null or p_effective_at is null
     or (p_expires_at is not null and p_expires_at <= p_effective_at)
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160 then
    raise exception 'Invalid AI entitlement snapshot arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  insert into public.recruitos_ai_entitlement_snapshots
    (tenant_id, month, plan_id, plan_version, included_credits, prior_usage_credits,
     enforcement_enabled, effective_at, expires_at, created_by, idempotency_key)
  values
    (p_tenant_id, p_month, btrim(p_plan_id), btrim(p_plan_version), p_included_credits,
     p_prior_usage_credits, p_enforcement_enabled, p_effective_at, p_expires_at,
     btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.plan_id is distinct from btrim(p_plan_id)
     or v_row.plan_version is distinct from btrim(p_plan_version)
     or v_row.month is distinct from p_month
     or v_row.included_credits is distinct from p_included_credits
     or v_row.prior_usage_credits is distinct from p_prior_usage_credits
     or v_row.enforcement_enabled is distinct from p_enforcement_enabled
     or v_row.effective_at is distinct from p_effective_at
     or v_row.expires_at is distinct from p_expires_at then
    raise exception 'AI entitlement snapshot idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version, 'month', v_row.month,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_get_ai_entitlement_snapshot(p_tenant_id uuid, p_month text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_ai_entitlement_snapshots%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and month = p_month
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  order by effective_at desc, created_at desc
  limit 1;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('source', 'durable', 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_versioned(
  p_tenant_id uuid,
  p_snapshot_id uuid,
  p_plan_id text,
  p_plan_version text,
  p_month text,
  p_task text,
  p_generation_id text,
  p_actor_id text,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_ai_entitlement_snapshots%rowtype;
  v_existing public.ai_credit_reservations%rowtype;
  v_result jsonb;
  v_updated integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_snapshot_id is null or p_month is null
     or p_plan_id is null or length(btrim(p_plan_id)) not between 1 and 64
     or p_plan_version is null or length(btrim(p_plan_version)) not between 1 and 128
     or p_generation_id is null or p_generation_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds is null or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated <> 1 then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if exists (select 1 from unnest(v_refs) as refs(subject_ref) where subject_ref is null)
     or v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id
       or v_refund.reason is distinct from btrim(p_reason)
       or v_refund.actor_id is distinct from btrim(p_actor_id) then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(credits_used)::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';

     or p_plan_id is null or length(btrim(p_plan_id)) not between 1 and 64
     or p_plan_version is null or length(btrim(p_plan_version)) not between 1 and 128
     or (p_included_credits is not null and p_included_credits not between 0 and 1000000)
     or p_prior_usage_credits is null or p_prior_usage_credits not between 0 and 1000000
     or p_enforcement_enabled is null or p_effective_at is null
     or (p_expires_at is not null and p_expires_at <= p_effective_at)
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160 then
    raise exception 'Invalid AI entitlement snapshot arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  insert into public.recruitos_ai_entitlement_snapshots
    (tenant_id, month, plan_id, plan_version, included_credits, prior_usage_credits,
     enforcement_enabled, effective_at, expires_at, created_by, idempotency_key)
  values
    (p_tenant_id, p_month, btrim(p_plan_id), btrim(p_plan_version), p_included_credits,
     p_prior_usage_credits, p_enforcement_enabled, p_effective_at, p_expires_at,
     btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.plan_id is distinct from btrim(p_plan_id)
     or v_row.plan_version is distinct from btrim(p_plan_version)
     or v_row.month is distinct from p_month
     or v_row.included_credits is distinct from p_included_credits
     or v_row.prior_usage_credits is distinct from p_prior_usage_credits
     or v_row.enforcement_enabled is distinct from p_enforcement_enabled
     or v_row.effective_at is distinct from p_effective_at
     or v_row.expires_at is distinct from p_expires_at then
    raise exception 'AI entitlement snapshot idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version, 'month', v_row.month,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_get_ai_entitlement_snapshot(p_tenant_id uuid, p_month text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_ai_entitlement_snapshots%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'Invalid AI entitlement lookup'; end if;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and month = p_month
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  order by effective_at desc, created_at desc
  limit 1;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('source', 'durable', 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_versioned(
  p_tenant_id uuid,
  p_snapshot_id uuid,
  p_plan_id text,
  p_plan_version text,
  p_month text,
  p_task text,
  p_generation_id text,
  p_actor_id text,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_ai_entitlement_snapshots%rowtype;
  v_existing public.ai_credit_reservations%rowtype;
  v_result jsonb;
  v_updated integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_snapshot_id is null or p_month is null
     or p_plan_id is null or p_plan_version is null or p_generation_id is null
     or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated = 0 and not found then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~ '^[0-9a-fA-F-]{36}$'
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';
 then raise exception 'Invalid AI entitlement lookup'; end if;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and month = p_month
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  order by effective_at desc, created_at desc
  limit 1;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('source', 'durable', 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_versioned(
  p_tenant_id uuid,
  p_snapshot_id uuid,
  p_plan_id text,
  p_plan_version text,
  p_month text,
  p_task text,
  p_generation_id text,
  p_actor_id text,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_ai_entitlement_snapshots%rowtype;
  v_existing public.ai_credit_reservations%rowtype;
  v_result jsonb;
  v_updated integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_snapshot_id is null or p_month is null
     or p_plan_id is null or p_plan_version is null or p_generation_id is null
     or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated = 0 and not found then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~ '^[0-9a-fA-F-]{36}$'
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';

     or p_plan_id is null or length(btrim(p_plan_id)) not between 1 and 64
     or p_plan_version is null or length(btrim(p_plan_version)) not between 1 and 128
     or (p_included_credits is not null and p_included_credits not between 0 and 1000000)
     or p_prior_usage_credits is null or p_prior_usage_credits not between 0 and 1000000
     or p_enforcement_enabled is null or p_effective_at is null
     or (p_expires_at is not null and p_expires_at <= p_effective_at)
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160 then
    raise exception 'Invalid AI entitlement snapshot arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  insert into public.recruitos_ai_entitlement_snapshots
    (tenant_id, month, plan_id, plan_version, included_credits, prior_usage_credits,
     enforcement_enabled, effective_at, expires_at, created_by, idempotency_key)
  values
    (p_tenant_id, p_month, btrim(p_plan_id), btrim(p_plan_version), p_included_credits,
     p_prior_usage_credits, p_enforcement_enabled, p_effective_at, p_expires_at,
     btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.plan_id is distinct from btrim(p_plan_id)
     or v_row.plan_version is distinct from btrim(p_plan_version)
     or v_row.month is distinct from p_month
     or v_row.included_credits is distinct from p_included_credits
     or v_row.prior_usage_credits is distinct from p_prior_usage_credits
     or v_row.enforcement_enabled is distinct from p_enforcement_enabled
     or v_row.effective_at is distinct from p_effective_at
     or v_row.expires_at is distinct from p_expires_at then
    raise exception 'AI entitlement snapshot idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version, 'month', v_row.month,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_get_ai_entitlement_snapshot(p_tenant_id uuid, p_month text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_ai_entitlement_snapshots%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'Invalid AI entitlement lookup'; end if;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and month = p_month
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  order by effective_at desc, created_at desc
  limit 1;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('source', 'durable', 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_versioned(
  p_tenant_id uuid,
  p_snapshot_id uuid,
  p_plan_id text,
  p_plan_version text,
  p_month text,
  p_task text,
  p_generation_id text,
  p_actor_id text,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_ai_entitlement_snapshots%rowtype;
  v_existing public.ai_credit_reservations%rowtype;
  v_result jsonb;
  v_updated integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_snapshot_id is null or p_month is null
     or p_plan_id is null or p_plan_version is null or p_generation_id is null
     or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated = 0 and not found then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~ '^[0-9a-fA-F-]{36}$'
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';

     or p_task is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated = 0 and not found then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~ '^[0-9a-fA-F-]{36}$'
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';

     or p_plan_id is null or length(btrim(p_plan_id)) not between 1 and 64
     or p_plan_version is null or length(btrim(p_plan_version)) not between 1 and 128
     or (p_included_credits is not null and p_included_credits not between 0 and 1000000)
     or p_prior_usage_credits is null or p_prior_usage_credits not between 0 and 1000000
     or p_enforcement_enabled is null or p_effective_at is null
     or (p_expires_at is not null and p_expires_at <= p_effective_at)
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160 then
    raise exception 'Invalid AI entitlement snapshot arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  insert into public.recruitos_ai_entitlement_snapshots
    (tenant_id, month, plan_id, plan_version, included_credits, prior_usage_credits,
     enforcement_enabled, effective_at, expires_at, created_by, idempotency_key)
  values
    (p_tenant_id, p_month, btrim(p_plan_id), btrim(p_plan_version), p_included_credits,
     p_prior_usage_credits, p_enforcement_enabled, p_effective_at, p_expires_at,
     btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.plan_id is distinct from btrim(p_plan_id)
     or v_row.plan_version is distinct from btrim(p_plan_version)
     or v_row.month is distinct from p_month
     or v_row.included_credits is distinct from p_included_credits
     or v_row.prior_usage_credits is distinct from p_prior_usage_credits
     or v_row.enforcement_enabled is distinct from p_enforcement_enabled
     or v_row.effective_at is distinct from p_effective_at
     or v_row.expires_at is distinct from p_expires_at then
    raise exception 'AI entitlement snapshot idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version, 'month', v_row.month,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_get_ai_entitlement_snapshot(p_tenant_id uuid, p_month text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_ai_entitlement_snapshots%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'Invalid AI entitlement lookup'; end if;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and month = p_month
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  order by effective_at desc, created_at desc
  limit 1;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('source', 'durable', 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_versioned(
  p_tenant_id uuid,
  p_snapshot_id uuid,
  p_plan_id text,
  p_plan_version text,
  p_month text,
  p_task text,
  p_generation_id text,
  p_actor_id text,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_ai_entitlement_snapshots%rowtype;
  v_existing public.ai_credit_reservations%rowtype;
  v_result jsonb;
  v_updated integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_snapshot_id is null or p_month is null
     or p_plan_id is null or p_plan_version is null or p_generation_id is null
     or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated = 0 and not found then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~ '^[0-9a-fA-F-]{36}$'
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';
 then raise exception 'Invalid AI entitlement lookup'; end if;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and month = p_month
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  order by effective_at desc, created_at desc
  limit 1;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('source', 'durable', 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_versioned(
  p_tenant_id uuid,
  p_snapshot_id uuid,
  p_plan_id text,
  p_plan_version text,
  p_month text,
  p_task text,
  p_generation_id text,
  p_actor_id text,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_ai_entitlement_snapshots%rowtype;
  v_existing public.ai_credit_reservations%rowtype;
  v_result jsonb;
  v_updated integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_snapshot_id is null or p_month is null
     or p_plan_id is null or p_plan_version is null or p_generation_id is null
     or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated = 0 and not found then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~ '^[0-9a-fA-F-]{36}$'
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';

     or p_plan_id is null or length(btrim(p_plan_id)) not between 1 and 64
     or p_plan_version is null or length(btrim(p_plan_version)) not between 1 and 128
     or (p_included_credits is not null and p_included_credits not between 0 and 1000000)
     or p_prior_usage_credits is null or p_prior_usage_credits not between 0 and 1000000
     or p_enforcement_enabled is null or p_effective_at is null
     or (p_expires_at is not null and p_expires_at <= p_effective_at)
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160 then
    raise exception 'Invalid AI entitlement snapshot arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  insert into public.recruitos_ai_entitlement_snapshots
    (tenant_id, month, plan_id, plan_version, included_credits, prior_usage_credits,
     enforcement_enabled, effective_at, expires_at, created_by, idempotency_key)
  values
    (p_tenant_id, p_month, btrim(p_plan_id), btrim(p_plan_version), p_included_credits,
     p_prior_usage_credits, p_enforcement_enabled, p_effective_at, p_expires_at,
     btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.plan_id is distinct from btrim(p_plan_id)
     or v_row.plan_version is distinct from btrim(p_plan_version)
     or v_row.month is distinct from p_month
     or v_row.included_credits is distinct from p_included_credits
     or v_row.prior_usage_credits is distinct from p_prior_usage_credits
     or v_row.enforcement_enabled is distinct from p_enforcement_enabled
     or v_row.effective_at is distinct from p_effective_at
     or v_row.expires_at is distinct from p_expires_at then
    raise exception 'AI entitlement snapshot idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version, 'month', v_row.month,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_get_ai_entitlement_snapshot(p_tenant_id uuid, p_month text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_ai_entitlement_snapshots%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'Invalid AI entitlement lookup'; end if;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and month = p_month
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  order by effective_at desc, created_at desc
  limit 1;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('source', 'durable', 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_versioned(
  p_tenant_id uuid,
  p_snapshot_id uuid,
  p_plan_id text,
  p_plan_version text,
  p_month text,
  p_task text,
  p_generation_id text,
  p_actor_id text,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_ai_entitlement_snapshots%rowtype;
  v_existing public.ai_credit_reservations%rowtype;
  v_result jsonb;
  v_updated integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_snapshot_id is null or p_month is null
     or p_plan_id is null or p_plan_version is null or p_generation_id is null
     or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated = 0 and not found then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~ '^[0-9a-fA-F-]{36}$'
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';

     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';

     or p_plan_id is null or length(btrim(p_plan_id)) not between 1 and 64
     or p_plan_version is null or length(btrim(p_plan_version)) not between 1 and 128
     or (p_included_credits is not null and p_included_credits not between 0 and 1000000)
     or p_prior_usage_credits is null or p_prior_usage_credits not between 0 and 1000000
     or p_enforcement_enabled is null or p_effective_at is null
     or (p_expires_at is not null and p_expires_at <= p_effective_at)
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160 then
    raise exception 'Invalid AI entitlement snapshot arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  insert into public.recruitos_ai_entitlement_snapshots
    (tenant_id, month, plan_id, plan_version, included_credits, prior_usage_credits,
     enforcement_enabled, effective_at, expires_at, created_by, idempotency_key)
  values
    (p_tenant_id, p_month, btrim(p_plan_id), btrim(p_plan_version), p_included_credits,
     p_prior_usage_credits, p_enforcement_enabled, p_effective_at, p_expires_at,
     btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.plan_id is distinct from btrim(p_plan_id)
     or v_row.plan_version is distinct from btrim(p_plan_version)
     or v_row.month is distinct from p_month
     or v_row.included_credits is distinct from p_included_credits
     or v_row.prior_usage_credits is distinct from p_prior_usage_credits
     or v_row.enforcement_enabled is distinct from p_enforcement_enabled
     or v_row.effective_at is distinct from p_effective_at
     or v_row.expires_at is distinct from p_expires_at then
    raise exception 'AI entitlement snapshot idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version, 'month', v_row.month,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_get_ai_entitlement_snapshot(p_tenant_id uuid, p_month text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_ai_entitlement_snapshots%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'Invalid AI entitlement lookup'; end if;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and month = p_month
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  order by effective_at desc, created_at desc
  limit 1;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('source', 'durable', 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_versioned(
  p_tenant_id uuid,
  p_snapshot_id uuid,
  p_plan_id text,
  p_plan_version text,
  p_month text,
  p_task text,
  p_generation_id text,
  p_actor_id text,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_ai_entitlement_snapshots%rowtype;
  v_existing public.ai_credit_reservations%rowtype;
  v_result jsonb;
  v_updated integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_snapshot_id is null or p_month is null
     or p_plan_id is null or p_plan_version is null or p_generation_id is null
     or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated = 0 and not found then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~ '^[0-9a-fA-F-]{36}$'
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';
 then raise exception 'Invalid AI entitlement lookup'; end if;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and month = p_month
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  order by effective_at desc, created_at desc
  limit 1;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('source', 'durable', 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_versioned(
  p_tenant_id uuid,
  p_snapshot_id uuid,
  p_plan_id text,
  p_plan_version text,
  p_month text,
  p_task text,
  p_generation_id text,
  p_actor_id text,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_ai_entitlement_snapshots%rowtype;
  v_existing public.ai_credit_reservations%rowtype;
  v_result jsonb;
  v_updated integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_snapshot_id is null or p_month is null
     or p_plan_id is null or p_plan_version is null or p_generation_id is null
     or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated = 0 and not found then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~ '^[0-9a-fA-F-]{36}$'
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';

     or p_plan_id is null or length(btrim(p_plan_id)) not between 1 and 64
     or p_plan_version is null or length(btrim(p_plan_version)) not between 1 and 128
     or (p_included_credits is not null and p_included_credits not between 0 and 1000000)
     or p_prior_usage_credits is null or p_prior_usage_credits not between 0 and 1000000
     or p_enforcement_enabled is null or p_effective_at is null
     or (p_expires_at is not null and p_expires_at <= p_effective_at)
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160 then
    raise exception 'Invalid AI entitlement snapshot arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  insert into public.recruitos_ai_entitlement_snapshots
    (tenant_id, month, plan_id, plan_version, included_credits, prior_usage_credits,
     enforcement_enabled, effective_at, expires_at, created_by, idempotency_key)
  values
    (p_tenant_id, p_month, btrim(p_plan_id), btrim(p_plan_version), p_included_credits,
     p_prior_usage_credits, p_enforcement_enabled, p_effective_at, p_expires_at,
     btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.plan_id is distinct from btrim(p_plan_id)
     or v_row.plan_version is distinct from btrim(p_plan_version)
     or v_row.month is distinct from p_month
     or v_row.included_credits is distinct from p_included_credits
     or v_row.prior_usage_credits is distinct from p_prior_usage_credits
     or v_row.enforcement_enabled is distinct from p_enforcement_enabled
     or v_row.effective_at is distinct from p_effective_at
     or v_row.expires_at is distinct from p_expires_at then
    raise exception 'AI entitlement snapshot idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version, 'month', v_row.month,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_get_ai_entitlement_snapshot(p_tenant_id uuid, p_month text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_ai_entitlement_snapshots%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'Invalid AI entitlement lookup'; end if;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and month = p_month
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  order by effective_at desc, created_at desc
  limit 1;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('source', 'durable', 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_versioned(
  p_tenant_id uuid,
  p_snapshot_id uuid,
  p_plan_id text,
  p_plan_version text,
  p_month text,
  p_task text,
  p_generation_id text,
  p_actor_id text,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_ai_entitlement_snapshots%rowtype;
  v_existing public.ai_credit_reservations%rowtype;
  v_result jsonb;
  v_updated integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_snapshot_id is null or p_month is null
     or p_plan_id is null or p_plan_version is null or p_generation_id is null
     or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated = 0 and not found then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~ '^[0-9a-fA-F-]{36}$'
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';

     or p_task is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated = 0 and not found then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~ '^[0-9a-fA-F-]{36}$'
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';

     or p_plan_id is null or length(btrim(p_plan_id)) not between 1 and 64
     or p_plan_version is null or length(btrim(p_plan_version)) not between 1 and 128
     or (p_included_credits is not null and p_included_credits not between 0 and 1000000)
     or p_prior_usage_credits is null or p_prior_usage_credits not between 0 and 1000000
     or p_enforcement_enabled is null or p_effective_at is null
     or (p_expires_at is not null and p_expires_at <= p_effective_at)
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160 then
    raise exception 'Invalid AI entitlement snapshot arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  insert into public.recruitos_ai_entitlement_snapshots
    (tenant_id, month, plan_id, plan_version, included_credits, prior_usage_credits,
     enforcement_enabled, effective_at, expires_at, created_by, idempotency_key)
  values
    (p_tenant_id, p_month, btrim(p_plan_id), btrim(p_plan_version), p_included_credits,
     p_prior_usage_credits, p_enforcement_enabled, p_effective_at, p_expires_at,
     btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.plan_id is distinct from btrim(p_plan_id)
     or v_row.plan_version is distinct from btrim(p_plan_version)
     or v_row.month is distinct from p_month
     or v_row.included_credits is distinct from p_included_credits
     or v_row.prior_usage_credits is distinct from p_prior_usage_credits
     or v_row.enforcement_enabled is distinct from p_enforcement_enabled
     or v_row.effective_at is distinct from p_effective_at
     or v_row.expires_at is distinct from p_expires_at then
    raise exception 'AI entitlement snapshot idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version, 'month', v_row.month,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_get_ai_entitlement_snapshot(p_tenant_id uuid, p_month text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_ai_entitlement_snapshots%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'Invalid AI entitlement lookup'; end if;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and month = p_month
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  order by effective_at desc, created_at desc
  limit 1;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('source', 'durable', 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_versioned(
  p_tenant_id uuid,
  p_snapshot_id uuid,
  p_plan_id text,
  p_plan_version text,
  p_month text,
  p_task text,
  p_generation_id text,
  p_actor_id text,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_ai_entitlement_snapshots%rowtype;
  v_existing public.ai_credit_reservations%rowtype;
  v_result jsonb;
  v_updated integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_snapshot_id is null or p_month is null
     or p_plan_id is null or p_plan_version is null or p_generation_id is null
     or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated = 0 and not found then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~ '^[0-9a-fA-F-]{36}$'
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';
 then raise exception 'Invalid AI entitlement lookup'; end if;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and month = p_month
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  order by effective_at desc, created_at desc
  limit 1;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('source', 'durable', 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_versioned(
  p_tenant_id uuid,
  p_snapshot_id uuid,
  p_plan_id text,
  p_plan_version text,
  p_month text,
  p_task text,
  p_generation_id text,
  p_actor_id text,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_ai_entitlement_snapshots%rowtype;
  v_existing public.ai_credit_reservations%rowtype;
  v_result jsonb;
  v_updated integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_snapshot_id is null or p_month is null
     or p_plan_id is null or p_plan_version is null or p_generation_id is null
     or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated = 0 and not found then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~ '^[0-9a-fA-F-]{36}$'
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';

     or p_plan_id is null or length(btrim(p_plan_id)) not between 1 and 64
     or p_plan_version is null or length(btrim(p_plan_version)) not between 1 and 128
     or (p_included_credits is not null and p_included_credits not between 0 and 1000000)
     or p_prior_usage_credits is null or p_prior_usage_credits not between 0 and 1000000
     or p_enforcement_enabled is null or p_effective_at is null
     or (p_expires_at is not null and p_expires_at <= p_effective_at)
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160 then
    raise exception 'Invalid AI entitlement snapshot arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  insert into public.recruitos_ai_entitlement_snapshots
    (tenant_id, month, plan_id, plan_version, included_credits, prior_usage_credits,
     enforcement_enabled, effective_at, expires_at, created_by, idempotency_key)
  values
    (p_tenant_id, p_month, btrim(p_plan_id), btrim(p_plan_version), p_included_credits,
     p_prior_usage_credits, p_enforcement_enabled, p_effective_at, p_expires_at,
     btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.plan_id is distinct from btrim(p_plan_id)
     or v_row.plan_version is distinct from btrim(p_plan_version)
     or v_row.month is distinct from p_month
     or v_row.included_credits is distinct from p_included_credits
     or v_row.prior_usage_credits is distinct from p_prior_usage_credits
     or v_row.enforcement_enabled is distinct from p_enforcement_enabled
     or v_row.effective_at is distinct from p_effective_at
     or v_row.expires_at is distinct from p_expires_at then
    raise exception 'AI entitlement snapshot idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version, 'month', v_row.month,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_get_ai_entitlement_snapshot(p_tenant_id uuid, p_month text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_ai_entitlement_snapshots%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'Invalid AI entitlement lookup'; end if;
  select * into v_row from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and month = p_month
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  order by effective_at desc, created_at desc
  limit 1;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('source', 'durable', 'snapshotId', v_row.id,
    'planId', v_row.plan_id, 'planVersion', v_row.plan_version,
    'includedCredits', v_row.included_credits, 'priorUsageCredits', v_row.prior_usage_credits,
    'enforcementEnabled', v_row.enforcement_enabled, 'effectiveAt', v_row.effective_at);
end;
$function$;

create or replace function public.recruitos_ai_credit_reserve_versioned(
  p_tenant_id uuid,
  p_snapshot_id uuid,
  p_plan_id text,
  p_plan_version text,
  p_month text,
  p_task text,
  p_generation_id text,
  p_actor_id text,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_snapshot public.recruitos_ai_entitlement_snapshots%rowtype;
  v_existing public.ai_credit_reservations%rowtype;
  v_result jsonb;
  v_updated integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_snapshot_id is null or p_month is null
     or p_plan_id is null or p_plan_version is null or p_generation_id is null
     or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id <> btrim(p_generation_id) or length(p_generation_id) not between 1 and 128
     or p_actor_id is null or length(p_actor_id) not between 1 and 128
     or p_ttl_seconds not between 60 and 1800 then
    raise exception 'Invalid versioned AI reservation arguments' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_snapshot from public.recruitos_ai_entitlement_snapshots
  where tenant_id = p_tenant_id and id = p_snapshot_id
    and month = p_month and plan_id = p_plan_id and plan_version = p_plan_version
    and effective_at <= statement_timestamp()
    and (expires_at is null or expires_at > statement_timestamp())
  for share;
  if not found then raise exception 'AI entitlement snapshot is stale or belongs to another tenant' using errcode = '23514'; end if;

  select * into v_existing from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;
  if found and (v_existing.entitlement_snapshot_id is distinct from p_snapshot_id
    or v_existing.plan_id is distinct from p_plan_id or v_existing.plan_version is distinct from p_plan_version) then
    raise exception 'AI generation idempotency key conflicts with its entitlement snapshot' using errcode = '23514';
  end if;

  v_result := public.recruitos_ai_credit_reserve(
    p_tenant_id, p_month, p_task, p_generation_id,
    v_snapshot.included_credits, v_snapshot.prior_usage_credits,
    v_snapshot.enforcement_enabled, p_actor_id, p_ttl_seconds
  );
  if coalesce((v_result ->> 'allowed')::boolean, false) then
    update public.ai_credit_reservations
    set entitlement_snapshot_id = p_snapshot_id, plan_id = p_plan_id, plan_version = p_plan_version
    where tenant_id = p_tenant_id and generation_id = p_generation_id
      and status = 'reserved' and entitlement_snapshot_id is null;
    get diagnostics v_updated = row_count;
    if v_updated = 0 and not found then
      raise exception 'AI reservation could not bind its entitlement snapshot' using errcode = '23514';
    end if;
    v_result := v_result || pg_catalog.jsonb_build_object(
      'entitlementSnapshotId', p_snapshot_id, 'planId', p_plan_id, 'planVersion', p_plan_version
    );
  end if;
  return v_result;
end;
$function$;

create or replace function public.recruitos_record_external_ai_consent_event(
  p_tenant_id uuid,
  p_subject_ref uuid,
  p_event_type text,
  p_source_event_id text,
  p_evidence_reference text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_row public.recruitos_external_ai_consent_events%rowtype; v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_subject_ref is null or p_event_type not in ('granted', 'withdrawn')
     or p_source_event_id is null or length(btrim(p_source_event_id)) not between 1 and 160
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 160
     or (p_event_type = 'granted' and (p_evidence_reference is null or length(btrim(p_evidence_reference)) not between 1 and 160)) then
    raise exception 'Invalid external AI consent event' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-consent:' || p_tenant_id::text || ':' || p_subject_ref::text, 0));
  insert into public.recruitos_external_ai_consent_events
    (tenant_id, subject_ref, purpose, event_type, source_event_id, evidence_reference, actor_id, idempotency_key)
  values
    (p_tenant_id, p_subject_ref, 'external_ai_processing', p_event_type, btrim(p_source_event_id),
     nullif(btrim(coalesce(p_evidence_reference, '')), ''), btrim(p_actor_id), btrim(p_idempotency_key))
  on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_row from public.recruitos_external_ai_consent_events
  where tenant_id = p_tenant_id and idempotency_key = btrim(p_idempotency_key);
  if v_row.subject_ref is distinct from p_subject_ref or v_row.event_type is distinct from p_event_type
     or v_row.source_event_id is distinct from btrim(p_source_event_id)
     or v_row.evidence_reference is distinct from nullif(btrim(coalesce(p_evidence_reference, '')), '') then
    raise exception 'External AI consent idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('duplicate', v_inserted = 0, 'eventId', v_row.id);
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
  v_allowed boolean := true;
  v_reason text := null;
  v_event public.recruitos_ai_processing_audit_events%rowtype;
  v_inserted integer := 0;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_ref_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_generation_id is null or p_task not in ('match', 'jd', 'cv', 'email')
     or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
     or cardinality(v_refs) > 50 then
    raise exception 'Invalid external AI authorization request' using errcode = '22023';
  end if;
  select count(*) into v_ref_count from unnest(v_refs) as refs(subject_ref);
  if v_ref_count <> (select count(distinct ref) from unnest(v_refs) as refs(ref)) then
    raise exception 'Duplicate external AI subject reference' using errcode = '22023';
  end if;

  select count(*) into v_ref_count
  from unnest(v_refs) as refs(subject_ref)
  where not exists (
    select 1 from (
      select distinct on (subject_ref) subject_ref, event_type, evidence_reference
      from public.recruitos_external_ai_consent_events
      where tenant_id = p_tenant_id and purpose = p_purpose
      order by subject_ref, created_at desc, id desc
    ) latest
    where latest.subject_ref = refs.subject_ref
      and latest.event_type = 'granted'
      and latest.evidence_reference is not null
  );
  if v_ref_count > 0 then v_allowed := false; v_reason := 'EXTERNAL_AI_CONSENT_REQUIRED'; end if;

  insert into public.recruitos_ai_processing_audit_events
    (tenant_id, generation_id, actor_id, task, provider, purpose, subject_refs, allowed, denial_reason, idempotency_key)
  values
    (p_tenant_id, p_generation_id, btrim(p_actor_id), p_task, p_provider, p_purpose,
     v_refs, v_allowed, v_reason, 'ai-processing:' || p_generation_id::text)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  get diagnostics v_inserted = row_count;
  select * into v_event from public.recruitos_ai_processing_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id and purpose = p_purpose;
  if v_event.actor_id is distinct from btrim(p_actor_id) or v_event.task is distinct from p_task
     or v_event.provider is distinct from p_provider or v_event.subject_refs is distinct from v_refs then
    raise exception 'External AI processing audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', v_event.allowed, 'auditReference', v_event.id,
    'reason', v_event.denial_reason, 'duplicate', v_inserted = 0);
end;
$function$;

create or replace function public.recruitos_ai_credit_refund_generation(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reservation public.ai_credit_reservations%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_audit public.recruitos_ai_credit_refund_audit_events%rowtype;
  v_inserted integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_generation_id is null or p_generation_id !~ '^[0-9a-fA-F-]{36}$'
     or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300
     or p_idempotency_key is distinct from 'ai-generation-refund:' || p_generation_id then
    raise exception 'Invalid AI generation refund request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-credit-ledger:' || p_tenant_id::text, 0));
  select * into v_reservation from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id for update;
  if not found or v_reservation.status <> 'committed' then
    raise exception 'Only a committed AI generation can be refunded' using errcode = '23514';
  end if;
  select * into v_usage from public.ai_credit_ledger
  where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
  if not found or v_usage.entry_type <> 'usage' or v_usage.credits_delta <> -v_reservation.credits
     or v_usage.reference_id is distinct from p_generation_id then
    raise exception 'Committed AI usage ledger entry is inconsistent' using errcode = '23514';
  end if;

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
     reference_id, reason, actor_id, expires_at, entitlement_snapshot_id, plan_id, plan_version)
  values
    (p_tenant_id, 'refund', v_usage.bucket, v_reservation.credits, v_usage.month,
     v_usage.task, p_idempotency_key, p_generation_id, btrim(p_reason), btrim(p_actor_id),
     v_usage.expires_at, v_reservation.entitlement_snapshot_id, v_reservation.plan_id, v_reservation.plan_version)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_refund;
  get diagnostics v_inserted = row_count;
  if v_refund.id is null then
    select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if v_refund.entry_type <> 'refund' or v_refund.bucket <> v_usage.bucket
       or v_refund.credits_delta <> v_reservation.credits or v_refund.reference_id <> p_generation_id then
      raise exception 'AI generation refund idempotency conflict' using errcode = '23514';
    end if;
  end if;

  insert into public.recruitos_ai_credit_refund_audit_events
    (tenant_id, generation_id, ledger_entry_id, actor_id, reason, idempotency_key)
  values (p_tenant_id, p_generation_id, v_refund.id, btrim(p_actor_id), btrim(p_reason), p_idempotency_key)
  on conflict (tenant_id, generation_id) do nothing;
  select * into v_audit from public.recruitos_ai_credit_refund_audit_events
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if v_audit.ledger_entry_id is distinct from v_refund.id
     or v_audit.actor_id is distinct from btrim(p_actor_id)
     or v_audit.reason is distinct from btrim(p_reason) then
    raise exception 'AI generation refund audit idempotency conflict' using errcode = '23514';
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'duplicate', v_inserted = 0, 'entry', pg_catalog.to_jsonb(v_refund));
end;
$function$;

create or replace function public.recruitos_list_ai_credit_ledger(p_tenant_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare v_entries jsonb; v_summary jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role is required'; end if;
  if p_tenant_id is null or p_limit not between 1 and 100 then raise exception 'Invalid AI ledger page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.created_at desc, rows.id desc), '[]'::jsonb)
  into v_entries
  from (
    select id, tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
      reference_id, reason, actor_id, created_at, expires_at, entitlement_snapshot_id, plan_id, plan_version
    from public.ai_credit_ledger where tenant_id = p_tenant_id
    order by created_at desc, id desc limit p_limit
  ) rows;
  select jsonb_build_object(
    'balanceByBucket', jsonb_build_object(
      'included', coalesce(sum(credits_delta) filter (where bucket = 'included'), 0),
      'purchased', coalesce(sum(credits_delta) filter (where bucket = 'purchased'), 0),
      'admin', coalesce(sum(credits_delta) filter (where bucket = 'admin'), 0),
      'unmetered', coalesce(sum(credits_delta) filter (where bucket = 'unmetered'), 0)
    ),
    'usageByMonth', coalesce((
      select jsonb_object_agg(month_key, usage_json)
      from (
        select month as month_key, jsonb_build_object(
          'creditsUsed', sum(abs(credits_delta))::integer,
          'byTask', jsonb_object_agg(task_key, task_credits),
          'updatedAt', max(created_at)
        ) as usage_json
        from (
          select month, coalesce(task, 'other') as task_key,
            sum(abs(credits_delta))::integer as task_credits,
            sum(abs(credits_delta))::integer as credits_used,
            max(created_at) as created_at
          from public.ai_credit_ledger
          where tenant_id = p_tenant_id and entry_type = 'usage'
            and (expires_at is null or expires_at > statement_timestamp())
          group by month, coalesce(task, 'other')
        ) task_rows
        group by month
      ) month_rows
    ), '{}'::jsonb)
  ) into v_summary
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and (expires_at is null or expires_at > statement_timestamp());
  return jsonb_build_object('entries', v_entries, 'summary', v_summary, 'totalEntries',
    (select count(*) from public.ai_credit_ledger where tenant_id = p_tenant_id));
end;
$function$;

-- Service-role-only RPC surface. Browser roles have no direct table access.
revoke all on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) from public, anon, authenticated;
revoke all on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_list_ai_credit_ledger(uuid,integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_ai_entitlement_snapshot(uuid,text,text,text,integer,integer,boolean,timestamptz,timestamptz,text,text) to service_role;
grant execute on function public.recruitos_get_ai_entitlement_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.recruitos_record_external_ai_consent_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;
grant execute on function public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text) to service_role;
grant execute on function public.recruitos_list_ai_credit_ledger(uuid,integer) to service_role;

comment on table public.recruitos_ai_entitlement_snapshots is
  'Immutable tenant-scoped monthly plan-version snapshots used by Worker AI reservation; no browser access.';
comment on table public.recruitos_external_ai_consent_events is
  'Append-only explicit external-AI consent grants and withdrawals. Missing or withdrawn evidence denies provider processing.';
comment on table public.recruitos_ai_processing_audit_events is
  'Metadata-only append-only audit of Gemini external-AI authorization; prompt and document contents are never stored.';
