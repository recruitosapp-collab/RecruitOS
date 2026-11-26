import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { InlineDocumentActions } from './Documents'
import InvoiceAdjustments from './InvoiceAdjustments'
import { invoiceAdjustedTotal } from './invoiceTotals'
import { invoiceCollectedAmount } from './collectionTotals.js'
import BankStatementReconciliation from './BankStatementReconciliation.jsx'
import RecruiterIncentives from './RecruiterIncentives'
import VendorInvitations from './VendorInvitations'
import VendorSubmissions from './VendorSubmissions'
import RelatedRecordsPanel from './RelatedRecordsPanel'
import { nextRecordCode, nextInvoiceNumber } from './recordIds'
import { writeWorkspaceSettings } from './workspaceStorage'
import { readApiResponse } from './apiResponse'

const EMPTY_ROWS = []

function recruiterJoinedThisMonth(placements, recruiter) {
  const now = new Date()
  const formatLocalDate = (date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
  const start = formatLocalDate(new Date(now.getFullYear(), now.getMonth(), 1))
  const end = formatLocalDate(now)
  return (placements || []).filter((placement) => placement.status === 'Joined'
    && (placement.recruiterId ? String(placement.recruiterId) === String(recruiter.id) : placement.recruiter === recruiter.name)
    && placement.joiningDate >= start && placement.joiningDate <= end).length
}

function InvoiceCandidateSummary({ item }) {
  const candidateCount = (item.candidateIds || item.candidateNames || []).length || (item.candidate ? String(item.candidate).split(',').length : 0)
  const billingLabel = item.billingModel === 'Retained Search'
    ? (item.milestone || 'Retained search') + ' milestone'
    : item.billingModel === 'Contract Staffing'
      ? [item.billingPeriodStart, item.billingPeriodEnd].filter(Boolean).join(' – ') || 'Contract staffing period'
      : candidateCount + ' candidate' + (candidateCount === 1 ? '' : 's')
  return <details className="invoice-candidate-summary"><summary>{billingLabel} · ₹{(Number(item.amount) || 0).toLocaleString('en-IN')}</summary>{item.lineItems?.length ? <div>{item.lineItems.map((line, index) => <small key={line.candidateId || line.description || index}>{line.candidateName || line.description || 'Billing line'}{line.candidateCode ? ' · ' + line.candidateCode : ''} · ₹{(Number(line.amount) || 0).toLocaleString('en-IN')}</small>)}</div> : <small>{item.candidateLabel || item.candidate || 'No candidates linked'}</small>}</details>
}

function downloadCsv(filename, rows) {
  const content = '\uFEFF' + rows.map((row) => row.map((value) => {
    const safe = String(value ?? '').replace(/^[=+\-@]/, "'$&")
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function InvoiceCandidatePicker({ candidates, selected, search, setSearch, open, setOpen, toggleCandidate, toggleVisible, allVisibleSelected }) {
  const query = search.trim().toLowerCase()
  const visibleCandidates = candidates.filter((person) => [person.name, person.recordCode, person.email, person.role].some((value) => (value || '').toLowerCase().includes(query)))
  return <div className="invoice-candidate-select">
    <button type="button" className="invoice-candidate-trigger" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span>{selected.length ? `${selected.length} candidate${selected.length === 1 ? '' : 's'} selected` : 'Select candidates'}</span><span>{open ? '▴' : '▾'}</span>
    </button>
    {open && <div className="invoice-candidate-menu">
      <div className="invoice-candidate-toolbar"><input aria-label="Search candidates" placeholder="Search candidates…" value={search} onChange={(event) => setSearch(event.target.value)} /><button type="button" className="text-button" onClick={toggleVisible} disabled={!visibleCandidates.length}>{allVisibleSelected ? 'Clear visible' : 'Select all visible'}</button></div>
      <div className="invoice-candidate-meta"><span>{selected.length} selected</span><span>{candidates.length} available</span></div>
      <div className="invoice-candidate-picker">{visibleCandidates.map((person) => <label key={person.id}><input type="checkbox" checked={selected.includes(person.id)} onChange={(event) => toggleCandidate(person, event.target.checked)} /><span className="invoice-candidate-option"><strong>{person.name}</strong><small>{[person.recordCode, person.email, person.role].filter(Boolean).join(' · ')}</small></span></label>)}{!candidates.length && <small>Select a client with linked placements to choose candidates.</small>}{candidates.length > 0 && !visibleCandidates.length && <small>No candidates match this search.</small>}</div>
      <button type="button" className="invoice-candidate-done" onClick={() => setOpen(false)}>Done</button>
    </div>}
  </div>
}


function InvoiceLineItems({ candidates, candidateIds, form, setForm }) {
  const people = candidates.filter((person) => candidateIds.includes(person.id))
  if (!people.length) return null
  return <div className="invoice-line-items"><strong>Candidate fee line items</strong>{people.map((person) => {
    const previous = (Array.isArray(form.lineItems) ? form.lineItems : []).find((item) => String(item.candidateId) === String(person.id))
    const fallback = form.lineItems?.length ? 0 : Number(((Number(form.amount) || 0) / people.length).toFixed(2))
    const value = previous?.amount ?? fallback
    return <div className="invoice-line-item" key={person.id}><span>{person.name}<small>{[person.recordCode, person.role].filter(Boolean).join(' · ')}</small></span><input aria-label={'Fee for ' + person.name + (person.recordCode ? ' ' + person.recordCode : '')} type="number" min="0" step="0.01" value={value ?? ''} onChange={(event) => {
      const lineAmount = Number(event.target.value) || 0
      setForm((previousForm) => {
        const ids = Array.isArray(previousForm.candidateIds) ? previousForm.candidateIds : candidateIds
        const split = previousForm.lineItems?.length ? 0 : Number(((Number(previousForm.amount) || 0) / Math.max(1, ids.length)).toFixed(2))
        const lineItems = ids.map((candidateId) => {
          const candidate = candidates.find((item) => item.id === candidateId)
          const oldLine = (Array.isArray(previousForm.lineItems) ? previousForm.lineItems : []).find((item) => String(item.candidateId) === String(candidateId))
          const amount = String(candidateId) === String(person.id) ? lineAmount : Number(oldLine?.amount ?? split) || 0
          return { candidateId, candidateName: candidate?.name || '', candidateCode: candidate?.recordCode || '', description: candidate?.role || 'Recruitment placement fee', amount }
        })
        return { ...previousForm, lineItems, amount: lineItems.reduce((sum, item) => sum + item.amount, 0) }
      })
    }} /></div>
  })}</div>
}
function CollectionAllocationEditor({ invoices, collections, clients, clientId, clientName, allocations = [], setAllocations, disabled = false, legacyInvoice = '', editingReceiptId = '' }) {
  const collectionsForBalance = (collections || []).filter((receipt) => !editingReceiptId || String(receipt.id) !== String(editingReceiptId))
  const selectedClient = clientId ? clients.find((client) => String(client.id) === String(clientId)) : clients.find((client) => client.company === clientName)
  const selected = Array.isArray(allocations) ? allocations : []
  const selectedIds = new Set(selected.map((allocation) => String(allocation.invoiceId)))
  const eligible = (invoices || []).filter((invoice) => {
    const sameClient = selectedClient
      ? (invoice.clientId ? String(invoice.clientId) === String(selectedClient.id) : invoice.client === selectedClient.company)
      : invoice.client === clientName
    const balance = Math.max(0, invoiceAdjustedTotal(invoice) - invoiceCollectedAmount(invoice, collectionsForBalance))
    return sameClient && (selectedIds.has(String(invoice.id)) || (['Sent', 'Partially Paid', 'Overdue', 'Paid'].includes(invoice.status) && balance > 0.009))
  })
  const total = selected.reduce((sum, allocation) => sum + (Number(allocation.amount) || 0), 0)
  const update = (next) => setAllocations(next.map((allocation) => ({ ...allocation, amount: Number((Number(allocation.amount) || 0).toFixed(2)) })))
  return <section className="form-wide collection-allocation-editor">
    <strong>Allocate payment to invoices</strong>
    <small>Select one or more issued invoices for the same client. The payment amount is calculated from the allocation rows.</small>
    {legacyInvoice && <p className="document-note">This older receipt is linked to {legacyInvoice}. Its invoice allocation is locked; only follow-up details can be changed.</p>}
    {!legacyInvoice && !selectedClient && <p className="document-note">Select a client above to see invoices with an outstanding balance.</p>}
    {eligible.map((invoice) => {
      const allocation = selected.find((item) => String(item.invoiceId) === String(invoice.id))
      const alreadyCollected = invoiceCollectedAmount(invoice, collectionsForBalance)
      const balance = Math.max(0, invoiceAdjustedTotal(invoice) - alreadyCollected)
      return <div className="collection-allocation-row" key={invoice.id}>
        <label><input type="checkbox" checked={Boolean(allocation)} disabled={disabled} onChange={(event) => {
          if (event.target.checked) update([...selected, { invoiceId: invoice.id, invoice: invoice.invoice, amount: Number(balance.toFixed(2)) }])
          else update(selected.filter((item) => String(item.invoiceId) !== String(invoice.id)))
        }} /><span><strong>{invoice.invoice}</strong><small>{invoice.client} · Due {invoice.dueDate || 'date not set'} · Balance ₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</small></span></label>
        {allocation && <label className="collection-allocation-amount">Allocate (₹)<input aria-label={'Amount allocated to ' + invoice.invoice} type="number" min="0.01" max={balance.toFixed(2)} step="0.01" value={allocation.amount ?? ''} disabled={disabled} onChange={(event) => update(selected.map((item) => String(item.invoiceId) === String(invoice.id) ? { ...item, amount: event.target.value } : item))} /></label>}
      </div>
    })}
    {selected.length > 0 && <div className="collection-allocation-total"><span>{selected.length} invoice{selected.length === 1 ? '' : 's'} selected</span><strong>Payment total: ₹{total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></div>}
    {!legacyInvoice && selectedClient && !eligible.length && <small>No issued invoice has an outstanding balance for this client.</small>}
  </section>
}

const configs = {
  Agreements: {
    title: 'Agreement register', subtitle: 'Keep client terms, values and renewal dates in one place.', add: 'Add agreement', search: 'Search agreement or client',
    fields: [['agreement', 'Agreement name', 'text', true], ['client', 'Client', 'text', true], ['type', 'Agreement type', 'select', true, ['Retainer', 'Contingency', 'Contract Staffing', 'Other']], ['feeModel', 'Fee model', 'select', true, ['Contingency percentage', 'Fixed fee per placement', 'Retained search', 'Contract staffing', 'Custom']], ['feeRate', 'Service fee (%)', 'number'], ['fixedFee', 'Fixed fee per placement (₹)', 'number'], ['retainerAmount', 'Initial retainer milestone (₹)', 'number'], ['shortlistAmount', 'Shortlist milestone (₹)', 'number'], ['completionAmount', 'Completion milestone (₹)', 'number'], ['staffingRate', 'Staffing rate per unit (₹)', 'number'], ['staffingUnit', 'Staffing billing unit', 'select', false, ['Days', 'Hours', 'Months']], ['paymentTerms', 'Payment terms', 'text'], ['replacementDays', 'Replacement guarantee (days)', 'number'], ['noticePeriod', 'Notice period', 'text'], ['startDate', 'Start date', 'date'], ['endDate', 'Renewal / end date', 'date'], ['value', 'Annual value (₹)', 'number'], ['status', 'Status', 'select', true, ['Draft', 'Pending', 'Active', 'Expired']]],
    columns: [['agreement', 'AGREEMENT'], ['client', 'CLIENT'], ['type', 'TYPE'], ['startDate', 'START DATE'], ['endDate', 'RENEWAL DATE'], ['value', 'VALUE'], ['status', 'STATUS']],
  },
  Placements: {
    title: 'Placement tracker', subtitle: 'Follow offers, start dates and placement outcomes.', add: 'Add placement', search: 'Search candidate, role or client',
    fields: [['candidate', 'Candidate', 'text', true], ['role', 'Position', 'text', true], ['client', 'Client', 'text', true], ['recruiter', 'Recruiter', 'text'], ['vendor', 'Vendor partner', 'text'], ['offerDate', 'Offer date', 'date'], ['joiningDate', 'Joining date', 'date'], ['offerAmount', 'Offered salary (₹)', 'number'], ['fee', 'Placement fee (₹)', 'number'], ['guaranteeDays', 'Replacement guarantee (days)', 'number'], ['guaranteeUntil', 'Guarantee end date', 'date'], ['offerChecklist', 'Required offer documents (comma separated)', 'text'], ['replacementCaseStatus', 'Replacement case', 'select', false, ['Not applicable', 'Reported', 'Under review', 'Replacement in progress', 'Resolved', 'Declined']], ['replacementReportedAt', 'Case reported on', 'date'], ['replacementReason', 'Claim reason', 'text'], ['requestedResolution', 'Requested resolution', 'select', false, ['Replacement candidate', 'Fee credit', 'Other']], ['resolutionNotes', 'Resolution notes', 'text'], ['replacementClosedAt', 'Case closed on', 'date'], ['replacementNotes', 'Replacement case notes', 'text'], ['status', 'Status', 'select', true, ['Offer Draft', 'Offer Extended', 'Offer Accepted', 'Joined', 'Replacement', 'Cancelled']]],
    columns: [['candidate', 'CANDIDATE'], ['role', 'POSITION'], ['client', 'CLIENT'], ['recruiter', 'RECRUITER'], ['vendor', 'VENDOR'], ['joiningDate', 'JOINING DATE'], ['fee', 'FEE'], ['replacementCaseStatus', 'REPLACEMENT CASE'], ['status', 'STATUS']],
  },
  Invoices: {
    title: 'Invoice register', subtitle: 'Review billing dates, balances and payment status.', add: 'Create invoice', search: 'Search invoice or client',
    fields: [['invoice', 'Invoice number', 'text', true], ['client', 'Client', 'text', true], ['agreementId', 'Commercial agreement', 'text'], ['billingModel', 'Billing model', 'select', true, ['Placement Fee', 'Retained Search', 'Contract Staffing']], ['candidate', 'Candidates', 'text', false], ['milestone', 'Retained milestone', 'select', true, ['Initial Retainer', 'Shortlist', 'Completion', 'Other']], ['milestoneDate', 'Milestone completed on', 'date', true], ['milestoneAmount', 'Milestone amount (₹)', 'number', true], ['billingPeriodStart', 'Billing period start', 'date', true], ['billingPeriodEnd', 'Billing period end', 'date', true], ['staffingQuantity', 'Billable quantity', 'number', true], ['staffingUnit', 'Billing unit', 'select', true, ['Days', 'Hours', 'Months']], ['staffingRate', 'Rate per unit (₹)', 'number', true], ['manualAdjustmentReason', 'Manual adjustment reason', 'text'], ['issued', 'Issue date', 'date'], ['dueDate', 'Due date', 'date'], ['taxRate', 'GST rate (%)', 'number'], ['tdsRate', 'TDS rate (%)', 'number'], ['amount', 'Total due (₹)', 'number', true], ['status', 'Status', 'select', true, ['Draft', 'Pending Approval', 'Approved', 'Sent', 'Partially Paid', 'Overdue', 'Paid', 'Credited']]],
    columns: [['invoice', 'INVOICE'], ['client', 'CLIENT'], ['billingModel', 'BILLING MODEL'], ['candidate', 'CANDIDATES / MILESTONE'], ['issued', 'ISSUED'], ['dueDate', 'DUE DATE'], ['amount', 'AMOUNT'], ['status', 'STATUS']],
  },
  Collections: {
    title: 'Collections tracker', subtitle: 'Allocate client payments across invoices and follow up outstanding balances.', add: 'Add collection', search: 'Search invoice or client',
    fields: [['client', 'Client', 'text', true], ['amount', 'Payment amount (₹)', 'number', true], ['receivedDate', 'Payment date', 'date', true], ['paymentReference', 'Payment reference', 'text'], ['paymentMethod', 'Payment method', 'select', true, ['Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other']], ['followUpDate', 'Next follow-up', 'date'], ['followUpOwner', 'Collection owner', 'text'], ['followUpNote', 'Follow-up note', 'text'], ['status', 'Status', 'select', true, ['Pending', 'Partial', 'Collected', 'Overdue', 'Voided']]],
    columns: [['invoice', 'INVOICE ALLOCATION'], ['client', 'CLIENT'], ['amount', 'PAYMENT AMOUNT'], ['receivedDate', 'PAYMENT DATE'], ['paymentReference', 'REFERENCE'], ['followUpDate', 'NEXT FOLLOW-UP'], ['followUpOwner', 'OWNER'], ['status', 'STATUS']],
  },
  Recruiters: {
    title: 'Recruiter directory', subtitle: 'Manage team ownership, specialties and placement activity.', add: 'Add recruiter', search: 'Search recruiter or specialty',
    fields: [['name', 'Full name', 'text', true], ['email', 'Work email', 'email'], ['specialty', 'Specialty', 'text'], ['monthlyTarget', 'Monthly placement target', 'number'], ['incentivePerPlacement', 'Incentive per placement (₹)', 'number'], ['status', 'Status', 'select', true, ['Active', 'On Leave', 'Inactive']]],
    columns: [['name', 'RECRUITER'], ['email', 'WORK EMAIL'], ['specialty', 'SPECIALTY'], ['monthlyTarget', 'MONTHLY TARGET'], ['placements', 'JOINED PLACEMENTS'], ['status', 'STATUS']],
  },
  Vendors: {
    title: 'Vendor directory', subtitle: 'Track partner contacts, specialities and placement commissions.', add: 'Add vendor', search: 'Search vendor, contact or specialty',
    fields: [['name', 'Vendor company', 'text', true], ['contact', 'Primary contact', 'text'], ['email', 'Work email', 'email'], ['phone', 'Phone', 'text'], ['specialty', 'Specialty', 'text'], ['gstin', 'GSTIN', 'text'], ['billingAddress', 'Billing address', 'text'], ['commissionRate', 'Commission rate (%)', 'number'], ['payoutTerms', 'Payout terms', 'text'], ['placements', 'Placements', 'number'], ['commission', 'Commission recorded (₹)', 'number'], ['status', 'Status', 'select', true, ['Active', 'Pending', 'Inactive']]],
    columns: [['name', 'VENDOR'], ['contact', 'CONTACT'], ['email', 'EMAIL'], ['specialty', 'SPECIALTY'], ['placements', 'JOINED'], ['commissionRate', 'RATE'], ['commission', 'RECORDED COMMISSION'], ['status', 'STATUS']],
  },
}

const roleModuleOptions = ['Dashboard', 'AI Assistant', 'Leads & CRM', 'Agreements', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Invoices', 'Documents', 'Collections', 'Recruiters', 'Vendors', 'Reports', 'Settings']

function SettingsPanel({ settings, setSettings, user }) {
  const [saved, setSaved] = useState(false)
  const [settingsError, setSettingsError] = useState('')
  const [memberName, setMemberName] = useState('')
  const [memberEmail, setMemberEmail] = useState('')
  const [memberPassword, setMemberPassword] = useState('')
  const [memberRoleId, setMemberRoleId] = useState('recruiter')
  const [memberManagerId, setMemberManagerId] = useState('')
  const [team, setTeam] = useState([])
  const [invitations, setInvitations] = useState([])
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRoleId, setInviteRoleId] = useState('')
  const [inviteBusy, setInviteBusy] = useState(false)
  const [inviteNotice, setInviteNotice] = useState('')
  const [inviteShareLink, setInviteShareLink] = useState('')
  const [roles, setRoles] = useState([])
  const [teamError, setTeamError] = useState('')
  const [teamBusy, setTeamBusy] = useState(false)
  const [roleError, setRoleError] = useState('')
  const [roleBusy, setRoleBusy] = useState(false)
  const [showRoleCreate, setShowRoleCreate] = useState(false)
  const [auditEvents, setAuditEvents] = useState([])
  const [auditError, setAuditError] = useState('')
  const [billing, setBilling] = useState(null)
  const [billingPlans, setBillingPlans] = useState([])
  const [billingPayments, setBillingPayments] = useState([])
  const [planRequests, setPlanRequests] = useState([])
  const [planRequestMessage, setPlanRequestMessage] = useState('')
  const [planRequestBusy, setPlanRequestBusy] = useState(false)
  const [billingLoading, setBillingLoading] = useState(false)
  const [billingError, setBillingError] = useState('')
  const [billingNotice, setBillingNotice] = useState('')
  const [billingPlanCode, setBillingPlanCode] = useState('')
  const [billingInterval, setBillingInterval] = useState('monthly')
  const [billingPhone, setBillingPhone] = useState('')
  const [billingBusy, setBillingBusy] = useState(false)
  const [backupBusy, setBackupBusy] = useState(false)
  const [backupError, setBackupError] = useState('')
  const [backupNotice, setBackupNotice] = useState('')
  const [restoreFile, setRestoreFile] = useState(null)
  const [restoreConfirmed, setRestoreConfirmed] = useState(false)
  const loadAudit = useCallback(async () => {
    if (!user.isOwner) return
    try {
      const response = await fetch('/api/audit?limit=100', { credentials: 'same-origin' })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Could not load audit history.')
      setAuditEvents(result.events || [])
      setAuditError('')
    } catch (error) { setAuditError(error.message) }
  }, [user.isOwner])
  useEffect(() => {
    if (!user.isOwner) return
    let active = true
    setBillingLoading(true)
    Promise.all([
      fetch('/api/subscription', { credentials: 'same-origin' }),
      fetch('/api/subscription/plans', { credentials: 'same-origin' }),
      fetch('/api/subscription/payments', { credentials: 'same-origin' }),
      fetch('/api/subscription/change-requests', { credentials: 'same-origin' }),
    ]).then(async ([subscriptionResponse, plansResponse, paymentsResponse, requestsResponse]) => {
      const subscriptionPayload = await readApiResponse(subscriptionResponse)
      const plansPayload = await readApiResponse(plansResponse)
      const paymentsPayload = await readApiResponse(paymentsResponse)
      const requestsPayload = await readApiResponse(requestsResponse)
      if (!subscriptionResponse.ok) throw new Error(subscriptionPayload.error || 'Billing information unavailable.')
      if (!plansResponse.ok) throw new Error(plansPayload.error || 'Plan catalog unavailable.')
      if (active) {
        setBilling(subscriptionPayload)
        setBillingPlans(plansPayload.plans || [])
        setBillingPayments(paymentsResponse.ok ? paymentsPayload.payments || [] : [])
        setPlanRequests(requestsResponse.ok ? requestsPayload.requests || [] : [])
        setBillingPlanCode(subscriptionPayload.plan?.code || (plansPayload.plans?.[0]?.code || ''))
        if (!paymentsResponse.ok) setBillingError(paymentsPayload.error || 'Payment history unavailable.')
      }
    }).catch(error => { if (active) setBillingError(error.message) })
      .finally(() => { if (active) setBillingLoading(false) })
    return () => { active = false }
  }, [user.isOwner])
  useEffect(() => {
    let active = true
    fetch('/api/users', { credentials: 'same-origin' }).then(async (response) => {
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Could not load workspace users.')
      if (active) { setTeam(result.users); setRoles(result.roles || []) }
    }).catch((error) => { if (active) setTeamError(error.message) })
    if (user.isOwner) fetch('/api/team/invitations', { credentials: 'same-origin' }).then(async (response) => {
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Could not load invitations.')
      if (active) setInvitations(result.invitations || [])
    }).catch((error) => { if (active) setTeamError(error.message) })
    if (user.isOwner) fetch('/api/roles', { credentials: 'same-origin' }).then(async (response) => {
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Could not load roles.')
      if (active) setRoles(result.roles)
    }).catch((error) => { if (active) setRoleError(error.message) })
    if (user.isOwner) fetch('/api/audit?limit=100', { credentials: 'same-origin' }).then(async (response) => {
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Could not load audit history.')
      if (active) { setAuditEvents(result.events || []); setAuditError('') }
    }).catch((error) => { if (active) setAuditError(error.message) })
    return () => { active = false }
  }, [user.isOwner, loadAudit])
  const update = (event) => { setSaved(false); setSettingsError(''); setSettings({ ...settings, [event.target.name]: event.target.value }) }
  const saveSettings = async () => { setSaved(false); setSettingsError(''); try { await writeWorkspaceSettings(settings); setSaved(true) } catch (error) { setSettingsError(error.message) } }
  const addMember = async (event) => {
    event.preventDefault()
    setTeamBusy(true); setTeamError('')
    try {
      const response = await fetch('/api/users', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: memberName, email: memberEmail, password: memberPassword, roleId: memberRoleId, reportsToId: memberManagerId || null }) })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Could not add this account.')
      setTeam((previous) => [...previous, result.user]); setMemberName(''); setMemberEmail(''); setMemberPassword(''); setMemberManagerId(''); loadAudit()
    } catch (error) { setTeamError(error.message) } finally { setTeamBusy(false) }
  }
  const submitPlanRequest = async () => {
    setPlanRequestBusy(true); setBillingError(''); setBillingNotice('')
    try {
      const response = await fetch('/api/subscription/change-requests', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ planCode: billingPlanCode, billingInterval, message: planRequestMessage }) })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Plan request could not be submitted.')
      setBillingNotice(result.message || 'Plan request submitted for review.')
      setPlanRequestMessage('')
      const refresh = await fetch('/api/subscription/change-requests', { credentials: 'same-origin' })
      const refreshed = await readApiResponse(refresh)
      if (refresh.ok) setPlanRequests(refreshed.requests || [])
    } catch (error) { setBillingError(error.message || 'Plan request failed.') }
    finally { setPlanRequestBusy(false) }
  }
  const cancelPlanRequest = async (request) => {
    setPlanRequestBusy(true); setBillingError('')
    try {
      const response = await fetch('/api/subscription/change-requests/' + request.id, { method: 'DELETE', credentials: 'same-origin' })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Request could not be cancelled.')
      setPlanRequests(previous => previous.map(item => item.id === request.id ? {...item,status:'cancelled'} : item))
    } catch (error) { setBillingError(error.message || 'Request cancellation failed.') }
    finally { setPlanRequestBusy(false) }
  }
  const sendTeamInvitation = async (event) => {
    event.preventDefault(); setInviteBusy(true); setTeamError(''); setInviteNotice(''); setInviteShareLink('')
    try {
      const response = await fetch('/api/team/invitations', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: inviteEmail, roleId: inviteRoleId || roles.find((role) => role.id !== 'owner')?.id }) })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Invitation could not be sent.')
      setInvitations((previous) => [result.invitation, ...previous.filter((item) => item.id !== result.invitation.id)])
      setInviteEmail('')
      if (result.delivery === 'email') setInviteNotice('Invitation email sent successfully.')
      else {
        setInviteNotice('Invitation created. Share this secure acceptance link with the invited member.')
        setInviteShareLink(window.location.origin + '/invite/accept?token=' + encodeURIComponent(result.token || ''))
      }
      loadAudit()
    } catch (error) { setTeamError(error.message || 'Invitation could not be sent.') }
    finally { setInviteBusy(false) }
  }
  const revokeInvitation = async (invitation) => {
    if (!window.confirm('Revoke invitation for ' + invitation.email + '?')) return
    setTeamError('')
    try {
      const response = await fetch('/api/team/invitations/' + invitation.id, { method: 'DELETE', credentials: 'same-origin' })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Invitation could not be revoked.')
      setInvitations((previous) => previous.map((item) => item.id === invitation.id ? { ...item, status: 'revoked' } : item))
      loadAudit()
    } catch (error) { setTeamError(error.message) }
  }
  const updateMember = async (member, changes) => {
    setTeamError('')
    try {
      const response = await fetch(`/api/users/${member.id}`, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes) })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Could not update team member.')
      setTeam((previous) => previous.map((item) => item.id === member.id ? result.user : item))
      loadAudit()
      if (member.id === user.id && changes.roleId) window.location.reload()
    } catch (error) { setTeamError(error.message) }
  }
  const removeMember = async (member) => {
    if (!window.confirm(`Remove ${member.name} from this workspace?`)) return
    setTeamError('')
    try {
      const response = await fetch(`/api/users/${member.id}`, { method: 'DELETE', credentials: 'same-origin' })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Could not remove account.')
      setTeam((previous) => previous.filter((item) => item.id !== member.id))
      loadAudit()
    } catch (error) { setTeamError(error.message) }
  }
  const saveRole = async (role, creating = false) => {
    setRoleBusy(true); setRoleError('')
    try {
      const response = await fetch(creating ? '/api/roles' : `/api/roles/${role.id}`, { method: creating ? 'POST' : 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(role) })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Could not save role.')
      setRoles((previous) => creating ? [...previous, result.role] : previous.map((item) => item.id === role.id ? result.role : item))
      loadAudit()
      if (creating) setShowRoleCreate(false)
    } catch (error) { setRoleError(error.message) } finally { setRoleBusy(false) }
  }
  const deleteRole = async (role) => {
    if (!window.confirm(`Remove role “${role.name}”?`)) return
    setRoleError('')
    try {
      const response = await fetch(`/api/roles/${role.id}`, { method: 'DELETE', credentials: 'same-origin' })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Could not remove role.')
      setRoles((previous) => previous.filter((item) => item.id !== role.id))
      loadAudit()
    } catch (error) { setRoleError(error.message) }
  }
  const downloadBackup = (backup, suffix = 'backup') => {
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `RecruitOS-${suffix}-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
  }
  const exportBackup = async () => {
    setBackupBusy(true); setBackupError(''); setBackupNotice('')
    try {
      const response = await fetch('/api/backup', { credentials: 'same-origin' })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Could not create a workspace backup.')
      downloadBackup({ ...result.backup, settings }, 'backup')
      setBackupNotice('Backup downloaded. Store it somewhere private; it contains candidate and document data.')
    } catch (error) { setBackupError(error.message) } finally { setBackupBusy(false) }
  }
  const restoreBackup = async (event) => {
    event.preventDefault()
    if (!restoreFile || !restoreConfirmed) return
    setBackupBusy(true); setBackupError(''); setBackupNotice('')
    try {
      const parsed = JSON.parse(await restoreFile.text())
      const imported = parsed.backup || parsed
      const currentResponse = await fetch('/api/backup', { credentials: 'same-origin' })
      const current = await readApiResponse(currentResponse)
      if (!currentResponse.ok) throw new Error(current.error || 'Could not create a safety backup before restore.')
      downloadBackup({ ...current.backup, settings }, 'pre-restore-safety')
      const response = await fetch('/api/backup/restore', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ backup: imported }) })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Could not restore this backup.')
      if (imported.settings) setSettings(imported.settings)
      setBackupNotice('Backup restored. Reloading the workspace…')
      window.setTimeout(() => window.location.reload(), 500)
    } catch (error) { setBackupError(error instanceof SyntaxError ? 'Choose a valid RecruitOS JSON backup.' : error.message) } finally { setBackupBusy(false) }
  }
  const selectedBillingPlan = billingPlans.find(plan => plan.code === billingPlanCode)
  const selectedBillingPrice = selectedBillingPlan ? Number(billingInterval === 'annual' ? selectedBillingPlan.annual_price_inr : selectedBillingPlan.monthly_price_inr) : 0
  const currentSubscriptionActive = billing?.subscription?.status === 'active' && billing?.subscription?.ends_at && new Date(billing.subscription.ends_at).getTime() > Date.now() && billingPlanCode === billing?.tenant?.plan_code

  const hierarchy = []
  const seenMembers = new Set()
  const addReports = (managerId, depth) => team.filter((member) => member.reportsToId === managerId).forEach((member) => {
    if (seenMembers.has(member.id)) return
    seenMembers.add(member.id); hierarchy.push({ member, depth }); addReports(member.id, depth + 1)
  })
  team.filter((member) => !team.some((person) => person.id === member.reportsToId)).forEach((member) => {
    if (seenMembers.has(member.id)) return
    seenMembers.add(member.id); hierarchy.push({ member, depth: 0 }); addReports(member.id, 1)
  })
  team.filter((member) => !seenMembers.has(member.id)).forEach((member) => { hierarchy.push({ member, depth: 0 }); addReports(member.id, 1) })
  return (
    <section className="panel settings-panel">
      {user.isOwner && <section className="panel" style={{marginBottom:24,padding:20}}>
        <div className="workspace-module-heading"><div><h2>Plan & Billing</h2><p>Review your subscription, usage and payment history.</p></div></div>
        {billingLoading && <p>Loading billing information…</p>}
        {billingError && <p role="alert" style={{color:'#b42318'}}>{billingError}</p>}
        {billingNotice && <p role="status" style={{color:'#067647'}}>{billingNotice}</p>}
        {billing && <div className="settings-grid">
          <div><strong>Current plan</strong><p>{billing.plan?.name || billing.tenant?.plan_code} · {billing.subscription?.status || 'No subscription'}</p></div>
          <div><strong>Subscription period</strong><p>{billing.subscription?.ends_at ? new Date(billing.subscription.ends_at).toLocaleDateString('en-IN') : '—'}</p></div>
          <div><strong>Seats</strong><p>{billing.usage?.seats?.used || 0} active · {billing.usage?.seats?.pendingInvitations || 0} pending / {billing.usage?.seats?.limit ?? 'Unlimited'}</p></div>
          <div><strong>AI credits</strong><p>{billing.usage?.ai?.remaining ?? 0} remaining of {billing.usage?.ai?.monthlyLimit ?? 0}</p></div>
          <div><strong>Storage</strong><p>{Math.round((billing.usage?.storage?.usedBytes || 0)/1048576)} MB used / {billing.usage?.storage?.limitBytes ? Math.round(billing.usage.storage.limitBytes/1048576)+' MB' : 'Unlimited'}</p></div>
          <div><strong>Active jobs / candidates</strong><p>{billing.usage?.activeJobs?.used || 0} / {billing.usage?.activeJobs?.limit ?? 'Unlimited'} jobs · {billing.usage?.candidates?.used || 0} / {billing.usage?.candidates?.limit ?? 'Unlimited'} candidates</p></div>
        </div>}
        <div style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'end',marginTop:16}}>
          <p style={{width:'100%'}}>Selected plan price: {selectedBillingPlan && selectedBillingPrice > 0 ? '₹'+selectedBillingPrice.toLocaleString('en-IN')+(billingInterval==='annual'?' / year':' / month') : 'No checkout price configured for this interval.'}</p>
          <label>Plan<select value={billingPlanCode} onChange={e=>setBillingPlanCode(e.target.value)} disabled={billingBusy}><option value="">Select plan</option>{billingPlans.map(plan=><option key={plan.code} value={plan.code}>{plan.name} — ₹{Number(plan.monthly_price_inr||0).toLocaleString('en-IN')}/month</option>)}</select></label>
          <label>Billing<select value={billingInterval} onChange={e=>setBillingInterval(e.target.value)} disabled={billingBusy}><option value="monthly">Monthly</option><option value="annual">Annual</option></select></label>
          <label>Mobile number<input value={billingPhone} onChange={e=>setBillingPhone(e.target.value.replace(/\D/g,'').slice(-10))} placeholder="10-digit phone" inputMode="numeric" /></label>
          <button className="primary-button" disabled={billingBusy||billingLoading||!billingPlanCode||billingPhone.length!==10||!selectedBillingPrice||currentSubscriptionActive} onClick={async()=>{
            setBillingBusy(true);setBillingError('');setBillingNotice('')
            try {
              const response=await fetch('/api/subscription/checkout',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({planCode:billingPlanCode,billingInterval,phone:billingPhone})})
              const result=await readApiResponse(response)
              if(!response.ok) throw new Error(result.error||'Checkout could not be started.')
              if(!window.Cashfree){await new Promise((resolve,reject)=>{const existing=document.querySelector('script[data-cashfree-sdk]');if(existing){existing.addEventListener('load',resolve,{once:true});existing.addEventListener('error',reject,{once:true});return}const script=document.createElement('script');script.src='https://sdk.cashfree.com/js/v3/cashfree.js';script.async=true;script.dataset.cashfreeSdk='true';script.onload=resolve;script.onerror=()=>reject(new Error('Cashfree checkout SDK could not be loaded.'));document.head.appendChild(script)})}
              if(!window.Cashfree) throw new Error('Cashfree checkout SDK is unavailable.')
              const cashfree=window.Cashfree({mode:result.environment==='production'?'production':'sandbox'})
              setBillingNotice('Opening secure Cashfree checkout…')
              await cashfree.checkout({paymentSessionId:result.paymentSessionId,redirectTarget:'_self'})
            } catch(error){setBillingError(error.message||'Checkout could not be started.')}
            finally{setBillingBusy(false)}
          }}>{billingBusy?'Starting checkout…':currentSubscriptionActive?'Current plan active':'Upgrade / Renew with Cashfree'}</button>
        </div>
        <div style={{marginTop:18}}><h3>Request plan change</h3><p>Submit an upgrade/downgrade request for Platform Admin review, or use checkout to pay immediately.</p><label>Message<textarea rows="2" maxLength="500" value={planRequestMessage} onChange={e=>setPlanRequestMessage(e.target.value)} placeholder="Optional details for the admin" /></label><button className="secondary-button" disabled={planRequestBusy||!billingPlanCode} onClick={submitPlanRequest}>Submit plan change request</button>
          <div className="table-wrap" style={{marginTop:12}}><table><thead><tr><th>Plan</th><th>Billing</th><th>Status</th><th>Requested</th><th>Admin notes</th><th>Action</th></tr></thead><tbody>
            {planRequests.map(request=><tr key={request.id}><td>{request.requested_plan_code}</td><td>{request.billing_interval}</td><td>{request.status}</td><td>{new Date(request.created_at).toLocaleDateString('en-IN')}</td><td>{request.admin_notes||'—'}</td><td>{request.status==='pending'?<button className="text-button" disabled={planRequestBusy} onClick={()=>cancelPlanRequest(request)}>Cancel</button>:'—'}</td></tr>)}
            {!planRequests.length&&<tr><td colSpan="6">No plan-change requests.</td></tr>}
          </tbody></table></div>
        </div>
        <div style={{marginTop:18}}><h3>Payment history</h3><div className="table-wrap"><table><thead><tr><th>Date</th><th>Plan</th><th>Amount</th><th>Status</th><th>Order</th></tr></thead><tbody>
          {billingPayments.map(payment=><tr key={payment.id}><td>{new Date(payment.created_at).toLocaleDateString('en-IN')}</td><td>{payment.plan_code} ({payment.billing_interval})</td><td>{payment.currency} {Number(payment.amount_inr).toLocaleString('en-IN')}</td><td>{payment.status}</td><td><code>{payment.order_id}</code></td></tr>)}
          {!billingPayments.length&&<tr><td colSpan="5">No payment history yet.</td></tr>}
        </tbody></table></div></div>
      </section>}
      <div className="workspace-module-heading"><div><h2>Workspace preferences</h2><p>Set the defaults used across this workspace.</p></div></div>
      <div className="settings-grid">
        <label>Workspace name<input name="workspace" value={settings.workspace} onChange={update} /></label>
        <label>Agency legal name<input name="legalName" value={settings.legalName || ''} onChange={update} placeholder="Used in document templates" /></label>
        <label>Business address<input name="businessAddress" value={settings.businessAddress || ''} onChange={update} placeholder="Supplier address" /></label>
        <label>GSTIN<input name="gstin" value={settings.gstin || ''} onChange={update} placeholder="Optional" /></label>
        <label>Bank / remittance details<input name="bankDetails" value={settings.bankDetails || ''} onChange={update} placeholder="Account name, number and IFSC" /></label>
        <label>Default invoice payment terms<input name="paymentTerms" value={settings.paymentTerms || ''} onChange={update} placeholder="e.g. due within 30 days" /></label>
        <label>Time zone<select name="timezone" value={settings.timezone} onChange={update}><option>Asia/Kolkata</option><option>UTC</option><option>Asia/Dubai</option><option>Europe/London</option><option>America/New_York</option></select></label>
        <label>Financial year<select name="fiscalYear" value={settings.fiscalYear} onChange={update}><option>April – March</option><option>January – December</option><option>July – June</option></select></label>
        <label>Default currency<select name="currency" value={settings.currency} onChange={update}><option>INR (₹)</option><option>USD ($)</option><option>EUR (€)</option><option>GBP (£)</option></select></label>
        <label>Email notifications<select name="notifications" value={settings.notifications} onChange={update}><option>Daily summary</option><option>Important updates only</option><option>Weekly summary</option><option>Off</option></select></label>
        <label>Follow-up reminder<select name="followUpReminder" value={settings.followUpReminder} onChange={update}><option>1 day before</option><option>2 days before</option><option>1 week before</option><option>Off</option></select></label>
      </div>
      <div className="settings-actions"><span>{settingsError || (saved ? 'Agency defaults saved to the shared workspace.' : 'Save these agency defaults for all permitted team members.')}</span><button className="primary-button" onClick={saveSettings}>Save preferences</button></div>
      <section className="team-access-section">
        <section className="team-access-section" style={{marginBottom:24}}>
          <div className="workspace-module-heading"><div><h2>Team invitations</h2><p>Invite team members by email. Invitations expire after seven days.</p></div></div>
          {inviteNotice && <p role="status" style={{color:'#067647',overflowWrap:'anywhere'}}>{inviteNotice}</p>}
          {inviteShareLink && <div className="invite-share-actions"><code>{inviteShareLink}</code><button type="button" className="secondary-button" onClick={async () => { try { await navigator.clipboard.writeText(inviteShareLink); setInviteNotice('Invitation acceptance link copied. Share it securely with the invited member.') } catch { setTeamError('Clipboard access was blocked. Copy the invitation link manually from the field above.') } }}>Copy acceptance link</button></div>}
          <form onSubmit={sendTeamInvitation} style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'end'}}>
            <label>Email<input type="email" required value={inviteEmail} onChange={event=>{setInviteEmail(event.target.value);setInviteShareLink('')}} placeholder="colleague@agency.com" /></label>
            <label>Role<select value={inviteRoleId} onChange={event=>{setInviteRoleId(event.target.value);setInviteShareLink('')}}><option value="">Choose role</option>{roles.filter(role=>role.id!=='owner').map(role=><option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
            <button className="primary-button" type="submit" disabled={inviteBusy||!inviteEmail||!roles.some(role=>role.id===inviteRoleId&&role.id!=='owner')}>{inviteBusy?'Sending…':'Send invitation'}</button>
          </form>
          <div className="table-wrap" style={{marginTop:14}}><table><thead><tr><th>Email</th><th>Role</th><th>Status</th><th>Expires</th><th>Action</th></tr></thead><tbody>
            {invitations.map(invitation=><tr key={invitation.id}><td>{invitation.email}</td><td>{roles.find(role=>role.id===invitation.app_role_id)?.name||invitation.role_code}</td><td>{invitation.status}</td><td>{invitation.expires_at?new Date(invitation.expires_at).toLocaleDateString('en-IN'):'—'}</td><td>{invitation.status==='pending'?<button className="text-button" onClick={()=>revokeInvitation(invitation)}>Revoke</button>:'—'}</td></tr>)}
            {!invitations.length&&<tr><td colSpan="5">No invitations yet.</td></tr>}
          </tbody></table></div>
        </section>
        <div className="workspace-module-heading"><div><h2>Team hierarchy</h2><p>Set each member’s role and reporting manager.</p></div></div>
        <div className="team-access-note">Manage active team members below. Invitations are delivered by email when configured, otherwise a token is shown for secure manual sharing. Role and access changes appear after the member refreshes.</div>
        {teamError && <div className="document-error" role="alert">{teamError}</div>}
        <div className="team-access-list">{hierarchy.map(({ member, depth }) => <div className="team-access-row" key={member.id}><div className="team-member-identity" style={{ paddingLeft: depth * 18 }}><strong>{member.name}{member.isOwner ? ' · Owner' : ''}</strong><span>{member.email}</span></div><select aria-label={`Role for ${member.name}`} value={member.roleId} disabled={member.isOwner} onChange={(event) => updateMember(member, { roleId: event.target.value })}>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select><select aria-label={`Manager for ${member.name}`} value={member.reportsToId || ''} disabled={member.isOwner} onChange={(event) => updateMember(member, { reportsToId: event.target.value || null })}><option value="">No manager</option>{team.filter((person) => person.id !== member.id && person.active).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select><span className="team-access-status">{member.active ? 'Active' : 'Disabled'}</span>{!member.isOwner && <button className="text-button" onClick={() => removeMember(member)}>Remove</button>}</div>)}{!team.length && <small>{teamBusy ? 'Loading team…' : 'No team accounts found.'}</small>}</div>
        <form className="team-access-add" onSubmit={addMember}><input aria-label="Member name" placeholder="Full name" value={memberName} onChange={(event) => setMemberName(event.target.value)} required /><input aria-label="Member email" type="email" placeholder="Work email" value={memberEmail} onChange={(event) => setMemberEmail(event.target.value)} required /><input aria-label="Temporary password" type="password" placeholder="Temporary password (12+ chars)" minLength={12} value={memberPassword} onChange={(event) => setMemberPassword(event.target.value)} required /><select aria-label="Member role" value={memberRoleId} onChange={(event) => setMemberRoleId(event.target.value)}>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select><select aria-label="Reports to" value={memberManagerId} onChange={(event) => setMemberManagerId(event.target.value)}><option value="">No manager</option>{team.filter((person) => person.active).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select><button className="secondary-button" type="submit" disabled={teamBusy || !roles.length}>Add member</button></form>
      </section>
      {user.isOwner && <section className="role-manager-section"><div className="workspace-module-heading"><div><h2>Owner-managed roles</h2><p>Choose modules and edit rights for each team role.</p></div><button className="secondary-button" onClick={() => setShowRoleCreate((value) => !value)}>{showRoleCreate ? 'Cancel' : '+ New role'}</button></div>{roleError && <div className="document-error" role="alert">{roleError}</div>}<div className="role-manager-list">{roles.map((role) => <RoleEditor key={role.id} role={role} modules={roleModuleOptions} busy={roleBusy} onSave={(draft) => saveRole(draft)} onDelete={() => deleteRole(role)} />)}</div>{showRoleCreate && <RoleEditor creating modules={roleModuleOptions} busy={roleBusy} onSave={(draft) => saveRole(draft, true)} onCancel={() => setShowRoleCreate(false)} />}</section>}
      {user.isOwner && <section className="role-manager-section audit-history-section"><div className="workspace-module-heading"><div><h2>Audit history</h2><p>Critical changes show the actor, record and changed field names; personal field values are not copied into this log.</p></div><button className="secondary-button" onClick={loadAudit}>Refresh history</button></div>{auditError && <div className="document-error" role="alert">{auditError}</div>}{auditEvents.length ? <div className="table-wrap"><table className="workspace-register-table"><thead><tr><th>WHEN</th><th>WHO</th><th>ACTION</th><th>RECORD</th><th>FIELDS</th></tr></thead><tbody>{auditEvents.map((entry) => <tr key={entry.id}><td>{new Date(entry.at).toLocaleString('en-IN')}</td><td>{entry.actorName || 'System'}</td><td>{entry.action}</td><td>{entry.entityType} · {entry.entityId}</td><td>{(entry.changedFields || []).join(', ') || '—'}</td></tr>)}</tbody></table></div> : <div className="related-empty">{auditError ? 'Audit history is unavailable.' : 'No audited changes yet.'}</div>}</section>}
      {user.isOwner && <section className="role-manager-section"><div className="workspace-module-heading"><div><h2>Backup and restore</h2><p>Download a private copy of workspace records and documents, or restore a compatible RecruitOS backup.</p></div><button className="secondary-button" onClick={exportBackup} disabled={backupBusy}>{backupBusy ? 'Working…' : 'Download backup'}</button></div><div className="team-access-note">Backups contain sensitive candidate, client and document data. Keep the downloaded file in a secure location. Restoring replaces the current workspace records, documents and role definitions; accounts and sign-in sessions remain in place. A safety backup downloads before restoration.</div>{backupError && <div className="document-error" role="alert">{backupError}</div>}{backupNotice && <div className="team-access-note" role="status">{backupNotice}</div>}<form className="team-access-add" onSubmit={restoreBackup}><input type="file" accept="application/json,.json" aria-label="RecruitOS backup file" onChange={(event) => { setRestoreFile(event.target.files?.[0] || null); setRestoreConfirmed(false) }} /><label><input type="checkbox" checked={restoreConfirmed} onChange={(event) => setRestoreConfirmed(event.target.checked)} /> I understand this replaces current workspace records and documents.</label><button className="secondary-button" type="submit" disabled={backupBusy || !restoreFile || !restoreConfirmed}>{backupBusy ? 'Working…' : 'Restore backup'}</button></form></section>}
    </section>
  )
}

function RoleEditor({ role, creating = false, modules, busy, onSave, onDelete, onCancel }) {
  const [draft, setDraft] = useState(() => role ? { ...role, canApproveFinance: typeof role.canApproveFinance === 'boolean' ? role.canApproveFinance : Boolean(role.builtIn && ['owner', 'super-admin', 'finance-manager'].includes(role.id)), canApproveAgreements: typeof role.canApproveAgreements === 'boolean' ? role.canApproveAgreements : Boolean(role.builtIn && ['owner', 'super-admin'].includes(role.id)) } : { name: '', description: '', modules: ['Dashboard'], canEdit: true, canManageTeam: false, canApproveFinance: false, canApproveAgreements: false })
  const lockedOwner = role?.id === 'owner'
  const canToggleFinanceApproval = !lockedOwner && draft.canEdit && draft.modules.includes('Invoices')
  const canToggleAgreementApproval = !lockedOwner && draft.canEdit && draft.modules.includes('Agreements')
  const setField = (key, value) => setDraft((previous) => ({ ...previous, [key]: value }))
  const toggleModule = (module) => setDraft((previous) => { const removing = previous.modules.includes(module); return { ...previous, modules: removing ? previous.modules.filter((item) => item !== module) : [...previous.modules, module], ...(removing && module === 'Agreements' ? { canApproveAgreements: false } : {}), ...(removing && module === 'Invoices' ? { canApproveFinance: false } : {}) } })
  return <form className="role-editor" onSubmit={(event) => { event.preventDefault(); onSave(draft) }}>
    <div className="role-editor-heading"><strong>{creating ? 'Create role' : draft.name}</strong>{role?.builtIn && <span>Standard role · owner editable</span>}</div>
    <div className="role-editor-fields"><label>Role name<input required maxLength={80} value={draft.name} onChange={(event) => setField('name', event.target.value)} /></label><label>Description<input maxLength={240} value={draft.description || ''} onChange={(event) => setField('description', event.target.value)} /></label></div>
    <div className="role-module-grid">{modules.map((module) => <label key={module}><input type="checkbox" checked={draft.modules.includes(module)} disabled={lockedOwner} onChange={() => toggleModule(module)} />{module}</label>)}</div>
    <div className="role-permission-toggles"><label><input type="checkbox" checked={draft.canEdit} disabled={lockedOwner} onChange={(event) => setField('canEdit', event.target.checked)} />Can edit records</label><label><input type="checkbox" checked={draft.canManageTeam} disabled={lockedOwner || busy} onChange={(event) => setField('canManageTeam', event.target.checked)} />Can manage team accounts</label><label><input type="checkbox" checked={Boolean(draft.canApproveFinance)} disabled={(!canToggleFinanceApproval && !draft.canApproveFinance) || busy} onChange={(event) => setField('canApproveFinance', event.target.checked)} />Can approve and issue invoices and credit/debit notes</label>{!canToggleFinanceApproval && !lockedOwner && <small>Enable invoice access and record editing before granting finance approval.</small>}<label><input type="checkbox" checked={Boolean(draft.canApproveAgreements)} disabled={(!canToggleAgreementApproval && !draft.canApproveAgreements) || busy} onChange={(event) => setField('canApproveAgreements', event.target.checked)} />Can approve agreements and activate revised terms</label>{!canToggleAgreementApproval && !lockedOwner && <small>Enable Agreements access and record editing before granting agreement approval.</small>}{lockedOwner && <small>Owner permissions stay unrestricted.</small>}</div>
    <div className="role-editor-actions"><button className="primary-button" disabled={busy}>{creating ? 'Create role' : 'Save role'}</button>{creating ? <button type="button" className="secondary-button" onClick={onCancel}>Cancel</button> : role.id !== 'owner' && <button type="button" className="text-button" onClick={onDelete}>Remove role</button>}</div>
  </form>
}

function ReportsPanel({ requirements, candidates, interviews, placements, invoices, collections, recruiters, vendors, clients, collectionFollowUpsLog = [] }) {
  const [period, setPeriod] = useState('This month')
  const [reportNow] = useState(() => new Date())
  const [customStart, setCustomStart] = useState(() => [reportNow.getFullYear(), String(reportNow.getMonth() + 1).padStart(2, '0'), String(reportNow.getDate()).padStart(2, '0')].join('-'))
  const [customEnd, setCustomEnd] = useState(() => [reportNow.getFullYear(), String(reportNow.getMonth() + 1).padStart(2, '0'), String(reportNow.getDate()).padStart(2, '0')].join('-'))
  const reportBounds = (() => {
    const start = new Date(reportNow.getFullYear(), reportNow.getMonth(), 1)
    if (period === 'This week') { start.setDate(reportNow.getDate() - ((reportNow.getDay() + 6) % 7)); start.setHours(0, 0, 0, 0) }
    else if (period === 'This quarter') start.setMonth(Math.floor(reportNow.getMonth() / 3) * 3, 1)
    else if (period === 'This year') start.setMonth(0, 1)
    else if (period === 'Custom range') {
      const rangeStart = new Date(customStart + 'T00:00:00')
      const rangeEnd = new Date(customEnd + 'T00:00:00')
      rangeEnd.setDate(rangeEnd.getDate() + 1)
      return { start: rangeStart, end: rangeEnd }
    } else if (period === 'All time') return null
    return { start, end: new Date(reportNow.getFullYear(), reportNow.getMonth(), reportNow.getDate() + 1) }
  })()
  const inPeriod = (value) => {
    if (!reportBounds) return true
    if (!value) return false
    const date = new Date(String(value).slice(0, 10) + 'T00:00:00')
    return !Number.isNaN(date.getTime()) && date >= reportBounds.start && date < reportBounds.end
  }
  const periodInterviews = interviews.filter((item) => item.status === 'Scheduled' && inPeriod(item.date))
  const periodPlacements = placements.filter((item) => item.status === 'Joined' && inPeriod(item.joiningDate))
  const periodInvoices = invoices.filter((item) => inPeriod(item.issued))
  const periodCollections = collections.filter((item) => !item.voidedAt && item.status !== 'Voided' && inPeriod(item.receivedDate || item.createdAt))
  const reportToday = localDateString(reportNow)
  const latestFollowUpByInvoice = new Map()
  for (const followUp of [...collectionFollowUpsLog].sort((left, right) => new Date(left.contactedAt || left.createdAt || 0) - new Date(right.contactedAt || right.createdAt || 0))) latestFollowUpByInvoice.set(String(followUp.invoiceId), followUp)
  const collectionFollowUpsDue = [...latestFollowUpByInvoice.values()].filter((followUp) => {
    const invoice = invoices.find((item) => String(item.id) === String(followUp.invoiceId))
    return Boolean(invoice && ['Sent', 'Partially Paid', 'Overdue'].includes(invoice.status) && followUp.nextFollowUpDate && followUp.nextFollowUpDate <= reportToday
      && Math.max(0, invoiceAdjustedTotal(invoice) - invoiceCollectedAmount(invoice, collections)) > 0.009)
  })
  const closedRequirements = requirements.filter((item) => ['Closed', 'Filled'].includes(item.status)).length
  const requirementClosureRate = requirements.length ? Math.round(closedRequirements / requirements.length * 100) : 0
  const placedCandidateIds = new Set(placements.filter((item) => item.status === 'Joined' && inPeriod(item.joiningDate)).map((item) => String(item.candidateId || item.candidate)))
  const candidateConversionRate = candidates.length ? Math.round(placedCandidateIds.size / candidates.length * 100) : 0
  const timeToHireDays = periodPlacements.map((placement) => {
    const requirement = requirements.find((item) => String(item.id) === String(placement.requirementId))
    const start = requirement?.createdAt || requirement?.createdDate
    if (!start || !placement.joiningDate) return null
    const days = Math.floor((new Date(placement.joiningDate + 'T00:00:00') - new Date(String(start).slice(0, 10) + 'T00:00:00')) / 86_400_000)
    return Number.isFinite(days) && days >= 0 ? days : null
  }).filter((days) => days !== null)
  const averageTimeToHire = timeToHireDays.length ? Math.round(timeToHireDays.reduce((sum, days) => sum + days, 0) / timeToHireDays.length) : '—'
  const metrics = [
    ['Open requirements', requirements.filter((item) => ['Active', 'In Progress', 'Candidates Submitted', 'Interview', 'Offer'].includes(item.status)).length, 'Current roles · workspace wide'],
    ['Candidate pipeline', candidates.filter((item) => !['Placed', 'Rejected'].includes(item.status)).length, 'In progress · workspace wide'],
    ['Interviews scheduled', periodInterviews.length, period],
    ['Successful placements', periodPlacements.length, period],
    ['Requirement closure rate', requirementClosureRate, `${closedRequirements} closed of ${requirements.length} total roles (%)`],
    ['Candidate-to-placement conversion', candidateConversionRate, `${placedCandidateIds.size} placed candidates of ${candidates.length} profiles (%)`],
    ['Average time to hire', averageTimeToHire, timeToHireDays.length ? `${timeToHireDays.length} placements with linked requirement dates (days)` : 'Needs linked requirement and joining dates'],
    ['Invoices outstanding', periodInvoices.filter((item) => !['Paid', 'Credited'].includes(item.status)).length, `${periodInvoices.length} issued in range`],
    ['Collections received', periodCollections.reduce((sum, item) => sum + (Number(item.received) || 0), 0), `${period} receipts (₹)`],
    ['Collection follow-ups due', collectionFollowUpsDue.length, 'Latest invoice action overdue or due today'],
    ['Active recruiters', recruiters.filter((item) => item.status === 'Active').length, 'Current roster'],
    ['Active vendors', vendors.filter((item) => item.status === 'Active').length, 'Current partners'],
  ]
  const maxValue = Math.max(1, ...metrics.map(([, value]) => Number(value) || 0))
  const summaryRows = [['Hiring demand', requirements.length + ' total roles', requirements.filter((item) => ['Active', 'In Progress', 'Candidates Submitted', 'Interview', 'Offer'].includes(item.status)).length + ' active'], ['Talent pipeline', candidates.length + ' candidate profiles', candidates.filter((item) => item.status === 'Interview').length + ' at interview'], ['Revenue operations', '₹' + periodInvoices.reduce((sum, item) => sum + invoiceAdjustedTotal(item), 0).toLocaleString('en-IN') + ' invoiced in range', '₹' + periodCollections.reduce((sum, item) => sum + (Number(item.received) || 0), 0).toLocaleString('en-IN') + ' received in range'], ['Partner network', recruiters.length + ' recruiters', vendors.length + ' vendors']]
  const recruiterPerformance = recruiters.map((recruiter) => {
    const joined = periodPlacements.filter((placement) => placement.recruiterId ? String(placement.recruiterId) === String(recruiter.id) : placement.recruiter === recruiter.name)
    const assignedCandidates = candidates.filter((candidate) => candidate.recruiterId ? String(candidate.recruiterId) === String(recruiter.id) : candidate.recruiter === recruiter.name).length
    const submissionCount = candidates.reduce((sum, candidate) => sum + ((candidate.recruiterId ? String(candidate.recruiterId) === String(recruiter.id) : candidate.recruiter === recruiter.name) ? (candidate.submissions || []).length : 0), 0)
    const paidIncentive = (recruiter.incentives || []).filter((item) => item.status === 'Paid' && inPeriod(item.paidAt)).reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
    return { recruiter, assignedCandidates, submissionCount, joined: joined.length, fees: joined.reduce((sum, placement) => sum + (Number(placement.fee) || 0), 0), incentive: joined.length * (Number(recruiter.incentivePerPlacement) || 0), paidIncentive }
  })
  const clientPerformance = clients.map((client) => {
    const clientInvoices = periodInvoices.filter((invoice) => invoice.clientId ? String(invoice.clientId) === String(client.id) : invoice.client === client.company)
    const received = periodCollections.filter((receipt) => receipt.clientId ? String(receipt.clientId) === String(client.id) : receipt.client === client.company).reduce((sum, receipt) => sum + (Number(receipt.received) || 0), 0)
    const joined = periodPlacements.filter((placement) => placement.clientId ? String(placement.clientId) === String(client.id) : placement.client === client.company).length
    return { client, invoiceCount: clientInvoices.length, invoiceValue: clientInvoices.reduce((sum, invoice) => sum + invoiceAdjustedTotal(invoice), 0), received, joined }
  }).filter((item) => item.invoiceCount || item.received || item.joined)
  const vendorPerformance = vendors.map((vendor) => {
    const submitted = candidates.filter((candidate) => (candidate.vendorId && String(candidate.vendorId) === String(vendor.id)) || candidate.vendorName === vendor.name).length
    const joined = periodPlacements.filter((placement) => (placement.vendorId && String(placement.vendorId) === String(vendor.id)) || placement.vendor === vendor.name)
    const fees = joined.reduce((sum, placement) => sum + (Number(placement.fee) || 0), 0)
    return { vendor, submitted, joined: joined.length, fees, estimatedCommission: fees * (Number(vendor.commissionRate) || 0) / 100 }
  }).filter((item) => item.submitted || item.joined)
  const reportExportRows = [
    ['Metric', 'Value', 'Details'],
    ...metrics.map(([label, value, detail]) => [label, value, detail]),
    [], ['Recruiter productivity', 'Assigned candidates', 'Candidate submissions', 'Joined placements', 'Target', 'Placement fees', 'Estimated incentive', 'Paid incentive'],
    ...recruiterPerformance.map(({ recruiter, assignedCandidates, submissionCount, joined, fees, incentive, paidIncentive }) => [recruiter.name, assignedCandidates, submissionCount, joined, recruiter.monthlyTarget || '', fees, incentive, paidIncentive]),
    [], ['Client account performance', 'Invoices', 'Invoiced', 'Received', 'Joined placements'],
    ...clientPerformance.map(({ client, invoiceCount, invoiceValue, received, joined }) => [client.company, invoiceCount, invoiceValue, received, joined]),
    [], ['Vendor contribution', 'Candidate submissions', 'Joined placements', 'Placement fees', 'Estimated commission'],
    ...vendorPerformance.map(({ vendor, submitted, joined, fees, estimatedCommission }) => [vendor.name, submitted, joined, fees, estimatedCommission]),
  ]
  return (
    <section className="reports-module">
      <div className="reports-heading"><div><h2>Business performance</h2><p>Time based metrics use dated records; roster and pipeline counts are workspace wide.</p></div><div className="reports-actions"><select aria-label="Report period" value={period} onChange={(event) => setPeriod(event.target.value)}>{['This week', 'This month', 'This quarter', 'This year', 'Custom range', 'All time'].map((range) => <option key={range}>{range}</option>)}</select>{period === 'Custom range' && <><input aria-label="Report start date" type="date" value={customStart} onChange={(event) => { setCustomStart(event.target.value); if (event.target.value > customEnd) setCustomEnd(event.target.value) }} /><input aria-label="Report end date" type="date" min={customStart} value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} /></>}<button className="secondary-button" onClick={() => downloadCsv('RecruitOS-performance-report.csv', reportExportRows)}>↓ Download CSV</button></div></div>
      <div className="reports-grid">{metrics.map(([label, value, detail]) => <div className="report-card panel" key={label}><span>{label}</span><strong>{Number(value).toLocaleString('en-IN')}</strong><small>{detail}</small><div className="report-bar"><i style={{ width: Math.max(5, (Number(value) / maxValue) * 100) + '%' }} /></div></div>)}</div>
      <div className="panel report-summary"><div className="workspace-module-heading"><div><h2>Recruitment activity</h2><p>{period} view</p></div></div><div className="report-activity">{summaryRows.map(([label, total, sub]) => <div className="report-activity-row" key={label}><strong>{label}</strong><span>{total}</span><small>{sub}</small></div>)}</div></div>
      <div className="panel report-summary"><div className="workspace-module-heading"><div><h2>Recruiter productivity</h2><p>Joined placements, fees and estimated incentive · {period}</p></div></div><div className="table-wrap"><table className="workspace-register-table"><thead><tr><th>RECRUITER</th><th>ASSIGNED</th><th>SUBMISSIONS</th><th>JOINED</th><th>TARGET</th><th>PLACEMENT FEES</th><th>EST. INCENTIVE</th><th>PAID INCENTIVE</th></tr></thead><tbody>{recruiterPerformance.map(({ recruiter, assignedCandidates, submissionCount, joined, fees, incentive, paidIncentive }) => <tr key={recruiter.id}><td>{recruiter.name}</td><td>{assignedCandidates}</td><td>{submissionCount}</td><td>{joined}</td><td>{recruiter.monthlyTarget ? joined + ' / ' + recruiter.monthlyTarget : 'Not set'}</td><td>₹{fees.toLocaleString('en-IN')}</td><td>₹{incentive.toLocaleString('en-IN')}</td><td>₹{paidIncentive.toLocaleString('en-IN')}</td></tr>)}</tbody></table></div></div>
      <div className="panel report-summary"><div className="workspace-module-heading"><div><h2>Client account performance</h2><p>Invoices and received amounts are matched to the client register · {period}</p></div></div><div className="table-wrap"><table className="workspace-register-table"><thead><tr><th>CLIENT</th><th>INVOICES</th><th>INVOICED</th><th>RECEIVED</th><th>JOINED</th></tr></thead><tbody>{clientPerformance.map(({ client, invoiceCount, invoiceValue, received, joined }) => <tr key={client.id}><td>{client.company}</td><td>{invoiceCount}</td><td>₹{invoiceValue.toLocaleString('en-IN')}</td><td>₹{received.toLocaleString('en-IN')}</td><td>{joined}</td></tr>)}{!clientPerformance.length && <tr><td colSpan="5">No linked client activity for this period.</td></tr>}</tbody></table></div></div>
      <div className="panel report-summary"><div className="workspace-module-heading"><div><h2>Vendor contribution</h2><p>Candidate submissions and joined placement fees · {period}</p></div></div><div className="table-wrap"><table className="workspace-register-table"><thead><tr><th>VENDOR</th><th>SUBMISSIONS</th><th>JOINED</th><th>PLACEMENT FEES</th><th>EST. COMMISSION</th></tr></thead><tbody>{vendorPerformance.map(({ vendor, submitted, joined, fees, estimatedCommission }) => <tr key={vendor.id}><td>{vendor.name}</td><td>{submitted}</td><td>{joined}</td><td>₹{fees.toLocaleString('en-IN')}</td><td>₹{estimatedCommission.toLocaleString('en-IN')}</td></tr>)}{!vendorPerformance.length && <tr><td colSpan="5">No linked vendor activity for this period.</td></tr>}</tbody></table></div></div>
    </section>
  )
}


function agreementTerms(record) {
  return {
    agreement: record.agreement || '', client: record.client || '', clientId: record.clientId || '', clientAddress: record.clientAddress || '', clientGstin: record.clientGstin || '', currency: record.currency || 'INR', type: record.type || '',
    feeModel: record.feeModel || '', feeRate: Number(record.feeRate) || 0, fixedFee: Number(record.fixedFee) || 0,
    retainerAmount: Number(record.retainerAmount) || 0, shortlistAmount: Number(record.shortlistAmount) || 0,
    completionAmount: Number(record.completionAmount) || 0, staffingRate: Number(record.staffingRate) || 0,
    staffingUnit: record.staffingUnit || '', paymentTerms: record.paymentTerms || '',
    replacementDays: Number(record.replacementDays) || 0, noticePeriod: record.noticePeriod || '',
    startDate: record.startDate || '', endDate: record.endDate || '', value: Number(record.value) || 0,
    status: record.status || '',
  }
}

function daysUntilDate(value, today) {
  if (!value) return null
  const target = new Date(value + 'T00:00:00')
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  if (Number.isNaN(target.getTime())) return null
  return Math.ceil((target.getTime() - start.getTime()) / 86_400_000)
}
function localDateString(date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
function WorkspaceModules({ activePage, workspaceData, setWorkspaceData, settings, setSettings, requirements, candidates, setCandidates, interviews, clients = [], documents, setDocuments, documentsReady, user }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')
  const [modulePages, setModulePages] = useState({})
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({})
  const [formOpen, setFormOpen] = useState(false)
  const [formError, setFormError] = useState('')
  const [voidingReceipt, setVoidingReceipt] = useState(null)
  const [voidReason, setVoidReason] = useState('')
  const [voidError, setVoidError] = useState('')
  const [followUpDraft, setFollowUpDraft] = useState({ invoiceId: '', outcome: 'No Answer', note: '', nextFollowUpDate: '', promisedPaymentDate: '' })
  const [followUpError, setFollowUpError] = useState('')
  const [followUpNotice, setFollowUpNotice] = useState('')
  const [moduleToday] = useState(() => new Date())
  const [expanded, setExpanded] = useState(null)
  const [candidateSearch, setCandidateSearch] = useState('')
  const [candidatePickerOpen, setCandidatePickerOpen] = useState(false)
  const config = configs[activePage]
  const tabDocumentTypes = { Agreements: 'Client Agreement', Candidates: 'Candidate CV', Placements: 'Placement Offer Letter', Invoices: 'Invoice', Vendors: 'Vendor Agreement' }[activePage]
  const rows = workspaceData[activePage] || EMPTY_ROWS
  const recruiters = workspaceData.Recruiters || EMPTY_ROWS
  const collectionFollowUpEvents = workspaceData.CollectionFollowUps || EMPTY_ROWS
  const outstandingFollowUpInvoices = (workspaceData.Invoices || EMPTY_ROWS).filter((invoice) => ['Sent', 'Partially Paid', 'Overdue'].includes(invoice.status)
    && Math.max(0, invoiceAdjustedTotal(invoice) - invoiceCollectedAmount(invoice, rows)) > 0.009)
  const codePrefixes = { Agreements: 'AGR', Placements: 'PLC', Collections: 'COL', Recruiters: 'RCR', Vendors: 'VND' }
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return rows.filter((item) => (!query || Object.values(item).some((value) => String(value ?? '').toLowerCase().includes(query))) &&
      (filter === 'All' || item.status === filter))
  }, [rows, search, filter])
  const pageSize = 25
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const page = modulePages[activePage] || 1
  const setPage = (nextPage) => setModulePages((pages) => ({ ...pages, [activePage]: typeof nextPage === 'function' ? nextPage(pages[activePage] || 1) : nextPage }))
  const currentPage = Math.min(page, pageCount)
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  if (activePage === 'Reports') return <ReportsPanel requirements={requirements} candidates={candidates} interviews={interviews} placements={workspaceData.Placements} invoices={workspaceData.Invoices} collections={workspaceData.Collections} recruiters={workspaceData.Recruiters} vendors={workspaceData.Vendors} clients={clients} collectionFollowUpsLog={collectionFollowUpEvents} />
  if (activePage === 'Settings') return <SettingsPanel settings={settings} setSettings={setSettings} user={user} />

  const statuses = config.fields.find(([key]) => key === 'status')?.[4] || []
  const pendingCount = rows.filter((item) => ['Pending', 'Draft', 'Overdue', 'Offer Extended', 'On Leave'].includes(item.status)).length
  const totalAmount = activePage === 'Invoices' ? rows.reduce((sum, item) => sum + invoiceAdjustedTotal(item), 0) : activePage === 'Collections' ? rows.filter((item) => !item.voidedAt && item.status !== 'Voided').reduce((sum, item) => sum + (Number(item.received) || 0), 0) : rows.reduce((sum, item) => sum + (Number(item.amount || item.fee || item.commission || item.value) || 0), 0)
  const openForm = (item = null) => {
    setEditing(item)
    const initial = item ? { ...item } : Object.fromEntries(config.fields.map(([key, , type, , options]) => [key, type === 'select' ? options[0] : '']))
    if (!item && activePage === 'Agreements') { initial.status = 'Draft'; initial.currency = settings.currency || 'INR' }
    if (activePage === 'Placements' && !item && !initial.offerChecklist) initial.offerChecklist = 'Offer letter, Compensation details, Joining date confirmation, ID proof, Education documents, Background verification, Employment agreement'
    if (activePage === 'Placements' && Array.isArray(initial.offerChecklist)) initial.offerChecklist = initial.offerChecklist.map((entry) => typeof entry === 'string' ? entry : entry.label).join(', ')
    if (item && activePage === 'Placements' && !item.candidateId) initial.candidateId = candidates.find((person) => person.name === item.candidate)?.id || ''
    if (!item && activePage === 'Invoices') initial.invoice = nextInvoiceNumber(rows)
    if (!item && activePage === 'Collections') { initial.receivedDate = localDateString(new Date()); initial.paymentMethod = 'Bank Transfer'; initial.allocations = []; initial.amount = '0.00' }
    if (!item && codePrefixes[activePage]) initial.recordCode = nextRecordCode(rows, codePrefixes[activePage])
    setCandidateSearch('')
    setCandidatePickerOpen(false)
    setForm(initial)
    setFormOpen(true)
  }
  const updateField = (event) => setForm((previous) => ({ ...previous, [event.target.name]: event.target.value }))
  const recordCollectionFollowUp = (event) => {
    event.preventDefault()
    setFollowUpError('')
    setFollowUpNotice('')
    if (user?.permissions?.canEdit === false) { setFollowUpError('You do not have permission to record collection follow-ups.'); return }
    const invoice = outstandingFollowUpInvoices.find((item) => String(item.id) === String(followUpDraft.invoiceId))
    if (!invoice) { setFollowUpError('Select an invoice with an outstanding balance.'); return }
    const client = invoice.clientId
      ? (clients.find((item) => String(item.id) === String(invoice.clientId)) || { id: invoice.clientId, company: invoice.client || '' })
      : clients.find((item) => item.company === invoice.client)
    if (!client) { setFollowUpError('The invoice must link to a client in this workspace.'); return }
    const today = localDateString(new Date())
    const validDate = (value) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false
      const parsed = new Date(value + 'T00:00:00.000Z')
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    }
    const note = String(followUpDraft.note || '').trim()
    if (note.length > 1000) { setFollowUpError('Follow-up notes must be 1,000 characters or fewer.'); return }
    if (followUpDraft.nextFollowUpDate && (!validDate(followUpDraft.nextFollowUpDate) || followUpDraft.nextFollowUpDate < today)) {
      setFollowUpError('Choose a valid next follow-up date today or later.'); return
    }
    if (followUpDraft.outcome === 'Promise to Pay') {
      if (!validDate(followUpDraft.promisedPaymentDate) || followUpDraft.promisedPaymentDate < today) { setFollowUpError('Enter a valid promised payment date today or later.'); return }
      if (!followUpDraft.nextFollowUpDate) { setFollowUpError('A payment promise needs a next follow-up date.'); return }
      if (followUpDraft.nextFollowUpDate < followUpDraft.promisedPaymentDate) { setFollowUpError('The next follow-up cannot be earlier than the promised payment date.'); return }
    } else if (followUpDraft.promisedPaymentDate) { setFollowUpError('A promised payment date is only used with Promise to Pay.'); return }
    if (['Disputed', 'Escalated'].includes(followUpDraft.outcome) && (note.length < 8 || !followUpDraft.nextFollowUpDate)) {
      setFollowUpError('Disputed or escalated collections need an 8-character reason and a next follow-up date.'); return
    }
    const followUp = {
      id: globalThis.crypto?.randomUUID?.() || 'CFU-' + Date.now() + '-' + Math.random().toString(36).slice(2),
      invoiceId: String(invoice.id),
      clientId: String(client.id),
      outcome: followUpDraft.outcome,
      note,
      nextFollowUpDate: followUpDraft.nextFollowUpDate || '',
      promisedPaymentDate: followUpDraft.outcome === 'Promise to Pay' ? followUpDraft.promisedPaymentDate : '',
    }
    setWorkspaceData((previous) => ({ ...previous, CollectionFollowUps: [...(previous.CollectionFollowUps || []), followUp] }))
    setFollowUpDraft({ invoiceId: '', outcome: 'No Answer', note: '', nextFollowUpDate: '', promisedPaymentDate: '' })
    setFollowUpNotice('Follow-up queued for server validation. The saved owner, contact time and audit history will appear after the save completes.')
  }
  const clientPlacements = workspaceData.Placements.filter((p) => p.status === 'Joined' && (!form.client || p.client === form.client))
  const candidateIdsFromPlacements = new Set(clientPlacements.flatMap((placement) => {
    if (placement.candidateId) return [placement.candidateId]
    return candidates.filter((person) => person.name === placement.candidate).map((person) => person.id)
  }))
  const legacyNames = form.candidateNames || (form.candidate ? (Array.isArray(form.candidate) ? form.candidate : form.candidate.split(', ')) : [])
  const selectedInvoiceCandidateIds = Array.isArray(form.candidateIds) && form.candidateIds.length
    ? form.candidateIds
    : candidates.filter((person) => legacyNames.includes(person.name)).map((person) => person.id)
  selectedInvoiceCandidateIds.forEach((id) => candidateIdsFromPlacements.add(id))
  const candidatesForClient = candidates.filter((person) => candidateIdsFromPlacements.has(person.id))
  const activeClientAgreements = (workspaceData.Agreements || []).filter((agreement) => agreement.status === 'Active' && (agreement.clientId ? String(agreement.clientId) === String(clients.find((client) => client.company === form.client)?.id) : agreement.client === form.client))
  const invoiceBillingModel = form.billingModel || 'Placement Fee'
  const invoiceLineSubtotal = (Array.isArray(form.lineItems) ? form.lineItems : []).reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const nonPlacementSubtotal = invoiceBillingModel === 'Retained Search'
    ? Number(form.milestoneAmount) || 0
    : invoiceBillingModel === 'Contract Staffing'
      ? (Number(form.staffingQuantity) || 0) * (Number(form.staffingRate) || 0)
      : 0
  const invoiceSubtotal = invoiceBillingModel === 'Placement Fee' ? (invoiceLineSubtotal > 0 ? invoiceLineSubtotal : Number(form.amount) || 0) : nonPlacementSubtotal
  const invoiceGst = invoiceSubtotal * (Number(form.taxRate) || 0) / 100
  const invoiceTds = invoiceSubtotal * (Number(form.tdsRate) || 0) / 100
  const invoiceTotal = invoiceSubtotal + invoiceGst - invoiceTds
  const matchingInvoiceCandidates = candidatesForClient.filter((person) => [person.name, person.recordCode, person.email, person.role].some((value) => (value || '').toLowerCase().includes(candidateSearch.trim().toLowerCase())))
  const allVisibleCandidatesSelected = matchingInvoiceCandidates.length > 0 && matchingInvoiceCandidates.every((person) => selectedInvoiceCandidateIds.includes(person.id))
  const getAgreementFeeLines = (candidateIds, currentForm) => {
    const agreement = activeClientAgreements.find((item) => String(item.id) === String(currentForm.agreementId))
    const agreementModel = agreement?.feeModel === 'Retained search' ? 'Retained Search' : agreement?.feeModel === 'Contract staffing' ? 'Contract Staffing' : 'Placement Fee'
    if (!agreement || agreementModel !== 'Placement Fee' || currentForm.billingModel && currentForm.billingModel !== 'Placement Fee') return []
    return candidateIds.map((candidateId) => {
      const candidate = candidates.find((person) => String(person.id) === String(candidateId))
      const placement = (workspaceData.Placements || []).find((item) => String(item.candidateId) === String(candidateId) || item.candidate === candidate?.name && item.client === currentForm.client)
      const previous = (currentForm.lineItems || []).find((item) => String(item.candidateId) === String(candidateId))
      const calculated = agreement.feeModel === 'Fixed fee per placement' ? Number(agreement.fixedFee) || 0 : agreement.feeModel === 'Contingency percentage' ? (Number(placement?.offerAmount) || 0) * (Number(agreement.feeRate) || 0) / 100 : 0
      return { candidateId, candidateName: candidate?.name || '', candidateCode: candidate?.recordCode || '', description: candidate?.role || 'Recruitment placement fee', amount: Number(previous?.amount) || calculated }
    })
  }
  const toggleVisibleCandidates = () => setForm((previous) => {
    const currentIds = Array.isArray(previous.candidateIds) && previous.candidateIds.length ? previous.candidateIds : selectedInvoiceCandidateIds
    const selected = new Set(currentIds)
    if (allVisibleCandidatesSelected) matchingInvoiceCandidates.forEach((person) => selected.delete(person.id))
    else matchingInvoiceCandidates.forEach((person) => selected.add(person.id))
    const ids = [...selected]
    const selectedPeople = candidates.filter((person) => ids.includes(person.id))
    return { ...previous, candidateIds: ids, candidateNames: selectedPeople.map((person) => person.name), candidate: selectedPeople.map((person) => person.name).join(', '), lineItems: getAgreementFeeLines(ids, previous) }
  })
  const saveRecord = (event) => {
    event.preventDefault()
    if (activePage === 'Invoices' && (form.billingModel || 'Placement Fee') === 'Placement Fee' && !selectedInvoiceCandidateIds.length) { setFormError('Select at least one joined-placement candidate before saving this invoice.'); return }
    const record = { ...form, ...(codePrefixes[activePage] ? { recordCode: editing?.recordCode || form.recordCode || nextRecordCode(rows, codePrefixes[activePage]) } : {}) }
    if (activePage === 'Agreements') {
      const client = clients.find((item) => String(item.id) === String(record.clientId)) || clients.find((item) => item.company === record.client)
      if (!client) { setFormError('Select a client from the tenant Client CRM before saving this agreement.'); return }
      record.clientId = client.id
      record.client = client.company
    } else if (activePage === 'Invoices') {
      record.clientId = clients.find((client) => client.company === record.client)?.id || null
    }
    if (activePage === 'Agreements') {
      const client = clients.find((item) => String(item.id) === String(record.clientId))
      record.clientAddress = client?.billingAddress || record.clientAddress || ''
      record.clientGstin = client?.gstin || record.clientGstin || ''
    }
    if (activePage === 'Invoices') {
      const client = clients.find((item) => String(item.id) === String(record.clientId))
      record.clientAddress = client?.billingAddress || record.clientAddress || ''
      record.clientGstin = client?.gstin || record.clientGstin || ''
      record.paymentTerms = record.paymentTerms || settings.paymentTerms || ''
    }
    if (activePage === 'Collections') {
      if (editing) {
        record.allocations = editing.allocations
        record.received = editing.received
        record.amount = editing.amount
        record.invoice = editing.invoice
        record.invoiceId = editing.invoiceId
        record.client = editing.client
        record.clientId = editing.clientId
        record.dueDate = editing.dueDate
        record.currency = editing.currency
        record.paymentReference = editing.paymentReference
        record.paymentMethod = editing.paymentMethod
        record.receivedDate = editing.receivedDate
      } else {
        const allocations = Array.isArray(record.allocations) ? record.allocations : []
        if (!allocations.length) { setFormError('Select at least one invoice and allocate the payment amount.'); return }
        const client = record.clientId ? clients.find((item) => String(item.id) === String(record.clientId)) : clients.find((item) => item.company === record.client)
        if (!client) { setFormError('Select a valid client before allocating the payment.'); return }
        const enriched = []
        for (const allocation of allocations) {
          const invoice = (workspaceData.Invoices || []).find((item) => String(item.id) === String(allocation.invoiceId))
          if (!invoice) { setFormError('One of the selected invoices no longer exists. Refresh the register and try again.'); return }
          const sameClient = invoice.clientId ? String(invoice.clientId) === String(client.id) : invoice.client === client.company
          if (!sameClient) { setFormError('All selected invoices must belong to the selected client.'); return }
          if (!['Sent', 'Partially Paid', 'Overdue', 'Paid'].includes(invoice.status)) { setFormError('Only issued invoices can receive payment allocations.'); return }
          const amount = Number(allocation.amount)
          if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-7) { setFormError('Each invoice allocation must be positive and limited to two decimal places.'); return }
          const balance = Math.max(0, invoiceAdjustedTotal(invoice) - invoiceCollectedAmount(invoice, rows))
          if (amount > balance + 1e-7) { setFormError('The allocation for ' + invoice.invoice + ' exceeds its remaining balance.'); return }
          enriched.push({ invoiceId: invoice.id, invoice: invoice.invoice, amount })
        }
        const paymentAmount = Number(enriched.reduce((sum, item) => sum + item.amount, 0).toFixed(2))
        if (paymentAmount <= 0 || Math.abs(paymentAmount - (Number(record.amount) || 0)) > 1e-7) { setFormError('The payment amount must equal the total of all invoice allocations.'); return }
        const selectedInvoices = enriched.map((allocation) => (workspaceData.Invoices || []).find((item) => String(item.id) === String(allocation.invoiceId)))
        const currencies = new Set(selectedInvoices.map((invoice) => String(invoice.currency || '').toUpperCase()))
        if (currencies.size > 1) { setFormError('A single payment cannot mix invoice currencies.'); return }
        record.allocations = enriched
        record.received = paymentAmount
        record.amount = paymentAmount
        record.client = client.company
        record.clientId = client.id
        record.invoice = enriched.length === 1 ? enriched[0].invoice : 'Multiple invoices (' + enriched.length + ')'
        record.invoiceId = enriched.length === 1 ? enriched[0].invoiceId : ''
        record.dueDate = enriched.length === 1 ? selectedInvoices[0].dueDate || '' : ''
        record.currency = selectedInvoices[0].currency || ''
        record.receivedDate = record.receivedDate || localDateString(new Date())
        const fullyPaid = selectedInvoices.every((invoice) => {
          const allocation = enriched.find((item) => String(item.invoiceId) === String(invoice.id))
          return invoiceCollectedAmount(invoice, rows) + Number(allocation?.amount || 0) >= invoiceAdjustedTotal(invoice) - 1e-7
        })
        record.status = fullyPaid ? 'Collected' : 'Partial'
      }
    }
    if (activePage === 'Invoices') {
      const selectedAgreement = (workspaceData.Agreements || []).find((agreement) => String(agreement.id) === String(record.agreementId) && (agreement.clientId ? String(agreement.clientId) === String(record.clientId) : agreement.client === record.client))
      if (record.agreementId && record.agreementId !== 'manual' && !selectedAgreement) { setFormError('Choose an active agreement for this client or select manual terms.'); return }
      const agreementModel = selectedAgreement?.feeModel === 'Retained search' ? 'Retained Search' : selectedAgreement?.feeModel === 'Contract staffing' ? 'Contract Staffing' : 'Placement Fee'
      record.agreementId = selectedAgreement?.id || null
      record.agreement = selectedAgreement?.agreement || ''
      record.billingModel = record.billingModel || (selectedAgreement ? agreementModel : 'Placement Fee')
      record.agreementTermsSnapshot = selectedAgreement ? (editing && String(editing.agreementId) === String(selectedAgreement.id) && editing.agreementTermsSnapshot ? editing.agreementTermsSnapshot : { ...agreementTerms(selectedAgreement), capturedAt: new Date().toISOString() }) : null
      if (record.billingModel === 'Placement Fee') {
        record.candidateIds = selectedInvoiceCandidateIds
        record.candidateNames = candidates.filter((candidate) => record.candidateIds.includes(candidate.id)).map((candidate) => candidate.name)
        record.candidate = record.candidateNames.join(', ')
        record.candidateId = record.candidateIds[0] || null
        record.candidateLabel = candidates.filter((candidate) => record.candidateIds.includes(candidate.id)).map((candidate) => `${candidate.name}${candidate.recordCode ? ` (${candidate.recordCode})` : ''}`).join(', ')
        record.lineItems = record.candidateIds.map((candidateId, index) => {
          const candidate = candidates.find((person) => person.id === candidateId)
          const previous = (Array.isArray(form.lineItems) ? form.lineItems : []).find((item) => String(item.candidateId) === String(candidateId))
          const lineAmount = Number(previous?.amount ?? (record.candidateIds.length === 1 || index === 0 ? form.amount : 0)) || 0
          return { candidateId, candidateName: candidate?.name || '', candidateCode: candidate?.recordCode || '', description: candidate?.role || 'Recruitment placement fee', amount: lineAmount }
        })
      } else {
        record.candidateIds = []
        record.candidateNames = []
        record.candidate = ''
        record.candidateId = null
        record.candidateLabel = ''
        if (record.billingModel === 'Retained Search') {
          const milestoneAmount = Number(record.milestoneAmount) || 0
          record.milestoneAmount = milestoneAmount
          record.lineItems = [{ description: `${String(record.milestone || 'Retained search').trim()} milestone`, amount: milestoneAmount }]
        } else if (record.billingModel === 'Contract Staffing') {
          const quantity = Number(record.staffingQuantity) || 0
          const rate = Number(record.staffingRate) || 0
          record.staffingQuantity = quantity
          record.staffingRate = rate
          record.lineItems = [{ description: `Contract staffing ${record.billingPeriodStart || ''} to ${record.billingPeriodEnd || ''}`.trim(), amount: Number((quantity * rate).toFixed(2)), quantity, unit: record.staffingUnit, unitRate: rate }]
        } else {
          setFormError('Choose a supported invoice billing model.')
          return
        }
      }
      record.subtotal = record.lineItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
      record.gstAmount = Number((record.subtotal * (Number(record.taxRate) || 0) / 100).toFixed(2))
      record.tdsAmount = Number((record.subtotal * (Number(record.tdsRate) || 0) / 100).toFixed(2))
      record.amount = Number((record.subtotal + record.gstAmount - record.tdsAmount).toFixed(2))
      if (record.amount <= 0) { setFormError('Enter a positive billing amount before saving this invoice.'); return }
    }
    if (activePage === 'Placements') {
      const linkedCandidate = candidates.find((person) => String(person.id) === String(record.candidateId) || person.name === record.candidate)
      if (!linkedCandidate) { setFormError('Select a candidate record before saving this placement.'); return }
      record.candidate = linkedCandidate.name
      record.candidateId = linkedCandidate.id
      record.candidateCode = linkedCandidate.recordCode || ''
      record.createdAt = editing?.createdAt || new Date().toISOString()
      record.updatedAt = new Date().toISOString()
      const linkedRecruiter = recruiters.find((recruiter) => String(recruiter.id) === String(record.recruiterId) || recruiter.name === record.recruiter)
      record.recruiter = linkedRecruiter?.name || record.recruiter || ''
      record.recruiterId = linkedRecruiter?.id || null
      const linkedVendor = workspaceData.Vendors.find((vendor) => String(vendor.id) === String(record.vendorId) || vendor.name === record.vendor)
      record.vendor = linkedVendor?.name || ''
      record.vendorId = linkedVendor?.id || null
      record.clientId = clients.find((client) => client.company === record.client)?.id || null
      if (record.clientId && !record.requirementId) {
        record.requirementId = requirements.find((requirement) => requirement.client === record.client && requirement.role === record.role)?.id || null
      }
      record.guaranteeDays = Math.max(0, Number(record.guaranteeDays) || 0)
      record.offerChecklist = Array.isArray(record.offerChecklist) ? record.offerChecklist : String(record.offerChecklist || '').split(',').map((item) => item.trim()).filter(Boolean)
      record.offerChecklist = record.offerChecklist.map((entry) => typeof entry === 'string' ? { label: entry, done: editing?.offerChecklist?.find((old) => (typeof old === 'string' ? old : old.label) === entry)?.done || false } : entry)
      record.replacementCaseStatus = record.replacementCaseStatus || 'Not applicable'
      if (record.replacementCaseStatus !== 'Not applicable') {
        if (!record.replacementReason?.trim()) { setFormError('Add the claim reason before saving this replacement case.'); return }
        if (!record.requestedResolution) { setFormError('Choose the requested resolution before saving this replacement case.'); return }
        record.replacementReportedAt = record.replacementReportedAt || localDateString(new Date())
        record.replacementClosedAt = ['Resolved', 'Declined'].includes(record.replacementCaseStatus) ? (editing?.replacementClosedAt || localDateString(new Date())) : ''
      }
      if (record.joiningDate && record.guaranteeDays && !record.guaranteeUntil) {
        const guaranteeEnd = new Date(record.joiningDate + 'T00:00:00')
        guaranteeEnd.setDate(guaranteeEnd.getDate() + record.guaranteeDays)
        record.guaranteeUntil = guaranteeEnd.toISOString().slice(0, 10)
      }
    }
    for (const [key, , type] of config.fields) {
      if (type === 'number') record[key] = Number(record[key]) || 0
    }
    if (activePage === 'Agreements') {
      const savedAt = new Date().toISOString()
      record.approvalHistory = editing?.approvalHistory || []
      if (record.status === 'Active' && editing?.status !== 'Active' && !editing?.approvedAt) record.status = 'Pending'
      const existing = editing?.versions?.length ? editing.versions : editing ? [{ version: 1, savedAt: editing.updatedAt || editing.createdAt || savedAt, savedBy: 'Earlier version', terms: agreementTerms(editing) }] : []
      const currentTerms = agreementTerms(record)
      const previous = existing[existing.length - 1]
      const versions = !previous || JSON.stringify(previous.terms) !== JSON.stringify(currentTerms)
        ? [...existing, { version: (previous?.version || 0) + 1, savedAt, savedBy: user.name, terms: currentTerms }]
        : existing
      record.versions = versions
      record.updatedAt = savedAt
    }    const nextRows = editing ? rows.map((item) => item.id === editing.id ? { ...item, ...record } : item) : [{ ...record, id: Date.now() }, ...rows]
    setWorkspaceData((data) => {
      if (activePage !== 'Collections') return { ...data, [activePage]: nextRows }
      const invoices = (data.Invoices || []).map((invoice) => {
        const received = invoiceCollectedAmount(invoice, nextRows)
        const total = invoiceAdjustedTotal(invoice)
        const overdue = invoice.dueDate && new Date(invoice.dueDate + 'T23:59:59') < new Date()
        const status = received >= total && total > 0 ? 'Paid' : received > 0 ? 'Partially Paid' : overdue ? 'Overdue' : ['Draft', 'Approved', 'Credited', 'Cancelled'].includes(invoice.status) ? invoice.status : 'Sent'
        return { ...invoice, status }
      })
      return { ...data, Collections: nextRows, Invoices: invoices }
    })
    if (activePage === 'Placements' && setCandidates && user?.permissions?.modules?.includes('Candidates')) {
      const pipelineStatus = ['Offer Extended', 'Offer Accepted'].includes(record.status) ? 'Offered' : record.status === 'Joined' ? 'Placed' : ''
      const submissionStage = ['Offer Extended', 'Offer Accepted'].includes(record.status) ? 'Offer' : record.status === 'Joined' ? 'Placed' : ''
      const at = new Date().toISOString()
      if (pipelineStatus) setCandidates((items) => items.map((person) => String(person.id) === String(record.candidateId) ? {
        ...person,
        status: pipelineStatus,
        submissions: (person.submissions || []).map((submission) => String(submission.requirementId) === String(record.requirementId) && submission.stage !== submissionStage ? { ...submission, stage: submissionStage, updatedAt: at, stageHistory: [...(submission.stageHistory || []), { stage: submissionStage, at, by: user?.name || '' }] } : submission),
        activities: [{ id: 'ACT-' + Date.now(), action: record.status === 'Joined' ? 'Placement joined' : 'Offer status updated', details: `${record.role} · ${record.client}`, at }, ...(person.activities || [])],
      } : person))
    }
    setFormOpen(false)
    setEditing(null)
  }
  const exportRegisterCsv = () => {
    const configured = (config.fields || []).map(([key]) => key)
    const extra = ['recordCode','createdAt','createdBy','updatedAt','updatedBy','approvedAt','approvedBy','approvalHistory','versions','candidateIds','lineItems','followUpDate','followUpOwner','followUpNote','paymentReference','paymentMethod','receivedDate','invoiceId','allocations','documentId','voidedAt','voidedBy','voidReason','history','replacementCaseStatus','replacementReason','requestedResolution','resolutionNotes','replacementNotes','replacementReportedAt','replacementClosedAt']
    const columns = [...new Set([...configured, ...extra].filter(key => rows.some(item => Object.prototype.hasOwnProperty.call(item, key))))]
    const rowsToExport = [columns, ...filtered.map(item => columns.map(column => {
      const value = item[column]
      return Array.isArray(value) || (value && typeof value === 'object') ? JSON.stringify(value) : value
    }))]
    downloadCsv('RecruitOS-' + activePage.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + new Date().toISOString().slice(0,10) + '.csv', rowsToExport)
  }

  const updateAgreementApproval = (agreement, nextStatus) => {
    if (nextStatus === 'Approved' && user?.permissions?.canApproveAgreements !== true) return
    const status = nextStatus === 'Approved' ? 'Active' : 'Pending'
    setWorkspaceData((data) => ({ ...data, Agreements: (data.Agreements || []).map((item) => item.id === agreement.id ? { ...item, status } : item) }))
  }
  const updatePlacementChecklist = (placement, index, done) => {
    setWorkspaceData((data) => ({ ...data, Placements: (data.Placements || []).map((item) => {
      if (item.id !== placement.id) return item
      const checklist = Array.isArray(item.offerChecklist) ? item.offerChecklist.map((entry) => typeof entry === 'string' ? { label: entry, done: false } : entry) : []
      return { ...item, offerChecklist: checklist.map((entry, entryIndex) => entryIndex === index ? { ...entry, done: Boolean(done) } : entry) }
    }) }))
  }
  const confirmVoidReceipt = () => {
    const reason = String(voidReason || '').trim()
    if (reason.length < 8 || reason.length > 500) { setVoidError('Enter a void reason between 8 and 500 characters.'); return }
    const target = voidingReceipt
    if (!target) return
    setWorkspaceData((data) => {
      const collections = (data.Collections || []).map((item) => String(item.id) === String(target.id) ? { ...item, status: 'Voided', voidReason: reason } : item)
      const invoices = (data.Invoices || []).map((invoice) => {
        const received = invoiceCollectedAmount(invoice, collectionsForBalance)
        const total = invoiceAdjustedTotal(invoice)
        const overdue = invoice.dueDate && invoice.dueDate < localDateString(new Date())
        const status = received >= total && total > 0 ? 'Paid' : received > 0 ? 'Partially Paid' : overdue ? 'Overdue' : ['Draft', 'Approved', 'Credited', 'Cancelled'].includes(invoice.status) ? invoice.status : 'Sent'
        return { ...invoice, status }
      })
      return { ...data, Collections: collections, Invoices: invoices }
    })
    setVoidingReceipt(null)
    setVoidReason('')
    setVoidError('')
  }

  const updateInvoiceStatus = (invoice, nextStatus) => {
    const at = new Date().toISOString()
    const history = [...(invoice.approvalHistory || []), { status: nextStatus, at, by: user?.name || 'Workspace user' }]
    setWorkspaceData((data) => ({ ...data, Invoices: (data.Invoices || []).map((item) => item.id === invoice.id ? {
      ...item,
      status: nextStatus,
      approvalHistory: history,
      approvedAt: nextStatus === 'Approved' ? at : item.approvedAt || '',
      approvedBy: nextStatus === 'Approved' ? user?.name || '' : item.approvedBy || '',
      issued: nextStatus === 'Sent' ? item.issued || at.slice(0, 10) : item.issued,
      sentAt: nextStatus === 'Sent' ? at : item.sentAt || '',
    } : item) }))
  }
  const metricLabels = activePage === 'Placements' ? ['Total placements', 'Joined', 'In progress', 'Total placement fees'] :
    activePage === 'Invoices' ? ['Total invoices', 'Paid', 'Needs attention', 'Invoice value'] :
    activePage === 'Collections' ? ['Collection records', 'Collected', 'Needs follow-up', 'Receipts recorded'] :
    activePage === 'Agreements' ? ['Total agreements', 'Active terms', 'Pending review', 'Agreement value'] :
    activePage === 'Recruiters' ? ['Team members', 'Active members', 'Availability follow-up', 'Placements credited'] : ['Total vendors', 'Active partners', 'Pending review', 'Commissions recorded']
  const metrics = [rows.length, rows.filter((item) => ['Joined', 'Paid', 'Collected', 'Credited', 'Active'].includes(item.status)).length, pendingCount, totalAmount]
  const renewalAlerts = activePage === 'Agreements' ? rows.map((agreement) => ({ agreement, days: daysUntilDate(agreement.endDate, moduleToday) })).filter(({ days }) => days !== null && days <= 30).sort((a, b) => a.days - b.days) : []
  const relatedOwner = expanded?.kind === 'vendor' ? (workspaceData.Vendors || []).find((vendor) => vendor.id === expanded.id) || expanded.owner : clients.find((client) => client.id === expanded?.id) || expanded?.owner
  const collectionFollowUps = activePage === 'Collections' ? rows.filter((item) => !item.voidedAt && item.status !== 'Voided' && item.followUpDate && item.followUpDate <= localDateString(moduleToday) && item.status !== 'Collected').sort((a, b) => a.followUpDate.localeCompare(b.followUpDate)) : []
  const latestCollectionFollowUpByInvoice = new Map()
  for (const followUp of [...collectionFollowUpEvents].sort((left, right) => new Date(left.contactedAt || left.createdAt || 0) - new Date(right.contactedAt || right.createdAt || 0))) latestCollectionFollowUpByInvoice.set(String(followUp.invoiceId), followUp)
  const dueCollectionFollowUpEvents = [...latestCollectionFollowUpByInvoice.values()].filter((followUp) => {
    const invoice = (workspaceData.Invoices || EMPTY_ROWS).find((item) => String(item.id) === String(followUp.invoiceId))
    return Boolean(invoice && ['Sent', 'Partially Paid', 'Overdue'].includes(invoice.status) && followUp.nextFollowUpDate && followUp.nextFollowUpDate <= localDateString(moduleToday)
      && Math.max(0, invoiceAdjustedTotal(invoice) - invoiceCollectedAmount(invoice, rows)) > 0.009)
  }).sort((left, right) => String(left.nextFollowUpDate).localeCompare(String(right.nextFollowUpDate)))
  const recentCollectionFollowUpEvents = [...collectionFollowUpEvents].sort((left, right) => new Date(right.contactedAt || right.createdAt || 0) - new Date(left.contactedAt || left.createdAt || 0)).slice(0, 10)
  const ageingBuckets = activePage === 'Collections' ? [
    { label: '0–30 days', min: 0, max: 30, total: 0 }, { label: '31–60 days', min: 31, max: 60, total: 0 }, { label: '61–90 days', min: 61, max: 90, total: 0 }, { label: '90+ days', min: 91, max: Infinity, total: 0 },
  ].map((bucket) => ({ ...bucket, total: (workspaceData.Invoices || []).reduce((sum, invoice) => {
    const daysLeft = daysUntilDate(invoice.dueDate, moduleToday)
    const balance = Math.max(0, invoiceAdjustedTotal(invoice) - invoiceCollectedAmount(invoice, rows))
    const overdueDays = daysLeft === null ? -1 : -daysLeft
    return sum + (balance > 0 && overdueDays >= bucket.min && overdueDays <= bucket.max ? balance : 0)
  }, 0) })) : []
  return (
    <section className="workspace-module">
      {activePage === 'Collections' && <BankStatementReconciliation imports={workspaceData.BankStatementImports || EMPTY_ROWS} collections={rows} onChange={(next) => setWorkspaceData((previous) => ({ ...previous, BankStatementImports: next }))} user={user} />}
      <div className="workspace-module-summary">{metricLabels.map((label, index) => <div className="workspace-module-stat panel" key={label}><span>{label}</span><strong>{index === 3 ? '₹' + metrics[index].toLocaleString('en-IN') : metrics[index]}</strong><small>{index === 2 ? 'Items to review or follow up' : index === 3 ? 'Recorded value' : 'In this workspace'}</small></div>)}</div>
      {renewalAlerts.length > 0 && <section className="panel agreement-renewal-alerts"><div className="workspace-module-heading"><div><h2>Renewals due</h2><p>Review agreements ending within 30 days or already past their end date.</p></div><strong>{renewalAlerts.length}</strong></div><div>{renewalAlerts.map(({ agreement, days }) => <article key={agreement.id}><div><strong>{agreement.agreement}</strong><small>{agreement.client} · {agreement.endDate}</small></div><span>{days < 0 ? `Overdue by ${Math.abs(days)} days` : days === 0 ? 'Ends today' : `Due in ${days} days`}</span><button className="text-button" onClick={() => openForm(agreement)}>Review</button></article>)}</div></section>}
      {activePage === 'Collections' && <section className="panel collection-ageing"><div className="workspace-module-heading"><div><h2>Overdue invoice ageing</h2><p>Outstanding balances grouped from invoice due dates and recorded receipts.</p></div></div><div className="collection-ageing-grid">{ageingBuckets.map((bucket) => <article key={bucket.label}><span>{bucket.label}</span><strong>₹{bucket.total.toLocaleString('en-IN')}</strong></article>)}</div></section>}
      {activePage === 'Collections' && <section className="panel report-summary collection-followup-log">
        <div className="workspace-module-heading"><div><h2>Invoice follow-up log</h2><p>Record a dated collection outcome against an outstanding invoice. The signed-in user is recorded as the owner.</p></div><strong>{dueCollectionFollowUpEvents.length} due</strong></div>
        {followUpError && <p className="document-error" role="alert">{followUpError}</p>}
        {followUpNotice && <p className="team-access-note" role="status">{followUpNotice}</p>}
        <form className="crm-form-grid" onSubmit={recordCollectionFollowUp}>
          <label className="form-wide">Outstanding invoice<select required value={followUpDraft.invoiceId} disabled={user?.permissions?.canEdit === false || !outstandingFollowUpInvoices.length} onChange={(event) => setFollowUpDraft((previous) => ({ ...previous, invoiceId: event.target.value }))}><option value="">Select invoice</option>{outstandingFollowUpInvoices.map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.invoice} · {invoice.client} · Balance ₹{Math.max(0, invoiceAdjustedTotal(invoice) - invoiceCollectedAmount(invoice, rows)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</option>)}</select></label>
          <label>Contact outcome<select required value={followUpDraft.outcome} disabled={user?.permissions?.canEdit === false} onChange={(event) => setFollowUpDraft((previous) => ({ ...previous, outcome: event.target.value, promisedPaymentDate: event.target.value === 'Promise to Pay' ? previous.promisedPaymentDate : '' }))}><option>No Answer</option><option>Left Message</option><option>Spoke to Client</option><option>Promise to Pay</option><option>Disputed</option><option>Escalated</option></select></label>
          {followUpDraft.outcome === 'Promise to Pay' && <label>Promised payment date<input required type="date" min={localDateString(moduleToday)} value={followUpDraft.promisedPaymentDate} disabled={user?.permissions?.canEdit === false} onChange={(event) => setFollowUpDraft((previous) => ({ ...previous, promisedPaymentDate: event.target.value }))} /></label>}
          <label>Next follow-up date<input type="date" min={localDateString(moduleToday)} required={['Promise to Pay', 'Disputed', 'Escalated'].includes(followUpDraft.outcome)} value={followUpDraft.nextFollowUpDate} disabled={user?.permissions?.canEdit === false} onChange={(event) => setFollowUpDraft((previous) => ({ ...previous, nextFollowUpDate: event.target.value }))} /></label>
          <label className="form-wide">Contact notes<textarea rows="2" maxLength={1000} value={followUpDraft.note} disabled={user?.permissions?.canEdit === false} onChange={(event) => setFollowUpDraft((previous) => ({ ...previous, note: event.target.value }))} placeholder="Record the discussion, promise or dispute details." /></label>
          <div className="crm-form-actions form-wide"><button type="submit" className="primary-button" disabled={user?.permissions?.canEdit === false || !outstandingFollowUpInvoices.length}>Record follow-up</button><small>Owner and contact timestamp are assigned by the server.</small></div>
        </form>
        <div className="workspace-module-heading"><div><h3>Due next actions</h3><p>Only the latest follow-up per invoice is shown here.</p></div></div>
        <div className="crm-follow-up-list">{dueCollectionFollowUpEvents.slice(0, 8).map((followUp) => {
          const invoice = (workspaceData.Invoices || EMPTY_ROWS).find((item) => String(item.id) === String(followUp.invoiceId))
          return <article key={followUp.id}><div><strong>{followUp.invoiceNumberSnapshot || invoice?.invoice || 'Invoice'} · {followUp.clientNameSnapshot || invoice?.client || 'Client'}</strong><small>{followUp.outcome} · {followUp.ownerName || 'Workspace user'} · {followUp.note || 'No note'}</small></div><span>{followUp.nextFollowUpDate < localDateString(moduleToday) ? 'Overdue' : 'Due today'} · {followUp.nextFollowUpDate}</span></article>
        })}{!dueCollectionFollowUpEvents.length && <small>No invoice follow-ups are due today or overdue.</small>}</div>
        <details className="agreement-history"><summary>Follow-up history · {collectionFollowUpEvents.length}</summary><div>{recentCollectionFollowUpEvents.map((followUp) => <article key={followUp.id}><strong>{followUp.invoiceNumberSnapshot || followUp.invoiceId} · {followUp.outcome}</strong><small>{followUp.contactedAt ? new Date(followUp.contactedAt).toLocaleString('en-IN') : 'Time not recorded'} · {followUp.ownerName || 'Workspace user'}</small><span>{followUp.clientNameSnapshot || 'Client'} · {followUp.note || 'No note'}</span>{followUp.promisedPaymentDate && <small>Promised payment: {followUp.promisedPaymentDate}</small>}{followUp.nextFollowUpDate && <small>Next follow-up: {followUp.nextFollowUpDate}</small>}</article>)}{!recentCollectionFollowUpEvents.length && <small>No follow-up events have been recorded.</small>}</div></details>
      </section>}
      {collectionFollowUps.length > 0 && <section className="panel crm-follow-up-alerts"><div className="panel-heading"><div><h3>Collection follow-ups due</h3><p>Assigned invoices that need a payment follow-up.</p></div><strong>{collectionFollowUps.length}</strong></div><div className="crm-follow-up-list">{collectionFollowUps.slice(0, 6).map((item) => <article key={item.id}><div><strong>{item.invoice} · {item.client}</strong><small>{item.followUpNote || 'No follow-up note'} · {item.followUpOwner || 'Unassigned'}</small></div><span>{item.followUpDate < localDateString(moduleToday) ? 'Overdue' : 'Due today'} · {item.followUpDate}</span><button className="text-button" onClick={() => openForm(item)}>Update</button></article>)}</div></section>}
      {activePage === 'Vendors' && user?.permissions?.canManageTeam && <VendorSubmissions />}
      <section className="panel workspace-register">
        <div className="workspace-module-heading"><div><h2>{config.title}</h2><p>{config.subtitle}</p></div><div className="workspace-register-actions"><button className="secondary-button" onClick={exportRegisterCsv}>↓ Export CSV</button><button className="primary-button" onClick={() => openForm()}>＋ {config.add}</button></div></div>
        <div className="workspace-module-filters"><label><span>⌕</span><input value={search} onChange={(event) => { setPage(1); setSearch(event.target.value) }} placeholder={config.search} /></label><select aria-label={'Filter ' + activePage + ' by status'} value={filter} onChange={(event) => { setPage(1); setFilter(event.target.value) }}><option>All</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select></div>
        <div className="table-wrap"><table className="workspace-register-table"><thead><tr>{config.columns.map(([, label]) => <th key={label}>{label}</th>)}<th>ACTIONS</th></tr></thead><tbody>{pageRows.map((item) => {
          const ownerKind = activePage === 'Vendors' ? 'vendor' : 'client'
          const rowExpanded = expanded?.page === activePage && expanded?.id === item.id && expanded?.kind === ownerKind
          const relatedClient = clients.find((client) => client.company === item.client) || { id: item.clientId || item.client, company: item.client || 'Client', status: 'Active' }
          const canOpenClient = ['Invoices', 'Agreements', 'Placements', 'Collections'].includes(activePage)
          const renewalDays = activePage === 'Agreements' ? daysUntilDate(item.endDate, moduleToday) : null
          const guaranteeDaysLeft = activePage === 'Placements' ? daysUntilDate(item.guaranteeUntil, moduleToday) : null
          return <Fragment key={item.id}><tr>{config.columns.map(([key], columnIndex) => <td key={key}>{activePage === 'Recruiters' && key === 'monthlyTarget' ? (() => { const target = Math.max(0, Number(item.monthlyTarget) || 0); const joined = recruiterJoinedThisMonth(workspaceData.Placements, item); return <div className="recruiter-target-progress"><strong>{target || 'No target'}</strong><small>{joined} joined this month</small>{target > 0 && <progress aria-label={`${item.name} monthly placement target progress`} max={target} value={Math.min(joined, target)} />}</div> })() : key === 'status' ? <span className={'status ' + (['Active', 'Paid', 'Collected', 'Joined', 'Credited'].includes(item[key]) ? 'status-active' : ['Overdue', 'Expired', 'Cancelled', 'Voided'].includes(item[key]) ? 'status-filled' : 'status-hold')}>{item[key]}{renewalDays !== null && renewalDays <= 30 && <small className="renewal-hint">{renewalDays < 0 ? 'End date passed · review renewal' : 'Renewal due in ' + renewalDays + ' days'}</small>}{guaranteeDaysLeft !== null && guaranteeDaysLeft <= 30 && <small className="renewal-hint">{guaranteeDaysLeft < 0 ? 'Guarantee ended ' + Math.abs(guaranteeDaysLeft) + ' days ago' : guaranteeDaysLeft === 0 ? 'Guarantee ends today' : 'Guarantee ends in ' + guaranteeDaysLeft + ' days'}</small>}</span> : activePage === 'Recruiters' && key === 'placements' ? workspaceData.Placements.filter((placement) => placement.status === 'Joined' && (placement.recruiterId ? String(placement.recruiterId) === String(item.id) : placement.recruiter === item.name)).length : activePage === 'Vendors' && key === 'placements' ? workspaceData.Placements.filter((placement) => placement.status === 'Joined' && (placement.vendorId ? String(placement.vendorId) === String(item.id) : placement.vendor === item.name)).length : activePage === 'Vendors' && key === 'commissionRate' ? `${Number(item[key]) || 0}%` : activePage === 'Invoices' && key === 'amount' ? '₹' + invoiceAdjustedTotal(item).toLocaleString('en-IN') : ['amount', 'received', 'fee', 'commission', 'value', 'offerAmount', 'incentivePerPlacement'].includes(key) ? '₹' + (Number(item[key]) || 0).toLocaleString('en-IN') : key === 'client' && canOpenClient ? <button className="related-name-link" aria-expanded={rowExpanded} onClick={() => setExpanded(rowExpanded ? null : { page: activePage, id: item.id, kind: 'client', owner: relatedClient })}>{item.client || '—'}</button> : key === 'agreementId' && activePage === 'Invoices' ? item.agreement || 'Manual terms' : key === 'candidate' && activePage === 'Invoices' ? <><InvoiceCandidateSummary item={item} /><InvoiceAdjustments invoice={item} allInvoices={workspaceData.Invoices} workspaceData={workspaceData} setWorkspaceData={setWorkspaceData} documents={documents} setDocuments={setDocuments} settings={settings} documentsReady={documentsReady} clients={clients} candidates={candidates} user={user} /></> : <>{item[key] || '—'}{columnIndex === 0 && item.recordCode && <small className="record-code">{item.recordCode}</small>}</>}</td>)}<td><div className="register-row-actions">{activePage === 'Placements' && Array.isArray(item.offerChecklist) && item.offerChecklist.length > 0 && <details className="offer-checklist"><summary>Required documents · {item.offerChecklist.filter(entry => typeof entry !== 'string' && entry.required !== false && entry.done).length}/{item.offerChecklist.filter(entry => typeof entry === 'string' || entry.required !== false).length}</summary><div><small>Complete every required item before confirming the placement as Joined. Completion time and actor are recorded by the server.</small>{item.offerChecklist.map((entry, index) => { const checklistEntry = typeof entry === 'string' ? { label: entry, done: false, required: true } : entry; const completedLabel = checklistEntry.done && checklistEntry.completedAt ? new Date(checklistEntry.completedAt).toLocaleString('en-IN') + ' · ' + (checklistEntry.completedBy || 'Legacy record') : ''; return <label key={checklistEntry.id || index}><input type="checkbox" checked={Boolean(checklistEntry.done)} disabled={user?.permissions?.canEdit === false || ['Joined', 'Replacement'].includes(item.status)} onChange={(event) => updatePlacementChecklist(item, index, event.target.checked)} /><span>{checklistEntry.label}{checklistEntry.required === false && <small>Optional</small>}{completedLabel && <small>Completed {completedLabel}</small>}</span></label> })}</div></details>}{activePage === 'Collections' && item.history?.length > 0 && <details className="agreement-history"><summary>Receipt history · {item.history.length}</summary><div>{item.history.map((entry, index) => <article key={index}><strong>{entry.action === 'voided' ? 'Receipt voided' : entry.action === 'recorded' ? 'Payment recorded' : 'Receipt updated'}</strong><small>{entry.at ? new Date(entry.at).toLocaleString('en-IN') : 'Time not recorded'} · {entry.by || 'Workspace user'}</small><span>{(entry.changes || []).join(', ')}</span>{entry.reason && <small>Reason: {entry.reason}</small>}</article>)}</div></details>}{activePage === 'Collections' && Array.isArray(item.allocations) && <details className="agreement-history"><summary>Invoice allocations · {item.allocations.length}</summary><div>{item.allocations.map((allocation) => <article key={allocation.invoiceId}><strong>{allocation.invoice}</strong><span>₹{(Number(allocation.amount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></article>)}</div></details>}{activePage === 'Collections' && !item.voidedAt && item.status !== 'Voided' && user?.permissions?.canEdit !== false && <button className="text-button" onClick={() => { setVoidingReceipt(item); setVoidReason(''); setVoidError('') }}>Void receipt</button>}{activePage === 'Invoices' && <details className="agreement-history"><summary>Approval history · {item.approvalHistory?.length || 0}</summary><div>{item.approvalHistory?.length ? item.approvalHistory.map((entry, index) => <article key={index}><strong>{entry.status}</strong><small>{new Date(entry.at).toLocaleString('en-IN')} · {entry.by}</small></article>) : <small>No invoice approvals recorded.</small>}</div></details>}{activePage === 'Invoices' && user?.permissions?.canEdit !== false && item.status === 'Draft' && <button className="text-button" onClick={() => updateInvoiceStatus(item, 'Pending Approval')}>Request approval</button>}{activePage === 'Invoices' && user?.permissions?.canApproveFinance === true && item.status === 'Pending Approval' && <button className="text-button" onClick={() => updateInvoiceStatus(item, 'Approved')}>Approve</button>}{activePage === 'Invoices' && user?.permissions?.canApproveFinance === true && item.status === 'Approved' && <button className="text-button" onClick={() => updateInvoiceStatus(item, 'Sent')}>Mark sent</button>}{activePage === 'Agreements' && <details className="agreement-history"><summary>History · {item.versions?.length || 0}</summary><div>{item.versions?.length ? item.versions.map((version) => <article key={version.version}><strong>Version {version.version}</strong><small>{version.savedAt ? new Date(version.savedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Date not recorded'} · {version.savedBy || 'Workspace user'}</small><span>{version.terms?.client} · {version.terms?.type} · {version.terms?.status}</span><span>Renewal: {version.terms?.endDate || 'Not set'} · ₹{(Number(version.terms?.value) || 0).toLocaleString('en-IN')}</span>{item.approvalHistory?.map((entry, index) => <small key={index}>Approval: {entry.status} · {new Date(entry.at).toLocaleString('en-IN')} · {entry.by}</small>)}</article>) : <small>History starts when this agreement is saved.</small>}</div></details>}{activePage === 'Agreements' && user?.permissions?.canEdit !== false && item.status === 'Draft' && <button className="text-button" onClick={() => updateAgreementApproval(item, 'Submitted')}>Request approval</button>}{activePage === 'Agreements' && user?.permissions?.canApproveAgreements === true && item.status === 'Pending' && <button className="text-button" onClick={() => updateAgreementApproval(item, 'Approved')}>Approve</button>}{activePage === 'Recruiters' && <details className="agreement-history"><summary>Incentives · {item.incentives?.length || 0}</summary><div><RecruiterIncentives owner={item} placements={workspaceData.Placements || []} setWorkspaceData={setWorkspaceData} user={user} /></div></details>}{activePage === 'Vendors' && user?.permissions?.canManageTeam && <VendorInvitations vendor={item} />}{activePage === 'Vendors' && user?.permissions?.canManageTeam && <button className="text-button" aria-expanded={rowExpanded} onClick={() => setExpanded(rowExpanded ? null : { page: activePage, id: item.id, kind: 'vendor', owner: item })}>{rowExpanded ? 'Hide' : 'Related'}</button>}{activePage === 'Placements' && item.status === 'Joined' && item.guaranteeUntil && (item.replacementCaseStatus || 'Not applicable') === 'Not applicable' && <button className="text-button" onClick={() => { openForm(item); setForm({ ...item, replacementCaseStatus: 'Reported', replacementReportedAt: localDateString(new Date()) }) }}>Start replacement case</button>}{tabDocumentTypes && <InlineDocumentActions documents={documents} setDocuments={setDocuments} settings={settings} documentsReady={documentsReady} type={tabDocumentTypes} contextType={activePage} record={item} clients={clients} candidates={candidates} placements={workspaceData.Placements} vendors={workspaceData.Vendors} user={user} />}{activePage === 'Invoices' && (Boolean(item.issued) || ['Sent', 'Partially Paid', 'Overdue', 'Paid', 'Credited'].includes(item.status)) && <small>Issued · use credit/debit notes for corrections</small>}{user?.permissions?.canEdit !== false && !(activePage === 'Collections' && (item.voidedAt || item.status === 'Voided')) && !(activePage === 'Invoices' && (Boolean(item.issued) || ['Sent', 'Partially Paid', 'Overdue', 'Paid', 'Credited'].includes(item.status))) && <button className="text-button" onClick={() => openForm(item)}>Edit</button>}</div></td></tr>{rowExpanded && <tr className="related-records-row"><td colSpan={config.columns.length + 1}><RelatedRecordsPanel kind={expanded.kind} owner={relatedOwner} workspaceData={workspaceData} setWorkspaceData={setWorkspaceData} user={user} requirements={requirements} clients={clients} candidates={candidates} documents={documents} setDocuments={setDocuments} settings={settings} documentsReady={documentsReady} initialTab={expanded.kind === 'vendor' ? 'Overview' : activePage === 'Agreements' ? 'Agreements' : activePage === 'Placements' ? 'Placements' : 'Invoices'} /></td></tr>}</Fragment>
        })}</tbody></table></div>
        {filtered.length > pageSize && <div className="workspace-pagination"><span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length}</span><div><button className="secondary-button" disabled={currentPage === 1} onClick={() => setPage((current) => current - 1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="secondary-button" disabled={currentPage === pageCount} onClick={() => setPage((current) => current + 1)}>Next</button></div></div>}
        {!filtered.length && <div className="crm-empty"><strong>No {activePage.toLowerCase()} found</strong><span>Try another search or add a record.</span></div>}
      </section>
      {voidingReceipt && <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setVoidingReceipt(null) }}><section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="void-receipt-title"><div className="workspace-module-heading"><div><h2 id="void-receipt-title">Void payment receipt</h2><p>{voidingReceipt.invoice} · ₹{Number(voidingReceipt.received || 0).toLocaleString('en-IN')} will be excluded from the invoice balance after confirmation.</p></div><button className="crm-row-action" aria-label="Close" onClick={() => setVoidingReceipt(null)}>×</button></div>{voidError && <p role="alert" className="document-error">{voidError}</p>}<label>Reason for voiding<textarea rows="4" maxLength={500} value={voidReason} onChange={(event) => setVoidReason(event.target.value)} placeholder="Explain why this receipt is being voided (8–500 characters)." /></label><div className="crm-form-actions"><button type="button" className="secondary-button" onClick={() => setVoidingReceipt(null)}>Cancel</button><button type="button" className="primary-button" onClick={confirmVoidReceipt}>Confirm void</button></div></section></div>}
      {formOpen && <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormOpen(false) }}><section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="workspace-form-title"><div className="workspace-module-heading"><div><h2 id="workspace-form-title">{editing ? 'Edit ' + activePage.slice(0, -1) : config.add}</h2><p>Update the workspace record details.</p></div><button className="crm-row-action" aria-label="Close" onClick={() => setFormOpen(false)}>×</button></div><form onSubmit={saveRecord}><div className="crm-form-grid">{formError && <div className="document-error" role="alert">{formError}</div>}{codePrefixes[activePage] && <label>{activePage.slice(0, -1)} ID<input readOnly value={form.recordCode || editing?.recordCode || ''} /></label>}{config.fields.filter(([key]) => { const model = form.billingModel || 'Placement Fee'; if (activePage === 'Invoices') { if (key === 'candidate') return model === 'Placement Fee'; if (['milestone','milestoneDate','milestoneAmount'].includes(key)) return model === 'Retained Search'; if (['billingPeriodStart','billingPeriodEnd','staffingQuantity','staffingUnit','staffingRate'].includes(key)) return model === 'Contract Staffing'; } if (activePage === 'Agreements') { if (['retainerAmount','shortlistAmount','completionAmount'].includes(key)) return form.feeModel === 'Retained search'; if (['staffingRate','staffingUnit'].includes(key)) return form.feeModel === 'Contract staffing'; } return true }).map(([key, label, type, required, options]) => <label className={key === 'candidate' && ['Invoices','Placements'].includes(activePage) ? 'form-wide' : ''} key={key}>{label}{activePage === 'Placements' && key === 'candidate' ? <select required value={form.candidateId || candidates.find((person) => person.name === form.candidate)?.id || ''} onChange={(event) => { const person = candidates.find((candidate) => String(candidate.id) === event.target.value); setForm((previous) => ({ ...previous, candidateId: person?.id || '', candidate: person?.name || '', role: person?.role || previous.role })) }}><option value="">Select candidate</option>{candidates.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.recordCode || `ID ${person.id}`} · {person.email || person.phone || 'No contact'}</option>)}</select> : activePage === 'Placements' && key === 'recruiter' ? <select value={form.recruiterId || recruiters.find((person) => person.name === form.recruiter)?.id || ''} onChange={(event) => { const person = recruiters.find((recruiter) => String(recruiter.id) === event.target.value); setForm((previous) => ({ ...previous, recruiterId: person?.id || '', recruiter: person?.name || '' })) }}><option value="">Unassigned</option>{recruiters.filter((person) => person.status === 'Active' || String(person.id) === String(form.recruiterId)).map((person) => <option key={person.id} value={person.id}>{person.name} · {person.email || person.specialty || 'Recruiter'}</option>)}</select> : activePage === 'Placements' && key === 'client' ? <select required value={form.client || ''} onChange={(event) => setForm((previous) => ({ ...previous, client: event.target.value, clientId: clients.find((client) => client.company === event.target.value)?.id || '' }))}><option value="">Select client</option>{clients.map((client) => <option key={client.id} value={client.company}>{client.company}</option>)}</select> : activePage === 'Placements' && key === 'vendor' ? <select value={form.vendorId || (workspaceData.Vendors || []).find((vendor) => vendor.name === form.vendor)?.id || ''} onChange={(event) => { const vendor = (workspaceData.Vendors || []).find((item) => String(item.id) === event.target.value); setForm((previous) => ({ ...previous, vendorId: vendor?.id || '', vendor: vendor?.name || '' })) }}><option value="">No vendor partner</option>{(workspaceData.Vendors || []).filter((vendor) => vendor.status === 'Active' || String(vendor.id) === String(form.vendorId)).map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name} · {vendor.recordCode || 'Vendor'}</option>)}</select> : activePage === 'Collections' && key === 'invoice' ? <select required name="invoice" value={form.invoice || ''} disabled={Boolean(editing)} onChange={(event) => { const invoice = (workspaceData.Invoices || []).find((item) => item.invoice === event.target.value); setForm((previous) => ({ ...previous, invoice: invoice?.invoice || '', invoiceId: invoice?.id || '', client: invoice?.client || '', dueDate: invoice?.dueDate || '', amount: invoiceAdjustedTotal(invoice), received: editing?.received || 0, status: 'Pending' })) }}><option value="">Select invoice</option>{(workspaceData.Invoices || []).filter((invoice) => ['Sent', 'Partially Paid', 'Overdue'].includes(invoice.status)).map((invoice) => <option key={invoice.id} value={invoice.invoice}>{invoice.invoice} · {invoice.client} · ₹{invoiceAdjustedTotal(invoice).toLocaleString('en-IN')}</option>)}</select> : activePage === 'Collections' && key === 'client' ? <select required name="client" value={form.clientId || clients.find((client) => client.company === form.client)?.id || ''} disabled={Boolean(editing)} onChange={(event) => { const client = clients.find((item) => String(item.id) === event.target.value); setForm((previous) => ({ ...previous, client: client?.company || '', clientId: client?.id || '', allocations: [], amount: '0.00' })) }}><option value="">Select client</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.company}</option>)}</select> : activePage === 'Collections' && key === 'amount' ? <input required type="number" min="0.01" step="0.01" name={key} value={Number(form.amount || 0).toFixed(2)} readOnly aria-readonly="true" /> : activePage === 'Collections' && key === 'status' ? <input name={key} value={form.status || 'Pending'} readOnly aria-readonly="true" /> : activePage === 'Collections' && key === 'receivedDate' ? <input required type="date" name={key} value={String(form[key] || '').slice(0, 10)} disabled={Boolean(editing)} onChange={updateField} /> : activePage === 'Collections' && key === 'paymentReference' ? <input type="text" maxLength="120" name={key} value={form[key] || ''} required={['Bank Transfer','UPI','Cheque'].includes(form.paymentMethod)} disabled={Boolean(editing)} onChange={updateField} /> : activePage === 'Collections' && key === 'paymentMethod' ? <select required name={key} value={form[key] || ''} disabled={Boolean(editing)} onChange={updateField}>{options.map((option) => <option key={option}>{option}</option>)}</select> : (key === 'client' && ['Agreements','Invoices'].includes(activePage)) ? <select required={required} name="clientId" value={form.clientId || clients.find((client) => client.company === form.client)?.id || ''} onChange={(event) => { const selectedClient = clients.find((client) => String(client.id) === String(event.target.value)); if (!selectedClient) return; if (activePage === 'Invoices') { setCandidateSearch(''); setCandidatePickerOpen(false) }; setForm((previous) => ({ ...previous, clientId: selectedClient.id, client: selectedClient.company, ...(activePage === 'Agreements' ? { clientAddress: selectedClient.billingAddress || '', clientGstin: selectedClient.gstin || '' } : { agreementId: 'manual', candidate: '', candidateNames: [], candidateIds: [], candidateId: '', candidateLabel: '', lineItems: [], amount: '' }) })) }}><option value="">Select client</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.company}</option>)}</select> : key === 'billingModel' && activePage === 'Invoices' ? <select required={required} name={key} value={form.billingModel || 'Placement Fee'} onChange={(event) => { const billingModel = event.target.value; setForm((previous) => ({ ...previous, billingModel, candidateIds: billingModel === 'Placement Fee' ? previous.candidateIds || [] : [], candidateNames: billingModel === 'Placement Fee' ? previous.candidateNames || [] : [], candidate: billingModel === 'Placement Fee' ? previous.candidate || '' : '', lineItems: billingModel === 'Placement Fee' ? getAgreementFeeLines(selectedInvoiceCandidateIds, { ...previous, billingModel }) : [] })) }}><option>Placement Fee</option><option>Retained Search</option><option>Contract Staffing</option></select> : key === 'agreementId' && activePage === 'Invoices' ? <select value={form.agreementId || 'manual'} onChange={(event) => { const agreement = activeClientAgreements.find((item) => String(item.id) === String(event.target.value)); const billingModel = agreement?.feeModel === 'Retained search' ? 'Retained Search' : agreement?.feeModel === 'Contract staffing' ? 'Contract Staffing' : 'Placement Fee'; const nextForm = { ...form, agreementId: event.target.value, billingModel, staffingRate: agreement?.staffingRate || '', staffingUnit: agreement?.staffingUnit || 'Days' }; const milestoneKey = String(nextForm.milestone || '').toLowerCase(); const milestoneAmount = milestoneKey === 'initial retainer' ? agreement?.retainerAmount : milestoneKey === 'shortlist' ? agreement?.shortlistAmount : milestoneKey === 'completion' ? agreement?.completionAmount : nextForm.milestoneAmount; setForm({ ...nextForm, milestoneAmount: milestoneAmount || '', lineItems: billingModel === 'Placement Fee' ? getAgreementFeeLines(selectedInvoiceCandidateIds, nextForm) : [] }) }}><option value="manual">Manual terms / no active agreement</option>{activeClientAgreements.map((agreement) => <option key={agreement.id} value={agreement.id}>{agreement.agreement} · {agreement.feeModel || agreement.type}</option>)}</select> : key === 'milestone' && activePage === 'Invoices' ? <select required={required} name={key} value={form.milestone || ''} onChange={(event) => { const agreement = activeClientAgreements.find((item) => String(item.id) === String(form.agreementId)); const milestone = event.target.value; const milestoneAmount = milestone === 'Initial Retainer' ? agreement?.retainerAmount : milestone === 'Shortlist' ? agreement?.shortlistAmount : milestone === 'Completion' ? agreement?.completionAmount : ''; setForm((previous) => ({ ...previous, milestone, milestoneAmount: milestoneAmount || previous.milestoneAmount || '' })) }}><option value="">Select milestone</option>{options.map((option) => <option key={option}>{option}</option>)}</select> : key === 'candidate' && activePage === 'Invoices' ? <><InvoiceCandidatePicker candidates={candidatesForClient} selected={selectedInvoiceCandidateIds} search={candidateSearch} setSearch={setCandidateSearch} open={candidatePickerOpen} setOpen={setCandidatePickerOpen} toggleVisible={toggleVisibleCandidates} allVisibleSelected={allVisibleCandidatesSelected} toggleCandidate={(person, checked) => setForm((prev) => { const currentIds = Array.isArray(prev.candidateIds) && prev.candidateIds.length ? prev.candidateIds : selectedInvoiceCandidateIds; const selected = new Set(currentIds); if (checked) selected.add(person.id); else selected.delete(person.id); const ids = [...selected]; const selectedPeople = candidates.filter((candidate) => ids.includes(candidate.id)); return { ...prev, candidateIds: ids, candidateNames: selectedPeople.map((candidate) => candidate.name), candidate: selectedPeople.map((candidate) => candidate.name).join(', '), lineItems: getAgreementFeeLines(ids, prev) } })} /><small>Candidate IDs, emails and roles help distinguish people with the same name.</small><InvoiceLineItems candidates={candidates} candidateIds={selectedInvoiceCandidateIds} form={form} setForm={setForm} /></> : activePage === 'Invoices' && key === 'status' ? <input readOnly value={form.status || 'Draft'} /> : activePage === 'Invoices' && key === 'amount' ? <input required name={key} type="number" min="0.01" step="0.01" value={invoiceTotal.toFixed(2)} readOnly /> : key === 'manualAdjustmentReason' && activePage === 'Invoices' ? <input name={key} type="text" maxLength={500} value={form[key] ?? ''} onChange={updateField} /> : type === 'select' ? <select required={required} name={key} value={form[key] ?? ''} onChange={updateField}>{options.map((option) => <option key={option}>{option}</option>)}</select> : <input required={required} type={type} min={type === 'number' ? '0' : undefined} max={['taxRate','tdsRate'].includes(key) ? '100' : undefined} name={key} value={form[key] ?? ''} onChange={updateField} />}</label>)}{activePage === 'Collections' && <CollectionAllocationEditor invoices={workspaceData.Invoices || []} collections={rows} clients={clients} clientId={form.clientId || ''} clientName={form.client || ''} allocations={form.allocations || []} disabled={Boolean(editing)} legacyInvoice={editing && !Array.isArray(editing.allocations) ? editing.invoice : ''} editingReceiptId={editing?.id || ''} setAllocations={(allocations) => setForm((previous) => ({ ...previous, allocations, amount: allocations.reduce((sum, item) => sum + (Number(item.amount) || 0), 0).toFixed(2) }))} />}</div><div className="crm-form-actions"><button type="button" className="secondary-button" onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" className="primary-button">{editing ? 'Save changes' : 'Save record'}</button></div></form></section></div>}
    </section>
  )
}

export default WorkspaceModules
