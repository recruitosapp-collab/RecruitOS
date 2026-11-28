-- DISPOSABLE STAGING ONLY. Stop the webhook dispatcher before running this script.
-- Restore the pre-agreement workspace emitter from migration 20261129060000,
-- then remove only the agreement-specific precise trigger/helper. Existing
-- events and delivery/attempt history are deliberately retained.
begin;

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
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Agreement', 'agreement.created', 'agreement.updated', v_old_data->'Agreements', v_new_data->'Agreements');
  perform public.recruitos_emit_placement_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Placements', v_new_data->'Placements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Invoice', 'invoice.created', 'invoice.updated', v_old_data->'Invoices', v_new_data->'Invoices');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Collection', 'collection.received', 'collection.received', v_old_data->'Collections', v_new_data->'Collections');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Recruiter', 'recruiter.updated', 'recruiter.updated', v_old_data->'Recruiters', v_new_data->'Recruiters');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Vendor', 'vendor.updated', 'vendor.updated', v_old_data->'Vendors', v_new_data->'Vendors');
  return new;
end;
$function$;

drop trigger if exists recruitos_agreement_webhook_outbox on public.agreements;
drop function if exists public.recruitos_agreement_row_webhook_outbox_trigger();
drop function if exists public.recruitos_emit_agreement_workspace_changes(uuid,timestamptz,jsonb,jsonb);

commit;
