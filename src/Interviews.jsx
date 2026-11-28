import { useEffect, useMemo, useState } from 'react'
import { nextRecordCode } from './recordIds'
import { fetchInterviewRegistryPage } from './interviewRegistryApi.js'

const blankInterview = {
  candidate: '',
  candidateId: '',
  requirementId: '',
  role: '',
  round: 'Round 1',
  client: '',
  date: '',
  time: '',
  timeZone: 'Asia/Kolkata',
  durationMinutes: 60,
  meetingLink: '',
  type: 'Video',
  interviewer: '',
  status: 'Scheduled',
  feedback: '',
  outcome: '',
  followUpDate: '',
  history: [],
}

function Interviews({ interviews, setInterviews, candidates, setCandidates, requirements = [], user }) {
  const serverRegistryEnabled = import.meta.env.VITE_INTERVIEW_REGISTRY_SERVER_PAGINATION === 'true'
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [outcomeFilter, setOutcomeFilter] = useState('All')
  const [typeFilter, setTypeFilter] = useState('All')
  const [candidateFilter, setCandidateFilter] = useState('')
  const [requirementFilter, setRequirementFilter] = useState('')
  const [interviewerFilter, setInterviewerFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(1)
  const [serverRegistryData, setServerRegistryData] = useState(null)
  const [serverRegistryLoading, setServerRegistryLoading] = useState(serverRegistryEnabled)
  const [serverRegistryError, setServerRegistryError] = useState('')
  const [serverRegistryNotice, setServerRegistryNotice] = useState('')
  const [serverRegistryRefresh, setServerRegistryRefresh] = useState(0)
  const pageSize = 25
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(blankInterview)
  const [formOpen, setFormOpen] = useState(false)
  const [rescheduling, setRescheduling] = useState(false)

  const [today] = useState(() => {
    const date = new Date()
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
  })

  useEffect(() => {
    if (!serverRegistryEnabled) return undefined
    const controller = new AbortController()
    setServerRegistryLoading(true)
    setServerRegistryError('')
    fetchInterviewRegistryPage({
      query: search, status: statusFilter, outcome: outcomeFilter, type: typeFilter,
      candidateId: candidateFilter, requirementId: requirementFilter, interviewer: interviewerFilter,
      dateFrom, dateTo, page, pageSize, signal: controller.signal,
    })
      .then((result) => { if (!controller.signal.aborted) setServerRegistryData(result) })
      .catch((error) => {
        if (controller.signal.aborted) return
        setServerRegistryData(null)
        setServerRegistryError(error?.message || 'Interview registry could not be loaded. Try again.')
      })
      .finally(() => { if (!controller.signal.aborted) setServerRegistryLoading(false) })
    return () => controller.abort()
  }, [serverRegistryEnabled, search, statusFilter, outcomeFilter, typeFilter, candidateFilter, requirementFilter, interviewerFilter, dateFrom, dateTo, page, pageSize, serverRegistryRefresh])

  const counts = useMemo(() => ({
    total: interviews.length,
    upcoming: interviews.filter((item) => item.date >= today && item.status === 'Scheduled').length,
    feedback: interviews.filter((item) => item.status === 'Awaiting Feedback').length,
    completed: interviews.filter((item) => item.status === 'Completed').length,
  }), [interviews, today])
  const reminders = useMemo(() => interviews
    .filter((item) => item.followUpDate && item.followUpDate <= today && !['Cancelled', 'Completed'].includes(item.status))
    .sort((a, b) => a.followUpDate.localeCompare(b.followUpDate))
    .slice(0, 8), [interviews, today])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    const interviewer = interviewerFilter.trim().toLowerCase()
    return [...interviews]
      .filter((item) => (!query || [item.candidate, item.candidateCode, item.role, item.client, item.interviewer, item.recordCode].some((value) => (value || '').toLowerCase().includes(query)))
        && (statusFilter === 'All' || item.status === statusFilter)
        && (outcomeFilter === 'All' || item.outcome === outcomeFilter)
        && (typeFilter === 'All' || item.type === typeFilter)
        && (!candidateFilter || String(item.candidateId || '') === candidateFilter)
        && (!requirementFilter || String(item.requirementId || '') === requirementFilter)
        && (!interviewer || String(item.interviewer || '').trim().toLowerCase() === interviewer)
        && (!dateFrom || String(item.date || '') >= dateFrom)
        && (!dateTo || String(item.date || '') <= dateTo))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  }, [interviews, search, statusFilter, outcomeFilter, typeFilter, candidateFilter, requirementFilter, interviewerFilter, dateFrom, dateTo])
  const pageCount = Math.max(1, Math.ceil((serverRegistryEnabled ? serverRegistryData?.total || 0 : filtered.length) / pageSize))
  const currentPage = Math.min(page, pageCount)
  const totalRows = serverRegistryEnabled ? serverRegistryData?.total || 0 : filtered.length
  const pageRows = serverRegistryEnabled
    ? (serverRegistryData?.rows || [])
    : filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  useEffect(() => {
    if (serverRegistryEnabled && serverRegistryData && page > pageCount) setPage(pageCount)
  }, [serverRegistryEnabled, serverRegistryData, page, pageCount])

  const openForm = (item = null, reschedule = false) => {
    setEditing(item)
    setRescheduling(reschedule)
    setForm(item ? { ...blankInterview, ...item, candidateId: item.candidateId || candidates.find((person) => person.name === item.candidate)?.id || '', clientId: item.clientId || '', timeZone: item.timeZone || 'Asia/Kolkata', ...(reschedule ? { status: 'Scheduled', outcome: '', followUpDate: '' } : {}) } : { ...blankInterview, date: today, recordCode: nextRecordCode(interviews, 'INT') })
    setFormOpen(true)
  }

  const openRegistryForm = (item, reschedule = false) => {
    const localRecord = interviews.find((entry) => String(entry.id) === String(item.id))
    if (!localRecord) {
      setServerRegistryNotice('This interview is not present in the editable workspace snapshot. Refresh the workspace before changing it.')
      return
    }
    openForm(localRecord, reschedule)
  }

  const updateField = (event) => {
    const { name, value } = event.target
    setForm((previous) => ({
      ...previous,
      [name]: value,
      ...(name === 'candidateId' && value ? (() => { const person = candidates.find((entry) => String(entry.id) === value); return { candidate: person?.name || '', candidateCode: person?.recordCode || '', role: person?.role || previous.role } })() : {}),
      ...(name === 'requirementId' && value ? (() => { const requirement = requirements.find((entry) => String(entry.id) === value); return { role: requirement?.role || previous.role, client: requirement?.client || previous.client, clientId: requirement?.clientId || previous.clientId || '' } })() : {}),
    }))
  }

  const saveInterview = (event) => {
    event.preventDefault()
    const candidate = candidates.find((person) => String(person.id) === String(form.candidateId))
    if (!candidate) return
    const record = {
      ...form,
      candidate: candidate.name,
      candidateId: candidate.id,
      candidateCode: candidate.recordCode || '',
      history: editing?.history || [],
    }
    if (editing) {
      setInterviews((items) => items.map((item) => item.id === editing.id ? { ...item, ...record } : item))
    } else {
      setInterviews((items) => [{ ...record, id: Date.now(), recordCode: form.recordCode || nextRecordCode(items, 'INT') }, ...items])
    }
    if (setCandidates && user?.permissions?.modules?.includes('Candidates')) {
      const matchedRequirement = requirements.find((requirement) => String(requirement.id) === String(form.requirementId))
      const targetStage = form.status === 'Completed' && form.outcome === 'Positive' ? 'Shortlisted' : form.status === 'Completed' && form.outcome === 'Negative' ? 'Rejected' : ['Scheduled', 'Awaiting Feedback'].includes(form.status) ? 'Interview' : ''
      const candidateStatus = ['Scheduled', 'Awaiting Feedback'].includes(form.status) ? 'Interview' : ''
      const at = new Date().toISOString()
      if (targetStage || candidateStatus) setCandidates((items) => items.map((person) => String(person.id) === String(candidate.id) ? {
        ...person,
        ...(candidateStatus ? { status: candidateStatus } : {}),
        submissions: (person.submissions || []).map((submission) => {
          const related = matchedRequirement ? String(submission.requirementId) === String(matchedRequirement.id) : submission.requirement === form.role && (!form.client || submission.client === form.client)
          return related && targetStage && submission.stage !== targetStage ? { ...submission, stage: targetStage, updatedAt: at, stageHistory: [...(submission.stageHistory || []), { stage: targetStage, at, by: user?.name || '' }] } : related && candidateStatus && submission.stage !== 'Interview' ? { ...submission, stage: 'Interview', updatedAt: at, stageHistory: [...(submission.stageHistory || []), { stage: 'Interview', at, by: user?.name || '' }] } : submission
        }),
        activities: [{ id: 'ACT-' + Date.now(), action: form.status === 'Completed' ? 'Interview feedback recorded' : rescheduling ? 'Interview rescheduled' : 'Interview scheduled', details: `${form.role} · ${form.date} ${form.time}`, at }, ...(person.activities || [])],
      } : person))
    }
    setFormOpen(false)
    setEditing(null)
    if (serverRegistryEnabled) setServerRegistryNotice('Interview changes were submitted to the workspace. Refresh the server registry after the workspace save completes to confirm the updated record.')
  }

  return (
    <section className="interviews-module">
      <div className="interviews-summary">
        {[
          ['All interviews', counts.total, 'Scheduled and completed', 'blue'],
          ['Upcoming', counts.upcoming, 'Scheduled next steps', 'purple'],
          ['Awaiting feedback', counts.feedback, 'Follow up with interviewers', 'orange'],
          ['Completed', counts.completed, 'Feedback recorded', 'green'],
        ].map(([label, value, detail, tone]) => (
          <div className="interview-stat panel" key={label}>
            <div className="interview-stat-top"><span>{label}</span><i className={'interview-dot ' + tone} /></div>
            <strong>{value}</strong><small>{detail}</small>
          </div>
        ))}
      </div>

      {reminders.length > 0 && <section className="panel interview-reminders" aria-label="Interview follow-up reminders">
        <div className="interview-heading"><div><h2>Follow-ups due</h2><p>These interview follow-ups are due today or overdue.</p></div><strong>{reminders.length}</strong></div>
        <div className="interview-reminder-list">{reminders.map((item) => <article key={item.id}><div><strong>{item.candidate}</strong><small>{item.role} · {item.interviewer || 'Interviewer unassigned'}</small></div><span>{item.followUpDate < today ? 'Overdue · ' : 'Due today · '}{item.followUpDate}</span><button className="text-button" onClick={() => openForm(item)}>Update</button></article>)}</div>
      </section>}

      <section className="panel interview-workspace">
        <div className="interview-heading">
          <div><h2>Interview schedule</h2><p>Coordinate candidate conversations and capture outcomes.</p></div>
          <div className="interview-heading-actions">
            {serverRegistryEnabled && <button className="secondary-button" onClick={() => { setServerRegistryNotice(''); setServerRegistryRefresh((value) => value + 1) }}>Refresh registry</button>}
            <button className="primary-button" onClick={() => openForm()}>＋ Schedule interview</button>
          </div>
        </div>
        <div className="interview-filters">
          <label className="interview-search"><span>⌕</span><input value={search} onChange={(event) => { setPage(1); setSearch(event.target.value) }} placeholder="Search candidate, role or interviewer" /></label>
          <select aria-label="Filter interviews by status" value={statusFilter} onChange={(event) => { setPage(1); setStatusFilter(event.target.value) }}>
            <option value="All">All statuses</option><option>Scheduled</option><option>Awaiting Feedback</option><option>Completed</option><option>Cancelled</option>
          </select>
          <select aria-label="Filter interviews by outcome" value={outcomeFilter} onChange={(event) => { setPage(1); setOutcomeFilter(event.target.value) }}>
            <option value="All">All outcomes</option><option>Positive</option><option>Hold</option><option>Negative</option><option>Reschedule</option>
          </select>
          <select aria-label="Filter interviews by type" value={typeFilter} onChange={(event) => { setPage(1); setTypeFilter(event.target.value) }}>
            <option value="All">All types</option><option>Video</option><option>Phone</option><option>In-person</option>
          </select>
          <select aria-label="Filter interviews by candidate" value={candidateFilter} onChange={(event) => { setPage(1); setCandidateFilter(event.target.value) }}>
            <option value="">All candidates</option>{candidates.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.recordCode || 'ID ' + person.id}</option>)}
          </select>
          <select aria-label="Filter interviews by requirement" value={requirementFilter} onChange={(event) => { setPage(1); setRequirementFilter(event.target.value) }}>
            <option value="">All requirements</option>{requirements.map((item) => <option key={item.id} value={item.id}>{item.recordCode || 'REQ-' + item.id} · {item.role}</option>)}
          </select>
          <label className="interview-filter-control"><span>Interviewer</span><input value={interviewerFilter} onChange={(event) => { setPage(1); setInterviewerFilter(event.target.value) }} placeholder="Exact interviewer" /></label>
          <label className="interview-filter-control"><span>From</span><input type="date" value={dateFrom} onChange={(event) => { setPage(1); setDateFrom(event.target.value) }} /></label>
          <label className="interview-filter-control"><span>To</span><input type="date" value={dateTo} onChange={(event) => { setPage(1); setDateTo(event.target.value) }} /></label>
        </div>
        {serverRegistryEnabled && serverRegistryData && !serverRegistryLoading && !serverRegistryError && <div className="interview-registry-source" role="status">Server registry · {serverRegistryData.source === 'relational' ? 'Relational projection' : 'Workspace compatibility projection'} · {serverRegistryData.total} matching records</div>}
        {serverRegistryEnabled && serverRegistryNotice && <div className="document-error" role="status">{serverRegistryNotice}</div>}
        {serverRegistryEnabled && serverRegistryLoading ? (
          <div className="crm-empty" role="status"><strong>Loading interview registry…</strong><span>Applying tenant-scoped server filters.</span></div>
        ) : serverRegistryEnabled && serverRegistryError ? (
          <div className="crm-empty" role="alert"><strong>Interview registry unavailable</strong><span>{serverRegistryError}</span><button className="secondary-button" onClick={() => setServerRegistryRefresh((value) => value + 1)}>Retry</button></div>
        ) : totalRows ? (
          <div className="table-wrap">
            <table className="interview-table">
              <thead><tr><th>DATE & TIME</th><th>CANDIDATE</th><th>POSITION / ROUND</th><th>CLIENT</th><th>INTERVIEWER</th><th>TYPE</th><th>STATUS</th><th /></tr></thead>
              <tbody>
                {pageRows.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.date}</strong><small>{item.recordCode} · {item.time} · {item.durationMinutes || 60} min · {item.timeZone || 'Asia/Kolkata'}</small></td>
                    <td><strong>{item.candidate}</strong><small>{item.candidateCode || candidates.find((person) => String(person.id) === String(item.candidateId))?.recordCode || ''}</small></td><td><strong>{item.role}</strong><small>{item.round || 'Round 1'}</small></td><td>{item.client}</td>
                    <td>{item.interviewer || 'Unassigned'}</td><td>{item.type || '—'}</td>
                    <td><span className={'status interview-status-' + item.status.toLowerCase().replaceAll(' ', '-')}>{item.status}</span></td>
                    <td><div className="register-row-actions">{!['Completed', 'Cancelled'].includes(item.status) && <><button className="text-button" onClick={() => openRegistryForm(item, true)}>Reschedule</button><button className="text-button" onClick={() => openRegistryForm(item)}>Edit</button></>}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {totalRows > pageSize && <div className="workspace-pagination"><span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, totalRows)} of {totalRows}</span><div><button className="secondary-button" disabled={currentPage === 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="secondary-button" disabled={currentPage === pageCount} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>}
          </div>
        ) : <div className="crm-empty"><strong>No interviews found</strong><span>Try another search or schedule an interview.</span></div>}
      </section>

      {formOpen && (
        <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormOpen(false) }}>
          <section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="interview-form-title">
            <div className="interview-heading">
              <div><h2 id="interview-form-title">{rescheduling ? 'Reschedule interview' : editing ? 'Edit interview' : 'Schedule interview'}</h2><p>Set the conversation details and follow-up.</p></div>
              <button className="crm-row-action" aria-label="Close" onClick={() => setFormOpen(false)}>×</button>
            </div>
            <form onSubmit={saveInterview}>
              <div className="crm-form-grid">
                <label>Interview ID<input readOnly value={form.recordCode || editing?.recordCode || ''} /></label>
                <label>Candidate<select required name="candidateId" value={form.candidateId || candidates.find((person) => person.name === form.candidate)?.id || ''} onChange={updateField}><option value="">Select a candidate</option>{candidates.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.recordCode || `ID ${person.id}`} · {person.email || person.phone || 'No contact'}</option>)}</select></label>
                <label>Requirement<select name="requirementId" value={form.requirementId || ''} onChange={updateField}><option value="">Select role (optional)</option>{requirements.filter((item) => !['closed', 'filled', 'cancelled', 'on hold', 'inactive'].includes(String(item.status || '').trim().toLowerCase()) || String(item.id) === String(form.requirementId)).map((item) => <option key={item.id} value={item.id}>{item.recordCode || `REQ-${item.id}`} · {item.role} · {item.client || 'Client not set'}</option>)}</select></label>
                <label>Position<input required name="role" value={form.role} onChange={updateField} /></label>
                <label>Client<input name="client" value={form.client} onChange={updateField} placeholder="Client company" /></label>
                <label>Interviewer<input name="interviewer" value={form.interviewer} onChange={updateField} placeholder="Interviewer name" /></label>
                <label>Date<input required type="date" min={!editing || rescheduling ? today : undefined} name="date" value={form.date} onChange={updateField} /></label>
                <label>Time<input required type="time" name="time" value={form.time} onChange={updateField} /></label>
                <label>Duration (minutes)<input required type="number" min="15" max="480" step="5" name="durationMinutes" value={form.durationMinutes ?? 60} onChange={updateField} /></label>
                <label>Time zone<input required name="timeZone" value={form.timeZone || 'Asia/Kolkata'} onChange={updateField} placeholder="Asia/Kolkata" /></label>
                <label>Meeting link<input type="url" name="meetingLink" value={form.meetingLink || ''} onChange={updateField} placeholder="https://meet.example.com/..." /></label>
                <label>Interview round<input required maxLength={80} name="round" value={form.round || 'Round 1'} onChange={updateField} placeholder="Round 1 / Technical / HR" /></label>
                <label>Interview type<select name="type" value={form.type} onChange={updateField}><option>Video</option><option>Phone</option><option>In-person</option></select></label>
                <label>Status<select name="status" value={form.status} onChange={updateField}>{editing ? <><option>Scheduled</option><option>Awaiting Feedback</option><option>Completed</option><option>Cancelled</option></> : <option>Scheduled</option>}</select></label>
                <label>Outcome<select required={form.status === 'Completed'} name="outcome" value={form.outcome || ''} onChange={updateField}><option value="">Not recorded</option><option>Positive</option><option>Hold</option><option>Negative</option><option>Reschedule</option></select></label>
                <label>Follow-up date<input required={form.status === 'Awaiting Feedback'} min={form.date || today} type="date" name="followUpDate" value={form.followUpDate || ''} onChange={updateField} /></label>
                <label className="form-wide">Feedback / notes<textarea name="feedback" rows="3" value={form.feedback} onChange={updateField} placeholder="Notes and next steps" /></label>
                {editing && <label className="form-wide">Activity history<textarea readOnly rows="2" value={(form.history || []).map((entry) => `${new Date(entry.at).toLocaleString()} · ${entry.actorName || entry.by || 'Legacy activity'} · ${(entry.changes || []).join(', ')}`).join('\n') || 'No changes yet'} /></label>}
              </div>
              <div className="crm-form-actions"><button type="button" className="secondary-button" onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" className="primary-button">{editing ? 'Save changes' : 'Save interview'}</button></div>
            </form>
          </section>
        </div>
      )}
    </section>
  )
}

export default Interviews
