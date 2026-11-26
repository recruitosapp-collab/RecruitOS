const HEADER_ALIASES = {
  date: ['date', 'transaction date', 'transaction_date', 'txn date', 'txn_date', 'posting date'],
  valueDate: ['value date', 'value_date', 'settlement date'],
  description: ['description', 'narration', 'remarks', 'particulars', 'details', 'transaction details'],
  reference: ['reference', 'transaction reference', 'transaction_reference', 'txn reference', 'utr', 'utr no', 'utr number', 'cheque no', 'ref no', 'bank reference', 'instrument no'],
  credit: ['credit', 'deposit', 'paid in', 'credit amount', 'deposit amount'],
  debit: ['debit', 'withdrawal', 'paid out', 'debit amount', 'withdrawal amount'],
  amount: ['amount', 'transaction amount', 'txn amount'],
  direction: ['direction', 'type', 'dr cr', 'transaction type'],
  currency: ['currency', 'ccy'],
  balance: ['balance', 'running balance', 'closing balance'],
}

function parseCsvRows(text) {
  const source = String(text || '').replace(/^\uFEFF/, '')
  if (!source.trim()) throw new Error('Choose a non-empty CSV file.')
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]
    if (quoted) {
      if (character === '"') {
        if (source[index + 1] === '"') { field += '"'; index += 1 }
        else quoted = false
      } else field += character
    } else if (character === '"' && field.length === 0) quoted = true
    else if (character === ',') { row.push(field); field = '' }
    else if (character === '\n' || character === '\r') {
      if (character === '\r' && source[index + 1] === '\n') index += 1
      row.push(field); field = ''
      if (row.some((value) => String(value).trim())) rows.push(row)
      row = []
    } else field += character
    if (rows.length > 2001) throw new Error('A bank statement CSV can contain at most 2,000 data rows.')
  }
  if (quoted) throw new Error('The CSV contains an unclosed quoted field.')
  row.push(field)
  if (row.some((value) => String(value).trim())) rows.push(row)
  if (rows.length < 2) throw new Error('The CSV needs a header and at least one transaction row.')
  if (rows.length > 2001) throw new Error('A bank statement CSV can contain at most 2,000 data rows.')
  return rows
}

function normalizeHeader(value) {
  return String(value || '').trim().toLowerCase().replace(/[._-]+/g, ' ').replace(/\s+/g, ' ')
}

function parseDate(value) {
  const source = String(value || '').trim()
  let year, month, day
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(source)
  if (match) [, year, month, day] = match
  else {
    match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(source)
    if (!match) return ''
    [, day, month, year] = match
  }
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  return date.getUTCFullYear() === Number(year) && date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day)
    ? date.toISOString().slice(0, 10)
    : ''
}

function parseAmount(value) {
  const source = String(value ?? '').trim()
  if (!source) return 0
  const normalized = source.replace(/(?:INR|₹|,|\s)/gi, '').replace(/^\((.*)\)$/, '-$1')
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) return NaN
  const amount = Number(normalized)
  return Number.isFinite(amount) && Math.abs(amount * 100 - Math.round(amount * 100)) <= 0.000001 ? amount : NaN
}

function directionFrom(value) {
  const normalized = String(value || '').trim().toLowerCase()
  if (['cr', 'credit', 'deposit', 'paid in', 'in', 'c'].includes(normalized)) return 'Credit'
  if (['dr', 'debit', 'withdrawal', 'paid out', 'out', 'd'].includes(normalized)) return 'Debit'
  return ''
}

function findColumn(headers, key) {
  const aliases = HEADER_ALIASES[key].map(normalizeHeader)
  return headers.findIndex((header) => aliases.includes(normalizeHeader(header)))
}

export function parseBankStatementCsv(text, { defaultCurrency = 'INR', maxRows = 2000 } = {}) {
  const rawRows = parseCsvRows(text)
  const headers = rawRows[0].map((header) => String(header || '').trim())
  const dateIndex = findColumn(headers, 'date')
  const descriptionIndex = findColumn(headers, 'description')
  const referenceIndex = findColumn(headers, 'reference')
  const creditIndex = findColumn(headers, 'credit')
  const debitIndex = findColumn(headers, 'debit')
  const amountIndex = findColumn(headers, 'amount')
  const directionIndex = findColumn(headers, 'direction')
  const valueDateIndex = findColumn(headers, 'valueDate')
  const currencyIndex = findColumn(headers, 'currency')
  const balanceIndex = findColumn(headers, 'balance')
  if (dateIndex < 0 || descriptionIndex < 0) throw new Error('CSV headers must include a transaction date and description/narration.')
  const hasCreditDebit = creditIndex >= 0 || debitIndex >= 0
  if (hasCreditDebit && (creditIndex < 0 || debitIndex < 0)) throw new Error('Use both Credit and Debit columns, or one Amount column with a Direction column.')
  if (!hasCreditDebit && amountIndex < 0) throw new Error('CSV headers must include Credit and Debit columns or an Amount column.')
  if (!hasCreditDebit && directionIndex < 0) throw new Error('An Amount column must be accompanied by a Direction column.')
  const fallbackCurrency = String(defaultCurrency || '').trim().toUpperCase()
  if (!/^[A-Z]{3}$/.test(fallbackCurrency)) throw new Error('Choose a valid three-letter default currency.')
  const rows = []
  for (let index = 1; index < rawRows.length; index += 1) {
    const cells = rawRows[index]
    const value = (column) => column < 0 ? '' : String(cells[column] ?? '').trim()
    const transactionDate = parseDate(value(dateIndex))
    if (!transactionDate) throw new Error(`Row ${index + 1}: transaction date is invalid.`)
    const description = value(descriptionIndex)
    if (!description || description.length > 500) throw new Error(`Row ${index + 1}: description must contain 1–500 characters.`)
    const currency = (value(currencyIndex) || fallbackCurrency).toUpperCase()
    if (!/^[A-Z]{3}$/.test(currency)) throw new Error(`Row ${index + 1}: currency must be a three-letter code.`)
    let amount, direction
    if (hasCreditDebit) {
      const credit = parseAmount(value(creditIndex))
      const debit = parseAmount(value(debitIndex))
      if (!Number.isFinite(credit) || !Number.isFinite(debit) || credit < 0 || debit < 0 || (credit > 0 && debit > 0) || (credit === 0 && debit === 0)) {
        throw new Error(`Row ${index + 1}: provide one positive Credit or Debit amount, not both.`)
      }
      amount = credit || debit
      direction = credit > 0 ? 'Credit' : 'Debit'
    } else {
      const rawAmount = parseAmount(value(amountIndex))
      const explicitDirection = directionFrom(value(directionIndex))
      if (!Number.isFinite(rawAmount) || rawAmount === 0) throw new Error(`Row ${index + 1}: amount must be a non-zero value with at most two decimals.`)
      if (!explicitDirection) throw new Error(`Row ${index + 1}: direction must be Credit or Debit.`)
      if ((rawAmount < 0 && explicitDirection !== 'Debit') || (rawAmount > 0 && explicitDirection !== 'Credit')) throw new Error(`Row ${index + 1}: amount sign conflicts with the Direction value.`)
      direction = explicitDirection
      amount = Math.abs(rawAmount)
    }
    const valueDate = value(valueDateIndex) ? parseDate(value(valueDateIndex)) : ''
    if (value(valueDateIndex) && !valueDate) throw new Error(`Row ${index + 1}: value date is invalid.`)
    const balance = value(balanceIndex) ? parseAmount(value(balanceIndex)) : null
    if (balance !== null && (!Number.isFinite(balance) || balance < 0)) throw new Error(`Row ${index + 1}: balance must be non-negative and limited to two decimals.`)
    const reference = value(referenceIndex)
    if (reference.length > 120) throw new Error(`Row ${index + 1}: reference must be 120 characters or fewer.`)
    rows.push({
      transactionDate,
      valueDate,
      description,
      reference,
      amount: Math.round(amount * 100) / 100,
      direction,
      currency,
      ...(balance === null ? {} : { balance: Math.round(balance * 100) / 100 }),
    })
    if (rows.length > maxRows) throw new Error(`A bank statement CSV can contain at most ${maxRows} data rows.`)
  }
  const statementCurrency = rows[0]?.currency || fallbackCurrency
  if (rows.some((row) => row.currency !== statementCurrency)) throw new Error('Mixed-currency bank statements are not supported. Import one currency per statement.')
  return { currency: statementCurrency, rows }
}
