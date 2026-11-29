-- OAuth 2.0 client_credentials token exchange using owner-issued API keys as confidential clients.
-- Access tokens are opaque, short-lived and stored only as SHA-256 hashes.
-- Source-only until replayed and verified in a disposable PostgreSQL branch.

alter table public.recruitos_public_api_keys
  add column if not exists client_key_id uuid;

do $constraints$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'recruitos_public_api_keys_client_key_id_fkey'
      and conrelid = 'public.recruitos_public_api_keys'::regclass
  ) then
    alter table public.recruitos_public_api_keys
      add constraint recruitos_public_api_keys_client_key_id_fkey
      foreign key (client_key_id) references public.recruitos_public_api_keys(id) on delete restrict;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'recruitos_public_api_keys_client_binding_check'
      and conrelid = 'public.recruitos_public_api_keys'::regclass
  ) then
    alter table public.recruitos_public_api_keys
      add constraint recruitos_public_api_keys_client_binding_check
      check (
        (credential_type = 'api_key' and client_key_id is null)
        or (credential_type = 'oauth_access_token' and client_key_id is not null)
      );
  end if;
end
$constraints$;

create index if not exists recruitos_public_api_keys_client_key_idx
  on public.recruitos_public_api_keys (client_key_id, created_at desc)
  where credential_type = 'oauth_access_token';

alter table public.recruitos_integration_audit_events
  drop constraint if exists recruitos_integration_audit_events_action_check;
alter table public.recruitos_integration_audit_events
  add constraint recruitos_integration_audit_events_action_check
  check (action in (
    'api_key.created', 'api_key.rotated', 'api_key.revoked',
    'webhook.created', 'webhook.secret_rotated', 'webhook.revoked',
    'webhook.test_enqueued', 'webhook.delivery_succeeded',
    'webhook.delivery_failed',
    'oauth_access_token.issued', 'oauth_access_token.revoked'
  ));

create or replace function public.recruitos_revoke_oauth_tokens_for_client()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  with revoked as (
    update public.recruitos_public_api_keys
    set revoked_at = new.revoked_at
    where client_key_id = new.id
      and credential_type = 'oauth_access_token'
      and revoked_at is null
    returning id, tenant_id
  )
  insert into public.recruitos_integration_audit_events (
    tenant_id, actor_id, api_key_id, action, resource_id, metadata
  )
  select
    revoked.tenant_id,
    new.created_by,
    revoked.id,
    'oauth_access_token.revoked',
    revoked.id,
    jsonb_build_object('client_id', new.id)
  from revoked;
  return new;
end;
$function$;

revoke all on function public.recruitos_revoke_oauth_tokens_for_client() from public, anon, authenticated, service_role;
drop trigger if exists recruitos_revoke_oauth_tokens_on_client_revoke on public.recruitos_public_api_keys;
create trigger recruitos_revoke_oauth_tokens_on_client_revoke
after update of revoked_at on public.recruitos_public_api_keys
for each row
when (old.credential_type = 'api_key' and old.revoked_at is null and new.revoked_at is not null)
execute function public.recruitos_revoke_oauth_tokens_for_client();

-- OAuth tokens are runtime credentials, not API clients; keep them out of the owner API-key directory.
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
    where k.tenant_id = p_tenant_id and k.credential_type = 'api_key'
  ), '[]'::jsonb);
end;
$function$;

-- Explicitly restrict owner revocation to API client keys. The trigger above
-- revokes all access tokens derived from that client in the same transaction.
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
  where tenant_id = p_tenant_id and id = p_key_id
    and credential_type = 'api_key' and revoked_at is null;
  get diagnostics v_changed = row_count;
  if v_changed = 1 then
    insert into public.recruitos_integration_audit_events (tenant_id, actor_id, api_key_id, action, resource_id)
    values (p_tenant_id, p_actor_id, p_key_id, 'api_key.revoked', p_key_id);
  end if;
  return jsonb_build_object('revoked', v_changed = 1);
end;
$function$;

create or replace function public.recruitos_issue_oauth_access_token(
  p_client_id uuid,
  p_client_secret_hash text,
  p_token_id uuid,
  p_token_secret_hash text,
  p_scopes text[],
  p_environment text,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_client public.recruitos_public_api_keys%rowtype;
  v_scopes text[];
  v_expires_at timestamptz;
  v_rate jsonb;
  v_owner boolean;
  v_allowed_scopes text[] := array[
    'clients:read', 'requirements:read', 'candidates:read', 'candidates:pii:read',
    'submissions:read', 'interviews:read', 'placements:read', 'invoices:read',
    'collections:read', 'agreements:read', 'recruiters:read', 'vendors:read'
  ];
begin
  if p_client_id is null or p_client_secret_hash is null
    or p_client_secret_hash !~ '^[0-9a-f]{64}$'
    or p_token_id is null or p_token_id = p_client_id
    or p_token_secret_hash is null or p_token_secret_hash !~ '^[0-9a-f]{64}$'
    or p_environment is null or p_environment not in ('production', 'preview')
    or p_expires_at is null or p_expires_at <= now() then
    return null;
  end if;

  select * into v_client
  from public.recruitos_public_api_keys k
  where k.id = p_client_id
    and k.credential_type = 'api_key'
    and k.secret_hash = p_client_secret_hash
    and k.environment = p_environment
    and k.revoked_at is null
    and (k.expires_at is null or k.expires_at > now())
  for update;
  if not found then return null; end if;
  if not exists (select 1 from public.agencies a where a.id = v_client.tenant_id) then return null; end if;

  perform 1
  from public.workspace_memberships m
  where m.tenant_id = v_client.tenant_id
    and m.user_id = v_client.created_by::text
    and m.status = 'active'
    and m.role_key = 'owner'
  for share;
  if not found then return null; end if;

  select exists (
    select 1
    from public.workspace_stores s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.payload) = 'array' then s.payload else '[]'::jsonb end) member(value)
    where s.tenant_id = v_client.tenant_id
      and s.store_key = 'users'
      and jsonb_typeof(s.payload) = 'array'
      and member.value->>'id' = v_client.created_by::text
      and member.value->'active' = 'true'::jsonb
      and member.value->'isOwner' = 'true'::jsonb
  ) into v_owner;
  if not coalesce(v_owner, false) then return null; end if;

  v_scopes := coalesce(p_scopes, v_client.scopes);
  if cardinality(v_scopes) not between 1 and 20
    or exists (select 1 from unnest(v_scopes) scope where scope <> all(v_allowed_scopes))
    or (select count(distinct scope) from unnest(v_scopes) scope) <> cardinality(v_scopes)
    or not (v_client.scopes @> v_scopes)
    or ('candidates:pii:read' = any(v_scopes) and not ('candidates:read' = any(v_scopes))) then
    return jsonb_build_object('error', 'invalid_scope');
  end if;

  v_expires_at := least(
    p_expires_at,
    now() + interval '1 hour',
    coalesce(v_client.expires_at, now() + interval '1 hour')
  );
  if v_expires_at <= now() then return null; end if;

  -- The client key's existing atomic minute bucket also limits token issuance.
  v_rate := public.recruitos_consume_public_api_rate_limit(
    v_client.tenant_id, v_client.id, v_client.rate_limit_per_minute
  );
  if coalesce((v_rate->>'allowed')::boolean, false) is not true then
    return v_rate || jsonb_build_object('error', 'rate_limited', 'limit', v_client.rate_limit_per_minute);
  end if;

  insert into public.recruitos_public_api_keys (
    id, tenant_id, credential_type, environment, name, key_prefix, secret_hash,
    scopes, role_id, rate_limit_per_minute, expires_at, created_by, client_key_id
  ) values (
    p_token_id, v_client.tenant_id, 'oauth_access_token', v_client.environment,
    'OAuth access token', 'ros_oauth', p_token_secret_hash,
    v_scopes, v_client.role_id, v_client.rate_limit_per_minute,
    v_expires_at, v_client.created_by, v_client.id
  );

  insert into public.recruitos_integration_audit_events (
    tenant_id, actor_id, api_key_id, action, resource_id, metadata
  ) values (
    v_client.tenant_id, v_client.created_by, p_token_id,
    'oauth_access_token.issued', p_token_id,
    jsonb_build_object(
      'client_id', v_client.id,
      'scopes', v_scopes,
      'expires_at', v_expires_at
    )
  );

  return jsonb_build_object(
    'id', p_token_id,
    'scopes', v_scopes,
    'role_id', v_client.role_id,
    'environment', v_client.environment,
    'rate_limit_per_minute', v_client.rate_limit_per_minute,
    'expires_at', v_expires_at,
    'remaining', v_rate->'remaining',
    'reset_at', v_rate->'reset_at'
  );
end;
$function$;

-- Recheck the issuing owner membership when any OAuth token is presented.
-- A derived token is also invalid if its parent client key was revoked or expired.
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
  v_owner boolean;
begin
  if p_key_id is null or p_secret_hash is null or p_secret_hash !~ '^[0-9a-f]{64}$'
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
    and (k.expires_at is null or k.expires_at > now())
    and (
      k.credential_type = 'api_key'
      or exists (
        select 1 from public.recruitos_public_api_keys client
        where client.id = k.client_key_id
          and client.tenant_id = k.tenant_id
          and client.credential_type = 'api_key'
          and client.environment = k.environment
          and client.created_by = k.created_by
          and client.scopes @> k.scopes
          and client.revoked_at is null
          and (client.expires_at is null or client.expires_at > now())
      )
    );
  if not found then return null; end if;
  if not exists (select 1 from public.agencies a where a.id = v_key.tenant_id) then return null; end if;

  perform 1
  from public.workspace_memberships m
  where m.tenant_id = v_key.tenant_id
    and m.user_id = v_key.created_by::text
    and m.status = 'active'
    and m.role_key = 'owner'
  for share;
  if not found then return null; end if;

  select exists (
    select 1
    from public.workspace_stores s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.payload) = 'array' then s.payload else '[]'::jsonb end) member(value)
    where s.tenant_id = v_key.tenant_id
      and s.store_key = 'users'
      and jsonb_typeof(s.payload) = 'array'
      and member.value->>'id' = v_key.created_by::text
      and member.value->'active' = 'true'::jsonb
      and member.value->'isOwner' = 'true'::jsonb
  ) into v_owner;
  if not coalesce(v_owner, false) then return null; end if;

  update public.recruitos_public_api_keys set last_used_at = now() where id = v_key.id;
  return jsonb_build_object(
    'tenant_id', v_key.tenant_id, 'key_id', v_key.id, 'scopes', v_key.scopes,
    'role_id', v_key.role_id, 'rate_limit_per_minute', v_key.rate_limit_per_minute,
    'environment', v_key.environment
  );
end;
$function$;

revoke all on function public.recruitos_issue_oauth_access_token(uuid, text, uuid, text, text[], text, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.recruitos_issue_oauth_access_token(uuid, text, uuid, text, text[], text, timestamptz) to service_role;
grant execute on function public.recruitos_authenticate_public_api_credential(uuid, text, text, text) to service_role;

comment on column public.recruitos_public_api_keys.client_key_id is
  'Parent API client key for an OAuth access token. Revoking or rotating the client revokes derived tokens.';
comment on function public.recruitos_issue_oauth_access_token(uuid, text, uuid, text, text[], text, timestamptz) is
  'Issues a hashed, short-lived OAuth client-credentials token after owner, environment, scope and rate-limit validation.';
