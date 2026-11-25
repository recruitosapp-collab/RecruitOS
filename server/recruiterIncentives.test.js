import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { validateRecruiterIncentives } from './recruiterIncentives.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const base = () => ({
  Recruiters: [{
    id: 'rec-1',
    name: 'Asha',
    incentivePerPlacement: 1000,
    incentives: [],
  }],
  Placements: [{
    id: 'pl-1',
    status: 'Joined',
    recruiterId: 'rec-1',
    candidateId: 'cand-1',
    candidate: 'Candidate One',
  }],
})
const draft = (overrides = {}) => ({
  id: 'inc-1',
  number: 'INC-2026-000001',
  placementId: 'pl-1',
  candidateId: 'cand-1',
  amount: 750,
  dueDate: '2026-12-01',
  note: 'Joining incentive',
  status: 'Draft',
  createdAt: '2026-11-26T00:00:00.000Z',
  createdBy: 'Asha',
  history: [{ status: 'Draft', at: '2026-11-26T00:00:00.000Z', by: 'Asha' }],
  ...overrides,
})
const withIncentive = (incentive) => {
  const workspace = base()
  workspace.Recruiters[0].incentives = [incentive]
  return workspace
}

test('accepts a new draft incentive for a joined placement owned by the recruiter', () => {
  assert.equal(validateRecruiterIncentives(withIncentive(draft()), base(), { name: 'Asha' }), '')
})

test('rejects zero, negative, non-finite and sub-paisa incentive amounts', () => {
  for (const amount of [0, -1, 'NaN', 10.001]) {
    assert.match(validateRecruiterIncentives(withIncentive(draft({ amount })), base()), /amount must be greater than zero/)
  }
})

test('rejects incentives for unjoined or another recruiter’s placement', () => {
  const unjoined = base()
  unjoined.Placements[0].status = 'Offered'
  assert.match(validateRecruiterIncentives(withIncentive(draft()), unjoined), /joined placement/)
  const otherRecruiter = base()
  otherRecruiter.Placements[0].recruiterId = 'rec-2'
  assert.match(validateRecruiterIncentives(withIncentive(draft()), otherRecruiter), /owned by the selected recruiter/)
})

test('rejects incentives that exceed the configured per-placement cap', () => {
  assert.match(validateRecruiterIncentives(withIncentive(draft({ amount: 1000.01 })), base()), /exceed the configured/)
})

test('prevents changing immutable incentive details after creation', () => {
  const previous = withIncentive(draft())
  const next = withIncentive(draft({ amount: 500 }))
  assert.match(validateRecruiterIncentives(next, previous), /cannot be changed/)
})

test('allows only the next approval transition and requires an appended audit-history entry', () => {
  const previous = withIncentive(draft())
  const pending = draft({
    status: 'Pending Approval',
    history: [
      { status: 'Draft', at: '2026-11-26T00:00:00.000Z', by: 'Asha' },
      { status: 'Pending Approval', at: '2026-11-26T00:05:00.000Z', by: 'Asha' },
    ],
  })
  const next = withIncentive(pending)
  assert.equal(validateRecruiterIncentives(next, previous, { name: 'Asha' }), '')
  const skipped = withIncentive(draft({
    status: 'Paid',
    paidAt: '2026-11-26T00:05:00.000Z',
    history: [
      { status: 'Draft', at: '2026-11-26T00:00:00.000Z', by: 'Asha' },
      { status: 'Paid', at: '2026-11-26T00:05:00.000Z', by: 'Asha' },
    ],
  }))
  assert.match(validateRecruiterIncentives(skipped, previous), /Draft → Pending Approval/)
})

test('prevents deleting an incentive record and requires a paid timestamp for Paid', () => {
  const previous = withIncentive(draft())
  assert.match(validateRecruiterIncentives(base(), previous), /cannot be deleted/)
  const paidPrevious = withIncentive(draft({
    status: 'Approved',
    history: [
      { status: 'Draft', at: '2026-11-26T00:00:00.000Z', by: 'Asha' },
      { status: 'Pending Approval', at: '2026-11-26T00:05:00.000Z', by: 'Asha' },
      { status: 'Approved', at: '2026-11-26T00:10:00.000Z', by: 'Owner' },
    ],
  }))
  const paidNext = withIncentive(draft({
    status: 'Paid',
    paidAt: '2026-11-26T00:15:00.000Z',
    history: [
      ...paidPrevious.Recruiters[0].incentives[0].history,
      { status: 'Paid', at: '2026-11-26T00:15:00.000Z', by: 'Finance' },
    ],
  }))
  assert.equal(validateRecruiterIncentives(paidNext, paidPrevious, { name: 'Finance' }), '')
  const missingPayment = withIncentive(draft({
    status: 'Paid',
    history: [
      ...paidPrevious.Recruiters[0].incentives[0].history,
      { status: 'Paid', at: '2026-11-26T00:15:00.000Z', by: 'Finance' },
    ],
  }))
  assert.match(validateRecruiterIncentives(missingPayment, paidPrevious, { name: 'Finance' }), /payment timestamp/)
})

test('workspace API calls the incentive validator before persisting workspace data', async () => {
  const source = await readFile(join(root, 'server/index.js'), 'utf8')
  const start = source.indexOf("if (url.pathname === '/api/workspace' && request.method === 'PUT')")
  const end = source.indexOf("if (url.pathname === '/api/documents' && request.method === 'GET')", start)
  assert.ok(start >= 0 && end > start, 'workspace write route must exist')
  const route = source.slice(start, end)
  assert.match(source, /import \{ validateRecruiterIncentives \} from '\.\/recruiterIncentives\.js'/)
  assert.match(route, /validateRecruiterIncentives\(merged\.workspaceData, current\?\.workspaceData, actor\)/)
  assert.match(route, /if \(recruiterIncentiveError\) return send\(response, 400/)
})

test('rejects spoofed creator and status-history attribution', () => {
  const next = withIncentive(draft())
  assert.match(validateRecruiterIncentives(next, base(), { name: 'Another User' }), /must match the authenticated user/)
  const previous = withIncentive(draft())
  const changed = withIncentive(draft({
    status: 'Pending Approval',
    history: [
      { status: 'Draft', at: '2026-11-26T00:00:00.000Z', by: 'Asha' },
      { status: 'Pending Approval', at: '2026-11-26T00:05:00.000Z', by: 'Another User' },
    ],
  }))
  assert.match(validateRecruiterIncentives(changed, previous, { name: 'Asha' }), /history actor must match/)
})

test('does not block unrelated workspace saves for unchanged legacy incentive records', () => {
  const legacy = draft({ status: 'Legacy', amount: 0, createdAt: 'legacy timestamp', createdBy: '', note: undefined, history: undefined })
  const previous = withIncentive(legacy)
  const next = withIncentive({ ...legacy })
  assert.equal(validateRecruiterIncentives(next, previous), '')
})
