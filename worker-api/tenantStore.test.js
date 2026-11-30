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

test('bootstraps owner, membership, durable session and audit through one tenant-bound atomic RPC', async () => {
  let captured
  const owner = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', email: 'owner@example.test', roleId: 'owner' }
  const auditEvent = {
    id: 'a2c5e3d0-5b2a-4d4e-8f10-112233445566', actorId: owner.id, actorName: 'Owner',
    action: 'initialized', entityType: 'WorkspaceOwner', entityId: owner.id,
    changedFields: ['account', 'owner_role'], at: '2026-11-28T12:00:00.000Z',
  }
  const session = { token: 's'.repeat(43), tokenHash: 'a'.repeat(64), expiresAt: '2026-11-28T20:00:00.000Z' }
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init }
      return Response.json({ created: true, users: [owner], session_created: true })
    },
  })
  assert.deepEqual(await repository.bootstrapOwner(owner, auditEvent, session), {
    created: true, reason: null, users: [owner], sessionCreated: true,
  })
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_bootstrap_workspace_owner_with_audit')
  assert.equal(captured.init.method, 'POST')
  assert.equal(captured.init.headers.Authorization, 'Bearer ' + config.serviceRoleKey)
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: config.tenantId,
    p_user: owner,
    p_audit_event: auditEvent,
    p_session: { token_hash: session.tokenHash, expires_at: session.expiresAt },
  })
})

test('requires an audit event before calling the owner bootstrap RPC', async () => {
  let called = false
  const repository = createTenantStoreRepository({ ...config, fetchImpl: async () => { called = true; return Response.json({ created: true, users: [] }) } })
  await assert.rejects(repository.bootstrapOwner({ id: 'new-owner' }), /owner audit event is invalid/)
  assert.equal(called, false)
})

test('reports an already-initialized workspace without overwriting its users', async () => {
  const existing = [{ id: 'existing-user' }]
  const auditEvent = { id: 'a2c5e3d0-5b2a-4d4e-8f10-112233445566', actorId: 'new-owner', action: 'initialized' }
  const session = { token: 's'.repeat(43), tokenHash: 'c'.repeat(64), expiresAt: '2026-11-28T20:00:00.000Z' }
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ created: false, reason: 'already_initialized', users: existing, session_created: false }),
  })
  assert.deepEqual(await repository.bootstrapOwner({ id: 'new-owner' }, auditEvent, session), {
    created: false, reason: 'already_initialized', users: existing, sessionCreated: false,
  })
})

test('does not expose RPC response bodies or credentials on owner bootstrap failure', async () => {
  const auditEvent = { id: 'a2c5e3d0-5b2a-4d4e-8f10-112233445566', actorId: 'new-owner', action: 'initialized' }
  const session = { token: 's'.repeat(43), tokenHash: 'd'.repeat(64), expiresAt: '2026-11-28T20:00:00.000Z' }
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => new Response('private SQL details', { status: 500 }),
  })
  await assert.rejects(repository.bootstrapOwner({ id: 'new-owner' }, auditEvent, session), (error) => {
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


test('does not return a usable owner session if the atomic RPC omits session persistence', async () => {
  const auditEvent = { id: 'a2c5e3d0-5b2a-4d4e-8f10-112233445566', actorId: 'new-owner', action: 'initialized' }
  const session = { token: 's'.repeat(43), tokenHash: 'e'.repeat(64), expiresAt: '2026-11-28T20:00:00.000Z' }
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ created: true, users: [{ id: 'new-owner' }], session_created: false }),
  })
  await assert.rejects(repository.bootstrapOwner({ id: 'new-owner' }, auditEvent, session), /did not persist the prepared session/)
})


test('persists an expired trial through the tenant-bound owner subscription RPC', async () => {
  let captured;
  const actorId = '123e4567-e89b-42d3-a456-426614174000';
  const trialEndsAt = '2026-11-15T00:00:00.000Z';
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({
        saved: true,
        subscription: {
          status: 'expired',
          planId: 'free',
          trialUsed: true,
          trialEndsAt,
          currentPeriodEnd: trialEndsAt,
          updatedAt: '2026-11-30T00:00:00.000Z',
        },
      });
    },
  });
  const auditEvent = {
    id: 'a2c5e3d0-5b2a-4d4e-8f10-112233445566',
    actorId,
    actorName: 'Owner',
    action: 'expired',
    entityType: 'Subscription',
    entityId: 'workspace',
    changedFields: ['status', 'planId'],
    at: '2026-11-30T00:00:00.000Z',
  };
  const result = await repository.updateSubscriptionWithAudit('expire_trial', null, auditEvent);
  assert.equal(result.saved, true);
  assert.equal(result.subscription.status, 'expired');
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_owner_update_workspace_subscription');
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: config.tenantId,
    p_actor_id: actorId,
    p_action: 'expire_trial',
    p_plan_id: null,
    p_audit_event: auditEvent,
  });
});

test('rejects an expired-trial RPC result that does not preserve the trial end boundary', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({
      saved: true,
      subscription: {
        status: 'expired',
        planId: 'free',
        trialUsed: true,
        trialEndsAt: '2026-11-15T00:00:00.000Z',
        currentPeriodEnd: null,
      },
    }),
  });
  const auditEvent = {
    id: 'a2c5e3d0-5b2a-4d4e-8f10-112233445566',
    actorId: '123e4567-e89b-42d3-a456-426614174000',
    actorName: 'Owner',
    action: 'expired',
    entityType: 'Subscription',
    entityId: 'workspace',
    changedFields: ['status', 'planId'],
    at: '2026-11-30T00:00:00.000Z',
  };
  await assert.rejects(repository.updateSubscriptionWithAudit('expire_trial', null, auditEvent), /unexpected subscription/);
});


test('restores backup stores and AI ledger through one tenant-bound atomic owner RPC', async () => {
  let captured;
  const actorId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const event = {
    id: 'a2c5e3d0-5b2a-4d4e-8f10-112233445566',
    actorId,
    actorName: 'Owner',
    action: 'restored',
    entityType: 'Workspace',
    entityId: 'main',
    changedFields: ['workspace', 'documents', 'role_definitions', 'settings', 'ai_credit_ledger'],
    at: '2026-11-30T00:00:00.000Z',
  };
  const expectedWorkspace = { clients: [] };
  const workspace = { clients: [{ id: 'restored' }] };
  const documents = [{ id: 'doc-1', title: 'Agreement' }];
  const roles = [{ id: 'owner', name: 'Owner', modules: [], canEdit: true, canManageTeam: true }];
  const settings = { timezone: 'UTC', billing: {} };
  const ledger = [];
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ saved: true, restored_at: event.at });
    },
  });
  const result = await repository.restoreWorkspaceBackupWithAudit({
    expectedWorkspace, workspace, expectedDocuments: null, documents,
    expectedRoles: roles, roles, expectedSettings: settings, settings,
    aiCreditLedger: ledger, auditEvent: event,
  });
  assert.deepEqual(result, { saved: true, reason: null, restoredAt: event.at });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_restore_workspace_backup_atomic');
  assert.equal(captured.init.method, 'POST');
  const body = JSON.parse(captured.init.body);
  assert.equal(body.p_tenant_id, config.tenantId);
  assert.equal(body.p_actor_id, actorId);
  assert.deepEqual(body.p_expected_workspace, expectedWorkspace);
  assert.deepEqual(body.p_workspace, workspace);
  assert.deepEqual(body.p_documents, documents);
  assert.deepEqual(body.p_ai_credit_ledger, ledger);
  assert.deepEqual(body.p_audit_event, event);
});


test('reads the active published plan catalogue through the server-only RPC', async () => {
  let captured;
  const plan = {
    id: 'growth',
    planVersionId: '123e4567-e89b-42d3-a456-426614174002',
    name: 'Growth',
    currency: 'INR',
    monthlyPriceInr: 1499,
    annualPriceInr: 14990,
    includedAiCredits: 600,
    trialDays: 14,
    limits: { seats: 5, activeJobs: 30 },
    features: { crm: 'full' },
    status: 'published',
  };
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json([plan]);
    },
  });
  assert.deepEqual(await repository.readPublishedPlanCatalog(), [plan]);
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_published_plan_catalog');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.Authorization, 'Bearer ' + config.serviceRoleKey);
  assert.deepEqual(JSON.parse(captured.init.body), { p_limit: 50 });
});

test('rejects malformed, duplicate, non-INR and non-published plan catalogue rows', async () => {
  const invalidRows = [
    [{ id: 'growth', planVersionId: 'bad', name: 'Growth', currency: 'INR', monthlyPriceInr: 1, annualPriceInr: 1, trialDays: 14, status: 'published' }],
    [
      { id: 'growth', planVersionId: '123e4567-e89b-42d3-a456-426614174002', name: 'Growth', currency: 'INR', monthlyPriceInr: 1, annualPriceInr: 1, trialDays: 14, status: 'published' },
      { id: 'growth', planVersionId: '123e4567-e89b-42d3-a456-426614174003', name: 'Growth v2', currency: 'INR', monthlyPriceInr: 2, annualPriceInr: 2, trialDays: 14, status: 'published' },
    ],
    [{ id: 'growth', planVersionId: '123e4567-e89b-42d3-a456-426614174002', name: 'Growth', currency: 'USD', monthlyPriceInr: 1, annualPriceInr: 1, trialDays: 14, status: 'published' }],
    [{ id: 'growth', planVersionId: '123e4567-e89b-42d3-a456-426614174002', name: 'Growth', currency: 'INR', monthlyPriceInr: 1, annualPriceInr: 1, trialDays: 14, status: 'draft' }],
  ];
  for (const rows of invalidRows) {
    const repository = createTenantStoreRepository({
      ...config,
      fetchImpl: async () => Response.json(rows),
    });
    await assert.rejects(repository.readPublishedPlanCatalog(), /invalid or duplicate plan version/);
  }
});


test('keeps published custom-price enterprise plans visible without making them self-serve checkout options', async () => {
  const enterprise = {
    id: 'enterprise',
    planVersionId: '123e4567-e89b-42d3-a456-426614174004',
    name: 'Enterprise',
    currency: 'INR',
    monthlyPriceInr: null,
    annualPriceInr: null,
    includedAiCredits: null,
    trialDays: 0,
    limits: {},
    features: {},
    status: 'published',
  };
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json([enterprise]),
  });
  assert.deepEqual(await repository.readPublishedPlanCatalog(), [enterprise]);
});


test('reconciles subscription expiry through a tenant-bound service RPC', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ ok: true, changed: true, status: 'expired', revision: 4 });
    },
  });
  assert.deepEqual(await repository.reconcileSubscriptionExpiry(), {
    changed: true, status: 'expired', revision: 4, reason: null,
  });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_subscription_reconcile_expiry');
  assert.equal(captured.init.method, 'POST');
  assert.deepEqual(JSON.parse(captured.init.body), { p_tenant_id: config.tenantId });
});

test('reads the owner-checked billing projection using the configured tenant and actor', async () => {
  let captured;
  const actorId = '123e4567-e89b-42d3-a456-426614174000';
  const projection = {
    available: true,
    subscriptionAvailable: true,
    entitlementActive: true,
    subscription: {
      status: 'active',
      planVersionId: '123e4567-e89b-42d3-a456-426614174002',
      billingInterval: 'monthly',
      trialUsed: false,
      trialStartedAt: null,
      trialEndsAt: null,
      currentPeriodStart: '2026-11-01T00:00:00.000Z',
      currentPeriodEnd: '2026-12-01T00:00:00.000Z',
      graceEndsAt: null,
      cancelAtPeriodEnd: false,
      cancelledAt: null,
      revision: 2,
    },
    plan: {
      id: 'growth', name: 'Growth', status: 'active', version: 3, currency: 'INR',
      monthlyPricePaise: 149900, annualPricePaise: 1499000,
      includedAiCredits: 600, trialDays: 14,
      entitlements: { limits: { seats: 5 }, features: { crm: 'full' } },
    },
    aiCredits: { month: '2026-11', includedCredits: 600, usedCredits: 10 },
    entries: [],
    totalEntries: 0,
  };
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json(projection);
    },
  });
  assert.deepEqual(await repository.readBillingProjection(actorId, 25), projection);
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_billing_read');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.Authorization, 'Bearer ' + config.serviceRoleKey);
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: config.tenantId, p_actor_id: actorId, p_limit: 25,
  });
});

test('rejects invalid billing projection actors and malformed database projections', async () => {
  let called = false;
  const fetchImpl = async () => { called = true; return Response.json({}); };
  const repository = createTenantStoreRepository({ ...config, fetchImpl });
  await assert.rejects(repository.readBillingProjection('not-a-uuid'), /actor ID is invalid/);
  assert.equal(called, false);

  const malformed = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({
      available: true, subscriptionAvailable: true, entitlementActive: true,
      subscription: { status: 'active', planVersionId: 'bad' },
      plan: { id: 'growth' }, aiCredits: {}, entries: [], totalEntries: 0,
    }),
  });
  await assert.rejects(malformed.readBillingProjection('123e4567-e89b-42d3-a456-426614174000'), /invalid subscription or plan data/);
});


test('billing projection rejects missing entitlement limits or feature maps instead of treating them as unlimited', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({
      available: true,
      subscriptionAvailable: true,
      entitlementActive: true,
      subscription: {
        status: 'active',
        planVersionId: '123e4567-e89b-42d3-a456-426614174002',
        billingInterval: 'monthly',
        trialUsed: false,
        trialStartedAt: null,
        trialEndsAt: null,
        currentPeriodStart: '2026-11-01T00:00:00.000Z',
        currentPeriodEnd: '2026-12-01T00:00:00.000Z',
        graceEndsAt: null,
        cancelAtPeriodEnd: false,
        cancelledAt: null,
        revision: 2,
      },
      plan: {
        id: 'growth', name: 'Growth', status: 'active', version: 3, currency: 'INR',
        monthlyPricePaise: 149900, annualPricePaise: 1499000,
        includedAiCredits: 600, trialDays: 14, entitlements: {},
      },
      aiCredits: {}, entries: [], totalEntries: 0,
    }),
  });
  await assert.rejects(
    repository.readBillingProjection('123e4567-e89b-42d3-a456-426614174000'),
    /invalid subscription or plan data/,
  );
});
