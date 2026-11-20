import { useEffect, useState } from 'react'

const planOptions = ['free', 'starter', 'growth', 'professional']

export default function PlatformAdmin() {
  const [tenants, setTenants] = useState([])
  const [plans, setPlans] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState({ name: '', slug: '', billingEmail: '', planCode: 'free' })

  async function load() {
    setLoading(true); setError('')
    try {
      const [tenantResponse, planResponse] = await Promise.all([
        fetch('/api/platform/tenants', { credentials: 'same-origin' }),
        fetch('/api/platform/plans', { credentials: 'same-origin' }),
      ])
      const tenantPayload = await tenantResponse.json()
      const planPayload = await planResponse.json()
      if (!tenantResponse.ok) throw new Error(tenantPayload.error || 'Could not load tenants.')
      if (!planResponse.ok) throw new Error(planPayload.error || 'Could not load plans.')
      setTenants(tenantPayload.tenants || [])
      setPlans(planPayload.plans || [])
    } catch (e) { setError(e.message || 'Platform registry is unavailable.') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  async function createTenant(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      const response = await fetch('/api/platform/tenants', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || 'Tenant could not be created.')
      setNotice(`Tenant created: ${payload.tenant.name}. Status is pending until owner onboarding is completed.`)
      setForm({ name: '', slug: '', billingEmail: '', planCode: 'free' })
      await load()
    } catch (e) { setError(e.message || 'Tenant could not be created.') }
    finally { setBusy(false) }
  }

  async function changeTenant(tenant, patch) {
    setBusy(true); setError('')
    try {
      const response = await fetch(`/api/platform/tenants/${tenant.id}`, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || 'Tenant update failed.')
      await load()
    } catch (e) { setError(e.message || 'Tenant update failed.') }
    finally { setBusy(false) }
  }

  return <section className="panel" style={{ padding: 24 }}>
    <div className="panel-heading"><div><h3>Platform Admin — Tenant Registry</h3><p>RecruitOS SaaS tenants. This registry does not yet provision agency logins or migrate workspace data.</p></div><button className="secondary-button" onClick={load} disabled={loading}>Refresh</button></div>
    {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
    {notice && <p role="status" style={{ color: '#067647' }}>{notice}</p>}
    <form onSubmit={createTenant} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12, margin: '18px 0 28px' }}>
      <label>Agency / company name<input required maxLength={200} value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Acme Recruitment" /></label>
      <label>Tenant slug<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={80} value={form.slug} onChange={e=>setForm({...form,slug:e.target.value})} placeholder="acme-recruitment" /></label>
      <label>Billing email<input type="email" value={form.billingEmail} onChange={e=>setForm({...form,billingEmail:e.target.value})} placeholder="billing@agency.com" /></label>
      <label>Plan<select value={form.planCode} onChange={e=>setForm({...form,planCode:e.target.value})}>{(plans.length?plans:planOptions.map(code=>({code,name:code}))).map(p=><option key={p.code} value={p.code}>{p.name} ({p.code})</option>)}</select></label>
      <button className="primary-button" type="submit" disabled={busy||loading}>Create tenant (pending)</button>
    </form>
    <div className="table-wrap"><table><thead><tr><th>Tenant</th><th>Slug</th><th>Plan</th><th>Status</th><th>Billing</th><th>Created</th></tr></thead><tbody>
      {tenants.map(t=><tr key={t.id}><td><strong>{t.name}</strong><small style={{display:'block',opacity:.65}}>{t.id}</small></td><td>{t.slug}</td><td><select value={t.plan_code} disabled={busy} onChange={e=>changeTenant(t,{planCode:e.target.value})}>{(plans.length?plans:planOptions.map(code=>({code,name:code}))).map(p=><option key={p.code} value={p.code}>{p.name}</option>)}</select></td><td><select value={t.status} disabled={busy} onChange={e=>changeTenant(t,{status:e.target.value})}><option value="pending">Pending</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="closed">Closed</option></select></td><td>{t.billing_email||'—'}</td><td>{new Date(t.created_at).toLocaleDateString('en-IN')}</td></tr>)}
      {!loading&&!tenants.length&&<tr><td colSpan="6">No tenants registered yet.</td></tr>}
    </tbody></table></div>
    {loading&&<p>Loading platform registry…</p>}
  </section>
}
