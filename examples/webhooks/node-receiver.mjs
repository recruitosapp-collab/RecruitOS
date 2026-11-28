import { createHmac, timingSafeEqual } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIGNATURE = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/;
const MAX_BODY_BYTES = 262_144;
const MAX_CLOCK_SKEW_SECONDS = 300;

export class RecruitOSWebhookVerificationError extends Error {
  constructor() {
    super('RecruitOS webhook verification failed.');
    this.name = 'RecruitOSWebhookVerificationError';
    this.code = 'RECRUITOS_WEBHOOK_VERIFICATION_FAILED';
  }
}

function fail() {
  throw new RecruitOSWebhookVerificationError();
}

function readHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  if (typeof headers.get === 'function') {
    const value = headers.get(name);
    return typeof value === 'string' ? value.trim() : '';
  }
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name);
  if (!key) return '';
  const value = headers[key];
  // Arrays represent duplicate Node HTTP header values; reject them rather
  // than allowing different intermediaries to interpret them differently.
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Verify a RecruitOS webhook using the exact raw request bytes.
 *
 * Pass the raw body captured before JSON middleware/parsing. The returned
 * event is untrusted application data even after its signature is verified.
 */
export function verifyRecruitOSWebhook({ rawBody, headers, secret, now = () => Date.now() } = {}) {
  if (!(Buffer.isBuffer(rawBody) || rawBody instanceof Uint8Array)) fail();
  const body = Buffer.from(rawBody);
  if (body.byteLength < 1 || body.byteLength > MAX_BODY_BYTES) fail();
  if (typeof secret !== 'string' || secret.length < 32 || secret.length > 256) fail();
  if (typeof now !== 'function') fail();

  const signatureHeader = readHeader(headers, 'x-recruitos-signature');
  const deliveredAt = readHeader(headers, 'x-recruitos-delivered-at');
  const eventId = readHeader(headers, 'x-recruitos-event-id');
  const deliveryId = readHeader(headers, 'x-recruitos-delivery-id');
  const attemptHeader = readHeader(headers, 'x-recruitos-attempt');
  const signature = SIGNATURE.exec(signatureHeader);
  if (!signature || !/^\d{1,12}$/.test(deliveredAt) || signature[1] !== deliveredAt
    || !UUID.test(eventId) || !UUID.test(deliveryId)
    || !/^[1-8]$/.test(attemptHeader)) fail();

  const timestamp = Number(signature[1]);
  const nowMs = Number(now());
  if (!Number.isSafeInteger(timestamp) || !Number.isFinite(nowMs)) fail();
  const nowSeconds = Math.floor(nowMs / 1000);
  if (Math.abs(nowSeconds - timestamp) > MAX_CLOCK_SKEW_SECONDS) fail();

  const expected = createHmac('sha256', secret)
    .update(Buffer.from(timestamp + '.' + deliveryId + '.', 'utf8'))
    .update(body)
    .digest();
  const received = Buffer.from(signature[2], 'hex');
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) fail();

  let event;
  try {
    event = JSON.parse(body.toString('utf8'));
  } catch {
    fail();
  }
  if (!event || typeof event !== 'object' || Array.isArray(event)
    || event.id !== eventId || typeof event.type !== 'string' || !event.type
    || typeof event.created_at !== 'string'
    || !event.data || typeof event.data !== 'object' || Array.isArray(event.data)) fail();

  return Object.freeze({
    event: Object.freeze(event),
    eventId,
    deliveryId,
    timestamp,
    attempt: Number(attemptHeader),
  });
}
