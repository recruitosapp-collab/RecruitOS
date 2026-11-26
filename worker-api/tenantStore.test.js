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

function validSnapshotLedgerRow(overrides = {}) {
  return {
    id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445577',
    tenant_id: config.tenantId,
    entry_type: 'usage',
    bucket: 'included',
    credits_delta: -1,
    month: '2026-11',
    task: 'cv',
    idempotency_key: 'usage-1',
    reference_id: 'generation-1',
    reason: 'Successful generation',
    actor_id: 'user-1',
    created_at: '2026-11-24T12:00:00.123456Z',
    expires_at: null,
    ...overrides,
  };
}

test('reads the complete tenant ledger through one transactionally consistent snapshot RPC', async () => {
  let captured;
  let calls = 0;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      calls += 1;
      captured = { url: new URL(url), init };
      return Response.json({ total: 1, entries: [validSnapshotLedgerRow()] });
    },
  });
  const ledger = await repository.readAiCreditLedger();
  assert.equal(calls, 1);
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_export_ai_credit_ledger');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.Authorization, `Bearer ${config.serviceRoleKey}`);
  assert.deepEqual(JSON.parse(captured.init.body), { p_tenant_id: config.tenantId, p_limit: 10_000 });
  assert.deepEqual(ledger, [{
    id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445577',
    type: 'usage',
    bucket: 'included',
    creditsDelta: -1,
    month: '2026-11',
    task: 'cv',
    idempotencyKey: 'usage-1',
    referenceId: 'generation-1',
    reason: 'Successful generation',
    actorId: 'user-1',
    createdAt: '2026-11-24T12:00:00.123456Z',
  }]);
});

test('returns a ledger larger than the PostgREST page cap from one bounded snapshot call', async () => {
  const entries = Array.from({ length: 1_001 }, (_, index) => validSnapshotLedgerRow({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    idempotency_key: `usage-${index}`,
    reference_id: `generation-${index}`,
    created_at: new Date(Date.UTC(2026, 10, 1, 0, 0, index)).toISOString(),
  }));
  let calls = 0;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => {
      calls += 1;
      return Response.json({ total: entries.length, entries });
    },
  });
  const ledger = await repository.readAiCreditLedger();
  assert.equal(calls, 1);
  assert.equal(ledger.length, 1_001);
  assert.equal(ledger[0].idempotencyKey, 'usage-0');
  assert.equal(ledger.at(-1).idempotencyKey, 'usage-1000');
});

test('rejects a snapshot above the requested backup limit', async () => {
  let calls = 0;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => {
      calls += 1;
      return Response.json({ total: 11, entries: [] });
    },
  });
  await assert.rejects(repository.readAiCreditLedger(10), /snapshot is incomplete or exceeds/i);
  assert.equal(calls, 1);
});

test('accepts an empty ledger only when the snapshot reports an exact empty array', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ total: 0, entries: [] }),
  });
  assert.deepEqual(await repository.readAiCreditLedger(), []);
});

test('rejects a snapshot when its exact total differs from the returned entry count', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ total: 2, entries: [validSnapshotLedgerRow()] }),
  });
  await assert.rejects(repository.readAiCreditLedger(), /snapshot is incomplete or exceeds/i);
});

test('rejects cross-tenant rows and duplicate IDs or idempotency keys', async () => {
  const foreignTenant = validSnapshotLedgerRow({
    tenant_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  });
  const foreignRepository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ total: 1, entries: [foreignTenant] }),
  });
  await assert.rejects(foreignRepository.readAiCreditLedger(), /cross-tenant entry/i);

  const duplicateKeyRepository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({
      total: 2,
      entries: [
        validSnapshotLedgerRow(),
        validSnapshotLedgerRow({
          id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445578',
        }),
      ],
    }),
  });
  await assert.rejects(duplicateKeyRepository.readAiCreditLedger(), /cross-tenant entry/i);

  const duplicateIdRepository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({
      total: 2,
      entries: [
        validSnapshotLedgerRow(),
        validSnapshotLedgerRow({ idempotency_key: 'usage-2' }),
      ],
    }),
  });
  await assert.rejects(duplicateIdRepository.readAiCreditLedger(), /cross-tenant entry/i);
});

test('rejects malformed ledger entries before backup signing can proceed', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({
      total: 1,
      entries: [validSnapshotLedgerRow({ credits_delta: 0 })],
    }),
  });
  await assert.rejects(repository.readAiCreditLedger(), /cross-tenant entry/i);
});

test('rejects invalid AI credit ledger limits before contacting Supabase', async () => {
  let calls = 0;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { calls += 1; return Response.json({ total: 0, entries: [] }); },
  });
  await assert.rejects(repository.readAiCreditLedger(0), /limit is invalid/i);
  assert.equal(calls, 0);
});

test('records AI credit usage through the tenant-scoped atomic RPC', async () => {
  let captured;
  const entry = { id: 'ledger-2', entry_type: 'usage', bucket: 'included', credits_delta: -1, month: '2026-11', task: 'cv', idempotency_key: 'ai-generation:abc', created_at: '2026-11-25T00:00:00.000Z' };
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ duplicate: false, entry });
    },
  });
  const result = await repository.recordAiCreditUsage({
    month: '2026-11', task: 'cv', generationId: 'abc', includedCredits: 50,
    priorUsageCredits: 2, enforcementEnabled: true,
  });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_ai_credit_record_usage');
  assert.equal(captured.init.method, 'POST');
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: config.tenantId, p_month: '2026-11', p_task: 'cv',
    p_generation_id: 'abc', p_included_credits: 50,
    p_prior_usage_credits: 2, p_enforcement_enabled: true,
  });
  assert.deepEqual(result.entry, {
    id: 'ledger-2', type: 'usage', bucket: 'included', creditsDelta: -1,
    month: '2026-11', task: 'cv', idempotencyKey: 'ai-generation:abc',
    createdAt: '2026-11-25T00:00:00.000Z',
  });
});

test('rejects invalid AI usage values before contacting Supabase', async () => {
  let called = false;
  const repository = createTenantStoreRepository({ ...config, fetchImpl: async () => { called = true; return Response.json({}); } });
  await assert.rejects(repository.recordAiCreditUsage({
    month: '2026-13', task: 'unknown', generationId: '', includedCredits: -1,
  }), /AI usage request is invalid/);
  assert.equal(called, false);
});

test('persists Cashfree pending orders through the tenant-scoped atomic RPC', async () => {
  let captured;
  const pendingPayment = { orderId: 'rc_order_1', paymentSessionId: 'cashfree-session', status: 'pending', planId: 'growth' };
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ created: true, duplicate: false });
    },
  });
  assert.deepEqual(await repository.addCashfreePendingPayment(pendingPayment), { created: true, duplicate: false });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_add_cashfree_pending_payment');
  assert.deepEqual(JSON.parse(captured.init.body), { p_tenant_id: config.tenantId, p_pending_payment: pendingPayment });
});

test('finalizes Cashfree payments atomically and returns duplicate status', async () => {
  let captured;
  const subscription = { status: 'active', planId: 'growth' };
  const invoice = { id: 'invoice-1', status: 'paid' };
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ alreadyPaid: false, subscription, invoice });
    },
  });
  const result = await repository.finalizeCashfreePayment({
    orderId: 'rc_order_1', paymentReference: 'cf-payment-1',
    paidAt: '2026-11-25T00:00:00.000Z', subscription, invoice,
  });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_finalize_cashfree_payment');
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: config.tenantId, p_order_id: 'rc_order_1',
    p_payment_reference: 'cf-payment-1', p_paid_at: '2026-11-25T00:00:00.000Z',
    p_subscription: subscription, p_invoice: invoice,
  });
  assert.equal(result.alreadyPaid, false);
});

test('rejects malformed Cashfree payment records before calling Supabase', async () => {
  let called = false;
  const repository = createTenantStoreRepository({ ...config, fetchImpl: async () => { called = true; return Response.json({}); } });
  await assert.rejects(repository.addCashfreePendingPayment({ orderId: '', status: 'pending' }), /pending payment is invalid/);
  await assert.rejects(repository.finalizeCashfreePayment({
    orderId: 'rc_order_1', paymentReference: 'ref', paidAt: 'not-a-date',
    subscription: {}, invoice: { status: 'paid' },
  }), /finalization details are invalid/);
  assert.equal(called, false);
});


test('imports a backup AI credit ledger through one request-tenant-scoped atomic RPC', async () => {
  let captured;
  let calls = 0;
  const entry = {
    id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445577',
    type: 'usage',
    bucket: 'included',
    creditsDelta: -1,
    month: '2026-11',
    task: 'cv',
    idempotencyKey: 'backup-usage-1',
    referenceId: 'generation-1',
    reason: 'Successful local AI generation',
    actorId: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
    createdAt: '2026-11-26T00:00:00.123456Z',
    expiresAt: '2026-12-01T00:00:00.654321Z',
  };
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      calls += 1;
      captured = { url: new URL(url), init };
      return Response.json({ imported: 1, skipped: 0 });
    },
  });

  assert.deepEqual(await repository.importAiCreditLedger([entry]), { imported: 1, skipped: 0 });
  assert.equal(calls, 1);
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_import_ai_credit_ledger');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.Authorization, `Bearer ${config.serviceRoleKey}`);
  const body = JSON.parse(captured.init.body);
  assert.equal(body.p_tenant_id, config.tenantId);
  assert.deepEqual(body.p_entries, [{
    entry_type: 'usage',
    bucket: 'included',
    credits_delta: -1,
    month: '2026-11',
    task: 'cv',
    idempotency_key: 'backup-usage-1',
    reference_id: 'generation-1',
    reason: 'Successful local AI generation',
    actor_id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
    created_at: '2026-11-26T00:00:00.123456Z',
    expires_at: '2026-12-01T00:00:00.654321Z',
  }]);
  assert.equal('tenant_id' in body.p_entries[0], false);
});

test('rejects malformed or duplicate backup ledger entries before any database request', async () => {
  let calls = 0;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { calls += 1; return Response.json({ imported: 0, skipped: 0 }); },
  });
  const entry = {
    id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445577',
    type: 'usage',
    bucket: 'included',
    creditsDelta: -1,
    month: '2026-11',
    idempotencyKey: 'duplicate-key',
  };

  await assert.rejects(repository.importAiCreditLedger([{ ...entry }, { ...entry }]), /invalid/i);
  await assert.rejects(repository.importAiCreditLedger([{ ...entry, id: 'not-a-uuid' }]), /invalid/i);
  await assert.rejects(repository.importAiCreditLedger([{ ...entry, creditsDelta: 0 }]), /invalid/i);
  assert.equal(calls, 0);
});

test('rejects an inconsistent atomic ledger import RPC result', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ imported: 0, skipped: 0 }),
  });
  const entry = {
    id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445577',
    type: 'usage',
    bucket: 'included',
    creditsDelta: -1,
    month: '2026-11',
    idempotencyKey: 'backup-usage-2',
  };
  await assert.rejects(repository.importAiCreditLedger([entry]), /result is invalid/i);
});
