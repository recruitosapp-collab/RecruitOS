-- Normalized, tenant-scoped recruiter/vendor master records and assignment integrity.
-- Contact/PII fields remain outside these public registry projections.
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
    raise exception 'Apply RecruitOS workspace, ATS and recruiter incentive migrations before normalized partner ownership.';
  end if;
end;
$$;

create table if not exists public.recruiters (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  recruiter_id text not null check (char_length(btrim(recruiter_id)) between 1 and 128 and recruiter_id=btrim(recruiter_id)),
  recruiter_code text,
  status text not null default '' check (char_length(status) <= 64),
  specialties jsonb not null default '[]'::jsonb check (jsonb_typeof(specialties)='array'),
  target jsonb check (target is null or jsonb_typeof(target) in ('number','string','null')),
  created_at timestamptz,
  updated_at timestamptz,
  source_hash text not null check (source_hash ~ '^[0-9a-f]{32}$'),
  source_kind text not null check (source_kind in ('workspace','legacy_reference')),
  is_archived boolean not null default false,
  archived_at timestamptz,
  primary key (tenant_id,recruiter_id),
  check ((is_archived and archived_at is not null) or (not is_archived and archived_at is null))
);

create table if not exists public.vendors (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  vendor_id text not null check (char_length(btrim(vendor_id)) between 1 and 128 and vendor_id=btrim(vendor_id)),
  vendor_code text,
  company_name text,
  status text not null default '' check (char_length(status) <= 64),
  specialty text check (specialty is null or char_length(specialty) <= 120),
  commission_percent numeric check (commission_percent is null or commission_percent between 0 and 100),
  created_at timestamptz,
  updated_at timestamptz,
  source_hash text not null check (source_hash ~ '^[0-9a-f]{32}$'),
  source_kind text not null check (source_kind in ('workspace','legacy_reference')),
  is_archived boolean not null default false,
  archived_at timestamptz,
  primary key (tenant_id,vendor_id),
  check ((is_archived and archived_at is not null) or (not is_archived and archived_at is null))
);

create unique index if not exists recruiters_tenant_active_code_uidx
  on public.recruiters(tenant_id,lower(recruiter_code))
  where recruiter_code is not null and recruiter_code<>'' and is_archived=false and source_kind='workspace';
create unique index if not exists vendors_tenant_active_code_uidx
  on public.vendors(tenant_id,lower(vendor_code))
  where vendor_code is not null and vendor_code<>'' and is_archived=false and source_kind='workspace';
create index if not exists recruiters_tenant_status_updated_idx
  on public.recruiters(tenant_id,status,updated_at desc,recruiter_id) where is_archived=false;
create index if not exists vendors_tenant_status_updated_idx
  on public.vendors(tenant_id,status,updated_at desc,vendor_id) where is_archived=false;
create index if not exists placements_tenant_partner_assignment_registry_idx
  on public.placements(tenant_id,recruiter_id,vendor_id);
create index if not exists recruiter_incentive_events_tenant_partner_registry_idx
  on public.recruiter_incentive_events(tenant_id,recruiter_record_id,occurred_at desc);

create table if not exists public.recruitos_partner_registry_state (
  tenant_id uuid primary key references public.agencies(id) on delete restrict,
  projection_ready boolean not null default false,
  source_updated_at timestamptz,
  source_payload_hash text check (source_payload_hash is null or source_payload_hash ~ '^[0-9a-f]{32}$'),
  updated_at timestamptz not null default now()
);

alter table public.recruiters enable row level security;
alter table public.vendors enable row level security;
alter table public.recruitos_partner_registry_state enable row level security;
revoke all on table public.recruiters,public.vendors,public.recruitos_partner_registry_state
  from public,anon,authenticated,service_role;

create or replace function public.recruitos_partner_try_timestamptz(p_value text)
returns timestamptz
language plpgsql
stable
set search_path=pg_catalog,pg_temp
as $function$
begin
  if p_value is null or btrim(p_value)='' then return null; end if;
  return p_value::timestamptz;
exception when others then
  return null;
end;
$function$;

create or replace function public.recruitos_sync_partner_registry(
  p_tenant_id uuid,p_payload jsonb,p_updated_at timestamptz
) returns void
language plpgsql
security definer
set search_path=pg_catalog,pg_temp
as $function$
declare
  v_recruiters jsonb;
  v_vendors jsonb;
  v_count bigint;
  v_distinct bigint;
  v_code_count bigint;
  v_code_distinct bigint;
  v_ready boolean := true;
  v_now timestamptz := coalesce(p_updated_at,now());
begin
  if p_tenant_id is null or jsonb_typeof(p_payload) is distinct from 'object'
    or jsonb_typeof(p_payload->'workspaceData') is distinct from 'object' then
    v_ready := false;
  else
    v_recruiters := p_payload #> '{workspaceData,Recruiters}';
    v_vendors := p_payload #> '{workspaceData,Vendors}';
    if jsonb_typeof(v_recruiters) is distinct from 'array'
      or jsonb_typeof(v_vendors) is distinct from 'array' then
      v_ready := false;
    end if;
  end if;

  if v_ready then
    select count(*),count(distinct nullif(btrim(value->>'id'),''))
      into v_count,v_distinct
    from jsonb_array_elements(v_recruiters) as item(value);
    if v_count<>v_distinct or exists (
      select 1 from jsonb_array_elements(v_recruiters) as item(value)
      where jsonb_typeof(value) is distinct from 'object'
        or jsonb_typeof(value->'id') is distinct from 'string'
        or coalesce(btrim(value->>'id'),'')=''
        or value->>'id'<>btrim(value->>'id')
        or char_length(value->>'id')>128
        or (value ? 'status' and jsonb_typeof(value->'status') not in ('string','null'))
        or char_length(coalesce(value->>'status',''))>64
        or (value ? 'recruiterCode' and jsonb_typeof(value->'recruiterCode') not in ('string','null'))
        or (value ? 'recordCode' and jsonb_typeof(value->'recordCode') not in ('string','null'))
        or (value ? 'code' and jsonb_typeof(value->'code') not in ('string','null'))
        or char_length(coalesce(value->>'recruiterCode',value->>'recordCode',value->>'code',''))>64
        or (value ? 'specialties' and jsonb_typeof(value->'specialties') not in ('array','string','null'))
        or (jsonb_typeof(value->'specialties')='string' and char_length(value->>'specialties')>64)
        or (jsonb_typeof(value->'specialties')='array' and (
          jsonb_array_length(value->'specialties')>40 or exists (
            select 1 from jsonb_array_elements(value->'specialties') as specialty(item)
            where jsonb_typeof(specialty.item) is distinct from 'string'
              or char_length(specialty.item #>> '{}')>64
          )
        ))
        or (value ? 'target' and jsonb_typeof(value->'target') not in ('number','string','null'))
        or char_length(coalesce(value->>'target',''))>80
        or (value ? 'createdAt' and jsonb_typeof(value->'createdAt') not in ('string','null'))
        or (value ? 'updatedAt' and jsonb_typeof(value->'updatedAt') not in ('string','null'))
        or (coalesce(value->>'createdAt','')<>'' and public.recruitos_partner_try_timestamptz(value->>'createdAt') is null)
        or (coalesce(value->>'updatedAt','')<>'' and public.recruitos_partner_try_timestamptz(value->>'updatedAt') is null)
    ) then v_ready := false; end if;

    if v_ready then
      select count(*),count(distinct lower(btrim(coalesce(value->>'recruiterCode',value->>'recordCode',value->>'code'))))
        into v_code_count,v_code_distinct
      from jsonb_array_elements(v_recruiters) as item(value)
      where nullif(btrim(coalesce(value->>'recruiterCode',value->>'recordCode',value->>'code')),'') is not null;
      if v_code_count<>v_code_distinct then v_ready := false; end if;
    end if;
  end if;

  if v_ready then
    select count(*),count(distinct nullif(btrim(value->>'id'),''))
      into v_count,v_distinct
    from jsonb_array_elements(v_vendors) as item(value);
    if v_count<>v_distinct or exists (
      select 1 from jsonb_array_elements(v_vendors) as item(value)
      where jsonb_typeof(value) is distinct from 'object'
        or jsonb_typeof(value->'id') is distinct from 'string'
        or coalesce(btrim(value->>'id'),'')=''
        or value->>'id'<>btrim(value->>'id')
        or char_length(value->>'id')>128
        or (value ? 'status' and jsonb_typeof(value->'status') not in ('string','null'))
        or char_length(coalesce(value->>'status',''))>64
        or (value ? 'vendorCode' and jsonb_typeof(value->'vendorCode') not in ('string','null'))
        or (value ? 'recordCode' and jsonb_typeof(value->'recordCode') not in ('string','null'))
        or (value ? 'code' and jsonb_typeof(value->'code') not in ('string','null'))
        or char_length(coalesce(value->>'vendorCode',value->>'recordCode',value->>'code',''))>64
        or (value ? 'companyName' and jsonb_typeof(value->'companyName') not in ('string','null'))
        or (value ? 'company' and jsonb_typeof(value->'company') not in ('string','null'))
        or char_length(coalesce(value->>'companyName',value->>'company',''))>180
        or (value ? 'specialty' and jsonb_typeof(value->'specialty') not in ('string','null'))
        or char_length(coalesce(value->>'specialty',''))>120
        or (value ? 'commissionPercent' and jsonb_typeof(value->'commissionPercent') not in ('number','string','null'))
        or (coalesce(value->>'commissionPercent','')<>'' and (
          value->>'commissionPercent' !~ '^[0-9]+([.][0-9]+)?$'
          or (value->>'commissionPercent')::numeric<0
          or (value->>'commissionPercent')::numeric>100
        ))
        or (value ? 'createdAt' and jsonb_typeof(value->'createdAt') not in ('string','null'))
        or (value ? 'updatedAt' and jsonb_typeof(value->'updatedAt') not in ('string','null'))
        or (coalesce(value->>'createdAt','')<>'' and public.recruitos_partner_try_timestamptz(value->>'createdAt') is null)
        or (coalesce(value->>'updatedAt','')<>'' and public.recruitos_partner_try_timestamptz(value->>'updatedAt') is null)
    ) then v_ready := false; end if;

    if v_ready then
      select count(*),count(distinct lower(btrim(coalesce(value->>'vendorCode',value->>'recordCode',value->>'code'))))
        into v_code_count,v_code_distinct
      from jsonb_array_elements(v_vendors) as item(value)
      where nullif(btrim(coalesce(value->>'vendorCode',value->>'recordCode',value->>'code')),'') is not null;
      if v_code_count<>v_code_distinct then v_ready := false; end if;
    end if;
  end if;

  if v_ready then
    update public.recruiters r set
      status='Archived',is_archived=true,archived_at=coalesce(r.archived_at,v_now),
      updated_at=v_now,source_hash=md5('archived:'||r.recruiter_id),source_kind='workspace'
    where r.tenant_id=p_tenant_id and r.source_kind='workspace' and not exists (
      select 1 from jsonb_array_elements(v_recruiters) as item(value) where value->>'id'=r.recruiter_id
    );    -- Free existing codes before the upsert so simultaneous code swaps remain atomic.
    update public.recruiters set recruiter_code=null
      where tenant_id=p_tenant_id and source_kind='workspace' and is_archived=false and recruiter_code is not null;

    insert into public.recruiters(
      tenant_id,recruiter_id,recruiter_code,status,specialties,target,created_at,updated_at,
      source_hash,source_kind,is_archived,archived_at
    )
    select p_tenant_id,value->>'id',
      nullif(btrim(coalesce(value->>'recruiterCode',value->>'recordCode',value->>'code')),''),
      coalesce(value->>'status',''),
      case
        when jsonb_typeof(value->'specialties')='array' then (
          select coalesce(jsonb_agg(to_jsonb(s.item) order by s.first_ordinal),'[]'::jsonb)
          from (
            select btrim(specialty.item #>> '{}') as item,min(specialty.ordinality) as first_ordinal
            from jsonb_array_elements(value->'specialties') with ordinality as specialty(item,ordinality)
            where btrim(specialty.item #>> '{}')<>''
            group by btrim(specialty.item #>> '{}')
          ) s
        )
        when jsonb_typeof(value->'specialties')='string' and btrim(value->>'specialties')<>'' then jsonb_build_array(btrim(value->>'specialties'))
        else '[]'::jsonb
      end,
      value->'target',
      public.recruitos_partner_try_timestamptz(value->>'createdAt'),
      public.recruitos_partner_try_timestamptz(value->>'updatedAt'),
      md5(value::text),'workspace',false,null
    from jsonb_array_elements(v_recruiters) as item(value)
    on conflict (tenant_id,recruiter_id) do update set
      recruiter_code=excluded.recruiter_code,status=excluded.status,specialties=excluded.specialties,
      target=excluded.target,created_at=excluded.created_at,updated_at=excluded.updated_at,
      source_hash=excluded.source_hash,source_kind='workspace',is_archived=false,archived_at=null;



    update public.vendors v set
      status='Archived',is_archived=true,archived_at=coalesce(v.archived_at,v_now),
      updated_at=v_now,source_hash=md5('archived:'||v.vendor_id),source_kind='workspace'
    where v.tenant_id=p_tenant_id and v.source_kind='workspace' and not exists (
      select 1 from jsonb_array_elements(v_vendors) as item(value) where value->>'id'=v.vendor_id
    );    -- Vendor codes may also be reassigned in one workspace transaction.
    update public.vendors set vendor_code=null
      where tenant_id=p_tenant_id and source_kind='workspace' and is_archived=false and vendor_code is not null;

    insert into public.vendors(
      tenant_id,vendor_id,vendor_code,company_name,status,specialty,commission_percent,
      created_at,updated_at,source_hash,source_kind,is_archived,archived_at
    )
    select p_tenant_id,value->>'id',
      nullif(btrim(coalesce(value->>'vendorCode',value->>'recordCode',value->>'code')),''),
      nullif(btrim(coalesce(value->>'companyName',value->>'company')),''),
      coalesce(value->>'status',''),nullif(btrim(value->>'specialty'),''),
      case when coalesce(value->>'commissionPercent','')='' then null else (value->>'commissionPercent')::numeric end,
      public.recruitos_partner_try_timestamptz(value->>'createdAt'),
      public.recruitos_partner_try_timestamptz(value->>'updatedAt'),
      md5(value::text),'workspace',false,null
    from jsonb_array_elements(v_vendors) as item(value)
    on conflict (tenant_id,vendor_id) do update set
      vendor_code=excluded.vendor_code,company_name=excluded.company_name,status=excluded.status,
      specialty=excluded.specialty,commission_percent=excluded.commission_percent,
      created_at=excluded.created_at,updated_at=excluded.updated_at,source_hash=excluded.source_hash,
      source_kind='workspace',is_archived=false,archived_at=null;


  end if;

  insert into public.recruitos_partner_registry_state(
    tenant_id,projection_ready,source_updated_at,source_payload_hash,updated_at
  ) values (
    p_tenant_id,v_ready,v_now,md5(coalesce(p_payload::text,'')),now()
  )
  on conflict (tenant_id) do update set
    projection_ready=excluded.projection_ready,source_updated_at=excluded.source_updated_at,
    source_payload_hash=excluded.source_payload_hash,updated_at=excluded.updated_at;
end;
$function$;

create or replace function public.recruitos_sync_partner_registry_workspace_trigger()
returns trigger
language plpgsql
security definer
set search_path=pg_catalog,pg_temp
as $function$
begin
  if new.store_key='workspace' then
    perform public.recruitos_sync_partner_registry(new.tenant_id,new.payload,new.updated_at);
  end if;
  return new;
end;
$function$;

create or replace function public.recruitos_archive_partner_registry_workspace_trigger()
returns trigger
language plpgsql
security definer
set search_path=pg_catalog,pg_temp
as $function$
declare
  v_tenant_id uuid;
  v_now timestamptz;
begin
  if tg_op='DELETE' then
    if old.store_key<>'workspace' then return old; end if;
    v_tenant_id:=old.tenant_id;
    v_now:=coalesce(old.updated_at,now());
  else
    if old.store_key<>'workspace' or new.store_key='workspace' then return new; end if;
    v_tenant_id:=old.tenant_id;
    v_now:=coalesce(new.updated_at,now());
  end if;
  update public.recruiters set status='Archived',is_archived=true,archived_at=coalesce(archived_at,v_now),
    updated_at=v_now,source_hash=md5('archived:'||recruiter_id)
    where tenant_id=v_tenant_id and source_kind='workspace';
  update public.vendors set status='Archived',is_archived=true,archived_at=coalesce(archived_at,v_now),
    updated_at=v_now,source_hash=md5('archived:'||vendor_id)
    where tenant_id=v_tenant_id and source_kind='workspace';
  update public.recruitos_partner_registry_state set projection_ready=false,source_updated_at=v_now,
    source_payload_hash=md5('workspace-removed'),updated_at=now()
    where tenant_id=v_tenant_id;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;

-- Freeze workspace writes across backfill and trigger installation so no concurrent
-- update can commit between the snapshot copy and the transactional sync trigger.
lock table public.workspace_stores,public.candidates,public.submissions,public.placements,
  public.requirements,public.recruiter_incentives,public.recruiter_incentive_events
  in share row exclusive mode;

-- Backfill from the current tenant workspace snapshots. Invalid/incomplete source arrays
-- remain explicitly not-ready and continue through the same-tenant compatibility reader.
select public.recruitos_sync_partner_registry(tenant_id,payload,updated_at)
from public.workspace_stores where store_key='workspace';

-- Preserve historical assignments as archived references before adding foreign keys.
alter table public.candidates
  add column if not exists recruiter_registry_id text generated always as (nullif(btrim(recruiter_id),'')) stored,
  add column if not exists vendor_registry_id text generated always as (nullif(btrim(vendor_id),'')) stored;
alter table public.submissions
  add column if not exists recruiter_registry_id text generated always as (nullif(btrim(recruiter_id),'')) stored,
  add column if not exists vendor_registry_id text generated always as (nullif(btrim(vendor_id),'')) stored;
alter table public.placements
  add column if not exists recruiter_registry_id text generated always as (nullif(btrim(recruiter_id),'')) stored,
  add column if not exists vendor_registry_id text generated always as (nullif(btrim(vendor_id),'')) stored;
alter table public.requirements
  add column if not exists recruiter_registry_id text generated always as (nullif(btrim(recruiter_id),'')) stored;
alter table public.recruiter_incentives
  add column if not exists recruiter_registry_id text generated always as (nullif(btrim(recruiter_record_id),'')) stored;
alter table public.recruiter_incentive_events
  add column if not exists recruiter_registry_id text generated always as (nullif(btrim(recruiter_record_id),'')) stored;


insert into public.recruiters(
  tenant_id,recruiter_id,status,specialties,source_hash,source_kind,is_archived,archived_at
)
select tenant_id,recruiter_id,'Archived','[]'::jsonb,md5('legacy:'||recruiter_id),'legacy_reference',true,now()
from (
  select tenant_id,nullif(btrim(recruiter_id),'') from public.candidates where nullif(btrim(recruiter_id),'') is not null
  union select tenant_id,nullif(btrim(recruiter_id),'') from public.submissions where nullif(btrim(recruiter_id),'') is not null
  union select tenant_id,nullif(btrim(recruiter_id),'') from public.placements where nullif(btrim(recruiter_id),'') is not null
  union select tenant_id,nullif(btrim(recruiter_id),'') from public.requirements where nullif(btrim(recruiter_id),'') is not null
  union select tenant_id,nullif(btrim(recruiter_record_id),'') from public.recruiter_incentives where nullif(btrim(recruiter_record_id),'') is not null
  union select tenant_id,nullif(btrim(recruiter_record_id),'') from public.recruiter_incentive_events where nullif(btrim(recruiter_record_id),'') is not null
) refs
on conflict (tenant_id,recruiter_id) do nothing;

insert into public.vendors(
  tenant_id,vendor_id,status,source_hash,source_kind,is_archived,archived_at
)
select tenant_id,vendor_id,'Archived',md5('legacy:'||vendor_id),'legacy_reference',true,now()
from (
  select tenant_id,nullif(btrim(vendor_id),'') from public.candidates where nullif(btrim(vendor_id),'') is not null
  union select tenant_id,nullif(btrim(vendor_id),'') from public.submissions where nullif(btrim(vendor_id),'') is not null
  union select tenant_id,nullif(btrim(vendor_id),'') from public.placements where nullif(btrim(vendor_id),'') is not null
) refs
on conflict (tenant_id,vendor_id) do nothing;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.candidates'::regclass and conname='candidates_recruiter_partner_fk') then
    alter table public.candidates add constraint candidates_recruiter_partner_fk
      foreign key (tenant_id,recruiter_registry_id) references public.recruiters(tenant_id,recruiter_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.candidates'::regclass and conname='candidates_vendor_partner_fk') then
    alter table public.candidates add constraint candidates_vendor_partner_fk
      foreign key (tenant_id,vendor_registry_id) references public.vendors(tenant_id,vendor_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.submissions'::regclass and conname='submissions_recruiter_partner_fk') then
    alter table public.submissions add constraint submissions_recruiter_partner_fk
      foreign key (tenant_id,recruiter_registry_id) references public.recruiters(tenant_id,recruiter_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.submissions'::regclass and conname='submissions_vendor_partner_fk') then
    alter table public.submissions add constraint submissions_vendor_partner_fk
      foreign key (tenant_id,vendor_registry_id) references public.vendors(tenant_id,vendor_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.placements'::regclass and conname='placements_recruiter_partner_fk') then
    alter table public.placements add constraint placements_recruiter_partner_fk
      foreign key (tenant_id,recruiter_registry_id) references public.recruiters(tenant_id,recruiter_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.placements'::regclass and conname='placements_vendor_partner_fk') then
    alter table public.placements add constraint placements_vendor_partner_fk
      foreign key (tenant_id,vendor_registry_id) references public.vendors(tenant_id,vendor_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.requirements'::regclass and conname='requirements_recruiter_partner_fk') then
    alter table public.requirements add constraint requirements_recruiter_partner_fk
      foreign key (tenant_id,recruiter_registry_id) references public.recruiters(tenant_id,recruiter_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.recruiter_incentives'::regclass and conname='recruiter_incentives_recruiter_partner_fk') then
    alter table public.recruiter_incentives add constraint recruiter_incentives_recruiter_partner_fk
      foreign key (tenant_id,recruiter_registry_id) references public.recruiters(tenant_id,recruiter_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.recruiter_incentive_events'::regclass and conname='recruiter_incentive_events_recruiter_partner_fk') then
    alter table public.recruiter_incentive_events add constraint recruiter_incentive_events_recruiter_partner_fk
      foreign key (tenant_id,recruiter_registry_id) references public.recruiters(tenant_id,recruiter_id) on delete restrict not valid;
  end if;
end;
$$;

alter table public.candidates validate constraint candidates_recruiter_partner_fk;
alter table public.candidates validate constraint candidates_vendor_partner_fk;
alter table public.submissions validate constraint submissions_recruiter_partner_fk;
alter table public.submissions validate constraint submissions_vendor_partner_fk;
alter table public.placements validate constraint placements_recruiter_partner_fk;
alter table public.placements validate constraint placements_vendor_partner_fk;
alter table public.requirements validate constraint requirements_recruiter_partner_fk;
alter table public.recruiter_incentives validate constraint recruiter_incentives_recruiter_partner_fk;
alter table public.recruiter_incentive_events validate constraint recruiter_incentive_events_recruiter_partner_fk;

create or replace function public.recruitos_guard_partner_assignment_active()
returns trigger
language plpgsql
security definer
set search_path=pg_catalog,pg_temp
as $function$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := '{}'::jsonb;
  v_tenant_id uuid;
  v_recruiter_id text;
  v_old_recruiter_id text;
  v_vendor_id text;
  v_old_vendor_id text;
  v_archived boolean;
begin
  if tg_op='UPDATE' then v_old:=to_jsonb(old); end if;
  v_tenant_id:=(v_new->>'tenant_id')::uuid;
  v_recruiter_id:=nullif(btrim(coalesce(v_new->>'recruiter_id',v_new->>'recruiter_record_id')),'');
  v_old_recruiter_id:=nullif(btrim(coalesce(v_old->>'recruiter_id',v_old->>'recruiter_record_id')),'');
  v_vendor_id:=nullif(btrim(v_new->>'vendor_id'),'');
  v_old_vendor_id:=nullif(btrim(v_old->>'vendor_id'),'');

  if v_recruiter_id is not null and (tg_op='INSERT' or v_recruiter_id is distinct from v_old_recruiter_id) then
    select is_archived into v_archived from public.recruiters
    where tenant_id=v_tenant_id and recruiter_id=v_recruiter_id;
    if not found or coalesce(v_archived,true) then
      raise exception 'New recruiter assignments must reference an active tenant recruiter' using errcode='23503';
    end if;
  end if;
  if v_vendor_id is not null and (tg_op='INSERT' or v_vendor_id is distinct from v_old_vendor_id) then
    select is_archived into v_archived from public.vendors
    where tenant_id=v_tenant_id and vendor_id=v_vendor_id;
    if not found or coalesce(v_archived,true) then
      raise exception 'New vendor assignments must reference an active tenant vendor' using errcode='23503';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists candidates_partner_assignment_guard on public.candidates;
create trigger candidates_partner_assignment_guard before insert or update on public.candidates
for each row execute function public.recruitos_guard_partner_assignment_active();
drop trigger if exists submissions_partner_assignment_guard on public.submissions;
create trigger submissions_partner_assignment_guard before insert or update on public.submissions
for each row execute function public.recruitos_guard_partner_assignment_active();
drop trigger if exists placements_partner_assignment_guard on public.placements;
create trigger placements_partner_assignment_guard before insert or update on public.placements
for each row execute function public.recruitos_guard_partner_assignment_active();
drop trigger if exists requirements_partner_assignment_guard on public.requirements;
create trigger requirements_partner_assignment_guard before insert or update on public.requirements
for each row execute function public.recruitos_guard_partner_assignment_active();
drop trigger if exists recruiter_incentives_partner_assignment_guard on public.recruiter_incentives;
create trigger recruiter_incentives_partner_assignment_guard before insert or update on public.recruiter_incentives
for each row execute function public.recruitos_guard_partner_assignment_active();

create trigger workspace_stores_partner_registry_sync
after insert or update on public.workspace_stores
for each row when (new.store_key='workspace')
execute function public.recruitos_sync_partner_registry_workspace_trigger();

create trigger workspace_stores_partner_registry_archive_on_delete
after delete on public.workspace_stores
for each row when (old.store_key='workspace')
execute function public.recruitos_archive_partner_registry_workspace_trigger();

create trigger workspace_stores_partner_registry_archive_on_key_change
after update on public.workspace_stores
for each row when (old.store_key='workspace' and new.store_key<>'workspace')
execute function public.recruitos_archive_partner_registry_workspace_trigger();

create or replace function public.recruitos_partner_registry_projection_current(p_tenant_id uuid)
returns boolean
language plpgsql
security definer
set search_path=pg_catalog,pg_temp
as $function$
declare
  v_ready boolean;
  v_state_updated timestamptz;
  v_state_hash text;
  v_workspace_updated timestamptz;
  v_workspace_hash text;
begin
  if coalesce(auth.role(),'')<>'service_role' then
    raise exception 'RecruitOS partner registry RPC is service-role only' using errcode='42501';
  end if;
  if p_tenant_id is null then raise exception 'Tenant is required' using errcode='22023'; end if;
  perform 1 from public.agencies where id=p_tenant_id for share;
  if not found then raise exception 'Workspace not found' using errcode='P0002'; end if;
  select s.projection_ready,s.source_updated_at,s.source_payload_hash,w.updated_at,md5(w.payload::text)
    into v_ready,v_state_updated,v_state_hash,v_workspace_updated,v_workspace_hash
  from public.workspace_stores w
  left join public.recruitos_partner_registry_state s on s.tenant_id=w.tenant_id
  where w.tenant_id=p_tenant_id and w.store_key='workspace'
  for share of w;
  return found and v_ready is true and v_state_updated is not distinct from v_workspace_updated
    and v_state_hash is not distinct from v_workspace_hash;
end;
$function$;

create or replace function public.recruitos_list_partner_registry(
  p_tenant_id uuid,p_view text,p_query text,p_status text,p_limit integer,p_offset integer
) returns jsonb
language plpgsql
security definer
set search_path=pg_catalog,pg_temp
as $function$
declare
  v_total bigint;
  v_rows jsonb;
  v_query text:=lower(btrim(coalesce(p_query,'')));
  v_status text:=nullif(lower(btrim(coalesce(p_status,''))),'');
begin
  if coalesce(auth.role(),'')<>'service_role' then
    raise exception 'RecruitOS partner registry RPC is service-role only' using errcode='42501';
  end if;
  if p_tenant_id is null or p_view is null or p_view not in ('recruiters','vendors')
    or char_length(coalesce(p_query,''))>120 or char_length(coalesce(p_status,''))>64
    or p_limit is null or p_limit<1 or p_limit>50
    or p_offset is null or p_offset<0 or p_offset>500000 then
    raise exception 'Invalid partner registry query' using errcode='22023';
  end if;
  if not public.recruitos_partner_registry_projection_current(p_tenant_id) then
    return jsonb_build_object('projection_ready',false,'rows','[]'::jsonb,'total',0);
  end if;

  if p_view='recruiters' then
    select count(*) into v_total
    from public.recruiters r
    where r.tenant_id=p_tenant_id and r.is_archived=false and r.source_kind='workspace'
      and (v_status is null or lower(r.status)=v_status)
      and (v_query='' or not exists (
        select 1 from regexp_split_to_table(v_query,'\s+') as terms(term)
        where terms.term<>'' and position(terms.term in lower(concat_ws(' ',r.recruiter_id,r.recruiter_code,r.status,r.specialties::text,r.target::text)))=0
      ));
    select coalesce(jsonb_agg(row_data order by updated_at desc nulls last,recruiter_id),'[]'::jsonb)
      into v_rows
    from (
      select r.recruiter_id,r.updated_at,
        jsonb_build_object('id',r.recruiter_id,'recruiterCode',r.recruiter_code,'status',r.status,
          'specialties',r.specialties,'target',r.target,'createdAt',r.created_at,'updatedAt',r.updated_at) as row_data
      from public.recruiters r
      where r.tenant_id=p_tenant_id and r.is_archived=false and r.source_kind='workspace'
        and (v_status is null or lower(r.status)=v_status)
        and (v_query='' or not exists (
          select 1 from regexp_split_to_table(v_query,'\s+') as terms(term)
          where terms.term<>'' and position(terms.term in lower(concat_ws(' ',r.recruiter_id,r.recruiter_code,r.status,r.specialties::text,r.target::text)))=0
        ))
      order by r.updated_at desc nulls last,r.recruiter_id
      limit p_limit offset p_offset
    ) page;
  else
    select count(*) into v_total
    from public.vendors v
    where v.tenant_id=p_tenant_id and v.is_archived=false and v.source_kind='workspace'
      and (v_status is null or lower(v.status)=v_status)
      and (v_query='' or not exists (
        select 1 from regexp_split_to_table(v_query,'\s+') as terms(term)
        where terms.term<>'' and position(terms.term in lower(concat_ws(' ',v.vendor_id,v.vendor_code,v.company_name,v.status,v.specialty,v.commission_percent::text)))=0
      ));
    select coalesce(jsonb_agg(row_data order by updated_at desc nulls last,vendor_id),'[]'::jsonb)
      into v_rows
    from (
      select v.vendor_id,v.updated_at,
        jsonb_build_object('id',v.vendor_id,'vendorCode',v.vendor_code,'companyName',v.company_name,
          'status',v.status,'specialty',v.specialty,'commissionPercent',v.commission_percent,
          'createdAt',v.created_at,'updatedAt',v.updated_at) as row_data
      from public.vendors v
      where v.tenant_id=p_tenant_id and v.is_archived=false and v.source_kind='workspace'
        and (v_status is null or lower(v.status)=v_status)
        and (v_query='' or not exists (
          select 1 from regexp_split_to_table(v_query,'\s+') as terms(term)
          where terms.term<>'' and position(terms.term in lower(concat_ws(' ',v.vendor_id,v.vendor_code,v.company_name,v.status,v.specialty,v.commission_percent::text)))=0
        ))
      order by v.updated_at desc nulls last,v.vendor_id
      limit p_limit offset p_offset
    ) page;
  end if;
  return jsonb_build_object('projection_ready',true,'rows',v_rows,'total',v_total);
end;
$function$;

create or replace function public.recruitos_get_partner_registry_record(
  p_tenant_id uuid,p_view text,p_record_id text
) returns jsonb
language plpgsql
security definer
set search_path=pg_catalog,pg_temp
as $function$
declare
  v_row jsonb;
begin
  if coalesce(auth.role(),'')<>'service_role' then
    raise exception 'RecruitOS partner detail RPC is service-role only' using errcode='42501';
  end if;
  if p_tenant_id is null or p_view is null or p_view not in ('recruiters','vendors')
    or p_record_id is null or char_length(btrim(p_record_id)) not between 1 and 128
    or p_record_id<>btrim(p_record_id) then
    raise exception 'Invalid partner detail query' using errcode='22023';
  end if;
  if not public.recruitos_partner_registry_projection_current(p_tenant_id) then
    return jsonb_build_object('projection_ready',false,'rows','[]'::jsonb,'total',0);
  end if;
  if p_view='recruiters' then
    select jsonb_build_object('id',r.recruiter_id,'recruiterCode',r.recruiter_code,'status',r.status,
      'specialties',r.specialties,'target',r.target,'createdAt',r.created_at,'updatedAt',r.updated_at)
      into v_row from public.recruiters r
      where r.tenant_id=p_tenant_id and r.recruiter_id=p_record_id
        and r.is_archived=false and r.source_kind='workspace';
  else
    select jsonb_build_object('id',v.vendor_id,'vendorCode',v.vendor_code,'companyName',v.company_name,
      'status',v.status,'specialty',v.specialty,'commissionPercent',v.commission_percent,
      'createdAt',v.created_at,'updatedAt',v.updated_at)
      into v_row from public.vendors v
      where v.tenant_id=p_tenant_id and v.vendor_id=p_record_id
        and v.is_archived=false and v.source_kind='workspace';
  end if;
  if v_row is null then return jsonb_build_object('projection_ready',true,'rows','[]'::jsonb,'total',0); end if;
  return jsonb_build_object('projection_ready',true,'rows',jsonb_build_array(v_row),'total',1);
end;
$function$;

revoke all on function public.recruitos_partner_try_timestamptz(text) from public,anon,authenticated,service_role;
revoke all on function public.recruitos_sync_partner_registry(uuid,jsonb,timestamptz) from public,anon,authenticated,service_role;
revoke all on function public.recruitos_sync_partner_registry_workspace_trigger() from public,anon,authenticated,service_role;
revoke all on function public.recruitos_archive_partner_registry_workspace_trigger() from public,anon,authenticated,service_role;
revoke all on function public.recruitos_guard_partner_assignment_active() from public,anon,authenticated,service_role;
revoke all on function public.recruitos_partner_registry_projection_current(uuid) from public,anon,authenticated,service_role;
revoke all on function public.recruitos_list_partner_registry(uuid,text,text,text,integer,integer) from public,anon,authenticated,service_role;
revoke all on function public.recruitos_get_partner_registry_record(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.recruitos_partner_registry_projection_current(uuid) to service_role;
grant execute on function public.recruitos_list_partner_registry(uuid,text,text,text,integer,integer) to service_role;
grant execute on function public.recruitos_get_partner_registry_record(uuid,text,text) to service_role;

comment on table public.recruiters is 'Tenant-scoped non-contact recruiter master projection; historical assignments are retained as archived references.';
comment on table public.vendors is 'Tenant-scoped non-contact vendor master projection; historical assignments are retained as archived references.';
comment on table public.recruitos_partner_registry_state is 'Transactional readiness watermark for recruiter/vendor projections against the tenant workspace source.';
comment on function public.recruitos_list_partner_registry(uuid,text,text,text,integer,integer)
  is 'Bounded tenant-scoped relational recruiter/vendor list read; no contact or tax PII.';
comment on function public.recruitos_get_partner_registry_record(uuid,text,text)
  is 'Bounded tenant-scoped relational recruiter/vendor detail read; archived records are not exposed.';
