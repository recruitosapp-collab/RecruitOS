-- Worker-native purchased/admin AI credit FIFO, expiry, and owner adjustment RPCs.
-- Draft migration. Apply only in disposable non-production PostgreSQL staging after review.
do $migration$
begin
  if pg_catalog.to_regclass('public.ai_credit_ledger') is null
    or pg_catalog.to_regclass('public.ai_credit_reservations') is null
    or pg_catalog.to_regclass('public.ai_credit_reservation_entitlement_links') is null
    or pg_catalog.to_regprocedure('public.recruitos_assert_subscription_owner(uuid,text)') is null then
    raise exception 'Apply the durable AI reservation and entitlement migrations first';
  end if;
end;
$migration$;

alter table public.ai_credit_reservations
  drop constraint if exists ai_credit_reservations_bucket_check;
alter table public.ai_credit_reservations
  add constraint ai_credit_reservations_bucket_check
  check (bucket in ('included','purchased','admin','unmetered'));

create table if not exists public.ai_credit_reservation_allocations (
  tenant_id uuid not null references public.agencies(id) on delete cascade,
  generation_id text not null check (length(btrim(generation_id)) between 1 and 128),
  reservation_id uuid not null,
  grant_ledger_entry_id uuid not null references public.ai_credit_ledger(id) on delete restrict,
  credits integer not null check (credits = 1),
  created_at timestamptz not null default statement_timestamp(),
  primary key (tenant_id, generation_id),
  unique (tenant_id, reservation_id),
  foreign key (tenant_id, reservation_id)
    references public.ai_credit_reservations(tenant_id, id) on delete restrict
);

create index if not exists ai_credit_reservation_allocations_grant_idx
  on public.ai_credit_reservation_allocations (tenant_id, grant_ledger_entry_id);

alter table public.ai_credit_reservation_allocations enable row level security;
alter table public.ai_credit_reservation_allocations force row level security;
revoke all on public.ai_credit_reservation_allocations from public, anon, authenticated;
grant select, insert on public.ai_credit_reservation_allocations to service_role;

create or replace function public.recruitos_guard_ai_credit_allocation_insert()
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $
declare v_grant_bucket text; v_reservation_bucket text;
begin
  select l.bucket into v_grant_bucket from public.ai_credit_ledger l
  where l.tenant_id = new.tenant_id and l.id = new.grant_ledger_entry_id
    and l.credits_delta > 0 and (l.expires_at is null or l.expires_at > statement_timestamp())
    and ((l.bucket = 'purchased' and l.entry_type = 'purchase')
      or (l.bucket = 'admin' and l.entry_type = 'admin_adjustment'));
  if not found then raise exception 'AI credit allocation grant is invalid or expired' using errcode = '23514'; end if;
  select r.bucket into v_reservation_bucket from public.ai_credit_reservations r
  where r.tenant_id = new.tenant_id and r.id = new.reservation_id
    and r.generation_id = new.generation_id and r.status = 'reserved';
  if not found or v_reservation_bucket is distinct from v_grant_bucket then
    raise exception 'AI credit allocation tenant/reservation/grant mismatch' using errcode = '23514';
  end if;
  return new;
end;
$;
revoke all on function public.recruitos_guard_ai_credit_allocation_insert() from public, anon, authenticated, service_role;
drop trigger if exists ai_credit_reservation_allocation_insert_guard on public.ai_credit_reservation_allocations;
create trigger ai_credit_reservation_allocation_insert_guard
before insert on public.ai_credit_reservation_allocations
for each row execute function public.recruitos_guard_ai_credit_allocation_insert();

create or replace function public.recruitos_reject_ai_credit_allocation_mutation()
returns trigger language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'AI credit reservation allocations are append-only' using errcode = '55000';
end;
$$;
revoke all on function public.recruitos_reject_ai_credit_allocation_mutation() from public, anon, authenticated, service_role;
drop trigger if exists ai_credit_reservation_allocations_append_only on public.ai_credit_reservation_allocations;
create trigger ai_credit_reservation_allocations_append_only
before update or delete on public.ai_credit_reservation_allocations
for each row execute function public.recruitos_reject_ai_credit_allocation_mutation();

create or replace function public.recruitos_ai_credit_grant_available(p_tenant_id uuid, p_grant_entry_id uuid)
returns integer language sql security invoker set search_path = pg_catalog, pg_temp as $$
  select coalesce((
    select greatest(0,
      l.credits_delta
      - coalesce((
        select sum(a.credits)::integer
        from public.ai_credit_reservation_allocations a
        join public.ai_credit_reservations r
          on r.tenant_id = a.tenant_id and r.id = a.reservation_id
        where a.tenant_id = l.tenant_id and a.grant_ledger_entry_id = l.id
          and (
            (r.status = 'reserved' and r.expires_at > statement_timestamp()
              and (r.credit_expires_at is null or r.credit_expires_at > statement_timestamp()))
            or (r.status = 'committed' and not exists (
              select 1 from public.ai_credit_ledger rf
              where rf.tenant_id = a.tenant_id and rf.entry_type = 'refund'
                and rf.bucket = l.bucket and rf.reference_id = a.generation_id
            ))
          )
      ), 0)
      - coalesce((
        select sum(-d.credits_delta)::integer
        from public.ai_credit_ledger d
        where d.tenant_id = l.tenant_id and d.bucket = l.bucket
          and d.entry_type in ('admin_adjustment','expiration')
          and d.credits_delta < 0 and d.reference_id = l.id::text
      ), 0)
    )::integer
    from public.ai_credit_ledger l
    where l.tenant_id = p_tenant_id and l.id = p_grant_entry_id
      and l.credits_delta > 0 and (l.expires_at is null or l.expires_at > statement_timestamp())
      and ((l.bucket = 'purchased' and l.entry_type = 'purchase')
        or (l.bucket = 'admin' and l.entry_type = 'admin_adjustment'))
      -- Legacy unlinked debits or usage cannot be safely assigned to a lot;
      -- fail closed for that bucket until a reconciliation is performed.
      and not exists (
        select 1 from public.ai_credit_ledger d
        where d.tenant_id = l.tenant_id and d.bucket = l.bucket
          and d.credits_delta < 0 and d.reference_id is null
          and d.entry_type in ('admin_adjustment','expiration')
      )
      and not exists (
        select 1 from public.ai_credit_ledger u
        where u.tenant_id = l.tenant_id and u.bucket = l.bucket and u.entry_type = 'usage'
          and not exists (
            select 1 from public.ai_credit_reservation_allocations a
            where a.tenant_id = u.tenant_id and a.generation_id = u.reference_id
          )
      )
  ), 0);
$$;
revoke all on function public.recruitos_ai_credit_grant_available(uuid,uuid) from public, anon, authenticated;
grant execute on function public.recruitos_ai_credit_grant_available(uuid,uuid) to service_role;

create or replace function public.recruitos_ai_credit_grant_admin(
  p_tenant_id uuid, p_actor_id text, p_credits integer, p_reason text,
  p_idempotency_key text, p_expires_at timestamptz
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_existing public.ai_credit_ledger%rowtype; v_entry public.ai_credit_ledger%rowtype;
begin
  if p_tenant_id is null or p_credits is null or p_credits < 1 or p_credits > 1000000
    or p_reason is null or length(btrim(p_reason)) not between 3 and 500
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}
    raise exception 'Invalid admin AI credit grant' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_existing from public.ai_credit_ledger l
    where l.tenant_id = p_tenant_id and l.idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.entry_type <> 'admin_adjustment' or v_existing.bucket <> 'admin'
      or v_existing.credits_delta <> p_credits or v_existing.reason is distinct from btrim(p_reason)
      or v_existing.actor_id is distinct from p_actor_id or v_existing.expires_at is distinct from p_expires_at
      or v_existing.reference_id is not null then
      raise exception 'Admin AI credit grant idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('allowed', true, 'duplicate', true, 'status', 'granted',
      'grantEntryId', v_existing.id, 'credits', v_existing.credits_delta, 'expiresAt', v_existing.expires_at);
  end if;
  if p_expires_at <= statement_timestamp() then
    raise exception 'Admin AI credit expiry must be in the future' using errcode = '22023';
  end if;
  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, reason, actor_id, expires_at)
  values (p_tenant_id, 'admin_adjustment', 'admin', p_credits,
    to_char(statement_timestamp() at time zone 'UTC','YYYY-MM'), p_idempotency_key,
    btrim(p_reason), p_actor_id, p_expires_at)
  returning * into v_entry;
  return jsonb_build_object('allowed', true, 'duplicate', false, 'status', 'granted',
    'grantEntryId', v_entry.id, 'credits', v_entry.credits_delta, 'expiresAt', v_entry.expires_at);
end;
$$;

create or replace function public.recruitos_ai_credit_revoke_admin(
  p_tenant_id uuid, p_actor_id text, p_grant_entry_id uuid, p_credits integer,
  p_reason text, p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_grant public.ai_credit_ledger%rowtype; v_existing public.ai_credit_ledger%rowtype;
  v_available integer; v_entry public.ai_credit_ledger%rowtype;
begin
  if p_tenant_id is null or p_grant_entry_id is null or p_credits is null
    or p_credits < 1 or p_credits > 1000000
    or p_reason is null or length(btrim(p_reason)) not between 3 and 500
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid admin AI credit revocation' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_grant from public.ai_credit_ledger l
    where l.tenant_id = p_tenant_id and l.id = p_grant_entry_id
      and l.entry_type = 'admin_adjustment' and l.bucket = 'admin' and l.credits_delta > 0
    for update;
  if not found then raise exception 'Admin AI credit grant was not found' using errcode = 'P0002'; end if;
  select * into v_existing from public.ai_credit_ledger l
    where l.tenant_id = p_tenant_id and l.idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.entry_type <> 'admin_adjustment' or v_existing.bucket <> 'admin'
      or v_existing.credits_delta <> -p_credits or v_existing.reference_id is distinct from v_grant.id::text
      or v_existing.reason is distinct from btrim(p_reason) or v_existing.actor_id is distinct from p_actor_id then
      raise exception 'Admin AI credit revocation idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('allowed', true, 'duplicate', true, 'status', 'revoked',
      'grantEntryId', v_grant.id, 'credits', p_credits);
  end if;
  v_available := public.recruitos_ai_credit_grant_available(p_tenant_id, v_grant.id);
  if p_credits > v_available then
    raise exception 'Admin AI credit revocation exceeds unspent grant balance' using errcode = '23514';
  end if;
  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, reference_id, reason, actor_id, expires_at)
  values (p_tenant_id, 'admin_adjustment', 'admin', -p_credits,
    to_char(statement_timestamp() at time zone 'UTC','YYYY-MM'), p_idempotency_key,
    v_grant.id::text, btrim(p_reason), p_actor_id, v_grant.expires_at)
  returning * into v_entry;
  return jsonb_build_object('allowed', true, 'duplicate', false, 'status', 'revoked',
    'grantEntryId', v_grant.id, 'credits', p_credits);
end;
$$;

create or replace function public.recruitos_guard_ai_credit_reservation_update()
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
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
  if new.status = 'committed' and new.bucket in ('purchased','admin') and not exists (
    select 1 from public.ai_credit_reservation_allocations a
    where a.tenant_id = new.tenant_id and a.reservation_id = new.id
      and a.generation_id = new.generation_id
  ) then
    raise exception 'Purchased/admin credit reservation allocation is required' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.recruitos_guard_ai_credit_reservation_update() from public, anon, authenticated, service_role;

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
  v_candidate_bucket text;
  v_selected_grant_id uuid;
  v_selected_grant_expires timestamptz;
  v_lot_available integer := 0;
  v_credit_expires timestamptz;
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
    and (expires_at <= v_now or (credit_expires_at is not null and credit_expires_at <= v_now));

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

  if found then
    if p_included_credits is null or p_included_credits = 0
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
  -- A null/zero current plan allowance cannot consume a stale included grant.
  if p_included_credits is null or p_included_credits = 0 then
    v_available := 0;
  end if;

  if v_available >= 1 then
    v_bucket := 'included';
    v_credit_expires := v_grant_expires;
  elsif p_enforcement_enabled and p_included_credits is not null then
    -- Included credits are consumed first. Then consume purchased lots, then
    -- owner-adjusted lots. Within each bucket, earliest expiry wins; creation
    -- time and UUID provide a stable FIFO tie-break.
    foreach v_candidate_bucket in array array['purchased', 'admin'] loop
      v_selected_grant_id := null;
      v_selected_grant_expires := null;
      v_lot_available := 0;
      select l.id, l.expires_at,
        public.recruitos_ai_credit_grant_available(p_tenant_id, l.id)
      into v_selected_grant_id, v_selected_grant_expires, v_lot_available
      from public.ai_credit_ledger l
      where l.tenant_id = p_tenant_id
        and l.bucket = v_candidate_bucket
        and l.credits_delta > 0
        and public.recruitos_ai_credit_grant_available(p_tenant_id, l.id) > 0
        and (l.expires_at is null or l.expires_at > v_now)
        and (
          (v_candidate_bucket = 'purchased' and l.entry_type = 'purchase')
          or (v_candidate_bucket = 'admin' and l.entry_type = 'admin_adjustment')
        )
      order by l.expires_at asc nulls last, l.created_at asc, l.id asc
      limit 1
      for update of l;
      if v_selected_grant_id is not null and v_lot_available > 0 then
        v_bucket := v_candidate_bucket;
        v_credit_expires := v_selected_grant_expires;
        exit;
      end if;
    end loop;

    if v_bucket is null then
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
  else
    -- Null included-credit limit is intentionally unmetered; non-enforced
    -- plans preserve their existing draft-generation behaviour.
    v_bucket := 'unmetered';
    v_credit_expires := null;
  end if;

  insert into public.ai_credit_reservations
    (tenant_id, generation_id, month, task, actor_id, bucket, credits, status,
     expires_at, credit_expires_at)
  values
    (p_tenant_id, p_generation_id, p_month, p_task, p_actor_id, v_bucket, 1, 'reserved',
     v_now + make_interval(secs => p_ttl_seconds),
     v_credit_expires)
  returning * into v_reservation;

  if v_bucket in ('purchased', 'admin') then
    insert into public.ai_credit_reservation_allocations
      (tenant_id, generation_id, reservation_id, grant_ledger_entry_id, credits)
    values (p_tenant_id, p_generation_id, v_reservation.id, v_selected_grant_id, 1);
  end if;

  return jsonb_build_object(
    'allowed', true, 'duplicate', false, 'status', 'reserved',
    'reservationId', v_reservation.id, 'bucket', v_reservation.bucket,
    'check', jsonb_build_object(
      'limit', p_included_credits,
      'used', case when p_included_credits is null then null else greatest(p_included_credits - v_included_balance, 0) + v_reserved end,
      'remaining', case when p_included_credits is null then null when v_bucket = 'included' then greatest(v_available - 1, 0) when v_bucket in ('purchased', 'admin') then greatest(v_lot_available - 1, 0) else 0 end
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

  if v_reservation.expires_at <= v_now
    or (v_reservation.credit_expires_at is not null and v_reservation.credit_expires_at <= v_now) then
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

  if v_reservation.bucket in ('purchased', 'admin') and not exists (
    select 1 from public.ai_credit_reservation_allocations a
    where a.tenant_id = p_tenant_id and a.generation_id = p_generation_id
      and a.reservation_id = v_reservation.id
  ) then
    raise exception 'Purchased/admin credit reservation allocation is missing' using errcode = '23514';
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

create or replace function public.recruitos_billing_read(
  p_tenant_id uuid,
  p_actor_id text,
  p_limit integer default 50
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_month text := to_char(statement_timestamp() at time zone 'UTC', 'YYYY-MM');
  v_subscription public.subscriptions%rowtype;
  v_plan public.plan_versions%rowtype;
  v_plan_name text;
  v_plan_status text;
  v_has_subscription boolean := false;
  v_has_plan boolean := false;
  v_included integer;
  v_used bigint := 0;
  v_included_balance bigint := 0;
  v_reserved_included bigint := 0;
  v_purchased_balance bigint := 0;
  v_admin_balance bigint := 0;
  v_remaining bigint;
  v_enforcement boolean := false;
  v_entitlement_active boolean := false;
  v_bucket_balances jsonb := '{}'::jsonb;
  v_by_task jsonb := '{}'::jsonb;
  v_updated_at timestamptz;
  v_entries jsonb := '[]'::jsonb;
  v_total_entries bigint := 0;
  v_limit integer;
begin
  if p_tenant_id is null
    or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
    or p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Invalid billing read request' using errcode = '22023';
  end if;

  -- Shared lock gives the read projection a stable view against tenant writers
  -- that use the same advisory key with the exclusive transaction lock.
  perform pg_advisory_xact_lock_shared(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);

  select * into v_subscription
  from public.subscriptions s
  where s.tenant_id = p_tenant_id
  for share;
  v_has_subscription := found;

  if v_has_subscription then
    select * into v_plan
    from public.plan_versions pv
    where pv.id = v_subscription.plan_version_id;
    v_has_plan := found;
    if not v_has_plan then
      raise exception 'Subscription plan version is missing' using errcode = '23503';
    end if;

    select p.name, p.status into v_plan_name, v_plan_status
    from public.plans p
    where p.id = v_plan.plan_id;
    if not found then
      raise exception 'Subscription plan catalogue entry is missing' using errcode = '23503';
    end if;
    v_included := v_plan.included_ai_credits;
    v_entitlement_active := v_subscription.status = 'free'
      or (v_subscription.status = 'trialing'
        and v_subscription.trial_started_at <= v_now and v_subscription.trial_ends_at > v_now)
      or (v_subscription.status = 'active'
        and v_subscription.current_period_start <= v_now and v_subscription.current_period_end > v_now)
      or (v_subscription.status in ('past_due', 'grace_period') and v_subscription.grace_ends_at > v_now);
    v_enforcement := v_plan.enforcement_enabled and v_entitlement_active;
  end if;

  select greatest(0, -coalesce(sum(l.credits_delta), 0))::bigint
  into v_used
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id
    and l.month = v_month
    and l.bucket = 'included'
    and l.entry_type in ('usage', 'refund');

  -- All balances are net of live reservations. Expired lots and reservations
  -- are excluded; purchased/admin grant selection itself is enforced FIFO by
  -- recruitos_ai_credit_reserve under the same tenant advisory lock.
  select greatest(0, coalesce(sum(l.credits_delta) filter (
    where l.expires_at is null or l.expires_at > v_now
  ), 0))::bigint
  into v_included_balance
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id and l.month = v_month and l.bucket = 'included';

  select coalesce(sum(r.credits), 0)::bigint
  into v_reserved_included
  from public.ai_credit_reservations r
  where r.tenant_id = p_tenant_id and r.bucket = 'included'
    and r.status = 'reserved' and r.expires_at > v_now
    and (r.credit_expires_at is null or r.credit_expires_at > v_now);

  select greatest(0, coalesce(sum(l.credits_delta) filter (
    where l.expires_at is null or l.expires_at > v_now
  ), 0) - coalesce((
    select sum(r.credits)::bigint from public.ai_credit_reservations r
    where r.tenant_id = p_tenant_id and r.bucket = 'purchased'
      and r.status = 'reserved' and r.expires_at > v_now
      and (r.credit_expires_at is null or r.credit_expires_at > v_now)
  ), 0))::bigint
  into v_purchased_balance
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id and l.bucket = 'purchased';

  select greatest(0, coalesce(sum(l.credits_delta) filter (
    where l.expires_at is null or l.expires_at > v_now
  ), 0) - coalesce((
    select sum(r.credits)::bigint from public.ai_credit_reservations r
    where r.tenant_id = p_tenant_id and r.bucket = 'admin'
      and r.status = 'reserved' and r.expires_at > v_now
      and (r.credit_expires_at is null or r.credit_expires_at > v_now)
  ), 0))::bigint
  into v_admin_balance
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id and l.bucket = 'admin';

  v_bucket_balances := jsonb_build_object(
    'included', greatest(0, v_included_balance - v_reserved_included),
    'purchased', v_purchased_balance,
    'admin', v_admin_balance,
    'unmetered', null
  );

  select coalesce(jsonb_object_agg(t.task, t.credits), '{}'::jsonb)
  into v_by_task
  from (
    select coalesce(l.task, original.task) as task,
      greatest(0, -sum(l.credits_delta))::bigint as credits
    from public.ai_credit_ledger l
    left join public.ai_credit_ledger original
      on l.entry_type = 'refund' and original.tenant_id = l.tenant_id
      and original.idempotency_key = 'ai-generation:' || l.reference_id
      and original.month = l.month and original.bucket = l.bucket
      and original.entry_type = 'usage'
    where l.tenant_id = p_tenant_id
      and l.month = v_month
      and l.bucket = 'included'
      and coalesce(l.task, original.task) is not null
      and l.entry_type in ('usage', 'refund')
    group by coalesce(l.task, original.task)
  ) t;

  select max(l.created_at) into v_updated_at
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id and l.month = v_month
    and l.bucket = 'included' and l.entry_type in ('usage', 'refund');

  select count(*) into v_total_entries
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id;

  v_limit := p_limit;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'entryType', e.entry_type,
    'bucket', e.bucket,
    'creditsDelta', e.credits_delta,
    'month', e.month,
    'task', e.task,
    'referenceId', e.reference_id,
    'reason', e.reason,
    'actorId', e.actor_id,
    'createdAt', e.created_at,
    'expiresAt', e.expires_at
  ) order by e.created_at desc, e.id desc), '[]'::jsonb)
  into v_entries
  from (
    select l.id, l.entry_type, l.bucket, l.credits_delta, l.month, l.task,
      l.reference_id, l.reason, l.actor_id, l.created_at, l.expires_at
    from public.ai_credit_ledger l
    where l.tenant_id = p_tenant_id
    order by l.created_at desc, l.id desc
    limit v_limit
  ) e;

  if v_included is null then
    v_remaining := null;
  else
    v_remaining := greatest(0, least(v_included::bigint - v_used - v_reserved_included, v_included_balance - v_reserved_included));
  end if;

  return jsonb_build_object(
    'available', true,
    'subscriptionAvailable', v_has_subscription,
    'entitlementActive', v_entitlement_active,
    'subscription', case when v_has_subscription then jsonb_build_object(
      'status', v_subscription.status,
      'planVersionId', v_subscription.plan_version_id,
      'billingInterval', v_subscription.billing_interval,
      'trialUsed', v_subscription.trial_used,
      'trialStartedAt', v_subscription.trial_started_at,
      'trialEndsAt', v_subscription.trial_ends_at,
      'currentPeriodStart', v_subscription.current_period_start,
      'currentPeriodEnd', v_subscription.current_period_end,
      'graceEndsAt', v_subscription.grace_ends_at,
      'cancelAtPeriodEnd', v_subscription.cancel_at_period_end,
      'cancelledAt', v_subscription.cancelled_at,
      'revision', v_subscription.revision
    ) else null end,
    'plan', case when v_has_plan then jsonb_build_object(
      'id', v_plan.plan_id,
      'name', v_plan_name,
      'status', v_plan_status,
      'version', v_plan.version,
      'currency', v_plan.currency,
      'monthlyPricePaise', v_plan.monthly_price_paise,
      'annualPricePaise', v_plan.annual_price_paise,
      'includedAiCredits', v_plan.included_ai_credits,
      'trialDays', v_plan.trial_days,
      'entitlements', v_plan.entitlements
    ) else null end,
    'aiCredits', jsonb_build_object(
      'month', v_month,
      'includedCredits', v_included,
      'usedCredits', v_used,
      'remainingIncludedCredits', v_remaining,
      'byTask', v_by_task,
      'updatedAt', v_updated_at,
      'bucketBalances', v_bucket_balances,
      'enforcementEnabled', v_enforcement
    ),
    'entries', v_entries,
    'totalEntries', v_total_entries
  );
end;
$$;


revoke all on function public.recruitos_ai_credit_grant_admin(uuid,text,integer,text,text,timestamptz) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_revoke_admin(uuid,text,uuid,integer,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_ai_credit_grant_admin(uuid,text,integer,text,text,timestamptz) to service_role;
grant execute on function public.recruitos_ai_credit_revoke_admin(uuid,text,uuid,integer,text,text) to service_role;
revoke all on function public.recruitos_ai_credit_reserve(uuid,text,text,text,integer,integer,boolean,text,integer) from public, anon, authenticated;
grant execute on function public.recruitos_ai_credit_reserve(uuid,text,text,text,integer,integer,boolean,text,integer) to service_role;
revoke all on function public.recruitos_ai_credit_settle_reservation(uuid,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_ai_credit_settle_reservation(uuid,text,text) to service_role;
revoke all on function public.recruitos_billing_read(uuid,text,integer) from public, anon, authenticated;
grant execute on function public.recruitos_billing_read(uuid,text,integer) to service_role;

comment on table public.ai_credit_reservation_allocations is
  'Append-only FIFO allocation from a purchased/admin grant ledger entry to a durable AI reservation. Released/expired reservations return the lot capacity; refunded committed generations restore it until the original expiry.';
comment on function public.recruitos_ai_credit_grant_admin(uuid,text,integer,text,text,timestamptz) is
  'Owner-approved, tenant-locked positive admin credit grant with mandatory expiry and exact idempotency.';
comment on function public.recruitos_ai_credit_revoke_admin(uuid,text,uuid,integer,text,text) is
  'Owner-approved, tenant-locked revocation of only unspent credits from one admin grant lot.';
comment on function public.recruitos_ai_credit_grant_available(uuid,uuid) is
  'Returns unspent, unreserved, unexpired credits for one purchase/admin grant after allocations, refunds, and explicit revocations.';

    or p_expires_at is null then
    raise exception 'Invalid admin AI credit grant' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_existing from public.ai_credit_ledger l
    where l.tenant_id = p_tenant_id and l.idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.entry_type <> 'admin_adjustment' or v_existing.bucket <> 'admin'
      or v_existing.credits_delta <> p_credits or v_existing.reason is distinct from btrim(p_reason)
      or v_existing.actor_id is distinct from p_actor_id or v_existing.expires_at is distinct from p_expires_at
      or v_existing.reference_id is not null then
      raise exception 'Admin AI credit grant idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('allowed', true, 'duplicate', true, 'status', 'granted',
      'grantEntryId', v_existing.id, 'credits', v_existing.credits_delta, 'expiresAt', v_existing.expires_at);
  end if;
  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, reason, actor_id, expires_at)
  values (p_tenant_id, 'admin_adjustment', 'admin', p_credits,
    to_char(statement_timestamp() at time zone 'UTC','YYYY-MM'), p_idempotency_key,
    btrim(p_reason), p_actor_id, p_expires_at)
  returning * into v_entry;
  return jsonb_build_object('allowed', true, 'duplicate', false, 'status', 'granted',
    'grantEntryId', v_entry.id, 'credits', v_entry.credits_delta, 'expiresAt', v_entry.expires_at);
end;
$$;

create or replace function public.recruitos_ai_credit_revoke_admin(
  p_tenant_id uuid, p_actor_id text, p_grant_entry_id uuid, p_credits integer,
  p_reason text, p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_grant public.ai_credit_ledger%rowtype; v_existing public.ai_credit_ledger%rowtype;
  v_available integer; v_entry public.ai_credit_ledger%rowtype;
begin
  if p_tenant_id is null or p_grant_entry_id is null or p_credits is null
    or p_credits < 1 or p_credits > 1000000
    or p_reason is null or length(btrim(p_reason)) not between 3 and 500
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid admin AI credit revocation' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_grant from public.ai_credit_ledger l
    where l.tenant_id = p_tenant_id and l.id = p_grant_entry_id
      and l.entry_type = 'admin_adjustment' and l.bucket = 'admin' and l.credits_delta > 0
    for update;
  if not found then raise exception 'Admin AI credit grant was not found' using errcode = 'P0002'; end if;
  select * into v_existing from public.ai_credit_ledger l
    where l.tenant_id = p_tenant_id and l.idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.entry_type <> 'admin_adjustment' or v_existing.bucket <> 'admin'
      or v_existing.credits_delta <> -p_credits or v_existing.reference_id is distinct from v_grant.id::text
      or v_existing.reason is distinct from btrim(p_reason) or v_existing.actor_id is distinct from p_actor_id then
      raise exception 'Admin AI credit revocation idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('allowed', true, 'duplicate', true, 'status', 'revoked',
      'grantEntryId', v_grant.id, 'credits', p_credits);
  end if;
  v_available := public.recruitos_ai_credit_grant_available(p_tenant_id, v_grant.id);
  if p_credits > v_available then
    raise exception 'Admin AI credit revocation exceeds unspent grant balance' using errcode = '23514';
  end if;
  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, reference_id, reason, actor_id, expires_at)
  values (p_tenant_id, 'admin_adjustment', 'admin', -p_credits,
    to_char(statement_timestamp() at time zone 'UTC','YYYY-MM'), p_idempotency_key,
    v_grant.id::text, btrim(p_reason), p_actor_id, v_grant.expires_at)
  returning * into v_entry;
  return jsonb_build_object('allowed', true, 'duplicate', false, 'status', 'revoked',
    'grantEntryId', v_grant.id, 'credits', p_credits);
end;
$$;

create or replace function public.recruitos_guard_ai_credit_reservation_update()
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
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
  if new.status = 'committed' and new.bucket in ('purchased','admin') and not exists (
    select 1 from public.ai_credit_reservation_allocations a
    where a.tenant_id = new.tenant_id and a.reservation_id = new.id
      and a.generation_id = new.generation_id
  ) then
    raise exception 'Purchased/admin credit reservation allocation is required' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.recruitos_guard_ai_credit_reservation_update() from public, anon, authenticated, service_role;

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
  v_candidate_bucket text;
  v_selected_grant_id uuid;
  v_selected_grant_expires timestamptz;
  v_lot_available integer := 0;
  v_credit_expires timestamptz;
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
    and (expires_at <= v_now or (credit_expires_at is not null and credit_expires_at <= v_now));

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

  if v_available >= 1 then
    v_bucket := 'included';
    v_credit_expires := v_grant_expires;
  elsif p_enforcement_enabled and p_included_credits is not null then
    -- Included credits are consumed first. Then consume purchased lots, then
    -- owner-adjusted lots. Within each bucket, earliest expiry wins; creation
    -- time and UUID provide a stable FIFO tie-break.
    foreach v_candidate_bucket in array array['purchased', 'admin'] loop
      v_selected_grant_id := null;
      v_selected_grant_expires := null;
      v_lot_available := 0;
      select l.id, l.expires_at,
        public.recruitos_ai_credit_grant_available(p_tenant_id, l.id)
      into v_selected_grant_id, v_selected_grant_expires, v_lot_available
      from public.ai_credit_ledger l
      where l.tenant_id = p_tenant_id
        and l.bucket = v_candidate_bucket
        and l.credits_delta > 0
        and public.recruitos_ai_credit_grant_available(p_tenant_id, l.id) > 0
        and (l.expires_at is null or l.expires_at > v_now)
        and (
          (v_candidate_bucket = 'purchased' and l.entry_type = 'purchase')
          or (v_candidate_bucket = 'admin' and l.entry_type = 'admin_adjustment')
        )
      order by l.expires_at asc nulls last, l.created_at asc, l.id asc
      limit 1
      for update of l;
      if v_selected_grant_id is not null and v_lot_available > 0 then
        v_bucket := v_candidate_bucket;
        v_credit_expires := v_selected_grant_expires;
        exit;
      end if;
    end loop;

    if v_bucket is null then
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
  else
    -- Null included-credit limit is intentionally unmetered; non-enforced
    -- plans preserve their existing draft-generation behaviour.
    v_bucket := 'unmetered';
    v_credit_expires := null;
  end if;

  insert into public.ai_credit_reservations
    (tenant_id, generation_id, month, task, actor_id, bucket, credits, status,
     expires_at, credit_expires_at)
  values
    (p_tenant_id, p_generation_id, p_month, p_task, p_actor_id, v_bucket, 1, 'reserved',
     v_now + make_interval(secs => p_ttl_seconds),
     v_credit_expires)
  returning * into v_reservation;

  if v_bucket in ('purchased', 'admin') then
    insert into public.ai_credit_reservation_allocations
      (tenant_id, generation_id, reservation_id, grant_ledger_entry_id, credits)
    values (p_tenant_id, p_generation_id, v_reservation.id, v_selected_grant_id, 1);
  end if;

  return jsonb_build_object(
    'allowed', true, 'duplicate', false, 'status', 'reserved',
    'reservationId', v_reservation.id, 'bucket', v_reservation.bucket,
    'check', jsonb_build_object(
      'limit', p_included_credits,
      'used', case when p_included_credits is null then null else greatest(p_included_credits - v_included_balance, 0) + v_reserved end,
      'remaining', case when p_included_credits is null then null when v_bucket = 'included' then greatest(v_available - 1, 0) when v_bucket in ('purchased', 'admin') then greatest(v_lot_available - 1, 0) else 0 end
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

  if v_reservation.expires_at <= v_now
    or (v_reservation.credit_expires_at is not null and v_reservation.credit_expires_at <= v_now) then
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

  if v_reservation.bucket in ('purchased', 'admin') and not exists (
    select 1 from public.ai_credit_reservation_allocations a
    where a.tenant_id = p_tenant_id and a.generation_id = p_generation_id
      and a.reservation_id = v_reservation.id
  ) then
    raise exception 'Purchased/admin credit reservation allocation is missing' using errcode = '23514';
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

create or replace function public.recruitos_billing_read(
  p_tenant_id uuid,
  p_actor_id text,
  p_limit integer default 50
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_month text := to_char(statement_timestamp() at time zone 'UTC', 'YYYY-MM');
  v_subscription public.subscriptions%rowtype;
  v_plan public.plan_versions%rowtype;
  v_plan_name text;
  v_plan_status text;
  v_has_subscription boolean := false;
  v_has_plan boolean := false;
  v_included integer;
  v_used bigint := 0;
  v_included_balance bigint := 0;
  v_reserved_included bigint := 0;
  v_purchased_balance bigint := 0;
  v_admin_balance bigint := 0;
  v_remaining bigint;
  v_enforcement boolean := false;
  v_entitlement_active boolean := false;
  v_bucket_balances jsonb := '{}'::jsonb;
  v_by_task jsonb := '{}'::jsonb;
  v_updated_at timestamptz;
  v_entries jsonb := '[]'::jsonb;
  v_total_entries bigint := 0;
  v_limit integer;
begin
  if p_tenant_id is null
    or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
    or p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Invalid billing read request' using errcode = '22023';
  end if;

  -- Shared lock gives the read projection a stable view against tenant writers
  -- that use the same advisory key with the exclusive transaction lock.
  perform pg_advisory_xact_lock_shared(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);

  select * into v_subscription
  from public.subscriptions s
  where s.tenant_id = p_tenant_id
  for share;
  v_has_subscription := found;

  if v_has_subscription then
    select * into v_plan
    from public.plan_versions pv
    where pv.id = v_subscription.plan_version_id;
    v_has_plan := found;
    if not v_has_plan then
      raise exception 'Subscription plan version is missing' using errcode = '23503';
    end if;

    select p.name, p.status into v_plan_name, v_plan_status
    from public.plans p
    where p.id = v_plan.plan_id;
    if not found then
      raise exception 'Subscription plan catalogue entry is missing' using errcode = '23503';
    end if;
    v_included := v_plan.included_ai_credits;
    v_entitlement_active := v_subscription.status = 'free'
      or (v_subscription.status = 'trialing'
        and v_subscription.trial_started_at <= v_now and v_subscription.trial_ends_at > v_now)
      or (v_subscription.status = 'active'
        and v_subscription.current_period_start <= v_now and v_subscription.current_period_end > v_now)
      or (v_subscription.status in ('past_due', 'grace_period') and v_subscription.grace_ends_at > v_now);
    v_enforcement := v_plan.enforcement_enabled and v_entitlement_active;
  end if;

  select greatest(0, -coalesce(sum(l.credits_delta), 0))::bigint
  into v_used
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id
    and l.month = v_month
    and l.bucket = 'included'
    and l.entry_type in ('usage', 'refund');

  -- All balances are net of live reservations. Expired lots and reservations
  -- are excluded; purchased/admin grant selection itself is enforced FIFO by
  -- recruitos_ai_credit_reserve under the same tenant advisory lock.
  select greatest(0, coalesce(sum(l.credits_delta) filter (
    where l.expires_at is null or l.expires_at > v_now
  ), 0))::bigint
  into v_included_balance
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id and l.month = v_month and l.bucket = 'included';

  select coalesce(sum(r.credits), 0)::bigint
  into v_reserved_included
  from public.ai_credit_reservations r
  where r.tenant_id = p_tenant_id and r.bucket = 'included'
    and r.status = 'reserved' and r.expires_at > v_now
    and (r.credit_expires_at is null or r.credit_expires_at > v_now);

  select greatest(0, coalesce(sum(l.credits_delta) filter (
    where l.expires_at is null or l.expires_at > v_now
  ), 0) - coalesce((
    select sum(r.credits)::bigint from public.ai_credit_reservations r
    where r.tenant_id = p_tenant_id and r.bucket = 'purchased'
      and r.status = 'reserved' and r.expires_at > v_now
      and (r.credit_expires_at is null or r.credit_expires_at > v_now)
  ), 0))::bigint
  into v_purchased_balance
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id and l.bucket = 'purchased';

  select greatest(0, coalesce(sum(l.credits_delta) filter (
    where l.expires_at is null or l.expires_at > v_now
  ), 0) - coalesce((
    select sum(r.credits)::bigint from public.ai_credit_reservations r
    where r.tenant_id = p_tenant_id and r.bucket = 'admin'
      and r.status = 'reserved' and r.expires_at > v_now
      and (r.credit_expires_at is null or r.credit_expires_at > v_now)
  ), 0))::bigint
  into v_admin_balance
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id and l.bucket = 'admin';

  v_bucket_balances := jsonb_build_object(
    'included', greatest(0, v_included_balance - v_reserved_included),
    'purchased', v_purchased_balance,
    'admin', v_admin_balance,
    'unmetered', null
  );

  select coalesce(jsonb_object_agg(t.task, t.credits), '{}'::jsonb)
  into v_by_task
  from (
    select coalesce(l.task, original.task) as task,
      greatest(0, -sum(l.credits_delta))::bigint as credits
    from public.ai_credit_ledger l
    left join public.ai_credit_ledger original
      on l.entry_type = 'refund' and original.tenant_id = l.tenant_id
      and original.idempotency_key = 'ai-generation:' || l.reference_id
      and original.month = l.month and original.bucket = l.bucket
      and original.entry_type = 'usage'
    where l.tenant_id = p_tenant_id
      and l.month = v_month
      and l.bucket = 'included'
      and coalesce(l.task, original.task) is not null
      and l.entry_type in ('usage', 'refund')
    group by coalesce(l.task, original.task)
  ) t;

  select max(l.created_at) into v_updated_at
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id and l.month = v_month
    and l.bucket = 'included' and l.entry_type in ('usage', 'refund');

  select count(*) into v_total_entries
  from public.ai_credit_ledger l
  where l.tenant_id = p_tenant_id;

  v_limit := p_limit;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'entryType', e.entry_type,
    'bucket', e.bucket,
    'creditsDelta', e.credits_delta,
    'month', e.month,
    'task', e.task,
    'referenceId', e.reference_id,
    'reason', e.reason,
    'actorId', e.actor_id,
    'createdAt', e.created_at,
    'expiresAt', e.expires_at
  ) order by e.created_at desc, e.id desc), '[]'::jsonb)
  into v_entries
  from (
    select l.id, l.entry_type, l.bucket, l.credits_delta, l.month, l.task,
      l.reference_id, l.reason, l.actor_id, l.created_at, l.expires_at
    from public.ai_credit_ledger l
    where l.tenant_id = p_tenant_id
    order by l.created_at desc, l.id desc
    limit v_limit
  ) e;

  if v_included is null then
    v_remaining := null;
  else
    v_remaining := greatest(0, least(v_included::bigint - v_used - v_reserved_included, v_included_balance - v_reserved_included));
  end if;

  return jsonb_build_object(
    'available', true,
    'subscriptionAvailable', v_has_subscription,
    'entitlementActive', v_entitlement_active,
    'subscription', case when v_has_subscription then jsonb_build_object(
      'status', v_subscription.status,
      'planVersionId', v_subscription.plan_version_id,
      'billingInterval', v_subscription.billing_interval,
      'trialUsed', v_subscription.trial_used,
      'trialStartedAt', v_subscription.trial_started_at,
      'trialEndsAt', v_subscription.trial_ends_at,
      'currentPeriodStart', v_subscription.current_period_start,
      'currentPeriodEnd', v_subscription.current_period_end,
      'graceEndsAt', v_subscription.grace_ends_at,
      'cancelAtPeriodEnd', v_subscription.cancel_at_period_end,
      'cancelledAt', v_subscription.cancelled_at,
      'revision', v_subscription.revision
    ) else null end,
    'plan', case when v_has_plan then jsonb_build_object(
      'id', v_plan.plan_id,
      'name', v_plan_name,
      'status', v_plan_status,
      'version', v_plan.version,
      'currency', v_plan.currency,
      'monthlyPricePaise', v_plan.monthly_price_paise,
      'annualPricePaise', v_plan.annual_price_paise,
      'includedAiCredits', v_plan.included_ai_credits,
      'trialDays', v_plan.trial_days,
      'entitlements', v_plan.entitlements
    ) else null end,
    'aiCredits', jsonb_build_object(
      'month', v_month,
      'includedCredits', v_included,
      'usedCredits', v_used,
      'remainingIncludedCredits', v_remaining,
      'byTask', v_by_task,
      'updatedAt', v_updated_at,
      'bucketBalances', v_bucket_balances,
      'enforcementEnabled', v_enforcement
    ),
    'entries', v_entries,
    'totalEntries', v_total_entries
  );
end;
$$;


revoke all on function public.recruitos_ai_credit_grant_admin(uuid,text,integer,text,text,timestamptz) from public, anon, authenticated;
revoke all on function public.recruitos_ai_credit_revoke_admin(uuid,text,uuid,integer,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_ai_credit_grant_admin(uuid,text,integer,text,text,timestamptz) to service_role;
grant execute on function public.recruitos_ai_credit_revoke_admin(uuid,text,uuid,integer,text,text) to service_role;
revoke all on function public.recruitos_ai_credit_reserve(uuid,text,text,text,integer,integer,boolean,text,integer) from public, anon, authenticated;
grant execute on function public.recruitos_ai_credit_reserve(uuid,text,text,text,integer,integer,boolean,text,integer) to service_role;
revoke all on function public.recruitos_ai_credit_settle_reservation(uuid,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_ai_credit_settle_reservation(uuid,text,text) to service_role;
revoke all on function public.recruitos_billing_read(uuid,text,integer) from public, anon, authenticated;
grant execute on function public.recruitos_billing_read(uuid,text,integer) to service_role;

comment on table public.ai_credit_reservation_allocations is
  'Append-only FIFO allocation from a purchased/admin grant ledger entry to a durable AI reservation. Released/expired reservations return the lot capacity; refunded committed generations restore it until the original expiry.';
comment on function public.recruitos_ai_credit_grant_admin(uuid,text,integer,text,text,timestamptz) is
  'Owner-approved, tenant-locked positive admin credit grant with mandatory expiry and exact idempotency.';
comment on function public.recruitos_ai_credit_revoke_admin(uuid,text,uuid,integer,text,text) is
  'Owner-approved, tenant-locked revocation of only unspent credits from one admin grant lot.';
comment on function public.recruitos_ai_credit_grant_available(uuid,uuid) is
  'Returns unspent, unreserved, unexpired credits for one purchase/admin grant after allocations, refunds, and explicit revocations.';
