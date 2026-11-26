-- Tenant-scoped durable privacy requests and append-only request evidence.
-- This migration is intentionally not applied by this repository change.
-- Subject/requester values are opaque record references, never contact details or CV content.

create or replace function public.recruitos_privacy_ref_valid(p_value text, p_max integer default 160)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select p_value is not null
    and char_length(trim(p_value)) between 1 and p_max
    and trim(p_value) ~ '^[A-Za-z0-9][A-Za-z0-9:._/-]*$'
    and position('@' in trim(p_value)) = 0
    and trim(p_value) !~ '^[0-9]{10,}$';
$$;

create table if not exists public.privacy_requests (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  request_id text not null check (public.recruitos_privacy_ref_valid(request_id, 160)),
  request_type text not null check (request_type in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')),
  status text not null check (status in ('received', 'awaiting_clarification', 'in_review', 'approved', 'rejected', 'cancelled', 'fulfilled')),
  verification_status text not null check (verification_status in ('pending', 'verified', 'failed')),
  subject_ref text not null check (public.recruitos_privacy_ref_valid(subject_ref, 160)),
  requester_ref text not null check (public.recruitos_privacy_ref_valid(requester_ref, 160)),
  requested_categories text[] not null,
  received_at timestamptz not null,
  due_at timestamptz,
  updated_at timestamptz not null,
  version bigint not null default 1 check (version > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  primary key (tenant_id, request_id),
  check (cardinality(requested_categories) between 1 and 9),
  check (requested_categories <@ array[
    'profile', 'resume', 'applications', 'interviews', 'communications',
    'consent_records', 'documents', 'financial_references', 'audit_metadata'
  ]::text[]),
  check (due_at is null or due_at >= received_at),
  check (updated_at >= received_at)
);

create index if not exists privacy_requests_tenant_status_received_idx
  on public.privacy_requests (tenant_id, status, received_at desc);
create index if not exists privacy_requests_tenant_subject_idx
  on public.privacy_requests (tenant_id, subject_ref, received_at desc);

create table if not exists public.privacy_request_events (
  tenant_id uuid not null,
  request_id text not null,
  event_id uuid not null,
  event_type text not null check (event_type in (
    'request_received', 'identity_verified', 'identity_verification_failed',
    'review_started', 'clarification_requested', 'request_approved',
    'request_rejected', 'request_cancelled', 'legal_hold_placed',
    'legal_hold_released', 'request_fulfilled'
  )),
  actor_id text not null check (public.recruitos_privacy_ref_valid(actor_id, 160)),
  actor_role text check (actor_role is null or public.recruitos_privacy_ref_valid(actor_role, 80)),
  occurred_at timestamptz not null,
  changed_fields text[] not null check (cardinality(changed_fields) between 1 and 12),
  reason_code text,
  evidence_ref text check (evidence_ref is null or public.recruitos_privacy_ref_valid(evidence_ref, 160)),
  completion_ref text check (completion_ref is null or public.recruitos_privacy_ref_valid(completion_ref, 160)),
  created_at timestamptz not null default now(),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, request_id)
    references public.privacy_requests(tenant_id, request_id) on delete restrict,
  check (reason_code is null or reason_code in (
    'missing_scope', 'identity_evidence', 'authority_evidence', 'ambiguous_request',
    'other', 'identity_not_verified', 'authority_not_verified', 'out_of_scope',
    'duplicate', 'no_longer_required', 'retention_expired', 'consent_withdrawn',
    'statutory_accounting', 'contractual_obligation', 'legal_claim', 'security_audit',
    'other_approved', 'minimise_personal_data', 'pseudonymise_identifier',
    'retain_non_personal_transaction', 'requester_cancelled', 'superseded',
    'legal_hold_required', 'hold_released', 'policy_review', 'agency_initiated'
  ))
);

create index if not exists privacy_request_events_tenant_request_time_idx
  on public.privacy_request_events (tenant_id, request_id, occurred_at, event_id);

alter table public.privacy_requests enable row level security;
alter table public.privacy_request_events enable row level security;
revoke all on table public.privacy_requests from public, anon, authenticated, service_role;
revoke all on table public.privacy_request_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_reject_privacy_request_event_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'RecruitOS privacy request events are append-only' using errcode = '55000';
end;
$$;

drop trigger if exists privacy_request_events_append_only on public.privacy_request_events;
create trigger privacy_request_events_append_only
before update or delete on public.privacy_request_events
for each row execute function public.recruitos_reject_privacy_request_event_mutation();

create or replace function public.recruitos_create_privacy_request(
  p_tenant_id uuid,
  p_request jsonb,
  p_event jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request_id text;
  v_event_id uuid;
  v_categories text[];
  v_existing public.privacy_requests%rowtype;
  v_existing_event public.privacy_request_events%rowtype;
  v_actor_id text;
  v_actor_role text;
  v_at timestamptz;
  v_changed text[];
begin
  if p_tenant_id is null
     or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_event) is distinct from 'object'
     or jsonb_typeof(p_request->'requestedCategories') is distinct from 'array'
     or jsonb_typeof(p_event->'changedFields') is distinct from 'array' then
    raise exception 'RecruitOS privacy request payload is invalid' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_object_keys(p_request) as k(key)
    where key not in (
      'id', 'tenantId', 'subjectRef', 'requesterRef', 'requesterType',
      'authorityEvidenceRef', 'requestType', 'channel', 'requestedCategories',
      'policyVersion', 'privacyNoticeVersion', 'sourceReference', 'reasonCode',
      'status', 'verificationStatus', 'receivedAt', 'dueAt', 'identityVerifiedAt',
      'identityVerifiedBy', 'verificationMethod', 'legalHold', 'erasurePlanRef',
      'erasurePlanApprovedAt', 'erasurePlanApprovedBy', 'fulfilledAt',
      'fulfilledBy', 'completionRef', 'fulfilmentAction', 'deliveryMode',
      'createdBy', 'createdAt', 'updatedAt'
    )
  ) then
    raise exception 'RecruitOS privacy request contains unsupported fields' using errcode = '22023';
  end if;

  v_request_id := p_request->>'id';
  v_actor_id := p_event->>'actorId';
  v_actor_role := nullif(p_event->>'actorRole', '');
  v_at := nullif(p_event->>'at', '')::timestamptz;
  v_changed := array(select jsonb_array_elements_text(p_event->'changedFields'));
  v_categories := array(select jsonb_array_elements_text(p_request->'requestedCategories'));

  if p_request->>'tenantId' is distinct from p_tenant_id::text
     or not public.recruitos_privacy_ref_valid(v_request_id, 160)
     or not public.recruitos_privacy_ref_valid(p_request->>'subjectRef', 160)
     or not public.recruitos_privacy_ref_valid(p_request->>'requesterRef', 160)
     or not public.recruitos_privacy_ref_valid(p_request->>'createdBy', 160)
     or v_actor_id is distinct from p_request->>'createdBy'
     or not public.recruitos_privacy_ref_valid(v_actor_id, 160)
     or (v_actor_role is not null and not public.recruitos_privacy_ref_valid(v_actor_role, 80))
     or p_request->>'requesterType' is null
     or p_request->>'requesterType' not in ('data_subject', 'authorised_representative', 'agency_initiated')
     or p_request->>'requestType' is null
     or p_request->>'requestType' not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')
     or p_request->>'channel' is null
     or p_request->>'channel' not in ('portal', 'email', 'phone', 'written', 'other')
     or p_request->>'status' is distinct from 'received'
     or p_request->>'verificationStatus' is distinct from 'pending'
     or coalesce(jsonb_typeof(p_request->'legalHold'), 'null') <> 'null'
     or p_request->>'receivedAt' is null
     or p_request->>'createdAt' is distinct from p_request->>'receivedAt'
     or p_request->>'updatedAt' is distinct from p_request->>'receivedAt'
     or p_request->>'identityVerifiedAt' is not null
     or p_request->>'identityVerifiedBy' is not null
     or p_request->>'fulfilledAt' is not null
     or p_request->>'fulfilledBy' is not null
     or p_request->>'completionRef' is not null
     or p_request->>'erasurePlanRef' is not null
     or cardinality(v_categories) not between 1 and 9
     or cardinality(v_categories) <> (select count(distinct c) from unnest(v_categories) as x(c))
     or not (v_categories <@ array[
       'profile', 'resume', 'applications', 'interviews', 'communications',
       'consent_records', 'documents', 'financial_references', 'audit_metadata'
     ]::text[])
     or not public.recruitos_privacy_ref_valid(p_request->>'policyVersion', 80)
     or not public.recruitos_privacy_ref_valid(p_request->>'privacyNoticeVersion', 80)
     or (p_request->>'requesterType' = 'authorised_representative'
       and not public.recruitos_privacy_ref_valid(p_request->>'authorityEvidenceRef', 160))
     or (p_request->>'sourceReference' is not null and not public.recruitos_privacy_ref_valid(p_request->>'sourceReference', 160))
     or (p_request->>'reasonCode' is not null and p_request->>'reasonCode' not in (
       'missing_scope', 'identity_evidence', 'authority_evidence', 'ambiguous_request',
       'other', 'identity_not_verified', 'authority_not_verified', 'out_of_scope',
       'duplicate', 'no_longer_required', 'retention_expired', 'consent_withdrawn',
       'statutory_accounting', 'contractual_obligation', 'legal_claim', 'security_audit',
       'other_approved', 'minimise_personal_data', 'pseudonymise_identifier',
       'retain_non_personal_transaction', 'requester_cancelled', 'superseded',
       'legal_hold_required', 'hold_released', 'policy_review', 'agency_initiated'
     ))
     or (p_request->>'dueAt' is not null and (p_request->>'dueAt')::timestamptz < (p_request->>'receivedAt')::timestamptz)
     or p_event->>'type' is distinct from 'request_received'
     or p_event->>'at' is distinct from p_request->>'receivedAt'
     or v_at is null
     or cardinality(v_changed) < 2
     or not ('status' = any(v_changed))
     or not ('verificationStatus' = any(v_changed))
     or exists (select 1 from unnest(v_changed) as x(f) where f not in ('status', 'verificationStatus'))
     or cardinality(v_changed) <> (select count(distinct f) from unnest(v_changed) as x(f))
     or coalesce(p_event->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     or p_event->>'reasonCode' is distinct from p_request->>'reasonCode' then
    raise exception 'RecruitOS initial privacy request or event metadata is invalid' using errcode = '22023';
  end if;

  v_event_id := (p_event->>'id')::uuid;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant was not found' using errcode = 'P0002';
  end if;

  select * into v_existing
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = v_request_id
  for update;
  if found then
    select * into v_existing_event
    from public.privacy_request_events
    where tenant_id = p_tenant_id and event_id = v_event_id;
    if (v_existing.payload - array[
         'status', 'verificationStatus', 'identityVerifiedAt', 'identityVerifiedBy',
         'verificationMethod', 'legalHold', 'erasurePlanRef', 'erasurePlanApprovedAt',
         'erasurePlanApprovedBy', 'fulfilledAt', 'fulfilledBy', 'completionRef',
         'fulfilmentAction', 'deliveryMode', 'updatedAt'
       ]::text[]) = (p_request - array[
         'status', 'verificationStatus', 'identityVerifiedAt', 'identityVerifiedBy',
         'verificationMethod', 'legalHold', 'erasurePlanRef', 'erasurePlanApprovedAt',
         'erasurePlanApprovedBy', 'fulfilledAt', 'fulfilledBy', 'completionRef',
         'fulfilmentAction', 'deliveryMode', 'updatedAt'
       ]::text[])
       and v_existing_event.request_id = v_request_id
       and v_existing_event.event_type = 'request_received'
       and v_existing_event.actor_id = v_actor_id
       and v_existing_event.actor_role is not distinct from v_actor_role
       and v_existing_event.occurred_at = v_at
       and v_existing_event.changed_fields = v_changed
       and v_existing_event.reason_code is not distinct from nullif(p_event->>'reasonCode', '')
       and v_existing_event.evidence_ref is not distinct from nullif(p_event->>'evidenceRef', '')
       and v_existing_event.completion_ref is not distinct from nullif(p_event->>'completionRef', '') then
      return jsonb_build_object('saved', true, 'duplicate', true, 'requestId', v_request_id, 'version', v_existing.version);
    end if;
    raise exception 'RecruitOS privacy request ID already exists with different content' using errcode = '23505';
  end if;

  insert into public.privacy_requests (
    tenant_id, request_id, request_type, status, verification_status,
    subject_ref, requester_ref, requested_categories, received_at, due_at,
    updated_at, version, payload
  ) values (
    p_tenant_id, v_request_id, p_request->>'requestType', 'received', 'pending',
    p_request->>'subjectRef', p_request->>'requesterRef', v_categories,
    (p_request->>'receivedAt')::timestamptz,
    nullif(p_request->>'dueAt', '')::timestamptz,
    (p_request->>'updatedAt')::timestamptz, 1, p_request - 'events'
  );

  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    occurred_at, changed_fields, reason_code
  ) values (
    p_tenant_id, v_request_id, v_event_id, 'request_received', v_actor_id, v_actor_role,
    v_at, v_changed, nullif(p_event->>'reasonCode', '')
  );

  return jsonb_build_object('saved', true, 'duplicate', false, 'requestId', v_request_id, 'version', 1);
end;
$$;

create or replace function public.recruitos_transition_privacy_request(
  p_tenant_id uuid,
  p_request_id text,
  p_expected_version bigint,
  p_request jsonb,
  p_event jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_current public.privacy_requests%rowtype;
  v_existing_event public.privacy_request_events%rowtype;
  v_event_id uuid;
  v_event_type text;
  v_actor_id text;
  v_actor_role text;
  v_at timestamptz;
  v_changed text[];
  v_old_status text;
  v_new_status text;
  v_old_verification text;
  v_new_verification text;
  v_old_hold boolean;
  v_new_hold boolean;
  v_allowed boolean := false;
  v_mutable_fields text[] := array[
    'status', 'verificationStatus', 'identityVerifiedAt', 'identityVerifiedBy',
    'verificationMethod', 'legalHold', 'erasurePlanRef', 'erasurePlanApprovedAt',
    'erasurePlanApprovedBy', 'fulfilledAt', 'fulfilledBy', 'completionRef',
    'fulfilmentAction', 'deliveryMode'
  ];
begin
  if p_tenant_id is null or p_expected_version is null or p_expected_version < 1
     or not public.recruitos_privacy_ref_valid(p_request_id, 160)
     or jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_event) is distinct from 'object'
     or jsonb_typeof(p_event->'changedFields') is distinct from 'array' then
    raise exception 'RecruitOS privacy transition payload is invalid' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_object_keys(p_request) as k(key)
    where key not in (
      'id', 'tenantId', 'subjectRef', 'requesterRef', 'requesterType',
      'authorityEvidenceRef', 'requestType', 'channel', 'requestedCategories',
      'policyVersion', 'privacyNoticeVersion', 'sourceReference', 'reasonCode',
      'status', 'verificationStatus', 'receivedAt', 'dueAt', 'identityVerifiedAt',
      'identityVerifiedBy', 'verificationMethod', 'legalHold', 'erasurePlanRef',
      'erasurePlanApprovedAt', 'erasurePlanApprovedBy', 'fulfilledAt',
      'fulfilledBy', 'completionRef', 'fulfilmentAction', 'deliveryMode',
      'createdBy', 'createdAt', 'updatedAt'
    )
  ) then
    raise exception 'RecruitOS privacy transition contains unsupported fields' using errcode = '22023';
  end if;

  if p_request->>'id' is distinct from p_request_id
     or p_request->>'tenantId' is distinct from p_tenant_id::text
     or coalesce(p_event->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'RecruitOS privacy transition identity is invalid' using errcode = '22023';
  end if;

  v_event_id := (p_event->>'id')::uuid;
  v_event_type := p_event->>'type';
  v_actor_id := p_event->>'actorId';
  v_actor_role := nullif(p_event->>'actorRole', '');
  v_at := nullif(p_event->>'at', '')::timestamptz;
  v_changed := array(select jsonb_array_elements_text(p_event->'changedFields'));

  if v_event_type is null or v_event_type not in (
    'identity_verified', 'identity_verification_failed', 'review_started',
    'clarification_requested', 'request_approved', 'request_rejected',
    'request_cancelled', 'legal_hold_placed', 'legal_hold_released', 'request_fulfilled'
  ) or v_at is null
     or not public.recruitos_privacy_ref_valid(v_actor_id, 160)
     or (v_actor_role is not null and not public.recruitos_privacy_ref_valid(v_actor_role, 80))
     or cardinality(v_changed) < 1 or cardinality(v_changed) > 12
     or cardinality(v_changed) <> (select count(distinct f) from unnest(v_changed) as x(f))
     or exists (select 1 from unnest(v_changed) as x(f) where f not in (
       'status', 'verificationStatus', 'identityVerifiedAt', 'identityVerifiedBy',
       'verificationMethod', 'legalHold', 'erasurePlanRef', 'erasurePlanApprovedAt',
       'erasurePlanApprovedBy', 'fulfilledAt', 'fulfilledBy', 'completionRef',
       'fulfilmentAction', 'deliveryMode'
     ))
     or (p_event->>'reasonCode' is not null and p_event->>'reasonCode' not in (
       'missing_scope', 'identity_evidence', 'authority_evidence', 'ambiguous_request',
       'other', 'identity_not_verified', 'authority_not_verified', 'out_of_scope',
       'duplicate', 'no_longer_required', 'retention_expired', 'consent_withdrawn',
       'statutory_accounting', 'contractual_obligation', 'legal_claim', 'security_audit',
       'other_approved', 'minimise_personal_data', 'pseudonymise_identifier',
       'retain_non_personal_transaction', 'requester_cancelled', 'superseded',
       'legal_hold_required', 'hold_released', 'policy_review', 'agency_initiated'
     ))
     or (p_event->>'evidenceRef' is not null and not public.recruitos_privacy_ref_valid(p_event->>'evidenceRef', 160))
     or (p_event->>'completionRef' is not null and not public.recruitos_privacy_ref_valid(p_event->>'completionRef', 160))
     or p_request->>'updatedAt' is distinct from p_event->>'at' then
    raise exception 'RecruitOS privacy event metadata is invalid' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS privacy request tenant was not found' using errcode = 'P0002';
  end if;

  select * into v_current
  from public.privacy_requests
  where tenant_id = p_tenant_id and request_id = p_request_id
  for update;
  if not found then
    raise exception 'RecruitOS privacy request was not found' using errcode = 'P0002';
  end if;

  select * into v_existing_event
  from public.privacy_request_events
  where tenant_id = p_tenant_id and event_id = v_event_id;
  if found then
    if v_existing_event.request_id = p_request_id
       and v_existing_event.event_type = v_event_type
       and v_existing_event.actor_id = v_actor_id
       and v_existing_event.actor_role is not distinct from v_actor_role
       and v_existing_event.occurred_at = v_at
       and v_existing_event.changed_fields = v_changed
       and v_existing_event.reason_code is not distinct from nullif(p_event->>'reasonCode', '')
       and v_existing_event.evidence_ref is not distinct from nullif(p_event->>'evidenceRef', '')
       and v_existing_event.completion_ref is not distinct from nullif(p_event->>'completionRef', '') then
      return jsonb_build_object('saved', true, 'duplicate', true, 'requestId', p_request_id, 'version', v_current.version);
    end if;
    raise exception 'RecruitOS privacy event ID collision' using errcode = '23505';
  end if;

  if v_current.version <> p_expected_version then
    return jsonb_build_object('saved', false, 'reason', 'conflict', 'version', v_current.version);
  end if;

  if (p_request - array[
      'status', 'verificationStatus', 'identityVerifiedAt', 'identityVerifiedBy',
      'verificationMethod', 'legalHold', 'erasurePlanRef', 'erasurePlanApprovedAt',
      'erasurePlanApprovedBy', 'fulfilledAt', 'fulfilledBy', 'completionRef',
      'fulfilmentAction', 'deliveryMode', 'updatedAt'
    ]::text[]) is distinct from
     (v_current.payload - array[
      'status', 'verificationStatus', 'identityVerifiedAt', 'identityVerifiedBy',
      'verificationMethod', 'legalHold', 'erasurePlanRef', 'erasurePlanApprovedAt',
      'erasurePlanApprovedBy', 'fulfilledAt', 'fulfilledBy', 'completionRef',
      'fulfilmentAction', 'deliveryMode', 'updatedAt'
    ]::text[]) then
    raise exception 'RecruitOS privacy request identity and scope are immutable' using errcode = '22023';
  end if;

  if not public.recruitos_privacy_ref_valid(p_request->>'subjectRef', 160)
     or not public.recruitos_privacy_ref_valid(p_request->>'requesterRef', 160)
     or p_request->>'requestType' not in ('access', 'correction', 'erasure', 'consent_withdrawal', 'grievance')
     or p_request->>'status' not in ('received', 'awaiting_clarification', 'in_review', 'approved', 'rejected', 'cancelled', 'fulfilled')
     or p_request->>'verificationStatus' not in ('pending', 'verified', 'failed')
     or not public.recruitos_privacy_ref_valid(v_actor_id, 160)
     or (p_request->>'updatedAt')::timestamptz < v_current.updated_at then
    raise exception 'RecruitOS privacy request state is invalid' using errcode = '22023';
  end if;

  if exists (
    select 1 from unnest(v_mutable_fields) as f(field)
    where (p_request->field) is distinct from (v_current.payload->field)
      and not (field = any(v_changed))
  ) or exists (
    select 1 from unnest(v_changed) as f(field)
    where (p_request->field) is not distinct from (v_current.payload->field)
  ) then
    raise exception 'RecruitOS privacy event changed_fields do not match the state delta' using errcode = '22023';
  end if;

  if v_event_type in ('legal_hold_placed', 'legal_hold_released')
     and jsonb_typeof(p_request->'legalHold') is distinct from 'object' then
    raise exception 'RecruitOS legal hold payload must be an object' using errcode = '22023';
  end if;

  if v_event_type <> 'identity_verified' and (
       p_request->'identityVerifiedAt' is distinct from v_current.payload->'identityVerifiedAt'
       or p_request->'identityVerifiedBy' is distinct from v_current.payload->'identityVerifiedBy'
       or p_request->'verificationMethod' is distinct from v_current.payload->'verificationMethod'
     ) then
    raise exception 'RecruitOS identity evidence can only change in an identity verification event' using errcode = '55000';
  end if;
  if v_event_type not in ('legal_hold_placed', 'legal_hold_released')
     and p_request->'legalHold' is distinct from v_current.payload->'legalHold' then
    raise exception 'RecruitOS legal hold can only change in a legal hold event' using errcode = '55000';
  end if;
  if v_event_type <> 'request_fulfilled' and (
       p_request->'fulfilledAt' is distinct from v_current.payload->'fulfilledAt'
       or p_request->'fulfilledBy' is distinct from v_current.payload->'fulfilledBy'
       or p_request->'completionRef' is distinct from v_current.payload->'completionRef'
       or p_request->'fulfilmentAction' is distinct from v_current.payload->'fulfilmentAction'
       or p_request->'deliveryMode' is distinct from v_current.payload->'deliveryMode'
     ) then
    raise exception 'RecruitOS fulfilment evidence can only change in a fulfilment event' using errcode = '55000';
  end if;
  if v_event_type <> 'legal_hold_placed' and (
       p_request->'erasurePlanRef' is distinct from v_current.payload->'erasurePlanRef'
       or p_request->'erasurePlanApprovedAt' is distinct from v_current.payload->'erasurePlanApprovedAt'
       or p_request->'erasurePlanApprovedBy' is distinct from v_current.payload->'erasurePlanApprovedBy'
     ) then
    raise exception 'RecruitOS erasure plan references can only be invalidated by a legal hold' using errcode = '55000';
  end if;

  v_old_status := v_current.status;
  v_new_status := p_request->>'status';
  v_old_verification := v_current.verification_status;
  v_new_verification := p_request->>'verificationStatus';
  v_old_hold := coalesce((v_current.payload->'legalHold'->>'active')::boolean, false);
  v_new_hold := coalesce((p_request->'legalHold'->>'active')::boolean, false);

  if v_old_status in ('fulfilled', 'rejected', 'cancelled') then
    raise exception 'RecruitOS terminal privacy request cannot be changed' using errcode = '55000';
  end if;

  v_allowed := case v_old_status
    when 'received' then v_new_status in ('received', 'in_review', 'awaiting_clarification', 'rejected', 'cancelled')
    when 'awaiting_clarification' then v_new_status in ('awaiting_clarification', 'in_review', 'rejected', 'cancelled')
    when 'in_review' then v_new_status in ('in_review', 'awaiting_clarification', 'approved', 'rejected', 'cancelled')
    when 'approved' then v_new_status in ('approved', 'fulfilled', 'cancelled')
    else false
  end;
  if not v_allowed then
    raise exception 'RecruitOS privacy request status transition is invalid' using errcode = '22023';
  end if;

  if v_new_verification <> v_old_verification
     and not (v_old_verification = 'pending' and v_new_verification in ('verified', 'failed')) then
    raise exception 'RecruitOS identity verification cannot be reversed' using errcode = '22023';
  end if;

  if v_event_type = 'identity_verified' then
    if v_new_verification <> 'verified' or p_request->>'identityVerifiedBy' is distinct from v_actor_id
       or p_request->>'identityVerifiedAt' is distinct from p_event->>'at'
       or not ('verificationStatus' = any(v_changed))
       or not ('identityVerifiedAt' = any(v_changed))
       or not ('identityVerifiedBy' = any(v_changed))
       or not ('verificationMethod' = any(v_changed))
       or v_new_status <> v_old_status then
      raise exception 'RecruitOS identity verification event does not match request state' using errcode = '22023';
    end if;
  elsif v_event_type = 'identity_verification_failed' then
    if v_new_verification <> 'failed' or v_new_status <> 'rejected'
       or not ('verificationStatus' = any(v_changed)) or not ('status' = any(v_changed)) then
      raise exception 'RecruitOS identity failure event does not match request state' using errcode = '22023';
    end if;
  elsif v_event_type = 'review_started' then
    if v_new_status <> 'in_review' or v_new_verification <> v_old_verification or not ('status' = any(v_changed)) then
      raise exception 'RecruitOS review event does not match request state' using errcode = '22023';
    end if;
  elsif v_event_type = 'clarification_requested' then
    if v_new_status <> 'awaiting_clarification' or v_new_verification <> v_old_verification or not ('status' = any(v_changed)) then
      raise exception 'RecruitOS clarification event does not match request state' using errcode = '22023';
    end if;
  elsif v_event_type = 'request_approved' then
    if v_new_status <> 'approved' or v_new_verification <> 'verified' or not ('status' = any(v_changed)) then
      raise exception 'RecruitOS approval event does not match request state' using errcode = '22023';
    end if;
  elsif v_event_type = 'request_rejected' then
    if v_new_status <> 'rejected' or v_new_verification <> v_old_verification or not ('status' = any(v_changed)) then
      raise exception 'RecruitOS rejection event does not match request state' using errcode = '22023';
    end if;
  elsif v_event_type = 'request_cancelled' then
    if v_new_status <> 'cancelled' or v_new_verification <> v_old_verification or not ('status' = any(v_changed)) then
      raise exception 'RecruitOS cancellation event does not match request state' using errcode = '22023';
    end if;
  elsif v_event_type = 'legal_hold_placed' then
    if not v_new_hold or v_old_hold or v_new_status <> v_old_status or v_new_verification <> v_old_verification or not ('legalHold' = any(v_changed))
       or p_request->'legalHold'->>'placedBy' is distinct from v_actor_id
       or p_request->'legalHold'->>'placedAt' is distinct from p_event->>'at'
       or coalesce(jsonb_typeof(p_request->'legalHold'), '') <> 'object'
       or jsonb_typeof(p_request->'legalHold'->'active') is distinct from 'boolean'
       or exists (select 1 from jsonb_object_keys(p_request->'legalHold') as k(key) where key not in ('active', 'reasonCode', 'evidenceRef', 'placedAt', 'placedBy'))
       or p_request->'legalHold'->>'reasonCode' is distinct from p_event->>'reasonCode'
       or not public.recruitos_privacy_ref_valid(p_request->'legalHold'->>'evidenceRef', 160)
       or p_event->>'reasonCode' is null
       or p_event->>'evidenceRef' is distinct from p_request->'legalHold'->>'evidenceRef'
       or (v_current.payload->>'erasurePlanRef' is not null and (
         p_request->>'erasurePlanRef' is not null
         or p_request->>'erasurePlanApprovedAt' is not null
         or p_request->>'erasurePlanApprovedBy' is not null
       )) then
      raise exception 'RecruitOS legal hold placement is invalid' using errcode = '22023';
    end if;
  elsif v_event_type = 'legal_hold_released' then
    if v_old_hold or v_new_hold or v_new_status <> v_old_status or v_new_verification <> v_old_verification or not ('legalHold' = any(v_changed))
       or p_request->'legalHold'->>'releasedBy' is distinct from v_actor_id
       or p_request->'legalHold'->>'releasedAt' is distinct from p_event->>'at'
       or coalesce(jsonb_typeof(p_request->'legalHold'), '') <> 'object'
       or jsonb_typeof(p_request->'legalHold'->'active') is distinct from 'boolean'
       or exists (select 1 from jsonb_object_keys(p_request->'legalHold') as k(key) where key not in ('active', 'reasonCode', 'evidenceRef', 'placedAt', 'placedBy', 'releasedAt', 'releasedBy', 'releaseReasonCode', 'releaseEvidenceRef'))
       or p_request->'legalHold'->>'releaseReasonCode' is distinct from p_event->>'reasonCode'
       or not public.recruitos_privacy_ref_valid(p_request->'legalHold'->>'releaseEvidenceRef', 160)
       or p_event->>'reasonCode' is null
       or p_event->>'evidenceRef' is distinct from p_request->'legalHold'->>'releaseEvidenceRef' then
      raise exception 'RecruitOS legal hold release is invalid' using errcode = '22023';
    end if;
  elsif v_event_type = 'request_fulfilled' then
    if v_new_status <> 'fulfilled' or not ('status' = any(v_changed))
       or p_request->>'fulfilledBy' is distinct from v_actor_id
       or p_request->>'fulfilledAt' is distinct from p_event->>'at'
       or p_request->>'completionRef' is distinct from p_event->>'completionRef'
       or not public.recruitos_privacy_ref_valid(p_event->>'completionRef', 160)
       or not ('fulfilledAt' = any(v_changed))
       or not ('fulfilledBy' = any(v_changed))
       or not ('completionRef' = any(v_changed))
       or not ('fulfilmentAction' = any(v_changed))
       or not ('deliveryMode' = any(v_changed))
       or p_request->>'fulfilmentAction' is distinct from case v_current.request_type
         when 'access' then 'export_delivered'
         when 'correction' then 'correction_applied'
         when 'erasure' then 'erasure_plan_executed'
         when 'consent_withdrawal' then 'withdrawal_recorded'
         when 'grievance' then 'grievance_responded'
       end then
      raise exception 'RecruitOS privacy fulfilment event is invalid' using errcode = '22023';
    end if;
    if v_current.request_type <> 'access' and p_request->>'deliveryMode' is not null then
      raise exception 'RecruitOS non-access fulfilment cannot set a delivery mode' using errcode = '22023';
    end if;
    if v_current.request_type = 'erasure' then
      raise exception 'Erasure fulfilment requires the separately persisted and approved erasure-plan workflow' using errcode = '55000';
    elsif v_current.request_type = 'access'
      and (p_request->>'deliveryMode' is null or p_request->>'deliveryMode' not in ('secure_portal', 'encrypted_archive')) then
      raise exception 'Access fulfilment requires secure delivery' using errcode = '22023';
    end if;
  else
    raise exception 'RecruitOS privacy event type is unsupported' using errcode = '22023';
  end if;

  if v_old_hold and not v_new_hold and v_event_type <> 'legal_hold_released' then
    raise exception 'RecruitOS legal hold cannot be removed without a release event' using errcode = '55000';
  end if;
  if v_event_type = 'legal_hold_released' and not v_old_hold then
    raise exception 'RecruitOS legal hold release has no active hold' using errcode = '22023';
  end if;
  if v_old_hold and v_current.request_type = 'erasure' and v_new_status = 'fulfilled' then
    raise exception 'RecruitOS active legal hold prevents erasure fulfilment' using errcode = '55000';
  end if;

  if v_event_type = 'identity_verified' and (p_request->>'verificationMethod' is null or p_request->>'verificationMethod' not in ('existing_account', 'verified_email', 'signed_authority', 'manual_review')) then
    raise exception 'RecruitOS verification method is invalid' using errcode = '22023';
  end if;

  update public.privacy_requests
  set request_type = p_request->>'requestType',
      status = v_new_status,
      verification_status = v_new_verification,
      subject_ref = p_request->>'subjectRef',
      requester_ref = p_request->>'requesterRef',
      requested_categories = array(select jsonb_array_elements_text(p_request->'requestedCategories')),
      received_at = (p_request->>'receivedAt')::timestamptz,
      due_at = nullif(p_request->>'dueAt', '')::timestamptz,
      updated_at = (p_request->>'updatedAt')::timestamptz,
      payload = p_request,
      version = version + 1
  where tenant_id = p_tenant_id and request_id = p_request_id;

  insert into public.privacy_request_events (
    tenant_id, request_id, event_id, event_type, actor_id, actor_role,
    occurred_at, changed_fields, reason_code, evidence_ref, completion_ref
  ) values (
    p_tenant_id, p_request_id, v_event_id, v_event_type, v_actor_id, v_actor_role,
    v_at, v_changed, nullif(p_event->>'reasonCode', ''),
    nullif(p_event->>'evidenceRef', ''), nullif(p_event->>'completionRef', '')
  );

  return jsonb_build_object('saved', true, 'duplicate', false, 'requestId', p_request_id, 'version', v_current.version + 1);
end;
$$;

create or replace function public.recruitos_get_privacy_request(
  p_tenant_id uuid,
  p_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
begin
  if p_tenant_id is null or not public.recruitos_privacy_ref_valid(p_request_id, 160) then
    raise exception 'RecruitOS privacy request lookup is invalid' using errcode = '22023';
  end if;

  select r.payload || jsonb_build_object(
    'version', r.version,
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.event_id,
        'type', e.event_type,
        'at', e.occurred_at,
        'actorId', e.actor_id,
        'actorRole', e.actor_role,
        'changedFields', to_jsonb(e.changed_fields),
        'reasonCode', e.reason_code,
        'evidenceRef', e.evidence_ref,
        'completionRef', e.completion_ref
      ) order by e.occurred_at, e.event_id)
      from public.privacy_request_events e
      where e.tenant_id = r.tenant_id and e.request_id = r.request_id
    ), '[]'::jsonb)
  ) into v_result
  from public.privacy_requests r
  where r.tenant_id = p_tenant_id and r.request_id = p_request_id;

  return v_result;
end;
$$;

create or replace function public.recruitos_list_privacy_requests(
  p_tenant_id uuid,
  p_status text default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_total bigint;
  v_items jsonb;
begin
  if p_tenant_id is null or p_limit not between 1 and 100 or p_offset not between 0 and 100000
     or (p_status is not null and p_status not in ('received', 'awaiting_clarification', 'in_review', 'approved', 'rejected', 'cancelled', 'fulfilled')) then
    raise exception 'RecruitOS privacy request list filter is invalid' using errcode = '22023';
  end if;

  select count(*) into v_total
  from public.privacy_requests r
  where r.tenant_id = p_tenant_id and (p_status is null or r.status = p_status);

  select coalesce(jsonb_agg(item order by item->>'receivedAt' desc), '[]'::jsonb)
  into v_items
  from (
    select jsonb_build_object(
      'id', r.request_id,
      'requestType', r.request_type,
      'status', r.status,
      'verificationStatus', r.verification_status,
      'requestedCategories', to_jsonb(r.requested_categories),
      'receivedAt', r.received_at,
      'dueAt', r.due_at,
      'updatedAt', r.updated_at,
      'eventCount', (select count(*) from public.privacy_request_events e where e.tenant_id = r.tenant_id and e.request_id = r.request_id),
      'legalHoldActive', coalesce((r.payload->'legalHold'->>'active')::boolean, false),
      'version', r.version
    ) as item
    from public.privacy_requests r
    where r.tenant_id = p_tenant_id and (p_status is null or r.status = p_status)
    order by r.received_at desc, r.request_id
    limit p_limit offset p_offset
  ) page;

  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', p_limit, 'offset', p_offset);
end;
$$;

revoke all on function public.recruitos_privacy_ref_valid(text, integer) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_create_privacy_request(uuid, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_transition_privacy_request(uuid, text, bigint, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_get_privacy_request(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_list_privacy_requests(uuid, text, integer, integer) from public, anon, authenticated, service_role;

grant execute on function public.recruitos_create_privacy_request(uuid, jsonb, jsonb) to service_role;
grant execute on function public.recruitos_transition_privacy_request(uuid, text, bigint, jsonb, jsonb) to service_role;
grant execute on function public.recruitos_get_privacy_request(uuid, text) to service_role;
grant execute on function public.recruitos_list_privacy_requests(uuid, text, integer, integer) to service_role;

comment on table public.privacy_requests is
  'Tenant-scoped DPDP privacy request state. Stores opaque subject/requester references and a PII-minimised domain payload; all access is through server-side RPCs.';
comment on table public.privacy_request_events is
  'Append-only, tenant-scoped privacy request audit evidence. Direct table access is revoked; events are appended by atomic service-role RPCs.';
comment on function public.recruitos_transition_privacy_request(uuid, text, bigint, jsonb, jsonb) is
  'Compare-and-swap privacy request transition with immutable request scope, append-only event evidence, legal-hold checks and idempotent event replay. Erasure execution remains blocked until plan persistence is separately implemented.';
