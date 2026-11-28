import { handleSettingsRoute } from './settingsRoutes.js';

const owner = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', name: 'Preview Owner', roleId: 'owner', isOwner: true, active: true };
const recruiter = { id: '9d2aa51c-c29c-4602-8d2c-60a19c482218', name: 'Preview Recruiter', roleId: 'recruiter', isOwner: false, active: true };
const roles = [
  { id: 'owner', name: 'Agency Owner', modules: ['Dashboard', 'Invoices'], canEdit: true, canManageTeam: true },
  { id: 'recruiter', name: 'Recruiter', modules: ['Candidates'], canEdit: true, canManageTeam: false },
];
const token = 'synthetic-preview-session-token-20261128';

function makeHarness({ actor = owner, mode = 'success', withAtomic = true } = {}) {
  const data = {
    users: [owner, recruiter],
    roles,
    settings: { legalName: 'RecruitOS Preview', timezone: 'Asia/Kolkata', billing: { planId: 'synthetic' } },
    'audit-events': [],
  };
  let persistenceCalls = 0;
  let storeReads = 0;
  const stores = {
    async readStore(key) { storeReads += 1; return data[key] ?? null; },
  };
  if (withAtomic) {
    stores.replaceSettingsWithAudit = async (expected, next, events) => {
      persistenceCalls += 1;
      if (mode === 'fail') throw new Error('synthetic RPC failure');
      if (mode === 'conflict' || JSON.stringify(data.settings) !== JSON.stringify(expected)) {
        return { saved: false, reason: 'conflict' };
      }
      data.settings = next;
      data['audit-events'] = [...data['audit-events'], ...events];
      return { saved: true };
    };
  }
  const sessions = {
    async get(value) { return value === token ? { userId: actor.id, expiresAt: Date.now() + 60_000 } : null; },
    async revoke() {},
  };
  return { data, stores, sessions, get persistenceCalls() { return persistenceCalls; }, get storeReads() { return storeReads; } };
}

function makeRequest(method = 'GET', body, { session = true, origin } = {}) {
  return new Request('https://recruitos-settings-preview.workers.dev/api/settings', {
    method,
    headers: {
      ...(session ? { Cookie: 'recruitos_session=' + token } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(origin ? { Origin: origin } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

export async function runSettingsAtomicSmoke() {
  const tests = [];
  async function check(name, callback) {
    try { await callback(); tests.push({ name, ok: true }); }
    catch (error) { tests.push({ name, ok: false, error: String(error?.message || error) }); }
  }

  await check('owner settings read is tenant-session gated', async () => {
    const h = makeHarness();
    const response = await handleSettingsRoute(makeRequest(), h);
    const body = await response.json();
    expect(response.status === 200 && body.settings.legalName === 'RecruitOS Preview', 'owner settings read failed');
  });

  await check('settings and audit commit through one atomic adapter call', async () => {
    const h = makeHarness();
    const response = await handleSettingsRoute(makeRequest('PUT', { settings: { legalName: 'Updated Preview' } }), h);
    expect(response.status === 200, 'settings update did not succeed');
    expect(h.persistenceCalls === 1, 'atomic adapter was not called exactly once');
    expect(h.data.settings.legalName === 'Updated Preview', 'settings payload was not updated');
    expect(h.data.settings.billing.planId === 'synthetic', 'non-editable billing metadata was not preserved');
    expect(h.data['audit-events'].length === 1 && h.data['audit-events'][0].changedFields[0] === 'legalName', 'matching audit event was not appended');
  });

  await check('stale settings snapshot returns 409 without mutation', async () => {
    const h = makeHarness({ mode: 'conflict' });
    const before = JSON.stringify(h.data.settings);
    const response = await handleSettingsRoute(makeRequest('PUT', { settings: { legalName: 'Stale Update' } }), h);
    expect(response.status === 409 && JSON.stringify(h.data.settings) === before && h.data['audit-events'].length === 0, 'stale update was not rejected cleanly');
  });

  await check('RPC failure returns 503 without handler-side partial writes', async () => {
    const h = makeHarness({ mode: 'fail' });
    const before = JSON.stringify(h.data.settings);
    const response = await handleSettingsRoute(makeRequest('PUT', { settings: { legalName: 'Failed Update' } }), h);
    expect(response.status === 503 && JSON.stringify(h.data.settings) === before && h.data['audit-events'].length === 0, 'RPC failure left partial handler state');
  });

  await check('non-owner cannot mutate agency settings', async () => {
    const h = makeHarness({ actor: recruiter });
    const response = await handleSettingsRoute(makeRequest('PUT', { settings: { legalName: 'Forbidden' } }), h);
    expect(response.status === 403 && h.persistenceCalls === 0, 'non-owner reached persistence');
  });

  await check('oversized settings body is rejected before persistence', async () => {
    const h = makeHarness();
    const response = await handleSettingsRoute(makeRequest('PUT', { settings: { legalName: 'x'.repeat(120_000) } }), h);
    expect(response.status === 413 && h.persistenceCalls === 0, 'oversized body reached persistence');
  });

  await check('missing atomic repository fails closed', async () => {
    const h = makeHarness({ withAtomic: false });
    const response = await handleSettingsRoute(makeRequest('PUT', { settings: { legalName: 'No Adapter' } }), h);
    expect(response.status === 503 && h.persistenceCalls === 0, 'missing atomic adapter was not blocked');
  });

  await check('no-op update does not write or append audit', async () => {
    const h = makeHarness();
    const response = await handleSettingsRoute(makeRequest('PUT', { settings: { legalName: 'RecruitOS Preview' } }), h);
    expect(response.status === 200 && h.persistenceCalls === 0 && h.data['audit-events'].length === 0, 'no-op update caused persistence');
  });

  await check('unsupported methods fail before authentication or storage access', async () => {
    const h = makeHarness();
    const response = await handleSettingsRoute(makeRequest('DELETE', undefined, { session: false }), h);
    expect(response.status === 405 && h.storeReads === 0, 'unsupported method reached auth or storage');
  });

  await check('cross-origin settings requests are rejected before storage access', async () => {
    const h = makeHarness();
    const response = await handleSettingsRoute(makeRequest('GET', undefined, { origin: 'https://attacker.example' }), h);
    expect(response.status === 403 && h.storeReads === 0, 'cross-origin request reached storage');
  });

  return {
    kind: 'RECRUITOS_SETTINGS_ATOMIC_SMOKE',
    passed: tests.filter((item) => item.ok).length,
    failed: tests.filter((item) => !item.ok).length,
    tests,
    upstreamRequestCount: 0,
    noUpstream: true,
  };
}
