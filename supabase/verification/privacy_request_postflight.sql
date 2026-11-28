-- Read-only RecruitOS privacy-request schema postflight.
select
  to_regclass('public.privacy_requests') is not null as privacy_requests_exists,
  to_regclass('public.privacy_request_events') is not null as privacy_request_events_exists;

select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as force_rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('privacy_requests', 'privacy_request_events')
order by c.relname;

select
  routine_name,
  security_type,
  routine_definition like '%auth.role()%' as checks_service_role,
  routine_definition like '%set search_path = pg_catalog, public, pg_temp%' as pins_search_path
from information_schema.routines
where specific_schema = 'public'
  and routine_name in (
    'recruitos_privacy_create_request',
    'recruitos_privacy_get_request',
    'recruitos_privacy_list_requests',
    'recruitos_privacy_transition_request'
  )
order by routine_name;

select
  grantee,
  table_name,
  privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('privacy_requests', 'privacy_request_events')
  and grantee in ('anon', 'authenticated', 'service_role')
order by table_name, grantee, privilege_type;
