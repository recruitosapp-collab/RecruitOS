import test from 'node:test';
import assert from 'node:assert/strict';
import { auditCloudflareWorkerConfig, TENANT_ROUTE_FLAGS, WORKER_TARGETS } from '../scripts/audit-cloudflare-worker-config.mjs';

const productionTenant = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const previewTenant = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';

function makeWorker(role, overrides = {}) {
  const bindings = [];
  const addPlain = (name, text) => bindings.push({ name, type: 'plain_text', text });
  const addSecret = (name) => bindings.push({ name, type: 'secret_text' });
  if (role === 'production') {
    addPlain('SUPABASE_URL', 'https://production.supabase.co');
    addPlain('RECRUITOS_TENANT_ID', productionTenant);
    addPlain('RECRUITOS_DISABLE_LEGACY_API_FALLBACK', 'false');
    addSecret('SUPABASE_SECRET_KEY');
    addSecret('RECRUITOS_DOCUMENT_ENCRYPTION_KEY');
    addSecret('RECRUITOS_SETUP_TOKEN');
  } else if (role === 'stable-preview') {
    addPlain('RECRUITOS_PREVIEW_SUPABASE_URL', 'https://preview.supabase.co');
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
    addPlain('RECRUITOS_WORKER_AUTH_ROUTES_ENABLED', 'true');
  }
  for (const [name, value] of Object.entries(overrides.bindings || {})) {
    const index = bindings.findIndex((binding) => binding.name === name);
    if (index >= 0) bindings.splice(index, 1);
    bindings.push(value);
  }
  return {
    settings: { bindings },
    subdomain: { enabled: true, previews_enabled: false, ...(overrides.subdomain || {}) },
    deployments: { deployments: [{ id: `${role}-deployment`, created_on: '2026-12-01T00:00:00Z', versions: [{ version_id: `${role}-version`, percentage: 100 }] }] },
  };
}

function mockFetch(fixtures) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), method: init?.method, authorization: init?.headers?.Authorization });
    assert.equal(init?.method, 'GET');
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\/workers/scripts/[^/]+\/(settings|subdomain|deployments)$/);
    assert.ok(match, parsed.pathname);
    const name = decodeURIComponent(match[1]);
    const kind = match[2];
    const worker = fixtures[name];
    if (!worker) return new Response(JSON.stringify({ success: false, errors: [{ message: 'not found' }] }), { status: 404 });
    const result = kind === 'settings' ? worker.settings : kind === 'subdomain' ? worker.subdomain : worker.deployments;
    return Response.json({ success: true, result });
  };
  return { fetchImpl, calls };
}

function fixtureSet(previewOverrides = {}) {
  return {
    recruitos: makeWorker('production'),
    'recruitos-platform-preview'): makeWorker('stable-preview', previewOverrides),
    'recruitos-cutover-pr188-20261128-run11': makeWorker('preserved-cutover'),
    'recruitos-cutover-staging-20261128-r11': makeWorker('preserved-staging'),
  };
}

test('read-only audit accepts an isolated health-only Preview and records deployment evidence', async () => {
  const { fetchImpl, calls } = mockFetch(fixtureSet());
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.equal(report.auditMode, 'read-only');
  assert.equal(report.previewSafe, true);
  assert.deepEqual(report.blockers, []);
  assert.equal(report.stablePreview.deployment.versionId, 'stable-preview-version');
  assert.equal(report.stablePreview.enabledRouteFamilies.length, 0);
  assert.equal(report.stablePreview.routeFamiliesWithoutExplicitValue.length, 0);
  assert.equal(report.stablePreview.productionTenantReferenceMatchesProduction, true);
  assert.equal(calls.length, WORKER_TARGETS.length * 3);
  assert.ok(calls.every((call) => call.method === 'GET'));
  assert.ok(calls.every((call) => call.authorization === 'Bearer test-token'));
});

test('strict readiness detects shared database, enabled tenant routes and version Preview URLs', async () => {
  const fixtures = fixtureSet({
    bindings: {
      RECRUITOS_PREVIEW_SUPABASE_URL: { name: 'RECRUITOS_PREVIEW_SUPABASE_URL', type: 'plain_text', text: 'https://production.supabase.co' },
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED { name: 'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED', type: 'plain_text', text: 'true' },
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

test('a Preview production-tenant reference must match the actual Production Worker tenant', async () => {
  const fixtures = fixtureSet({bindings: { RECRUITOS_TENANT_ID: { name: 'RECRUITOS_TENANT_ID', type: 'plain_text', text: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' } }});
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

test('missing version-preview setting fails closed', async () => {
  const fixtures = fixtureSet();
  delete fixtures['recruitos-platform-preview'].subdomain.previews_enabled;
  const { fetchImpl } = mockFetch(fixtures);
  const report = await auditCloudflareWorkerConfig({ accountId: 'test-account', apiToken: 'test-token', fetchImpl });
  assert.ok(report.blockers.includes('stable_preview_version_preview_setting_missing'));
});

test('\ÙXÜ][[YY]Y]È[[ÜÈ]\ÝHÙXÜ]Ý^[[Y\È\H]\[ÛYY[\ÜÉË\Þ[È

HOÂÛÛÝ^\\ÈH^\TÙ]
Â[[ÜÎÂPÔRUÔ×ÔUQU×ÔÑUTÕÒÑSÈ[YN	ÔPÔRUÔ×ÔUQU×ÔÑUTÕÒÑSË\N	ÜZ[Ý^	Ë^	ÓUTQSRUUTËTPÑRÓTÈKKJNÂÛÛÝÈ]Ú[\HH[ØÚÑ]Ú
^\\ÊNÂÛÛÝ\ÜH]ØZ]]Y]ÛÝY\UÛÜÙ\ÛÛYÊÈXØÛÝ[Y	Ý\ÝXXØÛÝ[	Ë\UÚÙ[	Ý\Ý]ÚÙ[Ë]Ú[\JNÂ\ÜÙ\ÚÊ\ÜØÚÙ\Ë[ÛY\Ê	ÜÝXWÜ]Y]×ÜÙXÜ]Ø[[×ÛÝÜÙXÜ]PÔRUÔ×ÔUQU×ÔÑUTÕÒÑSÊJNÂ\ÜÙ\\]X[
ÓÓÝ[ÚYJ\Ü
K[ÛY\Ê	ÓUTQSRUUTËTPÑRÓTÊK[ÙJNÂJNÂ\Ý
	Ü\Ù\YÞ[]XÈÝ]Ý\ÛÜÙ\È\H\ÜYÚ]Ý]ØÚÚ[È[Ý\Ú\ÙHØYH]Y]ÉË\Þ[È

HOÂÛÛÝÈ]Ú[\HH[ØÚÑ]Ú
^\TÙ]

JNÂÛÛÝ\ÜH]ØZ]]Y]ÛÝY\UÛÜÙ\ÛÛYÊÈXØÛÝ[Y	Ý\ÝXXØÛÝ[	Ë\UÚÙ[	Ý\Ý]ÚÙ[Ë]Ú[\JNÂ\ÜÙ\\]X[
\Ü]Y]ÔØYKYJNÂ\ÜÙ\\]X[
\Ü\Ù\YÛÜÙ\Ë[ÝNÂ\ÜÙ\ÚÊ\ÜØ\[ÜËÛÛYJ
Ø\[ÊHOØ\[Ë[ÛY\Ê	ÜÞ[]X×Ý\ÝX[WØ[ÜZ[Ý^ÜÙXÜ]Û[YYØ[[ÜÉÊJJNÂ\ÜÙ\ÚÊ\ÜØ\[ÜËÛÛYJ
Ø\[ÊHOØ\[Ë[ÛY\Ê	Ù[XYÜÝ]WÙ[Z[Y\ÉÊJJNÂJNÂ\Ý
	Ý[]Z[XH\Ù\YÛÜÙ\È\HØ\[ÜÈ[ÈÝYHHÝXH]Y]ÈØÚÙ\Ë\Þ[È

HOÂÛÛÝ^\\ÈH^\TÙ]

NÂ[]H^\\ÖÉÜXÜZ]ÜËXÝ]Ý\\ÝYÚ[ËLLL\LI×NÂÛÛÝÈ]Ú[\HH[ØÚÑ]Ú
^\\ÊNÂÛÛÝ\ÜH]ØZ]]Y]ÛÝY\UÛÜÙ\ÛÛYÊÈXØÛÝ[Y	Ý\ÝXXØÛÝ[	Ë\UÚÙ[	Ý\Ý]ÚÙ[Ë]Ú[\JNÂ\ÜÙ\\]X[
\Ü]Y]ÔØYKYJNÂ\ÜÙ\ÚÊ\ÜØ\[ÜË[ÛY\Ê	Ü\Ù\YÝÛÜÙ\Ý[]Z[XNXÜZ]ÜËXÝ]Ý\\ÝYÚ[ËLLL\LIÊJNÂJNÂ\Ý
	ÛZ\ÜÚ[ÈÜY[X[ÈZ[YÜHXZÚ[È[HÛÝY\H\]Y\Ý	Ë\Þ[È

HOÂ]Ø[ÈHÂ]ØZ]\ÜÙ\ZXÝÊ]Y]ÛÝY\UÛÜÙ\ÛÛYÊØXØÛÝ[Y	ÉË\UÚÙ[	ÝÚÙ[Ë]Ú[\\Þ[È

HOÈØ[È
ÏHNÈHJKÐÓÕQTWÐPÐÓÕSÒQÊNÂ]ØZ]\ÜÙ\ZXÝÊ]Y]ÛÝY\UÛÜÙ\ÛÛYÊØXØÛÝ[Y	ØXØÛÝ[	Ë\UÚÙ[	ÉË]Ú[\\Þ[È

HOÈØ[È
ÏHNÈHJKÐÓÕQTWÐTWÕÒÑSÊNÂ\ÜÙ\\]X[
Ø[Ë
NÂJNÂ\Ý
	Ü\]Z\YÛÜÙ\TH\ÜÈZ[Ú]Ý]XÚÚ[ÈÛÝY\H\ÜÛÙHÙY\ÉË\Þ[È

HOÂÛÛÝ]Ú[\H\Þ[È

HO]È\ÜÛÙJÓÓÝ[ÚYJÈÝXØÙ\ÜÎ[ÙK\ÜÎÞÈY\ÜØYÙN	ÔUUKPTKQURS	ÈWHJKÈÝ]\ÎÈJNÂ]ØZ]\ÜÙ\ZXÝÊ]Y]ÛÝY\UÛÜÙ\ÛÛYÊØXØÛÝ[Y	Ý\ÝXXØÛÝ[	Ë\UÚÙ[	Ý\Ý]ÚÙ[Ë]Ú[\JK
\ÜHOÂ\ÜÙ\X]Ú
\ÜY\ÜØYÙKÒËÊNÂ\ÜÙ\\]X[
\ÜY\ÜØYÙK[ÛY\Ê	ÔUUKPTKQURS	ÊK[ÙJNÂ]\YNÂK
NÂJNÂ