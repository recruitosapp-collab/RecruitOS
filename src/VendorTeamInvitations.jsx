import { useCallback, useEffect, useState } from 'react'
import { readApiResponse } from './apiResponse'

export default function VendorTeamInvitations() {
  const [invitations, setInvitations] = useState([])
  const [email, setEmail] = useState('')
  const [roleCode, setRoleCode] = useState('vendor_recruiter')
  const [token, setToken] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/vendor/team/invitations', { credentials: 'same-origin' })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Vendor team invitations could not be loaded.')
      setInvitations(result.invitations || [])
    } catch (requestError) {
      setError(requestError.message || 'Vendor team invitations could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const create = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    setToken('')
    try {
      const response = await fetch('/api/vendor/team/invitations', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, roleCode }),
      })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Vendor team invitation could not be created.')
      if (result.token) setToken(result.token)
      setNotice(result.delivery === 'email' ? 'Invitation email sent to ' + email + '.' : 'Invitation created. Copy the one-time token and share it securely.')
      setEmail('')
      await load()
    } catch (requestError) {
      setError(requestError.message || 'Vendor team invitation could not be created.')
    } finally {
      setSaving(false)
    }
  }

  const revoke = async (invitation) => {
    if (!window.confirm('Revoke the pending invitation for ' + invitation.email + '?')) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/vendor/team/invitations/' + encodeURIComponent(invitation.id), { method: 'DELETE', credentials: 'same-origin' })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Vendor team invitation could not be revoked.')
      setNotice('Invitation revoked.')
      await load()
    } catch (requestError) {
      setError(requestError.message || 'Vendor team invitation could not be revoked.')
    } finally {
      setSaving(false)
    }
  }

  const acceptUrl = token ? window.location.origin + '/invite/accept?token=' + encodeURIComponent(token) : ''

  return <section className="panel workspace-register">
    <div className="workspace-module-heading"><div><h2>Vendor team access</h2><p>Invite users only to your own vendor relationship. Agency admins retain control over the overall vendor relationship.</p></div><button className="secondary-button" onClick={load} disabled={loading}>Refresh</button></div>
    <form onSubmit={create}><div className="crm-form-grid">
      <label>Team member email<input required type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      <label>Access role<select value={roleCode} onChange={(event) => setRoleCode(event.target.value)}><option value="vendor_recruiter">Vendor recruiter</option><option value="vendor_viewer">Vendor viewer (read-only)</option></select></label>
    </div><div className="crm-form-actions"><button className="primary-button" disabled={saving || !email.trim()}>{saving ? 'Please wait…' : 'Invite team member'}</button></div></form>
    {error && <div className="document-error" role="alert">{error}</div>}
    {notice && <p role="status">{notice}</p>}
    {token && <div style={{ display: 'grid', gap: 6, overflowWrap: 'anywhere', padding: 10 }}>
      <strong>One-time invitation token</strong><code>{token}</code>
      <button type="button" className="text-button" onClick={() => navigator.clipboard.writeText(token)}>Copy token</button>
      <a href={acceptUrl}>Open vendor team acceptance link</a>
      <button type="button" className="text-button" onClick={() => navigator.clipboard.writeText(acceptUrl)}>Copy acceptance link</button>
    </div>}
    {loading ? <p>Loading team invitations…</p> : invitations.length ? <div className="table-wrap"><table className="workspace-register-table"><thead><tr><th>EMAIL</th><th>ROLE</th><th>STATUS</th><th>EXPIRES</th><th /></tr></thead><tbody>{invitations.map((item) => <tr key={item.id}><td>{item.email}</td><td>{item.role_code.replaceAll('_', ' ')}</td><td>{item.status}</td><td>{new Date(item.expires_at).toLocaleDateString('en-IN')}</td><td>{item.status === 'pending' && <button className="text-button" disabled={saving} onClick={() => revoke(item)}>Revoke</button>}</td></tr>)}</tbody></table></div> : <div className="crm-empty"><strong>No team invitations yet</strong><span>Invited vendor recruiters and viewers will appear here.</span></div>}
  </section>
}
