import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  validBiff8Workbook,
  malformedCfbMiniFatLoop,
  malformedBiffBofLength,
} from './fixtures/candidate-intake-biff8-fixtures.js'

const CFB_SIGNATURE = Buffer.from('d0cf11e0a1b11ae1', 'hex')
const WORKBOOK_STREAM_OFFSET = 2048
const WORKBOOK_STREAM_LENGTH = 2031
const MINIFAT_FIRST_ENTRY_OFFSET = 1536

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

function countBiffEofRecords(stream) {
  let offset = 0
  let eofCount = 0
  while (offset < stream.length) {
    assert.ok(offset + 4 <= stream.length, 'BIFF record header must be complete')
    const recordId = stream.readUInt16LE(offset)
    const recordLength = stream.readUInt16LE(offset + 2)
    const recordEnd = offset + 4 + recordLength
    assert.ok(recordEnd <= stream.length, 'BIFF record must stay inside the Workbook stream')
    if (recordId === 0x000a && recordLength === 0) eofCount += 1
    offset = recordEnd
  }
  return eofCount
}

test('positive fixture is a complete CFB-wrapped BIFF8 workbook', () => {
  assert.equal(validBiff8Workbook.length, 5632)
  assert.deepEqual(validBiff8Workbook.subarray(0, 8), CFB_SIGNATURE)
  assert.equal(validBiff8Workbook.readUInt16LE(30), 9, 'CFB sector shift is 512 bytes')
  assert.equal(validBiff8Workbook.readUInt16LE(32), 6, 'CFB mini-sector shift is 64 bytes')
  const stream = validBiff8Workbook.subarray(WORKBOOK_STREAM_OFFSET, WORKBOOK_STREAM_OFFSET + WORKBOOK_STREAM_LENGTH)
  assert.equal(stream.readUInt16LE(0), 0x0809, 'Workbook begins with BIFF BOF')
  assert.equal(stream.readUInt16LE(2), 16, 'BIFF BOF record length is complete')
  assert.equal(stream.readUInt16LE(4), 0x0600, 'BIFF version is Excel 97-2003')
  assert.equal(countBiffEofRecords(stream), 2, 'Workbook globals and worksheet substreams terminate')
  assert.equal(sha256(validBiff8Workbook), 'ee8218f4d3b77967f7a978ef56ab4f9030cf1f663f235077a77ffd8ee39c0838')
})

test('malformed CFB fixture contains a self-referential MiniFAT chain', () => {
  assert.deepEqual(malformedCfbMiniFatLoop.subarray(0, 8), CFB_SIGNATURE)
  assert.equal(validBiff8Workbook.readUInt32LE(MINIFAT_FIRST_ENTRY_OFFSET), 1)
  assert.equal(malformedCfbMiniFatLoop.readUInt32LE(MINIFAT_FIRST_ENTRY_OFFSET), 0)
  assert.equal(sha256(malformedCfbMiniFatLoop), 'fb6659efa53f34e14d4e87670a9cc6e55badef07421de7998ea0d0777ebc8e75')
})

test('malformed BIFF fixture declares a BOF record beyond the Workbook stream', () => {
  const stream = malformedBiffBofLength.subarray(WORKBOOK_STREAM_OFFSET, WORKBOOK_STREAM_OFFSET + WORKBOOK_STREAM_LENGTH)
  assert.equal(stream.readUInt16LE(0), 0x0809)
  assert.equal(stream.readUInt16LE(2), 0xffff)
  assert.ok(4 + stream.readUInt16LE(2) > WORKBOOK_STREAM_LENGTH)
  assert.equal(sha256(malformedBiffBofLength), 'f1026f7fbe4e3e264732b26c155215f6657b3c8b9524a3cd4344cb0ce41be962')
})
