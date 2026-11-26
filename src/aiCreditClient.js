const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const AI_TASKS = new Set(['match', 'jd', 'cv', 'email']);
const AI_ACTIONS = new Set(['reserve', 'settle', 'release']);

export class AiCreditActionError extends Error {
  constructor(message, status = 0, code = 'AI_CREDIT_ACTION_FAILED') {
    super(message);
    this.name = 'AiCreditActionError';
    this.status = status;
    this.code = code;
  }
}

export async function requestAiCreditAction({ action, task, generationId, fetchImpl = globalThis.fetch } = {}) {
  if (!AI_ACTIONS.has(action) || !AI_TASKS.has(task) || !UUID_PATTERN.test(String(generationId || ''))) {
    throw new TypeError('AI credit action details are invalid.');
  }
  if (typeof fetchImpl !== 'function') throw new AiCreditActionError('AI credit service is unavailable.');

  let response;
  try {
    response = await fetchImpl('/api/ai/usage', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, task, generationId }),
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
 * Holds a credit before local inference, settles only after a usable draft is
 * returned, and releases only when inference fails before a usable result.
 * A successful draft is preserved if settlement is temporarily unavailable;
 * its reservation remains held for an idempotent retry/reconciliation.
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
    // A lost network response can happen after the server committed the hold.
    // Try an idempotent release only when the reservation outcome is unknown.
    if (error?.status === 0) {
      try {
        await requestAction({ action: 'release', task, generationId });
        return { ok: false, error, pendingAction: null };
      } catch (releaseError) {
        return { ok: false, error, pendingAction: 'release', pendingError: releaseError };
      }
    }
    return { ok: false, error, pendingAction: null };
  }

  let generated;
  try {
    generated = await generate();
    if (!generated || typeof generated.content !== 'string' || !generated.content.trim()) {
      throw new Error('Local AI returned an empty draft.');
    }
  } catch (error) {
    try {
      await requestAction({ action: 'release', task, generationId });
      return { ok: false, error, pendingAction: null };
    } catch (releaseError) {
      return { ok: false, error, pendingAction: 'release', pendingError: releaseError };
    }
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
