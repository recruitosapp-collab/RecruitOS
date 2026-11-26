-- RecruitOS cloud AI credit reservation lifecycle.
-- Draft migration only: do not apply to production/shared databases without reviewed staging validation.
-- All operations serialize per tenant and append ledger events; no ledger UPDATE/DELETE is used.

alter table public.ai_credit_ledger
  drop constraint if exists ai_credit_ledger_entry_type_check;

alter table public.ai_credit_ledger
  add constraint ai_credit_ledger_entry_type_check
  check (entry_type in (
    'included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment',
    'expiration', 'reservation', 'reservation_release'
  )) not valid;

alter table public.ai_credit_ledger
  drop constraint if exists ai_credit_ledger_reservation_shape_check;

alter table public.ai_credit_ledger
  add constraint ai_credit_ledger_reservation_shape_check
  check (
    (entry_type <> 'reservation' or (credits_delta < 0 and nullif(trim(reference_id), '') is not null))
    and
    (entry_type <> 'reservation_release' or (credits_delta > 0 and nullif(trim(reference_id), '') is not null))
  ) not valid;

create index if not exists ai_credit_ledger_generation_lookup_idx
  on public.ai_credit_ledger (tenant_id, reference_id, entry_type)
  where entry_type in ('reservation', 'reservation_release', 'usage', 'refund');

create or replace function public.recruitos_ai_credit_reserve(
  p_tenant_id uuid,
  p_month text,
  p_task text,
  p_generation_id text,
  p_credits integer default 1,
  p_included_credits integer default null,
  p_prior_usage_credits integer default 0,
  p_enforcement_enabled boolean default false,
  p_actor_id text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_reservation public.ai_credit_ledger%rowtype;
  v_grant public.ai_credit_ledger%rowtype;
  v_entry public.ai_credit_ledger%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_release public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_reservation_key text;
  v_usage_key text;
  v_release_key text;
  v_refund_key text;
  v_grant_key text;
  v_grant_expires timestamptz;
  v_included_balance bigint := 0;
  v_included_legacy integer := 0;
  v_legacy_overage integer := 0;
  v_bucket text;
  v_status text;
  v_has_usage boolean := false;
  v_has_release boolean := false;
  v_has_refund boolean := false;
begin
  if p_tenant_id is null
     or p_month is null
     or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
     or left(p_month, 4) = '0000'
     or p_task is null
     or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id is null
     or p_generation_id <> trim(p_generation_id)
     or length(p_generation_id) < 1
     or length(p_generation_id) > 128
     or p_generation_id ~ '[^A-Za-z0-9._:-]'
     or p_credits is null
     or p_credits < 1
     or p_credits > 10000
     or (p_included_credits is not null and p_included_credits < 0)
     or p_prior_usage_credits is null
     or p_prior_usage_credits < 0
     or p_enforcement_enabled is null
     or p_actor_id is null or length(trim(p_actor_id)) < 1 or length(p_actor_id) > 128 then
    raise exception 'Invalid AI credit reservation arguments';
  end if;

  v_reservation_key := 'ai-reservation:' || p_generation_id;
  v_usage_key := 'ai-generation:' || p_generation_id;
  v_release_key := 'ai-reservation-release:' || p_generation_id;
  v_refund_key := 'ai-refund:' || p_generation_id;
  v_grant_key := 'included-grant:' || p_month;

  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));

  select * into v_reservation
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and idempotency_key = v_reservation_key
  for update;

  if found then
    if v_reservation.entry_type <> 'reservation'
       or v_reservation.credits_delta <> -p_credits
       or v_reservation.month <> p_month
       or v_reservation.task <> p_task
       or v_reservation.reference_id <> p_generation_id
       or v_reservation.actor_id is distinct from p_actor_id then
      raise exception 'AI reservation idempotency key was reused with different details';
    end if;

    select * into v_usage from public.ai_credit_ledger
      where tenant_id = p_tenant_id and idempotency_key = v_usage_key;
    v_has_usage := found;
    select * into v_release from public.ai_credit_ledger
      where tenant_id = p_tenant_id and idempotency_key = v_release_key;
    v_has_release := found;
    select * into v_refund from public.ai_credit_ledger
      where tenant_id = p_tenant_id and idempotency_key = v_refund_key;
    v_has_refund := found;

    if v_has_usage and (
      v_usage.entry_type <> 'usage'
      or v_usage.credits_delta <> v_reservation.credits_delta
      or v_usage.bucket <> v_reservation.bucket
      or v_usage.month <> v_reservation.month
      or v_usage.task <> v_reservation.task
      or v_usage.reference_id <> p_generation_id
    ) then
      raise exception 'AI reservation usage entry is inconsistent';
    end if;
    if v_has_release and (
      v_release.entry_type <> 'reservation_release'
      or v_release.credits_delta <> -v_reservation.credits_delta
      or v_release.bucket <> v_reservation.bucket
      or v_release.month <> v_reservation.month
      or v_release.task <> v_reservation.task
      or v_release.reference_id <> p_generation_id
    ) then
      raise exception 'AI reservation release entry is inconsistent';
    end if;
    if v_has_refund and (
      v_refund.entry_type <> 'refund'
      or v_refund.credits_delta <> -v_reservation.credits_delta
      or v_refund.bucket <> v_reservation.bucket
      or v_refund.month <> v_reservation.month
      or v_refund.task <> v_reservation.task
      or v_refund.reference_id <> p_generation_id
      or v_refund.actor_id is null
      or length(trim(v_refund.actor_id)) = 0
      or v_refund.reason is null
      or position(' [approval-ref: ' in v_refund.reason) = 0
    ) then
      raise exception 'AI reservation refund entry is inconsistent';
    end if;
    if v_has_usage and (not v_has_release or v_release.reason is distinct from 'Released reservation when settling successful AI generation') then
      raise exception 'AI reservation settlement is missing its matching release';
    end if;
    if v_has_release and not v_has_usage
       and v_release.reason is not distinct from 'Released reservation when settling successful AI generation' then
      raise exception 'AI reservation settlement is missing its usage debit';
    end if;
    if v_has_release and not v_has_usage
       and (v_release.actor_id is null
         or length(trim(v_release.actor_id)) = 0
         or v_release.reason is null
         or position(' [approval-ref: ' in v_release.reason) = 0) then
      raise exception 'AI reservation release is missing owner approval attribution';
    end if;
    if v_has_refund and (not v_has_usage or not v_has_release) then
      raise exception 'AI reservation refund is missing its settled generation';
    end if;

    v_status := case
      when v_has_refund then 'refunded'
      when v_has_usage then 'settled'
      when v_has_release then 'released'
      else 'reserved'
    end;
    return jsonb_build_object('duplicate', true, 'status', v_status, 'entry', to_jsonb(v_reservation));
  end if;

  if exists (
    select 1 from public.ai_credit_ledger
    where tenant_id = p_tenant_id
      and idempotency_key in (v_usage_key, v_release_key, v_refund_key)
  ) then
    raise exception 'AI generation ledger contains an orphan lifecycle entry';
  end if;

  v_grant_expires := (
    (to_date(p_month || '-01', 'YYYY-MM-DD') + interval '1 month')::timestamp at time zone 'UTC'
  );

  if p_included_credits is not null and p_included_credits > 0 then
    insert into public.ai_credit_ledger (
      tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, reason, expires_at
    ) values (
      p_tenant_id, 'included_grant', 'included', p_included_credits, p_month,
      v_grant_key, 'Monthly plan included credits', v_grant_expires
    ) on conflict (tenant_id, idempotency_key) do nothing;

    select * into v_grant from public.ai_credit_ledger
      where tenant_id = p_tenant_id and idempotency_key = v_grant_key;
    if not found
       or v_grant.entry_type <> 'included_grant'
       or v_grant.bucket <> 'included'
       or v_grant.credits_delta <> p_included_credits
       or v_grant.month <> p_month then
      raise exception 'Monthly AI included-credit grant is inconsistent';
    end if;

    -- The old monthly meter may already be represented by usage ledger rows.
    -- Backfill only when this month has no usage entries, avoiding double-debiting
    -- generations that were recorded by the previous cloud usage RPC.
    if p_prior_usage_credits > 0 and not exists (
      select 1 from public.ai_credit_ledger
      where tenant_id = p_tenant_id and month = p_month and entry_type = 'usage'
    ) then
      v_included_legacy := least(p_prior_usage_credits, p_included_credits);
      v_legacy_overage := greatest(p_prior_usage_credits - p_included_credits, 0);

      if v_included_legacy > 0 then
        insert into public.ai_credit_ledger (
          tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, task, reason, expires_at
        ) values (
          p_tenant_id, 'usage', 'included', -v_included_legacy, p_month,
          'legacy-usage:' || p_month, 'legacy', 'Migrated prior monthly usage', v_grant_expires
        ) on conflict (tenant_id, idempotency_key) do nothing;

        select * into v_entry from public.ai_credit_ledger
          where tenant_id = p_tenant_id and idempotency_key = 'legacy-usage:' || p_month;
        if not found or v_entry.credits_delta <> -v_included_legacy or v_entry.bucket <> 'included' then
          raise exception 'Legacy included AI usage backfill is inconsistent';
        end if;
      end if;

      if v_legacy_overage > 0 then
        insert into public.ai_credit_ledger (
          tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, task, reason
        ) values (
          p_tenant_id, 'usage', 'unmetered', -v_legacy_overage, p_month,
          'legacy-overage:' || p_month, 'legacy', 'Migrated prior usage beyond included credits'
        ) on conflict (tenant_id, idempotency_key) do nothing;

        select * into v_entry from public.ai_credit_ledger
          where tenant_id = p_tenant_id and idempotency_key = 'legacy-overage:' || p_month;
        if not found or v_entry.credits_delta <> -v_legacy_overage or v_entry.bucket <> 'unmetered' then
          raise exception 'Legacy unmetered AI usage backfill is inconsistent';
        end if;
      end if;
    end if;
  end if;

  -- A zero-credit entitlement must not inherit unused credits from an older plan grant.
  if p_enforcement_enabled and p_included_credits = 0 then
    return jsonb_build_object(
      'blocked', true,
      'reason', 'AI credits exhausted',
      'availableCredits', 0
    );
  end if;

  select coalesce(sum(credits_delta), 0)::bigint into v_included_balance
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id
    and bucket = 'included'
    and month = p_month
    and (expires_at is null or expires_at > now());

  if p_enforcement_enabled and p_included_credits is not null and v_included_balance < p_credits then
    return jsonb_build_object(
      'blocked', true,
      'reason', 'AI credits exhausted',
      'availableCredits', greatest(v_included_balance, 0)
    );
  end if;

  -- Purchased/admin buckets are intentionally not spent until their commercial spend order is approved.
  v_bucket := case
    when p_included_credits is null then 'unmetered'
    when v_included_balance >= p_credits then 'included'
    else 'unmetered'
  end;

  insert into public.ai_credit_ledger (
    tenant_id, entry_type, bucket, credits_delta, month, task,
    idempotency_key, reference_id, reason, actor_id, expires_at
  ) values (
    p_tenant_id, 'reservation', v_bucket, -p_credits, p_month, p_task,
    v_reservation_key, p_generation_id, 'Reserved AI credits before generation',
    p_actor_id, case when v_bucket = 'included' then v_grant_expires else null end
  ) returning * into v_reservation;

  return jsonb_build_object('duplicate', false, 'status', 'reserved', 'entry', to_jsonb(v_reservation));
end;
$$;

create or replace function public.recruitos_ai_credit_settle(
  p_tenant_id uuid,
  p_generation_id text,
  p_actor_id text
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_reservation public.ai_credit_ledger%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_release public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_usage_key text;
  v_release_key text;
  v_refund_key text;
  v_has_usage boolean := false;
  v_has_release boolean := false;
  v_has_refund boolean := false;
begin
  if p_tenant_id is null or p_generation_id is null
     or p_generation_id <> trim(p_generation_id)
     or length(p_generation_id) < 1 or length(p_generation_id) > 128
     or p_generation_id ~ '[^A-Za-z0-9._:-]'
     or p_actor_id is null or length(trim(p_actor_id)) < 1 or length(p_actor_id) > 128 then
    raise exception 'Invalid AI credit settlement arguments';
  end if;

  v_usage_key := 'ai-generation:' || p_generation_id;
  v_release_key := 'ai-reservation-release:' || p_generation_id;
  v_refund_key := 'ai-refund:' || p_generation_id;

  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));

  select * into v_reservation from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = 'ai-reservation:' || p_generation_id
    for update;
  if not found or v_reservation.entry_type <> 'reservation' or v_reservation.credits_delta >= 0
     or v_reservation.actor_id is distinct from p_actor_id then
    raise exception 'Active AI credit reservation was not found for this actor';
  end if;

  select * into v_usage from public.ai_credit_ledger where tenant_id = p_tenant_id and idempotency_key = v_usage_key;
  v_has_usage := found;
  select * into v_release from public.ai_credit_ledger where tenant_id = p_tenant_id and idempotency_key = v_release_key;
  v_has_release := found;
  select * into v_refund from public.ai_credit_ledger where tenant_id = p_tenant_id and idempotency_key = v_refund_key;
  v_has_refund := found;

  if v_has_usage then
    if not v_has_release
       or v_release.entry_type <> 'reservation_release'
       or v_release.credits_delta <> -v_reservation.credits_delta
       or v_release.bucket <> v_reservation.bucket
       or v_release.month <> v_reservation.month
       or v_release.task <> v_reservation.task
       or v_release.reference_id <> p_generation_id
       or v_release.reason is distinct from 'Released reservation when settling successful AI generation'
       or v_usage.entry_type <> 'usage'
       or v_usage.credits_delta <> v_reservation.credits_delta
       or v_usage.bucket <> v_reservation.bucket
       or v_usage.month <> v_reservation.month
       or v_usage.task <> v_reservation.task
       or v_usage.reference_id <> p_generation_id
       or v_release.reason <> 'Released reservation when settling successful AI generation' then
      raise exception 'AI credit settlement history is inconsistent';
    end if;
    if v_has_refund then
      if v_refund.entry_type <> 'refund'
         or v_refund.credits_delta <> -v_reservation.credits_delta
         or v_refund.bucket <> v_reservation.bucket
         or v_refund.month <> v_reservation.month
         or v_refund.task <> v_reservation.task
         or v_refund.reference_id <> p_generation_id
         or v_refund.actor_id is null
         or length(trim(v_refund.actor_id)) = 0
         or v_refund.reason is null
         or position(' [approval-ref: ' in v_refund.reason) = 0 then
        raise exception 'AI credit refund history is inconsistent';
      end if;
      return jsonb_build_object('duplicate', true, 'status', 'refunded', 'entry', to_jsonb(v_usage));
    end if;
    return jsonb_build_object('duplicate', true, 'status', 'settled', 'entry', to_jsonb(v_usage));
  end if;

  if v_has_release then
    if v_release.reason is not distinct from 'Released reservation when settling successful AI generation' then
      raise exception 'AI credit settlement is missing its usage debit';
    end if;
    raise exception 'AI credit reservation was already released before settlement';
  end if;
  if v_has_refund then raise exception 'AI credit refund exists without a settled usage entry'; end if;

  insert into public.ai_credit_ledger (
    tenant_id, entry_type, bucket, credits_delta, month, task,
    idempotency_key, reference_id, reason, actor_id, expires_at
  ) values (
    p_tenant_id, 'reservation_release', v_reservation.bucket, -v_reservation.credits_delta,
    v_reservation.month, v_reservation.task, v_release_key, p_generation_id,
    'Released reservation when settling successful AI generation', p_actor_id, v_reservation.expires_at
  ) returning * into v_release;

  insert into public.ai_credit_ledger (
    tenant_id, entry_type, bucket, credits_delta, month, task,
    idempotency_key, reference_id, reason, actor_id, expires_at
  ) values (
    p_tenant_id, 'usage', v_reservation.bucket, v_reservation.credits_delta,
    v_reservation.month, v_reservation.task, v_usage_key, p_generation_id,
    'Successful AI generation (reservation settled)', p_actor_id, v_reservation.expires_at
  ) returning * into v_usage;

  return jsonb_build_object('duplicate', false, 'status', 'settled', 'entry', to_jsonb(v_usage));
end;
$$;

create or replace function public.recruitos_ai_credit_release(
  p_tenant_id uuid,
  p_generation_id text,
  p_reason text,
  p_approved_by text,
  p_approval_reference text
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_reservation public.ai_credit_ledger%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_release public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_release_key text;
  v_release_reason text;
  v_has_usage boolean := false;
  v_has_release boolean := false;
  v_has_refund boolean := false;
begin
  if p_tenant_id is null or p_generation_id is null
     or p_generation_id <> trim(p_generation_id)
     or length(p_generation_id) < 1 or length(p_generation_id) > 128
     or p_generation_id ~ '[^A-Za-z0-9._:-]'
     or p_reason is null or length(trim(p_reason)) < 3 or length(trim(p_reason)) > 160
     or p_approved_by is null or length(trim(p_approved_by)) < 1 or length(p_approved_by) > 128
     or p_approval_reference is null or length(trim(p_approval_reference)) < 1 or length(trim(p_approval_reference)) > 80 then
    raise exception 'Invalid AI credit reservation release approval arguments';
  end if;

  v_release_key := 'ai-reservation-release:' || p_generation_id;
  v_release_reason := trim(p_reason) || ' [approval-ref: ' || trim(p_approval_reference) || ']';
  if length(v_release_reason) > 300 then raise exception 'AI credit release approval details are too long'; end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));

  select * into v_reservation from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = 'ai-reservation:' || p_generation_id
    for update;
  if not found or v_reservation.entry_type <> 'reservation' or v_reservation.credits_delta >= 0 then
    raise exception 'AI credit reservation was not found';
  end if;

  select * into v_usage from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = 'ai-generation:' || p_generation_id;
  v_has_usage := found;
  select * into v_release from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = v_release_key;
  v_has_release := found;
  select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = 'ai-refund:' || p_generation_id;
  v_has_refund := found;

  if v_has_usage or v_has_refund then
    raise exception 'A settled AI generation cannot be released as a pre-success failure';
  end if;
  if v_has_release then
    if v_release.reason = 'Released reservation when settling successful AI generation' then
      raise exception 'AI credit settlement release is missing its usage debit';
    end if;
    if v_release.entry_type = 'reservation_release'
       and v_release.credits_delta = -v_reservation.credits_delta
       and v_release.bucket = v_reservation.bucket
       and v_release.month = v_reservation.month
       and v_release.task = v_reservation.task
       and v_release.reference_id = p_generation_id
       and v_release.reason = v_release_reason
       and v_release.actor_id = trim(p_approved_by) then
      return jsonb_build_object('duplicate', true, 'status', 'released', 'entry', to_jsonb(v_release));
    end if;
    raise exception 'AI reservation release idempotency key was reused with different approval details';
  end if;

  insert into public.ai_credit_ledger (
    tenant_id, entry_type, bucket, credits_delta, month, task,
    idempotency_key, reference_id, reason, actor_id, expires_at
  ) values (
    p_tenant_id, 'reservation_release', v_reservation.bucket, -v_reservation.credits_delta,
    v_reservation.month, v_reservation.task, v_release_key, p_generation_id,
    v_release_reason, trim(p_approved_by), v_reservation.expires_at
  ) returning * into v_release;

  return jsonb_build_object('duplicate', false, 'status', 'released', 'entry', to_jsonb(v_release));
end;
$$;

create or replace function public.recruitos_ai_credit_refund(
  p_tenant_id uuid,
  p_generation_id text,
  p_reason text,
  p_approved_by text,
  p_approval_reference text
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_reservation public.ai_credit_ledger%rowtype;
  v_usage public.ai_credit_ledger%rowtype;
  v_release public.ai_credit_ledger%rowtype;
  v_refund public.ai_credit_ledger%rowtype;
  v_refund_key text;
  v_refund_reason text;
  v_has_usage boolean := false;
  v_has_release boolean := false;
  v_has_refund boolean := false;
begin
  if p_tenant_id is null or p_generation_id is null
     or p_generation_id <> trim(p_generation_id)
     or length(p_generation_id) < 1 or length(p_generation_id) > 128
     or p_generation_id ~ '[^A-Za-z0-9._:-]'
     or p_reason is null or length(trim(p_reason)) < 3 or length(trim(p_reason)) > 160
     or p_approved_by is null or length(trim(p_approved_by)) < 1 or length(p_approved_by) > 128
     or p_approval_reference is null or length(trim(p_approval_reference)) < 1 or length(trim(p_approval_reference)) > 80 then
    raise exception 'Invalid AI credit refund approval arguments';
  end if;

  v_refund_key := 'ai-refund:' || p_generation_id;
  v_refund_reason := trim(p_reason) || ' [approval-ref: ' || trim(p_approval_reference) || ']';
  if length(v_refund_reason) > 300 then raise exception 'AI credit refund approval details are too long'; end if;

  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));

  select * into v_reservation from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = 'ai-reservation:' || p_generation_id
    for update;
  if not found or v_reservation.entry_type <> 'reservation' or v_reservation.credits_delta >= 0 then
    raise exception 'AI credit reservation was not found';
  end if;

  select * into v_usage from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = 'ai-generation:' || p_generation_id;
  v_has_usage := found;
  select * into v_release from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = 'ai-reservation-release:' || p_generation_id;
  v_has_release := found;
  select * into v_refund from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = v_refund_key;
  v_has_refund := found;

  if not v_has_usage or not v_has_release
     or v_usage.entry_type <> 'usage'
     or v_release.entry_type <> 'reservation_release'
     or v_release.reason is distinct from 'Released reservation when settling successful AI generation'
     or v_release.credits_delta <> -v_reservation.credits_delta
     or v_release.bucket <> v_reservation.bucket
     or v_release.month <> v_reservation.month
     or v_release.task <> v_reservation.task
     or v_release.reference_id <> p_generation_id
     or v_usage.credits_delta <> v_reservation.credits_delta
     or v_usage.bucket <> v_reservation.bucket
     or v_usage.month <> v_reservation.month
     or v_usage.task <> v_reservation.task
     or v_usage.reference_id <> p_generation_id then
    raise exception 'Only a verified settled AI generation can be refunded';
  end if;

  if v_has_refund then
    if v_refund.entry_type = 'refund'
       and v_refund.credits_delta = -v_reservation.credits_delta
       and v_refund.bucket = v_reservation.bucket
       and v_refund.month = v_reservation.month
       and v_refund.task = v_reservation.task
       and v_refund.reference_id = p_generation_id
       and v_refund.reason = v_refund_reason
       and v_refund.actor_id = trim(p_approved_by) then
      return jsonb_build_object('duplicate', true, 'status', 'refunded', 'entry', to_jsonb(v_refund));
    end if;
    raise exception 'AI credit refund idempotency key was reused with different approval details';
  end if;

  insert into public.ai_credit_ledger (
    tenant_id, entry_type, bucket, credits_delta, month, task,
    idempotency_key, reference_id, reason, actor_id, expires_at
  ) values (
    p_tenant_id, 'refund', v_reservation.bucket, -v_reservation.credits_delta,
    v_reservation.month, v_reservation.task, v_refund_key, p_generation_id,
    v_refund_reason, trim(p_approved_by), v_reservation.expires_at
  ) returning * into v_refund;

  return jsonb_build_object('duplicate', false, 'status', 'refunded', 'entry', to_jsonb(v_refund));
end;
$$;

revoke execute on function public.recruitos_ai_credit_reserve(uuid, text, text, text, integer, integer, integer, boolean, text) from public, anon, authenticated;
revoke execute on function public.recruitos_ai_credit_settle(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.recruitos_ai_credit_release(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.recruitos_ai_credit_refund(uuid, text, text, text, text) from public, anon, authenticated;

grant execute on function public.recruitos_ai_credit_reserve(uuid, text, text, text, integer, integer, integer, boolean, text) to service_role;
grant execute on function public.recruitos_ai_credit_settle(uuid, text, text) to service_role;
grant execute on function public.recruitos_ai_credit_release(uuid, text, text, text, text) to service_role;
grant execute on function public.recruitos_ai_credit_refund(uuid, text, text, text, text) to service_role;

comment on function public.recruitos_ai_credit_reserve(uuid, text, text, text, integer, integer, integer, boolean, text) is
  'Atomically reserves tenant AI credits before generation. Only service_role may execute; included credits are used first and purchased/admin buckets are not spent until an approved spend policy exists.';
comment on function public.recruitos_ai_credit_settle(uuid, text, text) is
  'Atomically releases a reservation hold and appends the successful usage debit. Only service_role may execute.';
comment on function public.recruitos_ai_credit_release(uuid, text, text, text, text) is
  'Atomically releases an outstanding reservation only when no successful usage debit exists and the workspace owner supplies a reason and approval reference. Only service_role may execute.';
comment on function public.recruitos_ai_credit_refund(uuid, text, text, text, text) is
  'Refunds a settled generation only with a server-verified human approval identity and approval reference. Only service_role may execute.';
