-- Read-only verification for the draft AI credit reservation RPC migration.
-- Run only against a non-production RecruitOS staging database after the migration is reviewed/applied there.

select
  to_regprocedure('public.recruitos_ai_credit_reserve(uuid,text,text,text,integer,integer,integer,boolean,text)') is not null as reserve_rpc_installed,
  to_regprocedure('public.recruitos_ai_credit_settle(uuid,text,text)') is not null as settle_rpc_installed,
  to_regprocedure('public.recruitos_ai_credit_release(uuid,text,text,text,text)') is not null as release_rpc_installed,
  to_regprocedure('public.recruitos_ai_credit_refund(uuid,text,text,text,text)') is not null as refund_rpc_installed;

select
  routine_name,
  has_function_privilege('anon', to_regprocedure('public.' || routine_name || signature), 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', to_regprocedure('public.' || routine_name || signature), 'EXECUTE') as authenticated_can_execute,
  has_function_privilege('service_role', to_regprocedure('public.' || routine_name || signature), 'EXECUTE') as service_role_can_execute
from (values
  ('recruitos_ai_credit_reserve', '(uuid,text,text,text,integer,integer,integer,boolean,text)'),
  ('recruitos_ai_credit_settle', '(uuid,text,text)'),
  ('recruitos_ai_credit_release', '(uuid,text,text,text,text)'),
  ('recruitos_ai_credit_refund', '(uuid,text,text,text,text)')
) as rpc(routine_name, signature);

select
  conname,
  convalidated,
  pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.ai_credit_ledger'::regclass
  and conname in ('ai_credit_ledger_entry_type_check', 'ai_credit_ledger_reservation_shape_check');

select
  count(*) filter (where e.entry_type = 'reservation_release' and not exists (
    select 1 from public.ai_credit_ledger r
    where r.tenant_id = e.tenant_id
      and r.entry_type = 'reservation'
      and r.reference_id = e.reference_id
      and r.idempotency_key = 'ai-reservation:' || e.reference_id
  )) as orphan_reservation_releases,
  count(*) filter (where e.entry_type = 'reservation_release'
    and e.reason is distinct from 'Released reservation when settling successful AI generation'
    and (e.actor_id is null or e.reason not like '% [approval-ref: %')) as unapproved_pre_success_releases,
  count(*) filter (where e.entry_type = 'refund' and e.idempotency_key like 'ai-refund:%' and not exists (
    select 1 from public.ai_credit_ledger r
    where r.tenant_id = e.tenant_id
      and r.entry_type = 'reservation'
      and r.reference_id = e.reference_id
      and r.idempotency_key = 'ai-reservation:' || e.reference_id
  )) as orphan_ai_refunds
from public.ai_credit_ledger e
where e.entry_type in ('reservation_release', 'refund');
