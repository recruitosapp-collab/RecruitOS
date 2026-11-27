import { buildCandidateWorkflowPayload } from './candidateRegistryPersistence.js'
import { toInterviewPersistenceRows } from './interviewPersistence.js'

const asArray = (value, label) => {
  if (!Array.isArray(value)) throw new Error('RecruitOS ' + label + ' must be an array.')
  return value
}

/**
 * Build one atomic payload for candidate/profile, submission, interview,
 * placement, offer, replacement and recruiter-incentive changes. The SQL RPC
 * composes the existing module RPCs in one PostgreSQL transaction.
 */
export function buildCandidateCoreWorkflowPayload(input = {}) {
  const actorId = String(input.actorId || '').trim()
  if (!actorId || actorId.length > 120) throw new Error('RecruitOS candidate core workflow actor is invalid.')
  if (typeof input.projectRequirements !== 'boolean') throw new Error('RecruitOS requirement projection flag is invalid.')
  const interviews = asArray(input.interviews || [], 'interviews')
  const interviewEvents = asArray(input.interviewEvents || [], 'interview events')
  const placementRows = asArray(input.placementRows || [], 'placement rows')
  const offerDocumentRows = asArray(input.offerDocumentRows || [], 'offer document rows')
  const offerDocumentEvents = asArray(input.offerDocumentEvents || [], 'offer document events')
  const guaranteeRows = asArray(input.guaranteeRows || [], 'replacement guarantee rows')
  const guaranteeEvents = asArray(input.guaranteeEvents || [], 'replacement guarantee events')
  const deletedPlacementIds = asArray(input.deletedPlacementIds || [], 'deleted placement IDs')
  const incentiveRows = asArray(input.incentiveRows || [], 'recruiter incentive rows')
  const incentiveEvents = asArray(input.incentiveEvents || [], 'recruiter incentive events')

  if (interviews.length && !interviewEvents.length) {
    throw new Error('RecruitOS interview event payload is incomplete.')
  }
  if (interviewEvents.length && !interviews.length) {
    throw new Error('RecruitOS changed interviews are required for interview events.')
  }
  if (incentiveRows.length !== incentiveEvents.length) {
    throw new Error('RecruitOS recruiter incentive event payload is incomplete.')
  }
  if (deletedPlacementIds.some((id) => typeof id !== 'string' || !id.trim() || id.length > 128)) {
    throw new Error('RecruitOS deleted placement IDs are invalid.')
  }

  const { interviewRows, interviewEventRows } = interviewEvents.length
    ? toInterviewPersistenceRows({ interviews, events: interviewEvents })
    : { interviewRows: [], interviewEventRows: [] }

  return {
    ...buildCandidateWorkflowPayload(input),
    p_actor_id: actorId,
    p_project_requirements: input.projectRequirements,
    p_interviews: interviewRows,
    p_interview_events: interviewEventRows,
    p_placements: placementRows,
    p_offer_documents: offerDocumentRows,
    p_offer_document_events: offerDocumentEvents,
    p_guarantees: guaranteeRows,
    p_guarantee_events: guaranteeEvents,
    p_deleted_placement_ids: deletedPlacementIds,
    p_recruiter_incentives: incentiveRows,
    p_recruiter_incentive_events: incentiveEvents,
  }
}
