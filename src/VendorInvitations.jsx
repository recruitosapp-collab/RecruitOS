import { useState } from 'react'
import { readApiResponse } from './apiResponse'

export default function VendorInvitations({ vendor }) {
  const [invitations, setInvitations] = useState([])
  const [email, setEmail] = useState(vendor.email || vendor.contactEmail || '')
  const [roleCode, setRoleCode] = useState('vendor_recruiter')
  const [token, setToken] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadInvitations() {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/vendors/' + encodeURIComponent(vendor.id) + '/invitations', { credentials: 'same-origin' })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Vendor invitations could not be loaded.')
      setInvitations(result.invitations || [])
    } catch (requestError) {
      setError(requestError.message || 'Vendor invitations could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  async function createInvitation(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    setToken('')
    try {
      const response = await fetch('/api/vendors/' + encodeURIComponent(vendor.id) + '/invitations', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, roleCode }),
      })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Vendor invitation could not be created.')
      if (result.token) setToken(result.token)
      setNotice(result.delivery === 'email' ? 'Invitation email sent to ' + email + '.' : 'Invitation created. Copy the one-time token and share it securely.')
      await loadInvitations()
    } catch (requestError) {
      setError(requestError.message || 'Vendor invitation could not be created.')
    } finally {
      setSaving(false)
    }
  }

  async function revokeInvitation(invitation) {
    if (!window.confirm('Revoke the pending invitation for ' + invitation.email + '?')) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/vendor/invitations/' + encodeURIComponent(invitation.id), { method: 'DELETE', credentials: 'same-origin' })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Invitation could not be revoked.')
      setNotice('Invitation revoked.')
      await loadInvitations()
    } catch (requestError) {
      setError(requestError.message || 'Invitation could not be revoked.')
    } finally {
      setSaving(false)
    }
  }

  const acceptUrl = token ? window.location.origin + '/invite/accept?token=' + encodeURIComponent(token) : ''

  return <details className="agreement-history" onToggle={(event) => { if (event.currentTarget.open) loadInvitations() }}>
    <summary>Vendor access · {invitations.filter((item) => item.status === 'pending').length} pending</summary>
    <div style={{ minWidth: 260, padding: 10 }}>
      <form onSubmit={createInvitation} style={{ display: 'grid', gap: 8 }}>
        <label>Contact email<input type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label>Vendor access role<select value={roleCode} onChange={(event) => setRoleCode(event.target.value)}><option value="vendor_recruiter">Vendor recruiter</option><option value="vendor_owner">Vendor owner</option><option value="vendor_viewer">Vendor viewer</option></select></label>
        <button className="secondary-button" type="submit" disabled={saving || !email.trim()}>{saving ? 'Please wait…' : 'Create / send invitation'}</button>
      </form>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {token && <section style={{ display: 'grid', gap: 6, overflowWrap: 'anywhere' }}>
        <strong>One-time invitation token</strong>
        <code>{token}</code>
        <button type="button" className="text-button" onClick={() => navigator.clipboard.writeText(token)}>Copy token</button>
        <a href={acceptUrl}>Open vendor acceptance link</a>
        <button type="button" className="text-button" onClick={() => navigator.clipboard.writeText(acceptUrl)}>Copy acceptance link</button>
      </section>}
      <div style={{ marginTop: 12 }}>
        <strong>Invitation history</strong>
        {loading ? <p>Loading invitations…</p> : invitations.length ? invitations.map((invitation) => <article key={invitation.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', padding: '8px 0', borderTop: '1px solid #e5e7eb' }}>
          <div><strong>{invitation.email}</strong><small style={{ display: 'block' }}>{invitation.role_code.replaceAll('_', ' ')} · {invitation.status} · Expires {new Date(invitation.expires_at).toLocaleDateString('en-IN')}</small></div>
          {invitation.status === 'pending' && <button type="button" className="text-button" disabled={saving} onClick={() => revokeInvitation(invitation)}>Revoke</button>}
        </article>) : <p>No invitations yet.</p>}
      </div>
    </div>
  </details>
}
