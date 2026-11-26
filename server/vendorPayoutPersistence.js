const PAYOUT_STATUSES = new Set(['Draft','Pending Approval','Approved','Partially Paid','Paid','Cancelled']);
const PAYMENT_METHODS = new Set(['Bank Transfer','NEFT','RTGS','IMPS','UPI','Cheque','Cash','Other']);

function iso(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function dateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function amountMinor(value, { allowZero = false } = {}) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || (!allowZero && amount === 0)
    || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
    throw new Error('Vendor payout amount must be a positive two-decimal amount.');
  }
  const result = Math.round(amount * 100);
  if (!Number.isSafeInteger(result)) throw new Error('Vendor payout amount exceeds the supported range.');
  return result;
}

function bounded(value, max, label, required = false) {
  const result = String(value ?? '').trim();
  if ((required && !result) || result.length > max) throw new Error(`Vendor payout ${label} is invalid.`);
  return result;
}

export function toVendorPayoutPersistenceRows({ changedPayouts, events, payments }) {
  if (!Array.isArray(changedPayouts) || !Array.isArray(events) || !Array.isArray(payments)
    || (!changedPayouts.length && (events.length || payments.length))) {
    throw new Error('RecruitOS vendor payout persistence payload is invalid.');
  }
  const seenPayouts = new Set();
  const seenEvents = new Set();
  const seenPayments = new Set();
  const seenReferences = new Set();
  const payoutRows = changedPayouts.map(({ vendorId, payout }) => {
    const payoutId = bounded(payout?.id, 100, 'ID', true);
    const id = bounded(vendorId, 128, 'vendor link', true);
    const payoutNumber = bounded(payout?.payoutNumber, 40, 'number', true);
    const placementId = bounded(payout?.placementId, 100, 'placement link', true);
    const candidateId = bounded(payout?.candidateId, 128, 'candidate link', true);
    const currency = bounded(payout?.currency || 'INR', 3, 'currency', true).toUpperCase();
    const createdAt = iso(payout?.createdAt);
    const updatedAt = iso(payout?.updatedAt);
    const paidAt = payout?.paidAt ? iso(payout.paidAt) : null;
    const dueDate = String(payout?.dueDate ?? '').trim();
    const version = Number(payout?.version);
    const commissionRate = Number(payout?.commissionRate);
    const createdBy = bounded(payout?.createdBy, 128, 'creator', true);
    const createdByName = bounded(payout?.createdByName, 120, 'creator name', true);
    const updatedBy = bounded(payout?.updatedBy, 128, 'updater', true);
    const updatedByName = bounded(payout?.updatedByName, 120, 'updater name', true);
    if (!/^[A-Z]{3}$/.test(currency) || !createdAt || !updatedAt || !dateOnly(dueDate)
      || !Number.isFinite(commissionRate) || commissionRate <= 0 || commissionRate > 100
      || Math.abs(commissionRate * 10000 - Math.round(commissionRate * 10000)) > 0.000001
      || !Number.isSafeInteger(version) || version < 1 || seenPayouts.has(payoutId)
      || !PAYOUT_STATUSES.has(payout?.status)) {
      throw new Error('Vendor payout projection contains invalid or duplicate records.');
    }
    seenPayouts.add(payoutId);
    const amount = amountMinor(payout.amount);
    const paidAmount = amountMinor(payout.paidAmount ?? 0, { allowZero: true });
    const legacyPaid = payout.status === 'Paid' && !(payout.payments || []).length;
    const vendorInvoiceId = bounded(payout.vendorInvoiceId, 128, 'invoice link');
    const invoiceSnapshot = payout.vendorInvoiceDocumentSnapshot ?? null;
    if (vendorInvoiceId) {
      if (!invoiceSnapshot || String(invoiceSnapshot.id) !== vendorInvoiceId || invoiceSnapshot.type !== 'Invoice'
        || invoiceSnapshot.relatedRecordType !== 'Vendors' || String(invoiceSnapshot.vendorId || invoiceSnapshot.relatedRecordId || '') !== id
        || invoiceSnapshot.privateFile !== true || !String(invoiceSnapshot.privateFileKey || '').trim() || typeof invoiceSnapshot.fileData === 'string'
        || amountMinor(invoiceSnapshot.amount) < amount || (invoiceSnapshot.currency && String(invoiceSnapshot.currency).toUpperCase() !== currency)) {
        throw new Error('Vendor payout invoice document snapshot is missing, untrusted or does not cover the payout.');
      }
    } else if (invoiceSnapshot != null) throw new Error('A vendor payout cannot contain an unlinked invoice document snapshot.');
    if (paidAmount > amount
      || (payout.status === 'Partially Paid' && (paidAmount <= 0 || paidAmount >= amount || paidAt))
      || (payout.status === 'Paid' && !legacyPaid && (paidAmount !== amount || !paidAt))
      || (['Draft','Pending Approval','Approved','Cancelled'].includes(payout.status) && (paidAmount !== 0 || paidAt))) {
      throw new Error('Vendor payout projection has an invalid status or payment balance.');
    }
    return {
      payoutId, payoutNumber, vendorId: id, placementId, candidateId, amountMinor: amount,
      commissionRate, legacyImported: payout.legacyImported === true, currency, dueDate,
      vendorInvoiceId: vendorInvoiceId || null,
      vendorInvoiceReference: bounded(payout.vendorInvoice, 100, 'invoice reference'),
      note: bounded(payout.note, 500, 'note'), status: payout.status, paidAmountMinor: paidAmount, paidAt,
      createdAt, createdBy, createdByName, updatedAt, updatedBy, updatedByName, version, legacyPaid,
      snapshot: payout,
    };
  });
  const payoutById = new Map(payoutRows.map((row) => [row.payoutId, row]));
  const eventRows = events.map((event) => {
    const eventId = bounded(event?.id, 100, 'event ID', true);
    const payoutId = bounded(event?.payoutId, 100, 'event payout link', true);
    const vendorId = bounded(event?.vendorId, 128, 'event vendor link', true);
    const actorId = bounded(event?.actorId, 128, 'event actor', true);
    const actorName = bounded(event?.actorName, 120, 'event actor name', true);
    const occurredAt = iso(event?.at);
    const note = bounded(event?.note, 500, 'event note');
    const action = String(event?.action || '');
    const fromStatus = event?.fromStatus || null;
    const toStatus = String(event?.toStatus || '');
    if (!payoutById.has(payoutId) || payoutById.get(payoutId).vendorId !== vendorId
      || seenEvents.has(eventId) || !occurredAt || !PAYOUT_STATUSES.has(toStatus)
      || (fromStatus && !PAYOUT_STATUSES.has(fromStatus))
      || !['created','status_changed','cancelled','payment_recorded'].includes(action)) {
      throw new Error('Vendor payout event projection is invalid.');
    }
    if ((action === 'created' && (fromStatus !== null || toStatus !== 'Draft' || event.paymentId))
      || (action === 'status_changed' && (!fromStatus || fromStatus === toStatus || event.paymentId))
      || (action === 'cancelled' && (!['Draft','Pending Approval'].includes(fromStatus) || toStatus !== 'Cancelled' || event.paymentId))
      || (action === 'payment_recorded' && (!['Approved','Partially Paid'].includes(fromStatus) || !['Partially Paid','Paid'].includes(toStatus) || !event.paymentId))) {
      throw new Error('Vendor payout event transition is invalid.');
    }
    seenEvents.add(eventId);
    return {
      eventId, payoutId, vendorId, action, fromStatus, toStatus, actorId, actorName,
      occurredAt, note, paymentId: event.paymentId || null,
    };
  });
  for (const row of payoutRows) {
    if (!eventRows.some((event) => event.payoutId === row.payoutId)) {
      throw new Error('Vendor payout event projection is incomplete.');
    }
  }
  const paymentRows = payments.map(({ vendorId, payoutId, payment }) => {
    const paymentId = bounded(payment?.id, 100, 'payment ID', true);
    const payoutKey = bounded(payoutId, 100, 'payment payout link', true);
    const payout = payoutById.get(payoutKey);
    const id = bounded(vendorId, 128, 'payment vendor link', true);
    const amount = amountMinor(payment?.amount);
    const paidDate = String(payment?.paidDate ?? '').trim();
    const recordedAt = iso(payment?.recordedAt);
    const method = String(payment?.method || '');
    const reference = bounded(payment?.transactionReference, 100, 'transaction reference');
    const actorId = bounded(payment?.actorId, 128, 'payment actor', true);
    const actorName = bounded(payment?.actorName, 120, 'payment actor name', true);
    const note = bounded(payment?.note, 500, 'payment note');
    if (!payout || payout.vendorId !== id || !dateOnly(paidDate) || !recordedAt
      || !PAYMENT_METHODS.has(method) || (method !== 'Cash' && reference.length < 2)
      || seenPayments.has(paymentId)) {
      throw new Error('Vendor payout payment projection is invalid.');
    }
    const normalizedReference = reference.toLowerCase();
    if (normalizedReference && seenReferences.has(normalizedReference)) {
      throw new Error('Vendor payout transaction reference is duplicated.');
    }
    if (normalizedReference) seenReferences.add(normalizedReference);
    seenPayments.add(paymentId);
    return {
      paymentId, payoutId: payoutKey, vendorId: id, amountMinor: amount, paidDate,
      currency: payout.currency, method, transactionReference: reference || null, note,
      actorId, actorName, recordedAt,
    };
  });
  for (const row of payoutRows) {
    const paid = paymentRows.filter((payment) => payment.payoutId === row.payoutId).reduce((sum, payment) => sum + payment.amountMinor, 0);
    if (!row.legacyPaid && paid !== row.paidAmountMinor) {
      throw new Error('Vendor payout payment rows do not reconcile to the payout balance.');
    }
  }
  return { hasChanges: payoutRows.length > 0, payoutRows, eventRows, paymentRows };
}
