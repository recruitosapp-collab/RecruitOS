export function invoiceAdjustedTotal(invoice) {
  const base = Number(invoice?.amount) || 0
  const adjustment = (invoice?.adjustments || []).reduce((sum, note) => {
    if (note.status !== 'Issued') return sum
    return sum + (note.kind === 'Debit' ? 1 : -1) * (Number(note.amount) || 0)
  }, 0)
  return Math.max(0, base + adjustment)
}

export function invoiceCreditBalance(invoice) {
  const base = Number(invoice?.amount) || 0
  const adjustment = (invoice?.adjustments || []).reduce((sum, note) => {
    if (note.status !== 'Issued') return sum
    return sum + (note.kind === 'Debit' ? 1 : -1) * (Number(note.amount) || 0)
  }, 0)
  return Math.max(0, -(base + adjustment))
}
