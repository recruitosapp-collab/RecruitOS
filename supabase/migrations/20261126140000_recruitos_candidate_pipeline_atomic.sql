-- Tenant-scoped normalized projection for candidate submissions and pipeline history.
-- Candidate and requirement profiles remain workspace JSON references until normalized.

create table if not exists public.submissions (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  submission_id text not null check (char_length(trim(submission_id)) between 1 and 128),
  candidate_record_id text not null check (char_length(trim(candidate_record_id)) between 1 and 128),
  requirement_record_id text not null check (char_length(trim(requirement_record_id)) between 1 and 128),
  client_record_id text,
  recruiter_id text,
  vendor_id text,
  source text not null default 'Direct' check (char_length(source) <= 80),
  stage text not null check (stage in ('Submitted', 'Screening', 'Shortlisted', 'Interview', 'Offer', 'Offered', 'Placed', 'Rejected', 'Withdrawn', 'Selected', 'Joined')),
  notes text not null default '' check (char_length(notes) <= 1000),
  submitted_at timestamptz,
  created_at timestamptz,
  created_by text,
  created_by_name text,
  updated_at timestamptz,
  updated_by text,
  updated_by_name text,
  version integer not null default 1 check (version > 0),
  server_created boolean not null default false,
  primary key (tenant_id, submission_id)
);

create unique index if not exists submissions_new_candidate_requirement_unique
  on public.submissions (tenant_id, candidate_record_id, requirement_record_id) where server_created = true;

create index if not exists submissions_candidate_stage_idx
  on public.submissions (tenant_id, candidate_record_id, stage, updated_at desc);
create index if not exists submissions_requirement_stage_idx
  on public.submissions (tenant_id, requirement_record_id, stage, updated_at desc);
create index if not exists submissions_recruiter_idx
  on public.submissions (tenant_id, recruiter_id, stage) where recruiter_id is not null;
create index if not exists submissions_vendor_idx
  on public.submissions (tenant_id, vendor_id, stage) where vendor_id is not null;

create table if not exists public.pipeline_events (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  event_id uuid not null,
  submission_id text not null,
  candidate_record_id text not null,
  requirement_record_id text not null,
  client_record_id text,
  from_stage text,
  to_stage text not null,
  action text not null check (action in ('submitted', 'stage_changed', 'notes_updated', 'consent_withdrawn')),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_name text not null check (char_length(trim(actor_name)) between 1 and 120),
  notes text not null default '' check (char_length(notes) <= 1000),
  occurred_at timestamptz not null,
  primary key (tenant_id, event_id),
  foreign key (tenant_id, submission_id)
    references public.submissions (tenant_id, submission_id) on delete restrict
);

create index if not exists pipeline_events_submission_idx
  on public.pipeline_events (tenant_id, submission_id, occurred_at desc);
create index if not exists pipeline_events_requirement_idx
  on public.pipeline_events (tenant_id, requirement_record_id, occurred_at desc);

alter table public.submissions enable row level security;
alter table public.pipeline_events enable row level security;
revoke all on table public.submissions from public, anon, authenticated, service_role;
revoke all on table public.pipeline_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_submission_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'RecruitOS submissions cannot be deleted; preserve pipeline history' using errcode = '55000';
  end if;
  if new.tenant_id is distinct from old.tenant_id
     or new.submission_id is distinct from old.submission_id
     or new.candidate_record_id is distinct from old.candidate_record_id
     or new.requirement_record_id is distinct from old.requirement_record_id
     or new.client_record_id is distinct from old.client_record_id
     or new.recruiter_id is distinct from old.recruiter_id
     or new.vendor_id is distinct from old.vendor_id
     or new.source is distinct from old.source
     or new.submitted_at is distinct from old.submitted_at
     or new.created_at is distinct from old.created_at
     or new.created_by is distinct from old.created_by
     or new.created_by_name is distinct from old.created_by_name
     or new.server_created is distinct from old.server_created then
    raise exception 'RecruitOS submission ownership and attribution are immutable' using errcode = '55000';
  end if;
  return new;
end;
$$;

drop trigger if exists submissions_immutable_attribution on public.submissions;
create trigger submissions_immutable_attribution
before update or delete on public.submissions
for each row execute function public.recruitos_guard_submission_mutation();

create or replace function public.recruitos_reject_pipeline_event_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'RecruitOS pipeline events are append-only' using errcode = '55000';
end;
$$;

drop trigger if exists pipeline_events_append_only on public.pipeline_events;
create trigger pipeline_events_append_only
before update or delete on public.pipeline_events
for each row execute function public.recruitos_reject_pipeline_event_mutation();

create or replace function public.recruitos_record_candidate_pipeline(
  p_tenant_id uuid,
  p_expected_workspace jsonb,
  p_workspace jsonb,
  p_audit_events jsonb,
  p_submissions jsonb,
  p_pipeline_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_current_workspace jsonb;
  v_current_audit jsonb;
  v_event jsonb;
  v_existing public.pipeline_events%rowtype;
  v_event_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS candidate pipeline RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null
     or jsonb_typeof(p_workspace) is distinct from 'object'
     or jsonb_typeof(p_workspace->'candidates') is distinct from 'array'
     or jsonb_typeof(p_workspace->'requirements') is distinct from 'array'
     or jsonb_typeof(p_audit_events) is distinct from 'array'
     or jsonb_typeof(p_submissions) is distinct from 'array'
     or jsonb_typeof(p_pipeline_events) is distinct from 'array'
     or jsonb_array_length(p_pipeline_events) = 0 then
    raise exception 'RecruitOS candidate pipeline transaction payload is invalid' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS workspace not found' using errcode = 'P0002';
  end if;

  select payload into v_current_workspace
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace'
  for update;

  -- Exact retry after commit is idempotent; stale snapshots never overwrite newer data.
  if v_current_workspace is distinct from p_expected_workspace then
    if v_current_workspace is not distinct from p_workspace then
      for v_event in select value from jsonb_array_elements(p_pipeline_events) as item(value) loop
        if coalesce(v_event->>'event_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
          raise exception 'RecruitOS pipeline event ID is invalid' using errcode = '22023';
        end if;
        v_event_id := (v_event->>'event_id')::uuid;
        select * into v_existing from public.pipeline_events
        where tenant_id = p_tenant_id and event_id = v_event_id;
        if not found
           or v_existing.submission_id is distinct from v_event->>'submission_id'
           or v_existing.candidate_record_id is distinct from v_event->>'candidate_record_id'
           or v_existing.requirement_record_id is distinct from v_event->>'requirement_record_id'
           or v_existing.client_record_id is distinct from nullif(v_event->>'client_record_id', '')
           or v_existing.from_stage is distinct from nullif(v_event->>'from_stage', '')
           or v_existing.to_stage is distinct from v_event->>'to_stage'
           or v_existing.action is distinct from v_event->>'action'
           or v_existing.actor_id is distinct from v_event->>'actor_id'
           or v_existing.actor_name is distinct from v_event->>'actor_name'
           or v_existing.notes is distinct from coalesce(v_event->>'notes', '')
           or v_existing.occurred_at is distinct from (v_event->>'occurred_at')::timestamptz then
          return jsonb_build_object('saved', false, 'reason', 'conflict');
        end if;
      end loop;
      return jsonb_build_object('saved', true, 'duplicate', true);
    end if;
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  select payload into v_current_audit
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'audit-events'
  for update;
  if v_current_audit is not null and jsonb_typeof(v_current_audit) <> 'array' then
    raise exception 'RecruitOS audit store is invalid' using errcode = '22023';
  end if;

  for v_event in select value from jsonb_array_elements(p_pipeline_events) as item(value) loop
    if coalesce(v_event->>'event_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       or coalesce(v_event->>'actor_id', '') = ''
       or coalesce(v_event->>'actor_name', '') = ''
       or coalesce(v_event->>'submission_id', '') = ''
       or coalesce(v_event->>'candidate_record_id', '') = ''
       or coalesce(v_event->>'requirement_record_id', '') = ''
       or coalesce(v_event->>'to_stage', '') = ''
       or coalesce(v_event->>'action', '') not in ('submitted', 'stage_changed', 'notes_updated', 'consent_withdrawn')
       or coalesce(v_event->>'occurred_at', '') = '' then
      raise exception 'RecruitOS pipeline event metadata is invalid' using errcode = '22023';
    end if;
    if not exists (
      select 1
      from jsonb_array_elements(p_workspace->'candidates') as c(candidate)
      cross join lateral jsonb_array_elements(coalesce(c.candidate->'submissions', '[]'::jsonb)) as s(submission)
      cross join lateral jsonb_array_elements(coalesce(s.submission->'stageHistory', '[]'::jsonb)) as h(history)
      where c.candidate->>'id' = v_event->>'candidate_record_id'
        and s.submission->>'id' = v_event->>'submission_id'
        and h.history->>'id' = v_event->>'event_id'
        and h.history->>'action' = v_event->>'action'
        and h.history->>'actorId' = v_event->>'actor_id'
        and h.history->>'actorName' = v_event->>'actor_name'
        and h.history->>'at' = v_event->>'occurred_at'
        and h.history->>'stage' = v_event->>'to_stage'
        and coalesce(h.history->>'fromStage', '') = coalesce(v_event->>'from_stage', '')
        and coalesce(h.history->>'notes', '') = coalesce(v_event->>'notes', '')
    ) then
      raise exception 'RecruitOS pipeline event does not match the candidate workspace snapshot' using errcode = '22023';
    end if;
    if not exists (
      select 1 from jsonb_array_elements(p_submissions) as submission_item(submission_data)
      where submission_item.submission_data->>'submission_id' = v_event->>'submission_id'
        and submission_item.submission_data->>'candidate_record_id' = v_event->>'candidate_record_id'
        and submission_item.submission_data->>'requirement_record_id' = v_event->>'requirement_record_id'
        and submission_item.submission_data->>'stage' = v_event->>'to_stage'
        and coalesce((submission_item.submission_data->>'server_created')::boolean, false) = coalesce((select (s.submission->>'serverCreated')::boolean from jsonb_array_elements(p_workspace->'candidates') as c(candidate) cross join lateral jsonb_array_elements(coalesce(c.candidate->'submissions', '[]'::jsonb)) as s(submission) where c.candidate->>'id' = v_event->>'candidate_record_id' and s.submission->>'id' = v_event->>'submission_id' limit 1), false)
    ) then
      raise exception 'RecruitOS pipeline event has no matching normalized submission' using errcode = '22023';
    end if;
  end loop;

  insert into public.submissions (
    tenant_id, submission_id, candidate_record_id, requirement_record_id, client_record_id,
    recruiter_id, vendor_id, source, stage, notes, submitted_at, created_at, created_by,
    created_by_name, updated_at, updated_by, updated_by_name, version, server_created
  )
  select
    p_tenant_id, submission_row.submission_id, submission_row.candidate_record_id, submission_row.requirement_record_id, submission_row.client_record_id,
    submission_row.recruiter_id, submission_row.vendor_id, coalesce(nullif(submission_row.source, ''), 'Direct'), submission_row.stage,
    coalesce(submission_row.notes, ''), submission_row.submitted_at, submission_row.created_at, submission_row.created_by, submission_row.created_by_name,
    submission_row.updated_at, submission_row.updated_by, submission_row.updated_by_name, greatest(coalesce(submission_row.version, 1), 1), coalesce(submission_row.server_created, false)
  from jsonb_to_recordset(p_submissions) as submission_row(
    submission_id text, candidate_record_id text, requirement_record_id text, client_record_id text,
    recruiter_id text, vendor_id text, source text, stage text, notes text, submitted_at timestamptz,
    created_at timestamptz, created_by text, created_by_name text, updated_at timestamptz,
    updated_by text, updated_by_name text, version integer, server_created boolean
  )
  on conflict (tenant_id, submission_id) do update
    set stage = excluded.stage,
        notes = excluded.notes,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by,
        updated_by_name = excluded.updated_by_name,
        version = public.submissions.version + 1;

  for v_event in select value from jsonb_array_elements(p_pipeline_events) as item(value) loop
    v_event_id := (v_event->>'event_id')::uuid;
    select * into v_existing from public.pipeline_events
    where tenant_id = p_tenant_id and event_id = v_event_id;
    if found then
      if v_existing.submission_id is distinct from v_event->>'submission_id'
         or v_existing.candidate_record_id is distinct from v_event->>'candidate_record_id'
         or v_existing.requirement_record_id is distinct from v_event->>'requirement_record_id'
         or v_existing.client_record_id is distinct from nullif(v_event->>'client_record_id', '')
         or v_existing.from_stage is distinct from nullif(v_event->>'from_stage', '')
         or v_existing.to_stage is distinct from v_event->>'to_stage'
         or v_existing.action is distinct from v_event->>'action'
         or v_existing.actor_id is distinct from v_event->>'actor_id'
         or v_existing.actor_name is distinct from v_event->>'actor_name'
         or v_existing.notes is distinct from coalesce(v_event->>'notes', '')
         or v_existing.occurred_at is distinct from (v_event->>'occurred_at')::timestamptz then
        raise exception 'RecruitOS pipeline event ID collision' using errcode = '23505';
      end if;
    else
      insert into public.pipeline_events (
        tenant_id, event_id, submission_id, candidate_record_id, requirement_record_id,
        client_record_id, from_stage, to_stage, action, actor_id, actor_name, notes, occurred_at
      ) values (
        p_tenant_id, v_event_id, v_event->>'submission_id', v_event->>'candidate_record_id',
        v_event->>'requirement_record_id', nullif(v_event->>'client_record_id', ''),
        nullif(v_event->>'from_stage', ''), v_event->>'to_stage', v_event->>'action',
        v_event->>'actor_id', v_event->>'actor_name', coalesce(v_event->>'notes', ''),
        (v_event->>'occurred_at')::timestamptz
      );
    end if;
  end loop;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'workspace', p_workspace, now())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'audit-events', coalesce(v_current_audit, '[]'::jsonb) || p_audit_events, now())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  return jsonb_build_object('saved', true, 'duplicate', false);
end;
$$;

revoke all on function public.recruitos_record_candidate_pipeline(uuid, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_record_candidate_pipeline(uuid, jsonb, jsonb, jsonb, jsonb, jsonb) to service_role;

comment on table public.submissions is
  'Tenant-scoped normalized projection of candidate-to-requirement submissions. Parent candidate and requirement remain workspace JSON references until normalized; direct table access is revoked.';
comment on table public.pipeline_events is
  'Append-only tenant-scoped candidate pipeline history. Writes occur only through the atomic service-role RPC.';
comment on function public.recruitos_record_candidate_pipeline(uuid, jsonb, jsonb, jsonb, jsonb, jsonb) is
  'Atomically compare-and-swap a workspace snapshot, project changed submissions, append pipeline events and workspace audit events. Service-role only.';
