const payoutStatuses = new Set(['Draft', 'Pending Approval', 'Approved', 'Partially Paid', 'Paid', 'Cancelled'])
const nextPayoutStatus = { Draft: 'Pending Approval', 'Pending Approval': 'Approved' }
const payoutStatusTransitions = {
  Draft: new Set(['Pending Approval', 'Cancelled']),
  'Pending Approval': new Set(['Approved', 'Cancelled']),
  Approved: new Set(),
  'Partially Paid': new Set(),
  Paid: new Set(),
  Cancelled: new Set(),
}
const paymentMethods = new Set(['Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other'])
const immutableFields = [
  'payoutNumber', 'placementId', 'candidateId', 'candidate', 'client', 'role', 'amount', 'dueDate',
  'vendorInvoiceId', 'vendorInvoice', 'note', 'gstRate', 'tdsRate', 'tdsSection',
]
const idOf = (record) => record?.id == null ? '' : String(record.id)
const changed = (left, right) => JSON.stringify(left ?? null) !== JSON.stringify(right ?? null)
const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100
const actorName = (actor) => String(actor?.name || actor?.email || actor?.id || 'Workspace user').trim()

function validMoney(value, positive = false) {
  if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) return false
  const amount = Number(value)
  return (!positive || amount > 0) && amount >= 0 && Math.abs(amount * 100 - Math.round(amount * 100)) < 0.00001
}

function validRate(value) {
  if (value === null || value === undefined || value === '') return true
  const rate = Number(value)
  return Number.isFinite(rate) && rate >= 0 && rate <= 100 && Math.abs(rate * 100 - Math.round(rate * 100)) < 0.00001
}

function validDateOnly(value) {
  const text = String(value || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const [year, month, day] = text.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function validPan(value) {
  return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(value || '').trim().toUpperCase())
}

function validGstin(value) {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(value || '').trim().toUpperCase())
}

function payoutTax(payout) {
  const base = Number(payout.amount)
  const gstRate = Number(payout.gstRate || 0)
  const tdsRate = Number(payout.tdsRate || 0)
  const gstAmount = roundMoney(base * gstRate / 100)
  const tdsAmount = roundMoney(base * tdsRate / 100)
  const grossAmount = roundMoney(base + gstAmount)
  return { gstAmount, tdsAmount, grossAmount, netPayable: roundMoney(grossAmount - tdsAmount) }
}

function paymentTotal(payments) {
  return roundMoney((Array.isArray(payments) ? payments : []).reduce((sum, payment) => sum + Number(payment?.amount || 0), 0))
}

function payoutPayable(payout) {
  const stored = Number(payout?.netPayable)
  return Number.isFinite(stored) ? roundMoney(stored) : payoutTax(payout || {}).netPayable
}

function documentRows(documents) {
  if (Array.isArray(documents)) return documents
  if (Array.isArray(documents?.documents)) return documents.documents
  return []
}

function findVendorInvoice(documents, vendor, invoiceId) {
  return documentRows(documents).find((document) => String(document.id) === String(invoiceId)
    && document.type === 'Invoice'
    && document.relatedRecordType === 'Vendors'
    && (String(document.vendorId || '') === String(vendor.id)
      || String(document.relatedRecordId || '') === String(vendor.id)))
}

function payoutRows(vendors) {
  return (Array.isArray(vendors) ? vendors : []).flatMap((vendor) => (Array.isArray(vendor?.payouts) ? vendor.payouts : [])
    .map((payout) => ({ vendor, payout })))
}

export function isVendorInvoiceReferencedByPayout(workspace, documentId) {
  return payoutRows(workspace?.workspaceData?.Vendors).some(({ payout }) => String(payout.vendorInvoiceId || '') === String(documentId))
}

function fieldsChangedExcept(before, after, allowed) {
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})])
  for (const key of keys) {
    if (!allowed.has(key) && changed(before?.[key], after?.[key])) return true
  }
  return false
}

export function validateVendorPayouts(nextWorkspace, previousWorkspace = null, documents = [], actor = null) {
  try {
    const nextData = nextWorkspace?.workspaceData || {}
    const previousData = previousWorkspace?.workspaceData || {}
    const vendors = Array.isArray(nextData.Vendors) ? nextData.Vendors : []
    const previousVendors = Array.isArray(previousData.Vendors) ? previousData.Vendors : []
    const placements = Array.isArray(nextData.Placements) ? nextData.Placements : []
    const previousVendorById = new Map(previousVendors.map((vendor) => [idOf(vendor), vendor]))
    const nextVendorById = new Map(vendors.map((vendor) => [idOf(vendor), vendor]))
    const placementById = new Map(placements.map((placement) => [idOf(placement), placement]))
    const payoutIds = new Set()
    const payoutNumbers = new Set()
    const paymentIds = new Set()
    const paymentReferences = new Set()

    for (const previousVendor of previousVendors) {
      const previousPayouts = Array.isArray(previousVendor?.payouts) ? previousVendor.payouts : []
      if (previousPayouts.length && !nextVendorById.has(idOf(previousVendor))) {
        return 'A vendor with payout history cannot be deleted; retain the vendor record for financial auditability.'
      }
      const nextVendor = nextVendorById.get(idOf(previousVendor))
      const nextPayoutIds = new Set((Array.isArray(nextVendor?.payouts) ? nextVendor.payouts : []).map(idOf))
      if (previousPayouts.some((payout) => !nextPayoutIds.has(idOf(payout)))) {
        return 'Recorded vendor payouts cannot be deleted; preserve their approval and payment history.'
      }
    }

    for (const vendor of vendors) {
      if (!vendor || vendor.id == null) return 'Vendor payout records must belong to a saved vendor.'
      if (vendor.payouts !== undefined && !Array.isArray(vendor.payouts)) return 'Vendor payout history must be a list.'
      const previousVendor = previousVendorById.get(idOf(vendor))
      const previousPayoutById = new Map((Array.isArray(previousVendor?.payouts) ? previousVendor.payouts : []).map((payout) => [idOf(payout), payout]))
      for (const payout of Array.isArray(vendor.payouts) ? vendor.payouts : []) {
        if (!payout || payout.id == null || !String(payout.id).trim()) return 'Every vendor payout needs a unique record ID.'
        const payoutId = idOf(payout)
        if (payoutIds.has(payoutId)) return 'Vendor payout record IDs must be unique across the workspace.'
        payoutIds.add(payoutId)
        const payoutNumber = String(payout.payoutNumber || '').trim().toLowerCase()
        if (!payoutNumber) return 'Every vendor payout needs a payout reference number.'
        if (payoutNumbers.has(payoutNumber)) return 'Vendor payout reference numbers must be unique across the workspace.'
        payoutNumbers.add(payoutNumber)
        if (!payoutStatuses.has(payout.status)) return 'Vendor payout has an unsupported approval or payment status.'

        const previous = previousPayoutById.get(payoutId)
        const previousPayments = Array.isArray(previous?.payments) ? previous.payments : []
        const payments = Array.isArray(payout.payments) ? payout.payments : []
        if (payout.payments !== undefined && !Array.isArray(payout.payments)) return 'Vendor payout payments must be a list.'
        const newPayments = previous ? payments.slice(previousPayments.length) : payments

        if (previous) {
          if (immutableFields.some((field) => changed(previous[field], payout[field]))) {
            return 'Vendor payout financial terms and invoice links are immutable after draft creation.'
          }
          if (payments.length < previousPayments.length || changed(payments.slice(0, previousPayments.length), previousPayments)) {
            return 'Vendor payout payment entries are append-only and cannot be edited or removed.'
          }
          const previousHistory = Array.isArray(previous.history) ? previous.history : []
          const nextHistory = Array.isArray(payout.history) ? payout.history : []
          const statusChanged = previous.status !== payout.status

          if (newPayments.length) {
            if (!['Approved', 'Partially Paid'].includes(previous.status)) {
              return 'Payments can only be added to an approved or partially paid vendor payout.'
            }
            if (actor?.isOwner !== true) return 'Only the agency owner can record vendor payout payments.'
            const expectedStatus = paymentTotal(payments) >= payoutPayable(payout) - 0.005 ? 'Paid' : 'Partially Paid'
            if (payout.status !== expectedStatus) return 'Vendor payout status must match the recorded payment balance.'
            if (statusChanged) {
              if (nextHistory.length !== previousHistory.length + 1
                || changed(nextHistory.slice(0, -1), previousHistory)
                || nextHistory[nextHistory.length - 1]?.status !== payout.status) {
                return 'A payment-driven payout status change must append exactly one matching history entry.'
              }
            } else if (changed(nextHistory, previousHistory)) {
              return 'Vendor payout history can only change when its status changes.'
            }
          } else {
            if (statusChanged) {
              if (!payoutStatusTransitions[previous.status]?.has(payout.status)) {
                return 'Vendor payouts must move Draft → Pending Approval → Approved, or be cancelled before approval. Paid states require payment entries.'
              }
              if (nextHistory.length !== previousHistory.length + 1
                || changed(nextHistory.slice(0, -1), previousHistory)
                || nextHistory[nextHistory.length - 1]?.status !== payout.status) {
                return 'A vendor payout status change must append exactly one matching history entry.'
              }
              if (['Approved', 'Cancelled'].includes(payout.status) && actor?.isOwner !== true) {
                return 'Only the agency owner can approve or cancel a vendor payout.'
              }
              if (payout.status === 'Cancelled' && previousPayments.length) {
                return 'A vendor payout with payment history cannot be cancelled.'
              }
            } else if (changed(nextHistory, previousHistory)) {
              return 'Vendor payout history cannot be edited without a valid status transition.'
            }
          }

          if (fieldsChangedExcept(previous, payout, new Set([
            'status', 'history', 'payments', 'paidAmount', 'balanceAmount', 'paidAt', 'paidBy',
            'approvedAt', 'approvedBy', 'submittedAt', 'submittedBy', 'cancelledAt', 'cancelledBy',
            'updatedAt', 'updatedBy',
          ]))) {
            return 'Vendor payout status and payment updates cannot alter financial or vendor invoice details.'
          }
        }

        if (!previous) {
          if (payout.status !== 'Draft') return 'New vendor payouts must start in Draft status.'
        if (payments.length || payout.paidAt || Number(payout.paidAmount || 0) > 0) return 'New vendor payouts must start with an empty payment ledger.'
        if (!validMoney(payout.amount, true)) return 'Vendor commission base must be a positive amount with at most two decimal places.'
        if (!validDateOnly(payout.dueDate)) return 'Vendor payout due date must be a valid calendar date.'
        if (typeof payout.note !== 'string' || payout.note.length > 500) return 'Vendor payout notes must be 500 characters or fewer.'
        const placement = placementById.get(String(payout.placementId || ''))
        if (!placement || placement.status !== 'Joined') return 'Vendor payouts can only be created for an existing Joined placement.'
        const linkedVendor = (placement.vendorId != null && String(placement.vendorId) === String(vendor.id))
          || (!placement.vendorId && String(placement.vendor || '') === String(vendor.name || ''))
        if (!linkedVendor) return 'The selected placement is not attributed to this vendor.'
        if (vendor.status !== 'Active') return 'Only active vendors can receive new payout drafts.'
        const commissionRate = Number(vendor.commissionRate)
        if (!validRate(vendor.commissionRate) || !Number.isFinite(commissionRate) || commissionRate <= 0 || commissionRate > 100) return 'Set a valid vendor commission rate before creating a payout.'
        if (!validRate(payout.gstRate) || !validRate(payout.tdsRate)) return 'Vendor GST and TDS rates must be between 0 and 100 with at most two decimal places.'
        const gstRate = Number(payout.gstRate || 0)
        const tdsRate = Number(payout.tdsRate || 0)
        const invoice = payout.vendorInvoiceId ? findVendorInvoice(documents, vendor, payout.vendorInvoiceId) : null
        if (payout.vendorInvoiceId && !invoice) return 'The linked vendor invoice does not belong to this vendor or is unavailable.'
        const manualReference = String(payout.vendorInvoice || '').trim()
        if (!invoice && !manualReference) return 'A vendor invoice document or manual vendor invoice reference is required.'
        if (invoice && (!validMoney(invoice.amount, true) || !String(invoice.reference || invoice.title || invoice.fileName || '').trim())) {
          return 'The linked vendor invoice needs a positive recorded amount and an invoice reference.'
        }
        if (tdsRate > 0) {
          if (!validPan(vendor.pan)) return 'A valid vendor PAN is required when TDS is withheld.'
          if (typeof payout.tdsSection !== 'string' || !/^[A-Za-z0-9()./ -]{2,32}$/.test(payout.tdsSection.trim())) {
            return 'Enter the applicable TDS section when a TDS rate is recorded.'
          }
        } else if (payout.tdsSection && (typeof payout.tdsSection !== 'string' || payout.tdsSection.length > 32)) {
          return 'TDS section must be 32 characters or fewer.'
        }
        if (gstRate > 0) {
          const gstin = String(vendor.gstin || '').trim().toUpperCase()
          if (!validGstin(gstin)) return 'A valid vendor GSTIN is required when GST is charged on a payout.'
          const pan = String(vendor.pan || '').trim().toUpperCase()
          if (pan && (!validPan(pan) || gstin.slice(2, 12) !== pan)) return 'Vendor PAN must match the PAN embedded in its GSTIN.'
          if (!invoice) return 'GST-bearing vendor payouts must link to an uploaded vendor invoice with a recorded amount.'
        }
        const tax = payoutTax({ ...payout, gstRate, tdsRate })
        if (tax.netPayable <= 0) return 'The vendor payout must have a positive net payable after GST and TDS.'
        const commissionCap = roundMoney((Number(placement.fee) || 0) * commissionRate / 100)
        if (commissionCap <= 0) return 'The joined placement must have a positive fee before a vendor commission can be paid.'
        const samePlacementBase = payoutRows(vendors)
          .filter((row) => row.payout.status !== 'Cancelled' && String(row.vendor.id) === String(vendor.id) && String(row.payout.placementId) === String(placement.id))
          .reduce((sum, row) => sum + (Number(row.payout.amount) || 0), 0)
        if (samePlacementBase > commissionCap + 0.005) {
          return `Vendor payouts for placement ${placement.id} exceed the commission cap of ₹${commissionCap.toLocaleString('en-IN')}.`
        }
        }

      let paidTotal = 0
      for (let index = 0; index < payments.length; index += 1) {
        const payment = payments[index]
        const isNewPayment = Boolean(previous && index >= previousPayments.length)
        if (!payment || typeof payment !== 'object' || Array.isArray(payment)) return 'A vendor payout payment record is invalid.'
        const paymentId = idOf(payment.id).trim()
        const reference = String(payment.reference || '').trim()
        if (!paymentId || paymentIds.has(paymentId)) return 'Vendor payout payment IDs must be unique across the workspace.'
        paymentIds.add(paymentId)
        if (!validMoney(payment.amount, true) || !reference || reference.length > 100) return 'Every vendor payout payment needs a positive amount and a reference of 100 characters or fewer.'
        if (!paymentMethods.has(payment.method)) return 'Choose a valid vendor payout payment method.'
        if (!validDateOnly(payment.paymentDate)) return 'Vendor payout payment date must be a valid calendar date.'
        if (typeof payment.note !== 'undefined' && (typeof payment.note !== 'string' || payment.note.length > 250)) return 'Vendor payout payment notes must be 250 characters or fewer.'
        if (!isNewPayment && (!validDateOnly(String(payment.recordedAt || '').slice(0, 10)) && !Number.isFinite(Date.parse(payment.recordedAt || '')))) {
          return 'Existing vendor payout payments must retain their server-recorded timestamp.'
        }
        if (!isNewPayment && (typeof payment.recordedBy !== 'string' || !payment.recordedBy.trim())) {
          return 'Existing vendor payout payments must retain their server-recorded actor.'
        }
        const referenceKey = reference.toLowerCase()
        if (paymentReferences.has(referenceKey)) return 'Vendor payout payment references must be unique across the workspace.'
        paymentReferences.add(referenceKey)
        paidTotal = roundMoney(paidTotal + Number(payment.amount))
      }
      if (paidTotal > payoutPayable(payout) + 0.005) return 'Vendor payout payments exceed the net payable amount.'
      if (previous && newPayments.length) {
        const expectedStatus = paidTotal >= payoutPayable(payout) - 0.005 ? 'Paid' : 'Partially Paid'
        if (payout.status !== expectedStatus) return 'Vendor payout status must match the cumulative payment total.'
      }
      if (previous && !newPayments.length && ['Partially Paid', 'Paid'].includes(payout.status) && previous.status !== payout.status) {
        return 'A vendor payout cannot be marked partially paid or paid without a new payment entry.'
      }
      }
    }

    const invoiceSettlements = new Map()
    for (const { vendor, payout } of payoutRows(vendors)) {
      if (!payout.vendorInvoiceId || payout.status === 'Cancelled') continue
      const invoice = findVendorInvoice(documents, vendor, payout.vendorInvoiceId)
      if (!invoice) {
        const previousVendor = previousVendorById.get(idOf(vendor))
        const wasPreviouslyRecorded = (Array.isArray(previousVendor?.payouts) ? previousVendor.payouts : []).some((item) => idOf(item) === idOf(payout))
        if (!wasPreviouslyRecorded) return 'The linked vendor invoice does not belong to this vendor or is unavailable.'
        continue
      }
      const settled = Number.isFinite(Number(payout.grossAmount))
        ? Number(payout.grossAmount)
        : payoutTax({ ...payout, gstRate: payout.gstRate || 0, tdsRate: payout.tdsRate || 0 }).grossAmount
      invoiceSettlements.set(String(invoice.id), (invoiceSettlements.get(String(invoice.id)) || 0) + settled)
      if (invoiceSettlements.get(String(invoice.id)) > Number(invoice.amount) + 0.005) {
        return 'Vendor payout gross settlements exceed the linked vendor invoice amount.'
      }
    }

    return ''
  } catch (error) {
    return error?.message || 'Vendor payout data is invalid.'
  }
}

export function applyVendorPayoutAudit(nextWorkspace, previousWorkspace = null, documents = [], actor = null, at = new Date().toISOString()) {
  const nextData = nextWorkspace?.workspaceData || {}
  const previousData = previousWorkspace?.workspaceData || {}
  const previousVendorById = new Map((Array.isArray(previousData.Vendors) ? previousData.Vendors : []).map((vendor) => [idOf(vendor), vendor]))
  const placements = Array.isArray(nextData.Placements) ? nextData.Placements : []
  const actorLabel = actorName(actor)
  const vendors = (Array.isArray(nextData.Vendors) ? nextData.Vendors : []).map((vendor) => {
    const previousVendor = previousVendorById.get(idOf(vendor))
    const previousPayoutById = new Map((Array.isArray(previousVendor?.payouts) ? previousVendor.payouts : []).map((payout) => [idOf(payout), payout]))
    const payouts = (Array.isArray(vendor.payouts) ? vendor.payouts : []).map((payout) => {
      const previous = previousPayoutById.get(idOf(payout))
      if (!previous) {
        const placement = placements.find((item) => String(item.id) === String(payout.placementId))
        const invoice = payout.vendorInvoiceId ? findVendorInvoice(documents, vendor, payout.vendorInvoiceId) : null
        const tax = payoutTax(payout)
        const commissionRate = Number(vendor.commissionRate) || 0
        const commissionCap = roundMoney((Number(placement?.fee) || 0) * commissionRate / 100)
        return {
          ...payout,
          candidateId: placement?.candidateId || null,
          candidate: placement?.candidate || '',
          client: placement?.client || '',
          role: placement?.role || '',
          vendorInvoice: invoice ? String(invoice.reference || invoice.title || invoice.fileName || '') : String(payout.vendorInvoice || '').trim(),
          vendorInvoiceAmount: invoice ? roundMoney(invoice.amount) : null,
          vendorPan: String(vendor.pan || '').trim().toUpperCase(),
          vendorGstin: String(vendor.gstin || '').trim().toUpperCase(),
          commissionRateSnapshot: commissionRate,
          commissionCapSnapshot: commissionCap,
          gstAmount: tax.gstAmount,
          tdsAmount: tax.tdsAmount,
          grossAmount: tax.grossAmount,
          netPayable: tax.netPayable,
          createdAt: at,
          createdBy: actorLabel,
          submittedAt: '',
          submittedBy: '',
          approvedAt: '',
          approvedBy: '',
          paidAt: '',
          paidBy: '',
          paidAmount: 0,
          balanceAmount: tax.netPayable,
          payments: [],
          updatedAt: at,
          history: [{ status: 'Draft', at, by: actorLabel }],
        }
      }
      const previousPayments = Array.isArray(previous.payments) ? previous.payments : []
      const submittedPayments = Array.isArray(payout.payments) ? payout.payments : previousPayments
      const additions = submittedPayments.slice(previousPayments.length).map((payment) => ({
        ...payment,
        recordedAt: at,
        recordedBy: actorLabel,
      }))
      const payments = [...previousPayments, ...additions]
      const paidAmount = paymentTotal(payments)
      const netPayable = payoutPayable(previous)
      const legacyPaid = previous.status === 'Paid' && previousPayments.length === 0 && additions.length === 0
      const balanceAmount = previous.status === 'Cancelled' || legacyPaid ? 0 : roundMoney(Math.max(0, netPayable - paidAmount))
      const status = additions.length
        ? (balanceAmount <= 0.005 ? 'Paid' : 'Partially Paid')
        : payout.status ?? previous.status
      const history = Array.isArray(previous.history) ? [...previous.history] : []
      if (status !== previous.status) history.push({ status, at, by: actorLabel })
      const changedState = status !== previous.status || additions.length > 0
      return {
        ...previous,
        ...payout,
        status,
        history,
        payments,
        paidAmount: legacyPaid ? netPayable : paidAmount,
        balanceAmount,
        submittedAt: status === 'Pending Approval' ? at : previous.submittedAt || '',
        submittedBy: status === 'Pending Approval' ? actorLabel : previous.submittedBy || '',
        approvedAt: status === 'Approved' ? at : previous.approvedAt || '',
        approvedBy: status === 'Approved' ? actorLabel : previous.approvedBy || '',
        cancelledAt: status === 'Cancelled' ? at : previous.cancelledAt || '',
        cancelledBy: status === 'Cancelled' ? actorLabel : previous.cancelledBy || '',
        paidAt: status === 'Paid' ? previous.paidAt || at : '',
        paidBy: status === 'Paid' ? previous.paidBy || actorLabel : '',
        updatedAt: changedState ? at : previous.updatedAt,
        updatedBy: changedState ? actorLabel : previous.updatedBy,
      }
    })
    return { ...vendor, payouts }
  })
  return { ...nextWorkspace, workspaceData: { ...nextData, Vendors: vendors } }
}
