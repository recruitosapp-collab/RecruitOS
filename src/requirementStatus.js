const RANK = {
  Open: 0,
  Active: 0,
  'In Progress': 1,
  'Candidates Submitted': 2,
  Interview: 3,
  Offer: 4,
  Filled: 5,
}
const TERMINAL = new Set(['Filled','Closed','Cancelled'])

/**
 * Candidate-stage changes may advance the requirement summary, but moving one
 * candidate backwards must never downgrade the requirement's aggregate stage.
 * Holds and terminal requirements remain under explicit owner/operations control.
 */
export function advanceRequirementStatus(currentStatus, proposedStatus) {
  const current = String(currentStatus || '').trim()
  const proposed = String(proposedStatus || '').trim()
  if (!proposed || TERMINAL.has(current) || current === 'On Hold') return current
  if (!Object.prototype.hasOwnProperty.call(RANK, current)
      || !Object.prototype.hasOwnProperty.call(RANK, proposed)) return current
  return RANK[proposed] > RANK[current] ? proposed : current
}
