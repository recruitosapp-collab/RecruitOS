-- RecruitOS agency onboarding and workspace invitations.
-- Additive migration: agencies are created only by an authenticated Platform Admin;
-- invitation tokens are stored as SHA-256 digests and can be accepted once.

create table if not exists public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  invitation_type text not null check (invitation_type in ('agency_owner','team_member')),
  email text not null check (email = lower(trim(email))),
  role_id text not null,
  role_key text not null check (role_key in ('owner','admin','recruiter','viewer')),
  token_digest text not null unique check (token_digest ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
  invited_by_user_id text,
  invited_by_email text,
  expires_at timestamptz not null,
  accepted_by_user_id text,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists workspace_invitations_tenant_status_idx
  on public.workspace_invitations(tenant_id,status,created_at desc);
create index if not exists workspace_invitations_expiry_idx
  on public.workspace_invitations(expires_at) where status='pending';

-- The acceptance RPC uses ON CONFLICT (tenant_id,user_id); the existing
-- membership table has only a surrogate primary key, so enforce that key.
create unique index if not exists workspace_memberships_tenant_user_uidx
  on public.workspace_memberships(tenant_id,user_id);
create unique index if not exists workspace_invitations_pending_email_idx
  on public.workspace_invitations(tenant_id,email) where status='pending';

alter table public.workspace_invitations enable row level security;
revoke all on public.workspace_invitations from public,anon,authenticated;
grant select,insert,update,delete on public.workspace_invitations to service_role;

create or replace function public.recruitos_create_agency_owner_invitation(
  p_tenant_id uuid, p_agency_name text, p_email text, p_token_digest text,
  p_expires_at timestamptz, p_invited_by_email text
) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_invitation public.workspace_invitations%rowtype;
begin
  if p_tenant_id is null or length(trim(coalesce(p_agency_name,''))) not between 1 and 200
    or lower(trim(coalesce(p_email,''))) !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
    or p_token_digest !~ '^[a-f0-9]{64}$' or p_expires_at<=now() then
    raise exception 'invalid agency invitation details' using errcode='22023';
  end if;
  insert into public.agencies(id,name) values(p_tenant_id,trim(p_agency_name));
  insert into public.workspace_invitations(tenant_id,invitation_type,email,role_id,role_key,token_digest,invited_by_email,expires_at)
  values(p_tenant_id,'agency_owner',lower(trim(p_email)),'owner','owner',p_token_digest,lower(trim(p_invited_by_email)),p_expires_at)
  returning * into v_invitation;
  return jsonb_build_object('invitationId',v_invitation.id,'tenantId',v_invitation.tenant_id,'email',v_invitation.email,'roleId',v_invitation.role_id,'roleKey',v_invitation.role_key,'expiresAt',v_invitation.expires_at,'createdAt',v_invitation.created_at);
end; $$;

create or replace function public.recruitos_create_workspace_invitation(
  p_tenant_id uuid,p_email text,p_role_id text,p_role_key text,p_token_digest text,
  p_invited_by_user_id text,p_invited_by_email text,p_expires_at timestamptz
) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_invitation public.workspace_invitations%rowtype;
begin
  perform 1 from public.agencies where id=p_tenant_id for update;
  if not found then raise exception 'workspace not found' using errcode='P0002'; end if;
  if lower(trim(coalesce(p_email,''))) !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
    or p_role_id is null or p_role_id in ('owner','platform-admin')
    or p_role_key not in ('admin','recruiter','viewer')
    or p_token_digest !~ '^[a-f0-9]{64}$' or p_expires_at<=now() then
    raise exception 'invalid team invitation details' using errcode='22023';
  end if;
  update public.workspace_invitations set status='expired',updated_at=now()
    where tenant_id=p_tenant_id and status='pending' and expires_at<=now();
  insert into public.workspace_invitations(tenant_id,invitation_type,email,role_id,role_key,token_digest,invited_by_user_id,invited_by_email,expires_at)
  values(p_tenant_id,'team_member',lower(trim(p_email)),p_role_id,p_role_key,p_token_digest,p_invited_by_user_id,lower(trim(p_invited_by_email)),p_expires_at)
  returning * into v_invitation;
  return jsonb_build_object('invitationId',v_invitation.id,'tenantId',v_invitation.tenant_id,'email',v_invitation.email,'roleId',v_invitation.role_id,'roleKey',v_invitation.role_key,'expiresAt',v_invitation.expires_at,'createdAt',v_invitation.created_at);
end; $$;

create or replace function public.recruitos_accept_workspace_invitation(
  p_token_digest text,p_email text,p_user jsonb
) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_invitation public.workspace_invitations%rowtype; v_users jsonb; v_user_id text;
begin
  select * into v_invitation from public.workspace_invitations
    where token_digest=p_token_digest for update;
  if not found then raise exception 'invitation not found' using errcode='P0002'; end if;
  perform 1 from public.agencies where id=v_invitation.tenant_id for update;
  if v_invitation.status<>'pending' then raise exception 'invitation is no longer pending' using errcode='55000'; end if;
  if v_invitation.expires_at<=now() then
    update public.workspace_invitations set status='expired',updated_at=now() where id=v_invitation.id;
    raise exception 'invitation expired' using errcode='55000';
  end if;
  if lower(trim(coalesce(p_email,'')))<>v_invitation.email
    or lower(trim(coalesce(p_user->>'email','')))<>v_invitation.email then
    raise exception 'invited email does not match' using errcode='42501';
  end if;
  if jsonb_typeof(p_user)<>'object' or coalesce(p_user->>'id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or coalesce(p_user->>'name','')='' or coalesce(p_user->>'roleId','')<>v_invitation.role_id
    or coalesce(p_user->>'salt','') !~ '^[0-9a-fA-F]{32}$'
    or coalesce(p_user->>'passwordHash','') !~ '^[0-9a-fA-F]{128}$'
    or coalesce(p_user->>'active','false')<>'true' then
    raise exception 'invited user payload is invalid' using errcode='22023';
  end if;
  v_user_id:=p_user->>'id';
  select payload into v_users from public.workspace_stores
    where tenant_id=v_invitation.tenant_id and store_key='users' for update;
  if not found then v_users:='[]'::jsonb; end if;
  if jsonb_typeof(v_users)<>'array' then raise exception 'workspace user store is invalid' using errcode='22023'; end if;
  if exists(select 1 from jsonb_array_elements(v_users) u where lower(coalesce(u->>'email',''))=v_invitation.email) then
    raise exception 'user already exists in workspace' using errcode='23505';
  end if;
  v_users:=v_users||jsonb_build_array(p_user);
  insert into public.workspace_stores(tenant_id,store_key,payload,updated_at)
    values(v_invitation.tenant_id,'users',v_users,now())
    on conflict(tenant_id,store_key) do update set payload=excluded.payload,updated_at=excluded.updated_at;
  insert into public.workspace_memberships(tenant_id,user_id,role_key,status,updated_at)
    values(v_invitation.tenant_id,v_user_id,v_invitation.role_key,'active',now())
    on conflict(tenant_id,user_id) do update set role_key=excluded.role_key,status='active',updated_at=now();
  update public.workspace_invitations set status='accepted',accepted_by_user_id=v_user_id,accepted_at=now(),updated_at=now()
    where id=v_invitation.id;
  return jsonb_build_object('tenantId',v_invitation.tenant_id,'userId',v_user_id,'roleId',v_invitation.role_id,'roleKey',v_invitation.role_key,'invitationType',v_invitation.invitation_type);
end; $$;

create or replace function public.recruitos_revoke_workspace_invitation(p_tenant_id uuid,p_invitation_id uuid)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare v_id uuid;
begin
  update public.workspace_invitations set status='revoked',updated_at=now()
    where id=p_invitation_id and tenant_id=p_tenant_id and status='pending'
    returning id into v_id;
  return v_id is not null;
end; $$;

revoke all on function public.recruitos_create_agency_owner_invitation(uuid,text,text,text,timestamptz,text) from public,anon,authenticated;
revoke all on function public.recruitos_create_workspace_invitation(uuid,text,text,text,text,text,text,timestamptz) from public,anon,authenticated;
revoke all on function public.recruitos_accept_workspace_invitation(text,text,jsonb) from public,anon,authenticated;
revoke all on function public.recruitos_revoke_workspace_invitation(uuid,uuid) from public,anon,authenticated;
grant execute on function public.recruitos_create_agency_owner_invitation(uuid,text,text,text,timestamptz,text) to service_role;
grant execute on function public.recruitos_create_workspace_invitation(uuid,text,text,text,text,text,text,timestamptz) to service_role;
grant execute on function public.recruitos_accept_workspace_invitation(text,text,jsonb) to service_role;
grant execute on function public.recruitos_revoke_workspace_invitation(uuid,uuid) to service_role;
