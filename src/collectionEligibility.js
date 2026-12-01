export const COLLECTION_ELIGIBLE_INVOICE_STATUSES = Object.freeze(['Sent', 'Partially Paid', 'Overdue'])

const eligibleStatuses = new Set(COLLECTION_ELIGIBLE_INVOICE_STATUSES)

export function isCollectionEligibleInvoice(invoice) {
  return Boolean(invoice && eligibleStatuses.has(invoice.status))
}

/**
 * Return invoices that can receive a new collection, plus the already-linked
 * Paid invoice when editing an existing receipt. A Credited invoice is never
 * restored to the selector because the finance validator rejects that edit.
 */
export function selectableCollectionInvoices(invoices, selectedReceipt = null) {
  if (!Array.isArray(invoices)) return []
  const selectedId = selectedReceipt?.invoiceId == null || selectedReceipt.invoiceId === ''
    ? ''
    : String(selectedReceipt.invoiceId)
  const selectedNumber = selectedId || selectedReceipt?.invoice == null
    ? ''
    : String(selectedReceipt.invoice)

  return invoices.filter((invoice) => isCollectionEligibleInvoice(invoice) || (
    invoice?.status === 'Paid' && (
      selectedId
        ? String(invoice.id) === selectedId
        : Boolean(selectedNumber) && String(invoice.invoice) === selectedNumber
    )
  ))
}
