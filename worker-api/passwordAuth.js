import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;
const SALT_BYTES = 16;
const HASH_PATTERN = /^[a-f0-9]{128}$/i;
const SALT_PATTERN = /^[a-f0-9]{32}$/i;
const INVALID_USER_SALT = 'recruitos-invalid-user-salt';
const INVALID_USER_HASH = '0'.repeat(KEY_LENGTH * 2);

/**
 * RecruitOS legacy-compatible password hashing.
 * The persisted format intentionally matches server/index.js: a 16-byte
 * random salt encoded as hex and a 64-byte scrypt key encoded as hex.
 */
export async function hashPassword(password, { randomBytesImpl = randomBytes, scryptImpl = scrypt } = {}) {
  if (typeof password !== 'string' || password.length < 1 || password.length > 256) {
    throw new Error('RecruitOS password is invalid.');
  }
  const salt = randomBytesImpl(SALT_BYTES).toString('hex');
  const passwordHash = (await scryptImpl(password, salt, KEY_LENGTH)).toString('hex');
  return { salt, passwordHash };
}

/**
 * Verifies both current RecruitOS password records and a fixed dummy record
 * for unknown users. Callers should not reveal which field failed.
 */
export async function verifyPassword(password, user, { scryptImpl = scrypt, timingSafeEqualImpl = timingSafeEqual } = {}) {
  const candidate = typeof password === 'string' ? password.slice(0, 256) : '';
  const salt = SALT_PATTERN.test(String(user?.salt || '')) ? user.salt : INVALID_USER_SALT;
  const storedHash = HASH_PATTERN.test(String(user?.passwordHash || '')) ? user.passwordHash : INVALID_USER_HASH;
  const actual = await scryptImpl(candidate, salt, KEY_LENGTH);
  const expected = Buffer.from(storedHash, 'hex');
  const matches = timingSafeEqualImpl(actual, expected);
  return Boolean(user && user.active !== false && matches);
}
