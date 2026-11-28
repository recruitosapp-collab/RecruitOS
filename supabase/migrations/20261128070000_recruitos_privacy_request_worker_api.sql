create table if not exists public.privacy_requests (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  request_id uuid not null,
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 128 and idempotency_key ~ '^[A-Za-z0-9._:-]+ check (request_type in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')),
  requester_type text not null check (requester_type in ('data_subject', 'authorised_representative', 'agency_initiated')),
  subject_ref text not null check (char_length(trim(subject_ref)) between 1 and 160),
  requester_ref text not null check (char_length(trim(requester_ref)) between 1 and 160),
  status text not null check (status in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled')),
  verification_status text not null check (verification_status in ('pending', 'verified', 'failed')),
  received_at timestamptz not null,
  due_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  primary key (tenant_id, request_id),
  unique (tenant_id, idempotency_key),
  check (updated_at >= created_at),
  check (due_at is null or due_at >= received_at),
  check (subject_ref ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$' and subject_ref !~ '^[0-9]{10,}$'),
  check (requester_ref ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$' and requester_ref !~ '^[0-9]{10,}$')
);

create index if not exists privacy_requests_status_updated_idx
  on public.privacy_requests (tenant_id, status, updated_at desc, request_id);
create index if not exists privacy_requests_type_status_due_idx
  on public.privacy_requests (tenant_id, request_type, status, due_at)
  where due_at is not null;

create table if not exists public.privacy_request_events (
  tenant_id uuid not null,
  request_id uuid not null,
  event_id uuid not null,
  event_type text not null check (char_length(trim(event_type)) between 1 and 80),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_role text,
  changed_fields text[] not null default '{}',
  reason_code text,
  evidence_ref text,
  completion_ref text,
  occurred_at timestamptz not null,
  event_payload jsonb not null check (jsonb_typeof(event_payload) = 'object'),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, request_id)
    references public.privacy_requests (tenant_id, request_id) on delete restrict
);

create index if not exists privacy_request_events_request_time_idx
  on public.privacy_request_events (tenant_id, request_id, occurred_at, event_id);

alter table public.privacy_requests enable row level security;
alter table public.privacy_request_events enable row level security;
revoke all on table public.privacy_requests from public, anon, authenticated, service_role;
revoke all on table public.privacy_request_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_privacy_request()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'RecruitOS privacy requests cannot be deleted' using errcode = '55000';
  end if;
  if new.tenant_id is distinct from old.tenant_id
     or new.request_id is distinct from old.request_id
     or new.request_type is distinct from old.request_type
     or new.requester_type is distinct from old.requester_type
     or new.subject_ref is distinct from old.subject_ref
     or new.requester_ref is distinct from old.requester_ref
     or new.received_at is distinct from old.received_at
     or new.created_at is distinct from old.created_at
     or new.payload->>'policyVersion' is distinct from old.payload->>'policyVersion'
     or new.payload->>'privacyNoticeVersion' is distinct from old.payload->>'privacyNoticeVersion'
     or new.payload->>'channel' is distinct from old.payload->>'channel'
     or new.payload->'requestedCategories' is distinct from old.payload->'requestedCategories'
     or new.payload->>'authorityEvidenceRef' is distinct from old.payload->>'authorityEvidenceRef'
     or new.payload->>'sourceReference' is distinct from old.payload->>'sourceReference'
     or new.payload->>'reasonCode' is distinct from old.payload->>'reasonCode'
     or new.payload->>'createdBy' is distinct from old.payload->>'createdBy'
     or new.payload->>'dueAt' is distinct from old.payload->>'dueAt' then
    raise exception 'RecruitOS privacy request identity and intake evidence are immutable' using errcode = '55000';
  end if;
  if new.updated_at < old.updated_at then
    raise exception 'RecruitOS privacy request events must be chronological' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists privacy_requests_identity_guard on public.privacy_requests;
create trigger privacy_requests_identity_guard
before update or delete on public.privacy_requests
for each row execute function public.recruitos_guard_privacy_request();

create or replace function public.recruitos_reject_privacy_event_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  raise exception 'RecruitOS privacy request events are append-only' using errcode = '55000';
end;
$$;

drop trigger if exists privacy_request_events_append_only on public.privacy_request_events;
create trigger privacy_request_events_append_only
before update or delete on public.privacy_request_events
for each row execute function public.recruitos_reject_privacy_event_mutation();

create or replace function public.recruitos_privacy_create_request(
  p_tenant_id uuid,
  p_idempotency_key text,
  p_request_hash text,
  p_request jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_request_id uuid;
  v_event jsonb;
  v_existing jsonb;
  v_existing_hash text;
  v_event_count integer;
  v_rows integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}
    raise exception 'RecruitOS privacy request payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_request->'events') <> 1 then
    raise exception 'RecruitOS privacy request must begin with exactly one received event' using errcode = '22023';
  end if;
  if (p_request->>'tenantId') is null or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or p_request->>'id' is null
     or p_request->>'status' is distinct from 'received'
     or p_request->>'verificationStatus' is distinct from 'pending'
     or p_request->>'requestType' is null
     or p_request->>'requestType' not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')
     or p_request->>'requesterType' is null
     or p_request->>'requesterType' not in ('data_subject', 'authorised_representative', 'agency_initiated') then
    raise exception 'RecruitOS privacy request scope or initial state is invalid' using errcode = '22023';
  end if;
  if coalesce(p_request->>'subjectRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or coalesce(p_request->>'requesterRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or p_request->>'subjectRef' ~ '^[0-9]{10,}$'
     or p_request->>'requesterRef' ~ '^[0-9]{10,}$' then
    raise exception 'RecruitOS privacy request references must be opaque identifiers' using errcode = '22023';
  end if;
  v_request_id := (p_request->>'id')::uuid;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;

  insert into public.privacy_requests (
    tenant_id, request_id, idempotency_key, request_hash, request_type, requester_type, subject_ref, requester_ref,
    status, verification_status, received_at, due_at, created_at, updated_at, payload
  ) values (
    p_tenant_id, v_request_id, p_idempotency_key, p_request_hash, p_request->>'requestType', p_request->>'requesterType',
    p_request->>'subjectRef', p_request->>'requesterRef', p_request->>'status',
    p_request->>'verificationStatus', (p_request->>'receivedAt')::timestamptz,
    nullif(p_request->>'dueAt', '')::timestamptz, (p_request->>'createdAt')::timestamptz,
    (p_request->>'updatedAt')::timestamptz, p_request
  ) on conflict (tenant_id, idempotency_key) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    select payload, request_hash into v_existing, v_existing_hash from public.privacy_requests
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    select count(*)::integer into v_event_count from public.privacy_request_events
    where tenant_id = p_tenant_id and request_id = (v_existing->>'id')::uuid;
    if v_existing_hash = p_request_hash and v_event_count = jsonb_array_length(v_existing->'events') then
      return jsonb_build_object('saved', true, 'duplicate', true, 'request', v_existing);
    end if;
    raise exception 'RecruitOS privacy idempotency key was reused with different request content' using errcode = '23505';
  end if;

  v_event := p_request->'events'->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'updatedAt')::timestamptz
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'createdAt')::timestamptz
     or p_request->>'createdBy' is distinct from v_event->>'actorId' then
    raise exception 'RecruitOS privacy request received event is invalid' using errcode = '22023';
  end if;
  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, v_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return jsonb_build_object('saved', true, 'duplicate', false, 'request', p_request);
end;
$;

create or replace function public.recruitos_privacy_get_request(
  p_tenant_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_payload jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null then
    raise exception 'RecruitOS privacy request lookup is invalid' using errcode = '22023';
  end if;
  select payload into v_payload
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id;
  return v_payload;
end;
$$;

create or replace function public.recruitos_privacy_list_requests(
  p_tenant_id uuid,
  p_status text,
  p_request_type text,
  p_limit integer,
  p_offset integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_total integer;
  v_items jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_limit not between 1 and 50 or p_offset not between 0 and 500000
     or (p_status is not null and p_status not in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled'))
     or (p_request_type is not null and p_request_type not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')) then
    raise exception 'RecruitOS privacy request list query is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.agencies where id = p_tenant_id) then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select count(*)::integer into v_total
  from public.privacy_requests
  where tenant_id = p_tenant_id
    and (p_status is null or status = p_status)
    and (p_request_type is null or request_type = p_request_type);
  select coalesce(jsonb_agg(item.payload order by item.updated_at desc, item.request_id), '[]'::jsonb)
  into v_items
  from (
    select payload, updated_at, request_id
    from public.privacy_requests
    where tenant_id = p_tenant_id
      and (p_status is null or status = p_status)
      and (p_request_type is null or request_type = p_request_type)
    order by updated_at desc, request_id
    limit p_limit offset p_offset
  ) item;
  return jsonb_build_object('items', v_items, 'total', v_total);
end;
$$;

create or replace function public.recruitos_privacy_transition_request(
  p_tenant_id uuid,
  p_request_id uuid,
  p_expected_updated_at timestamptz,
  p_expected_event_count integer,
  p_request jsonb,
  p_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_current_payload jsonb;
  v_current_updated_at timestamptz;
  v_current_event_count integer;
  v_stored_event_count integer;
  v_event jsonb;
  v_new_updated_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null or p_expected_updated_at is null
     or p_expected_event_count is null or p_expected_event_count < 1
     or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array'
     or jsonb_typeof(p_events) is distinct from 'array'
     or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or (p_request->>'id')::uuid is distinct from p_request_id then
    raise exception 'RecruitOS privacy transition payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) <> 1 then
    raise exception 'RecruitOS privacy transition must append exactly one event' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select payload, updated_at into v_current_payload, v_current_updated_at
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id
  for update;
  if not found then
    raise exception 'RecruitOS privacy request does not exist' using errcode = 'P0002';
  end if;

  select jsonb_array_length(v_current_payload->'events') into v_current_event_count;
  select count(*)::integer into v_stored_event_count
  from public.privacy_request_events
  where tenant_id = p_tenant_id and request_id = p_request_id;
  if v_current_event_count <> v_stored_event_count then
    raise exception 'RecruitOS privacy request event ledger is inconsistent' using errcode = '55000';
  end if;
  if v_current_payload = p_request then
    return jsonb_build_object('saved', true, 'duplicate', true, 'request', v_current_payload);
  end if;
  if v_current_event_count <> p_expected_event_count or v_stored_event_count <> p_expected_event_count
     or v_current_updated_at is distinct from p_expected_updated_at
     or jsonb_array_length(p_request->'events') <> p_expected_event_count + 1
     or p_request->'events'->p_expected_event_count is distinct from p_events->0 then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  v_event := p_events->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or p_request->>'updatedAt' is null then
    raise exception 'RecruitOS privacy transition event is invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.privacy_request_events
    where tenant_id = p_tenant_id and event_id = (v_event->>'id')::uuid
  ) then
    return jsonb_build_object('saved', false, 'reason', 'event_conflict');
  end if;
  v_new_updated_at := (p_request->>'updatedAt')::timestamptz;
  if v_new_updated_at < v_current_updated_at or (v_event->>'at')::timestamptz <> v_new_updated_at then
    raise exception 'RecruitOS privacy transition chronology is invalid' using errcode = '22023';
  end if;

  update public.privacy_requests
  set request_type = p_request->>'requestType',
      requester_type = p_request->>'requesterType',
      subject_ref = p_request->>'subjectRef',
      requester_ref = p_request->>'requesterRef',
      status = p_request->>'status',
      verification_status = p_request->>'verificationStatus',
      due_at = nullif(p_request->>'dueAt', '')::timestamptz,
      updated_at = v_new_updated_at,
      payload = p_request
  where tenant_id = p_tenant_id and request_id = p_request_id;

  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, p_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return jsonb_build_object('saved', true, 'duplicate', false, 'request', p_request);
end;
$$;

revoke all on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_get_request(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) to service_role;
grant execute on function public.recruitos_privacy_get_request(uuid, uuid) to service_role;
grant execute on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) to service_role;
grant execute on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) to service_role;
),
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64} check (request_type in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')),
  requester_type text not null check (requester_type in ('data_subject', 'authorised_representative', 'agency_initiated')),
  subject_ref text not null check (char_length(trim(subject_ref)) between 1 and 160),
  requester_ref text not null check (char_length(trim(requester_ref)) between 1 and 160),
  status text not null check (status in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled')),
  verification_status text not null check (verification_status in ('pending', 'verified', 'failed')),
  received_at timestamptz not null,
  due_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  primary key (tenant_id, request_id),
  check (updated_at >= created_at),
  check (due_at is null or due_at >= received_at),
  check (subject_ref ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$' and subject_ref !~ '^[0-9]{10,}$'),
  check (requester_ref ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$' and requester_ref !~ '^[0-9]{10,}$')
);

create index if not exists privacy_requests_status_updated_idx
  on public.privacy_requests (tenant_id, status, updated_at desc, request_id);
create index if not exists privacy_requests_type_status_due_idx
  on public.privacy_requests (tenant_id, request_type, status, due_at)
  where due_at is not null;

create table if not exists public.privacy_request_events (
  tenant_id uuid not null,
  request_id uuid not null,
  event_id uuid not null,
  event_type text not null check (char_length(trim(event_type)) between 1 and 80),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_role text,
  changed_fields text[] not null default '{}',
  reason_code text,
  evidence_ref text,
  completion_ref text,
  occurred_at timestamptz not null,
  event_payload jsonb not null check (jsonb_typeof(event_payload) = 'object'),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, request_id)
    references public.privacy_requests (tenant_id, request_id) on delete restrict
);

create index if not exists privacy_request_events_request_time_idx
  on public.privacy_request_events (tenant_id, request_id, occurred_at, event_id);

alter table public.privacy_requests enable row level security;
alter table public.privacy_request_events enable row level security;
revoke all on table public.privacy_requests from public, anon, authenticated, service_role;
revoke all on table public.privacy_request_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_privacy_request()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'RecruitOS privacy requests cannot be deleted' using errcode = '55000';
  end if;
  if new.tenant_id is distinct from old.tenant_id
     or new.request_id is distinct from old.request_id
     or new.request_type is distinct from old.request_type
     or new.requester_type is distinct from old.requester_type
     or new.subject_ref is distinct from old.subject_ref
     or new.requester_ref is distinct from old.requester_ref
     or new.received_at is distinct from old.received_at
     or new.created_at is distinct from old.created_at
     or new.payload->>'policyVersion' is distinct from old.payload->>'policyVersion'
     or new.payload->>'privacyNoticeVersion' is distinct from old.payload->>'privacyNoticeVersion'
     or new.payload->>'channel' is distinct from old.payload->>'channel'
     or new.payload->'requestedCategories' is distinct from old.payload->'requestedCategories'
     or new.payload->>'authorityEvidenceRef' is distinct from old.payload->>'authorityEvidenceRef'
     or new.payload->>'sourceReference' is distinct from old.payload->>'sourceReference'
     or new.payload->>'reasonCode' is distinct from old.payload->>'reasonCode'
     or new.payload->>'createdBy' is distinct from old.payload->>'createdBy'
     or new.payload->>'dueAt' is distinct from old.payload->>'dueAt' then
    raise exception 'RecruitOS privacy request identity and intake evidence are immutable' using errcode = '55000';
  end if;
  if new.updated_at < old.updated_at then
    raise exception 'RecruitOS privacy request events must be chronological' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists privacy_requests_identity_guard on public.privacy_requests;
create trigger privacy_requests_identity_guard
before update or delete on public.privacy_requests
for each row execute function public.recruitos_guard_privacy_request();

create or replace function public.recruitos_reject_privacy_event_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  raise exception 'RecruitOS privacy request events are append-only' using errcode = '55000';
end;
$$;

drop trigger if exists privacy_request_events_append_only on public.privacy_request_events;
create trigger privacy_request_events_append_only
before update or delete on public.privacy_request_events
for each row execute function public.recruitos_reject_privacy_event_mutation();

create or replace function public.recruitos_privacy_create_request(
  p_tenant_id uuid,
  p_request jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_request_id uuid;
  v_event jsonb;
  v_existing jsonb;
  v_event_count integer;
  v_rows integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array' then
    raise exception 'RecruitOS privacy request payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_request->'events') <> 1 then
    raise exception 'RecruitOS privacy request must begin with exactly one received event' using errcode = '22023';
  end if;
  if (p_request->>'tenantId') is null or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or p_request->>'id' is null
     or p_request->>'status' is distinct from 'received'
     or p_request->>'verificationStatus' is distinct from 'pending'
     or p_request->>'requestType' is null
     or p_request->>'requestType' not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')
     or p_request->>'requesterType' is null
     or p_request->>'requesterType' not in ('data_subject', 'authorised_representative', 'agency_initiated') then
    raise exception 'RecruitOS privacy request scope or initial state is invalid' using errcode = '22023';
  end if;
  if coalesce(p_request->>'subjectRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or coalesce(p_request->>'requesterRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or p_request->>'subjectRef' ~ '^[0-9]{10,}$'
     or p_request->>'requesterRef' ~ '^[0-9]{10,}$' then
    raise exception 'RecruitOS privacy request references must be opaque identifiers' using errcode = '22023';
  end if;
  v_request_id := (p_request->>'id')::uuid;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;

  insert into public.privacy_requests (
    tenant_id, request_id, request_type, requester_type, subject_ref, requester_ref,
    status, verification_status, received_at, due_at, created_at, updated_at, payload
  ) values (
    p_tenant_id, v_request_id, p_request->>'requestType', p_request->>'requesterType',
    p_request->>'subjectRef', p_request->>'requesterRef', p_request->>'status',
    p_request->>'verificationStatus', (p_request->>'receivedAt')::timestamptz,
    nullif(p_request->>'dueAt', '')::timestamptz, (p_request->>'createdAt')::timestamptz,
    (p_request->>'updatedAt')::timestamptz, p_request
  ) on conflict (tenant_id, request_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    select payload into v_existing from public.privacy_requests
    where tenant_id = p_tenant_id and request_id = v_request_id;
    select count(*)::integer into v_event_count from public.privacy_request_events
    where tenant_id = p_tenant_id and request_id = v_request_id;
    if v_existing is not distinct from p_request and v_event_count = 1 then
      return v_existing;
    end if;
    raise exception 'RecruitOS privacy request ID already exists with different content' using errcode = '23505';
  end if;

  v_event := p_request->'events'->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'updatedAt')::timestamptz
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'createdAt')::timestamptz
     or p_request->>'createdBy' is distinct from v_event->>'actorId' then
    raise exception 'RecruitOS privacy request received event is invalid' using errcode = '22023';
  end if;
  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, v_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return p_request;
end;
$$;

create or replace function public.recruitos_privacy_get_request(
  p_tenant_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_payload jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null then
    raise exception 'RecruitOS privacy request lookup is invalid' using errcode = '22023';
  end if;
  select payload into v_payload
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id;
  return v_payload;
end;
$$;

create or replace function public.recruitos_privacy_list_requests(
  p_tenant_id uuid,
  p_status text,
  p_request_type text,
  p_limit integer,
  p_offset integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_total integer;
  v_items jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_limit not between 1 and 50 or p_offset not between 0 and 500000
     or (p_status is not null and p_status not in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled'))
     or (p_request_type is not null and p_request_type not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')) then
    raise exception 'RecruitOS privacy request list query is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.agencies where id = p_tenant_id) then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select count(*)::integer into v_total
  from public.privacy_requests
  where tenant_id = p_tenant_id
    and (p_status is null or status = p_status)
    and (p_request_type is null or request_type = p_request_type);
  select coalesce(jsonb_agg(item.payload order by item.updated_at desc, item.request_id), '[]'::jsonb)
  into v_items
  from (
    select payload, updated_at, request_id
    from public.privacy_requests
    where tenant_id = p_tenant_id
      and (p_status is null or status = p_status)
      and (p_request_type is null or request_type = p_request_type)
    order by updated_at desc, request_id
    limit p_limit offset p_offset
  ) item;
  return jsonb_build_object('items', v_items, 'total', v_total);
end;
$$;

create or replace function public.recruitos_privacy_transition_request(
  p_tenant_id uuid,
  p_request_id uuid,
  p_expected_updated_at timestamptz,
  p_expected_event_count integer,
  p_request jsonb,
  p_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_current_payload jsonb;
  v_current_updated_at timestamptz;
  v_current_event_count integer;
  v_stored_event_count integer;
  v_event jsonb;
  v_new_updated_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null or p_expected_updated_at is null
     or p_expected_event_count is null or p_expected_event_count < 1
     or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array'
     or jsonb_typeof(p_events) is distinct from 'array'
     or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or (p_request->>'id')::uuid is distinct from p_request_id then
    raise exception 'RecruitOS privacy transition payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) <> 1 then
    raise exception 'RecruitOS privacy transition must append exactly one event' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select payload, updated_at into v_current_payload, v_current_updated_at
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id
  for update;
  if not found then
    raise exception 'RecruitOS privacy request does not exist' using errcode = 'P0002';
  end if;

  select jsonb_array_length(v_current_payload->'events') into v_current_event_count;
  select count(*)::integer into v_stored_event_count
  from public.privacy_request_events
  where tenant_id = p_tenant_id and request_id = p_request_id;
  if v_current_event_count <> v_stored_event_count then
    raise exception 'RecruitOS privacy request event ledger is inconsistent' using errcode = '55000';
  end if;
  if v_current_payload = p_request then
    return jsonb_build_object('saved', true, 'duplicate', true, 'request', v_current_payload);
  end if;
  if v_current_event_count <> p_expected_event_count or v_stored_event_count <> p_expected_event_count
     or v_current_updated_at is distinct from p_expected_updated_at
     or jsonb_array_length(p_request->'events') <> p_expected_event_count + 1
     or p_request->'events'->p_expected_event_count is distinct from p_events->0 then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  v_event := p_events->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or p_request->>'updatedAt' is null then
    raise exception 'RecruitOS privacy transition event is invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.privacy_request_events
    where tenant_id = p_tenant_id and event_id = (v_event->>'id')::uuid
  ) then
    return jsonb_build_object('saved', false, 'reason', 'event_conflict');
  end if;
  v_new_updated_at := (p_request->>'updatedAt')::timestamptz;
  if v_new_updated_at < v_current_updated_at or (v_event->>'at')::timestamptz <> v_new_updated_at then
    raise exception 'RecruitOS privacy transition chronology is invalid' using errcode = '22023';
  end if;

  update public.privacy_requests
  set request_type = p_request->>'requestType',
      requester_type = p_request->>'requesterType',
      subject_ref = p_request->>'subjectRef',
      requester_ref = p_request->>'requesterRef',
      status = p_request->>'status',
      verification_status = p_request->>'verificationStatus',
      due_at = nullif(p_request->>'dueAt', '')::timestamptz,
      updated_at = v_new_updated_at,
      payload = p_request
  where tenant_id = p_tenant_id and request_id = p_request_id;

  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, p_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return jsonb_build_object('saved', true, 'duplicate', false, 'request', p_request);
end;
$$;

revoke all on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_get_request(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) to service_role;
grant execute on function public.recruitos_privacy_get_request(uuid, uuid) to service_role;
grant execute on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) to service_role;
grant execute on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) to service_role;
),
  request_type text not null check (request_type in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')),
  requester_type text not null check (requester_type in ('data_subject', 'authorised_representative', 'agency_initiated')),
  subject_ref text not null check (char_length(trim(subject_ref)) between 1 and 160),
  requester_ref text not null check (char_length(trim(requester_ref)) between 1 and 160),
  status text not null check (status in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled')),
  verification_status text not null check (verification_status in ('pending', 'verified', 'failed')),
  received_at timestamptz not null,
  due_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  primary key (tenant_id, request_id),
  check (updated_at >= created_at),
  check (due_at is null or due_at >= received_at),
  check (subject_ref ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$' and subject_ref !~ '^[0-9]{10,}$'),
  check (requester_ref ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$' and requester_ref !~ '^[0-9]{10,}$')
);

create index if not exists privacy_requests_status_updated_idx
  on public.privacy_requests (tenant_id, status, updated_at desc, request_id);
create index if not exists privacy_requests_type_status_due_idx
  on public.privacy_requests (tenant_id, request_type, status, due_at)
  where due_at is not null;

create table if not exists public.privacy_request_events (
  tenant_id uuid not null,
  request_id uuid not null,
  event_id uuid not null,
  event_type text not null check (char_length(trim(event_type)) between 1 and 80),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_role text,
  changed_fields text[] not null default '{}',
  reason_code text,
  evidence_ref text,
  completion_ref text,
  occurred_at timestamptz not null,
  event_payload jsonb not null check (jsonb_typeof(event_payload) = 'object'),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, request_id)
    references public.privacy_requests (tenant_id, request_id) on delete restrict
);

create index if not exists privacy_request_events_request_time_idx
  on public.privacy_request_events (tenant_id, request_id, occurred_at, event_id);

alter table public.privacy_requests enable row level security;
alter table public.privacy_request_events enable row level security;
revoke all on table public.privacy_requests from public, anon, authenticated, service_role;
revoke all on table public.privacy_request_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_privacy_request()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'RecruitOS privacy requests cannot be deleted' using errcode = '55000';
  end if;
  if new.tenant_id is distinct from old.tenant_id
     or new.request_id is distinct from old.request_id
     or new.request_type is distinct from old.request_type
     or new.requester_type is distinct from old.requester_type
     or new.subject_ref is distinct from old.subject_ref
     or new.requester_ref is distinct from old.requester_ref
     or new.received_at is distinct from old.received_at
     or new.created_at is distinct from old.created_at
     or new.payload->>'policyVersion' is distinct from old.payload->>'policyVersion'
     or new.payload->>'privacyNoticeVersion' is distinct from old.payload->>'privacyNoticeVersion'
     or new.payload->>'channel' is distinct from old.payload->>'channel'
     or new.payload->'requestedCategories' is distinct from old.payload->'requestedCategories'
     or new.payload->>'authorityEvidenceRef' is distinct from old.payload->>'authorityEvidenceRef'
     or new.payload->>'sourceReference' is distinct from old.payload->>'sourceReference'
     or new.payload->>'reasonCode' is distinct from old.payload->>'reasonCode'
     or new.payload->>'createdBy' is distinct from old.payload->>'createdBy'
     or new.payload->>'dueAt' is distinct from old.payload->>'dueAt' then
    raise exception 'RecruitOS privacy request identity and intake evidence are immutable' using errcode = '55000';
  end if;
  if new.updated_at < old.updated_at then
    raise exception 'RecruitOS privacy request events must be chronological' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists privacy_requests_identity_guard on public.privacy_requests;
create trigger privacy_requests_identity_guard
before update or delete on public.privacy_requests
for each row execute function public.recruitos_guard_privacy_request();

create or replace function public.recruitos_reject_privacy_event_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  raise exception 'RecruitOS privacy request events are append-only' using errcode = '55000';
end;
$$;

drop trigger if exists privacy_request_events_append_only on public.privacy_request_events;
create trigger privacy_request_events_append_only
before update or delete on public.privacy_request_events
for each row execute function public.recruitos_reject_privacy_event_mutation();

create or replace function public.recruitos_privacy_create_request(
  p_tenant_id uuid,
  p_request jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_request_id uuid;
  v_event jsonb;
  v_existing jsonb;
  v_event_count integer;
  v_rows integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array' then
    raise exception 'RecruitOS privacy request payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_request->'events') <> 1 then
    raise exception 'RecruitOS privacy request must begin with exactly one received event' using errcode = '22023';
  end if;
  if (p_request->>'tenantId') is null or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or p_request->>'id' is null
     or p_request->>'status' is distinct from 'received'
     or p_request->>'verificationStatus' is distinct from 'pending'
     or p_request->>'requestType' is null
     or p_request->>'requestType' not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')
     or p_request->>'requesterType' is null
     or p_request->>'requesterType' not in ('data_subject', 'authorised_representative', 'agency_initiated') then
    raise exception 'RecruitOS privacy request scope or initial state is invalid' using errcode = '22023';
  end if;
  if coalesce(p_request->>'subjectRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or coalesce(p_request->>'requesterRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or p_request->>'subjectRef' ~ '^[0-9]{10,}$'
     or p_request->>'requesterRef' ~ '^[0-9]{10,}$' then
    raise exception 'RecruitOS privacy request references must be opaque identifiers' using errcode = '22023';
  end if;
  v_request_id := (p_request->>'id')::uuid;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;

  insert into public.privacy_requests (
    tenant_id, request_id, request_type, requester_type, subject_ref, requester_ref,
    status, verification_status, received_at, due_at, created_at, updated_at, payload
  ) values (
    p_tenant_id, v_request_id, p_request->>'requestType', p_request->>'requesterType',
    p_request->>'subjectRef', p_request->>'requesterRef', p_request->>'status',
    p_request->>'verificationStatus', (p_request->>'receivedAt')::timestamptz,
    nullif(p_request->>'dueAt', '')::timestamptz, (p_request->>'createdAt')::timestamptz,
    (p_request->>'updatedAt')::timestamptz, p_request
  ) on conflict (tenant_id, request_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    select payload into v_existing from public.privacy_requests
    where tenant_id = p_tenant_id and request_id = v_request_id;
    select count(*)::integer into v_event_count from public.privacy_request_events
    where tenant_id = p_tenant_id and request_id = v_request_id;
    if v_existing is not distinct from p_request and v_event_count = 1 then
      return v_existing;
    end if;
    raise exception 'RecruitOS privacy request ID already exists with different content' using errcode = '23505';
  end if;

  v_event := p_request->'events'->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'updatedAt')::timestamptz
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'createdAt')::timestamptz
     or p_request->>'createdBy' is distinct from v_event->>'actorId' then
    raise exception 'RecruitOS privacy request received event is invalid' using errcode = '22023';
  end if;
  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, v_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return p_request;
end;
$$;

create or replace function public.recruitos_privacy_get_request(
  p_tenant_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_payload jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null then
    raise exception 'RecruitOS privacy request lookup is invalid' using errcode = '22023';
  end if;
  select payload into v_payload
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id;
  return v_payload;
end;
$$;

create or replace function public.recruitos_privacy_list_requests(
  p_tenant_id uuid,
  p_status text,
  p_request_type text,
  p_limit integer,
  p_offset integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_total integer;
  v_items jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_limit not between 1 and 50 or p_offset not between 0 and 500000
     or (p_status is not null and p_status not in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled'))
     or (p_request_type is not null and p_request_type not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')) then
    raise exception 'RecruitOS privacy request list query is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.agencies where id = p_tenant_id) then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select count(*)::integer into v_total
  from public.privacy_requests
  where tenant_id = p_tenant_id
    and (p_status is null or status = p_status)
    and (p_request_type is null or request_type = p_request_type);
  select coalesce(jsonb_agg(item.payload order by item.updated_at desc, item.request_id), '[]'::jsonb)
  into v_items
  from (
    select payload, updated_at, request_id
    from public.privacy_requests
    where tenant_id = p_tenant_id
      and (p_status is null or status = p_status)
      and (p_request_type is null or request_type = p_request_type)
    order by updated_at desc, request_id
    limit p_limit offset p_offset
  ) item;
  return jsonb_build_object('items', v_items, 'total', v_total);
end;
$$;

create or replace function public.recruitos_privacy_transition_request(
  p_tenant_id uuid,
  p_request_id uuid,
  p_expected_updated_at timestamptz,
  p_expected_event_count integer,
  p_request jsonb,
  p_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_current_payload jsonb;
  v_current_updated_at timestamptz;
  v_current_event_count integer;
  v_stored_event_count integer;
  v_event jsonb;
  v_new_updated_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null or p_expected_updated_at is null
     or p_expected_event_count is null or p_expected_event_count < 1
     or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array'
     or jsonb_typeof(p_events) is distinct from 'array'
     or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or (p_request->>'id')::uuid is distinct from p_request_id then
    raise exception 'RecruitOS privacy transition payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) <> 1 then
    raise exception 'RecruitOS privacy transition must append exactly one event' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select payload, updated_at into v_current_payload, v_current_updated_at
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id
  for update;
  if not found then
    raise exception 'RecruitOS privacy request does not exist' using errcode = 'P0002';
  end if;

  select jsonb_array_length(v_current_payload->'events') into v_current_event_count;
  select count(*)::integer into v_stored_event_count
  from public.privacy_request_events
  where tenant_id = p_tenant_id and request_id = p_request_id;
  if v_current_event_count <> v_stored_event_count then
    raise exception 'RecruitOS privacy request event ledger is inconsistent' using errcode = '55000';
  end if;
  if v_current_payload = p_request then
    return jsonb_build_object('saved', true, 'duplicate', true, 'request', v_current_payload);
  end if;
  if v_current_event_count <> p_expected_event_count or v_stored_event_count <> p_expected_event_count
     or v_current_updated_at is distinct from p_expected_updated_at
     or jsonb_array_length(p_request->'events') <> p_expected_event_count + 1
     or p_request->'events'->p_expected_event_count is distinct from p_events->0 then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  v_event := p_events->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or p_request->>'updatedAt' is null then
    raise exception 'RecruitOS privacy transition event is invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.privacy_request_events
    where tenant_id = p_tenant_id and event_id = (v_event->>'id')::uuid
  ) then
    return jsonb_build_object('saved', false, 'reason', 'event_conflict');
  end if;
  v_new_updated_at := (p_request->>'updatedAt')::timestamptz;
  if v_new_updated_at < v_current_updated_at or (v_event->>'at')::timestamptz <> v_new_updated_at then
    raise exception 'RecruitOS privacy transition chronology is invalid' using errcode = '22023';
  end if;

  update public.privacy_requests
  set request_type = p_request->>'requestType',
      requester_type = p_request->>'requesterType',
      subject_ref = p_request->>'subjectRef',
      requester_ref = p_request->>'requesterRef',
      status = p_request->>'status',
      verification_status = p_request->>'verificationStatus',
      due_at = nullif(p_request->>'dueAt', '')::timestamptz,
      updated_at = v_new_updated_at,
      payload = p_request
  where tenant_id = p_tenant_id and request_id = p_request_id;

  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, p_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return jsonb_build_object('saved', true, 'duplicate', false, 'request', p_request);
end;
$$;

revoke all on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_get_request(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) to service_role;
grant execute on function public.recruitos_privacy_get_request(uuid, uuid) to service_role;
grant execute on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) to service_role;
grant execute on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) to service_role;

     or p_request_hash !~ '^[0-9a-f]{64}
    raise exception 'RecruitOS privacy request payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_request->'events') <> 1 then
    raise exception 'RecruitOS privacy request must begin with exactly one received event' using errcode = '22023';
  end if;
  if (p_request->>'tenantId') is null or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or p_request->>'id' is null
     or p_request->>'status' is distinct from 'received'
     or p_request->>'verificationStatus' is distinct from 'pending'
     or p_request->>'requestType' is null
     or p_request->>'requestType' not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')
     or p_request->>'requesterType' is null
     or p_request->>'requesterType' not in ('data_subject', 'authorised_representative', 'agency_initiated') then
    raise exception 'RecruitOS privacy request scope or initial state is invalid' using errcode = '22023';
  end if;
  if coalesce(p_request->>'subjectRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or coalesce(p_request->>'requesterRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or p_request->>'subjectRef' ~ '^[0-9]{10,}$'
     or p_request->>'requesterRef' ~ '^[0-9]{10,}$' then
    raise exception 'RecruitOS privacy request references must be opaque identifiers' using errcode = '22023';
  end if;
  v_request_id := (p_request->>'id')::uuid;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;

  insert into public.privacy_requests (
    tenant_id, request_id, request_type, requester_type, subject_ref, requester_ref,
    status, verification_status, received_at, due_at, created_at, updated_at, payload
  ) values (
    p_tenant_id, v_request_id, p_request->>'requestType', p_request->>'requesterType',
    p_request->>'subjectRef', p_request->>'requesterRef', p_request->>'status',
    p_request->>'verificationStatus', (p_request->>'receivedAt')::timestamptz,
    nullif(p_request->>'dueAt', '')::timestamptz, (p_request->>'createdAt')::timestamptz,
    (p_request->>'updatedAt')::timestamptz, p_request
  ) on conflict (tenant_id, request_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    select payload into v_existing from public.privacy_requests
    where tenant_id = p_tenant_id and request_id = v_request_id;
    select count(*)::integer into v_event_count from public.privacy_request_events
    where tenant_id = p_tenant_id and request_id = v_request_id;
    if v_existing is not distinct from p_request and v_event_count = 1 then
      return v_existing;
    end if;
    raise exception 'RecruitOS privacy request ID already exists with different content' using errcode = '23505';
  end if;

  v_event := p_request->'events'->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'updatedAt')::timestamptz
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'createdAt')::timestamptz
     or p_request->>'createdBy' is distinct from v_event->>'actorId' then
    raise exception 'RecruitOS privacy request received event is invalid' using errcode = '22023';
  end if;
  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, v_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return p_request;
end;
$$;

create or replace function public.recruitos_privacy_get_request(
  p_tenant_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_payload jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null then
    raise exception 'RecruitOS privacy request lookup is invalid' using errcode = '22023';
  end if;
  select payload into v_payload
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id;
  return v_payload;
end;
$$;

create or replace function public.recruitos_privacy_list_requests(
  p_tenant_id uuid,
  p_status text,
  p_request_type text,
  p_limit integer,
  p_offset integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_total integer;
  v_items jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_limit not between 1 and 50 or p_offset not between 0 and 500000
     or (p_status is not null and p_status not in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled'))
     or (p_request_type is not null and p_request_type not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')) then
    raise exception 'RecruitOS privacy request list query is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.agencies where id = p_tenant_id) then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select count(*)::integer into v_total
  from public.privacy_requests
  where tenant_id = p_tenant_id
    and (p_status is null or status = p_status)
    and (p_request_type is null or request_type = p_request_type);
  select coalesce(jsonb_agg(item.payload order by item.updated_at desc, item.request_id), '[]'::jsonb)
  into v_items
  from (
    select payload, updated_at, request_id
    from public.privacy_requests
    where tenant_id = p_tenant_id
      and (p_status is null or status = p_status)
      and (p_request_type is null or request_type = p_request_type)
    order by updated_at desc, request_id
    limit p_limit offset p_offset
  ) item;
  return jsonb_build_object('items', v_items, 'total', v_total);
end;
$$;

create or replace function public.recruitos_privacy_transition_request(
  p_tenant_id uuid,
  p_request_id uuid,
  p_expected_updated_at timestamptz,
  p_expected_event_count integer,
  p_request jsonb,
  p_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_current_payload jsonb;
  v_current_updated_at timestamptz;
  v_current_event_count integer;
  v_stored_event_count integer;
  v_event jsonb;
  v_new_updated_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null or p_expected_updated_at is null
     or p_expected_event_count is null or p_expected_event_count < 1
     or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array'
     or jsonb_typeof(p_events) is distinct from 'array'
     or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or (p_request->>'id')::uuid is distinct from p_request_id then
    raise exception 'RecruitOS privacy transition payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) <> 1 then
    raise exception 'RecruitOS privacy transition must append exactly one event' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select payload, updated_at into v_current_payload, v_current_updated_at
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id
  for update;
  if not found then
    raise exception 'RecruitOS privacy request does not exist' using errcode = 'P0002';
  end if;

  select jsonb_array_length(v_current_payload->'events') into v_current_event_count;
  select count(*)::integer into v_stored_event_count
  from public.privacy_request_events
  where tenant_id = p_tenant_id and request_id = p_request_id;
  if v_current_event_count <> v_stored_event_count then
    raise exception 'RecruitOS privacy request event ledger is inconsistent' using errcode = '55000';
  end if;
  if v_current_payload = p_request then
    return jsonb_build_object('saved', true, 'duplicate', true, 'request', v_current_payload);
  end if;
  if v_current_event_count <> p_expected_event_count or v_stored_event_count <> p_expected_event_count
     or v_current_updated_at is distinct from p_expected_updated_at
     or jsonb_array_length(p_request->'events') <> p_expected_event_count + 1
     or p_request->'events'->p_expected_event_count is distinct from p_events->0 then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  v_event := p_events->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or p_request->>'updatedAt' is null then
    raise exception 'RecruitOS privacy transition event is invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.privacy_request_events
    where tenant_id = p_tenant_id and event_id = (v_event->>'id')::uuid
  ) then
    return jsonb_build_object('saved', false, 'reason', 'event_conflict');
  end if;
  v_new_updated_at := (p_request->>'updatedAt')::timestamptz;
  if v_new_updated_at < v_current_updated_at or (v_event->>'at')::timestamptz <> v_new_updated_at then
    raise exception 'RecruitOS privacy transition chronology is invalid' using errcode = '22023';
  end if;

  update public.privacy_requests
  set request_type = p_request->>'requestType',
      requester_type = p_request->>'requesterType',
      subject_ref = p_request->>'subjectRef',
      requester_ref = p_request->>'requesterRef',
      status = p_request->>'status',
      verification_status = p_request->>'verificationStatus',
      due_at = nullif(p_request->>'dueAt', '')::timestamptz,
      updated_at = v_new_updated_at,
      payload = p_request
  where tenant_id = p_tenant_id and request_id = p_request_id;

  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, p_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return jsonb_build_object('saved', true, 'duplicate', false, 'request', p_request);
end;
$$;

revoke all on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_get_request(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) to service_role;
grant execute on function public.recruitos_privacy_get_request(uuid, uuid) to service_role;
grant execute on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) to service_role;
grant execute on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) to service_role;
),
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64} check (request_type in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')),
  requester_type text not null check (requester_type in ('data_subject', 'authorised_representative', 'agency_initiated')),
  subject_ref text not null check (char_length(trim(subject_ref)) between 1 and 160),
  requester_ref text not null check (char_length(trim(requester_ref)) between 1 and 160),
  status text not null check (status in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled')),
  verification_status text not null check (verification_status in ('pending', 'verified', 'failed')),
  received_at timestamptz not null,
  due_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  primary key (tenant_id, request_id),
  check (updated_at >= created_at),
  check (due_at is null or due_at >= received_at),
  check (subject_ref ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$' and subject_ref !~ '^[0-9]{10,}$'),
  check (requester_ref ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$' and requester_ref !~ '^[0-9]{10,}$')
);

create index if not exists privacy_requests_status_updated_idx
  on public.privacy_requests (tenant_id, status, updated_at desc, request_id);
create index if not exists privacy_requests_type_status_due_idx
  on public.privacy_requests (tenant_id, request_type, status, due_at)
  where due_at is not null;

create table if not exists public.privacy_request_events (
  tenant_id uuid not null,
  request_id uuid not null,
  event_id uuid not null,
  event_type text not null check (char_length(trim(event_type)) between 1 and 80),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_role text,
  changed_fields text[] not null default '{}',
  reason_code text,
  evidence_ref text,
  completion_ref text,
  occurred_at timestamptz not null,
  event_payload jsonb not null check (jsonb_typeof(event_payload) = 'object'),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, request_id)
    references public.privacy_requests (tenant_id, request_id) on delete restrict
);

create index if not exists privacy_request_events_request_time_idx
  on public.privacy_request_events (tenant_id, request_id, occurred_at, event_id);

alter table public.privacy_requests enable row level security;
alter table public.privacy_request_events enable row level security;
revoke all on table public.privacy_requests from public, anon, authenticated, service_role;
revoke all on table public.privacy_request_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_privacy_request()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'RecruitOS privacy requests cannot be deleted' using errcode = '55000';
  end if;
  if new.tenant_id is distinct from old.tenant_id
     or new.request_id is distinct from old.request_id
     or new.request_type is distinct from old.request_type
     or new.requester_type is distinct from old.requester_type
     or new.subject_ref is distinct from old.subject_ref
     or new.requester_ref is distinct from old.requester_ref
     or new.received_at is distinct from old.received_at
     or new.created_at is distinct from old.created_at
     or new.payload->>'policyVersion' is distinct from old.payload->>'policyVersion'
     or new.payload->>'privacyNoticeVersion' is distinct from old.payload->>'privacyNoticeVersion'
     or new.payload->>'channel' is distinct from old.payload->>'channel'
     or new.payload->'requestedCategories' is distinct from old.payload->'requestedCategories'
     or new.payload->>'authorityEvidenceRef' is distinct from old.payload->>'authorityEvidenceRef'
     or new.payload->>'sourceReference' is distinct from old.payload->>'sourceReference'
     or new.payload->>'reasonCode' is distinct from old.payload->>'reasonCode'
     or new.payload->>'createdBy' is distinct from old.payload->>'createdBy'
     or new.payload->>'dueAt' is distinct from old.payload->>'dueAt' then
    raise exception 'RecruitOS privacy request identity and intake evidence are immutable' using errcode = '55000';
  end if;
  if new.updated_at < old.updated_at then
    raise exception 'RecruitOS privacy request events must be chronological' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists privacy_requests_identity_guard on public.privacy_requests;
create trigger privacy_requests_identity_guard
before update or delete on public.privacy_requests
for each row execute function public.recruitos_guard_privacy_request();

create or replace function public.recruitos_reject_privacy_event_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  raise exception 'RecruitOS privacy request events are append-only' using errcode = '55000';
end;
$$;

drop trigger if exists privacy_request_events_append_only on public.privacy_request_events;
create trigger privacy_request_events_append_only
before update or delete on public.privacy_request_events
for each row execute function public.recruitos_reject_privacy_event_mutation();

create or replace function public.recruitos_privacy_create_request(
  p_tenant_id uuid,
  p_request jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_request_id uuid;
  v_event jsonb;
  v_existing jsonb;
  v_event_count integer;
  v_rows integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array' then
    raise exception 'RecruitOS privacy request payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_request->'events') <> 1 then
    raise exception 'RecruitOS privacy request must begin with exactly one received event' using errcode = '22023';
  end if;
  if (p_request->>'tenantId') is null or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or p_request->>'id' is null
     or p_request->>'status' is distinct from 'received'
     or p_request->>'verificationStatus' is distinct from 'pending'
     or p_request->>'requestType' is null
     or p_request->>'requestType' not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')
     or p_request->>'requesterType' is null
     or p_request->>'requesterType' not in ('data_subject', 'authorised_representative', 'agency_initiated') then
    raise exception 'RecruitOS privacy request scope or initial state is invalid' using errcode = '22023';
  end if;
  if coalesce(p_request->>'subjectRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or coalesce(p_request->>'requesterRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or p_request->>'subjectRef' ~ '^[0-9]{10,}$'
     or p_request->>'requesterRef' ~ '^[0-9]{10,}$' then
    raise exception 'RecruitOS privacy request references must be opaque identifiers' using errcode = '22023';
  end if;
  v_request_id := (p_request->>'id')::uuid;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;

  insert into public.privacy_requests (
    tenant_id, request_id, request_type, requester_type, subject_ref, requester_ref,
    status, verification_status, received_at, due_at, created_at, updated_at, payload
  ) values (
    p_tenant_id, v_request_id, p_request->>'requestType', p_request->>'requesterType',
    p_request->>'subjectRef', p_request->>'requesterRef', p_request->>'status',
    p_request->>'verificationStatus', (p_request->>'receivedAt')::timestamptz,
    nullif(p_request->>'dueAt', '')::timestamptz, (p_request->>'createdAt')::timestamptz,
    (p_request->>'updatedAt')::timestamptz, p_request
  ) on conflict (tenant_id, request_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    select payload into v_existing from public.privacy_requests
    where tenant_id = p_tenant_id and request_id = v_request_id;
    select count(*)::integer into v_event_count from public.privacy_request_events
    where tenant_id = p_tenant_id and request_id = v_request_id;
    if v_existing is not distinct from p_request and v_event_count = 1 then
      return v_existing;
    end if;
    raise exception 'RecruitOS privacy request ID already exists with different content' using errcode = '23505';
  end if;

  v_event := p_request->'events'->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'updatedAt')::timestamptz
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'createdAt')::timestamptz
     or p_request->>'createdBy' is distinct from v_event->>'actorId' then
    raise exception 'RecruitOS privacy request received event is invalid' using errcode = '22023';
  end if;
  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, v_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return p_request;
end;
$$;

create or replace function public.recruitos_privacy_get_request(
  p_tenant_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_payload jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null then
    raise exception 'RecruitOS privacy request lookup is invalid' using errcode = '22023';
  end if;
  select payload into v_payload
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id;
  return v_payload;
end;
$$;

create or replace function public.recruitos_privacy_list_requests(
  p_tenant_id uuid,
  p_status text,
  p_request_type text,
  p_limit integer,
  p_offset integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_total integer;
  v_items jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_limit not between 1 and 50 or p_offset not between 0 and 500000
     or (p_status is not null and p_status not in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled'))
     or (p_request_type is not null and p_request_type not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')) then
    raise exception 'RecruitOS privacy request list query is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.agencies where id = p_tenant_id) then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select count(*)::integer into v_total
  from public.privacy_requests
  where tenant_id = p_tenant_id
    and (p_status is null or status = p_status)
    and (p_request_type is null or request_type = p_request_type);
  select coalesce(jsonb_agg(item.payload order by item.updated_at desc, item.request_id), '[]'::jsonb)
  into v_items
  from (
    select payload, updated_at, request_id
    from public.privacy_requests
    where tenant_id = p_tenant_id
      and (p_status is null or status = p_status)
      and (p_request_type is null or request_type = p_request_type)
    order by updated_at desc, request_id
    limit p_limit offset p_offset
  ) item;
  return jsonb_build_object('items', v_items, 'total', v_total);
end;
$$;

create or replace function public.recruitos_privacy_transition_request(
  p_tenant_id uuid,
  p_request_id uuid,
  p_expected_updated_at timestamptz,
  p_expected_event_count integer,
  p_request jsonb,
  p_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_current_payload jsonb;
  v_current_updated_at timestamptz;
  v_current_event_count integer;
  v_stored_event_count integer;
  v_event jsonb;
  v_new_updated_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null or p_expected_updated_at is null
     or p_expected_event_count is null or p_expected_event_count < 1
     or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array'
     or jsonb_typeof(p_events) is distinct from 'array'
     or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or (p_request->>'id')::uuid is distinct from p_request_id then
    raise exception 'RecruitOS privacy transition payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) <> 1 then
    raise exception 'RecruitOS privacy transition must append exactly one event' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select payload, updated_at into v_current_payload, v_current_updated_at
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id
  for update;
  if not found then
    raise exception 'RecruitOS privacy request does not exist' using errcode = 'P0002';
  end if;

  select jsonb_array_length(v_current_payload->'events') into v_current_event_count;
  select count(*)::integer into v_stored_event_count
  from public.privacy_request_events
  where tenant_id = p_tenant_id and request_id = p_request_id;
  if v_current_event_count <> v_stored_event_count then
    raise exception 'RecruitOS privacy request event ledger is inconsistent' using errcode = '55000';
  end if;
  if v_current_payload = p_request then
    return jsonb_build_object('saved', true, 'duplicate', true, 'request', v_current_payload);
  end if;
  if v_current_event_count <> p_expected_event_count or v_stored_event_count <> p_expected_event_count
     or v_current_updated_at is distinct from p_expected_updated_at
     or jsonb_array_length(p_request->'events') <> p_expected_event_count + 1
     or p_request->'events'->p_expected_event_count is distinct from p_events->0 then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  v_event := p_events->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or p_request->>'updatedAt' is null then
    raise exception 'RecruitOS privacy transition event is invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.privacy_request_events
    where tenant_id = p_tenant_id and event_id = (v_event->>'id')::uuid
  ) then
    return jsonb_build_object('saved', false, 'reason', 'event_conflict');
  end if;
  v_new_updated_at := (p_request->>'updatedAt')::timestamptz;
  if v_new_updated_at < v_current_updated_at or (v_event->>'at')::timestamptz <> v_new_updated_at then
    raise exception 'RecruitOS privacy transition chronology is invalid' using errcode = '22023';
  end if;

  update public.privacy_requests
  set request_type = p_request->>'requestType',
      requester_type = p_request->>'requesterType',
      subject_ref = p_request->>'subjectRef',
      requester_ref = p_request->>'requesterRef',
      status = p_request->>'status',
      verification_status = p_request->>'verificationStatus',
      due_at = nullif(p_request->>'dueAt', '')::timestamptz,
      updated_at = v_new_updated_at,
      payload = p_request
  where tenant_id = p_tenant_id and request_id = p_request_id;

  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, p_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return jsonb_build_object('saved', true, 'duplicate', false, 'request', p_request);
end;
$$;

revoke all on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_get_request(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) to service_role;
grant execute on function public.recruitos_privacy_get_request(uuid, uuid) to service_role;
grant execute on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) to service_role;
grant execute on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) to service_role;
),
  request_type text not null check (request_type in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')),
  requester_type text not null check (requester_type in ('data_subject', 'authorised_representative', 'agency_initiated')),
  subject_ref text not null check (char_length(trim(subject_ref)) between 1 and 160),
  requester_ref text not null check (char_length(trim(requester_ref)) between 1 and 160),
  status text not null check (status in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled')),
  verification_status text not null check (verification_status in ('pending', 'verified', 'failed')),
  received_at timestamptz not null,
  due_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  primary key (tenant_id, request_id),
  check (updated_at >= created_at),
  check (due_at is null or due_at >= received_at),
  check (subject_ref ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$' and subject_ref !~ '^[0-9]{10,}$'),
  check (requester_ref ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$' and requester_ref !~ '^[0-9]{10,}$')
);

create index if not exists privacy_requests_status_updated_idx
  on public.privacy_requests (tenant_id, status, updated_at desc, request_id);
create index if not exists privacy_requests_type_status_due_idx
  on public.privacy_requests (tenant_id, request_type, status, due_at)
  where due_at is not null;

create table if not exists public.privacy_request_events (
  tenant_id uuid not null,
  request_id uuid not null,
  event_id uuid not null,
  event_type text not null check (char_length(trim(event_type)) between 1 and 80),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_role text,
  changed_fields text[] not null default '{}',
  reason_code text,
  evidence_ref text,
  completion_ref text,
  occurred_at timestamptz not null,
  event_payload jsonb not null check (jsonb_typeof(event_payload) = 'object'),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, request_id)
    references public.privacy_requests (tenant_id, request_id) on delete restrict
);

create index if not exists privacy_request_events_request_time_idx
  on public.privacy_request_events (tenant_id, request_id, occurred_at, event_id);

alter table public.privacy_requests enable row level security;
alter table public.privacy_request_events enable row level security;
revoke all on table public.privacy_requests from public, anon, authenticated, service_role;
revoke all on table public.privacy_request_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_privacy_request()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'RecruitOS privacy requests cannot be deleted' using errcode = '55000';
  end if;
  if new.tenant_id is distinct from old.tenant_id
     or new.request_id is distinct from old.request_id
     or new.request_type is distinct from old.request_type
     or new.requester_type is distinct from old.requester_type
     or new.subject_ref is distinct from old.subject_ref
     or new.requester_ref is distinct from old.requester_ref
     or new.received_at is distinct from old.received_at
     or new.created_at is distinct from old.created_at
     or new.payload->>'policyVersion' is distinct from old.payload->>'policyVersion'
     or new.payload->>'privacyNoticeVersion' is distinct from old.payload->>'privacyNoticeVersion'
     or new.payload->>'channel' is distinct from old.payload->>'channel'
     or new.payload->'requestedCategories' is distinct from old.payload->'requestedCategories'
     or new.payload->>'authorityEvidenceRef' is distinct from old.payload->>'authorityEvidenceRef'
     or new.payload->>'sourceReference' is distinct from old.payload->>'sourceReference'
     or new.payload->>'reasonCode' is distinct from old.payload->>'reasonCode'
     or new.payload->>'createdBy' is distinct from old.payload->>'createdBy'
     or new.payload->>'dueAt' is distinct from old.payload->>'dueAt' then
    raise exception 'RecruitOS privacy request identity and intake evidence are immutable' using errcode = '55000';
  end if;
  if new.updated_at < old.updated_at then
    raise exception 'RecruitOS privacy request events must be chronological' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists privacy_requests_identity_guard on public.privacy_requests;
create trigger privacy_requests_identity_guard
before update or delete on public.privacy_requests
for each row execute function public.recruitos_guard_privacy_request();

create or replace function public.recruitos_reject_privacy_event_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  raise exception 'RecruitOS privacy request events are append-only' using errcode = '55000';
end;
$$;

drop trigger if exists privacy_request_events_append_only on public.privacy_request_events;
create trigger privacy_request_events_append_only
before update or delete on public.privacy_request_events
for each row execute function public.recruitos_reject_privacy_event_mutation();

create or replace function public.recruitos_privacy_create_request(
  p_tenant_id uuid,
  p_request jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_request_id uuid;
  v_event jsonb;
  v_existing jsonb;
  v_event_count integer;
  v_rows integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array' then
    raise exception 'RecruitOS privacy request payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_request->'events') <> 1 then
    raise exception 'RecruitOS privacy request must begin with exactly one received event' using errcode = '22023';
  end if;
  if (p_request->>'tenantId') is null or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or p_request->>'id' is null
     or p_request->>'status' is distinct from 'received'
     or p_request->>'verificationStatus' is distinct from 'pending'
     or p_request->>'requestType' is null
     or p_request->>'requestType' not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')
     or p_request->>'requesterType' is null
     or p_request->>'requesterType' not in ('data_subject', 'authorised_representative', 'agency_initiated') then
    raise exception 'RecruitOS privacy request scope or initial state is invalid' using errcode = '22023';
  end if;
  if coalesce(p_request->>'subjectRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or coalesce(p_request->>'requesterRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or p_request->>'subjectRef' ~ '^[0-9]{10,}$'
     or p_request->>'requesterRef' ~ '^[0-9]{10,}$' then
    raise exception 'RecruitOS privacy request references must be opaque identifiers' using errcode = '22023';
  end if;
  v_request_id := (p_request->>'id')::uuid;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;

  insert into public.privacy_requests (
    tenant_id, request_id, request_type, requester_type, subject_ref, requester_ref,
    status, verification_status, received_at, due_at, created_at, updated_at, payload
  ) values (
    p_tenant_id, v_request_id, p_request->>'requestType', p_request->>'requesterType',
    p_request->>'subjectRef', p_request->>'requesterRef', p_request->>'status',
    p_request->>'verificationStatus', (p_request->>'receivedAt')::timestamptz,
    nullif(p_request->>'dueAt', '')::timestamptz, (p_request->>'createdAt')::timestamptz,
    (p_request->>'updatedAt')::timestamptz, p_request
  ) on conflict (tenant_id, request_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    select payload into v_existing from public.privacy_requests
    where tenant_id = p_tenant_id and request_id = v_request_id;
    select count(*)::integer into v_event_count from public.privacy_request_events
    where tenant_id = p_tenant_id and request_id = v_request_id;
    if v_existing is not distinct from p_request and v_event_count = 1 then
      return v_existing;
    end if;
    raise exception 'RecruitOS privacy request ID already exists with different content' using errcode = '23505';
  end if;

  v_event := p_request->'events'->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'updatedAt')::timestamptz
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'createdAt')::timestamptz
     or p_request->>'createdBy' is distinct from v_event->>'actorId' then
    raise exception 'RecruitOS privacy request received event is invalid' using errcode = '22023';
  end if;
  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, v_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return p_request;
end;
$$;

create or replace function public.recruitos_privacy_get_request(
  p_tenant_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_payload jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null then
    raise exception 'RecruitOS privacy request lookup is invalid' using errcode = '22023';
  end if;
  select payload into v_payload
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id;
  return v_payload;
end;
$$;

create or replace function public.recruitos_privacy_list_requests(
  p_tenant_id uuid,
  p_status text,
  p_request_type text,
  p_limit integer,
  p_offset integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_total integer;
  v_items jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_limit not between 1 and 50 or p_offset not between 0 and 500000
     or (p_status is not null and p_status not in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled'))
     or (p_request_type is not null and p_request_type not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')) then
    raise exception 'RecruitOS privacy request list query is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.agencies where id = p_tenant_id) then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select count(*)::integer into v_total
  from public.privacy_requests
  where tenant_id = p_tenant_id
    and (p_status is null or status = p_status)
    and (p_request_type is null or request_type = p_request_type);
  select coalesce(jsonb_agg(item.payload order by item.updated_at desc, item.request_id), '[]'::jsonb)
  into v_items
  from (
    select payload, updated_at, request_id
    from public.privacy_requests
    where tenant_id = p_tenant_id
      and (p_status is null or status = p_status)
      and (p_request_type is null or request_type = p_request_type)
    order by updated_at desc, request_id
    limit p_limit offset p_offset
  ) item;
  return jsonb_build_object('items', v_items, 'total', v_total);
end;
$$;

create or replace function public.recruitos_privacy_transition_request(
  p_tenant_id uuid,
  p_request_id uuid,
  p_expected_updated_at timestamptz,
  p_expected_event_count integer,
  p_request jsonb,
  p_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_current_payload jsonb;
  v_current_updated_at timestamptz;
  v_current_event_count integer;
  v_stored_event_count integer;
  v_event jsonb;
  v_new_updated_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null or p_expected_updated_at is null
     or p_expected_event_count is null or p_expected_event_count < 1
     or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array'
     or jsonb_typeof(p_events) is distinct from 'array'
     or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or (p_request->>'id')::uuid is distinct from p_request_id then
    raise exception 'RecruitOS privacy transition payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) <> 1 then
    raise exception 'RecruitOS privacy transition must append exactly one event' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select payload, updated_at into v_current_payload, v_current_updated_at
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id
  for update;
  if not found then
    raise exception 'RecruitOS privacy request does not exist' using errcode = 'P0002';
  end if;

  select jsonb_array_length(v_current_payload->'events') into v_current_event_count;
  select count(*)::integer into v_stored_event_count
  from public.privacy_request_events
  where tenant_id = p_tenant_id and request_id = p_request_id;
  if v_current_event_count <> v_stored_event_count then
    raise exception 'RecruitOS privacy request event ledger is inconsistent' using errcode = '55000';
  end if;
  if v_current_payload = p_request then
    return jsonb_build_object('saved', true, 'duplicate', true, 'request', v_current_payload);
  end if;
  if v_current_event_count <> p_expected_event_count or v_stored_event_count <> p_expected_event_count
     or v_current_updated_at is distinct from p_expected_updated_at
     or jsonb_array_length(p_request->'events') <> p_expected_event_count + 1
     or p_request->'events'->p_expected_event_count is distinct from p_events->0 then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  v_event := p_events->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or p_request->>'updatedAt' is null then
    raise exception 'RecruitOS privacy transition event is invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.privacy_request_events
    where tenant_id = p_tenant_id and event_id = (v_event->>'id')::uuid
  ) then
    return jsonb_build_object('saved', false, 'reason', 'event_conflict');
  end if;
  v_new_updated_at := (p_request->>'updatedAt')::timestamptz;
  if v_new_updated_at < v_current_updated_at or (v_event->>'at')::timestamptz <> v_new_updated_at then
    raise exception 'RecruitOS privacy transition chronology is invalid' using errcode = '22023';
  end if;

  update public.privacy_requests
  set request_type = p_request->>'requestType',
      requester_type = p_request->>'requesterType',
      subject_ref = p_request->>'subjectRef',
      requester_ref = p_request->>'requesterRef',
      status = p_request->>'status',
      verification_status = p_request->>'verificationStatus',
      due_at = nullif(p_request->>'dueAt', '')::timestamptz,
      updated_at = v_new_updated_at,
      payload = p_request
  where tenant_id = p_tenant_id and request_id = p_request_id;

  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, p_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return jsonb_build_object('saved', true, 'duplicate', false, 'request', p_request);
end;
$$;

revoke all on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_get_request(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) to service_role;
grant execute on function public.recruitos_privacy_get_request(uuid, uuid) to service_role;
grant execute on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) to service_role;
grant execute on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) to service_role;

     or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array' then
    raise exception 'RecruitOS privacy request payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_request->'events') <> 1 then
    raise exception 'RecruitOS privacy request must begin with exactly one received event' using errcode = '22023';
  end if;
  if (p_request->>'tenantId') is null or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or p_request->>'id' is null
     or p_request->>'status' is distinct from 'received'
     or p_request->>'verificationStatus' is distinct from 'pending'
     or p_request->>'requestType' is null
     or p_request->>'requestType' not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')
     or p_request->>'requesterType' is null
     or p_request->>'requesterType' not in ('data_subject', 'authorised_representative', 'agency_initiated') then
    raise exception 'RecruitOS privacy request scope or initial state is invalid' using errcode = '22023';
  end if;
  if coalesce(p_request->>'subjectRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or coalesce(p_request->>'requesterRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or p_request->>'subjectRef' ~ '^[0-9]{10,}$'
     or p_request->>'requesterRef' ~ '^[0-9]{10,}$' then
    raise exception 'RecruitOS privacy request references must be opaque identifiers' using errcode = '22023';
  end if;
  v_request_id := (p_request->>'id')::uuid;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;

  insert into public.privacy_requests (
    tenant_id, request_id, request_type, requester_type, subject_ref, requester_ref,
    status, verification_status, received_at, due_at, created_at, updated_at, payload
  ) values (
    p_tenant_id, v_request_id, p_request->>'requestType', p_request->>'requesterType',
    p_request->>'subjectRef', p_request->>'requesterRef', p_request->>'status',
    p_request->>'verificationStatus', (p_request->>'receivedAt')::timestamptz,
    nullif(p_request->>'dueAt', '')::timestamptz, (p_request->>'createdAt')::timestamptz,
    (p_request->>'updatedAt')::timestamptz, p_request
  ) on conflict (tenant_id, request_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    select payload into v_existing from public.privacy_requests
    where tenant_id = p_tenant_id and request_id = v_request_id;
    select count(*)::integer into v_event_count from public.privacy_request_events
    where tenant_id = p_tenant_id and request_id = v_request_id;
    if v_existing is not distinct from p_request and v_event_count = 1 then
      return v_existing;
    end if;
    raise exception 'RecruitOS privacy request ID already exists with different content' using errcode = '23505';
  end if;

  v_event := p_request->'events'->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'updatedAt')::timestamptz
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'createdAt')::timestamptz
     or p_request->>'createdBy' is distinct from v_event->>'actorId' then
    raise exception 'RecruitOS privacy request received event is invalid' using errcode = '22023';
  end if;
  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, v_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return p_request;
end;
$$;

create or replace function public.recruitos_privacy_get_request(
  p_tenant_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_payload jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null then
    raise exception 'RecruitOS privacy request lookup is invalid' using errcode = '22023';
  end if;
  select payload into v_payload
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id;
  return v_payload;
end;
$$;

create or replace function public.recruitos_privacy_list_requests(
  p_tenant_id uuid,
  p_status text,
  p_request_type text,
  p_limit integer,
  p_offset integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_total integer;
  v_items jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_limit not between 1 and 50 or p_offset not between 0 and 500000
     or (p_status is not null and p_status not in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled'))
     or (p_request_type is not null and p_request_type not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')) then
    raise exception 'RecruitOS privacy request list query is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.agencies where id = p_tenant_id) then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select count(*)::integer into v_total
  from public.privacy_requests
  where tenant_id = p_tenant_id
    and (p_status is null or status = p_status)
    and (p_request_type is null or request_type = p_request_type);
  select coalesce(jsonb_agg(item.payload order by item.updated_at desc, item.request_id), '[]'::jsonb)
  into v_items
  from (
    select payload, updated_at, request_id
    from public.privacy_requests
    where tenant_id = p_tenant_id
      and (p_status is null or status = p_status)
      and (p_request_type is null or request_type = p_request_type)
    order by updated_at desc, request_id
    limit p_limit offset p_offset
  ) item;
  return jsonb_build_object('items', v_items, 'total', v_total);
end;
$$;

create or replace function public.recruitos_privacy_transition_request(
  p_tenant_id uuid,
  p_request_id uuid,
  p_expected_updated_at timestamptz,
  p_expected_event_count integer,
  p_request jsonb,
  p_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_current_payload jsonb;
  v_current_updated_at timestamptz;
  v_current_event_count integer;
  v_stored_event_count integer;
  v_event jsonb;
  v_new_updated_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null or p_expected_updated_at is null
     or p_expected_event_count is null or p_expected_event_count < 1
     or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array'
     or jsonb_typeof(p_events) is distinct from 'array'
     or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or (p_request->>'id')::uuid is distinct from p_request_id then
    raise exception 'RecruitOS privacy transition payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) <> 1 then
    raise exception 'RecruitOS privacy transition must append exactly one event' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select payload, updated_at into v_current_payload, v_current_updated_at
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id
  for update;
  if not found then
    raise exception 'RecruitOS privacy request does not exist' using errcode = 'P0002';
  end if;

  select jsonb_array_length(v_current_payload->'events') into v_current_event_count;
  select count(*)::integer into v_stored_event_count
  from public.privacy_request_events
  where tenant_id = p_tenant_id and request_id = p_request_id;
  if v_current_event_count <> v_stored_event_count then
    raise exception 'RecruitOS privacy request event ledger is inconsistent' using errcode = '55000';
  end if;
  if v_current_payload = p_request then
    return jsonb_build_object('saved', true, 'duplicate', true, 'request', v_current_payload);
  end if;
  if v_current_event_count <> p_expected_event_count or v_stored_event_count <> p_expected_event_count
     or v_current_updated_at is distinct from p_expected_updated_at
     or jsonb_array_length(p_request->'events') <> p_expected_event_count + 1
     or p_request->'events'->p_expected_event_count is distinct from p_events->0 then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  v_event := p_events->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or p_request->>'updatedAt' is null then
    raise exception 'RecruitOS privacy transition event is invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.privacy_request_events
    where tenant_id = p_tenant_id and event_id = (v_event->>'id')::uuid
  ) then
    return jsonb_build_object('saved', false, 'reason', 'event_conflict');
  end if;
  v_new_updated_at := (p_request->>'updatedAt')::timestamptz;
  if v_new_updated_at < v_current_updated_at or (v_event->>'at')::timestamptz <> v_new_updated_at then
    raise exception 'RecruitOS privacy transition chronology is invalid' using errcode = '22023';
  end if;

  update public.privacy_requests
  set request_type = p_request->>'requestType',
      requester_type = p_request->>'requesterType',
      subject_ref = p_request->>'subjectRef',
      requester_ref = p_request->>'requesterRef',
      status = p_request->>'status',
      verification_status = p_request->>'verificationStatus',
      due_at = nullif(p_request->>'dueAt', '')::timestamptz,
      updated_at = v_new_updated_at,
      payload = p_request
  where tenant_id = p_tenant_id and request_id = p_request_id;

  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, p_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return jsonb_build_object('saved', true, 'duplicate', false, 'request', p_request);
end;
$$;

revoke all on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_get_request(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) to service_role;
grant execute on function public.recruitos_privacy_get_request(uuid, uuid) to service_role;
grant execute on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) to service_role;
grant execute on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) to service_role;
),
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64} check (request_type in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')),
  requester_type text not null check (requester_type in ('data_subject', 'authorised_representative', 'agency_initiated')),
  subject_ref text not null check (char_length(trim(subject_ref)) between 1 and 160),
  requester_ref text not null check (char_length(trim(requester_ref)) between 1 and 160),
  status text not null check (status in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled')),
  verification_status text not null check (verification_status in ('pending', 'verified', 'failed')),
  received_at timestamptz not null,
  due_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  primary key (tenant_id, request_id),
  check (updated_at >= created_at),
  check (due_at is null or due_at >= received_at),
  check (subject_ref ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$' and subject_ref !~ '^[0-9]{10,}$'),
  check (requester_ref ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$' and requester_ref !~ '^[0-9]{10,}$')
);

create index if not exists privacy_requests_status_updated_idx
  on public.privacy_requests (tenant_id, status, updated_at desc, request_id);
create index if not exists privacy_requests_type_status_due_idx
  on public.privacy_requests (tenant_id, request_type, status, due_at)
  where due_at is not null;

create table if not exists public.privacy_request_events (
  tenant_id uuid not null,
  request_id uuid not null,
  event_id uuid not null,
  event_type text not null check (char_length(trim(event_type)) between 1 and 80),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_role text,
  changed_fields text[] not null default '{}',
  reason_code text,
  evidence_ref text,
  completion_ref text,
  occurred_at timestamptz not null,
  event_payload jsonb not null check (jsonb_typeof(event_payload) = 'object'),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, request_id)
    references public.privacy_requests (tenant_id, request_id) on delete restrict
);

create index if not exists privacy_request_events_request_time_idx
  on public.privacy_request_events (tenant_id, request_id, occurred_at, event_id);

alter table public.privacy_requests enable row level security;
alter table public.privacy_request_events enable row level security;
revoke all on table public.privacy_requests from public, anon, authenticated, service_role;
revoke all on table public.privacy_request_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_privacy_request()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'RecruitOS privacy requests cannot be deleted' using errcode = '55000';
  end if;
  if new.tenant_id is distinct from old.tenant_id
     or new.request_id is distinct from old.request_id
     or new.request_type is distinct from old.request_type
     or new.requester_type is distinct from old.requester_type
     or new.subject_ref is distinct from old.subject_ref
     or new.requester_ref is distinct from old.requester_ref
     or new.received_at is distinct from old.received_at
     or new.created_at is distinct from old.created_at
     or new.payload->>'policyVersion' is distinct from old.payload->>'policyVersion'
     or new.payload->>'privacyNoticeVersion' is distinct from old.payload->>'privacyNoticeVersion'
     or new.payload->>'channel' is distinct from old.payload->>'channel'
     or new.payload->'requestedCategories' is distinct from old.payload->'requestedCategories'
     or new.payload->>'authorityEvidenceRef' is distinct from old.payload->>'authorityEvidenceRef'
     or new.payload->>'sourceReference' is distinct from old.payload->>'sourceReference'
     or new.payload->>'reasonCode' is distinct from old.payload->>'reasonCode'
     or new.payload->>'createdBy' is distinct from old.payload->>'createdBy'
     or new.payload->>'dueAt' is distinct from old.payload->>'dueAt' then
    raise exception 'RecruitOS privacy request identity and intake evidence are immutable' using errcode = '55000';
  end if;
  if new.updated_at < old.updated_at then
    raise exception 'RecruitOS privacy request events must be chronological' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists privacy_requests_identity_guard on public.privacy_requests;
create trigger privacy_requests_identity_guard
before update or delete on public.privacy_requests
for each row execute function public.recruitos_guard_privacy_request();

create or replace function public.recruitos_reject_privacy_event_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  raise exception 'RecruitOS privacy request events are append-only' using errcode = '55000';
end;
$$;

drop trigger if exists privacy_request_events_append_only on public.privacy_request_events;
create trigger privacy_request_events_append_only
before update or delete on public.privacy_request_events
for each row execute function public.recruitos_reject_privacy_event_mutation();

create or replace function public.recruitos_privacy_create_request(
  p_tenant_id uuid,
  p_request jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_request_id uuid;
  v_event jsonb;
  v_existing jsonb;
  v_event_count integer;
  v_rows integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array' then
    raise exception 'RecruitOS privacy request payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_request->'events') <> 1 then
    raise exception 'RecruitOS privacy request must begin with exactly one received event' using errcode = '22023';
  end if;
  if (p_request->>'tenantId') is null or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or p_request->>'id' is null
     or p_request->>'status' is distinct from 'received'
     or p_request->>'verificationStatus' is distinct from 'pending'
     or p_request->>'requestType' is null
     or p_request->>'requestType' not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')
     or p_request->>'requesterType' is null
     or p_request->>'requesterType' not in ('data_subject', 'authorised_representative', 'agency_initiated') then
    raise exception 'RecruitOS privacy request scope or initial state is invalid' using errcode = '22023';
  end if;
  if coalesce(p_request->>'subjectRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or coalesce(p_request->>'requesterRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or p_request->>'subjectRef' ~ '^[0-9]{10,}$'
     or p_request->>'requesterRef' ~ '^[0-9]{10,}$' then
    raise exception 'RecruitOS privacy request references must be opaque identifiers' using errcode = '22023';
  end if;
  v_request_id := (p_request->>'id')::uuid;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;

  insert into public.privacy_requests (
    tenant_id, request_id, request_type, requester_type, subject_ref, requester_ref,
    status, verification_status, received_at, due_at, created_at, updated_at, payload
  ) values (
    p_tenant_id, v_request_id, p_request->>'requestType', p_request->>'requesterType',
    p_request->>'subjectRef', p_request->>'requesterRef', p_request->>'status',
    p_request->>'verificationStatus', (p_request->>'receivedAt')::timestamptz,
    nullif(p_request->>'dueAt', '')::timestamptz, (p_request->>'createdAt')::timestamptz,
    (p_request->>'updatedAt')::timestamptz, p_request
  ) on conflict (tenant_id, request_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    select payload into v_existing from public.privacy_requests
    where tenant_id = p_tenant_id and request_id = v_request_id;
    select count(*)::integer into v_event_count from public.privacy_request_events
    where tenant_id = p_tenant_id and request_id = v_request_id;
    if v_existing is not distinct from p_request and v_event_count = 1 then
      return v_existing;
    end if;
    raise exception 'RecruitOS privacy request ID already exists with different content' using errcode = '23505';
  end if;

  v_event := p_request->'events'->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'updatedAt')::timestamptz
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'createdAt')::timestamptz
     or p_request->>'createdBy' is distinct from v_event->>'actorId' then
    raise exception 'RecruitOS privacy request received event is invalid' using errcode = '22023';
  end if;
  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, v_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return p_request;
end;
$$;

create or replace function public.recruitos_privacy_get_request(
  p_tenant_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_payload jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null then
    raise exception 'RecruitOS privacy request lookup is invalid' using errcode = '22023';
  end if;
  select payload into v_payload
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id;
  return v_payload;
end;
$$;

create or replace function public.recruitos_privacy_list_requests(
  p_tenant_id uuid,
  p_status text,
  p_request_type text,
  p_limit integer,
  p_offset integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_total integer;
  v_items jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_limit not between 1 and 50 or p_offset not between 0 and 500000
     or (p_status is not null and p_status not in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled'))
     or (p_request_type is not null and p_request_type not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')) then
    raise exception 'RecruitOS privacy request list query is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.agencies where id = p_tenant_id) then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select count(*)::integer into v_total
  from public.privacy_requests
  where tenant_id = p_tenant_id
    and (p_status is null or status = p_status)
    and (p_request_type is null or request_type = p_request_type);
  select coalesce(jsonb_agg(item.payload order by item.updated_at desc, item.request_id), '[]'::jsonb)
  into v_items
  from (
    select payload, updated_at, request_id
    from public.privacy_requests
    where tenant_id = p_tenant_id
      and (p_status is null or status = p_status)
      and (p_request_type is null or request_type = p_request_type)
    order by updated_at desc, request_id
    limit p_limit offset p_offset
  ) item;
  return jsonb_build_object('items', v_items, 'total', v_total);
end;
$$;

create or replace function public.recruitos_privacy_transition_request(
  p_tenant_id uuid,
  p_request_id uuid,
  p_expected_updated_at timestamptz,
  p_expected_event_count integer,
  p_request jsonb,
  p_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_current_payload jsonb;
  v_current_updated_at timestamptz;
  v_current_event_count integer;
  v_stored_event_count integer;
  v_event jsonb;
  v_new_updated_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null or p_expected_updated_at is null
     or p_expected_event_count is null or p_expected_event_count < 1
     or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array'
     or jsonb_typeof(p_events) is distinct from 'array'
     or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or (p_request->>'id')::uuid is distinct from p_request_id then
    raise exception 'RecruitOS privacy transition payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) <> 1 then
    raise exception 'RecruitOS privacy transition must append exactly one event' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select payload, updated_at into v_current_payload, v_current_updated_at
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id
  for update;
  if not found then
    raise exception 'RecruitOS privacy request does not exist' using errcode = 'P0002';
  end if;

  select jsonb_array_length(v_current_payload->'events') into v_current_event_count;
  select count(*)::integer into v_stored_event_count
  from public.privacy_request_events
  where tenant_id = p_tenant_id and request_id = p_request_id;
  if v_current_event_count <> v_stored_event_count then
    raise exception 'RecruitOS privacy request event ledger is inconsistent' using errcode = '55000';
  end if;
  if v_current_payload = p_request then
    return jsonb_build_object('saved', true, 'duplicate', true, 'request', v_current_payload);
  end if;
  if v_current_event_count <> p_expected_event_count or v_stored_event_count <> p_expected_event_count
     or v_current_updated_at is distinct from p_expected_updated_at
     or jsonb_array_length(p_request->'events') <> p_expected_event_count + 1
     or p_request->'events'->p_expected_event_count is distinct from p_events->0 then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  v_event := p_events->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or p_request->>'updatedAt' is null then
    raise exception 'RecruitOS privacy transition event is invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.privacy_request_events
    where tenant_id = p_tenant_id and event_id = (v_event->>'id')::uuid
  ) then
    return jsonb_build_object('saved', false, 'reason', 'event_conflict');
  end if;
  v_new_updated_at := (p_request->>'updatedAt')::timestamptz;
  if v_new_updated_at < v_current_updated_at or (v_event->>'at')::timestamptz <> v_new_updated_at then
    raise exception 'RecruitOS privacy transition chronology is invalid' using errcode = '22023';
  end if;

  update public.privacy_requests
  set request_type = p_request->>'requestType',
      requester_type = p_request->>'requesterType',
      subject_ref = p_request->>'subjectRef',
      requester_ref = p_request->>'requesterRef',
      status = p_request->>'status',
      verification_status = p_request->>'verificationStatus',
      due_at = nullif(p_request->>'dueAt', '')::timestamptz,
      updated_at = v_new_updated_at,
      payload = p_request
  where tenant_id = p_tenant_id and request_id = p_request_id;

  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, p_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return jsonb_build_object('saved', true, 'duplicate', false, 'request', p_request);
end;
$$;

revoke all on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_get_request(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) to service_role;
grant execute on function public.recruitos_privacy_get_request(uuid, uuid) to service_role;
grant execute on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) to service_role;
grant execute on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) to service_role;
),
  request_type text not null check (request_type in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')),
  requester_type text not null check (requester_type in ('data_subject', 'authorised_representative', 'agency_initiated')),
  subject_ref text not null check (char_length(trim(subject_ref)) between 1 and 160),
  requester_ref text not null check (char_length(trim(requester_ref)) between 1 and 160),
  status text not null check (status in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled')),
  verification_status text not null check (verification_status in ('pending', 'verified', 'failed')),
  received_at timestamptz not null,
  due_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  primary key (tenant_id, request_id),
  check (updated_at >= created_at),
  check (due_at is null or due_at >= received_at),
  check (subject_ref ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$' and subject_ref !~ '^[0-9]{10,}$'),
  check (requester_ref ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$' and requester_ref !~ '^[0-9]{10,}$')
);

create index if not exists privacy_requests_status_updated_idx
  on public.privacy_requests (tenant_id, status, updated_at desc, request_id);
create index if not exists privacy_requests_type_status_due_idx
  on public.privacy_requests (tenant_id, request_type, status, due_at)
  where due_at is not null;

create table if not exists public.privacy_request_events (
  tenant_id uuid not null,
  request_id uuid not null,
  event_id uuid not null,
  event_type text not null check (char_length(trim(event_type)) between 1 and 80),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_role text,
  changed_fields text[] not null default '{}',
  reason_code text,
  evidence_ref text,
  completion_ref text,
  occurred_at timestamptz not null,
  event_payload jsonb not null check (jsonb_typeof(event_payload) = 'object'),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, request_id)
    references public.privacy_requests (tenant_id, request_id) on delete restrict
);

create index if not exists privacy_request_events_request_time_idx
  on public.privacy_request_events (tenant_id, request_id, occurred_at, event_id);

alter table public.privacy_requests enable row level security;
alter table public.privacy_request_events enable row level security;
revoke all on table public.privacy_requests from public, anon, authenticated, service_role;
revoke all on table public.privacy_request_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_privacy_request()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'RecruitOS privacy requests cannot be deleted' using errcode = '55000';
  end if;
  if new.tenant_id is distinct from old.tenant_id
     or new.request_id is distinct from old.request_id
     or new.request_type is distinct from old.request_type
     or new.requester_type is distinct from old.requester_type
     or new.subject_ref is distinct from old.subject_ref
     or new.requester_ref is distinct from old.requester_ref
     or new.received_at is distinct from old.received_at
     or new.created_at is distinct from old.created_at
     or new.payload->>'policyVersion' is distinct from old.payload->>'policyVersion'
     or new.payload->>'privacyNoticeVersion' is distinct from old.payload->>'privacyNoticeVersion'
     or new.payload->>'channel' is distinct from old.payload->>'channel'
     or new.payload->'requestedCategories' is distinct from old.payload->'requestedCategories'
     or new.payload->>'authorityEvidenceRef' is distinct from old.payload->>'authorityEvidenceRef'
     or new.payload->>'sourceReference' is distinct from old.payload->>'sourceReference'
     or new.payload->>'reasonCode' is distinct from old.payload->>'reasonCode'
     or new.payload->>'createdBy' is distinct from old.payload->>'createdBy'
     or new.payload->>'dueAt' is distinct from old.payload->>'dueAt' then
    raise exception 'RecruitOS privacy request identity and intake evidence are immutable' using errcode = '55000';
  end if;
  if new.updated_at < old.updated_at then
    raise exception 'RecruitOS privacy request events must be chronological' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists privacy_requests_identity_guard on public.privacy_requests;
create trigger privacy_requests_identity_guard
before update or delete on public.privacy_requests
for each row execute function public.recruitos_guard_privacy_request();

create or replace function public.recruitos_reject_privacy_event_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  raise exception 'RecruitOS privacy request events are append-only' using errcode = '55000';
end;
$$;

drop trigger if exists privacy_request_events_append_only on public.privacy_request_events;
create trigger privacy_request_events_append_only
before update or delete on public.privacy_request_events
for each row execute function public.recruitos_reject_privacy_event_mutation();

create or replace function public.recruitos_privacy_create_request(
  p_tenant_id uuid,
  p_request jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_request_id uuid;
  v_event jsonb;
  v_existing jsonb;
  v_event_count integer;
  v_rows integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array' then
    raise exception 'RecruitOS privacy request payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_request->'events') <> 1 then
    raise exception 'RecruitOS privacy request must begin with exactly one received event' using errcode = '22023';
  end if;
  if (p_request->>'tenantId') is null or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or p_request->>'id' is null
     or p_request->>'status' is distinct from 'received'
     or p_request->>'verificationStatus' is distinct from 'pending'
     or p_request->>'requestType' is null
     or p_request->>'requestType' not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')
     or p_request->>'requesterType' is null
     or p_request->>'requesterType' not in ('data_subject', 'authorised_representative', 'agency_initiated') then
    raise exception 'RecruitOS privacy request scope or initial state is invalid' using errcode = '22023';
  end if;
  if coalesce(p_request->>'subjectRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or coalesce(p_request->>'requesterRef', '') !~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
     or p_request->>'subjectRef' ~ '^[0-9]{10,}$'
     or p_request->>'requesterRef' ~ '^[0-9]{10,}$' then
    raise exception 'RecruitOS privacy request references must be opaque identifiers' using errcode = '22023';
  end if;
  v_request_id := (p_request->>'id')::uuid;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;

  insert into public.privacy_requests (
    tenant_id, request_id, request_type, requester_type, subject_ref, requester_ref,
    status, verification_status, received_at, due_at, created_at, updated_at, payload
  ) values (
    p_tenant_id, v_request_id, p_request->>'requestType', p_request->>'requesterType',
    p_request->>'subjectRef', p_request->>'requesterRef', p_request->>'status',
    p_request->>'verificationStatus', (p_request->>'receivedAt')::timestamptz,
    nullif(p_request->>'dueAt', '')::timestamptz, (p_request->>'createdAt')::timestamptz,
    (p_request->>'updatedAt')::timestamptz, p_request
  ) on conflict (tenant_id, request_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    select payload into v_existing from public.privacy_requests
    where tenant_id = p_tenant_id and request_id = v_request_id;
    select count(*)::integer into v_event_count from public.privacy_request_events
    where tenant_id = p_tenant_id and request_id = v_request_id;
    if v_existing is not distinct from p_request and v_event_count = 1 then
      return v_existing;
    end if;
    raise exception 'RecruitOS privacy request ID already exists with different content' using errcode = '23505';
  end if;

  v_event := p_request->'events'->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'updatedAt')::timestamptz
     or (v_event->>'at')::timestamptz is distinct from (p_request->>'createdAt')::timestamptz
     or p_request->>'createdBy' is distinct from v_event->>'actorId' then
    raise exception 'RecruitOS privacy request received event is invalid' using errcode = '22023';
  end if;
  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, v_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return p_request;
end;
$$;

create or replace function public.recruitos_privacy_get_request(
  p_tenant_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_payload jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null then
    raise exception 'RecruitOS privacy request lookup is invalid' using errcode = '22023';
  end if;
  select payload into v_payload
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id;
  return v_payload;
end;
$$;

create or replace function public.recruitos_privacy_list_requests(
  p_tenant_id uuid,
  p_status text,
  p_request_type text,
  p_limit integer,
  p_offset integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_total integer;
  v_items jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_limit not between 1 and 50 or p_offset not between 0 and 500000
     or (p_status is not null and p_status not in ('received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled'))
     or (p_request_type is not null and p_request_type not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')) then
    raise exception 'RecruitOS privacy request list query is invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.agencies where id = p_tenant_id) then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select count(*)::integer into v_total
  from public.privacy_requests
  where tenant_id = p_tenant_id
    and (p_status is null or status = p_status)
    and (p_request_type is null or request_type = p_request_type);
  select coalesce(jsonb_agg(item.payload order by item.updated_at desc, item.request_id), '[]'::jsonb)
  into v_items
  from (
    select payload, updated_at, request_id
    from public.privacy_requests
    where tenant_id = p_tenant_id
      and (p_status is null or status = p_status)
      and (p_request_type is null or request_type = p_request_type)
    order by updated_at desc, request_id
    limit p_limit offset p_offset
  ) item;
  return jsonb_build_object('items', v_items, 'total', v_total);
end;
$$;

create or replace function public.recruitos_privacy_transition_request(
  p_tenant_id uuid,
  p_request_id uuid,
  p_expected_updated_at timestamptz,
  p_expected_event_count integer,
  p_request jsonb,
  p_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_current_payload jsonb;
  v_current_updated_at timestamptz;
  v_current_event_count integer;
  v_stored_event_count integer;
  v_event jsonb;
  v_new_updated_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS privacy request RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_request_id is null or p_expected_updated_at is null
     or p_expected_event_count is null or p_expected_event_count < 1
     or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request->'events') is distinct from 'array'
     or jsonb_typeof(p_events) is distinct from 'array'
     or (p_request->>'tenantId')::uuid is distinct from p_tenant_id
     or (p_request->>'id')::uuid is distinct from p_request_id then
    raise exception 'RecruitOS privacy transition payload is invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) <> 1 then
    raise exception 'RecruitOS privacy transition must append exactly one event' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant does not exist' using errcode = 'P0002';
  end if;
  select payload, updated_at into v_current_payload, v_current_updated_at
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id
  for update;
  if not found then
    raise exception 'RecruitOS privacy request does not exist' using errcode = 'P0002';
  end if;

  select jsonb_array_length(v_current_payload->'events') into v_current_event_count;
  select count(*)::integer into v_stored_event_count
  from public.privacy_request_events
  where tenant_id = p_tenant_id and request_id = p_request_id;
  if v_current_event_count <> v_stored_event_count then
    raise exception 'RecruitOS privacy request event ledger is inconsistent' using errcode = '55000';
  end if;
  if v_current_payload = p_request then
    return jsonb_build_object('saved', true, 'duplicate', true, 'request', v_current_payload);
  end if;
  if v_current_event_count <> p_expected_event_count or v_stored_event_count <> p_expected_event_count
     or v_current_updated_at is distinct from p_expected_updated_at
     or jsonb_array_length(p_request->'events') <> p_expected_event_count + 1
     or p_request->'events'->p_expected_event_count is distinct from p_events->0 then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  v_event := p_events->0;
  if jsonb_typeof(v_event) is distinct from 'object'
     or v_event->>'id' is null or v_event->>'type' is null
     or v_event->>'actorId' is null or v_event->>'at' is null
     or p_request->>'updatedAt' is null then
    raise exception 'RecruitOS privacy transition event is invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.privacy_request_events
    where tenant_id = p_tenant_id and event_id = (v_event->>'id')::uuid
  ) then
    return jsonb_build_object('saved', false, 'reason', 'event_conflict');
  end if;
  v_new_updated_at := (p_request->>'updatedAt')::timestamptz;
  if v_new_updated_at < v_current_updated_at or (v_event->>'at')::timestamptz <> v_new_updated_at then
    raise exception 'RecruitOS privacy transition chronology is invalid' using errcode = '22023';
  end if;

  update public.privacy_requests
  set request_type = p_request->>'requestType',
      requester_type = p_request->>'requesterType',
      subject_ref = p_request->>'subjectRef',
      requester_ref = p_request->>'requesterRef',
      status = p_request->>'status',
      verification_status = p_request->>'verificationStatus',
      due_at = nullif(p_request->>'dueAt', '')::timestamptz,
      updated_at = v_new_updated_at,
      payload = p_request
  where tenant_id = p_tenant_id and request_id = p_request_id;

  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    changed_fields, reason_code, evidence_ref, completion_ref, occurred_at, event_payload
  ) values (
    p_tenant_id, p_request_id, (v_event->>'id')::uuid, v_event->>'type',
    v_event->>'actorId', nullif(v_event->>'actorRole', ''),
    array(select jsonb_array_elements_text(v_event->'changedFields')),
    nullif(v_event->>'reasonCode', ''), nullif(v_event->>'evidenceRef', ''),
    nullif(v_event->>'completionRef', ''), (v_event->>'at')::timestamptz, v_event
  );
  return jsonb_build_object('saved', true, 'duplicate', false, 'request', p_request);
end;
$$;

revoke all on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_get_request(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_privacy_create_request(uuid, text, text, jsonb) to service_role;
grant execute on function public.recruitos_privacy_get_request(uuid, uuid) to service_role;
grant execute on function public.recruitos_privacy_list_requests(uuid, text, text, integer, integer) to service_role;
grant execute on function public.recruitos_privacy_transition_request(uuid, uuid, timestamptz, integer, jsonb, jsonb) to service_role;
