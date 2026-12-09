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
function buildCfbWithWorkbook(workbook, options = {}) {
  const majorVersion = options.majorVersion ?? 3
  if (![3, 4].includes(majorVersion)) throw new Error('Synthetic CFB major version must be 3 or 4.')
  if (workbook.length === 0 || workbook.length >= 4096) throw new Error('Synthetic workbook must fit the CFB mini stream.')
  const sectorSize = majorVersion === 4 ? 4096 : 512
  const sectorShift = majorVersion === 4 ? 12 : 9
  const miniSectorCount = Math.ceil(workbook.length / 64)
  const rootSize = miniSectorCount * 64
  const rootSectorCount = Math.ceil(rootSize / sectorSize)
  const extraSectors = options.extraSectors ?? 0
  if (!Number.isInteger(extraSectors) || extraSectors < 0 || extraSectors > 4) throw new Error('Synthetic CFB extra-sector count must be between zero and four.')
  const physicalCount = 3 + rootSectorCount + extraSectors
  const bytes = Buffer.alloc(sectorSize * (physicalCount + 1))
  const h = bytes.subarray(0, 512)
  Buffer.from('d0cf11e0a1b11ae1', 'hex').copy(h, 0)
  h.writeUInt16LE(0x003e, 24); h.writeUInt16LE(majorVersion, 26); h.writeUInt16LE(0xfffe, 28)
  h.writeUInt16LE(sectorShift, 30); h.writeUInt16LE(6, 32)
  h.writeUInt32LE(majorVersion === 4 ? 1 : 0, 40); h.writeUInt32LE(1, 44); h.writeUInt32LE(1, 48)
  h.writeUInt32LE(4096, 56); h.writeUInt32LE(2, 60); h.writeUInt32LE(1, 64)
  h.writeUInt32LE(EOC, 68); h.writeUInt32LE(0, 72)
  h.writeUInt32LE(0, 76)
  for (let i = 1; i < 109; i++) h.writeUInt32LE(FREE, 76 + i * 4)
  const fat = bytes.subarray(sectorSize, sectorSize * 2)
  for (let i = 0; i < sectorSize / 4; i++) fat.writeUInt32LE(FREE, i * 4)
  fat.writeUInt32LE(FATSECT, 0); fat.writeUInt32LE(EOC, 4); fat.writeUInt32LE(EOC, 8)
  for (let i = 0; i < rootSectorCount; i++) fat.writeUInt32LE(i + 1 < rootSectorCount ? 3 + i + 1 : EOC, (3 + i) * 4)
  const dir = bytes.subarray(sectorSize * 2, sectorSize * 3)
  function dirEntry(index, name, type, left, right, child, start, size) {
    const o = index * 128
    const nameBytes = Buffer.from(name + '\0', 'utf16le')
    nameBytes.copy(dir, o); dir.writeUInt16LE(nameBytes.length, o + 64)
    dir[o + 66] = type; dir[o + 67] = 1
    dir.writeUInt32LE(left, o + 68); dir.writeUInt32LE(right, o + 72); dir.writeUInt32LE(child, o + 76)
    dir.writeUInt32LE(start, o + 116); dir.writeUInt32LE(size, o + 120); dir.writeUInt32LE(0, o + 124)
  }
  dirEntry(0, 'Root Entry', 5, FREE, FREE, 1, 3, rootSize)
  dirEntry(1, 'Workbook', 2, FREE, FREE, FREE, 0, workbook.length)
  const miniFat = bytes.subarray(sectorSize * 3, sectorSize * 4)
  for (let i = 0; i < sectorSize / 4; i++) miniFat.writeUInt32LE(FREE, i * 4)
  for (let i = 0; i < miniSectorCount; i++) miniFat.writeUInt32LE(i + 1 < miniSectorCount ? i + 1 : EOC, i * 4)
  workbook.copy(bytes, sectorSize * 4)
  return bytes
}
function buildCfb() { return buildCfbWithWorkbook(buildWorkbook()) }
const valid = buildCfb()

test('preflights a bounded BIFF8 workbook with one worksheet', () => {
  const result = preflightBiff8Workbook(valid)
  assert.equal(result.format, 'BIFF8')
  assert.equal(result.sheetCount, 1)
  assert.equal(result.recordCount, 5)
})

test('preflights a CFB v4 BIFF8 workbook with 4096-byte sectors and a declared directory chain', () => {
  const workbook = buildCfbWithWorkbook(buildWorkbook(), { majorVersion: 4 })
  const result = preflightBiff8Workbook(workbook)
  assert.equal(result.format, 'BIFF8')
  assert.equal(result.sheetCount, 1)
})

test('rejects a CFB v4 directory chain whose sector count disagrees with the header', () => {
  const malformed = buildCfbWithWorkbook(buildWorkbook(), { majorVersion: 4 })
  malformed.writeUInt32LE(2, 40)
  assert.throws(() => preflightBiff8Workbook(malformed), /directory stream sector count does not match its declared size/)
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

test('rejects unsupported CFB minor versions before reading allocation tables', () => {
  const malformed = Buffer.from(valid)
  malformed.writeUInt16LE(0x003d, 24)
  assert.throws(() => preflightBiff8Workbook(malformed), /CFB minor version is unsupported/)
})

test('rejects non-contiguous CFB header DIFAT entries', () => {
  const malformed = Buffer.from(valid)
  const firstFatSector = malformed.readUInt32LE(76)
  malformed.writeUInt32LE(FREE, 76)
  malformed.writeUInt32LE(firstFatSector, 80)
  assert.throws(
    () => preflightBiff8Workbook(malformed),
    /CFB header DIFAT contains a FAT sector after an unused slot/,
  )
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

test('rejects FAT allocation markers that are not declared in the CFB header', () => {
  const orphanFat = buildCfbWithWorkbook(buildWorkbook(), { extraSectors: 1 })
  orphanFat.writeUInt32LE(FATSECT, 512 + 4 * 4)
  assert.throws(() => preflightBiff8Workbook(orphanFat), /CFB FAT marks an undeclared FAT sector/)

  const orphanDifat = buildCfbWithWorkbook(buildWorkbook(), { extraSectors: 1 })
  orphanDifat.writeUInt32LE(0xfffffffc, 512 + 4 * 4)
  assert.throws(() => preflightBiff8Workbook(orphanDifat), /CFB FAT marks an undeclared DIFAT sector/)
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

test('preflights the LibreOffice BIFF8 fixture including short CFB directory stream names', () => {
  assert.equal(validBiff8Workbook.readUInt16LE(24), 0x003b)
  const result = preflightBiff8Workbook(validBiff8Workbook)
  assert.equal(result.format, 'BIFF8')
  assert.equal(result.sheetCount, 1)
  assert.equal(result.recordCount, 108)
  assert.equal(result.workbookByteLength, 2031)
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

function makeSstPayload({ total = 1, unique = 1, characterCount = 1, flags = 0, characters = [0x41] } = {}) {
  const header = Buffer.alloc(11)
  header.writeUInt32LE(total, 0); header.writeUInt32LE(unique, 4)
  header.writeUInt16LE(characterCount, 8); header[10] = flags
  return Buffer.concat([header, Buffer.from(characters)])
}
function buildSstWorkbook(chunks, stringIndex = 0, worksheetRecords = []) {
  const globalBof = bof(0x0005)
  const sstRecords = chunks.map((chunk, index) => record(index === 0 ? 0x00fc : 0x003c, chunk))
  const boundsPayload = Buffer.alloc(9)
  const globalEof = record(0x000a, Buffer.alloc(0))
  const sheetOffset = globalBof.length + 13 + sstRecords.reduce((sum, item) => sum + item.length, 0) + globalEof.length
  boundsPayload.writeUInt32LE(sheetOffset, 0)
  boundsPayload[4] = 0; boundsPayload[5] = 0; boundsPayload[6] = 1; boundsPayload[7] = 0; boundsPayload[8] = 0x53
  const boundsRecord = record(0x0085, boundsPayload)
  const globals = Buffer.concat([globalBof, boundsRecord, ...sstRecords, globalEof])
  const label = Buffer.alloc(10)
  label.writeUInt32LE(stringIndex, 6)
  const sheet = Buffer.concat([bof(0x0010), ...worksheetRecords, record(0x00fd, label), record(0x000a, Buffer.alloc(0))])
  return Buffer.concat([globals, sheet])
}

function buildEncryptedWorkbook() {
  const globalBof = bof(0x0005)
  const filePass = record(0x002f, Buffer.alloc(4))
  const boundsPayload = Buffer.alloc(9)
  const globalEof = record(0x000a, Buffer.alloc(0))
  const sheetOffset = globalBof.length + filePass.length + 13 + globalEof.length
  boundsPayload.writeUInt32LE(sheetOffset, 0)
  boundsPayload[4] = 0; boundsPayload[5] = 0; boundsPayload[6] = 1; boundsPayload[7] = 0; boundsPayload[8] = 0x53
  const globals = Buffer.concat([globalBof, filePass, record(0x0085, boundsPayload), globalEof])
  const sheet = Buffer.concat([bof(0x0010), record(0x000a, Buffer.alloc(0))])
  return buildCfbWithWorkbook(Buffer.concat([globals, sheet]))
}

test('rejects password-encrypted BIFF8 workbooks before candidate row decoding', () => {
  assert.throws(
    () => preflightBiff8Workbook(buildEncryptedWorkbook(), { includeRows: true }),
    /encrypted BIFF8 workbooks are not supported/,
  )
})

test('validates SST strings and their LABELSST references', () => {
  const workbook = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()]))
  const result = preflightBiff8Workbook(workbook)
  assert.equal(result.sheetCount, 1)
})

test('validates SST character data continued in a following BIFF CONTINUE record', () => {
  const first = makeSstPayload({ characterCount: 3, characters: [0x41] })
  const continuation = Buffer.from([0, 0x42, 0x43])
  assert.equal(preflightBiff8Workbook(buildCfbWithWorkbook(buildSstWorkbook([first, continuation]))).format, 'BIFF8')
})

test('validates a compressed-to-wide SST character continuation', () => {
  const first = makeSstPayload({ characterCount: 3, characters: [0x41] })
  const continuation = Buffer.from([1, 0x42, 0, 0x43, 0])
  assert.equal(preflightBiff8Workbook(buildCfbWithWorkbook(buildSstWorkbook([first, continuation]))).format, 'BIFF8')
})

test('rejects inconsistent SST total and unique string counts', () => {
  const malformed = makeSstPayload({ total: 0, unique: 1 })
  assert.throws(() => preflightBiff8Workbook(buildCfbWithWorkbook(buildSstWorkbook([malformed]))), /SST string counts/)
})

test('rejects truncated SST character data rather than accepting a partial string', () => {
  const malformed = makeSstPayload({ characterCount: 3, characters: [0x41] })
  assert.throws(() => preflightBiff8Workbook(buildCfbWithWorkbook(buildSstWorkbook([malformed]))), /SST character continuation is missing/)
})

test('rejects malformed SST continuation flags', () => {
  const first = makeSstPayload({ characterCount: 3, characters: [0x41] })
  const malformedContinuation = Buffer.from([0x42, 0x43])
  assert.throws(() => preflightBiff8Workbook(buildCfbWithWorkbook(buildSstWorkbook([first, malformedContinuation]))), /SST continuation character flags/)
})

test('rejects LABELSST indexes outside the unique-string table', () => {
  const workbook = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 1))
  assert.throws(() => preflightBiff8Workbook(workbook), /LABELSST references a missing shared string/)
})

function dimensionRecord(firstRow, lastRow, firstColumn, lastColumn) {
  const payload = Buffer.alloc(14)
  payload.writeUInt32LE(firstRow, 0); payload.writeUInt32LE(lastRow, 4)
  payload.writeUInt16LE(firstColumn, 8); payload.writeUInt16LE(lastColumn, 10)
  return record(0x0200, payload)
}
function rowRecord(row, firstColumn, lastColumn) {
  const payload = Buffer.alloc(16)
  payload.writeUInt16LE(row, 0); payload.writeUInt16LE(firstColumn, 2); payload.writeUInt16LE(lastColumn, 4)
  return record(0x0208, payload)
}
function numberRecord(row, column) {
  const payload = Buffer.alloc(14)
  payload.writeUInt16LE(row, 0); payload.writeUInt16LE(column, 2)
  return record(0x0203, payload)
}
function mulRkRecord(row, firstColumn, lastColumn) {
  const payload = Buffer.alloc(12)
  payload.writeUInt16LE(row, 0); payload.writeUInt16LE(firstColumn, 2); payload.writeUInt16LE(lastColumn, 10)
  return record(0x00bd, payload)
}

test('validates worksheet DIMENSION, ROW and cell coordinates within bounded ranges', () => {
  const sheetRecords = [dimensionRecord(0, 3, 0, 4), rowRecord(0, 0, 4), numberRecord(1, 2)]
  const workbook = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, sheetRecords))
  assert.equal(preflightBiff8Workbook(workbook).sheetCount, 1)
})

test('rejects worksheet dimensions beyond the configured row and column caps', () => {
  const tooManyRows = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [dimensionRecord(0, 5002, 0, 4)]))
  assert.throws(() => preflightBiff8Workbook(tooManyRows), /DIMENSION exceeds/)
  const tooManyColumns = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [dimensionRecord(0, 3, 0, 257)]))
  assert.throws(() => preflightBiff8Workbook(tooManyColumns), /DIMENSION exceeds/)
})

test('rejects worksheet cell coordinates beyond the configured row and column caps', () => {
  const tooManyRows = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [numberRecord(5001, 0)]))
  assert.throws(() => preflightBiff8Workbook(tooManyRows), /cell coordinate exceeds/)
  const tooManyColumns = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [numberRecord(0, 256)]))
  assert.throws(() => preflightBiff8Workbook(tooManyColumns), /cell coordinate exceeds/)
})

test('rejects cell coordinates outside the worksheet DIMENSION', () => {
  const outside = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [dimensionRecord(0, 1, 0, 1), numberRecord(0, 1)]))
  assert.throws(() => preflightBiff8Workbook(outside), /cell lies outside its DIMENSION/)
})

test('rejects malformed ROW ranges and inconsistent MULRK column spans', () => {
  const badRow = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [rowRecord(0, 4, 4)]))
  assert.throws(() => preflightBiff8Workbook(badRow), /ROW range is invalid/)
  const badMulRk = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [mulRkRecord(0, 0, 2)]))
  assert.throws(() => preflightBiff8Workbook(badMulRk), /column span is inconsistent/)
})

test('keeps decoded candidate strings out of default preflight metadata', () => {
  const result = preflightBiff8Workbook(validBiff8Workbook)
  assert.equal(result.sharedStrings, undefined)
})

test('returns decoded shared strings only when explicitly requested', () => {
  const result = preflightBiff8Workbook(validBiff8Workbook, { includeSharedStrings: true })
  assert.ok(result.sharedStrings.includes('Name'))
  assert.ok(result.sharedStrings.includes('Riya Sharma'))
  assert.ok(result.sharedStrings.includes('riya@example.com'))
  assert.ok(result.sharedStrings.includes('Aman Verma'))
  assert.ok(result.sharedStrings.includes('aman@example.com'))
})

test('decodes compressed-to-wide SST continuation characters', () => {
  const first = makeSstPayload({ characterCount: 3, characters: [0x41] })
  const continuation = Buffer.from([1, 0x42, 0, 0x43, 0])
  const result = preflightBiff8Workbook(buildCfbWithWorkbook(buildSstWorkbook([first, continuation])), { includeSharedStrings: true })
  assert.deepEqual(result.sharedStrings, ['ABC'])
})

test('decodes UTF-16 SST strings and skips bounded rich-text and extension data', () => {
  const wide = makeSstPayload({ characterCount: 1, flags: 1, characters: [0x2d, 0x4e] })
  const richHeader = Buffer.alloc(6)
  richHeader.writeUInt16LE(1, 0); richHeader.writeUInt32LE(2, 2)
  const richData = Buffer.alloc(6)
  richData.writeUInt16LE(0x1234, 0)
  const richBase = Buffer.alloc(11)
  richBase.writeUInt32LE(1, 0); richBase.writeUInt32LE(1, 4); richBase.writeUInt16LE(1, 8); richBase[10] = 0x0c
  const richPayload = Buffer.concat([richBase, richHeader, Buffer.from([0x41]), richData])
  const result = preflightBiff8Workbook(buildCfbWithWorkbook(buildSstWorkbook([wide])), { includeSharedStrings: true })
  assert.deepEqual(result.sharedStrings, ['中'])
  const richResult = preflightBiff8Workbook(buildCfbWithWorkbook(buildSstWorkbook([richPayload])), { includeSharedStrings: true })
  assert.deepEqual(richResult.sharedStrings, ['A'])
})

function buildMultiSheetWorkbook(worksheetRecords) {
  const globalBof = bof(0x0005)
  const globalEof = record(0x000a, Buffer.alloc(0))
  const boundRecords = worksheetRecords.map(() => record(0x0085, Buffer.alloc(9)))
  let nextSheetOffset = globalBof.length + boundRecords.reduce((sum, item) => sum + item.length, 0) + globalEof.length
  const sheets = worksheetRecords.map((records, index) => {
    const payload = Buffer.alloc(9)
    payload.writeUInt32LE(nextSheetOffset, 0)
    payload[4] = 0; payload[5] = 0; payload[6] = 1; payload[7] = 0; payload[8] = 0x53
    boundRecords[index] = record(0x0085, payload)
    const sheet = Buffer.concat([bof(0x0010), ...records, record(0x000a, Buffer.alloc(0))])
    nextSheetOffset += sheet.length
    return sheet
  })
  return Buffer.concat([globalBof, ...boundRecords, globalEof, ...sheets])
}

test('keeps sparse worksheet rows at their own maximum cell column', () => {
  const workbook = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [numberRecord(1, 255)]))
  const sheet = preflightBiff8Workbook(workbook, { includeRows: true }).worksheets[0]
  assert.deepEqual(sheet.rowIndexes, [0, 1])
  assert.equal(sheet.rows[0].length, 1)
  assert.equal(sheet.rows[1].length, 256)
})

test('rejects multi-worksheet candidate row decoding before materializing rows', () => {
  const sparseHighCell = [dimensionRecord(5000, 5001, 255, 256), numberRecord(5000, 255)]
  const workbook = buildCfbWithWorkbook(buildMultiSheetWorkbook([sparseHighCell, sparseHighCell]))
  assert.equal(preflightBiff8Workbook(workbook).sheetCount, 2)
  assert.throws(
    () => preflightBiff8Workbook(workbook, { includeRows: true }),
    /candidate row decoding requires exactly one worksheet/,
  )
})

test('decodes the positive BIFF8 workbook into exactly two candidate rows', () => {
  const result = preflightBiff8Workbook(validBiff8Workbook, { includeRows: true })
  assert.deepEqual(result.worksheets[0].rows, [
    ['Name', 'Email', 'Phone', 'Role'],
    ['Riya Sharma', 'riya@example.com', 9876543210, 'Recruiter'],
    ['Aman Verma', 'aman@example.com', 9876543211, 'Sourcer'],
  ])
})

test('keeps decoded worksheet rows out of default preflight metadata', () => {
  assert.equal(preflightBiff8Workbook(validBiff8Workbook).worksheets, undefined)
})

test('decodes RK and MULRK numeric cell values', () => {
  const rkPayload = Buffer.alloc(10)
  rkPayload.writeUInt16LE(1, 0); rkPayload.writeUInt16LE(0, 2); rkPayload.writeUInt32LE((42 << 2) | 1, 6)
  const mulPayload = Buffer.alloc(12)
  mulPayload.writeUInt16LE(1, 0); mulPayload.writeUInt16LE(1, 2); mulPayload.writeUInt16LE(1, 10)
  mulPayload.writeUInt16LE(0, 4); mulPayload.writeUInt32LE((125 << 2) | 3, 6)
  const workbook = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [record(0x027e, rkPayload), record(0x00bd, mulPayload)]))
  const rows = preflightBiff8Workbook(workbook, { includeRows: true }).worksheets[0].rows
  assert.deepEqual(rows[1], [42, 1.25])
})

test('rejects formula and inline LABEL cell records during row decoding', () => {
  const formula = Buffer.alloc(22)
  formula.writeUInt16LE(1, 0); formula.writeUInt16LE(0, 2)
  const formulaWorkbook = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [record(0x0006, formula)]))
  assert.throws(() => preflightBiff8Workbook(formulaWorkbook, { includeRows: true }), /unsupported formula or inline-string/)
  const label = Buffer.alloc(8)
  label.writeUInt16LE(1, 0); label.writeUInt16LE(0, 2)
  const labelWorkbook = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [record(0x0204, label)]))
  assert.throws(() => preflightBiff8Workbook(labelWorkbook, { includeRows: true }), /unsupported formula or inline-string/)
})

test('preserves worksheet row indexes when blank rows are omitted from the cell map', () => {
  const workbook = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [numberRecord(3, 0)]))
  const sheet = preflightBiff8Workbook(workbook, { includeRows: true }).worksheets[0]
  assert.deepEqual(sheet.rowIndexes, [0, 3])
  assert.equal(sheet.rows.length, 2)
})

test('decodes BOOLERR booleans and rejects Excel error cells', () => {
  const booleanPayload = Buffer.alloc(8)
  booleanPayload.writeUInt16LE(1, 0); booleanPayload.writeUInt16LE(2, 2); booleanPayload[6] = 1; booleanPayload[7] = 0
  const workbook = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [record(0x0205, booleanPayload)]))
  const rows = preflightBiff8Workbook(workbook, { includeRows: true }).worksheets[0].rows
  assert.equal(rows[1][2], true)
  booleanPayload[7] = 1
  const errorWorkbook = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [record(0x0205, booleanPayload)]))
  assert.throws(() => preflightBiff8Workbook(errorWorkbook, { includeRows: true }), /BOOLERR contains an Excel error/)
})

test('rejects malformed BOOLERR flags and non-boolean values', () => {
  const invalidValue = Buffer.alloc(8)
  invalidValue.writeUInt16LE(1, 0); invalidValue.writeUInt16LE(2, 2)
  invalidValue[6] = 2; invalidValue[7] = 0
  const valueWorkbook = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [record(0x0205, invalidValue)]))
  assert.throws(() => preflightBiff8Workbook(valueWorkbook, { includeRows: true }), /BOOLERR boolean value is invalid/)

  const invalidFlag = Buffer.from(invalidValue)
  invalidFlag[6] = 0; invalidFlag[7] = 2
  const flagWorkbook = buildCfbWithWorkbook(buildSstWorkbook([makeSstPayload()], 0, [record(0x0205, invalidFlag)]))
  assert.throws(() => preflightBiff8Workbook(flagWorkbook, { includeRows: true }), /BOOLERR error flag is invalid/)
})


test('rejects duplicate Workbook/Book aliases and empty workbook streams', () => {
  const duplicate = Buffer.from(valid)
  const directory = duplicate.subarray(1024, 1536)
  const aliasOffset = 2 * 128
  const aliasName = Buffer.from('Book\0', 'utf16le')
  aliasName.copy(directory, aliasOffset)
  directory.writeUInt16LE(aliasName.length, aliasOffset + 64)
  directory[aliasOffset + 66] = 2
  directory[aliasOffset + 67] = 1
  directory.writeUInt32LE(FREE, aliasOffset + 68)
  directory.writeUInt32LE(FREE, aliasOffset + 72)
  directory.writeUInt32LE(FREE, aliasOffset + 76)
  directory.writeUInt32LE(EOC, aliasOffset + 116)
  directory.writeUInt32LE(0, aliasOffset + 120)
  directory.writeUInt32LE(2, 128 + 72)
  assert.throws(() => preflightBiff8Workbook(duplicate), /duplicate Workbook streams/)

  const empty = Buffer.from(valid)
  const emptyDirectory = empty.subarray(1024, 1536)
  emptyDirectory.writeUInt32LE(EOC, 128 + 116)
  emptyDirectory.writeUInt32LE(0, 128 + 120)
  assert.throws(() => preflightBiff8Workbook(empty), /CFB Workbook stream is empty/)
})

test('rejects root mini-stream chains that overlap CFB allocation metadata', () => {
  const fatOverlap = Buffer.from(valid)
  fatOverlap.writeUInt32LE(0, 1024 + 116)
  assert.throws(
    () => preflightBiff8Workbook(fatOverlap),
    /root mini stream overlaps another allocated CFB structure/,
  )

  const directoryOverlap = Buffer.from(valid)
  directoryOverlap.writeUInt32LE(1, 1024 + 116)
  assert.throws(
    () => preflightBiff8Workbook(directoryOverlap),
    /root mini stream overlaps another allocated CFB structure/,
  )
})


test('rejects a second worksheet before validating its dimensions for candidate row decoding', () => {
  const globalBof = bof(0x0005)
  const globalEof = record(0x000a, Buffer.alloc(0))
  const makeBounds = (offset, name) => {
    const payload = Buffer.alloc(9)
    payload.writeUInt32LE(offset, 0)
    payload[4] = 0
    payload[5] = 0
    payload[6] = 1
    payload[7] = 0
    payload[8] = name.charCodeAt(0)
    return record(0x0085, payload)
  }
  const firstSheet = Buffer.concat([bof(0x0010), record(0x000a, Buffer.alloc(0))])
  const secondSheet = Buffer.concat([
    bof(0x0010),
    dimensionRecord(0, 5002, 0, 4),
    record(0x000a, Buffer.alloc(0)),
  ])
  const globalLength = globalBof.length + 13 + 13 + globalEof.length
  const firstSheetOffset = globalLength
  const secondSheetOffset = firstSheetOffset + firstSheet.length
  const workbook = Buffer.concat([
    globalBof,
    makeBounds(firstSheetOffset, 'A'),
    makeBounds(secondSheetOffset, 'B'),
    globalEof,
    firstSheet,
    secondSheet,
  ])
  const cfb = buildCfbWithWorkbook(workbook)
  assert.throws(
    () => preflightBiff8Workbook(cfb, { includeRows: true }),
    /candidate row decoding requires exactly one worksheet/,
  )
})


test('rejects non-canonical BOF lengths and hidden or malformed worksheet metadata', () => {
  const oversizedBof = Buffer.from(valid)
  oversizedBof.writeUInt16LE(17, 2048 + 2)
  assert.throws(() => preflightBiff8Workbook(oversizedBof), /BIFF8 BOF record is malformed/)

  const hiddenSheet = Buffer.from(valid)
  hiddenSheet[2048 + 20 + 8] = 1
  assert.throws(() => preflightBiff8Workbook(hiddenSheet), /worksheet is hidden/)

  const veryHiddenSheet = Buffer.from(valid)
  veryHiddenSheet[2048 + 20 + 8] = 2
  assert.throws(() => preflightBiff8Workbook(veryHiddenSheet), /worksheet is hidden/)

  const reservedBoundsheetFlags = Buffer.from(valid)
  reservedBoundsheetFlags[2048 + 20 + 11] = 2
  assert.throws(() => preflightBiff8Workbook(reservedBoundsheetFlags), /BOUNDSHEET metadata is invalid/)

  const oversizedSheetName = Buffer.from(valid)
  oversizedSheetName[2048 + 20 + 10] = 32
  assert.throws(() => preflightBiff8Workbook(oversizedSheetName), /BOUNDSHEET metadata is invalid/)
})
