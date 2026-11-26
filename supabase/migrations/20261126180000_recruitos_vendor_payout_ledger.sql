-- Tenant-scoped vendor payout and partial-payment ledger.
-- The workspace JSON snapshot remains the compatibility read model; this RPC writes
-- the snapshot, payout rows, payment entries and audit events in one transaction.

create table if not exists public.vendor_payouts (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  payout_id text not null check (char_length(trim(payout_id)) between 1 and 100),
  payout_number text not null check (char_length(trim(payout_number)) between 1 and 40),
  vendor_record_id text not null check (char_length(trim(vendor_record_id)) between 1 and 128),
  placement_id text not null,
  candidate_record_id text not null check (char_length(trim(candidate_record_id)) between 1 and 128),
  amount_minor bigint not null check (amount_minor > 0),
  commission_rate numeric(7,4) not null check (commission_rate > 0 and commission_rate <= 100),
  legacy_imported boolean not null default false,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  due_date date not null,
  vendor_invoice_document_id text,
  vendor_invoice_reference text not null default '' check (char_length(vendor_invoice_reference) <= 100),
  note text not null default '' check (char_length(note) <= 500),
  status text not null check (status in ('Draft','Pending Approval','Approved','Partially Paid','Paid','Cancelled')),
  paid_amount_minor bigint not null default 0 check (paid_amount_minor >= 0 and paid_amount_minor <= amount_minor),
  paid_at timestamptz,
  legacy_paid boolean not null default false,
  created_at timestamptz not null,
  created_by text not null check (char_length(trim(created_by)) between 1 and 128),
  created_by_name text not null check (char_length(trim(created_by_name)) between 1 and 120),
  updated_at timestamptz not null,
  updated_by text not null check (char_length(trim(updated_by)) between 1 and 128),
  updated_by_name text not null check (char_length(trim(updated_by_name)) between 1 and 120),
  version integer not null default 1 check (version > 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  primary key (tenant_id, payout_id),
  unique (tenant_id, payout_number),
  foreign key (tenant_id, placement_id)
    references public.placements(tenant_id, placement_id) on delete restrict,
  check (
    (status in ('Draft','Pending Approval','Approved','Cancelled') and paid_amount_minor = 0 and paid_at is null)
    or (status = 'Partially Paid' and paid_amount_minor > 0 and paid_amount_minor < amount_minor and paid_at is null)
    or (status = 'Paid' and ((legacy_paid = true) or (paid_amount_minor = amount_minor and paid_at is not null)))
  ),
  check (legacy_paid = false or status = 'Paid')
);
create index if not exists vendor_payouts_tenant_vendor_status_due_idx
  on public.vendor_payouts(tenant_id, vendor_record_id, status, due_date);
create index if not exists vendor_payouts_tenant_placement_idx
  on public.vendor_payouts(tenant_id, placement_id);
create index if not exists vendor_payouts_tenant_invoice_idx
  on public.vendor_payouts(tenant_id, vendor_invoice_document_id)
  where vendor_invoice_document_id is not null;

create table if not exists public.vendor_payout_payments (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  payment_id text not null check (char_length(trim(payment_id)) between 1 and 100),
  payout_id text not null,
  amount_minor bigint not null check (amount_minor > 0),
  paid_date date not null,
  currency text not null check (currency ~ '^[A-Z]{3} check (method in ('Bank Transfer','NEFT','RTGS','IMPS','UPI','Cheque','Cash','Other')),
  transaction_reference text check (transaction_reference is null or char_length(transaction_reference) <= 100),
  note text not null default '' check (char_length(note) <= 500),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_name text not null check (char_length(trim(actor_name)) between 1 and 120),
  recorded_at timestamptz not null,
  primary key (tenant_id, payment_id),
  unique (tenant_id, payout_id, payment_id),
  foreign key (tenant_id, payout_id)
    references public.vendor_payouts(tenant_id, payout_id) on delete restrict,
  check (method = 'Cash' or char_length(trim(coalesce(transaction_reference,''))) >= 2)
);
create unique index if not exists vendor_payout_payments_transaction_reference_uidx
  on public.vendor_payout_payments(tenant_id, lower(trim(transaction_reference)))
  where transaction_reference is not null and trim(transaction_reference) <> '';
create index if not exists vendor_payout_payments_tenant_payout_date_idx
  on public.vendor_payout_payments(tenant_id, payout_id, paid_date desc);

create table if not exists public.vendor_payout_events (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  event_id text not null check (char_length(trim(event_id)) between 1 and 100),
  payout_id text not null,
  vendor_record_id text not null,
  action text not null check (action in ('created','status_changed','cancelled','payment_recorded')),
  from_status text check (from_status is null or from_status in ('Draft','Pending Approval','Approved','Partially Paid','Paid','Cancelled')),
  to_status text not null check (to_status in ('Draft','Pending Approval','Approved','Partially Paid','Paid','Cancelled')),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_name text not null check (char_length(trim(actor_name)) between 1 and 120),
  occurred_at timestamptz not null,
  note text not null default '' check (char_length(note) <= 500),
  payment_id text,
  primary key (tenant_id, event_id),
  foreign key (tenant_id, payout_id)
    references public.vendor_payouts(tenant_id, payout_id) on delete restrict,
  foreign key (tenant_id, payout_id, payment_id)
    references public.vendor_payout_payments(tenant_id, payout_id, payment_id) on delete restrict,
  check (
    (action = 'created' and from_status is null and to_status = 'Draft' and payment_id is null)
    or (action = 'status_changed' and from_status is not null and from_status <> to_status and payment_id is null)
    or (action = 'cancelled' and from_status in ('Draft','Pending Approval') and to_status = 'Cancelled' and payment_id is null)
    or (action = 'payment_recorded' and from_status in ('Approved','Partially Paid') and to_status in ('Partially Paid','Paid') and payment_id is not null)
  )
);
create index if not exists vendor_payout_events_tenant_payout_time_idx
  on public.vendor_payout_events(tenant_id, payout_id, occurred_at desc);

alter table public.vendor_payouts enable row level security;
alter table public.vendor_payout_payments enable row level security;
alter table public.vendor_payout_events enable row level security;
revoke all on table public.vendor_payouts, public.vendor_payout_payments, public.vendor_payout_events
  from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_vendor_payout_mutation()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Vendor payout records cannot be deleted' using errcode='55000';
  end if;
  if new.tenant_id is distinct from old.tenant_id
    or new.payout_id is distinct from old.payout_id
    or new.payout_number is distinct from old.payout_number
    or new.vendor_record_id is distinct from old.vendor_record_id
    or new.placement_id is distinct from old.placement_id
    or new.candidate_record_id is distinct from old.candidate_record_id
    or new.amount_minor is distinct from old.amount_minor
    or new.commission_rate is distinct from old.commission_rate
    or new.legacy_imported is distinct from old.legacy_imported
    or new.currency is distinct from old.currency
    or new.due_date is distinct from old.due_date
    or new.vendor_invoice_document_id is distinct from old.vendor_invoice_document_id
    or new.vendor_invoice_reference is distinct from old.vendor_invoice_reference
    or new.note is distinct from old.note
    or new.created_at is distinct from old.created_at
    or new.created_by is distinct from old.created_by
    or new.created_by_name is distinct from old.created_by_name
    or new.legacy_paid is distinct from old.legacy_paid then
    raise exception 'Vendor payout commercial terms and attribution are immutable' using errcode='55000';
  end if;
  if new.status is distinct from old.status then
    if not (
      (old.status='Draft' and new.status='Pending Approval')
      or (old.status='Pending Approval' and new.status='Approved')
      or (old.status in ('Draft','Pending Approval') and new.status='Cancelled' and old.paid_amount_minor=0)
      or (old.status='Approved' and new.status in ('Partially Paid','Paid'))
      or (old.status='Partially Paid' and new.status='Paid')
    ) then
      raise exception 'Vendor payout status transition is invalid' using errcode='55000';
    end if;
  elsif new.paid_amount_minor is distinct from old.paid_amount_minor then
    if old.status not in ('Approved','Partially Paid') or new.status not in ('Partially Paid','Paid') then
      raise exception 'Vendor payout balance can change only through payment capture' using errcode='55000';
    end if;
  end if;
  if (new.status='Paid' and new.legacy_paid=false and (new.paid_amount_minor<>new.amount_minor or new.paid_at is null))
    or (new.status='Partially Paid' and (new.paid_amount_minor<=0 or new.paid_amount_minor>=new.amount_minor or new.paid_at is not null))
    or (new.status in ('Draft','Pending Approval','Approved','Cancelled') and (new.paid_amount_minor<>0 or new.paid_at is not null)) then
    raise exception 'Vendor payout settlement metadata does not match its status' using errcode='23514';
  end if;
  if new.version <> old.version + 1 then
    raise exception 'Vendor payout version must advance exactly once' using errcode='55000';
  end if;
  return new;
end;
$$;
drop trigger if exists vendor_payouts_guard_mutation on public.vendor_payouts;
create trigger vendor_payouts_guard_mutation before update or delete on public.vendor_payouts
for each row execute function public.recruitos_guard_vendor_payout_mutation();

create or replace function public.recruitos_reject_vendor_payout_ledger_mutation()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  raise exception 'Vendor payout payments and events are append-only' using errcode='55000';
end;
$$;
drop trigger if exists vendor_payout_payments_append_only on public.vendor_payout_payments;
create trigger vendor_payout_payments_append_only before update or delete on public.vendor_payout_payments
for each row execute function public.recruitos_reject_vendor_payout_ledger_mutation();
drop trigger if exists vendor_payout_events_append_only on public.vendor_payout_events;
create trigger vendor_payout_events_append_only before update or delete on public.vendor_payout_events
for each row execute function public.recruitos_reject_vendor_payout_ledger_mutation();

create or replace function public.recruitos_guard_placement_vendor_payout_link()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if exists (
    select 1 from public.vendor_payouts p
    where p.tenant_id=old.tenant_id and p.placement_id=old.placement_id
  ) then
    if tg_op='DELETE' then
      raise exception 'A placement with vendor payout history cannot be deleted' using errcode='55000';
    end if;
    if new.status is distinct from 'Joined'
      or new.vendor_id is distinct from old.vendor_id
      or new.candidate_record_id is distinct from old.candidate_record_id
      or new.client_record_id is distinct from old.client_record_id
      or new.currency is distinct from old.currency
      or new.fee_amount_minor is distinct from old.fee_amount_minor then
      raise exception 'A placement linked to vendor payouts cannot be reassigned or unjoined' using errcode='55000';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
drop trigger if exists placements_guard_vendor_payout_link on public.placements;
create trigger placements_guard_vendor_payout_link before update or delete on public.placements
for each row execute function public.recruitos_guard_placement_vendor_payout_link();

-- Extends the existing atomic placement RPC with payout, payment and payout-event rows.
-- It first runs the recruiter-incentive/placement transaction, then persists vendor
-- ledger rows; any later failure rolls the entire nested transaction back.
create or replace function public.recruitos_record_placement_workflow(
  p_tenant_id uuid,
  p_expected_workspace jsonb,
  p_workspace jsonb,
  p_audit_events jsonb,
  p_submissions jsonb,
  p_pipeline_events jsonb,
  p_interviews jsonb,
  p_interview_events jsonb,
  p_placements jsonb,
  p_offer_documents jsonb,
  p_offer_document_events jsonb,
  p_guarantees jsonb,
  p_guarantee_events jsonb,
  p_deleted_placement_ids jsonb,
  p_recruiter_incentives jsonb,
  p_recruiter_incentive_events jsonb,
  p_vendor_payouts jsonb,
  p_vendor_payout_events jsonb,
  p_vendor_payout_payments jsonb
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_result jsonb;
  v_row record;
  v_event record;
  v_payment record;
  v_existing public.vendor_payouts%rowtype;
  v_existing_found boolean;
  v_existing_event public.vendor_payout_events%rowtype;
  v_existing_payment public.vendor_payout_payments%rowtype;
  v_placement public.placements%rowtype;
  v_vendor jsonb;
  v_rate numeric;
  v_cap bigint;
  v_committed bigint;
  v_paid bigint;
  v_count integer;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'RecruitOS vendor payout RPC is service-role only' using errcode='42501';
  end if;
  if jsonb_typeof(p_vendor_payouts) is distinct from 'array'
    or jsonb_typeof(p_vendor_payout_events) is distinct from 'array'
    or jsonb_typeof(p_vendor_payout_payments) is distinct from 'array' then
    raise exception 'RecruitOS vendor payout transaction payload is invalid' using errcode='22023';
  end if;
  if jsonb_array_length(p_vendor_payouts)>200
    or jsonb_array_length(p_vendor_payout_events)>1000
    or jsonb_array_length(p_vendor_payout_payments)>500 then
    raise exception 'RecruitOS vendor payout transaction payload exceeds its row limit' using errcode='22023';
  end if;

  v_result := public.recruitos_record_placement_workflow(
    p_tenant_id,p_expected_workspace,p_workspace,p_audit_events,p_submissions,p_pipeline_events,
    p_interviews,p_interview_events,p_placements,p_offer_documents,p_offer_document_events,
    p_guarantees,p_guarantee_events,p_deleted_placement_ids,p_recruiter_incentives,p_recruiter_incentive_events
  );
  if coalesce((v_result->>'saved')::boolean,false) is false then
    return v_result;
  end if;

  for v_row in
    select * from jsonb_to_recordset(p_vendor_payouts) as r(
      payout_id text,payout_number text,vendor_record_id text,placement_id text,candidate_record_id text,
      amount_minor bigint,commission_rate numeric,legacy_imported boolean,currency text,due_date date,vendor_invoice_document_id text,
      vendor_invoice_reference text,note text,status text,paid_amount_minor bigint,paid_at timestamptz,
      created_at timestamptz,created_by text,created_by_name text,updated_at timestamptz,
      updated_by text,updated_by_name text,version integer,legacy_paid boolean,snapshot jsonb
    )
  loop
    if coalesce(trim(v_row.payout_id),'')='' or coalesce(trim(v_row.vendor_record_id),'')=''
      or coalesce(trim(v_row.placement_id),'')='' or coalesce(trim(v_row.candidate_record_id),'')=''
      or v_row.amount_minor is null or v_row.amount_minor<=0
      or v_row.currency !~ '^[A-Z]{3}$' or v_row.due_date is null
      or v_row.status not in ('Draft','Pending Approval','Approved','Partially Paid','Paid','Cancelled')
      or v_row.paid_amount_minor is null or v_row.paid_amount_minor<0 or v_row.paid_amount_minor>v_row.amount_minor
      or v_row.snapshot is null or jsonb_typeof(v_row.snapshot) is distinct from 'object' then
      raise exception 'Invalid vendor payout row' using errcode='23514';
    end if;
    select * into v_placement from public.placements p
      where p.tenant_id=p_tenant_id and p.placement_id=v_row.placement_id for update;
    if not found or v_placement.status<>'Joined' or v_placement.vendor_id is distinct from v_row.vendor_record_id
      or v_placement.candidate_record_id is distinct from v_row.candidate_record_id
      or v_placement.currency is distinct from v_row.currency then
      raise exception 'Vendor payout placement link is invalid' using errcode='23503';
    end if;
    select item.value into v_vendor
      from jsonb_array_elements(coalesce(p_workspace->'workspaceData'->'Vendors','[]'::jsonb)) as item(value)
      where item.value->>'id'=v_row.vendor_record_id limit 1;
    if v_vendor is null then
      raise exception 'Vendor payout vendor is missing' using errcode='23503';
    end if;
    v_rate := v_row.commission_rate;
    if v_rate is null or v_rate<=0 or v_rate>100 or v_placement.fee_amount_minor is null then
      raise exception 'Vendor commission cap is unavailable' using errcode='23514';
    end if;
    select * into v_existing from public.vendor_payouts
      where tenant_id=p_tenant_id and payout_id=v_row.payout_id for update;
    v_existing_found := found;
    if v_existing_found then
      if v_existing.commission_rate is distinct from v_row.commission_rate
        or v_existing.legacy_imported is distinct from v_row.legacy_imported
        or v_existing.legacy_paid is distinct from v_row.legacy_paid then
        raise exception 'Vendor payout commission snapshot conflicts' using errcode='23505';
      end if;
    else
      if not v_row.legacy_imported and lower(coalesce(v_vendor->>'status',''))<>'active' then
        raise exception 'New vendor payout requires an active vendor' using errcode='23503';
      end if;
      if not v_row.legacy_imported then
        begin
          if (v_vendor->>'commissionRate')::numeric is distinct from v_rate then
            raise exception 'Vendor commission rate changed before payout creation' using errcode='23505';
          end if;
        exception when invalid_text_representation then
          raise exception 'Vendor commission rate is invalid' using errcode='23514';
        end;
      end if;
    end if;
    v_cap := floor(v_placement.fee_amount_minor * v_rate / 100)::bigint;
    select coalesce(sum(amount_minor),0) into v_committed from public.vendor_payouts
      where tenant_id=p_tenant_id and placement_id=v_row.placement_id
        and vendor_record_id=v_row.vendor_record_id and status<>'Cancelled'
        and payout_id<>v_row.payout_id;
    if v_committed+v_row.amount_minor>v_cap then
      raise exception 'Vendor payout exceeds the placement commission cap' using errcode='23514';
    end if;

    if v_existing_found then
      if v_existing.payout_number is distinct from v_row.payout_number
        or v_existing.vendor_record_id is distinct from v_row.vendor_record_id
        or v_existing.placement_id is distinct from v_row.placement_id
        or v_existing.candidate_record_id is distinct from v_row.candidate_record_id
        or v_existing.amount_minor is distinct from v_row.amount_minor
        or v_existing.currency is distinct from v_row.currency
        or v_existing.due_date is distinct from v_row.due_date
        or v_existing.vendor_invoice_document_id is distinct from v_row.vendor_invoice_document_id
        or v_existing.vendor_invoice_reference is distinct from v_row.vendor_invoice_reference
        or v_existing.note is distinct from v_row.note
        or v_existing.created_at is distinct from v_row.created_at
        or v_existing.created_by is distinct from v_row.created_by
        or v_existing.created_by_name is distinct from v_row.created_by_name then
        raise exception 'Vendor payout immutable fields conflict' using errcode='23505';
      end if;
      if v_existing.status is distinct from v_row.status
        or v_existing.paid_amount_minor is distinct from v_row.paid_amount_minor
        or v_existing.paid_at is distinct from v_row.paid_at
        or v_existing.version is distinct from v_row.version
        or v_existing.snapshot is distinct from v_row.snapshot
        or v_existing.updated_at is distinct from v_row.updated_at
        or v_existing.updated_by is distinct from v_row.updated_by
        or v_existing.updated_by_name is distinct from v_row.updated_by_name then
        update public.vendor_payouts set status=v_row.status,paid_amount_minor=v_row.paid_amount_minor,
          paid_at=v_row.paid_at,version=v_row.version,snapshot=v_row.snapshot,updated_at=v_row.updated_at,
          updated_by=v_row.updated_by,updated_by_name=v_row.updated_by_name
        where tenant_id=p_tenant_id and payout_id=v_row.payout_id;
      end if;
    else
      if (v_row.status<>'Draft' and not v_row.legacy_imported) or v_row.paid_amount_minor<>0 or v_row.paid_at is not null or v_row.legacy_paid then
        raise exception 'New vendor payout must start as an unpaid draft' using errcode='23514';
      end if;
      insert into public.vendor_payouts(
        tenant_id,payout_id,payout_number,vendor_record_id,placement_id,candidate_record_id,amount_minor,commission_rate,legacy_imported,currency,
        due_date,vendor_invoice_document_id,vendor_invoice_reference,note,status,paid_amount_minor,paid_at,legacy_paid,
        created_at,created_by,created_by_name,updated_at,updated_by,updated_by_name,version,snapshot
      ) values (
        p_tenant_id,v_row.payout_id,v_row.payout_number,v_row.vendor_record_id,v_row.placement_id,v_row.candidate_record_id,
        v_row.amount_minor,v_row.commission_rate,v_row.legacy_imported,v_row.currency,v_row.due_date,v_row.vendor_invoice_document_id,v_row.vendor_invoice_reference,
        v_row.note,v_row.status,v_row.paid_amount_minor,v_row.paid_at,false,v_row.created_at,v_row.created_by,
        v_row.created_by_name,v_row.updated_at,v_row.updated_by,v_row.updated_by_name,v_row.version,v_row.snapshot
      );
    end if;
  end loop;

  for v_payment in
    select * from jsonb_to_recordset(p_vendor_payout_payments) as r(
      payment_id text,payout_id text,vendor_record_id text,amount_minor bigint,paid_date date,currency text,
      method text,transaction_reference text,note text,actor_id text,actor_name text,recorded_at timestamptz
    )
  loop
    if coalesce(trim(v_payment.payment_id),'')='' or v_payment.amount_minor is null or v_payment.amount_minor<=0
      or v_payment.paid_date is null or v_payment.currency !~ '^[A-Z]{3}$'
      or v_payment.method not in ('Bank Transfer','NEFT','RTGS','IMPS','UPI','Cheque','Cash','Other')
      or (v_payment.method<>'Cash' and char_length(trim(coalesce(v_payment.transaction_reference,'')))<2) then
      raise exception 'Invalid vendor payout payment row' using errcode='23514';
    end if;
    if not exists (select 1 from public.vendor_payouts p where p.tenant_id=p_tenant_id
      and p.payout_id=v_payment.payout_id and p.vendor_record_id=v_payment.vendor_record_id
      and p.currency=v_payment.currency and p.status in ('Partially Paid','Paid')) then
      raise exception 'Vendor payout payment is not linked to a settled payout' using errcode='23503';
    end if;
    select * into v_existing_payment from public.vendor_payout_payments
      where tenant_id=p_tenant_id and payment_id=v_payment.payment_id;
    if found then
      if v_existing_payment.payout_id is distinct from v_payment.payout_id
        or v_existing_payment.amount_minor is distinct from v_payment.amount_minor
        or v_existing_payment.paid_date is distinct from v_payment.paid_date
        or v_existing_payment.currency is distinct from v_payment.currency
        or v_existing_payment.method is distinct from v_payment.method
        or v_existing_payment.transaction_reference is distinct from v_payment.transaction_reference
        or v_existing_payment.note is distinct from v_payment.note
        or v_existing_payment.actor_id is distinct from v_payment.actor_id
        or v_existing_payment.actor_name is distinct from v_payment.actor_name
        or v_existing_payment.recorded_at is distinct from v_payment.recorded_at then
        raise exception 'Vendor payout payment ID was reused with different facts' using errcode='23505';
      end if;
    else
      insert into public.vendor_payout_payments(
        tenant_id,payment_id,payout_id,amount_minor,paid_date,currency,method,transaction_reference,note,actor_id,actor_name,recorded_at
      ) values (
        p_tenant_id,v_payment.payment_id,v_payment.payout_id,v_payment.amount_minor,v_payment.paid_date,v_payment.currency,v_payment.method,
        nullif(trim(v_payment.transaction_reference),''),v_payment.note,v_payment.actor_id,v_payment.actor_name,v_payment.recorded_at
      );
    end if;
  end loop;

  for v_row in
    select * from jsonb_to_recordset(p_vendor_payouts) as r(
      payout_id text,amount_minor bigint,paid_amount_minor bigint,status text,legacy_paid boolean
    )
  loop
    select coalesce(sum(amount_minor),0) into v_paid from public.vendor_payout_payments
      where tenant_id=p_tenant_id and payout_id=v_row.payout_id;
    if v_row.legacy_paid=false and v_paid<>v_row.paid_amount_minor then
      raise exception 'Vendor payout paid balance does not reconcile to its payment ledger' using errcode='23514';
    end if;
    if v_paid>v_row.amount_minor then
      raise exception 'Vendor payout payment ledger exceeds the payout amount' using errcode='23514';
    end if;
  end loop;

  for v_event in
    select * from jsonb_to_recordset(p_vendor_payout_events) as r(
      event_id text,payout_id text,vendor_record_id text,action text,from_status text,to_status text,
      actor_id text,actor_name text,occurred_at timestamptz,note text,payment_id text
    )
  loop
    if not exists (select 1 from public.vendor_payouts p where p.tenant_id=p_tenant_id
      and p.payout_id=v_event.payout_id and p.vendor_record_id=v_event.vendor_record_id) then
      raise exception 'Vendor payout event link is invalid' using errcode='23503';
    end if;
    select * into v_existing_event from public.vendor_payout_events
      where tenant_id=p_tenant_id and event_id=v_event.event_id;
    if found then
      if v_existing_event.payout_id is distinct from v_event.payout_id
        or v_existing_event.vendor_record_id is distinct from v_event.vendor_record_id
        or v_existing_event.action is distinct from v_event.action
        or v_existing_event.from_status is distinct from v_event.from_status
        or v_existing_event.to_status is distinct from v_event.to_status
        or v_existing_event.actor_id is distinct from v_event.actor_id
        or v_existing_event.actor_name is distinct from v_event.actor_name
        or v_existing_event.note is distinct from v_event.note
        or v_existing_event.occurred_at is distinct from v_event.occurred_at
        or v_existing_event.payment_id is distinct from v_event.payment_id then
        raise exception 'Vendor payout event ID was reused with different metadata' using errcode='23505';
      end if;
    else
      insert into public.vendor_payout_events(
        tenant_id,event_id,payout_id,vendor_record_id,action,from_status,to_status,actor_id,actor_name,occurred_at,note,payment_id
      ) values (
        p_tenant_id,v_event.event_id,v_event.payout_id,v_event.vendor_record_id,v_event.action,v_event.from_status,
        v_event.to_status,v_event.actor_id,v_event.actor_name,v_event.occurred_at,v_event.note,v_event.payment_id
      );
    end if;
  end loop;

  return v_result;
exception
  when unique_violation then return jsonb_build_object('saved',false,'reason','vendor_payout_conflict');
  when foreign_key_violation then return jsonb_build_object('saved',false,'reason','vendor_payout_link_conflict');
  when check_violation or invalid_text_representation then return jsonb_build_object('saved',false,'reason','vendor_payout_invalid');
end;
$$;

revoke all on function public.recruitos_record_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)
  from public,anon,authenticated;
grant execute on function public.recruitos_record_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)
  to service_role;

comment on table public.vendor_payouts is
  'Tenant-scoped vendor commission payout terms linked to a joined placement; workspace JSON remains the compatibility read model.';
comment on table public.vendor_payout_payments is
  'Append-only partial/full vendor payout payment ledger with unique transaction references.';
comment on table public.vendor_payout_events is
  'Append-only vendor payout creation, approval, cancellation and payment audit history.';
),
  method text not null check (method in ('Bank Transfer','NEFT','RTGS','IMPS','UPI','Cheque','Cash','Other')),
  transaction_reference text check (transaction_reference is null or char_length(transaction_reference) <= 100),
  note text not null default '' check (char_length(note) <= 500),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_name text not null check (char_length(trim(actor_name)) between 1 and 120),
  recorded_at timestamptz not null,
  primary key (tenant_id, payment_id),
  unique (tenant_id, payout_id, payment_id),
  foreign key (tenant_id, payout_id)
    references public.vendor_payouts(tenant_id, payout_id) on delete restrict,
  check (method = 'Cash' or char_length(trim(coalesce(transaction_reference,''))) >= 2)
);
create unique index if not exists vendor_payout_payments_transaction_reference_uidx
  on public.vendor_payout_payments(tenant_id, lower(trim(transaction_reference)))
  where transaction_reference is not null and trim(transaction_reference) <> '';
create index if not exists vendor_payout_payments_tenant_payout_date_idx
  on public.vendor_payout_payments(tenant_id, payout_id, paid_date desc);

create table if not exists public.vendor_payout_events (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  event_id text not null check (char_length(trim(event_id)) between 1 and 100),
  payout_id text not null,
  vendor_record_id text not null,
  action text not null check (action in ('created','status_changed','cancelled','payment_recorded')),
  from_status text check (from_status is null or from_status in ('Draft','Pending Approval','Approved','Partially Paid','Paid','Cancelled')),
  to_status text not null check (to_status in ('Draft','Pending Approval','Approved','Partially Paid','Paid','Cancelled')),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 128),
  actor_name text not null check (char_length(trim(actor_name)) between 1 and 120),
  occurred_at timestamptz not null,
  note text not null default '' check (char_length(note) <= 500),
  payment_id text,
  primary key (tenant_id, event_id),
  foreign key (tenant_id, payout_id)
    references public.vendor_payouts(tenant_id, payout_id) on delete restrict,
  foreign key (tenant_id, payout_id, payment_id)
    references public.vendor_payout_payments(tenant_id, payout_id, payment_id) on delete restrict,
  check (
    (action = 'created' and from_status is null and to_status = 'Draft' and payment_id is null)
    or (action = 'status_changed' and from_status is not null and from_status <> to_status and payment_id is null)
    or (action = 'cancelled' and from_status in ('Draft','Pending Approval') and to_status = 'Cancelled' and payment_id is null)
    or (action = 'payment_recorded' and from_status in ('Approved','Partially Paid') and to_status in ('Partially Paid','Paid') and payment_id is not null)
  )
);
create index if not exists vendor_payout_events_tenant_payout_time_idx
  on public.vendor_payout_events(tenant_id, payout_id, occurred_at desc);

alter table public.vendor_payouts enable row level security;
alter table public.vendor_payout_payments enable row level security;
alter table public.vendor_payout_events enable row level security;
revoke all on table public.vendor_payouts, public.vendor_payout_payments, public.vendor_payout_events
  from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_vendor_payout_mutation()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Vendor payout records cannot be deleted' using errcode='55000';
  end if;
  if new.tenant_id is distinct from old.tenant_id
    or new.payout_id is distinct from old.payout_id
    or new.payout_number is distinct from old.payout_number
    or new.vendor_record_id is distinct from old.vendor_record_id
    or new.placement_id is distinct from old.placement_id
    or new.candidate_record_id is distinct from old.candidate_record_id
    or new.amount_minor is distinct from old.amount_minor
    or new.currency is distinct from old.currency
    or new.due_date is distinct from old.due_date
    or new.vendor_invoice_document_id is distinct from old.vendor_invoice_document_id
    or new.vendor_invoice_reference is distinct from old.vendor_invoice_reference
    or new.note is distinct from old.note
    or new.created_at is distinct from old.created_at
    or new.created_by is distinct from old.created_by
    or new.created_by_name is distinct from old.created_by_name
    or new.legacy_paid is distinct from old.legacy_paid then
    raise exception 'Vendor payout commercial terms and attribution are immutable' using errcode='55000';
  end if;
  if new.status is distinct from old.status then
    if not (
      (old.status='Draft' and new.status='Pending Approval')
      or (old.status='Pending Approval' and new.status='Approved')
      or (old.status in ('Draft','Pending Approval') and new.status='Cancelled' and old.paid_amount_minor=0)
      or (old.status='Approved' and new.status in ('Partially Paid','Paid'))
      or (old.status='Partially Paid' and new.status='Paid')
    ) then
      raise exception 'Vendor payout status transition is invalid' using errcode='55000';
    end if;
  elsif new.paid_amount_minor is distinct from old.paid_amount_minor then
    if old.status not in ('Approved','Partially Paid') or new.status not in ('Partially Paid','Paid') then
      raise exception 'Vendor payout balance can change only through payment capture' using errcode='55000';
    end if;
  end if;
  if (new.status='Paid' and new.legacy_paid=false and (new.paid_amount_minor<>new.amount_minor or new.paid_at is null))
    or (new.status='Partially Paid' and (new.paid_amount_minor<=0 or new.paid_amount_minor>=new.amount_minor or new.paid_at is not null))
    or (new.status in ('Draft','Pending Approval','Approved','Cancelled') and (new.paid_amount_minor<>0 or new.paid_at is not null)) then
    raise exception 'Vendor payout settlement metadata does not match its status' using errcode='23514';
  end if;
  if new.version <> old.version + 1 then
    raise exception 'Vendor payout version must advance exactly once' using errcode='55000';
  end if;
  return new;
end;
$$;
drop trigger if exists vendor_payouts_guard_mutation on public.vendor_payouts;
create trigger vendor_payouts_guard_mutation before update or delete on public.vendor_payouts
for each row execute function public.recruitos_guard_vendor_payout_mutation();

create or replace function public.recruitos_reject_vendor_payout_ledger_mutation()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  raise exception 'Vendor payout payments and events are append-only' using errcode='55000';
end;
$$;
drop trigger if exists vendor_payout_payments_append_only on public.vendor_payout_payments;
create trigger vendor_payout_payments_append_only before update or delete on public.vendor_payout_payments
for each row execute function public.recruitos_reject_vendor_payout_ledger_mutation();
drop trigger if exists vendor_payout_events_append_only on public.vendor_payout_events;
create trigger vendor_payout_events_append_only before update or delete on public.vendor_payout_events
for each row execute function public.recruitos_reject_vendor_payout_ledger_mutation();

create or replace function public.recruitos_guard_placement_vendor_payout_link()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if exists (
    select 1 from public.vendor_payouts p
    where p.tenant_id=old.tenant_id and p.placement_id=old.placement_id
  ) then
    if tg_op='DELETE' then
      raise exception 'A placement with vendor payout history cannot be deleted' using errcode='55000';
    end if;
    if new.status is distinct from 'Joined'
      or new.vendor_id is distinct from old.vendor_id
      or new.candidate_record_id is distinct from old.candidate_record_id
      or new.client_record_id is distinct from old.client_record_id
      or new.currency is distinct from old.currency then
      raise exception 'A placement linked to vendor payouts cannot be reassigned or unjoined' using errcode='55000';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
drop trigger if exists placements_guard_vendor_payout_link on public.placements;
create trigger placements_guard_vendor_payout_link before update or delete on public.placements
for each row execute function public.recruitos_guard_placement_vendor_payout_link();

-- Extends the existing atomic placement RPC with payout, payment and payout-event rows.
-- It first runs the recruiter-incentive/placement transaction, then persists vendor
-- ledger rows; any later failure rolls the entire nested transaction back.
create or replace function public.recruitos_record_placement_workflow(
  p_tenant_id uuid,
  p_expected_workspace jsonb,
  p_workspace jsonb,
  p_audit_events jsonb,
  p_submissions jsonb,
  p_pipeline_events jsonb,
  p_interviews jsonb,
  p_interview_events jsonb,
  p_placements jsonb,
  p_offer_documents jsonb,
  p_offer_document_events jsonb,
  p_guarantees jsonb,
  p_guarantee_events jsonb,
  p_deleted_placement_ids jsonb,
  p_recruiter_incentives jsonb,
  p_recruiter_incentive_events jsonb,
  p_vendor_payouts jsonb,
  p_vendor_payout_events jsonb,
  p_vendor_payout_payments jsonb
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_result jsonb;
  v_row record;
  v_event record;
  v_payment record;
  v_existing public.vendor_payouts%rowtype;
  v_existing_event public.vendor_payout_events%rowtype;
  v_existing_payment public.vendor_payout_payments%rowtype;
  v_placement public.placements%rowtype;
  v_vendor jsonb;
  v_rate numeric;
  v_cap bigint;
  v_committed bigint;
  v_paid bigint;
  v_count integer;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'RecruitOS vendor payout RPC is service-role only' using errcode='42501';
  end if;
  if jsonb_typeof(p_vendor_payouts) is distinct from 'array'
    or jsonb_typeof(p_vendor_payout_events) is distinct from 'array'
    or jsonb_typeof(p_vendor_payout_payments) is distinct from 'array' then
    raise exception 'RecruitOS vendor payout transaction payload is invalid' using errcode='22023';
  end if;
  if jsonb_array_length(p_vendor_payouts)>200
    or jsonb_array_length(p_vendor_payout_events)>1000
    or jsonb_array_length(p_vendor_payout_payments)>500 then
    raise exception 'RecruitOS vendor payout transaction payload exceeds its row limit' using errcode='22023';
  end if;

  v_result := public.recruitos_record_placement_workflow(
    p_tenant_id,p_expected_workspace,p_workspace,p_audit_events,p_submissions,p_pipeline_events,
    p_interviews,p_interview_events,p_placements,p_offer_documents,p_offer_document_events,
    p_guarantees,p_guarantee_events,p_deleted_placement_ids,p_recruiter_incentives,p_recruiter_incentive_events
  );
  if coalesce((v_result->>'saved')::boolean,false) is false then
    return v_result;
  end if;

  for v_row in
    select * from jsonb_to_recordset(p_vendor_payouts) as r(
      payout_id text,payout_number text,vendor_record_id text,placement_id text,candidate_record_id text,
      amount_minor bigint,currency text,due_date date,vendor_invoice_document_id text,
      vendor_invoice_reference text,note text,status text,paid_amount_minor bigint,paid_at timestamptz,
      created_at timestamptz,created_by text,created_by_name text,updated_at timestamptz,
      updated_by text,updated_by_name text,version integer,legacy_paid boolean,snapshot jsonb
    )
  loop
    if coalesce(trim(v_row.payout_id),'')='' or coalesce(trim(v_row.vendor_record_id),'')=''
      or coalesce(trim(v_row.placement_id),'')='' or coalesce(trim(v_row.candidate_record_id),'')=''
      or v_row.amount_minor is null or v_row.amount_minor<=0
      or v_row.currency !~ '^[A-Z]{3}$' or v_row.due_date is null
      or v_row.status not in ('Draft','Pending Approval','Approved','Partially Paid','Paid','Cancelled')
      or v_row.paid_amount_minor is null or v_row.paid_amount_minor<0 or v_row.paid_amount_minor>v_row.amount_minor
      or v_row.snapshot is null or jsonb_typeof(v_row.snapshot) is distinct from 'object' then
      raise exception 'Invalid vendor payout row' using errcode='23514';
    end if;
    select * into v_placement from public.placements p
      where p.tenant_id=p_tenant_id and p.placement_id=v_row.placement_id for update;
    if not found or v_placement.status<>'Joined' or v_placement.vendor_id is distinct from v_row.vendor_record_id
      or v_placement.candidate_record_id is distinct from v_row.candidate_record_id
      or v_placement.currency is distinct from v_row.currency then
      raise exception 'Vendor payout placement link is invalid' using errcode='23503';
    end if;
    select item.value into v_vendor
      from jsonb_array_elements(coalesce(p_workspace->'workspaceData'->'Vendors','[]'::jsonb)) as item(value)
      where item.value->>'id'=v_row.vendor_record_id limit 1;
    if v_vendor is null or lower(coalesce(v_vendor->>'status',''))<>'active' then
      raise exception 'Vendor payout vendor is missing or inactive' using errcode='23503';
    end if;
    begin v_rate := (v_vendor->>'commissionRate')::numeric;
    exception when others then raise exception 'Vendor commission rate is invalid' using errcode='23514'; end;
    if v_rate<=0 or v_rate>100 or v_placement.fee_amount_minor is null then
      raise exception 'Vendor commission cap is unavailable' using errcode='23514';
    end if;
    v_cap := floor(v_placement.fee_amount_minor * v_rate / 100)::bigint;
    select coalesce(sum(amount_minor),0) into v_committed from public.vendor_payouts
      where tenant_id=p_tenant_id and placement_id=v_row.placement_id
        and vendor_record_id=v_row.vendor_record_id and status<>'Cancelled'
        and payout_id<>v_row.payout_id;
    if v_committed+v_row.amount_minor>v_cap then
      raise exception 'Vendor payout exceeds the placement commission cap' using errcode='23514';
    end if;

    select * into v_existing from public.vendor_payouts
      where tenant_id=p_tenant_id and payout_id=v_row.payout_id for update;
    if found then
      if v_existing.payout_number is distinct from v_row.payout_number
        or v_existing.vendor_record_id is distinct from v_row.vendor_record_id
        or v_existing.placement_id is distinct from v_row.placement_id
        or v_existing.candidate_record_id is distinct from v_row.candidate_record_id
        or v_existing.amount_minor is distinct from v_row.amount_minor
        or v_existing.currency is distinct from v_row.currency
        or v_existing.due_date is distinct from v_row.due_date
        or v_existing.vendor_invoice_document_id is distinct from v_row.vendor_invoice_document_id
        or v_existing.vendor_invoice_reference is distinct from v_row.vendor_invoice_reference
        or v_existing.note is distinct from v_row.note
        or v_existing.created_at is distinct from v_row.created_at
        or v_existing.created_by is distinct from v_row.created_by
        or v_existing.created_by_name is distinct from v_row.created_by_name then
        raise exception 'Vendor payout immutable fields conflict' using errcode='23505';
      end if;
      if v_existing.status is distinct from v_row.status
        or v_existing.paid_amount_minor is distinct from v_row.paid_amount_minor
        or v_existing.paid_at is distinct from v_row.paid_at
        or v_existing.version is distinct from v_row.version
        or v_existing.snapshot is distinct from v_row.snapshot
        or v_existing.updated_at is distinct from v_row.updated_at
        or v_existing.updated_by is distinct from v_row.updated_by then
        update public.vendor_payouts set status=v_row.status,paid_amount_minor=v_row.paid_amount_minor,
          paid_at=v_row.paid_at,version=v_row.version,snapshot=v_row.snapshot,updated_at=v_row.updated_at,
          updated_by=v_row.updated_by,updated_by_name=v_row.updated_by_name
        where tenant_id=p_tenant_id and payout_id=v_row.payout_id;
      end if;
    else
      if v_row.status<>'Draft' or v_row.paid_amount_minor<>0 or v_row.paid_at is not null or v_row.legacy_paid then
        raise exception 'New vendor payout must start as an unpaid draft' using errcode='23514';
      end if;
      insert into public.vendor_payouts(
        tenant_id,payout_id,payout_number,vendor_record_id,placement_id,candidate_record_id,amount_minor,currency,
        due_date,vendor_invoice_document_id,vendor_invoice_reference,note,status,paid_amount_minor,paid_at,legacy_paid,
        created_at,created_by,created_by_name,updated_at,updated_by,updated_by_name,version,snapshot
      ) values (
        p_tenant_id,v_row.payout_id,v_row.payout_number,v_row.vendor_record_id,v_row.placement_id,v_row.candidate_record_id,
        v_row.amount_minor,v_row.currency,v_row.due_date,v_row.vendor_invoice_document_id,v_row.vendor_invoice_reference,
        v_row.note,v_row.status,v_row.paid_amount_minor,v_row.paid_at,false,v_row.created_at,v_row.created_by,
        v_row.created_by_name,v_row.updated_at,v_row.updated_by,v_row.updated_by_name,v_row.version,v_row.snapshot
      );
    end if;
  end loop;

  for v_payment in
    select * from jsonb_to_recordset(p_vendor_payout_payments) as r(
      payment_id text,payout_id text,vendor_record_id text,amount_minor bigint,paid_date date,currency text,
      method text,transaction_reference text,note text,actor_id text,actor_name text,recorded_at timestamptz
    )
  loop
    if coalesce(trim(v_payment.payment_id),'')='' or v_payment.amount_minor is null or v_payment.amount_minor<=0
      or v_payment.paid_date is null or v_payment.currency !~ '^[A-Z]{3}$'
      or v_payment.method not in ('Bank Transfer','NEFT','RTGS','IMPS','UPI','Cheque','Cash','Other')
      or (v_payment.method<>'Cash' and char_length(trim(coalesce(v_payment.transaction_reference,'')))<2) then
      raise exception 'Invalid vendor payout payment row' using errcode='23514';
    end if;
    if not exists (select 1 from public.vendor_payouts p where p.tenant_id=p_tenant_id
      and p.payout_id=v_payment.payout_id and p.vendor_record_id=v_payment.vendor_record_id
      and p.currency=v_payment.currency and p.status in ('Partially Paid','Paid')) then
      raise exception 'Vendor payout payment is not linked to a settled payout' using errcode='23503';
    end if;
    select * into v_existing_payment from public.vendor_payout_payments
      where tenant_id=p_tenant_id and payment_id=v_payment.payment_id;
    if found then
      if v_existing_payment.payout_id is distinct from v_payment.payout_id
        or v_existing_payment.amount_minor is distinct from v_payment.amount_minor
        or v_existing_payment.paid_date is distinct from v_payment.paid_date
        or v_existing_payment.method is distinct from v_payment.method
        or v_existing_payment.transaction_reference is distinct from v_payment.transaction_reference
        or v_existing_payment.note is distinct from v_payment.note
        or v_existing_payment.actor_id is distinct from v_payment.actor_id
        or v_existing_payment.actor_name is distinct from v_payment.actor_name
        or v_existing_payment.recorded_at is distinct from v_payment.recorded_at then
        raise exception 'Vendor payout payment ID was reused with different facts' using errcode='23505';
      end if;
    else
      insert into public.vendor_payout_payments(
        tenant_id,payment_id,payout_id,amount_minor,paid_date,method,transaction_reference,note,actor_id,actor_name,recorded_at
      ) values (
        p_tenant_id,v_payment.payment_id,v_payment.payout_id,v_payment.amount_minor,v_payment.paid_date,v_payment.method,
        nullif(trim(v_payment.transaction_reference),''),v_payment.note,v_payment.actor_id,v_payment.actor_name,v_payment.recorded_at
      );
    end if;
  end loop;

  for v_row in
    select * from jsonb_to_recordset(p_vendor_payouts) as r(
      payout_id text,amount_minor bigint,paid_amount_minor bigint,status text,legacy_paid boolean
    )
  loop
    select coalesce(sum(amount_minor),0) into v_paid from public.vendor_payout_payments
      where tenant_id=p_tenant_id and payout_id=v_row.payout_id;
    if v_row.legacy_paid=false and v_paid<>v_row.paid_amount_minor then
      raise exception 'Vendor payout paid balance does not reconcile to its payment ledger' using errcode='23514';
    end if;
    if v_paid>v_row.amount_minor then
      raise exception 'Vendor payout payment ledger exceeds the payout amount' using errcode='23514';
    end if;
  end loop;

  for v_event in
    select * from jsonb_to_recordset(p_vendor_payout_events) as r(
      event_id text,payout_id text,vendor_record_id text,action text,from_status text,to_status text,
      actor_id text,actor_name text,occurred_at timestamptz,note text,payment_id text
    )
  loop
    if not exists (select 1 from public.vendor_payouts p where p.tenant_id=p_tenant_id
      and p.payout_id=v_event.payout_id and p.vendor_record_id=v_event.vendor_record_id) then
      raise exception 'Vendor payout event link is invalid' using errcode='23503';
    end if;
    select * into v_existing_event from public.vendor_payout_events
      where tenant_id=p_tenant_id and event_id=v_event.event_id;
    if found then
      if v_existing_event.payout_id is distinct from v_event.payout_id
        or v_existing_event.action is distinct from v_event.action
        or v_existing_event.from_status is distinct from v_event.from_status
        or v_existing_event.to_status is distinct from v_event.to_status
        or v_existing_event.actor_id is distinct from v_event.actor_id
        or v_existing_event.actor_name is distinct from v_event.actor_name
        or v_existing_event.note is distinct from v_event.note
        or v_existing_event.occurred_at is distinct from v_event.occurred_at
        or v_existing_event.payment_id is distinct from v_event.payment_id then
        raise exception 'Vendor payout event ID was reused with different metadata' using errcode='23505';
      end if;
    else
      insert into public.vendor_payout_events(
        tenant_id,event_id,payout_id,vendor_record_id,action,from_status,to_status,actor_id,actor_name,occurred_at,note,payment_id
      ) values (
        p_tenant_id,v_event.event_id,v_event.payout_id,v_event.vendor_record_id,v_event.action,v_event.from_status,
        v_event.to_status,v_event.actor_id,v_event.actor_name,v_event.occurred_at,v_event.note,v_event.payment_id
      );
    end if;
  end loop;

  return v_result;
exception
  when unique_violation then return jsonb_build_object('saved',false,'reason','vendor_payout_conflict');
  when foreign_key_violation then return jsonb_build_object('saved',false,'reason','vendor_payout_link_conflict');
  when check_violation or invalid_text_representation then return jsonb_build_object('saved',false,'reason','vendor_payout_invalid');
end;
$$;

revoke all on function public.recruitos_record_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)
  from public,anon,authenticated;
grant execute on function public.recruitos_record_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)
  to service_role;

comment on table public.vendor_payouts is
  'Tenant-scoped vendor commission payout terms linked to a joined placement; workspace JSON remains the compatibility read model.';
comment on table public.vendor_payout_payments is
  'Append-only partial/full vendor payout payment ledger with unique transaction references.';
comment on table public.vendor_payout_events is
  'Append-only vendor payout creation, approval, cancellation and payment audit history.';
