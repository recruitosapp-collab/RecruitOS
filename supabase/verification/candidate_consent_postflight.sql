-- Read-only postflight for the append-only candidate consent evidence ledger.
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as force_rls,
  coalesce(p.policy_count, 0) as policy_count,
  coalesce(g.direct_grants, 0) as direct_grants
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join lateral (
  select count(*)::integer as policy_count
  from pg_policy pol where pol.polrelid = c.oid
) p on true
left join lateral (
  select count(*)::integer as direct_grants
  from information_schema.role_table_grants rg
  where rg.table_schema = n.nspname and rg.table_name = c.relname
    and rg.grantee in ('anon', 'authenticated', 'service_role')
) g on true
where n.nspname = 'public' and c.relname = 'candidate_consent_events';

select
  p.proname,
  p.prosecdef as security_definer,
  p.proconfig as function_config,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('recruitos_record_candidate_consent', 'recruitos_reject_candidate_consent_event_mutation')
order by p.proname;

select
  t.tgname,
  t.tgenabled,
  pg_get_triggerdef(t.oid, true) as trigger_definition
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'candidate_consent_events'
  and not t.tgisinternal;
