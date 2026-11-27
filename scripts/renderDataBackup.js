import { constants as fsConstants } from 'node:fs'
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { lstat, open, readFile, readdir, realpath, stat, link, unlink, rm } from 'node:fs/promises'
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { gzipSync, gunzipSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'

const FORMAT = 'recruitos-tenant-backup-v1'
const MAGIC = Buffer.from('RCRBK1\r\n', 'ascii')
const BUCKET = 'recruitos-private-documents'
const EXPECTED_SUPABASE_REF = 'smabksaqfsnycavanyyv'
const MAX_SOURCE_BYTES = 128 * 1024 * 1024
const MAX_BACKUP_BYTES = 160 * 1024 * 1024
const PAGE = 500
const STORE_KEYS = ['users', 'workspace', 'documents', 'roles', 'sessions', 'audit-events', 'settings']
const TABLES = [
  ['workspace_memberships', 'tenant_id', [['id', true]]],
  ['recruitos_sessions', 'tenant_id', [['token_hash', true]]],
  ['ai_credit_ledger', 'tenant_id', [['created_at', true], ['id', true]]],
  ['platform_workspace_controls', 'tenant_id', [['tenant_id', true]]],
  ['platform_admin_audit_events', 'target_tenant_id', [['created_at', true], ['id', true]]],
]
const sha = (value) => createHash('sha256').update(value).digest('hex')
const canonical = (value) => Array.isArray(value)
  ? '[' + value.map(canonical).join(',') + ']'
  : value && typeof value === 'object'
    ? '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
    : JSON.stringify(value)
const validTenant = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
const safePath = (value) => typeof value === 'string' && value.length > 0 && !value.startsWith('/') && !value.includes('\\') && value.split('/').every((part) => part && part !== '.' && part !== '..' && !part.includes('\0'))
const derive = (key, purpose) => Buffer.from(hkdfSync('sha256', key, Buffer.from('RecruitOS backup v1'), Buffer.from(purpose), 32))

function decodeKey(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(name + ' is required.')
  const key = Buffer.from(value.trim(), 'base64')
  if (key.length !== 32 || key.toString('base64').replace(/=+$/, '') !== value.trim().replace(/=+$/, '')) throw new Error(name + ' must be canonical base64 for exactly 32 random bytes.')
  return key
}

export function assertBackupSourceAttestation(env, tenantId) {
  if (env.RECRUITOS_BACKUP_SOURCE_QUIESCED !== 'true') {
    throw new Error('Source writes must be paused and RECRUITOS_BACKUP_SOURCE_QUIESCED=true must be explicitly confirmed before export.')
  }
  if (env.RECRUITOS_BACKUP_LOCAL_SCOPE_CONFIRMED !== 'true') {
    throw new Error('The Render data directory must be inspected and confirmed tenant-exclusive; set RECRUITOS_BACKUP_LOCAL_SCOPE_CONFIRMED=true only after that review.')
  }
  if (env.RECRUITOS_BACKUP_PRODUCTION_TENANT_CONFIRMED !== 'true') {
    throw new Error('The Render tenant must be independently confirmed as the production tenant, not Preview, before export.')
  }
  const expectedFingerprint = String(env.RECRUITOS_BACKUP_EXPECTED_TENANT_SHA256 || '').trim().toLowerCase()
  if (!/^[a-f0-9]{64}$/.test(expectedFingerprint) || expectedFingerprint !== sha(String(tenantId).toLowerCase())) {
    throw new Error('RECRUITOS_BACKUP_EXPECTED_TENANT_SHA256 must match the independently verified production tenant fingerprint.')
  }
  let supabaseUrl
  try { supabaseUrl = new URL(String(env.SUPABASE_URL || '').trim()) } catch {
    throw new Error('The configured Supabase project URL is invalid.')
  }
  if (supabaseUrl.protocol !== 'https:' || supabaseUrl.hostname !== EXPECTED_SUPABASE_REF + '.supabase.co'
    || supabaseUrl.username || supabaseUrl.password || supabaseUrl.pathname !== '/'
    || supabaseUrl.search || supabaseUrl.hash) {
    throw new Error('The export must use the verified RecruitOS Supabase project.')
  }
}

function recordCount(payload) {
  if (Array.isArray(payload)) return payload.length
  if (payload && typeof payload === 'object') return Object.fromEntries(Object.entries(payload).filter(([, value]) => Array.isArray(value)).map(([key, value]) => [key, value.length]))
  return null
}

export function encryptArchive(tenantId, entries, key, metadata = {}) {
  if (!validTenant(tenantId)) throw new Error('An explicit valid tenant UUID is required.')
  if (!Array.isArray(entries) || entries.length > 10000) throw new Error('Backup entry count is invalid.')
  const seen = new Set()
  let sourceBytes = 0
  const normalized = entries.map((entry) => {
    if (!entry || !safePath(entry.path) || !Buffer.isBuffer(entry.data) || seen.has(entry.path)) throw new Error('Backup entry is unsafe or duplicated.')
    seen.add(entry.path)
    sourceBytes += entry.data.length
    if (sourceBytes > MAX_SOURCE_BYTES) throw new Error('Tenant export exceeds the 128 MiB safety limit; no partial backup was written.')
    return { ...entry, bytes: entry.data.length, sha256: sha(entry.data) }
  })
  const localPrivateReferenceCount = metadata.localPrivateReferenceCount ?? 0
  if (!Number.isSafeInteger(localPrivateReferenceCount) || localPrivateReferenceCount < 0) throw new Error('Local private reference count is invalid.')
  const manifest = {
    format: FORMAT, createdAt: metadata.createdAt || new Date().toISOString(),
    tenantId, tenantFingerprint: sha(tenantId), sourceBytes,
    entries: normalized.map(({ path, kind, bytes, sha256, storeKey, recordCount, plaintextSha256 }) => ({
      path, kind, bytes, sha256, ...(storeKey ? { storeKey } : {}),
      ...(recordCount !== undefined ? { recordCount } : {}),
      ...(plaintextSha256 ? { plaintextSha256 } : {}),
    })),
    storeCounts: metadata.storeCounts || {},
    missingStoreKeys: [...(metadata.missingStoreKeys || [])].sort(),
    relationCounts: metadata.relationCounts || {},
    privateObjectCount: metadata.privateObjectCount || 0,
    localFileCount: metadata.localFileCount || 0,
    localPrivateReferenceCount,
  }
  const manifestBytes = Buffer.from(canonical(manifest))
  if (manifestBytes.length > 4 * 1024 * 1024) throw new Error('Backup manifest exceeds 4 MiB.')
  const frames = [Buffer.alloc(4)]
  frames[0].writeUInt32BE(manifestBytes.length)
  frames.push(manifestBytes)
  for (const entry of normalized) {
    const pathBytes = Buffer.from(entry.path)
    const pathLength = Buffer.alloc(2)
    pathLength.writeUInt16BE(pathBytes.length)
    const dataLength = Buffer.alloc(8)
    dataLength.writeBigUInt64BE(BigInt(entry.bytes))
    frames.push(pathLength, pathBytes, dataLength, entry.data)
  }
  const compressed = gzipSync(Buffer.concat(frames), { level: 9 })
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', derive(key, 'archive-encryption'), iv)
  cipher.setAAD(MAGIC)
  const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()])
  const backup = Buffer.concat([MAGIC, iv, cipher.getAuthTag(), ciphertext])
  if (backup.length > MAX_BACKUP_BYTES) throw new Error('Encrypted backup exceeds 160 MiB.')
  return { backup, manifest }
}

export function createPublicBackupManifest(manifest, backupName, backup, key) {
  const safe = {
    format: FORMAT, createdAt: manifest.createdAt,
    tenantFingerprint: manifest.tenantFingerprint, backupFile: backupName,
    backupBytes: backup.length, backupSha256: sha(backup), sourceBytes: manifest.sourceBytes,
    entryCount: manifest.entries.length, storeCounts: manifest.storeCounts,
    missingStoreKeys: manifest.missingStoreKeys, relationCounts: manifest.relationCounts,
    privateObjectCount: manifest.privateObjectCount, localFileCount: manifest.localFileCount,
    localPrivateReferenceCount: manifest.localPrivateReferenceCount ?? 0,
    entries: manifest.entries.map((entry) => ({
      pathFingerprint: sha(entry.path), kind: entry.kind, bytes: entry.bytes, sha256: entry.sha256,
      ...(entry.storeKey ? { storeKey: entry.storeKey } : {}),
      ...(entry.recordCount !== undefined ? { recordCount: entry.recordCount } : {}),
      ...(entry.plaintextSha256 ? { plaintextSha256: entry.plaintextSha256 } : {}),
    })),
  }
  return { ...safe, hmacSha256: createHmac('sha256', derive(key, 'public-manifest-hmac')).update(canonical(safe)).digest('hex') }
}

export function verifyPrivateDocument(payload, key) {
  if (!Buffer.isBuffer(payload) || payload.length < 32 || payload.subarray(0, 4).toString('ascii') !== 'RFS1' || !Buffer.isBuffer(key) || key.length !== 32) throw new Error('Private document envelope is invalid.')
  const decipher = createDecipheriv('aes-256-gcm', key, payload.subarray(4, 16))
  decipher.setAuthTag(payload.subarray(16, 32))
  try {
    const plaintext = Buffer.concat([decipher.update(payload.subarray(32)), decipher.final()])
    return { plaintextBytes: plaintext.length, plaintextSha256: sha(plaintext) }
  } catch {
    throw new Error('Private document authentication failed.')
  }
}

export function verifyEncryptedBackup({ backup, key, expectedTenantId, manifest: publicFile = null }) {
  if (!validTenant(expectedTenantId)) throw new Error('An explicit valid expected restore tenant UUID is required.')
  if (!Buffer.isBuffer(backup) || backup.length < 36 || backup.length > MAX_BACKUP_BYTES || !backup.subarray(0, 8).equals(MAGIC)) throw new Error('Backup envelope is invalid.')
  const iv = backup.subarray(8, 20)
  const tag = backup.subarray(20, 36)
  const decipher = createDecipheriv('aes-256-gcm', derive(key, 'archive-encryption'), iv)
  decipher.setAAD(MAGIC)
  decipher.setAuthTag(tag)
  let archive
  try { archive = gunzipSync(Buffer.concat([decipher.update(backup.subarray(36)), decipher.final()])) } catch { throw new Error('Backup authentication/decryption failed.') }
  if (archive.length < 4) throw new Error('Backup archive is truncated.')
  let offset = 0
  const manifestLength = archive.readUInt32BE(offset); offset += 4
  if (!manifestLength || manifestLength > 4 * 1024 * 1024 || offset + manifestLength > archive.length) throw new Error('Backup manifest frame is invalid.')
  let internal
  try { internal = JSON.parse(archive.subarray(offset, offset + manifestLength).toString('utf8')) } catch { throw new Error('Backup manifest JSON is invalid.') }
  offset += manifestLength
  if (internal.format !== FORMAT || !validTenant(internal.tenantId) || internal.tenantFingerprint !== sha(internal.tenantId)) throw new Error('Backup tenant manifest is invalid.')
  if (internal.tenantId.toLowerCase() !== expectedTenantId.toLowerCase()) throw new Error('Backup tenant does not match the requested restore tenant.')
  if (!Array.isArray(internal.entries)) throw new Error('Backup entry manifest is invalid.')
  const seen = new Set()
  const entries = []
  let total = 0
  for (const entry of internal.entries) {
    if (!safePath(entry.path) || seen.has(entry.path) || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || !/^[a-f0-9]{64}$/.test(entry.sha256)) throw new Error('Backup entry metadata is invalid.')
    seen.add(entry.path)
    if (offset + 2 > archive.length) throw new Error('Backup path frame is truncated.')
    const pathLength = archive.readUInt16BE(offset); offset += 2
    if (!pathLength || offset + pathLength + 8 > archive.length) throw new Error('Backup path frame is invalid.')
    const path = archive.subarray(offset, offset + pathLength).toString('utf8'); offset += pathLength
    const length = archive.readBigUInt64BE(offset); offset += 8
    if (path !== entry.path || length !== BigInt(entry.bytes) || length > BigInt(archive.length - offset)) throw new Error('Backup frame does not match its manifest.')
    const data = archive.subarray(offset, offset + Number(length)); offset += Number(length)
    if (sha(data) !== entry.sha256) throw new Error('Backup checksum mismatch: ' + entry.path)
    total += data.length
    entries.push({ path, data })
  }
  if (offset !== archive.length || total !== internal.sourceBytes) throw new Error('Backup has trailing or missing data.')
  if (publicFile) {
    const { hmacSha256, ...safe } = publicFile
    const expected = Buffer.from(createHmac('sha256', derive(key, 'public-manifest-hmac')).update(canonical(safe)).digest('hex'), 'hex')
    const supplied = typeof hmacSha256 === 'string' && /^[a-f0-9]{64}$/i.test(hmacSha256) ? Buffer.from(hmacSha256, 'hex') : Buffer.alloc(0)
    const hmacMatches = supplied.length === expected.length && timingSafeEqual(supplied, expected)
    if (!hmacMatches || safe.backupSha256 !== sha(backup) || safe.tenantFingerprint !== internal.tenantFingerprint || safe.sourceBytes !== internal.sourceBytes || safe.entryCount !== internal.entries.length || ('localPrivateReferenceCount' in internal && safe.localPrivateReferenceCount !== internal.localPrivateReferenceCount) || !Array.isArray(safe.entries) || safe.entries.length !== internal.entries.length) throw new Error('Public backup manifest authentication failed.')
    for (let index = 0; index < internal.entries.length; index += 1) {
      const source = internal.entries[index]
      const exposed = safe.entries[index]
      if (exposed.pathFingerprint !== sha(source.path) || exposed.sha256 !== source.sha256 || exposed.bytes !== source.bytes) throw new Error('Public backup entry checksum mismatch.')
    }
  }
  return { manifest: internal, entries }
}

async function selectRows(client, table, column, tenantId, order) {
  const rows = []
  for (let offset = 0; ; offset += PAGE) {
    let query = client.from(table).select('*').eq(column, tenantId)
    for (const [field, ascending] of order) query = query.order(field, { ascending })
    const { data, error } = await query.range(offset, offset + PAGE - 1)
    if (error || !Array.isArray(data)) throw new Error('Tenant-scoped export failed for ' + table + '.')
    rows.push(...data)
    if (data.length < PAGE) return rows
  }
}

async function storageFiles(storage, bucket, tenantId, documentKey) {
  const files = []
  const paths = new Set()
  const metadata = []
  async function visit(folder) {
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await storage.from(bucket).list(folder, { limit: 100, offset, sortBy: { column: 'name', order: 'asc' } })
      if (error || !Array.isArray(data)) throw new Error('Private storage inventory failed.')
      for (const item of data) {
        if (!item || typeof item.name !== 'string' || !item.name || item.name.includes('/') || item.name === '.' || item.name === '..') throw new Error('Unsafe private storage object name.')
        const objectPath = folder + '/' + item.name
        if (!safePath(objectPath) || !objectPath.startsWith(tenantId + '/') || paths.has(objectPath)) throw new Error('Private storage tenant prefix mismatch or duplicate.')
        if (item.id == null && item.metadata == null) { await visit(objectPath); continue }
        paths.add(objectPath)
        metadata.push({ path: objectPath.slice(tenantId.length + 1), id: item.id, created_at: item.created_at || null, updated_at: item.updated_at || null, metadata: item.metadata || null })
        const { data: blob, error: downloadError } = await storage.from(bucket).download(objectPath)
        if (downloadError || !blob) throw new Error('Private object download failed (' + sha(objectPath).slice(0, 12) + ').')
        const bytes = Buffer.from(await blob.arrayBuffer())
        if (bytes.length > 15 * 1024 * 1024 + 32) throw new Error('Private object exceeds 15 MiB.')
        const verified = verifyPrivateDocument(bytes, documentKey)
        files.push({ path: 'supabase-storage/' + objectPath.slice(tenantId.length + 1), kind: 'private-object', data: bytes, plaintextSha256: verified.plaintextSha256 })
      }
      if (data.length < 100) return
    }
  }
  await visit(tenantId)
  return { files, paths, metadata }
}

export async function localFiles(dataFile, { allowMissingRoot = false } = {}) {
  const resolvedDataFile = resolve(dataFile)
  const dataRoot = dirname(resolvedDataFile)
  let root
  try { root = await realpath(dataRoot) } catch (error) {
    if (error.code === 'ENOENT' && allowMissingRoot) return []
    if (error.code === 'ENOENT') throw new Error('Configured Render data directory is missing; confirm that no local source data exists before setting RECRUITOS_BACKUP_LOCAL_DATA_ABSENT_CONFIRMED=true.')
    throw error
  }
  if (!Number.isInteger(fsConstants.O_NOFOLLOW)) throw new Error('The runtime does not support no-follow local file reads.')
  const files = []
  let totalBytes = 0
  const storeNames = [...new Set([basename(resolvedDataFile), 'workspace.json', 'documents.json', 'roles.json', 'sessions.json', 'audit-events.json', 'settings.json'])]
  const allowedTopLevel = new Set([...storeNames, 'private-documents'])
  const rootEntries = await readdir(root, { withFileTypes: true })
  for (const item of rootEntries) {
    if (!allowedTopLevel.has(item.name)) throw new Error('Unexpected entry in RecruitOS data directory; review it before export.')
  }

  async function readStable(full, info) {
    if (!info.isFile() || info.isSymbolicLink()) throw new Error('Unsupported or symbolic local data file.')
    if (!Number.isSafeInteger(info.size) || info.size < 0 || totalBytes + info.size > MAX_SOURCE_BYTES) {
      throw new Error('Local data files exceed the 128 MiB safety limit.')
    }
    const handle = await open(full, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW)
    try {
      const before = await handle.stat()
      if (!before.isFile() || before.dev !== info.dev || before.ino !== info.ino
        || before.size !== info.size || before.mtimeMs !== info.mtimeMs || before.ctimeMs !== info.ctimeMs) {
        throw new Error('Local data file changed during backup inventory.')
      }
      const data = await handle.readFile()
      const after = await handle.stat()
      if (after.dev !== before.dev || after.ino !== before.ino || after.size !== before.size
        || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs || data.length !== after.size) {
        throw new Error('Local data file changed while being read.')
      }
      totalBytes += data.length
      return data
    } finally {
      await handle.close()
    }
  }

  for (const name of storeNames) {
    const full = resolve(root, name)
    let info
    try { info = await lstat(full) } catch (error) { if (error.code === 'ENOENT') continue; throw error }
    if (info.isSymbolicLink() || !info.isFile()) throw new Error('Unexpected local store file type.')
    const data = await readStable(full, info)
    files.push({ path: 'render-local/' + name, kind: 'local-runtime-store', data })
  }

  const privateDir = resolve(root, 'private-documents')
  let privateInfo
  try { privateInfo = await lstat(privateDir) } catch (error) { if (error.code === 'ENOENT') return files; throw error }
  if (privateInfo.isSymbolicLink() || !privateInfo.isDirectory()) throw new Error('Private document directory is not a real directory.')
  const realPrivateDir = await realpath(privateDir)
  if (realPrivateDir !== root && !realPrivateDir.startsWith(root + sep)) throw new Error('Private document directory escapes the data root.')
  let localKey = null
  try {
    const keyPath = resolve(privateDir, '.document-key')
    const keyInfo = await lstat(keyPath)
    if (keyInfo.isSymbolicLink() || !keyInfo.isFile()) throw new Error('Local private document key has an unsafe file type.')
    localKey = await readStable(keyPath, keyInfo)
    if (localKey.length !== 32) throw new Error('Local private document key is missing or invalid.')
  } catch (error) { if (error.code !== 'ENOENT') throw error }

  async function walk(dir) {
    const realDir = await realpath(dir)
    if (realDir !== realPrivateDir && !realDir.startsWith(realPrivateDir + sep)) throw new Error('Private document directory traversal escaped its root.')
    for (const item of await readdir(dir, { withFileTypes: true })) {
      const full = resolve(dir, item.name)
      const info = await lstat(full)
      if (info.isSymbolicLink()) throw new Error('Symlink found in Render private-document directory.')
      if (info.isDirectory()) {
        await walk(full)
      } else if (info.isFile()) {
        if (item.name.endsWith('.tmp') || item.name.includes('.partial')) throw new Error('Incomplete temporary file found in Render data directory.')
        const path = relative(root, full).split(sep).join('/')
        if (!safePath(path)) throw new Error('Unsafe local data path.')
        const data = path === 'private-documents/.document-key' && localKey
          ? localKey
          : await readStable(full, info)
        if (path.startsWith('private-documents/') && path.endsWith('.enc')) {
          if (!localKey || localKey.length !== 32) throw new Error('Local private document key is missing or invalid.')
          const verified = verifyPrivateDocument(data, localKey)
          files.push({ path: 'render-local/' + path, kind: 'local-private-file', data, plaintextSha256: verified.plaintextSha256 })
        } else files.push({ path: 'render-local/' + path, kind: path === 'private-documents/.document-key' ? 'local-document-key' : 'local-runtime-file', data })
      } else throw new Error('Unsupported Render data directory entry.')
      if (files.length > 10000) throw new Error('Too many local files.')
    }
  }
  await walk(privateDir)
  return files
}

export function assertLocalPrivateDocumentReferences(entries, { tenantId = null, remotePaths = new Set() } = {}) {
  if (!Array.isArray(entries) || !(remotePaths instanceof Set)) throw new Error('Local private document inventory is invalid.')
  const documentsEntry = entries.find((entry) => entry?.path === 'render-local/documents.json')
  if (!documentsEntry) return 0
  let documents
  try { documents = JSON.parse(documentsEntry.data.toString('utf8')) } catch { throw new Error('Local documents store is invalid JSON.') }
  if (!Array.isArray(documents)) throw new Error('Local documents store must contain an array.')
  const localPrivatePaths = new Set(entries.filter((entry) => entry?.kind === 'local-private-file').map((entry) => entry.path))
  let referenceCount = 0
  for (const document of documents) {
    if (!document || !document.privateFile) continue
    const id = String(document.privateFileKey || document.id || '').trim()
    if (!id) throw new Error('Local private document reference has no storage identity.')
    const digest = sha(id)
    const localPath = 'render-local/private-documents/' + digest + '.enc'
    const remotePath = tenantId ? tenantId + '/' + digest + '.enc' : null
    if (!localPrivatePaths.has(localPath) && !(remotePath && remotePaths.has(remotePath))) {
      throw new Error('Local private document reference has no matching encrypted object (' + digest.slice(0, 12) + ').')
    }
    referenceCount += 1
  }
  return referenceCount
}

async function writeNewFile(path, data) {
  const temporary = path + '.' + randomUUID() + '.partial'
  const handle = await open(temporary, 'wx', 0o600)
  try { await handle.writeFile(data); await handle.sync() } catch (error) {
    await handle.close().catch(() => {})
    await rm(temporary, { force: true }).catch(() => {})
    throw error
  }
  await handle.close()
  try { await link(temporary, path); await unlink(temporary) } catch (error) {
    await rm(temporary, { force: true }).catch(() => {})
    throw error
  }
}

export async function createRenderTenantBackup(env = process.env, now = new Date()) {
  const tenantId = env.RECRUITOS_TENANT_ID && env.RECRUITOS_TENANT_ID.trim()
  if (!validTenant(tenantId)) throw new Error('RECRUITOS_TENANT_ID must be explicitly set; no default tenant is used.')
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) throw new Error('Supabase cloud credentials are required in the service environment.')
  assertBackupSourceAttestation(env, tenantId)
  if (env.RECRUITOS_BACKUP_DURABLE_TARGET_CONFIRMED !== 'true') throw new Error('Durable backup destination has not been operator-confirmed.')
  const key = decodeKey(env.RECRUITOS_BACKUP_ENCRYPTION_KEY, 'RECRUITOS_BACKUP_ENCRYPTION_KEY')
  const outputDir = env.RECRUITOS_BACKUP_OUTPUT_DIR
  if (!outputDir || !isAbsolute(outputDir)) throw new Error('RECRUITOS_BACKUP_OUTPUT_DIR must be an existing absolute directory.')
  const realOutput = await realpath(outputDir)
  const dataRoot = dirname(resolve(env.RECRUITOS_DATA_FILE || 'data/users.json'))
  const realDataRoot = await realpath(dataRoot).catch((error) => error.code === 'ENOENT' ? null : Promise.reject(error))
  if (realDataRoot && (realOutput === realDataRoot || realOutput.startsWith(realDataRoot + sep))) throw new Error('Backup destination must be outside the source data directory.')
  if (!(await stat(realOutput)).isDirectory()) throw new Error('Backup destination is not a directory.')

  const { createClient } = await import('@supabase/supabase-js')
  const client = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { autoRefreshToken: false, persistSession: false } })
  const { data: agency, error: agencyError } = await client.from('agencies').select('*').eq('id', tenantId).maybeSingle()
  if (agencyError || !agency) throw new Error('RECRUITOS_TENANT_ID did not match exactly one public.agencies row.')
  const stores = await selectRows(client, 'workspace_stores', 'tenant_id', tenantId, [['store_key', true]])
  const seen = new Set()
  for (const row of stores) {
    if (!STORE_KEYS.includes(row.store_key) || seen.has(row.store_key)) throw new Error('Workspace store inventory has an unsupported or duplicate key.')
    seen.add(row.store_key)
  }
  const missingStoreKeys = STORE_KEYS.filter((value) => !seen.has(value))
  const relations = {}
  for (const [table, column, order] of TABLES) relations[table] = await selectRows(client, table, column, tenantId, order)
  const documentKey = decodeKey(env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY, 'RECRUITOS_DOCUMENT_ENCRYPTION_KEY')
  const bucket = env.RECRUITOS_PRIVATE_DOCUMENTS_BUCKET || BUCKET
  const storage = await storageFiles(client.storage, bucket, tenantId, documentKey)
  const local = await localFiles(env.RECRUITOS_DATA_FILE || 'data/users.json', {
    allowMissingRoot: env.RECRUITOS_BACKUP_LOCAL_DATA_ABSENT_CONFIRMED === 'true',
  })
  const localPrivateReferenceCount = assertLocalPrivateDocumentReferences(local, { tenantId, remotePaths: storage.paths })
  const documentStore = stores.find((row) => row.store_key === 'documents')
  const documents = Array.isArray(documentStore && documentStore.payload) ? documentStore.payload : []
  for (const document of documents.filter((row) => row && row.privateFile)) {
    const id = String(document.privateFileKey || document.id || '')
    if (!id) throw new Error('Private document reference has no storage identity.')
    const objectPath = tenantId + '/' + sha(id) + '.enc'
    const localPath = 'render-local/private-documents/' + sha(id) + '.enc'
    if (!storage.paths.has(objectPath) && !local.some((entry) => entry.path === localPath)) throw new Error('Private document reference has no matching encrypted object (' + sha(id).slice(0, 12) + ').')
  }

  const counts = Object.fromEntries(stores.map((row) => [row.store_key, recordCount(row.payload)]))
  const entries = [
    { path: 'supabase/agencies.json', kind: 'tenant-record', data: Buffer.from(canonical(agency)), recordCount: 1 },
    ...stores.map((row) => ({ path: 'supabase/stores/' + row.store_key + '.json', kind: 'tenant-store', data: Buffer.from(canonical(row)), storeKey: row.store_key, recordCount: counts[row.store_key] })),
    ...Object.entries(relations).map(([table, rows]) => ({ path: 'supabase/' + table + '.json', kind: 'tenant-relational-records', data: Buffer.from(canonical(rows)), recordCount: rows.length })),
    { path: 'supabase-storage/objects.json', kind: 'private-object-metadata', data: Buffer.from(canonical(storage.metadata)), recordCount: storage.metadata.length },
    ...storage.files,
    ...local,
  ]
  const sourceBytes = entries.reduce((sum, entry) => sum + entry.data.length, 0)
  if (sourceBytes > MAX_SOURCE_BYTES || entries.length > 10000) throw new Error('Tenant export exceeds the safety limit; no partial backup was written.')
  const fingerprint = sha(tenantId)
  const backupName = 'recruitos-' + fingerprint.slice(0, 16) + '-' + now.toISOString().replace(/[:.]/g, '-') + '-' + randomUUID().slice(0, 8) + '.rbackup'
  const backupPath = resolve(realOutput, backupName)
  const { backup, manifest } = encryptArchive(tenantId, entries, key, {
    createdAt: now.toISOString(), storeCounts: counts, missingStoreKeys,
    relationCounts: Object.fromEntries(Object.entries(relations).map(([table, rows]) => [table, rows.length])),
    privateObjectCount: storage.files.length, localFileCount: local.length, localPrivateReferenceCount,
  })
  const verified = verifyEncryptedBackup({ backup, key, expectedTenantId: tenantId })
  if (verified.entries.length !== entries.length || verified.manifest.tenantFingerprint !== fingerprint) throw new Error('Encrypted backup self-verification failed.')
  await writeNewFile(backupPath, backup)
  const publicFile = createPublicBackupManifest(manifest, backupName, backup, key)
  verifyEncryptedBackup({ backup, key, expectedTenantId: tenantId, manifest: publicFile })
  const manifestPath = backupPath + '.manifest.json'
  await writeNewFile(manifestPath, Buffer.from(JSON.stringify(publicFile, null, 2) + '\n'))
  const written = await readFile(backupPath)
  const writtenManifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  if (sha(written) !== publicFile.backupSha256) throw new Error('Written backup checksum mismatch.')
  verifyEncryptedBackup({ backup: written, key, expectedTenantId: tenantId, manifest: writtenManifest })
  return {
    backupFile: basename(backupPath), manifestFile: basename(manifestPath),
    tenantFingerprint: fingerprint, storeCounts: counts, missingStoreKeys,
    relationCounts: publicFile.relationCounts, privateObjectCount: storage.files.length,
    localFileCount: local.length, localPrivateReferenceCount, sourceEntryCount: entries.length, sourceBytes,
    encryptedBackupBytes: written.length, backupSha256: sha(written), verified: true,
  }
}

async function main() {
  try { process.stdout.write(JSON.stringify(await createRenderTenantBackup(), null, 2) + '\n') }
  catch (error) { process.stderr.write('RecruitOS backup stopped safely: ' + error.message + '\n'); process.exitCode = 1 }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main()
