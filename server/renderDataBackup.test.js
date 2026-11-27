import test from 'node:test'
import assert from 'node:assert/strict'
import { createCipheriv, createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  encryptArchive,
  createPublicBackupManifest,
  verifyEncryptedBackup,
  verifyPrivateDocument,
  assertBackupSourceAttestation,
  assertLocalPrivateDocumentReferences,
  localFiles,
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

test('backup verification requires an explicit expected tenant', () => {
  const source = fixture()
  assert.throws(() => verifyEncryptedBackup({ backup: source.backup, key }), /explicit valid expected restore tenant/)
  assert.throws(() => verifyEncryptedBackup({ backup: source.backup, key, expectedTenantId: 'invalid' }), /explicit valid expected restore tenant/)
})

test('backup source, production tenant fingerprint and Supabase project must be independently attested', () => {
  const valid = {
    RECRUITOS_BACKUP_SOURCE_QUIESCED: 'true',
    RECRUITOS_BACKUP_LOCAL_SCOPE_CONFIRMED: 'true',
    RECRUITOS_BACKUP_PRODUCTION_TENANT_CONFIRMED: 'true',
    RECRUITOS_BACKUP_EXPECTED_TENANT_SHA256: sha(tenantA),
    SUPABASE_URL: 'https://smabksaqfsnycavanyyv.supabase.co',
  }
  assert.throws(() => assertBackupSourceAttestation({}, tenantA), /SOURCE_QUIESCED/)
  assert.throws(() => assertBackupSourceAttestation({
    RECRUITOS_BACKUP_SOURCE_QUIESCED: 'true',
  }, tenantA), /tenant-exclusive/)
  assert.throws(() => assertBackupSourceAttestation({
    ...valid, RECRUITOS_BACKUP_PRODUCTION_TENANT_CONFIRMED: 'false',
  }, tenantA), /production tenant/)
  assert.throws(() => assertBackupSourceAttestation({
    ...valid, RECRUITOS_BACKUP_EXPECTED_TENANT_SHA256: sha(tenantB),
  }, tenantA), /fingerprint/)
  assert.throws(() => assertBackupSourceAttestation({
    ...valid, SUPABASE_URL: 'https://preview-project.supabase.co',
  }, tenantA), /verified RecruitOS Supabase project/)
  assert.doesNotThrow(() => assertBackupSourceAttestation(valid, tenantA))
})

test('malformed public manifest HMAC is rejected without a length exception', () => {
  const source = fixture()
  const publicFile = createPublicBackupManifest(source.manifest, 'tenant-backup.rbackup', source.backup, key)
  assert.throws(() => verifyEncryptedBackup({
    backup: source.backup, key, expectedTenantId: tenantA,
    manifest: { ...publicFile, hmacSha256: '00' },
  }), /manifest authentication failed/)
})

test('local export includes only the configured stores and private-document directory', async () => {
  const root = await mkdtemp(join(tmpdir(), 'recruitos-backup-'))
  try {
    await writeFile(join(root, 'users.json'), '[]')
    await writeFile(join(root, 'workspace.json'), '{}')
    await mkdir(join(root, 'private-documents'))
    await writeFile(join(root, 'private-documents', '.document-key'), randomBytes(32))
    const files = await localFiles(join(root, 'users.json'))
    assert.deepEqual(files.map((entry) => entry.path).sort(), [
      'render-local/private-documents/.document-key',
      'render-local/users.json',
      'render-local/workspace.json',
    ])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('local export refuses unrelated top-level files instead of packaging them', async () => {
  const root = await mkdtemp(join(tmpdir(), 'recruitos-backup-'))
  try {
    await writeFile(join(root, 'users.json'), '[]')
    await writeFile(join(root, '.env'), 'UNRELATED=must-not-export')
    await assert.rejects(() => localFiles(join(root, 'users.json')), /Unexpected entry/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('local export rejects symlinked store files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'recruitos-backup-'))
  const outsideDir = await mkdtemp(join(tmpdir(), 'recruitos-outside-'))
  const outside = join(outsideDir, randomUUID() + '.json')
  try {
    await writeFile(outside, '[]')
    await symlink(outside, join(root, 'users.json'))
    await assert.rejects(() => localFiles(join(root, 'users.json')), /symbolic|file type/i)
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(outsideDir, { recursive: true, force: true })
  }
})


test('missing local data root requires explicit confirmation that no local source exists', async () => {
  const missing = join(tmpdir(), 'recruitos-backup-missing-' + randomUUID(), 'users.json')
  await assert.rejects(() => localFiles(missing), /LOCAL_DATA_ABSENT_CONFIRMED/)
  assert.deepEqual(await localFiles(missing, { allowMissingRoot: true }), [])
})

test('local document references must resolve to a verified local or tenant-prefixed encrypted object', async () => {
  const root = await mkdtemp(join(tmpdir(), 'recruitos-backup-'))
  const documentId = randomUUID()
  const documentKey = randomBytes(32)
  const privateDir = join(root, 'private-documents')
  try {
    await writeFile(join(root, 'documents.json'), JSON.stringify([
      { id: documentId, privateFile: true, privateFileKey: documentId },
    ]))
    await mkdir(privateDir)
    await writeFile(join(privateDir, '.document-key'), documentKey)
    let files = await localFiles(join(root, 'users.json'))
    assert.throws(() => assertLocalPrivateDocumentReferences(files), /no matching encrypted object/)
    await writeFile(join(privateDir, sha(documentId) + '.enc'), privateFile(Buffer.from('private CV'), documentKey))
    files = await localFiles(join(root, 'users.json'))
    assert.equal(assertLocalPrivateDocumentReferences(files), 1)
    assert.equal(assertLocalPrivateDocumentReferences(files, {
      tenantId: tenantA,
      remotePaths: new Set([tenantA + '/' + sha(documentId) + '.enc']),
    }), 1)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('public backup manifest authenticates local private-reference counts', () => {
  const source = encryptArchive(tenantA, [], key, { localPrivateReferenceCount: 2 })
  const publicFile = createPublicBackupManifest(source.manifest, 'tenant-backup.rbackup', source.backup, key)
  assert.equal(publicFile.localPrivateReferenceCount, 2)
  assert.doesNotThrow(() => verifyEncryptedBackup({
    backup: source.backup, key, expectedTenantId: tenantA, manifest: publicFile,
  }))
  assert.throws(() => verifyEncryptedBackup({
    backup: source.backup, key, expectedTenantId: tenantA,
    manifest: { ...publicFile, localPrivateReferenceCount: 1 },
  }), /manifest authentication failed/)
})
