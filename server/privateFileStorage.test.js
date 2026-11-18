import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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

test('rejects files larger than the local 15 MB limit', async () => {
  const directory = await temporaryDirectory()
  const oversized = Buffer.alloc(15 * 1024 * 1024 + 1).toString('base64')
  await assert.rejects(writePrivateFile(`data:application/pdf;base64,${oversized}`, directory), { status: 413 })
})
