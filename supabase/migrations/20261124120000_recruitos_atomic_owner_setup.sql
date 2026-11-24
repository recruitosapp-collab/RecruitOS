-- Atomic first-owner bootstrap shared by the legacy API and Cloudflare Worker.
-- Serializes setup against the agency row so two backends cannot create separate owners.
create or replace function public.recruitos_bootstrap_workspace_owner(
  p_tenant_id uuid,
  p_user jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_users jsonb;
  v_email text;
  v_user_id uuid;
begin
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS workspace not found' using errcode = 'P0002';
  end if;

  if jsonb_typeof(p_user) <> 'object'
     or coalesce(p_user->>'name', '') = ''
     or coalesce(p_user->>'roleId', '') <> 'owner'
     or coalesce(p_user->>'isOwner', 'false') <> 'true'
     or coalesce(p_user->>'active', 'false') <> 'true'
     or coalesce(p_user->>'salt', '') !~ '^[0-9a-fA-F]{32}$'
     or coalesce(p_user->>'passwordHash', '') !~ '^[0-9a-fA-F]{128}$'
     or coalesce(p_user->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'RecruitOS owner account payload is invalid' using errcode = '22023';
  end if;

  v_email := lower(trim(coalesce(p_user->>'email', '')));
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'RecruitOS owner email is invalid' using errcode = '22023';
  end if;
  v_user_id := (p_user->>'id')::uuid;

  select payload into v_users
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'users'
  for update;

  if not found then
    v_users := '[]'::jsonb;
  elsif jsonb_typeof(v_users) <> 'array' then
    raise exception 'RecruitOS user store is invalid' using errcode = '22023';
  end if;

  if jsonb_array_length(v_users) > 0 then
    return jsonb_build_object('created', false, 'reason', 'already_initialized', 'users', v_users);
  end if;

  if exists (
    select 1 from jsonb_array_elements(v_users) as existing_user
    where lower(coalesce(existing_user->>'email', '')) = v_email
  ) then
    return jsonb_build_object('created', false, 'reason', 'email_exists', 'users', v_users);
  end if;

  v_users := jsonb_build_array(p_user);
  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'users', v_users, now())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  insert into public.workspace_memberships (tenant_id, user_id, role_key, status, updated_at)
  values (p_tenant_id, v_user_id::text, 'owner', 'active', now())
  on conflict (tenant_id, user_id) do update
    set role_key = 'owner', status = 'active', updated_at = now();

  return jsonb_build_object('created', true, 'users', v_users);
end;
$$;

revoke all on function public.recruitos_bootstrap_workspace_owner(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_bootstrap_workspace_owner(uuid, jsonb) to service_role;
