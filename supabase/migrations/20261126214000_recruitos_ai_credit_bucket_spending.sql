-- RecruitOS AI credit bucket spend order.
-- Draft additive migration: do not apply to production/shared databases.
-- Finite plans spend included monthly credits, then non-expiring admin grants,
-- then non-expiring purchased top-ups. Unlimited plans remain unmetered.
-- This migration does not create purchases, initiate checkout, or change payments.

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
  v_admin_balance bigint := 0;
  v_purchased_balance bigint := 0;
  v_available_balance bigint := 0;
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

  select coalesce(sum(credits_delta), 0)::bigint into v_included_balance
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id
    and bucket = 'included'
    and month = p_month
    and (expires_at is null or expires_at > now());

  -- Admin support grants and purchased top-ups are spendable only while non-expiring.
  -- Expiring non-included lots remain untouched until lot-aware expiry attribution is implemented.
  select coalesce(sum(credits_delta), 0)::bigint into v_admin_balance
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id
    and bucket = 'admin'
    and expires_at is null;

  select coalesce(sum(credits_delta), 0)::bigint into v_purchased_balance
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id
    and bucket = 'purchased'
    and expires_at is null;

  v_available_balance := greatest(v_included_balance, 0)
    + greatest(v_admin_balance, 0)
    + greatest(v_purchased_balance, 0);

  -- Finite-plan order: expiring monthly included credits, admin support grants, then paid top-ups.
  -- Unlimited plans keep using the unmetered bucket and preserve separately held top-ups.
  if p_included_credits is null then
    v_bucket := 'unmetered';
  elsif v_included_balance >= p_credits then
    v_bucket := 'included';
  elsif v_admin_balance >= p_credits then
    v_bucket := 'admin';
  elsif v_purchased_balance >= p_credits then
    v_bucket := 'purchased';
  elsif p_enforcement_enabled then
    return jsonb_build_object(
      'blocked', true,
      'reason', 'AI credits exhausted',
      'availableCredits', greatest(v_available_balance, 0)
    );
  else
    v_bucket := 'unmetered';
  end if;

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

revoke execute on function public.recruitos_ai_credit_reserve(uuid, text, text, text, integer, integer, integer, boolean, text) from public, anon, authenticated;
grant execute on function public.recruitos_ai_credit_reserve(uuid, text, text, text, integer, integer, integer, boolean, text) to service_role;
