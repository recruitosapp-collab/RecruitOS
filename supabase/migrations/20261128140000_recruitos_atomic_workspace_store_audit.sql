-- Atomic generic tenant workspace snapshot + audit append.
-- Draft source only. Compile, replay, rollback and concurrency-test in disposable PostgreSQL first.

create or replace function public.recruitos_replace_workspace_with_audit(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_actor_role_id text,
  p_expected_workspace jsonb,
  p_workspace jsonb,
  p_audit_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_expected_workspace jsonb;
  v_current_workspace jsonb;
  v_current_users jsonb;
  v_current_roles jsonb;
  v_current_audit jsonb;
  v_actor jsonb;
  v_role jsonb;
  v_role_modules jsonb;
  v_is_owner boolean;
  v_can_edit boolean;
  v_event jsonb;
  v_event_count integer;
  v_entity_type text;
  v_module text;
begin
  if p_tenant_id is null
    or p_actor_id is null
    or p_actor_role_id is null
    or length(p_actor_role_id) not between 1 and 128
    or (p_expected_workspace is not null and jsonb_typeof(p_expected_workspace) not in ('object', 'null'))
    or jsonb_typeof(p_workspace) is distinct from 'object'
    or jsonb_typeof(p_audit_events) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'invalid workspace persistence payload';
  end if;

  v_event_count := jsonb_array_length(p_audit_events);
  if v_event_count > 5000 then
    raise exception using errcode = '22023', message = 'workspace audit event batch exceeds the limit';
  end if;

  v_expected_workspace := coalesce(p_expected_workspace, 'null'::jsonb);

  -- Serialize all workspace mutations for this tenant before reading snapshots.
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'workspace not found';
  end if;

  -- Keep membership and authorization snapshots stable through the commit.
  perform 1
  from public.workspace_memberships
  where tenant_id = p_tenant_id
    and user_id = p_actor_id::text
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
    raise exception using errcode = '42501', message = 'active workspace user is required';
  end if;

  select member.value into v_actor
  from jsonb_array_elements(v_current_users) as member(value)
  where lower(coalesce(member.value->>'id', '')) = p_actor_id::text
    and member.value->'active' = 'true'::jsonb
  limit 1;
  if not found then
    raise exception using errcode = '42501', message = 'active workspace user is required';
  end if;

  select payload into v_current_roles
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'roles'
  for share;
  if not found or jsonb_typeof(v_current_roles) is distinct from 'array' then
    raise exception using errcode = '42501', message = 'workspace role store is unavailable';
  end if;

  select role_row.value into v_role
  from jsonb_array_elements(v_current_roles) as role_row(value)
  where role_row.value->>'id' = p_actor_role_id
  limit 1;
  if not found
    or (coalesce(v_actor->>'roleId', '') <> p_actor_role_id
      and coalesce(v_actor->>'role', '') <> coalesce(v_role->>'name', '')) then
    raise exception using errcode = '42501', message = 'workspace role changed or is unavailable';
  end if;

  v_role_modules := v_role->'modules';
  if jsonb_typeof(v_role_modules) is distinct from 'array' then
    raise exception using errcode = '55000', message = 'workspace role modules are invalid';
  end if;
  v_is_owner := coalesce(v_actor->'isOwner' = 'true'::jsonb, false);
  v_can_edit := coalesce(v_role->'canEdit' = 'true'::jsonb, false);

  select payload into v_current_workspace
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace'
  for update;
  if not found then
    v_current_workspace := 'null'::jsonb;
  elsif jsonb_typeof(v_current_workspace) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'workspace snapshot is invalid';
  end if;

  if v_current_workspace is distinct from v_expected_workspace then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  if v_current_workspace is not distinct from p_workspace then
    if v_event_count <> 0 then
      raise exception using errcode = '22023', message = 'unchanged workspace cannot append mutation audit events';
    end if;
    return jsonb_build_object('saved', true, 'reason', null, 'changed', false);
  end if;

  if v_event_count = 0 then
    raise exception using errcode = '22023', message = 'workspace changes require audit events';
  end if;

  if (
    select count(distinct item.value->>'id')
    from jsonb_array_elements(p_audit_events) as item(value)
  ) <> v_event_count then
    raise exception using errcode = '22023', message = 'workspace audit event IDs must be unique';
  end if;

  for v_event in select item.value from jsonb_array_elements(p_audit_events) as item(value)
  loop
    if jsonb_typeof(v_event) is distinct from 'object'
      or lower(coalesce(v_event->>'actorId', '')) <> p_actor_id::text
      or coalesce(v_event->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or jsonb_typeof(v_event->'actorName') is distinct from 'string'
      or length(v_event->>'actorName') not between 1 and 100
      or coalesce(v_event->>'action', '') not in ('initialized', 'created', 'updated', 'deleted')
      or jsonb_typeof(v_event->'entityType') is distinct from 'string'
      or jsonb_typeof(v_event->'entityId') is distinct from 'string'
      or length(v_event->>'entityId') not between 1 and 256
      or jsonb_typeof(v_event->'at') is distinct from 'string'
      or coalesce(v_event->>'at', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
      or jsonb_typeof(v_event->'changedFields') is distinct from 'array' then
      raise exception using errcode = '22023', message = 'workspace audit event is invalid';
    end if;

    if jsonb_array_length(v_event->'changedFields') > 128
      or exists (
        select 1
        from jsonb_array_elements(v_event->'changedFields') as field(value)
        where jsonb_typeof(field.value) is distinct from 'string'
          or length(field.value #>> '{}') not between 1 and 128
      ) then
      raise exception using errcode = '22023', message = 'workspace audit fields are invalid';
    end if;

    v_entity_type := v_event->>'entityType';
    v_module := case v_entity_type
      when 'Client' then 'Leads & CRM'
      when 'Requirement' then 'Requirements'
      when 'Candidate' then 'Candidates'
      when 'Interview' then 'Interviews'
      when 'Agreement' then 'Agreements'
      when 'Placement' then 'Placements'
      when 'Invoice' then 'Invoices'
      when 'Collection' then 'Collections'
      when 'Recruiter' then 'Recruiters'
      when 'Vendor' then 'Vendors'
      else null
    end;

    if v_entity_type = 'Workspace' then
      if not v_is_owner
        or coalesce(v_event->>'entityId', '') <> 'main'
        or coalesce(v_event->>'action', '') not in ('initialized', 'updated') then
        raise exception using errcode = '42501', message = 'workspace initialization or metadata changes require the active owner';
      end if;
    elsif v_module is null
      or coalesce(v_event->>'action', '') = 'initialized'
      or (not v_is_owner and (not v_can_edit or not (v_role_modules ? v_module))) then
      raise exception using errcode = '42501', message = 'workspace module permission changed or is insufficient';
    end if;
  end loop;

  select payload into v_current_audit
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'audit-events'
  for update;
  if not found then
    v_current_audit := '[]'::jsonb;
  elsif jsonb_typeof(v_current_audit) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'workspace audit store is invalid';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(v_current_audit) as existing(value)
    join jsonb_array_elements(p_audit_events) as incoming(value)
      on existing.value->>'id' = incoming.value->>'id'
  ) then
    raise exception using errcode = '23505', message = 'workspace audit event ID already exists';
  end if;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'workspace', p_workspace, statement_timestamp())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'audit-events', v_current_audit || p_audit_events, statement_timestamp())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  return jsonb_build_object('saved', true, 'reason', null, 'changed', true);
end;
$function$;

revoke all on function public.recruitos_replace_workspace_with_audit(uuid, uuid, text, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.recruitos_replace_workspace_with_audit(uuid, uuid, text, jsonb, jsonb, jsonb)
  to service_role;

comment on function public.recruitos_replace_workspace_with_audit(uuid, uuid, text, jsonb, jsonb, jsonb) is
  'Atomically compare-and-swaps the tenant workspace snapshot and appends validated, role-authorized audit events.';
