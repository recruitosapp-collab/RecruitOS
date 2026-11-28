import { hashPassword } from './passwordAuth.js';
import { readJsonObject } from './readJsonBody.js';
import { evaluateSeatLimit, resolveWorkspaceEntitlements } from '../server/entitlementService.js';

const allModules = [
  'Dashboard', 'Leads & CRM', 'Agreements', 'Requirements', 'Candidates', 'Interviews',
  'Placements', 'Invoices', 'Documents', 'Collections', 'Recruiters', 'Vendors',
  'Reports', 'AI Assistant', 'Settings',
];

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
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
      modules: Array.isArray(role?.modules) ? role.modules : [],
      canEdit: Boolean(role?.canEdit),
      canManageTeam: Boolean(role?.canManageTeam) || Boolean(user.isOwner),
    },
  };
}

function auditEvent(actor, action, entityId, changedFields) {
  return {
    id: globalThis.crypto.randomUUID(),
    actorId: actor.id,
    actorName: actor.name || 'Workspace owner',
    action,
    entityType: 'Role',
    entityId: String(entityId),
    changedFields,
    at: new Date().toISOString(),
  };
}




async function readJson(request) {
  return readJsonObject(request, 16_384);
}

function validManager(users, managerId, targetUserId = null) {
  if (!managerId) return true;
  if (managerId === targetUserId) return false;
  let cursor = users.find((user) => user.id === managerId);
  const seen = new Set();
  while (cursor) {
    if (cursor.id === targetUserId || seen.has(cursor.id)) return false;
    seen.add(cursor.id);
    cursor = users.find((user) => user.id === cursor.reportsToId);
  }
  return users.some((user) => user.id === managerId && user.active);
}

function userAuditEvent(actor, action, entityId, changedFields = []) {
  return {
    id: globalThis.crypto.randomUUID(), actorId: actor.id, actorName: actor.name || 'Workspace member',
    action, entityType: 'User', entityId: String(entityId),
    changedFields: [...new Set(changedFields)], at: new Date().toISOString(),
  };
}

async function seatLimitAllows(stores, users, nextActiveSeats, now) {
  const settings = await stores.readStore('settings') ?? {};
  if (settings.billing?.enforcementEnabled !== true) return { allowed: true };
  const { entitlements } = resolveWorkspaceEntitlements(settings, new Date(now()));
  const activeSeats = users.filter((user) => user.active === true).length;
  return evaluateSeatLimit(entitlements, activeSeats, nextActiveSeats);
}

async function saveUsers(stores, expectedUsers, nextUsers, auditEvents) {
  if (typeof stores.replaceUsersWithAudit !== 'function') throw new Error('Atomic RecruitOS user and audit updates are not available.');
  return stores.replaceUsersWithAudit(expectedUsers, nextUsers, auditEvents);
}

async function saveRoles(stores, expectedRoles, nextRoles, auditEvents) {
  if (typeof stores.replaceRolesWithAudit !== 'function') throw new Error('Atomic RecruitOS role and audit updates are not available.');
  return stores.replaceRolesWithAudit(expectedRoles, nextRoles, auditEvents);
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
  return { actor, roles, users };
}

/** Worker-native role management and team directory read endpoints. */
export async function handleTeamReadRoute(request, { sessions, stores, now = () => Date.now() }) {
  const url = new URL(request.url);
  const isRoleRoute = url.pathname === '/api/roles' || url.pathname.startsWith('/api/roles/');
  const isUserDirectoryRoute = url.pathname === '/api/users' && request.method === 'GET';
  const userIdMatch = url.pathname.match(/^\/api\/users\/([\w-]+)$/);
  const isUserMutationRoute = (url.pathname === '/api/users' && request.method === 'POST') || (userIdMatch && ['PATCH', 'DELETE'].includes(request.method));
  const isAuditPath = url.pathname === '/api/audit';
  const isAuditRoute = isAuditPath && request.method === 'GET';
  if (!isRoleRoute && !isUserDirectoryRoute && !isUserMutationRoute && !isAuditPath) return null;
  if (isAuditPath && request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' });

  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }

  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'Team access could not be verified. Try again.' }, 503); }
  if (auth.response) return auth.response;
  const { actor, roles, users } = auth;

  if (isAuditRoute) {
    if (!actor.isOwner) return json({ error: 'Only the workspace owner can read the audit log.' }, 403);
    try {
      const events = await stores.readStore('audit-events') ?? [];
      if (!Array.isArray(events)) return json({ error: 'Workspace audit store is unavailable.' }, 503);
      const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 100));
      return json({ events: events.slice(-limit).reverse() });
    } catch { return json({ error: 'Audit log could not be loaded. Try again.' }, 503); }
  }

  if (isUserDirectoryRoute) {
    const permissions = publicUser(actor, roles).permissions;
    if (!permissions.canManageTeam) return json({ error: 'Your role cannot manage workspace users.' }, 403);
    return json({
      users: users.map((user) => ({ ...publicUser(user, roles), active: user.active })),
      roles: roles.map(({ id, name, modules, canEdit }) => ({ id, name, modules, canEdit })),
    });
  }


  if (isUserMutationRoute) {
    if (!publicUser(actor, roles).permissions.canManageTeam) return json({ error: 'Your role cannot manage workspace users.' }, 403);

    if (request.method === 'POST' && url.pathname === '/api/users') {
      const parsed = await readJson(request);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const input = parsed.value;
      const name = String(input.name || '').trim().slice(0, 100);
      const email = String(input.email || '').trim().toLowerCase().slice(0, 254);
      const password = String(input.password || '');
      const roleId = String(input.roleId || '');
      const reportsToId = input.reportsToId ? String(input.reportsToId) : null;
      if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 12 || password.length > 256
        || !roles.some((role) => role.id === roleId) || roleId === 'owner' || !validManager(users, reportsToId)) {
        return json({ error: 'Enter a name, valid email, 12-character password, and valid role.' }, 400);
      }
      if (users.some((user) => user.email === email)) return json({ error: 'That email already has an account.' }, 409);
      try {
        const seatCheck = await seatLimitAllows(stores, users, users.filter((user) => user.active === true).length + 1, now);
        if (!seatCheck.allowed) return json({
          error: 'Seat limit reached for this plan. Upgrade the plan or deactivate an existing member before adding another.',
          code: 'SEAT_LIMIT', limit: seatCheck.limit, current: seatCheck.current, requested: seatCheck.next,
        }, 409);
        const credentials = await hashPassword(password);
        const user = {
          id: globalThis.crypto.randomUUID(), name, email, roleId, reportsToId,
          isOwner: false, ...credentials, active: true, createdAt: new Date(now()).toISOString(),
        };
        const nextUsers = [...users, user];
        const auditEvents = [userAuditEvent(actor, 'created', user.id, ['name', 'email', 'roleId', 'reportsToId'])];
        const saved = await saveUsers(stores, users, nextUsers, auditEvents);
        if (!saved.saved) return json({ error: 'Workspace users changed in another request. Refresh and try again.' }, 409);
        return json({ user: { ...publicUser(user, roles), active: true } }, 201);
      } catch { return json({ error: 'Workspace user could not be created. Try again.' }, 503); }
    }

    if (userIdMatch && request.method === 'PATCH') {
      const target = users.find((user) => user.id === userIdMatch[1]);
      if (!target) return json({ error: 'User not found.' }, 404);
      const parsed = await readJson(request);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const input = parsed.value;
      if (input.active !== undefined && typeof input.active !== 'boolean') {
        return json({ error: 'User active state must be a boolean.' }, 400);
      }
      const updated = { ...target };
      const previous = { roleId: target.roleId, reportsToId: target.reportsToId || null, active: target.active };
      if (input.roleId !== undefined) {
        if (!roles.some((role) => role.id === input.roleId)) return json({ error: 'Choose a valid role.' }, 400);
        if (target.isOwner && input.roleId !== 'owner') return json({ error: 'The workspace owner cannot be assigned another role.' }, 400);
        if (!target.isOwner && input.roleId === 'owner') return json({ error: 'The owner role is reserved for the workspace owner.' }, 400);
        updated.roleId = input.roleId;
      }
      if (input.reportsToId !== undefined) {
        const reportsToId = input.reportsToId ? String(input.reportsToId) : null;
        if (!validManager(users, reportsToId, target.id)) return json({ error: 'Choose a manager without creating a reporting loop.' }, 400);
        if (target.isOwner && reportsToId) return json({ error: 'The workspace owner cannot report to another member.' }, 400);
        updated.reportsToId = reportsToId;
      }
      if (input.active !== undefined) {
        if (target.id === actor.id && input.active === false) return json({ error: 'You cannot deactivate your own account.' }, 400);
        if (target.isOwner && input.active === false) return json({ error: 'The workspace owner cannot be deactivated.' }, 400);
        if (input.active === true && !target.active) {
          try {
            const seatCheck = await seatLimitAllows(stores, users, users.filter((user) => user.active === true).length + 1, now);
            if (!seatCheck.allowed) return json({
              error: 'Seat limit reached for this plan. Upgrade the plan or deactivate an existing member before activating this account.',
              code: 'SEAT_LIMIT', limit: seatCheck.limit, current: seatCheck.current, requested: seatCheck.next,
            }, 409);
          } catch { return json({ error: 'Workspace seat limit could not be verified.' }, 503); }
        }
        updated.active = Boolean(input.active);
      }
      const changedFields = ['roleId', 'reportsToId', 'active']
        .filter((field) => previous[field] !== (field === 'reportsToId' ? updated[field] || null : updated[field]));
      const nextUsers = users.map((user) => user.id === target.id ? updated : user);
      try {
        if (changedFields.length) {
          const auditEvents = [userAuditEvent(actor, 'updated', target.id, changedFields)];
          const saved = await saveUsers(stores, users, nextUsers, auditEvents);
          if (!saved.saved) return json({ error: 'Workspace users changed in another request. Refresh and try again.' }, 409);
        }
        // Membership status changes revoke durable sessions inside the same SQL transaction.
        return json({ user: { ...publicUser(updated, roles), active: updated.active } });
      } catch { return json({ error: 'Workspace user could not be updated. Try again.' }, 503); }
    }

    if (userIdMatch && request.method === 'DELETE') {
      const target = users.find((user) => user.id === userIdMatch[1]);
      if (!target) return json({ error: 'User not found.' }, 404);
      if (target.id === actor.id) return json({ error: 'You cannot remove your own account.' }, 400);
      if (target.isOwner) return json({ error: 'The workspace owner cannot be removed.' }, 400);
      if (users.some((user) => user.reportsToId === target.id)) return json({ error: 'Reassign this member’s direct reports before removing them.' }, 400);
      const nextUsers = users.filter((user) => user.id !== target.id);
      try {
        const auditEvents = [userAuditEvent(actor, 'deleted', target.id, ['user_account'])];
        const saved = await saveUsers(stores, users, nextUsers, auditEvents);
        if (!saved.saved) return json({ error: 'Workspace users changed in another request. Refresh and try again.' }, 409);
        // Membership removal and durable-session revocation commit in the same SQL transaction.
        return json({ ok: true });
      } catch { return json({ error: 'Workspace user could not be deleted. Try again.' }, 503); }
    }
  }

  if (!actor.isOwner) return json({ error: 'Only the workspace owner can manage role definitions.' }, 403);
  if (request.method === 'GET' && url.pathname === '/api/roles') return json({ roles });

  if (request.method === 'POST' && url.pathname === '/api/roles') {
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const input = parsed.value;
    if ((input.modules !== undefined && (!Array.isArray(input.modules) || input.modules.some((item) => !allModules.includes(item))))
      || (input.canEdit !== undefined && typeof input.canEdit !== 'boolean')
      || (input.canManageTeam !== undefined && typeof input.canManageTeam !== 'boolean')) {
      return json({ error: 'Role modules and permission flags are invalid.' }, 400);
    }
    const name = String(input.name || '').trim().slice(0, 80);
    const modules = input.modules === undefined ? [] : [...new Set(input.modules)];
    if (!name || roles.some((role) => role.name.toLowerCase() === name.toLowerCase())) return json({ error: 'Enter a unique role name.' }, 400);
    const role = {
      id: globalThis.crypto.randomUUID(), name,
      description: String(input.description || '').trim().slice(0, 240),
      modules, canEdit: input.canEdit ?? false, canManageTeam: input.canManageTeam ?? false, builtIn: false,
    };
    const nextRoles = [...roles, role];
    try {
      const saved = await saveRoles(stores, roles, nextRoles, [
        auditEvent(actor, 'created', role.id, ['name', 'description', 'modules', 'canEdit', 'canManageTeam']),
      ]);
      if (!saved.saved) return json({ error: 'Workspace roles changed in another request. Refresh and try again.' }, 409);
    } catch { return json({ error: 'Role could not be saved. Try again.' }, 503); }
    return json({ role }, 201);
  }

  const roleMatch = url.pathname.match(/^\/api\/roles\/([\w-]+)$/);
  if (roleMatch && request.method === 'PATCH') {
    const roleIndex = roles.findIndex((item) => item.id === roleMatch[1]);
    if (roleIndex < 0) return json({ error: 'Role not found.' }, 404);
    const existingRole = roles[roleIndex];
    const role = { ...existingRole, modules: [...(existingRole.modules || [])] };
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const input = parsed.value;
    if ((input.canEdit !== undefined && typeof input.canEdit !== 'boolean')
      || (input.canManageTeam !== undefined && typeof input.canManageTeam !== 'boolean')) {
      return json({ error: 'Role permission flags must be booleans.' }, 400);
    }
    const previous = { ...role, modules: [...role.modules] };
    if (input.name !== undefined) {
      const name = String(input.name).trim().slice(0, 80);
      if (!name || roles.some((item) => item.id !== role.id && item.name.toLowerCase() === name.toLowerCase())) return json({ error: 'Enter a unique role name.' }, 400);
      role.name = name;
    }
    if (input.description !== undefined) role.description = String(input.description).trim().slice(0, 240);
    if (input.modules !== undefined) {
      if (!Array.isArray(input.modules) || input.modules.some((item) => !allModules.includes(item))) return json({ error: 'Role includes an unknown module.' }, 400);
      role.modules = [...new Set(input.modules)];
    }
    if (input.canEdit !== undefined) role.canEdit = Boolean(input.canEdit);
    if (input.canManageTeam !== undefined) role.canManageTeam = Boolean(input.canManageTeam);
    if (role.id === 'owner') { role.modules = allModules; role.canEdit = true; role.canManageTeam = true; }
    const changedFields = ['name', 'description', 'modules', 'canEdit', 'canManageTeam']
      .filter((field) => JSON.stringify(previous[field]) !== JSON.stringify(role[field]));
    const nextRoles = roles.map((item, index) => index === roleIndex ? role : item);
    try {
      if (changedFields.length) {
        const saved = await saveRoles(stores, roles, nextRoles, [auditEvent(actor, 'updated', role.id, changedFields)]);
        if (!saved.saved) return json({ error: 'Workspace roles changed in another request. Refresh and try again.' }, 409);
      }
    } catch { return json({ error: 'Role could not be saved. Try again.' }, 503); }
    return json({ role });
  }

  if (roleMatch && request.method === 'DELETE') {
    const role = roles.find((item) => item.id === roleMatch[1]);
    if (!role) return json({ error: 'Role not found.' }, 404);
    if (role.id === 'owner') return json({ error: 'The owner role cannot be removed.' }, 400);
    if (users.some((user) => user.roleId === role.id)) return json({ error: 'Reassign team members before removing this role.' }, 400);
    const next = roles.filter((item) => item.id !== role.id);
    try {
      const saved = await saveRoles(stores, roles, next, [auditEvent(actor, 'deleted', role.id, ['role_definition'])]);
      if (!saved.saved) return json({ error: 'Workspace roles changed in another request. Refresh and try again.' }, 409);
    } catch { return json({ error: 'Role could not be deleted. Try again.' }, 503); }
    return json({ ok: true });
  }

  return null;
}
