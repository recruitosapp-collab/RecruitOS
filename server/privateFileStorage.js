import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdir, open, readFile, rename, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { cloudPersistenceEnabled, privateDocumentsBucket, supabase, tenantId } from './cloudStore.js'

const FILE_PREFIX = Buffer.from('RFS1')
const MAX_STORAGE_OBJECT_BYTES = 15 * 1024 * 1024
const ENCRYPTED_FILE_OVERHEAD_BYTES = FILE_PREFIX.length + 12 + 16
// Supabase Storage applies its 15 MiB limit to the encrypted object, not the plaintext.
const MAX_FILE_BYTES = MAX_STORAGE_OBJECT_BYTES - ENCRYPTED_FILE_OVERHEAD_BYTES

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

function storagePath(id) {
  return `${tenantId}/${safeFileName(id)}`
}

function dataUriParts(value) {
  const match = /^data:([\w.+-]+\/[\w.+-]+)?;base64,([A-Za-z0-9+/]*={0,2})$/.exec(value)
  if (!match) throw new Error('Uploaded file must be a base64 data URL.')
  const mimeType = match[1] || 'application/octet-stream'
  let binary;
  try { binary = atob(match[2]); } catch { throw new Error('Uploaded file must be a base64 data URL.'); }
  const data = Buffer.from(binary, 'binary')
  if (data.length > MAX_FILE_BYTES) throw Object.assign(new Error('Uploaded file exceeds the 15 MiB encrypted private-document storage limit.'), { status: 413 })
  return { mimeType, data }
}

function encrypt(data, key) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()])
  return Buffer.concat([FILE_PREFIX, iv, cipher.getAuthTag(), ciphertext])
}

function decrypt(payload, key) {
  if (payload.length < 32 || !payload.subarray(0, 4).equals(FILE_PREFIX)) throw new Error('Private document file is invalid.')
  const decipher = createDecipheriv('aes-256-gcm', key, payload.subarray(4, 16))
  decipher.setAuthTag(payload.subarray(16, 32))
  return Buffer.concat([decipher.update(payload.subarray(32)), decipher.final()])
}

export async function writePrivateFile(dataUrl, directory) {
  const { mimeType, data } = dataUriParts(dataUrl)
  const key = await loadKey(directory)
  const payload = encrypt(data, key)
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

function assertEncryptedPayloadSize(size) {
  if (!Number.isSafeInteger(size) || size < 0 || size > MAX_STORAGE_OBJECT_BYTES) {
    throw Object.assign(new Error('Private document file exceeds the encrypted storage limit.'), { status: 502 })
  }
}

export async function readPrivateFile(id, directory, mimeType = 'application/octet-stream') {
  if (!/^[\w.+-]+\/[\w.+-]+$/.test(String(mimeType))) throw new Error('Invalid private document MIME type.')
  const key = await loadKey(directory)
  let payload
  if (cloudPersistenceEnabled) {
    const { data, error } = await supabase.storage.from(privateDocumentsBucket).download(storagePath(id))
    if (error) throw new Error(`Could not read private document: ${error.message}`)
    if (Number.isFinite(data?.size)) assertEncryptedPayloadSize(data.size)
    payload = Buffer.from(await data.arrayBuffer())
  } else {
    const path = join(directory, safeFileName(id))
    const fileInfo = await stat(path)
    assertEncryptedPayloadSize(fileInfo.size)
    payload = await readFile(path)
  }
  assertEncryptedPayloadSize(payload.length)
  const data = decrypt(payload, key)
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
