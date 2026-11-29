-- Normalize RecruitOS invoice, adjustment and collection-follow-up persistence.
-- Payments and allocations remain the immutable receipt ledger; invoices become their
-- tenant-scoped relational parent. Workspace JSONB remains a compatibility write surface.

create table if not exists public.invoices (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  invoice_id text not null check (char_length(invoice_id) between 1 and 120),
  invoice_number text not null check (char_length(trim(invoice_number)) between 1 and 120),
  client_id text,
  client_name_snapshot text not null check (char_length(trim(client_name_snapshot)) between 1 and 200),
  agreement_id text,
  issue_date date,
  due_date date,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  tax_minor bigint not null check (tax_minor >= 0),
  tds_minor bigint not null check (tds_minor >= 0),
  total_minor bigint not null check (total_minor > 0),
  status text not null check (status in ('Draft','Pending Approval','Approved','Sent','Partially Paid','Overdue','Paid','Credited')),
  created_at timestamptz not null,
  created_by text,
  updated_at timestamptz not null,
  updated_by text,
  source_digest text not null check (source_digest ~ '^[0-9a-f]{32}$'),
  archived_at timestamptz,
  primary key (tenant_id, invoice_id)
);
create unique index if not exists invoices_tenant_number_ci_uidx
  on public.invoices (tenant_id, lower(invoice_number));
create index if not exists invoices_tenant_status_issue_idx
  on public.invoices (tenant_id, status, issue_date desc, invoice_id)
  where archived_at is null;
create index if not exists invoices_tenant_client_idx
  on public.invoices (tenant_id, client_id, issue_date desc)
  where archived_at is null;
create index if not exists invoices_tenant_agreement_idx
  on public.invoices (tenant_id, agreement_id)
  where archived_at is null;
create index if not exists invoices_tenant_search_gin_idx
  on public.invoices using gin (to_tsvector('simple'::regconfig,
    coalesce(invoice_number,'') || ' ' || coalesce(client_name_snapshot,'') || ' ' ||
    coalesce(invoice_id,'') || ' ' || coalesce(client_id,'') || ' ' || coalesce(agreement_id,'')))
  where archived_at is null;

create table if not exists public.invoice_items (
  tenant_id uuid not null,
  invoice_id text not null,
  item_id text not null check (char_length(item_id) between 1 and 120),
  candidate_id text not null check (char_length(candidate_id) between 1 and 128),
  placement_id text,
  requirement_id text,
  description text not null default '' check (char_length(description) <= 500),
  amount_minor bigint not null check (amount_minor >= 0),
  source_digest text not null check (source_digest ~ '^[0-9a-f]{32}$'),
  archived_at timestamptz,
  primary key (tenant_id, invoice_id, item_id),
  foreign key (tenant_id, invoice_id) references public.invoices(tenant_id, invoice_id) on delete restrict
);
create unique index if not exists invoice_items_tenant_candidate_uidx
  on public.invoice_items (tenant_id, invoice_id, candidate_id)
  where archived_at is null;
create index if not exists invoice_items_tenant_candidate_idx
  on public.invoice_items (tenant_id, candidate_id, invoice_id)
  where archived_at is null;
create index if not exists invoice_items_search_gin_idx
  on public.invoice_items using gin (to_tsvector('simple'::regconfig,
    coalesce(candidate_id,'') || ' ' || coalesce(description,'')))
  where archived_at is null;

create table if not exists public.invoice_adjustments (
  tenant_id uuid not null,
  invoice_id text not null,
  adjustment_id text not null check (char_length(adjustment_id) between 1 and 120),
  adjustment_number text check (adjustment_number is null or char_length(trim(adjustment_number)) between 1 and 120),
  kind text not null check (kind in ('Credit','Debit')),
  reason text not null check (char_length(trim(reason)) between 1 and 500),
  amount_minor bigint not null check (amount_minor > 0),
  adjustment_date date,
  status text not null check (status in ('Draft','Pending Approval','Approved','Issued')),
  issued_at timestamptz,
  created_at timestamptz not null,
  created_by text,
  updated_at timestamptz not null,
  updated_by text,
  source_digest text not null check (source_digest ~ '^[0-9a-f]{32}$'),
  archived_at timestamptz,
  primary key (tenant_id, invoice_id, adjustment_id),
  foreign key (tenant_id, invoice_id) references public.invoices(tenant_id, invoice_id) on delete restrict,
  check ((status = 'Issued' and issued_at is not null) or status <> 'Issued')
);
create unique index if not exists invoice_adjustments_tenant_number_ci_uidx
  on public.invoice_adjustments (tenant_id, lower(adjustment_number))
  where adjustment_number is not null and archived_at is null;
create index if not exists invoice_adjustments_tenant_invoice_idx
  on public.invoice_adjustments (tenant_id, invoice_id, status)
  where archived_at is null;

create table if not exists public.invoice_events (
  tenant_id uuid not null,
  event_id uuid not null,
  invoice_id text not null,
  action text not null check (action in ('created','updated')),
  actor_id text,
  changed_fields text[] not null default '{}',
  occurred_at timestamptz not null,
  source_digest text not null check (source_digest ~ '^[0-9a-f]{32}$'),
  primary key (tenant_id, event_id),
  unique (tenant_id, invoice_id, source_digest),
  foreign key (tenant_id, invoice_id) references public.invoices(tenant_id, invoice_id) on delete restrict
);
create index if not exists invoice_events_tenant_invoice_time_idx
  on public.invoice_events (tenant_id, invoice_id, occurred_at desc);

create table if not exists public.invoice_adjustment_events (
  tenant_id uuid not null,
  event_id uuid not null,
  invoice_id text not null,
  adjustment_id text not null,
  status text not null check (status in ('Draft','Pending Approval','Approved','Issued')),
  actor_id text,
  occurred_at timestamptz not null,
  source_digest text not null check (source_digest ~ '^[0-9a-f]{32}$'),
  primary key (tenant_id, event_id),
  unique (tenant_id, invoice_id, adjustment_id, source_digest),
  foreign key (tenant_id, invoice_id, adjustment_id)
    references public.invoice_adjustments(tenant_id, invoice_id, adjustment_id) on delete restrict
);
create index if not exists invoice_adjustment_events_tenant_invoice_time_idx
  on public.invoice_adjustment_events (tenant_id, invoice_id, occurred_at desc);

create table if not exists public.collection_followups (
  tenant_id uuid not null,
  payment_id text not null,
  client_id text,
  owner_id text,
  owner_name_snapshot text,
  follow_up_date date,
  follow_up_note text,
  outcome text,
  collection_status text not null check (collection_status in ('Pending','Partial','Collected','Overdue','Voided')),
  next_follow_up_at timestamptz,
  source_digest text not null check (source_digest ~ '^[0-9a-f]{32}$'),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  updated_by text,
  archived_at timestamptz,
  primary key (tenant_id, payment_id),
  foreign key (tenant_id, payment_id) references public.payments(tenant_id, payment_id) on delete restrict,
  check (owner_id is null or char_length(owner_id) <= 128),
  check (owner_name_snapshot is null or char_length(owner_name_snapshot) <= 160),
  check (follow_up_note is null or char_length(follow_up_note) <= 2000),
  check (outcome is null or char_length(outcome) <= 500)
);
create index if not exists collection_followups_tenant_owner_date_idx
  on public.collection_followups (tenant_id, owner_id, follow_up_date)
  where archived_at is null;
create index if not exists collection_followups_tenant_date_idx
  on public.collection_followups (tenant_id, follow_up_date, next_follow_up_at)
  where archived_at is null;
create index if not exists collection_followups_search_gin_idx
  on public.collection_followups using gin (to_tsvector('simple'::regconfig,
    coalesce(owner_id,'') || ' ' || coalesce(owner_name_snapshot,'') || ' ' ||
    coalesce(follow_up_note,'') || ' ' || coalesce(outcome,'')))
  where archived_at is null;

create table if not exists public.collection_followup_events (
  tenant_id uuid not null,
  event_id uuid not null,
  payment_id text not null,
  action text not null check (action in ('created','updated')),
  actor_id text,
  changed_fields text[] not null default '{}',
  occurred_at timestamptz not null,
  source_digest text not null check (source_digest ~ '^[0-9a-f]{32}$'),
  primary key (tenant_id, event_id),
  unique (tenant_id, payment_id, source_digest),
  foreign key (tenant_id, payment_id) references public.collection_followups(tenant_id, payment_id) on delete restrict
);
create index if not exists collection_followup_events_tenant_payment_time_idx
  on public.collection_followup_events (tenant_id, payment_id, occurred_at desc);

create table if not exists public.recruitos_finance_registry_state (
  tenant_id uuid primary key references public.agencies(id) on delete restrict,
  workspace_updated_at timestamptz not null,
  invoice_count integer not null check (invoice_count >= 0),
  collection_count integer not null check (collection_count >= 0),
  synced_at timestamptz not null default now()
);

create or replace function public.recruitos_finance_to_minor(p_value text, p_allow_zero boolean)
returns bigint
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_amount numeric;
  v_text text;
begin
  v_text := nullif(btrim(p_value),'');
  if v_text is null or char_length(v_text) > 20
    or v_text !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?
    raise exception using errcode = '22023', message = 'A finance amount is invalid.';
  end if;
  v_amount := v_text::numeric;
  if v_amount < 0 or (not p_allow_zero and v_amount = 0)
    or v_amount > 99999999999999.99 then
    raise exception using errcode = '22023', message = 'A finance amount is outside the supported range.';
  end if;
  return round(v_amount * 100)::bigint;
end;
$function$;

create or replace function public.recruitos_sync_finance_workspace_registry(
  p_tenant_id uuid,
  p_payload jsonb,
  p_workspace_updated_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_data jsonb;
  v_invoices jsonb;
  v_collections jsonb;
  v_invoice jsonb;
  v_line jsonb;
  v_note jsonb;
  v_history jsonb;
  v_history_item jsonb;
  v_lines jsonb;
  v_adjustments jsonb;
  v_collection jsonb;
  v_invoice_id text;
  v_invoice_number text;
  v_client_id text;
  v_client_name text;
  v_agreement_id text;
  v_currency text;
  v_status text;
  v_issue_date date;
  v_due_date date;
  v_amount_minor bigint;
  v_subtotal_minor bigint;
  v_tax_minor bigint;
  v_tds_minor bigint;
  v_line_amount_minor bigint;
  v_adjustment_minor bigint;
  v_line_id text;
  v_candidate_id text;
  v_description text;
  v_adjustment_id text;
  v_adjustment_number text;
  v_adjustment_kind text;
  v_adjustment_status text;
  v_adjustment_reason text;
  v_adjustment_date date;
  v_issued_at timestamptz;
  v_created_at timestamptz;
  v_updated_at timestamptz;
  v_created_by text;
  v_updated_by text;
  v_digest text;
  v_event_digest text;
  v_event_id uuid;
  v_actor_id text;
  v_payment_id text;
  v_owner_id text;
  v_owner_name text;
  v_follow_up_date date;
  v_follow_up_note text;
  v_outcome text;
  v_next_follow_up_at timestamptz;
  v_collection_status text;
  v_payment_status text;
  v_invoice_count integer;
  v_collection_count integer;
  v_existing public.invoices%rowtype;
  v_existing_adjustment public.invoice_adjustments%rowtype;
  v_existing_followup public.collection_followups%rowtype;
  v_found boolean;
  v_changed_fields text[];
  v_line_count integer;
  v_adjustment_count integer;
  v_history_index integer;
begin
  if p_tenant_id is null or p_payload is null or jsonb_typeof(p_payload) is distinct from 'object'
    or p_workspace_updated_at is null then
    raise exception using errcode = '22023', message = 'Finance workspace synchronization input is invalid.';
  end if;
  v_data := p_payload -> 'workspaceData';
  if jsonb_typeof(v_data) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Finance workspace data is unavailable.';
  end if;
  v_invoices := coalesce(v_data -> 'Invoices', '[]'::jsonb);
  v_collections := coalesce(v_data -> 'Collections', '[]'::jsonb);
  if jsonb_typeof(v_invoices) is distinct from 'array'
    or jsonb_typeof(v_collections) is distinct from 'array'
    or jsonb_array_length(v_invoices) > 10000
    or jsonb_array_length(v_collections) > 10000 then
    raise exception using errcode = '22023', message = 'Finance workspace registers are invalid or exceed their supported limits.';
  end if;
  perform 1 from public.agencies where id = p_tenant_id;
  if not found then raise exception using errcode = '23503', message = 'Finance workspace tenant does not exist.'; end if;

  select count(*)::integer,
    count(distinct nullif(btrim(value ->> 'id'), ''))::integer
    into v_invoice_count, v_line_count
  from jsonb_array_elements(v_invoices) item(value);
  if v_invoice_count <> v_line_count or exists (
    select 1 from jsonb_array_elements(v_invoices) item(value)
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value ->> 'id'), '') is null
      or char_length(btrim(value ->> 'id')) > 120
  ) then
    raise exception using errcode = '23505', message = 'Invoice IDs must be present and unique.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_invoices) item(value)
    group by lower(btrim(coalesce(nullif(value ->> 'invoice',''), nullif(value ->> 'invoiceNumber',''))))
    having count(*) > 1
  ) or exists (
    select 1 from jsonb_array_elements(v_invoices) item(value)
    where nullif(btrim(coalesce(nullif(value ->> 'invoice',''), nullif(value ->> 'invoiceNumber',''))), '') is null
  ) then
    raise exception using errcode = '23505', message = 'Invoice numbers must be present and unique within the tenant.';
  end if;

  for v_invoice in select value from jsonb_array_elements(v_invoices)
  loop
    v_invoice_id := btrim(v_invoice ->> 'id');
    v_invoice_number := btrim(coalesce(nullif(v_invoice ->> 'invoice',''), nullif(v_invoice ->> 'invoiceNumber','')));
    v_client_id := nullif(btrim(v_invoice ->> 'clientId'), '');
    v_client_name := btrim(coalesce(nullif(v_invoice ->> 'client',''), nullif(v_invoice ->> 'clientName','')));
    v_agreement_id := nullif(btrim(v_invoice ->> 'agreementId'), '');
    v_currency := upper(coalesce(nullif(btrim(v_invoice ->> 'currency'), ''), 'INR'));
    v_status := coalesce(nullif(btrim(v_invoice ->> 'status'),''), 'Draft');
    if char_length(v_invoice_number) > 120 or v_client_name = '' or char_length(v_client_name) > 200
      or char_length(coalesce(v_client_id,'')) > 128 or char_length(coalesce(v_agreement_id,'')) > 128
      or v_currency !~ '^[A-Z]{3}$'
      or v_status not in ('Draft','Pending Approval','Approved','Sent','Partially Paid','Overdue','Paid','Credited') then
      raise exception using errcode = '22023', message = 'An invoice contains invalid identity, client, currency or status fields.';
    end if;
    v_amount_minor := public.recruitos_finance_to_minor(coalesce(nullif(v_invoice ->> 'amount',''), nullif(v_invoice ->> 'total','')), false);
    v_subtotal_minor := public.recruitos_finance_to_minor(coalesce(nullif(v_invoice ->> 'subtotal',''), nullif(v_invoice ->> 'amount','')), false);
    v_tax_minor := public.recruitos_finance_to_minor(coalesce(nullif(v_invoice ->> 'gstAmount',''), nullif(v_invoice ->> 'tax',''), '0'), true);
    v_tds_minor := public.recruitos_finance_to_minor(coalesce(nullif(v_invoice ->> 'tdsAmount',''), nullif(v_invoice ->> 'tds',''), '0'), true);
    if (v_invoice ? 'subtotal' or v_invoice ? 'gstAmount' or v_invoice ? 'tdsAmount' or v_invoice ? 'tax' or v_invoice ? 'tds')
      and v_subtotal_minor + v_tax_minor - v_tds_minor <> v_amount_minor then
      raise exception using errcode = '23514', message = 'Invoice subtotal, GST, TDS and total do not reconcile.';
    end if;
    if v_status in ('Sent','Partially Paid','Paid','Overdue','Credited')
      and (not (v_invoice ? 'subtotal') or not (v_invoice ? 'gstAmount' or v_invoice ? 'tax')
        or not (v_invoice ? 'tdsAmount' or v_invoice ? 'tds')) then
      raise exception using errcode = '23514', message = 'An issued invoice needs a complete immutable tax snapshot.';
    end if;
    v_issue_date := case when nullif(v_invoice ->> 'issued','') is null and nullif(v_invoice ->> 'issueDate','') is null
      then null else substring(coalesce(nullif(v_invoice ->> 'issued',''), v_invoice ->> 'issueDate') from 1 for 10)::date end;
    v_due_date := case when nullif(v_invoice ->> 'dueDate','') is null then null else substring(v_invoice ->> 'dueDate' from 1 for 10)::date end;
    v_created_at := coalesce(nullif(v_invoice ->> 'createdAt','')::timestamptz, p_workspace_updated_at);
    v_updated_at := coalesce(nullif(v_invoice ->> 'updatedAt','')::timestamptz, v_created_at);
    v_created_by := nullif(btrim(v_invoice ->> 'createdBy'), '');
    v_updated_by := nullif(btrim(v_invoice ->> 'updatedBy'), '');
    v_digest := md5(v_invoice::text);
    select * into v_existing from public.invoices
      where tenant_id = p_tenant_id and invoice_id = v_invoice_id for update;
    v_found := found;
    if v_found and v_existing.status in ('Sent','Partially Paid','Paid','Overdue','Credited')
      and row(v_existing.invoice_number,v_existing.client_id,v_existing.client_name_snapshot,v_existing.agreement_id,
        v_existing.issue_date,v_existing.currency,v_existing.subtotal_minor,v_existing.tax_minor,v_existing.tds_minor,v_existing.total_minor)
        is distinct from row(v_invoice_number,v_client_id,v_client_name,v_agreement_id,v_issue_date,v_currency,
          v_subtotal_minor,v_tax_minor,v_tds_minor,v_amount_minor) then
      raise exception using errcode = '55000', message = 'Issued invoice identity and tax facts are immutable; use a credit or debit note.';
    end if;
    insert into public.invoices as current_invoice (
      tenant_id,invoice_id,invoice_number,client_id,client_name_snapshot,agreement_id,issue_date,due_date,currency,
      subtotal_minor,tax_minor,tds_minor,total_minor,status,created_at,created_by,updated_at,updated_by,source_digest,archived_at
    ) values (
      p_tenant_id,v_invoice_id,v_invoice_number,v_client_id,v_client_name,v_agreement_id,v_issue_date,v_due_date,v_currency,
      v_subtotal_minor,v_tax_minor,v_tds_minor,v_amount_minor,v_status,v_created_at,v_created_by,v_updated_at,v_updated_by,v_digest,null
    )
    on conflict (tenant_id,invoice_id) do update set
      invoice_number=excluded.invoice_number,client_id=excluded.client_id,client_name_snapshot=excluded.client_name_snapshot,
      agreement_id=excluded.agreement_id,issue_date=excluded.issue_date,due_date=excluded.due_date,currency=excluded.currency,
      subtotal_minor=excluded.subtotal_minor,tax_minor=excluded.tax_minor,tds_minor=excluded.tds_minor,total_minor=excluded.total_minor,
      status=excluded.status,updated_at=excluded.updated_at,updated_by=excluded.updated_by,source_digest=excluded.source_digest,archived_at=null
    where current_invoice.source_digest is distinct from excluded.source_digest or current_invoice.archived_at is not null;

    v_event_id := md5(p_tenant_id::text || ':' || v_invoice_id || ':' || v_digest)::uuid;
    v_changed_fields := case when v_found then array_remove(array[
      case when v_existing.invoice_number is distinct from v_invoice_number then 'invoiceNumber' end,
      case when v_existing.client_id is distinct from v_client_id then 'clientId' end,
      case when v_existing.client_name_snapshot is distinct from v_client_name then 'clientSnapshot' end,
      case when v_existing.agreement_id is distinct from v_agreement_id then 'agreementId' end,
      case when v_existing.issue_date is distinct from v_issue_date then 'issueDate' end,
      case when v_existing.due_date is distinct from v_due_date then 'dueDate' end,
      case when v_existing.currency is distinct from v_currency then 'currency' end,
      case when v_existing.subtotal_minor is distinct from v_subtotal_minor then 'subtotal' end,
      case when v_existing.tax_minor is distinct from v_tax_minor then 'tax' end,
      case when v_existing.tds_minor is distinct from v_tds_minor then 'tds' end,
      case when v_existing.total_minor is distinct from v_amount_minor then 'total' end,
      case when v_existing.status is distinct from v_status then 'status' end,
      case when v_existing.source_digest is distinct from v_digest then 'invoiceDetails' end
    ],null) else array['created']::text[] end;
    insert into public.invoice_events(tenant_id,event_id,invoice_id,action,actor_id,changed_fields,occurred_at,source_digest)
    values (p_tenant_id,v_event_id,v_invoice_id,case when v_found then 'updated' else 'created' end,
      coalesce(v_updated_by,v_created_by),v_changed_fields,v_updated_at,v_digest)
    on conflict (tenant_id,invoice_id,source_digest) do nothing;

    v_lines := coalesce(v_invoice -> 'lineItems','[]'::jsonb);
    if jsonb_typeof(v_lines) is distinct from 'array' or jsonb_array_length(v_lines) > 500 then
      raise exception using errcode = '22023', message = 'Invoice line items must be a bounded array.';
    end if;
    if v_invoice ? 'lineItems' and jsonb_array_length(v_lines) = 0 then
      raise exception using errcode = '22023', message = 'An invoice with line items must contain at least one line.';
    end if;
    if exists (
      select 1 from jsonb_array_elements(v_lines) item(value)
      where jsonb_typeof(value) is distinct from 'object'
        or nullif(btrim(value ->> 'candidateId'),'') is null
        or char_length(btrim(value ->> 'candidateId')) > 128
        or char_length(coalesce(nullif(btrim(value ->> 'id'),''),'candidate:'||btrim(value ->> 'candidateId'))) > 120
    ) or exists (
      select 1 from jsonb_array_elements(v_lines) item(value)
      group by coalesce(nullif(btrim(value ->> 'id'),''),'candidate:'||md5(btrim(value ->> 'candidateId')))
      having count(*) > 1
    ) or exists (
      select 1 from jsonb_array_elements(v_lines) item(value)
      group by btrim(value ->> 'candidateId') having count(*) > 1
    ) then
      raise exception using errcode = '23514', message = 'Invoice candidate line items must have unique candidate IDs.';
    end if;
    for v_line in select value from jsonb_array_elements(v_lines)
    loop
      v_candidate_id := btrim(v_line ->> 'candidateId');
      v_line_id := coalesce(nullif(btrim(v_line ->> 'id'), ''), 'candidate:' || md5(v_candidate_id));
      v_description := left(coalesce(nullif(v_line ->> 'description',''), nullif(v_line ->> 'candidate',''), v_candidate_id),500);
      v_line_amount_minor := public.recruitos_finance_to_minor(coalesce(v_line ->> 'amount','0'), true);
      v_digest := md5(v_line::text);
      if v_found and v_existing.status in ('Sent','Partially Paid','Paid','Overdue','Credited')
        and (not exists (select 1 from public.invoice_items old where old.tenant_id=p_tenant_id and old.invoice_id=v_invoice_id and old.item_id=v_line_id)
          or exists (select 1 from public.invoice_items old where old.tenant_id=p_tenant_id and old.invoice_id=v_invoice_id
            and old.item_id=v_line_id and old.source_digest<>v_digest)) then
        raise exception using errcode = '55000', message = 'Issued invoice line items are immutable.';
      end if;
      insert into public.invoice_items as current_item(tenant_id,invoice_id,item_id,candidate_id,description,amount_minor,source_digest,archived_at)
      values(p_tenant_id,v_invoice_id,v_line_id,v_candidate_id,v_description,v_line_amount_minor,v_digest,null)
      on conflict(tenant_id,invoice_id,item_id) do update set
        candidate_id=excluded.candidate_id,description=excluded.description,amount_minor=excluded.amount_minor,
        source_digest=excluded.source_digest,archived_at=null
      where current_item.source_digest is distinct from excluded.source_digest or current_item.archived_at is not null;
    end loop;
    if v_found and v_existing.status in ('Sent','Partially Paid','Paid','Overdue','Credited')
      and exists (select 1 from public.invoice_items old where old.tenant_id=p_tenant_id and old.invoice_id=v_invoice_id
        and old.archived_at is null and not exists (
          select 1 from jsonb_array_elements(v_lines) incoming(value)
          where coalesce(nullif(btrim(incoming.value ->> 'id'),''),'candidate:'||btrim(incoming.value ->> 'candidateId'))=old.item_id
        )) then
      raise exception using errcode = '55000', message = 'Issued invoice line items cannot be removed.';
    end if;
    if v_invoice ? 'lineItems' and (select coalesce(sum(amount_minor),0) from public.invoice_items li
      where li.tenant_id=p_tenant_id and li.invoice_id=v_invoice_id and li.archived_at is null) <> v_subtotal_minor then
      raise exception using errcode = '23514', message = 'Invoice line items do not reconcile with the invoice subtotal.';
    end if;
    update public.invoice_items old set archived_at=clock_timestamp()
      where old.tenant_id=p_tenant_id and old.invoice_id=v_invoice_id and old.archived_at is null
        and v_status in ('Draft','Pending Approval','Approved')
        and not exists (
          select 1 from jsonb_array_elements(v_lines) incoming(value)
          where coalesce(nullif(btrim(incoming.value ->> 'id'),''),'candidate:'||btrim(incoming.value ->> 'candidateId'))=old.item_id
        );

    v_adjustments := coalesce(v_invoice -> 'adjustments','[]'::jsonb);
    if jsonb_typeof(v_adjustments) is distinct from 'array' or jsonb_array_length(v_adjustments) > 200 then
      raise exception using errcode = '22023', message = 'Invoice adjustments must be a bounded array.';
    end if;
    if exists (
      select 1 from jsonb_array_elements(v_adjustments) item(value)
      group by nullif(btrim(value ->> 'id'),'') having count(*) > 1
    ) or exists (
      select 1 from jsonb_array_elements(v_adjustments) item(value)
      where nullif(btrim(value ->> 'number'),'') is not null
      group by lower(btrim(value ->> 'number')) having count(*) > 1
    ) then
      raise exception using errcode = '23505', message = 'Invoice adjustment IDs and numbers must be unique.';
    end if;
    for v_note in select value from jsonb_array_elements(v_adjustments)
    loop
      v_adjustment_id := nullif(btrim(v_note ->> 'id'),'');
      v_adjustment_number := nullif(btrim(v_note ->> 'number'),'');
      v_adjustment_kind := nullif(btrim(v_note ->> 'kind'),'');
      v_adjustment_status := nullif(btrim(v_note ->> 'status'),'');
      v_adjustment_reason := btrim(coalesce(v_note ->> 'reason',''));
      if v_adjustment_id is null or char_length(v_adjustment_id)>120
        or v_adjustment_kind not in ('Credit','Debit')
        or v_adjustment_status not in ('Draft','Pending Approval','Approved','Issued')
        or v_adjustment_reason='' or char_length(v_adjustment_reason)>500
        or (v_adjustment_number is not null and char_length(v_adjustment_number)>120) then
        raise exception using errcode = '22023', message = 'An invoice adjustment contains invalid fields.';
      end if;
      v_adjustment_minor := public.recruitos_finance_to_minor(v_note ->> 'amount',false);
      v_adjustment_date := case when nullif(v_note ->> 'date','') is null then null else substring(v_note ->> 'date' from 1 for 10)::date end;
      v_issued_at := case when nullif(v_note ->> 'issuedAt','') is null then null else (v_note ->> 'issuedAt')::timestamptz end;
      v_created_at := coalesce(nullif(v_note ->> 'createdAt','')::timestamptz,p_workspace_updated_at);
      v_updated_at := coalesce(nullif(v_note ->> 'updatedAt','')::timestamptz,v_issued_at,v_created_at);
      v_created_by := nullif(btrim(v_note ->> 'createdBy'),'');
      v_updated_by := nullif(btrim(v_note ->> 'updatedBy'),'');
      v_digest := md5(v_note::text);
      select * into v_existing_adjustment from public.invoice_adjustments
        where tenant_id=p_tenant_id and invoice_id=v_invoice_id and adjustment_id=v_adjustment_id for update;
      if found then
        if v_existing_adjustment.status='Issued' and v_existing_adjustment.source_digest<>v_digest then
          raise exception using errcode = '55000', message = 'Issued credit and debit notes are immutable.';
        end if;
        if not (
          (v_existing_adjustment.status='Draft' and v_adjustment_status in ('Draft','Pending Approval'))
          or (v_existing_adjustment.status='Pending Approval' and v_adjustment_status in ('Pending Approval','Approved'))
          or (v_existing_adjustment.status='Approved' and v_adjustment_status in ('Approved','Issued'))
          or (v_existing_adjustment.status='Issued' and v_adjustment_status='Issued')
        ) then
          raise exception using errcode = '55000', message = 'Invoice adjustment status cannot move backwards.';
        end if;
        if v_existing_adjustment.status in ('Pending Approval','Approved')
          and row(v_existing_adjustment.kind,v_existing_adjustment.adjustment_number,v_existing_adjustment.reason,
            v_existing_adjustment.amount_minor,v_existing_adjustment.adjustment_date)
            is distinct from row(v_adjustment_kind,v_adjustment_number,v_adjustment_reason,
              v_adjustment_minor,v_adjustment_date) then
          raise exception using errcode = '55000', message = 'An adjustment under approval cannot change its financial terms.';
        end if;
      end if;
      insert into public.invoice_adjustments as current_adjustment(
        tenant_id,invoice_id,adjustment_id,adjustment_number,kind,reason,amount_minor,adjustment_date,status,
        issued_at,created_at,created_by,updated_at,updated_by,source_digest,archived_at
      ) values (
        p_tenant_id,v_invoice_id,v_adjustment_id,v_adjustment_number,v_adjustment_kind,v_adjustment_reason,
        v_adjustment_minor,v_adjustment_date,v_adjustment_status,
        case when v_adjustment_status='Issued' then coalesce(v_issued_at,v_updated_at) else null end,
        v_created_at,v_created_by,v_updated_at,v_updated_by,v_digest,null
      )
      on conflict(tenant_id,invoice_id,adjustment_id) do update set
        adjustment_number=excluded.adjustment_number,kind=excluded.kind,reason=excluded.reason,amount_minor=excluded.amount_minor,
        adjustment_date=excluded.adjustment_date,status=excluded.status,issued_at=excluded.issued_at,
        updated_at=excluded.updated_at,updated_by=excluded.updated_by,source_digest=excluded.source_digest,archived_at=null
      where current_adjustment.source_digest is distinct from excluded.source_digest or current_adjustment.archived_at is not null;

      v_history := coalesce(v_note -> 'history','[]'::jsonb);
      if jsonb_typeof(v_history) is distinct from 'array' or jsonb_array_length(v_history)>100 then
        raise exception using errcode = '22023', message = 'Invoice adjustment history is invalid.';
      end if;
      v_history_index := 0;
      for v_history_item in select value from jsonb_array_elements(v_history)
      loop
        v_history_index := v_history_index + 1;
        if v_history_item ->> 'status' is null or v_history_item ->> 'status' not in ('Draft','Pending Approval','Approved','Issued')
          or nullif(v_history_item ->> 'at','') is null then
          raise exception using errcode = '22023', message = 'Invoice adjustment history contains an invalid event.';
        end if;
        v_event_digest := md5(v_history_item::text);
        v_event_id := md5(p_tenant_id::text || ':' || v_invoice_id || ':' || v_adjustment_id || ':' || v_history_index::text || ':' || v_event_digest)::uuid;
        insert into public.invoice_adjustment_events(
          tenant_id,event_id,invoice_id,adjustment_id,status,actor_id,occurred_at,source_digest
        ) values (
          p_tenant_id,v_event_id,v_invoice_id,v_adjustment_id,v_history_item ->> 'status',
          nullif(v_history_item ->> 'by',''),(v_history_item ->> 'at')::timestamptz,v_event_digest
        ) on conflict do nothing;
      end loop;
      if jsonb_array_length(v_history)=0 then
        v_event_digest := md5(v_adjustment_id || ':' || v_adjustment_status || ':' || v_updated_at::text);
        v_event_id := md5(p_tenant_id::text || ':' || v_invoice_id || ':' || v_adjustment_id || ':' || v_event_digest)::uuid;
        insert into public.invoice_adjustment_events(
          tenant_id,event_id,invoice_id,adjustment_id,status,actor_id,occurred_at,source_digest
        ) values (p_tenant_id,v_event_id,v_invoice_id,v_adjustment_id,v_adjustment_status,v_updated_by,v_updated_at,v_event_digest)
        on conflict do nothing;
      end if;
    end loop;
    if exists (
      select 1 from public.invoice_adjustments old
      where old.tenant_id=p_tenant_id and old.invoice_id=v_invoice_id and old.archived_at is null
        and not exists (select 1 from jsonb_array_elements(v_adjustments) incoming(value) where incoming.value ->> 'id'=old.adjustment_id)
        and old.status='Issued'
    ) then
      raise exception using errcode = '55000', message = 'Issued invoice adjustments cannot be removed.';
    end if;
    update public.invoice_adjustments old set archived_at=clock_timestamp()
      where old.tenant_id=p_tenant_id and old.invoice_id=v_invoice_id and old.archived_at is null
        and old.status<>'Issued'
        and not exists (select 1 from jsonb_array_elements(v_adjustments) incoming(value) where incoming.value ->> 'id'=old.adjustment_id);
  end loop;

  if exists (
    select 1 from public.invoices old
    where old.tenant_id=p_tenant_id and old.archived_at is null
      and not exists (select 1 from jsonb_array_elements(v_invoices) incoming(value) where incoming.value ->> 'id'=old.invoice_id)
      and (
        old.status<>'Draft'
        or exists (select 1 from public.payment_allocations a where a.tenant_id=old.tenant_id and a.invoice_id=old.invoice_id)
        or exists (select 1 from public.invoice_adjustments n where n.tenant_id=old.tenant_id and n.invoice_id=old.invoice_id and n.status='Issued')
      )
  ) then
    raise exception using errcode = '55000', message = 'An issued, allocated or adjusted invoice cannot be removed from the workspace.';
  end if;
  update public.invoices old set archived_at=clock_timestamp()
    where old.tenant_id=p_tenant_id and old.archived_at is null
      and old.status='Draft'
      and not exists (select 1 from jsonb_array_elements(v_invoices) incoming(value) where incoming.value ->> 'id'=old.invoice_id);

  select count(*)::integer, count(distinct nullif(btrim(value ->> 'id'), ''))::integer
    into v_collection_count, v_line_count
  from jsonb_array_elements(v_collections) item(value);
  if v_collection_count<>v_line_count or exists (
    select 1 from jsonb_array_elements(v_collections) item(value)
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value ->> 'id'),'') is null
      or char_length(btrim(value ->> 'id'))>120
  ) then
    raise exception using errcode = '23505', message = 'Collection IDs must be present and unique.';
  end if;
  if (select count(*) from public.payments where tenant_id=p_tenant_id) <> v_collection_count then
    raise exception using errcode = '23514', message = 'The collection workspace and immutable payment ledger do not reconcile.';
  end if;
  for v_collection in select value from jsonb_array_elements(v_collections)
  loop
    v_payment_id := btrim(v_collection ->> 'id');
    select status,client_id,created_at,updated_at,updated_by into v_payment_status,v_client_id,v_created_at,v_updated_at,v_updated_by
      from public.payments where tenant_id=p_tenant_id and payment_id=v_payment_id for share;
    if not found then raise exception using errcode = '23503', message = 'A collection follow-up has no normalized tenant payment.'; end if;
    v_owner_id := coalesce(nullif(btrim(v_collection ->> 'followUpOwnerId'),''),nullif(btrim(v_collection ->> 'ownerId'),''));
    v_owner_name := nullif(btrim(v_collection ->> 'followUpOwner'),'');
    v_follow_up_date := case when nullif(v_collection ->> 'followUpDate','') is null then null else substring(v_collection ->> 'followUpDate' from 1 for 10)::date end;
    v_follow_up_note := nullif(v_collection ->> 'followUpNote','');
    v_outcome := nullif(v_collection ->> 'followUpOutcome','');
    v_next_follow_up_at := case when nullif(v_collection ->> 'nextFollowUpAt','') is null then null else (v_collection ->> 'nextFollowUpAt')::timestamptz end;
    v_collection_status := case when v_payment_status='Voided' then 'Voided'
      when v_collection ->> 'status' in ('Pending','Partial','Collected','Overdue') then v_collection ->> 'status'
      else 'Collected' end;
    v_updated_at := coalesce(nullif(v_collection ->> 'updatedAt','')::timestamptz,v_updated_at,p_workspace_updated_at);
    v_updated_by := coalesce(nullif(btrim(v_collection ->> 'updatedBy'),''),v_updated_by);
    v_digest := md5(v_collection::text);
    select * into v_existing_followup from public.collection_followups
      where tenant_id=p_tenant_id and payment_id=v_payment_id for update;
    v_found := found;
    insert into public.collection_followups as current_followup(
      tenant_id,payment_id,client_id,owner_id,owner_name_snapshot,follow_up_date,follow_up_note,outcome,
      collection_status,next_follow_up_at,source_digest,created_at,updated_at,updated_by,archived_at
    ) values (
      p_tenant_id,v_payment_id,v_client_id,v_owner_id,v_owner_name,v_follow_up_date,v_follow_up_note,v_outcome,
      v_collection_status,v_next_follow_up_at,v_digest,v_created_at,v_updated_at,v_updated_by,null
    )
    on conflict(tenant_id,payment_id) do update set
      client_id=excluded.client_id,owner_id=excluded.owner_id,owner_name_snapshot=excluded.owner_name_snapshot,
      follow_up_date=excluded.follow_up_date,follow_up_note=excluded.follow_up_note,outcome=excluded.outcome,
      collection_status=excluded.collection_status,next_follow_up_at=excluded.next_follow_up_at,
      source_digest=excluded.source_digest,updated_at=excluded.updated_at,updated_by=excluded.updated_by,archived_at=null
    where current_followup.source_digest is distinct from excluded.source_digest or current_followup.archived_at is not null;
    if not v_found or v_existing_followup.source_digest is distinct from v_digest then
      v_event_id := md5(p_tenant_id::text || ':' || v_payment_id || ':' || v_digest)::uuid;
      v_changed_fields := case when v_found then array_remove(array[
        case when v_existing_followup.owner_id is distinct from v_owner_id then 'ownerId' end,
        case when v_existing_followup.owner_name_snapshot is distinct from v_owner_name then 'ownerName' end,
        case when v_existing_followup.follow_up_date is distinct from v_follow_up_date then 'followUpDate' end,
        case when v_existing_followup.follow_up_note is distinct from v_follow_up_note then 'followUpNote' end,
        case when v_existing_followup.outcome is distinct from v_outcome then 'outcome' end,
        case when v_existing_followup.next_follow_up_at is distinct from v_next_follow_up_at then 'nextFollowUpAt' end,
        case when v_existing_followup.collection_status is distinct from v_collection_status then 'status' end
      ],null) else array['created']::text[] end;
      insert into public.collection_followup_events(
        tenant_id,event_id,payment_id,action,actor_id,changed_fields,occurred_at,source_digest
      ) values (
        p_tenant_id,v_event_id,v_payment_id,case when v_found then 'updated' else 'created' end,
        v_updated_by,v_changed_fields,v_updated_at,v_digest
      ) on conflict(tenant_id,payment_id,source_digest) do nothing;
    end if;
  end loop;
  update public.collection_followups old set archived_at=clock_timestamp()
    where old.tenant_id=p_tenant_id and old.archived_at is null
      and not exists (select 1 from jsonb_array_elements(v_collections) incoming(value) where incoming.value ->> 'id'=old.payment_id);

  insert into public.recruitos_finance_registry_state(tenant_id,workspace_updated_at,invoice_count,collection_count,synced_at)
  values(p_tenant_id,p_workspace_updated_at,v_invoice_count,v_collection_count,clock_timestamp())
  on conflict(tenant_id) do update set
    workspace_updated_at=excluded.workspace_updated_at,invoice_count=excluded.invoice_count,
    collection_count=excluded.collection_count,synced_at=excluded.synced_at;
  return jsonb_build_object('ok',true,'invoice_count',v_invoice_count,'collection_count',v_collection_count);
end;
$function$;

create or replace function public.recruitos_workspace_finance_registry_sync_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  if new.store_key <> 'workspace' then return new; end if;
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required for finance registry synchronization.';
  end if;
  if tg_op='UPDATE'
    and new.payload #> '{workspaceData,Invoices}' is not distinct from old.payload #> '{workspaceData,Invoices}'
    and new.payload #> '{workspaceData,Collections}' is not distinct from old.payload #> '{workspaceData,Collections}' then
    update public.recruitos_finance_registry_state
    set workspace_updated_at=new.updated_at,synced_at=clock_timestamp()
    where tenant_id=new.tenant_id;
    if found then return new; end if;
  end if;
  perform public.recruitos_sync_finance_workspace_registry(new.tenant_id,new.payload,new.updated_at);
  return new;
end;
$function$;

drop trigger if exists recruitos_workspace_finance_registry_sync on public.workspace_stores;
create trigger recruitos_workspace_finance_registry_sync
after insert or update of payload on public.workspace_stores
for each row execute function public.recruitos_workspace_finance_registry_sync_trigger();

-- Backfill is atomic with the migration. Any ambiguous or unreconciled financial row aborts it.
do $backfill$
declare
  v_store record;
begin
  for v_store in
    select tenant_id,payload,updated_at from public.workspace_stores
    where store_key='workspace' order by tenant_id
  loop
    perform public.recruitos_sync_finance_workspace_registry(v_store.tenant_id,v_store.payload,v_store.updated_at);
  end loop;
end;
$backfill$;

do $foreign_key$
begin
  if not exists (select 1 from pg_catalog.pg_constraint where conname='payment_allocations_invoice_fk'
    and conrelid='public.payment_allocations'::regclass) then
    alter table public.payment_allocations add constraint payment_allocations_invoice_fk
      foreign key (tenant_id,invoice_id) references public.invoices(tenant_id,invoice_id)
      on delete restrict not valid;
  end if;
end;
$foreign_key$;
alter table public.payment_allocations validate constraint payment_allocations_invoice_fk;

create or replace function public.recruitos_reject_finance_history_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $function$
begin
  raise exception using errcode = '55000', message = 'RecruitOS finance history is append-only.';
end;
$function$;
drop trigger if exists invoice_events_append_only on public.invoice_events;
create trigger invoice_events_append_only before update or delete on public.invoice_events
for each row execute function public.recruitos_reject_finance_history_mutation();
drop trigger if exists invoice_adjustment_events_append_only on public.invoice_adjustment_events;
create trigger invoice_adjustment_events_append_only before update or delete on public.invoice_adjustment_events
for each row execute function public.recruitos_reject_finance_history_mutation();
drop trigger if exists collection_followup_events_append_only on public.collection_followup_events;
create trigger collection_followup_events_append_only before update or delete on public.collection_followup_events
for each row execute function public.recruitos_reject_finance_history_mutation();

alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.invoice_adjustments enable row level security;
alter table public.invoice_events enable row level security;
alter table public.invoice_adjustment_events enable row level security;
alter table public.collection_followups enable row level security;
alter table public.collection_followup_events enable row level security;
alter table public.recruitos_finance_registry_state enable row level security;
revoke all on table public.invoices,public.invoice_items,public.invoice_adjustments,public.invoice_events,
  public.invoice_adjustment_events,public.collection_followups,public.collection_followup_events,
  public.recruitos_finance_registry_state from public,anon,authenticated,service_role;

revoke all on function public.recruitos_finance_to_minor(text,boolean) from public,anon,authenticated,service_role;
revoke all on function public.recruitos_reject_finance_history_mutation() from public,anon,authenticated,service_role;
revoke all on function public.recruitos_sync_finance_workspace_registry(uuid,jsonb,timestamptz) from public,anon,authenticated,service_role;
revoke all on function public.recruitos_workspace_finance_registry_sync_trigger() from public,anon,authenticated,service_role;

create or replace function public.recruitos_list_finance_workspace_registry(
  p_tenant_id uuid,p_view text,p_query text,p_status text,p_client_id text,p_invoice_id text,
  p_agreement_id text,p_candidate_id text,p_owner_id text,p_owner text,p_date_from date,p_date_to date,
  p_follow_up_from date,p_follow_up_to date,p_limit integer,p_offset integer
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_workspace_updated_at timestamptz;
  v_state_updated_at timestamptz;
  v_total bigint;
  v_rows jsonb;
begin
  if coalesce(auth.role(),'')<>'service_role' then
    raise exception using errcode='42501',message='RecruitOS finance registry RPC is service-role only.';
  end if;
  if p_tenant_id is null or p_view is null or p_view not in ('invoices','collections')
    or coalesce(char_length(btrim(p_query)),0)>120
    or coalesce(char_length(p_client_id),0)>128 or coalesce(char_length(p_invoice_id),0)>128
    or coalesce(char_length(p_agreement_id),0)>128 or coalesce(char_length(p_candidate_id),0)>128
    or coalesce(char_length(p_owner_id),0)>128 or coalesce(char_length(p_owner),0)>128
    or (p_date_from is not null and p_date_to is not null and p_date_from>p_date_to)
    or (p_follow_up_from is not null and p_follow_up_to is not null and p_follow_up_from>p_follow_up_to)
    or (p_view='invoices' and p_status is not null and p_status not in ('Draft','Pending Approval','Approved','Sent','Partially Paid','Overdue','Paid','Credited'))
    or (p_view='collections' and p_status is not null and p_status not in ('Pending','Partial','Collected','Overdue','Voided'))
    or (p_view='invoices' and (p_owner_id is not null or p_owner is not null or p_follow_up_from is not null or p_follow_up_to is not null))
    or (p_view='collections' and (p_agreement_id is not null or p_candidate_id is not null))
    or p_limit is null or p_limit<1 or p_limit>50 or p_offset is null or p_offset<0 or p_offset>500000 then
    raise exception using errcode='22023',message='Invalid finance registry query.';
  end if;
  perform 1 from public.agencies where id=p_tenant_id for share;
  if not found then raise exception using errcode='P0002',message='Workspace not found.'; end if;
  select updated_at into v_workspace_updated_at from public.workspace_stores
  where tenant_id=p_tenant_id and store_key='workspace' for share;
  if not found then
    return jsonb_build_object('projection_ready',false,'rows','[]'::jsonb,'total',0);
  end if;
  select workspace_updated_at into v_state_updated_at from public.recruitos_finance_registry_state
  where tenant_id=p_tenant_id for share;
  if not found or v_workspace_updated_at is distinct from v_state_updated_at then
    return jsonb_build_object('projection_ready',false,'rows','[]'::jsonb,'total',0);
  end if;

  if p_view='invoices' then
    with filtered as materialized (
      select i.*,
        coalesce((select sum(case when n.kind='Debit' then n.amount_minor else -n.amount_minor end)
          from public.invoice_adjustments n where n.tenant_id=i.tenant_id and n.invoice_id=i.invoice_id
            and n.status='Issued' and n.archived_at is null),0)::bigint as adjustment_minor,
        coalesce((select sum(a.amount_minor) from public.payment_allocations a
          join public.payments p on p.tenant_id=a.tenant_id and p.payment_id=a.payment_id and p.status='Recorded'
          where a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id),0)::bigint as allocated_minor
      from public.invoices i
      where i.tenant_id=p_tenant_id and i.archived_at is null
        and (p_status is null or i.status=p_status)
        and (p_client_id is null or i.client_id=p_client_id)
        and (p_invoice_id is null or i.invoice_id=p_invoice_id or i.invoice_number=p_invoice_id)
        and (p_agreement_id is null or i.agreement_id=p_agreement_id)
        and (p_candidate_id is null or exists(select 1 from public.invoice_items li
          where li.tenant_id=i.tenant_id and li.invoice_id=i.invoice_id and li.candidate_id=p_candidate_id and li.archived_at is null))
        and (p_date_from is null or i.issue_date>=p_date_from)
        and (p_date_to is null or i.issue_date<=p_date_to)
        and (coalesce(btrim(p_query),'')='' or
          to_tsvector('simple'::regconfig,concat_ws(' ',i.invoice_number,i.invoice_id,i.client_id,i.client_name_snapshot,i.agreement_id))
            @@ plainto_tsquery('simple'::regconfig,btrim(p_query))
          or exists(select 1 from public.invoice_items li where li.tenant_id=i.tenant_id and li.invoice_id=i.invoice_id
            and li.archived_at is null and to_tsvector('simple'::regconfig,concat_ws(' ',li.candidate_id,li.description))
              @@ plainto_tsquery('simple'::regconfig,btrim(p_query))))
    ), page as (
      select *,greatest(0,total_minor+adjustment_minor-allocated_minor)::bigint as balance_minor,
        (select count(*)::integer from public.invoice_items li where li.tenant_id=f.tenant_id and li.invoice_id=f.invoice_id and li.archived_at is null) as line_count,
        (select count(*)::integer from public.invoice_adjustments n where n.tenant_id=f.tenant_id and n.invoice_id=f.invoice_id and n.archived_at is null) as adjustment_count
      from filtered f order by issue_date desc nulls last,updated_at desc,invoice_id asc
      limit p_limit offset p_offset
    ), totals as (select count(*)::bigint as total from filtered)
    select totals.total,coalesce(jsonb_agg(jsonb_build_object(
      'id',page.invoice_id,'invoice',page.invoice_number,'clientId',page.client_id,
      'agreementId',page.agreement_id,'issued',page.issue_date::text,'dueDate',page.due_date::text,'currency',page.currency,
      'subtotal',round(page.subtotal_minor::numeric/100,2),'tax',round(page.tax_minor::numeric/100,2),
      'tds',round(page.tds_minor::numeric/100,2),'amount',round(page.total_minor::numeric/100,2),
      'total',round(page.total_minor::numeric/100,2),'balance',round(page.balance_minor::numeric/100,2),
      'creditBalance',round(greatest(0,-(page.total_minor+page.adjustment_minor))::numeric/100,2),
      'status',page.status,'lineItemCount',page.line_count,'adjustmentCount',page.adjustment_count,
      'candidateIds',coalesce((select jsonb_agg(li.candidate_id order by li.candidate_id) from public.invoice_items li
        where li.tenant_id=page.tenant_id and li.invoice_id=page.invoice_id and li.archived_at is null),'[]'::jsonb),
      'createdAt',page.created_at,'updatedAt',page.updated_at
    ) order by page.issue_date desc nulls last,page.updated_at desc,page.invoice_id asc)
      filter(where page.invoice_id is not null),'[]'::jsonb)
    into v_total,v_rows from totals left join page on true group by totals.total;
  else
    with filtered as materialized (
      select p.*,
        f.owner_id,f.owner_name_snapshot,f.follow_up_date,f.follow_up_note,f.outcome,f.next_follow_up_at,
        coalesce(f.collection_status,case when p.status='Voided' then 'Voided' else 'Collected' end) as public_status,
        (select count(*)::integer from public.payment_allocations a where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id) as allocation_count,
        (select min(i.due_date) from public.payment_allocations a join public.invoices i
          on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
          where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id and i.archived_at is null) as invoice_due_date
      from public.payments p
      left join public.collection_followups f on f.tenant_id=p.tenant_id and f.payment_id=p.payment_id and f.archived_at is null
      where p.tenant_id=p_tenant_id
        and (p_status is null or coalesce(f.collection_status,case when p.status='Voided' then 'Voided' else 'Collected' end)=p_status)
        and (p_client_id is null or p.client_id=p_client_id)
        and (p_invoice_id is null or exists(select 1 from public.payment_allocations a
          join public.invoices i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
          where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id
            and (a.invoice_id=p_invoice_id or i.invoice_number=p_invoice_id)))
        and (p_owner_id is null or f.owner_id=p_owner_id)
        and (p_owner is null or lower(coalesce(f.owner_name_snapshot,''))=lower(p_owner))
        and (p_date_from is null or coalesce((select min(i.due_date) from public.payment_allocations a
          join public.invoices i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
          where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id),p.received_on)>=p_date_from)
        and (p_date_to is null or coalesce((select min(i.due_date) from public.payment_allocations a
          join public.invoices i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
          where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id),p.received_on)<=p_date_to)
        and (p_follow_up_from is null or f.follow_up_date>=p_follow_up_from)
        and (p_follow_up_to is null or f.follow_up_date<=p_follow_up_to)
        and (coalesce(btrim(p_query),'')='' or
          to_tsvector('simple'::regconfig,concat_ws(' ',p.payment_id,p.payment_reference,p.client_id,p.payment_method))
            @@ plainto_tsquery('simple'::regconfig,btrim(p_query))
          or exists(select 1 from public.payment_allocations a join public.invoices i
            on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
            where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id
              and to_tsvector('simple'::regconfig,i.invoice_number) @@ plainto_tsquery('simple'::regconfig,btrim(p_query))))
    ), page as (
      select * from filtered order by follow_up_date asc nulls last,invoice_due_date asc nulls last,
        received_on desc,updated_at desc,payment_id asc limit p_limit offset p_offset
    ), totals as (select count(*)::bigint as total from filtered)
    select totals.total,coalesce(jsonb_agg(jsonb_build_object(
      'id',page.payment_id,'invoiceId',case when page.allocation_count=1 then (select a.invoice_id from public.payment_allocations a
        where a.tenant_id=page.tenant_id and a.payment_id=page.payment_id limit 1) else null end,
      'invoice',case when page.allocation_count=1 then (select i.invoice_number from public.payment_allocations a
        join public.invoices i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
        where a.tenant_id=page.tenant_id and a.payment_id=page.payment_id limit 1) else null end,
      'clientId',page.client_id,'paymentReference',page.payment_reference,
      'received',round(page.amount_minor::numeric/100,2),'currency',page.currency,'paymentMethod',page.payment_method,
      'status',page.public_status,'receivedAt',page.received_on::text,'dueDate',page.invoice_due_date::text,
      'followUpOwnerId',page.owner_id,'followUpDate',page.follow_up_date::text,
      'createdAt',page.created_at,'updatedAt',page.updated_at
    ) order by page.follow_up_date asc nulls last,page.invoice_due_date asc nulls last,page.received_on desc,page.updated_at desc,page.payment_id asc)
      filter(where page.payment_id is not null),'[]'::jsonb)
    into v_total,v_rows from totals left join page on true group by totals.total;
  end if;
  return jsonb_build_object('projection_ready',true,'rows',coalesce(v_rows,'[]'::jsonb),'total',coalesce(v_total,0));
end;
$function$;

create or replace function public.recruitos_get_finance_workspace_record(p_tenant_id uuid,p_view text,p_record_id text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_workspace_updated_at timestamptz;
  v_state_updated_at timestamptz;
  v_record jsonb;
  v_invoice public.invoices%rowtype;
  v_payment public.payments%rowtype;
  v_adjustment_minor bigint;
  v_allocated_minor bigint;
  v_credit_balance_minor bigint;
  v_line_count integer;
  v_adjustment_count integer;
  v_allocation_count integer;
  v_followup public.collection_followups%rowtype;
begin
  if coalesce(auth.role(),'')<>'service_role' then
    raise exception using errcode='42501',message='RecruitOS finance detail RPC is service-role only.';
  end if;
  if p_tenant_id is null or p_view is null or p_view not in ('invoices','collections') or p_record_id is null
    or char_length(p_record_id) not between 1 and 128 or p_record_id<>btrim(p_record_id)
    or p_record_id ~ '[[:cntrl:]]' or position('/' in p_record_id)>0 or position(chr(92) in p_record_id)>0 then
    raise exception using errcode='22023',message='Finance detail query is invalid.';
  end if;
  perform 1 from public.agencies where id=p_tenant_id for share;
  if not found then raise exception using errcode='P0002',message='Finance detail tenant does not exist.'; end if;
  select updated_at into v_workspace_updated_at from public.workspace_stores
  where tenant_id=p_tenant_id and store_key='workspace' for share;
  if not found then return jsonb_build_object('projection_ready',false,'record',null); end if;
  select workspace_updated_at into v_state_updated_at from public.recruitos_finance_registry_state
  where tenant_id=p_tenant_id for share;
  if not found or v_workspace_updated_at is distinct from v_state_updated_at then
    return jsonb_build_object('projection_ready',false,'record',null);
  end if;
  if p_view='invoices' then
    select * into v_invoice from public.invoices where tenant_id=p_tenant_id and invoice_id=p_record_id and archived_at is null;
    if not found then return jsonb_build_object('projection_ready',true,'record',null); end if;
    select coalesce(sum(case when kind='Debit' then amount_minor else -amount_minor end),0)::bigint
      into v_adjustment_minor from public.invoice_adjustments
      where tenant_id=p_tenant_id and invoice_id=p_record_id and status='Issued' and archived_at is null;
    v_credit_balance_minor := greatest(0,-(v_invoice.total_minor+v_adjustment_minor));
    select coalesce(sum(a.amount_minor),0)::bigint into v_allocated_minor
      from public.payment_allocations a join public.payments p on p.tenant_id=a.tenant_id and p.payment_id=a.payment_id
      where a.tenant_id=p_tenant_id and a.invoice_id=p_record_id and p.status='Recorded';
    select count(*)::integer into v_line_count from public.invoice_items where tenant_id=p_tenant_id and invoice_id=p_record_id and archived_at is null;
    select count(*)::integer into v_adjustment_count from public.invoice_adjustments where tenant_id=p_tenant_id and invoice_id=p_record_id and archived_at is null;
    v_record:=jsonb_build_object(
      'id',v_invoice.invoice_id,'invoice',v_invoice.invoice_number,'clientId',v_invoice.client_id,'agreementId',v_invoice.agreement_id,
      'issued',v_invoice.issue_date::text,'dueDate',v_invoice.due_date::text,'currency',v_invoice.currency,
      'subtotal',round(v_invoice.subtotal_minor::numeric/100,2),'tax',round(v_invoice.tax_minor::numeric/100,2),
      'tds',round(v_invoice.tds_minor::numeric/100,2),'total',round(v_invoice.total_minor::numeric/100,2),
      'balance',round(greatest(0,v_invoice.total_minor+v_adjustment_minor-v_allocated_minor)::numeric/100,2),
      'creditBalance',round(v_credit_balance_minor::numeric/100,2),
      'status',v_invoice.status,'lineItemCount',v_line_count,'adjustmentCount',v_adjustment_count,
      'createdAt',v_invoice.created_at,'updatedAt',v_invoice.updated_at
    );
  else
    select * into v_payment from public.payments where tenant_id=p_tenant_id and payment_id=p_record_id;
    if not found then return jsonb_build_object('projection_ready',true,'record',null); end if;
    select count(*)::integer into v_allocation_count from public.payment_allocations where tenant_id=p_tenant_id and payment_id=p_record_id;
    select * into v_followup from public.collection_followups where tenant_id=p_tenant_id and payment_id=p_record_id and archived_at is null;
    v_record:=jsonb_build_object(
      'id',v_payment.payment_id,
      'invoiceId',case when v_allocation_count=1 then (select invoice_id from public.payment_allocations where tenant_id=p_tenant_id and payment_id=p_record_id limit 1) else null end,
      'clientId',v_payment.client_id,'paymentReference',v_payment.payment_reference,
      'received',round(v_payment.amount_minor::numeric/100,2),'currency',v_payment.currency,'paymentMethod',v_payment.payment_method,
      'status',case when v_payment.status='Voided' then 'Voided' else coalesce(v_followup.collection_status,'Collected') end,
      'receivedAt',v_payment.received_on::text,'followUpOwnerId',v_followup.owner_id,'followUpDate',v_followup.follow_up_date::text,
      'createdAt',v_payment.created_at,'updatedAt',v_payment.updated_at
    );
  end if;
  return jsonb_build_object('projection_ready',true,'record',v_record);
end;
$function$;

revoke all on function public.recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer)
  to service_role;
revoke all on function public.recruitos_get_finance_workspace_record(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.recruitos_get_finance_workspace_record(uuid,text,text) to service_role;

comment on table public.invoices is 'Tenant-scoped invoice parent records with immutable issued commercial/tax facts; balance is derived from issued adjustments and active payment allocations.';
comment on table public.invoice_items is 'Tenant-scoped invoice fee lines; issued invoice lines cannot be changed or removed.';
comment on table public.invoice_adjustments is 'Tenant-scoped credit/debit notes with monotonic Draft → Pending Approval → Approved → Issued lifecycle.';
comment on table public.invoice_events is 'Append-only invoice create/update history with changed-field metadata only.';
comment on table public.invoice_adjustment_events is 'Append-only credit/debit approval and issue history.';
comment on table public.collection_followups is 'Tenant-scoped follow-up metadata for normalized payment receipts; payment amounts remain in the immutable payment ledger.';
comment on table public.collection_followup_events is 'Append-only collection follow-up change history.';
comment on function public.recruitos_sync_finance_workspace_registry(uuid,jsonb,timestamptz) is 'Service-role workspace compatibility projection into normalized invoice, adjustment and collection follow-up tables; runs in the workspace write transaction.';
comment on function public.recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer) is 'Tenant-scoped paginated finance read from normalized invoices, invoice items, adjustments, payments and collection follow-ups.';
comment on function public.recruitos_get_finance_workspace_record(uuid,text,text) is 'Returns one exact tenant-scoped normalized invoice or payment/collection detail projection.';
 then
    raise exception using errcode = '22023', message = 'A finance amount is invalid.';
  end if;
  v_amount := p_value::numeric;
  if v_amount < 0 or (not p_allow_zero and v_amount = 0)
    or v_amount > 99999999999999.99 then
    raise exception using errcode = '22023', message = 'A finance amount is outside the supported range.';
  end if;
  return round(v_amount * 100)::bigint;
end;
$function$;

create or replace function public.recruitos_sync_finance_workspace_registry(
  p_tenant_id uuid,
  p_payload jsonb,
  p_workspace_updated_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_data jsonb;
  v_invoices jsonb;
  v_collections jsonb;
  v_invoice jsonb;
  v_line jsonb;
  v_note jsonb;
  v_history jsonb;
  v_history_item jsonb;
  v_lines jsonb;
  v_adjustments jsonb;
  v_collection jsonb;
  v_invoice_id text;
  v_invoice_number text;
  v_client_id text;
  v_client_name text;
  v_agreement_id text;
  v_currency text;
  v_status text;
  v_issue_date date;
  v_due_date date;
  v_amount_minor bigint;
  v_subtotal_minor bigint;
  v_tax_minor bigint;
  v_tds_minor bigint;
  v_line_amount_minor bigint;
  v_adjustment_minor bigint;
  v_line_id text;
  v_candidate_id text;
  v_description text;
  v_adjustment_id text;
  v_adjustment_number text;
  v_adjustment_kind text;
  v_adjustment_status text;
  v_adjustment_reason text;
  v_adjustment_date date;
  v_issued_at timestamptz;
  v_created_at timestamptz;
  v_updated_at timestamptz;
  v_created_by text;
  v_updated_by text;
  v_digest text;
  v_event_digest text;
  v_event_id uuid;
  v_actor_id text;
  v_payment_id text;
  v_owner_id text;
  v_owner_name text;
  v_follow_up_date date;
  v_follow_up_note text;
  v_outcome text;
  v_next_follow_up_at timestamptz;
  v_collection_status text;
  v_payment_status text;
  v_invoice_count integer;
  v_collection_count integer;
  v_existing public.invoices%rowtype;
  v_existing_adjustment public.invoice_adjustments%rowtype;
  v_existing_followup public.collection_followups%rowtype;
  v_found boolean;
  v_changed_fields text[];
  v_line_count integer;
  v_adjustment_count integer;
  v_history_index integer;
begin
  if p_tenant_id is null or p_payload is null or jsonb_typeof(p_payload) is distinct from 'object'
    or p_workspace_updated_at is null then
    raise exception using errcode = '22023', message = 'Finance workspace synchronization input is invalid.';
  end if;
  v_data := p_payload -> 'workspaceData';
  if jsonb_typeof(v_data) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Finance workspace data is unavailable.';
  end if;
  v_invoices := coalesce(v_data -> 'Invoices', '[]'::jsonb);
  v_collections := coalesce(v_data -> 'Collections', '[]'::jsonb);
  if jsonb_typeof(v_invoices) is distinct from 'array'
    or jsonb_typeof(v_collections) is distinct from 'array'
    or jsonb_array_length(v_invoices) > 10000
    or jsonb_array_length(v_collections) > 10000 then
    raise exception using errcode = '22023', message = 'Finance workspace registers are invalid or exceed their supported limits.';
  end if;
  perform 1 from public.agencies where id = p_tenant_id;
  if not found then raise exception using errcode = '23503', message = 'Finance workspace tenant does not exist.'; end if;

  select count(*)::integer,
    count(distinct nullif(btrim(value ->> 'id'), ''))::integer
    into v_invoice_count, v_line_count
  from jsonb_array_elements(v_invoices) item(value);
  if v_invoice_count <> v_line_count or exists (
    select 1 from jsonb_array_elements(v_invoices) item(value)
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value ->> 'id'), '') is null
      or char_length(btrim(value ->> 'id')) > 120
  ) then
    raise exception using errcode = '23505', message = 'Invoice IDs must be present and unique.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_invoices) item(value)
    group by lower(btrim(coalesce(nullif(value ->> 'invoice',''), nullif(value ->> 'invoiceNumber',''))))
    having count(*) > 1
  ) or exists (
    select 1 from jsonb_array_elements(v_invoices) item(value)
    where nullif(btrim(coalesce(nullif(value ->> 'invoice',''), nullif(value ->> 'invoiceNumber',''))), '') is null
  ) then
    raise exception using errcode = '23505', message = 'Invoice numbers must be present and unique within the tenant.';
  end if;

  for v_invoice in select value from jsonb_array_elements(v_invoices)
  loop
    v_invoice_id := btrim(v_invoice ->> 'id');
    v_invoice_number := btrim(coalesce(nullif(v_invoice ->> 'invoice',''), nullif(v_invoice ->> 'invoiceNumber','')));
    v_client_id := nullif(btrim(v_invoice ->> 'clientId'), '');
    v_client_name := btrim(coalesce(nullif(v_invoice ->> 'client',''), nullif(v_invoice ->> 'clientName','')));
    v_agreement_id := nullif(btrim(v_invoice ->> 'agreementId'), '');
    v_currency := upper(coalesce(nullif(btrim(v_invoice ->> 'currency'), ''), 'INR'));
    v_status := coalesce(nullif(v_invoice ->> 'status',''), 'Draft');
    if char_length(v_invoice_number) > 120 or v_client_name = '' or char_length(v_client_name) > 200
      or char_length(coalesce(v_client_id,'')) > 128 or char_length(coalesce(v_agreement_id,'')) > 128
      or v_currency !~ '^[A-Z]{3}$'
      or v_status not in ('Draft','Pending Approval','Approved','Sent','Partially Paid','Overdue','Paid','Credited') then
      raise exception using errcode = '22023', message = 'An invoice contains invalid identity, client, currency or status fields.';
    end if;
    v_amount_minor := public.recruitos_finance_to_minor(coalesce(nullif(v_invoice ->> 'amount',''), nullif(v_invoice ->> 'total','')), false);
    v_subtotal_minor := public.recruitos_finance_to_minor(coalesce(nullif(v_invoice ->> 'subtotal',''), nullif(v_invoice ->> 'amount','')), false);
    v_tax_minor := public.recruitos_finance_to_minor(coalesce(nullif(v_invoice ->> 'gstAmount',''), nullif(v_invoice ->> 'tax',''), '0'), true);
    v_tds_minor := public.recruitos_finance_to_minor(coalesce(nullif(v_invoice ->> 'tdsAmount',''), nullif(v_invoice ->> 'tds',''), '0'), true);
    if (v_invoice ? 'subtotal' or v_invoice ? 'gstAmount' or v_invoice ? 'tdsAmount' or v_invoice ? 'tax' or v_invoice ? 'tds')
      and v_subtotal_minor + v_tax_minor - v_tds_minor <> v_amount_minor then
      raise exception using errcode = '23514', message = 'Invoice subtotal, GST, TDS and total do not reconcile.';
    end if;
    if v_status in ('Sent','Partially Paid','Paid','Overdue','Credited')
      and (not (v_invoice ? 'subtotal') or not (v_invoice ? 'gstAmount' or v_invoice ? 'tax')
        or not (v_invoice ? 'tdsAmount' or v_invoice ? 'tds')) then
      raise exception using errcode = '23514', message = 'An issued invoice needs a complete immutable tax snapshot.';
    end if;
    v_issue_date := case when nullif(v_invoice ->> 'issued','') is null and nullif(v_invoice ->> 'issueDate','') is null
      then null else substring(coalesce(nullif(v_invoice ->> 'issued',''), v_invoice ->> 'issueDate') from 1 for 10)::date end;
    v_due_date := case when nullif(v_invoice ->> 'dueDate','') is null then null else substring(v_invoice ->> 'dueDate' from 1 for 10)::date end;
    v_created_at := coalesce(nullif(v_invoice ->> 'createdAt','')::timestamptz, p_workspace_updated_at);
    v_updated_at := coalesce(nullif(v_invoice ->> 'updatedAt','')::timestamptz, v_created_at);
    v_created_by := nullif(btrim(v_invoice ->> 'createdBy'), '');
    v_updated_by := nullif(btrim(v_invoice ->> 'updatedBy'), '');
    v_digest := md5(v_invoice::text);
    select * into v_existing from public.invoices
      where tenant_id = p_tenant_id and invoice_id = v_invoice_id for update;
    v_found := found;
    if v_found and v_existing.status in ('Sent','Partially Paid','Paid','Overdue','Credited')
      and row(v_existing.invoice_number,v_existing.client_id,v_existing.client_name_snapshot,v_existing.agreement_id,
        v_existing.issue_date,v_existing.currency,v_existing.subtotal_minor,v_existing.tax_minor,v_existing.tds_minor,v_existing.total_minor)
        is distinct from row(v_invoice_number,v_client_id,v_client_name,v_agreement_id,v_issue_date,v_currency,
          v_subtotal_minor,v_tax_minor,v_tds_minor,v_amount_minor) then
      raise exception using errcode = '55000', message = 'Issued invoice identity and tax facts are immutable; use a credit or debit note.';
    end if;
    insert into public.invoices as current_invoice (
      tenant_id,invoice_id,invoice_number,client_id,client_name_snapshot,agreement_id,issue_date,due_date,currency,
      subtotal_minor,tax_minor,tds_minor,total_minor,status,created_at,created_by,updated_at,updated_by,source_digest,archived_at
    ) values (
      p_tenant_id,v_invoice_id,v_invoice_number,v_client_id,v_client_name,v_agreement_id,v_issue_date,v_due_date,v_currency,
      v_subtotal_minor,v_tax_minor,v_tds_minor,v_amount_minor,v_status,v_created_at,v_created_by,v_updated_at,v_updated_by,v_digest,null
    )
    on conflict (tenant_id,invoice_id) do update set
      invoice_number=excluded.invoice_number,client_id=excluded.client_id,client_name_snapshot=excluded.client_name_snapshot,
      agreement_id=excluded.agreement_id,issue_date=excluded.issue_date,due_date=excluded.due_date,currency=excluded.currency,
      subtotal_minor=excluded.subtotal_minor,tax_minor=excluded.tax_minor,tds_minor=excluded.tds_minor,total_minor=excluded.total_minor,
      status=excluded.status,updated_at=excluded.updated_at,updated_by=excluded.updated_by,source_digest=excluded.source_digest,archived_at=null
    where current_invoice.source_digest is distinct from excluded.source_digest or current_invoice.archived_at is not null;

    v_event_id := md5(p_tenant_id::text || ':' || v_invoice_id || ':' || v_digest)::uuid;
    v_changed_fields := case when v_found then array_remove(array[
      case when v_existing.invoice_number is distinct from v_invoice_number then 'invoiceNumber' end,
      case when v_existing.client_id is distinct from v_client_id then 'clientId' end,
      case when v_existing.client_name_snapshot is distinct from v_client_name then 'clientSnapshot' end,
      case when v_existing.agreement_id is distinct from v_agreement_id then 'agreementId' end,
      case when v_existing.issue_date is distinct from v_issue_date then 'issueDate' end,
      case when v_existing.due_date is distinct from v_due_date then 'dueDate' end,
      case when v_existing.currency is distinct from v_currency then 'currency' end,
      case when v_existing.subtotal_minor is distinct from v_subtotal_minor then 'subtotal' end,
      case when v_existing.tax_minor is distinct from v_tax_minor then 'tax' end,
      case when v_existing.tds_minor is distinct from v_tds_minor then 'tds' end,
      case when v_existing.total_minor is distinct from v_amount_minor then 'total' end,
      case when v_existing.status is distinct from v_status then 'status' end,
      case when v_existing.source_digest is distinct from v_digest then 'invoiceDetails' end
    ],null) else array['created']::text[] end;
    insert into public.invoice_events(tenant_id,event_id,invoice_id,action,actor_id,changed_fields,occurred_at,source_digest)
    values (p_tenant_id,v_event_id,v_invoice_id,case when v_found then 'updated' else 'created' end,
      coalesce(v_updated_by,v_created_by),v_changed_fields,v_updated_at,v_digest)
    on conflict (tenant_id,invoice_id,source_digest) do nothing;

    v_lines := coalesce(v_invoice -> 'lineItems','[]'::jsonb);
    if jsonb_typeof(v_lines) is distinct from 'array' or jsonb_array_length(v_lines) > 500 then
      raise exception using errcode = '22023', message = 'Invoice line items must be a bounded array.';
    end if;
    if v_invoice ? 'lineItems' and jsonb_array_length(v_lines) = 0 then
      raise exception using errcode = '22023', message = 'An invoice with line items must contain at least one line.';
    end if;
    if exists (
      select 1 from jsonb_array_elements(v_lines) item(value)
      where jsonb_typeof(value) is distinct from 'object'
        or nullif(btrim(value ->> 'candidateId'),'') is null
        or char_length(btrim(value ->> 'candidateId')) > 128
        or char_length(coalesce(nullif(btrim(value ->> 'id'),''),'candidate:'||btrim(value ->> 'candidateId'))) > 120
    ) or exists (
      select 1 from jsonb_array_elements(v_lines) item(value)
      group by coalesce(nullif(btrim(value ->> 'id'),''),'candidate:'||md5(btrim(value ->> 'candidateId')))
      having count(*) > 1
    ) or exists (
      select 1 from jsonb_array_elements(v_lines) item(value)
      group by btrim(value ->> 'candidateId') having count(*) > 1
    ) then
      raise exception using errcode = '23514', message = 'Invoice candidate line items must have unique candidate IDs.';
    end if;
    for v_line in select value from jsonb_array_elements(v_lines)
    loop
      v_candidate_id := btrim(v_line ->> 'candidateId');
      v_line_id := coalesce(nullif(btrim(v_line ->> 'id'), ''), 'candidate:' || md5(v_candidate_id));
      v_description := left(coalesce(nullif(v_line ->> 'description',''), nullif(v_line ->> 'candidate',''), v_candidate_id),500);
      v_line_amount_minor := public.recruitos_finance_to_minor(coalesce(v_line ->> 'amount','0'), true);
      v_digest := md5(v_line::text);
      if v_found and v_existing.status in ('Sent','Partially Paid','Paid','Overdue','Credited')
        and (not exists (select 1 from public.invoice_items old where old.tenant_id=p_tenant_id and old.invoice_id=v_invoice_id and old.item_id=v_line_id)
          or exists (select 1 from public.invoice_items old where old.tenant_id=p_tenant_id and old.invoice_id=v_invoice_id
            and old.item_id=v_line_id and old.source_digest<>v_digest)) then
        raise exception using errcode = '55000', message = 'Issued invoice line items are immutable.';
      end if;
      insert into public.invoice_items as current_item(tenant_id,invoice_id,item_id,candidate_id,description,amount_minor,source_digest,archived_at)
      values(p_tenant_id,v_invoice_id,v_line_id,v_candidate_id,v_description,v_line_amount_minor,v_digest,null)
      on conflict(tenant_id,invoice_id,item_id) do update set
        candidate_id=excluded.candidate_id,description=excluded.description,amount_minor=excluded.amount_minor,
        source_digest=excluded.source_digest,archived_at=null
      where current_item.source_digest is distinct from excluded.source_digest or current_item.archived_at is not null;
    end loop;
    if v_found and v_existing.status in ('Sent','Partially Paid','Paid','Overdue','Credited')
      and exists (select 1 from public.invoice_items old where old.tenant_id=p_tenant_id and old.invoice_id=v_invoice_id
        and old.archived_at is null and not exists (
          select 1 from jsonb_array_elements(v_lines) incoming(value)
          where coalesce(nullif(btrim(incoming.value ->> 'id'),''),'candidate:'||btrim(incoming.value ->> 'candidateId'))=old.item_id
        )) then
      raise exception using errcode = '55000', message = 'Issued invoice line items cannot be removed.';
    end if;
    if v_invoice ? 'lineItems' and (select coalesce(sum(amount_minor),0) from public.invoice_items li
      where li.tenant_id=p_tenant_id and li.invoice_id=v_invoice_id and li.archived_at is null) <> v_subtotal_minor then
      raise exception using errcode = '23514', message = 'Invoice line items do not reconcile with the invoice subtotal.';
    end if;
    update public.invoice_items old set archived_at=clock_timestamp()
      where old.tenant_id=p_tenant_id and old.invoice_id=v_invoice_id and old.archived_at is null
        and v_status in ('Draft','Pending Approval','Approved')
        and not exists (
          select 1 from jsonb_array_elements(v_lines) incoming(value)
          where coalesce(nullif(btrim(incoming.value ->> 'id'),''),'candidate:'||btrim(incoming.value ->> 'candidateId'))=old.item_id
        );

    v_adjustments := coalesce(v_invoice -> 'adjustments','[]'::jsonb);
    if jsonb_typeof(v_adjustments) is distinct from 'array' or jsonb_array_length(v_adjustments) > 200 then
      raise exception using errcode = '22023', message = 'Invoice adjustments must be a bounded array.';
    end if;
    if exists (
      select 1 from jsonb_array_elements(v_adjustments) item(value)
      group by nullif(btrim(value ->> 'id'),'') having count(*) > 1
    ) or exists (
      select 1 from jsonb_array_elements(v_adjustments) item(value)
      where nullif(btrim(value ->> 'number'),'') is not null
      group by lower(btrim(value ->> 'number')) having count(*) > 1
    ) then
      raise exception using errcode = '23505', message = 'Invoice adjustment IDs and numbers must be unique.';
    end if;
    for v_note in select value from jsonb_array_elements(v_adjustments)
    loop
      v_adjustment_id := nullif(btrim(v_note ->> 'id'),'');
      v_adjustment_number := nullif(btrim(v_note ->> 'number'),'');
      v_adjustment_kind := v_note ->> 'kind';
      v_adjustment_status := v_note ->> 'status';
      v_adjustment_reason := btrim(coalesce(v_note ->> 'reason',''));
      if v_adjustment_id is null or char_length(v_adjustment_id)>120
        or v_adjustment_kind not in ('Credit','Debit')
        or v_adjustment_status not in ('Draft','Pending Approval','Approved','Issued')
        or v_adjustment_reason='' or char_length(v_adjustment_reason)>500
        or (v_adjustment_number is not null and char_length(v_adjustment_number)>120) then
        raise exception using errcode = '22023', message = 'An invoice adjustment contains invalid fields.';
      end if;
      v_adjustment_minor := public.recruitos_finance_to_minor(v_note ->> 'amount',false);
      v_adjustment_date := case when nullif(v_note ->> 'date','') is null then null else substring(v_note ->> 'date' from 1 for 10)::date end;
      v_issued_at := case when nullif(v_note ->> 'issuedAt','') is null then null else (v_note ->> 'issuedAt')::timestamptz end;
      v_created_at := coalesce(nullif(v_note ->> 'createdAt','')::timestamptz,p_workspace_updated_at);
      v_updated_at := coalesce(nullif(v_note ->> 'updatedAt','')::timestamptz,v_issued_at,v_created_at);
      v_created_by := nullif(btrim(v_note ->> 'createdBy'),'');
      v_updated_by := nullif(btrim(v_note ->> 'updatedBy'),'');
      v_digest := md5(v_note::text);
      select * into v_existing_adjustment from public.invoice_adjustments
        where tenant_id=p_tenant_id and invoice_id=v_invoice_id and adjustment_id=v_adjustment_id for update;
      if found then
        if v_existing_adjustment.status='Issued' and v_existing_adjustment.source_digest<>v_digest then
          raise exception using errcode = '55000', message = 'Issued credit and debit notes are immutable.';
        end if;
        if not (
          (v_existing_adjustment.status='Draft' and v_adjustment_status in ('Draft','Pending Approval'))
          or (v_existing_adjustment.status='Pending Approval' and v_adjustment_status in ('Pending Approval','Approved'))
          or (v_existing_adjustment.status='Approved' and v_adjustment_status in ('Approved','Issued'))
          or (v_existing_adjustment.status='Issued' and v_adjustment_status='Issued')
        ) then
          raise exception using errcode = '55000', message = 'Invoice adjustment status cannot move backwards.';
        end if;
        if v_existing_adjustment.status in ('Pending Approval','Approved')
          and row(v_existing_adjustment.kind,v_existing_adjustment.adjustment_number,v_existing_adjustment.reason,
            v_existing_adjustment.amount_minor,v_existing_adjustment.adjustment_date)
            is distinct from row(v_adjustment_kind,v_adjustment_number,v_adjustment_reason,
              v_adjustment_minor,v_adjustment_date) then
          raise exception using errcode = '55000', message = 'An adjustment under approval cannot change its financial terms.';
        end if;
      end if;
      insert into public.invoice_adjustments as current_adjustment(
        tenant_id,invoice_id,adjustment_id,adjustment_number,kind,reason,amount_minor,adjustment_date,status,
        issued_at,created_at,created_by,updated_at,updated_by,source_digest,archived_at
      ) values (
        p_tenant_id,v_invoice_id,v_adjustment_id,v_adjustment_number,v_adjustment_kind,v_adjustment_reason,
        v_adjustment_minor,v_adjustment_date,v_adjustment_status,
        case when v_adjustment_status='Issued' then coalesce(v_issued_at,v_updated_at) else null end,
        v_created_at,v_created_by,v_updated_at,v_updated_by,v_digest,null
      )
      on conflict(tenant_id,invoice_id,adjustment_id) do update set
        adjustment_number=excluded.adjustment_number,kind=excluded.kind,reason=excluded.reason,amount_minor=excluded.amount_minor,
        adjustment_date=excluded.adjustment_date,status=excluded.status,issued_at=excluded.issued_at,
        updated_at=excluded.updated_at,updated_by=excluded.updated_by,source_digest=excluded.source_digest,archived_at=null
      where current_adjustment.source_digest is distinct from excluded.source_digest or current_adjustment.archived_at is not null;

      v_history := coalesce(v_note -> 'history','[]'::jsonb);
      if jsonb_typeof(v_history) is distinct from 'array' or jsonb_array_length(v_history)>100 then
        raise exception using errcode = '22023', message = 'Invoice adjustment history is invalid.';
      end if;
      v_history_index := 0;
      for v_history_item in select value from jsonb_array_elements(v_history)
      loop
        v_history_index := v_history_index + 1;
        if v_history_item ->> 'status' is null or v_history_item ->> 'status' not in ('Draft','Pending Approval','Approved','Issued')
          or nullif(v_history_item ->> 'at','') is null then
          raise exception using errcode = '22023', message = 'Invoice adjustment history contains an invalid event.';
        end if;
        v_event_digest := md5(v_history_item::text);
        v_event_id := md5(p_tenant_id::text || ':' || v_invoice_id || ':' || v_adjustment_id || ':' || v_history_index::text || ':' || v_event_digest)::uuid;
        insert into public.invoice_adjustment_events(
          tenant_id,event_id,invoice_id,adjustment_id,status,actor_id,occurred_at,source_digest
        ) values (
          p_tenant_id,v_event_id,v_invoice_id,v_adjustment_id,v_history_item ->> 'status',
          nullif(v_history_item ->> 'by',''),(v_history_item ->> 'at')::timestamptz,v_event_digest
        ) on conflict do nothing;
      end loop;
      if jsonb_array_length(v_history)=0 then
        v_event_digest := md5(v_adjustment_id || ':' || v_adjustment_status || ':' || v_updated_at::text);
        v_event_id := md5(p_tenant_id::text || ':' || v_invoice_id || ':' || v_adjustment_id || ':' || v_event_digest)::uuid;
        insert into public.invoice_adjustment_events(
          tenant_id,event_id,invoice_id,adjustment_id,status,actor_id,occurred_at,source_digest
        ) values (p_tenant_id,v_event_id,v_invoice_id,v_adjustment_id,v_adjustment_status,v_updated_by,v_updated_at,v_event_digest)
        on conflict do nothing;
      end if;
    end loop;
    if exists (
      select 1 from public.invoice_adjustments old
      where old.tenant_id=p_tenant_id and old.invoice_id=v_invoice_id and old.archived_at is null
        and not exists (select 1 from jsonb_array_elements(v_adjustments) incoming(value) where incoming.value ->> 'id'=old.adjustment_id)
        and old.status='Issued'
    ) then
      raise exception using errcode = '55000', message = 'Issued invoice adjustments cannot be removed.';
    end if;
    update public.invoice_adjustments old set archived_at=clock_timestamp()
      where old.tenant_id=p_tenant_id and old.invoice_id=v_invoice_id and old.archived_at is null
        and old.status<>'Issued'
        and not exists (select 1 from jsonb_array_elements(v_adjustments) incoming(value) where incoming.value ->> 'id'=old.adjustment_id);
  end loop;

  if exists (
    select 1 from public.invoices old
    where old.tenant_id=p_tenant_id and old.archived_at is null
      and not exists (select 1 from jsonb_array_elements(v_invoices) incoming(value) where incoming.value ->> 'id'=old.invoice_id)
      and (
        old.status<>'Draft'
        or exists (select 1 from public.payment_allocations a where a.tenant_id=old.tenant_id and a.invoice_id=old.invoice_id)
        or exists (select 1 from public.invoice_adjustments n where n.tenant_id=old.tenant_id and n.invoice_id=old.invoice_id and n.status='Issued')
      )
  ) then
    raise exception using errcode = '55000', message = 'An issued, allocated or adjusted invoice cannot be removed from the workspace.';
  end if;
  update public.invoices old set archived_at=clock_timestamp()
    where old.tenant_id=p_tenant_id and old.archived_at is null
      and old.status='Draft'
      and not exists (select 1 from jsonb_array_elements(v_invoices) incoming(value) where incoming.value ->> 'id'=old.invoice_id);

  select count(*)::integer, count(distinct nullif(btrim(value ->> 'id'), ''))::integer
    into v_collection_count, v_line_count
  from jsonb_array_elements(v_collections) item(value);
  if v_collection_count<>v_line_count or exists (
    select 1 from jsonb_array_elements(v_collections) item(value)
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value ->> 'id'),'') is null
      or char_length(btrim(value ->> 'id'))>120
  ) then
    raise exception using errcode = '23505', message = 'Collection IDs must be present and unique.';
  end if;
  if (select count(*) from public.payments where tenant_id=p_tenant_id) <> v_collection_count then
    raise exception using errcode = '23514', message = 'The collection workspace and immutable payment ledger do not reconcile.';
  end if;
  for v_collection in select value from jsonb_array_elements(v_collections)
  loop
    v_payment_id := btrim(v_collection ->> 'id');
    select status,client_id,created_at,updated_at,updated_by into v_payment_status,v_client_id,v_created_at,v_updated_at,v_updated_by
      from public.payments where tenant_id=p_tenant_id and payment_id=v_payment_id for share;
    if not found then raise exception using errcode = '23503', message = 'A collection follow-up has no normalized tenant payment.'; end if;
    v_owner_id := coalesce(nullif(btrim(v_collection ->> 'followUpOwnerId'),''),nullif(btrim(v_collection ->> 'ownerId'),''));
    v_owner_name := nullif(btrim(v_collection ->> 'followUpOwner'),'');
    v_follow_up_date := case when nullif(v_collection ->> 'followUpDate','') is null then null else substring(v_collection ->> 'followUpDate' from 1 for 10)::date end;
    v_follow_up_note := nullif(v_collection ->> 'followUpNote','');
    v_outcome := nullif(v_collection ->> 'followUpOutcome','');
    v_next_follow_up_at := case when nullif(v_collection ->> 'nextFollowUpAt','') is null then null else (v_collection ->> 'nextFollowUpAt')::timestamptz end;
    v_collection_status := case when v_payment_status='Voided' then 'Voided'
      when v_collection ->> 'status' in ('Pending','Partial','Collected','Overdue') then v_collection ->> 'status'
      else 'Collected' end;
    v_updated_at := coalesce(nullif(v_collection ->> 'updatedAt','')::timestamptz,v_updated_at,p_workspace_updated_at);
    v_updated_by := coalesce(nullif(btrim(v_collection ->> 'updatedBy'),''),v_updated_by);
    v_digest := md5(v_collection::text);
    select * into v_existing_followup from public.collection_followups
      where tenant_id=p_tenant_id and payment_id=v_payment_id for update;
    v_found := found;
    insert into public.collection_followups as current_followup(
      tenant_id,payment_id,client_id,owner_id,owner_name_snapshot,follow_up_date,follow_up_note,outcome,
      collection_status,next_follow_up_at,source_digest,created_at,updated_at,updated_by,archived_at
    ) values (
      p_tenant_id,v_payment_id,v_client_id,v_owner_id,v_owner_name,v_follow_up_date,v_follow_up_note,v_outcome,
      v_collection_status,v_next_follow_up_at,v_digest,v_created_at,v_updated_at,v_updated_by,null
    )
    on conflict(tenant_id,payment_id) do update set
      client_id=excluded.client_id,owner_id=excluded.owner_id,owner_name_snapshot=excluded.owner_name_snapshot,
      follow_up_date=excluded.follow_up_date,follow_up_note=excluded.follow_up_note,outcome=excluded.outcome,
      collection_status=excluded.collection_status,next_follow_up_at=excluded.next_follow_up_at,
      source_digest=excluded.source_digest,updated_at=excluded.updated_at,updated_by=excluded.updated_by,archived_at=null
    where current_followup.source_digest is distinct from excluded.source_digest or current_followup.archived_at is not null;
    if not v_found or v_existing_followup.source_digest is distinct from v_digest then
      v_event_id := md5(p_tenant_id::text || ':' || v_payment_id || ':' || v_digest)::uuid;
      v_changed_fields := case when v_found then array_remove(array[
        case when v_existing_followup.owner_id is distinct from v_owner_id then 'ownerId' end,
        case when v_existing_followup.owner_name_snapshot is distinct from v_owner_name then 'ownerName' end,
        case when v_existing_followup.follow_up_date is distinct from v_follow_up_date then 'followUpDate' end,
        case when v_existing_followup.follow_up_note is distinct from v_follow_up_note then 'followUpNote' end,
        case when v_existing_followup.outcome is distinct from v_outcome then 'outcome' end,
        case when v_existing_followup.next_follow_up_at is distinct from v_next_follow_up_at then 'nextFollowUpAt' end,
        case when v_existing_followup.collection_status is distinct from v_collection_status then 'status' end
      ],null) else array['created']::text[] end;
      insert into public.collection_followup_events(
        tenant_id,event_id,payment_id,action,actor_id,changed_fields,occurred_at,source_digest
      ) values (
        p_tenant_id,v_event_id,v_payment_id,case when v_found then 'updated' else 'created' end,
        v_updated_by,v_changed_fields,v_updated_at,v_digest
      ) on conflict(tenant_id,payment_id,source_digest) do nothing;
    end if;
  end loop;
  update public.collection_followups old set archived_at=clock_timestamp()
    where old.tenant_id=p_tenant_id and old.archived_at is null
      and not exists (select 1 from jsonb_array_elements(v_collections) incoming(value) where incoming.value ->> 'id'=old.payment_id);

  insert into public.recruitos_finance_registry_state(tenant_id,workspace_updated_at,invoice_count,collection_count,synced_at)
  values(p_tenant_id,p_workspace_updated_at,v_invoice_count,v_collection_count,clock_timestamp())
  on conflict(tenant_id) do update set
    workspace_updated_at=excluded.workspace_updated_at,invoice_count=excluded.invoice_count,
    collection_count=excluded.collection_count,synced_at=excluded.synced_at;
  return jsonb_build_object('ok',true,'invoice_count',v_invoice_count,'collection_count',v_collection_count);
end;
$function$;

create or replace function public.recruitos_workspace_finance_registry_sync_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  if new.store_key <> 'workspace' then return new; end if;
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required for finance registry synchronization.';
  end if;
  if tg_op='UPDATE'
    and new.payload #> '{workspaceData,Invoices}' is not distinct from old.payload #> '{workspaceData,Invoices}'
    and new.payload #> '{workspaceData,Collections}' is not distinct from old.payload #> '{workspaceData,Collections}' then
    update public.recruitos_finance_registry_state
    set workspace_updated_at=new.updated_at,synced_at=clock_timestamp()
    where tenant_id=new.tenant_id;
    if found then return new; end if;
  end if;
  perform public.recruitos_sync_finance_workspace_registry(new.tenant_id,new.payload,new.updated_at);
  return new;
end;
$function$;

drop trigger if exists recruitos_workspace_finance_registry_sync on public.workspace_stores;
create trigger recruitos_workspace_finance_registry_sync
after insert or update of payload on public.workspace_stores
for each row execute function public.recruitos_workspace_finance_registry_sync_trigger();

-- Backfill is atomic with the migration. Any ambiguous or unreconciled financial row aborts it.
do $backfill$
declare
  v_store record;
begin
  for v_store in
    select tenant_id,payload,updated_at from public.workspace_stores
    where store_key='workspace' order by tenant_id
  loop
    perform public.recruitos_sync_finance_workspace_registry(v_store.tenant_id,v_store.payload,v_store.updated_at);
  end loop;
end;
$backfill$;

do $foreign_key$
begin
  if not exists (select 1 from pg_catalog.pg_constraint where conname='payment_allocations_invoice_fk'
    and conrelid='public.payment_allocations'::regclass) then
    alter table public.payment_allocations add constraint payment_allocations_invoice_fk
      foreign key (tenant_id,invoice_id) references public.invoices(tenant_id,invoice_id)
      on delete restrict not valid;
  end if;
end;
$foreign_key$;
alter table public.payment_allocations validate constraint payment_allocations_invoice_fk;

create or replace function public.recruitos_reject_finance_history_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $function$
begin
  raise exception using errcode = '55000', message = 'RecruitOS finance history is append-only.';
end;
$function$;
drop trigger if exists invoice_events_append_only on public.invoice_events;
create trigger invoice_events_append_only before update or delete on public.invoice_events
for each row execute function public.recruitos_reject_finance_history_mutation();
drop trigger if exists invoice_adjustment_events_append_only on public.invoice_adjustment_events;
create trigger invoice_adjustment_events_append_only before update or delete on public.invoice_adjustment_events
for each row execute function public.recruitos_reject_finance_history_mutation();
drop trigger if exists collection_followup_events_append_only on public.collection_followup_events;
create trigger collection_followup_events_append_only before update or delete on public.collection_followup_events
for each row execute function public.recruitos_reject_finance_history_mutation();

alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.invoice_adjustments enable row level security;
alter table public.invoice_events enable row level security;
alter table public.invoice_adjustment_events enable row level security;
alter table public.collection_followups enable row level security;
alter table public.collection_followup_events enable row level security;
alter table public.recruitos_finance_registry_state enable row level security;
revoke all on table public.invoices,public.invoice_items,public.invoice_adjustments,public.invoice_events,
  public.invoice_adjustment_events,public.collection_followups,public.collection_followup_events,
  public.recruitos_finance_registry_state from public,anon,authenticated,service_role;

revoke all on function public.recruitos_finance_to_minor(text,boolean) from public,anon,authenticated,service_role;
revoke all on function public.recruitos_reject_finance_history_mutation() from public,anon,authenticated,service_role;
revoke all on function public.recruitos_sync_finance_workspace_registry(uuid,jsonb,timestamptz) from public,anon,authenticated,service_role;
revoke all on function public.recruitos_workspace_finance_registry_sync_trigger() from public,anon,authenticated,service_role;

create or replace function public.recruitos_list_finance_workspace_registry(
  p_tenant_id uuid,p_view text,p_query text,p_status text,p_client_id text,p_invoice_id text,
  p_agreement_id text,p_candidate_id text,p_owner_id text,p_owner text,p_date_from date,p_date_to date,
  p_follow_up_from date,p_follow_up_to date,p_limit integer,p_offset integer
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_workspace_updated_at timestamptz;
  v_state_updated_at timestamptz;
  v_total bigint;
  v_rows jsonb;
begin
  if coalesce(auth.role(),'')<>'service_role' then
    raise exception using errcode='42501',message='RecruitOS finance registry RPC is service-role only.';
  end if;
  if p_tenant_id is null or p_view is null or p_view not in ('invoices','collections')
    or coalesce(char_length(btrim(p_query)),0)>120
    or coalesce(char_length(p_client_id),0)>128 or coalesce(char_length(p_invoice_id),0)>128
    or coalesce(char_length(p_agreement_id),0)>128 or coalesce(char_length(p_candidate_id),0)>128
    or coalesce(char_length(p_owner_id),0)>128 or coalesce(char_length(p_owner),0)>128
    or (p_date_from is not null and p_date_to is not null and p_date_from>p_date_to)
    or (p_follow_up_from is not null and p_follow_up_to is not null and p_follow_up_from>p_follow_up_to)
    or (p_view='invoices' and p_status is not null and p_status not in ('Draft','Pending Approval','Approved','Sent','Partially Paid','Overdue','Paid','Credited'))
    or (p_view='collections' and p_status is not null and p_status not in ('Pending','Partial','Collected','Overdue','Voided'))
    or (p_view='invoices' and (p_owner_id is not null or p_owner is not null or p_follow_up_from is not null or p_follow_up_to is not null))
    or (p_view='collections' and (p_agreement_id is not null or p_candidate_id is not null))
    or p_limit is null or p_limit<1 or p_limit>50 or p_offset is null or p_offset<0 or p_offset>500000 then
    raise exception using errcode='22023',message='Invalid finance registry query.';
  end if;
  perform 1 from public.agencies where id=p_tenant_id for share;
  if not found then raise exception using errcode='P0002',message='Workspace not found.'; end if;
  select updated_at into v_workspace_updated_at from public.workspace_stores
  where tenant_id=p_tenant_id and store_key='workspace' for share;
  if not found then
    return jsonb_build_object('projection_ready',false,'rows','[]'::jsonb,'total',0);
  end if;
  select workspace_updated_at into v_state_updated_at from public.recruitos_finance_registry_state
  where tenant_id=p_tenant_id for share;
  if not found or v_workspace_updated_at is distinct from v_state_updated_at then
    return jsonb_build_object('projection_ready',false,'rows','[]'::jsonb,'total',0);
  end if;

  if p_view='invoices' then
    with filtered as materialized (
      select i.*,
        coalesce((select sum(case when n.kind='Debit' then n.amount_minor else -n.amount_minor end)
          from public.invoice_adjustments n where n.tenant_id=i.tenant_id and n.invoice_id=i.invoice_id
            and n.status='Issued' and n.archived_at is null),0)::bigint as adjustment_minor,
        coalesce((select sum(a.amount_minor) from public.payment_allocations a
          join public.payments p on p.tenant_id=a.tenant_id and p.payment_id=a.payment_id and p.status='Recorded'
          where a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id),0)::bigint as allocated_minor
      from public.invoices i
      where i.tenant_id=p_tenant_id and i.archived_at is null
        and (p_status is null or i.status=p_status)
        and (p_client_id is null or i.client_id=p_client_id)
        and (p_invoice_id is null or i.invoice_id=p_invoice_id or i.invoice_number=p_invoice_id)
        and (p_agreement_id is null or i.agreement_id=p_agreement_id)
        and (p_candidate_id is null or exists(select 1 from public.invoice_items li
          where li.tenant_id=i.tenant_id and li.invoice_id=i.invoice_id and li.candidate_id=p_candidate_id and li.archived_at is null))
        and (p_date_from is null or i.issue_date>=p_date_from)
        and (p_date_to is null or i.issue_date<=p_date_to)
        and (coalesce(btrim(p_query),'')='' or
          to_tsvector('simple'::regconfig,concat_ws(' ',i.invoice_number,i.invoice_id,i.client_id,i.client_name_snapshot,i.agreement_id))
            @@ plainto_tsquery('simple'::regconfig,btrim(p_query))
          or exists(select 1 from public.invoice_items li where li.tenant_id=i.tenant_id and li.invoice_id=i.invoice_id
            and li.archived_at is null and to_tsvector('simple'::regconfig,concat_ws(' ',li.candidate_id,li.description))
              @@ plainto_tsquery('simple'::regconfig,btrim(p_query))))
    ), page as (
      select *,greatest(0,total_minor+adjustment_minor-allocated_minor)::bigint as balance_minor,
        (select count(*)::integer from public.invoice_items li where li.tenant_id=f.tenant_id and li.invoice_id=f.invoice_id and li.archived_at is null) as line_count,
        (select count(*)::integer from public.invoice_adjustments n where n.tenant_id=f.tenant_id and n.invoice_id=f.invoice_id and n.archived_at is null) as adjustment_count
      from filtered f order by issue_date desc nulls last,updated_at desc,invoice_id asc
      limit p_limit offset p_offset
    ), totals as (select count(*)::bigint as total from filtered)
    select totals.total,coalesce(jsonb_agg(jsonb_build_object(
      'id',page.invoice_id,'invoice',page.invoice_number,'clientId',page.client_id,
      'agreementId',page.agreement_id,'issued',page.issue_date::text,'dueDate',page.due_date::text,'currency',page.currency,
      'subtotal',round(page.subtotal_minor::numeric/100,2),'tax',round(page.tax_minor::numeric/100,2),
      'tds',round(page.tds_minor::numeric/100,2),'amount',round(page.total_minor::numeric/100,2),
      'total',round(page.total_minor::numeric/100,2),'balance',round(page.balance_minor::numeric/100,2),
      'creditBalance',round(greatest(0,-(page.total_minor+page.adjustment_minor))::numeric/100,2),
      'status',page.status,'lineItemCount',page.line_count,'adjustmentCount',page.adjustment_count,
      'candidateIds',coalesce((select jsonb_agg(li.candidate_id order by li.candidate_id) from public.invoice_items li
        where li.tenant_id=page.tenant_id and li.invoice_id=page.invoice_id and li.archived_at is null),'[]'::jsonb),
      'createdAt',page.created_at,'updatedAt',page.updated_at
    ) order by page.issue_date desc nulls last,page.updated_at desc,page.invoice_id asc)
      filter(where page.invoice_id is not null),'[]'::jsonb)
    into v_total,v_rows from totals left join page on true group by totals.total;
  else
    with filtered as materialized (
      select p.*,
        f.owner_id,f.owner_name_snapshot,f.follow_up_date,f.follow_up_note,f.outcome,f.next_follow_up_at,
        coalesce(f.collection_status,case when p.status='Voided' then 'Voided' else 'Collected' end) as public_status,
        (select count(*)::integer from public.payment_allocations a where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id) as allocation_count,
        (select min(i.due_date) from public.payment_allocations a join public.invoices i
          on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
          where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id and i.archived_at is null) as invoice_due_date
      from public.payments p
      left join public.collection_followups f on f.tenant_id=p.tenant_id and f.payment_id=p.payment_id and f.archived_at is null
      where p.tenant_id=p_tenant_id
        and (p_status is null or coalesce(f.collection_status,case when p.status='Voided' then 'Voided' else 'Collected' end)=p_status)
        and (p_client_id is null or p.client_id=p_client_id)
        and (p_invoice_id is null or exists(select 1 from public.payment_allocations a
          join public.invoices i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
          where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id
            and (a.invoice_id=p_invoice_id or i.invoice_number=p_invoice_id)))
        and (p_owner_id is null or f.owner_id=p_owner_id)
        and (p_owner is null or lower(coalesce(f.owner_name_snapshot,''))=lower(p_owner))
        and (p_date_from is null or coalesce((select min(i.due_date) from public.payment_allocations a
          join public.invoices i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
          where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id),p.received_on)>=p_date_from)
        and (p_date_to is null or coalesce((select min(i.due_date) from public.payment_allocations a
          join public.invoices i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
          where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id),p.received_on)<=p_date_to)
        and (p_follow_up_from is null or f.follow_up_date>=p_follow_up_from)
        and (p_follow_up_to is null or f.follow_up_date<=p_follow_up_to)
        and (coalesce(btrim(p_query),'')='' or
          to_tsvector('simple'::regconfig,concat_ws(' ',p.payment_id,p.payment_reference,p.client_id,p.payment_method))
            @@ plainto_tsquery('simple'::regconfig,btrim(p_query))
          or exists(select 1 from public.payment_allocations a join public.invoices i
            on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
            where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id
              and to_tsvector('simple'::regconfig,i.invoice_number) @@ plainto_tsquery('simple'::regconfig,btrim(p_query))))
    ), page as (
      select * from filtered order by follow_up_date asc nulls last,invoice_due_date asc nulls last,
        received_on desc,updated_at desc,payment_id asc limit p_limit offset p_offset
    ), totals as (select count(*)::bigint as total from filtered)
    select totals.total,coalesce(jsonb_agg(jsonb_build_object(
      'id',page.payment_id,'invoiceId',case when page.allocation_count=1 then (select a.invoice_id from public.payment_allocations a
        where a.tenant_id=page.tenant_id and a.payment_id=page.payment_id limit 1) else null end,
      'invoice',case when page.allocation_count=1 then (select i.invoice_number from public.payment_allocations a
        join public.invoices i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
        where a.tenant_id=page.tenant_id and a.payment_id=page.payment_id limit 1) else null end,
      'clientId',page.client_id,'paymentReference',page.payment_reference,
      'received',round(page.amount_minor::numeric/100,2),'currency',page.currency,'paymentMethod',page.payment_method,
      'status',page.public_status,'receivedAt',page.received_on::text,'dueDate',page.invoice_due_date::text,
      'followUpOwnerId',page.owner_id,'followUpDate',page.follow_up_date::text,
      'createdAt',page.created_at,'updatedAt',page.updated_at
    ) order by page.follow_up_date asc nulls last,page.invoice_due_date asc nulls last,page.received_on desc,page.updated_at desc,page.payment_id asc)
      filter(where page.payment_id is not null),'[]'::jsonb)
    into v_total,v_rows from totals left join page on true group by totals.total;
  end if;
  return jsonb_build_object('projection_ready',true,'rows',coalesce(v_rows,'[]'::jsonb),'total',coalesce(v_total,0));
end;
$function$;

create or replace function public.recruitos_get_finance_workspace_record(p_tenant_id uuid,p_view text,p_record_id text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_workspace_updated_at timestamptz;
  v_state_updated_at timestamptz;
  v_record jsonb;
  v_invoice public.invoices%rowtype;
  v_payment public.payments%rowtype;
  v_adjustment_minor bigint;
  v_allocated_minor bigint;
  v_credit_balance_minor bigint;
  v_line_count integer;
  v_adjustment_count integer;
  v_allocation_count integer;
  v_followup public.collection_followups%rowtype;
begin
  if coalesce(auth.role(),'')<>'service_role' then
    raise exception using errcode='42501',message='RecruitOS finance detail RPC is service-role only.';
  end if;
  if p_tenant_id is null or p_view is null or p_view not in ('invoices','collections') or p_record_id is null
    or char_length(p_record_id) not between 1 and 128 or p_record_id<>btrim(p_record_id)
    or p_record_id ~ '[[:cntrl:]]' or position('/' in p_record_id)>0 or position(chr(92) in p_record_id)>0 then
    raise exception using errcode='22023',message='Finance detail query is invalid.';
  end if;
  perform 1 from public.agencies where id=p_tenant_id for share;
  if not found then raise exception using errcode='P0002',message='Finance detail tenant does not exist.'; end if;
  select updated_at into v_workspace_updated_at from public.workspace_stores
  where tenant_id=p_tenant_id and store_key='workspace' for share;
  if not found then return jsonb_build_object('projection_ready',false,'record',null); end if;
  select workspace_updated_at into v_state_updated_at from public.recruitos_finance_registry_state
  where tenant_id=p_tenant_id for share;
  if not found or v_workspace_updated_at is distinct from v_state_updated_at then
    return jsonb_build_object('projection_ready',false,'record',null);
  end if;
  if p_view='invoices' then
    select * into v_invoice from public.invoices where tenant_id=p_tenant_id and invoice_id=p_record_id and archived_at is null;
    if not found then return jsonb_build_object('projection_ready',true,'record',null); end if;
    select coalesce(sum(case when kind='Debit' then amount_minor else -amount_minor end),0)::bigint
      into v_adjustment_minor from public.invoice_adjustments
      where tenant_id=p_tenant_id and invoice_id=p_record_id and status='Issued' and archived_at is null;
    v_credit_balance_minor := greatest(0,-(v_invoice.total_minor+v_adjustment_minor));
    select coalesce(sum(a.amount_minor),0)::bigint into v_allocated_minor
      from public.payment_allocations a join public.payments p on p.tenant_id=a.tenant_id and p.payment_id=a.payment_id
      where a.tenant_id=p_tenant_id and a.invoice_id=p_record_id and p.status='Recorded';
    select count(*)::integer into v_line_count from public.invoice_items where tenant_id=p_tenant_id and invoice_id=p_record_id and archived_at is null;
    select count(*)::integer into v_adjustment_count from public.invoice_adjustments where tenant_id=p_tenant_id and invoice_id=p_record_id and archived_at is null;
    v_record:=jsonb_build_object(
      'id',v_invoice.invoice_id,'invoice',v_invoice.invoice_number,'clientId',v_invoice.client_id,'agreementId',v_invoice.agreement_id,
      'issued',v_invoice.issue_date::text,'dueDate',v_invoice.due_date::text,'currency',v_invoice.currency,
      'subtotal',round(v_invoice.subtotal_minor::numeric/100,2),'tax',round(v_invoice.tax_minor::numeric/100,2),
      'tds',round(v_invoice.tds_minor::numeric/100,2),'total',round(v_invoice.total_minor::numeric/100,2),
      'balance',round(greatest(0,v_invoice.total_minor+v_adjustment_minor-v_allocated_minor)::numeric/100,2),
      'creditBalance',round(v_credit_balance_minor::numeric/100,2),
      'status',v_invoice.status,'lineItemCount',v_line_count,'adjustmentCount',v_adjustment_count,
      'createdAt',v_invoice.created_at,'updatedAt',v_invoice.updated_at
    );
  else
    select * into v_payment from public.payments where tenant_id=p_tenant_id and payment_id=p_record_id;
    if not found then return jsonb_build_object('projection_ready',true,'record',null); end if;
    select count(*)::integer into v_allocation_count from public.payment_allocations where tenant_id=p_tenant_id and payment_id=p_record_id;
    select * into v_followup from public.collection_followups where tenant_id=p_tenant_id and payment_id=p_record_id and archived_at is null;
    v_record:=jsonb_build_object(
      'id',v_payment.payment_id,
      'invoiceId',case when v_allocation_count=1 then (select invoice_id from public.payment_allocations where tenant_id=p_tenant_id and payment_id=p_record_id limit 1) else null end,
      'clientId',v_payment.client_id,'paymentReference',v_payment.payment_reference,
      'received',round(v_payment.amount_minor::numeric/100,2),'currency',v_payment.currency,'paymentMethod',v_payment.payment_method,
      'status',case when v_payment.status='Voided' then 'Voided' else coalesce(v_followup.collection_status,'Collected') end,
      'receivedAt',v_payment.received_on::text,'followUpOwnerId',v_followup.owner_id,'followUpDate',v_followup.follow_up_date::text,
      'createdAt',v_payment.created_at,'updatedAt',v_payment.updated_at
    );
  end if;
  return jsonb_build_object('projection_ready',true,'record',v_record);
end;
$function$;

revoke all on function public.recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer)
  to service_role;
revoke all on function public.recruitos_get_finance_workspace_record(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.recruitos_get_finance_workspace_record(uuid,text,text) to service_role;

comment on table public.invoices is 'Tenant-scoped invoice parent records with immutable issued commercial/tax facts; balance is derived from issued adjustments and active payment allocations.';
comment on table public.invoice_items is 'Tenant-scoped invoice fee lines; issued invoice lines cannot be changed or removed.';
comment on table public.invoice_adjustments is 'Tenant-scoped credit/debit notes with monotonic Draft → Pending Approval → Approved → Issued lifecycle.';
comment on table public.invoice_events is 'Append-only invoice create/update history with changed-field metadata only.';
comment on table public.invoice_adjustment_events is 'Append-only credit/debit approval and issue history.';
comment on table public.collection_followups is 'Tenant-scoped follow-up metadata for normalized payment receipts; payment amounts remain in the immutable payment ledger.';
comment on table public.collection_followup_events is 'Append-only collection follow-up change history.';
comment on function public.recruitos_sync_finance_workspace_registry(uuid,jsonb,timestamptz) is 'Service-role workspace compatibility projection into normalized invoice, adjustment and collection follow-up tables; runs in the workspace write transaction.';
comment on function public.recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer) is 'Tenant-scoped paginated finance read from normalized invoices, invoice items, adjustments, payments and collection follow-ups.';
comment on function public.recruitos_get_finance_workspace_record(uuid,text,text) is 'Returns one exact tenant-scoped normalized invoice or payment/collection detail projection.';
