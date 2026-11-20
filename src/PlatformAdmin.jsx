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
          <thead><tr><th>Workspace</th><th>Tenant ID</th><th>Members</th><th>Data stores</th><th>Last updated</th><th>Created</th></tr></thead>
          <tbody>
            {workspaces.map((workspace) => (
              <tr key={workspace.id}>
                <td><strong>{workspace.name || 'Unnamed workspace'}</strong>{workspace.isCurrentTenant && <span className="platform-admin-current">Current</span>}</td>
                <td><code>{workspace.id}</code></td>
                <td>{workspace.activeMembers}</td>
                <td>{workspace.stores.length}</td>
                <td>{dateLabel(workspace.lastUpdatedAt)}</td>
                <td>{dateLabel(workspace.createdAt)}</td>
              </tr>
            ))}
            {!loading && !error && !workspaces.length && <tr><td colSpan="6" className="platform-admin-empty">No workspaces found in the platform registry.</td></tr>}
          </tbody>
        </table>
      </div>
      {loading && <p className="platform-admin-loading">Loading workspace registry…</p>}
      <p className="platform-admin-footnote">This first version is read-only. Plan changes, suspension, credit controls and subscription management will be added after tenant isolation is fully validated.</p>
    </section>
  )
}
