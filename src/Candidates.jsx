import { useEffect, useMemo, useState } from 'react'
import { nextRecordCode } from './recordIds'
import { validateCandidatePrivacyDates } from './retentionDates'
import { CONSENT_METHODS, CONSENT_PURPOSES, hasCurrentCandidateConsentEvidence } from './candidateConsent'
import { updateCandidateConsent } from './candidateConsentStorage'
import { updateDocumentsRetentionReviewRequired } from './documentStorage'
import { linkedCandidateForDocument } from './candidateCvRetention'
import SubmissionPipelineRegistry from './SubmissionPipelineRegistry'

const timestampNow = () => Date.now()
const isoNow = () => new Date().toISOString()

const blankCandidate = {
  name: '',
  role: '',
  email: '',
  phone: '',
  location: '',
  experience: '',
  skills: '',
  status: 'Sourced',
  source: 'Referral',
  recruiter: '',
  workHistoryText: '',
  educationText: '',
  consentStatus: 'Not captured',
  consentDate: '',
  retentionUntil: '',
  vendorId: '',
  vendorName: '',
}

function Candidates({ candidates, setCandidates, selectedId, setSelectedId, requirements = [], vendors = [], recruiters = [], interviews = [], setInterviews, documents = [], setDocuments, timeZone = 'Asia/Kolkata' }) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [recruiterFilter, setRecruiterFilter] = useState('')
  const [vendorFilter, setVendorFilter] = useState('')
  const [page, setPage] = useState(1)
  const [pageRows, setPageRows] = useState([])
  const [total, setTotal] = useState(0)
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState('')
  const [listRevision, setListRevision] = useState(0)
  const retentionToday = useMemo(() => {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date()) }
    catch { return new Date().toISOString().slice(0, 10) }
  }, [timeZone])

  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(blankCandidate)
  const [formOpen, setFormOpen] = useState(false)
  const [submissionOpen, setSubmissionOpen] = useState(false)
  const [submissionForm, setSubmissionForm] = useState({ requirementId: '', notes: '' })
  const [submissionError, setSubmissionError] = useState('')
  const [retentionError, setRetentionError] = useState('')
  const [consentDialogOpen, setConsentDialogOpen] = useState(false)
  const [consentSaving, setConsentSaving] = useState(false)
  const [consentError, setConsentError] = useState('')
  const [consentForm, setConsentForm] = useState({ action: 'capture' })
  const submissionRegistryEnabled = import.meta.env?.VITE_SUBMISSION_REGISTRY_SERVER_PAGINATION === 'true'
  const consentLedgerEnabled = import.meta.env?.VITE_CANDIDATE_CONSENT_LEDGER_ENABLED === 'true'
  const [activeRegistry, setActiveRegistry] = useState('candidates')

  const counts = useMemo(() => ({
    total: candidates.length,
    active: candidates.filter((person) => !['Placed', 'Rejected'].includes(person.status)).length,
    interviews: candidates.filter((person) => person.status === 'Interview').length,
    placed: candidates.filter((person) => person.status === 'Placed').length,
    retentionDue: candidates.filter((person) => person.retentionUntil && person.retentionUntil <= retentionToday).length,
  }), [candidates, retentionToday])

  const pageSize = 25
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const currentPage = Math.min(page, pageCount)

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({
      view: 'candidates',
      q: search.trim(),
      status: statusFilter,
      recruiterId: recruiterFilter,
      vendorId: vendorFilter,
      page: String(currentPage),
      pageSize: String(pageSize),
    })
    setListLoading(true)
    setListError('')
    fetch('/api/workspace?' + params.toString(), {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    }).then(async (response) => {
      let data
      try { data = await response.json() } catch { throw new Error('Candidate list response was invalid.') }
      if (!response.ok) throw new Error(data.error || 'Candidate records could not be loaded.')
      if (!Array.isArray(data.rows) || !Number.isSafeInteger(data.total) || data.total < 0) {
        throw new Error('Candidate list response was incomplete.')
      }
      setPageRows(data.rows)
      setTotal(data.total)
    }).catch((error) => {
      if (controller.signal.aborted) return
      setPageRows([])
      setTotal(0)
      setListError(error.message || 'Candidate records could not be loaded.')
    }).finally(() => {
      if (!controller.signal.aborted) setListLoading(false)
    })
    return () => controller.abort()
  }, [search, statusFilter, recruiterFilter, vendorFilter, currentPage, pageSize, candidates, listRevision])

  const selected = candidates.find((person) => String(person.id) === String(selectedId)) || null
  const normalizedEmail = (form.email || '').trim().toLowerCase()
  const normalizedPhone = (form.phone || '').replace(/\D/g, '')
  const duplicateEmailMatches = candidates.filter((person) => person.id !== editing?.id && normalizedEmail && (person.email || '').trim().toLowerCase() === normalizedEmail)
  const duplicatePhoneMatches = candidates.filter((person) => person.id !== editing?.id && normalizedPhone.length >= 7 && (person.phone || '').replace(/\D/g, '') === normalizedPhone)
  const submissionTransitions = {
    Submitted: ['Screening', 'Shortlisted', 'Rejected', 'Withdrawn'],
    Screening: ['Shortlisted', 'Rejected', 'Withdrawn'],
    Shortlisted: ['Interview', 'Rejected', 'Withdrawn'],
    Interview: ['Selected', 'Offer', 'Rejected', 'Withdrawn'],
    Selected: ['Offer', 'Rejected', 'Withdrawn'],
    Offer: ['Rejected', 'Withdrawn'],
    Placed: [], Rejected: [], Withdrawn: [],
  }
  const availableRequirements = requirements.filter((requirement) =>
    ['Open', 'Active', 'In Progress', 'Candidates Submitted', 'Interview', 'Offer'].includes(requirement.status)
    && !(selected?.submissions || []).some((submission) => String(submission.requirementId) === String(requirement.id)))
  const submitCandidate = (event) => {
    event.preventDefault()
    setSubmissionError('')
    const requirement = requirements.find((item) => String(item.id) === String(submissionForm.requirementId))
    if (!selected || !requirement) {
      setSubmissionError('Select a candidate and an open requirement before submitting.')
      return
    }
    if (!hasCurrentCandidateConsentEvidence(selected) || selected.consentDate > retentionToday) {
      setSubmissionError('Current server-stamped candidate consent evidence is required before submitting this profile.')
      return
    }
    const submission = {
      id: 'SUB-' + (globalThis.crypto?.randomUUID?.() || timestampNow()),
      requirementId: requirement.id,
      stage: 'Submitted',
      notes: submissionForm.notes.trim(),
    }
    setCandidates((items) => items.map((person) => person.id === selected.id
      ? { ...person, submissions: [...(person.submissions || []), submission] }
      : person))
    setSubmissionForm({ requirementId: '', notes: '' })
    setSubmissionOpen(false)
  }
  const updateSubmissionStage = (submissionId, stage) => {
    const currentSubmission = (selected?.submissions || []).find((item) => item.id === submissionId)
    if (!currentSubmission || !(submissionTransitions[currentSubmission.stage] || []).includes(stage)) return
    setCandidates((items) => items.map((person) => person.id === selected?.id
      ? { ...person, submissions: (person.submissions || []).map((submission) =>
        submission.id === submissionId ? { ...submission, stage } : submission) }
      : person))
  }

  const openConsentDialog = (action) => {
    setConsentError('')
    setConsentForm(action === 'capture'
      ? { action, consentDate: retentionToday, method: 'Candidate Portal', purposes: ['recruitment_and_job_matching'], noticeVersion: '', evidenceReference: '', reason: '' }
      : { action, reason: 'Candidate requested withdrawal' })
    setConsentDialogOpen(true)
  }

  const reviewWithdrawnCandidateDocuments = async (person) => {
    const linked = (documents || []).filter((document) => document.type === 'Candidate CV'
      && String(linkedCandidateForDocument(document, candidates)?.id || '') === String(person.id))
    const pending = linked.filter((document) => document.retentionStatus !== 'Review Required'
      || document.retentionReason !== 'Candidate consent withdrawn'
      || document.retentionReviewBy != null)
    if (!pending.length || !setDocuments) return
    try {
      const reviewed = await updateDocumentsRetentionReviewRequired(pending.map((document) => document.id))
      setDocuments((items) => items.map((document) => reviewed.find((next) => String(next.id) === String(document.id)) || document))
      setRetentionError('')
    } catch {
      setRetentionError('Consent withdrawal was recorded, but linked CV review updates failed. No partial document updates were saved; retry the retention review.')
    }
  }

  const submitConsentChange = async (event) => {
    event.preventDefault()
    if (!selected || consentSaving) return
    setConsentSaving(true)
    setConsentError('')
    try {
      const { action, ...details } = consentForm
      const result = await updateCandidateConsent(selected.id, action, details)
      setCandidates((items) => items.map((candidate) => String(candidate.id) === String(result.candidate.id) ? result.candidate : candidate))
      if (setInterviews && Array.isArray(result.interviews)) setInterviews(result.interviews)
      setConsentDialogOpen(false)
      if (action === 'withdraw') await reviewWithdrawnCandidateDocuments(result.candidate)
    } catch (error) {
      setConsentError(error.message || 'Could not update candidate consent.')
    } finally {
      setConsentSaving(false)
    }
  }

  const openForm = (person = null) => {
    setEditing(person)
    setForm(person ? { ...blankCandidate, ...person, recruiterId: person.recruiterId || recruiters.find((item) => item.name === person.recruiter)?.id || '', workHistoryText: (person.workHistory || []).join('\n'), educationText: (person.education || []).join('\n') } : { ...blankCandidate, recordCode: nextRecordCode(candidates, 'CND') })
    setFormOpen(true)
  }

  const saveCandidate = (event) => {
    event.preventDefault()
    const privacyDateError = validateCandidatePrivacyDates([form])
    if (privacyDateError) { setRetentionError(privacyDateError); return }
    setRetentionError('')
    if (duplicateEmailMatches.length) {
      setRetentionError('A candidate with this email already exists in this workspace. Open the existing profile instead; duplicate email records are blocked.')
      return
    }
    if (duplicatePhoneMatches.length && !window.confirm(
      'This phone number is already linked to ' + duplicatePhoneMatches.map((person) => person.name + ' (' + (person.recordCode || person.phone) + ')').join(', ')
      + '. A separate profile is allowed, but every profile sharing this number will be flagged for manual duplicate review. Continue?'
    )) return
    const at = isoNow()
    const retentionChanged = editing && editing.retentionUntil !== form.retentionUntil
    const recruiter = recruiters.find((item) => String(item.id) === String(form.recruiterId) || item.name === form.recruiter)
    const ownerChanged = editing && String(editing.recruiterId || '') !== String(recruiter?.id || '')
    const activity = { id: 'ACT-' + timestampNow(), action: retentionChanged ? 'Candidate retention review updated' : ownerChanged ? 'Candidate recruiter assigned' : editing ? 'Candidate profile updated' : 'Candidate profile created', details: ownerChanged ? recruiter?.name || 'Unassigned' : retentionChanged ? 'Retention review date updated.' : '', at }
    const vendor = vendors.find((item) => String(item.id) === String(form.vendorId))
    const record = { ...form, consentStatus: editing?.consentStatus || 'Not captured', consentDate: editing?.consentDate || '', consentWithdrawnAt: editing?.consentWithdrawnAt || '', recruiterId: recruiter?.id || null, recruiter: recruiter?.name || '', vendorId: vendor?.id || null, vendorName: vendor?.name || '', skills: (typeof form.skills === 'string' ? form.skills : (form.skills || []).join(',')).split(',').map((skill) => skill.trim()).filter(Boolean), workHistory: form.workHistoryText.split('\n').map((line) => line.trim()).filter(Boolean), education: form.educationText.split('\n').map((line) => line.trim()).filter(Boolean), activities: [activity, ...(editing?.activities || [])], updatedAt: activity.at }
    delete record.workHistoryText
    delete record.educationText
    if (editing) {
      setCandidates((items) => items.map((person) => person.id === editing.id ? { ...person, ...record } : person))
    } else {
      const id = timestampNow()
      setCandidates((items) => [{ ...record, id, recordCode: record.recordCode || nextRecordCode(items, 'CND'), createdAt: record.createdAt || isoNow() }, ...items])
      setSelectedId(id)
    }
    setFormOpen(false)
    setEditing(null)
  }

  return (
    <section className="candidates-module">
      {retentionError && <div className="document-error" role="alert">{retentionError}</div>}
      <div className="candidates-summary">
        {[
          ['Total candidates', counts.total, 'Profiles in your directory', 'blue'],
          ['In pipeline', counts.active, 'Moving through recruitment', 'purple'],
          ['Interviews', counts.interviews, 'Currently at interview stage', 'orange'],
          ['Placed', counts.placed, 'Successful placements', 'green'],
          ['Retention reviews due', counts.retentionDue, 'Review consent and retention dates', 'orange'],
        ].map(([label, value, detail, tone]) => (
          <div className="candidate-stat panel" key={label}>
            <div className="candidate-stat-top"><span>{label}</span><i className={'candidate-dot ' + tone} /></div>
            <strong>{value}</strong><small>{detail}</small>
          </div>
        ))}
      </div>

      <div className="document-type-list" role="tablist" aria-label="Candidate registry views">
        <button type="button" role="tab" aria-selected={activeRegistry === 'candidates'} className={'document-type-chip' + (activeRegistry === 'candidates' ? ' selected' : '')} onClick={() => setActiveRegistry('candidates')}>Candidate directory</button>
        <button type="button" role="tab" aria-selected={activeRegistry === 'submissions'} aria-disabled={!submissionRegistryEnabled} disabled={!submissionRegistryEnabled} title={!submissionRegistryEnabled ? 'Enable only after disposable staging migration replay and signed-in two-tenant Worker tests pass.' : ''} className={'document-type-chip' + (activeRegistry === 'submissions' ? ' selected' : '')} onClick={() => setActiveRegistry('submissions')}>Submission pipeline</button>
      </div>
      {!submissionRegistryEnabled && <small className="candidate-submissions-empty" role="note">Server-backed submission pipeline is disabled until disposable staging migration replay and signed-in two-tenant Worker verification pass.</small>}
      {activeRegistry === 'submissions' && submissionRegistryEnabled ? (
        <SubmissionPipelineRegistry recruiters={recruiters} vendors={vendors} onOpenCandidate={(id) => { setSelectedId(id); setActiveRegistry('candidates') }} />
      ) : (
      <div className="candidates-layout">
        <section className="panel candidate-directory">
          <div className="candidate-heading">
            <div><h2>Candidate directory</h2><p>Profiles and progress across your talent pipeline.</p></div>
            <button className="primary-button" onClick={() => openForm()}>＋ Add candidate</button>
          </div>
          <div className="candidate-filters">
            <label className="candidate-search"><span>⌕</span><input value={search} onChange={(event) => { setPage(1); setSearch(event.target.value) }} placeholder="Search name, role, skills or location" /></label>
            <select aria-label="Filter candidates by status" value={statusFilter} onChange={(event) => { setPage(1); setStatusFilter(event.target.value) }}>
              <option>All</option><option>Sourced</option><option>Screening</option><option>Interview</option><option>Offered</option><option>Placed</option><option>Rejected</option>
            </select>
            <select aria-label="Filter candidates by recruiter" value={recruiterFilter} onChange={(event) => { setPage(1); setRecruiterFilter(event.target.value) }}>
              <option value="">All recruiters</option>
              {recruiters.filter((item) => item?.id != null).map((item) => <option key={item.id} value={item.id}>{item.name || 'Unnamed recruiter'}</option>)}
            </select>
            <select aria-label="Filter candidates by vendor" value={vendorFilter} onChange={(event) => { setPage(1); setVendorFilter(event.target.value) }}>
              <option value="">All vendors</option>
              {vendors.filter((item) => item?.id != null).map((item) => <option key={item.id} value={item.id}>{item.name || 'Unnamed vendor'}</option>)}
            </select>
          </div>
          {listError ? (
            <div className="crm-empty" role="alert"><strong>Candidate list unavailable</strong><span>{listError}</span><button className="secondary-button" onClick={() => setListRevision((value) => value + 1)}>Retry</button></div>
          ) : listLoading && !pageRows.length ? (
            <div className="crm-empty" role="status"><strong>Loading candidates…</strong><span>Searching the tenant candidate register.</span></div>
          ) : total ? (
            <div className="table-wrap">
              <table className="candidates-table">
                <thead><tr><th>CANDIDATE</th><th>ROLE</th><th>LOCATION</th><th>EXPERIENCE</th><th>STATUS</th><th /></tr></thead>
                <tbody>
                  {pageRows.map((person) => (
                    <tr className={String(person.id) === String(selectedId) ? 'candidate-selected' : ''} key={person.id} onClick={() => setSelectedId(person.id)}>
                      <td><strong>{person.name}</strong><small>{person.recordCode} · {person.email}</small>{person.needsReview && <small role="status">Needs review · possible duplicate or incomplete profile</small>}</td>
                      <td>{person.role}</td><td>{person.location}</td><td>{person.experience || '—'}</td>
                      <td><span className={'candidate-status candidate-status-' + person.status.toLowerCase()}>{person.status}</span></td>
                      <td><button className="text-button" onClick={(event) => { event.stopPropagation(); openForm(candidates.find((item) => String(item.id) === String(person.id)) || person) }}>Edit</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            {listLoading && <small role="status">Refreshing candidate results…</small>}
            {total > pageSize && <div className="workspace-pagination"><span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, total)} of {total}</span><div><button className="secondary-button" disabled={currentPage === 1 || listLoading} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="secondary-button" disabled={currentPage === pageCount || listLoading} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>}
            </div>
          ) : <div className="crm-empty"><strong>No candidates found</strong><span>Try another search or add a candidate profile.</span></div>}
        </section>

        <aside className="panel candidate-profile">
          {selected ? (
            <>
              <div className="candidate-profile-top">
                <div className="candidate-avatar">{selected.name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</div>
                <small role="status">{hasCurrentCandidateConsentEvidence(selected) ? 'Current consent evidence recorded' : 'Current consent evidence required'}</small>
                {consentLedgerEnabled ? (
                  <button className="text-button" onClick={() => openConsentDialog(hasCurrentCandidateConsentEvidence(selected) ? 'withdraw' : 'capture')}>
                    {hasCurrentCandidateConsentEvidence(selected) ? 'Record withdrawal' : selected.consentStatus === 'Captured' ? 'Verify consent evidence' : 'Capture consent'}
                  </button>
                ) : <small role="status">Consent evidence actions are disabled until the ledger migration and Worker staging checks pass.</small>}
                <button className="text-button" onClick={() => openForm(selected)}>Edit profile</button>
              </div>
              <h2>{selected.name}</h2><p className="candidate-role">{selected.role}</p>
              <span className={'candidate-status candidate-status-' + selected.status.toLowerCase()}>{selected.status}</span>
              <div className="candidate-divider" />
              <div className="candidate-detail"><span>Email</span><strong>{selected.email || '—'}</strong></div>
              <div className="candidate-detail"><span>Phone</span><strong>{selected.phone || '—'}</strong></div>
              <div className="candidate-detail"><span>Location</span><strong>{selected.location || '—'}</strong></div>
              <div className="candidate-detail"><span>Experience</span><strong>{selected.experience || '—'}</strong></div>
              <div className="candidate-detail"><span>Recruiter</span><strong>{selected.recruiter || 'Unassigned'}</strong></div>
              <div className="candidate-detail"><span>Source</span><strong>{selected.source || '—'}</strong></div>
              <div className="candidate-submissions"><div className="candidate-submissions-heading"><span>Requirement submissions</span><strong>{(selected.submissions || []).length}</strong><button className="text-button" onClick={() => setSubmissionOpen((value) => !value)} disabled={!availableRequirements.length || selected.consentStatus === 'Withdrawn'}>{submissionOpen ? 'Cancel' : '+ Submit to role'}</button></div>{selected.consentStatus === 'Withdrawn' && <small role="status">Consent withdrawn{selected.consentWithdrawnAt ? ' · ' + new Date(selected.consentWithdrawnAt).toLocaleDateString('en-IN') : ''}. New submissions are blocked; review linked documents and retention obligations.</small>}{submissionError && <div className="document-error" role="alert">{submissionError}</div>}{submissionOpen && <form className="candidate-submission-form" onSubmit={submitCandidate}><select aria-label="Requirement" value={submissionForm.requirementId} onChange={(event) => setSubmissionForm({ ...submissionForm, requirementId: event.target.value })} required><option value="">Select active requirement</option>{availableRequirements.map((requirement) => <option key={requirement.id} value={requirement.id}>{requirement.recordCode || ''} · {requirement.role} · {requirement.client || 'Client not set'}</option>)}</select><textarea aria-label="Submission notes" rows="2" placeholder="Optional recruiter notes" value={submissionForm.notes} onChange={(event) => setSubmissionForm({ ...submissionForm, notes: event.target.value })} /><button className="secondary-button" type="submit">Save submission</button></form>}{(selected.submissions || []).length ? <div className="candidate-submission-list">{selected.submissions.map((submission) => <article key={submission.id}><div><strong>{submission.requirement}</strong><small>{[submission.requirementCode, submission.client].filter(Boolean).join(' · ')}</small></div><select aria-label={'Stage for ' + submission.requirement} value={submission.stage} disabled={!(submissionTransitions[submission.stage] || []).length} onChange={(event) => updateSubmissionStage(submission.id, event.target.value)}>{[submission.stage, ...(submissionTransitions[submission.stage] || [])].map((stage) => <option key={stage} value={stage}>{stage}</option>)}</select>{submission.notes && <p>{submission.notes}</p>}<details><summary>Stage history · {(submission.stageHistory || []).length}</summary><div>{(submission.stageHistory || []).map((entry, index) => <small key={index}>{entry.stage} · {entry.at ? new Date(entry.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Date not recorded'}{(entry.actorName || entry.by) ? ' · ' + (entry.actorName || entry.by) : ''}</small>)}</div></details></article>)}</div> : <small className="candidate-submissions-empty">No roles submitted yet.</small>}</div>
              <div className="candidate-skills"><span>Skills</span><div>{(Array.isArray(selected.skills) ? selected.skills : []).length ? (Array.isArray(selected.skills) ? selected.skills : []).map((skill) => <i key={skill}>{skill}</i>) : <small>No skills added</small>}</div></div>
<div className="candidate-detail"><span>Consent</span><strong>{selected.consentStatus || 'Not captured'}{selected.consentDate ? ' · ' + selected.consentDate : ''}</strong></div>
              {selected.consentWithdrawnAt && <div className="candidate-detail"><span>Consent withdrawn</span><strong>{new Date(selected.consentWithdrawnAt).toLocaleString('en-IN')}</strong></div>}
              {Array.isArray(selected.consentHistory) && selected.consentHistory.length > 0 && <details className="candidate-activity"><summary>Consent evidence history</summary>{selected.consentHistory.slice().reverse().map((event) => <small key={event.id}>{event.action === 'captured' ? 'Consent captured' : 'Consent withdrawn'} · {event.at ? new Date(event.at).toLocaleString('en-IN') : 'Timestamp unavailable'}{event.method ? ' · ' + event.method : ''}{event.purposes?.length ? ' · ' + event.purposes.join(', ') : ''}{event.noticeVersion ? ' · Notice ' + event.noticeVersion : ''}</small>)}</details>}
              {selected.retentionUntil && <div className="candidate-detail"><span>Data retention review</span><strong>{selected.retentionUntil}</strong></div>}{(selected.workHistory?.length > 0 || selected.education?.length > 0) && <details className="candidate-activity"><summary>Work & education history</summary>{(selected.workHistory || []).map((item, index) => <small key={'work' + index}>Work · {item}</small>)}{(selected.education || []).map((item, index) => <small key={'edu' + index}>Education · {item}</small>)}</details>}{selected.activities?.length > 0 && <div className="candidate-activity"><span>Recent activity</span>{selected.activities.slice(0, 4).map((activity) => <small key={activity.id}>{activity.action} · {activity.at ? new Date(activity.at).toLocaleDateString('en-IN') : ''}</small>)}</div>}
            </>
          ) : <div className="candidate-profile-empty"><div className="candidate-profile-icon">♙</div><strong>Select a candidate</strong><span>Choose a profile to see their details.</span></div>}
        </aside>
      </div>
      )}

      {formOpen && (
        <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormOpen(false) }}>
          <section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="candidate-form-title">
            <div className="candidate-heading">
              <div><h2 id="candidate-form-title">{editing ? 'Edit candidate' : 'Add candidate'}</h2><p>Keep candidate contact and pipeline details together.</p></div>
              <button className="crm-row-action" aria-label="Close" onClick={() => setFormOpen(false)}>×</button>
            </div>
            <form onSubmit={saveCandidate}>
              <div className="crm-form-grid">
                <label>Candidate ID<input readOnly value={form.recordCode || editing?.recordCode || ''} /></label>
                <label>Full name<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
                <label>Target role<input required value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })} /></label>
                <label>Work email<input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
                <label>Phone<input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
                <label>Location<input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></label>
                <label>Experience<input value={form.experience} onChange={(event) => setForm({ ...form, experience: event.target.value })} placeholder="e.g. 5 years" /></label>
                <label>Pipeline status<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option>Sourced</option><option>Screening</option><option>Interview</option><option>Offered</option><option>Placed</option><option>Rejected</option></select></label>
                <label>Candidate source<select value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })}><option>Referral</option><option>LinkedIn</option><option>Job board</option><option>Careers page</option><option>Direct</option><option>Vendor</option><option>Other</option></select></label>
                <label>Assigned recruiter<select value={form.recruiterId || ''} onChange={(event) => { const recruiter = recruiters.find((item) => String(item.id) === event.target.value); setForm({ ...form, recruiterId: recruiter?.id || '', recruiter: recruiter?.name || '' }) }}><option value="">Unassigned</option>{recruiters.filter((item) => item.status === 'Active' || String(item.id) === String(form.recruiterId)).map((item) => <option key={item.id} value={item.id}>{item.name} · {item.email || item.specialty || 'Recruiter'}</option>)}</select></label>
                <label>Source vendor<select value={form.vendorId || ''} onChange={(event) => { const vendor = vendors.find((item) => String(item.id) === event.target.value); setForm({ ...form, vendorId: vendor?.id || '', vendorName: vendor?.name || '', source: vendor ? 'Vendor' : form.source }) }}><option value="">No vendor</option>{vendors.filter((vendor) => vendor.status === 'Active' || String(vendor.id) === String(form.vendorId)).map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name} · {vendor.recordCode || 'Vendor'}</option>)}</select></label>
                <label>Consent status<input value={form.consentStatus || 'Not captured'} disabled readOnly /></label>{form.consentStatus === 'Captured' && <label>Consent date<input type="date" value={form.consentDate || ''} disabled readOnly /></label>}<small className="form-wide" role="note">Consent status and date are read-only here. Use the server-mediated consent evidence workflow to record or withdraw consent.</small><label>Retention review date<input type="date" value={form.retentionUntil || ''} onChange={(event) => setForm({ ...form, retentionUntil: event.target.value })} /></label><label className="form-wide">Work history (one role per line)<textarea rows="3" value={form.workHistoryText} onChange={(event) => setForm({ ...form, workHistoryText: event.target.value })} placeholder="Company · title · dates" /></label><label className="form-wide">Education (one qualification per line)<textarea rows="2" value={form.educationText} onChange={(event) => setForm({ ...form, educationText: event.target.value })} placeholder="Qualification · institution · year" /></label>{duplicateEmailMatches.length > 0 && <div className="document-error form-wide" role="alert"><strong>Duplicate email</strong><span>{duplicateEmailMatches.map((person) => `${person.name} · ${person.recordCode}`).join(' | ')}. Saving another profile with this email is blocked; open the existing candidate instead.</span></div>}{duplicatePhoneMatches.length > 0 && <div className="document-error form-wide" role="status"><strong>Shared phone number</strong><span>{duplicatePhoneMatches.map((person) => `${person.name} · ${person.recordCode}`).join(' | ')}. A separate profile may be saved after confirmation, and matching profiles will be marked for manual review.</span></div>}<label className="form-wide">Skills (comma separated)<input value={Array.isArray(form.skills) ? form.skills.join(', ') : form.skills} onChange={(event) => setForm({ ...form, skills: event.target.value })} placeholder="React, SQL, stakeholder management" /></label>
              </div>
              <div className="crm-form-actions"><button type="button" className="secondary-button" onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" className="primary-button">{editing ? 'Save changes' : 'Save candidate'}</button></div>
            </form>
          </section>
        </div>
      )}
 
      {consentDialogOpen && (
        <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !consentSaving) setConsentDialogOpen(false) }}>
          <section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="candidate-consent-title">
            <div className="candidate-heading">
              <div><h2 id="candidate-consent-title">{consentForm.action === 'capture' ? 'Capture candidate consent' : 'Record consent withdrawal'}</h2><p>Evidence is recorded separately from editable candidate profile details.</p></div>
              <button className="crm-row-action" aria-label="Close" disabled={consentSaving} onClick={() => setConsentDialogOpen(false)}>×</button>
            </div>
            <form onSubmit={submitConsentChange}>
              {consentForm.action === 'capture' ? (
                <div className="crm-form-grid">
                  <label>Consent date<input required type="date" max={retentionToday} value={consentForm.consentDate || ''} onChange={(event) => setConsentForm({ ...consentForm, consentDate: event.target.value })} /></label>
                  <label>Capture method<select required value={consentForm.method || ''} onChange={(event) => setConsentForm({ ...consentForm, method: event.target.value })}>{CONSENT_METHODS.map((method) => <option key={method}>{method}</option>)}</select></label>
                  <label>Privacy notice version<input required maxLength={80} value={consentForm.noticeVersion || ''} onChange={(event) => setConsentForm({ ...consentForm, noticeVersion: event.target.value })} placeholder="e.g. privacy-notice-v1" /></label>
                  <label>Evidence reference (optional)<input maxLength={120} value={consentForm.evidenceReference || ''} onChange={(event) => setConsentForm({ ...consentForm, evidenceReference: event.target.value })} placeholder="Document or ticket reference only" /></label>
                  <div className="form-wide">
                    <strong>Purpose(s) covered</strong>
                    <div className="candidate-consent-purposes">
                      {CONSENT_PURPOSES.map((purpose) => (
                        <label key={purpose}>
                          <input type="checkbox" checked={(consentForm.purposes || []).includes(purpose)} onChange={(event) => setConsentForm((current) => ({ ...current, purposes: event.target.checked ? [...(current.purposes || []), purpose] : (current.purposes || []).filter((item) => item !== purpose) }))} />
                          {({ recruitment_and_job_matching: 'Recruitment and job matching', sharing_profile_with_prospective_employers: 'Sharing profile with prospective employers', retaining_profile_for_future_opportunities: 'Retaining profile for future opportunities' })[purpose]}
                        </label>
                      ))}
                    </div>
                  </div>
                  <p className="form-wide">Record the notice version and evidence reference used. Do not paste message contents or sensitive documents into the reference field.</p>
                </div>
              ) : (
                <label className="form-wide">Withdrawal reason<textarea required minLength={10} maxLength={500} rows={4} value={consentForm.reason || ''} onChange={(event) => setConsentForm({ ...consentForm, reason: event.target.value })} /></label>
              )}
              {consentError && <div className="document-error" role="alert">{consentError}</div>}
              <div className="crm-form-actions">
                <button type="button" className="secondary-button" disabled={consentSaving} onClick={() => setConsentDialogOpen(false)}>Cancel</button>
                <button type="submit" className="primary-button" disabled={consentSaving}>{consentSaving ? 'Saving…' : consentForm.action === 'capture' ? 'Record consent' : 'Record withdrawal'}</button>
              </div>
            </form>
          </section>
        </div>
      )}

    </section>
  )
}

export default Candidates
