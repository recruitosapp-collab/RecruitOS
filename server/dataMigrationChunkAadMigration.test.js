import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261128110000_recruitos_data_migration_chunk_context_aad.sql', import.meta.url), 'utf8');
const repository = readFileSync(new URL('../worker-api/dataMigrationRepository.js', import.meta.url), 'utf8');

test('chunk envelope migration refuses legacy payloads before enforcing version 2', () => {
  assert.match(migration, /encryptionVersion[^\n]+is distinct from '2'/);
  assert.match(migration, /raise exception[^\n]+legacy or invalid chunk envelopes/i);
  assert.match(migration, /add constraint data_migration_job_chunks_envelope_v2_check/i);
  assert.match(migration, /payload->>'encryptionVersion' = '2'/);
  assert.match(migration, /payload->>'algorithm' = 'AES-256-GCM'/);
  assert.match(migration, /length\(coalesce\(payload->>'ciphertext', ''\)\) >= 24/);
});

test('Worker derives a v2 key and authenticates each chunk context as AES-GCM AAD', () => {
  assert.match(repository, /chunk-encryption:v2/);
  assert.match(repository, /additionalData/);
  assert.match(repository, /encryptionVersion: 2/);
  for (const field of ['tenantId','jobId','kind','index','checksum','encoding']) {
    assert.match(repository, new RegExp('\\b' + field + '\\b'));
  }
  assert.match(repository, /subtle\.encrypt\([\s\S]*additionalData/);
  assert.match(repository, /subtle\.decrypt\([\s\S]*additionalData/);
});
