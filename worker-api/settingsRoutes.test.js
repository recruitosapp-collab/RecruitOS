import test from 'node:test';
import assert from 'node:assert/strict';
import { handleSettingsRoute } from './settingsRoutes.js';

const owner = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', name: 'Owner', roleId: 'owner', isOwner: true, active: true };
const financeUser = { id: '9d2aa51c-c29c-4602-8d2c-60a19c482218', name: 'Finance', roleId: 'finance', isOwner: false, active: true };
const roles = [
  { id: 'owner', name: 'Agency Owner', modules: ['Dashboard', 'Invoices'], canEdit: true, canManageTeam: true },
  { id: 'finance', name: 'Finance', modules: ['Invoices'], canEdit: true, canManageTeam: false },
  { id: 'recruiter', name: 'Recruiter', modules: ['Candidates'], canEdit: true, canManageTeam: false },
];
const token = 'session-token-abcdefghijklmnopqrstuvwxyz';
function request(method = 'GET', actor = owner, body, headers = {}) {
  return new Request('https://recruitos.test/api/settings', {
    method,
    headers: { Cookie: 'recruitos_session=' + token, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}
function harness({ actor = owner, settings = { legalName: 'RecruitOS', gstin: 'TEST', billing: { planId: 'growth' }, notifications: 'enabled' } } = {}) {
  const data = { users: [actor], roles, settings, 'audit-events': [] };
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async writeStore(key, value) { data[key] = value; },
    async replaceSettingsWithAudit(expectedSettings, nextSettings, events) {
      if (JSON.stringify(data.settings ?? {}) !== JSON.stringify(expectedSettings)) {
        return { saved: false, reason: 'conflict' };
      }
      data.settings = nextSettings;
      data['audit-events'] = [...(data['audit-events'] ?? []), ...events];
      return { saved: true };
    },
  };
  const sessions = { async get() { return { userId: actor.id, expiresAt: Date.now() + 60_000 }; }, async revoke() {} };
  return { data, stores, sessions };
}

test('owner can read all agency settings including billing metadata', async () => {
  const h = harness();
  const response = await handleSettingsRoute(request(), h);
  assert.equal(response.status, 200);
  const settings = (await response.json()).settings;
  assert.equal(settings.legalName, 'RecruitOS');
  assert.equal(settings.gstin, 'TEST');
  assert.equal(settings.billing.planId, 'growth');
});

test('finance role receives finance-related fields while recruiter receives limited settings', async () => {
  const finance = harness({ actor: financeUser });
  const financeSettings = (await (await handleSettingsRoute(request('GET', financeUser), finance)).json()).settings;
  assert.equal(financeSettings.gstin, 'TEST');
  assert.equal(financeSettings.billing, undefined);
  const recruiter = { ...financeUser, id: '8d2aa51c-c29c-4602-8d2c-60a19c482218', roleId: 'recruiter' };
  const limited = harness({ actor: recruiter });
  const limitedSettings = (await (await handleSettingsRoute(request('GET', recruiter), limited)).json()).settings;
  assert.deepEqual(Object.keys(limitedSettings).sort(), ['notifications']);
});

test('only owner can update agency defaults and changes create an audit event', async () => {
  const h = harness();
  const response = await handleSettingsRoute(request('PUT', owner, { settings: { legalName: 'New Legal Name', timezone: 'Asia/Kolkata' } }), h);
  assert.equal(response.status, 200);
  assert.equal(h.data.settings.legalName, 'New Legal Name');
  assert.equal(h.data.settings.timezone, 'Asia/Kolkata');
  assert.deepEqual(h.data['audit-events'][0].changedFields, ['legalName', 'timezone']);
  const denied = await handleSettingsRoute(request('PUT', financeUser, { settings: { legalName: 'Not Allowed' } }), harness({ actor: financeUser }));
  assert.equal(denied.status, 403);
});

test('rejects invalid settings values and oversized payloads', async () => {
  const h = harness();
  const invalid = await handleSettingsRoute(request('PUT', owner, { settings: { gstin: 123 } }), h);
  assert.equal(invalid.status, 400);
  const large = await handleSettingsRoute(new Request('https://recruitos.test/api/settings', {
    method: 'PUT', headers: { Cookie: 'recruitos_session=' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings: { legalName: 'x'.repeat(120_000) } }),
  }), h);
  assert.equal(large.status, 413);
});

test('fails closed when users have not migrated and rejects cross-origin requests', async () => {
  const h = harness();
  h.stores.readStore = async (key) => key === 'users' ? null : h.data[key] ?? null;
  const unavailable = await handleSettingsRoute(request(), h);
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).code, 'WORKER_AUTH_STORE_UNAVAILABLE');
  const blocked = await handleSettingsRoute(request('GET', owner, undefined, { Origin: 'https://attacker.example' }), harness());
  assert.equal(blocked.status, 403);
});


test('returns a conflict without writing when the settings snapshot changed concurrently', async () => {
  const h = harness();
  h.stores.replaceSettingsWithAudit = async () => ({ saved: false, reason: 'conflict' });
  const before = structuredClone(h.data.settings);
  const response = await handleSettingsRoute(request('PUT', owner, { settings: { legalName: 'Concurrent Name' } }), h);
  assert.equal(response.status, 409);
  assert.deepEqual(h.data.settings, before);
  assert.deepEqual(h.data['audit-events'], []);
});

test('does not leave settings changed when the atomic settings/audit RPC fails', async () => {
  const h = harness();
  const before = structuredClone(h.data.settings);
  h.stores.replaceSettingsWithAudit = async () => { throw new Error('simulated transaction failure'); };
  const response = await handleSettingsRoute(request('PUT', owner, { settings: { legalName: 'Must Roll Back' } }), h);
  assert.equal(response.status, 503);
  assert.deepEqual(h.data.settings, before);
  assert.deepEqual(h.data['audit-events'], []);
});

test('does not call persistence or append audit for a no-op settings update', async () => {
  const h = harness();
  let calls = 0;
  h.stores.replaceSettingsWithAudit = async () => { calls += 1; return { saved: true }; };
  const response = await handleSettingsRoute(request('PUT', owner, { settings: { legalName: 'RecruitOS' } }), h);
  assert.equal(response.status, 200);
  assert.equal(calls, 0);
  assert.deepEqual(h.data['audit-events'], []);
});

test('fails closed when the settings repository lacks atomic persistence', async () => {
  const h = harness();
  delete h.stores.replaceSettingsWithAudit;
  const before = structuredClone(h.data.settings);
  const response = await handleSettingsRoute(request('PUT', owner, { settings: { legalName: 'Must Not Save' } }), h);
  assert.equal(response.status, 503);
  assert.deepEqual(h.data.settings, before);
  assert.deepEqual(h.data['audit-events'], []);
});

test('string false owner flag cannot update agency defaults', async () => {
  const legacyOwner = { ...owner, isOwner: 'false' };
  const h = harness({ actor: legacyOwner });
  const response = await handleSettingsRoute(request('PUT', legacyOwner, { settings: { legalName: 'Unauthorized Change' } }), h);
  assert.equal(response.status, 403);
  assert.equal(h.data.settings.legalName, 'RecruitOS');
  assert.deepEqual(h.data['audit-events'], []);
});
