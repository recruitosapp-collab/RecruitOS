import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';

const migrationsDirectory = new URL('../supabase/migrations/', import.meta.url);

test('Supabase migration version prefixes are unique', async () => {
  const files = (await readdir(migrationsDirectory)).filter((name) => name.endsWith('.sql'));
  const byVersion = new Map();
  for (const name of files) {
    const match = name.match(/^(\\d{14})_/);
    assert.ok(match, 'Migration filename must start with a 14-digit version: ' + name);
    const names = byVersion.get(match[1]) || [];
    names.push(name);
    byVersion.set(match[1], names);
  }
  const duplicates = [...byVersion.entries()].filter(([, names]) => names.length > 1);
  assert.deepEqual(duplicates, []);
});

test('owner bootstrap reconciliation filename matches the applied Supabase migration version', async () => {
  const files = (await readdir(migrationsDirectory)).filter((name) => name.endsWith('.sql'));
  assert.ok(files.includes('20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql'));
  assert.ok(!files.includes('20261130100000_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql'));
});
