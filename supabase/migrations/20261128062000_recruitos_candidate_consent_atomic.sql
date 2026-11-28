-- Durable, append-only candidate consent evidence for the tenant-scoped workspace bridge.
-- Candidate profile rows are still in workspace JSON; candidate_record_id is intentionally
-- a tenant-bound external key until the normalized candidates table is introduced.

create table if not exists public.candidate_consent_events (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  event_id uuid not null,
  candidate_record_id text not null check (char_length(trim(candidate_record_id)) between 1 and 128),
  action text not null check (action in ('captured', 'withdrawn')),
  method text,
  purpose_codes text[] not null default '{}'::text[],
  notice_version text,
  evidence_reference text,
  consent_date date,
  reason text,
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_name text not null check (char_length(trim(actor_name)) between 1 and 120),
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, event_id),
  check (
    (action = 'captured'
      and method is not null
      and method in ('Candidate Portal', 'Email', 'WhatsApp', 'Signed Form', 'Recorded Call', 'Other')
      and cardinality(purpose_codes) between 1 and 3
      and purpose_codes <@ array[
        'recruitment_and_job_matching',
        'sharing_profile_with_prospective_employers',
        'retaining_profile_for_future_opportunities'
      ]::text[]
      and notice_version is not null
      and char_length(trim(notice_version)) between 1 and 80
      and consent_date is not null
      and reason is null)
    or
    (action = 'withdrawn'
      and method is null
      and cardinality(purpose_codes) = 0
      and notice_version is null
      and evidence_reference is null
      and consent_date is null
      and reason is not null
      and char_length(trim(reason)) between 10 and 500)
  ),
  check (evidence_reference is null or char_length(evidence_reference) <= 120)
);

create index if not exists candidate_consent_events_candidate_idx
  on public.candidate_consent_events (tenant_id, candidate_record_id, occurred_at desc);

alter table public.candidate_consent_events enable row level security;
revoke all on table public.candidate_consent_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_reject_candidate_consent_event_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  raise exception 'Candidate consent events are append-only' using errcode = '55000';
end;
$$;

revoke all on function public.recruitos_reject_candidate_consent_event_mutation() from public, anon, authenticated;
grant execute on function public.recruitos_reject_candidate_consent_event_mutation() to service_role;

drop trigger if exists candidate_consent_events_append_only on public.candidate_consent_events;
create trigger candidate_consent_events_append_only
before update or delete on public.candidate_consent_events
for each row execute function public.recruitos_reject_candidate_consent_event_mutation();

do $$
begin
  if to_regprocedure('public.recruitos_record_candidate_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)') is null then
    raise exception 'RecruitOS candidate workflow RPC is required before consent ledger migration';
  end if;
  if to_regprocedure('public.recruitos_record_candidate_pipeline(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)') is null then
    raise exception 'RecruitOS candidate pipeline RPC is required before consent ledger migration';
  end if;
  if to_regprocedure('public.recruitos_record_recruitment_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)') is null then
    raise exception 'RecruitOS recruitment workflow RPC is required before consent ledger migration';
  end if;
end;
$$;

alter function public.recruitos_record_candidate_pipeline(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)
  set search_path = pg_catalog, pg_temp;
alter function public.recruitos_record_candidate_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)
  set search_path = pg_catalog, pg_temp;
alter function public.recruitos_record_recruitment_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)
  set search_path = pg_catalog, pg_temp;

create or replace function public.recruitos_record_candidate_consent(
  p_tenant_id uuid,
  p_expected_workspace jsonb,
  p_workspace jsonb,
  p_audit_events jsonb,
  p_consent_event jsonb,
  p_recruitment jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_existing public.candidate_consent_events%rowtype;
  v_event_id uuid;
  v_candidate_id text;
  v_action text;
  v_method text;
  v_purpose_codes text[];
  v_notice_version text;
  v_evidence_reference text;
  v_consent_date date;
  v_reason text;
  v_actor_id text;
  v_actor_name text;
  v_occurred_at timestamptz;
  v_candidate jsonb;
  v_history_event jsonb;
  v_audit_event jsonb;
  v_candidate_result jsonb;
  v_interview_result jsonb;
  v_interviews jsonb;
  v_interview_events jsonb;
  v_interview_audit_events jsonb;
begin
  if p_tenant_id is null
    or jsonb_typeof(p_expected_workspace) <> 'object'
    or jsonb_typeof(p_workspace) <> 'object'
    or jsonb_typeof(p_workspace -> 'candidates') <> 'array'
    or jsonb_typeof(p_audit_events) <> 'array'
    or jsonb_typeof(p_consent_event) <> 'object'
    or jsonb_typeof(p_recruitment) <> 'object' then
    raise exception using errcode = '22023', message = 'Invalid candidate consent transaction payload';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception using errcode = '42501', message = 'RecruitOS tenant does not exist';
  end if;

  begin
    v_event_id := (p_consent_event ->> 'event_id')::uuid;
  exception when others then
    raise exception using errcode = '22023', message = 'Candidate consent event ID must be a UUID';
  end;

  v_candidate_id := nullif(trim(p_consent_event ->> 'candidate_record_id'), '');
  v_action := nullif(trim(p_consent_event ->> 'action'), '');
  v_method := nullif(trim(p_consent_event ->> 'method'), '');
  v_purpose_codes := array(
    select jsonb_array_elements_text(coalesce(p_consent_event -> 'purpose_codes', '[]'::jsonb))
  );
  v_notice_version := nullif(trim(p_consent_event ->> 'notice_version'), '');
  v_evidence_reference := nullif(trim(p_consent_event ->> 'evidence_reference'), '');
  v_consent_date := nullif(p_consent_event ->> 'consent_date', '')::date;
  v_reason := nullif(trim(p_consent_event ->> 'reason'), '');
  v_actor_id := nullif(trim(p_consent_event ->> 'actor_id'), '');
  v_actor_name := nullif(trim(p_consent_event ->> 'actor_name'), '');
  v_occurred_at := nullif(p_consent_event ->> 'occurred_at', '')::timestamptz;

  if v_candidate_id is null or length(v_candidate_id) > 128
    or v_action is null or v_action not in ('captured', 'withdrawn')
    or v_actor_id is null or length(v_actor_id) > 128
    or v_actor_name is null or length(v_actor_name) > 120
    or v_occurred_at is null then
    raise exception using errcode = '22023', message = 'Candidate consent event identity is invalid';
  end if;

  if v_action = 'captured' and (
    v_method is null or v_notice_version is null or v_consent_date is null
    or cardinality(v_purpose_codes) < 1 or cardinality(v_purpose_codes) > 3
    or exists (select 1 from unnest(v_purpose_codes) purpose where purpose not in (
      'recruitment_and_job_matching',
      'sharing_profile_with_prospective_employers',
      'retaining_profile_for_future_opportunities'
    ))
  ) then
    raise exception using errcode = '22023', message = 'Candidate consent capture evidence is incomplete';
  end if;

  if v_action = 'withdrawn' and (v_reason is null or length(v_reason) < 10 or length(v_reason) > 500) then
    raise exception using errcode = '22023', message = 'Candidate consent withdrawal reason is invalid';
  end if;

  -- The same server-generated event is idempotent; reusing its ID with different evidence is rejected.
  select * into v_existing
  from public.candidate_consent_events
  where tenant_id = p_tenant_id and event_id = v_event_id;

  if found then
    if v_existing.candidate_record_id = v_candidate_id
      and v_existing.action = v_action
      and coalesce(v_existing.method, '') = coalesce(v_method, '')
      and v_existing.purpose_codes = coalesce(v_purpose_codes, '{}'::text[])
      and coalesce(v_existing.notice_version, '') = coalesce(v_notice_version, '')
      and coalesce(v_existing.evidence_reference, '') = coalesce(v_evidence_reference, '')
      and v_existing.consent_date is not distinct from v_consent_date
      and coalesce(v_existing.reason, '') = coalesce(v_reason, '')
      and v_existing.actor_id = v_actor_id
      and v_existing.occurred_at = v_occurred_at then
      return jsonb_build_object('saved', true, 'duplicate', true, 'event_id', v_event_id);
    end if;
    raise exception using errcode = '23505', message = 'Candidate consent event ID was reused with different evidence';
  end if;

  select value into v_candidate
  from jsonb_array_elements(p_workspace -> 'candidates') value
  where value ->> 'id' = v_candidate_id;

  if v_candidate is null then
    raise exception using errcode = '23503', message = 'Candidate consent target does not exist in the tenant workspace';
  end if;

  if jsonb_typeof(v_candidate -> 'consentHistory') <> 'array' then
    raise exception using errcode = '22023', message = 'Candidate consent history is missing';
  end if;

  select value into v_history_event
  from jsonb_array_elements(v_candidate -> 'consentHistory') value
  where value ->> 'id' = v_event_id::text;

  if v_history_event is null
    or v_history_event ->> 'action' <> v_action
    or v_history_event ->> 'actorId' <> v_actor_id
    or (v_history_event ->> 'at')::timestamptz is distinct from v_occurred_at
    or coalesce(v_history_event ->> 'method', '') <> coalesce(v_method, '')
    or coalesce(v_history_event ->> 'noticeVersion', '') <> coalesce(v_notice_version, '')
    or coalesce(v_history_event ->> 'evidenceReference', '') <> coalesce(v_evidence_reference, '')
    or coalesce(v_history_event ->> 'consentDate', '') <> coalesce(v_consent_date::text, '')
    or coalesce(v_history_event ->> 'reason', '') <> coalesce(v_reason, '') then
    raise exception using errcode = '22023', message = 'Candidate workspace consent history does not match the evidence event';
  end if;

  select value into v_audit_event
  from jsonb_array_elements(p_audit_events) value
  where value ->> 'entityType' = 'Candidate'
    and value ->> 'entityId' = v_candidate_id
    and value ->> 'action' = case when v_action = 'captured' then 'consent_captured' else 'consent_withdrawn' end
    and value ->> 'actorId' = v_actor_id
    and (value ->> 'at')::timestamptz = v_occurred_at;

  if v_audit_event is null then
    raise exception using errcode = '22023', message = 'Candidate consent audit event is missing';
  end if;

  if jsonb_typeof(p_recruitment -> 'candidates') <> 'array'
    or jsonb_typeof(p_recruitment -> 'candidate_skills') <> 'array'
    or jsonb_typeof(p_recruitment -> 'candidate_employments') <> 'array'
    or jsonb_typeof(p_recruitment -> 'candidate_education') <> 'array'
    or jsonb_typeof(p_recruitment -> 'candidate_events') <> 'array'
    or jsonb_typeof(p_recruitment -> 'submissions') <> 'array'
    or jsonb_typeof(p_recruitment -> 'pipeline_events') <> 'array'
    or jsonb_typeof(p_recruitment -> 'interviews') <> 'array'
    or jsonb_typeof(p_recruitment -> 'interview_events') <> 'array'
    or jsonb_typeof(p_recruitment -> 'interview_audit_events') <> 'array' then
    raise exception using errcode = '22023', message = 'Candidate consent relational projection payload is incomplete';
  end if;

  if jsonb_array_length(p_recruitment -> 'candidate_events') < 1 then
    raise exception using errcode = '22023', message = 'Candidate consent change requires a candidate profile event';
  end if;

  v_candidate_result := public.recruitos_record_candidate_workflow(
    p_tenant_id,
    p_expected_workspace,
    p_workspace,
    p_audit_events,
    p_recruitment -> 'candidates',
    p_recruitment -> 'candidate_skills',
    p_recruitment -> 'candidate_employments',
    p_recruitment -> 'candidate_education',
    p_recruitment -> 'candidate_events',
    p_recruitment -> 'submissions',
    p_recruitment -> 'pipeline_events'
  );

  if coalesce((v_candidate_result ->> 'saved')::boolean, false) is not true then
    raise exception using errcode = '40001', message = 'Candidate consent profile/pipeline transaction conflicted';
  end if;

  v_interviews := p_recruitment -> 'interviews';
  v_interview_events := p_recruitment -> 'interview_events';
  v_interview_audit_events := p_recruitment -> 'interview_audit_events';

  if jsonb_array_length(v_interviews) > 0 or jsonb_array_length(v_interview_events) > 0 then
    if jsonb_array_length(v_interviews) < 1 or jsonb_array_length(v_interview_events) < 1 then
      raise exception using errcode = '22023', message = 'Interview consent cancellation rows and events must be supplied together';
    end if;
    v_interview_result := public.recruitos_record_recruitment_workflow(
      p_tenant_id,
      p_workspace,
      p_workspace,
      v_interview_audit_events,
      '[]'::jsonb,
      '[]'::jsonb,
      v_interviews,
      v_interview_events
    );
    if coalesce((v_interview_result ->> 'saved')::boolean, false) is not true then
      raise exception using errcode = '40001', message = 'Candidate consent interview cancellation transaction conflicted';
    end if;
  end if;

  insert into public.candidate_consent_events (
    tenant_id, event_id, candidate_record_id, action, method, purpose_codes,
    notice_version, evidence_reference, consent_date, reason, actor_id, actor_name, occurred_at
  ) values (
    p_tenant_id, v_event_id, v_candidate_id, v_action, v_method,
    coalesce(v_purpose_codes, '{}'::text[]), v_notice_version, v_evidence_reference,
    v_consent_date, v_reason, v_actor_id, v_actor_name, v_occurred_at
  );

  return jsonb_build_object(
    'saved', true,
    'duplicate', false,
    'event_id', v_event_id,
    'candidate_workflow', v_candidate_result,
    'interview_workflow', v_interview_result
  );
end;
$$;

revoke all on function public.recruitos_record_candidate_consent(uuid, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_record_candidate_consent(uuid, jsonb, jsonb, jsonb, jsonb) to service_role;

comment on table public.candidate_consent_events is
  'Append-only, tenant-scoped candidate consent evidence. Candidate records remain in workspace JSON until normalized; direct table access is revoked and writes occur only through the atomic consent RPC.';
comment on function public.recruitos_record_candidate_consent(uuid, jsonb, jsonb, jsonb, jsonb) is
  'Atomically compare-and-swap a tenant workspace, append audit events, and persist a candidate consent event. Service-role only; no browser access.';
