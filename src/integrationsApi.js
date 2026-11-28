export const API_SCOPE_DEFINITIONS = Object.freeze([
  { scope: 'clients:read', label: 'Clients', module: 'Leads & CRM' },
  { scope: 'requirements:read', label: 'Requirements', module: 'Requirements' },
  { scope: 'candidates:read', label: 'Candidate profiles', module: 'Candidates' },
  { scope: 'candidates:pii:read', label: 'Candidate contact details', module: 'Candidates', sensitive: true, requires: 'candidates:read' },
  { scope: 'submissions:read', label: 'Submissions & pipeline', module: 'Candidates' },
  { scope: 'interviews:read', label: 'Interviews', module: 'Interviews' },
  { scope: 'placements:read', label: 'Placements', module: 'Placements' },
  { scope: 'invoices:read', label: 'Invoices', module: 'Invoices' },
  { scope: 'collections:read', label: 'Collections', module: 'Collections' },
  { scope: 'agreements:read', label: 'Agreements', module: 'Agreements' },
  { scope: 'recruiters:read', label: 'Recruiters', module: 'Recruiters' },
  { scope: 'vendors:read', label: 'Vendors', module: 'Vendors' },
]);

const WEBHOOK_HOST_BLOCKLIST = ['.localhost', '.local', '.internal', '.test', '.invalid', '.example'];

export class IntegrationRequestError extends Error {
  constructor(message, status, code = '') {
    super(message);
    this.name = 'IntegrationRequestError';
    this.status = status;
    this.code = code;
  }
}

export function roleSupportsScope(role, scope) {
  const definition = API_SCOPE_DEFINITIONS.find((item) => item.scope === scope);
  return Boolean(role && definition && Array.isArray(role.modules) && role.modules.includes(definition.module));
}

export function validateApiKeyDraft(draft, now = Date.now()) {
  const name = String(draft?.name || '').trim();
  const roleId = String(draft?.roleId || '').trim();
  const scopes = Array.isArray(draft?.scopes) ? draft.scopes : [];
  const rateLimitPerMinute = Number(draft?.rateLimitPerMinute);
  if (!name || name.length > 80) return { error: 'Enter a key name between 1 and 80 characters.' };
  if (!roleId) return { error: 'Choose a workspace role.' };
  if (!scopes.length || scopes.length > 20 || new Set(scopes).size !== scopes.length
    || scopes.some((scope) => !API_SCOPE_DEFINITIONS.some((item) => item.scope === scope))) {
    return { error: 'Choose one or more unique supported read scopes.' };
  }
  if (scopes.includes('candidates:pii:read') && !scopes.includes('candidates:read')) {
    return { error: 'Candidate contact details also require candidates:read.' };
  }
  if (!Number.isInteger(rateLimitPerMinute) || rateLimitPerMinute < 1 || rateLimitPerMinute > 600) {
    return { error: 'Requests per minute must be a whole number from 1 to 600.' };
  }
  let expiry = null;
  if (draft?.expiresAt) {
    const expiryMs = Date.parse(draft.expiresAt);
    if (!Number.isFinite(expiryMs) || expiryMs <= now || expiryMs > now + 365 * 24 * 60 * 60 * 1000) {
      return { error: 'Expiry must be in the future and within 365 days.' };
    }
    expiry = new Date(expiryMs).toISOString();
  }
  return { value: { name, roleId, scopes: [...scopes], rateLimitPerMinute, expiresAt: expiry } };
}

export function validateWebhookDraft(draft) {
  const name = String(draft?.name || '').trim();
  const rawUrl = String(draft?.url || '').trim();
  const events = Array.isArray(draft?.events) ? draft.events : [];
  if (!name || name.length > 80) return { error: 'Enter a subscription name between 1 and 80 characters.' };
  if (!events.length || events.length > 20 || new Set(events).size !== events.length) {
    return { error: 'Choose between 1 and 20 unique webhook event types.' };
  }
  let url;
  try { url = new URL(rawUrl); } catch { return { error: 'Enter a valid HTTPS endpoint URL.' }; }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash
    || (url.port && url.port !== '443') || !hostname.includes('.') || hostname.includes(':')
    || hostname === 'localhost' || WEBHOOK_HOST_BLOCKLIST.some((suffix) => hostname.endsWith(suffix))
    || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) {
    return { error: 'Webhook destinations must be public HTTPS URLs on port 443 without credentials, query strings or fragments.' };
  }
  return { value: { name, url: url.toString(), events: [...events] } };
}

export async function integrationRequest(path, options = {}, fetchImpl = globalThis.fetch) {
  if (typeof path !== 'string' || !path.startsWith('/api/integrations/')) {
    throw new TypeError('Integration requests must use a same-origin management route.');
  }
  if (typeof fetchImpl !== 'function') throw new TypeError('Fetch is unavailable.');
  const method = String(options.method || 'GET').toUpperCase();
  if (!['GET', 'POST', 'DELETE'].includes(method)) throw new TypeError('Unsupported integration request method.');
  const headers = options.body === undefined ? {} : { 'Content-Type': 'application/json' };
  const response = await fetchImpl(path, {
    method,
    credentials: 'same-origin',
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = payload?.error;
    const message = typeof error === 'string' ? error : error?.message;
    throw new IntegrationRequestError(message || 'Integration management request failed (HTTP ' + response.status + ').', response.status, error?.code || '');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new IntegrationRequestError('Integration management returned an invalid response.', response.status);
  }
  return payload;
}
