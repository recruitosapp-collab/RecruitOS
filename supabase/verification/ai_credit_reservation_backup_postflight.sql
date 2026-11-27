-- Read-only catalog verification for reservation-aware AI credit backup/restore.
-- Run only in a disposable non-production database after the full migration chain.
with function_state as (
  select
    to_regprocedure('public.recruitos_export_ai_credit_ledger_for_backup(uuid,integer)') is not null as backup_export_exists,
    to_regprocedure('public.recruitos_import_ai_credit_ledger_for_restore(uuid,jsonb)') is not null as backup_restore_exists,
    coalesce(has_function_privilege('service_role', to_regprocedure('public.recruitos_export_ai_credit_ledger_for_backup(uuid,integer)'), 'EXECUTE'), false) as service_can_export,
    coalesce(has_function_privilege('service_role', to_regprocedure('public.recruitos_import_ai_credit_ledger_for_restore(uuid,jsonb)'), 'EXECUTE'), false) as service_can_restore,
    coalesce(has_function_privilege('anon', to_regprocedure('public.recruitos_export_ai_credit_ledger_for_backup(uuid,integer)'), 'EXECUTE'), false) as anon_can_export,
    coalesce(has_function_privilege('authenticated', to_regprocedure('public.recruitos_import_ai_credit_ledger_for_restore(uuid,jsonb)'), 'EXECUTE'), false) as authenticated_can_restore,
    coalesce((
      select bool_and(array_to_string(p.proconfig, ',') like '%search_path=pg_catalog, pg_temp%')
      from pg_proc p
      where p.oid in (
        to_regprocedure('public.recruitos_export_ai_credit_ledger_for_backup(uuid,integer)'),
        to_regprocedure('public.recruitos_import_ai_credit_ledger_for_restore(uuid,jsonb)')
      )
    ), false) as pinned_search_paths,
    coalesce((
      select bool_and(p.prosecdef = false)
      from pg_proc p
      where p.oid in (
        to_regprocedure('public.recruitos_export_ai_credit_ledger_for_backup(uuid,integer)'),
        to_regprocedure('public.recruitos_import_ai_credit_ledger_for_restore(uuid,jsonb)')
      )
    ), false) as security_invoker_only,
    coalesce((
      select position('pg_advisory_xact_lock' in p.prosrc) > 0
        and position('ai_credit_reservations' in p.prosrc) > 0
        and position('status = ''reserved''' in p.prosrc) > 0
        and position('expires_at > pg_catalog.statement_timestamp()' in p.prosrc) > 0
      from pg_proc p
      where p.oid = to_regprocedure('public.recruitos_export_ai_credit_ledger_for_backup(uuid,integer)')
    ), false) as backup_export_checks_active_reservations,
    coalesce((
      select position('pg_advisory_xact_lock' in p.prosrc) > 0
        and position('ai_credit_reservations' in p.prosrc) > 0
        and position('status = ''reserved''' in p.prosrc) > 0
        and position('expires_at > pg_catalog.statement_timestamp()' in p.prosrc) > 0
      from pg_proc p
      where p.oid = to_regprocedure('public.recruitos_import_ai_credit_ledger_for_restore(uuid,jsonb)')
    ), false) as backup_restore_checks_active_reservations,
    coalesce((
      select position('recruitos_export_ai_credit_ledger(' in p.prosrc) > 0
      from pg_proc p
      where p.oid = to_regprocedure('public.recruitos_export_ai_credit_ledger_for_backup(uuid,integer)')
    ), false) as backup_export_calls_snapshot_rpc,
    coalesce((
      select position('recruitos_import_ai_credit_ledger(' in p.prosrc) > 0
      from pg_proc p
      where p.oid = to_regprocedure('public.recruitos_import_ai_credit_ledger_for_restore(uuid,jsonb)')
    ), false) as backup_restore_calls_import_rpc
)
select jsonb_build_object(
  'backup_export_exists', backup_export_exists,
  'backup_restore_exists', backup_restore_exists,
  'service_can_export', service_can_export,
  'service_can_restore', service_can_restore,
  'anon_can_export', anon_can_export,
  'authenticated_can_restore', authenticated_can_restore,
  'pinned_search_paths', pinned_search_paths,
  'security_invoker_only', security_invoker_only,
  'backup_export_checks_active_reservations', backup_export_checks_active_reservations,
  'backup_restore_checks_active_reservations', backup_restore_checks_active_reservations,
  'backup_export_calls_snapshot_rpc', backup_export_calls_snapshot_rpc,
  'backup_restore_calls_import_rpc', backup_restore_calls_import_rpc,
  'pass', backup_export_exists and backup_restore_exists
    and service_can_export and service_can_restore
    and not anon_can_export and not authenticated_can_restore
    and pinned_search_paths and security_invoker_only
    and backup_export_checks_active_reservations and backup_restore_checks_active_reservations
    and backup_export_calls_snapshot_rpc and backup_restore_calls_import_rpc
) as ai_credit_reservation_backup_postflight
from function_state;
