-- RecruitOS private pilot persistence bridge.
-- This tenant-scoped JSONB store preserves current API payloads while normalized
-- domain tables and Supabase Auth are implemented. Do not expose these tables to
-- browser clients.

create table if not exists public.agencies (
  id uuid primary key,
  name text not null check (char_length(trim(name)) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.agencies (id, name)
values ('9d2aa51c-c29c-4602-8d2c-60a19c482218', 'RecruitOS')
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recruitos-private-documents', 'recruitos-private-documents', false, 15728640, array['application/octet-stream']::text[])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.workspace_stores (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  store_key text not null check (store_key in (
    'users',
    'workspace',
    'documents',
    'roles',
    'sessions',
    'audit-events',
    'settings'
  )),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, store_key)
);

alter table public.agencies enable row level security;
alter table public.workspace_stores enable row level security;

revoke all on table public.agencies from public, anon, authenticated;
revoke all on table public.workspace_stores from public, anon, authenticated;
grant select, insert, update, delete on table public.agencies to service_role;
grant select, insert, update, delete on table public.workspace_stores to service_role;

comment on table public.agencies is
  'RecruitOS agency directory. This first deployment is a private single-agency pilot.';
comment on table public.workspace_stores is
  'Private server-only tenant-scoped persistence bridge. service_role bypasses RLS; API authorization and tenant_id filtering are mandatory. Normalize domain data before multi-agency SaaS launch.';

-- Keep the existing RLS-enforcement event trigger active while preventing API roles
-- from invoking its SECURITY DEFINER function directly.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
