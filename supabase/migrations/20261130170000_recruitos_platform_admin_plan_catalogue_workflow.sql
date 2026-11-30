-- RecruitOS global plan catalogue workflow.
-- Source-only migration. Do not apply to shared Preview or Production.
do $migration$
begin
  if to_regclass('public.plans') is null
    or to_regclass('public.plan_versions') is null
    or to_regclass('public.platform_admins') is null
    or to_regclass('public.platform_admin_audit_events') is null then
    raise exception 'Plan catalogue workflow dependencies must exist before this migration';
  end if;
end;
$migration$;

alter table public.plan_versions
  add column if not exists draft_revision bigint not null default 1 check (draft_revision > 0),
  add column if not exists updated_at timestamptz not null default statement_timestamp();

create table if not exists public.platform_admin_plan_catalogue_commands (
  actor_email text not null,
  command_type text not null check (command_type in ('save_draft', 'publish')),
  idempotency_key text not null check (length(btrim(idempotency_key)) between 8 and 128),
  request_payload jsonb not null check (jsonb_typeof(request_payload) = 'object'),
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  created_at timestamptz not null default statement_timestamp(),
  primary key (actor_email, command_type, idempotency_key),
  check (actor_email = lower(btrim(actor_email)) and actor_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);

create table if not exists public.recruitos_billing_business_owner_approvers (
  email text primary key,
  status text not null default 'active' check (status in ('active', 'revoked')),
  provisioned_at timestamptz not null default statement_timestamp(),
  provisioned_by_email text not null,
  provisioning_reason text not null check (length(btrim(provisioning_reason)) between 3 and 500),
  check (email = lower(btrim(email)) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  check (provisioned_by_email = lower(btrim(provisioned_by_email)) and provisioned_by_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);

create table if not exists public.recruitos_billing_commercial_approvals (
  id uuid primary key default gen_random_uuid(),
  plan_version_id uuid not null references public.plan_versions(id) on delete restrict,
  approved_by_email text not null,
  approved_at timestamptz not null,
  approval_reference text not null check (length(btrim(approval_reference)) between 3 and 200),
  approved_terms jsonb not null check (jsonb_typeof(approved_terms) = 'object'),
  evidence_sha256 text not null check (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  status text not null default 'approved' check (status in ('approved', 'revoked')),
  consumed_at timestamptz,
  consumed_by_email text,
  created_at timestamptz not null default statement_timestamp(),
  unique (plan_version_id, approval_reference),
  check (approved_by_email = lower(btrim(approved_by_email)) and approved_by_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  check ((consumed_at is null and consumed_by_email is null) or (consumed_at is not null and consumed_by_email is not null)),
  check (consumed_by_email is null or (consumed_by_email = lower(btrim(consumed_by_email)) and consumed_by_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'))
);

create index if not exists recruitos_billing_commercial_approvals_version_idx
  on public.recruitos_billing_commercial_approvals (plan_version_id, approved_at desc)
  where status = 'approved' and consumed_at is null;

alter table public.platform_admin_plan_catalogue_commands enable row level security;
alter table public.platform_admin_plan_catalogue_commands force row level security;
alter table public.recruitos_billing_business_owner_approvers enable row level security;
alter table public.recruitos_billing_business_owner_approvers force row level security;
alter table public.recruitos_billing_commercial_approvals enable row level security;
alter table public.recruitos_billing_commercial_approvals force row level security;

revoke all on table public.platform_admin_plan_catalogue_commands from public, anon, authenticated, service_role;
revoke all on table public.recruitos_billing_business_owner_approvers from public, anon, authenticated, service_role;
revoke all on table public.recruitos_billing_commercial_approvals from public, anon, authenticated, service_role;

comment on table public.recruitos_billing_business_owner_approvers is
  'Server-only allowlist of independent business owners allowed to approve exact immutable RecruitOS plan terms. No approvers are seeded.';
comment on table public.recruitos_billing_commercial_approvals is
  'Server-only, one-use business-owner approval records bound to an exact plan-version terms JSON snapshot. Records are provisioned out-of-band after independent evidence review; no HTTP route creates them.';
comment on table public.platform_admin_plan_catalogue_commands is
  'Server-only idempotency records for global plan draft and publish commands.';

create or replace function public.recruitos_platform_admin_list_plan_catalogue(p_actor_email text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp
as $function$
declare
  v_actor_email text := lower(btrim(p_actor_email));
  v_plans jsonb := '[]'::jsonb;
  v_versions jsonb := '[]'::jsonb;
  v_approver_count integer := 0;
begin
  if v_actor_email is null or length(v_actor_email) > 254
    or v_actor_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Invalid platform-admin actor' using errcode = '22023';
  end if;
  perform 1 from public.platform_admins where email = v_actor_email and status = 'active' for share;
  if not found then raise exception 'Active platform-admin access is required' using errcode = '42501'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'status', p.status, 'createdAt', p.created_at
  ) order by p.id), '[]'::jsonb)
  into v_plans from public.plans p;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', pv.id,
    'planId', pv.plan_id,
    'version', pv.version,
    'status', pv.status,
    'displayName', pv.display_name,
    'currency', pv.currency,
    'monthlyPricePaise', pv.monthly_price_paise,
    'annualPricePaise', pv.annual_price_paise,
    'includedAiCredits', pv.included_ai_credits,
    'enforcementEnabled', pv.enforcement_enabled,
    'trialDays', pv.trial_days,
    'entitlements', pv.entitlements,
    'effectiveAt', pv.effective_at,
    'isPublic', pv.is_public,
    'signupEnabled', pv.signup_enabled,
    'draftRevision', pv.draft_revision,
    'updatedAt', pv.updated_at,
    'publishedAt', pv.published_at,
    'publishedBy', pv.published_by,
    'publicationReason', pv.publication_reason,
    'retiredAt', pv.retired_at,
    'approvalTerms', jsonb_build_object(
      'planId', pv.plan_id, 'version', pv.version, 'displayName', pv.display_name,
      'currency', pv.currency, 'monthlyPricePaise', pv.monthly_price_paise,
      'annualPricePaise', pv.annual_price_paise, 'includedAiCredits', pv.included_ai_credits,
      'enforcementEnabled', pv.enforcement_enabled, 'trialDays', pv.trial_days,
      'entitlements', pv.entitlements, 'effectiveAt', pv.effective_at,
      'isPublic', pv.is_public, 'signupEnabled', pv.signup_enabled
    ),
    'approval', (
      select jsonb_build_object(
        'id', a.id, 'approvedByEmail', a.approved_by_email, 'approvedAt', a.approved_at,
        'approvalReference', a.approval_reference, 'evidenceSha256', a.evidence_sha256
      )
      from public.recruitos_billing_commercial_approvals a
      join public.recruitos_billing_business_owner_approvers bo
        on bo.email = a.approved_by_email and bo.status = 'active'
      where a.plan_version_id = pv.id and a.status = 'approved' and a.consumed_at is null
        and a.approved_at <= statement_timestamp()
        and a.approved_at >= statement_timestamp() - interval '90 days'
        and a.approved_terms = jsonb_build_object(
          'planId', pv.plan_id, 'version', pv.version, 'displayName', pv.display_name,
          'currency', pv.currency, 'monthlyPricePaise', pv.monthly_price_paise,
          'annualPricePaise', pv.annual_price_paise, 'includedAiCredits', pv.included_ai_credits,
          'enforcementEnabled', pv.enforcement_enabled, 'trialDays', pv.trial_days,
          'entitlements', pv.entitlements, 'effectiveAt', pv.effective_at,
          'isPublic', pv.is_public, 'signupEnabled', pv.signup_enabled
        )
      order by a.approved_at desc, a.created_at desc limit 1
    )
  ) order by pv.plan_id, pv.version desc), '[]'::jsonb)
  into v_versions
  from public.plan_versions pv join public.plans p on p.id = pv.plan_id;

  select count(*)::integer into v_approver_count
  from public.recruitos_billing_business_owner_approvers where status = 'active';

  return jsonb_build_object(
    'plans', v_plans, 'versions', v_versions,
    'businessOwnerApprovalProvisioned', v_approver_count > 0
  );
end;
$function$;

create or replace function public.recruitos_platform_admin_save_plan_version_draft(
  p_actor_email text, p_plan_id text, p_display_name text, p_plan_version_id uuid,
  p_expected_revision bigint, p_monthly_price_paise bigint, p_annual_price_paise bigint,
  p_included_ai_credits integer, p_enforcement_enabled boolean, p_trial_days integer,
  p_entitlements jsonb, p_effective_at timestamptz, p_is_public boolean, p_signup_enabled boolean,
  p_reason text, p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp
as $function$
declare
  v_actor_email text := lower(btrim(p_actor_email));
  v_reason text := btrim(p_reason);
  v_plan_status text;
  v_version integer;
  v_plan_version public.plan_versions%rowtype;
  v_request jsonb;
  v_existing_request jsonb;
  v_existing_result jsonb;
  v_result jsonb;
  v_action text;
begin
  if v_actor_email is null or length(v_actor_email) > 254
    or v_actor_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    or p_plan_id is null or p_plan_id !~ '^[a-z][a-z0-9_-]{0,63}$'
    or p_display_name is null or length(btrim(p_display_name)) not between 2 and 120
    or (p_monthly_price_paise is null and p_annual_price_paise is null)
    or (p_monthly_price_paise is not null and p_monthly_price_paise not between 0 and 100000000000)
    or (p_annual_price_paise is not null and p_annual_price_paise not between 0 and 100000000000)
    or p_included_ai_credits is null or p_included_ai_credits not between 0 and 1000000
    or p_enforcement_enabled is null
    or p_trial_days is null or p_trial_days not between 0 and 30
    or p_entitlements is null or jsonb_typeof(p_entitlements) is distinct from 'object'
    or octet_length(p_entitlements::text) > 16000
    or p_is_public is null or p_signup_enabled is null
    or (p_signup_enabled and not p_is_public)
    or v_reason is null or length(v_reason) not between 3 and 300
    or v_reason ~ '[[:cntrl:]]'
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 8 and 128
    or (p_plan_version_id is null and p_expected_revision is not null)
    or (p_plan_version_id is not null and (p_expected_revision is null or p_expected_revision < 1)) then
    raise exception 'Invalid RecruitOS plan draft arguments' using errcode = '22023';
  end if;
  if p_entitlements ? 'features' and jsonb_typeof(p_entitlements -> 'features') is distinct from 'object' then
    raise exception 'Plan features must be a JSON object' using errcode = '22023';
  end if;
  if p_entitlements ? 'limits' and jsonb_typeof(p_entitlements -> 'limits') is distinct from 'object' then
    raise exception 'Plan limits must be a JSON object' using errcode = '22023';
  end if;

  perform 1 from public.platform_admins where email = v_actor_email and status = 'active' for share;
  if not found then raise exception 'Active platform-admin access is required' using errcode = '42501'; end if;

  v_request := jsonb_build_object(
    'planId', p_plan_id, 'displayName', btrim(p_display_name),
    'planVersionId', p_plan_version_id, 'expectedRevision', p_expected_revision,
    'monthlyPricePaise', p_monthly_price_paise, 'annualPricePaise', p_annual_price_paise,
    'includedAiCredits', p_included_ai_credits, 'enforcementEnabled', p_enforcement_enabled,
    'trialDays', p_trial_days, 'entitlements', p_entitlements, 'effectiveAt', p_effective_at,
    'isPublic', p_is_public, 'signupEnabled', p_signup_enabled, 'reason', v_reason
  );

  perform pg_advisory_xact_lock(hashtext('platform-plan-catalogue-save:' || v_actor_email || ':' || p_idempotency_key));
  select request_payload, result into v_existing_request, v_existing_result
  from public.platform_admin_plan_catalogue_commands
  where actor_email = v_actor_email and command_type = 'save_draft' and idempotency_key = p_idempotency_key
  for update;
  if found then
    if v_existing_request is distinct from v_request then
      raise exception 'Plan draft idempotency key was reused with different input' using errcode = '23505';
    end if;
    return v_existing_result || jsonb_build_object('duplicate', true);
  end if;

  perform pg_advisory_xact_lock(hashtext('platform-plan-catalogue-plan:' || p_plan_id));
  insert into public.plans (id, name, status)
  values (p_plan_id, left(btrim(p_display_name), 100), 'draft')
  on conflict (id) do nothing;
  select status into v_plan_status from public.plans where id = p_plan_id for update;
  if not found or v_plan_status = 'retired' then
    raise exception 'RecruitOS plan does not exist or is retired' using errcode = '23514';
  end if;

  if p_plan_version_id is null then
    select coalesce(max(version), 0) + 1 into v_version
    from public.plan_versions where plan_id = p_plan_id;
    insert into public.plan_versions (
      plan_id, version, status, effective_at, currency,
      monthly_price_paise, annual_price_paise, included_ai_credits,
      enforcement_enabled, trial_days, entitlements, display_name,
      is_public, signup_enabled, draft_revision, updated_at
    ) values (
      p_plan_id, v_version, 'draft', coalesce(p_effective_at, statement_timestamp()), 'INR',
      p_monthly_price_paise, p_annual_price_paise, p_included_ai_credits,
      p_enforcement_enabled, p_trial_days, p_entitlements, btrim(p_display_name),
      p_is_public, p_signup_enabled, 1, statement_timestamp()
    ) returning * into v_plan_version;
    v_action := 'plan_version_draft_created';
  else
    select * into v_plan_version from public.plan_versions where id = p_plan_version_id for update;
    if not found then raise exception 'Plan version not found' using errcode = 'P0002'; end if;
    if v_plan_version.plan_id <> p_plan_id or v_plan_version.status <> 'draft' then
      raise exception 'Only the matching draft plan version can be edited' using errcode = '23514';
    end if;
    if v_plan_version.draft_revision <> p_expected_revision then
      raise exception 'Plan draft revision is stale; reload before saving' using errcode = '40001';
    end if;
    update public.plan_versions
    set display_name = btrim(p_display_name),
        monthly_price_paise = p_monthly_price_paise,
        annual_price_paise = p_annual_price_paise,
        included_ai_credits = p_included_ai_credits,
        enforcement_enabled = p_enforcement_enabled,
        trial_days = p_trial_days,
        entitlements = p_entitlements,
        effective_at = coalesce(p_effective_at, statement_timestamp()),
        is_public = p_is_public,
        signup_enabled = p_signup_enabled,
        draft_revision = draft_revision + 1,
        updated_at = statement_timestamp()
    where id = p_plan_version_id returning * into v_plan_version;
    v_action := 'plan_version_draft_updated';
  end if;

  insert into public.platform_admin_audit_events (
    actor_email, action, entity_type, entity_id, target_tenant_id, details
  ) values (
    v_actor_email, v_action, 'PlanVersion', v_plan_version.id::text, null,
    jsonb_build_object('planId', v_plan_version.plan_id, 'version', v_plan_version.version,
      'reason', v_reason, 'idempotencyKey', p_idempotency_key)
  );

  v_result := jsonb_build_object('version', to_jsonb(v_plan_version), 'duplicate', false);
  insert into public.platform_admin_plan_catalogue_commands (
    actor_email, command_type, idempotency_key, request_payload, result
  ) values (v_actor_email, 'save_draft', p_idempotency_key, v_request, v_result);
  return v_result;
end;
$function$;

create or replace function public.recruitos_platform_admin_validate_plan_version(
  p_actor_email text, p_plan_version_id uuid
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp
as $function$
declare
  v_actor_email text := lower(btrim(p_actor_email));
  v_plan_version public.plan_versions%rowtype;
  v_issues jsonb := '[]'::jsonb;
  v_terms jsonb;
  v_approval jsonb;
begin
  if v_actor_email is null or length(v_actor_email) > 254
    or v_actor_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    or p_plan_version_id is null then
    raise exception 'Invalid plan validation request' using errcode = '22023';
  end if;
  perform 1 from public.platform_admins where email = v_actor_email and status = 'active' for share;
  if not found then raise exception 'Active platform-admin access is required' using errcode = '42501'; end if;
  select * into v_plan_version from public.plan_versions where id = p_plan_version_id for share;
  if not found then raise exception 'Plan version not found' using errcode = 'P0002'; end if;

  if v_plan_version.status <> 'draft' then
    v_issues := v_issues || jsonb_build_array('Only draft plan versions can be validated for publication.');
  end if;
  if v_plan_version.display_name is null or length(btrim(v_plan_version.display_name)) not between 2 and 120 then
    v_issues := v_issues || jsonb_build_array('Display name must contain 2 to 120 characters.');
  end if;
  if v_plan_version.monthly_price_paise is null and v_plan_version.annual_price_paise is null then
    v_issues := v_issues || jsonb_build_array('At least one billing interval price is required.');
  end if;
  if v_plan_version.included_ai_credits is null or v_plan_version.included_ai_credits not between 0 and 1000000 then
    v_issues := v_issues || jsonb_build_array('Included AI credits must be between 0 and 1,000,000.');
  end if;
  if v_plan_version.signup_enabled and not v_plan_version.is_public then
    v_issues := v_issues || jsonb_build_array('Signup cannot be enabled for a private plan.');
  end if;
  if jsonb_typeof(v_plan_version.entitlements) is distinct from 'object' then
    v_issues := v_issues || jsonb_build_array('Entitlements must be a JSON object.');
  end if;
  if v_plan_version.entitlements ? 'features' and jsonb_typeof(v_plan_version.entitlements -> 'features') is distinct from 'object' then
    v_issues := v_issues || jsonb_build_array('Entitlement features must be a JSON object.');
  end if;
  if v_plan_version.entitlements ? 'limits' and jsonb_typeof(v_plan_version.entitlements -> 'limits') is distinct from 'object' then
    v_issues := v_issues || jsonb_build_array('Entitlement limits must be a JSON object.');
  end if;

  v_terms := jsonb_build_object(
    'planId', v_plan_version.plan_id, 'version', v_plan_version.version,
    'displayName', v_plan_version.display_name, 'currency', v_plan_version.currency,
    'monthlyPricePaise', v_plan_version.monthly_price_paise, 'annualPricePaise', v_plan_version.annual_price_paise,
    'includedAiCredits', v_plan_version.included_ai_credits, 'enforcementEnabled', v_plan_version.enforcement_enabled,
    'trialDays', v_plan_version.trial_days, 'entitlements', v_plan_version.entitlements,
    'effectiveAt', v_plan_version.effective_at, 'isPublic', v_plan_version.is_public,
    'signupEnabled', v_plan_version.signup_enabled
  );

  select jsonb_build_object(
    'id', a.id, 'approvedByEmail', a.approved_by_email, 'approvedAt', a.approved_at,
    'approvalReference', a.approval_reference, 'evidenceSha256', a.evidence_sha256
  ) into v_approval
  from public.recruitos_billing_commercial_approvals a
  join public.recruitos_billing_business_owner_approvers bo
    on bo.email = a.approved_by_email and bo.status = 'active'
  where a.plan_version_id = v_plan_version.id and a.status = 'approved' and a.consumed_at is null
    and a.approved_at <= statement_timestamp()
    and a.approved_at >= statement_timestamp() - interval '90 days'
    and a.approved_terms = v_terms
  order by a.approved_at desc, a.created_at desc limit 1;

  return jsonb_build_object(
    'versionId', v_plan_version.id, 'valid', jsonb_array_length(v_issues) = 0,
    'issues', v_issues, 'approvalRequired', true, 'approvalAvailable', v_approval is not null,
    'approval', v_approval, 'approvalTerms', v_terms
  );
end;
$function$;

create or replace function public.recruitos_platform_admin_publish_plan_version(
  p_actor_email text, p_plan_version_id uuid, p_approval_record_id uuid,
  p_reason text, p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp
as $function$
declare
  v_actor_email text := lower(btrim(p_actor_email));
  v_reason text := btrim(p_reason);
  v_plan_version public.plan_versions%rowtype;
  v_approval public.recruitos_billing_commercial_approvals%rowtype;
  v_terms jsonb;
  v_request jsonb;
  v_existing_request jsonb;
  v_existing_result jsonb;
  v_result jsonb;
begin
  if v_actor_email is null or length(v_actor_email) > 254
    or v_actor_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    or p_plan_version_id is null or p_approval_record_id is null
    or v_reason is null or length(v_reason) not between 3 and 300 or v_reason ~ '[[:cntrl:]]'
    or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 8 and 128 then
    raise exception 'Invalid plan publication request' using errcode = '22023';
  end if;
  perform 1 from public.platform_admins where email = v_actor_email and status = 'active' for share;
  if not found then raise exception 'Active platform-admin access is required' using errcode = '42501'; end if;

  v_request := jsonb_build_object('planVersionId', p_plan_version_id, 'approvalRecordId', p_approval_record_id, 'reason', v_reason);
  perform pg_advisory_xact_lock(hashtext('platform-plan-catalogue-publish:' || v_actor_email || ':' || p_idempotency_key));
  select request_payload, result into v_existing_request, v_existing_result
  from public.platform_admin_plan_catalogue_commands
  where actor_email = v_actor_email and command_type = 'publish' and idempotency_key = p_idempotency_key
  for update;
  if found then
    if v_existing_request is distinct from v_request then
      raise exception 'Plan publication idempotency key was reused with different input' using errcode = '23505';
    end if;
    return v_existing_result || jsonb_build_object('duplicate', true);
  end if;

  select * into v_plan_version from public.plan_versions where id = p_plan_version_id for update;
  if not found then raise exception 'Plan version not found' using errcode = 'P0002'; end if;
  if v_plan_version.status <> 'draft' then raise exception 'Only a draft plan version can be published' using errcode = '23514'; end if;
  if v_plan_version.display_name is null or length(btrim(v_plan_version.display_name)) not between 2 and 120
    or (v_plan_version.monthly_price_paise is null and v_plan_version.annual_price_paise is null)
    or v_plan_version.included_ai_credits is null or v_plan_version.included_ai_credits not between 0 and 1000000
    or (v_plan_version.signup_enabled and not v_plan_version.is_public)
    or jsonb_typeof(v_plan_version.entitlements) is distinct from 'object'
    or (v_plan_version.entitlements ? 'features' and jsonb_typeof(v_plan_version.entitlements -> 'features') is distinct from 'object')
    or (v_plan_version.entitlements ? 'limits' and jsonb_typeof(v_plan_version.entitlements -> 'limits') is distinct from 'object') then
    raise exception 'Plan version must pass validation before publication' using errcode = '23514';
  end if;

  v_terms := jsonb_build_object(
    'planId', v_plan_version.plan_id, 'version', v_plan_version.version,
    'displayName', v_plan_version.display_name, 'currency', v_plan_version.currency,
    'monthlyPricePaise', v_plan_version.monthly_price_paise, 'annualPricePaise', v_plan_version.annual_price_paise,
    'includedAiCredits', v_plan_version.included_ai_credits, 'enforcementEnabled', v_plan_version.enforcement_enabled,
    'trialDays', v_plan_version.trial_days, 'entitlements', v_plan_version.entitlements,
    'effectiveAt', v_plan_version.effective_at, 'isPublic', v_plan_version.is_public,
    'signupEnabled', v_plan_version.signup_enabled
  );

  select * into v_approval
  from public.recruitos_billing_commercial_approvals a
  where a.id = p_approval_record_id and a.plan_version_id = v_plan_version.id
    and a.status = 'approved' and a.consumed_at is null
    and a.approved_at <= statement_timestamp()
    and a.approved_at >= statement_timestamp() - interval '90 days'
    and a.approved_terms = v_terms
  for update;
  if not found then
    raise exception 'Business-owner approval is missing, expired, consumed or does not match the exact plan terms' using errcode = '23514';
  end if;

  perform 1 from public.recruitos_billing_business_owner_approvers
  where email = v_approval.approved_by_email and status = 'active' for share;
  if not found or v_approval.approved_by_email = v_actor_email then
    raise exception 'A separate active business-owner approval is required' using errcode = '42501';
  end if;

  update public.plans set status = 'active' where id = v_plan_version.plan_id and status <> 'retired';
  if not found then raise exception 'Plan is missing or retired' using errcode = '23514'; end if;

  update public.plan_versions
  set status = 'published', published_at = statement_timestamp(),
      published_by = v_actor_email, publication_reason = v_reason
  where id = v_plan_version.id returning * into v_plan_version;

  update public.recruitos_billing_commercial_approvals
  set consumed_at = statement_timestamp(), consumed_by_email = v_actor_email
  where id = v_approval.id and consumed_at is null;
  if not found then raise exception 'Business-owner approval was already consumed' using errcode = '23514'; end if;

  insert into public.platform_admin_audit_events (
    actor_email, action, entity_type, entity_id, target_tenant_id, details
  ) values (
    v_actor_email, 'plan_version_published', 'PlanVersion', v_plan_version.id::text, null,
    jsonb_build_object(
      'planId', v_plan_version.plan_id, 'version', v_plan_version.version, 'reason', v_reason,
      'approvalRecordId', v_approval.id, 'approvedByEmail', v_approval.approved_by_email,
      'approvalReference', v_approval.approval_reference, 'evidenceSha256', v_approval.evidence_sha256,
      'idempotencyKey', p_idempotency_key
    )
  );

  v_result := jsonb_build_object('version', to_jsonb(v_plan_version), 'approvalRecordId', v_approval.id, 'duplicate', false);
  insert into public.platform_admin_plan_catalogue_commands (
    actor_email, command_type, idempotency_key, request_payload, result
  ) values (v_actor_email, 'publish', p_idempotency_key, v_request, v_result);
  return v_result;
end;
$function$;

revoke all on function public.recruitos_platform_admin_list_plan_catalogue(text) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_platform_admin_save_plan_version_draft(text,text,text,uuid,bigint,bigint,bigint,integer,boolean,integer,jsonb,timestamptz,boolean,boolean,text,text) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_platform_admin_validate_plan_version(text,uuid) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_platform_admin_publish_plan_version(text,uuid,uuid,text,text) from public, anon, authenticated, service_role;

grant execute on function public.recruitos_platform_admin_list_plan_catalogue(text) to service_role;
grant execute on function public.recruitos_platform_admin_save_plan_version_draft(text,text,text,uuid,bigint,bigint,bigint,integer,boolean,integer,jsonb,timestamptz,boolean,boolean,text,text) to service_role;
grant execute on function public.recruitos_platform_admin_validate_plan_version(text,uuid) to service_role;
grant execute on function public.recruitos_platform_admin_publish_plan_version(text,uuid,uuid,text,text) to service_role;
