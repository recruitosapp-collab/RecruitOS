// Server-only Supabase RPC adapter. Never import this module into browser code; the service-role key stays in this closure.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:._/-]{0,159}$/;
const STATUSES = new Set(['received', 'awaiting_clarification', 'in_review', 'approved', 'rejected', 'cancelled', 'fulfilled']);

function normalizeProjectUrl(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch {
    throw new Error('RecruitOS Supabase URL is invalid.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

function validRef(value, label) {
  if (typeof value !== 'string' || !REF_PATTERN.test(value.trim()) || value.includes('@') || /^\d{10,}$/.test(value.trim())) {
    throw new Error(label + ' must be an opaque reference.');
  }
  return value.trim();
}

function requestPayload(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw new Error('RecruitOS privacy request is invalid.');
  const payload = { ...request };
  delete payload.events;
  delete payload.version;
  return payload;
}

function lastEvent(request, expectedLength) {
  if (!Array.isArray(request?.events) || request.events.length !== expectedLength) {
    throw new Error('RecruitOS privacy request event history is invalid.');
  }
  const item = request.events.at(-1);
  if (!item || typeof item !== 'object' || !UUID_PATTERN.test(String(item.id || '')) || typeof item.type !== 'string') {
    throw new Error('RecruitOS privacy request event is invalid.');
  }
  return item;
}

export function createPrivacyRequestRepository({
  supabaseUrl,
  serviceRoleKey,
  tenantId,
  fetchImpl = globalThis.fetch,
}) {
  const projectUrl = normalizeProjectUrl(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  const tenant = String(tenantId || '').trim();
  if (!secret) throw new Error('RecruitOS Supabase service key is required.');
  if (!UUID_PATTERN.test(tenant)) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS privacy persistence fetch implementation is unavailable.');

  async function rpc(name, args, { allowNull = false } = {}) {
    const response = await fetchImpl(new URL('/rest/v1/rpc/' + name, projectUrl), {
      method: 'POST',
      headers: {
        apikey: secret,
        Authorization: 'Bearer ' + secret,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });
    if (!response?.ok) throw new Error('RecruitOS privacy persistence failed (HTTP ' + (Number(response?.status) || 502) + ').');
    let result;
    try { result = await response.json(); } catch {
      throw new Error('RecruitOS privacy persistence returned an invalid response.');
    }
    if (result === null && allowNull) return null;
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      throw new Error('RecruitOS privacy persistence returned an unexpected response.');
    }
    return result;
  }

  return Object.freeze({
    async create(request) {
      if (request?.tenantId !== tenant) throw new Error('RecruitOS privacy request belongs to another tenant.');
      validRef(request?.id, 'Privacy request ID');
      const event = lastEvent(request, 1);
      if (event.type !== 'request_received' || event.actorId !== request.createdBy) {
        throw new Error('RecruitOS initial privacy event does not match the request creator.');
      }
      const result = await rpc('recruitos_create_privacy_request', {
        p_tenant_id: tenant,
        p_request: requestPayload(request),
        p_event: event,
      });
      if (typeof result.saved !== 'boolean' || result.requestId !== request.id || !Number.isInteger(result.version)) {
        throw new Error('RecruitOS privacy request creation returned an unexpected result.');
      }
      return { saved: result.saved, duplicate: result.duplicate === true, requestId: result.requestId, version: result.version };
    },

    async transition(current, next, expectedVersion) {
      if (current?.tenantId !== tenant || next?.tenantId !== tenant || current?.id !== next?.id) {
        throw new Error('RecruitOS privacy transition tenant or request identity does not match.');
      }
      validRef(current.id, 'Privacy request ID');
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
        throw new Error('RecruitOS privacy request version is invalid.');
      }
      if (!Array.isArray(current.events) || !Array.isArray(next.events) || next.events.length !== current.events.length + 1) {
        throw new Error('RecruitOS privacy transition must append exactly one event.');
      }
      const event = lastEvent(next, next.events.length);
      const result = await rpc('recruitos_transition_privacy_request', {
        p_tenant_id: tenant,
        p_request_id: current.id,
        p_expected_version: expectedVersion,
        p_request: requestPayload(next),
        p_event: event,
      });
      if (typeof result.saved !== 'boolean' || result.requestId !== current.id || !Number.isInteger(result.version)) {
        throw new Error('RecruitOS privacy transition returned an unexpected result.');
      }
      return { saved: result.saved, duplicate: result.duplicate === true, reason: result.reason || null, requestId: result.requestId, version: result.version };
    },

    async get(requestId) {
      validRef(requestId, 'Privacy request ID');
      return rpc('recruitos_get_privacy_request', { p_tenant_id: tenant, p_request_id: requestId }, { allowNull: true });
    },

    async list({ status = null, limit = 25, offset = 0 } = {}) {
      if (status !== null && !STATUSES.has(status)) throw new Error('RecruitOS privacy request status filter is invalid.');
      if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0 || offset > 100000) {
        throw new Error('RecruitOS privacy request pagination is invalid.');
      }
      const result = await rpc('recruitos_list_privacy_requests', {
        p_tenant_id: tenant,
        p_status: status,
        p_limit: limit,
        p_offset: offset,
      });
      if (!Array.isArray(result.items) || !Number.isInteger(result.total) || result.total < 0
        || result.limit !== limit || result.offset !== offset) {
        throw new Error('RecruitOS privacy request list returned an unexpected result.');
      }
      return result;
    },
  });
}
