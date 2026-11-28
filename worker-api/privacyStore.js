const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REQUEST_TYPES = new Set(['access', 'correction', 'erasure', 'consent_withdrawal', 'grievance']);
const REQUEST_STATUSES = new Set(['received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled']);

function projectOrigin(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

function validUuid(value, label) {
  const id = String(value || '').trim();
  if (!UUID_PATTERN.test(id)) throw new Error('RecruitOS ' + label + ' must be a valid UUID.');
  return id.toLowerCase();
}

function validateRequestPayload(payload, tenant) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)
    || String(payload.tenantId || '').toLowerCase() !== tenant
    || !UUID_PATTERN.test(String(payload.id || ''))
    || !REQUEST_TYPES.has(payload.requestType)
    || !Array.isArray(payload.events) || payload.events.length < 1) {
    throw new Error('RecruitOS privacy request payload is invalid or outside the configured tenant.');
  }
  return payload;
}

function validateEvent(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)
    || !UUID_PATTERN.test(String(event.id || ''))
    || typeof event.type !== 'string' || !event.type
    || typeof event.at !== 'string' || !Number.isFinite(Date.parse(event.at))
    || typeof event.actorId !== 'string' || !event.actorId
    || !Array.isArray(event.changedFields)) {
    throw new Error('RecruitOS privacy event payload is invalid.');
  }
  return event;
}

/** Worker-native tenant-bound adapter for the append-only privacy request ledger. */
export function createPrivacyRepository({
  supabaseUrl,
  serviceRoleKey,
  tenantId,
  fetchImpl = globalThis.fetch,
}) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  if (!secret) throw new Error('RecruitOS Supabase service key is required.');
  const tenant = validUuid(tenantId, 'tenant ID');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS privacy fetch implementation is unavailable.');

  async function rpc(name, args) {
    const response = await fetchImpl(new URL('/rest/v1/rpc/' + name, origin), {
      method: 'POST',
      headers: {
        apikey: secret,
        Authorization: 'Bearer ' + secret,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });
    if (!response.ok) {
      const error = new Error('RecruitOS privacy persistence request failed (HTTP ' + (Number(response.status) || 502) + ').');
      error.status = Number(response.status) || 502;
      throw error;
    }
    try { return await response.json(); } catch { throw new Error('RecruitOS privacy persistence returned invalid JSON.'); }
  }

  return Object.freeze({
    async createRequest({ request, idempotencyKey, requestHash }) {
      validateRequestPayload(request, tenant);
      if (request.events.length !== 1) throw new Error('A new RecruitOS privacy request must have exactly one received event.');
      validateEvent(request.events[0]);
      const key = String(idempotencyKey || '').trim();
      const hash = String(requestHash || '').trim().toLowerCase();
      if (!/^[A-Za-z0-9._:-]{8,128}$/.test(key) || !/^[0-9a-f]{64}$/.test(hash)) {
        throw new Error('RecruitOS privacy request idempotency key or fingerprint is invalid.');
      }
      const result = await rpc('recruitos_privacy_create_request', {
        p_tenant_id: tenant,
        p_idempotency_key: key,
        p_request_hash: hash,
        p_request: request,
      });
      if (!result || typeof result !== 'object' || result.saved !== true || typeof result.duplicate !== 'boolean') {
        throw new Error('RecruitOS privacy create result is invalid.');
      }
      const saved = validateRequestPayload(result.request, tenant);
      if (!result.duplicate && (saved.id !== request.id || saved.events.length !== 1)) {
        throw new Error('RecruitOS privacy create result does not match the submitted request.');
      }
      return { request: saved, duplicate: result.duplicate };
    },

    async listRequests({ status = null, requestType = null, limit = 25, offset = 0 } = {}) {
      if ((status != null && !REQUEST_STATUSES.has(status))
        || (requestType != null && !REQUEST_TYPES.has(requestType))
        || !Number.isInteger(limit) || limit < 1 || limit > 50
        || !Number.isInteger(offset) || offset < 0 || offset > 500000) {
        throw new Error('RecruitOS privacy request list query is invalid.');
      }
      const result = await rpc('recruitos_privacy_list_requests', {
        p_tenant_id: tenant,
        p_status: status,
        p_request_type: requestType,
        p_limit: limit,
        p_offset: offset,
      });
      if (!result || typeof result !== 'object' || Array.isArray(result)
        || !Number.isSafeInteger(result.total) || result.total < 0
        || !Array.isArray(result.items) || result.items.length > limit) {
        throw new Error('RecruitOS privacy request list is incomplete or invalid.');
      }
      return {
        total: result.total,
        items: result.items.map((item) => validateRequestPayload(item, tenant)),
      };
    },

    async getRequest(requestId) {
      const id = validUuid(requestId, 'privacy request ID');
      const result = await rpc('recruitos_privacy_get_request', { p_tenant_id: tenant, p_request_id: id });
      if (result == null) return null;
      const payload = validateRequestPayload(result, tenant);
      if (payload.id.toLowerCase() !== id) throw new Error('RecruitOS privacy request lookup returned an unexpected ID.');
      return payload;
    },

    async transitionRequest({ requestId, expectedUpdatedAt, expectedEventCount, request, appendedEvents }) {
      const id = validUuid(requestId, 'privacy request ID');
      validateRequestPayload(request, tenant);
      if (request.id.toLowerCase() !== id
        || typeof expectedUpdatedAt !== 'string' || !Number.isFinite(Date.parse(expectedUpdatedAt))
        || !Number.isInteger(expectedEventCount) || expectedEventCount < 1
        || !Array.isArray(appendedEvents) || appendedEvents.length !== 1) {
        throw new Error('RecruitOS privacy transition request is invalid.');
      }
      validateEvent(appendedEvents[0]);
      if (request.events.length !== expectedEventCount + 1
        || request.events[expectedEventCount]?.id !== appendedEvents[0].id) {
        throw new Error('RecruitOS privacy transition event sequence is incomplete.');
      }
      const result = await rpc('recruitos_privacy_transition_request', {
        p_tenant_id: tenant,
        p_request_id: id,
        p_expected_updated_at: expectedUpdatedAt,
        p_expected_event_count: expectedEventCount,
        p_request: request,
        p_events: appendedEvents,
      });
      if (!result || typeof result !== 'object' || typeof result.saved !== 'boolean') {
        throw new Error('RecruitOS privacy transition result is invalid.');
      }
      if (result.saved) {
        validateRequestPayload(result.request, tenant);
        if (result.request.id.toLowerCase() !== id) throw new Error('RecruitOS privacy transition returned an unexpected ID.');
      }
      return { saved: result.saved, duplicate: result.duplicate === true, reason: result.reason || null, request: result.request || null };
    },
  });
}
