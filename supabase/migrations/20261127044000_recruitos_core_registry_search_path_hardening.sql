-- Additive hardening for the bank-statement -> payment -> client -> agreement -> requirement registry chain.
-- Historical migrations are intentionally unchanged. This migration runs only after all parent RPCs exist.

do $$
declare
  v_missing text[];
begin
  select array_agg(expected.signature order by expected.signature)
    into v_missing
  from unnest(array[
    'public.recruitos_guard_bank_statement_import()',
    'public.recruitos_guard_bank_statement_row()',
    'public.recruitos_reject_bank_statement_event_mutation()',
    'public.recruitos_record_bank_statement_reconciliation(uuid,jsonb,jsonb)',
    'public.recruitos_guard_payment()',
    'public.recruitos_reject_payment_allocation_mutation()',
    'public.recruitos_reject_payment_event_mutation()',
    'public.recruitos_link_bank_statement_payment()',
    'public.recruitos_link_bank_statement_event_payment()',
    'public.recruitos_reject_bank_statement_event_payment_link_mutation()',
    'public.recruitos_record_bank_statement_event_payment_link()',
    'public.recruitos_record_collection_finance(uuid,jsonb,jsonb)',
    'public.recruitos_guard_client_registry_row()',
    'public.recruitos_guard_client_contact()',
    'public.recruitos_reject_client_history_mutation()',
    'public.recruitos_record_client_registry(uuid,jsonb,jsonb,text)',
    'public.recruitos_agreement_minor_units(text)',
    'public.recruitos_guard_agreement_row()',
    'public.recruitos_reject_agreement_history_mutation()',
    'public.recruitos_record_agreement_registry(uuid,jsonb,jsonb,text)',
    'public.recruitos_guard_requirement_row()',
    'public.recruitos_reject_requirement_event_mutation()',
    'public.recruitos_record_requirement_registry(uuid,jsonb,jsonb,text)'
  ]::text[]) as expected(signature)
  where to_regprocedure(expected.signature) is null;

  if v_missing is not null then
    raise exception using
      errcode = '55000',
      message = 'Core registry search-path hardening requires the complete bank-statement/payment/client/agreement/requirement migration chain. Missing: '
        || array_to_string(v_missing, ', ');
  end if;
end;
$$;

-- All application relations and auth.role() references in these functions are schema-qualified.
-- A writable public schema is therefore unnecessary on any function execution path.
alter function public.recruitos_guard_bank_statement_import() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_guard_bank_statement_row() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_reject_bank_statement_event_mutation() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_record_bank_statement_reconciliation(uuid,jsonb,jsonb) set search_path = pg_catalog, pg_temp;
alter function public.recruitos_guard_payment() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_reject_payment_allocation_mutation() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_reject_payment_event_mutation() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_link_bank_statement_payment() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_link_bank_statement_event_payment() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_reject_bank_statement_event_payment_link_mutation() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_record_bank_statement_event_payment_link() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_record_collection_finance(uuid,jsonb,jsonb) set search_path = pg_catalog, pg_temp;
alter function public.recruitos_guard_client_registry_row() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_guard_client_contact() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_reject_client_history_mutation() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_record_client_registry(uuid,jsonb,jsonb,text) set search_path = pg_catalog, pg_temp;
alter function public.recruitos_agreement_minor_units(text) set search_path = pg_catalog, pg_temp;
alter function public.recruitos_guard_agreement_row() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_reject_agreement_history_mutation() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_record_agreement_registry(uuid,jsonb,jsonb,text) set search_path = pg_catalog, pg_temp;
alter function public.recruitos_guard_requirement_row() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_reject_requirement_event_mutation() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_record_requirement_registry(uuid,jsonb,jsonb,text) set search_path = pg_catalog, pg_temp;
