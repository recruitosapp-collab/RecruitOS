import test from 'node:test'
import assert from 'node:assert/strict'
import { findPlacementForInvoiceCandidate } from '../src/invoicePlacementMatch.js'

test('invoice fee lookup ignores the same candidate placement for another client', () => {
  const placements = [
    { id: 'PLC-A', candidateId: 'C-1', client: 'Client A', offerAmount: 900000 },
    { id: 'PLC-B', candidateId: 'C-1', client: 'Client B', offerAmount: 1200000 },
  ]
  assert.equal(
    findPlacementForInvoiceCandidate(placements, { id: 'C-1', name: 'Candidate' }, 'Client B'),
    placements[1],
  )
})

test('invoice fee lookup requires an exact client and candidate identity', () => {
  const placements = [
    { candidateId: 'C-1', candidate: 'Candidate', client: 'Client A' },
    { candidateId: 'C-2', candidate: 'Candidate', client: 'Client B' },
  ]
  assert.equal(findPlacementForInvoiceCandidate(placements, { id: 'C-1', name: 'Candidate' }, 'Client B'), null)
  assert.equal(findPlacementForInvoiceCandidate(placements, { id: 'C-1', name: 'Candidate' }, 'Client A'), placements[0])
})

test('legacy name matching remains scoped to the selected client when both IDs are absent', () => {
  const placements = [
    { candidate: 'Candidate', client: 'Client A', offerAmount: 800000 },
    { candidate: 'Candidate', client: 'Client B', offerAmount: 1000000 },
  ]
  assert.equal(findPlacementForInvoiceCandidate(placements, { name: 'Candidate' }, 'Client B'), placements[1])
})

test('invoice fee lookup returns null when client context is missing', () => {
  assert.equal(findPlacementForInvoiceCandidate([{ candidateId: 'C-1', client: 'Client A' }], { id: 'C-1' }, ''), null)
})

test('candidate ID does not fall back to a same-name legacy placement without an ID', () => {
  const placements = [{ candidate: 'Candidate', client: 'Client A', offerAmount: 800000 }]
  assert.equal(findPlacementForInvoiceCandidate(placements, { id: 'C-1', name: 'Candidate' }, 'Client A'), null)
})
