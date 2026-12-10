-- Reject conflicting reuse of an AI credit adjustment idempotency key.
-- Tenant lock + unique (tenant_id, idempotency_key) keep this decision atomic.
create or replace function public.recruitos_ai_credit_adjust(
  p_tenant_id uuid,
  p_credits_delta integer,
  p_reason text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_entry public.ai_credit_ledger%rowtype;
  v_duplicate boolean := false;
  v_conflict boolean := false;
  v_reason text := trim(coalesce(p_reason, ''));
  v_month text := to_char(now() at time zone 'UTC', 'YYYY-MM');
begin
  if p_tenant_id is null
     or p_credits_delta is null
     or p_credits_delta = 0
     or abs(p_credits_delta) > 10000
     or length(v_reason) < 3
     or length(v_reason) > 300
     or p_idempotency_key is null
     or length(p_idempotency_key) < 1
     or length(p_idempotency_key) > 128 then
    raise exception 'Invalid AI credit adjustment arguments';
  end if;

  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));

  insert into public.ai_credit_ledger (
    tenant_id, entry_type, bucket, credits_delta, month,
    idempotency_key, reason, actor_id
  )
  values (
    p_tenant_id, 'admin_adjustment', 'admin', p_credits_delta,
    v_month,
    p_idempotency_key, v_reason, p_actor_id
  )
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_entry;

  if v_entry.id is null then
    v_duplicate := true;
    select * into v_entry
    from public.ai_credit_ledger
    where tenant_id = p_tenant_id
      and idempotency_key = p_idempotency_key;

    if not found then
      raise exception 'AI credit adjustment idempotency record disappeared';
    end if;

    v_conflict :=
      v_entry.entry_type is distinct from 'admin_adjustment'
      or v_entry.bucket is distinct from 'admin'
      or v_entry.credits_delta is distinct from p_credits_delta
      or v_entry.month is distinct from v_month
      or v_entry.reason is distinct from v_reason
      or v_entry.actor_id is distinct from p_actor_id;
  end if;

  return jsonb_build_object(
    'duplicate', v_duplicate,
    'conflict', v_conflict,
    'entry', to_jsonb(v_entry)
  );
end;
$$;

revoke execute on function public.recruitos_ai_credit_adjust(uuid, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.recruitos_ai_credit_adjust(uuid, integer, text, text, text) to service_role;

comment on function public.recruitos_ai_credit_adjust(uuid, integer, text, text, text) is
  'Tenant-locked AI credit adjustment. Exact replay including UTC month is idempotent; reuse with a different amount, month, reason, actor, type or bucket returns conflict=true without writing.';
