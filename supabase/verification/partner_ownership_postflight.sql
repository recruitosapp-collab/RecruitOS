-- Read-only postflight for 20261129150000_recruitos_normalized_partner_ownership.sql.
select c.conname,c.convalidated
from pg_constraint c
where c.conname in (
  'candidates_recruiter_partner_fk','candidates_vendor_partner_fk',
  'submissions_recruiter_partner_fk','submissions_vendor_partner_fk',
  'placements_recruiter_partner_fk','placements_vendor_partner_fk',
  'requirements_recruiter_partner_fk','recruiter_incentives_recruiter_partner_fk',
  'recruiter_incentive_events_recruiter_partner_fk'
)
order by c.conname;

select c.relname,c.relrowsecurity
from pg_class c
where c.oid in ('public.recruiters'::regclass,'public.vendors'::regclass,'public.recruitos_partner_registry_state'::regclass)
order by c.relname;

select p.proname,p.prosecdef,p.proconfig,
  has_function_privilege('anon',p.oid,'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_can_execute,
  has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_can_execute
from pg_proc p
where p.oid in (
  'public.recruitos_partner_registry_projection_current(uuid)'::regprocedure,
  'public.recruitos_list_partner_registry(uuid,text,text,text,integer,integer)'::regprocedure,
  'public.recruitos_get_partner_registry_record(uuid,text,text)'::regprocedure
)
order by p.proname;

select
  count(*) filter (where is_archived=false and source_kind='workspace') as active_workspace_recruiters,
  count(*) filter (where is_archived=true) as archived_recruiter_references
from public.recruiters;

select
  count(*) filter (where is_archived=false and source_kind='workspace') as active_workspace_vendors,
  count(*) filter (where is_archived=true) as archived_vendor_references
from public.vendors;

select count(*) as ready_tenant_projections
from public.recruitos_partner_registry_state
where projection_ready=true;
