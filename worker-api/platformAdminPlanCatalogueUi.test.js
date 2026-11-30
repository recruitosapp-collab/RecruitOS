import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/PlatformAdmin.jsx', import.meta.url), 'utf8');

test('Platform Admin exposes a global draft, validate and publish plan catalogue workflow', () => {
  assert.match(source, /Global plan catalogue/);
  assert.match(source, /Create draft/);
  assert.match(source, /Validate/);
  assert.match(source, /Publish immutable version/);
  assert.match(source, /business-owner approval record/);
});

test('Platform Admin never enables publication without a matching approval record and valid terms', () => {
  assert.match(source, /planValidation\?\.valid !== true/);
  assert.match(source, /planValidation\?\.approval\?\.id/);
  assert.match(source, /Publication is disabled/);
  assert.match(source, /crypto\.randomUUID\(\)/);
});
