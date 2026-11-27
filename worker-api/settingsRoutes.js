const SETTINGS_FIELDS = [
  'workspace', 'legalName', 'businessAddress', 'gstin', 'bankDetails', 'paymentTerms',
  'timezone', 'fiscalYear', 'currency', 'notifications', 'followUpReminder',
];

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

function roleFor(user, roles) {
  return roles.find((role) => role.id === user.roleId) || roles.find((role) => role.name === user.role) || roles.find((role) => role.id === 'viewer');
}

function canReadInvoices(user, roles) {
  return Boolean(roleFor(user, roles)?.modules?.includes('Invoices'));
}

function auditEvent(actor, changedFields) {
  return {
    id: globalThis.crypto.randomUUID(),
    actorId: actor.id,
    actorName: actor.name || 'Workspace owner',
    action: 'updated',
    entityType: 'Agency settings',
    entityId: 'main',
    changedFields,
    at: new Date().toISOString(),
  };
}

async function persistAudit(stores, event) {
  const current = await stores.readStore('audit-events') ?? [];
  if (!Array.isArray(current)) throw new Error('RecruitOS audit store is unavailable.');
  await stores.writeStore('audit-events', [...current, event]);
}

async function authenticate(request, sessions, stores, now) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const users = await stores.readStore('users');
  if (users == null) return { response: json({ error: 'Workspace user store is unavailable for Worker-native access.', code: 'WORKER_AUTH_STORE_UNAVAILABLE' }, 503) };
  if (!Array.isArray(users)) return { response: json({ error: 'Workspace user store is unavailable.' }, 503) };
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return { response: json({ error: 'Sign in required.' }, 401) };
  const actor = users.find((user) => user.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  const roles = await stores.readStore('roles') ?? [];
  if (!Array.isArray(roles)) return { response: json({ error: 'Workspace role store is unavailable.' }, 503) };
  return { actor, roles };
}

/** Worker-native agency settings API with the same owner and finance-role field visibility. */
export async function handleSettingsRoute(request, { sessions, stores, now = () => Date.now() }) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/settings') return null;
  if (!['GET', 'PUT'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405);

  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }

  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'Settings access could not be verified. Try again.' }, 503); }
  if (auth.response) return auth.response;
  const { actor, roles } = auth;

  try {
    const saved = await stores.readStore('settings') ?? {};
    if (request.method === 'GET') {
      const permittedFields = actor.isOwner
        ? Object.keys(saved)
        : canReadInvoices(actor, roles)
          ? SETTINGS_FIELDS
          : ['workspace', 'timezone', 'notifications', 'followUpReminder'];
      return json({ settings: Object.fromEntries(permittedFields.filter((key) => key in saved).map((key) => [key, saved[key]])) });
    }

    if (!actor.isOwner) return json({ error: 'Only the workspace owner can change agency defaults.' }, 403);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 100_000) return json({ error: 'Request is too large.' }, 413);
    let input;
    try { input = raw ? JSON.parse(raw) : {}; } catch { return json({ error: 'Invalid JSON.' }, 400); }
    const next = input.settings;
    if (!next || typeof next !== 'object' || Array.isArray(next)
      || SETTINGS_FIELDS.some((key) => key in next && (typeof next[key] !== 'string' || next[key].length > 2_000))) {
      return json({ error: 'Agency settings are invalid.' }, 400);
    }
    const updated = { ...saved, ...Object.fromEntries(SETTINGS_FIELDS.filter((key) => key in next).map((key) => [key, next[key]])) };
    const changedFields = SETTINGS_FIELDS.filter((key) => JSON.stringify(saved[key] ?? null) !== JSON.stringify(updated[key] ?? null));
    await stores.writeStore('settings', updated);
    if (changedFields.length) await persistAudit(stores, auditEvent(actor, changedFields));
    return json({ ok: true });
  } catch {
    return json({ error: 'Agency settings could not be saved. Try again.' }, 503);
  }
}
