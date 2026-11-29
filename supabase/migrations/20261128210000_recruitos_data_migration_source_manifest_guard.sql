-- Enforce immutable, canonical source manifests at the database boundary.
-- Worker validation remains authoritative for plaintext byte lengths and whole-file hashes;
-- this trigger independently binds every stored source chunk to the job's persisted manifest.

create or replace function public.recruitos_guard_data_migration_source_manifest()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_manifest jsonb;
  v_total_text text;
  v_chunk_text text;
  v_total_bytes bigint;
  v_chunk_count integer;
begin
  if tg_op = 'UPDATE' then
    if (old.options -> 'sourceManifest') is distinct from (new.options -> 'sourceManifest') then
      raise exception 'Data migration source manifest is immutable after job creation'
        using errcode = '55000';
    end if;
    return new;
  end if;

  if new.operation = 'export' then
    if new.options ? 'sourceManifest' then
      raise exception 'Export jobs cannot contain an import source manifest'
        using errcode = '22023';
    end if;
    return new;
  end if;

  if new.operation <> 'import' then
    raise exception 'Unsupported data migration operation for source manifest'
      using errcode = '22023';
  end if;

  v_manifest := new.options -> 'sourceManifest';
  if coalesce(jsonb_typeof(v_manifest), '') <> 'object' then
    raise exception 'New import jobs require a canonical immutable source manifest'
      using errcode = '22023';
  end if;

  if (select count(*) from jsonb_object_keys(v_manifest)) <> 4
    or not (v_manifest ?& array['totalBytes','chunkCount','chunkSha256s','sha256'])
  then
    raise exception 'Data migration source manifest has missing or unsupported fields'
      using errcode = '22023';
  end if;

  if coalesce(jsonb_typeof(v_manifest -> 'totalBytes'), '') <> 'number'
    or coalesce(jsonb_typeof(v_manifest -> 'chunkCount'), '') <> 'number'
    or coalesce(jsonb_typeof(v_manifest -> 'chunkSha256s'), '') <> 'array'
    or coalesce(jsonb_typeof(v_manifest -> 'sha256'), '') <> 'string'
  then
    raise exception 'Data migration source manifest field types are invalid'
      using errcode = '22023';
  end if;

  v_total_text := v_manifest ->> 'totalBytes';
  v_chunk_text := v_manifest ->> 'chunkCount';
  if v_total_text !~ '^[1-9][0-9]{0,7}$'
    or v_chunk_text !~ '^[1-9][0-9]{0,2}$'
    or (v_manifest ->> 'sha256') !~ '^[0-9a-f]{64}$'
  then
    raise exception 'Data migration source manifest values are not canonical'
      using errcode = '22023';
  end if;

  v_total_bytes := v_total_text::bigint;
  v_chunk_count := v_chunk_text::integer;
  if v_total_bytes > 50000000
    or v_chunk_count > 200
    or v_chunk_count <> ((v_total_bytes + 262143) / 262144)::integer
    or jsonb_array_length(v_manifest -> 'chunkSha256s') <> v_chunk_count
  then
    raise exception 'Data migration source manifest size or chunk count is inconsistent'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements_text(v_manifest -> 'chunkSha256s') as item(digest)
    where item.digest is null or item.digest !~ '^[0-9a-f]{64}$'
  ) then
    raise exception 'Data migration source manifest contains an invalid chunk digest'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke all on function public.recruitos_guard_data_migration_source_manifest() from public, anon, authenticated, service_role;

drop trigger if exists data_migration_jobs_source_manifest_guard on public.data_migration_jobs;
create trigger data_migration_jobs_source_manifest_guard
before insert or update of options on public.data_migration_jobs
for each row execute function public.recruitos_guard_data_migration_source_manifest();

create or replace function public.recruitos_guard_data_migration_source_chunk()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_manifest jsonb;
  v_chunk_count integer;
  v_expected_digest text;
begin
  if new.chunk_kind <> 'source' then
    return new;
  end if;

  select options -> 'sourceManifest'
    into v_manifest
  from public.data_migration_jobs
  where tenant_id = new.tenant_id and id = new.job_id;

  if not found or coalesce(jsonb_typeof(v_manifest), '') <> 'object' then
    raise exception 'Source chunk has no immutable job manifest'
      using errcode = '22023';
  end if;

  v_chunk_count := (v_manifest ->> 'chunkCount')::integer;
  if new.chunk_index >= v_chunk_count then
    raise exception 'Source chunk index is outside the immutable manifest'
      using errcode = '22023';
  end if;

  v_expected_digest := v_manifest -> 'chunkSha256s' ->> new.chunk_index;
  if v_expected_digest is null or v_expected_digest <> new.checksum then
    raise exception 'Source chunk checksum does not match the immutable job manifest'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke all on function public.recruitos_guard_data_migration_source_chunk() from public, anon, authenticated, service_role;

drop trigger if exists data_migration_source_chunk_manifest_guard on public.data_migration_job_chunks;
create trigger data_migration_source_chunk_manifest_guard
before insert on public.data_migration_job_chunks
for each row execute function public.recruitos_guard_data_migration_source_chunk();

comment on function public.recruitos_guard_data_migration_source_manifest() is
  'Requires a canonical immutable source manifest for new imports and prevents changing its digest list after job creation.';
comment on function public.recruitos_guard_data_migration_source_chunk() is
  'Binds each persisted source chunk index and plaintext checksum to the owning tenant/job source manifest.';
