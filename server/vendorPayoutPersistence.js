function iso(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function amountMinor(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
    throw new Error('Vendor payout amount must be non-negative with at most two decimal places.');
  }
  const result = Math.round(amount * 100);
  if (!Number.isSafeInteger(result)) throw new Error('Vendor payout amount exceeds the supported range.');
  return result;
}

export function toVendorPayoutPersistenceRows({ changedPayouts, events, payments }) {
  if (!Array.isArray(changedPayouts) || !Array.isArray(events) || !Array.isArray(payments)
    || (!changedPayouts.length && (events.length || payments.length))) {
    throw new Error('RecruitOS vendor payout persistence payload is invalid.');
  }
  const seen = new Set();
  const payoutRows = changedPayouts.map(({ vendorId, payout }) => {
    const payoutId = String(payout?.id ?? '').trim();
    const id = String(vendorId ?? '').trim();
    const placementId = String(payout?.placementId ?? '').trim();
    const candidateId = String(payout?.candidateId ?? '').trim();
    const currency = String(payout?.currency || 'INR').trim().toUpperCase();
    const createdAt = iso(payout?.createdAt);
    const updatedAt = iso(payout?.updatedAt);
    const paidAt = payout?.paidAt ? iso(payout.paidAt) : null;
    const dueDate = String(payout?.dueDate ?? '').trim();
    const version = Number(payout?.version);
    const commissionRate = Number(payout?.commissionRate);
    if (!payoutId || !id || !placementId || !candidateId || !/^[A-Z]{3}$/.test(currency)
      || !createdAt || !updatedAt || !/^\\d{4}-\\d{2}-\\d{2}$/.test(dueDate)
      || !Number.isFinite(commissionRate) || commissionRate <= 0 || commissionRate > 100
      || Math.abs(commissionRate * 10000 - Math.round(commissionRate * 10000)) > 0.000001
      || !Number.isSafeInteger(version) || version < 1 || seen.has(payoutId)) {
      throw new Error('Vendor payout projection contains invalid or duplicate records.');
    }
    seen.add(payoutId);
    const amount = amountMinor(payout.amount);
    const paidAmount = amountMinor(payout.paidAmount || 0);
    if (paidAmount > amount || !['Draft','Pending Approval','Approved','Partially Paid','Paid','Cancelled'].includes(payout.status)) {
      throw new Error('Vendor payout projection has an invalid status or payment balance.');
    }
    return {
      payoutId, payoutNumber: String(payout.payoutNumber ?? '').trim(), vendorId: id, placementId, candidateId,
      amountMinor: amount, commissionRate, legacyImported: payout.legacyImported === true, currency, dueDate, vendorInvoiceId: String(payout.vendorInvoiceId ?? '').trim() || null,
      vendorInvoiceReference: String(payout.vendorInvoice ?? '').trim(), note: String(payout.note ?? '').trim(),
      status: payout.status, paidAmountMinor: paidAmount, paidAt,
      createdAt, createdBy: String(payout.createdBy ?? '').trim(), createdByName: String(payout.createdByName ?? '').trim(),
      updatedAt, updatedBy: String(payout.updatedBy ?? '').trim(), updatedByName: String(payout.updatedByName ?? '').trim(),
      version, legacyPaid: payout.status === 'Paid' && !(payout.payments || []).length,
      snapshot: payout,
    };
  });
  const payoutIds = new Set(payoutRows.map((row) => row.payoutId));
  const eventRows = events.map((event) => {
    if (!payoutIds.has(String(event.payoutId)) || !String(event.id || '').trim() || !String(event.actorId || '').trim()
      || !iso(event.at) || !['created','status_changed','cancelled','payment_recorded'].includes(event.action)) {
      throw new Error('Vendor payout event projection is invalid.');
    }
    return {
      eventId: event.id, payoutId: event.payoutId, vendorId: event.vendorId, action: event.action,
      fromStatus: event.fromStatus, toStatus: event.toStatus, actorId: event.actorId, actorName: event.actorName,
      occurredAt: iso(event.at), note: event.note || '', paymentId: event.paymentId || null,
    };
  });
  const paymentRows = payments.map(({ vendorId, payoutId, payment }) => {
    if (!payoutIds.has(String(payoutId)) || !String(payment?.id || '').trim()) throw new Error('Vendor payout payment projection is invalid.');
    const amount = amountMinor(payment.amount);
    if (amount <= 0 || !iso(payment.recordedAt) || !/^\\d{4}-\\d{2}-\\d{2}$/.test(String(payment.paidDate || ''))) {
      throw new Error('Vendor payout payment projection contains invalid payment facts.');
    }
    return {
      paymentId: payment.id, payoutId, vendorId, amountMinor: amount, paidDate: payment.paidDate,
      currency: payoutRows.find((row) => row.payoutId === String(payoutId))?.currency || 'INR',
      method: payment.method, transactionReference: payment.transactionReference || null, note: payment.note || '',
      actorId: payment.actorId, actorName: payment.actorName, recordedAt: iso(payment.recordedAt),
    };
  });
  return { hasChanges: payoutRows.length > 0, payoutRows, eventRows, paymentRows };
}
