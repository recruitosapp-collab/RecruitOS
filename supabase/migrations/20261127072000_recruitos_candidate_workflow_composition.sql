-- Candidate profile + submission/interview/placement composition.
-- Additive only: existing migration history is not rewritten. This migration is
-- applied only after candidate registry, candidate pipeline, interview,
-- placement and recruiter-incentive migrations are present.

do $$
begin
  if to_regprocedure('public.recruitos_guard_submission_mutation()') is null
    or to_regprocedure('public.recruitos_reject_pipeline_event_mutation()') is null
    or to_regprocedure('public.recruitos_record_candidate_pipeline(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_guard_interview_mutation()') is null
    or to_regprocedure('public.recruitos_reject_interview_event_mutation()') is null
    or to_regprocedure('public.recruitos_record_recruitment_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_record_candidate_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_record_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)') is null then
    raise exception 'RecruitOS candidate workflow composition prerequisites are missing; apply the candidate, pipeline, interview and placement parent migrations first';
  end if;
end;
$$;

-- Pin legacy pipeline/interview SECURITY DEFINER functions to a non-writable
-- search path. All application relations and auth.role() references are
-- schema-qualified in their source definitions.
alter function public.recruitos_guard_submission_mutation() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_reject_pipeline_event_mutation() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_record_candidate_pipeline(uuid,jsonb,jsonb,jsonb,jsonb,jsonb) set search_path = pg_catalog, pg_temp;
alter function public.recruitos_guard_interview_mutation() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_reject_interview_event_mutation() set search_path = pg_catalog, pg_temp;
alter function public.recruitos_record_recruitment_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) set search_path = pg_catalog, pg_temp;
alter function public.recruitos_record_candidate_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) set search_path = pg_catalog, pg_temp;

revoke all on function public.recruitos_guard_submission_mutation() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_reject_pipeline_event_mutation() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_guard_interview_mutation() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_reject_interview_event_mutation() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_record_candidate_pipeline(uuid,jsonb,jsonb,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_record_candidate_pipeline(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;
revoke all on function public.recruitos_record_recruitment_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_record_recruitment_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;
revoke all on function public.recruitos_record_candidate_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_record_candidate_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;

create or replace function public.recruitos_record_candidate_recruitment_workflow(
  p_tenant_id uuid,
  p_expected_workspace jsonb,
  p_workspace jsonb,
  p_audit_events jsonb,
  p_candidates jsonb,
  p_candidate_skills jsonb,
  p_candidate_employments jsonb,
  p_candidate_education jsonb,
  p_candidate_events jsonb,
  p_submissions jsonb,
  p_pipeline_events jsonb,
  p_interviews jsonb,
  p_interview_events jsonb
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_candidate_result jsonb;
  v_result jsonb;
  v_reason text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS candidate recruitment composition is service-role only' using errcode = '42501';
  end if;
  if jsonb_typeof(p_interviews) is distinct from 'array'
    or jsonb_typeof(p_interview_events) is distinct from 'array'
    or (jsonb_array_length(p_interviews) > 0 and jsonb_array_length(p_interview_events) = 0)
    or (jsonb_array_length(p_interview_events) > 0 and jsonb_array_length(p_interviews) = 0) then
    raise exception 'RecruitOS candidate recruitment composition payload is invalid' using errcode = '22023';
  end if;

  begin
    v_candidate_result := public.recruitos_record_candidate_workflow(
      p_tenant_id, p_expected_workspace, p_workspace, p_audit_events,
      p_candidates, p_candidate_skills, p_candidate_employments, p_candidate_education,
      p_candidate_events, p_submissions, p_pipeline_events
    );
    if coalesce((v_candidate_result->>'saved')::boolean, false) is not true then
      v_reason := coalesce(v_candidate_result->>'reason', 'candidate_conflict');
      raise exception 'RecruitOS candidate registry compare-and-swap conflict' using errcode = '40001';
    end if;

    if jsonb_array_length(p_interview_events) > 0 then
      -- Candidate RPC has already committed the shared workspace snapshot and
      -- any pipeline events inside this transaction. The interview RPC now
      -- observes that exact snapshot and appends no duplicate audit events.
      v_result := public.recruitos_record_recruitment_workflow(
        p_tenant_id, p_workspace, p_workspace, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
        p_interviews, p_interview_events
      );
      if coalesce((v_result->>'saved')::boolean, false) is not true then
        v_reason := coalesce(v_result->>'reason', 'interview_conflict');
        raise exception 'RecruitOS interview composition conflict' using errcode = '40001';
      end if;
    else
      v_result := v_candidate_result;
    end if;

    return jsonb_build_object(
      'saved', true,
      'duplicate', coalesce((v_candidate_result->>'duplicate')::boolean, false)
        or coalesce((v_result->>'duplicate')::boolean, false)
    );
  exception when serialization_failure then
    -- The exception block is a subtransaction: candidate/profile/pipeline
    -- writes are rolled back if the subsequent interview write conflicts.
    return jsonb_build_object('saved', false, 'reason', coalesce(v_reason, 'conflict'));
  end;
end;
$$;

create or replace function public.recruitos_record_candidate_placement_workflow(
  p_tenant_id uuid,
  p_expected_workspace jsonb,
  p_workspace jsonb,
  p_audit_events jsonb,
  p_candidates jsonb,
  p_candidate_skills jsonb,
  p_candidate_employments jsonb,
  p_candidate_education jsonb,
  p_candidate_events jsonb,
  p_submissions jsonb,
  p_pipeline_events jsonb,
  p_interviews jsonb,
  p_interview_events jsonb,
  p_placements jsonb,
  p_offer_documents jsonb,
  p_offer_document_events jsonb,
  p_guarantees jsonb,
  p_guarantee_events jsonb,
  p_deleted_placement_ids jsonb,
  p_recruiter_incentives jsonb,
  p_recruiter_incentive_events jsonb
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_candidate_result jsonb;
  v_result jsonb;
  v_reason text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS candidate placement composition is service-role only' using errcode = '42501';
  end if;
  if jsonb_typeof(p_interviews) is distinct from 'array'
    or jsonb_typeof(p_interview_events) is distinct from 'array'
    or jsonb_typeof(p_placements) is distinct from 'array'
    or jsonb_typeof(p_offer_documents) is distinct from 'array'
    or jsonb_typeof(p_offer_document_events) is distinct from 'array'
    or jsonb_typeof(p_guarantees) is distinct from 'array'
    or jsonb_typeof(p_guarantee_events) is distinct from 'array'
    or jsonb_typeof(p_deleted_placement_ids) is distinct from 'array'
    or jsonb_typeof(p_recruiter_incentives) is distinct from 'array'
    or jsonb_typeof(p_recruiter_incentive_events) is distinct from 'array'
    or (jsonb_array_length(p_interviews) > 0 and jsonb_array_length(p_interview_events) = 0)
    or (jsonb_array_length(p_interview_events) > 0 and jsonb_array_length(p_interviews) = 0) then
    raise exception 'RecruitOS candidate placement composition payload is invalid' using errcode = '22023';
  end if;

  begin
    v_candidate_result := public.recruitos_record_candidate_workflow(
      p_tenant_id, p_expected_workspace, p_workspace, p_audit_events,
      p_candidates, p_candidate_skills, p_candidate_employments, p_candidate_education,
      p_candidate_events, p_submissions, p_pipeline_events
    );
    if coalesce((v_candidate_result->>'saved')::boolean, false) is not true then
      v_reason := coalesce(v_candidate_result->>'reason', 'candidate_conflict');
      raise exception 'RecruitOS candidate registry compare-and-swap conflict' using errcode = '40001';
    end if;

    -- Candidate/profile/pipeline writes and placement/interview/incentive writes
    -- execute in one PostgreSQL transaction. The nested placement RPC sees the
    -- just-written workspace snapshot and receives an empty audit/pipeline
    -- delta so history is not appended twice.
    v_result := public.recruitos_record_placement_workflow(
      p_tenant_id, p_workspace, p_workspace, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
      p_interviews, p_interview_events, p_placements, p_offer_documents,
      p_offer_document_events, p_guarantees, p_guarantee_events,
      p_deleted_placement_ids, p_recruiter_incentives, p_recruiter_incentive_events
    );
    if coalesce((v_result->>'saved')::boolean, false) is not true then
      v_reason := coalesce(v_result->>'reason', 'placement_conflict');
      raise exception 'RecruitOS placement composition conflict' using errcode = '40001';
    end if;

    return jsonb_build_object(
      'saved', true,
      'duplicate', coalesce((v_candidate_result->>'duplicate')::boolean, false)
        or coalesce((v_result->>'duplicate')::boolean, false)
    );
  exception when serialization_failure then
    -- Roll back the candidate projection as well as downstream placement,
    -- offer, guarantee, interview and recruiter-incentive writes on conflict.
    return jsonb_build_object('saved', false, 'reason', coalesce(v_reason, 'conflict'));
  end;
end;
$$;

revoke all on function public.recruitos_record_candidate_recruitment_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_record_candidate_recruitment_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;
revoke all on function public.recruitos_record_candidate_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_record_candidate_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;

comment on function public.recruitos_record_candidate_recruitment_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) is
  'Atomically persists candidate profile and pipeline projections followed by interview changes under one tenant workspace snapshot.';
comment on function public.recruitos_record_candidate_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) is
  'Atomically persists candidate profile/pipeline, interview, offer, placement, replacement guarantee and recruiter incentive projections under one tenant workspace snapshot.';
