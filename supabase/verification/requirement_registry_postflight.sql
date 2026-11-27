-- Read-only requirement registry postflight verification.
with expected as (
  select tenant_id,jsonb_array_length(case when jsonb_typeof(payload -> 'requirements')='array' then payload -> 'requirements' else '[]'::jsonb end) expected_count
  from public.workspace_stores where store_key='workspace'
),
actual as (select tenant_id,count(*)::integer actual_count from public.requirements group by tenant_id)
select e.tenant_id,e.expected_count,coalesce(a.actual_count,0) actual_count,
  e.expected_count=coalesce(a.actual_count,0) row_count_matches,
  (select relrowsecurity from pg_class where oid='public.requirements'::regclass) rls_enabled,
  has_table_privilege('anon','public.requirements','SELECT') direct_anon_select,
  has_table_privilege('authenticated','public.requirements','SELECT') direct_authenticated_select,
  has_table_privilege('service_role','public.requirements','SELECT') direct_service_role_select,
  exists(select 1 from pg_trigger where tgrelid='public.requirements'::regclass and tgname='requirements_guard_row' and not tgisinternal) guard_trigger,
  exists(select 1 from pg_trigger where tgrelid='public.requirement_events'::regclass and tgname='requirement_events_append_only' and not tgisinternal) event_append_only_trigger,
  to_regprocedure('public.recruitos_record_requirement_registry(uuid,jsonb,jsonb,text)') is not null rpc_exists,
  has_function_privilege('service_role','public.recruitos_record_requirement_registry(uuid,jsonb,jsonb,text)','EXECUTE')
    and not has_function_privilege('anon','public.recruitos_record_requirement_registry(uuid,jsonb,jsonb,text)','EXECUTE')
    and not has_function_privilege('authenticated','public.recruitos_record_requirement_registry(uuid,jsonb,jsonb,text)','EXECUTE') rpc_service_role_only
  ,coalesce((select p.prosecdef from pg_proc p where p.oid=to_regprocedure('public.recruitos_record_requirement_registry(uuid,jsonb,jsonb,text)')),false) rpc_security_definer
  ,coalesce((select 'search_path=pg_catalog, pg_temp'=any(coalesce(p.proconfig,array[]::text[]))
      from pg_proc p where p.oid=to_regprocedure('public.recruitos_record_requirement_registry(uuid,jsonb,jsonb,text)')),false) rpc_search_path_pinned
  ,coalesce((select count(*)=2 and bool_and('search_path=pg_catalog, pg_temp'=any(coalesce(p.proconfig,array[]::text[])))
      from pg_proc p where p.oid in (
        to_regprocedure('public.recruitos_guard_requirement_row()'),
        to_regprocedure('public.recruitos_reject_requirement_event_mutation()')
      )),false) trigger_search_paths_pinned
from expected e left join actual a using(tenant_id) order by e.tenant_id;
