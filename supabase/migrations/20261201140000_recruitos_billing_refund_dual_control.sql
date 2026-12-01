-- Enforce dual control for interactive billing refunds.
-- Source-only migration. Do not apply to Production or shared Preview.
-- A requester cannot approve their own refund. The approving Owner must be
-- the actor who submits the approved refund to the sandbox provider.

begin;

create or replace function public.recruitos_enforce_billing_refund_dual_control()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_requester_id uuid;
  v_approver_id uuid;
begin
  if new.event_type = 'refund_approved' then
    if new.event_source is distinct from 'workspace_owner' or new.actor_id is null then
      raise exception 'Refund approval requires an authenticated workspace Owner';
    end if;

    select request.actor_id
    into v_requester_id
    from public.billing_refund_events request
    where request.tenant_id = new.tenant_id
      and request.invoice_id = new.invoice_id
      and request.payment_reference = new.payment_reference
      and request.refund_id = new.refund_id
      and request.event_type = 'refund_requested'
    for key share;

    if not found or v_requester_id is null then
      raise exception 'Refund approval requires an existing Owner request';
    end if;

    if v_requester_id is not distinct from new.actor_id then
      raise exception 'Refund requester and approver must be different Owners';
    end if;
  elsif new.event_type = 'refund_submitted' then
    if new.event_source is distinct from 'workspace_owner' or new.actor_id is null then
      raise exception 'Refund submission requires an authenticated workspace Owner';
    end if;

    select request.actor_id
    into v_requester_id
    from public.billing_refund_events request
    where request.tenant_id = new.tenant_id
      and request.invoice_id = new.invoice_id
      and request.payment_reference = new.payment_reference
      and request.refund_id = new.refund_id
      and request.event_type = 'refund_requested'
    for key share;

    select approval.actor_id
    into v_approver_id
    from public.billing_refund_events approval
    where approval.tenant_id = new.tenant_id
      and approval.invoice_id = new.invoice_id
      and approval.payment_reference = new.payment_reference
      and approval.refund_id = new.refund_id
      and approval.event_type = 'refund_approved'
    for key share;

    if not found or v_requester_id is null or v_approver_id is null then
      raise exception 'Refund submission requires an existing request and approval';
    end if;

    if v_requester_id is not distinct from v_approver_id then
      raise exception 'Refund requester and approver must be different Owners';
    end if;

    if new.actor_id is distinct from v_approver_id then
      raise exception 'Only the approving Owner may submit the refund';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists billing_refund_events_dual_control
  on public.billing_refund_events;

create trigger billing_refund_events_dual_control
before insert on public.billing_refund_events
for each row
execute function public.recruitos_enforce_billing_refund_dual_control();

revoke all on function public.recruitos_enforce_billing_refund_dual_control()
  from public, anon, authenticated, service_role;

comment on function public.recruitos_enforce_billing_refund_dual_control() is
  'Database-level dual control for interactive refunds: requester and approver must differ, and only the approving Owner may append refund_submitted.';

commit;
