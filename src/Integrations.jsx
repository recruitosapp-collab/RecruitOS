import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  API_SCOPE_DEFINITIONS,
  integrationRequest,
  roleSupportsScope,
  validateApiKeyDraft,
  validateWebhookDraft,
} from './integrationsApi.js';
import './Integrations.css';
import DataMigrationPanel from './DataMigrationPanel.jsx';

const EMPTY_KEY = { name: '', roleId: '', scopes: [], expiresAt: '', rateLimitPerMinute: 60 };
const EMPTY_WEBHOOK = { name: '', url: '', events: [] };

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function errorMessage(error, fallback) {
  return error?.message || fallback;
}

function StatusPill({ children, tone = 'neutral' }) {
  return <span className={'integration-status integration-status-' + tone}>{children}</span>;
}

function SecretReveal({ secret, title, warning, onClose }) {
  const [copyState, setCopyState] = useState('');
  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.');
      await navigator.clipboard.writeText(secret);
      setCopyState('Copied. Store it securely now.');
    } catch {
      setCopyState('Select the value and copy it manually. It will not be shown again.');
    }
  };
  return (
    <section className="integration-secret" aria-live="polite">
      <div className="integration-secret-heading">
        <div><strong>{title}</strong><span>{warning}</span></div>
        <button type="button" className="integration-icon-button" onClick={onClose} aria-label="Close one-time secret">×</button>
      </div>
      <textarea aria-label={title} readOnly rows={3} value={secret} onFocus={(event) => event.target.select()} />
      <div className="integration-secret-actions">
        <button type="button" className="primary-button" onClick={copy}>Copy secret</button>
        <span>{copyState}</span>
      </div>
      <small>RecruitOS does not store the plaintext value in the browser's persistent storage. Closing this notice discards the only display.</small>
    </section>
  );
}

function IntegrationError({ children }) {
  return children ? <div className="integration-error" role="alert">{children}</div> : null;
}

export default function Integrations({ user }) {
  const [tab, setTab] = useState('api-keys');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [routeDisabled, setRouteDisabled] = useState(false);
  const [keys, setKeys] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [events, setEvents] = useState([]);
  const [roles, setRoles] = useState([]);
  const [keyError, setKeyError] = useState('');
  const [webhookError, setWebhookError] = useState('');
  const [rolesError, setRolesError] = useState('');
  const [keyDraft, setKeyDraft] = useState(EMPTY_KEY);
  const [webhookDraft, setWebhookDraft] = useState(EMPTY_WEBHOOK);
  const [keyFormError, setKeyFormError] = useState('');
  const [webhookFormError, setWebhookFormError] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [oneTimeSecret, setOneTimeSecret] = useState(null);
  const [selectedSubscription, setSelectedSubscription] = useState(null);
  const [deliveries, setDeliveries] = useState([]);
  const [deliveryError, setDeliveryError] = useState('');
  const [deliveryBusy, setDeliveryBusy] = useState(false);
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  const loadData = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    setKeyError('');
    setWebhookError('');
    setRolesError('');
    const results = await Promise.allSettled([
      integrationRequest('/api/integrations/api-keys'),
      integrationRequest('/api/integrations/webhooks'),
      integrationRequest('/api/integrations/webhooks/events'),
      integrationRequest('/api/integrations/roles').then((result) => result.roles || []),
    ]);
    if (!activeRef.current) return;
    const [keyResult, webhookResult, eventResult, roleResult] = results;
    if (keyResult.status === 'fulfilled') setKeys(Array.isArray(keyResult.value.keys) ? keyResult.value.keys : []);
    else setKeyError(errorMessage(keyResult.reason, 'API keys could not be loaded.'));
    if (webhookResult.status === 'fulfilled') setSubscriptions(Array.isArray(webhookResult.value.subscriptions) ? webhookResult.value.subscriptions : []);
    else setWebhookError(errorMessage(webhookResult.reason, 'Webhook subscriptions could not be loaded.'));
    if (eventResult.status === 'fulfilled') setEvents(Array.isArray(eventResult.value.events) ? eventResult.value.events : []);
    else if (webhookResult.status === 'fulfilled') setWebhookError(errorMessage(eventResult.reason, 'Webhook event registry could not be loaded.'));
    if (roleResult.status === 'fulfilled') setRoles(Array.isArray(roleResult.value) ? roleResult.value.filter((role) => role?.active !== false) : []);
    else setRolesError(errorMessage(roleResult.reason, 'Workspace roles could not be loaded.'));
    setRouteDisabled(
      [keyResult, webhookResult, eventResult].every((result) => result.status === 'rejected' && result.reason?.status === 501),
    );
    if (!quiet) setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const selectedRole = useMemo(() => roles.find((role) => role.id === keyDraft.roleId) || null, [roles, keyDraft.roleId]);

  const toggleScope = (scope, checked) => {
    setKeyDraft((current) => {
      const next = new Set(current.scopes);
      if (checked) next.add(scope);
      else next.delete(scope);
      if (!checked && scope === 'candidates:read') next.delete('candidates:pii:read');
      return { ...current, scopes: [...next] };
    });
    setKeyFormError('');
  };

  const createKey = async (event) => {
    event.preventDefault();
    const validation = validateApiKeyDraft(keyDraft);
    if (validation.error) { setKeyFormError(validation.error); return; }
    setKeyBusy(true);
    setKeyFormError('');
    setNotice('');
    try {
      const result = await integrationRequest('/api/integrations/api-keys', { method: 'POST', body: validation.value });
      if (typeof result.token !== 'string' || !result.token.startsWith('ros_')) throw new Error('The API did not return a valid one-time credential.');
      setOneTimeSecret({ title: 'New API key', secret: result.token, warning: result.warning || 'Copy this token now. It will not be shown again.' });
      setKeyDraft(EMPTY_KEY);
      setNotice('API key created. Its plaintext token is shown only in the one-time panel.');
      await loadData(true);
    } catch (error) {
      setKeyFormError(errorMessage(error, 'API key could not be created.'));
    } finally {
      setKeyBusy(false);
    }
  };

  const rotateKey = async (key) => {
    if (!window.confirm('Rotate this API key? The existing key will be revoked immediately. Copy the replacement token when it appears.')) return;
    setKeyBusy(true);
    setKeyError('');
    try {
      const result = await integrationRequest('/api/integrations/api-keys/' + encodeURIComponent(key.id) + '/rotate', { method: 'POST' });
      if (typeof result.token !== 'string' || !result.token.startsWith('ros_')) throw new Error('The API did not return a valid replacement token.');
      setOneTimeSecret({ title: 'Rotated API key', secret: result.token, warning: result.warning || 'Copy this token now. It will not be shown again.' });
      setNotice('The previous API key was revoked and a replacement was created.');
      await loadData(true);
    } catch (error) {
      setKeyError(errorMessage(error, 'API key could not be rotated.'));
    } finally {
      setKeyBusy(false);
    }
  };

  const revokeKey = async (key) => {
    if (!window.confirm('Revoke API key "' + key.name + '"? Requests using it will stop working immediately.')) return;
    setKeyBusy(true);
    setKeyError('');
    try {
      await integrationRequest('/api/integrations/api-keys/' + encodeURIComponent(key.id), { method: 'DELETE' });
      setNotice('API key revoked.');
      await loadData(true);
    } catch (error) {
      setKeyError(errorMessage(error, 'API key could not be revoked.'));
    } finally {
      setKeyBusy(false);
    }
  };

  const createWebhook = async (event) => {
    event.preventDefault();
    const chosenEvents = [...new Set([...webhookDraft.events, 'test.ping'])];
    const validation = validateWebhookDraft({ ...webhookDraft, events: chosenEvents });
    if (validation.error) { setWebhookFormError(validation.error); return; }
    setWebhookBusy(true);
    setWebhookFormError('');
    setNotice('');
    try {
      const result = await integrationRequest('/api/integrations/webhooks', { method: 'POST', body: validation.value });
      if (typeof result.signingSecret !== 'string' || result.signingSecret.length < 32) throw new Error('The API did not return a valid one-time signing secret.');
      setOneTimeSecret({ title: 'New webhook signing secret', secret: result.signingSecret, warning: result.warning || 'Copy this signing secret now. It will not be shown again.' });
      setWebhookDraft(EMPTY_WEBHOOK);
      setNotice('Webhook subscription created. The test.ping event is included for endpoint verification.');
      await loadData(true);
    } catch (error) {
      setWebhookFormError(errorMessage(error, 'Webhook subscription could not be created.'));
    } finally {
      setWebhookBusy(false);
    }
  };

  const rotateWebhookSecret = async (subscription) => {
    if (!window.confirm('Rotate the signing secret for "' + subscription.name + '"? Receivers must use the new secret for future deliveries.')) return;
    setWebhookBusy(true);
    setWebhookError('');
    try {
      const result = await integrationRequest('/api/integrations/webhooks/' + encodeURIComponent(subscription.id) + '/rotate-secret', { method: 'POST' });
      if (typeof result.signingSecret !== 'string' || result.signingSecret.length < 32) throw new Error('The API did not return a valid replacement signing secret.');
      setOneTimeSecret({ title: 'Rotated webhook signing secret', secret: result.signingSecret, warning: result.warning || 'Copy this signing secret now. It will not be shown again.' });
      setNotice('Webhook signing secret rotated. Update the receiving endpoint now.');
      await loadData(true);
    } catch (error) {
      setWebhookError(errorMessage(error, 'Webhook signing secret could not be rotated.'));
    } finally {
      setWebhookBusy(false);
    }
  };

  const testWebhook = async (subscription) => {
    setWebhookBusy(true);
    setWebhookError('');
    try {
      const result = await integrationRequest('/api/integrations/webhooks/' + encodeURIComponent(subscription.id) + '/test', { method: 'POST' });
      setNotice('Test event queued (' + (Number(result.queued) || 0) + ' delivery). Delivery is asynchronous; refresh the log to see its result.');
      await loadDeliveries(subscription);
    } catch (error) {
      setWebhookError(errorMessage(error, 'Test event could not be queued.'));
    } finally {
      setWebhookBusy(false);
    }
  };

  const revokeWebhook = async (subscription) => {
    if (!window.confirm('Disable webhook subscription "' + subscription.name + '"? Pending deliveries will no longer be sent.')) return;
    setWebhookBusy(true);
    setWebhookError('');
    try {
      await integrationRequest('/api/integrations/webhooks/' + encodeURIComponent(subscription.id), { method: 'DELETE' });
      setNotice('Webhook subscription revoked.');
      if (selectedSubscription?.id === subscription.id) { setSelectedSubscription(null); setDeliveries([]); }
      await loadData(true);
    } catch (error) {
      setWebhookError(errorMessage(error, 'Webhook subscription could not be revoked.'));
    } finally {
      setWebhookBusy(false);
    }
  };

  const loadDeliveries = async (subscription) => {
    setSelectedSubscription(subscription);
    setDeliveryBusy(true);
    setDeliveryError('');
    try {
      const result = await integrationRequest('/api/integrations/webhooks/' + encodeURIComponent(subscription.id) + '/deliveries');
      setDeliveries(Array.isArray(result.deliveries) ? result.deliveries : []);
    } catch (error) {
      setDeliveryError(errorMessage(error, 'Delivery history could not be loaded.'));
      setDeliveries([]);
    } finally {
      setDeliveryBusy(false);
    }
  };

  if (!user?.isOwner) {
    return <section className="panel integrations-page"><div className="integration-empty"><strong>Owner access required</strong><span>Only the workspace owner can manage API credentials and webhook subscriptions.</span></div></section>;
  }

  return (
    <div className="integrations-page">
      <div className="integration-overview panel">
        <div className="integration-overview-copy">
          <span className="integration-eyebrow">EXTERNAL ACCESS</span>
          <h2>Integrations</h2>
          <p>Manage tenant-scoped API credentials and event delivery. Raw secrets are displayed once and are never recoverable from this screen.</p>
        </div>
        <div className="integration-overview-meta">
          <StatusPill tone="info">Public API v1</StatusPill>
          <span>/api/v1</span>
          <a href="https://github.com/recruitosapp-collab/RecruitOS/blob/main/docs/RecruitOS-Public-API-and-Webhooks.md" target="_blank" rel="noreferrer">Integration guide ↗</a>
          <a href="https://github.com/recruitosapp-collab/RecruitOS/blob/main/docs/openapi/recruitos-v1.yaml" target="_blank" rel="noreferrer">OpenAPI 3.1 ↗</a>
        </div>
      </div>

      {routeDisabled && <div className="integration-disabled" role="status"><strong>Worker integration routes are disabled.</strong><span>The API management feature flag is off. No key or subscription actions are available until the Cloudflare Worker route and database migrations pass staging acceptance.</span></div>}
      {notice && <div className="integration-notice" role="status">{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss notice">×</button></div>}
      {oneTimeSecret && <SecretReveal title={oneTimeSecret.title} secret={oneTimeSecret.secret} warning={oneTimeSecret.warning} onClose={() => setOneTimeSecret(null)} />}

      <div className="integration-tabs" role="tablist" aria-label="Integration settings">
        <button type="button" role="tab" aria-selected={tab === 'api-keys'} className={tab === 'api-keys' ? 'active' : ''} onClick={() => setTab('api-keys')}>API keys</button>
        <button type="button" role="tab" aria-selected={tab === 'webhooks'} className={tab === 'webhooks' ? 'active' : ''} onClick={() => setTab('webhooks')}>Webhooks</button>
        <button type="button" role="tab" aria-selected={tab === 'data-migration'} className={tab === 'data-migration' ? 'active' : ''} onClick={() => setTab('data-migration')}>Data Migration</button>
        <button type="button" role="tab" aria-selected={tab === 'security'} className={tab === 'security' ? 'active' : ''} onClick={() => setTab('security')}>Security & docs</button>
        <button type="button" className="integration-refresh" onClick={() => loadData(true)} disabled={refreshing || loading}>↻ Refresh</button>
      </div>

      {loading ? <div className="panel integration-loading">Loading integration settings…</div> : (
        <>
          {tab === 'api-keys' && (
            <div className="integration-layout">
              <section className="panel integration-form-panel">
                <div className="integration-section-heading"><div><h3>Create API key</h3><p>Choose a role, read scopes and an optional expiry.</p></div><StatusPill tone="info">Owner only</StatusPill></div>
                <IntegrationError>{keyError}</IntegrationError>
                <IntegrationError>{rolesError}</IntegrationError>
                <form onSubmit={createKey} className="integration-form">
                  <label>Key name<input value={keyDraft.name} maxLength={80} onChange={(event) => setKeyDraft((value) => ({ ...value, name: event.target.value }))} placeholder="e.g. HR reporting connector" required /></label>
                  <label>Workspace role<select value={keyDraft.roleId} onChange={(event) => setKeyDraft((value) => ({ ...value, roleId: event.target.value, scopes: value.scopes.filter((scope) => roleSupportsScope(roles.find((role) => role.id === event.target.value), scope)) }))} required><option value="">Choose a role</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
                  <div className="integration-field-label">Read scopes</div>
                  <div className="integration-scope-grid">
                    {API_SCOPE_DEFINITIONS.map((item) => {
                      const roleAllowed = roleSupportsScope(selectedRole, item.scope);
                      const dependencyMissing = item.requires && !keyDraft.scopes.includes(item.requires);
                      return <label key={item.scope} className={'integration-scope-option ' + (item.sensitive ? 'sensitive' : '') + ((!roleAllowed || dependencyMissing) ? ' disabled' : '')}>
                        <input type="checkbox" checked={keyDraft.scopes.includes(item.scope)} disabled={!roleAllowed || Boolean(dependencyMissing)} onChange={(event) => toggleScope(item.scope, event.target.checked)} />
                        <span><strong>{item.label}</strong><small>{item.scope}{item.sensitive ? ' · sensitive' : ''}</small></span>
                      </label>;
                    })}
                  </div>
                  <div className="integration-form-row">
                    <label>Expires at (optional)<input type="datetime-local" value={keyDraft.expiresAt} onChange={(event) => setKeyDraft((value) => ({ ...value, expiresAt: event.target.value }))} /></label>
                    <label>Requests per minute<input type="number" min="1" max="600" step="1" value={keyDraft.rateLimitPerMinute} onChange={(event) => setKeyDraft((value) => ({ ...value, rateLimitPerMinute: event.target.value }))} /></label>
                  </div>
                  <IntegrationError>{keyFormError}</IntegrationError>
                  <button type="submit" className="primary-button" disabled={keyBusy || routeDisabled || !roles.length || !keyDraft.scopes.length}>{keyBusy ? 'Creating…' : 'Create API key'}</button>
                </form>
              </section>
              <section className="panel integration-list-panel">
                <div className="integration-section-heading"><div><h3>Issued credentials</h3><p>Only prefixes and metadata are retained here. Full tokens are never listed.</p></div><span className="integration-count">{keys.length}</span></div>
                <IntegrationError>{keyError}</IntegrationError>
                {!keys.length ? <div className="integration-empty"><strong>No API keys</strong><span>Create a scoped credential when the Worker integration route is enabled.</span></div> : keys.map((key) => {
                  const expired = key.expires_at && Date.parse(key.expires_at) <= Date.now();
                  const revoked = Boolean(key.revoked_at);
                  const status = revoked ? 'Revoked' : expired ? 'Expired' : 'Active';
                  const roleName = roles.find((role) => role.id === key.role_id)?.name || key.role_id || '—';
                  return <article className="integration-record" key={key.id}>
                    <div className="integration-record-main"><div><strong>{key.name}</strong><span className="integration-mono">{key.key_prefix}…</span></div><StatusPill tone={status === 'Active' ? 'success' : 'muted'}>{status}</StatusPill></div>
                    <div className="integration-meta-grid"><span>Role <strong>{roleName}</strong></span><span>Environment <strong>{key.environment || '—'}</strong></span><span>Rate limit <strong>{key.rate_limit_per_minute || '—'} / min</strong></span><span>Expires <strong>{formatDate(key.expires_at)}</strong></span><span>Last used <strong>{formatDate(key.last_used_at)}</strong></span><span>Created <strong>{formatDate(key.created_at)}</strong></span></div>
                    <div className="integration-scope-tags">{(key.scopes || []).map((scope) => <span key={scope}>{scope}</span>)}</div>
                    <div className="integration-record-actions">
                      <button type="button" className="secondary-button" disabled={keyBusy || status !== 'Active' || key.credential_type === 'oauth_access_token'} onClick={() => rotateKey(key)}>Rotate</button>
                      <button type="button" className="danger-button" disabled={keyBusy || revoked} onClick={() => revokeKey(key)}>Revoke</button>
                    </div>
                  </article>;
                })}
              </section>
            </div>
          )}

          {tab === 'webhooks' && (
            <div className="integration-layout">
              <section className="panel integration-form-panel">
                <div className="integration-section-heading"><div><h3>Register webhook</h3><p>Send selected lifecycle events to a verified HTTPS endpoint.</p></div><StatusPill tone="info">Owner only</StatusPill></div>
                <IntegrationError>{webhookError}</IntegrationError>
                <form onSubmit={createWebhook} className="integration-form">
                  <label>Subscription name<input value={webhookDraft.name} maxLength={80} onChange={(event) => setWebhookDraft((value) => ({ ...value, name: event.target.value }))} placeholder="e.g. ERP event receiver" required /></label>
                  <label>HTTPS endpoint<input type="url" value={webhookDraft.url} onChange={(event) => setWebhookDraft((value) => ({ ...value, url: event.target.value }))} placeholder="https://hooks.yourdomain.com/recruitos" required /></label>
                  <div className="integration-field-label">Event types <small>Choose up to 19; test.ping is included automatically.</small></div>
                  <div className="integration-event-grid">
                    {events.filter((item) => item.type !== 'test.ping').map((item) => <label key={item.type} className="integration-event-option">
                      <input type="checkbox" checked={webhookDraft.events.includes(item.type)} disabled={!webhookDraft.events.includes(item.type) && webhookDraft.events.length >= 19} onChange={(event) => setWebhookDraft((value) => ({ ...value, events: event.target.checked ? [...value.events, item.type] : value.events.filter((type) => type !== item.type) }))} />
                      <span><strong>{item.type}</strong><small>{item.description}</small></span>
                    </label>)}
                  </div>
                  <IntegrationError>{webhookFormError}</IntegrationError>
                  <button type="submit" className="primary-button" disabled={webhookBusy || routeDisabled || !events.length}>{webhookBusy ? 'Registering…' : 'Register webhook'}</button>
                </form>
                <div className="integration-warning"><strong>Outbound security gate</strong><span>HTTPS and port validation are enforced by the Worker. DNS-rebinding protection and production egress allowlisting are still release gates; keep webhook delivery disabled until those controls are accepted.</span></div>
              </section>
              <section className="panel integration-list-panel">
                <div className="integration-section-heading"><div><h3>Webhook subscriptions</h3><p>Environment-bound endpoints and metadata-only delivery logs.</p></div><span className="integration-count">{subscriptions.length}</span></div>
                <IntegrationError>{webhookError}</IntegrationError>
                {!subscriptions.length ? <div className="integration-empty"><strong>No webhook subscriptions</strong><span>Subscriptions will appear here after the owner creates one.</span></div> : subscriptions.map((subscription) => (
                  <article className="integration-record" key={subscription.id}>
                    <div className="integration-record-main"><div><strong>{subscription.name}</strong><span className="integration-endpoint">{subscription.endpoint_url}</span></div><StatusPill tone={subscription.active && !subscription.revoked_at ? 'success' : 'muted'}>{subscription.active && !subscription.revoked_at ? 'Active' : 'Revoked'}</StatusPill></div>
                    <div className="integration-meta-grid"><span>Environment <strong>{subscription.environment || '—'}</strong></span><span>Created <strong>{formatDate(subscription.created_at)}</strong></span><span>Last delivery <strong>{formatDate(subscription.last_delivery_at)}</strong></span><span>Secret fingerprint <strong className="integration-mono">{String(subscription.secret_fingerprint || '').slice(0, 12) || '—'}…</strong></span></div>
                    <div className="integration-scope-tags">{(subscription.event_types || []).map((type) => <span key={type}>{type}</span>)}</div>
                    <div className="integration-record-actions">
                      <button type="button" className="secondary-button" disabled={webhookBusy || !subscription.active || Boolean(subscription.revoked_at)} onClick={() => testWebhook(subscription)}>Send test event</button>
                      <button type="button" className="secondary-button" disabled={webhookBusy || !subscription.active || Boolean(subscription.revoked_at)} onClick={() => rotateWebhookSecret(subscription)}>Rotate secret</button>
                      <button type="button" className="secondary-button" disabled={deliveryBusy} onClick={() => loadDeliveries(subscription)}>Delivery log</button>
                      <button type="button" className="danger-button" disabled={webhookBusy || !subscription.active || Boolean(subscription.revoked_at)} onClick={() => revokeWebhook(subscription)}>Revoke</button>
                    </div>
                  </article>
                ))}
                {selectedSubscription && <section className="integration-deliveries">
                  <div className="integration-section-heading"><div><h3>Delivery history · {selectedSubscription.name}</h3><p>Response metadata only; receiver bodies and secrets are never displayed.</p></div><button type="button" className="secondary-button" onClick={() => loadDeliveries(selectedSubscription)} disabled={deliveryBusy}>Refresh log</button></div>
                  <IntegrationError>{deliveryError}</IntegrationError>
                  {deliveryBusy ? <span>Loading delivery history…</span> : !deliveries.length ? <div className="integration-empty"><strong>No delivery attempts yet</strong><span>New events appear after the scheduled Worker claims the outbox.</span></div> : <div className="integration-table-wrap"><table className="integration-table"><thead><tr><th>Event</th><th>Status</th><th>Attempts</th><th>HTTP</th><th>Last error</th><th>Next attempt</th><th>Delivered</th></tr></thead><tbody>{deliveries.map((delivery) => <tr key={delivery.id}><td>{delivery.event_type}<small>{delivery.event_id}</small></td><td>{delivery.status}</td><td>{delivery.attempt_count}<details className="integration-attempt-details"><summary>View attempts</summary><ul>{(delivery.attempts || []).map((attempt) => <li key={attempt.attempt_number}>#{attempt.attempt_number} · {formatDate(attempt.attempted_at)} · HTTP {attempt.response_status || '—'} · {attempt.error_code || 'no error code'} · {attempt.duration_ms || 0} ms</li>)}</ul></details></td><td>{delivery.last_http_status || '—'}</td><td>{delivery.last_error_code || '—'}</td><td>{formatDate(delivery.next_attempt_at)}</td><td>{formatDate(delivery.delivered_at)}</td></tr>)}</tbody></table></div>}
                </section>}
              </section>
            </div>
          )}

          {tab === 'data-migration' && <DataMigrationPanel user={user} />}

          {tab === 'security' && (
            <div className="integration-security-grid">
              <section className="panel"><h3>Authentication & scopes</h3><ul><li>Bearer API keys use 256-bit random secrets; only SHA-256 hashes are stored.</li><li>Credentials are bound to one tenant, environment, workspace role and allowlisted scopes.</li><li>Candidate contact fields require the separate <code>candidates:pii:read</code> scope.</li><li>Per-key rate limits are enforced atomically by the database. A failed limiter check blocks the request.</li><li>OAuth-style opaque bearer introspection exists; OAuth token issuance and authorization-server flows are not implemented yet.</li></ul></section>
              <section className="panel"><h3>Webhook delivery</h3><ul><li>Signing secrets are AES-GCM encrypted at rest and revealed only on create/rotation.</li><li>HMAC-SHA256 signatures include the timestamp, stable delivery ID and exact payload bytes.</li><li>Receivers should reject timestamps outside a five-minute window and deduplicate event/delivery IDs.</li><li>Retries use bounded exponential backoff; response bodies are discarded and only safe metadata is retained.</li><li>Production and Preview subscriptions are isolated by the trusted Worker environment.</li></ul></section>
              <section className="panel integration-security-wide"><h3>Release readiness</h3><p>The public API and webhook routes are default-off. Do not create production credentials or subscriptions until disposable PostgreSQL replay, two-tenant authorization, environment isolation, webhook receiver tests and outbound egress/DNS controls pass.</p><p>Initial public API v1 is read-only. No write scopes are issued until each ATS/CRM domain has transactional persistence, idempotency, consent/ownership checks and audit coverage.</p></section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
