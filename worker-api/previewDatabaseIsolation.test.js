import test from 'node:test';
import assert from 'node:assert/strict';
import { previewDatabaseIsolationStatus } from './previewDatabaseIsolation.js';

test('requires a Preview Supabase origin', () => {
  assert.deepEqual(previewDatabaseIsolationStatus({ productionSupabaseUrl: 'https://prod.supabase.co' }), { ready: false, code: 'PREVIEW_SUPABASE_ORIGIN_MISSING' });
});
test('rejects malformed or non-HTTPS Preview origins', () => {
  for (const previewSupabaseUrl of ['not-a-url','http://preview.supabase.co','https://user:pass@preview.supabase.co','https://preview.supabase.co/path','https://preview.supabase.co:8443']) {
    assert.equal(previewDatabaseIsolationStatus({ previewSupabaseUrl, productionSupabaseUrl: 'https://prod.supabase.co' }).code, 'PREVIEW_SUPABASE_ORIGIN_INVALID');
  }
});
test('requires an explicit Production Supabase reference', () => {
  assert.equal(previewDatabaseIsolationStatus({ previewSupabaseUrl: 'https://preview.supabase.co' }).code, 'PREVIEW_PRODUCTION_SUPABASE_REFERENCE_MISSING');
});
test('rejects malformed Production reference origins', () => {
  for (const productionSupabaseUrl of ['http://prod.supabase.co','https://prod.supabase.co/path','https://prod.supabase.co?x=1']) {
    assert.equal(previewDatabaseIsolationStatus({ previewSupabaseUrl: 'https://preview.supabase.co', productionSupabaseUrl }).code, 'PREVIEW_PRODUCTION_SUPABASE_REFERENCE_INVALID');
  }
});
test('blocks identical Preview and Production database origins case-insensitively', () => {
  assert.equal(previewDatabaseIsolationStatus({ previewSupabaseUrl: 'https://SMABKSAQFSNYCAVANYYV.supabase.co', productionSupabaseUrl: 'https://smabksaqfsnycavanyyv.supabase.co' }).code, 'PREVIEW_SUPABASE_PROJECT_COLLISION');
});
test('allows distinct valid HTTPS Supabase origins', () => {
  assert.deepEqual(previewDatabaseIsolationStatus({ previewSupabaseUrl: 'https://preview.supabase.co', productionSupabaseUrl: 'https://production.supabase.co' }), { ready: true, code: null });
});
