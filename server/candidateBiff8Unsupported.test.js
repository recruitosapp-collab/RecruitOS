import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCandidateImportPreview,
  parseCandidateImportFile,
  suggestCandidateColumnMapping,
} from '../src/candidateBulkImport.js'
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

test('parses the positive BIFF8 fixture into exactly two review-only candidate rows', async () => {
  const parsed = await parseCandidateImportFile(fileFromBuffer('candidate-import.xls', validBiff8Workbook))
  assert.deepEqual(parsed.headers, ['Name', 'Email', 'Phone', 'Role'])
  assert.deepEqual(parsed.records.map((row) => row.rowNumber), [2, 3])
  const preview = buildCandidateImportPreview({
    records: parsed.records,
    mapping: suggestCandidateColumnMapping(parsed.headers),
  })
  assert.equal(preview.length, 2)
  assert.deepEqual(preview.map((row) => row.candidate.name), ['Riya Sharma', 'Aman Verma'])
  assert.deepEqual(preview.map((row) => row.candidate.email), ['riya@example.com', 'aman@example.com'])
  assert.deepEqual(preview.map((row) => row.errors), [[], []])
})

test('rejects the malformed CFB MiniFAT-loop fixture before candidate preview', async () => {
  await assert.rejects(
    parseCandidateImportFile(fileFromBuffer('malformed-cfb.xls', malformedCfbMiniFatLoop)),
    /mini-sector chain/,
  )
})

test('rejects the malformed BIFF BOF-length fixture before candidate preview', async () => {
  await assert.rejects(
    parseCandidateImportFile(fileFromBuffer('malformed-biff.xls', malformedBiffBofLength)),
    /BIFF record length/,
  )
})

test('rejects non-CFB legacy XLS bytes without creating candidate records', async () => {
  await assert.rejects(
    parseCandidateImportFile(fileFromBuffer('invalid.xls', Buffer.from('not an Excel workbook'))),
    /not a valid CFB\/BIFF8 workbook/,
  )
})

test('applies existing-candidate duplicate detection to BIFF8 review rows', async () => {
  const parsed = await parseCandidateImportFile(fileFromBuffer('candidate-import.xls', validBiff8Workbook))
  const preview = buildCandidateImportPreview({
    records: parsed.records,
    mapping: suggestCandidateColumnMapping(parsed.headers),
    existingCandidates: [{
      id: 'existing-riya',
      name: 'Riya Sharma',
      email: 'riya@example.com',
      phone: '9876543210',
      role: 'Recruiter',
    }],
  })
  assert.ok(preview[0].errors.some((message) => /Possible existing candidate/.test(message)))
  assert.equal(preview[0].candidate.name, 'Riya Sharma')
  assert.deepEqual(preview[1].errors, [])
  assert.equal(preview[1].candidate.name, 'Aman Verma')
})
