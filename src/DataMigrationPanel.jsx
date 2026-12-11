import { useCallback, useEffect, useMemo, useState } from 'react'
import { DATA_MIGRATION_ADAPTERS, getDataMigrationTemplateHeaders, getDataMigrationTemplateMapping } from '../shared/dataMigrationTemplates.js'

const ENTITY_TYPES = [
  ['clients', 'Clients'], ['requirements', 'Requirements'], ['candidates', 'Candidates'],
  ['submissions', 'Submissions'], ['interviews', 'Interviews'], ['agreements', 'Agreements'], ['placements', 'Placements'],
  ['invoices', 'Invoices'], ['collections', 'Collections'], ['recruiters', 'Recruiters'],
  ['vendors', 'Vendors'],
]
const CHUNK_BYTES = 256 * 1024

function randomKey() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  if (globalThis.crypto?.getRandomValues) {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
    return 'migration-' + [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('')
  }
  throw new Error('Secure random generation is unavailable; migration jobs cannot be created.')
}

function base64(bytes) {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  return btoa(binary)
}

async function checksum(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('')
}

async function buildSourceManifest(file) {
  if (!file || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > 50_000_000) {
    throw new Error('Import file must be between 1 byte and 50 MB.')
  }
  const chunkCount = Math.ceil(file.size / CHUNK_BYTES)
  if (!chunkCount || chunkCount > 200) throw new Error('Import file exceeds the resumable chunk limit.')
  const fileBytes = new Uint8Array(await file.arrayBuffer())
  const chunkSha256s = []
  for (let index = 0; index < chunkCount; index += 1) {
    const bytes = fileBytes.subarray(index * CHUNK_BYTES, Math.min(fileBytes.length, (index + 1) * CHUNK_BYTES))
    chunkSha256s.push(await checksum(bytes))
  }
  return {
    totalBytes: file.size,
    chunkCount,
    chunkSha256s,
    sha256: await checksum(fileBytes),
  }
}

async function responseJson(response) {
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Data migration request failed.')
  return result
}

export default function DataMigrationPanel({ user }) {
  const [operation, setOperation] = useState('export')
  const [format, setFormat] = useState('json')
  const [entityType, setEntityType] = useState('candidates')
  const [sourceSystem, setSourceSystem] = useState('generic')
  const [mappingText, setMappingText] = useState('{}')
  const [includeDocuments, setIncludeDocuments] = useState(false)
  const [includeAttachments, setIncludeAttachments] = useState(false)
  const [confirmSensitiveData, setConfirmSensitiveData] = useState(false)
  const [confirmImport, setConfirmImport] = useState(false)
  const [file, setFile] = useState(null)
  const [job, setJob] = useState(null)
  const [jobs, setJobs] = useState([])
  const [jobEvents, setJobEvents] = useState([])
  const [eventsJobId, setEventsJobId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [preview, setPreview] = useState(null)
  const [errorCursor, setErrorCursor] = useState(-1)
  const [errorDone, setErrorDone] = useState(true)
  const [errorLoading, setErrorLoading] = useState(false)
  const [errorDownloading, setErrorDownloading] = useState(false)
  const [pendingIdempotency, setPendingIdempotency] = useState(null)

  const refreshJobs = useCallback(async () => {
    const result = await responseJson(await fetch('/api/integrations/data-migration/jobs?limit=20', { credentials: 'same-origin' }))
    setJobs(result.jobs || [])
  }, [])

  useEffect(() => {
    if (user?.isOwner) refreshJobs().catch((reason) => setError(reason.message))
  }, [user?.isOwner, refreshJobs])

  const loadEvents = async (id) => {
    const result = await responseJson(await fetch('/api/integrations/data-migration/jobs/' + id + '/events?limit=50', { credentials: 'same-origin' }))
    setJobEvents(result.events || [])
    setEventsJobId(id)
  }

  const loadErrors = async (id, after = -1, append = false) => {
    setErrorLoading(true)
    try {
      const result = await responseJson(await fetch('/api/integrations/data-migration/jobs/' + id + '/errors?after=' + after + '&limit=1', { credentials: 'same-origin' }))
      const page = Array.isArray(result.errors) ? result.errors : []
      setPreview((current) => current ? {
        ...current,
        errors: append ? [...(current.errors || []), ...page] : (page.length ? page : (current.errors || [])),
      } : current)
      setErrorCursor(Number.isInteger(result.nextAfter) ? result.nextAfter : after)
      setErrorDone(result.done === true)
    } finally {
      setErrorLoading(false)
    }
  }

  const downloadErrors = async (id) => {
    setErrorDownloading(true)
    try {
      const allErrors = []
      let after = -1
      while (true) {
        const result = await responseJson(await fetch('/api/integrations/data-migration/jobs/' + id + '/errors?after=' + after + '&limit=10', { credentials: 'same-origin' }))
        if (Array.isArray(result.errors)) allErrors.push(...result.errors)
        if (result.done || !result.errors?.length) break
        const nextAfter = Number(result.nextAfter)
        if (!Number.isInteger(nextAfter) || nextAfter <= after) throw new Error('Validation error report pagination did not advance.')
        after = nextAfter
      }
      const rows = [
        ['row', 'entityType', 'field', 'message'],
        ...allErrors.map((item) => [item.row, item.entityType, item.field, item.message]),
      ]
      const cell = (value) => {
        const raw = String(value ?? '')
        const safe = ['=', '+', '-', '@', '\t', '\r'].includes(raw[0]) ? "'" + raw : raw
        return '"' + safe.replace(/"/g, '""') + '"'
      }
      const csv = '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n')
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'RecruitOS-validation-errors-' + id + '.csv'
      anchor.click()
      URL.revokeObjectURL(url)
      setNotice('Downloaded validation error report (' + allErrors.length + ' rows).')
    } finally {
      setErrorDownloading(false)
    }
  }

  const options = useMemo(() => ({
    includeDocuments,
    includeAttachments,
    confirmSensitiveData,
  }), [includeDocuments, includeAttachments, confirmSensitiveData])

  const createJob = async (kind, sourceManifest = null) => {
    const mapping = JSON.parse(mappingText || '{}')
    if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) throw new Error('Field mapping must be a JSON object.')
    const body = {
      operation: kind,
      format,
      entityType: format === 'json' ? null : entityType,
      sourceSystem: sourceSystem.trim() || 'generic',
      mapping,
      options: sourceManifest ? { ...options, sourceManifest } : options,
    }
    const requestFingerprint = JSON.stringify(body)
    const idempotencyKey = pendingIdempotency?.fingerprint === requestFingerprint
      ? pendingIdempotency.key
      : randomKey()
    setPendingIdempotency({ fingerprint: requestFingerprint, key: idempotencyKey })
    body.idempotencyKey = idempotencyKey
    const result = await responseJson(await fetch('/api/integrations/data-migration/jobs', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(body),
    }))
    setPendingIdempotency(null)
    setJob(result.job || null)
    return result.job
  }

  const downloadExport = async (exportJob) => {
    const parts = []
    let after = -1
    while (true) {
      const result = await responseJson(await fetch('/api/integrations/data-migration/jobs/' + exportJob.id + '/download?after=' + after, { credentials: 'same-origin' }))
      for (const chunk of result.chunks || []) {
        const binary = atob(chunk.payload.base64)
        const bytes = new Uint8Array(binary.length)
        for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
        parts.push(bytes)
      }
      if (result.done || !result.chunks?.length) break
      after = result.nextAfter
    }
    const result = exportJob.result || {}
    const blob = new Blob(parts, { type: result.contentType || 'application/octet-stream' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = result.fileName || 'RecruitOS-export.' + format
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const loadJob = async (id) => {
    const result = await responseJson(await fetch('/api/integrations/data-migration/jobs/' + id, { credentials: 'same-origin' }))
    setJob(result.job)
    if (result.job?.operation === 'import' && ['previewed','failed'].includes(result.job.status)) {
      setPreview({ summary: result.job.result || result.job.progress || {}, duplicates: result.job.result?.duplicateSamples || [], errors: result.job.error_report || [] })
      if (Number(result.job.progress?.errorRows || 0) > 0 || (result.job.error_report || []).length > 0) await loadErrors(id, -1, false)
      else { setErrorCursor(-1); setErrorDone(true) }
    } else {
      setPreview(null)
      setErrorCursor(-1)
      setErrorDone(true)
    }
    setNotice(result.job?.operation === 'import' && !result.job?.options?.sourceManifest
      ? 'This older import job has no immutable source manifest. Create a new import job to upload safely.'
      : 'Loaded migration job ' + id + '. Re-select its exact original file to resume an interrupted upload.')
  }

  const uploadAndPreview = async (targetJob) => {
    if (!file) throw new Error('Choose a CSV, XLSX or JSON file first.')
    const status = await responseJson(await fetch('/api/integrations/data-migration/jobs/' + targetJob.id, { credentials: 'same-origin' }))
    setJob(status.job)
    const uploaded = new Set(status.uploadedChunkIndexes || [])
    const manifest = status.job?.options?.sourceManifest || targetJob.options?.sourceManifest
    if (!manifest || manifest.totalBytes !== file.size || !Array.isArray(manifest.chunkSha256s)
      || manifest.chunkCount !== manifest.chunkSha256s.length) {
      throw new Error('This import job has no matching source manifest. Create a new import job before uploading.')
    }
    const fileBytes = new Uint8Array(await file.arrayBuffer())
    const fileDigest = await checksum(fileBytes)
    if (fileDigest !== manifest.sha256) throw new Error('The selected file does not match this migration job. Re-select the exact original file to resume.')
    const count = manifest.chunkCount
    if (!count || count > 200) throw new Error('Import file exceeds the resumable chunk limit.')
    for (let index = 0; index < count; index += 1) {
      if (uploaded.has(index)) continue
      const bytes = fileBytes.subarray(index * CHUNK_BYTES, Math.min(fileBytes.length, (index + 1) * CHUNK_BYTES))
      const chunkDigest = await checksum(bytes)
      if (chunkDigest !== manifest.chunkSha256s[index]) throw new Error('Selected file chunk does not match the original migration manifest.')
      try {
        await responseJson(await fetch('/api/integrations/data-migration/jobs/' + targetJob.id + '/chunks', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chunkIndex: index, contentBase64: base64(bytes), sha256: chunkDigest }),
        }))
        setJob((current) => current ? { ...current, status: 'uploading' } : current)
        setNotice('Uploading import file: ' + (index + 1) + ' / ' + count + ' chunks')
      } catch (reason) {
        const latest = await fetch('/api/integrations/data-migration/jobs/' + targetJob.id, { credentials: 'same-origin' }).then(responseJson).catch(() => null)
        if (latest?.job) setJob(latest.job)
        throw reason
      }
    }
    const result = await responseJson(await fetch('/api/integrations/data-migration/jobs/' + targetJob.id + '/preview', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}',
    }))
    setJob(result.job)
    setPreview({ summary: result.summary, duplicates: result.duplicates || [], errors: result.errors || [] })
    setConfirmImport(false)
    if (Number(result.summary?.errorRows || 0) > 0) await loadErrors(targetJob.id, -1, false)
    else { setErrorCursor(-1); setErrorDone(true) }
    await refreshJobs()
  }

  const start = async () => {
    setBusy(true); setError(''); setNotice(''); setPreview(null); setErrorCursor(-1); setErrorDone(true)
    try {
      if (operation === 'export') {
        const created = await createJob('export')
        const refreshed = created?.status === 'completed' ? created : (await responseJson(await fetch('/api/integrations/data-migration/jobs/' + created.id, { credentials: 'same-origin' }))).job
        setJob(refreshed)
        await downloadExport(refreshed)
        setNotice('Export downloaded. Keep the file in a secure location.')
      } else {
        const sourceManifest = await buildSourceManifest(file)
        const created = await createJob('import', sourceManifest)
        await uploadAndPreview(created)
        setNotice('Import preview is ready. No workspace records have been changed.')
      }
      await refreshJobs()
    } catch (reason) { setError(reason.message || 'Data migration failed.') }
    finally { setBusy(false) }
  }

  const resume = async () => {
    if (!job?.id || !file) return
    setBusy(true); setError(''); setNotice('')
    try { await uploadAndPreview(job); setNotice('Import upload resumed and preview completed.') }
    catch (reason) { setError(reason.message || 'Could not resume import upload.') }
    finally { setBusy(false) }
  }

  const commit = async () => {
    if (!job?.id || !confirmImport) return
    setBusy(true); setError(''); setNotice('')
    try {
      const result = await responseJson(await fetch('/api/integrations/data-migration/jobs/' + job.id + '/commit', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: true }),
      }))
      setJob(result.job)
      setNotice('Import completed. Imported records: ' + (result.result?.totalImported ?? 0) + '. Duplicate records were skipped.')
      setPreview(null)
      await refreshJobs()
    } catch (reason) { setError(reason.message || 'Import could not be committed.') }
    finally { setBusy(false) }
  }

  const loadMappingTemplate = () => {
    const mapping = getDataMigrationTemplateMapping(sourceSystem, entityType)
    setMappingText(JSON.stringify(mapping, null, 2))
    setNotice('Loaded the ' + (DATA_MIGRATION_ADAPTERS[sourceSystem]?.label || 'generic') + ' starter mapping. Verify every source field before preview.')
  }

  const downloadCsvTemplate = () => {
    const headers = getDataMigrationTemplateHeaders(sourceSystem, entityType)
    const csv = '\uFEFF' + headers.map((value) => '"' + String(value).replace(/"/g, '""') + '"').join(',') + '\r\n'
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'RecruitOS-' + sourceSystem + '-' + entityType + '-template.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  if (!user?.isOwner) return null

  return (
    <section className="role-manager-section data-migration-panel">
      <div className="workspace-module-heading">
        <div>
          <h2>Data Migration</h2>
          <p>Import and export workspace records with versioned archives, generic ATS/HRMS/CRM templates, stable IDs and relationship mapping.</p>
        </div>
        <button type="button" className="secondary-button" onClick={() => refreshJobs().catch((reason) => setError(reason.message))}>Refresh jobs</button>
      </div>
      <div className="team-access-note">
        Only the current workspace owner can create migration jobs. Exports are tenant-scoped and preserve stable record/relationship IDs. Passwords, hashes, sessions, tokens, API secrets, tenant/user IDs, owner permissions, roles, memberships, settings, audit history and AI credit/payment balances are excluded. Source, preview, validation-error and export chunks are encrypted at rest and retained for seven days; automated purge is disabled by default and runs only after the separate retention flag is explicitly enabled. Minimal job/audit metadata remains. Document metadata and attachments are available only in signed JSON archives with separate authorization. RecruitOS Preview archives are blocked from production imports. Generic templates are not verified vendor connectors.
      </div>
      <div className="billing-subscription-actions">
        <label>Operation
          <select value={operation} onChange={(event) => { setOperation(event.target.value); setJob(null); setPreview(null); setErrorCursor(-1); setErrorDone(true) }} disabled={busy}>
            <option value="export">Export workspace data</option>
            <option value="import">Import / migrate data</option>
          </select>
        </label>
        <label>Format
          <select value={format} onChange={(event) => { setFormat(event.target.value); if (event.target.value !== 'json') { setIncludeDocuments(false); setIncludeAttachments(false); setConfirmSensitiveData(false) } }} disabled={busy}>
            <option value="json">Versioned JSON archive</option>
            <option value="csv">CSV template</option>
            <option value="xlsx">Excel workbook (.xlsx)</option>
          </select>
        </label>
        {format !== 'json' && <label>Entity
          <select value={entityType} onChange={(event) => setEntityType(event.target.value)} disabled={busy}>
            {ENTITY_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>}
        {operation === 'import' && <label>Generic source adapter
          <select value={sourceSystem} onChange={(event) => setSourceSystem(event.target.value)} disabled={busy}>
            {Object.entries(DATA_MIGRATION_ADAPTERS).map(([value, adapter]) => <option key={value} value={value}>{adapter.label}</option>)}
          </select>
        </label>}
      </div>
      {operation === 'import' && <>
        <label className="team-access-add">Import file
          <input type="file" accept=".csv,.xlsx,.json,application/json,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => { setFile(event.target.files?.[0] || null) }} disabled={busy} />
        </label>
        <label>Field mapping JSON (source header → RecruitOS field)
          <textarea rows={3} value={mappingText} onChange={(event) => setMappingText(event.target.value)} disabled={busy} />
        </label>
        <div className="role-editor-actions">
          <button type="button" className="secondary-button" onClick={loadMappingTemplate} disabled={busy}>Load generic mapping template</button>
          <button type="button" className="secondary-button" onClick={downloadCsvTemplate} disabled={busy}>Download blank CSV template</button>
        </div>
        <small>{DATA_MIGRATION_ADAPTERS[sourceSystem]?.description} These are vendor-neutral starter aliases, not verified vendor connectors. Confirm source field meanings and stable relationship IDs before commit. Custom mapping overrides template aliases.</small>      </>}
      {format === 'json' && <div className="role-permission-toggles">
        <label><input type="checkbox" checked={includeDocuments} onChange={(event) => { setIncludeDocuments(event.target.checked); if (!event.target.checked) setIncludeAttachments(false) }} disabled={busy} /> Include document metadata</label>
        <label><input type="checkbox" checked={includeAttachments} onChange={(event) => setIncludeAttachments(event.target.checked)} disabled={busy || !includeDocuments} /> Include private document attachments (encrypted in the migration job store and re-encrypted under the destination tenant key on import)</label>
        {includeAttachments && <label><input type="checkbox" checked={confirmSensitiveData} onChange={(event) => setConfirmSensitiveData(event.target.checked)} disabled={busy} /> I explicitly authorize export/import of sensitive candidate and client attachments.</label>}
      </div>}
      <div className="role-editor-actions">
        <button type="button" className="primary-button" onClick={start} disabled={busy || (operation === 'import' && !file) || (includeAttachments && !confirmSensitiveData)}>
          {busy ? 'Working…' : operation === 'export' ? 'Create export' : 'Upload and preview'}
        </button>
        {operation === 'import' && ['created', 'uploading'].includes(job?.status) && file && <button type="button" className="secondary-button" onClick={resume} disabled={busy}>Resume upload</button>}
      </div>
      {error && <div className="document-error" role="alert">{error}</div>}
      {notice && <div className="team-access-note" role="status">{notice}</div>}
      {preview && <section className="billing-plan-section">
        <h3>Import preview · no records changed</h3>
        <div className="billing-current-plan">
          <div><span>Rows detected</span><strong>{preview.summary?.totalRows ?? 0}</strong></div>
          <div><span>Valid rows</span><strong>{preview.summary?.validRows ?? 0}</strong></div>
          <div><span>Duplicates skipped</span><strong>{preview.summary?.duplicateRows ?? 0}</strong></div>
          <div><span>Validation errors</span><strong>{preview.summary?.errorRows ?? 0}</strong></div>
        </div>
        {(preview.errors?.length > 0 || preview.summary?.errorRows > 0) && <div className="team-access-note">
          <p>Showing {preview.errors?.length ?? 0} of {preview.summary?.errorRows ?? preview.errors?.length ?? 0} validation errors. Every page is read from encrypted job chunks.</p>
          {preview.errors?.length > 0 && <pre className="document-error">{JSON.stringify(preview.errors, null, 2)}</pre>}
          <div className="role-editor-actions">
            <button type="button" className="secondary-button" onClick={() => downloadErrors(job.id).catch((reason) => setError(reason.message))} disabled={busy || errorDownloading}>Download full error report CSV</button>
            {!errorDone && <button type="button" className="secondary-button" onClick={() => loadErrors(job.id, errorCursor, true).catch((reason) => setError(reason.message))} disabled={busy || errorLoading}>
              {errorLoading ? 'Loading errors…' : 'Load next validation error page'}
            </button>}
          </div>
        </div>}
        {preview.duplicates?.length > 0 && <details><summary>Duplicate rows ({preview.duplicates.length})</summary><pre>{JSON.stringify(preview.duplicates.slice(0, 20), null, 2)}</pre></details>}
        <label><input type="checkbox" checked={confirmImport} onChange={(event) => setConfirmImport(event.target.checked)} disabled={busy || preview.summary?.errorRows > 0} /> I reviewed the preview and confirm importing valid records. Existing duplicates will be skipped.</label>
        {job?.status === 'previewed' && <button type="button" className="primary-button" onClick={commit} disabled={busy || !confirmImport || preview.summary?.errorRows > 0}>Commit import</button>}
      </section>}
      <section className="billing-plan-section">
        <div className="workspace-module-heading"><div><h3>Recent migration jobs</h3><p>Job access expires after seven days. The hourly encrypted-payload purge is disabled by default and runs only when the separate retention flag is explicitly enabled; minimal job and audit metadata is retained.</p></div></div>
        {jobs.length ? <div className="table-wrap"><table className="workspace-register-table"><thead><tr><th>Created</th><th>Operation</th><th>Format</th><th>Status</th><th>Progress</th><th>Audit</th></tr></thead><tbody>{jobs.map((item) => <tr key={item.id}><td>{new Date(item.created_at).toLocaleString('en-IN')}</td><td>{item.operation}</td><td>{item.format}</td><td>{item.status}</td><td>{item.progress?.totalRows ?? item.progress?.recordCount ?? item.progress?.sourceChunks ?? '—'}</td><td>{item.operation === 'export' && item.status === 'completed' && <button type="button" className="secondary-button" onClick={() => downloadExport(item).catch((reason) => setError(reason.message))}>Download</button>} <button type="button" className="secondary-button" onClick={() => loadJob(item.id).catch((reason) => setError(reason.message))}>Open</button> <button type="button" className="text-button" onClick={() => loadEvents(item.id).catch((reason) => setError(reason.message))}>View audit</button></td></tr>)}</tbody></table></div> : <div className="related-empty">No migration jobs yet.</div>}
        {eventsJobId && <div className="team-access-note"><strong>Job audit · {eventsJobId}</strong>{jobEvents.length ? jobEvents.map((event) => <p key={event.id}>{new Date(event.created_at).toLocaleString('en-IN')} · {event.event_type} · {event.actor_user_id || 'System'}</p>) : <p>No audit events returned.</p>}</div>}
      </section>
    </section>
  )
}
