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

test('reads only the configured tenant AI credit ledger and maps its records', async () => {
  let captured;
  const row = {
    tenant_id: config.tenantId,
    id: 'ledger-1', entry_type: 'usage', bucket: 'included', credits_delta: -1,
    month: '2026-11', task: 'candidate_summary', idempotency_key: 'usage-1',
    reference_id: 'generation-1', reason: 'Successful generation',
    actor_id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
    created_at: '2026-11-24T12:00:00.000Z', expires_at: '2026-12-01T00:00:00.000Z',
  };
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url) => { captured = new URL(url); return Response.json([row]); },
  });
  const ledger = await repository.readAiCreditLedger();
  assert.equal(captured.pathname, '/rest/v1/ai_credit_ledger');
  assert.equal(captured.searchParams.get('tenant_id'), `eq.${config.tenantId}`);
  assert.equal(captured.searchParams.get('limit'), '10000');
  assert.deepEqual(ledger[0], {
    id: 'ledger-1', type: 'usage', bucket: 'included', creditsDelta: -1,
    month: '2026-11', task: 'candidate_summary', idempotencyKey: 'usage-1',
    referenceId: 'generation-1', reason: 'Successful generation',
    actorId: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
    createdAt: '2026-11-24T12:00:00.000Z', expiresAt: '2026-12-01T00:00:00.000Z',
  });
});

test('rejects invalid AI credit ledger limits', async () => {
  const repository = createTenantStoreRepository({ ...config, fetchImpl: async () => Response.json([]) });
  await assert.rejects(repository.readAiCreditLedger(0), /limit is invalid/i);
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


test('fails closed when a workspace response has a foreign tenant or mismatched store key', async () => {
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

test('rejects a foreign-tenant AI credit ledger row before mapping backup data', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json([{
      tenant_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      id: 'foreign-ledger-entry',
      entry_type: 'deduction',
      bucket: 'included',
      credits_delta: -100,
      month: '2026-11',
      idempotency_key: 'foreign-job',
      created_at: '2026-11-26T00:00:00.000Z',
    }]),
  });
  await assert.rejects(repository.readAiCreditLedger(10), /outside the requested tenant scope/);
});

test('normalizes the tenant UUID across workspace and AI-ledger operations', async () => {
  const uppercaseTenant = config.tenantId.toUpperCase();
  const requests = [];
  const owner = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', email: 'owner@example.test', roleId: 'owner' };
  const repository = createTenantStoreRepository({
    ...config,
    tenantId: uppercaseTenant,
    fetchImpl: async (url, init = {}) => {
      const target = new URL(url);
      requests.push({ target, init });
      if (target.pathname === '/rest/v1/workspace_stores' && init.method === 'GET') {
        return Response.json([{ tenant_id: config.tenantId, store_key: 'settings', payload: { timezone: 'Asia/Kolkata' } }]);
      }
      if (target.pathname === '/rest/v1/ai_credit_ledger') {
        return Response.json([{
          tenant_id: config.tenantId,
          id: 'ledger-entry-1',
          entry_type: 'deduction',
          bucket: 'included',
          credits_delta: -1,
          month: '2026-11',
          idempotency_key: 'job-1',
          created_at: '2026-11-26T00:00:00.000Z',
        }]);
      }
      if (target.pathname === '/rest/v1/rpc/recruitos_bootstrap_workspace_owner') {
        return Response.json({ created: true, users: [owner] });
      }
      return new Response(null, { status: 204 });
    },
  });

  assert.deepEqual(await repository.readStore('settings'), { timezone: 'Asia/Kolkata' });
  assert.equal((await repository.readAiCreditLedger(10))[0].id, 'ledger-entry-1');
  await repository.bootstrapOwner(owner);
  await repository.writeStore('settings', { timezone: 'Asia/Kolkata' });
  await repository.deleteStore('settings');

  const filters = requests.map(({ target }) => target.searchParams.get('tenant_id')).filter(Boolean);
  assert.ok(filters.length >= 3);
  assert.ok(filters.every((value) => value === `eq.${config.tenantId}`));
  const rpc = requests.find(({ target }) => target.pathname === '/rest/v1/rpc/recruitos_bootstrap_workspace_owner');
  assert.equal(JSON.parse(rpc.init.body).p_tenant_id, config.tenantId);
  const write = requests.find(({ target, init }) => target.pathname === '/rest/v1/workspace_stores' && init.method === 'POST');
  assert.equal(JSON.parse(write.init.body)[0].tenant_id, config.tenantId);
});
