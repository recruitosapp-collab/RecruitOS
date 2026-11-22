import { useEffect, useState } from 'react'

const planOptions = ['free', 'starter', 'growth', 'professional']

export default function PlatformAdmin() {
  const [tenants, setTenants] = useState([])
  const [usageSummary, setUsageSummary] = useState(null)
  const [platformAuditEvents, setPlatformAuditEvents] = useState([])
  const [auditTenantFilter, setAuditTenantFilter] = useState('')
  const [auditActionFilter, setAuditActionFilter] = useState('')
  const [plans, setPlans] = useState([])
  const [changeRequests, setChangeRequests] = useState([])
  const [requestStatus, setRequestStatus] = useState('pending')
  const [requestBusyId, setRequestBusyId] = useState('')
  const [requestNotes, setRequestNotes] = useState({})
  const [planEditor, setPlanEditor] = useState(null)
  const [planSaving, setPlanSaving] = useState(false)
  const [planError, setPlanError] = useState('')
  const [planNotice, setPlanNotice] = useState('')
  const [payments, setPayments] = useState([])
  const [paymentEvents, setPaymentEvents] = useState([])
  const [paymentStatus, setPaymentStatus] = useState('all')
  const [eventOutcome, setEventOutcome] = useState('all')
  const [paymentLoading, setPaymentLoading] = useState(false)
  const [reconcilingId, setReconcilingId] = useState('')
  const [ownerInviteEmails, setOwnerInviteEmails] = useState({})
  const [ownerInviteBusy, setOwnerInviteBusy] = useState('')
  const [ownerInviteNotice, setOwnerInviteNotice] = useState('')
  const [creditTopupValues, setCreditTopupValues] = useState({})
  const [creditTopupBusy, setCreditTopupBusy] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState({ name: '', slug: '', billingEmail: '', planCode: 'free' })

  async function load() {
    setLoading(true); setError('')
    try {
      const [tenantResponse, planResponse, usageResponse] = await Promise.all([
        fetch('/api/platform/tenants', { credentials: 'same-origin' }),
        fetch('/api/platform/plans?includeInactive=true', { credentials: 'same-origin' }),
        fetch('/api/platform/usage', { credentials: 'same-origin' }),
      ])
      const tenantPayload = await tenantResponse.json()
      const planPayload = await planResponse.json()
      const usagePayload = await usageResponse.json().catch(() => ({}))
      if (!tenantResponse.ok) throw new Error(tenantPayload.error || 'Could not load tenants.')
      if (!planResponse.ok) throw new Error(planPayload.error || 'Could not load plans.')
      setTenants(tenantPayload.tenants || [])
      setPlans(planPayload.plans || [])
      if (usageResponse.ok) setUsageSummary(usagePayload.summary || null)
    } catch (e) { setError(e.message || 'Platform registry is unavailable.') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])
  useEffect(() => { loadPayments() }, [paymentStatus, eventOutcome])

  const exportPlatformAuditCsv = () => {
    const columns = ['id','created_at','actor_email','action','target_tenant_id','details']
    const quote = value => '"' + String(value ?? '').replace(/^[=+\-@]/, "'const quote = value => '"' + String(value ?? '').replace(/^[=+\-@]/, "'  async function loadPlatformAudit() {").replace(/"/g, '""') + '"'").replace(/"/g, '""') + '"'
    const rows = [columns, ...platformAuditEvents.map(event => columns.map(column => column === 'details' ? JSON.stringify(event.details || {}) : event[column]))]
    const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(row => row.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url; link.download = 'RecruitOS-platform-audit-' + new Date().toISOString().slice(0,10) + '.csv'; link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function loadPlatformAudit() {
    try {
      const query = new URLSearchParams()
      if (auditTenantFilter.trim()) query.set('tenantId', auditTenantFilter.trim())
      if (auditActionFilter.trim()) query.set('action', auditActionFilter.trim())
      const response = await fetch('/api/platform/audit?' + query.toString(), { credentials: 'same-origin' })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Platform audit events unavailable.')
      setPlatformAuditEvents(result.events || [])
    } catch (e) { setError(e.message || 'Platform audit events unavailable.') }
  }
  useEffect(() => { loadPlatformAudit() }, [auditTenantFilter, auditActionFilter])

  async function loadChangeRequests() {
    try {
      const response = await fetch('/api/platform/subscription-change-requests?status=' + encodeURIComponent(requestStatus), { credentials: 'same-origin' })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Subscription requests could not be loaded.')
      setChangeRequests(result.requests || [])
    } catch (e) { setError(e.message || 'Subscription requests unavailable.') }
  }
  async function reviewChangeRequest(request, status) {
    setRequestBusyId(request.id); setError(''); setNotice('')
    try {
      const response = await fetch('/api/platform/subscription-change-requests/' + request.id, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, adminNotes: requestNotes[request.id] || '' }) })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Request review failed.')
      setNotice(result.message || 'Request reviewed.')
      await loadChangeRequests()
    } catch (e) { setError(e.message || 'Request review failed.') }
    finally { setRequestBusyId('') }
  }
  useEffect(() => { loadChangeRequests() }, [requestStatus])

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

  const emptyPlan = () => ({ code: '', name: '', active: true, seatLimit: '', storageLimitMB: '', activeJobLimit: '', candidateLimit: '', monthlyAiCredits: 0, monthlyPriceInr: '', annualPriceInr: '', featuresText: '{\n  "agency_os": true,\n  "ai_suite": false\n}' })
  const editPlan = (plan) => setPlanEditor({ code: plan.code, name: plan.name, active: plan.active, seatLimit: plan.seat_limit ?? '', storageLimitMB: plan.storage_limit_bytes == null ? '' : Math.round(plan.storage_limit_bytes/1048576), activeJobLimit: plan.active_job_limit ?? '', candidateLimit: plan.candidate_limit ?? '', monthlyAiCredits: plan.monthly_ai_credits ?? 0, monthlyPriceInr: plan.monthly_price_inr ?? '', annualPriceInr: plan.annual_price_inr ?? '', featuresText: JSON.stringify(plan.features || {}, null, 2) })
  const savePlan = async (event) => {
    event.preventDefault(); setPlanSaving(true); setPlanError(''); setPlanNotice('')
    try {
      let features
      try { features = JSON.parse(planEditor.featuresText) } catch { throw new Error('Features must be valid JSON.') }
      if (!features || typeof features !== 'object' || Array.isArray(features) || Object.values(features).some(value => typeof value !== 'boolean')) throw new Error('Feature values must be true/false flags in a JSON object.')
      const payload = { code: planEditor.code, name: planEditor.name, active: Boolean(planEditor.active), seatLimit: planEditor.seatLimit === '' ? null : Number(planEditor.seatLimit), storageLimitBytes: planEditor.storageLimitMB === '' ? null : Number(planEditor.storageLimitMB)*1048576, activeJobLimit: planEditor.activeJobLimit === '' ? null : Number(planEditor.activeJobLimit), candidateLimit: planEditor.candidateLimit === '' ? null : Number(planEditor.candidateLimit), monthlyAiCredits: Number(planEditor.monthlyAiCredits), monthlyPriceInr: planEditor.monthlyPriceInr === '' ? null : Number(planEditor.monthlyPriceInr), annualPriceInr: planEditor.annualPriceInr === '' ? null : Number(planEditor.annualPriceInr), features }
      const editing = plans.some(plan => plan.code === planEditor.code)
      const response = await fetch(editing ? '/api/platform/plans/' + encodeURIComponent(planEditor.code) : '/api/platform/plans', { method: editing ? 'PATCH' : 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Plan could not be saved.')
      setPlanNotice(editing ? 'Plan updated.' : 'Plan created.')
      setPlanEditor(null)
      await load()
    } catch (e) { setPlanError(e.message || 'Plan could not be saved.') }
    finally { setPlanSaving(false) }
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

  async function topupTenantCredits(tenant) {
    const credits = Number(creditTopupValues[tenant.id])
    if (!Number.isInteger(credits) || credits < 1 || credits > 1000000) return
    setCreditTopupBusy(tenant.id); setError(''); setNotice('')
    try {
      const response = await fetch('/api/platform/tenants/' + tenant.id + '/credits', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credits, reason: 'Platform Admin top-up from tenant registry' }) })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'AI credit top-up failed.')
      setNotice(credits.toLocaleString('en-IN') + ' AI credits added to ' + tenant.name + '.')
      setCreditTopupValues(previous => ({ ...previous, [tenant.id]: '' }))
      await load()
    } catch (e) { setError(e.message || 'AI credit top-up failed.') }
    finally { setCreditTopupBusy('') }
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
      setOwnerInviteNotice(payload.delivery === 'email' ? 'Owner invitation email sent to ' + email + '.' : 'Owner invitation token for ' + email + ': ' + payload.token + ' · Accept link: ' + window.location.origin + '/invite/accept?token=' + encodeURIComponent(payload.token))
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
    {usageSummary && <section style={{marginTop:20}}><div className="workspace-module-heading"><div><h3>Platform Overview</h3><p>Current tenant, subscription, team and AI usage.</p></div></div><div className="workspace-module-summary">
      <div className="workspace-module-stat panel"><span>Tenants</span><strong>{usageSummary.tenants?.total||0}</strong><small>{usageSummary.tenants?.active||0} active · {usageSummary.tenants?.pending||0} pending</small></div>
      <div className="workspace-module-stat panel"><span>Subscriptions</span><strong>{usageSummary.subscriptions?.active||0}</strong><small>{usageSummary.subscriptions?.trial||0} trials · {usageSummary.subscriptions?.past_due||0} past due</small></div>
      <div className="workspace-module-stat panel"><span>Team members</span><strong>{usageSummary.team?.active_members||0}</strong><small>{usageSummary.team?.pending_invitations||0} pending invitations</small></div>
      <div className="workspace-module-stat panel"><span>AI credits used</span><strong>{(usageSummary.ai?.credits_used_this_month||0).toLocaleString('en-IN')}</strong><small>{(usageSummary.ai?.credits_topups_this_month||0).toLocaleString('en-IN')} top-ups this month</small></div>
    </div></section>}
    <form onSubmit={createTenant} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12, margin: '18px 0 28px' }}>
      <label>Agency / company name<input required maxLength={200} value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Acme Recruitment" /></label>
      <label>Tenant slug<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={80} value={form.slug} onChange={e=>setForm({...form,slug:e.target.value})} placeholder="acme-recruitment" /></label>
      <label>Billing email<input type="email" value={form.billingEmail} onChange={e=>setForm({...form,billingEmail:e.target.value})} placeholder="billing@agency.com" /></label>
      <label>Plan<select value={form.planCode} onChange={e=>setForm({...form,planCode:e.target.value})}>{(plans.filter(p=>p.active).length?plans.filter(p=>p.active):planOptions.map(code=>({code,name:code,active:true}))).map(p=><option key={p.code} value={p.code}>{p.name} ({p.code})</option>)}</select></label>
      <button className="primary-button" type="submit" disabled={busy||loading}>Create tenant (pending)</button>
    </form>
    <div className="table-wrap"><table><thead><tr><th>Tenant</th><th>Slug</th><th>Plan</th><th>Status</th><th>Billing</th><th>Created</th><th>Owner onboarding</th><th>AI credits</th></tr></thead><tbody>
      {tenants.map(t=><tr key={t.id}><td><strong>{t.name}</strong><small style={{display:'block',opacity:.65}}>{t.id}</small></td><td>{t.slug}</td><td><select value={t.plan_code} disabled={busy} onChange={e=>changeTenant(t,{planCode:e.target.value})}>{(plans.filter(p=>p.active).length?plans.filter(p=>p.active):planOptions.map(code=>({code,name:code,active:true}))).map(p=><option key={p.code} value={p.code}>{p.name}</option>)}</select></td><td><select value={t.status} disabled={busy} onChange={e=>changeTenant(t,{status:e.target.value})}><option value="pending">Pending</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="closed">Closed</option></select></td><td>{t.billing_email||'—'}</td><td>{new Date(t.created_at).toLocaleDateString('en-IN')}</td><td>{['pending','provisioning'].includes(t.status)?<div style={{display:'flex',gap:6,flexWrap:'wrap'}}><input type="email" value={ownerInviteEmails[t.id]||''} onChange={e=>setOwnerInviteEmails(previous=>({...previous,[t.id]:e.target.value}))} placeholder="owner email"/><button className="secondary-button" disabled={ownerInviteBusy===t.id||!ownerInviteEmails[t.id]} onClick={()=>inviteTenantOwner(t)}>{ownerInviteBusy===t.id?'Sending…':'Invite owner'}</button></div>:'Owner onboarded'}</td><td><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><input type="number" min="1" max="1000000" value={creditTopupValues[t.id]||''} onChange={e=>setCreditTopupValues(previous=>({...previous,[t.id]:e.target.value}))} placeholder="credits"/><button className="secondary-button" disabled={creditTopupBusy===t.id||!creditTopupValues[t.id]} onClick={()=>topupTenantCredits(t)}>{creditTopupBusy===t.id?'Adding…':'Top-up'}</button></div></td></tr>)}
      {!loading&&!tenants.length&&<tr><td colSpan="8">No tenants registered yet.</td></tr>}
    </tbody></table></div>
    {loading&&<p>Loading platform registry…</p>}
    <section style={{marginTop:32}}>
      <div className="panel-heading"><div><h3>Platform Audit Log</h3><p>Tenant-level administrative actions and billing/plan reviews.</p></div></div>
      <div style={{display:'flex',gap:10,flexWrap:'wrap',margin:'12px 0'}}>
        <label>Tenant ID filter<input value={auditTenantFilter} onChange={e=>setAuditTenantFilter(e.target.value)} placeholder="Optional tenant UUID" /></label>
        <label>Action filter<input value={auditActionFilter} onChange={e=>setAuditActionFilter(e.target.value)} placeholder="e.g. tenant.updated" /></label><button className="secondary-button" onClick={exportPlatformAuditCsv}>↓ Export CSV</button>
      </div>
      <div className="table-wrap"><table><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Tenant</th><th>Details</th></tr></thead><tbody>
        {platformAuditEvents.map(event=><tr key={event.id}><td>{new Date(event.created_at).toLocaleString('en-IN')}</td><td>{event.actor_email}</td><td>{event.action}</td><td>{event.target_tenant_id||'Platform'}</td><td><code>{JSON.stringify(event.details||{})}</code></td></tr>)}
        {!platformAuditEvents.length&&<tr><td colSpan="5">No audit events for this filter.</td></tr>}
      </tbody></table></div>
    </section>
    <section style={{marginTop:32}}>
      <div className="panel-heading"><div><h3>Subscription Change Requests</h3><p>Review upgrade/downgrade requests. Approval does not activate the plan or charge payment.</p></div><label>Status<select value={requestStatus} onChange={e=>setRequestStatus(e.target.value)}><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All</option></select></label></div>
      <div className="table-wrap"><table><thead><tr><th>Tenant</th><th>Requested plan</th><th>Billing</th><th>Reason</th><th>Status</th><th>Admin notes</th><th>Action</th></tr></thead><tbody>
        {changeRequests.map(request=><tr key={request.id}><td>{request.tenant_id}</td><td>{request.requested_plan_code}</td><td>{request.billing_interval}</td><td>{request.reason||'—'}</td><td>{request.status}</td><td>{request.admin_notes||<textarea rows="2" value={requestNotes[request.id]||''} onChange={e=>setRequestNotes(previous=>({...previous,[request.id]:e.target.value}))} placeholder="Review notes" />}</td><td>{request.status==='pending'?<div style={{display:'flex',gap:6}}><button className="secondary-button" disabled={requestBusyId===request.id} onClick={()=>reviewChangeRequest(request,'approved')}>Approve</button><button className="text-button" disabled={requestBusyId===request.id} onClick={()=>reviewChangeRequest(request,'rejected')}>Reject</button></div>:'—'}</td></tr>)}
        {!changeRequests.length&&<tr><td colSpan="7">No subscription requests in this view.</td></tr>}
      </tbody></table></div>
    </section>
    <section style={{marginTop:32}}>
      <div className="panel-heading"><div><h3>Plan Catalog & Entitlements</h3><p>Edit prices, quotas and feature flags. Deactivation is restricted when tenants still use a plan.</p></div><button className="primary-button" onClick={()=>setPlanEditor(emptyPlan())}>Add plan</button></div>
      {planNotice&&<p role="status" style={{color:'#067647'}}>{planNotice}</p>}
      {planError&&<p role="alert" style={{color:'#b42318'}}>{planError}</p>}
      <div className="table-wrap"><table><thead><tr><th>Plan</th><th>Monthly</th><th>Annual</th><th>Seats</th><th>Jobs</th><th>Candidates</th><th>AI credits</th><th>Status</th><th>Action</th></tr></thead><tbody>
        {plans.map(plan=><tr key={plan.code}><td><strong>{plan.name}</strong><small style={{display:'block'}}>{plan.code}</small></td><td>{plan.monthly_price_inr==null?'Custom':'₹'+Number(plan.monthly_price_inr).toLocaleString('en-IN')}</td><td>{plan.annual_price_inr==null?'Custom':'₹'+Number(plan.annual_price_inr).toLocaleString('en-IN')}</td><td>{plan.seat_limit??'Unlimited'}</td><td>{plan.active_job_limit??'Unlimited'}</td><td>{plan.candidate_limit??'Unlimited'}</td><td>{plan.monthly_ai_credits??0}</td><td>{plan.active?'Active':'Inactive'}</td><td><button className="text-button" onClick={()=>editPlan(plan)}>Edit</button></td></tr>)}
        {!plans.length&&<tr><td colSpan="9">No plans found.</td></tr>}
      </tbody></table></div>
      {planEditor&&<form onSubmit={savePlan} className="panel" style={{marginTop:16,padding:16}}>
        <div className="workspace-module-heading"><div><h3>{plans.some(plan=>plan.code===planEditor.code)?'Edit plan':'Create plan'}</h3></div><button type="button" className="secondary-button" onClick={()=>setPlanEditor(null)}>Close</button></div>
        <div className="settings-grid">
          <label>Plan code<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" disabled={plans.some(plan=>plan.code===planEditor.code)} value={planEditor.code} onChange={e=>setPlanEditor({...planEditor,code:e.target.value})} /></label>
          <label>Display name<input required value={planEditor.name} onChange={e=>setPlanEditor({...planEditor,name:e.target.value})} /></label>
          <label>Monthly price (INR)<input type="number" min="0" step="1" value={planEditor.monthlyPriceInr} onChange={e=>setPlanEditor({...planEditor,monthlyPriceInr:e.target.value})} /></label>
          <label>Annual price (INR)<input type="number" min="0" step="1" value={planEditor.annualPriceInr} onChange={e=>setPlanEditor({...planEditor,annualPriceInr:e.target.value})} /></label>
          <label>Seats (blank = unlimited)<input type="number" min="1" value={planEditor.seatLimit} onChange={e=>setPlanEditor({...planEditor,seatLimit:e.target.value})} /></label>
          <label>Storage MB (blank = unlimited)<input type="number" min="1" value={planEditor.storageLimitMB} onChange={e=>setPlanEditor({...planEditor,storageLimitMB:e.target.value})} /></label>
          <label>Active jobs (blank = unlimited)<input type="number" min="1" value={planEditor.activeJobLimit} onChange={e=>setPlanEditor({...planEditor,activeJobLimit:e.target.value})} /></label>
          <label>Candidates (blank = unlimited)<input type="number" min="1" value={planEditor.candidateLimit} onChange={e=>setPlanEditor({...planEditor,candidateLimit:e.target.value})} /></label>
          <label>Monthly AI credits<input type="number" min="0" value={planEditor.monthlyAiCredits} onChange={e=>setPlanEditor({...planEditor,monthlyAiCredits:e.target.value})} /></label>
          <label><input type="checkbox" checked={planEditor.active} onChange={e=>setPlanEditor({...planEditor,active:e.target.checked})} /> Active / available for new subscriptions</label>
        </div>
        <label style={{display:'block',marginTop:12}}>Feature flags JSON<textarea rows="6" value={planEditor.featuresText} onChange={e=>setPlanEditor({...planEditor,featuresText:e.target.value})} /></label>
        <button className="primary-button" type="submit" disabled={planSaving}>{planSaving?'Saving…':'Save plan'}</button>
      </form>}
    </section>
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
