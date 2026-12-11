-- Relational recruiter incentive ledger. Recruiter profiles remain workspace references;
-- each incentive is tenant-bound to a joined placement and its immutable recruiter attribution.
create table if not exists public.recruiter_incentives (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  incentive_id text not null check (char_length(trim(incentive_id)) between 1 and 100),
  reference_number text not null check (char_length(trim(reference_number)) between 1 and 40),
  recruiter_record_id text not null check (char_length(trim(recruiter_record_id)) between 1 and 128),
  placement_id text not null,
  candidate_record_id text not null check (char_length(trim(candidate_record_id)) between 1 and 128),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  due_date date,
  note text not null default '' check (char_length(note) <= 500),
  status text not null check (status in ('Draft','Pending Approval','Approved','Paid')),
  created_at timestamptz not null,
  created_by text not null check (char_length(trim(created_by)) between 1 and 128),
  created_by_name text not null check (char_length(trim(created_by_name)) between 1 and 120),
  updated_at timestamptz not null,
  updated_by text not null check (char_length(trim(updated_by)) between 1 and 128),
  updated_by_name text not null check (char_length(trim(updated_by_name)) between 1 and 120),
  paid_at timestamptz,
  version integer not null default 1 check (version > 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  primary key (tenant_id, incentive_id),
  unique (tenant_id, reference_number),
  foreign key (tenant_id, placement_id)
    references public.placements(tenant_id, placement_id) on delete restrict,
  check ((status = 'Paid' and paid_at is not null) or (status <> 'Paid' and paid_at is null))
);
create index if not exists recruiter_incentives_tenant_recruiter_status_idx
  on public.recruiter_incentives(tenant_id, recruiter_record_id, status, due_date);
create index if not exists recruiter_incentives_tenant_placement_idx
  on public.recruiter_incentives(tenant_id, placement_id);

create table if not exists public.recruiter_incentive_events (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  event_id uuid not null,
  incentive_id text not null,
  recruiter_record_id text not null,
  action text not null check (action in ('created','status_changed')),
  from_status text check (from_status is null or from_status in ('Draft','Pending Approval','Approved','Paid')),
  to_status text not null check (to_status in ('Draft','Pending Approval','Approved','Paid')),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_name text not null check (char_length(trim(actor_name)) between 1 and 120),
  occurred_at timestamptz not null,
  note text not null default '' check (char_length(note) <= 500),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, incentive_id)
    references public.recruiter_incentives(tenant_id, incentive_id) on delete restrict,
  check ((action = 'created' and from_status is null and to_status = 'Draft')
    or (action = 'status_changed' and from_status is not null and from_status <> to_status))
);
create index if not exists recruiter_incentive_events_tenant_incentive_time_idx
  on public.recruiter_incentive_events(tenant_id, incentive_id, occurred_at desc);

alter table public.recruiter_incentives enable row level security;
alter table public.recruiter_incentive_events enable row level security;
revoke all on table public.recruiter_incentives, public.recruiter_incentive_events
  from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_recruiter_incentive_mutation()
returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Recruiter incentive records cannot be deleted' using errcode='55000';
  end if;
  if new.tenant_id is distinct from old.tenant_id
    or new.incentive_id is distinct from old.incentive_id
    or new.reference_number is distinct from old.reference_number
    or new.recruiter_record_id is distinct from old.recruiter_record_id
    or new.placement_id is distinct from old.placement_id
    or new.candidate_record_id is distinct from old.candidate_record_id
    or new.amount_minor is distinct from old.amount_minor
    or new.currency is distinct from old.currency
    or new.due_date is distinct from old.due_date
    or new.note is distinct from old.note
    or new.created_at is distinct from old.created_at
    or new.created_by is distinct from old.created_by
    or new.created_by_name is distinct from old.created_by_name then
    raise exception 'Recruiter incentive commercial terms and attribution are immutable' using errcode='55000';
  end if;
  if new.status is distinct from old.status then
    if not ((old.status='Draft' and new.status='Pending Approval')
      or (old.status='Pending Approval' and new.status='Approved')
      or (old.status='Approved' and new.status='Paid'))
      or new.version <> old.version + 1 then
      raise exception 'Recruiter incentive status transition is invalid' using errcode='55000';
    end if;
  elsif new.version <> old.version or new.snapshot is distinct from old.snapshot
    or new.updated_at is distinct from old.updated_at
    or new.updated_by is distinct from old.updated_by
    or new.updated_by_name is distinct from old.updated_by_name
    or new.paid_at is distinct from old.paid_at then
    raise exception 'Recruiter incentive metadata can change only during a status transition' using errcode='55000';
  end if;
  if (new.status='Paid' and new.paid_at is null) or (new.status<>'Paid' and new.paid_at is not null) then
    raise exception 'Recruiter incentive payment timestamp does not match its status' using errcode='23514';
  end if;
  return new;
end;
$$;
drop trigger if exists recruiter_incentives_guard_mutation on public.recruiter_incentives;
create trigger recruiter_incentives_guard_mutation before update or delete on public.recruiter_incentives
for each row execute function public.recruitos_guard_recruiter_incentive_mutation();

create or replace function public.recruitos_reject_recruiter_incentive_event_mutation()
returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  raise exception 'Recruiter incentive events are append-only' using errcode='55000';
end;
$$;
drop trigger if exists recruiter_incentive_events_append_only on public.recruiter_incentive_events;
create trigger recruiter_incentive_events_append_only before update or delete on public.recruiter_incentive_events
for each row execute function public.recruitos_reject_recruiter_incentive_event_mutation();

create or replace function public.recruitos_guard_placement_recruiter_incentive_link()
returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if exists (
    select 1 from public.recruiter_incentives i
    where i.tenant_id=old.tenant_id and i.placement_id=old.placement_id
  ) then
    if tg_op='DELETE' then
      raise exception 'A placement with recruiter incentives cannot be deleted' using errcode='55000';
    end if;
    if new.status is distinct from 'Joined'
      or new.candidate_record_id is distinct from old.candidate_record_id
      or new.client_record_id is distinct from old.client_record_id
      or new.requirement_record_id is distinct from old.requirement_record_id
      or new.recruiter_id is distinct from old.recruiter_id
      or new.recruiter_name is distinct from old.recruiter_name
      or new.currency is distinct from old.currency then
      raise exception 'A placement linked to recruiter incentives cannot be changed or reassigned' using errcode='55000';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
drop trigger if exists placements_guard_recruiter_incentive_link on public.placements;
create trigger placements_guard_recruiter_incentive_link before update or delete on public.placements
for each row execute function public.recruitos_guard_placement_recruiter_incentive_link();

revoke all on function public.recruitos_guard_recruiter_incentive_mutation() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_reject_recruiter_incentive_event_mutation() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_guard_placement_recruiter_incentive_link() from public, anon, authenticated, service_role;

-- This overload composes the existing placement/pipeline/interview transaction and the
-- incentive ledger in one PostgreSQL transaction. Any incentive failure rolls back the
-- workspace, placement, interview, pipeline and audit changes made by the inner RPC.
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
  p_deleted_placement_ids jsonb,
  p_recruiter_incentives jsonb,
  p_recruiter_incentive_events jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  v_result jsonb;
  v_row record;
  v_event record;
  v_existing public.recruiter_incentives%rowtype;
  v_existing_event public.recruiter_incentive_events%rowtype;
  v_recruiter jsonb;
  v_placement jsonb;
  v_snapshot_incentive jsonb;
  v_placement_row public.placements%rowtype;
  v_had_existing boolean;
  v_match_count integer;
  v_event_count integer;
  v_cap numeric;
  v_total numeric;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'RecruitOS recruiter incentive RPC is service-role only' using errcode='42501';
  end if;
  if jsonb_typeof(p_recruiter_incentives) is distinct from 'array'
    or jsonb_typeof(p_recruiter_incentive_events) is distinct from 'array'
    or jsonb_array_length(p_recruiter_incentives) <> jsonb_array_length(p_recruiter_incentive_events) then
    raise exception 'RecruitOS recruiter incentive transaction payload is invalid' using errcode='22023';
  end if;
  if jsonb_array_length(p_recruiter_incentives) > 0
    and jsonb_typeof(p_workspace->'workspaceData'->'Recruiters') is distinct from 'array' then
    raise exception 'RecruitOS recruiter incentive workspace projection is invalid' using errcode='22023';
  end if;

  v_result := public.recruitos_record_placement_workflow(
    p_tenant_id,p_expected_workspace,p_workspace,p_audit_events,p_submissions,p_pipeline_events,
    p_interviews,p_interview_events,p_placements,p_offer_documents,p_offer_document_events,
    p_guarantees,p_guarantee_events,p_deleted_placement_ids
  );
  if coalesce((v_result->>'saved')::boolean,false) is false then
    return v_result;
  end if;

  for v_row in
    select * from jsonb_to_recordset(p_recruiter_incentives) as r(
      incentive_id text,reference_number text,recruiter_record_id text,placement_id text,candidate_record_id text,
      amount_minor bigint,currency text,due_date date,note text,status text,created_at timestamptz,created_by text,
      created_by_name text,updated_at timestamptz,updated_by text,updated_by_name text,paid_at timestamptz,
      version integer,snapshot jsonb
    )
  loop
    if coalesce(trim(v_row.incentive_id),'')='' or coalesce(trim(v_row.reference_number),'')=''
      or coalesce(trim(v_row.recruiter_record_id),'')='' or coalesce(trim(v_row.placement_id),'')=''
      or coalesce(trim(v_row.candidate_record_id),'')='' or v_row.amount_minor is null or v_row.amount_minor<=0
      or v_row.currency !~ '^[A-Z]{3}$' or v_row.status not in ('Draft','Pending Approval','Approved','Paid')
      or v_row.created_at is null or coalesce(trim(v_row.created_by),'')='' or coalesce(trim(v_row.created_by_name),'')=''
      or v_row.updated_at is null or coalesce(trim(v_row.updated_by),'')='' or coalesce(trim(v_row.updated_by_name),'')=''
      or v_row.version is null or v_row.version<1 or jsonb_typeof(v_row.snapshot) is distinct from 'object' then
      raise exception 'RecruitOS recruiter incentive row is invalid' using errcode='22023';
    end if;
    if (v_row.status='Paid' and v_row.paid_at is null) or (v_row.status<>'Paid' and v_row.paid_at is not null) then
      raise exception 'RecruitOS recruiter incentive paid timestamp is invalid' using errcode='23514';
    end if;
    if v_row.snapshot->>'id' is distinct from v_row.incentive_id
      or v_row.snapshot->>'number' is distinct from v_row.reference_number
      or v_row.snapshot->>'placementId' is distinct from v_row.placement_id
      or v_row.snapshot->>'candidateId' is distinct from v_row.candidate_record_id
      or v_row.snapshot->>'status' is distinct from v_row.status
      or v_row.snapshot->>'currency' is distinct from v_row.currency
      or v_row.snapshot->>'note' is distinct from v_row.note
      or round((v_row.snapshot->>'amount')::numeric*100)::bigint is distinct from v_row.amount_minor
      or nullif(v_row.snapshot->>'dueDate','')::date is distinct from v_row.due_date
      or (v_row.snapshot->>'createdAt')::timestamptz is distinct from v_row.created_at
      or v_row.snapshot->>'createdBy' is distinct from v_row.created_by
      or v_row.snapshot->>'createdByName' is distinct from v_row.created_by_name
      or (v_row.snapshot->>'updatedAt')::timestamptz is distinct from v_row.updated_at
      or v_row.snapshot->>'updatedBy' is distinct from v_row.updated_by
      or v_row.snapshot->>'updatedByName' is distinct from v_row.updated_by_name
      or nullif(v_row.snapshot->>'paidAt','')::timestamptz is distinct from v_row.paid_at
      or coalesce((v_row.snapshot->>'version')::integer,0) is distinct from v_row.version then
      raise exception 'RecruitOS recruiter incentive projection does not match the workspace snapshot' using errcode='22023';
    end if;

    select count(*) into v_match_count
    from jsonb_array_elements(p_workspace->'workspaceData'->'Recruiters') r(value)
    where r.value->>'id'=v_row.recruiter_record_id;
    if v_match_count<>1 then raise exception 'Recruiter incentive owner must resolve uniquely in this tenant' using errcode='23503'; end if;
    select r.value into v_recruiter
    from jsonb_array_elements(p_workspace->'workspaceData'->'Recruiters') r(value)
    where r.value->>'id'=v_row.recruiter_record_id;
    select count(*) into v_match_count
    from jsonb_array_elements(coalesce(v_recruiter->'incentives','[]'::jsonb)) i(value)
    where i.value->>'id'=v_row.incentive_id;
    if v_match_count<>1 then raise exception 'Recruiter incentive must resolve exactly once in the workspace' using errcode='23503'; end if;
    select i.value into v_snapshot_incentive
    from jsonb_array_elements(coalesce(v_recruiter->'incentives','[]'::jsonb)) i(value)
    where i.value->>'id'=v_row.incentive_id;
    if v_snapshot_incentive is distinct from v_row.snapshot then
      raise exception 'Recruiter incentive snapshot does not match the workspace' using errcode='22023';
    end if;

    select count(*) into v_match_count
    from jsonb_array_elements(p_workspace->'workspaceData'->'Placements') p(value)
    where p.value->>'id'=v_row.placement_id;
    if v_match_count<>1 then raise exception 'Recruiter incentive placement must resolve uniquely in the workspace' using errcode='23503'; end if;
    select p.value into v_placement
    from jsonb_array_elements(p_workspace->'workspaceData'->'Placements') p(value)
    where p.value->>'id'=v_row.placement_id;
    if v_placement->>'status'<>'Joined' or upper(coalesce(v_placement->>'currency','INR')) is distinct from v_row.currency
      or v_placement->>'candidateId' is distinct from v_row.candidate_record_id
      or not (
        v_placement->>'recruiterId'=v_row.recruiter_record_id
        or (coalesce(v_placement->>'recruiterId','')='' and trim(coalesce(v_placement->>'recruiter',''))<>'' and lower(trim(v_placement->>'recruiter')) = lower(trim(coalesce(v_recruiter->>'name',''))))
      ) then
      raise exception 'Recruiter incentive must belong to the recruiter of a joined placement' using errcode='23503';
    end if;
    select * into v_placement_row from public.placements
      where tenant_id=p_tenant_id and placement_id=v_row.placement_id for update;
    if not found or v_placement_row.status<>'Joined' or v_placement_row.currency is distinct from v_row.currency
      or v_placement_row.candidate_record_id is distinct from v_row.candidate_record_id
      or (v_placement_row.recruiter_id is not null and v_placement_row.recruiter_id is distinct from v_row.recruiter_record_id)
      or (v_placement_row.recruiter_id is null and (coalesce(trim(v_placement_row.recruiter_name),'')='' or lower(trim(v_placement_row.recruiter_name)) <> lower(trim(coalesce(v_recruiter->>'name',''))))) then
      raise exception 'Recruiter incentive placement is not a joined placement owned by the selected recruiter' using errcode='23503';
    end if;

    v_cap := nullif(v_recruiter->>'incentivePerPlacement','')::numeric;
    if coalesce(v_cap,0)>0 then
      select coalesce(sum((i.value->>'amount')::numeric),0) into v_total
      from jsonb_array_elements(p_workspace->'workspaceData'->'Recruiters') r(value)
      cross join lateral jsonb_array_elements(coalesce(r.value->'incentives','[]'::jsonb)) i(value)
      where i.value->>'placementId'=v_row.placement_id
        and coalesce(i.value->>'amount','') ~ '^[0-9]+(\.[0-9]{1,2})?$';
      if v_total>v_cap+0.000001 then
        raise exception 'Recruiter incentives exceed the configured per-placement cap' using errcode='23514';
      end if;
    end if;

    select * into v_existing from public.recruiter_incentives
      where tenant_id=p_tenant_id and incentive_id=v_row.incentive_id for update;
    v_had_existing := found;
    if v_had_existing then
      if v_existing.reference_number is distinct from v_row.reference_number
        or v_existing.recruiter_record_id is distinct from v_row.recruiter_record_id
        or v_existing.placement_id is distinct from v_row.placement_id
        or v_existing.candidate_record_id is distinct from v_row.candidate_record_id
        or v_existing.amount_minor is distinct from v_row.amount_minor
        or v_existing.currency is distinct from v_row.currency
        or v_existing.due_date is distinct from v_row.due_date
        or v_existing.note is distinct from v_row.note
        or v_existing.created_at is distinct from v_row.created_at
        or v_existing.created_by is distinct from v_row.created_by
        or v_existing.created_by_name is distinct from v_row.created_by_name then
        raise exception 'Recruiter incentive commercial terms or attribution changed' using errcode='23505';
      end if;
      if v_existing.status=v_row.status then
        if v_existing.version is distinct from v_row.version or v_existing.snapshot is distinct from v_row.snapshot
          or v_existing.updated_at is distinct from v_row.updated_at or v_existing.updated_by is distinct from v_row.updated_by
          or v_existing.updated_by_name is distinct from v_row.updated_by_name or v_existing.paid_at is distinct from v_row.paid_at then
          raise exception 'Recruiter incentive replay differs from the persisted record' using errcode='23505';
        end if;
      elsif not ((v_existing.status='Draft' and v_row.status='Pending Approval')
        or (v_existing.status='Pending Approval' and v_row.status='Approved')
        or (v_existing.status='Approved' and v_row.status='Paid'))
        or v_row.version<>v_existing.version+1 then
        raise exception 'Recruiter incentive status transition is invalid' using errcode='23514';
      end if;
    elsif v_row.status<>'Draft' or v_row.version<>1 or v_row.paid_at is not null then
      raise exception 'New recruiter incentives must start as Draft' using errcode='23514';
    end if;

    select count(*) into v_event_count
    from jsonb_to_recordset(p_recruiter_incentive_events) as e(
      event_id uuid,incentive_id text,recruiter_record_id text,action text,from_status text,to_status text,
      actor_id text,actor_name text,occurred_at timestamptz,note text
    ) where e.incentive_id=v_row.incentive_id;
    if v_event_count<>1 then raise exception 'Each changed recruiter incentive requires exactly one event' using errcode='23514'; end if;
    select * into v_event
    from jsonb_to_recordset(p_recruiter_incentive_events) as e(
      event_id uuid,incentive_id text,recruiter_record_id text,action text,from_status text,to_status text,
      actor_id text,actor_name text,occurred_at timestamptz,note text
    ) where e.incentive_id=v_row.incentive_id;
    if v_event.event_id is null or v_event.recruiter_record_id is distinct from v_row.recruiter_record_id
      or v_event.to_status is distinct from v_row.status or coalesce(trim(v_event.actor_id),'')=''
      or coalesce(trim(v_event.actor_name),'')='' or v_event.occurred_at is null
      or v_event.note is null or char_length(v_event.note)>500
      or not exists(
        select 1 from jsonb_array_elements(coalesce(v_row.snapshot->'history','[]'::jsonb)) h(value)
        where h.value->>'eventId'=v_event.event_id::text and h.value->>'status'=v_event.to_status
          and h.value->>'actorId'=v_event.actor_id and h.value->>'by'=v_event.actor_name
          and (h.value->>'at')::timestamptz=v_event.occurred_at
      ) then
      raise exception 'Recruiter incentive event does not match its server-stamped history' using errcode='22023';
    end if;
    if v_had_existing then
      if v_row.status=v_existing.status then
        select * into v_existing_event from public.recruiter_incentive_events
          where tenant_id=p_tenant_id and event_id=v_event.event_id;
        if not found then raise exception 'Recruiter incentive replay is missing its persisted event' using errcode='23505'; end if;
      elsif v_event.action<>'status_changed' or v_event.from_status is distinct from v_existing.status
        or v_event.actor_id is distinct from v_row.updated_by
        or v_event.actor_name is distinct from v_row.updated_by_name
        or v_event.occurred_at is distinct from v_row.updated_at then
        raise exception 'Recruiter incentive transition event is invalid' using errcode='23514';
      end if;
    elsif v_event.action<>'created' or v_event.from_status is not null or v_event.to_status<>'Draft'
      or v_event.actor_id is distinct from v_row.created_by
      or v_event.actor_name is distinct from v_row.created_by_name
      or v_event.occurred_at is distinct from v_row.created_at then
      raise exception 'Recruiter incentive creation event is invalid' using errcode='23514';
    end if;

    insert into public.recruiter_incentives(
      tenant_id,incentive_id,reference_number,recruiter_record_id,placement_id,candidate_record_id,
      amount_minor,currency,due_date,note,status,created_at,created_by,created_by_name,updated_at,
      updated_by,updated_by_name,paid_at,version,snapshot
    ) values (
      p_tenant_id,v_row.incentive_id,v_row.reference_number,v_row.recruiter_record_id,v_row.placement_id,
      v_row.candidate_record_id,v_row.amount_minor,v_row.currency,v_row.due_date,v_row.note,v_row.status,
      v_row.created_at,v_row.created_by,v_row.created_by_name,v_row.updated_at,v_row.updated_by,
      v_row.updated_by_name,v_row.paid_at,v_row.version,v_row.snapshot
    ) on conflict(tenant_id,incentive_id) do update set
      status=excluded.status,updated_at=excluded.updated_at,updated_by=excluded.updated_by,
      updated_by_name=excluded.updated_by_name,paid_at=excluded.paid_at,version=excluded.version,snapshot=excluded.snapshot;
  end loop;

  for v_event in
    select * from jsonb_to_recordset(p_recruiter_incentive_events) as e(
      event_id uuid,incentive_id text,recruiter_record_id text,action text,from_status text,to_status text,
      actor_id text,actor_name text,occurred_at timestamptz,note text
    )
  loop
    if not exists (
      select 1 from jsonb_to_recordset(p_recruiter_incentives) as r(
        incentive_id text,snapshot jsonb
      ) where r.incentive_id=v_event.incentive_id
    ) then raise exception 'Recruiter incentive event has no changed incentive row' using errcode='23514'; end if;
    select * into v_existing_event from public.recruiter_incentive_events
      where tenant_id=p_tenant_id and event_id=v_event.event_id;
    if found and (
      v_existing_event.incentive_id is distinct from v_event.incentive_id
      or v_existing_event.recruiter_record_id is distinct from v_event.recruiter_record_id
      or v_existing_event.action is distinct from v_event.action
      or v_existing_event.from_status is distinct from v_event.from_status
      or v_existing_event.to_status is distinct from v_event.to_status
      or v_existing_event.actor_id is distinct from v_event.actor_id
      or v_existing_event.actor_name is distinct from v_event.actor_name
      or v_existing_event.occurred_at is distinct from v_event.occurred_at
      or v_existing_event.note is distinct from v_event.note
    ) then raise exception 'Recruiter incentive event ID was reused with different metadata' using errcode='23505'; end if;
    insert into public.recruiter_incentive_events(
      tenant_id,event_id,incentive_id,recruiter_record_id,action,from_status,to_status,
      actor_id,actor_name,occurred_at,note
    ) values (
      p_tenant_id,v_event.event_id,v_event.incentive_id,v_event.recruiter_record_id,v_event.action,
      v_event.from_status,v_event.to_status,v_event.actor_id,v_event.actor_name,v_event.occurred_at,v_event.note
    ) on conflict(tenant_id,event_id) do nothing;
  end loop;

  return v_result;
exception
  when unique_violation then return jsonb_build_object('saved',false,'reason','incentive_conflict');
  when foreign_key_violation then return jsonb_build_object('saved',false,'reason','incentive_link_conflict');
  when check_violation or invalid_text_representation then return jsonb_build_object('saved',false,'reason','incentive_invalid');
end;
$$;

revoke all on function public.recruitos_record_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)
  from public,anon,authenticated;
grant execute on function public.recruitos_record_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)
  to service_role;

comment on table public.recruiter_incentives is
  'Tenant-scoped recruiter incentive ledger linked to a joined placement; recruiter profile remains a workspace reference until normalized.';
comment on table public.recruiter_incentive_events is
  'Append-only recruiter incentive creation, approval and payment status history.';
