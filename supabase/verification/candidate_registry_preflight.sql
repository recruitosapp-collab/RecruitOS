-- READ ONLY. Run against a disposable non-production RecruitOS database before applying
-- 20261127110000_recruitos_candidate_registry.sql. No records are changed.
with workspace_candidates as (
  select ws.tenant_id, candidate.value as candidate
  from public.workspace_stores ws
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(ws.payload->'candidates') = 'array' then ws.payload->'candidates' else '[]'::jsonb end
  ) as candidate(value)
  where ws.store_key = 'workspace'
), normalized as (
  select
    tenant_id,
    nullif(trim(candidate->>'id'), '') as candidate_record_id,
    nullif(trim(candidate->>'recordCode'), '') as record_code,
    nullif(lower(trim(candidate->>'email')), '') as email_normalized,
    nullif(trim(candidate->>'name'), '') as full_name,
    coalesce(nullif(trim(candidate->>'consentStatus'), ''), 'Not captured') as consent_status,
    nullif(trim(candidate->>'consentDate'), '') as consent_date
  from workspace_candidates
), duplicate_codes as (
  select tenant_id, lower(record_code) as value, count(*) as duplicate_count
  from normalized
  where record_code is not null
  group by tenant_id, lower(record_code)
  having count(*) > 1
), duplicate_emails as (
  select tenant_id, email_normalized as value, count(*) as duplicate_count
  from normalized
  where email_normalized is not null
    and email_normalized ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  group by tenant_id, email_normalized
  having count(*) > 1
)
select 'malformed_candidate_register_stores' as check_name, count(*)::bigint as affected_rows
from public.workspace_stores ws
where ws.store_key = 'workspace'
  and jsonb_typeof(ws.payload->'candidates') is distinct from 'array'
union all
select 'candidate_count', count(*) from normalized
union all
select 'missing_candidate_id', count(*) from normalized where candidate_record_id is null
union all
select 'duplicate_candidate_id', count(*) from (select tenant_id,candidate_record_id from normalized where candidate_record_id is not null group by tenant_id,candidate_record_id having count(*)>1) duplicates
union all
select 'missing_candidate_name', count(*) from normalized where full_name is null
union all
select 'missing_candidate_record_code', count(*) from normalized where record_code is null
union all
select 'invalid_email_format', count(*) from normalized
where email_normalized is not null
  and email_normalized !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
union all
select 'duplicate_record_code_groups', count(*) from duplicate_codes
union all
select 'duplicate_email_groups', count(*) from duplicate_emails
union all
select 'captured_consent_missing_or_invalid_date', count(*) from normalized
where consent_status = 'Captured'
  and (consent_date is null or consent_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
union all
select 'invalid_consent_status', count(*) from normalized
where consent_status not in ('Not captured', 'Captured', 'Withdrawn')
union all
select 'withdrawn_consent_missing_timestamp', count(*)
from workspace_candidates
where coalesce(nullif(trim(candidate->>'consentStatus'), ''), 'Not captured') = 'Withdrawn'
  and coalesce(candidate->>'consentWithdrawnAt', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
union all
select 'orphan_submission_candidate_references', count(*)
from public.submissions s
where not exists (
  select 1 from workspace_candidates wc
  where wc.tenant_id = s.tenant_id and wc.candidate->>'id' = s.candidate_record_id
)
union all
select 'orphan_pipeline_event_candidate_references', count(*)
from public.pipeline_events e
where not exists (
  select 1 from workspace_candidates wc
  where wc.tenant_id = e.tenant_id and wc.candidate->>'id' = e.candidate_record_id
);
