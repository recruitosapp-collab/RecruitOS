-- Atomically replace tenant agency settings and append the matching audit event.
-- Draft source only. Compile, replay and concurrency-test in disposable PostgreSQL staging before merge.

create or replace function public.recruitos_replace_workspace_settings_with_audit(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_expected_settings jsonb,
  p_settings jsonb,
  p_audit_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_allowed_fields text[] := array[
    'workspace', 'legalName', 'businessAddress', 'gstin', 'bankDetails',
    'paymentTerms', 'timezone', 'fiscalYear', 'currency', 'notifications',
    'followUpReminder'
  ];
  v_current_users jsonb;
  v_current_settings jsonb;
  v_current_audit jsonb;
  v_event jsonb;
  v_changed_fields text[];
  v_changed_fields_sorted text[];
  v_event_fields text[];
  v_key text;
begin
  if p_tenant_id is null or p_actor_id is null
    or jsonb_typeof(p_expected_settings) is distinct from 'object'
    or jsonb_typeof(p_settings) is distinct from 'object'
    or jsonb_typeof(p_audit_events) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'invalid workspace settings payload';
  end if;
  if jsonb_array_length(p_audit_events) <> 1 then
    raise exception using errcode = '22023', message = 'exactly one settings audit event is required';
  end if;

  -- Serialize all tenant mutations on the agency row before reading stores.
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'workspace not found';
  end if;

  -- Keep the tenant membership active through the settings/audit commit.
  perform 1
  from public.workspace_memberships
  where tenant_id = p_tenant_id
    and user_id = p_actor_id::text
    and role_key = 'owner'
    and status = 'active'
  for share;
  if not found then
    raise exception using errcode = '42501', message = 'active workspace membership is required';
  end if;

  select payload into v_current_users
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'users'
  for update;
  if not found or jsonb_typeof(v_current_users) is distinct from 'array' then
    raise exception using errcode = '42501', message = 'active workspace owner is required';
  end if;
  if not exists (
    select 1
    from jsonb_array_elements(v_current_users) as member
    where lower(member->>'id') = p_actor_id::text
      and member->'active' = 'true'::jsonb
      and member->'isOwner' = 'true'::jsonb
  ) then
    raise exception using errcode = '42501', message = 'active workspace owner is required';
  end if;

  select payload into v_current_settings
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'settings'
  for update;
  if not found then
    v_current_settings := '{}'::jsonb;
  elsif jsonb_typeof(v_current_settings) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'workspace settings store is invalid';
  end if;

  if v_current_settings is distinct from p_expected_settings then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  -- The Worker may change only the documented settings fields. Billing and
  -- other server-owned metadata must remain unchanged.
  if (p_expected_settings - v_allowed_fields) is distinct from (p_settings - v_allowed_fields) then
    raise exception using errcode = '22023', message = 'non-editable workspace settings changed';
  end if;

  if exists (
    select 1
    from unnest(v_allowed_fields) as field(key)
    where p_expected_settings ? field.key and not (p_settings ? field.key)
  ) then
    raise exception using errcode = '22023', message = 'workspace settings fields cannot be removed';
  end if;

  for v_key in select key from jsonb_object_keys(p_settings) as setting_keys(key)
  loop
    if v_key = any(v_allowed_fields)
      and (p_expected_settings -> v_key) is distinct from (p_settings -> v_key)
      and (jsonb_typeof(p_settings -> v_key) is distinct from 'string'
        or length(p_settings ->> v_key) > 2000) then
      raise exception using errcode = '22023', message = 'workspace settings field is invalid';
    end if;
  end loop;

  select coalesce(array_agg(field.key order by field.ordinal), array[]::text[])
  into v_changed_fields
  from unnest(v_allowed_fields) with ordinality as field(key, ordinal)
  where (p_expected_settings -> field.key) is distinct from (p_settings -> field.key);

  if cardinality(v_changed_fields) = 0 then
    raise exception using errcode = '22023', message = 'settings RPC cannot record a no-op update';
  end if;

  v_event := p_audit_events -> 0;
  if jsonb_typeof(v_event) is distinct from 'object'
    or lower(coalesce(v_event->>'actorId', '')) <> p_actor_id::text
    or coalesce(v_event->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or jsonb_typeof(v_event->'actorName') is distinct from 'string'
    or length(v_event->>'actorName') not between 1 and 100
    or coalesce(v_event->>'action', '') <> 'updated'
    or coalesce(v_event->>'entityType', '') <> 'Agency settings'
    or coalesce(v_event->>'entityId', '') <> 'main'
    or jsonb_typeof(v_event->'changedFields') is distinct from 'array'
    or coalesce(v_event->>'at', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$' then
    raise exception using errcode = '22023', message = 'settings audit event is invalid';
  end if;

  if jsonb_array_length(v_event->'changedFields') <> cardinality(v_changed_fields)
    or exists (
      select 1
      from jsonb_array_elements(v_event->'changedFields') as item(value)
      where jsonb_typeof(item.value) is distinct from 'string'
    ) then
    raise exception using errcode = '22023', message = 'settings audit changed fields are invalid';
  end if;

  select coalesce(array_agg(item.value order by item.value), array[]::text[])
  into v_event_fields
  from jsonb_array_elements_text(v_event->'changedFields') as item(value);
  select coalesce(array_agg(item.value order by item.value), array[]::text[])
  into v_changed_fields_sorted
  from unnest(v_changed_fields) as item(value);
  if v_event_fields is distinct from v_changed_fields_sorted then
    raise exception using errcode = '22023', message = 'settings audit fields do not match the settings update';
  end if;

  select payload into v_current_audit
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'audit-events'
  for update;
  if not found then
    v_current_audit := '[]'::jsonb;
  elsif jsonb_typeof(v_current_audit) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'workspace audit store is invalid';
  end if;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'settings', p_settings, statement_timestamp())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'audit-events', v_current_audit || p_audit_events, statement_timestamp())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  return jsonb_build_object('saved', true);
end;
$function$;

revoke all on function public.recruitos_replace_workspace_settings_with_audit(uuid, uuid, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.recruitos_replace_workspace_settings_with_audit(uuid, uuid, jsonb, jsonb, jsonb)
  to service_role;

comment on function public.recruitos_replace_workspace_settings_with_audit(uuid, uuid, jsonb, jsonb, jsonb) is
  'Atomically replaces allowlisted tenant settings and appends the matching audit event after active owner verification.';
