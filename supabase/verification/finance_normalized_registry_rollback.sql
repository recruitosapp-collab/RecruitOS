-- DISPOSABLE STAGING ONLY. This removes normalized finance objects and their data.
-- Set the explicit guard in the disposable session before running:
-- SET recruitos.allow_disposable_finance_rollback = 'true';
do $guard$
begin
  if current_setting('recruitos.allow_disposable_finance_rollback',true) is distinct from 'true' then
    raise exception 'Refusing finance rollback without the disposable-staging guard.';
  end if;
end;
$guard$;

drop trigger if exists recruitos_workspace_finance_registry_sync on public.workspace_stores;
alter table public.payment_allocations drop constraint if exists payment_allocations_invoice_fk;
drop function if exists public.recruitos_workspace_finance_registry_sync_trigger();
drop function if exists public.recruitos_sync_finance_workspace_registry(uuid,jsonb,timestamptz);
drop function if exists public.recruitos_finance_to_minor(text,boolean);
drop trigger if exists invoice_events_append_only on public.invoice_events;
drop trigger if exists invoice_adjustment_events_append_only on public.invoice_adjustment_events;
drop trigger if exists collection_followup_events_append_only on public.collection_followup_events;
drop function if exists public.recruitos_reject_finance_history_mutation();
drop function if exists public.recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer);
drop function if exists public.recruitos_get_finance_workspace_record(uuid,text,text);
drop table if exists public.collection_followup_events;
drop table if exists public.collection_followups;
drop table if exists public.invoice_adjustment_events;
drop table if exists public.invoice_events;
drop table if exists public.invoice_adjustments;
drop table if exists public.invoice_items;
drop table if exists public.recruitos_finance_registry_state;
drop table if exists public.invoices;

-- The two bounded finance read RPCs were replaced by this migration.
-- Reapply 20261127200000_recruitos_finance_workspace_registry_read.sql and
-- 20261129090000_recruitos_finance_registry_detail_read.sql after rollback.
