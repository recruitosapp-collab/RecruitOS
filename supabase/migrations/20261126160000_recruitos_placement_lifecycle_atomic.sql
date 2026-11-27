-- Tenant-scoped relational projections for offer, placement and replacement guarantee lifecycle.
-- The workspace snapshot remains the compatibility read model until parent entities are normalized.
create table if not exists public.placements (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  placement_id text not null check (char_length(trim(placement_id)) between 1 and 100),
  record_code text not null check (char_length(trim(record_code)) between 1 and 40),
  candidate_record_id text not null check (char_length(trim(candidate_record_id)) between 1 and 128),
  candidate_name text not null check (char_length(trim(candidate_name)) between 1 and 200),
  client_record_id text not null check (char_length(trim(client_record_id)) between 1 and 128),
  client_name text not null check (char_length(trim(client_name)) between 1 and 200),
  requirement_record_id text,
  requirement_role text not null default '' check (char_length(requirement_role) <= 200),
  recruiter_id text,
  recruiter_name text not null default '' check (char_length(recruiter_name) <= 200),
  vendor_id text,
  vendor_name text not null default '' check (char_length(vendor_name) <= 200),
  status text not null check (status in ('Offer Draft','Offer Extended','Offer Accepted','Joined','Replacement','Cancelled')),
  offer_date date,
  joining_date date,
  offer_amount_minor bigint check (offer_amount_minor is null or offer_amount_minor >= 0),
  fee_amount_minor bigint check (fee_amount_minor is null or fee_amount_minor >= 0),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  guarantee_days integer not null default 0 check (guarantee_days between 0 and 3650),
  guarantee_until date,
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  created_at timestamptz not null,
  created_by text not null check (char_length(trim(created_by)) between 1 and 128),
  updated_at timestamptz not null,
  updated_by text not null check (char_length(trim(updated_by)) between 1 and 128),
  primary key (tenant_id, placement_id),
  unique (tenant_id, record_code),
  check (status not in ('Joined','Replacement') or (joining_date is not null and candidate_record_id <> '' and client_record_id <> '')),
  check (guarantee_until is null or joining_date is not null),
  check (status not in ('Joined','Replacement') or
    ((guarantee_days=0 and guarantee_until is null) or (guarantee_days>0 and guarantee_until=joining_date+guarantee_days)))
);
create index if not exists placements_tenant_status_joining_idx on public.placements(tenant_id,status,joining_date desc);
create index if not exists placements_tenant_candidate_idx on public.placements(tenant_id,candidate_record_id);
create index if not exists placements_tenant_client_idx on public.placements(tenant_id,client_record_id);

create table if not exists public.placement_offer_documents (
  tenant_id uuid not null,
  placement_id text not null,
  document_id text not null check (char_length(trim(document_id)) between 1 and 100),
  label text not null check (char_length(trim(label)) between 1 and 120),
  required boolean not null,
  is_completed boolean not null default false,
  completed_at timestamptz,
  completed_by text,
  primary key (tenant_id,placement_id,document_id),
  foreign key (tenant_id,placement_id) references public.placements(tenant_id,placement_id) on delete restrict,
  check ((is_completed and completed_at is not null and completed_by is not null and char_length(trim(completed_by)) between 1 and 128)
    or (not is_completed and completed_at is null and completed_by is null))
);
create index if not exists placement_offer_documents_required_idx
  on public.placement_offer_documents(tenant_id,placement_id,required,is_completed);

create table if not exists public.placement_offer_document_events (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  event_id uuid not null,
  placement_id text not null,
  document_id text not null,
  action text not null check (action = 'document_completed'),
  label text not null check (char_length(trim(label)) between 1 and 120),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_name text not null check (char_length(trim(actor_name)) between 1 and 120),
  occurred_at timestamptz not null,
  primary key (tenant_id,event_id),
  foreign key (tenant_id,placement_id,document_id)
    references public.placement_offer_documents(tenant_id,placement_id,document_id) on delete restrict
);
create index if not exists placement_offer_document_events_time_idx
  on public.placement_offer_document_events(tenant_id,placement_id,occurred_at desc);

create table if not exists public.replacement_guarantees (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  placement_id text not null,
  candidate_record_id text not null check (char_length(trim(candidate_record_id)) between 1 and 128),
  client_record_id text not null check (char_length(trim(client_record_id)) between 1 and 128),
  requirement_record_id text,
  guarantee_start_date date not null,
  guarantee_end_date date,
  guarantee_days integer not null check (guarantee_days between 0 and 3650),
  case_id text,
  case_status text not null default 'Not applicable'
    check (case_status in ('Not applicable','Reported','Under review','Replacement in progress','Resolved','Declined')),
  reported_at date,
  opened_at timestamptz,
  opened_by text,
  updated_at timestamptz not null,
  updated_by text not null,
  closed_at date,
  closed_by text,
  claim_reason text not null default '' check (char_length(claim_reason) <= 1000),
  requested_resolution text not null default '' check (requested_resolution in ('','Replacement candidate','Fee credit','Other')),
  resolution_notes text not null default '' check (char_length(resolution_notes) <= 1000),
  replacement_notes text not null default '' check (char_length(replacement_notes) <= 1000),
  terms_snapshot jsonb not null check (jsonb_typeof(terms_snapshot) = 'object'),
  primary key (tenant_id,placement_id),
  unique (tenant_id,case_id),
  foreign key (tenant_id,placement_id) references public.placements(tenant_id,placement_id) on delete restrict,
  check ((guarantee_days = 0 and guarantee_end_date is null)
    or (guarantee_days > 0 and guarantee_end_date = guarantee_start_date + guarantee_days)),
  check ((case_status = 'Not applicable' and case_id is null)
    or (case_status <> 'Not applicable' and case_id is not null and reported_at is not null and opened_at is not null and opened_by is not null)),
  check (case_status not in ('Resolved','Declined') or (closed_at is not null and closed_by is not null and char_length(trim(resolution_notes)) between 10 and 1000)),
  check (case_status not in ('Reported','Under review','Replacement in progress','Resolved','Declined')
    or (char_length(trim(claim_reason)) between 10 and 1000 and requested_resolution <> ''))
);
create index if not exists replacement_guarantees_tenant_status_end_idx
  on public.replacement_guarantees(tenant_id,case_status,guarantee_end_date);

create table if not exists public.replacement_guarantee_events (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  event_id uuid not null,
  placement_id text not null,
  action text not null check (action in ('reported','status_changed','note_added')),
  from_status text not null check (from_status in ('Not applicable','Reported','Under review','Replacement in progress','Resolved','Declined')),
  to_status text not null check (to_status in ('Not applicable','Reported','Under review','Replacement in progress','Resolved','Declined')),
  reason text not null default '' check (char_length(reason) <= 1000),
  requested_resolution text not null default '' check (requested_resolution in ('','Replacement candidate','Fee credit','Other')),
  note text not null default '' check (char_length(note) <= 1000),
  resolution_notes text not null default '' check (char_length(resolution_notes) <= 1000),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_name text not null check (char_length(trim(actor_name)) between 1 and 120),
  occurred_at timestamptz not null,
  primary key (tenant_id,event_id),
  foreign key (tenant_id,placement_id) references public.replacement_guarantees(tenant_id,placement_id) on delete restrict
);
create index if not exists replacement_guarantee_events_time_idx
  on public.replacement_guarantee_events(tenant_id,placement_id,occurred_at desc);

alter table public.placements enable row level security;
alter table public.placement_offer_documents enable row level security;
alter table public.placement_offer_document_events enable row level security;
alter table public.replacement_guarantees enable row level security;
alter table public.replacement_guarantee_events enable row level security;
revoke all on table public.placements,public.placement_offer_documents,public.placement_offer_document_events,
  public.replacement_guarantees,public.replacement_guarantee_events from public,anon,authenticated,service_role;

create or replace function public.recruitos_guard_placement_mutation()
returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if tg_op = 'DELETE' then
    if old.status in ('Joined','Replacement')
      or exists(select 1 from public.placement_offer_document_events e where e.tenant_id=old.tenant_id and e.placement_id=old.placement_id)
      or exists(select 1 from public.replacement_guarantee_events e where e.tenant_id=old.tenant_id and e.placement_id=old.placement_id)
      or exists(select 1 from public.replacement_guarantees g where g.tenant_id=old.tenant_id and g.placement_id=old.placement_id and g.case_status<>'Not applicable') then
      raise exception 'Placement with joining or case history cannot be deleted' using errcode='55000';
    end if;
    delete from public.placement_offer_documents d where d.tenant_id=old.tenant_id and d.placement_id=old.placement_id;
    delete from public.replacement_guarantees g where g.tenant_id=old.tenant_id and g.placement_id=old.placement_id;
    return old;
  end if;
  if new.tenant_id is distinct from old.tenant_id or new.placement_id is distinct from old.placement_id
    or new.record_code is distinct from old.record_code or new.created_at is distinct from old.created_at
    or new.created_by is distinct from old.created_by then
    raise exception 'Placement identity is immutable' using errcode='55000';
  end if;
  if old.status in ('Joined','Replacement') and (
    new.candidate_record_id is distinct from old.candidate_record_id
    or new.candidate_name is distinct from old.candidate_name
    or new.client_record_id is distinct from old.client_record_id
    or new.client_name is distinct from old.client_name
    or new.requirement_record_id is distinct from old.requirement_record_id
    or new.requirement_role is distinct from old.requirement_role
    or new.recruiter_id is distinct from old.recruiter_id
    or new.recruiter_name is distinct from old.recruiter_name
    or new.vendor_id is distinct from old.vendor_id
    or new.vendor_name is distinct from old.vendor_name
    or new.offer_date is distinct from old.offer_date
    or new.joining_date is distinct from old.joining_date
    or new.offer_amount_minor is distinct from old.offer_amount_minor
    or new.fee_amount_minor is distinct from old.fee_amount_minor
    or new.currency is distinct from old.currency
    or new.guarantee_days is distinct from old.guarantee_days
    or new.guarantee_until is distinct from old.guarantee_until
  ) then raise exception 'Joined placement terms and ownership are immutable' using errcode='55000'; end if;
  if new.status is distinct from old.status and not (
    (old.status='Offer Draft' and new.status in ('Offer Extended','Cancelled'))
    or (old.status='Offer Extended' and new.status in ('Offer Accepted','Cancelled'))
    or (old.status='Offer Accepted' and new.status in ('Joined','Cancelled'))
    or (old.status='Joined' and new.status='Replacement')
  ) then raise exception 'Invalid offer and placement status transition' using errcode='23514'; end if;
  if old.status='Cancelled' and to_jsonb(new) is distinct from to_jsonb(old) then
    raise exception 'Cancelled placements are immutable' using errcode='55000';
  end if;
  return new;
end;$$;
drop trigger if exists placements_guard_mutation on public.placements;
create trigger placements_guard_mutation before update or delete on public.placements
for each row execute function public.recruitos_guard_placement_mutation();

create or replace function public.recruitos_guard_offer_document_mutation()
returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
declare v_status text;
begin
  select status into v_status from public.placements where tenant_id=old.tenant_id and placement_id=old.placement_id;
  if tg_op='DELETE' then
    if exists(select 1 from public.placement_offer_document_events e where e.tenant_id=old.tenant_id
      and e.placement_id=old.placement_id and e.document_id=old.document_id) then
      raise exception 'Offer document with completion history cannot be deleted' using errcode='55000';
    end if;
    if v_status in ('Joined','Replacement','Cancelled') then raise exception 'Offer checklist is locked' using errcode='55000'; end if;
    return old;
  end if;
  if new.tenant_id is distinct from old.tenant_id or new.placement_id is distinct from old.placement_id
    or new.document_id is distinct from old.document_id then raise exception 'Offer document identity is immutable' using errcode='55000'; end if;
  if old.is_completed and to_jsonb(new) is distinct from to_jsonb(old) then
    raise exception 'Completed offer documents are immutable' using errcode='55000';
  end if;
  if v_status<>'Offer Draft' and (new.label is distinct from old.label or new.required is distinct from old.required) then
    raise exception 'Offer checklist definitions are locked after extension' using errcode='55000';
  end if;
  if v_status in ('Joined','Replacement','Cancelled') and new.is_completed is distinct from old.is_completed then
    raise exception 'Offer checklist completion is locked' using errcode='55000';
  end if;
  return new;
end;$$;
drop trigger if exists placement_offer_documents_guard on public.placement_offer_documents;
create trigger placement_offer_documents_guard before update or delete on public.placement_offer_documents
for each row execute function public.recruitos_guard_offer_document_mutation();

create or replace function public.recruitos_guard_replacement_guarantee_mutation()
returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if tg_op='DELETE' then raise exception 'Replacement guarantee history cannot be deleted' using errcode='55000'; end if;
  if new.tenant_id is distinct from old.tenant_id or new.placement_id is distinct from old.placement_id then
    raise exception 'Replacement guarantee identity is immutable' using errcode='55000';
  end if;
  if old.case_status in ('Resolved','Declined') and to_jsonb(new) is distinct from to_jsonb(old) then
    raise exception 'Closed replacement guarantees are immutable' using errcode='55000';
  end if;
  if old.case_status<>'Not applicable' and (
    new.candidate_record_id is distinct from old.candidate_record_id
    or new.client_record_id is distinct from old.client_record_id
    or new.requirement_record_id is distinct from old.requirement_record_id
    or new.guarantee_start_date is distinct from old.guarantee_start_date
    or new.guarantee_end_date is distinct from old.guarantee_end_date
    or new.guarantee_days is distinct from old.guarantee_days
    or new.case_id is distinct from old.case_id
    or new.reported_at is distinct from old.reported_at
    or new.opened_at is distinct from old.opened_at
    or new.opened_by is distinct from old.opened_by
    or new.claim_reason is distinct from old.claim_reason
    or new.requested_resolution is distinct from old.requested_resolution
    or new.terms_snapshot is distinct from old.terms_snapshot
  ) then raise exception 'Opened replacement claim terms are immutable' using errcode='55000'; end if;
  if old.case_status not in ('Not applicable','Resolved','Declined') and new.case_status not in ('Resolved','Declined')
    and new.resolution_notes is distinct from old.resolution_notes then
    raise exception 'Replacement resolution notes can only be set when a claim is closed' using errcode='55000';
  end if;
  if new.case_status is distinct from old.case_status and not (
    (old.case_status='Not applicable' and new.case_status='Reported')
    or (old.case_status='Reported' and new.case_status in ('Under review','Declined'))
    or (old.case_status='Under review' and new.case_status in ('Replacement in progress','Resolved','Declined'))
    or (old.case_status='Replacement in progress' and new.case_status in ('Resolved','Declined'))
  ) then raise exception 'Invalid replacement guarantee transition' using errcode='23514'; end if;
  return new;
end;$$;
drop trigger if exists replacement_guarantees_guard on public.replacement_guarantees;
create trigger replacement_guarantees_guard before update or delete on public.replacement_guarantees
for each row execute function public.recruitos_guard_replacement_guarantee_mutation();

create or replace function public.recruitos_reject_placement_event_mutation()
returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin raise exception 'Placement lifecycle events are append-only' using errcode='55000'; end;$$;
drop trigger if exists placement_offer_document_events_append_only on public.placement_offer_document_events;
create trigger placement_offer_document_events_append_only before update or delete on public.placement_offer_document_events
for each row execute function public.recruitos_reject_placement_event_mutation();
drop trigger if exists replacement_guarantee_events_append_only on public.replacement_guarantee_events;
create trigger replacement_guarantee_events_append_only before update or delete on public.replacement_guarantee_events
for each row execute function public.recruitos_reject_placement_event_mutation();

create or replace function public.recruitos_record_placement_workflow(
  p_tenant_id uuid,
  p_expected_workspace jsonb,
  p_workspace jsonb,
  p_audit_events jsonb,
  p_submissions jsonb,
  p_pipeline_events jsonb,
  p_interviews jsonb,
  p_interview_events jsonb,
  p_placements jsonb,
  p_offer_documents jsonb,
  p_offer_document_events jsonb,
  p_guarantees jsonb,
  p_guarantee_events jsonb,
  p_deleted_placement_ids jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  v_current_workspace jsonb;
  v_current_audit jsonb;
  v_result jsonb;
  v_duplicate boolean:=false;
  v_nested boolean:=false;
  v_placement record;
  v_document record;
  v_offer_event record;
  v_guarantee record;
  v_guarantee_event record;
  v_deleted text;
  v_snapshot jsonb;
  v_existing_offer_event public.placement_offer_document_events%rowtype;
  v_existing_guarantee_event public.replacement_guarantee_events%rowtype;
begin
  if coalesce(auth.role(),'')<>'service_role' then
    raise exception 'RecruitOS placement workflow RPC is service-role only' using errcode='42501';
  end if;
  if p_tenant_id is null or jsonb_typeof(p_workspace) is distinct from 'object'
    or jsonb_typeof(p_workspace->'workspaceData') is distinct from 'object'
    or jsonb_typeof(p_workspace->'workspaceData'->'Placements') is distinct from 'array'
    or jsonb_typeof(p_audit_events) is distinct from 'array'
    or jsonb_typeof(p_submissions) is distinct from 'array'
    or jsonb_typeof(p_pipeline_events) is distinct from 'array'
    or jsonb_typeof(p_interviews) is distinct from 'array'
    or jsonb_typeof(p_interview_events) is distinct from 'array'
    or jsonb_typeof(p_placements) is distinct from 'array'
    or jsonb_typeof(p_offer_documents) is distinct from 'array'
    or jsonb_typeof(p_offer_document_events) is distinct from 'array'
    or jsonb_typeof(p_guarantees) is distinct from 'array'
    or jsonb_typeof(p_guarantee_events) is distinct from 'array'
    or jsonb_typeof(p_deleted_placement_ids) is distinct from 'array' then
    raise exception 'Invalid placement workflow payload' using errcode='22023';
  end if;
  if jsonb_array_length(p_interview_events)>0 and jsonb_array_length(p_interviews)=0 then
    raise exception 'Interview event projections are required' using errcode='22023';
  end if;
  if jsonb_array_length(p_pipeline_events)>0 and jsonb_array_length(p_submissions)=0 then
    raise exception 'Candidate submission projections are required' using errcode='22023';
  end if;
  if jsonb_array_length(p_interview_events)=0 and jsonb_array_length(p_pipeline_events)=0
    and jsonb_array_length(p_submissions)>0 then
    raise exception 'Pipeline projections require pipeline events' using errcode='22023';
  end if;

  -- Reuse the existing CAS workflow RPCs so simultaneous pipeline/interview/placement
  -- changes commit or roll back together. Nested function calls share this transaction.
  if jsonb_array_length(p_interview_events)>0 then
    v_result:=public.recruitos_record_recruitment_workflow(
      p_tenant_id,p_expected_workspace,p_workspace,p_audit_events,p_submissions,p_pipeline_events,p_interviews,p_interview_events
    );
    if not coalesce((v_result->>'saved')::boolean,false) then return v_result; end if;
    v_nested:=true;
    v_duplicate:=coalesce((v_result->>'duplicate')::boolean,false);
  elsif jsonb_array_length(p_pipeline_events)>0 then
    v_result:=public.recruitos_record_candidate_pipeline(
      p_tenant_id,p_expected_workspace,p_workspace,p_audit_events,p_submissions,p_pipeline_events
    );
    if not coalesce((v_result->>'saved')::boolean,false) then return v_result; end if;
    v_nested:=true;
    v_duplicate:=coalesce((v_result->>'duplicate')::boolean,false);
  else
    perform 1 from public.agencies where id=p_tenant_id for update;
    if not found then raise exception 'Workspace tenant was not found' using errcode='P0002'; end if;
    select payload into v_current_workspace from public.workspace_stores
      where tenant_id=p_tenant_id and store_key='workspace' for update;
    if v_current_workspace is distinct from p_expected_workspace then
      if v_current_workspace is distinct from p_workspace then
        return jsonb_build_object('saved',false,'reason','conflict');
      end if;
      v_duplicate:=true;
    else
      select payload into v_current_audit from public.workspace_stores
        where tenant_id=p_tenant_id and store_key='audit-events' for update;
      if v_current_audit is not null and jsonb_typeof(v_current_audit)<>'array' then
        raise exception 'RecruitOS audit store is invalid' using errcode='22023';
      end if;
    end if;
  end if;

  -- Every relational placement projection must be an exact snapshot of the
  -- corresponding server-validated workspace placement.
  for v_placement in select * from jsonb_to_recordset(p_placements) as r(
    placement_id text,record_code text,candidate_record_id text,candidate_name text,client_record_id text,client_name text,
    requirement_record_id text,requirement_role text,recruiter_id text,recruiter_name text,vendor_id text,vendor_name text,
    status text,offer_date date,joining_date date,offer_amount_minor bigint,fee_amount_minor bigint,currency text,
    guarantee_days integer,guarantee_until date,snapshot jsonb,created_at timestamptz,created_by text,updated_at timestamptz,updated_by text
  ) loop
    if v_placement.snapshot is null or jsonb_typeof(v_placement.snapshot)<>'object'
      or v_placement.snapshot->>'id' is distinct from v_placement.placement_id
      or not exists(select 1 from jsonb_array_elements(p_workspace->'workspaceData'->'Placements') p(value)
        where p.value=v_placement.snapshot) then
      raise exception 'Placement projection does not match the validated workspace' using errcode='22023';
    end if;
    if coalesce(v_placement.candidate_record_id,'')='' or coalesce(v_placement.client_record_id,'')=''
      or coalesce(v_placement.record_code,'')='' or coalesce(v_placement.created_by,'')=''
      or coalesce(v_placement.updated_by,'')='' then
      raise exception 'Placement projection is missing required ownership fields' using errcode='22023';
    end if;
    if v_placement.status in ('Joined','Replacement') and v_placement.joining_date is null then
      raise exception 'Joined placement requires a joining date' using errcode='23514';
    end if;
    insert into public.placements(
      tenant_id,placement_id,record_code,candidate_record_id,candidate_name,client_record_id,client_name,
      requirement_record_id,requirement_role,recruiter_id,recruiter_name,vendor_id,vendor_name,status,
      offer_date,joining_date,offer_amount_minor,fee_amount_minor,currency,guarantee_days,guarantee_until,
      snapshot,created_at,created_by,updated_at,updated_by
    ) values (
      p_tenant_id,v_placement.placement_id,v_placement.record_code,v_placement.candidate_record_id,v_placement.candidate_name,
      v_placement.client_record_id,v_placement.client_name,v_placement.requirement_record_id,v_placement.requirement_role,
      v_placement.recruiter_id,v_placement.recruiter_name,v_placement.vendor_id,v_placement.vendor_name,v_placement.status,
      v_placement.offer_date,v_placement.joining_date,v_placement.offer_amount_minor,v_placement.fee_amount_minor,
      v_placement.currency,v_placement.guarantee_days,v_placement.guarantee_until,v_placement.snapshot,
      v_placement.created_at,v_placement.created_by,v_placement.updated_at,v_placement.updated_by
    ) on conflict(tenant_id,placement_id) do update set
      candidate_record_id=excluded.candidate_record_id,candidate_name=excluded.candidate_name,
      client_record_id=excluded.client_record_id,client_name=excluded.client_name,
      requirement_record_id=excluded.requirement_record_id,requirement_role=excluded.requirement_role,
      recruiter_id=excluded.recruiter_id,recruiter_name=excluded.recruiter_name,vendor_id=excluded.vendor_id,
      vendor_name=excluded.vendor_name,status=excluded.status,offer_date=excluded.offer_date,joining_date=excluded.joining_date,
      offer_amount_minor=excluded.offer_amount_minor,fee_amount_minor=excluded.fee_amount_minor,currency=excluded.currency,
      guarantee_days=excluded.guarantee_days,guarantee_until=excluded.guarantee_until,snapshot=excluded.snapshot,
      updated_at=excluded.updated_at,updated_by=excluded.updated_by;
  end loop;

  -- Upsert the complete current checklist for every changed placement; removed
  -- incomplete draft items are deleted only if no append-only completion event exists.
  delete from public.placement_offer_documents d
    where d.tenant_id=p_tenant_id
      and d.placement_id in (select x.placement_id from jsonb_to_recordset(p_placements) x(placement_id text))
      and exists(select 1 from jsonb_to_recordset(p_placements) p(placement_id text,snapshot jsonb)
        where p.placement_id=d.placement_id and jsonb_typeof(p.snapshot->'offerChecklist')='array')
      and not exists(select 1 from jsonb_to_recordset(p_offer_documents) x(placement_id text,document_id text)
        where x.placement_id=d.placement_id and x.document_id=d.document_id);
  for v_document in select * from jsonb_to_recordset(p_offer_documents) as r(
    placement_id text,document_id text,label text,required boolean,is_completed boolean,completed_at timestamptz,completed_by text
  ) loop
    select snapshot into v_snapshot from jsonb_to_recordset(p_placements) p(placement_id text,snapshot jsonb)
      where p.placement_id=v_document.placement_id;
    if v_snapshot is null or not exists(
      select 1 from jsonb_array_elements(coalesce(v_snapshot->'offerChecklist','[]'::jsonb)) item(value)
      where item.value->>'id'=v_document.document_id and item.value->>'label'=v_document.label
        and (item.value->>'required')::boolean=v_document.required
        and (item.value->>'done')::boolean=v_document.is_completed
        and coalesce(item.value->>'completedBy','')=coalesce(v_document.completed_by,'')
        and nullif(item.value->>'completedAt','')::timestamptz is not distinct from v_document.completed_at
    ) then raise exception 'Offer document projection does not match workspace checklist' using errcode='22023'; end if;
    insert into public.placement_offer_documents(
      tenant_id,placement_id,document_id,label,required,is_completed,completed_at,completed_by
    ) values (
      p_tenant_id,v_document.placement_id,v_document.document_id,v_document.label,v_document.required,
      v_document.is_completed,v_document.completed_at,v_document.completed_by
    ) on conflict(tenant_id,placement_id,document_id) do update set
      label=excluded.label,required=excluded.required,is_completed=excluded.is_completed,
      completed_at=excluded.completed_at,completed_by=excluded.completed_by;
  end loop;

  for v_offer_event in select * from jsonb_to_recordset(p_offer_document_events) as r(
    event_id uuid,placement_id text,document_id text,action text,label text,actor_id text,actor_name text,occurred_at timestamptz
  ) loop
    select snapshot into v_snapshot from jsonb_to_recordset(p_placements) p(placement_id text,snapshot jsonb)
      where p.placement_id=v_offer_event.placement_id;
    if v_snapshot is null or not exists(
      select 1 from jsonb_array_elements(coalesce(v_snapshot->'offerChecklistHistory','[]'::jsonb)) item(value)
      where item.value->>'id'=v_offer_event.event_id::text
        and item.value->>'documentId'=v_offer_event.document_id
        and item.value->>'action'=v_offer_event.action
        and item.value->>'actorId'=v_offer_event.actor_id
        and item.value->>'actorName'=v_offer_event.actor_name
        and item.value->>'label'=v_offer_event.label
        and item.value->>'at'=to_char(v_offer_event.occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    ) then raise exception 'Offer document event does not match workspace history' using errcode='22023'; end if;
    select * into v_existing_offer_event from public.placement_offer_document_events
      where tenant_id=p_tenant_id and event_id=v_offer_event.event_id;
    if found and (v_existing_offer_event.placement_id is distinct from v_offer_event.placement_id
      or v_existing_offer_event.document_id is distinct from v_offer_event.document_id
      or v_existing_offer_event.action is distinct from v_offer_event.action
      or v_existing_offer_event.label is distinct from v_offer_event.label
      or v_existing_offer_event.actor_id is distinct from v_offer_event.actor_id
      or v_existing_offer_event.actor_name is distinct from v_offer_event.actor_name
      or v_existing_offer_event.occurred_at is distinct from v_offer_event.occurred_at) then
      raise exception 'Placement event ID was reused with different metadata' using errcode='23505';
    end if;
    insert into public.placement_offer_document_events(
      tenant_id,event_id,placement_id,document_id,action,label,actor_id,actor_name,occurred_at
    ) values (
      p_tenant_id,v_offer_event.event_id,v_offer_event.placement_id,v_offer_event.document_id,v_offer_event.action,
      v_offer_event.label,v_offer_event.actor_id,v_offer_event.actor_name,v_offer_event.occurred_at
    ) on conflict(tenant_id,event_id) do nothing;
  end loop;

  -- Joined placements get a durable guarantee terms snapshot even before a claim is opened.
  for v_guarantee in select * from jsonb_to_recordset(p_guarantees) as r(
    placement_id text,candidate_record_id text,client_record_id text,requirement_record_id text,
    guarantee_start_date date,guarantee_end_date date,guarantee_days integer,case_id text,case_status text,
    reported_at date,opened_at timestamptz,opened_by text,updated_at timestamptz,updated_by text,
    closed_at date,closed_by text,claim_reason text,requested_resolution text,resolution_notes text,
    replacement_notes text,terms_snapshot jsonb
  ) loop
    select snapshot into v_snapshot from jsonb_to_recordset(p_placements) p(placement_id text,snapshot jsonb)
      where p.placement_id=v_guarantee.placement_id;
    if v_snapshot is null or v_snapshot->>'joiningDate' is distinct from to_char(v_guarantee.guarantee_start_date,'YYYY-MM-DD')
      or coalesce(v_snapshot->>'candidateId','') is distinct from v_guarantee.candidate_record_id
      or coalesce(v_snapshot->>'clientId','') is distinct from v_guarantee.client_record_id
      or coalesce(v_snapshot->>'replacementCaseStatus','Not applicable') is distinct from v_guarantee.case_status
      or coalesce(v_snapshot->>'replacementCaseId','') is distinct from coalesce(v_guarantee.case_id,'')
      or coalesce(nullif(v_snapshot->>'guaranteeDays',''),'0')::integer is distinct from v_guarantee.guarantee_days
      or nullif(v_snapshot->>'guaranteeUntil','') is distinct from
        case when v_guarantee.guarantee_end_date is null then null else to_char(v_guarantee.guarantee_end_date,'YYYY-MM-DD') end
      or coalesce(v_snapshot->>'replacementReason','') is distinct from v_guarantee.claim_reason
      or coalesce(v_snapshot->>'requestedResolution','') is distinct from v_guarantee.requested_resolution
      or coalesce(v_snapshot->>'resolutionNotes','') is distinct from v_guarantee.resolution_notes
      or coalesce(v_snapshot->>'replacementNotes','') is distinct from v_guarantee.replacement_notes
      or coalesce(v_snapshot->>'replacementReportedAt','') is distinct from
        case when v_guarantee.reported_at is null then '' else to_char(v_guarantee.reported_at,'YYYY-MM-DD') end
      or coalesce(v_snapshot->>'replacementOpenedBy','') is distinct from coalesce(v_guarantee.opened_by,'')
      or coalesce(v_snapshot->>'replacementClosedBy','') is distinct from coalesce(v_guarantee.closed_by,'')
      or coalesce(v_snapshot->>'replacementClosedAt','') is distinct from
        case when v_guarantee.closed_at is null then '' else to_char(v_guarantee.closed_at,'YYYY-MM-DD') end
      or v_guarantee.terms_snapshot->>'candidateId' is distinct from v_guarantee.candidate_record_id
      or v_guarantee.terms_snapshot->>'clientId' is distinct from v_guarantee.client_record_id
      or coalesce(v_guarantee.terms_snapshot->>'requirementId','') is distinct from coalesce(v_guarantee.requirement_record_id,'')
      or coalesce(v_guarantee.terms_snapshot->>'role','') is distinct from coalesce(v_snapshot->>'role','')
      or v_guarantee.terms_snapshot->>'joiningDate' is distinct from to_char(v_guarantee.guarantee_start_date,'YYYY-MM-DD')
      or coalesce(v_guarantee.terms_snapshot->>'guaranteeDays','0')::integer is distinct from v_guarantee.guarantee_days
      or nullif(v_guarantee.terms_snapshot->>'guaranteeUntil','') is distinct from
        case when v_guarantee.guarantee_end_date is null then null else to_char(v_guarantee.guarantee_end_date,'YYYY-MM-DD') end
      or upper(coalesce(v_snapshot->>'currency',v_snapshot->>'currencyCode','INR')) is distinct from v_guarantee.terms_snapshot->>'currency'
      or v_guarantee.terms_snapshot->'fee' is distinct from coalesce(v_snapshot->'fee','null'::jsonb)
    then raise exception 'Replacement guarantee projection does not match workspace placement' using errcode='22023'; end if;
    insert into public.replacement_guarantees(
      tenant_id,placement_id,candidate_record_id,client_record_id,requirement_record_id,
      guarantee_start_date,guarantee_end_date,guarantee_days,case_id,case_status,reported_at,
      opened_at,opened_by,updated_at,updated_by,closed_at,closed_by,claim_reason,requested_resolution,
      resolution_notes,replacement_notes,terms_snapshot
    ) values (
      p_tenant_id,v_guarantee.placement_id,v_guarantee.candidate_record_id,v_guarantee.client_record_id,
      v_guarantee.requirement_record_id,v_guarantee.guarantee_start_date,v_guarantee.guarantee_end_date,
      v_guarantee.guarantee_days,v_guarantee.case_id,v_guarantee.case_status,v_guarantee.reported_at,
      v_guarantee.opened_at,v_guarantee.opened_by,v_guarantee.updated_at,v_guarantee.updated_by,
      v_guarantee.closed_at,v_guarantee.closed_by,v_guarantee.claim_reason,v_guarantee.requested_resolution,
      v_guarantee.resolution_notes,v_guarantee.replacement_notes,v_guarantee.terms_snapshot
    ) on conflict(tenant_id,placement_id) do update set
      case_id=excluded.case_id,case_status=excluded.case_status,reported_at=excluded.reported_at,
      opened_at=excluded.opened_at,opened_by=excluded.opened_by,updated_at=excluded.updated_at,updated_by=excluded.updated_by,
      closed_at=excluded.closed_at,closed_by=excluded.closed_by,claim_reason=excluded.claim_reason,
      requested_resolution=excluded.requested_resolution,resolution_notes=excluded.resolution_notes,
      replacement_notes=excluded.replacement_notes;
  end loop;

  for v_guarantee_event in select * from jsonb_to_recordset(p_guarantee_events) as r(
    event_id uuid,placement_id text,action text,from_status text,to_status text,reason text,
    requested_resolution text,note text,resolution_notes text,actor_id text,actor_name text,occurred_at timestamptz
  ) loop
    select snapshot into v_snapshot from jsonb_to_recordset(p_placements) p(placement_id text,snapshot jsonb)
      where p.placement_id=v_guarantee_event.placement_id;
    if v_snapshot is null or not exists(
      select 1 from jsonb_array_elements(coalesce(v_snapshot->'replacementCaseHistory','[]'::jsonb)) item(value)
      where item.value->>'id'=v_guarantee_event.event_id::text
        and item.value->>'action'=v_guarantee_event.action
        and item.value->>'fromStatus'=v_guarantee_event.from_status
        and item.value->>'toStatus'=v_guarantee_event.to_status
        and item.value->>'actorId'=v_guarantee_event.actor_id
        and item.value->>'actorName'=v_guarantee_event.actor_name
        and coalesce(item.value->>'reason','')=v_guarantee_event.reason
        and coalesce(item.value->>'requestedResolution','')=v_guarantee_event.requested_resolution
        and coalesce(item.value->>'note','')=v_guarantee_event.note
        and coalesce(item.value->>'resolutionNotes','')=v_guarantee_event.resolution_notes
        and item.value->>'at'=to_char(v_guarantee_event.occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    ) then raise exception 'Replacement guarantee event does not match workspace history' using errcode='22023'; end if;
    select * into v_existing_guarantee_event from public.replacement_guarantee_events
      where tenant_id=p_tenant_id and event_id=v_guarantee_event.event_id;
    if found and (v_existing_guarantee_event.placement_id is distinct from v_guarantee_event.placement_id
      or v_existing_guarantee_event.action is distinct from v_guarantee_event.action
      or v_existing_guarantee_event.from_status is distinct from v_guarantee_event.from_status
      or v_existing_guarantee_event.to_status is distinct from v_guarantee_event.to_status
      or v_existing_guarantee_event.reason is distinct from v_guarantee_event.reason
      or v_existing_guarantee_event.requested_resolution is distinct from v_guarantee_event.requested_resolution
      or v_existing_guarantee_event.note is distinct from v_guarantee_event.note
      or v_existing_guarantee_event.resolution_notes is distinct from v_guarantee_event.resolution_notes
      or v_existing_guarantee_event.actor_id is distinct from v_guarantee_event.actor_id
      or v_existing_guarantee_event.actor_name is distinct from v_guarantee_event.actor_name
      or v_existing_guarantee_event.occurred_at is distinct from v_guarantee_event.occurred_at) then
      raise exception 'Placement event ID was reused with different metadata' using errcode='23505';
    end if;
    insert into public.replacement_guarantee_events(
      tenant_id,event_id,placement_id,action,from_status,to_status,reason,requested_resolution,note,
      resolution_notes,actor_id,actor_name,occurred_at
    ) values (
      p_tenant_id,v_guarantee_event.event_id,v_guarantee_event.placement_id,v_guarantee_event.action,
      v_guarantee_event.from_status,v_guarantee_event.to_status,v_guarantee_event.reason,
      v_guarantee_event.requested_resolution,v_guarantee_event.note,v_guarantee_event.resolution_notes,
      v_guarantee_event.actor_id,v_guarantee_event.actor_name,v_guarantee_event.occurred_at
    ) on conflict(tenant_id,event_id) do nothing;
  end loop;

  -- Deletion is permitted only for pre-join placements without immutable child history.
  for v_deleted in select value from jsonb_array_elements_text(p_deleted_placement_ids) as x(value) loop
    if exists(select 1 from jsonb_array_elements(p_workspace->'workspaceData'->'Placements') p(value) where p.value->>'id'=v_deleted)
      or exists(select 1 from public.placement_offer_document_events e where e.tenant_id=p_tenant_id and e.placement_id=v_deleted)
      or exists(select 1 from public.replacement_guarantee_events e where e.tenant_id=p_tenant_id and e.placement_id=v_deleted)
      or exists(select 1 from public.replacement_guarantees g where g.tenant_id=p_tenant_id and g.placement_id=v_deleted and g.case_status<>'Not applicable') then
      raise exception 'Placement deletion conflicts with linked lifecycle history' using errcode='23503';
    end if;
    delete from public.placement_offer_documents where tenant_id=p_tenant_id and placement_id=v_deleted;
    delete from public.replacement_guarantees where tenant_id=p_tenant_id and placement_id=v_deleted;
    delete from public.placements where tenant_id=p_tenant_id and placement_id=v_deleted;
  end loop;

  if not v_nested and not v_duplicate then
    insert into public.workspace_stores(tenant_id,store_key,payload,updated_at)
      values(p_tenant_id,'workspace',p_workspace,now())
      on conflict(tenant_id,store_key) do update set payload=excluded.payload,updated_at=excluded.updated_at;
    insert into public.workspace_stores(tenant_id,store_key,payload,updated_at)
      values(p_tenant_id,'audit-events',coalesce(v_current_audit,'[]'::jsonb)||p_audit_events,now())
      on conflict(tenant_id,store_key) do update set payload=excluded.payload,updated_at=excluded.updated_at;
  end if;
  return jsonb_build_object('saved',true,'duplicate',v_duplicate);
exception
  when unique_violation then return jsonb_build_object('saved',false,'reason','placement_conflict');
  when foreign_key_violation then return jsonb_build_object('saved',false,'reason','placement_link_conflict');
end;$$;

revoke all on function public.recruitos_record_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.recruitos_record_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;

comment on table public.placements is 'Tenant-scoped offer/placement projection; workspace JSON remains the compatibility read model until candidate, client and requirement parents are normalized.';
comment on table public.placement_offer_documents is 'Tenant-scoped offer checklist projection with server-stamped completion metadata.';
comment on table public.placement_offer_document_events is 'Append-only offer-document completion history.';
comment on table public.replacement_guarantees is 'Tenant-scoped guarantee terms snapshot and current replacement claim state for joined placements.';
comment on table public.replacement_guarantee_events is 'Append-only replacement guarantee claim lifecycle history.';
