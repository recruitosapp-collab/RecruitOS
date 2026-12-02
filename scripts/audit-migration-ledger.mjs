import { readFile, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const migrationDirectory = resolve(root, 'supabase/migrations');
const snapshotPath = resolve(root, 'scripts/fixtures/recruitos-applied-migration-ledger-2026-12-02.json');

export function parseMigrationFilename(filename) {
  const match = filename.match(/^(\d{14})_(.+)\.sql$/);
  return match ? { version: match[1], name: match[2], filename } : null;
}

export function normalizeMigrationName(name) {
  return name.replace(/^recruitos_/, '');
}

export function auditMigrationLedger({ sourceFiles, appliedMigrations }) {
  const parsed = [];
  const malformedSourceFiles = [];
  for (const filename of sourceFiles) {
    const item = parseMigrationFilename(filename);
    if (item) parsed.push(item);
    else malformedSourceFiles.push(filename);
  }

  const byVersion = new Map();
  const byName = new Map();
  for (const item of parsed) {
    const versions = byVersion.get(item.version) || [];
    versions.push(item);
    byVersion.set(item.version, versions);
    const names = byName.get(item.name) || [];
    names.push(item);
    byName.set(item.name, names);
  }

  const duplicateVersions = [...byVersion.entries()]
    .filter(([, items]) => items.length > 1)
    .map(([version, items]) => ({ version, files: items.map(item => item.filename).sort() }));

  const matches = [];
  const invalidAppliedEntries = [];
  const appliedVersions = new Set();

  for (const entry of appliedMigrations) {
    if (!entry || !/^\d{14}$/.test(entry.version || '') || typeof entry.name !== 'string' || !entry.name.trim()) {
      invalidAppliedEntries.push(entry ?? null);
      continue;
    }
    appliedVersions.add(entry.version);
    const versionItems = byVersion.get(entry.version) || [];
    const exact = versionItems.find(item => item.name === entry.name);
    if (exact) {
      matches.push({ ...entry, status: 'exact', sourceFile: exact.filename });
      continue;
    }
    if (versionItems.length) {
      matches.push({ ...entry, status: 'version_match_name_mismatch', sourceFiles: versionItems.map(item => item.filename).sort() });
      continue;
    }
    const exactName = byName.get(entry.name) || [];
    if (exactName.length === 1) {
      matches.push({ ...entry, status: 'name_match_version_drift', sourceFile: exactName[0].filename });
      continue;
    }
    if (exactName.length > 1) {
      matches.push({ ...entry, status: 'ambiguous_source_name', sourceFiles: exactName.map(item => item.filename).sort() });
      continue;
    }
    const normalized = normalizeMigrationName(entry.name);
    const normalizedMatches = [...byName.entries()]
      .filter(([sourceName]) => normalizeMigrationName(sourceName) === normalized)
      .flatMap(([, items]) => items);
    if (normalizedMatches.length === 1) {
      matches.push({ ...entry, status: 'normalized_name_match_version_drift', sourceFile: normalizedMatches[0].filename });
    } else if (normalizedMatches.length > 1) {
      matches.push({ ...entry, status: 'ambiguous_normalized_name', sourceFiles: normalizedMatches.map(item => item.filename).sort() });
    } else {
      matches.push({ ...entry, status: 'source_not_found', sourceFiles: [] });
    }
  }

  const sourceVersionsNotInLedger = parsed
    .filter(item => !appliedVersions.has(item.version))
    .map(item => item.filename)
    .sort();
  const ledgerNames = new Set(appliedMigrations.filter(entry => entry && typeof entry.name === 'string').map(entry => normalizeMigrationName(entry.name)));
  const sourceFilesWithoutLedgerNameMatch = parsed
    .filter(item => !ledgerNames.has(normalizeMigrationName(item.name)))
    .map(item => item.filename)
    .sort();

  const counts = matches.reduce((result, item) => {
    result[item.status] = (result[item.status] || 0) + 1;
    return result;
  }, {});

  return {
    sourceFileCount: sourceFiles.length,
    parsedSourceFileCount: parsed.length,
    appliedMigrationCount: appliedMigrations.length,
    duplicateVersions,
    malformedSourceFiles,
    invalidAppliedEntries,
    matches,
    sourceVersionsNotInLedger,
    sourceFilesWithoutLedgerNameMatch,
    counts,
  };
}

export function hasStrictDrift(report) {
  return report.duplicateVersions.length > 0
    || report.malformedSourceFiles.length > 0
    || report.invalidAppliedEntries.length > 0
    || report.matches.some(item => item.status !== 'exact');
}

async function main() {
  const [sourceFiles, snapshotText] = await Promise.all([
    readdir(migrationDirectory),
    readFile(snapshotPath, 'utf8'),
  ]);
  const snapshot = JSON.parse(snapshotText);
  const report = auditMigrationLedger({
    sourceFiles: sourceFiles.filter(name => name.endsWith('.sql')),
    appliedMigrations: snapshot.appliedMigrations,
  });

  if (process.argv.includes('--json')) {
    process.stdout.write(JSON.stringify({ snapshotDate: snapshot.snapshotDate, sourceRef: snapshot.sourceRef, ...report }, null, 2) + '\n');
  } else {
    process.stdout.write(`RecruitOS migration ledger audit (${snapshot.snapshotDate})\n`);
    process.stdout.write(`Source SQL files: ${report.sourceFileCount}; applied ledger entries: ${report.appliedMigrationCount}\n`);
    for (const [status, count] of Object.entries(report.counts).sort(([a], [b]) => a.localeCompare(b))) {
      process.stdout.write(`  ${status}: ${count}\n`);
    }
    if (report.duplicateVersions.length) process.stdout.write(`Duplicate source versions: ${JSON.stringify(report.duplicateVersions)}\n`);
    if (report.malformedSourceFiles.length) process.stdout.write(`Malformed source filenames: ${report.malformedSourceFiles.join(', ')}\n`);
    if (report.invalidAppliedEntries.length) process.stdout.write(`Invalid applied ledger entries: ${report.invalidAppliedEntries.length}\n`);
    if (report.sourceVersionsNotInLedger.length) process.stdout.write(`Source version prefixes absent from snapshot: ${report.sourceVersionsNotInLedger.length} (includes known version drift; no SQL is applied)\n`);
    if (report.sourceFilesWithoutLedgerNameMatch.length) process.stdout.write(`Source filenames without an applied-ledger name match: ${report.sourceFilesWithoutLedgerNameMatch.length}\n`);
    for (const item of report.matches) {
      if (item.status !== 'exact') process.stdout.write(`  ${item.version} ${item.name}: ${item.status}${item.sourceFile ? ` -> ${item.sourceFile}` : ''}\n`);
    }
  }

  if (report.duplicateVersions.length || report.malformedSourceFiles.length || report.invalidAppliedEntries.length) process.exitCode = 1;
  if (process.argv.includes('--strict') && hasStrictDrift(report)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
