-- RecruitOS SaaS platform foundation (additive; does not migrate legacy agency data).
-- All access remains server-only. Browser roles are explicitly revoked.

create table if not exists public.platform_tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 200),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  status text not null default 'pending' check (status in ('pending','active','suspended','closed')),
  plan_code text not null default 'free',
  billing_email text,
  created_by_platform_admin_email text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.platform_tenant_memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.platform_tenants(id) on delete restrict,
  app_user_id uuid not null,
  email text not null,
  role_code text not null check (role_code in ('owner','admin','recruiter','viewer')),
  status text not null default 'invited' check (status in ('invited','active','disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, app_user_id),
  unique (tenant_id, email)
);

create table if not exists public.platform_plans (
  code text primary key,
  name text not null,
  active boolean not null default true,
  seat_limit integer,
  storage_limit_bytes bigint,
  monthly_ai_credits integer not null default 0,
  features jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.platform_plans(code,name,seat_limit,storage_limit_bytes,monthly_ai_credits,features)
values
 ('free','Free Starter',1,1073741824,50,'{"agency_os":true,"ai_suite":false}'::jsonb),
 ('starter','Starter',2,5368709120,200,'{"agency_os":true,"ai_suite":false}'::jsonb),
 ('growth','Growth',5,26843545600,600,'{"agency_os":true,"ai_suite":true}'::jsonb),
 ('professional','Professional',10,107374182400,1500,'{"agency_os":true,"ai_suite":true}'::jsonb)
on conflict(code) do nothing;

create table if not exists public.platform_subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.platform_tenants(id) on delete restrict,
  plan_code text not null references public.platform_plans(code),
  status text not null default 'trial' check (status in ('trial','active','past_due','cancelled','expired')),
  billing_interval text not null default 'monthly' check (billing_interval in ('monthly','annual','custom')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  provider text,
  provider_subscription_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.platform_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.platform_tenants(id) on delete restrict,
  credit_type text not null default 'ai',
  delta integer not null check (delta <> 0),
  reason text not null,
  reference_type text,
  reference_id text,
  actor_platform_admin_email text,
  actor_app_user_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.platform_audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_email text not null,
  action text not null,
  tenant_id uuid references public.platform_tenants(id) on delete restrict,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.platform_tenants enable row level security;
alter table public.platform_tenant_memberships enable row level security;
alter table public.platform_plans enable row level security;
alter table public.platform_subscriptions enable row level security;
alter table public.platform_credit_ledger enable row level security;
alter table public.platform_audit_events enable row level security;

revoke all on public.platform_tenants, public.platform_tenant_memberships, public.platform_plans,
 public.platform_subscriptions, public.platform_credit_ledger, public.platform_audit_events from public, anon, authenticated;
grant select, insert, update, delete on public.platform_tenants, public.platform_tenant_memberships,
 public.platform_plans, public.platform_subscriptions, public.platform_credit_ledger,
 public.platform_audit_events to service_role;

comment on table public.platform_tenants is 'RecruitOS SaaS tenant registry. Server-only; tenant access is resolved from authenticated memberships.';
comment on table public.platform_tenant_memberships is 'Tenant-scoped application-user membership and role mapping. app_user_id refers to RecruitOS app user UUID.';
comment on table public.platform_credit_ledger is 'Append-only platform credit ledger; balance is derived from entries.';
