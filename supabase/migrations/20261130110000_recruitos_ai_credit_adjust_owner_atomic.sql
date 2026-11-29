-- Owner-authorized, tenant-atomic AI credit adjustments for the Worker billing route.
-- Draft only. Validate after Preview tenant isolation, backup and rollback are proven.
do $migration$
begin
  if pg_catalog.to_regclass('public.ai_credit_ledger') is null
    or pg_catalog.to_regprocedure('public.recruitos_assert_subscription_owner(uuid,text)') is null then
    raise exception 'AI credit ledger and subscription owner assertion must exist before this migration';
  end if;
end;
$migration$;

create or replace function public.recruitos_ai_credit_adjust_as_owner(
  p_tenant_id uuid,
  p_credits_delta integer,
  p_reason text,
  p_actor_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_entry public.ai_credit_ledger%rowtype;
  v_duplicate boolean := false;
  v_admin_balance bigint := 0;
  v_reason text := pg_catalog.btrim(p_reason);
begin
  if p_tenant_id is null
    or p_credits_delta is null
    or p_credits_delta = 0
    or p_credits_delta < -10000
    or p_credits_delta > 10000
    or p_actor_id is null
    or p_actor_id !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$'
    or v_reason is null
    or pg_catalog.char_length(v_reason) not between 3 and 300
    or v_reason ~ '[[:cntrl:]]'
    or p_idempotency_key is null
    or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid owner AI credit adjustment arguments' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);

  insert into public.ai_credit_ledger
    (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, reason, actor_id)
  values
    (p_tenant_id, 'admin_adjustment', 'admin', p_credits_delta,
     pg_catalog.to_char(pg_catalog.statement_timestamp() at time zone 'UTC', 'YYYY-MM'),
     p_idempotency_key, v_reason, p_actor_id)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_entry;

  if v_entry.id is null then
    v_duplicate := true;
    select * into v_entry
    from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key
    for update;

    if not found
      or v_entry.entry_type <> 'admin_adjustment'
      or v_entry.bucket <> 'admin'
      or v_entry.credits_delta <> p_credits_delta
      or v_entry.reason is distinct from v_reason
      or v_entry.actor_id is distinct from p_actor_id then
      raise exception 'AI credit adjustment idempotency key conflict' using errcode = '23505';
    end if;
  end if;

  if not v_duplicate then
    select coalesce(sum(credits_delta), 0)::bigint into v_admin_balance
    from public.ai_credit_ledger
    where tenant_id = p_tenant_id and bucket = 'admin';
    if v_admin_balance < 0 then
      raise exception 'Admin AI credit balance cannot become negative' using errcode = '23514';
    end if;
  end if;

  return pg_catalog.jsonb_build_object('duplicate', v_duplicate, 'entry', pg_catalog.to_jsonb(v_entry));
end;
$$;

revoke all on function public.recruitos_ai_credit_adjust_as_owner(uuid, integer, text, text, text)
  from public, anon, authenticated;
grant execute on function public.recruitos_ai_credit_adjust_as_owner(uuid, integer, text, text, text)
  to service_role;

comment on function public.recruitos_ai_credit_adjust_as_owner(uuid, integer, text, text, text) is
  'Atomically verifies active workspace owner membership, locks the tenant AI-credit ledger, and applies an idempotent admin adjustment.';
