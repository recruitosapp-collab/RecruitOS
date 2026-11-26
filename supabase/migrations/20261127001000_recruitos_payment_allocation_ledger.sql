-- RecruitOS normalized payment and invoice-allocation ledger.
-- Workspace JSON remains the compatibility model. The service-only RPC atomically
-- compare-and-swaps the workspace, projects immutable payment allocations, and
-- composes the bank-statement reconciliation RPC when statement rows change.
-- Apply after 20261126230000_recruitos_bank_statement_reconciliation.sql and
-- validate only in a disposable non-production PostgreSQL/Supabase project.

do $$
begin
  if to_regclass('public.bank_statement_rows') is null
     or to_regclass('public.bank_statement_events') is null
     or to_regprocedure('public.recruitos_record_bank_statement_reconciliation(uuid,jsonb,jsonb)') is null then
    raise exception 'Apply the bank statement reconciliation migration before the payment allocation ledger.';
  end if;
end;
$$;

create table if not exists public.payments (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  payment_id text not null check (char_length(payment_id) between 1 and 120),
  client_id text,
  client_name_snapshot text not null check (char_length(trim(client_name_snapshot)) between 1 and 200),
  payment_reference text not null default '' check (char_length(payment_reference) <= 120),
  received_on date not null,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  payment_method text not null check (payment_method in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')),
  receipt_document_id text check (receipt_document_id is null or char_length(receipt_document_id) <= 120),
  status text not null check (status in ('Recorded', 'Voided')),
  voided_at timestamptz,
  voided_by text,
  void_reason text,
  created_at timestamptz not null,
  created_by text not null check (char_length(created_by) between 1 and 120),
  updated_at timestamptz not null,
  updated_by text not null check (char_length(updated_by) between 1 and 120),
  source_snapshot jsonb not null check (jsonb_typeof(source_snapshot) = 'object'),
  primary key (tenant_id, payment_id),
  check (
    (status = 'Recorded' and voided_at is null and voided_by is null and void_reason is null)
    or
    (status = 'Voided' and voided_at is not null and voided_by is not null
      and char_length(trim(void_reason)) between 8 and 500)
  )
);

create table if not exists public.payment_allocations (
  tenant_id uuid not null,
  payment_id text not null,
  invoice_id text not null check (char_length(invoice_id) between 1 and 120),
  invoice_number_snapshot text not null check (char_length(trim(invoice_number_snapshot)) between 1 and 120),
  amount_minor bigint not null check (amount_minor > 0),
  source_snapshot jsonb not null check (jsonb_typeof(source_snapshot) = 'object'),
  created_at timestamptz not null default now(),
  primary key (tenant_id, payment_id, invoice_id),
  foreign key (tenant_id, payment_id)
    references public.payments (tenant_id, payment_id) on delete restrict
);

create table if not exists public.payment_events (
  tenant_id uuid not null,
  event_id uuid not null,
  payment_id text not null,
  action text not null check (action in ('recorded', 'voided')),
  actor_id text not null check (char_length(actor_id) between 1 and 120),
  occurred_at timestamptz not null,
  reason text,
  event_snapshot jsonb not null check (jsonb_typeof(event_snapshot) = 'object'),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, payment_id)
    references public.payments (tenant_id, payment_id) on delete restrict
);

create index if not exists payments_tenant_received_idx
  on public.payments (tenant_id, received_on desc, payment_id);
create index if not exists payments_tenant_client_idx
  on public.payments (tenant_id, client_id, received_on desc);
create index if not exists payment_allocations_invoice_idx
  on public.payment_allocations (tenant_id, invoice_id, payment_id);
create index if not exists payment_events_payment_time_idx
  on public.payment_events (tenant_id, payment_id, occurred_at desc);

alter table public.payments enable row level security;
alter table public.payment_allocations enable row level security;
alter table public.payment_events enable row level security;

revoke all on table public.payments from public, anon, authenticated, service_role;
revoke all on table public.payment_allocations from public, anon, authenticated, service_role;
revoke all on table public.payment_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_payment()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '55000', message = 'Payment receipts cannot be deleted; void a receipt with a reason.';
  end if;

  if row(
    old.tenant_id, old.payment_id, old.client_id, old.client_name_snapshot,
    old.payment_reference, old.received_on, old.amount_minor, old.currency,
    old.payment_method, old.receipt_document_id, old.created_at, old.created_by, old.source_snapshot
  ) is distinct from row(
    new.tenant_id, new.payment_id, new.client_id, new.client_name_snapshot,
    new.payment_reference, new.received_on, new.amount_minor, new.currency,
    new.payment_method, new.receipt_document_id, new.created_at, new.created_by, new.source_snapshot
  ) then
    raise exception using errcode = '55000', message = 'Recorded payment facts and allocation source snapshots are immutable.';
  end if;

  if old.status = 'Voided' then
    raise exception using errcode = '55000', message = 'Voided payment receipts are immutable.';
  end if;

  if new.status = 'Voided' then
    if new.voided_at is null or new.voided_by is null
       or char_length(trim(coalesce(new.void_reason, ''))) not between 8 and 500 then
      raise exception using errcode = '23514', message = 'A payment void requires a server-attributed timestamp, actor and reason.';
    end if;
    return new;
  end if;

  if row(old.status, old.voided_at, old.voided_by, old.void_reason, old.updated_at, old.updated_by)
     is distinct from
     row(new.status, new.voided_at, new.voided_by, new.void_reason, new.updated_at, new.updated_by) then
    raise exception using errcode = '55000', message = 'Payment metadata can change only during the one-way void transition.';
  end if;
  return new;
end;
$$;

create or replace function public.recruitos_reject_payment_allocation_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  raise exception using errcode = '55000', message = 'Payment allocation facts are immutable; void the parent payment to reverse an allocation.';
end;
$$;

create or replace function public.recruitos_reject_payment_event_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  raise exception using errcode = '55000', message = 'Payment events are append-only.';
end;
$$;

drop trigger if exists payments_guard on public.payments;
create trigger payments_guard
before update or delete on public.payments
for each row execute function public.recruitos_guard_payment();

drop trigger if exists payment_allocations_append_only on public.payment_allocations;
create trigger payment_allocations_append_only
before update or delete on public.payment_allocations
for each row execute function public.recruitos_reject_payment_allocation_mutation();

drop trigger if exists payment_events_append_only on public.payment_events;
create trigger payment_events_append_only
before update or delete on public.payment_events
for each row execute function public.recruitos_reject_payment_event_mutation();

-- Bank statement matches now carry a real tenant-scoped payment foreign key.
-- The old collection key remains for workspace compatibility and idempotent replay.
alter table public.bank_statement_rows
  add column if not exists matched_payment_id text;
alter table public.bank_statement_rows
  drop constraint if exists bank_statement_rows_payment_fk;
alter table public.bank_statement_rows
  add constraint bank_statement_rows_payment_fk
  foreign key (tenant_id, matched_payment_id)
  references public.payments (tenant_id, payment_id) on delete restrict;

alter table public.bank_statement_events
  add column if not exists payment_id text;
alter table public.bank_statement_events
  drop constraint if exists bank_statement_events_payment_fk;
alter table public.bank_statement_events
  add constraint bank_statement_events_payment_fk
  foreign key (tenant_id, payment_id)
  references public.payments (tenant_id, payment_id) on delete restrict;

create or replace function public.recruitos_link_bank_statement_payment()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_payment_id text;
begin
  if new.status = 'Matched' then
    if nullif(new.matched_collection_id, '') is null then
      raise exception using errcode = '23503', message = 'A matched bank row must reference a normalized payment.';
    end if;
    select payment_id into v_payment_id
    from public.payments
    where tenant_id = new.tenant_id and payment_id = new.matched_collection_id;
    if not found then
      raise exception using errcode = '23503', message = 'The matched collection receipt has no normalized payment record.';
    end if;
    new.matched_payment_id := v_payment_id;
  else
    new.matched_payment_id := null;
  end if;
  return new;
end;
$$;

create or replace function public.recruitos_link_bank_statement_event_payment()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_payment_id text;
begin
  if nullif(new.collection_id, '') is null then
    new.payment_id := null;
    return new;
  end if;
  select payment_id into v_payment_id
  from public.payments
  where tenant_id = new.tenant_id and payment_id = new.collection_id;
  if not found then
    raise exception using errcode = '23503', message = 'The bank statement event references a receipt without a normalized payment.';
  end if;
  new.payment_id := v_payment_id;
  return new;
end;
$$;

drop trigger if exists bank_statement_rows_payment_link on public.bank_statement_rows;
create trigger bank_statement_rows_payment_link
before insert or update on public.bank_statement_rows
for each row execute function public.recruitos_link_bank_statement_payment();

drop trigger if exists bank_statement_events_payment_link on public.bank_statement_events;
create trigger bank_statement_events_payment_link
before insert on public.bank_statement_events
for each row execute function public.recruitos_link_bank_statement_event_payment();

create or replace function public.recruitos_record_collection_finance(
  p_tenant_id uuid,
  p_expected_workspace jsonb,
  p_next_workspace jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_current_workspace jsonb;
  v_collections jsonb;
  v_invoices jsonb;
  v_imports jsonb;
  v_receipt jsonb;
  v_allocation jsonb;
  v_allocations jsonb;
  v_invoice jsonb;
  v_first_invoice jsonb;
  v_projection_item jsonb;
  v_existing public.payments%rowtype;
  v_existing_allocation public.payment_allocations%rowtype;
  v_payment_id text;
  v_invoice_id text;
  v_invoice_count integer;
  v_allocation_count integer;
  v_seen_invoice_ids text[];
  v_payment_ids text[] := array[]::text[];
  v_client_id text;
  v_client_name text;
  v_first_client_id text;
  v_first_client_name text;
  v_currency text;
  v_first_currency text;
  v_method text;
  v_reference text;
  v_receipt_document_id text;
  v_received numeric;
  v_received_on date;
  v_amount_minor bigint;
  v_allocation_amount numeric;
  v_allocation_minor bigint;
  v_allocated_minor bigint;
  v_adjustment numeric;
  v_invoice_gross_minor bigint;
  v_total_allocation_minor bigint := 0;
  v_voided boolean;
  v_voided_at timestamptz;
  v_voided_by text;
  v_void_reason text;
  v_created_at timestamptz;
  v_created_by text;
  v_updated_at timestamptz;
  v_updated_by text;
  v_source_snapshot jsonb;
  v_event_id uuid;
  v_payment_found boolean;
  v_store_found boolean;
  v_idempotent boolean := false;
  v_bank_changed boolean := false;
  v_projection jsonb := '[]'::jsonb;
  v_payment_meta jsonb := '[]'::jsonb;
  v_client_key text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required for collection finance persistence.';
  end if;
  if p_tenant_id is null then
    raise exception using errcode = '22023', message = 'A tenant ID is required.';
  end if;
  if jsonb_typeof(p_next_workspace) is distinct from 'object'
     or jsonb_typeof(p_next_workspace -> 'workspaceData') is distinct from 'object'
     or jsonb_typeof(p_next_workspace #> '{workspaceData,Collections}') is distinct from 'array'
     or jsonb_typeof(p_next_workspace #> '{workspaceData,Invoices}') is distinct from 'array' then
    raise exception using errcode = '22023', message = 'A workspace with invoice and collection registers is required.';
  end if;
  if p_expected_workspace is not null and jsonb_typeof(p_expected_workspace) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'The expected workspace snapshot is invalid.';
  end if;

  v_collections := p_next_workspace #> '{workspaceData,Collections}';
  v_invoices := p_next_workspace #> '{workspaceData,Invoices}';
  v_imports := coalesce(p_next_workspace #> '{workspaceData,BankStatementImports}', '[]'::jsonb);
  if jsonb_typeof(v_imports) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'The bank statement import register is invalid.';
  end if;
  if jsonb_array_length(v_collections) > 10000 or jsonb_array_length(v_invoices) > 10000 then
    raise exception using errcode = '22023', message = 'The collection finance workspace exceeds the supported record limit.';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception using errcode = '23503', message = 'The collection finance tenant does not exist.';
  end if;

  select payload into v_current_workspace
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace'
  for update;
  v_store_found := found;

  if v_store_found then
    if v_current_workspace = p_next_workspace then
      v_idempotent := true;
    elsif v_current_workspace is distinct from p_expected_workspace then
      raise exception using errcode = '40001', message = 'The workspace changed before collection finance could be committed.';
    end if;
  elsif p_expected_workspace is not null then
    raise exception using errcode = '40001', message = 'The workspace was removed before collection finance could be committed.';
  end if;

  v_bank_changed := coalesce(p_expected_workspace #> '{workspaceData,BankStatementImports}', '[]'::jsonb)
    is distinct from v_imports
    and (jsonb_array_length(v_imports) > 0
      or jsonb_array_length(coalesce(p_expected_workspace #> '{workspaceData,BankStatementImports}', '[]'::jsonb)) > 0);

  if exists (
    select 1 from public.payments existing
    where existing.tenant_id = p_tenant_id
      and not exists (
        select 1 from jsonb_array_elements(v_collections) incoming(value)
        where incoming.value ->> 'id' = existing.payment_id
      )
  ) then
    raise exception using errcode = '55000', message = 'Recorded payment receipts cannot be removed from the workspace.';
  end if;

  for v_receipt in select value from jsonb_array_elements(v_collections)
  loop
    if jsonb_typeof(v_receipt) is distinct from 'object' then
      raise exception using errcode = '22023', message = 'A payment receipt must be an object.';
    end if;
    v_payment_id := nullif(trim(v_receipt ->> 'id'), '');
    if v_payment_id is null or char_length(v_payment_id) > 120 or v_payment_id = any(v_payment_ids) then
      raise exception using errcode = '23505', message = 'Payment receipt IDs must be present and unique.';
    end if;
    v_payment_ids := array_append(v_payment_ids, v_payment_id);

    v_received := nullif(v_receipt ->> 'received', '')::numeric;
    if v_received is null or v_received <= 0 or v_received * 100 <> trunc(v_received * 100) then
      raise exception using errcode = '22023', message = 'Payment amounts must be positive and limited to two decimal places.';
    end if;
    v_amount_minor := round(v_received * 100)::bigint;
    if coalesce(v_receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then
      raise exception using errcode = '22023', message = 'A valid payment receipt date is required.';
    end if;
    v_received_on := substring(v_receipt ->> 'receivedDate' from 1 for 10)::date;
    v_method := nullif(trim(v_receipt ->> 'paymentMethod'), '');
    v_receipt_document_id := nullif(trim(v_receipt ->> 'receiptDocumentId'), '');
    if char_length(coalesce(v_receipt_document_id, '')) > 120 then
      raise exception using errcode = '22023', message = 'The payment receipt document reference is invalid.';
    end if;
    if v_method not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then
      raise exception using errcode = '22023', message = 'The payment method is not supported.';
    end if;
    v_reference := trim(coalesce(v_receipt ->> 'paymentReference', ''));
    if char_length(v_reference) > 120
       or (v_method in ('Bank Transfer', 'UPI', 'Cheque') and v_reference = '') then
      raise exception using errcode = '22023', message = 'The payment reference is invalid or required for this payment method.';
    end if;

    v_client_name := trim(coalesce(v_receipt ->> 'client', ''));
    v_client_id := nullif(trim(v_receipt ->> 'clientId'), '');
    v_currency := upper(nullif(trim(v_receipt ->> 'currency'), ''));
    v_seen_invoice_ids := array[]::text[];
    v_allocated_minor := 0;
    v_first_invoice := null;

    v_allocations := v_receipt -> 'allocations';
    if jsonb_typeof(v_allocations) is distinct from 'array' then
      v_invoice_id := nullif(trim(v_receipt ->> 'invoiceId'), '');
      if v_invoice_id is null then
        select count(*) into v_invoice_count
        from jsonb_array_elements(v_invoices) invoice_rows(value)
        where trim(coalesce(invoice_rows.value ->> 'invoice', '')) = trim(coalesce(v_receipt ->> 'invoice', ''));
        if v_invoice_count <> 1 then
          raise exception using errcode = '23503', message = 'A legacy payment must resolve to exactly one invoice by its stored invoice number.';
        end if;
        select value into v_invoice
        from jsonb_array_elements(v_invoices) invoice_rows(value)
        where trim(coalesce(invoice_rows.value ->> 'invoice', '')) = trim(coalesce(v_receipt ->> 'invoice', ''))
        limit 1;
        v_invoice_id := v_invoice ->> 'id';
      end if;
      v_allocations := jsonb_build_array(jsonb_build_object(
        'invoiceId', v_invoice_id,
        'invoice', coalesce(v_receipt ->> 'invoice', ''),
        'amount', v_receipt ->> 'received'
      ));
    end if;

    v_allocation_count := jsonb_array_length(v_allocations);
    if v_allocation_count < 1 or v_allocation_count > 50 then
      raise exception using errcode = '22023', message = 'A payment must allocate to between one and 50 invoices.';
    end if;
    if v_allocation_count > 1 and nullif(trim(v_receipt ->> 'invoiceId'), '') is not null then
      raise exception using errcode = '23514', message = 'A split payment cannot contain a single invoice ID.';
    end if;
    if jsonb_typeof(v_receipt -> 'allocations') = 'array'
       and abs(coalesce(nullif(v_receipt ->> 'amount', '')::numeric, -1) - v_received) > 0.0000001 then
      raise exception using errcode = '23514', message = 'The split payment amount must equal its allocated receipt total.';
    end if;

    for v_allocation in select value from jsonb_array_elements(v_allocations)
    loop
      v_invoice_id := nullif(trim(v_allocation ->> 'invoiceId'), '');
      if v_invoice_id is null or v_invoice_id = any(v_seen_invoice_ids) then
        raise exception using errcode = '23503', message = 'Every payment allocation must reference a unique invoice ID.';
      end if;
      v_seen_invoice_ids := array_append(v_seen_invoice_ids, v_invoice_id);

      select count(*) into v_invoice_count
      from jsonb_array_elements(v_invoices) invoice_rows(value)
      where invoice_rows.value ->> 'id' = v_invoice_id;
      if v_invoice_count <> 1 then
        raise exception using errcode = '23503', message = 'A payment allocation must reference exactly one invoice in this tenant workspace.';
      end if;
      select value into v_invoice
      from jsonb_array_elements(v_invoices) invoice_rows(value)
      where invoice_rows.value ->> 'id' = v_invoice_id
      limit 1;

      if coalesce(v_invoice ->> 'status', '') not in ('Sent', 'Partially Paid', 'Overdue', 'Paid') then
        raise exception using errcode = '23514', message = 'Only issued invoices can receive payment allocations.';
      end if;
      if nullif(v_allocation ->> 'invoice', '') is not null
         and trim(v_allocation ->> 'invoice') <> trim(coalesce(v_invoice ->> 'invoice', '')) then
        raise exception using errcode = '23514', message = 'The allocation invoice number does not match its invoice ID.';
      end if;
      v_allocation_amount := nullif(v_allocation ->> 'amount', '')::numeric;
      if v_allocation_amount is null or v_allocation_amount <= 0
         or v_allocation_amount * 100 <> trunc(v_allocation_amount * 100) then
        raise exception using errcode = '22023', message = 'Invoice allocations must be positive and limited to two decimal places.';
      end if;
      v_allocation_minor := round(v_allocation_amount * 100)::bigint;
      v_allocated_minor := v_allocated_minor + v_allocation_minor;

      if v_first_invoice is null then
        v_first_invoice := v_invoice;
        v_first_client_id := nullif(trim(v_invoice ->> 'clientId'), '');
        v_first_client_name := lower(trim(coalesce(v_invoice ->> 'client', '')));
        v_first_currency := upper(trim(coalesce(v_invoice ->> 'currency', '')));
      else
        if lower(trim(coalesce(v_invoice ->> 'client', ''))) <> v_first_client_name
           or (v_first_client_id is not null and nullif(trim(v_invoice ->> 'clientId'), '') is not null
               and v_first_client_id <> nullif(trim(v_invoice ->> 'clientId'), '')) then
          raise exception using errcode = '23514', message = 'A payment can only allocate to invoices for one client.';
        end if;
        if upper(trim(coalesce(v_invoice ->> 'currency', ''))) <> v_first_currency then
          raise exception using errcode = '23514', message = 'A payment cannot mix invoice currencies.';
        end if;
      end if;

      v_projection := v_projection || jsonb_build_array(jsonb_build_object(
        'paymentId', v_payment_id,
        'invoiceId', v_invoice_id,
        'invoiceNumber', coalesce(v_invoice ->> 'invoice', ''),
        'amountMinor', v_allocation_minor,
        'active', not (nullif(v_receipt ->> 'voidedAt', '') is not null or coalesce(v_receipt ->> 'status', '') = 'Voided'),
        'sourceSnapshot', jsonb_build_object('allocation', v_allocation, 'invoiceId', v_invoice_id,
          'invoiceNumber', v_invoice ->> 'invoice', 'currency', v_invoice ->> 'currency')
      ));
    end loop;

    if v_allocated_minor <> v_amount_minor then
      raise exception using errcode = '23514', message = 'The sum of payment allocations must exactly equal the receipt amount.';
    end if;
    if v_first_invoice is null then
      raise exception using errcode = '23503', message = 'A payment must link to at least one invoice.';
    end if;
    if v_client_name = '' then
      v_client_name := trim(coalesce(v_first_invoice ->> 'client', ''));
    end if;
    if lower(v_client_name) <> v_first_client_name then
      raise exception using errcode = '23514', message = 'The payment client does not match its allocated invoices.';
    end if;
    if v_client_id is not null and v_first_client_id is not null and v_client_id <> v_first_client_id then
      raise exception using errcode = '23514', message = 'The payment client ID does not match its allocated invoices.';
    end if;
    if v_currency is null then
      v_currency := v_first_currency;
    end if;
    if coalesce(v_currency, '') !~ '^[A-Z]{3}
      raise exception using errcode = '23514', message = 'The payment currency does not match its allocated invoices.';
    end if;
    if v_allocation_count = 1 then
      if nullif(trim(v_receipt ->> 'invoiceId'), '') is not null
         and trim(v_receipt ->> 'invoiceId') <> v_seen_invoice_ids[1] then
        raise exception using errcode = '23514', message = 'The payment invoice ID does not match its allocation.';
      end if;
      if nullif(trim(v_receipt ->> 'invoice'), '') is not null
         and trim(v_receipt ->> 'invoice') <> trim(coalesce(v_first_invoice ->> 'invoice', '')) then
        raise exception using errcode = '23514', message = 'The payment invoice number does not match its allocation.';
      end if;
    end if;

    v_voided := nullif(v_receipt ->> 'voidedAt', '') is not null or coalesce(v_receipt ->> 'status', '') = 'Voided';
    v_voided_at := case when nullif(v_receipt ->> 'voidedAt', '') is null then null else (v_receipt ->> 'voidedAt')::timestamptz end;
    v_voided_by := nullif(trim(v_receipt ->> 'voidedBy'), '');
    v_void_reason := nullif(trim(v_receipt ->> 'voidReason'), '');
    if v_voided and (v_voided_at is null or v_voided_by is null
       or char_length(coalesce(v_void_reason, '')) not between 8 and 500) then
      raise exception using errcode = '23514', message = 'A voided payment needs a server timestamp, actor and reason.';
    end if;

    v_created_at := coalesce(nullif(v_receipt ->> 'createdAt', '')::timestamptz, v_received_on::timestamp at time zone 'UTC');
    v_created_by := coalesce(nullif(trim(v_receipt ->> 'createdBy'), ''), 'legacy-import');
    v_updated_at := coalesce(nullif(v_receipt ->> 'updatedAt', '')::timestamptz, v_created_at);
    v_updated_by := coalesce(nullif(trim(v_receipt ->> 'updatedBy'), ''), v_created_by);
    v_client_id := coalesce(v_client_id, v_first_client_id);
    v_source_snapshot := jsonb_build_object(
      'paymentId', v_payment_id,
      'clientId', v_client_id,
      'client', v_client_name,
      'paymentReference', v_reference,
      'paymentMethod', v_method,
      'receiptDocumentId', v_receipt_document_id,
      'receivedDate', v_receipt ->> 'receivedDate',
      'received', v_received,
      'currency', v_currency,
      'allocations', v_allocations
    );

    select * into v_existing
    from public.payments
    where tenant_id = p_tenant_id and payment_id = v_payment_id
    for update;
    v_payment_found := found;

    if not v_payment_found then
      if v_voided or v_voided_by is not null or v_void_reason is not null then
        raise exception using errcode = '22023', message = 'A new payment cannot be created in a voided state.';
      end if;
      insert into public.payments (
        tenant_id, payment_id, client_id, client_name_snapshot, payment_reference,
        received_on, amount_minor, currency, payment_method, status, created_at,
        created_by, updated_at, updated_by, source_snapshot
      ) values (
        p_tenant_id, v_payment_id, v_client_id, v_client_name, v_reference,
        v_received_on, v_amount_minor, v_currency, v_method, v_receipt_document_id, 'Recorded', v_created_at,
        v_created_by, v_updated_at, v_updated_by, v_source_snapshot
      );
      v_event_id := md5(p_tenant_id::text || ':' || v_payment_id || ':recorded')::uuid;
      insert into public.payment_events (
        tenant_id, event_id, payment_id, action, actor_id, occurred_at, event_snapshot
      ) values (
        p_tenant_id, v_event_id, v_payment_id, 'recorded', v_created_by, v_created_at, v_receipt
      ) on conflict (tenant_id, event_id) do nothing;
    else
      if row(
        v_existing.client_id, v_existing.client_name_snapshot, v_existing.payment_reference,
        v_existing.received_on, v_existing.amount_minor, v_existing.currency,
        v_existing.payment_method, v_existing.receipt_document_id, v_existing.created_at, v_existing.created_by,
        v_existing.source_snapshot
      ) is distinct from row(
        v_client_id, v_client_name, v_reference, v_received_on, v_amount_minor,
        v_currency, v_method, v_receipt_document_id, v_created_at, v_created_by, v_source_snapshot
      ) then
        raise exception using errcode = '55000', message = 'Recorded payment details and invoice allocations are immutable. Void and record a corrected payment.';
      end if;

      if v_existing.status = 'Voided' then
        if not v_voided or v_existing.voided_at is distinct from v_voided_at
           or v_existing.voided_by is distinct from v_voided_by
           or v_existing.void_reason is distinct from v_void_reason then
          raise exception using errcode = '55000', message = 'Voided payment receipts and their history are immutable.';
        end if;
      elsif v_voided then
        update public.payments
        set status = 'Voided', voided_at = v_voided_at, voided_by = v_voided_by,
            void_reason = v_void_reason, updated_at = v_updated_at, updated_by = v_updated_by
        where tenant_id = p_tenant_id and payment_id = v_payment_id;
        v_event_id := md5(p_tenant_id::text || ':' || v_payment_id || ':voided:' || v_voided_at::text)::uuid;
        insert into public.payment_events (
          tenant_id, event_id, payment_id, action, actor_id, occurred_at, reason, event_snapshot
        ) values (
          p_tenant_id, v_event_id, v_payment_id, 'voided', v_voided_by, v_voided_at, v_void_reason, v_receipt
        ) on conflict (tenant_id, event_id) do nothing;
      elsif v_voided_by is not null or v_void_reason is not null then
        raise exception using errcode = '55000', message = 'Payment void metadata cannot be supplied before the void action.';
      end if;
    end if;

    v_payment_meta := v_payment_meta || jsonb_build_array(jsonb_build_object(
      'paymentId', v_payment_id,
      'clientId', v_client_id,
      'clientName', lower(v_client_name),
      'reference', lower(v_reference),
      'active', not v_voided,
      'isSplit', jsonb_typeof(v_receipt -> 'allocations') = 'array'
    ));
  end loop;

  if exists (
    select 1
    from public.payment_allocations existing
    where existing.tenant_id = p_tenant_id
      and not exists (
        select 1 from jsonb_array_elements(v_projection) projected(value)
        where projected.value ->> 'paymentId' = existing.payment_id
          and projected.value ->> 'invoiceId' = existing.invoice_id
          and (projected.value ->> 'amountMinor')::bigint = existing.amount_minor
      )
  ) then
    raise exception using errcode = '55000', message = 'Payment allocation history cannot be removed or rewritten.';
  end if;

  for v_projection_item in select value from jsonb_array_elements(v_projection)
  loop
    insert into public.payment_allocations (
      tenant_id, payment_id, invoice_id, invoice_number_snapshot,
      amount_minor, source_snapshot
    ) values (
      p_tenant_id, v_projection_item ->> 'paymentId', v_projection_item ->> 'invoiceId',
      v_projection_item ->> 'invoiceNumber', (v_projection_item ->> 'amountMinor')::bigint,
      v_projection_item -> 'sourceSnapshot'
    ) on conflict (tenant_id, payment_id, invoice_id) do nothing;

    select * into v_existing_allocation
    from public.payment_allocations
    where tenant_id = p_tenant_id
      and payment_id = v_projection_item ->> 'paymentId'
      and invoice_id = v_projection_item ->> 'invoiceId';
    if not found
       or v_existing_allocation.amount_minor <> (v_projection_item ->> 'amountMinor')::bigint
       or v_existing_allocation.invoice_number_snapshot <> v_projection_item ->> 'invoiceNumber'
       or v_existing_allocation.source_snapshot <> v_projection_item -> 'sourceSnapshot' then
      raise exception using errcode = '55000', message = 'An existing payment allocation differs from its immutable invoice snapshot.';
    end if;
  end loop;

  -- Match the application rule: a reference is unique per client whenever either
  -- receipt is split; for two single-invoice receipts it is unique per invoice.
  if exists (
    with meta as (
      select value ->> 'paymentId' as payment_id,
             value ->> 'clientId' as client_id,
             value ->> 'clientName' as client_name,
             value ->> 'reference' as reference,
             (value ->> 'active')::boolean as active,
             (value ->> 'isSplit')::boolean as is_split
      from jsonb_array_elements(v_payment_meta)
    )
    select 1
    from meta a
    join meta b on a.payment_id < b.payment_id
      and ((a.client_id is not null and b.client_id is not null and a.client_id = b.client_id)
        or ((a.client_id is null or b.client_id is null) and a.client_name = b.client_name))
      and a.reference <> ''
      and a.reference = b.reference
      and a.active and b.active
    where a.is_split or b.is_split or exists (
      select 1
      from jsonb_array_elements(v_projection) pa(value)
      join jsonb_array_elements(v_projection) pb(value)
        on pa.value ->> 'invoiceId' = pb.value ->> 'invoiceId'
      where pa.value ->> 'paymentId' = a.payment_id
        and pb.value ->> 'paymentId' = b.payment_id
    )
  ) then
    raise exception using errcode = '23505', message = 'The payment reference is already recorded for this client and invoice scope.';
  end if;

  -- Recheck invoice gross caps against all active payment allocations, not only
  -- the newly submitted receipt. Issued debit notes increase gross; credit notes reduce it.
  for v_projection_item in
    select jsonb_build_object('invoiceId', value ->> 'invoiceId',
      'amountMinor', sum((value ->> 'amountMinor')::bigint)) as value
    from jsonb_array_elements(v_projection) value
    where (value ->> 'active')::boolean
    group by value ->> 'invoiceId'
  loop
    v_invoice_id := v_projection_item ->> 'invoiceId';
    v_allocated_minor := (v_projection_item ->> 'amountMinor')::bigint;
    select value into v_invoice
    from jsonb_array_elements(v_invoices) invoice_rows(value)
    where invoice_rows.value ->> 'id' = v_invoice_id
    limit 1;
    if v_invoice is null then
      raise exception using errcode = '23503', message = 'A payment allocation references an invoice missing from the workspace.';
    end if;
    v_adjustment := 0;
    select coalesce(sum(
      case when note.value ->> 'kind' = 'Debit' then 1 else -1 end
      * (note.value ->> 'amount')::numeric
    ), 0) into v_adjustment
    from jsonb_array_elements(coalesce(v_invoice -> 'adjustments', '[]'::jsonb)) note(value)
    where note.value ->> 'status' = 'Issued';
    if nullif(v_invoice ->> 'amount', '') is null then
      raise exception using errcode = '22023', message = 'A linked invoice must have a valid gross amount.';
    end if;
    v_invoice_gross_minor := round(((v_invoice ->> 'amount')::numeric + v_adjustment) * 100)::bigint;
    if v_invoice_gross_minor <= 0 or v_allocated_minor > v_invoice_gross_minor then
      raise exception using errcode = '23514', message = 'Active payment allocations exceed the adjusted gross value of invoice ' || coalesce(v_invoice ->> 'invoice', v_invoice_id) || '.';
    end if;
  end loop;

  -- Preserve every previously matched receipt as a tenant-scoped payment FK.
  update public.bank_statement_rows
  set matched_payment_id = matched_collection_id
  where tenant_id = p_tenant_id and status = 'Matched'
    and matched_payment_id is distinct from matched_collection_id;

  if exists (
    select 1 from public.bank_statement_rows
    where tenant_id = p_tenant_id and status = 'Matched' and matched_payment_id is null
  ) then
    raise exception using errcode = '23503', message = 'A matched bank statement row references a receipt that is absent from the payment ledger.';
  end if;

  v_bank_changed := coalesce(p_expected_workspace #> '{workspaceData,BankStatementImports}', '[]'::jsonb)
    is distinct from v_imports
    and (jsonb_array_length(v_imports) > 0
      or jsonb_array_length(coalesce(p_expected_workspace #> '{workspaceData,BankStatementImports}', '[]'::jsonb)) > 0);

  if v_bank_changed then
    perform public.recruitos_record_bank_statement_reconciliation(
      p_tenant_id, p_expected_workspace, p_next_workspace
    );
  elsif not v_idempotent then
    if v_store_found then
      update public.workspace_stores
      set payload = p_next_workspace, updated_at = clock_timestamp()
      where tenant_id = p_tenant_id and store_key = 'workspace';
    else
      insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
      values (p_tenant_id, 'workspace', p_next_workspace, clock_timestamp());
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent', v_idempotent,
    'payment_count', cardinality(v_payment_ids),
    'allocation_count', jsonb_array_length(v_projection),
    'bank_statement_updated', v_bank_changed
  );
end;
$$;

revoke all on function public.recruitos_record_collection_finance(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_record_collection_finance(uuid, jsonb, jsonb) to service_role;

comment on table public.payments is
  'Tenant-scoped immutable payment receipts. Voiding is a one-way, actor-attributed status transition.';
comment on table public.payment_allocations is
  'Immutable per-payment invoice allocations. Invoice IDs remain tenant-local workspace references until invoices are normalized.';
comment on table public.payment_events is
  'Append-only payment recording and voiding history.';
comment on function public.recruitos_record_collection_finance(uuid, jsonb, jsonb) is
  'Service-role-only atomic workspace compare-and-swap, payment/allocation projection and bank statement payment linkage.';
 or v_currency is distinct from v_first_currency then
      raise exception using errcode = '23514', message = 'The payment currency does not match its allocated invoices.';
    end if;
    if v_allocation_count = 1 then
      if nullif(trim(v_receipt ->> 'invoiceId'), '') is not null
         and trim(v_receipt ->> 'invoiceId') <> v_seen_invoice_ids[1] then
        raise exception using errcode = '23514', message = 'The payment invoice ID does not match its allocation.';
      end if;
      if nullif(trim(v_receipt ->> 'invoice'), '') is not null
         and trim(v_receipt ->> 'invoice') <> trim(coalesce(v_first_invoice ->> 'invoice', '')) then
        raise exception using errcode = '23514', message = 'The payment invoice number does not match its allocation.';
      end if;
    end if;

    v_voided := nullif(v_receipt ->> 'voidedAt', '') is not null or coalesce(v_receipt ->> 'status', '') = 'Voided';
    v_voided_at := case when nullif(v_receipt ->> 'voidedAt', '') is null then null else (v_receipt ->> 'voidedAt')::timestamptz end;
    v_voided_by := nullif(trim(v_receipt ->> 'voidedBy'), '');
    v_void_reason := nullif(trim(v_receipt ->> 'voidReason'), '');
    if v_voided and (v_voided_at is null or v_voided_by is null
       or char_length(coalesce(v_void_reason, '')) not between 8 and 500) then
      raise exception using errcode = '23514', message = 'A voided payment needs a server timestamp, actor and reason.';
    end if;

    v_created_at := coalesce(nullif(v_receipt ->> 'createdAt', '')::timestamptz, v_received_on::timestamp at time zone 'UTC');
    v_created_by := coalesce(nullif(trim(v_receipt ->> 'createdBy'), ''), 'legacy-import');
    v_updated_at := coalesce(nullif(v_receipt ->> 'updatedAt', '')::timestamptz, v_created_at);
    v_updated_by := coalesce(nullif(trim(v_receipt ->> 'updatedBy'), ''), v_created_by);
    v_client_id := coalesce(v_client_id, v_first_client_id);
    v_source_snapshot := jsonb_build_object(
      'paymentId', v_payment_id,
      'clientId', v_client_id,
      'client', v_client_name,
      'paymentReference', v_reference,
      'paymentMethod', v_method,
      'receiptDocumentId', v_receipt_document_id,
      'receivedDate', v_receipt ->> 'receivedDate',
      'received', v_received,
      'currency', v_currency,
      'allocations', v_allocations
    );

    select * into v_existing
    from public.payments
    where tenant_id = p_tenant_id and payment_id = v_payment_id
    for update;
    v_payment_found := found;

    if not v_payment_found then
      if v_voided or v_voided_by is not null or v_void_reason is not null then
        raise exception using errcode = '22023', message = 'A new payment cannot be created in a voided state.';
      end if;
      insert into public.payments (
        tenant_id, payment_id, client_id, client_name_snapshot, payment_reference,
        received_on, amount_minor, currency, payment_method, status, created_at,
        created_by, updated_at, updated_by, source_snapshot
      ) values (
        p_tenant_id, v_payment_id, v_client_id, v_client_name, v_reference,
        v_received_on, v_amount_minor, v_currency, v_method, v_receipt_document_id, 'Recorded', v_created_at,
        v_created_by, v_updated_at, v_updated_by, v_source_snapshot
      );
      v_event_id := md5(p_tenant_id::text || ':' || v_payment_id || ':recorded')::uuid;
      insert into public.payment_events (
        tenant_id, event_id, payment_id, action, actor_id, occurred_at, event_snapshot
      ) values (
        p_tenant_id, v_event_id, v_payment_id, 'recorded', v_created_by, v_created_at, v_receipt
      ) on conflict (tenant_id, event_id) do nothing;
    else
      if row(
        v_existing.client_id, v_existing.client_name_snapshot, v_existing.payment_reference,
        v_existing.received_on, v_existing.amount_minor, v_existing.currency,
        v_existing.payment_method, v_existing.receipt_document_id, v_existing.created_at, v_existing.created_by,
        v_existing.source_snapshot
      ) is distinct from row(
        v_client_id, v_client_name, v_reference, v_received_on, v_amount_minor,
        v_currency, v_method, v_receipt_document_id, v_created_at, v_created_by, v_source_snapshot
      ) then
        raise exception using errcode = '55000', message = 'Recorded payment details and invoice allocations are immutable. Void and record a corrected payment.';
      end if;

      if v_existing.status = 'Voided' then
        if not v_voided or v_existing.voided_at is distinct from v_voided_at
           or v_existing.voided_by is distinct from v_voided_by
           or v_existing.void_reason is distinct from v_void_reason then
          raise exception using errcode = '55000', message = 'Voided payment receipts and their history are immutable.';
        end if;
      elsif v_voided then
        update public.payments
        set status = 'Voided', voided_at = v_voided_at, voided_by = v_voided_by,
            void_reason = v_void_reason, updated_at = v_updated_at, updated_by = v_updated_by
        where tenant_id = p_tenant_id and payment_id = v_payment_id;
        v_event_id := md5(p_tenant_id::text || ':' || v_payment_id || ':voided:' || v_voided_at::text)::uuid;
        insert into public.payment_events (
          tenant_id, event_id, payment_id, action, actor_id, occurred_at, reason, event_snapshot
        ) values (
          p_tenant_id, v_event_id, v_payment_id, 'voided', v_voided_by, v_voided_at, v_void_reason, v_receipt
        ) on conflict (tenant_id, event_id) do nothing;
      elsif v_voided_by is not null or v_void_reason is not null then
        raise exception using errcode = '55000', message = 'Payment void metadata cannot be supplied before the void action.';
      end if;
    end if;

    v_payment_meta := v_payment_meta || jsonb_build_array(jsonb_build_object(
      'paymentId', v_payment_id,
      'clientId', v_client_id,
      'clientName', lower(v_client_name),
      'reference', lower(v_reference),
      'active', not v_voided,
      'isSplit', jsonb_typeof(v_receipt -> 'allocations') = 'array'
    ));
  end loop;

  if exists (
    select 1
    from public.payment_allocations existing
    where existing.tenant_id = p_tenant_id
      and not exists (
        select 1 from jsonb_array_elements(v_projection) projected(value)
        where projected.value ->> 'paymentId' = existing.payment_id
          and projected.value ->> 'invoiceId' = existing.invoice_id
          and (projected.value ->> 'amountMinor')::bigint = existing.amount_minor
      )
  ) then
    raise exception using errcode = '55000', message = 'Payment allocation history cannot be removed or rewritten.';
  end if;

  for v_projection_item in select value from jsonb_array_elements(v_projection)
  loop
    insert into public.payment_allocations (
      tenant_id, payment_id, invoice_id, invoice_number_snapshot,
      amount_minor, source_snapshot
    ) values (
      p_tenant_id, v_projection_item ->> 'paymentId', v_projection_item ->> 'invoiceId',
      v_projection_item ->> 'invoiceNumber', (v_projection_item ->> 'amountMinor')::bigint,
      v_projection_item -> 'sourceSnapshot'
    ) on conflict (tenant_id, payment_id, invoice_id) do nothing;

    select * into v_existing_allocation
    from public.payment_allocations
    where tenant_id = p_tenant_id
      and payment_id = v_projection_item ->> 'paymentId'
      and invoice_id = v_projection_item ->> 'invoiceId';
    if not found
       or v_existing_allocation.amount_minor <> (v_projection_item ->> 'amountMinor')::bigint
       or v_existing_allocation.invoice_number_snapshot <> v_projection_item ->> 'invoiceNumber'
       or v_existing_allocation.source_snapshot <> v_projection_item -> 'sourceSnapshot' then
      raise exception using errcode = '55000', message = 'An existing payment allocation differs from its immutable invoice snapshot.';
    end if;
  end loop;

  -- Match the application rule: a reference is unique per client whenever either
  -- receipt is split; for two single-invoice receipts it is unique per invoice.
  if exists (
    with meta as (
      select value ->> 'paymentId' as payment_id,
             value ->> 'clientId' as client_id,
             value ->> 'clientName' as client_name,
             value ->> 'reference' as reference,
             (value ->> 'active')::boolean as active,
             (value ->> 'isSplit')::boolean as is_split
      from jsonb_array_elements(v_payment_meta)
    )
    select 1
    from meta a
    join meta b on a.payment_id < b.payment_id
      and ((a.client_id is not null and b.client_id is not null and a.client_id = b.client_id)
        or ((a.client_id is null or b.client_id is null) and a.client_name = b.client_name))
      and a.reference <> ''
      and a.reference = b.reference
      and a.active and b.active
    where a.is_split or b.is_split or exists (
      select 1
      from jsonb_array_elements(v_projection) pa(value)
      join jsonb_array_elements(v_projection) pb(value)
        on pa.value ->> 'invoiceId' = pb.value ->> 'invoiceId'
      where pa.value ->> 'paymentId' = a.payment_id
        and pb.value ->> 'paymentId' = b.payment_id
    )
  ) then
    raise exception using errcode = '23505', message = 'The payment reference is already recorded for this client and invoice scope.';
  end if;

  -- Recheck invoice gross caps against all active payment allocations, not only
  -- the newly submitted receipt. Issued debit notes increase gross; credit notes reduce it.
  for v_projection_item in
    select jsonb_build_object('invoiceId', value ->> 'invoiceId',
      'amountMinor', sum((value ->> 'amountMinor')::bigint)) as value
    from jsonb_array_elements(v_projection) value
    where (value ->> 'active')::boolean
    group by value ->> 'invoiceId'
  loop
    v_invoice_id := v_projection_item ->> 'invoiceId';
    v_allocated_minor := (v_projection_item ->> 'amountMinor')::bigint;
    select value into v_invoice
    from jsonb_array_elements(v_invoices) invoice_rows(value)
    where invoice_rows.value ->> 'id' = v_invoice_id
    limit 1;
    if v_invoice is null then
      raise exception using errcode = '23503', message = 'A payment allocation references an invoice missing from the workspace.';
    end if;
    v_adjustment := 0;
    select coalesce(sum(
      case when note.value ->> 'kind' = 'Debit' then 1 else -1 end
      * (note.value ->> 'amount')::numeric
    ), 0) into v_adjustment
    from jsonb_array_elements(coalesce(v_invoice -> 'adjustments', '[]'::jsonb)) note(value)
    where note.value ->> 'status' = 'Issued';
    v_invoice_gross_minor := round(((v_invoice ->> 'amount')::numeric + v_adjustment) * 100)::bigint;
    if v_invoice_gross_minor <= 0 or v_allocated_minor > v_invoice_gross_minor then
      raise exception using errcode = '23514', message = 'Active payment allocations exceed the adjusted gross value of invoice ' || coalesce(v_invoice ->> 'invoice', v_invoice_id) || '.';
    end if;
  end loop;

  -- Preserve every previously matched receipt as a tenant-scoped payment FK.
  update public.bank_statement_rows
  set matched_payment_id = matched_collection_id
  where tenant_id = p_tenant_id and status = 'Matched'
    and matched_payment_id is distinct from matched_collection_id;

  if exists (
    select 1 from public.bank_statement_rows
    where tenant_id = p_tenant_id and status = 'Matched' and matched_payment_id is null
  ) then
    raise exception using errcode = '23503', message = 'A matched bank statement row references a receipt that is absent from the payment ledger.';
  end if;

  v_bank_changed := coalesce(p_expected_workspace #> '{workspaceData,BankStatementImports}', '[]'::jsonb)
    is distinct from v_imports
    and (jsonb_array_length(v_imports) > 0
      or jsonb_array_length(coalesce(p_expected_workspace #> '{workspaceData,BankStatementImports}', '[]'::jsonb)) > 0);

  if v_bank_changed then
    perform public.recruitos_record_bank_statement_reconciliation(
      p_tenant_id, p_expected_workspace, p_next_workspace
    );
  elsif not v_idempotent then
    if v_store_found then
      update public.workspace_stores
      set payload = p_next_workspace, updated_at = clock_timestamp()
      where tenant_id = p_tenant_id and store_key = 'workspace';
    else
      insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
      values (p_tenant_id, 'workspace', p_next_workspace, clock_timestamp());
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent', v_idempotent,
    'payment_count', cardinality(v_payment_ids),
    'allocation_count', jsonb_array_length(v_projection),
    'bank_statement_updated', v_bank_changed
  );
end;
$$;

revoke all on function public.recruitos_record_collection_finance(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_record_collection_finance(uuid, jsonb, jsonb) to service_role;

comment on table public.payments is
  'Tenant-scoped immutable payment receipts. Voiding is a one-way, actor-attributed status transition.';
comment on table public.payment_allocations is
  'Immutable per-payment invoice allocations. Invoice IDs remain tenant-local workspace references until invoices are normalized.';
comment on table public.payment_events is
  'Append-only payment recording and voiding history.';
comment on function public.recruitos_record_collection_finance(uuid, jsonb, jsonb) is
  'Service-role-only atomic workspace compare-and-swap, payment/allocation projection and bank statement payment linkage.';
