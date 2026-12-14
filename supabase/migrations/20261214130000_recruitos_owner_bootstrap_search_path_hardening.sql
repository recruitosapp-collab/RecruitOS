-- Forward hardening for the owner bootstrap RPC.
-- The preceding reconciliation migration is already present in deployed history;
-- preserve it and replace the function definition through a new migration.
do $migration$
begin
  if pg_catalog.to_regclass('public.agencies') is null
     or pg_catalog.to_regclass('public.workspace_stores') is null
     or pg_catalog.to_regclass('public.workspace_memberships') is null
     or pg_catalog.to_regclass('public.recruitos_sessions') is null then
    raise exception 'RecruitOS owner bootstrap dependencies must exist before hardening';
  end if;
end;
$migration$;

create or replace function public.recruitos_bootstrap_workspace_owner_with_audit(
  p_tenant_id uuid, p_user jsonb, p_audit_event jsonb, p_session jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_users jsonb;
  v_audit_events jsonb;
  v_email text;
  v_user_id uuid;
  v_token_hash text;
  v_expires_at timestamptz;
begin
  if p_tenant_id is null then
    raise exception 'RecruitOS tenant ID is required' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS workspace not found' using errcode = 'P0002';
  end if;

  if jsonb_typeof(p_user) is distinct from 'object'
     or coalesce(p_user->>'name', '') = ''
     or p_user->>'roleId' is distinct from 'owner'
     or jsonb_typeof(p_user->'isOwner') is distinct from 'boolean'
     or p_user->'isOwner' is distinct from 'true'::jsonb
     or jsonb_typeof(p_user->'active') is distinct from 'boolean'
     or p_user->'active' is distinct from 'true'::jsonb
     or coalesce(p_user->>'salt', '') !~ '^[0-9a-fA-F]{32}$'
     or coalesce(p_user->>'passwordHash', '') !~ '^[0-9a-fA-F]{128}$'
     or coalesce(p_user->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'RecruitOS owner account payload is invalid' using errcode = '22023';
  end if;

  v_email := lower(trim(coalesce(p_user->>'email', '')));
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
     or p_user->>'email' is distinct from v_email then
    raise exception 'RecruitOS owner email is invalid' using errcode = '22023';
  end if;
  v_user_id := (p_user->>'id')::uuid;

  if jsonb_typeof(p_audit_event) is distinct from 'object'
     or coalesce(p_audit_event->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     or p_audit_event->>'actorId' is distinct from v_user_id::text
     or p_audit_event->>'actorName' is distinct from p_user->>'name'
     or p_audit_event->>'action' is distinct from 'initialized'
     or p_audit_event->>'entityType' is distinct from 'WorkspaceOwner'
     or p_audit_event->>'entityId' is distinct from v_user_id::text
     or p_audit_event->'changedFields' is distinct from '["account","owner_role"]'::jsonb then
    raise exception 'RecruitOS owner audit event is invalid' using errcode = '22023';
  end if;

  if jsonb_typeof(p_session) is distinct from 'object'
     or coalesce(p_session->>'token_hash', '') !~ '^[0-9a-f]{64}$'
     or coalesce(p_session->>'expires_at', '') = '' then
    raise exception 'RecruitOS owner session payload is invalid' using errcode = '22023';
  end if;
  v_token_hash := p_session->>'token_hash';

  begin
    v_expires_at := (p_session->>'expires_at')::timestamptz;
  exception when others then
    raise exception 'RecruitOS owner session expiry is invalid' using errcode = '22023';
  end;

  if v_expires_at is null
     or v_expires_at <= now()
     or v_expires_at > now() + interval '8 hours 1 minute' then
    raise exception 'RecruitOS owner session expiry is outside the allowed window' using errcode = '22023';
  end if;

  select payload into v_users
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'users'
  for update;

  if not found then
    v_users := '[]'::jsonb;
  elsif jsonb_typeof(v_users) is distinct from 'array' then
    raise exception 'RecruitOS user store is invalid' using errcode = '22023';
  end if;

  if jsonb_array_length(v_users) > 0 then
    return jsonb_build_object('created', false, 'reason', 'already_initialized',
      'users', v_users, 'session_created', false);
  end if;

  if exists (
    select 1 from pg_catalog.jsonb_array_elements(v_users) as existing_user(value)
    where lower(coalesce(existing_user.value->>'email', '')) = v_email
  ) then
    return jsonb_build_object('created', false, 'reason', 'email_exists',
      'users', v_users, 'session_created', false);
  end if;

  v_users := jsonb_build_array(p_user);
  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'users', v_users, now())
  on conflict (tenant_id, store_key)
  do update set payload = excluded.payload, updated_at = excluded.updated_at;

  insert into public.workspace_memberships (tenant_id, user_id, role_key, status, updated_at)
  values (p_tenant_id, v_user_id::text, 'owner', 'active', now())
  on conflict (tenant_id, user_id)
  do update set role_key = 'owner', status = 'active', updated_at = now();

  select payload into v_audit_events
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'audit-events'
  for update;

  if not found then
    v_audit_events := '[]'::jsonb;
  elsif jsonb_typeof(v_audit_events) is distinct from 'array' then
    raise exception 'RecruitOS audit event store is invalid' using errcode = '22023';
  end if;

  v_audit_events := v_audit_events || jsonb_build_array(p_audit_event);
  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'audit-events', v_audit_events, now())
  on conflict (tenant_id, store_key)
  do update set payload = excluded.payload, updated_at = excluded.updated_at;

  insert into public.recruitos_sessions (tenant_id, token_hash, user_id, expires_at)
  values (p_tenant_id, v_token_hash, v_user_id, v_expires_at);

  return jsonb_build_object('created', true, 'users', v_users, 'session_created', true);
end;
$function$;

revoke all on function public.recruitos_bootstrap_workspace_owner_with_audit(uuid, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.recruitos_bootstrap_workspace_owner_with_audit(uuid, jsonb, jsonb, jsonb)
  to service_role;
