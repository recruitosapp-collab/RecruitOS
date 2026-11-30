const MAX_BACKUP_BYTES = 50_000_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

function roleFor(user, roles) {
  return roles.find((role) => role.id === user.roleId)
    || roles.find((role) => role.name === user.role)
    || roles.find((role) => role.id === 'viewer');
}

function publicUser(user, roles) {
  const role = roleFor(user, roles);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: role?.name || 'Viewer',
    roleId: role?.id || 'viewer',
    isOwner: Boolean(user.isOwner),
    reportsToId: user.reportsToId || null,
    permissions: {
      modules: role?.modules || [],
      canEdit: Boolean(role?.canEdit),
      canManageTeam: Boolean(role?.canManageTeam) || Boolean(user.isOwner),
    },
  };
}

function auditEvent(actor, now) {
  return {
    id: globalThis.crypto.randomUUID(),
    actorId: actor.id,
    actorName: actor.name || 'System',
    action: 'exported',
    entityType: 'Workspace backup',
    entityId: 'main',
    changedFields: ['workspace', 'documents', 'settings', 'roles', 'audit_history', 'user_directory', 'ai_credit_ledger'],
    at: new Date(now()).toISOString(),
  };
}

export async function authenticateBackupOwner(request, { sessions, stores, now }) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  const users = await stores.readStore('users');
  if (!Array.isArray(users)) return { response: json({ error: 'Workspace user store is unavailable.' }, 503) };
  const actor = users.find((user) => user?.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  if (!(actor.isOwner === true || actor.isOwner === 'true')) {
    return { response: json({ error: 'Only the workspace owner can manage backups.' }, 403) };
  }
  return { actor, users };
}

/**
 * Signed, tenant-bound backup export. It never migrates inline document files
 * or mutates workspace/settings/documents; only the export audit event is added.
 * Restore is implemented separately in backupRestoreRoutes.js and remains feature-flagged until disposable PostgreSQL and Preview rollback validation pass.
 */
export async function handleBackupRoute(request, {
  sessions,
  stores,
  files,
  aiCredits,
  backupIntegrity,
  tenantId,
  now = () => Date.now(),
} = {}) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403);
    } catch {
      return json({ error: 'Origin is not allowed.' }, 403);
    }
  }
  if (url.pathname !== '/api/backup') return json({ error: 'Not found.' }, 404);
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
  if (!UUID_PATTERN.test(String(tenantId || ''))) return json({ error: 'Preview tenant is not configured.' }, 503);

  try {
    const auth = await authenticateBackupOwner(request, { sessions, stores, now });
    if (auth.response) return auth.response;
    const [workspaceValue, documentsValue, rolesValue, settingsValue, auditValue] = await Promise.all([
      stores.readStore('workspace'),
      stores.readStore('documents'),
      stores.readStore('roles'),
      stores.readStore('settings'),
      stores.readStore('audit-events'),
    ]);
    const workspace = workspaceValue || { clients: [], requirements: [], candidates: [], interviews: [], workspaceData: {} };
    if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace)) {
      return json({ error: 'Workspace backup store is invalid.' }, 503);
    }
    const workspaceData = workspace.workspaceData == null ? {} : workspace.workspaceData;
    if (!workspaceData || typeof workspaceData !== 'object' || Array.isArray(workspaceData)) {
      return json({ error: 'Workspace backup collections are invalid.' }, 503);
    }
    const normalizedWorkspaceData = { ...workspaceData };
    for (const key of ['Agreements', 'Placements', 'Invoices', 'Collections', 'Recruiters', 'Vendors']) {
      if (normalizedWorkspaceData[key] == null) normalizedWorkspaceData[key] = [];
      if (!Array.isArray(normalizedWorkspaceData[key])) {
        return json({ error: 'Workspace backup collections are invalid.' }, 503);
      }
    }
    const backupWorkspace = { ...workspace, workspaceData: normalizedWorkspaceData };
    const documents = documentsValue || [];
    const roles = rolesValue || [];
    const settings = settingsValue || {};
    const currentAuditEvents = auditValue || [];
    if (!Array.isArray(documents) || !Array.isArray(roles) || !Array.isArray(currentAuditEvents)) {
      return json({ error: 'Workspace backup stores are unavailable.' }, 503);
    }
    const [aiCreditLedger, savedDocuments] = await Promise.all([
      aiCredits.readLedger({ limit: 10_000 }),
      Promise.all(documents.map(async (document) => document?.privateFile
        ? { ...document, fileData: await files.read(document.privateFileKey || document.id, document.mimeType) }
        : document)),
    ]);
    const event = auditEvent(auth.actor, now);
    const payload = {
      schemaVersion: 'recruitos-backup-v2',
      tenantId,
      exportedAt: new Date(now()).toISOString(),
      workspace: backupWorkspace,
      documents: savedDocuments,
      roles,
      settings,
      aiCreditLedger,
      auditEvents: [...currentAuditEvents, event],
      userDirectory: auth.users.map((user) => ({ ...publicUser(user, roles), active: user.active, createdAt: user.createdAt })),
    };
    const size = new TextEncoder().encode(JSON.stringify(payload)).byteLength;
    if (size > MAX_BACKUP_BYTES) return json({ error: 'Workspace backup exceeds the 50 MB export limit.' }, 413);
    const integrity = await backupIntegrity.sign(payload);
    await stores.writeStore('audit-events', [...currentAuditEvents, event]);
    return json({ backup: { ...payload, integrity } });
  } catch {
    return json({ error: 'Workspace backup could not be created or verified.' }, 503);
  }
}
