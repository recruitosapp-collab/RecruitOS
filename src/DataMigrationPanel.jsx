import { useCallback, useEffect, useState } from 'react'

const JOBS_ENDPOINT = '/api/integrations/data-migration/jobs'
const CHUNK_BYTES = 256 * 1024
const MAX_FILE_BYTES = 50 * 1024 * 1024
const ENTITY_TYPES = [
  ['clients', 'Clients'], ['requirements', 'Requirements'], ['candidates', 'Candidates'],
  ['submissions', 'Submissions'], ['interviews', 'Interviews'], ['agreements', 'Agreements'],
  ['placements', 'Placements'], ['invoices', 'Invoices'], ['collections', 'Collections'],
  ['recruiters', 'Recruiters'], ['vendors', 'Vendors'], ['documents', 'Documents'],
]
const TABULAR_ENTITY_TYPES = ENTITY_TYPES.filter(([value]) => value !== 'documents')
const SOURCE_SYSTEMS = [
  ['generic', 'Generic CSV / JSON'], ['generic-ats', 'Generic ATS'],
  ['generic-hrms', 'Generic HRMS'], ['generic-crm', 'Generic CRM'],
]

async function requestJson(url, options = {}) {
  const response = await fetch(url, { credentials: 'same-origin', ...options })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || ('Request failed (' + response.status + ').'))
  return payload
}

function makeIdempotencyKey() {
  return globalThis.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2))
}

async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('')
}

function toBase64(bytes) {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

function fromBase64(value) {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

async function buildFileManifest(file) {
  if (!file) throw new Error('Choose a file to import.')
  if (!file.size || file.size > MAX_FILE_BYTES) throw new Error('Import files must be between 1 byte and 50 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const chunks = []
  for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
    chunks.push(bytes.slice(offset, Math.min(bytes.length, offset + CHUNK_BYTES)))
  }
  if (!chunks.length || chunks.length > 200) throw new Error('Import exceeds the resumable 200-chunk limit.')
  const chunkSha256s = await Promise.all(chunks.map(sha256Hex))
  return { bytes, manifest: { totalBytes: bytes.length, chunkCount: chunks.length, chunkSha256s, sha256: await sha256Hex(bytes) } }
}

function sameManifest(left, right) {
  return Boolean(left && right
    && left.totalBytes === right.totalBytes
    && left.chunkCount === right.chunkCount
    && left.sha256 === right.sha256
    && Array.isArray(left.chunkSha256s)
    && left.chunkSha256s.length === right.chunkSha256s.length
    && left.chunkSha256s.every((value, index) => value === right.chunkSha256s[index]))
}

function formatBytes(value) {
  const bytes = Number(value) || 0
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
}

function exportName(job) {
  return job.format === 'json' ? 'RecruitOS-data-archive-v1.json' : 'RecruitOS-' + (job.entity_type || 'data') + '.' + job.format
}

function exportContentType(format) {
  if (format === 'csv') return 'text/csv;charset=utf-8'
  if (format === 'xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  return 'application/json'
}

function parseMapping(value) {
  let mapping
  try { mapping = JSON.parse(value || '{}') } catch { throw new Error('Field mapping must be valid JSON.') }
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) throw new Error('Field mapping must be a JSON object.')
  return mapping
}

/** Owner-only import/export. Import commit always requires an explicit confirmation. */
export default function DataMigrationPanel({ user }) {
  const [operation, setOperation] = useState('export')
  const [format, setFormat] = useState('json')
  const [entityType, setEntityType] = useState('candidates')
  const [sourceSystem, setSourceSystem] = useState('generic')
  const [mappingJson, setMappingJson] = useState('{}')
  const [includeDocuments, setIncludeDocuments] = useState(false)
  const [includeAttachments, setIncludeAttachments] = useState(false)
  const [confirmSensitiveData, setConfirmSensitiveData] = useState(false)
  const [selectedFile, setSelectedFile] = useState(null)
  const [jobs, setJobs] = useState([])
  const [loadingJobs, setLoadingJobs] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [progress, setProgress] = useState(null)
  const [activeImportJobId, setActiveImportJobId] = useState('')
  const [preview, setPreview] = useState(null)
  const [commitConfirmed, setCommitConfirmed] = useState(false)

  const loadJobs = useCallback(async () => {
    setLoadingJobs(true)
    try {
      const result = await requestJson(JOBS_ENDPOINT + '?limit=25')
      setJobs(Array.isArray(result.jobs) ? result.jobs : [])
    } catch (loadError) {
      setError(loadError.message || 'Could not load migration jobs.')
    } finally {
      setLoadingJobs(false)
    }
  }, [])

  useEffect(() => {
    if (user?.isOwner) loadJobs()
  }, [loadJobs, user?.isOwner])

  async function downloadExport(job) {
    const parts = []
    let after = -1
    let done = false
    let expectedIndex = 0
    while (!done) {
      const page = await requestJson(JOBS_ENDPOINT + '/' + job.id + '/download?after=' + after)
      const chunks = Array.isArray(page.chunks) ? page.chunks : []
      for (const chunk of chunks) {
        if (chunk.chunkIndex !== expectedIndex) throw new Error('Export artifact chunks are incomplete or out of order.')
        const bytes = fromBase64(chunk.payload?.base64 || '')
        if (!bytes.length || (chunk.checksum && await sha256Hex(bytes) !== chunk.checksum)) throw new Error('Export artifact checksum verification failed.')
        parts.push(bytes)
        expectedIndex += 1
      }
      if (page.done === true) done = true
      else if (!chunks.length || !Number.isInteger(page.nextAfter) || page.nextAfter <= after) throw new Error('Export download could not advance to the next chunk.')
      else after = page.nextAfter
    }
    const blob = new Blob(parts, { type: exportContentType(job.format) })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = exportName(job)
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1500)
  }

  async function startExport() {
    setError('')
    setNotice('')
    setBusy('export')
    setProgress({ phase: 'Creating export', current: 0, total: 1 })
    try {
      if (includeAttachments && (!includeDocuments || !confirmSensitiveData)) throw new Error('Private attachments require document inclusion and explicit sensitive-data confirmation.')
      const idempotencyKey = makeIdempotencyKey()
      const body = {
        operation: 'export', format, entityType: format === 'json' ? null : entityType,
        sourceSystem: 'generic', mapping: {},
        options: {
          includeDocuments: format === 'json' && includeDocuments,
          includeAttachments: format === 'json' && includeAttachments,
          confirmSensitiveData: format === 'json' && includeAttachments && confirmSensitiveData,
        },
        idempotencyKey,
      }
      const result = await requestJson(JOBS_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
        body: JSON.stringify(body),
      })
      if (!result.job?.id) throw new Error('Export job was not created.')
      setProgress({ phase: 'Downloading export', current: 0, total: 1 })
      await downloadExport(result.job)
      setNotice('Export downloaded. The completed job remains in the audit list.')
      await loadJobs()
    } catch (exportError) {
      setError(exportError.message || 'Export could not be completed.')
    } finally {
      setBusy('')
      setProgress(null)
    }
  }

  async function uploadAndPreview(jobId, bytes, manifest) {
    const details = await requestJson(JOBS_ENDPOINT + '/' + jobId)
    if (!sameManifest(details.job?.options?.sourceManifest, manifest)) throw new Error('Selected file does not match this import job source manifest.')
    const uploaded = new Set(Array.isArray(details.uploadedChunkIndexes) ? details.uploadedChunkIndexes : [])
    for (let index = 0; index < manifest.chunkCount; index += 1) {
      if (uploaded.has(index)) continue
      const part = bytes.subarray(index * CHUNK_BYTES, Math.min(bytes.length, (index + 1) * CHUNK_BYTES))
      await requestJson(JOBS_ENDPOINT + '/' + jobId + '/chunks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chunkIndex: index, contentBase64: toBase64(part), sha256: manifest.chunkSha256s[index] }),
      })
      setProgress({ phase: 'Uploading source file', current: index + 1, total: manifest.chunkCount })
    }
    setProgress({ phase: 'Validating import preview', current: 1, total: 1 })
    const result = await requestJson(JOBS_ENDPOINT + '/' + jobId + '/preview', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
    })
    setPreview({
      jobId,
      summary: result.summary || result.job?.result || {},
      errors: Array.isArray(result.errors) ? result.errors : [],
      duplicates: Array.isArray(result.duplicates) ? result.duplicates : [],
    })
    setCommitConfirmed(false)
    setNotice('Import preview is ready. Review validation results before committing.')
    await loadJobs()
  }

  async function startImport() {
    setError('')
    setNotice('')
    setBusy('import')
    setProgress({ phase: 'Preparing source manifest', current: 0, total: 1 })
    try {
      if (!selectedFile) throw new Error('Choose a JSON, CSV or XLSX file first.')
      const extension = selectedFile.name.split('.').pop().toLowerCase()
      if (extension !== format) throw new Error('Selected file extension does not match the chosen format.')
      if (includeAttachments && (!includeDocuments || !confirmSensitiveData)) throw new Error('Private attachments require document inclusion and explicit sensitive-data confirmation.')
      const mapping = parseMapping(mappingJson)
      const { bytes, manifest } = await buildFileManifest(selectedFile)
      const idempotencyKey = makeIdempotencyKey()
      const body = {
        operation: 'import', format, entityType: format === 'json' ? null : entityType,
        sourceSystem, mapping,
        options: {
          includeDocuments: format === 'json' && includeDocuments,
          includeAttachments: format === 'json' && includeAttachments,
          confirmSensitiveData: format === 'json' && includeAttachments && confirmSensitiveData,
          sourceManifest: manifest,
        },
        idempotencyKey,
      }
      const result = await requestJson(JOBS_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
        body: JSON.stringify(body),
      })
      if (!result.job?.id) throw new Error('Import job was not created.')
      setActiveImportJobId(result.job.id)
      await uploadAndPreview(result.job.id, bytes, manifest)
    } catch (importError) {
      setError(importError.message || 'Import upload or preview failed.')
    } finally {
      setBusy('')
      setProgress(null)
    }
  }

  async function resumeImport(jobId) {
    setError('')
    setNotice('')
    setBusy('resume')
    setProgress({ phase: 'Checking resumable upload', current: 0, total: 1 })
    try {
      if (!selectedFile) throw new Error('Select the original source file before resuming this import.')
      const { bytes, manifest } = await buildFileManifest(selectedFile)
      setActiveImportJobId(jobId)
      await uploadAndPreview(jobId, bytes, manifest)
    } catch (resumeError) {
      setError(resumeError.message || 'Import upload could not be resumed.')
    } finally {
      setBusy('')
      setProgress(null)
    }
  }

  async function commitImport() {
    setError('')
    setNotice('')
    if (!preview?.jobId) return
    if (Number(preview.summary?.errorRows || 0) > 0) {
      setError('Resolve every validation error before committing this import.')
      return
    }
    if (!commitConfirmed) {
      setError('Confirm the import commit explicitly before proceeding.')
      return
    }
    setBusy('commit')
    try {
      const result = await requestJson(JOBS_ENDPOINT + '/' + preview.jobId + '/commit', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirm: true }),
      })
      setNotice('Import committed: ' + (result.result?.totalImported ?? 0) + ' records. The server confirmed the transaction.')
      setPreview(null)
      setActiveImportJobId('')
      setCommitConfirmed(false)
      await loadJobs()
    } catch (commitError) {
      setError(commitError.message || 'Import commit could not be confirmed. Review the job before retrying.')
    } finally {
      setBusy('')
    }
  }

  async function downloadExistingJob(job) {
    setError('')
    setNotice('')
    setBusy('download')
    try {
      await downloadExport(job)
      setNotice('Export downloaded and checksum-verified.')
    } catch (downloadError) {
      setError(downloadError.message || 'Export download failed.')
    } finally {
      setBusy('')
    }
  }

  if (!user?.isOwner) return <section className="panel"><h2>Owner access required</h2><p>Data Migration is available only to the active workspace owner.</p></section>

  const tabular = format !== 'json'
  const errorRows = Number(preview?.summary?.errorRows || 0)
  const validRows = Number(preview?.summary?.validRows || 0)

  return (
    <section className="data-migration-module">
      <div className="section-heading">
        <div><h2>Integrations &amp; Data Migration</h2><p>Owner-only, tenant-scoped CSV, XLSX and signed JSON import/export.</p></div>
        <button type="button" className="secondary-button" onClick={loadJobs} disabled={loadingJobs || Boolean(busy)}>{loadingJobs ? 'Refreshing…' : 'Refresh jobs'}</button>
      </div>
      <section className="panel">
        <div className="panel-heading"><div><h3>New migration job</h3><p>Imports are staged in resumable chunks. Nothing is committed until you confirm the preview.</p></div></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14 }}>
          <label>Operation<select value={operation} onChange={(event) => { setOperation(event.target.value); setPreview(null); setError('') }}><option value="export">Export workspace</option><option value="import">Import file</option></select></label>
          <label>Format<select value={format} onChange={(event) => { setFormat(event.target.value); setPreview(null); setError('') }}><option value="json">Signed JSON archive</option><option value="csv">CSV</option><option value="xlsx">Excel XLSX</option></select></label>
          {tabular && <label>Entity<select value={entityType} onChange={(event) => setEntityType(event.target.value)}>{TABULAR_ENTITY_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
          {operation === 'import' && <label>Source system<select value={sourceSystem} onChange={(event) => setSourceSystem(event.target.value)}>{SOURCE_SYSTEMS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
        </div>
        {operation === 'import' && <div style={{ marginTop: 14 }}>
          <label>Source file<input type="file" accept=".json,.csv,.xlsx" onChange={(event) => { setSelectedFile(event.target.files?.[0] || null); setPreview(null); setError('') }} /></label>
          {selectedFile && <small>{selectedFile.name} · {formatBytes(selectedFile.size)}</small>}
          <label style={{ display: 'block', marginTop: 12 }}>Field mapping (JSON object)<textarea rows={3} value={mappingJson} onChange={(event) => setMappingJson(event.target.value)} spellCheck="false" /></label>
          <small>Map source column names to RecruitOS fields, for example: {'{"First Name":"name","Email":"email"}'}.</small>
        </div>}
        {format === 'json' && <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
          <label><input type="checkbox" checked={includeDocuments} onChange={(event) => { setIncludeDocuments(event.target.checked); if (!event.target.checked) { setIncludeAttachments(false); setConfirmSensitiveData(false) } }} /> Include document metadata</label>
          <label><input type="checkbox" checked={includeAttachments} disabled={!includeDocuments} onChange={(event) => { setIncludeAttachments(event.target.checked); if (!event.target.checked) setConfirmSensitiveData(false) }} /> Include private document attachments</label>
          {includeAttachments && <label><input type="checkbox" checked={confirmSensitiveData} onChange={(event) => setConfirmSensitiveData(event.target.checked)} /> I explicitly authorize handling sensitive document attachments for this job</label>}
        </div>}
        {operation === 'import' ? <p><strong>Safety:</strong> the file is hashed, uploaded in 256 KiB chunks, and validated against tenant relationships and workspace/document snapshots. The final database transaction requires your explicit confirmation.</p> : <p>Exports are assembled from a consistent tenant snapshot. If workspace or document data changes during generation, the export is rejected.</p>}
        {progress && <p role="status">{progress.phase}{progress.total > 1 ? ' · ' + progress.current + ' / ' + progress.total : '…'}</p>}
        {error && <p role="alert" className="danger-text">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
          {operation === 'export'
            ? <button type="button" className="primary-button" onClick={startExport} disabled={Boolean(busy) || (includeAttachments && (!includeDocuments || !confirmSensitiveData))}>{busy === 'export' ? 'Preparing export…' : 'Create and download export'}</button>
            : <button type="button" className="primary-button" onClick={startImport} disabled={Boolean(busy) || !selectedFile || (includeAttachments && (!includeDocuments || !confirmSensitiveData))}>{busy === 'import' ? 'Uploading and validating…' : 'Upload and preview import'}</button>}
          {activeImportJobId && selectedFile && <button type="button" className="secondary-button" onClick={() => resumeImport(activeImportJobId)} disabled={Boolean(busy)}>Resume current upload</button>}
        </div>
      </section>
      {preview && <section className="panel">
        <div className="panel-heading"><div><h3>Import validation preview</h3><p>Duplicate records are skipped. Any validation error blocks the commit.</p></div></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
          <div><strong>{preview.summary.totalRows ?? 0}</strong><small>Total rows</small></div>
          <div><strong>{validRows}</strong><small>Valid rows</small></div>
          <div><strong>{preview.summary.duplicateRows ?? 0}</strong><small>Duplicates to skip</small></div>
          <div><strong>{errorRows}</strong><small>Validation errors</small></div>
        </div>
        {preview.errors.length > 0 && <ul>{preview.errors.slice(0, 10).map((item, index) => <li key={index}>{item.message || JSON.stringify(item)}</li>)}</ul>}
        {preview.duplicates.length > 0 && <p>{preview.duplicates.length} duplicate samples returned. Existing records are preserved.</p>}
        {errorRows === 0 && <label style={{ display: 'block', marginTop: 12 }}><input type="checkbox" checked={commitConfirmed} onChange={(event) => setCommitConfirmed(event.target.checked)} /> I reviewed this preview and authorize the import transaction for this workspace.</label>}
        <button type="button" className="primary-button" onClick={commitImport} disabled={Boolean(busy) || errorRows > 0 || !commitConfirmed}>{busy === 'commit' ? 'Committing…' : 'Commit import'}</button>
      </section>}
      <section className="panel">
        <div className="panel-heading"><div><h3>Recent migration jobs</h3><p>Encrypted chunk storage, job history and cancellation are tenant-scoped.</p></div></div>
        {loadingJobs && <p>Loading jobs…</p>}
        {!loadingJobs && !jobs.length && <p>No migration jobs yet.</p>}
        {!!jobs.length && <div className="table-wrap"><table className="workspace-register-table">
          <thead><tr><th>OPERATION</th><th>FORMAT</th><th>STATUS</th><th>CREATED</th><th>EXPIRES</th><th>ACTIONS</th></tr></thead>
          <tbody>{jobs.map((job) => {
            const resumable = job.operation === 'import' && ['created', 'uploading'].includes(job.status)
            const downloadable = job.operation === 'export' && job.status === 'completed'
            return <tr key={job.id}>
              <td>{job.operation}</td><td>{job.format}{job.entity_type ? ' · ' + job.entity_type : ''}</td><td>{job.status}</td>
              <td>{formatDate(job.created_at)}</td><td>{formatDate(job.expires_at)}</td>
              <td style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {downloadable && <button type="button" className="text-button" onClick={() => downloadExistingJob(job)} disabled={Boolean(busy)}>Download</button>}
                {resumable && <button type="button" className="text-button" onClick={() => resumeImport(job.id)} disabled={Boolean(busy) || !selectedFile}>Resume</button>}
              </td>
            </tr>
          })}</tbody>
        </table></div>}
      </section>
    </section>
  )
}
