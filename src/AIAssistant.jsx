import { useCallback, useEffect, useMemo, useState } from 'react'
import { writeDocument } from './documentStorage'
import { hasCandidateAiProcessingConsent } from '../shared/candidateAiConsent.js'

const taskLabels = {
  match: 'Match candidates to a requirement',
  jd: 'Draft a job description',
  cv: 'Parse pasted CV text',
  email: 'Draft an email',
}
const GEMINI_CONSENT_VERSION = 'recruitos-external-ai-v1'

export default function AIAssistant({ requirements = [], candidates = [], setDocuments, user }) {
  const [providerMode, setProviderMode] = useState('local')
  const [task, setTask] = useState('match')
  const [models, setModels] = useState([])
  const [model, setModel] = useState('')
  const [modelStatus, setModelStatus] = useState('Checking local AI…')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState('')
  const [generatedAt, setGeneratedAt] = useState('')
  const [resultProvider, setResultProvider] = useState('local-ollama')
  const [resultModel, setResultModel] = useState('')
  const [saved, setSaved] = useState(false)
  const [requirementId, setRequirementId] = useState('')
  const [jobTitle, setJobTitle] = useState('')
  const [skills, setSkills] = useState('')
  const [experience, setExperience] = useState('')
  const [location, setLocation] = useState('')
  const [resumeText, setResumeText] = useState('')
  const [cvCandidateId, setCvCandidateId] = useState('')
  const [emailPurpose, setEmailPurpose] = useState('')
  const [emailRecipient, setEmailRecipient] = useState('')
  const [geminiConsent, setGeminiConsent] = useState(null)
  const [consentLoading, setConsentLoading] = useState(false)
  const [consentBusy, setConsentBusy] = useState(false)
  const [consentError, setConsentError] = useState('')

  const selectedRequirement = useMemo(() => requirements.find((item) => String(item.id) === requirementId), [requirements, requirementId])
  const eligibleAiCandidates = useMemo(() => candidates.filter((candidate) => hasCandidateAiProcessingConsent(candidate)), [candidates])
  const selectedCvCandidate = useMemo(() => eligibleAiCandidates.find((candidate) => String(candidate.id) === cvCandidateId) || null, [eligibleAiCandidates, cvCandidateId])
  const canSaveJobDescription = user?.permissions?.modules?.includes('Requirements')
  const canManageGeminiConsent = user?.isOwner === true || user?.isOwner === 'true'

  const loadModels = useCallback(async () => {
    try {
      const response = await fetch('/api/ai/models', { credentials: 'same-origin' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Local AI is unavailable.')
      setModels(data.models || [])
      setModel((current) => (data.models || []).includes(current) ? current : data.models?.[0] || '')
      setModelStatus(data.models?.length ? `${data.models.length} local model${data.models.length === 1 ? '' : 's'} available` : 'Ollama is running, but no model is installed.')
    } catch {
      setModels([])
      setModel('')
      setModelStatus('Local model unavailable')
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(loadModels, 0)
    return () => window.clearTimeout(timer)
  }, [loadModels])

  const loadGeminiConsent = useCallback(async () => {
    if (!canManageGeminiConsent) return
    setConsentLoading(true)
    setConsentError('')
    try {
      const response = await fetch('/api/ai/gemini/consent', { credentials: 'same-origin' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Workspace external-AI consent is unavailable.')
      setGeminiConsent(data.consent || null)
    } catch (loadError) {
      setGeminiConsent(null)
      setConsentError(loadError.message || 'Workspace external-AI consent is unavailable.')
    } finally {
      setConsentLoading(false)
    }
  }, [canManageGeminiConsent])

  useEffect(() => {
    if (providerMode === 'gemini' && canManageGeminiConsent) loadGeminiConsent()
  }, [providerMode, canManageGeminiConsent, loadGeminiConsent])

  const buildPrompt = () => {
    if (task === 'match' || task === 'cv') throw new Error('Candidate matching and CV parsing are built by the server after consent verification.')
    if (task === 'jd') {
      if (!jobTitle.trim()) throw new Error('Enter a job title.')
      return `Write an inclusive, clear, non-discriminatory recruitment job description. Do not invent company facts or benefits. Mark missing specifics as [Confirm]. Use these fields:\nTitle: ${jobTitle}\nSkills: ${skills || '[Confirm required skills]'}\nExperience: ${experience || '[Confirm experience range]'}\nLocation: ${location || '[Confirm location]'}\nUse sections: About the role, Responsibilities, Required qualifications, Preferred qualifications, Location and compensation details. Keep it editable and concise.`
    }
    if (!emailPurpose.trim()) throw new Error('Describe what this email should accomplish.')
    return `Draft a professional recruitment agency email. Never claim an action has already occurred, do not invent facts, and use [Confirm] placeholders for missing details. Do not send the email.\nRecipient/context: ${emailRecipient || '[Add recipient and context]'}\nPurpose: ${emailPurpose}`
  }

  const updateGeminiConsent = async (action) => {
    if (!canManageGeminiConsent || !['grant', 'withdraw'].includes(action)) return
    const confirmation = action === 'grant'
      ? 'Enable Google Gemini processing for structured job-description drafts in this workspace? Candidate CVs, matching profiles and recruitment email prompts remain local-only.'
      : 'Withdraw this workspace’s consent for external Gemini processing? New Gemini job-description requests will be blocked.'
    if (!window.confirm(confirmation)) return
    setConsentBusy(true)
    setConsentError('')
    try {
      const response = await fetch('/api/ai/gemini/consent', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope: 'tenant',
          action,
          consentVersion: GEMINI_CONSENT_VERSION,
          evidenceRef: 'workspace-owner-ack:' + crypto.randomUUID(),
          idempotencyKey: crypto.randomUUID(),
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Workspace consent could not be saved.')
      setGeminiConsent(data.consent || null)
    } catch (caught) {
      setConsentError(caught.message || 'Workspace consent could not be saved.')
    } finally {
      setConsentBusy(false)
    }
  }

  const generate = async (event) => {
    event.preventDefault()
    setError('')
    setResult('')
    setSaved(false)

    let endpoint = '/api/ai/generate'
    let payload
    if (providerMode === 'gemini') {
      if (task !== 'jd') {
        setError('Gemini currently supports job-description drafts only. Candidate matching, CV parsing and recruitment email prompts remain local-only.')
        return
      }
      if (!selectedRequirement) {
        setError('Select a requirement first. Gemini uses only the tenant-owned requirement record.')
        return
      }
      if (canManageGeminiConsent && geminiConsent?.status !== 'granted') {
        setError('The workspace owner must enable external Gemini processing first.')
        return
      }
      endpoint = '/api/ai/gemini/generate'
      payload = {
        task: 'jd',
        requirementId: String(selectedRequirement.id),
        idempotencyKey: crypto.randomUUID(),
      }
    } else {
      if (!model) { setError('Select an installed local model.'); return }
      const idempotencyKey = crypto.randomUUID()
      if (task === 'match') {
        if (!selectedRequirement) { setError('Select a requirement first.'); return }
        if (!eligibleAiCandidates.length) {
          setError('No candidate has current AI-processing consent. Record candidate consent and its evidence reference before matching.')
          return
        }
        payload = {
          model,
          task,
          requirementId: String(selectedRequirement.id),
          candidateIds: eligibleAiCandidates.slice(0, 50).map((candidate) => String(candidate.id)),
          idempotencyKey,
        }
      } else if (task === 'cv') {
        if (!selectedCvCandidate) { setError('Select a candidate with current AI-processing consent first.'); return }
        if (!resumeText.trim()) { setError('Paste the selected candidate’s CV text.'); return }
        payload = {
          model,
          task,
          candidateId: String(selectedCvCandidate.id),
          cvText: resumeText.slice(0, 80_000),
          idempotencyKey,
        }
      } else {
        let prompt
        try { prompt = buildPrompt() } catch (promptError) { setError(promptError.message); return }
        payload = { model, prompt, task, idempotencyKey }
      }
    }

    setBusy(true)
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'The AI provider could not complete this draft.')
      setResult(data.content || '')
      setGeneratedAt(data.generatedAt || new Date().toISOString())
      setResultProvider(data.provider || (providerMode === 'gemini' ? 'gemini' : 'local-ollama'))
      setResultModel(data.model || model || 'Gemini')
    } catch (generateError) {
      setError(generateError.message)
    } finally {
      setBusy(false)
    }
  }

  const saveJobDescription = async () => {
    if (!result.trim() || !selectedRequirement) return
    setBusy(true); setError(''); setSaved(false)
    const document = {
      id: `JD-${Date.now()}`, type: 'Job Description', title: `${selectedRequirement.role} — AI draft`,
      content: result, format: 'ai-draft', relatedRecordType: 'Requirements', relatedRecordId: selectedRequirement.id,
      relatedTo: selectedRequirement.client || selectedRequirement.role, createdAt: new Date().toISOString(),
      aiGenerated: { provider: resultProvider, model: resultModel || model, task, generatedAt },
    }
    try { await writeDocument(document); setDocuments((previous) => [document, ...previous]); setSaved(true) }
    catch (saveError) { setError(saveError.message) } finally { setBusy(false) }
  }

  return <div className="ai-assistant-module">
    <section className="panel ai-assistant-panel">
      <div className="workspace-module-heading">
        <div><h2>AI Assistant</h2><p>Local Ollama and optional Gemini drafts. Generated content stays editable and review-first.</p></div>
        {providerMode === 'local' && <button type="button" className="secondary-button" onClick={loadModels}>Refresh local models</button>}
      </div>

      <div className="crm-form-grid">
        <label className="form-wide">AI provider
          <select value={providerMode} onChange={(event) => {
            const next = event.target.value
            setProviderMode(next)
            setError('')
            setResult('')
            setSaved(false)
            if (next === 'gemini') setTask('jd')
          }}>
            <option value="local">Local Ollama</option>
            <option value="gemini">Google Gemini via RecruitOS Worker</option>
          </select>
        </label>
      </div>

      {providerMode === 'local' ? <>
        <div className="ai-local-notice"><strong>Local processing</strong><span>Prompts are sent to Ollama on the RecruitOS server. CV text and candidate details stay on that local AI service.</span></div>
        <div className="ai-model-row">
          <span>{modelStatus}</span>
          <label>Local model<select value={model} onChange={(event) => setModel(event.target.value)} disabled={!models.length}><option value="">Select an installed model</option>{models.map((name) => <option key={name}>{name}</option>)}</select></label>
        </div>
        {!models.length && <p className="ai-setup-hint">To use local tools, install Ollama and download a model on the RecruitOS server. Gemini is a separate external provider and does not use this model list.</p>}
      </> : <>
        <div className="ai-local-notice"><strong>External processing — Google Gemini</strong><span>Only the selected tenant-owned requirement record (role, skills, experience, location and role description) is sent to Google Gemini. The Worker resolves it server-side; client-supplied prompts and candidate data are rejected.</span></div>
        <div className="ai-local-notice">
          <strong>Workspace consent</strong>
          {canManageGeminiConsent ? <>
            <span>{consentLoading ? 'Checking current consent…' : `Current status: ${geminiConsent?.status || 'unavailable'}.`} The owner acknowledgement is recorded with an opaque reference; retain any separate customer or candidate consent evidence in your normal compliance process.</span>
            {consentError && <span className="document-error" role="alert">{consentError}</span>}
            <div className="crm-form-actions">
              <button type="button" className="primary-button" disabled={consentBusy || consentLoading || geminiConsent?.status === 'granted'} onClick={() => updateGeminiConsent('grant')}>{consentBusy ? 'Saving…' : 'Enable Gemini for job descriptions'}</button>
              <button type="button" className="secondary-button" disabled={consentBusy || consentLoading || geminiConsent?.status !== 'granted'} onClick={() => updateGeminiConsent('withdraw')}>Withdraw workspace consent</button>
              <button type="button" className="secondary-button" disabled={consentBusy || consentLoading} onClick={loadGeminiConsent}>Refresh consent</button>
            </div>
          </> : <span>Only the workspace owner can manage external Gemini consent. Ask the owner to enable it before generating a job-description draft.</span>}
        </div>
        <p className="ai-setup-hint">Gemini mode is limited to job descriptions until candidate prompts can be built from tenant-owned records and linked to verified candidate consent.</p>
      </>}

      <form onSubmit={generate}>
        <div className="crm-form-grid">
          <label className="form-wide">Tool
            <select value={task} onChange={(event) => { setTask(event.target.value); setResult(''); setError(''); setSaved(false) }}>
              {Object.entries(taskLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          {task === 'match' && <><label className="form-wide">Requirement<select value={requirementId} onChange={(event) => setRequirementId(event.target.value)}><option value="">Select requirement</option>{requirements.filter((item) => ['Active', 'In Progress', 'Candidates Submitted', 'Interview', 'Offer'].includes(item.status)).map((item) => <option key={item.id} value={item.id}>{item.recordCode || item.role} · {item.client || item.location || 'Unassigned'}</option>)}</select></label><div className="ai-local-notice"><strong>Consent-gated local matching</strong><span>{eligibleAiCandidates.length} of {candidates.length} candidate profiles have current processing consent and an evidence reference. The server includes anonymized skills, experience, role, location and notice period only; names, contact details, compensation and CV text are excluded.</span></div></>}
          {task === 'jd' && providerMode === 'gemini' && <label className="form-wide">Tenant-owned requirement<select value={requirementId} onChange={(event) => setRequirementId(event.target.value)}><option value="">Select requirement</option>{requirements.map((item) => <option key={item.id} value={item.id}>{item.recordCode || item.role} · {item.client || item.location || 'Unassigned'}</option>)}</select><span>Gemini will receive only the selected requirement fields resolved again by the Worker.</span></label>}
          {task === 'jd' && providerMode === 'local' && <><label>Job title<input value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} placeholder="e.g. Senior .NET Developer" /></label><label>Experience range<input value={experience} onChange={(event) => setExperience(event.target.value)} placeholder="e.g. 5–8 years" /></label><label>Location<input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="City or remote" /></label><label>Required skills<input value={skills} onChange={(event) => setSkills(event.target.value)} placeholder="Comma-separated skills" /></label></>}
          {task === 'cv' && <><label className="form-wide">Candidate with current AI-processing consent<select value={cvCandidateId} onChange={(event) => setCvCandidateId(event.target.value)}><option value="">Select candidate</option>{eligibleAiCandidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.recordCode || candidate.name} · consent captured</option>)}</select><span>Only candidates with current general consent, AI-processing consent, dates and an evidence reference are eligible.</span></label><label className="form-wide">CV text<textarea rows="12" value={resumeText} onChange={(event) => setResumeText(event.target.value)} placeholder="Paste the selected candidate’s CV text. Review all extracted details before updating the candidate profile." /><span>CV text is sent only to local Ollama. Confirm it belongs to the selected candidate and do not paste withdrawn or third-party data.</span></label></>}
          {task === 'email' && <><label>Recipient or context<input value={emailRecipient} onChange={(event) => setEmailRecipient(event.target.value)} placeholder="Client, candidate, or vendor; no email is sent" /></label><label className="form-wide">Email purpose<textarea rows="4" value={emailPurpose} onChange={(event) => setEmailPurpose(event.target.value)} placeholder="What should the draft communicate?" /></label></>}
        </div>
        {providerMode === 'gemini' && task !== 'jd' && <div className="document-error" role="status">This task is local-only. Switch to Local Ollama or choose Draft a job description for Gemini.</div>}
        {error && <div className="document-error" role="alert">{error}</div>}
        <div className="crm-form-actions">
          <span>{task === 'match' ? `${Math.min(eligibleAiCandidates.length, 50)} consented profiles available; only anonymized role evidence is used.` : 'Review and edit the result before using it.'}</span>
          <button className="primary-button" disabled={busy || (providerMode === 'local' && !models.length) || (providerMode === 'gemini' && task !== 'jd')}>{busy ? 'Generating draft…' : providerMode === 'gemini' ? 'Generate with Gemini' : 'Generate locally'}</button>
        </div>
      </form>
    </section>
    {result && <section className="panel ai-result-panel">
      <div className="workspace-module-heading">
        <div><h2>Draft result</h2><p>Generated with {resultModel || 'AI'} ({resultProvider}) on {generatedAt ? new Date(generatedAt).toLocaleString('en-IN') : 'unknown time'}. Edit this text before saving or sharing.</p></div>
        {saved && <span role="status">Saved as a Job Description document.</span>}
      </div>
      <textarea aria-label="Editable AI draft" rows="18" value={result} onChange={(event) => { setResult(event.target.value); setSaved(false) }} />
      {task === 'jd' && selectedRequirement && canSaveJobDescription && <div className="crm-form-actions"><span>Save links the draft to {selectedRequirement.role}.</span><button type="button" className="secondary-button" disabled={busy || saved} onClick={saveJobDescription}>{busy ? 'Saving…' : saved ? 'Saved' : 'Save Job Description'}</button></div>}
    </section>}
  </div>
}
