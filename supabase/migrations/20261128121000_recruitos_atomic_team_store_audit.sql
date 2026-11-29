-- Atomic workspace user/role store replacement and audit append.
-- Draft source only. Apply and concurrency-test in a disposable PostgreSQL database first.

alter function public.recruitos_replace_workspace_users(uuid, jsonb, jsonb)
  set search_path = pg_catalog, pg_temp;

create or replace function public.recruitos_append_workspace_audit_events(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_audit_events jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_event jsonb;
  v_current jsonb;
begin
  if p_tenant_id is null or p_actor_id is null
    or jsonb_typeof(p_audit_events) is distinct from 'array'
    or jsonb_array_length(p_audit_events) <> 1 then
    raise exception using errcode = '22023', message = 'invalid workspace audit payload';
  end if;

  for v_event in select value from jsonb_array_elements(p_audit_events)
  loop
    if jsonb_typeof(v_event) is distinct from 'object'
      or lower(coalesce(v_event->>'actorId', '')) <> p_actor_id::text
      or coalesce(v_event->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or coalesce(v_event->>'actorName', '') = ''
      or length(v_event->>'actorName') > 100
      or coalesce(v_event->>'action', '') not in ('created', 'updated', 'deleted')
      or coalesce(v_event->>'entityType', '') not in ('User', 'Role')
      or length(coalesce(v_event->>'entityId', '')) not between 1 and 128
      or jsonb_typeof(v_event->'changedFields') is distinct from 'array'
      or coalesce(v_event->>'at', '') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$' then
      raise exception using errcode = '22023', message = 'invalid workspace audit event';
    end if;
    if jsonb_array_length(v_event->'changedFields') > 20
      or exists (
        select 1
        from jsonb_array_elements(v_event->'changedFields') as field(value)
        where jsonb_typeof(field.value) is distinct from 'string'
          or length(field.value #>> '{}') > 64
      ) then
      raise exception using errcode = '22023', message = 'invalid workspace audit fields';
    end if;
  end loop;

  perform 1
  from public.workspace_memberships
  where tenant_id = p_tenant_id
    and user_id = p_actor_id::text
    and status = 'active'
  for share;
  if not found then
    raise exception using errcode = '42501', message = 'active workspace membership is required for audit';
  end if;

  select payload into v_current
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'audit-events'
  for update;

  if not found then
    v_current := '[]'::jsonb;
  elsif jsonb_typeof(v_current) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'workspace audit store is invalid';
  end if;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'audit-events', v_current || p_audit_events, statement_timestamp())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;
end;
$function$;

create or replace function public.recruitos_replace_workspace_users_with_audit(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_expected_users jsonb,
  p_users jsonb,
  p_audit_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_current_users jsonb;
  v_result jsonb;
begin
  if p_tenant_id is null or p_actor_id is null then
    raise exception using errcode = '22023', message = 'tenant and actor are required';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'workspace not found';
  end if;

  select payload into v_current_users
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'users'
  for update;

  if not found or jsonb_typeof(v_current_users) is distinct from 'array' then
    raise exception using errcode = '55000', message = 'workspace user store is unavailable';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(v_current_users) as member
    where lower(member->>'id') = p_actor_id::text
      and coalesce(member->>'active', 'false') = 'true'
  ) then
    raise exception using errcode = '42501', message = 'active workspace user is required';
  end if;

  v_result := public.recruitos_replace_workspace_users(p_tenant_id, p_expected_users, p_users);
  if coalesce(v_result->>'saved', 'false') <> 'true' then
    return v_result;
  end if;

  -- Membership suspension/removal and durable-session revocation commit together.
  delete from public.recruitos_sessions s
  where s.tenant_id = p_tenant_id
    and not exists (
      select 1
      from public.workspace_memberships m
      where m.tenant_id = p_tenant_id
        and m.user_id = s.user_id::text
        and m.status = 'active'
    );

  perform public.recruitos_append_workspace_audit_events(p_tenant_id, p_actor_id, p_audit_events);
  return v_result;
end;
$function$;

create or replace function public.recruitos_replace_workspace_roles_with_audit(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_expected_roles jsonb,
  p_roles jsonb,
  p_audit_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_current_users jsonb;
  v_current_roles jsonb;
begin
  if p_tenant_id is null or p_actor_id is null
    or jsonb_typeof(p_expected_roles) is distinct from 'array'
    or jsonb_typeof(p_roles) is distinct from 'array'
    or jsonb_array_length(p_roles) > 100 then
    raise exception using errcode = '22023', message = 'invalid workspace role payload';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'workspace not found';
  end if;

  select payload into v_current_users
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'users'
  for update;
  if not found or jsonb_typeof(v_current_users) is distinct from 'array'
    or not exists (
      select 1 from jsonb_array_elements(v_current_users) as member
      where lower(member->>'id') = p_actor_id::text
        and coalesce(member->>'active', 'false') = 'true'
        and coalesce(member->>'isOwner', 'false') = 'true'
    ) then
    raise exception using errcode = '42501', message = 'active workspace owner is required';
  end if;

  select payload into v_current_roles
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'roles'
  for update;
  if not found then
    v_current_roles := '[]'::jsonb;
  end if;
  if v_current_roles is distinct from p_expected_roles then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_roles) as role
    where jsonb_typeof(role) is distinct from 'object'
      or coalesce(role->>'id', '') = ''
      or length(role->>'id') > 128
      or btrim(coalesce(role->>'name', '')) = ''
      or length(role->>'name') > 80
      or jsonb_typeof(role->'modules') is distinct from 'array'
      or jsonb_array_length(role->'modules') > 15
      or (role ? 'canEdit' and jsonb_typeof(role->'canEdit') is distinct from 'boolean')
      or (role ? 'canManageTeam' and jsonb_typeof(role->'canManageTeam') is distinct from 'boolean')
      or (role ? 'builtIn' and jsonb_typeof(role->'builtIn') is distinct from 'boolean')
      or (role ? 'description' and (jsonb_typeof(role->'description') is distinct from 'string' or length(role->>'description') > 240))
      or exists (
        select 1 from jsonb_array_elements(role->'modules') as module(value)
        where jsonb_typeof(module.value) is distinct from 'string'
          or module.value #>> '{}' not in (
            'Dashboard', 'Leads & CRM', 'Agreements', 'Requirements', 'Candidates',
            'Interviews', 'Placements', 'Invoices', 'Documents', 'Collections',
            'Recruiters', 'Vendors', 'Reports', 'AI Assistant', 'Settings'
          )
      )
  ) then
    raise exception using errcode = '22023', message = 'workspace role record is invalid';
  end if;
  if jsonb_array_length(p_roles) <> (
    select count(distinct role->>'id') from jsonb_array_elements(p_roles) as role
  ) or jsonb_array_length(p_roles) <> (
    select count(distinct lower(role->>'name')) from jsonb_array_elements(p_roles) as role
  ) then
    raise exception using errcode = '23505', message = 'workspace role IDs and names must be unique';
  end if;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'roles', p_roles, statement_timestamp())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  perform public.recruitos_append_workspace_audit_events(p_tenant_id, p_actor_id, p_audit_events);
  return jsonb_build_object('saved', true);
end;
$function$;

revoke all on function public.recruitos_append_workspace_audit_events(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_replace_workspace_users_with_audit(uuid, uuid, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
revoke all on function public.recruitos_replace_workspace_roles_with_audit(uuid, uuid, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.recruitos_replace_workspace_users_with_audit(uuid, uuid, jsonb, jsonb, jsonb)
  to service_role;
grant execute on function public.recruitos_replace_workspace_roles_with_audit(uuid, uuid, jsonb, jsonb, jsonb)
  to service_role;

comment on function public.recruitos_replace_workspace_users_with_audit(uuid, uuid, jsonb, jsonb, jsonb) is
  'Atomically replaces tenant users, reconciles memberships/session revocation, and appends the matching audit event.';
comment on function public.recruitos_replace_workspace_roles_with_audit(uuid, uuid, jsonb, jsonb, jsonb) is
  'Atomically replaces tenant role definitions and appends the matching audit event after active owner verification.';
