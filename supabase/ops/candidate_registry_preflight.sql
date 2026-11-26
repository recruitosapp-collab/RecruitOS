-- Read-only preflight for 20261127053000_recruitos_candidate_registry.sql.
-- Run in a disposable/staging database with psql: --set=tenant_id=<tenant UUID>
begin;
set transaction read only;

with target as (
  select :'tenant_id'::uuid as tenant_id
),
workspace as (
  select w.payload
  from public.workspace_stores w
  join target t on t.tenant_id = w.tenant_id
  where w.store_key = 'workspace'
),
candidate_rows as (
  select value as candidate, w.payload
  from workspace w
  cross join lateral jsonb_array_elements(coalesce(w.payload -> 'candidates','[]'::jsonb)) value
),
checks as (
  select
    count(*) as total_candidates,
    count(*) filter (where nullif(trim(candidate ->> 'id'),'') is null or char_length(trim(candidate ->> 'id')) > 116) as missing_or_oversized_ids,
    count(*) filter (where nullif(trim(candidate ->> 'recordCode'),'') is null or char_length(trim(candidate ->> 'recordCode')) > 120) as missing_or_oversized_codes,
    count(*) filter (where coalesce(candidate ->> 'id','') <> trim(coalesce(candidate ->> 'id',''))
      or coalesce(candidate ->> 'recordCode','') <> trim(coalesce(candidate ->> 'recordCode',''))) as noncanonical_id_code_whitespace,
    count(*) filter (where nullif(trim(candidate ->> 'name'),'') is null or char_length(trim(candidate ->> 'name')) > 160) as missing_or_oversized_names,
    count(*) filter (where nullif(trim(candidate ->> 'role'),'') is null or char_length(trim(candidate ->> 'role')) > 160) as missing_or_oversized_roles,
    count(*) filter (where nullif(trim(candidate ->> 'email'),'') is not null
      and lower(trim(candidate ->> 'email')) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') as invalid_emails,
    count(*) filter (where coalesce(candidate ->> 'consentStatus','Not captured') = 'Captured'
      and nullif(candidate ->> 'consentDate','') is null) as captured_without_date,
    count(*) filter (where coalesce(candidate ->> 'consentStatus','Not captured') = 'Withdrawn'
      and nullif(candidate ->> 'consentWithdrawnAt','') is null) as withdrawn_without_timestamp,
    count(*) filter (where nullif(candidate ->> 'consentDate','') is not null
      and (candidate ->> 'consentDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}
    count(*) filter (where nullif(candidate ->> 'phone','') is not null
      and (char_length(regexp_replace(candidate ->> 'phone','[^0-9]','','g')) < 7
        or char_length(regexp_replace(candidate ->> 'phone','[^0-9]','','g')) > 20)) as invalid_phone_numbers,
    count(*) filter (where coalesce(candidate ->> 'ownershipStatus','Not claimed') = 'Active'
      and (nullif(candidate ->> 'ownershipVendorId','') is null
        or nullif(candidate ->> 'ownershipStartDate','') is null
        or nullif(candidate ->> 'ownershipValidUntil','') is null
        or candidate ->> 'ownershipValidUntil' < candidate ->> 'ownershipStartDate')) as invalid_active_ownership,
    count(*) filter (where nullif(candidate ->> 'recruiterId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Recruiters','[]'::jsonb)) r(value)
      where r.value ->> 'id' = candidate ->> 'recruiterId')) as unresolved_recruiters,
    count(*) filter (where nullif(candidate ->> 'vendorId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Vendors','[]'::jsonb)) v(value)
      where v.value ->> 'id' = candidate ->> 'vendorId')) as unresolved_source_vendors,
    count(*) filter (where nullif(candidate ->> 'ownershipVendorId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Vendors','[]'::jsonb)) v(value)
      where v.value ->> 'id' = candidate ->> 'ownershipVendorId')) as unresolved_ownership_vendors,
    count(*) filter (where coalesce(candidate ->> 'status','Sourced') not in
      ('Sourced','Screening','Shortlisted','Interview','Selected','Offered','Offer','Placed','Joined','Rejected','Withdrawn')) as unsupported_statuses,
    count(*) filter (where coalesce(candidate ->> 'consentStatus','Not captured') not in ('Not captured','Captured','Withdrawn')) as unsupported_consent_statuses,
    count(*) filter (where coalesce(candidate ->> 'ownershipStatus','Not claimed') not in ('Not claimed','Active','Expired','Released','Disputed')) as unsupported_ownership_statuses,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is not null and
      (candidate ->> 'createdAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T') as invalid_created_timestamps,
    count(*) filter (where nullif(candidate ->> 'updatedAt','') is not null and
      (candidate ->> 'updatedAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T') as invalid_updated_timestamps,
    count(*) filter (where case when coalesce(candidate ->> 'createdAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      then left(candidate ->> 'createdAt',10) > to_char(current_date,'YYYY-MM-DD') else false end) as future_created_timestamps,
    count(*) filter (where case when coalesce(candidate ->> 'updatedAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      then left(candidate ->> 'updatedAt',10) > to_char(current_date,'YYYY-MM-DD') else false end) as future_updated_timestamps,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is null and nullif(candidate ->> 'updatedAt','') is not null) as updated_without_created_timestamp,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is null and nullif(candidate ->> 'updatedAt','') is not null) as updated_without_created_timestamp,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is not null and nullif(candidate ->> 'updatedAt','') is not null
      and (candidate ->> 'updatedAt') < (candidate ->> 'createdAt')) as updated_before_created
  from candidate_rows
),
duplicate_ids as (
  select count(*) as duplicate_groups from (
    select candidate ->> 'id' from candidate_rows group by candidate ->> 'id' having count(*) > 1
  ) d
),
duplicate_codes as (
  select count(*) as duplicate_groups from (
    select lower(trim(candidate ->> 'recordCode')) from candidate_rows
    where nullif(trim(candidate ->> 'recordCode'),'') is not null
    group by lower(trim(candidate ->> 'recordCode')) having count(*) > 1
  ) d
),
duplicate_emails as (
  select count(*) as duplicate_groups from (
    select lower(trim(candidate ->> 'email')) from candidate_rows
    where nullif(trim(candidate ->> 'email'),'') is not null
    group by lower(trim(candidate ->> 'email')) having count(*) > 1
  ) d
)
select c.*, i.duplicate_groups as duplicate_id_groups,
       co.duplicate_groups as duplicate_code_groups,
       e.duplicate_groups as duplicate_email_groups
from checks c cross join duplicate_ids i cross join duplicate_codes co cross join duplicate_emails e;

-- Duplicate email groups are informational: the current ATS explicitly allows an operator-confirmed
-- separate profile. Duplicate IDs/codes, missing IDs/codes/name/role, invalid contacts, consent,
-- ownership references and audit timestamps require reconciliation before the first relational write.
rollback;
) as invalid_consent_dates,
    count(*) filter (where nullif(candidate ->> 'retentionUntil','') is not null
      and (candidate ->> 'retentionUntil') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}
    count(*) filter (where nullif(candidate ->> 'phone','') is not null
      and (char_length(regexp_replace(candidate ->> 'phone','[^0-9]','','g')) < 7
        or char_length(regexp_replace(candidate ->> 'phone','[^0-9]','','g')) > 20)) as invalid_phone_numbers,
    count(*) filter (where coalesce(candidate ->> 'ownershipStatus','Not claimed') = 'Active'
      and (nullif(candidate ->> 'ownershipVendorId','') is null
        or nullif(candidate ->> 'ownershipStartDate','') is null
        or nullif(candidate ->> 'ownershipValidUntil','') is null
        or candidate ->> 'ownershipValidUntil' < candidate ->> 'ownershipStartDate')) as invalid_active_ownership,
    count(*) filter (where nullif(candidate ->> 'recruiterId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Recruiters','[]'::jsonb)) r(value)
      where r.value ->> 'id' = candidate ->> 'recruiterId')) as unresolved_recruiters,
    count(*) filter (where nullif(candidate ->> 'vendorId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Vendors','[]'::jsonb)) v(value)
      where v.value ->> 'id' = candidate ->> 'vendorId')) as unresolved_source_vendors,
    count(*) filter (where nullif(candidate ->> 'ownershipVendorId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Vendors','[]'::jsonb)) v(value)
      where v.value ->> 'id' = candidate ->> 'ownershipVendorId')) as unresolved_ownership_vendors,
    count(*) filter (where coalesce(candidate ->> 'status','Sourced') not in
      ('Sourced','Screening','Shortlisted','Interview','Selected','Offered','Offer','Placed','Joined','Rejected','Withdrawn')) as unsupported_statuses,
    count(*) filter (where coalesce(candidate ->> 'consentStatus','Not captured') not in ('Not captured','Captured','Withdrawn')) as unsupported_consent_statuses,
    count(*) filter (where coalesce(candidate ->> 'ownershipStatus','Not claimed') not in ('Not claimed','Active','Expired','Released','Disputed')) as unsupported_ownership_statuses,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is not null and
      (candidate ->> 'createdAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T') as invalid_created_timestamps,
    count(*) filter (where nullif(candidate ->> 'updatedAt','') is not null and
      (candidate ->> 'updatedAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T') as invalid_updated_timestamps,
    count(*) filter (where case when coalesce(candidate ->> 'createdAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      then left(candidate ->> 'createdAt',10) > to_char(current_date,'YYYY-MM-DD') else false end) as future_created_timestamps,
    count(*) filter (where case when coalesce(candidate ->> 'updatedAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      then left(candidate ->> 'updatedAt',10) > to_char(current_date,'YYYY-MM-DD') else false end) as future_updated_timestamps,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is null and nullif(candidate ->> 'updatedAt','') is not null) as updated_without_created_timestamp,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is null and nullif(candidate ->> 'updatedAt','') is not null) as updated_without_created_timestamp,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is not null and nullif(candidate ->> 'updatedAt','') is not null
      and (candidate ->> 'updatedAt') < (candidate ->> 'createdAt')) as updated_before_created
  from candidate_rows
),
duplicate_ids as (
  select count(*) as duplicate_groups from (
    select candidate ->> 'id' from candidate_rows group by candidate ->> 'id' having count(*) > 1
  ) d
),
duplicate_codes as (
  select count(*) as duplicate_groups from (
    select lower(trim(candidate ->> 'recordCode')) from candidate_rows
    where nullif(trim(candidate ->> 'recordCode'),'') is not null
    group by lower(trim(candidate ->> 'recordCode')) having count(*) > 1
  ) d
),
duplicate_emails as (
  select count(*) as duplicate_groups from (
    select lower(trim(candidate ->> 'email')) from candidate_rows
    where nullif(trim(candidate ->> 'email'),'') is not null
    group by lower(trim(candidate ->> 'email')) having count(*) > 1
  ) d
)
select c.*, i.duplicate_groups as duplicate_id_groups,
       co.duplicate_groups as duplicate_code_groups,
       e.duplicate_groups as duplicate_email_groups
from checks c cross join duplicate_ids i cross join duplicate_codes co cross join duplicate_emails e;

-- Duplicate email groups are informational: the current ATS explicitly allows an operator-confirmed
-- separate profile. Duplicate IDs/codes, missing IDs/codes/name/role, invalid contacts, consent,
-- ownership references and audit timestamps require reconciliation before the first relational write.
rollback;
) as invalid_retention_dates,
    count(*) filter (where nullif(candidate ->> 'ownershipStartDate','') is not null
      and (candidate ->> 'ownershipStartDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}
    count(*) filter (where nullif(candidate ->> 'phone','') is not null
      and (char_length(regexp_replace(candidate ->> 'phone','[^0-9]','','g')) < 7
        or char_length(regexp_replace(candidate ->> 'phone','[^0-9]','','g')) > 20)) as invalid_phone_numbers,
    count(*) filter (where coalesce(candidate ->> 'ownershipStatus','Not claimed') = 'Active'
      and (nullif(candidate ->> 'ownershipVendorId','') is null
        or nullif(candidate ->> 'ownershipStartDate','') is null
        or nullif(candidate ->> 'ownershipValidUntil','') is null
        or candidate ->> 'ownershipValidUntil' < candidate ->> 'ownershipStartDate')) as invalid_active_ownership,
    count(*) filter (where nullif(candidate ->> 'recruiterId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Recruiters','[]'::jsonb)) r(value)
      where r.value ->> 'id' = candidate ->> 'recruiterId')) as unresolved_recruiters,
    count(*) filter (where nullif(candidate ->> 'vendorId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Vendors','[]'::jsonb)) v(value)
      where v.value ->> 'id' = candidate ->> 'vendorId')) as unresolved_source_vendors,
    count(*) filter (where nullif(candidate ->> 'ownershipVendorId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Vendors','[]'::jsonb)) v(value)
      where v.value ->> 'id' = candidate ->> 'ownershipVendorId')) as unresolved_ownership_vendors,
    count(*) filter (where coalesce(candidate ->> 'status','Sourced') not in
      ('Sourced','Screening','Shortlisted','Interview','Selected','Offered','Offer','Placed','Joined','Rejected','Withdrawn')) as unsupported_statuses,
    count(*) filter (where coalesce(candidate ->> 'consentStatus','Not captured') not in ('Not captured','Captured','Withdrawn')) as unsupported_consent_statuses,
    count(*) filter (where coalesce(candidate ->> 'ownershipStatus','Not claimed') not in ('Not claimed','Active','Expired','Released','Disputed')) as unsupported_ownership_statuses,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is not null and
      (candidate ->> 'createdAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T') as invalid_created_timestamps,
    count(*) filter (where nullif(candidate ->> 'updatedAt','') is not null and
      (candidate ->> 'updatedAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T') as invalid_updated_timestamps,
    count(*) filter (where case when coalesce(candidate ->> 'createdAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      then left(candidate ->> 'createdAt',10) > to_char(current_date,'YYYY-MM-DD') else false end) as future_created_timestamps,
    count(*) filter (where case when coalesce(candidate ->> 'updatedAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      then left(candidate ->> 'updatedAt',10) > to_char(current_date,'YYYY-MM-DD') else false end) as future_updated_timestamps,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is null and nullif(candidate ->> 'updatedAt','') is not null) as updated_without_created_timestamp,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is null and nullif(candidate ->> 'updatedAt','') is not null) as updated_without_created_timestamp,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is not null and nullif(candidate ->> 'updatedAt','') is not null
      and (candidate ->> 'updatedAt') < (candidate ->> 'createdAt')) as updated_before_created
  from candidate_rows
),
duplicate_ids as (
  select count(*) as duplicate_groups from (
    select candidate ->> 'id' from candidate_rows group by candidate ->> 'id' having count(*) > 1
  ) d
),
duplicate_codes as (
  select count(*) as duplicate_groups from (
    select lower(trim(candidate ->> 'recordCode')) from candidate_rows
    where nullif(trim(candidate ->> 'recordCode'),'') is not null
    group by lower(trim(candidate ->> 'recordCode')) having count(*) > 1
  ) d
),
duplicate_emails as (
  select count(*) as duplicate_groups from (
    select lower(trim(candidate ->> 'email')) from candidate_rows
    where nullif(trim(candidate ->> 'email'),'') is not null
    group by lower(trim(candidate ->> 'email')) having count(*) > 1
  ) d
)
select c.*, i.duplicate_groups as duplicate_id_groups,
       co.duplicate_groups as duplicate_code_groups,
       e.duplicate_groups as duplicate_email_groups
from checks c cross join duplicate_ids i cross join duplicate_codes co cross join duplicate_emails e;

-- Duplicate email groups are informational: the current ATS explicitly allows an operator-confirmed
-- separate profile. Duplicate IDs/codes, missing IDs/codes/name/role, invalid contacts, consent,
-- ownership references and audit timestamps require reconciliation before the first relational write.
rollback;
) as invalid_ownership_start_dates,
    count(*) filter (where nullif(candidate ->> 'ownershipValidUntil','') is not null
      and (candidate ->> 'ownershipValidUntil') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}
    count(*) filter (where nullif(candidate ->> 'phone','') is not null
      and (char_length(regexp_replace(candidate ->> 'phone','[^0-9]','','g')) < 7
        or char_length(regexp_replace(candidate ->> 'phone','[^0-9]','','g')) > 20)) as invalid_phone_numbers,
    count(*) filter (where coalesce(candidate ->> 'ownershipStatus','Not claimed') = 'Active'
      and (nullif(candidate ->> 'ownershipVendorId','') is null
        or nullif(candidate ->> 'ownershipStartDate','') is null
        or nullif(candidate ->> 'ownershipValidUntil','') is null
        or candidate ->> 'ownershipValidUntil' < candidate ->> 'ownershipStartDate')) as invalid_active_ownership,
    count(*) filter (where nullif(candidate ->> 'recruiterId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Recruiters','[]'::jsonb)) r(value)
      where r.value ->> 'id' = candidate ->> 'recruiterId')) as unresolved_recruiters,
    count(*) filter (where nullif(candidate ->> 'vendorId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Vendors','[]'::jsonb)) v(value)
      where v.value ->> 'id' = candidate ->> 'vendorId')) as unresolved_source_vendors,
    count(*) filter (where nullif(candidate ->> 'ownershipVendorId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Vendors','[]'::jsonb)) v(value)
      where v.value ->> 'id' = candidate ->> 'ownershipVendorId')) as unresolved_ownership_vendors,
    count(*) filter (where coalesce(candidate ->> 'status','Sourced') not in
      ('Sourced','Screening','Shortlisted','Interview','Selected','Offered','Offer','Placed','Joined','Rejected','Withdrawn')) as unsupported_statuses,
    count(*) filter (where coalesce(candidate ->> 'consentStatus','Not captured') not in ('Not captured','Captured','Withdrawn')) as unsupported_consent_statuses,
    count(*) filter (where coalesce(candidate ->> 'ownershipStatus','Not claimed') not in ('Not claimed','Active','Expired','Released','Disputed')) as unsupported_ownership_statuses,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is not null and
      (candidate ->> 'createdAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T') as invalid_created_timestamps,
    count(*) filter (where nullif(candidate ->> 'updatedAt','') is not null and
      (candidate ->> 'updatedAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T') as invalid_updated_timestamps,
    count(*) filter (where case when coalesce(candidate ->> 'createdAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      then left(candidate ->> 'createdAt',10) > to_char(current_date,'YYYY-MM-DD') else false end) as future_created_timestamps,
    count(*) filter (where case when coalesce(candidate ->> 'updatedAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      then left(candidate ->> 'updatedAt',10) > to_char(current_date,'YYYY-MM-DD') else false end) as future_updated_timestamps,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is null and nullif(candidate ->> 'updatedAt','') is not null) as updated_without_created_timestamp,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is null and nullif(candidate ->> 'updatedAt','') is not null) as updated_without_created_timestamp,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is not null and nullif(candidate ->> 'updatedAt','') is not null
      and (candidate ->> 'updatedAt') < (candidate ->> 'createdAt')) as updated_before_created
  from candidate_rows
),
duplicate_ids as (
  select count(*) as duplicate_groups from (
    select candidate ->> 'id' from candidate_rows group by candidate ->> 'id' having count(*) > 1
  ) d
),
duplicate_codes as (
  select count(*) as duplicate_groups from (
    select lower(trim(candidate ->> 'recordCode')) from candidate_rows
    where nullif(trim(candidate ->> 'recordCode'),'') is not null
    group by lower(trim(candidate ->> 'recordCode')) having count(*) > 1
  ) d
),
duplicate_emails as (
  select count(*) as duplicate_groups from (
    select lower(trim(candidate ->> 'email')) from candidate_rows
    where nullif(trim(candidate ->> 'email'),'') is not null
    group by lower(trim(candidate ->> 'email')) having count(*) > 1
  ) d
)
select c.*, i.duplicate_groups as duplicate_id_groups,
       co.duplicate_groups as duplicate_code_groups,
       e.duplicate_groups as duplicate_email_groups
from checks c cross join duplicate_ids i cross join duplicate_codes co cross join duplicate_emails e;

-- Duplicate email groups are informational: the current ATS explicitly allows an operator-confirmed
-- separate profile. Duplicate IDs/codes, missing IDs/codes/name/role, invalid contacts, consent,
-- ownership references and audit timestamps require reconciliation before the first relational write.
rollback;
) as invalid_ownership_expiry_dates,
    count(*) filter (where nullif(candidate ->> 'phone','') is not null
      and (char_length(regexp_replace(candidate ->> 'phone','[^0-9]','','g')) < 7
        or char_length(regexp_replace(candidate ->> 'phone','[^0-9]','','g')) > 20)) as invalid_phone_numbers,
    count(*) filter (where coalesce(candidate ->> 'ownershipStatus','Not claimed') = 'Active'
      and (nullif(candidate ->> 'ownershipVendorId','') is null
        or nullif(candidate ->> 'ownershipStartDate','') is null
        or nullif(candidate ->> 'ownershipValidUntil','') is null
        or candidate ->> 'ownershipValidUntil' < candidate ->> 'ownershipStartDate')) as invalid_active_ownership,
    count(*) filter (where nullif(candidate ->> 'recruiterId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Recruiters','[]'::jsonb)) r(value)
      where r.value ->> 'id' = candidate ->> 'recruiterId')) as unresolved_recruiters,
    count(*) filter (where nullif(candidate ->> 'vendorId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Vendors','[]'::jsonb)) v(value)
      where v.value ->> 'id' = candidate ->> 'vendorId')) as unresolved_source_vendors,
    count(*) filter (where nullif(candidate ->> 'ownershipVendorId','') is not null and not exists (
      select 1 from jsonb_array_elements(coalesce(payload -> 'workspaceData' -> 'Vendors','[]'::jsonb)) v(value)
      where v.value ->> 'id' = candidate ->> 'ownershipVendorId')) as unresolved_ownership_vendors,
    count(*) filter (where coalesce(candidate ->> 'status','Sourced') not in
      ('Sourced','Screening','Shortlisted','Interview','Selected','Offered','Offer','Placed','Joined','Rejected','Withdrawn')) as unsupported_statuses,
    count(*) filter (where coalesce(candidate ->> 'consentStatus','Not captured') not in ('Not captured','Captured','Withdrawn')) as unsupported_consent_statuses,
    count(*) filter (where coalesce(candidate ->> 'ownershipStatus','Not claimed') not in ('Not claimed','Active','Expired','Released','Disputed')) as unsupported_ownership_statuses,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is not null and
      (candidate ->> 'createdAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T') as invalid_created_timestamps,
    count(*) filter (where nullif(candidate ->> 'updatedAt','') is not null and
      (candidate ->> 'updatedAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T') as invalid_updated_timestamps,
    count(*) filter (where case when coalesce(candidate ->> 'createdAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      then left(candidate ->> 'createdAt',10) > to_char(current_date,'YYYY-MM-DD') else false end) as future_created_timestamps,
    count(*) filter (where case when coalesce(candidate ->> 'updatedAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      then left(candidate ->> 'updatedAt',10) > to_char(current_date,'YYYY-MM-DD') else false end) as future_updated_timestamps,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is null and nullif(candidate ->> 'updatedAt','') is not null) as updated_without_created_timestamp,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is null and nullif(candidate ->> 'updatedAt','') is not null) as updated_without_created_timestamp,
    count(*) filter (where nullif(candidate ->> 'createdAt','') is not null and nullif(candidate ->> 'updatedAt','') is not null
      and (candidate ->> 'updatedAt') < (candidate ->> 'createdAt')) as updated_before_created
  from candidate_rows
),
duplicate_ids as (
  select count(*) as duplicate_groups from (
    select candidate ->> 'id' from candidate_rows group by candidate ->> 'id' having count(*) > 1
  ) d
),
duplicate_codes as (
  select count(*) as duplicate_groups from (
    select lower(trim(candidate ->> 'recordCode')) from candidate_rows
    where nullif(trim(candidate ->> 'recordCode'),'') is not null
    group by lower(trim(candidate ->> 'recordCode')) having count(*) > 1
  ) d
),
duplicate_emails as (
  select count(*) as duplicate_groups from (
    select lower(trim(candidate ->> 'email')) from candidate_rows
    where nullif(trim(candidate ->> 'email'),'') is not null
    group by lower(trim(candidate ->> 'email')) having count(*) > 1
  ) d
)
select c.*, i.duplicate_groups as duplicate_id_groups,
       co.duplicate_groups as duplicate_code_groups,
       e.duplicate_groups as duplicate_email_groups
from checks c cross join duplicate_ids i cross join duplicate_codes co cross join duplicate_emails e;

-- Duplicate email groups are informational: the current ATS explicitly allows an operator-confirmed
-- separate profile. Duplicate IDs/codes, missing IDs/codes/name/role, invalid contacts, consent,
-- ownership references and audit timestamps require reconciliation before the first relational write.
rollback;
