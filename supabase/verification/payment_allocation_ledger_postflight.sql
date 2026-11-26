-- Read-only postflight checks for the RecruitOS payment allocation ledger.
-- Run after applying 20261127001000_recruitos_payment_allocation_ledger.sql
-- in a disposable non-production PostgreSQL/Supabase environment.

select
  to_regclass('public.payments') is not null as payments_table_exists,
  to_regclass('public.payment_allocations') is not null as payment_allocations_table_exists,
  to_regclass('public.payment_events') is not null as payment_events_table_exists,
  to_regclass('public.bank_statement_event_payment_links') is not null as bank_statement_event_payment_links_table_exists,
  coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.payments')), false) as payments_rls_enabled,
  coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.payment_allocations')), false) as allocations_rls_enabled,
  coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.payment_events')), false) as payment_events_rls_enabled,
  coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.bank_statement_event_payment_links')), false) as bank_statement_event_payment_links_rls_enabled,
  to_regprocedure('public.recruitos_record_collection_finance(uuid,jsonb,jsonb)') is not null as atomic_rpc_exists,
  has_function_privilege('service_role', 'public.recruitos_record_collection_finance(uuid,jsonb,jsonb)', 'execute') as service_role_can_execute_rpc,
  not has_function_privilege('anon', 'public.recruitos_record_collection_finance(uuid,jsonb,jsonb)', 'execute') as anon_cannot_execute_rpc,
  not has_function_privilege('authenticated', 'public.recruitos_record_collection_finance(uuid,jsonb,jsonb)', 'execute') as authenticated_cannot_execute_rpc,
  not has_table_privilege('anon', 'public.payments', 'select') as anon_cannot_read_payments,
  not has_table_privilege('authenticated', 'public.payment_allocations', 'select') as authenticated_cannot_read_allocations,
  not has_table_privilege('anon', 'public.bank_statement_event_payment_links', 'select') as anon_cannot_read_bank_event_links,
  not has_table_privilege('authenticated', 'public.bank_statement_event_payment_links', 'select') as authenticated_cannot_read_bank_event_links,
  exists (
    select 1 from pg_trigger
    where tgrelid = 'public.payment_allocations'::regclass
      and tgname = 'payment_allocations_append_only'
      and not tgisinternal and tgenabled <> 'D'
  ) as allocation_append_only_trigger_enabled,
  exists (
    select 1 from pg_trigger
    where tgrelid = 'public.payment_events'::regclass
      and tgname = 'payment_events_append_only'
      and not tgisinternal and tgenabled <> 'D'
  ) as payment_event_append_only_trigger_enabled,
  exists (
    select 1 from pg_trigger
    where tgrelid = 'public.bank_statement_event_payment_links'::regclass
      and tgname = 'bank_statement_event_payment_links_append_only'
      and not tgisinternal and tgenabled <> 'D'
  ) as bank_statement_event_payment_links_append_only_trigger_enabled;

-- Existing workspace receipts are projected on the first subsequent collection or
-- bank-statement mutation. This count makes any not-yet-linked historical bank matches
-- visible without modifying data.
select count(*) as matched_bank_rows_waiting_for_payment_projection
from public.bank_statement_rows
where status = 'Matched' and matched_payment_id is null;

select count(*) as bank_statement_events_waiting_for_payment_link
from public.bank_statement_events e
where nullif(e.collection_id, '') is not null
  and not exists (
    select 1 from public.bank_statement_event_payment_links l
    where l.tenant_id = e.tenant_id and l.event_id = e.event_id
  );

select count(*) as bank_statement_event_payment_links_mismatched
from public.bank_statement_event_payment_links l
join public.bank_statement_events e
  on e.tenant_id = l.tenant_id and e.event_id = l.event_id
where nullif(e.collection_id, '') is not null and l.payment_id <> e.collection_id;
