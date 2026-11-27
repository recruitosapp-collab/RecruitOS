-- RecruitOS Render tenant-binding verification (read-only).
-- Run with psql from a trusted workstation using a read-only Supabase DB role.
-- The Render tenant UUID is read from the process environment and is never
-- selected or printed. Only MATCH/NO_MATCH, a SHA-256 fingerprint and counts
-- are returned. This script does not mutate database rows or schema.
--
-- Example (bash):
--   read -rs -p "Render RECRUITOS_TENANT_ID (hidden): " RECRUITOS_TENANT_ID; echo
--   export RECRUITOS_TENANT_ID
--   psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/verification/render_tenant_binding_check.sql
--   unset RECRUITOS_TENANT_ID
--
-- Keep DATABASE_URL and RECRUITOS_TENANT_ID in the local environment only.
-- Do not echo them, paste them into chat, or commit them.

\set ON_ERROR_STOP on
\getenv render_tenant_id RECRUITOS_TENANT_ID
\if :{?render_tenant_id}
with supplied as materialized (
  select :'render_tenant_id'::uuid as tenant_id
),
matched as materialized (
  select a.id
  from public.agencies a
  join supplied s on s.tenant_id = a.id
),
candidate as (
  select id from matched
  union all
  select null::uuid where not exists (select 1 from matched)
)
select
  case when candidate.id is null then 'NO_MATCH' else 'MATCH' end as binding_status,
  case
    when candidate.id is null then null
    else encode(
      extensions.digest(convert_to(candidate.id::text, 'UTF8'), 'sha256'),
      'hex'
    )
  end as tenant_sha256_fingerprint,
  (select count(*)::int from public.workspace_stores s where s.tenant_id = candidate.id) as store_count,
  (select count(*)::int from public.workspace_memberships m where m.tenant_id = candidate.id) as membership_count,
  (
    select count(*)::int
    from public.workspace_memberships m
    where m.tenant_id = candidate.id and m.status = 'active'
  ) as active_membership_count,
  (select count(*)::int from public.recruitos_sessions s where s.tenant_id = candidate.id) as durable_session_count,
  (select count(*)::int from public.ai_credit_ledger l where l.tenant_id = candidate.id) as ai_credit_ledger_entry_count
from candidate;
\else
  \echo 'RECRUITOS_TENANT_ID is not set in this psql process; no tenant was matched.'
  \quit 2
\endif
