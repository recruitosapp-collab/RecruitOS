-- Serialize post-timeout import reconciliation with the atomic import transaction.
-- The same tenant advisory lock is taken by recruitos_apply_data_migration_import.
-- This is read-only and does not mutate production data or job state.

create or replace function public.recruitos_reconcile_data_migration_import(
  p_tenant_id uuid,
  p_job_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_job public.data_migration_jobs%rowtype;
begin
  if p_tenant_id is null or p_job_id is null then
    raise exception 'Invalid data migration reconciliation request' using errcode = '22023';
  end if;

  -- Wait for any import RPC for this tenant to commit or roll back before
  -- observing the job row. A plain SELECT can see the previous committed
  -- 'previewed' state while an import transaction is still in flight.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('recruitos-data-migration:' || p_tenant_id::text, 0)
  );

  select * into v_job
  from public.data_migration_jobs
  where tenant_id = p_tenant_id and id = p_job_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('settled', true, 'job', null);
  end if;
  if v_job.operation <> 'import' then
    raise exception 'Only import jobs can be reconciled' using errcode = '22023';
  end if;

  return pg_catalog.jsonb_build_object(
    'settled', true,
    'job', pg_catalog.to_jsonb(v_job)
  );
end;
$$;

revoke all on function public.recruitos_reconcile_data_migration_import(uuid,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.recruitos_reconcile_data_migration_import(uuid,uuid)
  to service_role;

comment on function public.recruitos_reconcile_data_migration_import(uuid,uuid) is
  'Read-only tenant-scoped import outcome reconciliation. Uses the same tenant advisory transaction lock and row lock as import commit so the returned job state is settled after any in-flight transaction.';
