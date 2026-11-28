-- Tenant-scoped webhook subscriptions, durable event outbox, delivery attempts and retry claims.
-- Signing secrets are AES-GCM encrypted by the Worker before they reach this schema.

create table if not exists public.recruitos_webhook_subscriptions (
  id uuid primary key,
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  environment text not null check (environment in ('production', 'preview')),
  name text not null check (char_length(trim(name)) between 1 and 80),
  endpoint_url text not null check (endpoint_url like 'https://%' and char_length(endpoint_url) between 9 and 2048),
  event_types text[] not null check (cardinality(event_types) between 1 and 20),
  secret_ciphertext text not null,
  secret_iv text not null,
  secret_fingerprint text not null check (secret_fingerprint ~ '^[0-9a-f]{64}$'),
  secret_key_version integer not null default 1 check (secret_key_version = 1),
  active boolean not null default true,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists recruitos_webhook_subscriptions_tenant_created_idx
  on public.recruitos_webhook_subscriptions (tenant_id, environment, created_at desc);
create index if not exists recruitos_webhook_subscriptions_active_events_idx
  on public.recruitos_webhook_subscriptions using gin (event_types)
  where active = true and revoked_at is null;

create table if not exists public.recruitos_webhook_events (
  id uuid primary key,
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  event_type text not null,
  resource_type text not null check (char_length(resource_type) between 1 and 80),
  resource_id text not null check (char_length(resource_id) between 1 and 256),
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  unique (tenant_id, idempotency_key),
  constraint recruitos_webhook_event_type_check check (event_type in (
    'client.created', 'client.updated', 'agreement.created', 'agreement.updated', 'agreement.status_changed',
    'requirement.created', 'requirement.updated', 'candidate.created', 'candidate.updated',
    'candidate.consent_withdrawn', 'submission.created', 'submission.stage_changed',
    'interview.scheduled', 'interview.updated', 'interview.completed',
    'placement.created', 'placement.updated', 'placement.joined', 'invoice.created', 'invoice.updated', 'invoice.status_changed',
    'collection.received', 'recruiter.updated', 'vendor.updated', 'test.ping'
  ))
);
create index if not exists recruitos_webhook_events_tenant_created_idx
  on public.recruitos_webhook_events (tenant_id, created_at desc);

create table if not exists public.recruitos_webhook_deliveries (
  id uuid primary key,
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  subscription_id uuid not null references public.recruitos_webhook_subscriptions(id) on delete restrict,
  event_id uuid not null references public.recruitos_webhook_events(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'processing', 'retrying', 'delivered', 'failed')),
  attempt_count integer not null default 0 check (attempt_count between 0 and 8),
  next_attempt_at timestamptz not null default now(),
  last_http_status integer,
  last_error_code text,
  delivered_at timestamptz,
  claimed_until timestamptz,
  claim_token uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (subscription_id, event_id)
);
create index if not exists recruitos_webhook_deliveries_due_idx
  on public.recruitos_webhook_deliveries (next_attempt_at, created_at)
  where status in ('pending', 'retrying');
create index if not exists recruitos_webhook_deliveries_tenant_subscription_idx
  on public.recruitos_webhook_deliveries (tenant_id, subscription_id, created_at desc);

create table if not exists public.recruitos_webhook_delivery_attempts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  delivery_id uuid not null references public.recruitos_webhook_deliveries(id) on delete restrict,
  attempt_number integer not null check (attempt_number between 1 and 8),
  attempted_at timestamptz not null default now(),
  response_status integer,
  error_code text,
  duration_ms integer not null default 0 check (duration_ms between 0 and 120000),
  created_at timestamptz not null default now(),
  unique (delivery_id, attempt_number)
);
create index if not exists recruitos_webhook_attempts_tenant_delivery_idx
  on public.recruitos_webhook_delivery_attempts (tenant_id, delivery_id, attempt_number desc);

alter table public.recruitos_webhook_subscriptions enable row level security;
alter table public.recruitos_webhook_events enable row level security;
alter table public.recruitos_webhook_deliveries enable row level security;
alter table public.recruitos_webhook_delivery_attempts enable row level security;
revoke all on table public.recruitos_webhook_subscriptions from public, anon, authenticated, service_role;
revoke all on table public.recruitos_webhook_events from public, anon, authenticated, service_role;
revoke all on table public.recruitos_webhook_deliveries from public, anon, authenticated, service_role;
revoke all on table public.recruitos_webhook_delivery_attempts from public, anon, authenticated, service_role;

create or replace function public.recruitos_create_webhook_subscription(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_subscription_id uuid,
  p_environment text,
  p_name text,
  p_endpoint_url text,
  p_event_types text[],
  p_secret_ciphertext text,
  p_secret_iv text,
  p_secret_fingerprint text,
  p_secret_key_version integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_row public.recruitos_webhook_subscriptions%rowtype;
  v_allowed text[] := array[
    'client.created', 'client.updated', 'agreement.created', 'agreement.updated', 'agreement.status_changed',
    'requirement.created', 'requirement.updated', 'candidate.created', 'candidate.updated',
    'candidate.consent_withdrawn', 'submission.created', 'submission.stage_changed',
    'interview.scheduled', 'interview.updated', 'interview.completed',
    'placement.created', 'placement.updated', 'placement.joined', 'invoice.created', 'invoice.updated', 'invoice.status_changed',
    'collection.received', 'recruiter.updated', 'vendor.updated', 'test.ping'
  ];
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  if p_subscription_id is null or p_environment is null or p_environment not in ('production', 'preview') or p_name is null or char_length(trim(p_name)) not between 1 and 80
    or p_endpoint_url is null or p_endpoint_url not like 'https://%' or p_endpoint_url like '%?%' or p_endpoint_url like '%#%' or char_length(p_endpoint_url) not between 9 and 2048
    or coalesce(cardinality(p_event_types), 0) not between 1 and 20
    or exists (select 1 from unnest(p_event_types) event_type where event_type <> all(v_allowed))
    or (select count(distinct event_type) from unnest(p_event_types) event_type) <> cardinality(p_event_types)
    or p_secret_ciphertext is null or char_length(p_secret_ciphertext) not between 16 and 1024
    or p_secret_iv is null or char_length(p_secret_iv) not between 8 and 64
    or p_secret_fingerprint !~ '^[0-9a-f]{64}$'
    or p_secret_key_version <> 1 then
    raise exception using errcode = '22023', message = 'webhook subscription payload is invalid';
  end if;
  insert into public.recruitos_webhook_subscriptions (
    id, tenant_id, environment, name, endpoint_url, event_types, secret_ciphertext, secret_iv,
    secret_fingerprint, secret_key_version, created_by
  ) values (
    p_subscription_id, p_tenant_id, p_environment, trim(p_name), p_endpoint_url, p_event_types,
    p_secret_ciphertext, p_secret_iv, p_secret_fingerprint, p_secret_key_version, p_actor_id
  ) returning * into v_row;
  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, 'webhook.created', p_subscription_id,
    jsonb_build_object('name', v_row.name, 'event_types', v_row.event_types, 'host', split_part(split_part(v_row.endpoint_url, '://', 2), '/', 1)));
  return jsonb_build_object(
    'id', v_row.id, 'environment', v_row.environment, 'name', v_row.name, 'endpoint_url', v_row.endpoint_url,
    'event_types', v_row.event_types, 'secret_fingerprint', v_row.secret_fingerprint,
    'active', v_row.active, 'created_at', v_row.created_at
  );
end;
$function$;

create or replace function public.recruitos_list_webhook_subscriptions(p_tenant_id uuid, p_actor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'environment', s.environment, 'name', s.name, 'endpoint_url', s.endpoint_url,
      'event_types', s.event_types, 'secret_fingerprint', s.secret_fingerprint,
      'active', s.active, 'created_at', s.created_at, 'updated_at', s.updated_at,
      'revoked_at', s.revoked_at, 'last_delivery_at', (
        select max(d.updated_at) from public.recruitos_webhook_deliveries d
        where d.tenant_id = s.tenant_id and d.subscription_id = s.id
      )
    ) order by s.created_at desc)
    from public.recruitos_webhook_subscriptions s
    where s.tenant_id = p_tenant_id
  ), '[]'::jsonb);
end;
$function$;

create or replace function public.recruitos_rotate_webhook_secret(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_subscription_id uuid,
  p_secret_ciphertext text,
  p_secret_iv text,
  p_secret_fingerprint text,
  p_secret_key_version integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_row public.recruitos_webhook_subscriptions%rowtype;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  if p_secret_ciphertext is null or char_length(p_secret_ciphertext) not between 16 and 1024
    or p_secret_iv is null or char_length(p_secret_iv) not between 8 and 64
    or p_secret_fingerprint !~ '^[0-9a-f]{64}$' or p_secret_key_version <> 1 then
    raise exception using errcode = '22023', message = 'webhook secret payload is invalid';
  end if;
  update public.recruitos_webhook_subscriptions
  set secret_ciphertext = p_secret_ciphertext, secret_iv = p_secret_iv,
      secret_fingerprint = p_secret_fingerprint, secret_key_version = p_secret_key_version,
      updated_at = now()
  where tenant_id = p_tenant_id and id = p_subscription_id and active = true and revoked_at is null
  returning * into v_row;
  if not found then return jsonb_build_object('rotated', false); end if;
  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, 'webhook.secret_rotated', p_subscription_id,
    jsonb_build_object('secret_fingerprint', p_secret_fingerprint));
  return jsonb_build_object('rotated', true, 'subscription', jsonb_build_object(
    'id', v_row.id, 'environment', v_row.environment, 'name', v_row.name, 'endpoint_url', v_row.endpoint_url,
    'event_types', v_row.event_types, 'secret_fingerprint', v_row.secret_fingerprint,
    'active', v_row.active, 'updated_at', v_row.updated_at
  ));
end;
$function$;

create or replace function public.recruitos_revoke_webhook_subscription(p_tenant_id uuid, p_actor_id uuid, p_subscription_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_changed integer;
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  update public.recruitos_webhook_subscriptions
  set active = false, revoked_at = now(), updated_at = now()
  where tenant_id = p_tenant_id and id = p_subscription_id and active = true and revoked_at is null;
  get diagnostics v_changed = row_count;
  if v_changed = 1 then
    update public.recruitos_webhook_deliveries
    set status = 'failed', last_error_code = 'SUBSCRIPTION_REVOKED', updated_at = now(),
        claim_token = null, claimed_until = null
    where tenant_id = p_tenant_id and subscription_id = p_subscription_id
      and status in ('pending', 'retrying', 'processing');
    insert into public.recruitos_integration_audit_events (tenant_id, actor_id, action, resource_id)
    values (p_tenant_id, p_actor_id, 'webhook.revoked', p_subscription_id);
  end if;
  return jsonb_build_object('revoked', v_changed = 1);
end;
$function$;

create or replace function public.recruitos_enqueue_webhook_event(
  p_tenant_id uuid,
  p_subscription_id uuid,
  p_event_id uuid,
  p_event_type text,
  p_resource_type text,
  p_resource_id text,
  p_idempotency_key text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_event_id uuid;
  v_queued integer := 0;
  v_allowed text[] := array[
    'client.created', 'client.updated', 'agreement.created', 'agreement.updated', 'agreement.status_changed',
    'requirement.created', 'requirement.updated', 'candidate.created', 'candidate.updated',
    'candidate.consent_withdrawn', 'submission.created', 'submission.stage_changed',
    'interview.scheduled', 'interview.updated', 'interview.completed',
    'placement.created', 'placement.updated', 'placement.joined', 'invoice.created', 'invoice.updated', 'invoice.status_changed',
    'collection.received', 'recruiter.updated', 'vendor.updated', 'test.ping'
  ];
begin
  if p_tenant_id is null or p_event_id is null or p_event_type is null or p_event_type <> all(v_allowed)
    or p_resource_type is null or char_length(p_resource_type) not between 1 and 80
    or p_resource_id is null or char_length(p_resource_id) not between 1 and 256
    or p_idempotency_key is null or char_length(p_idempotency_key) not between 1 and 200
    or jsonb_typeof(p_payload) is distinct from 'object'
    or octet_length(p_payload::text) > 262144
    or not exists (select 1 from public.agencies a where a.id = p_tenant_id) then
    raise exception using errcode = '22023', message = 'webhook event payload is invalid';
  end if;
  if p_subscription_id is not null and not exists (
    select 1 from public.recruitos_webhook_subscriptions s
    where s.tenant_id = p_tenant_id and s.id = p_subscription_id and s.active = true and s.revoked_at is null
      and p_event_type = any(s.event_types)
  ) then
    raise exception using errcode = '42501', message = 'active matching webhook subscription is required';
  end if;
  insert into public.recruitos_webhook_events (
    id, tenant_id, event_type, resource_type, resource_id, idempotency_key, payload
  ) values (
    p_event_id, p_tenant_id, p_event_type, p_resource_type, p_resource_id, p_idempotency_key, p_payload
  ) on conflict (tenant_id, idempotency_key) do nothing returning id into v_event_id;
  if v_event_id is null then
    select id into v_event_id from public.recruitos_webhook_events
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if not found then raise exception using errcode = '23505', message = 'webhook event idempotency conflict'; end if;
    if exists (
      select 1 from public.recruitos_webhook_events
      where tenant_id = p_tenant_id and id = v_event_id
        and (event_type <> p_event_type or payload <> p_payload or resource_type <> p_resource_type or resource_id <> p_resource_id)
    ) then
      raise exception using errcode = '23505', message = 'webhook idempotency key was reused with different event data';
    end if;
    return jsonb_build_object('event_id', v_event_id, 'queued', 0, 'duplicate', true);
  end if;

  insert into public.recruitos_webhook_deliveries (id, tenant_id, subscription_id, event_id)
  select gen_random_uuid(), p_tenant_id, s.id, v_event_id
  from public.recruitos_webhook_subscriptions s
  where s.tenant_id = p_tenant_id and s.active = true and s.revoked_at is null
    and p_event_type = any(s.event_types)
    and (p_subscription_id is null or s.id = p_subscription_id)
  on conflict (subscription_id, event_id) do nothing;
  get diagnostics v_queued = row_count;
  if p_event_type = 'test.ping' then
    insert into public.recruitos_integration_audit_events (tenant_id, action, resource_id, metadata)
    values (p_tenant_id, 'webhook.test_enqueued', p_subscription_id, jsonb_build_object('event_id', v_event_id, 'queued', v_queued));
  end if;
  return jsonb_build_object('event_id', v_event_id, 'queued', v_queued, 'duplicate', v_queued = 0);
end;
$function$;

create or replace function public.recruitos_claim_due_webhook_deliveries(p_environment text, p_limit integer default 20)
returns setof jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  if p_environment is null or p_environment not in ('production', 'preview') then
    raise exception using errcode = '22023', message = 'webhook delivery environment is invalid';
  end if;
  update public.recruitos_webhook_deliveries d
  set status = 'failed', last_error_code = 'CLAIM_EXPIRED_MAX_ATTEMPTS', claim_token = null, claimed_until = null, updated_at = now()
  from public.recruitos_webhook_subscriptions s
  where s.id = d.subscription_id and s.tenant_id = d.tenant_id
    and s.environment = p_environment
    and d.status = 'processing' and d.claimed_until <= now() and d.attempt_count >= 8;

  return query
  with due as (
    select d.id
    from public.recruitos_webhook_deliveries d
    join public.recruitos_webhook_subscriptions s
      on s.id = d.subscription_id and s.tenant_id = d.tenant_id
    where d.status in ('pending', 'retrying', 'processing')
      and d.attempt_count < 8
      and d.next_attempt_at <= now()
      and (d.claimed_until is null or d.claimed_until <= now())
      and s.environment = p_environment
      and s.active = true and s.revoked_at is null
    order by d.next_attempt_at, d.created_at
    limit greatest(1, least(coalesce(p_limit, 20), 50))
    for update of d skip locked
  ),
  claimed as (
    update public.recruitos_webhook_deliveries d
    set status = 'processing',
        attempt_count = d.attempt_count + 1,
        claim_token = gen_random_uuid(),
        claimed_until = now() + interval '2 minutes',
        updated_at = now()
    from due
    where d.id = due.id
    returning d.*
  )
  select jsonb_build_object(
    'delivery_id', d.id,
    'tenant_id', d.tenant_id,
    'subscription_id', d.subscription_id,
    'event_id', e.id,
    'event_type', e.event_type,
    'event_created_at', e.created_at,
    'payload', e.payload,
    'endpoint_url', s.endpoint_url,
    'secret_ciphertext', s.secret_ciphertext,
    'secret_iv', s.secret_iv,
    'attempt_number', d.attempt_count,
    'claim_token', d.claim_token
  )
  from claimed d
  join public.recruitos_webhook_events e on e.id = d.event_id and e.tenant_id = d.tenant_id
  join public.recruitos_webhook_subscriptions s on s.id = d.subscription_id and s.tenant_id = d.tenant_id;
end;
$function$;

create or replace function public.recruitos_complete_webhook_delivery(
  p_delivery_id uuid,
  p_claim_token uuid,
  p_http_status integer,
  p_error_code text,
  p_duration_ms integer,
  p_retryable boolean,
  p_next_attempt_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_delivery public.recruitos_webhook_deliveries%rowtype;
  v_status text;
  v_tenant_id uuid;
begin
  if p_delivery_id is null or p_claim_token is null
    or (p_http_status is not null and p_http_status not between 100 and 599)
    or p_duration_ms not between 0 and 120000
    or (p_error_code is not null and char_length(p_error_code) > 80) then
    raise exception using errcode = '22023', message = 'webhook delivery result is invalid';
  end if;
  select * into v_delivery
  from public.recruitos_webhook_deliveries
  where id = p_delivery_id and claim_token = p_claim_token and status = 'processing'
  for update;
  if not found then return jsonb_build_object('completed', false, 'reason', 'claim_mismatch'); end if;

  if p_http_status between 200 and 299 then
    v_status := 'delivered';
  elsif p_retryable = true and v_delivery.attempt_count < 8 and p_next_attempt_at is not null then
    v_status := 'retrying';
  else
    v_status := 'failed';
  end if;

  update public.recruitos_webhook_deliveries
  set status = v_status,
      next_attempt_at = coalesce(p_next_attempt_at, next_attempt_at),
      last_http_status = p_http_status,
      last_error_code = p_error_code,
      delivered_at = case when v_status = 'delivered' then now() else null end,
      claim_token = null,
      claimed_until = null,
      updated_at = now()
  where id = p_delivery_id
  returning tenant_id into v_tenant_id;

  insert into public.recruitos_webhook_delivery_attempts (
    tenant_id, delivery_id, attempt_number, response_status, error_code, duration_ms
  ) values (
    v_tenant_id, p_delivery_id, v_delivery.attempt_count, p_http_status, p_error_code, p_duration_ms
  );

  if v_status in ('delivered', 'failed') then
    insert into public.recruitos_integration_audit_events (tenant_id, action, resource_id, metadata)
    values (v_tenant_id,
      case when v_status = 'delivered' then 'webhook.delivery_succeeded' else 'webhook.delivery_failed' end,
      p_delivery_id,
      jsonb_build_object('http_status', p_http_status, 'error_code', p_error_code, 'attempt', v_delivery.attempt_count));
  end if;
  return jsonb_build_object('completed', true, 'status', v_status, 'attempt', v_delivery.attempt_count);
end;
$function$;

create or replace function public.recruitos_list_webhook_deliveries(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_subscription_id uuid,
  p_limit integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  if not exists (
    select 1 from public.recruitos_webhook_subscriptions s
    where s.tenant_id = p_tenant_id and s.id = p_subscription_id
  ) then
    raise exception using errcode = 'P0002', message = 'webhook subscription not found';
  end if;
  return coalesce((
    select jsonb_agg(item.row_data order by item.created_at desc)
    from (
      select d.created_at,
        jsonb_build_object(
          'id', d.id, 'event_id', d.event_id, 'event_type', e.event_type,
          'status', d.status, 'attempt_count', d.attempt_count,
          'next_attempt_at', d.next_attempt_at, 'last_http_status', d.last_http_status,
          'last_error_code', d.last_error_code, 'delivered_at', d.delivered_at,
          'created_at', d.created_at, 'updated_at', d.updated_at,
          'attempts', coalesce((
            select jsonb_agg(jsonb_build_object(
              'attempt_number', a.attempt_number, 'attempted_at', a.attempted_at,
              'response_status', a.response_status, 'error_code', a.error_code, 'duration_ms', a.duration_ms
            ) order by a.attempt_number)
            from public.recruitos_webhook_delivery_attempts a
            where a.tenant_id = d.tenant_id and a.delivery_id = d.id
          ), '[]'::jsonb)
        ) as row_data
      from public.recruitos_webhook_deliveries d
      join public.recruitos_webhook_events e on e.id = d.event_id and e.tenant_id = d.tenant_id
      where d.tenant_id = p_tenant_id and d.subscription_id = p_subscription_id
      order by d.created_at desc
      limit greatest(1, least(coalesce(p_limit, 50), 100))
    ) item
  ), '[]'::jsonb);
end;
$function$;

revoke all on function public.recruitos_create_webhook_subscription(uuid, uuid, uuid, text, text, text, text[], text, text, text, integer) from public, anon, authenticated;
revoke all on function public.recruitos_list_webhook_subscriptions(uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_rotate_webhook_secret(uuid, uuid, uuid, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.recruitos_revoke_webhook_subscription(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.recruitos_enqueue_webhook_event(uuid, uuid, uuid, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_claim_due_webhook_deliveries(text, integer) from public, anon, authenticated;
revoke all on function public.recruitos_complete_webhook_delivery(uuid, uuid, integer, text, integer, boolean, timestamptz) from public, anon, authenticated;
revoke all on function public.recruitos_list_webhook_deliveries(uuid, uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.recruitos_create_webhook_subscription(uuid, uuid, uuid, text, text, text, text[], text, text, text, integer) to service_role;
grant execute on function public.recruitos_list_webhook_subscriptions(uuid, uuid) to service_role;
grant execute on function public.recruitos_rotate_webhook_secret(uuid, uuid, uuid, text, text, text, integer) to service_role;
grant execute on function public.recruitos_revoke_webhook_subscription(uuid, uuid, uuid) to service_role;
grant execute on function public.recruitos_enqueue_webhook_event(uuid, uuid, uuid, text, text, text, text, jsonb) to service_role;
grant execute on function public.recruitos_claim_due_webhook_deliveries(text, integer) to service_role;
grant execute on function public.recruitos_complete_webhook_delivery(uuid, uuid, integer, text, integer, boolean, timestamptz) to service_role;
grant execute on function public.recruitos_list_webhook_deliveries(uuid, uuid, uuid, integer) to service_role;

comment on table public.recruitos_webhook_subscriptions is
  'Tenant- and environment-scoped HTTPS webhook destinations; signing secrets are encrypted with the Worker-only webhook encryption binding.';
comment on table public.recruitos_webhook_events is
  'Idempotent tenant-scoped webhook outbox. Domain event producers must provide minimized payloads.';
comment on table public.recruitos_webhook_deliveries is
  'Durable webhook delivery queue with SKIP LOCKED claims, stable delivery IDs and bounded retries.';
comment on table public.recruitos_webhook_delivery_attempts is
  'Metadata-only immutable attempt log; response bodies and signing secrets are never persisted.';
