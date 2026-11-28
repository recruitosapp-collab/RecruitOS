import test from 'node:test';
import assert from 'node:assert/strict';
import { isWorkspaceOwner, roleCanEdit, roleCanManageTeam, roleHasModule } from './authorization.js';
test('permission capabilities require actual JSON booleans', () => {
  assert.equal(isWorkspaceOwner({ isOwner: true }), true);
  for (const value of ['true', 'false', 1, 0, null]) assert.equal(isWorkspaceOwner({ isOwner: value }), false);
  assert.equal(roleCanEdit({ canEdit: true }), true);
  for (const value of ['true', 'false', 1, 0, null]) assert.equal(roleCanEdit({ canEdit: value }), false);
  assert.equal(roleCanManageTeam({ canManageTeam: true }, {}), true);
  assert.equal(roleCanManageTeam({ canManageTeam: 'false' }, { isOwner: 'false' }), false);
  assert.equal(roleCanManageTeam({}, { isOwner: true }), true);
});
test('module access requires an actual module array entry', () => {
  assert.equal(roleHasModule({ modules: ['Candidates'] }, 'Candidates'), true);
  assert.equal(roleHasModule({ modules: 'Candidates' }, 'Candidates'), false);
  assert.equal(roleHasModule({ modules: ['Candidates'] }, 'Invoices'), false);
});
