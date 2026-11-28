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

create or replace function public.recruitos_record_candidate_consent(
  p_tenant_id uuid,
  p_expected_workspace jsonb,
  p_workspace jsonb,
  p_audit_events jsonb,
  p_consent_event jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_current_workspace jsonb;
  v_current_audit jsonb;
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
  v_expected_audit_action text;
begin
  if p_tenant_id is null
     or jsonb_typeof(p_expected_workspace) is distinct from 'object'
     or jsonb_typeof(p_workspace) is distinct from 'object'
     or jsonb_typeof(p_workspace->'candidates') is distinct from 'array'
     or jsonb_typeof(p_audit_events) is distinct from 'array'
     or jsonb_typeof(p_consent_event) is distinct from 'object'
     or jsonb_typeof(p_consent_event->'purpose_codes') is distinct from 'array' then
    raise exception 'RecruitOS candidate consent transaction payload is invalid' using errcode = '22023';
  end if;

  if coalesce(p_consent_event->>'event_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'RecruitOS candidate consent event ID is invalid' using errcode = '22023';
  end if;

  v_event_id := (p_consent_event->>'event_id')::uuid;
  v_candidate_id := nullif(trim(p_consent_event->>'candidate_record_id'), '');
  v_action := p_consent_event->>'action';
  v_method := nullif(trim(p_consent_event->>'method'), '');
  v_purpose_codes := array(select jsonb_array_elements_text(p_consent_event->'purpose_codes'));
  v_notice_version := nullif(trim(p_consent_event->>'notice_version'), '');
  v_evidence_reference := nullif(trim(p_consent_event->>'evidence_reference'), '');
  v_consent_date := nullif(p_consent_event->>'consent_date', '')::date;
  v_reason := nullif(trim(p_consent_event->>'reason'), '');
  v_actor_id := nullif(trim(p_consent_event->>'actor_id'), '');
  v_actor_name := nullif(trim(p_consent_event->>'actor_name'), '');
  v_occurred_at := nullif(p_consent_event->>'occurred_at', '')::timestamptz;

  if v_candidate_id is null or char_length(v_candidate_id) > 128
     or v_actor_id is null or char_length(v_actor_id) > 128
     or v_actor_name is null or char_length(v_actor_name) > 120
     or v_occurred_at is null then
    raise exception 'RecruitOS candidate consent event metadata is invalid' using errcode = '22023';
  end if;

  if v_action = 'captured' then
    if v_method is null or v_method not in ('Candidate Portal', 'Email', 'WhatsApp', 'Signed Form', 'Recorded Call', 'Other')
       or cardinality(v_purpose_codes) not between 1 and 3
       or cardinality(v_purpose_codes) <> (select count(distinct purpose) from unnest(v_purpose_codes) as p(purpose))
       or not (v_purpose_codes <@ array[
         'recruitment_and_job_matching',
         'sharing_profile_with_prospective_employers',
         'retaining_profile_for_future_opportunities'
       ]::text[])
       or v_notice_version is null or char_length(v_notice_version) > 80
       or v_consent_date is null or v_reason is not null then
      raise exception 'RecruitOS captured consent event is invalid' using errcode = '22023';
    end if;
  elsif v_action = 'withdrawn' then
    if v_method is not null or cardinality(v_purpose_codes) <> 0
       or v_notice_version is not null or v_evidence_reference is not null
       or v_consent_date is not null or v_reason is null
       or char_length(v_reason) not between 10 and 500 then
      raise exception 'RecruitOS consent withdrawal event is invalid' using errcode = '22023';
    end if;
  else
    raise exception 'RecruitOS candidate consent action is invalid' using errcode = '22023';
  end if;

  v_expected_audit_action := case when v_action = 'captured' then 'consent_captured' else 'consent_withdrawn' end;

  if not exists (
    select 1
    from jsonb_array_elements(p_workspace->'candidates') as c(candidate)
    cross join lateral jsonb_array_elements(coalesce(c.candidate->'consentHistory', '[]'::jsonb)) as h(event)
    where c.candidate->>'id' = v_candidate_id
      and c.candidate->>'consentStatus' = case when v_action = 'captured' then 'Captured' else 'Withdrawn' end
      and h.event->>'id' = v_event_id::text
      and h.event->>'action' = v_action
      and h.event->>'actorId' = v_actor_id
      and h.event->>'at' = p_consent_event->>'occurred_at'
      and (
        (v_action = 'captured'
          and h.event->>'consentDate' = v_consent_date::text
          and h.event->>'method' = v_method
          and h.event->'purposes' = to_jsonb(v_purpose_codes)
          and h.event->>'noticeVersion' = v_notice_version
          and coalesce(h.event->>'evidenceReference', '') = coalesce(v_evidence_reference, ''))
        or
        (v_action = 'withdrawn' and h.event->>'reason' = v_reason)
      )
  ) then
    raise exception 'RecruitOS candidate consent event does not match the workspace change' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from jsonb_array_elements(p_audit_events) as a(event)
    where a.event->>'entityType' = 'Candidate'
      and a.event->>'entityId' = v_candidate_id
      and a.event->>'actorId' = v_actor_id
      and a.event->>'action' = v_expected_audit_action
      and a.event->>'at' = p_consent_event->>'occurred_at'
  ) then
    raise exception 'RecruitOS candidate consent audit event is missing' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS workspace not found' using errcode = 'P0002';
  end if;

  -- A retry of the same server-generated event is idempotent and never appends a
  -- second audit event or rewrites a newer workspace snapshot.
  select * into v_existing
  from public.candidate_consent_events
  where tenant_id = p_tenant_id and event_id = v_event_id;
  if found then
    if v_existing.candidate_record_id = v_candidate_id
       and v_existing.action = v_action
       and v_existing.actor_id = v_actor_id
       and v_existing.actor_name = v_actor_name
       and v_existing.method is not distinct from v_method
       and v_existing.purpose_codes = v_purpose_codes
       and v_existing.notice_version is not distinct from v_notice_version
       and v_existing.evidence_reference is not distinct from v_evidence_reference
       and v_existing.consent_date is not distinct from v_consent_date
       and v_existing.reason is not distinct from v_reason
       and v_existing.occurred_at = v_occurred_at then
      return jsonb_build_object('saved', true, 'duplicate', true, 'event_id', v_event_id);
    end if;
    raise exception 'RecruitOS candidate consent event ID collision' using errcode = '23505';
  end if;

  select payload into v_current_workspace
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace'
  for update;

  if not found or v_current_workspace is distinct from p_expected_workspace then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  select payload into v_current_audit
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'audit-events'
  for update;

  if v_current_audit is not null and jsonb_typeof(v_current_audit) <> 'array' then
    raise exception 'RecruitOS audit store is invalid' using errcode = '22023';
  end if;

  insert into public.candidate_consent_events (
    tenant_id, event_id, candidate_record_id, action, method, purpose_codes,
    notice_version, evidence_reference, consent_date, reason, actor_id, actor_name, occurred_at
  ) values (
    p_tenant_id, v_event_id, v_candidate_id, v_action, v_method, v_purpose_codes,
    v_notice_version, v_evidence_reference, v_consent_date, v_reason, v_actor_id, v_actor_name, v_occurred_at
  );

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'workspace', p_workspace, now())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'audit-events', coalesce(v_current_audit, '[]'::jsonb) || p_audit_events, now())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  return jsonb_build_object('saved', true, 'duplicate', false, 'event_id', v_event_id);
end;
$$;

revoke all on function public.recruitos_record_candidate_consent(uuid, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_record_candidate_consent(uuid, jsonb, jsonb, jsonb, jsonb) to service_role;

comment on table public.candidate_consent_events is
  'Append-only, tenant-scoped candidate consent evidence. Candidate records remain in workspace JSON until normalized; direct table access is revoked and writes occur only through the atomic consent RPC.';
comment on function public.recruitos_record_candidate_consent(uuid, jsonb, jsonb, jsonb, jsonb) is
  'Atomically compare-and-swap a tenant workspace, append audit events, and persist a candidate consent event. Service-role only; no browser access.';
