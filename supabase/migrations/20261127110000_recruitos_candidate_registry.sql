-- Tenant-scoped candidate profile registry, legacy backfill and transactional projection.
-- Apply only after the PR #115 tenant workspace and candidate pipeline migrations.
do $$
begin
  if to_regclass('public.agencies') is null
     or to_regclass('public.workspace_stores') is null
     or to_regclass('public.submissions') is null
     or to_regclass('public.pipeline_events') is null
     or to_regprocedure('public.recruitos_record_candidate_pipeline(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)') is null then
    raise exception 'Apply the PR #115 tenant workspace and candidate pipeline migrations before the candidate registry migration.';
  end if;
end;
$$;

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
create index if not exists candidates_name_status_idx
  on public.candidates (tenant_id, lower(full_name), status);
create index if not exists candidates_recruiter_status_idx
  on public.candidates (tenant_id, recruiter_id, status) where recruiter_id is not null;
create index if not exists candidates_vendor_status_idx
  on public.candidates (tenant_id, vendor_id, status) where vendor_id is not null;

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
  changed_fields jsonb not null check (jsonb_typeof(changed_fields) = 'array' and jsonb_array_length(changed_fields) > 0),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_name text not null check (char_length(trim(actor_name)) between 1 and 120),
  occurred_at timestamptz not null,
  primary key (tenant_id, event_id),
  foreign key (tenant_id, candidate_record_id) references public.candidates (tenant_id, candidate_record_id) on delete restrict
);
create index if not exists candidate_events_candidate_time_idx
  on public.candidate_events (tenant_id, candidate_record_id, occurred_at desc);

-- Fail before backfill if legacy candidate identity or consent data cannot be projected safely.
do $$
begin
  if exists (
    select 1
    from public.workspace_stores ws
    cross join lateral jsonb_array_elements(case when jsonb_typeof(ws.payload->'candidates') = 'array' then ws.payload->'candidates' else '[]'::jsonb end) c(candidate)
    where ws.store_key = 'workspace'
    group by ws.tenant_id, nullif(trim(c.candidate->>'id'), '')
    having nullif(trim(c.candidate->>'id'), '') is null or count(*) > 1
  ) then
    raise exception 'Candidate registry preflight failed: candidate IDs are missing or duplicated within a tenant.';
  end if;
  if exists (
    select 1
    from public.workspace_stores ws
    cross join lateral jsonb_array_elements(case when jsonb_typeof(ws.payload->'candidates') = 'array' then ws.payload->'candidates' else '[]'::jsonb end) c(candidate)
    where ws.store_key = 'workspace'
      and nullif(trim(c.candidate->>'name'), '') is null
  ) then
    raise exception 'Candidate registry preflight failed: every legacy candidate needs a name and record code before backfill.';
  end if;
  if exists (
    select 1 from public.workspace_stores ws
    cross join lateral jsonb_array_elements(case when jsonb_typeof(ws.payload->'candidates') = 'array' then ws.payload->'candidates' else '[]'::jsonb end) c(candidate)
    where ws.store_key = 'workspace'
      and nullif(trim(c.candidate->>'recordCode'), '') is not null
    group by ws.tenant_id, lower(trim(c.candidate->>'recordCode'))
    having count(*) > 1
  ) or exists (
    select 1 from public.workspace_stores ws
    cross join lateral jsonb_array_elements(case when jsonb_typeof(ws.payload->'candidates') = 'array' then ws.payload->'candidates' else '[]'::jsonb end) c(candidate)
    where ws.store_key = 'workspace'
      and nullif(trim(c.candidate->>'email'), '') is not null
      and lower(trim(c.candidate->>'email')) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    group by ws.tenant_id, lower(trim(c.candidate->>'email'))
    having count(*) > 1
  ) then
    raise exception 'Candidate registry preflight failed: duplicate candidate record codes or normalized email addresses must be reconciled first.';
  end if;
  if exists (
    select 1
    from public.workspace_stores ws
    cross join lateral jsonb_array_elements(case when jsonb_typeof(ws.payload->'candidates') = 'array' then ws.payload->'candidates' else '[]'::jsonb end) c(candidate)
    where ws.store_key = 'workspace'
      and coalesce(nullif(trim(c.candidate->>'consentStatus'), ''), 'Not captured') not in ('Not captured', 'Captured', 'Withdrawn')
  ) then
    raise exception 'Candidate registry preflight failed: invalid consent status must be reconciled before backfill.';
  end if;
  if exists (
    select 1
    from public.workspace_stores ws
    cross join lateral jsonb_array_elements(case when jsonb_typeof(ws.payload->'candidates') = 'array' then ws.payload->'candidates' else '[]'::jsonb end) c(candidate)
    where ws.store_key = 'workspace'
      and coalesce(nullif(trim(c.candidate->>'consentStatus'), ''), 'Not captured') = 'Captured'
      and coalesce(c.candidate->>'consentDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  ) then
    raise exception 'Candidate registry preflight failed: captured consent requires a valid YYYY-MM-DD evidence date.';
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
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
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
create trigger candidates_immutable_identity
before update or delete on public.candidates
for each row execute function public.recruitos_guard_candidate_identity();

create or replace function public.recruitos_reject_candidate_event_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  raise exception 'RecruitOS candidate events are append-only' using errcode = '55000';
end;
$$;

drop trigger if exists candidate_events_append_only on public.candidate_events;
create trigger candidate_events_append_only
before update or delete on public.candidate_events
for each row execute function public.recruitos_reject_candidate_event_mutation();

create or replace function public.recruitos_sync_candidate_registry_payload(
  p_tenant_id uuid,
  p_workspace jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_candidate jsonb;
  v_candidate_id text;
  v_skills jsonb;
  v_work_history jsonb;
  v_education jsonb;
  v_email text;
  v_phone text;
  v_consent_status text;
  v_activity jsonb;
  v_event_id uuid;
  v_event_action text;
  v_changed_fields jsonb;
  v_existing public.candidate_events%rowtype;
begin
  if p_tenant_id is null
     or jsonb_typeof(p_workspace) is distinct from 'object'
     or jsonb_typeof(p_workspace->'candidates') is distinct from 'array' then
    raise exception 'RecruitOS candidate registry workspace projection is invalid' using errcode = '22023';
  end if;

  -- Match the agency-row lock used by registry reads and the existing recruitment workflow RPCs.
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS workspace not found' using errcode = 'P0002';
  end if;

  for v_candidate in
    select value from jsonb_array_elements(p_workspace->'candidates') as candidate(value)
  loop
    v_candidate_id := btrim(coalesce(v_candidate->>'id', ''));
    if v_candidate_id = '' or char_length(v_candidate_id) > 128 then
      raise exception 'RecruitOS candidate registry projection contains an invalid candidate ID' using errcode = '22023';
    end if;

    v_email := lower(btrim(coalesce(v_candidate->>'email', '')));
    v_phone := regexp_replace(coalesce(v_candidate->>'phone', ''), '[^0-9]', '', 'g');
    v_consent_status := coalesce(nullif(btrim(v_candidate->>'consentStatus'), ''), 'Not captured');
    if v_consent_status not in ('Not captured', 'Captured', 'Withdrawn') then
      raise exception 'RecruitOS candidate registry projection contains an invalid consent status' using errcode = '22023';
    end if;

    v_skills := case
      when jsonb_typeof(v_candidate->'skills') = 'array' then v_candidate->'skills'
      when jsonb_typeof(v_candidate->'skills') = 'string' then to_jsonb(string_to_array(v_candidate->>'skills', ','))
      else '[]'::jsonb
    end;
    v_work_history := case
      when jsonb_typeof(v_candidate->'workHistory') = 'array' then v_candidate->'workHistory'
      when jsonb_typeof(v_candidate->'workHistory') = 'string' then to_jsonb(string_to_array(v_candidate->>'workHistory', ','))
      else '[]'::jsonb
    end;
    v_education := case
      when jsonb_typeof(v_candidate->'education') = 'array' then v_candidate->'education'
      when jsonb_typeof(v_candidate->'education') = 'string' then to_jsonb(string_to_array(v_candidate->>'education', ','))
      else '[]'::jsonb
    end;

    insert into public.candidates (
      tenant_id, candidate_record_id, record_code, full_name, role_title, email, email_normalized,
      phone, phone_normalized, location, experience_text, source, status, recruiter_id, recruiter_name,
      vendor_id, vendor_name, consent_status, consent_date, consent_withdrawn_at, retention_until,
      profile_snapshot, needs_review, created_at, created_by, updated_at, updated_by
    ) values (
      p_tenant_id, v_candidate_id, nullif(btrim(v_candidate->>'recordCode'), ''),
      nullif(btrim(v_candidate->>'name'), ''), nullif(btrim(v_candidate->>'role'), ''),
      nullif(btrim(v_candidate->>'email'), ''),
      case when v_email ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then v_email else null end,
      nullif(btrim(v_candidate->>'phone'), ''),
      case when v_phone ~ '^[0-9]{7,15}$' then v_phone else null end,
      nullif(btrim(v_candidate->>'location'), ''), nullif(btrim(v_candidate->>'experience'), ''),
      coalesce(nullif(btrim(v_candidate->>'source'), ''), 'Direct'),
      coalesce(nullif(btrim(v_candidate->>'status'), ''), 'Sourced'),
      nullif(btrim(v_candidate->>'recruiterId'), ''), nullif(btrim(v_candidate->>'recruiter'), ''),
      nullif(btrim(v_candidate->>'vendorId'), ''), nullif(btrim(v_candidate->>'vendorName'), ''),
      v_consent_status,
      case when coalesce(v_candidate->>'consentDate', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then (v_candidate->>'consentDate')::date else null end,
      case when coalesce(v_candidate->>'consentWithdrawnAt', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then (v_candidate->>'consentWithdrawnAt')::timestamptz else null end,
      case when coalesce(v_candidate->>'retentionUntil', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then (v_candidate->>'retentionUntil')::date else null end,
      jsonb_build_object(
        'recordCode', v_candidate->'recordCode', 'name', v_candidate->'name', 'role', v_candidate->'role',
        'email', v_candidate->'email', 'phone', v_candidate->'phone', 'location', v_candidate->'location',
        'experience', v_candidate->'experience', 'skills', v_skills, 'source', v_candidate->'source',
        'status', v_candidate->'status', 'recruiterId', v_candidate->'recruiterId',
        'recruiter', v_candidate->'recruiter', 'vendorId', v_candidate->'vendorId',
        'vendorName', v_candidate->'vendorName', 'workHistory', v_work_history,
        'education', v_education, 'consentStatus', v_candidate->'consentStatus',
        'consentDate', v_candidate->'consentDate', 'retentionUntil', v_candidate->'retentionUntil'
      ),
      (nullif(btrim(v_candidate->>'name'), '') is null
        or nullif(btrim(v_candidate->>'recordCode'), '') is null
        or (v_email <> '' and v_email !~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
        or (coalesce(v_candidate->>'phone', '') <> '' and v_phone !~ '^[0-9]{7,15}$')
        or (v_consent_status = 'Captured' and coalesce(v_candidate->>'consentDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}
      case when coalesce(v_candidate->>'createdAt', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then (v_candidate->>'createdAt')::timestamptz else null end,
      nullif(btrim(v_candidate->>'createdBy'), ''),
      case when coalesce(v_candidate->>'updatedAt', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then (v_candidate->>'updatedAt')::timestamptz else null end,
      nullif(btrim(v_candidate->>'updatedBy'), '')
    )
    on conflict (tenant_id, candidate_record_id) do update set
      record_code = coalesce(public.candidates.record_code, excluded.record_code),
      full_name = excluded.full_name,
      role_title = excluded.role_title,
      email = excluded.email,
      email_normalized = excluded.email_normalized,
      phone = excluded.phone,
      phone_normalized = excluded.phone_normalized,
      location = excluded.location,
      experience_text = excluded.experience_text,
      source = excluded.source,
      status = excluded.status,
      recruiter_id = excluded.recruiter_id,
      recruiter_name = excluded.recruiter_name,
      vendor_id = excluded.vendor_id,
      vendor_name = excluded.vendor_name,
      consent_status = excluded.consent_status,
      consent_date = excluded.consent_date,
      consent_withdrawn_at = excluded.consent_withdrawn_at,
      retention_until = excluded.retention_until,
      profile_snapshot = excluded.profile_snapshot,
      needs_review = excluded.needs_review,
      created_at = coalesce(public.candidates.created_at, excluded.created_at),
      created_by = coalesce(public.candidates.created_by, excluded.created_by),
      updated_at = excluded.updated_at,
      updated_by = excluded.updated_by;

    insert into public.candidate_skills (tenant_id, candidate_record_id, skill_key, skill_label, position)
    select p_tenant_id, v_candidate_id, skill_key, skill_label, position
    from (
      select distinct on (lower(btrim(skill.value)))
        lower(btrim(skill.value)) as skill_key,
        btrim(skill.value) as skill_label,
        (skill.ordinality - 1)::integer as position
      from jsonb_array_elements_text(v_skills) with ordinality as skill(value, ordinality)
      where btrim(skill.value) <> ''
      order by lower(btrim(skill.value)), skill.ordinality
    ) normalized_skill
    on conflict (tenant_id, candidate_record_id, skill_key) do update
      set skill_label = excluded.skill_label, position = excluded.position;

    delete from public.candidate_skills existing
    where existing.tenant_id = p_tenant_id and existing.candidate_record_id = v_candidate_id
      and not exists (
        select 1 from jsonb_array_elements_text(v_skills) as skill(value)
        where lower(btrim(skill.value)) = existing.skill_key
      );

    insert into public.candidate_employments (tenant_id, candidate_record_id, position, details)
    select p_tenant_id, v_candidate_id, (entry.ordinality - 1)::integer, btrim(entry.value)
    from jsonb_array_elements_text(v_work_history) with ordinality as entry(value, ordinality)
    where btrim(entry.value) <> ''
    on conflict (tenant_id, candidate_record_id, position) do update set details = excluded.details;

    delete from public.candidate_employments existing
    where existing.tenant_id = p_tenant_id and existing.candidate_record_id = v_candidate_id
      and not exists (
        select 1 from jsonb_array_elements_text(v_work_history) with ordinality as entry(value, ordinality)
        where (entry.ordinality - 1)::integer = existing.position and btrim(entry.value) <> ''
      );

    insert into public.candidate_education (tenant_id, candidate_record_id, position, details)
    select p_tenant_id, v_candidate_id, (entry.ordinality - 1)::integer, btrim(entry.value)
    from jsonb_array_elements_text(v_education) with ordinality as entry(value, ordinality)
    where btrim(entry.value) <> ''
    on conflict (tenant_id, candidate_record_id, position) do update set details = excluded.details;

    delete from public.candidate_education existing
    where existing.tenant_id = p_tenant_id and existing.candidate_record_id = v_candidate_id
      and not exists (
        select 1 from jsonb_array_elements_text(v_education) with ordinality as entry(value, ordinality)
        where (entry.ordinality - 1)::integer = existing.position and btrim(entry.value) <> ''
      );

    for v_activity in
      select value
      from jsonb_array_elements(case when jsonb_typeof(v_candidate->'activities') = 'array' then v_candidate->'activities' else '[]'::jsonb end) as activity(value)
    loop
      if v_activity->>'action' in ('Candidate profile created', 'Candidate profile updated', 'Candidate withdrew consent')
         and coalesce(v_activity->>'id', '') ~* '^ACT-[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
         and nullif(btrim(v_activity->>'actorId'), '') is not null
         and nullif(btrim(v_activity->>'actorName'), '') is not null
         and nullif(btrim(v_activity->>'details'), '') is not null
         and coalesce(v_activity->>'at', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then
        v_event_id := substring(v_activity->>'id' from 5)::uuid;
        v_event_action := case when v_activity->>'action' = 'Candidate profile created' then 'created' else 'updated' end;
        v_changed_fields := to_jsonb(array(
          select btrim(field.value)
          from unnest(string_to_array(v_activity->>'details', ',')) as field(value)
          where btrim(field.value) <> ''
        ));
        if jsonb_array_length(v_changed_fields) > 0 then
          insert into public.candidate_events (
            tenant_id, event_id, candidate_record_id, action, changed_fields, actor_id, actor_name, occurred_at
          ) values (
            p_tenant_id, v_event_id, v_candidate_id, v_event_action, v_changed_fields,
            btrim(v_activity->>'actorId'), left(btrim(v_activity->>'actorName'), 120), (v_activity->>'at')::timestamptz
          ) on conflict (tenant_id, event_id) do nothing;

          select * into v_existing
          from public.candidate_events
          where tenant_id = p_tenant_id and event_id = v_event_id;
          if not found
             or v_existing.candidate_record_id is distinct from v_candidate_id
             or v_existing.action is distinct from v_event_action
             or v_existing.changed_fields is distinct from v_changed_fields
             or v_existing.actor_id is distinct from btrim(v_activity->>'actorId')
             or v_existing.actor_name is distinct from left(btrim(v_activity->>'actorName'), 120)
             or v_existing.occurred_at is distinct from (v_activity->>'at')::timestamptz then
            raise exception 'RecruitOS candidate event ID collision' using errcode = '23505';
          end if;
        end if;
      end if;
    end loop;
  end loop;
end;
$$;

create or replace function public.recruitos_sync_candidate_registry_from_workspace()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if new.store_key = 'workspace' then
    perform public.recruitos_sync_candidate_registry_payload(new.tenant_id, new.payload);
  end if;
  return new;
end;
$$;

-- Backfill the normalized registry before adding the NOT VALID foreign keys.
do $$
declare
  v_workspace record;
begin
  for v_workspace in
    select tenant_id, payload
    from public.workspace_stores
    where store_key = 'workspace'
    order by tenant_id
  loop
    perform public.recruitos_sync_candidate_registry_payload(v_workspace.tenant_id, v_workspace.payload);
  end loop;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.submissions'::regclass and conname = 'submissions_candidate_registry_fk'
  ) then
    alter table public.submissions add constraint submissions_candidate_registry_fk
      foreign key (tenant_id, candidate_record_id)
      references public.candidates (tenant_id, candidate_record_id) on delete restrict not valid;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.pipeline_events'::regclass and conname = 'pipeline_events_candidate_registry_fk'
  ) then
    alter table public.pipeline_events add constraint pipeline_events_candidate_registry_fk
      foreign key (tenant_id, candidate_record_id)
      references public.candidates (tenant_id, candidate_record_id) on delete restrict not valid;
  end if;
end;
$$;

alter function public.recruitos_record_candidate_pipeline(uuid, jsonb, jsonb, jsonb, jsonb, jsonb)
  set search_path = pg_catalog, pg_temp;

drop trigger if exists workspace_candidate_registry_projection on public.workspace_stores;
create trigger workspace_candidate_registry_projection
after insert or update on public.workspace_stores
for each row
when (new.store_key = 'workspace')
execute function public.recruitos_sync_candidate_registry_from_workspace();

revoke all on function public.recruitos_sync_candidate_registry_payload(uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_sync_candidate_registry_from_workspace() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_guard_candidate_identity() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_reject_candidate_event_mutation() from public, anon, authenticated, service_role;

comment on table public.candidates is 'Tenant-scoped normalized candidate profile projection; writes are synchronized transactionally from the workspace write boundary.';
comment on table public.candidate_events is 'Append-only candidate profile activity with field-name-only changes and server-owned actor/time.';
comment on function public.recruitos_sync_candidate_registry_payload(uuid, jsonb) is 'Synchronizes the candidate profile projection and append-only profile events for one tenant workspace snapshot.';
)
        or (v_consent_status = 'Withdrawn' and coalesce(v_candidate->>'consentWithdrawnAt', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T')),
      case when coalesce(v_candidate->>'createdAt', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then (v_candidate->>'createdAt')::timestamptz else null end,
      nullif(btrim(v_candidate->>'createdBy'), ''),
      case when coalesce(v_candidate->>'updatedAt', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then (v_candidate->>'updatedAt')::timestamptz else null end,
      nullif(btrim(v_candidate->>'updatedBy'), '')
    )
    on conflict (tenant_id, candidate_record_id) do update set
      record_code = coalesce(public.candidates.record_code, excluded.record_code),
      full_name = excluded.full_name,
      role_title = excluded.role_title,
      email = excluded.email,
      email_normalized = excluded.email_normalized,
      phone = excluded.phone,
      phone_normalized = excluded.phone_normalized,
      location = excluded.location,
      experience_text = excluded.experience_text,
      source = excluded.source,
      status = excluded.status,
      recruiter_id = excluded.recruiter_id,
      recruiter_name = excluded.recruiter_name,
      vendor_id = excluded.vendor_id,
      vendor_name = excluded.vendor_name,
      consent_status = excluded.consent_status,
      consent_date = excluded.consent_date,
      consent_withdrawn_at = excluded.consent_withdrawn_at,
      retention_until = excluded.retention_until,
      profile_snapshot = excluded.profile_snapshot,
      needs_review = excluded.needs_review,
      created_at = coalesce(public.candidates.created_at, excluded.created_at),
      created_by = coalesce(public.candidates.created_by, excluded.created_by),
      updated_at = excluded.updated_at,
      updated_by = excluded.updated_by;

    insert into public.candidate_skills (tenant_id, candidate_record_id, skill_key, skill_label, position)
    select p_tenant_id, v_candidate_id, skill_key, skill_label, position
    from (
      select distinct on (lower(btrim(skill.value)))
        lower(btrim(skill.value)) as skill_key,
        btrim(skill.value) as skill_label,
        (skill.ordinality - 1)::integer as position
      from jsonb_array_elements_text(v_skills) with ordinality as skill(value, ordinality)
      where btrim(skill.value) <> ''
      order by lower(btrim(skill.value)), skill.ordinality
    ) normalized_skill
    on conflict (tenant_id, candidate_record_id, skill_key) do update
      set skill_label = excluded.skill_label, position = excluded.position;

    delete from public.candidate_skills existing
    where existing.tenant_id = p_tenant_id and existing.candidate_record_id = v_candidate_id
      and not exists (
        select 1 from jsonb_array_elements_text(v_skills) as skill(value)
        where lower(btrim(skill.value)) = existing.skill_key
      );

    insert into public.candidate_employments (tenant_id, candidate_record_id, position, details)
    select p_tenant_id, v_candidate_id, (entry.ordinality - 1)::integer, btrim(entry.value)
    from jsonb_array_elements_text(v_work_history) with ordinality as entry(value, ordinality)
    where btrim(entry.value) <> ''
    on conflict (tenant_id, candidate_record_id, position) do update set details = excluded.details;

    delete from public.candidate_employments existing
    where existing.tenant_id = p_tenant_id and existing.candidate_record_id = v_candidate_id
      and not exists (
        select 1 from jsonb_array_elements_text(v_work_history) with ordinality as entry(value, ordinality)
        where (entry.ordinality - 1)::integer = existing.position and btrim(entry.value) <> ''
      );

    insert into public.candidate_education (tenant_id, candidate_record_id, position, details)
    select p_tenant_id, v_candidate_id, (entry.ordinality - 1)::integer, btrim(entry.value)
    from jsonb_array_elements_text(v_education) with ordinality as entry(value, ordinality)
    where btrim(entry.value) <> ''
    on conflict (tenant_id, candidate_record_id, position) do update set details = excluded.details;

    delete from public.candidate_education existing
    where existing.tenant_id = p_tenant_id and existing.candidate_record_id = v_candidate_id
      and not exists (
        select 1 from jsonb_array_elements_text(v_education) with ordinality as entry(value, ordinality)
        where (entry.ordinality - 1)::integer = existing.position and btrim(entry.value) <> ''
      );

    for v_activity in
      select value
      from jsonb_array_elements(case when jsonb_typeof(v_candidate->'activities') = 'array' then v_candidate->'activities' else '[]'::jsonb end) as activity(value)
    loop
      if v_activity->>'action' in ('Candidate profile created', 'Candidate profile updated', 'Candidate withdrew consent')
         and coalesce(v_activity->>'id', '') ~* '^ACT-[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
         and nullif(btrim(v_activity->>'actorId'), '') is not null
         and nullif(btrim(v_activity->>'actorName'), '') is not null
         and nullif(btrim(v_activity->>'details'), '') is not null
         and coalesce(v_activity->>'at', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then
        v_event_id := substring(v_activity->>'id' from 5)::uuid;
        v_event_action := case when v_activity->>'action' = 'Candidate profile created' then 'created' else 'updated' end;
        v_changed_fields := to_jsonb(array(
          select btrim(field.value)
          from unnest(string_to_array(v_activity->>'details', ',')) as field(value)
          where btrim(field.value) <> ''
        ));
        if jsonb_array_length(v_changed_fields) > 0 then
          insert into public.candidate_events (
            tenant_id, event_id, candidate_record_id, action, changed_fields, actor_id, actor_name, occurred_at
          ) values (
            p_tenant_id, v_event_id, v_candidate_id, v_event_action, v_changed_fields,
            btrim(v_activity->>'actorId'), left(btrim(v_activity->>'actorName'), 120), (v_activity->>'at')::timestamptz
          ) on conflict (tenant_id, event_id) do nothing;

          select * into v_existing
          from public.candidate_events
          where tenant_id = p_tenant_id and event_id = v_event_id;
          if not found
             or v_existing.candidate_record_id is distinct from v_candidate_id
             or v_existing.action is distinct from v_event_action
             or v_existing.changed_fields is distinct from v_changed_fields
             or v_existing.actor_id is distinct from btrim(v_activity->>'actorId')
             or v_existing.actor_name is distinct from left(btrim(v_activity->>'actorName'), 120)
             or v_existing.occurred_at is distinct from (v_activity->>'at')::timestamptz then
            raise exception 'RecruitOS candidate event ID collision' using errcode = '23505';
          end if;
        end if;
      end if;
    end loop;
  end loop;
end;
$$;

create or replace function public.recruitos_sync_candidate_registry_from_workspace()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if new.store_key = 'workspace' then
    perform public.recruitos_sync_candidate_registry_payload(new.tenant_id, new.payload);
  end if;
  return new;
end;
$$;

-- Backfill the normalized registry before adding the NOT VALID foreign keys.
do $$
declare
  v_workspace record;
begin
  for v_workspace in
    select tenant_id, payload
    from public.workspace_stores
    where store_key = 'workspace'
    order by tenant_id
  loop
    perform public.recruitos_sync_candidate_registry_payload(v_workspace.tenant_id, v_workspace.payload);
  end loop;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.submissions'::regclass and conname = 'submissions_candidate_registry_fk'
  ) then
    alter table public.submissions add constraint submissions_candidate_registry_fk
      foreign key (tenant_id, candidate_record_id)
      references public.candidates (tenant_id, candidate_record_id) on delete restrict not valid;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.pipeline_events'::regclass and conname = 'pipeline_events_candidate_registry_fk'
  ) then
    alter table public.pipeline_events add constraint pipeline_events_candidate_registry_fk
      foreign key (tenant_id, candidate_record_id)
      references public.candidates (tenant_id, candidate_record_id) on delete restrict not valid;
  end if;
end;
$$;

alter function public.recruitos_record_candidate_pipeline(uuid, jsonb, jsonb, jsonb, jsonb, jsonb)
  set search_path = pg_catalog, pg_temp;

drop trigger if exists workspace_candidate_registry_projection on public.workspace_stores;
create trigger workspace_candidate_registry_projection
after insert or update on public.workspace_stores
for each row
when (new.store_key = 'workspace')
execute function public.recruitos_sync_candidate_registry_from_workspace();

revoke all on function public.recruitos_sync_candidate_registry_payload(uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_sync_candidate_registry_from_workspace() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_guard_candidate_identity() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_reject_candidate_event_mutation() from public, anon, authenticated, service_role;

comment on table public.candidates is 'Tenant-scoped normalized candidate profile projection; writes are synchronized transactionally from the workspace write boundary.';
comment on table public.candidate_events is 'Append-only candidate profile activity with field-name-only changes and server-owned actor/time.';
comment on function public.recruitos_sync_candidate_registry_payload(uuid, jsonb) is 'Synchronizes the candidate profile projection and append-only profile events for one tenant workspace snapshot.';
