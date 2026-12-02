const FILE_PREFIX = new Uint8Array([0x52, 0x46, 0x53, 0x31]);
const MAX_STORAGE_OBJECT_BYTES = 15 * 1024 * 1024;
const ENCRYPTED_FILE_OVERHEAD_BYTES = FILE_PREFIX.length + 12 + 16;
// Supabase Storage applies its 15 MiB limit to the encrypted object, not the plaintext.
const MAX_FILE_BYTES = MAX_STORAGE_OBJECT_BYTES - ENCRYPTED_FILE_OVERHEAD_BYTES;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function bytesToBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function base64ToBytes(value, invalidMessage = 'RecruitOS document encryption key is invalid.') {
  let binary;
  try { binary = atob(value); } catch { throw new Error(invalidMessage); }
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function parseDataUrl(value) {
  const match = /^data:([\w.+-]+\/[\w.+-]+)?;base64,([A-Za-z0-9+/]*={0,2})$/.exec(String(value || ''));
  if (!match) throw new Error('Uploaded file must be a base64 data URL.');
  const data = base64ToBytes(match[2], 'Uploaded file must be a base64 data URL.');
  if (data.byteLength > MAX_FILE_BYTES) throw Object.assign(new Error('Uploaded file exceeds the 15 MiB encrypted private-document storage limit.'), { status: 413 });
  return { mimeType: match[1] || 'application/octet-stream', data };
}

function oversizedStorageObjectError() {
  return Object.assign(new Error('Private document file exceeds the encrypted storage limit.'), { status: 502 });
}

async function readBoundedResponse(response) {
  const declaredLength = response.headers?.get?.('content-length');
  if (declaredLength != null && /^\d+$/.test(declaredLength) && Number(declaredLength) > MAX_STORAGE_OBJECT_BYTES) {
    try { await response.body?.cancel?.(); } catch {}
    throw oversizedStorageObjectError();
  }

  const reader = response.body?.getReader?.();
  if (!reader) {
    const payload = new Uint8Array(await response.arrayBuffer());
    if (payload.byteLength > MAX_STORAGE_OBJECT_BYTES) throw oversizedStorageObjectError();
    return payload;
  }

  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      totalBytes += chunk.byteLength;
      if (totalBytes > MAX_STORAGE_OBJECT_BYTES) {
        try { await reader.cancel(); } catch {}
        throw oversizedStorageObjectError();
      }
      chunks.push(chunk);
    }
  } finally {
    try { reader.releaseLock?.(); } catch {}
  }

  const payload = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    payload.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return payload;
}

function normalizeProjectUrl(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

async function deriveStoragePath(id, tenantId, cryptoImpl) {
  const digest = await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(String(id)));
  const name = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${tenantId}/${name}.enc`;
}

async function loadAesKey(value, cryptoImpl) {
  const encoded = String(value || '').trim();
  if (!encoded) throw new Error('RecruitOS document encryption key is required.');
  let raw;
  try { raw = base64ToBytes(encoded); } catch {
    throw new Error('RecruitOS document encryption key must be a base64-encoded 32-byte key.');
  }
  if (raw.byteLength !== 32 || bytesToBase64(raw).replace(/=+$/, '') !== encoded.replace(/=+$/, '')) {
    throw new Error('RecruitOS document encryption key must be a base64-encoded 32-byte key.');
  }
  return cryptoImpl.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function encryptFile(data, key, cryptoImpl) {
  const iv = cryptoImpl.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await cryptoImpl.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, data));
  const ciphertextLength = encrypted.length - 16;
  const result = new Uint8Array(FILE_PREFIX.length + iv.length + 16 + ciphertextLength);
  result.set(FILE_PREFIX, 0);
  result.set(iv, FILE_PREFIX.length);
  result.set(encrypted.subarray(ciphertextLength), FILE_PREFIX.length + iv.length);
  result.set(encrypted.subarray(0, ciphertextLength), FILE_PREFIX.length + iv.length + 16);
  return result;
}

async function decryptFile(payload, key, cryptoImpl) {
  if (payload.byteLength < 32 || !FILE_PREFIX.every((byte, index) => payload[index] === byte)) {
    throw new Error('Private document file is invalid.');
  }
  const iv = payload.subarray(4, 16);
  // WebCrypto stores the GCM authentication tag after the ciphertext, matching
  // the legacy Node format once its separate tag is concatenated back.
  try {
    return new Uint8Array(await cryptoImpl.subtle.decrypt(
      { name: 'AES-GCM', iv, tagLength: 128 },
      key,
      new Uint8Array([...payload.subarray(32), ...payload.subarray(16, 32)]),
    ));
  } catch {
    throw new Error('Private document could not be decrypted.');
  }
}

/**
 * Cloudflare-compatible private document storage for the existing RecruitOS
 * Supabase Storage bucket. RFS1 is byte-compatible with the Node AES-256-GCM
 * implementation in server/privateFileStorage.js.
 */
export function createPrivateDocumentRepository({
  supabaseUrl,
  serviceRoleKey,
  tenantId,
  bucket = 'recruitos-private-documents',
  encryptionKey,
  fetchImpl = globalThis.fetch,
  cryptoImpl = globalThis.crypto,
  randomUUID = () => cryptoImpl.randomUUID(),
}) {
  const projectUrl = normalizeProjectUrl(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  if (!secret) throw new Error('RecruitOS Supabase service key is required.');
  if (!UUID_PATTERN.test(String(tenantId || '').trim())) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  if (!/^[a-z0-9][a-z0-9_-]{0,62}$/i.test(String(bucket || ''))) throw new Error('RecruitOS private document bucket is invalid.');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS storage fetch implementation is unavailable.');
  if (!cryptoImpl?.subtle || typeof cryptoImpl.getRandomValues !== 'function') throw new Error('RecruitOS WebCrypto is unavailable.');

  const keyPromise = loadAesKey(encryptionKey, cryptoImpl);

  async function request(path, init = {}) {
    const response = await fetchImpl(new URL(path, projectUrl), {
      ...init,
      headers: {
        apikey: secret,
        Authorization: `Bearer ${secret}`,
        ...init.headers,
      },
    });
    if (!response.ok) {
      const error = new Error(`RecruitOS private document storage request failed (HTTP ${Number(response.status) || 502}).`);
      error.status = Number(response.status) || 502;
      throw error;
    }
    return response;
  }

  async function objectPath(id) {
    if (!UUID_PATTERN.test(String(id || ''))) throw new Error('Invalid private document reference.');
    return await deriveStoragePath(id, tenantId, cryptoImpl);
  }

  function objectUrl(path) {
    return `/storage/v1/object/${encodeURIComponent(bucket)}/${path.split('/').map(encodeURIComponent).join('/')}`;
  }

  return Object.freeze({
    async write(dataUrl, stableId = null) {
      const { mimeType, data } = parseDataUrl(dataUrl);
      const id = stableId == null ? randomUUID() : String(stableId).trim().toLowerCase();
      if (!UUID_PATTERN.test(id)) throw new Error('Invalid private document reference.');
      const key = await keyPromise;
      const payload = await encryptFile(data, key, cryptoImpl);
      const path = await objectPath(id);
      await request(objectUrl(path), {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'x-upsert': stableId == null ? 'false' : 'true' },
        body: payload,
      });
      return { privateFile: true, privateFileKey: id, fileSize: data.byteLength, mimeType };
    },

    async read(id, mimeType = 'application/octet-stream') {
      if (!/^[\w.+-]+\/[\w.+-]+$/.test(String(mimeType))) throw new Error('Invalid private document MIME type.');
      const path = await objectPath(id);
      const response = await request(objectUrl(path), { method: 'GET' });
      const payload = await readBoundedResponse(response);
      const data = await decryptFile(payload, await keyPromise, cryptoImpl);
      return `data:${mimeType};base64,${bytesToBase64(data)}`;
    },

    async remove(id) {
      const path = await objectPath(id);
      try {
        const response = await request(`/storage/v1/object/${encodeURIComponent(bucket)}`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prefixes: [path] }),
        });
        return { deleted: true, status: response.status };
      } catch (error) {
        if (error?.status === 404) return { deleted: false, missing: true, status: 404 };
        throw error;
      }
    },
  });
}
