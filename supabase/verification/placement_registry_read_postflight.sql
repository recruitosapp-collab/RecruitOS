-- Read-only postflight for the placement registry read API. Run only after a reviewed staging migration.
select
  p.oid::regprocedure as function_signature,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'recruitos_list_placement_registry';

select indexname, indexdef from pg_indexes
where schemaname = 'public'
  and indexname in ('placements_tenant_requirement_date_idx','placements_tenant_recruiter_date_idx','placements_tenant_vendor_date_idx','placements_tenant_search_gin_idx')
order by indexname;

select c.relname as table_name, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as force_rls_enabled
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('placements','placement_offer_documents','placement_offer_document_events','replacement_guarantees','replacement_guarantee_events')
order by c.relname;
