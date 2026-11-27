-- Atomic, idempotent Platform Admin workspace-control update.
-- This migration is source-only until reviewed and applied to a disposable staging database.
-- The RPC is the sole write boundary for controls + settings projection + audit.

alter table public.platform_admin_audit_events
  add column if not exists idempotency_key text,
  add column if not exists request_hash text,
  add column if not exists result_snapshot jsonb;

create unique index if not exists platform_admin_audit_idempotency_idx
  on public.platform_admin_audit_events (actor_email, action, target_tenant_id, idempotency_key)
  where idempotency_key is not null;

create or replace function public.recruitos_update_platform_workspace_controls(
  p_tenant_id uuid,
  p_actor_email text,
  p_status text,
  p_feature_overrides jsonb,
  p_reason text,
  p_idempotency_key text,
  p_request_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  v_actor text := lower(btrim(coalesce(p_actor_email, '')));
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_status text;
  v_features jsonb;
  v_prior_status text;
  v_prior_features jsonb;
  v_prior_reason text;
  v_prior_suspended_at timestamptz;
  v_prior_suspended_by text;
  v_suspended_at timestamptz;
  v_suspended_by text;
  v_now timestamptz := clock_timestamp();
  v_existing_request_hash text;
  v_existing_snapshot jsonb;
  v_controls jsonb;
  v_settings jsonb;
  v_billing jsonb;
  v_platform_overrides jsonb;
begin
  if p_tenant_id is null
    or v_actor !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    or p_idempotency_key is null
    or p_request_hash is null
    or p_idempotency_key !~ '^[A-Za-z0-9._:-]{16,128}
    or (p_status is null and p_feature_overrides is null)
    or (p_status is not null and p_status not in ('active', 'suspended'))
    or (v_reason is null or length(v_reason) < 3 or length(v_reason) > 300)
  then
    raise exception using errcode = '22023', message = 'invalid workspace control update';
  end if;

  if p_feature_overrides is not null then
    if jsonb_typeof(p_feature_overrides) <> 'object'
      or (select count(*) from jsonb_object_keys(p_feature_overrides)) > 18
      or exists (
        select 1
        from jsonb_each(p_feature_overrides) as item(key, value)
        where item.key not in (
          'dashboard', 'crm', 'agreements', 'requirements', 'ats', 'interviews', 'placements',
          'replacementTracking', 'invoices', 'collections', 'recruiterManagement', 'vendorManagement',
          'hierarchy', 'rolePermissions', 'reports', 'exports', 'bulkOperations', 'automation'
        )
        or not (
          jsonb_typeof(item.value) = 'boolean'
          or (
            jsonb_typeof(item.value) = 'string'
            and item.value #>> '{}' in ('basic', 'limited', 'standard', 'full', 'configurable', 'advanced')
          )
        )
      )
    then
      raise exception using errcode = '22023', message = 'invalid feature overrides';
    end if;
  end if;

  -- Serialize retries with the same tenant/actor/idempotency key.
  perform pg_advisory_xact_lock(
    hashtextextended(p_tenant_id::text || ':' || v_actor || ':' || p_idempotency_key, 0)
  );

  -- Re-check platform-admin status inside the transaction so revocation cannot
  -- race the mutation after the Worker-side authorization check.
  perform 1
  from public.platform_admins
  where email = v_actor and status = 'active'
  for share;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'PLATFORM_ADMIN_REVOKED');
  end if;

  select request_hash, result_snapshot
    into v_existing_request_hash, v_existing_snapshot
  from public.platform_admin_audit_events
  where actor_email = v_actor
    and action = 'update_workspace_controls'
    and target_tenant_id = p_tenant_id
    and idempotency_key = p_idempotency_key
  limit 1;

  if found then
    if v_existing_request_hash is distinct from p_request_hash then
      return jsonb_build_object('ok', false, 'code', 'IDEMPOTENCY_KEY_REUSED');
    end if;
    if v_existing_snapshot is null then
      raise exception using errcode = 'XX000', message = 'idempotent control result is missing';
    end if;
    return jsonb_build_object('ok', true, 'controls', v_existing_snapshot, 'replayed', true);
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'WORKSPACE_NOT_FOUND');
  end if;

  select status, feature_overrides, reason, suspended_at, suspended_by_email
    into v_prior_status, v_prior_features, v_prior_reason, v_prior_suspended_at, v_prior_suspended_by
  from public.platform_workspace_controls
  where tenant_id = p_tenant_id
  for update;

  if not found then
    v_prior_status := 'active';
    v_prior_features := '{}'::jsonb;
    v_prior_reason := null;
    v_prior_suspended_at := null;
    v_prior_suspended_by := null;
  end if;

  v_status := coalesce(p_status, v_prior_status);
  v_features := coalesce(p_feature_overrides, v_prior_features, '{}'::jsonb);
  v_reason := coalesce(v_reason, v_prior_reason);
  v_suspended_at := case
    when v_status = 'suspended' then coalesce(v_prior_suspended_at, v_now)
    else null
  end;
  v_suspended_by := case
    when v_status = 'suspended' then coalesce(v_prior_suspended_by, v_actor)
    else null
  end;

  insert into public.platform_workspace_controls (
    tenant_id, status, feature_overrides, reason, suspended_at, suspended_by_email, updated_at, updated_by_email
  ) values (
    p_tenant_id, v_status, v_features, v_reason, v_suspended_at, v_suspended_by, v_now, v_actor
  )
  on conflict (tenant_id) do update set
    status = excluded.status,
    feature_overrides = excluded.feature_overrides,
    reason = excluded.reason,
    suspended_at = excluded.suspended_at,
    suspended_by_email = excluded.suspended_by_email,
    updated_at = excluded.updated_at,
    updated_by_email = excluded.updated_by_email;

  if p_feature_overrides is not null then
    select payload into v_settings
    from public.workspace_stores
    where tenant_id = p_tenant_id and store_key = 'settings'
    for update;

    v_settings := coalesce(v_settings, '{}'::jsonb);
    if jsonb_typeof(v_settings) <> 'object' then
      raise exception using errcode = '22023', message = 'workspace settings payload is invalid';
    end if;
    v_billing := coalesce(v_settings -> 'billing', '{}'::jsonb);
    if jsonb_typeof(v_billing) <> 'object' then
      raise exception using errcode = '22023', message = 'workspace billing settings are invalid';
    end if;
    v_platform_overrides := coalesce(v_billing -> 'platformEntitlementOverrides', '{}'::jsonb);
    if jsonb_typeof(v_platform_overrides) <> 'object' then
      raise exception using errcode = '22023', message = 'workspace entitlement overrides are invalid';
    end if;

    v_platform_overrides := v_platform_overrides || jsonb_build_object('features', v_features);
    v_billing := v_billing || jsonb_build_object('platformEntitlementOverrides', v_platform_overrides);
    v_settings := v_settings || jsonb_build_object('billing', v_billing);

    insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
    values (p_tenant_id, 'settings', v_settings, v_now)
    on conflict (tenant_id, store_key) do update set
      payload = excluded.payload,
      updated_at = excluded.updated_at;
  end if;

  select to_jsonb(controls_row) into v_controls
  from public.platform_workspace_controls as controls_row
  where tenant_id = p_tenant_id;

  insert into public.platform_admin_audit_events (
    actor_email, action, entity_type, entity_id, target_tenant_id, details,
    idempotency_key, request_hash, result_snapshot
  ) values (
    v_actor,
    'update_workspace_controls',
    'WorkspaceControls',
    p_tenant_id::text,
    p_tenant_id,
    jsonb_build_object(
      'status', v_status,
      'featureOverrides', v_features,
      'reason', v_reason
    ),
    p_idempotency_key,
    p_request_hash,
    v_controls
  );

  return jsonb_build_object('ok', true, 'controls', v_controls, 'replayed', false);
end;
$function$;

revoke all on function public.recruitos_update_platform_workspace_controls(
  uuid, text, text, jsonb, text, text, text
) from public, anon, authenticated;
grant execute on function public.recruitos_update_platform_workspace_controls(
  uuid, text, text, jsonb, text, text, text
) to service_role;

comment on function public.recruitos_update_platform_workspace_controls(
  uuid, text, text, jsonb, text, text, text
) is 'Atomic, idempotent platform workspace controls update; validates active platform admin, locks tenant, updates settings projection and appends audit in one transaction.';

    or p_request_hash !~ '^[a-f0-9]{64}
    or (p_status is null and p_feature_overrides is null)
    or (p_status is not null and p_status not in ('active', 'suspended'))
    or (v_reason is null or length(v_reason) < 3 or length(v_reason) > 300)
  then
    raise exception using errcode = '22023', message = 'invalid workspace control update';
  end if;

  if p_feature_overrides is not null then
    if jsonb_typeof(p_feature_overrides) <> 'object'
      or (select count(*) from jsonb_object_keys(p_feature_overrides)) > 18
      or exists (
        select 1
        from jsonb_each(p_feature_overrides) as item(key, value)
        where item.key not in (
          'dashboard', 'crm', 'agreements', 'requirements', 'ats', 'interviews', 'placements',
          'replacementTracking', 'invoices', 'collections', 'recruiterManagement', 'vendorManagement',
          'hierarchy', 'rolePermissions', 'reports', 'exports', 'bulkOperations', 'automation'
        )
        or not (
          jsonb_typeof(item.value) = 'boolean'
          or (
            jsonb_typeof(item.value) = 'string'
            and item.value #>> '{}' in ('basic', 'limited', 'standard', 'full', 'configurable', 'advanced')
          )
        )
      )
    then
      raise exception using errcode = '22023', message = 'invalid feature overrides';
    end if;
  end if;

  -- Serialize retries with the same tenant/actor/idempotency key.
  perform pg_advisory_xact_lock(
    hashtextextended(p_tenant_id::text || ':' || v_actor || ':' || p_idempotency_key, 0)
  );

  -- Re-check platform-admin status inside the transaction so revocation cannot
  -- race the mutation after the Worker-side authorization check.
  perform 1
  from public.platform_admins
  where email = v_actor and status = 'active'
  for share;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'PLATFORM_ADMIN_REVOKED');
  end if;

  select request_hash, result_snapshot
    into v_existing_request_hash, v_existing_snapshot
  from public.platform_admin_audit_events
  where actor_email = v_actor
    and action = 'update_workspace_controls'
    and target_tenant_id = p_tenant_id
    and idempotency_key = p_idempotency_key
  limit 1;

  if found then
    if v_existing_request_hash is distinct from p_request_hash then
      return jsonb_build_object('ok', false, 'code', 'IDEMPOTENCY_KEY_REUSED');
    end if;
    if v_existing_snapshot is null then
      raise exception using errcode = 'XX000', message = 'idempotent control result is missing';
    end if;
    return jsonb_build_object('ok', true, 'controls', v_existing_snapshot, 'replayed', true);
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'WORKSPACE_NOT_FOUND');
  end if;

  select status, feature_overrides, reason, suspended_at, suspended_by_email
    into v_prior_status, v_prior_features, v_prior_reason, v_prior_suspended_at, v_prior_suspended_by
  from public.platform_workspace_controls
  where tenant_id = p_tenant_id
  for update;

  if not found then
    v_prior_status := 'active';
    v_prior_features := '{}'::jsonb;
    v_prior_reason := null;
    v_prior_suspended_at := null;
    v_prior_suspended_by := null;
  end if;

  v_status := coalesce(p_status, v_prior_status);
  v_features := coalesce(p_feature_overrides, v_prior_features, '{}'::jsonb);
  v_reason := coalesce(v_reason, v_prior_reason);
  v_suspended_at := case
    when v_status = 'suspended' then coalesce(v_prior_suspended_at, v_now)
    else null
  end;
  v_suspended_by := case
    when v_status = 'suspended' then coalesce(v_prior_suspended_by, v_actor)
    else null
  end;

  insert into public.platform_workspace_controls (
    tenant_id, status, feature_overrides, reason, suspended_at, suspended_by_email, updated_at, updated_by_email
  ) values (
    p_tenant_id, v_status, v_features, v_reason, v_suspended_at, v_suspended_by, v_now, v_actor
  )
  on conflict (tenant_id) do update set
    status = excluded.status,
    feature_overrides = excluded.feature_overrides,
    reason = excluded.reason,
    suspended_at = excluded.suspended_at,
    suspended_by_email = excluded.suspended_by_email,
    updated_at = excluded.updated_at,
    updated_by_email = excluded.updated_by_email;

  if p_feature_overrides is not null then
    select payload into v_settings
    from public.workspace_stores
    where tenant_id = p_tenant_id and store_key = 'settings'
    for update;

    v_settings := coalesce(v_settings, '{}'::jsonb);
    if jsonb_typeof(v_settings) <> 'object' then
      raise exception using errcode = '22023', message = 'workspace settings payload is invalid';
    end if;
    v_billing := coalesce(v_settings -> 'billing', '{}'::jsonb);
    if jsonb_typeof(v_billing) <> 'object' then
      raise exception using errcode = '22023', message = 'workspace billing settings are invalid';
    end if;
    v_platform_overrides := coalesce(v_billing -> 'platformEntitlementOverrides', '{}'::jsonb);
    if jsonb_typeof(v_platform_overrides) <> 'object' then
      raise exception using errcode = '22023', message = 'workspace entitlement overrides are invalid';
    end if;

    v_platform_overrides := v_platform_overrides || jsonb_build_object('features', v_features);
    v_billing := v_billing || jsonb_build_object('platformEntitlementOverrides', v_platform_overrides);
    v_settings := v_settings || jsonb_build_object('billing', v_billing);

    insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
    values (p_tenant_id, 'settings', v_settings, v_now)
    on conflict (tenant_id, store_key) do update set
      payload = excluded.payload,
      updated_at = excluded.updated_at;
  end if;

  select to_jsonb(controls_row) into v_controls
  from public.platform_workspace_controls as controls_row
  where tenant_id = p_tenant_id;

  insert into public.platform_admin_audit_events (
    actor_email, action, entity_type, entity_id, target_tenant_id, details,
    idempotency_key, request_hash, result_snapshot
  ) values (
    v_actor,
    'update_workspace_controls',
    'WorkspaceControls',
    p_tenant_id::text,
    p_tenant_id,
    jsonb_build_object(
      'status', v_status,
      'featureOverrides', v_features,
      'reason', v_reason
    ),
    p_idempotency_key,
    p_request_hash,
    v_controls
  );

  return jsonb_build_object('ok', true, 'controls', v_controls, 'replayed', false);
end;
$function$;

revoke all on function public.recruitos_update_platform_workspace_controls(
  uuid, text, text, jsonb, text, text, text
) from public, anon, authenticated;
grant execute on function public.recruitos_update_platform_workspace_controls(
  uuid, text, text, jsonb, text, text, text
) to service_role;

comment on function public.recruitos_update_platform_workspace_controls(
  uuid, text, text, jsonb, text, text, text
) is 'Atomic, idempotent platform workspace controls update; validates active platform admin, locks tenant, updates settings projection and appends audit in one transaction.';

    or (p_status is null and p_feature_overrides is null)
    or (p_status is not null and p_status not in ('active', 'suspended'))
    or (v_reason is null or length(v_reason) < 3 or length(v_reason) > 300)
  then
    raise exception using errcode = '22023', message = 'invalid workspace control update';
  end if;

  if p_feature_overrides is not null then
    if jsonb_typeof(p_feature_overrides) <> 'object'
      or (select count(*) from jsonb_object_keys(p_feature_overrides)) > 18
      or exists (
        select 1
        from jsonb_each(p_feature_overrides) as item(key, value)
        where item.key not in (
          'dashboard', 'crm', 'agreements', 'requirements', 'ats', 'interviews', 'placements',
          'replacementTracking', 'invoices', 'collections', 'recruiterManagement', 'vendorManagement',
          'hierarchy', 'rolePermissions', 'reports', 'exports', 'bulkOperations', 'automation'
        )
        or not (
          jsonb_typeof(item.value) = 'boolean'
          or (
            jsonb_typeof(item.value) = 'string'
            and item.value #>> '{}' in ('basic', 'limited', 'standard', 'full', 'configurable', 'advanced')
          )
        )
      )
    then
      raise exception using errcode = '22023', message = 'invalid feature overrides';
    end if;
  end if;

  -- Serialize retries with the same tenant/actor/idempotency key.
  perform pg_advisory_xact_lock(
    hashtextextended(p_tenant_id::text || ':' || v_actor || ':' || p_idempotency_key, 0)
  );

  -- Re-check platform-admin status inside the transaction so revocation cannot
  -- race the mutation after the Worker-side authorization check.
  perform 1
  from public.platform_admins
  where email = v_actor and status = 'active'
  for share;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'PLATFORM_ADMIN_REVOKED');
  end if;

  select request_hash, result_snapshot
    into v_existing_request_hash, v_existing_snapshot
  from public.platform_admin_audit_events
  where actor_email = v_actor
    and action = 'update_workspace_controls'
    and target_tenant_id = p_tenant_id
    and idempotency_key = p_idempotency_key
  limit 1;

  if found then
    if v_existing_request_hash is distinct from p_request_hash then
      return jsonb_build_object('ok', false, 'code', 'IDEMPOTENCY_KEY_REUSED');
    end if;
    if v_existing_snapshot is null then
      raise exception using errcode = 'XX000', message = 'idempotent control result is missing';
    end if;
    return jsonb_build_object('ok', true, 'controls', v_existing_snapshot, 'replayed', true);
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'WORKSPACE_NOT_FOUND');
  end if;

  select status, feature_overrides, reason, suspended_at, suspended_by_email
    into v_prior_status, v_prior_features, v_prior_reason, v_prior_suspended_at, v_prior_suspended_by
  from public.platform_workspace_controls
  where tenant_id = p_tenant_id
  for update;

  if not found then
    v_prior_status := 'active';
    v_prior_features := '{}'::jsonb;
    v_prior_reason := null;
    v_prior_suspended_at := null;
    v_prior_suspended_by := null;
  end if;

  v_status := coalesce(p_status, v_prior_status);
  v_features := coalesce(p_feature_overrides, v_prior_features, '{}'::jsonb);
  v_reason := coalesce(v_reason, v_prior_reason);
  v_suspended_at := case
    when v_status = 'suspended' then coalesce(v_prior_suspended_at, v_now)
    else null
  end;
  v_suspended_by := case
    when v_status = 'suspended' then coalesce(v_prior_suspended_by, v_actor)
    else null
  end;

  insert into public.platform_workspace_controls (
    tenant_id, status, feature_overrides, reason, suspended_at, suspended_by_email, updated_at, updated_by_email
  ) values (
    p_tenant_id, v_status, v_features, v_reason, v_suspended_at, v_suspended_by, v_now, v_actor
  )
  on conflict (tenant_id) do update set
    status = excluded.status,
    feature_overrides = excluded.feature_overrides,
    reason = excluded.reason,
    suspended_at = excluded.suspended_at,
    suspended_by_email = excluded.suspended_by_email,
    updated_at = excluded.updated_at,
    updated_by_email = excluded.updated_by_email;

  if p_feature_overrides is not null then
    select payload into v_settings
    from public.workspace_stores
    where tenant_id = p_tenant_id and store_key = 'settings'
    for update;

    v_settings := coalesce(v_settings, '{}'::jsonb);
    if jsonb_typeof(v_settings) <> 'object' then
      raise exception using errcode = '22023', message = 'workspace settings payload is invalid';
    end if;
    v_billing := coalesce(v_settings -> 'billing', '{}'::jsonb);
    if jsonb_typeof(v_billing) <> 'object' then
      raise exception using errcode = '22023', message = 'workspace billing settings are invalid';
    end if;
    v_platform_overrides := coalesce(v_billing -> 'platformEntitlementOverrides', '{}'::jsonb);
    if jsonb_typeof(v_platform_overrides) <> 'object' then
      raise exception using errcode = '22023', message = 'workspace entitlement overrides are invalid';
    end if;

    v_platform_overrides := v_platform_overrides || jsonb_build_object('features', v_features);
    v_billing := v_billing || jsonb_build_object('platformEntitlementOverrides', v_platform_overrides);
    v_settings := v_settings || jsonb_build_object('billing', v_billing);

    insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
    values (p_tenant_id, 'settings', v_settings, v_now)
    on conflict (tenant_id, store_key) do update set
      payload = excluded.payload,
      updated_at = excluded.updated_at;
  end if;

  select to_jsonb(controls_row) into v_controls
  from public.platform_workspace_controls as controls_row
  where tenant_id = p_tenant_id;

  insert into public.platform_admin_audit_events (
    actor_email, action, entity_type, entity_id, target_tenant_id, details,
    idempotency_key, request_hash, result_snapshot
  ) values (
    v_actor,
    'update_workspace_controls',
    'WorkspaceControls',
    p_tenant_id::text,
    p_tenant_id,
    jsonb_build_object(
      'status', v_status,
      'featureOverrides', v_features,
      'reason', v_reason
    ),
    p_idempotency_key,
    p_request_hash,
    v_controls
  );

  return jsonb_build_object('ok', true, 'controls', v_controls, 'replayed', false);
end;
$function$;

revoke all on function public.recruitos_update_platform_workspace_controls(
  uuid, text, text, jsonb, text, text, text
) from public, anon, authenticated;
grant execute on function public.recruitos_update_platform_workspace_controls(
  uuid, text, text, jsonb, text, text, text
) to service_role;

comment on function public.recruitos_update_platform_workspace_controls(
  uuid, text, text, jsonb, text, text, text
) is 'Atomic, idempotent platform workspace controls update; validates active platform admin, locks tenant, updates settings projection and appends audit in one transaction.';
