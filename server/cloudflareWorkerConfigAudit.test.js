import test from 'node:test';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { auditCloudflareWorkerConfig, evaluateProductionCutoverConfig, TENANT_ROUTE_FLAGS, WORKER_TARGETS } from '../scripts/audit-cloudflare-worker-config.mjs';

const productionTenant = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const previewTenant = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';

function makeWorker(role, overrides = {}) {
  const bindings = [];
  const addPlain = (name, text) => bindings.push({ name, type: 'plain_text', text });
  const addSecret = (name) => bindings.push({ name, type: 'secret_text' });
  if (role === 'production') {
    addPlain('RECRUITOS_DEPLOYMENT_ENVIRONMENT', 'production');
    addPlain('SUPABASE_URL', 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co');
    addPlain('RECRUITOS_TENANT_ID', productionTenant);
    addPlain('RECRUITOS_DISABLE_LEGACY_API_FALLBACK', 'false');
    addSecret('SUPABASE_SECRET_KEY');
    addSecret('RECRUITOS_DOCUMENT_ENCRYPTION_KEY');
    addSecret('RECRUITOS_SETUP_TOKEN');
  } else if (role === 'stable-preview') {
    addPlain('RECRUITOS_DEPLOYMENT_ENVIRONMENT', 'preview');
    addPlain('RECRUITOS_PREVIEW_SUPABASE_URL', 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co');
    addPlain('RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL', 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co');
    addPlain('RECRUITOS_PREVIEW_TENANT_ID', previewTenant);
    addPlain('RECRUITOS_TENANT_ID', productionTenant);
    addPlain('RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE', 'true');
    addPlain('RECRUITOS_PREVIEW_ALLOWED_ORIGINS', 'https://recruitos-platform-preview.recruitos-app.workers.dev');
    addPlain('RECRUITOS_DISABLE_LEGACY_API_FALLBACK', 'true');
    addPlain('RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED', 'true');
    for (const [, name] of TENANT_ROUTE_FLAGS) addPlain(name, 'false');
    addSecret('RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY');
    addSecret('RECRUITOS_PREVIEW_SETUP_TOKEN');
  } else {
    addPlain('SUPABASE_URL', 'https://recruitos-staging.invalid');
    addPlain('SUPABASE_SECRET_KEY', 'synthetic-placeholder');
    addPlain('RECRUITOS_SETUP_TOKEN', 'synthetic-placeholder');
    addPlain('RECRUITOS_DOCUMENT_ENCRYPTION_KEY', 'synthetic-placeholder');
    addPlain('RECRUITOS_DISABLE_LEGACY_API_FALLBACK', 'true');
    if (role === 'preserved-staging') {
      addPlain('RECRUITOS_WORKER_AUTH_ROUTES_ENABLED', 'true');
      addPlain('RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED', 'true');
      addPlain('RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED', 'true');
      addPlain('RECRUITOS_WORKER_TEAM_ROUTES_ENABLED', 'true');
      addPlain('RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED', 'true');
    }
  }
  for (const [name, value] of Object.entries(overrides.bindings || {})) {
    const index = bindings.findIndex((binding) => binding.name === name);
    if (index >= 0) bindings.splice(index, 1);
    bindings.push(value);
  }
  return {
    settings: { bindings },
    subdomain: { enabled: true, previews_enabled: false, ...(overrides.subdomain || {}) },
    deployments: { deployments: [{ id: role + '-deployment', created_on: '2026-12-01T00:00:00Z', source: 'api', annotations: { 'workers/message': role === 'stable-preview' ? 'Enable Preview auth-session routes after isolation' : '', 'workers/triggered_by': 'deployment' }, versions: [{ version_id: role + '-version', percentage: 100 }] }] },
  };
}

function mockFetch(fixtures) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), method: init?.method, authorization: init?.headers?.Authorization });
    assert.equal(init?.method, 'GET');
    const parts = new URL(url).pathname.split('/');
    const scriptsIndex = parts.indexOf('scripts');
    const name = decodeURIComponent(parts[scriptsIndex + 1]);
    const kind = parts[parts.length - 1];
    const worker = fixtures[name];
    if (!worker) return new Response(JSON.stringify({ success: false }), { status: 404 });
    const result = kind === 'settings' ? worker.settings : kind === 'subdomain' ? worker.subdomain : worker.deployments;
    return new Response(JSON.stringify({ success: true, result }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { fetchImpl, calls };
}

function fixtureSet(previewOverrides = {}) {
  return {
    recruitos: makeWorker('production'),
    'recruitos-platform-preview': makeWorker('stable-preview', previewOverrides),
    'recruitos-cutover-pr188-20261128-run11': makeWorker('preserved-cutover'),
    'recruitos-cutover-staging-20261128-r11': makeWorker('preserved-staging'),
  };
}

test('audit inventory matches the 13 Worker-native tenant route flags', () => {
  assert.deepEqual(TENANT_ROUTE_FLAGS.map(([, name]) => name), [
    'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED',
    'RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED',
    'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED',
    'RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED',
    'RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED',
    'RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED',
    'RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED',
    'RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED',
    'RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED',
    'RECRUITOS_WORKER_BACKUP_READ_ROUTES_ENABLED',
    'RECRUITOS_WORKER_LOCAL_AI_COMPAT_ROUTES_ENABLED',
    'RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED',
    'RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED',
  ]);
});
test('read-only audit accepts an isolated health-only Preview and records deployment evidence', async () => {
  const { fetchImpl, calls } = mockFetch(fixtureSet());
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.equal(report.auditMode, 'read-only');
  assert.equal(report.previewSafe, true);
  assert.deepEqual(report.blockers, []);
  assert.equal(report.stablePreview.deployment.versionId, 'stable-preview-version');
  assert.equal(report.stablePreview.deploymentEnvironment, 'preview');
  assert.equal(report.stablePreview.deploymentHistoryCount, 1);
  assert.equal(report.stablePreview.recentDeployments[0].messageMentionsRouteEnablement, true);
  assert.equal(JSON.stringify(report).includes('Enable Preview auth-session routes after isolation'), false);
  assert.ok(report.warnings.includes('stable_preview_deployment_history_contains_route_enablement_annotation'));
  assert.equal(report.stablePreview.enabledRouteFamilies.length, 0);
  assert.equal(report.stablePreview.routeFamiliesWithoutExplicitValue.length, 0);
  assert.equal(report.stablePreview.productionTenantReferenceMatchesProduction, true);
  assert.equal(report.production.supabaseProjectRef, 'bbbbbbbbbbbbbbbbbbbb');
  assert.equal(report.stablePreview.supabaseProjectRef, 'aaaaaaaaaaaaaaaaaaaa');
  assert.equal(report.stablePreview.productionSupabaseReferenceProjectRef, 'bbbbbbbbbbbbbbbbbbbb');
  assert.equal(calls.length, WORKER_TARGETS.length * 3);
  assert.ok(calls.every((call) => call.method === 'GET'));
  assert.ok(calls.every((call) => call.authorization === 'Bearer test-token'));
});

test('strict readiness detects shared database, enabled tenant routes and version Preview URLs', async () => {
  const fixtures = fixtureSet({
    bindings: {
      RECRUITOS_PREVIEW_SUPABASE_URL: { name: 'RECRUITOS_PREVIEW_SUPABASE_URL', type: 'plain_text', text: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co' },
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: { name: 'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED', type: 'plain_text', text: 'true' },
    },
    subdomain: { previews_enabled: true },
  });
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.equal(report.previewSafe, false);
  assert.ok(report.blockers.includes('stable_preview_shares_production_supabase_project'));
  assert.ok(report.blockers.includes('stable_preview_tenant_route_enabled:auth'));
  assert.ok(report.blockers.includes('stable_preview_version_preview_urls_enabled'));
});

test('Preview production-tenant reference must match the actual Production Worker tenant', async () => {
  const fixtures = fixtureSet({
    bindings: { RECRUITOS_TENANT_ID: { name: 'RECRUITOS_TENANT_ID', type: 'plain_text', text: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' } },
  });
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.equal(report.stablePreview.productionTenantReferenceMatchesProduction, false);
  assert.ok(report.blockers.includes('stable_preview_production_tenant_reference_mismatch'));
});

test('missing explicit route flags fail closed even when absent flags would default off', async () => {
  const fixtures = fixtureSet();
  fixtures['recruitos-platform-preview'].settings.bindings = fixtures['recruitos-platform-preview'].settings.bindings
    .filter((binding) => binding.name !== 'RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED');
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.ok(report.blockers.includes('stable_preview_route_flag_not_explicitly_false:documents'));
});

test('a missing version-Preview setting fails closed', async () => {
  const fixtures = fixtureSet();
  delete fixtures['recruitos-platform-preview'].subdomain.previews_enabled;
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.ok(report.blockers.includes('stable_preview_version_preview_setting_missing'));
});

test('secret-named Preview bindings must be secret_text and values are never included in reports', async () => {
  const fixtures = fixtureSet({
    bindings: {
      RECRUITOS_PREVIEW_SETUP_TOKEN: { name: 'RECRUITOS_PREVIEW_SETUP_TOKEN', type: 'plain_text', text: 'NEVER-EMIT-THIS-PLACEHOLDER' },
    },
  });
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.ok(report.blockers.includes('stable_preview_secret_binding_not_secret:RECRUITOS_PREVIEW_SETUP_TOKEN'));
  assert.equal(JSON.stringify(report).includes('NEVER-EMIT-THIS-PLACEHOLDER'), false);
});

test('Preview Supabase service key must use a secret binding type', async () => {
  const fixtures = fixtureSet({
    bindings: { RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: { name: 'RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY', type: 'plain_text', text: 'DO-NOT-EMIT' } },
  });
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.ok(report.blockers.includes('stable_preview_secret_binding_not_secret:RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY'));
  assert.equal(JSON.stringify(report).includes('DO-NOT-EMIT'), false);
});
test('preserved synthetic cutover Workers are reported without blocking a safe Preview', async () => {
  const { fetchImpl } = mockFetch(fixtureSet());
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.equal(report.previewSafe, true);
  assert.equal(report.preservedWorkers.length, 2);
  assert.ok(report.warnings.some((warning) => warning.includes('synthetic_upstream_and_plain_text_secret_named_bindings')));
  assert.ok(report.warnings.some((warning) => warning.includes('enabled_route_families')));
});

test('preserved workers.dev exposure, placeholder upstreams and plaintext secret bindings are explicit warnings', async () => {
  const { fetchImpl } = mockFetch(fixtureSet());
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  const cutover = 'recruitos-cutover-pr188-20261128-run11';
  const staging = 'recruitos-cutover-staging-20261128-r11';

  assert.equal(report.previewSafe, true);
  for (const name of [cutover, staging]) {
    assert.ok(report.warnings.includes(`preserved_worker_workers_dev_subdomain_enabled:${name}`));
    assert.ok(report.warnings.includes(`preserved_worker_synthetic_upstream:${name}`));
    assert.ok(report.warnings.some((warning) => warning.startsWith(`preserved_worker_secret_binding_not_secret:${name}:`)));
  }
  assert.ok(report.warnings.includes(`preserved_worker_public_tenant_routes_enabled:${staging}`));
  assert.equal(report.warnings.includes(`preserved_worker_public_tenant_routes_enabled:${cutover}`), false);
  assert.equal(JSON.stringify(report).includes('synthetic-placeholder'), false);
});

test('preserved Worker version Preview URLs are surfaced without changing stable Preview readiness', async () => {
  const fixtures = fixtureSet();
  fixtures['recruitos-cutover-pr188-20261128-run11'].subdomain.previews_enabled = true;
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });

  assert.equal(report.previewSafe, true);
  assert.ok(report.warnings.includes('preserved_worker_version_preview_urls_enabled:recruitos-cutover-pr188-20261128-run11'));
});

test('unavailable preserved Workers are warnings and do not hide Preview readiness', async () => {
  const fixtures = fixtureSet();
  delete fixtures['recruitos-cutover-staging-20261128-r11'];
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.equal(report.previewSafe, true);
  assert.ok(report.warnings.includes('preserved_worker_unavailable:recruitos-cutover-staging-20261128-r11'));
});

test('missing credentials fail before making any Cloudflare request', async () => {
  let calls = 0;
  await assert.rejects(auditCloudflareWorkerConfig({ accountId: '', apiToken: 'token', fetchImpl: async () => { calls += 1; } }), /CLOUDFLARE_ACCOUNT_ID/);
  await assert.rejects(auditCloudflareWorkerConfig({ accountId: 'account', apiToken: '', fetchImpl: async () => { calls += 1; } }), /CLOUDFLARE_API_TOKEN/);
  assert.equal(calls, 0);
});

test('required Worker API errors fail without echoing Cloudflare response bodies', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ success: false, errors: [{ message: 'PRIVATE-API-DETAIL' }] }), { status: 403 });
  await assert.rejects(
    auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl }),
    (error) => {
      assert.match(error.message, /HTTP 403/);
      assert.equal(error.message.includes('PRIVATE-API-DETAIL'), false);
      return true;
    },
  );
});


test('strict audit requires an explicit Production Supabase reference on stable Preview', async () => {
  const fixtures = fixtureSet({
    bindings: {
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL: {
        name: 'RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL',
        type: 'secret_text',
      },
    },
  });
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.ok(report.blockers.includes('stable_preview_production_supabase_reference_missing_or_invalid'));
});

test('strict audit blocks a Production Supabase reference that disagrees with the live Production Worker', async () => {
  const fixtures = fixtureSet({
    bindings: {
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL: {
        name: 'RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL',
        type: 'plain_text',
        text: 'https://wrong-production.supabase.co',
      },
    },
  });
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.ok(report.blockers.includes('stable_preview_production_supabase_reference_mismatch'));
});

test('strict audit independently identifies a Preview-to-Production database reference collision', async () => {
  const fixtures = fixtureSet({
    bindings: {
      RECRUITOS_PREVIEW_SUPABASE_URL: {
        name: 'RECRUITOS_PREVIEW_SUPABASE_URL',
        type: 'plain_text',
        text: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co',
      },
    },
  });
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.ok(report.blockers.includes('stable_preview_database_isolation_reference_collision'));
  assert.ok(report.blockers.includes('stable_preview_shares_production_supabase_project'));
});


test('strict readiness rejects custom Supabase domains because project identity cannot be proven from origin alone', async () => {
  const fixtures = fixtureSet({
    bindings: {
      RECRUITOS_PREVIEW_SUPABASE_URL: { name: 'RECRUITOS_PREVIEW_SUPABASE_URL', type: 'plain_text', text: 'https://preview-db.example.test' },
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL: { name: 'RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL', type: 'plain_text', text: 'https://production-db.example.test' },
    },
  });
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.equal(report.previewSafe, false);
  assert.ok(report.blockers.includes('stable_preview_supabase_project_reference_unverifiable'));
  assert.ok(report.blockers.includes('stable_preview_production_supabase_project_reference_unverifiable'));
});

test('strict readiness detects a shared project reference even if hostname comparison is not the only identity check', async () => {
  const fixtures = fixtureSet({
    bindings: {
      RECRUITOS_PREVIEW_SUPABASE_URL: { name: 'RECRUITOS_PREVIEW_SUPABASE_URL', type: 'plain_text', text: 'https://BBBBBBBBBBBBBBBBBBBB.supabase.co' },
    },
  });
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.equal(report.previewSafe, false);
  assert.ok(report.blockers.includes('stable_preview_database_isolation_project_reference_collision'));
  assert.ok(report.blockers.includes('stable_preview_shares_production_supabase_project_reference'));
});


test('strict readiness rejects a missing or non-Preview deployment environment marker', async () => {
  for (const value of ['', 'production', 'staging']) {
    const fixtures = fixtureSet({
      bindings: {
        RECRUITOS_DEPLOYMENT_ENVIRONMENT: {
          name: 'RECRUITOS_DEPLOYMENT_ENVIRONMENT',
          type: 'plain_text',
          text: value,
        },
      },
    });
    const { fetchImpl } = mockFetch(fixtures);
    const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
    assert.equal(report.previewSafe, false, value || 'missing');
    assert.ok(report.blockers.includes('stable_preview_deployment_environment_not_preview'));
  }
});

test('Production legacy API fallback is surfaced as a cutover warning without blocking safe Preview', async () => {
  const { fetchImpl } = mockFetch(fixtureSet());
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.equal(report.production.legacyFallbackDisabled, false);
  assert.equal(report.previewSafe, true);
  assert.ok(report.warnings.includes('production_legacy_api_fallback_not_disabled'));
});

test('Production legacy fallback warning clears only when its explicit disable flag is true', async () => {
  const fixtures = fixtureSet();
  const bindings = fixtures.recruitos.settings.bindings;
  const index = bindings.findIndex((binding) => binding.name === 'RECRUITOS_DISABLE_LEGACY_API_FALLBACK');
  assert.notEqual(index, -1);
  bindings[index] = { name: 'RECRUITOS_DISABLE_LEGACY_API_FALLBACK', type: 'plain_text', text: 'true' };
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.equal(report.production.legacyFallbackDisabled, true);
  assert.equal(report.warnings.includes('production_legacy_api_fallback_not_disabled'), false);
});



test('Production cutover configuration gate is separate from Preview readiness and blocks the observed unsafe preserved Workers', async () => {
  const { fetchImpl } = mockFetch(fixtureSet());
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });

  assert.equal(report.previewSafe, true);
  assert.equal(report.productionCutoverConfigReady, false);
  assert.ok(report.productionCutoverConfigBlockers.includes('production_legacy_api_fallback_not_disabled'));
  assert.ok(report.productionCutoverConfigBlockers.includes('preserved_worker_public_workers_dev_enabled:recruitos-cutover-pr188-20261128-run11'));
  assert.ok(report.productionCutoverConfigBlockers.includes('preserved_worker_secret_binding_not_secret:recruitos-cutover-pr188-20261128-run11:SUPABASE_SECRET_KEY'));
  assert.ok(report.productionCutoverConfigBlockers.includes('preserved_worker_enabled_tenant_routes:recruitos-cutover-staging-20261128-r11'));
});

test('Production Wrangler config explicitly pins the Production environment marker', async () => {
  const config = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
  assert.equal(config.vars?.RECRUITOS_DEPLOYMENT_ENVIRONMENT, 'production');
});

test('Production cutover configuration gate requires an explicit Production environment marker', () => {
  const production = {
    available: true,
    deploymentEnvironment: 'production',
    supabaseHost: 'cccccccccccccccccccc.supabase.co',
    supabaseProjectRef: 'cccccccccccccccccccc',
    tenantIdConfigured: true,
    legacyFallbackDisabled: true,
    legacyFallbackDisableExplicit: true,
    previewUrlsEnabled: false,
    previewUrlsExplicit: true,
    secretBindingTypeMismatches: [],
    requiredSecretBindingStates: [
      { name: 'SUPABASE_SECRET_KEY', configured: true },
      { name: 'RECRUITOS_DOCUMENT_ENCRYPTION_KEY', configured: true },
      { name: 'RECRUITOS_SETUP_TOKEN', configured: true },
    ],
  };
  assert.deepEqual(evaluateProductionCutoverConfig(production, []), []);
  for (const deploymentEnvironment of [undefined, '', 'preview', 'staging', 'prod', 'PRODUCTION ']) {
    const blockers = evaluateProductionCutoverConfig({ ...production, deploymentEnvironment }, []);
    assert.ok(blockers.includes('production_deployment_environment_not_production'), String(deploymentEnvironment));
  }
});

test('Production cutover configuration gate passes only for explicit fallback disable, canonical Supabase identity, tenant and required secrets', () => {
  const production = {
    available: true,
    deploymentEnvironment: 'production',
    supabaseHost: 'cccccccccccccccccccc.supabase.co',
    supabaseProjectRef: 'cccccccccccccccccccc',
    tenantIdConfigured: true,
    legacyFallbackDisabled: true,
    legacyFallbackDisableExplicit: true,
    previewUrlsEnabled: false,
    previewUrlsExplicit: true,
    secretBindingTypeMismatches: [],
    requiredSecretBindingStates: [
      { name: 'SUPABASE_SECRET_KEY', configured: true },
      { name: 'RECRUITOS_DOCUMENT_ENCRYPTION_KEY', configured: true },
      { name: 'RECRUITOS_SETUP_TOKEN', configured: true },
    ],
  };

  assert.deepEqual(evaluateProductionCutoverConfig(production, []), []);
});

test('Production cutover configuration gate rejects missing required secrets and implicit fallback state', () => {
  const production = {
    available: true,
    deploymentEnvironment: 'production',
    supabaseHost: 'cccccccccccccccccccc.supabase.co',
    supabaseProjectRef: 'cccccccccccccccccccc',
    tenantIdConfigured: true,
    legacyFallbackDisabled: false,
    legacyFallbackDisableExplicit: false,
    previewUrlsEnabled: false,
    previewUrlsExplicit: true,
    secretBindingTypeMismatches: ['RECRUITOS_DOCUMENT_ENCRYPTION_KEY'],
    requiredSecretBindingStates: [
      { name: 'SUPABASE_SECRET_KEY', configured: true },
      { name: 'RECRUITOS_DOCUMENT_ENCRYPTION_KEY', configured: false },
      { name: 'RECRUITOS_SETUP_TOKEN', configured: true },
    ],
  };

  const blockers = evaluateProductionCutoverConfig(production, []);
  assert.ok(blockers.includes('production_legacy_fallback_disable_flag_not_explicit'));
  assert.ok(blockers.includes('production_legacy_api_fallback_not_disabled'));
  assert.ok(blockers.includes('production_secret_binding_not_secret:RECRUITOS_DOCUMENT_ENCRYPTION_KEY'));
  assert.ok(blockers.includes('production_required_secret_missing_or_not_secret:RECRUITOS_DOCUMENT_ENCRYPTION_KEY'));
});

test('Production cutover configuration gate rejects enabled or unverifiable preserved Workers', () => {
  const production = {
    available: true,
    deploymentEnvironment: 'production',
    supabaseHost: 'cccccccccccccccccccc.supabase.co',
    supabaseProjectRef: 'cccccccccccccccccccc',
    tenantIdConfigured: true,
    legacyFallbackDisabled: true,
    legacyFallbackDisableExplicit: true,
    previewUrlsEnabled: false,
    previewUrlsExplicit: true,
    secretBindingTypeMismatches: [],
    requiredSecretBindingStates: [
      { name: 'SUPABASE_SECRET_KEY', configured: true },
      { name: 'RECRUITOS_DOCUMENT_ENCRYPTION_KEY', configured: true },
      { name: 'RECRUITOS_SETUP_TOKEN', configured: true },
    ],
  };
  const preserved = [{
    name: 'recruitos-cutover-staging-20261128-r11',
    available: true,
    subdomainEnabled: true,
    previewUrlsExplicit: true,
    previewUrlsEnabled: false,
    syntheticSupabaseHost: true,
    secretBindingTypeMismatches: ['SUPABASE_SECRET_KEY'],
    enabledRouteFamilies: ['auth', 'workspace'],
  }];

  const blockers = evaluateProductionCutoverConfig(production, preserved);
  assert.ok(blockers.includes('preserved_worker_public_workers_dev_enabled:recruitos-cutover-staging-20261128-r11'));
  assert.ok(blockers.includes('preserved_worker_synthetic_upstream:recruitos-cutover-staging-20261128-r11'));
  assert.ok(blockers.includes('preserved_worker_secret_binding_not_secret:recruitos-cutover-staging-20261128-r11:SUPABASE_SECRET_KEY'));
  assert.ok(blockers.includes('preserved_worker_enabled_tenant_routes:recruitos-cutover-staging-20261128-r11'));
});

test('Production cutover configuration gate blocks version Preview URLs and missing Production identity', () => {
  const production = {
    available: true,
    deploymentEnvironment: 'production',
    supabaseHost: null,
    supabaseProjectRef: null,
    tenantIdConfigured: false,
    legacyFallbackDisabled: true,
    legacyFallbackDisableExplicit: true,
    previewUrlsEnabled: true,
    previewUrlsExplicit: true,
    secretBindingTypeMismatches: [],
    requiredSecretBindingStates: [],
  };

  const blockers = evaluateProductionCutoverConfig(production, []);
  assert.ok(blockers.includes('production_supabase_project_reference_unverifiable'));
  assert.ok(blockers.includes('production_tenant_id_missing'));
  assert.ok(blockers.includes('production_version_preview_urls_enabled'));
});
