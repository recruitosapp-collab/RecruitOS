-- RecruitOS multi-tenant and platform-admin foundation (additive only).
-- This migration does not change existing workspace data or activate admin access.
-- API authorization/membership migration must be implemented before using these tables.

create table if not exists public.workspace_memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  user_id text not null,
  role_key text not null default 'member',
  status text not null default 'active' check (status in ('active', 'invited', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, user_id)
);

create index if not exists workspace_memberships_user_status_idx
  on public.workspace_memberships (user_id, status);
create index if not exists workspace_memberships_tenant_status_idx
  on public.workspace_memberships (tenant_id, status);

create table if not exists public.platform_admins (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  status text not null default 'active' check (status in ('active', 'revoked')),
  created_at timestamptz not null default now(),
  created_by_email text,
  revoked_at timestamptz,
  revoked_by_email text,
  unique (email),
  check (email = lower(trim(email)) and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);

create table if not exists public.platform_admin_audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_email text not null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  target_tenant_id uuid references public.agencies(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists platform_admin_audit_events_created_idx
  on public.platform_admin_audit_events (created_at desc);
create index if not exists platform_admin_audit_events_tenant_idx
  on public.platform_admin_audit_events (target_tenant_id, created_at desc);

alter table public.workspace_memberships enable row level security;
alter table public.platform_admins enable row level security;
alter table public.platform_admin_audit_events enable row level security;

revoke all on table public.workspace_memberships, public.platform_admins, public.platform_admin_audit_events from public, anon, authenticated;
grant select, insert, update, delete on table public.workspace_memberships to service_role;
grant select, insert, update, delete on table public.platform_admins to service_role;
grant select, insert on table public.platform_admin_audit_events to service_role;

comment on table public.workspace_memberships is
  'Tenant membership foundation. API must authorize by authenticated user_id and tenant_id; not yet wired into application routes.';
comment on table public.platform_admins is
  'Privileged platform admin allowlist. Server-only; email must be normalized. Application bootstrap and authorization are not yet implemented.';
comment on table public.platform_admin_audit_events is
  'Server-only append-oriented audit history for cross-tenant platform administration.';
