-- Enforce active workspace membership at the durable Worker session boundary.
-- Draft only: validate in a disposable non-production PostgreSQL/Supabase database.
-- Pin the existing SECURITY DEFINER membership writers as well. Their table
-- references remain in public, while built-ins resolve from pg_catalog and
-- temporary schemas cannot shadow public relations.
alter function public.recruitos_bootstrap_workspace_owner(uuid, jsonb)
  set search_path = pg_catalog, public, pg_temp;
alter function public.recruitos_replace_workspace_users(uuid, jsonb, jsonb)
  set search_path = pg_catalog, public, pg_temp;

-- Backfill membership rows for users that already exist in the tenant-scoped
-- users store. Preserve any existing membership status; only missing mappings
-- are created. This keeps current pilot accounts able to sign in after rollout.
insert into public.workspace_memberships
  (tenant_id, user_id, role_key, status, updated_at)
select
  stores.tenant_id,
  member->>'id',
  case
    when coalesce(member->>'isOwner', 'false') = 'true' then 'owner'
    else coalesce(nullif(member->>'roleId', ''), 'viewer')
  end,
  case when coalesce(member->>'active', 'false') = 'true' then 'active' else 'suspended' end,
  statement_timestamp()
from public.workspace_stores as stores
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(stores.payload) = 'array' then stores.payload else '[]'::jsonb end
) as member
where stores.store_key = 'users'
  and coalesce(member->>'id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-- This matches RecruitOS's current agencies/workspace_memberships/recruitos_sessions
-- schema; it intentionally does not depend on the divergent platform_tenants schema.

create or replace function public.recruitos_create_worker_session(
  p_tenant_id uuid,
  p_token_hash text,
  p_user_id uuid,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_rows bigint;
begin
  if p_tenant_id is null
    or p_user_id is null
    or p_token_hash is null
    or p_token_hash !~ '^[a-f0-9]{64}$'
    or p_expires_at is null
    or not isfinite(p_expires_at)
    or p_expires_at <= statement_timestamp() then
    raise exception 'Invalid RecruitOS worker session arguments' using errcode = '22023';
  end if;

  -- Lock order matches recruitos_replace_workspace_users:
  -- agency first, then tenant membership. This serializes login against
  -- membership suspension/removal without introducing a cross-tenant lock.
  perform 1
  from public.agencies as a
  where a.id = p_tenant_id
  for share;

  if not found then
    raise exception 'RecruitOS tenant does not exist' using errcode = 'P0002';
  end if;

  perform 1
  from public.workspace_memberships as m
  where m.tenant_id = p_tenant_id
    and m.user_id = p_user_id::text
    and m.status = 'active'
  for share;

  if not found then
    raise exception 'Active RecruitOS workspace membership is required' using errcode = '42501';
  end if;

  insert into public.recruitos_sessions as existing
    (tenant_id, token_hash, user_id, expires_at)
  values
    (p_tenant_id, p_token_hash, p_user_id, p_expires_at)
  on conflict (tenant_id, token_hash) do update
    set expires_at = excluded.expires_at
    where existing.user_id = excluded.user_id;

  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'RecruitOS session digest is already bound to another user' using errcode = '23505';
  end if;
end;
$function$;

revoke all on function public.recruitos_create_worker_session(uuid, text, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.recruitos_create_worker_session(uuid, text, uuid, timestamptz)
  to service_role;

-- Membership suspension/removal and session revocation commit or roll back together.
create or replace function public.recruitos_revoke_worker_sessions_on_membership_disable()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  if old.status = 'active'
    and new.status <> 'active'
    and new.user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    delete from public.recruitos_sessions as s
    where s.tenant_id = new.tenant_id
      and s.user_id = new.user_id::uuid;
  end if;
  return new;
end;
$function$;

revoke all on function public.recruitos_revoke_worker_sessions_on_membership_disable()
  from public, anon, authenticated;

drop trigger if exists recruitos_revoke_worker_sessions_on_membership_disable
  on public.workspace_memberships;

create trigger recruitos_revoke_worker_sessions_on_membership_disable
after update of status on public.workspace_memberships
for each row
when (old.status is distinct from new.status)
execute function public.recruitos_revoke_worker_sessions_on_membership_disable();

comment on function public.recruitos_create_worker_session(uuid, text, uuid, timestamptz) is
  'Creates a durable Worker session only for an active workspace member; tenant and membership locks serialize against membership disable.';
comment on function public.recruitos_revoke_worker_sessions_on_membership_disable() is
  'Atomically revokes tenant-local durable Worker sessions when workspace membership is suspended or otherwise made inactive.';

on conflict (tenant_id, user_id) do nothing;

-- Remove any durable sessions that belong to users whose backfilled or
-- pre-existing membership is not active. This is tenant-scoped and runs once
-- in the same migration transaction as the membership backfill.
delete from public.recruitos_sessions as sessions
using public.workspace_memberships as memberships
where sessions.tenant_id = memberships.tenant_id
  and sessions.user_id::text = memberships.user_id
  and memberships.status <> 'active';

-- This matches RecruitOS's current agencies/workspace_memberships/recruitos_sessions
-- schema; it intentionally does not depend on the divergent platform_tenants schema.

create or replace function public.recruitos_create_worker_session(
  p_tenant_id uuid,
  p_token_hash text,
  p_user_id uuid,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_rows bigint;
begin
  if p_tenant_id is null
    or p_user_id is null
    or p_token_hash is null
    or p_token_hash !~ '^[a-f0-9]{64}$'
    or p_expires_at is null
    or not isfinite(p_expires_at)
    or p_expires_at <= statement_timestamp() then
    raise exception 'Invalid RecruitOS worker session arguments' using errcode = '22023';
  end if;

  -- Lock order matches recruitos_replace_workspace_users:
  -- agency first, then tenant membership. This serializes login against
  -- membership suspension/removal without introducing a cross-tenant lock.
  perform 1
  from public.agencies as a
  where a.id = p_tenant_id
  for share;

  if not found then
    raise exception 'RecruitOS tenant does not exist' using errcode = 'P0002';
  end if;

  perform 1
  from public.workspace_memberships as m
  where m.tenant_id = p_tenant_id
    and m.user_id = p_user_id::text
    and m.status = 'active'
  for share;

  if not found then
    raise exception 'Active RecruitOS workspace membership is required' using errcode = '42501';
  end if;

  insert into public.recruitos_sessions as existing
    (tenant_id, token_hash, user_id, expires_at)
  values
    (p_tenant_id, p_token_hash, p_user_id, p_expires_at)
  on conflict (tenant_id, token_hash) do update
    set expires_at = excluded.expires_at
    where existing.user_id = excluded.user_id;

  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'RecruitOS session digest is already bound to another user' using errcode = '23505';
  end if;
end;
$function$;

revoke all on function public.recruitos_create_worker_session(uuid, text, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.recruitos_create_worker_session(uuid, text, uuid, timestamptz)
  to service_role;

-- Membership suspension/removal and session revocation commit or roll back together.
create or replace function public.recruitos_revoke_worker_sessions_on_membership_disable()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  if old.status = 'active'
    and new.status <> 'active'
    and new.user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    delete from public.recruitos_sessions as s
    where s.tenant_id = new.tenant_id
      and s.user_id = new.user_id::uuid;
  end if;
  return new;
end;
$function$;

revoke all on function public.recruitos_revoke_worker_sessions_on_membership_disable()
  from public, anon, authenticated;

drop trigger if exists recruitos_revoke_worker_sessions_on_membership_disable
  on public.workspace_memberships;

create trigger recruitos_revoke_worker_sessions_on_membership_disable
after update of status on public.workspace_memberships
for each row
when (old.status is distinct from new.status)
execute function public.recruitos_revoke_worker_sessions_on_membership_disable();

comment on function public.recruitos_create_worker_session(uuid, text, uuid, timestamptz) is
  'Creates a durable Worker session only for an active workspace member; tenant and membership locks serialize against membership disable.';
comment on function public.recruitos_revoke_worker_sessions_on_membership_disable() is
  'Atomically revokes tenant-local durable Worker sessions when workspace membership is suspended or otherwise made inactive.';
