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
      and coalesce(member->>'active', 'false') = 'true'
      and coalesce(member->>'isOwner', 'false') = 'true'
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
  -- other server-owned metadata must remain byte-for-byte equivalent as JSONB.
  if (p_expected_settings - v_allowed_fields) is distinct from (p_settings - v_allowed_fields) then
    raise exception using errcode = '22023', message = 'non-editable workspace settings changed';
  end if;

  if exists (\n    select 1 from unnest(v_allowed_fields) as field(key)\n    where p_expected_settings ? field.key and not (p_settings ? field.key)\n  ) then\n    raise exception using errcode = '22023', message = 'workspace settings fields cannot be removed';\n  end if;\n\n    or coalesce(v_event->>'at', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$' then