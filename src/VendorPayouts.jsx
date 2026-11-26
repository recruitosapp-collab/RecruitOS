import { useMemo, useState } from 'react'

const PAYMENT_METHODS = ['Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other']
const money = (value) => Number((Number(value) || 0).toFixed(2))
const newId = () => globalThis.crypto?.randomUUID?.() || ('vpo-' + Date.now() + '-' + Math.random().toString(36).slice(2))
const today = () => {
  const date = new Date()
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
const inr = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value) || 0)
const paidTotal = (payout) => money((payout.payments || []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0))
const activePayout = (payout) => payout.status !== 'Cancelled'

function vendorForPlacement(placement, vendor) {
  if (placement.vendorId != null && String(placement.vendorId).trim()) return String(placement.vendorId) === String(vendor.id)
  return String(placement.vendor || '').trim().toLowerCase() === String(vendor.name || '').trim().toLowerCase()
}

function nextPayoutNumber(payouts) {
  const year = new Date().getFullYear()
  const prefix = 'VPO-' + year + '-'
  const numbers = payouts.map((payout) => String(payout.number || '')).filter((number) => number.startsWith(prefix))
  const sequence = numbers.reduce((max, number) => Math.max(max, Number(number.slice(prefix.length)) || 0), 0) + 1
  return prefix + String(sequence).padStart(4, '0')
}

function commissionFor(placement, vendor, payouts) {
  const prior = payouts.find((payout) => String(payout.placementId) === String(placement.id))
  if (prior && Number.isFinite(Number(prior.commissionAmountSnapshot))) return Number(prior.commissionAmountSnapshot)
  return money((Number(placement.fee) || 0) * (Number(vendor.commissionRate) || 0) / 100)
}

function invoiceAmountFor(document, payouts) {
  const prior = payouts.find((payout) => String(payout.vendorInvoiceDocumentId) === String(document.id))
  if (prior && Number.isFinite(Number(prior.vendorInvoiceAmountSnapshot))) return Number(prior.vendorInvoiceAmountSnapshot)
  return Number(document.amount) || 0
}

export default function VendorPayouts({ workspaceData, setWorkspaceData, documents = [], user = null }) {
  const vendors = workspaceData.Vendors || []
  const placements = workspaceData.Placements || []
  const payouts = workspaceData.VendorPayouts || []
  const canEdit = Boolean(user?.permissions?.canEdit)
  const canApprove = Boolean(user?.isOwner || ['owner', 'super-admin'].includes(user?.roleId))
  const [draft, setDraft] = useState({ vendorId: '', placementId: '', vendorInvoiceDocumentId: '', amount: '', dueDate: '', note: '' })
  const [paymentFor, setPaymentFor] = useState('')
  const [paymentDraft, setPaymentDraft] = useState({ amount: '', reference: '', method: 'Bank Transfer', paymentDate: today() })
  const [expandedId, setExpandedId] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const selectedVendor = vendors.find((vendor) => String(vendor.id) === String(draft.vendorId))
  const eligiblePlacements = placements.filter((placement) => placement.status === 'Joined'
    && selectedVendor && vendorForPlacement(placement, selectedVendor)
    && commissionFor(placement, selectedVendor, payouts) - payouts.filter((payout) => activePayout(payout) && String(payout.placementId) === String(placement.id)).reduce((sum, payout) => sum + Number(payout.amount || 0), 0) > 0.005)
  const vendorInvoices = documents.filter((document) => document.type === 'Invoice'
    && document.relatedRecordType === 'Vendors'
    && String(document.relatedRecordId) === String(selectedVendor?.id)
    && String(document.vendorId ?? document.relatedRecordId) === String(selectedVendor?.id)
    && String(document.reference || '').trim()
    && Number(document.amount) > 0)
  const selectedPlacement = eligiblePlacements.find((placement) => String(placement.id) === String(draft.placementId))
  const selectedInvoice = vendorInvoices.find((document) => String(document.id) === String(draft.vendorInvoiceDocumentId))
  const placementReserved = selectedPlacement ? payouts.filter((payout) => activePayout(payout) && String(payout.placementId) === String(selectedPlacement.id)).reduce((sum, payout) => sum + Number(payout.amount || 0), 0) : 0
  const invoiceReserved = selectedInvoice ? payouts.filter((payout) => activePayout(payout) && String(payout.vendorInvoiceDocumentId) === String(selectedInvoice.id)).reduce((sum, payout) => sum + Number(payout.amount || 0), 0) : 0
  const commissionRemaining = selectedPlacement && selectedVendor ? money(commissionFor(selectedPlacement, selectedVendor, payouts) - placementReserved) : 0
  const invoiceRemaining = selectedInvoice ? money(invoiceAmountFor(selectedInvoice, payouts) - invoiceReserved) : 0
  const maximumAllocation = Math.max(0, Math.min(commissionRemaining, invoiceRemaining))

  const orderedPayouts = useMemo(() => [...payouts].sort((left, right) => new Date(right.createdAt || 0) - new Date(left.createdAt || 0)), [payouts])
  const pendingApproval = payouts.filter((payout) => payout.status === 'Pending Approval').length
  const approvedBalance = money(payouts.filter((payout) => ['Approved', 'Partially Paid'].includes(payout.status)).reduce((sum, payout) => sum + Math.max(0, Number(payout.amount || 0) - paidTotal(payout)), 0))
  const totalPaid = money(payouts.reduce((sum, payout) => sum + paidTotal(payout), 0))

  const updateDraft = (field, value) => {
    setError('')
    setMessage('')
    setDraft((previous) => ({ ...previous, [field]: value }))
  }

  const createPayout = (event) => {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!canEdit) return setError('Your role has read-only access to vendor payouts.')
    const vendor = vendors.find((item) => String(item.id) === String(draft.vendorId))
    const placement = placements.find((item) => String(item.id) === String(draft.placementId))
    const document = documents.find((item) => String(item.id) === String(draft.vendorInvoiceDocumentId))
    const amount = Number(draft.amount)
    if (!vendor || !placement || placement.status !== 'Joined' || !vendorForPlacement(placement, vendor)) return setError('Select a joined placement attributed to the selected vendor.')
    if (!document || document.type !== 'Invoice' || document.relatedRecordType !== 'Vendors'
      || String(document.relatedRecordId) !== String(vendor.id) || String(document.vendorId ?? document.relatedRecordId) !== String(vendor.id)
      || !String(document.reference || '').trim() || !(Number(document.amount) > 0)) return setError('Select a valid vendor invoice uploaded against this vendor record.')
    if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) return setError('Enter a positive payout amount with no more than two decimal places.')
    if (amount > maximumAllocation + 0.005) return setError('Payout amount exceeds the remaining earned commission or vendor invoice balance.')
    if (draft.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(draft.dueDate)) return setError('Enter a valid payout due date.')
    if (String(draft.note || '').length > 500) return setError('Payout notes must be 500 characters or fewer.')
    const payout = {
      id: newId(),
      number: nextPayoutNumber(payouts),
      vendorId: vendor.id,
      placementId: placement.id,
      vendorInvoiceDocumentId: document.id,
      amount: money(amount),
      dueDate: draft.dueDate,
      note: String(draft.note || '').trim(),
      status: 'Draft',
    }
    setWorkspaceData((previous) => ({ ...previous, VendorPayouts: [payout, ...(previous.VendorPayouts || [])] }))
    setDraft({ vendorId: '', placementId: '', vendorInvoiceDocumentId: '', amount: '', dueDate: '', note: '' })
    setMessage('Payout draft added. The server will stamp its audit trail and recheck commission and invoice balances during workspace sync.')
  }

  const changeStatus = (payout, status) => {
    setError('')
    setMessage('')
    if (['Approved', 'Cancelled'].includes(status) && !canApprove) return setError('Only the workspace owner or super admin can approve or cancel a payout.')
    setWorkspaceData((previous) => ({
      ...previous,
      VendorPayouts: (previous.VendorPayouts || []).map((item) => String(item.id) === String(payout.id) ? { ...item, status } : item),
    }))
    setMessage('Payout status change queued for server validation.')
  }

  const openPayment = (payout) => {
    const balance = money(Number(payout.amount || 0) - paidTotal(payout))
    setPaymentFor(String(payout.id))
    setPaymentDraft({ amount: String(balance), reference: '', method: 'Bank Transfer', paymentDate: today() })
    setError('')
    setMessage('')
  }

  const recordPayment = (event, payout) => {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!canApprove) return setError('Only the workspace owner or super admin can record vendor payments.')
    if (!['Approved', 'Partially Paid'].includes(payout.status)) return setError('Approve the payout before recording a payment.')
    const amount = Number(paymentDraft.amount)
    const balance = money(Number(payout.amount || 0) - paidTotal(payout))
    if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001 || amount > balance + 0.005) {
      return setError('Payment must be positive, have no more than two decimal places and not exceed the payout balance.')
    }
    if (!String(paymentDraft.reference || '').trim() || String(paymentDraft.reference).trim().length > 100) return setError('Enter a unique payment reference of 100 characters or fewer.')
    if (!PAYMENT_METHODS.includes(paymentDraft.method)) return setError('Choose a valid payment method.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDraft.paymentDate)) return setError('Enter a valid payment date.')
    const payment = { id: newId(), amount: money(amount), reference: paymentDraft.reference.trim(), method: paymentDraft.method, paymentDate: paymentDraft.paymentDate }
    const nextPaid = money(paidTotal(payout) + amount)
    const nextStatus = nextPaid >= Number(payout.amount) - 0.005 ? 'Paid' : 'Partially Paid'
    setWorkspaceData((previous) => ({
      ...previous,
      VendorPayouts: (previous.VendorPayouts || []).map((item) => String(item.id) === String(payout.id)
        ? { ...item, payments: [...(item.payments || []), payment], status: nextStatus }
        : item),
    }))
    setPaymentFor('')
    setMessage('Payment entry queued. The server will attribute the actor and timestamp and reconcile the remaining balance.')
  }

  return <section className="panel workspace-register vendor-payouts-panel">
    <div className="workspace-module-heading">
      <div><h2>Vendor payout ledger</h2><p>Allocate joined-placement commission against uploaded vendor invoices. Payments are append-only and owner-approved.</p></div>
      <strong>{payouts.length} payout records</strong>
    </div>
    <div className="workspace-module-summary">
      <div className="workspace-module-stat panel"><span>Awaiting approval</span><strong>{pendingApproval}</strong><small>Drafts submitted for review</small></div>
      <div className="workspace-module-stat panel"><span>Approved balance</span><strong>{inr(approvedBalance)}</strong><small>Outstanding approved payouts</small></div>
      <div className="workspace-module-stat panel"><span>Total paid</span><strong>{inr(totalPaid)}</strong><small>Recorded vendor remittances</small></div>
    </div>
    {canEdit && <form className="crm-form-grid vendor-payout-form" onSubmit={createPayout}>
      <label>Vendor<select required value={draft.vendorId} onChange={(event) => setDraft({ vendorId: event.target.value, placementId: '', vendorInvoiceDocumentId: '', amount: '', dueDate: '', note: '' })}><option value="">Select vendor</option>{vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</select></label>
      <label>Joined placement<select required value={draft.placementId} onChange={(event) => { setDraft((previous) => ({ ...previous, placementId: event.target.value, amount: '' })); setError('') }}><option value="">Select placement</option>{eligiblePlacements.map((placement) => <option key={placement.id} value={placement.id}>{placement.candidate} · {placement.role} · {inr(placement.fee)}</option>)}</select></label>
      <label className="form-wide">Vendor invoice document<select required value={draft.vendorInvoiceDocumentId} onChange={(event) => { setDraft((previous) => ({ ...previous, vendorInvoiceDocumentId: event.target.value, amount: '' })); setError('') }}><option value="">Select uploaded vendor invoice</option>{vendorInvoices.map((document) => <option key={document.id} value={document.id}>{document.reference} · {inr(document.amount)} · {document.title || document.fileName}</option>)}</select>{selectedVendor && !vendorInvoices.length && <small>Upload an Invoice from this vendor's row using the Vendor Invoice action before creating a payout.</small>}</label>
      <label>Payout allocation (₹)<input required type="number" min="0.01" step="0.01" max={maximumAllocation || undefined} value={draft.amount} onChange={(event) => updateDraft('amount', event.target.value)} placeholder={maximumAllocation > 0 ? String(maximumAllocation) : 'Select placement and invoice'} /></label>
      <label>Due date<input type="date" value={draft.dueDate} onChange={(event) => updateDraft('dueDate', event.target.value)} /></label>
      <label className="form-wide">Internal note<textarea rows="2" maxLength="500" value={draft.note} onChange={(event) => updateDraft('note', event.target.value)} placeholder="Optional payout context" /></label>
      {selectedPlacement && selectedInvoice && <p className="form-wide" role="status">Available commission: {inr(commissionRemaining)} · Vendor invoice balance: {inr(invoiceRemaining)} · Maximum allocation: {inr(maximumAllocation)}</p>}
      <div className="crm-form-actions form-wide"><button className="primary-button" disabled={!maximumAllocation || !draft.amount}>Create payout draft</button></div>
    </form>}
    {error && <p role="alert" className="document-error">{error}</p>}
    {message && <p role="status" className="document-success">{message}</p>}
    <div className="table-wrap">
      <table className="workspace-register-table">
        <thead><tr><th>PAYOUT</th><th>VENDOR / PLACEMENT</th><th>VENDOR INVOICE</th><th>PAYABLE</th><th>PAID</th><th>BALANCE</th><th>STATUS</th><th>ACTIONS</th></tr></thead>
        <tbody>{orderedPayouts.map((payout) => {
          const vendor = vendors.find((item) => String(item.id) === String(payout.vendorId))
          const placement = placements.find((item) => String(item.id) === String(payout.placementId))
          const document = documents.find((item) => String(item.id) === String(payout.vendorInvoiceDocumentId))
          const paid = paidTotal(payout)
          const balance = money(Number(payout.amount || 0) - paid)
          const expanded = expandedId === String(payout.id)
          return <tr key={payout.id}>
            <td><strong>{payout.number}</strong><small>{payout.dueDate ? 'Due ' + payout.dueDate : 'No due date'}</small></td>
            <td><strong>{payout.vendorNameSnapshot || vendor?.name || 'Vendor'}</strong><small>{payout.candidateNameSnapshot || placement?.candidate || 'Candidate'} · {placement?.role || 'Placement'}</small></td>
            <td><strong>{payout.vendorInvoiceReferenceSnapshot || document?.reference || 'Invoice'}</strong><small>{payout.vendorInvoiceTitleSnapshot || document?.title || document?.fileName || 'Linked vendor invoice'}</small></td>
            <td>{inr(payout.amount)}</td>
            <td>{inr(paid)}</td>
            <td>{inr(balance)}</td>
            <td><span className={'status ' + (payout.status === 'Paid' ? 'status-active' : payout.status === 'Cancelled' ? 'status-filled' : 'status-hold')}>{payout.status}</span></td>
            <td><div className="register-row-actions">
              {payout.status === 'Draft' && canEdit && <button className="text-button" onClick={() => changeStatus(payout, 'Pending Approval')}>Submit</button>}
              {payout.status === 'Pending Approval' && canApprove && <><button className="text-button" onClick={() => changeStatus(payout, 'Approved')}>Approve</button><button className="text-button" onClick={() => changeStatus(payout, 'Cancelled')}>Cancel</button></>}
              {['Approved', 'Partially Paid'].includes(payout.status) && canApprove && balance > 0 && <button className="text-button" onClick={() => openPayment(payout)}>Record payment</button>}
              <button className="text-button" aria-expanded={expanded} onClick={() => setExpandedId(expanded ? '' : String(payout.id))}>{expanded ? 'Hide' : 'History'}</button>
            </div>
              {paymentFor === String(payout.id) && <form className="vendor-payout-payment-form" onSubmit={(event) => recordPayment(event, payout)}>
                <label>Payment amount (₹)<input required type="number" min="0.01" step="0.01" max={balance} value={paymentDraft.amount} onChange={(event) => setPaymentDraft((previous) => ({ ...previous, amount: event.target.value }))} /></label>
                <label>Payment reference<input required maxLength="100" value={paymentDraft.reference} onChange={(event) => setPaymentDraft((previous) => ({ ...previous, reference: event.target.value }))} /></label>
                <label>Method<select value={paymentDraft.method} onChange={(event) => setPaymentDraft((previous) => ({ ...previous, method: event.target.value }))}>{PAYMENT_METHODS.map((method) => <option key={method}>{method}</option>)}</select></label>
                <label>Payment date<input required type="date" value={paymentDraft.paymentDate} onChange={(event) => setPaymentDraft((previous) => ({ ...previous, paymentDate: event.target.value }))} /></label>
                <div><button className="primary-button">Add payment</button><button type="button" className="secondary-button" onClick={() => setPaymentFor('')}>Cancel</button></div>
              </form>}
              {expanded && <div className="vendor-payout-history">
                <strong>Payment history</strong>
                {(payout.payments || []).map((payment) => <small key={payment.id}>{payment.paymentDate} · {payment.method} · {payment.reference} · {inr(payment.amount)}{payment.recordedBy ? ' · Recorded by ' + payment.recordedBy : ''}</small>)}
                {!(payout.payments || []).length && <small>No payments recorded.</small>}
                <strong>Status history</strong>
                {(payout.history || []).map((entry, index) => <small key={entry.id || index}>{entry.status} · {entry.at ? new Date(entry.at).toLocaleString('en-IN') : ''} · {entry.by || 'System'}</small>)}
                {!(payout.history || []).length && <small>Server audit history will appear after the workspace save is confirmed and reloaded.</small>}
              </div>}
            </td>
          </tr>
        })}</tbody>
      </table>
      {!orderedPayouts.length && <div className="crm-empty"><strong>No vendor payouts recorded</strong><span>Upload a vendor invoice, select a joined placement and create a payout draft.</span></div>}
    </div>
    <small className="vendor-payout-sync-note">All allocations, status changes and payments are revalidated by the workspace API. A failed workspace save is shown in the global workspace sync indicator.</small>
  </section>
}
