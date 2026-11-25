const CONSENT_STATUSES = new Set(['Not captured', 'Captured', 'Withdrawn'])
const ACTIVE_SUBMISSION_STAGES = new Set(['Submitted', 'Screening', 'Shortlisted', 'Interview', 'Offer'])

const rows = (value, label) => {
  if (value == null) return []
  if (!Array.isArray(value)) throw new Error(`${label} must be a list.`)
  return value
}
const idOf = (value) => value == null ? '' : String(value)
const changed = (before, after) => JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)
const consentStatusOf = (candidate) => String(candidate?.consentStatus || 'Not captured').trim() || 'Not captured'
const VALID_SUBMISSION_STAGES = new Set(['Submitted', 'Screening', 'Shortlisted', 'Interview', 'Offer', 'Placed', 'Rejected', 'Withdrawn'])
const PIPELINE_STAGES = ['Submitted', 'Screening', 'Shortlisted', 'Interview', 'Offer', 'Placed']

function onlyWithdrawalTransition(previous, next) {
  if (!ACTIVE_SUBMISSION_STAGES.has(previous?.stage) || next?.stage !== 'Withdrawn') return false
  const allowedFields = new Set(['stage', 'updatedAt', 'stageHistory'])
  const keys = new Set([...Object.keys(previous || {}), ...Object.keys(next || {})])
  return [...keys].every((key) => allowedFields.has(key) || !changed(previous?.[key], next?.[key]))
}

function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function dateOnlyFromTimestamp(value) {
  if (typeof value !== 'string') return ''
  const dateOnly = value.slice(0, 10)
  return validDateOnly(dateOnly) ? dateOnly : ''
}

export function validateCandidateConsentWorkspace(nextWorkspace, previousWorkspace = null) {
  try {
    const candidates = rows(nextWorkspace?.candidates, 'Candidates')
    const previousCandidates = rows(previousWorkspace?.candidates, 'Previous candidates')
    const previousById = new Map(previousCandidates.filter((candidate) => candidate?.id != null).map((candidate) => [idOf(candidate.id), candidate]))
    const seenCandidateIds = new Set()

    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return 'A candidate record is invalid.'
      const candidateId = idOf(candidate.id).trim()
      if (!candidateId) return 'Every candidate must have a record ID before consent can be validated.'
      if (seenCandidateIds.has(candidateId)) return 'Candidate record IDs must be unique within the workspace.'
      seenCandidateIds.add(candidateId)

      const nextStatus = consentStatusOf(candidate)
      if (!CONSENT_STATUSES.has(nextStatus)) return 'Choose a valid candidate consent status.'
      const previous = previousById.get(candidateId)
      const previousStatus = previous ? consentStatusOf(previous) : 'Not captured'
      const isNew = !previous
      const consentDateChanged = !previous || changed(previous.consentDate, candidate.consentDate)

      if (nextStatus === 'Captured' && (isNew || previousStatus !== 'Captured' || consentDateChanged) && !validDateOnly(candidate.consentDate)) {
        return 'Captured candidate consent must include a valid calendar consent date.'
      }
      if (previous && previousStatus === 'Captured' && nextStatus === 'Captured'
        && consentDateChanged && validDateOnly(previous.consentDate)) {
        return 'A captured consent date cannot be rewritten. Record withdrawal and capture fresh consent to change it.'
      }
      if (previous && previousStatus === 'Captured' && nextStatus === 'Not captured') {
        return 'Captured consent cannot be reset to Not captured. Record the candidate withdrawal instead.'
      }
      if (previous && previousStatus === 'Withdrawn' && nextStatus === 'Not captured') {
        return 'A candidate with withdrawn consent can resume processing only after fresh consent is captured.'
      }
      if (previous && previousStatus !== 'Not captured' && nextStatus === 'Withdrawn' && consentDateChanged) {
        return 'The original consent date cannot be changed when consent is withdrawn.'
      }
      if (previous && previousStatus === 'Withdrawn' && nextStatus === 'Captured') {
        const withdrawnDate = dateOnlyFromTimestamp(previous.consentWithdrawnAt)
        if (withdrawnDate && candidate.consentDate < withdrawnDate) {
          return 'The new consent date cannot be earlier than the recorded withdrawal date.'
        }
        if (!withdrawnDate && String(candidate.consentDate || '') === String(previous.consentDate || '')) {
          return 'Re-consent must use a new consent date; the earlier consent date cannot be reused.'
        }
      }

      const nextSubmissions = rows(candidate.submissions, 'Candidate submissions')
      const previousSubmissions = rows(previous?.submissions, 'Previous candidate submissions')
      const previousSubmissionsById = new Map(previousSubmissions.filter((submission) => submission?.id != null).map((submission) => [idOf(submission.id), submission]))
      const previousAnonymous = previousSubmissions.filter((submission) => submission?.id == null)
      let anonymousIndex = 0
      const seenSubmissionIds = new Set()
      const previousRequirementIds = new Set(previousSubmissions.map((submission) => idOf(submission?.requirementId).trim()).filter(Boolean))
      const seenNewRequirementIds = new Set()
      const requirementIds = new Set(rows(nextWorkspace?.requirements, 'Requirements').map((requirement) => idOf(requirement?.id)).filter(Boolean))

      for (const submission of nextSubmissions) {
        if (!submission || typeof submission !== 'object' || Array.isArray(submission)) return 'A candidate submission record is invalid.'
        const submissionId = idOf(submission.id).trim()
        if (submissionId && seenSubmissionIds.has(submissionId)) return 'Candidate submission IDs must be unique within a candidate.'
        if (submissionId) seenSubmissionIds.add(submissionId)
        const earlier = submissionId ? previousSubmissionsById.get(submissionId) : previousAnonymous[anonymousIndex++]
        if (!earlier) {
          if (!submissionId) return 'Every new candidate submission must have a unique record ID.'
          if (nextStatus !== 'Captured' || !validDateOnly(candidate.consentDate)) {
            return 'A valid, dated Captured consent is required before creating a requirement submission.'
          }
          const requirementId = idOf(submission.requirementId).trim()
          if (!requirementId || !requirementIds.has(requirementId)) return 'A new candidate submission must link to an existing requirement in this workspace.'
          const previousForRequirement = previousSubmissions.filter((item) => idOf(item?.requirementId) === requirementId)
          if (previousForRequirement.some((item) => item.stage !== 'Withdrawn') || seenNewRequirementIds.has(requirementId)) {
            return 'This candidate already has a submission for the selected requirement.'
          }
          if (submission.stage !== 'Submitted') return 'New candidate submissions must start at Submitted.'
          if (!VALID_SUBMISSION_STAGES.has(submission.stage)) return 'Choose a valid candidate submission stage.'
          seenNewRequirementIds.add(requirementId)
        } else {
          if (changed(earlier.requirementId, submission.requirementId)) return 'An existing candidate submission cannot be reassigned to another requirement.'
          if (changed(earlier.stage, submission.stage)) {
            if (!VALID_SUBMISSION_STAGES.has(submission.stage)) return 'Choose a valid candidate submission stage.'
            if (['Rejected', 'Withdrawn', 'Placed'].includes(earlier.stage)) return 'A closed or placed candidate submission cannot be reopened or progressed.'
            const earlierIndex = PIPELINE_STAGES.indexOf(earlier.stage)
            const nextIndex = PIPELINE_STAGES.indexOf(submission.stage)
            if (nextIndex >= 0 && earlierIndex >= 0 && nextIndex < earlierIndex) return 'Candidate submission stages cannot move backwards.'
          }
          if (changed(earlier, submission) && nextStatus !== 'Captured' && !onlyWithdrawalTransition(earlier, submission)) {
            return 'A candidate without active consent cannot progress or edit a submission. Only an active submission may be moved to Withdrawn.'
          }
        }
      }
    }
    return ''
  } catch (error) {
    return error?.message || 'Candidate consent data is invalid.'
  }
}

export function applyCandidateConsentAudit(nextWorkspace, previousWorkspace, actor, now = new Date().toISOString()) {
  const previousCandidates = rows(previousWorkspace?.candidates, 'Previous candidates')
  const previousById = new Map(previousCandidates.filter((candidate) => candidate?.id != null).map((candidate) => [idOf(candidate.id), candidate]))
  const actorId = idOf(actor?.id)
  const actorLabel = String(actor?.name || actor?.email || actorId || 'Workspace user')

  return {
    ...nextWorkspace,
    candidates: rows(nextWorkspace?.candidates, 'Candidates').map((candidate) => {
      const previous = previousById.get(idOf(candidate?.id))
      const previousStatus = previous ? consentStatusOf(previous) : ''
      const nextStatus = consentStatusOf(candidate)
      const history = Array.isArray(previous?.consentHistory) ? previous.consentHistory : []
      const next = {
        ...candidate,
        consentHistory: history,
        consentWithdrawnAt: previous?.consentWithdrawnAt || '',
        consentReinstatedAt: previous?.consentReinstatedAt || '',
        consentReinstatedBy: previous?.consentReinstatedBy || '',
      }

      if (!previous) {
        if (nextStatus === 'Captured' || nextStatus === 'Withdrawn') {
          next.consentHistory = [{
            status: nextStatus,
            recordedAt: now,
            recordedBy: actorId,
            consentDate: nextStatus === 'Captured' ? candidate.consentDate : null,
            source: 'initial_record',
          }]
        } else {
          next.consentHistory = []
        }
        if (nextStatus === 'Withdrawn') next.consentWithdrawnAt = now
      } else if (previousStatus !== nextStatus) {
        const event = { status: nextStatus, recordedAt: now, recordedBy: actorId }
        if (nextStatus === 'Withdrawn') {
          next.consentWithdrawnAt = now
          next.consentHistory = [...history, event]
        } else if (nextStatus === 'Captured') {
          next.consentHistory = [...history, { ...event, consentDate: candidate.consentDate }]
          if (previousStatus === 'Withdrawn') {
            next.consentReinstatedAt = now
            next.consentReinstatedBy = actorId
          }
        } else {
          next.consentHistory = [...history, event]
        }
      }

      if (nextStatus !== 'Captured' && Array.isArray(candidate.submissions)) {
        const previousSubmissionsById = new Map(rows(previous?.submissions, 'Previous candidate submissions')
          .filter((submission) => submission?.id != null)
          .map((submission) => [idOf(submission.id), submission]))
        next.submissions = candidate.submissions.map((submission) => {
          const previousSubmission = submission?.id == null ? null : previousSubmissionsById.get(idOf(submission.id))
          const transitionedByClient = previousSubmission && ACTIVE_SUBMISSION_STAGES.has(previousSubmission.stage) && submission.stage === 'Withdrawn'
          if (!ACTIVE_SUBMISSION_STAGES.has(submission.stage) && !transitionedByClient) return submission
          const stageHistory = Array.isArray(submission.stageHistory) ? submission.stageHistory : []
          const lastEntry = stageHistory.at(-1)
          const serverEntry = { stage: 'Withdrawn', at: now, by: actorLabel, reason: 'Candidate consent unavailable' }
          const replaceClientEntry = transitionedByClient && lastEntry?.stage === 'Withdrawn'
            && lastEntry?.reason === 'Candidate consent withdrawn'
          return {
            ...submission,
            stage: 'Withdrawn',
            updatedAt: now,
            stageHistory: replaceClientEntry ? [...stageHistory.slice(0, -1), serverEntry] : [...stageHistory, serverEntry],
          }
        })
      }
      return next
    }),
  }
}
