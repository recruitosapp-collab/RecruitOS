-- Read-only catalog verification for the durable AI credit reservation migration.
-- Run only in a disposable non-production database after applying the migration there.
with table_state as (
  select
    to_regclass('public.ai_credit_ledger') is not null as ledger_exists,
    to_regclass('public.ai_credit_reservations') is not null as reservations_exist,
    coalesce((
      select c.relrowsecurity and c.relforcerowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'ai_credit_reservations'
    ), false) as reservations_forced_rls,
    coalesce((
      select t.tgenabled = 'O'
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = 'ai_credit_reservations'
        and t.tgname = 'ai_credit_reservation_update_guard'
        and not t.tgisinternal
    ), false) as immutable_transition_guard
),
function_state as (
  select
    to_regprocedure('public.recruitos_ai_credit_reserve(uuid,text,text,text,integer,integer,boolean,text,integer)') is not null as reserve_rpc_exists,
    to_regprocedure('public.recruitos_ai_credit_settle_reservation(uuid,text,text)') is not null as settle_rpc_exists,
    coalesce(has_function_privilege('service_role', to_regprocedure('public.recruitos_ai_credit_reserve(uuid,text,text,text,integer,integer,boolean,text,integer)'), 'EXECUTE'), false) as service_can_reserve,
    coalesce(has_function_privilege('service_role', to_regprocedure('public.recruitos_ai_credit_settle_reservation(uuid,text,text)'), 'EXECUTE'), false) as service_can_settle,
    coalesce(has_function_privilege('anon', to_regprocedure('public.recruitos_ai_credit_reserve(uuid,text,text,text,integer,integer,boolean,text,integer)'), 'EXECUTE'), false) as anon_can_reserve,
    coalesce(has_function_privilege('authenticated', to_regprocedure('public.recruitos_ai_credit_settle_reservation(uuid,text,text)'), 'EXECUTE'), false) as authenticated_can_settle,
    coalesce(has_function_privilege('service_role', to_regprocedure('public.recruitos_ai_credit_record_usage(uuid,text,text,text,integer,integer,boolean)'), 'EXECUTE'), false) as legacy_usage_rpc_enabled,
    coalesce(has_table_privilege('anon', to_regclass('public.ai_credit_reservations'), 'SELECT'), false) as anon_can_read_reservations,
    coalesce(has_table_privilege('authenticated', to_regclass('public.ai_credit_reservations'), 'INSERT'), false) as authenticated_can_insert_reservations,
    coalesce((
      select bool_and(array_to_string(p.proconfig, ',') like '%search_path=pg_catalog, public, pg_temp%')
      from pg_proc p
      where p.oid in (
        to_regprocedure('public.recruitos_ai_credit_reserve(uuid,text,text,text,integer,integer,boolean,text,integer)'),
        to_regprocedure('public.recruitos_ai_credit_settle_reservation(uuid,text,text)')
      )
    ), false) as pinned_search_paths
)
select jsonb_build_object(
  'ledger_exists', t.ledger_exists,
  'reservations_exist', t.reservations_exist,
  'reservations_forced_rls', t.reservations_forced_rls,
  'immutable_transition_guard', t.immutable_transition_guard,
  'reserve_rpc_exists', f.reserve_rpc_exists,
  'settle_rpc_exists', f.settle_rpc_exists,
  'service_can_reserve', f.service_can_reserve,
  'service_can_settle', f.service_can_settle,
  'anon_can_reserve', f.anon_can_reserve,
  'authenticated_can_settle', f.authenticated_can_settle,
  'legacy_usage_rpc_enabled', f.legacy_usage_rpc_enabled,
  'anon_can_read_reservations', f.anon_can_read_reservations,
  'authenticated_can_insert_reservations', f.authenticated_can_insert_reservations,
  'pinned_search_paths', f.pinned_search_paths,
  'pass', t.ledger_exists and t.reservations_exist and t.reservations_forced_rls
    and t.immutable_transition_guard and f.reserve_rpc_exists and f.settle_rpc_exists
    and f.service_can_reserve and f.service_can_settle
    and not f.anon_can_reserve and not f.authenticated_can_settle
    and not f.legacy_usage_rpc_enabled and not f.anon_can_read_reservations
    and not f.authenticated_can_insert_reservations and f.pinned_search_paths
) as ai_credit_reservation_postflight
from table_state t cross join function_state f;
