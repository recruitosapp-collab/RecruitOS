-- Require the authenticated workspace owner in the same database transaction as every
-- customer-facing Data Migration read/write. A Worker preflight RPC alone is subject
-- to a revocation race because its row lock ends before the subsequent job RPC.
-- The authorized wrappers hold the workspace_memberships FOR SHARE lock while the
-- underlying operation executes, and only service_role can invoke the wrappers.

create or replace function public.recruitos_create_data_migration_job_authorized(
  p_tenant_id uuid, p_actor_user_id uuid, p_operation text, p_format text,
  p_entity_type text, p_source_system text, p_idempotency_key text, p_request_hash text,
  p_mapping jsonb default '{}'::jsonb, p_options jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_user_id);
  return public.recruitos_create_data_migration_job(
    p_tenant_id, p_actor_user_id::text, p_operation, p_format, p_entity_type,
    p_source_system, p_idempotency_key, p_request_hash, p_mapping, p_options
  );
end;
$$;

create or replace function public.recruitos_get_data_migration_job_authorized(
  p_tenant_id uuid, p_actor_user_id uuid, p_job_id uuid
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_user_id);
  return public.recruitos_get_data_migration_job(p_tenant_id, p_job_id);
end;
$$;

create or replace function public.recruitos_list_data_migration_jobs_authorized(
  p_tenant_id uuid, p_actor_user_id uuid, p_limit integer default 25
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_user_id);
  return public.recruitos_list_data_migration_jobs(p_tenant_id, p_limit);
end;
$$;

create or replace function public.recruitos_read_data_migration_store_snapshot_authorized(
  p_tenant_id uuid, p_actor_user_id uuid, p_store_key text
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_user_id);
  return public.recruitos_read_data_migration_store_snapshot(p_tenant_id, p_store_key);
end;
$$;

create or replace function public.recruitos_append_data_migration_chunk_authorized(
  p_tenant_id uuid, p_actor_user_id uuid, p_job_id uuid, p_chunk_kind text,
  p_chunk_index integer, p_checksum text, p_payload jsonb
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_user_id);
  return public.recruitos_append_data_migration_chunk(
    p_tenant_id, p_actor_user_id, p_job_id, p_chunk_kind, p_chunk_index, p_checksum, p_payload
  );
end;
$$;

create or replace function public.recruitos_read_data_migration_chunks_authorized(
  p_tenant_id uuid, p_actor_user_id uuid, p_job_id uuid, p_chunk_kind text,
  p_after_index integer default -1, p_limit integer default 100
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_user_id);
  return public.recruitos_read_data_migration_chunks(
    p_tenant_id, p_job_id, p_chunk_kind, p_after_index, p_limit
  );
end;
$$;

create or replace function public.recruitos_read_data_migration_job_events_authorized(
  p_tenant_id uuid, p_actor_user_id uuid, p_job_id uuid, p_limit integer default 100
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_user_id);
  return public.recruitos_read_data_migration_job_events(p_tenant_id, p_job_id, p_limit);
end;
$$;

create or replace function public.recruitos_update_data_migration_job_authorized(
  p_tenant_id uuid, p_actor_user_id uuid, p_job_id uuid, p_status text,
  p_progress jsonb default null, p_error_report jsonb default null,
  p_result jsonb default null, p_event_type text default 'job_updated'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_user_id);
  return public.recruitos_update_data_migration_job(
    p_tenant_id, p_job_id, p_actor_user_id::text, p_status,
    p_progress, p_error_report, p_result, p_event_type
  );
end;
$$;

create or replace function public.recruitos_apply_data_migration_import_authorized(
  p_tenant_id uuid, p_actor_user_id uuid, p_job_id uuid,
  p_expected_workspace_updated_at timestamptz,
  p_expected_documents_updated_at timestamptz,
  p_expected_audit_updated_at timestamptz,
  p_workspace jsonb, p_documents jsonb, p_audit_events jsonb, p_result jsonb
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_user_id);
  return public.recruitos_apply_data_migration_import(
    p_tenant_id, p_job_id, p_actor_user_id::text,
    p_expected_workspace_updated_at, p_expected_documents_updated_at,
    p_expected_audit_updated_at, p_workspace, p_documents, p_audit_events, p_result
  );
end;
$$;

create or replace function public.recruitos_reconcile_data_migration_import_authorized(
  p_tenant_id uuid, p_actor_user_id uuid, p_job_id uuid
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_user_id);
  return public.recruitos_reconcile_data_migration_import(p_tenant_id, p_job_id);
end;
$$;

-- Retire direct service-role access to the unguarded customer-facing RPCs.
-- The wrappers above retain service-role access and perform the membership check
-- in the same transaction as the delegated operation.
revoke execute on function public.recruitos_create_data_migration_job(uuid,text,text,text,text,text,text,text,jsonb,jsonb) from service_role;
revoke execute on function public.recruitos_get_data_migration_job(uuid,uuid) from service_role;
revoke execute on function public.recruitos_list_data_migration_jobs(uuid,integer) from service_role;
revoke execute on function public.recruitos_read_data_migration_store_snapshot(uuid,text) from service_role;
revoke execute on function public.recruitos_append_data_migration_chunk(uuid,uuid,text,integer,text,jsonb) from service_role;
revoke execute on function public.recruitos_read_data_migration_chunks(uuid,uuid,text,integer,integer) from service_role;
revoke execute on function public.recruitos_read_data_migration_job_events(uuid,uuid,integer) from service_role;
revoke execute on function public.recruitos_update_data_migration_job(uuid,uuid,text,text,jsonb,jsonb,jsonb,text) from service_role;
revoke execute on function public.recruitos_apply_data_migration_import(uuid,uuid,text,timestamptz,timestamptz,timestamptz,jsonb,jsonb,jsonb,jsonb) from service_role;
revoke execute on function public.recruitos_reconcile_data_migration_import(uuid,uuid) from service_role;

revoke all on function public.recruitos_create_data_migration_job_authorized(uuid,uuid,text,text,text,text,text,text,jsonb,jsonb) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_get_data_migration_job_authorized(uuid,uuid,uuid) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_list_data_migration_jobs_authorized(uuid,uuid,integer) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_read_data_migration_store_snapshot_authorized(uuid,uuid,text) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_append_data_migration_chunk_authorized(uuid,uuid,uuid,text,integer,text,jsonb) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_read_data_migration_chunks_authorized(uuid,uuid,uuid,text,integer,integer) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_read_data_migration_job_events_authorized(uuid,uuid,uuid,integer) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_update_data_migration_job_authorized(uuid,uuid,uuid,text,jsonb,jsonb,jsonb,text) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_apply_data_migration_import_authorized(uuid,uuid,uuid,timestamptz,timestamptz,timestamptz,jsonb,jsonb,jsonb,jsonb) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_reconcile_data_migration_import_authorized(uuid,uuid,uuid) from public, anon, authenticated, service_role;

grant execute on function public.recruitos_create_data_migration_job_authorized(uuid,uuid,text,text,text,text,text,text,jsonb,jsonb) to service_role;
grant execute on function public.recruitos_get_data_migration_job_authorized(uuid,uuid,uuid) to service_role;
grant execute on function public.recruitos_list_data_migration_jobs_authorized(uuid,uuid,integer) to service_role;
grant execute on function public.recruitos_read_data_migration_store_snapshot_authorized(uuid,uuid,text) to service_role;
grant execute on function public.recruitos_append_data_migration_chunk_authorized(uuid,uuid,uuid,text,integer,text,jsonb) to service_role;
grant execute on function public.recruitos_read_data_migration_chunks_authorized(uuid,uuid,uuid,text,integer,integer) to service_role;
grant execute on function public.recruitos_read_data_migration_job_events_authorized(uuid,uuid,uuid,integer) to service_role;
grant execute on function public.recruitos_update_data_migration_job_authorized(uuid,uuid,uuid,text,jsonb,jsonb,jsonb,text) to service_role;
grant execute on function public.recruitos_apply_data_migration_import_authorized(uuid,uuid,uuid,timestamptz,timestamptz,timestamptz,jsonb,jsonb,jsonb,jsonb) to service_role;
grant execute on function public.recruitos_reconcile_data_migration_import_authorized(uuid,uuid,uuid) to service_role;

comment on function public.recruitos_create_data_migration_job_authorized(uuid,uuid,text,text,text,text,text,text,jsonb,jsonb) is
  'Creates a tenant-scoped migration job only while the authenticated actor holds an active workspace owner membership in the same database transaction.';
comment on function public.recruitos_append_data_migration_chunk_authorized(uuid,uuid,uuid,text,integer,text,jsonb) is
  'Appends an encrypted tenant-scoped migration chunk only while the authenticated actor holds an active workspace owner membership in the same database transaction.';
comment on function public.recruitos_apply_data_migration_import_authorized(uuid,uuid,uuid,timestamptz,timestamptz,timestamptz,jsonb,jsonb,jsonb,jsonb) is
  'Commits a migration import only while the authenticated actor holds an active workspace owner membership through the complete import transaction.';
