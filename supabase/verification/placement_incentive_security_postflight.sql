-- Read-only postflight for the placement and recruiter-incentive function boundary.
-- Run only after both placement and recruiter-incentive migrations have been applied
-- in an isolated non-production PostgreSQL/Supabase environment.

with expected(label, signature, expect_definer, expect_service_role_execute) as (
  values
    ('placement row guard', 'public.recruitos_guard_placement_mutation()', false, false),
    ('offer document guard', 'public.recruitos_guard_offer_document_mutation()', false, false),
    ('replacement guarantee guard', 'public.recruitos_guard_replacement_guarantee_mutation()', false, false),
    ('placement event append-only guard', 'public.recruitos_reject_placement_event_mutation()', false, false),
    ('recruiter incentive guard', 'public.recruitos_guard_recruiter_incentive_mutation()', false, false),
    ('recruiter incentive event append-only guard', 'public.recruitos_reject_recruiter_incentive_event_mutation()', false, false),
    ('placement/incentive link guard', 'public.recruitos_guard_placement_recruiter_incentive_link()', false, false),
    ('placement workflow RPC', 'public.recruitos_record_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)', true, true),
    ('placement + incentive workflow RPC', 'public.recruitos_record_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)', true, true)
),
resolved as (
  select label, signature, expect_definer, expect_service_role_execute,
         to_regprocedure(signature) as function_oid
  from expected
),
observed as (
  select r.*,
         p.prosecdef as security_definer,
         'search_path=pg_catalog, pg_temp'=any(coalesce(p.proconfig,array[]::text[])) as search_path_pinned,
         case when r.function_oid is null then false else has_function_privilege('service_role',r.function_oid,'EXECUTE') end as service_role_execute,
         case when r.function_oid is null then false else has_function_privilege('anon',r.function_oid,'EXECUTE') end as anon_execute,
         case when r.function_oid is null then false else has_function_privilege('authenticated',r.function_oid,'EXECUTE') end as authenticated_execute
  from resolved r
  left join pg_proc p on p.oid=r.function_oid
)
select label, signature, function_oid is not null as function_exists,
       coalesce(security_definer,false) as security_definer,
       coalesce(security_definer=expect_definer,false) as security_mode_matches,
       coalesce(search_path_pinned,false) as search_path_pinned,
       service_role_execute, anon_execute, authenticated_execute,
       case when expect_service_role_execute
         then service_role_execute and not anon_execute and not authenticated_execute
         else not service_role_execute and not anon_execute and not authenticated_execute
       end as execute_boundary_matches
from observed
order by label;
