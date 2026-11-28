-- Tenant-scoped public API credentials, scopes, rate limits and lifecycle audit.
-- Source-only until replayed and verified in a disposable PostgreSQL branch.

create table if not exists public.recruitos_public_api_keys (
  id uuid primary key,
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  credential_type text not null default 'api_key' check (credential_type in ('api_key', 'oauth_access_token')),
  environment text not null check (environment in ('production', 'preview')),
  name text not null check (char_length(trim(name)) between 1 and 80),
  key_prefix text not null check (char_length(key_prefix) between 8 and 32),
  secret_hash text not null check (secret_hash ~ '^[0-9a-f]{64}$'),
  scopes text[] not null check (cardinality(scopes) between 1 and 20),
  role_id text not null check (char_length(role_id) between 1 and 128),
  rate_limit_per_minute integer not null default 60 check (rate_limit_per_minute between 1 and 600),
  expires_at timestamptz,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  rotated_from_id uuid references public.recruitos_public_api_keys(id) on delete restrict
);

create index if not exists recruitos_public_api_keys_tenant_created_idx
  on public.recruitos_public_api_keys (tenant_id, created_at desc);
create index if not exists recruitos_public_api_keys_active_lookup_idx
  on public.recruitos_public_api_keys (id, environment)
  where revoked_at is null;

create table if not exists public.recruitos_public_api_rate_limits (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  key_id uuid not null references public.recruitos_public_api_keys(id) on delete restrict,
  window_start timestamptz not null,
  request_count integer not null check (request_count > 0),
  primary key (key_id, window_start)
);
create index if not exists recruitos_public_api_rate_limits_tenant_window_idx
  on public.recruitos_public_api_rate_limits (tenant_id, window_start desc);

create table if not exists public.recruitos_integration_audit_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  actor_id uuid,
  api_key_id uuid,
  action text not null check (action in (
    'api_key.created', 'api_key.rotated', 'api_key.revoked',
    'webhook.created', 'webhook.secret_rotated', 'webhook.revoked',
    'webhook.test_enqueued', 'webhook.delivery_succeeded',
    'webhook.delivery_failed'
  )),
  resource_id uuid,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);
create index if not exists recruitos_integration_audit_tenant_created_idx
  on public.recruitos_integration_audit_events (tenant_id, created_at desc);

alter table public.recruitos_public_api_keys enable row level security;
alter table public.recruitos_public_api_rate_limits enable row level security;
alter table public.recruitos_integration_audit_events enable row level security;
revoke all on table public.recruitos_public_api_keys from public, anon, authenticated, service_role;
revoke all on table public.recruitos_public_api_rate_limits from public, anon, authenticated, service_role;
revoke all on table public.recruitos_integration_audit_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_assert_integration_owner(p_tenant_id uuid, p_actor_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_owner boolean;
begin
  if p_tenant_id is null or p_actor_id is null then
    raise exception using errcode = '22023', message = 'invalid integration owner context';
  end if;
  perform 1
  from public.workspace_memberships
  where tenant_id = p_tenant_id
    and user_id = p_actor_id::text
    and status = 'active'
    and role_key = 'owner'
  for share;
  if not found then
    raise exception using errcode = '42501', message = 'active workspace membership is required';
  end if;
  select exists (
    select 1
    from public.workspace_stores s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.payload) = 'array' then s.payload else '[]'::jsonb end) member(value)
    where s.tenant_id = p_tenant_id
      and s.store_key = 'users'
      and jsonb_typeof(s.payload) = 'array'
      and member.value->>'id' = p_actor_id::text
      and member.value->'active' = 'true'::jsonb
      and member.value->'isOwner' = 'true'::jsonb
  ) into v_owner;
  if not coalesce(v_owner, false) then
    raise exception using errcode = '42501', message = 'active workspace owner is required';
  end if;
end;
$function$;

create or replace function public.recruitos_create_public_api_key(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_key_id uuid,
  p_name text,
  p_key_prefix text,
  p_secret_hash text,
  p_scopes text[],
  p_role_id text,
  p_environment text,
  p_rate_limit_per_minute integer,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_modules jsonb;
  v_allowed_scopes text[] := array[
    'clients:read', 'requirements:read', 'candidates:read', 'candidates:pii:read',
    'submissions:read', 'interviews:read', 'placements:read', 'invoices:read',
    'collections:read', 'agreements:read', 'recruiters:read', 'vendors:read'
  ];
  v_row public.recruitos_public_api_keys%rowtype;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  if p_key_id is null
    or p_name is null or char_length(trim(p_name)) not between 1 and 80
    or p_key_prefix is null or char_length(p_key_prefix) not between 8 and 32
    or p_secret_hash is null or p_secret_hash !~ '^[0-9a-f]{64}$'}
    or p_role_id is null or char_length(p_role_id) not between 1 and 128
    or p_environment is null or p_environment not in ('production', 'preview')
    or p_rate_limit_per_minute is null or p_rate_limit_per_minute not between 1 and 600
    or p_scopes is null or cardinality(p_scopes) not between 1 and 20
    or exists (select 1 from unnest(p_scopes) scope where scope <> all(v_allowed_scopes))
    or (select count(distinct scope) from unnest(p_scopes) scope) <> cardinality(p_scopes)
    or ('candidates:pii:read' = any(p_scopes) and not ('candidates:read' = any(p_scopes)))
    or (p_expires_at is not null and (p_expires_at <= now() or p_expires_at > now() + interval '365 days')) then
    raise exception using errcode = '22023', message = 'public API key payload is invalid';
  end if;

  select member.value->'modules' into v_modules
  from public.workspace_stores s
  cross join lateral jsonb_array_elements(case when jsonb_typeof(s.payload) = 'array' then s.payload else '[]'::jsonb end) member(value)
  where s.tenant_id = p_tenant_id and s.store_key = 'roles'
    and member.value->>'id' = p_role_id
    and member.value->'active' is distinct from 'false'::jsonb
  limit 1;
  if jsonb_typeof(v_modules) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'public API role is unavailable';
  end if;
  if exists (
    select 1 from unnest(p_scopes) scope
    where not (v_modules ? case split_part(scope, ':', 1)
      when 'clients' then 'Leads & CRM'
      when 'requirements' then 'Requirements'
      when 'candidates' then 'Candidates'
      when 'submissions' then 'Candidates'
      when 'interviews' then 'Interviews'
      when 'placements' then 'Placements'
      when 'invoices' then 'Invoices'
      when 'collections' then 'Collections'
      when 'agreements' then 'Agreements'
      when 'recruiters' then 'Recruiters'
      when 'vendors' then 'Vendors'
      else ''
    end)
  ) then
    raise exception using errcode = '42501', message = 'API key role does not grant all requested modules';
  end if;

  insert into public.recruitos_public_api_keys (
    id, tenant_id, credential_type, environment, name, key_prefix, secret_hash,
    scopes, role_id, rate_limit_per_minute, expires_at, created_by
  ) values (
    p_key_id, p_tenant_id, 'api_key', p_environment, trim(p_name), p_key_prefix,
    p_secret_hash, p_scopes, p_role_id, p_rate_limit_per_minute, p_expires_at, p_actor_id
  ) returning * into v_row;

  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, p_key_id, 'api_key.created', p_key_id,
    jsonb_build_object('name', v_row.name, 'scopes', v_row.scopes, 'environment', v_row.environment, 'expires_at', v_row.expires_at));

  return jsonb_build_object(
    'id', v_row.id, 'name', v_row.name, 'key_prefix', v_row.key_prefix,
    'scopes', v_row.scopes, 'role_id', v_row.role_id, 'environment', v_row.environment,
    'rate_limit_per_minute', v_row.rate_limit_per_minute, 'expires_at', v_row.expires_at,
    'created_at', v_row.created_at, 'revoked_at', v_row.revoked_at
  );
end;
$function$;

create or replace function public.recruitos_list_public_api_keys(p_tenant_id uuid, p_actor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', k.id, 'name', k.name, 'key_prefix', k.key_prefix, 'credential_type', k.credential_type,
      'scopes', k.scopes, 'role_id', k.role_id, 'environment', k.environment,
      'rate_limit_per_minute', k.rate_limit_per_minute, 'expires_at', k.expires_at,
      'last_used_at', k.last_used_at, 'created_at', k.created_at, 'revoked_at', k.revoked_at,
      'rotated_from_id', k.rotated_from_id
    ) order by k.created_at desc)
    from public.recruitos_public_api_keys k
    where k.tenant_id = p_tenant_id
  ), '[]'::jsonb);
end;
$function$;

create or replace function public.recruitos_rotate_public_api_key(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_old_key_id uuid,
  p_new_key_id uuid,
  p_new_key_prefix text,
  p_new_secret_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_old public.recruitos_public_api_keys%rowtype;
  v_new public.recruitos_public_api_keys%rowtype;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  select * into v_old from public.recruitos_public_api_keys
  where tenant_id = p_tenant_id and id = p_old_key_id and credential_type = 'api_key'
    and revoked_at is null and (expires_at is null or expires_at > now())
  for update;
  if not found then return jsonb_build_object('revoked', false); end if;
  if p_new_key_id is null or p_new_key_prefix is null
    or char_length(p_new_key_prefix) not between 8 and 32
    or p_new_secret_hash is null or p_new_secret_hash !~ '^[0-9a-f]{64}$'}
    raise exception using errcode = '22023', message = 'rotated API key payload is invalid';
  end if;
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_old_key_id;
  insert into public.recruitos_public_api_keys (
    id, tenant_id, credential_type, environment, name, key_prefix, secret_hash,
    scopes, role_id, rate_limit_per_minute, expires_at, created_by, rotated_from_id
  ) values (
    p_new_key_id, p_tenant_id, v_old.credential_type, v_old.environment, v_old.name,
    p_new_key_prefix, p_new_secret_hash, v_old.scopes, v_old.role_id,
    v_old.rate_limit_per_minute, v_old.expires_at, p_actor_id, v_old.id
  ) returning * into v_new;
  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, p_old_key_id, 'api_key.rotated', p_old_key_id,
    jsonb_build_object('replacement_key_id', p_new_key_id));
  return jsonb_build_object('revoked', true, 'key', jsonb_build_object(
    'id', v_new.id, 'name', v_new.name, 'key_prefix', v_new.key_prefix,
    'scopes', v_new.scopes, 'role_id', v_new.role_id, 'environment', v_new.environment,
    'rate_limit_per_minute', v_new.rate_limit_per_minute, 'expires_at', v_new.expires_at,
    'created_at', v_new.created_at, 'revoked_at', v_new.revoked_at
  ));
end;
$function$;

create or replace function public.recruitos_revoke_public_api_key(p_tenant_id uuid, p_actor_id uuid, p_key_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_changed integer;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null;
  get diagnostics v_changed = row_count;
  if v_changed = 1 then
    insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id)
    values (p_tenant_id, p_actor_id, p_key_id, 'api_key.revoked', p_key_id);
  end if;
  return jsonb_build_object('revoked', v_changed = 1);
end;
$function$;

create or replace function public.recruitos_authenticate_public_api_credential(
  p_key_id uuid,
  p_secret_hash text,
  p_credential_type text,
  p_environment text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_key public.recruitos_public_api_keys%rowtype;
begin
  if p_key_id is null or p_secret_hash !~ '^[0-9a-f]{64}$'
    or p_credential_type not in ('api_key', 'oauth_access_token')
    or p_environment not in ('production', 'preview') then
    return null;
  end if;
  select * into v_key
  from public.recruitos_public_api_keys k
  where k.id = p_key_id
    and k.secret_hash = p_secret_hash
    and k.credential_type = p_credential_type
    and k.environment = p_environment
    and k.revoked_at is null
    and (k.expires_at is null or k.expires_at > now());
  if not found then return null; end if;
  if not exists (select 1 from public.agencies a where a.id = v_key.tenant_id) then return null; end if;
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = v_key.tenant_id and m.user_id = v_key.created_by::text and m.status = 'active') then return null; end if;
  update public.recruitos_public_api_keys set last_used_at = now() where id = v_key.id;
  return jsonb_build_object(
    'tenant_id', v_key.tenant_id, 'key_id', v_key.id, 'scopes', v_key.scopes,
    'role_id', v_key.role_id, 'rate_limit_per_minute', v_key.rate_limit_per_minute,
    'environment', v_key.environment
  );
end;
$function$;

create or replace function public.recruitos_consume_public_api_rate_limit(
  p_tenant_id uuid,
  p_key_id uuid,
  p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_stored_limit integer;
  v_effective_limit integer;
  v_window timestamptz := date_trunc('minute', clock_timestamp());
  v_count integer;
  v_retry integer;
begin
  select rate_limit_per_minute into v_stored_limit
  from public.recruitos_public_api_keys
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null
    and (expires_at is null or expires_at > now());
  if not found then raise exception using errcode = '42501', message = 'active API credential is required'; end if;
  v_effective_limit := least(v_stored_limit, greatest(1, least(coalesce(p_limit, v_stored_limit), 600)));
  insert into public.recruitos_public_api_rate_limits (tenant_id, key_id, window_start, request_count)
  values (p_tenant_id, p_key_id, v_window, 1)
  on conflict (key_id, window_start) do update
    set request_count = public.recruitos_public_api_rate_limits.request_count + 1
  returning request_count into v_count;
  delete from public.recruitos_public_api_rate_limits
  where key_id = p_key_id and window_start < v_window - interval '2 hours';
  v_retry := greatest(1, ceil(extract(epoch from (v_window + interval '1 minute' - clock_timestamp())))::integer);
  return jsonb_build_object(
    'allowed', v_count <= v_effective_limit,
    'remaining', greatest(0, v_effective_limit - v_count),
    'reset_at', v_window + interval '1 minute',
    'retry_after_seconds', v_retry
  );
end;
$function$;

revoke all on function public.recruitos_assert_integration_owner(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.recruitos_list_public_api_keys(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) to service_role;
grant execute on function public.recruitos_list_public_api_keys(uuid, uuid) to service_role;
grant execute on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) to service_role;
grant execute on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) to service_role;
grant execute on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) to service_role;

comment on table public.recruitos_public_api_keys is
  'Tenant-scoped hashed API/OAuth-compatible bearer credentials. Raw credentials are returned once and never stored.';
comment on table public.recruitos_public_api_rate_limits is
  'Atomic per-credential minute buckets for versioned public API requests.';
comment on table public.recruitos_integration_audit_events is
  'Append-only metadata-only audit trail for API credential, webhook subscription and delivery lifecycle.';

    or p_role_id is null or char_length(p_role_id) not between 1 and 128
    or p_environment not in ('production', 'preview')
    or p_rate_limit_per_minute not between 1 and 600
    or coalesce(cardinality(p_scopes), 0) not between 1 and 20
    or exists (select 1 from unnest(p_scopes) scope where scope <> all(v_allowed_scopes))
    or (select count(distinct scope) from unnest(p_scopes) scope) <> cardinality(p_scopes)
    or ('candidates:pii:read' = any(p_scopes) and not ('candidates:read' = any(p_scopes)))
    or (p_expires_at is not null and (p_expires_at <= now() or p_expires_at > now() + interval '365 days')) then
    raise exception using errcode = '22023', message = 'public API key payload is invalid';
  end if;

  select member.value->'modules' into v_modules
  from public.workspace_stores s
  cross join lateral jsonb_array_elements(case when jsonb_typeof(s.payload) = 'array' then s.payload else '[]'::jsonb end) member(value)
  where s.tenant_id = p_tenant_id and s.store_key = 'roles'
    and member.value->>'id' = p_role_id
    and member.value->'active' is distinct from 'false'::jsonb
  limit 1;
  if jsonb_typeof(v_modules) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'public API role is unavailable';
  end if;
  if exists (
    select 1 from unnest(p_scopes) scope
    where not (v_modules ? case split_part(scope, ':', 1)
      when 'clients' then 'Leads & CRM'
      when 'requirements' then 'Requirements'
      when 'candidates' then 'Candidates'
      when 'submissions' then 'Candidates'
      when 'interviews' then 'Interviews'
      when 'placements' then 'Placements'
      when 'invoices' then 'Invoices'
      when 'collections' then 'Collections'
      when 'agreements' then 'Agreements'
      when 'recruiters' then 'Recruiters'
      when 'vendors' then 'Vendors'
      else ''
    end)
  ) then
    raise exception using errcode = '42501', message = 'API key role does not grant all requested modules';
  end if;

  insert into public.recruitos_public_api_keys (
    id, tenant_id, credential_type, environment, name, key_prefix, secret_hash,
    scopes, role_id, rate_limit_per_minute, expires_at, created_by
  ) values (
    p_key_id, p_tenant_id, 'api_key', p_environment, trim(p_name), p_key_prefix,
    p_secret_hash, p_scopes, p_role_id, p_rate_limit_per_minute, p_expires_at, p_actor_id
  ) returning * into v_row;

  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, p_key_id, 'api_key.created', p_key_id,
    jsonb_build_object('name', v_row.name, 'scopes', v_row.scopes, 'environment', v_row.environment, 'expires_at', v_row.expires_at));

  return jsonb_build_object(
    'id', v_row.id, 'name', v_row.name, 'key_prefix', v_row.key_prefix,
    'scopes', v_row.scopes, 'role_id', v_row.role_id, 'environment', v_row.environment,
    'rate_limit_per_minute', v_row.rate_limit_per_minute, 'expires_at', v_row.expires_at,
    'created_at', v_row.created_at, 'revoked_at', v_row.revoked_at
  );
end;
$function$;

create or replace function public.recruitos_list_public_api_keys(p_tenant_id uuid, p_actor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', k.id, 'name', k.name, 'key_prefix', k.key_prefix, 'credential_type', k.credential_type,
      'scopes', k.scopes, 'role_id', k.role_id, 'environment', k.environment,
      'rate_limit_per_minute', k.rate_limit_per_minute, 'expires_at', k.expires_at,
      'last_used_at', k.last_used_at, 'created_at', k.created_at, 'revoked_at', k.revoked_at,
      'rotated_from_id', k.rotated_from_id
    ) order by k.created_at desc)
    from public.recruitos_public_api_keys k
    where k.tenant_id = p_tenant_id
  ), '[]'::jsonb);
end;
$function$;

create or replace function public.recruitos_rotate_public_api_key(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_old_key_id uuid,
  p_new_key_id uuid,
  p_new_key_prefix text,
  p_new_secret_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_old public.recruitos_public_api_keys%rowtype;
  v_new public.recruitos_public_api_keys%rowtype;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  select * into v_old from public.recruitos_public_api_keys
  where tenant_id = p_tenant_id and id = p_old_key_id and credential_type = 'api_key'
    and revoked_at is null and (expires_at is null or expires_at > now())
  for update;
  if not found then return jsonb_build_object('revoked', false); end if;
  if p_new_key_id is null or p_new_key_prefix is null
    or char_length(p_new_key_prefix) not between 8 and 32
    or p_new_secret_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'rotated API key payload is invalid';
  end if;
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_old_key_id;
  insert into public.recruitos_public_api_keys (
    id, tenant_id, credential_type, environment, name, key_prefix, secret_hash,
    scopes, role_id, rate_limit_per_minute, expires_at, created_by, rotated_from_id
  ) values (
    p_new_key_id, p_tenant_id, v_old.credential_type, v_old.environment, v_old.name,
    p_new_key_prefix, p_new_secret_hash, v_old.scopes, v_old.role_id,
    v_old.rate_limit_per_minute, v_old.expires_at, p_actor_id, v_old.id
  ) returning * into v_new;
  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, p_old_key_id, 'api_key.rotated', p_old_key_id,
    jsonb_build_object('replacement_key_id', p_new_key_id));
  return jsonb_build_object('revoked', true, 'key', jsonb_build_object(
    'id', v_new.id, 'name', v_new.name, 'key_prefix', v_new.key_prefix,
    'scopes', v_new.scopes, 'role_id', v_new.role_id, 'environment', v_new.environment,
    'rate_limit_per_minute', v_new.rate_limit_per_minute, 'expires_at', v_new.expires_at,
    'created_at', v_new.created_at, 'revoked_at', v_new.revoked_at
  ));
end;
$function$;

create or replace function public.recruitos_revoke_public_api_key(p_tenant_id uuid, p_actor_id uuid, p_key_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_changed integer;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null;
  get diagnostics v_changed = row_count;
  if v_changed = 1 then
    insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id)
    values (p_tenant_id, p_actor_id, p_key_id, 'api_key.revoked', p_key_id);
  end if;
  return jsonb_build_object('revoked', v_changed = 1);
end;
$function$;

create or replace function public.recruitos_authenticate_public_api_credential(
  p_key_id uuid,
  p_secret_hash text,
  p_credential_type text,
  p_environment text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_key public.recruitos_public_api_keys%rowtype;
begin
  if p_key_id is null or p_secret_hash !~ '^[0-9a-f]{64}$'
    or p_credential_type not in ('api_key', 'oauth_access_token')
    or p_environment not in ('production', 'preview') then
    return null;
  end if;
  select * into v_key
  from public.recruitos_public_api_keys k
  where k.id = p_key_id
    and k.secret_hash = p_secret_hash
    and k.credential_type = p_credential_type
    and k.environment = p_environment
    and k.revoked_at is null
    and (k.expires_at is null or k.expires_at > now());
  if not found then return null; end if;
  if not exists (select 1 from public.agencies a where a.id = v_key.tenant_id) then return null; end if;
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = v_key.tenant_id and m.user_id = v_key.created_by::text and m.status = 'active') then return null; end if;
  update public.recruitos_public_api_keys set last_used_at = now() where id = v_key.id;
  return jsonb_build_object(
    'tenant_id', v_key.tenant_id, 'key_id', v_key.id, 'scopes', v_key.scopes,
    'role_id', v_key.role_id, 'rate_limit_per_minute', v_key.rate_limit_per_minute,
    'environment', v_key.environment
  );
end;
$function$;

create or replace function public.recruitos_consume_public_api_rate_limit(
  p_tenant_id uuid,
  p_key_id uuid,
  p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_stored_limit integer;
  v_effective_limit integer;
  v_window timestamptz := date_trunc('minute', clock_timestamp());
  v_count integer;
  v_retry integer;
begin
  select rate_limit_per_minute into v_stored_limit
  from public.recruitos_public_api_keys
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null
    and (expires_at is null or expires_at > now());
  if not found then raise exception using errcode = '42501', message = 'active API credential is required'; end if;
  v_effective_limit := least(v_stored_limit, greatest(1, least(coalesce(p_limit, v_stored_limit), 600)));
  insert into public.recruitos_public_api_rate_limits (tenant_id, key_id, window_start, request_count)
  values (p_tenant_id, p_key_id, v_window, 1)
  on conflict (key_id, window_start) do update
    set request_count = public.recruitos_public_api_rate_limits.request_count + 1
  returning request_count into v_count;
  delete from public.recruitos_public_api_rate_limits
  where key_id = p_key_id and window_start < v_window - interval '2 hours';
  v_retry := greatest(1, ceil(extract(epoch from (v_window + interval '1 minute' - clock_timestamp())))::integer);
  return jsonb_build_object(
    'allowed', v_count <= v_effective_limit,
    'remaining', greatest(0, v_effective_limit - v_count),
    'reset_at', v_window + interval '1 minute',
    'retry_after_seconds', v_retry
  );
end;
$function$;

revoke all on function public.recruitos_assert_integration_owner(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.recruitos_list_public_api_keys(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) to service_role;
grant execute on function public.recruitos_list_public_api_keys(uuid, uuid) to service_role;
grant execute on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) to service_role;
grant execute on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) to service_role;
grant execute on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) to service_role;

comment on table public.recruitos_public_api_keys is
  'Tenant-scoped hashed API/OAuth-compatible bearer credentials. Raw credentials are returned once and never stored.';
comment on table public.recruitos_public_api_rate_limits is
  'Atomic per-credential minute buckets for versioned public API requests.';
comment on table public.recruitos_integration_audit_events is
  'Append-only metadata-only audit trail for API credential, webhook subscription and delivery lifecycle.';
 then
    raise exception using errcode = '22023', message = 'rotated API key payload is invalid';
  end if;
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_old_key_id;
  insert into public.recruitos_public_api_keys (
    id, tenant_id, credential_type, environment, name, key_prefix, secret_hash,
    scopes, role_id, rate_limit_per_minute, expires_at, created_by, rotated_from_id
  ) values (
    p_new_key_id, p_tenant_id, v_old.credential_type, v_old.environment, v_old.name,
    p_new_key_prefix, p_new_secret_hash, v_old.scopes, v_old.role_id,
    v_old.rate_limit_per_minute, v_old.expires_at, p_actor_id, v_old.id
  ) returning * into v_new;
  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, p_old_key_id, 'api_key.rotated', p_old_key_id,
    jsonb_build_object('replacement_key_id', p_new_key_id));
  return jsonb_build_object('revoked', true, 'key', jsonb_build_object(
    'id', v_new.id, 'name', v_new.name, 'key_prefix', v_new.key_prefix,
    'scopes', v_new.scopes, 'role_id', v_new.role_id, 'environment', v_new.environment,
    'rate_limit_per_minute', v_new.rate_limit_per_minute, 'expires_at', v_new.expires_at,
    'created_at', v_new.created_at, 'revoked_at', v_new.revoked_at
  ));
end;
$function$;

create or replace function public.recruitos_revoke_public_api_key(p_tenant_id uuid, p_actor_id uuid, p_key_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_changed integer;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null;
  get diagnostics v_changed = row_count;
  if v_changed = 1 then
    insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id)
    values (p_tenant_id, p_actor_id, p_key_id, 'api_key.revoked', p_key_id);
  end if;
  return jsonb_build_object('revoked', v_changed = 1);
end;
$function$;

create or replace function public.recruitos_authenticate_public_api_credential(
  p_key_id uuid,
  p_secret_hash text,
  p_credential_type text,
  p_environment text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_key public.recruitos_public_api_keys%rowtype;
begin
  if p_key_id is null or p_secret_hash !~ '^[0-9a-f]{64}$'
    or p_credential_type not in ('api_key', 'oauth_access_token')
    or p_environment not in ('production', 'preview') then
    return null;
  end if;
  select * into v_key
  from public.recruitos_public_api_keys k
  where k.id = p_key_id
    and k.secret_hash = p_secret_hash
    and k.credential_type = p_credential_type
    and k.environment = p_environment
    and k.revoked_at is null
    and (k.expires_at is null or k.expires_at > now());
  if not found then return null; end if;
  if not exists (select 1 from public.agencies a where a.id = v_key.tenant_id) then return null; end if;
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = v_key.tenant_id and m.user_id = v_key.created_by::text and m.status = 'active') then return null; end if;
  update public.recruitos_public_api_keys set last_used_at = now() where id = v_key.id;
  return jsonb_build_object(
    'tenant_id', v_key.tenant_id, 'key_id', v_key.id, 'scopes', v_key.scopes,
    'role_id', v_key.role_id, 'rate_limit_per_minute', v_key.rate_limit_per_minute,
    'environment', v_key.environment
  );
end;
$function$;

create or replace function public.recruitos_consume_public_api_rate_limit(
  p_tenant_id uuid,
  p_key_id uuid,
  p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_stored_limit integer;
  v_effective_limit integer;
  v_window timestamptz := date_trunc('minute', clock_timestamp());
  v_count integer;
  v_retry integer;
begin
  select rate_limit_per_minute into v_stored_limit
  from public.recruitos_public_api_keys
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null
    and (expires_at is null or expires_at > now());
  if not found then raise exception using errcode = '42501', message = 'active API credential is required'; end if;
  v_effective_limit := least(v_stored_limit, greatest(1, least(coalesce(p_limit, v_stored_limit), 600)));
  insert into public.recruitos_public_api_rate_limits (tenant_id, key_id, window_start, request_count)
  values (p_tenant_id, p_key_id, v_window, 1)
  on conflict (key_id, window_start) do update
    set request_count = public.recruitos_public_api_rate_limits.request_count + 1
  returning request_count into v_count;
  delete from public.recruitos_public_api_rate_limits
  where key_id = p_key_id and window_start < v_window - interval '2 hours';
  v_retry := greatest(1, ceil(extract(epoch from (v_window + interval '1 minute' - clock_timestamp())))::integer);
  return jsonb_build_object(
    'allowed', v_count <= v_effective_limit,
    'remaining', greatest(0, v_effective_limit - v_count),
    'reset_at', v_window + interval '1 minute',
    'retry_after_seconds', v_retry
  );
end;
$function$;

revoke all on function public.recruitos_assert_integration_owner(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.recruitos_list_public_api_keys(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) to service_role;
grant execute on function public.recruitos_list_public_api_keys(uuid, uuid) to service_role;
grant execute on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) to service_role;
grant execute on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) to service_role;
grant execute on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) to service_role;

comment on table public.recruitos_public_api_keys is
  'Tenant-scoped hashed API/OAuth-compatible bearer credentials. Raw credentials are returned once and never stored.';
comment on table public.recruitos_public_api_rate_limits is
  'Atomic per-credential minute buckets for versioned public API requests.';
comment on table public.recruitos_integration_audit_events is
  'Append-only metadata-only audit trail for API credential, webhook subscription and delivery lifecycle.';

    or p_role_id is null or char_length(p_role_id) not between 1 and 128
    or p_environment not in ('production', 'preview')
    or p_rate_limit_per_minute not between 1 and 600
    or coalesce(cardinality(p_scopes), 0) not between 1 and 20
    or exists (select 1 from unnest(p_scopes) scope where scope <> all(v_allowed_scopes))
    or (select count(distinct scope) from unnest(p_scopes) scope) <> cardinality(p_scopes)
    or ('candidates:pii:read' = any(p_scopes) and not ('candidates:read' = any(p_scopes)))
    or (p_expires_at is not null and (p_expires_at <= now() or p_expires_at > now() + interval '365 days')) then
    raise exception using errcode = '22023', message = 'public API key payload is invalid';
  end if;

  select member.value->'modules' into v_modules
  from public.workspace_stores s
  cross join lateral jsonb_array_elements(case when jsonb_typeof(s.payload) = 'array' then s.payload else '[]'::jsonb end) member(value)
  where s.tenant_id = p_tenant_id and s.store_key = 'roles'
    and member.value->>'id' = p_role_id
    and member.value->'active' is distinct from 'false'::jsonb
  limit 1;
  if jsonb_typeof(v_modules) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'public API role is unavailable';
  end if;
  if exists (
    select 1 from unnest(p_scopes) scope
    where not (v_modules ? case split_part(scope, ':', 1)
      when 'clients' then 'Leads & CRM'
      when 'requirements' then 'Requirements'
      when 'candidates' then 'Candidates'
      when 'submissions' then 'Candidates'
      when 'interviews' then 'Interviews'
      when 'placements' then 'Placements'
      when 'invoices' then 'Invoices'
      when 'collections' then 'Collections'
      when 'agreements' then 'Agreements'
      when 'recruiters' then 'Recruiters'
      when 'vendors' then 'Vendors'
      else ''
    end)
  ) then
    raise exception using errcode = '42501', message = 'API key role does not grant all requested modules';
  end if;

  insert into public.recruitos_public_api_keys (
    id, tenant_id, credential_type, environment, name, key_prefix, secret_hash,
    scopes, role_id, rate_limit_per_minute, expires_at, created_by
  ) values (
    p_key_id, p_tenant_id, 'api_key', p_environment, trim(p_name), p_key_prefix,
    p_secret_hash, p_scopes, p_role_id, p_rate_limit_per_minute, p_expires_at, p_actor_id
  ) returning * into v_row;

  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, p_key_id, 'api_key.created', p_key_id,
    jsonb_build_object('name', v_row.name, 'scopes', v_row.scopes, 'environment', v_row.environment, 'expires_at', v_row.expires_at));

  return jsonb_build_object(
    'id', v_row.id, 'name', v_row.name, 'key_prefix', v_row.key_prefix,
    'scopes', v_row.scopes, 'role_id', v_row.role_id, 'environment', v_row.environment,
    'rate_limit_per_minute', v_row.rate_limit_per_minute, 'expires_at', v_row.expires_at,
    'created_at', v_row.created_at, 'revoked_at', v_row.revoked_at
  );
end;
$function$;

create or replace function public.recruitos_list_public_api_keys(p_tenant_id uuid, p_actor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', k.id, 'name', k.name, 'key_prefix', k.key_prefix, 'credential_type', k.credential_type,
      'scopes', k.scopes, 'role_id', k.role_id, 'environment', k.environment,
      'rate_limit_per_minute', k.rate_limit_per_minute, 'expires_at', k.expires_at,
      'last_used_at', k.last_used_at, 'created_at', k.created_at, 'revoked_at', k.revoked_at,
      'rotated_from_id', k.rotated_from_id
    ) order by k.created_at desc)
    from public.recruitos_public_api_keys k
    where k.tenant_id = p_tenant_id
  ), '[]'::jsonb);
end;
$function$;

create or replace function public.recruitos_rotate_public_api_key(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_old_key_id uuid,
  p_new_key_id uuid,
  p_new_key_prefix text,
  p_new_secret_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_old public.recruitos_public_api_keys%rowtype;
  v_new public.recruitos_public_api_keys%rowtype;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  select * into v_old from public.recruitos_public_api_keys
  where tenant_id = p_tenant_id and id = p_old_key_id and credential_type = 'api_key'
    and revoked_at is null and (expires_at is null or expires_at > now())
  for update;
  if not found then return jsonb_build_object('revoked', false); end if;
  if p_new_key_id is null or p_new_key_prefix is null
    or char_length(p_new_key_prefix) not between 8 and 32
    or p_new_secret_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'rotated API key payload is invalid';
  end if;
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_old_key_id;
  insert into public.recruitos_public_api_keys (
    id, tenant_id, credential_type, environment, name, key_prefix, secret_hash,
    scopes, role_id, rate_limit_per_minute, expires_at, created_by, rotated_from_id
  ) values (
    p_new_key_id, p_tenant_id, v_old.credential_type, v_old.environment, v_old.name,
    p_new_key_prefix, p_new_secret_hash, v_old.scopes, v_old.role_id,
    v_old.rate_limit_per_minute, v_old.expires_at, p_actor_id, v_old.id
  ) returning * into v_new;
  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, p_old_key_id, 'api_key.rotated', p_old_key_id,
    jsonb_build_object('replacement_key_id', p_new_key_id));
  return jsonb_build_object('revoked', true, 'key', jsonb_build_object(
    'id', v_new.id, 'name', v_new.name, 'key_prefix', v_new.key_prefix,
    'scopes', v_new.scopes, 'role_id', v_new.role_id, 'environment', v_new.environment,
    'rate_limit_per_minute', v_new.rate_limit_per_minute, 'expires_at', v_new.expires_at,
    'created_at', v_new.created_at, 'revoked_at', v_new.revoked_at
  ));
end;
$function$;

create or replace function public.recruitos_revoke_public_api_key(p_tenant_id uuid, p_actor_id uuid, p_key_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_changed integer;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null;
  get diagnostics v_changed = row_count;
  if v_changed = 1 then
    insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id)
    values (p_tenant_id, p_actor_id, p_key_id, 'api_key.revoked', p_key_id);
  end if;
  return jsonb_build_object('revoked', v_changed = 1);
end;
$function$;

create or replace function public.recruitos_authenticate_public_api_credential(
  p_key_id uuid,
  p_secret_hash text,
  p_credential_type text,
  p_environment text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_key public.recruitos_public_api_keys%rowtype;
begin
  if p_key_id is null or p_secret_hash !~ '^[0-9a-f]{64}$'
    or p_credential_type not in ('api_key', 'oauth_access_token')
    or p_environment not in ('production', 'preview') then
    return null;
  end if;
  select * into v_key
  from public.recruitos_public_api_keys k
  where k.id = p_key_id
    and k.secret_hash = p_secret_hash
    and k.credential_type = p_credential_type
    and k.environment = p_environment
    and k.revoked_at is null
    and (k.expires_at is null or k.expires_at > now());
  if not found then return null; end if;
  if not exists (select 1 from public.agencies a where a.id = v_key.tenant_id) then return null; end if;
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = v_key.tenant_id and m.user_id = v_key.created_by::text and m.status = 'active') then return null; end if;
  update public.recruitos_public_api_keys set last_used_at = now() where id = v_key.id;
  return jsonb_build_object(
    'tenant_id', v_key.tenant_id, 'key_id', v_key.id, 'scopes', v_key.scopes,
    'role_id', v_key.role_id, 'rate_limit_per_minute', v_key.rate_limit_per_minute,
    'environment', v_key.environment
  );
end;
$function$;

create or replace function public.recruitos_consume_public_api_rate_limit(
  p_tenant_id uuid,
  p_key_id uuid,
  p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_stored_limit integer;
  v_effective_limit integer;
  v_window timestamptz := date_trunc('minute', clock_timestamp());
  v_count integer;
  v_retry integer;
begin
  select rate_limit_per_minute into v_stored_limit
  from public.recruitos_public_api_keys
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null
    and (expires_at is null or expires_at > now());
  if not found then raise exception using errcode = '42501', message = 'active API credential is required'; end if;
  v_effective_limit := least(v_stored_limit, greatest(1, least(coalesce(p_limit, v_stored_limit), 600)));
  insert into public.recruitos_public_api_rate_limits (tenant_id, key_id, window_start, request_count)
  values (p_tenant_id, p_key_id, v_window, 1)
  on conflict (key_id, window_start) do update
    set request_count = public.recruitos_public_api_rate_limits.request_count + 1
  returning request_count into v_count;
  delete from public.recruitos_public_api_rate_limits
  where key_id = p_key_id and window_start < v_window - interval '2 hours';
  v_retry := greatest(1, ceil(extract(epoch from (v_window + interval '1 minute' - clock_timestamp())))::integer);
  return jsonb_build_object(
    'allowed', v_count <= v_effective_limit,
    'remaining', greatest(0, v_effective_limit - v_count),
    'reset_at', v_window + interval '1 minute',
    'retry_after_seconds', v_retry
  );
end;
$function$;

revoke all on function public.recruitos_assert_integration_owner(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.recruitos_list_public_api_keys(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) to service_role;
grant execute on function public.recruitos_list_public_api_keys(uuid, uuid) to service_role;
grant execute on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) to service_role;
grant execute on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) to service_role;
grant execute on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) to service_role;

comment on table public.recruitos_public_api_keys is
  'Tenant-scoped hashed API/OAuth-compatible bearer credentials. Raw credentials are returned once and never stored.';
comment on table public.recruitos_public_api_rate_limits is
  'Atomic per-credential minute buckets for versioned public API requests.';
comment on table public.recruitos_integration_audit_events is
  'Append-only metadata-only audit trail for API credential, webhook subscription and delivery lifecycle.';
 then
    raise exception using errcode = '22023', message = 'rotated API key payload is invalid';
  end if;
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_old_key_id;
  insert into public.recruitos_public_api_keys (
    id, tenant_id, credential_type, environment, name, key_prefix, secret_hash,
    scopes, role_id, rate_limit_per_minute, expires_at, created_by, rotated_from_id
  ) values (
    p_new_key_id, p_tenant_id, v_old.credential_type, v_old.environment, v_old.name,
    p_new_key_prefix, p_new_secret_hash, v_old.scopes, v_old.role_id,
    v_old.rate_limit_per_minute, v_old.expires_at, p_actor_id, v_old.id
  ) returning * into v_new;
  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, p_old_key_id, 'api_key.rotated', p_old_key_id,
    jsonb_build_object('replacement_key_id', p_new_key_id));
  return jsonb_build_object('revoked', true, 'key', jsonb_build_object(
    'id', v_new.id, 'name', v_new.name, 'key_prefix', v_new.key_prefix,
    'scopes', v_new.scopes, 'role_id', v_new.role_id, 'environment', v_new.environment,
    'rate_limit_per_minute', v_new.rate_limit_per_minute, 'expires_at', v_new.expires_at,
    'created_at', v_new.created_at, 'revoked_at', v_new.revoked_at
  ));
end;
$function$;

create or replace function public.recruitos_revoke_public_api_key(p_tenant_id uuid, p_actor_id uuid, p_key_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_changed integer;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null;
  get diagnostics v_changed = row_count;
  if v_changed = 1 then
    insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id)
    values (p_tenant_id, p_actor_id, p_key_id, 'api_key.revoked', p_key_id);
  end if;
  return jsonb_build_object('revoked', v_changed = 1);
end;
$function$;

create or replace function public.recruitos_authenticate_public_api_credential(
  p_key_id uuid,
  p_secret_hash text,
  p_credential_type text,
  p_environment text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_key public.recruitos_public_api_keys%rowtype;
begin
  if p_key_id is null or p_secret_hash !~ '^[0-9a-f]{64}$'
    or p_credential_type not in ('api_key', 'oauth_access_token')
    or p_environment not in ('production', 'preview') then
    return null;
  end if;
  select * into v_key
  from public.recruitos_public_api_keys k
  where k.id = p_key_id
    and k.secret_hash = p_secret_hash
    and k.credential_type = p_credential_type
    and k.environment = p_environment
    and k.revoked_at is null
    and (k.expires_at is null or k.expires_at > now());
  if not found then return null; end if;
  if not exists (select 1 from public.agencies a where a.id = v_key.tenant_id) then return null; end if;
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = v_key.tenant_id and m.user_id = v_key.created_by::text and m.status = 'active') then return null; end if;
  update public.recruitos_public_api_keys set last_used_at = now() where id = v_key.id;
  return jsonb_build_object(
    'tenant_id', v_key.tenant_id, 'key_id', v_key.id, 'scopes', v_key.scopes,
    'role_id', v_key.role_id, 'rate_limit_per_minute', v_key.rate_limit_per_minute,
    'environment', v_key.environment
  );
end;
$function$;

create or replace function public.recruitos_consume_public_api_rate_limit(
  p_tenant_id uuid,
  p_key_id uuid,
  p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_stored_limit integer;
  v_effective_limit integer;
  v_window timestamptz := date_trunc('minute', clock_timestamp());
  v_count integer;
  v_retry integer;
begin
  select rate_limit_per_minute into v_stored_limit
  from public.recruitos_public_api_keys
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null
    and (expires_at is null or expires_at > now());
  if not found then raise exception using errcode = '42501', message = 'active API credential is required'; end if;
  v_effective_limit := least(v_stored_limit, greatest(1, least(coalesce(p_limit, v_stored_limit), 600)));
  insert into public.recruitos_public_api_rate_limits (tenant_id, key_id, window_start, request_count)
  values (p_tenant_id, p_key_id, v_window, 1)
  on conflict (key_id, window_start) do update
    set request_count = public.recruitos_public_api_rate_limits.request_count + 1
  returning request_count into v_count;
  delete from public.recruitos_public_api_rate_limits
  where key_id = p_key_id and window_start < v_window - interval '2 hours';
  v_retry := greatest(1, ceil(extract(epoch from (v_window + interval '1 minute' - clock_timestamp())))::integer);
  return jsonb_build_object(
    'allowed', v_count <= v_effective_limit,
    'remaining', greatest(0, v_effective_limit - v_count),
    'reset_at', v_window + interval '1 minute',
    'retry_after_seconds', v_retry
  );
end;
$function$;

revoke all on function public.recruitos_assert_integration_owner(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.recruitos_list_public_api_keys(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) to service_role;
grant execute on function public.recruitos_list_public_api_keys(uuid, uuid) to service_role;
grant execute on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) to service_role;
grant execute on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) to service_role;
grant execute on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) to service_role;

comment on table public.recruitos_public_api_keys is
  'Tenant-scoped hashed API/OAuth-compatible bearer credentials. Raw credentials are returned once and never stored.';
comment on table public.recruitos_public_api_rate_limits is
  'Atomic per-credential minute buckets for versioned public API requests.';
comment on table public.recruitos_integration_audit_events is
  'Append-only metadata-only audit trail for API credential, webhook subscription and delivery lifecycle.';

    or p_role_id is null or char_length(p_role_id) not between 1 and 128
    or p_environment not in ('production', 'preview')
    or p_rate_limit_per_minute not between 1 and 600
    or coalesce(cardinality(p_scopes), 0) not between 1 and 20
    or exists (select 1 from unnest(p_scopes) scope where scope <> all(v_allowed_scopes))
    or (select count(distinct scope) from unnest(p_scopes) scope) <> cardinality(p_scopes)
    or ('candidates:pii:read' = any(p_scopes) and not ('candidates:read' = any(p_scopes)))
    or (p_expires_at is not null and (p_expires_at <= now() or p_expires_at > now() + interval '365 days')) then
    raise exception using errcode = '22023', message = 'public API key payload is invalid';
  end if;

  select member.value->'modules' into v_modules
  from public.workspace_stores s
  cross join lateral jsonb_array_elements(case when jsonb_typeof(s.payload) = 'array' then s.payload else '[]'::jsonb end) member(value)
  where s.tenant_id = p_tenant_id and s.store_key = 'roles'
    and member.value->>'id' = p_role_id
    and member.value->'active' is distinct from 'false'::jsonb
  limit 1;
  if jsonb_typeof(v_modules) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'public API role is unavailable';
  end if;
  if exists (
    select 1 from unnest(p_scopes) scope
    where not (v_modules ? case split_part(scope, ':', 1)
      when 'clients' then 'Leads & CRM'
      when 'requirements' then 'Requirements'
      when 'candidates' then 'Candidates'
      when 'submissions' then 'Candidates'
      when 'interviews' then 'Interviews'
      when 'placements' then 'Placements'
      when 'invoices' then 'Invoices'
      when 'collections' then 'Collections'
      when 'agreements' then 'Agreements'
      when 'recruiters' then 'Recruiters'
      when 'vendors' then 'Vendors'
      else ''
    end)
  ) then
    raise exception using errcode = '42501', message = 'API key role does not grant all requested modules';
  end if;

  insert into public.recruitos_public_api_keys (
    id, tenant_id, credential_type, environment, name, key_prefix, secret_hash,
    scopes, role_id, rate_limit_per_minute, expires_at, created_by
  ) values (
    p_key_id, p_tenant_id, 'api_key', p_environment, trim(p_name), p_key_prefix,
    p_secret_hash, p_scopes, p_role_id, p_rate_limit_per_minute, p_expires_at, p_actor_id
  ) returning * into v_row;

  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, p_key_id, 'api_key.created', p_key_id,
    jsonb_build_object('name', v_row.name, 'scopes', v_row.scopes, 'environment', v_row.environment, 'expires_at', v_row.expires_at));

  return jsonb_build_object(
    'id', v_row.id, 'name', v_row.name, 'key_prefix', v_row.key_prefix,
    'scopes', v_row.scopes, 'role_id', v_row.role_id, 'environment', v_row.environment,
    'rate_limit_per_minute', v_row.rate_limit_per_minute, 'expires_at', v_row.expires_at,
    'created_at', v_row.created_at, 'revoked_at', v_row.revoked_at
  );
end;
$function$;

create or replace function public.recruitos_list_public_api_keys(p_tenant_id uuid, p_actor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', k.id, 'name', k.name, 'key_prefix', k.key_prefix, 'credential_type', k.credential_type,
      'scopes', k.scopes, 'role_id', k.role_id, 'environment', k.environment,
      'rate_limit_per_minute', k.rate_limit_per_minute, 'expires_at', k.expires_at,
      'last_used_at', k.last_used_at, 'created_at', k.created_at, 'revoked_at', k.revoked_at,
      'rotated_from_id', k.rotated_from_id
    ) order by k.created_at desc)
    from public.recruitos_public_api_keys k
    where k.tenant_id = p_tenant_id
  ), '[]'::jsonb);
end;
$function$;

create or replace function public.recruitos_rotate_public_api_key(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_old_key_id uuid,
  p_new_key_id uuid,
  p_new_key_prefix text,
  p_new_secret_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_old public.recruitos_public_api_keys%rowtype;
  v_new public.recruitos_public_api_keys%rowtype;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  select * into v_old from public.recruitos_public_api_keys
  where tenant_id = p_tenant_id and id = p_old_key_id and credential_type = 'api_key'
    and revoked_at is null and (expires_at is null or expires_at > now())
  for update;
  if not found then return jsonb_build_object('revoked', false); end if;
  if p_new_key_id is null or p_new_key_prefix is null
    or char_length(p_new_key_prefix) not between 8 and 32
    or p_new_secret_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'rotated API key payload is invalid';
  end if;
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_old_key_id;
  insert into public.recruitos_public_api_keys (
    id, tenant_id, credential_type, environment, name, key_prefix, secret_hash,
    scopes, role_id, rate_limit_per_minute, expires_at, created_by, rotated_from_id
  ) values (
    p_new_key_id, p_tenant_id, v_old.credential_type, v_old.environment, v_old.name,
    p_new_key_prefix, p_new_secret_hash, v_old.scopes, v_old.role_id,
    v_old.rate_limit_per_minute, v_old.expires_at, p_actor_id, v_old.id
  ) returning * into v_new;
  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, p_old_key_id, 'api_key.rotated', p_old_key_id,
    jsonb_build_object('replacement_key_id', p_new_key_id));
  return jsonb_build_object('revoked', true, 'key', jsonb_build_object(
    'id', v_new.id, 'name', v_new.name, 'key_prefix', v_new.key_prefix,
    'scopes', v_new.scopes, 'role_id', v_new.role_id, 'environment', v_new.environment,
    'rate_limit_per_minute', v_new.rate_limit_per_minute, 'expires_at', v_new.expires_at,
    'created_at', v_new.created_at, 'revoked_at', v_new.revoked_at
  ));
end;
$function$;

create or replace function public.recruitos_revoke_public_api_key(p_tenant_id uuid, p_actor_id uuid, p_key_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_changed integer;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null;
  get diagnostics v_changed = row_count;
  if v_changed = 1 then
    insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id)
    values (p_tenant_id, p_actor_id, p_key_id, 'api_key.revoked', p_key_id);
  end if;
  return jsonb_build_object('revoked', v_changed = 1);
end;
$function$;

create or replace function public.recruitos_authenticate_public_api_credential(
  p_key_id uuid,
  p_secret_hash text,
  p_credential_type text,
  p_environment text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_key public.recruitos_public_api_keys%rowtype;
begin
  if p_key_id is null or p_secret_hash !~ '^[0-9a-f]{64}$'
    or p_credential_type not in ('api_key', 'oauth_access_token')
    or p_environment not in ('production', 'preview') then
    return null;
  end if;
  select * into v_key
  from public.recruitos_public_api_keys k
  where k.id = p_key_id
    and k.secret_hash = p_secret_hash
    and k.credential_type = p_credential_type
    and k.environment = p_environment
    and k.revoked_at is null
    and (k.expires_at is null or k.expires_at > now());
  if not found then return null; end if;
  if not exists (select 1 from public.agencies a where a.id = v_key.tenant_id) then return null; end if;
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = v_key.tenant_id and m.user_id = v_key.created_by::text and m.status = 'active') then return null; end if;
  update public.recruitos_public_api_keys set last_used_at = now() where id = v_key.id;
  return jsonb_build_object(
    'tenant_id', v_key.tenant_id, 'key_id', v_key.id, 'scopes', v_key.scopes,
    'role_id', v_key.role_id, 'rate_limit_per_minute', v_key.rate_limit_per_minute,
    'environment', v_key.environment
  );
end;
$function$;

create or replace function public.recruitos_consume_public_api_rate_limit(
  p_tenant_id uuid,
  p_key_id uuid,
  p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_stored_limit integer;
  v_effective_limit integer;
  v_window timestamptz := date_trunc('minute', clock_timestamp());
  v_count integer;
  v_retry integer;
begin
  select rate_limit_per_minute into v_stored_limit
  from public.recruitos_public_api_keys
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null
    and (expires_at is null or expires_at > now());
  if not found then raise exception using errcode = '42501', message = 'active API credential is required'; end if;
  v_effective_limit := least(v_stored_limit, greatest(1, least(coalesce(p_limit, v_stored_limit), 600)));
  insert into public.recruitos_public_api_rate_limits (tenant_id, key_id, window_start, request_count)
  values (p_tenant_id, p_key_id, v_window, 1)
  on conflict (key_id, window_start) do update
    set request_count = public.recruitos_public_api_rate_limits.request_count + 1
  returning request_count into v_count;
  delete from public.recruitos_public_api_rate_limits
  where key_id = p_key_id and window_start < v_window - interval '2 hours';
  v_retry := greatest(1, ceil(extract(epoch from (v_window + interval '1 minute' - clock_timestamp())))::integer);
  return jsonb_build_object(
    'allowed', v_count <= v_effective_limit,
    'remaining', greatest(0, v_effective_limit - v_count),
    'reset_at', v_window + interval '1 minute',
    'retry_after_seconds', v_retry
  );
end;
$function$;

revoke all on function public.recruitos_assert_integration_owner(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.recruitos_list_public_api_keys(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) to service_role;
grant execute on function public.recruitos_list_public_api_keys(uuid, uuid) to service_role;
grant execute on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) to service_role;
grant execute on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) to service_role;
grant execute on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) to service_role;

comment on table public.recruitos_public_api_keys is
  'Tenant-scoped hashed API/OAuth-compatible bearer credentials. Raw credentials are returned once and never stored.';
comment on table public.recruitos_public_api_rate_limits is
  'Atomic per-credential minute buckets for versioned public API requests.';
comment on table public.recruitos_integration_audit_events is
  'Append-only metadata-only audit trail for API credential, webhook subscription and delivery lifecycle.';
 then
    raise exception using errcode = '22023', message = 'rotated API key payload is invalid';
  end if;
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_old_key_id;
  insert into public.recruitos_public_api_keys (
    id, tenant_id, credential_type, environment, name, key_prefix, secret_hash,
    scopes, role_id, rate_limit_per_minute, expires_at, created_by, rotated_from_id
  ) values (
    p_new_key_id, p_tenant_id, v_old.credential_type, v_old.environment, v_old.name,
    p_new_key_prefix, p_new_secret_hash, v_old.scopes, v_old.role_id,
    v_old.rate_limit_per_minute, v_old.expires_at, p_actor_id, v_old.id
  ) returning * into v_new;
  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, p_old_key_id, 'api_key.rotated', p_old_key_id,
    jsonb_build_object('replacement_key_id', p_new_key_id));
  return jsonb_build_object('revoked', true, 'key', jsonb_build_object(
    'id', v_new.id, 'name', v_new.name, 'key_prefix', v_new.key_prefix,
    'scopes', v_new.scopes, 'role_id', v_new.role_id, 'environment', v_new.environment,
    'rate_limit_per_minute', v_new.rate_limit_per_minute, 'expires_at', v_new.expires_at,
    'created_at', v_new.created_at, 'revoked_at', v_new.revoked_at
  ));
end;
$function$;

create or replace function public.recruitos_revoke_public_api_key(p_tenant_id uuid, p_actor_id uuid, p_key_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_changed integer;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null;
  get diagnostics v_changed = row_count;
  if v_changed = 1 then
    insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id)
    values (p_tenant_id, p_actor_id, p_key_id, 'api_key.revoked', p_key_id);
  end if;
  return jsonb_build_object('revoked', v_changed = 1);
end;
$function$;

create or replace function public.recruitos_authenticate_public_api_credential(
  p_key_id uuid,
  p_secret_hash text,
  p_credential_type text,
  p_environment text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_key public.recruitos_public_api_keys%rowtype;
begin
  if p_key_id is null or p_secret_hash !~ '^[0-9a-f]{64}$'
    or p_credential_type not in ('api_key', 'oauth_access_token')
    or p_environment not in ('production', 'preview') then
    return null;
  end if;
  select * into v_key
  from public.recruitos_public_api_keys k
  where k.id = p_key_id
    and k.secret_hash = p_secret_hash
    and k.credential_type = p_credential_type
    and k.environment = p_environment
    and k.revoked_at is null
    and (k.expires_at is null or k.expires_at > now());
  if not found then return null; end if;
  if not exists (select 1 from public.agencies a where a.id = v_key.tenant_id) then return null; end if;
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = v_key.tenant_id and m.user_id = v_key.created_by::text and m.status = 'active') then return null; end if;
  update public.recruitos_public_api_keys set last_used_at = now() where id = v_key.id;
  return jsonb_build_object(
    'tenant_id', v_key.tenant_id, 'key_id', v_key.id, 'scopes', v_key.scopes,
    'role_id', v_key.role_id, 'rate_limit_per_minute', v_key.rate_limit_per_minute,
    'environment', v_key.environment
  );
end;
$function$;

create or replace function public.recruitos_consume_public_api_rate_limit(
  p_tenant_id uuid,
  p_key_id uuid,
  p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_stored_limit integer;
  v_effective_limit integer;
  v_window timestamptz := date_trunc('minute', clock_timestamp());
  v_count integer;
  v_retry integer;
begin
  select rate_limit_per_minute into v_stored_limit
  from public.recruitos_public_api_keys
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null
    and (expires_at is null or expires_at > now());
  if not found then raise exception using errcode = '42501', message = 'active API credential is required'; end if;
  v_effective_limit := least(v_stored_limit, greatest(1, least(coalesce(p_limit, v_stored_limit), 600)));
  insert into public.recruitos_public_api_rate_limits (tenant_id, key_id, window_start, request_count)
  values (p_tenant_id, p_key_id, v_window, 1)
  on conflict (key_id, window_start) do update
    set request_count = public.recruitos_public_api_rate_limits.request_count + 1
  returning request_count into v_count;
  delete from public.recruitos_public_api_rate_limits
  where key_id = p_key_id and window_start < v_window - interval '2 hours';
  v_retry := greatest(1, ceil(extract(epoch from (v_window + interval '1 minute' - clock_timestamp())))::integer);
  return jsonb_build_object(
    'allowed', v_count <= v_effective_limit,
    'remaining', greatest(0, v_effective_limit - v_count),
    'reset_at', v_window + interval '1 minute',
    'retry_after_seconds', v_retry
  );
end;
$function$;

revoke all on function public.recruitos_assert_integration_owner(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.recruitos_list_public_api_keys(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) to service_role;
grant execute on function public.recruitos_list_public_api_keys(uuid, uuid) to service_role;
grant execute on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) to service_role;
grant execute on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) to service_role;
grant execute on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) to service_role;

comment on table public.recruitos_public_api_keys is
  'Tenant-scoped hashed API/OAuth-compatible bearer credentials. Raw credentials are returned once and never stored.';
comment on table public.recruitos_public_api_rate_limits is
  'Atomic per-credential minute buckets for versioned public API requests.';
comment on table public.recruitos_integration_audit_events is
  'Append-only metadata-only audit trail for API credential, webhook subscription and delivery lifecycle.';

    or p_role_id is null or char_length(p_role_id) not between 1 and 128
    or p_environment not in ('production', 'preview')
    or p_rate_limit_per_minute not between 1 and 600
    or coalesce(cardinality(p_scopes), 0) not between 1 and 20
    or exists (select 1 from unnest(p_scopes) scope where scope <> all(v_allowed_scopes))
    or (select count(distinct scope) from unnest(p_scopes) scope) <> cardinality(p_scopes)
    or ('candidates:pii:read' = any(p_scopes) and not ('candidates:read' = any(p_scopes)))
    or (p_expires_at is not null and (p_expires_at <= now() or p_expires_at > now() + interval '365 days')) then
    raise exception using errcode = '22023', message = 'public API key payload is invalid';
  end if;

  select member.value->'modules' into v_modules
  from public.workspace_stores s
  cross join lateral jsonb_array_elements(case when jsonb_typeof(s.payload) = 'array' then s.payload else '[]'::jsonb end) member(value)
  where s.tenant_id = p_tenant_id and s.store_key = 'roles'
    and member.value->>'id' = p_role_id
    and member.value->'active' is distinct from 'false'::jsonb
  limit 1;
  if jsonb_typeof(v_modules) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'public API role is unavailable';
  end if;
  if exists (
    select 1 from unnest(p_scopes) scope
    where not (v_modules ? case split_part(scope, ':', 1)
      when 'clients' then 'Leads & CRM'
      when 'requirements' then 'Requirements'
      when 'candidates' then 'Candidates'
      when 'submissions' then 'Candidates'
      when 'interviews' then 'Interviews'
      when 'placements' then 'Placements'
      when 'invoices' then 'Invoices'
      when 'collections' then 'Collections'
      when 'agreements' then 'Agreements'
      when 'recruiters' then 'Recruiters'
      when 'vendors' then 'Vendors'
      else ''
    end)
  ) then
    raise exception using errcode = '42501', message = 'API key role does not grant all requested modules';
  end if;

  insert into public.recruitos_public_api_keys (
    id, tenant_id, credential_type, environment, name, key_prefix, secret_hash,
    scopes, role_id, rate_limit_per_minute, expires_at, created_by
  ) values (
    p_key_id, p_tenant_id, 'api_key', p_environment, trim(p_name), p_key_prefix,
    p_secret_hash, p_scopes, p_role_id, p_rate_limit_per_minute, p_expires_at, p_actor_id
  ) returning * into v_row;

  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, p_key_id, 'api_key.created', p_key_id,
    jsonb_build_object('name', v_row.name, 'scopes', v_row.scopes, 'environment', v_row.environment, 'expires_at', v_row.expires_at));

  return jsonb_build_object(
    'id', v_row.id, 'name', v_row.name, 'key_prefix', v_row.key_prefix,
    'scopes', v_row.scopes, 'role_id', v_row.role_id, 'environment', v_row.environment,
    'rate_limit_per_minute', v_row.rate_limit_per_minute, 'expires_at', v_row.expires_at,
    'created_at', v_row.created_at, 'revoked_at', v_row.revoked_at
  );
end;
$function$;

create or replace function public.recruitos_list_public_api_keys(p_tenant_id uuid, p_actor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', k.id, 'name', k.name, 'key_prefix', k.key_prefix, 'credential_type', k.credential_type,
      'scopes', k.scopes, 'role_id', k.role_id, 'environment', k.environment,
      'rate_limit_per_minute', k.rate_limit_per_minute, 'expires_at', k.expires_at,
      'last_used_at', k.last_used_at, 'created_at', k.created_at, 'revoked_at', k.revoked_at,
      'rotated_from_id', k.rotated_from_id
    ) order by k.created_at desc)
    from public.recruitos_public_api_keys k
    where k.tenant_id = p_tenant_id
  ), '[]'::jsonb);
end;
$function$;

create or replace function public.recruitos_rotate_public_api_key(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_old_key_id uuid,
  p_new_key_id uuid,
  p_new_key_prefix text,
  p_new_secret_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_old public.recruitos_public_api_keys%rowtype;
  v_new public.recruitos_public_api_keys%rowtype;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  select * into v_old from public.recruitos_public_api_keys
  where tenant_id = p_tenant_id and id = p_old_key_id and credential_type = 'api_key'
    and revoked_at is null and (expires_at is null or expires_at > now())
  for update;
  if not found then return jsonb_build_object('revoked', false); end if;
  if p_new_key_id is null or p_new_key_prefix is null
    or char_length(p_new_key_prefix) not between 8 and 32
    or p_new_secret_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'rotated API key payload is invalid';
  end if;
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_old_key_id;
  insert into public.recruitos_public_api_keys (
    id, tenant_id, credential_type, environment, name, key_prefix, secret_hash,
    scopes, role_id, rate_limit_per_minute, expires_at, created_by, rotated_from_id
  ) values (
    p_new_key_id, p_tenant_id, v_old.credential_type, v_old.environment, v_old.name,
    p_new_key_prefix, p_new_secret_hash, v_old.scopes, v_old.role_id,
    v_old.rate_limit_per_minute, v_old.expires_at, p_actor_id, v_old.id
  ) returning * into v_new;
  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, p_old_key_id, 'api_key.rotated', p_old_key_id,
    jsonb_build_object('replacement_key_id', p_new_key_id));
  return jsonb_build_object('revoked', true, 'key', jsonb_build_object(
    'id', v_new.id, 'name', v_new.name, 'key_prefix', v_new.key_prefix,
    'scopes', v_new.scopes, 'role_id', v_new.role_id, 'environment', v_new.environment,
    'rate_limit_per_minute', v_new.rate_limit_per_minute, 'expires_at', v_new.expires_at,
    'created_at', v_new.created_at, 'revoked_at', v_new.revoked_at
  ));
end;
$function$;

create or replace function public.recruitos_revoke_public_api_key(p_tenant_id uuid, p_actor_id uuid, p_key_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_changed integer;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  update public.recruitos_public_api_keys set revoked_at = now()
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null;
  get diagnostics v_changed = row_count;
  if v_changed = 1 then
    insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id)
    values (p_tenant_id, p_actor_id, p_key_id, 'api_key.revoked', p_key_id);
  end if;
  return jsonb_build_object('revoked', v_changed = 1);
end;
$function$;

create or replace function public.recruitos_authenticate_public_api_credential(
  p_key_id uuid,
  p_secret_hash text,
  p_credential_type text,
  p_environment text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_key public.recruitos_public_api_keys%rowtype;
begin
  if p_key_id is null or p_secret_hash !~ '^[0-9a-f]{64}$'
    or p_credential_type not in ('api_key', 'oauth_access_token')
    or p_environment not in ('production', 'preview') then
    return null;
  end if;
  select * into v_key
  from public.recruitos_public_api_keys k
  where k.id = p_key_id
    and k.secret_hash = p_secret_hash
    and k.credential_type = p_credential_type
    and k.environment = p_environment
    and k.revoked_at is null
    and (k.expires_at is null or k.expires_at > now());
  if not found then return null; end if;
  if not exists (select 1 from public.agencies a where a.id = v_key.tenant_id) then return null; end if;
  if not exists (select 1 from public.workspace_memberships m where m.tenant_id = v_key.tenant_id and m.user_id = v_key.created_by::text and m.status = 'active') then return null; end if;
  update public.recruitos_public_api_keys set last_used_at = now() where id = v_key.id;
  return jsonb_build_object(
    'tenant_id', v_key.tenant_id, 'key_id', v_key.id, 'scopes', v_key.scopes,
    'role_id', v_key.role_id, 'rate_limit_per_minute', v_key.rate_limit_per_minute,
    'environment', v_key.environment
  );
end;
$function$;

create or replace function public.recruitos_consume_public_api_rate_limit(
  p_tenant_id uuid,
  p_key_id uuid,
  p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_stored_limit integer;
  v_effective_limit integer;
  v_window timestamptz := date_trunc('minute', clock_timestamp());
  v_count integer;
  v_retry integer;
begin
  select rate_limit_per_minute into v_stored_limit
  from public.recruitos_public_api_keys
  where tenant_id = p_tenant_id and id = p_key_id and revoked_at is null
    and (expires_at is null or expires_at > now());
  if not found then raise exception using errcode = '42501', message = 'active API credential is required'; end if;
  v_effective_limit := least(v_stored_limit, greatest(1, least(coalesce(p_limit, v_stored_limit), 600)));
  insert into public.recruitos_public_api_rate_limits (tenant_id, key_id, window_start, request_count)
  values (p_tenant_id, p_key_id, v_window, 1)
  on conflict (key_id, window_start) do update
    set request_count = public.recruitos_public_api_rate_limits.request_count + 1
  returning request_count into v_count;
  delete from public.recruitos_public_api_rate_limits
  where key_id = p_key_id and window_start < v_window - interval '2 hours';
  v_retry := greatest(1, ceil(extract(epoch from (v_window + interval '1 minute' - clock_timestamp())))::integer);
  return jsonb_build_object(
    'allowed', v_count <= v_effective_limit,
    'remaining', greatest(0, v_effective_limit - v_count),
    'reset_at', v_window + interval '1 minute',
    'retry_after_seconds', v_retry
  );
end;
$function$;

revoke all on function public.recruitos_assert_integration_owner(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.recruitos_list_public_api_keys(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_public_api_key(uuid, uuid, uuid, text, text, text, text[], text, text, integer, timestamptz) to service_role;
grant execute on function public.recruitos_list_public_api_keys(uuid, uuid) to service_role;
grant execute on function public.recruitos_rotate_public_api_key(uuid, uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.recruitos_revoke_public_api_key(uuid, uuid, uuid) to service_role;
grant execute on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) to service_role;
grant execute on function public.recruitos_consume_public_api_rate_limit(uuid, uuid, integer) to service_role;

comment on table public.recruitos_public_api_keys is
  'Tenant-scoped hashed API/OAuth-compatible bearer credentials. Raw credentials are returned once and never stored.';
comment on table public.recruitos_public_api_rate_limits is
  'Atomic per-credential minute buckets for versioned public API requests.';
comment on table public.recruitos_integration_audit_events is
  'Append-only metadata-only audit trail for API credential, webhook subscription and delivery lifecycle.';
