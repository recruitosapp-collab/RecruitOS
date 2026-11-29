-- DISPOSABLE STAGING ONLY. Reset the database after any invoice webhook has been persisted.
do $rollback_guard$
begin
  if exists (
    select 1 from public.recruitos_webhook_events
    where idempotency_key like 'invoice-event:%'
      or idempotency_key like 'invoice-adjustment-event:%'
      or event_type = 'invoice.adjustment.status_changed'
  ) or exists (
    select 1 from public.recruitos_webhook_subscriptions
    where 'invoice.adjustment.status_changed' = any(event_types)
  ) then
    raise exception 'Reset the disposable staging database before rolling back persisted invoice webhook events or subscriptions.';
  end if;
end;
$rollback_guard$;

drop trigger if exists recruitos_invoice_event_webhook_outbox on public.invoice_events;
drop trigger if exists recruitos_invoice_adjustment_event_webhook_outbox on public.invoice_adjustment_events;

-- Restore the workspace dispatcher from the preceding payment-outbox migration.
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
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Invoice', 'invoice.created', 'invoice.updated', v_old_data->'Invoices', v_new_data->'Invoices');
  perform public.recruitos_emit_collection_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Collections', v_new_data->'Collections');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Recruiter', 'recruiter.updated', 'recruiter.updated', v_old_data->'Recruiters', v_new_data->'Recruiters');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Vendor', 'vendor.updated', 'vendor.updated', v_old_data->'Vendors', v_new_data->'Vendors');
  return new;
end;
$function$;

revoke all on function public.recruitos_workspace_webhook_outbox_trigger()
  from public, anon, authenticated, service_role;
drop function if exists public.recruitos_invoice_event_webhook_outbox_trigger();
drop function if exists public.recruitos_invoice_adjustment_event_webhook_outbox_trigger();
drop function if exists public.recruitos_replace_generic_invoice_webhook_events(uuid,text);
drop function if exists public.recruitos_emit_invoice_workspace_changes(uuid,timestamptz,jsonb,jsonb);

alter table public.recruitos_webhook_events
  drop constraint if exists recruitos_webhook_event_type_check;
alter table public.recruitos_webhook_events
  add constraint recruitos_webhook_event_type_check check (event_type in (
    'client.created', 'client.updated', 'agreement.created', 'agreement.updated', 'agreement.status_changed',
    'requirement.created', 'requirement.updated', 'candidate.created', 'candidate.updated',
    'candidate.consent_withdrawn', 'submission.created', 'submission.stage_changed',
    'interview.scheduled', 'interview.updated', 'interview.completed',
    'placement.created', 'placement.updated', 'placement.joined',
    'invoice.created', 'invoice.updated', 'invoice.status_changed',
    'collection.received', 'collection.voided', 'recruiter.updated', 'vendor.updated', 'test.ping'
  ));

-- The enqueue and subscription RPC allowlists are forward-compatible supersets;
-- the restored table CHECK is the final persistence gate. Revert Worker registry
-- code with this disposable rollback before reusing the environment.
