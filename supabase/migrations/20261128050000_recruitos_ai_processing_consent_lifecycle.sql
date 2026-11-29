-- RecruitOS owner-managed tenant and candidate external-AI consent lifecycle.
-- Draft only. Apply after 20261128040000_recruitos_cashfree_ai_credit_topups.sql and 20261127200000_recruitos_worker_ai_entitlement_consent.sql in disposable PostgreSQL staging.
do $migration$
begin
  if pg_catalog.to_regclass('public.ai_processing_consents') is null
    or pg_catalog.to_regclass('public.tenant_ai_processing_consents') is null
    or pg_catalog.to_regclass('public.ai_processing_audit_events') is null
    or pg_catalog.to_regclass('public.workspace_stores') is null
    or pg_catalog.to_regclass('public.workspace_memberships') is null
    or pg_catalog.to_regclass('public.agencies') is null
    or pg_catalog.to_regclass('public.ai_credit_topup_package_versions') is null
    or pg_catalog.to_regclass('public.cashfree_ai_credit_topup_order_intents') is null
    or pg_catalog.to_regclass('public.ai_credit_purchases') is null
    or pg_catalog.to_regclass('public.ai_credit_purchase_events') is null
    or pg_catalog.to_regprocedure('public.recruitos_reject_billing_history_mutation()') is null then
    raise exception 'Apply the RecruitOS AI entitlement/consent and Cashfree AI top-up migrations before this migration';
  end if;
end;
$migration$;

create table if not exists public.ai_processing_consent_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  scope text not null check (scope in ('tenant', 'candidate')),
  subject_ref uuid,
  purpose text not null check (purpose = 'external_ai_processing'),
  action text not null check (action in ('grant', 'withdraw')),
  status text not null check (status in ('granted', 'withdrawn')),
  consent_version text not null check (char_length(consent_version) between 1 and 64),
  evidence_ref_hash text not null check (evidence_ref_hash ~ '^[0-9a-f]{64}$'),
  actor_id text not null check (char_length(btrim(actor_id)) between 1 and 128),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9._:-]{8,128}$'),
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, idempotency_key),
  check ((scope = 'tenant' and subject_ref is null) or (scope = 'candidate' and subject_ref is not null)),
  check ((action = 'grant' and status = 'granted') or (action = 'withdraw' and status = 'withdrawn'))
);
alter table public.ai_processing_consent_events enable row level security;
alter table public.ai_processing_consent_events force row level security;
revoke all on table public.ai_processing_consent_events from public, anon, authenticated, service_role;
drop trigger if exists ai_processing_consent_events_append_only on public.ai_processing_consent_events;
create trigger ai_processing_consent_events_append_only
before update or delete on public.ai_processing_consent_events
for each row execute function public.recruitos_reject_billing_history_mutation();

create or replace function public.recruitos_set_ai_processing_consent(
  p_tenant_id uuid, p_actor_id text, p_scope text, p_subject_ref uuid, p_action text,
  p_consent_version text, p_evidence_ref text, p_evidence_ref_hash text,
  p_idempotency_key text, p_request_hash text
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_event public.ai_processing_consent_events%rowtype;
  v_status text;
  v_now timestamptz := statement_timestamp();
begin
  if p_tenant_id is null or p_actor_id is null or char_length(btrim(p_actor_id)) not between 1 and 128
    or p_scope is null or p_scope not in ('tenant', 'candidate') or p_action is null or p_action not in ('grant', 'withdraw')
    or (p_scope = 'tenant' and p_subject_ref is not null)
    or (p_scope = 'candidate' and p_subject_ref is null)
    or p_consent_version is null or p_consent_version !~ '^[A-Za-z0-9._:-]{1,64}$'
    or p_evidence_ref is null or p_evidence_ref !~ '^[A-Za-z0-9._:-]{3,128}$'
    or p_evidence_ref_hash is null or p_evidence_ref_hash !~ '^[0-9a-f]{64}$'
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$'
    or p_request_hash is null or p_request_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid AI consent mutation request' using errcode = '22023';
  end if;

  -- Serialize with AI authorization/reservation so a withdrawal that wins this
  -- tenant lock is observed by every later generation authorization.
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  if not exists (
    select 1 from public.workspace_memberships m
    where m.tenant_id = p_tenant_id and m.user_id = p_actor_id and m.status = 'active'
  ) then
    raise exception 'Active tenant membership is required' using errcode = '42501';
  end if;

  select * into v_event from public.ai_processing_consent_events e
  where e.tenant_id = p_tenant_id and e.idempotency_key = p_idempotency_key
  for update;
  if found then
    if v_event.request_hash <> p_request_hash then
      raise exception 'AI consent idempotency key was reused with different content' using errcode = '23505';
    end if;
    return jsonb_build_object('allowed', true, 'duplicate', true, 'scope', v_event.scope,
      'subjectRef', v_event.subject_ref, 'status', v_event.status, 'consentVersion', v_event.consent_version,
      'auditReference', v_event.id, 'recordedAt', v_event.created_at);
  end if;

  if p_scope = 'candidate' and not exists (
    select 1
    from public.workspace_stores ws
    cross join lateral jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(ws.payload -> 'candidates') = 'array'
        then ws.payload -> 'candidates' else '[]'::jsonb end
    ) as candidates(candidate)
    where ws.tenant_id = p_tenant_id and ws.store_key = 'workspace'
      and lower(candidates.candidate ->> 'id') = lower(p_subject_ref::text)
  ) then
    raise exception 'Candidate does not exist in this tenant workspace' using errcode = 'P0002';
  end if;

  v_status := case when p_action = 'grant' then 'granted' else 'withdrawn' end;
  if p_scope = 'tenant' then
    insert into public.tenant_ai_processing_consents as existing_consent
      (tenant_id, purpose, status, consent_version, evidence_ref, actor_id, granted_at, withdrawn_at, updated_at)
    values (p_tenant_id, 'external_ai_processing', v_status, p_consent_version, p_evidence_ref, p_actor_id,
      case when p_action = 'grant' then v_now else null end,
      case when p_action = 'withdraw' then v_now else null end, v_now)
    on conflict (tenant_id, purpose) do update set
      status = excluded.status, consent_version = excluded.consent_version, evidence_ref = excluded.evidence_ref,
      actor_id = excluded.actor_id,
      granted_at = case when excluded.status = 'granted' then v_now else existing_consent.granted_at end,
      withdrawn_at = case when excluded.status = 'withdrawn' then v_now else null end, updated_at = v_now;
  else
    insert into public.ai_processing_consents as existing_consent
      (tenant_id, subject_ref, purpose, status, consent_version, evidence_ref, actor_id, granted_at, withdrawn_at, updated_at)
    values (p_tenant_id, p_subject_ref, 'external_ai_processing', v_status, p_consent_version, p_evidence_ref, p_actor_id,
      case when p_action = 'grant' then v_now else null end,
      case when p_action = 'withdraw' then v_now else null end, v_now)
    on conflict (tenant_id, subject_ref, purpose) do update set
      status = excluded.status, consent_version = excluded.consent_version, evidence_ref = excluded.evidence_ref,
      actor_id = excluded.actor_id,
      granted_at = case when excluded.status = 'granted' then v_now else existing_consent.granted_at end,
      withdrawn_at = case when excluded.status = 'withdrawn' then v_now else null end, updated_at = v_now;
  end if;

  insert into public.ai_processing_consent_events
    (tenant_id, scope, subject_ref, purpose, action, status, consent_version, evidence_ref_hash, actor_id, idempotency_key, request_hash)
  values (p_tenant_id, p_scope, p_subject_ref, 'external_ai_processing', p_action, v_status,
    p_consent_version, p_evidence_ref_hash, p_actor_id, p_idempotency_key, p_request_hash)
  returning * into v_event;

  return jsonb_build_object('allowed', true, 'duplicate', false, 'scope', v_event.scope,
    'subjectRef', v_event.subject_ref, 'status', v_event.status, 'consentVersion', v_event.consent_version,
    'auditReference', v_event.id, 'recordedAt', v_event.created_at);
end;
$$;

create or replace function public.recruitos_read_ai_processing_consent(
  p_tenant_id uuid, p_actor_id text, p_subject_ref uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_tenant public.tenant_ai_processing_consents%rowtype;
  v_candidate public.ai_processing_consents%rowtype;
begin
  if p_tenant_id is null or p_actor_id is null or char_length(btrim(p_actor_id)) not between 1 and 128 then
    raise exception 'Invalid AI consent read request' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.workspace_memberships m
    where m.tenant_id = p_tenant_id and m.user_id = p_actor_id and m.status = 'active'
  ) then
    raise exception 'Active tenant membership is required' using errcode = '42501';
  end if;
  select * into v_tenant from public.tenant_ai_processing_consents c
  where c.tenant_id = p_tenant_id and c.purpose = 'external_ai_processing';
  if p_subject_ref is not null then
    select * into v_candidate from public.ai_processing_consents c
    where c.tenant_id = p_tenant_id and c.subject_ref = p_subject_ref and c.purpose = 'external_ai_processing';
  end if;
  return jsonb_build_object(
    'tenant', jsonb_build_object('status', coalesce(v_tenant.status, 'missing'),
      'consentVersion', v_tenant.consent_version, 'grantedAt', v_tenant.granted_at,
      'withdrawnAt', v_tenant.withdrawn_at, 'updatedAt', v_tenant.updated_at),
    'candidate', case when p_subject_ref is null then null else jsonb_build_object(
      'subjectRef', p_subject_ref, 'status', coalesce(v_candidate.status, 'missing'),
      'consentVersion', v_candidate.consent_version, 'grantedAt', v_candidate.granted_at,
      'withdrawnAt', v_candidate.withdrawn_at, 'updatedAt', v_candidate.updated_at
    ) end
  );
end;
$$;

create or replace function public.recruitos_authorize_ai_processing(
  p_tenant_id uuid, p_actor_id text, p_generation_id uuid,
  p_task text, p_provider text, p_purpose text, p_subject_refs uuid[] default '{}'
) returns jsonb
language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare
  v_allowed boolean := false;
  v_audit public.ai_processing_audit_events%rowtype;
  v_refs uuid[] := coalesce(p_subject_refs, '{}'::uuid[]);
  v_candidate_refs_exist boolean := true;
begin
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
    or p_generation_id is null or p_task is null or p_task not in ('match','jd','cv','email')
    or p_provider is distinct from 'gemini' or p_purpose is distinct from 'external_ai_processing'
    or cardinality(v_refs) > 50 or (cardinality(v_refs) = 0 and p_task <> 'jd')
    or cardinality(v_refs) <> (select count(distinct x) from unnest(v_refs) x) then
    raise exception 'Invalid AI processing consent request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = p_tenant_id and m.user_id = p_actor_id and m.status = 'active') then
    raise exception 'Active tenant membership is required' using errcode = '42501';
  end if;
  if cardinality(v_refs) > 0 then
    v_candidate_refs_exist := not exists (
      select 1 from unnest(v_refs) r(subject_ref)
      where not exists (
        select 1 from public.workspace_stores ws
        cross join lateral jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(ws.payload -> 'candidates') = 'array'
            then ws.payload -> 'candidates' else '[]'::jsonb end
        ) as candidates(candidate)
        where ws.tenant_id = p_tenant_id and ws.store_key = 'workspace'
          and lower(candidates.candidate ->> 'id') = lower(r.subject_ref::text)
      )
    );
  end if;
  v_allowed := v_candidate_refs_exist and exists (
    select 1 from public.tenant_ai_processing_consents tc
    where tc.tenant_id = p_tenant_id and tc.purpose = p_purpose and tc.status = 'granted'
      and tc.withdrawn_at is null and tc.evidence_ref <> '' and tc.consent_version <> ''
  ) and (
    cardinality(v_refs) = 0 or not exists (
      select 1 from unnest(v_refs) r(subject_ref) where not exists (
        select 1 from public.ai_processing_consents c where c.tenant_id = p_tenant_id and c.subject_ref = r.subject_ref
          and c.purpose = p_purpose and c.status = 'granted' and c.withdrawn_at is null and c.evidence_ref <> '' and c.consent_version <> ''
      )
    )
  );
  insert into public.ai_processing_audit_events (tenant_id, actor_id, generation_id, task, provider, purpose, subject_refs, allowed)
  values (p_tenant_id, p_actor_id, p_generation_id, p_task, p_provider, p_purpose, v_refs, v_allowed)
  on conflict (tenant_id, generation_id, purpose) do nothing;
  select * into v_audit from public.ai_processing_audit_events a
  where a.tenant_id = p_tenant_id and a.generation_id = p_generation_id and a.purpose = p_purpose;
  if v_audit.actor_id <> p_actor_id or v_audit.task <> p_task or v_audit.provider <> p_provider
    or v_audit.subject_refs is distinct from v_refs or v_audit.allowed <> v_allowed then
    raise exception 'AI processing consent idempotency conflict' using errcode = '23505';
  end if;
  return jsonb_build_object('allowed', v_audit.allowed, 'auditReference', v_audit.id,
    'reason', case when v_audit.allowed then null else 'EXTERNAL_AI_PROCESSING_CONSENT_REQUIRED' end);
end;
$$;

revoke all on table public.ai_processing_consent_events from public, anon, authenticated, service_role;
revoke all on function public.recruitos_set_ai_processing_consent(uuid,text,text,uuid,text,text,text,text,text,text) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_read_ai_processing_consent(uuid,text,uuid) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_authorize_ai_processing(uuid,text,uuid,text,text,text,uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.recruitos_set_ai_processing_consent(uuid,text,text,uuid,text,text,text,text,text,text) to service_role;
grant execute on function public.recruitos_read_ai_processing_consent(uuid,text,uuid) to service_role;
grant execute on function public.recruitos_authorize_ai_processing(uuid,text,uuid,text,text,text,uuid[]) to service_role;

comment on table public.ai_processing_consent_events is
  'Append-only, tenant-scoped audit of explicit external-AI consent grants and withdrawals. Stores only a hash of the evidence reference, not evidence content.';
