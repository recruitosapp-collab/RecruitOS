-- Relational interview projection and append-only history; candidate/requirement/client parents remain workspace references.
create extension if not exists btree_gist with schema public;

create table if not exists public.interviews(
 tenant_id uuid not null references public.agencies(id) on delete restrict,
 interview_id text not null check(char_length(trim(interview_id)) between 1 and 100),
 record_code text not null check(char_length(trim(record_code)) between 1 and 40),
 candidate_record_id text not null check(char_length(trim(candidate_record_id)) between 1 and 128),
 candidate_name text not null check(char_length(trim(candidate_name)) between 1 and 200),
 candidate_code text not null default '' check(char_length(candidate_code)<=40),
 requirement_record_id text,client_record_id text,client_name text not null default '' check(char_length(client_name)<=200),
 role text not null check(char_length(trim(role)) between 1 and 200),round text not null check(char_length(trim(round)) between 1 and 80),
 local_date date not null,local_time time not null,time_zone text not null check(char_length(trim(time_zone)) between 1 and 80),
 duration_minutes integer not null check(duration_minutes between 15 and 480 and duration_minutes%5=0),
 start_at_utc timestamptz,end_at_utc timestamptz,
 interview_type text not null check(interview_type in('Video','Phone','In-person')),
 interviewer text not null default '' check(char_length(interviewer)<=200),
 interviewer_key text generated always as(nullif(lower(btrim(interviewer)),'')) stored,
 meeting_link text not null default '' check(char_length(meeting_link)<=2048 and(meeting_link='' or meeting_link~* '^https?://[^[:space:]]+$')),
 status text not null check(status in('Scheduled','Awaiting Feedback','Completed','Cancelled')),
 outcome text not null default '' check(outcome in('','Positive','Hold','Negative','Reschedule')),
 feedback text not null default '' check(char_length(feedback)<=5000),follow_up_date date,
 cancel_reason text not null default '' check(char_length(cancel_reason)<=500),
 created_at timestamptz not null,created_by text not null check(char_length(trim(created_by)) between 1 and 128),
 updated_at timestamptz not null,updated_by text not null check(char_length(trim(updated_by)) between 1 and 128),
 primary key(tenant_id,interview_id),unique(tenant_id,record_code),
 check(status<>'Scheduled' or(start_at_utc is not null and end_at_utc is not null and end_at_utc>start_at_utc)),
 check(end_at_utc is null or(start_at_utc is not null and end_at_utc=start_at_utc+make_interval(mins=>duration_minutes))),
 check(status<>'Awaiting Feedback' or follow_up_date is not null),
 check(status<>'Completed' or outcome in('Positive','Hold','Negative')),
 check(status<>'Cancelled' or outcome=''),check(status<>'Awaiting Feedback' or outcome=''),
 check(status<>'Scheduled' or outcome in('','Reschedule'))
);
create index if not exists interviews_tenant_status_start_idx on public.interviews(tenant_id,status,start_at_utc);
create index if not exists interviews_tenant_candidate_idx on public.interviews(tenant_id,candidate_record_id,start_at_utc);
create index if not exists interviews_tenant_interviewer_idx on public.interviews(tenant_id,interviewer_key,start_at_utc) where interviewer_key is not null;
alter table public.interviews add constraint interviews_candidate_schedule_no_overlap
 exclude using gist(tenant_id with =,candidate_record_id with =,tstzrange(start_at_utc,end_at_utc,'[)') with &&) where(status='Scheduled');
alter table public.interviews add constraint interviews_interviewer_schedule_no_overlap
 exclude using gist(tenant_id with =,interviewer_key with =,tstzrange(start_at_utc,end_at_utc,'[)') with &&) where(status='Scheduled' and interviewer_key is not null);

create table if not exists public.interview_events(
 tenant_id uuid not null references public.agencies(id) on delete restrict,event_id uuid not null,interview_id text not null,
 record_code text not null,candidate_record_id text not null,requirement_record_id text,client_record_id text,
 action text not null check(action in('scheduled','rescheduled','feedback_recorded','status_changed','feedback_updated','updated','cancelled_consent')),
 changed_fields jsonb not null check(jsonb_typeof(changed_fields)='array'),
 from_snapshot jsonb not null check(jsonb_typeof(from_snapshot)='object'),to_snapshot jsonb not null check(jsonb_typeof(to_snapshot)='object'),
 actor_id text not null check(char_length(trim(actor_id)) between 1 and 128),actor_name text not null check(char_length(trim(actor_name)) between 1 and 120),
 occurred_at timestamptz not null,reason text not null default '' check(char_length(reason)<=500),
 primary key(tenant_id,event_id),foreign key(tenant_id,interview_id) references public.interviews(tenant_id,interview_id) on delete restrict
);
create index if not exists interview_events_interview_time_idx on public.interview_events(tenant_id,interview_id,occurred_at desc);
alter table public.interviews enable row level security;alter table public.interview_events enable row level security;
revoke all on table public.interviews from public,anon,authenticated,service_role;
revoke all on table public.interview_events from public,anon,authenticated,service_role;

create or replace function public.recruitos_guard_interview_mutation() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if tg_op='DELETE' then raise exception 'RecruitOS interviews cannot be deleted; cancel to preserve history' using errcode='55000'; end if;
 if new.tenant_id is distinct from old.tenant_id or new.interview_id is distinct from old.interview_id or new.record_code is distinct from old.record_code
  or new.created_at is distinct from old.created_at or new.created_by is distinct from old.created_by then raise exception 'Interview identity is immutable' using errcode='55000'; end if;
 if old.status in('Completed','Cancelled') and to_jsonb(new) is distinct from to_jsonb(old) then raise exception 'Terminal interviews are immutable' using errcode='55000'; end if;
 if old.status<>'Scheduled' and (new.candidate_record_id is distinct from old.candidate_record_id or new.requirement_record_id is distinct from old.requirement_record_id
  or new.client_record_id is distinct from old.client_record_id) then raise exception 'Interview links are immutable after scheduling begins' using errcode='55000'; end if;
 return new;
end;$$;
drop trigger if exists interviews_guard_mutation on public.interviews;
create trigger interviews_guard_mutation before update or delete on public.interviews for each row execute function public.recruitos_guard_interview_mutation();
create or replace function public.recruitos_reject_interview_event_mutation() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin raise exception 'Interview events are append-only' using errcode='55000'; end;$$;
drop trigger if exists interview_events_append_only on public.interview_events;
create trigger interview_events_append_only before update or delete on public.interview_events for each row execute function public.recruitos_reject_interview_event_mutation();

create or replace function public.recruitos_record_recruitment_workflow(
 p_tenant_id uuid,p_expected_workspace jsonb,p_workspace jsonb,p_audit_events jsonb,p_submissions jsonb,p_pipeline_events jsonb,p_interviews jsonb,p_interview_events jsonb
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_current_workspace jsonb;v_current_audit jsonb;v_pipeline_result jsonb;v_event jsonb;v_existing public.interview_events%rowtype;
 v_event_id uuid;v_interview record;v_duplicate boolean:=false;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'RecruitOS workflow RPC is service-role only' using errcode='42501'; end if;
 if p_tenant_id is null or jsonb_typeof(p_workspace) is distinct from 'object' or jsonb_typeof(p_workspace->'interviews') is distinct from 'array'
  or jsonb_typeof(p_audit_events) is distinct from 'array' or jsonb_typeof(p_submissions) is distinct from 'array'
  or jsonb_typeof(p_pipeline_events) is distinct from 'array' or jsonb_typeof(p_interviews) is distinct from 'array'
  or jsonb_typeof(p_interview_events) is distinct from 'array' or jsonb_array_length(p_interviews)=0 or jsonb_array_length(p_interview_events)=0
  or(jsonb_array_length(p_pipeline_events)=0 and jsonb_array_length(p_submissions)>0) then raise exception 'Invalid recruitment payload' using errcode='22023'; end if;
 if jsonb_array_length(p_pipeline_events)>0 then
  v_pipeline_result:=public.recruitos_record_candidate_pipeline(p_tenant_id,p_expected_workspace,p_workspace,p_audit_events,p_submissions,p_pipeline_events);
  if not coalesce((v_pipeline_result->>'saved')::boolean,false) then return v_pipeline_result; end if;
  v_duplicate:=coalesce((v_pipeline_result->>'duplicate')::boolean,false);
 else
  perform 1 from public.agencies where id=p_tenant_id for update;
  if not found then raise exception 'Workspace not found' using errcode='P0002'; end if;
  select payload into v_current_workspace from public.workspace_stores where tenant_id=p_tenant_id and store_key='workspace' for update;
  if v_current_workspace is distinct from p_expected_workspace then
   if v_current_workspace is distinct from p_workspace then return jsonb_build_object('saved',false,'reason','conflict'); end if;
   for v_event in select value from jsonb_array_elements(p_interview_events) as e(value) loop
    v_event_id:=(v_event->>'event_id')::uuid;select * into v_existing from public.interview_events where tenant_id=p_tenant_id and event_id=v_event_id;
    if not found or v_existing.interview_id is distinct from v_event->>'interview_id' or v_existing.action is distinct from v_event->>'action'
     or v_existing.actor_id is distinct from v_event->>'actor_id' or v_existing.to_snapshot is distinct from v_event->'to_snapshot' then return jsonb_build_object('saved',false,'reason','conflict'); end if;
   end loop;return jsonb_build_object('saved',true,'duplicate',true);
  end if;
  select payload into v_current_audit from public.workspace_stores where tenant_id=p_tenant_id and store_key='audit-events' for update;
  if v_current_audit is not null and jsonb_typeof(v_current_audit)<>'array' then raise exception 'Invalid audit store' using errcode='22023'; end if;
 end if;
 if v_duplicate then
  for v_event in select value from jsonb_array_elements(p_interview_events) as e(value) loop
   v_event_id:=(v_event->>'event_id')::uuid;select * into v_existing from public.interview_events where tenant_id=p_tenant_id and event_id=v_event_id;
   if not found or v_existing.interview_id is distinct from v_event->>'interview_id' or v_existing.action is distinct from v_event->>'action'
    or v_existing.actor_id is distinct from v_event->>'actor_id' or v_existing.to_snapshot is distinct from v_event->'to_snapshot' then return jsonb_build_object('saved',false,'reason','conflict'); end if;
  end loop;return jsonb_build_object('saved',true,'duplicate',true);
 end if;
 for v_interview in select * from jsonb_to_recordset(p_interviews) as r(
  interview_id text,record_code text,candidate_record_id text,candidate_name text,candidate_code text,requirement_record_id text,client_record_id text,
  client_name text,role text,round text,local_date date,local_time time,time_zone text,duration_minutes integer,start_at_utc timestamptz,end_at_utc timestamptz,
  interview_type text,interviewer text,meeting_link text,status text,outcome text,feedback text,follow_up_date date,cancel_reason text,
  created_at timestamptz,created_by text,updated_at timestamptz,updated_by text
 ) loop
  if coalesce(v_interview.interview_id,'')='' or coalesce(v_interview.record_code,'')='' or coalesce(v_interview.candidate_record_id,'')=''
   or coalesce(v_interview.time_zone,'')='' or not exists(select 1 from pg_timezone_names where name=v_interview.time_zone)
   or(v_interview.status='Scheduled' and(v_interview.start_at_utc is null or v_interview.end_at_utc is null))
   or(v_interview.start_at_utc is not null and(v_interview.start_at_utc at time zone v_interview.time_zone) is distinct from(v_interview.local_date+v_interview.local_time))
   or(v_interview.end_at_utc is not null and(v_interview.start_at_utc is null or v_interview.end_at_utc<>v_interview.start_at_utc+make_interval(mins=>v_interview.duration_minutes))) then
   raise exception 'Invalid interview schedule projection' using errcode='22023'; end if;
  if not exists(select 1 from jsonb_array_elements(p_workspace->'interviews') as i(value) where i.value->>'id'=v_interview.interview_id
   and i.value->>'recordCode'=v_interview.record_code and i.value->>'candidateId'=v_interview.candidate_record_id
   and coalesce(i.value->>'requirementId','')=coalesce(v_interview.requirement_record_id,'')
   and coalesce(i.value->>'clientId','')=coalesce(v_interview.client_record_id,'')
   and i.value->>'date'=to_char(v_interview.local_date,'YYYY-MM-DD') and i.value->>'time'=to_char(v_interview.local_time,'HH24:MI')
   and i.value->>'timeZone'=v_interview.time_zone and i.value->>'status'=v_interview.status and i.value->>'updatedBy'=v_interview.updated_by) then
   raise exception 'Interview projection does not match workspace' using errcode='22023'; end if;
  insert into public.interviews(tenant_id,interview_id,record_code,candidate_record_id,candidate_name,candidate_code,requirement_record_id,client_record_id,
   client_name,role,round,local_date,local_time,time_zone,duration_minutes,start_at_utc,end_at_utc,interview_type,interviewer,meeting_link,status,outcome,
   feedback,follow_up_date,cancel_reason,created_at,created_by,updated_at,updated_by)
  values(p_tenant_id,v_interview.interview_id,v_interview.record_code,v_interview.candidate_record_id,v_interview.candidate_name,coalesce(v_interview.candidate_code,''),
   v_interview.requirement_record_id,v_interview.client_record_id,coalesce(v_interview.client_name,''),v_interview.role,v_interview.round,v_interview.local_date,
   v_interview.local_time,v_interview.time_zone,v_interview.duration_minutes,v_interview.start_at_utc,v_interview.end_at_utc,v_interview.interview_type,
   coalesce(v_interview.interviewer,''),coalesce(v_interview.meeting_link,''),v_interview.status,coalesce(v_interview.outcome,''),coalesce(v_interview.feedback,''),
   v_interview.follow_up_date,coalesce(v_interview.cancel_reason,''),v_interview.created_at,v_interview.created_by,v_interview.updated_at,v_interview.updated_by)
  on conflict(tenant_id,interview_id) do update set candidate_record_id=excluded.candidate_record_id,candidate_name=excluded.candidate_name,
   candidate_code=excluded.candidate_code,requirement_record_id=excluded.requirement_record_id,client_record_id=excluded.client_record_id,client_name=excluded.client_name,
   role=excluded.role,round=excluded.round,local_date=excluded.local_date,local_time=excluded.local_time,time_zone=excluded.time_zone,
   duration_minutes=excluded.duration_minutes,start_at_utc=excluded.start_at_utc,end_at_utc=excluded.end_at_utc,interview_type=excluded.interview_type,
   interviewer=excluded.interviewer,meeting_link=excluded.meeting_link,status=excluded.status,outcome=excluded.outcome,feedback=excluded.feedback,
   follow_up_date=excluded.follow_up_date,cancel_reason=excluded.cancel_reason,updated_at=excluded.updated_at,updated_by=excluded.updated_by;
 end loop;
 for v_event in select value from jsonb_array_elements(p_interview_events) as e(value) loop
  if coalesce(v_event->>'event_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
   or coalesce(v_event->>'action','') not in('scheduled','rescheduled','feedback_recorded','status_changed','feedback_updated','updated','cancelled_consent')
   or jsonb_typeof(v_event->'changed_fields') is distinct from 'array' or jsonb_typeof(v_event->'from_snapshot') is distinct from 'object'
   or jsonb_typeof(v_event->'to_snapshot') is distinct from 'object' then raise exception 'Invalid interview event' using errcode='22023'; end if;
  if not exists(select 1 from jsonb_array_elements(p_workspace->'interviews') as i(value)
   cross join lateral jsonb_array_elements(coalesce(i.value->'history','[]'::jsonb)) as h(value)
   where i.value->>'id'=v_event->>'interview_id' and h.value->>'id'=v_event->>'event_id'
   and h.value->>'action'=v_event->>'action' and h.value->>'actorId'=v_event->>'actor_id'
   and h.value->>'actorName'=v_event->>'actor_name' and h.value->>'at'=v_event->>'occurred_at'
   and h.value->'changes' is not distinct from v_event->'changed_fields' and h.value->'from' is not distinct from v_event->'from_snapshot'
   and h.value->'to' is not distinct from v_event->'to_snapshot') then raise exception 'Interview event does not match workspace history' using errcode='22023'; end if;
  insert into public.interview_events(tenant_id,event_id,interview_id,record_code,candidate_record_id,requirement_record_id,client_record_id,action,
   changed_fields,from_snapshot,to_snapshot,actor_id,actor_name,occurred_at,reason)
  values(p_tenant_id,(v_event->>'event_id')::uuid,v_event->>'interview_id',v_event->>'record_code',v_event->>'candidate_record_id',
   nullif(v_event->>'requirement_record_id',''),nullif(v_event->>'client_record_id',''),v_event->>'action',v_event->'changed_fields',
   v_event->'from_snapshot',v_event->'to_snapshot',v_event->>'actor_id',v_event->>'actor_name',(v_event->>'occurred_at')::timestamptz,coalesce(v_event->>'reason',''))
  on conflict(tenant_id,event_id) do nothing;
 end loop;
 if jsonb_array_length(p_pipeline_events)=0 then
  insert into public.workspace_stores(tenant_id,store_key,payload,updated_at) values(p_tenant_id,'workspace',p_workspace,now())
   on conflict(tenant_id,store_key) do update set payload=excluded.payload,updated_at=excluded.updated_at;
  insert into public.workspace_stores(tenant_id,store_key,payload,updated_at) values(p_tenant_id,'audit-events',coalesce(v_current_audit,'[]'::jsonb)||p_audit_events,now())
   on conflict(tenant_id,store_key) do update set payload=excluded.payload,updated_at=excluded.updated_at;
 end if;
 return jsonb_build_object('saved',true,'duplicate',false);
exception when exclusion_violation then return jsonb_build_object('saved',false,'reason','schedule_conflict');
 when unique_violation then return jsonb_build_object('saved',false,'reason','interview_conflict');
end;$$;
revoke all on function public.recruitos_record_recruitment_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.recruitos_record_recruitment_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;
comment on table public.interviews is 'Tenant-scoped interview projection; workspace JSON remains compatibility read model until parent tables are normalized.';
comment on table public.interview_events is 'Append-only tenant-scoped interview history with immutable snapshots.';
