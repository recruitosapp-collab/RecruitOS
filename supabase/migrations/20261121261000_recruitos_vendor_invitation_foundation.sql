-- RecruitOS agency-empanelled vendor identities and invite-only vendor team.
-- Draft additive migration. Not applied to any database.
-- Vendor relationships are agency-specific; one vendor may work with multiple agencies.
alter table public.platform_tenant_memberships drop constraint if exists platform_tenant_memberships_role_code_check;
alter table public.platform_tenant_memberships add constraint platform_tenant_memberships_role_code_check check (role_code in ('owner','admin','recruiter','viewer','vendor'));
alter table public.platform_tenant_invitations drop constraint if exists platform_tenant_invitations_role_code_check;
alter table public.platform_tenant_invitations add constraint platform_tenant_invitations_role_code_check check (role_code in ('owner','admin','recruiter','viewer','vendor'));

create table if not exists public.platform_tenant_vendor_partners (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.platform_tenants(id) on delete restrict,
 vendor_record_id text not null, vendor_name text not null check(char_length(trim(vendor_name)) between 1 and 200),
 contact_email text, status text not null default 'invited' check(status in ('invited','active','suspended','removed')),
 created_by_app_user_id uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(tenant_id,vendor_record_id), unique(tenant_id,id)
);
create index if not exists platform_tenant_vendor_partners_tenant_status_idx on public.platform_tenant_vendor_partners(tenant_id,status);

create table if not exists public.platform_tenant_vendor_members (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null, vendor_partner_id uuid not null, app_user_id uuid not null,
 email text not null, role_code text not null default 'vendor_recruiter' check(role_code in ('vendor_owner','vendor_recruiter','vendor_viewer')),
 status text not null default 'invited' check(status in ('invited','active','disabled')), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(tenant_id,vendor_partner_id) references public.platform_tenant_vendor_partners(tenant_id,id) on delete restrict,
 unique(tenant_id,vendor_partner_id,app_user_id), unique(tenant_id,vendor_partner_id,email)
);
create index if not exists platform_tenant_vendor_members_user_idx on public.platform_tenant_vendor_members(tenant_id,app_user_id,status);

create table if not exists public.platform_tenant_vendor_invitations (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null, vendor_partner_id uuid not null,
 email text not null check(email=lower(trim(email))), role_code text not null default 'vendor_recruiter' check(role_code in ('vendor_owner','vendor_recruiter','vendor_viewer')),
 token_digest text not null unique check(token_digest ~ '^[a-f0-9]{64}$'), status text not null default 'pending' check(status in ('pending','accepted','revoked','expired')),
 invited_by_app_user_id uuid, expires_at timestamptz not null, accepted_by_app_user_id uuid, accepted_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(tenant_id,vendor_partner_id) references public.platform_tenant_vendor_partners(tenant_id,id) on delete restrict
);
create unique index if not exists platform_tenant_vendor_invitations_pending_email_idx on public.platform_tenant_vendor_invitations(tenant_id,vendor_partner_id,email) where status='pending';
create index if not exists platform_tenant_vendor_invitations_expiry_idx on public.platform_tenant_vendor_invitations(expires_at) where status='pending';
alter table public.platform_tenant_vendor_partners enable row level security;
alter table public.platform_tenant_vendor_members enable row level security;
alter table public.platform_tenant_vendor_invitations enable row level security;
revoke all on public.platform_tenant_vendor_partners,public.platform_tenant_vendor_members,public.platform_tenant_vendor_invitations from public,anon,authenticated;
grant select,insert,update,delete on public.platform_tenant_vendor_partners,public.platform_tenant_vendor_members,public.platform_tenant_vendor_invitations to service_role;

create or replace function public.recruitos_create_vendor_invitation(p_tenant_id uuid,p_vendor_partner_id uuid,p_email text,p_role_code text,p_token_digest text,p_invited_by_app_user_id uuid,p_expires_at timestamptz)
returns table(invitation_id uuid,tenant_id uuid,vendor_partner_id uuid,email text,role_code text,status text,expires_at timestamptz,created_at timestamptz)
language plpgsql security definer set search_path=public as $$
declare v_tenant public.platform_tenants%rowtype; v_partner public.platform_tenant_vendor_partners%rowtype; v_id uuid;
begin
 select * into v_tenant from public.platform_tenants where id=p_tenant_id for update;
 if not found or v_tenant.status<>'active' then raise exception 'agency tenant unavailable' using errcode='55000'; end if;
 select * into v_partner from public.platform_tenant_vendor_partners where tenant_id=p_tenant_id and id=p_vendor_partner_id for update;
 if not found or v_partner.status not in ('invited','active') then raise exception 'vendor partner unavailable' using errcode='55000'; end if;
 update public.platform_tenant_vendor_invitations set status='expired',updated_at=now() where tenant_id=p_tenant_id and vendor_partner_id=p_vendor_partner_id and status='pending' and expires_at<=now();
 if p_email is null or p_email<>lower(trim(p_email)) or p_email !~ '^\S+@\S+\.\S+$' or p_role_code not in ('vendor_owner','vendor_recruiter','vendor_viewer') or p_token_digest is null or p_token_digest !~ '^[a-f0-9]{64}$' or p_expires_at<=now() then raise exception 'invalid vendor invitation arguments' using errcode='22023'; end if;
 insert into public.platform_tenant_vendor_invitations(tenant_id,vendor_partner_id,email,role_code,token_digest,invited_by_app_user_id,expires_at) values(p_tenant_id,p_vendor_partner_id,p_email,p_role_code,p_token_digest,p_invited_by_app_user_id,p_expires_at) returning id into v_id;
 return query select i.id,i.tenant_id,i.vendor_partner_id,i.email,i.role_code,i.status,i.expires_at,i.created_at from public.platform_tenant_vendor_invitations i where i.id=v_id;
end $$;
revoke all on function public.recruitos_create_vendor_invitation(uuid,uuid,text,text,text,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.recruitos_create_vendor_invitation(uuid,uuid,text,text,text,uuid,timestamptz) to service_role;

create or replace function public.recruitos_accept_vendor_invitation(p_invitation_id uuid,p_token_digest text,p_app_user_id uuid,p_email text)
returns table(tenant_id uuid,vendor_partner_id uuid,vendor_member_id uuid,role_code text)
language plpgsql security definer set search_path=public as $$
declare v_inv public.platform_tenant_vendor_invitations%rowtype; v_partner public.platform_tenant_vendor_partners%rowtype; v_tenant public.platform_tenants%rowtype; v_existing public.platform_tenant_memberships%rowtype; v_member_id uuid;
begin
 select * into v_inv from public.platform_tenant_vendor_invitations where id=p_invitation_id and token_digest=p_token_digest for update;
 if not found then raise exception 'vendor invitation not found' using errcode='P0002'; end if;
 if v_inv.status<>'pending' then raise exception 'vendor invitation not pending' using errcode='55000'; end if;
 if v_inv.expires_at<=now() then update public.platform_tenant_vendor_invitations set status='expired',updated_at=now() where id=v_inv.id; raise exception 'vendor invitation expired' using errcode='55000'; end if;
 if p_app_user_id is null or p_email is null or lower(trim(p_email))<>v_inv.email then raise exception 'invited email mismatch' using errcode='42501'; end if;
 select * into v_tenant from public.platform_tenants where id=v_inv.tenant_id for update;
 if not found or v_tenant.status<>'active' then raise exception 'agency tenant unavailable' using errcode='55000'; end if;
 select * into v_partner from public.platform_tenant_vendor_partners where tenant_id=v_inv.tenant_id and id=v_inv.vendor_partner_id for update;
 if not found or v_partner.status not in ('invited','active') then raise exception 'vendor relationship unavailable' using errcode='55000'; end if;
 -- Never silently downgrade or convert an existing agency staff account into a vendor.
 select * into v_existing from public.platform_tenant_memberships
 where tenant_id=v_inv.tenant_id and app_user_id=p_app_user_id for update;
 if found and v_existing.role_code <> 'vendor' then
   raise exception 'existing agency staff membership cannot be converted to vendor' using errcode='42501';
 end if;
 if found then
   update public.platform_tenant_memberships
   set email=v_inv.email,status='active',updated_at=now()
   where tenant_id=v_inv.tenant_id and app_user_id=p_app_user_id and role_code='vendor';
 else
   -- A concurrent staff-membership insert must fail on the unique key; never upsert it into a vendor role.
   insert into public.platform_tenant_memberships(tenant_id,app_user_id,email,role_code,status)
   values(v_inv.tenant_id,p_app_user_id,v_inv.email,'vendor','active');
 end if;
 insert into public.platform_tenant_vendor_members(tenant_id,vendor_partner_id,app_user_id,email,role_code,status) values(v_inv.tenant_id,v_inv.vendor_partner_id,p_app_user_id,v_inv.email,v_inv.role_code,'active')
 on conflict(tenant_id,vendor_partner_id,app_user_id) do update set email=excluded.email,role_code=excluded.role_code,status='active',updated_at=now() returning id into v_member_id;
 update public.platform_tenant_vendor_partners set status='active',updated_at=now() where id=v_partner.id;
 update public.platform_tenant_vendor_invitations set status='accepted',accepted_by_app_user_id=p_app_user_id,accepted_at=now(),updated_at=now() where id=v_inv.id;
 return query select v_inv.tenant_id,v_inv.vendor_partner_id,v_member_id,v_inv.role_code;
end $$;
revoke all on function public.recruitos_accept_vendor_invitation(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.recruitos_accept_vendor_invitation(uuid,text,uuid,text) to service_role;
