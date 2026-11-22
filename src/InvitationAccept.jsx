import { useState } from 'react'
import { readApiResponse, apiErrorMessage } from './apiResponse'

export default function InvitationAccept() {
  const [fields, setFields] = useState({ token: new URLSearchParams(window.location.search).get('token') || '', name: '', password: '', confirmPassword: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [acceptedContinuation, setAcceptedContinuation] = useState(false)
  const [acceptedSessionCreated, setAcceptedSessionCreated] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError(''); setNotice('')
    if (fields.password !== fields.confirmPassword) { setError('Passwords do not match.'); return }
    if (fields.password.length < 12) { setError('Password must be at least 12 characters.'); return }
    setBusy(true)
    try {
      const response = await fetch('/api/team/invitations/accept', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: fields.token.trim(), name: fields.name.trim(), password: fields.password }),
      })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(apiErrorMessage(response, result, 'Invitation could not be accepted.'))
      localStorage.setItem('recruitos-tenant-id', result.tenantId)
      if (result.sessionCreated === false || result.auditLogged === false) {
        setAcceptedContinuation(true)
        setAcceptedSessionCreated(result.sessionCreated !== false)
        setNotice(result.message || (result.sessionCreated === false ? 'Invitation accepted. Please sign in to continue.' : 'Invitation accepted. Continue to your workspace.'))
        return
      }
      setNotice('Invitation accepted. Opening your workspace…')
      window.location.replace('/')
    } catch (requestError) { setError(requestError.message || 'Invitation could not be accepted.') }
    finally { setBusy(false) }
  }

  return <main className="auth-screen"><section className="auth-card">
    <div className="auth-brand"><span className="brand-mark">R</span><div><strong>RecruitOS</strong><small>Workspace invitation</small></div></div>
    <h1>Accept your invitation</h1><p>Create your account to join the workspace.</p>
    {acceptedContinuation ? <div className="auth-success" role="status"><p>{notice}</p><button className="primary-button" type="button" onClick={() => window.location.replace('/')}>{acceptedSessionCreated ? 'Continue to workspace' : 'Continue to sign in'}</button></div> : <form onSubmit={submit}>
      <label>Invitation token<textarea required rows={3} autoComplete="off" value={fields.token} onChange={event=>setFields({...fields,token:event.target.value})} /></label>
      <label>Full name<input required maxLength={100} autoComplete="name" value={fields.name} onChange={event=>setFields({...fields,name:event.target.value})} /></label>
      <label>Password<input type="password" required minLength={12} maxLength={256} autoComplete="new-password" value={fields.password} onChange={event=>setFields({...fields,password:event.target.value})} /><small>Use at least 12 characters.</small></label>
      <label>Confirm password<input type="password" required minLength={12} maxLength={256} autoComplete="new-password" value={fields.confirmPassword} onChange={event=>setFields({...fields,confirmPassword:event.target.value})} /></label>
      {error&&<div className="auth-error" role="alert">{error}</div>}
      {notice&&<p role="status">{notice}</p>}
      <button className="primary-button" disabled={busy}>{busy?'Accepting invitation…':'Accept invitation and join'}</button>
    </form>}
    <small className="auth-local-note">If the token is expired, ask your workspace administrator to send a new invitation.</small>
  </section></main>
}
