import { useEffect, useState } from 'react'

const planOptions = ['free', 'starter', 'growth', 'professional']

export default function PlatformAdmin() {
  const [tenants, setTenants] = useState([])
  const [plans, setPlans] = useState([])
  const [payments, setPayments] = useState([])
  const [paymentEvents, setPaymentEvents] = useState([])
  const [paymentStatus, setPaymentStatus] = useState('all')
  const [eventOutcome, setEventOutcome] = useState('all')
  const [paymentLoading, setPaymentLoading] = useState(false)
  const [reconcilingId, setReconcilingId] = useState('')
  const [ownerInviteEmails, setOwnerInviteEmails] = useState({})
  const [ownerInviteBusy, setOwnerInviteBusy] = useState('')
  const [ownerInviteNotice, setOwnerInviteNotice] = useState('')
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
  useEffect(() => { loadPayments() }, [paymentStatus, eventOutcome])

  async function loadPayments() {
    setPaymentLoading(true)
    try {
      const [paymentsResponse, eventsResponse] = await Promise.all([
        fetch('/api/platform/payments?status=' + encodeURIComponent(paymentStatus), { credentials: 'same-origin' }),
        fetch('/api/platform/payment-events?outcome=' + encodeURIComponent(eventOutcome), { credentials: 'same-origin' }),
      ])
      const paymentPayload = await paymentsResponse.json().catch(() => ({}))
      const eventPayload = await eventsResponse.json().catch(() => ({}))
      if (!paymentsResponse.ok) throw new Error(paymentPayload.error || 'Payments could not be loaded.')
      if (!eventsResponse.ok) throw new Error(eventPayload.error || 'Webhook events could not be loaded.')
      setPayments(paymentPayload.payments || [])
      setPaymentEvents(eventPayload.events || [])
      setError('')
    } catch (e) { setError(e.message || 'Payment monitoring is unavailable.') }
    finally { setPaymentLoading(false) }
  }

  async function reconcilePayment(payment) {
    setReconcilingId(payment.id); setError(''); setNotice('')
    try {
      const response = await fetch('/api/platform/payments/' + payment.id + '/reconcile', { method: 'POST', credentials: 'same-origin' })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Payment reconciliation failed.')
      setNotice(payload.reconciled ? 'Payment reconciled against Cashfree for order ' + payment.order_id + '.' : 'No reconciliation action: ' + (payload.reason || 'payment not confirmed') + '.')
      await loadPayments()
    } catch (e) { setError(e.message || 'Payment reconciliation failed.') }
    finally { setReconcilingId('') }
  }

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

  async function inviteTenantOwner(tenant) {
    const email = String(ownerInviteEmails[tenant.id] || '').trim()
    if (!email) return
    setOwnerInviteBusy(tenant.id); setError(''); setOwnerInviteNotice('')
    try {
      const response = await fetch('/api/platform/tenants/' + tenant.id + '/invite-owner', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Owner invitation could not be created.')
      setOwnerInviteEmails(previous => ({ ...previous, [tenant.id]: '' }))
      setOwnerInviteNotice(payload.delivery === 'email' ? 'Owner invitation email sent to ' + email + '.' : 'Owner invitation token for ' + email + ': ' + payload.token)
      await load()
    } catch (e) { setError(e.message || 'Owner invitation failed.') }
    finally { setOwnerInviteBusy('') }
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
    {ownerInviteNotice && <p role="status" style={{color:'#067647',overflowWrap:'anywhere'}}>{ownerInviteNotice}</p>}
    <form onSubmit={createTenant} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12, margin: '18px 0 28px' }}>
      <label>Agency / company name<input required maxLength={200} value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Acme Recruitment" /></label>
      <label>Tenant slug<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={80} value={form.slug} onChange={e=>setForm({...form,slug:e.target.value})} placeholder="acme-recruitment" /></label>
      <label>Billing email<input type="email" value={form.billingEmail} onChange={e=>setForm({...form,billingEmail:e.target.value})} placeholder="billing@agency.com" /></label>
      <label>Plan<select value={form.planCode} onChange={e=>setForm({...form,planCode:e.target.value})}>{(plans.length?plans:planOptions.map(code=>({code,name:code}))).map(p=><option key={p.code} value={p.code}>{p.name} ({p.code})</option>)}</select></label>
      <button className="primary-button" type="submit" disabled={busy||loading}>Create tenant (pending)</button>
    </form>
    <div className="table-wrap"><table><thead><tr><th>Tenant</th><th>Slug</th><th>Plan</th><th>Status</th><th>Billing</th><th>Created</th><th>Owner onboarding</th></tr></thead><tbody>
      {tenants.map(t=><tr key={t.id}><td><strong>{t.name}</strong><small style={{display:'block',opacity:.65}}>{t.id}</small></td><td>{t.slug}</td><td><select value={t.plan_code} disabled={busy} onChange={e=>changeTenant(t,{planCode:e.target.value})}>{(plans.length?plans:planOptions.map(code=>({code,name:code}))).map(p=><option key={p.code} value={p.code}>{p.name}</option>)}</select></td><td><select value={t.status} disabled={busy} onChange={e=>changeTenant(t,{status:e.target.value})}><option value="pending">Pending</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="closed">Closed</option></select></td><td>{t.billing_email||'—'}</td><td>{new Date(t.created_at).toLocaleDateString('en-IN')}</td><td>{['pending','provisioning'].includes(t.status)?<div style={{display:'flex',gap:6,flexWrap:'wrap'}}><input type="email" value={ownerInviteEmails[t.id]||''} onChange={e=>setOwnerInviteEmails(previous=>({...previous,[t.id]:e.target.value}))} placeholder="owner email"/><button className="secondary-button" disabled={ownerInviteBusy===t.id||!ownerInviteEmails[t.id]} onClick={()=>inviteTenantOwner(t)}>{ownerInviteBusy===t.id?'Sending…':'Invite owner'}</button></div>:'Owner onboarded'}</td></tr>)}
      {!loading&&!tenants.length&&<tr><td colSpan="7">No tenants registered yet.</td></tr>}
    </tbody></table></div>
    {loading&&<p>Loading platform registry…</p>}
    <section style={{marginTop:32}}>
      <div className="panel-heading"><div><h3>Subscription Payments</h3><p>Monitor tenant payments and reconcile missed Cashfree webhook events.</p></div><button className="secondary-button" onClick={loadPayments} disabled={paymentLoading}>Refresh payments</button></div>
      <div style={{display:'flex',gap:10,flexWrap:'wrap',margin:'12px 0'}}>
        <label>Payment status<select value={paymentStatus} onChange={e=>setPaymentStatus(e.target.value)}><option value="all">All</option><option value="pending">Pending</option><option value="success">Success</option><option value="failed">Failed</option><option value="expired">Expired</option></select></label>
        <label>Webhook outcome<select value={eventOutcome} onChange={e=>setEventOutcome(e.target.value)}><option value="all">All</option><option value="received">Received</option><option value="processed">Processed</option><option value="duplicate_payment">Duplicate payment</option><option value="unmatched">Unmatched</option><option value="rejected">Rejected</option><option value="failed">Failed</option></select></label>
      </div>
      <div className="table-wrap"><table><thead><tr><th>Tenant</th><th>Plan</th><th>Amount</th><th>Status</th><th>Order</th><th>Created</th><th>Action</th></tr></thead><tbody>
        {payments.map(p=><tr key={p.id}><td>{p.tenant?.name||p.tenant_id}</td><td>{p.plan_code} / {p.billing_interval}</td><td>{p.currency} {Number(p.amount_inr).toLocaleString('en-IN')}</td><td>{p.status}{p.provider_payment_status?' · '+p.provider_payment_status:''}</td><td><code>{p.order_id}</code></td><td>{new Date(p.created_at).toLocaleString('en-IN')}</td><td>{p.status==='pending'?<button className="secondary-button" disabled={busy||reconcilingId===p.id} onClick={()=>reconcilePayment(p)}>{reconcilingId===p.id?'Checking…':'Reconcile'}</button>:'—'}</td></tr>)}
        {!paymentLoading&&!payments.length&&<tr><td colSpan="7">No payment records found.</td></tr>}
      </tbody></table></div>
      <h4 style={{marginTop:24}}>Cashfree Webhook Events</h4>
      <div className="table-wrap"><table><thead><tr><th>Event</th><th>Order</th><th>Outcome</th><th>Received</th><th>Details</th></tr></thead><tbody>
        {paymentEvents.map(e=><tr key={e.event_key}><td>{e.event_type}</td><td>{e.order_id||'—'}</td><td>{e.outcome}</td><td>{new Date(e.received_at).toLocaleString('en-IN')}</td><td><code>{JSON.stringify(e.details||{})}</code></td></tr>)}
        {!paymentLoading&&!paymentEvents.length&&<tr><td colSpan="5">No webhook events found.</td></tr>}
      </tbody></table></div>
      {paymentLoading&&<p>Loading payment monitoring…</p>}
    </section>
  </section>
}
