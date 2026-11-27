import test from 'node:test'
import assert from 'node:assert/strict'
import { candidateOwnerScopeStatus } from './candidateOwnerScope.js'

test('owner and agency managers retain agency-scoped candidate access', () => {
  assert.deepEqual(candidateOwnerScopeStatus({ id: 'owner-1', role: 'Owner', isOwner: true }), { ok: true, scope: 'agency' })
  assert.deepEqual(candidateOwnerScopeStatus({ id: 'manager-1', role: 'Recruitment Manager' }), { ok: true, scope: 'agency' })
})

test('recruiter and vendor access fails closed without an explicit record mapping', () => {
  for (const role of ['Recruiter', 'Vendor']) {
    const result = candidateOwnerScopeStatus({ id: 'user-1', email: 'user@example.com', role })
    assert.equal(result.ok, false)
    assert.equal(result.code, 'CANDIDATE_OWNER_SCOPE_UNAVAILABLE')
    assert.match(result.error, /explicitly linked/)
  }
})

test('missing actor context never receives candidate scope', () => {
  assert.equal(candidateOwnerScopeStatus(null).ok, false)
})
