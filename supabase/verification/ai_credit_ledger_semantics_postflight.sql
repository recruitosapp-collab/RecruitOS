-- Read-only AI credit ledger event-semantics postflight.
-- Run after the ledger and semantics migrations in disposable non-production staging.
with invalid_rows as (
  select id, created_at
  from public.ai_credit_ledger
  where not (
    entry_type is not null
    and bucket is not null
    and credits_delta is not null
    and credits_delta <> 0
    and credits_delta between -1000000 and 1000000
    and (
      (entry_type = 'included_grant' and bucket = 'included' and credits_delta > 0)
      or (entry_type = 'purchase' and bucket = 'purchased' and credits_delta > 0)
      or (entry_type = 'usage' and credits_delta < 0)
      or (entry_type = 'expiration' and bucket in ('included', 'purchased', 'admin') and credits_delta < 0)
      or (entry_type = 'admin_adjustment' and bucket = 'admin')
      or entry_type = 'refund'
    )
  )
  order by created_at, id
  limit 100
),
invalid_count as (
  select count(*)::bigint as total
  from public.ai_credit_ledger
  where not (
    entry_type is not null
    and bucket is not null
    and credits_delta is not null
    and credits_delta <> 0
    and credits_delta between -1000000 and 1000000
    and (
      (entry_type = 'included_grant' and bucket = 'included' and credits_delta > 0)
      or (entry_type = 'purchase' and bucket = 'purchased' and credits_delta > 0)
      or (entry_type = 'usage' and credits_delta < 0)
      or (entry_type = 'expiration' and bucket in ('included', 'purchased', 'admin') and credits_delta < 0)
      or (entry_type = 'admin_adjustment' and bucket = 'admin')
      or entry_type = 'refund'
    )
  )
)
select
  exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.ai_credit_ledger'::regclass
      and conname = 'ai_credit_ledger_event_semantics_check'
  ) as semantics_constraint_exists,
  coalesce((
    select convalidated from pg_catalog.pg_constraint
    where conrelid = 'public.ai_credit_ledger'::regclass
      and conname = 'ai_credit_ledger_event_semantics_check'
  ), false) as semantics_constraint_validated,
  invalid_count.total as invalid_existing_rows,
  coalesce((select array_agg(id::text order by created_at, id) from invalid_rows), array[]::text[]) as sample_invalid_entry_ids
from invalid_count;
