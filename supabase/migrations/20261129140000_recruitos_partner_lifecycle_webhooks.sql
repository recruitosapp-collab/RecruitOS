-- Recruiter/vendor lifecycle webhooks. Source-only; apply only after disposable PostgreSQL replay.
-- Partner list/detail reads remain bounded tenant RPCs. This migration makes their
-- workspace write compatibility path emit precise lifecycle events without exposing contacts.

do $preflight$
begin
  if to_regclass('public.workspace_stores') is null
    or to_regclass('public.recruitos_webhook_events') is null
    or to_regclass('public.recruitos_webhook_subscriptions') is null
    or to_regclass('public.recruitos_webhook_deliveries') is null
    or to_regclass('public.recruitos_integration_audit_events') is null
    or to_regprocedure('public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)') is null
    or to_regprocedure('public.recruitos_create_webhook_subscription(uuid,uuid,uuid,text,text,text,text[],text,text,text,integer)') is null
    or to_regprocedure('public.recruitos_assert_integration_owner(uuid,uuid)') is null
    or to_regprocedure('public.recruitos_emit_invoice_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_collection_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_agreement_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_placement_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_interview_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_submission_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is null
    or not exists (
      select 1 from pg_catalog.pg_trigger
      where tgrelid = 'public.workspace_stores'::regclass
        and tgname = 'recruitos_workspace_webhook_outbox'
        and not tgisinternal
    ) then
    raise exception 'RecruitOS partner webhook prerequisites are missing';
  end if;
end;
$preflight$;

alter table public.recruitos_webhook_events
  drop constraint if exists recruitos_webhook_event_type_check;
alter table public.recruitos_webhook_events
  add constraint recruitos_webhook_event_type_check check (event_type in (
    'client.created', 'client.updated', 'agreement.created', 'agreement.updated', 'agreement.status_changed',
    'requirement.created', 'requirement.updated', 'candidate.created', 'candidate.updated',
    'candidate.consent_withdrawn', 'submission.created', 'submission.stage_changed',
    'interview.scheduled', 'interview.updated', 'interview.completed',
    'placement.created', 'placement.updated', 'placement.joined',
    'invoice.created', 'invoice.updated', 'invoice.status_changed', 'invoice.adjustment.status_changed',
    'collection.received', 'collection.voided',
    'recruiter.created', 'recruiter.updated', 'recruiter.status_changed', 'recruiter.archived',
    'vendor.created', 'vendor.updated', 'vendor.status_changed', 'vendor.archived',
    'test.ping'
  ));

-- Keep enqueue and subscription allowlists aligned with the event table constraint.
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
    'placement.created', 'placement.updated', 'placement.joined',
    'invoice.created', 'invoice.updated', 'invoice.status_changed', 'invoice.adjustment.status_changed',
    'collection.received', 'collection.voided',
    'recruiter.created', 'recruiter.updated', 'recruiter.status_changed', 'recruiter.archived',
    'vendor.created', 'vendor.updated', 'vendor.status_changed', 'vendor.archived',
    'test.ping'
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
revoke all on function public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)
  to service_role;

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
    'placement.created', 'placement.updated', 'placement.joined',
    'invoice.created', 'invoice.updated', 'invoice.status_changed', 'invoice.adjustment.status_changed',
    'collection.received', 'collection.voided',
    'recruiter.created', 'recruiter.updated', 'recruiter.status_changed', 'recruiter.archived',
    'vendor.created', 'vendor.updated', 'vendor.status_changed', 'vendor.archived',
    'test.ping'
  ];
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  if p_subscription_id is null or p_environment is null or p_environment not in ('production', 'preview')
    or p_name is null or char_length(trim(p_name)) not between 1 and 80
    or p_endpoint_url is null or p_endpoint_url not like 'https://%'
    or p_endpoint_url like '%?%' or p_endpoint_url like '%#%'
    or char_length(p_endpoint_url) not between 9 and 2048
    or coalesce(cardinality(p_event_types), 0) not between 1 and 20
    or exists (select 1 from unnest(p_event_types) event_type where event_type <> all(v_allowed))
    or (select count(distinct event_type) from unnest(p_event_types) event_type) <> cardinality(p_event_types)
    or p_secret_ciphertext is null or char_length(p_secret_ciphertext) not between 16 and 1024
    or p_secret_iv is null or char_length(p_secret_iv) not between 8 and 64
    or p_secret_fingerprint is null or p_secret_fingerprint !~ '^[0-9a-f]{64}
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
revoke all on function public.recruitos_create_webhook_subscription(uuid,uuid,uuid,text,text,text,text[],text,text,text,integer)
  from public, anon, authenticated;
grant execute on function public.recruitos_create_webhook_subscription(uuid,uuid,uuid,text,text,text,text[],text,text,text,integer)
  to service_role;

-- Canonical, privacy-minimized projection used for partner webhook classification.
create or replace function public.recruitos_partner_public_projection(p_record jsonb, p_view text)
returns jsonb
language sql
immutable
set search_path = pg_catalog, pg_temp
as $function$
  select case
    when p_view = 'recruiters' then jsonb_build_object(
      'id', case when coalesce(p_record->>'id', '') ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$' then p_record->>'id' else null end,
      'recruiterCode', case
        when coalesce(p_record->>'recruiterCode', p_record->>'recordCode', p_record->>'code', '') ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$'
        then coalesce(p_record->>'recruiterCode', p_record->>'recordCode', p_record->>'code') else null end,
      'status', case when jsonb_typeof(p_record->'status') = 'string' and char_length(p_record->>'status') <= 64 then p_record->>'status' else null end,
      'specialties', case
        when jsonb_typeof(p_record->'specialties') = 'array' then (
          select coalesce(jsonb_agg(filtered.value order by filtered.value #>> '{}'), '[]'::jsonb)
          from (
            select item.value
            from jsonb_array_elements(p_record->'specialties') as item(value)
            where jsonb_typeof(item.value) = 'string'
              and char_length(item.value #>> '{}') between 1 and 64
            order by item.value #>> '{}'
            limit 40
          ) filtered
        )
        when jsonb_typeof(p_record->'specialties') = 'string'
          and char_length(p_record->>'specialties') between 1 and 64
          then jsonb_build_array(p_record->'specialties')
        else '[]'::jsonb end,
      'target', case
        when jsonb_typeof(p_record->'target') in ('number', 'string')
          and coalesce(p_record->>'target', '') ~ '^[0-9]{1,6}([.][0-9]{1,4})?$'
          then to_jsonb((p_record->>'target')::numeric)
        else 'null'::jsonb end,
      'createdAt', case
        when jsonb_typeof(p_record->'createdAt') = 'string'
          and p_record->>'createdAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})?)?$'
          then p_record->>'createdAt' else null end,
      'updatedAt', case
        when jsonb_typeof(p_record->'updatedAt') = 'string'
          and p_record->>'updatedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})?)?$'
          then p_record->>'updatedAt' else null end
    )
    when p_view = 'vendors' then jsonb_build_object(
      'id', case when coalesce(p_record->>'id', '') ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$' then p_record->>'id' else null end,
      'vendorCode', case
        when coalesce(p_record->>'vendorCode', p_record->>'recordCode', p_record->>'code', '') ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$'
        then coalesce(p_record->>'vendorCode', p_record->>'recordCode', p_record->>'code') else null end,
      'companyName', case
        when jsonb_typeof(p_record->'companyName') = 'string' then left(p_record->>'companyName', 160)
        when jsonb_typeof(p_record->'company') = 'string' then left(p_record->>'company', 160)
        else null end,
      'status', case when jsonb_typeof(p_record->'status') = 'string' and char_length(p_record->>'status') <= 64 then p_record->>'status' else null end,
      'specialty', case when jsonb_typeof(p_record->'specialty') = 'string' and char_length(p_record->>'specialty') <= 80 then p_record->>'specialty' else null end,
      'commissionPercent', case
        when jsonb_typeof(p_record->'commissionPercent') in ('number', 'string')
          and coalesce(p_record->>'commissionPercent', '') ~ '^[0-9]{1,3}([.][0-9]{1,4})?$'
          and (p_record->>'commissionPercent')::numeric between 0 and 100
          then to_jsonb((p_record->>'commissionPercent')::numeric)
        else 'null'::jsonb end,
      'createdAt', case
        when jsonb_typeof(p_record->'createdAt') = 'string'
          and p_record->>'createdAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})?)?$'
          then p_record->>'createdAt' else null end,
      'updatedAt', case
        when jsonb_typeof(p_record->'updatedAt') = 'string'
          and p_record->>'updatedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})?)?$'
          then p_record->>'updatedAt' else null end
    )
    else '{}'::jsonb
  end;
$function$;

create or replace function public.recruitos_emit_partner_workspace_changes(
  p_tenant_id uuid,
  p_updated_at timestamptz,
  p_view text,
  p_old_rows jsonb,
  p_new_rows jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_new jsonb;
  v_old jsonb;
  v_old_public jsonb;
  v_new_public jsonb;
  v_id text;
  v_event_type text;
  v_resource_type text;
  v_changed_fields jsonb;
  v_event_id uuid;
  v_idempotency_key text;
  v_payload jsonb;
  v_old_rows jsonb;
  v_new_rows jsonb;
begin
  if p_tenant_id is null or p_view is null or p_view not in ('recruiters', 'vendors') or p_updated_at is null then
    return;
  end if;
  v_new_rows := case when p_new_rows is null or p_new_rows = 'null'::jsonb then '[]'::jsonb else p_new_rows end;
  v_old_rows := case when p_old_rows is null or p_old_rows = 'null'::jsonb then '[]'::jsonb else p_old_rows end;
  if jsonb_typeof(v_new_rows) is distinct from 'array'
    or jsonb_typeof(v_old_rows) is distinct from 'array' then
    raise exception 'RecruitOS partner webhook source must be an array' using errcode = '22023';
  end if;
  v_resource_type := case when p_view = 'recruiters' then 'Recruiter' else 'Vendor' end;

  for v_new in select value from jsonb_array_elements(v_new_rows) as rows(value)
  loop
    if jsonb_typeof(v_new) is distinct from 'object' then continue; end if;
    v_id := nullif(btrim(v_new->>'id'), '');
    if v_id is null or v_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}
    v_old := null;
    select item.value into v_old
    from jsonb_array_elements(v_old_rows) as item(value)
    where item.value->>'id' = v_id
    limit 1;
    if v_old is not null and jsonb_typeof(v_old) is distinct from 'object' then v_old := null; end if;
    v_new_public := public.recruitos_partner_public_projection(v_new, p_view);
    v_old_public := case when v_old is null then '{}'::jsonb
      else public.recruitos_partner_public_projection(v_old, p_view) end;
    if v_old is not null and v_old_public is not distinct from v_new_public then continue; end if;

    if v_old is null then
      v_event_type := case when p_view = 'recruiters' then 'recruiter.created' else 'vendor.created' end;
    elsif v_old_public->'status' is distinct from v_new_public->'status' then
      v_event_type := case when p_view = 'recruiters' then 'recruiter.status_changed' else 'vendor.status_changed' end;
    else
      v_event_type := case when p_view = 'recruiters' then 'recruiter.updated' else 'vendor.updated' end;
    end if;

    select coalesce(jsonb_agg(keys.key order by keys.key), '[]'::jsonb)
      into v_changed_fields
    from jsonb_object_keys(v_new_public) as keys(key)
    where v_old_public->keys.key is distinct from v_new_public->keys.key;

    v_event_id := gen_random_uuid();
    v_idempotency_key := 'partner-ws:' || md5(concat_ws(':',
      p_tenant_id::text, p_updated_at::text, p_view, v_id, v_event_type, v_new_public::text
    ));
    v_payload := v_new_public || jsonb_build_object(
      'archived', false,
      'from_status', case when v_old is null then null else v_old_public->>'status' end,
      'to_status', v_new_public->>'status',
      'changed_fields', v_changed_fields,
      'occurred_at', p_updated_at
    );
    perform public.recruitos_enqueue_webhook_event(
      p_tenant_id, null::uuid, v_event_id, v_event_type, v_resource_type, v_id, v_idempotency_key, v_payload
    );
  end loop;

  -- Removed partner rows are soft-archive events, never hard deletes.
  for v_old in select value from jsonb_array_elements(v_old_rows) as rows(value)
  loop
    if jsonb_typeof(v_old) is distinct from 'object' then continue; end if;
    v_id := nullif(btrim(v_old->>'id'), '');
    if v_id is null or char_length(v_id) > 128 then continue; end if;
    if exists (
      select 1 from jsonb_array_elements(v_new_rows) as current_row(value)
      where current_row.value->>'id' = v_id
    ) then
      continue;
    end if;
    v_old_public := public.recruitos_partner_public_projection(v_old, p_view);
    v_event_type := case when p_view = 'recruiters' then 'recruiter.archived' else 'vendor.archived' end;
    v_event_id := gen_random_uuid();
    v_idempotency_key := 'partner-ws:' || md5(concat_ws(':',
      p_tenant_id::text, p_updated_at::text, p_view, v_id, v_event_type, v_old_public::text
    ));
    v_payload := v_old_public || jsonb_build_object(
      'archived', true,
      'from_status', v_old_public->>'status',
      'to_status', v_old_public->>'status',
      'changed_fields', jsonb_build_array('archived'),
      'occurred_at', p_updated_at
    );
    perform public.recruitos_enqueue_webhook_event(
      p_tenant_id, null::uuid, v_event_id, v_event_type, v_resource_type, v_id, v_idempotency_key, v_payload
    );
  end loop;
end;
$function$;

-- Partner lifecycle events are emitted before the generic workspace trigger.
-- The generic trigger therefore omits its older recruiter.updated/vendor.updated
-- compatibility events and cannot double-deliver a profile change.
create or replace function public.recruitos_workspace_webhook_outbox_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_old jsonb := '{}'::jsonb;
  v_new jsonb;
  v_old_data jsonb;
  v_new_data jsonb;
begin
  if new.store_key <> 'workspace' or jsonb_typeof(new.payload) is distinct from 'object' then
    return new;
  end if;
  if tg_op = 'UPDATE' then v_old := old.payload; end if;
  v_new := new.payload;
  v_old_data := case when jsonb_typeof(v_old->'workspaceData') = 'object' then v_old->'workspaceData' else '{}'::jsonb end;
  v_new_data := case when jsonb_typeof(v_new->'workspaceData') = 'object' then v_new->'workspaceData' else '{}'::jsonb end;

  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Client', 'client.created', 'client.updated', v_old->'clients', v_new->'clients');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Requirement', 'requirement.created', 'requirement.updated', v_old->'requirements', v_new->'requirements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Candidate', 'candidate.created', 'candidate.updated', v_old->'candidates', v_new->'candidates');
  perform public.recruitos_emit_interview_workspace_changes(new.tenant_id, new.updated_at, v_old->'interviews', v_new->'interviews');
  perform public.recruitos_emit_submission_workspace_changes(
    new.tenant_id, new.updated_at,
    public.recruitos_flatten_workspace_submissions(v_old),
    public.recruitos_flatten_workspace_submissions(v_new)
  );
  perform public.recruitos_emit_agreement_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Agreements', v_new_data->'Agreements');
  perform public.recruitos_emit_placement_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Placements', v_new_data->'Placements');
  perform public.recruitos_emit_invoice_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Invoices', v_new_data->'Invoices');
  perform public.recruitos_emit_collection_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Collections', v_new_data->'Collections');
  if v_new_data ? 'Recruiters' then
    perform public.recruitos_emit_partner_workspace_changes(new.tenant_id, new.updated_at, 'recruiters', v_old_data->'Recruiters', v_new_data->'Recruiters');
  end if;
  if v_new_data ? 'Vendors' then
    perform public.recruitos_emit_partner_workspace_changes(new.tenant_id, new.updated_at, 'vendors', v_old_data->'Vendors', v_new_data->'Vendors');
  end if;
  return new;
end;
$function$;

revoke all on function public.recruitos_partner_public_projection(jsonb,text)
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_emit_partner_workspace_changes(uuid,timestamptz,text,jsonb,jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_workspace_webhook_outbox_trigger()
  from public, anon, authenticated, service_role;

comment on function public.recruitos_emit_partner_workspace_changes(uuid,timestamptz,text,jsonb,jsonb) is
  'Emits tenant-scoped recruiter/vendor create, update, status-change and archive webhooks from the workspace transaction using an explicit non-contact projection and idempotency key.';
comment on trigger recruitos_workspace_webhook_outbox on public.workspace_stores is
  'Emits transactional domain webhooks; recruiter/vendor events use the privacy-minimized partner lifecycle classifier instead of generic update events.';

    or p_secret_key_version is distinct from 1 then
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
revoke all on function public.recruitos_create_webhook_subscription(uuid,uuid,uuid,text,text,text,text[],text,text,text,integer)
  from public, anon, authenticated;
grant execute on function public.recruitos_create_webhook_subscription(uuid,uuid,uuid,text,text,text,text[],text,text,text,integer)
  to service_role;

-- Canonical, privacy-minimized projection used for partner webhook classification.
create or replace function public.recruitos_partner_public_projection(p_record jsonb, p_view text)
returns jsonb
language sql
immutable
set search_path = pg_catalog, pg_temp
as $function$
  select case
    when p_view = 'recruiters' then jsonb_build_object(
      'id', p_record->>'id',
      'recruiterCode', coalesce(p_record->>'recruiterCode', p_record->>'recordCode', p_record->>'code'),
      'status', p_record->>'status',
      'specialties', case
        when jsonb_typeof(p_record->'specialties') = 'array' then p_record->'specialties'
        when jsonb_typeof(p_record->'specialties') = 'string' then jsonb_build_array(p_record->'specialties')
        else '[]'::jsonb end,
      'target', case when p_record ? 'target' then p_record->'target' else 'null'::jsonb end,
      'createdAt', p_record->>'createdAt',
      'updatedAt', p_record->>'updatedAt'
    )
    when p_view = 'vendors' then jsonb_build_object(
      'id', p_record->>'id',
      'vendorCode', coalesce(p_record->>'vendorCode', p_record->>'recordCode', p_record->>'code'),
      'companyName', coalesce(p_record->>'companyName', p_record->>'company'),
      'status', p_record->>'status',
      'specialty', p_record->>'specialty',
      'commissionPercent', case when p_record ? 'commissionPercent' then p_record->'commissionPercent' else 'null'::jsonb end,
      'createdAt', p_record->>'createdAt',
      'updatedAt', p_record->>'updatedAt'
    )
    else '{}'::jsonb
  end;
$function$;

create or replace function public.recruitos_emit_partner_workspace_changes(
  p_tenant_id uuid,
  p_updated_at timestamptz,
  p_view text,
  p_old_rows jsonb,
  p_new_rows jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_new jsonb;
  v_old jsonb;
  v_old_public jsonb;
  v_new_public jsonb;
  v_id text;
  v_event_type text;
  v_resource_type text;
  v_changed_fields jsonb;
  v_event_id uuid;
  v_idempotency_key text;
  v_payload jsonb;
begin
  if p_tenant_id is null or p_view not in ('recruiters', 'vendors') or p_updated_at is null then
    return;
  end if;
  if jsonb_typeof(coalesce(p_new_rows, '[]'::jsonb)) is distinct from 'array'
    or jsonb_typeof(coalesce(p_old_rows, '[]'::jsonb)) is distinct from 'array' then
    raise exception 'RecruitOS partner webhook source must be an array' using errcode = '22023';
  end if;
  v_resource_type := case when p_view = 'recruiters' then 'Recruiter' else 'Vendor' end;

  for v_new in select value from jsonb_array_elements(v_new_rows) as rows(value)
  loop
    if jsonb_typeof(v_new) is distinct from 'object' then continue; end if;
    v_id := nullif(btrim(v_new->>'id'), '');
    if v_id is null or char_length(v_id) > 128 then continue; end if;
    v_old := null;
    select item.value into v_old
    from jsonb_array_elements(v_old_rows) as item(value)
    where item.value->>'id' = v_id
    limit 1;
    if v_old is not null and jsonb_typeof(v_old) is distinct from 'object' then v_old := null; end if;
    v_new_public := public.recruitos_partner_public_projection(v_new, p_view);
    v_old_public := case when v_old is null then '{}'::jsonb
      else public.recruitos_partner_public_projection(v_old, p_view) end;
    if v_old is not null and v_old_public is not distinct from v_new_public then continue; end if;

    if v_old is null then
      v_event_type := case when p_view = 'recruiters' then 'recruiter.created' else 'vendor.created' end;
    elsif v_old_public->'status' is distinct from v_new_public->'status' then
      v_event_type := case when p_view = 'recruiters' then 'recruiter.status_changed' else 'vendor.status_changed' end;
    else
      v_event_type := case when p_view = 'recruiters' then 'recruiter.updated' else 'vendor.updated' end;
    end if;

    select coalesce(jsonb_agg(keys.key order by keys.key), '[]'::jsonb)
      into v_changed_fields
    from jsonb_object_keys(v_new_public) as keys(key)
    where v_old_public->keys.key is distinct from v_new_public->keys.key;

    v_event_id := gen_random_uuid();
    v_idempotency_key := 'partner-ws:' || md5(concat_ws(':',
      p_tenant_id::text, p_updated_at::text, p_view, v_id, v_event_type, v_new_public::text
    ));
    v_payload := v_new_public || jsonb_build_object(
      'archived', false,
      'from_status', case when v_old is null then null else v_old_public->>'status' end,
      'to_status', v_new_public->>'status',
      'changed_fields', v_changed_fields,
      'occurred_at', p_updated_at
    );
    perform public.recruitos_enqueue_webhook_event(
      p_tenant_id, null::uuid, v_event_id, v_event_type, v_resource_type, v_id, v_idempotency_key, v_payload
    );
  end loop;

  -- Removed partner rows are soft-archive events, never hard deletes.
  for v_old in select value from jsonb_array_elements(v_old_rows) as rows(value)
  loop
    if jsonb_typeof(v_old) is distinct from 'object' then continue; end if;
    v_id := nullif(btrim(v_old->>'id'), '');
    if v_id is null or char_length(v_id) > 128 then continue; end if;
    if exists (
      select 1 from jsonb_array_elements(v_new_rows) as current_row(value)
      where current_row.value->>'id' = v_id
    ) then
      continue;
    end if;
    v_old_public := public.recruitos_partner_public_projection(v_old, p_view);
    v_event_type := case when p_view = 'recruiters' then 'recruiter.archived' else 'vendor.archived' end;
    v_event_id := gen_random_uuid();
    v_idempotency_key := 'partner-ws:' || md5(concat_ws(':',
      p_tenant_id::text, p_updated_at::text, p_view, v_id, v_event_type, v_old_public::text
    ));
    v_payload := v_old_public || jsonb_build_object(
      'archived', true,
      'from_status', v_old_public->>'status',
      'to_status', v_old_public->>'status',
      'changed_fields', jsonb_build_array('archived'),
      'occurred_at', p_updated_at
    );
    perform public.recruitos_enqueue_webhook_event(
      p_tenant_id, null::uuid, v_event_id, v_event_type, v_resource_type, v_id, v_idempotency_key, v_payload
    );
  end loop;
end;
$function$;

-- Partner lifecycle events are emitted before the generic workspace trigger.
-- The generic trigger therefore omits its older recruiter.updated/vendor.updated
-- compatibility events and cannot double-deliver a profile change.
create or replace function public.recruitos_workspace_webhook_outbox_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_old jsonb := '{}'::jsonb;
  v_new jsonb;
  v_old_data jsonb;
  v_new_data jsonb;
begin
  if new.store_key <> 'workspace' or jsonb_typeof(new.payload) is distinct from 'object' then
    return new;
  end if;
  if tg_op = 'UPDATE' then v_old := old.payload; end if;
  v_new := new.payload;
  v_old_data := case when jsonb_typeof(v_old->'workspaceData') = 'object' then v_old->'workspaceData' else '{}'::jsonb end;
  v_new_data := case when jsonb_typeof(v_new->'workspaceData') = 'object' then v_new->'workspaceData' else '{}'::jsonb end;

  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Client', 'client.created', 'client.updated', v_old->'clients', v_new->'clients');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Requirement', 'requirement.created', 'requirement.updated', v_old->'requirements', v_new->'requirements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Candidate', 'candidate.created', 'candidate.updated', v_old->'candidates', v_new->'candidates');
  perform public.recruitos_emit_interview_workspace_changes(new.tenant_id, new.updated_at, v_old->'interviews', v_new->'interviews');
  perform public.recruitos_emit_submission_workspace_changes(
    new.tenant_id, new.updated_at,
    public.recruitos_flatten_workspace_submissions(v_old),
    public.recruitos_flatten_workspace_submissions(v_new)
  );
  perform public.recruitos_emit_agreement_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Agreements', v_new_data->'Agreements');
  perform public.recruitos_emit_placement_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Placements', v_new_data->'Placements');
  perform public.recruitos_emit_invoice_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Invoices', v_new_data->'Invoices');
  perform public.recruitos_emit_collection_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Collections', v_new_data->'Collections');
  if v_new_data ? 'Recruiters' then
    perform public.recruitos_emit_partner_workspace_changes(new.tenant_id, new.updated_at, 'recruiters', v_old_data->'Recruiters', v_new_data->'Recruiters');
  end if;
  if v_new_data ? 'Vendors' then
    perform public.recruitos_emit_partner_workspace_changes(new.tenant_id, new.updated_at, 'vendors', v_old_data->'Vendors', v_new_data->'Vendors');
  end if;
  return new;
end;
$function$;

revoke all on function public.recruitos_partner_public_projection(jsonb,text)
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_emit_partner_workspace_changes(uuid,timestamptz,text,jsonb,jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_workspace_webhook_outbox_trigger()
  from public, anon, authenticated, service_role;

comment on function public.recruitos_emit_partner_workspace_changes(uuid,timestamptz,text,jsonb,jsonb) is
  'Emits tenant-scoped recruiter/vendor create, update, status-change and archive webhooks from the workspace transaction using an explicit non-contact projection and idempotency key.';
comment on trigger recruitos_workspace_webhook_outbox on public.workspace_stores is
  'Emits transactional domain webhooks; recruiter/vendor events use the privacy-minimized partner lifecycle classifier instead of generic update events.';
 then continue; end if;
    v_old := null;
    select item.value into v_old
    from jsonb_array_elements(v_old_rows) as item(value)
    where item.value->>'id' = v_id
    limit 1;
    if v_old is not null and jsonb_typeof(v_old) is distinct from 'object' then v_old := null; end if;
    v_new_public := public.recruitos_partner_public_projection(v_new, p_view);
    v_old_public := case when v_old is null then '{}'::jsonb
      else public.recruitos_partner_public_projection(v_old, p_view) end;
    if v_old is not null and v_old_public is not distinct from v_new_public then continue; end if;

    if v_old is null then
      v_event_type := case when p_view = 'recruiters' then 'recruiter.created' else 'vendor.created' end;
    elsif v_old_public->'status' is distinct from v_new_public->'status' then
      v_event_type := case when p_view = 'recruiters' then 'recruiter.status_changed' else 'vendor.status_changed' end;
    else
      v_event_type := case when p_view = 'recruiters' then 'recruiter.updated' else 'vendor.updated' end;
    end if;

    select coalesce(jsonb_agg(keys.key order by keys.key), '[]'::jsonb)
      into v_changed_fields
    from jsonb_object_keys(v_new_public) as keys(key)
    where v_old_public->keys.key is distinct from v_new_public->keys.key;

    v_event_id := gen_random_uuid();
    v_idempotency_key := 'partner-ws:' || md5(concat_ws(':',
      p_tenant_id::text, p_updated_at::text, p_view, v_id, v_event_type, v_new_public::text
    ));
    v_payload := v_new_public || jsonb_build_object(
      'archived', false,
      'from_status', case when v_old is null then null else v_old_public->>'status' end,
      'to_status', v_new_public->>'status',
      'changed_fields', v_changed_fields,
      'occurred_at', p_updated_at
    );
    perform public.recruitos_enqueue_webhook_event(
      p_tenant_id, null::uuid, v_event_id, v_event_type, v_resource_type, v_id, v_idempotency_key, v_payload
    );
  end loop;

  -- Removed partner rows are soft-archive events, never hard deletes.
  for v_old in select value from jsonb_array_elements(v_old_rows) as rows(value)
  loop
    if jsonb_typeof(v_old) is distinct from 'object' then continue; end if;
    v_id := nullif(btrim(v_old->>'id'), '');
    if v_id is null or char_length(v_id) > 128 then continue; end if;
    if exists (
      select 1 from jsonb_array_elements(v_new_rows) as current_row(value)
      where current_row.value->>'id' = v_id
    ) then
      continue;
    end if;
    v_old_public := public.recruitos_partner_public_projection(v_old, p_view);
    v_event_type := case when p_view = 'recruiters' then 'recruiter.archived' else 'vendor.archived' end;
    v_event_id := gen_random_uuid();
    v_idempotency_key := 'partner-ws:' || md5(concat_ws(':',
      p_tenant_id::text, p_updated_at::text, p_view, v_id, v_event_type, v_old_public::text
    ));
    v_payload := v_old_public || jsonb_build_object(
      'archived', true,
      'from_status', v_old_public->>'status',
      'to_status', v_old_public->>'status',
      'changed_fields', jsonb_build_array('archived'),
      'occurred_at', p_updated_at
    );
    perform public.recruitos_enqueue_webhook_event(
      p_tenant_id, null::uuid, v_event_id, v_event_type, v_resource_type, v_id, v_idempotency_key, v_payload
    );
  end loop;
end;
$function$;

-- Partner lifecycle events are emitted before the generic workspace trigger.
-- The generic trigger therefore omits its older recruiter.updated/vendor.updated
-- compatibility events and cannot double-deliver a profile change.
create or replace function public.recruitos_workspace_webhook_outbox_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_old jsonb := '{}'::jsonb;
  v_new jsonb;
  v_old_data jsonb;
  v_new_data jsonb;
begin
  if new.store_key <> 'workspace' or jsonb_typeof(new.payload) is distinct from 'object' then
    return new;
  end if;
  if tg_op = 'UPDATE' then v_old := old.payload; end if;
  v_new := new.payload;
  v_old_data := case when jsonb_typeof(v_old->'workspaceData') = 'object' then v_old->'workspaceData' else '{}'::jsonb end;
  v_new_data := case when jsonb_typeof(v_new->'workspaceData') = 'object' then v_new->'workspaceData' else '{}'::jsonb end;

  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Client', 'client.created', 'client.updated', v_old->'clients', v_new->'clients');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Requirement', 'requirement.created', 'requirement.updated', v_old->'requirements', v_new->'requirements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Candidate', 'candidate.created', 'candidate.updated', v_old->'candidates', v_new->'candidates');
  perform public.recruitos_emit_interview_workspace_changes(new.tenant_id, new.updated_at, v_old->'interviews', v_new->'interviews');
  perform public.recruitos_emit_submission_workspace_changes(
    new.tenant_id, new.updated_at,
    public.recruitos_flatten_workspace_submissions(v_old),
    public.recruitos_flatten_workspace_submissions(v_new)
  );
  perform public.recruitos_emit_agreement_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Agreements', v_new_data->'Agreements');
  perform public.recruitos_emit_placement_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Placements', v_new_data->'Placements');
  perform public.recruitos_emit_invoice_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Invoices', v_new_data->'Invoices');
  perform public.recruitos_emit_collection_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Collections', v_new_data->'Collections');
  if v_new_data ? 'Recruiters' then
    perform public.recruitos_emit_partner_workspace_changes(new.tenant_id, new.updated_at, 'recruiters', v_old_data->'Recruiters', v_new_data->'Recruiters');
  end if;
  if v_new_data ? 'Vendors' then
    perform public.recruitos_emit_partner_workspace_changes(new.tenant_id, new.updated_at, 'vendors', v_old_data->'Vendors', v_new_data->'Vendors');
  end if;
  return new;
end;
$function$;

revoke all on function public.recruitos_partner_public_projection(jsonb,text)
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_emit_partner_workspace_changes(uuid,timestamptz,text,jsonb,jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_workspace_webhook_outbox_trigger()
  from public, anon, authenticated, service_role;

comment on function public.recruitos_emit_partner_workspace_changes(uuid,timestamptz,text,jsonb,jsonb) is
  'Emits tenant-scoped recruiter/vendor create, update, status-change and archive webhooks from the workspace transaction using an explicit non-contact projection and idempotency key.';
comment on trigger recruitos_workspace_webhook_outbox on public.workspace_stores is
  'Emits transactional domain webhooks; recruiter/vendor events use the privacy-minimized partner lifecycle classifier instead of generic update events.';

    or p_secret_key_version is distinct from 1 then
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
revoke all on function public.recruitos_create_webhook_subscription(uuid,uuid,uuid,text,text,text,text[],text,text,text,integer)
  from public, anon, authenticated;
grant execute on function public.recruitos_create_webhook_subscription(uuid,uuid,uuid,text,text,text,text[],text,text,text,integer)
  to service_role;

-- Canonical, privacy-minimized projection used for partner webhook classification.
create or replace function public.recruitos_partner_public_projection(p_record jsonb, p_view text)
returns jsonb
language sql
immutable
set search_path = pg_catalog, pg_temp
as $function$
  select case
    when p_view = 'recruiters' then jsonb_build_object(
      'id', p_record->>'id',
      'recruiterCode', coalesce(p_record->>'recruiterCode', p_record->>'recordCode', p_record->>'code'),
      'status', p_record->>'status',
      'specialties', case
        when jsonb_typeof(p_record->'specialties') = 'array' then p_record->'specialties'
        when jsonb_typeof(p_record->'specialties') = 'string' then jsonb_build_array(p_record->'specialties')
        else '[]'::jsonb end,
      'target', case when p_record ? 'target' then p_record->'target' else 'null'::jsonb end,
      'createdAt', p_record->>'createdAt',
      'updatedAt', p_record->>'updatedAt'
    )
    when p_view = 'vendors' then jsonb_build_object(
      'id', p_record->>'id',
      'vendorCode', coalesce(p_record->>'vendorCode', p_record->>'recordCode', p_record->>'code'),
      'companyName', coalesce(p_record->>'companyName', p_record->>'company'),
      'status', p_record->>'status',
      'specialty', p_record->>'specialty',
      'commissionPercent', case when p_record ? 'commissionPercent' then p_record->'commissionPercent' else 'null'::jsonb end,
      'createdAt', p_record->>'createdAt',
      'updatedAt', p_record->>'updatedAt'
    )
    else '{}'::jsonb
  end;
$function$;

create or replace function public.recruitos_emit_partner_workspace_changes(
  p_tenant_id uuid,
  p_updated_at timestamptz,
  p_view text,
  p_old_rows jsonb,
  p_new_rows jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_new jsonb;
  v_old jsonb;
  v_old_public jsonb;
  v_new_public jsonb;
  v_id text;
  v_event_type text;
  v_resource_type text;
  v_changed_fields jsonb;
  v_event_id uuid;
  v_idempotency_key text;
  v_payload jsonb;
begin
  if p_tenant_id is null or p_view not in ('recruiters', 'vendors') or p_updated_at is null then
    return;
  end if;
  if jsonb_typeof(coalesce(p_new_rows, '[]'::jsonb)) is distinct from 'array'
    or jsonb_typeof(coalesce(p_old_rows, '[]'::jsonb)) is distinct from 'array' then
    raise exception 'RecruitOS partner webhook source must be an array' using errcode = '22023';
  end if;
  v_resource_type := case when p_view = 'recruiters' then 'Recruiter' else 'Vendor' end;

  for v_new in select value from jsonb_array_elements(v_new_rows) as rows(value)
  loop
    if jsonb_typeof(v_new) is distinct from 'object' then continue; end if;
    v_id := nullif(btrim(v_new->>'id'), '');
    if v_id is null or char_length(v_id) > 128 then continue; end if;
    v_old := null;
    select item.value into v_old
    from jsonb_array_elements(v_old_rows) as item(value)
    where item.value->>'id' = v_id
    limit 1;
    if v_old is not null and jsonb_typeof(v_old) is distinct from 'object' then v_old := null; end if;
    v_new_public := public.recruitos_partner_public_projection(v_new, p_view);
    v_old_public := case when v_old is null then '{}'::jsonb
      else public.recruitos_partner_public_projection(v_old, p_view) end;
    if v_old is not null and v_old_public is not distinct from v_new_public then continue; end if;

    if v_old is null then
      v_event_type := case when p_view = 'recruiters' then 'recruiter.created' else 'vendor.created' end;
    elsif v_old_public->'status' is distinct from v_new_public->'status' then
      v_event_type := case when p_view = 'recruiters' then 'recruiter.status_changed' else 'vendor.status_changed' end;
    else
      v_event_type := case when p_view = 'recruiters' then 'recruiter.updated' else 'vendor.updated' end;
    end if;

    select coalesce(jsonb_agg(keys.key order by keys.key), '[]'::jsonb)
      into v_changed_fields
    from jsonb_object_keys(v_new_public) as keys(key)
    where v_old_public->keys.key is distinct from v_new_public->keys.key;

    v_event_id := gen_random_uuid();
    v_idempotency_key := 'partner-ws:' || md5(concat_ws(':',
      p_tenant_id::text, p_updated_at::text, p_view, v_id, v_event_type, v_new_public::text
    ));
    v_payload := v_new_public || jsonb_build_object(
      'archived', false,
      'from_status', case when v_old is null then null else v_old_public->>'status' end,
      'to_status', v_new_public->>'status',
      'changed_fields', v_changed_fields,
      'occurred_at', p_updated_at
    );
    perform public.recruitos_enqueue_webhook_event(
      p_tenant_id, null::uuid, v_event_id, v_event_type, v_resource_type, v_id, v_idempotency_key, v_payload
    );
  end loop;

  -- Removed partner rows are soft-archive events, never hard deletes.
  for v_old in select value from jsonb_array_elements(v_old_rows) as rows(value)
  loop
    if jsonb_typeof(v_old) is distinct from 'object' then continue; end if;
    v_id := nullif(btrim(v_old->>'id'), '');
    if v_id is null or char_length(v_id) > 128 then continue; end if;
    if exists (
      select 1 from jsonb_array_elements(v_new_rows) as current_row(value)
      where current_row.value->>'id' = v_id
    ) then
      continue;
    end if;
    v_old_public := public.recruitos_partner_public_projection(v_old, p_view);
    v_event_type := case when p_view = 'recruiters' then 'recruiter.archived' else 'vendor.archived' end;
    v_event_id := gen_random_uuid();
    v_idempotency_key := 'partner-ws:' || md5(concat_ws(':',
      p_tenant_id::text, p_updated_at::text, p_view, v_id, v_event_type, v_old_public::text
    ));
    v_payload := v_old_public || jsonb_build_object(
      'archived', true,
      'from_status', v_old_public->>'status',
      'to_status', v_old_public->>'status',
      'changed_fields', jsonb_build_array('archived'),
      'occurred_at', p_updated_at
    );
    perform public.recruitos_enqueue_webhook_event(
      p_tenant_id, null::uuid, v_event_id, v_event_type, v_resource_type, v_id, v_idempotency_key, v_payload
    );
  end loop;
end;
$function$;

-- Partner lifecycle events are emitted before the generic workspace trigger.
-- The generic trigger therefore omits its older recruiter.updated/vendor.updated
-- compatibility events and cannot double-deliver a profile change.
create or replace function public.recruitos_workspace_webhook_outbox_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_old jsonb := '{}'::jsonb;
  v_new jsonb;
  v_old_data jsonb;
  v_new_data jsonb;
begin
  if new.store_key <> 'workspace' or jsonb_typeof(new.payload) is distinct from 'object' then
    return new;
  end if;
  if tg_op = 'UPDATE' then v_old := old.payload; end if;
  v_new := new.payload;
  v_old_data := case when jsonb_typeof(v_old->'workspaceData') = 'object' then v_old->'workspaceData' else '{}'::jsonb end;
  v_new_data := case when jsonb_typeof(v_new->'workspaceData') = 'object' then v_new->'workspaceData' else '{}'::jsonb end;

  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Client', 'client.created', 'client.updated', v_old->'clients', v_new->'clients');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Requirement', 'requirement.created', 'requirement.updated', v_old->'requirements', v_new->'requirements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Candidate', 'candidate.created', 'candidate.updated', v_old->'candidates', v_new->'candidates');
  perform public.recruitos_emit_interview_workspace_changes(new.tenant_id, new.updated_at, v_old->'interviews', v_new->'interviews');
  perform public.recruitos_emit_submission_workspace_changes(
    new.tenant_id, new.updated_at,
    public.recruitos_flatten_workspace_submissions(v_old),
    public.recruitos_flatten_workspace_submissions(v_new)
  );
  perform public.recruitos_emit_agreement_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Agreements', v_new_data->'Agreements');
  perform public.recruitos_emit_placement_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Placements', v_new_data->'Placements');
  perform public.recruitos_emit_invoice_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Invoices', v_new_data->'Invoices');
  perform public.recruitos_emit_collection_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Collections', v_new_data->'Collections');
  if v_new_data ? 'Recruiters' then
    perform public.recruitos_emit_partner_workspace_changes(new.tenant_id, new.updated_at, 'recruiters', v_old_data->'Recruiters', v_new_data->'Recruiters');
  end if;
  if v_new_data ? 'Vendors' then
    perform public.recruitos_emit_partner_workspace_changes(new.tenant_id, new.updated_at, 'vendors', v_old_data->'Vendors', v_new_data->'Vendors');
  end if;
  return new;
end;
$function$;

revoke all on function public.recruitos_partner_public_projection(jsonb,text)
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_emit_partner_workspace_changes(uuid,timestamptz,text,jsonb,jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_workspace_webhook_outbox_trigger()
  from public, anon, authenticated, service_role;

comment on function public.recruitos_emit_partner_workspace_changes(uuid,timestamptz,text,jsonb,jsonb) is
  'Emits tenant-scoped recruiter/vendor create, update, status-change and archive webhooks from the workspace transaction using an explicit non-contact projection and idempotency key.';
comment on trigger recruitos_workspace_webhook_outbox on public.workspace_stores is
  'Emits transactional domain webhooks; recruiter/vendor events use the privacy-minimized partner lifecycle classifier instead of generic update events.';
