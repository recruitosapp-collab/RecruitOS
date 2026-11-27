-- READ ONLY. Run only after the candidate registry composition migration in a disposable PostgreSQL database.
with expected(signature, function_name, expected_search_path, expected_service_role_only) as (
  values
    ('public.recruitos_guard_candidate_identity()', 'candidate identity guard', 'pg_catalog, pg_temp', false),
    ('public.recruitos_reject_candidate_event_mutation()', 'candidate event guard', 'pg_catalog, pg_temp', false),
    ('public.recruitos_record_candidate_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)', 'candidate workflow', 'pg_catalog, pg_temp', true),
    ('public.recruitos_guard_submission_mutation()', 'submission guard', 'pg_catalog, pg_temp', false),
    ('public.recruitos_reject_pipeline_event_mutation()', 'pipeline event guard', 'pg_catalog, pg_temp', false),
    ('public.recruitos_record_candidate_pipeline(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)', 'candidate pipeline', 'pg_catalog, pg_temp', true),
    ('public.recruitos_guard_interview_mutation()', 'interview guard', 'pg_catalog, pg_temp', false),
    ('public.recruitos_reject_interview_event_mutation()', 'interview event guard', 'pg_catalog, pg_temp', false),
    ('public.recruitos_record_recruitment_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)', 'recruitment workflow', 'pg_catalog, pg_temp', true),
    ('public.recruitos_record_candidate_recruitment_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)', 'candidate recruitment composition', 'pg_catalog, pg_temp', true),
    ('public.recruitos_record_candidate_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)', 'candidate placement composition', 'pg_catalog, pg_temp', true)
), resolved as (
  select e.*, to_regprocedure(e.signature) as oid
  from expected e
)
select
  function_name,
  oid is not null as function_exists,
  coalesce((select p.prosecdef from pg_proc p where p.oid = resolved.oid), false) as security_definer,
  coalesce((select array_to_string(p.proconfig, ',') from pg_proc p where p.oid = resolved.oid), '') as function_config,
  coalesce((select position('search_path=' || expected_search_path in array_to_string(p.proconfig, ',')) > 0
    from pg_proc p where p.oid = resolved.oid), false) as fixed_search_path,
  case when oid is null then false
    when expected_service_role_only then
      has_function_privilege('service_role', oid, 'EXECUTE')
      and not has_function_privilege('anon', oid, 'EXECUTE')
      and not has_function_privilege('authenticated', oid, 'EXECUTE')
    else
      not has_function_privilege('service_role', oid, 'EXECUTE')
      and not has_function_privilege('anon', oid, 'EXECUTE')
      and not has_function_privilege('authenticated', oid, 'EXECUTE')
  end as execute_grants_safe
from resolved
order by function_name;
