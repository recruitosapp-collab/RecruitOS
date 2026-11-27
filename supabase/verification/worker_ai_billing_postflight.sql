-- Read-only catalog and invariant checks for Worker-native AI billing.
select
  to_regclass('public.recruitos_ai_entitlement_snapshots') is not null as entitlement_snapshots_exists,
  to_regclass('public.recruitos_external_ai_consent_events') is not null as external_ai_consent_events_exists,
  to_regclass('public.recruitos_ai_processing_audit_events') is not null as ai_processing_audit_exists,
  to_regclass('public.recruitos_ai_credit_refund_audit_events') is not null as ai_refund_audit_exists,
  to_regprocedure('public.recruitos_ai_credit_reserve_versioned(uuid,uuid,text,text,text,text,text,text,integer)') is not null as versioned_reservation_rpc_exists,
  to_regprocedure('public.recruitos_authorize_external_ai_processing(uuid,text,uuid,text,text,text,uuid[])') is not null as consent_authorization_rpc_exists,
  to_regprocedure('public.recruitos_ai_credit_refund_generation(uuid,text,text,text,text)') is not null as ai_refund_rpc_exists;

select c.relname, c.relrowsecurity, c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'recruitos_ai_entitlement_snapshots',
    'recruitos_external_ai_consent_events',
    'recruitos_ai_processing_audit_events',
    'recruitos_ai_credit_refund_audit_events'
  )
order by c.relname;

select p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
       p.prosecdef as security_definer,
       p.proconfig as function_settings
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'recruitos_create_ai_entitlement_snapshot',
    'recruitos_get_ai_entitlement_snapshot',
    'recruitos_ai_credit_reserve_versioned',
    'recruitos_record_external_ai_consent_event',
    'recruitos_authorize_external_ai_processing',
    'recruitos_ai_credit_refund_generation',
    'recruitos_list_ai_credit_ledger'
  )
order by p.proname;
