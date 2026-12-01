import { countActiveJobs, getFeatureAccess, getLimitStatus, getPublicDraftPlans, resolveWorkspaceEntitlements } from '../server/entitlementService.js';
import { getAiCreditLedgerBalances, normalizeAiCreditLedger } from '../server/aiCreditLedger.js';
import { getAiUsageMonth } from '../server/aiCreditUsage.js';

import { readJsonObject } from './readJsonBody.js';

const ENTITLEMENTS_PATH = '/api/billing/entitlements';
const SUBSCRIPTION_PATH = '/api/billing/subscription';
const AI_LEDGER_PATH = '/api/billing/ai-ledger';
const INVOICES_PATH = '/api/billing/invoices';
const REFUND_RECONCILIATION_PATH = '/api/billing/refund-reconciliation';
const CASHFREE_PAYMENT_RECONCILIATION_PATH = '/api/billing/cashfree-payment-reconciliation';
const INVOICE_DETAIL_PATH = /^\/api\/billing\/invoices\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;
const INVOICE_REFUND_PATH = /^\/api\/billing\/invoices\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/refunds$/i;
const REFUND_EVENT_TYPES = new Set(['refund_requested', 'refund_approved', 'refund_submitted', 'refund_succeeded', 'refund_failed', 'refund_tax_reviewed']);
const REFUND_PROVIDER_STATUSES = new Set(['SUCCESS', 'PENDING', 'PENDING_APPROVAL', 'CANCELLED', 'ONHOLD', 'REJECTED']);
const REFUND_PROVIDER_OUTCOMES = new Set(['pending', 'conflict']);
const MAX_ADJUSTMENT_BODY_BYTES = 16_000;

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

function expiredCookie() {
  return 'recruitos_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0; Secure';
}

function monthlyAiUsageFromLedger(ledger, month) {
  const entries = ledger.filter((entry) => entry.month === month && entry.type === 'usage');
  const creditsUsed = entries.reduce((sum, entry) => sum + Math.abs(entry.creditsDelta), 0);
  const byTask = entries.reduce((result, entry) => {
    const task = entry.task || 'other';
    result[task] = (result[task] || 0) + Math.abs(entry.creditsDelta);
    return result;
  }, {});
  return { month, creditsUsed, byTask, updatedAt: entries.at(-1)?.createdAt || null };
}

async function authenticate(request, { sessions, stores, aiCredits, now, ownerOnly = false }) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
    return { response: json({ error: 'Sign in required.' }, 401, { 'Set-Cookie': expiredCookie() }) };
  }
  const users = await stores.readStore('users');
  if (!Array.isArray(users)) return { response: json({ error: 'Workspace user store is unavailable.' }, 503) };
  const actor = users.find((user) => user?.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401, { 'Set-Cookie': expiredCookie() }) };
  }
  if (ownerOnly && !(actor.isOwner === true || actor.isOwner === 'true')) {
    return { response: json({ error: 'Only the workspace owner can manage billing.' }, 403) };
  }
  if (ownerOnly) {
    if (typeof aiCredits?.assertOwner !== 'function') {
      return { response: json({ error: 'Current workspace owner membership could not be verified.', code: 'BILLING_OWNER_ASSERTION_UNAVAILABLE' }, 503) };
    }
    try {
      const assertion = await aiCredits.assertOwner({ actorId: actor.id });
      if (assertion?.allowed !== true) {
        throw Object.assign(new Error('Current workspace owner membership is required.'), { status: 403 });
      }
    } catch (error) {
      const status = [401, 403].includes(Number(error?.status)) ? 403 : 503;
      return { response: json({
        error: status === 403 ? 'Current workspace owner membership is required.' : 'Current workspace owner membership could not be verified.',
        code: status === 403 ? 'BILLING_OWNER_REQUIRED' : 'BILLING_OWNER_ASSERTION_UNAVAILABLE',
      }, status) };
    }
  }
  return { actor, users };
}

function projectInvoice(row) {
  if (!row || typeof row !== 'object' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(row.id || ''))
    || row.currency !== 'INR' || !row.invoice_snapshot || typeof row.invoice_snapshot !== 'object' || Array.isArray(row.invoice_snapshot)) {
    throw new Error('Billing invoice projection is invalid.');
  }
  const subtotalPaise = Number(row.subtotal_paise);
  const gstAmountPaise = Number(row.gst_amount_paise);
  const totalAmountPaise = Number(row.total_amount_paise);
  const planVersion = Number(row.plan_version);
  if (!/^[A-Za-z0-9][A-Za-z0-9/-]{0,79}$/.test(String(row.invoice_number || ''))
    || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(String(row.plan_code || ''))
    || !Number.isSafeInteger(planVersion) || planVersion < 1
    || ![subtotalPaise, gstAmountPaise, totalAmountPaise].every(Number.isSafeInteger)
    || subtotalPaise < 0 || gstAmountPaise < 0 || totalAmountPaise !== subtotalPaise + gstAmountPaise) {
    throw new Error('Billing invoice amounts are invalid.');
  }
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    planCode: row.plan_code,
    planVersion,
    billingPeriodStart: row.billing_period_start,
    billingPeriodEnd: row.billing_period_end,
    currency: row.currency,
    subtotalPaise,
    gstAmountPaise,
    totalAmountPaise,
    issuedAt: row.issued_at,
    dueAt: row.due_at,
    invoiceSnapshot: row.invoice_snapshot,
    registeredAt: row.registered_at,
  };
}

function projectPayment(row) {
  const paidAmountPaise = Number(row?.paid_amount_paise);
  const gstAmountPaise = Number(row?.gst_amount_paise);
  if (row?.currency !== 'INR' || !Number.isSafeInteger(paidAmountPaise) || paidAmountPaise < 1
    || !Number.isSafeInteger(gstAmountPaise) || gstAmountPaise < 0 || gstAmountPaise > paidAmountPaise) {
    throw new Error('Billing payment projection is invalid.');
  }
  return {
    providerCode: row.provider_code,
    currency: row.currency,
    paidAmountPaise,
    gstAmountPaise,
    paidAt: row.paid_at,
    registeredAt: row.registered_at,
  };
}

function projectRefundEvent(row) {
  const refundId = String(row?.refund_id || '').toLowerCase();
  const amountPaise = Number(row?.amount_paise);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(refundId)
    || !REFUND_EVENT_TYPES.has(row?.event_type) || row.currency !== 'INR'
    || !['workspace_owner', 'cashfree_webhook'].includes(row?.event_source)
    || !Number.isSafeInteger(amountPaise) || amountPaise < 1) {
    throw new Error('Billing refund projection is invalid.');
  }
  return {
    refundId,
    eventType: row.event_type,
    eventSource: row.event_source,
    amountPaise,
    currency: row.currency,
    reason: row.reason || null,
    createdAt: row.created_at,
    creditNoteReference: row.credit_note_reference || null,
  };
}


function projectRefundProviderEvidence(row) {
  const amountPaise = Number(row?.amountPaise);
  const invoiceNumber = String(row?.invoiceNumber || '');
  const providerStatus = String(row?.providerStatus || '');
  const outcome = String(row?.outcome || '');
  const eventTime = typeof row?.eventTime === 'string' ? Date.parse(row.eventTime) : NaN;
  const receivedAt = typeof row?.receivedAt === 'string' ? Date.parse(row.receivedAt) : NaN;
  if (!/^[A-Za-z0-9][A-Za-z0-9/-]{0,79}$/.test(invoiceNumber)
    || !REFUND_PROVIDER_STATUSES.has(providerStatus)
    || !REFUND_PROVIDER_OUTCOMES.has(outcome)
    || row?.currency !== 'INR'
    || !Number.isSafeInteger(amountPaise) || amountPaise < 1
    || !Number.isFinite(eventTime) || !Number.isFinite(receivedAt)) {
    throw new Error('Billing refund evidence projection is invalid.');
  }
  return {
    invoiceNumber,
    providerStatus,
    outcome,
    amountPaise,
    currency: 'INR',
    eventTime: new Date(eventTime).toISOString(),
    receivedAt: new Date(receivedAt).toISOString(),
    attentionRequired: outcome === 'conflict',
  };
}

const CASHFREE_PAYMENT_EVIDENCE_REASONS = new Set([
  'tax_snapshot_invalid',
  'payment_amount_mismatch',
  'payment_registry_missing',
  'payment_registry_conflict',
]);

function projectCashfreePaymentEvidence(row) {
  const amountPaise = Number(row?.amountPaise);
  const subtotalPaise = row?.subtotalPaise == null ? null : Number(row.subtotalPaise);
  const gstAmountPaise = row?.gstAmountPaise == null ? null : Number(row.gstAmountPaise);
  const receivedAt = typeof row?.receivedAt === 'string' ? Date.parse(row.receivedAt) : NaN;
  const reason = String(row?.reason || '');
  const outcome = String(row?.outcome || '');
  const billingInterval = String(row?.billingInterval || '');
  const invoiceNumber = row?.invoiceNumber == null ? null : String(row.invoiceNumber);
  const expectedAmountPaise = row?.expectedAmountPaise == null ? null : Number(row.expectedAmountPaise);
  const taxSnapshotValid = Number.isSafeInteger(subtotalPaise) && subtotalPaise > 0
    && Number.isSafeInteger(gstAmountPaise) && gstAmountPaise >= 0
    && Number.isSafeInteger(expectedAmountPaise)
    && expectedAmountPaise === subtotalPaise + gstAmountPaise;
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 1
    || row?.currency !== 'INR'
    || !Number.isFinite(receivedAt)
    || !['monthly', 'annual'].includes(billingInterval)
    || !CASHFREE_PAYMENT_EVIDENCE_REASONS.has(reason)
    || !['unregistered', 'conflict'].includes(outcome)
    || (reason === 'payment_registry_missing') !== (outcome === 'unregistered')
    || (reason !== 'tax_snapshot_invalid' && !taxSnapshotValid)
    || (reason !== 'payment_amount_mismatch' && reason !== 'tax_snapshot_invalid' && amountPaise !== expectedAmountPaise)
    || (invoiceNumber !== null && !/^[A-Za-z0-9][A-Za-z0-9/-]{0,79}$/.test(invoiceNumber))) {
    throw new Error('Cashfree payment evidence projection is invalid.');
  }
  return {
    invoiceNumber,
    billingInterval,
    subtotalPaise: taxSnapshotValid && reason !== 'tax_snapshot_invalid' ? subtotalPaise : null,
    gstAmountPaise: taxSnapshotValid && reason !== 'tax_snapshot_invalid' ? gstAmountPaise : null,
    expectedAmountPaise: taxSnapshotValid && reason !== 'tax_snapshot_invalid' ? expectedAmountPaise : null,
    amountPaise,
    currency: 'INR',
    receivedAt: new Date(receivedAt).toISOString(),
    outcome,
    reason,
    attentionRequired: true,
  };
}

/**
 * Worker billing parity. Expired trials are persisted through the tenant-locked
 * owner RPC so the settings snapshot and audit event commit atomically.
 */
function persistedOwnerRefundEventMatches(event, { invoiceId, paymentReference, refundId, type, actorId, amountPaise, reason, approvalReference, providerRefundId, providerIdempotencyKey } = {}) {
  return Boolean(event && event.event_type === type
    && String(event.invoice_id || '').toLowerCase() === invoiceId
    && event.payment_reference === paymentReference
    && String(event.refund_id || '').toLowerCase() === refundId
    && String(event.actor_id || '').toLowerCase() === String(actorId || '').toLowerCase()
    && event.event_source === 'workspace_owner'
    && event.currency === 'INR'
    && Number(event.amount_paise) === amountPaise
    && (reason === undefined || event.reason === reason)
    && (approvalReference === undefined || event.approval_reference === approvalReference)
    && (providerRefundId === undefined || event.provider_refund_id === providerRefundId)
    && (providerIdempotencyKey === undefined || event.provider_idempotency_key === providerIdempotencyKey));
}

async function handleCashfreeRefundMutation(request, { invoiceId, actor, billingRegistry, provider }) {
  const parsed = await readJsonObject(request, MAX_ADJUSTMENT_BODY_BYTES);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const input = parsed.value;
  const action = typeof input.action === 'string' ? input.action.trim() : '';
  const refundId = typeof input.refundId === 'string' ? input.refundId.trim().toLowerCase() : '';
  const refundUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!['request', 'approve', 'submit'].includes(action) || !refundUuid.test(refundId)) {
    return json({ error: 'Refund action or refund ID is invalid.' }, 400);
  }
  const allowedKeys = action === 'request'
    ? ['action', 'refundId', 'amountPaise', 'reason']
    : action === 'approve'
      ? ['action', 'refundId', 'approvalReference']
      : ['action', 'refundId'];
  if (Object.keys(input).some((key) => !allowedKeys.includes(key))) {
    return json({ error: 'Unsupported refund fields. Payment, tenant, actor and provider identifiers are server-derived.' }, 400);
  }

  let amountPaise = null;
  let reason = null;
  let approvalReference = null;
  if (action === 'request') {
    amountPaise = Number(input.amountPaise);
    reason = typeof input.reason === 'string' ? input.reason.trim() : '';
    if (!Number.isSafeInteger(amountPaise) || amountPaise < 1 || amountPaise > Number.MAX_SAFE_INTEGER
      || reason.length < 3 || reason.length > 300 || /[\u0000-\u001f\u007f]/.test(reason)) {
      return json({ error: 'Refund amount and reason are invalid.' }, 400);
    }
  } else if (action === 'approve') {
    approvalReference = typeof input.approvalReference === 'string' ? input.approvalReference.trim() : '';
    if (approvalReference.length < 1 || approvalReference.length > 80
      || /[\u0000-\u001f\u007f]/.test(approvalReference)) {
      return json({ error: 'A valid independent approval reference is required.' }, 400);
    }
  }

  if (typeof billingRegistry?.prepareCashfreeRefundContext !== 'function'
    || typeof billingRegistry?.listRefundEvents !== 'function'
    || typeof billingRegistry?.appendRefundEvent !== 'function') {
    return json({ error: 'Verified Cashfree refund registry is unavailable.', code: 'CASHFREE_REFUND_REGISTRY_UNAVAILABLE' }, 503);
  }

  let context;
  try {
    context = await billingRegistry.prepareCashfreeRefundContext({
      actorId: actor.id,
      invoiceId,
      requestedAmountPaise: action === 'request' ? amountPaise : null,
    });
  } catch (error) {
    const status = Number(error?.status) === 403 ? 403 : Number(error?.status) === 409 ? 409 : 503;
    return json({
      error: status === 403 ? 'Current workspace Owner membership is required.' : 'Cashfree refund payment context could not be verified.',
      code: status === 403 ? 'BILLING_OWNER_REQUIRED' : 'CASHFREE_REFUND_CONTEXT_UNAVAILABLE',
    }, status);
  }
  if (!context || context.found !== true) {
    return json({ error: 'A single, exactly reconciled Cashfree payment is required before a refund can be requested.', code: 'CASHFREE_REFUND_PAYMENT_NOT_RECONCILED' }, 409);
  }
  if (context.eligible !== true) {
    if (context.reason === 'refund_amount_exceeds_payment') {
      return json({ error: 'Refund request exceeds the verified payment amount.' }, 400);
    }
    return json({ error: 'This payment is outside the provider refund window or is not eligible.', code: 'CASHFREE_REFUND_NOT_ELIGIBLE' }, 409);
  }
  if (context.invoiceId !== invoiceId
    || !/^[0-9]{1,32}$/.test(String(context.paymentReference || ''))
    || !/^rco_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(context.providerOrderReference || ''))
    || !Number.isSafeInteger(context.paidAmountPaise) || context.paidAmountPaise < 1
    || !Number.isSafeInteger(context.gstAmountPaise) || context.gstAmountPaise < 0
    || context.gstAmountPaise > context.paidAmountPaise) {
    return json({ error: 'Verified Cashfree refund payment context is invalid.', code: 'CASHFREE_REFUND_CONTEXT_INVALID' }, 503);
  }
  if (action === 'request' && amountPaise > context.paidAmountPaise) {
    return json({ error: 'Refund request exceeds the verified payment amount.' }, 400);
  }

  let eventsResult;
  try {
    eventsResult = await billingRegistry.listRefundEvents({
      invoiceId,
      paymentReference: context.paymentReference,
      limit: 999,
    });
  } catch {
    return json({ error: 'Refund history could not be verified.', code: 'CASHFREE_REFUND_HISTORY_UNAVAILABLE' }, 503);
  }
  if (!Array.isArray(eventsResult?.events) || eventsResult.truncated === true) {
    return json({ error: 'Refund history is incomplete; no transition was made.', code: 'CASHFREE_REFUND_HISTORY_INCOMPLETE' }, 409);
  }
  const scopedEvents = eventsResult.events.filter((event) =>
    String(event?.invoice_id || '').toLowerCase() === invoiceId
    && event?.payment_reference === context.paymentReference
    && String(event?.refund_id || '').toLowerCase() === refundId);
  const requestEvent = scopedEvents.find((event) => event.event_type === 'refund_requested');
  const approvalEvent = scopedEvents.find((event) => event.event_type === 'refund_approved');
  const submittedEvent = scopedEvents.find((event) => event.event_type === 'refund_submitted');
  const terminalEvent = scopedEvents.find((event) => ['refund_succeeded', 'refund_failed'].includes(event.event_type));

  if (action === 'request') {
    try {
      const result = await billingRegistry.appendRefundEvent({
        invoiceId,
        paymentReference: context.paymentReference,
        event: {
          type: 'refund_requested',
          refundId,
          actorId: actor.id,
          amountPaise,
          currency: 'INR',
          idempotencyKey: 'billing-refund:' + refundId + ':requested',
          reason,
        },
      });
      if (!persistedOwnerRefundEventMatches(result?.event, {
        invoiceId, paymentReference: context.paymentReference, refundId,
        type: 'refund_requested', actorId: actor.id, amountPaise, reason,
      })) return json({ error: 'Refund request persistence could not be confirmed.', code: 'CASHFREE_REFUND_REQUEST_UNCONFIRMED' }, 503);
      return json({
        ok: true,
        action,
        duplicate: result?.duplicate === true,
        refundId,
        invoiceNumber: context.invoiceNumber,
        amountPaise,
        status: 'requested',
      }, result?.duplicate === true ? 200 : 201);
    } catch (error) {
      const status = [400, 403, 409].includes(Number(error?.status)) ? Number(error.status) : 503;
      return json({ error: 'Refund request could not be recorded.', code: 'CASHFREE_REFUND_REQUEST_UNAVAILABLE' }, status);
    }
  }

  if (!requestEvent || requestEvent.event_source !== 'workspace_owner') return json({ error: 'A workspace-owner refund request must exist before approval or submission.' }, 409);
  const requestedAmountPaise = Number(requestEvent.amount_paise);
  if (!Number.isSafeInteger(requestedAmountPaise) || requestedAmountPaise < 1
    || requestedAmountPaise > context.paidAmountPaise || requestEvent.currency !== 'INR') {
    return json({ error: 'Stored refund request does not match the verified payment.' }, 409);
  }

  if (action === 'approve') {
    if (String(requestEvent.actor_id || '').toLowerCase() === String(actor.id).toLowerCase()) {
      return json({ error: 'The refund requester cannot approve their own request.' }, 403);
    }
    try {
      const result = await billingRegistry.appendRefundEvent({
        invoiceId,
        paymentReference: context.paymentReference,
        event: {
          type: 'refund_approved',
          refundId,
          actorId: actor.id,
          amountPaise: requestedAmountPaise,
          currency: 'INR',
          idempotencyKey: 'billing-refund:' + refundId + ':approved',
          approvalReference,
        },
      });
      if (!persistedOwnerRefundEventMatches(result?.event, {
        invoiceId, paymentReference: context.paymentReference, refundId,
        type: 'refund_approved', actorId: actor.id, amountPaise: requestedAmountPaise, approvalReference,
      })) return json({ error: 'Independent refund approval persistence could not be confirmed.', code: 'CASHFREE_REFUND_APPROVAL_UNCONFIRMED' }, 503);
      return json({
        ok: true,
        action,
        duplicate: result?.duplicate === true,
        refundId,
        invoiceNumber: context.invoiceNumber,
        amountPaise: requestedAmountPaise,
        status: 'approved',
      }, result?.duplicate === true ? 200 : 201);
    } catch (error) {
      const status = [400, 403, 409].includes(Number(error?.status)) ? Number(error.status) : 503;
      return json({ error: 'Independent refund approval could not be recorded.', code: 'CASHFREE_REFUND_APPROVAL_UNAVAILABLE' }, status);
    }
  }

  if (!approvalEvent || approvalEvent.event_source !== 'workspace_owner'
    || approvalEvent.currency !== 'INR'
    || Number(approvalEvent.amount_paise) !== requestedAmountPaise
    || String(approvalEvent.actor_id || '').toLowerCase() !== String(actor.id).toLowerCase()) {
    return json({ error: 'Only the independent approving Owner may submit this refund.' }, 403);
  }
  if (terminalEvent) return json({ error: 'This refund already has a terminal provider outcome.' }, 409);
  if (!provider?.ready || provider.mode !== 'sandbox'
    || typeof provider.createRefund !== 'function' || typeof provider.getRefund !== 'function') {
    return json({ error: 'Cashfree sandbox refund submission is not explicitly configured.', code: 'CASHFREE_NOT_CONFIGURED' }, 503);
  }

  const merchantRefundId = 'rfr' + refundId.replace(/-/g, '');
  const providerIdempotencyKey = refundId;
  if (submittedEvent) {
    if (submittedEvent.event_source !== 'workspace_owner'
      || String(submittedEvent.actor_id || '').toLowerCase() !== String(actor.id).toLowerCase()
      || submittedEvent.provider_refund_id !== merchantRefundId
      || submittedEvent.provider_idempotency_key !== providerIdempotencyKey
      || submittedEvent.currency !== 'INR'
      || Number(submittedEvent.amount_paise) !== requestedAmountPaise) {
      return json({ error: 'Existing refund submission does not match its immutable approval.', code: 'CASHFREE_REFUND_SUBMISSION_CONFLICT' }, 409);
    }
  } else {
    try {
      const persisted = await billingRegistry.appendRefundEvent({
        invoiceId,
        paymentReference: context.paymentReference,
        event: {
          type: 'refund_submitted',
          refundId,
          actorId: actor.id,
          amountPaise: requestedAmountPaise,
          currency: 'INR',
          idempotencyKey: 'billing-refund:' + refundId + ':submitted',
          providerRefundId: merchantRefundId,
          providerIdempotencyKey,
        },
      });
      if (!persistedOwnerRefundEventMatches(persisted?.event, {
        invoiceId, paymentReference: context.paymentReference, refundId,
        type: 'refund_submitted', actorId: actor.id, amountPaise: requestedAmountPaise,
        providerRefundId: merchantRefundId, providerIdempotencyKey,
      })) return json({ error: 'Refund submission persistence could not be confirmed.', code: 'CASHFREE_REFUND_SUBMISSION_UNCONFIRMED' }, 503);
    } catch {
      return json({ error: 'Refund submission could not be recorded safely. Retry after reloading the refund history.', code: 'CASHFREE_REFUND_SUBMISSION_UNAVAILABLE' }, 503);
    }
  }

  if (submittedEvent) {
    let existingProviderRefund;
    try {
      existingProviderRefund = await provider.getRefund({
        orderId: context.providerOrderReference,
        paymentReference: context.paymentReference,
        amountPaise: requestedAmountPaise,
        refundId: merchantRefundId,
      });
    } catch {
      // Do not resubmit when provider status cannot be read. A transient GET failure
      // is not evidence that the previous POST was rejected.
      return json({ error: 'Cashfree refund status is unavailable. Retry status lookup with the same refund ID.', code: 'CASHFREE_REFUND_STATUS_UNAVAILABLE' }, 503);
    }
    if (existingProviderRefund) {
      return json({
        ok: true,
        action,
        duplicate: true,
        refundId,
        invoiceNumber: context.invoiceNumber,
        amountPaise: requestedAmountPaise,
        providerStatus: existingProviderRefund.refundStatus,
        awaitingWebhook: true,
        statusSource: 'provider_lookup',
      }, 200);
    }
  }

  let providerResult;
  try {
    providerResult = await provider.createRefund({
      orderId: context.providerOrderReference,
      paymentReference: context.paymentReference,
      amountPaise: requestedAmountPaise,
      refundId: merchantRefundId,
      idempotencyKey: providerIdempotencyKey,
    });
  } catch {
    // Keep the append-only submitted event. A timeout may follow provider acceptance;
    // retries must reuse the same merchant refund ID and Cashfree UUID idempotency key.
    return json({ error: 'Cashfree refund submission is unconfirmed. Retry with the same refund ID.', code: 'CASHFREE_REFUND_SUBMISSION_UNCONFIRMED' }, 503);
  }
  if (!providerResult || !['SUCCESS', 'PENDING', 'PENDING_APPROVAL', 'CANCELLED', 'ONHOLD', 'REJECTED'].includes(providerResult.refundStatus)) {
    return json({ error: 'Cashfree refund response is invalid; signed webhook reconciliation remains authoritative.', code: 'CASHFREE_REFUND_RESPONSE_INVALID' }, 503);
  }
  return json({
    ok: true,
    action,
    duplicate: Boolean(submittedEvent),
    refundId,
    invoiceNumber: context.invoiceNumber,
    amountPaise: requestedAmountPaise,
    providerStatus: providerResult.refundStatus,
    awaitingWebhook: true,
  }, submittedEvent ? 200 : 202);
}

export async function handleBillingReadRoute(request, { sessions, stores, aiCredits, billingRegistry, provider, now = () => Date.now() } = {}) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403);
    } catch {
      return json({ error: 'Origin is not allowed.' }, 403);
    }
  }

  const invoiceDetailMatch = INVOICE_DETAIL_PATH.exec(url.pathname);
  const invoiceRefundMatch = INVOICE_REFUND_PATH.exec(url.pathname);
  const invoiceListRequest = url.pathname === INVOICES_PATH;
  const knownPath = [ENTITLEMENTS_PATH, SUBSCRIPTION_PATH, AI_LEDGER_PATH, INVOICES_PATH, REFUND_RECONCILIATION_PATH, CASHFREE_PAYMENT_RECONCILIATION_PATH].includes(url.pathname)
    || Boolean(invoiceDetailMatch) || Boolean(invoiceRefundMatch);
  if (!knownPath) return json({ error: 'Not found.' }, 404);
  const adjustmentRequest = url.pathname === AI_LEDGER_PATH && request.method === 'POST';
  const subscriptionMutationRequest = url.pathname === SUBSCRIPTION_PATH && request.method === 'POST';
  const refundMutationRequest = Boolean(invoiceRefundMatch) && request.method === 'POST';
  if (request.method !== 'GET' && !adjustmentRequest && !subscriptionMutationRequest && !refundMutationRequest) return json({ error: 'Method not allowed.' }, 405);
  if ((adjustmentRequest || subscriptionMutationRequest || refundMutationRequest) && !origin) return json({ error: 'Origin is not allowed.' }, 403);
  if ((adjustmentRequest || subscriptionMutationRequest || refundMutationRequest) && !/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
    return json({ error: 'Content-Type must be application/json.' }, 415);
  }

  const ownerOnly = url.pathname !== ENTITLEMENTS_PATH;
  try {
    const auth = await authenticate(request, { sessions, stores, aiCredits, now, ownerOnly });
    if (auth.response) return auth.response;

    if (invoiceRefundMatch) {
      if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
      return handleCashfreeRefundMutation(request, {
        invoiceId: invoiceRefundMatch[1].toLowerCase(),
        actor: auth.actor,
        billingRegistry,
        provider,
      });
    }

    if (url.pathname === CASHFREE_PAYMENT_RECONCILIATION_PATH) {
      const queryKeys = [...url.searchParams.keys()];
      const limitValues = url.searchParams.getAll('limit');
      if (queryKeys.some((key) => key !== 'limit') || limitValues.length > 1) {
        return json({ error: 'Cashfree payment reconciliation query parameters are invalid.' }, 400);
      }
      const rawLimit = limitValues[0] ?? null;
      const limit = rawLimit === null ? 50 : Number(rawLimit);
      if ((rawLimit !== null && !/^[1-9][0-9]{0,2}$/.test(rawLimit)) || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        return json({ error: 'Cashfree payment reconciliation limit must be between 1 and 100.' }, 400);
      }
      if (typeof billingRegistry?.listCashfreePaymentEvidence !== 'function') {
        return json({ error: 'Cashfree payment reconciliation evidence is unavailable.', code: 'BILLING_CASHFREE_PAYMENT_EVIDENCE_UNAVAILABLE' }, 503);
      }
      try {
        const result = await billingRegistry.listCashfreePaymentEvidence({ actorId: auth.actor.id, limit });
        if (!Array.isArray(result?.events) || typeof result.truncated !== 'boolean') {
          throw new Error('Cashfree payment reconciliation projection is invalid.');
        }
        return json({
          events: result.events.map(projectCashfreePaymentEvidence),
          truncated: result.truncated,
        });
      } catch (error) {
        const status = Number(error?.status) === 403 ? 403 : 503;
        return json({
          error: status === 403 ? 'Current workspace owner membership is required.' : 'Cashfree payment reconciliation evidence could not be verified.',
          code: status === 403 ? 'BILLING_OWNER_REQUIRED' : 'BILLING_CASHFREE_PAYMENT_EVIDENCE_UNAVAILABLE',
        }, status);
      }
    }

    if (url.pathname === REFUND_RECONCILIATION_PATH) {
      const queryKeys = [...url.searchParams.keys()];
      const limitValues = url.searchParams.getAll('limit');
      if (queryKeys.some((key) => key !== 'limit') || limitValues.length > 1) {
        return json({ error: 'Refund reconciliation query parameters are invalid.' }, 400);
      }
      const rawLimit = limitValues[0] ?? null;
      const limit = rawLimit === null ? 50 : Number(rawLimit);
      if ((rawLimit !== null && !/^[1-9][0-9]{0,2}$/.test(rawLimit)) || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        return json({ error: 'Refund reconciliation limit must be between 1 and 100.' }, 400);
      }
      if (typeof billingRegistry?.listCashfreeRefundProviderEvidence !== 'function') {
        return json({ error: 'Refund reconciliation evidence is unavailable.', code: 'BILLING_REFUND_EVIDENCE_UNAVAILABLE' }, 503);
      }
      try {
        const result = await billingRegistry.listCashfreeRefundProviderEvidence({ actorId: auth.actor.id, limit });
        if (!Array.isArray(result?.events) || typeof result.truncated !== 'boolean') {
          throw new Error('Refund reconciliation projection is invalid.');
        }
        return json({
          events: result.events.map(projectRefundProviderEvidence),
          truncated: result.truncated,
        });
      } catch (error) {
        const status = Number(error?.status) === 403 ? 403 : 503;
        return json({
          error: status === 403 ? 'Current workspace owner membership is required.' : 'Refund reconciliation evidence could not be verified.',
          code: status === 403 ? 'BILLING_OWNER_REQUIRED' : 'BILLING_REFUND_EVIDENCE_UNAVAILABLE',
        }, status);
      }
    }

    if (invoiceListRequest) {
      if (typeof billingRegistry?.listInvoices !== 'function') {
        return json({ error: 'Issued invoice registry is unavailable.', code: 'BILLING_INVOICE_LIST_UNAVAILABLE' }, 503);
      }
      const rawLimit = url.searchParams.get('limit');
      const requestedLimit = rawLimit === null ? 50 : Number(rawLimit);
      const limit = Number.isSafeInteger(requestedLimit) ? Math.max(1, Math.min(100, requestedLimit)) : 50;
      const result = await billingRegistry.listInvoices({ limit });
      if (!Array.isArray(result?.invoices)) throw new Error('Billing invoice list is invalid.');
      return json({ invoices: result.invoices.map(projectInvoice), truncated: result.truncated === true });
    }

    if (invoiceDetailMatch) {
      if (typeof billingRegistry?.getInvoice !== 'function'
        || typeof billingRegistry?.listInvoicePayments !== 'function'
        || typeof billingRegistry?.listInvoiceRefundEvents !== 'function') {
        return json({ error: 'Issued invoice detail registry is unavailable.', code: 'BILLING_INVOICE_DETAIL_UNAVAILABLE' }, 503);
      }
      const invoiceId = invoiceDetailMatch[1].toLowerCase();
      const invoice = await billingRegistry.getInvoice({ invoiceId });
      if (!invoice) return json({ error: 'Issued invoice was not found.' }, 404);
      const [paymentResult, refundResult] = await Promise.all([
        billingRegistry.listInvoicePayments({ invoiceId, limit: 100 }),
        billingRegistry.listInvoiceRefundEvents({ invoiceId, limit: 200 }),
      ]);
      if (!Array.isArray(paymentResult?.payments) || !Array.isArray(refundResult?.events)) {
        throw new Error('Billing invoice detail projection is invalid.');
      }
      return json({
        invoice: projectInvoice(invoice),
        payments: paymentResult.payments.map(projectPayment),
        refunds: refundResult.events.map(projectRefundEvent),
        truncated: {
          payments: paymentResult.truncated === true,
          refunds: refundResult.truncated === true,
        },
      });
    }

    if (subscriptionMutationRequest) {
      const parsed = await readJsonObject(request, MAX_ADJUSTMENT_BODY_BYTES);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const input = parsed.value;
      if (Object.keys(input).some((key) => !['action', 'planId', 'idempotencyKey'].includes(key))) {
        return json({ error: 'Unsupported subscription mutation fields.' }, 400);
      }
      const action = typeof input.action === 'string' ? input.action.trim() : '';
      if (action === 'start_checkout') {
        return json({ error: 'Paid checkout must use the Cashfree sandbox checkout route.', code: 'CASHFREE_CHECKOUT_ROUTE_REQUIRED', checkoutRoute: '/api/billing/cashfree/checkout' }, 409);
      }
      if (action === 'verify_checkout' || action === 'change_plan') {
        if (action !== 'change_plan' || input.planId !== 'free') {
          return json({ error: 'Paid plan activation requires a verified Cashfree payment.', code: 'CHECKOUT_REQUIRED' }, 409);
        }
      }
      if (!['start_trial', 'switch_to_free', 'change_plan'].includes(action)) {
        return json({ error: 'Unsupported subscription action.' }, 400);
      }
      const idempotencyKey = typeof input.idempotencyKey === 'string'
        ? input.idempotencyKey.trim()
        : String(request.headers.get('idempotency-key') || '').trim();
      if (!/^[A-Za-z0-9._:-]{8,122}$/.test(idempotencyKey)) {
        return json({ error: 'A stable subscription idempotency key is required.' }, 400);
      }
      if (typeof aiCredits?.readPublishedPlanCatalogue !== 'function') {
        return json({ error: 'Published plan catalogue persistence is not configured.', code: 'PLAN_CATALOGUE_UNAVAILABLE' }, 503);
      }
      const catalogue = await aiCredits.readPublishedPlanCatalogue({ actorId: auth.actor.id });
      if (action === 'start_trial') {
        const planId = typeof input.planId === 'string' && input.planId.trim() ? input.planId.trim() : '';
        const plan = catalogue.publicPlans.find((item) => item.id === planId && item.signupEnabled === true
          && Number.isSafeInteger(item.trialDays) && item.trialDays >= 1 && item.trialDays <= 30);
        if (!plan) return json({ error: 'A published, signup-enabled trial plan is not available.', code: 'TRIAL_PLAN_NOT_PUBLISHED' }, 409);
        if (typeof aiCredits.startTrial !== 'function') {
          return json({ error: 'Durable subscription trial persistence is not configured.', code: 'SUBSCRIPTION_PERSISTENCE_UNAVAILABLE' }, 503);
        }
        try {
          const result = await aiCredits.startTrial({ actorId: auth.actor.id, planVersionId: plan.versionId, idempotencyKey });
          return json({ ok: true, duplicate: result.duplicate, subscription: { status: result.status, planVersionId: plan.versionId, trialEndsAt: result.trialEndsAt, revision: result.revision }, plan: { id: plan.id, name: plan.name } }, result.duplicate ? 200 : 201);
        } catch (error) {
          const status = [400, 401, 403, 404, 409].includes(Number(error?.status)) ? Number(error.status) : 503;
          return json({ error: 'Subscription trial could not be persisted safely.', code: status === 409 ? 'SUBSCRIPTION_CONFLICT' : 'SUBSCRIPTION_UPDATE_UNAVAILABLE' }, status);
        }
      }
      const freePlan = catalogue.publicPlans.find((item) => item.id === 'free'
        && item.monthlyPricePaise === 0 && item.annualPricePaise === 0);
      if (!freePlan) return json({ error: 'A published zero-price Free plan version is unavailable.', code: 'FREE_PLAN_NOT_PUBLISHED' }, 409);
      if (typeof aiCredits.switchToFree !== 'function') {
        return json({ error: 'Durable subscription persistence is not configured.', code: 'SUBSCRIPTION_PERSISTENCE_UNAVAILABLE' }, 503);
      }
      try {
        const result = await aiCredits.switchToFree({ actorId: auth.actor.id, planVersionId: freePlan.versionId, idempotencyKey });
        return json({ ok: true, duplicate: result.duplicate, subscription: { status: result.status, planVersionId: freePlan.versionId, revision: result.revision }, plan: { id: 'free', name: 'Free' } }, result.duplicate ? 200 : 200);
      } catch (error) {
        const status = [400, 401, 403, 404, 409].includes(Number(error?.status)) ? Number(error.status) : 503;
        return json({ error: 'Free-plan transition could not be persisted safely.', code: status === 409 ? 'SUBSCRIPTION_CONFLICT' : 'SUBSCRIPTION_UPDATE_UNAVAILABLE' }, status);
      }
    }

    if (url.pathname === AI_LEDGER_PATH && adjustmentRequest) {
      const parsed = await readJsonObject(request, MAX_ADJUSTMENT_BODY_BYTES);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const input = parsed.value;
      if (Object.keys(input).some((key) => !['creditsDelta', 'reason', 'idempotencyKey'].includes(key))) return json({ error: 'Unsupported AI credit adjustment fields.' }, 400);
      const creditsDelta = typeof input.creditsDelta === 'number' || typeof input.creditsDelta === 'string' ? Number(input.creditsDelta) : NaN;
      const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
      const idempotencyKey = typeof input.idempotencyKey === 'string' ? input.idempotencyKey.trim() : '';
      if (!Number.isSafeInteger(creditsDelta) || creditsDelta === 0 || Math.abs(creditsDelta) > 10_000
        || reason.length < 3 || reason.length > 300 || /[\u0000-\u001f\u007f]/.test(reason)
        || !/^[A-Za-z0-9._:-]{8,100}$/.test(idempotencyKey)) return json({ error: 'AI credit adjustment details are invalid.' }, 400);
      if (typeof aiCredits?.adjustLedger !== 'function') return json({ error: 'Atomic owner-authorized AI credit adjustment is not configured.' }, 503);
      try {
        const result = await aiCredits.adjustLedger({ creditsDelta, reason, actorId: auth.actor.id, idempotencyKey: 'admin-adjustment:' + idempotencyKey });
        return json({ ok: true, duplicate: result.duplicate, entry: result.entry }, result.duplicate ? 200 : 201);
      } catch (error) {
        const status = [400, 401, 403, 404, 409].includes(Number(error?.status)) ? Number(error.status) : 503;
        return json({ error: 'AI credit adjustment could not be verified.', code: 'AI_CREDIT_ADJUSTMENT_UNAVAILABLE' }, status);
      }
    }

    if (url.pathname === AI_LEDGER_PATH) {
      const rawLimit = url.searchParams.get('limit');
      const requestedLimit = rawLimit === null ? 50 : Number(rawLimit);
      const limit = Number.isSafeInteger(requestedLimit) ? Math.max(1, Math.min(100, requestedLimit)) : 50;
      if (typeof aiCredits?.readBillingProjection !== 'function') {
        return json({ error: 'Durable billing read projection is not configured.', code: 'BILLING_READ_UNAVAILABLE' }, 503);
      }
      const projection = await aiCredits.readBillingProjection({ actorId: auth.actor.id, limit });
      return json({
        entries: projection.entries,
        summary: { ...projection.aiCredits, balanceByBucket: projection.aiCredits.bucketBalances },
        totalEntries: projection.totalEntries,
      });
    }

    if (url.pathname === SUBSCRIPTION_PATH) {
      if (typeof aiCredits?.reconcileSubscriptionExpiry !== 'function'
        || typeof aiCredits?.readBillingProjection !== 'function'
        || typeof aiCredits?.readPublishedPlanCatalogue !== 'function') {
        return json({ error: 'Durable subscription and plan-catalogue reads are not configured.', code: 'BILLING_READ_UNAVAILABLE' }, 503);
      }
      await aiCredits.reconcileSubscriptionExpiry();
      const projection = await aiCredits.readBillingProjection({ actorId: auth.actor.id, limit: 50 });
      const catalogue = await aiCredits.readPublishedPlanCatalogue({ actorId: auth.actor.id });
      const rawSubscription = projection.subscription
        ? { ...projection.subscription, planId: projection.plan?.id || 'free' }
        : { status: 'free', planId: 'free', trialUsed: false };
      const trialEndsAt = rawSubscription.trialEndsAt || null;
      const trialExpired = rawSubscription.status === 'trialing' && trialEndsAt
        && Date.parse(trialEndsAt) <= now();
      const subscriptionStatus = trialExpired ? 'expired' : rawSubscription.status;
      const subscriptionPlanId = ['free', 'expired', 'cancelled'].includes(subscriptionStatus) ? 'free' : rawSubscription.planId;
      const daysRemaining = subscriptionStatus === 'trialing' && trialEndsAt
        ? Math.max(0, Math.ceil((Date.parse(trialEndsAt) - now()) / 86_400_000))
        : 0;
      const subscription = {
        ...rawSubscription,
        status: subscriptionStatus,
        planId: subscriptionPlanId,
        daysRemaining,
        trialExpired: Boolean(trialExpired),
      };
      const plan = subscriptionPlanId === 'free'
        ? { id: 'free', name: 'Free', status: 'active' }
        : { id: projection.plan.id, name: projection.plan.name, status: projection.plan.status };
      // Keep the legacy invoice array for older clients; the Billing screen uses
      // the tenant-scoped immutable invoice registry endpoints below.
      const settings = await stores.readStore('settings') ?? {};
      const billing = settings.billing || {};
      const publicPlans = catalogue.publicPlans;
      const hasPurchasablePlan = publicPlans.some((item) => item.signupEnabled === true
        && ((item.monthlyPricePaise ?? 0) > 0 || (item.annualPricePaise ?? 0) > 0));
      return json({
        subscription,
        plan,
        entitlements: projection.plan?.entitlements || {},
        publicPlans,
        catalogue: {
          version: catalogue.version,
          draft: catalogue.draft,
          publicPlans,
          proposedPlans: getPublicDraftPlans(),
        },
        checkoutAvailable: provider?.ready === true && provider?.mode === 'sandbox' && catalogue.draft === false && hasPurchasablePlan,
        checkoutMode: provider?.mode === 'sandbox' ? 'sandbox' : null,
        refundWorkflowAvailable: typeof billingRegistry?.prepareCashfreeRefundContext === 'function'
          && typeof billingRegistry?.listRefundEvents === 'function'
          && typeof billingRegistry?.appendRefundEvent === 'function',
        refundSubmissionAvailable: provider?.ready === true && provider?.mode === 'sandbox',
        billingInvoices: Array.isArray(billing.invoices) ? billing.invoices : [],
        trialPolicy: { days: 14, noCardRequired: true, automaticDowngrade: 'free', autoCharge: false },
      });
    }

    if (url.pathname !== ENTITLEMENTS_PATH) return json({ error: 'Not found.' }, 404);
    const settings = await stores.readStore('settings') ?? {};
    const billing = settings.billing || {};
    const workspace = await stores.readStore('workspace') ?? {};
    const { plan, entitlements, planCatalogueVersion, isDraftCatalogue, subscription } = resolveWorkspaceEntitlements(settings, new Date(now()));
    const month = getAiUsageMonth(new Date(now()));
    const ledger = normalizeAiCreditLedger(await aiCredits.readLedger({ limit: 10_000 }));
    const aiUsage = monthlyAiUsageFromLedger(ledger, month);
    const usage = {
      seats: auth.users.filter((user) => user.active === true).length,
      activeJobs: countActiveJobs(workspace.requirements || []),
      storageBytes: null,
      aiCredits: aiUsage.creditsUsed,
    };
    const enforcementEnabled = billing.enforcementEnabled === true;
    const aiCreditLimit = entitlements.includedAiCredits;
    const aiCreditsRemaining = aiCreditLimit == null ? null : Math.max(0, Number(aiCreditLimit) - aiUsage.creditsUsed);
    const aiLedgerSummary = getAiCreditLedgerBalances(ledger, { month, at: new Date(now()) });
    return json({
      plan: { id: plan.id, name: plan.name, status: plan.status },
      subscription: subscription || { status: 'free', planId: billing.planId || 'free', trialUsed: false, daysRemaining: 0, trialExpired: false },
      entitlements,
      access: getFeatureAccess(entitlements),
      limitStatus: getLimitStatus(entitlements, usage),
      usage,
      aiCredits: { month, used: aiUsage.creditsUsed, limit: aiCreditLimit, remaining: aiCreditsRemaining, byTask: aiUsage.byTask, updatedAt: aiUsage.updatedAt, unit: 'successful_generation', ledger: aiLedgerSummary },
      catalogue: { version: planCatalogueVersion, draft: isDraftCatalogue, publicPlans: getPublicDraftPlans() },
      enforcement: { enabled: enforcementEnabled, activeJobs: enforcementEnabled, reason: enforcementEnabled ? 'Workspace SaaS enforcement is enabled.' : 'Draft SaaS entitlements are informational; current workspace features are not blocked.' },
    });
  } catch {
    return json({ error: 'Billing data could not be verified. Try again later.' }, 503);
  }
}
