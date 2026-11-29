-- Tighten the shared subscription/billing owner assertion after the initial lifecycle rollout.
-- Draft only. Apply after the complete AI/Billing migration chain in disposable PostgreSQL staging.

do $migration$
begin
  if pg_catalog.to_regclass('public.workspace_memberships') is null
    or pg_catalog.to_regclass('public.workspace_stores') is null
    or pg_catalog.to_regprocedure('public.recruitos_assert_subscription_owner(uuid,text)') is null then
    raise exception 'Apply the subscription lifecycle owner assertion before this hardening migration';
  end if;
end;
$migration$;

create or replace function public.recruitos_assert_subscription_owner(p_tenant_id uuid, p_actor_id text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if p_tenant_id is null
    or p_actor_id is null
    or length(btrim(p_actor_id)) not between 1 and 128 then
    raise exception 'Invalid subscription actor' using errcode = '22023';
  end if;

  -- A legacy users.isOwner snapshot alone is not authoritative. Require the
  -- same active owner role used by Public API integration management, and lock
  -- the membership row so a concurrent role change cannot race this operation.
  perform 1
  from public.workspace_memberships m
  where m.tenant_id = p_tenant_id
    and m.user_id = p_actor_id
    and m.status = 'active'
    and m.role_key = 'owner'
  for share;

  if not found then
    raise exception 'Active workspace owner membership is required' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.workspace_stores ws
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(ws.payload) = 'array' then ws.payload else '[]'::jsonb end
    ) u
    where ws.tenant_id = p_tenant_id
      and ws.store_key = 'users'
      and u->>'id' = p_actor_id
      and u->>'isOwner' = 'true'
      and u->>'active' = 'true'
  ) then
    raise exception 'Active workspace owner snapshot is required' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.recruitos_assert_subscription_owner(uuid,text) from public, anon, authenticated;
grant execute on function public.recruitos_assert_subscription_owner(uuid,text) to service_role;
comment on function public.recruitos_assert_subscription_owner(uuid,text) is
  'Tenant-bound owner assertion for subscription, billing and AI consent RPCs. Requires active role_key=owner membership plus matching active legacy owner snapshot; locks the membership row.';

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
  -- Consent changes are owner-managed. Reuse the same active owner-role and
  -- same-tenant owner-snapshot check as subscription and billing mutations.
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);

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

revoke all on function public.recruitos_set_ai_processing_consent(uuid,text,text,uuid,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_set_ai_processing_consent(uuid,text,text,uuid,text,text,text,text,text,text) to service_role;
comment on function public.recruitos_set_ai_processing_consent(uuid,text,text,uuid,text,text,text,text,text,text) is
  'Owner-managed tenant/candidate external-AI consent mutation; requires active owner role through the shared subscription owner assertion.';
