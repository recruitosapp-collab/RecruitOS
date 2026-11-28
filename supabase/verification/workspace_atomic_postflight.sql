-- Read-only postflight for the generic workspace + audit RPC.
-- Run only after the migration has been reviewed and applied to disposable staging.

select
  p.oid::regprocedure as function_signature,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  coalesce(p.proconfig, '{}'::text[]) @> array['search_path=pg_catalog, pg_temp'] as pinned_search_path,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'recruitos_replace_workspace_with_audit'
  and p.pronargs = 6;

select version
from supabase_migrations.schema_migrations
where version = '20261128140000'
order by version;

-- Expected: SECURITY DEFINER, pinned search_path, service_role=true,
-- anon=false, authenticated=false, and exactly one migration row.
-- This file contains SELECT statements only.
