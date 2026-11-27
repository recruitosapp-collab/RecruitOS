import { useEffect, useState } from 'react'

function dateLabel(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-IN', { dateStyle: 'medium' })
}

const features = [
  ['crm', 'CRM'], ['agreements', 'Agreements'], ['requirements', 'Requirements'],
  ['ats', 'Candidate ATS'], ['interviews', 'Interviews'], ['placements', 'Placements'],
  ['invoices', 'Invoices'], ['collections', 'Collections'], ['recruiterManagement', 'Recruiter Management'],
  ['vendorManagement', 'Vendor Management'], ['hierarchy', 'Hierarchy'], ['rolePermissions', 'Role Permissions'],
  ['reports', 'Reports'], ['exports', 'Exports'], ['bulkOperations', 'Bulk Operations'], ['automation', 'Automation'],
]

export default function PlatformAdmin() {
  const [workspaces, setWorkspaces] = useState([])
  const [capabilities, setCapabilities] = useState(null)
  const [capabilitiesLoaded, setCapabilitiesLoaded] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedDetails, setSelectedDetails] = useState(null)
  const [controls, setControls] = useState(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [detailsError, setDetailsError] = useState('')
  const [auditEvents, setAuditEvents] = useState([])
  const [auditLoading, setAuditLoading] = useState(false)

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
    fetch('/api/platform-admin/status', { credentials: 'same-origin' }).then(async (response) => {
      if (!response.ok) return
      const result = await response.json()
      if (active) {
        setCapabilities(result.capabilities || null)
        setCapabilitiesLoaded(true)
      }
    }).catch(() => {})
    fetch('/api/platform-admin/workspaces', { credentials: 'same-origin' }).then(async (response) => {
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load platform workspaces.')
      if (active) setWorkspaces(result.workspaces || [])
    }).catch((err) => { if (active) setError(err.message || 'Could not load platform workspaces.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const currentTenant = workspaces.filter((workspace) => workspace.isCurrentTenant).length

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
    if (!capabilitiesLoaded) return
    if (capabilities?.workspaceDetails === false) {
      setDetailsError('Workspace management details are not yet available on the Cloudflare Worker. The registry is currently read-only.')
      return
    }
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
      loadAudit(workspace.id)
    } catch (err) { setDetailsError(err.message || 'Could not load workspace details.') }
    finally { setDetailsLoading(false) }
  }

  return (
    <section className="platform-admin">
      <div className="platform-admin-toolbar">
        <div><h2>Platform overview</h2><p>Cross-workspace metadata and administrative controls.</p></div>
        <button className="secondary-button" onClick={load} disabled={loading}>↻ Refresh</button>
      </div>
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
              <td>{!capabilitiesLoaded
                ? <button className="secondary-button" disabled>Checking…</button>
                : capabilities?.workspaceDetails === false
                  ? <button className="secondary-button" disabled title="Cloudflare workspace management is not yet enabled">Read-only</button>
                  : <button className="secondary-button" onClick={() => loadDetails(workspace)}>Manage</button>}</td>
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
          <div className="platform-admin-stats">
            <article className="platform-admin-stat"><span>Active members</span><strong>{selectedDetails.members.active}</strong></article>
            <article className="platform-admin-stat"><span>Suspended members</span><strong>{selectedDetails.members.suspended}</strong></article>
            <article className="platform-admin-stat"><span>Workspace stores</span><strong>{selectedDetails.usage.storeCount}</strong></article>
            <article className="platform-admin-stat"><span>Workspace status</span><strong>{controls.status}</strong></article>
          </div>
          <div className="platform-admin-details-grid">
            <div><strong>Member roles</strong><p>{Object.entries(selectedDetails.members.roleCounts).map(([role, count]) => role + ': ' + count).join(' · ') || 'No active memberships'}</p><p>Suspended members: {selectedDetails.members.suspended}</p></div>
            <div><strong>Data stores</strong><p>{selectedDetails.usage.stores.join(', ') || 'None'}</p><p>Last updated: {dateLabel(selectedDetails.usage.lastUpdatedAt)}</p></div>
          </div>
          <div className="platform-admin-control-grid">
            <section className="platform-admin-control">
              <h4>Workspace access</h4>
              <p>Current status: <strong>{controls.status}</strong></p>
              <p>Access changes remain read-only until the atomic tenant-control and audit RPC is available.</p>
            </section>
            <section className="platform-admin-control">
              <h4>Feature overrides</h4>
              <p>Current platform overrides (read-only):</p>
              <p>{Object.entries(controls.feature_overrides || {}).map(([key, value]) => key + ': ' + (value === true ? 'Enabled' : value === false ? 'Disabled' : String(value))).join(' · ') || 'No platform feature overrides'}</p>
            </section>
          </div>
          <section className="platform-admin-control platform-admin-audit">
            <div className="platform-admin-toolbar"><h4>Admin audit history</h4><button className="secondary-button" onClick={() => loadAudit(selectedDetails.workspace.id)} disabled={auditLoading}>Refresh history</button></div>
            {auditLoading && <p>Loading audit history…</p>}
            {!auditLoading && !auditEvents.length && <p>No admin audit events for this workspace yet.</p>}
            {!auditLoading && auditEvents.map((event) => <div className="platform-admin-audit-row" key={event.id}><strong>{event.action}</strong><span>{event.actor_email} · {dateLabel(event.created_at)}</span><small>{event.details?.reason || JSON.stringify(event.details || {})}</small></div>)}
          </section>
        </div>
      )}
      <p className="platform-admin-footnote">Workspace details, controls and audit history are read-only on the Worker. Plan, trial, credit and control mutations remain disabled until their durable atomic contracts are available.</p>
    </section>
  )
}
