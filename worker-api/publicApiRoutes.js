import { readJsonObject } from './readJsonBody.js';
import { resolveWorkspaceEntitlements, isModuleEnabled } from '../server/entitlementService.js';
import { encryptWebhookSecret, isSafeWebhookEndpoint, parseWebhookAllowedHosts } from './webhookDelivery.js';
import { normalizeTenantId } from './requestTenant.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RESOURCE_DEFINITIONS = Object.freeze({
  clients: {
    module: 'Leads & CRM', scope: 'clients:read', store: 'clients',
    fields: ['id', 'clientCode', 'companyName', 'name', 'industry', 'companySize', 'status', 'pipelineStage', 'ownerId', 'source', 'createdAt', 'updatedAt'],
  },
  requirements: {
    module: 'Requirements', scope: 'requirements:read', store: 'requirements',
    fields: ['id', 'requirementCode', 'code', 'title', 'clientId', 'agreementId', 'status', 'priority', 'openings', 'location', 'minExperience', 'maxExperience', 'minSalary', 'maxSalary', 'skills', 'assignedRecruiterId', 'accountManagerId', 'createdAt', 'updatedAt'],
  },
  candidates: {
    module: 'Candidates', scope: 'candidates:read', store: 'candidates',
    fields: ['id', 'candidateCode', 'code', 'status', 'skills', 'experience', 'consentStatus', 'consentDate', 'recruiterId', 'vendorId', 'needsReview', 'createdAt', 'updatedAt'],
    piiFields: ['name', 'email', 'phone', 'mobile', 'alternatePhone'],
  },
  submissions: {
    module: 'Candidates', scope: 'submissions:read', store: 'submissions',
    fields: ['id', 'submissionId', 'candidateId', 'requirementId', 'requirementCode', 'clientId', 'recruiterId', 'vendorId', 'source', 'stage', 'status', 'submittedAt', 'updatedAt'],
    piiFields: ['candidateName'],
  },
  interviews: {
    module: 'Interviews', scope: 'interviews:read', store: 'interviews',
    fields: ['id', 'candidateId', 'requirementId', 'submissionId', 'round', 'scheduledAt', 'date', 'time', 'timeZone', 'interviewer', 'status', 'outcome', 'feedbackStatus', 'createdAt', 'updatedAt'],
  },
  placements: {
    module: 'Placements', scope: 'placements:read', store: 'Placements',
    fields: ['id', 'placementCode', 'candidateId', 'requirementId', 'clientId', 'recruiterId', 'vendorId', 'status', 'offeredCtc', 'joiningDate', 'placementFee', 'currency', 'guaranteeEndDate', 'createdAt', 'updatedAt'],
  },
  invoices: {
    module: 'Invoices', scope: 'invoices:read', store: 'Invoices',
    fields: ['id', 'invoiceNumber', 'clientId', 'agreementId', 'issueDate', 'dueDate', 'currency', 'subtotal', 'tax', 'tds', 'total', 'balance', 'status', 'createdAt', 'updatedAt'],
  },
  collections: {
    module: 'Collections', scope: 'collections:read', store: 'Collections',
    fields: ['id', 'invoiceId', 'clientId', 'reference', 'amount', 'currency', 'method', 'status', 'receivedAt', 'collectionOwnerId', 'nextFollowUpAt', 'createdAt', 'updatedAt'],
  },
  agreements: {
    module: 'Agreements', scope: 'agreements:read', store: 'Agreements',
    fields: ['id', 'agreementCode', 'clientId', 'name', 'type', 'status', 'effectiveDate', 'expiryDate', 'currency', 'feeModel', 'feePercent', 'fixedFee', 'paymentTerms', 'replacementDays', 'currentVersion', 'createdAt', 'updatedAt'],
  },
  recruiters: {
    module: 'Recruiters', scope: 'recruiters:read', store: 'Recruiters',
    fields: ['id', 'recruiterCode', 'name', 'status', 'specialties', 'target', 'createdAt', 'updatedAt'],
  },
  vendors: {
    module: 'Vendors', scope: 'vendors:read', store: 'Vendors',
    fields: ['id', 'vendorCode', 'companyName', 'name', 'status', 'specialty', 'commissionPercent', 'createdAt', 'updatedAt'],
  },
});

export const PUBLIC_API_SCOPES = Object.freeze([
  'clients:read', 'requirements:read', 'candidates:read', 'candidates:pii:read',
  'submissions:read', 'interviews:read', 'placements:read', 'invoices:read',
  'collections:read', 'agreements:read', 'recruiters:read', 'vendors:read',
]);

export const WEBHOOK_EVENT_REGISTRY = Object.freeze([
  { type: 'client.created', description: 'A client record was created.' },
  { type: 'client.updated', description: 'A client record was updated.' },
  { type: 'agreement.created', description: 'A client agreement was created.' },
  { type: 'agreement.updated', description: 'A client agreement was updated.' },
  { type: 'agreement.status_changed', description: 'A client agreement status changed.' },
  { type: 'requirement.created', description: 'A job requirement was created.' },
  { type: 'requirement.updated', description: 'A job requirement was updated.' },
  { type: 'candidate.created', description: 'A candidate profile was created.' },
  { type: 'candidate.updated', description: 'A candidate profile was updated.' },
  { type: 'candidate.consent_withdrawn', description: 'Candidate consent was withdrawn.' },
  { type: 'submission.created', description: 'A candidate submission was created.' },
  { type: 'submission.stage_changed', description: 'A submission pipeline stage changed.' },
  { type: 'interview.scheduled', description: 'An interview was scheduled.' },
  { type: 'interview.updated', description: 'An interview was updated or rescheduled.' },
  { type: 'interview.completed', description: 'An interview outcome was recorded.' },
  { type: 'placement.created', description: 'A placement was created.' },
  { type: 'placement.updated', description: 'A placement was updated.' },
  { type: 'placement.joined', description: 'A candidate joining was confirmed.' },
  { type: 'invoice.created', description: 'An invoice was created.' },
  { type: 'invoice.updated', description: 'An invoice was updated.' },
  { type: 'invoice.status_changed', description: 'An invoice status changed.' },
  { type: 'collection.received', description: 'A payment or collection was recorded.' },
  { type: 'recruiter.updated', description: 'A recruiter profile or attribution changed.' },
  { type: 'vendor.updated', description: 'A vendor profile or attribution changed.' },
  { type: 'test.ping', description: 'A test delivery requested by the workspace owner.' },
]);

const SCOPE_TO_MODULE = Object.freeze({
  'clients:read': 'Leads & CRM',
  'requirements:read': 'Requirements',
  'candidates:read': 'Candidates',
  'candidates:pii:read': 'Candidates',
  'submissions:read': 'Candidates',
  'interviews:read': 'Interviews',
  'placements:read': 'Placements',
  'invoices:read': 'Invoices',
  'collections:read': 'Collections',
  'agreements:read': 'Agreements',
  'recruiters:read': 'Recruiters',
  'vendors:read': 'Vendors',
});

function json(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  });
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

function base64Url(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function sha256Hex(value, cryptoImpl) {
  const digest = await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function makeSecret(cryptoImpl) {
  return base64Url(cryptoImpl.getRandomValues(new Uint8Array(32)));
}

function apiToken(keyId, secret, credentialType = 'api_key', environment = 'production') {
  const prefix = credentialType === 'oauth_access_token' ? 'oauth' : (environment === 'preview' ? 'test' : 'live');
  return 'ros_' + prefix + '_' + keyId + '_' + secret;
}

function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

async function ownerContext(request, { sessions, stores, repository, tenantId, now }) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  try {
    const session = await sessions.get(token);
    if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return { response: json({ error: 'Sign in required.' }, 401) };
    const [users, roles] = await Promise.all([stores.readStore('users'), stores.readStore('roles')]);
    if (!Array.isArray(users) || !Array.isArray(roles)) return { response: json({ error: 'Workspace identity configuration is unavailable.' }, 503) };
    const actor = users.find((user) => user?.id === session.userId && user.active === true);
    if (!actor) return { response: json({ error: 'Sign in required.' }, 401) };
    if (actor.isOwner !== true) return { response: json({ error: 'Only the workspace owner can manage integrations.' }, 403) };
    const activeOwner = await repository.assertIntegrationOwner({ tenantId, actorId: actor.id });
    if (activeOwner !== true) return { response: json({ error: 'An active workspace owner membership is required.' }, 403) };
    return { actor, roles };
  } catch {
    return { response: json({ error: 'Workspace owner authorization could not be verified.' }, 503) };
  }
}

async function handleIntegrationRoleList(request, context) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' });
  const owner = await ownerContext(request, context);
  if (owner.response) return owner.response;
  const roles = owner.roles.filter((role) => role && typeof role.id === 'string' && role.active !== false)
    .map((role) => ({
      id: role.id,
      name: String(role.name || role.label || role.id).slice(0, 80),
      modules: Array.isArray(role.modules) ? role.modules.filter((module) => typeof module === 'string').slice(0, 30) : [],
      canEdit: role.canEdit === true,
      canManageTeam: role.canManageTeam === true,
      active: role.active !== false,
    }));
  return json({ roles });
}

function validateScopes(scopes, roles, roleId) {
  if (!Array.isArray(scopes) || !scopes.length || scopes.length > 20) return 'Choose one or more supported read scopes.';
  const unique = [...new Set(scopes)];
  if (unique.length !== scopes.length || unique.some((scope) => !PUBLIC_API_SCOPES.includes(scope))) return 'One or more API scopes are unsupported.';
  if (unique.includes('candidates:pii:read') && !unique.includes('candidates:read')) return 'Candidate PII scope also requires candidates:read.';
  const role = roles.find((item) => item?.id === roleId && item.active !== false);
  if (!role || !Array.isArray(role.modules)) return 'Choose an active workspace role.';
  if (unique.some((scope) => !role.modules.includes(SCOPE_TO_MODULE[scope]))) return 'The selected role does not include every requested API module.';
  return null;
}

function validateExpiry(value, now) {
  if (value === null || value === undefined || value === '') return null;
  const expiry = Date.parse(value);
  if (!Number.isFinite(expiry) || expiry <= now || expiry > now + 365 * 24 * 60 * 60 * 1000) return false;
  return new Date(expiry).toISOString();
}

function parseApiCredential(request) {
  const authorization = request.headers.get('authorization') || '';
  const match = authorization.match(/^Bearer ros_(live|test|oauth)_([0-9a-f-]{36})_([A-Za-z0-9_-]{43})$/i);
  if (!match || !UUID.test(match[2])) return null;
  return {
    keyId: match[2].toLowerCase(),
    secret: match[3],
    credentialType: match[1] === 'oauth' ? 'oauth_access_token' : 'api_key',
    environmentTag: match[1] === 'test' ? 'preview' : match[1] === 'live' ? 'production' : null,
  };
}

function resourceRows(workspace, definition) {
  if (definition.store === 'clients' || definition.store === 'requirements'
    || definition.store === 'candidates' || definition.store === 'interviews') {
    return Array.isArray(workspace?.[definition.store]) ? workspace[definition.store] : [];
  }
  if (definition.store === 'submissions') {
    if (Array.isArray(workspace?.submissions)) return workspace.submissions;
    return (Array.isArray(workspace?.candidates) ? workspace.candidates : []).flatMap((candidate) => (
      (Array.isArray(candidate?.submissions) ? candidate.submissions : []).map((submission) => ({
        ...submission,
        candidateId: submission.candidateId || candidate.id,
        candidateName: submission.candidateName || candidate.name,
      }))
    ));
  }
  return Array.isArray(workspace?.workspaceData?.[definition.store]) ? workspace.workspaceData[definition.store] : [];
}

function projectRecord(row, definition, allowPii) {
  const fields = allowPii && definition.piiFields ? [...definition.fields, ...definition.piiFields] : definition.fields;
  return Object.fromEntries(fields.filter((field) => Object.prototype.hasOwnProperty.call(row || {}, field)).map((field) => [field, row[field]]));
}

function parseListQuery(url) {
  const allowed = new Set(['q', 'page', 'per_page', 'status', 'client_id', 'requirement_id']);
  for (const key of url.searchParams.keys()) if (!allowed.has(key)) return { error: 'Unsupported query parameter: ' + key };
  for (const key of allowed) {
    if (url.searchParams.getAll(key).length > 1) {
      return { error: 'Query parameter must be provided only once: ' + key };
    }
  }
  const pageRaw = url.searchParams.get('page') || '1';
  const sizeRaw = url.searchParams.get('per_page') || '25';
  if (!/^[1-9]\d{0,5}$/.test(pageRaw) || !/^(?:[1-9]|[1-9]\d|100)$/.test(sizeRaw)) return { error: 'Pagination values are invalid.' };
  const page = Number(pageRaw);
  const perPage = Number(sizeRaw);
  const query = String(url.searchParams.get('q') || '').trim();
  const status = String(url.searchParams.get('status') || '').trim();
  const clientId = String(url.searchParams.get('client_id') || '').trim();
  const requirementId = String(url.searchParams.get('requirement_id') || '').trim();
  if (query.length > 120 || status.length > 64 || clientId.length > 128 || requirementId.length > 128) return { error: 'A filter exceeds its length limit.' };
  return { value: { page, perPage, query: query.toLowerCase(), status, clientId, requirementId } };
}

function matchesFilters(row, filters) {
  if (filters.status && String(row?.status || row?.stage || '').toLowerCase() !== filters.status.toLowerCase()) return false;
  if (filters.clientId && String(row?.clientId || '') !== filters.clientId) return false;
  if (filters.requirementId && String(row?.requirementId || '') !== filters.requirementId) return false;
  if (filters.query) {
    const haystack = ['id', 'code', 'clientCode', 'candidateCode', 'requirementCode', 'invoiceNumber', 'agreementCode', 'name', 'title', 'companyName', 'candidateName']
      .map((key) => String(row?.[key] || '')).join(' ').toLowerCase();
    if (!haystack.includes(filters.query)) return false;
  }
  return true;
}

function errorResponse(code, message, status, requestId, headers = {}) {
  return json({ error: { code, message }, request_id: requestId }, status, headers);
}

async function handleVersionedApi(request, { repository, createStoresForTenant, env, runtimeTenantId, isPreview, cryptoImpl, now }) {
  const requestId = cryptoImpl.randomUUID();
  const url = new URL(request.url);
  const tenantSelectorParams = ['tenant_id', 'tenantId', 'agency_id', 'agencyId', 'workspace_id', 'workspaceId'];
  if (request.headers.has('x-recruitos-tenant-id') || request.headers.has('x-tenant-id') || tenantSelectorParams.some((key) => url.searchParams.has(key))) {
    return errorResponse('PUBLIC_API_TENANT_SELECTOR_NOT_ALLOWED', 'Public API tenant identity is resolved only from the verified bearer credential.', 400, requestId);
  }
  if (request.method !== 'GET') return errorResponse('METHOD_NOT_ALLOWED', 'Only GET is currently supported by the public v1 data API.', 405, requestId, { Allow: 'GET' });
  const credential = parseApiCredential(request);
  if (!credential) return errorResponse('UNAUTHORIZED', 'Provide a valid RecruitOS Bearer API credential.', 401, requestId, { 'WWW-Authenticate': 'Bearer realm="RecruitOS API"' });
  if (credential.environmentTag && credential.environmentTag !== (isPreview ? 'preview' : 'production')) return errorResponse('TENANT_ENVIRONMENT_MISMATCH', 'Credential environment does not match this API endpoint.', 403, requestId);
  let authenticated;
  try {
    authenticated = await repository.authenticateCredential({
      keyId: credential.keyId,
      secretHash: await sha256Hex(credential.secret, cryptoImpl),
      credentialType: credential.credentialType,
      environment: isPreview ? 'preview' : 'production',
    });
  } catch {
    return errorResponse('AUTHENTICATION_UNAVAILABLE', 'API authentication is temporarily unavailable.', 503, requestId);
  }
  if (!authenticated || typeof authenticated !== 'object' || !UUID.test(String(authenticated.tenant_id || ''))
    || String(authenticated.key_id || '').toLowerCase() !== credential.keyId
    || authenticated.environment !== (isPreview ? 'preview' : 'production')
    || !Array.isArray(authenticated.scopes)) {
    return errorResponse('UNAUTHORIZED', 'The API credential is invalid, expired, or revoked.', 401, requestId, { 'WWW-Authenticate': 'Bearer realm="RecruitOS API"' });
  }
  const tenantId = String(authenticated.tenant_id).toLowerCase();
  if (isPreview && tenantId !== String(runtimeTenantId || '').toLowerCase()) {
    return errorResponse('TENANT_ENVIRONMENT_MISMATCH', 'This Preview endpoint accepts only credentials issued for its isolated Preview tenant.', 403, requestId);
  }
  const previewTenantId = normalizeTenantId(env?.RECRUITOS_PREVIEW_TENANT_ID);
  if (!isPreview && previewTenantId && tenantId === previewTenantId) {
    return errorResponse('TENANT_ENVIRONMENT_MISMATCH', 'Production API credentials cannot access the isolated Preview tenant.', 403, requestId);
  }
  let rate;
  try {
    rate = await repository.consumeRateLimit({
      tenantId,
      keyId: credential.keyId,
      limit: Number(authenticated.rate_limit_per_minute) || 60,
    });
  } catch {
    return errorResponse('RATE_LIMIT_UNAVAILABLE', 'API rate limiting could not be verified.', 503, requestId);
  }
  const rateHeaders = {
    'X-RateLimit-Limit': String(Number(authenticated.rate_limit_per_minute) || 60),
    'X-RateLimit-Remaining': String(Math.max(0, Number(rate?.remaining) || 0)),
    ...(rate?.reset_at ? { 'X-RateLimit-Reset': String(Math.floor(Date.parse(rate.reset_at) / 1000)) } : {}),
    'X-Request-Id': requestId,
  };
  if (rate?.allowed !== true) {
    const retryAfter = Math.max(1, Math.min(60, Number(rate?.retry_after_seconds) || 60));
    return errorResponse('RATE_LIMITED', 'API request limit reached. Retry after the indicated interval.', 429, requestId, { ...rateHeaders, 'Retry-After': String(retryAfter) });
  }

  if (url.pathname === '/api/v1' || url.pathname === '/api/v1/') {
    try {
      const rootStores = createStoresForTenant(tenantId);
      const [rootRoles, rootSettings] = await Promise.all([rootStores.readStore('roles'), rootStores.readStore('settings')]);
      const rootRole = Array.isArray(rootRoles) ? rootRoles.find((item) => item?.id === authenticated.role_id && item.active !== false) : null;
      if (!rootRole || !Array.isArray(rootRole.modules)) return errorResponse('ROLE_FORBIDDEN', 'The API credential role is unavailable.', 403, requestId, rateHeaders);
      const rootPlan = resolveWorkspaceEntitlements(rootSettings || {}, new Date(now()));
      const enforcePlan = rootSettings?.billing?.enforcementEnabled === true;
      const visible = Object.entries(RESOURCE_DEFINITIONS)
        .filter(([, definition]) => authenticated.scopes.includes(definition.scope)
          && rootRole.modules.includes(definition.module)
          && (!enforcePlan || isModuleEnabled(rootPlan.entitlements, definition.module)))
        .map(([name]) => name);
      return json({ version: 'v1', resources: visible, request_id: requestId }, 200, rateHeaders);
    } catch {
      return errorResponse('TENANT_DATA_UNAVAILABLE', 'Tenant role configuration could not be loaded.', 503, requestId, rateHeaders);
    }
  }
  const match = url.pathname.match(/^\/api\/v1\/([a-z-]+)(?:\/([^/]+))?$/);
  if (!match || !RESOURCE_DEFINITIONS[match[1]]) return errorResponse('NOT_FOUND', 'Public API resource was not found.', 404, requestId, rateHeaders);
  const resource = match[1];
  const definition = RESOURCE_DEFINITIONS[resource];
  if (!authenticated.scopes.includes(definition.scope)) return errorResponse('INSUFFICIENT_SCOPE', 'The API credential does not include ' + definition.scope + '.', 403, requestId, rateHeaders);

  let detailId = null;
  if (match[2]) {
    if ([...url.searchParams.keys()].length > 0) {
      return errorResponse('INVALID_QUERY', 'Detail endpoints do not accept query parameters.', 400, requestId, rateHeaders);
    }
    try { detailId = decodeURIComponent(match[2]); } catch {
      return errorResponse('INVALID_ID', 'Resource ID is invalid.', 400, requestId, rateHeaders);
    }
    if (detailId.length > 256 || /[\\/\u0000-\u001f\u007f]/.test(detailId)) {
      return errorResponse('INVALID_ID', 'Resource ID must be a single path segment of at most 256 characters.', 400, requestId, rateHeaders);
    }
  }

  // Validate list filters before creating a tenant store or reading any tenant data.
  // Candidate/submission text search may match identifying fields in normalized
  // indexes, so it requires the explicit PII scope even when the response omits PII.
  const parsed = detailId === null ? parseListQuery(url) : null;
  if (parsed?.error) return errorResponse('INVALID_QUERY', parsed.error, 400, requestId, rateHeaders);
  const allowPii = ['candidates', 'submissions'].includes(resource) && authenticated.scopes.includes('candidates:pii:read');
  if (detailId === null && ['candidates', 'submissions'].includes(resource)
    && parsed.value.query && !allowPii) {
    return errorResponse('INSUFFICIENT_SCOPE', 'Candidate and submission text search requires candidates:pii:read.', 403, requestId, rateHeaders);
  }

  let stores;
  let roles;
  let workspace;
  let settings;
  try {
    stores = createStoresForTenant(tenantId);
    [roles, settings] = await Promise.all([
      stores.readStore('roles'),
      stores.readStore('settings'),
    ]);
  } catch {
    return errorResponse('TENANT_DATA_UNAVAILABLE', 'Tenant data could not be loaded.', 503, requestId, rateHeaders);
  }
  if (!Array.isArray(roles)) {
    return errorResponse('TENANT_DATA_UNAVAILABLE', 'Tenant workspace is not initialized for API access.', 503, requestId, rateHeaders);
  }
  const role = roles.find((item) => item?.id === authenticated.role_id && item.active !== false);
  if (!role || !Array.isArray(role.modules) || !role.modules.includes(definition.module)) {
    return errorResponse('ROLE_FORBIDDEN', 'The API credential role does not permit this module.', 403, requestId, rateHeaders);
  }
  const plan = resolveWorkspaceEntitlements(settings || {}, new Date(now()));
  if (settings?.billing?.enforcementEnabled === true && !isModuleEnabled(plan.entitlements, definition.module)) {
    return errorResponse('PLAN_RESTRICTED', 'This module is not available on the tenant plan.', 403, requestId, rateHeaders);
  }

  try { workspace = await stores.readStore('workspace'); }
  catch {
    return errorResponse('TENANT_DATA_UNAVAILABLE', 'Tenant resource data could not be loaded.', 503, requestId, rateHeaders);
  }
  if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace)) {
    return errorResponse('TENANT_DATA_UNAVAILABLE', 'Tenant workspace is not initialized for API access.', 503, requestId, rateHeaders);
  }
  const allRows = resourceRows(workspace, definition);
  const projected = allRows.map((row) => projectRecord(row, definition, allowPii));
  if (detailId !== null) {
    const record = projected.find((row) => String(row.id || row.submissionId || '') === detailId);
    if (!record) return errorResponse('NOT_FOUND', 'Resource was not found.', 404, requestId, rateHeaders);
    return json({ version: 'v1', data: record, request_id: requestId }, 200, rateHeaders);
  }
  const filtered = projected.filter((row) => matchesFilters(row, parsed.value));
  const offset = (parsed.value.page - 1) * parsed.value.perPage;
  if (!Number.isSafeInteger(offset) || offset > 500_000) return errorResponse('INVALID_QUERY', 'Requested page exceeds the supported range.', 400, requestId, rateHeaders);
  const data = filtered.slice(offset, offset + parsed.value.perPage);
  return json({
    version: 'v1',
    data,
    pagination: {
      page: parsed.value.page,
      per_page: parsed.value.perPage,
      total: filtered.length,
      total_pages: Math.ceil(filtered.length / parsed.value.perPage),
    },
    request_id: requestId,
  }, 200, rateHeaders);
}


function oauthError(error, description, status, headers = {}) {
  return json({ error, error_description: description }, status, { 'Pragma': 'no-cache', ...headers });
}

function parseOAuthClientBasic(request) {
  const authorization = String(request.headers.get('authorization') || '');
  if (authorization.length > 256) return null;
  const match = authorization.match(/^Basic ([A-Za-z0-9+/]+={0,2})$/);
  if (!match) return null;
  let decoded;
  try { decoded = atob(match[1]); } catch { return null; }
  try { if (btoa(decoded) !== match[1]) return null; } catch { return null; }
  const separator = decoded.indexOf(':');
  if (separator < 1) return null;
  const clientId = decoded.slice(0, separator);
  const clientSecret = decoded.slice(separator + 1);
  if (!UUID.test(clientId) || !/^[A-Za-z0-9_-]{43}$/.test(clientSecret)) return null;
  return { clientId: clientId.toLowerCase(), clientSecret };
}

async function readUrlEncodedForm(request, maxBytes = 4096) {
  const contentType = String(request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/x-www-form-urlencoded') {
    try { await request.body?.cancel(); } catch { /* body may already be locked */ }
    return { error: 'Content-Type must be application/x-www-form-urlencoded.', status: 400 };
  }
  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null) {
    if (!/^\d+$/.test(declaredLength) || !Number.isSafeInteger(Number(declaredLength))) {
      try { await request.body?.cancel(); } catch { /* body may already be locked */ }
      return { error: 'Invalid Content-Length.', status: 400 };
    }
    if (Number(declaredLength) > maxBytes) {
      try { await request.body?.cancel(); } catch { /* body may already be locked */ }
      return { error: 'OAuth request is too large.', status: 413 };
    }
  }
  if (!request.body) return { value: new URLSearchParams() };
  let reader;
  try { reader = request.body.getReader(); } catch {
    return { error: 'OAuth request body could not be read.', status: 400 };
  }
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const chunks = [];
  let totalBytes = 0;
  let cancelled = false;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      if (!(part.value instanceof Uint8Array)) {
        try { await reader.cancel(); } catch { /* stream may already be closed */ }
        cancelled = true;
        return { error: 'OAuth request body could not be read.', status: 400 };
      }
      totalBytes += part.value.byteLength;
      if (totalBytes > maxBytes) {
        try { await reader.cancel(); } catch { /* stream may already be closed */ }
        cancelled = true;
        return { error: 'OAuth request is too large.', status: 413 };
      }
      chunks.push(decoder.decode(part.value, { stream: true }));
    }
    chunks.push(decoder.decode());
  } catch {
    if (!cancelled) {
      try { await reader.cancel(); } catch { /* stream may already be closed */ }
    }
    return { error: 'OAuth request body is invalid.', status: 400 };
  } finally {
    try { reader.releaseLock(); } catch { /* reader may already be released */ }
  }
  const params = new URLSearchParams(chunks.join(''));
  const seen = new Set();
  for (const [key] of params.entries()) {
    if (seen.has(key)) return { error: 'OAuth form parameters must not be repeated.', status: 400 };
    seen.add(key);
    if (!['grant_type', 'scope'].includes(key)) return { error: 'OAuth form contains an unsupported parameter.', status: 400 };
  }
  return { value: params };
}

async function handleOAuthTokenRequest(request, context) {
  if (request.method !== 'POST') return oauthError('invalid_request', 'Use POST for the OAuth token endpoint.', 405, { Allow: 'POST' });
  const url = new URL(request.url);
  if (url.search || request.headers.has('origin')) {
    return oauthError('invalid_request', 'The OAuth token endpoint does not accept query parameters or browser Origin headers.', 400);
  }
  const client = parseOAuthClientBasic(request);
  if (!client) {
    return oauthError('invalid_client', 'Client authentication failed.', 401, {
      'WWW-Authenticate': 'Basic realm="RecruitOS OAuth Token"',
    });
  }
  const parsed = await readUrlEncodedForm(request);
  if (parsed.error) return oauthError('invalid_request', parsed.error, parsed.status);
  const grantType = parsed.value.get('grant_type');
  if (!grantType) return oauthError('invalid_request', 'grant_type is required.', 400);
  if (grantType !== 'client_credentials') {
    return oauthError('unsupported_grant_type', 'Only the client_credentials grant is supported.', 400);
  }
  const scopeValue = parsed.value.get('scope');
  let scopes = null;
  if (scopeValue !== null) {
    if (scopeValue.length > 500 || /[\u0000-\u001f\u007f]/.test(scopeValue)) {
      return oauthError('invalid_scope', 'Requested scope is invalid.', 400);
    }
    scopes = scopeValue.trim().split(/\s+/).filter(Boolean);
    if (!scopes.length || scopes.length > 20 || new Set(scopes).size !== scopes.length
      || scopes.some((scope) => !PUBLIC_API_SCOPES.includes(scope))
      || (scopes.includes('candidates:pii:read') && !scopes.includes('candidates:read'))) {
      return oauthError('invalid_scope', 'Requested scope is unsupported or invalid.', 400);
    }
  }

  const { repository, cryptoImpl, now, isPreview } = context;
  const tokenId = cryptoImpl.randomUUID();
  const tokenSecret = makeSecret(cryptoImpl);
  let issued;
  try {
    issued = await repository.issueOAuthAccessToken({
      clientId: client.clientId,
      clientSecretHash: await sha256Hex(client.clientSecret, cryptoImpl),
      tokenId,
      tokenSecretHash: await sha256Hex(tokenSecret, cryptoImpl),
      scopes,
      environment: isPreview ? 'preview' : 'production',
      expiresAt: new Date(now() + 60 * 60 * 1000).toISOString(),
    });
  } catch {
    return oauthError('temporarily_unavailable', 'OAuth token issuance is temporarily unavailable.', 503);
  }
  if (issued?.error === 'invalid_scope') {
    return oauthError('invalid_scope', 'Requested scope exceeds the client credential scope.', 400);
  }
  if (issued?.error === 'rate_limited') {
    const retryAfter = Math.max(1, Math.min(60, Number(issued.retry_after_seconds) || 60));
    return oauthError('rate_limited', 'Client credential rate limit reached.', 429, {
      'Retry-After': String(retryAfter),
      'X-RateLimit-Limit': String(Number(issued.limit) || 60),
      'X-RateLimit-Remaining': String(Math.max(0, Number(issued.remaining) || 0)),
      ...(issued.reset_at && Number.isFinite(Date.parse(issued.reset_at))
        ? { 'X-RateLimit-Reset': String(Math.floor(Date.parse(issued.reset_at) / 1000)) } : {}),
    });
  }
  if (!issued || typeof issued !== 'object' || !Array.isArray(issued.scopes)) {
    return oauthError('invalid_client', 'Client authentication failed or the client is inactive.', 401, {
      'WWW-Authenticate': 'Basic realm="RecruitOS OAuth Token"',
    });
  }
  const expiresAt = Date.parse(issued.expires_at);
  const expiresInRaw = Math.floor((expiresAt - now()) / 1000);
  if (!Number.isFinite(expiresAt) || !Number.isInteger(expiresInRaw) || expiresInRaw < 1) {
    return oauthError('temporarily_unavailable', 'OAuth token expiry could not be verified.', 503);
  }
  // Clamp the advertised lifetime to one hour even if Worker and database clocks differ slightly.
  const expiresIn = Math.min(3600, expiresInRaw);
  const rateHeaders = {
    'Pragma': 'no-cache',
    'X-RateLimit-Limit': String(Number(issued.rate_limit_per_minute) || 60),
    'X-RateLimit-Remaining': String(Math.max(0, Number(issued.remaining) || 0)),
    ...(issued.reset_at && Number.isFinite(Date.parse(issued.reset_at))
      ? { 'X-RateLimit-Reset': String(Math.floor(Date.parse(issued.reset_at) / 1000)) } : {}),
  };
  return json({
    access_token: apiToken(tokenId, tokenSecret, 'oauth_access_token', isPreview ? 'preview' : 'production'),
    token_type: 'Bearer',
    expires_in: expiresIn,
    scope: issued.scopes.join(' '),
  }, 200, rateHeaders);
}

async function handleApiKeyManagement(request, context) {
  const { tenantId, sessions, stores, repository, cryptoImpl, now } = context;
  const url = new URL(request.url);
  const base = '/api/integrations/api-keys';
  if (url.pathname !== base && !url.pathname.startsWith(base + '/')) return null;
  const owner = await ownerContext(request, { sessions, stores, repository, tenantId, now });
  if (owner.response) return owner.response;
  const actor = owner.actor;
  if (request.method === 'GET' && url.pathname === base) {
    const result = await repository.listApiKeys({ tenantId, actorId: actor.id });
    return json({ keys: Array.isArray(result) ? result : result?.keys || [] });
  }
  if (!sameOrigin(request)) return json({ error: 'A same-origin request is required.' }, 403);
  if (request.method === 'POST' && url.pathname === base) {
    const parsed = await readJsonObject(request, 16_384);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const input = parsed.value;
    const name = String(input.name || '').trim();
    const roleId = String(input.roleId || '').trim();
    const scopes = input.scopes;
    const scopeError = validateScopes(scopes, owner.roles, roleId);
    const expiry = validateExpiry(input.expiresAt, now());
    const rateLimit = input.rateLimitPerMinute === undefined ? 60 : Number(input.rateLimitPerMinute);
    if (!name || name.length > 80 || scopeError || expiry === false || !Number.isInteger(rateLimit) || rateLimit < 1 || rateLimit > 600) {
      return json({ error: scopeError || 'API key name, expiry or rate limit is invalid.' }, 400);
    }
    const keyId = cryptoImpl.randomUUID();
    const secret = makeSecret(cryptoImpl);
    const token = apiToken(keyId, secret, 'api_key', context.isPreview ? 'preview' : 'production');
    const created = await repository.createApiKey({
      tenantId, actorId: actor.id, keyId, name, keyPrefix: token.slice(0, 20),
      secretHash: await sha256Hex(secret, cryptoImpl), scopes: [...new Set(scopes)],
      roleId, environment: context.isPreview ? 'preview' : 'production',
      rateLimitPerMinute: rateLimit, expiresAt: expiry,
    });
    return json({ key: created, token, warning: 'Copy this token now. It will not be shown again.' }, 201);
  }
  const rotate = url.pathname.match(/^\/api\/integrations\/api-keys\/([0-9a-f-]{36})\/rotate$/i);
  if (request.method === 'POST' && rotate && UUID.test(rotate[1])) {
    const keyId = cryptoImpl.randomUUID();
    const secret = makeSecret(cryptoImpl);
    const token = apiToken(keyId, secret, 'api_key', context.isPreview ? 'preview' : 'production');
    const rotated = await repository.rotateApiKey({
      tenantId, actorId: actor.id, oldKeyId: rotate[1].toLowerCase(),
      newKeyId: keyId, newKeyPrefix: token.slice(0, 20), newSecretHash: await sha256Hex(secret, cryptoImpl),
    });
    if (!rotated || rotated.revoked !== true) return json({ error: 'API key could not be rotated.' }, 409);
    return json({ key: rotated.key || rotated, token, warning: 'Copy this token now. It will not be shown again.' }, 201);
  }
  const revoke = url.pathname.match(/^\/api\/integrations\/api-keys\/([0-9a-f-]{36})$/i);
  if (request.method === 'DELETE' && revoke && UUID.test(revoke[1])) {
    const result = await repository.revokeApiKey({ tenantId, actorId: actor.id, keyId: revoke[1].toLowerCase() });
    return result?.revoked === true ? json({ ok: true }) : json({ error: 'API key was not found or is already revoked.' }, 404);
  }
  return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET, POST, DELETE' });
}

async function handleWebhookManagement(request, context) {
  const { tenantId, sessions, stores, repository, cryptoImpl, now, env, isPreview } = context;
  const url = new URL(request.url);
  const base = '/api/integrations/webhooks';
  if (url.pathname !== base && !url.pathname.startsWith(base + '/')) return null;
  const owner = await ownerContext(request, { sessions, stores, repository, tenantId, now });
  if (owner.response) return owner.response;
  const actor = owner.actor;
  if (request.method === 'GET' && url.pathname === base + '/events') return json({ events: WEBHOOK_EVENT_REGISTRY });
  if (request.method === 'GET' && url.pathname === base) {
    const result = await repository.listWebhookSubscriptions({ tenantId, actorId: actor.id });
    return json({ subscriptions: Array.isArray(result) ? result : result?.subscriptions || [] });
  }
  if (!sameOrigin(request)) return json({ error: 'A same-origin request is required.' }, 403);
  if (request.method === 'POST' && url.pathname === base) {
    const allowedHosts = parseWebhookAllowedHosts(env.RECRUITOS_WEBHOOK_ALLOWED_HOSTS);
    if (!allowedHosts) return json({ error: 'Webhook destination policy is not configured.' }, 503);
    const parsed = await readJsonObject(request, 16_384);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const input = parsed.value;
    const name = String(input.name || '').trim();
    const endpointUrl = String(input.url || '').trim();
    const events = input.events;
    if (!name || name.length > 80 || !isSafeWebhookEndpoint(endpointUrl, allowedHosts)
      || !Array.isArray(events) || !events.length || events.length > 20
      || new Set(events).size !== events.length
      || events.some((event) => !WEBHOOK_EVENT_REGISTRY.some((item) => item.type === event))) {
      return json({ error: 'Webhook name, HTTPS destination or event selection is invalid.' }, 400);
    }
    const secret = makeSecret(cryptoImpl);
    const encrypted = await encryptWebhookSecret(secret, env.RECRUITOS_WEBHOOK_ENCRYPTION_KEY, cryptoImpl);
    const subscription = await repository.createWebhookSubscription({
      tenantId, actorId: actor.id, subscriptionId: cryptoImpl.randomUUID(),
      environment: isPreview ? 'preview' : 'production', name,
      endpointUrl, eventTypes: events, secretCiphertext: encrypted.ciphertext,
      secretIv: encrypted.iv, secretFingerprint: encrypted.fingerprint, secretKeyVersion: encrypted.keyVersion,
    });
    return json({ subscription, signingSecret: secret, warning: 'Copy this signing secret now. It will not be shown again.' }, 201);
  }
  const rotate = url.pathname.match(/^\/api\/integrations\/webhooks\/([0-9a-f-]{36})\/rotate-secret$/i);
  if (request.method === 'POST' && rotate && UUID.test(rotate[1])) {
    const secret = makeSecret(cryptoImpl);
    const encrypted = await encryptWebhookSecret(secret, env.RECRUITOS_WEBHOOK_ENCRYPTION_KEY, cryptoImpl);
    const subscription = await repository.rotateWebhookSecret({
      tenantId, actorId: actor.id, subscriptionId: rotate[1].toLowerCase(),
      secretCiphertext: encrypted.ciphertext, secretIv: encrypted.iv,
      secretFingerprint: encrypted.fingerprint, secretKeyVersion: encrypted.keyVersion,
    });
    if (!subscription || subscription.rotated !== true) return json({ error: 'Webhook signing secret could not be rotated.' }, 409);
    return json({ subscription: subscription.subscription || subscription, signingSecret: secret, warning: 'Copy this signing secret now. It will not be shown again.' }, 201);
  }
  const testDelivery = url.pathname.match(/^\/api\/integrations\/webhooks\/([0-9a-f-]{36})\/test$/i);
  if (request.method === 'POST' && testDelivery && UUID.test(testDelivery[1])) {
    const eventId = cryptoImpl.randomUUID();
    const queued = await repository.enqueueWebhookEvent({
      tenantId, subscriptionId: testDelivery[1].toLowerCase(), eventId,
      eventType: 'test.ping', resourceType: 'webhook_subscription', resourceId: testDelivery[1].toLowerCase(),
      idempotencyKey: 'test:' + eventId,
      payload: { message: 'RecruitOS webhook test delivery.' },
    });
    return json({ ok: true, queued: Number(queued?.queued) || 0, event_id: eventId }, 202);
  }
  const deliveries = url.pathname.match(/^\/api\/integrations\/webhooks\/([0-9a-f-]{36})\/deliveries$/i);
  if (request.method === 'GET' && deliveries && UUID.test(deliveries[1])) {
    const result = await repository.listWebhookDeliveries({
      tenantId, actorId: actor.id, subscriptionId: deliveries[1].toLowerCase(), limit: 100,
    });
    return json({ deliveries: Array.isArray(result) ? result : result?.deliveries || [] });
  }
  const revoke = url.pathname.match(/^\/api\/integrations\/webhooks\/([0-9a-f-]{36})$/i);
  if (request.method === 'DELETE' && revoke && UUID.test(revoke[1])) {
    const result = await repository.revokeWebhookSubscription({ tenantId, actorId: actor.id, subscriptionId: revoke[1].toLowerCase() });
    return result?.revoked === true ? json({ ok: true }) : json({ error: 'Webhook subscription was not found or is already inactive.' }, 404);
  }
  return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET, POST, DELETE' });
}

/** Worker-native public REST API and owner-only integration management routes. */
export async function handlePublicApiRoute(request, context) {
  const url = new URL(request.url);
  if (url.pathname === '/api/integrations/oauth/token') return handleOAuthTokenRequest(request, context);
  if (url.pathname.startsWith('/api/v1')) {
    return handleVersionedApi(request, context);
  }
  if (url.pathname === '/api/integrations/roles') return handleIntegrationRoleList(request, context);
  if (url.pathname.startsWith('/api/integrations/api-keys')) return handleApiKeyManagement(request, context);
  if (url.pathname.startsWith('/api/integrations/webhooks')) return handleWebhookManagement(request, context);
  return null;
}
