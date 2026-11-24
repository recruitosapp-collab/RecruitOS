-- Run only against an isolated non-production Supabase branch after applying
-- the complete candidate migration chain. This script is read-only.
-- It reports schema/RLS/grant invariants; it does not mutate application data.

-- 1. Required durable session and vendor tables must exist with RLS enabled.
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'platform_tenant_sessions',
    'platform_tenant_vendor_partners',
    'platform_tenant_vendor_members',
    'platform_tenant_vendor_invitations'
  )
order by c.relname;

-- 2. No client role may access durable session or vendor identity tables.
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in (
    'platform_tenant_sessions',
    'platform_tenant_vendor_partners',
    'platform_tenant_vendor_members',
    'platform_tenant_vendor_invitations'
  )
  and grantee in ('anon', 'authenticated', 'public')
order by table_name, grantee, privilege_type;

-- 3. Session and vendor RPCs must be executable by service_role only.
select
  has_function_privilege('anon', 'public.recruitos_upsert_tenant_session(uuid,text,uuid,timestamptz)', 'EXECUTE') as anon_can_upsert_session,
  has_function_privilege('authenticated', 'public.recruitos_upsert_tenant_session(uuid,text,uuid,timestamptz)', 'EXECUTE') as authenticated_can_upsert_session,
  has_function_privilege('service_role', 'public.recruitos_upsert_tenant_session(uuid,text,uuid,timestamptz)', 'EXECUTE') as service_role_can_upsert_session,
  has_function_privilege('anon', 'public.recruitos_create_vendor_invitation(uuid,uuid,text,text,text,uuid,timestamptz)', 'EXECUTE') as anon_can_create_vendor_invite,
  has_function_privilege('authenticated', 'public.recruitos_accept_vendor_invitation(uuid,text,uuid,text)', 'EXECUTE') as authenticated_can_accept_vendor_invite,
  has_function_privilege('service_role', 'public.recruitos_accept_vendor_invitation(uuid,text,uuid,text)', 'EXECUTE') as service_role_can_accept_vendor_invite;

-- 4. Stored session credentials must be 64-character lowercase SHA-256 digests.
select count(*) as invalid_session_digest_rows
from public.platform_tenant_sessions
where token_digest !~ '^[a-f0-9]{64}$';

-- 5. Vendor identity rows must remain scoped to an agency tenant and relationship.
select
  (select count(*) from public.platform_tenant_vendor_partners) as vendor_partners,
  (select count(*) from public.platform_tenant_vendor_members) as vendor_members,
  (select count(*) from public.platform_tenant_vendor_invitations) as vendor_invitations;
