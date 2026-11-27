import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (relative) => readFileSync(new URL(relative, import.meta.url), 'utf8');
const legacyApi = read('./index.js');
const worker = read('../worker.js');
const routeConfig = read('../worker-api/routeConfig.js');
const billingRead = read('../worker-api/billingReadRoutes.js');
const platformAdmin = read('../worker-api/platformAdminRoutes.js');
const workerWorkspace = read('../worker-api/workspaceRoutes.js');

const legacyEndpoints = [
  'GET /api/health',
  'GET /api/auth/setup-status', 'POST /api/auth/setup', 'POST /api/auth/login',
  'GET /api/auth/session', 'POST /api/auth/logout', 'GET /api/audit',
  'GET /api/platform-admin/status', 'GET /api/platform-admin/workspaces',
  'GET /api/platform-admin/workspaces/{tenantId}/controls',
  'PATCH /api/platform-admin/workspaces/{tenantId}/controls',
  'PATCH /api/platform-admin/workspaces/{tenantId}/plan',
  'PATCH /api/platform-admin/workspaces/{tenantId}/trial',
  'POST /api/platform-admin/workspaces/{tenantId}/credits',
  'GET /api/platform-admin/workspaces/{tenantId}/audit',
  'GET /api/platform-admin/workspaces/{tenantId}/details',
  'GET /api/roles', 'POST /api/roles', 'PATCH /api/roles/{roleId}', 'DELETE /api/roles/{roleId}',
  'GET /api/users', 'POST /api/users', 'PATCH /api/users/{userId}', 'DELETE /api/users/{userId}',
  'GET /api/backup', 'POST /api/backup/restore',
  'POST /api/billing/cashfree/webhook', 'GET /api/billing/subscription', 'POST /api/billing/subscription',
  'GET /api/billing/ai-ledger', 'POST /api/billing/ai-ledger', 'GET /api/billing/entitlements',
  'GET /api/settings', 'PUT /api/settings',
  'POST /api/ai/extract-resume', 'GET /api/ai/models', 'POST /api/ai/generate',
  'GET /api/workspace', 'PUT /api/workspace',
  'GET /api/documents', 'PUT /api/documents', 'POST /api/documents',
  'POST /api/documents/retention/review-required',
  'PATCH /api/documents/{documentId}/retention', 'DELETE /api/documents/{documentId}',
];

function section(source, start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, 'missing section start: ' + start);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(to, -1, 'missing section end: ' + end);
  return source.slice(from, to);
}

test('legacy API route inventory is explicit and contains 45 method/path pairs', () => {
  assert.equal(legacyEndpoints.length, 45);
  assert.equal(new Set(legacyEndpoints).size, legacyEndpoints.length);
  const markers = [
    "request.method === 'GET' && url.pathname === '/api/health'",
    "request.method === 'GET' && url.pathname === '/api/auth/setup-status'",
    "request.method === 'POST' && url.pathname === '/api/auth/setup'",
    "request.method === 'POST' && url.pathname === '/api/auth/login'",
    "request.method === 'GET' && url.pathname === '/api/auth/session'",
    "request.method === 'POST' && url.pathname === '/api/auth/logout'",
    "request.method === 'GET' && url.pathname === '/api/audit'",
    "request.method === 'GET' && url.pathname === '/api/platform-admin/status'",
    "request.method === 'GET' && url.pathname === '/api/platform-admin/workspaces'",
    'const controlsMatch = url.pathname.match(',
    "request.method === 'GET' && controlsMatch",
    "request.method === 'PATCH' && controlsMatch",
    'const planMatch = url.pathname.match(',
    "request.method === 'PATCH' && planMatch",
    'const trialMatch = url.pathname.match(',
    "request.method === 'PATCH' && trialMatch",
    'const creditsMatch = url.pathname.match(',
    "request.method === 'POST' && creditsMatch",
    'const auditMatch = url.pathname.match(',
    "request.method === 'GET' && auditMatch",
    'const detailMatch = url.pathname.match(',
    "request.method === 'GET' && detailMatch",
    "request.method === 'GET' && url.pathname === '/api/roles'",
    "request.method === 'POST' && url.pathname === '/api/roles'",
    "roleMatch && request.method === 'PATCH'",
    "roleMatch && request.method === 'DELETE'",
    "request.method === 'GET' && url.pathname === '/api/users'",
    "request.method === 'POST' && url.pathname === '/api/users'",
    "match && request.method === 'PATCH'",
    "match && request.method === 'DELETE'",
    "request.method === 'GET' && url.pathname === '/api/backup'",
    "request.method === 'POST' && url.pathname === '/api/backup/restore'",
    "request.method === 'POST' && url.pathname === '/api/billing/cashfree/webhook'",
    "url.pathname === '/api/billing/subscription'",
    "url.pathname === '/api/billing/ai-ledger'",
    "request.method === 'GET' && url.pathname === '/api/billing/entitlements'",
    "url.pathname === '/api/settings'",
    "request.method === 'POST' && url.pathname === '/api/ai/extract-resume'",
    "request.method === 'GET' && url.pathname === '/api/ai/models'",
    "request.method === 'POST' && url.pathname === '/api/ai/generate'",
    "url.pathname === '/api/workspace'",
    "url.pathname === '/api/documents' && request.method === 'GET'",
    "url.pathname === '/api/documents' && request.method === 'PUT'",
    "url.pathname === '/api/documents' && request.method === 'POST'",
    "url.pathname === '/api/documents/retention/review-required' && request.method === 'POST'",
    'const retentionRoute = url.pathname.match(',
    "retentionRoute && request.method === 'PATCH'",
    'const documentRoute = url.pathname.match(',
    "documentRoute && request.method === 'DELETE'",
  ];
  for (const marker of markers) {
    assert.ok(legacyApi.includes(marker), 'legacy route marker missing: ' + marker);
  }

  const subscription = section(
    legacyApi,
    "if (url.pathname === '/api/billing/subscription')",
    "if (url.pathname === '/api/billing/ai-ledger')",
  );
  assert.match(subscription, /request\.method === 'GET'/);
  assert.match(subscription, /request\.method === 'POST'/);

  const ledger = section(
    legacyApi,
    "if (url.pathname === '/api/billing/ai-ledger')",
    "if (request.method === 'GET' && url.pathname === '/api/billing/entitlements')",
  );
  assert.match(ledger, /request\.method === 'GET'/);
  assert.match(ledger, /request\.method === 'POST'/);

  const settings = section(
    legacyApi,
    "if (url.pathname === '/api/settings')",
    "if (url.pathname.startsWith('/api/ai/'))",
  );
  assert.match(settings, /request\.method === 'GET'/);
  assert.match(settings, /request\.method === 'PUT'/);

  const workspace = section(
    legacyApi,
    "if (url.pathname === '/api/workspace'",
    "if (request.method === 'POST' && url.pathname === '/api/auth/logout')",
  );
  assert.match(workspace, /request\.method === 'GET'/);
  assert.match(workspace, /request\.method === 'PUT'/);
});

test('current Worker dispatches only the documented native route modules', () => {
  for (const name of [
    'handleAuthSessionRoute', 'handleDocumentRoute', 'handleWorkspaceRoute',
    'handleTeamReadRoute', 'handleSettingsRoute', 'handleBillingReadRoute', 'handleBackupRoute',
    'handlePlatformAdminRoute',
  ]) assert.ok(worker.includes(name), 'Worker handler missing: ' + name);
  for (const flag of [
    'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED', 'RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED',
    'RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED', 'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED',
    'RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED', 'RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED',
  ]) assert.ok(worker.includes(flag), 'Worker feature gate missing: ' + flag);
});

test('platform admin is Worker-native read-only while Cashfree and AI generation remain unregistered', () => {
  for (const group of ["group: 'platform-admin'", "group: 'cashfree'", "group: 'ai-usage'"]) {
    assert.ok(routeConfig.includes(group), 'expected route descriptor missing: ' + group);
  }
  assert.ok(worker.includes('handlePlatformAdminRoute'), 'read-only platform-admin handler must be dispatched');
  assert.ok(platformAdmin.includes("url.pathname === '/api/platform-admin/status'"));
  assert.ok(platformAdmin.includes("url.pathname === '/api/platform-admin/workspaces'"));
  assert.equal((platformAdmin.match(/request\.method !== 'GET'/g) || []).length, 2);
  assert.ok(platformAdmin.includes("code: 'PLATFORM_ADMIN_ROUTE_NOT_IMPLEMENTED'"));
  for (const handler of ['handleCashfreeWebhookRoute', 'handleAiGenerationRoute']) {
    assert.equal(worker.includes(handler), false, 'unexpected uncoordinated Worker handler: ' + handler);
  }
  assert.equal(legacyApi.includes("'/api/ai/usage'"), false);
});

test('billing read remains unsafe for activation until durable subscription RPCs replace JSON writes', () => {
  assert.ok(worker.includes("env.RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED === 'true'"));
  assert.ok(billingRead.includes('let subscriptionQueue = Promise.resolve()'));
  assert.ok(billingRead.includes("stores.writeStore('settings'"));
  assert.ok(billingRead.includes('expireTrialIfNeeded'));
});

test('Render fallback remains protected until tenant, backup, parity and production gates pass', () => {
  assert.ok(worker.includes("const PRODUCTION_API_ORIGIN = 'https://recruitos-api.onrender.com'"));
  assert.ok(worker.includes('env.RECRUITOS_API_ORIGIN || PRODUCTION_API_ORIGIN'));
  assert.ok(worker.includes('fetch(upstreamRequest)'));
});

test('Agreement Registry is a view on the existing Worker workspace route', () => {
  assert.ok(legacyApi.includes("url.searchParams.get('view') === 'agreements'"));
  assert.ok(workerWorkspace.includes("url.searchParams.get('view') === 'agreements'"));
  assert.ok(workerWorkspace.includes('stores.listAgreementRegistry(parsed.value)'));
  assert.ok(worker.includes('handleWorkspaceRoute'));
});
