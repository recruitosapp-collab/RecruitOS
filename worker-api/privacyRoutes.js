import {
  createPrivacyRequest,
  summarizePrivacyRequest,
  transitionPrivacyRequest,
} from '../server/privacyRequests.js';

const ALL_PRIVACY_PERMISSIONS = [
  'privacy:read', 'privacy:receive', 'privacy:verify', 'privacy:review',
  'privacy:approve', 'privacy:fulfill', 'privacy:manage', 'privacy:manage_hold',
];
const REQUEST_TYPES = new Set(['access', 'correction', 'erasure', 'consent_withdrawal', 'grievance']);
const REQUEST_STATUSES = new Set(['received', 'awaiting_clarification', 'in_review', 'approved', 'fulfilled', 'rejected', 'cancelled']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COMMAND_KEYS = {
  verify_identity: ['type', 'method', 'evidenceRef'],
  fail_identity: ['type', 'reasonCode', 'evidenceRef'],
  start_review: ['type'],
  request_clarification: ['type', 'reasonCode', 'evidenceRef'],
  approve: ['type', 'reasonCode'],
  reject: ['type', 'reasonCode', 'evidenceRef'],
  cancel: ['type', 'reasonCode'],
  place_legal_hold: ['type', 'reasonCode', 'evidenceRef'],
  release_legal_hold: ['type', 'reasonCode', 'evidenceRef'],
  fulfill: ['type', 'actionType', 'completionRef', 'deliveryMode', 'erasurePlanRef'],
};

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

async function readJson(request) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 32_768) return { error: 'Request is too large.', status: 413 };
  try { return { value: raw ? JSON.parse(raw) : {} }; } catch { return { error: 'Invalid JSON.', status: 400 }; }
}

function actorPermissions(user, role) {
  if (user.isOwner === true) return [...ALL_PRIVACY_PERMISSIONS];
  const modules = Array.isArray(role?.modules) ? role.modules : [];
  const permissions = [];
  if (modules.includes('Candidates')) permissions.push('privacy:read');
  if (modules.includes('Candidates') && role?.canEdit === true) permissions.push('privacy:receive');
  return permissions;
}

async function authenticate(request, { sessions, stores, tenantId, now }) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const users = await stores.readStore('users');
  if (!Array.isArray(users)) return { response: json({ error: 'Workspace user store is unavailable.' }, 503) };
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  const user = users.find((item) => item?.id === session.userId && item.active === true);
  if (!user) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  const roles = await stores.readStore('roles');
  if (!Array.isArray(roles)) return { response: json({ error: 'Workspace role store is unavailable.' }, 503) };
  const role = roles.find((item) => item?.id === user.roleId) || roles.find((item) => item?.name === user.role) || null;
  const actor = {
    id: String(user.id),
    name: String(user.name || user.email || 'Workspace user'),
    tenantId,
    roleId: String(user.roleId || role?.id || ''),
    isOwner: user.isOwner === true,
    permissions: actorPermissions(user, role),
  };
  return { actor };
}

async function privacyRequestHash(request) {
  const fingerprint = {
    tenantId: request.tenantId,
    subjectRef: request.subjectRef,
    requesterRef: request.requesterRef,
    requesterType: request.requesterType,
    authorityEvidenceRef: request.authorityEvidenceRef || null,
    requestType: request.requestType,
    channel: request.channel,
    requestedCategories: [...request.requestedCategories].sort(),
    policyVersion: request.policyVersion,
    privacyNoticeVersion: request.privacyNoticeVersion,
    sourceReference: request.sourceReference || null,
    reasonCode: request.reasonCode || null,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(fingerprint));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function eventForClient(event) {
  return {
    id: event.id,
    type: event.type,
    at: event.at,
    actorId: event.actorId,
    actorRole: event.actorRole || null,
    changedFields: Array.isArray(event.changedFields) ? event.changedFields : [],
    ...(event.reasonCode ? { reasonCode: event.reasonCode } : {}),
    ...(event.evidenceRef ? { evidenceRef: event.evidenceRef } : {}),
    ...(event.completionRef ? { completionRef: event.completionRef } : {}),
  };
}

function commandOf(input) {
  const nested = input?.command && typeof input.command === 'object' && !Array.isArray(input.command);
  if (nested && Object.keys(input).some((key) => key !== 'command')) return null;
  const command = nested ? input.command : input;
  if (!command || typeof command !== 'object' || Array.isArray(command)) return null;
  const allowed = COMMAND_KEYS[command.type];
  if (!allowed || Object.keys(command).some((key) => !allowed.includes(key))) return null;
  return command;
}

function routeMatch(pathname) {
  if (pathname === '/api/privacy/requests') return { collection: true, id: null };
  const match = pathname.match(/^\/api\/privacy\/requests\/([0-9a-f-]{36})$/i);
  if (!match || !UUID_PATTERN.test(match[1])) return null;
  return { collection: false, id: match[1].toLowerCase() };
}

/** Worker-native DPDP privacy request intake and append-only state transitions. */
export async function handlePrivacyRoute(request, { sessions, stores, privacy, tenantId, policyVersion, privacyNoticeVersion, now = () => Date.now() }) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/privacy/requests')) return null;
  const route = routeMatch(url.pathname);
  if (!route) return json({ error: 'Privacy request route not found.' }, 404);
  const origin = request.headers.get('origin');
  if (request.method !== 'GET' && !origin) return json({ error: 'Same-origin request verification is required.' }, 403);
  if (origin) {
    try {
      if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403);
    } catch {
      return json({ error: 'Origin is not allowed.' }, 403);
    }
  }

  let auth;
  try { auth = await authenticate(request, { sessions, stores, tenantId, now }); }
  catch { return json({ error: 'Privacy request access could not be verified. Try again.' }, 503); }
  if (auth.response) return auth.response;
  const { actor } = auth;

  if (request.method === 'GET' && route.collection) {
    if (!actor.permissions.includes('privacy:read')) return json({ error: 'Your role cannot read privacy request summaries.' }, 403);
    const status = url.searchParams.get('status') || null;
    const requestType = url.searchParams.get('requestType') || null;
    const page = Number(url.searchParams.get('page') || 1);
    const pageSize = Number(url.searchParams.get('pageSize') || 25);
    if ((status && !REQUEST_STATUSES.has(status)) || (requestType && !REQUEST_TYPES.has(requestType))
      || !Number.isInteger(page) || page < 1
      || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50
      || (page - 1) * pageSize > 500000) {
      return json({ error: 'Privacy request filters or pagination are invalid.' }, 400);
    }
    try {
      const result = await privacy.listRequests({ status, requestType, limit: pageSize, offset: (page - 1) * pageSize });
      return json({
        items: result.items.map(summarizePrivacyRequest),
        total: result.total,
        page,
        pageSize,
      });
    } catch {
      return json({ error: 'Privacy request registry is unavailable. Apply and verify the privacy request migration.', code: 'PRIVACY_REGISTRY_UNAVAILABLE' }, 503);
    }
  }

  if (request.method === 'POST' && route.collection) {
    if (!actor.permissions.includes('privacy:receive')) return json({ error: 'Your role cannot receive privacy requests.' }, 403);
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const idempotencyKey = String(request.headers.get('idempotency-key') || '').trim();
    if (!/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) {
      return json({ error: 'A valid Idempotency-Key header (8–128 characters) is required.' }, 400);
    }
    if (!parsed.value || typeof parsed.value !== 'object' || Array.isArray(parsed.value)
      || ['tenantId', 'id', 'policyVersion', 'privacyNoticeVersion', 'dueAt', 'receivedAt', 'createdAt', 'updatedAt', 'status', 'verificationStatus', 'events']
        .some((field) => Object.hasOwn(parsed.value, field))) {
      return json({ error: 'Tenant, request state, dates and privacy policy versions are server-controlled.' }, 400);
    }
    if (typeof policyVersion !== 'string' || !policyVersion.trim()
      || typeof privacyNoticeVersion !== 'string' || !privacyNoticeVersion.trim()) {
      return json({ error: 'Approved privacy policy and notice versions are not configured.', code: 'PRIVACY_POLICY_NOT_CONFIGURED' }, 503);
    }
    let created;
    try {
      created = createPrivacyRequest({
        ...parsed.value,
        tenantId,
        policyVersion,
        privacyNoticeVersion,
        dueAt: null,
      }, actor, new Date(now()).toISOString());
    } catch (error) {
      return json({ error: String(error?.message || 'Privacy request details are invalid.') }, 400);
    }
    let requestHash;
    try { requestHash = await privacyRequestHash(created); }
    catch { return json({ error: 'Privacy request fingerprint service is unavailable.' }, 503); }
    let saved;
    try { saved = await privacy.createRequest({ request: created, idempotencyKey, requestHash }); }
    catch (error) {
      if (Number(error?.status) === 409 || /idempotency key was reused/i.test(String(error?.message || ''))) {
        return json({ error: 'This Idempotency-Key was already used for a different privacy request.' }, 409);
      }
      return json({ error: 'Privacy request persistence is unavailable.', code: 'PRIVACY_REGISTRY_UNAVAILABLE' }, 503);
    }
    return json({ request: summarizePrivacyRequest(saved.request), duplicate: saved.duplicate }, saved.duplicate ? 200 : 201);
  }

  if (request.method === 'GET' && !route.collection) {
    if (!actor.permissions.includes('privacy:read')) return json({ error: 'Your role cannot read privacy request history.' }, 403);
    try {
      const item = await privacy.getRequest(route.id);
      if (!item) return json({ error: 'Privacy request not found.' }, 404);
      return json(actor.isOwner
        ? { request: summarizePrivacyRequest(item), events: item.events.map(eventForClient) }
        : { request: summarizePrivacyRequest(item) });
    } catch {
      return json({ error: 'Privacy request could not be loaded.', code: 'PRIVACY_REGISTRY_UNAVAILABLE' }, 503);
    }
  }

  if (request.method === 'PATCH' && !route.collection) {
    if (!actor.isOwner) return json({ error: 'Only the workspace owner can verify, review, approve or manage privacy requests.' }, 403);
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const command = commandOf(parsed.value);
    if (!command) return json({ error: 'A supported privacy request command is required.' }, 400);
    let current;
    try { current = await privacy.getRequest(route.id); }
    catch { return json({ error: 'Privacy request registry is unavailable.', code: 'PRIVACY_REGISTRY_UNAVAILABLE' }, 503); }
    if (!current) return json({ error: 'Privacy request not found.' }, 404);
    if (command.type === 'fulfill') {
      return json({
        error: 'Privacy fulfilment remains disabled until the approved access, correction, consent and erasure executors are connected to atomic tenant-scoped persistence.',
        code: 'PRIVACY_FULFILLMENT_NOT_READY',
      }, 501);
    }
    let next;
    try { next = transitionPrivacyRequest(current, command, actor, new Date(now()).toISOString()); }
    catch (error) {
      const message = String(error?.message || '');
      const conflict = /terminal|already|not available|chronological|legal hold/i.test(message);
      return json({ error: conflict ? message : 'Privacy request transition is invalid.' }, conflict ? 409 : 400);
    }
    const appendedEvents = next.events.slice(current.events.length);
    if (appendedEvents.length !== 1) return json({ error: 'Privacy transition did not produce one append-only event.' }, 409);
    let saved;
    try {
      saved = await privacy.transitionRequest({
        requestId: route.id,
        expectedUpdatedAt: current.updatedAt,
        expectedEventCount: current.events.length,
        request: next,
        appendedEvents,
      });
    } catch {
      return json({ error: 'Privacy request persistence is unavailable.', code: 'PRIVACY_REGISTRY_UNAVAILABLE' }, 503);
    }
    if (!saved.saved) return json({ error: 'Privacy request changed concurrently. Reload and retry.', code: 'PRIVACY_REQUEST_CONFLICT' }, 409);
    return json({ request: summarizePrivacyRequest(saved.request) });
  }

  return json({ error: 'Method not allowed.' }, 405, { Allow: route.collection ? 'GET, POST' : 'GET, PATCH' });
}
