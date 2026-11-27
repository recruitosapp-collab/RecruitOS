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
      return Response.json([{ tenant_id: config.tenantId, store_key: 'workspace', payload: { candidates: [{ id: 'candidate-1' }] } }])
    },
  })

  assert.deepEqual(await repository.readStore('workspace'), { candidates: [{ id: 'candidate-1' }] })
  assert.equal(captured.url.origin, config.supabaseUrl)
  assert.equal(captured.url.pathname, '/rest/v1/workspace_stores')
  assert.equal(captured.url.searchParams.get('tenant_id'), `eq.${config.tenantId}`)
  assert.equal(captured.url.searchParams.get('store_key'), 'eq.workspace')
  assert.equal(captured.url.searchParams.get('select'), 'tenant_id,store_key,payload')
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

test('fails closed when Supabase returns a row outside the requested tenant or store scope', async () => {
  const mismatchedRows = [
    { tenant_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', store_key: 'workspace', payload: { candidates: [{ id: 'foreign' }] } },
    { tenant_id: config.tenantId, store_key: 'settings', payload: { timezone: 'Asia/Kolkata' } },
  ];
  for (const row of mismatchedRows) {
    const repository = createTenantStoreRepository({
      ...config,
      fetchImpl: async () => Response.json([row]),
    });
    await assert.rejects(repository.readStore('workspace'), /outside the requested tenant scope/);
  }
});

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


test('reads the complete tenant AI credit ledger through one consistent snapshot RPC', async () => {
  let captured
  let calls = 0
  const row = {
    id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445577',
    tenant_id: config.tenantId, entry_type: 'usage', bucket: 'included',
    credits_delta: -1, month: '2026-11', task: 'candidate_summary',
    idempotency_key: 'usage-1', reference_id: 'generation-1', reason: 'Successful generation',
    actor_id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
    created_at: '2026-11-24T12:00:00.123456Z', expires_at: '2026-12-01T00:00:00.654321Z',
  }
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      calls += 1
      captured = { url: new URL(url), init }
      return Response.json({ total: 1, entries: [row] })
    },
  })
  const ledger = await repository.readAiCreditLedger()
  assert.equal(calls, 1)
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_export_ai_credit_ledger')
  assert.equal(captured.init.method, 'POST')
  assert.equal(captured.init.headers.Authorization, `Bearer ${config.serviceRoleKey}`)
  assert.deepEqual(JSON.parse(captured.init.body), { p_tenant_id: config.tenantId, p_limit: 10_000 })
  assert.deepEqual(ledger, [{
    id: row.id, type: 'usage', bucket: 'included', creditsDelta: -1,
    month: '2026-11', task: 'candidate_summary', idempotencyKey: 'usage-1',
    referenceId: 'generation-1', reason: 'Successful generation',
    actorId: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
    createdAt: '2026-11-24T12:00:00.123456Z', expiresAt: '2026-12-01T00:00:00.654321Z',
  }])
})

test('fails closed when the AI credit snapshot returns a foreign tenant row', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ total: 1, entries: [{
      id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445577',
      tenant_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      entry_type: 'usage', bucket: 'included', credits_delta: -1,
      month: '2026-11', idempotency_key: 'foreign',
      created_at: '2026-11-24T12:00:00.000Z',
    }] }),
  })
  await assert.rejects(repository.readAiCreditLedger(), /invalid or cross-tenant entry/)
})

test('rejects incomplete AI credit snapshots and invalid limits', async () => {
  let called = false
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({ total: 2, entries: [] }) },
  })
  await assert.rejects(repository.readAiCreditLedger(), /snapshot is incomplete/)
  await assert.rejects(repository.readAiCreditLedger(0), /limit is invalid/)
  await assert.rejects(repository.readAiCreditLedger(10_001), /limit is invalid/)
  assert.equal(called, true)
})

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


test('serializes interview projections through the tenant-bound recruitment RPC', async () => {
  let captured
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => { captured = { url: new URL(url), init }; return Response.json({ saved: true }) },
  })
  const row = {
    id: 'interview-1', recordCode: 'INT-1', candidateId: 'candidate-1', candidate: 'Candidate',
    role: 'Engineer', round: 'Technical', date: '2026-11-27', time: '10:30',
    timeZone: 'Asia/Kolkata', durationMinutes: 60, startAtUtc: '2026-11-27T05:00:00.000Z',
    endAtUtc: '2026-11-27T06:00:00.000Z', type: 'Video', interviewer: 'Panel',
    status: 'Scheduled', outcome: '', feedback: '', followUpDate: '', cancelReason: '',
    createdAt: '2026-11-26T09:00:00.000Z', createdBy: 'user-1',
    updatedAt: '2026-11-26T09:00:00.000Z', updatedBy: 'user-1',
  }
  const event = {
    id: '00000000-0000-4000-8000-000000000001', interviewId: 'interview-1',
    recordCode: 'INT-1', candidateId: 'candidate-1', action: 'scheduled',
    changes: ['created'], from: {}, to: { status: 'Scheduled' },
    actorId: 'user-1', actorName: 'Coordinator', at: '2026-11-26T09:00:00.000Z',
  }
  const result = await repository.recordRecruitmentWorkflow({
    expectedWorkspace: {}, workspace: { interviews: [row] }, auditEvents: [],
    submissions: [], pipelineEvents: [], interviews: [row], interviewEvents: [event],
  })
  assert.equal(result.saved, true)
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_record_recruitment_workflow')
  const body = JSON.parse(captured.init.body)
  assert.equal(body.p_tenant_id, config.tenantId)
  assert.equal(body.p_interviews[0].start_at_utc, '2026-11-27T05:00:00.000Z')
  assert.equal(body.p_interview_events[0].event_id, event.id)
})

test('preserves database schedule conflict results from the recruitment RPC', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ saved: false, reason: 'schedule_conflict' }),
  })
  const row = {
    id: 'interview-1', recordCode: 'INT-1', candidateId: 'candidate-1', candidate: 'Candidate',
    role: 'Engineer', round: 'Technical', date: '2026-11-27', time: '10:30',
    timeZone: 'Asia/Kolkata', durationMinutes: 60, startAtUtc: '2026-11-27T05:00:00.000Z',
    endAtUtc: '2026-11-27T06:00:00.000Z', type: 'Video', interviewer: '',
    status: 'Scheduled', outcome: '', feedback: '', followUpDate: '', cancelReason: '',
    createdAt: '2026-11-26T09:00:00.000Z', createdBy: 'user-1',
    updatedAt: '2026-11-26T09:00:00.000Z', updatedBy: 'user-1',
  }
  const event = {
    id: '00000000-0000-4000-8000-000000000002', interviewId: 'interview-1',
    recordCode: 'INT-1', candidateId: 'candidate-1', action: 'scheduled',
    changes: ['created'], from: {}, to: { status: 'Scheduled' },
    actorId: 'user-1', actorName: 'Coordinator', at: '2026-11-26T09:00:00.000Z',
  }
  const result = await repository.recordRecruitmentWorkflow({
    expectedWorkspace: {}, workspace: { interviews: [row] }, auditEvents: [],
    submissions: [], pipelineEvents: [], interviews: [row], interviewEvents: [event],
  })
  assert.deepEqual(result, { saved: false, reason: 'schedule_conflict', duplicate: false })
})


test('records placement, offer-document and guarantee changes through the tenant-bound RPC', async () => {
  let captured
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => { captured = { url: new URL(url), init }; return Response.json({ saved: true }) },
  })
  const result = await repository.recordPlacementWorkflow({
    expectedWorkspace: {}, workspace: { Placements: [{ id: 'placement-1' }] },
    auditEvents: [{ id: 'audit-1' }], submissions: [], pipelineEvents: [],
    interviews: [], interviewEvents: [],
    placementRows: [{ placement_id: 'placement-1', candidate_record_id: 'candidate-1' }],
    offerDocumentRows: [{ placement_id: 'placement-1', document_id: 'id-proof' }],
    offerDocumentEvents: [{ event_id: 'event-1', placement_id: 'placement-1' }],
    guaranteeRows: [{ placement_id: 'placement-1', status: 'Reported' }],
    guaranteeEvents: [{ event_id: 'event-2', placement_id: 'placement-1' }],
    deletedPlacementIds: [],
  })
  assert.deepEqual(result, { saved: true, reason: null, duplicate: false })
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_record_placement_workflow')
  const body = JSON.parse(captured.init.body)
  assert.equal(body.p_tenant_id, config.tenantId)
  assert.equal(body.p_placements[0].placement_id, 'placement-1')
  assert.equal(body.p_offer_documents[0].document_id, 'id-proof')
  assert.equal(body.p_guarantees[0].status, 'Reported')
})

test('preserves placement-specific conflict reasons from the atomic workflow RPC', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ saved: false, reason: 'placement_event_conflict' }),
  })
  const result = await repository.recordPlacementWorkflow({
    expectedWorkspace: {}, workspace: {}, auditEvents: [], submissions: [], pipelineEvents: [],
    interviews: [], interviewEvents: [], placementRows: [], offerDocumentRows: [],
    offerDocumentEvents: [], guaranteeRows: [], guaranteeEvents: [], deletedPlacementIds: [],
  })
  assert.deepEqual(result, { saved: false, reason: 'placement_event_conflict', duplicate: false })
})

test('rejects incomplete interview event payloads before placement RPC writes', async () => {
  let called = false
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({ saved: true }) },
  })
  await assert.rejects(repository.recordPlacementWorkflow({
    expectedWorkspace: {}, workspace: {}, auditEvents: [], submissions: [], pipelineEvents: [],
    interviews: [{ id: 'interview-1' }], interviewEvents: [], placementRows: [],
    offerDocumentRows: [], offerDocumentEvents: [], guaranteeRows: [], guaranteeEvents: [], deletedPlacementIds: [],
  }), /interview event payload is incomplete/)
  assert.equal(called, false)
})


test('includes recruiter incentive rows and append-only events in the placement transaction', async () => {
  let captured
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => { captured = { url: new URL(url), init }; return Response.json({ saved: true }) },
  })
  await repository.recordPlacementWorkflow({
    expectedWorkspace: {}, workspace: { Placements: [] }, auditEvents: [],
    submissions: [], pipelineEvents: [], interviews: [], interviewEvents: [],
    placementRows: [], offerDocumentRows: [], offerDocumentEvents: [],
    guaranteeRows: [], guaranteeEvents: [], deletedPlacementIds: [],
    incentiveRows: [{ incentive_id: 'inc-1', placement_id: 'placement-1', amount_minor: 50000 }],
    incentiveEvents: [{ event_id: 'event-1', incentive_id: 'inc-1', action: 'created' }],
  })
  const body = JSON.parse(captured.init.body)
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_record_placement_workflow')
  assert.equal(body.p_recruiter_incentives[0].incentive_id, 'inc-1')
  assert.equal(body.p_recruiter_incentive_events[0].event_id, 'event-1')
})

test('rejects mismatched recruiter incentive and event snapshots before RPC writes', async () => {
  let called = false
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({ saved: true }) },
  })
  await assert.rejects(repository.recordPlacementWorkflow({
    expectedWorkspace: {}, workspace: {}, auditEvents: [], submissions: [], pipelineEvents: [],
    interviews: [], interviewEvents: [], placementRows: [], offerDocumentRows: [],
    offerDocumentEvents: [], guaranteeRows: [], guaranteeEvents: [], deletedPlacementIds: [],
    incentiveRows: [{ incentive_id: 'inc-1' }], incentiveEvents: [],
  }), /incentive event payload is incomplete/)
  assert.equal(called, false)
})


test('imports a backup AI credit ledger through one request-tenant-scoped atomic RPC', async () => {
  let captured
  let calls = 0
  const entry = {
    id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445577',
    type: 'usage', bucket: 'included', creditsDelta: -1, month: '2026-11',
    task: 'cv', idempotencyKey: 'backup-usage-1', referenceId: 'generation-1',
    reason: 'Successful local AI generation',
    actorId: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
    createdAt: '2026-11-26T00:00:00.123456Z',
    expiresAt: '2026-12-01T00:00:00.654321Z',
  }
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      calls += 1
      captured = { url: new URL(url), init }
      return Response.json({ imported: 1, skipped: 0 })
    },
  })
  assert.deepEqual(await repository.importAiCreditLedger([entry]), { imported: 1, skipped: 0 })
  assert.equal(calls, 1)
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_import_ai_credit_ledger')
  assert.equal(captured.init.method, 'POST')
  assert.equal(captured.init.headers.Authorization, `Bearer ${config.serviceRoleKey}`)
  const body = JSON.parse(captured.init.body)
  assert.equal(body.p_tenant_id, config.tenantId)
  assert.deepEqual(body.p_entries, [{
    entry_type: 'usage', bucket: 'included', credits_delta: -1, month: '2026-11',
    task: 'cv', idempotency_key: 'backup-usage-1', reference_id: 'generation-1',
    reason: 'Successful local AI generation', actor_id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
    created_at: '2026-11-26T00:00:00.123456Z', expires_at: '2026-12-01T00:00:00.654321Z',
  }])
  assert.equal('tenant_id' in body.p_entries[0], false)
})

test('rejects malformed or duplicate backup ledger entries before any database request', async () => {
  let calls = 0
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { calls += 1; return Response.json({ imported: 0, skipped: 0 }) },
  })
  const entry = {
    id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445577',
    type: 'usage', bucket: 'included', creditsDelta: -1, month: '2026-11',
    idempotencyKey: 'duplicate-key',
  }
  await assert.rejects(repository.importAiCreditLedger([{ ...entry }, { ...entry }]), /invalid/i)
  await assert.rejects(repository.importAiCreditLedger([{ ...entry, id: 'not-a-uuid' }]), /invalid/i)
  await assert.rejects(repository.importAiCreditLedger([{ ...entry, creditsDelta: 0 }]), /invalid/i)
  assert.equal(calls, 0)
})

test('rejects an inconsistent atomic ledger import RPC result', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ imported: 0, skipped: 0 }),
  })
  const entry = {
    id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445577',
    type: 'usage', bucket: 'included', creditsDelta: -1, month: '2026-11',
    idempotencyKey: 'backup-usage-2',
  }
  await assert.rejects(repository.importAiCreditLedger([entry]), /result is invalid/i)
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
  assert.equal(result.rows[0].id, 'candidate-1');
});

test('candidate list RPC never accepts a tenant override and rejects malformed paging before fetch', async () => {
  let calls = 0;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { calls += 1; return Response.json({ projection_ready: true, total: 0, rows: [] }); },
  });
  await assert.rejects(repository.listCandidateRegistry({ page: 1, pageSize: 51, offset: 0, tenantId: 'foreign' }), /invalid/i);
  assert.equal(calls, 0);
});


test('composes candidate profile and interview writes in one tenant RPC', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => { captured = { url: new URL(url), init }; return Response.json({ saved: true }); },
  });
  await repository.recordRecruitmentWorkflow({
    expectedWorkspace: { candidates: [] },
    workspace: { candidates: [{ id: 'candidate-1' }], interviews: [{ id: 'interview-1' }] },
    auditEvents: [{ id: 'audit-1' }],
    candidateRows: [{ candidateRecordId: 'candidate-1', fullName: 'Candidate One', profileSnapshot: {} }],
    candidateSkills: [], candidateEmployments: [], candidateEducation: [],
    candidateEvents: [{ eventId: 'event-1', candidateRecordId: 'candidate-1', changedFields: ['name'] }],
    submissions: [], pipelineEvents: [],
    interviews: [{ id: 'interview-1', candidateId: 'candidate-1', date: '2026-11-27', time: '10:30', durationMinutes: 30 }],
    interviewEvents: [{ id: 'interview-event-1', interviewId: 'interview-1', action: 'scheduled', at: '2026-11-27T04:30:00.000Z' }],
  });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_record_candidate_recruitment_workflow');
  const body = JSON.parse(captured.init.body);
  assert.equal(body.p_tenant_id, config.tenantId);
  assert.equal(body.p_candidate_events[0].candidate_record_id, 'candidate-1');
  assert.equal(body.p_interview_events[0].event_id, 'interview-event-1');
});

test('composes candidate profile and placement writes atomically without replaying unchanged interviews', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => { captured = { url: new URL(url), init }; return Response.json({ saved: true }); },
  });
  await repository.recordPlacementWorkflow({
    expectedWorkspace: { candidates: [], interviews: [{ id: 'interview-1' }] },
    workspace: { candidates: [{ id: 'candidate-1' }], interviews: [{ id: 'interview-1' }], Placements: [{ id: 'placement-1' }] },
    auditEvents: [{ id: 'audit-1' }],
    candidateRows: [{ candidateRecordId: 'candidate-1', fullName: 'Candidate One', profileSnapshot: {} }],
    candidateSkills: [], candidateEmployments: [], candidateEducation: [],
    candidateEvents: [{ eventId: 'event-1', candidateRecordId: 'candidate-1', changedFields: ['status'] }],
    submissions: [], pipelineEvents: [],
    interviews: [{ id: 'interview-1', candidateId: 'candidate-1', date: '2026-11-27', time: '10:30', durationMinutes: 30 }],
    interviewEvents: [],
    placementRows: [{ placement_id: 'placement-1', candidate_record_id: 'candidate-1' }],
    offerDocumentRows: [], offerDocumentEvents: [], guaranteeRows: [], guaranteeEvents: [],
    deletedPlacementIds: [], incentiveRows: [], incentiveEvents: [],
  });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_record_candidate_placement_workflow');
  const body = JSON.parse(captured.init.body);
  assert.equal(body.p_candidate_events[0].candidate_record_id, 'candidate-1');
  assert.deepEqual(body.p_interviews, []);
  assert.deepEqual(body.p_interview_events, []);
  assert.equal(body.p_placements[0].placement_id, 'placement-1');
});
