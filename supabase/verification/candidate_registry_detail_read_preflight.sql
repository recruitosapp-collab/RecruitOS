-- Read-only prerequisites for the candidate detail read RPC.
select
  to_regclass('public.agencies') is not null as agencies_available,
  to_regclass('public.workspace_stores') is not null as workspace_stores_available,
  to_regclass('public.candidates') is not null as candidates_available,
  to_regclass('public.candidate_skills') is not null as candidate_skills_available,
  to_regclass('public.candidate_employments') is not null as candidate_employments_available,
  to_regclass('public.candidate_education') is not null as candidate_education_available,
  to_regclass('public.candidate_events') is not null as candidate_events_available;
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name in ('candidates', 'candidate_skills', 'candidate_employments', 'candidate_education', 'candidate_events', 'workspace_stores')
  and column_name in (
    'tenant_id', 'candidate_record_id', 'profile_snapshot', 'record_code', 'full_name',
    'role_title', 'email', 'phone', 'location', 'experience_text', 'source', 'status',
    'recruiter_id', 'recruiter_name', 'vendor_id', 'vendor_name', 'consent_status',
    'consent_date', 'consent_withdrawn_at', 'retention_until', 'needs_review',
    'created_at', 'created_by', 'updated_at', 'updated_by', 'skill_key', 'skill_label',
    'position', 'details', 'event_id', 'action', 'changed_fields', 'actor_id', 'actor_name',
    'occurred_at', 'store_key', 'payload'
  )
order by table_name, ordinal_position;
