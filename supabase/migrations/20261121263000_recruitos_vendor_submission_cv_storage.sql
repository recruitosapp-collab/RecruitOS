-- Private encrypted CV attachment metadata for vendor candidate submissions.
-- Files are stored through the existing tenant-keyed encrypted private storage adapter.
alter table public.platform_tenant_vendor_submissions
  add column if not exists cv_file_key uuid,
  add column if not exists cv_file_name text,
  add column if not exists cv_file_mime_type text,
  add column if not exists cv_file_size bigint;
alter table public.platform_tenant_vendor_submissions
  drop constraint if exists platform_tenant_vendor_submissions_cv_file_size_check;
alter table public.platform_tenant_vendor_submissions
  add constraint platform_tenant_vendor_submissions_cv_file_size_check
  check (cv_file_size is null or cv_file_size between 1 and 15728640);
create unique index if not exists platform_tenant_vendor_submissions_cv_file_key_uidx
  on public.platform_tenant_vendor_submissions(cv_file_key)
  where cv_file_key is not null;
