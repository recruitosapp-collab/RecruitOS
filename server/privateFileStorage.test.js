import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, test } from 'node:test'
import { deletePrivateFile, readPrivateFile, writePrivateFile } from './privateFileStorage.js'

const temporaryDirectories = []

async function temporaryDirectory() {
  const directory = await mkdtemp(join(tmpdir(), 'recruitos-private-docs-'))
  temporaryDirectories.push(directory)
  return directory
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test('stores documents encrypted and reads back their original content', async () => {
  const directory = await temporaryDirectory()
  const source = Buffer.from('confidential candidate document')
  const dataUrl = `data:application/pdf;base64,${source.toString('base64')}`

  const metadata = await writePrivateFile(dataUrl, directory)
  const encrypted = await readFile(join(directory, createHash('sha256').update(metadata.privateFileKey).digest('hex') + '.enc'))

  assert.equal(metadata.privateFile, true)
  assert.equal(metadata.fileSize, source.length)
  assert.equal(encrypted.includes(source), false)
  assert.equal(await readPrivateFile(metadata.privateFileKey, directory, metadata.mimeType), dataUrl)
})

test('fails closed when an encrypted document has been tampered with', async () => {
  const directory = await temporaryDirectory()
  const metadata = await writePrivateFile('data:text/plain;base64,aGVsbG8=', directory)
  const key = createHash('sha256').update(metadata.privateFileKey).digest('hex') + '.enc'
  const path = join(directory, key)
  const encrypted = await readFile(path)
  encrypted[encrypted.length - 1] ^= 0xff
  await writeFile(path, encrypted)

  await assert.rejects(readPrivateFile(metadata.privateFileKey, directory, 'text/plain'))
})

test('deletes a private document without accepting path-like identifiers', async () => {
  const directory = await temporaryDirectory()
  const metadata = await writePrivateFile('data:text/plain;base64,aGVsbG8=', directory)
  await deletePrivateFile(metadata.privateFileKey, directory)
  await assert.rejects(readPrivateFile(metadata.privateFileKey, directory, 'text/plain'), { code: 'ENOENT' })
})

test('keeps the maximum RFS1 encrypted object within the 15 MiB private-storage bucket limit', async () => {
  const directory = await temporaryDirectory()
  const maximumStorageObjectBytes = 15 * 1024 * 1024
  const envelopeOverheadBytes = 4 + 12 + 16
  const source = Buffer.alloc(maximumStorageObjectBytes - envelopeOverheadBytes, 0x41)
  const dataUrl = `data:application/pdf;base64,${source.toString('base64')}`

  const metadata = await writePrivateFile(dataUrl, directory)
  const encrypted = await readFile(join(directory, createHash('sha256').update(metadata.privateFileKey).digest('hex') + '.enc'))

  assert.equal(metadata.fileSize, source.length)
  assert.equal(encrypted.length, maximumStorageObjectBytes)
  assert.equal(await readPrivateFile(metadata.privateFileKey, directory, metadata.mimeType), dataUrl)
})

test('rejects one byte above the envelope-aware 15 MiB storage limit', async () => {
  const directory = await temporaryDirectory()
  const maximumStorageObjectBytes = 15 * 1024 * 1024
  const envelopeOverheadBytes = 4 + 12 + 16
  const oversized = Buffer.alloc(maximumStorageObjectBytes - envelopeOverheadBytes + 1).toString('base64')
  await assert.rejects(writePrivateFile(`data:application/pdf;base64,${oversized}`, directory), { status: 413 })
})

test('rejects an oversized encrypted local object before attempting decryption', async () => {
  const directory = await temporaryDirectory()
  const metadata = await writePrivateFile('data:text/plain;base64,aGVsbG8=', directory)
  const path = join(directory, createHash('sha256').update(metadata.privateFileKey).digest('hex') + '.enc')
  await writeFile(path, Buffer.alloc(15 * 1024 * 1024 + 1, 0x41))

  await assert.rejects(
    readPrivateFile(metadata.privateFileKey, directory, metadata.mimeType),
    (error) => error.status === 502,
  )
})


test('rejects malformed base64 data URLs before creating local storage state', async () => {
  const directory = await temporaryDirectory()
  for (const encoded of ['A', 'A=', 'AAAAA']) {
    await assert.rejects(
      writePrivateFile(\`data:text/plain;base64,\${encoded}\`, directory),
      /Uploaded file must be a base64 data URL/,
    )
  }
  assert.deepEqual(await readdir(directory), [])
})

test('accepts valid unpadded base64 data URLs consistently with the Worker adapter', async () => {
  const directory = await temporaryDirectory()
  const metadata = await writePrivateFile('data:text/plain;base64,aGVsbG8', directory)
  assert.equal(metadata.fileSize, 5)
  assert.equal(await readPrivateFile(metadata.privateFileKey, directory, metadata.mimeType), 'data:text/plain;base64,aGVsbG8=')
})

test('rejects invalid MIME types before loading a key or reading private storage', async () => {
  const directory = await temporaryDirectory()
  await assert.rejects(
    readPrivateFile('missing-object', directory, 'text/plain; charset=utf-8'),
    /Invalid private document MIME type/,
  )
  assert.deepEqual(await readdir(directory), [])
})
