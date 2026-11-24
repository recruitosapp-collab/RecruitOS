-- Read-only verification for RecruitOS vendor candidate submissions.
-- Run only against an isolated staging branch after applying the tenant and vendor migrations.
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public'
  and c.relname in ('platform_tenant_vendor_partners','platform_tenant_vendor_members','platform_tenant_vendor_submissions','platform_tenant_vendor_submission_messages')
order by c.relname;

select
  grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema='public'
  and table_name='platform_tenant_vendor_submissions'
  and grantee in ('anon','authenticated','service_role')
order by grantee, privilege_type;

select
  indexname, indexdef
from pg_indexes
where schemaname='public'
  and tablename='platform_tenant_vendor_submissions'
order by indexname;

select
  status,
  count(*) as submission_count,
  count(distinct tenant_id) as tenant_count,
  count(distinct vendor_partner_id) as vendor_count
from public.platform_tenant_vendor_submissions
group by status
order by status;

select
  count(*) as submissions_without_matching_vendor
from public.platform_tenant_vendor_submissions s
left join public.platform_tenant_vendor_partners p
  on p.tenant_id=s.tenant_id and p.id=s.vendor_partner_id
where p.id is null;

select
  count(*) as submissions_without_consent_timestamp
from public.platform_tenant_vendor_submissions
where consent_confirmed is not true or consent_recorded_at is null;

select
  count(*) as candidate_submissions_with_encrypted_cv_metadata
from public.platform_tenant_vendor_submissions
where cv_file_key is not null
  and cv_file_name is not null
  and cv_file_mime_type in ('application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  and cv_file_size between 1 and 15728640;

select
  count(*) as vendor_submission_messages
from public.platform_tenant_vendor_submission_messages;

select
  grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema='public'
  and table_name='platform_tenant_vendor_submission_messages'
  and grantee in ('anon','authenticated','service_role')
order by grantee, privilege_type;

select
  count(*) filter (where candidate_record_id is not null) as imported_vendor_candidates,
  count(*) filter (where candidate_record_id is null and candidate_imported_at is not null) as inconsistent_import_links
from public.platform_tenant_vendor_submissions;
