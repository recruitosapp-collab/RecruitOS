import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeCandidateBiff8Rows } from '../src/candidateBiff8Import.js'

function workbook(rows, rowIndexes = rows.map((_, index) => index), extra = {}) {
  return { format: 'BIFF8', sheetCount: 1, worksheets: [{ worksheetIndex: 0, rowIndexes, rows }], ...extra }
}

test('maps a BIFF8 header and candidate rows to the existing import record shape', () => {
  const result = normalizeCandidateBiff8Rows(workbook([
    ['Name', 'Email', 'Phone', 'Role'],
    ['Riya Sharma', 'riya@example.com', 9876543210, 'Recruiter'],
    ['Aman Verma', 'aman@example.com', 9876543211, 'Sourcer'],
  ]))
  assert.deepEqual(result.headers, ['Name', 'Email', 'Phone', 'Role'])
  assert.deepEqual(result.records, [
    { rowNumber: 2, record: { Name: 'Riya Sharma', Email: 'riya@example.com', Phone: '9876543210', Role: 'Recruiter' } },
    { rowNumber: 3, record: { Name: 'Aman Verma', Email: 'aman@example.com', Phone: '9876543211', Role: 'Sourcer' } },
  ])
})

test('skips blank rows while preserving original worksheet row numbers', () => {
  const result = normalizeCandidateBiff8Rows(workbook([
    ['Name', 'Email', 'Role'],
    ['Riya Sharma', 'riya@example.com', 'Recruiter'],
    ['', '', ''],
    ['Aman Verma', 'aman@example.com', 'Sourcer'],
  ], [0, 1, 2, 4]))
  assert.deepEqual(result.records.map((row) => row.rowNumber), [2, 5])
})

test('rejects multi-sheet workbooks rather than silently selecting a sheet', () => {
  assert.throws(() => normalizeCandidateBiff8Rows({ format: 'BIFF8', sheetCount: 2, worksheets: [{ worksheetIndex: 0, rowIndexes: [0, 1], rows: [['Name'], ['Riya']] }] }), /exactly one decoded worksheet/)
})

test('rejects a missing first-row header and empty headings', () => {
  assert.throws(() => normalizeCandidateBiff8Rows(workbook([['Riya', 'riya@example.com']], [1])), /first worksheet row must be the header/)
  assert.throws(() => normalizeCandidateBiff8Rows(workbook([['Name', ''], ['Riya', 'x@example.com']])), /non-empty column headings/)
})

test('rejects duplicate headings after Unicode and punctuation normalization', () => {
  assert.throws(() => normalizeCandidateBiff8Rows(workbook([['E-mail', 'Email'], ['a@example.com', 'b@example.com']])), /unique after normalization/)
  assert.throws(() => normalizeCandidateBiff8Rows(workbook([['---'], ['Riya']])), /contain letters or numbers/)
})

test('rejects oversized, control-containing and aggregate text values', () => {
  assert.throws(() => normalizeCandidateBiff8Rows(workbook([['Name'], ['x'.repeat(4097)]])), /4,096-character limit/)
  assert.throws(() => normalizeCandidateBiff8Rows(workbook([['Name'], ['bad\u0000value']])), /control characters/)
  const repeated = 'x'.repeat(4096)
  const rows = [['Name'], ...Array.from({ length: 245 }, () => [repeated])]
  assert.throws(() => normalizeCandidateBiff8Rows(workbook(rows)), /aggregate safety limit/)
})

test('rejects row data beyond the mapped header columns and over-limit rows', () => {
  assert.throws(() => normalizeCandidateBiff8Rows(workbook([['Name'], ['Riya', 'unexpected']])), /beyond the header columns/)
  const rows = [['Name'], ...Array.from({ length: 5001 }, (_, index) => ['Candidate ' + index])]
  assert.throws(() => normalizeCandidateBiff8Rows(workbook(rows)), /worksheet row metadata is invalid/)
})

test('normalizes numeric and boolean cells without inventing candidate values', () => {
  const result = normalizeCandidateBiff8Rows(workbook([['Name', 'Phone', 'Available'], ['Riya', 9876543210, true]]))
  assert.equal(result.records[0].record.Phone, '9876543210')
  assert.equal(result.records[0].record.Available, 'TRUE')
})
