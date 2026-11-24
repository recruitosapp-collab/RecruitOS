-- Tenant/vendor scoped messages on candidate submissions.
-- Draft additive migration; service-role-only access is enforced by the API.
alter table public.platform_tenant_vendor_submissions
  drop constraint if exists platform_tenant_vendor_submissions_tenant_id_id_vendor_partner_id_key;
alter table public.platform_tenant_vendor_submissions
  add constraint platform_tenant_vendor_submissions_tenant_id_id_vendor_partner_id_key
  unique (tenant_id,id,vendor_partner_id);

create table if not exists public.platform_tenant_vendor_submission_messages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  submission_id uuid not null,
  vendor_partner_id uuid not null,
  author_app_user_id uuid not null,
  author_role text not null check (author_role in ('agency','vendor')),
  message text not null check (char_length(trim(message)) between 1 and 2000),
  created_at timestamptz not null default now(),
  foreign key (tenant_id,submission_id,vendor_partner_id)
    references public.platform_tenant_vendor_submissions(tenant_id,id,vendor_partner_id) on delete restrict,
  foreign key (tenant_id,vendor_partner_id)
    references public.platform_tenant_vendor_partners(tenant_id,id) on delete restrict
);
create index if not exists platform_tenant_vendor_submission_messages_thread_idx
  on public.platform_tenant_vendor_submission_messages(tenant_id,submission_id,created_at,id);
alter table public.platform_tenant_vendor_submission_messages enable row level security;
revoke all on public.platform_tenant_vendor_submission_messages from public,anon,authenticated;
grant select,insert,update,delete on public.platform_tenant_vendor_submission_messages to service_role;
