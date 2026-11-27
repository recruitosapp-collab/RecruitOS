create table if not exists public.candidates (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  candidate_record_id text not null check (char_length(trim(candidate_record_id)) between 1 and 128),
  record_code text check (record_code is null or char_length(trim(record_code)) between 1 and 64),
  full_name text check (full_name is null or char_length(full_name) <= 160),
  role_title text check (role_title is null or char_length(role_title) <= 160),
  email text check (email is null or char_length(email) <= 254),
  email_normalized text check (email_normalized is null or (email_normalized = lower(trim(email_normalized)) and char_length(email_normalized) <= 254)),
  phone text check (phone is null or char_length(phone) <= 80),
  phone_normalized text check (phone_normalized is null or phone_normalized ~ '^[0-9]{7,15}$'),
  location text check (location is null or char_length(location) <= 160),
  experience_text text check (experience_text is null or char_length(experience_text) <= 80),
  source text not null default 'Direct' check (char_length(source) <= 80),
  status text not null default 'Sourced' check (char_length(status) <= 40),
  recruiter_id text,
  recruiter_name text,
  vendor_id text,
  vendor_name text,
  consent_status text not null default 'Not captured' check (consent_status in ('Not captured', 'Captured', 'Withdrawn')),
  consent_date date,
  consent_withdrawn_at timestamptz,
  retention_until date,
  profile_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(profile_snapshot) = 'object'),
  needs_review boolean not null default false,
  created_at timestamptz,
  created_by text,
  updated_at timestamptz,
  updated_by text,
  primary key (tenant_id, candidate_record_id)
);

create unique index if not exists candidates_record_code_unique
  on public.candidates (tenant_id, lower(record_code)) where record_code is not null and trim(record_code) <> '';
create unique index if not exists candidates_email_unique
  on public.candidates (tenant_id, email_normalized) where email_normalized is not null and email_normalized <> '';
create index if not exists candidates_name_status_idx on public.candidates (tenant_id, lower(full_name), status);
create index if not exists candidates_recruiter_status_idx on public.candidates (tenant_id, recruiter_id, status) where recruiter_id is not null;
create index if not exists candidates_vendor_status_idx on public.candidates (tenant_id, vendor_id, status) where vendor_id is not null;

create table if not exists public.candidate_skills (
  tenant_id uuid not null,
  candidate_record_id text not null,
  skill_key text not null check (skill_key = lower(trim(skill_key)) and char_length(skill_key) between 1 and 80),
  skill_label text not null check (char_length(skill_label) between 1 and 80),
  position integer not null check (position >= 0),
  primary key (tenant_id, candidate_record_id, skill_key),
  foreign key (tenant_id, candidate_record_id) references public.candidates (tenant_id, candidate_record_id) on delete restrict
);

create table if not exists public.candidate_employments (
  tenant_id uuid not null,
  candidate_record_id text not null,
  position integer not null check (position >= 0),
  details text not null check (char_length(trim(details)) between 1 and 2000),
  primary key (tenant_id, candidate_record_id, position),
  foreign key (tenant_id, candidate_record_id) references public.candidates (tenant_id, candidate_record_id) on delete restrict
);

create table if not exists public.candidate_education (
  tenant_id uuid not null,
  candidate_record_id text not null,
  position integer not null check (position >= 0),
  details text not null check (char_length(trim(details)) between 1 and 2000),
  primary key (tenant_id, candidate_record_id, position),
  foreign key (tenant_id, candidate_record_id) references public.candidates (tenant_id, candidate_record_id) on delete restrict
);

create table if not exists public.candidate_events (
  tenant_id uuid not null,
  event_id uuid not null,
  candidate_record_id text not null,
  action text not null check (action in ('created', 'updated')),
  changed_fields jsonb not null check (jsonb_typeof(changed_fields) = 'array'),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_name text not null check (char_length(trim(actor_name)) between 1 and 120),
  occurred_at timestamptz not null,
  primary key (tenant_id, event_id),
  foreign key (tenant_id, candidate_record_id) references public.candidates (tenant_id, candidate_record_id) on delete restrict
);
create index if not exists candidate_events_candidate_time_idx
  on public.candidate_events (tenant_id, candidate_record_id, occurred_at desc);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'submissions_candidate_registry_fk') then
    alter table public.submissions add constraint submissions_candidate_registry_fk
      foreign key (tenant_id, candidate_record_id)
      references public.candidates (tenant_id, candidate_record_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pipeline_events_candidate_registry_fk') then
    alter table public.pipeline_events add constraint pipeline_events_candidate_registry_fk
      foreign key (tenant_id, candidate_record_id)
      references public.candidates (tenant_id, candidate_record_id) on delete restrict not valid;
  end if;
end;
$$;

alter table public.candidates enable row level security;
alter table public.candidate_skills enable row level security;
alter table public.candidate_employments enable row level security;
alter table public.candidate_education enable row level security;
alter table public.candidate_events enable row level security;
revoke all on table public.candidates from public, anon, authenticated, service_role;
revoke all on table public.candidate_skills from public, anon, authenticated, service_role;
revoke all on table public.candidate_employments from public, anon, authenticated, service_role;
revoke all on table public.candidate_education from public, anon, authenticated, service_role;
revoke all on table public.candidate_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_candidate_identity()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'RecruitOS candidates cannot be deleted; preserve profile and submission history' using errcode = '55000';
  end if;
  if new.tenant_id is distinct from old.tenant_id
     or new.candidate_record_id is distinct from old.candidate_record_id
     or (old.record_code is not null and new.record_code is distinct from old.record_code)
     or (old.created_at is not null and new.created_at is distinct from old.created_at)
     or (old.created_by is not null and new.created_by is distinct from old.created_by) then
    raise exception 'RecruitOS candidate identity and creation attribution are immutable' using errcode = '55000';
  end if;
  return new;
end;
$$;
drop trigger if exists candidates_immutable_identity on public.candidates;
create trigger candidates_immutable_identity before update or delete on public.candidates
for each row execute function public.recruitos_guard_candidate_identity();

create or replace function public.recruitos_reject_candidate_event_mutation()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'RecruitOS candidate events are append-only' using errcode = '55000';
end;
$$;
drop trigger if exists candidate_events_append_only on public.candidate_events;
create trigger candidate_events_append_only before update or delete on public.candidate_events
for each row execute function public.recruitos_reject_candidate_event_mutation();

create or replace function public.recruitos_record_candidate_workflow(
  p_tenant_id uuid,
  p_expected_workspace jsonb,
  p_workspace jsonb,
  p_audit_events jsonb,
  p_candidates jsonb,
  p_candidate_skills jsonb,
  p_candidate_employments jsonb,
  p_candidate_education jsonb,
  p_candidate_events jsonb,
  p_submissions jsonb,
  p_pipeline_events jsonb,
  p_projection_only boolean default false
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_current_workspace jsonb;
  v_expected_workspace jsonb;
  v_current_audit jsonb;
  v_event jsonb;
  v_existing public.candidate_events%rowtype;
  v_pipeline_result jsonb;
  v_candidate_count integer;
  v_workspace_candidate_count integer;
  v_candidate_id text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS candidate workflow RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null
     or (p_expected_workspace is not null and jsonb_typeof(p_expected_workspace) not in ('object', 'null'))
     or jsonb_typeof(p_workspace) is distinct from 'object'
     or jsonb_typeof(p_workspace->'candidates') is distinct from 'array'
     or jsonb_typeof(p_workspace->'requirements') is distinct from 'array'
     or jsonb_typeof(p_audit_events) is distinct from 'array'
     or jsonb_typeof(p_candidates) is distinct from 'array'
     or jsonb_typeof(p_candidate_skills) is distinct from 'array'
     or jsonb_typeof(p_candidate_employments) is distinct from 'array'
     or jsonb_typeof(p_candidate_education) is distinct from 'array'
     or jsonb_typeof(p_candidate_events) is distinct from 'array'
     or jsonb_typeof(p_submissions) is distinct from 'array'
     or jsonb_typeof(p_pipeline_events) is distinct from 'array' then
    raise exception 'RecruitOS candidate workflow transaction payload is invalid' using errcode = '22023';
  end if;
  if not coalesce(p_projection_only, false)
     and jsonb_array_length(p_candidate_events) = 0 and jsonb_array_length(p_pipeline_events) = 0 then
    raise exception 'RecruitOS candidate workflow requires a profile or pipeline event' using errcode = '22023';
  end if;
  if coalesce(p_projection_only, false) and (
    p_expected_workspace is null or p_expected_workspace = 'null'::jsonb
    or p_workspace is distinct from p_expected_workspace
    or jsonb_array_length(p_candidate_events) > 0
    or jsonb_array_length(p_pipeline_events) > 0
    or jsonb_array_length(p_audit_events) > 0
  ) then
    raise exception 'Projection-only candidate persistence requires an unchanged workspace snapshot without events' using errcode = '22023';
  end if;

  v_expected_workspace := nullif(p_expected_workspace, 'null'::jsonb);
  if v_expected_workspace is null and jsonb_array_length(p_pipeline_events) > 0 then
    raise exception 'Initial workspace creation cannot include candidate submission events' using errcode = '22023';
  end if;
  if jsonb_array_length(p_pipeline_events) = 0 and jsonb_array_length(p_submissions) > 0 then
    raise exception 'Submission rows require pipeline events in the same transaction' using errcode = '22023';
  end if;

  select count(*) into v_candidate_count
  from jsonb_to_recordset(p_candidates) as candidate_row(candidate_record_id text);
  select jsonb_array_length(p_workspace->'candidates') into v_workspace_candidate_count;
  if v_candidate_count <> v_workspace_candidate_count
     or v_candidate_count <> (
       select count(distinct candidate_record_id)
       from jsonb_to_recordset(p_candidates) as candidate_row(candidate_record_id text)
     ) then
    raise exception 'Candidate projection must cover the complete workspace register with unique IDs' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_candidate_skills) as row(candidate_record_id text)
    where not exists (select 1 from jsonb_to_recordset(p_candidates) as candidate_row(candidate_record_id text) where candidate_row.candidate_record_id = row.candidate_record_id)
  ) or exists (
    select 1 from jsonb_to_recordset(p_candidate_employments) as row(candidate_record_id text)
    where not exists (select 1 from jsonb_to_recordset(p_candidates) as candidate_row(candidate_record_id text) where candidate_row.candidate_record_id = row.candidate_record_id)
  ) or exists (
    select 1 from jsonb_to_recordset(p_candidate_education) as row(candidate_record_id text)
    where not exists (select 1 from jsonb_to_recordset(p_candidates) as candidate_row(candidate_record_id text) where candidate_row.candidate_record_id = row.candidate_record_id)
  ) then
    raise exception 'Candidate child rows must belong to the projected candidate register' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then raise exception 'RecruitOS workspace not found' using errcode = 'P0002'; end if;
  select payload into v_current_workspace
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace'
  for update;

  if v_current_workspace is distinct from v_expected_workspace then
    if v_current_workspace is not distinct from p_workspace then
      for v_event in select value from jsonb_array_elements(p_candidate_events) as item(value) loop
        select * into v_existing from public.candidate_events
        where tenant_id = p_tenant_id and event_id = (v_event->>'event_id')::uuid;
        if not found
           or v_existing.candidate_record_id is distinct from v_event->>'candidate_record_id'
           or v_existing.action is distinct from v_event->>'action'
           or v_existing.changed_fields is distinct from v_event->'changed_fields'
           or v_existing.actor_id is distinct from v_event->>'actor_id'
           or v_existing.actor_name is distinct from v_event->>'actor_name'
           or v_existing.occurred_at is distinct from (v_event->>'occurred_at')::timestamptz then
          return jsonb_build_object('saved', false, 'reason', 'conflict');
        end if;
      end loop;
      if jsonb_array_length(p_pipeline_events) > 0 then
        v_pipeline_result := public.recruitos_record_candidate_pipeline(
          p_tenant_id, v_expected_workspace, p_workspace, p_audit_events, p_submissions, p_pipeline_events
        );
        if coalesce((v_pipeline_result->>'saved')::boolean, false) is not true then
          return jsonb_build_object('saved', false, 'reason', 'conflict');
        end if;
      end if;
      return jsonb_build_object('saved', true, 'duplicate', true);
    end if;
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  for v_event in select value from jsonb_array_elements(p_candidates) as item(value) loop
    v_candidate_id := trim(coalesce(v_event->>'candidate_record_id', ''));
    if v_candidate_id = '' or char_length(v_candidate_id) > 128
       or jsonb_typeof(v_event->'profile_snapshot') is distinct from 'object'
       or not exists (
         select 1 from jsonb_array_elements(p_workspace->'candidates') as c(candidate)
         where c.candidate->>'id' = v_candidate_id
       ) then
      raise exception 'Candidate projection does not match the workspace snapshot' using errcode = '22023';
    end if;
  end loop;

  for v_event in select value from jsonb_array_elements(p_candidate_events) as item(value) loop
    if coalesce(v_event->>'event_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       or coalesce(v_event->>'candidate_record_id', '') = ''
       or coalesce(v_event->>'action', '') not in ('created', 'updated')
       or coalesce(v_event->>'actor_id', '') = ''
       or coalesce(v_event->>'actor_name', '') = ''
       or coalesce(v_event->>'occurred_at', '') = ''
       or jsonb_typeof(v_event->'changed_fields') is distinct from 'array'
       or jsonb_array_length(v_event->'changed_fields') = 0
       or exists (
         select 1 from jsonb_array_elements_text(v_event->'changed_fields') as field_name(value)
         where field_name.value not in (
           'recordCode', 'name', 'role', 'email', 'phone', 'location', 'experience', 'skills',
           'status', 'source', 'recruiterId', 'recruiter', 'vendorId', 'vendorName',
           'workHistory', 'education', 'consentStatus', 'consentDate', 'retentionUntil'
         )
       ) then
      raise exception 'Candidate event metadata is invalid' using errcode = '22023';
    end if;
    if not exists (
      select 1
      from jsonb_array_elements(p_workspace->'candidates') as c(candidate)
      cross join lateral jsonb_array_elements(coalesce(c.candidate->'activities', '[]'::jsonb)) as a(activity)
      where c.candidate->>'id' = v_event->>'candidate_record_id'
        and a.activity->>'id' = 'ACT-' || (v_event->>'event_id')
        and a.activity->>'actorId' = v_event->>'actor_id'
        and a.activity->>'actorName' = v_event->>'actor_name'
        and a.activity->>'at' = v_event->>'occurred_at'
    ) then
      raise exception 'Candidate event does not match the workspace activity snapshot' using errcode = '22023';
    end if;
  end loop;

  insert into public.candidates (
    tenant_id, candidate_record_id, record_code, full_name, role_title, email, email_normalized,
    phone, phone_normalized, location, experience_text, source, status, recruiter_id, recruiter_name,
    vendor_id, vendor_name, consent_status, consent_date, consent_withdrawn_at, retention_until,
    profile_snapshot, needs_review, created_at, created_by, updated_at, updated_by
  )
  select p_tenant_id, row.candidate_record_id, row.record_code, row.full_name, row.role_title, row.email,
    row.email_normalized, row.phone, row.phone_normalized, row.location, row.experience_text,
    coalesce(nullif(row.source, ''), 'Direct'), coalesce(nullif(row.status, ''), 'Sourced'),
    row.recruiter_id, row.recruiter_name, row.vendor_id, row.vendor_name,
    coalesce(nullif(row.consent_status, ''), 'Not captured'), row.consent_date, row.consent_withdrawn_at,
    row.retention_until, row.profile_snapshot, coalesce(row.needs_review, false),
    row.created_at, row.created_by, row.updated_at, row.updated_by
  from jsonb_to_recordset(p_candidates) as row(
    candidate_record_id text, record_code text, full_name text, role_title text, email text, email_normalized text,
    phone text, phone_normalized text, location text, experience_text text, source text, status text,
    recruiter_id text, recruiter_name text, vendor_id text, vendor_name text, consent_status text,
    consent_date date, consent_withdrawn_at timestamptz, retention_until date, profile_snapshot jsonb,
    needs_review boolean, created_at timestamptz, created_by text, updated_at timestamptz, updated_by text
  )
  on conflict (tenant_id, candidate_record_id) do update set
    record_code = coalesce(public.candidates.record_code, excluded.record_code),
    full_name = excluded.full_name, role_title = excluded.role_title, email = excluded.email,
    email_normalized = excluded.email_normalized, phone = excluded.phone, phone_normalized = excluded.phone_normalized,
    location = excluded.location, experience_text = excluded.experience_text, source = excluded.source,
    status = excluded.status, recruiter_id = excluded.recruiter_id, recruiter_name = excluded.recruiter_name,
    vendor_id = excluded.vendor_id, vendor_name = excluded.vendor_name, consent_status = excluded.consent_status,
    consent_date = excluded.consent_date, consent_withdrawn_at = excluded.consent_withdrawn_at,
    retention_until = excluded.retention_until, profile_snapshot = excluded.profile_snapshot,
    needs_review = excluded.needs_review,
    created_at = coalesce(public.candidates.created_at, excluded.created_at),
    created_by = coalesce(public.candidates.created_by, excluded.created_by),
    updated_at = excluded.updated_at, updated_by = excluded.updated_by;

  delete from public.candidate_skills where tenant_id = p_tenant_id and candidate_record_id in (
    select candidate_record_id from jsonb_to_recordset(p_candidates) as row(candidate_record_id text)
  );
  insert into public.candidate_skills (tenant_id, candidate_record_id, skill_key, skill_label, position)
  select p_tenant_id, row.candidate_record_id, row.skill_key, row.skill_label, row.position
  from jsonb_to_recordset(p_candidate_skills) as row(candidate_record_id text, skill_key text, skill_label text, position integer);

  delete from public.candidate_employments where tenant_id = p_tenant_id and candidate_record_id in (
    select candidate_record_id from jsonb_to_recordset(p_candidates) as row(candidate_record_id text)
  );
  insert into public.candidate_employments (tenant_id, candidate_record_id, position, details)
  select p_tenant_id, row.candidate_record_id, row.position, row.details
  from jsonb_to_recordset(p_candidate_employments) as row(candidate_record_id text, position integer, details text);

  delete from public.candidate_education where tenant_id = p_tenant_id and candidate_record_id in (
    select candidate_record_id from jsonb_to_recordset(p_candidates) as row(candidate_record_id text)
  );
  insert into public.candidate_education (tenant_id, candidate_record_id, position, details)
  select p_tenant_id, row.candidate_record_id, row.position, row.details
  from jsonb_to_recordset(p_candidate_education) as row(candidate_record_id text, position integer, details text);

  for v_event in select value from jsonb_array_elements(p_candidate_events) as item(value) loop
    insert into public.candidate_events (
      tenant_id, event_id, candidate_record_id, action, changed_fields, actor_id, actor_name, occurred_at
    ) values (
      p_tenant_id, (v_event->>'event_id')::uuid, v_event->>'candidate_record_id', v_event->>'action',
      v_event->'changed_fields', v_event->>'actor_id', v_event->>'actor_name', (v_event->>'occurred_at')::timestamptz
    ) on conflict (tenant_id, event_id) do nothing;
    select * into v_existing from public.candidate_events
    where tenant_id = p_tenant_id and event_id = (v_event->>'event_id')::uuid;
    if not found
       or v_existing.candidate_record_id is distinct from v_event->>'candidate_record_id'
       or v_existing.action is distinct from v_event->>'action'
       or v_existing.changed_fields is distinct from v_event->'changed_fields'
       or v_existing.actor_id is distinct from v_event->>'actor_id'
       or v_existing.actor_name is distinct from v_event->>'actor_name'
       or v_existing.occurred_at is distinct from (v_event->>'occurred_at')::timestamptz then
      raise exception 'Candidate event ID collision' using errcode = '23505';
    end if;
  end loop;

  if jsonb_array_length(p_pipeline_events) > 0 then
    v_pipeline_result := public.recruitos_record_candidate_pipeline(
      p_tenant_id, v_expected_workspace, p_workspace, p_audit_events, p_submissions, p_pipeline_events
    );
    if coalesce((v_pipeline_result->>'saved')::boolean, false) is not true then
      raise exception 'Candidate workflow workspace conflict' using errcode = '40001';
    end if;
  else
    select payload into v_current_audit
    from public.workspace_stores
    where tenant_id = p_tenant_id and store_key = 'audit-events'
    for update;
    if v_current_audit is not null and jsonb_typeof(v_current_audit) <> 'array' then
      raise exception 'RecruitOS audit store is invalid' using errcode = '22023';
    end if;
    insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
    values (p_tenant_id, 'workspace', p_workspace, now())
    on conflict (tenant_id, store_key) do update set payload = excluded.payload, updated_at = excluded.updated_at;
    insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
    values (p_tenant_id, 'audit-events', coalesce(v_current_audit, '[]'::jsonb) || p_audit_events, now())
    on conflict (tenant_id, store_key) do update set payload = excluded.payload, updated_at = excluded.updated_at;
  end if;
  return jsonb_build_object('saved', true, 'duplicate', false);
end;
$$;

revoke all on function public.recruitos_record_candidate_workflow(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.recruitos_record_candidate_workflow(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, boolean) to service_role;

comment on table public.candidates is 'Tenant-scoped normalized candidate profile projection; workspace JSON remains the compatibility read model until relational reads and legacy reconciliation are complete.';
comment on table public.candidate_events is 'Append-only candidate profile activity with field-name-only changes and server-owned actor/time.';
comment on function public.recruitos_record_candidate_workflow(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, boolean) is 'Atomically compare-and-swap candidate profile and pipeline state, project normalized profile/skills/history and append candidate events. Service-role only.';
