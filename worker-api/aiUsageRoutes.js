import { getAiUsageMonth, normalizeAiMonthlyUsage } from '../server/aiCreditUsage.js';
import { resolveWorkspaceEntitlements } from '../server/entitlementService.js';
import { reconcileAiCreditReservations, listAiCreditRefundHistory } from '../server/aiCreditReservations.js';

const AI_TASKS = new Set(['match', 'jd', 'cv', 'email']);
const AI_ACTIONS = new Set(['reserve', 'settle', 'release', 'refund']);
const GENERATION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request) {
  const item = String(request.headers.get('cookie') || '').split(';').map((part) => part.trim()).find((part) => part.startsWith('recruitos_session='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice('recruitos_session='.length)); } catch { return ''; }
}

async function readJson(request) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 16_384) return { error: 'Request is too large.', status: 413 };
  try {
    const value = raw ? JSON.parse(raw) : {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'JSON body must be an object.', status: 400 };
    return { value };
  } catch { return { error: 'Invalid JSON.', status: 400 }; }
}

async function persistAudit(stores, actor, action, entityType, generationId, task, now, extraDetails = {}) {
  const current = await stores.readStore('audit-events') ?? [];
  if (!Array.isArray(current)) throw new Error('RecruitOS audit store is unavailable.');
  const event = {
    id: globalThis.crypto.randomUUID(),
    actorId: actor.id,
    actorName: actor.name || 'Workspace user',
    action,
    entityType,
    entityId: generationId,
    changedFields: ['released', 'refunded'].includes(action)
      ? ['task', 'credit_amount', 'reason', 'approval_reference', 'idempotency_key']
      : ['task', 'credit_amount', 'idempotency_key'],
    details: { generationId, task, provider: 'local-ollama', ...extraDetails },
    at: new Date(now()).toISOString(),
  };
  await stores.writeStore('audit-events', [...current, event]);
}

/**
 * Authenticated reserve/settle/release operations for browser-local Ollama.
 * Prompts, CV text and generated content never enter this API.
 */
export async function handleAiUsageRoute(request, { sessions, stores, now = () => Date.now() }) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/ai/usage') return null;
  const reconciliationRequest = request.method === 'GET' && url.searchParams.get('view') === 'reconciliation';
  const refundHistoryRequest = request.method === 'GET' && url.searchParams.get('view') === 'refund-history';
  if (!reconciliationRequest && !refundHistoryRequest && request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }

  const token = cookieValue(request);
  if (!token) return json({ error: 'Sign in required.' }, 401);
  let users, session;
  try {
    users = await stores.readStore('users');
    if (users == null) return null;
    if (!Array.isArray(users)) return json({ error: 'Workspace user store is unavailable.' }, 503);
    session = await sessions.get(token);
  } catch { return json({ error: 'AI usage could not be authenticated.' }, 503); }
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return json({ error: 'Sign in required.' }, 401);
  const actor = users.find((user) => user.id === session.userId && user.active === true);
  if (!actor) {
    try { await sessions.revoke(token); } catch {}
    return json({ error: 'Sign in required.' }, 401);
  }

  if (reconciliationRequest || refundHistoryRequest) {
    if (actor.isOwner !== true) {
      return json({ error: 'Only the workspace owner can review AI credit history.', code: 'AI_CREDIT_HISTORY_OWNER_REQUIRED' }, 403);
    }
    let historyLimit = 25;
    let historyOffset = 0;
    if (refundHistoryRequest) {
      const rawLimit = url.searchParams.get('limit') ?? '25';
      const rawOffset = url.searchParams.get('offset') ?? '0';
      if (!/^(?:[1-9]|[1-9]\d|100)$/.test(rawLimit) || !/^(?:0|[1-9]\d{0,3}|10000)$/.test(rawOffset)) {
        return json({ error: 'AI credit refund history pagination is invalid.', code: 'AI_CREDIT_REFUND_HISTORY_PAGE_INVALID' }, 400);
      }
      historyLimit = Number(rawLimit);
      historyOffset = Number(rawOffset);
    }
    if (typeof stores.readAiCreditLedgerComplete !== 'function') {
      return json({ error: 'AI credit ledger reconciliation is unavailable.', code: 'AI_CREDIT_RECONCILIATION_UNAVAILABLE' }, 503);
    }
    try {
      // Require the tenant repository's count-verified, stable-order paged read.
      // A bounded or incomplete result must never be presented as reconciliation.
      const ledger = await stores.readAiCreditLedgerComplete(10_000);
      if (!Array.isArray(ledger) || ledger.length > 10_000) {
        return json({ error: 'The AI credit ledger is too large to verify completely. No partial history or reconciliation was returned.', code: 'AI_CREDIT_RECONCILIATION_INCOMPLETE' }, 503);
      }
      if (refundHistoryRequest) {
        const history = listAiCreditRefundHistory(ledger, { limit: historyLimit, offset: historyOffset });
        return json({ ok: true, history });
      }
      const report = reconcileAiCreditReservations(ledger, { at: new Date(now()), staleAfterMs: 15 * 60 * 1000 });
      const taskByGeneration = new Map(ledger
        .filter((entry) => entry.type === 'reservation' && entry.referenceId)
        .map((entry) => [entry.referenceId, entry.task]));
      const safeRow = (row) => ({
        generationId: row.generationId,
        task: taskByGeneration.get(row.generationId) || null,
        status: row.status,
        bucket: row.bucket,
        credits: row.credits,
        month: row.month,
        createdAt: row.createdAt,
        ageMs: row.ageMs,
        stale: row.stale,
      });
      return json({
        ok: true,
        report: {
          total: report.total,
          reserved: report.reserved,
          settled: report.settled,
          released: report.released,
          refunded: report.refunded,
          staleAfterMs: 15 * 60 * 1000,
          staleReservations: report.staleReservations.map(safeRow),
        },
      });
    } catch {
      return json({
        error: refundHistoryRequest
          ? 'AI credit refund history could not be verified. No partial history was returned.'
          : 'AI credit ledger integrity could not be verified. No reconciliation results were returned.',
        code: refundHistoryRequest ? 'AI_CREDIT_REFUND_HISTORY_INVALID' : 'AI_CREDIT_RECONCILIATION_INVALID',
      }, 503);
    }
  }

  const parsed = await readJson(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const action = String(parsed.value.action || '');
  const task = String(parsed.value.task || '');
  const generationId = String(parsed.value.generationId || '');
  if (!AI_ACTIONS.has(action) || !AI_TASKS.has(task) || !GENERATION_ID_PATTERN.test(generationId)) {
    return json({ error: 'AI credit action details are invalid.', code: 'AI_CREDIT_ACTION_INVALID' }, 400);
  }

  try {
    if (action === 'reserve') {
      let roles, settings;
      try {
        [roles, settings] = await Promise.all([stores.readStore('roles'), stores.readStore('settings')]);
      } catch { return json({ error: 'AI permissions or billing settings could not be verified.' }, 503); }
      const role = Array.isArray(roles) ? roles.find((item) => item.id === actor.roleId) : null;
      const modules = Array.isArray(role?.modules) ? role.modules : [];
      if (actor.isOwner !== true && !modules.includes('AI Assistant')) {
        return json({ error: 'Ask the workspace owner to enable AI Assistant for your role.' }, 403);
      }
      const saved = settings && typeof settings === 'object' && !Array.isArray(settings) ? settings : {};
      const billing = saved.billing && typeof saved.billing === 'object' && !Array.isArray(saved.billing) ? saved.billing : {};
      const { entitlements } = resolveWorkspaceEntitlements(saved, new Date(now()));
      const month = getAiUsageMonth(new Date(now()));
      const priorUsage = normalizeAiMonthlyUsage(billing, month).creditsUsed;
      const includedCredits = entitlements.includedAiCredits;
      if (includedCredits !== null && (!Number.isSafeInteger(includedCredits) || includedCredits < 0)) {
        return json({ error: 'AI credit entitlement could not be verified.', code: 'AI_CREDIT_ENTITLEMENT_INVALID' }, 503);
      }
      const result = await stores.reserveAiCredit({
        month, task, generationId, credits: 1, includedCredits,
        priorUsageCredits: priorUsage, enforcementEnabled: billing.enforcementEnabled === true,
        actorId: actor.id,
      });
      if (result.blocked) {
        const used = includedCredits === null ? null : Math.max(0, includedCredits - result.availableCredits);
        return json({
          error: 'Monthly AI credits exhausted for this plan.',
          code: 'AI_CREDITS_EXHAUSTED',
          limit: includedCredits,
          used,
          remaining: result.availableCredits,
        }, 429);
      }
      if (result.duplicate || result.status !== 'reserved') {
        return json({
          error: 'This AI generation key has already been reserved or processed. Start a new draft request.',
          code: 'AI_GENERATION_ALREADY_PROCESSED',
          state: result.status,
        }, 409);
      }
      if (!result.entry) return json({ error: 'AI credit reservation could not be confirmed.' }, 503);
      await persistAudit(stores, actor, 'reserved', 'AI credit reservation', generationId, task, now).catch(() => {});
      return json({ ok: true, action, status: result.status, entry: result.entry, month }, 201);
    }

    if (action === 'settle') {
      const result = await stores.settleAiCredit({ task, generationId, actorId: actor.id });
      if (!result.entry) return json({ error: 'AI credit settlement could not be confirmed.', code: 'AI_CREDIT_SETTLEMENT_PENDING' }, 503);
      if (!result.duplicate) {
        await persistAudit(stores, actor, 'settled', 'AI credit reservation', generationId, task, now).catch(() => {});
        await persistAudit(stores, actor, 'generated', 'AI draft', generationId, task, now).catch(() => {});
      }
      return json({ ok: true, action, status: result.status, duplicate: result.duplicate, entry: result.entry });
    }

    const refund = action === 'refund';
    if (actor.isOwner !== true) {
      return json({
        error: refund ? 'Only the workspace owner can approve refunds for settled AI generations.' : 'Only the workspace owner can approve release of reserved AI credits.',
        code: refund ? 'AI_CREDIT_REFUND_OWNER_REQUIRED' : 'AI_CREDIT_RELEASE_OWNER_REQUIRED',
      }, 403);
    }
    const reason = typeof parsed.value.reason === 'string' ? parsed.value.reason.trim() : '';
    const approvalReference = typeof parsed.value.approvalReference === 'string' ? parsed.value.approvalReference.trim() : '';
    if (reason.length < 3 || reason.length > 160 || approvalReference.length < 1 || approvalReference.length > 80) {
      return json({
        error: refund ? 'A refund reason and owner approval reference are required.' : 'A release reason and owner approval reference are required.',
        code: refund ? 'AI_CREDIT_REFUND_APPROVAL_REQUIRED' : 'AI_CREDIT_RELEASE_APPROVAL_REQUIRED',
      }, 400);
    }
    const result = refund
      ? await stores.refundAiCredit({ task, generationId, reason, approvalReference, actorId: actor.id })
      : await stores.releaseAiCredit({ task, generationId, reason, approvalReference, actorId: actor.id });
    const expectedStatus = refund ? 'refunded' : 'released';
    if (!result.entry || result.status !== expectedStatus) {
      return json({
        error: refund ? 'AI credit refund could not be confirmed.' : 'AI credit reservation release could not be confirmed.',
        code: refund ? 'AI_CREDIT_REFUND_PENDING' : 'AI_CREDIT_RELEASE_PENDING',
      }, 503);
    }
    if (!result.duplicate) {
      await persistAudit(
        stores, actor, refund ? 'refunded' : 'released',
        refund ? 'AI credit generation' : 'AI credit reservation',
        generationId, task, now, { reason, approvalReference },
      ).catch(() => {});
    }
    return json({ ok: true, action, status: result.status, duplicate: result.duplicate, entry: result.entry });
  } catch {
    const code = action === 'reserve' ? 'AI_CREDIT_RESERVATION_UNAVAILABLE'
      : action === 'settle' ? 'AI_CREDIT_SETTLEMENT_PENDING'
        : action === 'release' ? 'AI_CREDIT_RELEASE_PENDING' : 'AI_CREDIT_REFUND_PENDING';
    return json({
      error: 'AI credit operation could not be confirmed. Any existing reservation remains held for reconciliation.',
      code,
    }, 503);
  }
}
