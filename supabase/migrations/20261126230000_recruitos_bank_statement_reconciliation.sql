-- RecruitOS bank statement reconciliation ledger.
-- Workspace JSON remains the compatibility read model. This RPC atomically
-- compare-and-swaps that snapshot and maintains the normalized tenant ledger.
-- Apply only after review and disposable non-production PostgreSQL validation.

create table if not exists public.bank_statement_imports (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  import_id text not null check (char_length(import_id) between 1 and 120),
  file_name text not null check (char_length(trim(file_name)) between 1 and 120),
  account_label text not null default '' check (char_length(account_label) <= 120),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  imported_at timestamptz not null,
  imported_by text not null check (char_length(imported_by) between 1 and 120),
  imported_by_name text not null check (char_length(imported_by_name) between 1 and 200),
  status text not null check (status in ('Reconciled', 'Needs Review')),
  matched_count integer not null default 0 check (matched_count >= 0),
  unmatched_count integer not null default 0 check (unmatched_count >= 0),
  ignored_count integer not null default 0 check (ignored_count >= 0),
  duplicate_count integer not null default 0 check (duplicate_count >= 0),
  reversed_count integer not null default 0 check (reversed_count >= 0),
  source_snapshot jsonb not null check (jsonb_typeof(source_snapshot) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, import_id)
);

create table if not exists public.bank_statement_rows (
  tenant_id uuid not null,
  import_id text not null,
  row_id text not null check (char_length(row_id) between 1 and 120),
  transaction_date date not null,
  value_date date,
  description text not null check (char_length(trim(description)) between 1 and 500),
  reference text not null default '' check (char_length(reference) <= 120),
  amount_minor bigint not null check (amount_minor > 0),
  direction text not null check (direction in ('Credit', 'Debit')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  balance_minor bigint,
  status text not null check (status in ('Unmatched', 'Matched', 'Ignored', 'Duplicate', 'Not Applicable', 'Reversed')),
  matched_collection_id text,
  manual_match_reason text,
  ignore_reason text,
  reversal_reason text,
  matched_at timestamptz,
  matched_by text,
  matched_by_name text,
  match_method text,
  ignored_at timestamptz,
  ignored_by text,
  reversed_at timestamptz,
  reversed_by text,
  duplicate_of_row_id text,
  duplicate_reason text,
  source_snapshot jsonb not null check (jsonb_typeof(source_snapshot) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, import_id, row_id),
  foreign key (tenant_id, import_id)
    references public.bank_statement_imports (tenant_id, import_id) on delete restrict,
  check ((status = 'Matched' and matched_collection_id is not null and matched_at is not null and matched_by is not null and match_method is not null) or status <> 'Matched'),
  check (status <> 'Matched' or direction = 'Credit'),
  check (status <> 'Not Applicable' or direction = 'Debit'),
  check (status <> 'Ignored' or (ignore_reason is not null and ignored_at is not null and ignored_by is not null)),
  check (status <> 'Duplicate' or duplicate_of_row_id is not null),
  check (status <> 'Reversed' or (reversal_reason is not null and reversed_at is not null and reversed_by is not null))
);

create table if not exists public.bank_statement_events (
  tenant_id uuid not null,
  event_id uuid not null,
  import_id text not null,
  row_id text,
  action text not null check (action in (
    'imported', 'automatically_matched', 'manually_matched',
    'ignored', 'match_reversed', 'duplicate_detected'
  )),
  actor_id text not null,
  occurred_at timestamptz not null,
  collection_id text,
  reason text,
  event_snapshot jsonb not null check (jsonb_typeof(event_snapshot) = 'object'),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, import_id)
    references public.bank_statement_imports (tenant_id, import_id) on delete restrict,
  foreign key (tenant_id, import_id, row_id)
    references public.bank_statement_rows (tenant_id, import_id, row_id) on delete restrict
);

create index if not exists bank_statement_imports_status_date_idx
  on public.bank_statement_imports (tenant_id, status, imported_at desc);
create index if not exists bank_statement_rows_review_idx
  on public.bank_statement_rows (tenant_id, status, transaction_date desc);
create index if not exists bank_statement_rows_reference_idx
  on public.bank_statement_rows (tenant_id, reference);
create index if not exists bank_statement_events_import_time_idx
  on public.bank_statement_events (tenant_id, import_id, occurred_at desc);
create unique index if not exists bank_statement_rows_one_active_receipt_match_idx
  on public.bank_statement_rows (tenant_id, matched_collection_id)
  where status = 'Matched' and matched_collection_id is not null;

alter table public.bank_statement_imports enable row level security;
alter table public.bank_statement_rows enable row level security;
alter table public.bank_statement_events enable row level security;

revoke all on table public.bank_statement_imports from public, anon, authenticated, service_role;
revoke all on table public.bank_statement_rows from public, anon, authenticated, service_role;
revoke all on table public.bank_statement_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_bank_statement_import()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '55000', message = 'Bank statement imports are immutable and cannot be deleted.';
  end if;
  if row(old.tenant_id, old.import_id, old.file_name, old.account_label, old.currency,
         old.imported_at, old.imported_by, old.imported_by_name, old.created_at)
     is distinct from
     row(new.tenant_id, new.import_id, new.file_name, new.account_label, new.currency,
         new.imported_at, new.imported_by, new.imported_by_name, new.created_at) then
    raise exception using errcode = '55000', message = 'Original bank statement import facts are immutable.';
  end if;
  return new;
end;
$$;

create or replace function public.recruitos_guard_bank_statement_row()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '55000', message = 'Imported bank transaction rows cannot be deleted.';
  end if;
  if row(old.tenant_id, old.import_id, old.row_id, old.transaction_date, old.value_date,
         old.description, old.reference, old.amount_minor, old.direction, old.currency,
         old.balance_minor, old.created_at)
     is distinct from
     row(new.tenant_id, new.import_id, new.row_id, new.transaction_date, new.value_date,
         new.description, new.reference, new.amount_minor, new.direction, new.currency,
         new.balance_minor, new.created_at) then
    raise exception using errcode = '55000', message = 'Imported bank transaction facts are immutable.';
  end if;

  if old.status is distinct from new.status and not (
    (old.status = 'Unmatched' and new.status in ('Matched', 'Ignored'))
    or (old.status = 'Duplicate' and new.status = 'Ignored')
    or (old.status = 'Matched' and new.status = 'Reversed')
    or (old.status = 'Reversed' and new.status = 'Matched')
  ) then
    raise exception using errcode = '55000', message = 'Bank statement row status transition is not permitted.';
  end if;

  if old.status = new.status and row(
    old.matched_collection_id, old.manual_match_reason, old.ignore_reason, old.reversal_reason,
    old.matched_at, old.matched_by, old.matched_by_name, old.match_method,
    old.ignored_at, old.ignored_by, old.reversed_at, old.reversed_by
  ) is distinct from row(
    new.matched_collection_id, new.manual_match_reason, new.ignore_reason, new.reversal_reason,
    new.matched_at, new.matched_by, new.matched_by_name, new.match_method,
    new.ignored_at, new.ignored_by, new.reversed_at, new.reversed_by
  ) then
    raise exception using errcode = '55000', message = 'Bank statement match decisions are immutable without a status transition.';
  end if;
  return new;
end;
$$;

create or replace function public.recruitos_reject_bank_statement_event_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  raise exception using errcode = '55000', message = 'Bank statement reconciliation events are append-only.';
end;
$$;

drop trigger if exists bank_statement_imports_guard on public.bank_statement_imports;
create trigger bank_statement_imports_guard
before update or delete on public.bank_statement_imports
for each row execute function public.recruitos_guard_bank_statement_import();

drop trigger if exists bank_statement_rows_guard on public.bank_statement_rows;
create trigger bank_statement_rows_guard
before update or delete on public.bank_statement_rows
for each row execute function public.recruitos_guard_bank_statement_row();

drop trigger if exists bank_statement_events_append_only on public.bank_statement_events;
create trigger bank_statement_events_append_only
before update or delete on public.bank_statement_events
for each row execute function public.recruitos_reject_bank_statement_event_mutation();

create or replace function public.recruitos_record_bank_statement_reconciliation(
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
  v_imports jsonb;
  v_import jsonb;
  v_row jsonb;
  v_event jsonb;
  v_import_id text;
  v_row_id text;
  v_file_name text;
  v_account_label text;
  v_currency text;
  v_imported_at timestamptz;
  v_imported_by text;
  v_imported_by_name text;
  v_transaction_date date;
  v_value_date date;
  v_amount numeric;
  v_amount_minor bigint;
  v_balance_minor bigint;
  v_row_status text;
  v_receipt jsonb;
  v_receipt_count integer;
  v_receipt_id text;
  v_receipt_amount numeric;
  v_receipt_currency text;
  v_receipt_status text;
  v_receipt_date date;
  v_event_id uuid;
  v_event_action text;
  v_event_at timestamptz;
  v_event_actor text;
  v_event_row_id text;
  v_total_rows integer := 0;
  v_import_rows_count integer := 0;
  v_import_count integer := 0;
  v_idempotent boolean := false;
  v_store_found boolean := false;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required for bank statement persistence.';
  end if;
  if p_tenant_id is null then
    raise exception using errcode = '22023', message = 'A tenant ID is required.';
  end if;
  if jsonb_typeof(p_next_workspace) is distinct from 'object'
     or jsonb_typeof(p_next_workspace #> '{workspaceData,BankStatementImports}') is distinct from 'array'
     or jsonb_typeof(p_next_workspace #> '{workspaceData,Collections}') is distinct from 'array' then
    raise exception using errcode = '22023', message = 'A valid workspace bank statement snapshot is required.';
  end if;

  if p_expected_workspace is not null and jsonb_typeof(p_expected_workspace) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'The expected workspace snapshot is invalid.';
  end if;

  v_imports := p_next_workspace #> '{workspaceData,BankStatementImports}';
  if jsonb_array_length(v_imports) > 100 then
    raise exception using errcode = '22023', message = 'The bank statement import limit has been exceeded.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_imports) as import_rows(value)
    where jsonb_typeof(value) is distinct from 'object' or jsonb_typeof(value -> 'rows') is distinct from 'array'
  ) then
    raise exception using errcode = '22023', message = 'Every bank statement import must contain a row array.';
  end if;

  select true into v_store_found
  from public.agencies
  where id = p_tenant_id
  for update;
  if not coalesce(v_store_found, false) then
    raise exception using errcode = '23503', message = 'The bank statement tenant does not exist.';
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
      raise exception using errcode = '40001', message = 'The workspace changed before bank statement reconciliation could be committed.';
    else
      update public.workspace_stores
      set payload = p_next_workspace, updated_at = clock_timestamp()
      where tenant_id = p_tenant_id and store_key = 'workspace';
    end if;
  else
    if p_expected_workspace is not null then
      raise exception using errcode = '40001', message = 'The workspace was removed before bank statement reconciliation could be committed.';
    end if;
    insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
    values (p_tenant_id, 'workspace', p_next_workspace, clock_timestamp());
  end if;

  if exists (
    select 1
    from public.bank_statement_imports existing
    where existing.tenant_id = p_tenant_id
      and not exists (
        select 1 from jsonb_array_elements(v_imports) as incoming_rows(value)
        where value ->> 'id' = existing.import_id
      )
  ) then
    raise exception using errcode = '55000', message = 'Bank statement import history cannot be removed.';
  end if;

  if exists (
    select 1
    from public.bank_statement_rows existing
    where existing.tenant_id = p_tenant_id
      and not exists (
        select 1
        from jsonb_array_elements(v_imports) as incoming_rows(value)
        cross join lateral jsonb_array_elements(incoming_rows.value -> 'rows') as row_values(value)
        where incoming_rows.value ->> 'id' = existing.import_id
          and row_values.value ->> 'id' = existing.row_id
      )
  ) then
    raise exception using errcode = '55000', message = 'Imported bank statement rows cannot be removed.';
  end if;

  for v_import in select value from jsonb_array_elements(v_imports)
  loop
    v_import_id := nullif(v_import ->> 'id', '');
    v_file_name := nullif(v_import ->> 'fileName', '');
    v_account_label := coalesce(v_import ->> 'accountLabel', '');
    v_currency := v_import ->> 'currency';
    v_imported_at := nullif(v_import ->> 'importedAt', '')::timestamptz;
    v_imported_by := nullif(v_import ->> 'importedBy', '');
    v_imported_by_name := nullif(v_import ->> 'importedByName', '');

    if v_import_id is null or v_file_name is null or coalesce(v_currency, '') !~ '^[A-Z]{3}$'
       or v_imported_at is null or v_imported_by is null or v_imported_by_name is null then
      raise exception using errcode = '22023', message = 'Bank statement import metadata is incomplete.';
    end if;

    v_import_count := v_import_count + 1;
    v_import_rows_count := jsonb_array_length(v_import -> 'rows');
    if v_import_rows_count < 1 or v_import_rows_count > 2000 then
      raise exception using errcode = '22023', message = 'Each bank statement must contain between one and 2,000 rows.';
    end if;
    v_total_rows := v_total_rows + v_import_rows_count;
    if v_total_rows > 10000 then
      raise exception using errcode = '22023', message = 'The bank statement row limit has been exceeded.';
    end if;

    insert into public.bank_statement_imports (
      tenant_id, import_id, file_name, account_label, currency, imported_at,
      imported_by, imported_by_name, status, matched_count, unmatched_count,
      ignored_count, duplicate_count, reversed_count, source_snapshot, updated_at
    ) values (
      p_tenant_id, v_import_id, v_file_name, v_account_label, v_currency, v_imported_at,
      v_imported_by, v_imported_by_name, 'Needs Review', 0, 0, 0, 0, 0,
      v_import - 'rows' - 'history', clock_timestamp()
    )
    on conflict (tenant_id, import_id) do update set
      status = excluded.status,
      matched_count = excluded.matched_count,
      unmatched_count = excluded.unmatched_count,
      ignored_count = excluded.ignored_count,
      duplicate_count = excluded.duplicate_count,
      reversed_count = excluded.reversed_count,
      source_snapshot = excluded.source_snapshot,
      updated_at = excluded.updated_at;

    for v_row in select value from jsonb_array_elements(v_import -> 'rows')
    loop
      v_row_id := nullif(v_row ->> 'id', '');
      v_transaction_date := nullif(v_row ->> 'transactionDate', '')::date;
      v_value_date := nullif(v_row ->> 'valueDate', '')::date;
      v_amount := nullif(v_row ->> 'amount', '')::numeric;
      v_balance_minor := case
        when nullif(v_row ->> 'balance', '') is null then null
        else round((v_row ->> 'balance')::numeric * 100)::bigint
      end;
      v_row_status := coalesce(v_row ->> 'status', 'Unmatched');

      if v_row_id is null or v_transaction_date is null or v_amount is null
         or v_amount <= 0 or v_amount * 100 <> trunc(v_amount * 100)
         or coalesce(v_row ->> 'direction', '') not in ('Credit', 'Debit')
         or coalesce(nullif(v_row ->> 'currency', ''), v_currency) <> v_currency
         or coalesce(v_row_status, '') not in ('Unmatched', 'Matched', 'Ignored', 'Duplicate', 'Not Applicable', 'Reversed') then
        raise exception using errcode = '22023', message = 'A bank statement row is invalid.';
      end if;
      if nullif(v_row ->> 'balance', '') is not null
         and (v_row ->> 'balance')::numeric * 100 <> trunc((v_row ->> 'balance')::numeric * 100) then
        raise exception using errcode = '22023', message = 'A bank statement balance must use at most two decimal places.';
      end if;
      v_amount_minor := (v_amount * 100)::bigint;

      if v_row_status = 'Matched' then
        v_receipt_id := nullif(v_row ->> 'matchedCollectionId', '');
        select count(*) into v_receipt_count
        from jsonb_array_elements(coalesce(p_next_workspace #> '{workspaceData,Collections}', '[]'::jsonb)) as receipt_rows(value)
        where value ->> 'id' = v_receipt_id;
        if v_receipt_id is null or v_receipt_count <> 1 then
          raise exception using errcode = '23503', message = 'A matched bank row must reference exactly one tenant-local collection receipt.';
        end if;
        select value into v_receipt
        from jsonb_array_elements(coalesce(p_next_workspace #> '{workspaceData,Collections}', '[]'::jsonb)) as receipt_rows(value)
        where value ->> 'id' = v_receipt_id
        limit 1;
        v_receipt_status := coalesce(v_receipt ->> 'status', '');
        v_receipt_amount := coalesce(nullif(v_receipt ->> 'received', ''), nullif(v_receipt ->> 'amount', ''))::numeric;
        v_receipt_currency := upper(trim(coalesce(nullif(v_receipt ->> 'currency', ''), v_currency)));
        v_receipt_date := nullif(v_receipt ->> 'receivedDate', '')::date;
        if coalesce(v_receipt ->> 'voidedAt', '') <> ''
           or v_receipt_status in ('Voided', 'Pending', 'Overdue', 'Draft', 'Cancelled')
           or v_row ->> 'direction' <> 'Credit'
           or v_receipt_amount is null or v_receipt_amount <= 0
           or round(v_receipt_amount * 100)::bigint <> v_amount_minor
           or v_receipt_currency <> v_currency
           or v_receipt_date is null then
          raise exception using errcode = '23514', message = 'A bank statement match must reference an active receipt with the exact amount, currency and credit direction.';
        end if;
        if v_row ->> 'matchMethod' = 'Manual' then
          if length(trim(coalesce(v_row ->> 'manualMatchReason', ''))) < 8
             or length(trim(coalesce(v_row ->> 'manualMatchReason', ''))) > 500
             or (abs(coalesce(v_value_date, v_transaction_date) - v_receipt_date) > 7
                 and length(trim(coalesce(v_row ->> 'manualMatchReason', ''))) < 20) then
            raise exception using errcode = '23514', message = 'A manual bank match needs a valid review explanation.';
          end if;
        elsif v_row ->> 'matchMethod' = 'Exact reference + amount + date' then
          if regexp_replace(upper(trim(coalesce(v_row ->> 'reference', ''))), '[^A-Z0-9]', '', 'g') = ''
             or regexp_replace(upper(trim(coalesce(v_receipt ->> 'paymentReference', ''))), '[^A-Z0-9]', '', 'g') = ''
             or regexp_replace(upper(trim(coalesce(v_row ->> 'reference', ''))), '[^A-Z0-9]', '', 'g')
               <> regexp_replace(upper(trim(coalesce(v_receipt ->> 'paymentReference', ''))), '[^A-Z0-9]', '', 'g')
             or abs(coalesce(v_value_date, v_transaction_date) - v_receipt_date) > 7 then
            raise exception using errcode = '23514', message = 'An automatic bank match must have an exact normalized reference and be within seven days.';
          end if;
        else
          raise exception using errcode = '23514', message = 'The bank statement match method is invalid.';
        end if;
      end if;

      insert into public.bank_statement_rows (
        tenant_id, import_id, row_id, transaction_date, value_date, description,
        reference, amount_minor, direction, currency, balance_minor, status,
        matched_collection_id, manual_match_reason, ignore_reason, reversal_reason,
        matched_at, matched_by, matched_by_name, match_method, ignored_at, ignored_by,
        reversed_at, reversed_by, duplicate_of_row_id, duplicate_reason, source_snapshot, updated_at
      ) values (
        p_tenant_id, v_import_id, v_row_id, v_transaction_date, v_value_date,
        coalesce(v_row ->> 'description', ''), coalesce(v_row ->> 'reference', ''),
        v_amount_minor, v_row ->> 'direction', v_currency, v_balance_minor, v_row_status,
        nullif(v_row ->> 'matchedCollectionId', ''), nullif(v_row ->> 'manualMatchReason', ''),
        nullif(v_row ->> 'ignoreReason', ''), nullif(v_row ->> 'reversalReason', ''),
        nullif(v_row ->> 'matchedAt', '')::timestamptz, nullif(v_row ->> 'matchedBy', ''),
        nullif(v_row ->> 'matchedByName', ''), nullif(v_row ->> 'matchMethod', ''),
        nullif(v_row ->> 'ignoredAt', '')::timestamptz, nullif(v_row ->> 'ignoredBy', ''),
        nullif(v_row ->> 'reversedAt', '')::timestamptz, nullif(v_row ->> 'reversedBy', ''),
        nullif(v_row ->> 'duplicateOfRowId', ''), nullif(v_row ->> 'duplicateReason', ''),
        v_row, clock_timestamp()
      )
      on conflict (tenant_id, import_id, row_id) do update set
        status = excluded.status,
        matched_collection_id = excluded.matched_collection_id,
        manual_match_reason = excluded.manual_match_reason,
        ignore_reason = excluded.ignore_reason,
        reversal_reason = excluded.reversal_reason,
        matched_at = excluded.matched_at,
        matched_by = excluded.matched_by,
        matched_by_name = excluded.matched_by_name,
        match_method = excluded.match_method,
        ignored_at = excluded.ignored_at,
        ignored_by = excluded.ignored_by,
        reversed_at = excluded.reversed_at,
        reversed_by = excluded.reversed_by,
        duplicate_of_row_id = excluded.duplicate_of_row_id,
        duplicate_reason = excluded.duplicate_reason,
        source_snapshot = excluded.source_snapshot,
        updated_at = excluded.updated_at;

    end loop;

    update public.bank_statement_imports i
    set matched_count = (select count(*)::integer from public.bank_statement_rows r where r.tenant_id = p_tenant_id and r.import_id = v_import_id and r.status = 'Matched'),
        unmatched_count = (select count(*)::integer from public.bank_statement_rows r where r.tenant_id = p_tenant_id and r.import_id = v_import_id and r.status = 'Unmatched'),
        ignored_count = (select count(*)::integer from public.bank_statement_rows r where r.tenant_id = p_tenant_id and r.import_id = v_import_id and r.status in ('Ignored', 'Not Applicable')),
        duplicate_count = (select count(*)::integer from public.bank_statement_rows r where r.tenant_id = p_tenant_id and r.import_id = v_import_id and r.status = 'Duplicate'),
        reversed_count = (select count(*)::integer from public.bank_statement_rows r where r.tenant_id = p_tenant_id and r.import_id = v_import_id and r.status = 'Reversed'),
        status = case when exists (
          select 1 from public.bank_statement_rows r
          where r.tenant_id = p_tenant_id and r.import_id = v_import_id
            and r.status in ('Unmatched', 'Duplicate', 'Reversed')
        ) then 'Needs Review' else 'Reconciled' end,
        updated_at = clock_timestamp()
    where i.tenant_id = p_tenant_id and i.import_id = v_import_id;

    if jsonb_typeof(v_import -> 'history') = 'array' then
      for v_event in select value from jsonb_array_elements(v_import -> 'history')
      loop
        if jsonb_typeof(v_event) is distinct from 'object' then
          raise exception using errcode = '22023', message = 'A bank statement event is invalid.';
        end if;
        v_event_action := v_event ->> 'action';
        v_event_at := nullif(v_event ->> 'at', '')::timestamptz;
        v_event_actor := coalesce(nullif(v_event ->> 'by', ''), 'system');
        v_event_row_id := nullif(v_event ->> 'rowId', '');
        if coalesce(v_event_action, '') not in ('imported', 'automatically_matched', 'manually_matched', 'ignored', 'match_reversed', 'duplicate_detected')
           or v_event_at is null then
          raise exception using errcode = '22023', message = 'A bank statement event is invalid.';
        end if;
        if coalesce(v_event ->> 'id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
          v_event_id := (v_event ->> 'id')::uuid;
        else
          v_event_id := md5(p_tenant_id::text || ':' || v_import_id || ':' || v_event::text)::uuid;
        end if;

        insert into public.bank_statement_events (
          tenant_id, event_id, import_id, row_id, action, actor_id,
          occurred_at, collection_id, reason, event_snapshot
        ) values (
          p_tenant_id, v_event_id, v_import_id, v_event_row_id, v_event_action,
          v_event_actor, v_event_at, nullif(v_event ->> 'collectionId', ''),
          nullif(v_event ->> 'reason', ''), v_event
        )
        on conflict (tenant_id, event_id) do nothing;
      end loop;
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'idempotent', v_idempotent,
    'import_count', v_import_count,
    'row_count', v_total_rows
  );
end;
$$;

revoke all on function public.recruitos_record_bank_statement_reconciliation(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_record_bank_statement_reconciliation(uuid, jsonb, jsonb) to service_role;

comment on table public.bank_statement_imports is
  'Tenant-scoped bank statement import snapshots; source facts and import identity are immutable.';
comment on table public.bank_statement_rows is
  'Normalized bank transaction facts and current review state. A collection receipt can have only one active matched row per tenant.';
comment on table public.bank_statement_events is
  'Append-only bank statement import, match, ignore and reversal history.';
comment on function public.recruitos_record_bank_statement_reconciliation(uuid, jsonb, jsonb) is
  'Service-role-only atomic workspace compare-and-swap plus normalized bank statement import, row and event projection.';

       or v_imported_at is null or v_imported_by is null or v_imported_by_name is null then
      raise exception using errcode = '22023', message = 'Bank statement import metadata is incomplete.';
    end if;

    v_import_count := v_import_count + 1;
    v_total_rows := v_total_rows + jsonb_array_length(v_import -> 'rows');
    if v_total_rows > 10000 then
      raise exception using errcode = '22023', message = 'The bank statement row limit has been exceeded.';
    end if;

    insert into public.bank_statement_imports (
      tenant_id, import_id, file_name, account_label, currency, imported_at,
      imported_by, imported_by_name, status, matched_count, unmatched_count,
      ignored_count, duplicate_count, reversed_count, source_snapshot, updated_at
    ) values (
      p_tenant_id, v_import_id, v_file_name, v_account_label, v_currency, v_imported_at,
      v_imported_by, v_imported_by_name, coalesce(v_import ->> 'status', 'Needs Review'),
      coalesce((v_import ->> 'matchedCount')::integer, 0),
      coalesce((v_import ->> 'unmatchedCount')::integer, 0),
      coalesce((v_import ->> 'ignoredCount')::integer, 0),
      coalesce((v_import ->> 'duplicateCount')::integer, 0),
      coalesce((v_import ->> 'reversedCount')::integer, 0),
      v_import, clock_timestamp()
    )
    on conflict (tenant_id, import_id) do update set
      status = excluded.status,
      matched_count = excluded.matched_count,
      unmatched_count = excluded.unmatched_count,
      ignored_count = excluded.ignored_count,
      duplicate_count = excluded.duplicate_count,
      reversed_count = excluded.reversed_count,
      source_snapshot = excluded.source_snapshot,
      updated_at = excluded.updated_at;

    for v_row in select value from jsonb_array_elements(v_import -> 'rows')
    loop
      v_row_id := nullif(v_row ->> 'id', '');
      v_transaction_date := nullif(v_row ->> 'transactionDate', '')::date;
      v_value_date := nullif(v_row ->> 'valueDate', '')::date;
      v_amount := nullif(v_row ->> 'amount', '')::numeric;
      v_balance_minor := case
        when nullif(v_row ->> 'balance', '') is null then null
        else round((v_row ->> 'balance')::numeric * 100)::bigint
      end;
      v_row_status := coalesce(v_row ->> 'status', 'Unmatched');

      if v_row_id is null or v_transaction_date is null or v_amount is null
         or v_amount <= 0 or v_amount * 100 <> trunc(v_amount * 100)
         or v_row ->> 'direction' not in ('Credit', 'Debit')
         or coalesce(v_row ->> 'currency', v_currency) <> v_currency
         or v_row_status not in ('Unmatched', 'Matched', 'Ignored', 'Duplicate', 'Not Applicable', 'Reversed') then
        raise exception using errcode = '22023', message = 'A bank statement row is invalid.';
      end if;
      v_amount_minor := (v_amount * 100)::bigint;

      insert into public.bank_statement_rows (
        tenant_id, import_id, row_id, transaction_date, value_date, description,
        reference, amount_minor, direction, currency, balance_minor, status,
        matched_collection_id, manual_match_reason, ignore_reason, reversal_reason,
        matched_at, matched_by, matched_by_name, match_method, ignored_at, ignored_by,
        reversed_at, reversed_by, duplicate_of_row_id, duplicate_reason, source_snapshot, updated_at
      ) values (
        p_tenant_id, v_import_id, v_row_id, v_transaction_date, v_value_date,
        coalesce(v_row ->> 'description', ''), coalesce(v_row ->> 'reference', ''),
        v_amount_minor, v_row ->> 'direction', v_currency, v_balance_minor, v_row_status,
        nullif(v_row ->> 'matchedCollectionId', ''), nullif(v_row ->> 'manualMatchReason', ''),
        nullif(v_row ->> 'ignoreReason', ''), nullif(v_row ->> 'reversalReason', ''),
        nullif(v_row ->> 'matchedAt', '')::timestamptz, nullif(v_row ->> 'matchedBy', ''),
        nullif(v_row ->> 'matchedByName', ''), nullif(v_row ->> 'matchMethod', ''),
        nullif(v_row ->> 'ignoredAt', '')::timestamptz, nullif(v_row ->> 'ignoredBy', ''),
        nullif(v_row ->> 'reversedAt', '')::timestamptz, nullif(v_row ->> 'reversedBy', ''),
        nullif(v_row ->> 'duplicateOfRowId', ''), nullif(v_row ->> 'duplicateReason', ''),
        v_row, clock_timestamp()
      )
      on conflict (tenant_id, import_id, row_id) do update set
        status = excluded.status,
        matched_collection_id = excluded.matched_collection_id,
        manual_match_reason = excluded.manual_match_reason,
        ignore_reason = excluded.ignore_reason,
        reversal_reason = excluded.reversal_reason,
        matched_at = excluded.matched_at,
        matched_by = excluded.matched_by,
        matched_by_name = excluded.matched_by_name,
        match_method = excluded.match_method,
        ignored_at = excluded.ignored_at,
        ignored_by = excluded.ignored_by,
        reversed_at = excluded.reversed_at,
        reversed_by = excluded.reversed_by,
        duplicate_of_row_id = excluded.duplicate_of_row_id,
        duplicate_reason = excluded.duplicate_reason,
        source_snapshot = excluded.source_snapshot,
        updated_at = excluded.updated_at;

    end loop;

    if jsonb_typeof(v_import -> 'history') = 'array' then
      for v_event in select value from jsonb_array_elements(v_import -> 'history')
      loop
        if jsonb_typeof(v_event) <> 'object' then
          raise exception using errcode = '22023', message = 'A bank statement event is invalid.';
        end if;
        v_event_action := v_event ->> 'action';
        v_event_at := nullif(v_event ->> 'at', '')::timestamptz;
        v_event_actor := coalesce(nullif(v_event ->> 'by', ''), 'system');
        v_event_row_id := nullif(v_event ->> 'rowId', '');
        if v_event_action not in ('imported', 'automatically_matched', 'manually_matched', 'ignored', 'match_reversed', 'duplicate_detected')
           or v_event_at is null then
          raise exception using errcode = '22023', message = 'A bank statement event is invalid.';
        end if;
        if coalesce(v_event ->> 'id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
          v_event_id := (v_event ->> 'id')::uuid;
        else
          v_event_id := md5(p_tenant_id::text || ':' || v_import_id || ':' || v_event::text)::uuid;
        end if;

        insert into public.bank_statement_events (
          tenant_id, event_id, import_id, row_id, action, actor_id,
          occurred_at, collection_id, reason, event_snapshot
        ) values (
          p_tenant_id, v_event_id, v_import_id, v_event_row_id, v_event_action,
          v_event_actor, v_event_at, nullif(v_event ->> 'collectionId', ''),
          nullif(v_event ->> 'reason', ''), v_event
        )
        on conflict (tenant_id, event_id) do nothing;
      end loop;
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'idempotent', v_idempotent,
    'import_count', v_import_count,
    'row_count', v_total_rows
  );
end;
$$;

revoke all on function public.recruitos_record_bank_statement_reconciliation(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_record_bank_statement_reconciliation(uuid, jsonb, jsonb) to service_role;

comment on table public.bank_statement_imports is
  'Tenant-scoped bank statement import snapshots; source facts and import identity are immutable.';
comment on table public.bank_statement_rows is
  'Normalized bank transaction facts and current review state. A collection receipt can have only one active matched row per tenant.';
comment on table public.bank_statement_events is
  'Append-only bank statement import, match, ignore and reversal history.';
comment on function public.recruitos_record_bank_statement_reconciliation(uuid, jsonb, jsonb) is
  'Service-role-only atomic workspace compare-and-swap plus normalized bank statement import, row and event projection.';
