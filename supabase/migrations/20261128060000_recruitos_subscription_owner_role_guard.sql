-- Tighten the shared subscription/billing owner assertion after the initial lifecycle rollout.
-- Draft only. Apply after the complete AI/Billing migration chain in disposable PostgreSQL staging.

do $migration$
begin
  if pg_catalog.to_regclass('public.workspace_memberships') is null
    or pg_catalog.to_regclass('public.workspace_stores') is null
    or pg_catalog.to_regprocedure('public.recruitos_assert_subscription_owner(uuid,text)') is null then
    raise exception 'Apply the subscription lifecycle owner assertion before this hardening migration';
  end if;
end;
$migration$;

create or replace function public.recruitos_assert_subscription_owner(p_tenant_id uuid, p_actor_id text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if p_tenant_id is null
    or p_actor_id is null
    or length(btrim(p_actor_id)) not between 1 and 128 then
    raise exception 'Invalid subscription actor' using errcode = '22023';
  end if;

  -- A legacy users.isOwner snapshot alone is not authoritative. Require the
  -- same active owner role used by Public API integration management, and lock
  -- the membership row so a concurrent role change cannot race this operation.
  perform 1
  from public.workspace_memberships m
  where m.tenant_id = p_tenant_id
    and m.user_id = p_actor_id
    and m.status = 'active'
    and m.role_key = 'owner'
  for share;

  if not found then
    raise exception 'Active workspace owner membership is required' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.workspace_stores ws
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(ws.payload) = 'array' then ws.payload else '[]'::jsonb end
    ) u
    where ws.tenant_id = p_tenant_id
      and ws.store_key = 'users'
      and u->>'id' = p_actor_id
      and u->>'isOwner' = 'true'
      and u->>'active' = 'true'
  ) then
    raise exception 'Active workspace owner snapshot is required' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.recruitos_assert_subscription_owner(uuid,text) from public, anon, authenticated;
grant execute on function public.recruitos_assert_subscription_owner(uuid,text) to service_role;
comment on function public.recruitos_assert_subscription_owner(uuid,text) is
  'Tenant-bound owner assertion for subscription, billing and AI consent RPCs. Requires active role_key=owner membership plus matching active legacy owner snapshot; locks the membership row.';
