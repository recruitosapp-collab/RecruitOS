-- Tenant-scoped, append-only candidate consent evidence and current-state projection.
-- No existing workspace or Preview consent data is backfilled by this migration.
create table public.candidate_consent_events (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  event_id uuid not null,
  candidate_id text not null check (char_length(btrim(candidate_id)) between 1 and 128),
  action text not null check (action in ('captured', 'withdrawn')),
  consent_date date,
  method text,
  purpose_codes text[] not null default '{}'::text[],
  notice_version text,
  evidence_reference text,
  withdrawal_reason text,
  actor_id text not null check (char_length(btrim(actor_id)) between 1 and 128),
  occurred_at timestamptz not null,
  primary key (tenant_id, event_id),
  check (
    (action = 'captured'
      and consent_date is not null
      and method in ('Candidate Portal', 'Email', 'WhatsApp', 'Signed Form', 'Recorded Call', 'Other')
      and cardinality(purpose_codes) between 1 and 3
      and purpose_codes <@ array[
        'recruitment_and_job_matching',
        'sharing_profile_with_prospective_employers',
        'retaining_profile_for_future_opportunities'
      ]::text[]
      and notice_version is not null
      and char_length(notice_version) between 1 and 80
      and withdrawal_reason is null)
    or
    (action = 'withdrawn'
      and consent_date is null
      and method is null
      and cardinality(purpose_codes) = 0
      and notice_version is null
      and withdrawal_reason is not null
      and char_length(btrim(withdrawal_reason)) between 10 and 500)
  ),
  check (evidence_reference is null or char_length(evidence_reference) <= 120)
);

create index candidate_consent_events_candidate_time_idx
  on public.candidate_consent_events (tenant_id, candidate_id, occurred_at desc, event_id);

create table public.candidate_consent_current (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  candidate_id text not null check (char_length(btrim(candidate_id)) between 1 and 128),
  status text not null check (status in ('captured', 'withdrawn')),
  consent_date date not null,
  method text not null,
  purpose_codes text[] not null,
  notice_version text not null,
  evidence_reference text,
  captured_at timestamptz not null,
  captured_by text not null,
  withdrawn_at timestamptz,
  withdrawn_by text,
  withdrawal_reason text,
  last_event_id uuid not null,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, candidate_id),
  foreign key (tenant_id, last_event_id)
    references public.candidate_consent_events (tenant_id, event_id) on delete restrict,
  check (method in ('Candidate Portal', 'Email', 'WhatsApp', 'Signed Form', 'Recorded Call', 'Other')),
  check (cardinality(purpose_codes) between 1 and 3),
  check (purpose_codes <@ array[
    'recruitment_and_job_matching',
    'sharing_profile_with_prospective_employers',
    'retaining_profile_for_future_opportunities'
  ]::text[]),
  check (char_length(notice_version) between 1 and 80),
  check (evidence_reference is null or char_length(evidence_reference) <= 120),
  check (
    (status = 'captured' and withdrawn_at is null and withdrawn_by is null and withdrawal_reason is null)
    or
    (status = 'withdrawn' and withdrawn_at is not null and withdrawn_by is not null
      and withdrawal_reason is not null and char_length(btrim(withdrawal_reason)) between 10 and 500)
  )
);

create index candidate_consent_current_status_idx
  on public.candidate_consent_current (tenant_id, status, updated_at desc);

alter table public.candidate_consent_events enable row level security;
alter table public.candidate_consent_current enable row level security;
revoke all on table public.candidate_consent_events from public, anon, authenticated, service_role;
revoke all on table public.candidate_consent_current from public, anon, authenticated, service_role;

create or replace function public.recruitos_deny_candidate_consent_event_mutation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  raise exception 'RecruitOS candidate consent events are append-only' using errcode = '55000';
end;
$$;

create trigger candidate_consent_events_append_only
before update or delete on public.candidate_consent_events
for each row execute function public.recruitos_deny_candidate_consent_event_mutation();

revoke all on function public.recruitos_deny_candidate_consent_event_mutation() from public, anon, authenticated, service_role;

create or replace function public.recruitos_record_candidate_consent(
  p_tenant_id uuid,
  p_expected_workspace jsonb,
  p_workspace jsonb,
  p_consent_event jsonb,
  p_audit_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_event_id uuid;
  v_candidate_id text;
  v_action text;
  v_actor_id text;
  v_occurred_at timestamptz;
  v_consent_date date;
  v_method text;
  v_purposes text[];
  v_notice_version text;
  v_evidence_reference text;
  v_reason text;
  v_old_candidate jsonb;
  v_new_candidate jsonb;
  v_old_history jsonb;
  v_new_history jsonb;
  v_old_last_event_id uuid;
  v_old_status text;
  v_new_status text;
  v_old_count integer;
  v_new_count integer;
  v_event_count integer;
  v_current public.candidate_consent_current%rowtype;
  v_existing public.candidate_consent_events%rowtype;
  v_current_found boolean := false;
  v_current_workspace jsonb;
  v_current_audit jsonb;
begin
  if p_tenant_id is null
     or jsonb_typeof(p_expected_workspace) is distinct from 'object'
     or jsonb_typeof(p_workspace) is distinct from 'object'
     or jsonb_typeof(p_consent_event) is distinct from 'object'
     or jsonb_typeof(p_audit_events) is distinct from 'array'
     or jsonb_typeof(p_expected_workspace->'candidates') is distinct from 'array'
     or jsonb_typeof(p_workspace->'candidates') is distinct from 'array' then
    raise exception 'RecruitOS candidate consent transaction payload is invalid' using errcode = '22023';
  end if;

  begin
    v_event_id := (p_consent_event->>'id')::uuid;
    v_occurred_at := (p_consent_event->>'at')::timestamptz;
    if p_consent_event->>'consentDate' is not null then
      v_consent_date := (p_consent_event->>'consentDate')::date;
    end if;
  exception when others then
    raise exception 'RecruitOS candidate consent event identifiers or timestamps are invalid' using errcode = '22023';
  end;

  v_candidate_id := nullif(btrim(p_consent_event->>'candidateId'), '');
  v_action := p_consent_event->>'action';
  v_actor_id := nullif(btrim(p_consent_event->>'actorId'), '');
  v_method := nullif(btrim(p_consent_event->>'method'), '');
  v_notice_version := nullif(btrim(p_consent_event->>'noticeVersion'), '');
  v_evidence_reference := nullif(btrim(p_consent_event->>'evidenceReference'), '');
  v_reason := nullif(btrim(p_consent_event->>'reason'), '');

  select coalesce(array_agg(value), '{}'::text[]) into v_purposes
  from jsonb_array_elements_text(coalesce(p_consent_event->'purposes', '[]'::jsonb)) as purpose(value);

  if v_event_id is null or v_candidate_id is null or char_length(v_candidate_id) > 128
     or v_action not in ('captured', 'withdrawn')
     or v_actor_id is null or char_length(v_actor_id) > 128
     or v_occurred_at is null then
    raise exception 'RecruitOS candidate consent event is incomplete' using errcode = '22023';
  end if;

  if v_action = 'captured' then
    if v_consent_date is null
       or v_method is null or v_method not in ('Candidate Portal', 'Email', 'WhatsApp', 'Signed Form', 'Recorded Call', 'Other')
       or cardinality(v_purposes) not between 1 and 3
       or cardinality(v_purposes) <> (select count(distinct value) from unnest(v_purposes) as p(value))
       or not (v_purposes <@ array[
         'recruitment_and_job_matching',
         'sharing_profile_with_prospective_employers',
         'retaining_profile_for_future_opportunities'
       ]::text[])
       or v_notice_version is null or char_length(v_notice_version) > 80 then
      raise exception 'RecruitOS candidate consent capture evidence is invalid' using errcode = '22023';
    end if;
  elsif v_reason is null or char_length(v_reason) not between 10 and 500 then
    raise exception 'RecruitOS candidate consent withdrawal reason is invalid' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS workspace not found' using errcode = 'P0002';
  end if;

  select * into v_existing
  from public.candidate_consent_events
  where tenant_id = p_tenant_id and event_id = v_event_id;
  if found then
    if v_existing.candidate_id is distinct from v_candidate_id
       or v_existing.action is distinct from v_action
       or v_existing.actor_id is distinct from v_actor_id
       or v_existing.occurred_at is distinct from v_occurred_at
       or v_existing.consent_date is distinct from v_consent_date
       or v_existing.method is distinct from v_method
       or v_existing.purpose_codes is distinct from v_purposes
       or v_existing.notice_version is distinct from v_notice_version
       or v_existing.evidence_reference is distinct from v_evidence_reference
       or v_existing.withdrawal_reason is distinct from v_reason then
      raise exception 'Consent idempotency key was reused with different evidence' using errcode = '23505';
    end if;
    return jsonb_build_object('saved', true, 'duplicate', true);
  end if;

  select payload into v_current_workspace
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace'
  for update;
  if v_current_workspace is null or v_current_workspace is distinct from p_expected_workspace then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  select count(*) into v_old_count
  from jsonb_array_elements(p_expected_workspace->'candidates') as c(value)
  where c.value->>'id' = v_candidate_id;
  select count(*) into v_new_count
  from jsonb_array_elements(p_workspace->'candidates') as c(value)
  where c.value->>'id' = v_candidate_id;
  if v_old_count <> 1 or v_new_count <> 1 then
    raise exception 'Candidate consent target must resolve to exactly one workspace candidate' using errcode = '22023';
  end if;
  select c.value into v_old_candidate
  from jsonb_array_elements(p_expected_workspace->'candidates') as c(value)
  where c.value->>'id' = v_candidate_id;
  select c.value into v_new_candidate
  from jsonb_array_elements(p_workspace->'candidates') as c(value)
  where c.value->>'id' = v_candidate_id;

  v_old_status := coalesce(v_old_candidate->>'consentStatus', 'Not captured');
  v_new_status := coalesce(v_new_candidate->>'consentStatus', 'Not captured');
  v_old_history := coalesce(v_old_candidate->'consentHistory', '[]'::jsonb);
  v_new_history := coalesce(v_new_candidate->'consentHistory', '[]'::jsonb);
  if jsonb_typeof(v_old_history) is distinct from 'array'
     or jsonb_typeof(v_new_history) is distinct from 'array' then
    raise exception 'Candidate consent history must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(v_old_history) > 0 then
    begin
      v_old_last_event_id := (v_old_history->(jsonb_array_length(v_old_history) - 1)->>'id')::uuid;
    exception when others then
      raise exception 'Existing candidate consent history is not initialized in the relational ledger' using errcode = '55000';
    end;
  end if;

  select count(*) into v_event_count
  from jsonb_array_elements(v_new_history) as e(value)
  where e.value->>'id' = v_event_id::text
    and e.value->>'action' = v_action
    and e.value->>'candidateId' = v_candidate_id
    and e.value->>'actorId' = v_actor_id
    and (e.value->>'at')::timestamptz = v_occurred_at;
  if v_event_count <> 1 then
    raise exception 'Candidate workspace does not contain the matching consent event' using errcode = '22023';
  end if;

  if not exists (
    select 1 from jsonb_array_elements(p_audit_events) as a(value)
    where a.value->>'entityType' = 'Candidate'
      and a.value->>'entityId' = v_candidate_id
      and a.value->>'actorId' = v_actor_id
      and a.value->>'action' = case when v_action = 'captured' then 'consent_captured' else 'consent_withdrawn' end
      and (a.value->>'at')::timestamptz = v_occurred_at
  ) then
    raise exception 'Candidate consent audit event is missing' using errcode = '22023';
  end if;

  select * into v_current
  from public.candidate_consent_current
  where tenant_id = p_tenant_id and candidate_id = v_candidate_id
  for update;
  v_current_found := found;

  if v_action = 'captured' then
    if v_new_status <> 'Captured'
       or v_new_candidate->>'consentDate' is distinct from p_consent_event->>'consentDate'
       or v_new_candidate->>'consentMethod' is distinct from v_method
       or coalesce(v_new_candidate->'consentPurposes', '[]'::jsonb) is distinct from coalesce(p_consent_event->'purposes', '[]'::jsonb)
       or v_new_candidate->>'consentNoticeVersion' is distinct from v_notice_version
       or coalesce(v_new_candidate->>'consentEvidenceReference', '') is distinct from coalesce(v_evidence_reference, '')
       or v_new_candidate->>'consentCapturedAt' is distinct from p_consent_event->>'at'
       or v_new_candidate->>'consentCapturedBy' is distinct from v_actor_id then
      raise exception 'Candidate consent capture snapshot does not match its event' using errcode = '22023';
    end if;
    if v_old_status = 'Not captured' then
      if v_current_found or jsonb_array_length(v_old_history) <> 0 then
        raise exception 'Candidate consent history is not initialized in the relational ledger' using errcode = '55000';
      end if;
    elsif v_old_status = 'Withdrawn' then
      if not v_current_found or v_current.status <> 'withdrawn' or v_current.last_event_id is distinct from v_old_last_event_id then
        raise exception 'Candidate consent projection is out of sync; reconcile before recapturing' using errcode = '55000';
      end if;
    else
      raise exception 'Candidate consent state transition is invalid' using errcode = '22023';
    end if;
  else
    if v_old_status <> 'Captured' or v_new_status <> 'Withdrawn'
       or not v_current_found or v_current.status <> 'captured'
       or v_current.last_event_id is distinct from v_old_last_event_id
       or v_new_candidate->>'consentWithdrawnAt' is distinct from p_consent_event->>'at'
       or v_new_candidate->>'consentWithdrawnBy' is distinct from v_actor_id
       or v_new_candidate->>'consentWithdrawalReason' is distinct from v_reason then
      raise exception 'Candidate consent withdrawal does not match the current relational projection' using errcode = '55000';
    end if;
  end if;

  insert into public.candidate_consent_events (
    tenant_id, event_id, candidate_id, action, consent_date, method,
    purpose_codes, notice_version, evidence_reference, withdrawal_reason, actor_id, occurred_at
  ) values (
    p_tenant_id, v_event_id, v_candidate_id, v_action, v_consent_date, v_method,
    v_purposes, v_notice_version, v_evidence_reference, v_reason, v_actor_id, v_occurred_at
  );

  if v_action = 'captured' then
    insert into public.candidate_consent_current (
      tenant_id, candidate_id, status, consent_date, method, purpose_codes,
      notice_version, evidence_reference, captured_at, captured_by, last_event_id, updated_at
    ) values (
      p_tenant_id, v_candidate_id, 'captured', v_consent_date, v_method, v_purposes,
      v_notice_version, v_evidence_reference, v_occurred_at, v_actor_id, v_event_id, now()
    )
    on conflict (tenant_id, candidate_id) do update set
      status = excluded.status,
      consent_date = excluded.consent_date,
      method = excluded.method,
      purpose_codes = excluded.purpose_codes,
      notice_version = excluded.notice_version,
      evidence_reference = excluded.evidence_reference,
      captured_at = excluded.captured_at,
      captured_by = excluded.captured_by,
      withdrawn_at = null,
      withdrawn_by = null,
      withdrawal_reason = null,
      last_event_id = excluded.last_event_id,
      updated_at = excluded.updated_at;
  else
    update public.candidate_consent_current
    set status = 'withdrawn',
        withdrawn_at = v_occurred_at,
        withdrawn_by = v_actor_id,
        withdrawal_reason = v_reason,
        last_event_id = v_event_id,
        updated_at = now()
    where tenant_id = p_tenant_id and candidate_id = v_candidate_id;
  end if;

  select payload into v_current_audit
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'audit-events'
  for update;
  if v_current_audit is not null and jsonb_typeof(v_current_audit) is distinct from 'array' then
    raise exception 'RecruitOS audit store is invalid' using errcode = '22023';
  end if;

  update public.workspace_stores
  set payload = p_workspace, updated_at = now()
  where tenant_id = p_tenant_id and store_key = 'workspace';
  if not found then
    raise exception 'RecruitOS workspace store disappeared during consent transaction' using errcode = '40001';
  end if;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'audit-events', coalesce(v_current_audit, '[]'::jsonb) || p_audit_events, now())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  return jsonb_build_object('saved', true, 'duplicate', false);
end;
$$;

revoke all on function public.recruitos_record_candidate_consent(uuid, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_record_candidate_consent(uuid, jsonb, jsonb, jsonb, jsonb) to service_role;
