import { useCallback, useEffect, useMemo, useState } from 'react'
import { createAiConsentRequestFingerprint, selectAiConsentIdempotencyKey } from './aiConsentIdempotency.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export default function AiConsentPanel({ candidates = [] }) {
  const [scope, setScope] = useState('tenant')
  const [subjectRef, setSubjectRef] = useState('')
  const [consentVersion, setConsentVersion] = useState('external-ai-processing-v1')
  const [evidenceRef, setEvidenceRef] = useState('')
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingRequest, setPendingRequest] = useState(null)
  const candidateOptions = useMemo(() => candidates.filter((item) => UUID.test(String(item?.id || ''))), [candidates])

  const loadStatus = useCallback(async () => {
    if (scope === 'candidate' && !UUID.test(subjectRef)) { setStatus(null); return }
    setError('')
    setStatus(null)
    try {
      const query = scope === 'candidate' ? '?subjectRef=' + encodeURIComponent(subjectRef) : ''
      const response = await fetch('/api/ai/consent' + query, { credentials: 'same-origin' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'AI consent status is unavailable.')
      setStatus(data.consent || null)
    } catch (loadError) { setStatus(null); setError(loadError.message || 'AI consent status is unavailable.') }
  }, [scope, subjectRef])

  useEffect(() => { loadStatus() }, [loadStatus])

  const recordConsent = async (action) => {
    if (scope === 'candidate' && !UUID.test(subjectRef)) { setError('Select a candidate with a valid RecruitOS ID.'); return }
    if (!/^[A-Za-z0-9._:-]{1,64}$/.test(consentVersion.trim())
      || !/^[A-Za-z0-9._:-]{3,128}$/.test(evidenceRef.trim())) {
      setError('Enter a consent version and a non-PII evidence reference (3–128 characters).')
      return
    }
    setBusy(true); setError(''); setNotice('')
    try {
      const mutation = {
        scope, subjectRef: scope === 'candidate' ? subjectRef : null, action,
        consentVersion: consentVersion.trim(), evidenceRef: evidenceRef.trim(),
      }
      const fingerprint = createAiConsentRequestFingerprint(mutation)
      const idempotencyKey = selectAiConsentIdempotencyKey(pendingRequest, fingerprint)
      setPendingRequest({ fingerprint, key: idempotencyKey })
      const body = {
        ...mutation, idempotencyKey,
        confirm: action === 'grant' ? 'RECORD_AI_CONSENT' : 'WITHDRAW_AI_CONSENT',
      }
      const response = await fetch('/api/ai/consent', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(body),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'AI consent could not be recorded.')
      setPendingRequest(null)
      setNotice(data.duplicate ? 'This consent action was already recorded.' : 'Consent status updated and audited.')
      await loadStatus()
    } catch (saveError) { setError(saveError.message || 'AI consent could not be recorded.') }
    finally { setBusy(false) }
  }

  const current = scope === 'tenant' ? status?.tenant : status?.candidate
  return <section className="panel ai-consent-panel" aria-labelledby="ai-consent-heading">
    <div className="workspace-module-heading">
      <div><h3 id="ai-consent-heading">External AI processing consent</h3><p>Owner-only consent status and audit controls. This records an existing consent; it does not collect consent from a candidate.</p></div>
      <div role="status">Workspace: {status?.tenant?.status || 'not recorded'}{scope === 'candidate' && <> · Candidate: {current?.status || 'not recorded'}</>}</div>
    </div>
    <p className="ai-setup-hint">Only record a grant after the applicable person or workspace has explicitly agreed to external AI processing. Use a document/reference ID, never the consent document contents or personal data. Withdrawing consent blocks subsequent Gemini processing for that scope.</p>
    <div className="crm-form-grid">
      <label>Consent scope<select value={scope} onChange={(event) => { setScope(event.target.value); setSubjectRef(''); setNotice('') }}><option value="tenant">Workspace</option><option value="candidate">Candidate</option></select></label>
      {scope === 'candidate' && <label>Candidate<select value={subjectRef} onChange={(event) => setSubjectRef(event.target.value)}><option value="">Select candidate</option>{candidateOptions.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.recordCode || candidate.name || candidate.id}</option>)}</select></label>}
      <label>Consent version<input value={consentVersion} onChange={(event) => setConsentVersion(event.target.value)} maxLength={64} /></label>
      <label className="form-wide">Evidence reference<input value={evidenceRef} onChange={(event) => setEvidenceRef(event.target.value)} maxLength={128} placeholder="Document ID or external reference; no personal data" /></label>
    </div>
    {error && <div className="document-error" role="alert">{error}</div>}
    {notice && <div className="integration-notice" role="status">{notice}</div>}
    <div className="crm-form-actions">
      <button type="button" className="primary-button" disabled={busy || (scope === 'candidate' && !subjectRef)} onClick={() => recordConsent('grant')}>{busy ? 'Saving…' : 'Record consent grant'}</button>
      <button type="button" className="secondary-button" disabled={busy || (scope === 'candidate' && !subjectRef)} onClick={() => recordConsent('withdraw')}>Withdraw consent</button>
      <button type="button" className="secondary-button" disabled={busy} onClick={loadStatus}>Refresh status</button>
    </div>
  </section>
}
