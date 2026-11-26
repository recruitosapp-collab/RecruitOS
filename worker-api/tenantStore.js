const STORE_KEYS = new Set([
  'users',
  'workspace',
  'documents',
  'roles',
  'sessions',
  'audit-events',
  'settings',
]);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeProjectUrl(value) {
  let url;
  try {
    url = new URL(String(value || '').trim());
  } catch {
    throw new Error('RecruitOS Supabase URL is invalid.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

function validateStoreKey(storeKey) {
  if (!STORE_KEYS.has(storeKey)) throw new Error('Unknown RecruitOS persistence store.');
}

async function assertSuccessful(response) {
  if (!response?.ok) {
    throw new Error(`RecruitOS cloud store request failed (HTTP ${Number(response?.status) || 502}).`);
  }
}

const AI_TASKS = new Set(['match', 'jd', 'cv', 'email']);
const AI_GENERATION_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const AI_MONTH_PATTERN = /^[0-9]{4}-(0[1-9]|1[0-2])$/;

function validateAiActorId(value) {
  if (value !== null && value !== undefined
    && (typeof value !== 'string' || !value.trim() || value.length > 128)) {
    throw new Error('RecruitOS AI credit actor is invalid.');
  }
  return value || null;
}

function assertAiCreditRpcEntry(row, tenantId, expected) {
  if (!row || typeof row !== 'object' || Array.isArray(row)
    || String(row.tenant_id || '').toLowerCase() !== String(tenantId).toLowerCase()
    || row.entry_type !== expected.type
    || !['included', 'admin', 'purchased', 'unmetered'].includes(row.bucket)
    || !Number.isSafeInteger(row.credits_delta)
    || (expected.exactDelta !== undefined && row.credits_delta !== expected.exactDelta)
    || (expected.negative === true && row.credits_delta >= 0)
    || (expected.positive === true && row.credits_delta <= 0)
    || !AI_MONTH_PATTERN.test(String(row.month || ''))
    || row.month.startsWith('0000-')
    || row.task !== expected.task
    || row.idempotency_key !== expected.idempotencyKey
    || row.reference_id !== expected.generationId
    || typeof row.id !== 'string' || !row.id
    || !Number.isFinite(Date.parse(row.created_at))) {
    throw new Error('RecruitOS AI credit RPC returned an inconsistent ledger entry.');
  }
  if (expected.month && row.month !== expected.month) {
    throw new Error('RecruitOS AI credit RPC returned an entry for a different billing month.');
  }
}

function mapAiCreditRpcEntry(row) {
  return {
    id: row.id,
    type: row.entry_type,
    bucket: row.bucket,
    creditsDelta: row.credits_delta,
    month: row.month,
    task: row.task,
    idempotencyKey: row.idempotency_key,
    referenceId: row.reference_id,
    ...(row.reason ? { reason: row.reason } : {}),
    ...(row.actor_id ? { actorId: row.actor_id } : {}),
    createdAt: row.created_at,
    ...(row.expires_at ? { expiresAt: row.expires_at } : {}),
  };
}

/**
 * Worker-native, tenant-scoped access to RecruitOS workspace_stores.
 * The service-role key stays inside this server-side closure and is never
 * returned, logged, or copied into client-visible response data.
 */
export function createTenantStoreRepository({
  supabaseUrl,
  serviceRoleKey,
  tenantId,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
}) {
  const projectUrl = normalizeProjectUrl(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  if (!secret) throw new Error('RecruitOS Supabase service key is required.');
  if (!UUID_PATTERN.test(String(tenantId || '').trim())) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS cloud store fetch implementation is unavailable.');

  async function request(path, init) {
    const response = await fetchImpl(new URL(path, projectUrl), {
      ...init,
      headers: {
        apikey: secret,
        Authorization: `Bearer ${secret}`,
        Accept: 'application/json',
        ...init?.headers,
      },
    });
    await assertSuccessful(response);
    return response;
  }

  return Object.freeze({
    async readStore(storeKey) {
      validateStoreKey(storeKey);
      const url = new URL('/rest/v1/workspace_stores', projectUrl);
      url.searchParams.set('select', 'payload');
      url.searchParams.set('tenant_id', `eq.${tenantId}`);
      url.searchParams.set('store_key', `eq.${storeKey}`);
      const response = await request(url.pathname + url.search, { method: 'GET' });
      let rows;
      try {
        rows = await response.json();
      } catch {
        throw new Error('RecruitOS cloud store returned an invalid response.');
      }
      if (!Array.isArray(rows) || rows.length > 1) throw new Error('RecruitOS cloud store returned an unexpected result.');
      return rows[0]?.payload ?? null;
    },


    async bootstrapOwner(user) {
      if (!user || typeof user !== 'object' || Array.isArray(user)) throw new Error('RecruitOS owner account is invalid.');
      const response = await request('/rest/v1/rpc/recruitos_bootstrap_workspace_owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenantId, p_user: user }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS owner bootstrap returned an invalid response.'); }
      if (!result || typeof result !== 'object' || typeof result.created !== 'boolean' || !Array.isArray(result.users)) {
        throw new Error('RecruitOS owner bootstrap returned an unexpected result.');
      }
      return { created: result.created, reason: result.reason || null, users: result.users };
    },



    async readAiCreditLedger(limit = 10_000) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 10_000) throw new Error('RecruitOS AI credit ledger limit is invalid.');
      const url = new URL('/rest/v1/ai_credit_ledger', projectUrl);
      url.searchParams.set('select', '*');
      url.searchParams.set('tenant_id', `eq.${tenantId}`);
      url.searchParams.set('order', 'created_at.asc');
      url.searchParams.set('limit', String(limit));
      const response = await request(url.pathname + url.search, { method: 'GET' });
      let rows;
      try { rows = await response.json(); } catch { throw new Error('RecruitOS AI credit ledger returned an invalid response.'); }
      if (!Array.isArray(rows)) throw new Error('RecruitOS AI credit ledger returned an unexpected result.');
      return rows.map((row) => ({
        id: row.id,
        type: row.entry_type,
        bucket: row.bucket,
        creditsDelta: row.credits_delta,
        month: row.month,
        ...(row.task ? { task: row.task } : {}),
        idempotencyKey: row.idempotency_key,
        ...(row.reference_id ? { referenceId: row.reference_id } : {}),
        ...(row.reason ? { reason: row.reason } : {}),
        ...(row.actor_id ? { actorId: row.actor_id } : {}),
        createdAt: row.created_at,
        ...(row.expires_at ? { expiresAt: row.expires_at } : {}),
      }));
    },

    async readAiCreditLedgerComplete(limit = 10_000) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 10_000) throw new Error('RecruitOS AI credit ledger limit is invalid.');
      const pageSize = 500;
      const allRows = [];
      let expectedTotal = null;
      for (let offset = 0; offset < limit; offset += pageSize) {
        const url = new URL('/rest/v1/ai_credit_ledger', projectUrl);
        url.searchParams.set('select', '*');
        url.searchParams.set('tenant_id', `eq.${tenantId}`);
        url.searchParams.set('order', 'created_at.asc,id.asc');
        url.searchParams.set('limit', String(Math.min(pageSize, limit - offset)));
        url.searchParams.set('offset', String(offset));
        const response = await request(url.pathname + url.search, { method: 'GET', headers: { Prefer: 'count=exact' } });
        let rows;
        try { rows = await response.json(); } catch { throw new Error('RecruitOS AI credit ledger returned an invalid response.'); }
        if (!Array.isArray(rows) || rows.length > pageSize) throw new Error('RecruitOS AI credit ledger page is invalid.');
        const contentRange = response.headers.get('content-range') || '';
        const countMatch = contentRange.match(/^(\*|(\d+)-(\d+))\/(\d+)$/);
        if (!countMatch) throw new Error('RecruitOS AI credit ledger exact count could not be verified.');
        const pageTotal = Number(countMatch[4]);
        if (!Number.isSafeInteger(pageTotal) || pageTotal < 0 || pageTotal > limit) {
          throw new Error('RecruitOS AI credit ledger exceeds the complete-read limit.');
        }
        if (expectedTotal !== null && pageTotal !== expectedTotal) {
          throw new Error('RecruitOS AI credit ledger changed while pages were being read.');
        }
        if (rows.length === 0 ? countMatch[1] !== '*' : Number(countMatch[2]) !== offset || Number(countMatch[3]) !== offset + rows.length - 1) {
          throw new Error('RecruitOS AI credit ledger page range is inconsistent.');
        }
        expectedTotal = pageTotal;
        if (allRows.length + rows.length > expectedTotal) {
          throw new Error('RecruitOS AI credit ledger page exceeds its verified count.');
        }
        allRows.push(...rows);
        if (allRows.length === expectedTotal) break;
        if (rows.length === 0) throw new Error('RecruitOS AI credit ledger pagination is incomplete.');
      }
      if (expectedTotal === null || allRows.length !== expectedTotal) {
        throw new Error('RecruitOS AI credit ledger pagination is incomplete.');
      }
      return allRows.map((row) => ({
        id: row.id,
        type: row.entry_type,
        bucket: row.bucket,
        creditsDelta: row.credits_delta,
        month: row.month,
        ...(row.task ? { task: row.task } : {}),
        idempotencyKey: row.idempotency_key,
        ...(row.reference_id ? { referenceId: row.reference_id } : {}),
        ...(row.reason ? { reason: row.reason } : {}),
        ...(row.actor_id ? { actorId: row.actor_id } : {}),
        createdAt: row.created_at,
        ...(row.expires_at ? { expiresAt: row.expires_at } : {}),
      }));
    },

    async addCashfreePendingPayment(pendingPayment) {
      if (!pendingPayment || typeof pendingPayment !== 'object' || Array.isArray(pendingPayment)
        || typeof pendingPayment.orderId !== 'string' || !pendingPayment.orderId
        || pendingPayment.orderId.length > 45 || pendingPayment.status !== 'pending'
        || typeof pendingPayment.paymentSessionId !== 'string' || !pendingPayment.paymentSessionId) {
        throw new Error('RecruitOS Cashfree pending payment is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_add_cashfree_pending_payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenantId, p_pending_payment: pendingPayment }),
      });
      try {
        const result = await response.json();
        if (!result || typeof result.created !== 'boolean') throw new Error();
        return result;
      } catch { throw new Error('RecruitOS Cashfree pending payment result is invalid.'); }
    },

    async finalizeCashfreePayment({ orderId, paymentReference, paidAt, subscription, invoice }) {
      if (typeof orderId !== 'string' || !orderId || orderId.length > 45
        || typeof paymentReference !== 'string' || !paymentReference || paymentReference.length > 200
        || !Number.isFinite(Date.parse(paidAt))
        || !subscription || typeof subscription !== 'object' || Array.isArray(subscription)
        || !invoice || typeof invoice !== 'object' || Array.isArray(invoice) || invoice.status !== 'paid') {
        throw new Error('RecruitOS Cashfree finalization details are invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_finalize_cashfree_payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenantId,
          p_order_id: orderId,
          p_payment_reference: paymentReference,
          p_paid_at: paidAt,
          p_subscription: subscription,
          p_invoice: invoice,
        }),
      });
      try {
        const result = await response.json();
        if (!result || typeof result.alreadyPaid !== 'boolean') throw new Error();
        return result;
      } catch { throw new Error('RecruitOS Cashfree finalization result is invalid.'); }
    },


    async reserveAiCredit({ month, task, generationId, credits = 1, includedCredits, priorUsageCredits = 0, enforcementEnabled = false, actorId = null }) {
      if (!AI_MONTH_PATTERN.test(String(month || '')) || String(month).startsWith('0000-')
        || !AI_TASKS.has(task) || !AI_GENERATION_UUID_PATTERN.test(String(generationId || ''))
        || !Number.isSafeInteger(credits) || credits < 1 || credits > 10_000
        || (includedCredits !== null && (!Number.isSafeInteger(includedCredits) || includedCredits < 0))
        || !Number.isSafeInteger(priorUsageCredits) || priorUsageCredits < 0
        || typeof enforcementEnabled !== 'boolean'
        || typeof actorId !== 'string' || !actorId.trim() || actorId.length > 128) {
        throw new Error('RecruitOS AI reservation request is invalid.');
      }
      validateAiActorId(actorId);
      const response = await request('/rest/v1/rpc/recruitos_ai_credit_reserve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenantId, p_month: month, p_task: task,
          p_generation_id: generationId, p_credits: credits,
          p_included_credits: includedCredits, p_prior_usage_credits: priorUsageCredits,
          p_enforcement_enabled: enforcementEnabled, p_actor_id: actorId || null,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS AI reservation result is invalid.'); }
      if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('RecruitOS AI reservation result is invalid.');
      if (result.blocked === true) {
        if (!Number.isSafeInteger(result.availableCredits) || result.availableCredits < 0) {
          throw new Error('RecruitOS AI reservation balance result is invalid.');
        }
        return { blocked: true, availableCredits: result.availableCredits };
      }
      if (typeof result.duplicate !== 'boolean'
        || !['reserved', 'settled', 'released', 'refunded'].includes(result.status)) {
        throw new Error('RecruitOS AI reservation status is invalid.');
      }
      assertAiCreditRpcEntry(result.entry, tenantId, {
        type: 'reservation', exactDelta: -credits, task, month,
        idempotencyKey: 'ai-reservation:' + generationId, generationId,
      });
      return { duplicate: result.duplicate, status: result.status, entry: mapAiCreditRpcEntry(result.entry) };
    },

    async settleAiCredit({ task, generationId, actorId = null }) {
      if (!AI_TASKS.has(task) || !AI_GENERATION_UUID_PATTERN.test(String(generationId || ''))
        || typeof actorId !== 'string' || !actorId.trim() || actorId.length > 128) {
        throw new Error('RecruitOS AI settlement request is invalid.');
      }
      validateAiActorId(actorId);
      const response = await request('/rest/v1/rpc/recruitos_ai_credit_settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenantId, p_generation_id: generationId, p_actor_id: actorId || null }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS AI settlement result is invalid.'); }
      if (!result || typeof result !== 'object' || Array.isArray(result)
        || typeof result.duplicate !== 'boolean' || !['settled', 'refunded'].includes(result.status)) {
        throw new Error('RecruitOS AI settlement status is invalid.');
      }
      assertAiCreditRpcEntry(result.entry, tenantId, {
        type: 'usage', negative: true, task,
        idempotencyKey: 'ai-generation:' + generationId, generationId,
      });
      return { duplicate: result.duplicate, status: result.status, entry: mapAiCreditRpcEntry(result.entry) };
    },

    async releaseAiCredit({ task, generationId, reason, approvalReference, actorId }) {
      if (!AI_TASKS.has(task) || !AI_GENERATION_UUID_PATTERN.test(String(generationId || ''))
        || typeof reason !== 'string' || reason.trim().length < 3 || reason.trim().length > 160
        || typeof approvalReference !== 'string' || approvalReference.trim().length < 1 || approvalReference.trim().length > 80
        || typeof actorId !== 'string' || !actorId.trim() || actorId.length > 128) {
        throw new Error('RecruitOS AI release approval is invalid.');
      }
      validateAiActorId(actorId);
      const response = await request('/rest/v1/rpc/recruitos_ai_credit_release', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenantId, p_generation_id: generationId,
          p_reason: reason.trim(), p_approved_by: actorId.trim(),
          p_approval_reference: approvalReference.trim(),
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS AI release result is invalid.'); }
      if (!result || typeof result !== 'object' || Array.isArray(result)
        || typeof result.duplicate !== 'boolean' || result.status !== 'released') {
        throw new Error('RecruitOS AI release status is invalid.');
      }
      assertAiCreditRpcEntry(result.entry, tenantId, {
        type: 'reservation_release', positive: true, task,
        idempotencyKey: 'ai-reservation-release:' + generationId, generationId,
      });
      return { duplicate: result.duplicate, status: result.status, entry: mapAiCreditRpcEntry(result.entry) };
    },

    async refundAiCredit({ task, generationId, reason, approvalReference, actorId }) {
      if (!AI_TASKS.has(task) || !AI_GENERATION_UUID_PATTERN.test(String(generationId || ''))
        || typeof reason !== 'string' || reason.trim().length < 3 || reason.trim().length > 160
        || typeof approvalReference !== 'string' || approvalReference.trim().length < 1 || approvalReference.trim().length > 80
        || typeof actorId !== 'string' || !actorId.trim() || actorId.length > 128) {
        throw new Error('RecruitOS AI refund approval is invalid.');
      }
      validateAiActorId(actorId);
      const approvedBy = actorId.trim();
      const refundReason = reason.trim();
      const reference = approvalReference.trim();
      const response = await request('/rest/v1/rpc/recruitos_ai_credit_refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenantId,
          p_generation_id: generationId,
          p_reason: refundReason,
          p_approved_by: approvedBy,
          p_approval_reference: reference,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS AI refund result is invalid.'); }
      if (!result || typeof result !== 'object' || Array.isArray(result)
        || typeof result.duplicate !== 'boolean' || result.status !== 'refunded') {
        throw new Error('RecruitOS AI refund status is invalid.');
      }
      assertAiCreditRpcEntry(result.entry, tenantId, {
        type: 'refund', positive: true, task,
        idempotencyKey: 'ai-refund:' + generationId, generationId,
      });
      const expectedReason = refundReason + ' [approval-ref: ' + reference + ']';
      if (result.entry.actor_id !== approvedBy || result.entry.reason !== expectedReason) {
        throw new Error('RecruitOS AI refund approval attribution is inconsistent.');
      }
      return { duplicate: result.duplicate, status: result.status, entry: mapAiCreditRpcEntry(result.entry) };
    },

    async recordAiCreditUsage({ month, task, generationId, includedCredits, priorUsageCredits = 0, enforcementEnabled = false }) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))
        || !['match', 'jd', 'cv', 'email'].includes(task)
        || typeof generationId !== 'string' || !generationId || generationId.length > 128
        || (includedCredits !== null && (!Number.isSafeInteger(includedCredits) || includedCredits < 0))
        || !Number.isSafeInteger(priorUsageCredits) || priorUsageCredits < 0) {
        throw new Error('RecruitOS AI usage request is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_ai_credit_record_usage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenantId,
          p_month: month,
          p_task: task,
          p_generation_id: generationId,
          p_included_credits: includedCredits,
          p_prior_usage_credits: priorUsageCredits,
          p_enforcement_enabled: enforcementEnabled === true,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS AI usage result is invalid.'); }
      if (!result || typeof result !== 'object') throw new Error('RecruitOS AI usage result is invalid.');
      return {
        ...result,
        entry: result.entry ? {
          id: result.entry.id,
          type: result.entry.entry_type,
          bucket: result.entry.bucket,
          creditsDelta: result.entry.credits_delta,
          month: result.entry.month,
          ...(result.entry.task ? { task: result.entry.task } : {}),
          idempotencyKey: result.entry.idempotency_key,
          ...(result.entry.reference_id ? { referenceId: result.entry.reference_id } : {}),
          ...(result.entry.reason ? { reason: result.entry.reason } : {}),
          createdAt: result.entry.created_at,
          ...(result.entry.expires_at ? { expiresAt: result.entry.expires_at } : {}),
        } : null,
      };
    },

    async importAiCreditLedger(entries) {
      if (!Array.isArray(entries) || entries.length > 10_000) throw new Error('RecruitOS AI credit ledger backup is invalid.');
      const rows = entries.map((entry) => ({
        tenant_id: tenantId,
        entry_type: entry.type,
        bucket: entry.bucket,
        credits_delta: entry.creditsDelta,
        month: entry.month,
        task: entry.task || null,
        idempotency_key: entry.idempotencyKey,
        reference_id: entry.referenceId || null,
        reason: entry.reason || null,
        actor_id: entry.actorId || null,
        created_at: entry.createdAt || now().toISOString(),
        expires_at: entry.expiresAt || null,
      }));
      for (let offset = 0; offset < rows.length; offset += 500) {
        const url = new URL('/rest/v1/ai_credit_ledger', projectUrl);
        url.searchParams.set('on_conflict', 'tenant_id,idempotency_key');
        await request(url.pathname + url.search, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Prefer: 'resolution=ignore-duplicates,return=minimal',
          },
          body: JSON.stringify(rows.slice(offset, offset + 500)),
        });
      }
      return { imported: rows.length };
    },

    async replaceUsers(expectedUsers, users) {
      if (!Array.isArray(expectedUsers) || !Array.isArray(users)) throw new Error('RecruitOS user collections must be arrays.');
      const response = await request('/rest/v1/rpc/recruitos_replace_workspace_users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenantId, p_expected_users: expectedUsers, p_users: users }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS user update returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS user update returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null };
    },

    async deleteStore(storeKey) {
      validateStoreKey(storeKey);
      const url = new URL('/rest/v1/workspace_stores', projectUrl);
      url.searchParams.set('tenant_id', `eq.${tenantId}`);
      url.searchParams.set('store_key', `eq.${storeKey}`);
      await request(url.pathname + url.search, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    },

    async writeStore(storeKey, payload) {
      validateStoreKey(storeKey);
      const url = new URL('/rest/v1/workspace_stores', projectUrl);
      url.searchParams.set('on_conflict', 'tenant_id,store_key');
      const body = JSON.stringify([{
        tenant_id: tenantId,
        store_key: storeKey,
        payload,
        updated_at: now().toISOString(),
      }]);
      await request(url.pathname + url.search, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body,
      });
    },
  });
}

export { STORE_KEYS };
