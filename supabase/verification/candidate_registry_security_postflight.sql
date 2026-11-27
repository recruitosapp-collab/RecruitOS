-- Read-only verification for candidate registry function security and search indexes.
with target as (
  select p.oid::regprocedure::text as signature,
         p.prosecdef,
         coalesce(array_to_string(p.proconfig, ','), '') as config,
         has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_exec,
         has_function_privilege('service_role', p.oid, 'EXECUTE') as service_exec
  from pg_proc p
  where p.oid in (
    to_regprocedure('public.recruitos_guard_candidate_identity()'),
    to_regprocedure('public.recruitos_reject_candidate_event_mutation()'),
    to_regprocedure('public.recruitos_record_candidate_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)'),
    to_regprocedure('public.recruitos_list_candidate_registry(uuid,text,text,text,text,integer,integer)')
  )
)
select signature, prosecdef,
       config like '%search_path=pg_catalog, pg_temp%' as pinned_search_path,
       anon_exec, authenticated_exec, service_exec
from target
order by signature;

select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and indexname in ('candidates_search_document_gin_idx', 'candidate_skills_search_document_gin_idx')
order by indexname;
