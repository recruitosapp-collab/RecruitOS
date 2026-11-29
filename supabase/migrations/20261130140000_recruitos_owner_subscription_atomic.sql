-- Atomic owner-authorized trial start, expiry persistence and free-plan downgrade.
-- Source-only until isolated Preview tenant, backup and rollback gates are proven.
do $migration$
begin
  if pg_catalog.to_regclass('public.agencies') is null
    or pg_catalog.to_regclass('public.workspace_memberships') is null
    or pg_catalog.to_regclass('public.workspace_stores') is null then
    raise exception 'Workspace subscription dependencies must exist before this migration';
  end if;
end;
$migration$;

create or replace function public.recruitos_owner_update_workspace_subscription(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_action text,
  p_plan_id text,
  p_audit_event jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_now_iso text;
  v_trial_end_iso text;
  v_trial_end_text text;
  v_trial_end timestamptz;
  v_settings jsonb;
  v_billing jsonb;
  v_subscription jsonb;
  v_users jsonb;
  v_audit jsonb;
  v_status text;
  v_trial_used boolean := false;
  v_cancelled_at jsonb;
  v_expected_fields jsonb;
  v_expected_action text;
  v_expected_entity_type text;
  v_expected_entity_id text;
begin
  if p_tenant_id is null or p_actor_id is null
    or p_action is null or p_action not in ('start_trial', 'switch_to_free', 'expire_trial') then
    raise exception 'Invalid workspace subscription mutation arguments' using errcode = '22023';
  end if;
  if (p_action = 'start_trial' and (p_plan_id is null or p_plan_id not in ('starter', 'growth', 'professional')))
    or (p_action in ('switch_to_free', 'expire_trial') and p_plan_id is not null) then
    raise exception 'Invalid workspace subscription plan' using errcode = '22023';
  end if;
  if pg_catalog.jsonb_typeof(p_audit_event) is distinct from 'object'
    or lower(coalesce(p_audit_event ->> 'actorId', '')) <> p_actor_id::text
    or coalesce(p_audit_event ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or pg_catalog.jsonb_typeof(p_audit_event -> 'actorName') is distinct from 'string'
    or pg_catalog.char_length(p_audit_event ->> 'actorName') not between 1 and 100
    or coalesce(p_audit_event ->> 'at', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$' then
    raise exception 'Workspace subscription audit event is invalid' using errcode = '22023';
  end if;
  if p_action = 'start_trial' then
    v_expected_action := 'started';
    v_expected_entity_type := 'Subscription trial';
    v_expected_entity_id := p_plan_id;
    v_expected_fields := pg_catalog.to_jsonb(array['status', 'planId', 'trialStartedAt', 'trialEndsAt']::text[]);
  elsif p_action = 'expire_trial' then
    v_expected_action := 'expired';
    v_expected_entity_type := 'Subscription';
    v_expected_entity_id := 'workspace';
    v_expected_fields := pg_catalog.to_jsonb(array['status', 'planId']::text[]);
  else
    v_expected_action := 'changed';
    v_expected_entity_type := 'Subscription';
    v_expected_entity_id := 'workspace';
    v_expected_fields := pg_catalog.to_jsonb(array['status', 'planId']::text[]);
  end if;
  if coalesce(p_audit_event ->> 'action', '') <> v_expected_action
    or coalesce(p_audit_event ->> 'entityType', '') <> v_expected_entity_type
    or coalesce(p_audit_event ->> 'entityId', '') <> v_expected_entity_id
    or p_audit_event -> 'changedFields' is distinct from v_expected_fields then
    raise exception 'Workspace subscription audit fields do not match the mutation' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('workspace-subscription:' || p_tenant_id::text));
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'Workspace not found' using errcode = 'P0002';
  end if;

  perform 1 from public.workspace_memberships
  where tenant_id = p_tenant_id and user_id = p_actor_id::text
    and role_key = 'owner' and status = 'active'
  for share;
  if not found then
    raise exception 'Active workspace owner membership is required' using errcode = '42501';
  end if;

  select payload into v_users from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'users'
  for update;
  if not found or pg_catalog.jsonb_typeof(v_users) is distinct from 'array'
    or not exists (
      select 1 from pg_catalog.jsonb_array_elements(v_users) as member
      where lower(member ->> 'id') = p_actor_id::text
        and member -> 'active' = 'true'::jsonb
        and member -> 'isOwner' = 'true'::jsonb
    ) then
    raise exception 'Active workspace owner is required' using errcode = '42501';
  end if;

  select payload into v_settings from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'settings'
  for update;
  if not found then
    v_settings := '{}'::jsonb;
  elsif pg_catalog.jsonb_typeof(v_settings) is distinct from 'object' then
    raise exception 'Workspace settings store is invalid' using errcode = '22023';
  end if;

  v_billing := coalesce(v_settings -> 'billing', '{}'::jsonb);
  if v_billing = 'null'::jsonb then v_billing := '{}'::jsonb;
  elsif pg_catalog.jsonb_typeof(v_billing) is distinct from 'object' then
    raise exception 'Workspace billing settings are invalid' using errcode = '22023';
  end if;
  v_subscription := coalesce(v_billing -> 'subscription', '{}'::jsonb);
  if v_subscription = 'null'::jsonb then v_subscription := '{}'::jsonb;
  elsif pg_catalog.jsonb_typeof(v_subscription) is distinct from 'object' then
    raise exception 'Workspace subscription is invalid' using errcode = '22023';
  end if;

  v_status := v_subscription ->> 'status';
  if v_status is null or v_status <> all(array['free', 'trialing', 'active', 'past_due', 'grace_period', 'cancelled', 'expired']::text[]) then
    v_status := 'free';
  end if;
  v_trial_used := (
    v_subscription -> 'trialUsed' is not null
    and v_subscription -> 'trialUsed' not in ('false'::jsonb, 'null'::jsonb, '0'::jsonb, '""'::jsonb)
  ) or coalesce(v_subscription ->> 'trialStartedAt', '') <> '';

  if p_action = 'start_trial' then
    if v_trial_used then
      return pg_catalog.jsonb_build_object('saved', false, 'reason', 'trial_already_used');
    end if;
    if v_status not in ('free', 'expired') then
      return pg_catalog.jsonb_build_object('saved', false, 'reason', 'subscription_exists');
    end if;
    v_now_iso := pg_catalog.to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    v_trial_end_iso := pg_catalog.to_char((v_now + interval '14 days') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    v_subscription := pg_catalog.jsonb_build_object(
      'status', 'trialing', 'planId', p_plan_id, 'billingInterval', null,
      'trialStartedAt', v_now_iso, 'trialEndsAt', v_trial_end_iso, 'trialUsed', true,
      'startedAt', v_now_iso, 'currentPeriodStart', v_now_iso, 'currentPeriodEnd', v_trial_end_iso,
      'cancelledAt', null, 'updatedAt', v_now_iso
    );
  elsif p_action = 'expire_trial' then
    if v_status <> 'trialing' then
      return pg_catalog.jsonb_build_object('saved', false, 'reason', 'not_expired');
    end if;
    v_trial_end_text := v_subscription ->> 'trialEndsAt';
    if coalesce(v_trial_end_text, '') = '' then
      return pg_catalog.jsonb_build_object('saved', false, 'reason', 'not_expired');
    end if;
    begin
      v_trial_end := v_trial_end_text::timestamptz;
    exception when others then
      return pg_catalog.jsonb_build_object('saved', false, 'reason', 'not_expired');
    end;
    if v_trial_end > v_now then
      return pg_catalog.jsonb_build_object('saved', false, 'reason', 'not_expired');
    end if;
    v_now_iso := pg_catalog.to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    v_subscription := v_subscription || pg_catalog.jsonb_build_object(
      'status', 'expired',
      'planId', 'free',
      'currentPeriodEnd', v_subscription -> 'trialEndsAt',
      'updatedAt', v_now_iso
    );
  else
    v_now_iso := pg_catalog.to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    v_cancelled_at := case when v_status = 'trialing'
      then pg_catalog.to_jsonb(v_now_iso)
      else coalesce(v_subscription -> 'cancelledAt', 'null'::jsonb) end;
    v_subscription := v_subscription || pg_catalog.jsonb_build_object(
      'status', 'free', 'planId', 'free', 'billingInterval', null,
      'trialUsed', v_trial_used, 'currentPeriodStart', v_now_iso,
      'currentPeriodEnd', null, 'cancelledAt', v_cancelled_at, 'updatedAt', v_now_iso
    );
  end if;

  v_billing := pg_catalog.jsonb_set(v_billing, '{planId}', pg_catalog.to_jsonb(v_subscription ->> 'planId'), true);
  v_billing := pg_catalog.jsonb_set(v_billing, '{subscription}', v_subscription, true);
  v_settings := pg_catalog.jsonb_set(v_settings, '{billing}', v_billing, true);

  select payload into v_audit from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'audit-events'
  for update;
  if not found then v_audit := '[]'::jsonb;
  elsif pg_catalog.jsonb_typeof(v_audit) is distinct from 'array' then
    raise exception 'Workspace audit store is invalid' using errcode = '22023';
  end if;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'settings', v_settings, v_now)
  on conflict (tenant_id, store_key) do update set payload = excluded.payload, updated_at = excluded.updated_at;
  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'audit-events', v_audit || pg_catalog.jsonb_build_array(p_audit_event), v_now)
  on conflict (tenant_id, store_key) do update set payload = excluded.payload, updated_at = excluded.updated_at;

  return pg_catalog.jsonb_build_object('saved', true, 'subscription', v_subscription, 'reason', null);
end;
$function$;

revoke all on function public.recruitos_owner_update_workspace_subscription(uuid, uuid, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.recruitos_owner_update_workspace_subscription(uuid, uuid, text, text, jsonb)
  to service_role;
comment on function public.recruitos_owner_update_workspace_subscription(uuid, uuid, text, text, jsonb) is
  'Atomically verifies active tenant-owner membership and user record, starts one no-card trial, persists expired-trial downgrade, or switches to free, and appends the matching audit event.';
