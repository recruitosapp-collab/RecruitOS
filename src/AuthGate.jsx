import { useState } from 'react'

export default function AuthGate({ setupRequired, onAuthenticated }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [fields, setFields] = useState({ name: '', email: '', password: '', setupToken: '', workspaceSlug: '' })

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (!setupRequired && fields.workspaceSlug.trim()) {
        const lookup = await fetch('/api/tenant/resolve?slug=' + encodeURIComponent(fields.workspaceSlug.trim().toLowerCase()), { credentials: 'same-origin' })
        const tenantResult = await lookup.json().catch(() => ({}))
        if (!lookup.ok) throw new Error(tenantResult.error || 'Workspace could not be found.')
        localStorage.setItem('recruitos-tenant-id', tenantResult.tenant.id)
      } else if (!setupRequired) {
        localStorage.removeItem('recruitos-tenant-id')
      }
      const response = await fetch(setupRequired ? '/api/auth/setup' : '/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify(fields),
      })
      const result = await response.json().catch(() => null)
      if (!result) throw new Error('RecruitOS API did not return a valid response. Check the backend connection.')
      if (!response.ok) throw new Error(result.error || 'Could not sign in.')
      onAuthenticated(result.user)
    } catch (requestError) {
      setError(requestError.message || 'RecruitOS API is unavailable. Start it with npm run api.')
    } finally { setBusy(false) }
  }

  return <main className="auth-screen"><section className="auth-card"><div className="auth-brand"><span className="brand-mark">R</span><div><strong>RecruitOS</strong><small>Recruitment workspace</small></div></div><h1>{setupRequired ? 'Set up your workspace' : 'Welcome back'}</h1><p>{setupRequired ? 'Create the RecruitOS platform administrator account. Agency/customer accounts will be provisioned separately.' : 'Sign in to continue to your workspace.'}</p><form onSubmit={submit}>{!setupRequired && <label>Workspace slug<input autoComplete="organization" value={fields.workspaceSlug} onChange={(event) => setFields({ ...fields, workspaceSlug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} placeholder="your-agency" /><small>Enter your workspace slug. Platform administrators may leave this blank.</small></label>}{setupRequired && <label>Full name<input autoComplete="name" required value={fields.name} onChange={(event) => setFields({ ...fields, name: event.target.value })} /></label>}<label>Work email<input type="email" autoComplete="username" required value={fields.email} onChange={(event) => setFields({ ...fields, email: event.target.value })} /></label><label>Password<input type="password" autoComplete={setupRequired ? 'new-password' : 'current-password'} minLength={setupRequired ? 12 : undefined} required value={fields.password} onChange={(event) => setFields({ ...fields, password: event.target.value })} />{setupRequired && <small>Use at least 12 characters.</small>}</label>{setupRequired && <label>Owner setup code<input type="password" autoComplete="off" required value={fields.setupToken} onChange={(event) => setFields({ ...fields, setupToken: event.target.value })} /><small>Use the one-time code configured for this workspace.</small></label>}{error && <div className="auth-error" role="alert">{error}</div>}<button className="primary-button" disabled={busy}>{busy ? 'Please wait…' : setupRequired ? 'Create platform admin account' : 'Sign in'}</button></form><small className="auth-local-note">Recruitment workspace sign-in</small></section></main>
}
