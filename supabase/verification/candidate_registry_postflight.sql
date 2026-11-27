-- READ ONLY. Run after the candidate registry migration in a disposable non-production database.
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('candidates', 'candidate_skills', 'candidate_employments', 'candidate_education', 'candidate_events')
order by c.relname;

select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('candidates', 'candidate_skills', 'candidate_employments', 'candidate_education', 'candidate_events')
  and grantee in ('anon', 'authenticated', 'service_role')
order by table_name, grantee, privilege_type;

select conname, convalidated, conrelid::regclass as table_name
from pg_constraint
where conname in ('submissions_candidate_registry_fk', 'pipeline_events_candidate_registry_fk')
order by conname;

select tgname, tgrelid::regclass as table_name, tgenabled
from pg_trigger
where not tgisinternal
  and tgname in ('candidates_immutable_identity', 'candidate_events_append_only')
order by tgname;

select
  (select count(*) from public.candidates) as candidates,
  (select count(*) from public.candidate_skills) as candidate_skills,
  (select count(*) from public.candidate_employments) as candidate_employments,
  (select count(*) from public.candidate_education) as candidate_education,
  (select count(*) from public.candidate_events) as candidate_events,
  (select count(*) from public.candidates where needs_review) as candidates_needing_review;

-- Foreign keys remain NOT VALID until legacy submissions and pipeline rows have been reconciled.


select
  p.prosecdef as projection_helper_security_definer,
  coalesce(array_to_string(p.proconfig, ','), '') as projection_helper_config
from pg_proc p
where p.oid = to_regprocedure('public.recruitos_sync_candidate_registry_payload(uuid,jsonb)');

select tgname, tgenabled, tgrelid::regclass as table_name
from pg_trigger
where not tgisinternal and tgname = 'workspace_candidate_registry_projection';

select conname, convalidated
from pg_constraint
where conname in ('submissions_candidate_registry_fk', 'pipeline_events_candidate_registry_fk')
order by conname;

select
  p.prosecdef as candidate_guard_security_definer,
  coalesce(array_to_string(p.proconfig, ','), '') as candidate_guard_config
from pg_proc p
where p.oid = to_regprocedure('public.recruitos_guard_candidate_consent_and_ownership()');

select tgname, tgenabled, tgrelid::regclass as table_name
from pg_trigger
where not tgisinternal and tgname = 'candidates_consent_ownership_guard';
