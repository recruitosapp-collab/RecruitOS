const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const AI_TASKS = new Set(['match', 'jd', 'cv', 'email']);
const AI_ACTIONS = new Set(['reserve', 'settle', 'release', 'refund']);

export class AiCreditActionError extends Error {
  constructor(message, status = 0, code = 'AI_CREDIT_ACTION_FAILED') {
    super(message);
    this.name = 'AiCreditActionError';
    this.status = status;
    this.code = code;
  }
}

export async function requestAiCreditAction({ action, task, generationId, reason, approvalReference, fetchImpl = globalThis.fetch } = {}) {
  const requiresApproval = action === 'release' || action === 'refund';
  if (!AI_ACTIONS.has(action) || !AI_TASKS.has(task) || !UUID_PATTERN.test(String(generationId || ''))
    || (requiresApproval && (typeof reason !== 'string' || reason.trim().length < 3 || reason.trim().length > 160
      || typeof approvalReference !== 'string' || approvalReference.trim().length < 1 || approvalReference.trim().length > 80))) {
    throw new TypeError('AI credit action details are invalid.');
  }
  if (typeof fetchImpl !== 'function') throw new AiCreditActionError('AI credit service is unavailable.');

  let response;
  try {
    response = await fetchImpl('/api/ai/usage', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, task, generationId, ...(requiresApproval ? { reason: reason.trim(), approvalReference: approvalReference.trim() } : {}) }),
    });
  } catch {
    throw new AiCreditActionError('AI credit service could not be reached.', 0, 'AI_CREDIT_SERVICE_UNAVAILABLE');
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AiCreditActionError(
      payload?.error || 'AI credit operation could not be confirmed.',
      response.status,
      payload?.code || 'AI_CREDIT_ACTION_FAILED',
    );
  }
  if (!payload || payload.ok !== true || payload.action !== action) {
    throw new AiCreditActionError('AI credit service returned an unexpected response.', 502, 'AI_CREDIT_RESPONSE_INVALID');
  }
  return payload;
}

/**
 * Holds a credit before local inference and settles only after a usable draft
 * is returned. Pre-success release is deliberately owner-approved by a separate
 * UI action because the Worker cannot independently verify a browser-reported
 * local Ollama failure. A successful draft is preserved if settlement is pending.
 */
export async function generateWithReservedCredits({
  task,
  generationId,
  generate,
  requestAction = requestAiCreditAction,
} = {}) {
  if (!AI_TASKS.has(task) || !UUID_PATTERN.test(String(generationId || '')) || typeof generate !== 'function') {
    throw new TypeError('Reserved AI generation details are invalid.');
  }

  try {
    await requestAction({ action: 'reserve', task, generationId });
  } catch (error) {
    // The response may have been lost after the hold committed. Never release
    // automatically from an untrusted browser report; leave it for owner review.
    return { ok: false, error, pendingAction: error?.status === 0 ? 'release' : null };
  }

  let generated;
  try {
    generated = await generate();
    if (!generated || typeof generated.content !== 'string' || !generated.content.trim()) {
      throw new Error('Local AI returned an empty draft.');
    }
  } catch (error) {
    // The Worker cannot verify a browser-local model failure. Keep the hold
    // until a workspace owner explicitly approves its release.
    return { ok: false, error, pendingAction: 'release' };
  }

  try {
    const settlement = await requestAction({ action: 'settle', task, generationId });
    return {
      ok: true,
      content: generated.content,
      model: generated.model || '',
      settlement,
      pendingAction: null,
    };
  } catch (settlementError) {
    return {
      ok: true,
      content: generated.content,
      model: generated.model || '',
      pendingAction: 'settle',
      pendingError: settlementError,
    };
  }
}


/**
 * Read-only owner dashboard data for outstanding AI reservations.
 * The Worker returns only ledger-derived metadata, never prompts or draft text.
 */
export async function fetchAiCreditReconciliation({ fetchImpl = globalThis.fetch } = {}) {
  if (typeof fetchImpl !== 'function') throw new AiCreditActionError('AI credit service is unavailable.');
  let response;
  try {
    response = await fetchImpl('/api/ai/usage?view=reconciliation', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new AiCreditActionError('AI credit reconciliation could not be reached.', 0, 'AI_CREDIT_RECONCILIATION_UNAVAILABLE');
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AiCreditActionError(
      payload?.error || 'AI credit reconciliation could not be confirmed.',
      response.status,
      payload?.code || 'AI_CREDIT_RECONCILIATION_FAILED',
    );
  }
  const report = payload?.report;
  if (payload?.ok !== true || !report || !Number.isSafeInteger(report.total) || report.total < 0
    || !Number.isSafeInteger(report.reserved) || report.reserved < 0
    || !Number.isSafeInteger(report.settled) || report.settled < 0
    || !Number.isSafeInteger(report.released) || report.released < 0
    || !Number.isSafeInteger(report.refunded) || report.refunded < 0
    || report.reserved + report.settled + report.released + report.refunded !== report.total
    || report.staleAfterMs !== 900_000 || !Array.isArray(report.staleReservations)) {
    throw new AiCreditActionError('AI credit reconciliation response is invalid.', 502, 'AI_CREDIT_RECONCILIATION_RESPONSE_INVALID');
  }
  for (const row of report.staleReservations) {
    if (!row || typeof row !== 'object'
      || !UUID_PATTERN.test(String(row.generationId || ''))
      || !AI_TASKS.has(row.task)
      || !['included', 'unmetered', 'purchased', 'admin'].includes(row.bucket)
      || !Number.isSafeInteger(row.credits) || row.credits < 1
      || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(row.month || ''))
      || typeof row.createdAt !== 'string' || !Number.isFinite(Date.parse(row.createdAt))
      || !Number.isSafeInteger(row.ageMs) || row.ageMs < 900_000 || row.stale !== true
      || row.status !== 'reserved') {
      throw new AiCreditActionError('AI credit reconciliation row is invalid.', 502, 'AI_CREDIT_RECONCILIATION_ROW_INVALID');
    }
  }
  return report;
}

/**
 * Fetch owner-only historical settled generations and refund outcomes.
 * Only safe ledger metadata is accepted; reasons, actors and prompt data are excluded.
 */
export async function fetchAiCreditRefundHistory({ limit = 25, offset = 0, fetchImpl = globalThis.fetch } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100
    || !Number.isSafeInteger(offset) || offset < 0 || offset > 10_000) {
    throw new TypeError('AI credit refund history pagination is invalid.');
  }
  if (typeof fetchImpl !== 'function') throw new AiCreditActionError('AI credit service is unavailable.');

  let response;
  try {
    response = await fetchImpl(`/api/ai/usage?view=refund-history&limit=${limit}&offset=${offset}`, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new AiCreditActionError('AI credit refund history could not be reached.', 0, 'AI_CREDIT_REFUND_HISTORY_UNAVAILABLE');
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AiCreditActionError(
      payload?.error || 'AI credit refund history could not be confirmed.',
      response.status,
      payload?.code || 'AI_CREDIT_REFUND_HISTORY_FAILED',
    );
  }

  const history = payload?.history;
  if (payload?.ok !== true || !history
    || !Number.isSafeInteger(history.total) || history.total < 0
    || history.offset !== offset || history.limit !== limit
    || !Array.isArray(history.items) || history.items.length > limit
    || typeof history.hasMore !== 'boolean'
    || history.hasMore !== (offset + history.items.length < history.total)) {
    throw new AiCreditActionError('AI credit refund history response is invalid.', 502, 'AI_CREDIT_REFUND_HISTORY_RESPONSE_INVALID');
  }
  for (const row of history.items) {
    if (!row || typeof row !== 'object'
      || !UUID_PATTERN.test(String(row.generationId || ''))
      || !AI_TASKS.has(row.task)
      || !['included', 'unmetered', 'purchased', 'admin'].includes(row.bucket)
      || !Number.isSafeInteger(row.credits) || row.credits < 1
      || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(row.month || ''))
      || typeof row.createdAt !== 'string' || !Number.isFinite(Date.parse(row.createdAt))
      || !['settled', 'refunded'].includes(row.status)
      || (row.status === 'settled' && row.refundedAt !== null)
      || (row.status === 'refunded' && (typeof row.refundedAt !== 'string' || !Number.isFinite(Date.parse(row.refundedAt))))) {
      throw new AiCreditActionError('AI credit refund history row is invalid.', 502, 'AI_CREDIT_REFUND_HISTORY_ROW_INVALID');
    }
  }
  return history;
}
