-- Link vendor submission reviews to the agency's candidate workspace after explicit import.
alter table public.platform_tenant_vendor_submissions
  add column if not exists candidate_record_id text,
  add column if not exists candidate_imported_at timestamptz;
create index if not exists platform_tenant_vendor_submissions_imported_idx
  on public.platform_tenant_vendor_submissions(tenant_id,candidate_record_id)
  where candidate_record_id is not null;
