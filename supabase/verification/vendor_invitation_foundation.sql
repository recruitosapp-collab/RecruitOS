-- Read-only verification for vendor invitation foundation migration.
-- Run only after applying the migration in a non-production Supabase environment.
select table_name, row_security
from information_schema.tables
where table_schema='public'
  and table_name in ('platform_tenant_vendor_partners','platform_tenant_vendor_members','platform_tenant_vendor_invitations')
order by table_name;

select c.relname as table_name, p.polname as policy_name, p.polcmd, p.polroles
from pg_class c
join pg_namespace n on n.oid=c.relnamespace
left join pg_policy p on p.polrelid=c.oid
where n.nspname='public'
  and c.relname in ('platform_tenant_vendor_partners','platform_tenant_vendor_members','platform_tenant_vendor_invitations')
order by c.relname,p.polname;

select routine_name, routine_type
from information_schema.routines
where routine_schema='public'
  and routine_name in ('recruitos_create_vendor_invitation','recruitos_accept_vendor_invitation')
order by routine_name;

select has_function_privilege('anon','public.recruitos_create_vendor_invitation(uuid,uuid,text,text,text,uuid,timestamptz)','execute') as anon_can_create_vendor_invite,
       has_function_privilege('authenticated','public.recruitos_create_vendor_invitation(uuid,uuid,text,text,text,uuid,timestamptz)','execute') as authenticated_can_create_vendor_invite,
       has_function_privilege('service_role','public.recruitos_create_vendor_invitation(uuid,uuid,text,text,text,uuid,timestamptz)','execute') as service_role_can_create_vendor_invite,
       has_function_privilege('anon','public.recruitos_accept_vendor_invitation(uuid,text,uuid,text)','execute') as anon_can_accept_vendor_invite_rpc,
       has_function_privilege('authenticated','public.recruitos_accept_vendor_invitation(uuid,text,uuid,text)','execute') as authenticated_can_accept_vendor_invite_rpc,
       has_function_privilege('service_role','public.recruitos_accept_vendor_invitation(uuid,text,uuid,text)','execute') as service_role_can_accept_vendor_invite_rpc;
