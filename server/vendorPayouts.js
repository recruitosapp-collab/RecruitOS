import { randomUUID } from 'node:crypto'

const PAYOUT_STATUSES = new Set(['Draft', 'Pending Approval', 'Approved', 'Partially Paid', 'Paid', 'Cancelled'])
const PAYMENT_METHODS = new Set(['Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other'])
const NEXT_STATUS = {
  Draft: ['Pending Approval', 'Cancelled'],
  'Pending Approval': ['Approved', 'Cancelled'],
  Approved: ['Partially Paid', 'Paid'],
  'Partially Paid': ['Paid'],
  Paid: [],
  Cancelled: [],
}
const IMMUTABLE_FIELDS = [
  'number', 'vendorId', 'placementId', 'vendorInvoiceDocumentId', 'amount', 'dueDate', 'note',
  'vendorNameSnapshot', 'candidateNameSnapshot', 'placementReferenceSnapshot',
  'commissionRateSnapshot', 'placementFeeSnapshot', 'commissionAmountSnapshot',
  'vendorInvoiceReferenceSnapshot', 'vendorInvoiceAmountSnapshot', 'vendorInvoiceTitleSnapshot',
  'createdAt', 'createdBy',
]
const SNAPSHOT_FIELDS = [
  'vendorNameSnapshot', 'candidateNameSnapshot', 'placementReferenceSnapshot',
  'commissionRateSnapshot', 'placementFeeSnapshot', 'commissionAmountSnapshot',
  'vendorInvoiceReferenceSnapshot', 'vendorInvoiceAmountSnapshot', 'vendorInvoiceTitleSnapshot',
]
const LOCKED_VENDOR_INVOICE_FIELDS = [
  'type', 'title', 'relatedRecordType', 'relatedRecordId', 'vendorId',
  'reference', 'amount', 'fileName', 'fileSize', 'mimeType', 'content',
]

const idOf = (value) => value == null ? '' : String(value)
const roundMoney = (value) => Number((Number(value) || 0).toFixed(2))
const same = (left, right) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null)
const changed = (left, right) => !same(left, right)

function rows(value, label) {
  if (value == null) return []
  if (!Array.isArray(value)) throw new Error(label + ' must be a list.')
  return value
}

function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00.000Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function validTimestamp(value) {
  return typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value))
}

function validMoney(value) {
  const amount = Number(value)
  return Number.isFinite(amount) && amount > 0 && Math.abs(amount * 100 - Math.round(amount * 100)) < 0.000001
}

function actorCanApprove(actor) {
  return Boolean(actor?.isOwner || ['owner', 'super-admin'].includes(actor?.roleId))
}

function vendorInvoiceMatches(document, vendorId) {
  return Boolean(document
    && document.type === 'Invoice'
    && document.relatedRecordType === 'Vendors'
    && idOf(document.relatedRecordId) === idOf(vendorId)
    && idOf(document.vendorId ?? document.relatedRecordId) === idOf(vendorId))
}

function placementBelongsToVendor(placement, vendor) {
  if (placement.vendorId != null && String(placement.vendorId).trim()) {
    return String(placement.vendorId) === String(vendor.id)
  }
  return String(placement.vendor || '').trim().toLowerCase() === String(vendor.name || '').trim().toLowerCase()
}

function historyIsValid(history) {
  return Array.isArray(history) && history.length > 0 && history.every((entry) =>
    entry && PAYOUT_STATUSES.has(entry.status) && validTimestamp(entry.at)
    && typeof entry.by === 'string' && entry.by.trim().length > 0)
}

function paymentTotal(payments) {
  return payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0)
}

function priorForPlacement(payouts, placementId) {
  return payouts.find((item) => String(item.placementId) === String(placementId)) || null
}

function priorForInvoice(payouts, documentId) {
  return payouts.find((item) => String(item.vendorInvoiceDocumentId) === String(documentId)) || null
}

export function applyVendorPayoutAudit(nextWorkspace = {}, previousWorkspace = {}, documents = [], actor = null, at = new Date().toISOString()) {
  const nextData = nextWorkspace.workspaceData || {}
  const previousData = previousWorkspace?.workspaceData || {}
  const nextPayouts = rows(nextData.VendorPayouts, 'Vendor payouts')
  const previousPayouts = rows(previousData.VendorPayouts, 'Previous vendor payouts')
  const previousById = new Map(previousPayouts.map((item) => [idOf(item?.id), item]))
  const vendors = rows(nextData.Vendors, 'Vendors')
  const placements = rows(nextData.Placements, 'Placements')
  const documentRows = rows(documents, 'Documents')
  const vendorById = new Map(vendors.map((item) => [idOf(item?.id), item]))
  const placementById = new Map(placements.map((item) => [idOf(item?.id), item]))
  const documentById = new Map(documentRows.map((item) => [idOf(item?.id), item]))
  const actorName = String(actor?.name || 'Workspace user')

  nextData.VendorPayouts = nextPayouts.map((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
    const id = idOf(raw.id).trim() || randomUUID()
    const previous = previousById.get(id)
    if (!previous) {
      const vendor = vendorById.get(idOf(raw.vendorId))
      const placement = placementById.get(idOf(raw.placementId))
      const document = documentById.get(idOf(raw.vendorInvoiceDocumentId))
      const previousPlacementPayout = priorForPlacement(previousPayouts, raw.placementId)
      const previousInvoicePayout = priorForInvoice(previousPayouts, raw.vendorInvoiceDocumentId)
      const rate = previousPlacementPayout
        ? Number(previousPlacementPayout.commissionRateSnapshot)
        : Number(vendor?.commissionRate)
      const fee = previousPlacementPayout
        ? Number(previousPlacementPayout.placementFeeSnapshot)
        : Number(placement?.fee)
      const commission = previousPlacementPayout
        ? Number(previousPlacementPayout.commissionAmountSnapshot)
        : roundMoney(fee * rate / 100)
      return {
        ...raw,
        id,
        vendorNameSnapshot: previousPlacementPayout?.vendorNameSnapshot || vendor?.name || '',
        candidateNameSnapshot: previousPlacementPayout?.candidateNameSnapshot || placement?.candidate || '',
        placementReferenceSnapshot: previousPlacementPayout?.placementReferenceSnapshot || placement?.recordCode || idOf(placement?.id),
        commissionRateSnapshot: rate,
        placementFeeSnapshot: fee,
        commissionAmountSnapshot: commission,
        vendorInvoiceReferenceSnapshot: previousInvoicePayout?.vendorInvoiceReferenceSnapshot || document?.reference || '',
        vendorInvoiceAmountSnapshot: previousInvoicePayout?.vendorInvoiceAmountSnapshot ?? Number(document?.amount),
        vendorInvoiceTitleSnapshot: previousInvoicePayout?.vendorInvoiceTitleSnapshot || document?.title || document?.fileName || '',
        status: 'Draft',
        createdAt: at,
        createdBy: actorName,
        updatedAt: at,
        updatedBy: actorName,
        history: [{ status: 'Draft', at, by: actorName }],
        payments: [],
        paidAt: null,
      }
    }

    const oldPayments = Array.isArray(previous.payments) ? previous.payments : []
    const submittedPayments = Array.isArray(raw.payments) ? raw.payments : []
    const oldPaymentIds = new Set(oldPayments.map((payment) => idOf(payment?.id)))
    const additions = submittedPayments
      .filter((payment) => !payment || !oldPaymentIds.has(idOf(payment.id)))
      .map((payment) => {
        if (!payment || typeof payment !== 'object' || Array.isArray(payment)) return payment
        return {
          ...payment,
          id: idOf(payment.id).trim() || randomUUID(),
          recordedAt: at,
          recordedBy: actorName,
        }
      })
    const payments = [...oldPayments, ...additions]
    let status = raw.status ?? previous.status
    if (additions.length) {
      status = paymentTotal(payments) >= Number(previous.amount) - 0.005 ? 'Paid' : 'Partially Paid'
    }
    const history = Array.isArray(previous.history) ? [...previous.history] : []
    if (status !== previous.status) history.push({ status, at, by: actorName })
    const changedState = status !== previous.status || additions.length > 0
    const snapshots = Object.fromEntries(SNAPSHOT_FIELDS.map((field) => [field, previous[field]]))
    return {
      ...previous,
      ...raw,
      id: previous.id,
      ...snapshots,
      createdAt: previous.createdAt,
      createdBy: previous.createdBy,
      status,
      history,
      payments,
      paidAt: status === 'Paid' ? (previous.paidAt || at) : null,
      updatedAt: changedState ? at : previous.updatedAt,
      updatedBy: changedState ? actorName : previous.updatedBy,
    }
  })
  nextWorkspace.workspaceData = nextData
  return nextWorkspace
}

export function validateVendorPayouts(nextData = {}, previousData = {}, documents = [], actor = null) {
  try {
    const payouts = rows(nextData.VendorPayouts, 'Vendor payouts')
    const previousPayouts = rows(previousData?.VendorPayouts, 'Previous vendor payouts')
    const vendors = rows(nextData.Vendors, 'Vendors')
    const placements = rows(nextData.Placements, 'Placements')
    const documentRows = rows(documents, 'Documents')
    const previousById = new Map(previousPayouts.map((item) => [idOf(item?.id), item]))
    const vendorById = new Map(vendors.map((item) => [idOf(item?.id), item]))
    const placementById = new Map(placements.map((item) => [idOf(item?.id), item]))
    const documentById = new Map(documentRows.map((item) => [idOf(item?.id), item]))
    const seenIds = new Set()
    const seenNumbers = new Set()
    const seenPaymentIds = new Set()
    const placementTotals = new Map()
    const invoiceTotals = new Map()
    const placementCaps = new Map()
    const invoiceCaps = new Map()
    const placementSnapshots = new Map()
    const invoiceSnapshots = new Map()
    const approver = actorCanApprove(actor)
    const actorName = String(actor?.name || '')

    for (const payout of payouts) {
      if (!payout || typeof payout !== 'object' || Array.isArray(payout)) return 'A vendor payout record is invalid.'
      const id = idOf(payout.id).trim()
      const number = idOf(payout.number).trim()
      if (!id || !number) return 'Every vendor payout needs a unique ID and payout reference.'
      if (seenIds.has(id) || seenNumbers.has(number)) return 'Vendor payout IDs and references must be unique across the workspace.'
      seenIds.add(id)
      seenNumbers.add(number)

      const previous = previousById.get(id)
      const vendor = vendorById.get(idOf(payout.vendorId))
      const placement = placementById.get(idOf(payout.placementId))
      const document = documentById.get(idOf(payout.vendorInvoiceDocumentId))
      if (!vendor) return 'A vendor payout must link to an existing vendor record.'
      if (!placement) return 'A vendor payout must link to an existing placement record.'
      if (!placementBelongsToVendor(placement, vendor)) return 'The selected placement is not attributed to this vendor.'
      if (!document || !vendorInvoiceMatches(document, vendor.id)) return 'A vendor payout must link to an invoice document belonging to the same vendor.'
      if (!validMoney(document.amount) || !String(document.reference || '').trim()) return 'The linked vendor invoice needs a positive amount and invoice reference.'
      if (!previous && placement.status !== 'Joined') return 'New vendor payouts can only be created for joined placements.'

      const rate = Number(payout.commissionRateSnapshot)
      const fee = Number(payout.placementFeeSnapshot)
      const commission = Number(payout.commissionAmountSnapshot)
      const invoiceAmount = Number(payout.vendorInvoiceAmountSnapshot)
      if (!Number.isFinite(rate) || rate <= 0 || rate > 100) return 'The vendor commission snapshot must be greater than zero and no more than 100%.'
      if (!validMoney(fee)) return 'The joined placement needs a positive placement fee before vendor commission can be paid.'
      if (!validMoney(commission) || Math.abs(commission - roundMoney(fee * rate / 100)) > 0.005) return 'The vendor commission snapshot does not reconcile to the placement fee and agreed rate.'
      if (!validMoney(invoiceAmount) || !String(payout.vendorInvoiceReferenceSnapshot || '').trim()) return 'The vendor invoice snapshot is missing its amount or reference.'
      if (Math.abs(invoiceAmount - Number(document.amount)) > 0.005
        || String(payout.vendorInvoiceReferenceSnapshot) !== String(document.reference)
        || String(payout.vendorInvoiceTitleSnapshot || '') !== String(document.title || document.fileName || '')) {
        return 'The linked vendor invoice no longer matches the immutable payout snapshot.'
      }
      if (!String(payout.vendorNameSnapshot || '').trim()
        || !String(payout.candidateNameSnapshot || '').trim()
        || !String(payout.placementReferenceSnapshot || '').trim()) return 'Vendor payout snapshots must identify the vendor, candidate and placement.'
      if (!validMoney(payout.amount)) return 'Vendor payout allocation must be a positive amount with no more than two decimal places.'
      if (payout.dueDate && !validDateOnly(payout.dueDate)) return 'Vendor payout due date must be a valid calendar date.'
      if (typeof payout.note !== 'string' || payout.note.length > 500) return 'Vendor payout notes must be 500 characters or fewer.'
      if (!PAYOUT_STATUSES.has(payout.status)) return 'Choose a valid vendor payout status.'
      if (!validTimestamp(payout.createdAt) || typeof payout.createdBy !== 'string' || !payout.createdBy.trim()) {
        return 'Every vendor payout must record its creation timestamp and actor.'
      }
      if (!historyIsValid(payout.history) || payout.history[0].status !== 'Draft') return 'Vendor payout history must begin with a valid Draft creation entry.'
      if (!Array.isArray(payout.payments)) return 'Vendor payout payments must be stored as a list.'

      if (!previous) {
        const priorPlacement = priorForPlacement(previousPayouts, payout.placementId)
        const priorInvoice = priorForInvoice(previousPayouts, payout.vendorInvoiceDocumentId)
        const expectedRate = priorPlacement ? Number(priorPlacement.commissionRateSnapshot) : Number(vendor.commissionRate)
        const expectedFee = priorPlacement ? Number(priorPlacement.placementFeeSnapshot) : Number(placement.fee)
        const expectedCommission = priorPlacement ? Number(priorPlacement.commissionAmountSnapshot) : roundMoney(expectedFee * expectedRate / 100)
        const expectedInvoiceAmount = priorInvoice ? Number(priorInvoice.vendorInvoiceAmountSnapshot) : Number(document.amount)
        const expectedInvoiceReference = priorInvoice ? priorInvoice.vendorInvoiceReferenceSnapshot : document.reference
        if (Math.abs(rate - expectedRate) > 0.000001 || Math.abs(fee - expectedFee) > 0.005
          || Math.abs(commission - expectedCommission) > 0.005
          || Math.abs(invoiceAmount - expectedInvoiceAmount) > 0.005
          || String(payout.vendorInvoiceReferenceSnapshot) !== String(expectedInvoiceReference)) {
          return 'New payout terms must use the current agreed vendor rate, joined placement fee and linked invoice balance.'
        }
        if (payout.status !== 'Draft' || payout.history.length !== 1 || payout.payments.length !== 0 || payout.paidAt) {
          return 'New vendor payouts must start as an unpaid Draft with one server-created history entry.'
        }
        if (actorName && (payout.createdBy !== actorName || payout.history[0].by !== actorName)) {
          return 'Vendor payout creator and creation history must match the authenticated user.'
        }
      } else {
        for (const field of IMMUTABLE_FIELDS) {
          if (!same(payout[field], previous[field])) return 'A recorded vendor payout ' + field + ' cannot be changed.'
        }
        const oldHistory = Array.isArray(previous.history) ? previous.history : []
        const oldPayments = Array.isArray(previous.payments) ? previous.payments : []
        const statusChanged = payout.status !== previous.status
        if (statusChanged) {
          const allowed = NEXT_STATUS[previous.status] || []
          if (!allowed.includes(payout.status)) return 'Vendor payouts must move Draft → Pending Approval → Approved → Partially Paid → Paid, or be cancelled before approval.'
          if (payout.history.length !== oldHistory.length + 1
            || !same(payout.history.slice(0, -1), oldHistory)
            || payout.history[payout.history.length - 1].status !== payout.status) {
            return 'A vendor payout status transition must append exactly one immutable history entry.'
          }
          if (actorName && payout.history[payout.history.length - 1].by !== actorName) {
            return 'Vendor payout status history actor must match the authenticated user.'
          }
          if (['Approved', 'Cancelled'].includes(payout.status) && !approver) {
            return 'Only the workspace owner or super admin can approve or cancel a vendor payout.'
          }
        } else if (!same(payout.history, oldHistory)) {
          return 'Vendor payout history cannot be edited without a valid status transition.'
        }

        if (payout.payments.length < oldPayments.length
          || !same(payout.payments.slice(0, oldPayments.length), oldPayments)) {
          return 'Vendor payout payment entries are append-only and cannot be edited or removed.'
        }
        const newPayments = payout.payments.slice(oldPayments.length)
        if (newPayments.length && (!['Approved', 'Partially Paid'].includes(previous.status) || !approver)) {
          return 'Only the workspace owner or super admin can record payments for an approved vendor payout.'
        }
        if (newPayments.length && !['Partially Paid', 'Paid'].includes(payout.status)) {
          return 'Recording a vendor payment must update the payout to Partially Paid or Paid.'
        }
        if (!newPayments.length && statusChanged && ['Partially Paid', 'Paid'].includes(payout.status)) {
          return 'A vendor payout cannot be marked paid without an appended payment record.'
        }
      }

      const paymentReferences = new Set()
      for (const payment of payout.payments) {
        if (!payment || typeof payment !== 'object' || Array.isArray(payment)) return 'A vendor payout payment record is invalid.'
        const paymentId = idOf(payment.id).trim()
        const reference = String(payment.reference || '').trim()
        if (!paymentId || seenPaymentIds.has(paymentId)) return 'Vendor payout payment IDs must be unique across the workspace.'
        seenPaymentIds.add(paymentId)
        if (!validMoney(payment.amount) || !reference || reference.length > 100) return 'Every vendor payout payment needs a positive amount and payment reference.'
        if (!PAYMENT_METHODS.has(payment.method)) return 'Choose a valid vendor payout payment method.'
        if (!validDateOnly(payment.paymentDate)) return 'Vendor payout payment date must be a valid calendar date.'
        if (!validTimestamp(payment.recordedAt) || typeof payment.recordedBy !== 'string' || !payment.recordedBy.trim()) {
          return 'Vendor payout payment history must record its timestamp and actor.'
        }
        const referenceKey = reference.toLowerCase()
        if (paymentReferences.has(referenceKey)) return 'Payment references must be unique within a vendor payout.'
        paymentReferences.add(referenceKey)
      }

      const paid = paymentTotal(payout.payments)
      if (paid > Number(payout.amount) + 0.005) return 'Vendor payout payments exceed the approved payout amount.'
      if (payout.status === 'Partially Paid' && !(paid > 0 && paid < Number(payout.amount) - 0.005)) {
        return 'A Partially Paid vendor payout must have a positive payment total below its approved amount.'
      }
      if (payout.status === 'Paid') {
        const latestPayment = payout.payments[payout.payments.length - 1]
        if (paid < Number(payout.amount) - 0.005 || !latestPayment || !validTimestamp(payout.paidAt) || payout.paidAt !== latestPayment.recordedAt) {
          return 'A Paid vendor payout needs fully reconciled payments and a matching payment timestamp.'
        }
      } else if (payout.paidAt) {
        return 'Only a fully paid vendor payout can have a paid timestamp.'
      }
      if (['Draft', 'Pending Approval', 'Approved', 'Cancelled'].includes(payout.status) && paid > 0) {
        return 'Payments can only be recorded after a vendor payout is approved.'
      }
      if (payout.status === 'Cancelled' && payout.payments.length) return 'A payout with recorded payments cannot be cancelled.'

      if (payout.status !== 'Cancelled') {
        const placementId = idOf(payout.placementId)
        const invoiceId = idOf(payout.vendorInvoiceDocumentId)
        placementTotals.set(placementId, (placementTotals.get(placementId) || 0) + Number(payout.amount))
        invoiceTotals.set(invoiceId, (invoiceTotals.get(invoiceId) || 0) + Number(payout.amount))
        if (placementCaps.has(placementId) && Math.abs(placementCaps.get(placementId) - commission) > 0.005) {
          return 'All payouts for the same placement must use the same agreed commission snapshot.'
        }
        if (invoiceCaps.has(invoiceId) && Math.abs(invoiceCaps.get(invoiceId) - invoiceAmount) > 0.005) {
          return 'All payouts against the same vendor invoice must use the same invoice amount snapshot.'
        }
        placementCaps.set(placementId, commission)
        invoiceCaps.set(invoiceId, invoiceAmount)
        placementSnapshots.set(placementId, payout)
        invoiceSnapshots.set(invoiceId, payout)
      }
    }

    for (const previousId of previousById.keys()) {
      if (!seenIds.has(previousId)) return 'Vendor payout records cannot be deleted; preserve their approval and payment history.'
    }
    for (const [placementId, total] of placementTotals) {
      if (total > placementCaps.get(placementId) + 0.005) {
        return 'Total vendor payouts for placement ' + placementId + ' exceed the earned commission amount.'
      }
    }
    for (const [invoiceId, total] of invoiceTotals) {
      if (total > invoiceCaps.get(invoiceId) + 0.005) {
        return 'Total payouts against vendor invoice ' + invoiceId + ' exceed the uploaded bill amount.'
      }
    }
    return ''
  } catch (error) {
    return error?.message || 'Vendor payout data is invalid.'
  }
}

export function validateVendorInvoiceDocuments(nextDocuments = [], previousDocuments = [], payouts = [], vendors = []) {
  try {
    const nextRows = rows(nextDocuments, 'Documents')
    const previousRows = rows(previousDocuments, 'Previous documents')
    const payoutRows = rows(payouts, 'Vendor payouts')
    const vendorRows = rows(vendors, 'Vendors')
    const previousById = new Map(previousRows.map((document) => [idOf(document?.id), document]))
    const nextById = new Map(nextRows.map((document) => [idOf(document?.id), document]))
    const vendorIds = new Set(vendorRows.map((vendor) => idOf(vendor?.id)))

    const vendorInvoiceReferences = new Map()
    for (const document of nextRows) {
      if (document?.type !== 'Invoice' || document?.relatedRecordType !== 'Vendors') continue
      const previous = previousById.get(idOf(document.id))
      const metadataChanged = !previous || [
        'type', 'title', 'relatedRecordType', 'relatedRecordId', 'vendorId', 'reference', 'amount',
        'fileName', 'fileSize', 'mimeType', 'content',
      ].some((field) => changed(document[field], previous[field]))
      const vendorId = idOf(document.vendorId ?? document.relatedRecordId)
      if (!vendorId || !vendorIds.has(vendorId) || idOf(document.relatedRecordId) !== vendorId) {
        return 'A vendor invoice must be linked to an existing vendor record.'
      }
      const hasAmount = document.amount != null && document.amount !== ''
      const reference = String(document.reference || '').trim()
      const hasReference = reference.length > 0
      if (metadataChanged && (hasAmount || hasReference)) {
        if (!validMoney(document.amount)) return 'A vendor invoice needs a positive amount with no more than two decimal places.'
        if (!hasReference || reference.length > 100) return 'A vendor invoice needs a reference number of 100 characters or fewer.'
      }
      if (metadataChanged && hasAmount && hasReference) {
        const key = vendorId + ':' + reference.toLowerCase()
        const existingId = vendorInvoiceReferences.get(key)
        if (existingId && existingId !== idOf(document.id)) return 'Vendor invoice references must be unique for each vendor.'
        vendorInvoiceReferences.set(key, idOf(document.id))
      }
    }

    const protectedIds = new Set(payoutRows.map((payout) => idOf(payout?.vendorInvoiceDocumentId)).filter(Boolean))
    for (const id of protectedIds) {
      const previous = previousById.get(id)
      const next = nextById.get(id)
      if (!previous || !next) return 'Vendor invoice documents linked to payout records cannot be deleted.'
      for (const field of LOCKED_VENDOR_INVOICE_FIELDS) {
        if (changed(next[field], previous[field])) {
          return 'Vendor invoice documents linked to payout records cannot be edited or replaced.'
        }
      }
    }
    return ''
  } catch (error) {
    return error?.message || 'Vendor invoice document data is invalid.'
  }
}
