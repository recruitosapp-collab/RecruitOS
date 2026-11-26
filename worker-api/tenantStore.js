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
      // A unique tie-breaker keeps offset pagination stable when timestamps match.
      url.searchParams.set('order', 'created_at.asc,id.asc');

      const pageSize = Math.min(1_000, limit);
      const allRows = [];
      let expectedTotal = null;
      let offset = 0;

      while (true) {
        const end = Math.min(offset + pageSize - 1, limit - 1);
        const response = await request(url.pathname + url.search, {
          method: 'GET',
          headers: {
            Prefer: 'count=exact',
            'Range-Unit': 'items',
            Range: `${offset}-${end}`,
          },
        });
        let page;
        try { page = await response.json(); } catch { throw new Error('RecruitOS AI credit ledger returned an invalid response.'); }
        if (!Array.isArray(page)) throw new Error('RecruitOS AI credit ledger returned an unexpected result.');

        const contentRange = String(response.headers.get('Content-Range') || '').trim();
        const match = /^(?:\\*|(\\d+)-(\\d+))\\/(\\d+|\\*)$/.exec(contentRange);
        if (!match || match[3] === '*') {
          throw new Error('RecruitOS AI credit ledger exact row count is unavailable; backup export is blocked.');
        }
        const total = Number(match[3]);
        if (!Number.isSafeInteger(total) || total < 0) {
          throw new Error('RecruitOS AI credit ledger returned an invalid exact row count.');
        }
        if (total > limit) {
          throw new Error(`RecruitOS AI credit ledger exceeds the ${limit}-entry backup limit.`);
        }
        if (expectedTotal === null) expectedTotal = total;
        else if (total !== expectedTotal) {
          throw new Error('RecruitOS AI credit ledger changed during backup pagination; retry the export.');
        }

        if (total === 0) {
          if (page.length !== 0 || contentRange !== '*/0') {
            throw new Error('RecruitOS AI credit ledger returned an inconsistent empty page.');
          }
          return [];
        }

        const rangeStart = match[1] === undefined ? NaN : Number(match[1]);
        const rangeEnd = match[2] === undefined ? NaN : Number(match[2]);
        if (!Number.isSafeInteger(rangeStart) || !Number.isSafeInteger(rangeEnd)
          || rangeStart !== offset || rangeEnd < rangeStart
          || rangeEnd - rangeStart + 1 !== page.length || page.length === 0
          || rangeEnd >= total) {
          throw new Error('RecruitOS AI credit ledger returned an incomplete or inconsistent page; backup export is blocked.');
        }

        allRows.push(...page);
        if (allRows.length > total || allRows.length > limit) {
          throw new Error('RecruitOS AI credit ledger returned more rows than its exact count.');
        }
        if (allRows.length === total) break;
        offset = rangeEnd + 1;
        if (offset >= limit) {
          throw new Error('RecruitOS AI credit ledger backup exceeds the configured entry limit.');
        }
      }

      if (expectedTotal === null || allRows.length !== expectedTotal) {
        throw new Error('RecruitOS AI credit ledger export is incomplete; backup signing is blocked.');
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

    async recordAiCreditUsage({ month, task, generationId, includedCredits, priorUsageCredits = 0, enforcementEnabled = false }) {
      if (!/^\\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))
        || !['match', 'jd', 'cv', 'email'].includes(task)
        || typeof generationId !== 'string' || !generationId || generationId.length > 128
        || !Number.isInteger(includedCredits) || includedCredits < 0
        || !Number.isInteger(priorUsageCredits) || priorUsageCredits < 0) {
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
      const seenKeys = new Set();
      const rows = entries.map((entry) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)
          || !UUID_PATTERN.test(String(entry.id || ''))
          || !['included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration'].includes(entry.type)
          || !['included', 'purchased', 'admin', 'unmetered'].includes(entry.bucket)
          || !Number.isInteger(entry.creditsDelta) || entry.creditsDelta === 0
          || !/^\\d{4}-(0[1-9]|1[0-2])$/.test(String(entry.month || ''))
          || typeof entry.idempotencyKey !== 'string' || !entry.idempotencyKey.trim()
          || entry.idempotencyKey.length > 128
          || seenKeys.has(entry.idempotencyKey)
          || (entry.task !== undefined && typeof entry.task !== 'string')
          || (entry.referenceId !== undefined && typeof entry.referenceId !== 'string')
          || (entry.reason !== undefined && (typeof entry.reason !== 'string' || entry.reason.length > 300))
          || (entry.actorId !== undefined && entry.actorId !== null && typeof entry.actorId !== 'string')
          || (entry.createdAt !== undefined && !Number.isFinite(Date.parse(entry.createdAt)))
          || (entry.expiresAt !== undefined && entry.expiresAt !== null && !Number.isFinite(Date.parse(entry.expiresAt)))) {
          throw new Error('RecruitOS AI credit ledger backup is invalid.');
        }
        seenKeys.add(entry.idempotencyKey);
        return {
          entry_type: entry.type,
          bucket: entry.bucket,
          credits_delta: entry.creditsDelta,
          month: entry.month,
          task: entry.task || null,
          idempotency_key: entry.idempotencyKey,
          reference_id: entry.referenceId || null,
          reason: entry.reason || null,
          actor_id: entry.actorId || null,
          created_at: entry.createdAt || null,
          expires_at: entry.expiresAt || null,
        };
      });
      const response = await request('/rest/v1/rpc/recruitos_import_ai_credit_ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenantId, p_entries: rows }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS AI credit ledger import result is invalid.'); }
      if (!result || typeof result !== 'object'
        || !Number.isInteger(result.imported) || result.imported < 0
        || !Number.isInteger(result.skipped) || result.skipped < 0
        || result.imported + result.skipped !== rows.length) {
        throw new Error('RecruitOS AI credit ledger import result is invalid.');
      }
      return { imported: result.imported, skipped: result.skipped };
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
