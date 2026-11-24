-- Optimistic, tenant-serialized user-store updates with membership reconciliation.
create or replace function public.recruitos_replace_workspace_users(
  p_tenant_id uuid,
  p_expected_users jsonb,
  p_users jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_current jsonb;
  v_owner_id text;
  v_owner_count integer;
begin
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS workspace not found' using errcode = 'P0002';
  end if;

  if jsonb_typeof(p_expected_users) <> 'array' or jsonb_typeof(p_users) <> 'array' then
    raise exception 'RecruitOS user collections must be arrays' using errcode = '22023';
  end if;

  select payload into v_current
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'users'
  for update;

  if v_current is distinct from p_expected_users then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_users) as u
    where coalesce(u->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       or coalesce(u->>'email', '') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
       or coalesce(u->>'roleId', '') = ''
       or coalesce(u->>'salt', '') !~ '^[0-9a-fA-F]{32}$'
       or coalesce(u->>'passwordHash', '') !~ '^[0-9a-fA-F]{128}$'
  ) then
    raise exception 'RecruitOS user record is invalid' using errcode = '22023';
  end if;

  if (select count(*) from jsonb_array_elements(p_users)) <>
     (select count(distinct lower(u->>'email')) from jsonb_array_elements(p_users) as u) then
    raise exception 'RecruitOS user emails must be unique' using errcode = '23505';
  end if;

  if (select count(*) from jsonb_array_elements(p_users)) <>
     (select count(distinct u->>'id') from jsonb_array_elements(p_users) as u) then
    raise exception 'RecruitOS user IDs must be unique' using errcode = '23505';
  end if;

  select count(*) into v_owner_count
  from jsonb_array_elements(p_users) as u
  where coalesce(u->>'isOwner', 'false') = 'true' and coalesce(u->>'active', 'false') = 'true';
  if v_owner_count <> 1 then
    raise exception 'RecruitOS workspace must retain exactly one active owner' using errcode = '22023';
  end if;

  select u->>'id' into v_owner_id
  from jsonb_array_elements(coalesce(v_current, '[]'::jsonb)) as u
  where coalesce(u->>'isOwner', 'false') = 'true'
  limit 1;
  if v_owner_id is not null and not exists (
    select 1 from jsonb_array_elements(p_users) as u
    where u->>'id' = v_owner_id and coalesce(u->>'isOwner', 'false') = 'true' and coalesce(u->>'active', 'false') = 'true'
  ) then
    raise exception 'RecruitOS workspace owner cannot be removed or deactivated' using errcode = '22023';
  end if;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'users', p_users, now())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  insert into public.workspace_memberships (tenant_id, user_id, role_key, status, updated_at)
  select
    p_tenant_id,
    u->>'id',
    case when coalesce(u->>'isOwner', 'false') = 'true' then 'owner' else coalesce(u->>'roleId', 'viewer') end,
    case when coalesce(u->>'active', 'false') = 'true' then 'active' else 'suspended' end,
    now()
  from jsonb_array_elements(p_users) as u
  on conflict (tenant_id, user_id) do update
    set role_key = excluded.role_key, status = excluded.status, updated_at = now();

  update public.workspace_memberships
  set status = 'suspended', updated_at = now()
  where tenant_id = p_tenant_id
    and user_id not in (select u->>'id' from jsonb_array_elements(p_users) as u);

  return jsonb_build_object('saved', true);
end;
$$;

revoke all on function public.recruitos_replace_workspace_users(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_replace_workspace_users(uuid, jsonb, jsonb) to service_role;
