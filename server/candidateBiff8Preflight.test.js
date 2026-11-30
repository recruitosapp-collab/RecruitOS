import test from 'node:test'
import assert from 'node:assert/strict'
import { preflightBiff8Workbook } from '../src/candidateBiff8Preflight.js'

const FREE = 0xffffffff
const EOC = 0xfffffffe
const FATSECT = 0xfffffffd
function record(id, payload) {
  const bytes = Buffer.alloc(4 + payload.length)
  bytes.writeUInt16LE(id, 0)
  bytes.writeUInt16LE(payload.length, 2)
  payload.copy(bytes, 4)
  return bytes
}
function bof(type) {
  const p = Buffer.alloc(16)
  p.writeUInt16LE(0x0600, 0); p.writeUInt16LE(type, 2); p.writeUInt16LE(0x0dbb, 4); p.writeUInt16LE(0x07cc, 6)
  p.writeUInt32LE(0x00000041, 8); p.writeUInt32LE(0x00000006, 12)
  return record(0x0809, p)
}
function buildWorkbook() {
  const globalBof = bof(0x0005)
  const boundsPayload = Buffer.alloc(9)
  boundsPayload.writeUInt32LE(globalBof.length + 13 + 4, 0)
  boundsPayload[4] = 0; boundsPayload[5] = 0; boundsPayload[6] = 1; boundsPayload[7] = 0; boundsPayload[8] = 0x53
  const globals = Buffer.concat([globalBof, record(0x0085, boundsPayload), record(0x000a, Buffer.alloc(0))])
  const sheet = Buffer.concat([bof(0x0010), record(0x000a, Buffer.alloc(0))])
  return Buffer.concat([globals, sheet])
}
function buildCfb() {
  const workbook = buildWorkbook()
  const bytes = Buffer.alloc(512 * 5)
  const h = bytes.subarray(0, 512)
  Buffer.from('d0cf11e0a1b11ae1', 'hex').copy(h, 0)
  h.writeUInt16LE(0x003e, 24); h.writeUInt16LE(3, 26); h.writeUInt16LE(0xfffe, 28)
  h.writeUInt16LE(9, 30); h.writeUInt16LE(6, 32)
  h.writeUInt32LE(0, 40); h.writeUInt32LE(1, 44); h.writeUInt32LE(1, 48)
  h.writeUInt32LE(4096, 56); h.writeUInt32LE(2, 60); h.writeUInt32LE(1, 64)
  h.writeUInt32LE(EOC, 68); h.writeUInt32LE(0, 72)
  h.writeUInt32LE(0, 76)
  for (let i = 1; i < 109; i++) h.writeUInt32LE(FREE, 76 + i * 4)
  const fat = bytes.subarray(512, 1024)
  for (let i = 0; i < 128; i++) fat.writeUInt32LE(FREE, i * 4)
  fat.writeUInt32LE(FATSECT, 0); fat.writeUInt32LE(EOC, 4); fat.writeUInt32LE(EOC, 8); fat.writeUInt32LE(EOC, 12)
  const dir = bytes.subarray(1024, 1536)
  function dirEntry(index, name, type, left, right, child, start, size) {
    const o = index * 128
    const nameBytes = Buffer.from(name + '\0', 'utf16le')
    nameBytes.copy(dir, o); dir.writeUInt16LE(nameBytes.length, o + 64)
    dir[o + 66] = type; dir[o + 67] = 1
    dir.writeUInt32LE(left, o + 68); dir.writeUInt32LE(right, o + 72); dir.writeUInt32LE(child, o + 76)
    dir.writeUInt32LE(start, o + 116); dir.writeUInt32LE(size, o + 120); dir.writeUInt32LE(0, o + 124)
  }
  dirEntry(0, 'Root Entry', 5, FREE, FREE, 1, 3, 64)
  dirEntry(1, 'Workbook', 2, FREE, FREE, FREE, 0, workbook.length)
  const miniFat = bytes.subarray(1536, 2048)
  for (let i = 0; i < 128; i++) miniFat.writeUInt32LE(FREE, i * 4)
  miniFat.writeUInt32LE(EOC, 0)
  workbook.copy(bytes, 2048)
  return bytes
}
const valid = buildCfb()

test('preflights a bounded BIFF8 workbook with one worksheet', () => {
  const result = preflightBiff8Workbook(valid)
  assert.equal(result.format, 'BIFF8')
  assert.equal(result.sheetCount, 1)
  assert.equal(result.recordCount, 5)
})
test('rejects truncated CFB physical sectors', () => {
  assert.throws(() => preflightBiff8Workbook(valid.subarray(0, valid.length - 1)), /partial sector/)
})
test('rejects a directory self-reference before recursion', () => {
  const malformed = Buffer.from(valid)
  malformed.writeUInt32LE(0, 1024 + 76)
  assert.throws(() => preflightBiff8Workbook(malformed), /directory graph/)
})
test('rejects a cyclic FAT directory chain', () => {
  const malformed = Buffer.from(valid)
  malformed.writeUInt32LE(1, 512 + 4)
  assert.throws(() => preflightBiff8Workbook(malformed), /cyclic sector chain/)
})
test('rejects a cyclic MiniFAT workbook chain', () => {
  const malformed = Buffer.from(valid)
  malformed.writeUInt32LE(0, 1536)
  assert.throws(() => preflightBiff8Workbook(malformed), /mini-sector chain/)
})
test('rejects malformed BIFF record lengths', () => {
  const malformed = Buffer.from(valid)
  malformed.writeUInt16LE(0xffff, 2048 + 2)
  assert.throws(() => preflightBiff8Workbook(malformed), /BIFF record length/)
})
test('rejects over-limit files before parsing sectors', () => {
  assert.throws(() => preflightBiff8Workbook(valid, { maxFileBytes: 1024 }), /file size is outside/)
})
test('rejects a multi-node directory cycle without recursive traversal', () => {
  const malformed = Buffer.from(valid)
  const dir = malformed.subarray(1024, 1536)
  const o = 2 * 128
  const nameBytes = Buffer.from('Cycle\0', 'utf16le')
  nameBytes.copy(dir, o); dir.writeUInt16LE(nameBytes.length, o + 64)
  dir[o + 66] = 1; dir[o + 67] = 1
  dir.writeUInt32LE(FREE, o + 68); dir.writeUInt32LE(1, o + 72); dir.writeUInt32LE(FREE, o + 76)
  dir.writeUInt32LE(EOC, o + 116); dir.writeUInt32LE(0, o + 120)
  dir.writeUInt32LE(2, 128 + 68)
  assert.throws(() => preflightBiff8Workbook(malformed), /directory tree contains a cycle/)
})
test('rejects an out-of-range FAT sector declared by the header DIFAT', () => {
  const malformed = Buffer.from(valid)
  malformed.writeUInt32LE(99, 76)
  assert.throws(() => preflightBiff8Workbook(malformed), /header DIFAT/)
})
test('rejects BIFF streams with a missing EOF and mismatched worksheet offsets', () => {
  const outside = Buffer.from(valid)
  outside.writeUInt16LE(0x1234, 2048 + 37 + 20)
  outside.writeUInt16LE(0, 2048 + 37 + 22)
  assert.throws(() => preflightBiff8Workbook(outside), /incomplete or unbalanced/)
  const wrongOffset = Buffer.from(valid)
  wrongOffset.writeUInt32LE(0, 2048 + 20 + 4)
  assert.throws(() => preflightBiff8Workbook(wrongOffset), /worksheet offsets do not match/)
})


import {
  validBiff8Workbook,
  malformedCfbMiniFatLoop,
  malformedBiffBofLength,
} from './fixtures/candidate-intake-biff8-fixtures.js'

test('preflights the existing LibreOffice-generated BIFF8 fixture', () => {
  const result = preflightBiff8Workbook(validBiff8Workbook)
  assert.equal(result.format, 'BIFF8')
  assert.equal(result.sheetCount, 1)
  assert.equal(result.recordCount, 113)
  assert.equal(result.workbookByteLength, 2165)
})

test('rejects the existing malformed CFB MiniFAT-loop fixture', () => {
  assert.throws(
    () => preflightBiff8Workbook(malformedCfbMiniFatLoop),
    /mini-sector chain/,
  )
})

test('rejects the existing malformed BIFF BOF-length fixture', () => {
  assert.throws(
    () => preflightBiff8Workbook(malformedBiffBofLength),
    /BIFF record length/,
  )
})
