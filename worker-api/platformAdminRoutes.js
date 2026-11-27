const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PAGE_SIZE = 1000;
const MAX_ROWS = 10000;

const PLATFORM_FEATURE_KEYS = new Set([
  'dashboard', 'crm', 'agreements', 'requirements', 'ats', 'interviews', 'placements',
  'replacementTracking', 'invoices', 'collections', 'recruiterManagement', 'vendorManagement',
  'hierarchy', 'rolePermissions', 'reports', 'exports', 'bulkOperations', 'automation',
]);
const PLATFORM_FEATURE_VALUES = new Set(['basic', 'limited', 'standard', 'full', 'configurable', 'advanced']);
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{16,128}$/;

function normalizeControlUpdate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || Object.keys(input).some((key) => !['status', 'featureOverrides', 'reason'].includes(key))) {
    return { ok: false, error: 'Workspace controls are invalid.' };
  }
  const hasStatus = Object.hasOwn(input, 'status');
  const hasFeatures = Object.hasOwn(input, 'featureOverrides');
  if (!hasStatus && !hasFeatures) return { ok: false, error: 'Provide a workspace status or feature override change.' };
  if (hasStatus && !['active', 'suspended'].includes(input.status)) {
    return { ok: false, error: 'Choose active or suspended status.' };
  }
  let featureOverrides = null;
  if (hasFeatures) {
    const value = input.featureOverrides;
    if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).length > PLATFORM_FEATURE_KEYS.size
      || Object.keys(value).some((key) => !PLATFORM_FEATURE_KEYS.has(key))
      || Object.values(value).some((entry) => typeof entry !== 'boolean' && !(typeof entry === 'string' && PLATFORM_FEATURE_VALUES.has(entry)))) {
      return { ok: false, error: 'Feature overrides contain an invalid key or value.' };
    }
    featureOverrides = Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)));
  }
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (reason.length < 3 || reason.length > 300) {
    return { ok: false, error: 'A reason of 3 to 300 characters is required for workspace control changes.' };
  }
  return { ok: true, value: { status: hasStatus ? input.status : null, featureOverrides, reason } };
}

async function readJsonBody(request, maxBytes) {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return { ok: false, status: 413, error: 'Request is too large.' };
  }
  let raw;
  if (request.body && typeof request.body.getReader === 'function') {
    const reader = request.body.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, status: 413, error: 'Request is too large.' };
      }
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    try { raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch {
      return { ok: false, status: 400, error: 'Request body is not valid UTF-8.' };
    }
  } else {
    raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > maxBytes) {
      return { ok: false, status: 413, error: 'Request is too large.' };
    }
  }
  if (!raw) return { ok: true, value: {} };
  try { return { ok: true, value: JSON.parse(raw) }; } catch {
    return { ok: false, status: 400, error: 'Invalid JSON.' };
  }
}

async function sha256Hex(value, cryptoImpl) {
  if (!cryptoImpl?.subtle || typeof cryptoImpl.subtle.digest !== 'function') {
    throw new Error('RecruitOS platform-admin idempotency hashing is unavailable.');
  }
  const digest = await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function validUuid(value) {
  return UUID_PATTERN.test(String(value || '').trim());
}

function normalizeEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  return EMAIL_PATTERN.test(email) ? email : '';
}

export function normalizePlatformAdminEmails(value = '') {
  return [...new Set(String(value).split(',').map(normalizeEmail).filter(Boolean))];
}

function projectOrigin(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch {
    throw new Error('RecruitOS Supabase URL is invalid.');
  }
  if (url.protocol !== 'https:' || url.username || url.password
    || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

/**
 * Platform-wide metadata repository. Global reads are intentionally available
 * only after platform-admin authorization; membership checks remain pinned to
 * the immutable request tenant captured when this repository is constructed.
 */
export function createPlatformAdminRepository({
  supabaseUrl,
  serviceRoleKey,
  tenantId,
  adminEmails = '',
  fetchImpl = globalThis.fetch,
  cryptoImpl = globalThis.crypto,
}) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  if (!secret) throw new Error('RecruitOS Supabase service key is required.');
  if (!validUuid(tenantId)) throw new Error('RecruitOS request tenant ID must be a valid UUID.');
  const tenant = String(tenantId).trim().toLowerCase();
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS platform-admin fetch implementation is unavailable.');
  const bootstrapEmails = normalizePlatformAdminEmails(adminEmails);

  async function request(table, { method = 'GET', query = {}, body, headers = {} } = {}) {
    const url = new URL('/rest/v1/' + table, origin);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }
    const requestHeaders = {
      apikey: secret,
      Authorization: 'Bearer ' + secret,
      Accept: 'application/json',
      ...headers,
    };
    if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';
    const response = await fetchImpl(url, {
      method,
      headers: requestHeaders,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!response?.ok) {
      throw new Error('RecruitOS platform-admin data request failed (HTTP ' + (Number(response?.status) || 502) + ').');
    }
    if (response.status === 204) return null;
    const contentType = response.headers?.get?.('content-type') || '';
    if (!contentType.includes('json')) return null;
    try { return await response.json(); } catch {
      throw new Error('RecruitOS platform-admin data response is invalid.');
    }
  }

  async function seedConfiguredAdmins() {
    if (!bootstrapEmails.length) return;
    await request('platform_admins', {
      method: 'POST',
      query: { on_conflict: 'email' },
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: bootstrapEmails.map((email) => ({
        email,
        status: 'active',
        created_by_email: 'environment-bootstrap',
      })),
    });
  }

  async function readAll(table, select, order = undefined) {
    const result = [];
    for (let offset = 0; offset <= MAX_ROWS; offset += PAGE_SIZE) {
      const rows = await request(table, {
        query: {
          select,
          ...(order ? { order } : {}),
          limit: PAGE_SIZE,
        },
        headers: { Range: offset + '-' + (offset + PAGE_SIZE - 1) },
      });
      if (!Array.isArray(rows) || rows.length > PAGE_SIZE) {
        throw new Error('RecruitOS platform-admin registry returned an invalid page.');
      }
      if (offset === MAX_ROWS && rows.length) {
        throw new Error('RecruitOS platform-admin registry exceeds the safe 10,000-row page limit.');
      }
      result.push(...rows);
      if (rows.length < PAGE_SIZE) return result;
    }
    throw new Error('RecruitOS platform-admin registry exceeds the safe 10,000-row page limit.');
  }

  return Object.freeze({
    tenantId: tenant,

    async isActiveMembership(userId) {
      if (!validUuid(userId)) return false;
      const user = String(userId).trim().toLowerCase();
      const rows = await request('workspace_memberships', {
        query: {
          select: 'tenant_id,user_id,status',
          tenant_id: 'eq.' + tenant,
          user_id: 'eq.' + user,
          limit: 2,
        },
      });
      if (!Array.isArray(rows) || rows.length > 1) {
        throw new Error('RecruitOS request-tenant membership lookup returned an unexpected result.');
      }
      const row = rows[0];
      if (!row) return false;
      if (String(row.tenant_id || '').toLowerCase() !== tenant
        || String(row.user_id || '').toLowerCase() !== user) {
        throw new Error('RecruitOS membership lookup returned a row outside the request tenant.');
      }
      return row.status === 'active';
    },

    async isActiveAdmin(email) {
      const normalized = normalizeEmail(email);
      if (!normalized) return false;
      await seedConfiguredAdmins();
      const rows = await request('platform_admins', {
        query: { select: 'email,status', email: 'eq.' + normalized, limit: 2 },
      });
      if (!Array.isArray(rows) || rows.length > 1) {
        throw new Error('RecruitOS platform-admin authorization lookup returned an unexpected result.');
      }
      const row = rows[0];
      if (!row) return false;
      return normalizeEmail(row.email) === normalized && row.status === 'active';
    },

    async listWorkspaces(currentTenantId) {
      const current = String(currentTenantId || '').trim().toLowerCase();
      if (!validUuid(current) || current !== tenant) {
        throw new Error('RecruitOS platform-admin request tenant context changed.');
      }
      // These are deliberately metadata-only global reads after active
      // platform-admin authorization; workspace payloads and financial rows
      // are not selected by the registry endpoint.
      const [agencies, stores, memberships] = await Promise.all([
        readAll('agencies', 'id,name,created_at,updated_at', 'created_at.desc'),
        readAll('workspace_stores', 'tenant_id,store_key,updated_at'),
        readAll('workspace_memberships', 'tenant_id,status'),
      ]);
      const agencyIds = new Set();
      for (const agency of agencies) {
        const id = String(agency?.id || '').trim().toLowerCase();
        if (!validUuid(id) || agencyIds.has(id)) {
          throw new Error('RecruitOS platform workspace registry contains an invalid or duplicate tenant.');
        }
        agencyIds.add(id);
      }
      const storesByTenant = new Map();
      for (const row of stores) {
        const id = String(row?.tenant_id || '').trim().toLowerCase();
        if (!validUuid(id) || !agencyIds.has(id) || typeof row.store_key !== 'string' || !row.store_key) {
          throw new Error('RecruitOS workspace store metadata is outside the agency registry.');
        }
        const currentStore = storesByTenant.get(id) || { storeKeys: new Set(), lastUpdatedAt: null };
        currentStore.storeKeys.add(row.store_key);
        if (row.updated_at && (!currentStore.lastUpdatedAt || row.updated_at > currentStore.lastUpdatedAt)) {
          currentStore.lastUpdatedAt = row.updated_at;
        }
        storesByTenant.set(id, currentStore);
      }
      const memberCounts = new Map();
      for (const row of memberships) {
        const id = String(row?.tenant_id || '').trim().toLowerCase();
        if (!validUuid(id) || !agencyIds.has(id)) {
          throw new Error('RecruitOS workspace membership metadata is outside the agency registry.');
        }
        if (row.status === 'active') memberCounts.set(id, (memberCounts.get(id) || 0) + 1);
      }
      return agencies.map((agency) => {
        const id = String(agency.id).toLowerCase();
        const tenantStores = storesByTenant.get(id);
        return {
          id,
          name: agency.name,
          createdAt: agency.created_at,
          updatedAt: agency.updated_at,
          activeMembers: memberCounts.get(id) || 0,
          stores: tenantStores ? [...tenantStores.storeKeys].sort() : [],
          lastUpdatedAt: tenantStores?.lastUpdatedAt || agency.updated_at || null,
          isCurrentTenant: id === tenant,
        };
      });
    },

    async getWorkspaceControls(targetTenantId) {
      const target = String(targetTenantId || '').trim().toLowerCase();
      if (!validUuid(target)) throw new Error('Invalid workspace ID.');
      const agencies = await request('agencies', {
        query: { select: 'id', id: 'eq.' + target, limit: 2 },
      });
      if (!Array.isArray(agencies) || agencies.length > 1) {
        throw new Error('RecruitOS target workspace lookup returned an unexpected result.');
      }
      if (!agencies[0]) return null;
      if (String(agencies[0].id || '').toLowerCase() !== target) {
        throw new Error('RecruitOS target workspace lookup returned a different tenant.');
      }
      const rows = await request('platform_workspace_controls', {
        query: {
          select: 'tenant_id,status,feature_overrides,reason,suspended_at,suspended_by_email,updated_at,updated_by_email',
          tenant_id: 'eq.' + target,
          limit: 2,
        },
      });
      if (!Array.isArray(rows) || rows.length > 1) {
        throw new Error('RecruitOS workspace controls lookup returned an unexpected result.');
      }
      const row = rows[0];
      if (row && String(row.tenant_id || '').toLowerCase() !== target) {
        throw new Error('RecruitOS workspace controls lookup returned a row outside the target tenant.');
      }
      return row || {
        tenant_id: target,
        status: 'active',
        feature_overrides: {},
        reason: null,
        suspended_at: null,
        suspended_by_email: null,
        updated_at: null,
        updated_by_email: null,
      };
    },

    async updateWorkspaceControls(targetTenantId, actorEmail, update, idempotencyKey) {
      const target = String(targetTenantId || '').trim().toLowerCase();
      const actor = normalizeEmail(actorEmail);
      if (!validUuid(target) || !actor || !update || typeof update !== 'object'
        || !IDEMPOTENCY_KEY_PATTERN.test(String(idempotencyKey || ''))) {
        throw new Error('RecruitOS workspace control update is invalid.');
      }
      const canonical = JSON.stringify({
        tenantId: target,
        actorEmail: actor,
        status: update.status ?? null,
        featureOverrides: update.featureOverrides ?? null,
        reason: update.reason,
      });
      const requestHash = await sha256Hex(canonical, cryptoImpl);
      const result = await request('rpc/recruitos_update_platform_workspace_controls', {
        method: 'POST',
        body: {
          p_tenant_id: target,
          p_actor_email: actor,
          p_status: update.status ?? null,
          p_feature_overrides: update.featureOverrides ?? null,
          p_reason: update.reason,
          p_idempotency_key: String(idempotencyKey),
          p_request_hash: requestHash,
        },
      });
      if (!result || typeof result !== 'object' || Array.isArray(result) || typeof result.ok !== 'boolean') {
        throw new Error('RecruitOS workspace control RPC returned an invalid response.');
      }
      if (!result.ok) return { ok: false, code: String(result.code || 'WORKSPACE_CONTROL_UPDATE_REJECTED') };
      const controls = result.controls;
      if (!controls || typeof controls !== 'object' || Array.isArray(controls)
        || String(controls.tenant_id || '').toLowerCase() !== target
        || !['active', 'suspended'].includes(controls.status)
        || !controls.feature_overrides || typeof controls.feature_overrides !== 'object'
        || Array.isArray(controls.feature_overrides)) {
        throw new Error('RecruitOS workspace control RPC returned an unexpected tenant or row.');
      }
      return { ok: true, controls, replayed: result.replayed === true };
    },

    async getWorkspaceDetails(targetTenantId) {
      const target = String(targetTenantId || '').trim().toLowerCase();
      if (!validUuid(target)) throw new Error('Invalid workspace ID.');
      const agencies = await request('agencies', {
        query: { select: 'id,name,created_at,updated_at', id: 'eq.' + target, limit: 2 },
      });
      if (!Array.isArray(agencies) || agencies.length > 1) {
        throw new Error('RecruitOS target workspace lookup returned an unexpected result.');
      }
      if (!agencies[0]) return null;
      if (String(agencies[0].id || '').toLowerCase() !== target) {
        throw new Error('RecruitOS target workspace lookup returned a different tenant.');
      }

      // Details are metadata-only; billing and AI-credit summaries belong to AI Billing.
      const [stores, memberships] = await Promise.all([
        request('workspace_stores', {
          query: { select: 'tenant_id,store_key,updated_at', tenant_id: 'eq.' + target, limit: 1001 },
        }),
        request('workspace_memberships', {
          query: { select: 'tenant_id,role_key,status', tenant_id: 'eq.' + target, limit: 1001 },
        }),
      ]);
      if (!Array.isArray(stores) || stores.length > 1000
        || !Array.isArray(memberships) || memberships.length > 1000) {
        throw new Error('RecruitOS workspace detail inventory exceeds the safe row limit.');
      }

      const storeKeys = new Set();
      let lastUpdatedAt = null;
      for (const row of stores) {
        if (String(row?.tenant_id || '').toLowerCase() !== target
          || typeof row.store_key !== 'string' || !row.store_key.trim()
          || storeKeys.has(row.store_key)) {
          throw new Error('RecruitOS workspace detail stores are invalid or outside the target tenant.');
        }
        storeKeys.add(row.store_key);
        if (row.updated_at && (!lastUpdatedAt || row.updated_at > lastUpdatedAt)) lastUpdatedAt = row.updated_at;
      }

      const members = { active: 0, suspended: 0, other: 0 };
      const roleCounts = new Map();
      for (const row of memberships) {
        if (String(row?.tenant_id || '').toLowerCase() !== target) {
          throw new Error('RecruitOS workspace detail membership is outside the target tenant.');
        }
        if (row.status === 'active') {
          members.active += 1;
          const role = String(row.role_key || 'unknown');
          roleCounts.set(role, (roleCounts.get(role) || 0) + 1);
        } else if (row.status === 'suspended') members.suspended += 1;
        else members.other += 1;
      }

      return {
        workspace: { id: target, name: agencies[0].name, createdAt: agencies[0].created_at, updatedAt: agencies[0].updated_at },
        members: { ...members, roleCounts: Object.fromEntries(roleCounts) },
        usage: { stores: [...storeKeys].sort(), storeCount: storeKeys.size, lastUpdatedAt: lastUpdatedAt || agencies[0].updated_at || null },
        capabilities: { billingDetails: false, planManagement: false, trialManagement: false, creditAdjustments: false, controlsMutation: false },
      };
    },

    async listWorkspaceAudit(targetTenantId, limit = 100) {
      const target = String(targetTenantId || '').trim().toLowerCase();
      if (!validUuid(target)) throw new Error('Invalid workspace ID.');
      const agencies = await request('agencies', {
        query: { select: 'id', id: 'eq.' + target, limit: 2 },
      });
      if (!Array.isArray(agencies) || agencies.length > 1) {
        throw new Error('RecruitOS target workspace lookup returned an unexpected result.');
      }
      if (!agencies[0]) {
        const error = new Error('Workspace not found.');
        error.status = 404;
        throw error;
      }
      if (String(agencies[0].id || '').toLowerCase() !== target) {
        throw new Error('RecruitOS target workspace lookup returned a different tenant.');
      }
      const boundedLimit = Math.min(500, Math.max(1, Number(limit) || 100));
      const rows = await request('platform_admin_audit_events', {
        query: {
          select: 'id,actor_email,action,entity_type,entity_id,target_tenant_id,details,created_at',
          target_tenant_id: 'eq.' + target,
          order: 'created_at.desc',
          limit: boundedLimit,
        },
      });
      if (!Array.isArray(rows)) throw new Error('RecruitOS workspace audit response is invalid.');
      if (rows.some((row) => String(row?.target_tenant_id || '').toLowerCase() !== target)) {
        throw new Error('RecruitOS workspace audit returned an event outside the target tenant.');
      }
      return rows;
    },

    async writeAudit({ actorEmail, action, entityType, entityId = 'platform', targetTenantId = null, details = {} }) {
      const actor = normalizeEmail(actorEmail);
      if (!actor || typeof action !== 'string' || !action.trim()
        || typeof entityType !== 'string' || !entityType.trim()
        || (targetTenantId !== null && !validUuid(targetTenantId))
        || !details || typeof details !== 'object' || Array.isArray(details)) {
        throw new Error('RecruitOS platform-admin audit event is invalid.');
      }
      await request('platform_admin_audit_events', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: {
          actor_email: actor,
          action: action.trim(),
          entity_type: entityType.trim(),
          entity_id: entityId == null ? 'platform' : String(entityId),
          target_tenant_id: targetTenantId == null ? null : String(targetTenantId).toLowerCase(),
          details,
        },
      });
    },
  });
}

function json(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  });
}

function cookieValue(request, name) {
  const item = String(request.headers.get('cookie') || '')
    .split(';').map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

async function authenticate(request, sessions, stores, platformAdmin, now) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const users = await stores.readStore('users');
  if (users == null || !Array.isArray(users)) {
    return { response: json({
      error: 'Workspace user store is unavailable; platform-admin access cannot be verified.',
      code: 'PLATFORM_ADMIN_AUTH_STORE_UNAVAILABLE',
    }, 503) };
  }
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  const actor = users.find((user) => String(user?.id || '') === String(session.userId || '') && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  const membershipActive = await platformAdmin.isActiveMembership(actor.id);
  if (!membershipActive) {
    await sessions.revoke(token);
    return { response: json({ error: 'Active workspace membership is required.' }, 401) };
  }
  return { actor };
}

/** Worker-native read-only platform-admin foundation. Unsupported routes fail closed, never proxy. */
export async function handlePlatformAdminRoute(request, {
  sessions,
  stores,
  platformAdmin,
  currentTenantId,
  now = () => Date.now(),
}) {
  const url = new URL(request.url);
  const isPlatformAdminPath = url.pathname === '/api/platform-admin' || url.pathname.startsWith('/api/platform-admin/');
  if (!isPlatformAdminPath) return null;

  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403);
    } catch {
      return json({ error: 'Origin is not allowed.' }, 403);
    }
  }

  if (!validUuid(currentTenantId) || String(currentTenantId).toLowerCase() !== String(platformAdmin?.tenantId || '').toLowerCase()) {
    return json({ error: 'Platform-admin request tenant context is unavailable.' }, 503);
  }

  let auth;
  try { auth = await authenticate(request, sessions, stores, platformAdmin, now); } catch {
    return json({ error: 'Platform administration access could not be verified.' }, 503);
  }
  if (auth.response) return auth.response;

  const actorEmail = normalizeEmail(auth.actor.email);
  if (url.pathname === '/api/platform-admin/status') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' });
    try {
      return json({
        enabled: true,
        isPlatformAdmin: await platformAdmin.isActiveAdmin(actorEmail),
        email: auth.actor.email,
        capabilities: {
          workspaceRegistry: true,
          workspaceDetails: true,
          workspaceControls: false,
          workspaceControlsRead: true,
          workspaceAudit: true,
          planManagement: false,
          trialManagement: false,
          creditAdjustments: false,
        },
      });
    } catch {
      return json({ error: 'Platform administrator status could not be verified.' }, 503);
    }
  }

  if (url.pathname === '/api/platform-admin/workspaces') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' });
    try {
      if (!actorEmail || !await platformAdmin.isActiveAdmin(actorEmail)) {
        return json({ error: 'Platform administrator access is required.' }, 403);
      }
      const workspaces = await platformAdmin.listWorkspaces(currentTenantId);
      await platformAdmin.writeAudit({
        actorEmail,
        action: 'list_workspaces',
        entityType: 'Workspace',
        details: { count: workspaces.length },
      });
      return json({ workspaces });
    } catch {
      return json({ error: 'Platform workspace registry could not be loaded.' }, 503);
    }
  }

  const detailsMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/details$/i);
  if (request.method === 'GET' && detailsMatch) {
    if (!validUuid(detailsMatch[1])) return json({ error: 'Invalid workspace ID.' }, 400);
    try {
      if (!actorEmail || !await platformAdmin.isActiveAdmin(actorEmail)) {
        return json({ error: 'Platform administrator access is required.' }, 403);
      }
      const details = await platformAdmin.getWorkspaceDetails(detailsMatch[1]);
      if (!details) return json({ error: 'Workspace not found.' }, 404);
      await platformAdmin.writeAudit({ actorEmail, action: 'view_workspace_details', entityType: 'Workspace', entityId: detailsMatch[1], targetTenantId: detailsMatch[1] });
      return json({ details });
    } catch (error) {
      return json({ error: 'Workspace details could not be loaded.' }, error?.status || 503);
    }
  }

  const controlsMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/controls$/i);
  if (controlsMatch && !['GET', 'PATCH'].includes(request.method)) {
    return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET, PATCH' });
  }
  if (request.method === 'GET' && controlsMatch) {
    if (!validUuid(controlsMatch[1])) return json({ error: 'Invalid workspace ID.' }, 400);
    try {
      if (!actorEmail || !await platformAdmin.isActiveAdmin(actorEmail)) {
        return json({ error: 'Platform administrator access is required.' }, 403);
      }
      const controls = await platformAdmin.getWorkspaceControls(controlsMatch[1]);
      if (!controls) return json({ error: 'Workspace not found.' }, 404);
      await platformAdmin.writeAudit({ actorEmail, action: 'view_workspace_controls', entityType: 'WorkspaceControls', entityId: controlsMatch[1], targetTenantId: controlsMatch[1] });
      return json({ controls });
    } catch (error) {
      return json({ error: 'Workspace controls could not be loaded.' }, error?.status || 503);
    }
  }

  if (request.method === 'PATCH' && controlsMatch) {
    if (!validUuid(controlsMatch[1])) return json({ error: 'Invalid workspace ID.' }, 400);
    try {
      if (!actorEmail || !await platformAdmin.isActiveAdmin(actorEmail)) {
        return json({ error: 'Platform administrator access is required.' }, 403);
      }
      const idempotencyKey = String(request.headers.get('idempotency-key') || '').trim();
      if (!IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
        return json({ error: 'A valid Idempotency-Key header is required.' }, 400);
      }
      const parsed = await readJsonBody(request, 16_384);
      if (!parsed.ok) return json({ error: parsed.error }, parsed.status);
      const normalized = normalizeControlUpdate(parsed.value);
      if (!normalized.ok) return json({ error: normalized.error }, 400);
      const result = await platformAdmin.updateWorkspaceControls(
        controlsMatch[1],
        actorEmail,
        normalized.value,
        idempotencyKey,
      );
      if (!result.ok) {
        const status = result.code === 'PLATFORM_ADMIN_REVOKED' ? 403
          : result.code === 'WORKSPACE_NOT_FOUND' ? 404
            : result.code === 'IDEMPOTENCY_KEY_REUSED' ? 409 : 503;
        return json({ error: 'Workspace controls could not be updated.', code: result.code }, status);
      }
      return json({ ok: true, controls: result.controls, replayed: result.replayed });
    } catch {
      return json({ error: 'Workspace controls could not be updated.' }, 503);
    }
  }

  const auditMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/audit$/i);
  if (request.method === 'GET' && auditMatch) {
    if (!validUuid(auditMatch[1])) return json({ error: 'Invalid workspace ID.' }, 400);
    try {
      if (!actorEmail || !await platformAdmin.isActiveAdmin(actorEmail)) {
        return json({ error: 'Platform administrator access is required.' }, 403);
      }
      const events = await platformAdmin.listWorkspaceAudit(auditMatch[1], url.searchParams.get('limit'));
      return json({ events });
    } catch (error) {
      return json({ error: 'Workspace audit history could not be loaded.' }, error?.status || 503);
    }
  }

  // Billing plan/trial/credit mutations and workspace-control writes remain disabled
  // until their durable AI Billing and atomic controls contracts are ready.
  return json({
    error: 'This platform-admin route is not available on the Cloudflare Worker yet.',
    code: 'PLATFORM_ADMIN_ROUTE_NOT_IMPLEMENTED',
  }, 501);
}
