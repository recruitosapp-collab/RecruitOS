-- RecruitOS legacy tenant-registry data-mapping preflight.
-- READ ONLY: run only after tenant_registry_preflight.sql confirms that
-- agencies, workspace_stores, and workspace_memberships exist with the expected
-- column types. This query does not apply or simulate any migration.
--
-- FAIL rows indicate source records the reconciliation migration would orphan
-- or silently discard through its tenant join / ON CONFLICT handling.
-- REVIEW_REQUIRED rows are intentional lossy mappings that need an owner-led
-- decision before migration (non-UUID user IDs, fallback roles, inactive states).

with membership_source as (
  select
    tenant_id,
    user_id,
    role_key,
    status,
    case
      when user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then user_id::uuid
      else null
    end as app_user_id
  from public.workspace_memberships
),
duplicate_mappable_memberships as (
  select tenant_id, app_user_id
  from membership_source
  where app_user_id is not null
  group by tenant_id, app_user_id
  having count(*) > 1
),
checks(category, object_name, row_count, nonzero_status, detail) as (
  select
    'orphan_workspace_stores',
    'workspace_stores.tenant_id',
    count(*)::bigint,
    'FAIL',
    'Workspace store rows whose tenant_id has no matching agencies.id would not receive a registry tenant.'
  from public.workspace_stores ws
  where not exists (
    select 1 from public.agencies a where a.id = ws.tenant_id
  )

  union all

  select
    'orphan_workspace_memberships',
    'workspace_memberships.tenant_id',
    count(*)::bigint,
    'FAIL',
    'Membership rows whose tenant_id has no matching agencies.id are skipped by the reconciliation join.'
  from public.workspace_memberships wm
  where not exists (
    select 1 from public.agencies a where a.id = wm.tenant_id
  )

  union all

  select
    'duplicate_mappable_memberships',
    'workspace_memberships(tenant_id,user_id::uuid)',
    count(*)::bigint,
    'FAIL',
    'Duplicate tenant/user keys would be collapsed by ON CONFLICT DO NOTHING without a deterministic role/status winner.'
  from duplicate_mappable_memberships

  union all

  select
    'non_uuid_membership_user_ids',
    'workspace_memberships.user_id',
    count(*)::bigint,
    'REVIEW_REQUIRED',
    'Non-UUID user IDs are intentionally excluded by the registry reconciliation migration and need a documented mapping or explicit exclusion.'
  from membership_source
  where app_user_id is null

  union all

  select
    'fallback_membership_roles',
    'workspace_memberships.role_key',
    count(*)::bigint,
    'REVIEW_REQUIRED',
    'Unrecognized role keys are mapped to recruiter by the migration. Confirm that this least-privilege fallback is acceptable.'
  from membership_source
  where lower(coalesce(role_key, '')) not in (
    'owner', 'admin', 'administrator', 'recruiter', 'viewer', 'read-only', 'readonly'
  )

  union all

  select
    'non_active_membership_statuses',
    'workspace_memberships.status',
    count(*)::bigint,
    'REVIEW_REQUIRED',
    'Every status other than active is mapped to disabled. Review the source values before accepting that downgrade.'
  from membership_source
  where lower(coalesce(status, '')) <> 'active'
)
select
  category,
  object_name,
  case when row_count = 0 then 'PASS' else nonzero_status end as status,
  case
    when row_count = 0 then detail || ' None found.'
    else detail || format(' Found %s row(s)/duplicate group(s).', row_count)
  end as detail
from checks
order by
  case
    when row_count > 0 and nonzero_status = 'FAIL' then 1
    when row_count > 0 and nonzero_status = 'REVIEW_REQUIRED' then 2
    else 3
  end,
  category,
  object_name;
