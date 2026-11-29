-- Persist resumable private-attachment manifests in the existing encrypted job-chunk
-- store. The manifest is written before Supabase Storage, so a Worker restart or
-- lost Storage response can reuse the same object UUID instead of orphaning files.
alter table public.data_migration_job_chunks
  drop constraint if exists data_migration_job_chunks_chunk_kind_check;

alter table public.data_migration_job_chunks
  add constraint data_migration_job_chunks_chunk_kind_check
  check (chunk_kind in ('source','preview','artifact','errors','attachments'));

create or replace function public.recruitos_append_data_migration_chunk(
  p_tenant_id uuid,
  p_actor_user_id uuid,
  p_job_id uuid,
  p_chunk_kind text,
  p_chunk_index integer,
  p_checksum text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_job public.data_migration_jobs%rowtype;
  v_existing public.data_migration_job_chunks%rowtype;
  v_inserted integer := 0;
begin
  if p_actor_user_id is null then
    raise exception 'Authenticated migration actor is required' using errcode = '22023';
  end if;
  if p_chunk_kind not in ('source','preview','artifact','errors','attachments')
    or p_chunk_index < 0 or p_chunk_index >= 1000
    or p_checksum !~ '^[0-9a-f]{64}$'
    or pg_catalog.jsonb_typeof(p_payload) <> 'object'
    or pg_catalog.pg_column_size(p_payload) > 450000
  then raise exception 'Invalid data migration chunk' using errcode = '22023'; end if;

  select * into v_job from public.data_migration_jobs
  where tenant_id = p_tenant_id and id = p_job_id for update;
  if not found or v_job.expires_at <= now() or v_job.status in ('completed','failed','cancelled','expired') then
    raise exception 'Data migration job is unavailable' using errcode = 'P0002';
  end if;
  if (p_chunk_kind = 'source' and v_job.operation <> 'import')
    or (p_chunk_kind = 'artifact' and v_job.operation <> 'export')
    or (p_chunk_kind in ('preview','errors','attachments') and v_job.operation <> 'import')
  then raise exception 'Chunk kind does not match job operation' using errcode = '22023'; end if;

  select count(*)::integer into v_inserted from public.data_migration_job_chunks
  where tenant_id=p_tenant_id and job_id=p_job_id and chunk_kind=p_chunk_kind;
  if p_chunk_index > v_inserted then
    raise exception 'Migration chunks must be uploaded in order without gaps' using errcode = '22023'; end if;
  select * into v_existing from public.data_migration_job_chunks
  where tenant_id=p_tenant_id and job_id=p_job_id and chunk_kind=p_chunk_kind and chunk_index=p_chunk_index;
  if found then
    if v_existing.checksum <> p_checksum then
      raise exception 'Chunk index already contains different data' using errcode = '23505';
    end if;
    return pg_catalog.jsonb_build_object('stored',false,'duplicate',true,'chunkIndex',p_chunk_index);
  end if;

  insert into public.data_migration_job_chunks (tenant_id,job_id,chunk_kind,chunk_index,checksum,payload)
  values (p_tenant_id,p_job_id,p_chunk_kind,p_chunk_index,p_checksum,p_payload);
  get diagnostics v_inserted = row_count;
  update public.data_migration_jobs
  set status = case when p_chunk_kind='source' and status='created' then 'uploading' else status end,
      progress = progress || pg_catalog.jsonb_build_object(
        case when p_chunk_kind='source' then 'sourceChunks'
             when p_chunk_kind='preview' then 'previewChunks'
             when p_chunk_kind='errors' then 'errorChunks'
             when p_chunk_kind='attachments' then 'attachmentChunks'
             else 'artifactChunks' end,
        (select count(*) from public.data_migration_job_chunks c where c.tenant_id=p_tenant_id and c.job_id=p_job_id and c.chunk_kind=p_chunk_kind)
      ),
      updated_at = now()
  where tenant_id=p_tenant_id and id=p_job_id;
  insert into public.data_migration_job_events (tenant_id,job_id,actor_user_id,event_type,details)
  values (p_tenant_id,p_job_id,p_actor_user_id,'chunk_stored',
    pg_catalog.jsonb_build_object('kind',p_chunk_kind,'index',p_chunk_index,'checksum',p_checksum));
  return pg_catalog.jsonb_build_object('stored',v_inserted=1,'duplicate',false,'chunkIndex',p_chunk_index);
end;
$$;

-- The authorized wrapper is the only service-role entry point. Remove the legacy
-- six-argument overload so chunk audit events always carry the current actor.
drop function if exists public.recruitos_append_data_migration_chunk(uuid,uuid,text,integer,text,jsonb);
revoke all on function public.recruitos_append_data_migration_chunk(uuid,uuid,uuid,text,integer,text,jsonb)
  from public, anon, authenticated, service_role;
comment on function public.recruitos_append_data_migration_chunk(uuid,uuid,uuid,text,integer,text,jsonb) is
  'Appends an encrypted tenant/job-scoped chunk and attributes its append-only audit event to the currently authorized workspace owner.';
