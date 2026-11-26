-- Freeze vendor invoice evidence after any vendor payout references it.
-- Snapshot excludes hydrated fileData; a digest protects inline bytes where present.
create table if not exists public.vendor_invoice_document_locks (
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  payout_id text not null,
  document_id text not null check (char_length(trim(document_id)) between 1 and 128),
  document_snapshot jsonb not null check (jsonb_typeof(document_snapshot) = 'object'),
  file_data_md5 text check (file_data_md5 is null or file_data_md5 ~ '^[0-9a-f]{32}$'),
  locked_at timestamptz not null default now(),
  primary key (tenant_id, payout_id),
  foreign key (tenant_id, payout_id) references public.vendor_payouts(tenant_id, payout_id) on delete restrict
);
create index if not exists vendor_invoice_document_locks_tenant_document_idx on public.vendor_invoice_document_locks(tenant_id, document_id);
alter table public.vendor_invoice_document_locks enable row level security;
revoke all on table public.vendor_invoice_document_locks from public, anon, authenticated, service_role;

do $$
declare v_payout record; v_documents jsonb; v_document jsonb; v_count integer; v_gross_minor bigint; v_allocated_minor bigint;
begin
  for v_payout in select tenant_id,payout_id,vendor_record_id,vendor_invoice_document_id,amount_minor,currency from public.vendor_payouts where vendor_invoice_document_id is not null loop
    select payload into v_documents from public.workspace_stores where tenant_id=v_payout.tenant_id and store_key='documents';
    if v_documents is null or jsonb_typeof(v_documents) is distinct from 'array' then raise exception 'Cannot lock vendor invoice %: tenant document store is missing or invalid',v_payout.vendor_invoice_document_id; end if;
    select count(*),(array_agg(value))[1] into v_count,v_document from jsonb_array_elements(v_documents) as item(value) where item.value->>'id'=v_payout.vendor_invoice_document_id;
    if v_count<>1 or v_document->>'type' is distinct from 'Invoice' or v_document->>'relatedRecordType' is distinct from 'Vendors'
      or coalesce(nullif(v_document->>'vendorId',''),nullif(v_document->>'relatedRecordId','')) is distinct from v_payout.vendor_record_id
      or v_document->>'privateFile' is distinct from 'true' or coalesce(trim(v_document->>'privateFileKey'),'')='' then
      raise exception 'Cannot lock vendor invoice %: document ownership or private-file linkage is invalid',v_payout.vendor_invoice_document_id;
    end if;
    begin v_gross_minor:=round((v_document->>'amount')::numeric*100)::bigint;
    exception when others then raise exception 'Cannot lock vendor invoice %: gross amount is invalid',v_payout.vendor_invoice_document_id; end;
    if v_gross_minor<=0 or v_gross_minor<v_payout.amount_minor or (nullif(trim(v_document->>'currency'),'') is not null and upper(v_document->>'currency')<>v_payout.currency) then
      raise exception 'Cannot lock vendor invoice %: gross amount or currency does not cover payout',v_payout.vendor_invoice_document_id;
    end if;
    select coalesce(sum(p.amount_minor),0) into v_allocated_minor from public.vendor_payouts p
      where p.tenant_id=v_payout.tenant_id and p.vendor_invoice_document_id=v_payout.vendor_invoice_document_id and p.status<>'Cancelled';
    if v_allocated_minor>v_gross_minor then raise exception 'Cannot lock vendor invoice %: active payouts exceed its gross amount',v_payout.vendor_invoice_document_id; end if;
    insert into public.vendor_invoice_document_locks(tenant_id,payout_id,document_id,document_snapshot,file_data_md5)
    values(v_payout.tenant_id,v_payout.payout_id,v_payout.vendor_invoice_document_id,v_document-'fileData',case when coalesce(v_document->>'fileData','')<>'' then md5(v_document->>'fileData') else null end);
  end loop;
end;
$$;

create or replace function public.recruitos_lock_vendor_invoice_after_payout()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_documents jsonb; v_document jsonb; v_snapshot jsonb; v_count integer; v_gross_minor bigint; v_allocated_minor bigint;
begin
  if new.vendor_invoice_document_id is null then return new; end if;
  v_snapshot:=new.snapshot->'vendorInvoiceDocumentSnapshot';
  if jsonb_typeof(v_snapshot) is distinct from 'object' or v_snapshot->>'id' is distinct from new.vendor_invoice_document_id then raise exception 'Vendor payout must contain an immutable linked invoice snapshot' using errcode='23514'; end if;
  select payload into v_documents from public.workspace_stores where tenant_id=new.tenant_id and store_key='documents' for update;
  if v_documents is null or jsonb_typeof(v_documents) is distinct from 'array' then raise exception 'Vendor invoice document store is unavailable' using errcode='23503'; end if;
  select count(*),(array_agg(value))[1] into v_count,v_document from jsonb_array_elements(v_documents) as item(value) where item.value->>'id'=new.vendor_invoice_document_id;
  if v_count<>1 or (v_document-'fileData') is distinct from v_snapshot or v_document->>'type' is distinct from 'Invoice'
    or v_document->>'relatedRecordType' is distinct from 'Vendors'
    or coalesce(nullif(v_document->>'vendorId',''),nullif(v_document->>'relatedRecordId','')) is distinct from new.vendor_record_id
    or v_document->>'privateFile' is distinct from 'true' or coalesce(trim(v_document->>'privateFileKey'),'')='' then raise exception 'Vendor invoice document changed or is not owned by the payout vendor' using errcode='23514'; end if;
  begin v_gross_minor:=round((v_document->>'amount')::numeric*100)::bigint;
  exception when others then raise exception 'Vendor invoice gross amount is invalid' using errcode='23514'; end;
  if v_gross_minor<=0 or v_gross_minor<new.amount_minor or (nullif(trim(v_document->>'currency'),'') is not null and upper(v_document->>'currency')<>new.currency) then raise exception 'Vendor invoice gross amount or currency does not cover payout' using errcode='23514'; end if;
  select coalesce(sum(p.amount_minor),0) into v_allocated_minor from public.vendor_payouts p
    where p.tenant_id=new.tenant_id and p.vendor_invoice_document_id=new.vendor_invoice_document_id and p.status<>'Cancelled';
  if v_allocated_minor>v_gross_minor then raise exception 'Active vendor payouts exceed the linked invoice gross amount' using errcode='23514'; end if;
  insert into public.vendor_invoice_document_locks(tenant_id,payout_id,document_id,document_snapshot,file_data_md5)
  values(new.tenant_id,new.payout_id,new.vendor_invoice_document_id,v_document-'fileData',case when coalesce(v_document->>'fileData','')<>'' then md5(v_document->>'fileData') else null end);
  return new;
end;
$$;
drop trigger if exists vendor_payouts_lock_vendor_invoice on public.vendor_payouts;
create trigger vendor_payouts_lock_vendor_invoice after insert on public.vendor_payouts for each row execute function public.recruitos_lock_vendor_invoice_after_payout();

create or replace function public.recruitos_guard_vendor_invoice_snapshot_update()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if old.vendor_invoice_document_id is not null and new.snapshot->'vendorInvoiceDocumentSnapshot' is distinct from old.snapshot->'vendorInvoiceDocumentSnapshot' then
    if old.snapshot->'vendorInvoiceDocumentSnapshot' is null and exists (
      select 1 from public.vendor_invoice_document_locks l where l.tenant_id=old.tenant_id and l.payout_id=old.payout_id
        and l.document_id=old.vendor_invoice_document_id and l.document_snapshot is not distinct from new.snapshot->'vendorInvoiceDocumentSnapshot'
    ) then return new; end if;
    raise exception 'Vendor payout invoice evidence snapshot is immutable' using errcode='55000';
  end if;
  return new;
end;
$$;
drop trigger if exists vendor_payouts_invoice_snapshot_immutable on public.vendor_payouts;
create trigger vendor_payouts_invoice_snapshot_immutable before update on public.vendor_payouts for each row execute function public.recruitos_guard_vendor_invoice_snapshot_update();

create or replace function public.recruitos_reject_vendor_invoice_document_lock_mutation()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin raise exception 'Vendor invoice document locks are append-only' using errcode='55000'; end;
$$;
drop trigger if exists vendor_invoice_document_locks_append_only on public.vendor_invoice_document_locks;
create trigger vendor_invoice_document_locks_append_only before update or delete on public.vendor_invoice_document_locks for each row execute function public.recruitos_reject_vendor_invoice_document_lock_mutation();

create or replace function public.recruitos_guard_vendor_invoice_document_store()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_lock record; v_old_document jsonb; v_new_document jsonb; v_old_count integer; v_new_count integer; v_old_hash text; v_new_hash text;
begin
  if tg_op='DELETE' then
    if old.store_key='documents' and exists(select 1 from public.vendor_invoice_document_locks where tenant_id=old.tenant_id) then raise exception 'Vendor invoice document store cannot be deleted while payout evidence is locked' using errcode='55000'; end if;
    return old;
  end if;
  if tg_op='INSERT' then
    if new.store_key='documents' then
      if jsonb_typeof(new.payload) is distinct from 'array' then raise exception 'Vendor invoice document store must be an array' using errcode='23514'; end if;
      for v_lock in select * from public.vendor_invoice_document_locks where tenant_id=new.tenant_id loop
        select count(*),(array_agg(value))[1] into v_new_count,v_new_document from jsonb_array_elements(new.payload) as item(value) where item.value->>'id'=v_lock.document_id;
        v_new_hash:=case when coalesce(v_new_document->>'fileData','')<>'' then md5(v_new_document->>'fileData') else null end;
        if v_new_count<>1 or (v_new_document-'fileData') is distinct from v_lock.document_snapshot or v_new_hash is distinct from v_lock.file_data_md5 then raise exception 'Vendor invoice document % is locked by payout history',v_lock.document_id using errcode='55000'; end if;
      end loop;
    end if;
    return new;
  end if;
  if old.store_key='documents' or new.store_key='documents' then
    if old.store_key is distinct from 'documents' or new.store_key is distinct from 'documents' or old.tenant_id is distinct from new.tenant_id then
      if exists(select 1 from public.vendor_invoice_document_locks where tenant_id=old.tenant_id) or exists(select 1 from public.vendor_invoice_document_locks where tenant_id=new.tenant_id) then raise exception 'Vendor invoice document store identity is immutable while payout evidence is locked' using errcode='55000'; end if;
    else
      if jsonb_typeof(old.payload) is distinct from 'array' or jsonb_typeof(new.payload) is distinct from 'array' then raise exception 'Vendor invoice document store must remain an array' using errcode='23514'; end if;
      for v_lock in select * from public.vendor_invoice_document_locks where tenant_id=new.tenant_id loop
        select count(*),(array_agg(value))[1] into v_old_count,v_old_document from jsonb_array_elements(old.payload) as item(value) where item.value->>'id'=v_lock.document_id;
        select count(*),(array_agg(value))[1] into v_new_count,v_new_document from jsonb_array_elements(new.payload) as item(value) where item.value->>'id'=v_lock.document_id;
        v_old_hash:=case when coalesce(v_old_document->>'fileData','')<>'' then md5(v_old_document->>'fileData') else null end;
        v_new_hash:=case when coalesce(v_new_document->>'fileData','')<>'' then md5(v_new_document->>'fileData') else null end;
        if v_old_count<>1 or v_new_count<>1 or (v_old_document-'fileData') is distinct from v_lock.document_snapshot
          or (v_new_document-'fileData') is distinct from v_lock.document_snapshot or v_old_hash is distinct from v_lock.file_data_md5 or v_new_hash is distinct from v_lock.file_data_md5 then
          raise exception 'Vendor invoice document % is locked by payout history',v_lock.document_id using errcode='55000';
        end if;
      end loop;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists workspace_stores_guard_vendor_invoice_documents on public.workspace_stores;
create trigger workspace_stores_guard_vendor_invoice_documents before insert or update or delete on public.workspace_stores for each row execute function public.recruitos_guard_vendor_invoice_document_store();

revoke execute on function public.recruitos_lock_vendor_invoice_after_payout() from public, anon, authenticated, service_role;
revoke execute on function public.recruitos_guard_vendor_invoice_snapshot_update() from public, anon, authenticated, service_role;
revoke execute on function public.recruitos_reject_vendor_invoice_document_lock_mutation() from public, anon, authenticated, service_role;
revoke execute on function public.recruitos_guard_vendor_invoice_document_store() from public, anon, authenticated, service_role;
comment on table public.vendor_invoice_document_locks is 'Append-only tenant-scoped snapshot of vendor invoice evidence after a payout references it; workspace document writes must preserve the exact snapshot and file digest.';
