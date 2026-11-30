import { useMemo, useState } from 'react'
import { nextRecordCode } from './recordIds'
import { updateDocumentRetention } from './documentStorage'
import { linkedCandidateForDocument } from './candidateCvRetention'
import { hasCandidateAiProcessingConsent } from '../shared/candidateAiConsent.js'

const timestampNow = () => Date.now()
const isoNow = () => new Date().toISOString()
const localDateInput = () => { const date = new Date(); return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0') }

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
  aiProcessingConsentStatus: 'Not captured',
  aiProcessingConsentDate: '',
  aiProcessingConsentEvidenceRef: '',
  aiProcessingConsentWithdrawnAt: '',
  retentionUntil: '',
  vendorId: '',
  vendorName: '',
}

function Candidates({ candidates, setCandidates, selectedId, setSelectedId, requirements = [], setRequirements, vendors = [], recruiters = [], documents = [], setDocuments, user }) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [page, setPage] = useState(1)
  const [retentionToday] = useState(() => localDateInput())

  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(blankCandidate)
  const [formOpen, setFormOpen] = useState(false)
  const [submissionOpen, setSubmissionOpen] = useState(false)
  const [submissionForm, setSubmissionForm] = useState({ requirementId: '', notes: '' })
  const [retentionError, setRetentionError] = useState('')
  const [candidateError, setCandidateError] = useState('')

  const counts = useMemo(() => ({
    total: candidates.length,
    active: candidates.filter((person) => !['Placed', 'Rejected'].includes(person.status)).length,
    interviews: candidates.filter((person) => person.status === 'Interview').length,
    placed: candidates.filter((person) => person.status === 'Placed').length,
    retentionDue: candidates.filter((person) => person.retentionUntil && person.retentionUntil <= retentionToday).length,
  }), [candidates, retentionToday])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return candidates.filter((person) => {
      const text = [person.name, person.role, person.email, person.location, person.skills, person.recruiter]
        .some((value) => (value || '').toLowerCase().includes(query))
      return (!query || text) && (statusFilter === 'All' || person.status === statusFilter)
    })
  }, [candidates, search, statusFilter])
  const pageSize = 25
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  const selected = candidates.find((person) => person.id === selectedId) || null
  const canManageAiConsent = user?.isOwner === true || user?.isOwner === 'true'
  const normalizedEmail = (form.email || '').trim().toLowerCase()
  const normalizedPhone = (form.phone || '').replace(/\D/g, '')
  const potentialDuplicates = candidates.filter((person) => person.id !== editing?.id && ((normalizedEmail && (person.email || '').trim().toLowerCase() === normalizedEmail) || (normalizedPhone.length >= 7 && (person.phone || '').replace(/\D/g, '') === normalizedPhone)))
  const submissionStages = ['Submitted', 'Screening', 'Shortlisted', 'Interview', 'Offer', 'Placed', 'Rejected', 'Withdrawn']
  const availableRequirements = requirements.filter((requirement) => ['Active', 'In Progress', 'Candidates Submitted', 'Interview', 'Offer'].includes(requirement.status) && !(selected?.submissions || []).some((submission) => String(submission.requirementId) === String(requirement.id)))
  const submitCandidate = (event) => {
    event.preventDefault()
    const requirement = requirements.find((item) => String(item.id) === String(submissionForm.requirementId))
    if (!selected || !requirement || selected.consentStatus === 'Withdrawn') return
    const at = isoNow()
    const submission = { id: 'SUB-' + timestampNow(), requirementId: requirement.id, requirementCode: requirement.recordCode || '', requirement: requirement.role, client: requirement.client || '', stage: 'Submitted', notes: submissionForm.notes.trim(), createdAt: at, updatedAt: at, stageHistory: [{ stage: 'Submitted', at, by: user?.name || '' }] }
    setCandidates((items) => items.map((person) => person.id === selected.id ? { ...person, submissions: [...(person.submissions || []), submission], activities: [{ id: 'ACT-' + timestampNow(), action: 'Submitted to requirement', details: requirement.role + ' · ' + (requirement.client || 'Client not set'), at }, ...(person.activities || [])] } : person))
    if (setRequirements) setRequirements((items) => items.map((item) => item.id === requirement.id && ['Active', 'In Progress'].includes(item.status) ? { ...item, status: 'Candidates Submitted' } : item))
    setSubmissionForm({ requirementId: '', notes: '' })
    setSubmissionOpen(false)
  }
  const updateSubmissionStage = (submissionId, stage) => {
    const at = isoNow()
    const currentSubmission = (selected?.submissions || []).find((item) => item.id === submissionId)
    const requirement = requirements.find((item) => String(item.id) === String(currentSubmission?.requirementId))
    if (setRequirements && requirement) {
      const stageStatus = { Screening: 'In Progress', Shortlisted: 'In Progress', Interview: 'Interview', Offer: 'Offer', Submitted: 'Candidates Submitted' }[stage]
      const placedCount = candidates.reduce((sum, person) => sum + (person.submissions || []).filter((item) => String(item.requirementId) === String(requirement.id) && (person.id === selected?.id && item.id === submissionId ? stage : item.stage) === 'Placed').length, 0)
      const nextStatus = stage === 'Placed' ? (placedCount >= (Number(requirement.openings) || 1) ? 'Filled' : 'Offer') : stageStatus
      if (nextStatus) setRequirements((items) => items.map((item) => item.id === requirement.id ? { ...item, status: nextStatus } : item))
    }
    setCandidates((items) => items.map((person) => person.id === selected?.id ? { ...person, submissions: (person.submissions || []).map((submission) => submission.id === submissionId ? { ...submission, stage, updatedAt: at, stageHistory: [...(submission.stageHistory || []), { stage, at, by: user?.name || '' }] } : submission), activities: [{ id: 'ACT-' + timestampNow(), action: 'Submission stage changed', details: stage, at }, ...(person.activities || [])] } : person))
  }
  const recordConsentWithdrawal = (person) => {
    const at = isoNow()
    setCandidates((items) => items.map((candidate) => candidate.id === person.id ? { ...candidate, consentStatus: 'Withdrawn', consentWithdrawnAt: at, aiProcessingConsentStatus: 'Withdrawn', aiProcessingConsentWithdrawnAt: at, activities: [{ id: 'ACT-' + timestampNow(), action: 'Candidate withdrew consent', details: 'New role submissions and local AI-assisted processing are blocked. Review linked documents and retention obligations.', at }, ...(candidate.activities || [])] } : candidate))
    reviewWithdrawnCandidateDocuments(person, at)
  }

  const reviewWithdrawnCandidateDocuments = async (person, at) => {
    const linked = documents.filter((document) => document.type === 'Candidate CV' && String(linkedCandidateForDocument(document, candidates)?.id || '') === String(person.id))
    const updated = linked.filter((document) => document.retentionStatus !== 'Review Required').map((document) => ({ ...document, retentionStatus: 'Review Required', retentionReviewAt: at, retentionReason: 'Candidate consent withdrawn' }))
    if (!updated.length || !setDocuments) return
    try {
      const reviewed = await Promise.all(updated.map((document) => updateDocumentRetention(document.id, 'Review Required', 'Candidate consent withdrawn')))
      setDocuments((items) => items.map((document) => reviewed.find((next) => String(next.id) === String(document.id)) || document))
      setRetentionError('')
    } catch {
      setRetentionError('Consent withdrawal was recorded, but one or more linked CVs could not be flagged for retention review. Retry by opening that candidate’s CV documents.')
    }
  }

  const openForm = (person = null) => {
    setEditing(person)
    setCandidateError('')
    setForm(person ? { ...blankCandidate, ...person, recruiterId: person.recruiterId || recruiters.find((item) => item.name === person.recruiter)?.id || '', workHistoryText: (person.workHistory || []).join('\n'), educationText: (person.education || []).join('\n') } : { ...blankCandidate, recordCode: nextRecordCode(candidates, 'CND') })
    setFormOpen(true)
  }

  const saveCandidate = (event) => {
    event.preventDefault()
    setCandidateError('')
    if (potentialDuplicates.length && !window.confirm('Possible existing candidate: ' + potentialDuplicates.map((person) => person.name + ' (' + (person.recordCode || person.email || person.phone) + ')').join(', ') + '. Save as a separate profile anyway?')) return
    const at = isoNow()
    if (canManageAiConsent && form.aiProcessingConsentStatus === 'Captured' && !hasCandidateAiProcessingConsent(form)) {
      setCandidateError('Capture the candidate’s general consent, AI-processing consent date and a signed-form or consent-record evidence reference before enabling local AI processing.')
      return
    }
    const aiConsentStatus = form.consentStatus === 'Withdrawn' ? 'Withdrawn' : form.consentStatus !== 'Captured' ? 'Not captured' : (form.aiProcessingConsentStatus || 'Not captured')
    const aiConsentWithdrawnAt = aiConsentStatus === 'Withdrawn'
      ? editing?.aiProcessingConsentStatus === 'Withdrawn' ? editing.aiProcessingConsentWithdrawnAt || at : at
      : ''
    const aiConsentDate = aiConsentStatus === 'Captured' ? form.aiProcessingConsentDate || '' : aiConsentStatus === 'Withdrawn' ? editing?.aiProcessingConsentDate || form.aiProcessingConsentDate || '' : ''
    const aiConsentEvidenceRef = aiConsentStatus === 'Captured' ? String(form.aiProcessingConsentEvidenceRef || '').trim() : aiConsentStatus === 'Withdrawn' ? editing?.aiProcessingConsentEvidenceRef || form.aiProcessingConsentEvidenceRef || '' : ''
    const aiConsentChanged = editing && (editing.aiProcessingConsentStatus !== aiConsentStatus || editing.aiProcessingConsentDate !== aiConsentDate || editing.aiProcessingConsentEvidenceRef !== aiConsentEvidenceRef || editing.aiProcessingConsentWithdrawnAt !== aiConsentWithdrawnAt)
    const consentChanged = editing && (editing.consentStatus !== form.consentStatus || editing.consentDate !== form.consentDate || editing.retentionUntil !== form.retentionUntil)
    const recruiter = recruiters.find((item) => String(item.id) === String(form.recruiterId) || item.name === form.recruiter)
    const ownerChanged = editing && String(editing.recruiterId || '') !== String(recruiter?.id || '')
    const activity = { id: 'ACT-' + timestampNow(), action: (consentChanged && form.consentStatus === 'Withdrawn' && editing?.consentStatus !== 'Withdrawn') ? 'Candidate withdrew consent' : aiConsentChanged ? 'Candidate AI-processing consent updated' : consentChanged ? 'Candidate consent or retention updated' : ownerChanged ? 'Candidate recruiter assigned' : editing ? 'Candidate profile updated' : 'Candidate profile created', details: ownerChanged ? recruiter?.name || 'Unassigned' : form.consentStatus === 'Withdrawn' ? 'Review linked documents and retention obligations.' : aiConsentChanged ? 'AI consent status, date or evidence reference updated.' : '', at }
    const vendor = vendors.find((item) => String(item.id) === String(form.vendorId))
    const record = { ...form, aiProcessingConsentStatus: aiConsentStatus, aiProcessingConsentDate: aiConsentDate, aiProcessingConsentEvidenceRef: aiConsentEvidenceRef, aiProcessingConsentWithdrawnAt: aiConsentWithdrawnAt, recruiterId: recruiter?.id || null, recruiter: recruiter?.name || '', consentWithdrawnAt: form.consentStatus === 'Withdrawn' ? editing?.consentWithdrawnAt || at : '', vendorId: vendor?.id || null, vendorName: vendor?.name || '', skills: (typeof form.skills === 'string' ? form.skills : (form.skills || []).join(',')).split(',').map((skill) => skill.trim()).filter(Boolean), workHistory: form.workHistoryText.split('\n').map((line) => line.trim()).filter(Boolean), education: form.educationText.split('\n').map((line) => line.trim()).filter(Boolean), activities: [activity, ...(editing?.activities || [])], updatedAt: activity.at }
    delete record.workHistoryText
    delete record.educationText
    if (editing) {
      setCandidates((items) => items.map((person) => person.id === editing.id ? { ...person, ...record } : person))
      if (record.consentStatus === 'Withdrawn' && editing.consentStatus !== 'Withdrawn') reviewWithdrawnCandidateDocuments(record, at)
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
      {candidateError && <div className="document-error" role="alert">{candidateError}</div>}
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
          </div>
          {filtered.length ? (
            <div className="table-wrap">
              <table className="candidates-table">
                <thead><tr><th>CANDIDATE</th><th>ROLE</th><th>LOCATION</th><th>EXPERIENCE</th><th>STATUS</th><th /></tr></thead>
                <tbody>
                  {pageRows.map((person) => (
                    <tr className={person.id === selectedId ? 'candidate-selected' : ''} key={person.id} onClick={() => setSelectedId(person.id)}>
                      <td><strong>{person.name}</strong><small>{person.recordCode} · {person.email}</small></td>
                      <td>{person.role}</td><td>{person.location}</td><td>{person.experience || '—'}</td>
                      <td><span className={'candidate-status candidate-status-' + person.status.toLowerCase()}>{person.status}</span></td>
                      <td><button className="text-button" onClick={(event) => { event.stopPropagation(); openForm(person) }}>Edit</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            {filtered.length > pageSize && <div className="workspace-pagination"><span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length}</span><div><button className="secondary-button" disabled={currentPage === 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="secondary-button" disabled={currentPage === pageCount} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>}
            </div>
          ) : <div className="crm-empty"><strong>No candidates found</strong><span>Try another search or add a candidate profile.</span></div>}
        </section>

        <aside className="panel candidate-profile">
          {selected ? (
            <>
              <div className="candidate-profile-top">
                <div className="candidate-avatar">{selected.name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</div>
                {selected.consentStatus !== 'Withdrawn' && <button className="text-button" onClick={() => recordConsentWithdrawal(selected)}>Record consent withdrawal</button>}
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
              <div className="candidate-submissions"><div className="candidate-submissions-heading"><span>Requirement submissions</span><strong>{(selected.submissions || []).length}</strong><button className="text-button" onClick={() => setSubmissionOpen((value) => !value)} disabled={!availableRequirements.length || selected.consentStatus === 'Withdrawn'}>{submissionOpen ? 'Cancel' : '+ Submit to role'}</button></div>{selected.consentStatus === 'Withdrawn' && <small role="status">Consent withdrawn{selected.consentWithdrawnAt ? ' · ' + new Date(selected.consentWithdrawnAt).toLocaleDateString('en-IN') : ''}. New submissions are blocked; review linked documents and retention obligations.</small>}{submissionOpen && <form className="candidate-submission-form" onSubmit={submitCandidate}><select aria-label="Requirement" value={submissionForm.requirementId} onChange={(event) => setSubmissionForm({ ...submissionForm, requirementId: event.target.value })} required><option value="">Select active requirement</option>{availableRequirements.map((requirement) => <option key={requirement.id} value={requirement.id}>{requirement.recordCode || ''} · {requirement.role} · {requirement.client || 'Client not set'}</option>)}</select><textarea aria-label="Submission notes" rows="2" placeholder="Optional recruiter notes" value={submissionForm.notes} onChange={(event) => setSubmissionForm({ ...submissionForm, notes: event.target.value })} /><button className="secondary-button" type="submit">Save submission</button></form>}{(selected.submissions || []).length ? <div className="candidate-submission-list">{selected.submissions.map((submission) => <article key={submission.id}><div><strong>{submission.requirement}</strong><small>{[submission.requirementCode, submission.client].filter(Boolean).join(' · ')}</small></div><select aria-label={'Stage for ' + submission.requirement} value={submission.stage} onChange={(event) => updateSubmissionStage(submission.id, event.target.value)}>{submissionStages.map((stage) => <option key={stage}>{stage}</option>)}</select>{submission.notes && <p>{submission.notes}</p>}<details><summary>Stage history · {(submission.stageHistory || []).length}</summary><div>{(submission.stageHistory || []).map((entry, index) => <small key={index}>{entry.stage} · {entry.at ? new Date(entry.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Date not recorded'}{entry.by ? ' · ' + entry.by : ''}</small>)}</div></details></article>)}</div> : <small className="candidate-submissions-empty">No roles submitted yet.</small>}</div>
              <div className="candidate-skills"><span>Skills</span><div>{(Array.isArray(selected.skills) ? selected.skills : []).length ? (Array.isArray(selected.skills) ? selected.skills : []).map((skill) => <i key={skill}>{skill}</i>) : <small>No skills added</small>}</div></div>
<div className="candidate-detail"><span>Consent</span><strong>{selected.consentStatus || 'Not captured'}{selected.consentDate ? ' · ' + selected.consentDate : ''}</strong></div><div className="candidate-detail"><span>AI processing consent</span><strong>{selected.aiProcessingConsentStatus || 'Not captured'}{selected.aiProcessingConsentDate ? ' · ' + selected.aiProcessingConsentDate : ''}</strong>{canManageAiConsent && selected.aiProcessingConsentEvidenceRef && <small>Evidence reference: {selected.aiProcessingConsentEvidenceRef}</small>}</div>{selected.retentionUntil && <div className="candidate-detail"><span>Data retention review</span><strong>{selected.retentionUntil}</strong></div>}{(selected.workHistory?.length > 0 || selected.education?.length > 0) && <details className="candidate-activity"><summary>Work & education history</summary>{(selected.workHistory || []).map((item, index) => <small key={'work' + index}>Work · {item}</small>)}{(selected.education || []).map((item, index) => <small key={'edu' + index}>Education · {item}</small>)}</details>}{selected.activities?.length > 0 && <div className="candidate-activity"><span>Recent activity</span>{selected.activities.slice(0, 4).map((activity) => <small key={activity.id}>{activity.action} · {activity.at ? new Date(activity.at).toLocaleDateString('en-IN') : ''}</small>)}</div>}
            </>
          ) : <div className="candidate-profile-empty"><div className="candidate-profile-icon">♙</div><strong>Select a candidate</strong><span>Choose a profile to see their details.</span></div>}
        </aside>
      </div>

      {formOpen && (
        <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormOpen(false) }}>
          <section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="candidate-form-title">
            <div className="candidate-heading">
              <div><h2 id="candidate-form-title">{editing ? 'Edit candidate' : 'Add candidate'}</h2><p>Keep candidate contact and pipeline details together.</p></div>
              <button className="crm-row-action" aria-label="Close" onClick={() => setFormOpen(false)}>×</button>
            </div>
            <form onSubmit={saveCandidate}>
              {candidateError && <div className="document-error form-wide" role="alert">{candidateError}</div>}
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
                <label>Consent status<select value={form.consentStatus || 'Not captured'} onChange={(event) => { const status = event.target.value; setForm({ ...form, consentStatus: status, consentDate: status === 'Captured' ? (['Not captured', 'Withdrawn'].includes(form.consentStatus) ? localDateInput() : form.consentDate || localDateInput()) : status === 'Not captured' ? '' : form.consentDate, aiProcessingConsentStatus: status === 'Withdrawn' ? 'Withdrawn' : status !== 'Captured' ? 'Not captured' : form.aiProcessingConsentStatus, aiProcessingConsentDate: status === 'Captured' ? form.aiProcessingConsentDate : status === 'Withdrawn' ? form.aiProcessingConsentDate : '', aiProcessingConsentEvidenceRef: status === 'Captured' ? form.aiProcessingConsentEvidenceRef : status === 'Withdrawn' ? form.aiProcessingConsentEvidenceRef : '', aiProcessingConsentWithdrawnAt: status === 'Withdrawn' ? isoNow() : '' }) }}><option>Not captured</option><option>Captured</option><option>Withdrawn</option></select></label>{form.consentStatus === 'Captured' && <label>Consent date<input type="date" value={form.consentDate || ''} onChange={(event) => setForm({ ...form, consentDate: event.target.value })} /></label>}
                <label>Retention review date<input type="date" value={form.retentionUntil || ''} onChange={(event) => setForm({ ...form, retentionUntil: event.target.value })} /></label>
                {canManageAiConsent ? <><label>AI-assisted processing consent<select value={form.aiProcessingConsentStatus || 'Not captured'} onChange={(event) => { const status = event.target.value; setForm({ ...form, aiProcessingConsentStatus: status, aiProcessingConsentDate: status === 'Captured' ? (form.aiProcessingConsentDate || localDateInput()) : status === 'Withdrawn' ? form.aiProcessingConsentDate : '', aiProcessingConsentEvidenceRef: status === 'Captured' ? form.aiProcessingConsentEvidenceRef || '' : status === 'Withdrawn' ? form.aiProcessingConsentEvidenceRef || '' : '', aiProcessingConsentWithdrawnAt: status === 'Withdrawn' ? isoNow() : '' }) }}><option>Not captured</option><option>Captured</option><option>Withdrawn</option></select></label>{form.aiProcessingConsentStatus === 'Captured' && <><label>AI consent date<input type="date" value={form.aiProcessingConsentDate || ''} onChange={(event) => setForm({ ...form, aiProcessingConsentDate: event.target.value })} /></label><label>Consent evidence reference<input maxLength={128} required value={form.aiProcessingConsentEvidenceRef || ''} onChange={(event) => setForm({ ...form, aiProcessingConsentEvidenceRef: event.target.value })} placeholder="Signed form ID or consent record reference" /></label><small className="form-wide">Capture only after the candidate explicitly agrees to local AI-assisted CV analysis and matching. RecruitOS stores this reference but does not digitally verify a signature.</small></>}</> : <div className="candidate-detail form-wide"><span>AI-assisted processing consent</span><strong>{form.aiProcessingConsentStatus || 'Not captured'}{form.aiProcessingConsentDate ? ' · ' + form.aiProcessingConsentDate : ''}</strong><small>Only the workspace Owner can record or change AI-processing consent. Any authorized user may record withdrawal.</small></div>}<label className="form-wide">Work history (one role per line)<textarea rows="3" value={form.workHistoryText} onChange={(event) => setForm({ ...form, workHistoryText: event.target.value })} placeholder="Company · title · dates" /></label><label className="form-wide">Education (one qualification per line)<textarea rows="2" value={form.educationText} onChange={(event) => setForm({ ...form, educationText: event.target.value })} placeholder="Qualification · institution · year" /></label>{potentialDuplicates.length > 0 && <div className="document-error form-wide" role="status"><strong>Possible duplicate match</strong><span>{potentialDuplicates.map((person) => `${person.name} · ${person.recordCode || person.email || person.phone}`).join(' | ')}. Review the profile before saving another record.</span></div>}<label className="form-wide">Skills (comma separated)<input value={Array.isArray(form.skills) ? form.skills.join(', ') : form.skills} onChange={(event) => setForm({ ...form, skills: event.target.value })} placeholder="React, SQL, stakeholder management" /></label>
              </div>
              <div className="crm-form-actions"><button type="button" className="secondary-button" onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" className="primary-button">{editing ? 'Save changes' : 'Save candidate'}</button></div>
            </form>
          </section>
        </div>
      )}
    </section>
  )
}

export default Candidates
