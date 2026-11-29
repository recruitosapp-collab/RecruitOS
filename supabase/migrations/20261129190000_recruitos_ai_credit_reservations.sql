-- RecruitOS durable AI credit reservations.
-- Draft only: validate in a disposable non-production PostgreSQL/Supabase database.
-- Reservations and ledger settlement share the existing tenant advisory-lock namespace,
-- so a credit cannot be reserved twice across API instances.
create unique index if not exists ai_credit_ledger_tenant_id_uidx
  on public.ai_credit_ledger (tenant_id, id);

create table if not exists public.ai_credit_reservations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete cascade,
  generation_id text not null check (length(btrim(generation_id)) between 1 and 128),
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  task text not null check (task in ('match', 'jd', 'cv', 'email')),
  actor_id text,
  bucket text not null check (bucket in ('included', 'unmetered')),
  credits integer not null default 1 check (credits = 1),
  status text not null default 'reserved'
    check (status in ('reserved', 'committed', 'released', 'expired')),
  expires_at timestamptz not null,
  credit_expires_at timestamptz,
  ledger_entry_id uuid,
  created_at timestamptz not null default statement_timestamp(),
  settled_at timestamptz,
  unique (tenant_id, generation_id),
  unique (tenant_id, id),
  foreign key (tenant_id, ledger_entry_id)
    references public.ai_credit_ledger (tenant_id, id),
  check (
    (status = 'reserved' and settled_at is null and ledger_entry_id is null)
    or (status = 'committed' and settled_at is not null and ledger_entry_id is not null)
    or (status in ('released', 'expired') and settled_at is not null and ledger_entry_id is null)
  )
);

create index if not exists ai_credit_reservations_active_idx
  on public.ai_credit_reservations (tenant_id, status, expires_at)
  where status = 'reserved';

alter table public.ai_credit_reservations enable row level security;
alter table public.ai_credit_reservations force row level security;
revoke all on table public.ai_credit_reservations from public, anon, authenticated;
grant select, insert, update on table public.ai_credit_reservations to service_role;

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
  if old.status <> 'reserved' or new.status not in ('committed', 'released', 'expired') then
    raise exception 'AI credit reservation transition is invalid' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.recruitos_guard_ai_credit_reservation_update()
  from public, anon, authenticated, service_role;

drop trigger if exists ai_credit_reservation_update_guard on public.ai_credit_reservations;
create trigger ai_credit_reservation_update_guard
before update on public.ai_credit_reservations
for each row execute function public.recruitos_guard_ai_credit_reservation_update();

create or replace function public.recruitos_ai_credit_reserve(
  p_tenant_id uuid,
  p_month text,
  p_task text,
  p_generation_id text,
  p_included_credits integer,
  p_prior_usage_credits integer default 0,
  p_enforcement_enabled boolean default false,
  p_actor_id text default null,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_grant_key text := 'included-grant:' || p_month;
  v_usage_key text := 'ai-generation:' || p_generation_id;
  v_grant_expires timestamptz;
  v_included_balance integer := 0;
  v_reserved integer := 0;
  v_available integer := 0;
  v_included_legacy integer := 0;
  v_legacy_overage integer := 0;
  v_bucket text;
  v_existing public.ai_credit_reservations%rowtype;
  v_ledger_entry public.ai_credit_ledger%rowtype;
  v_existing_grant public.ai_credit_ledger%rowtype;
  v_reservation public.ai_credit_reservations%rowtype;
begin
  if p_tenant_id is null
    or p_month is null
    or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
    or p_month <> to_char(v_now at time zone 'UTC', 'YYYY-MM')
    or p_task is null or p_task not in ('match', 'jd', 'cv', 'email')
    or p_generation_id is null
    or p_generation_id <> btrim(p_generation_id)
    or length(p_generation_id) < 1 or length(p_generation_id) > 128
    or (p_included_credits is not null and (p_included_credits < 0 or p_included_credits > 1000000))
    or p_prior_usage_credits is null or p_prior_usage_credits < 0 or p_prior_usage_credits > 1000000
    or p_enforcement_enabled is null
    or p_ttl_seconds is null or p_ttl_seconds < 60 or p_ttl_seconds > 1800
    or (p_actor_id is not null and length(p_actor_id) > 128) then
    raise exception 'Invalid AI credit reservation arguments' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));

  -- Expire abandoned reservations before calculating available included credits.
  update public.ai_credit_reservations
  set status = 'expired', settled_at = v_now
  where tenant_id = p_tenant_id
    and status = 'reserved'
    and expires_at <= v_now;

  -- A legacy completed generation must not be run again under the same key.
  select * into v_ledger_entry
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and idempotency_key = v_usage_key;
  if found then
    return jsonb_build_object(
      'allowed', false, 'duplicate', true, 'status', 'committed',
      'reason', 'Generation already exists in the AI credit ledger'
    );
  end if;

  select * into v_existing
  from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id;
  if found then
    return jsonb_build_object(
      'allowed', false, 'duplicate', true, 'status', v_existing.status,
      'reservationId', v_existing.id,
      'reason', case
        when v_existing.status = 'reserved' then 'Generation is already in progress'
        when v_existing.status = 'committed' then 'Generation is already settled'
        else 'Generation reservation is terminal; use a new idempotency key'
      end
    );
  end if;

  v_grant_expires := (
    (to_date(p_month || '-01', 'YYYY-MM-DD') + interval '1 month')::timestamp at time zone 'UTC'
  );

  if p_included_credits is not null and p_included_credits > 0 then
    insert into public.ai_credit_ledger
      (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, reason, expires_at)
    values
      (p_tenant_id, 'included_grant', 'included', p_included_credits, p_month,
       v_grant_key, 'Monthly plan included credits', v_grant_expires)
    on conflict (tenant_id, idempotency_key) do nothing;
  end if;

  -- The monthly grant is an entitlement snapshot. Until versioned plan-change
  -- adjustments exist, fail closed if a retry observes a different amount or
  -- if a zero-credit entitlement still has a grant under this month's key.
  select * into v_existing_grant
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and idempotency_key = v_grant_key;

  if found and p_included_credits is not null then
    if p_included_credits = 0
      or v_existing_grant.entry_type is distinct from 'included_grant'
      or v_existing_grant.bucket is distinct from 'included'
      or v_existing_grant.credits_delta is distinct from p_included_credits
      or v_existing_grant.month is distinct from p_month
      or v_existing_grant.expires_at is distinct from v_grant_expires then
      raise exception 'Monthly AI credit grant conflicts with the current entitlement snapshot'
        using errcode = '23514';
    end if;
  end if;

  -- Preserve usage recorded by the legacy monthly meter on first ledger use.
  if p_prior_usage_credits > 0 then
    if p_included_credits is null then
      v_legacy_overage := p_prior_usage_credits;
    else
      v_included_legacy := least(p_prior_usage_credits, p_included_credits);
      v_legacy_overage := greatest(p_prior_usage_credits - p_included_credits, 0);
    end if;
    if v_included_legacy > 0 then
      insert into public.ai_credit_ledger
        (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, task, reason, expires_at)
      values
        (p_tenant_id, 'usage', 'included', -v_included_legacy, p_month,
         'legacy-usage:' || p_month, 'legacy', 'Migrated prior monthly usage', v_grant_expires)
      on conflict (tenant_id, idempotency_key) do nothing;
    end if;
    if v_legacy_overage > 0 then
      insert into public.ai_credit_ledger
        (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, task, reason)
      values
        (p_tenant_id, 'usage', 'unmetered', -v_legacy_overage, p_month,
         'legacy-overage:' || p_month, 'legacy', 'Migrated prior usage beyond included credits')
      on conflict (tenant_id, idempotency_key) do nothing;
    end if;
  end if;

  select coalesce(sum(credits_delta), 0)::integer
  into v_included_balance
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id
    and bucket = 'included'
    and (expires_at is null or expires_at > v_now);

  select coalesce(sum(credits), 0)::integer
  into v_reserved
  from public.ai_credit_reservations
  where tenant_id = p_tenant_id
    and bucket = 'included'
    and status = 'reserved'
    and expires_at > v_now;

  v_available := v_included_balance - v_reserved;

  if p_enforcement_enabled and p_included_credits is not null and v_available < 1 then
    return jsonb_build_object(
      'allowed', false, 'blocked', true, 'duplicate', false,
      'reason', 'AI credits exhausted',
      'check', jsonb_build_object(
        'limit', p_included_credits,
        'used', greatest(p_included_credits - v_included_balance, 0) + v_reserved,
        'remaining', 0
      )
    );
  end if;

  v_bucket := case when v_available >= 1 then 'included' else 'unmetered' end;

  insert into public.ai_credit_reservations
    (tenant_id, generation_id, month, task, actor_id, bucket, credits, status,
     expires_at, credit_expires_at)
  values
    (p_tenant_id, p_generation_id, p_month, p_task, p_actor_id, v_bucket, 1, 'reserved',
     v_now + make_interval(secs => p_ttl_seconds),
     case when v_bucket = 'included' then v_grant_expires else null end)
  returning * into v_reservation;

  return jsonb_build_object(
    'allowed', true, 'duplicate', false, 'status', 'reserved',
    'reservationId', v_reservation.id, 'bucket', v_reservation.bucket,
    'check', jsonb_build_object(
      'limit', p_included_credits,
      'used', case when p_included_credits is null then null else greatest(p_included_credits - v_included_balance, 0) + v_reserved end,
      'remaining', case when p_included_credits is null then null else greatest(v_available - 1, 0) end
    )
  );
end;
$$;

create or replace function public.recruitos_ai_credit_settle_reservation(
  p_tenant_id uuid,
  p_generation_id text,
  p_outcome text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_reservation public.ai_credit_reservations%rowtype;
  v_entry public.ai_credit_ledger%rowtype;
  v_usage_key text := 'ai-generation:' || p_generation_id;
begin
  if p_tenant_id is null
    or p_generation_id is null
    or p_generation_id <> btrim(p_generation_id)
    or length(p_generation_id) < 1 or length(p_generation_id) > 128
    or p_outcome is null or p_outcome not in ('success', 'failure') then
    raise exception 'Invalid AI credit settlement arguments' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));

  select * into v_reservation
  from public.ai_credit_reservations
  where tenant_id = p_tenant_id and generation_id = p_generation_id
  for update;

  if not found then
    raise exception 'AI credit reservation was not found' using errcode = 'P0002';
  end if;

  if v_reservation.status <> 'reserved' then
    if (v_reservation.status = 'committed' and p_outcome = 'success')
      or (v_reservation.status = 'released' and p_outcome = 'failure') then
      select * into v_entry
      from public.ai_credit_ledger
      where tenant_id = p_tenant_id and id = v_reservation.ledger_entry_id;
      return jsonb_build_object(
        'allowed', true, 'duplicate', true, 'status', v_reservation.status,
        'entry', case when v_entry.id is null then null else to_jsonb(v_entry) end
      );
    end if;
    return jsonb_build_object(
      'allowed', false, 'duplicate', true, 'status', v_reservation.status,
      'reason', 'AI credit reservation already reached a different terminal state'
    );
  end if;

  if v_reservation.expires_at <= v_now then
    update public.ai_credit_reservations
    set status = 'expired', settled_at = v_now
    where id = v_reservation.id and tenant_id = p_tenant_id;
    return jsonb_build_object('allowed', false, 'duplicate', false, 'status', 'expired',
      'reason', 'AI credit reservation expired before settlement');
  end if;

  if p_outcome = 'failure' then
    update public.ai_credit_reservations
    set status = 'released', settled_at = v_now
    where id = v_reservation.id and tenant_id = p_tenant_id;
    return jsonb_build_object('allowed', true, 'duplicate', false, 'status', 'released');
  end if;

  select * into v_entry
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and idempotency_key = v_usage_key;

  if found then
    if v_entry.entry_type <> 'usage'
      or v_entry.reference_id is distinct from p_generation_id
      or v_entry.task is distinct from v_reservation.task
      or v_entry.bucket is distinct from v_reservation.bucket
      or v_entry.credits_delta <> -v_reservation.credits then
      raise exception 'Existing AI ledger entry conflicts with its reservation' using errcode = '23514';
    end if;
  else
    insert into public.ai_credit_ledger
      (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key,
       reference_id, reason, actor_id, expires_at)
    values
      (p_tenant_id, 'usage', v_reservation.bucket, -v_reservation.credits,
       v_reservation.month, v_reservation.task, v_usage_key,
       p_generation_id, 'Successful local AI generation', v_reservation.actor_id,
       v_reservation.credit_expires_at)
    returning * into v_entry;
  end if;

  update public.ai_credit_reservations
  set status = 'committed', ledger_entry_id = v_entry.id, settled_at = v_now
  where id = v_reservation.id and tenant_id = p_tenant_id;

  return jsonb_build_object(
    'allowed', true, 'duplicate', false, 'status', 'committed',
    'entry', to_jsonb(v_entry)
  );
end;
$$;

-- Retire the post-generation-only RPC so cloud AI generation cannot bypass reservation.
revoke execute on function public.recruitos_ai_credit_record_usage(uuid, text, text, text, integer, integer, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.recruitos_ai_credit_reserve(uuid, text, text, text, integer, integer, boolean, text, integer)
  to service_role;
grant execute on function public.recruitos_ai_credit_settle_reservation(uuid, text, text)
  to service_role;
revoke all on function public.recruitos_ai_credit_reserve(uuid, text, text, text, integer, integer, boolean, text, integer)
  from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_settle_reservation(uuid, text, text)
  from public, anon, authenticated;

comment on table public.ai_credit_reservations is
  'Tenant-scoped, expiring AI generation reservations. Service-role RPCs reserve before local generation and atomically commit or release the append-only credit ledger.';
comment on function public.recruitos_ai_credit_reserve(uuid, text, text, text, integer, integer, boolean, text, integer) is
  'Atomically reserves one included AI credit (or an unmetered draft usage) under the shared tenant ledger advisory lock.';
comment on function public.recruitos_ai_credit_settle_reservation(uuid, text, text) is
  'Atomically commits one usage ledger entry on success or releases the reservation on failure; retries are idempotent.';
