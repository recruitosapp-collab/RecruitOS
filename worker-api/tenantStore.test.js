import test from 'node:test'
import assert from 'node:assert/strict'
import { createTenantStoreRepository } from './tenantStore.js'

const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-test-secret',
  tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
}

test('reads only the configured tenant and returns the stored payload', async () => {
  let captured
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init }
      return Response.json([{ payload: { candidates: [{ id: 'candidate-1' }] } }])
    },
  })

  assert.deepEqual(await repository.readStore('workspace'), { candidates: [{ id: 'candidate-1' }] })
  assert.equal(captured.url.origin, config.supabaseUrl)
  assert.equal(captured.url.pathname, '/rest/v1/workspace_stores')
  assert.equal(captured.url.searchParams.get('tenant_id'), `eq.${config.tenantId}`)
  assert.equal(captured.url.searchParams.get('store_key'), 'eq.workspace')
  assert.equal(captured.url.searchParams.get('select'), 'payload')
  assert.equal(captured.init.method, 'GET')
  assert.equal(captured.init.headers.Authorization, `Bearer ${config.serviceRoleKey}`)
})

test('returns null when a tenant store has not been initialized', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json([]),
  })
  assert.equal(await repository.readStore('documents'), null)
})

test('upserts tenant-scoped store payloads without returning stored data', async () => {
  let captured
  const repository = createTenantStoreRepository({
    ...config,
    now: () => new Date('2026-11-24T00:00:00.000Z'),
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init }
      return new Response(null, { status: 204 })
    },
  })
  await repository.writeStore('settings', { timezone: 'Asia/Kolkata' })

  assert.equal(captured.init.method, 'POST')
  assert.equal(captured.url.searchParams.get('on_conflict'), 'tenant_id,store_key')
  assert.equal(captured.init.headers.Prefer, 'resolution=merge-duplicates,return=minimal')
  assert.deepEqual(JSON.parse(captured.init.body), [{
    tenant_id: config.tenantId,
    store_key: 'settings',
    payload: { timezone: 'Asia/Kolkata' },
    updated_at: '2026-11-24T00:00:00.000Z',
  }])
})

test('rejects unknown stores and invalid tenant configuration before making a request', async () => {
  let called = false
  const fetchImpl = async () => { called = true; return Response.json([]) }
  const repository = createTenantStoreRepository({ ...config, fetchImpl })
  await assert.rejects(repository.readStore('arbitrary-table'), /Unknown RecruitOS persistence store/)
  assert.throws(() => createTenantStoreRepository({ ...config, tenantId: 'not-a-uuid', fetchImpl }), /valid UUID/)
  assert.throws(() => createTenantStoreRepository({ ...config, supabaseUrl: 'http://recruitos-test.supabase.co', fetchImpl }), /HTTPS project origin/)
  assert.equal(called, false)
})

test('does not leak the service key when the Supabase request fails', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => new Response('sensitive upstream error', { status: 500 }),
  })
  await assert.rejects(repository.readStore('users'), (error) => {
    assert.match(error.message, /HTTP 500/)
    assert.equal(error.message.includes(config.serviceRoleKey), false)
    assert.equal(error.message.includes('sensitive upstream error'), false)
    return true
  })
})

test('bootstraps the first owner through the tenant-bound atomic RPC', async () => {
  let captured
  const owner = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', email: 'owner@example.test', roleId: 'owner' }
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init }
      return Response.json({ created: true, users: [owner] })
    },
  })
  assert.deepEqual(await repository.bootstrapOwner(owner), { created: true, reason: null, users: [owner] })
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_bootstrap_workspace_owner')
  assert.equal(captured.init.method, 'POST')
  assert.equal(captured.init.headers.Authorization, `Bearer ${config.serviceRoleKey}`)
  assert.deepEqual(JSON.parse(captured.init.body), { p_tenant_id: config.tenantId, p_user: owner })
})

test('reports an already-initialized workspace without overwriting its users', async () => {
  const existing = [{ id: 'existing-user' }]
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ created: false, reason: 'already_initialized', users: existing }),
  })
  assert.deepEqual(await repository.bootstrapOwner({ id: 'new-owner' }), { created: false, reason: 'already_initialized', users: existing })
})

test('does not expose RPC response bodies or credentials on owner bootstrap failure', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => new Response('private SQL details', { status: 500 }),
  })
  await assert.rejects(repository.bootstrapOwner({ id: 'new-owner' }), (error) => {
    assert.match(error.message, /HTTP 500/)
    assert.doesNotMatch(error.message, /private SQL details|server-only-test-secret/)
    return true
  })
})

test('replaces users and reconciles memberships through the atomic tenant RPC', async () => {
  let captured;
  const expectedUsers = [{ id: 'old-user' }];
  const users = [{ id: 'new-user' }];
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ saved: true });
    },
  });
  assert.deepEqual(await repository.replaceUsers(expectedUsers, users), { saved: true, reason: null });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_replace_workspace_users');
  assert.equal(captured.init.method, 'POST');
  assert.deepEqual(JSON.parse(captured.init.body), { p_tenant_id: config.tenantId, p_expected_users: expectedUsers, p_users: users });
});

test('returns optimistic conflict without overwriting newer user data', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ saved: false, reason: 'conflict' }),
  });
  assert.deepEqual(await repository.replaceUsers([], []), { saved: false, reason: 'conflict' });
});

test('persists candidate consent, workspace and audit events through one tenant-bound RPC', async () => {
  let captured;
  const expectedWorkspace = { candidates: [{ id: 'candidate-1', consentStatus: 'Not captured' }] };
  const workspace = { candidates: [{ id: 'candidate-1', consentStatus: 'Captured' }] };
  const auditEvents = [{ id: 'audit-1', action: 'consent_captured' }];
  const consentEvent = {
    event_id: 'd0c6c72e-0d63-4e3e-9d3a-28a5f8b3c711',
    candidate_record_id: 'candidate-1',
    action: 'captured',
    method: 'Email',
    purpose_codes: ['recruitment_and_job_matching'],
    notice_version: 'privacy-notice-v1',
    evidence_reference: null,
    consent_date: '2026-11-25',
    reason: null,
    actor_id: 'owner-1',
    actor_name: 'Owner',
    occurred_at: '2026-11-26T12:00:00.000Z',
  };
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ saved: true, duplicate: false, event_id: consentEvent.event_id });
    },
  });
  assert.deepEqual(await repository.writeCandidateConsentAndAudit(expectedWorkspace, workspace, auditEvents, consentEvent), {
    saved: true, reason: null, duplicate: false,
  });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_record_candidate_consent');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.Authorization, `Bearer ${config.serviceRoleKey}`);
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: config.tenantId,
    p_expected_workspace: expectedWorkspace,
    p_workspace: workspace,
    p_audit_events: auditEvents,
    p_consent_event: consentEvent,
  });
});

test('returns optimistic conflict and idempotent retry metadata for candidate consent RPC', async () => {
  const conflictRepository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ saved: false, reason: 'conflict' }),
  });
  assert.deepEqual(await conflictRepository.writeCandidateConsentAndAudit({}, {}, [], {}), {
    saved: false, reason: 'conflict', duplicate: false,
  });

  const duplicateRepository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ saved: true, duplicate: true }),
  });
  assert.deepEqual(await duplicateRepository.writeCandidateConsentAndAudit({}, {}, [], {}), {
    saved: true, reason: null, duplicate: true,
  });
});

test('rejects invalid candidate consent transaction payloads before network access', async () => {
  let called = false;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({ saved: true }); },
  });
  await assert.rejects(repository.writeCandidateConsentAndAudit(null, {}, [], {}), /transaction is invalid/i);
  await assert.rejects(repository.writeCandidateConsentAndAudit({}, {}, {}, {}), /transaction is invalid/i);
  assert.equal(called, false);
});
