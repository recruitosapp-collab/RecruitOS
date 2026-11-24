import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeAdminEmails, membershipRows, membershipReconciliation, isActivePlatformAdmin } from './platformAdmin.js'

test('normalizes and deduplicates bootstrap admin emails', () => {
  assert.deepEqual(normalizeAdminEmails(' Admin@Example.com,admin@example.com, invalid, second@example.org '), ['admin@example.com', 'second@example.org'])
})

test('membership mapping uses owner and role ids and suspends inactive users', () => {
  const rows = membershipRows([
    { id: 1, email: 'owner@example.com', isOwner: true, active: true },
    { id: '2', email: 'member@example.com', roleId: 'recruiter', active: false },
  ], 'tenant')
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[0], { tenant_id: 'tenant', user_id: '1', role_key: 'owner', status: 'active', updated_at: rows[0].updated_at })
  assert.equal(rows[1].role_key, 'recruiter')
  assert.equal(rows[1].status, 'suspended')
})

test('platform admin authorization requires normalized email and active status', () => {
  assert.equal(isActivePlatformAdmin({ email: 'Admin@Example.com', status: 'active' }, 'admin@example.com'), true)
  assert.equal(isActivePlatformAdmin({ email: 'admin@example.com', status: 'revoked' }, 'admin@example.com'), false)
  assert.equal(isActivePlatformAdmin({ email: 'other@example.com', status: 'active' }, 'admin@example.com'), false)
  assert.equal(isActivePlatformAdmin(null, 'admin@example.com'), false)
})

test('membership reconciliation suspends every prior member when the workspace user list is empty', () => {
  const result = membershipReconciliation([], [
    { user_id: 'former-owner' },
    { user_id: 'former-member' },
    { user_id: 'former-member' },
  ], 'tenant')
  assert.deepEqual(result.rows, [])
  assert.deepEqual(result.suspendedUserIds, ['former-owner', 'former-member'])
})

test('membership reconciliation preserves current members and only suspends removed users', () => {
  const result = membershipReconciliation([
    { id: 'current-user', email: 'current@example.com', roleId: 'recruiter', active: true },
    { id: 'inactive-user', email: 'inactive@example.com', roleId: 'viewer', active: false },
  ], [
    { user_id: 'current-user' },
    { user_id: 'inactive-user' },
    { user_id: 'removed-user' },
  ], 'tenant')
  assert.deepEqual(result.rows.map((row) => [row.user_id, row.status]), [
    ['current-user', 'active'],
    ['inactive-user', 'suspended'],
  ])
  assert.deepEqual(result.suspendedUserIds, ['removed-user'])
})
