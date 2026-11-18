export function withRecordCodes(rows, prefix, field = 'recordCode') {
  const year = new Date().getFullYear()
  let sequence = 0
  return rows.map((row) => {
    if (row[field]) {
      const match = row[field].match(new RegExp(`^${prefix}-${year}-(\\d+)$`))
      if (match) sequence = Math.max(sequence, Number(match[1]))
      return row
    }
    sequence += 1
    return { ...row, [field]: `${prefix}-${year}-${String(sequence).padStart(4, '0')}` }
  })
}

export function nextRecordCode(rows, prefix, field = 'recordCode') {
  const year = new Date().getFullYear()
  const codes = withRecordCodes(rows, prefix, field)
  const highest = codes.reduce((max, row) => {
    const match = row[field]?.match(new RegExp(`^${prefix}-${year}-(\\d+)$`))
    return match ? Math.max(max, Number(match[1])) : max
  }, 0)
  return `${prefix}-${year}-${String(highest + 1).padStart(4, '0')}`
}

export function nextInvoiceNumber(rows) {
  const year = new Date().getFullYear()
  const highest = rows.reduce((max, row) => {
    const match = row.invoice?.match(new RegExp(`^INV-${year}-(\\d+)$`, 'i'))
    return match ? Math.max(max, Number(match[1])) : max
  }, 0)
  return `INV-${year}-${String(highest + 1).padStart(3, '0')}`
}
