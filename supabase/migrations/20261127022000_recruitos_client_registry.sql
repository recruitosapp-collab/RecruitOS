-- Tenant-scoped normalized Client CRM registry.
-- Workspace JSON remains the compatibility read model. This migration adds a
-- server-only relational projection and never guesses client identity by name.
-- Apply after the payment allocation ledger in a disposable non-production DB.

do $$
begin
  if to_regclass('public.agencies') is null
     or to_regclass('public.workspace_stores') is null
     or to_regclass('public.payments') is null
     or to_regprocedure('public.recruitos_record_collection_finance(uuid,jsonb,jsonb)') is null then
    raise exception 'Apply the tenant workspace and payment allocation ledger migrations before the client registry.';
  end if;
end;
$$;

create table if not exists public.clients (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  client_id text not null check (char_length(trim(client_id)) between 1 and 120),
  client_code text check (client_code is null or char_length(trim(client_code)) between 1 and 120),
  company_name text not null check (char_length(trim(company_name)) between 1 and 200),
  industry text not null default '' check (char_length(industry) <= 120),
  company_size text not null default '' check (char_length(company_size) <= 40),
  gstin text not null default '' check (char_length(gstin) <= 32),
  billing_address text not null default '' check (char_length(billing_address) <= 1000),
  owner_id text,
  owner_name_snapshot text not null default '' check (char_length(owner_name_snapshot) <= 120),
  primary_contact_name text not null default '' check (char_length(primary_contact_name) <= 120),
  primary_contact_email text not null default '' check (char_length(primary_contact_email) <= 254),
  primary_contact_phone text not null default '' check (char_length(primary_contact_phone) <= 40),
  city text not null default '' check (char_length(city) <= 120),
  status text not null check (status in ('Lead', 'Active', 'Paused', 'Inactive')),
  lead_stage text not null default '' check (lead_stage in ('', 'New', 'Contacted', 'Meeting Scheduled', 'Qualified', 'Proposal Sent', 'Requirements Shared', 'Negotiation', 'Agreement Signed', 'Converted', 'Lost')),
  source text not null default '' check (char_length(source) <= 120),
  follow_up_on date,
  notes text not null default '' check (char_length(notes) <= 5000),
  created_at timestamptz not null,
  created_by text not null check (char_length(trim(created_by)) between 1 and 120),
  updated_at timestamptz not null,
  updated_by text not null check (char_length(trim(updated_by)) between 1 and 120),
  source_snapshot jsonb not null check (jsonb_typeof(source_snapshot) = 'object'),
  primary key (tenant_id, client_id),
  unique (tenant_id, client_code),
  check (updated_at >= created_at)
);

create table if not exists public.client_contacts (
  tenant_id uuid not null,
  client_id text not null,
  contact_id text not null check (char_length(trim(contact_id)) between 1 and 120),
  name text not null check (char_length(trim(name)) between 1 and 120),
  title text not null default '' check (char_length(title) <= 120),
  email text not null default '' check (char_length(email) <= 254),
  phone text not null default '' check (char_length(phone) <= 40),
  is_primary boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null,
  created_by text not null,
  updated_at timestamptz not null,
  updated_by text not null,
  source_snapshot jsonb not null check (jsonb_typeof(source_snapshot) = 'object'),
  primary key (tenant_id, client_id, contact_id),
  foreign key (tenant_id, client_id) references public.clients (tenant_id, client_id) on delete restrict,
  check ((contact_id = 'primary') = is_primary)
);

create table if not exists public.client_activities (
  tenant_id uuid not null,
  client_id text not null,
  activity_id text not null check (char_length(trim(activity_id)) between 1 and 120),
  action text not null check (char_length(trim(action)) between 1 and 120),
  details text not null default '' check (char_length(details) <= 2000),
  occurred_at timestamptz not null,
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 120),
  source_snapshot jsonb not null check (jsonb_typeof(source_snapshot) = 'object'),
  primary key (tenant_id, client_id, activity_id),
  foreign key (tenant_id, client_id) references public.clients (tenant_id, client_id) on delete restrict
);

create table if not exists public.client_events (
  tenant_id uuid not null,
  event_id uuid not null,
  client_id text not null,
  action text not null check (action in ('created', 'updated')),
  actor_id text not null check (char_length(trim(actor_id)) between 1 and 120),
  occurred_at timestamptz not null,
  changed_fields text[] not null default '{}',
  event_snapshot jsonb not null check (jsonb_typeof(event_snapshot) = 'object'),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, client_id) references public.clients (tenant_id, client_id) on delete restrict
);

create index if not exists clients_tenant_status_idx
  on public.clients (tenant_id, status, updated_at desc, client_id);
create index if not exists clients_tenant_owner_idx
  on public.clients (tenant_id, owner_id, status);
create index if not exists clients_tenant_followup_idx
  on public.clients (tenant_id, follow_up_on) where follow_up_on is not null;
create index if not exists client_contacts_tenant_email_idx
  on public.client_contacts (tenant_id, lower(email)) where is_active and email <> '';
create index if not exists client_activities_tenant_time_idx
  on public.client_activities (tenant_id, client_id, occurred_at desc);
create index if not exists client_events_tenant_time_idx
  on public.client_events (tenant_id, client_id, occurred_at desc);

alter table public.clients enable row level security;
alter table public.client_contacts enable row level security;
alter table public.client_activities enable row level security;
alter table public.client_events enable row level security;

revoke all on table public.clients from public, anon, authenticated, service_role;
revoke all on table public.client_contacts from public, anon, authenticated, service_role;
revoke all on table public.client_activities from public, anon, authenticated, service_role;
revoke all on table public.client_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_client_registry_row()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '55000', message = 'Client records cannot be deleted; mark the relationship Inactive instead.';
  end if;
  if row(old.tenant_id, old.client_id, old.client_code, old.created_at, old.created_by)
     is distinct from
     row(new.tenant_id, new.client_id, new.client_code, new.created_at, new.created_by) then
    raise exception using errcode = '55000', message = 'Client identity, client code and creation attribution are immutable.';
  end if;
  if new.updated_at < old.updated_at or nullif(trim(new.updated_by), '') is null then
    raise exception using errcode = '23514', message = 'Client updates require a monotonic server timestamp and actor.';
  end if;
  return new;
end;
$$;

create or replace function public.recruitos_guard_client_contact()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '55000', message = 'Client contacts are retained; deactivate a contact instead of deleting it.';
  end if;
  if row(old.tenant_id, old.client_id, old.contact_id, old.is_primary, old.created_at, old.created_by)
     is distinct from
     row(new.tenant_id, new.client_id, new.contact_id, new.is_primary, new.created_at, new.created_by) then
    raise exception using errcode = '55000', message = 'Client contact identity and creation attribution are immutable.';
  end if;
  if old.contact_id <> 'primary'
     and row(old.name, old.title, old.email, old.phone) is distinct from row(new.name, new.title, new.email, new.phone) then
    raise exception using errcode = '55000', message = 'Additional client contact facts are immutable; add a new contact instead.';
  end if;
  if new.updated_at < old.updated_at or nullif(trim(new.updated_by), '') is null then
    raise exception using errcode = '23514', message = 'Client contact updates require a monotonic server timestamp and actor.';
  end if;
  return new;
end;
$$;

create or replace function public.recruitos_reject_client_history_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  raise exception using errcode = '55000', message = 'Client activity and event history are append-only.';
end;
$$;

drop trigger if exists clients_guard on public.clients;
create trigger clients_guard before update or delete on public.clients
for each row execute function public.recruitos_guard_client_registry_row();

drop trigger if exists client_contacts_guard on public.client_contacts;
create trigger client_contacts_guard before update or delete on public.client_contacts
for each row execute function public.recruitos_guard_client_contact();

drop trigger if exists client_activities_append_only on public.client_activities;
create trigger client_activities_append_only before update or delete on public.client_activities
for each row execute function public.recruitos_reject_client_history_mutation();

drop trigger if exists client_events_append_only on public.client_events;
create trigger client_events_append_only before update or delete on public.client_events
for each row execute function public.recruitos_reject_client_history_mutation();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.payments'::regclass and conname = 'payments_client_fk'
  ) then
    alter table public.payments
      add constraint payments_client_fk
      foreign key (tenant_id, client_id)
      references public.clients (tenant_id, client_id)
      on delete restrict not valid;
  end if;
end;
$$;

create or replace function public.recruitos_record_client_registry(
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
  v_current_workspace jsonb;
  v_clients jsonb;
  v_client jsonb;
  v_contact jsonb;
  v_activity jsonb;
  v_invoice jsonb;
  v_receipt jsonb;
  v_contacts jsonb;
  v_activities jsonb;
  v_client_id text;
  v_client_code text;
  v_company text;
  v_status text;
  v_lead_stage text;
  v_follow_up text;
  v_contact_id text;
  v_activity_id text;
  v_contact_name text;
  v_contact_title text;
  v_contact_email text;
  v_contact_phone text;
  v_activity_at timestamptz;
  v_activity_actor text;
  v_client_actor text;
  v_client_updated_actor text;
  v_contact_actor text;
  v_legacy_client boolean;
  v_legacy_client_changed boolean;
  v_legacy_changed_fields text[];
  v_existing_activity jsonb;
  v_old public.clients%rowtype;
  v_has_old boolean;
  v_changed_fields text[];
  v_seen_client_ids text[] := '{}';
  v_seen_contact_ids text[];
  v_seen_activity_ids text[];
  v_invoice_client_id text;
  v_payment_client_id text;
  v_finance_changed boolean := false;
  v_finance_result jsonb;
  v_store_found boolean;
  v_idempotent boolean := false;
  v_now timestamptz;
  v_created_count integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required for client registry persistence.';
  end if;
  if p_tenant_id is null or nullif(trim(p_actor_id), '') is null or char_length(trim(p_actor_id)) > 120 then
    raise exception using errcode = '22023', message = 'A tenant and authenticated actor are required.';
  end if;
  if jsonb_typeof(p_next_workspace) is distinct from 'object'
     or jsonb_typeof(p_next_workspace -> 'clients') is distinct from 'array'
     or jsonb_typeof(p_next_workspace -> 'workspaceData') is distinct from 'object' then
    raise exception using errcode = '22023', message = 'A workspace with a client register is required.';
  end if;
  if p_expected_workspace is not null and jsonb_typeof(p_expected_workspace) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'The expected workspace snapshot is invalid.';
  end if;

  v_clients := p_next_workspace -> 'clients';
  if jsonb_array_length(v_clients) > 10000 then
    raise exception using errcode = '22023', message = 'The client register exceeds the supported record limit.';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception using errcode = '23503', message = 'The client registry tenant does not exist.';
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
      raise exception using errcode = '40001', message = 'The workspace changed before client CRM could be committed.';
    end if;
  elsif p_expected_workspace is not null then
    raise exception using errcode = '40001', message = 'The workspace was removed before client CRM could be committed.';
  end if;

  if exists (
    select 1 from public.clients c
    where c.tenant_id = p_tenant_id
      and not exists (
        select 1 from jsonb_array_elements(v_clients) incoming(value)
        where nullif(trim(incoming.value ->> 'id'), '') = c.client_id
      )
  ) then
    raise exception using errcode = '55000', message = 'Client records cannot be removed from the workspace; mark them Inactive instead.';
  end if;

  for v_client in select value from jsonb_array_elements(v_clients)
  loop
    if jsonb_typeof(v_client) is distinct from 'object' then
      raise exception using errcode = '22023', message = 'A client record must be an object.';
    end if;
    v_client_id := nullif(trim(v_client ->> 'id'), '');
    v_client_code := nullif(trim(v_client ->> 'recordCode'), '');
    v_company := nullif(trim(v_client ->> 'company'), '');
    v_status := nullif(trim(v_client ->> 'status'), '');
    v_lead_stage := coalesce(nullif(trim(v_client ->> 'leadStage'), ''), '');
    v_follow_up := nullif(trim(v_client ->> 'followUp'), '');
    v_contacts := coalesce(v_client -> 'contacts', '[]'::jsonb);
    v_activities := coalesce(v_client -> 'activities', '[]'::jsonb);
    v_seen_contact_ids := '{}';
    v_seen_activity_ids := '{}';

    if v_client_id is null or char_length(v_client_id) > 120 or v_client_id = any(v_seen_client_ids) then
      raise exception using errcode = '23505', message = 'Client IDs must be present, valid and unique.';
    end if;
    v_seen_client_ids := array_append(v_seen_client_ids, v_client_id);
    if v_company is null or char_length(v_company) > 200 then
      raise exception using errcode = '22023', message = 'Client company name is required and must not exceed 200 characters.';
    end if;
    if v_status not in ('Lead', 'Active', 'Paused', 'Inactive') then
      raise exception using errcode = '22023', message = 'Client status is invalid.';
    end if;
    if v_lead_stage not in ('', 'New', 'Contacted', 'Meeting Scheduled', 'Qualified', 'Proposal Sent', 'Requirements Shared', 'Negotiation', 'Agreement Signed', 'Converted', 'Lost') then
      raise exception using errcode = '22023', message = 'Client lead stage is invalid.';
    end if;
    if v_follow_up is not null and v_follow_up !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception using errcode = '22023', message = 'Client follow-up date is invalid.';
    end if;
    if jsonb_typeof(v_contacts) is distinct from 'array' or jsonb_array_length(v_contacts) > 100
       or jsonb_typeof(v_activities) is distinct from 'array' or jsonb_array_length(v_activities) > 10000 then
      raise exception using errcode = '22023', message = 'Client contacts or activity history is invalid or exceeds its supported limit.';
    end if;

    select * into v_old
    from public.clients
    where tenant_id = p_tenant_id and client_id = v_client_id
    for update;
    v_has_old := found;
    v_now := clock_timestamp();
    v_legacy_client := exists (
      select 1 from jsonb_array_elements(
        case when jsonb_typeof(p_expected_workspace -> 'clients') = 'array'
          then p_expected_workspace -> 'clients' else '[]'::jsonb end
      ) old_client(value)
      where old_client.value ->> 'id' = v_client_id
    );
    v_legacy_client_changed := exists (
      select 1 from jsonb_array_elements(
        case when jsonb_typeof(p_expected_workspace -> 'clients') = 'array'
          then p_expected_workspace -> 'clients' else '[]'::jsonb end
      ) old_client(value)
      where old_client.value ->> 'id' = v_client_id
        and (old_client.value - 'createdAt' - 'createdBy' - 'updatedAt' - 'updatedBy')
          is distinct from (v_client - 'createdAt' - 'createdBy' - 'updatedAt' - 'updatedBy')
    );
    v_client_actor := case when v_legacy_client then 'legacy-import' else trim(p_actor_id) end;
    v_client_updated_actor := case when v_legacy_client and not v_legacy_client_changed then 'legacy-import' else trim(p_actor_id) end;
    v_contact_actor := case when v_has_old then trim(p_actor_id) when v_legacy_client and not v_legacy_client_changed then 'legacy-import' else trim(p_actor_id) end;

    if not v_has_old then
      insert into public.clients (
        tenant_id, client_id, client_code, company_name, industry, company_size, gstin,
        billing_address, owner_id, owner_name_snapshot, primary_contact_name,
        primary_contact_email, primary_contact_phone, city, status, lead_stage, source,
        follow_up_on, notes, created_at, created_by, updated_at, updated_by, source_snapshot
      ) values (
        p_tenant_id, v_client_id, v_client_code, v_company,
        coalesce(v_client ->> 'industry', ''), coalesce(v_client ->> 'companySize', ''),
        coalesce(v_client ->> 'gstin', ''), coalesce(v_client ->> 'billingAddress', ''),
        nullif(v_client ->> 'ownerId', ''), coalesce(v_client ->> 'ownerName', ''),
        coalesce(v_client ->> 'contact', ''), coalesce(v_client ->> 'email', ''),
        coalesce(v_client ->> 'phone', ''), coalesce(v_client ->> 'city', ''),
        v_status, v_lead_stage, coalesce(v_client ->> 'source', ''),
        case when v_follow_up is null then null else v_follow_up::date end,
        coalesce(v_client ->> 'notes', ''), v_now, v_client_actor, v_now, v_client_updated_actor, v_client
      );
      v_created_count := v_created_count + 1;
      v_changed_fields := array['*'];
      insert into public.client_events (
        tenant_id, event_id, client_id, action, actor_id, occurred_at, changed_fields, event_snapshot
      ) values (
        p_tenant_id, gen_random_uuid(), v_client_id, 'created', v_client_actor, v_now, v_changed_fields, v_client
      );
      if v_legacy_client_changed then
        select array_remove(array[
          case when old_client.value ->> 'company' is distinct from v_client ->> 'company' then 'company' end,
          case when old_client.value ->> 'status' is distinct from v_client ->> 'status' then 'status' end,
          case when old_client.value ->> 'leadStage' is distinct from v_client ->> 'leadStage' then 'leadStage' end,
          case when old_client.value ->> 'ownerId' is distinct from v_client ->> 'ownerId' then 'ownerId' end,
          case when old_client.value ->> 'followUp' is distinct from v_client ->> 'followUp' then 'followUp' end,
          case when old_client.value -> 'contacts' is distinct from v_client -> 'contacts' then 'contacts' end,
          case when old_client.value -> 'activities' is distinct from v_client -> 'activities' then 'activities' end,
          case when old_client.value ->> 'notes' is distinct from v_client ->> 'notes' then 'notes' end
        ], null)
        into v_legacy_changed_fields
        from jsonb_array_elements(
          case when jsonb_typeof(p_expected_workspace -> 'clients') = 'array'
            then p_expected_workspace -> 'clients' else '[]'::jsonb end
        ) old_client(value)
        where old_client.value ->> 'id' = v_client_id
        limit 1;
        insert into public.client_events (
          tenant_id, event_id, client_id, action, actor_id, occurred_at, changed_fields, event_snapshot
        ) values (
          p_tenant_id, gen_random_uuid(), v_client_id, 'updated', trim(p_actor_id), clock_timestamp(),
          coalesce(nullif(v_legacy_changed_fields, '{}'::text[]), array['profile']), v_client
        );
      end if;
    else
      if v_old.client_code is distinct from v_client_code then
        raise exception using errcode = '55000', message = 'An assigned client code cannot be changed.';
      end if;
      v_changed_fields := array_remove(array[
        case when v_old.company_name is distinct from v_company then 'company' end,
        case when v_old.industry is distinct from coalesce(v_client ->> 'industry', '') then 'industry' end,
        case when v_old.company_size is distinct from coalesce(v_client ->> 'companySize', '') then 'companySize' end,
        case when v_old.gstin is distinct from coalesce(v_client ->> 'gstin', '') then 'gstin' end,
        case when v_old.billing_address is distinct from coalesce(v_client ->> 'billingAddress', '') then 'billingAddress' end,
        case when v_old.owner_id is distinct from nullif(v_client ->> 'ownerId', '') then 'ownerId' end,
        case when v_old.owner_name_snapshot is distinct from coalesce(v_client ->> 'ownerName', '') then 'ownerName' end,
        case when v_old.primary_contact_name is distinct from coalesce(v_client ->> 'contact', '') then 'contact' end,
        case when v_old.primary_contact_email is distinct from coalesce(v_client ->> 'email', '') then 'email' end,
        case when v_old.primary_contact_phone is distinct from coalesce(v_client ->> 'phone', '') then 'phone' end,
        case when v_old.city is distinct from coalesce(v_client ->> 'city', '') then 'city' end,
        case when v_old.status is distinct from v_status then 'status' end,
        case when v_old.lead_stage is distinct from v_lead_stage then 'leadStage' end,
        case when v_old.source is distinct from coalesce(v_client ->> 'source', '') then 'source' end,
        case when v_old.follow_up_on is distinct from case when v_follow_up is null then null else v_follow_up::date end then 'followUp' end,
        case when v_old.notes is distinct from coalesce(v_client ->> 'notes', '') then 'notes' end,
        case when v_old.source_snapshot -> 'contacts' is distinct from v_client -> 'contacts' then 'contacts' end,
        case when v_old.source_snapshot -> 'activities' is distinct from v_client -> 'activities' then 'activities' end
      ], null);

      if cardinality(v_changed_fields) > 0 then
        update public.clients
        set company_name = v_company,
            industry = coalesce(v_client ->> 'industry', ''),
            company_size = coalesce(v_client ->> 'companySize', ''),
            gstin = coalesce(v_client ->> 'gstin', ''),
            billing_address = coalesce(v_client ->> 'billingAddress', ''),
            owner_id = nullif(v_client ->> 'ownerId', ''),
            owner_name_snapshot = coalesce(v_client ->> 'ownerName', ''),
            primary_contact_name = coalesce(v_client ->> 'contact', ''),
            primary_contact_email = coalesce(v_client ->> 'email', ''),
            primary_contact_phone = coalesce(v_client ->> 'phone', ''),
            city = coalesce(v_client ->> 'city', ''),
            status = v_status,
            lead_stage = v_lead_stage,
            source = coalesce(v_client ->> 'source', ''),
            follow_up_on = case when v_follow_up is null then null else v_follow_up::date end,
            notes = coalesce(v_client ->> 'notes', ''),
            updated_at = v_now,
            updated_by = trim(p_actor_id),
            source_snapshot = v_client
        where tenant_id = p_tenant_id and client_id = v_client_id;

        insert into public.client_events (
          tenant_id, event_id, client_id, action, actor_id, occurred_at, changed_fields, event_snapshot
        ) values (
          p_tenant_id, gen_random_uuid(), v_client_id, 'updated', trim(p_actor_id), v_now, v_changed_fields, v_client
        );
      end if;
    end if;

    if coalesce(trim(v_client ->> 'contact'), '') <> ''
       or coalesce(trim(v_client ->> 'email'), '') <> ''
       or coalesce(trim(v_client ->> 'phone'), '') <> '' then
      insert into public.client_contacts (
        tenant_id, client_id, contact_id, name, title, email, phone, is_primary, is_active,
        created_at, created_by, updated_at, updated_by, source_snapshot
      ) values (
        p_tenant_id, v_client_id, 'primary',
        coalesce(nullif(trim(v_client ->> 'contact'), ''), 'Primary contact'),
        'Primary contact', coalesce(v_client ->> 'email', ''), coalesce(v_client ->> 'phone', ''),
        true, true, v_now, v_contact_actor, v_now, v_contact_actor,
        jsonb_build_object('name', v_client ->> 'contact', 'title', 'Primary contact', 'email', v_client ->> 'email', 'phone', v_client ->> 'phone')
      )
      on conflict (tenant_id, client_id, contact_id) do update
      set name = excluded.name, title = excluded.title, email = excluded.email, phone = excluded.phone,
          is_active = true, updated_at = excluded.updated_at, updated_by = excluded.updated_by,
          source_snapshot = excluded.source_snapshot
      where row(client_contacts.name, client_contacts.title, client_contacts.email, client_contacts.phone, client_contacts.is_active)
        is distinct from row(excluded.name, excluded.title, excluded.email, excluded.phone, true);
    else
      update public.client_contacts
      set is_active = false, updated_at = v_now, updated_by = v_contact_actor
      where tenant_id = p_tenant_id and client_id = v_client_id and contact_id = 'primary' and is_active;
    end if;

    update public.client_contacts existing
    set is_active = false, updated_at = v_now, updated_by = trim(p_actor_id)
    where existing.tenant_id = p_tenant_id and existing.client_id = v_client_id
      and existing.contact_id <> 'primary' and existing.is_active
      and not exists (
        select 1 from jsonb_array_elements(v_contacts) incoming(value)
        where incoming.value ->> 'id' = existing.contact_id
      );

    for v_contact in select value from jsonb_array_elements(v_contacts)
    loop
      if jsonb_typeof(v_contact) is distinct from 'object' then
        raise exception using errcode = '22023', message = 'A client contact must be an object.';
      end if;
      v_contact_id := nullif(trim(v_contact ->> 'id'), '');
      v_contact_name := nullif(trim(v_contact ->> 'name'), '');
      v_contact_title := coalesce(v_contact ->> 'title', '');
      v_contact_email := coalesce(v_contact ->> 'email', '');
      v_contact_phone := coalesce(v_contact ->> 'phone', '');
      if v_contact_id is null or v_contact_id = 'primary' or v_contact_id = any(v_seen_contact_ids)
         or v_contact_name is null or char_length(v_contact_id) > 120 or char_length(v_contact_name) > 120
         or char_length(v_contact_title) > 120 or char_length(v_contact_email) > 254 or char_length(v_contact_phone) > 40 then
        raise exception using errcode = '22023', message = 'A client contact has invalid identity or fields.';
      end if;
      v_seen_contact_ids := array_append(v_seen_contact_ids, v_contact_id);
      if exists (
        select 1 from public.client_contacts existing
        where existing.tenant_id = p_tenant_id and existing.client_id = v_client_id
          and existing.contact_id = v_contact_id
          and existing.source_snapshot is distinct from v_contact
      ) then
        raise exception using errcode = '55000', message = 'A retained client contact ID cannot be reused with different contact facts.';
      end if;
      insert into public.client_contacts (
        tenant_id, client_id, contact_id, name, title, email, phone, is_primary, is_active,
        created_at, created_by, updated_at, updated_by, source_snapshot
      ) values (
        p_tenant_id, v_client_id, v_contact_id, v_contact_name, v_contact_title, v_contact_email, v_contact_phone,
        false, true, v_now, v_contact_actor, v_now, v_contact_actor, v_contact
      )
      on conflict (tenant_id, client_id, contact_id) do update
      set is_active = true, updated_at = excluded.updated_at, updated_by = excluded.updated_by
      where not client_contacts.is_active;
    end loop;

    if exists (
      select 1 from public.client_activities existing
      where existing.tenant_id = p_tenant_id and existing.client_id = v_client_id
        and not exists (
          select 1 from jsonb_array_elements(v_activities) incoming(value)
          where incoming.value ->> 'id' = existing.activity_id
        )
    ) then
      raise exception using errcode = '55000', message = 'Client activity history cannot be removed.';
    end if;

    for v_activity in select value from jsonb_array_elements(v_activities)
    loop
      if jsonb_typeof(v_activity) is distinct from 'object' then
        raise exception using errcode = '22023', message = 'A client activity must be an object.';
      end if;
      v_activity_id := nullif(trim(v_activity ->> 'id'), '');
      if v_activity_id is null or v_activity_id = any(v_seen_activity_ids) or char_length(v_activity_id) > 120
         or nullif(trim(v_activity ->> 'action'), '') is null
         or char_length(v_activity ->> 'action') > 120
         or char_length(coalesce(v_activity ->> 'details', '')) > 2000 then
        raise exception using errcode = '22023', message = 'A client activity has invalid identity or fields.';
      end if;
      v_seen_activity_ids := array_append(v_seen_activity_ids, v_activity_id);

      select source_snapshot into v_existing_activity
      from public.client_activities
      where tenant_id = p_tenant_id and client_id = v_client_id and activity_id = v_activity_id;

      if found then
        if v_existing_activity is distinct from v_activity then
          raise exception using errcode = '55000', message = 'Client activity history is append-only and cannot be rewritten.';
        end if;
      else
        if coalesce(v_activity ->> 'at', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then
          begin
            v_activity_at := (v_activity ->> 'at')::timestamptz;
          exception when others then
            v_activity_at := v_now;
          end;
        else
          v_activity_at := v_now;
        end if;
        if exists (
          select 1
          from jsonb_array_elements(
            case when jsonb_typeof(p_expected_workspace -> 'clients') = 'array'
              then p_expected_workspace -> 'clients' else '[]'::jsonb end
          ) old_client(value)
          cross join lateral jsonb_array_elements(
            case when jsonb_typeof(old_client.value -> 'activities') = 'array'
              then old_client.value -> 'activities' else '[]'::jsonb end
          ) old_activity(value)
          where old_client.value ->> 'id' = v_client_id and old_activity.value ->> 'id' = v_activity_id
        ) then
          v_activity_actor := 'legacy-import';
        else
          v_activity_actor := trim(p_actor_id);
        end if;
        insert into public.client_activities (
          tenant_id, client_id, activity_id, action, details, occurred_at, actor_id, source_snapshot
        ) values (
          p_tenant_id, v_client_id, v_activity_id, trim(v_activity ->> 'action'),
          coalesce(v_activity ->> 'details', ''), v_activity_at, v_activity_actor, v_activity
        );
      end if;
    end loop;
  end loop;

  if jsonb_typeof(p_next_workspace #> '{workspaceData,Invoices}') = 'array' then
    for v_invoice in select value from jsonb_array_elements(p_next_workspace #> '{workspaceData,Invoices}')
    loop
      v_invoice_client_id := nullif(trim(v_invoice ->> 'clientId'), '');
      if v_invoice_client_id is not null then
        if not exists (select 1 from public.clients c where c.tenant_id = p_tenant_id and c.client_id = v_invoice_client_id) then
          raise exception using errcode = '23503', message = 'An invoice references a client that is not in the tenant client registry.';
        end if;
      end if;
    end loop;
  end if;

  if jsonb_typeof(p_next_workspace #> '{workspaceData,Collections}') = 'array' then
    for v_receipt in select value from jsonb_array_elements(p_next_workspace #> '{workspaceData,Collections}')
    loop
      v_payment_client_id := nullif(trim(v_receipt ->> 'clientId'), '');
      if v_payment_client_id is not null and not exists (
        select 1 from public.clients c where c.tenant_id = p_tenant_id and c.client_id = v_payment_client_id
      ) then
        raise exception using errcode = '23503', message = 'A payment receipt references a client that is not in the tenant client registry.';
      end if;
    end loop;
  end if;

  v_finance_changed :=
    coalesce(p_expected_workspace #> '{workspaceData,Collections}', '[]'::jsonb)
      is distinct from coalesce(p_next_workspace #> '{workspaceData,Collections}', '[]'::jsonb)
    or coalesce(p_expected_workspace #> '{workspaceData,BankStatementImports}', '[]'::jsonb)
      is distinct from coalesce(p_next_workspace #> '{workspaceData,BankStatementImports}', '[]'::jsonb);

  if v_finance_changed then
    v_finance_result := public.recruitos_record_collection_finance(p_tenant_id, p_expected_workspace, p_next_workspace);
    if coalesce((v_finance_result ->> 'ok')::boolean, false) is not true then
      raise exception using errcode = '55000', message = 'The nested collection finance transaction did not confirm its atomic commit.';
    end if;
  elsif not v_idempotent then
    if v_store_found then
      update public.workspace_stores set payload = p_next_workspace, updated_at = clock_timestamp()
      where tenant_id = p_tenant_id and store_key = 'workspace';
    else
      insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
      values (p_tenant_id, 'workspace', p_next_workspace, clock_timestamp());
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent', v_idempotent,
    'client_count', jsonb_array_length(v_clients),
    'created_count', v_created_count,
    'collection_finance_updated', v_finance_changed
  );
end;
$$;

revoke all on function public.recruitos_guard_client_registry_row() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_guard_client_contact() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_reject_client_history_mutation() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_record_client_registry(uuid, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.recruitos_record_client_registry(uuid, jsonb, jsonb, text) to service_role;

comment on table public.clients is
  'Tenant-scoped client CRM write-side projection. Workspace JSON remains the compatibility read model until a separately reviewed read cutover.';
comment on table public.client_contacts is
  'Tenant-scoped current client contact projection. Additional contacts are retained and deactivated rather than deleted.';
comment on table public.client_activities is
  'Append-only client activity history with server actor attribution; legacy rows are marked legacy-import on first projection.';
comment on table public.client_events is
  'Append-only server-attributed client profile and lifecycle change events.';
comment on function public.recruitos_record_client_registry(uuid, jsonb, jsonb, text) is
  'Service-role-only atomic client CRM projection and workspace compare-and-swap; composes the payment/bank-statement RPC in the same transaction when those registers change.';
