import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  createPrivacyRequest,
  getPrivacyRequest,
  listPrivacyRequests,
  transitionPrivacyRequest,
} from './privacyRequestClient.js'
import './PrivacyRequests.css'

const PAGE_SIZE = 25
const CATEGORIES = [
  'profile', 'resume', 'applications', 'interviews', 'communications',
  'consent_records', 'documents', 'financial_references', 'audit_metadata',
]
const STATUSES = [
  'received', 'awaiting_clarification', 'in_review', 'approved',
  'rejected', 'cancelled', 'fulfilled',
]
const ACTIONS = {
  verify_identity: { label: 'Verify identity', method: true, evidence: true },
  fail_identity: { label: 'Reject identity verification', reason: ['identity_not_verified', 'authority_not_verified'] },
  start_review: { label: 'Start review' },
  request_clarification: { label: 'Request clarification', reason: ['missing_scope', 'identity_evidence', 'authority_evidence', 'ambiguous_request', 'other'] },
  approve: { label: 'Approve request' },
  reject: { label: 'Reject request', reason: ['identity_not_verified', 'authority_not_verified', 'out_of_scope', 'duplicate', 'other'] },
  cancel: { label: 'Cancel request', reason: ['requester_cancelled', 'superseded'] },
  place_legal_hold: { label: 'Place legal hold', reason: ['legal_hold_required', 'other_approved'], evidence: true },
  release_legal_hold: { label: 'Release legal hold', reason: ['hold_released'], evidence: true },
}
const REASONS = {
  identity_not_verified: 'Identity not verified',
  authority_not_verified: 'Representative authority not verified',
  out_of_scope: 'Outside request scope',
  duplicate: 'Duplicate request',
  other: 'Other approved reason',
  missing_scope: 'Request scope is incomplete',
  identity_evidence: 'Additional identity evidence required',
  authority_evidence: 'Additional authority evidence required',
  ambiguous_request: 'Request is ambiguous',
  requester_cancelled: 'Requester cancelled',
  superseded: 'Superseded by another request',
  legal_hold_required: 'Legal hold required',
  other_approved: 'Other approved reason',
  hold_released: 'Legal hold released',
}

function label(value) {
  return String(value || '').replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}
function date(value) {
  if (!value) return 'Not provided'
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? 'Invalid date' : parsed.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
}
function terminal(status) { return ['fulfilled', 'rejected', 'cancelled'].includes(status) }

export default function PrivacyRequests({ user }) {
  const [statusFilter, setStatusFilter] = useState('all')
  const [dueFilter, setDueFilter] = useState('all')
  const [offset, setOffset] = useState(0)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState({ requests: [], total: 0, limit: PAGE_SIZE, offset: 0 })
  const [selectedId, setSelectedId] = useState('')
  const [selected, setSelected] = useState(null)
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [actionType, setActionType] = useState('')
  const [reasonCode, setReasonCode] = useState('')
  const [method, setMethod] = useState('verified_email')
  const [evidenceRef, setEvidenceRef] = useState('')
  const [showIntake, setShowIntake] = useState(false)
  const [intake, setIntake] = useState({
    subjectRef: '',
    requesterRef: '',
    requesterType: 'data_subject',
    authorityEvidenceRef: '',
    requestType: 'access',
    channel: 'portal',
    policyVersion: '',
    privacyNoticeVersion: '',
    sourceReference: '',
  })
  const [categories, setCategories] = useState(['profile'])

  const loadList = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await listPrivacyRequests({ status: statusFilter, limit: PAGE_SIZE, offset })
      setPage(result)
      if (selectedId && !result.requests.some((item) => item.id === selectedId) && offset > 0 && result.total <= offset) {
        setOffset(Math.max(0, Math.floor(Math.max(0, result.total - 1) / PAGE_SIZE) * PAGE_SIZE))
      }
    } catch (loadError) {
      setError(loadError.message || 'Could not load privacy requests.')
    } finally {
      setLoading(false)
    }
  }, [statusFilter, offset, selectedId])

  useEffect(() => { loadList() }, [loadList])

  useEffect(() => {
    if (!selectedId) {
      setSelected(null)
      return undefined
    }
    let active = true
    setDetailLoading(true)
    setError('')
    getPrivacyRequest(selectedId).then((request) => {
      if (active) setSelected(request)
    }).catch((loadError) => {
      if (active) {
        setSelected(null)
        setError(loadError.message || 'Could not load this privacy request.')
      }
    }).finally(() => { if (active) setDetailLoading(false) })
    return () => { active = false }
  }, [selectedId])

  const visibleRows = useMemo(() => {
    const query = search.trim().toLowerCase()
    const now = Date.now()
    const filtered = page.requests.filter((item) => {
      const matchesSearch = !query || [
        item.id, item.requestType, item.status, item.verificationStatus,
        ...(item.requestedCategories || []),
      ].join(' ').toLowerCase().includes(query)
      const due = item.dueAt ? Date.parse(item.dueAt) : NaN
      const matchesDue = dueFilter === 'all'
        || (dueFilter === 'no_due_date' && !item.dueAt)
        || (dueFilter === 'overdue' && !terminal(item.status) && Number.isFinite(due) && due < now)
        || (dueFilter === 'due_soon' && !terminal(item.status) && Number.isFinite(due) && due >= now && due <= now + 7 * 86400000)
      return matchesSearch && matchesDue
    })
    return filtered
  }, [page.requests, search, dueFilter])

  const beginAction = (type) => {
    const config = ACTIONS[type]
    setActionType(type)
    setReasonCode(config?.reason?.[0] || '')
    setEvidenceRef('')
    setMethod('verified_email')
    setError('')
    setNotice('')
  }

  const submitAction = async (event) => {
    event.preventDefault()
    if (!selected || !actionType || saving) return
    const config = ACTIONS[actionType]
    const command = { type: actionType, expectedVersion: selected.version }
    if (config?.method) command.method = method
    if (config?.evidence) command.evidenceRef = evidenceRef.trim()
    if (config?.reason) command.reasonCode = reasonCode
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const result = await transitionPrivacyRequest(selected.id, command)
      setSelected(result.request)
      setActionType('')
      setNotice('Privacy request updated. The review event was saved.')
      await loadList()
    } catch (saveError) {
      setError(saveError.message || 'The review action could not be saved.')
      if (saveError.status === 409) {
        getPrivacyRequest(selected.id).then(setSelected).catch(() => {})
        loadList()
      }
    } finally {
      setSaving(false)
    }
  }

  const submitIntake = async (event) => {
    event.preventDefault()
    if (saving || !categories.length) return
    setSaving(true)
    setError('')
    setNotice('')
    const payload = {
      ...intake,
      subjectRef: intake.subjectRef.trim(),
      requesterRef: intake.requesterRef.trim(),
      authorityEvidenceRef: intake.authorityEvidenceRef.trim() || undefined,
      sourceReference: intake.sourceReference.trim() || undefined,
      requestedCategories: categories,
    }
    try {
      const result = await createPrivacyRequest(payload)
      setShowIntake(false)
      setIntake({
        subjectRef: '', requesterRef: '', requesterType: 'data_subject',
        authorityEvidenceRef: '', requestType: 'access', channel: 'portal',
        policyVersion: '', privacyNoticeVersion: '', sourceReference: '',
      })
      setCategories(['profile'])
      setStatusFilter('all')
      setOffset(0)
      setSelectedId(result.request.id)
      setSelected(result.request)
      setNotice(result.duplicate ? 'Existing privacy request recovered.' : 'Privacy request registered and saved.')
      await loadList()
    } catch (saveError) {
      setError(saveError.message || 'The privacy request could not be registered.')
    } finally {
      setSaving(false)
    }
  }

  const availableActions = useMemo(() => {
    if (!selected || terminal(selected.status)) return []
    const actions = []
    if (selected.verificationStatus === 'pending' && ['received', 'awaiting_clarification'].includes(selected.status)) {
      actions.push('verify_identity', 'fail_identity')
    }
    if (selected.verificationStatus === 'verified' && ['received', 'awaiting_clarification'].includes(selected.status)) actions.push('start_review')
    if (selected.status === 'in_review' && selected.verificationStatus === 'verified') actions.push('request_clarification', 'approve', 'reject')
    actions.push('cancel')
    actions.push(selected.legalHold?.active ? 'release_legal_hold' : 'place_legal_hold')
    return actions
  }, [selected])

  if (user?.isOwner !== true) {
    return <section className="privacy-panel"><h2>Owner access required</h2><p>Privacy request administration is restricted to the active workspace owner.</p></section>
  }

  const pageCount = Math.max(1, Math.ceil(page.total / PAGE_SIZE))
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1
  const selectedAction = ACTIONS[actionType]

  return (
    <div className="privacy-page">
      <div className="privacy-intro">
        <div><h2>Privacy request register</h2><p>Review data-subject requests, verify identity and record each decision. Personal data is not shown in the queue.</p></div>
        <button type="button" className="primary-button" onClick={() => { setShowIntake((value) => !value); setError(''); setNotice('') }}>{showIntake ? 'Close intake' : '＋ Register request'}</button>
      </div>

      {notice && <div className="privacy-alert privacy-alert-success" role="status">{notice}</div>}
      {error && <div className="privacy-alert privacy-alert-error" role="alert">{error}</div>}

      {showIntake && (
        <section className="privacy-panel privacy-intake" aria-labelledby="privacy-intake-title">
          <div className="privacy-panel-heading"><div><h3 id="privacy-intake-title">Register a privacy request</h3><p>Use opaque internal references only. Do not enter names, email addresses, phone numbers or CV text.</p></div></div>
          <form onSubmit={submitIntake}>
            <div className="privacy-form-grid">
              <label>Subject reference<input required maxLength={160} value={intake.subjectRef} onChange={(event) => setIntake((value) => ({ ...value, subjectRef: event.target.value }))} placeholder="candidate:123" /></label>
              <label>Requester reference<input required maxLength={160} value={intake.requesterRef} onChange={(event) => setIntake((value) => ({ ...value, requesterRef: event.target.value }))} placeholder="candidate:123" /></label>
              <label>Requester type<select value={intake.requesterType} onChange={(event) => setIntake((value) => ({ ...value, requesterType: event.target.value }))}><option value="data_subject">Data subject</option><option value="authorised_representative">Authorised representative</option><option value="agency_initiated">Agency initiated</option></select></label>
              <label>Request type<select value={intake.requestType} onChange={(event) => setIntake((value) => ({ ...value, requestType: event.target.value }))}><option value="access">Access</option><option value="correction">Correction</option><option value="erasure">Erasure</option><option value="consent_withdrawal">Consent withdrawal</option><option value="grievance">Grievance</option></select></label>
              <label>Received through<select value={intake.channel} onChange={(event) => setIntake((value) => ({ ...value, channel: event.target.value }))}><option value="portal">Portal</option><option value="email">Email</option><option value="phone">Phone</option><option value="written">Written</option><option value="other">Other</option></select></label>
              <label>Authority evidence reference<input maxLength={160} value={intake.authorityEvidenceRef} onChange={(event) => setIntake((value) => ({ ...value, authorityEvidenceRef: event.target.value }))} placeholder="evidence:authority:123" /></label>
              <label>Policy version<input required maxLength={80} value={intake.policyVersion} onChange={(event) => setIntake((value) => ({ ...value, policyVersion: event.target.value }))} placeholder="Approved policy version" /></label>
              <label>Privacy notice version<input required maxLength={80} value={intake.privacyNoticeVersion} onChange={(event) => setIntake((value) => ({ ...value, privacyNoticeVersion: event.target.value }))} placeholder="Approved notice version" /></label>
              <label>Source reference (optional)<input maxLength={160} value={intake.sourceReference} onChange={(event) => setIntake((value) => ({ ...value, sourceReference: event.target.value }))} placeholder="source:ticket:123" /></label>
            </div>
            <fieldset className="privacy-category-fieldset"><legend>Requested data categories</legend><div className="privacy-category-grid">{CATEGORIES.map((category) => <label key={category}><input type="checkbox" checked={categories.includes(category)} onChange={(event) => setCategories((current) => event.target.checked ? [...current, category] : current.filter((item) => item !== category))} />{label(category)}</label>)}</div></fieldset>
            {intake.requesterType === 'authorised_representative' && <p className="privacy-help">A valid authority evidence reference is required before this request can be registered.</p>}
            <div className="privacy-form-actions"><button type="button" className="secondary-button" onClick={() => setShowIntake(false)}>Cancel</button><button type="submit" className="primary-button" disabled={saving || !categories.length || !intake.subjectRef.trim() || !intake.requesterRef.trim() || !intake.policyVersion.trim() || !intake.privacyNoticeVersion.trim() || (intake.requesterType === 'authorised_representative' && !intake.authorityEvidenceRef.trim())}>{saving ? 'Saving…' : 'Save request'}</button></div>
          </form>
        </section>
      )}

      <div className="privacy-toolbar">
        <label className="privacy-search">Search current page<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Request ID, type, status or category" /></label>
        <label>Status filter<select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setOffset(0); setSelectedId('') }}><option value="all">All statuses</option>{STATUSES.map((status) => <option key={status} value={status}>{label(status)}</option>)}</select></label>
        <label>Due filter (current page)<select value={dueFilter} onChange={(event) => setDueFilter(event.target.value)}><option value="all">All due dates</option><option value="overdue">Overdue</option><option value="due_soon">Due within 7 days</option><option value="no_due_date">No due date</option></select></label>
        <button type="button" className="secondary-button" onClick={() => { loadList(); if (selectedId) getPrivacyRequest(selectedId).then(setSelected).catch((loadError) => setError(loadError.message)) }} disabled={loading}>{loading ? 'Refreshing…' : '↻ Refresh'}</button>
      </div>

      <div className="privacy-layout">
        <section className="privacy-panel privacy-queue" aria-labelledby="privacy-queue-title">
          <div className="privacy-panel-heading"><div><h3 id="privacy-queue-title">Requests</h3><p>{page.total.toLocaleString('en-IN')} total records · page {currentPage} of {pageCount}</p></div><span className="privacy-page-size">25 per page</span></div>
          {loading ? <div className="privacy-empty" role="status">Loading privacy requests…</div> : visibleRows.length ? (
            <div className="privacy-request-list">
              {visibleRows.map((item) => (
                <button type="button" key={item.id} className={'privacy-request-row' + (selectedId === item.id ? ' selected' : '')} onClick={() => { setSelectedId(item.id); setActionType(''); setNotice(''); setError('') }} aria-pressed={selectedId === item.id}>
                  <span className="privacy-request-row-top"><strong>{label(item.requestType)}</strong><span className="privacy-status">{label(item.status)}</span></span>
                  <span className="privacy-request-ref">{item.id}</span>
                  <span className="privacy-request-meta">{label(item.verificationStatus)} · {(item.requestedCategories || []).map(label).join(', ')}</span>
                  <span className="privacy-request-meta">Received {date(item.receivedAt)} · Due {date(item.dueAt)}</span>
                  {item.legalHoldActive && <span className="privacy-hold-text">Legal hold active</span>}
                </button>
              ))}
            </div>
          ) : <div className="privacy-empty"><strong>No privacy requests found</strong><span>{search || dueFilter !== 'all' ? 'Try changing the current-page filters.' : 'Register a request when a privacy enquiry is received.'}</span></div>}
          <div className="privacy-pagination"><button type="button" className="secondary-button" disabled={offset === 0 || loading} onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))}>Previous</button><span>Page {currentPage} / {pageCount}</span><button type="button" className="secondary-button" disabled={offset + PAGE_SIZE >= page.total || loading} onClick={() => setOffset((value) => value + PAGE_SIZE)}>Next</button></div>
        </section>

        <section className="privacy-panel privacy-detail" aria-labelledby="privacy-detail-title">
          {!selectedId ? <div className="privacy-empty"><strong>Select a request</strong><span>Identity verification, review decisions and legal-hold history will appear here.</span></div> : detailLoading ? <div className="privacy-empty" role="status">Loading request details…</div> : selected ? (
            <>
              <div className="privacy-panel-heading"><div><h3 id="privacy-detail-title">{label(selected.requestType)} request</h3><p>{selected.id}</p></div><span className="privacy-status">{label(selected.status)}</span></div>
              {selected.legalHold?.active && <div className="privacy-alert privacy-alert-warning" role="status"><strong>Legal hold active.</strong> Erasure planning and fulfilment must remain blocked until an authorised hold release is recorded.</div>}
              <div className="privacy-detail-grid">
                <div><span>Verification</span><strong>{label(selected.verificationStatus)}</strong></div>
                <div><span>Requester type</span><strong>{label(selected.requesterType)}</strong></div>
                <div><span>Channel</span><strong>{label(selected.channel)}</strong></div>
                <div><span>Received</span><strong>{date(selected.receivedAt)}</strong></div>
                <div><span>Due date</span><strong>{date(selected.dueAt)}</strong></div>
                <div><span>Last updated</span><strong>{date(selected.updatedAt)}</strong></div>
                <div><span>Subject reference</span><strong>{selected.subjectRef}</strong></div>
                <div><span>Requester reference</span><strong>{selected.requesterRef}</strong></div>
                <div><span>Policy version</span><strong>{selected.policyVersion}</strong></div>
                <div><span>Privacy notice version</span><strong>{selected.privacyNoticeVersion}</strong></div>
                {selected.authorityEvidenceRef && <div><span>Authority evidence reference</span><strong>{selected.authorityEvidenceRef}</strong></div>}
              </div>
              <div className="privacy-detail-section"><h4>Requested categories</h4><div className="privacy-tag-list">{(selected.requestedCategories || []).map((category) => <span key={category}>{label(category)}</span>)}</div></div>
              <div className="privacy-detail-section"><h4>Review actions</h4>
                {!terminal(selected.status) && availableActions.length > 0 ? <div className="privacy-action-list">{availableActions.map((type) => <button type="button" key={type} className={type === 'approve' ? 'primary-button' : 'secondary-button'} onClick={() => beginAction(type)}>{ACTIONS[type].label}</button>)}</div> : <p className="privacy-help">This request is in a terminal state and cannot be changed.</p>}
                {actionType && selectedAction && <form className="privacy-action-form" onSubmit={submitAction}>
                  <h4>{selectedAction.label}</h4>
                  {selectedAction.method && <label>Verification method<select value={method} onChange={(event) => setMethod(event.target.value)}>{selected.requesterType === 'authorised_representative' ? <><option value="signed_authority">Signed authority</option><option value="manual_review">Manual review</option></> : <><option value="existing_account">Existing account</option><option value="verified_email">Verified email</option><option value="manual_review">Manual review</option></>}</select></label>}
                  {selectedAction.reason && <label>Reason code<select required value={reasonCode} onChange={(event) => setReasonCode(event.target.value)}>{selectedAction.reason.map((reason) => <option key={reason} value={reason}>{REASONS[reason] || label(reason)}</option>)}</select></label>}
                  {selectedAction.evidence && <label>Evidence reference<input required maxLength={160} value={evidenceRef} onChange={(event) => setEvidenceRef(event.target.value)} placeholder="evidence:record:123" /></label>}
                  <p className="privacy-help">The action is bound to request version {selected.version}. A concurrent change will be rejected and must be reviewed again.</p>
                  <div className="privacy-form-actions"><button type="button" className="secondary-button" onClick={() => setActionType('')} disabled={saving}>Back</button><button type="submit" className="primary-button" disabled={saving || (selectedAction.evidence && !evidenceRef.trim()) || (selectedAction.reason && !reasonCode)}>{saving ? 'Saving…' : 'Confirm review action'}</button></div>
                </form>}
              </div>
              <div className="privacy-detail-section"><h4>Fulfilment controls</h4><p className="privacy-help">Export delivery, correction execution, consent propagation and erasure remain disabled until encrypted delivery, durable erasure plans, separate human approval and recovery controls are released. Approval alone never marks a request fulfilled.</p><button type="button" className="secondary-button" disabled title="Secure fulfilment is not implemented">Fulfilment unavailable</button></div>
              <div className="privacy-detail-section"><h4>Append-only review history</h4>
                {selected.events?.length ? <ol className="privacy-timeline">{[...selected.events].reverse().map((event) => <li key={event.id}><div><strong>{label(event.type)}</strong><time>{date(event.at)}</time></div><p>{(event.changedFields || []).map(label).join(', ') || 'No field summary'}</p><span>{event.actorRole ? label(event.actorRole) : 'Authorised actor'}{event.reasonCode ? ' · ' + (REASONS[event.reasonCode] || label(event.reasonCode)) : ''}</span>{event.evidenceRef && <small>Evidence: {event.evidenceRef}</small>}{event.completionRef && <small>Completion reference: {event.completionRef}</small>}</li>)}</ol> : <div className="privacy-empty">No review events returned.</div>}
              </div>
            </>
          ) : <div className="privacy-empty"><strong>Request unavailable</strong><span>Refresh the queue and select the request again.</span></div>}
        </section>
      </div>
    </div>
  )
}
