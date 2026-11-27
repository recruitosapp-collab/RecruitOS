-- Read-only postflight for candidate/core workflow integration.
select c.conname, c.convalidated
from pg_catalog.pg_constraint c
where c.conname in (
  'submissions_requirement_registry_fk','submissions_client_registry_fk',
  'pipeline_events_requirement_registry_fk','pipeline_events_client_registry_fk',
  'interviews_candidate_registry_fk','interviews_requirement_registry_fk','interviews_client_registry_fk',
  'interview_events_candidate_registry_fk','interview_events_requirement_registry_fk','interview_events_client_registry_fk',
  'placements_candidate_registry_fk','placements_requirement_registry_fk','placements_client_registry_fk',
  'replacement_guarantees_candidate_registry_fk','replacement_guarantees_requirement_registry_fk','replacement_guarantees_client_registry_fk',
  'recruiter_incentives_candidate_registry_fk'
)
order by c.conname;

select p.proname, p.oid::regprocedure as signature, p.proconfig
from pg_catalog.pg_proc p
join pg_catalog.pg_namespace n on n.oid=p.pronamespace
where n.nspname='public'
  and p.proname in (
    'recruitos_record_client_registry','recruitos_record_agreement_registry','recruitos_record_requirement_registry',
    'recruitos_record_candidate_workflow','recruitos_record_candidate_pipeline',
    'recruitos_record_recruitment_workflow','recruitos_record_placement_workflow',
    'recruitos_record_candidate_core_workflow','recruitos_sync_requirement_status_from_workspace_store'
  )
order by p.proname, signature;

select tgname, tgenabled
from pg_catalog.pg_trigger
where tgrelid='public.workspace_stores'::regclass
  and tgname='workspace_stores_requirement_status_sync'
  and not tgisinternal;
