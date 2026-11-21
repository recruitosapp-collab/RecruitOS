import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate as yieldImmediate } from 'node:timers/promises'
import { enqueueTenantQueue } from './tenantQueue.js'

test('tenant queues serialize operations for the same tenant only', async () => {
  const queues = new Map()
  let releaseA
  const gateA = new Promise(resolve => { releaseA = resolve })
  const events = []

  const a1 = enqueueTenantQueue(queues, 'tenant-a', async () => {
    events.push('a1-start')
    await gateA
    events.push('a1-end')
  })
  const a2 = enqueueTenantQueue(queues, 'tenant-a', async () => { events.push('a2') })
  const b1 = enqueueTenantQueue(queues, 'tenant-b', async () => { events.push('b1') })

  await b1
  assert.deepEqual(events, ['a1-start', 'b1'])
  assert.equal(events.includes('a2'), false)

  releaseA()
  await Promise.all([a1, a2])
  await yieldImmediate()
  assert.deepEqual(events, ['a1-start', 'b1', 'a1-end', 'a2'])
  assert.equal(queues.size, 0)
})

test('a rejected tenant operation does not poison its queue', async () => {
  const queues = new Map()
  const rejected = enqueueTenantQueue(queues, 'tenant-a', async () => { throw new Error('expected failure') })
  await assert.rejects(rejected, /expected failure/)
  const recovered = await enqueueTenantQueue(queues, 'tenant-a', async () => 'ok')
  assert.equal(recovered, 'ok')
  await yieldImmediate()
  assert.equal(queues.size, 0)
})
