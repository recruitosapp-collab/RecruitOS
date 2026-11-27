create table if not exists public.candidate_documents (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  document_id text not null check (char_length(trim(document_id)) between 1 and 128),
  candidate_record_id text not null,
  title text not null check (char_length(trim(title)) between 1 and 200),
  file_name text check (file_name is null or char_length(file_name) <= 255),
  private_file_key uuid,
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[0-9a-f]{64}$'),
  mime_type text check (mime_type is null or (char_length(mime_type) <= 120 and mime_type ~ '^[A-Za-z0-9.+_-]+/[A-Za-z0-9.+_-]+$')),
  file_size bigint check (file_size is null or file_size between 0 and 15728640),
  retention_until date,
  retention_status text check (retention_status is null or retention_status in ('Reviewed', 'Review Required')),
  retention_review_at timestamptz,
  retention_review_by text,
  retention_reason text check (retention_reason is null or char_length(retention_reason) <= 500),
  needs_review boolean not null default false,
  upload_attribution_verified boolean not null default true,
  uploaded_by text not null check (char_length(trim(uploaded_by)) between 1 and 128),
  uploaded_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  deleted_by text,
  created_at timestamptz not null default now(),
  primary key (tenant_id, document_id),
  foreign key (tenant_id, candidate_record_id)
    references public.candidates(tenant_id, candidate_record_id) on delete restrict,
  check ((deleted_at is null) = (deleted_by is null)),
  check (retention_status <> 'Reviewed' or (retention_review_at is not null and retention_review_by is not null))
);

create unique index if not exists candidate_documents_storage_key_unique
  on public.candidate_documents (tenant_id, private_file_key)
  where private_file_key is not null;
create index if not exists candidate_documents_candidate_uploaded_idx
  on public.candidate_documents (tenant_id, candidate_record_id, uploaded_at desc);
create index if not exists candidate_documents_retention_idx
  on public.candidate_documents (tenant_id, retention_until, retention_status)
  where deleted_at is null;

create table if not exists public.candidate_document_events (
  tenant_id uuid not null,
  event_id uuid not null,
  document_id text not null,
  candidate_record_id text not null,
  action text not null check (action in ('registered', 'uploaded', 'updated', 'retention_reviewed', 'retention_reopened', 'deleted')),
  changed_fields jsonb not null default '[]'::jsonb check (jsonb_typeof(changed_fields) = 'array'),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_name text not null check (char_length(trim(actor_name)) between 1 and 120),
  occurred_at timestamptz not null,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, document_id)
    references public.candidate_documents(tenant_id, document_id) on delete restrict,
  foreign key (tenant_id, candidate_record_id)
    references public.candidates(tenant_id, candidate_record_id) on delete restrict
);
create index if not exists candidate_document_events_history_idx
  on public.candidate_document_events (tenant_id, document_id, occurred_at desc);

alter table public.candidate_documents enable row level security;
alter table public.candidate_document_events enable row level security;
revoke all on public.candidate_documents from public, anon, authenticated, service_role;
revoke all on public.candidate_document_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_candidate_document_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Candidate document rows are retained as tombstones' using errcode = '42501';
  end if;
  if new.tenant_id is distinct from old.tenant_id
     or new.document_id is distinct from old.document_id
     or new.candidate_record_id is distinct from old.candidate_record_id
     or new.uploaded_by is distinct from old.uploaded_by
     or new.uploaded_at is distinct from old.uploaded_at
     or new.upload_attribution_verified is distinct from old.upload_attribution_verified
     or new.created_at is distinct from old.created_at then
    raise exception 'Candidate document identity and uploader attribution are immutable' using errcode = '42501';
  end if;
  if old.private_file_key is not null and new.private_file_key is distinct from old.private_file_key then
    raise exception 'Candidate document private file identity is immutable' using errcode = '42501';
  end if;
  if old.content_sha256 is not null and new.content_sha256 is distinct from old.content_sha256 then
    raise exception 'Candidate document checksum is immutable' using errcode = '42501';
  end if;
  if old.mime_type is not null and new.mime_type is distinct from old.mime_type then
    raise exception 'Candidate document MIME type is immutable' using errcode = '42501';
  end if;
  if old.file_size is not null and new.file_size is distinct from old.file_size then
    raise exception 'Candidate document size is immutable' using errcode = '42501';
  end if;
  if old.deleted_at is not null and new.deleted_at is distinct from old.deleted_at then
    raise exception 'Deleted candidate documents cannot be restored or re-deleted' using errcode = '42501';
  end if;
  if old.deleted_at is not null and (
    new.title is distinct from old.title
    or new.file_name is distinct from old.file_name
    or new.retention_until is distinct from old.retention_until
    or new.retention_status is distinct from old.retention_status
    or new.retention_review_at is distinct from old.retention_review_at
    or new.retention_review_by is distinct from old.retention_review_by
    or new.retention_reason is distinct from old.retention_reason
  ) then
    raise exception 'Deleted candidate document metadata is immutable' using errcode = '42501';
  end if;
  if new.deleted_at is not null and new.deleted_by is null then
    raise exception 'Candidate document deletion requires an authenticated actor' using errcode = '22023';
  end if;
  if new.updated_at < old.updated_at then
    raise exception 'Candidate document timestamps cannot move backwards' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists candidate_documents_guard on public.candidate_documents;
create trigger candidate_documents_guard
before update or delete on public.candidate_documents
for each row execute function public.recruitos_guard_candidate_document_mutation();

create or replace function public.recruitos_reject_candidate_document_event_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'Candidate document events are append-only' using errcode = '42501';
end;
$$;
drop trigger if exists candidate_document_events_append_only on public.candidate_document_events;
create trigger candidate_document_events_append_only
before update or delete on public.candidate_document_events
for each row execute function public.recruitos_reject_candidate_document_event_mutation();

create or replace function public.recruitos_record_candidate_documents(
  p_tenant_id uuid,
  p_expected_documents jsonb,
  p_documents jsonb,
  p_candidate_documents jsonb,
  p_document_events jsonb,
  p_audit_events jsonb,
  p_candidate_workflow jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_expected_documents jsonb;
  v_current_documents jsonb;
  v_current_audit jsonb;
  v_event jsonb;
  v_existing public.candidate_document_events%rowtype;
  v_active_count integer;
  v_active_projection_count integer;
  v_candidate_result jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS candidate document RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null
     or (p_expected_documents is not null and jsonb_typeof(p_expected_documents) not in ('array', 'null'))
     or jsonb_typeof(p_documents) is distinct from 'array'
     or jsonb_typeof(p_candidate_documents) is distinct from 'array'
     or jsonb_typeof(p_document_events) is distinct from 'array'
     or jsonb_typeof(p_audit_events) is distinct from 'array'
     or jsonb_typeof(p_candidate_workflow) is distinct from 'object'
     or p_candidate_workflow->>'p_tenant_id' is distinct from p_tenant_id::text
     or p_candidate_workflow->>'p_projection_only' is distinct from 'true'
     or jsonb_array_length(p_document_events) = 0 then
    raise exception 'RecruitOS candidate document workflow payload is invalid' using errcode = '22023';
  end if;

  v_expected_documents := nullif(p_expected_documents, 'null'::jsonb);
  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then raise exception 'RecruitOS workspace not found' using errcode = 'P0002'; end if;

  select payload into v_current_documents
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'documents'
  for update;

  if v_current_documents is distinct from v_expected_documents then
    if v_current_documents is not distinct from p_documents then
      for v_event in select value from jsonb_array_elements(p_document_events) as item(value) loop
        select * into v_existing
        from public.candidate_document_events
        where tenant_id = p_tenant_id and event_id = (v_event->>'event_id')::uuid;
        if not found
           or v_existing.document_id is distinct from v_event->>'document_id'
           or v_existing.candidate_record_id is distinct from v_event->>'candidate_record_id'
           or v_existing.action is distinct from v_event->>'action'
           or v_existing.changed_fields is distinct from v_event->'changed_fields'
           or v_existing.actor_id is distinct from v_event->>'actor_id'
           or v_existing.actor_name is distinct from v_event->>'actor_name'
           or v_existing.occurred_at is distinct from (v_event->>'occurred_at')::timestamptz
           or v_existing.metadata is distinct from coalesce(v_event->'metadata', '{}'::jsonb) then
          return jsonb_build_object('saved', false, 'reason', 'conflict');
        end if;
      end loop;
      return jsonb_build_object('saved', true, 'duplicate', true);
    end if;
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  v_candidate_result := public.recruitos_record_candidate_workflow(
    (p_candidate_workflow->>'p_tenant_id')::uuid,
    p_candidate_workflow->'p_expected_workspace',
    p_candidate_workflow->'p_workspace',
    p_candidate_workflow->'p_audit_events',
    p_candidate_workflow->'p_candidates',
    p_candidate_workflow->'p_candidate_skills',
    p_candidate_workflow->'p_candidate_employments',
    p_candidate_workflow->'p_candidate_education',
    p_candidate_workflow->'p_candidate_events',
    p_candidate_workflow->'p_submissions',
    p_candidate_workflow->'p_pipeline_events',
    (p_candidate_workflow->>'p_projection_only')::boolean
  );
  if not coalesce((v_candidate_result->>'saved')::boolean, false) then
    return jsonb_build_object('saved', false, 'reason', coalesce(v_candidate_result->>'reason', 'candidate_registry_conflict'));
  end if;

  select count(*) into v_active_count
  from jsonb_array_elements(p_documents) as item(document)
  where item.document->>'type' = 'Candidate CV';
  select count(*) into v_active_projection_count
  from jsonb_to_recordset(p_candidate_documents) as row(document_id text, deleted_at timestamptz)
  where row.deleted_at is null;
  if v_active_count <> v_active_projection_count then
    raise exception 'Candidate document projection must cover every active candidate CV exactly once' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_candidate_documents) as row(
      document_id text, candidate_record_id text, title text, private_file_key uuid,
      content_sha256 text, mime_type text, file_size bigint, deleted_at timestamptz
    )
    where nullif(trim(row.document_id), '') is null
       or nullif(trim(row.candidate_record_id), '') is null
       or nullif(trim(row.title), '') is null
       or (row.content_sha256 is not null and row.content_sha256 !~ '^[0-9a-f]{64}$')
       or not exists (
         select 1 from public.candidates candidate
         where candidate.tenant_id = p_tenant_id
           and candidate.candidate_record_id = row.candidate_record_id
       )
       or (row.deleted_at is null and not exists (
         select 1 from jsonb_array_elements(p_documents) as item(document)
         where item.document->>'type' = 'Candidate CV'
           and item.document->>'id' = row.document_id
           and item.document->>'relatedRecordType' = 'Candidates'
           and item.document->>'relatedRecordId' = row.candidate_record_id
       ))
       or (row.deleted_at is not null and exists (
         select 1 from jsonb_array_elements(p_documents) as item(document)
         where item.document->>'type' = 'Candidate CV' and item.document->>'id' = row.document_id
       ))
  ) then
    raise exception 'Candidate document rows do not match the tenant candidate/document snapshot' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_documents) as item(document)
    where item.document->>'type' = 'Candidate CV'
      and (
        item.document->>'relatedRecordType' is distinct from 'Candidates'
        or not exists (
          select 1 from jsonb_to_recordset(p_candidate_documents) as row(document_id text, candidate_record_id text, deleted_at timestamptz)
          where row.document_id = item.document->>'id'
            and row.candidate_record_id = item.document->>'relatedRecordId'
            and row.deleted_at is null
        )
      )
  ) then
    raise exception 'Candidate CV must have one active tenant-scoped candidate document row' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_candidate_documents) as incoming(
      document_id text, candidate_record_id text, private_file_key uuid, content_sha256 text,
      mime_type text, file_size bigint, deleted_at timestamptz
    )
    join public.candidate_documents existing
      on existing.tenant_id = p_tenant_id and existing.document_id = incoming.document_id
    where existing.candidate_record_id is distinct from incoming.candidate_record_id
       or (existing.private_file_key is not null and existing.private_file_key is distinct from incoming.private_file_key)
       or (existing.content_sha256 is not null and existing.content_sha256 is distinct from incoming.content_sha256)
       or (existing.mime_type is not null and existing.mime_type is distinct from incoming.mime_type)
       or (existing.file_size is not null and existing.file_size is distinct from incoming.file_size)
       or (existing.deleted_at is not null and incoming.deleted_at is null)
  ) then
    raise exception 'Candidate document identity, file content and deletion state are immutable' using errcode = '42501';
  end if;

  insert into public.candidate_documents (
    tenant_id, document_id, candidate_record_id, title, file_name, private_file_key, content_sha256,
    mime_type, file_size, retention_until, retention_status, retention_review_at, retention_review_by,
    retention_reason, needs_review, upload_attribution_verified, uploaded_by, uploaded_at, updated_at, deleted_at, deleted_by
  )
  select
    p_tenant_id, row.document_id, row.candidate_record_id, row.title, row.file_name, row.private_file_key,
    row.content_sha256, row.mime_type, row.file_size, row.retention_until, row.retention_status,
    row.retention_review_at, row.retention_review_by, row.retention_reason, coalesce(row.needs_review, false),
    coalesce(row.upload_attribution_verified, false), row.uploaded_by, row.uploaded_at, row.updated_at, row.deleted_at, row.deleted_by
  from jsonb_to_recordset(p_candidate_documents) as row(
    document_id text, candidate_record_id text, title text, file_name text, private_file_key uuid,
    content_sha256 text, mime_type text, file_size bigint, retention_until date, retention_status text,
    retention_review_at timestamptz, retention_review_by text, retention_reason text, needs_review boolean,
    upload_attribution_verified boolean, uploaded_by text, uploaded_at timestamptz, updated_at timestamptz,
    deleted_at timestamptz, deleted_by text
  )
  on conflict (tenant_id, document_id) do update set
    title = excluded.title,
    file_name = excluded.file_name,
    private_file_key = coalesce(public.candidate_documents.private_file_key, excluded.private_file_key),
    content_sha256 = coalesce(public.candidate_documents.content_sha256, excluded.content_sha256),
    mime_type = coalesce(public.candidate_documents.mime_type, excluded.mime_type),
    file_size = coalesce(public.candidate_documents.file_size, excluded.file_size),
    retention_until = excluded.retention_until,
    retention_status = excluded.retention_status,
    retention_review_at = excluded.retention_review_at,
    retention_review_by = excluded.retention_review_by,
    retention_reason = excluded.retention_reason,
    needs_review = case
      when exists (
        select 1 from jsonb_array_elements(p_document_events) as review_event(value)
        where review_event.value->>'document_id' = public.candidate_documents.document_id
          and review_event.value->>'action' = 'retention_reviewed'
      )
      and excluded.retention_status = 'Reviewed'
      and excluded.retention_until is not null
      and excluded.retention_review_at is not null
      and excluded.retention_review_by is not null
      and excluded.private_file_key is not null
      and excluded.content_sha256 is not null
      and excluded.mime_type is not null
      and excluded.file_size is not null
      then false
      else public.candidate_documents.needs_review or excluded.needs_review
    end,
    updated_at = greatest(public.candidate_documents.updated_at, excluded.updated_at),
    deleted_at = coalesce(public.candidate_documents.deleted_at, excluded.deleted_at),
    deleted_by = coalesce(public.candidate_documents.deleted_by, excluded.deleted_by);

  insert into public.candidate_document_events (
    tenant_id, event_id, document_id, candidate_record_id, action, changed_fields,
    actor_id, actor_name, occurred_at, metadata
  )
  select
    p_tenant_id, gen_random_uuid(), document.document_id, document.candidate_record_id, 'registered',
    '["legacy_projection"]'::jsonb, 'legacy-import', 'Legacy import', now(),
    jsonb_build_object('uploadAttributionVerified', false, 'needsReview', document.needs_review)
  from public.candidate_documents document
  where document.tenant_id = p_tenant_id
    and not document.upload_attribution_verified
    and not exists (
      select 1 from public.candidate_document_events event
      where event.tenant_id = document.tenant_id
        and event.document_id = document.document_id
        and event.action = 'registered'
    );

  for v_event in select value from jsonb_array_elements(p_document_events) as item(value) loop
    if nullif(trim(v_event->>'event_id'), '') is null
       or nullif(trim(v_event->>'document_id'), '') is null
       or nullif(trim(v_event->>'candidate_record_id'), '') is null
       or v_event->>'action' not in ('registered', 'uploaded', 'updated', 'retention_reviewed', 'retention_reopened', 'deleted')
       or nullif(trim(v_event->>'actor_id'), '') is null
       or nullif(trim(v_event->>'actor_name'), '') is null
       or jsonb_typeof(v_event->'changed_fields') is distinct from 'array'
       or jsonb_typeof(coalesce(v_event->'metadata', '{}'::jsonb)) is distinct from 'object' then
      raise exception 'Candidate document event is invalid' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.candidate_documents document
      where document.tenant_id = p_tenant_id
        and document.document_id = v_event->>'document_id'
        and document.candidate_record_id = v_event->>'candidate_record_id'
        and ((v_event->>'action' = 'deleted') = (document.deleted_at is not null))
    ) then
      raise exception 'Candidate document event does not match a persisted document row' using errcode = '22023';
    end if;
    insert into public.candidate_document_events (
      tenant_id, event_id, document_id, candidate_record_id, action, changed_fields,
      actor_id, actor_name, occurred_at, metadata
    ) values (
      p_tenant_id, (v_event->>'event_id')::uuid, v_event->>'document_id', v_event->>'candidate_record_id',
      v_event->>'action', v_event->'changed_fields', v_event->>'actor_id', v_event->>'actor_name',
      (v_event->>'occurred_at')::timestamptz, coalesce(v_event->'metadata', '{}'::jsonb)
    ) on conflict (tenant_id, event_id) do nothing;
    select * into v_existing
    from public.candidate_document_events
    where tenant_id = p_tenant_id and event_id = (v_event->>'event_id')::uuid;
    if not found
       or v_existing.document_id is distinct from v_event->>'document_id'
       or v_existing.candidate_record_id is distinct from v_event->>'candidate_record_id'
       or v_existing.action is distinct from v_event->>'action'
       or v_existing.changed_fields is distinct from v_event->'changed_fields'
       or v_existing.actor_id is distinct from v_event->>'actor_id'
       or v_existing.actor_name is distinct from v_event->>'actor_name'
       or v_existing.occurred_at is distinct from (v_event->>'occurred_at')::timestamptz
       or v_existing.metadata is distinct from coalesce(v_event->'metadata', '{}'::jsonb) then
      raise exception 'Candidate document event ID collision' using errcode = '23505';
    end if;
  end loop;

  select payload into v_current_audit
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'audit-events'
  for update;
  if v_current_audit is not null and jsonb_typeof(v_current_audit) <> 'array' then
    raise exception 'RecruitOS audit store is invalid' using errcode = '22023';
  end if;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'documents', p_documents, now())
  on conflict (tenant_id, store_key) do update set payload = excluded.payload, updated_at = excluded.updated_at;
  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'audit-events', coalesce(v_current_audit, '[]'::jsonb) || p_audit_events, now())
  on conflict (tenant_id, store_key) do update set payload = excluded.payload, updated_at = excluded.updated_at;

  return jsonb_build_object('saved', true, 'duplicate', false);
end;
$$;

revoke all on function public.recruitos_record_candidate_documents(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_record_candidate_documents(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) to service_role;

comment on table public.candidate_documents is 'Tenant-scoped private candidate CV metadata and retention state; file bytes remain in private encrypted object storage.';
comment on table public.candidate_document_events is 'Append-only candidate CV upload, metadata, retention and deletion evidence.';
comment on function public.recruitos_record_candidate_documents(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) is 'Atomically compare-and-swap the document compatibility store, project candidate CV metadata, append immutable document events and workspace audit events. Service-role only.';
