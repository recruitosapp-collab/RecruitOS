import test from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { createSessionRepository } from './sessionStore.js'

const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-session-secret',
  tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
  cryptoImpl: webcrypto,
  now: () => new Date('2026-11-24T10:00:00.000Z'),
}
const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566'

test('creates a random bearer token but persists only its SHA-256 digest', async () => {
  let captured
  const requests = [];
  const repository = createSessionRepository({
    ...config,
    fetchImpl: async (url, init = {}) => {
      const parsed = new URL(url);
      requests.push({ url: parsed, init });
      if (parsed.pathname.endsWith('/workspace_memberships')) return Response.json([{ tenant_id: config.tenantId, user_id: userId, status: 'active' }]);
      captured = { init, body: JSON.parse(init.body) };
      return new Response(null, { status: 201 });
    },
  })
  const session = await repository.create(userId)
  assert.equal(session.token.length, 43)
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url.pathname, '/rest/v1/workspace_memberships');
  assert.equal(requests[0].url.searchParams.get('tenant_id'), `eq.${config.tenantId}`);
  assert.equal(requests[0].url.searchParams.get('user_id'), `eq.${userId}`);
  assert.equal(requests[0].url.searchParams.get('status'), 'eq.active');
  assert.equal(requests[0].url.searchParams.get('select'), 'tenant_id,user_id,status');
  assert.equal(captured.body.tenant_id, config.tenantId)
  assert.equal(captured.body.user_id, userId)
  assert.match(captured.body.token_hash, /^[a-f0-9]{64}$/)
  assert.notEqual(captured.body.token_hash, session.token)
  assert.equal(captured.body.expires_at, '2026-11-24T18:00:00.000Z')
  assert.equal(captured.init.headers.Authorization, `Bearer ${config.serviceRoleKey}`)
})

test('looks up only a live session inside the configured tenant', async () => {
  let requested;
  let membershipRequested;
  const repository = createSessionRepository({
    ...config,
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      if (parsed.pathname.endsWith('/workspace_memberships')) {
        membershipRequested = parsed;
        return Response.json([{ tenant_id: config.tenantId, user_id: userId, status: 'active' }]);
      }
      requested = parsed;
      return Response.json([{ user_id: userId, expires_at: '2026-11-24T11:00:00.000Z' }]);
    },
  })
  const session = await repository.get('a'.repeat(43))
  assert.deepEqual(session, { userId, expiresAt: Date.parse('2026-11-24T11:00:00.000Z') })
  assert.equal(requested.searchParams.get('tenant_id'), `eq.${config.tenantId}`)
  assert.equal(requested.searchParams.get('expires_at'), 'gt.2026-11-24T10:00:00.000Z')
  assert.match(requested.searchParams.get('token_hash'), /^eq\.[a-f0-9]{64}$/);
  assert.equal(membershipRequested.searchParams.get('tenant_id'), `eq.${config.tenantId}`);
  assert.equal(membershipRequested.searchParams.get('user_id'), `eq.${userId}`);
  assert.equal(membershipRequested.searchParams.get('status'), 'eq.active')
})

test('returns null for malformed tokens or absent sessions', async () => {
  let calls = 0
  const repository = createSessionRepository({ ...config, fetchImpl: async () => { calls += 1; return Response.json([]) } })
  assert.equal(await repository.get('short'), null)
  assert.equal(calls, 0)
  assert.equal(await repository.get('b'.repeat(43)), null)
  assert.equal(calls, 1)
})

test('revokes a token or all sessions for one user without crossing tenants', async () => {
  const requests = []
  const repository = createSessionRepository({
    ...config,
    fetchImpl: async (url, init) => { requests.push({ url: new URL(url), init }); return new Response(null, { status: 204 }) },
  })
  await repository.revoke('c'.repeat(43))
  await repository.revokeUser(userId)
  assert.equal(requests[0].init.method, 'DELETE')
  assert.equal(requests[0].url.searchParams.get('tenant_id'), `eq.${config.tenantId}`)
  assert.match(requests[0].url.searchParams.get('token_hash'), /^eq\.[a-f0-9]{64}$/)
  assert.equal(requests[1].url.searchParams.get('user_id'), `eq.${userId}`)
  assert.equal(requests[1].url.searchParams.get('tenant_id'), `eq.${config.tenantId}`)
})

test('rejects invalid configuration and never includes upstream bodies in errors', async () => {
  assert.throws(() => createSessionRepository({ ...config, tenantId: 'wrong' }), /tenant ID/)
  assert.throws(() => createSessionRepository({ ...config, serviceRoleKey: '' }), /service key/)
  assert.throws(() => createSessionRepository({ ...config, supabaseUrl: 'http://localhost:54321' }), /HTTPS project origin/)
  const repository = createSessionRepository({ ...config, fetchImpl: async () => new Response('sensitive details', { status: 500 }) })
  await assert.rejects(repository.get('d'.repeat(43)), (error) => {
    assert.match(error.message, /HTTP 500/)
    assert.equal(error.message.includes('sensitive details'), false)
    return true
  })
})

test('enforces a bounded session lifetime', async () => {
  const repository = createSessionRepository({ ...config, fetchImpl: async () => new Response(null, { status: 201 }) })
  await assert.rejects(repository.create(userId, 1000), /lifetime is invalid/)
  await assert.rejects(repository.create(userId, 31 * 24 * 60 * 60 * 1000), /lifetime is invalid/)
})


test('refuses to create a durable session without active membership', async () => {
  let sessionInsertCalls = 0;
  let membershipRequested;
  const repository = createSessionRepository({
    ...config,
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      if (parsed.pathname.endsWith('/workspace_memberships')) {
        membershipRequested = parsed;
        return Response.json([]);
      }
      sessionInsertCalls += 1;
      return new Response(null, { status: 201 });
    },
  });
  await assert.rejects(repository.create(userId), /active workspace membership is required/);
  assert.equal(sessionInsertCalls, 0);
  assert.equal(membershipRequested.searchParams.get('tenant_id'), `eq.${config.tenantId}`);
});

test('revokes an otherwise live session when membership is no longer active', async () => {
  let membershipRequested;
  let revoked = false;
  const repository = createSessionRepository({
    ...config,
    fetchImpl: async (url, init = {}) => {
      const parsed = new URL(url);
      if (parsed.pathname.endsWith('/workspace_memberships')) {
        membershipRequested = parsed;
        return Response.json([]);
      }
      if (init.method === 'DELETE') {
        revoked = true;
        return new Response(null, { status: 204 });
      }
      return Response.json([{ user_id: userId, expires_at: '2026-11-24T11:00:00.000Z' }]);
    },
  });
  const session = await repository.get('e'.repeat(43));
  assert.equal(session, null);
  assert.equal(revoked, true);
  assert.equal(membershipRequested.searchParams.get('tenant_id'), `eq.${config.tenantId}`);
  assert.equal(membershipRequested.searchParams.get('user_id'), `eq.${userId}`);
});



test('rejects an active membership row returned for a different tenant', async () => {
  let sessionInsertCalls = 0;
  const repository = createSessionRepository({
    ...config,
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      if (parsed.pathname.endsWith('/workspace_memberships')) {
        return Response.json([{ tenant_id: '33333333-3333-4333-8333-333333333333', user_id: userId, status: 'active' }]);
      }
      sessionInsertCalls += 1;
      return new Response(null, { status: 201 });
    },
  });
  await assert.rejects(repository.create(userId), /active workspace membership is required/);
  assert.equal(sessionInsertCalls, 0);
});



test('prepares a one-time session token and digest without persisting before owner bootstrap', async () => {
  let calls = 0;
  const repository = createSessionRepository({
    ...config,
    fetchImpl: async () => { calls += 1; throw new Error('preparation must not write to Supabase'); },
  });
  const prepared = await repository.prepare(8 * 60 * 60 * 1000);
  assert.equal(prepared.token.length, 43);
  assert.match(prepared.tokenHash, /^[a-f0-9]{64}$/);
  assert.notEqual(prepared.tokenHash, prepared.token);
  assert.equal(prepared.expiresAt, '2026-11-24T18:00:00.000Z');
  assert.equal(calls, 0);
});
