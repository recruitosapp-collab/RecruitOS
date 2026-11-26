-- Tenant-scoped requirement write-side projection and append-only requirement events.
-- Apply after the client CRM and agreement registry migrations in a disposable non-production database.

do $$
begin
  if to_regclass('public.agencies') is null or to_regclass('public.workspace_stores') is null
     or to_regclass('public.clients') is null or to_regclass('public.agreements') is null
     or to_regclass('public.agreement_versions') is null
     or to_regprocedure('public.recruitos_record_agreement_registry(uuid,jsonb,jsonb,text)') is null then
    raise exception 'Apply tenant workspace, client CRM and agreement registry migrations first.';
  end if;
end;
$$;

create table if not exists public.requirements (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  requirement_id text not null check (char_length(trim(requirement_id)) between 1 and 120),
  requirement_code text check (requirement_code is null or char_length(trim(requirement_code)) between 1 and 120),
  client_id text not null,
  client_name_snapshot text not null default '' check (char_length(client_name_snapshot) <= 200),
  agreement_id text,
  agreement_version integer,
  agreement_name_snapshot text not null default '' check (char_length(agreement_name_snapshot) <= 200),
  agreement_terms_snapshot jsonb check (agreement_terms_snapshot is null or jsonb_typeof(agreement_terms_snapshot) = 'object'),
  agreement_linked_at timestamptz,
  agreement_linked_by_id text,
  title text not null check (char_length(trim(title)) between 1 and 160),
  status text not null check (status in ('Active','Open','In Progress','Candidates Submitted','Interview','Offer','On Hold','Filled','Closed','Cancelled')),
  priority text not null default 'Medium' check (priority in ('High','Medium','Low')),
  location text not null default '' check (char_length(location) <= 200),
  openings integer not null default 1 check (openings between 1 and 10000),
  skills jsonb not null default '[]'::jsonb check (jsonb_typeof(skills) = 'array' and jsonb_array_length(skills) <= 100),
  min_experience_years numeric(5,2) not null default 0 check (min_experience_years between 0 and 60),
  max_experience_years numeric(5,2) not null default 0 check (max_experience_years between 0 and 60),
  salary_min_minor bigint not null default 0 check (salary_min_minor >= 0),
  salary_max_minor bigint not null default 0 check (salary_max_minor >= 0),
  currency char(3) not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  billing_terms_snapshot text not null default '' check (char_length(billing_terms_snapshot) <= 500),
  tat_days integer not null default 0 check (tat_days between 0 and 3650),
  due_date date,
  description text not null default '' check (char_length(description) <= 50000),
  recruiter_id text,
  recruiter_name_snapshot text not null default '' check (char_length(recruiter_name_snapshot) <= 160),
  account_manager_id text,
  account_manager_name_snapshot text not null default '' check (char_length(account_manager_name_snapshot) <= 160),
  created_at timestamptz not null,
  created_by text not null check (char_length(trim(created_by)) between 1 and 120),
  updated_at timestamptz not null,
  updated_by text not null check (char_length(trim(updated_by)) between 1 and 120),
  source_snapshot jsonb not null check (jsonb_typeof(source_snapshot) = 'object'),
  primary key (tenant_id, requirement_id),
  foreign key (tenant_id, client_id) references public.clients(tenant_id, client_id) on delete restrict,
  foreign key (tenant_id, agreement_id, agreement_version) references public.agreement_versions(tenant_id, agreement_id, version_no) on delete restrict,
  check ((agreement_id is null and agreement_version is null and agreement_name_snapshot = '' and agreement_terms_snapshot is null and agreement_linked_at is null and agreement_linked_by_id is null)
      or (agreement_id is not null and agreement_version > 0 and agreement_terms_snapshot is not null and agreement_linked_at is not null and nullif(trim(agreement_linked_by_id), '') is not null)),
  check (max_experience_years = 0 or max_experience_years >= min_experience_years),
  check (salary_max_minor = 0 or salary_max_minor >= salary_min_minor),
  check (updated_at >= created_at)
);

create table if not exists public.requirement_events (
  tenant_id uuid not null,
  requirement_id text not null,
  event_id uuid not null,
  event_type text not null check (event_type in ('created','updated','status_changed')),
  from_status text not null default '',
  to_status text not null default '',
  changed_fields text[] not null default '{}',
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 120),
  occurred_at timestamptz not null,
  event_snapshot jsonb not null check (jsonb_typeof(event_snapshot) = 'object'),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, requirement_id) references public.requirements(tenant_id, requirement_id) on delete restrict
);

create unique index if not exists requirements_tenant_code_ci_uq on public.requirements(tenant_id, lower(requirement_code)) where requirement_code is not null;
create index if not exists requirements_tenant_status_due_idx on public.requirements(tenant_id,status,due_date,priority);
create index if not exists requirements_tenant_client_status_idx on public.requirements(tenant_id,client_id,status,updated_at desc);
create index if not exists requirements_tenant_recruiter_status_idx on public.requirements(tenant_id,recruiter_id,status,updated_at desc);
create index if not exists requirement_events_tenant_history_idx on public.requirement_events(tenant_id,requirement_id,occurred_at desc);

alter table public.requirements enable row level security;
alter table public.requirement_events enable row level security;
revoke all on table public.requirements from public, anon, authenticated, service_role;
revoke all on table public.requirement_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_requirement_row()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if tg_op = 'DELETE' then raise exception using errcode = '55000', message = 'Requirement records cannot be deleted; close or cancel instead.'; end if;
  if tg_op = 'INSERT' then return new; end if;
  if row(old.tenant_id,old.requirement_id,old.requirement_code,old.client_id,old.client_name_snapshot,old.created_at,old.created_by)
     is distinct from row(new.tenant_id,new.requirement_id,new.requirement_code,new.client_id,new.client_name_snapshot,new.created_at,new.created_by) then
    raise exception using errcode = '55000', message = 'Requirement identity, client mapping and creator attribution are immutable.';
  end if;
  if old.agreement_id is not null and
     row(old.agreement_id,old.agreement_version,old.agreement_name_snapshot,old.agreement_terms_snapshot,old.agreement_linked_at,old.agreement_linked_by_id)
       is distinct from row(new.agreement_id,new.agreement_version,new.agreement_name_snapshot,new.agreement_terms_snapshot,new.agreement_linked_at,new.agreement_linked_by_id) then
    raise exception using errcode = '55000', message = 'An established requirement agreement link and its versioned terms are immutable.';
  end if;
  if old.agreement_id is null and new.agreement_id is null and
     row(old.agreement_version,old.agreement_name_snapshot,old.agreement_terms_snapshot,old.agreement_linked_at,old.agreement_linked_by_id)
       is distinct from row(new.agreement_version,new.agreement_name_snapshot,new.agreement_terms_snapshot,new.agreement_linked_at,new.agreement_linked_by_id) then
    raise exception using errcode = '55000', message = 'An unlinked requirement cannot carry or rewrite agreement metadata.';
  end if;
  if old.agreement_id is null and new.agreement_id is not null and
     (new.agreement_version is null or new.agreement_version <= 0 or new.agreement_terms_snapshot is null
       or new.agreement_linked_at is null or nullif(trim(new.agreement_linked_by_id),'') is null) then
    raise exception using errcode = '23514', message = 'A one-time agreement link requires a versioned terms snapshot and server attribution.';
  end if;
  if new.updated_at < old.updated_at or nullif(trim(new.updated_by),'') is null then
    raise exception using errcode = '23514', message = 'Requirement updates require a monotonic server timestamp and actor.';
  end if;
  if old.status in ('Filled','Closed','Cancelled') and new.status <> old.status then
    raise exception using errcode = '55000', message = 'Terminal requirements cannot be reopened.';
  end if;
  if old.status <> new.status and not (
    (old.status in ('Active','Open') and new.status in ('Active','Open','In Progress','Candidates Submitted','Interview','Offer','On Hold','Filled','Closed','Cancelled'))
    or (old.status = 'In Progress' and new.status in ('In Progress','Candidates Submitted','Interview','Offer','On Hold','Filled','Closed','Cancelled'))
    or (old.status = 'Candidates Submitted' and new.status in ('Candidates Submitted','Interview','Offer','On Hold','Filled','Closed','Cancelled'))
    or (old.status = 'Interview' and new.status in ('Interview','Offer','On Hold','Filled','Closed','Cancelled'))
    or (old.status = 'Offer' and new.status in ('Offer','On Hold','Filled','Closed','Cancelled'))
    or (old.status = 'On Hold' and new.status in ('On Hold','Active','Open','In Progress','Candidates Submitted','Interview','Offer','Filled','Closed','Cancelled'))
  ) then raise exception using errcode = '55000', message = 'Requirement status transition is not permitted.';
  end if;
  return new;
end;
$$;

create or replace function public.recruitos_reject_requirement_event_mutation()
returns trigger language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  raise exception using errcode = '55000', message = 'Requirement event history is append-only.';
end;
$$;

drop trigger if exists requirements_guard_row on public.requirements;
create trigger requirements_guard_row before insert or update or delete on public.requirements
for each row execute function public.recruitos_guard_requirement_row();
drop trigger if exists requirement_events_append_only on public.requirement_events;
create trigger requirement_events_append_only before update or delete on public.requirement_events
for each row execute function public.recruitos_reject_requirement_event_mutation();

create or replace function public.recruitos_record_requirement_registry(
  p_tenant_id uuid, p_expected_workspace jsonb, p_next_workspace jsonb, p_actor_id text
)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_agreement_result jsonb;
  v_rows jsonb;
  v_row jsonb;
  v_existing public.requirements%rowtype;
  v_has_existing boolean;
  v_id text; v_code text; v_client_id text; v_client_name text;
  v_agreement_id text; v_agreement_version integer; v_agreement_name text;
  v_agreement_snapshot jsonb;
  v_version_terms jsonb; v_linked_at timestamptz; v_linked_by text;
  v_title text; v_status text; v_priority text; v_location text; v_openings integer;
  v_skills jsonb; v_min_exp numeric; v_max_exp numeric; v_salary_min bigint; v_salary_max bigint;
  v_currency text; v_billing text; v_tat integer; v_due date; v_description text;
  v_recruiter_id text; v_recruiter_name text; v_manager_id text; v_manager_name text;
  v_created_at timestamptz; v_created_by text; v_updated_at timestamptz; v_updated_by text;
  v_event_id uuid; v_event_type text; v_event_snapshot jsonb; v_changed_fields text[];
  v_seen text[] := '{}'; v_count integer := 0; v_events integer := 0; v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception using errcode = '42501', message = 'Service role required.'; end if;
  if p_tenant_id is null or nullif(trim(p_actor_id),'') is null or char_length(trim(p_actor_id)) > 120 then
    raise exception using errcode = '22023', message = 'Tenant and authenticated requirement actor are required.';
  end if;
  if jsonb_typeof(p_next_workspace) is distinct from 'object' then raise exception using errcode = '22023', message = 'Workspace object required.'; end if;
  v_rows := coalesce(p_next_workspace -> 'requirements','[]'::jsonb);
  if jsonb_typeof(v_rows) = 'null' then v_rows := '[]'::jsonb; end if;
  if jsonb_typeof(v_rows) is distinct from 'array' or jsonb_array_length(v_rows) > 10000 then
    raise exception using errcode = '22023', message = 'Requirement register must be an array of at most 10,000 records.';
  end if;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then raise exception using errcode = '23503', message = 'Requirement tenant does not exist.'; end if;

  -- Nested PL/pgSQL calls share one transaction: client, agreement, finance,
  -- requirement projections and workspace compare-and-swap commit or roll back together.
  v_agreement_result := public.recruitos_record_agreement_registry(p_tenant_id,p_expected_workspace,p_next_workspace,p_actor_id);
  if coalesce((v_agreement_result ->> 'ok')::boolean,false) is not true then
    raise exception using errcode = '55000', message = 'Nested agreement registry did not confirm persistence.';
  end if;

  if exists (select 1 from public.requirements r where r.tenant_id = p_tenant_id
    and not exists (select 1 from jsonb_array_elements(v_rows) x(value) where nullif(trim(x.value ->> 'id'),'') = r.requirement_id)) then
    raise exception using errcode = '55000', message = 'Requirement records cannot be removed; preserve operational history.';
  end if;

  for v_row in select value from jsonb_array_elements(v_rows)
  loop
    if jsonb_typeof(v_row) is distinct from 'object' then raise exception using errcode = '22023', message = 'Requirement must be an object.'; end if;
    v_id := nullif(trim(v_row ->> 'id'),''); v_code := nullif(trim(v_row ->> 'recordCode'),'');
    v_client_id := nullif(trim(v_row ->> 'clientId'),''); v_client_name := coalesce(v_row ->> 'client','');
    v_agreement_id := nullif(trim(v_row ->> 'agreementId'),''); v_agreement_name := coalesce(v_row ->> 'agreementName','');
    v_agreement_snapshot := v_row -> 'agreementSnapshot'; v_version_terms := null; if jsonb_typeof(v_agreement_snapshot) = 'null' then v_agreement_snapshot := null; end if;
    v_title := coalesce(nullif(trim(v_row ->> 'role'),''),nullif(trim(v_row ->> 'title'),''));
    v_status := coalesce(nullif(trim(v_row ->> 'status'),''),'Active'); v_priority := coalesce(nullif(trim(v_row ->> 'priority'),''),'Medium');
    v_location := coalesce(v_row ->> 'location',''); v_billing := coalesce(v_row ->> 'billingTerms','');
    v_description := coalesce(v_row ->> 'description',''); v_recruiter_id := nullif(trim(v_row ->> 'recruiterId'),'');
    v_recruiter_name := coalesce(v_row ->> 'recruiter',''); v_manager_id := nullif(trim(v_row ->> 'accountManagerId'),'');
    v_manager_name := coalesce(v_row ->> 'accountManager','');
    v_currency := upper(coalesce(nullif(trim(v_row ->> 'currency'),''),nullif(trim(v_agreement_snapshot ->> 'currency'),''),'INR'));
    begin
      v_agreement_version := nullif(v_row ->> 'agreementVersion','')::integer;
      v_linked_at := nullif(v_row ->> 'agreementLinkedAt','')::timestamptz; v_linked_by := nullif(trim(v_row ->> 'agreementLinkedById'),'');
      v_openings := coalesce(nullif(v_row ->> 'openings','')::integer,1);
      v_min_exp := coalesce(nullif(v_row ->> 'minExperience','')::numeric,0); v_max_exp := coalesce(nullif(v_row ->> 'maxExperience','')::numeric,0);
      v_tat := coalesce(nullif(v_row ->> 'tatDays','')::integer,0);
      v_salary_min := public.recruitos_agreement_minor_units(v_row ->> 'salaryMin');
      v_salary_max := public.recruitos_agreement_minor_units(v_row ->> 'salaryMax');
      v_due := nullif(v_row ->> 'dueDate','')::date;
      v_created_at := coalesce(nullif(v_row ->> 'createdAt','')::timestamptz,v_now);
      v_created_by := coalesce(nullif(trim(v_row ->> 'createdBy'),''),'legacy-import');
      v_updated_at := coalesce(nullif(v_row ->> 'updatedAt','')::timestamptz,v_now);
      v_updated_by := coalesce(nullif(trim(v_row ->> 'updatedBy'),''),trim(p_actor_id));
    exception when others then raise exception using errcode = '22023', message = 'Requirement dates, experience, openings or salary values are invalid.';
    end;
    if jsonb_typeof(v_row -> 'skills') = 'array' then v_skills := v_row -> 'skills';
    elsif jsonb_typeof(v_row -> 'skills') = 'string' then
      select coalesce(jsonb_agg(to_jsonb(trim(skill))),'[]'::jsonb) into v_skills
      from regexp_split_to_table(v_row ->> 'skills',',') skill where trim(skill) <> '';
    elsif v_row ? 'skills' and jsonb_typeof(v_row -> 'skills') not in ('null','array') then
      raise exception using errcode = '22023', message = 'Requirement skills must be an array or comma-separated text.';
    else v_skills := '[]'::jsonb; end if;

    if v_id is null or char_length(v_id) > 120 or v_id = any(v_seen) then raise exception using errcode = '23505', message = 'Requirement IDs must be present and unique.'; end if;
    v_seen := array_append(v_seen,v_id);
    if v_client_id is null or not exists (select 1 from public.clients c where c.tenant_id = p_tenant_id and c.client_id = v_client_id) then
      raise exception using errcode = '23503', message = 'Requirement must reference a client in the same tenant.';
    end if;
    if v_title is null or char_length(v_title) > 160 or (v_code is not null and char_length(v_code) > 120)
       or v_status not in ('Active','Open','In Progress','Candidates Submitted','Interview','Offer','On Hold','Filled','Closed','Cancelled')
       or v_priority not in ('High','Medium','Low') or v_openings not between 1 and 10000
       or v_min_exp not between 0 and 60 or v_max_exp not between 0 and 60 or v_max_exp * 100 <> round(v_max_exp * 100)
       or v_min_exp * 100 <> round(v_min_exp * 100) or (v_max_exp > 0 and v_max_exp < v_min_exp)
       or v_salary_min < 0 or v_salary_max < 0 or (v_salary_max > 0 and v_salary_max < v_salary_min)
       or v_tat not between 0 and 3650 or v_currency !~ '^[A-Z]{3}$'
       or char_length(v_client_name) > 200 or char_length(v_agreement_name) > 200 or char_length(v_location) > 200
       or char_length(v_billing) > 500 or char_length(v_description) > 50000
       or char_length(v_recruiter_name) > 160 or char_length(v_manager_name) > 160
       or jsonb_typeof(v_skills) is distinct from 'array' or jsonb_array_length(v_skills) > 100 then
      raise exception using errcode = '22023', message = 'Requirement title, status, priority, bounds, skills or snapshots are invalid.';
    end if;
    if exists (select 1 from jsonb_array_elements(v_skills) s(value) where jsonb_typeof(s.value) is distinct from 'string' or char_length(trim(s.value #>> '{}')) not between 1 and 80) then
      raise exception using errcode = '22023', message = 'Requirement skills must be non-empty strings of at most 80 characters.';
    end if;
    if v_agreement_id is null then
      if v_agreement_version is not null or v_agreement_snapshot is not null or v_linked_at is not null or v_linked_by is not null then
        raise exception using errcode = '22023', message = 'Unlinked requirements cannot carry agreement linkage metadata.';
      end if;
    else
      if v_agreement_version is null or v_agreement_version <= 0 or jsonb_typeof(v_agreement_snapshot) is distinct from 'object' or v_linked_at is null or v_linked_by is null then
        raise exception using errcode = '22023', message = 'Linked requirements require a versioned terms snapshot and server link attribution.';
      end if;
      select av.terms_snapshot into v_version_terms
      from public.agreements a join public.agreement_versions av on av.tenant_id=a.tenant_id and av.agreement_id=a.agreement_id
      where a.tenant_id=p_tenant_id and a.agreement_id=v_agreement_id and a.client_id=v_client_id and av.version_no=v_agreement_version;
      if not found then raise exception using errcode = '23503', message = 'Requirement agreement version must belong to the same tenant client.'; end if;
      if v_version_terms is distinct from v_agreement_snapshot then
        raise exception using errcode = '23514', message = 'Requirement agreement snapshot must exactly match the immutable agreement version terms.';
      end if;
      if upper(coalesce(v_agreement_snapshot ->> 'currency','INR')) <> v_currency or coalesce(v_agreement_snapshot ->> 'paymentTerms','') <> v_billing then
        raise exception using errcode = '23514', message = 'Requirement billing terms and currency must match its agreement snapshot.';
      end if;
    end if;

    select * into v_existing from public.requirements where tenant_id=p_tenant_id and requirement_id=v_id for update;
    v_has_existing := found;
    if v_has_existing and v_existing.source_snapshot is distinct from v_row then
      if row(v_existing.requirement_code,v_existing.client_id) is distinct from row(v_code,v_client_id) then
        raise exception using errcode = '55000', message = 'Requirement code and client attribution are immutable.';
      end if;
      if v_existing.agreement_id is not null and row(v_existing.agreement_id,v_existing.agreement_version) is distinct from row(v_agreement_id,v_agreement_version) then
        raise exception using errcode = '55000', message = 'An established requirement agreement link cannot be changed.';
      end if;
      if v_existing.agreement_terms_snapshot is not null and v_existing.agreement_terms_snapshot is distinct from v_agreement_snapshot then
        raise exception using errcode = '55000', message = 'Requirement agreement terms snapshots are immutable.';
      end if;
      if v_existing.status in ('Filled','Closed','Cancelled') and v_existing.status <> v_status then
        raise exception using errcode = '55000', message = 'Terminal requirements cannot be reopened.';
      end if;
    end if;

    insert into public.requirements (
      tenant_id,requirement_id,requirement_code,client_id,client_name_snapshot,agreement_id,agreement_version,
      agreement_name_snapshot,agreement_terms_snapshot,agreement_linked_at,agreement_linked_by_id,title,status,priority,
      location,openings,skills,min_experience_years,max_experience_years,salary_min_minor,salary_max_minor,currency,
      billing_terms_snapshot,tat_days,due_date,description,recruiter_id,recruiter_name_snapshot,account_manager_id,
      account_manager_name_snapshot,created_at,created_by,updated_at,updated_by,source_snapshot
    ) values (
      p_tenant_id,v_id,v_code,v_client_id,v_client_name,v_agreement_id,v_agreement_version,v_agreement_name,
      v_agreement_snapshot,v_linked_at,v_linked_by,v_title,v_status,v_priority,v_location,v_openings,v_skills,
      v_min_exp,v_max_exp,v_salary_min,v_salary_max,v_currency,v_billing,v_tat,v_due,v_description,v_recruiter_id,
      v_recruiter_name,v_manager_id,v_manager_name,v_created_at,v_created_by,v_updated_at,v_updated_by,v_row
    )
    on conflict (tenant_id,requirement_id) do update set
      agreement_id=excluded.agreement_id,agreement_version=excluded.agreement_version,
      agreement_name_snapshot=excluded.agreement_name_snapshot,agreement_terms_snapshot=excluded.agreement_terms_snapshot,
      agreement_linked_at=excluded.agreement_linked_at,agreement_linked_by_id=excluded.agreement_linked_by_id,
      title=excluded.title,status=excluded.status,priority=excluded.priority,location=excluded.location,
      openings=excluded.openings,skills=excluded.skills,min_experience_years=excluded.min_experience_years,
      max_experience_years=excluded.max_experience_years,salary_min_minor=excluded.salary_min_minor,
      salary_max_minor=excluded.salary_max_minor,currency=excluded.currency,billing_terms_snapshot=excluded.billing_terms_snapshot,
      tat_days=excluded.tat_days,due_date=excluded.due_date,description=excluded.description,
      recruiter_id=excluded.recruiter_id,recruiter_name_snapshot=excluded.recruiter_name_snapshot,
      account_manager_id=excluded.account_manager_id,account_manager_name_snapshot=excluded.account_manager_name_snapshot,
      updated_at=excluded.updated_at,updated_by=excluded.updated_by,source_snapshot=excluded.source_snapshot
    where public.requirements.source_snapshot is distinct from excluded.source_snapshot;

    if not v_has_existing or v_existing.source_snapshot is distinct from v_row then
      if v_has_existing then
        select coalesce(array_agg(k order by k),'{}') into v_changed_fields
        from (select jsonb_object_keys(v_existing.source_snapshot) k union select jsonb_object_keys(v_row) k) fields
        where (v_existing.source_snapshot -> k) is distinct from (v_row -> k);
        v_event_type := case when v_existing.status <> v_status then 'status_changed' else 'updated' end;
        v_event_snapshot := jsonb_build_object('before',v_existing.source_snapshot,'after',v_row);
      else
        select coalesce(array_agg(k order by k),'{}') into v_changed_fields from jsonb_object_keys(v_row) fields(k);
        v_event_type := 'created'; v_event_snapshot := jsonb_build_object('before',null,'after',v_row);
      end if;
      v_event_id := md5(p_tenant_id::text || ':' || v_id || ':' || v_updated_at::text || ':' || v_row::text)::uuid;
      if exists (select 1 from public.requirement_events e where e.tenant_id=p_tenant_id and e.event_id=v_event_id and e.event_snapshot is distinct from v_event_snapshot) then
        raise exception using errcode = '55000', message = 'Existing requirement event cannot be replaced with different history.';
      end if;
      insert into public.requirement_events(tenant_id,requirement_id,event_id,event_type,from_status,to_status,changed_fields,actor_id,occurred_at,event_snapshot)
      values (p_tenant_id,v_id,v_event_id,v_event_type,case when v_has_existing then v_existing.status else '' end,v_status,v_changed_fields,v_updated_by,v_updated_at,v_event_snapshot)
      on conflict (tenant_id,event_id) do nothing;
      v_events := v_events + 1;
    end if;
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('ok',true,'requirement_count',v_count,'event_count',v_events,'agreement_registry',v_agreement_result);
end;
$$;

revoke all on function public.recruitos_guard_requirement_row() from public,anon,authenticated,service_role;
revoke all on function public.recruitos_reject_requirement_event_mutation() from public,anon,authenticated,service_role;
revoke all on function public.recruitos_record_requirement_registry(uuid,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.recruitos_record_requirement_registry(uuid,jsonb,jsonb,text) to service_role;
comment on table public.requirements is 'Tenant-scoped requirement write-side projection; workspace JSON remains the compatibility read model.';
comment on table public.requirement_events is 'Append-only server-attributed requirement create, edit and status history.';
