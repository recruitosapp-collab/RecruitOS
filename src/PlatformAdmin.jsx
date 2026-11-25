import { useEffect, useState } from 'react'

function dateLabel(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-IN', { dateStyle: 'medium' })
}

const plans = ['free', 'starter', 'growth', 'professional', 'enterprise']
const features = [
  ['crm', 'CRM'], ['agreements', 'Agreements'], ['requirements', 'Requirements'],
  ['ats', 'Candidate ATS'], ['interviews', 'Interviews'], ['placements', 'Placements'],
  ['invoices', 'Invoices'], ['collections', 'Collections'], ['recruiterManagement', 'Recruiter Management'],
  ['vendorManagement', 'Vendor Management'], ['hierarchy', 'Hierarchy'], ['rolePermissions', 'Role Permissions'],
  ['reports', 'Reports'], ['exports', 'Exports'], ['bulkOperations', 'Bulk Operations'], ['automation', 'Automation'],
]

export default function PlatformAdmin() {
  const [workspaces, setWorkspaces] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedDetails, setSelectedDetails] = useState(null)
  const [controls, setControls] = useState(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [detailsError, setDetailsError] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const [actionMessage, setActionMessage] = useState('')
  const [planId, setPlanId] = useState('free')
  const [trialDays, setTrialDays] = useState(7)
  const [creditDelta, setCreditDelta] = useState(100)
  const [reason, setReason] = useState('')
  const [featureDraft, setFeatureDraft] = useState({})
  const [auditEvents, setAuditEvents] = useState([])
  const [auditLoading, setAuditLoading] = useState(false)
  const [agencyName, setAgencyName] = useState('')
  const [agencyOwnerEmail, setAgencyOwnerEmail] = useState('')
  const [agencyInviteBusy, setAgencyInviteBusy] = useState(false)
  const [agencyInviteLink, setAgencyInviteLink] = useState('')

  const load = async () => {
    setLoading(true); setError('')
    try {
      const response = await fetch('/api/platform-admin/workspaces', { credentials: 'same-origin' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load platform workspaces.')
      setWorkspaces(result.workspaces || [])
    } catch (err) { setError(err.message || 'Could not load platform workspaces.') }
    finally { setLoading(false) }
  }

  useEffect(() => {
    let active = true
    fetch('/api/platform-admin/workspaces', { credentials: 'same-origin' }).then(async (response) => {
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load platform workspaces.')
      if (active) setWorkspaces(result.workspaces || [])
    }).catch((err) => { if (active) setError(err.message || 'Could not load platform workspaces.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const currentTenant = workspaces.filter((workspace) => workspace.isCurrentTenant).length

  const createAgencyInvitation = async (event) => {
    event.preventDefault(); setAgencyInviteBusy(true); setAgencyInviteLink(''); setError('')
    try {
      const response = await fetch('/api/platform-admin/agencies/invitations', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ agencyName, email: agencyOwnerEmail, expiresInDays: 7 }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not create agency invitation.')
      setAgencyInviteLink(result.acceptUrl || result.token)
      try { await navigator.clipboard.writeText(result.acceptUrl || result.token) } catch {}
      setAgencyName(''); setAgencyOwnerEmail('')
      setActionMessage('Agency workspace created in pending-owner state. Share the one-time invitation link with its owner.')
      await load()
    } catch (err) { setError(err.message || 'Could not create agency invitation.') }
    finally { setAgencyInviteBusy(false) }
  }


  const loadAudit = async (workspaceId) => {
    setAuditLoading(true)
    try {
      const response = await fetch('/api/platform-admin/workspaces/' + encodeURIComponent(workspaceId) + '/audit', { credentials: 'same-origin' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load audit history.')
      setAuditEvents(result.events || [])
    } catch (err) { setDetailsError(err.message || 'Could not load audit history.') }
    finally { setAuditLoading(false) }
  }

  const loadDetails = async (workspace) => {
    setSelectedDetails(null); setControls(null); setAuditEvents([])
    setDetailsError(''); setActionMessage(''); setDetailsLoading(true)
    try {
      const [detailsResponse, controlsResponse] = await Promise.all([
        fetch('/api/platform-admin/workspaces/' + encodeURIComponent(workspace.id) + '/details', { credentials: 'same-origin' }),
        fetch('/api/platform-admin/workspaces/' + encodeURIComponent(workspace.id) + '/controls', { credentials: 'same-origin' }),
      ])
      const [detailsResult, controlsResult] = await Promise.all([detailsResponse.json(), controlsResponse.json()])
      if (!detailsResponse.ok) throw new Error(detailsResult.error || 'Could not load workspace details.')
      if (!controlsResponse.ok) throw new Error(controlsResult.error || 'Could not load workspace controls.')
      setSelectedDetails(detailsResult.details)
      setControls(controlsResult.controls)
      setPlanId(detailsResult.details.plan.planId || 'free')
      setFeatureDraft(controlsResult.controls.feature_overrides || {})
      loadAudit(workspace.id)
    } catch (err) { setDetailsError(err.message || 'Could not load workspace details.') }
    finally { setDetailsLoading(false) }
  }

  const runAction = async (path, method, payload, successText) => {
    if (!selectedDetails) return
    setActionBusy(true); setActionMessage(''); setDetailsError('')
    try {
      const response = await fetch('/api/platform-admin/workspaces/' + encodeURIComponent(selectedDetails.workspace.id) + path, {
        method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Platform admin action failed.')
      const workspace = workspaces.find((item) => item.id === selectedDetails.workspace.id) || selectedDetails.workspace
      await loadDetails(workspace)
      setActionMessage(successText || 'Saved successfully.')
      await load()
    } catch (err) { setDetailsError(err.message || 'Platform admin action failed.') }
    finally { setActionBusy(false) }
  }

  const saveControls = () => runAction('/controls', 'PATCH', { status: controls.status, featureOverrides: featureDraft, reason }, 'Workspace controls updated.')
  const changePlan = () => runAction('/plan', 'PATCH', { planId, reason }, 'Workspace plan changed.')
  const extendTrial = () => runAction('/trial', 'PATCH', { action: 'extend', days: Number(trialDays), reason }, 'Trial extended.')
  const endTrial = () => runAction('/trial', 'PATCH', { action: 'end', reason }, 'Trial ended and workspace switched to Free.')
  const adjustCredits = () => runAction('/credits', 'POST', { creditsDelta: Number(creditDelta), reason }, 'AI credits adjusted.')

  return (
    <section className="platform-admin">
      <div className="platform-admin-toolbar">
        <div><h2>Platform overview</h2><p>Cross-workspace metadata and administrative controls.</p></div>
        <button className="secondary-button" onClick={load} disabled={loading}>↻ Refresh</button>
      </div>
            <form onSubmit={createAgencyInvitation} className="platform-admin-details" style={{display:'grid',gridTemplateColumns:'minmax(180px,1fr) minmax(180px,1fr) auto',gap:12,alignItems:'end',padding:18,marginBottom:20}}>
        <label>New agency name<input required maxLength={200} value={agencyName} onChange={event=>setAgencyName(event.target.value)} placeholder="Agency name" /></label>
        <label>Agency owner email<input required type="email" value={agencyOwnerEmail} onChange={event=>setAgencyOwnerEmail(event.target.value)} placeholder="owner@agency.com" /></label>
        <button className="primary-button" disabled={agencyInviteBusy}>{agencyInviteBusy?'Creating…':'Create agency invitation'}</button>
        {agencyInviteLink && <div style={{gridColumn:'1 / -1'}}><strong>Owner invitation link</strong><input readOnly value={agencyInviteLink} onFocus={event=>event.target.select()} /><small>Share this one-time link with the agency owner. It expires in 7 days.</small></div>}
      </form>
      <div className="platform-admin-stats">
        <article className="platform-admin-stat"><span>Total workspaces</span><strong>{loading ? '—' : workspaces.length}</strong></article>
        <article className="platform-admin-stat"><span>Current tenant</span><strong>{loading ? '—' : currentTenant}</strong></article>
        <article className="platform-admin-stat"><span>Workspace data stores</span><strong>{loading ? '—' : workspaces.reduce((sum, workspace) => sum + workspace.stores.length, 0)}</strong></article>
      </div>
      {error && <div className="platform-admin-alert">{error}</div>}
      <div className="platform-admin-table-wrap">
        <table className="platform-admin-table">
          <thead><tr><th>Workspace</th><th>Tenant ID</th><th>Members</th><th>Data stores</th><th>Last updated</th><th>Created</th><th>Details</th></tr></thead>
          <tbody>
            {workspaces.map((workspace) => <tr key={workspace.id}>
              <td><strong>{workspace.name || 'Unnamed workspace'}</strong>{workspace.isCurrentTenant && <span className="platform-admin-current">Current</span>}</td>
              <td><code>{workspace.id}</code></td><td>{workspace.activeMembers}</td><td>{workspace.stores.length}</td>
              <td>{dateLabel(workspace.lastUpdatedAt)}</td><td>{dateLabel(workspace.createdAt)}</td>
              <td><button className="secondary-button" onClick={() => loadDetails(workspace)}>Manage</button></td>
            </tr>)}
            {!loading && !error && !workspaces.length && <tr><td colSpan="7" className="platform-admin-empty">No workspaces found in the platform registry.</td></tr>}
          </tbody>
        </table>
      </div>
      {loading && <p className="platform-admin-loading">Loading workspace registry…</p>}
      {detailsLoading && <p className="platform-admin-loading">Loading workspace details…</p>}
      {detailsError && <div className="platform-admin-alert">{detailsError}</div>}
      {selectedDetails && controls && (
        <div className="platform-admin-details">
          <div className="platform-admin-toolbar">
            <div><h3>{selectedDetails.workspace.name} — Workspace controls</h3><p>{selectedDetails.workspace.id}</p></div>
            <button className="secondary-button" onClick={() => { setSelectedDetails(null); setControls(null) }}>Close</button>
          </div>
          {actionMessage && <div className="platform-admin-success">{actionMessage}</div>}
          <label className="platform-admin-reason">Administrative reason<input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason for the administrative change (required)" /></label>
          <div className="platform-admin-stats">
            <article className="platform-admin-stat"><span>Plan</span><strong>{selectedDetails.plan.planId}</strong></article>
            <article className="platform-admin-stat"><span>Subscription</span><strong>{selectedDetails.plan.subscriptionStatus}</strong></article>
            <article className="platform-admin-stat"><span>Active members</span><strong>{selectedDetails.members.active}</strong></article>
            <article className="platform-admin-stat"><span>Active jobs</span><strong>{selectedDetails.usage.activeJobs}</strong></article>
            <article className="platform-admin-stat"><span>Candidates</span><strong>{selectedDetails.usage.candidates}</strong></article>
            <article className="platform-admin-stat"><span>AI credit balance</span><strong>{selectedDetails.aiCredits.totalBalance}</strong></article>
            <article className="platform-admin-stat"><span>AI credits used this month</span><strong>{selectedDetails.aiCredits.usedThisMonth}</strong></article>
            <article className="platform-admin-stat"><span>Workspace status</span><strong>{controls.status}</strong></article>
          </div>
          <div className="platform-admin-details-grid">
            <div><strong>Trial</strong><p>{selectedDetails.plan.trialUsed ? 'Used' : 'Not used'}</p><p>Started: {dateLabel(selectedDetails.plan.trialStartedAt)}</p><p>Ends: {dateLabel(selectedDetails.plan.trialEndsAt)}</p></div>
            <div><strong>Member roles</strong><p>{Object.entries(selectedDetails.members.roleCounts).map(([role, count]) => role + ': ' + count).join(' · ') || 'No active memberships'}</p><p>Suspended members: {selectedDetails.members.suspended}</p></div>
            <div><strong>AI credit buckets</strong><p>{Object.entries(selectedDetails.aiCredits.buckets).map(([bucket, value]) => bucket + ': ' + value).join(' · ')}</p><p>Ledger entries: {selectedDetails.aiCredits.ledgerEntries}</p></div>
            <div><strong>Data stores</strong><p>{selectedDetails.usage.stores.join(', ') || 'None'}</p><p>Last updated: {dateLabel(selectedDetails.usage.lastUpdatedAt)}</p></div>
          </div>
          <div className="platform-admin-control-grid">
            <section className="platform-admin-control">
              <h4>Plan override</h4>
              <label>Plan<select value={planId} onChange={(event) => setPlanId(event.target.value)}>{plans.map((plan) => <option key={plan} value={plan}>{plan}</option>)}</select></label>
              <button className="primary-button" onClick={changePlan} disabled={actionBusy || planId === selectedDetails.plan.planId}>Apply plan</button>
              <p>Platform override activates the selected paid plan without checkout. This is an administrative action.</p>
            </section>
            <section className="platform-admin-control">
              <h4>Trial management</h4>
              <label>Extend by<select value={trialDays} onChange={(event) => setTrialDays(event.target.value)}>{[1,3,7,14,30].map((day) => <option key={day} value={day}>{day} days</option>)}</select></label>
              <div className="platform-admin-control-actions"><button className="secondary-button" onClick={extendTrial} disabled={actionBusy || selectedDetails.plan.subscriptionStatus !== 'trialing'}>Extend trial</button><button className="danger-button" onClick={endTrial} disabled={actionBusy || selectedDetails.plan.subscriptionStatus !== 'trialing'}>End trial</button></div>
              <p>Trial end preserves trial-used history and downgrades to Free.</p>
            </section>
            <section className="platform-admin-control">
              <h4>AI credits</h4>
              <label>Credits adjustment<input type="number" min="-10000" max="10000" value={creditDelta} onChange={(event) => setCreditDelta(event.target.value)} /></label>
              <button className="primary-button" onClick={adjustCredits} disabled={actionBusy || !Number(creditDelta)}>Apply credit adjustment</button>
              <p>Positive grants credits; negative values remove credits. Requires reason.</p>
            </section>
            <section className="platform-admin-control">
              <h4>Workspace access</h4>
              <p>Current status: <strong>{controls.status}</strong></p>
              <button className={controls.status === 'suspended' ? 'primary-button' : 'danger-button'} onClick={() => runAction('/controls', 'PATCH', { status: controls.status === 'suspended' ? 'active' : 'suspended', featureOverrides: controls.feature_overrides || {}, reason }, controls.status === 'suspended' ? 'Workspace reactivated.' : 'Workspace suspended.')} disabled={actionBusy}>{controls.status === 'suspended' ? 'Reactivate workspace' : 'Suspend workspace'}</button>
              <p>Suspended workspaces are blocked from API access except platform admins.</p>
            </section>
          </div>
          <section className="platform-admin-control platform-admin-features">
            <h4>Feature overrides</h4>
            <p>Set a feature to Inherit, Enabled, or Disabled. Changes require an audit reason.</p>
            <div className="platform-admin-feature-grid">
              {features.map(([key, label]) => <label key={key}>{label}<select value={featureDraft[key] === true ? 'true' : featureDraft[key] === false ? 'false' : 'inherit'} onChange={(event) => setFeatureDraft((current) => { const next = { ...current }; if (event.target.value === 'inherit') delete next[key]; else next[key] = event.target.value === 'true'; return next })}><option value="inherit">Inherit plan</option><option value="true">Enabled</option><option value="false">Disabled</option></select></label>)}
            </div>
            <button className="primary-button" onClick={saveControls} disabled={actionBusy}>Save feature overrides</button>
          </section>
          <section className="platform-admin-control platform-admin-audit">
            <div className="platform-admin-toolbar"><h4>Admin audit history</h4><button className="secondary-button" onClick={() => loadAudit(selectedDetails.workspace.id)} disabled={auditLoading}>Refresh history</button></div>
            {auditLoading && <p>Loading audit history…</p>}
            {!auditLoading && !auditEvents.length && <p>No admin audit events for this workspace yet.</p>}
            {!auditLoading && auditEvents.map((event) => <div className="platform-admin-audit-row" key={event.id}><strong>{event.action}</strong><span>{event.actor_email} · {dateLabel(event.created_at)}</span><small>{event.details?.reason || JSON.stringify(event.details || {})}</small></div>)}
          </section>
        </div>
      )}
      <p className="platform-admin-footnote">Every administrative change is scoped to a tenant and audit logged. Commercial plan values remain draft and admin plan changes do not process payments.</p>
    </section>
  )
}
