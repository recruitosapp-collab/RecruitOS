import { isValidConsentDate } from './candidateConsentValidation.js'

const INTERVIEW_STATUSES = new Set(['Scheduled', 'Awaiting Feedback', 'Completed', 'Cancelled'])
const INTERVIEW_TYPES = new Set(['Video', 'Phone', 'In-person'])
const INTERVIEW_OUTCOMES = new Set(['Positive', 'Hold', 'Negative', 'Reschedule'])
const FINAL_OUTCOMES = new Set(['Positive', 'Hold', 'Negative'])
const ACTIVE_SUBMISSION_STAGES = new Set(['Submitted', 'Screening', 'Shortlisted', 'Interview', 'Offer'])
const ACTIVE_INTERVIEW_STATUSES = new Set(['Scheduled', 'Awaiting Feedback'])
const TERMINAL_INTERVIEW_STATUSES = new Set(['Completed', 'Cancelled'])
const AUDITED_FIELDS = [
  'candidateId', 'requirementId', 'date', 'time', 'type', 'role', 'client',
  'interviewer', 'status', 'outcome', 'feedback', 'followUpDate', 'meetingLink',
]

const rows = (value, label) => {
  if (value == null) return []
  if (!Array.isArray(value)) throw new Error(`${label} must be a list.`)
  return value
}
const idOf = (value) => value == null ? '' : String(value)
const changed = (before, after) => JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)

function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function validTime(value) {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
}

function safeSnapshot(interview) {
  return Object.fromEntries(['date', 'time', 'status', 'outcome', 'followUpDate'].map((field) => [field, interview?.[field] || '']))
}

function candidateFor(interview, candidates) {
  if (interview?.candidateId != null) {
    return candidates.find((candidate) => idOf(candidate.id) === idOf(interview.candidateId)) || null
  }
  const name = String(interview?.candidate || '').trim().toLowerCase()
  if (!name) return null
  const matches = candidates.filter((candidate) => String(candidate.name || '').trim().toLowerCase() === name)
  return matches.length === 1 ? matches[0] : null
}

function requirementFor(interview, requirements) {
  if (interview?.requirementId == null || interview.requirementId === '') return null
  return requirements.find((requirement) => idOf(requirement.id) === idOf(interview.requirementId)) || null
}

function candidateHasActiveSubmission(candidate, requirementId) {
  return rows(candidate?.submissions, 'Candidate submissions').some((submission) =>
    idOf(submission.requirementId) === idOf(requirementId) && ACTIVE_SUBMISSION_STAGES.has(submission.stage),
  )
}

function validMeetingLink(value) {
  if (!value) return true
  try {
    const url = new URL(String(value))
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

export function validateInterviewWorkspace(nextWorkspace, previousWorkspace = null) {
  try {
    const previousInterviews = rows(previousWorkspace?.interviews, 'Previous interviews')
    const interviews = rows(nextWorkspace?.interviews ?? previousWorkspace?.interviews, 'Interviews')
    const candidates = rows(nextWorkspace?.candidates ?? previousWorkspace?.candidates, 'Candidates')
    const requirements = rows(nextWorkspace?.requirements ?? previousWorkspace?.requirements, 'Requirements')
    const previousById = new Map(previousInterviews.filter((item) => item?.id != null).map((item) => [idOf(item.id), item]))
    const nextIds = new Set()
    const recordCodes = new Map()
    const activeSlots = new Map()

    for (const interview of interviews) {
      if (!interview || typeof interview !== 'object' || Array.isArray(interview)) return 'Interview records must be valid objects.'
      const id = idOf(interview.id)
      if (!id) return 'Every interview must have a record ID.'
      if (nextIds.has(id)) return 'Interview record IDs must be unique.'
      nextIds.add(id)

      const previous = previousById.get(id)
      const isNew = !previous
      const recordCode = String(interview.recordCode || '').trim()
      if (isNew && !recordCode) return 'A new interview must have a unique interview code.'
      if (recordCode) {
        const normalized = recordCode.toLowerCase()
        const earlier = recordCodes.get(normalized)
        if (earlier && (isNew || earlier.changed)) return `Interview code “${recordCode}” is already in use.`
        recordCodes.set(normalized, { changed: isNew || changed(previous, interview) })
      }

      const businessChanges = isNew ? [...AUDITED_FIELDS] : AUDITED_FIELDS.filter((field) => changed(previous[field], interview[field]))
      if (!isNew && !businessChanges.length) {
        const candidate = candidateFor(interview, candidates)
        if (candidate?.consentStatus === 'Withdrawn' && ACTIVE_INTERVIEW_STATUSES.has(interview.status)) {
          // Consent withdrawal is handled by applyInterviewAudit, which cancels active interviews.
        }
      } else {
        if (!isNew) {
          for (const field of ['candidateId', 'requirementId', 'recordCode']) {
            if (changed(previous[field], interview[field])) return `Interview ${id} cannot change its ${field} after creation.`
          }
          if (TERMINAL_INTERVIEW_STATUSES.has(previous.status) && interview.status !== previous.status) {
            return 'Completed or cancelled interviews cannot be reopened.'
          }
          if (TERMINAL_INTERVIEW_STATUSES.has(previous.status) && ['date', 'time'].some((field) => changed(previous[field], interview[field]))) {
            return 'Completed or cancelled interviews cannot be rescheduled.'
          }
          if (previous.status === 'Awaiting Feedback' && interview.status === 'Scheduled' &&
              !changed(previous.date, interview.date) && !changed(previous.time, interview.time)) {
            return 'An interview can return to Scheduled only when its date or time is changed.'
          }
        } else if (interview.status !== 'Scheduled') {
          return 'A new interview must start in Scheduled status.'
        }

        if (!INTERVIEW_STATUSES.has(interview.status)) return 'Interview status is invalid.'
        if (!INTERVIEW_TYPES.has(interview.type)) return 'Interview type must be Video, Phone or In-person.'
        if (!validDateOnly(interview.date)) return 'Interview date must be a valid calendar date.'
        if (!validTime(interview.time)) return 'Interview time must use 24-hour HH:mm format.'
        if (!String(interview.role || '').trim()) return 'Interview position is required.'
        if (interview.followUpDate && !validDateOnly(interview.followUpDate)) return 'Interview follow-up date must be a valid calendar date.'
        if (!validMeetingLink(interview.meetingLink)) return 'Interview meeting links must use HTTP or HTTPS.'
        if (interview.outcome && !INTERVIEW_OUTCOMES.has(interview.outcome)) return 'Interview outcome is invalid.'

        const finalOutcome = FINAL_OUTCOMES.has(interview.outcome)
        if (interview.status === 'Completed' && !finalOutcome &&
            (isNew || previous.status !== 'Completed' || !FINAL_OUTCOMES.has(previous.outcome))) {
          return 'A completed interview requires a Positive, Hold or Negative outcome.'
        }
        if (interview.status !== 'Completed' && finalOutcome) return 'A final interview outcome can only be recorded when the interview is Completed.'
        if (interview.outcome === 'Reschedule' && interview.status !== 'Scheduled') return 'A Reschedule outcome must return the interview to Scheduled status.'
        if (interview.status === 'Cancelled' && interview.outcome) return 'A cancelled interview cannot retain a final outcome.'

        const candidate = candidateFor(interview, candidates)
        if (!candidate && (isNew || businessChanges.some((field) => ['date', 'time', 'status', 'candidateId', 'requirementId'].includes(field)))) {
          return 'Interview must link to an existing candidate in this workspace.'
        }
        if (isNew && !String(interview.candidateId || '').trim()) return 'A new interview must use the candidate record ID, not only a candidate name.'
        if (candidate) {
          const needsConsent = isNew || businessChanges.some((field) => ['date', 'time', 'status', 'requirementId'].includes(field))
          if (needsConsent && interview.status !== 'Cancelled' &&
              (candidate.consentStatus !== 'Captured' || !isValidConsentDate(candidate.consentDate))) {
            return 'A valid, dated Captured candidate consent is required before scheduling or changing an interview.'
          }
          if (candidate.consentStatus === 'Withdrawn' && interview.status !== 'Cancelled') {
            return 'Candidate consent is withdrawn; the interview must be cancelled before any further changes.'
          }
        }

        const requirement = requirementFor(interview, requirements)
        if (interview.requirementId != null && interview.requirementId !== '' && !requirement) {
          return 'Interview must reference an existing requirement in this workspace.'
        }
        const scheduleChanged = isNew || businessChanges.some((field) => ['date', 'time'].includes(field))
        const needsActiveSubmission = interview.status !== 'Cancelled' && (scheduleChanged || businessChanges.includes('status'))
        const needsOpenRequirement = scheduleChanged || (businessChanges.includes('status') && interview.status === 'Scheduled')
        if (requirement && candidate) {
          if (requirement.role && String(interview.role).trim() !== String(requirement.role).trim()) {
            return 'Interview position must match the linked requirement.'
          }
          if (requirement.client && interview.client && String(interview.client).trim() !== String(requirement.client).trim()) {
            return 'Interview client must match the linked requirement.'
          }
          if (needsActiveSubmission && !candidateHasActiveSubmission(candidate, requirement.id)) {
            return 'The candidate must have an active submission for the linked requirement before an interview is scheduled.'
          }
          if (needsOpenRequirement && ['Closed', 'On Hold', 'Cancelled', 'Inactive', 'Archived'].includes(requirement.status)) {
            return 'Interviews cannot be scheduled against a closed or inactive requirement.'
          }
        }
      }

      if (ACTIVE_INTERVIEW_STATUSES.has(interview.status)) {
        const slotCandidate = idOf(interview.candidateId) || String(interview.candidate || '').trim().toLowerCase()
        const key = [slotCandidate, idOf(interview.requirementId), interview.date, interview.time].join('|')
        const earlier = activeSlots.get(key)
        const currentChanged = isNew || changed(previous, interview)
        if (earlier && (currentChanged || earlier.changed)) return 'The candidate already has an active interview for this requirement at the same date and time.'
        activeSlots.set(key, { changed: currentChanged })
      }
    }

    for (const previous of previousInterviews) {
      if (previous?.id != null && !nextIds.has(idOf(previous.id))) return 'Interview history cannot be deleted; cancel the interview instead.'
    }
    return ''
  } catch (error) {
    return error?.message || 'Interview data is invalid.'
  }
}

export function applyInterviewAudit(nextWorkspace, previousWorkspace, actor, now = new Date().toISOString()) {
  const previousInterviews = rows(previousWorkspace?.interviews, 'Previous interviews')
  const interviews = rows(nextWorkspace?.interviews ?? previousWorkspace?.interviews, 'Interviews')
  const candidates = rows(nextWorkspace?.candidates ?? previousWorkspace?.candidates, 'Candidates')
  const previousById = new Map(previousInterviews.filter((item) => item?.id != null).map((item) => [idOf(item.id), item]))
  const actorId = idOf(actor?.id) || 'workspace-user'

  return {
    ...nextWorkspace,
    interviews: interviews.map((interview) => {
      const previous = previousById.get(idOf(interview?.id))
      const candidate = candidateFor(interview, candidates)
      const consentUnavailable = !candidate || candidate.consentStatus !== 'Captured' || !isValidConsentDate(candidate.consentDate)
      const autoCancelled = consentUnavailable && ACTIVE_INTERVIEW_STATUSES.has(interview.status)
      const next = {
        ...interview,
        ...(candidate?.name ? { candidate: candidate.name } : {}),
        ...(autoCancelled ? { status: 'Cancelled', outcome: '' } : {}),
        createdAt: previous ? (Object.hasOwn(previous, 'createdAt') ? previous.createdAt : '') : now,
        createdBy: previous ? (Object.hasOwn(previous, 'createdBy') ? previous.createdBy : '') : actorId,
        updatedAt: previous ? (Object.hasOwn(previous, 'updatedAt') ? previous.updatedAt : '') : now,
        reminderSentAt: previous ? (previous.reminderSentAt || '') : '',
        reminderSentBy: previous ? (previous.reminderSentBy || '') : '',
      }
      const history = Array.isArray(previous?.history) ? previous.history : []
      if (!previous) {
        return {
          ...next,
          updatedAt: now,
          history: [{ at: now, by: actorId, action: 'created', changes: ['created'], to: safeSnapshot(next) }],
        }
      }
      const changes = AUDITED_FIELDS.filter((field) => changed(previous[field], next[field]))
      if (!changes.length) return { ...next, history }
      const action = autoCancelled ? 'cancelled_consent' :
        changes.includes('date') || changes.includes('time') ? 'rescheduled' :
          changes.includes('status') ? 'status_changed' : 'updated'
      return {
        ...next,
        updatedAt: now,
        history: [...history, {
          at: now,
          by: actorId,
          action,
          changes,
          from: safeSnapshot(previous),
          to: safeSnapshot(next),
          ...(autoCancelled ? { reason: candidate?.consentStatus === 'Withdrawn' ? 'Candidate consent withdrawn' : 'Candidate consent unavailable' } : {}),
        }],
      }
    }),
  }
}
