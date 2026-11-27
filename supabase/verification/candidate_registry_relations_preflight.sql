-- Read-only candidate/requirements/client relational-link preflight.
select 'submissions_requirement_registry_fk' as check_name, count(*) as orphan_count
from public.submissions s left join public.requirements r on r.tenant_id=s.tenant_id and r.requirement_id=s.requirement_record_id
where r.requirement_id is null
union all
select 'submissions_client_registry_fk', count(*)
from public.submissions s left join public.clients c on c.tenant_id=s.tenant_id and c.client_id=s.client_record_id
where s.client_record_id is not null and c.client_id is null
union all
select 'pipeline_events_requirement_registry_fk', count(*)
from public.pipeline_events e left join public.requirements r on r.tenant_id=e.tenant_id and r.requirement_id=e.requirement_record_id
where r.requirement_id is null
union all
select 'pipeline_events_client_registry_fk', count(*)
from public.pipeline_events e left join public.clients c on c.tenant_id=e.tenant_id and c.client_id=e.client_record_id
where e.client_record_id is not null and c.client_id is null
union all
select 'interviews_candidate_registry_fk', count(*)
from public.interviews i left join public.candidates c on c.tenant_id=i.tenant_id and c.candidate_id=i.candidate_record_id
where c.candidate_id is null
union all
select 'interviews_requirement_registry_fk', count(*)
from public.interviews i left join public.requirements r on r.tenant_id=i.tenant_id and r.requirement_id=i.requirement_record_id
where i.requirement_record_id is not null and r.requirement_id is null
union all
select 'interviews_client_registry_fk', count(*)
from public.interviews i left join public.clients c on c.tenant_id=i.tenant_id and c.client_id=i.client_record_id
where i.client_record_id is not null and c.client_id is null
union all
select 'interview_events_candidate_registry_fk', count(*)
from public.interview_events e left join public.candidates c on c.tenant_id=e.tenant_id and c.candidate_id=e.candidate_record_id
where c.candidate_id is null
union all
select 'interview_events_requirement_registry_fk', count(*)
from public.interview_events e left join public.requirements r on r.tenant_id=e.tenant_id and r.requirement_id=e.requirement_record_id
where e.requirement_record_id is not null and r.requirement_id is null
union all
select 'interview_events_client_registry_fk', count(*)
from public.interview_events e left join public.clients c on c.tenant_id=e.tenant_id and c.client_id=e.client_record_id
where e.client_record_id is not null and c.client_id is null
union all
select 'placements_candidate_registry_fk', count(*)
from public.placements p left join public.candidates c on c.tenant_id=p.tenant_id and c.candidate_id=p.candidate_record_id
where c.candidate_id is null
union all
select 'placements_requirement_registry_fk', count(*)
from public.placements p left join public.requirements r on r.tenant_id=p.tenant_id and r.requirement_id=p.requirement_record_id
where p.requirement_record_id is not null and r.requirement_id is null
union all
select 'placements_client_registry_fk', count(*)
from public.placements p left join public.clients c on c.tenant_id=p.tenant_id and c.client_id=p.client_record_id
where c.client_id is null
union all
select 'replacement_guarantees_candidate_registry_fk', count(*)
from public.replacement_guarantees g left join public.candidates c on c.tenant_id=g.tenant_id and c.candidate_id=g.candidate_record_id
where c.candidate_id is null
union all
select 'replacement_guarantees_requirement_registry_fk', count(*)
from public.replacement_guarantees g left join public.requirements r on r.tenant_id=g.tenant_id and r.requirement_id=g.requirement_record_id
where g.requirement_record_id is not null and r.requirement_id is null
union all
select 'replacement_guarantees_client_registry_fk', count(*)
from public.replacement_guarantees g left join public.clients c on c.tenant_id=g.tenant_id and c.client_id=g.client_record_id
where c.client_id is null
union all
select 'recruiter_incentives_candidate_registry_fk', count(*)
from public.recruiter_incentives i left join public.candidates c on c.tenant_id=i.tenant_id and c.candidate_id=i.candidate_record_id
where c.candidate_id is null
order by check_name;
