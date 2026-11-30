import { useEffect, useState } from 'react'

function dateLabel(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-IN', { dateStyle: 'medium' })
}

function paiseLabel(value) {
  if (value === null || value === undefined) return 'Not configured'
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value) / 100)
}

function paiseInput(value) {
  if (value === null || value === undefined) return ''
  return (Number(value) / 100).toFixed(2).replace(/\.00$/, '')
}

function parseRupeesToPaise(value) {
  const input = String(value ?? '').trim()
  if (!input) return null
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(input)) throw new Error('Enter a non-negative INR amount with up to two decimal places.')
  const [whole, fraction = ''] = input.split('.')
  const result = Number(whole) * 100 + Number((fraction + '00').slice(0, 2))
  if (!Number.isSafeInteger(result) || result > 100000000000) throw new Error('The plan price is outside the supported range.')
  return result
}


const plans = ['free', 'starter', 'growth', 'professional', 'enterprise']
const features = [
  ['crm', 'CRM'], ['agreements', 'Agreements'], ['requirements', 'Requirements'],
  ['ats', 'Candidate ATS'], ['interviews', 'Interviews'], ['placements', 'Placements'],
  ['invoices', 'Invoices'], ['collections', 'Collections'], ['recruiterManagement', 'Recruiter Management'],
  ['vendorManagement', 'Vendor Management'], ['hierarchy', 'Hierarchy'], ['rolePermissions', 'Role Permissions'],
  ['reports', 'Reports'], ['exports', 'Exports'], ['bulkOperations', 'Bulk Operations'], ['automation', 'Automation'],
]

export default function PlatformAdmin() {
  const [workspaces, setWorkspaces] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedDetails, setSelectedDetails] = useState(null)
  const [controls, setControls] = useState(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [detailsError, setDetailsError] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const [actionMessage, setActionMessage] = useState('')
  const [planId, setPlanId] = useState('free')
  const [trialDays, setTrialDays] = useState(7)
  const [creditDelta, setCreditDelta] = useState(100)
  const [reason, setReason] = useState('')
  const [featureDraft, setFeatureDraft] = useState({})
  const [auditEvents, setAuditEvents] = useState([])
  const [auditLoading, setAuditLoading] = useState(false)
  const [planCatalogue, setPlanCatalogue] = useState({ plans: [], versions: [], businessOwnerApprovalProvisioned: false })
  const [planCatalogueLoading, setPlanCatalogueLoading] = useState(false)
  const [planCatalogueBusy, setPlanCatalogueBusy] = useState(false)
  const [planCatalogueError, setPlanCatalogueError] = useState('')
  const [planCatalogueMessage, setPlanCatalogueMessage] = useState('')
  const [selectedPlanVersion, setSelectedPlanVersion] = useState(null)
  const [planValidation, setPlanValidation] = useState(null)
  const [planDraft, setPlanDraft] = useState({
    planId: '',
    displayName: '',
    monthlyPriceInr: '',
    annualPriceInr: '',
    includedAiCredits: '0',
    trialDays: '0',
    enforcementEnabled: true,
    isPublic: false,
    signupEnabled: false,
    effectiveAt: '',
    entitlementsText: '{"features":{},"limits":{}}',
    reason: '',
  })

  const load = async () => {
    setLoading(true); setError('')
    try {
      const response = await fetch('/api/platform-admin/workspaces', { credentials: 'same-origin' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load platform workspaces.')
      setWorkspaces(result.workspaces || [])
    } catch (err) { setError(err.message || 'Could not load platform workspaces.') }
    finally { setLoading(false) }
  }

  const loadPlanCatalogue = async () => {
    setPlanCatalogueLoading(true)
    setPlanCatalogueError('')
    try {
      const response = await fetch('/api/platform-admin/plan-catalogue', { credentials: 'same-origin' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load the global plan catalogue.')
      const catalogue = result.catalogue || { plans: [], versions: [], businessOwnerApprovalProvisioned: false }
      setPlanCatalogue(catalogue)
      return catalogue
    } catch (err) {
      setPlanCatalogueError(err.message || 'Could not load the global plan catalogue.')
      return null
    } finally {
      setPlanCatalogueLoading(false)
    }
  }


  useEffect(() => {
    let active = true
    fetch('/api/platform-admin/workspaces', { credentials: 'same-origin' }).then(async (response) => {
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load platform workspaces.')
      if (active) setWorkspaces(result.workspaces || [])
    }).catch((err) => { if (active) setError(err.message || 'Could not load platform workspaces.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => { loadPlanCatalogue() }, [])

  const currentTenant = workspaces.filter((workspace) => workspace.isCurrentTenant).length

  const loadAudit = async (workspaceId) => {
    setAuditLoading(true)
    try {
      const response = await fetch('/api/platform-admin/workspaces/' + encodeURIComponent(workspaceId) + '/audit', { credentials: 'same-origin' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load audit history.')
      setAuditEvents(result.events || [])
    } catch (err) { setDetailsError(err.message || 'Could not load audit history.') }
    finally { setAuditLoading(false) }
  }

  const loadDetails = async (workspace) => {
    setSelectedDetails(null); setControls(null); setAuditEvents([])
    setDetailsError(''); setActionMessage(''); setDetailsLoading(true)
    try {
      const [detailsResponse, controlsResponse] = await Promise.all([
        fetch('/api/platform-admin/workspaces/' + encodeURIComponent(workspace.id) + '/details', { credentials: 'same-origin' }),
        fetch('/api/platform-admin/workspaces/' + encodeURIComponent(workspace.id) + '/controls', { credentials: 'same-origin' }),
      ])
      const [detailsResult, controlsResult] = await Promise.all([detailsResponse.json(), controlsResponse.json()])
      if (!detailsResponse.ok) throw new Error(detailsResult.error || 'Could not load workspace details.')
      if (!controlsResponse.ok) throw new Error(controlsResult.error || 'Could not load workspace controls.')
      setSelectedDetails(detailsResult.details)
      setControls(controlsResult.controls)
      setPlanId(detailsResult.details.plan.planId || 'free')
      setFeatureDraft(controlsResult.controls.feature_overrides || {})
      loadAudit(workspace.id)
    } catch (err) { setDetailsError(err.message || 'Could not load workspace details.') }
    finally { setDetailsLoading(false) }
  }

  const runAction = async (path, method, payload, successText) => {
    if (!selectedDetails) return
    setActionBusy(true); setActionMessage(''); setDetailsError('')
    try {
      const response = await fetch('/api/platform-admin/workspaces/' + encodeURIComponent(selectedDetails.workspace.id) + path, {
        method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Platform admin action failed.')
      const workspace = workspaces.find((item) => item.id === selectedDetails.workspace.id) || selectedDetails.workspace
      await loadDetails(workspace)
      setActionMessage(successText || 'Saved successfully.')
      await load()
    } catch (err) { setDetailsError(err.message || 'Platform admin action failed.') }
    finally { setActionBusy(false) }
  }

  const saveControls = () => runAction('/controls', 'PATCH', { status: controls.status, featureOverrides: featureDraft, reason }, 'Workspace controls updated.')
  const changePlan = () => runAction('/plan', 'PATCH', { planId, reason }, 'Workspace plan changed.')
  const extendTrial = () => runAction('/trial', 'PATCH', { action: 'extend', days: Number(trialDays), reason }, 'Trial extended.')
  const endTrial = () => runAction('/trial', 'PATCH', { action: 'end', reason }, 'Trial ended and workspace switched to Free.')
  const adjustCredits = () => runAction('/credits', 'POST', { creditsDelta: Number(creditDelta), reason }, 'AI credits adjusted.')

  const clearPlanDraft = () => {
    setSelectedPlanVersion(null)
    setPlanValidation(null)
    setPlanCatalogueMessage('')
    setPlanDraft({
      planId: '', displayName: '', monthlyPriceInr: '', annualPriceInr: '',
      includedAiCredits: '0', trialDays: '0', enforcementEnabled: true,
      isPublic: false, signupEnabled: false, effectiveAt: '',
      entitlementsText: '{"features":{},"limits":{}}', reason: '',
    })
  }

  const selectPlanDraft = (version) => {
    setSelectedPlanVersion(version)
    setPlanValidation(null)
    setPlanCatalogueMessage('')
    setPlanDraft({
      planId: version.planId || '',
      displayName: version.displayName || '',
      monthlyPriceInr: paiseInput(version.monthlyPricePaise),
      annualPriceInr: paiseInput(version.annualPricePaise),
      includedAiCredits: String(version.includedAiCredits ?? 0),
      trialDays: String(version.trialDays ?? 0),
      enforcementEnabled: version.enforcementEnabled === true,
      isPublic: version.isPublic === true,
      signupEnabled: version.signupEnabled === true,
      effectiveAt: version.effectiveAt ? new Date(version.effectiveAt).toISOString().slice(0, 16) : '',
      entitlementsText: JSON.stringify(version.entitlements || { features: {}, limits: {} }, null, 2),
      reason: '',
    })
  }

  const savePlanDraft = async () => {
    setPlanCatalogueBusy(true)
    setPlanCatalogueError('')
    setPlanCatalogueMessage('')
    try {
      let entitlements
      try { entitlements = JSON.parse(planDraft.entitlementsText) } catch { throw new Error('Entitlements must be valid JSON.') }
      const payload = {
        planId: planDraft.planId.trim().toLowerCase(),
        displayName: planDraft.displayName.trim(),
        monthlyPricePaise: parseRupeesToPaise(planDraft.monthlyPriceInr),
        annualPricePaise: parseRupeesToPaise(planDraft.annualPriceInr),
        includedAiCredits: Number(planDraft.includedAiCredits),
        enforcementEnabled: planDraft.enforcementEnabled,
        trialDays: Number(planDraft.trialDays),
        entitlements,
        effectiveAt: planDraft.effectiveAt ? new Date(planDraft.effectiveAt).toISOString() : null,
        isPublic: planDraft.isPublic,
        signupEnabled: planDraft.signupEnabled,
        reason: planDraft.reason,
        idempotencyKey: crypto.randomUUID(),
      }
      if (selectedPlanVersion) payload.expectedRevision = selectedPlanVersion.draftRevision
      const path = selectedPlanVersion
        ? '/api/platform-admin/plan-catalogue/versions/' + encodeURIComponent(selectedPlanVersion.id)
        : '/api/platform-admin/plan-catalogue/drafts'
      const response = await fetch(path, {
        method: selectedPlanVersion ? 'PATCH' : 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not save the plan draft.')
      setPlanCatalogueMessage('Draft saved. No plan was published and checkout remains gated.')
      setPlanValidation(null)
      const refreshed = await loadPlanCatalogue()
      const savedId = result.result?.version?.id
      if (savedId && refreshed?.versions) {
        const saved = refreshed.versions.find((version) => version.id === savedId)
        if (saved) setSelectedPlanVersion(saved)
      }
    } catch (err) {
      setPlanCatalogueError(err.message || 'Could not save the plan draft.')
    } finally {
      setPlanCatalogueBusy(false)
    }
  }

  const validatePlanDraft = async () => {
    if (!selectedPlanVersion?.id) return
    setPlanCatalogueBusy(true)
    setPlanCatalogueError('')
    setPlanCatalogueMessage('')
    try {
      const response = await fetch('/api/platform-admin/plan-catalogue/versions/' + encodeURIComponent(selectedPlanVersion.id) + '/validate', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not validate the plan draft.')
      setPlanValidation(result.validation)
      setPlanCatalogueMessage(result.validation?.approvalAvailable
        ? 'Plan terms are valid and an exact business-owner approval record is available.'
        : 'Plan validation completed. Publication remains blocked until an exact business-owner approval record is provisioned.')
    } catch (err) {
      setPlanCatalogueError(err.message || 'Could not validate the plan draft.')
    } finally {
      setPlanCatalogueBusy(false)
    }
  }

  const updatePlanDraft = (updater) => {
    updatePlanDraft((current) => updater(current))
    setPlanValidation(null)
  }

  const publishPlanDraft = async () => {
    const approvalRecordId = planValidation?.approval?.id || selectedPlanVersion?.approval?.id
    if (!selectedPlanVersion?.id || !approvalRecordId || planValidation?.valid !== true) {
      setPlanCatalogueError('Publication requires a valid draft and a matching independent business-owner approval record.')
      return
    }
    setPlanCatalogueBusy(true)
    setPlanCatalogueError('')
    setPlanCatalogueMessage('')
    try {
      const response = await fetch('/api/platform-admin/plan-catalogue/versions/' + encodeURIComponent(selectedPlanVersion.id) + '/publish', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approvalRecordId,
          reason: planDraft.reason,
          idempotencyKey: crypto.randomUUID(),
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Plan publication was blocked.')
      setPlanCatalogueMessage('Immutable plan version published after business-owner approval verification.')
      setPlanValidation(null)
      const refreshed = await loadPlanCatalogue()
      const publishedId = result.result?.version?.id
      if (publishedId && refreshed?.versions) {
        const published = refreshed.versions.find((version) => version.id === publishedId)
        setSelectedPlanVersion(published || null)
      }
    } catch (err) {
      setPlanCatalogueError(err.message || 'Plan publication was blocked.')
    } finally {
      setPlanCatalogueBusy(false)
    }
  }

  return (
    <section className="platform-admin">
      <div className="platform-admin-toolbar">
        <div><h2>Platform overview</h2><p>Cross-workspace metadata and administrative controls.</p></div>
        <button className="secondary-button" onClick={load} disabled={loading}>↻ Refresh</button>
      </div>
      <div className="platform-admin-stats">
        <article className="platform-admin-stat"><span>Total workspaces</span><strong>{loading ? '—' : workspaces.length}</strong></article>
        <article className="platform-admin-stat"><span>Current tenant</span><strong>{loading ? '—' : currentTenant}</strong></article>
        <article className="platform-admin-stat"><span>Workspace data stores</span><strong>{loading ? '—' : workspaces.reduce((sum, workspace) => sum + workspace.stores.length, 0)}</strong></article>
      </div>
      {error && <div className="platform-admin-alert">{error}</div>}
      <section className="platform-admin-control platform-admin-plan-catalogue">
        <div className="platform-admin-toolbar">
          <div><h3>Global plan catalogue</h3><p>Draft, validate and publish immutable commercial plan versions. Publication requires a separate business-owner approval record.</p></div>
          <div className="platform-admin-control-actions">
            <button className="secondary-button" onClick={loadPlanCatalogue} disabled={planCatalogueLoading || planCatalogueBusy}>Refresh catalogue</button>
            <button className="secondary-button" onClick={clearPlanDraft} disabled={planCatalogueBusy}>New draft</button>
          </div>
        </div>
        {planCatalogueError && <div className="platform-admin-alert">{planCatalogueError}</div>}
        {planCatalogueMessage && <div className="platform-admin-success">{planCatalogueMessage}</div>}
        {planCatalogueLoading && <p className="platform-admin-loading">Loading global plan catalogue…</p>}
        <div className="platform-admin-table-wrap">
          <table className="platform-admin-table">
            <thead><tr><th>Plan</th><th>Version</th><th>Status</th><th>Monthly</th><th>Annual</th><th>AI credits</th><th>Business approval</th><th>Action</th></tr></thead>
            <tbody>
              {(planCatalogue.versions || []).map((version) => <tr key={version.id}>
                <td><strong>{version.displayName || version.planId}</strong><small>{version.planId}</small></td>
                <td>{version.version}</td>
                <td>{version.status}</td>
                <td>{paiseLabel(version.monthlyPricePaise)}</td>
                <td>{paiseLabel(version.annualPricePaise)}</td>
                <td>{version.includedAiCredits ?? '—'}</td>
                <td>{version.approval?.id ? 'Verified record available' : 'Not provisioned / not matching'}</td>
                <td><button className="secondary-button" onClick={() => selectPlanDraft(version)}>Review</button></td>
              </tr>)}
              {!planCatalogueLoading && !(planCatalogue.versions || []).length && <tr><td colSpan="8" className="platform-admin-empty">No plan versions are registered. Create a draft; no prices or credits are pre-approved.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="platform-admin-control-grid">
          <section className="platform-admin-control">
            <h4>{selectedPlanVersion ? 'Plan version editor' : 'Create plan draft'}</h4>
            <label>Plan ID<input value={planDraft.planId} onChange={(event) => updatePlanDraft((current) => ({ ...current, planId: event.target.value }))} placeholder="e.g. agency-standard" disabled={Boolean(selectedPlanVersion)} /></label>
            <label>Display name<input value={planDraft.displayName} onChange={(event) => updatePlanDraft((current) => ({ ...current, displayName: event.target.value }))} placeholder="Plan display name" /></label>
            <div className="platform-admin-control-grid">
              <label>Monthly price (INR)<input inputMode="decimal" value={planDraft.monthlyPriceInr} onChange={(event) => updatePlanDraft((current) => ({ ...current, monthlyPriceInr: event.target.value }))} placeholder="Leave blank if unavailable" /></label>
              <label>Annual price (INR)<input inputMode="decimal" value={planDraft.annualPriceInr} onChange={(event) => updatePlanDraft((current) => ({ ...current, annualPriceInr: event.target.value }))} placeholder="Leave blank if unavailable" /></label>
              <label>Included AI credits<input type="number" min="0" max="1000000" value={planDraft.includedAiCredits} onChange={(event) => updatePlanDraft((current) => ({ ...current, includedAiCredits: event.target.value }))} /></label>
              <label>Trial days<input type="number" min="0" max="30" value={planDraft.trialDays} onChange={(event) => updatePlanDraft((current) => ({ ...current, trialDays: event.target.value }))} /></label>
            </div>
            <label>Effective at<input type="datetime-local" value={planDraft.effectiveAt} onChange={(event) => updatePlanDraft((current) => ({ ...current, effectiveAt: event.target.value }))} /></label>
            <label><input type="checkbox" checked={planDraft.enforcementEnabled} onChange={(event) => updatePlanDraft((current) => ({ ...current, enforcementEnabled: event.target.checked }))} /> Enable server-side entitlement enforcement</label>
            <label><input type="checkbox" checked={planDraft.isPublic} onChange={(event) => updatePlanDraft((current) => ({ ...current, isPublic: event.target.checked, signupEnabled: event.target.checked ? current.signupEnabled : false }))} /> Public catalogue entry</label>
            <label><input type="checkbox" checked={planDraft.signupEnabled} disabled={!planDraft.isPublic} onChange={(event) => updatePlanDraft((current) => ({ ...current, signupEnabled: event.target.checked }))} /> Allow new signups after publication</label>
            <label>Entitlements JSON<textarea rows="7" value={planDraft.entitlementsText} onChange={(event) => updatePlanDraft((current) => ({ ...current, entitlementsText: event.target.value }))} /></label>
            <label>Administrative reason<input value={planDraft.reason} onChange={(event) => updatePlanDraft((current) => ({ ...current, reason: event.target.value }))} placeholder="Required for draft save and publication" /></label>
            <div className="platform-admin-control-actions">
              <button className="primary-button" onClick={savePlanDraft} disabled={planCatalogueBusy || (selectedPlanVersion && selectedPlanVersion.status !== 'draft')}>{planCatalogueBusy ? 'Please wait…' : selectedPlanVersion ? 'Save draft revision' : 'Create draft'}</button>
              <button className="secondary-button" onClick={validatePlanDraft} disabled={planCatalogueBusy || !selectedPlanVersion?.id || selectedPlanVersion.status !== 'draft'}>Validate</button>
              <button className="primary-button" onClick={publishPlanDraft} disabled={planCatalogueBusy || !selectedPlanVersion?.id || selectedPlanVersion.status !== 'draft' || planValidation?.valid !== true || !(planValidation?.approval?.id || selectedPlanVersion?.approval?.id)}>Publish immutable version</button>
            </div>
            {selectedPlanVersion && <p>Version {selectedPlanVersion.version} · Draft revision {selectedPlanVersion.draftRevision ?? '—'} · {selectedPlanVersion.status}. Published and retired versions cannot be edited.</p>}
            {selectedPlanVersion && !(planValidation?.approval?.id || selectedPlanVersion?.approval?.id) && <div className="platform-admin-alert">Business-owner approval is not provisioned for these exact terms. Publication is disabled.</div>}
            {planValidation && <div className="platform-admin-audit">
              <strong>Validation: {planValidation.valid ? 'Valid' : 'Needs changes'}</strong>
              {planValidation.issues?.map((issue, index) => <p key={index}>{issue}</p>)}
              <p>Independent business-owner approval: {planValidation.approvalAvailable ? 'Available' : 'Missing or does not match current terms'}</p>
              <details><summary>Exact terms snapshot for out-of-band approval</summary><pre>{JSON.stringify(planValidation.approvalTerms, null, 2)}</pre></details>
            </div>}
          </section>
          <section className="platform-admin-control">
            <h4>Publication controls</h4>
            <p>Draft prices and limits are proposals only. A separate active business-owner approver must approve the exact terms snapshot. The approval record is provisioned outside the application after evidence review, is single-use, expires after 90 days, and cannot be created by a platform-admin API request.</p>
            <p>Published plan versions are immutable. Create a new draft version to change prices, limits, features or credits.</p>
            <p>Approval allowlist configured: <strong>{planCatalogue.businessOwnerApprovalProvisioned ? 'Yes' : 'No'}</strong></p>
          </section>
        </div>
      </section>
      <div className="platform-admin-table-wrap">
        <table className="platform-admin-table">
          <thead><tr><th>Workspace</th><th>Tenant ID</th><th>Members</th><th>Data stores</th><th>Last updated</th><th>Created</th><th>Details</th></tr></thead>
          <tbody>
            {workspaces.map((workspace) => <tr key={workspace.id}>
              <td><strong>{workspace.name || 'Unnamed workspace'}</strong>{workspace.isCurrentTenant && <span className="platform-admin-current">Current</span>}</td>
              <td><code>{workspace.id}</code></td><td>{workspace.activeMembers}</td><td>{workspace.stores.length}</td>
              <td>{dateLabel(workspace.lastUpdatedAt)}</td><td>{dateLabel(workspace.createdAt)}</td>
              <td><button className="secondary-button" onClick={() => loadDetails(workspace)}>Manage</button></td>
            </tr>)}
            {!loading && !error && !workspaces.length && <tr><td colSpan="7" className="platform-admin-empty">No workspaces found in the platform registry.</td></tr>}
          </tbody>
        </table>
      </div>
      {loading && <p className="platform-admin-loading">Loading workspace registry…</p>}
      {detailsLoading && <p className="platform-admin-loading">Loading workspace details…</p>}
      {detailsError && <div className="platform-admin-alert">{detailsError}</div>}
      {selectedDetails && controls && (
        <div className="platform-admin-details">
          <div className="platform-admin-toolbar">
            <div><h3>{selectedDetails.workspace.name} — Workspace controls</h3><p>{selectedDetails.workspace.id}</p></div>
            <button className="secondary-button" onClick={() => { setSelectedDetails(null); setControls(null) }}>Close</button>
          </div>
          {actionMessage && <div className="platform-admin-success">{actionMessage}</div>}
          <label className="platform-admin-reason">Administrative reason<input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason for the administrative change (required)" /></label>
          <div className="platform-admin-stats">
            <article className="platform-admin-stat"><span>Plan</span><strong>{selectedDetails.plan.planId}</strong></article>
            <article className="platform-admin-stat"><span>Subscription</span><strong>{selectedDetails.plan.subscriptionStatus}</strong></article>
            <article className="platform-admin-stat"><span>Active members</span><strong>{selectedDetails.members.active}</strong></article>
            <article className="platform-admin-stat"><span>Active jobs</span><strong>{selectedDetails.usage.activeJobs}</strong></article>
            <article className="platform-admin-stat"><span>Candidates</span><strong>{selectedDetails.usage.candidates}</strong></article>
            <article className="platform-admin-stat"><span>AI credit balance</span><strong>{selectedDetails.aiCredits.totalBalance}</strong></article>
            <article className="platform-admin-stat"><span>AI credits used this month</span><strong>{selectedDetails.aiCredits.usedThisMonth}</strong></article>
            <article className="platform-admin-stat"><span>Workspace status</span><strong>{controls.status}</strong></article>
          </div>
          <div className="platform-admin-details-grid">
            <div><strong>Trial</strong><p>{selectedDetails.plan.trialUsed ? 'Used' : 'Not used'}</p><p>Started: {dateLabel(selectedDetails.plan.trialStartedAt)}</p><p>Ends: {dateLabel(selectedDetails.plan.trialEndsAt)}</p></div>
            <div><strong>Member roles</strong><p>{Object.entries(selectedDetails.members.roleCounts).map(([role, count]) => role + ': ' + count).join(' · ') || 'No active memberships'}</p><p>Suspended members: {selectedDetails.members.suspended}</p></div>
            <div><strong>AI credit buckets</strong><p>{Object.entries(selectedDetails.aiCredits.buckets).map(([bucket, value]) => bucket + ': ' + value).join(' · ')}</p><p>Ledger entries: {selectedDetails.aiCredits.ledgerEntries}</p></div>
            <div><strong>Data stores</strong><p>{selectedDetails.usage.stores.join(', ') || 'None'}</p><p>Last updated: {dateLabel(selectedDetails.usage.lastUpdatedAt)}</p></div>
          </div>
          <div className="platform-admin-control-grid">
            <section className="platform-admin-control">
              <h4>Plan override</h4>
              <label>Plan<select value={planId} onChange={(event) => setPlanId(event.target.value)}>{plans.map((plan) => <option key={plan} value={plan}>{plan}</option>)}</select></label>
              <button className="primary-button" onClick={changePlan} disabled={actionBusy || planId === selectedDetails.plan.planId}>Apply plan</button>
              <p>Platform override activates the selected paid plan without checkout. This is an administrative action.</p>
            </section>
            <section className="platform-admin-control">
              <h4>Trial management</h4>
              <label>Extend by<select value={trialDays} onChange={(event) => setTrialDays(event.target.value)}>{[1,3,7,14,30].map((day) => <option key={day} value={day}>{day} days</option>)}</select></label>
              <div className="platform-admin-control-actions"><button className="secondary-button" onClick={extendTrial} disabled={actionBusy || selectedDetails.plan.subscriptionStatus !== 'trialing'}>Extend trial</button><button className="danger-button" onClick={endTrial} disabled={actionBusy || selectedDetails.plan.subscriptionStatus !== 'trialing'}>End trial</button></div>
              <p>Trial end preserves trial-used history and downgrades to Free.</p>
            </section>
            <section className="platform-admin-control">
              <h4>AI credits</h4>
              <label>Credits adjustment<input type="number" min="-10000" max="10000" value={creditDelta} onChange={(event) => setCreditDelta(event.target.value)} /></label>
              <button className="primary-button" onClick={adjustCredits} disabled={actionBusy || !Number(creditDelta)}>Apply credit adjustment</button>
              <p>Positive grants credits; negative values remove credits. Requires reason.</p>
            </section>
            <section className="platform-admin-control">
              <h4>Workspace access</h4>
              <p>Current status: <strong>{controls.status}</strong></p>
              <button className={controls.status === 'suspended' ? 'primary-button' : 'danger-button'} onClick={() => runAction('/controls', 'PATCH', { status: controls.status === 'suspended' ? 'active' : 'suspended', featureOverrides: controls.feature_overrides || {}, reason }, controls.status === 'suspended' ? 'Workspace reactivated.' : 'Workspace suspended.')} disabled={actionBusy}>{controls.status === 'suspended' ? 'Reactivate workspace' : 'Suspend workspace'}</button>
              <p>Suspended workspaces are blocked from API access except platform admins.</p>
            </section>
          </div>
          <section className="platform-admin-control platform-admin-features">
            <h4>Feature overrides</h4>
            <p>Set a feature to Inherit, Enabled, or Disabled. Changes require an audit reason.</p>
            <div className="platform-admin-feature-grid">
              {features.map(([key, label]) => <label key={key}>{label}<select value={featureDraft[key] === true ? 'true' : featureDraft[key] === false ? 'false' : 'inherit'} onChange={(event) => setFeatureDraft((current) => { const next = { ...current }; if (event.target.value === 'inherit') delete next[key]; else next[key] = event.target.value === 'true'; return next })}><option value="inherit">Inherit plan</option><option value="true">Enabled</option><option value="false">Disabled</option></select></label>)}
            </div>
            <button className="primary-button" onClick={saveControls} disabled={actionBusy}>Save feature overrides</button>
          </section>
          <section className="platform-admin-control platform-admin-audit">
            <div className="platform-admin-toolbar"><h4>Admin audit history</h4><button className="secondary-button" onClick={() => loadAudit(selectedDetails.workspace.id)} disabled={auditLoading}>Refresh history</button></div>
            {auditLoading && <p>Loading audit history…</p>}
            {!auditLoading && !auditEvents.length && <p>No admin audit events for this workspace yet.</p>}
            {!auditLoading && auditEvents.map((event) => <div className="platform-admin-audit-row" key={event.id}><strong>{event.action}</strong><span>{event.actor_email} · {dateLabel(event.created_at)}</span><small>{event.details?.reason || JSON.stringify(event.details || {})}</small></div>)}
          </section>
        </div>
      )}
      <p className="platform-admin-footnote">Every administrative change is scoped to a tenant and audit logged. Commercial plan values remain draft and admin plan changes do not process payments.</p>
    </section>
  )
}
