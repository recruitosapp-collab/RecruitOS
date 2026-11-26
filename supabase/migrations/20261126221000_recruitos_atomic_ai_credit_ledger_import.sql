-- Atomic, tenant-scoped import for signed Worker backup AI credit ledgers.
-- The Worker calls this once per restore. One PostgreSQL transaction covers the
-- complete ledger array; it never accepts tenant_id from an individual entry.

create or replace function public.recruitos_import_ai_credit_ledger(
  p_tenant_id uuid,
  p_entries jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_total integer;
  v_imported integer := 0;
begin
  if p_tenant_id is null
     or p_entries is null
     or pg_catalog.jsonb_typeof(p_entries) <> 'array' then
    raise exception 'Invalid AI credit ledger import arguments';
  end if;

  v_total := pg_catalog.jsonb_array_length(p_entries);
  if v_total > 10000 then
    raise exception 'AI credit ledger import exceeds the 10000-entry limit';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(p_entries) as item(value)
    where pg_catalog.jsonb_typeof(item.value) <> 'object'
  ) then
    raise exception 'AI credit ledger entries must be JSON objects';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_to_recordset(p_entries) as entry(
      entry_type text,
      bucket text,
      credits_delta integer,
      month text,
      task text,
      idempotency_key text,
      reference_id text,
      reason text,
      actor_id text,
      created_at timestamptz,
      expires_at timestamptz
    )
    where entry.entry_type is null
       or entry.entry_type not in ('included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration')
       or entry.bucket is null
       or entry.bucket not in ('included', 'purchased', 'admin', 'unmetered')
       or entry.credits_delta is null
       or entry.credits_delta = 0
       or entry.month is null
       or entry.month !~ '^\d{4}-(0[1-9]|1[0-2])$'
       or entry.idempotency_key is null
       or length(entry.idempotency_key) < 1
       or length(entry.idempotency_key) > 128
       or (entry.reason is not null and length(entry.reason) > 300)
  ) then
    raise exception 'AI credit ledger import contains an invalid entry';
  end if;

  if exists (
    select entry.idempotency_key
    from pg_catalog.jsonb_to_recordset(p_entries) as entry(
      entry_type text,
      bucket text,
      credits_delta integer,
      month text,
      task text,
      idempotency_key text,
      reference_id text,
      reason text,
      actor_id text,
      created_at timestamptz,
      expires_at timestamptz
    )
    group by entry.idempotency_key
    having count(*) > 1
  ) then
    raise exception 'AI credit ledger import contains duplicate idempotency keys';
  end if;

  -- Serialize backup imports with normal usage and adjustment writes for this tenant.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('ai-credit-ledger:' || p_tenant_id::text)
  );

  -- An existing key is idempotent only when it represents the same immutable event.
  if exists (
    select 1
    from pg_catalog.jsonb_to_recordset(p_entries) as incoming(
      entry_type text,
      bucket text,
      credits_delta integer,
      month text,
      task text,
      idempotency_key text,
      reference_id text,
      reason text,
      actor_id text,
      created_at timestamptz,
      expires_at timestamptz
    )
    join public.ai_credit_ledger as existing
      on existing.tenant_id = p_tenant_id
     and existing.idempotency_key = incoming.idempotency_key
    where existing.entry_type is distinct from incoming.entry_type
       or existing.bucket is distinct from incoming.bucket
       or existing.credits_delta is distinct from incoming.credits_delta
       or existing.month is distinct from incoming.month
       or existing.task is distinct from incoming.task
       or existing.reference_id is distinct from incoming.reference_id
       or existing.reason is distinct from incoming.reason
       or existing.actor_id is distinct from incoming.actor_id
       or (incoming.created_at is not null and existing.created_at is distinct from incoming.created_at)
       or existing.expires_at is distinct from incoming.expires_at
  ) then
    raise exception 'AI credit ledger import conflicts with existing tenant history';
  end if;

  insert into public.ai_credit_ledger (
    tenant_id,
    entry_type,
    bucket,
    credits_delta,
    month,
    task,
    idempotency_key,
    reference_id,
    reason,
    actor_id,
    created_at,
    expires_at
  )
  select
    p_tenant_id,
    incoming.entry_type,
    incoming.bucket,
    incoming.credits_delta,
    incoming.month,
    incoming.task,
    incoming.idempotency_key,
    incoming.reference_id,
    incoming.reason,
    incoming.actor_id,
    coalesce(incoming.created_at, pg_catalog.now()),
    incoming.expires_at
  from pg_catalog.jsonb_to_recordset(p_entries) as incoming(
    entry_type text,
    bucket text,
    credits_delta integer,
    month text,
    task text,
    idempotency_key text,
    reference_id text,
    reason text,
    actor_id text,
    created_at timestamptz,
    expires_at timestamptz
  )
  order by incoming.created_at nulls first, incoming.idempotency_key
  on conflict (tenant_id, idempotency_key) do nothing;

  get diagnostics v_imported = row_count;

  return pg_catalog.jsonb_build_object(
    'imported', v_imported,
    'skipped', v_total - v_imported
  );
end;
$function$;

revoke all on function public.recruitos_import_ai_credit_ledger(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_import_ai_credit_ledger(uuid, jsonb) to service_role;

comment on function public.recruitos_import_ai_credit_ledger(uuid, jsonb) is
  'Atomically imports a bounded signed-backup AI ledger into one explicit tenant; service_role only, tenant advisory-locked, idempotent by immutable entry key.';
