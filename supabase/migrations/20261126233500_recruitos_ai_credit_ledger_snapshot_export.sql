-- Snapshot-consistent AI credit ledger export.
-- The export RPC and every INSERT serialize on the same per-tenant transaction lock.

do $migration$
begin
  if pg_catalog.to_regclass('public.ai_credit_ledger') is null then
    raise exception 'public.ai_credit_ledger must exist before snapshot export is installed';
  end if;
end;
$migration$;

create or replace function public.recruitos_ai_credit_ledger_serialize_insert()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $function$
begin
  if new.tenant_id is null then
    raise exception 'AI credit ledger tenant is required';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('ai-credit-ledger:' || new.tenant_id::text)
  );
  return new;
end;
$function$;

drop trigger if exists recruitos_ai_credit_ledger_serialize_insert on public.ai_credit_ledger;
create trigger recruitos_ai_credit_ledger_serialize_insert
before insert on public.ai_credit_ledger
for each row
execute function public.recruitos_ai_credit_ledger_serialize_insert();

create or replace function public.recruitos_export_ai_credit_ledger(
  p_tenant_id uuid,
  p_limit integer default 10000
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_total integer;
  v_entries jsonb;
begin
  if p_tenant_id is null
     or p_limit is null
     or p_limit < 1
     or p_limit > 10000 then
    raise exception 'Invalid AI credit ledger snapshot arguments';
  end if;

  -- This lock is shared with usage, adjustment, restore-import and INSERT-trigger writers.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('ai-credit-ledger:' || p_tenant_id::text)
  );

  select count(*)::integer
    into v_total
  from public.ai_credit_ledger
  where tenant_id = p_tenant_id;

  if v_total > p_limit then
    raise exception 'AI credit ledger snapshot exceeds the configured entry limit';
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.to_jsonb(entry)
      order by entry.created_at asc, entry.id asc
    ),
    '[]'::jsonb
  )
    into v_entries
  from (
    select
      id,
      tenant_id,
      entry_type,
      bucket,
      credits_delta,
      month,
      task,
      idempotency_key,
      reference_id,
      reason,
      actor_id,
      created_at,
      expires_at
    from public.ai_credit_ledger
    where tenant_id = p_tenant_id
    order by created_at asc, id asc
  ) as entry;

  return pg_catalog.jsonb_build_object(
    'total', v_total,
    'entries', v_entries
  );
end;
$function$;

revoke all on function public.recruitos_export_ai_credit_ledger(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.recruitos_export_ai_credit_ledger(uuid, integer)
  to service_role;

revoke all on function public.recruitos_ai_credit_ledger_serialize_insert()
  from public, anon, authenticated, service_role;

comment on function public.recruitos_ai_credit_ledger_serialize_insert() is
  'Serializes every AI credit ledger insert with the tenant-scoped advisory transaction lock used by ledger writers and snapshot export.';

comment on function public.recruitos_export_ai_credit_ledger(uuid, integer) is
  'Returns a bounded, deterministic tenant AI credit ledger snapshot while holding the shared advisory transaction lock; service_role only.';
