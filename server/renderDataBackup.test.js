import test from 'node:test'
import assert from 'node:assert/strict'
import { createCipheriv, createHash, randomBytes } from 'node:crypto'
import { mkdtemp, rm, writeFile, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  encryptArchive,
  createPublicBackupManifest,
  verifyEncryptedBackup,
  verifyPrivateDocument,
  createBackupSourceBudget,
  createRenderTenantBackup,
  readLocalDocumentKey,
} from '../scripts/renderDataBackup.js'

const tenantA = '11111111-1111-4111-8111-111111111111'
const tenantB = '22222222-2222-4222-8222-222222222222'
const key = randomBytes(32)
const sha = (value) => createHash('sha256').update(value).digest('hex')
const fixture = (metadata = {}) => encryptArchive(tenantA, [
  { path: 'supabase/stores/roles.json', kind: 'tenant-store', storeKey: 'roles', recordCount: 1, data: Buffer.from('[{"id":"owner"}]') },
], key, metadata)

function privateFile(value, documentKey) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', documentKey, iv)
  const encrypted = Buffer.concat([cipher.update(value), cipher.final()])
  return Buffer.concat([Buffer.from('RFS1'), iv, cipher.getAuthTag(), encrypted])
}

test('encrypted backup round-trips tenant data and checksums', () => {
  const source = fixture()
  const result = verifyEncryptedBackup({ backup: source.backup, key, expectedTenantId: tenantA })
  assert.equal(result.manifest.tenantFingerprint, sha(tenantA))
  assert.equal(result.entries[0].data.toString(), '[{"id":"owner"}]')
})

test('backup cannot be restored into a different tenant', () => {
  const source = fixture()
  assert.throws(() => verifyEncryptedBackup({ backup: source.backup, key, expectedTenantId: tenantB }), /does not match/)
})

test('ciphertext tampering fails GCM authentication', () => {
  const source = fixture()
  const tampered = Buffer.from(source.backup)
  tampered[tampered.length - 1] ^= 1
  assert.throws(() => verifyEncryptedBackup({ backup: tampered, key, expectedTenantId: tenantA }), /authentication\/decryption failed/)
})

test('wrong encryption key is rejected', () => {
  const source = fixture()
  assert.throws(() => verifyEncryptedBackup({ backup: source.backup, key: randomBytes(32), expectedTenantId: tenantA }), /authentication\/decryption failed/)
})

test('path traversal and duplicate archive entries are rejected', () => {
  assert.throws(() => encryptArchive(tenantA, [{ path: '../users.json', data: Buffer.from('[]') }], key), /unsafe or duplicated/)
  assert.throws(() => encryptArchive(tenantA, [
    { path: 'users.json', data: Buffer.from('[]') },
    { path: 'users.json', data: Buffer.from('[]') },
  ], key), /unsafe or duplicated/)
})

test('public manifest exposes only tenant fingerprint and authenticates per-entry checksums', () => {
  const source = fixture()
  const publicFile = createPublicBackupManifest(source.manifest, 'tenant-backup.rbackup', source.backup, key)
  assert.equal(JSON.stringify(publicFile).includes(tenantA), false)
  assert.equal(publicFile.entries[0].storeKey, 'roles')
  assert.equal(publicFile.entries[0].sha256, source.manifest.entries[0].sha256)
  assert.doesNotThrow(() => verifyEncryptedBackup({ backup: source.backup, key, expectedTenantId: tenantA, manifest: publicFile }))
  const tampered = { ...publicFile, sourceBytes: publicFile.sourceBytes + 1 }
  assert.throws(() => verifyEncryptedBackup({ backup: source.backup, key, expectedTenantId: tenantA, manifest: tampered }), /manifest authentication failed/)
})

test('private document AES-GCM envelope verifies plaintext checksum', () => {
  const documentKey = randomBytes(32)
  const plain = Buffer.from('private CV fixture')
  const result = verifyPrivateDocument(privateFile(plain, documentKey), documentKey)
  assert.equal(result.plaintextBytes, plain.length)
  assert.equal(result.plaintextSha256, sha(plain))
})

test('private document corruption is rejected', () => {
  const documentKey = randomBytes(32)
  const payload = privateFile(Buffer.from('private'), documentKey)
  payload[payload.length - 1] ^= 1
  assert.throws(() => verifyPrivateDocument(payload, documentKey), /authentication failed/)
})

test('missing stores are recorded and never synthesized', () => {
  const source = encryptArchive(tenantA, [], key, { missingStoreKeys: ['users', 'workspace'] })
  const result = verifyEncryptedBackup({ backup: source.backup, key, expectedTenantId: tenantA })
  assert.deepEqual(result.manifest.missingStoreKeys, ['users', 'workspace'])
})

test('backup refuses malformed tenant identifiers', () => {
  assert.throws(() => encryptArchive('not-a-tenant', [], key), /explicit valid tenant UUID/)
})


test('source byte budget is cumulative and rejects before another source is read', () => {
  const budget = createBackupSourceBudget(10)
  assert.equal(budget.reserve(6, 'first source'), 6)
  assert.throws(() => budget.reserve(5, 'second source'), /exceed the 10 byte source budget/)
  assert.equal(budget.used, 6)
  assert.throws(() => budget.reserve(-1), /byte count is invalid/)
  assert.throws(() => createBackupSourceBudget(Number.MAX_SAFE_INTEGER + 1), /limit is invalid/)
})

test('Render backup requires an explicit write-quiescence attestation before connecting to Supabase', async () => {
  await assert.rejects(createRenderTenantBackup({
    RECRUITOS_TENANT_ID: tenantA,
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SECRET_KEY: 'not-a-real-secret',
    RECRUITOS_BACKUP_DURABLE_TARGET_CONFIRMED: 'true',
  }), /write-quiescence attestation/)
})

test('missing local data directory requires an explicit operator absence reference', async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'recruitos-backup-preflight-'))
  const keyValue = randomBytes(32).toString('base64')
  try {
    await assert.rejects(createRenderTenantBackup({
      RECRUITOS_TENANT_ID: tenantA,
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SECRET_KEY: 'not-a-real-secret',
      RECRUITOS_BACKUP_DURABLE_TARGET_CONFIRMED: 'true',
      RECRUITOS_BACKUP_WRITES_QUIESCED: 'true',
      RECRUITOS_BACKUP_QUIESCENCE_REFERENCE: 'maintenance-window-2026-11-27',
      RECRUITOS_BACKUP_ENCRYPTION_KEY: keyValue,
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: keyValue,
      RECRUITOS_BACKUP_OUTPUT_DIR: outputDir,
      RECRUITOS_DATA_FILE: join(outputDir, 'missing-data-root', 'users.json'),
    }), /local data directory is missing/)
  } finally {
    await rm(outputDir, { recursive: true, force: true })
  }
})

test('source collection reserves storage blob bytes before materializing the blob and reads local files through the bounded reader', async () => {
  const source = await (await import('node:fs/promises')).readFile(new URL('../scripts/renderDataBackup.js', import.meta.url), 'utf8')
  const blobSize = source.indexOf('budget.reserve(blobBytes,')
  const blobRead = source.indexOf('blob.arrayBuffer()')
  const localBudget = source.indexOf('budget.reserve(before.size, label)')
  const localRead = source.indexOf('handle.read(chunk')
  assert.ok(blobSize >= 0 && blobRead > blobSize)
  assert.ok(localBudget >= 0 && localRead > localBudget)
})


test('local document key reader accepts only a stable regular 32-byte file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'recruitos-document-key-'))
  const keyPath = join(root, '.document-key')
  const outsidePath = join(root, 'outside-key')
  const linkedPath = join(root, 'linked-key')
  try {
    const key = randomBytes(32)
    await writeFile(keyPath, key)
    assert.deepEqual(await readLocalDocumentKey(keyPath), key)
    await writeFile(keyPath, randomBytes(33))
    await assert.rejects(readLocalDocumentKey(keyPath), /regular 32-byte file/)
    await writeFile(outsidePath, randomBytes(32))
    await symlink(outsidePath, linkedPath)
    await assert.rejects(readLocalDocumentKey(linkedPath), /regular 32-byte file/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
