import { useCallback, useEffect, useState } from 'react'
import { readApiResponse } from './apiResponse'
import VendorTeamInvitations from './VendorTeamInvitations'
import { downloadVendorCv } from './vendorCvDownload'
import VendorSubmissionMessages from './VendorSubmissionMessages'

const emptyForm = { requirementId: '', name: '', email: '', phone: '', location: '', experienceYears: '0', currentCompany: '', notes: '', consentConfirmed: false, cvFile: null }

export default function VendorPortal() {
  const [portal, setPortal] = useState({ vendor: null, requirements: [], submissions: [] })
  const [form, setForm] = useState(emptyForm)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/vendor/portal', { credentials: 'same-origin' })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Vendor portal could not be loaded.')
      setPortal(result)
      setForm((current) => ({ ...current, requirementId: current.requirementId || result.requirements?.[0]?.id || '' }))
    } catch (requestError) {
      setError(requestError.message || 'Vendor portal could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/vendor/submissions', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, cvDataUrl: form.cvFile?.dataUrl || '', cvFileName: form.cvFile?.name || '', cvFile: undefined, experienceYears: Number(form.experienceYears), consentConfirmed: Boolean(form.consentConfirmed) }),
      })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Candidate could not be submitted.')
      setNotice('Candidate submitted successfully. The agency team will review the profile.')
      setForm({ ...emptyForm, requirementId: form.requirementId })
      await load()
    } catch (requestError) {
      setError(requestError.message || 'Candidate could not be submitted.')
    } finally {
      setSaving(false)
    }
  }

  const statusLabel = (status) => ({ submitted: 'Submitted', reviewing: 'Under review', shortlisted: 'Shortlisted', rejected: 'Not selected', withdrawn: 'Withdrawn', hired: 'Hired' }[status] || status)

  return <section className="workspace-module vendor-portal">
    <div className="workspace-module-heading"><div><h2>Vendor partner portal</h2><p>{portal.vendor?.name || 'Your empanelled vendor account'} · View shared openings and submit candidates</p></div><button className="secondary-button" onClick={load} disabled={loading}>Refresh</button></div>
    {error && <div className="document-error" role="alert">{error}</div>}
    {notice && <div className="auth-success" role="status">{notice}</div>}
    {loading ? <div className="panel">Loading vendor workspace…</div> : <>
      <div className="workspace-module-summary">
        <div className="workspace-module-stat panel"><span>Shared openings</span><strong>{portal.requirements.length}</strong><small>Roles currently open to vendors</small></div>
        <div className="workspace-module-stat panel"><span>Candidate submissions</span><strong>{portal.submissions.length}</strong><small>Profiles submitted by your team</small></div>
        <div className="workspace-module-stat panel"><span>Under review</span><strong>{portal.submissions.filter((item) => ['submitted','reviewing'].includes(item.status)).length}</strong><small>Awaiting agency decision</small></div>
      </div>
      <div className="panel workspace-register">
        <div className="workspace-module-heading"><div><h2>Shared requirements</h2><p>Only positions explicitly shared by the agency appear here. Client and internal billing details are not shown.</p></div></div>
        {portal.requirements.length ? <div className="table-wrap"><table className="workspace-register-table"><thead><tr><th>POSITION</th><th>LOCATION</th><th>EXPERIENCE</th><th>SKILLS</th><th>OPENINGS</th><th>PRIORITY</th></tr></thead><tbody>{portal.requirements.map((item) => <tr key={item.id}><td><strong>{item.role}</strong><small>{item.recordCode || 'Requirement'}{item.dueDate ? ' · Target ' + item.dueDate : ''}</small></td><td>{item.location || '—'}</td><td>{item.minExperience || 0}–{item.maxExperience || 'Any'} years</td><td>{item.skills?.join(', ') || '—'}</td><td>{item.openings}</td><td>{item.priority}</td></tr>)}</tbody></table></div> : <div className="crm-empty"><strong>No shared openings right now</strong><span>Ask your agency contact to share an active requirement with vendors.</span></div>}
      </div>
      <div className="panel workspace-register">
        <div className="workspace-module-heading"><div><h2>Submit a candidate</h2><p>Submit only with the candidate’s permission. Duplicate candidate submissions for the same requirement are blocked across vendors.</p></div></div>
        {portal.vendor?.memberRole === 'vendor_viewer' ? <div className="crm-empty"><strong>Read-only vendor access</strong><span>Your current role can view shared requirements and submission status but cannot submit candidates.</span></div> : portal.requirements.length ? <form onSubmit={submit}><div className="crm-form-grid">
          <label className="form-wide">Requirement<select required value={form.requirementId} onChange={(event) => setForm({ ...form, requirementId: event.target.value })}><option value="">Select shared requirement</option>{portal.requirements.map((item) => <option key={item.id} value={item.id}>{item.role} · {item.location || 'Location not set'}</option>)}</select></label>
          <label>Candidate name<input required minLength={2} maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label>Email<input required type="email" maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
          <label>Phone<input required type="tel" maxLength={24} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
          <label>Location<input maxLength={120} value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></label>
          <label>Experience (years)<input required type="number" min="0" max="60" step="0.5" value={form.experienceYears} onChange={(event) => setForm({ ...form, experienceYears: event.target.value })} /></label>
          <label>Current company<input maxLength={150} value={form.currentCompany} onChange={(event) => setForm({ ...form, currentCompany: event.target.value })} /></label>
          <label className="form-wide">Candidate CV (PDF, DOC or DOCX · up to 15 MB)<input type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => {
            const file = event.target.files?.[0]
            if (!file) { setForm({ ...form, cvFile: null }); return }
            const extension = file.name.split('.').pop().toLowerCase()
            const mimeTypes = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }
            if (!mimeTypes[extension] || file.size < 1 || file.size > 15 * 1024 * 1024) { setError('Choose a PDF, DOC or DOCX CV file up to 15 MB.'); event.target.value = ''; return }
            setError('')
            const reader = new FileReader()
            reader.onload = () => {
              const rawDataUrl = String(reader.result || '')
              const dataUrl = rawDataUrl.replace(/^data:[^;]*;base64,/, 'data:' + mimeTypes[extension] + ';base64,')
              setForm((current) => ({ ...current, cvFile: { name: file.name, mimeType: mimeTypes[extension], size: file.size, dataUrl } }))
            }
            reader.onerror = () => setError('The CV file could not be read. Please choose it again.')
            reader.readAsDataURL(file)
          }} /></label>
          {form.cvFile && <div className="form-wide"><small>Attached: {form.cvFile.name} · {(form.cvFile.size / 1024 / 1024).toFixed(2)} MB</small><button type="button" className="text-button" onClick={() => setForm({ ...form, cvFile: null })}>Remove CV</button></div>}
          <label className="form-wide">Recruiter notes<textarea rows="3" maxLength={1000} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Relevant experience, skills and availability" /></label>
          <label className="form-wide" style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}><input type="checkbox" required checked={form.consentConfirmed} onChange={(event) => setForm({ ...form, consentConfirmed: event.target.checked })} /><span>I confirm that the candidate has given permission to share their profile and contact details with this agency for this hiring requirement.</span></label>
        </div><div className="crm-form-actions"><button className="primary-button" disabled={saving}>{saving ? 'Submitting…' : 'Submit candidate'}</button></div></form> : <div className="crm-empty"><strong>Candidate submissions are unavailable</strong><span>There are no active requirements shared with your vendor account.</span></div>}
      </div>
      <div className="panel workspace-register">
        <div className="workspace-module-heading"><div><h2>My submissions</h2><p>Track the review status of candidates you have submitted.</p></div></div>
        {portal.submissions.length ? <div className="table-wrap"><table className="workspace-register-table"><thead><tr><th>CANDIDATE</th><th>REQUIREMENT</th><th>SUBMITTED</th><th>STATUS</th><th>CV</th><th>AGENCY NOTE</th><th>MESSAGES</th></tr></thead><tbody>{portal.submissions.map((item) => <tr key={item.id}><td><strong>{item.candidate_name}</strong><small>{item.candidate_email} · {item.candidate_phone}</small></td><td>{portal.requirements.find((req) => String(req.id) === String(item.requirement_id))?.role || 'Requirement'}</td><td>{new Date(item.created_at).toLocaleDateString('en-IN')}</td><td><span className="status status-hold">{statusLabel(item.status)}</span></td><td>{item.cv_file_name ? <button type="button" className="text-button" onClick={async () => { try { await downloadVendorCv(item.id, item.cv_file_name) } catch (downloadError) { setError(downloadError.message || 'CV download failed.') } }}>Download CV</button> : '—'}</td><td>{item.review_note || '—'}</td><td><VendorSubmissionMessages submissionId={item.id} readOnly={portal.vendor?.memberRole === 'vendor_viewer'} /></td></tr>)}</tbody></table></div> : <div className="crm-empty"><strong>No candidates submitted yet</strong><span>Your candidate submissions and their review status will appear here.</span></div>}
      </div>
      {portal.vendor?.memberRole === 'vendor_owner' && <VendorTeamInvitations />}
    </>}
  </section>
}
