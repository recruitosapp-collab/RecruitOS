import { createDefaultRoles } from './defaultRoles.js';

function base64Url(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function cookieValue(request, name) {
  const item = String(request.headers.get('cookie') || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

async function signPayload(payload, secret, cryptoImpl) {
  const encoded = base64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await cryptoImpl.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await cryptoImpl.subtle.sign('HMAC', key, new TextEncoder().encode(encoded)));
  return encoded + '.' + base64Url(signature);
}

/** Sign a short-lived, method/path-bound identity assertion for the legacy API bridge. */
export async function createWorkerProxyAssertion(request, {
  sessions, stores, tenantId, secret, now = () => Date.now(), cryptoImpl = globalThis.crypto,
}) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return null;
  const key = String(secret || '');
  if (new TextEncoder().encode(key).byteLength < 32) throw new Error('RecruitOS proxy authentication secret must contain at least 32 bytes.');
  if (!cryptoImpl?.subtle) throw new Error('RecruitOS Worker WebCrypto is unavailable.');

  const users = await stores.readStore('users');
  if (users == null) return null;
  if (!Array.isArray(users)) throw new Error('RecruitOS user store is unavailable.');
  const session = await sessions.get(token);
  const timestamp = now();
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= timestamp) return null;
  const actor = users.find((user) => user.id === session.userId && user.active === true);
  if (!actor) return null;

  let roles = await stores.readStore('roles');
  if (roles == null) {
    roles = createDefaultRoles();
    await stores.writeStore('roles', roles);
  }
  if (!Array.isArray(roles)) throw new Error('RecruitOS role store is unavailable.');
  const role = roles.find((item) => item.id === actor.roleId) || roles.find((item) => item.name === actor.role)
    || roles.find((item) => item.id === 'viewer') || { id: 'viewer', name: 'Viewer', modules: [], canEdit: false, canManageTeam: false };

  const url = new URL(request.url);
  const expiresAt = Math.min(Math.floor(session.expiresAt / 1000), Math.floor(timestamp / 1000) + 60);
  const payload = {
    version: 1,
    tenantId,
    method: request.method.toUpperCase(),
    path: url.pathname + url.search,
    expiresAt,
    user: {
      id: actor.id, name: actor.name, email: actor.email, roleId: role.id,
      isOwner: actor.isOwner === true, active: actor.active === true,
      reportsToId: actor.reportsToId || null,
      role: {
        id: role.id, name: role.name, modules: Array.isArray(role.modules) ? role.modules : [],
        canEdit: role.canEdit === true, canManageTeam: role.canManageTeam === true,
      },
    },
  };
  return signPayload(payload, key, cryptoImpl);
}
