import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const nodeApi = readFileSync(new URL('./index.js', import.meta.url), 'utf8');
const cloudStore = readFileSync(new URL('./cloudStore.js', import.meta.url), 'utf8');
const workerApi = readFileSync(new URL('../worker-api/workspaceRoutes.js', import.meta.url), 'utf8');
const workerStore = readFileSync(new URL('../worker-api/tenantStore.js', import.meta.url), 'utf8');

test('Node and Worker expose invoice and collections views on the existing workspace route', () => {
  assert.match(nodeApi, /url\.searchParams\.get\('view'\) !== view/);
  assert.match(workerApi, /url\.searchParams\.get\('view'\) !== view/);
  assert.match(nodeApi, /parseFinanceRegistryQuery\(url\.searchParams, view\)/);
  assert.match(workerApi, /parseFinanceRegistryQuery\(url\.searchParams, view\)/);
});

test('Node and Worker both enforce module permissions and plan entitlements', () => {
  assert.match(nodeApi, /roleCan\(actor, module\)/);
  assert.match(workerApi, /roleCan\(actor, roles, module\)/);
  assert.match(nodeApi, /isModuleEnabled\(entitlements, module\)/);
  assert.match(workerApi, /isModuleEnabled\(entitlements, module\)/);
});

test('both runtimes call the same tenant-bound Supabase RPC and validate its page', () => {
  assert.match(cloudStore, /recruitos_list_finance_workspace_registry/);
  assert.match(cloudStore, /normalizeFinanceRegistryPage\(data, query\)/);
  assert.match(workerStore, /recruitos_list_finance_workspace_registry/);
  assert.match(workerStore, /normalizeFinanceRegistryPage\(result, query\)/);
  assert.match(workerStore, /p_tenant_id: tenant/);
});

test('both runtimes fail closed when the finance register cannot be loaded', () => {
  assert.match(nodeApi, /FINANCE_REGISTRY_READ_UNAVAILABLE/);
  assert.match(workerApi, /FINANCE_REGISTRY_READ_UNAVAILABLE/);
  assert.match(nodeApi, /readCloudFinanceRegistry/);
  assert.match(workerApi, /stores\.listFinanceRegistry/);
});
