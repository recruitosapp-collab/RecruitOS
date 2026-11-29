import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handlePublicApiRoute, PUBLIC_API_SCOPES, WEBHOOK_EVENT_REGISTRY } from './publicApiRoutes.js';

const credentialsSql = readFileSync(new URL('../supabase/migrations/20261128160000_recruitos_public_api_credentials.sql', import.meta.url), 'utf8');
const webhooksSql = readFileSync(new URL('../supabase/migrations/20261128161000_recruitos_webhook_delivery.sql', import.meta.url), 'utf8');
const outboxSql = readFileSync(new URL('../supabase/migrations/20261128162000_recruitos_webhook_workspace_outbox_trigger.sql', import.meta.url), 'utf8');
const integrationGuide = readFileSync(new URL('../docs/RecruitOS-Public-API-and-Webhooks.md', import.meta.url), 'utf8');
const openApiSpec = readFileSync(new URL('../docs/openapi/recruitos-v1.yaml', import.meta.url), 'utf8');

function quotedValues(fragment) {
  return [...fragment.matchAll(/'([^']+)'/g)].map((match) => match[1]);
}

function apiContext() {
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const keyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  return {
    env: {},
    isPreview: false,
    runtimeTenantId: tenantId,
    cryptoImpl: globalThis.crypto,
    now: () => Date.now(),
    repository: {
      authenticateCredential: async () => ({
        tenant_id: tenantId,
        key_id: keyId,
        scopes: ['requirements:read'],
        role_id: 'owner',
        rate_limit_per_minute: 60,
        environment: 'production',
      }),
      consumeRateLimit: async () => ({
        allowed: true,
        remaining: 59,
        retry_after_seconds: 60,
        reset_at: new Date(Date.now() + 60_000).toISOString(),
      }),
    },
    createStoresForTenant: () => ({
      readStore: async (key) => {
        if (key === 'roles') return [{ id: 'owner', active: true, modules: ['Requirements'] }];
        if (key === 'workspace') return { requirements: [{ id: 'req-1', title: 'SDR', status: 'Open' }] };
        if (key === 'settings') return {};
        return [];
      },
    }),
  };
}

test('JavaScript, SQL constraint and SQL enqueue RPC share one exact webhook event registry', () => {
  const constraint = webhooksSql.match(/constraint recruitos_webhook_event_type_check check\s*\(event_type in\s*\(([\s\S]*?)\)\s*\)/i);
  assert.ok(constraint, 'webhook event type CHECK constraint must exist');
  const sqlConstraintEvents = quotedValues(constraint[1]);

  const enqueueStart = webhooksSql.indexOf('create or replace function public.recruitos_enqueue_webhook_event');
  assert.notEqual(enqueueStart, -1, 'transactional enqueue RPC must exist');
  const enqueueSql = webhooksSql.slice(enqueueStart, webhooksSql.indexOf('$function$;', enqueueStart));
  const allowed = enqueueSql.match(/v_allowed text\[\] := array\[([\s\S]*?)\];/i);
  assert.ok(allowed, 'enqueue RPC must have an explicit event allowlist');

  const javascriptEvents = WEBHOOK_EVENT_REGISTRY.map((item) => item.type);
  assert.equal(new Set(javascriptEvents).size, javascriptEvents.length, 'JavaScript event types must be unique');
  assert.deepEqual(sqlConstraintEvents, javascriptEvents);
  assert.deepEqual(quotedValues(allowed[1]), javascriptEvents);
});

test('public API scopes match the database credential allowlist', () => {
  const allowed = credentialsSql.match(/v_allowed_scopes text\[\] := array\[([\s\S]*?)\];/i);
  assert.ok(allowed, 'credential creation RPC must declare its scope allowlist');
  assert.deepEqual(quotedValues(allowed[1]), PUBLIC_API_SCOPES);
});

test('outbox trigger emits only registered event types and keeps payload fields minimized', () => {
  const emittedEvents = [...outboxSql.matchAll(/'([a-z]+(?:\.[a-z_]+)+)'/g)].map((match) => match[1]);
  const registered = new Set(WEBHOOK_EVENT_REGISTRY.map((item) => item.type));
  // webhook.revoked is an integration audit action in the membership trigger, not a delivered event.
  const lifecycleEvents = emittedEvents.filter((eventType) => eventType !== 'webhook.revoked');
  assert.ok(lifecycleEvents.length > 0, 'outbox trigger must declare lifecycle events');
  for (const eventType of lifecycleEvents) assert.ok(registered.has(eventType), 'unregistered outbox event: ' + eventType);

  const payload = outboxSql.match(/jsonb_build_object\(\s*'id', v_id,[\s\S]*?\n\s*\)\s*\n\s*\);/);
  assert.ok(payload, 'outbox payload projection must remain explicit');
  const payloadKeys = [...payload[0].matchAll(/^\s*'([a-z_]+)'\s*,/gm)].map((match) => match[1]);
  assert.deepEqual(payloadKeys, ['id', 'changed_fields', 'status', 'stage', 'client_id', 'requirement_id', 'candidate_id']);
  assert.doesNotMatch(payload[0], /email|phone|resume|document|address|gstin|secret|token|password/i);
});

test('integration guide event list matches the Worker registry', () => {
  const section = integrationGuide.split('The initial event types are:')[1]?.split('\n\n')[1] || '';
  const documented = [...section.matchAll(/[a-z]+(?:\.[a-z_]+)+/g)].map((match) => match[0]);
  assert.deepEqual(documented, WEBHOOK_EVENT_REGISTRY.map((item) => item.type));
});

test('public API rejects repeated pagination and filter parameters instead of accepting ambiguous values', async () => {
  const keyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const bearer = 'Bearer ros_live_' + keyId + '_' + 'a'.repeat(43);
  const cases = [
    'page=1&page=2',
    'per_page=10&per_page=20',
    'q=SDR&q=recruiter',
    'status=Open&status=Closed',
    'client_id=client-a&client_id=client-b',
    'requirement_id=req-a&requirement_id=req-b',
  ];
  for (const query of cases) {
    const request = new Request('https://api.recruitos.test/api/v1/requirements?' + query, {
      headers: { Authorization: bearer },
    });
    const response = await handlePublicApiRoute(request, apiContext());
    assert.equal(response.status, 400, query);
    const body = await response.json();
    assert.equal(body.error.code, 'INVALID_QUERY', query);
  }
});

test('public API still accepts a valid single-valued filter set', async () => {
  const keyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const bearer = 'Bearer ros_live_' + keyId + '_' + 'a'.repeat(43);
  const request = new Request('https://api.recruitos.test/api/v1/requirements?page=1&per_page=10&q=SDR&status=Open', {
    headers: { Authorization: bearer },
  });
  const response = await handlePublicApiRoute(request, apiContext());
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.pagination.total, 1);
  assert.equal(body.data[0].id, 'req-1');
});


test('public API detail routes reject unsupported query parameters and malformed path identifiers', async () => {
  const keyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const bearer = 'Bearer ros_live_' + keyId + '_' + 'a'.repeat(43);

  const validDetail = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/requirements/req-1', {
    headers: { Authorization: bearer },
  }), apiContext());
  assert.equal(validDetail.status, 200);
  assert.equal((await validDetail.json()).data.id, 'req-1');

  for (const query of ['?include=contacts', '?status=Open', '?page=1&page=2']) {
    let storeReads = 0;
    const context = apiContext();
    const createStoresForTenant = context.createStoresForTenant;
    context.createStoresForTenant = (tenantId) => {
      const stores = createStoresForTenant(tenantId);
      return { readStore: async (key) => { storeReads += 1; return stores.readStore(key); } };
    };
    const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/requirements/req-1' + query, {
      headers: { Authorization: bearer },
    }), context);
    assert.equal(response.status, 400, query);
    assert.equal((await response.json()).error.code, 'INVALID_QUERY', query);
    assert.equal(storeReads, 0, 'invalid detail queries must be rejected before tenant data reads');
  }

  for (const identifier of ['%2F..%2Fsecret', '%5C..%5Csecret', '%00', 'a'.repeat(257)]) {
    let storeReads = 0;
    const context = apiContext();
    const createStoresForTenant = context.createStoresForTenant;
    context.createStoresForTenant = (tenantId) => {
      const stores = createStoresForTenant(tenantId);
      return { readStore: async (key) => { storeReads += 1; return stores.readStore(key); } };
    };
    const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/requirements/' + identifier, {
      headers: { Authorization: bearer },
    }), context);
    assert.equal(response.status, 400, identifier.slice(0, 40));
    assert.equal((await response.json()).error.code, 'INVALID_ID', identifier.slice(0, 40));
    assert.equal(storeReads, 0, 'invalid detail identifiers must be rejected before tenant data reads');
  }
});


test('OpenAPI pagination and candidate-search scope match the Worker contract', () => {
  assert.match(openApiSpec, /maximum: 500001/);
  assert.match(openApiSpec, /Candidate text search also requires candidates:pii:read/);
  assert.match(openApiSpec, /Candidate-name text search requires candidates:pii:read/);
});
