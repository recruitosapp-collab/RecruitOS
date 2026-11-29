import { useCallback, useEffect, useMemo, useState } from 'react'
import './IntegrationsPanel.css'

const SCOPE_OPTIONS = [
  ['clients:read', 'Clients', 'Leads & CRM'],
  ['requirements:read', 'Requirements', 'Requirements'],
  ['candidates:read', 'Candidates', 'Candidates'],
  ['candidates:pii:read', 'Candidate contact details', 'Candidates'],
  ['submissions:read', 'Submissions / pipeline', 'Candidates'],
  ['interviews:read', 'Interviews', 'Interviews'],
  ['placements:read', 'Placements', 'Placements'],
  ['invoices:read', 'Invoices', 'Invoices'],
  ['collections:read', 'Collections', 'Collections'],
  ['agreements:read', 'Agreements', 'Agreements'],
  ['recruiters:read', 'Recruiters', 'Recruiters'],
  ['vendors:read', 'Vendors', 'Vendors'],
]

async function integrationRequest(path, options = {}) {
  const headers = new Headers(options.headers || {})
  headers.set('Accept', 'application/json')
  if (options.body !== undefined) headers.set('Content-Type', 'application/json')
  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    const message = typeof body.error === 'string'
      ? body.error
      : body.error?.message || body.message
    if (response.status === 501) {
      throw new Error('API management is not enabled on this Worker yet. No key or webhook was created.')
    }
    throw new Error(message || 'RecruitOS integration request failed (HTTP ' + response.status + ').')
  }
  return body
}

function displayDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString()
}

export default function IntegrationsPanel({ user }) {
  const [tab, setTab] = useState('api')
  const [roles, setRoles] = useState([])
  const [keys, setKeys] = useState([])
  const [events, setEvents] = useState([])
  const [subscriptions, setSubscriptions] = useState([])
  const [deliveries, setDeliveries] = useState([])
  const [selectedSubscription, setSelectedSubscription] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [oneTimeSecret, setOneTimeSecret] = useState(null)
  const [keyForm, setKeyForm] = useState({
    name: '',
    roleId: '',
    scopes: ['clients:read'],
    rateLimitPerMinute: 60,
    expiresAt: '',
  })
  const [webhookForm, setWebhookForm] = useState({ name: '', url: '', events: [] })

  const refresh = useCallback(async () => {
    const [roleResult, keyResult, eventResult, subscriptionResult] = await Promise.all([
      integrationRequest('/api/integrations/roles'),
      integrationRequest('/api/integrations/api-keys'),
      integrationRequest('/api/integrations/webhooks/events'),
      integrationRequest('/api/integrations/webhooks'),
    ])
    const nextRoles = Array.isArray(roleResult.roles) ? roleResult.roles : []
    setRoles(nextRoles)
    setKeys(Array.isArray(keyResult.keys) ? keyResult.keys : [])
    setEvents(Array.isArray(eventResult.events) ? eventResult.events : [])
    setSubscriptions(Array.isArray(subscriptionResult.subscriptions) ? subscriptionResult.subscriptions : [])
    setKeyForm((current) => ({
      ...current,
      roleId: nextRoles.some((role) => role.id === current.roleId) ? current.roleId : nextRoles[0]?.id || '',
    }))
  }, [])

  useEffect(() => {
    if (!user?.isOwner) {
      setLoading(false)
      return
    }
    let active = true
    refresh()
      .catch((reason) => { if (active) setError(reason.message || 'Could not load integration settings.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [user?.isOwner, refresh])

  const selectedRole = useMemo(
    () => roles.find((role) => role.id === keyForm.roleId && role.active !== false),
    [roles, keyForm.roleId],
  )
  const availableScopes = useMemo(
    () => SCOPE_OPTIONS.filter(([, , module]) => selectedRole?.modules?.includes(module)),
    [selectedRole],
  )

  const perform = async (operation, action) => {
    setBusy(operation)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (reason) {
      setError(reason.message || 'The integration action failed.')
    } finally {
      setBusy('')
    }
  }

  const toggleScope = (scope, checked) => {
    setKeyForm((current) => {
      let scopes = current.scopes.filter((item) => item !== scope)
      if (checked) scopes.push(scope)
      if (scope === 'candidates:pii:read' && checked && !scopes.includes('candidates:read')) scopes.push('candidates:read')
      if (scope === 'candidates:read' && !checked) scopes = scopes.filter((item) => item !== 'candidates:pii:read')
      return { ...current, scopes }
    })
  }

  const createKey = (event) => {
    event.preventDefault()
    perform('create-key', async () => {
      const expiresAt = keyForm.expiresAt ? new Date(keyForm.expiresAt).toISOString() : null
      const result = await integrationRequest('/api/integrations/api-keys', {
        method: 'POST',
        body: JSON.stringify({
          name: keyForm.name,
          roleId: keyForm.roleId,
          scopes: keyForm.scopes,
          rateLimitPerMinute: Number(keyForm.rateLimitPerMinute),
          expiresAt,
        }),
      })
      if (result.token) setOneTimeSecret({ label: 'API key', value: result.token, warning: result.warning })
      setKeyForm((current) => ({ ...current, name: '', expiresAt: '' }))
      setNotice('API key created. Copy the secret now; it will not be shown again.')
      await refresh()
    })
  }

  const rotateKey = (key) => {
    if (!window.confirm('Rotate this API key? The existing key will be revoked immediately.')) return
    perform('rotate-key-' + key.id, async () => {
      const result = await integrationRequest('/api/integrations/api-keys/' + key.id + '/rotate', { method: 'POST' })
      if (result.token) setOneTimeSecret({ label: 'Replacement API key', value: result.token, warning: result.warning })
      setNotice('API key rotated. The previous key is revoked.')
      await refresh()
    })
  }

  const revokeKey = (key) => {
    if (!window.confirm('Revoke this API key? Existing integrations using it will stop working.')) return
    perform('revoke-key-' + key.id, async () => {
      await integrationRequest('/api/integrations/api-keys/' + key.id, { method: 'DELETE' })
      setNotice('API key revoked.')
      await refresh()
    })
  }

  const createWebhook = (event) => {
    event.preventDefault()
    perform('create-webhook', async () => {
      const result = await integrationRequest('/api/integrations/webhooks', {
        method: 'POST',
        body: JSON.stringify({
          name: webhookForm.name,
          url: webhookForm.url,
          events: webhookForm.events,
        }),
      })
      if (result.signingSecret) setOneTimeSecret({ label: 'Webhook signing secret', value: result.signingSecret, warning: result.warning })
      setWebhookForm({ name: '', url: '', events: [] })
      setNotice('Webhook subscription created. Copy its signing secret now; it will not be shown again.')
      await refresh()
    })
  }

  const rotateWebhook = (subscription) => {
    if (!window.confirm('Rotate this webhook signing secret? Update the receiver before the next delivery.')) return
    perform('rotate-webhook-' + subscription.id, async () => {
      const result = await integrationRequest('/api/integrations/webhooks/' + subscription.id + '/rotate-secret', { method: 'POST' })
      if (result.signingSecret) setOneTimeSecret({ label: 'Replacement webhook signing secret', value: result.signingSecret, warning: result.warning })
      setNotice('Webhook signing secret rotated.')
      await refresh()
    })
  }

  const revokeWebhook = (subscription) => {
    if (!window.confirm('Revoke this webhook subscription and cancel its queued deliveries?')) return
    perform('revoke-webhook-' + subscription.id, async () => {
      await integrationRequest('/api/integrations/webhooks/' + subscription.id, { method: 'DELETE' })
      setNotice('Webhook subscription revoked; queued deliveries were cancelled.')
      if (selectedSubscription === subscription.id) {
        setSelectedSubscription('')
        setDeliveries([])
      }
      await refresh()
    })
  }

  const testWebhook = (subscription) => {
    perform('test-webhook-' + subscription.id, async () => {
      const result = await integrationRequest('/api/integrations/webhooks/' + subscription.id + '/test', { method: 'POST' })
      setNotice('Test event queued (' + (Number(result.queued) || 0) + ' delivery rows). Queued does not mean delivered; automatic dispatch is a separate release gate.')
      await loadDeliveries(subscription.id)
    })
  }

  const loadDeliveries = async (subscriptionId) => {
    const result = await integrationRequest('/api/integrations/webhooks/' + subscriptionId + '/deliveries')
    setSelectedSubscription(subscriptionId)
    setDeliveries(Array.isArray(result.deliveries) ? result.deliveries : [])
  }

  const copySecret = async () => {
    if (!oneTimeSecret?.value) return
    try {
      await navigator.clipboard.writeText(oneTimeSecret.value)
      setNotice('Secret copied. Store it securely; RecruitOS will not show it again.')
    } catch {
      setNotice('Clipboard access is unavailable. Select the secret and copy it manually.')
    }
  }

  if (!user?.isOwner) {
    return <section className="panel integrations-panel"><h2>Owner access required</h2><p>Only the active workspace owner can manage API credentials and webhook subscriptions.</p></section>
  }

  if (loading) return <section className="panel integrations-panel"><p>Loading integration settings…</p></section>

  return (
    <div className="integrations-panel">
      <div className="integrations-intro">
        <div>
          <h2>API & Webhooks</h2>
          <p>Manage tenant-scoped API credentials and outbound event subscriptions.</p>
        </div>
        <button type="button" className="secondary-button" onClick={() => perform('refresh', refresh)} disabled={Boolean(busy)}>↻ Refresh</button>
      </div>

      <div className="integrations-release-note">
        <strong>Release status:</strong> API management remains behind the Worker feature flag. Use API keys only; the OAuth token issuer is not yet available. Webhook test events are queued only; automatic delivery requires the separately approved dispatcher and egress release.
      </div>

      {error && <div className="integrations-alert integrations-alert-error" role="alert">{error}</div>}
      {notice && <div className="integrations-alert integrations-alert-success" role="status">{notice}</div>}

      {oneTimeSecret && (
        <section className="integrations-secret" aria-live="polite">
          <div className="integrations-secret-heading">
            <strong>{oneTimeSecret.label} — shown once</strong>
            <button type="button" className="text-button" onClick={() => setOneTimeSecret(null)}>Dismiss</button>
          </div>
          <code>{oneTimeSecret.value}</code>
          <div className="integrations-secret-actions">
            <button type="button" className="primary-button" onClick={copySecret}>Copy secret</button>
            <span>{oneTimeSecret.warning || 'Store this value in your secret manager. It is not stored in the browser.'}</span>
          </div>
        </section>
      )}

      <div className="integrations-tabs" role="tablist" aria-label="Integration settings">
        <button type="button" role="tab" aria-selected={tab === 'api'} className={tab === 'api' ? 'active' : ''} onClick={() => setTab('api')}>API keys</button>
        <button type="button" role="tab" aria-selected={tab === 'webhooks'} className={tab === 'webhooks' ? 'active' : ''} onClick={() => setTab('webhooks')}>Webhooks</button>
      </div>

      {tab === 'api' ? (
        <div className="integrations-layout">
          <section className="panel">
            <div className="panel-heading"><div><h3>Create API key</h3><p>Read-only v1 scopes. Candidate contact fields require a separate scope.</p></div></div>
            <form className="integrations-form" onSubmit={createKey}>
              <label>Key name<input required maxLength={80} value={keyForm.name} onChange={(event) => setKeyForm({ ...keyForm, name: event.target.value })} placeholder="ERP reporting integration" /></label>
              <label>Workspace role<select required value={keyForm.roleId} onChange={(event) => setKeyForm({ ...keyForm, roleId: event.target.value, scopes: [] })}><option value="">Choose role</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
              <div className="integrations-scope-list">
                <strong>Scopes</strong>
                {availableScopes.map(([scope, label]) => (
                  <label key={scope} className="integrations-check">
                    <input type="checkbox" checked={keyForm.scopes.includes(scope)} onChange={(event) => toggleScope(scope, event.target.checked)} />
                    <span>{label} <small>{scope}</small></span>
                  </label>
                ))}
                {!availableScopes.length && <p>Select a role with at least one module permission.</p>}
              </div>
              <div className="integrations-form-row">
                <label>Requests per minute<input type="number" min="1" max="600" step="1" value={keyForm.rateLimitPerMinute} onChange={(event) => setKeyForm({ ...keyForm, rateLimitPerMinute: event.target.value })} /></label>
                <label>Expires at (optional)<input type="datetime-local" value={keyForm.expiresAt} onChange={(event) => setKeyForm({ ...keyForm, expiresAt: event.target.value })} /></label>
              </div>
              <button type="submit" className="primary-button" disabled={Boolean(busy) || !keyForm.name.trim() || !keyForm.roleId || !keyForm.scopes.length}>Create API key</button>
            </form>
          </section>

          <section className="panel">
            <div className="panel-heading"><div><h3>API credentials</h3><p>Raw secrets are never shown in this list.</p></div><span className="integrations-count">{keys.length}</span></div>
            {!keys.length ? <p className="integrations-muted">No API keys have been created for this workspace.</p> : (
              <div className="integrations-record-list">
                {keys.map((key) => (
                  <article className="integrations-record" key={key.id}>
                    <div className="integrations-record-main">
                      <strong>{key.name}</strong>
                      <code>{key.key_prefix}</code>
                      <span>{key.environment} · {key.scopes?.join(', ')}</span>
                      <small>Expires: {displayDate(key.expires_at)} · Last used: {displayDate(key.last_used_at)}</small>
                      {key.revoked_at && <em>Revoked {displayDate(key.revoked_at)}</em>}
                    </div>
                    <div className="integrations-record-actions">
                      <button type="button" className="secondary-button" onClick={() => rotateKey(key)} disabled={Boolean(busy) || Boolean(key.revoked_at)}>Rotate</button>
                      <button type="button" className="danger-button" onClick={() => revokeKey(key)} disabled={Boolean(busy) || Boolean(key.revoked_at)}>Revoke</button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="integrations-layout">
          <section className="panel">
            <div className="panel-heading"><div><h3>Create webhook</h3><p>Only approved HTTPS hosts on port 443 are accepted by the Worker policy.</p></div></div>
            <form className="integrations-form" onSubmit={createWebhook}>
              <label>Subscription name<input required maxLength={80} value={webhookForm.name} onChange={(event) => setWebhookForm({ ...webhookForm, name: event.target.value })} placeholder="Finance system events" /></label>
              <label>HTTPS endpoint<input required type="url" value={webhookForm.url} onChange={(event) => setWebhookForm({ ...webhookForm, url: event.target.value })} placeholder="https://hooks.example.com/recruitos" /></label>
              <div className="integrations-scope-list">
                <strong>Events</strong>
                {events.map((event) => (
                  <label key={event.type} className="integrations-check">
                    <input type="checkbox" checked={webhookForm.events.includes(event.type)} onChange={(inputEvent) => setWebhookForm((current) => ({
                      ...current,
                      events: inputEvent.target.checked
                        ? [...current.events, event.type]
                        : current.events.filter((item) => item !== event.type),
                    }))} />
                    <span>{event.type}<small>{event.description}</small></span>
                  </label>
                ))}
              </div>
              <button type="submit" className="primary-button" disabled={Boolean(busy) || !webhookForm.name.trim() || !webhookForm.url.trim() || !webhookForm.events.length}>Create webhook</button>
            </form>
          </section>

          <section className="panel">
            <div className="panel-heading"><div><h3>Webhook subscriptions</h3><p>Signing secrets are encrypted at rest and displayed once.</p></div><span className="integrations-count">{subscriptions.length}</span></div>
            {!subscriptions.length ? <p className="integrations-muted">No webhook subscriptions have been created.</p> : (
              <div className="integrations-record-list">
                {subscriptions.map((subscription) => (
                  <article className="integrations-record" key={subscription.id}>
                    <div className="integrations-record-main">
                      <strong>{subscription.name}</strong>
                      <code>{subscription.endpoint_url}</code>
                      <span>{subscription.environment} · {subscription.active ? 'Active' : 'Inactive'} · {subscription.event_types?.join(', ')}</span>
                      <small>Last delivery activity: {displayDate(subscription.last_delivery_at)} · Secret fingerprint: {subscription.secret_fingerprint?.slice(0, 12) || '—'}</small>
                      {subscription.revoked_at && <em>Revoked {displayDate(subscription.revoked_at)}</em>}
                    </div>
                    <div className="integrations-record-actions">
                      <button type="button" className="secondary-button" onClick={() => loadDeliveries(subscription.id).catch((reason) => setError(reason.message))} disabled={Boolean(busy)}>Deliveries</button>
                      <button type="button" className="secondary-button" onClick={() => testWebhook(subscription)} disabled={Boolean(busy) || !subscription.active}>Queue test</button>
                      <button type="button" className="secondary-button" onClick={() => rotateWebhook(subscription)} disabled={Boolean(busy) || !subscription.active}>Rotate secret</button>
                      <button type="button" className="danger-button" onClick={() => revokeWebhook(subscription)} disabled={Boolean(busy) || !subscription.active}>Revoke</button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            {selectedSubscription && (
              <div className="integrations-deliveries">
                <div className="panel-heading"><div><h3>Delivery history</h3><p>Metadata only; provider response bodies are not retained.</p></div></div>
                {!deliveries.length ? <p className="integrations-muted">No delivery records found.</p> : (
                  <div className="integrations-table-wrap">
                    <table className="integrations-table">
                      <thead><tr><th>Event</th><th>Status</th><th>Attempts</th><th>HTTP</th><th>Last error</th><th>Next attempt</th></tr></thead>
                      <tbody>{deliveries.map((delivery) => (
                        <tr key={delivery.id}>
                          <td>{delivery.event_type}</td>
                          <td>{delivery.status}</td>
                          <td>{delivery.attempt_count}</td>
                          <td>{delivery.last_http_status || '—'}</td>
                          <td>{delivery.last_error_code || '—'}</td>
                          <td>{displayDate(delivery.next_attempt_at)}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
