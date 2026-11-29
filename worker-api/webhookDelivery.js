function retryAfterDelayMs(response, nowMs) {
  const value = String(response?.headers?.get?.('retry-after') || '').trim();
  if (!value) return 0;
  if (/^[0-9]+(?:[.][0-9]+)?$/.test(value)) return Math.min(43_200_000, Math.max(0, Math.ceil(Number(value) * 1000)));
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? Math.min(43_200_000, Math.max(0, parsed - nowMs)) : 0;
}

function decodeBase64(value) {
  const input = String(value || '').trim();
  if (!/^[A-Za-z0-9+/]{43}=$/.test(input)) throw new Error('Webhook encryption key must be canonical base64 for 32 bytes.');
  const binary = atob(input);
  if (binary.length !== 32 || btoa(binary) !== input) throw new Error('Webhook encryption key must be canonical base64 for 32 bytes.');
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function base64Url(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function fromBase64Url(value) {
  const input = String(value || '');
  if (!/^[A-Za-z0-9_-]+$/.test(input)) throw new Error('Encrypted webhook secret is malformed.');
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - input.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function importAesKey(encodedKey, cryptoImpl) {
  const raw = decodeBase64(encodedKey);
  return cryptoImpl.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function sha256Hex(value, cryptoImpl = globalThis.crypto) {
  const digest = await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function encryptWebhookSecret(secret, encodedKey, cryptoImpl = globalThis.crypto) {
  if (typeof secret !== 'string' || secret.length < 32 || secret.length > 256) throw new Error('Webhook signing secret is invalid.');
  const key = await importAesKey(encodedKey, cryptoImpl);
  const iv = cryptoImpl.getRandomValues(new Uint8Array(12));
  const ciphertext = await cryptoImpl.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(secret));
  return {
    ciphertext: base64Url(new Uint8Array(ciphertext)),
    iv: base64Url(iv),
    fingerprint: await sha256Hex(secret, cryptoImpl),
    keyVersion: 1,
  };
}

export async function decryptWebhookSecret(ciphertext, iv, encodedKey, cryptoImpl = globalThis.crypto) {
  const key = await importAesKey(encodedKey, cryptoImpl);
  const clear = await cryptoImpl.subtle.decrypt({
    name: 'AES-GCM',
    iv: fromBase64Url(iv),
  }, key, fromBase64Url(ciphertext));
  return new TextDecoder('utf-8', { fatal: true }).decode(clear);
}

export function parseWebhookAllowedHosts(value) {
  if (typeof value !== 'string') return null;
  const entries = value.split(',').map((item) => item.trim().toLowerCase());
  if (!entries.length || entries.length > 50 || entries.some((item) => !item)) return null;
  const hosts = new Set();
  for (const hostname of entries) {
    if (hostname.length > 253 || hostname.endsWith('.') || hostname.includes('*')) return null;
    if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(hostname)) return null;
    if (['.localhost', '.local', '.internal', '.test', '.invalid', '.example', '.onion', '.home', '.lan', '.arpa'].some((suffix) => hostname.endsWith(suffix))) return null;
    if (/(^|\.)example\.(com|net|org)$/.test(hostname) || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return null;
    let parsed;
    try { parsed = new URL('https://' + hostname); } catch { return null; }
    if (parsed.hostname !== hostname || parsed.port || parsed.pathname !== '/' || parsed.search || parsed.hash) return null;
    hosts.add(hostname);
  }
  return hosts.size ? hosts : null;
}

export function isSafeWebhookEndpoint(value, allowedHosts) {
  if (!(allowedHosts instanceof Set) || allowedHosts.size === 0) return false;
  let url;
  try { url = new URL(String(value || '').trim()); } catch { return false; }
  const hostname = url.hostname.toLowerCase();
  if (hostname.endsWith('.')) return false;
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return false;
  if (url.port && url.port !== '443') return false;
  if (!hostname || hostname === 'localhost' || hostname.includes(':') || !hostname.includes('.')) return false;
  if (['.localhost', '.local', '.internal', '.test', '.invalid', '.example', '.onion', '.home', '.lan', '.arpa'].some((suffix) => hostname.endsWith(suffix))) return false;
  if (/(^|\.)example\.(com|net|org)$/.test(hostname) || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return false;
  return allowedHosts.has(hostname);
}

export async function signWebhookPayload(secret, timestamp, deliveryId, body, cryptoImpl = globalThis.crypto) {
  const key = await cryptoImpl.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const message = new TextEncoder().encode(String(timestamp) + '.' + deliveryId + '.' + body);
  const signature = await cryptoImpl.subtle.sign('HMAC', key, message);
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function webhookRetryDelayMs(attempt, random = Math.random) {
  const number = Math.max(1, Math.min(16, Number(attempt) || 1));
  const base = Math.min(12 * 60 * 60 * 1000, 30_000 * (2 ** (number - 1)));
  const jitter = Math.floor(base * 0.2 * Math.max(0, Math.min(1, Number(random()) || 0)));
  return Math.min(12 * 60 * 60 * 1000, base + jitter);
}

const WEBHOOK_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validClaimLease(row) {
  return row && typeof row === 'object'
    && WEBHOOK_UUID.test(String(row.delivery_id || row.id || ''))
    && WEBHOOK_UUID.test(String(row.claim_token || ''));
}

function validClaim(row) {
  const attempt = Number(row?.attempt_number ?? row?.attempt_count);
  return validClaimLease(row)
    && WEBHOOK_UUID.test(String(row.event_id || ''))
    && WEBHOOK_UUID.test(String(row.subscription_id || ''))
    && typeof row.endpoint_url === 'string' && row.endpoint_url.length > 0
    && typeof row.secret_ciphertext === 'string' && row.secret_ciphertext.length > 0
    && typeof row.secret_iv === 'string' && row.secret_iv.length > 0
    && typeof row.event_type === 'string' && row.event_type.length > 0
    && Number.isInteger(attempt) && attempt >= 1 && attempt <= 8
    && row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload);
}

/**
 * Bounded webhook delivery engine for an explicitly approved dispatcher. It
 * never logs request bodies, signing secrets, endpoint query strings or provider response bodies.
 */
export async function deliverDueWebhooks({
  repository,
  encryptionKey,
  fetchImpl,
  cryptoImpl = globalThis.crypto,
  now = () => Date.now(),
  random = Math.random,
  limit = 20,
  environment,
  allowedHosts,
} = {}) {
  if (!repository || typeof repository.claimDueWebhookDeliveries !== 'function'
    || typeof repository.completeWebhookDelivery !== 'function') {
    throw new TypeError('Webhook delivery repository is incomplete.');
  }
  decodeBase64(encryptionKey);
  if (!(allowedHosts instanceof Set) || allowedHosts.size === 0) throw new TypeError('Webhook destination allowlist is invalid.');
  if (!['production', 'preview'].includes(String(environment))) throw new TypeError('Webhook delivery environment is invalid.');
  if (typeof fetchImpl !== 'function') throw new TypeError('Webhook delivery requires an explicit egress fetch implementation.');
  const claimed = await repository.claimDueWebhookDeliveries(Math.max(1, Math.min(50, Number(limit) || 20)), environment);
  if (!Array.isArray(claimed)) throw new Error('Webhook delivery claim returned an invalid result.');
  const summary = { claimed: claimed.length, delivered: 0, retrying: 0, failed: 0, unconfirmed: 0 };
  for (const row of claimed) {
    if (!validClaim(row)) {
      if (validClaimLease(row)) {
        const completion = await repository.completeWebhookDelivery({
          deliveryId: String(row.delivery_id || row.id),
          claimToken: String(row.claim_token),
          httpStatus: null,
          errorCode: 'INVALID_CLAIM',
          durationMs: 0,
          retryable: false,
          nextAttemptAt: null,
        });
        if (completion?.completed === true && completion.status === 'failed') summary.failed += 1;
        else summary.unconfirmed += 1;
      } else {
        summary.unconfirmed += 1;
      }
      continue;
    }
    const deliveryId = String(row.delivery_id || row.id);
    const attempt = Number(row.attempt_number || row.attempt_count);
    const startedAt = now();
    let httpStatus = null;
    let errorCode = null;
    let retryable = false;
    let retryAfterMs = 0;
    let delivered = false;
    try {
      if (!isSafeWebhookEndpoint(row.endpoint_url, allowedHosts)) throw Object.assign(new Error('Invalid webhook destination.'), { code: 'INVALID_ENDPOINT', retryable: false });
      const body = JSON.stringify({
        id: row.event_id,
        type: row.event_type,
        created_at: row.event_created_at || new Date(startedAt).toISOString(),
        data: row.payload,
      });
      if (new TextEncoder().encode(body).byteLength > 262_144) throw Object.assign(new Error('Webhook payload exceeds the delivery limit.'), { code: 'PAYLOAD_TOO_LARGE', retryable: false });
      const secret = await decryptWebhookSecret(row.secret_ciphertext, row.secret_iv, encryptionKey, cryptoImpl);
      const timestamp = String(Math.floor(startedAt / 1000));
      const signature = await signWebhookPayload(secret, timestamp, deliveryId, body, cryptoImpl);
      const response = await fetchImpl(row.endpoint_url, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'RecruitOS-Webhooks/1.0',
          'X-RecruitOS-Event-Id': row.event_id,
          'X-RecruitOS-Delivery-Id': deliveryId,
          'X-RecruitOS-Delivered-At': timestamp,
          'X-RecruitOS-Attempt': String(attempt),
          'X-RecruitOS-Signature': 't=' + timestamp + ',v1=' + signature,
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      httpStatus = Number(response.status) || null;
      retryAfterMs = retryAfterDelayMs(response, now());
      try { await response.body?.cancel(); } catch {}
      delivered = response.status >= 200 && response.status < 300;
      retryable = !delivered && (response.status === 408 || response.status === 425 || response.status === 429 || response.status >= 500);
      if (!delivered) errorCode = 'HTTP_' + (httpStatus || 0);
    } catch (error) {
      if (['INVALID_ENDPOINT', 'PAYLOAD_TOO_LARGE'].includes(error?.code)) {
        errorCode = error.code;
        retryable = false;
      } else if (error?.name === 'OperationError' || error?.name === 'DataError') {
        errorCode = 'SIGNING_SECRET_DECRYPTION_FAILED';
        retryable = false;
      } else {
        errorCode = 'DELIVERY_NETWORK_ERROR';
        retryable = true;
      }
    }
    const durationMs = Math.max(0, Math.min(120_000, now() - startedAt));
    const retryDelay = Math.max(webhookRetryDelayMs(attempt, random), retryAfterMs);
    const nextAttemptAt = !delivered && retryable && attempt < 8
      ? new Date(now() + retryDelay).toISOString()
      : null;
    const completion = await repository.completeWebhookDelivery({
      deliveryId,
      claimToken: row.claim_token,
      httpStatus,
      errorCode,
      durationMs,
      retryable: Boolean(retryable),
      nextAttemptAt,
    });
    if (completion?.completed !== true) {
      summary.unconfirmed += 1;
    } else if (completion.status === 'delivered') {
      summary.delivered += 1;
    } else if (completion.status === 'retrying') {
      summary.retrying += 1;
    } else if (completion.status === 'failed') {
      summary.failed += 1;
    } else {
      summary.unconfirmed += 1;
    }
  }
  return summary;
}
