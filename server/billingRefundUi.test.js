import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRefundWorkflows, parseInrToPaise } from '../src/billingRefundUi.js';

const refundId = '55555555-5555-4555-8555-555555555555';
const ownerA = '11111111-1111-4111-8111-111111111111';
const ownerB = '22222222-2222-4222-8222-222222222222';

function event(eventType, overrides = {}) {
  return {
    refundId,
    eventType,
    eventSource: 'workspace_owner',
    amountPaise: 12345,
    currency: 'INR',
    createdAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

test('INR refund amount parsing uses exact integer paise and rejects ambiguous input', () => {
  assert.equal(parseInrToPaise('12'), 1200);
  assert.equal(parseInrToPaise('12.3'), 1230);
  assert.equal(parseInrToPaise('12.34'), 1234);
  for (const value of ['', '0', '0.00', '-1', '+1', '01.00', '1.234', '1e3', 'NaN', '1,000', '1.']) {
    assert.equal(parseInrToPaise(value), null, value);
  }
});

test('a requested refund is grouped and can be approved by another Owner', () => {
  const [workflow] = buildRefundWorkflows([event('refund_requested', { actorId: ownerA, reason: 'Duplicate payment' })]);
  assert.equal(workflow.status, 'requested');
  assert.equal(workflow.canApprove, true);
  assert.equal(workflow.canSubmit, false);
  assert.equal(workflow.canRetry, false);
  assert.equal(workflow.amountPaise, 12345);
});

test('an independently approved refund can be submitted only through the server route', () => {
  const [workflow] = buildRefundWorkflows([
    event('refund_requested', { actorId: ownerA, reason: 'Duplicate payment' }),
    event('refund_approved', { actorId: ownerB }),
  ]);
  assert.equal(workflow.status, 'approved');
  assert.equal(workflow.canApprove, false);
  assert.equal(workflow.canSubmit, true);
});

test('a submitted refund exposes status lookup/retry but never a terminal success state', () => {
  const [workflow] = buildRefundWorkflows([
    event('refund_requested', { actorId: ownerA, reason: 'Duplicate payment' }),
    event('refund_approved', { actorId: ownerB }),
    event('refund_submitted', { actorId: ownerB }),
  ]);
  assert.equal(workflow.status, 'submitted');
  assert.equal(workflow.canRetry, true);
  assert.equal(workflow.canSubmit, false);
});

test('a terminal signed-webhook event disables retry', () => {
  const [workflow] = buildRefundWorkflows([
    event('refund_requested', { actorId: ownerA, reason: 'Duplicate payment' }),
    event('refund_approved', { actorId: ownerB }),
    event('refund_submitted', { actorId: ownerB }),
    event('refund_succeeded', { eventSource: 'cashfree_webhook' }),
  ]);
  assert.equal(workflow.status, 'succeeded');
  assert.equal(workflow.canApprove, false);
  assert.equal(workflow.canSubmit, false);
  assert.equal(workflow.canRetry, false);
});

test('inconsistent amounts and orphan transitions are marked as conflicts', () => {
  const [amountConflict] = buildRefundWorkflows([
    event('refund_requested'),
    event('refund_approved', { amountPaise: 12346 }),
  ]);
  const [orphanApproval] = buildRefundWorkflows([event('refund_approved')]);
  assert.equal(amountConflict.status, 'conflict');
  assert.equal(orphanApproval.status, 'conflict');
  assert.equal(amountConflict.canApprove, false);
  assert.equal(amountConflict.canSubmit, false);
});

test('duplicate or contradictory terminal events are marked as conflicts', () => {
  const duplicate = buildRefundWorkflows([
    event('refund_requested'),
    event('refund_requested'),
  ])[0];
  const contradictory = buildRefundWorkflows([
    event('refund_requested'),
    event('refund_approved'),
    event('refund_submitted'),
    event('refund_succeeded', { eventSource: 'cashfree_webhook' }),
    event('refund_failed', { eventSource: 'cashfree_webhook' }),
  ])[0];
  assert.equal(duplicate.status, 'conflict');
  assert.equal(contradictory.status, 'conflict');
});

test('a successful refund remains valid when its Owner tax-review event is present', () => {
  const [workflow] = buildRefundWorkflows([
    event('refund_requested', { actorId: ownerA, reason: 'Duplicate payment' }),
    event('refund_approved', { actorId: ownerB }),
    event('refund_submitted', { actorId: ownerB }),
    event('refund_succeeded', { eventSource: 'cashfree_webhook' }),
    event('refund_tax_reviewed', { eventSource: 'workspace_owner' }),
  ]);
  assert.equal(workflow.status, 'succeeded');
  assert.equal(workflow.canRetry, false);
});

test('tax review without a successful provider refund is a conflict', () => {
  const [workflow] = buildRefundWorkflows([
    event('refund_requested', { actorId: ownerA, reason: 'Duplicate payment' }),
    event('refund_approved', { actorId: ownerB }),
    event('refund_submitted', { actorId: ownerB }),
    event('refund_tax_reviewed', { eventSource: 'workspace_owner' }),
  ]);
  assert.equal(workflow.status, 'conflict');
  assert.equal(workflow.canApprove, false);
  assert.equal(workflow.canSubmit, false);
  assert.equal(workflow.canRetry, false);
});

test('a terminal refund event with Owner provenance is a conflict', () => {
  const [workflow] = buildRefundWorkflows([
    event('refund_requested', { actorId: ownerA, reason: 'Duplicate payment' }),
    event('refund_approved', { actorId: ownerB }),
    event('refund_submitted', { actorId: ownerB }),
    event('refund_succeeded', { eventSource: 'workspace_owner' }),
  ]);
  assert.equal(workflow.status, 'conflict');
  assert.equal(workflow.canRetry, false);
});
