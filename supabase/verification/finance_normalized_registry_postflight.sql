-- Read-only postflight for normalized invoice and collection follow-up persistence.
select 'finance_tables_present' check_name,
  to_regclass('public.invoices') is not null
  and to_regclass('public.invoice_items') is not null
  and to_regclass('public.invoice_adjustments') is not null
  and to_regclass('public.invoice_events') is not null
  and to_regclass('public.invoice_adjustment_events') is not null
  and to_regclass('public.collection_followups') is not null
  and to_regclass('public.collection_followup_events') is not null
  and to_regclass('public.recruitos_finance_registry_state') is not null passed;

select 'workspace_registry_state_stale_or_missing' check_name,count(*) affected_records
from public.workspace_stores ws
left join public.recruitos_finance_registry_state s on s.tenant_id=ws.tenant_id
where ws.store_key='workspace' and (s.tenant_id is null or s.workspace_updated_at is distinct from ws.updated_at);

select 'invoice_source_rows_reconciled' check_name,count(*) affected_records
from public.workspace_stores ws
cross join lateral jsonb_array_elements(case when jsonb_typeof(ws.payload #> '{workspaceData,Invoices}')='array' then ws.payload #> '{workspaceData,Invoices}' else '[]'::jsonb end) item(value)
left join public.invoices i on i.tenant_id=ws.tenant_id and i.invoice_id=item.value->>'id' and i.archived_at is null
where ws.store_key='workspace' and (i.invoice_id is null or i.source_digest<>md5(item.value::text));

select 'collection_followups_reconciled' check_name,count(*) affected_records
from public.workspace_stores ws
cross join lateral jsonb_array_elements(case when jsonb_typeof(ws.payload #> '{workspaceData,Collections}')='array' then ws.payload #> '{workspaceData,Collections}' else '[]'::jsonb end) item(value)
left join public.collection_followups f on f.tenant_id=ws.tenant_id and f.payment_id=item.value->>'id' and f.archived_at is null
where ws.store_key='workspace' and (f.payment_id is null or f.source_digest<>md5(item.value::text));

select 'orphaned_active_invoice_rows' check_name,count(*) affected_records
from public.invoices i
where i.archived_at is null and not exists (
  select 1 from public.workspace_stores ws
  cross join lateral jsonb_array_elements(case when jsonb_typeof(ws.payload #> '{workspaceData,Invoices}')='array' then ws.payload #> '{workspaceData,Invoices}' else '[]'::jsonb end) item(value)
  where ws.tenant_id=i.tenant_id and ws.store_key='workspace' and item.value->>'id'=i.invoice_id
);

select 'orphaned_active_collection_followups' check_name,count(*) affected_records
from public.collection_followups f
where f.archived_at is null and not exists (
  select 1 from public.workspace_stores ws
  cross join lateral jsonb_array_elements(case when jsonb_typeof(ws.payload #> '{workspaceData,Collections}')='array' then ws.payload #> '{workspaceData,Collections}' else '[]'::jsonb end) item(value)
  where ws.tenant_id=f.tenant_id and ws.store_key='workspace' and item.value->>'id'=f.payment_id
);

select 'payment_invoice_fk_validated' check_name,
  coalesce((select convalidated from pg_catalog.pg_constraint
    where conname='payment_allocations_invoice_fk' and conrelid='public.payment_allocations'::regclass),false) passed;

select 'finance_sync_trigger_installed' check_name,exists(
  select 1 from pg_catalog.pg_trigger where tgrelid='public.workspace_stores'::regclass
    and tgname='recruitos_workspace_finance_registry_sync' and not tgisinternal
) passed;

select 'append_only_history_triggers_installed' check_name,count(*)=3 passed
from pg_catalog.pg_trigger
where not tgisinternal and (
  (tgrelid='public.invoice_events'::regclass and tgname='invoice_events_append_only')
  or (tgrelid='public.invoice_adjustment_events'::regclass and tgname='invoice_adjustment_events_append_only')
  or (tgrelid='public.collection_followup_events'::regclass and tgname='collection_followup_events_append_only')
);

select 'finance_tables_not_directly_granted' check_name,count(*)=0 passed
from information_schema.role_table_grants
where table_schema='public'
  and table_name in ('invoices','invoice_items','invoice_adjustments','invoice_events','invoice_adjustment_events',
    'collection_followups','collection_followup_events','recruitos_finance_registry_state')
  and grantee in ('anon','authenticated','service_role');
