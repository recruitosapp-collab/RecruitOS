import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCandidateImportFile } from '../src/candidateBulkImport.js'
import {
  validBiff8Workbook,
  malformedCfbMiniFatLoop,
  malformedBiffBofLength,
} from './fixtures/candidate-intake-biff8-fixtures.js'

function fileFromBuffer(name, buffer) {
  const bytes = Buffer.from(buffer)
  return {
    name,
    size: bytes.length,
    async arrayBuffer() {
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    },
    async text() {
      throw new Error('Binary XLS must not be read as text')
    },
  }
}

const binaryFixtures = [
  ['valid BIFF8 workbook fixture', validBiff8Workbook],
  ['malformed CFB MiniFAT self-loop fixture', malformedCfbMiniFatLoop],
  ['malformed BIFF BOF-length fixture', malformedBiffBofLength],
]

for (const [label, bytes] of binaryFixtures) {
  test(`keeps ${label} unsupported until a hardened parser is approved`, async () => {
    await assert.rejects(
      parseCandidateImportFile(fileFromBuffer('candidate-import.xls', bytes)),
      /Legacy binary .xls workbooks are not supported/,
    )
  })
}
