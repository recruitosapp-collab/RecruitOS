export const INVOICE_ADJUSTMENT_TAX_BASIS = 'invoice-rate-proportional-v1'

const finite = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
export const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100

/**
 * Allocate a gross credit/debit note amount using the single invoice-level
 * GST and TDS rates currently supported by RecruitOS. This is a deterministic
 * accounting projection, not a statutory GST classification or tax opinion.
 */
export function buildInvoiceAdjustmentTaxSnapshot(grossAmount, invoice = {}) {
  if (!finite(grossAmount) || Number(grossAmount) <= 0) return null

  const taxRate = invoice.taxRate == null || invoice.taxRate === '' ? 0 : Number(invoice.taxRate)
  const tdsRate = invoice.tdsRate == null || invoice.tdsRate === '' ? 0 : Number(invoice.tdsRate)
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) return null
  if (!Number.isFinite(tdsRate) || tdsRate < 0 || tdsRate > 100) return null

  const amount = roundMoney(grossAmount)
  const taxableAmount = roundMoney(amount / (1 + taxRate / 100))
  const gstAmount = roundMoney(amount - taxableAmount)
  const tdsAmount = roundMoney(taxableAmount * tdsRate / 100)
  const netAmount = roundMoney(amount - tdsAmount)
  if (taxableAmount <= 0 || gstAmount < 0 || tdsAmount < 0 || netAmount < 0) return null

  return {
    amount,
    taxableAmount,
    gstAmount,
    tdsAmount,
    netAmount,
    taxRate,
    tdsRate,
    taxBasis: INVOICE_ADJUSTMENT_TAX_BASIS,
  }
}

/** Legacy notes without a tax snapshot retain their historical net-impact behaviour. */
export function invoiceAdjustmentNetAmount(note) {
  const value = note?.netAmount
  if (value !== null && value !== undefined && value !== '') {
    return finite(value) ? roundMoney(value) : Number.NaN
  }
  return finite(note?.amount) ? roundMoney(note.amount) : 0
}

export function invoiceGrossAmount(invoice) {
  if (finite(invoice?.subtotal) && finite(invoice?.gstAmount)) {
    return roundMoney(Number(invoice.subtotal) + Number(invoice.gstAmount))
  }
  return finite(invoice?.amount) ? roundMoney(invoice.amount) : 0
}
