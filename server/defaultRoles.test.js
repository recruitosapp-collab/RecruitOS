import test from 'node:test';
import assert from 'node:assert/strict';
import { allModules, createDefaultRoles } from '../shared/defaultRoles.js';

test('shared default roles preserve owner/admin AI access and viewer read-only policy', () => {
  const roles = createDefaultRoles();
  const owner = roles.find((role) => role.id === 'owner');
  const admin = roles.find((role) => role.id === 'super-admin');
  const viewer = roles.find((role) => role.id === 'viewer');
  assert.ok(owner.modules.includes('AI Assistant'));
  assert.ok(admin.modules.includes('AI Assistant'));
  assert.equal(owner.canEdit, true);
  assert.equal(admin.canManageTeam, true);
  assert.equal(viewer.canEdit, false);
  assert.equal(viewer.modules.includes('Settings'), false);
  assert.deepEqual(allModules.includes('AI Assistant'), true);
});

test('default role module arrays are fresh per workspace bootstrap', () => {
  const first = createDefaultRoles();
  const second = createDefaultRoles();
  first[0].modules.push('unexpected');
  assert.equal(second[0].modules.includes('unexpected'), false);
});
