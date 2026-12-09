import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCandidateImportPreview,
  parseCandidateImportFile,
  suggestCandidateColumnMapping,
} from '../src/candidateBulkImport.js'
import { persistCandidateBatch } from '../src/candidateIntakePersistence.js'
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


test('BIFF8 review rows preserve workspace assignment and batch-failure rules', async () => {
  const parsed = await parseCandidateImportFile(fileFromBuffer('candidate-import.xls', validBiff8Workbook))
  const headers = [...parsed.headers, 'Assigned Recruiter', 'Source Vendor']
  const records = parsed.records.map((row, index) => ({
    ...row,
    record: {
      ...row.record,
      'Assigned Recruiter': index === 0 ? 'Asha Recruiter' : 'Bala Recruiter',
      'Source Vendor': index === 0 ? 'North Agency' : 'South Agency',
    },
  }))
  const mapping = suggestCandidateColumnMapping(headers)
  const preview = buildCandidateImportPreview({
    records,
    mapping,
    recruiters: [
      { id: 'rec-asha', name: 'Asha Recruiter', status: 'Active' },
      { id: 'rec-bala', name: 'Bala Recruiter', status: 'Active' },
    ],
    vendors: [
      { id: 'ven-north', name: 'North Agency', status: 'Active' },
      { id: 'ven-south', name: 'South Agency', status: 'Active' },
    ],
  })
  assert.deepEqual(preview.map((row) => row.errors), [[], []])
  assert.deepEqual(preview.map((row) => row.candidate.recruiterId), ['rec-asha', 'rec-bala'])
  assert.deepEqual(preview.map((row) => row.candidate.vendorId), ['ven-north', 'ven-south'])

  const inactive = buildCandidateImportPreview({
    records: [records[0]],
    mapping,
    recruiters: [{ id: 'rec-asha', name: 'Asha Recruiter', status: 'Inactive' }],
    vendors: [{ id: 'ven-north', name: 'North Agency', status: 'Inactive' }],
  })
  assert.ok(inactive[0].errors.some((message) => /exactly one active recruiter/.test(message)))
  assert.ok(inactive[0].errors.some((message) => /exactly one active vendor/.test(message)))
})

test('BIFF8 review rows keep in-upload duplicate detection after edits', async () => {
  const parsed = await parseCandidateImportFile(fileFromBuffer('candidate-import.xls', validBiff8Workbook))
  const preview = buildCandidateImportPreview({
    records: parsed.records,
    mapping: suggestCandidateColumnMapping(parsed.headers),
    edits: { 1: { email: 'riya@example.com', phone: '9876543210' } },
  })
  assert.deepEqual(preview[0].errors, [])
  assert.ok(preview[1].errors.some((message) => /Duplicate email or phone within this upload/.test(message)))
  assert.equal(preview[1].candidate.name, 'Aman Verma')
})

test('BIFF8 review rows do not merge ambiguous email and phone matches', async () => {
  const parsed = await parseCandidateImportFile(fileFromBuffer('candidate-import.xls', validBiff8Workbook))
  const preview = buildCandidateImportPreview({
    records: parsed.records,
    mapping: suggestCandidateColumnMapping(parsed.headers),
    existingCandidates: [
      { id: 'email-match', name: 'Email Match', email: 'riya@example.com', phone: '9000000001' },
      { id: 'phone-match', name: 'Phone Match', email: 'phone-match@example.com', phone: '9876543210' },
    ],
  })
  assert.ok(preview[0].errors.some((message) => /Email and phone match different existing candidates/.test(message)))
  assert.equal(preview[0].duplicateMatches.length, 2)
  assert.equal(preview[0].candidate.name, 'Riya Sharma')
})

test('BIFF8 preview batch reports zero imported when persistence fails', async () => {
  const parsed = await parseCandidateImportFile(fileFromBuffer('candidate-import.xls', validBiff8Workbook))
  const preview = buildCandidateImportPreview({
    records: parsed.records,
    mapping: suggestCandidateColumnMapping(parsed.headers),
  })
  const records = preview.map((row, index) => ({ id: 'biff8-candidate-' + (index + 1), ...row.candidate }))
  const existingCandidates = [{ id: 'existing-candidate', name: 'Existing Candidate' }]
  let attempted = null
  const result = await persistCandidateBatch({
    records,
    existingCandidates,
    async persistCandidates(nextCandidates) {
      attempted = nextCandidates
      throw new Error('workspace persistence unavailable')
    },
  })
  assert.equal(attempted.length, 3)
  assert.equal(result.ok, false)
  assert.equal(result.imported, 0)
  assert.equal(result.failed, 2)
  assert.equal(result.nextCandidates, existingCandidates)
})


test('BIFF8 preview rejects a source column mapped to multiple candidate fields', async () => {
  const parsed = await parseCandidateImportFile(fileFromBuffer('candidate-import.xls', validBiff8Workbook))
  const mapping = suggestCandidateColumnMapping(parsed.headers)
  mapping.role = 'Name'
  const preview = buildCandidateImportPreview({
    records: parsed.records,
    mapping,
    edits: { 0: { role: 'Recruiter' } },
  })
  assert.equal(preview.length, 2)
  assert.ok(preview.every((row) => row.errors.some((message) => /Source column "Name" is mapped to multiple candidate fields \(Full name, Target role\)/.test(message))))
})
