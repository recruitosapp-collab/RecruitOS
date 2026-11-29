-- Atomic platform-admin workspace plan and trial mutations.
-- Source-only until isolated Preview tenant, backup and rollback gates are proven.
do $migration$
begin
  if pg_catalog.to_regclass('public.agencies') is null
    or pg_catalog.to_regclass('public.platform_admins') is null
    or pg_catalog.to_regclass('public.platform_admin_audit_events') is null
    or pg_catalog.to_regclass('public.workspace_stores') is null
    or pg_catalog.to_regclass('public.ai_credit_ledger') is null then
    raise exception 'Platform-admin subscription dependencies must exist before this migration';
  end if;
end;
$migration$;

create or replace function public.recruitos_platform_admin_update_workspace_subscription(
  p_actor_email text,
  p_target_tenant_id uuid,
  p_action text,
  p_plan_id text,
  p_trial_days integer,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_actor_email text := pg_catalog.lower(pg_catalog.btrim(p_actor_email));
  v_reason text := case when p_reason is null then null else pg_catalog.btrim(p_reason) end;
  v_settings jsonb;
  v_billing jsonb;
  v_subscription jsonb;
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_now_iso text;
  v_trial_end_iso text;
  v_trial_end timestamptz;
  v_cancelled_at jsonb;
  v_result jsonb;
  v_audit_action text;
  v_entity_type text;
  v_audit_event_id uuid;
begin
  if v_actor_email is null or pg_catalog.char_length(v_actor_email) > 254
    or v_actor_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    or p_target_tenant_id is null
    or p_action is null or p_action not in ('set_plan', 'extend_trial', 'end_trial') then
    raise exception 'Invalid platform-admin subscription arguments' using errcode = '22023';
  end if;
  if v_reason is null or pg_catalog.char_length(v_reason) < 3
    or pg_catalog.char_length(v_reason) > 300 or v_reason ~ '[[:cntrl:]]' then
    raise exception 'A reason between 3 and 300 characters is required' using errcode = '22023';
  end if;
  if p_action = 'set_plan' then
    if p_plan_id is null or p_plan_id not in ('free', 'starter', 'growth', 'professional', 'enterprise') or p_trial_days is not null then
      raise exception 'Choose a valid RecruitOS plan' using errcode = '22023';
    end if;
  elsif p_action = 'extend_trial' then
    if p_plan_id is not null or p_trial_days is null or p_trial_days < 1 or p_trial_days > 30 then
      raise exception 'Trial extension must be 1 to 30 days' using errcode = '22023';
    end if;
  elsif p_plan_id is not null or p_trial_days is not null then
    raise exception 'Trial end does not accept plan or day values' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('platform-workspace-subscription:' || p_target_tenant_id::text));

  -- Re-check and lock the active global platform-admin row in the same transaction.
  perform 1
  from public.platform_admins
  where email = v_actor_email and status = 'active'
  for share;
  if not found then
    raise exception 'Active platform-admin access is required' using errcode = '42501';
  end if;

  perform 1
  from public.agencies
  where id = p_target_tenant_id
  for update;
  if not found then
    raise exception 'Workspace not found' using errcode = 'P0002';
  end if;

  select payload into v_settings
  from public.workspace_stores
  where tenant_id = p_target_tenant_id and store_key = 'settings'
  for update;
  if not found then
    v_settings := '{}'::jsonb;
  elsif pg_catalog.jsonb_typeof(v_settings) is distinct from 'object' then
    raise exception 'Workspace settings store is invalid' using errcode = '22023';
  end if;

  v_billing := coalesce(v_settings -> 'billing', '{}'::jsonb);
  if v_billing = 'null'::jsonb then
    v_billing := '{}'::jsonb;
  elsif pg_catalog.jsonb_typeof(v_billing) is distinct from 'object' then
    raise exception 'Workspace billing settings are invalid' using errcode = '22023';
  end if;
  v_subscription := coalesce(v_billing -> 'subscription', '{}'::jsonb);
  if v_subscription = 'null'::jsonb then
    v_subscription := '{}'::jsonb;
  elsif pg_catalog.jsonb_typeof(v_subscription) is distinct from 'object' then
    raise exception 'Workspace subscription is invalid' using errcode = '22023';
  end if;
  v_now_iso := pg_catalog.to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  if p_action = 'set_plan' then
    if p_plan_id = 'free' then
      v_cancelled_at := case
        when v_subscription ->> 'status' = 'trialing' then pg_catalog.to_jsonb(v_now_iso)
        else coalesce(v_subscription -> 'cancelledAt', 'null'::jsonb)
      end;
      v_subscription := v_subscription || pg_catalog.jsonb_build_object(
        'status', 'free', 'planId', 'free', 'billingInterval', null,
        'currentPeriodStart', v_now_iso, 'currentPeriodEnd', null,
        'cancelledAt', v_cancelled_at, 'updatedAt', v_now_iso
      );
    else
      v_subscription := v_subscription || pg_catalog.jsonb_build_object(
        'status', 'active', 'planId', p_plan_id, 'billingInterval', null,
        'startedAt', coalesce(v_subscription ->> 'startedAt', v_now_iso),
        'currentPeriodStart', v_now_iso, 'currentPeriodEnd', null,
        'cancelledAt', null, 'updatedAt', v_now_iso
      );
    end if;
    v_billing := pg_catalog.jsonb_set(v_billing, '{planId}', pg_catalog.to_jsonb(p_plan_id), true);
    v_billing := pg_catalog.jsonb_set(v_billing, '{platformPlanOverrideReason}', pg_catalog.to_jsonb(v_reason), true);
    v_billing := pg_catalog.jsonb_set(v_billing, '{platformPlanOverrideByEmail}', pg_catalog.to_jsonb(v_actor_email), true);
    v_audit_action := 'change_workspace_plan';
    v_entity_type := 'WorkspacePlan';
    v_result := pg_catalog.jsonb_build_object(
      'planId', p_plan_id,
      'subscriptionStatus', v_subscription ->> 'status',
      'updatedAt', v_now_iso
    );
  elsif p_action = 'extend_trial' then
    if v_subscription ->> 'status' is distinct from 'trialing'
      or coalesce(v_subscription ->> 'trialEndsAt', '') = '' then
      raise exception 'Only an active trial can be extended' using errcode = '22023';
    end if;
    begin
      v_trial_end := (v_subscription ->> 'trialEndsAt')::timestamptz;
    exception when others then
      raise exception 'Workspace trial end date is invalid' using errcode = '22023';
    end;
    if v_trial_end <= v_now then
      raise exception 'Only an unexpired trial can be extended' using errcode = '22023';
    end if;
    v_trial_end := v_trial_end + pg_catalog.make_interval(days => p_trial_days);
    v_trial_end_iso := pg_catalog.to_char(v_trial_end at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    v_subscription := v_subscription || pg_catalog.jsonb_build_object(
      'trialEndsAt', v_trial_end_iso,
      'currentPeriodEnd', v_trial_end_iso,
      'updatedAt', v_now_iso
    );
    v_billing := pg_catalog.jsonb_set(v_billing, '{platformTrialOverrideReason}', pg_catalog.to_jsonb(v_reason), true);
    v_billing := pg_catalog.jsonb_set(v_billing, '{platformTrialOverrideByEmail}', pg_catalog.to_jsonb(v_actor_email), true);
    v_audit_action := 'extend_workspace_trial';
    v_entity_type := 'WorkspaceTrial';
    v_result := pg_catalog.jsonb_build_object(
      'action', 'extend',
      'trialEndsAt', v_trial_end_iso,
      'status', 'trialing',
      'updatedAt', v_now_iso
    );
  else
    if v_subscription ->> 'status' is distinct from 'trialing'
      or coalesce(v_subscription ->> 'trialEndsAt', '') = '' then
      raise exception 'Only an active trial can be ended' using errcode = '22023';
    end if;
    begin
      v_trial_end := (v_subscription ->> 'trialEndsAt')::timestamptz;
    exception when others then
      raise exception 'Workspace trial end date is invalid' using errcode = '22023';
    end;
    if v_trial_end <= v_now then
      raise exception 'Only an unexpired trial can be ended' using errcode = '22023';
    end if;
    v_subscription := v_subscription || pg_catalog.jsonb_build_object(
      'status', 'free', 'planId', 'free', 'billingInterval', null,
      'currentPeriodStart', v_now_iso, 'currentPeriodEnd', null,
      'cancelledAt', v_now_iso, 'updatedAt', v_now_iso
    );
    v_billing := pg_catalog.jsonb_set(v_billing, '{planId}', '"free"'::jsonb, true);
    v_billing := pg_catalog.jsonb_set(v_billing, '{platformTrialOverrideReason}', pg_catalog.to_jsonb(v_reason), true);
    v_billing := pg_catalog.jsonb_set(v_billing, '{platformTrialOverrideByEmail}', pg_catalog.to_jsonb(v_actor_email), true);
    v_audit_action := 'end_workspace_trial';
    v_entity_type := 'WorkspaceTrial';
    v_result := pg_catalog.jsonb_build_object(
      'action', 'end',
      'trialEndsAt', coalesce(v_subscription -> 'trialEndsAt', 'null'::jsonb),
      'status', 'free',
      'updatedAt', v_now_iso
    );
  end if;

  v_billing := pg_catalog.jsonb_set(v_billing, '{subscription}', v_subscription, true);
  v_settings := pg_catalog.jsonb_set(v_settings, '{billing}', v_billing, true);

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_target_tenant_id, 'settings', v_settings, v_now)
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  insert into public.platform_admin_audit_events (
    actor_email, action, entity_type, entity_id, target_tenant_id, details
  ) values (
    v_actor_email,
    v_audit_action,
    v_entity_type,
    p_target_tenant_id::text,
    p_target_tenant_id,
    pg_catalog.jsonb_build_object('action', p_action, 'reason', v_reason, 'result', v_result)
  ) returning id into v_audit_event_id;

  return pg_catalog.jsonb_build_object('result', v_result, 'auditEventId', v_audit_event_id);
end;
$function$;

revoke all on function public.recruitos_platform_admin_update_workspace_subscription(text, uuid, text, text, integer, text)
  from public, anon, authenticated;
grant execute on function public.recruitos_platform_admin_update_workspace_subscription(text, uuid, text, text, integer, text)
  to service_role;

comment on function public.recruitos_platform_admin_update_workspace_subscription(text, uuid, text, text, integer, text) is
  'Atomically verifies active platform-admin authority, locks the target tenant subscription, updates plan/trial settings, and records the platform audit event.';


-- Atomically adjust a tenant's platform-admin credit bucket and append its audit event.
create or replace function public.recruitos_platform_admin_adjust_workspace_ai_credits(
  p_actor_email text,
  p_target_tenant_id uuid,
  p_credits_delta integer,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_actor_email text := pg_catalog.lower(pg_catalog.btrim(p_actor_email));
  v_reason text := case when p_reason is null then null else pg_catalog.btrim(p_reason) end;
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_admin_balance bigint := 0;
  v_entry public.ai_credit_ledger%rowtype;
  v_duplicate boolean := false;
  v_audit_event_id uuid;
begin
  if v_actor_email is null or pg_catalog.char_length(v_actor_email) > 254
    or v_actor_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    or p_target_tenant_id is null or p_credits_delta is null
    or p_credits_delta = 0 or p_credits_delta < -10000 or p_credits_delta > 10000
    or p_idempotency_key is null
    or p_idempotency_key !~ '^platform-admin:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'Invalid platform-admin AI credit adjustment arguments' using errcode = '22023';
  end if;
  if v_reason is null or pg_catalog.char_length(v_reason) < 3
    or pg_catalog.char_length(v_reason) > 300 or v_reason ~ '[[:cntrl:]]' then
    raise exception 'A reason between 3 and 300 characters is required' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('ai-credit-ledger:' || p_target_tenant_id::text));
  perform 1 from public.platform_admins
  where email = v_actor_email and status = 'active'
  for share;
  if not found then
    raise exception 'Active platform-admin access is required' using errcode = '42501';
  end if;
  perform 1 from public.agencies where id = p_target_tenant_id for update;
  if not found then
    raise exception 'Workspace not found' using errcode = 'P0002';
  end if;

  -- Resolve an identical retry before checking the remaining balance.
  select * into v_entry from public.ai_credit_ledger
  where tenant_id = p_target_tenant_id and idempotency_key = p_idempotency_key
  for update;
  if found then
    if v_entry.entry_type <> 'admin_adjustment' or v_entry.bucket <> 'admin'
      or v_entry.credits_delta <> p_credits_delta or v_entry.reason <> v_reason
      or lower(coalesce(v_entry.actor_id, '')) <> v_actor_email then
      raise exception 'AI credit idempotency key was reused with different content' using errcode = '23505';
    end if;
    v_duplicate := true;
    select id into v_audit_event_id from public.platform_admin_audit_events
    where target_tenant_id = p_target_tenant_id
      and action = 'adjust_workspace_ai_credits'
      and details ->> 'idempotencyKey' = p_idempotency_key
    order by created_at desc limit 1;
    if v_audit_event_id is null then
      raise exception 'AI credit adjustment audit record is missing' using errcode = '55000';
    end if;
    return pg_catalog.jsonb_build_object('duplicate', true, 'entry', pg_catalog.to_jsonb(v_entry), 'auditEventId', v_audit_event_id);
  end if;

  if p_credits_delta < 0 then
    select coalesce(sum(credits_delta), 0)::bigint into v_admin_balance
    from public.ai_credit_ledger
    where tenant_id = p_target_tenant_id and bucket = 'admin'
      and (expires_at is null or expires_at > v_now);
    if abs(p_credits_delta)::bigint > v_admin_balance then
      raise exception 'Cannot remove more than the existing platform-admin granted credit balance' using errcode = '22023';
    end if;
  end if;

  insert into public.ai_credit_ledger (
    tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, reason, actor_id
  ) values (
    p_target_tenant_id, 'admin_adjustment', 'admin', p_credits_delta,
    pg_catalog.to_char(v_now at time zone 'UTC', 'YYYY-MM'), p_idempotency_key, v_reason, v_actor_email
  ) returning * into v_entry;

  insert into public.platform_admin_audit_events (
    actor_email, action, entity_type, entity_id, target_tenant_id, details
  ) values (
    v_actor_email, 'adjust_workspace_ai_credits', 'AiCreditAdjustment', v_entry.id::text,
    p_target_tenant_id,
    pg_catalog.jsonb_build_object('creditsDelta', p_credits_delta, 'reason', v_reason, 'idempotencyKey', p_idempotency_key)
  ) returning id into v_audit_event_id;

  return pg_catalog.jsonb_build_object('duplicate', false, 'entry', pg_catalog.to_jsonb(v_entry), 'auditEventId', v_audit_event_id);
end;
$function$;

revoke all on function public.recruitos_platform_admin_adjust_workspace_ai_credits(text, uuid, integer, text, text)
  from public, anon, authenticated;
grant execute on function public.recruitos_platform_admin_adjust_workspace_ai_credits(text, uuid, integer, text, text)
  to service_role;
comment on function public.recruitos_platform_admin_adjust_workspace_ai_credits(text, uuid, integer, text, text) is
  'Atomically verifies active platform-admin authority, adjusts the tenant admin-credit bucket with idempotency and balance protection, and records the platform audit event.';
