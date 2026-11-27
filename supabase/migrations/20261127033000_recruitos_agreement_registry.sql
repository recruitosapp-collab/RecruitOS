-- Tenant-scoped relational agreement registry and immutable terms history.
-- Apply after the client CRM and payment-ledger migrations in a disposable DB.
-- Workspace JSON remains the compatibility read model until a separate read cutover.

do $$
begin
  if to_regclass('public.agencies') is null
     or to_regclass('public.workspace_stores') is null
     or to_regclass('public.clients') is null
     or to_regprocedure('public.recruitos_record_client_registry(uuid,jsonb,jsonb,text)') is null then
    raise exception 'Apply the tenant workspace, payment allocation and client registry migrations before the agreement registry.';
  end if;
end;
$$;

create table if not exists public.agreements (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  agreement_id text not null check (char_length(trim(agreement_id)) between 1 and 120),
  agreement_code text check (agreement_code is null or char_length(trim(agreement_code)) between 1 and 120),
  client_id text not null,
  agreement_name text not null check (char_length(trim(agreement_name)) between 1 and 200),
  agreement_type text not null check (agreement_type in ('MSA', 'NDA', 'SOW', 'Retainer', 'Contingency', 'Contract Staffing', 'Other')),
  status text not null check (status in ('Draft', 'Pending', 'Active', 'Expired')),
  currency char(3) not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  fee_model text not null check (fee_model in ('Contingency percentage', 'Fixed fee per placement', 'Retained search', 'Contract staffing', 'Custom')),
  fee_rate_basis_points integer not null default 0 check (fee_rate_basis_points between 0 and 10000),
  fixed_fee_minor bigint not null default 0 check (fixed_fee_minor >= 0),
  retainer_amount_minor bigint not null default 0 check (retainer_amount_minor >= 0),
  shortlist_amount_minor bigint not null default 0 check (shortlist_amount_minor >= 0),
  completion_amount_minor bigint not null default 0 check (completion_amount_minor >= 0),
  staffing_rate_minor bigint not null default 0 check (staffing_rate_minor >= 0),
  staffing_unit text not null default '' check (staffing_unit in ('', 'Days', 'Hours', 'Months')),
  payment_terms text not null default '' check (char_length(payment_terms) <= 500),
  replacement_days integer not null default 0 check (replacement_days between 0 and 3650),
  notice_period text not null default '' check (char_length(notice_period) <= 120),
  effective_date date,
  expiry_date date,
  annual_value_minor bigint not null default 0 check (annual_value_minor >= 0),
  client_name_snapshot text not null default '' check (char_length(client_name_snapshot) <= 200),
  client_address_snapshot text not null default '' check (char_length(client_address_snapshot) <= 1000),
  client_gstin_snapshot text not null default '' check (char_length(client_gstin_snapshot) <= 32),
  current_version integer not null default 1 check (current_version >= 1),
  approved_at timestamptz,
  approved_by text,
  created_at timestamptz not null,
  created_by text not null check (char_length(trim(created_by)) between 1 and 120),
  updated_at timestamptz not null,
  updated_by text not null check (char_length(trim(updated_by)) between 1 and 120),
  source_snapshot jsonb not null check (jsonb_typeof(source_snapshot) = 'object'),
  primary key (tenant_id, agreement_id),
  unique (tenant_id, agreement_code),
  foreign key (tenant_id, client_id) references public.clients (tenant_id, client_id) on delete restrict,
  check (expiry_date is null or effective_date is null or expiry_date >= effective_date),
  check (updated_at >= created_at),
  check (status <> 'Active' or (approved_at is not null and nullif(trim(approved_by), '') is not null))
);

create table if not exists public.agreement_versions (
  tenant_id uuid not null,
  agreement_id text not null,
  version_no integer not null check (version_no > 0),
  status text not null check (status in ('Draft', 'Pending', 'Active', 'Expired')),
  document_asset_id text,
  terms_snapshot jsonb not null check (jsonb_typeof(terms_snapshot) = 'object'),
  created_at timestamptz not null,
  created_by text not null check (char_length(trim(created_by)) between 1 and 120),
  source_snapshot jsonb not null check (jsonb_typeof(source_snapshot) = 'object'),
  primary key (tenant_id, agreement_id, version_no),
  foreign key (tenant_id, agreement_id) references public.agreements (tenant_id, agreement_id) on delete restrict
);

create table if not exists public.agreement_events (
  tenant_id uuid not null,
  agreement_id text not null,
  event_id uuid not null,
  event_type text not null check (char_length(trim(event_type)) between 1 and 80),
  from_status text not null default '',
  to_status text not null default '',
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 120),
  occurred_at timestamptz not null,
  changed_fields text[] not null default '{}',
  event_snapshot jsonb not null check (jsonb_typeof(event_snapshot) = 'object'),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, agreement_id) references public.agreements (tenant_id, agreement_id) on delete restrict
);

create index if not exists agreements_tenant_client_status_idx
  on public.agreements (tenant_id, client_id, status, effective_date desc);
create index if not exists agreements_tenant_expiry_idx
  on public.agreements (tenant_id, expiry_date) where status = 'Active' and expiry_date is not null;
create index if not exists agreement_versions_tenant_history_idx
  on public.agreement_versions (tenant_id, agreement_id, version_no desc);
create index if not exists agreement_events_tenant_history_idx
  on public.agreement_events (tenant_id, agreement_id, occurred_at desc);

alter table public.agreements enable row level security;
alter table public.agreement_versions enable row level security;
alter table public.agreement_events enable row level security;

revoke all on table public.agreements from public, anon, authenticated, service_role;
revoke all on table public.agreement_versions from public, anon, authenticated, service_role;
revoke all on table public.agreement_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_agreement_minor_units(p_value text)
returns bigint
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  v_amount numeric;
begin
  if nullif(trim(p_value), '') is null then
    return 0;
  end if;
  v_amount := p_value::numeric;
  if v_amount < 0 or v_amount > 1000000000000 or v_amount * 100 <> round(v_amount * 100) then
    raise exception using errcode = '22023', message = 'Agreement money must be non-negative, bounded and limited to two decimal places.';
  end if;
  return round(v_amount * 100)::bigint;
end;
$$;

create or replace function public.recruitos_guard_agreement_row()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_terms_changed boolean;
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '55000', message = 'Agreement records cannot be deleted; preserve signed history and mark the agreement Expired.';
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'Draft' then
      raise exception using errcode = '23514', message = 'New agreements must start in Draft.';
    end if;
    return new;
  end if;

  if row(old.tenant_id, old.agreement_id, old.agreement_code, old.client_id, old.created_at, old.created_by)
     is distinct from
     row(new.tenant_id, new.agreement_id, new.agreement_code, new.client_id, new.created_at, new.created_by) then
    raise exception using errcode = '55000', message = 'Agreement identity, client mapping, code and creation attribution are immutable.';
  end if;
  if new.updated_at < old.updated_at or nullif(trim(new.updated_by), '') is null then
    raise exception using errcode = '23514', message = 'Agreement updates require a monotonic server timestamp and actor.';
  end if;
  if new.current_version < old.current_version then
    raise exception using errcode = '55000', message = 'Agreement version numbers cannot move backwards.';
  end if;

  v_terms_changed := row(
    old.agreement_name, old.agreement_type, old.currency, old.fee_model, old.fee_rate_basis_points,
    old.fixed_fee_minor, old.retainer_amount_minor, old.shortlist_amount_minor, old.completion_amount_minor,
    old.staffing_rate_minor, old.staffing_unit, old.payment_terms, old.replacement_days, old.notice_period,
    old.effective_date, old.expiry_date, old.annual_value_minor, old.client_name_snapshot,
    old.client_address_snapshot, old.client_gstin_snapshot
  ) is distinct from row(
    new.agreement_name, new.agreement_type, new.currency, new.fee_model, new.fee_rate_basis_points,
    new.fixed_fee_minor, new.retainer_amount_minor, new.shortlist_amount_minor, new.completion_amount_minor,
    new.staffing_rate_minor, new.staffing_unit, new.payment_terms, new.replacement_days, new.notice_period,
    new.effective_date, new.expiry_date, new.annual_value_minor, new.client_name_snapshot,
    new.client_address_snapshot, new.client_gstin_snapshot
  );

  if old.status = 'Active' and v_terms_changed and new.status <> 'Pending' then
    raise exception using errcode = '55000', message = 'Revised active agreement terms must return to Pending approval.';
  end if;
  if old.status = 'Active' and new.status = 'Pending' and not v_terms_changed then
    raise exception using errcode = '55000', message = 'An active agreement can return to Pending only when a new terms version is created.';
  end if;
  if old.status = 'Pending' and new.status = 'Active'
     and (new.approved_at is null or nullif(trim(new.approved_by), '') is null) then
    raise exception using errcode = '23514', message = 'Agreement activation requires server-recorded approval.';
  end if;
  if old.status = 'Expired' and v_terms_changed then
    raise exception using errcode = '55000', message = 'Expired agreement terms are immutable; create a new agreement for renewal.';
  end if;
  if old.status = 'Draft' and new.status not in ('Draft', 'Pending') then
    raise exception using errcode = '55000', message = 'A draft agreement must be submitted before approval or expiry.';
  end if;
  if old.status = 'Pending' and new.status not in ('Pending', 'Active') then
    raise exception using errcode = '55000', message = 'A pending agreement can only remain pending or be approved.';
  end if;
  if old.status = 'Expired' and new.status <> 'Expired' then
    raise exception using errcode = '55000', message = 'Expired agreements cannot be reopened; create a new agreement version.';
  end if;
  return new;
end;
$$;

create or replace function public.recruitos_reject_agreement_history_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  raise exception using errcode = '55000', message = 'Agreement version and event history is append-only.';
end;
$$;

drop trigger if exists agreements_guard_row on public.agreements;
create trigger agreements_guard_row
before insert or update or delete on public.agreements
for each row execute function public.recruitos_guard_agreement_row();

drop trigger if exists agreement_versions_append_only on public.agreement_versions;
create trigger agreement_versions_append_only
before update or delete on public.agreement_versions
for each row execute function public.recruitos_reject_agreement_history_mutation();

drop trigger if exists agreement_events_append_only on public.agreement_events;
create trigger agreement_events_append_only
before update or delete on public.agreement_events
for each row execute function public.recruitos_reject_agreement_history_mutation();

create or replace function public.recruitos_record_agreement_registry(
  p_tenant_id uuid,
  p_expected_workspace jsonb,
  p_next_workspace jsonb,
  p_actor_id text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_client_result jsonb;
  v_agreements jsonb;
  v_agreement jsonb;
  v_versions jsonb;
  v_history jsonb;
  v_version jsonb;
  v_event jsonb;
  v_agreement_id text;
  v_agreement_code text;
  v_client_id text;
  v_name text;
  v_type text;
  v_status text;
  v_fee_model text;
  v_currency text;
  v_fee_rate integer;
  v_fixed_fee bigint;
  v_retainer bigint;
  v_shortlist bigint;
  v_completion bigint;
  v_staffing_rate bigint;
  v_staffing_unit text;
  v_payment_terms text;
  v_replacement_days integer;
  v_notice_period text;
  v_effective_date date;
  v_expiry_date date;
  v_value bigint;
  v_version_no integer;
  v_current_version integer;
  v_version_snapshot jsonb;
  v_version_actor text;
  v_version_at timestamptz;
  v_event_id uuid;
  v_event_snapshot jsonb;
  v_event_actor text;
  v_event_at timestamptz;
  v_client_name text;
  v_client_address text;
  v_client_gstin text;
  v_created_at timestamptz;
  v_created_by text;
  v_updated_at timestamptz;
  v_updated_by text;
  v_approved_at timestamptz;
  v_approved_by text;
  v_seen_ids text[] := '{}';
  v_version_count integer := 0;
  v_event_count integer := 0;
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required for agreement registry persistence.';
  end if;
  if p_tenant_id is null or nullif(trim(p_actor_id), '') is null or char_length(trim(p_actor_id)) > 120 then
    raise exception using errcode = '22023', message = 'A tenant and authenticated agreement actor are required.';
  end if;
  if jsonb_typeof(p_next_workspace) is distinct from 'object'
     or jsonb_typeof(p_next_workspace -> 'clients') is distinct from 'array'
     or jsonb_typeof(p_next_workspace -> 'workspaceData') is distinct from 'object'
     or jsonb_typeof(p_next_workspace #> '{workspaceData,Agreements}') is distinct from 'array' then
    raise exception using errcode = '22023', message = 'A workspace with client and agreement registers is required.';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception using errcode = '23503', message = 'The agreement registry tenant does not exist.';
  end if;

  -- Reuse the client/finance transaction as a nested operation. PostgreSQL
  -- keeps both projections and the workspace compare-and-swap in one transaction.
  v_client_result := public.recruitos_record_client_registry(p_tenant_id, p_expected_workspace, p_next_workspace, p_actor_id);
  if coalesce((v_client_result ->> 'ok')::boolean, false) is not true then
    raise exception using errcode = '55000', message = 'The nested client registry transaction did not confirm its atomic commit.';
  end if;

  v_agreements := p_next_workspace #> '{workspaceData,Agreements}';
  if jsonb_array_length(v_agreements) > 10000 then
    raise exception using errcode = '22023', message = 'The agreement register exceeds the supported record limit.';
  end if;
  if exists (
    select 1 from public.agreements a
    where a.tenant_id = p_tenant_id
      and not exists (
        select 1 from jsonb_array_elements(v_agreements) incoming(value)
        where nullif(trim(incoming.value ->> 'id'), '') = a.agreement_id
      )
  ) then
    raise exception using errcode = '55000', message = 'Agreement records cannot be removed; preserve their version history.';
  end if;

  for v_agreement in select value from jsonb_array_elements(v_agreements)
  loop
    if jsonb_typeof(v_agreement) is distinct from 'object' then
      raise exception using errcode = '22023', message = 'An agreement record must be an object.';
    end if;
    v_agreement_id := nullif(trim(v_agreement ->> 'id'), '');
    v_agreement_code := nullif(trim(v_agreement ->> 'recordCode'), '');
    v_client_id := nullif(trim(v_agreement ->> 'clientId'), '');
    v_name := nullif(trim(v_agreement ->> 'agreement'), '');
    v_type := nullif(trim(v_agreement ->> 'type'), '');
    v_status := coalesce(nullif(trim(v_agreement ->> 'status'), ''), 'Draft');
    v_fee_model := nullif(trim(v_agreement ->> 'feeModel'), '');
    v_currency := upper(coalesce(nullif(trim(v_agreement ->> 'currency'), ''), 'INR'));
    v_payment_terms := coalesce(v_agreement ->> 'paymentTerms', '');
    v_staffing_unit := coalesce(v_agreement ->> 'staffingUnit', '');
    v_notice_period := coalesce(v_agreement ->> 'noticePeriod', '');
    v_replacement_days := coalesce(nullif(v_agreement ->> 'replacementDays', '')::integer, 0);
    v_fee_rate := round(coalesce(nullif(v_agreement ->> 'feeRate', '')::numeric, 0) * 100)::integer;
    v_fixed_fee := public.recruitos_agreement_minor_units(v_agreement ->> 'fixedFee');
    v_retainer := public.recruitos_agreement_minor_units(v_agreement ->> 'retainerAmount');
    v_shortlist := public.recruitos_agreement_minor_units(v_agreement ->> 'shortlistAmount');
    v_completion := public.recruitos_agreement_minor_units(v_agreement ->> 'completionAmount');
    v_staffing_rate := public.recruitos_agreement_minor_units(v_agreement ->> 'staffingRate');
    v_value := public.recruitos_agreement_minor_units(v_agreement ->> 'value');
    v_effective_date := nullif(v_agreement ->> 'startDate', '')::date;
    v_expiry_date := nullif(v_agreement ->> 'endDate', '')::date;
    v_client_name := coalesce(v_agreement ->> 'client', '');
    v_client_address := coalesce(v_agreement ->> 'clientAddress', '');
    v_client_gstin := coalesce(v_agreement ->> 'clientGstin', '');
    v_created_at := coalesce(nullif(v_agreement ->> 'createdAt', '')::timestamptz, v_now);
    v_created_by := coalesce(nullif(trim(v_agreement ->> 'createdBy'), ''), 'legacy-import');
    v_updated_at := coalesce(nullif(v_agreement ->> 'updatedAt', '')::timestamptz, v_now);
    v_updated_by := coalesce(nullif(trim(v_agreement ->> 'updatedBy'), ''), trim(p_actor_id));
    v_approved_at := nullif(v_agreement ->> 'approvedAt', '')::timestamptz;
    v_approved_by := coalesce(nullif(trim(v_agreement ->> 'approvedById'), ''), nullif(trim(v_agreement ->> 'approvedBy'), ''));

    if v_agreement_id is null or char_length(v_agreement_id) > 120 or v_agreement_id = any(v_seen_ids) then
      raise exception using errcode = '23505', message = 'Agreement IDs must be present, valid and unique.';
    end if;
    v_seen_ids := array_append(v_seen_ids, v_agreement_id);
    if v_client_id is null or not exists (
      select 1 from public.clients c where c.tenant_id = p_tenant_id and c.client_id = v_client_id
    ) then
      raise exception using errcode = '23503', message = 'Every agreement must reference an existing client in the same tenant.';
    end if;
    if v_name is null or char_length(v_name) > 200
       or v_type is null or v_type not in ('MSA', 'NDA', 'SOW', 'Retainer', 'Contingency', 'Contract Staffing', 'Other')
       or v_status not in ('Draft', 'Pending', 'Active', 'Expired')
       or v_fee_model is null or v_fee_model not in ('Contingency percentage', 'Fixed fee per placement', 'Retained search', 'Contract staffing', 'Custom')
       or v_currency !~ '^[A-Z]{3}$'
       or v_fee_rate < 0 or v_fee_rate > 10000
       or v_replacement_days < 0 or v_replacement_days > 3650
       or char_length(v_payment_terms) > 500 or char_length(v_notice_period) > 120
       or char_length(v_client_name) > 200 or char_length(v_client_address) > 1000 or char_length(v_client_gstin) > 32
       or v_effective_date is not null and v_expiry_date is not null and v_expiry_date < v_effective_date then
      raise exception using errcode = '22023', message = 'Agreement terms, dates, status or commercial values are invalid.';
    end if;
    if v_fee_model = 'Contingency percentage' and v_fee_rate <= 0 then
      raise exception using errcode = '22023', message = 'Contingency agreements require a positive fee percentage.';
    end if;
    if v_fee_model = 'Fixed fee per placement' and v_fixed_fee <= 0 then
      raise exception using errcode = '22023', message = 'Fixed-fee agreements require a positive fee.';
    end if;
    if v_fee_model = 'Retained search' and v_retainer + v_shortlist + v_completion <= 0 then
      raise exception using errcode = '22023', message = 'Retained-search agreements require at least one priced milestone.';
    end if;
    if v_fee_model = 'Contract staffing' and (v_staffing_rate <= 0 or v_staffing_unit not in ('Days', 'Hours', 'Months')) then
      raise exception using errcode = '22023', message = 'Contract-staffing agreements require a positive rate and valid billing unit.';
    end if;

    v_versions := coalesce(v_agreement -> 'versions', '[]'::jsonb);
    v_history := coalesce(v_agreement -> 'approvalHistory', '[]'::jsonb);
    if jsonb_typeof(v_versions) = 'null' then v_versions := '[]'::jsonb; end if;
    if jsonb_typeof(v_history) = 'null' then v_history := '[]'::jsonb; end if;
    if jsonb_typeof(v_versions) is distinct from 'array' or jsonb_array_length(v_versions) > 1000
       or jsonb_typeof(v_history) is distinct from 'array' or jsonb_array_length(v_history) > 1000 then
      raise exception using errcode = '22023', message = 'Agreement version or approval history is invalid.';
    end if;
    select coalesce(max((item.value ->> 'version')::integer), 0) into v_current_version
    from jsonb_array_elements(v_versions) item(value);
    if v_current_version = 0 then
      v_current_version := 1;
    end if;

    insert into public.agreements (
      tenant_id, agreement_id, agreement_code, client_id, agreement_name, agreement_type, status,
      currency, fee_model, fee_rate_basis_points, fixed_fee_minor, retainer_amount_minor,
      shortlist_amount_minor, completion_amount_minor, staffing_rate_minor, staffing_unit,
      payment_terms, replacement_days, notice_period, effective_date, expiry_date, annual_value_minor,
      client_name_snapshot, client_address_snapshot, client_gstin_snapshot, current_version,
      approved_at, approved_by, created_at, created_by, updated_at, updated_by, source_snapshot
    ) values (
      p_tenant_id, v_agreement_id, v_agreement_code, v_client_id, v_name, v_type, v_status,
      v_currency, v_fee_model, v_fee_rate, v_fixed_fee, v_retainer, v_shortlist, v_completion,
      v_staffing_rate, v_staffing_unit, v_payment_terms, v_replacement_days, v_notice_period,
      v_effective_date, v_expiry_date, v_value, v_client_name, v_client_address, v_client_gstin,
      v_current_version, v_approved_at, v_approved_by, v_created_at, v_created_by, v_updated_at,
      v_updated_by, v_agreement
    )
    on conflict (tenant_id, agreement_id) do update set
      agreement_name = excluded.agreement_name,
      agreement_type = excluded.agreement_type,
      status = excluded.status,
      currency = excluded.currency,
      fee_model = excluded.fee_model,
      fee_rate_basis_points = excluded.fee_rate_basis_points,
      fixed_fee_minor = excluded.fixed_fee_minor,
      retainer_amount_minor = excluded.retainer_amount_minor,
      shortlist_amount_minor = excluded.shortlist_amount_minor,
      completion_amount_minor = excluded.completion_amount_minor,
      staffing_rate_minor = excluded.staffing_rate_minor,
      staffing_unit = excluded.staffing_unit,
      payment_terms = excluded.payment_terms,
      replacement_days = excluded.replacement_days,
      notice_period = excluded.notice_period,
      effective_date = excluded.effective_date,
      expiry_date = excluded.expiry_date,
      annual_value_minor = excluded.annual_value_minor,
      client_name_snapshot = excluded.client_name_snapshot,
      client_address_snapshot = excluded.client_address_snapshot,
      client_gstin_snapshot = excluded.client_gstin_snapshot,
      current_version = excluded.current_version,
      approved_at = excluded.approved_at,
      approved_by = excluded.approved_by,
      updated_at = excluded.updated_at,
      updated_by = excluded.updated_by,
      source_snapshot = excluded.source_snapshot;

    if jsonb_array_length(v_versions) = 0 then
      v_version_snapshot := jsonb_build_object(
        'agreement', v_name, 'client', v_client_name, 'clientId', v_client_id,
        'clientAddress', v_client_address, 'clientGstin', v_client_gstin,
        'type', v_type, 'feeModel', v_fee_model, 'feeRate', v_fee_rate::numeric / 100,
        'fixedFee', v_fixed_fee::numeric / 100, 'retainerAmount', v_retainer::numeric / 100,
        'shortlistAmount', v_shortlist::numeric / 100, 'completionAmount', v_completion::numeric / 100,
        'staffingRate', v_staffing_rate::numeric / 100, 'staffingUnit', v_staffing_unit,
        'paymentTerms', v_payment_terms, 'replacementDays', v_replacement_days,
        'noticePeriod', v_notice_period, 'startDate', coalesce(v_effective_date::text, ''), 'endDate', coalesce(v_expiry_date::text, ''),
        'value', v_value::numeric / 100, 'currency', v_currency, 'status', v_status
      );
      insert into public.agreement_versions (
        tenant_id, agreement_id, version_no, status, document_asset_id, terms_snapshot, created_at, created_by, source_snapshot
      ) values (
        p_tenant_id, v_agreement_id, 1, v_status, nullif(v_agreement ->> 'documentId', ''),
        v_version_snapshot, coalesce(nullif(v_agreement ->> 'updatedAt', '')::timestamptz, v_now),
        'legacy-import', jsonb_build_object('legacy', true)
      ) on conflict (tenant_id, agreement_id, version_no) do nothing;
      v_version_count := v_version_count + 1;
    else
      for v_version in select value from jsonb_array_elements(v_versions)
      loop
        v_version_no := nullif(v_version ->> 'version', '')::integer;
        v_version_snapshot := v_version -> 'terms';
        v_version_actor := coalesce(nullif(trim(v_version ->> 'savedById'), ''), 'legacy-import');
        v_version_at := coalesce(nullif(v_version ->> 'savedAt', '')::timestamptz, v_now);
        if v_version_no is null or v_version_no <= 0 or jsonb_typeof(v_version_snapshot) is distinct from 'object' then
          raise exception using errcode = '22023', message = 'Agreement version entries require a positive number and terms snapshot.';
        end if;
        if exists (
          select 1 from public.agreement_versions existing
          where existing.tenant_id = p_tenant_id and existing.agreement_id = v_agreement_id
            and existing.version_no = v_version_no and existing.terms_snapshot is distinct from v_version_snapshot
        ) then
          raise exception using errcode = '55000', message = 'An existing agreement version cannot be replaced with different terms.';
        end if;
        insert into public.agreement_versions (
          tenant_id, agreement_id, version_no, status, document_asset_id, terms_snapshot, created_at, created_by, source_snapshot
        ) values (
          p_tenant_id, v_agreement_id, v_version_no, coalesce(nullif(v_version -> 'terms' ->> 'status', ''), v_status),
          nullif(v_agreement ->> 'documentId', ''), v_version_snapshot, v_version_at, v_version_actor, v_version
        ) on conflict (tenant_id, agreement_id, version_no) do nothing;
        v_version_count := v_version_count + 1;
      end loop;
    end if;

    for v_event in select value from jsonb_array_elements(v_history)
    loop
      v_event_snapshot := v_event;
      v_event_actor := coalesce(nullif(trim(v_event ->> 'actorId'), ''), 'legacy-import');
      v_event_at := coalesce(nullif(v_event ->> 'at', '')::timestamptz, v_now);
      if coalesce(v_event ->> 'id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
        v_event_id := (v_event ->> 'id')::uuid;
      else
        v_event_id := md5(p_tenant_id::text || ':' || v_agreement_id || ':' || coalesce(v_event ->> 'status', '') || ':' || v_event_at::text)::uuid;
      end if;
      if coalesce(nullif(trim(v_event ->> 'status'), ''), '') = '' then
        raise exception using errcode = '22023', message = 'Agreement approval events require a status.';
      end if;
      if exists (
        select 1 from public.agreement_events existing
        where existing.tenant_id = p_tenant_id and existing.event_id = v_event_id
          and existing.event_snapshot is distinct from v_event_snapshot
      ) then
        raise exception using errcode = '55000', message = 'An existing agreement event cannot be replaced with different history.';
      end if;
      insert into public.agreement_events (
        tenant_id, agreement_id, event_id, event_type, actor_id, occurred_at, event_snapshot
      ) values (
        p_tenant_id, v_agreement_id, v_event_id, left(v_event ->> 'status', 80),
        v_event_actor, v_event_at, v_event_snapshot
      ) on conflict (tenant_id, event_id) do nothing;
      v_event_count := v_event_count + 1;
    end loop;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'agreement_count', jsonb_array_length(v_agreements),
    'version_rows_seen', v_version_count,
    'event_rows_seen', v_event_count,
    'client_registry', v_client_result
  );
end;
$$;

revoke all on function public.recruitos_agreement_minor_units(text) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_guard_agreement_row() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_reject_agreement_history_mutation() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_record_agreement_registry(uuid, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.recruitos_record_agreement_registry(uuid, jsonb, jsonb, text) to service_role;

comment on table public.agreements is
  'Tenant-scoped relational agreement write-side projection. Client linkage is enforced by a composite tenant foreign key; workspace JSON remains the compatibility read model.';
comment on table public.agreement_versions is
  'Append-only agreement terms snapshots. Every approved/revised version is retained and never overwritten.';
comment on table public.agreement_events is
  'Append-only server-attributed agreement submission, approval and expiry history.';
comment on function public.recruitos_record_agreement_registry(uuid, jsonb, jsonb, text) is
  'Service-role-only atomic agreement projection. It composes the client CRM and collection-finance transaction before projecting agreements and immutable version/event history.';
