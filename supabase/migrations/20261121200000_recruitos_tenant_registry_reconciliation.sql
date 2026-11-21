-- Reconcile the current agency/workspace schema with RecruitOS tenant registry APIs.
-- This migration is intentionally additive and has NOT been applied to any Supabase environment.
-- Preserve existing agency UUIDs so workspace_stores tenant_id values remain valid.

create table if not exists public.platform_plans (
  code text primary key,
  name text not null,
  active boolean not null default true,
  limits jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.platform_tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  plan_code text not null references public.platform_plans(code),
  billing_email text,
  status text not null default 'pending',
  created_by_platform_admin_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_tenants_status_check
    check (status in ('pending','provisioning','active','suspended','closed'))
);

create table if not exists public.platform_tenant_memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.platform_tenants(id) on delete cascade,
  app_user_id uuid not null,
  email text,
  role_code text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_tenant_memberships_role_check
    check (role_code in ('owner','admin','recruiter','viewer')),
  constraint platform_tenant_memberships_status_check
    check (status in ('active','inactive','invited','suspended')),
  constraint platform_tenant_memberships_tenant_user_unique
    unique (tenant_id, app_user_id)
);

create index if not exists platform_tenant_memberships_user_idx
  on public.platform_tenant_memberships(app_user_id, status);
create index if not exists platform_tenants_status_idx
  on public.platform_tenants(status, created_at desc);

insert into public.platform_plans (code, name, active, limits)
values ('free', 'Free', true, '{}'::jsonb)
on conflict (code) do nothing;

-- Map existing agencies into the registry using their existing IDs.
-- The slug is deterministic and receives a UUID suffix to guarantee uniqueness.
insert into public.platform_tenants
  (id, name, slug, plan_code, status, created_at, updated_at)
select
  a.id,
  a.name,
  coalesce(nullif(trim(both '-' from lower(regexp_replace(a.name, '[^a-zA-Z0-9]+', '-', 'g'))), ''),
           'agency') || '-' || substr(a.id::text, 1, 8),
  'free',
  'active',
  a.created_at,
  a.updated_at
from public.agencies a
on conflict (id) do nothing;

-- Existing workspace_memberships user IDs are text. Map only UUID-shaped values
-- to the new UUID membership table. Legacy rows remain untouched for compatibility.
insert into public.platform_tenant_memberships
  (tenant_id, app_user_id, role_code, status, created_at, updated_at)
select
  wm.tenant_id,
  wm.user_id::uuid,
  case
    when lower(wm.role_key) in ('owner') then 'owner'
    when lower(wm.role_key) in ('admin','administrator') then 'admin'
    when lower(wm.role_key) in ('viewer','read-only','readonly') then 'viewer'
    else 'recruiter'
  end,
  case when lower(wm.status) = 'active' then 'active' else 'inactive' end,
  wm.created_at,
  wm.updated_at
from public.workspace_memberships wm
where wm.user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
on conflict (tenant_id, app_user_id) do nothing;

alter table public.platform_plans enable row level security;
alter table public.platform_tenants enable row level security;
alter table public.platform_tenant_memberships enable row level security;

revoke all on public.platform_plans from anon, authenticated;
revoke all on public.platform_tenants from anon, authenticated;
revoke all on public.platform_tenant_memberships from anon, authenticated;
grant all on public.platform_plans to service_role;
grant all on public.platform_tenants to service_role;
grant all on public.platform_tenant_memberships to service_role;

create or replace function public.recruitos_begin_tenant_owner_provisioning(p_tenant_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_id uuid;
begin
  update public.platform_tenants
  set status = 'provisioning', updated_at = now()
  where id = p_tenant_id and status = 'pending'
  returning id into v_tenant_id;

  if v_tenant_id is null then
    raise exception 'tenant is missing or not pending' using errcode = '55000';
  end if;
  return v_tenant_id;
end;
$$;

create or replace function public.recruitos_provision_tenant_owner(
  p_tenant_id uuid,
  p_app_user_id uuid,
  p_email text
)
returns table (tenant_id uuid, tenant_status text, membership_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_status text;
  v_membership_id uuid;
begin
  if p_tenant_id is null or p_app_user_id is null or p_email is null or length(trim(p_email)) = 0 then
    raise exception 'invalid provisioning arguments' using errcode = '22023';
  end if;

  select status into v_tenant_status
  from public.platform_tenants
  where id = p_tenant_id
  for update;

  if not found then
    raise exception 'tenant not found' using errcode = 'P0002';
  end if;
  if v_tenant_status <> 'provisioning' then
    raise exception 'tenant is not in provisioning state' using errcode = '55000';
  end if;

  insert into public.platform_tenant_memberships
    (tenant_id, app_user_id, email, role_code, status)
  values
    (p_tenant_id, p_app_user_id, lower(trim(p_email)), 'owner', 'active')
  returning id into v_membership_id;

  update public.platform_tenants
  set status = 'active', updated_at = now()
  where id = p_tenant_id;

  return query select p_tenant_id, 'active'::text, v_membership_id;
end;
$$;

create or replace function public.recruitos_cancel_tenant_owner_provisioning(p_tenant_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_id uuid;
begin
  update public.platform_tenants
  set status = 'pending', updated_at = now()
  where id = p_tenant_id and status = 'provisioning'
  returning id into v_tenant_id;
  return v_tenant_id is not null;
end;
$$;

revoke all on function public.recruitos_begin_tenant_owner_provisioning(uuid) from public, anon, authenticated;
revoke all on function public.recruitos_provision_tenant_owner(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.recruitos_cancel_tenant_owner_provisioning(uuid) from public, anon, authenticated;
grant execute on function public.recruitos_begin_tenant_owner_provisioning(uuid) to service_role;
grant execute on function public.recruitos_provision_tenant_owner(uuid, uuid, text) to service_role;
grant execute on function public.recruitos_cancel_tenant_owner_provisioning(uuid) to service_role;
