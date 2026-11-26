import { useState } from 'react'

const timestampNow = () => Date.now()
const currentYear = () => new Date().getFullYear()
const formatCurrency = (value, currency = 'INR') => {
  const code = String(currency || 'INR').trim().toUpperCase()
  const amount = Number(value) || 0
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: /^[A-Z]{3}$/.test(code) ? code : 'INR' }).format(amount)
  } catch {
    return `${code || 'INR'} ${amount.toLocaleString('en-IN')}`
  }
}

export default function RecruiterIncentives({ owner, placements, setWorkspaceData, user }) {
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const records = owner.incentives || []
  const joinedPlacements = placements.filter((placement) => placement.status === 'Joined' && (placement.recruiterId ? String(placement.recruiterId) === String(owner.id) : placement.recruiter === owner.name))
  const canEdit = user?.permissions?.canEdit !== false

  const save = (event) => {
    event.preventDefault()
    const placement = joinedPlacements.find((item) => String(item.id) === String(form.placementId))
    if (!placement) return
    const cap = Number(owner.incentivePerPlacement) || 0
    const currency = String(placement.currency || 'INR').toUpperCase()
    const paidOrPending = records.filter((item) => String(item.placementId) === String(placement.id) && String(item.currency || currency).toUpperCase() === currency).reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
    const amount = Number(form.amount) || 0
    if (cap > 0 && paidOrPending + amount > cap + 0.005) {
      setError(`Incentives for this placement cannot exceed the configured ${formatCurrency(cap, currency)} per-placement rate.`)
      return
    }
    const uniqueId = timestampNow()
    const number = `INC-${currentYear()}-${String(uniqueId).slice(-6)}`
    const record = { id: `INC-${uniqueId}`, number, placementId: placement.id, candidateId: placement.candidateId || null, candidate: placement.candidate, role: placement.role, client: placement.client, amount, currency, dueDate: form.dueDate, note: form.note.trim(), status: 'Draft' }
    setWorkspaceData((data) => ({ ...data, Recruiters: (data.Recruiters || []).map((item) => item.id === owner.id ? { ...item, incentives: [...(item.incentives || []), record] } : item) }))
    setForm(null)
    setError('')
  }

  const transition = (record, status) => {
    setWorkspaceData((data) => ({ ...data, Recruiters: (data.Recruiters || []).map((item) => item.id === owner.id ? { ...item, incentives: (item.incentives || []).map((entry) => entry.id === record.id ? { ...entry, status } : entry) } : item) }))
  }

  return <section className="recruiter-incentives"><div className="related-subheading"><div><strong>Recruiter incentives</strong><span>Track approved incentive payments against joined placements. Configured rate: {(Number(owner.incentivePerPlacement) || 0).toLocaleString('en-IN')} in the linked placement currency.</span></div>{canEdit && <button className="secondary-button" onClick={() => { setError(''); setForm({ placementId: '', amount: '', dueDate: '', note: '' }) }}>＋ Record incentive</button>}</div>
    {records.length ? <div className="table-wrap related-table-wrap"><table className="related-record-table"><thead><tr><th>REFERENCE</th><th>PLACEMENT</th><th>AMOUNT</th><th>DUE</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{records.map((record) => <tr key={record.id}><td>{record.number}</td><td>{record.candidate} · {record.role}</td><td>{formatCurrency(record.amount, record.currency || 'INR')}</td><td>{record.dueDate || '—'}</td><td>{record.status}{record.paidAt && <small>{new Date(record.paidAt).toLocaleDateString('en-IN')}</small>}</td><td><div className="register-row-actions">{canEdit && record.status === 'Draft' && <button className="text-button" onClick={() => transition(record, 'Pending Approval')}>Request approval</button>}{canEdit && record.status === 'Pending Approval' && <button className="text-button" onClick={() => transition(record, 'Approved')}>Approve</button>}{canEdit && record.status === 'Approved' && <button className="text-button" onClick={() => transition(record, 'Paid')}>Mark paid</button>}<details className="agreement-history"><summary>History · {record.history?.length || 0}</summary><div>{(record.history || []).map((entry, index) => <small key={index}>{entry.status} · {new Date(entry.at).toLocaleString('en-IN')} · {entry.by || 'Workspace user'}</small>)}</div></details></div></td></tr>)}</tbody></table></div> : <div className="related-empty">No incentives recorded for this recruiter.</div>}
    {form && <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setForm(null) }}><section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="recruiter-incentive-title"><div className="related-subheading"><div><strong id="recruiter-incentive-title">Record recruiter incentive</strong><span>Select a joined placement; the configured rate is prefilled.</span></div><button className="crm-row-action" onClick={() => setForm(null)}>×</button></div><form onSubmit={save}><div className="crm-form-grid">{error && <p className="document-error form-wide" role="alert">{error}</p>}<label className="form-wide">Joined placement<select required value={form.placementId} onChange={(event) => setForm({ ...form, placementId: event.target.value, amount: String(Number(owner.incentivePerPlacement) || '') })}><option value="">Select joined placement</option>{joinedPlacements.map((placement) => <option key={placement.id} value={placement.id}>{placement.candidate} · {placement.role} · {placement.client}</option>)}</select></label><label>Incentive amount ({String(joinedPlacements.find((item) => String(item.id) === String(form.placementId))?.currency || 'INR').toUpperCase()})<input required type="number" min="0.01" step="0.01" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} /></label><label>Payment due date<input type="date" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} /></label><label className="form-wide">Note<input value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} /></label></div><div className="crm-form-actions"><button type="button" className="secondary-button" onClick={() => setForm(null)}>Cancel</button><button className="primary-button">Save draft incentive</button></div></form></section></div>}
  </section>
}
