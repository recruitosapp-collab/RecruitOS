-- Platform-admin controls for workspace suspension and entitlement overrides.
-- Additive, server/service-role only.
create table if not exists public.platform_workspace_controls (
  tenant_id uuid primary key references public.agencies(id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'suspended')),
  feature_overrides jsonb not null default '{}'::jsonb,
  reason text,
  suspended_at timestamptz,
  suspended_by_email text,
  updated_at timestamptz not null default now(),
  updated_by_email text
);
alter table public.platform_workspace_controls enable row level security;
revoke all on table public.platform_workspace_controls from public, anon, authenticated;
grant select, insert, update on table public.platform_workspace_controls to service_role;
comment on table public.platform_workspace_controls is 'Platform-admin workspace controls. API service role only; changes are audit logged.';
