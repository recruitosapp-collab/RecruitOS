import { useState } from 'react'

export default function AuthGate({ setupRequired, onAuthenticated }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState(setupRequired ? 'setup' : 'login')
  const [fields, setFields] = useState({ name: '', email: '', password: '', setupToken: '' })
  const isSetup = mode === 'setup'

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(isSetup ? '/api/auth/setup' : '/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify(fields),
      })
      const result = await response.json().catch(() => null)
      if (!result) throw new Error('RecruitOS API did not return a valid response. Check the backend connection.')
      if (!response.ok) throw new Error(result.error || (isSetup ? 'Could not create the admin account.' : 'Could not sign in.'))
      onAuthenticated(result.user)
    } catch (requestError) {
      setError(requestError.message || 'RecruitOS API is unavailable. Start it with npm run api.')
    } finally { setBusy(false) }
  }

  const switchMode = (nextMode) => {
    setMode(nextMode)
    setError('')
  }

  return <main className="auth-screen"><section className="auth-card"><div className="auth-brand"><span className="brand-mark">R</span><div><strong>RecruitOS</strong><small>Recruitment workspace</small></div></div><h1>{isSetup ? 'Set up your workspace' : 'Welcome back'}</h1><p>{isSetup ? 'Create the first admin account to protect this workspace.' : 'Sign in to continue to your workspace.'}</p><form onSubmit={submit}>{isSetup && <label>Full name<input autoComplete="name" required value={fields.name} onChange={(event) => setFields({ ...fields, name: event.target.value })} /></label>}<label>Work email<input type="email" autoComplete="username" required value={fields.email} onChange={(event) => setFields({ ...fields, email: event.target.value })} /></label><label>Password<input type="password" autoComplete={isSetup ? 'new-password' : 'current-password'} minLength={isSetup ? 12 : undefined} required value={fields.password} onChange={(event) => setFields({ ...fields, password: event.target.value })} />{isSetup && <small>Use at least 12 characters.</small>}</label>{isSetup && <label>Owner setup code<input type="password" autoComplete="off" required value={fields.setupToken} onChange={(event) => setFields({ ...fields, setupToken: event.target.value })} /><small>Use the one-time code configured for this workspace.</small></label>}{error && <div className="auth-error" role="alert">{error}</div>}<button className="primary-button" disabled={busy}>{busy ? 'Please wait…' : isSetup ? 'Create admin account' : 'Sign in'}</button></form>{setupRequired && <button type="button" className="auth-mode-switch" onClick={() => switchMode(isSetup ? 'login' : 'setup')}>{isSetup ? 'Already set up? Sign in' : 'First-time setup? Create admin account'}</button>}<small className="auth-local-note">Recruitment workspace sign-in</small></section></main>
}
