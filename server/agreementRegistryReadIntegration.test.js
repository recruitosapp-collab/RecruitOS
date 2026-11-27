import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workerRoute = readFileSync(new URL('../worker-api/workspaceRoutes.js', import.meta.url), 'utf8');
const workerStore = readFileSync(new URL('../worker-api/tenantStore.js', import.meta.url), 'utf8');
const nodeRoute = readFileSync(new URL('./index.js', import.meta.url), 'utf8');
const nodeStore = readFileSync(new URL('./cloudStore.js', import.meta.url), 'utf8');

test('Worker Agreement Registry authenticates and authorizes before tenant RPC access', () => {
  const authAt = workerRoute.indexOf('authenticate(request, sessions, stores, now)');
  const viewAt = workerRoute.indexOf("url.searchParams.get('view') === 'agreements'");
  const permissionAt = workerRoute.indexOf("roleCan(actor, roles, 'Agreements')", viewAt);
  const adapterAt = workerRoute.indexOf('stores.listAgreementRegistry(parsed.value)', viewAt);
  assert.ok(authAt >= 0 && viewAt > authAt && permissionAt > viewAt && adapterAt > permissionAt);
});

test('Worker adapter binds the RPC tenant from its server-side repository closure', () => {
  assert.match(workerStore, /request\('\/rest\/v1\/rpc\/recruitos_list_agreement_registry'/);
  assert.match(workerStore, /p_tenant_id:\s*tenant/);
  assert.match(workerStore, /normalizeAgreementRegistryPage\(result, query\)/);
});

test('Node compatibility route uses the explicit-tenant cloud adapter and role entitlement checks', () => {
  assert.match(nodeRoute, /url\\.searchParams\\.get\\('view'\\) === 'agreements'/);
  assert.match(nodeRoute, /roleCan\(actor, 'Agreements'\)/);
  assert.match(nodeRoute, /isModuleEnabled\(entitlements, 'Agreements'\)/);
  assert.match(nodeRoute, /readCloudAgreementRegistry\(parsed\.value\)/);
});

test('Node cloud adapter rejects an implicit default tenant for relational agreement reads', () => {
  assert.match(nodeStore, /readCloudAgreementRegistry\(query\)/);
  assert.match(nodeStore, /RECRUITOS_TENANT_ID\?\.trim\(\)/);
  assert.match(nodeStore, /agreement registry read requires an explicit tenant binding/);
});
