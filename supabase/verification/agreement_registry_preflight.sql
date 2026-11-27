-- Read-only agreement registry preflight. Run after the client registry migration
-- in a disposable non-production database. Output contains issue codes and counts only.
do $$
begin
  if to_regclass('public.workspace_stores') is null or to_regclass('public.clients') is null then
    raise exception 'Apply the tenant workspace and client registry migrations before agreement preflight.';
  end if;
end;
$$;

with workspace_rows as (
  select tenant_id, payload,
    jsonb_typeof(payload) = 'object'
      and jsonb_typeof(payload #> '{workspaceData,Agreements}') = 'array' as agreement_register_valid
  from public.workspace_stores
  where store_key = 'workspace'
),
agreement_counts as (
  select tenant_id, jsonb_array_length(payload #> '{workspaceData,Agreements}') as row_count
  from workspace_rows where agreement_register_valid
),
agreement_rows as (
  select w.tenant_id, item.value
  from workspace_rows w
  cross join lateral jsonb_array_elements(
    case
      when w.agreement_register_valid
       and jsonb_array_length(w.payload #> '{workspaceData,Agreements}') <= 10000
      then w.payload #> '{workspaceData,Agreements}'
      else '[]'::jsonb
    end
  ) item(value)
),
agreement_values as (
  select tenant_id, value,
    nullif(trim(value ->> 'id'), '') as agreement_id,
    nullif(trim(value ->> 'recordCode'), '') as agreement_code,
    nullif(trim(value ->> 'clientId'), '') as client_id,
    nullif(trim(value ->> 'agreement'), '') as agreement_name,
    nullif(trim(value ->> 'type'), '') as agreement_type,
    coalesce(nullif(trim(value ->> 'status'), ''), 'Draft') as agreement_status,
    nullif(trim(value ->> 'feeModel'), '') as fee_model,
    nullif(trim(value ->> 'startDate'), '') as effective_date,
    nullif(trim(value ->> 'endDate'), '') as expiry_date,
    nullif(trim(value ->> 'approvedAt'), '') as approved_at,
    nullif(trim(value ->> 'approvedBy'), '') as approved_by,
    jsonb_typeof(value -> 'versions') as versions_type,
    jsonb_typeof(value -> 'approvalHistory') as approval_history_type
  from agreement_rows
),
requirement_rows as (
  select w.tenant_id, item.value
  from workspace_rows w
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(w.payload -> 'requirements') = 'array'
      then w.payload -> 'requirements' else '[]'::jsonb end
  ) item(value)
),
requirement_values as (
  select tenant_id, nullif(trim(value ->> 'id'), '') as requirement_id,
    nullif(trim(value ->> 'agreementId'), '') as agreement_id,
    nullif(trim(value ->> 'clientId'), '') as client_id,
    jsonb_typeof(value -> 'agreementSnapshot') as agreement_snapshot_type
  from requirement_rows
  where nullif(trim(value ->> 'agreementId'), '') is not null
),
duplicate_ids as (
  select tenant_id, agreement_id from agreement_values
  where agreement_id is not null
  group by tenant_id, agreement_id having count(*) > 1
),
duplicate_codes as (
  select tenant_id, lower(agreement_code) as agreement_code from agreement_values
  where agreement_code is not null
  group by tenant_id, lower(agreement_code) having count(*) > 1
),
issue_rows as (
  select 'blocker'::text as severity, 'workspace_agreement_register_invalid'::text as code
  from workspace_rows where agreement_register_valid is not true
  union all
  select 'blocker', 'agreement_register_record_limit_exceeded'
  from agreement_counts where row_count > 10000
  union all
  select 'blocker', 'agreement_id_missing_or_invalid'
  from agreement_values where agreement_id is null or char_length(agreement_id) > 120
  union all
  select 'blocker', 'agreement_name_missing_or_invalid'
  from agreement_values where agreement_name is null or char_length(agreement_name) > 200
  union all
  select 'blocker', 'agreement_client_mapping_missing'
  from agreement_values a
  where a.client_id is null or not exists (
    select 1 from public.clients c where c.tenant_id = a.tenant_id and c.client_id = a.client_id
  )
  union all
  select 'blocker', 'agreement_type_invalid'
  from agreement_values
  where agreement_type is null or agreement_type not in ('MSA', 'NDA', 'SOW', 'Retainer', 'Contingency', 'Contract Staffing', 'Other')
  union all
  select 'blocker', 'agreement_status_invalid'
  from agreement_values where agreement_status not in ('Draft', 'Pending', 'Active', 'Expired')
  union all
  select 'blocker', 'agreement_fee_model_invalid'
  from agreement_values
  where fee_model is null or fee_model not in ('Contingency percentage', 'Fixed fee per placement', 'Retained search', 'Contract staffing', 'Custom')
  union all
  select 'blocker', 'agreement_effective_date_invalid'
  from agreement_values where effective_date is not null and effective_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  union all
  select 'blocker', 'agreement_expiry_date_invalid'
  from agreement_values where expiry_date is not null and expiry_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  union all
  select 'blocker', 'agreement_date_order_invalid'
  from agreement_values where effective_date is not null and expiry_date is not null
    and effective_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and expiry_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and expiry_date < effective_date
  union all
  select 'blocker', 'agreement_code_duplicate'
  from duplicate_codes
  union all
  select 'blocker', 'agreement_id_duplicate'
  from duplicate_ids
  union all
  select 'warning', 'active_agreement_approval_metadata_missing'
  from agreement_values where agreement_status = 'Active' and (approved_at is null or approved_by is null)
  union all
  select 'blocker', 'agreement_version_history_invalid'
  from agreement_values where versions_type is not null and versions_type not in ('array', 'null')
  union all
  select 'blocker', 'agreement_approval_history_invalid'
  from agreement_values where approval_history_type is not null and approval_history_type not in ('array', 'null')
  union all
  select 'warning', 'agreement_version_history_requires_legacy_projection'
  from agreement_values where versions_type is null or versions_type = 'null'
  union all
  select 'warning', 'agreement_approval_history_requires_legacy_projection'
  from agreement_values where approval_history_type is null or approval_history_type = 'null'
  union all
  select 'blocker', 'requirement_agreement_reference_missing'
  from requirement_values r
  where not exists (
    select 1 from agreement_values a where a.tenant_id = r.tenant_id and a.agreement_id = r.agreement_id
  )
  union all
  select 'blocker', 'requirement_agreement_client_mismatch'
  from requirement_values r
  join agreement_values a on a.tenant_id = r.tenant_id and a.agreement_id = r.agreement_id
  where r.client_id is null or r.client_id is distinct from a.client_id
  union all
  select 'warning', 'requirement_agreement_snapshot_missing'
  from requirement_values where agreement_snapshot_type is distinct from 'object'
)
select severity, code, count(*) as affected_records
from issue_rows
group by severity, code
order by case severity when 'blocker' then 1 when 'warning' then 2 else 3 end, code;
