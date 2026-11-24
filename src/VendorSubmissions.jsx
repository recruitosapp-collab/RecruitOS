import { useCallback, useEffect, useState } from 'react'
import { readApiResponse } from './apiResponse'
import { downloadVendorCv } from './vendorCvDownload'
import VendorSubmissionMessages from './VendorSubmissionMessages'

const statusOptions = [
  ['reviewing', 'Under review'], ['shortlisted', 'Shortlisted'], ['rejected', 'Not selected'],
  ['withdrawn', 'Withdrawn'], ['hired', 'Hired'],
]

export default function VendorSubmissions() {
  const [submissions, setSubmissions] = useState([])
  const [drafts, setDrafts] = useState({})
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/vendor/submissions', { credentials: 'same-origin' })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Vendor submissions could not be loaded.')
      setSubmissions(result.submissions || [])
      setDrafts(Object.fromEntries((result.submissions || []).map((item) => [item.id, { status: item.status === 'submitted' ? 'reviewing' : item.status, reviewNote: item.review_note || '', ownershipValidUntil: '' }])))
    } catch (requestError) {
      setError(requestError.message || 'Vendor submissions could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const update = async (item) => {
    const draft = drafts[item.id] || {}
    setSavingId(item.id)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/vendor/submissions/' + encodeURIComponent(item.id), {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Submission status could not be updated.')
      setNotice('Updated review status for ' + item.candidate_name + '.')
      await load()
    } catch (requestError) {
      setError(requestError.message || 'Submission status could not be updated.')
    } finally {
      setSavingId('')
    }
  }

  const removeCv = async (item) => {
    if (!window.confirm('Permanently remove the encrypted CV for ' + item.candidate_name + '?')) return
    setSavingId(item.id)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/vendor/submissions/' + encodeURIComponent(item.id) + '/cv', { method: 'DELETE', credentials: 'same-origin' })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Candidate CV could not be removed.')
      setNotice('Encrypted CV removed for ' + item.candidate_name + '.')
      await load()
    } catch (requestError) {
      setError(requestError.message || 'Candidate CV could not be removed.')
    } finally {
      setSavingId('')
    }
  }

  const importCandidate = async (item) => {
    setSavingId(item.id)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/vendor/submissions/' + encodeURIComponent(item.id) + '/import', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownershipValidUntil: drafts[item.id]?.ownershipValidUntil || '' }),
      })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Candidate could not be imported.')
      setNotice(result.alreadyImported ? 'Candidate is already linked to the agency pipeline.' : 'Candidate imported into the agency pipeline as ' + (result.recordCode || result.candidateId) + '.')
      await load()
    } catch (requestError) {
      setError(requestError.message || 'Candidate could not be imported.')
    } finally {
      setSavingId('')
    }
  }

  return <section className="panel workspace-register vendor-submissions">
    <div className="workspace-module-heading"><div><h2>Vendor candidate submissions</h2><p>Review candidate profiles submitted against requirements shared with empanelled vendors.</p></div><button className="secondary-button" onClick={load} disabled={loading}>Refresh</button></div>
    {error && <div className="document-error" role="alert">{error}</div>}
    {notice && <p role="status">{notice}</p>}
    {loading ? <div className="crm-empty">Loading vendor submissions…</div> : submissions.length ? <div className="table-wrap"><table className="workspace-register-table"><thead><tr><th>CANDIDATE</th><th>VENDOR</th><th>REQUIREMENT</th><th>SUBMITTED</th><th>CV</th><th>REVIEW STATUS & NOTE</th><th>REVIEW / IMPORT</th><th>MESSAGES</th></tr></thead><tbody>{submissions.map((item) => <tr key={item.id}>
      <td><strong>{item.candidate_name}</strong><small>{item.candidate_email} · {item.candidate_phone}</small><small>{item.candidate_location || 'Location not provided'} · {item.experience_years} years</small>{item.current_company && <small>{item.current_company}</small>}</td>
      <td>{item.vendor}</td><td>{item.requirement}</td><td>{new Date(item.created_at).toLocaleDateString('en-IN')}</td>
      <td>{item.cv_file_name ? <div style={{ display: 'grid', gap: 4 }}><button className="text-button" onClick={async () => { try { await downloadVendorCv(item.id, item.cv_file_name) } catch (downloadError) { setError(downloadError.message || 'CV download failed.') } }}>Download CV</button><button className="text-button" disabled={savingId === item.id} onClick={() => removeCv(item)}>Remove CV</button></div> : '—'}</td>
      <td><div style={{ display: 'grid', gap: 6, minWidth: 180 }}><select aria-label={'Review status for ' + item.candidate_name} value={drafts[item.id]?.status || item.status} onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: { ...current[item.id], status: event.target.value } }))}>{statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><textarea rows="2" maxLength={1000} aria-label={'Review note for ' + item.candidate_name} placeholder="Optional note visible to vendor" value={drafts[item.id]?.reviewNote || ''} onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: { ...current[item.id], reviewNote: event.target.value } }))} /></div></td>
      <td><div style={{ display: 'grid', gap: 6 }}><button className="text-button" disabled={savingId === item.id} onClick={() => update(item)}>{savingId === item.id ? 'Saving…' : 'Save review'}</button>{item.candidate_record_id ? <small>Imported to candidate pipeline · {item.candidate_record_id}</small> : <div style={{ display: 'grid', gap: 4 }}><label>Ownership valid until (optional)<input type="date" min={new Date().toISOString().slice(0, 10)} value={drafts[item.id]?.ownershipValidUntil || ''} onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: { ...current[item.id], ownershipValidUntil: event.target.value } }))} /></label><button className="text-button" disabled={savingId === item.id || ['rejected','withdrawn'].includes(item.status)} onClick={() => importCandidate(item)}>{savingId === item.id ? 'Importing…' : 'Import to Candidates'}</button></div>}</div></td>
      <td><VendorSubmissionMessages submissionId={item.id} /></td>
    </tr>)}</tbody></table></div> : <div className="crm-empty"><strong>No vendor submissions yet</strong><span>Candidate profiles submitted through vendor accounts will appear here.</span></div>}
  </section>
}
