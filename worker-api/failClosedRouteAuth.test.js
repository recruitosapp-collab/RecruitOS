import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAuthSessionRoute } from './authSessionRoutes.js';
import { handleBackupRoute } from './backupRoutes.js';
import { handleBillingReadRoute } from './billingReadRoutes.js';
import { handleDocumentRoute } from './documentRoutes.js';
import { handlePlatformAdminRoute } from './platformAdminRoutes.js';
import { handleSettingsRoute } from './settingsRoutes.js';
import { handleTeamReadRoute } from './teamReadRoutes.js';
import { handleWorkspaceRoute } from './workspaceRoutes.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const token = 'session-token-abcdefghijklmnopqrstuvwxyz';

function request(path, method = 'GET') {
  return new Request('https://recruitos.test' + path, {
    method,
    headers: { Cookie: 'recruitos_session=' + token },
  });
}

function missingUserStore() {
  return {
    async readStore(key) {
      assert.equal(key, 'users');
      return null;
    },
  };
}

function unusedSessions() {
  return {
    async get() { throw new Error('Session lookup must not run without a tenant user store.'); },
    async revoke() { throw new Error('Session revoke must not run before user-store validation.'); },
  };
}

const platformAdmin = {
  tenantId,
  async isActiveMembership() { throw new Error('Membership lookup must not run without users.'); },
  async isActiveAdmin() { throw new Error('Admin lookup must not run without users.'); },
};

test('team routes fail closed with 503 when the request tenant users store is missing', async () => {
  const response = await handleTeamReadRoute(request('/api/users'), {
    sessions: unusedSessions(), stores: missingUserStore(),
  });
  assert.equal(response?.status, 503);
  assert.equal((await response.json()).code, 'WORKER_AUTH_STORE_UNAVAILABLE');
});

test('settings route fails closed with 503 when the request tenant users store is missing', async () => {
  const response = await handleSettingsRoute(request('/api/settings'), {
    sessions: unusedSessions(), stores: missingUserStore(),
  });
  assert.equal(response?.status, 503);
  assert.equal((await response.json()).code, 'WORKER_AUTH_STORE_UNAVAILABLE');
});

test('workspace route fails closed with 503 when the request tenant users store is missing', async () => {
  const response = await handleWorkspaceRoute(request('/api/workspace'), {
    sessions: unusedSessions(), stores: missingUserStore(),
  });
  assert.equal(response?.status, 503);
  assert.equal((await response.json()).code, 'WORKER_AUTH_STORE_UNAVAILABLE');
});

test('document route fails closed with 503 when the request tenant users store is missing', async () => {
  const response = await handleDocumentRoute(request('/api/documents'), {
    sessions: unusedSessions(), stores: missingUserStore(), files: {},
  });
  assert.equal(response?.status, 503);
  assert.equal((await response.json()).code, 'WORKER_AUTH_STORE_UNAVAILABLE');
});

test('billing read route fails closed with 503 when the request tenant users store is missing', async () => {
  const response = await handleBillingReadRoute(request('/api/billing/entitlements'), {
    sessions: unusedSessions(), stores: missingUserStore(),
  });
  assert.equal(response?.status, 503);
  assert.equal((await response.json()).code, 'WORKER_AUTH_STORE_UNAVAILABLE');
});

test('backup route fails closed with its dedicated 503 when the request tenant users store is missing', async () => {
  const response = await handleBackupRoute(request('/api/backup'), {
    sessions: unusedSessions(),
    stores: missingUserStore(),
    files: {},
    tenantId,
    backupIntegrity: { async sign() { return 'signature'; }, async verify() { return true; } },
  });
  assert.equal(response?.status, 503);
  assert.equal((await response.json()).code, 'BACKUP_AUTH_STORE_UNAVAILABLE');
});

test('platform-admin route fails closed with 503 when the request tenant users store is missing', async () => {
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/status'), {
    sessions: unusedSessions(), stores: missingUserStore(), platformAdmin, currentTenantId: tenantId,
  });
  assert.equal(response?.status, 503);
  assert.equal((await response.json()).code, 'PLATFORM_ADMIN_AUTH_STORE_UNAVAILABLE');
});

test('auth session route does not proxy when the request tenant users store is missing', async () => {
  const response = await handleAuthSessionRoute(request('/api/auth/session'), {
    sessions: { async get() { return null; }, async revoke() {} },
    stores: missingUserStore(),
    tenantId,
  });
  assert.equal(response?.status, 401);
  assert.match(response.headers.get('set-cookie') || '', /Max-Age=0/);
});

test('auth setup-status remains Worker-native before the first owner is created', async () => {
  const response = await handleAuthSessionRoute(request('/api/auth/setup-status'), {
    sessions: unusedSessions(), stores: missingUserStore(), tenantId,
  });
  assert.equal(response?.status, 200);
  assert.equal((await response.json()).setupRequired, true);
});
