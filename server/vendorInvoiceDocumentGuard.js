const idOf = (value) => value == null ? '' : String(value).trim();
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).filter((key) => value[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
function withoutFileData(document) { const value = { ...document }; delete value.fileData; return value; }
export function vendorInvoiceDocumentPayoutReferences(documentId, workspace) {
  const id = idOf(documentId); if (!id) return [];
  const vendors = Array.isArray(workspace?.workspaceData?.Vendors) ? workspace.workspaceData.Vendors : [];
  return vendors.flatMap((vendor) => (Array.isArray(vendor?.payouts) ? vendor.payouts : [])
    .filter((payout) => idOf(payout?.vendorInvoiceId) === id)
    .map((payout) => ({ payoutId: idOf(payout.id), payoutNumber: idOf(payout.payoutNumber) || idOf(payout.id) || 'recorded payout', vendorId: idOf(vendor.id) })));
}
export function isVendorInvoiceDocumentLocked(documentId, workspace) { return vendorInvoiceDocumentPayoutReferences(documentId, workspace).length > 0; }
export function vendorInvoiceDocumentLockMessage(documentId, workspace) {
  const references = vendorInvoiceDocumentPayoutReferences(documentId, workspace);
  if (!references.length) return '';
  return `This vendor invoice is locked because payout ${[...new Set(references.map((item) => item.payoutNumber))].join(', ')} references it. Its evidence, amount and vendor link cannot be edited or deleted.`;
}
export async function validateVendorInvoiceDocumentWrite({ previousDocuments, submittedDocuments, workspace, canWrite = () => true, readPrivateFile }) {
  if (!Array.isArray(previousDocuments) || !Array.isArray(submittedDocuments) || typeof canWrite !== 'function') return { ok: false, error: 'Vendor invoice document state could not be verified.', lockedIds: new Set() };
  const vendors = Array.isArray(workspace?.workspaceData?.Vendors) ? workspace.workspaceData.Vendors : [];
  const references = new Map();
  for (const vendor of vendors) for (const payout of Array.isArray(vendor?.payouts) ? vendor.payouts : []) {
    const id = idOf(payout?.vendorInvoiceId);
    if (id) references.set(id, [...(references.get(id) || []), idOf(payout.payoutNumber) || idOf(payout.id) || 'recorded payout']);
  }
  const lockedIds = new Set();
  for (const [id, payoutNumbers] of references) {
    const previous = previousDocuments.filter((document) => idOf(document?.id) === id);
    const submitted = submittedDocuments.filter((document) => idOf(document?.id) === id);
    if (previous.length > 1 || submitted.length > 1) return { ok: false, error: `Vendor invoice ${id} has duplicate document records and must be reconciled before editing.`, lockedIds };
    if (previous.length === 0) return { ok: false, error: `Vendor invoice ${id} referenced by payout ${[...new Set(payoutNumbers)].join(', ')} is missing; restore the original invoice before changing documents.`, lockedIds };
    const existing = previous[0];
    if (!canWrite(existing)) continue;
    if (submitted.length !== 1) return { ok: false, error: vendorInvoiceDocumentLockMessage(id, workspace), lockedIds };
    const incoming = submitted[0];
    if (canonical(withoutFileData(existing)) !== canonical(withoutFileData(incoming))) return { ok: false, error: vendorInvoiceDocumentLockMessage(id, workspace), lockedIds };
    if (existing.privateFile === true) {
      if (typeof incoming.fileData === 'string') {
        if (typeof readPrivateFile !== 'function') return { ok: false, error: 'The linked vendor invoice file could not be verified.', lockedIds };
        let stored;
        try { stored = await readPrivateFile(existing); } catch { return { ok: false, error: 'The linked vendor invoice file could not be verified.', lockedIds }; }
        if (stored !== incoming.fileData) return { ok: false, error: vendorInvoiceDocumentLockMessage(id, workspace), lockedIds };
      } else if (incoming.fileData != null) return { ok: false, error: vendorInvoiceDocumentLockMessage(id, workspace), lockedIds };
    } else if (typeof existing.fileData === 'string') {
      if (incoming.fileData !== existing.fileData) return { ok: false, error: vendorInvoiceDocumentLockMessage(id, workspace), lockedIds };
    } else if (incoming.fileData != null) return { ok: false, error: vendorInvoiceDocumentLockMessage(id, workspace), lockedIds };
    lockedIds.add(id);
  }
  return { ok: true, lockedIds };
}
