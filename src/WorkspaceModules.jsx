import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { InlineDocumentActions } from './Documents'
import InvoiceAdjustments from './InvoiceAdjustments'
import { invoiceAdjustedTotal } from './invoiceTotals'
import RecruiterIncentives from './RecruiterIncentives'
import RelatedRecordsPanel from './RelatedRecordsPanel'
import { nextRecordCode, nextInvoiceNumber } from './recordIds'
import { writeWorkspaceSettings } from './workspaceStorage'
import { fetchFinanceRegistryPage } from './financeRegistryApi'
import { fetchAgreementRegistryCsv, fetchAgreementRegistryPage } from './agreementRegistryApi'

const EMPTY_ROWS = []
const DEFAULT_OFFER_DOCUMENTS = ['Offer letter', 'Compensation details', 'Joining date confirmation', 'Identity proof', 'Education documents', 'Background verification', 'Employment agreement']

function InvoiceCandidateSummary({ item }) {
  const candidateCount = (item.candidateIds || item.candidateNames || []).length || (item.candidate ? String(item.candidate).split(',').length : 0)
  return <details className="invoice-candidate-summary"><summary>{candidateCount} candidates · ₹{(Number(item.amount) || 0).toLocaleString('en-IN')}</summary>{item.lineItems?.length ? <div>{item.lineItems.map((line, index) => <small key={line.candidateId || index}>{line.candidateName}{line.candidateCode ? ' · ' + line.candidateCode : ''} · ₹{(Number(line.amount) || 0).toLocaleString('en-IN')}</small>)}</div> : <small>{item.candidateLabel || item.candidate || 'No candidates linked'}</small>}</details>
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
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
const configs = {
  Agreements: {
    title: 'Agreement register', subtitle: 'Keep client terms, values and renewal dates in one place.', add: 'Add agreement', search: 'Search agreement or client',
    fields: [['agreement', 'Agreement name', 'text', true], ['client', 'Client', 'text', true], ['type', 'Agreement type', 'select', true, ['MSA', 'NDA', 'SOW', 'Retainer', 'Contingency', 'Contract Staffing', 'Other']], ['feeModel', 'Fee model', 'select', true, ['Contingency percentage', 'Fixed fee per placement', 'Retained search', 'Contract staffing', 'Custom']], ['feeRate', 'Service fee (%)', 'number'], ['fixedFee', 'Fixed fee per placement (₹)', 'number'], ['paymentTerms', 'Payment terms', 'text'], ['replacementDays', 'Replacement guarantee (days)', 'number'], ['noticePeriod', 'Notice period', 'text'], ['startDate', 'Start date', 'date'], ['endDate', 'Renewal / end date', 'date'], ['value', 'Annual value (₹)', 'number'], ['status', 'Status', 'select', true, ['Draft', 'Pending', 'Active', 'Expired']]],
    columns: [['agreement', 'AGREEMENT'], ['client', 'CLIENT'], ['type', 'TYPE'], ['startDate', 'START DATE'], ['endDate', 'RENEWAL DATE'], ['value', 'VALUE'], ['status', 'STATUS']],
  },
  Placements: {
    title: 'Placement tracker', subtitle: 'Follow offers, start dates and placement outcomes.', add: 'Add placement', search: 'Search candidate, role or client',
    fields: [['candidate', 'Candidate', 'text', true], ['role', 'Position', 'text', true], ['client', 'Client', 'text', true], ['recruiter', 'Recruiter', 'text'], ['vendor', 'Vendor partner', 'text'], ['offerDate', 'Offer date', 'date'], ['joiningDate', 'Joining date', 'date'], ['offerAmount', 'Offered salary (₹)', 'number'], ['fee', 'Placement fee (₹)', 'number'], ['guaranteeDays', 'Replacement guarantee (days)', 'number'], ['guaranteeUntil', 'Guarantee end date', 'date'], ['replacementCaseStatus', 'Replacement case', 'select', false, ['Not applicable', 'Reported', 'Under review', 'Replacement in progress', 'Resolved', 'Declined']], ['replacementReason', 'Claim reason', 'text'], ['requestedResolution', 'Requested resolution', 'select', false, ['Replacement candidate', 'Fee credit', 'Other']], ['resolutionNotes', 'Resolution notes', 'text'], ['replacementNotes', 'Replacement case notes', 'text'], ['status', 'Status', 'select', true, ['Offer Draft', 'Offer Extended', 'Offer Accepted', 'Joined', 'Replacement', 'Cancelled']]],
    columns: [['candidate', 'CANDIDATE'], ['role', 'POSITION'], ['client', 'CLIENT'], ['recruiter', 'RECRUITER'], ['vendor', 'VENDOR'], ['joiningDate', 'JOINING DATE'], ['fee', 'FEE'], ['offerChecklistProgress', 'OFFER DOCUMENTS'], ['replacementCaseStatus', 'REPLACEMENT CASE'], ['status', 'STATUS']],
  },
  Invoices: {
    title: 'Invoice register', subtitle: 'Review billing dates, balances and payment status.', add: 'Create invoice', search: 'Search invoice or client',
    fields: [['invoice', 'Invoice number', 'text', true], ['client', 'Client', 'text', true], ['agreementId', 'Commercial agreement', 'text'], ['candidate', 'Candidates', 'text', true], ['issued', 'Issue date', 'date'], ['dueDate', 'Due date', 'date'], ['taxRate', 'GST rate (%)', 'number'], ['tdsRate', 'TDS rate (%)', 'number'], ['amount', 'Total due (₹)', 'number', true], ['status', 'Status', 'select', true, ['Draft', 'Pending Approval', 'Approved', 'Sent', 'Partially Paid', 'Overdue', 'Paid', 'Credited']]],
    columns: [['invoice', 'INVOICE'], ['client', 'CLIENT'], ['candidate', 'CANDIDATES'], ['issued', 'ISSUED'], ['dueDate', 'DUE DATE'], ['amount', 'AMOUNT'], ['status', 'STATUS']],
  },
  Collections: {
    title: 'Collections tracker', subtitle: 'Monitor receipts and follow up outstanding client balances.', add: 'Add collection', search: 'Search invoice or client',
    fields: [['invoice', 'Invoice number', 'text', true], ['client', 'Client', 'text', true], ['dueDate', 'Due date', 'date'], ['amount', 'Invoice amount (₹)', 'number', true], ['received', 'Amount received (₹)', 'number'], ['paymentReference', 'Payment reference', 'text'], ['paymentMethod', 'Payment method', 'select', false, ['Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other']], ['followUpDate', 'Next follow-up', 'date'], ['followUpOwner', 'Collection owner', 'text'], ['followUpNote', 'Follow-up note', 'text'], ['status', 'Status', 'select', true, ['Pending', 'Partial', 'Collected', 'Overdue']]],
    columns: [['invoice', 'INVOICE'], ['client', 'CLIENT'], ['dueDate', 'DUE DATE'], ['amount', 'INVOICE AMOUNT'], ['received', 'RECEIVED'], ['followUpDate', 'NEXT FOLLOW-UP'], ['followUpOwner', 'OWNER'], ['status', 'STATUS']],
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

function replacementStatusOptions(currentStatus, isOwner) {
  const transitions = {
    'Not applicable': ['Reported'],
    Reported: ['Under review', ...(isOwner ? ['Declined'] : [])],
    'Under review': ['Replacement in progress', ...(isOwner ? ['Resolved', 'Declined'] : [])],
    'Replacement in progress': isOwner ? ['Resolved', 'Declined'] : [],
    Resolved: [],
    Declined: [],
  }
  return [...new Set([currentStatus || 'Not applicable', ...(transitions[currentStatus || 'Not applicable'] || [])])]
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
  const [roles, setRoles] = useState([])
  const [teamError, setTeamError] = useState('')
  const [teamBusy, setTeamBusy] = useState(false)
  const [roleError, setRoleError] = useState('')
  const [roleBusy, setRoleBusy] = useState(false)
  const [showRoleCreate, setShowRoleCreate] = useState(false)
  const [auditEvents, setAuditEvents] = useState([])
  const [auditError, setAuditError] = useState('')
  const [backupBusy, setBackupBusy] = useState(false)
  const [backupError, setBackupError] = useState('')
  const [backupNotice, setBackupNotice] = useState('')
  const [restoreFile, setRestoreFile] = useState(null)
  const [restoreConfirmed, setRestoreConfirmed] = useState(false)
  const [billingInfo, setBillingInfo] = useState(null)
  const [billingLoading, setBillingLoading] = useState(true)
  const [billingError, setBillingError] = useState('')
  const [subscriptionBusy, setSubscriptionBusy] = useState(false)
  const [subscriptionError, setSubscriptionError] = useState('')
  const [trialPlanId, setTrialPlanId] = useState('growth')
  const [aiLedgerEntries, setAiLedgerEntries] = useState([])
  const [aiLedgerSummary, setAiLedgerSummary] = useState(null)
  const [aiLedgerError, setAiLedgerError] = useState('')
  const [aiLedgerBusy, setAiLedgerBusy] = useState(false)
  const [aiAdjustmentAmount, setAiAdjustmentAmount] = useState('')
  const [aiAdjustmentReason, setAiAdjustmentReason] = useState('')
  useEffect(() => {
    let active = true
    fetch('/api/billing/entitlements', { credentials: 'same-origin' }).then(async (response) => {
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load plan details.')
      if (active) setBillingInfo(result)
    }).catch((error) => { if (active) setBillingError(error.message) }).finally(() => { if (active) setBillingLoading(false) })
    return () => { active = false }
  }, [])
  const updateSubscription = async (action, planId = '') => {
    setSubscriptionBusy(true); setSubscriptionError('')
    try {
      const response = await fetch('/api/billing/subscription', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, planId }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not update subscription.')
      const refreshed = await fetch('/api/billing/entitlements', { credentials: 'same-origin' })
      const billing = await refreshed.json()
      if (!refreshed.ok) throw new Error(billing.error || 'Subscription changed, but plan details could not be refreshed.')
      setBillingInfo(billing)
      loadAudit()
    } catch (error) { setSubscriptionError(error.message) } finally { setSubscriptionBusy(false) }
  }
  const loadAiLedger = useCallback(async () => {
    if (!user.isOwner) return
    try {
      const response = await fetch('/api/billing/ai-ledger?limit=50', { credentials: 'same-origin' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load AI credit ledger.')
      setAiLedgerEntries(result.entries || []); setAiLedgerSummary(result.summary || null); setAiLedgerError('')
    } catch (error) { setAiLedgerError(error.message) }
  }, [user.isOwner])
  useEffect(() => {
    if (!user.isOwner) return
    let active = true
    fetch('/api/billing/ai-ledger?limit=50', { credentials: 'same-origin' }).then(async (response) => {
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load AI credit ledger.')
      if (active) { setAiLedgerEntries(result.entries || []); setAiLedgerSummary(result.summary || null); setAiLedgerError('') }
    }).catch((error) => { if (active) setAiLedgerError(error.message) })
    return () => { active = false }
  }, [user.isOwner])
  const adjustAiCredits = async (event) => {
    event.preventDefault(); setAiLedgerBusy(true); setAiLedgerError('')
    try {
      const response = await fetch('/api/billing/ai-ledger', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ creditsDelta: Number(aiAdjustmentAmount), reason: aiAdjustmentReason, idempotencyKey: crypto.randomUUID() }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not adjust AI credits.')
      setAiAdjustmentAmount(''); setAiAdjustmentReason(''); await loadAiLedger()
    } catch (error) { setAiLedgerError(error.message) } finally { setAiLedgerBusy(false) }
  }
  const loadAudit = useCallback(async () => {
    if (!user.isOwner) return
    try {
      const response = await fetch('/api/audit?limit=100', { credentials: 'same-origin' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load audit history.')
      setAuditEvents(result.events || [])
      setAuditError('')
    } catch (error) { setAuditError(error.message) }
  }, [user.isOwner])
  useEffect(() => {
    let active = true
    fetch('/api/users', { credentials: 'same-origin' }).then(async (response) => {
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load workspace users.')
      if (active) { setTeam(result.users); setRoles(result.roles || []) }
    }).catch((error) => { if (active) setTeamError(error.message) })
    if (user.isOwner) fetch('/api/roles', { credentials: 'same-origin' }).then(async (response) => {
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load roles.')
      if (active) setRoles(result.roles)
    }).catch((error) => { if (active) setRoleError(error.message) })
    if (user.isOwner) fetch('/api/audit?limit=100', { credentials: 'same-origin' }).then(async (response) => {
      const result = await response.json()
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
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not add this account.')
      setTeam((previous) => [...previous, result.user]); setMemberName(''); setMemberEmail(''); setMemberPassword(''); setMemberManagerId(''); loadAudit()
    } catch (error) { setTeamError(error.message) } finally { setTeamBusy(false) }
  }
  const updateMember = async (member, changes) => {
    setTeamError('')
    try {
      const response = await fetch(`/api/users/${member.id}`, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes) })
      const result = await response.json()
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
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not remove account.')
      setTeam((previous) => previous.filter((item) => item.id !== member.id))
      loadAudit()
    } catch (error) { setTeamError(error.message) }
  }
  const saveRole = async (role, creating = false) => {
    setRoleBusy(true); setRoleError('')
    try {
      const response = await fetch(creating ? '/api/roles' : `/api/roles/${role.id}`, { method: creating ? 'POST' : 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(role) })
      const result = await response.json()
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
      const result = await response.json()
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
      const result = await response.json()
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
      const current = await currentResponse.json()
      if (!currentResponse.ok) throw new Error(current.error || 'Could not create a safety backup before restore.')
      downloadBackup({ ...current.backup, settings }, 'pre-restore-safety')
      const response = await fetch('/api/backup/restore', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ backup: imported }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not restore this backup.')
      if (imported.settings) setSettings(imported.settings)
      setBackupNotice('Backup restored. Reloading the workspace…')
      window.setTimeout(() => window.location.reload(), 500)
    } catch (error) { setBackupError(error instanceof SyntaxError ? 'Choose a valid RecruitOS JSON backup.' : error.message) } finally { setBackupBusy(false) }
  }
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
      <div className="workspace-module-heading"><div><h2>Workspace preferences</h2><p>Set the defaults used across this workspace.</p></div></div>
      <section className="billing-plan-section">
        <div className="workspace-module-heading"><div><h2>Plan & usage</h2><p>Current workspace plan, included limits and the proposed SaaS catalogue.</p></div></div>
        {billingLoading ? <div className="related-empty">Loading plan and usage…</div> : billingError ? <div className="document-error" role="alert">{billingError}</div> : billingInfo && <>
          <div className="billing-current-plan">
            <div><span>Current plan</span><strong>{billingInfo.plan?.name || 'Free'}</strong><small>{billingInfo.subscription?.status === 'trialing' ? '14-day trial · no card or automatic charge' : billingInfo.subscription?.status === 'expired' ? 'Trial ended · Free plan active' : billingInfo.plan?.status === 'draft' ? 'Draft plan · no paid subscription is active' : billingInfo.plan?.status || 'Plan status unavailable'}</small></div>
            <div className="billing-status-pill">{billingInfo.enforcement?.enabled ? 'Enforcement enabled' : 'Informational only'}</div>
          </div>
          <div className="billing-subscription-actions">
            {billingInfo.subscription?.status === 'trialing' ? <div className="billing-trial-notice"><strong>Free trial active</strong><span>{billingInfo.subscription.daysRemaining} day{billingInfo.subscription.daysRemaining === 1 ? '' : 's'} remaining · ends {billingInfo.subscription.trialEndsAt ? new Date(billingInfo.subscription.trialEndsAt).toLocaleDateString('en-IN') : 'soon'} · no card and no automatic charge</span></div> : <div className="billing-trial-notice"><strong>{billingInfo.subscription?.status === 'expired' ? 'Trial ended · Free plan active' : 'Try paid features free for 14 days'}</strong><span>No card required. Trial ends automatically and returns to Free; no automatic charge.</span></div>}
            {user.isOwner && billingInfo.subscription?.status !== 'trialing' && billingInfo.subscription?.trialUsed !== true && billingInfo.plan?.id === 'free' && <div className="billing-trial-controls"><label>Trial plan<select value={trialPlanId} onChange={(event) => setTrialPlanId(event.target.value)} disabled={subscriptionBusy}><option value="starter">Starter</option><option value="growth">Growth</option><option value="professional">Professional</option></select></label><button className="primary-button" onClick={() => updateSubscription('start_trial', trialPlanId)} disabled={subscriptionBusy}>{subscriptionBusy ? 'Starting…' : 'Start 14-day trial'}</button></div>}
            {user.isOwner && billingInfo.subscription?.status === 'trialing' && <button className="secondary-button" onClick={() => updateSubscription('switch_to_free')} disabled={subscriptionBusy}>{subscriptionBusy ? 'Updating…' : 'End trial & switch to Free'}</button>}
            {subscriptionError && <div className="document-error" role="alert">{subscriptionError}</div>}
          </div>
          <div className="billing-usage-grid">
            {['seats', 'activeJobs', 'storageBytes'].map((key) => {
              const value = billingInfo.usage?.[key]
              const limit = billingInfo.entitlements?.limits?.[key]
              const label = key === 'seats' ? 'Team seats' : key === 'activeJobs' ? 'Active jobs' : 'Storage'
              const currentLabel = key === 'storageBytes' ? 'Usage not measured' : (value ?? '—') + ' used'
              const limitLabel = limit == null ? 'Unlimited' : key === 'storageBytes' ? (Number(limit) / 1024 ** 3).toFixed(0) + ' GB limit' : 'of ' + limit
              const percent = key !== 'storageBytes' && limit != null && Number(limit) > 0 ? Math.min(100, (Number(value) || 0) / Number(limit) * 100) : 0
              return <div className="billing-usage-card" key={key}><span>{label}</span><strong>{currentLabel}</strong><small>{limitLabel}</small>{key !== 'storageBytes' && limit != null && <div className="billing-usage-bar"><i style={{ width: percent + '%' }} /></div>}</div>
            })}
            <div className="billing-usage-card"><span>AI credits</span><strong>{billingInfo.aiCredits?.used ?? 0} used / {billingInfo.aiCredits?.limit ?? 'Unlimited'} per month</strong><small>{billingInfo.aiCredits?.remaining == null ? 'No monthly limit' : billingInfo.aiCredits.remaining + ' remaining'} · 1 credit per successful AI generation</small>{billingInfo.aiCredits?.limit != null && Number(billingInfo.aiCredits.limit) > 0 && <div className="billing-usage-bar"><i style={{ width: Math.min(100, (Number(billingInfo.aiCredits.used) || 0) / Number(billingInfo.aiCredits.limit) * 100) + '%' }} /></div>}{billingInfo.aiCredits?.byTask && Object.keys(billingInfo.aiCredits.byTask).length > 0 && <small>By task: {Object.entries(billingInfo.aiCredits.byTask).map(([task, count]) => task + ' ' + count).join(' · ')}</small>}</div>
          </div>
          <div className="billing-catalogue-heading"><strong>Draft plan catalogue</strong><small>Proposed prices only · checkout is not available</small></div>
          <div className="billing-plan-catalogue">{(billingInfo.catalogue?.publicPlans || []).map((plan) => <article className={plan.id === billingInfo.plan?.id ? 'billing-plan-card current' : 'billing-plan-card'} key={plan.id}>
            <div className="billing-plan-card-top"><strong>{plan.name}</strong>{plan.id === billingInfo.plan?.id && <span>Current</span>}</div>
            <div className="billing-price">{plan.monthlyPriceInr == null ? 'Custom' : plan.monthlyPriceInr === 0 ? 'Free' : '₹' + plan.monthlyPriceInr.toLocaleString('en-IN')}<small>{plan.monthlyPriceInr > 0 ? '/ month' : ''}</small></div>
            {plan.annualPriceInr > 0 && <small>Annual: ₹{plan.annualPriceInr.toLocaleString('en-IN')}</small>}
            <div className="billing-plan-details"><span>{plan.limits.seats == null ? 'Unlimited' : plan.limits.seats} seats</span><span>{plan.limits.activeJobs == null ? 'Unlimited' : plan.limits.activeJobs} active jobs</span><span>{plan.limits.storageBytes == null ? 'Custom' : (plan.limits.storageBytes / 1024 ** 3).toFixed(0) + ' GB'} storage</span><span>{plan.includedAiCredits == null ? 'Custom AI credits' : plan.includedAiCredits + ' AI credits / month'}</span></div>
            <button type="button" className="secondary-button" disabled>{plan.id === billingInfo.plan?.id ? 'Current plan' : 'Upgrade coming soon'}</button>
          </article>)}</div>
          <div className="team-access-note">{billingInfo.enforcement?.reason || 'Plan limits are currently informational.'} Plan prices, limits and features are draft configuration—not final commercial terms.</div>
        </>}
      </section>
      {user.isOwner && <section className="billing-ai-ledger">
        <div className="workspace-module-heading"><div><h3>AI Credits Ledger</h3><p>Append-only history. Monthly included credits expire; admin adjustments are tracked separately and do not change AI limits. No payment/top-up system is active.</p></div><button type="button" className="secondary-button" onClick={loadAiLedger}>Refresh ledger</button></div>
        {aiLedgerError && <div className="document-error" role="alert">{aiLedgerError}</div>}
        <div className="billing-ledger-balance-grid">
          <div><span>Included balance</span><strong>{aiLedgerSummary?.balanceByBucket?.included ?? 0}</strong></div>
          <div><span>Purchased balance</span><strong>{aiLedgerSummary?.balanceByBucket?.purchased ?? 0}</strong></div>
          <div><span>Admin adjustments</span><strong>{aiLedgerSummary?.balanceByBucket?.admin ?? 0}</strong></div>
          <div><span>Unmetered usage</span><strong>{aiLedgerSummary?.balanceByBucket?.unmetered ?? 0}</strong></div>
        </div>
        <form className="billing-ledger-adjustment" onSubmit={adjustAiCredits}>
          <label>Adjustment (+ / −)<input type="number" step="1" min="-10000" max="10000" value={aiAdjustmentAmount} onChange={(event) => setAiAdjustmentAmount(event.target.value)} required placeholder="e.g. 25 or -5" /></label>
          <label>Reason<input value={aiAdjustmentReason} onChange={(event) => setAiAdjustmentReason(event.target.value)} minLength="3" maxLength="300" required placeholder="Required audit reason" /></label>
          <button className="secondary-button" disabled={aiLedgerBusy}>{aiLedgerBusy ? "Saving…" : "Record adjustment"}</button>
        </form>
        <div className="billing-ledger-table-wrap"><table className="billing-ledger-table"><thead><tr><th>Date</th><th>Type</th><th>Bucket</th><th>Credits</th><th>Task / reason</th></tr></thead><tbody>
          {aiLedgerEntries.map((entry) => <tr key={entry.id}><td>{entry.createdAt ? new Date(entry.createdAt).toLocaleString("en-IN") : "—"}</td><td>{entry.type.replaceAll("_", " ")}</td><td>{entry.bucket}</td><td className={entry.creditsDelta < 0 ? "negative" : "positive"}>{entry.creditsDelta > 0 ? "+" : ""}{entry.creditsDelta}</td><td>{entry.task || entry.reason || "—"}</td></tr>)}
          {!aiLedgerEntries.length && <tr><td colSpan="5">No ledger entries yet.</td></tr>}
        </tbody></table></div>
      </section>}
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
        <div className="workspace-module-heading"><div><h2>Team hierarchy</h2><p>Set each member’s role and reporting manager.</p></div></div>
        <div className="team-access-note">Accounts are stored by the local API. Set a temporary password and share it directly with the team member; email invitations are not sent. Role and access changes appear after the member refreshes.</div>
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
  const [draft, setDraft] = useState(() => role || { name: '', description: '', modules: ['Dashboard'], canEdit: true, canManageTeam: false })
  const lockedOwner = role?.id === 'owner'
  const setField = (key, value) => setDraft((previous) => ({ ...previous, [key]: value }))
  const toggleModule = (module) => setDraft((previous) => ({ ...previous, modules: previous.modules.includes(module) ? previous.modules.filter((item) => item !== module) : [...previous.modules, module] }))
  return <form className="role-editor" onSubmit={(event) => { event.preventDefault(); onSave(draft) }}>
    <div className="role-editor-heading"><strong>{creating ? 'Create role' : draft.name}</strong>{role?.builtIn && <span>Standard role · owner editable</span>}</div>
    <div className="role-editor-fields"><label>Role name<input required maxLength={80} value={draft.name} onChange={(event) => setField('name', event.target.value)} /></label><label>Description<input maxLength={240} value={draft.description || ''} onChange={(event) => setField('description', event.target.value)} /></label></div>
    <div className="role-module-grid">{modules.map((module) => <label key={module}><input type="checkbox" checked={draft.modules.includes(module)} disabled={lockedOwner} onChange={() => toggleModule(module)} />{module}</label>)}</div>
    <div className="role-permission-toggles"><label><input type="checkbox" checked={draft.canEdit} disabled={lockedOwner} onChange={(event) => setField('canEdit', event.target.checked)} />Can edit records</label><label><input type="checkbox" checked={draft.canManageTeam} disabled={lockedOwner} onChange={(event) => setField('canManageTeam', event.target.checked)} />Can manage team accounts</label>{lockedOwner && <small>Owner permissions stay unrestricted.</small>}</div>
    <div className="role-editor-actions"><button className="primary-button" disabled={busy}>{creating ? 'Create role' : 'Save role'}</button>{creating ? <button type="button" className="secondary-button" onClick={onCancel}>Cancel</button> : role.id !== 'owner' && <button type="button" className="text-button" onClick={onDelete}>Remove role</button>}</div>
  </form>
}

function ReportsPanel({ requirements, candidates, interviews, placements, invoices, collections, recruiters, vendors, clients }) {
  const [period, setPeriod] = useState('This month')
  const [reportNow] = useState(() => new Date())
  const [customStart, setCustomStart] = useState(() => [reportNow.getFullYear(), String(reportNow.getMonth() + 1).padStart(2, '0'), String(reportNow.getDate()).padStart(2, '0')].join('-'))
  const [customEnd, setCustomEnd] = useState(() => [reportNow.getFullYear(), String(reportNow.getMonth() + 1).padStart(2, '0'), String(reportNow.getDate()).padStart(2, '0')].join('-'))
  const reportBounds = (() => {
    const start = new Date(reportNow.getFullYear(), reportNow.getMonth(), 1)
    let end = new Date(reportNow.getFullYear(), reportNow.getMonth() + 1, 1)
    if (period === 'This week') { start.setDate(reportNow.getDate() - ((reportNow.getDay() + 6) % 7)); start.setHours(0, 0, 0, 0); end.setTime(start.getTime()); end.setDate(end.getDate() + 7) }
    else if (period === 'This quarter') { start.setMonth(Math.floor(reportNow.getMonth() / 3) * 3, 1); end = new Date(start.getFullYear(), start.getMonth() + 3, 1) }
    else if (period === 'This year') { start.setMonth(0, 1); end = new Date(reportNow.getFullYear() + 1, 0, 1) }
    else if (period === 'Custom range') {
      const rangeStart = new Date(customStart + 'T00:00:00')
      const rangeEnd = new Date(customEnd + 'T00:00:00')
      rangeEnd.setDate(rangeEnd.getDate() + 1)
      return { start: rangeStart, end: rangeEnd }
    } else if (period === 'All time') return null
    return { start, end }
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
  const periodCollections = collections.filter((item) => inPeriod(item.receivedDate || item.createdAt))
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
    ['Active recruiters', recruiters.filter((item) => item.status === 'Active').length, 'Current roster'],
    ['Active vendors', vendors.filter((item) => item.status === 'Active').length, 'Current partners'],
  ]
  const maxValue = Math.max(1, ...metrics.map(([, value]) => Number.isFinite(Number(value)) ? Number(value) : 0))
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
    const invoiceKeys = new Set(clientInvoices.map((invoice) => invoice.invoice))
    const received = periodCollections.filter((receipt) => invoiceKeys.has(receipt.invoice) || clientInvoices.some((invoice) => String(receipt.invoiceId) === String(invoice.id))).reduce((sum, receipt) => sum + (Number(receipt.received) || 0), 0)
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
      <div className="reports-grid">{metrics.map(([label, value, detail]) => <div className="report-card panel" key={label}><span>{label}</span><strong>{Number.isFinite(Number(value)) ? Number(value).toLocaleString('en-IN') : '—'}</strong><small>{detail}</small><div className="report-bar"><i style={{ width: (Number.isFinite(Number(value)) ? Math.max(5, (Number(value) / maxValue) * 100) : 0) + '%' }} /></div></div>)}</div>
      <div className="panel report-summary"><div className="workspace-module-heading"><div><h2>Recruitment activity</h2><p>{period} view</p></div></div><div className="report-activity">{summaryRows.map(([label, total, sub]) => <div className="report-activity-row" key={label}><strong>{label}</strong><span>{total}</span><small>{sub}</small></div>)}</div></div>
      <div className="panel report-summary"><div className="workspace-module-heading"><div><h2>Recruiter productivity</h2><p>Joined placements, fees and estimated incentive · {period}</p></div></div><div className="table-wrap"><table className="workspace-register-table"><thead><tr><th>RECRUITER</th><th>ASSIGNED</th><th>SUBMISSIONS</th><th>JOINED</th><th>TARGET</th><th>PLACEMENT FEES</th><th>EST. INCENTIVE</th><th>PAID INCENTIVE</th></tr></thead><tbody>{recruiterPerformance.map(({ recruiter, assignedCandidates, submissionCount, joined, fees, incentive, paidIncentive }) => <tr key={recruiter.id}><td>{recruiter.name}</td><td>{assignedCandidates}</td><td>{submissionCount}</td><td>{joined}</td><td>{recruiter.monthlyTarget ? joined + ' / ' + recruiter.monthlyTarget : 'Not set'}</td><td>₹{fees.toLocaleString('en-IN')}</td><td>₹{incentive.toLocaleString('en-IN')}</td><td>₹{paidIncentive.toLocaleString('en-IN')}</td></tr>)}</tbody></table></div></div>
      <div className="panel report-summary"><div className="workspace-module-heading"><div><h2>Client account performance</h2><p>Invoices and received amounts are matched to the client register · {period}</p></div></div><div className="table-wrap"><table className="workspace-register-table"><thead><tr><th>CLIENT</th><th>INVOICES</th><th>INVOICED</th><th>RECEIVED</th><th>JOINED</th></tr></thead><tbody>{clientPerformance.map(({ client, invoiceCount, invoiceValue, received, joined }) => <tr key={client.id}><td>{client.company}</td><td>{invoiceCount}</td><td>₹{invoiceValue.toLocaleString('en-IN')}</td><td>₹{received.toLocaleString('en-IN')}</td><td>{joined}</td></tr>)}{!clientPerformance.length && <tr><td colSpan="5">No linked client activity for this period.</td></tr>}</tbody></table></div></div>
      <div className="panel report-summary"><div className="workspace-module-heading"><div><h2>Vendor contribution</h2><p>Candidate submissions and joined placement fees · {period}</p></div></div><div className="table-wrap"><table className="workspace-register-table"><thead><tr><th>VENDOR</th><th>SUBMISSIONS</th><th>JOINED</th><th>PLACEMENT FEES</th><th>EST. COMMISSION</th></tr></thead><tbody>{vendorPerformance.map(({ vendor, submitted, joined, fees, estimatedCommission }) => <tr key={vendor.id}><td>{vendor.name}</td><td>{submitted}</td><td>{joined}</td><td>₹{fees.toLocaleString('en-IN')}</td><td>₹{estimatedCommission.toLocaleString('en-IN')}</td></tr>)}{!vendorPerformance.length && <tr><td colSpan="5">No linked vendor activity for this period.</td></tr>}</tbody></table></div></div>
    </section>
  )
}


function agreementTerms(record) {
  return { agreement: record.agreement || '', client: record.client || '', type: record.type || '', feeModel: record.feeModel || '', feeRate: Number(record.feeRate) || 0, fixedFee: Number(record.fixedFee) || 0, paymentTerms: record.paymentTerms || '', replacementDays: Number(record.replacementDays) || 0, noticePeriod: record.noticePeriod || '', startDate: record.startDate || '', endDate: record.endDate || '', value: Number(record.value) || 0, status: record.status || '' }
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
  const [moduleToday] = useState(() => new Date())
  const [expanded, setExpanded] = useState(null)
  const [candidateSearch, setCandidateSearch] = useState('')
  const [candidatePickerOpen, setCandidatePickerOpen] = useState(false)
  const [financePageData, setFinancePageData] = useState(null)
  const [financePageLoading, setFinancePageLoading] = useState(false)
  const [financePageError, setFinancePageError] = useState('')
  const [financeReload, setFinanceReload] = useState(0)
  const [agreementPageData, setAgreementPageData] = useState(null)
  const [agreementPageLoading, setAgreementPageLoading] = useState(false)
  const [agreementPageError, setAgreementPageError] = useState('')
  const [agreementReload, setAgreementReload] = useState(0)
  const [agreementTypeFilter, setAgreementTypeFilter] = useState('All')
  const [agreementExporting, setAgreementExporting] = useState(false)
  const [agreementExportError, setAgreementExportError] = useState('')
  const config = configs[activePage]
  const tabDocumentTypes = { Agreements: 'Client Agreement', Candidates: 'Candidate CV', Placements: 'Placement Offer Letter', Invoices: 'Invoice', Vendors: 'Vendor Agreement' }[activePage]
  const rows = workspaceData[activePage] || EMPTY_ROWS
  const replacementCaseOpen = activePage === 'Placements' && (form.replacementCaseStatus || 'Not applicable') !== 'Not applicable'
  const offerChecklistItems = Array.isArray(form.offerChecklist) ? form.offerChecklist : []
  const offerRequiredItems = offerChecklistItems.filter((item) => item.required !== false)
  const offerCompletedRequired = offerRequiredItems.filter((item) => item.done).length
  const offerDefinitionsLocked = Boolean(editing && editing.status !== 'Offer Draft') || form.status !== 'Offer Draft'
  const offerCompletionLocked = !editing || ['Joined', 'Replacement', 'Cancelled'].includes(editing?.status) || ['Joined', 'Replacement', 'Cancelled'].includes(form.status)
  const recruiters = workspaceData.Recruiters || EMPTY_ROWS
  const codePrefixes = { Agreements: 'AGR', Placements: 'PLC', Collections: 'COL', Recruiters: 'RCR', Vendors: 'VND' }
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return rows.filter((item) => (!query || Object.values(item).some((value) => String(value ?? '').toLowerCase().includes(query))) &&
      (filter === 'All' || item.status === filter))
  }, [rows, search, filter])
  const pageSize = 25
  const page = modulePages[activePage] || 1
  const setPage = (nextPage) => setModulePages((pages) => ({ ...pages, [activePage]: typeof nextPage === 'function' ? nextPage(pages[activePage] || 1) : nextPage }))
  const financeServerPaginationEnabled = import.meta.env?.VITE_FINANCE_REGISTRY_SERVER_PAGINATION === 'true'
  const useServerFinancePagination = financeServerPaginationEnabled && ['Invoices', 'Collections'].includes(activePage)
  const financeStatusOptions = config?.fields.find(([key]) => key === 'status')?.[4] || []
  const financeFilter = financeStatusOptions.includes(filter) ? filter : 'All'
  const financeRequestKey = JSON.stringify({ view: activePage, query: search.trim(), status: financeFilter, page, pageSize })
  const agreementServerPaginationEnabled = import.meta.env?.VITE_AGREEMENT_REGISTRY_SERVER_PAGINATION === 'true'
  const useServerAgreementPagination = agreementServerPaginationEnabled && activePage === 'Agreements'
  const agreementStatusOptions = config?.fields.find(([key]) => key === 'status')?.[4] || []
  const agreementTypeOptions = config?.fields.find(([key]) => key === 'type')?.[4] || []
  const agreementFilter = agreementStatusOptions.includes(filter) ? filter : 'All'
  const agreementRequestKey = JSON.stringify({ view: 'agreements', query: search.trim(), status: agreementFilter, type: agreementTypeFilter, page, pageSize })

  useEffect(() => {
    if (!useServerFinancePagination) {
      setFinancePageLoading(false)
      setFinancePageError('')
      return undefined
    }
    const controller = new AbortController()
    setFinancePageLoading(true)
    setFinancePageError('')
    fetchFinanceRegistryPage({
      view: activePage.toLowerCase(), query: search, status: financeFilter, page, pageSize, signal: controller.signal,
    }).then((result) => {
      if (!controller.signal.aborted) setFinancePageData({ ...result, requestKey: financeRequestKey })
    }).catch((error) => {
      if (!controller.signal.aborted) {
        setFinancePageData(null)
        setFinancePageError(error?.message || 'Could not load the finance register.')
      }
    }).finally(() => {
      if (!controller.signal.aborted) setFinancePageLoading(false)
    })
    return () => controller.abort()
  }, [useServerFinancePagination, activePage, search, financeFilter, page, pageSize, financeRequestKey, financeReload, workspaceData])

  useEffect(() => {
    if (!useServerAgreementPagination) {
      setAgreementPageLoading(false)
      setAgreementPageError('')
      return undefined
    }
    const controller = new AbortController()
    setAgreementPageLoading(true)
    setAgreementPageError('')
    fetchAgreementRegistryPage({
      query: search, status: agreementFilter, type: agreementTypeFilter, page, pageSize, signal: controller.signal,
    }).then((result) => {
      if (!controller.signal.aborted) setAgreementPageData({ ...result, requestKey: agreementRequestKey })
    }).catch((error) => {
      if (!controller.signal.aborted) {
        setAgreementPageData(null)
        setAgreementPageError(error?.message || 'Could not load the Agreements register.')
      }
    }).finally(() => {
      if (!controller.signal.aborted) setAgreementPageLoading(false)
    })
    return () => controller.abort()
  }, [useServerAgreementPagination, search, agreementFilter, agreementTypeFilter, page, pageSize, agreementRequestKey, agreementReload, workspaceData])

  const financePageReady = useServerFinancePagination && financePageData?.requestKey === financeRequestKey
  const agreementPageReady = useServerAgreementPagination && agreementPageData?.requestKey === agreementRequestKey
  const serverPageReady = useServerAgreementPagination ? agreementPageReady : useServerFinancePagination ? financePageReady : false
  const serverPageLoading = useServerAgreementPagination ? agreementPageLoading : useServerFinancePagination ? financePageLoading : false
  const serverPageError = useServerAgreementPagination ? agreementPageError : useServerFinancePagination ? financePageError : ''
  const displayTotal = useServerAgreementPagination
    ? (agreementPageReady ? agreementPageData.total : 0)
    : useServerFinancePagination ? (financePageReady ? financePageData.total : 0) : filtered.length
  const pageCount = Math.max(1, Math.ceil(displayTotal / pageSize))
  const currentPage = serverPageReady ? Math.min(page, pageCount) : page
  const pageRows = useServerAgreementPagination
    ? (agreementPageReady ? agreementPageData.rows : EMPTY_ROWS)
    : useServerFinancePagination
      ? (financePageReady ? financePageData.rows : EMPTY_ROWS)
      : filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  useEffect(() => {
    if (serverPageReady && page > pageCount) setModulePages((pages) => ({ ...pages, [activePage]: pageCount }))
  }, [serverPageReady, page, pageCount, activePage])

  const exportAgreementCsv = async () => {
    setAgreementExporting(true)
    setAgreementExportError('')
    try {
      const result = await fetchAgreementRegistryCsv({ query: search, status: agreementFilter, type: agreementTypeFilter })
      downloadBlob(result.filename, result.blob)
    } catch (error) {
      setAgreementExportError(error?.message || 'Could not export the Agreements register.')
    } finally {
      setAgreementExporting(false)
    }
  }
  if (activePage === 'Reports') return <ReportsPanel requirements={requirements} candidates={candidates} interviews={interviews} placements={workspaceData.Placements} invoices={workspaceData.Invoices} collections={workspaceData.Collections} recruiters={workspaceData.Recruiters} vendors={workspaceData.Vendors} clients={clients} />
  if (activePage === 'Settings') return <SettingsPanel settings={settings} setSettings={setSettings} user={user} />

  const statuses = config.fields.find(([key]) => key === 'status')?.[4] || []
  const pendingCount = rows.filter((item) => ['Pending', 'Draft', 'Overdue', 'Offer Extended', 'On Leave'].includes(item.status)).length
  const totalAmount = activePage === 'Invoices' ? rows.reduce((sum, item) => sum + invoiceAdjustedTotal(item), 0) : activePage === 'Collections' ? rows.reduce((sum, item) => sum + (Number(item.received) || 0), 0) : rows.reduce((sum, item) => sum + (Number(item.amount || item.fee || item.commission || item.value) || 0), 0)
  const openForm = (item = null) => {
    setEditing(item)
    setFormError('')
    const initial = item ? { ...item } : Object.fromEntries(config.fields.map(([key, , type, , options]) => [key, type === 'select' ? options[0] : '']))
    if (activePage === 'Placements') {
      const source = item?.offerChecklist
      initial.offerChecklist = Array.isArray(source)
        ? source.map((entry) => typeof entry === 'string' ? { label: entry, required: true, done: false } : { ...entry })
        : typeof source === 'string'
          ? source.split(',').map((label) => label.trim()).filter(Boolean).map((label) => ({ label, required: true, done: false }))
          : item && ['Offer Draft', 'Offer Extended', 'Offer Accepted'].includes(item.status)
            ? DEFAULT_OFFER_DOCUMENTS.map((label) => ({ label, required: true, done: false }))
            : item ? [] : DEFAULT_OFFER_DOCUMENTS.map((label) => ({ label, required: true, done: false }))
    }
    if (item && activePage === 'Placements' && !item.candidateId) initial.candidateId = candidates.find((person) => person.name === item.candidate)?.id || ''
    if (!item && activePage === 'Invoices') initial.invoice = nextInvoiceNumber(rows)
    if (!item && codePrefixes[activePage]) initial.recordCode = nextRecordCode(rows, codePrefixes[activePage])
    setCandidateSearch('')
    setCandidatePickerOpen(false)
    setForm(initial)
    setFormOpen(true)
  }
  const updateField = (event) => setForm((previous) => ({ ...previous, [event.target.name]: event.target.value }))
  const updateOfferDocument = (index, patch) => setForm((previous) => ({
    ...previous,
    offerChecklist: (previous.offerChecklist || []).map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item),
  }))
  const addOfferDocument = () => setForm((previous) => ({
    ...previous,
    offerChecklist: [...(previous.offerChecklist || []), { label: '', required: true, done: false }],
  }))
  const removeOfferDocument = (index) => setForm((previous) => ({
    ...previous,
    offerChecklist: (previous.offerChecklist || []).filter((item, itemIndex) => itemIndex !== index),
  }))
  const clientPlacements = workspaceData.Placements.filter((p) => !form.client || p.client === form.client)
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
  const invoiceSubtotal = (Array.isArray(form.lineItems) ? form.lineItems : []).reduce((sum, item) => sum + (Number(item.amount) || 0), 0) || Number(form.amount) || 0
  const invoiceGst = invoiceSubtotal * (Number(form.taxRate) || 0) / 100
  const invoiceTds = invoiceSubtotal * (Number(form.tdsRate) || 0) / 100
  const invoiceTotal = invoiceSubtotal + invoiceGst - invoiceTds
  const matchingInvoiceCandidates = candidatesForClient.filter((person) => [person.name, person.recordCode, person.email, person.role].some((value) => (value || '').toLowerCase().includes(candidateSearch.trim().toLowerCase())))
  const allVisibleCandidatesSelected = matchingInvoiceCandidates.length > 0 && matchingInvoiceCandidates.every((person) => selectedInvoiceCandidateIds.includes(person.id))
  const getAgreementFeeLines = (candidateIds, currentForm) => {
    const agreement = activeClientAgreements.find((item) => String(item.id) === String(currentForm.agreementId))
    if (!agreement) return currentForm.lineItems || []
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
    if (activePage === 'Invoices' && !selectedInvoiceCandidateIds.length) { setFormError('Select at least one candidate before saving this invoice.'); return }
    const record = { ...form, ...(codePrefixes[activePage] ? { recordCode: editing?.recordCode || form.recordCode || nextRecordCode(rows, codePrefixes[activePage]) } : {}) }
    if (['Agreements', 'Invoices'].includes(activePage)) record.clientId = clients.find((client) => client.company === record.client)?.id || null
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
      const invoice = (workspaceData.Invoices || []).find((item) => item.invoice === record.invoice || String(item.id) === String(record.invoiceId))
      if (!invoice) { setFormError('Select an invoice before recording a receipt.'); return }
      if (!['Sent', 'Partially Paid', 'Overdue'].includes(invoice.status) && !(editing && invoice.status === 'Paid')) { setFormError('Only issued invoices can receive payments.'); return }
      const previousReceipts = rows.filter((item) => item.id !== editing?.id && (String(item.invoiceId) === String(invoice.id) || item.invoice === invoice.invoice)).reduce((sum, item) => sum + (Number(item.received) || 0), 0)
      const received = Number(record.received) || 0
      if (received < 0 || received + previousReceipts > invoiceAdjustedTotal(invoice)) { setFormError('This receipt is higher than the invoice balance.'); return }
      record.invoice = invoice.invoice
      record.invoiceId = invoice.id
      record.client = invoice.client
      record.dueDate = invoice.dueDate
      record.amount = invoiceAdjustedTotal(invoice)
      record.receivedDate = record.receivedDate || new Date().toISOString()
      const fullyReceived = received + previousReceipts >= record.amount
      const overdue = record.dueDate && new Date(record.dueDate + 'T23:59:59') < new Date()
      record.status = fullyReceived ? 'Collected' : received + previousReceipts > 0 ? 'Partial' : overdue ? 'Overdue' : 'Pending'
    }
    if (activePage === 'Invoices') {
      const selectedAgreement = (workspaceData.Agreements || []).find((agreement) => String(agreement.id) === String(record.agreementId) && (agreement.clientId ? String(agreement.clientId) === String(record.clientId) : agreement.client === record.client))
      if (record.agreementId && record.agreementId !== 'manual' && !selectedAgreement) { setFormError('Choose an active agreement for this client or select manual terms.'); return }
      record.agreementId = selectedAgreement?.id || null
      record.agreement = selectedAgreement?.agreement || ''
      record.agreementTermsSnapshot = selectedAgreement ? { ...agreementTerms(selectedAgreement), capturedAt: new Date().toISOString() } : null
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
      record.subtotal = record.lineItems.reduce((sum, item) => sum + item.amount, 0)
      record.gstAmount = Number((record.subtotal * (Number(record.taxRate) || 0) / 100).toFixed(2))
      record.tdsAmount = Number((record.subtotal * (Number(record.tdsRate) || 0) / 100).toFixed(2))
      record.amount = Number((record.subtotal + record.gstAmount - record.tdsAmount).toFixed(2))
      if (record.amount <= 0) { setFormError('Enter a positive fee for at least one candidate.'); return }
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
      record.offerChecklist = (Array.isArray(record.offerChecklist) ? record.offerChecklist : []).map((entry) => ({
        ...(entry?.id ? { id: entry.id } : {}),
        label: String(typeof entry === 'string' ? entry : entry?.label || '').trim(),
        required: typeof entry?.required === 'boolean' ? entry.required : true,
        done: entry?.done === true,
        ...(entry?.completedAt ? { completedAt: entry.completedAt } : {}),
        ...(entry?.completedBy ? { completedBy: entry.completedBy } : {}),
      }))
      const validDateOnly = (value) => { if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const date = new Date(value + 'T00:00:00.000Z'); return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value }
      if (!editing && record.status !== 'Offer Draft') { setFormError('Create an Offer Draft first, then extend and accept the offer before joining.'); return }
      const offerDetailsChanged = !editing || editing.status !== record.status || String(editing.offerDate ?? '') !== String(record.offerDate ?? '') || String(editing.offerAmount ?? '') !== String(record.offerAmount ?? '')
      if (['Offer Extended', 'Offer Accepted'].includes(record.status) && offerDetailsChanged && (!validDateOnly(record.offerDate) || !Number.isFinite(Number(record.offerAmount)) || Number(record.offerAmount) <= 0)) {
        setFormError('Enter a valid offer date and positive offered salary before extending or accepting the offer.'); return
      }
      const joiningTransition = record.status === 'Joined' && editing?.status !== 'Joined'
      if (joiningTransition) {
        if (editing?.status !== 'Offer Accepted') { setFormError('Only an accepted offer can be confirmed as Joined.'); return }
        if (!validDateOnly(record.joiningDate)) { setFormError('Confirm a valid joining date before marking the placement as Joined.'); return }
        if (!validDateOnly(record.offerDate) || !Number.isFinite(Number(record.offerAmount)) || Number(record.offerAmount) <= 0) { setFormError('The accepted offer needs a valid offer date and positive offered salary.'); return }
        const requiredDocuments = record.offerChecklist.filter((entry) => entry.required)
        if (!requiredDocuments.length || requiredDocuments.some((entry) => !entry.done)) { setFormError('Complete every required offer document before confirming the placement as Joined.'); return }
      }
      record.replacementCaseStatus = record.replacementCaseStatus || 'Not applicable'
      if (record.replacementCaseStatus !== 'Not applicable') {
        if (!record.replacementReason?.trim()) { setFormError('Add the claim reason before saving this replacement case.'); return }
        if (!record.requestedResolution) { setFormError('Choose the requested resolution before saving this replacement case.'); return }
        if (['Resolved', 'Declined'].includes(record.replacementCaseStatus) && String(record.resolutionNotes || '').trim().length < 10) { setFormError('Enter at least 10 characters of resolution notes before closing this case.'); return }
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
      const invoiceId = record.invoiceId
      const invoice = (data.Invoices || []).find((item) => String(item.id) === String(invoiceId))
      const received = nextRows.filter((item) => String(item.invoiceId) === String(invoiceId) || item.invoice === invoice?.invoice).reduce((sum, item) => sum + (Number(item.received) || 0), 0)
      const adjustedTotal = invoiceAdjustedTotal(invoice)
      const invoiceStatus = received >= adjustedTotal ? (adjustedTotal === 0 ? 'Credited' : 'Paid') : received > 0 ? 'Partially Paid' : invoice?.dueDate && new Date(invoice.dueDate + 'T23:59:59') < new Date() ? 'Overdue' : invoice?.status === 'Draft' ? 'Draft' : 'Sent'
      return { ...data, Collections: nextRows, Invoices: (data.Invoices || []).map((item) => String(item.id) === String(invoiceId) ? { ...item, status: invoiceStatus } : item) }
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
  const updateAgreementApproval = (agreement, nextStatus) => {
    const at = new Date().toISOString()
    const transition = { status: nextStatus, at, by: user?.name || 'Workspace user' }
    setWorkspaceData((data) => ({ ...data, Agreements: (data.Agreements || []).map((item) => {
      if (item.id !== agreement.id) return item
      const terms = { ...agreementTerms(item), status: nextStatus === 'Approved' ? 'Active' : 'Pending' }
      const priorVersions = item.versions?.length ? item.versions : [{ version: 1, savedAt: item.updatedAt || item.createdAt || at, savedBy: 'Earlier version', terms: agreementTerms(item) }]
      const previous = priorVersions[priorVersions.length - 1]
      const versions = JSON.stringify(previous.terms) === JSON.stringify(terms) ? priorVersions : [...priorVersions, { version: (previous.version || 0) + 1, savedAt: at, savedBy: user?.name || 'Workspace user', terms }]
      return { ...item, status: terms.status, approvalHistory: [...(item.approvalHistory || []), transition], approvedAt: nextStatus === 'Approved' ? at : item.approvedAt || '', approvedBy: nextStatus === 'Approved' ? user?.name || '' : item.approvedBy || '', updatedAt: at, versions }
    }) }))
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
  const collectionFollowUps = activePage === 'Collections' ? rows.filter((item) => item.followUpDate && item.followUpDate <= localDateString(moduleToday) && item.status !== 'Collected').sort((a, b) => a.followUpDate.localeCompare(b.followUpDate)) : []
  const ageingBuckets = activePage === 'Collections' ? [
    { label: '0–30 days', min: 0, max: 30, total: 0 }, { label: '31–60 days', min: 31, max: 60, total: 0 }, { label: '61–90 days', min: 61, max: 90, total: 0 }, { label: '90+ days', min: 91, max: Infinity, total: 0 },
  ].map((bucket) => ({ ...bucket, total: (workspaceData.Invoices || []).reduce((sum, invoice) => {
    const daysLeft = daysUntilDate(invoice.dueDate, moduleToday)
    const balance = Math.max(0, invoiceAdjustedTotal(invoice) - rows.filter((receipt) => String(receipt.invoiceId) === String(invoice.id) || receipt.invoice === invoice.invoice).reduce((paid, receipt) => paid + (Number(receipt.received) || 0), 0))
    const overdueDays = daysLeft === null ? -1 : -daysLeft
    return sum + (balance > 0 && overdueDays >= bucket.min && overdueDays <= bucket.max ? balance : 0)
  }, 0) })) : []
  return (
    <section className="workspace-module">
      <div className="workspace-module-summary">{metricLabels.map((label, index) => <div className="workspace-module-stat panel" key={label}><span>{label}</span><strong>{index === 3 ? '₹' + metrics[index].toLocaleString('en-IN') : metrics[index]}</strong><small>{index === 2 ? 'Items to review or follow up' : index === 3 ? 'Recorded value' : 'In this workspace'}</small></div>)}</div>
      {renewalAlerts.length > 0 && <section className="panel agreement-renewal-alerts"><div className="workspace-module-heading"><div><h2>Renewals due</h2><p>Review agreements ending within 30 days or already past their end date.</p></div><strong>{renewalAlerts.length}</strong></div><div>{renewalAlerts.map(({ agreement, days }) => <article key={agreement.id}><div><strong>{agreement.agreement}</strong><small>{agreement.client} · {agreement.endDate}</small></div><span>{days < 0 ? `Overdue by ${Math.abs(days)} days` : days === 0 ? 'Ends today' : `Due in ${days} days`}</span><button className="text-button" onClick={() => openForm(agreement)}>Review</button></article>)}</div></section>}
      {activePage === 'Collections' && <section className="panel collection-ageing"><div className="workspace-module-heading"><div><h2>Overdue invoice ageing</h2><p>Outstanding balances grouped from invoice due dates and recorded receipts.</p></div></div><div className="collection-ageing-grid">{ageingBuckets.map((bucket) => <article key={bucket.label}><span>{bucket.label}</span><strong>₹{bucket.total.toLocaleString('en-IN')}</strong></article>)}</div></section>}
      {collectionFollowUps.length > 0 && <section className="panel crm-follow-up-alerts"><div className="panel-heading"><div><h3>Collection follow-ups due</h3><p>Assigned invoices that need a payment follow-up.</p></div><strong>{collectionFollowUps.length}</strong></div><div className="crm-follow-up-list">{collectionFollowUps.slice(0, 6).map((item) => <article key={item.id}><div><strong>{item.invoice} · {item.client}</strong><small>{item.followUpNote || 'No follow-up note'} · {item.followUpOwner || 'Unassigned'}</small></div><span>{item.followUpDate < localDateString(moduleToday) ? 'Overdue' : 'Due today'} · {item.followUpDate}</span><button className="text-button" onClick={() => openForm(item)}>Update</button></article>)}</div></section>}
      <section className="panel workspace-register">
        <div className="workspace-module-heading"><div><h2>{config.title}</h2><p>{config.subtitle}</p></div><div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>{useServerAgreementPagination && (user?.isOwner || (user?.permissions?.canEdit === true && user?.permissions?.modules?.includes('Agreements'))) && <button type="button" className="secondary-button" disabled={agreementExporting || agreementPageLoading} onClick={exportAgreementCsv}>{agreementExporting ? 'Preparing CSV…' : '↓ Download CSV'}</button>}<button className="primary-button" onClick={() => openForm()}>＋ {config.add}</button></div></div>
        <div className="workspace-module-filters"><label><span>⌕</span><input value={search} onChange={(event) => { setPage(1); setSearch(event.target.value) }} placeholder={config.search} /></label><select aria-label={'Filter ' + activePage + ' by status'} value={activePage === 'Agreements' ? agreementFilter : filter} onChange={(event) => { setPage(1); setFilter(event.target.value) }}><option>All</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select>{useServerAgreementPagination && <select aria-label="Filter Agreements by type" value={agreementTypeFilter} onChange={(event) => { setPage(1); setAgreementTypeFilter(event.target.value) }}><option>All</option>{agreementTypeOptions.map((type) => <option key={type}>{type}</option>)}</select>}</div>
        {serverPageLoading && <p className="workspace-pagination-status" role="status">Loading {activePage.toLowerCase()}…</p>}
        {serverPageError && <div className="document-error" role="alert"><span>{serverPageError}</span><button type="button" className="text-button" onClick={() => useServerAgreementPagination ? setAgreementReload((value) => value + 1) : setFinanceReload((value) => value + 1)}>Retry</button></div>}
        {useServerAgreementPagination && agreementExportError && <div className="document-error" role="alert">{agreementExportError}</div>}
        <div className="table-wrap"><table className="workspace-register-table"><thead><tr>{config.columns.map(([, label]) => <th key={label}>{label}</th>)}<th>ACTIONS</th></tr></thead><tbody>{pageRows.map((item) => {
          const ownerKind = activePage === 'Vendors' ? 'vendor' : 'client'
          const rowExpanded = expanded?.page === activePage && expanded?.id === item.id && expanded?.kind === ownerKind
          const agreementHistoryRecord = useServerAgreementPagination
            ? (workspaceData.Agreements || []).find((record) => String(record.id) === String(item.id))
            : item
          const agreementHistoryVersions = Array.isArray(agreementHistoryRecord?.versions)
            && (!useServerAgreementPagination || (agreementHistoryRecord.versions.length === Number(item.versionCount) && String(agreementHistoryRecord.updatedAt || '') === String(item.updatedAt || '')))
            ? agreementHistoryRecord.versions : []
          const agreementApprovalHistory = useServerAgreementPagination ? [] : (item.approvalHistory || [])
          const relatedClient = clients.find((client) => client.company === item.client) || { id: item.clientId || item.client, company: item.client || 'Client', status: 'Active' }
          const canOpenClient = ['Invoices', 'Agreements', 'Placements', 'Collections'].includes(activePage)
          const renewalDays = activePage === 'Agreements' ? daysUntilDate(item.endDate, moduleToday) : null
          const guaranteeDaysLeft = activePage === 'Placements' ? daysUntilDate(item.guaranteeUntil, moduleToday) : null
          const checklistRows = Array.isArray(item.offerChecklist) ? item.offerChecklist : []
          const requiredChecklistRows = checklistRows.filter((entry) => entry.required !== false)
          const completedRequiredRows = requiredChecklistRows.filter((entry) => entry.done).length
          return <Fragment key={item.id}><tr>{config.columns.map(([key], columnIndex) => <td key={key}>{activePage === 'Placements' && key === 'offerChecklistProgress' ? (requiredChecklistRows.length ? completedRequiredRows + '/' + requiredChecklistRows.length + ' required' : 'Not configured') : key === 'status' ? <span className={'status ' + (['Active', 'Paid', 'Collected', 'Joined', 'Credited'].includes(item[key]) ? 'status-active' : ['Overdue', 'Expired', 'Cancelled'].includes(item[key]) ? 'status-filled' : 'status-hold')}>{item[key]}{renewalDays !== null && renewalDays <= 30 && <small className="renewal-hint">{renewalDays < 0 ? 'End date passed · review renewal' : 'Renewal due in ' + renewalDays + ' days'}</small>}{guaranteeDaysLeft !== null && guaranteeDaysLeft <= 30 && <small className="renewal-hint">{guaranteeDaysLeft < 0 ? 'Guarantee ended ' + Math.abs(guaranteeDaysLeft) + ' days ago' : guaranteeDaysLeft === 0 ? 'Guarantee ends today' : 'Guarantee ends in ' + guaranteeDaysLeft + ' days'}</small>}</span> : activePage === 'Recruiters' && key === 'placements' ? workspaceData.Placements.filter((placement) => placement.status === 'Joined' && (placement.recruiterId ? String(placement.recruiterId) === String(item.id) : placement.recruiter === item.name)).length : activePage === 'Vendors' && key === 'placements' ? workspaceData.Placements.filter((placement) => placement.status === 'Joined' && (placement.vendorId ? String(placement.vendorId) === String(item.id) : placement.vendor === item.name)).length : activePage === 'Vendors' && key === 'commissionRate' ? `${Number(item[key]) || 0}%` : activePage === 'Invoices' && key === 'amount' ? '₹' + invoiceAdjustedTotal(item).toLocaleString('en-IN') : ['amount', 'received', 'fee', 'commission', 'value', 'offerAmount', 'incentivePerPlacement'].includes(key) ? '₹' + (Number(item[key]) || 0).toLocaleString('en-IN') : key === 'client' && canOpenClient ? <button className="related-name-link" aria-expanded={rowExpanded} onClick={() => setExpanded(rowExpanded ? null : { page: activePage, id: item.id, kind: 'client', owner: relatedClient })}>{item.client || '—'}</button> : key === 'agreementId' && activePage === 'Invoices' ? item.agreement || 'Manual terms' : key === 'candidate' && activePage === 'Invoices' ? <><InvoiceCandidateSummary item={item} /><InvoiceAdjustments invoice={item} allInvoices={workspaceData.Invoices} workspaceData={workspaceData} setWorkspaceData={setWorkspaceData} documents={documents} setDocuments={setDocuments} settings={settings} documentsReady={documentsReady} clients={clients} candidates={candidates} user={user} /></> : <>{item[key] || '—'}{columnIndex === 0 && item.recordCode && <small className="record-code">{item.recordCode}</small>}</>}</td>)}<td><div className="register-row-actions">{activePage === 'Invoices' && <details className="agreement-history"><summary>Approval history · {item.approvalHistory?.length || 0}</summary><div>{item.approvalHistory?.length ? item.approvalHistory.map((entry, index) => <article key={index}><strong>{entry.status}</strong><small>{new Date(entry.at).toLocaleString('en-IN')} · {entry.by}</small></article>) : <small>No invoice approvals recorded.</small>}</div></details>}{activePage === 'Invoices' && user?.permissions?.canEdit !== false && item.status === 'Draft' && <button className="text-button" onClick={() => updateInvoiceStatus(item, 'Pending Approval')}>Request approval</button>}{activePage === 'Invoices' && user?.permissions?.canEdit !== false && item.status === 'Pending Approval' && <button className="text-button" onClick={() => updateInvoiceStatus(item, 'Approved')}>Approve</button>}{activePage === 'Invoices' && user?.permissions?.canEdit !== false && item.status === 'Approved' && <button className="text-button" onClick={() => updateInvoiceStatus(item, 'Sent')}>Mark sent</button>}{activePage === 'Agreements' && <details className="agreement-history"><summary>History · {useServerAgreementPagination ? (Number(item.versionCount) || 0) : agreementHistoryVersions.length}</summary><div>{agreementHistoryVersions.length ? agreementHistoryVersions.map((version) => <article key={version.version}><strong>Version {version.version}</strong><small>{version.savedAt ? new Date(version.savedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Date not recorded'} · {version.savedBy || 'Workspace user'}</small><span>{version.terms?.client} · {version.terms?.type} · {version.terms?.status}</span><span>Renewal: {version.terms?.endDate || 'Not set'} · ₹{(Number(version.terms?.value) || 0).toLocaleString('en-IN')}</span>{agreementApprovalHistory.map((entry, index) => <small key={index}>Approval: {entry.status} · {new Date(entry.at).toLocaleString('en-IN')} · {entry.by}</small>)}</article>) : useServerAgreementPagination ? <article><strong>{Number(item.versionCount) || 0} version(s) recorded</strong><small>{Number(item.eventCount) || 0} audit event(s) · Latest activity {item.latestEventAt ? new Date(item.latestEventAt).toLocaleString('en-IN') : 'not recorded'}</small><span>Detailed version snapshots are shown when the compatibility snapshot matches the current relational version and update timestamp.</span></article> : <small>History starts when this agreement is saved.</small>}</div></details>}{activePage === 'Agreements' && user?.permissions?.canEdit !== false && item.status === 'Draft' && <button className="text-button" onClick={() => updateAgreementApproval(item, 'Submitted')}>Request approval</button>}{activePage === 'Agreements' && user?.permissions?.canEdit !== false && item.status === 'Pending' && <button className="text-button" onClick={() => updateAgreementApproval(item, 'Approved')}>Approve</button>}{activePage === 'Recruiters' && <details className="agreement-history"><summary>Incentives · {item.incentives?.length || 0}</summary><div><RecruiterIncentives owner={item} placements={workspaceData.Placements || []} setWorkspaceData={setWorkspaceData} user={user} /></div></details>}{activePage === 'Vendors' && <button className="text-button" aria-expanded={rowExpanded} onClick={() => setExpanded(rowExpanded ? null : { page: activePage, id: item.id, kind: 'vendor', owner: item })}>{rowExpanded ? 'Hide' : 'Related'}</button>}{activePage === 'Placements' && item.status === 'Joined' && item.guaranteeUntil && daysUntilDate(item.guaranteeUntil, moduleToday) >= 0 && Number(item.guaranteeDays) > 0 && (item.replacementCaseStatus || 'Not applicable') === 'Not applicable' && <button className="text-button" onClick={() => { openForm(item); setForm({ ...item, replacementCaseStatus: 'Reported' }) }}>Start replacement case</button>}{activePage === 'Placements' && Boolean((item.replacementCaseHistory?.length || 0) || item.replacementCaseId || (item.replacementCaseStatus && item.replacementCaseStatus !== 'Not applicable')) && <details className="agreement-history"><summary>Case history · {item.replacementCaseHistory?.length || 0}</summary><div><article><strong>{item.replacementCaseId || 'Legacy replacement case'}</strong><small>Reported {item.replacementReportedAt || 'date unavailable'} · {item.replacementCaseHistory?.[0]?.actorName || item.replacementOpenedBy || 'Legacy actor'}</small><span>Current status: {item.replacementCaseStatus || 'Reported'}</span>{item.replacementClosedAt && <small>Closed {item.replacementClosedAt} · {item.replacementClosedBy || 'Owner'}</small>}</article>{(item.replacementCaseHistory || []).map((entry) => <article key={entry.id}><strong>{entry.action === 'status_changed' ? entry.fromStatus + ' → ' + entry.toStatus : entry.action === 'note_added' ? 'Case note added' : 'Case reported'}</strong><small>{entry.at ? new Date(entry.at).toLocaleString('en-IN') : 'Timestamp unavailable'} · {entry.actorName || entry.actorId || 'Workspace user'}</small>{entry.reason && <span>{entry.reason}</span>}{entry.note && <span>{entry.note}</span>}{entry.resolutionNotes && <span>Resolution: {entry.resolutionNotes}</span>}</article>)}</div></details>}{tabDocumentTypes && <InlineDocumentActions documents={documents} setDocuments={setDocuments} settings={settings} documentsReady={documentsReady} type={tabDocumentTypes} contextType={activePage} record={item} clients={clients} candidates={candidates} placements={workspaceData.Placements} vendors={workspaceData.Vendors} user={user} />}<button className="text-button" onClick={() => openForm(item)}>Edit</button></div></td></tr>{rowExpanded && <tr className="related-records-row"><td colSpan={config.columns.length + 1}><RelatedRecordsPanel kind={expanded.kind} owner={relatedOwner} workspaceData={workspaceData} setWorkspaceData={setWorkspaceData} user={user} requirements={requirements} clients={clients} candidates={candidates} documents={documents} setDocuments={setDocuments} settings={settings} documentsReady={documentsReady} initialTab={expanded.kind === 'vendor' ? 'Overview' : activePage === 'Agreements' ? 'Agreements' : activePage === 'Placements' ? 'Placements' : 'Invoices'} /></td></tr>}</Fragment>
        })}</tbody></table></div>
        {displayTotal > pageSize && <div className="workspace-pagination"><span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, displayTotal)} of {displayTotal}</span><div><button className="secondary-button" disabled={currentPage === 1 || serverPageLoading} onClick={() => setPage((current) => current - 1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="secondary-button" disabled={currentPage === pageCount || serverPageLoading} onClick={() => setPage((current) => current + 1)}>Next</button></div></div>}
        {!serverPageLoading && !serverPageError && displayTotal === 0 && <div className="crm-empty"><strong>No {activePage.toLowerCase()} found</strong><span>Try another search or add a record.</span></div>}
      </section>
      {formOpen && <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormOpen(false) }}><section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="workspace-form-title"><div className="workspace-module-heading"><div><h2 id="workspace-form-title">{editing ? 'Edit ' + activePage.slice(0, -1) : config.add}</h2><p>Update the workspace record details.</p></div><button className="crm-row-action" aria-label="Close" onClick={() => setFormOpen(false)}>×</button></div><form onSubmit={saveRecord}><div className="crm-form-grid">{formError && <div className="document-error" role="alert">{formError}</div>}{codePrefixes[activePage] && <label>{activePage.slice(0, -1)} ID<input readOnly value={form.recordCode || editing?.recordCode || ''} /></label>}{config.fields.map(([key, label, type, required, options]) => <label className={key === 'candidate' && ['Invoices','Placements'].includes(activePage) ? 'form-wide' : ''} key={key}>{label}{activePage === 'Placements' && key === 'replacementCaseStatus' ? <select name={key} value={form[key] || 'Not applicable'} onChange={updateField}>{replacementStatusOptions(editing?.replacementCaseStatus || 'Not applicable', Boolean(user?.isOwner)).map((status) => <option key={status}>{status}</option>)}</select> : activePage === 'Placements' && key === 'requestedResolution' && replacementCaseOpen ? <input readOnly value={form[key] || ''} /> : activePage === 'Placements' && key === 'candidate' ? <select required disabled={replacementCaseOpen} value={form.candidateId || candidates.find((person) => person.name === form.candidate)?.id || ''} onChange={(event) => { const person = candidates.find((candidate) => String(candidate.id) === event.target.value); setForm((previous) => ({ ...previous, candidateId: person?.id || '', candidate: person?.name || '', role: person?.role || previous.role })) }}><option value="">Select candidate</option>{candidates.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.recordCode || `ID ${person.id}`} · {person.email || person.phone || 'No contact'}</option>)}</select> : activePage === 'Placements' && key === 'recruiter' ? <select value={form.recruiterId || recruiters.find((person) => person.name === form.recruiter)?.id || ''} onChange={(event) => { const person = recruiters.find((recruiter) => String(recruiter.id) === event.target.value); setForm((previous) => ({ ...previous, recruiterId: person?.id || '', recruiter: person?.name || '' })) }}><option value="">Unassigned</option>{recruiters.filter((person) => person.status === 'Active' || String(person.id) === String(form.recruiterId)).map((person) => <option key={person.id} value={person.id}>{person.name} · {person.email || person.specialty || 'Recruiter'}</option>)}</select> : activePage === 'Placements' && key === 'client' ? <select required disabled={replacementCaseOpen} value={form.client || ''} onChange={(event) => setForm((previous) => ({ ...previous, client: event.target.value, clientId: clients.find((client) => client.company === event.target.value)?.id || '' }))}><option value="">Select client</option>{clients.map((client) => <option key={client.id} value={client.company}>{client.company}</option>)}</select> : activePage === 'Placements' && key === 'vendor' ? <select value={form.vendorId || (workspaceData.Vendors || []).find((vendor) => vendor.name === form.vendor)?.id || ''} onChange={(event) => { const vendor = (workspaceData.Vendors || []).find((item) => String(item.id) === event.target.value); setForm((previous) => ({ ...previous, vendorId: vendor?.id || '', vendor: vendor?.name || '' })) }}><option value="">No vendor partner</option>{(workspaceData.Vendors || []).filter((vendor) => vendor.status === 'Active' || String(vendor.id) === String(form.vendorId)).map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name} · {vendor.recordCode || 'Vendor'}</option>)}</select> : activePage === 'Collections' && key === 'invoice' ? <select required name="invoice" value={form.invoice || ''} disabled={Boolean(editing)} onChange={(event) => { const invoice = (workspaceData.Invoices || []).find((item) => item.invoice === event.target.value); setForm((previous) => ({ ...previous, invoice: invoice?.invoice || '', invoiceId: invoice?.id || '', client: invoice?.client || '', dueDate: invoice?.dueDate || '', amount: invoiceAdjustedTotal(invoice), received: editing?.received || 0, status: 'Pending' })) }}><option value="">Select invoice</option>{(workspaceData.Invoices || []).filter((invoice) => ['Sent', 'Partially Paid', 'Overdue'].includes(invoice.status)).map((invoice) => <option key={invoice.id} value={invoice.invoice}>{invoice.invoice} · {invoice.client} · ₹{invoiceAdjustedTotal(invoice).toLocaleString('en-IN')}</option>)}{!(workspaceData.Invoices || []).some((invoice) => ['Sent', 'Partially Paid', 'Overdue'].includes(invoice.status)) && <option value="" disabled>No issued invoices — approve and send a draft invoice first</option>}</select> : activePage === 'Collections' && ['client','dueDate','amount','status'].includes(key) ? <input name={key} value={form[key] || ''} readOnly aria-readonly="true" /> : (key === 'client' && ['Agreements','Invoices'].includes(activePage)) ? <select required={required} name="client" value={form.client || ''} onChange={(e) => { updateField(e); if (activePage === 'Invoices') { setCandidateSearch(''); setCandidatePickerOpen(false); setForm((prev) => ({ ...prev, client: e.target.value, agreementId: 'manual', candidate: '', candidateNames: [], candidateIds: [], candidateId: '', candidateLabel: '', lineItems: [], amount: '' })) } }}><option value="">Select client</option>{clients.map((c) => <option key={c.id} value={c.company}>{c.company}</option>)}</select> : key === 'agreementId' && activePage === 'Invoices' ? <select value={form.agreementId || 'manual'} onChange={(event) => { const nextForm = { ...form, agreementId: event.target.value }; setForm({ ...nextForm, lineItems: getAgreementFeeLines(selectedInvoiceCandidateIds, nextForm) }) }}><option value="manual">Manual terms / no active agreement</option>{activeClientAgreements.map((agreement) => <option key={agreement.id} value={agreement.id}>{agreement.agreement} · {agreement.feeModel || agreement.type}</option>)}</select> : key === 'candidate' && activePage === 'Invoices' ? <><InvoiceCandidatePicker candidates={candidatesForClient} selected={selectedInvoiceCandidateIds} search={candidateSearch} setSearch={setCandidateSearch} open={candidatePickerOpen} setOpen={setCandidatePickerOpen} toggleVisible={toggleVisibleCandidates} allVisibleSelected={allVisibleCandidatesSelected} toggleCandidate={(person, checked) => setForm((prev) => { const currentIds = Array.isArray(prev.candidateIds) && prev.candidateIds.length ? prev.candidateIds : selectedInvoiceCandidateIds; const selected = new Set(currentIds); if (checked) selected.add(person.id); else selected.delete(person.id); const ids = [...selected]; const selectedPeople = candidates.filter((candidate) => ids.includes(candidate.id)); return { ...prev, candidateIds: ids, candidateNames: selectedPeople.map((candidate) => candidate.name), candidate: selectedPeople.map((candidate) => candidate.name).join(', '), lineItems: getAgreementFeeLines(ids, prev) } })} /><small>Candidate IDs, emails and roles help distinguish people with the same name.</small><InvoiceLineItems candidates={candidates} candidateIds={selectedInvoiceCandidateIds} form={form} setForm={setForm} /></> : activePage === 'Invoices' && key === 'status' ? <input readOnly value={form.status || 'Draft'} /> : activePage === 'Invoices' && key === 'amount' ? <input required name={key} type="number" min="0.01" step="0.01" value={invoiceTotal.toFixed(2)} readOnly /> : type === 'select' ? <select required={required} disabled={activePage === 'Placements' && replacementCaseOpen && ['requestedResolution'].includes(key)} name={key} value={form[key] ?? ''} onChange={updateField}>{options.map((option) => <option key={option}>{option}</option>)}</select> : <input required={required || (activePage === 'Placements' && key === 'resolutionNotes' && ['Resolved', 'Declined'].includes(form.replacementCaseStatus))} readOnly={activePage === 'Placements' && replacementCaseOpen && ['role','joiningDate','guaranteeDays','guaranteeUntil','replacementReason'].includes(key)} type={type} min={type === 'number' ? '0' : undefined} max={['taxRate','tdsRate'].includes(key) ? '100' : undefined} name={key} value={form[key] ?? ''} onChange={updateField} />}</label>)}{activePage === 'Placements' && <section className="offer-checklist-editor form-wide" aria-label="Offer document checklist">
  <div className="offer-checklist-heading"><div><strong>Offer document checklist</strong><small>{offerCompletedRequired} of {offerRequiredItems.length} required documents complete · {offerChecklistItems.length} total</small></div>{!offerDefinitionsLocked && <button type="button" className="text-button" disabled={offerChecklistItems.length >= 30} onClick={addOfferDocument}>＋ Add document</button>}</div>
  {!editing && <p className="offer-checklist-hint">Save this offer draft first. The server will assign document IDs; completion can then be recorded with an authenticated actor and timestamp.</p>}
  {editing && offerChecklistItems.some((entry) => !entry.id) && <p className="offer-checklist-hint">Save once to initialize server document IDs before recording completion.</p>}
  {offerChecklistItems.map((entry, index) => <div className="offer-checklist-row" key={entry.id || entry.label + '-' + index}>
    <label className="offer-checklist-label"><input type="checkbox" checked={Boolean(entry.done)} disabled={offerCompletionLocked || !entry.id || Boolean(entry.done)} onChange={(event) => updateOfferDocument(index, { done: event.target.checked })} /><input aria-label={'Offer document name ' + (index + 1)} value={entry.label || ''} maxLength={120} required disabled={offerDefinitionsLocked || Boolean(entry.done)} onChange={(event) => updateOfferDocument(index, { label: event.target.value })} placeholder="Document name" /></label>
    <label className="offer-checklist-required"><input type="checkbox" checked={entry.required !== false} disabled={offerDefinitionsLocked || Boolean(entry.done)} onChange={(event) => updateOfferDocument(index, { required: event.target.checked })} /> Required</label>
    {entry.done ? <small className="offer-checklist-attribution">Completed {entry.completedAt ? new Date(entry.completedAt).toLocaleString('en-IN') : 'in legacy record'} · {entry.completedBy || 'Legacy record'}</small> : <small className="offer-checklist-attribution">Pending</small>}
    {!offerDefinitionsLocked && !entry.done && <button type="button" className="text-button" onClick={() => removeOfferDocument(index)}>Remove</button>}
  </div>)}
  {!offerChecklistItems.length && <small className="offer-checklist-hint">Add at least one required document before confirming a candidate joining.</small>}
</section>}</div><div className="crm-form-actions"><button type="button" className="secondary-button" onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" className="primary-button">{editing ? 'Save changes' : 'Save record'}</button></div></form></section></div>}
    </section>
  )
}

export default WorkspaceModules
