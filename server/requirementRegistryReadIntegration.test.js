import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Node workspace API enforces Requirements read permission and plan entitlement before storage reads', () => {
  const source = read('./index.js');
  const start = source.indexOf("url.searchParams.get('view') === 'requirements'");
  assert.ok(start >= 0, 'requirements read route is missing');
  const route = source.slice(start, start + 1800);
  assert.match(route, /roleCan\(actor, 'Requirements'\)/);
  assert.match(route, /isModuleEnabled\(entitlements, 'Requirements'\)/);
  assert.ok(route.indexOf("roleCan(actor, 'Requirements')") < route.indexOf('readCloudRequirementRegistry'));
  assert.match(route, /parseRequirementListQuery/);
  assert.match(route, /listRequirementsFromWorkspace/);
});

test('Node cloud adapter always supplies its configured tenant and validates the RPC envelope', () => {
  const source = read('./cloudStore.js');
  assert.match(source, /supabase\.rpc\('recruitos_list_requirement_registry'/);
  assert.match(source, /p_tenant_id: tenantId/);
  assert.match(source, /normalizeRequirementRegistryPage\(data, query\)/);
  assert.doesNotMatch(source, /p_tenant_id:\s*query\./);
});

test('Worker workspace route enforces Requirements role and plan access before registry reads', () => {
  const source = read('../worker-api/workspaceRoutes.js');
  const start = source.indexOf("url.searchParams.get('view') === 'requirements'");
  assert.ok(start >= 0, 'Worker requirements read route is missing');
  const route = source.slice(start, start + 1800);
  assert.match(route, /roleCan\(actor, roles, 'Requirements'\)/);
  assert.match(route, /isModuleEnabled\(entitlements, 'Requirements'\)/);
  assert.match(route, /stores\.listRequirementRegistry\(parsed\.value\)/);
  assert.match(route, /listRequirementsFromWorkspace/);
});

test('Worker repository scopes the RPC to its request-tenant closure, never a URL filter', () => {
  const source = read('../worker-api/tenantStore.js');
  assert.match(source, /p_tenant_id: tenant/);
  assert.match(source, /recruitos_list_requirement_registry/);
  assert.doesNotMatch(source, /p_tenant_id:\s*query\./);
});
