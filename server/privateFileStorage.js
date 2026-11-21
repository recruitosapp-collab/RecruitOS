import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, randomUUID } from 'node:crypto'
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { cloudPersistenceEnabled, privateDocumentsBucket, supabase, tenantId } from './cloudStore.js'
import { currentTenantId } from './tenantContext.js'

const MAX_FILE_BYTES = 15 * 1024 * 1024
const FILE_PREFIX = Buffer.from('RFS1')
const FILE_PREFIX_V2 = Buffer.from('RFS2')

async function loadKey(directory) {
  if (cloudPersistenceEnabled) {
    const value = process.env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY?.trim()
    if (!value) throw new Error('Production requires RECRUITOS_DOCUMENT_ENCRYPTION_KEY.')
    const key = Buffer.from(value, 'base64')
    if (key.length !== 32 || key.toString('base64').replace(/=+$/, '') !== value.replace(/=+$/, '')) {
      throw new Error('RECRUITOS_DOCUMENT_ENCRYPTION_KEY must be a base64-encoded 32-byte key.')
    }
    return key
  }

  await mkdir(directory, { recursive: true, mode: 0o700 })
  const keyPath = join(directory, '.document-key')
  try {
    const existing = await readFile(keyPath)
    if (existing.length !== 32) throw new Error('Private document key is invalid.')
    return existing
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }

  const key = randomBytes(32)
  try {
    const handle = await open(keyPath, 'wx', 0o600)
    try { await handle.writeFile(key); await handle.sync() } finally { await handle.close() }
    return key
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const existing = await readFile(keyPath)
    if (existing.length !== 32) throw new Error('Private document key is invalid.')
    return existing
  }
}

function safeFileName(id) {
  return createHash('sha256').update(String(id)).digest('hex') + '.enc'
}

function storageTenantId() {
  const activeTenantId = currentTenantId() || tenantId
  if (!activeTenantId) throw new Error('Tenant context is required for private document storage.')
  return activeTenantId
}

function storagePath(id) {
  return `${storageTenantId()}/${safeFileName(id)}`
}

function tenantEncryptionKey(masterKey, activeTenantId) {
  return Buffer.from(hkdfSync('sha256', masterKey, Buffer.from(activeTenantId), Buffer.from('RecruitOS-private-document-v2'), 32))
}

function dataUriParts(value) {
  const match = /^data:([\w.+-]+\/[\w.+-]+)?;base64,([A-Za-z0-9+/]*={0,2})$/.exec(value)
  if (!match) throw new Error('Uploaded file must be a base64 data URL.')
  const mimeType = match[1] || 'application/octet-stream'
  const data = Buffer.from(match[2], 'base64')
  if (data.length > MAX_FILE_BYTES) throw Object.assign(new Error('Uploaded file exceeds the 15 MB limit.'), { status: 413 })
  return { mimeType, data }
}

function encrypt(data, masterKey, activeTenantId) {
  const key = tenantEncryptionKey(masterKey, activeTenantId)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()])
  return Buffer.concat([FILE_PREFIX_V2, iv, cipher.getAuthTag(), ciphertext])
}

function decrypt(payload, masterKey, activeTenantId) {
  if (payload.length < 32) throw new Error('Private document file is invalid.')
  const prefix = payload.subarray(0, 4)
  const key = prefix.equals(FILE_PREFIX_V2) ? tenantEncryptionKey(masterKey, activeTenantId) : prefix.equals(FILE_PREFIX) ? masterKey : null
  if (!key) throw new Error('Private document file is invalid.')
  const decipher = createDecipheriv('aes-256-gcm', key, payload.subarray(4, 16))
  decipher.setAuthTag(payload.subarray(16, 32))
  return Buffer.concat([decipher.update(payload.subarray(32)), decipher.final()])
}

export async function writePrivateFile(dataUrl, directory) {
  const { mimeType, data } = dataUriParts(dataUrl)
  const key = await loadKey(directory)
  const payload = encrypt(data, key, storageTenantId())
  const privateFileKey = randomUUID()

  if (cloudPersistenceEnabled) {
    const { error } = await supabase.storage.from(privateDocumentsBucket).upload(storagePath(privateFileKey), payload, {
      contentType: 'application/octet-stream',
      upsert: false,
    })
    if (error) throw new Error(`Could not store private document: ${error.message}`)
  } else {
    const target = join(directory, safeFileName(privateFileKey))
    const temporary = `${target}.${randomBytes(6).toString('hex')}.tmp`
    await open(temporary, 'wx', 0o600).then(async (handle) => { try { await handle.writeFile(payload); await handle.sync() } finally { await handle.close() } })
    await rename(temporary, target)
  }
  return { privateFile: true, privateFileKey, fileSize: data.length, mimeType }
}

export async function readPrivateFile(id, directory, mimeType = 'application/octet-stream') {
  const key = await loadKey(directory)
  let payload
  if (cloudPersistenceEnabled) {
    const { data, error } = await supabase.storage.from(privateDocumentsBucket).download(storagePath(id))
    if (error) throw new Error(`Could not read private document: ${error.message}`)
    payload = Buffer.from(await data.arrayBuffer())
  } else {
    payload = await readFile(join(directory, safeFileName(id)))
  }
  const data = decrypt(payload, key, storageTenantId())
  return `data:${mimeType};base64,${data.toString('base64')}`
}

export async function deletePrivateFile(id, directory) {
  if (cloudPersistenceEnabled) {
    const { error } = await supabase.storage.from(privateDocumentsBucket).remove([storagePath(id)])
    if (error) throw new Error(`Could not delete private document: ${error.message}`)
    return
  }
  await unlink(join(directory, safeFileName(id))).catch((error) => { if (error.code !== 'ENOENT') throw error })
}
