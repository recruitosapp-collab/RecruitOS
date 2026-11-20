-- RecruitOS AI credit ledger: append-only tenant ledger with database-atomic idempotency.
-- The private pilot uses the server's service_role key. Browser roles receive no access.

create table if not exists public.ai_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete cascade,
  entry_type text not null check (entry_type in ('included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration')),
  bucket text not null check (bucket in ('included', 'purchased', 'admin', 'unmetered')),
  credits_delta integer not null check (credits_delta <> 0),
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  task text,
  idempotency_key text not null,
  reference_id text,
  reason text,
  actor_id text,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  unique (tenant_id, idempotency_key)
);

create index if not exists ai_credit_ledger_tenant_created_idx
  on public.ai_credit_ledger (tenant_id, created_at desc);
create index if not exists ai_credit_ledger_tenant_month_idx
  on public.ai_credit_ledger (tenant_id, month);

alter table public.ai_credit_ledger enable row level security;
revoke all on table public.ai_credit_ledger from public, anon, authenticated;
grant select, insert on table public.ai_credit_ledger to service_role;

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
  if p_tenant_id is null or p_month !~ '^\d{4}-\d{2}$' or p_task not in ('match', 'jd', 'cv', 'email')
     or p_generation_id is null or length(p_generation_id) < 1 or length(p_generation_id) > 128
     or p_included_credits is null or p_included_credits < 0 or p_prior_usage_credits is null or p_prior_usage_credits < 0 then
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

  if p_included_credits > 0 then
    insert into public.ai_credit_ledger (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, reason, expires_at)
    values (p_tenant_id, 'included_grant', 'included', p_included_credits, p_month, v_grant_key, 'Monthly plan included credits', v_grant_expires)
    on conflict (tenant_id, idempotency_key) do nothing;
  end if;

  -- Backfill legacy monthly-meter usage once, when the first cloud grant is created.
  if p_prior_usage_credits > 0 then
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

  if p_enforcement_enabled and v_included_balance < 1 then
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
begin
  if p_tenant_id is null or p_credits_delta is null or p_credits_delta = 0 or abs(p_credits_delta) > 10000
     or p_reason is null or length(trim(p_reason)) < 3 or length(trim(p_reason)) > 300
     or p_idempotency_key is null or length(p_idempotency_key) < 1 or length(p_idempotency_key) > 128 then
    raise exception 'Invalid AI credit adjustment arguments';
  end if;

  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));

  insert into public.ai_credit_ledger (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, reason, actor_id)
  values (p_tenant_id, 'admin_adjustment', 'admin', p_credits_delta, to_char(now() at time zone 'UTC', 'YYYY-MM'), p_idempotency_key, trim(p_reason), p_actor_id)
  on conflict (tenant_id, idempotency_key) do nothing
  returning * into v_entry;

  if v_entry.id is null then
    v_duplicate := true;
    select * into v_entry
    from public.ai_credit_ledger
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  end if;

  return jsonb_build_object('duplicate', v_duplicate, 'entry', to_jsonb(v_entry));
end;
$$;

revoke execute on function public.recruitos_ai_credit_record_usage(uuid, text, text, text, integer, integer, boolean) from public, anon, authenticated;
revoke execute on function public.recruitos_ai_credit_adjust(uuid, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.recruitos_ai_credit_record_usage(uuid, text, text, text, integer, integer, boolean) to service_role;
grant execute on function public.recruitos_ai_credit_adjust(uuid, integer, text, text, text) to service_role;

comment on table public.ai_credit_ledger is
  'Append-only, tenant-scoped AI credits ledger. Server/service_role only; idempotency is enforced by a tenant-scoped unique key and RPC transaction.';
