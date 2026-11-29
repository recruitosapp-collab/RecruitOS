-- Atomic platform-admin workspace controls mutation.
-- Source-only until isolated Preview tenant, backup and rollback gates are proven.
do $migration$
begin
  if pg_catalog.to_regclass('public.agencies') is null
    or pg_catalog.to_regclass('public.platform_admins') is null
    or pg_catalog.to_regclass('public.platform_workspace_controls') is null
    or pg_catalog.to_regclass('public.platform_admin_audit_events') is null
    or pg_catalog.to_regclass('public.workspace_stores') is null then
    raise exception 'Platform-admin control tables must exist before this migration';
  end if;
end;
$migration$;

create or replace function public.recruitos_platform_admin_update_workspace_controls(
  p_actor_email text,
  p_target_tenant_id uuid,
  p_status text,
  p_feature_overrides jsonb,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_actor_email text := pg_catalog.lower(pg_catalog.btrim(p_actor_email));
  v_reason text := case when p_reason is null then null else pg_catalog.btrim(p_reason) end;
  v_admin_email text;
  v_target_id uuid;
  v_prior public.platform_workspace_controls%rowtype;
  v_controls public.platform_workspace_controls%rowtype;
  v_status text;
  v_feature_overrides jsonb;
  v_suspended_at timestamptz;
  v_suspended_by_email text;
  v_settings jsonb;
  v_billing jsonb;
  v_platform_overrides jsonb;
  v_audit_event_id uuid;
  v_feature_count integer := 0;
begin
  if v_actor_email is null or pg_catalog.char_length(v_actor_email) > 254
    or v_actor_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    or p_target_tenant_id is null then
    raise exception 'Invalid platform-admin workspace control arguments' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('active', 'suspended') then
    raise exception 'Choose active or suspended workspace status' using errcode = '22023';
  end if;
  if p_feature_overrides is not null then
    if pg_catalog.jsonb_typeof(p_feature_overrides) <> 'object' then
      raise exception 'Feature overrides must be a JSON object' using errcode = '22023';
    end if;
    v_feature_count := pg_catalog.jsonb_object_length(p_feature_overrides);
    if v_feature_count > 18 or exists (
      select 1
      from pg_catalog.jsonb_each(p_feature_overrides) as item(key, value)
      where item.key <> all (array[
        'dashboard', 'crm', 'agreements', 'requirements', 'ats', 'interviews', 'placements',
        'replacementTracking', 'invoices', 'collections', 'recruiterManagement', 'vendorManagement',
        'hierarchy', 'rolePermissions', 'reports', 'exports', 'bulkOperations', 'automation'
      ]::text[])
      or not (
        pg_catalog.jsonb_typeof(item.value) = 'boolean'
        or (
          pg_catalog.jsonb_typeof(item.value) = 'string'
          and (item.value #>> '{}') = any(array['basic', 'limited', 'standard', 'full', 'configurable', 'advanced']::text[])
        )
      )
    ) then
      raise exception 'Feature overrides contain an invalid key or value' using errcode = '22023';
    end if;
  end if;
  if v_reason is not null and (
    pg_catalog.char_length(v_reason) < 3
    or pg_catalog.char_length(v_reason) > 300
    or v_reason ~ '[[:cntrl:]]'
  ) then
    raise exception 'Control change reason must be between 3 and 300 characters' using errcode = '22023';
  end if;
  if (p_status is not null or (p_feature_overrides is not null and v_feature_count > 0))
    and (v_reason is null or pg_catalog.char_length(v_reason) < 3) then
    raise exception 'A reason is required for workspace control changes' using errcode = '22023';
  end if;
  if p_status is null and p_feature_overrides is null then
    raise exception 'At least one workspace control change is required' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('platform-workspace-controls:' || p_target_tenant_id::text));

  -- Re-check and lock the active global platform-admin registry row in this transaction.
  select email into v_admin_email
  from public.platform_admins
  where email = v_actor_email and status = 'active'
  for share;
  if not found then
    raise exception 'Active platform-admin access is required' using errcode = '42501';
  end if;

  select id into v_target_id
  from public.agencies
  where id = p_target_tenant_id
  for update;
  if not found then
    raise exception 'Workspace not found' using errcode = 'P0002';
  end if;

  select * into v_prior
  from public.platform_workspace_controls
  where tenant_id = p_target_tenant_id
  for update;
  if not found then
    v_prior.tenant_id := p_target_tenant_id;
    v_prior.status := 'active';
    v_prior.feature_overrides := '{}'::jsonb;
    v_prior.reason := null;
    v_prior.suspended_at := null;
    v_prior.suspended_by_email := null;
  end if;

  v_status := coalesce(p_status, v_prior.status, 'active');
  v_feature_overrides := coalesce(p_feature_overrides, v_prior.feature_overrides, '{}'::jsonb);
  v_reason := coalesce(v_reason, v_prior.reason);
  if v_status = 'suspended' then
    if p_status = 'suspended' and v_prior.status <> 'suspended' then
      v_suspended_at := pg_catalog.statement_timestamp();
    else
      v_suspended_at := coalesce(v_prior.suspended_at, pg_catalog.statement_timestamp());
    end if;
    if p_status = 'suspended' then
      v_suspended_by_email := v_actor_email;
    else
      v_suspended_by_email := coalesce(v_prior.suspended_by_email, v_actor_email);
    end if;
  else
    v_suspended_at := null;
    v_suspended_by_email := null;
  end if;

  insert into public.platform_workspace_controls (
    tenant_id, status, feature_overrides, reason, suspended_at, suspended_by_email, updated_at, updated_by_email
  ) values (
    p_target_tenant_id, v_status, v_feature_overrides, v_reason,
    v_suspended_at, v_suspended_by_email, pg_catalog.statement_timestamp(), v_actor_email
  )
  on conflict (tenant_id) do update set
    status = excluded.status,
    feature_overrides = excluded.feature_overrides,
    reason = excluded.reason,
    suspended_at = excluded.suspended_at,
    suspended_by_email = excluded.suspended_by_email,
    updated_at = excluded.updated_at,
    updated_by_email = excluded.updated_by_email
  returning * into v_controls;

  if p_feature_overrides is not null then
    select payload into v_settings
    from public.workspace_stores
    where tenant_id = p_target_tenant_id and store_key = 'settings'
    for update;
    if not found or v_settings is null or pg_catalog.jsonb_typeof(v_settings) <> 'object' then
      v_settings := '{}'::jsonb;
    end if;
    v_billing := v_settings -> 'billing';
    if v_billing is null then
      v_billing := '{}'::jsonb;
    elsif pg_catalog.jsonb_typeof(v_billing) <> 'object' then
      raise exception 'Workspace billing settings are not a JSON object' using errcode = '22023';
    end if;
    v_platform_overrides := v_billing -> 'platformEntitlementOverrides';
    if v_platform_overrides is null then
      v_platform_overrides := '{}'::jsonb;
    elsif pg_catalog.jsonb_typeof(v_platform_overrides) <> 'object' then
      raise exception 'Platform entitlement overrides are not a JSON object' using errcode = '22023';
    end if;
    v_platform_overrides := pg_catalog.jsonb_set(v_platform_overrides, '{features}', v_feature_overrides, true);
    v_billing := pg_catalog.jsonb_set(v_billing, '{platformEntitlementOverrides}', v_platform_overrides, true);
    v_settings := pg_catalog.jsonb_set(v_settings, '{billing}', v_billing, true);

    insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
    values (p_target_tenant_id, 'settings', v_settings, pg_catalog.statement_timestamp())
    on conflict (tenant_id, store_key) do update set
      payload = excluded.payload,
      updated_at = excluded.updated_at;
  end if;

  insert into public.platform_admin_audit_events (
    actor_email, action, entity_type, entity_id, target_tenant_id, details
  ) values (
    v_actor_email,
    'update_workspace_controls',
    'WorkspaceControls',
    p_target_tenant_id::text,
    p_target_tenant_id,
    pg_catalog.jsonb_build_object(
      'previousStatus', v_prior.status,
      'status', v_controls.status,
      'featureOverridesChanged', p_feature_overrides is not null,
      'featureOverrides', v_controls.feature_overrides,
      'reason', v_controls.reason
    )
  ) returning id into v_audit_event_id;

  return pg_catalog.jsonb_build_object('controls', pg_catalog.to_jsonb(v_controls), 'auditEventId', v_audit_event_id);
end;
$$;

revoke all on function public.recruitos_platform_admin_update_workspace_controls(text, uuid, text, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.recruitos_platform_admin_update_workspace_controls(text, uuid, text, jsonb, text)
  to service_role;

comment on function public.recruitos_platform_admin_update_workspace_controls(text, uuid, text, jsonb, text) is
  'Atomically verifies the active global platform-admin registry, updates tenant workspace controls and entitlement overrides, and records the audit event.';
