create or replace function public.recruitos_bootstrap_workspace_owner_with_audit(
  p_tenant_id uuid, p_user jsonb, p_audit_event jsonb, p_session jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_users jsonb;
  v_audit_events jsonb;
  v_email text;
  v_user_id uuid;
  v_token_hash text;
  v_expires_at timestamptz;
begin
  if p_tenant_id is null then raise exception 'RecruitOS tenant ID is required' using errcode = '22023'; end if;
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then raise exception 'RecruitOS workspace not found' using errcode = 'P0002'; end if;

  if jsonb_typeof(p_user) <> 'object'
     or coalesce(p_user->>'name', '') = ''
     or coalesce(p_user->>'roleId', '') <> 'owner'
     or coalesce(p_user->>'isOwner', 'false') <> 'true'
     or coalesce(p_user->>'active', 'false') <> 'true'
     or coalesce(p_user->>'salt', '') !~ '^[0-9a-fA-F]{32}$'
     or coalesce(p_user->>'passwordHash', '') !~ '^[0-9a-fA-F]{128}$'
     or coalesce(p_user->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  then raise exception 'RecruitOS owner account payload is invalid' using errcode = '22023'; end if;

  v_email := lower(trim(coalesce(p_user->>'email', '')));
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'RecruitOS owner email is invalid' using errcode = '22023';
  end if;
  v_user_id := (p_user->>'id')::uuid;

  if jsonb_typeof(p_audit_event) <> 'object'
     or coalesce(p_audit_event->>'action', '') <> 'initialized'
     or coalesce(p_audit_event->>'entityType', '') <> 'WorkspaceOwner'
     or coalesce(p_audit_event->>'actorId', '') <> v_user_id::text
     or coalesce(p_audit_event->>'entityId', '') <> v_user_id::text
  then raise exception 'RecruitOS owner audit event payload is invalid' using errcode = '22023'; end if;

  if jsonb_typeof(p_session) <> 'object'
     or coalesce(p_session->>'token_hash', '') !~ '^[0-9a-f]{64}$'
     or coalesce(p_session->>'expires_at', '') = ''
  then raise exception 'RecruitOS owner session payload is invalid' using errcode = '22023'; end if;
  v_token_hash := p_session->>'token_hash';
  begin v_expires_at := (p_session->>'expires_at')::timestamptz;
  exception when others then raise exception 'RecruitOS owner session expiry is invalid' using errcode = '22023'; end;
  if v_expires_at <= now() then raise exception 'RecruitOS owner session is already expired' using errcode = '22023'; end if;

  select payload into v_users from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'users' for update;
  if not found then v_users := '[]'::jsonb;
  elsif jsonb_typeof(v_users) <> 'array' then raise exception 'RecruitOS user store is invalid' using errcode = '22023'; end if;
  if jsonb_array_length(v_users) > 0 then
    return jsonb_build_object('created', false, 'reason', 'already_initialized', 'users', v_users, 'session_created', false);
  end if;
  if exists (select 1 from jsonb_array_elements(v_users) as existing_user
             where lower(coalesce(existing_user->>'email', '')) = v_email) then
    return jsonb_build_object('created', false, 'reason', 'email_exists', 'users', v_users, 'session_created', false);
  end if;

  v_users := jsonb_build_array(p_user);
  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'users', v_users, now())
  on conflict (tenant_id, store_key) do update set payload = excluded.payload, updated_at = excluded.updated_at;

  insert into public.workspace_memberships (tenant_id, user_id, role_key, status, updated_at)
  values (p_tenant_id, v_user_id::text, 'owner', 'active', now())
  on conflict (tenant_id, user_id) do update set role_key = 'owner', status = 'active', updated_at = now();

  select payload into v_audit_events from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'audit-events' for update;
  if not found then v_audit_events := '[]'::jsonb;
  elsif jsonb_typeof(v_audit_events) <> 'array' then raise exception 'RecruitOS audit event store is invalid' using errcode = '22023'; end if;
  v_audit_events := v_audit_events || jsonb_build_array(p_audit_event);
  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'audit-events', v_audit_events, now())
  on conflict (tenant_id, store_key) do update set payload = excluded.payload, updated_at = excluded.updated_at;

  insert into public.recruitos_sessions (tenant_id, token_hash, user_id, expires_at)
  values (p_tenant_id, v_token_hash, v_user_id, v_expires_at);

  return jsonb_build_object('created', true, 'users', v_users, 'session_created', true);
end;
$function$;

revoke all on function public.recruitos_bootstrap_workspace_owner_with_audit(uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_bootstrap_workspace_owner_with_audit(uuid, jsonb, jsonb, jsonb) to service_role;
