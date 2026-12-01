-- READ-ONLY postflight for the refund event-source guard.
-- Run only against an explicitly selected disposable validation database or during
-- an approved read-only review. This query does not alter billing history.

select
  count(*) filter (
    where event_type in ('refund_succeeded', 'refund_failed')
      and (event_source is distinct from 'cashfree_webhook' or actor_id is not null)
  )::bigint as historical_terminal_source_anomalies,
  count(*) filter (
    where event_type not in ('refund_succeeded', 'refund_failed')
      and (event_source is distinct from 'workspace_owner' or actor_id is null)
  )::bigint as historical_owner_source_anomalies,
  exists (
    select 1
    from pg_catalog.pg_trigger trigger_row
    where trigger_row.tgrelid = 'public.billing_refund_events'::regclass
      and trigger_row.tgname = 'billing_refund_events_source_guard'
      and not trigger_row.tgisinternal
      and trigger_row.tgenabled <> 'D'
  ) as source_guard_trigger_enabled
from public.billing_refund_events;
