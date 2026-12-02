-- Make signed Cashfree refund webhook reconciliation the only source of terminal outcomes.
-- Source-only migration. Do not apply to Production or shared Preview.
-- Interactive Owner RPCs may request, approve, submit and tax-review refunds, but
-- only the verified webhook reconciliation RPC may append refund_succeeded/failed.

begin;

create or replace function public.recruitos_enforce_billing_refund_event_source()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
begin
  if new.event_type in ('refund_succeeded', 'refund_failed') then
    if new.event_source is distinct from 'cashfree_webhook'
       or new.actor_id is not null
       or new.provider_refund_id is null then
      raise exception 'Terminal refund outcomes require verified Cashfree webhook evidence';
    end if;
  else
    if new.event_source is distinct from 'workspace_owner'
       or new.actor_id is null then
      raise exception 'Interactive refund events require an authenticated workspace Owner';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists billing_refund_events_source_guard
  on public.billing_refund_events;

create trigger billing_refund_events_source_guard
before insert on public.billing_refund_events
for each row
execute function public.recruitos_enforce_billing_refund_event_source();

revoke all on function public.recruitos_enforce_billing_refund_event_source()
  from public, anon, authenticated, service_role;

comment on function public.recruitos_enforce_billing_refund_event_source() is
  'Enforces event provenance: terminal refund success/failure must be inserted by signed Cashfree webhook reconciliation with no human actor; all interactive transitions require a workspace Owner actor.';

commit;
