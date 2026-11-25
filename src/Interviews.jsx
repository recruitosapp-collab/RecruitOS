import { useMemo, useState } from 'react'
import { nextRecordCode } from './recordIds'
import { readApiResponse, apiErrorMessage } from './apiResponse'

const blankInterview = {
  candidate: '',
  candidateId: '',
  requirementId: '',
  role: '',
  client: '',
  date: '',
  time: '',
  type: 'Video',
  interviewer: '',
  status: 'Scheduled',
  feedback: '',
  outcome: '',
  followUpDate: '',
  history: [],
}

function Interviews({ interviews, setInterviews, candidates, setCandidates, requirements = [], user }) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(blankInterview)
  const [formOpen, setFormOpen] = useState(false)
  const [rescheduling, setRescheduling] = useState(false)
  const [reminderBusyId, setReminderBusyId] = useState('')
  const [reminderNotice, setReminderNotice] = useState('')
  const [reminderError, setReminderError] = useState('')

  const [today] = useState(() => {
    const date = new Date()
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
  })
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
    return [...interviews]
    .filter((item) => (!query || [item.candidate, item.candidateCode, item.role, item.client, item.interviewer, item.recordCode].some((value) => (value || '').toLowerCase().includes(query))) &&
        (statusFilter === 'All' || item.status === statusFilter))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  }, [interviews, search, statusFilter])
  const pageSize = 25
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  const sendReminder = async (item) => {
    setReminderBusyId(String(item.id)); setReminderError(''); setReminderNotice('')
    try {
      const response = await fetch('/api/interviews/reminder', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ interviewId: item.id }) })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(apiErrorMessage(response, result, 'Reminder email could not be sent.'))
      setInterviews(previous => previous.map(interview => String(interview.id) === String(item.id) ? { ...interview, reminderSentAt: result.sentAt, reminderSentBy: user?.id } : interview))
      setReminderNotice('Interview reminder sent to ' + result.recipient + '.')
    } catch (error) { setReminderError(error.message || 'Reminder email could not be sent.') }
    finally { setReminderBusyId('') }
  }

  const exportInterviewsCsv = () => {
    const columns = ['recordCode','date','time','candidate','candidateCode','role','client','interviewer','type','status','outcome','feedback','followUpDate','reminderSentAt']
    const quote = value => { const text = String(value ?? ''); const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text; return '"' + safe.replace(/"/g, '""') + '"' }
    const rows = [columns, ...filtered.map(item => columns.map(column => item[column]))]
    const csv = rows.map(row => row.map(quote).join(',')).join('\n')
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url; link.download = 'RecruitOS-interviews-' + new Date().toISOString().slice(0,10) + '.csv'; link.click()
    URL.revokeObjectURL(url)
  }

  const openForm = (item = null, reschedule = false) => {
    setEditing(item)
    setRescheduling(reschedule)
    setForm(item ? { ...blankInterview, ...item, ...(reschedule ? { status: 'Scheduled' } : {}) } : { ...blankInterview, date: today, recordCode: nextRecordCode(interviews, 'INT') })
    setFormOpen(true)
  }

  const updateField = (event) => {
    const { name, value } = event.target
    setForm((previous) => ({
      ...previous,
      [name]: value,
      ...(name === 'candidateId' && value ? (() => { const person = candidates.find((entry) => String(entry.id) === value); const requirement = requirements.find((entry) => String(entry.id) === String(previous.requirementId)); return { candidate: person?.name || '', candidateCode: person?.recordCode || '', role: requirement?.role || person?.role || previous.role, client: requirement?.client || previous.client } })() : {}),
      ...(name === 'requirementId' && value ? (() => { const requirement = requirements.find((entry) => String(entry.id) === value); return { role: requirement?.role || previous.role, client: requirement?.client || previous.client } })() : {}),
    }))
  }

  const saveInterview = (event) => {
    event.preventDefault()
    const candidate = candidates.find((person) => String(person.id) === String(form.candidateId)) || candidates.find((person) => person.name === form.candidate)
    const previous = editing || {}
    const changes = ['date', 'time', 'interviewer', 'type', 'status', 'feedback', 'outcome', 'followUpDate'].filter((key) => String(previous[key] || '') !== String(form[key] || ''))
    const history = [...(previous.history || []), ...(editing && changes.length ? [{ at: new Date().toISOString(), by: '', changes, from: Object.fromEntries(changes.map((key) => [key, previous[key] || ''])), to: Object.fromEntries(changes.map((key) => [key, form[key] || ''])) }] : !editing ? [{ at: new Date().toISOString(), changes: ['created'], to: { date: form.date, time: form.time, status: form.status } }] : [])]
    const record = { ...form, candidate: candidate?.name || form.candidate, candidateId: candidate?.id || form.candidateId, candidateCode: candidate?.recordCode || form.candidateCode, history }
    if (editing) {
      setInterviews((items) => items.map((item) => item.id === editing.id ? { ...item, ...record } : item))
    } else {
      setInterviews((items) => [{ ...record, id: Date.now(), recordCode: form.recordCode || nextRecordCode(items, 'INT') }, ...items])
    }
    if (setCandidates && user?.permissions?.modules?.includes('Candidates') && candidate) {
      const matchedRequirement = requirements.find((requirement) => String(requirement.id) === String(form.requirementId))
      const targetStage = form.status === 'Completed' && form.outcome === 'Negative' ? 'Rejected' : ['Scheduled', 'Awaiting Feedback'].includes(form.status) ? 'Interview' : ''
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

      {reminderNotice && <p role="status" style={{color:'#067647'}}>{reminderNotice}</p>}
      {reminderError && <p role="alert" style={{color:'#b42318'}}>{reminderError}</p>}
      {reminders.length > 0 && <section className="panel interview-reminders" aria-label="Interview follow-up reminders">
        <div className="interview-heading"><div><h2>Follow-ups due</h2><p>These interview follow-ups are due today or overdue.</p></div><strong>{reminders.length}</strong></div>
        <div className="interview-reminder-list">{reminders.map((item) => <article key={item.id}><div><strong>{item.candidate}</strong><small>{item.role} · {item.interviewer || 'Interviewer unassigned'}</small></div><span>{item.followUpDate < today ? 'Overdue · ' : 'Due today · '}{item.followUpDate}</span><button className="text-button" onClick={() => openForm(item)}>Update</button></article>)}</div>
      </section>}

      <section className="panel interview-workspace">
        <div className="interview-heading">
          <div><h2>Interview schedule</h2><p>Coordinate candidate conversations and capture outcomes.</p></div>
          <div className="interview-actions"><button className="secondary-button" onClick={exportInterviewsCsv}>↓ Export CSV</button><button className="primary-button" onClick={() => openForm()}>＋ Schedule interview</button></div>
        </div>
        <div className="interview-filters">
          <label className="interview-search"><span>⌕</span><input value={search} onChange={(event) => { setPage(1); setSearch(event.target.value) }} placeholder="Search candidate, role or interviewer" /></label>
          <select aria-label="Filter interviews by status" value={statusFilter} onChange={(event) => { setPage(1); setStatusFilter(event.target.value) }}>
            <option>All</option><option>Scheduled</option><option>Awaiting Feedback</option><option>Completed</option><option>Cancelled</option>
          </select>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table className="interview-table">
              <thead><tr><th>DATE & TIME</th><th>CANDIDATE</th><th>POSITION</th><th>CLIENT</th><th>INTERVIEWER</th><th>TYPE</th><th>STATUS</th><th /></tr></thead>
              <tbody>
                {pageRows.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.date}</strong><small>{item.recordCode} · {item.time}</small></td>
                    <td><strong>{item.candidate}</strong><small>{item.candidateCode || candidates.find((person) => String(person.id) === String(item.candidateId))?.recordCode || ''}</small></td><td>{item.role}</td><td>{item.client}</td>
                    <td>{item.interviewer || 'Unassigned'}</td><td>{item.type}</td>
                    <td><span className={'status interview-status-' + item.status.toLowerCase().replaceAll(' ', '-')}>{item.status}</span></td>
                    <td><div className="register-row-actions">{!['Completed', 'Cancelled'].includes(item.status) && <button className="text-button" onClick={() => openForm(item, true)}>Reschedule</button>}<button className="text-button" onClick={() => openForm(item)}>Edit</button>{!['Completed','Cancelled'].includes(item.status)&&user?.permissions?.canEdit&&(candidates.find(person=>String(person.id)===String(item.candidateId))||candidates.find(person=>person.name===item.candidate))?.email&&<button className="text-button" disabled={reminderBusyId===String(item.id)} onClick={()=>sendReminder(item)}>{reminderBusyId===String(item.id)?'Sending…':item.reminderSentAt?'Send again':'Email reminder'}</button>}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length > pageSize && <div className="workspace-pagination"><span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length}</span><div><button className="secondary-button" disabled={currentPage === 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="secondary-button" disabled={currentPage === pageCount} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>}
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
                <label>Requirement<select name="requirementId" value={form.requirementId || ''} onChange={updateField}><option value="">Select role (optional)</option>{requirements.filter((item) => item.status === 'Active' || String(item.id) === String(form.requirementId)).map((item) => <option key={item.id} value={item.id}>{item.recordCode || `REQ-${item.id}`} · {item.role} · {item.client || 'Client not set'}</option>)}</select></label>
                <label>Position<input required name="role" value={form.role} onChange={updateField} /></label>
                <label>Client<input name="client" value={form.client} onChange={updateField} placeholder="Client company" /></label>
                <label>Interviewer<input name="interviewer" value={form.interviewer} onChange={updateField} placeholder="Interviewer name" /></label>
                <label>Date<input required type="date" name="date" value={form.date} onChange={updateField} /></label>
                <label>Time<input required type="time" name="time" value={form.time} onChange={updateField} /></label>
                <label>Interview type<select name="type" value={form.type} onChange={updateField}><option>Video</option><option>Phone</option><option>In-person</option></select></label>
                <label>Status<select name="status" value={form.status} onChange={updateField}><option>Scheduled</option><option>Awaiting Feedback</option><option>Completed</option><option>Cancelled</option></select></label>
                <label>Outcome<select name="outcome" value={form.outcome || ''} onChange={updateField}><option value="">Not recorded</option><option>Positive</option><option>Hold</option><option>Negative</option><option>Reschedule</option></select></label>
                <label>Follow-up date<input type="date" name="followUpDate" value={form.followUpDate || ''} onChange={updateField} /></label>
                <label className="form-wide">Feedback / notes<textarea name="feedback" rows="3" value={form.feedback} onChange={updateField} placeholder="Notes and next steps" /></label>
                {editing && <label className="form-wide">Activity history<textarea readOnly rows="2" value={(form.history || []).map((entry) => `${new Date(entry.at).toLocaleString()} · ${entry.changes.join(', ')}`).join('\n') || 'No changes yet'} /></label>}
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
