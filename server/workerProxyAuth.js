import { createHmac, timingSafeEqual } from 'node:crypto';

function headerValue(request, name) {
  const value = request?.headers?.[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

/** Verify a short-lived, tenant- and request-bound Worker identity assertion. */
export function verifyWorkerProxyAssertion(request, { secret, tenantId, now = () => Date.now() } = {}) {
  const key = String(secret || '');
  if (Buffer.byteLength(key, 'utf8') < 32) return null;
  const token = headerValue(request, 'x-recruitos-worker-auth');
  if (typeof token !== 'string' || token.length > 16_384) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;

  let signature;
  let payload;
  try {
    signature = Buffer.from(parts[1], 'base64url');
    const expected = createHmac('sha256', key).update(parts[0]).digest();
    if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) return null;
    payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  } catch { return null; }

  const currentSeconds = Math.floor(now() / 1000);
  if (!payload || payload.version !== 1 || payload.tenantId !== tenantId
    || !Number.isInteger(payload.expiresAt) || payload.expiresAt <= currentSeconds
    || payload.expiresAt > currentSeconds + 90
    || payload.method !== String(request.method || '').toUpperCase()
    || payload.path !== String(request.url || '')
    || !payload.user || typeof payload.user !== 'object'
    || typeof payload.user.id !== 'string' || !payload.user.id
    || typeof payload.user.email !== 'string' || !payload.user.email
    || payload.user.active !== true
    || !payload.user.role || typeof payload.user.role.id !== 'string'
    || !Array.isArray(payload.user.role.modules)) return null;

  return {
    ...payload.user,
    __workerProxyRole: payload.user.role,
    __workerProxyAuthenticated: true,
  };
}
