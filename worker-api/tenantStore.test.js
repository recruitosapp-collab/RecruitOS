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


test('records candidate pipeline changes through the tenant-bound atomic RPC', async () => {
  let captured
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init }
      return Response.json({ saved: true, duplicate: false })
    },
  })
  const result = await repository.recordCandidatePipeline({
    expectedWorkspace: { candidates: [] },
    workspace: { candidates: [{ id: 'candidate-1' }], requirements: [] },
    auditEvents: [{ id: 'audit-1' }],
    candidateRows: [{ candidateRecordId: 'candidate-1', fullName: 'Candidate One', profileSnapshot: {}, needsReview: false }],
    candidateSkills: [], candidateEmployments: [], candidateEducation: [], candidateEvents: [],
    submissions: [{ submissionId: 'SUB-1', candidateRecordId: 'candidate-1', requirementRecordId: 'job-1', stage: 'Submitted', version: 1, serverCreated: true }],
    pipelineEvents: [{ id: '00000000-0000-4000-8000-000000000001', submissionId: 'SUB-1', candidateId: 'candidate-1', requirementId: 'job-1', stage: 'Submitted', action: 'submitted', actorId: 'user-1', actorName: 'Recruiter', at: '2026-11-26T12:00:00.000Z' }],
  })
  assert.deepEqual(result, { saved: true, reason: null, duplicate: false })
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_record_candidate_workflow')
  assert.equal(captured.init.method, 'POST')
  const body = JSON.parse(captured.init.body)
  assert.equal(body.p_tenant_id, config.tenantId)
  assert.equal(body.p_candidates[0].candidate_record_id, 'candidate-1')
  assert.equal(body.p_submissions[0].submission_id, 'SUB-1')
  assert.equal(body.p_pipeline_events[0].event_id, '00000000-0000-4000-8000-000000000001')
})

test('returns an optimistic conflict from the candidate pipeline RPC', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ saved: false, reason: 'conflict' }),
  })
  assert.deepEqual(await repository.recordCandidatePipeline({
    expectedWorkspace: { candidates: [] }, workspace: { candidates: [], requirements: [] },
    auditEvents: [], submissions: [], pipelineEvents: [{ id: 'event-1' }],
  }), { saved: false, reason: 'conflict', duplicate: false })
})

test('does not expose upstream response bodies or service credentials on candidate pipeline failure', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => new Response('private pipeline SQL details', { status: 500 }),
  })
  await assert.rejects(repository.recordCandidatePipeline({
    expectedWorkspace: {}, workspace: { candidates: [], requirements: [] },
    auditEvents: [], submissions: [], pipelineEvents: [{ id: 'event-1' }],
  }), (error) => {
    assert.match(error.message, /HTTP 500/)
    assert.doesNotMatch(error.message, /private pipeline SQL details|server-only-test-secret/)
    return true
  })
})


test('reads a bounded candidate page through the configured tenant RPC', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({
        projection_ready: true,
        total: 15,
        rows: [{ id: 'candidate-1', name: 'Asha', status: 'Sourced', skills: ['React'] }],
      });
    },
  });
  const query = { query: 'react', status: 'Sourced', recruiterId: 'recruiter-1', vendorId: null, page: 2, pageSize: 10, offset: 10 };
  const result = await repository.listCandidateRegistry(query);
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_list_candidate_registry');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.Authorization, `Bearer ${config.serviceRoleKey}`);
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: config.tenantId,
    p_query: 'react',
    p_status: 'Sourced',
    p_recruiter_id: 'recruiter-1',
    p_vendor_id: null,
    p_limit: 10,
    p_offset: 10,
  });
  assert.equal(result.source, 'relational');
  assert.equal(result.page, 2);
  assert.equal(result.rows[0].id, 'candidate-1');
});

test('rejects invalid candidate list parameters before making an RPC request', async () => {
  let called = false;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({ projection_ready: true, total: 0, rows: [] }); },
  });
  await assert.rejects(repository.listCandidateRegistry({ page: 1, pageSize: 100, offset: 0 }), /query is invalid/i);
  assert.equal(called, false);
});

test('does not leak service credentials or upstream details on candidate registry read failure', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => new Response('private database details', { status: 500 }),
  });
  await assert.rejects(repository.listCandidateRegistry({ query: '', status: null, page: 1, pageSize: 25, offset: 0 }), (error) => {
    assert.match(error.message, /HTTP 500/);
    assert.doesNotMatch(error.message, /private database details|server-only-test-secret/);
    return true;
  });
});
