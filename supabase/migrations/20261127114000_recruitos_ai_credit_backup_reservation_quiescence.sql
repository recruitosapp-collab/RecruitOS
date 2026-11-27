-- Make AI credit backups/restores refuse to cross an in-flight generation.
-- The wrappers use the same tenant advisory lock as reservation, settlement,
-- ledger insert, export and import RPCs. They do not serialize reservation rows.

do $migration$
begin
  if pg_catalog.to_regclass('public.ai_credit_reservations') is null
     or pg_catalog.to_regclass('public.ai_credit_ledger') is null
     or pg_catalog.to_regprocedure('public.recruitos_export_ai_credit_ledger(uuid,integer)') is null
     or pg_catalog.to_regprocedure('public.recruitos_import_ai_credit_ledger(uuid,jsonb)') is null then
    raise exception 'AI credit reservation and ledger snapshot/import migrations must be installed first';
  end if;
end;
$migration$;

create or replace function public.recruitos_export_ai_credit_ledger_for_backup(
  p_tenant_id uuid,
  p_limit integer default 10000
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $function$
begin
  if p_tenant_id is null or p_limit is null or p_limit < 1 or p_limit > 10000 then
    raise exception 'Invalid AI credit backup snapshot arguments' using errcode = '22023';
  end if;

  -- Reserve/settle cannot start or finish between this check and the ledger snapshot.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('ai-credit-ledger:' || p_tenant_id::text)
  );

  if exists (
    select 1
    from public.ai_credit_reservations
    where tenant_id = p_tenant_id
      and status = 'reserved'
      and expires_at > pg_catalog.statement_timestamp()
  ) then
    raise exception 'AI credit backup is blocked while active generation reservations exist'
      using errcode = '55000';
  end if;

  return public.recruitos_export_ai_credit_ledger(p_tenant_id, p_limit);
end;
$function$;

create or replace function public.recruitos_import_ai_credit_ledger_for_restore(
  p_tenant_id uuid,
  p_entries jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $function$
begin
  if p_tenant_id is null then
    raise exception 'AI credit restore tenant is required' using errcode = '22023';
  end if;

  -- The readiness probe and final import both use this guard. A reservation
  -- created after the probe is caught again by the final transactional call.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('ai-credit-ledger:' || p_tenant_id::text)
  );

  if exists (
    select 1
    from public.ai_credit_reservations
    where tenant_id = p_tenant_id
      and status = 'reserved'
      and expires_at > pg_catalog.statement_timestamp()
  ) then
    raise exception 'AI credit restore is blocked while active generation reservations exist'
      using errcode = '55000';
  end if;

  return public.recruitos_import_ai_credit_ledger(p_tenant_id, p_entries);
end;
$function$;

revoke all on function public.recruitos_export_ai_credit_ledger_for_backup(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.recruitos_export_ai_credit_ledger_for_backup(uuid, integer)
  to service_role;

revoke all on function public.recruitos_import_ai_credit_ledger_for_restore(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.recruitos_import_ai_credit_ledger_for_restore(uuid, jsonb)
  to service_role;

comment on function public.recruitos_export_ai_credit_ledger_for_backup(uuid, integer) is
  'Exports a bounded tenant AI credit ledger only when no unexpired generation reservation is active; service_role only.';
comment on function public.recruitos_import_ai_credit_ledger_for_restore(uuid, jsonb) is
  'Imports a tenant AI credit ledger only when no unexpired generation reservation is active; service_role only.';
