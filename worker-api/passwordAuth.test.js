import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from './passwordAuth.js';

test('Worker password hashes preserve the existing RecruitOS scrypt record format', async () => {
  const record = await hashPassword('correct horse battery staple');
  assert.match(record.salt, /^[a-f0-9]{32}$/);
  assert.match(record.passwordHash, /^[a-f0-9]{128}$/);
  assert.equal(await verifyPassword('correct horse battery staple', { ...record, active: true }), true);
  assert.equal(await verifyPassword('wrong password', { ...record, active: true }), false);
});

test('unknown, malformed, and inactive users never authenticate', async () => {
  assert.equal(await verifyPassword('any password', null), false);
  assert.equal(await verifyPassword('any password', { salt: 'bad', passwordHash: 'bad', active: true }), false);
  const record = await hashPassword('correct horse battery staple');
  assert.equal(await verifyPassword('correct horse battery staple', { ...record, active: false }), false);
});

test('password hashing rejects invalid inputs', async () => {
  await assert.rejects(() => hashPassword(''), /password is invalid/i);
  await assert.rejects(() => hashPassword('x'.repeat(257)), /password is invalid/i);
});
