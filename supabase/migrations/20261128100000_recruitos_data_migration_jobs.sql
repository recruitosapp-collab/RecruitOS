-- RecruitOS tenant-scoped, resumable data migration jobs.
-- This migration is source-only until explicitly applied to a disposable staging database.
create table if not exists public.data_migration_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  actor_user_id text not null,
  operation text not null check (operation in ('import','export')),
  format text not null check (format in ('csv','xlsx','json')),
  entity_type text,
  source_system text not null default 'generic',
  schema_version text not null default 'recruitos-data-archive/1.0',
  status text not null default 'created' check (status in ('created','uploading','previewed','committing','completed','failed','cancelled','expired')),
  idempotency_key text not null,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  mapping jsonb not null default '{}'::jsonb,
  options jsonb not null default '{}'::jsonb,
  progress jsonb not null default '{}'::jsonb,
  error_report jsonb not null default '[]'::jsonb,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  committed_at timestamptz,
  constraint data_migration_jobs_tenant_id_id_uidx unique (tenant_id, id),
  constraint data_migration_jobs_idempotency_length check (char_length(idempotency_key) between 8 and 128),
  constraint data_migration_jobs_source_system_length check (char_length(source_system) between 1 and 80)
);

create unique index if not exists data_migration_jobs_tenant_idempotency_uidx
  on public.data_migration_jobs (tenant_id, idempotency_key);
create index if not exists data_migration_jobs_tenant_created_idx
  on public.data_migration_jobs (tenant_id, created_at desc, id desc);

create table if not exists public.data_migration_job_chunks (
  tenant_id uuid not null,
  job_id uuid not null,
  chunk_kind text not null check (chunk_kind in ('source','preview','artifact')),
  chunk_index integer not null check (chunk_index >= 0 and chunk_index < 1000),
  checksum text not null check (checksum ~ '^[0-9a-f]{64}$'),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, job_id, chunk_kind, chunk_index),
  foreign key (tenant_id, job_id) references public.data_migration_jobs(tenant_id, id) on delete cascade,
  check (pg_column_size(payload) <= 450000)
);
create index if not exists data_migration_job_chunks_job_idx
  on public.data_migration_job_chunks (tenant_id, job_id, chunk_kind, chunk_index);

create table if not exists public.data_migration_job_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  job_id uuid not null,
  actor_user_id text,
  event_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, job_id) references public.data_migration_jobs(tenant_id, id) on delete cascade,
  check (char_length(event_type) between 1 and 80),
  check (pg_column_size(details) <= 32768)
);
create index if not exists data_migration_job_events_job_idx
  on public.data_migration_job_events (tenant_id, job_id, created_at, id);

alter table public.data_migration_jobs enable row level security;
alter table public.data_migration_jobs force row level security;
alter table public.data_migration_job_chunks enable row level security;
alter table public.data_migration_job_chunks force row level security;
alter table public.data_migration_job_events enable row level security;
alter table public.data_migration_job_events force row level security;

revoke all on table public.data_migration_jobs from public, anon, authenticated, service_role;
revoke all on table public.data_migration_job_chunks from public, anon, authenticated, service_role;
revoke all on table public.data_migration_job_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_reject_data_migration_history_mutation()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
begin
  if tg_op = 'DELETE' and current_setting('app.recruitos_data_migration_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'RecruitOS data migration history is append-only' using errcode = '55000';
end;
$$;
revoke all on function public.recruitos_reject_data_migration_history_mutation() from public, anon, authenticated, service_role;

drop trigger if exists data_migration_job_chunks_append_only on public.data_migration_job_chunks;
create trigger data_migration_job_chunks_append_only
before update or delete on public.data_migration_job_chunks
for each row execute function public.recruitos_reject_data_migration_history_mutation();

drop trigger if exists data_migration_job_events_append_only on public.data_migration_job_events;
create trigger data_migration_job_events_append_only
before update or delete on public.data_migration_job_events
for each row execute function public.recruitos_reject_data_migration_history_mutation();

create or replace function public.recruitos_create_data_migration_job(
  p_tenant_id uuid,
  p_actor_user_id text,
  p_operation text,
  p_format text,
  p_entity_type text,
  p_source_system text,
  p_idempotency_key text,
  p_request_hash text,
  p_mapping jsonb default '{}'::jsonb,
  p_options jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_job public.data_migration_jobs%rowtype;
  v_created boolean := false;
begin
  if p_tenant_id is null or coalesce(trim(p_actor_user_id),'') = ''
    or p_operation is null or p_operation not in ('import','export')
    or p_format is null or p_format not in ('csv','xlsx','json')
    or coalesce(trim(p_idempotency_key),'') = ''
    or char_length(p_idempotency_key) > 128
    or coalesce(p_request_hash,'') !~ '^[0-9a-f]{64}    or coalesce(trim(p_source_system),'') = ''
    or char_length(p_source_system) > 80
    or jsonb_typeof(coalesce(p_mapping,'{}'::jsonb)) <> 'object'
    or jsonb_typeof(coalesce(p_options,'{}'::jsonb)) <> 'object'
  then
    raise exception 'Invalid data migration job request' using errcode = '22023';
  end if;
  if p_entity_type is not null and p_entity_type not in (
    'clients','requirements','candidates','interviews','agreements','placements',
    'invoices','collections','recruiters','vendors','documents'
  ) then
    raise exception 'Unsupported data migration entity type' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('recruitos-data-migration:' || p_tenant_id::text, 0));
  select * into v_job
  from public.data_migration_jobs
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key
  for update;
  if found then
    if v_job.request_hash <> p_request_hash then
      raise exception 'Idempotency key was already used for a different data migration request' using errcode = '23505';
    end if;
    return pg_catalog.to_jsonb(v_job) || pg_catalog.jsonb_build_object('created', false);
  end if;

  insert into public.data_migration_jobs (
    tenant_id, actor_user_id, operation, format, entity_type, source_system,
    idempotency_key, request_hash, mapping, options
  ) values (
    p_tenant_id, p_actor_user_id, p_operation, p_format, p_entity_type, p_source_system,
    p_idempotency_key, p_request_hash, coalesce(p_mapping,'{}'::jsonb), coalesce(p_options,'{}'::jsonb)
  ) returning * into v_job;
  v_created := true;
  insert into public.data_migration_job_events (tenant_id, job_id, actor_user_id, event_type, details)
  values (p_tenant_id, v_job.id, p_actor_user_id, 'job_created',
    pg_catalog.jsonb_build_object('operation',p_operation,'format',p_format,'entityType',p_entity_type,'sourceSystem',p_source_system));
  return pg_catalog.to_jsonb(v_job) || pg_catalog.jsonb_build_object('created', v_created);
end;
$$;

create or replace function public.recruitos_get_data_migration_job(p_tenant_id uuid, p_job_id uuid)
returns jsonb
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  select pg_catalog.to_jsonb(j)
  from public.data_migration_jobs j
  where j.tenant_id = p_tenant_id and j.id = p_job_id;
$$;

create or replace function public.recruitos_list_data_migration_jobs(p_tenant_id uuid, p_limit integer default 25)
returns jsonb
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(j) order by j.created_at desc, j.id desc), '[]'::jsonb)
  from (
    select * from public.data_migration_jobs
    where tenant_id = p_tenant_id and expires_at > now()
    order by created_at desc, id desc
    limit least(greatest(coalesce(p_limit,25),1),100)
  ) j;
$$;

create or replace function public.recruitos_read_data_migration_store_snapshot(
  p_tenant_id uuid,
  p_store_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $
declare
  v_snapshot jsonb;
begin
  if p_tenant_id is null or p_store_key not in ('workspace','documents','audit-events') then
    raise exception 'Unsupported data migration store snapshot' using errcode = '22023';
  end if;
  select pg_catalog.jsonb_build_object('payload', payload, 'updatedAt', updated_at)
    into v_snapshot
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = p_store_key;
  return coalesce(v_snapshot, pg_catalog.jsonb_build_object('payload', null, 'updatedAt', null));
end;
$;

create or replace function public.recruitos_append_data_migration_chunk(
  p_tenant_id uuid,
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
  if p_chunk_kind not in ('source','preview','artifact')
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
    or (p_chunk_kind = 'preview' and v_job.operation <> 'import')
  then raise exception 'Chunk kind does not match job operation' using errcode = '22023'; end if;

  select count(*)::integer into v_inserted from public.data_migration_job_chunks
  where tenant_id=p_tenant_id and job_id=p_job_id and chunk_kind=p_chunk_kind;
  if p_chunk_index > v_inserted then
    raise exception 'Migration chunks must be uploaded in order without gaps' using errcode = '22023';
  end if;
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
        case when p_chunk_kind='source' then 'sourceChunks' when p_chunk_kind='preview' then 'previewChunks' else 'artifactChunks' end,
        (select count(*) from public.data_migration_job_chunks c where c.tenant_id=p_tenant_id and c.job_id=p_job_id and c.chunk_kind=p_chunk_kind)
      ),
      updated_at = now()
  where tenant_id=p_tenant_id and id=p_job_id;
  insert into public.data_migration_job_events (tenant_id,job_id,actor_user_id,event_type,details)
  values (p_tenant_id,p_job_id,v_job.actor_user_id,'chunk_stored',
    pg_catalog.jsonb_build_object('kind',p_chunk_kind,'index',p_chunk_index,'checksum',p_checksum));
  return pg_catalog.jsonb_build_object('stored',v_inserted=1,'duplicate',false,'chunkIndex',p_chunk_index);
end;
$$;

create or replace function public.recruitos_read_data_migration_chunks(
  p_tenant_id uuid,
  p_job_id uuid,
  p_chunk_kind text,
  p_after_index integer default -1,
  p_limit integer default 100
)
returns jsonb
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object('chunkIndex',c.chunk_index,'checksum',c.checksum,'payload',c.payload)
    order by c.chunk_index
  ), '[]'::jsonb)
  from (
    select * from public.data_migration_job_chunks
    where tenant_id=p_tenant_id and job_id=p_job_id and chunk_kind=p_chunk_kind
      and chunk_index > coalesce(p_after_index,-1)
    order by chunk_index
    limit least(greatest(coalesce(p_limit,100),1),200)
  ) c;
$$;

create or replace function public.recruitos_read_data_migration_job_events(
  p_tenant_id uuid,
  p_job_id uuid,
  p_limit integer default 100
)
returns jsonb
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) order by e.created_at desc, e.id desc), '[]'::jsonb)
  from (
    select * from public.data_migration_job_events
    where tenant_id=p_tenant_id and job_id=p_job_id
    order by created_at desc, id desc
    limit least(greatest(coalesce(p_limit,100),1),200)
  ) e;
$$;

create or replace function public.recruitos_update_data_migration_job(
  p_tenant_id uuid,
  p_job_id uuid,
  p_actor_user_id text,
  p_status text,
  p_progress jsonb default null,
  p_error_report jsonb default null,
  p_result jsonb default null,
  p_event_type text default 'job_updated'
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_job public.data_migration_jobs%rowtype;
begin
  if p_status not in ('created','uploading','previewed','committing','completed','failed','cancelled')
    or (p_progress is not null and pg_catalog.jsonb_typeof(p_progress) <> 'object')
    or (p_error_report is not null and pg_catalog.jsonb_typeof(p_error_report) <> 'array')
    or (p_result is not null and pg_catalog.jsonb_typeof(p_result) <> 'object')
  then raise exception 'Invalid data migration job update' using errcode = '22023'; end if;
  select * into v_job from public.data_migration_jobs
  where tenant_id=p_tenant_id and id=p_job_id for update;
  if not found then raise exception 'Data migration job not found' using errcode = 'P0002'; end if;
  if v_job.expires_at <= now() or v_job.status in ('completed','cancelled','expired') and p_status <> v_job.status then
    raise exception 'Terminal data migration job cannot be changed' using errcode = '55000';
  end if;
  update public.data_migration_jobs
  set status=p_status,
      progress=coalesce(p_progress,progress),
      error_report=coalesce(p_error_report,error_report),
      result=coalesce(p_result,result),
      updated_at=now(),
      committed_at=case when p_status='completed' then coalesce(committed_at,now()) else committed_at end
  where tenant_id=p_tenant_id and id=p_job_id
  returning * into v_job;
  insert into public.data_migration_job_events (tenant_id,job_id,actor_user_id,event_type,details)
  values (p_tenant_id,p_job_id,p_actor_user_id,p_event_type,
    pg_catalog.jsonb_build_object('status',p_status,'progress',coalesce(p_progress,'{}'::jsonb)));
  return pg_catalog.to_jsonb(v_job);
end;
$$;

create or replace function public.recruitos_apply_data_migration_import(
  p_tenant_id uuid,
  p_job_id uuid,
  p_actor_user_id text,
  p_expected_workspace_updated_at timestamptz,
  p_expected_documents_updated_at timestamptz,
  p_expected_audit_updated_at timestamptz,
  p_workspace jsonb,
  p_documents jsonb,
  p_audit_events jsonb,
  p_result jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_job public.data_migration_jobs%rowtype;
  v_rows integer;
begin
  if p_tenant_id is null
    or pg_catalog.jsonb_typeof(p_workspace) <> 'object'
    or pg_catalog.jsonb_typeof(p_documents) <> 'array'
    or pg_catalog.jsonb_typeof(p_audit_events) <> 'array'
    or pg_catalog.jsonb_typeof(p_result) <> 'object'
  then raise exception 'Invalid data migration import payload' using errcode = '22023'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('recruitos-data-migration:' || p_tenant_id::text, 0));
  select * into v_job from public.data_migration_jobs
  where tenant_id=p_tenant_id and id=p_job_id for update;
  if not found or v_job.operation <> 'import' then
    raise exception 'Import job not found' using errcode = 'P0002';
  end if;
  if v_job.expires_at <= now() or v_job.status='expired' then raise exception 'Import job has expired' using errcode = '55000'; end if;
  if v_job.status='completed' then return pg_catalog.to_jsonb(v_job) || pg_catalog.jsonb_build_object('duplicate',true); end if;
  if v_job.status <> 'previewed' then raise exception 'Import job must be previewed before commit' using errcode = '55000'; end if;

  insert into public.workspace_stores (tenant_id,store_key,payload,updated_at)
  values (p_tenant_id,'workspace',p_workspace,now())
  on conflict (tenant_id,store_key) do update
    set payload=excluded.payload, updated_at=excluded.updated_at
    where public.workspace_stores.updated_at is not distinct from p_expected_workspace_updated_at;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Workspace changed after import preview' using errcode = '40001'; end if;

  insert into public.workspace_stores (tenant_id,store_key,payload,updated_at)
  values (p_tenant_id,'documents',p_documents,now())
  on conflict (tenant_id,store_key) do update
    set payload=excluded.payload, updated_at=excluded.updated_at
    where public.workspace_stores.updated_at is not distinct from p_expected_documents_updated_at;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Documents changed after import preview' using errcode = '40001'; end if;

  insert into public.workspace_stores (tenant_id,store_key,payload,updated_at)
  values (p_tenant_id,'audit-events',p_audit_events,now())
  on conflict (tenant_id,store_key) do update
    set payload=excluded.payload, updated_at=excluded.updated_at
    where public.workspace_stores.updated_at is not distinct from p_expected_audit_updated_at;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Audit history changed during import commit' using errcode = '40001'; end if;

  update public.data_migration_jobs
  set status='completed', result=p_result, progress=progress || pg_catalog.jsonb_build_object('committed',true),
      updated_at=now(), committed_at=now()
  where tenant_id=p_tenant_id and id=p_job_id returning * into v_job;
  insert into public.data_migration_job_events (tenant_id,job_id,actor_user_id,event_type,details)
  values (p_tenant_id,p_job_id,p_actor_user_id,'import_committed',p_result);
  return pg_catalog.to_jsonb(v_job) || pg_catalog.jsonb_build_object('duplicate',false);
end;
$$;

create or replace function public.recruitos_purge_expired_data_migration_payloads(p_limit integer default 100)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $
declare
  v_deleted_chunks integer := 0;
  v_expired_jobs integer := 0;
begin
  perform pg_catalog.set_config('app.recruitos_data_migration_purge', 'on', true);
  with expired_jobs as materialized (
    select tenant_id, id
    from public.data_migration_jobs
    where expires_at <= now() and status <> 'expired'
    order by expires_at, tenant_id, id
    limit least(greatest(coalesce(p_limit, 100), 1), 500)
    for update skip locked
  ),
  deleted_chunks as (
    delete from public.data_migration_job_chunks c
    using expired_jobs e
    where c.tenant_id = e.tenant_id and c.job_id = e.id
    returning c.tenant_id, c.job_id
  ),
  updated_jobs as (
    update public.data_migration_jobs j
    set status = 'expired',
        mapping = '{}'::jsonb,
        error_report = '[]'::jsonb,
        result = '{}'::jsonb,
        progress = j.progress || pg_catalog.jsonb_build_object('payloadPurged', true),
        updated_at = now()
    from expired_jobs e
    where j.tenant_id = e.tenant_id and j.id = e.id
    returning j.tenant_id, j.id
  ),
  inserted_events as (
    insert into public.data_migration_job_events (tenant_id, job_id, actor_user_id, event_type, details)
    select u.tenant_id, u.id, null, 'payload_purged',
      pg_catalog.jsonb_build_object(
        'deletedChunks',
        (select count(*) from deleted_chunks d where d.tenant_id = u.tenant_id and d.job_id = u.id)
      )
    from updated_jobs u
    returning id
  )
  select
    (select count(*)::integer from deleted_chunks),
    (select count(*)::integer from updated_jobs)
  into v_deleted_chunks, v_expired_jobs;

  return pg_catalog.jsonb_build_object(
    'deletedChunks', v_deleted_chunks,
    'expiredJobs', v_expired_jobs
  );
end;
$;

revoke all on function public.recruitos_read_data_migration_store_snapshot(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_purge_expired_data_migration_payloads(integer) from public, anon, authenticated;
revoke all on function public.recruitos_create_data_migration_job(uuid,text,text,text,text,text,text,text,jsonb,jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_get_data_migration_job(uuid,uuid) from public, anon, authenticated;
revoke all on function public.recruitos_list_data_migration_jobs(uuid,integer) from public, anon, authenticated;
revoke all on function public.recruitos_append_data_migration_chunk(uuid,uuid,text,integer,text,jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_read_data_migration_chunks(uuid,uuid,text,integer,integer) from public, anon, authenticated;
revoke all on function public.recruitos_read_data_migration_job_events(uuid,uuid,integer) from public, anon, authenticated;
revoke all on function public.recruitos_update_data_migration_job(uuid,uuid,text,text,jsonb,jsonb,jsonb,text) from public, anon, authenticated;
revoke all on function public.recruitos_apply_data_migration_import(uuid,uuid,text,timestamptz,timestamptz,timestamptz,jsonb,jsonb,jsonb,jsonb) from public, anon, authenticated;

grant execute on function public.recruitos_read_data_migration_store_snapshot(uuid,text) to service_role;
grant execute on function public.recruitos_purge_expired_data_migration_payloads(integer) to service_role;
grant execute on function public.recruitos_create_data_migration_job(uuid,text,text,text,text,text,text,text,jsonb,jsonb) to service_role;
grant execute on function public.recruitos_get_data_migration_job(uuid,uuid) to service_role;
grant execute on function public.recruitos_list_data_migration_jobs(uuid,integer) to service_role;
grant execute on function public.recruitos_append_data_migration_chunk(uuid,uuid,text,integer,text,jsonb) to service_role;
grant execute on function public.recruitos_read_data_migration_chunks(uuid,uuid,text,integer,integer) to service_role;
grant execute on function public.recruitos_read_data_migration_job_events(uuid,uuid,integer) to service_role;
grant execute on function public.recruitos_update_data_migration_job(uuid,uuid,text,text,jsonb,jsonb,jsonb,text) to service_role;
grant execute on function public.recruitos_apply_data_migration_import(uuid,uuid,text,timestamptz,timestamptz,timestamptz,jsonb,jsonb,jsonb,jsonb) to service_role;

comment on table public.data_migration_jobs is
  'Tenant-scoped import/export job state. Job payloads are held in append-only chunks; credentials and session tokens are never included.';
comment on table public.data_migration_job_chunks is
  'Tenant-scoped resumable source, preview and export artifact chunks. Access is RPC-only and payload chunks are append-only.';
comment on table public.data_migration_job_events is
  'Append-only audit history for tenant-scoped data migration jobs.';


    or coalesce(trim(p_source_system),'') = ''
    or char_length(p_source_system) > 80
    or jsonb_typeof(coalesce(p_mapping,'{}'::jsonb)) <> 'object'
    or jsonb_typeof(coalesce(p_options,'{}'::jsonb)) <> 'object'
  then
    raise exception 'Invalid data migration job request' using errcode = '22023';
  end if;
  if p_entity_type is not null and p_entity_type not in (
    'clients','requirements','candidates','interviews','agreements','placements',
    'invoices','collections','recruiters','vendors','documents'
  ) then
    raise exception 'Unsupported data migration entity type' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('recruitos-data-migration:' || p_tenant_id::text, 0));
  select * into v_job
  from public.data_migration_jobs
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key
  for update;
  if found then
    if v_job.request_hash <> p_request_hash then
      raise exception 'Idempotency key was already used for a different data migration request' using errcode = '23505';
    end if;
    return pg_catalog.to_jsonb(v_job) || pg_catalog.jsonb_build_object('created', false);
  end if;

  insert into public.data_migration_jobs (
    tenant_id, actor_user_id, operation, format, entity_type, source_system,
    idempotency_key, request_hash, mapping, options
  ) values (
    p_tenant_id, p_actor_user_id, p_operation, p_format, p_entity_type, p_source_system,
    p_idempotency_key, p_request_hash, coalesce(p_mapping,'{}'::jsonb), coalesce(p_options,'{}'::jsonb)
  ) returning * into v_job;
  v_created := true;
  insert into public.data_migration_job_events (tenant_id, job_id, actor_user_id, event_type, details)
  values (p_tenant_id, v_job.id, p_actor_user_id, 'job_created',
    pg_catalog.jsonb_build_object('operation',p_operation,'format',p_format,'entityType',p_entity_type,'sourceSystem',p_source_system));
  return pg_catalog.to_jsonb(v_job) || pg_catalog.jsonb_build_object('created', v_created);
end;
$$;

create or replace function public.recruitos_get_data_migration_job(p_tenant_id uuid, p_job_id uuid)
returns jsonb
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  select pg_catalog.to_jsonb(j)
  from public.data_migration_jobs j
  where j.tenant_id = p_tenant_id and j.id = p_job_id;
$$;

create or replace function public.recruitos_list_data_migration_jobs(p_tenant_id uuid, p_limit integer default 25)
returns jsonb
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(j) order by j.created_at desc, j.id desc), '[]'::jsonb)
  from (
    select * from public.data_migration_jobs
    where tenant_id = p_tenant_id and expires_at > now()
    order by created_at desc, id desc
    limit least(greatest(coalesce(p_limit,25),1),100)
  ) j;
$$;

create or replace function public.recruitos_append_data_migration_chunk(
  p_tenant_id uuid,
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
  if p_chunk_kind not in ('source','preview','artifact')
    or p_chunk_index < 0 or p_chunk_index >= 1000
    or p_checksum !~ '^[0-9a-f]{64}$'
    or pg_catalog.jsonb_typeof(p_payload) <> 'object'
    or pg_catalog.pg_column_size(p_payload) > 450000
  then raise exception 'Invalid data migration chunk' using errcode = '22023'; end if;

  select * into v_job from public.data_migration_jobs
  where tenant_id = p_tenant_id and id = p_job_id for update;
  if not found or v_job.expires_at <= now() or v_job.status in ('completed','failed','cancelled') then
    raise exception 'Data migration job is unavailable' using errcode = 'P0002';
  end if;
  if (p_chunk_kind = 'source' and v_job.operation <> 'import')
    or (p_chunk_kind = 'artifact' and v_job.operation <> 'export')
    or (p_chunk_kind = 'preview' and v_job.operation <> 'import')
  then raise exception 'Chunk kind does not match job operation' using errcode = '22023'; end if;

  select count(*)::integer into v_inserted from public.data_migration_job_chunks
  where tenant_id=p_tenant_id and job_id=p_job_id and chunk_kind=p_chunk_kind;
  if p_chunk_index > v_inserted then
    raise exception 'Migration chunks must be uploaded in order without gaps' using errcode = '22023';
  end if;
  select * into v_existing from public.data_migration_job_chunks
  where tenant_id=p_tenant_id and job_id=p_job_id and chunk_kind=p_chunk_kind and chunk_index=p_chunk_index;
  if found then
    if v_existing.checksum <> p_checksum or v_existing.payload <> p_payload then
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
        case when p_chunk_kind='source' then 'sourceChunks' when p_chunk_kind='preview' then 'previewChunks' else 'artifactChunks' end,
        (select count(*) from public.data_migration_job_chunks c where c.tenant_id=p_tenant_id and c.job_id=p_job_id and c.chunk_kind=p_chunk_kind)
      ),
      updated_at = now()
  where tenant_id=p_tenant_id and id=p_job_id;
  insert into public.data_migration_job_events (tenant_id,job_id,actor_user_id,event_type,details)
  values (p_tenant_id,p_job_id,v_job.actor_user_id,'chunk_stored',
    pg_catalog.jsonb_build_object('kind',p_chunk_kind,'index',p_chunk_index,'checksum',p_checksum));
  return pg_catalog.jsonb_build_object('stored',v_inserted=1,'duplicate',false,'chunkIndex',p_chunk_index);
end;
$$;

create or replace function public.recruitos_read_data_migration_chunks(
  p_tenant_id uuid,
  p_job_id uuid,
  p_chunk_kind text,
  p_after_index integer default -1,
  p_limit integer default 100
)
returns jsonb
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object('chunkIndex',c.chunk_index,'checksum',c.checksum,'payload',c.payload)
    order by c.chunk_index
  ), '[]'::jsonb)
  from (
    select * from public.data_migration_job_chunks
    where tenant_id=p_tenant_id and job_id=p_job_id and chunk_kind=p_chunk_kind
      and chunk_index > coalesce(p_after_index,-1)
    order by chunk_index
    limit least(greatest(coalesce(p_limit,100),1),200)
  ) c;
$$;

create or replace function public.recruitos_read_data_migration_job_events(
  p_tenant_id uuid,
  p_job_id uuid,
  p_limit integer default 100
)
returns jsonb
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) order by e.created_at desc, e.id desc), '[]'::jsonb)
  from (
    select * from public.data_migration_job_events
    where tenant_id=p_tenant_id and job_id=p_job_id
    order by created_at desc, id desc
    limit least(greatest(coalesce(p_limit,100),1),200)
  ) e;
$$;

create or replace function public.recruitos_update_data_migration_job(
  p_tenant_id uuid,
  p_job_id uuid,
  p_actor_user_id text,
  p_status text,
  p_progress jsonb default null,
  p_error_report jsonb default null,
  p_result jsonb default null,
  p_event_type text default 'job_updated'
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_job public.data_migration_jobs%rowtype;
begin
  if p_status not in ('created','uploading','previewed','committing','completed','failed','cancelled')
    or (p_progress is not null and pg_catalog.jsonb_typeof(p_progress) <> 'object')
    or (p_error_report is not null and pg_catalog.jsonb_typeof(p_error_report) <> 'array')
    or (p_result is not null and pg_catalog.jsonb_typeof(p_result) <> 'object')
  then raise exception 'Invalid data migration job update' using errcode = '22023'; end if;
  select * into v_job from public.data_migration_jobs
  where tenant_id=p_tenant_id and id=p_job_id for update;
  if not found then raise exception 'Data migration job not found' using errcode = 'P0002'; end if;
  if v_job.status in ('completed','cancelled') and p_status <> v_job.status then
    raise exception 'Terminal data migration job cannot be changed' using errcode = '55000';
  end if;
  update public.data_migration_jobs
  set status=p_status,
      progress=coalesce(p_progress,progress),
      error_report=coalesce(p_error_report,error_report),
      result=coalesce(p_result,result),
      updated_at=now(),
      committed_at=case when p_status='completed' then coalesce(committed_at,now()) else committed_at end
  where tenant_id=p_tenant_id and id=p_job_id
  returning * into v_job;
  insert into public.data_migration_job_events (tenant_id,job_id,actor_user_id,event_type,details)
  values (p_tenant_id,p_job_id,p_actor_user_id,p_event_type,
    pg_catalog.jsonb_build_object('status',p_status,'progress',coalesce(p_progress,'{}'::jsonb)));
  return pg_catalog.to_jsonb(v_job);
end;
$$;

create or replace function public.recruitos_apply_data_migration_import(
  p_tenant_id uuid,
  p_job_id uuid,
  p_actor_user_id text,
  p_expected_workspace_updated_at timestamptz,
  p_expected_documents_updated_at timestamptz,
  p_expected_audit_updated_at timestamptz,
  p_workspace jsonb,
  p_documents jsonb,
  p_audit_events jsonb,
  p_result jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_job public.data_migration_jobs%rowtype;
  v_rows integer;
begin
  if p_tenant_id is null
    or pg_catalog.jsonb_typeof(p_workspace) <> 'object'
    or pg_catalog.jsonb_typeof(p_documents) <> 'array'
    or pg_catalog.jsonb_typeof(p_audit_events) <> 'array'
    or pg_catalog.jsonb_typeof(p_result) <> 'object'
  then raise exception 'Invalid data migration import payload' using errcode = '22023'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('recruitos-data-migration:' || p_tenant_id::text, 0));
  select * into v_job from public.data_migration_jobs
  where tenant_id=p_tenant_id and id=p_job_id for update;
  if not found or v_job.operation <> 'import' then
    raise exception 'Import job not found' using errcode = 'P0002';
  end if;
  if v_job.status='completed' then return pg_catalog.to_jsonb(v_job) || pg_catalog.jsonb_build_object('duplicate',true); end if;
  if v_job.status <> 'previewed' then raise exception 'Import job must be previewed before commit' using errcode = '55000'; end if;

  insert into public.workspace_stores (tenant_id,store_key,payload,updated_at)
  values (p_tenant_id,'workspace',p_workspace,now())
  on conflict (tenant_id,store_key) do update
    set payload=excluded.payload, updated_at=excluded.updated_at
    where public.workspace_stores.updated_at is not distinct from p_expected_workspace_updated_at;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Workspace changed after import preview' using errcode = '40001'; end if;

  insert into public.workspace_stores (tenant_id,store_key,payload,updated_at)
  values (p_tenant_id,'documents',p_documents,now())
  on conflict (tenant_id,store_key) do update
    set payload=excluded.payload, updated_at=excluded.updated_at
    where public.workspace_stores.updated_at is not distinct from p_expected_documents_updated_at;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Documents changed after import preview' using errcode = '40001'; end if;

  insert into public.workspace_stores (tenant_id,store_key,payload,updated_at)
  values (p_tenant_id,'audit-events',p_audit_events,now())
  on conflict (tenant_id,store_key) do update
    set payload=excluded.payload, updated_at=excluded.updated_at
    where public.workspace_stores.updated_at is not distinct from p_expected_audit_updated_at;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Audit history changed during import commit' using errcode = '40001'; end if;

  update public.data_migration_jobs
  set status='completed', result=p_result, progress=progress || pg_catalog.jsonb_build_object('committed',true),
      updated_at=now(), committed_at=now()
  where tenant_id=p_tenant_id and id=p_job_id returning * into v_job;
  insert into public.data_migration_job_events (tenant_id,job_id,actor_user_id,event_type,details)
  values (p_tenant_id,p_job_id,p_actor_user_id,'import_committed',p_result);
  return pg_catalog.to_jsonb(v_job) || pg_catalog.jsonb_build_object('duplicate',false);
end;
$$;

revoke all on function public.recruitos_create_data_migration_job(uuid,text,text,text,text,text,text,text,jsonb,jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_get_data_migration_job(uuid,uuid) from public, anon, authenticated;
revoke all on function public.recruitos_list_data_migration_jobs(uuid,integer) from public, anon, authenticated;
revoke all on function public.recruitos_append_data_migration_chunk(uuid,uuid,text,integer,text,jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_read_data_migration_chunks(uuid,uuid,text,integer,integer) from public, anon, authenticated;
revoke all on function public.recruitos_read_data_migration_job_events(uuid,uuid,integer) from public, anon, authenticated;
revoke all on function public.recruitos_update_data_migration_job(uuid,uuid,text,text,jsonb,jsonb,jsonb,text) from public, anon, authenticated;
revoke all on function public.recruitos_apply_data_migration_import(uuid,uuid,text,timestamptz,timestamptz,timestamptz,jsonb,jsonb,jsonb,jsonb) from public, anon, authenticated;

grant execute on function public.recruitos_create_data_migration_job(uuid,text,text,text,text,text,text,text,jsonb,jsonb) to service_role;
grant execute on function public.recruitos_get_data_migration_job(uuid,uuid) to service_role;
grant execute on function public.recruitos_list_data_migration_jobs(uuid,integer) to service_role;
grant execute on function public.recruitos_append_data_migration_chunk(uuid,uuid,text,integer,text,jsonb) to service_role;
grant execute on function public.recruitos_read_data_migration_chunks(uuid,uuid,text,integer,integer) to service_role;
grant execute on function public.recruitos_read_data_migration_job_events(uuid,uuid,integer) to service_role;
grant execute on function public.recruitos_update_data_migration_job(uuid,uuid,text,text,jsonb,jsonb,jsonb,text) to service_role;
grant execute on function public.recruitos_apply_data_migration_import(uuid,uuid,text,timestamptz,timestamptz,timestamptz,jsonb,jsonb,jsonb,jsonb) to service_role;

comment on table public.data_migration_jobs is
  'Tenant-scoped import/export job state. Job payloads are held in append-only chunks; credentials and session tokens are never included.';
comment on table public.data_migration_job_chunks is
  'Tenant-scoped resumable source, preview and export artifact chunks. Access is RPC-only and payload chunks are append-only.';
comment on table public.data_migration_job_events is
  'Append-only audit history for tenant-scoped data migration jobs.';


comment on function public.recruitos_purge_expired_data_migration_payloads(integer) is
  'Privileged hourly retention task: purges expired encrypted source, preview and artifact chunks while preserving minimal job/audit metadata.';
