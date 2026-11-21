-- Tenant team invitations and atomic invitation acceptance.
-- API stores only a SHA-256 digest of the invitation token; raw tokens are returned once.
create table if not exists public.platform_tenant_invitations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.platform_tenants(id) on delete restrict,
  email text not null,
  role_code text not null check (role_code in ('admin','recruiter','viewer')),
  app_role_id text,
  token_digest text not null unique check (token_digest ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
  invited_by_app_user_id uuid,
  expires_at timestamptz not null,
  accepted_by_app_user_id uuid,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (email = lower(trim(email)))
);

create index if not exists platform_tenant_invitations_tenant_status_idx
  on public.platform_tenant_invitations(tenant_id,status,created_at desc);
create index if not exists platform_tenant_invitations_expiry_idx
  on public.platform_tenant_invitations(expires_at) where status = 'pending';
create unique index if not exists platform_tenant_invitations_pending_email_idx
  on public.platform_tenant_invitations(tenant_id,email) where status = 'pending';

alter table public.platform_tenant_invitations enable row level security;
revoke all on public.platform_tenant_invitations from public, anon, authenticated;
grant select, insert, update, delete on public.platform_tenant_invitations to service_role;

create or replace function public.recruitos_accept_tenant_invitation(
  p_invitation_id uuid,
  p_token_digest text,
  p_app_user_id uuid,
  p_email text
)
returns table (tenant_id uuid, membership_id uuid, role_code text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invitation public.platform_tenant_invitations%rowtype;
  v_membership_id uuid;
  v_tenant_status text;
begin
  select * into v_invitation
  from public.platform_tenant_invitations
  where id = p_invitation_id and token_digest = p_token_digest
  for update;

  if not found then raise exception 'invitation not found' using errcode = 'P0002'; end if;
  select status into v_tenant_status from public.platform_tenants where id = v_invitation.tenant_id;
  if v_tenant_status is distinct from 'active' then raise exception 'tenant is not active' using errcode = '55000'; end if;
  if v_invitation.status <> 'pending' then raise exception 'invitation is not pending' using errcode = '55000'; end if;
  if v_invitation.expires_at <= now() then
    update public.platform_tenant_invitations set status='expired', updated_at=now() where id=v_invitation.id;
    raise exception 'invitation expired' using errcode = '55000';
  end if;
  if lower(trim(p_email)) <> v_invitation.email then raise exception 'invited email does not match' using errcode = '42501'; end if;

  insert into public.platform_tenant_memberships
    (tenant_id,app_user_id,email,role_code,status)
  values
    (v_invitation.tenant_id,p_app_user_id,v_invitation.email,v_invitation.role_code,'active')
  returning id into v_membership_id;

  update public.platform_tenant_invitations
  set status='accepted', accepted_by_app_user_id=p_app_user_id, accepted_at=now(), updated_at=now()
  where id=v_invitation.id;

  return query select v_invitation.tenant_id,v_membership_id,v_invitation.role_code;
end;
$$;

revoke all on function public.recruitos_accept_tenant_invitation(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.recruitos_accept_tenant_invitation(uuid,text,uuid,text) to service_role;

comment on table public.platform_tenant_invitations is 'Tenant-scoped invitations. Invitation tokens are stored as SHA-256 digests and are returned only once by the API.';
