const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HASH_PATTERN = /^[0-9a-f]{64}$/;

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
  if (!UUID_PATTERN.test(id)) throw new Error(`RecruitOS ${label} must be a valid UUID.`);
  return id;
}

function base64Url(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/**
 * Durable Worker session storage. Only a SHA-256 digest of the bearer token is
 * persisted; the raw token is returned once to the caller for its HttpOnly cookie.
 * Rows are tenant-scoped and operations are atomic at the session-row level.
 */
export function createSessionRepository({
  supabaseUrl,
  serviceRoleKey,
  tenantId,
  fetchImpl = globalThis.fetch,
  cryptoImpl = globalThis.crypto,
  now = () => new Date(),
}) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  if (!secret) throw new Error('RecruitOS Supabase service key is required.');
  const tenant = validUuid(tenantId, 'tenant ID');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS session fetch implementation is unavailable.');
  if (!cryptoImpl?.subtle || typeof cryptoImpl.getRandomValues !== 'function') throw new Error('RecruitOS WebCrypto is unavailable.');

  async function request(url, init = {}) {
    const response = await fetchImpl(url, {
      ...init,
      headers: {
        apikey: secret,
        Authorization: `Bearer ${secret}`,
        Accept: 'application/json',
        ...init.headers,
      },
    });
    if (!response.ok) throw new Error(`RecruitOS session store request failed (HTTP ${Number(response.status) || 502}).`);
    return response;
  }

  async function digestToken(token) {
    const hash = await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(token));
    return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function sessionUrl() {
    return new URL('/rest/v1/recruitos_sessions', origin);
  }

  function membershipUrl() {
    return new URL('/rest/v1/workspace_memberships', origin);
  }

  async function hasActiveMembership(userId) {
    const user = validUuid(userId, 'user ID');
    const url = membershipUrl();
    url.searchParams.set('select', 'tenant_id,user_id,status');
    url.searchParams.set('tenant_id', `eq.${tenant}`);
    url.searchParams.set('user_id', `eq.${user}`);
    url.searchParams.set('status', 'eq.active');
    url.searchParams.set('limit', '2');
    const response = await request(url);
    let rows;
    try { rows = await response.json(); } catch { throw new Error('RecruitOS membership store returned an invalid response.'); }
    if (!Array.isArray(rows) || rows.length > 1) throw new Error('RecruitOS membership store returned an unexpected result.');
    return rows.length === 1 && rows[0]?.tenant_id === tenant && rows[0]?.user_id === user && rows[0]?.status === 'active';
  }

  async function revoke(token) {
    if (typeof token !== 'string' || token.length < 32 || token.length > 128) return false;
    const url = sessionUrl();
    url.searchParams.set('tenant_id', `eq.${tenant}`);
    url.searchParams.set('token_hash', `eq.${await digestToken(token)}`);
    await request(url, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    return true;
  }

  async function prepareSession(ttlMs = 8 * 60 * 60 * 1000) {
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 60_000 || ttlMs > 30 * 24 * 60 * 60 * 1000) throw new Error('RecruitOS session lifetime is invalid.');
    const tokenBytes = cryptoImpl.getRandomValues(new Uint8Array(32));
    const token = base64Url(tokenBytes);
    const tokenHash = await digestToken(token);
    const expiresAt = new Date(now().getTime() + ttlMs).toISOString();
    return Object.freeze({ token, tokenHash, expiresAt });
  }

  return Object.freeze({
    prepare: prepareSession,
    async create(userId, ttlMs = 8 * 60 * 60 * 1000) {
      const user = validUuid(userId, 'user ID');
      const prepared = await prepareSession(ttlMs);
      if (!await hasActiveMembership(user)) throw new Error('RecruitOS active workspace membership is required for session creation.');
      const url = sessionUrl();
      const response = await request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ tenant_id: tenant, token_hash: prepared.tokenHash, user_id: user, expires_at: prepared.expiresAt }),
      });
      return { token: prepared.token, expiresAt: prepared.expiresAt, status: response.status };
    },

    async get(token) {
      if (typeof token !== 'string' || token.length < 32 || token.length > 128) return null;
      const tokenHash = await digestToken(token);
      const url = sessionUrl();
      url.searchParams.set('select', 'user_id,expires_at');
      url.searchParams.set('tenant_id', `eq.${tenant}`);
      url.searchParams.set('token_hash', `eq.${tokenHash}`);
      url.searchParams.set('expires_at', `gt.${now().toISOString()}`);
      const response = await request(url);
      let rows;
      try { rows = await response.json(); } catch { throw new Error('RecruitOS session store returned an invalid response.'); }
      if (!Array.isArray(rows) || rows.length > 1) throw new Error('RecruitOS session store returned an unexpected result.');
      const row = rows[0];
      if (!row) return null;
      let userId;
      try { userId = validUuid(row.user_id, 'session user ID'); } catch {
        await revoke(token);
        return null;
      }
      const expiresAt = Date.parse(row.expires_at);
      if (!Number.isFinite(expiresAt) || expiresAt <= now().getTime()) {
        await revoke(token);
        return null;
      }
      if (!await hasActiveMembership(userId)) {
        await revoke(token);
        return null;
      }
      return { userId, expiresAt };
    },

    revoke,

    async revokeUser(userId) {
      const user = validUuid(userId, 'user ID');
      const url = sessionUrl();
      url.searchParams.set('tenant_id', `eq.${tenant}`);
      url.searchParams.set('user_id', `eq.${user}`);
      await request(url, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    },
  });
}


