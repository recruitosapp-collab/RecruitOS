-- Emit minimized domain webhook events in the same transaction as workspace snapshot writes.
-- The outbox is populated by the database trigger, not by a best-effort post-write HTTP call.

create or replace function public.recruitos_flatten_workspace_submissions(p_workspace jsonb)
returns jsonb
language sql
immutable
security definer
set search_path = pg_catalog, pg_temp
as $function$
  select case
    when jsonb_typeof(p_workspace->'submissions') = 'array' then p_workspace->'submissions'
    else coalesce((
      select jsonb_agg(submission.value || jsonb_build_object('candidateId', candidate.value->>'id'))
      from jsonb_array_elements(
        case when jsonb_typeof(p_workspace->'candidates') = 'array' then p_workspace->'candidates' else '[]'::jsonb end
      ) candidate(value)
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(candidate.value->'submissions') = 'array' then candidate.value->'submissions' else '[]'::jsonb end
      ) submission(value)
    ), '[]'::jsonb)
  end;
$function$;

create or replace function public.recruitos_emit_webhook_array_changes(
  p_tenant_id uuid,
  p_updated_at timestamptz,
  p_resource_type text,
  p_created_event text,
  p_updated_event text,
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
  v_id text;
  v_event_type text;
  v_fields jsonb;
  v_old_status text;
  v_new_status text;
  v_old_received_amount numeric;
  v_new_received_amount numeric;
  v_old_consent text;
  v_new_consent text;
  v_event_id uuid;
  v_idempotency_key text;
begin
  for v_new in
    select value
    from jsonb_array_elements(case when jsonb_typeof(p_new_rows) = 'array' then p_new_rows else '[]'::jsonb end)
  loop
    v_id := coalesce(v_new->>'id', v_new->>'submissionId');
    if v_id is null or length(v_id) not between 1 and 256 then continue; end if;

    v_old := null;
    select value into v_old
    from jsonb_array_elements(case when jsonb_typeof(p_old_rows) = 'array' then p_old_rows else '[]'::jsonb end)
    where coalesce(value->>'id', value->>'submissionId') = v_id
    limit 1;

    v_old_status := lower(coalesce(v_old->>'status', ''));
    v_new_status := lower(coalesce(v_new->>'status', ''));
    v_old_consent := lower(coalesce(v_old->>'consentStatus', v_old->>'consent_status', ''));
    v_new_consent := lower(coalesce(v_new->>'consentStatus', v_new->>'consent_status', ''));
    v_old_received_amount := case when coalesce(v_old->>'received', '') ~ '^-?[0-9]+([.][0-9]+)?$' then (v_old->>'received')::numeric else 0 end;
    v_new_received_amount := case when coalesce(v_new->>'received', '') ~ '^-?[0-9]+([.][0-9]+)?$' then (v_new->>'received')::numeric else 0 end;

    if p_resource_type = 'Collection' then
      if v_old is null then
        if v_new_status not in ('received', 'collected', 'paid', 'success', 'succeeded')
          and coalesce(v_new->>'receivedAt', v_new->>'received_at') is null
          and v_new_received_amount <= 0 then continue; end if;
        v_event_type := p_created_event;
      elsif v_old is distinct from v_new then
        if (v_new_status in ('received', 'collected', 'paid', 'success', 'succeeded')
            and v_old_status not in ('received', 'collected', 'paid', 'success', 'succeeded'))
          or (coalesce(v_new->>'receivedAt', v_new->>'received_at') is not null
              and coalesce(v_old->>'receivedAt', v_old->>'received_at') is null)
          or v_new_received_amount > v_old_received_amount then
          v_event_type := p_updated_event;
        else
          continue;
        end if;
      else
        continue;
      end if;
    elsif v_old is null then
      v_event_type := p_created_event;
    elsif v_old is distinct from v_new then
      v_event_type := p_updated_event;
      if p_resource_type = 'Submission' then
        if coalesce(v_old->>'stage', '') = coalesce(v_new->>'stage', '') then continue; end if;
        v_event_type := 'submission.stage_changed';
      elsif p_resource_type = 'Agreement' and v_old_status is distinct from v_new_status then
        v_event_type := 'agreement.status_changed';
      elsif p_resource_type = 'Invoice' and v_old_status is distinct from v_new_status then
        v_event_type := 'invoice.status_changed';
      elsif p_resource_type = 'Interview' and v_new_status in ('completed', 'complete') then
        v_event_type := 'interview.completed';
      elsif p_resource_type = 'Placement' and v_new_status in ('joined', 'started') then
        v_event_type := 'placement.joined';
      elsif p_resource_type = 'Candidate'
        and v_new_consent in ('withdrawn', 'revoked', 'denied')
        and v_old_consent not in ('withdrawn', 'revoked', 'denied') then
        v_event_type := 'candidate.consent_withdrawn';
      end if;
    else
      continue;
    end if;

    if v_event_type is null then continue; end if;
    select coalesce(jsonb_agg(field_name order by field_name), '[]'::jsonb) into v_fields
    from (
      select jsonb_object_keys(coalesce(v_old, '{}'::jsonb) || v_new) as field_name
    ) fields
    where v_old->field_name is distinct from v_new->field_name;

    v_event_id := gen_random_uuid();
    v_idempotency_key := 'ws:' || md5(concat_ws(':', p_tenant_id::text, p_updated_at::text, p_resource_type, v_id, v_event_type));
    perform public.recruitos_enqueue_webhook_event(
      p_tenant_id,
      null,
      v_event_id,
      v_event_type,
      p_resource_type,
      v_id,
      v_idempotency_key,
      jsonb_build_object(
        'id', v_id,
        'changed_fields', v_fields,
        'status', v_new->>'status',
        'stage', v_new->>'stage',
        'client_id', coalesce(v_new->>'clientId', v_new->>'client_id'),
        'requirement_id', coalesce(v_new->>'requirementId', v_new->>'requirement_id'),
        'candidate_id', coalesce(v_new->>'candidateId', v_new->>'candidate_id')
      )
    );
  end loop;
end;
$function$;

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
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Interview', 'interview.scheduled', 'interview.updated', v_old->'interviews', v_new->'interviews');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Submission', 'submission.created', 'submission.stage_changed',
    public.recruitos_flatten_workspace_submissions(v_old), public.recruitos_flatten_workspace_submissions(v_new));

  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Agreement', 'agreement.created', 'agreement.updated', v_old_data->'Agreements', v_new_data->'Agreements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Placement', 'placement.created', 'placement.updated', v_old_data->'Placements', v_new_data->'Placements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Invoice', 'invoice.created', 'invoice.updated', v_old_data->'Invoices', v_new_data->'Invoices');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Collection', 'collection.received', 'collection.received', v_old_data->'Collections', v_new_data->'Collections');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Recruiter', 'recruiter.updated', 'recruiter.updated', v_old_data->'Recruiters', v_new_data->'Recruiters');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Vendor', 'vendor.updated', 'vendor.updated', v_old_data->'Vendors', v_new_data->'Vendors');
  return new;
end;
$function$;

drop trigger if exists recruitos_workspace_webhook_outbox on public.workspace_stores;
create trigger recruitos_workspace_webhook_outbox
after insert or update on public.workspace_stores
for each row
when (new.store_key = 'workspace')
execute function public.recruitos_workspace_webhook_outbox_trigger();

revoke all on function public.recruitos_flatten_workspace_submissions(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_emit_webhook_array_changes(uuid, timestamptz, text, text, text, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_workspace_webhook_outbox_trigger() from public, anon, authenticated, service_role;

comment on trigger recruitos_workspace_webhook_outbox on public.workspace_stores is
  'Creates minimized, idempotent tenant webhook outbox events inside the same transaction as workspace writes.';

-- Revoking or deleting an owner/member automatically disables credentials and
-- subscriptions created by that identity. This closes stale-session/API-key gaps.
create or replace function public.recruitos_revoke_integrations_on_membership_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_tenant_id uuid;
  v_user_id text;
  v_id uuid;
begin
  if tg_op = 'UPDATE' and new.status = 'active' and old.status = 'active'
    and new.role_key is not distinct from old.role_key then return new; end if;
  if tg_op = 'DELETE' then
    v_tenant_id := old.tenant_id;
    v_user_id := old.user_id;
  else
    v_tenant_id := new.tenant_id;
    v_user_id := new.user_id;
  end if;

  for v_id in
    update public.recruitos_public_api_keys
    set revoked_at = now()
    where tenant_id = v_tenant_id and created_by::text = v_user_id and revoked_at is null
    returning id
  loop
    insert into public.recruitos_integration_audit_events (tenant_id, api_key_id, action, resource_id, metadata)
    values (v_tenant_id, v_id, 'api_key.revoked', v_id, jsonb_build_object('reason', 'owner_membership_inactive'));
  end loop;

  for v_id in
    update public.recruitos_webhook_subscriptions
    set active = false, revoked_at = now(), updated_at = now()
    where tenant_id = v_tenant_id and created_by::text = v_user_id and active = true and revoked_at is null
    returning id
  loop
    update public.recruitos_webhook_deliveries
    set status = 'failed', last_error_code = 'OWNER_MEMBERSHIP_INACTIVE',
        claim_token = null, claimed_until = null, updated_at = now()
    where tenant_id = v_tenant_id and subscription_id = v_id
      and status in ('pending', 'retrying', 'processing');
    insert into public.recruitos_integration_audit_events (tenant_id, action, resource_id, metadata)
    values (v_tenant_id, 'webhook.revoked', v_id, jsonb_build_object('reason', 'owner_membership_inactive'));
  end loop;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;

drop trigger if exists recruitos_revoke_integrations_on_membership_change on public.workspace_memberships;
create trigger recruitos_revoke_integrations_on_membership_change
after update or delete on public.workspace_memberships
for each row
execute function public.recruitos_revoke_integrations_on_membership_change();

revoke all on function public.recruitos_revoke_integrations_on_membership_change() from public, anon, authenticated, service_role;
