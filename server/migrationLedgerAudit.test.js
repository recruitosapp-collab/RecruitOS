import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { auditMigrationLedger, hasStrictDrift, normalizeMigrationName, parseMigrationFilename } from '../scripts/audit-migration-ledger.mjs';

const source = [
  '20261118131529_recruitos_workspace_store.sql',
  '20261120150000_ai_credit_ledger_atomic.sql',
  '20261120152000_ai_credit_rpc_validation.sql',
  '20261120170000_recruitos_tenant_admin_foundation.sql',
  '20261120190000_platform_workspace_controls.sql',
  '20261124100000_recruitos_worker_sessions.sql',
  '20261124120000_recruitos_atomic_owner_setup.sql',
  '20261124123000_recruitos_atomic_user_updates.sql',
  '20261129195000_recruitos_worker_subscription_cashfree_lifecycle.sql',
  '20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql',
];

const applied = [
  { version: '20261118131529', name: 'recruitos_workspace_store' },
  { version: '20261120093942', name: 'recruitos_ai_credit_ledger_atomic' },
  { version: '20261120094115', name: 'recruitos_ai_credit_rpc_validation' },
  { version: '20261120095807', name: 'recruitos_tenant_admin_foundation' },
  { version: '20261124092324', name: 'platform_workspace_controls' },
  { version: '20261124094010', name: 'recruitos_worker_sessions' },
  { version: '20261124115813', name: 'recruitos_atomic_owner_setup' },
  { version: '20261124121244', name: 'recruitos_atomic_user_updates' },
  { version: '20261125063529', name: 'recruitos_cashfree_worker_payments' },
  { version: '20261125063811', name: 'recruitos_cashfree_worker_payment_fix' },
  { version: '20261130084827', name: 'recruitos_preview_atomic_owner_setup_rpc_reconcile' },
];

test('migration filenames require a 14-digit version and non-empty name', () => {
  assert.deepEqual(parseMigrationFilename(source[0]), {
    version: '20261118131529', name: 'recruitos_workspace_store', filename: source[0],
  });
  assert.equal(parseMigrationFilename('bad_migration.sql'), null);
  assert.equal(parseMigrationFilename('20261118131529_.sql'), null);
});

test('normalization removes only the optional legacy recruitos_ prefix', () => {
  assert.equal(normalizeMigrationName('recruitos_ai_credit_ledger_atomic'), 'ai_credit_ledger_atomic');
  assert.equal(normalizeMigrationName('platform_workspace_controls'), 'platform_workspace_controls');
});

test('audit distinguishes exact matches, name/version drift, normalized aliases and unresolved history', () => {
  const report = auditMigrationLedger({ sourceFiles: source, appliedMigrations: applied });
  assert.equal(report.counts.exact, 2);
  assert.equal(report.counts.normalized_name_match_version_drift, 2);
  assert.equal(report.counts.name_match_version_drift, 5);
  assert.equal(report.counts.source_not_found, 2);
  assert.equal(report.sourceFilesWithoutLedgerNameMatch.length, 1);
  assert.equal(report.duplicateVersions.length, 0);
  assert.deepEqual(report.matches.filter(item => item.status === 'source_not_found').map(item => item.name), [
    'recruitos_cashfree_worker_payments',
    'recruitos_cashfree_worker_payment_fix',
  ]);
});

test('a version match with a different name is not silently treated as an exact match', () => {
  const report = auditMigrationLedger({
    sourceFiles: ['20261118131529_recruitos_workspace_store.sql'],
    appliedMigrations: [{ version: '20261118131529', name: 'unexpected_name' }],
  });
  assert.equal(report.matches[0].status, 'version_match_name_mismatch');
  assert.equal(hasStrictDrift(report), true);
});

test('duplicate source versions are surfaced with every conflicting filename', () => {
  const report = auditMigrationLedger({
    sourceFiles: ['20261118131529_first.sql', '20261118131529_second.sql'],
    appliedMigrations: [],
  });
  assert.deepEqual(report.duplicateVersions, [{
    version: '20261118131529',
    files: ['20261118131529_first.sql', '20261118131529_second.sql'],
  }]);
  assert.equal(hasStrictDrift(report), true);
});

test('malformed source filenames and invalid ledger entries fail strict audit', () => {
  const report = auditMigrationLedger({
    sourceFiles: ['not-a-migration.sql'],
    appliedMigrations: [{ version: 'bad', name: 'broken' }, null],
  });
  assert.deepEqual(report.malformedSourceFiles, ['not-a-migration.sql']);
  assert.equal(report.invalidAppliedEntries.length, 2);
  assert.equal(hasStrictDrift(report), true);
});

test('source versions absent from the applied snapshot remain visible without being applied', () => {
  const report = auditMigrationLedger({
    sourceFiles: ['20261118131529_recruitos_workspace_store.sql', '20261119100000_future.sql'],
    appliedMigrations: [{ version: '20261118131529', name: 'recruitos_workspace_store' }],
  });
  assert.deepEqual(report.sourceVersionsNotInLedger, ['20261119100000_future.sql']);
  assert.equal(hasStrictDrift(report), false);
});


test('checked-in migration ledger snapshot matches the freshly observed RecruitOS ledger', async () => {
  const snapshot = JSON.parse(await readFile(
    new URL('../scripts/fixtures/recruitos-applied-migration-ledger-2026-12-02.json', import.meta.url),
    'utf8',
  ));
  assert.equal(snapshot.snapshotDate, '2026-12-02');
  assert.equal(snapshot.sourceRef, 'codex/platform-foundation-production-env-marker-20261202');
  assert.deepEqual(snapshot.appliedMigrations, applied);
});
