-- RecruitOS vendor candidate submissions and duplicate ownership guard.
-- Additive draft migration. Apply only to an isolated non-production branch after reviewing the tenant foundation.
create table if not exists public.platform_tenant_vendor_submissions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.platform_tenants(id) on delete restrict,
  vendor_partner_id uuid not null,
  requirement_id text not null,
  candidate_name text not null check (char_length(trim(candidate_name)) between 2 and 120),
  candidate_email text not null check (candidate_email = lower(trim(candidate_email))),
  candidate_email_digest text not null check (candidate_email_digest ~ '^[a-f0-9]{64}$'),
  candidate_phone text not null check (char_length(trim(candidate_phone)) between 7 and 24),
  candidate_location text,
  experience_years numeric(4,1) not null default 0 check (experience_years between 0 and 60),
  current_company text,
  notes text,
  consent_confirmed boolean not null check (consent_confirmed = true),
  consent_recorded_at timestamptz not null,
  submitted_by_app_user_id uuid not null,
  status text not null default 'submitted' check (status in ('submitted','reviewing','shortlisted','rejected','withdrawn','hired')),
  reviewed_by_app_user_id uuid,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenant_id,vendor_partner_id)
    references public.platform_tenant_vendor_partners(tenant_id,id) on delete restrict,
  unique (tenant_id,id)
);
create unique index if not exists platform_tenant_vendor_submissions_candidate_requirement_uidx
  on public.platform_tenant_vendor_submissions(tenant_id,requirement_id,candidate_email_digest);
create index if not exists platform_tenant_vendor_submissions_vendor_status_idx
  on public.platform_tenant_vendor_submissions(tenant_id,vendor_partner_id,status,created_at desc);
create index if not exists platform_tenant_vendor_submissions_tenant_status_idx
  on public.platform_tenant_vendor_submissions(tenant_id,status,created_at desc);

alter table public.platform_tenant_vendor_submissions enable row level security;
revoke all on public.platform_tenant_vendor_submissions from public,anon,authenticated;
grant select,insert,update,delete on public.platform_tenant_vendor_submissions to service_role;
