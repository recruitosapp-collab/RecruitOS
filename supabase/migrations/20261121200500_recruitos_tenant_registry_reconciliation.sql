-- Reconcile existing agency/workspace data into the SaaS registry.
-- Depends on 20261121200000_recruitos_saas_platform_foundation.sql.
-- Draft only; never applied. Preserve agency UUIDs used by workspace_stores.
alter table public.platform_plans
  add column if not exists limits jsonb not null default '{}'::jsonb;

-- Keep foundation plan feature/seat/credit columns intact while adding the
-- compatibility limits object used by the registry API.
insert into public.platform_plans (code, name, active, limits)
values ('free', 'Free Starter', true, '{}'::jsonb)
on conflict (code) do nothing;

-- Existing legacy membership email is not guaranteed to be present in source
-- schema; make it nullable rather than fabricating email addresses.
alter table public.platform_tenant_memberships
  alter column email drop not null;

-- Map agencies using existing IDs; deterministic suffix prevents slug collisions.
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

-- Only map UUID-shaped legacy IDs. Convert legacy inactive states to the
-- foundation schema's supported 'disabled' value. Non-UUID rows remain untouched.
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
  case when lower(wm.status) = 'active' then 'active' else 'disabled' end,
  wm.created_at,
  wm.updated_at
from public.workspace_memberships wm
join public.platform_tenants pt on pt.id = wm.tenant_id
where wm.user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
on conflict (tenant_id, app_user_id) do nothing;

-- Registry tables are server-only; maintain RLS and service-role access.
alter table public.platform_plans enable row level security;
alter table public.platform_tenants enable row level security;
alter table public.platform_tenant_memberships enable row level security;
revoke all on public.platform_plans, public.platform_tenants, public.platform_tenant_memberships from public, anon, authenticated;
grant all on public.platform_plans, public.platform_tenants, public.platform_tenant_memberships to service_role;
