-- Harden idempotent AI-credit settlement against a pre-existing usage row whose
-- immutable accounting metadata does not match the durable reservation.
-- Draft only: apply and execute only in a disposable non-production database.
do $migration$
begin
  if pg_catalog.to_regclass('public.ai_credit_ledger') is null
     or pg_catalog.to_regclass('public.ai_credit_reservations') is null
     or pg_catalog.to_regprocedure('public.recruitos_ai_credit_settle_reservation(uuid,text,text)') is null then
    raise exception 'AI credit ledger and durable reservation migrations must be installed first';
  end if;
end;
$migration$;

create or replace function public.recruitos_ai_credit_settle_reservation(
  p_tenant_id uuid,
  p_generation_id text,
  p_outcome text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $function$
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

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('ai-credit-ledger:' || p_tenant_id::text)
  );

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
    -- Idempotency is valid only for the exact reservation/accounting event.
    -- Month, actor and credit-expiry mismatches must not be silently accepted.
    if v_entry.entry_type <> 'usage'
      or v_entry.reference_id is distinct from p_generation_id
      or v_entry.task is distinct from v_reservation.task
      or v_entry.bucket is distinct from v_reservation.bucket
      or v_entry.credits_delta <> -v_reservation.credits
      or v_entry.month is distinct from v_reservation.month
      or v_entry.actor_id is distinct from v_reservation.actor_id
      or v_entry.expires_at is distinct from v_reservation.credit_expires_at then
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
$function$;

revoke all on function public.recruitos_ai_credit_settle_reservation(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.recruitos_ai_credit_settle_reservation(uuid, text, text)
  to service_role;

comment on function public.recruitos_ai_credit_settle_reservation(uuid, text, text) is
  'Atomically commits one usage entry only when all immutable accounting metadata matches its tenant reservation; failure releases, retries are idempotent.';
