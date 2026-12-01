import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const previewConfig = JSON.parse(await readFile(new URL('../wrangler.preview.jsonc', import.meta.url), 'utf8'));
const workflow = await readFile(new URL('../.github/workflows/recruitos-preview-deploy.yml', import.meta.url), 'utf8');
const diagnostics = await readFile(new URL('../worker-api/previewDiagnostics.js', import.meta.url), 'utf8');

const stableWorker = 'recruitos-platform-preview';
const stableOrigin = 'https://recruitos-platform-preview.recruitos-app.workers.dev';
const routeFlags = [
  ['RECRUITOS_WORKER_AUTH_ROUTES_ENABLED', 'authRoutesEnabled'],
  ['RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED', 'workspaceRoutesEnabled'],
  ['RECRUITOS_WORKER_TEAM_ROUTES_ENABLED', 'teamRoutesEnabled'],
  ['RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED', 'settingsRoutesEnabled'],
  ['RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED', 'platformAdminRoutesEnabled'],
  ['RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED', 'documentRoutesEnabled'],
  ['RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED', 'dataMigrationRoutesEnabled'],
  ['RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED', 'publicApiRoutesEnabled'],
  ['RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED', 'billingReadRoutesEnabled'],
  ['RECRUITOS_WORKER_BACKUP_READ_ROUTES_ENABLED', 'backupReadRoutesEnabled'],
  ['RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED', 'geminiRoutesEnabled'],
  ['RECRUITOS_WORKER_LOCAL_AI_COMPAT_ROUTES_ENABLED', 'localAiCompatibilityRoutesEnabled'],
  ['RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED', 'cashfreeRoutesEnabled'],
];

test('stable Preview config pins every tenant-backed route family off', () => {
  assert.equal(previewConfig.name, stableWorker);
  assert.equal(previewConfig.main, 'worker.js');
  assert.equal(previewConfig.vars.RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED, 'true');
  assert.equal(previewConfig.vars.RECRUITOS_DISABLE_LEGACY_API_FALLBACK, 'true');
  assert.equal(previewConfig.vars.RECRUITOS_PREVIEW_ALLOWED_ORIGINS, stableOrigin);
  assert.equal(previewConfig.vars.RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE, 'true');

  for (const [binding] of routeFlags) {
    assert.equal(previewConfig.vars[binding], 'false', binding);
  }

  const secretLikeBindings = Object.keys(previewConfig.vars)
    .filter((name) => /SECRET|TOKEN|ENCRYPTION_KEY|SUPABASE_URL|CASHFREE_CLIENT|GEMINI_API_KEY/i.test(name));
  assert.deepEqual(secretLikeBindings, []);
});

test('Preview diagnostics maps and returns every tenant-backed route flag', () => {
  for (const [binding, field] of routeFlags) {
    assert.match(diagnostics, new RegExp(`const ${field} = env\\.${binding} === 'true';`));
    assert.match(diagnostics, new RegExp(`\\n\\s+${field},`));
  }
});

test('stable Preview deployment is manual, canonical-only and builds before deploy', () => {
  const triggerMatch = workflow.match(/^on:\\r?\\n((?:[ \\t]+[^\\r\\n]*\\r?\\n)+)/m);
  assert.ok(triggerMatch, 'workflow trigger block exists');
  assert.deepEqual(
    triggerMatch[1].split(/\\r?\\n/).map((line) => line.trim()).filter(Boolean),
    ['workflow_dispatch:'],
  );

  assert.match(workflow, /if: github\\.ref == 'refs\\/heads\\/codex\\/recruitos-clean-consolidation-20261129'/);
  assert.match(workflow, /ref: codex\\/recruitos-clean-consolidation-20261129/);
  assert.match(workflow, /npx --yes wrangler@4 deploy --config wrangler\\.preview\\.jsonc/);
  assert.equal((workflow.match(/wrangler@4 deploy/g) || []).length, 1);

  const orderedSteps = [
    'run: npm ci',
    'run: npm test',
    'run: npm run lint',
    'run: npm run build',
    'npx --yes wrangler@4 deploy --config wrangler.preview.jsonc',
  ].map((step) => workflow.indexOf(step));
  assert.ok(orderedSteps.every((position) => position >= 0));
  assert.deepEqual([...orderedSteps].sort((a, b) => a - b), orderedSteps);
});

test('stable Preview health gate requires health-only mode and all data-plane flags off', () => {
  const command = workflow.split(/\\r?\\n/).find((line) => (
    line.includes('node -e "const b=JSON.parse')
    && line.includes('/tmp/preview-config.json')
  ));
  assert.ok(command, 'configuration health assertion exists');
  assert.match(command, /b\\.healthRouteEnabled !== true/);
  assert.match(command, /b\\.healthReady !== true/);
  assert.match(command, /b\\.tenantIsolationReady !== false/);
  assert.match(command, /b\\.productionBindingsPresent !== false/);
  for (const [, field] of routeFlags) assert.ok(command.includes(`b.${field} !== false`), field);
});
