-- Read-only verification for the reservation/ledger metadata invariant.
-- Run only after the reservation migration and this hardening migration are
-- installed in a disposable non-production PostgreSQL/Supabase database.
with function_state as (
  select
    p.oid,
    p.prosecdef,
    p.proconfig,
    pg_catalog.lower(pg_catalog.pg_get_functiondef(p.oid)) as definition
  from pg_catalog.pg_proc p
  where p.oid = pg_catalog.to_regprocedure(
    'public.recruitos_ai_credit_settle_reservation(uuid,text,text)'
  )
),
checks as (
  select
    count(*) = 1 as function_exists,
    coalesce(bool_and(not prosecdef), false) as security_invoker,
    coalesce(bool_and(array_to_string(proconfig, ',') like '%search_path=pg_catalog, pg_temp%'), false) as pinned_search_path,
    coalesce(bool_and(pg_catalog.strpos(definition, 'v_entry.month is distinct from v_reservation.month') > 0), false) as checks_month,
    coalesce(bool_and(pg_catalog.strpos(definition, 'v_entry.actor_id is distinct from v_reservation.actor_id') > 0), false) as checks_actor,
    coalesce(bool_and(pg_catalog.strpos(definition, 'v_entry.expires_at is distinct from v_reservation.credit_expires_at') > 0), false) as checks_credit_expiry,
    coalesce(bool_and(pg_catalog.strpos(definition, 'v_entry.reference_id is distinct from p_generation_id') > 0), false) as checks_generation_reference,
    coalesce(bool_and(pg_catalog.strpos(definition, 'v_entry.credits_delta <> -v_reservation.credits') > 0), false) as checks_amount
  from function_state
),
grants as (
  select
    coalesce(pg_catalog.has_function_privilege('service_role', pg_catalog.to_regprocedure('public.recruitos_ai_credit_settle_reservation(uuid,text,text)'), 'EXECUTE'), false) as service_can_settle,
    coalesce(pg_catalog.has_function_privilege('anon', pg_catalog.to_regprocedure('public.recruitos_ai_credit_settle_reservation(uuid,text,text)'), 'EXECUTE'), false) as anon_can_settle,
    coalesce(pg_catalog.has_function_privilege('authenticated', pg_catalog.to_regprocedure('public.recruitos_ai_credit_settle_reservation(uuid,text,text)'), 'EXECUTE'), false) as authenticated_can_settle
)
select pg_catalog.jsonb_build_object(
  'function_exists', c.function_exists,
  'security_invoker', c.security_invoker,
  'pinned_search_path', c.pinned_search_path,
  'checks_month', c.checks_month,
  'checks_actor', c.checks_actor,
  'checks_credit_expiry', c.checks_credit_expiry,
  'checks_generation_reference', c.checks_generation_reference,
  'checks_amount', c.checks_amount,
  'service_can_settle', g.service_can_settle,
  'anon_can_settle', g.anon_can_settle,
  'authenticated_can_settle', g.authenticated_can_settle,
  'pass', c.function_exists and c.security_invoker and c.pinned_search_path
    and c.checks_month and c.checks_actor and c.checks_credit_expiry
    and c.checks_generation_reference and c.checks_amount
    and g.service_can_settle and not g.anon_can_settle and not g.authenticated_can_settle
) as ai_credit_settlement_metadata_postflight
from checks c cross join grants g;
