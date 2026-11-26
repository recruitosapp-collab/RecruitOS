import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createBackupIntegrityService } from './backupIntegrity.js';

const signingKey = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
const service = createBackupIntegrityService({ signingKey, cryptoImpl: webcrypto });

test('signs and verifies a tenant-bound backup independent of object key order', async () => {
  const payload = { schemaVersion: 'recruitos-backup-v2', tenantId: 'tenant-a', workspace: { z: 1, a: 2 } };
  const integrity = await service.sign(payload);
  const reordered = { workspace: { a: 2, z: 1 }, tenantId: 'tenant-a', schemaVersion: 'recruitos-backup-v2' };
  assert.equal(integrity.algorithm, 'HMAC-SHA-256');
  assert.equal(integrity.keyVersion, 1);
  assert.match(integrity.signature, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(await service.verify(reordered, integrity), true);
});

test('rejects a modified tenant or backup payload', async () => {
  const payload = { schemaVersion: 'recruitos-backup-v2', tenantId: 'tenant-a', clients: [{ id: 'client-a' }] };
  const integrity = await service.sign(payload);
  assert.equal(await service.verify(payload, integrity), true);
  assert.equal(await service.verify({ ...payload, tenantId: 'tenant-b' }, integrity), false);
  assert.equal(await service.verify({ ...payload, clients: [] }, integrity), false);
});

test('rejects unsupported algorithms, key versions and malformed signatures', async () => {
  const payload = { tenantId: 'tenant-a' };
  const integrity = await service.sign(payload);
  assert.equal(await service.verify(payload, { ...integrity, algorithm: 'none' }), false);
  assert.equal(await service.verify(payload, { ...integrity, keyVersion: 2 }), false);
  assert.equal(await service.verify(payload, { ...integrity, signature: 'invalid' }), false);
});

test('requires an exact base64-encoded 32-byte signing key', () => {
  assert.throws(() => createBackupIntegrityService({ signingKey: 'short', cryptoImpl: webcrypto }), /32-byte key/i);
  assert.throws(() => createBackupIntegrityService({ signingKey: '', cryptoImpl: webcrypto }), /32-byte key/i);
});
