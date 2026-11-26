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

test('reads only the configured tenant AI credit ledger and maps its records', async () => {
  let captured;
  const row = {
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

test('rejects malformed and out-of-range AI usage months before contacting Supabase', async () => {
  let called = false;
  const repository = createTenantStoreRepository({ ...config, fetchImpl: async () => { called = true; return Response.json({}); } });
  const validFields = { task: 'cv', generationId: 'generation-1', includedCredits: 50 };
  await assert.rejects(repository.recordAiCreditUsage({ ...validFields, month: '2026-1' }), /AI usage request is invalid/);
  await assert.rejects(repository.recordAiCreditUsage({ ...validFields, month: '2026-00' }), /AI usage request is invalid/);
  await assert.rejects(repository.recordAiCreditUsage({ ...validFields, month: '2026-13' }), /AI usage request is invalid/);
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


test('passes explicit null AI credit entitlement through as unlimited', async () => {
  let captured
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init }
      return Response.json({ duplicate: false, entry: null })
    },
  })
  await repository.recordAiCreditUsage({
    month: '2026-11', task: 'cv', generationId: 'enterprise-generation',
    includedCredits: null, priorUsageCredits: 0, enforcementEnabled: true, actorId: 'owner-1',
  })
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_ai_credit_record_usage')
  assert.equal(JSON.parse(captured.init.body).p_included_credits, null)
})

test('rejects missing or malformed AI credit entitlement before calling Supabase', async () => {
  let called = false
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({}) },
  })
  for (const includedCredits of [undefined, 'unlimited', -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(repository.recordAiCreditUsage({
      month: '2026-11', task: 'cv', generationId: 'invalid-generation',
      includedCredits, priorUsageCredits: 0, enforcementEnabled: true,
    }), /AI usage request is invalid/)
  }
  assert.equal(called, false)
})


const reservationGenerationId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const reservationRow = (overrides = {}) => ({
  id: 'reservation-1', tenant_id: config.tenantId, entry_type: 'reservation',
  bucket: 'included', credits_delta: -1, month: '2026-11', task: 'cv',
  idempotency_key: 'ai-reservation:' + reservationGenerationId,
  reference_id: reservationGenerationId, actor_id: 'owner-1',
  created_at: '2026-11-25T00:00:00.000Z', ...overrides,
});

test('reserves credits through the tenant-bound RPC and validates the returned ledger row', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ duplicate: false, status: 'reserved', entry: reservationRow() });
    },
  });
  const result = await repository.reserveAiCredit({
    month: '2026-11', task: 'cv', generationId: reservationGenerationId,
    credits: 1, includedCredits: 50, priorUsageCredits: 3,
    enforcementEnabled: true, actorId: 'owner-1',
  });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_ai_credit_reserve');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.Authorization, 'Bearer ' + config.serviceRoleKey);
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: config.tenantId, p_month: '2026-11', p_task: 'cv',
    p_generation_id: reservationGenerationId, p_credits: 1,
    p_included_credits: 50, p_prior_usage_credits: 3,
    p_enforcement_enabled: true, p_actor_id: 'owner-1',
  });
  assert.equal(result.status, 'reserved');
  assert.equal(result.entry.type, 'reservation');
  assert.equal(result.entry.creditsDelta, -1);
});

test('accepts admin and purchased buckets returned by the tenant reservation RPC', async () => {
  for (const bucket of ['admin', 'purchased']) {
    const repository = createTenantStoreRepository({
      ...config,
      fetchImpl: async () => Response.json({
        duplicate: false, status: 'reserved', entry: reservationRow({ bucket }),
      }),
    })
    const result = await repository.reserveAiCredit({
      month: '2026-11', task: 'cv', generationId: reservationGenerationId,
      includedCredits: 0, priorUsageCredits: 0, enforcementEnabled: true, actorId: 'owner-1',
    })
    assert.equal(result.status, 'reserved')
    assert.equal(result.entry.bucket, bucket)
  }
})

test('passes explicit unlimited entitlement to the reservation RPC', async () => {
  let body;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (_url, init) => {
      body = JSON.parse(init.body);
      return Response.json({ duplicate: false, status: 'reserved', entry: reservationRow({ bucket: 'unmetered', expires_at: null }) });
    },
  });
  await repository.reserveAiCredit({
    month: '2026-11', task: 'cv', generationId: reservationGenerationId,
    includedCredits: null, priorUsageCredits: 0, enforcementEnabled: true,
  });
  assert.equal(body.p_included_credits, null);
});

test('settles and releases through separate tenant-scoped RPCs with validated event types', async () => {
  const calls = [];
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      const target = new URL(url);
      const body = JSON.parse(init.body);
      calls.push({ path: target.pathname, body });
      if (target.pathname.endsWith('recruitos_ai_credit_settle')) {
        return Response.json({
          duplicate: false, status: 'settled',
          entry: reservationRow({
            id: 'usage-1', entry_type: 'usage', credits_delta: -1,
            idempotency_key: 'ai-generation:' + reservationGenerationId,
            created_at: '2026-11-25T00:00:01.000Z',
          }),
        });
      }
      return Response.json({
        duplicate: false, status: 'released',
        entry: reservationRow({
          id: 'release-1', entry_type: 'reservation_release', credits_delta: 1,
          idempotency_key: 'ai-reservation-release:' + reservationGenerationId,
          reason: 'Local Ollama failed before a usable draft was returned',
          created_at: '2026-11-25T00:00:02.000Z',
        }),
      });
    },
  });
  const settled = await repository.settleAiCredit({ task: 'cv', generationId: reservationGenerationId, actorId: 'owner-1' });
  const released = await repository.releaseAiCredit({
    task: 'cv', generationId: reservationGenerationId,
    reason: 'Ollama failed before a usable response', approvalReference: 'OWNER-REVIEW-2026-11-26', actorId: 'owner-1',
  });
  assert.deepEqual(calls.map((call) => call.path), [
    '/rest/v1/rpc/recruitos_ai_credit_settle',
    '/rest/v1/rpc/recruitos_ai_credit_release',
  ]);
  assert.equal(calls[0].body.p_tenant_id, config.tenantId);
  assert.equal(calls[1].body.p_reason, 'Ollama failed before a usable response');
  assert.equal(calls[1].body.p_approved_by, 'owner-1');
  assert.equal(calls[1].body.p_approval_reference, 'OWNER-REVIEW-2026-11-26');
  assert.equal(settled.entry.type, 'usage');
  assert.equal(released.entry.type, 'reservation_release');
});

test('rejects malformed reservation arguments before contacting Supabase', async () => {
  let called = false;
  const repository = createTenantStoreRepository({ ...config, fetchImpl: async () => { called = true; return Response.json({}); } });
  const valid = { task: 'cv', generationId: reservationGenerationId, includedCredits: 10, actorId: 'owner-1' };
  for (const month of ['2026-00', '2026-13', '0000-11', '2026-1']) {
    await assert.rejects(repository.reserveAiCredit({ ...valid, month }), /reservation request is invalid/);
  }
  for (const includedCredits of [undefined, 'unlimited', -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(repository.reserveAiCredit({ ...valid, month: '2026-11', includedCredits }), /reservation request is invalid/);
  }
  assert.equal(called, false);
});

test('fails closed on a reservation RPC response for a different tenant or generation', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({
      duplicate: false, status: 'reserved',
      entry: reservationRow({ tenant_id: '11111111-1111-4111-8111-111111111111' }),
    }),
  });
  await assert.rejects(repository.reserveAiCredit({
    month: '2026-11', task: 'cv', generationId: reservationGenerationId,
    includedCredits: 10, priorUsageCredits: 0, enforcementEnabled: true,
  }), /inconsistent ledger entry/);
});

test('requires actor attribution for reservation/settlement and owner approval for release', async () => {
  let called = false;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({}); },
  });
  await assert.rejects(repository.reserveAiCredit({
    month: '2026-11', task: 'cv', generationId: reservationGenerationId,
    includedCredits: 10, priorUsageCredits: 0, enforcementEnabled: true,
  }), /reservation request is invalid/);
  await assert.rejects(repository.settleAiCredit({ task: 'cv', generationId: reservationGenerationId }), /settlement request is invalid/);
  await assert.rejects(repository.releaseAiCredit({
    task: 'cv', generationId: reservationGenerationId,
    reason: 'Ollama failed', approvalReference: '', actorId: 'owner-1',
  }), /release approval is invalid/);
  assert.equal(called, false);
});


test('reads the complete AI credit ledger with exact-count pagination', async () => {
  const total = 501;
  const rows = Array.from({ length: total }, (_, index) => ({
    id: 'ledger-' + index, entry_type: 'reservation', bucket: 'included', credits_delta: -1,
    month: '2026-11', task: 'cv', idempotency_key: 'ai-reservation:' + index,
    reference_id: 'generation-' + index, created_at: '2026-11-25T00:00:00.000Z',
  }));
  const calls = [];
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      const target = new URL(url);
      calls.push({ target, init });
      const offset = Number(target.searchParams.get('offset'));
      const page = rows.slice(offset, offset + Number(target.searchParams.get('limit')));
      const range = page.length ? offset + '-' + (offset + page.length - 1) + '/' + total : '*/' + total;
      return new Response(JSON.stringify(page), { headers: { 'Content-Type': 'application/json', 'Content-Range': range } });
    },
  });
  const ledger = await repository.readAiCreditLedgerComplete();
  assert.equal(ledger.length, total);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map((call) => call.target.searchParams.get('offset')), ['0', '500']);
  assert.equal(calls[0].target.searchParams.get('tenant_id'), 'eq.' + config.tenantId);
  assert.equal(calls[0].target.searchParams.get('order'), 'created_at.asc,id.asc');
  assert.equal(calls[0].init.headers.Prefer, 'count=exact');
  assert.equal(ledger[500].id, 'ledger-500');
});

test('refuses AI credit ledger reads without an exact Content-Range count', async () => {
  const repository = createTenantStoreRepository({ ...config, fetchImpl: async () => Response.json([]) });
  await assert.rejects(repository.readAiCreditLedgerComplete(), /exact count could not be verified/);
});

test('refuses an AI credit ledger whose exact count exceeds the configured read bound', async () => {
  const rows = Array.from({ length: 500 }, (_, index) => ({ id: 'ledger-' + index }));
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => new Response(JSON.stringify(rows), {
      headers: { 'Content-Type': 'application/json', 'Content-Range': '0-499/10001' },
    }),
  });
  await assert.rejects(repository.readAiCreditLedgerComplete(), /exceeds the complete-read limit/);
});

test('refuses a ledger whose exact count changes during pagination', async () => {
  const rows = Array.from({ length: 501 }, (_, index) => ({ id: 'ledger-' + index }));
  let calls = 0;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url) => {
      calls += 1;
      const target = new URL(url);
      const offset = Number(target.searchParams.get('offset'));
      const page = rows.slice(offset, offset + 500);
      const count = calls === 1 ? 501 : 502;
      const range = offset + '-' + (offset + page.length - 1) + '/' + count;
      return new Response(JSON.stringify(page), { headers: { 'Content-Type': 'application/json', 'Content-Range': range } });
    },
  });
  await assert.rejects(repository.readAiCreditLedgerComplete(), /changed while pages were being read/);
  assert.equal(calls, 2);
});


test('rejects AI credit ledger pages whose Content-Range does not match the requested offset', async () => {
  const rows = Array.from({ length: 500 }, (_, index) => ({ id: 'ledger-' + index }));
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => new Response(JSON.stringify(rows), {
      headers: { 'Content-Type': 'application/json', 'Content-Range': '1-500/501' },
    }),
  });
  await assert.rejects(repository.readAiCreditLedgerComplete(), /page range is inconsistent/);
});

test('accepts an empty AI credit ledger only with a verified zero count', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => new Response('[]', {
      headers: { 'Content-Type': 'application/json', 'Content-Range': '*/0' },
    }),
  });
  assert.deepEqual(await repository.readAiCreditLedgerComplete(), []);
});
