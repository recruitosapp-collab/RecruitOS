-- Read-only, PII-minimised requirement registry preflight.
with workspaces as (
  select tenant_id, case when jsonb_typeof(payload -> 'requirements')='array' then payload -> 'requirements' else '[]'::jsonb end as requirements
  from public.workspace_stores where store_key='workspace'
),
rows as (
  select w.tenant_id,x.value as requirement from workspaces w cross join lateral jsonb_array_elements(w.requirements) x(value)
),
checked as (
  select tenant_id,nullif(trim(requirement ->> 'id'),'') requirement_id,nullif(trim(requirement ->> 'recordCode'),'') requirement_code,
    nullif(trim(requirement ->> 'clientId'),'') client_id,nullif(trim(requirement ->> 'agreementId'),'') agreement_id,
    case when coalesce(requirement ->> 'agreementVersion','') ~ '^[0-9]+$' then (requirement ->> 'agreementVersion')::integer end agreement_version,
    nullif(trim(requirement ->> 'role'),'') title,coalesce(requirement ->> 'status','Active') status,requirement
  from rows
),
duplicate_codes as (select tenant_id,lower(requirement_code) code from checked where requirement_code is not null group by tenant_id,lower(requirement_code) having count(*)>1),
duplicate_ids as (select tenant_id,requirement_id from checked where requirement_id is not null group by tenant_id,requirement_id having count(*)>1)
select w.tenant_id,jsonb_array_length(w.requirements) total_requirements,
  count(*) filter(where c.requirement is not null and c.requirement_id is null) missing_ids,
  count(*) filter(where c.requirement is not null and c.requirement_code is null) missing_codes,
  count(*) filter(where c.requirement is not null and c.client_id is null) missing_client_ids,
  count(*) filter(where c.client_id is not null and cl.client_id is null) orphan_client_links,
  count(*) filter(where c.agreement_id is not null and (c.agreement_version is null or av.version_no is null)) missing_agreement_versions,
  count(*) filter(where c.agreement_id is not null and a.client_id is distinct from c.client_id) cross_client_agreement_links,
  count(*) filter(where c.agreement_id is not null and av.terms_snapshot is not null and av.terms_snapshot is distinct from c.requirement -> 'agreementSnapshot') mismatched_agreement_terms,
  count(*) filter(where c.agreement_id is not null and (nullif(c.requirement ->> 'agreementLinkedAt','') is null or nullif(c.requirement ->> 'agreementLinkedById','') is null)) missing_link_attribution,
  count(*) filter(where c.agreement_id is null and (nullif(c.requirement ->> 'agreementName','') is not null or nullif(c.requirement -> 'agreementSnapshot','null'::jsonb) is not null)) orphan_agreement_snapshots,
  count(*) filter(where c.requirement is not null and c.title is null) missing_titles,
  count(*) filter(where c.requirement is not null and c.status not in ('Active','Open','In Progress','Candidates Submitted','Interview','Offer','On Hold','Filled','Closed','Cancelled')) invalid_statuses,
  (select count(*) from duplicate_codes d where d.tenant_id=w.tenant_id) duplicate_codes,
  (select count(*) from duplicate_ids d where d.tenant_id=w.tenant_id) duplicate_ids
from workspaces w left join checked c on c.tenant_id=w.tenant_id
left join public.clients cl on cl.tenant_id=c.tenant_id and cl.client_id=c.client_id
left join public.agreements a on a.tenant_id=c.tenant_id and a.agreement_id=c.agreement_id
left join public.agreement_versions av on av.tenant_id=c.tenant_id and av.agreement_id=c.agreement_id and av.version_no=c.agreement_version
group by w.tenant_id,w.requirements order by w.tenant_id;
