import { useState } from 'react'

export default function AuthGate({ setupRequired, onAuthenticated }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [fields, setFields] = useState({ name: '', email: '', password: '' })

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(setupRequired ? '/api/auth/setup' : '/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify(fields),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not sign in.')
      onAuthenticated(result.user)
    } catch (requestError) {
      setError(requestError.message || 'RecruitOS API is unavailable. Start it with npm run api.')
    } finally { setBusy(false) }
  }

  return <main className="auth-screen"><section className="auth-card"><div className="auth-brand"><span className="brand-mark">R</span><div><strong>RecruitOS</strong><small>Recruitment workspace</small></div></div><h1>{setupRequired ? 'Set up your workspace' : 'Welcome back'}</h1><p>{setupRequired ? 'Create the first admin account to protect this workspace.' : 'Sign in to continue to your workspace.'}</p><form onSubmit={submit}>{setupRequired && <label>Full name<input autoComplete="name" required value={fields.name} onChange={(event) => setFields({ ...fields, name: event.target.value })} /></label>}<label>Work email<input type="email" autoComplete="username" required value={fields.email} onChange={(event) => setFields({ ...fields, email: event.target.value })} /></label><label>Password<input type="password" autoComplete={setupRequired ? 'new-password' : 'current-password'} minLength={setupRequired ? 12 : undefined} required value={fields.password} onChange={(event) => setFields({ ...fields, password: event.target.value })} />{setupRequired && <small>Use at least 12 characters.</small>}</label>{error && <div className="auth-error" role="alert">{error}</div>}<button className="primary-button" disabled={busy}>{busy ? 'Please wait…' : setupRequired ? 'Create admin account' : 'Sign in'}</button></form><small className="auth-local-note">Local workspace sign-in · Your records stay in this browser.</small></section></main>
}
