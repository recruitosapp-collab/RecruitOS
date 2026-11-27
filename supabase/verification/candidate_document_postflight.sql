-- Read-only postflight for the candidate document registry migration.
select
  to_regclass('public.candidate_documents') is not null as candidate_documents_exists,
  to_regclass('public.candidate_document_events') is not null as candidate_document_events_exists,
  to_regprocedure('public.recruitos_record_candidate_documents(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)') is not null as atomic_rpc_exists;

select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  has_table_privilege('anon', c.oid, 'select,insert,update,delete') as anon_has_table_access,
  has_table_privilege('authenticated', c.oid, 'select,insert,update,delete') as authenticated_has_table_access,
  has_table_privilege('service_role', c.oid, 'select,insert,update,delete') as service_role_has_direct_table_access
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('candidate_documents', 'candidate_document_events')
order by c.relname;

select
  has_function_privilege('service_role', 'public.recruitos_record_candidate_documents(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)', 'execute') as service_role_can_execute_rpc,
  has_function_privilege('authenticated', 'public.recruitos_record_candidate_documents(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)', 'execute') as authenticated_can_execute_rpc;

select
  (select count(*) from public.candidate_documents where deleted_at is null) as active_candidate_documents,
  (select count(*) from public.candidate_documents where deleted_at is not null) as deleted_candidate_documents,
  (select count(*) from public.candidate_document_events) as candidate_document_events,
  (select count(*) from public.candidate_documents where needs_review) as documents_needing_review,
  (select count(*) from public.candidate_documents where not upload_attribution_verified) as legacy_unverified_upload_attribution,
  (select count(*) from public.candidate_documents d
    left join public.candidates c
      on c.tenant_id = d.tenant_id and c.candidate_record_id = d.candidate_record_id
    where c.candidate_record_id is null) as orphan_candidate_links;

select
  tg.tgname,
  cls.relname as table_name,
  pg_get_triggerdef(tg.oid) as trigger_definition
from pg_trigger tg
join pg_class cls on cls.oid = tg.tgrelid
join pg_namespace ns on ns.oid = cls.relnamespace
where not tg.tgisinternal
  and ns.nspname = 'public'
  and cls.relname in ('candidate_documents', 'candidate_document_events')
order by cls.relname, tg.tgname;
