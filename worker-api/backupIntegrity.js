const BASE64_KEY_PATTERN = /^[A-Za-z0-9+/]{43}=$/;
const BASE64URL_SIGNATURE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function canonicalJson(value) {
  if (value === null) return 'null';
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Backup contains a non-finite number.');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => item === undefined ? 'null' : canonicalJson(item)).join(',') + ']';
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
    return '{' + keys.map((key) => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}';
  }
  throw new Error('Backup contains a value that cannot be signed.');
}

function decodeSigningKey(value) {
  const encoded = String(value || '').trim();
  if (!BASE64_KEY_PATTERN.test(encoded)) {
    throw new Error('RecruitOS backup signing key must be a base64-encoded 32-byte key.');
  }
  let binary;
  try { binary = atob(encoded); } catch {
    throw new Error('RecruitOS backup signing key must be a base64-encoded 32-byte key.');
  }
  if (binary.length !== 32 || btoa(binary) !== encoded) {
    throw new Error('RecruitOS backup signing key must be a base64-encoded 32-byte key.');
  }
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function encodeBase64Url(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function decodeBase64Url(value) {
  if (typeof value !== 'string' || !BASE64URL_SIGNATURE_PATTERN.test(value)) return null;
  try {
    const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '=');
    if (binary.length !== 32) return null;
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}

/**
 * Signs a canonical, tenant-bound backup envelope. The signing key is a
 * separate 32-byte secret from the document-encryption key.
 */
export function createBackupIntegrityService({ signingKey, cryptoImpl = globalThis.crypto } = {}) {
  if (!cryptoImpl?.subtle || typeof cryptoImpl.subtle.importKey !== 'function'
    || typeof cryptoImpl.subtle.sign !== 'function' || typeof cryptoImpl.subtle.verify !== 'function') {
    throw new Error('RecruitOS backup integrity requires WebCrypto.');
  }
  const rawKey = decodeSigningKey(signingKey);
  const keyPromise = cryptoImpl.subtle.importKey(
    'raw',
    rawKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );

  return Object.freeze({
    async sign(payload) {
      const data = new TextEncoder().encode(canonicalJson(payload));
      const key = await keyPromise;
      const signature = new Uint8Array(await cryptoImpl.subtle.sign('HMAC', key, data));
      return { algorithm: 'HMAC-SHA-256', keyVersion: 1, signature: encodeBase64Url(signature) };
    },

    async verify(payload, integrity) {
      if (!integrity || integrity.algorithm !== 'HMAC-SHA-256' || integrity.keyVersion !== 1) return false;
      const signature = decodeBase64Url(integrity.signature);
      if (!signature) return false;
      const data = new TextEncoder().encode(canonicalJson(payload));
      const key = await keyPromise;
      return cryptoImpl.subtle.verify('HMAC', key, signature, data);
    },
  });
}
