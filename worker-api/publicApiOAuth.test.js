import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { handlePublicApiRoute } from './publicApiRoutes.js';
import { resolveEnabledRouteConfig } from './routeConfig.js';
import { isWorkerOnlyPublicApiPath, legacyApiFallbackDisabledResponse } from './legacyFallback.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const clientId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const tokenId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const clientSecret = 'c'.repeat(43);
const tokenSecret = 'd'.repeat(43);
const nowValue = Date.parse('2026-11-29T12:00:00.000Z');

function basic(value = clientSecret) {
  return 'Basic ' + Buffer.from(clientId + ':' + value, 'utf8').toString('base64');
}

function request(body = 'grant_type=client_credentials', headers = {}) {
  return new Request('https://api.recruitos.test/api/integrations/oauth/token', {
    method: 'POST',
    headers: {
      Authorization: basic(),
      'Content-Type': 'application/x-www-form-urlencoded',
      ...headers,
    },
    body,
  });
}

function makeContext(overrides = {}) {
  const calls = {};
  const repository = {
    issueOAuthAccessToken: async (input) => {
      calls.issue = input;
      return {
        id: input.tokenId,
        scopes: input.scopes || ['requirements:read', 'candidates:read'],
        expires_at: input.expiresAt,
        rate_limit_per_minute: 60,
        remaining: 58,
        reset_at: new Date(nowValue + 60_000).toISOString(),
      };
    },
    authenticateCredential: async (input) => {
      calls.auth = input;
      return {
        tenant_id: tenantId,
        key_id: tokenId,
        scopes: ['requirements:read'],
        role_id: 'owner',
        rate_limit_per_minute: 60,
        environment: 'production',
      };
    },
    consumeRateLimit: async () => ({ allowed: true, remaining: 59, retry_after_seconds: 60, reset_at: new Date(nowValue + 60_000).toISOString() }),
  };
  return {
    repository,
    cryptoImpl: globalThis.crypto,
    now: () => nowValue,
    isPreview: false,
    runtimeTenantId: tenantId,
    createStoresForTenant: () => ({
      readStore: async (key) => key === 'roles'
        ? [{ id: 'owner', active: true, modules: ['Requirements'] }]
        : key === 'workspace'
          ? { requirements: [{ id: 'req-1', title: 'SDR', status: 'Open' }] }
          : {},
    }),
    env: {},
    calls,
    ...overrides,
  };
}

test('OAuth client credentials exchange returns a short-lived hashed opaque bearer token', async () => {
  const context = makeContext();
  const response = await handlePublicApiRoute(request('grant_type=client_credentials&scope=requirements%3Aread'), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.match(body.access_token, /^ros_oauth_[0-9a-f-]{36}_[A-Za-z0-9_-]{43}$/);
  assert.equal(body.token_type, 'Bearer');
  assert.equal(body.expires_in, 3600);
  assert.equal(body.scope, 'requirements:read');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('pragma'), 'no-cache');
  assert.equal(context.calls.issue.clientId, clientId);
  assert.match(context.calls.issue.clientSecretHash, /^[0-9a-f]{64}$/);
  assert.equal(context.calls.issue.clientSecretHash.includes(clientSecret), false);
  assert.match(context.calls.issue.tokenSecretHash, /^[0-9a-f]{64}$/);
  // Base64url secrets may contain underscores; extract the complete secret after the fixed UUID segment.
  const tokenSecret = body.access_token.match(/^ros_oauth_[0-9a-f-]{36}_([A-Za-z0-9_-]{43})$/)?.[1];
  assert.ok(tokenSecret);
  assert.equal(context.calls.issue.tokenSecretHash.includes(tokenSecret), false);
  assert.equal(context.calls.issue.environment, 'production');
  assert.equal(context.calls.issue.scopes[0], 'requirements:read');
});

test('OAuth scope omission delegates to the client grant and returns the granted scope', async () => {
  const context = makeContext();
  const response = await handlePublicApiRoute(request(), context);
  assert.equal(response.status, 200);
  assert.equal(context.calls.issue.scopes, null);
  assert.equal((await response.json()).scope, 'requirements:read candidates:read');
});

test('OAuth rejects duplicate, unknown and oversized form parameters before persistence', async () => {
  for (const body of [
    'grant_type=client_credentials&grant_type=client_credentials',
    'grant_type=client_credentials&client_secret=leaked',
    'grant_type=client_credentials&scope=' + 'a'.repeat(501),
  ]) {
    const context = makeContext();
    const response = await handlePublicApiRoute(request(body), context);
    assert.ok([400, 413].includes(response.status));
    assert.equal(context.calls.issue, undefined);
  }
});

test('OAuth requires Basic client authentication and rejects browser-origin requests', async () => {
  const missing = await handlePublicApiRoute(request('grant_type=client_credentials', { Authorization: 'Bearer bad' }), makeContext());
  assert.equal(missing.status, 401);
  assert.equal((await missing.json()).error, 'invalid_client');

  const browser = await handlePublicApiRoute(request('grant_type=client_credentials', { Origin: 'https://browser.example' }), makeContext());
  assert.equal(browser.status, 400);
  assert.equal((await browser.json()).error, 'invalid_request');
});

test('OAuth rejects missing/unsupported grants and scopes before client persistence', async () => {
  const missingContext = makeContext();
  const missing = await handlePublicApiRoute(request(''), missingContext);
  assert.equal(missing.status, 400);
  assert.equal((await missing.json()).error, 'invalid_request');
  assert.equal(missingContext.calls.issue, undefined);

  const grantContext = makeContext();
  const grant = await handlePublicApiRoute(request('grant_type=password'), grantContext);
  assert.equal(grant.status, 400);
  assert.equal((await grant.json()).error, 'unsupported_grant_type');
  assert.equal(grantContext.calls.issue, undefined);

  const scopeContext = makeContext();
  const scope = await handlePublicApiRoute(request('grant_type=client_credentials&scope=admin%3Awrite'), scopeContext);
  assert.equal(scope.status, 400);
  assert.equal((await scope.json()).error, 'invalid_scope');
  assert.equal(scopeContext.calls.issue, undefined);
});

test('OAuth maps inactive clients and rate limiting without exposing credentials', async () => {
  const invalid = makeContext({ repository: { issueOAuthAccessToken: async () => null } });
  const invalidResponse = await handlePublicApiRoute(request(), invalid);
  assert.equal(invalidResponse.status, 401);
  assert.equal((await invalidResponse.text()).includes(clientSecret), false);

  const limited = makeContext({ repository: {
    issueOAuthAccessToken: async () => ({
      error: 'rate_limited', limit: 60, remaining: 0, retry_after_seconds: 18,
    }),
  } });
  const limitedResponse = await handlePublicApiRoute(request(), limited);
  assert.equal(limitedResponse.status, 429);
  assert.equal(limitedResponse.headers.get('retry-after'), '18');
});

test('OAuth enforces the bounded form body, content type and query-free endpoint', async () => {
  const wrongType = await handlePublicApiRoute(request('grant_type=client_credentials', { 'Content-Type': 'application/json' }), makeContext());
  assert.equal(wrongType.status, 400);

  const oversized = await handlePublicApiRoute(request('x'.repeat(5000)), makeContext());
  assert.equal(oversized.status, 413);

  const query = new Request('https://api.recruitos.test/api/integrations/oauth/token?scope=requirements%3Aread', {
    method: 'POST',
    headers: { Authorization: basic(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  const queryResponse = await handlePublicApiRoute(query, makeContext());
  assert.equal(queryResponse.status, 400);
});

test('OAuth token lifetime follows the database/client expiry and Preview binding', async () => {
  const shortLived = makeContext({
    repository: {
      issueOAuthAccessToken: async (input) => ({
        id: input.tokenId,
        scopes: ['requirements:read'],
        expires_at: new Date(nowValue + 15 * 60 * 1000).toISOString(),
        rate_limit_per_minute: 60,
        remaining: 59,
      }),
    },
  });
  const shortResponse = await handlePublicApiRoute(request(), shortLived);
  assert.equal(shortResponse.status, 200);
  assert.equal((await shortResponse.json()).expires_in, 900);

  const preview = makeContext({ isPreview: true });
  const previewResponse = await handlePublicApiRoute(request(), preview);
  assert.equal(previewResponse.status, 200);
  assert.equal(preview.calls.issue.environment, 'preview');
});

test('OAuth persistence failure fails closed with a non-sensitive server error', async () => {
  const context = makeContext({ repository: { issueOAuthAccessToken: async () => { throw new Error('secret must not escape'); } } });
  const response = await handlePublicApiRoute(request(), context);
  assert.equal(response.status, 503);
  assert.equal((await response.text()).includes(clientSecret), false);
});

test('issued OAuth access tokens authenticate through the existing versioned Bearer path', async () => {
  const context = makeContext();
  const token = 'ros_oauth_' + tokenId + '_' + tokenSecret;
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/requirements', {
    headers: { Authorization: 'Bearer ' + token },
  }), context);
  assert.equal(response.status, 200);
  assert.equal(context.calls.auth.credentialType, 'oauth_access_token');
  assert.equal(context.calls.auth.environment, 'production');
  assert.equal((await response.json()).data[0].id, 'req-1');
});

test('OAuth token endpoint is registered as POST only in the existing default-off public API family', () => {
  const env = {
    RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED: 'true',
    SUPABASE_URL: 'https://project.supabase.co',
    SUPABASE_SECRET_KEY: 'server-only-test-key',
    RECRUITOS_TENANT_ID: tenantId,
  };
  const post = resolveEnabledRouteConfig({ pathname: '/api/integrations/oauth/token', method: 'POST', env });
  assert.equal(post.group, 'public-api');
  assert.equal(post.methodAllowed, true);
  assert.equal(post.ready, true);
  const get = resolveEnabledRouteConfig({ pathname: '/api/integrations/oauth/token', method: 'GET', env });
  assert.equal(get.group, 'public-api');
  assert.equal(get.methodAllowed, false);
  const disabled = resolveEnabledRouteConfig({
    pathname: '/api/integrations/oauth/token',
    method: 'POST',
    env: { ...env, RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED: 'false' },
  });
  assert.equal(disabled.group, 'public-api');
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.methodAllowed, true);
  assert.equal(disabled.ready, false);
});

test('OAuth token endpoint remains Worker-only and never falls through to the legacy proxy', async () => {
  const path = '/api/integrations/oauth/token';
  assert.equal(isWorkerOnlyPublicApiPath(path), true);
  const response = legacyApiFallbackDisabledResponse(new Request('https://api.recruitos.test' + path), {});
  assert.equal(response.status, 501);
  assert.equal((await response.json()).code, 'WORKER_PUBLIC_API_NOT_ENABLED');
});

test('OAuth migration binds access tokens to their client and cascades client revocation', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261129182000_recruitos_oauth_client_credentials.sql', import.meta.url), 'utf8');
  assert.match(migration, /client_key_id uuid/);
  assert.match(migration, /recruitos_public_api_keys_client_binding_check/);
  assert.match(migration, /recruitos_issue_oauth_access_token/);
  assert.match(migration, /oauth_access_token\.issued/);
  assert.match(migration, /recruitos_revoke_oauth_tokens_for_client/);
  assert.match(migration, /client_key_id = new\.id/);
  assert.match(migration, /credential_type = 'api_key'/);
  assert.match(migration, /secret_hash/);
  assert.match(migration, /v_client\.scopes @> v_scopes/);
  assert.match(migration, /role_key = 'owner'/);
  assert.match(migration, /client\.environment = k\.environment/);
  assert.match(migration, /client\.created_by = k\.created_by/);
  assert.match(migration, /now\(\) \+ interval '1 hour'/);
});

test('authoritative PRD records OAuth issuance as implemented but still default-off pending validation', async () => {
  const prd = await readFile(new URL('../docs/RecruitOS-PRD-v1.0.txt', import.meta.url), 'utf8');
  assert.match(prd, /OAuth 2\.0 client_credentials token exchange is implemented/);
  assert.match(prd, /remains default-off/);
  assert.doesNotMatch(prd, /do not claim OAuth issuance is implemented/);
});

test('OAuth repository adapter only exposes the dedicated token issuance RPC', async () => {
  const source = await readFile(new URL('./publicApiRepository.js', import.meta.url), 'utf8');
  assert.match(source, /'recruitos_issue_oauth_access_token'/);
  assert.match(source, /issueOAuthAccessToken:/);
  assert.doesNotMatch(source, /client_secret\s*:/i);
});
