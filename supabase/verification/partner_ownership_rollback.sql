-- DISPOSABLE-STAGING ONLY. Revert the Worker adapter to the previous partner RPC names first.
-- Set app.recruitos_disposable_staging=true only on an isolated, disposable database.
do $$
begin
  if current_setting('app.recruitos_disposable_staging',true) is distinct from 'true' then
    raise exception 'Refusing RecruitOS partner rollback without the disposable-staging marker.';
  end if;
end;
$$;

drop trigger if exists workspace_stores_partner_registry_sync on public.workspace_stores;
drop trigger if exists workspace_stores_partner_registry_archive_on_delete on public.workspace_stores;
drop trigger if exists workspace_stores_partner_registry_archive_on_key_change on public.workspace_stores;
drop trigger if exists candidates_partner_assignment_guard on public.candidates;
drop trigger if exists submissions_partner_assignment_guard on public.submissions;
drop trigger if exists placements_partner_assignment_guard on public.placements;
drop trigger if exists requirements_partner_assignment_guard on public.requirements;
drop trigger if exists recruiter_incentives_partner_assignment_guard on public.recruiter_incentives;

alter table public.candidates drop constraint if exists candidates_recruiter_partner_fk;
alter table public.candidates drop constraint if exists candidates_vendor_partner_fk;
alter table public.submissions drop constraint if exists submissions_recruiter_partner_fk;
alter table public.submissions drop constraint if exists submissions_vendor_partner_fk;
alter table public.placements drop constraint if exists placements_recruiter_partner_fk;
alter table public.placements drop constraint if exists placements_vendor_partner_fk;
alter table public.requirements drop constraint if exists requirements_recruiter_partner_fk;
alter table public.recruiter_incentives drop constraint if exists recruiter_incentives_recruiter_partner_fk;
alter table public.recruiter_incentive_events drop constraint if exists recruiter_incentive_events_recruiter_partner_fk;

alter table public.candidates drop column if exists recruiter_registry_id;
alter table public.candidates drop column if exists vendor_registry_id;
alter table public.submissions drop column if exists recruiter_registry_id;
alter table public.submissions drop column if exists vendor_registry_id;
alter table public.placements drop column if exists recruiter_registry_id;
alter table public.placements drop column if exists vendor_registry_id;
alter table public.requirements drop column if exists recruiter_registry_id;
alter table public.recruiter_incentives drop column if exists recruiter_registry_id;
alter table public.recruiter_incentive_events drop column if exists recruiter_registry_id;

drop function if exists public.recruitos_partner_registry_projection_current(uuid);
drop function if exists public.recruitos_list_partner_registry(uuid,text,text,text,integer,integer);
drop function if exists public.recruitos_get_partner_registry_record(uuid,text,text);
drop function if exists public.recruitos_sync_partner_registry_workspace_trigger();
drop function if exists public.recruitos_archive_partner_registry_workspace_trigger();
drop function if exists public.recruitos_guard_partner_assignment_active();
drop function if exists public.recruitos_sync_partner_registry(uuid,jsonb,timestamptz);
drop function if exists public.recruitos_partner_try_timestamptz(text);

drop index if exists public.placements_tenant_partner_assignment_registry_idx;
drop index if exists public.recruiter_incentive_events_tenant_partner_registry_idx;

drop table if exists public.recruitos_partner_registry_state;
drop table if exists public.recruiters;
drop table if exists public.vendors;
