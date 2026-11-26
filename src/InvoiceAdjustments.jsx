import { useState } from 'react'
import { InlineDocumentActions } from './Documents'
import { invoiceAdjustedTotal, invoiceCreditBalance } from './invoiceTotals'
import { invoiceCollectedAmount } from './collectionTotals.js'

const localDate = () => {
  const date = new Date()
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

export default function InvoiceAdjustments({ invoice, allInvoices, workspaceData, setWorkspaceData, documents, setDocuments, settings, documentsReady, clients, candidates, user }) {
  const [form, setForm] = useState({ kind: 'Credit', amount: '', date: localDate(), reason: '' })
  const [error, setError] = useState('')
  const adjustments = invoice.adjustments || []
  const creditBalance = Math.max(invoiceCreditBalance(invoice), Number(invoice.creditBalance) || 0)
  const canEdit = user?.permissions?.canEdit !== false

  const addAdjustment = (event) => {
    event.preventDefault()
    const amount = Number(form.amount)
    if (!Number.isFinite(amount) || amount <= 0 || form.reason.trim().length < 8 || form.reason.trim().length > 500) { setError('Enter an adjustment reason between 8 and 500 characters.'); return }
    setError('')
    const year = new Date().getFullYear()
    const prefix = form.kind === 'Credit' ? 'CN' : 'DN'
    const existingNumbers = allInvoices.flatMap((item) => item.adjustments || []).map((item) => item.number)
    let sequence = existingNumbers.filter((value) => value?.startsWith(`${prefix}-${year}-`)).length + 1
    let number = `${prefix}-${year}-${String(sequence).padStart(4, '0')}`
    while (existingNumbers.includes(number)) number = `${prefix}-${year}-${String(++sequence).padStart(4, '0')}`
    const at = new Date().toISOString()
    const note = { id: `ADJ-${Date.now()}`, number, kind: form.kind, amount, date: form.date, reason: form.reason.trim(), status: 'Draft', createdAt: at, createdBy: user?.name || '', history: [{ status: 'Draft', at, by: user?.name || '' }] }
    setWorkspaceData((data) => ({ ...data, Invoices: (data.Invoices || []).map((item) => item.id === invoice.id ? { ...item, adjustments: [...(item.adjustments || []), note] } : item) }))
    setForm({ kind: 'Credit', amount: '', date: localDate(), reason: '' })
  }

  const changeStatus = (note, status) => {
    if (status === 'Issued' && note.kind === 'Credit' && Number(note.amount) > invoiceAdjustedTotal(invoice)) {
      setError(`This credit note exceeds the remaining invoice value of ₹${invoiceAdjustedTotal(invoice).toLocaleString('en-IN')}.`)
      return
    }
    setError('')
    const at = new Date().toISOString()
    setWorkspaceData((data) => {
      const currentInvoice = (data.Invoices || []).find((item) => item.id === invoice.id)
      if (!currentInvoice) return data
      const nextAdjustments = (currentInvoice.adjustments || []).map((item) => item.id === note.id ? { ...item, status, issuedAt: status === 'Issued' ? at : item.issuedAt || '', history: [...(item.history || []), { status, at, by: user?.name || '' }] } : item)
      const candidate = { ...currentInvoice, adjustments: nextAdjustments }
      const adjustedTotal = invoiceAdjustedTotal(candidate)
      const received = invoiceCollectedAmount(candidate, data.Collections || [])
      const creditBalance = Math.max(invoiceCreditBalance(candidate), received - adjustedTotal)
      let nextStatus = currentInvoice.status
      if (status === 'Issued') {
        nextStatus = creditBalance > 0 ? 'Credited' : received >= adjustedTotal ? (adjustedTotal === 0 ? 'Credited' : 'Paid') : received > 0 ? 'Partially Paid' : currentInvoice.dueDate && new Date(currentInvoice.dueDate + 'T23:59:59') < new Date(at) ? 'Overdue' : 'Sent'
      }
      return { ...data, Invoices: (data.Invoices || []).map((item) => item.id === invoice.id ? { ...candidate, adjustedAmount: adjustedTotal, creditBalance, status: nextStatus } : item) }
    })
  }

  return <details className="invoice-adjustments"><summary>Credit/debit notes · {adjustments.length} · adjusted ₹{invoiceAdjustedTotal(invoice).toLocaleString('en-IN')}</summary><div className="invoice-adjustments-body">
    {error && <p role="alert" className="document-error">{error}</p>}
    {creditBalance > 0 && <p role="status" className="document-error">₹{creditBalance.toLocaleString('en-IN')} is available as a client credit and requires refund or account reconciliation.</p>}
    {adjustments.map((note) => <article key={note.id}><div><strong>{note.number} · {note.kind} note</strong><small>{note.date || 'Date not set'} · ₹{Number(note.amount).toLocaleString('en-IN')} · {note.reason}</small><small>{note.status}{note.issuedAt ? ` · Issued ${new Date(note.issuedAt).toLocaleDateString('en-IN')}` : ''}</small>{note.history?.length > 0 && <details><summary>History · {note.history.length}</summary>{note.history.map((entry, index) => <small key={index}>{entry.status} · {new Date(entry.at).toLocaleString('en-IN')} · {entry.by || 'Workspace user'}</small>)}</details>}</div><div className="invoice-adjustment-actions">{canEdit && note.status === 'Draft' && <button className="text-button" onClick={() => changeStatus(note, 'Pending Approval')}>Request approval</button>}{canEdit && note.status === 'Pending Approval' && <button className="text-button" onClick={() => changeStatus(note, 'Approved')}>Approve</button>}{canEdit && note.status === 'Approved' && <button className="text-button" onClick={() => changeStatus(note, 'Issued')}>Issue note</button>}<InlineDocumentActions documents={documents} setDocuments={setDocuments} settings={settings} documentsReady={documentsReady} type="Invoice" contextType="Invoices" record={{ ...invoice, ...note, invoice: invoice.invoice, client: invoice.client, clientId: invoice.clientId, invoiceId: invoice.id, originalInvoiceAmount: invoice.amount, adjustedBalance: Math.max(0, invoiceAdjustedTotal(invoice) + (note.kind === 'Debit' ? 1 : -1) * Number(note.amount)), title: `${note.kind} note ${note.number}`, templateVariant: 'credit' }} clients={clients} candidates={candidates} placements={workspaceData.Placements || []} vendors={workspaceData.Vendors || []} /></div></article>)}
    {!adjustments.length && <p>No adjustments recorded for this invoice.</p>}
    {canEdit && ['Sent', 'Partially Paid', 'Paid', 'Overdue', 'Credited'].includes(invoice.status) && <form className="invoice-adjustment-form" onSubmit={addAdjustment}><label>Note type<select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}><option>Credit</option><option>Debit</option></select></label><label>Adjustment amount (₹)<input type="number" min="0.01" step="0.01" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} required /></label><label>Note date<input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} required /></label><label>Reason<input value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} minLength={8} maxLength={500} required /></label><button className="secondary-button">Save draft note</button></form>}
    <small>Issued adjustment amounts are treated as gross invoice changes. Verify tax treatment and issue the linked note document before sending it externally.</small>
  </div></details>
}
