-- Source-only RecruitOS backup restore transaction.
-- Do not apply until isolated Preview tenant separation, encrypted attachment
-- compensation, backup verification and rollback have passed in disposable PostgreSQL.

do $migration$
begin
  if pg_catalog.to_regclass('public.agencies') is null
    or pg_catalog.to_regclass('public.workspace_memberships') is null
    or pg_catalog.to_regclass('public.workspace_stores') is null
    or pg_catalog.to_regclass('public.ai_credit_ledger') is null then
    raise exception 'RecruitOS backup restore dependencies must exist before this migration';
  end if;
end;
$migration$;

create or replace function public.recruitos_restore_workspace_backup_atomic(
  p_tenant_id uuid, p_actor_id uuid,
  p_expected_workspace jsonb, p_workspace jsonb,
  p_expected_documents jsonb, p_documents jsonb,
  p_expected_roles jsonb, p_roles jsonb,
  p_expected_settings jsonb, p_settings jsonb,
  p_ai_credit_ledger jsonb, p_audit_event jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_users jsonb;
  v_roles jsonb;
  v_workspace jsonb;
  v_documents jsonb;
  v_settings jsonb;
  v_audit jsonb;
  v_entry jsonb;
  v_existing public.ai_credit_ledger%rowtype;
  v_inserted boolean;
  v_entry_id uuid;
  v_entry_type text;
  v_bucket text;
  v_delta integer;
  v_month text;
  v_key text;
  v_task text;
  v_reference_id text;
  v_reason text;
  v_actor_id text;
  v_created_at timestamptz;
  v_expires_at timestamptz;
  v_seen_keys text[] := array[]::text[];
begin
  if p_tenant_id is null or p_actor_id is null
    or jsonb_typeof(p_workspace) is distinct from 'object'
    or jsonb_typeof(p_documents) is distinct from 'array'
    or jsonb_typeof(p_roles) is distinct from 'array'
    or jsonb_typeof(p_settings) is distinct from 'object'
    or jsonb_typeof(p_ai_credit_ledger) is distinct from 'array'
    or jsonb_typeof(p_audit_event) is distinct from 'object'
    or (p_expected_workspace is not null and jsonb_typeof(p_expected_workspace) not in ('object', 'null'))
    or (p_expected_documents is not null and jsonb_typeof(p_expected_documents) not in ('array', 'null'))
    or (p_expected_roles is not null and jsonb_typeof(p_expected_roles) not in ('array', 'null'))
    or (p_expected_settings is not null and jsonb_typeof(p_expected_settings) not in ('object', 'null')) then
    raise exception using errcode = '22023', message = 'invalid RecruitOS backup restore payload';
  end if;

  if pg_catalog.jsonb_array_length(p_ai_credit_ledger) > 10000 then
    raise exception using errcode = '22023', message = 'backup AI credit ledger exceeds the limit';
  end if;

  if lower(coalesce(p_audit_event ->> 'actorId', '')) <> p_actor_id::text
    or coalesce(p_audit_event ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or jsonb_typeof(p_audit_event -> 'actorName') is distinct from 'string'
    or pg_catalog.char_length(p_audit_event ->> 'actorName') not between 1 and 100
    or coalesce(p_audit_event ->> 'action', '') <> 'restored'
    or coalesce(p_audit_event ->> 'entityType', '') <> 'Workspace'
    or coalesce(p_audit_event ->> 'entityId', '') <> 'main'
    or jsonb_typeof(p_audit_event -> 'changedFields') is distinct from 'array'
    or p_audit_event -> 'changedFields' is distinct from
      '["workspace","documents","role_definitions","settings","ai_credit_ledger"]'::jsonb
    or coalesce(p_audit_event ->> 'at', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$' then
    raise exception using errcode = '22023', message = 'backup restore audit event is invalid';
  end if;

  if not exists (
    select 1 from pg_catalog.jsonb_array_elements(p_roles) as role_row(value)
    where role_row.value ->> 'id' = 'owner'
      and role_row.value -> 'canEdit' = 'true'::jsonb
      and role_row.value -> 'canManageTeam' = 'true'::jsonb
      and pg_catalog.jsonb_typeof(role_row.value -> 'modules') = 'array'
  ) then
    raise exception using errcode = '22023', message = 'restored owner role is invalid';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('workspace-backup-restore:' || p_tenant_id::text));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('ai-credit-ledger:' || p_tenant_id::text));

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'workspace not found';
  end if;

  perform 1 from public.workspace_memberships
  where tenant_id = p_tenant_id and user_id = p_actor_id::text
    and role_key = 'owner' and status = 'active'
  for share;
  if not found then
    raise exception using errcode = '42501', message = 'active workspace owner membership is required';
  end if;

  select payload into v_users from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'users' for update;
  if not found or jsonb_typeof(v_users) is distinct from 'array' then
    raise exception using errcode = '42501', message = 'active workspace owner is required';
  end if;
  if not exists (
    select 1 from pg_catalog.jsonb_array_elements(v_users) as member(value)
    where lower(coalesce(member.value ->> 'id', '')) = p_actor_id::text
      and member.value -> 'active' = 'true'::jsonb
      and member.value -> 'isOwner' = 'true'::jsonb
  ) then
    raise exception using errcode = '42501', message = 'active workspace owner is required';
  end if;

  select payload into v_roles from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'roles' for update;
  if not found then v_roles := 'null'::jsonb; end if;

  select payload into v_workspace from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace' for update;
  if not found then v_workspace := null; end if;

  select payload into v_documents from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'documents' for update;
  if not found then v_documents := null; end if;

  select payload into v_settings from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'settings' for update;
  if not found then v_settings := null; end if;

  if coalesce(v_workspace, 'null'::jsonb) is distinct from coalesce(p_expected_workspace, 'null'::jsonb)
    or coalesce(v_documents, 'null'::jsonb) is distinct from coalesce(p_expected_documents, 'null'::jsonb)
    or coalesce(v_roles, 'null'::jsonb) is distinct from coalesce(p_expected_roles, 'null'::jsonb)
    or coalesce(v_settings, 'null'::jsonb) is distinct from coalesce(p_expected_settings, 'null'::jsonb) then
    return pg_catalog.jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  select payload into v_audit from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'audit-events' for update;
  if not found then v_audit := '[]'::jsonb; end if;
  if jsonb_typeof(v_audit) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'workspace audit store is invalid';
  end if;
  if exists (
    select 1 from pg_catalog.jsonb_array_elements(v_audit) as existing(value)
    where existing.value ->> 'id' = p_audit_event ->> 'id'
  ) then
    raise exception using errcode = '23505', message = 'backup restore audit event already exists';
  end if;

  for v_entry in select item.value from pg_catalog.jsonb_array_elements(p_ai_credit_ledger) as item(value)
  loop
    if jsonb_typeof(v_entry) is distinct from 'object'
      or coalesce(v_entry ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or jsonb_typeof(v_entry -> 'creditsDelta') is distinct from 'number'
      or (v_entry ->> 'creditsDelta')::numeric <> trunc((v_entry ->> 'creditsDelta')::numeric)
      or (v_entry ->> 'creditsDelta')::numeric < -1000000
      or (v_entry ->> 'creditsDelta')::numeric > 1000000
      or coalesce(v_entry ->> 'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
      or coalesce(v_entry ->> 'idempotencyKey', '') = ''
      or pg_catalog.char_length(v_entry ->> 'idempotencyKey') > 128
      or jsonb_typeof(v_entry -> 'createdAt') is distinct from 'string'
      or (v_entry ? 'task' and jsonb_typeof(v_entry -> 'task') not in ('string', 'null'))
      or (v_entry ? 'reason' and jsonb_typeof(v_entry -> 'reason') not in ('string', 'null'))
      or (v_entry ? 'referenceId' and jsonb_typeof(v_entry -> 'referenceId') not in ('string', 'null'))
      or (v_entry ? 'actorId' and jsonb_typeof(v_entry -> 'actorId') not in ('string', 'null'))
      or (v_entry ? 'expiresAt' and jsonb_typeof(v_entry -> 'expiresAt') not in ('string', 'null')) then
      raise exception using errcode = '22023', message = 'backup AI credit ledger entry is invalid';
    end if;

    v_entry_id := (v_entry ->> 'id')::uuid;
    v_entry_type := v_entry ->> 'type';
    v_bucket := v_entry ->> 'bucket';
    v_delta := (v_entry ->> 'creditsDelta')::integer;
    v_month := v_entry ->> 'month';
    v_key := v_entry ->> 'idempotencyKey';
    v_task := nullif(v_entry ->> 'task', '');
    v_reference_id := nullif(v_entry ->> 'referenceId', '');
    v_reason := nullif(v_entry ->> 'reason', '');
    v_actor_id := nullif(v_entry ->> 'actorId', '');
    v_created_at := (v_entry ->> 'createdAt')::timestamptz;
    v_expires_at := case when jsonb_typeof(v_entry -> 'expiresAt') = 'string'
      then (v_entry ->> 'expiresAt')::timestamptz else null end;

    if v_delta < -1000000 or v_delta > 1000000
      or v_entry_type is null or v_bucket is null
      or v_entry_type not in ('included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration')
      or v_bucket not in ('included', 'purchased', 'admin', 'unmetered')
      or (v_entry_type = 'included_grant' and not (v_bucket = 'included' and v_delta > 0))
      or (v_entry_type = 'purchase' and not (v_bucket = 'purchased' and v_delta > 0))
      or (v_entry_type = 'usage' and v_delta >= 0)
      or (v_entry_type = 'admin_adjustment' and v_bucket <> 'admin')
      or (v_entry_type = 'expiration' and not (v_bucket in ('included', 'purchased', 'admin') and v_delta < 0))
      or pg_catalog.char_length(coalesce(v_task, '')) > 128
      or pg_catalog.char_length(coalesce(v_reason, '')) > 300
      or pg_catalog.char_length(coalesce(v_reference_id, '')) > 256
      or pg_catalog.char_length(coalesce(v_actor_id, '')) > 128 then
      raise exception using errcode = '22023', message = 'backup AI credit ledger semantics are invalid';
    end if;

    if v_key = any(v_seen_keys) then
      raise exception using errcode = '22023', message = 'backup AI credit ledger contains duplicate idempotency keys';
    end if;
    v_seen_keys := pg_catalog.array_append(v_seen_keys, v_key);

    insert into public.ai_credit_ledger (
      id, tenant_id, entry_type, bucket, credits_delta, month, task,
      idempotency_key, reference_id, reason, actor_id, created_at, expires_at
    ) values (
      v_entry_id, p_tenant_id, v_entry_type, v_bucket, v_delta, v_month, v_task,
      v_key, v_reference_id, v_reason, v_actor_id, v_created_at, v_expires_at
    )
    on conflict (tenant_id, idempotency_key) do nothing
    returning * into v_existing;
    v_inserted := found;

    if not v_inserted then
      select * into v_existing from public.ai_credit_ledger
      where tenant_id = p_tenant_id and idempotency_key = v_key;
      if not found
        or v_existing.id is distinct from v_entry_id
        or v_existing.entry_type is distinct from v_entry_type
        or v_existing.bucket is distinct from v_bucket
        or v_existing.credits_delta is distinct from v_delta
        or v_existing.month is distinct from v_month
        or v_existing.task is distinct from v_task
        or v_existing.reference_id is distinct from v_reference_id
        or v_existing.reason is distinct from v_reason
        or v_existing.actor_id is distinct from v_actor_id
        or v_existing.created_at is distinct from v_created_at
        or v_existing.expires_at is distinct from v_expires_at then
        raise exception using errcode = '23505', message = 'backup AI credit ledger conflicts with existing tenant history';
      end if;
    end if;
  end loop;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values
    (p_tenant_id, 'workspace', p_workspace, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'documents', p_documents, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'roles', p_roles, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'settings', p_settings, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'audit-events', v_audit || pg_catalog.jsonb_build_array(p_audit_event), pg_catalog.statement_timestamp())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  return pg_catalog.jsonb_build_object('saved', true, 'reason', null, 'restored_at', p_audit_event ->> 'at');
end;
$function$;

revoke all on function public.recruitos_restore_workspace_backup_atomic(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.recruitos_restore_workspace_backup_atomic(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)
  to service_role;

comment on function public.recruitos_restore_workspace_backup_atomic(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) is
  'Atomically compare-and-swaps tenant workspace stores, merges immutable AI-credit history idempotently and appends a restore audit event after rechecking the active owner.';

      or coalesce(v_entry ->> 'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
      or coalesce(v_entry ->> 'idempotencyKey', '') = ''
      or pg_catalog.char_length(v_entry ->> 'idempotencyKey') > 128
      or jsonb_typeof(v_entry -> 'createdAt') is distinct from 'string'
      or (v_entry ? 'task' and jsonb_typeof(v_entry -> 'task') not in ('string', 'null'))
      or (v_entry ? 'reason' and jsonb_typeof(v_entry -> 'reason') not in ('string', 'null'))
      or (v_entry ? 'referenceId' and jsonb_typeof(v_entry -> 'referenceId') not in ('string', 'null'))
      or (v_entry ? 'actorId' and jsonb_typeof(v_entry -> 'actorId') not in ('string', 'null'))
      or (v_entry ? 'expiresAt' and jsonb_typeof(v_entry -> 'expiresAt') not in ('string', 'null')) then
      raise exception using errcode = '22023', message = 'backup AI credit ledger entry is invalid';
    end if;

    v_entry_id := (v_entry ->> 'id')::uuid;
    v_entry_type := v_entry ->> 'type';
    v_bucket := v_entry ->> 'bucket';
    v_delta := (v_entry ->> 'creditsDelta')::integer;
    v_month := v_entry ->> 'month';
    v_key := v_entry ->> 'idempotencyKey';
    v_task := nullif(v_entry ->> 'task', '');
    v_reference_id := nullif(v_entry ->> 'referenceId', '');
    v_reason := nullif(v_entry ->> 'reason', '');
    v_actor_id := nullif(v_entry ->> 'actorId', '');
    v_created_at := (v_entry ->> 'createdAt')::timestamptz;
    v_expires_at := case when jsonb_typeof(v_entry -> 'expiresAt') = 'string'
      then (v_entry ->> 'expiresAt')::timestamptz else null end;

    if v_delta < -1000000 or v_delta > 1000000
      or v_entry_type is null or v_bucket is null
      or v_entry_type not in ('included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration')
      or v_bucket not in ('included', 'purchased', 'admin', 'unmetered')
      or (v_entry_type = 'included_grant' and not (v_bucket = 'included' and v_delta > 0))
      or (v_entry_type = 'purchase' and not (v_bucket = 'purchased' and v_delta > 0))
      or (v_entry_type = 'usage' and v_delta >= 0)
      or (v_entry_type = 'admin_adjustment' and v_bucket <> 'admin')
      or (v_entry_type = 'expiration' and not (v_bucket in ('included', 'purchased', 'admin') and v_delta < 0))
      or pg_catalog.char_length(coalesce(v_task, '')) > 128
      or pg_catalog.char_length(coalesce(v_reason, '')) > 300
      or pg_catalog.char_length(coalesce(v_reference_id, '')) > 256
      or pg_catalog.char_length(coalesce(v_actor_id, '')) > 128 then
      raise exception using errcode = '22023', message = 'backup AI credit ledger semantics are invalid';
    end if;

    if v_key = any(v_seen_keys) then
      raise exception using errcode = '22023', message = 'backup AI credit ledger contains duplicate idempotency keys';
    end if;
    v_seen_keys := pg_catalog.array_append(v_seen_keys, v_key);

    insert into public.ai_credit_ledger (
      id, tenant_id, entry_type, bucket, credits_delta, month, task,
      idempotency_key, reference_id, reason, actor_id, created_at, expires_at
    ) values (
      v_entry_id, p_tenant_id, v_entry_type, v_bucket, v_delta, v_month, v_task,
      v_key, v_reference_id, v_reason, v_actor_id, v_created_at, v_expires_at
    )
    on conflict (tenant_id, idempotency_key) do nothing
    returning * into v_existing;
    v_inserted := found;

    if not v_inserted then
      select * into v_existing from public.ai_credit_ledger
      where tenant_id = p_tenant_id and idempotency_key = v_key;
      if not found
        or v_existing.id is distinct from v_entry_id
        or v_existing.entry_type is distinct from v_entry_type
        or v_existing.bucket is distinct from v_bucket
        or v_existing.credits_delta is distinct from v_delta
        or v_existing.month is distinct from v_month
        or v_existing.task is distinct from v_task
        or v_existing.reference_id is distinct from v_reference_id
        or v_existing.reason is distinct from v_reason
        or v_existing.actor_id is distinct from v_actor_id
        or v_existing.created_at is distinct from v_created_at
        or v_existing.expires_at is distinct from v_expires_at then
        raise exception using errcode = '23505', message = 'backup AI credit ledger conflicts with existing tenant history';
      end if;
    end if;
  end loop;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values
    (p_tenant_id, 'workspace', p_workspace, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'documents', p_documents, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'roles', p_roles, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'settings', p_settings, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'audit-events', v_audit || pg_catalog.jsonb_build_array(p_audit_event), pg_catalog.statement_timestamp())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  return pg_catalog.jsonb_build_object('saved', true, 'reason', null, 'restored_at', p_audit_event ->> 'at');
end;
$function$;

revoke all on function public.recruitos_restore_workspace_backup_atomic(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.recruitos_restore_workspace_backup_atomic(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)
  to service_role;

comment on function public.recruitos_restore_workspace_backup_atomic(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) is
  'Atomically compare-and-swaps tenant workspace stores, merges immutable AI-credit history idempotently and appends a restore audit event after rechecking the active owner.';

      or coalesce(v_entry ->> 'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
      or coalesce(v_entry ->> 'idempotencyKey', '') = ''
      or pg_catalog.char_length(v_entry ->> 'idempotencyKey') > 128
      or jsonb_typeof(v_entry -> 'createdAt') is distinct from 'string'
      or (v_entry ? 'task' and jsonb_typeof(v_entry -> 'task') not in ('string', 'null'))
      or (v_entry ? 'reason' and jsonb_typeof(v_entry -> 'reason') not in ('string', 'null'))
      or (v_entry ? 'referenceId' and jsonb_typeof(v_entry -> 'referenceId') not in ('string', 'null'))
      or (v_entry ? 'actorId' and jsonb_typeof(v_entry -> 'actorId') not in ('string', 'null'))
      or (v_entry ? 'expiresAt' and jsonb_typeof(v_entry -> 'expiresAt') not in ('string', 'null')) then
      raise exception using errcode = '22023', message = 'backup AI credit ledger entry is invalid';
    end if;

    v_entry_id := (v_entry ->> 'id')::uuid;
    v_entry_type := v_entry ->> 'type';
    v_bucket := v_entry ->> 'bucket';
    v_delta := (v_entry ->> 'creditsDelta')::integer;
    v_month := v_entry ->> 'month';
    v_key := v_entry ->> 'idempotencyKey';
    v_task := nullif(v_entry ->> 'task', '');
    v_reference_id := nullif(v_entry ->> 'referenceId', '');
    v_reason := nullif(v_entry ->> 'reason', '');
    v_actor_id := nullif(v_entry ->> 'actorId', '');
    v_created_at := (v_entry ->> 'createdAt')::timestamptz;
    v_expires_at := case when jsonb_typeof(v_entry -> 'expiresAt') = 'string'
      then (v_entry ->> 'expiresAt')::timestamptz else null end;

    if v_delta < -1000000 or v_delta > 1000000
      or v_entry_type is null or v_bucket is null
      or v_entry_type not in ('included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration')
      or v_bucket not in ('included', 'purchased', 'admin', 'unmetered')
      or (v_entry_type = 'included_grant' and not (v_bucket = 'included' and v_delta > 0))
      or (v_entry_type = 'purchase' and not (v_bucket = 'purchased' and v_delta > 0))
      or (v_entry_type = 'usage' and v_delta >= 0)
      or (v_entry_type = 'admin_adjustment' and v_bucket <> 'admin')
      or (v_entry_type = 'expiration' and not (v_bucket in ('included', 'purchased', 'admin') and v_delta < 0))
      or pg_catalog.char_length(coalesce(v_task, '')) > 128
      or pg_catalog.char_length(coalesce(v_reason, '')) > 300
      or pg_catalog.char_length(coalesce(v_reference_id, '')) > 256
      or pg_catalog.char_length(coalesce(v_actor_id, '')) > 128 then
      raise exception using errcode = '22023', message = 'backup AI credit ledger semantics are invalid';
    end if;

    if v_key = any(v_seen_keys) then
      raise exception using errcode = '22023', message = 'backup AI credit ledger contains duplicate idempotency keys';
    end if;
    v_seen_keys := pg_catalog.array_append(v_seen_keys, v_key);

    insert into public.ai_credit_ledger (
      id, tenant_id, entry_type, bucket, credits_delta, month, task,
      idempotency_key, reference_id, reason, actor_id, created_at, expires_at
    ) values (
      v_entry_id, p_tenant_id, v_entry_type, v_bucket, v_delta, v_month, v_task,
      v_key, v_reference_id, v_reason, v_actor_id, v_created_at, v_expires_at
    )
    on conflict (tenant_id, idempotency_key) do nothing
    returning * into v_existing;
    v_inserted := found;

    if not v_inserted then
      select * into v_existing from public.ai_credit_ledger
      where tenant_id = p_tenant_id and idempotency_key = v_key;
      if not found
        or v_existing.id is distinct from v_entry_id
        or v_existing.entry_type is distinct from v_entry_type
        or v_existing.bucket is distinct from v_bucket
        or v_existing.credits_delta is distinct from v_delta
        or v_existing.month is distinct from v_month
        or v_existing.task is distinct from v_task
        or v_existing.reference_id is distinct from v_reference_id
        or v_existing.reason is distinct from v_reason
        or v_existing.actor_id is distinct from v_actor_id
        or v_existing.created_at is distinct from v_created_at
        or v_existing.expires_at is distinct from v_expires_at then
        raise exception using errcode = '23505', message = 'backup AI credit ledger conflicts with existing tenant history';
      end if;
    end if;
  end loop;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values
    (p_tenant_id, 'workspace', p_workspace, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'documents', p_documents, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'roles', p_roles, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'settings', p_settings, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'audit-events', v_audit || pg_catalog.jsonb_build_array(p_audit_event), pg_catalog.statement_timestamp())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  return pg_catalog.jsonb_build_object('saved', true, 'reason', null, 'restored_at', p_audit_event ->> 'at');
end;
$function$;

revoke all on function public.recruitos_restore_workspace_backup_atomic(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.recruitos_restore_workspace_backup_atomic(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)
  to service_role;

comment on function public.recruitos_restore_workspace_backup_atomic(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) is
  'Atomically compare-and-swaps tenant workspace stores, merges immutable AI-credit history idempotently and appends a restore audit event after rechecking the active owner.';

      or coalesce(v_entry ->> 'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
      or coalesce(v_entry ->> 'idempotencyKey', '') = ''
      or pg_catalog.char_length(v_entry ->> 'idempotencyKey') > 128
      or jsonb_typeof(v_entry -> 'createdAt') is distinct from 'string'
      or (v_entry ? 'task' and jsonb_typeof(v_entry -> 'task') not in ('string', 'null'))
      or (v_entry ? 'reason' and jsonb_typeof(v_entry -> 'reason') not in ('string', 'null'))
      or (v_entry ? 'referenceId' and jsonb_typeof(v_entry -> 'referenceId') not in ('string', 'null'))
      or (v_entry ? 'actorId' and jsonb_typeof(v_entry -> 'actorId') not in ('string', 'null'))
      or (v_entry ? 'expiresAt' and jsonb_typeof(v_entry -> 'expiresAt') not in ('string', 'null')) then
      raise exception using errcode = '22023', message = 'backup AI credit ledger entry is invalid';
    end if;

    v_entry_id := (v_entry ->> 'id')::uuid;
    v_entry_type := v_entry ->> 'type';
    v_bucket := v_entry ->> 'bucket';
    v_delta := (v_entry ->> 'creditsDelta')::integer;
    v_month := v_entry ->> 'month';
    v_key := v_entry ->> 'idempotencyKey';
    v_task := nullif(v_entry ->> 'task', '');
    v_reference_id := nullif(v_entry ->> 'referenceId', '');
    v_reason := nullif(v_entry ->> 'reason', '');
    v_actor_id := nullif(v_entry ->> 'actorId', '');
    v_created_at := (v_entry ->> 'createdAt')::timestamptz;
    v_expires_at := case when jsonb_typeof(v_entry -> 'expiresAt') = 'string'
      then (v_entry ->> 'expiresAt')::timestamptz else null end;

    if v_delta < -1000000 or v_delta > 1000000
      or v_entry_type is null or v_bucket is null
      or v_entry_type not in ('included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration')
      or v_bucket not in ('included', 'purchased', 'admin', 'unmetered')
      or (v_entry_type = 'included_grant' and not (v_bucket = 'included' and v_delta > 0))
      or (v_entry_type = 'purchase' and not (v_bucket = 'purchased' and v_delta > 0))
      or (v_entry_type = 'usage' and v_delta >= 0)
      or (v_entry_type = 'admin_adjustment' and v_bucket <> 'admin')
      or (v_entry_type = 'expiration' and not (v_bucket in ('included', 'purchased', 'admin') and v_delta < 0))
      or pg_catalog.char_length(coalesce(v_task, '')) > 128
      or pg_catalog.char_length(coalesce(v_reason, '')) > 300
      or pg_catalog.char_length(coalesce(v_reference_id, '')) > 256
      or pg_catalog.char_length(coalesce(v_actor_id, '')) > 128 then
      raise exception using errcode = '22023', message = 'backup AI credit ledger semantics are invalid';
    end if;

    if v_key = any(v_seen_keys) then
      raise exception using errcode = '22023', message = 'backup AI credit ledger contains duplicate idempotency keys';
    end if;
    v_seen_keys := pg_catalog.array_append(v_seen_keys, v_key);

    insert into public.ai_credit_ledger (
      id, tenant_id, entry_type, bucket, credits_delta, month, task,
      idempotency_key, reference_id, reason, actor_id, created_at, expires_at
    ) values (
      v_entry_id, p_tenant_id, v_entry_type, v_bucket, v_delta, v_month, v_task,
      v_key, v_reference_id, v_reason, v_actor_id, v_created_at, v_expires_at
    )
    on conflict (tenant_id, idempotency_key) do nothing
    returning * into v_existing;
    v_inserted := found;

    if not v_inserted then
      select * into v_existing from public.ai_credit_ledger
      where tenant_id = p_tenant_id and idempotency_key = v_key;
      if not found
        or v_existing.id is distinct from v_entry_id
        or v_existing.entry_type is distinct from v_entry_type
        or v_existing.bucket is distinct from v_bucket
        or v_existing.credits_delta is distinct from v_delta
        or v_existing.month is distinct from v_month
        or v_existing.task is distinct from v_task
        or v_existing.reference_id is distinct from v_reference_id
        or v_existing.reason is distinct from v_reason
        or v_existing.actor_id is distinct from v_actor_id
        or v_existing.created_at is distinct from v_created_at
        or v_existing.expires_at is distinct from v_expires_at then
        raise exception using errcode = '23505', message = 'backup AI credit ledger conflicts with existing tenant history';
      end if;
    end if;
  end loop;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values
    (p_tenant_id, 'workspace', p_workspace, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'documents', p_documents, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'roles', p_roles, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'settings', p_settings, pg_catalog.statement_timestamp()),
    (p_tenant_id, 'audit-events', v_audit || pg_catalog.jsonb_build_array(p_audit_event), pg_catalog.statement_timestamp())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  return pg_catalog.jsonb_build_object('saved', true, 'reason', null, 'restored_at', p_audit_event ->> 'at');
end;
$function$;

revoke all on function public.recruitos_restore_workspace_backup_atomic(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.recruitos_restore_workspace_backup_atomic(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)
  to service_role;

comment on function public.recruitos_restore_workspace_backup_atomic(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) is
  'Atomically compare-and-swaps tenant workspace stores, merges immutable AI-credit history idempotently and appends a restore audit event after rechecking the active owner.';
