import { useMemo, useState } from 'react'
import { InlineDocumentActions } from './Documents'

const currentTimestamp = () => new Date().toISOString()
const roundMoney = (value) => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100
const payoutTaxTotals = (payout) => {
  const base = Number(payout?.amount) || 0
  const gstAmount = roundMoney(base * (Number(payout?.gstRate) || 0) / 100)
  const tdsAmount = roundMoney(base * (Number(payout?.tdsRate) || 0) / 100)
  const grossAmount = roundMoney(base + gstAmount)
  return { gstAmount, tdsAmount, grossAmount, netPayable: roundMoney(grossAmount - tdsAmount) }
}

const tabsFor = (kind) => kind === 'client'
  ? ['Overview', 'Contacts', 'Activity', 'Requirements', 'Agreements', 'Invoices', 'Placements', 'Documents']
  : ['Overview', 'Agreements', 'Candidate submissions', 'Placements', 'Vendor invoices', 'Payouts', 'Documents']

function RelatedTable({ columns, rows, renderActions, empty }) {
  return rows.length ? <div className="table-wrap related-table-wrap"><table className="related-record-table"><thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}{renderActions && <th>ACTIONS</th>}</tr></thead><tbody>{rows.map((record) => <tr key={record.id}>{columns.map((column) => <td key={column.key}>{column.render ? column.render(record) : record[column.key] || '—'}</td>)}{renderActions && <td>{renderActions(record)}</td>}</tr>)}</tbody></table></div> : <div className="related-empty">{empty}</div>
}


function ClientContacts({ owner, onAdd }) {
  const [contact, setContact] = useState({ name: '', title: '', email: '', phone: '' })
  const contacts = [...(owner.contact ? [{ id: 'primary', name: owner.contact, title: 'Primary contact', email: owner.email, phone: owner.phone }] : []), ...(owner.contacts || [])]
  const save = (event) => {
    event.preventDefault()
    if (!contact.name.trim()) return
    onAdd?.(owner.id, { ...contact, id: `${Date.now()}`, name: contact.name.trim() })
    setContact({ name: '', title: '', email: '', phone: '' })
  }
  return <div className="client-contacts"><div className="related-subheading"><strong>Client contacts</strong><span>{contacts.length} people linked to {owner.company}</span></div>{contacts.length ? <div className="client-contact-list">{contacts.map((person) => <article key={person.id}><div><strong>{person.name}</strong><small>{person.title || 'Contact'}{person.id === 'primary' ? ' · Primary' : ''}</small></div><span>{person.email || 'No email'}<small>{person.phone || 'No phone'}</small></span></article>)}</div> : <div className="related-empty">No contact details yet.</div>}<form className="client-contact-form" onSubmit={save}><strong>Add contact</strong><input aria-label="Contact name" placeholder="Full name" value={contact.name} onChange={(event) => setContact({ ...contact, name: event.target.value })} required /><input aria-label="Contact title" placeholder="Job title" value={contact.title} onChange={(event) => setContact({ ...contact, title: event.target.value })} /><input aria-label="Contact email" type="email" placeholder="Work email" value={contact.email} onChange={(event) => setContact({ ...contact, email: event.target.value })} /><input aria-label="Contact phone" type="tel" placeholder="Phone" value={contact.phone} onChange={(event) => setContact({ ...contact, phone: event.target.value })} /><button className="secondary-button" type="submit">Add contact</button></form></div>
}
export default function RelatedRecordsPanel({ kind, owner, workspaceData, setWorkspaceData, user, requirements = [], clients = [], candidates = [], documents = [], setDocuments, settings = {}, documentsReady = true, initialTab = 'Overview', onEdit, onConvert, onAddContact }) {
  const [tab, setTab] = useState(initialTab)
  const [payoutForm, setPayoutForm] = useState(null)
  const [payoutError, setPayoutError] = useState('')
  const [paymentForm, setPaymentForm] = useState(null)
  const [paymentError, setPaymentError] = useState('')
  const isClient = kind === 'client'
  const ownerName = isClient ? owner.company : owner.name
  const ownerMatch = (record) => record.clientId === owner.id || record.client === ownerName
  const agreements = (workspaceData.Agreements || []).filter(ownerMatch)
  const invoices = (workspaceData.Invoices || []).filter(ownerMatch)
  const placements = (workspaceData.Placements || []).filter((record) => isClient ? ownerMatch(record) : (record.vendorId && String(record.vendorId) === String(owner.id)) || record.vendor === ownerName)
  const vendorCandidates = candidates.filter((person) => (person.vendorId && String(person.vendorId) === String(owner.id)) || person.vendorName === ownerName)
  const vendorPayouts = owner.payouts || []
  const payoutPaidAmount = (payout) => {
    const netPayable = Number(payout.netPayable ?? payoutTaxTotals(payout).netPayable) || 0
    const paymentRows = Array.isArray(payout.payments) ? payout.payments : []
    if (paymentRows.length) return roundMoney(paymentRows.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0))
    if (payout.paidAmount !== undefined && payout.paidAmount !== null && Number.isFinite(Number(payout.paidAmount))) return Number(payout.paidAmount)
    return payout.status === 'Paid' ? netPayable : 0
  }
  const payoutBalanceAmount = (payout) => payout.status === 'Cancelled'
    ? 0
    : Math.max(0, roundMoney((Number(payout.netPayable ?? payoutTaxTotals(payout).netPayable) || 0) - payoutPaidAmount(payout)))
  const payoutTdsWithheldToDate = (payout) => {
    const tax = payoutTaxTotals(payout)
    const paid = payoutPaidAmount(payout)
    const ratio = tax.netPayable > 0 ? Math.min(1, paid / tax.netPayable) : 0
    return roundMoney(tax.tdsAmount * ratio)
  }
  const vendorInvoicePaid = (invoice) => vendorPayouts.filter((item) => String(item.vendorInvoiceId || '') === String(invoice.id)).reduce((sum, item) => sum + payoutPaidAmount(item), 0)
  const vendorInvoiceTdsWithheld = (invoice) => vendorPayouts.filter((item) => String(item.vendorInvoiceId || '') === String(invoice.id)).reduce((sum, item) => sum + payoutTdsWithheldToDate(item), 0)
  const relatedRequirements = requirements.filter(ownerMatch)
  const relatedDocuments = useMemo(() => documents.filter((doc) => {
    if (isClient) {
      if (doc.clientId && String(doc.clientId) === String(owner.id)) return true
      if (doc.relatedTo === ownerName) return true
      if (doc.relatedRecordType === 'Agreements' && agreements.some((item) => item.id === doc.relatedRecordId)) return true
      if (doc.relatedRecordType === 'Invoices' && invoices.some((item) => item.id === doc.relatedRecordId)) return true
      if (doc.relatedRecordType === 'Placements' && placements.some((item) => item.id === doc.relatedRecordId)) return true
      return false
    }
    return (doc.vendorId && String(doc.vendorId) === String(owner.id)) || (doc.relatedRecordType === 'Vendors' && doc.relatedRecordId === owner.id) || doc.relatedTo === ownerName
  }), [documents, isClient, owner.id, ownerName, agreements, invoices, placements])
  const vendorAgreements = relatedDocuments.filter((doc) => doc.type === 'Vendor Agreement')
  const vendorInvoices = relatedDocuments.filter((doc) => doc.type === 'Invoice' && doc.relatedRecordType === 'Vendors')
  const docAction = (recordType, record, type) => <InlineDocumentActions documents={documents} setDocuments={setDocuments} settings={settings} documentsReady={documentsReady} type={type} contextType={recordType} record={record} clients={clients} candidates={candidates} placements={workspaceData.Placements || []} user={user} />
  const createVendorPayout = (event) => {
    event.preventDefault()
    if (!setWorkspaceData) return
    const placement = placements.find((item) => String(item.id) === String(payoutForm.placementId))
    if (!placement) return setPayoutError('Select a valid joined placement.')
    const baseAmount = Number(payoutForm.amount)
    if (!Number.isFinite(baseAmount) || baseAmount <= 0) return setPayoutError('Enter a positive commission base amount.')
    if (!payoutForm.dueDate) return setPayoutError('Choose a payout due date.')
    const tax = payoutTaxTotals(payoutForm)
    if (tax.netPayable < 0) return setPayoutError('TDS cannot exceed the gross vendor invoice amount.')
    const commissionCap = (Number(placement.fee) || 0) * (Number(owner.commissionRate) || 0) / 100
    const alreadyRecorded = vendorPayouts.filter((item) => String(item.placementId) === String(placement.id)).reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
    if (roundMoney(baseAmount + alreadyRecorded) > roundMoney(commissionCap) + 0.005) {
      setPayoutError(`Payouts for this placement cannot exceed the commission balance of ₹${Math.max(0, commissionCap - alreadyRecorded).toLocaleString('en-IN')}.`)
      return
    }
    const vendorInvoice = vendorInvoices.find((doc) => String(doc.id) === String(payoutForm.vendorInvoiceId))
    const manualReference = String(payoutForm.vendorInvoice || '').trim()
    if (!vendorInvoice && !manualReference) return setPayoutError('Link a vendor invoice or enter its reference.')
    if (Number(payoutForm.gstRate) > 0 && (!vendorInvoice || !owner.gstin)) return setPayoutError('GST requires the vendor GSTIN and an uploaded invoice with a recorded amount.')
    if (Number(payoutForm.tdsRate) > 0 && (!owner.pan || !String(payoutForm.tdsSection || '').trim())) return setPayoutError('TDS requires the vendor PAN and applicable TDS section.')
    const alreadyReconciled = vendorPayouts.filter((item) => String(item.vendorInvoiceId || '') === String(payoutForm.vendorInvoiceId || '') && item.status !== 'Cancelled').reduce((sum, item) => sum + payoutTaxTotals(item).grossAmount, 0)
    if (vendorInvoice && Number(vendorInvoice.amount) > 0 && roundMoney(alreadyReconciled + tax.grossAmount) > roundMoney(vendorInvoice.amount) + 0.005) {
      setPayoutError(`This payout would exceed the linked vendor invoice balance of ₹${Math.max(0, Number(vendorInvoice.amount) - alreadyReconciled).toLocaleString('en-IN')}.`)
      return
    }
    const at = currentTimestamp()
    const suffix = String(Date.now())
    const payout = {
      id: 'VPO-' + suffix,
      payoutNumber: `VPO-${at.slice(0, 4)}-${suffix}`,
      placementId: placement.id,
      candidateId: placement.candidateId || null,
      candidate: placement.candidate,
      client: placement.client,
      role: placement.role,
      amount: roundMoney(baseAmount),
      gstRate: Number(payoutForm.gstRate) || 0,
      tdsRate: Number(payoutForm.tdsRate) || 0,
      tdsSection: String(payoutForm.tdsSection || '').trim(),
      dueDate: payoutForm.dueDate,
      vendorInvoiceId: vendorInvoice?.id || null,
      vendorInvoice: vendorInvoice?.reference || vendorInvoice?.title || manualReference,
      note: String(payoutForm.note || '').trim(),
      status: 'Draft',
      history: [],
    }
    setWorkspaceData((data) => ({ ...data, Vendors: (data.Vendors || []).map((vendor) => vendor.id === owner.id ? { ...vendor, payouts: [...(vendor.payouts || []), payout] } : vendor) }))
    setPayoutForm(null)
    setPayoutError('')
  }
  const transitionVendorPayout = (payout, status) => {
    if (!setWorkspaceData) return
    const at = currentTimestamp()
    setWorkspaceData((data) => ({ ...data, Vendors: (data.Vendors || []).map((vendor) => String(vendor.id) === String(owner.id) ? { ...vendor, payouts: (vendor.payouts || []).map((item) => String(item.id) === String(payout.id) ? { ...item, status, history: [...(item.history || []), { status, at, by: user?.name || '' }] } : item) } : vendor) }))
  }
  const recordVendorPayoutPayment = (event) => {
    event.preventDefault()
    if (!setWorkspaceData || !user?.isOwner || user?.permissions?.canEdit === false) return setPaymentError('Only the agency owner can record vendor payout payments.')
    const payout = vendorPayouts.find((item) => String(item.id) === String(paymentForm?.payoutId))
    if (!payout || !['Approved', 'Partially Paid'].includes(payout.status)) return setPaymentError('Select an approved payout with an outstanding balance.')
    const amount = Number(paymentForm.amount)
    const balance = payoutBalanceAmount(payout)
    if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.00001) return setPaymentError('Enter a positive payment amount with no more than two decimal places.')
    if (amount > balance + 0.005) return setPaymentError('Payment cannot exceed the remaining net payable balance.')
    if (!paymentForm.paymentDate || !/^\\d{4}-\\d{2}-\\d{2}$/.test(paymentForm.paymentDate)) return setPaymentError('Choose a valid payment date.')
    if (!String(paymentForm.reference || '').trim() || String(paymentForm.reference).trim().length > 100) return setPaymentError('Enter a payment reference of 100 characters or fewer.')
    if (!['Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other'].includes(paymentForm.method)) return setPaymentError('Choose a valid payment method.')
    const reference = String(paymentForm.reference).trim()
    const duplicate = (workspaceData.Vendors || []).some((vendor) => (vendor.payouts || []).some((item) => (item.payments || []).some((payment) => String(payment.reference || '').trim().toLowerCase() === reference.toLowerCase())))
    if (duplicate) return setPaymentError('This payment reference is already recorded in another vendor payout.')
    const at = currentTimestamp()
    const nextPaid = roundMoney(payoutPaidAmount(payout) + amount)
    const netPayable = Number(payout.netPayable ?? payoutTaxTotals(payout).netPayable)
    const nextStatus = nextPaid >= netPayable - 0.005 ? 'Paid' : 'Partially Paid'
    const payment = {
      id: 'VPM-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      reference,
      amount: roundMoney(amount),
      method: paymentForm.method,
      paymentDate: paymentForm.paymentDate,
      note: String(paymentForm.note || '').trim(),
      recordedAt: at,
      recordedBy: user?.name || '',
    }
    setWorkspaceData((data) => ({ ...data, Vendors: (data.Vendors || []).map((vendor) => String(vendor.id) === String(owner.id) ? {
      ...vendor,
      payouts: (vendor.payouts || []).map((item) => {
        if (String(item.id) !== String(payout.id)) return item
        return {
          ...item,
          payments: [...(item.payments || []), payment],
          status: nextStatus,
          history: nextStatus === item.status ? (item.history || []) : [...(item.history || []), { status: nextStatus, at, by: user?.name || '' }],
        }
      }),
    } : vendor) }))
    setPaymentForm(null)
    setPaymentError('')
  }

  const content = () => {
    if (tab === 'Overview') return <div className="related-overview-grid">
      <div><span>Agreements</span><strong>{isClient ? agreements.length : vendorAgreements.length}</strong></div>
      <div><span>Invoices</span><strong>{isClient ? invoices.length : '—'}</strong></div>
      <div><span>Placements</span><strong>{placements.length}</strong></div>
      <div><span>Documents</span><strong>{relatedDocuments.length}</strong></div>
      <p>{isClient ? `${owner.contact || 'No primary contact'} · ${owner.email || 'No email on file'} · ${owner.city || 'Location not set'}` : `${owner.contact || 'No primary contact'} · ${owner.email || 'No email on file'} · ${owner.specialty || 'Specialty not set'}`}</p>
      {!isClient && <p>{owner.pan ? 'PAN ' + owner.pan : 'PAN not set'} · {owner.gstin ? 'GSTIN ' + owner.gstin : 'GSTIN not set'}</p>}
      {isClient && <p>{owner.ownerName ? `Owner: ${owner.ownerName} · ` : 'Owner unassigned · '}{owner.companySize || 'Company size not set'}{owner.gstin ? ' · GSTIN ' + owner.gstin : ''}</p>}
      {isClient && owner.billingAddress && <p>Billing address: {owner.billingAddress}</p>}
      {isClient && <div className="related-overview-actions"><button className="text-button" onClick={() => onEdit?.(owner)}>Edit client details</button>{owner.status === 'Lead' && <button className="text-button" onClick={() => onConvert?.(owner.id)}>Convert to client</button>}</div>}
    </div>
    if (tab === 'Contacts' && isClient) return <ClientContacts owner={owner} onAdd={onAddContact} />
    if (tab === 'Activity' && isClient) return owner.activities?.length ? <div className="client-activity-list">{owner.activities.map((activity) => <article key={activity.id}><span className="client-activity-dot">•</span><div><strong>{activity.action}</strong><p>{activity.details || 'Client record updated.'}</p><time>{activity.at ? new Date(activity.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Date not recorded'}</time></div></article>)}</div> : <div className="related-empty">Client activity will appear here as your team updates this record.</div>
    if (tab === 'Requirements') return <RelatedTable columns={[
      { key: 'role', label: 'ROLE' }, { key: 'location', label: 'LOCATION' }, { key: 'openings', label: 'OPENINGS' }, { key: 'status', label: 'STATUS' },
    ]} rows={relatedRequirements} empty="No requirements linked to this client yet." />
    if (tab === 'Agreements' && isClient) return <RelatedTable columns={[
      { key: 'agreement', label: 'AGREEMENT' }, { key: 'type', label: 'TYPE' }, { key: 'startDate', label: 'START' }, { key: 'endDate', label: 'RENEWAL' }, { key: 'status', label: 'STATUS' },
    ]} rows={agreements} renderActions={(record) => docAction('Agreements', record, 'Client Agreement')} empty="No client agreements yet. Use Create or Upload in the Agreements register." />
    if (tab === 'Agreements') return <>
      <div className="related-subheading"><strong>Vendor agreements</strong><span>Signed files and drafts linked to this vendor</span>{docAction('Vendors', owner, 'Vendor Agreement')}</div>
      {vendorAgreements.length ? vendorAgreements.map((doc) => <details className="related-document-preview" key={doc.id}><summary>{doc.title}<span>{doc.fileName || doc.type}</span></summary>{doc.fileData ? <button className="text-button" onClick={() => { const link = document.createElement('a'); link.href = doc.fileData; link.download = doc.fileName || doc.title; link.click() }}>Download signed file</button> : <pre>{doc.content}</pre>}</details>) : <div className="related-empty">No vendor agreement uploaded yet.</div>}
    </>
    if (tab === 'Vendor invoices' && !isClient) return <><div className="related-subheading"><strong>Vendor invoices</strong><span>Upload or create bills for this vendor; files stay linked to its record.</span>{docAction('Vendors', owner, 'Invoice')}</div>{vendorInvoices.length ? vendorInvoices.map((doc) => <details className="related-document-preview" key={doc.id}><summary>{doc.title}<span>{doc.reference || doc.fileName || doc.type}{Number(doc.amount) > 0 ? ` · Bill ₹${Number(doc.amount).toLocaleString('en-IN')} · Disbursed ₹${vendorInvoicePaid(doc).toLocaleString('en-IN')} · TDS held ₹${vendorInvoiceTdsWithheld(doc).toLocaleString('en-IN')} · Balance ₹${Math.max(0, Number(doc.amount) - vendorInvoicePaid(doc) - vendorInvoiceTdsWithheld(doc)).toLocaleString('en-IN')}` : ''}</span></summary>{doc.fileData ? <button className="text-button" onClick={() => { const link = document.createElement('a'); link.href = doc.fileData; link.download = doc.fileName || doc.title; link.click() }}>Download vendor invoice</button> : <pre>{doc.content}</pre>}</details>) : <div className="related-empty">No vendor invoice files linked yet.</div>}</>
    if (tab === 'Candidate submissions' && !isClient) return <RelatedTable columns={[
      { key: 'name', label: 'CANDIDATE', render: (person) => <><strong>{person.name}</strong><small>{person.recordCode || person.email || ''}</small></> },
      { key: 'role', label: 'TARGET ROLE' }, { key: 'source', label: 'SOURCE' }, { key: 'status', label: 'STATUS' },
    ]} rows={vendorCandidates} empty="No candidates have been linked to this vendor yet. Add the vendor as the source partner on a candidate profile." />
    if (tab === 'Payouts' && !isClient) return <div className="vendor-payouts">
      <div className="related-subheading">
        <div><strong>Vendor payouts</strong><span>Commission base, invoice GST, TDS withholding and net payable against a joined placement.</span></div>
        {user?.permissions?.canEdit !== false && <button className="secondary-button" onClick={() => { setPayoutError(''); setPayoutForm({ placementId: '', amount: '', dueDate: '', vendorInvoiceId: '', vendorInvoice: '', gstRate: '0', tdsRate: '0', tdsSection: '', note: '' }) }}>＋ Record payout</button>}
      </div>
      {vendorPayouts.length ? <div className="table-wrap related-table-wrap"><table className="related-record-table">
        <thead><tr><th>PAYOUT</th><th>PLACEMENT</th><th>COMMISSION BASE</th><th>GST</th><th>TDS</th><th>NET PAYABLE</th><th>PAID / BALANCE</th><th>DUE / STATUS</th><th>VENDOR INVOICE</th><th>ACTIONS</th></tr></thead>
        <tbody>{vendorPayouts.map((payout) => {
          const tax = payoutTaxTotals(payout)
          const paid = payoutPaidAmount(payout)
          const balance = payoutBalanceAmount(payout)
          return <tr key={payout.id}>
            <td>{payout.payoutNumber}</td>
            <td>{payout.candidate} · {payout.role}</td>
            <td>₹{(Number(payout.amount) || 0).toLocaleString('en-IN')}</td>
            <td>₹{tax.gstAmount.toLocaleString('en-IN')}<small>{Number(payout.gstRate) || 0}%</small></td>
            <td>₹{tax.tdsAmount.toLocaleString('en-IN')}<small>{payout.tdsSection || 'Not applied'}{Number(payout.tdsRate) ? ' · ' + payout.tdsRate + '%' : ''}</small></td>
            <td>₹{tax.netPayable.toLocaleString('en-IN')}<small>Gross settlement ₹{tax.grossAmount.toLocaleString('en-IN')}</small></td>
            <td>₹{paid.toLocaleString('en-IN')}<small>Balance ₹{balance.toLocaleString('en-IN')}</small></td>
            <td>{payout.dueDate || '—'}<small>{payout.status}{payout.paidAt ? ' · ' + new Date(payout.paidAt).toLocaleDateString('en-IN') : ''}</small></td>
            <td>{payout.vendorInvoice || '—'}</td>
            <td><div className="register-row-actions">
              {user?.permissions?.canEdit !== false && payout.status === 'Draft' && <button className="text-button" onClick={() => transitionVendorPayout(payout, 'Pending Approval')}>Request approval</button>}
              {user?.isOwner && user?.permissions?.canEdit !== false && payout.status === 'Pending Approval' && <button className="text-button" onClick={() => transitionVendorPayout(payout, 'Approved')}>Approve</button>}
              {user?.isOwner && user?.permissions?.canEdit !== false && ['Approved', 'Partially Paid'].includes(payout.status) && <button className="text-button" onClick={() => { setPaymentError(''); setPaymentForm({ payoutId: payout.id, amount: balance.toFixed(2), method: 'Bank Transfer', paymentDate: new Date().toISOString().slice(0, 10), reference: '', note: '' }) }}>Record payment</button>}
              {user?.isOwner && user?.permissions?.canEdit !== false && ['Draft', 'Pending Approval'].includes(payout.status) && <button className="text-button" onClick={() => transitionVendorPayout(payout, 'Cancelled')}>Cancel payout</button>}
              <details><summary>Payments ({(payout.payments || []).length})</summary>{(payout.payments || []).length ? <ul>{payout.payments.map((payment, index) => <li key={payment.id || index}>₹{Number(payment.amount).toLocaleString('en-IN')} · {payment.method} · {payment.reference} · {payment.paymentDate} · {payment.recordedBy || 'Awaiting server audit'}{payment.recordedAt ? ' · ' + new Date(payment.recordedAt).toLocaleString('en-IN') : ''}</li>)}</ul> : <small>No payment entries recorded.</small>}</details>
              <details><summary>History ({(payout.history || []).length})</summary><ul>{(payout.history || []).map((entry, index) => <li key={index}>{entry.status} · {entry.by || 'User'} · {entry.at ? new Date(entry.at).toLocaleString('en-IN') : 'Timestamp pending'}</li>)}</ul></details>
            </div></td>
          </tr>
        })}</tbody>
      </table></div> : <div className="related-empty">No payouts recorded for this vendor yet.</div>}
      {paymentForm && <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPaymentForm(null) }}>
        <section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="vendor-payment-title">
          <div className="related-subheading"><div><strong id="vendor-payment-title">Record vendor payment</strong><span>Only the agency owner can record an actual disbursement. The server stamps the payment actor and timestamp.</span></div><button className="crm-row-action" onClick={() => setPaymentForm(null)}>×</button></div>
          <form onSubmit={recordVendorPayoutPayment}>
            <div className="crm-form-grid">
              {paymentError && <div role="alert" className="document-error form-wide">{paymentError}</div>}
              <label>Payment amount (₹)<input required type="number" min="0.01" max={paymentForm.payoutId ? payoutBalanceAmount(vendorPayouts.find((item) => String(item.id) === String(paymentForm.payoutId)) || {}) : undefined} step="0.01" value={paymentForm.amount} onChange={(event) => setPaymentForm({ ...paymentForm, amount: event.target.value })} /></label>
              <label>Payment date<input required type="date" value={paymentForm.paymentDate} onChange={(event) => setPaymentForm({ ...paymentForm, paymentDate: event.target.value })} /></label>
              <label>Payment method<select required value={paymentForm.method} onChange={(event) => setPaymentForm({ ...paymentForm, method: event.target.value })}>{['Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other'].map((method) => <option key={method}>{method}</option>)}</select></label>
              <label>Bank / transaction reference<input required maxLength="100" value={paymentForm.reference} onChange={(event) => setPaymentForm({ ...paymentForm, reference: event.target.value })} /></label>
              <label className="form-wide">Note (optional)<input maxLength="250" value={paymentForm.note} onChange={(event) => setPaymentForm({ ...paymentForm, note: event.target.value })} /></label>
              <p className="form-wide">Payments are append-only. Corrections require a separate reviewed reversal workflow; no existing payment entry can be edited or deleted.</p>
            </div>
            <div className="crm-form-actions"><button type="button" className="secondary-button" onClick={() => setPaymentForm(null)}>Cancel</button><button className="primary-button">Record payment</button></div>
          </form>
        </section>
      </div>}
      {payoutForm && <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPayoutForm(null) }}>
        <section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="vendor-payout-title">
          <div className="related-subheading"><div><strong id="vendor-payout-title">Record vendor payout</strong><span>Commission is calculated from the joined placement and vendor rate.</span></div><button className="crm-row-action" onClick={() => setPayoutForm(null)}>×</button></div>
          <form onSubmit={createVendorPayout}>
            <div className="crm-form-grid">
              {payoutError && <div role="alert" className="document-error form-wide">{payoutError}</div>}
              <label className="form-wide">Joined placement<select required value={payoutForm.placementId} onChange={(event) => { const placement = placements.find((item) => String(item.id) === event.target.value); const amount = (Number(placement?.fee) || 0) * (Number(owner.commissionRate) || 0) / 100; setPayoutForm({ ...payoutForm, placementId: event.target.value, amount: amount ? roundMoney(amount).toFixed(2) : '' }) }}><option value="">Select placement</option>{placements.filter((item) => item.status === 'Joined').map((item) => <option key={item.id} value={item.id}>{item.candidate} · {item.role} · ₹{(Number(item.fee) || 0).toLocaleString('en-IN')}</option>)}</select></label>
              <label>Commission base (₹)<input required type="number" min="0.01" step="0.01" value={payoutForm.amount} onChange={(event) => setPayoutForm({ ...payoutForm, amount: event.target.value })} /></label>
              <label>Due date<input required type="date" value={payoutForm.dueDate} onChange={(event) => setPayoutForm({ ...payoutForm, dueDate: event.target.value })} /></label>
              <label>Linked vendor invoice<select value={payoutForm.vendorInvoiceId} onChange={(event) => { const doc = vendorInvoices.find((item) => String(item.id) === event.target.value); setPayoutForm({ ...payoutForm, vendorInvoiceId: event.target.value, vendorInvoice: doc?.reference || doc?.title || '' }) }}><option value="">Use manual reference</option>{vendorInvoices.filter((doc) => Number(doc.amount) > 0).map((doc) => <option key={doc.id} value={doc.id}>{doc.reference || doc.title}{Number(doc.amount) > 0 ? ' · ₹' + Number(doc.amount).toLocaleString('en-IN') : ''}</option>)}</select></label>
              {!payoutForm.vendorInvoiceId && <label>Manual vendor invoice reference<input required maxLength="120" value={payoutForm.vendorInvoice} onChange={(event) => setPayoutForm({ ...payoutForm, vendorInvoice: event.target.value })} /></label>}
              <label>GST rate (%)<input type="number" min="0" max="100" step="0.01" value={payoutForm.gstRate} onChange={(event) => setPayoutForm({ ...payoutForm, gstRate: event.target.value })} /></label>
              <label>TDS rate (%)<input type="number" min="0" max="100" step="0.01" value={payoutForm.tdsRate} onChange={(event) => setPayoutForm({ ...payoutForm, tdsRate: event.target.value })} /></label>
              <label>TDS section<input maxLength="32" required={Number(payoutForm.tdsRate) > 0} value={payoutForm.tdsSection} onChange={(event) => setPayoutForm({ ...payoutForm, tdsSection: event.target.value })} placeholder="e.g. 194C / 194J" /></label>
              <label>Vendor PAN<input readOnly value={owner.pan || 'Add PAN in vendor profile'} /></label>
              <label>Vendor GSTIN<input readOnly value={owner.gstin || 'Add GSTIN in vendor profile'} /></label>
              <label className="form-wide">Tax calculation (rates must match the vendor invoice and approved tax classification)<div className="related-overview-grid"><div><span>GST amount</span><strong>₹{payoutTaxTotals(payoutForm).gstAmount.toLocaleString('en-IN')}</strong></div><div><span>TDS withheld</span><strong>₹{payoutTaxTotals(payoutForm).tdsAmount.toLocaleString('en-IN')}</strong></div><div><span>Gross settlement</span><strong>₹{payoutTaxTotals(payoutForm).grossAmount.toLocaleString('en-IN')}</strong></div><div><span>Net payable</span><strong>₹{payoutTaxTotals(payoutForm).netPayable.toLocaleString('en-IN')}</strong></div></div></label>
              <label className="form-wide">Note<input maxLength="500" value={payoutForm.note} onChange={(event) => setPayoutForm({ ...payoutForm, note: event.target.value })} /></label>
              <p className="form-wide">No statutory tax rate is assumed by RecruitOS. Confirm the vendor invoice, PAN/GSTIN and applicable TDS classification before requesting approval.</p>
            </div>
            <div className="crm-form-actions"><button type="button" className="secondary-button" onClick={() => setPayoutForm(null)}>Cancel</button><button className="primary-button">Save draft payout</button></div>
          </form>
        </section>
      </div>}
    </div>
    if (tab === 'Invoices') return <RelatedTable columns={[
      { key: 'invoice', label: 'INVOICE' }, { key: 'issued', label: 'ISSUED' }, { key: 'dueDate', label: 'DUE DATE' }, { key: 'amount', label: 'AMOUNT', render: (row) => `₹${(Number(row.amount) || 0).toLocaleString('en-IN')}` }, { key: 'status', label: 'STATUS' },
    ]} rows={invoices} renderActions={(record) => docAction('Invoices', record, 'Invoice')} empty="No invoices sent to this client yet." />
    if (tab === 'Placements') return <RelatedTable columns={[
      { key: 'candidate', label: 'CANDIDATE' }, { key: 'role', label: 'ROLE' }, { key: 'joiningDate', label: 'JOINING DATE' }, { key: 'fee', label: 'FEE', render: (row) => `₹${(Number(row.fee) || 0).toLocaleString('en-IN')}` }, { key: 'status', label: 'STATUS' },
    ]} rows={placements} renderActions={(record) => docAction('Placements', record, 'Placement Offer Letter')} empty={`No placements linked to this ${isClient ? 'client' : 'vendor'} yet.`} />
    return relatedDocuments.length ? <div className="related-documents-list">{relatedDocuments.map((doc) => <details className="related-document-preview" key={doc.id}><summary>{doc.title}<span>{doc.type} · {doc.fileName || 'Created document'}</span></summary>{doc.fileData ? <button className="text-button" onClick={() => { const link = document.createElement('a'); link.href = doc.fileData; link.download = doc.fileName || doc.title; link.click() }}>Download original</button> : <pre>{doc.content}</pre>}</details>)}</div> : <div className="related-empty">No documents linked to this {isClient ? 'client' : 'vendor'} yet.</div>
  }

  return <section className="related-records-panel" aria-label={`${ownerName} related records`}>
    <nav className="related-record-tabs" aria-label="Related record tabs">{tabsFor(kind).map((name) => {
      const count = name === 'Agreements' ? (isClient ? agreements.length : vendorAgreements.length) : name === 'Invoices' ? invoices.length : name === 'Vendor invoices' ? vendorInvoices.length : name === 'Placements' ? placements.length : name === 'Payouts' ? vendorPayouts.length : name === 'Candidate submissions' ? vendorCandidates.length : name === 'Requirements' ? relatedRequirements.length : name === 'Contacts' ? (owner.contacts || []).length + (owner.contact ? 1 : 0) : name === 'Activity' ? (owner.activities || []).length : name === 'Documents' ? relatedDocuments.length : null
      return <button key={name} className={tab === name ? 'active' : ''} aria-current={tab === name ? 'page' : undefined} onClick={() => setTab(name)}>{name}{count !== null && <small>{count}</small>}</button>
    })}</nav>
    <div className="related-record-tab-content">{content()}</div>
  </section>
}
