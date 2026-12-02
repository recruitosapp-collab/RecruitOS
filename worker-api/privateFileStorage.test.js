import test from 'node:test'
import assert from 'node:assert/strict'
import { createDecipheriv, createHash, webcrypto } from 'node:crypto'
import { createPrivateDocumentRepository } from './privateFileStorage.js'

const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-test-secret',
  tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
  encryptionKey: Buffer.alloc(32, 7).toString('base64'),
  cryptoImpl: webcrypto,
  randomUUID: () => 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
}

test('writes an encrypted RFS1 object under the configured tenant and returns safe metadata', async () => {
  let captured
  const repository = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init }
      return new Response(null, { status: 200 })
    },
  })
  const result = await repository.write('data:text/plain;base64,aGVsbG8=')
  assert.deepEqual(result, {
    privateFile: true,
    privateFileKey: config.randomUUID(),
    fileSize: 5,
    mimeType: 'text/plain',
  })
  assert.equal(captured.url.pathname.startsWith('/storage/v1/object/recruitos-private-documents/'), true)
  assert.equal(captured.url.pathname.includes(config.tenantId), true)
  assert.equal(captured.init.method, 'POST')
  assert.equal(captured.init.headers.Authorization, `Bearer ${config.serviceRoleKey}`)
  assert.equal(captured.init.headers['x-upsert'], 'false')
  const payload = new Uint8Array(captured.init.body)
  assert.deepEqual([...payload.subarray(0, 4)], [0x52, 0x46, 0x53, 0x31])
  assert.equal(payload.byteLength > 32, true)
  assert.equal(new TextDecoder().decode(payload).includes('hello'), false)
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(config.encryptionKey, 'base64'), payload.subarray(4, 16))
  decipher.setAuthTag(payload.subarray(16, 32))
  const plaintext = Buffer.concat([decipher.update(payload.subarray(32)), decipher.final()])
  assert.equal(plaintext.toString(), 'hello')
})

test('reuses a caller-supplied private object UUID with upsert for resumable migration imports', async () => {
  const stableId = '00000000-0000-4000-8000-000000000099';
  let captured;
  const repository = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async (url, init) => { captured = { url: new URL(url), init }; return new Response(null, { status: 200 }); },
  });
  const result = await repository.write('data:text/plain;base64,aGVsbG8=', stableId);
  assert.equal(result.privateFileKey, stableId);
  assert.equal(captured.init.headers['x-upsert'], 'true');
  assert.equal(captured.url.pathname.includes(config.tenantId), true);
});

test('private attachment cleanup treats a missing object as already removed', async () => {
  const repository = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async () => new Response(null, { status: 404 }),
  });
  assert.deepEqual(await repository.remove(config.randomUUID()), { deleted: false, missing: true, status: 404 });
});

test('reads and decrypts an RFS1 object into a base64 data URL', async () => {
  let stored
  const writer = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async (_url, init) => { stored = new Uint8Array(init.body); return new Response(null, { status: 200 }) },
  })
  await writer.write('data:text/plain;base64,aGVsbG8=')
  const reader = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async () => new Response(stored, { status: 200 }),
  })
  assert.equal(await reader.read(config.randomUUID(), 'text/plain'), 'data:text/plain;base64,aGVsbG8=')
})

test('removes only the tenant-scoped object path', async () => {
  let captured
  const repository = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async (url, init) => { captured = { url: new URL(url), init }; return new Response(null, { status: 200 }) },
  })
  await repository.remove(config.randomUUID())
  assert.equal(captured.init.method, 'DELETE')
  assert.equal(captured.url.pathname, '/storage/v1/object/recruitos-private-documents')
  const digest = createHash('sha256').update(config.randomUUID()).digest('hex');
  assert.deepEqual(JSON.parse(captured.init.body).prefixes, [`${config.tenantId}/${digest}.enc`])
})

test('rejects malformed data, invalid identifiers and invalid encryption keys', async () => {
  const repository = createPrivateDocumentRepository({ ...config, fetchImpl: async () => new Response(null, { status: 200 }) })
  await assert.rejects(repository.write('not-a-data-url'), /base64 data URL/)
  await assert.rejects(repository.read('../other-tenant'), /Invalid private document reference/)
  await assert.rejects(repository.write('data:text/plain;base64,aGVsbG8=', 'not-a-uuid'), /Invalid private document reference/)
  const invalidKeyRepository = createPrivateDocumentRepository({ ...config, encryptionKey: 'not-base64' });
  await assert.rejects(invalidKeyRepository.write('data:text/plain;base64,aGVsbG8='), /base64-encoded 32-byte key/)
})

test('does not leak service credentials or upstream response bodies', async () => {
  const repository = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async () => new Response('secret upstream details', { status: 500 }),
  })
  await assert.rejects(repository.read(config.randomUUID()), (error) => {
    assert.match(error.message, /HTTP 500/)
    assert.equal(error.message.includes(config.serviceRoleKey), false)
    assert.equal(error.message.includes('secret upstream details'), false)
    return true
  })
})


test('keeps the maximum RFS1 encrypted object within the 15 MiB private-storage bucket limit', async () => {
  const maximumStorageObjectBytes = 15 * 1024 * 1024
  const envelopeOverheadBytes = 4 + 12 + 16
  const source = Buffer.alloc(maximumStorageObjectBytes - envelopeOverheadBytes, 0x41)
  let stored

  const repository = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async (_url, init) => {
      stored = new Uint8Array(init.body)
      return new Response(null, { status: 200 })
    },
  })
  const metadata = await repository.write(`data:application/octet-stream;base64,${source.toString('base64')}`)

  assert.equal(metadata.fileSize, source.length)
  assert.equal(stored.byteLength, maximumStorageObjectBytes)

  const reader = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async () => new Response(stored, { status: 200 }),
  })
  assert.equal(
    await reader.read(config.randomUUID(), 'application/octet-stream'),
    `data:application/octet-stream;base64,${source.toString('base64')}`,
  )
})

test('rejects one byte above the envelope-aware 15 MiB limit before contacting Storage', async () => {
  const maximumStorageObjectBytes = 15 * 1024 * 1024
  const envelopeOverheadBytes = 4 + 12 + 16
  const oversized = Buffer.alloc(maximumStorageObjectBytes - envelopeOverheadBytes + 1).toString('base64')
  let requests = 0

  const repository = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async () => {
      requests += 1
      return new Response(null, { status: 200 })
    },
  })
  await assert.rejects(
    repository.write(`data:application/octet-stream;base64,${oversized}`),
    (error) => error.status === 413,
  )
  assert.equal(requests, 0)
})

test('rejects an oversized streamed Storage object before decryption and cancels the stream', async () => {
  let decryptCalls = 0
  let streamCancelled = false
  const cryptoImpl = {
    getRandomValues: (...args) => webcrypto.getRandomValues(...args),
    subtle: {
      digest: (...args) => webcrypto.subtle.digest(...args),
      importKey: (...args) => webcrypto.subtle.importKey(...args),
      decrypt: (...args) => {
        decryptCalls += 1
        return webcrypto.subtle.decrypt(...args)
      },
    },
  }
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(15 * 1024 * 1024 + 1))
    },
    cancel() {
      streamCancelled = true
    },
  })
  const repository = createPrivateDocumentRepository({
    ...config,
    cryptoImpl,
    fetchImpl: async () => new Response(body, { status: 200 }),
  })

  await assert.rejects(
    repository.read(config.randomUUID(), 'application/octet-stream'),
    (error) => error.status === 502,
  )
  assert.equal(decryptCalls, 0)
  assert.equal(streamCancelled, true)
})

test('rejects an oversized Storage Content-Length before consuming the response body', async () => {
  let streamCancelled = false
  const body = new ReadableStream({
    cancel() {
      streamCancelled = true
    },
  })
  const repository = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async () => new Response(body, {
      status: 200,
      headers: { 'Content-Length': String(15 * 1024 * 1024 + 1) },
    }),
  })

  await assert.rejects(
    repository.read(config.randomUUID(), 'application/octet-stream'),
    (error) => error.status === 502,
  )
  assert.equal(streamCancelled, true)
})


test('rejects malformed base64 data URLs before contacting Storage', async () => {
  let requests = 0
  const repository = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async () => { requests += 1; return new Response(null, { status: 200 }) },
  })
  for (const encoded of ['A', 'A=', 'AAAAA']) {
    await assert.rejects(
      repository.write(\`data:text/plain;base64,\${encoded}\`),
      /Uploaded file must be a base64 data URL/,
    )
  }
  assert.equal(requests, 0)
})

test('accepts valid unpadded base64 data URLs consistently with the Node adapter', async () => {
  let stored
  const writer = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async (_url, init) => { stored = new Uint8Array(init.body); return new Response(null, { status: 200 }) },
  })
  const metadata = await writer.write('data:text/plain;base64,aGVsbG8')
  assert.equal(metadata.fileSize, 5)
  const reader = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async () => new Response(stored, { status: 200 }),
  })
  assert.equal(await reader.read(config.randomUUID(), 'text/plain'), 'data:text/plain;base64,aGVsbG8=')
})

test('rejects invalid MIME types before contacting Storage', async () => {
  let requests = 0
  const repository = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async () => { requests += 1; return new Response(null, { status: 200 }) },
  })
  await assert.rejects(
    repository.read(config.randomUUID(), 'text/plain; charset=utf-8'),
    /Invalid private document MIME type/,
  )
  assert.equal(requests, 0)
})
