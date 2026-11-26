-- Read-only verification for the draft AI credit reservation RPC migration.
-- Run only against a disposable, non-production RecruitOS staging database after review/application.
-- This script performs SELECTs only. It never releases holds, refunds credits, or mutates ledger rows.

select
  to_regprocedure('public.recruitos_ai_credit_reserve(uuid,text,text,text,integer,integer,integer,boolean,text)') is not null as reserve_rpc_installed,
  to_regprocedure('public.recruitos_ai_credit_settle(uuid,text,text)') is not null as settle_rpc_installed,
  to_regprocedure('public.recruitos_ai_credit_release(uuid,text,text,text,text)') is not null as release_rpc_installed,
  to_regprocedure('public.recruitos_ai_credit_refund(uuid,text,text,text,text)') is not null as refund_rpc_installed;

-- Function posture: all four RPCs must be SECURITY INVOKER, pin search_path,
-- serialize on the same tenant advisory lock, and be executable only by service_role.
select
  rpc.routine_name,
  p.oid is not null as installed,
  coalesce(p.prosecdef, true) as security_definer,
  coalesce(p.proconfig @> array['search_path=public']::text[], false) as fixed_search_path,
  coalesce(position('pg_advisory_xact_lock' in pg_get_functiondef(p.oid)) > 0, false) as tenant_advisory_lock_present,
  coalesce(has_function_privilege('anon', p.oid, 'EXECUTE'), false) as anon_can_execute,
  coalesce(has_function_privilege('authenticated', p.oid, 'EXECUTE'), false) as authenticated_can_execute,
  coalesce(has_function_privilege('service_role', p.oid, 'EXECUTE'), false) as service_role_can_execute
from (values
  ('recruitos_ai_credit_reserve', '(uuid,text,text,text,integer,integer,integer,boolean,text)'),
  ('recruitos_ai_credit_settle', '(uuid,text,text)'),
  ('recruitos_ai_credit_release', '(uuid,text,text,text,text)'),
  ('recruitos_ai_credit_refund', '(uuid,text,text,text,text)')
) as rpc(routine_name, signature)
left join pg_proc p
  on p.oid = to_regprocedure('public.' || rpc.routine_name || rpc.signature)
order by rpc.routine_name;

select
  conname,
  convalidated,
  pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.ai_credit_ledger'::regclass
  and conname in ('ai_credit_ledger_entry_type_check', 'ai_credit_ledger_reservation_shape_check');

-- Lifecycle integrity is summarized as counts only. Joins are always tenant-scoped.
-- A stale outstanding reservation is a human-review signal, never an automatic refund/release instruction.
with reservation_rows as (
  select *
  from public.ai_credit_ledger
  where entry_type = 'reservation'
),
linked_reservations as (
  select
    r.tenant_id, r.reference_id, r.idempotency_key, r.bucket, r.credits_delta,
    r.month, r.task, r.actor_id, r.created_at,
    u.id as usage_id, u.entry_type as usage_type, u.credits_delta as usage_delta,
    u.bucket as usage_bucket, u.month as usage_month, u.task as usage_task,
    u.reference_id as usage_reference_id, u.actor_id as usage_actor_id,
    rel.id as release_id, rel.entry_type as release_type, rel.credits_delta as release_delta,
    rel.bucket as release_bucket, rel.month as release_month, rel.task as release_task,
    rel.reference_id as release_reference_id, rel.reason as release_reason,
    rel.actor_id as release_actor_id,
    f.id as refund_id, f.entry_type as refund_type, f.credits_delta as refund_delta,
    f.bucket as refund_bucket, f.month as refund_month, f.task as refund_task,
    f.reference_id as refund_reference_id, f.reason as refund_reason,
    f.actor_id as refund_actor_id
  from reservation_rows r
  left join public.ai_credit_ledger u
    on u.tenant_id = r.tenant_id
   and u.idempotency_key = 'ai-generation:' || r.reference_id
  left join public.ai_credit_ledger rel
    on rel.tenant_id = r.tenant_id
   and rel.idempotency_key = 'ai-reservation-release:' || r.reference_id
  left join public.ai_credit_ledger f
    on f.tenant_id = r.tenant_id
   and f.idempotency_key = 'ai-refund:' || r.reference_id
),
integrity_counts as (
  select
    count(*) filter (
      where reference_id is null
         or idempotency_key is distinct from 'ai-reservation:' || reference_id
         or credits_delta >= 0
         or actor_id is null
         or nullif(trim(actor_id), '') is null
    ) as malformed_reservations,
    count(*) filter (where usage_id is null and release_id is null) as outstanding_reservations,
    count(*) filter (
      where usage_id is null and release_id is null
        and created_at < now() - interval '15 minutes'
    ) as stale_outstanding_reservations,
    count(*) filter (
      where usage_id is not null and (
        usage_type is distinct from 'usage'
        or usage_delta is distinct from credits_delta
        or usage_bucket is distinct from bucket
        or usage_month is distinct from month
        or usage_task is distinct from task
        or usage_reference_id is distinct from reference_id
        or usage_actor_id is distinct from actor_id
      )
    ) as inconsistent_usage_entries,
    count(*) filter (where usage_id is not null and release_id is null) as settlements_missing_release,
    count(*) filter (
      where release_id is not null and (
        release_type is distinct from 'reservation_release'
        or release_delta is distinct from -credits_delta
        or release_bucket is distinct from bucket
        or release_month is distinct from month
        or release_task is distinct from task
        or release_reference_id is distinct from reference_id
        or (
          release_reason = 'Released reservation when settling successful AI generation'
          and (usage_id is null or release_actor_id is distinct from actor_id)
        )
        or (
          release_reason is distinct from 'Released reservation when settling successful AI generation'
          and (
            usage_id is not null
            or refund_id is not null
            or release_actor_id is null
            or nullif(trim(release_actor_id), '') is null
            or coalesce(release_reason, '') not like '% [approval-ref: %'
          )
        )
      )
    ) as inconsistent_release_entries,
    count(*) filter (
      where release_id is not null
        and release_reason is distinct from 'Released reservation when settling successful AI generation'
        and (
          release_actor_id is null
          or nullif(trim(release_actor_id), '') is null
          or coalesce(release_reason, '') not like '% [approval-ref: %'
        )
    ) as unapproved_pre_success_releases,
    count(*) filter (
      where refund_id is not null and (
        refund_type is distinct from 'refund'
        or refund_delta is distinct from -credits_delta
        or refund_bucket is distinct from bucket
        or refund_month is distinct from month
        or refund_task is distinct from task
        or refund_reference_id is distinct from reference_id
        or usage_id is null
        or release_id is null
        or release_reason is distinct from 'Released reservation when settling successful AI generation'
        or refund_actor_id is null
        or nullif(trim(refund_actor_id), '') is null
        or coalesce(refund_reason, '') not like '% [approval-ref: %'
      )
    ) as inconsistent_refund_entries
  from linked_reservations
),
orphan_counts as (
  select
    count(*) filter (
      where e.entry_type = 'usage'
        and e.idempotency_key like 'ai-generation:%'
        and not exists (
          select 1 from reservation_rows r
          where r.tenant_id = e.tenant_id
            and r.reference_id = e.reference_id
            and r.idempotency_key = 'ai-reservation:' || e.reference_id
        )
    ) as orphan_generation_usage,
    count(*) filter (
      where e.entry_type = 'reservation_release'
        and not exists (
          select 1 from reservation_rows r
          where r.tenant_id = e.tenant_id
            and r.reference_id = e.reference_id
            and r.idempotency_key = 'ai-reservation:' || e.reference_id
        )
    ) as orphan_reservation_releases,
    count(*) filter (
      where e.entry_type = 'refund'
        and e.idempotency_key like 'ai-refund:%'
        and not exists (
          select 1 from reservation_rows r
          where r.tenant_id = e.tenant_id
            and r.reference_id = e.reference_id
            and r.idempotency_key = 'ai-reservation:' || e.reference_id
        )
    ) as orphan_ai_refunds
  from public.ai_credit_ledger e
  where e.entry_type in ('usage', 'reservation_release', 'refund')
)
select *
from integrity_counts
cross join orphan_counts;
