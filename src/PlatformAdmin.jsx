import { useEffect, useState } from 'react'

function dateLabel(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-IN', { dateStyle: 'medium' })
}

export default function PlatformAdmin() {
  const [workspaces, setWorkspaces] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedDetails, setSelectedDetails] = useState(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [detailsError, setDetailsError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/platform-admin/workspaces', { credentials: 'same-origin' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load platform workspaces.')
      setWorkspaces(result.workspaces || [])
    } catch (err) {
      setError(err.message || 'Could not load platform workspaces.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    const fetchWorkspaces = async () => {
      try {
        const response = await fetch('/api/platform-admin/workspaces', { credentials: 'same-origin' })
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Could not load platform workspaces.')
        if (active) setWorkspaces(result.workspaces || [])
      } catch (err) {
        if (active) setError(err.message || 'Could not load platform workspaces.')
      } finally {
        if (active) setLoading(false)
      }
    }
    fetchWorkspaces()
    return () => { active = false }
  }, [])

  const currentTenant = workspaces.filter((workspace) => workspace.isCurrentTenant).length

  const loadDetails = async (workspace) => {
    setSelectedDetails(null)
    setDetailsError('')
    setDetailsLoading(true)
    try {
      const response = await fetch('/api/platform-admin/workspaces/' + encodeURIComponent(workspace.id) + '/details', { credentials: 'same-origin' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load workspace details.')
      setSelectedDetails(result.details)
    } catch (err) {
      setDetailsError(err.message || 'Could not load workspace details.')
    } finally {
      setDetailsLoading(false)
    }
  }

  return (
    <section className="platform-admin">
      <div className="platform-admin-toolbar">
        <div>
          <h2>Platform overview</h2>
          <p>Cross-workspace metadata. Tenant data remains isolated.</p>
        </div>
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
            {workspaces.map((workspace) => (
              <tr key={workspace.id}>
                <td><strong>{workspace.name || 'Unnamed workspace'}</strong>{workspace.isCurrentTenant && <span className="platform-admin-current">Current</span>}</td>
                <td><code>{workspace.id}</code></td>
                <td>{workspace.activeMembers}</td>
                <td>{workspace.stores.length}</td>
                <td>{dateLabel(workspace.lastUpdatedAt)}</td>
                <td>{dateLabel(workspace.createdAt)}</td>
                <td><button className="secondary-button" onClick={() => loadDetails(workspace)}>View</button></td>
              </tr>
            ))}
            {!loading && !error && !workspaces.length && <tr><td colSpan="7" className="platform-admin-empty">No workspaces found in the platform registry.</td></tr>}
          </tbody>
        </table>
      </div>
      {loading && <p className="platform-admin-loading">Loading workspace registry…</p>}
      {detailsLoading && <p className="platform-admin-loading">Loading workspace details…</p>}
      {detailsError && <div className="platform-admin-alert">{detailsError}</div>}
      {selectedDetails && (
        <div className="platform-admin-details">
          <div className="platform-admin-toolbar">
            <div><h3>{selectedDetails.workspace.name} — Details</h3><p>Read-only workspace snapshot</p></div>
            <button className="secondary-button" onClick={() => setSelectedDetails(null)}>Close</button>
          </div>
          <div className="platform-admin-stats">
            <article className="platform-admin-stat"><span>Plan</span><strong>{selectedDetails.plan.planId}</strong></article>
            <article className="platform-admin-stat"><span>Subscription</span><strong>{selectedDetails.plan.subscriptionStatus}</strong></article>
            <article className="platform-admin-stat"><span>Active members</span><strong>{selectedDetails.members.active}</strong></article>
            <article className="platform-admin-stat"><span>Active jobs</span><strong>{selectedDetails.usage.activeJobs}</strong></article>
            <article className="platform-admin-stat"><span>Candidates</span><strong>{selectedDetails.usage.candidates}</strong></article>
            <article className="platform-admin-stat"><span>AI credits balance</span><strong>{selectedDetails.aiCredits.totalBalance}</strong></article>
            <article className="platform-admin-stat"><span>AI credits used this month</span><strong>{selectedDetails.aiCredits.usedThisMonth}</strong></article>
          </div>
          <div className="platform-admin-details-grid">
            <div><strong>Trial</strong><p>{selectedDetails.plan.trialUsed ? "Used" : "Not used"}</p><p>Started: {dateLabel(selectedDetails.plan.trialStartedAt)}</p><p>Ends: {dateLabel(selectedDetails.plan.trialEndsAt)}</p></div>
            <div><strong>Member roles</strong><p>{Object.entries(selectedDetails.members.roleCounts).map(([role, count]) => role + ": " + count).join(" · ") || "No active memberships"}</p><p>Suspended: {selectedDetails.members.suspended}</p></div>
            <div><strong>AI credit buckets</strong><p>{Object.entries(selectedDetails.aiCredits.buckets).map(([bucket, value]) => bucket + ": " + value).join(" · ")}</p><p>Ledger entries: {selectedDetails.aiCredits.ledgerEntries}</p></div>
            <div><strong>Data stores</strong><p>{selectedDetails.usage.stores.join(", ") || "None"}</p><p>Last updated: {dateLabel(selectedDetails.usage.lastUpdatedAt)}</p></div>
          </div>
        </div>
      )}
      <p className="platform-admin-footnote">This first version is read-only. Plan changes, suspension, credit controls and subscription management will be added after tenant isolation is fully validated.</p>
    </section>
  )
}
