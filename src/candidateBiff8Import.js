const MAX_ROWS = 5_000
const MAX_COLUMNS = 256
const MAX_CELL_CHARS = 4_096
const MAX_TOTAL_CHARS = 1_000_000
const INVALID_CONTROLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u

function fail(message) {
  throw new Error('Legacy Excel candidate import rejected: ' + message + ' No rows were imported.')
}

function normalizeCell(value, budget) {
  if (value == null || value === '') return ''
  let text
  if (typeof value === 'string') text = value
  else if (typeof value === 'number' && Number.isFinite(value)) text = String(value)
  else if (typeof value === 'boolean') text = value ? 'TRUE' : 'FALSE'
  else fail('worksheet contains an unsupported cell value')
  if (text.length > MAX_CELL_CHARS) fail('a cell exceeds the 4,096-character limit')
  if (INVALID_CONTROLS.test(text)) fail('a cell contains unsupported control characters')
  budget.total += text.length
  if (budget.total > MAX_TOTAL_CHARS) fail('worksheet text exceeds the aggregate safety limit')
  return text
}

function normalizeHeader(value, budget) {
  if (typeof value !== 'string') fail('header cells must contain text')
  const header = normalizeCell(value, budget).normalize('NFKC').trim()
  if (!header) fail('the first worksheet row must contain non-empty column headings')
  if (header.length > 128) fail('a column heading exceeds the 128-character limit')
  return header
}

function headerKey(value) {
  return value.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** Convert opt-in BIFF8 worksheet rows to the existing CSV/XLSX review contract. */
export function normalizeCandidateBiff8Rows(preflightResult) {
  if (preflightResult?.format !== 'BIFF8') fail('workbook is not BIFF8')
  if (preflightResult.sheetCount !== 1 || !Array.isArray(preflightResult.worksheets) || preflightResult.worksheets.length !== 1) {
    fail('exactly one decoded worksheet is required')
  }
  const sheet = preflightResult.worksheets[0]
  if (sheet?.worksheetIndex !== 0 || !Array.isArray(sheet.rowIndexes) || !Array.isArray(sheet.rows)
    || sheet.rowIndexes.length !== sheet.rows.length || sheet.rowIndexes.length === 0 || sheet.rowIndexes.length > MAX_ROWS + 1) {
    fail('worksheet row metadata is invalid or exceeds 5,000 candidate rows')
  }
  if (sheet.rowIndexes[0] !== 0) fail('the first worksheet row must be the header row')

  const budget = { total: 0 }
  const headerRow = sheet.rows[0]
  if (!Array.isArray(headerRow) || headerRow.length === 0 || headerRow.length > MAX_COLUMNS) fail('header column count is invalid')
  const headers = headerRow.map((value) => normalizeHeader(value, budget))
  const keys = headers.map(headerKey)
  if (keys.some((key) => !key)) fail('column headings must contain letters or numbers')
  if (new Set(keys).size !== keys.length) fail('column headings must be unique after normalization')

  const records = []
  let previousRow = 0
  for (let index = 1; index < sheet.rows.length; index += 1) {
    const rowIndex = sheet.rowIndexes[index]
    const row = sheet.rows[index]
    if (!Number.isInteger(rowIndex) || rowIndex <= previousRow || rowIndex >= MAX_ROWS + 1 || !Array.isArray(row) || row.length > MAX_COLUMNS) {
      fail('worksheet row indexes or dimensions are invalid')
    }
    previousRow = rowIndex
    const values = row.map((value) => normalizeCell(value, budget))
    if (values.length > headers.length && values.slice(headers.length).some((value) => value !== '')) {
      fail('a candidate row contains values beyond the header columns')
    }
    const trimmed = values.slice(0, headers.length)
    if (trimmed.every((value) => value === '')) continue
    const record = Object.fromEntries(headers.map((header, column) => [header, trimmed[column] ?? '']))
    records.push({ rowNumber: rowIndex + 1, record })
    if (records.length > MAX_ROWS) fail('candidate import exceeds the 5,000-row batch limit')
  }
  if (!records.length) fail('worksheet contains a header but no candidate rows')
  return { headers, records }
}
