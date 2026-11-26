-- Read-only postflight for 20261127053000_recruitos_candidate_registry.sql.
-- Run in a disposable/staging database with psql: --set=tenant_id=<tenant UUID>
begin;
set transaction read only;

select c.relname as table_name, c.relrowsecurity as rls_enabled,
       has_table_privilege('anon', c.oid, 'select') as anon_select,
       has_table_privilege('authenticated', c.oid, 'select') as authenticated_select,
       has_table_privilege('service_role', c.oid, 'select') as service_role_direct_select
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('candidates','candidate_skills','candidate_employments','candidate_education','candidate_events')
order by c.relname;

select p.oid::regprocedure as function_signature,
       has_function_privilege('anon', p.oid, 'execute') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute,
       has_function_privilege('service_role', p.oid, 'execute') as service_role_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'recruitos_record_candidate_registry';

select t.tgname as trigger_name, c.relname as table_name, t.tgenabled
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and t.tgname in ('candidates_guard_row','candidate_events_append_only')
  and not t.tgisinternal
order by c.relname, t.tgname;

with target as (
  select :'tenant_id'::uuid as tenant_id
),
workspace_count as (
  select jsonb_array_length(coalesce(w.payload -> 'candidates','[]'::jsonb)) as count
  from public.workspace_stores w join target t on t.tenant_id = w.tenant_id
  where w.store_key = 'workspace'
),
registry_count as (
  select count(*)::integer as count from public.candidates c join target t on t.tenant_id = c.tenant_id
)
select coalesce((select count from workspace_count),0) as workspace_candidate_count,
       coalesce((select count from registry_count),0) as relational_candidate_count,
       coalesce((select count from workspace_count),0) - coalesce((select count from registry_count),0) as projection_difference;

rollback;
