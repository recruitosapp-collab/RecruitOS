function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request, name) {
  const item = String(request.headers.get('cookie') || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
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

async function authenticate(request, sessions, stores, now) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const users = await stores.readStore('users');
  if (users == null) return { fallback: true };
  if (!Array.isArray(users)) return { response: json({ error: 'Workspace user store is unavailable.' }, 503) };
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return { response: json({ error: 'Sign in required.' }, 401) };
  const actor = users.find((user) => user.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  return { actor };
}

function failure(error) {
  const status = Number(error?.status) || (error instanceof TypeError ? 400 : 503);
  return json({ error: status === 404 ? 'Workspace not found.' : (error?.message || 'Platform administration could not be completed.') }, status);
}

/** Worker-native platform administration; authorization is checked against platform_admins for every request. */
export async function handlePlatformAdminRoute(request, { sessions, stores, platformAdmin, currentTenantId, now = () => Date.now() }) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/platform-admin')) return null;
  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }

  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'Platform administration access could not be verified.' }, 503); }
  if (auth.fallback) return null;
  if (auth.response) return auth.response;
  const actor = auth.actor;
  const email = String(actor.email || '').trim().toLowerCase();

  if (request.method === 'GET' && url.pathname === '/api/platform-admin/status') {
    try { return json({ enabled: true, isPlatformAdmin: await platformAdmin.isActiveAdmin(email), email: actor.email }); }
    catch { return json({ error: 'Platform administrator status could not be verified.' }, 503); }
  }

  try {
    if (!await platformAdmin.isActiveAdmin(email)) return json({ error: 'Platform administrator access is required.' }, 403);

    if (request.method === 'GET' && url.pathname === '/api/platform-admin/workspaces') {
      const workspaces = await platformAdmin.listWorkspaces(currentTenantId);
      await platformAdmin.writeAudit({ actorEmail: email, action: 'list_workspaces', entityType: 'Workspace', details: { count: workspaces.length } });
      return json({ workspaces });
    }

    const controlsMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/controls$/i);
    if (controlsMatch && request.method === 'GET') {
      const controls = await platformAdmin.getControls(controlsMatch[1]);
      await platformAdmin.writeAudit({ actorEmail: email, action: 'view_workspace_controls', entityType: 'WorkspaceControls', entityId: controlsMatch[1], targetTenantId: controlsMatch[1] });
      return json({ controls });
    }
    if (controlsMatch && request.method === 'PATCH') {
      const parsed = await readJson(request);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const controls = await platformAdmin.updateControls({ targetTenantId: controlsMatch[1], actorEmail: email, status: parsed.value.status, featureOverrides: parsed.value.featureOverrides, reason: parsed.value.reason });
      await platformAdmin.writeAudit({ actorEmail: email, action: 'update_workspace_controls', entityType: 'WorkspaceControls', entityId: controlsMatch[1], targetTenantId: controlsMatch[1], details: { status: controls.status, featureOverrides: controls.feature_overrides, reason: controls.reason } });
      return json({ controls });
    }

    const planMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/plan$/i);
    if (planMatch && request.method === 'PATCH') {
      const parsed = await readJson(request);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const result = await platformAdmin.setPlan({ targetTenantId: planMatch[1], planId: parsed.value.planId, actorEmail: email, reason: parsed.value.reason });
      await platformAdmin.writeAudit({ actorEmail: email, action: 'change_workspace_plan', entityType: 'WorkspacePlan', entityId: planMatch[1], targetTenantId: planMatch[1], details: { ...result, reason: parsed.value.reason } });
      return json({ result });
    }

    const trialMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/trial$/i);
    if (trialMatch && request.method === 'PATCH') {
      const parsed = await readJson(request);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const result = await platformAdmin.manageTrial({ targetTenantId: trialMatch[1], action: parsed.value.action, days: parsed.value.days, actorEmail: email, reason: parsed.value.reason });
      await platformAdmin.writeAudit({ actorEmail: email, action: parsed.value.action === 'extend' ? 'extend_workspace_trial' : 'end_workspace_trial', entityType: 'WorkspaceTrial', entityId: trialMatch[1], targetTenantId: trialMatch[1], details: { ...result, reason: parsed.value.reason } });
      return json({ result });
    }

    const creditsMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/credits$/i);
    if (creditsMatch && request.method === 'POST') {
      const parsed = await readJson(request);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const result = await platformAdmin.adjustCredits({ targetTenantId: creditsMatch[1], creditsDelta: parsed.value.creditsDelta, reason: parsed.value.reason, actorEmail: email });
      await platformAdmin.writeAudit({ actorEmail: email, action: 'adjust_workspace_ai_credits', entityType: 'AiCreditAdjustment', entityId: creditsMatch[1], targetTenantId: creditsMatch[1], details: { creditsDelta: parsed.value.creditsDelta, reason: parsed.value.reason } });
      return json({ result });
    }

    const auditMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/audit$/i);
    if (auditMatch && request.method === 'GET') {
      const events = await platformAdmin.listAudit(auditMatch[1], url.searchParams.get('limit'));
      return json({ events });
    }

    const detailMatch = url.pathname.match(/^\/api\/platform-admin\/workspaces\/([0-9a-f-]+)\/details$/i);
    if (detailMatch && request.method === 'GET') {
      const details = await platformAdmin.getWorkspaceDetails(detailMatch[1]);
      if (!details) return json({ error: 'Workspace not found.' }, 404);
      await platformAdmin.writeAudit({ actorEmail: email, action: 'view_workspace_details', entityType: 'Workspace', entityId: detailMatch[1], targetTenantId: detailMatch[1] });
      return json({ details });
    }

    return json({ error: 'Not found.' }, 404);
  } catch (error) {
    return failure(error);
  }
}
