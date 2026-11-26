const PAYOUT_STATUSES = new Set(['Draft', 'Pending Approval', 'Approved', 'Partially Paid', 'Paid', 'Cancelled']);
const PAYMENT_METHODS = new Set(['Bank Transfer', 'NEFT', 'RTGS', 'IMPS', 'UPI', 'Cheque', 'Cash', 'Other']);
const same = (left, right) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
const idOf = (value) => value == null ? '' : String(value).trim();
const clean = (value, max, label) => {
  const result = String(value ?? '').trim();
  if (result.length > max) throw new Error(`${label} exceeds its allowed length.`);
  return result;
};

function dateOnly(value, label, optional = false) {
  if (optional && (value == null || value === '')) return '';
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${label} must be a valid calendar date.`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error(`${label} must be a valid calendar date.`);
  return value;
}

function minor(value, label, { allowZero = false } = {}) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || (!allowZero && amount === 0)
    || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
    throw new Error(`${label} must be ${allowZero ? 'a non-negative' : 'a positive'} amount with at most two decimal places.`);
  }
  const result = Math.round(amount * 100);
  if (!Number.isSafeInteger(result)) throw new Error(`${label} exceeds the supported amount.`);
  return result;
}

function actorDetails(actor) {
  const id = idOf(actor?.id);
  const name = clean(actor?.name, 120, 'Actor name');
  if (!id || !name) throw new Error('An authenticated actor is required for vendor payout changes.');
  return { id, name, isOwner: actor?.isOwner === true };
}

function eventFactory(idFactory, actor, at, payoutId, vendorId, action, fromStatus, toStatus, note = '', paymentId = null) {
  const id = idOf(idFactory?.());
  if (!id) throw new Error('A secure vendor payout event ID generator is required.');
  return { id, payoutId, vendorId, action, fromStatus: fromStatus || null, toStatus, actorId: actor.id, actorName: actor.name, at, note, paymentId };
}

function paymentFacts(payment) {
  return {
    amount: Number(payment?.amount),
    paidDate: idOf(payment?.paidDate),
    method: idOf(payment?.method),
    transactionReference: idOf(payment?.transactionReference),
    note: idOf(payment?.note),
  };
}

function vendorInvoiceDocumentSnapshot(document) { if (!document || typeof document !== 'object' || Array.isArray(document)) return null; const snapshot = { ...document }; delete snapshot.fileData; return snapshot; }
function payoutFacts(payout) {
  return { placementId: idOf(payout?.placementId), amountMinor: minor(payout?.amount, 'Vendor payout amount'), currency: idOf(payout?.currency || 'INR').toUpperCase(),
    dueDate: idOf(payout?.dueDate), vendorInvoiceId: idOf(payout?.vendorInvoiceId), vendorInvoice: idOf(payout?.vendorInvoice),
    vendorInvoiceDocumentSnapshot: payout?.vendorInvoiceDocumentSnapshot ?? null, note: idOf(payout?.note) };
}

function fail(error) {
  return { ok: false, status: 400, error };
}

/**
 * Applies server-owned vendor payout and partial-payment transitions to a workspace snapshot.
 * The caller must persist the returned workspace and projections atomically in cloud mode.
 */
export function applyVendorPayoutLifecycle(workspace, previousWorkspace, actorInput, {
  at = new Date().toISOString(),
  today = at.slice(0, 10),
  idFactory,
  documents = [],
} = {}) {
  try {
    if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace)) throw new Error('Workspace data is invalid.');
    if (!Array.isArray(documents)) throw new Error('Vendor invoice document context is invalid.');
    const actor = actorDetails(actorInput);
    const instant = new Date(at);
    if (!Number.isFinite(instant.getTime()) || instant.toISOString() !== at) throw new Error('Vendor payout timestamp is invalid.');
    if (typeof idFactory !== 'function') throw new Error('A secure vendor payout ID generator is required.');
    const agencyToday = dateOnly(today, 'Agency current date');
    const data = workspace.workspaceData || {};
    const oldData = previousWorkspace?.workspaceData || {};
    const vendors = Array.isArray(data.Vendors) ? data.Vendors : [];
    const oldVendors = Array.isArray(oldData.Vendors) ? oldData.Vendors : [];
    for (const vendor of vendors) {
      const previousVendor = oldVendors.find((item) => idOf(item.id) === idOf(vendor.id));
      const nextRate = Number(vendor.commissionRate) || 0;
      const previousRate = Number(previousVendor?.commissionRate) || 0;
      if ((!previousVendor && nextRate > 0) || (previousVendor && nextRate !== previousRate)) {
        if (!actor.isOwner) throw new Error('Only the agency owner can create or change vendor commission terms.');
        if (previousVendor && (Array.isArray(previousVendor.payouts) ? previousVendor.payouts : []).length) throw new Error('Vendor commission terms are locked after payout history exists; create a versioned agreement before renegotiating.');
      }
    }
    const placements = Array.isArray(data.Placements) ? data.Placements : [];
    const oldPlacements = Array.isArray(oldData.Placements) ? oldData.Placements : [];
    const allOldPayouts = oldVendors.flatMap((vendor) => (Array.isArray(vendor.payouts) ? vendor.payouts : []).map((payout) => ({ vendorId: idOf(vendor.id), payout })));
    const allNewPayouts = vendors.flatMap((vendor) => (Array.isArray(vendor.payouts) ? vendor.payouts : []).map((payout) => ({ vendorId: idOf(vendor.id), payout })));
    for (const { vendorId, payout } of allOldPayouts) {
      const placementId = idOf(payout.placementId);
      const oldPlacement = oldPlacements.find((item) => idOf(item.id) === placementId);
      const currentMatches = placements.filter((item) => idOf(item.id) === placementId);
      if (currentMatches.length !== 1) throw new Error('A placement with vendor payout history cannot be deleted or duplicated.');
      const currentPlacement = currentMatches[0];
      if (idOf(currentPlacement.status) !== 'Joined' || idOf(currentPlacement.vendorId) !== vendorId
        || (payout.candidateId && idOf(currentPlacement.candidateId) !== idOf(payout.candidateId))) {
        throw new Error('A placement with vendor payout history cannot be unjoined or reassigned.');
      }
      if (oldPlacement && (idOf(oldPlacement.candidateId) !== idOf(currentPlacement.candidateId)
        || idOf(oldPlacement.clientRecordId) !== idOf(currentPlacement.clientRecordId)
        || idOf(oldPlacement.currency || 'INR').toUpperCase() !== idOf(currentPlacement.currency || 'INR').toUpperCase()
        || (oldPlacement.fee == null ? null : minor(oldPlacement.fee, 'Previous placement fee')) !== (currentPlacement.fee == null ? null : minor(currentPlacement.fee, 'Current placement fee')))) {
        throw new Error('Candidate, client, currency and fee attribution are locked while vendor payout history exists.');
      }
    }
    const committedByPlacement = new Map();
    const committedByInvoice = new Map();
    for (const { vendorId, payout } of allOldPayouts) {
      if (idOf(payout.status) === 'Cancelled') continue;
      const amount = minor(payout.amount, 'Existing vendor payout amount');
      const placementKey = `${vendorId}:${idOf(payout.placementId)}`;
      committedByPlacement.set(placementKey, (committedByPlacement.get(placementKey) || 0) + amount);
      const invoiceId = idOf(payout.vendorInvoiceId);
      if (invoiceId) {
        const invoiceKey = `${vendorId}:${invoiceId}`;
        committedByInvoice.set(invoiceKey, (committedByInvoice.get(invoiceKey) || 0) + amount);
      }
    }
    const oldIds = new Set();
    const referenceNumbers = new Set(allOldPayouts.map(({ payout }) => idOf(payout.payoutNumber).toLowerCase()).filter(Boolean));
    const transactionReferences = new Set();
    for (const { payout } of allOldPayouts) {
      for (const payment of Array.isArray(payout.payments) ? payout.payments : []) {
        const ref = idOf(payment.transactionReference).toLowerCase();
        if (ref) transactionReferences.add(ref);
      }
    }
    for (const { payout } of allOldPayouts) {
      const id = idOf(payout.id);
      if (!id || oldIds.has(id)) throw new Error('Existing vendor payout IDs are missing or duplicated.');
      oldIds.add(id);
    }
    const incomingIds = new Set();
    for (const { payout } of allNewPayouts) {
      const id = idOf(payout.id);
      if (id && incomingIds.has(id)) throw new Error('Vendor payout IDs must be unique.');
      if (id) incomingIds.add(id);
    }

    const changedPayouts = [];
    const events = [];
    const paymentRows = [];
    const nextVendors = vendors.map((vendor) => {
      const vendorId = idOf(vendor.id);
      if (!vendorId) throw new Error('Every vendor payout must belong to a saved vendor record.');
      const oldVendor = oldVendors.find((item) => idOf(item.id) === vendorId);
      const previousPayouts = Array.isArray(oldVendor?.payouts) ? oldVendor.payouts : [];
      const incomingPayouts = Array.isArray(vendor.payouts) ? vendor.payouts : previousPayouts;
      const previousById = new Map(previousPayouts.map((item) => [idOf(item.id), item]));
      const nextIds = new Set();
      const nextPayouts = incomingPayouts.map((incoming) => {
        const incomingId = idOf(incoming?.id);
        const previous = previousById.get(incomingId);
        if (previous) {
          if (nextIds.has(incomingId)) throw new Error('Vendor payout IDs must be unique.');
          nextIds.add(incomingId);
          const facts = payoutFacts(incoming);
          const oldFacts = payoutFacts(previous);
          if (!same(facts, oldFacts)) throw new Error('Vendor payout amount, placement, invoice reference and commercial terms are immutable.');
          const oldStatus = idOf(previous.status);
          if (!PAYOUT_STATUSES.has(oldStatus)) throw new Error('An existing vendor payout has an unsupported status.');
          const requestedStatus = idOf(incoming.status || oldStatus);
          if (!PAYOUT_STATUSES.has(requestedStatus)) throw new Error('Vendor payout status is invalid.');
          const oldPayments = Array.isArray(previous.payments) ? previous.payments : [];
          if (oldStatus === 'Partially Paid' && oldPayments.length === 0) throw new Error('This legacy partial payout has no payment evidence; reconcile its historic balance before recording another payment.');
          if (oldPayments.length && !['Partially Paid', 'Paid'].includes(oldStatus)) throw new Error('Vendor payment evidence conflicts with the payout status.');
          const submittedPayments = Array.isArray(incoming.payments) ? incoming.payments : oldPayments;
          const oldPaymentsById = new Map(oldPayments.map((item) => [idOf(item.id), item]));
          const submittedOldIds = new Set();
          const newPaymentInputs = [];
          for (const submitted of submittedPayments) {
            const submittedId = idOf(submitted?.id);
            const oldPayment = oldPaymentsById.get(submittedId);
            if (oldPayment) {
              submittedOldIds.add(submittedId);
              if (!same(paymentFacts(submitted), paymentFacts(oldPayment))) throw new Error('Recorded vendor payments are immutable and append-only.');
            } else {
              newPaymentInputs.push(submitted);
            }
          }
          if (submittedOldIds.size !== oldPayments.length) throw new Error('Existing vendor payment history cannot be removed.');
          if (newPaymentInputs.length > 1) throw new Error('Record one vendor payment per request so each settlement event has an exact balance transition.');
          let status = oldStatus;
          const newEvents = [];
          const newPayments = [];
          if (requestedStatus !== oldStatus) {
            const allowed = (oldStatus === 'Draft' && requestedStatus === 'Pending Approval')
              || (oldStatus === 'Pending Approval' && requestedStatus === 'Approved' && actor.isOwner)
              || (['Draft', 'Pending Approval'].includes(oldStatus) && requestedStatus === 'Cancelled' && actor.isOwner && oldPayments.length === 0);
            if (!allowed) throw new Error('Vendor payout status transition is not permitted. Approval, payment and cancellation require the agency owner.');
            status = requestedStatus;
            if (requestedStatus === 'Cancelled') {
              const placementKey = `${vendorId}:${idOf(previous.placementId)}`;
              committedByPlacement.set(placementKey, Math.max(0, (committedByPlacement.get(placementKey) || 0) - facts.amountMinor));
              const invoiceId = idOf(previous.vendorInvoiceId);
              if (invoiceId) {
                const invoiceKey = `${vendorId}:${invoiceId}`;
                committedByInvoice.set(invoiceKey, Math.max(0, (committedByInvoice.get(invoiceKey) || 0) - facts.amountMinor));
              }
            }
            const action = requestedStatus === 'Cancelled' ? 'cancelled' : 'status_changed';
            newEvents.push(eventFactory(idFactory, actor, at, incomingId, vendorId, action, oldStatus, status, requestedStatus === 'Cancelled' ? 'Payout cancelled before payment.' : ''));
          }
          const payoutMinor = facts.amountMinor;
          let paidSoFar = oldPayments.reduce((sum, item) => sum + minor(item.amount, 'Vendor payment amount'), 0);
          if (newPaymentInputs.length) {
            if (!actor.isOwner) throw new Error('Only the agency owner can record vendor payout payments.');
            if (!['Approved', 'Partially Paid'].includes(oldStatus) || requestedStatus !== oldStatus) {
              throw new Error('Vendor payout payments can be recorded only against an approved, unpaid balance.');
            }
            for (const input of newPaymentInputs) {
              const amountMinor = minor(input?.amount, 'Vendor payment amount');
              const paidDate = dateOnly(input?.paidDate, 'Payment date');
              if (paidDate > agencyToday) throw new Error('Vendor payment date cannot be in the future.');
              const method = idOf(input?.method);
              if (!PAYMENT_METHODS.has(method)) throw new Error('Select a supported vendor payment method.');
              const transactionReference = clean(input?.transactionReference, 100, 'Transaction reference');
              if (method !== 'Cash' && transactionReference.length < 2) throw new Error('A transaction reference is required for non-cash vendor payments.');
              const normalizedReference = transactionReference.toLowerCase();
              if (normalizedReference && transactionReferences.has(normalizedReference)) throw new Error('This vendor payment transaction reference has already been used.');
              if (normalizedReference) transactionReferences.add(normalizedReference);
              const note = clean(input?.note, 500, 'Payment note');
              const paymentId = idOf(idFactory());
              if (!paymentId) throw new Error('A secure vendor payment ID generator is required.');
              const payment = {
                id: paymentId,
                amount: amountMinor / 100,
                paidDate,
                method,
                transactionReference,
                note,
                actorId: actor.id,
                actorName: actor.name,
                recordedAt: at,
              };
              const nextPaid = paidSoFar + amountMinor;
              if (nextPaid > payoutMinor) throw new Error('Vendor payments cannot exceed the approved net payable amount.');
              const nextStatus = nextPaid === payoutMinor ? 'Paid' : 'Partially Paid';
              newPayments.push(payment);
              paymentRows.push({ vendorId, payoutId: incomingId, payment });
              newEvents.push(eventFactory(idFactory, actor, at, incomingId, vendorId, 'payment_recorded', status, nextStatus, note, paymentId));
              status = nextStatus;
              paidSoFar = nextPaid;
            }
          }
          const paidMinor = [...oldPayments, ...newPayments].reduce((sum, item) => sum + minor(item.amount, 'Vendor payment amount'), 0);
          if (paidMinor > payoutMinor) throw new Error('Vendor payments cannot exceed the approved net payable amount.');
          if (oldStatus === 'Paid' && oldPayments.length === 0) {
            if (newPayments.length || requestedStatus !== oldStatus) throw new Error('Legacy paid vendor payouts are preserved and cannot be rewritten.');
            status = 'Paid';
          } else if (newPayments.length) {
            status = paidMinor === payoutMinor ? 'Paid' : 'Partially Paid';
          }
          if (requestedStatus === 'Paid' || requestedStatus === 'Partially Paid') {
            if (!newPayments.length) throw new Error('Vendor payout settlement status is derived from recorded payments; record a payment instead.');
          }
          if (requestedStatus === 'Cancelled' && oldPayments.length) throw new Error('A vendor payout with payments cannot be cancelled.');
          const changed = newEvents.length > 0;
          if (!changed) return previous;
          const history = [...(Array.isArray(previous.history) ? previous.history : [])];
          for (const event of newEvents) history.push({ id: event.id, action: event.action, status, at, by: actor.name, actorId: actor.id, note: event.note || '' });
          const paidAt = status === 'Paid' ? (oldStatus === 'Paid' ? previous.paidAt || at : at) : '';
          let invoiceSnapshot = previous.vendorInvoiceDocumentSnapshot || null;
          if (previous.vendorInvoiceId && !invoiceSnapshot) {
            const linkedInvoice = documents.find((doc) => idOf(doc.id) === idOf(previous.vendorInvoiceId));
            if (!linkedInvoice || linkedInvoice.type !== 'Invoice' || linkedInvoice.relatedRecordType !== 'Vendors'
              || idOf(linkedInvoice.vendorId || linkedInvoice.relatedRecordId) !== vendorId || linkedInvoice.privateFile !== true || !idOf(linkedInvoice.privateFileKey)) {
              throw new Error('The legacy vendor invoice cannot be safely locked; verify its private file and vendor ownership before changing this payout.');
            }
            invoiceSnapshot = vendorInvoiceDocumentSnapshot(linkedInvoice);
          }
          if (invoiceSnapshot && (idOf(invoiceSnapshot.id) !== idOf(previous.vendorInvoiceId) || invoiceSnapshot.type !== 'Invoice'
            || invoiceSnapshot.relatedRecordType !== 'Vendors' || idOf(invoiceSnapshot.vendorId || invoiceSnapshot.relatedRecordId) !== vendorId)) {
            throw new Error('The existing vendor invoice evidence snapshot is invalid.');
          }
          for (const payment of oldPayments) {
            if (!paymentRows.some((row) => row.payoutId === incomingId && row.payment?.id === payment.id)) {
              paymentRows.push({ vendorId, payoutId: incomingId, payment });
            }
          }
          const next = {
            ...previous,
            vendorInvoiceDocumentSnapshot: invoiceSnapshot,
            createdAt: previous.createdAt || at,
            createdBy: previous.createdBy || actor.id,
            createdByName: previous.createdByName || actor.name,
            commissionRate: Number(previous.commissionRate) > 0 ? Number(previous.commissionRate) : Math.round(Number(vendor.commissionRate) * 10000) / 10000,
            legacyImported: previous.legacyImported === true || !previous.createdBy,
            status,
            payments: [...oldPayments, ...newPayments],
            paidAmount: paidMinor / 100,
            paidAt,
            history,
            updatedAt: at,
            updatedBy: actor.id,
            updatedByName: actor.name,
            version: Math.max(1, Number(previous.version) || 1) + 1,
          };
          changedPayouts.push({ vendorId, payout: next });
          events.push(...newEvents);
          return next;
        }

        if (incomingId && oldIds.has(incomingId)) throw new Error('A vendor payout cannot be moved to another vendor.');
        const placementId = idOf(incoming?.placementId);
        const placementMatches = placements.filter((item) => idOf(item.id) === placementId);
        if (placementMatches.length !== 1) throw new Error('A vendor payout must reference one placement in this workspace.');
        const placement = placementMatches[0];
        if (idOf(placement.status) !== 'Joined' || idOf(placement.vendorId) !== vendorId) throw new Error('Vendor payouts require a Joined placement attributed to this vendor.');
        if (String(vendor.status || '').toLowerCase() !== 'active') throw new Error('Only active vendors can receive new payouts.');
        const rawCommissionRate = Number(vendor.commissionRate);
        const commissionRate = Math.round(rawCommissionRate * 10000) / 10000;
        if (!Number.isFinite(rawCommissionRate) || commissionRate <= 0 || commissionRate > 100
          || Math.abs(rawCommissionRate - commissionRate) > 0.0000001) throw new Error('A valid vendor commission rate with at most four decimal places is required before creating a payout.');
        const feeMinor = minor(placement.fee, 'Placement fee');
        const amountMinor = minor(incoming.amount, 'Vendor payout amount');
        const commissionCap = Math.floor((feeMinor * commissionRate) / 100);
        const placementKey = `${vendorId}:${placementId}`;
        const alreadyCommitted = committedByPlacement.get(placementKey) || 0;
        if (alreadyCommitted + amountMinor > commissionCap) throw new Error('Vendor payout exceeds the remaining commission allowed by the vendor agreement.');
        const dueDate = dateOnly(incoming.dueDate, 'Vendor payout due date');
        if (dueDate < agencyToday) throw new Error('A new vendor payout due date cannot be in the past.');
        const currency = idOf(placement.currency || 'INR').toUpperCase();
        if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Placement currency is invalid.');
        const vendorInvoiceId = idOf(incoming.vendorInvoiceId);
        const manualInvoice = clean(incoming.vendorInvoice, 100, 'Vendor invoice reference');
        let invoice = null;
        if (vendorInvoiceId) {
          invoice = documents.find((doc) => idOf(doc.id) === vendorInvoiceId);
          const invoiceOwnerId = idOf(invoice?.vendorId || invoice?.relatedRecordId);
          if (!invoice || invoice.type !== 'Invoice' || invoice.relatedRecordType !== 'Vendors' || invoiceOwnerId !== vendorId) {
            throw new Error('The linked vendor invoice does not belong to this vendor.');
          }
          if (invoice.currency && idOf(invoice.currency).toUpperCase() !== currency) throw new Error('Vendor invoice currency must match the joined placement currency.');
          if (invoice.privateFile !== true || !idOf(invoice.privateFileKey)) throw new Error('The linked vendor invoice must be stored in private document storage before a payout can reference it.');
          if (Number(invoice.amount) <= 0) throw new Error('A linked vendor invoice must have a positive gross amount.');
          {
            const invoiceMinor = minor(invoice.amount, 'Vendor invoice amount');
            const invoiceKey = `${vendorId}:${vendorInvoiceId}`;
            const reconciled = committedByInvoice.get(invoiceKey) || 0;
            if (reconciled + amountMinor > invoiceMinor) throw new Error('Vendor payouts cannot exceed the linked vendor invoice amount.');
            committedByInvoice.set(invoiceKey, reconciled + amountMinor);
          }
        } else if (manualInvoice.length < 2) {
          throw new Error('Link a vendor invoice or enter a valid manual invoice reference.');
        }
        const note = clean(incoming.note, 500, 'Vendor payout note');
        if (note.length < 3) throw new Error('A short explanation is required for a vendor payout.');
        const payoutId = idOf(idFactory());
        if (!payoutId || oldIds.has(payoutId)) throw new Error('A secure unique vendor payout ID could not be generated.');
        const payoutNumber = `VPO-${agencyToday.slice(0, 4)}-${payoutId.replace(/[^a-z0-9]/gi, '').slice(0, 10).toUpperCase()}`;
        if (referenceNumbers.has(payoutNumber.toLowerCase())) throw new Error('A duplicate vendor payout number was generated.');
        referenceNumbers.add(payoutNumber.toLowerCase());
        committedByPlacement.set(placementKey, alreadyCommitted + amountMinor);
        const event = eventFactory(idFactory, actor, at, payoutId, vendorId, 'created', null, 'Draft', note);
        const payout = {
          id: payoutId, payoutNumber, vendorId, vendorName: clean(vendor.name, 200, 'Vendor name'),
          placementId, candidateId: idOf(placement.candidateId), candidate: clean(placement.candidate, 200, 'Candidate name'),
          client: clean(placement.client, 200, 'Client name'), role: clean(placement.role, 200, 'Placement role'),
          amount: amountMinor / 100, currency, dueDate, vendorInvoiceId: invoice?.id || null,
          vendorInvoice: invoice?.reference || invoice?.title || manualInvoice,
          vendorInvoiceDocumentSnapshot: invoice ? vendorInvoiceDocumentSnapshot(invoice) : null,
          note, status: 'Draft',
          createdAt: at, createdBy: actor.id, createdByName: actor.name, commissionRate, legacyImported: false, updatedAt: at,
          updatedBy: actor.id, updatedByName: actor.name, paidAmount: 0, paidAt: '', version: 1,
          payments: [], history: [{ id: event.id, action: 'created', status: 'Draft', at, by: actor.name, actorId: actor.id, note }],
        };
        changedPayouts.push({ vendorId, payout });
        events.push(event);
        return payout;
      });
      const missing = previousPayouts.filter((payout) => !nextIds.has(idOf(payout.id)));
      if (missing.length) throw new Error('Vendor payout records cannot be deleted.');
      return { ...vendor, payouts: nextPayouts };
    });

    for (const oldVendor of oldVendors) {
      const oldPayouts = Array.isArray(oldVendor.payouts) ? oldVendor.payouts : [];
      if (oldPayouts.length && !nextVendors.some((vendor) => idOf(vendor.id) === idOf(oldVendor.id))) {
        throw new Error('A vendor with payout history cannot be deleted or re-keyed.');
      }
    }
    if (!changedPayouts.length) return { ok: true, workspace, hasChanges: false, changedPayouts: [], events: [], payments: [] };
    const nextWorkspace = { ...workspace, workspaceData: { ...data, Vendors: nextVendors } };
    return { ok: true, workspace: nextWorkspace, hasChanges: true, changedPayouts, events, payments: paymentRows };
  } catch (error) {
    return fail(error?.message || 'Vendor payout validation failed.');
  }
}
