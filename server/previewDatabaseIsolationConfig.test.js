import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { TENANT_ROUTE_FLAGS } from '../scripts/audit-cloudflare-worker-config.mjs';

const config = JSON.parse(fs.readFileSync(new URL('../wrangler.preview.jsonc', import.meta.url), 'utf8'));
const diagnosticsSource = fs.readFileSync(new URL('../worker-api/previewDiagnostics.js', import.meta.url), 'utf8');
const tenantRouteFlags = TENANT_ROUTE_FLAGS.map(([, name]) => name);

test('keeps the stable workers.dev Preview while disabling public version Preview URLs', () => {
  assert.equal(config.workers_dev, true);
  assert.equal(config.preview_urls, false);
});

test('explicitly disables all 13 tenant-backed route families in the Preview config', () => {
  for (const flag of tenantRouteFlags) assert.equal(config.vars[flag], 'false', flag);
});

test('keeps the audit inventory in parity with Worker diagnostics and Preview Wrangler vars', () => {
  const auditFlags = [...tenantRouteFlags].sort();
  const diagnosticFlags = [...diagnosticsSource.matchAll(/env\\.(RECRUITOS_WORKER_[A-Z0-9_]+_ROUTES_ENABLED)\\s*===\\s*'true'/g)]
    .map((match) => match[1]);
  const previewFlags = Object.keys(config.vars)
    .filter((name) => /^RECRUITOS_WORKER_[A-Z0-9_]+_ROUTES_ENABLED$/.test(name))
    .sort();

  assert.deepEqual([...new Set(diagnosticFlags)].sort(), auditFlags);
  assert.deepEqual(previewFlags, auditFlags);
});

test('requires a non-secret HTTPS Production Supabase comparison reference', () => {
  const reference = new URL(config.vars.RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL);
  assert.equal(reference.protocol, 'https:');
  assert.equal(reference.pathname, '/');
  assert.equal(config.vars.RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE, 'true');
});

test('does not configure a non-existent separate AI-generation route flag', () => {
  assert.equal(Object.hasOwn(config.vars, 'RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED'), false);
});


test('marks the stable Worker as Preview so custom-domain requests retain Preview isolation', () => {
  assert.equal(config.vars.RECRUITOS_DEPLOYMENT_ENVIRONMENT, 'preview');
});
