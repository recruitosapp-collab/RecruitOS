-- Read-only, PII-free postflight for the full relational registry dependency chain.
with expected(signature) as (
  values
    ('public.recruitos_guard_bank_statement_import()'::text),
    ('public.recruitos_guard_bank_statement_row()'::text),
    ('public.recruitos_reject_bank_statement_event_mutation()'::text),
    ('public.recruitos_record_bank_statement_reconciliation(uuid,jsonb,jsonb)'::text),
    ('public.recruitos_guard_payment()'::text),
    ('public.recruitos_reject_payment_allocation_mutation()'::text),
    ('public.recruitos_reject_payment_event_mutation()'::text),
    ('public.recruitos_link_bank_statement_payment()'::text),
    ('public.recruitos_link_bank_statement_event_payment()'::text),
    ('public.recruitos_reject_bank_statement_event_payment_link_mutation()'::text),
    ('public.recruitos_record_bank_statement_event_payment_link()'::text),
    ('public.recruitos_record_collection_finance(uuid,jsonb,jsonb)'::text),
    ('public.recruitos_guard_client_registry_row()'::text),
    ('public.recruitos_guard_client_contact()'::text),
    ('public.recruitos_reject_client_history_mutation()'::text),
    ('public.recruitos_record_client_registry(uuid,jsonb,jsonb,text)'::text),
    ('public.recruitos_agreement_minor_units(text)'::text),
    ('public.recruitos_guard_agreement_row()'::text),
    ('public.recruitos_reject_agreement_history_mutation()'::text),
    ('public.recruitos_record_agreement_registry(uuid,jsonb,jsonb,text)'::text),
    ('public.recruitos_guard_requirement_row()'::text),
    ('public.recruitos_reject_requirement_event_mutation()'::text),
    ('public.recruitos_record_requirement_registry(uuid,jsonb,jsonb,text)'::text)
)
select
  e.signature,
  p.oid is not null as function_exists,
  coalesce(p.prosecdef, false) as security_definer,
  coalesce(p.proconfig, array[]::text[]) as function_config,
  coalesce('search_path=pg_catalog, pg_temp' = any(p.proconfig), false) as search_path_pinned
from expected e
left join pg_proc p on p.oid = to_regprocedure(e.signature)
order by e.signature;
