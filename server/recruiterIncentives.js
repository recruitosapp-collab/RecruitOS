const INCENTIVE_STATUSES = new Set(['Draft', 'Pending Approval', 'Approved', 'Paid'])
const NEXT_STATUS = {
  Draft: 'Pending Approval',
  'Pending Approval': 'Approved',
  Approved: 'Paid',
}
const IMMUTABLE_FIELDS = ['number', 'placementId', 'candidateId', 'amount', 'dueDate', 'note', 'createdAt', 'createdBy']

function rows(value, label) {
  if (value == null) return []
  if (!Array.isArray(value)) throw new Error(`${label} must be a list.`)
  return value
}

function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function validTimestamp(value) {
  return typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value))
}

function same(valueA, valueB) {
  return JSON.stringify(valueA ?? null) === JSON.stringify(valueB ?? null)
}

function validAmount(value) {
  const amount = Number(value)
  return Number.isFinite(amount) && amount > 0 && Math.abs(amount * 100 - Math.round(amount * 100)) < 0.000001
}

function placementBelongsToRecruiter(placement, recruiter) {
  if (placement.recruiterId != null && String(placement.recruiterId).trim()) {
    return String(placement.recruiterId) === String(recruiter.id)
  }
  return String(placement.recruiter || '').trim().toLowerCase() === String(recruiter.name || '').trim().toLowerCase()
}

function historyIsValid(history) {
  return Array.isArray(history) && history.length > 0 && history.every((entry) =>
    entry && INCENTIVE_STATUSES.has(entry.status) && validTimestamp(entry.at) && typeof entry.by === 'string')
}

export function validateRecruiterIncentives(nextWorkspace = {}, previousWorkspace = {}, actor = null) {
  try {
    const recruiters = rows(nextWorkspace.Recruiters, 'Recruiters')
    const placements = rows(nextWorkspace.Placements, 'Placements')
    const previousRecruiters = rows(previousWorkspace?.Recruiters, 'Previous recruiters')
    const previousById = new Map()
    const previousIds = new Set()

    for (const recruiter of previousRecruiters) {
      for (const incentive of rows(recruiter?.incentives, 'Previous recruiter incentives')) {
        const id = String(incentive?.id ?? '')
        if (!id) continue
        previousIds.add(id)
        previousById.set(id, { recruiterId: String(recruiter.id), incentive })
      }
    }

    const placementById = new Map(placements.map((placement) => [String(placement?.id), placement]))
    const seenIds = new Set()
    const seenNumbers = new Set()
    const totalsByPlacement = new Map()
    const newlyAddedByPlacement = new Map()
    const nextById = new Set()

    for (const recruiter of recruiters) {
      if (!recruiter || recruiter.id == null) return 'Each recruiter must have a valid ID before incentives can be recorded.'
      const incentives = rows(recruiter.incentives, 'Recruiter incentives')
      const oldRecruiter = previousRecruiters.find((item) => String(item?.id) === String(recruiter.id))
      const oldIncentives = rows(oldRecruiter?.incentives, 'Previous recruiter incentives')
      const oldById = new Map(oldIncentives.map((item) => [String(item?.id), item]))

      for (const incentive of incentives) {
        if (!incentive || typeof incentive !== 'object' || Array.isArray(incentive)) return 'An incentive record is invalid.'
        const id = String(incentive.id ?? '').trim()
        const number = String(incentive.number ?? '').trim()
        if (!id || !number) return 'Every recruiter incentive must have a unique ID and reference number.'
        if (seenIds.has(id) || seenNumbers.has(number)) return 'Recruiter incentive IDs and reference numbers must be unique across the workspace.'
        seenIds.add(id)
        seenNumbers.add(number)
        nextById.add(id)

        const previous = oldById.get(id)
        const previousGlobal = previousById.get(id)
        if (previousGlobal && previousGlobal.recruiterId !== String(recruiter.id)) return 'An incentive cannot be moved to another recruiter.'
        if (!previous) {
          if (!validAmount(incentive.amount)) return 'Incentive amount must be greater than zero and have no more than two decimal places.'
          if (!INCENTIVE_STATUSES.has(incentive.status)) return 'Choose a valid recruiter incentive status.'
          if (incentive.dueDate && !validDateOnly(incentive.dueDate)) return 'Incentive due date must be a valid calendar date.'
          if (typeof incentive.note !== 'string' || incentive.note.length > 500) return 'Incentive notes must be 500 characters or fewer.'
          if (!validTimestamp(incentive.createdAt)) return 'Every incentive must include a valid creation timestamp.'
          if (typeof incentive.createdBy !== 'string' || !incentive.createdBy.trim()) return 'Every incentive must record its creator.'
          if (!historyIsValid(incentive.history)) return 'Incentive history must contain valid status, timestamp and actor entries.'
          if (previousIds.has(id)) return 'An existing incentive cannot be recreated under another recruiter.'
          if (incentive.status !== 'Draft' || incentive.history.length !== 1 || incentive.history[0].status !== 'Draft') {
            return 'New recruiter incentives must start as a Draft with one creation-history entry.'
          }
          if (incentive.paidAt) return 'A new recruiter incentive cannot already be marked as paid.'
          if (actor?.name && (incentive.createdBy !== actor.name || incentive.history[0].by !== actor.name)) return 'New incentive creator and history actor must match the authenticated user.'
          const placement = placementById.get(String(incentive.placementId))
          if (!placement || placement.status !== 'Joined' || !placementBelongsToRecruiter(placement, recruiter)) {
            return 'A new incentive must be linked to a joined placement owned by the selected recruiter.'
          }
          if (placement.candidateId != null && incentive.candidateId != null && String(placement.candidateId) !== String(incentive.candidateId)) {
            return 'The incentive candidate must match the linked placement.'
          }
          newlyAddedByPlacement.set(String(incentive.placementId), String(recruiter.id))
        } else {
          for (const field of IMMUTABLE_FIELDS) {
            if (!same(incentive[field], previous[field])) return `An existing incentive's ${field} cannot be changed after it is recorded.`
          }
          const statusChanged = incentive.status !== previous.status
          if (!statusChanged) {
            if (!same(incentive.history, previous.history) || !same(incentive.paidAt, previous.paidAt)) {
              return 'Incentive history and payment details can change only during a valid status transition.'
            }
          } else {
            if (!INCENTIVE_STATUSES.has(incentive.status)) return 'Choose a valid recruiter incentive status.'
            if (incentive.dueDate && !validDateOnly(incentive.dueDate)) return 'Incentive due date must be a valid calendar date.'
            if (typeof incentive.note !== 'string' || incentive.note.length > 500) return 'Incentive notes must be 500 characters or fewer.'
            if (!historyIsValid(incentive.history)) return 'Incentive history must contain valid status, timestamp and actor entries.'
            if (NEXT_STATUS[previous.status] !== incentive.status) return 'Recruiter incentives must move Draft → Pending Approval → Approved → Paid.'
            if (incentive.history.length !== (previous.history || []).length + 1) return 'A status transition must append exactly one incentive history entry.'
            if (!same(incentive.history.slice(0, -1), previous.history || [])) return 'Existing incentive history cannot be edited or removed.'
            const last = incentive.history[incentive.history.length - 1]
            if (last.status !== incentive.status) return 'The latest incentive history entry must match its current status.'
            if (actor?.name && last.by !== actor.name) return 'Incentive status history actor must match the authenticated user.'
            if (incentive.status === 'Paid') {
              if (!validTimestamp(incentive.paidAt) || incentive.paidAt !== last.at) return 'Marking an incentive paid requires a matching payment timestamp.'
            } else if (incentive.paidAt) {
              return 'An incentive cannot have a payment timestamp before it reaches Paid status.'
            }
          }
        }

        const placementId = String(incentive.placementId ?? '')
        totalsByPlacement.set(placementId, (totalsByPlacement.get(placementId) || 0) + (Number.isFinite(Number(incentive.amount)) ? Number(incentive.amount) : 0))
      }
    }

    for (const id of previousById.keys()) {
      if (!nextById.has(id)) return 'Recorded recruiter incentives cannot be deleted; preserve their approval and payment history.'
    }

    for (const [placementId, recruiterId] of newlyAddedByPlacement) {
      const recruiter = recruiters.find((item) => String(item.id) === recruiterId)
      const cap = Number(recruiter?.incentivePerPlacement)
      const total = totalsByPlacement.get(placementId) || 0
      if (Number.isFinite(cap) && cap > 0 && total > cap + 0.005) {
        return `Total incentives for placement ${placementId} exceed the configured per-placement limit.`
      }
    }

    return ''
  } catch (error) {
    return error?.message || 'Recruiter incentive data is invalid.'
  }
}
