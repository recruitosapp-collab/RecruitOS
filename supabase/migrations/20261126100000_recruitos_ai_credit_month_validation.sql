-- Validate the full calendar month at the database boundary for AI usage writes.
-- NOT VALID avoids blocking rollout on any pre-existing malformed rows while enforcing all new writes.
-- Audit existing rows and validate this constraint after any legacy values have been reviewed.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.ai_credit_ledger'::regclass
      and conname = 'ai_credit_ledger_month_calendar_check'
  ) then
    alter table public.ai_credit_ledger
      add constraint ai_credit_ledger_month_calendar_check
      check (
        month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
        and left(month, 4) <> '0000'
      ) not valid;
  end if;
end;
$$;

create or replace function public.recruitos_ai_credit_record_usage(
  p_tenant_id uuid,
  p_month text,
  p_task text,
  p_generation_id text,
  p_included_credits integer,
  p_prior_usage_credits integer default 0,
  p_enforcement_enabled boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_usage_key text := 'ai-generation:' || p_generation_id;
  v_grant_key text := 'included-grant:' || p_month;
  v_grant_expires timestamptz;
  v_included_balance integer := 0;
  v_bucket text;
  v_entry public.ai_credit_ledger%rowtype;
  v_duplicate boolean := false;
  v_included_legacy integer;
  v_legacy_overage integer;
begin
  if p_tenant_id is null
     or p_month is null
     or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
     or left(p_month, 4) = '0000'
     or p_task is null
     or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id is null
     or length(p_generation_id) < 1
     or length(p_generation_id) > 128
     or (p_included_credits is not null and p_included_credits < 0)
     or p_prior_usage_credits is null
     or p_prior_usage_credits < 0 then
    raise exception 'Invalid AI credit usage arguments';
  end if;

  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));

  select * into v_entry
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id and idempotency_key = v_usage_key;
  if found then
    return jsonb_build_object('duplicate', true, 'entry', to_jsonb(v_entry));
  end if;

  v_grant_expires := ((to_date(p_month || '-01', 'YYYY-MM-DD') + interval '1 month')::timestamp at time zone 'UTC');

  if p_included_credits is not null and p_included_credits > 0 then
    insert into public.ai_credit_ledger (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, reason, expires_at)
    values (p_tenant_id, 'included_grant', 'included', p_included_credits, p_month, v_grant_key, 'Monthly plan included credits', v_grant_expires)
    on conflict (tenant_id, idempotency_key) do nothing;
  end if;

  -- Backfill legacy monthly-meter usage once, when the first cloud grant is created.
  if p_included_credits is not null and p_prior_usage_credits > 0 then
    v_included_legacy := least(p_prior_usage_credits, p_included_credits);
    v_legacy_overage := greatest(p_prior_usage_credits - p_included_credits, 0);
    if v_included_legacy > 0 then
      insert into public.ai_credit_ledger (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, task, reason, expires_at)
      values (p_tenant_id, 'usage', 'included', -v_included_legacy, p_month, 'legacy-usage:' || p_month, 'legacy', 'Migrated prior monthly usage', v_grant_expires)
      on conflict (tenant_id, idempotency_key) do nothing;
    end if;
    if v_legacy_overage > 0 then
      insert into public.ai_credit_ledger (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, task, reason)
      values (p_tenant_id, 'usage', 'unmetered', -v_legacy_overage, p_month, 'legacy-overage:' || p_month, 'legacy', 'Migrated prior usage beyond included credits')
      on conflict (tenant_id, idempotency_key) do nothing;
    end if;
  end if;

  select coalesce(sum(credits_delta), 0)::integer into v_included_balance
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id
    and bucket = 'included'
    and (expires_at is null or expires_at > now());

  if p_enforcement_enabled and p_included_credits is not null and v_included_balance < 1 then
    return jsonb_build_object('blocked', true, 'reason', 'AI credits exhausted');
  end if;

  v_bucket := case when v_included_balance >= 1 then 'included' else 'unmetered' end;

  insert into public.ai_credit_ledger (tenant_id, entry_type, bucket, credits_delta, month, task, idempotency_key, reference_id, reason, expires_at)
  values (p_tenant_id, 'usage', v_bucket, -1, p_month, p_task, v_usage_key, p_generation_id, 'Successful local AI generation',
    case when v_bucket = 'included' then v_grant_expires else null end)
  returning * into v_entry;

  return jsonb_build_object('duplicate', v_duplicate, 'entry', to_jsonb(v_entry));
end;
$$;

revoke execute on function public.recruitos_ai_credit_record_usage(uuid, text, text, text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.recruitos_ai_credit_record_usage(uuid, text, text, text, integer, integer, boolean) to service_role;
