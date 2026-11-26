export function collectionAllocationAmount(receipt, invoice) {
  if (!receipt || receipt.voidedAt || receipt.status === 'Voided') return 0
  const invoiceId = String(invoice?.id || '')
  if (Array.isArray(receipt.allocations)) {
    return receipt.allocations.reduce((sum, allocation) => {
      const matches = String(allocation?.invoiceId || '') === invoiceId
        || (!allocation?.invoiceId && String(allocation?.invoice || '').trim() === String(invoice?.invoice || '').trim())
      return sum + (matches ? Number(allocation.amount) || 0 : 0)
    }, 0)
  }
  const matches = String(receipt.invoiceId || '') === invoiceId
    || (!receipt.invoiceId && String(receipt.invoice || '').trim() === String(invoice?.invoice || '').trim())
  return matches ? Number(receipt.received) || 0 : 0
}

export function invoiceCollectedAmount(invoice, collections = []) {
  return (Array.isArray(collections) ? collections : []).reduce((sum, receipt) => sum + collectionAllocationAmount(receipt, invoice), 0)
}
