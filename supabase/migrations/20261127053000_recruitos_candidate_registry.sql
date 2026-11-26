-- Tenant-scoped candidate ATS profile projection.
-- Apply after client, agreement and requirement registry migrations.
-- Candidate submissions remain on the separate candidate-pipeline migration chain until both stacks are integrated.

do $$
begin
  if to_regclass('public.agencies') is null
     or to_regclass('public.workspace_stores') is null
     or to_regclass('public.clients') is null
     or to_regclass('public.requirements') is null
     or to_regprocedure('public.recruitos_record_requirement_registry(uuid,jsonb,jsonb,text)') is null then
    raise exception 'Apply tenant workspace, client CRM, agreement and requirement registry migrations first.';
  end if;
end;
$$;

create table if not exists public.candidates (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  candidate_id text not null check (char_length(trim(candidate_id)) between 1 and 128),
  candidate_code text not null check (char_length(trim(candidate_code)) between 1 and 120),
  full_name text not null check (char_length(trim(full_name)) between 1 and 160),
  target_role text not null check (char_length(trim(target_role)) between 1 and 160),
  email text check (email is null or (email = lower(trim(email)) and char_length(email) <= 254)),
  phone text check (phone is null or char_length(phone) <= 40),
  location text not null default '' check (char_length(location) <= 200),
  experience_text text not null default '' check (char_length(experience_text) <= 100),
  status text not null default 'Sourced' check (status in ('Sourced','Screening','Shortlisted','Interview','Selected','Offered','Offer','Placed','Joined','Rejected','Withdrawn')),
  source text not null default 'Other' check (char_length(source) <= 80),
  recruiter_id text,
  recruiter_name_snapshot text not null default '' check (char_length(recruiter_name_snapshot) <= 160),
  vendor_id text,
  vendor_name_snapshot text not null default '' check (char_length(vendor_name_snapshot) <= 160),
  ownership_vendor_id text,
  ownership_vendor_name_snapshot text not null default '' check (char_length(ownership_vendor_name_snapshot) <= 160),
  ownership_start_date date,
  ownership_valid_until date,
  ownership_status text not null default 'Not claimed' check (ownership_status in ('Not claimed','Active','Expired','Released','Disputed')),
  consent_status text not null default 'Not captured' check (consent_status in ('Not captured','Captured','Withdrawn')),
  consent_date date,
  consent_withdrawn_at timestamptz,
  retention_until date,
  current_company text not null default '' check (char_length(current_company) <= 160),
  profile_snapshot jsonb not null check (jsonb_typeof(profile_snapshot) = 'object'),
  source_snapshot jsonb not null check (jsonb_typeof(source_snapshot) = 'object'),
  created_at timestamptz not null,
  created_by text not null check (char_length(trim(created_by)) between 1 and 120),
  updated_at timestamptz not null,
  updated_by text not null check (char_length(trim(updated_by)) between 1 and 120),
  primary key (tenant_id, candidate_id),
  check (consent_status <> 'Captured' or consent_date is not null),
  check (consent_status <> 'Withdrawn' or consent_withdrawn_at is not null),
  check (ownership_status <> 'Active' or (ownership_vendor_id is not null and ownership_start_date is not null and ownership_valid_until is not null and ownership_valid_until >= ownership_start_date)),
  check (ownership_start_date is null or ownership_valid_until is null or ownership_valid_until >= ownership_start_date),
  check (updated_at >= created_at)
);

create table if not exists public.candidate_skills (
  tenant_id uuid not null,
  candidate_id text not null,
  normalized_skill text not null check (char_length(trim(normalized_skill)) between 1 and 80),
  skill_name text not null check (char_length(trim(skill_name)) between 1 and 80),
  position integer not null check (position between 0 and 100),
  primary key (tenant_id, candidate_id, normalized_skill),
  unique (tenant_id, candidate_id, position),
  foreign key (tenant_id, candidate_id) references public.candidates(tenant_id, candidate_id) on delete restrict
);

create table if not exists public.candidate_employments (
  tenant_id uuid not null,
  candidate_id text not null,
  position integer not null check (position between 0 and 100),
  employer text not null default '' check (char_length(employer) <= 200),
  role_title text not null default '' check (char_length(role_title) <= 160),
  period_text text not null default '' check (char_length(period_text) <= 120),
  details text not null check (char_length(trim(details)) between 1 and 1000),
  primary key (tenant_id, candidate_id, position),
  foreign key (tenant_id, candidate_id) references public.candidates(tenant_id, candidate_id) on delete restrict
);

create table if not exists public.candidate_education (
  tenant_id uuid not null,
  candidate_id text not null,
  position integer not null check (position between 0 and 100),
  institution text not null default '' check (char_length(institution) <= 200),
  qualification text not null default '' check (char_length(qualification) <= 160),
  year_text text not null default '' check (char_length(year_text) <= 80),
  details text not null check (char_length(trim(details)) between 1 and 1000),
  primary key (tenant_id, candidate_id, position),
  foreign key (tenant_id, candidate_id) references public.candidates(tenant_id, candidate_id) on delete restrict
);

create table if not exists public.candidate_events (
  tenant_id uuid not null,
  candidate_id text not null,
  event_id uuid not null,
  event_type text not null check (event_type in ('created','updated','consent_changed','ownership_changed','status_changed')),
  changed_fields text[] not null default '{}',
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 120),
  actor_name text not null check (char_length(trim(actor_name)) between 1 and 120),
  occurred_at timestamptz not null,
  event_snapshot jsonb not null check (jsonb_typeof(event_snapshot) = 'object'),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, candidate_id) references public.candidates(tenant_id, candidate_id) on delete restrict
);

create unique index if not exists candidates_tenant_code_ci_uq
  on public.candidates (tenant_id, lower(candidate_code));
create index if not exists candidates_tenant_status_updated_idx
  on public.candidates (tenant_id, status, updated_at desc);
create index if not exists candidates_tenant_name_idx
  on public.candidates (tenant_id, lower(full_name), candidate_id);
create index if not exists candidates_tenant_email_lookup_idx
  on public.candidates (tenant_id, lower(email)) where email is not null;
create index if not exists candidates_tenant_phone_lookup_idx
  on public.candidates (tenant_id, regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g')) where phone is not null;
create index if not exists candidates_tenant_recruiter_status_idx
  on public.candidates (tenant_id, recruiter_id, status, updated_at desc) where recruiter_id is not null;
create index if not exists candidates_tenant_vendor_status_idx
  on public.candidates (tenant_id, vendor_id, status, updated_at desc) where vendor_id is not null;
create index if not exists candidate_skills_search_idx
  on public.candidate_skills (tenant_id, normalized_skill, candidate_id);
create index if not exists candidate_events_history_idx
  on public.candidate_events (tenant_id, candidate_id, occurred_at desc);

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

create or replace function public.recruitos_guard_candidate_row()
returns trigger language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '55000', message = 'Candidate profiles cannot be deleted from the ATS registry; preserve the record and use its lifecycle status.';
  end if;
  if tg_op = 'INSERT' then return new; end if;
  if row(old.tenant_id,old.candidate_id,old.candidate_code,old.created_at,old.created_by)
     is distinct from row(new.tenant_id,new.candidate_id,new.candidate_code,new.created_at,new.created_by) then
    raise exception using errcode = '55000', message = 'Candidate identity, record code and creator attribution are immutable.';
  end if;
  if old.consent_status = 'Captured' and new.consent_status = 'Captured' and old.consent_date is distinct from new.consent_date then
    raise exception using errcode = '55000', message = 'A captured candidate consent date cannot be rewritten.';
  end if;
  if old.consent_status = 'Captured' and new.consent_status = 'Not captured' then
    raise exception using errcode = '55000', message = 'Captured consent cannot be reset; record withdrawal and fresh consent instead.';
  end if;
  if old.consent_status = 'Withdrawn' and new.consent_status = 'Captured'
     and (new.consent_date is null or old.consent_withdrawn_at is null or new.consent_date < old.consent_withdrawn_at::date) then
    raise exception using errcode = '23514', message = 'Re-consent must be dated on or after the recorded withdrawal date.';
  end if;
  if old.consent_withdrawn_at is not null and new.consent_withdrawn_at is distinct from old.consent_withdrawn_at then
    raise exception using errcode = '55000', message = 'Candidate consent withdrawal evidence is immutable.';
  end if;
  if new.updated_at < old.updated_at or nullif(trim(new.updated_by),'') is null then
    raise exception using errcode = '23514', message = 'Candidate updates require a monotonic server timestamp and actor.';
  end if;
  return new;
end;
$$;

create or replace function public.recruitos_reject_candidate_event_mutation()
returns trigger language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  raise exception using errcode = '55000', message = 'Candidate event history is append-only.';
end;
$$;

drop trigger if exists candidates_guard_row on public.candidates;
create trigger candidates_guard_row before insert or update or delete on public.candidates
for each row execute function public.recruitos_guard_candidate_row();
drop trigger if exists candidate_events_append_only on public.candidate_events;
create trigger candidate_events_append_only before update or delete on public.candidate_events
for each row execute function public.recruitos_reject_candidate_event_mutation();

create or replace function public.recruitos_record_candidate_registry(
  p_tenant_id uuid,
  p_expected_workspace jsonb,
  p_next_workspace jsonb,
  p_audit_events jsonb,
  p_actor_id text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_requirement_result jsonb;
  v_rows jsonb;
  v_row jsonb;
  v_event jsonb;
  v_existing_event public.candidate_events%rowtype;
  v_existing_candidate public.candidates%rowtype;
  v_has_existing boolean;
  v_children_changed boolean;
  v_id text;
  v_code text;
  v_name text;
  v_role text;
  v_email text;
  v_phone text;
  v_location text;
  v_experience text;
  v_status text;
  v_source text;
  v_recruiter_id text;
  v_recruiter_name text;
  v_vendor_id text;
  v_vendor_name text;
  v_ownership_vendor_id text;
  v_ownership_vendor_name text;
  v_ownership_status text;
  v_ownership_start date;
  v_ownership_end date;
  v_consent_status text;
  v_consent_date date;
  v_consent_withdrawn_at timestamptz;
  v_retention_until date;
  v_current_company text;
  v_created_at timestamptz;
  v_created_by text;
  v_updated_at timestamptz;
  v_updated_by text;
  v_registry_attribution_version integer;
  v_profile jsonb;
  v_source_snapshot jsonb;
  v_skills jsonb;
  v_work_history jsonb;
  v_education jsonb;
  v_item jsonb;
  v_text text;
  v_parts text[];
  v_skill text;
  v_normalized_skill text;
  v_position integer;
  v_event_id uuid;
  v_event_type text;
  v_changed_fields text[];
  v_event_snapshot jsonb;
  v_seen_ids text[] := '{}';
  v_seen_codes text[] := '{}';
  v_seen_skills text[] := '{}';
  v_candidate_count integer := 0;
  v_event_count integer := 0;
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role required.';
  end if;
  if p_tenant_id is null or nullif(trim(p_actor_id),'') is null or char_length(trim(p_actor_id)) > 120 then
    raise exception using errcode = '22023', message = 'Tenant and authenticated candidate actor are required.';
  end if;
  if jsonb_typeof(p_next_workspace) is distinct from 'object'
     or jsonb_typeof(p_next_workspace -> 'candidates') is distinct from 'array'
     or jsonb_typeof(p_next_workspace -> 'workspaceData') is distinct from 'object'
     or (p_next_workspace -> 'workspaceData' ? 'Recruiters' and jsonb_typeof(p_next_workspace -> 'workspaceData' -> 'Recruiters') is distinct from 'array')
     or (p_next_workspace -> 'workspaceData' ? 'Vendors' and jsonb_typeof(p_next_workspace -> 'workspaceData' -> 'Vendors') is distinct from 'array')
     or jsonb_typeof(p_audit_events) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Candidate registry workspace and audit arrays are required.';
  end if;
  v_rows := p_next_workspace -> 'candidates';
  if jsonb_array_length(v_rows) > 10000 then
    raise exception using errcode = '22023', message = 'Candidate register exceeds the 10,000-record limit.';
  end if;

  -- The nested requirement RPC persists client, agreement, requirement and finance projections,
  -- locks the tenant and compare-and-swaps the same workspace snapshot. Any candidate failure below
  -- rolls that work back because nested PL/pgSQL calls share this transaction.
  v_requirement_result := public.recruitos_record_requirement_registry(
    p_tenant_id, p_expected_workspace, p_next_workspace, p_actor_id
  );
  if coalesce((v_requirement_result ->> 'ok')::boolean,false) is not true then
    raise exception using errcode = '55000', message = 'Nested requirement registry did not confirm persistence.';
  end if;

  if exists (
    select 1 from public.candidates c
    where c.tenant_id = p_tenant_id
      and not exists (
        select 1 from jsonb_array_elements(v_rows) item(value)
        where nullif(trim(item.value ->> 'id'),'') = c.candidate_id
      )
  ) then
    raise exception using errcode = '55000', message = 'Candidate profiles cannot be removed; preserve ATS history.';
  end if;

  for v_row in select value from jsonb_array_elements(v_rows)
  loop
    if jsonb_typeof(v_row) is distinct from 'object' then
      raise exception using errcode = '22023', message = 'Candidate record must be an object.';
    end if;
    v_id := nullif(trim(v_row ->> 'id'),'');
    v_code := nullif(trim(v_row ->> 'recordCode'),'');
    v_name := nullif(trim(v_row ->> 'name'),'');
    v_role := nullif(trim(v_row ->> 'role'),'');
    v_email := lower(nullif(trim(v_row ->> 'email'),''));
    v_phone := nullif(trim(v_row ->> 'phone'),'');
    v_location := coalesce(v_row ->> 'location','');
    v_experience := coalesce(v_row ->> 'experience','');
    v_status := coalesce(nullif(trim(v_row ->> 'status'),''),'Sourced');
    v_source := coalesce(nullif(trim(v_row ->> 'source'),''),'Other');
    v_recruiter_id := nullif(trim(v_row ->> 'recruiterId'),'');
    v_recruiter_name := coalesce(v_row ->> 'recruiter','');
    v_vendor_id := nullif(trim(v_row ->> 'vendorId'),'');
    v_vendor_name := coalesce(v_row ->> 'vendorName','');
    v_ownership_vendor_id := nullif(trim(v_row ->> 'ownershipVendorId'),'');
    v_ownership_vendor_name := coalesce(v_row ->> 'ownershipVendorName','');
    v_ownership_status := coalesce(nullif(trim(v_row ->> 'ownershipStatus'),''),'Not claimed');
    v_consent_status := coalesce(nullif(trim(v_row ->> 'consentStatus'),''),'Not captured');
    v_current_company := coalesce(v_row ->> 'currentCompany','');
    begin
      v_ownership_start := nullif(v_row ->> 'ownershipStartDate','')::date;
      v_ownership_end := nullif(v_row ->> 'ownershipValidUntil','')::date;
      v_consent_date := nullif(v_row ->> 'consentDate','')::date;
      v_consent_withdrawn_at := nullif(v_row ->> 'consentWithdrawnAt','')::timestamptz;
      v_retention_until := nullif(v_row ->> 'retentionUntil','')::date;
      v_created_at := coalesce(nullif(v_row ->> 'createdAt','')::timestamptz,v_now);
      v_updated_at := coalesce(nullif(v_row ->> 'updatedAt','')::timestamptz,v_now);
      v_registry_attribution_version := coalesce(nullif(v_row ->> 'registryAttributionVersion','')::integer,0);
      if v_registry_attribution_version = 1 then
        v_created_by := coalesce(nullif(trim(v_row ->> 'createdBy'),''),'legacy-import');
        v_updated_by := coalesce(nullif(trim(v_row ->> 'updatedBy'),''),'legacy-import');
      else
        v_created_by := 'legacy-import';
        v_updated_by := 'legacy-import';
      end if;
      if v_created_at > v_now or v_updated_at < v_created_at or v_updated_at > v_now then
        raise exception using errcode = '23514', message = 'Legacy candidate audit timestamps require reconciliation before relational projection.';
      end if;
    exception when others then
      raise exception using errcode = '22023', message = 'Candidate consent, retention, ownership or audit dates are invalid.';
    end;

    if v_id is null or v_id <> coalesce(v_row ->> 'id','') or char_length(v_id) > 128 or v_id = any(v_seen_ids)
       or v_code is null or v_code <> coalesce(v_row ->> 'recordCode','') or char_length(v_code) > 120 or lower(v_code) = any(v_seen_codes) then
      raise exception using errcode = '23505', message = 'Candidate IDs and record codes must be present and unique.';
    end if;
    v_seen_ids := array_append(v_seen_ids,v_id);
    v_seen_codes := array_append(v_seen_codes,lower(v_code));
    if v_name is null or char_length(v_name) > 160 or v_role is null or char_length(v_role) > 160
       or (v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'))
       or char_length(coalesce(v_phone,'')) > 40
       or (v_phone is not null and (char_length(regexp_replace(v_phone,'[^0-9]','','g')) < 7 or char_length(regexp_replace(v_phone,'[^0-9]','','g')) > 20))
       or char_length(v_location) > 200
       or char_length(v_experience) > 100 or char_length(v_source) > 80
       or char_length(v_current_company) > 160
       or v_status not in ('Sourced','Screening','Shortlisted','Interview','Selected','Offered','Offer','Placed','Joined','Rejected','Withdrawn')
       or v_consent_status not in ('Not captured','Captured','Withdrawn')
       or v_ownership_status not in ('Not claimed','Active','Expired','Released','Disputed') then
      raise exception using errcode = '22023', message = 'Candidate profile fields or lifecycle status are invalid.';
    end if;
    if v_consent_status = 'Captured' and v_consent_date is null then
      raise exception using errcode = '23514', message = 'Captured candidate consent requires a valid consent date.';
    end if;
    if v_consent_status = 'Withdrawn' and v_consent_withdrawn_at is null then
      raise exception using errcode = '23514', message = 'Withdrawn candidate consent requires a server-recorded withdrawal timestamp.';
    end if;
    if v_ownership_status = 'Active' and
       (v_ownership_vendor_id is null or v_ownership_start is null or v_ownership_end is null or v_ownership_end < v_ownership_start) then
      raise exception using errcode = '23514', message = 'Active candidate ownership requires a vendor and valid chronological dates.';
    end if;

    if v_recruiter_id is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(p_next_workspace -> 'workspaceData' -> 'Recruiters','[]'::jsonb)) x(value)
      where x.value ->> 'id' = v_recruiter_id
    ) then
      raise exception using errcode = '23503', message = 'Candidate recruiter must resolve inside the same workspace.';
    end if;
    if v_vendor_id is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(p_next_workspace -> 'workspaceData' -> 'Vendors','[]'::jsonb)) x(value)
      where x.value ->> 'id' = v_vendor_id
    ) then
      raise exception using errcode = '23503', message = 'Candidate source vendor must resolve inside the same workspace.';
    end if;
    if v_ownership_vendor_id is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(p_next_workspace -> 'workspaceData' -> 'Vendors','[]'::jsonb)) x(value)
      where x.value ->> 'id' = v_ownership_vendor_id
    ) then
      raise exception using errcode = '23503', message = 'Candidate ownership vendor must resolve inside the same workspace.';
    end if;

    select * into v_existing_candidate from public.candidates
    where tenant_id=p_tenant_id and candidate_id=v_id for update;
    v_has_existing := found;
    v_children_changed := not v_has_existing
      or coalesce(v_existing_candidate.source_snapshot -> 'skills','[]'::jsonb) is distinct from coalesce(v_row -> 'skills','[]'::jsonb)
      or coalesce(v_existing_candidate.source_snapshot -> 'workHistory','[]'::jsonb) is distinct from coalesce(v_row -> 'workHistory','[]'::jsonb)
      or coalesce(v_existing_candidate.source_snapshot -> 'education','[]'::jsonb) is distinct from coalesce(v_row -> 'education','[]'::jsonb);

    v_profile := v_row - array['activities','submissions','skills','workHistory','education','consentHistory','createdAt','createdBy','updatedAt','updatedBy','registryAttributionVersion','documents','resume','resumeData','fileData','content','cv','cvText','resumeText','parsedResume','extractedText','resumeUrl','cvUrl'];
    v_source_snapshot := v_row - array['activities','submissions','consentHistory','registryAttributionVersion','documents','resume','resumeData','fileData','content','cv','cvText','resumeText','parsedResume','extractedText','resumeUrl','cvUrl'];
    insert into public.candidates (
      tenant_id,candidate_id,candidate_code,full_name,target_role,email,phone,location,experience_text,status,source,
      recruiter_id,recruiter_name_snapshot,vendor_id,vendor_name_snapshot,ownership_vendor_id,ownership_vendor_name_snapshot,
      ownership_start_date,ownership_valid_until,ownership_status,consent_status,consent_date,consent_withdrawn_at,
      retention_until,current_company,profile_snapshot,source_snapshot,created_at,created_by,updated_at,updated_by
    ) values (
      p_tenant_id,v_id,v_code,v_name,v_role,v_email,v_phone,v_location,v_experience,v_status,v_source,
      v_recruiter_id,v_recruiter_name,v_vendor_id,v_vendor_name,v_ownership_vendor_id,v_ownership_vendor_name,
      v_ownership_start,v_ownership_end,v_ownership_status,v_consent_status,v_consent_date,v_consent_withdrawn_at,
      v_retention_until,v_current_company,v_profile,v_source_snapshot,v_created_at,v_created_by,v_updated_at,v_updated_by
    )
    on conflict (tenant_id,candidate_id) do update set
      full_name=excluded.full_name,target_role=excluded.target_role,email=excluded.email,phone=excluded.phone,
      location=excluded.location,experience_text=excluded.experience_text,status=excluded.status,source=excluded.source,
      recruiter_id=excluded.recruiter_id,recruiter_name_snapshot=excluded.recruiter_name_snapshot,
      vendor_id=excluded.vendor_id,vendor_name_snapshot=excluded.vendor_name_snapshot,
      ownership_vendor_id=excluded.ownership_vendor_id,ownership_vendor_name_snapshot=excluded.ownership_vendor_name_snapshot,
      ownership_start_date=excluded.ownership_start_date,ownership_valid_until=excluded.ownership_valid_until,
      ownership_status=excluded.ownership_status,consent_status=excluded.consent_status,consent_date=excluded.consent_date,
      consent_withdrawn_at=excluded.consent_withdrawn_at,retention_until=excluded.retention_until,
      current_company=excluded.current_company,profile_snapshot=excluded.profile_snapshot,
      source_snapshot=excluded.source_snapshot,updated_at=excluded.updated_at,updated_by=excluded.updated_by
    where public.candidates.source_snapshot is distinct from excluded.source_snapshot;

    if v_children_changed then
    delete from public.candidate_skills where tenant_id=p_tenant_id and candidate_id=v_id;
    v_skills := coalesce(v_row -> 'skills','[]'::jsonb);
    if jsonb_typeof(v_skills) = 'string' then
      select coalesce(jsonb_agg(to_jsonb(trim(skill))),'[]'::jsonb) into v_skills
      from regexp_split_to_table(v_skills #>> '{}','[,;]') skill where trim(skill) <> '';
    end if;
    if jsonb_typeof(v_skills) is distinct from 'array' then
      raise exception using errcode = '22023', message = 'Candidate skills must be an array.';
    end if;
    if jsonb_array_length(v_skills) > 100 then
      raise exception using errcode = '22023', message = 'Candidate skills must contain at most 100 entries.';
    end if;
    v_position := 0;
    v_seen_skills := '{}';
    for v_item in select value from jsonb_array_elements(v_skills)
    loop
      v_skill := nullif(trim(v_item #>> '{}'),'');
      if v_skill is null or char_length(v_skill) > 80 then
        raise exception using errcode = '22023', message = 'Candidate skill names must be non-empty and at most 80 characters.';
      end if;
      v_normalized_skill := lower(v_skill);
      if v_normalized_skill = any(v_seen_skills) then continue; end if;
      v_seen_skills := array_append(v_seen_skills,v_normalized_skill);
      insert into public.candidate_skills(tenant_id,candidate_id,normalized_skill,skill_name,position)
      values(p_tenant_id,v_id,v_normalized_skill,v_skill,v_position);
      v_position := v_position + 1;
    end loop;

    delete from public.candidate_employments where tenant_id=p_tenant_id and candidate_id=v_id;
    v_work_history := coalesce(v_row -> 'workHistory','[]'::jsonb);
    if jsonb_typeof(v_work_history) = 'string' then
      select coalesce(jsonb_agg(to_jsonb(trim(line))),'[]'::jsonb) into v_work_history
      from regexp_split_to_table(v_work_history #>> '{}',E'\\r?\\n') line where trim(line) <> '';
    end if;
    if jsonb_typeof(v_work_history) is distinct from 'array' then
      raise exception using errcode = '22023', message = 'Candidate work history must be an array.';
    end if;
    if jsonb_array_length(v_work_history) > 100 then
      raise exception using errcode = '22023', message = 'Candidate work history must contain at most 100 entries.';
    end if;
    v_position := 0;
    for v_item in select value from jsonb_array_elements(v_work_history)
    loop
      v_text := nullif(trim(v_item #>> '{}'),'');
      if v_text is null or char_length(v_text) > 1000 then
        raise exception using errcode = '22023', message = 'Candidate work history entries must be non-empty and at most 1,000 characters.';
      end if;
      v_parts := string_to_array(v_text,'·');
      if char_length(coalesce(trim(v_parts[1]),'')) > 200 or char_length(coalesce(trim(v_parts[2]),'')) > 160 or char_length(coalesce(trim(v_parts[3]),'')) > 120 then
        raise exception using errcode = '22023', message = 'Candidate employment segments exceed their supported lengths.';
      end if;
      insert into public.candidate_employments(tenant_id,candidate_id,position,employer,role_title,period_text,details)
      values(p_tenant_id,v_id,v_position,coalesce(trim(v_parts[1]),''),coalesce(trim(v_parts[2]),''),coalesce(trim(v_parts[3]),''),v_text);
      v_position := v_position + 1;
    end loop;

    delete from public.candidate_education where tenant_id=p_tenant_id and candidate_id=v_id;
    v_education := coalesce(v_row -> 'education','[]'::jsonb);
    if jsonb_typeof(v_education) = 'string' then
      select coalesce(jsonb_agg(to_jsonb(trim(line))),'[]'::jsonb) into v_education
      from regexp_split_to_table(v_education #>> '{}',E'\\r?\\n') line where trim(line) <> '';
    end if;
    if jsonb_typeof(v_education) is distinct from 'array' then
      raise exception using errcode = '22023', message = 'Candidate education must be an array.';
    end if;
    if jsonb_array_length(v_education) > 100 then
      raise exception using errcode = '22023', message = 'Candidate education must contain at most 100 entries.';
    end if;
    v_position := 0;
    for v_item in select value from jsonb_array_elements(v_education)
    loop
      v_text := nullif(trim(v_item #>> '{}'),'');
      if v_text is null or char_length(v_text) > 1000 then
        raise exception using errcode = '22023', message = 'Candidate education entries must be non-empty and at most 1,000 characters.';
      end if;
      v_parts := string_to_array(v_text,'·');
      if char_length(coalesce(trim(v_parts[1]),'')) > 200 or char_length(coalesce(trim(v_parts[2]),'')) > 160 or char_length(coalesce(trim(v_parts[3]),'')) > 80 then
        raise exception using errcode = '22023', message = 'Candidate education segments exceed their supported lengths.';
      end if;
      insert into public.candidate_education(tenant_id,candidate_id,position,institution,qualification,year_text,details)
      values(p_tenant_id,v_id,v_position,coalesce(trim(v_parts[1]),''),coalesce(trim(v_parts[2]),''),coalesce(trim(v_parts[3]),''),v_text);
      v_position := v_position + 1;
    end loop;

    end if;
    v_candidate_count := v_candidate_count + 1;
  end loop;

  for v_event in
    select value from jsonb_array_elements(p_audit_events) item(value)
    where value ->> 'entityType' = 'Candidate'
  loop
    if coalesce(v_event ->> 'id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       or coalesce(v_event ->> 'entityId','') = ''
       or v_event ->> 'actorId' is distinct from trim(p_actor_id)
       or coalesce(v_event ->> 'actorName','') = ''
       or coalesce(v_event ->> 'at','') = ''
       or coalesce(v_event ->> 'action','') not in ('created','updated') then
      raise exception using errcode = '22023', message = 'Candidate audit event metadata is invalid or not server-attributed.';
    end if;
    v_event_id := (v_event ->> 'id')::uuid;
    select coalesce(array_agg(distinct value order by value),'{}') into v_changed_fields
    from jsonb_array_elements_text(coalesce(v_event -> 'changedFields','[]'::jsonb)) item(value)
    where value not in ('activities','submissions','consentHistory','createdAt','createdBy','updatedAt','updatedBy','registryAttributionVersion','documents','resume','resumeData','fileData','content','cv','cvText','resumeText','parsedResume','extractedText','resumeUrl','cvUrl');
    if cardinality(v_changed_fields) = 0 then
      continue;
    end if;
    v_event_type := case
      when v_event ->> 'action' = 'created' then 'created'
      when v_changed_fields && array['consentStatus','consentDate','consentWithdrawnAt'] then 'consent_changed'
      when v_changed_fields && array['ownershipVendorId','ownershipVendorName','ownershipStartDate','ownershipValidUntil','ownershipStatus'] then 'ownership_changed'
      when v_changed_fields && array['status'] then 'status_changed'
      else 'updated'
    end;
    v_event_snapshot := jsonb_build_object('candidateId',v_event ->> 'entityId','changedFields',to_jsonb(v_changed_fields));
    if not exists (select 1 from public.candidates c where c.tenant_id=p_tenant_id and c.candidate_id=v_event ->> 'entityId') then
      raise exception using errcode = '23503', message = 'Candidate audit event references a missing candidate.';
    end if;
    select * into v_existing_event from public.candidate_events
    where tenant_id=p_tenant_id and event_id=v_event_id;
    if found then
      if v_existing_event.candidate_id is distinct from v_event ->> 'entityId'
         or v_existing_event.event_type is distinct from v_event_type
         or v_existing_event.changed_fields is distinct from v_changed_fields
         or v_existing_event.actor_id is distinct from p_actor_id
         or v_existing_event.actor_name is distinct from left(v_event ->> 'actorName',120)
         or v_existing_event.occurred_at is distinct from (v_event ->> 'at')::timestamptz
         or v_existing_event.event_snapshot is distinct from v_event_snapshot then
        raise exception using errcode = '23505', message = 'Candidate audit event ID conflicts with existing history.';
      end if;
    else
      insert into public.candidate_events(
        tenant_id,candidate_id,event_id,event_type,changed_fields,actor_id,actor_name,occurred_at,event_snapshot
      ) values (
        p_tenant_id,v_event ->> 'entityId',v_event_id,v_event_type,v_changed_fields,p_actor_id,
        left(v_event ->> 'actorName',120),(v_event ->> 'at')::timestamptz,v_event_snapshot
      );
      v_event_count := v_event_count + 1;
    end if;
  end loop;

  return jsonb_build_object('ok',true,'candidate_count',v_candidate_count,'event_count',v_event_count);
end;
$$;

revoke all on function public.recruitos_record_candidate_registry(uuid,jsonb,jsonb,jsonb,text) from public, anon, authenticated;
grant execute on function public.recruitos_record_candidate_registry(uuid,jsonb,jsonb,jsonb,text) to service_role;

comment on table public.candidates is
  'Tenant-scoped candidate ATS profile projection. Candidate PII is accessible only through server-authorized application paths; direct table grants are revoked.';
comment on table public.candidate_skills is
  'Normalized tenant-scoped candidate skills for searchable ATS filters; writes are composed in the candidate registry transaction.';
comment on table public.candidate_employments is
  'Normalized candidate work-history entries. The original user-entered line is preserved in details.';
comment on table public.candidate_education is
  'Normalized candidate education entries. The original user-entered line is preserved in details.';
comment on table public.candidate_events is
  'Append-only candidate profile/consent/ownership audit history. Event snapshots contain field names and opaque candidate references, not profile values.';
comment on function public.recruitos_record_candidate_registry(uuid,jsonb,jsonb,jsonb,text) is
  'Atomically persists client/agreement/requirement/finance compatibility state and tenant-scoped candidate profiles, skills, employment, education and audit events.';
