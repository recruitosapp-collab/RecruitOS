import { useEffect, useMemo, useState } from 'react'
import { nextRecordCode } from './recordIds'

const emptyForm = {
  role: '',
  client: '',
  agreementId: '',
  location: '',
  openings: 1,
  status: 'Active',
  vendorShared: false,
  priority: 'Medium',
  recruiter: '',
  recruiterId: '',
  accountManager: '',
  accountManagerId: '',
  skills: '',
  minExperience: '',
  maxExperience: '',
  salaryMin: '',
  salaryMax: '',
  billingTerms: '',
  tatDays: '',
  description: '',
  dueDate: '',
}
const openStages = ['Active', 'In Progress', 'Candidates Submitted', 'Interview', 'Offer']
const requirementDeadline = (item) => {
  if (item.dueDate) return item.dueDate
  if (!item.createdAt || !Number(item.tatDays)) return ''
  const date = new Date(String(item.createdAt).slice(0, 10) + 'T00:00:00')
  date.setDate(date.getDate() + Number(item.tatDays))
  return date.toISOString().slice(0, 10)
}

function Requirements({ requirements, setRequirements, candidates = [], recruiters = [], clients = [], agreements = [], searchTerm = '' }) {
  const [search, setSearch] = useState('')
  useEffect(() => { if (searchTerm) { setSearch(searchTerm); setPage(1) } }, [searchTerm])
  const [statusFilter, setStatusFilter] = useState('All')
  const [priorityFilter, setPriorityFilter] = useState('All')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [formOpen, setFormOpen] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  const [tatCutoff] = useState(() => { const date = new Date(); date.setDate(date.getDate() + 7); return date.toISOString().slice(0, 10) })

  const counts = useMemo(() => ({
    total: requirements.length,
    open: requirements.filter((item) => openStages.includes(item.status)).length,
    priority: requirements.filter((item) => openStages.includes(item.status) && item.priority === 'High').length,
    filled: requirements.filter((item) => ['Filled', 'Closed'].includes(item.status)).length,
  }), [requirements])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return requirements.filter((item) => {
      const matchesQuery = !query || [item.role, item.client, item.agreementName, item.location, item.recruiter]
        .some((value) => (value || '').toLowerCase().includes(query))
      return matchesQuery &&
      (statusFilter === 'All' || item.status === statusFilter) &&
        (priorityFilter === 'All' || item.priority === priorityFilter)
    })
  }, [requirements, search, statusFilter, priorityFilter])
  const pageSize = 25
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const tatAttention = requirements.map((item) => ({ item, deadline: requirementDeadline(item) })).filter(({ item, deadline }) => openStages.includes(item.status) && deadline && deadline <= tatCutoff).sort((a, b) => a.deadline.localeCompare(b.deadline))

  const exportRequirementsCsv = () => {
    const columns = ['recordCode','role','client','clientId','agreementId','agreementName','agreementVersion','location','openings','status','priority','recruiter','accountManager','skills','minExperience','maxExperience','salaryMin','salaryMax','billingTerms','tatDays','dueDate','description','createdAt','updatedAt']
    const quote = value => '"' + String(Array.isArray(value) ? value.join('; ') : value ?? '').replace(/"/g, '""') + '"'
    const rows = [columns, ...filtered.map(item => columns.map(column => item[column]))]
    const csv = rows.map(row => row.map(quote).join(',')).join('\n')
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url; link.download = 'RecruitOS-requirements-' + new Date().toISOString().slice(0,10) + '.csv'; link.click()
    URL.revokeObjectURL(url)
  }

  const openForm = (item = null) => {
    setEditing(item)
    setSaveError('')
    setForm(item ? { ...emptyForm, ...item } : { ...emptyForm, recordCode: nextRecordCode(requirements, 'REQ') })
    setFormOpen(true)
  }

  const saveRequirement = (event) => {
    event.preventDefault()
    setSaveError('')
    const client = clients.find((item) => String(item.id) === String(form.clientId))
    if (!client) { setSaveError('Select a client from the tenant Client CRM. Company-name matching is not used to link requirements.'); return }
    const agreement = form.agreementId ? agreements.find((item) => String(item.id) === String(form.agreementId)) : null
    const keepingExistingAgreement = Boolean(editing?.agreementId && String(editing.agreementId) === String(form.agreementId))
    if (form.agreementId && (!agreement || agreement.clientId && String(agreement.clientId) !== String(client.id) || agreement.status !== 'Active' && !keepingExistingAgreement)) {
      setSaveError('Choose an Active agreement belonging to the selected client. Existing linked requirements retain their original agreement version.')
      return
    }
    const assignedRecruiter = recruiters.find((person) => String(person.id) === String(form.recruiterId) || person.name === form.recruiter)
    const assignedAccountManager = recruiters.find((person) => String(person.id) === String(form.accountManagerId) || person.name === form.accountManager)
    const record = { ...form, createdAt: editing?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(), client: client.company, clientId: client.id, agreementId: agreement?.id || '', agreementName: agreement?.agreement || editing?.agreementName || '', billingTerms: agreement?.paymentTerms || form.billingTerms || '', openings: Math.max(1, Number(form.openings) || 1), skills: (typeof form.skills === 'string' ? form.skills : (form.skills || []).join(',')).split(',').map((skill) => skill.trim()).filter(Boolean), recruiter: assignedRecruiter?.name || form.recruiter || '', recruiterId: assignedRecruiter?.id || null, accountManager: assignedAccountManager?.name || form.accountManager || '', accountManagerId: assignedAccountManager?.id || null, minExperience: Number(form.minExperience) || 0, maxExperience: Number(form.maxExperience) || 0, salaryMin: Number(form.salaryMin) || 0, salaryMax: Number(form.salaryMax) || 0, tatDays: Number(form.tatDays) || 0 }
    if (editing) {
      setRequirements((items) => items.map((item) => item.id === editing.id ? { ...item, ...record } : item))
    } else {
      setRequirements((items) => [{ ...record, id: Date.now(), recordCode: record.recordCode || nextRecordCode(items, 'REQ') }, ...items])
    }
    setFormOpen(false)
    setEditing(null)
  }

  return (
    <section className="requirements-module">
      <div className="requirements-summary">
        {[
          ['Total requirements', counts.total, 'Across all client accounts', 'blue'],
          ['Active openings', counts.open, 'Currently accepting candidates', 'green'],
          ['High priority', counts.priority, 'Active roles to focus on', 'orange'],
          ['Filled roles', counts.filled, 'Successfully closed', 'purple'],
        ].map(([label, value, detail, tone]) => (
          <div className="requirement-stat panel" key={label}>
            <div className="requirement-stat-top"><span>{label}</span><i className={'requirement-dot ' + tone} /></div>
            <strong>{value}</strong><small>{detail}</small>
          </div>
        ))}
      </div>

      {tatAttention.length > 0 && <section className="panel crm-follow-up-alerts"><div className="panel-heading"><div><h3>Requirement TAT follow-up</h3><p>Open roles that have passed or are approaching their target closure date.</p></div><strong>{tatAttention.length}</strong></div><div className="crm-follow-up-list">{tatAttention.slice(0, 6).map(({ item, deadline }) => <article key={item.id}><div><strong>{item.recordCode || item.role} · {item.role}</strong><small>{item.client || 'Client not set'} · {item.recruiter || 'Unassigned recruiter'}</small></div><span>{deadline < today ? 'Overdue' : deadline === today ? 'Due today' : 'Due soon'} · {deadline}</span><button className="text-button" onClick={() => openForm(item)}>Update</button></article>)}</div></section>}

      <section className="panel requirements-workspace">
        <div className="requirements-heading">
          <div><h2>Open positions</h2><p>Track client hiring needs, priorities and progress.</p></div>
          <div className="requirements-actions"><button className="secondary-button" onClick={exportRequirementsCsv}>↓ Export CSV</button><button className="primary-button" onClick={() => openForm()}>＋ Add requirement</button></div>
        </div>
        <div className="requirements-filters">
          <label className="requirement-search"><span>⌕</span><input value={search} onChange={(event) => { setPage(1); setSearch(event.target.value) }} placeholder="Search role, client or recruiter" /></label>
              <select aria-label="Filter by status" value={statusFilter} onChange={(event) => { setPage(1); setStatusFilter(event.target.value) }}>
            <option>All</option><option>Active</option><option>In Progress</option><option>Candidates Submitted</option><option>Interview</option><option>Offer</option><option>On Hold</option><option>Filled</option><option>Closed</option><option>Cancelled</option>
          </select>
          <select aria-label="Filter by priority" value={priorityFilter} onChange={(event) => { setPage(1); setPriorityFilter(event.target.value) }}>
            <option>All</option><option>High</option><option>Medium</option><option>Low</option>
          </select>
        </div>

        {filtered.length ? (
          <div className="table-wrap">
            <table className="requirements-table">
              <thead><tr><th>POSITION</th><th>CLIENT</th><th>LOCATION</th><th>OPENINGS</th><th>PRIORITY</th><th>RECRUITER</th><th>SUBMISSIONS</th><th>STATUS</th><th /></tr></thead>
              <tbody>
                {pageRows.map((item) => (
                  <tr key={item.id || item.role}>
                    <td><strong>{item.role}</strong><small>{item.recordCode}{item.dueDate ? ` · Target ${item.dueDate}` : ''}</small></td>
                    <td>{item.client}<small>{item.agreementName ? `${item.agreementName} · v${item.agreementVersion || 1}` : 'Manual terms'}</small></td><td>{item.location}</td><td>{item.openings}</td>
                    <td><span className={'requirement-priority priority-' + (item.priority || 'Medium').toLowerCase()}>{item.priority || 'Medium'}</span></td>
                    <td>{item.recruiter || 'Unassigned'}</td><td><details className="requirement-submissions"><summary>{candidates.flatMap((person) => person.submissions || []).filter((submission) => String(submission.requirementId) === String(item.id)).length} candidates</summary><div>{candidates.flatMap((person) => (person.submissions || []).filter((submission) => String(submission.requirementId) === String(item.id)).map((submission) => ({ person, submission }))).map(({ person, submission }) => <span key={submission.id}>{person.name} · {person.recordCode || ''} · {submission.stage}</span>)}{!candidates.flatMap((person) => person.submissions || []).some((submission) => String(submission.requirementId) === String(item.id)) && <small>No candidates submitted</small>}</div></details></td>
                    <td><span className={'status ' + (item.status === 'Active' ? 'status-active' : item.status === 'Filled' ? 'status-filled' : 'status-hold')}>{item.status}</span></td>
                    <td><button className="text-button" onClick={() => openForm(item)}>Edit</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length > pageSize && <div className="workspace-pagination"><span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length}</span><div><button className="secondary-button" disabled={currentPage === 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="secondary-button" disabled={currentPage === pageCount} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>}
          </div>
        ) : <div className="crm-empty"><strong>No requirements found</strong><span>Try a different search or filter.</span></div>}
      </section>

      {formOpen && (
        <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormOpen(false) }}>
          <section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="requirement-form-title">
            <div className="requirements-heading">
              <div><h2 id="requirement-form-title">{editing ? 'Edit requirement' : 'Add requirement'}</h2><p>Capture the role details and hiring priority.</p></div>
              <button className="crm-row-action" aria-label="Close" onClick={() => setFormOpen(false)}>×</button>
            </div>
            <form onSubmit={saveRequirement}>
              <div className="crm-form-grid">{saveError && <div className="document-error" role="alert">{saveError}</div>}
                <label>Requirement ID<input readOnly value={form.recordCode || editing?.recordCode || ''} /></label>
                <label>Position title<input required value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })} placeholder="e.g. Senior Recruiter" /></label>
                <label>Client<select required value={form.clientId || ''} disabled={Boolean(editing?.agreementId)} onChange={(event) => { const client = clients.find((item) => String(item.id) === event.target.value); setForm({ ...form, clientId: client?.id || '', client: client?.company || '', agreementId: editing?.agreementId || '' }) }}><option value="">Select client</option>{clients.filter((client) => client.status === 'Active' || String(client.id) === String(form.clientId)).map((client) => <option key={client.id} value={client.id}>{client.company} · {client.recordCode || 'Client'}</option>)}</select></label>
                <label>Client agreement<select value={form.agreementId || ''} disabled={Boolean(editing?.agreementId)} onChange={(event) => { const agreement = agreements.find((item) => String(item.id) === event.target.value); setForm({ ...form, agreementId: agreement?.id || '', agreementName: agreement?.agreement || '', billingTerms: agreement?.paymentTerms || form.billingTerms || '' }) }}><option value="">No agreement / manual terms</option>{agreements.filter((agreement) => String(agreement.clientId) === String(form.clientId) && (agreement.status === 'Active' || String(agreement.id) === String(form.agreementId))).map((agreement) => <option key={agreement.id} value={agreement.id}>{agreement.recordCode || agreement.agreement} · {agreement.status} · v{agreement.versions?.at?.(-1)?.version || agreement.currentVersion || 1}</option>)}</select></label>
                <label>Location<input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} placeholder="City or remote" /></label>
                <label>Openings<input required type="number" min="1" value={form.openings} onChange={(event) => setForm({ ...form, openings: event.target.value })} /></label>
                <label>Minimum experience (years)<input type="number" min="0" value={form.minExperience || ''} onChange={(event) => setForm({ ...form, minExperience: event.target.value })} /></label>
                <label>Maximum experience (years)<input type="number" min="0" value={form.maxExperience || ''} onChange={(event) => setForm({ ...form, maxExperience: event.target.value })} /></label>
                <label>Salary budget from (₹)<input type="number" min="0" value={form.salaryMin || ''} onChange={(event) => setForm({ ...form, salaryMin: event.target.value })} /></label>
                <label>Salary budget to (₹)<input type="number" min="0" value={form.salaryMax || ''} onChange={(event) => setForm({ ...form, salaryMax: event.target.value })} /></label>
                <label>Priority<select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}><option>High</option><option>Medium</option><option>Low</option></select></label>
                <label>Status<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option>Active</option><option>In Progress</option><option>Candidates Submitted</option><option>Interview</option><option>Offer</option><option>On Hold</option><option>Filled</option><option>Closed</option><option>Cancelled</option></select></label>
                <label>Assigned recruiter<select value={form.recruiterId || recruiters.find((person) => person.name === form.recruiter)?.id || ''} onChange={(event) => { const recruiter = recruiters.find((person) => String(person.id) === event.target.value); setForm({ ...form, recruiterId: recruiter?.id || '', recruiter: recruiter?.name || '' }) }}><option value="">Unassigned</option>{recruiters.filter((person) => person.status === 'Active' || String(person.id) === String(form.recruiterId)).map((person) => <option key={person.id} value={person.id}>{person.name} · {person.specialty || 'Recruiter'}</option>)}</select></label>
                <label>Account manager<select value={form.accountManagerId || recruiters.find((person) => person.name === form.accountManager)?.id || ''} onChange={(event) => { const person = recruiters.find((item) => String(item.id) === event.target.value); setForm({ ...form, accountManagerId: person?.id || '', accountManager: person?.name || '' }) }}><option value="">Unassigned</option>{recruiters.filter((person) => person.status === 'Active' || String(person.id) === String(form.accountManagerId)).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
                <label>TAT (calendar days)<input type="number" min="0" value={form.tatDays || ''} onChange={(event) => setForm({ ...form, tatDays: event.target.value })} /></label>
                <label>Target date<input type="date" value={form.dueDate || ''} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} /></label>
                <label className="form-wide">Required skills (comma separated)<input value={Array.isArray(form.skills) ? form.skills.join(', ') : form.skills} onChange={(event) => setForm({ ...form, skills: event.target.value })} placeholder="Required skills" /></label>
                <label className="form-wide">Job description<textarea rows="3" value={form.description || ''} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Responsibilities and role details" /></label>
                <label className="form-wide">Billing terms<input value={form.billingTerms || ''} onChange={(event) => setForm({ ...form, billingTerms: event.target.value })} placeholder="Contingency percentage, fixed fee, or monthly terms" /></label>
                <label className="form-wide" style={{ display: 'flex', alignItems: 'center', gap: 10 }}><input type="checkbox" checked={Boolean(form.vendorShared)} onChange={(event) => setForm({ ...form, vendorShared: event.target.checked })} /> Share this requirement with empanelled vendors in their restricted portal</label>
              </div>
              <div className="crm-form-actions"><button type="button" className="secondary-button" onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" className="primary-button">{editing ? 'Save changes' : 'Save requirement'}</button></div>
            </form>
          </section>
        </div>
      )}
    </section>
  )
}

export default Requirements
