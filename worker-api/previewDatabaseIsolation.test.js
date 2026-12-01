import test from 'node:test';
import assert from 'node:assert/strict';
import { previewDatabaseIsolationStatus } from './previewDatabaseIsolation.js';

const previewProject = 'aaaaaaaaaaaaaaaaaaaa';
const productionProject = 'bbbbbbbbbbbbbbbbbbbb';
const previewUrl = `https://${previewProject}.supabase.co`;
const productionUrl = `https://${productionProject}.supabase.co`;

test('requires a Preview Supabase origin', () => {
  assert.deepEqual(previewDatabaseIsolationStatus({ productionSupabaseUrl: productionUrl }), { ready: false, code: 'PREVIEW_SUPABASE_ORIGIN_MISSING' });
});

test('rejects malformed or non-HTTPS Preview origins', () => {
  for (const previewSupabaseUrl of ['not-a-url','http://preview.supabase.co','https://user:pass@preview.supabase.co','https://preview.supabase.co/path','https://preview.supabase.co:8443']) {
    assert.equal(previewDatabaseIsolationStatus({ previewSupabaseUrl, productionSupabaseUrl: productionUrl }).code, 'PREVIEW_SUPABASE_ORIGIN_INVALID');
  }
});

test('requires an explicit Production Supabase reference', () => {
  assert.equal(previewDatabaseIsolationStatus({ previewSupabaseUrl: previewUrl }).code, 'PREVIEW_PRODUCTION_SUPABASE_REFERENCE_MISSING');
});

test('rejects malformed Production reference origins', () => {
  for (const productionSupabaseUrl of ['http://prod.supabase.co','https://prod.supabase.co/path','https://prod.supabase.co?x=1']) {
    assert.equal(previewDatabaseIsolationStatus({ previewSupabaseUrl: previewUrl, productionSupabaseUrl }).code, 'PREVIEW_PRODUCTION_SUPABASE_REFERENCE_INVALID');
  }
});

test('blocks identical Supabase project references case-insensitively', () => {
  assert.equal(previewDatabaseIsolationStatus({
    previewSupabaseUrl: `https://${previewProject.toUpperCase()}.supabase.co`,
    productionSupabaseUrl: previewUrl,
  }).code, 'PREVIEW_SUPABASE_PROJECT_COLLISION');
});

test('rejects a Preview custom-domain alias when its Supabase project reference cannot be verified', () => {
  assert.equal(previewDatabaseIsolationStatus({
    previewSupabaseUrl: 'https://preview-db.example.test',
    productionSupabaseUrl: productionUrl,
  }).code, 'PREVIEW_SUPABASE_PROJECT_REFERENCE_UNVERIFIABLE');
});

test('rejects a Production custom-domain alias even when its origin differs from Preview', () => {
  assert.equal(previewDatabaseIsolationStatus({
    previewSupabaseUrl: previewUrl,
    productionSupabaseUrl: 'https://production-db.example.test',
  }).code, 'PREVIEW_PRODUCTION_SUPABASE_PROJECT_REFERENCE_UNVERIFIABLE');
});

test('allows distinct canonical Supabase project references', () => {
  assert.deepEqual(previewDatabaseIsolationStatus({
    previewSupabaseUrl: previewUrl,
    productionSupabaseUrl: productionUrl,
  }), { ready: true, code: null });
});
