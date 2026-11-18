import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'

const MAX_FILE_BYTES = 15 * 1024 * 1024
const FILE_PREFIX = Buffer.from('RFS1')

async function loadKey(directory) {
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

function dataUriParts(value) {
  const match = /^data:([\w.+-]+\/[\w.+-]+)?;base64,([A-Za-z0-9+/]*={0,2})$/.exec(value)
  if (!match) throw new Error('Uploaded file must be a base64 data URL.')
  const mimeType = match[1] || 'application/octet-stream'
  const data = Buffer.from(match[2], 'base64')
  if (data.length > MAX_FILE_BYTES) throw Object.assign(new Error('Uploaded file exceeds the 15 MB limit.'), { status: 413 })
  return { mimeType, data }
}

export async function writePrivateFile(dataUrl, directory) {
  const { mimeType, data } = dataUriParts(dataUrl)
  const key = await loadKey(directory)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()])
  const payload = Buffer.concat([FILE_PREFIX, iv, cipher.getAuthTag(), encrypted])
  const privateFileKey = randomUUID()
  const target = join(directory, safeFileName(privateFileKey))
  const temporary = `${target}.${randomBytes(6).toString('hex')}.tmp`
  await open(temporary, 'wx', 0o600).then(async (handle) => { try { await handle.writeFile(payload); await handle.sync() } finally { await handle.close() } })
  await rename(temporary, target)
  return { privateFile: true, privateFileKey, fileSize: data.length, mimeType }
}

export async function readPrivateFile(id, directory, mimeType = 'application/octet-stream') {
  const [key, payload] = await Promise.all([loadKey(directory), readFile(join(directory, safeFileName(id)))])
  if (payload.length < 32 || !payload.subarray(0, 4).equals(FILE_PREFIX)) throw new Error('Private document file is invalid.')
  const iv = payload.subarray(4, 16)
  const tag = payload.subarray(16, 32)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  const data = Buffer.concat([decipher.update(payload.subarray(32)), decipher.final()])
  return `data:${mimeType};base64,${data.toString('base64')}`
}

export async function deletePrivateFile(id, directory) {
  await unlink(join(directory, safeFileName(id))).catch((error) => { if (error.code !== 'ENOENT') throw error })
}
