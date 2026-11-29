-- Read-only preflight for 20261129150000_recruitos_normalized_partner_ownership.sql.
-- Does not select workspace payloads, contact details or credentials.
do $$
begin
  if to_regclass('public.agencies') is null
    or to_regclass('public.workspace_stores') is null
    or to_regclass('public.candidates') is null
    or to_regclass('public.submissions') is null
    or to_regclass('public.placements') is null
    or to_regclass('public.requirements') is null
    or to_regclass('public.recruiter_incentives') is null
    or to_regclass('public.recruiter_incentive_events') is null then
    raise exception 'Required RecruitOS tenant/ATS tables are missing; do not apply this migration.';
  end if;
end;
$$;

select
  (select count(*) from public.agencies) as tenant_count,
  (select count(*) from public.workspace_stores where store_key='workspace') as workspace_count,
  (select count(*) from public.candidates) as candidate_count,
  (select count(*) from public.submissions) as submission_count,
  (select count(*) from public.placements) as placement_count,
  (select count(*) from public.requirements) as requirement_count,
  (select count(*) from public.recruiter_incentives) as recruiter_incentive_count;

select
  count(*) filter (where jsonb_typeof(payload #> '{workspaceData,Recruiters}')='array') as recruiter_register_arrays,
  count(*) filter (where jsonb_typeof(payload #> '{workspaceData,Vendors}')='array') as vendor_register_arrays
from public.workspace_stores
where store_key='workspace';
