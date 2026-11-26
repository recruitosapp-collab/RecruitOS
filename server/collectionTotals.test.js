import assert from 'node:assert/strict'
import { test } from 'node:test'
import { collectionAllocationAmount, invoiceCollectedAmount } from '../src/collectionTotals.js'

const invoice = { id: 'invoice-1', invoice: 'INV-001' }

test('sums split allocations for the selected invoice without double-counting the payment', () => {
  const payment = { received: 500, allocations: [
    { invoiceId: 'invoice-1', invoice: 'INV-001', amount: 300 },
    { invoiceId: 'invoice-2', invoice: 'INV-002', amount: 200 },
  ] }
  assert.equal(collectionAllocationAmount(payment, invoice), 300)
  assert.equal(invoiceCollectedAmount(invoice, [payment]), 300)
})

test('keeps legacy single-invoice receipts and excludes voided receipts', () => {
  const legacy = { invoiceId: 'invoice-1', invoice: 'INV-001', received: 125 }
  const voided = { ...legacy, received: 75, status: 'Voided' }
  assert.equal(invoiceCollectedAmount(invoice, [legacy, voided]), 125)
  assert.equal(collectionAllocationAmount({ ...legacy, voidedAt: '2026-11-26T12:00:00.000Z' }, invoice), 0)
})

test('supports legacy invoice-number-only receipt links', () => {
  assert.equal(collectionAllocationAmount({ invoice: 'INV-001', received: 45 }, invoice), 45)
})
