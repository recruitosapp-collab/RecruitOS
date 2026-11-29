function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function expiredCookie() {
  return 'recruitos_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0; Secure';
}

/** Read-only platform-admin status and workspace views; tenant session and global-admin checks precede cross-tenant reads. */
export async function handlePlatformAdminRoute(request, { sessions, stores, repository, now = () => Date.now() } = {}) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403);
    } catch {
      return json({ error: 'Origin is not allowed.' }, 403);
    }
  }

  const isStatusRoute = url.pathname === '/api/platform-admin/status' && request.method === 'GET';
  const isWorkspaceListRoute = url.pathname === '/api/platform-admin/workspaces' && request.method === 'GET';
  const controlsMatch = /^\/api\/platform-admin\/workspaces\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/controls$/i.exec(url.pathname);
  const auditMatch = /^\/api\/platform-admin\/workspaces\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/audit$/i.exec(url.pathname);
  const detailsMatch = /^\/api\/platform-admin\/workspaces\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/details$/i.exec(url.pathname);
  const isWorkspaceControlsRoute = Boolean(controlsMatch) && request.method === 'GET';
  const isWorkspaceAuditRoute = Boolean(auditMatch) && request.method === 'GET';
  const isWorkspaceDetailsRoute = Boolean(detailsMatch) && request.method === 'GET';
  if (!isStatusRoute && !isWorkspaceListRoute && !isWorkspaceControlsRoute && !isWorkspaceAuditRoute && !isWorkspaceDetailsRoute) return json({ error: 'Not found.' }, 404);

  const token = cookieValue(request, 'recruitos_session');
  if (!token) return json({ error: 'Sign in required.' }, 401);

  try {
    const users = await stores.readStore('users');
    if (!Array.isArray(users)) return json({ error: 'Workspace user store is unavailable.' }, 503);
    const session = await sessions.get(token);
    if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
      return json({ error: 'Sign in required.' }, 401, { 'Set-Cookie': expiredCookie() });
    }
    const actor = users.find((user) => user?.id === session.userId && user.active !== false);
    if (!actor) {
      await sessions.revoke(token);
      return json({ error: 'Sign in required.' }, 401, { 'Set-Cookie': expiredCookie() });
    }
    const isPlatformAdmin = await repository.isPlatformAdmin(actor.email);
    if (isStatusRoute) return json({ enabled: true, isPlatformAdmin, email: actor.email });
    if (!isPlatformAdmin) return json({ error: 'Platform administrator access is required.' }, 403);

    if (isWorkspaceListRoute) {
      const workspaces = await repository.listWorkspaces();
      await repository.recordWorkspaceListAudit({ actorEmail: actor.email, count: workspaces.length });
      return json({ workspaces });
    }
    if (isWorkspaceControlsRoute) {
      const targetTenantId = controlsMatch[1];
      const controls = await repository.getWorkspaceControls(targetTenantId);
      if (!controls) return json({ error: 'Workspace not found.' }, 404);
      await repository.recordWorkspaceControlsAudit({ actorEmail: actor.email, targetTenantId });
      return json({ controls });
    }
    if (isWorkspaceAuditRoute) {
      const events = await repository.listWorkspaceAudit(auditMatch[1], url.searchParams.get('limit'));
      if (!events) return json({ error: 'Workspace not found.' }, 404);
      return json({ events });
    }
    const details = await repository.getWorkspaceDetails(detailsMatch[1]);
    if (!details) return json({ error: 'Workspace not found.' }, 404);
    await repository.recordWorkspaceDetailsAudit({ actorEmail: actor.email, targetTenantId: detailsMatch[1] });
    return json({ details });
  } catch {
    return json({ error: 'Platform admin status could not be verified.' }, 503);
  }
}
