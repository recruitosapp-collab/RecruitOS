import { useMemo, useState } from 'react'
import { nextRecordCode } from './recordIds'
import { writeDocument } from './documentStorage'
import { extractCvFilePreview } from './aiDocumentExtraction'
import { extractCandidateProfileFromText } from './candidateProfileExtraction'
import {
  CANDIDATE_IMPORT_FIELDS,
  buildCandidateImportPreview,
  findCandidateDuplicates,
  normalizeCandidateEmail,
  normalizeCandidatePhone,
  parseCandidateImportFile,
  suggestCandidateColumnMapping,
} from './candidateBulkImport'
import { persistCandidateBatch, persistCandidateWithPrivateCv } from './candidateIntakePersistence'

const EMPTY_CV_FIELDS = Object.freeze({
  name: '', email: '', phone: '', location: '', experience: '', role: '',
  skills: '', workHistoryText: '', educationText: '', recruiterId: '', vendorId: '',
})
const TEMPLATE_HEADERS = ['name', 'email', 'phone', 'role', 'location', 'experience', 'skills', 'workHistory', 'education', 'recruiter', 'vendor', 'source']
const MAX_CV_FILE_BYTES = 15 * 1024 * 1024

function splitList(value) {
  return [...new Set(String(value || '').split(/[,;|•·\n]+/).map((item) => item.trim()).filter(Boolean))]
}
function splitLines(value) {
  return String(value || '').split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
}
function uniqueCandidateId(records) {
  const used = new Set(records.map((item) => String(item.id)))
  let id = Date.now()
  while (used.has(String(id))) id += 1
  return id
}
function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the original CV file.'))
    reader.onerror = () => reject(reader.error || new Error('Could not read the original CV file.'))
    reader.readAsDataURL(file)
  })
}
function mimeForCv(file) {
  const extension = String(file.name || '').split('.').pop().toLowerCase()
  return ({
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    txt: 'text/plain',
    rtf: 'application/rtf',
  })[extension] || file.type || 'application/octet-stream'
}
function createCandidateRecord(draft, existing, source, at, recruiters = [], vendors = [], id = uniqueCandidateId(existing)) {
  const all = existing
  const recruiter = recruiters.find((item) => item.status === 'Active' && (String(item.id) === String(draft.recruiterId || '') || String(item.name || '').trim().toLowerCase() === String(draft.recruiter || '').trim().toLowerCase()))
  const vendor = vendors.find((item) => item.status === 'Active' && (String(item.id) === String(draft.vendorId || '') || String(item.name || '').trim().toLowerCase() === String(draft.vendor || draft.vendorName || '').trim().toLowerCase()))
  return {
    id,
    recordCode: nextRecordCode(all, 'CND'),
    name: String(draft.name || '').trim(),
    role: String(draft.role || '').trim(),
    email: String(draft.email || '').trim(),
    phone: String(draft.phone || '').trim(),
    location: String(draft.location || '').trim(),
    experience: String(draft.experience || '').trim(),
    skills: splitList(draft.skills),
    status: 'Sourced',
    source,
    recruiter: recruiter?.name || '',
    recruiterId: recruiter?.id || null,
    vendorId: vendor?.id || null,
    vendorName: vendor?.name || '',
    workHistory: splitLines(draft.workHistoryText),
    education: splitLines(draft.educationText),
    consentStatus: 'Not captured',
    consentDate: '',
    consentWithdrawnAt: '',
    retentionUntil: '',
    submissions: [],
    activities: [{ id: 'ACT-' + id, action: 'Candidate created from reviewed intake', details: source + ' · fields confirmed by user', at }],
    createdAt: at,
    updatedAt: at,
  }
}

function downloadCandidateTemplate() {
  const csv = TEMPLATE_HEADERS.join(',') + '\r\n'
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'recruitos-candidate-import-template.csv'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export default function CandidateIntake({
  candidates = [],
  recruiters = [],
  vendors = [],
  setCandidates,
  persistCandidates,
  setSelectedId,
  setDocuments,
  user,
}) {
  const [cvFile, setCvFile] = useState(null)
  const [cvReview, setCvReview] = useState(null)
  const [cvForm, setCvForm] = useState(EMPTY_CV_FIELDS)
  const [cvOpen, setCvOpen] = useState(false)
  const [cvBusy, setCvBusy] = useState(false)
  const [cvSaveBusy, setCvSaveBusy] = useState(false)
  const [cvError, setCvError] = useState('')
  const [cvNotice, setCvNotice] = useState('')
  const [pendingCvDocument, setPendingCvDocument] = useState(null)

  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkError, setBulkError] = useState('')
  const [bulkSummary, setBulkSummary] = useState('')
  const [bulkFileName, setBulkFileName] = useState('')
  const [bulkHeaders, setBulkHeaders] = useState([])
  const [bulkRecords, setBulkRecords] = useState([])
  const [bulkMapping, setBulkMapping] = useState({})
  const [bulkEdits, setBulkEdits] = useState({})
  const [bulkSelected, setBulkSelected] = useState({})

  const canEdit = user?.permissions?.canEdit !== false && user?.role !== 'Viewer'
  const bulkPreviewRows = useMemo(() => buildCandidateImportPreview({
    records: bulkRecords,
    mapping: bulkMapping,
    existingCandidates: candidates,
    edits: bulkEdits,
    recruiters,
    vendors,
  }), [bulkRecords, bulkMapping, candidates, bulkEdits, recruiters, vendors])
  const readyBulkRows = bulkPreviewRows.filter((row) => !row.errors.length && bulkSelected[row.index] !== false)
  const invalidBulkRows = bulkPreviewRows.filter((row) => row.errors.length > 0).length
  const skippedBulkRows = bulkPreviewRows.length - readyBulkRows.length

  const handleCvFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const extension = String(file.name || '').split('.').pop().toLowerCase()
    if (!['pdf', 'docx', 'txt', 'rtf'].includes(extension)) {
      setCvError('Choose a PDF, DOCX, RTF or UTF-8 TXT CV. Legacy DOC files must be converted first.')
      return
    }
    if (file.size > MAX_CV_FILE_BYTES) {
      setCvError('CV files must be 15 MB or smaller.')
      return
    }
    setCvFile(file)
    setCvReview(null)
    setCvForm(EMPTY_CV_FIELDS)
    setCvError('')
    setPendingCvDocument(null)
    setCvBusy(true)
    try {
      const preview = await extractCvFilePreview(file)
      const extracted = extractCandidateProfileFromText(preview.text)
      setCvReview({
        ...extracted,
        text: preview.text,
        warnings: [...(preview.warnings || []), ...(extracted.warnings || [])],
      })
      setCvForm({ ...EMPTY_CV_FIELDS, ...extracted.candidate })
    } catch (error) {
      setCvReview({
        candidate: EMPTY_CV_FIELDS,
        evidence: {},
        uncertainFields: Object.keys(EMPTY_CV_FIELDS),
        warnings: [error.message || 'Text extraction was unavailable. Complete the profile manually.'],
        text: '',
      })
      setCvForm(EMPTY_CV_FIELDS)
      setCvError('Text extraction was incomplete. You can enter the profile manually; the original file will still be stored privately after final confirmation.')
    } finally {
      setCvBusy(false)
      setCvOpen(true)
    }
  }

  const closeCvReview = () => {
    if (pendingCvDocument) {
      setCvOpen(false)
      setCvNotice('Candidate remains saved, but the private CV attachment is unconfirmed. Retry the same upload before navigating away or attach it from Documents.')
      return
    }
    setCvOpen(false)
    setCvFile(null)
    setCvReview(null)
    setCvForm(EMPTY_CV_FIELDS)
    setCvError('')
  }

  const saveCvCandidate = async (event) => {
    event.preventDefault()
    if (pendingCvDocument) {
      await retryPrivateCvUpload()
      return
    }
    if (!cvFile || !cvForm.name.trim() || !cvForm.role.trim()) {
      setCvError('Confirm the candidate full name and target role before saving.')
      return
    }
    if (cvForm.email && !normalizeCandidateEmail(cvForm.email)) {
      setCvError('Enter a valid email address or clear the field.')
      return
    }
    if (cvForm.phone && !normalizeCandidatePhone(cvForm.phone)) {
      setCvError('Phone must contain 7–15 digits or be left blank.')
      return
    }
    if (cvForm.recruiterId && !recruiters.some((item) => item.status === 'Active' && String(item.id) === String(cvForm.recruiterId))) {
      setCvError('Choose an active recruiter or leave the candidate unassigned.')
      return
    }
    if (cvForm.vendorId && !vendors.some((item) => item.status === 'Active' && String(item.id) === String(cvForm.vendorId))) {
      setCvError('Choose an active vendor or leave the candidate unassigned.')
      return
    }
    const duplicate = findCandidateDuplicates(cvForm, candidates)
    if (duplicate.ambiguous) {
      setCvError('The email and phone match different existing candidates. Resolve the identifiers manually before creating another profile.')
      return
    }
    if (duplicate.matches.length && !window.confirm('Possible existing candidate: ' + duplicate.matches.map((item) => item.name + (item.recordCode ? ' (' + item.recordCode + ')' : '')).join(', ') + '. Create a separate profile anyway?')) return
    if (!duplicate.matches.length) {
      const weakMatch = candidates.find((item) => String(item.name || '').normalize('NFKC').toLowerCase() === cvForm.name.trim().normalize('NFKC').toLowerCase()
        && String(item.role || '').normalize('NFKC').toLowerCase() === cvForm.role.trim().normalize('NFKC').toLowerCase())
      if (weakMatch && !window.confirm('Name and role resemble an existing candidate (' + (weakMatch.recordCode || weakMatch.name) + '). Create a separate profile anyway?')) return
    }
    if (typeof persistCandidates !== 'function') {
      setCvError('Workspace persistence is unavailable. No candidate was saved.')
      return
    }

    setCvSaveBusy(true)
    setCvError('')
    const at = new Date().toISOString()
    const candidate = createCandidateRecord(cvForm, candidates, 'CV upload', at, recruiters, vendors)
    let documentRecord = null
    try {
      const fileData = await readFileAsDataUrl(cvFile)
      documentRecord = {
        id: String(Date.now()) + '-candidate-cv',
        type: 'Candidate CV',
        title: cvFile.name,
        fileName: cvFile.name,
        fileSize: cvFile.size,
        mimeType: mimeForCv(cvFile),
        fileData,
        content: '',
        relatedRecordType: 'Candidates',
        relatedRecordId: candidate.id,
        candidateId: candidate.id,
        candidate: candidate.name,
        relatedTo: candidate.name,
        createdAt: at,
        updatedAt: at,
      }
      const result = await persistCandidateWithPrivateCv({
        candidate,
        existingCandidates: candidates,
        persistCandidates,
        writePrivateCv: () => writeDocument(documentRecord),
      })
      if (result.candidateSaved) {
        setCandidates(result.nextCandidates)
        setSelectedId?.(candidate.id)
      }
      if (result.ok) {
        setDocuments?.((items) => [documentRecord, ...(items || []).filter((item) => String(item.id) !== String(documentRecord.id))])
        setCvNotice('Candidate created. Original CV saved through the private document service; consent remains Not captured until explicitly recorded.')
        setCvOpen(false)
        setCvFile(null)
        setCvReview(null)
        setCvForm(EMPTY_CV_FIELDS)
      } else if (result.candidateSaved) {
        setPendingCvDocument(documentRecord)
        setCvError('Candidate profile is saved, but the private CV upload did not confirm. Retry the same document upload below; the candidate remains visible and no success is claimed.')
      } else {
        setCvError('Candidate was not saved. ' + (result.error?.message || 'Workspace persistence failed.'))
      }
    } catch (error) {
      setCvError(error.message || 'Candidate intake could not be saved.')
    } finally {
      setCvSaveBusy(false)
    }
  }

  const retryPrivateCvUpload = async () => {
    if (!pendingCvDocument || cvSaveBusy) return
    setCvSaveBusy(true)
    setCvError('')
    try {
      await writeDocument(pendingCvDocument)
      setDocuments?.((items) => [pendingCvDocument, ...(items || []).filter((item) => String(item.id) !== String(pendingCvDocument.id))])
      setPendingCvDocument(null)
      setCvFile(null)
      setCvReview(null)
      setCvForm(EMPTY_CV_FIELDS)
      setCvOpen(false)
      setCvNotice('Original CV upload confirmed and linked to the saved candidate.')
    } catch (error) {
      setCvError('Private CV upload is still unconfirmed. Candidate remains saved; retry again or use Documents to inspect the linked file. ' + (error.message || ''))
    } finally {
      setCvSaveBusy(false)
    }
  }

  const handleBulkFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBulkError('')
    setBulkSummary('')
    setBulkBusy(true)
    try {
      const parsed = await parseCandidateImportFile(file)
      setBulkFileName(file.name)
      setBulkHeaders(parsed.headers)
      setBulkRecords(parsed.records)
      setBulkMapping(suggestCandidateColumnMapping(parsed.headers))
      setBulkEdits({})
      setBulkSelected(Object.fromEntries(parsed.records.map((row, index) => [index, true])))
      setBulkOpen(true)
    } catch (error) {
      setBulkError(error.message || 'Could not parse the candidate import file.')
    } finally {
      setBulkBusy(false)
    }
  }

  const updateBulkEdit = (index, field, value) => {
    setBulkEdits((current) => ({
      ...current,
      [index]: { ...(current[index] || {}), [field]: value },
    }))
  }

  const commitBulkImport = async () => {
    if (!readyBulkRows.length || bulkBusy) return
    const confirmed = window.confirm(
      'Import ' + readyBulkRows.length + ' candidates into this workspace? ' +
      skippedBulkRows + ' invalid or skipped rows will not be imported. Nothing is saved until this confirmation.'
    )
    if (!confirmed) return
    if (typeof persistCandidates !== 'function') {
      setBulkError('Workspace persistence is unavailable. No candidates were imported.')
      return
    }
    setBulkBusy(true)
    setBulkError('')
    const at = new Date().toISOString()
    let next = [...candidates]
    const records = readyBulkRows.map((row) => {
      const record = createCandidateRecord({
        ...row.candidate,
        workHistoryText: row.candidate.workHistory,
        educationText: row.candidate.education,
      }, next, row.candidate.source || (row.candidate.vendorId ? 'Vendor' : 'Bulk import'), at, recruiters, vendors)
      next = [record, ...next]
      return record
    })
    const result = await persistCandidateBatch({
      records,
      existingCandidates: candidates,
      persistCandidates,
    })
    if (result.ok) {
      setCandidates(result.nextCandidates)
      setSelectedId?.(records[0]?.id)
      setBulkSummary('Imported ' + result.imported + ' candidates. Skipped ' + skippedBulkRows + ' rows (' + invalidBulkRows + ' invalid or duplicate).')
      setBulkOpen(false)
      setBulkRecords([])
    } else {
      setBulkError('0 candidates imported; ' + result.failed + ' selected rows failed to save. No partial import is reported. ' + (result.error?.message || 'Workspace save failed.'))
    }
    setBulkBusy(false)
  }

  return (
    <>
      <div className="candidate-intake-tools">
        <label className="secondary-button">Add from CV<input type="file" accept=".pdf,.docx,.txt,.rtf" hidden disabled={!canEdit || cvBusy || Boolean(pendingCvDocument)} onChange={handleCvFile} /></label>
        <label className="secondary-button">Bulk import<input type="file" accept=".csv,.xlsx,.xls" hidden disabled={!canEdit || bulkBusy} onChange={handleBulkFile} /></label>
        <button type="button" className="text-button" disabled={!canEdit} onClick={downloadCandidateTemplate}>Download template</button>
      </div>
      {cvBusy && <div className="document-info" role="status">Extracting CV text locally. No candidate or document is being saved.</div>}
      {bulkBusy && !bulkOpen && <div className="document-info" role="status">Reading import file. No candidate rows are being saved.</div>}
      {cvNotice && <div className="document-info" role="status">{cvNotice}</div>}
      {cvError && !cvOpen && <div className="document-error" role="alert">{cvError}{pendingCvDocument && <button type="button" className="secondary-button" disabled={cvSaveBusy} onClick={retryPrivateCvUpload}>Retry private CV upload</button>}</div>}
      {bulkError && !bulkOpen && <div className="document-error" role="alert">{bulkError}</div>}
      {bulkSummary && <div className="document-info" role="status">{bulkSummary}</div>}

      {cvOpen && (
        <div className="crm-modal-backdrop" role="presentation">
          <section className="crm-modal candidate-intake-modal" role="dialog" aria-modal="true" aria-labelledby="candidate-cv-review-title">
            <div className="candidate-heading">
              <div><h2 id="candidate-cv-review-title">Review CV-assisted candidate</h2><p>{cvFile?.name || 'Original CV'} · {cvFile ? Math.ceil(cvFile.size / 1024) + ' KB' : ''}</p></div>
              <button type="button" className="crm-row-action" aria-label="Close" onClick={closeCvReview}>×</button>
            </div>
            <div className="candidate-intake-review-note">
              <strong>Nothing is saved yet.</strong> Check every field. The original CV is uploaded to the existing private document service only after you confirm candidate creation. Consent is not inferred from the upload.
            </div>
            {cvReview?.warnings?.map((warning, index) => <div className="document-info" role="status" key={index}>{warning}</div>)}
            {cvError && <div className="document-error" role="alert">{cvError}</div>}
            {pendingCvDocument && <div className="document-info" role="status">The candidate profile is already saved. Only the private CV attachment is pending; do not create another candidate.</div>}
            <form onSubmit={saveCvCandidate}>
              <div className="crm-form-grid">
                {[
                  ['name', 'Full name', true],
                  ['email', 'Email', false],
                  ['phone', 'Phone', false],
                  ['location', 'Location', false],
                  ['experience', 'Experience', false],
                  ['role', 'Target role', true],
                  ['skills', 'Skills (comma separated)', false],
                ].map(([field, label, required]) => (
                  <label key={field}>
                    {label}
                    {cvReview?.uncertainFields?.includes(field) && <span className="candidate-intake-field-warning">Needs review</span>}
                    <input
                      required={required}
                      type={field === 'email' ? 'email' : 'text'}
                      value={cvForm[field] || ''}
                      disabled={Boolean(pendingCvDocument)}
                      onChange={(event) => setCvForm((current) => ({ ...current, [field]: event.target.value }))}
                    />
                    {cvReview?.evidence?.[field]?.quote && <small className="candidate-intake-evidence">Source: {cvReview.evidence[field].quote}</small>}
                  </label>
                ))}
                <label>
                  Assigned recruiter
                  <select value={cvForm.recruiterId || ''} disabled={Boolean(pendingCvDocument)} onChange={(event) => setCvForm((current) => ({ ...current, recruiterId: event.target.value }))}>
                    <option value="">Unassigned</option>
                    {recruiters.filter((item) => item.status === 'Active').map((item) => <option key={item.id} value={item.id}>{item.name} · {item.email || 'Recruiter'}</option>)}
                  </select>
                </label>
                <label>
                  Source vendor
                  <select value={cvForm.vendorId || ''} disabled={Boolean(pendingCvDocument)} onChange={(event) => setCvForm((current) => ({ ...current, vendorId: event.target.value }))}>
                    <option value="">No vendor</option>
                    {vendors.filter((item) => item.status === 'Active').map((item) => <option key={item.id} value={item.id}>{item.name} · {item.recordCode || 'Vendor'}</option>)}
                  </select>
                </label>
                <label className="form-wide">
                  Work history (source text; edit before saving)
                  {cvReview?.uncertainFields?.includes('workHistoryText') && <span className="candidate-intake-field-warning">Needs review</span>}
                  <textarea rows="4" value={cvForm.workHistoryText} disabled={Boolean(pendingCvDocument)} onChange={(event) => setCvForm((current) => ({ ...current, workHistoryText: event.target.value }))} />
                </label>
                <label className="form-wide">
                  Education (source text; edit before saving)
                  {cvReview?.uncertainFields?.includes('educationText') && <span className="candidate-intake-field-warning">Needs review</span>}
                  <textarea rows="3" value={cvForm.educationText} disabled={Boolean(pendingCvDocument)} onChange={(event) => setCvForm((current) => ({ ...current, educationText: event.target.value }))} />
                </label>
              </div>
              {cvReview?.text && <details className="candidate-intake-source-preview"><summary>View extracted text used for this draft</summary><pre>{cvReview.text.slice(0, 12_000)}</pre></details>}
              <div className="candidate-intake-consent-note">Consent: Not captured. Retention review date: not set. Review and record these separately before sharing the CV with clients.</div>
              <div className="crm-form-actions">
                {!pendingCvDocument && <button type="button" className="secondary-button" onClick={closeCvReview}>Cancel</button>}
                <button type="submit" className="primary-button" disabled={cvSaveBusy || cvBusy || !canEdit}>
                  {cvSaveBusy ? 'Saving…' : pendingCvDocument ? 'Retry private CV upload' : 'Create candidate and securely attach CV'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {bulkOpen && (
        <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !bulkBusy) setBulkOpen(false) }}>
          <section className="crm-modal candidate-intake-modal candidate-bulk-modal" role="dialog" aria-modal="true" aria-labelledby="candidate-bulk-title">
            <div className="candidate-heading">
              <div><h2 id="candidate-bulk-title">Review bulk candidate import</h2><p>{bulkFileName} · {bulkPreviewRows.length} rows</p></div>
              <button type="button" className="crm-row-action" aria-label="Close" disabled={bulkBusy} onClick={() => setBulkOpen(false)}>×</button>
            </div>
            <div className="candidate-intake-review-note"><strong>Preview only.</strong> Map columns, correct rows and skip errors. No candidate is saved until you confirm the final import.</div>
            <div className="candidate-intake-mapping">
              {CANDIDATE_IMPORT_FIELDS.map((field) => (
                <label key={field.key}>{field.label}
                  <select value={bulkMapping[field.key] || ''} onChange={(event) => setBulkMapping((current) => ({ ...current, [field.key]: event.target.value }))}>
                    <option value="">Not mapped</option>
                    {bulkHeaders.map((header) => <option key={header} value={header}>{header}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <div className="candidate-intake-import-summary">
              <span>{readyBulkRows.length} ready to import</span>
              <span>{invalidBulkRows} rows need correction or skipping</span>
              <span>{skippedBulkRows} total skipped</span>
            </div>
            <div className="table-wrap candidate-intake-preview-wrap">
              <table className="candidates-table candidate-intake-preview-table">
                <thead><tr><th>Import</th><th>Row</th><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th>Location</th><th>Experience</th><th>Skills</th><th>Recruiter</th><th>Vendor</th><th>Validation</th></tr></thead>
                <tbody>
                  {bulkPreviewRows.map((row) => (
                    <tr key={row.index}>
                      <td><input type="checkbox" aria-label={'Import row ' + row.rowNumber} checked={bulkSelected[row.index] !== false} disabled={bulkBusy || row.errors.length > 0} onChange={(event) => setBulkSelected((current) => ({ ...current, [row.index]: event.target.checked }))} /></td>
                      <td>{row.rowNumber}</td>
                      {['name', 'email', 'phone', 'role', 'location', 'experience', 'skills'].map((field) => (
                        <td key={field}><input aria-label={'Row ' + row.rowNumber + ' ' + field} value={row.candidate[field] || ''} onChange={(event) => updateBulkEdit(row.index, field, event.target.value)} disabled={bulkBusy} /></td>
                      ))}
                      <td><select aria-label={'Row ' + row.rowNumber + ' recruiter'} value={row.candidate.recruiterId || ''} onChange={(event) => { const item = recruiters.find((value) => String(value.id) === event.target.value); updateBulkEdit(row.index, 'recruiter', item?.name || '') }} disabled={bulkBusy}><option value="">Unassigned</option>{recruiters.filter((item) => item.status === 'Active').map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></td>
                      <td><select aria-label={'Row ' + row.rowNumber + ' vendor'} value={row.candidate.vendorId || ''} onChange={(event) => { const item = vendors.find((value) => String(value.id) === event.target.value); updateBulkEdit(row.index, 'vendor', item?.name || '') }} disabled={bulkBusy}><option value="">No vendor</option>{vendors.filter((item) => item.status === 'Active').map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></td>
                      <td>
                        {row.errors.map((error, index) => <div className="candidate-intake-row-error" key={index}>{error}</div>)}
                        {row.warnings.map((warning, index) => <div className="candidate-intake-row-warning" key={index}>{warning}</div>)}
                        {!row.errors.length && !row.warnings.length && <span className="candidate-intake-row-ready">Ready</span>}
                        <details><summary>Work history / education</summary>
                          <label>Work history<textarea rows="2" value={row.candidate.workHistory || ''} onChange={(event) => updateBulkEdit(row.index, 'workHistory', event.target.value)} disabled={bulkBusy} /></label>
                          <label>Education<textarea rows="2" value={row.candidate.education || ''} onChange={(event) => updateBulkEdit(row.index, 'education', event.target.value)} disabled={bulkBusy} /></label>
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {bulkError && <div className="document-error" role="alert">{bulkError}</div>}
            <div className="crm-form-actions">
              <button type="button" className="secondary-button" disabled={bulkBusy} onClick={() => setBulkOpen(false)}>Cancel</button>
              <button type="button" className="primary-button" disabled={bulkBusy || !readyBulkRows.length || !canEdit} onClick={commitBulkImport}>
                {bulkBusy ? 'Importing…' : 'Import ' + readyBulkRows.length + ' selected candidates'}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
