import { useMemo, useRef, useState } from 'react'
import { nextRecordCode } from './recordIds'
import { advanceRequirementStatus } from './requirementStatus'
import { updateDocumentRetention } from './documentStorage'
import { linkedCandidateForDocument } from './candidateCvRetention'

const parseCandidateCsv = (text) => {
  const rows = []
  let row = [], cell = '', quoted = false
  const input = String(text || '').replace(/^\uFEFF/, '')
  for (let i = 0; i < input.length; i++) {
    const char = input[i]
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { cell += '"'; i++ }
      else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"') quoted = true
    else if (char === ',') { row.push(cell); cell = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some(value => value.trim())) rows.push(row)
      row = []
    } else cell += char
  }
  if (quoted) return { records: [], errors: ['CSV contains an unclosed quoted field. Check the file formatting.'] }
  row.push(cell)
  if (row.some(value => value.trim())) rows.push(row)
  if (rows.length < 2) return { records: [], errors: ['CSV must contain a header row and at least one candidate row.'] }
  const headers = rows[0].map(value => value.trim().toLowerCase().replace(/[\s_-]+/g, ''))
  if (!headers.some(header => ['name','fullname','candidatename'].includes(header)) || !headers.some(header => ['role','targetrole','jobtitle'].includes(header))) return { records: [], errors: ['CSV headers must include candidate name and role. Download the template for supported columns.'] }
  if (new Set(headers).size !== headers.length) return { records: [], errors: ['CSV contains duplicate column headers. Rename duplicate columns and try again.'] }
  const get = (record, names) => {
    const index = names.map(name => headers.indexOf(name.toLowerCase().replace(/[\s_-]+/g, ''))).find(index => index >= 0)
    return index >= 0 ? String(record[index] || '').trim() : ''
  }
  const errors = []
  const records = rows.slice(1).map((values, index) => {
    const name = get(values, ['name', 'fullname', 'candidatename'])
    const role = get(values, ['role', 'targetrole', 'jobtitle'])
    if (!name || !role) errors.push('Row ' + (index + 2) + ': name and role are required.')
    const skills = get(values, ['skills', 'skill'])
    const status = get(values, ['status', 'pipelinestatus'])
    const consent = get(values, ['consentstatus', 'consent'])
    const source = get(values, ['source', 'candidatesource'])
    const ownershipVendorName = get(values, ['ownershipvendor', 'candidateownershipvendor'])
    const ownershipStartDate = get(values, ['ownershipstartdate', 'ownershipsubmitteddate'])
    const ownershipValidUntil = get(values, ['ownershipvaliduntil', 'ownershipexpirydate'])
    const ownershipStatusRaw = get(values, ['ownershipstatus'])
    let ownershipStatus = ['Not claimed','Active','Expired','Released','Disputed'].includes(ownershipStatusRaw) ? ownershipStatusRaw : 'Not claimed'
    if (ownershipStatus === 'Active' && (!ownershipVendorName || !ownershipStartDate || !ownershipValidUntil || ownershipValidUntil < ownershipStartDate)) {
      errors.push('Row ' + (index + 2) + ': active ownership needs vendor, start date, and valid-until date in chronological order; ownership imported as Not claimed.')
      ownershipStatus = 'Not claimed'
    }
    return {
      name, role, email: get(values, ['email', 'workemail']).toLowerCase(),
      phone: get(values, ['phone', 'mobile', 'contact']), location: get(values, ['location', 'city']),
      experience: get(values, ['experience', 'years of experience', 'years']),
      skills: skills.split(/[;,]/).map(value => value.trim()).filter(Boolean),
      status: ['Sourced','Screening','Interview','Offered','Placed','Rejected'].includes(status) ? status : 'Sourced',
      source: source || 'Bulk Import', recruiter: get(values, ['recruiter', 'assignedrecruiter']),
      consentStatus: ['Captured','Withdrawn'].includes(consent) ? consent : 'Not captured',
      consentDate: get(values, ['consentdate']), retentionUntil: get(values, ['retentionuntil', 'retentionreviewdate']),
      ownershipVendorName, ownershipStartDate, ownershipValidUntil, ownershipStatus,
      workHistory: [], education: [], activities: [{ id: 'ACT-' + Date.now() + '-' + index, action: 'Candidate imported from CSV', details: 'CSV bulk import', at: new Date().toISOString() }],
    }
  }).filter(record => record.name && record.role)
  return { records, errors }
}

const candidateCsvTemplate = 'name,role,email,phone,location,experience,skills,status,source,recruiter,consentStatus,consentDate,retentionUntil,ownershipVendor,ownershipStartDate,ownershipValidUntil,ownershipStatus\nAmit Sharma,Sales Manager,amit@example.com,9876543210,Delhi,5 years,"B2B Sales; CRM",Sourced,LinkedIn,,Not captured,,, ,,,Not claimed\n'

const timestampNow = () => Date.now()
const isoNow = () => new Date().toISOString()

const blankCandidate = {
  name: '',
  role: '',
  email: '',
  phone: '',
  location: '',
  experience: '',
  skills: '',
  status: 'Sourced',
  source: 'Referral',
  recruiter: '',
  workHistoryText: '',
  educationText: '',
  consentStatus: 'Not captured',
  consentDate: '',
  retentionUntil: '',
  vendorId: '',
  vendorName: '',
  ownershipVendorId: '',
  ownershipVendorName: '',
  ownershipStartDate: '',
  ownershipValidUntil: '',
  ownershipStatus: 'Not claimed',
}

function Candidates({ candidates, setCandidates, selectedId, setSelectedId, requirements = [], setRequirements, vendors = [], recruiters = [], documents = [], setDocuments, user }) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [page, setPage] = useState(1)
  const [retentionToday] = useState(() => new Date().toISOString().slice(0, 10))

  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(blankCandidate)
  const [formOpen, setFormOpen] = useState(false)
  const [submissionOpen, setSubmissionOpen] = useState(false)
  const [submissionForm, setSubmissionForm] = useState({ requirementId: '', notes: '' })
  const [retentionError, setRetentionError] = useState('')
  const csvInputRef = useRef(null)
  const [importPreview, setImportPreview] = useState(null)
  const [importError, setImportError] = useState('')
  const [bulkSelectedIds, setBulkSelectedIds] = useState([])
  const [bulkStatus, setBulkStatus] = useState('')
  const [bulkRequirementId, setBulkRequirementId] = useState('')
  const [bulkRecruiterId, setBulkRecruiterId] = useState('')
  const [bulkVendorId, setBulkVendorId] = useState('')
  const [bulkOwnershipVendorId, setBulkOwnershipVendorId] = useState('')
  const [bulkOwnershipStatus, setBulkOwnershipStatus] = useState('')
  const [bulkOwnershipValidUntil, setBulkOwnershipValidUntil] = useState('')
  const [bulkActionNotice, setBulkActionNotice] = useState('')
  const bulkSelectedCount = bulkSelectedIds.filter(id => candidates.some(person => person.id === id)).length


  const counts = useMemo(() => ({
    total: candidates.length,
    active: candidates.filter((person) => !['Placed', 'Rejected'].includes(person.status)).length,
    interviews: candidates.filter((person) => person.status === 'Interview').length,
    placed: candidates.filter((person) => person.status === 'Placed').length,
    retentionDue: candidates.filter((person) => person.retentionUntil && person.retentionUntil <= retentionToday).length,
  }), [candidates, retentionToday])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return candidates.filter((person) => {
      const searchable = [
        person.recordCode, person.name, person.role, person.email, person.phone, person.location,
        person.recruiter, person.vendorName, person.ownershipVendorName, person.source, person.status,
        Array.isArray(person.skills) ? person.skills.join(' ') : person.skills,
        ...(person.submissions || []).flatMap(submission => [submission.requirement, submission.requirementCode, submission.client, submission.stage]),
      ].map(value => String(value || '').toLowerCase())
      const matchesQuery = !query || searchable.some(value => value.includes(query))
      return matchesQuery && (statusFilter === 'All' || person.status === statusFilter)
    })
  }, [candidates, search, statusFilter])
  const pageSize = 25
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const pageSelectedIds = pageRows.map(person => person.id)
  const allPageSelected = pageSelectedIds.length > 0 && pageSelectedIds.every(id => bulkSelectedIds.includes(id))

  const selected = candidates.find((person) => person.id === selectedId) || null
  const normalizedEmail = (form.email || '').trim().toLowerCase()
  const normalizedPhone = (form.phone || '').replace(/\D/g, '')
  const potentialDuplicates = candidates.filter((person) => person.id !== editing?.id && ((normalizedEmail && (person.email || '').trim().toLowerCase() === normalizedEmail) || (normalizedPhone.length >= 7 && (person.phone || '').replace(/\D/g, '') === normalizedPhone)))
  const submissionStages = ['Submitted', 'Screening', 'Shortlisted', 'Interview', 'Offer', 'Placed', 'Rejected', 'Withdrawn']
  const availableRequirements = selected?.consentStatus === 'Captured' && selected?.consentDate ? requirements.filter((requirement) => ['Active', 'In Progress', 'Candidates Submitted', 'Interview', 'Offer'].includes(requirement.status) && !(selected?.submissions || []).some((submission) => String(submission.requirementId) === String(requirement.id) && submission.stage !== 'Withdrawn')) : []
  const submitCandidate = (event) => {
    event.preventDefault()
    const requirement = requirements.find((item) => String(item.id) === String(submissionForm.requirementId))
    if (!selected || !requirement || selected.consentStatus !== 'Captured' || !selected.consentDate) return
    const at = isoNow()
    const submission = { id: 'SUB-' + timestampNow(), requirementId: requirement.id, requirementCode: requirement.recordCode || '', requirement: requirement.role, client: requirement.client || '', stage: 'Submitted', notes: submissionForm.notes.trim(), createdAt: at, updatedAt: at, stageHistory: [{ stage: 'Submitted', at, by: user?.name || '' }] }
    setCandidates((items) => items.map((person) => person.id === selected.id ? { ...person, submissions: [...(person.submissions || []), submission], activities: [{ id: 'ACT-' + timestampNow(), action: 'Submitted to requirement', details: requirement.role + ' · ' + (requirement.client || 'Client not set'), at }, ...(person.activities || [])] } : person))
    if (setRequirements) setRequirements((items) => items.map((item) => item.id === requirement.id && ['Active', 'In Progress'].includes(item.status) ? { ...item, status: 'Candidates Submitted' } : item))
    setSubmissionForm({ requirementId: '', notes: '' })
    setSubmissionOpen(false)
  }
  const updateSubmissionStage = (submissionId, stage) => {
    if (selected?.consentStatus !== 'Captured' && stage !== 'Withdrawn') return
    const at = isoNow()
    const currentSubmission = (selected?.submissions || []).find((item) => item.id === submissionId)
    const requirement = requirements.find((item) => String(item.id) === String(currentSubmission?.requirementId))
    if (setRequirements && requirement) {
      const stageStatus = { Screening: 'In Progress', Shortlisted: 'In Progress', Interview: 'Interview', Offer: 'Offer', Submitted: 'Candidates Submitted' }[stage]
      const placedCount = candidates.reduce((sum, person) => sum + (person.submissions || []).filter((item) => String(item.requirementId) === String(requirement.id) && (person.id === selected?.id && item.id === submissionId ? stage : item.stage) === 'Placed').length, 0)
      const nextStatus = stage === 'Placed' ? (placedCount >= (Number(requirement.openings) || 1) ? 'Filled' : 'Offer') : stageStatus
      const advancedStatus = advanceRequirementStatus(requirement.status, nextStatus)
      if (advancedStatus && advancedStatus !== requirement.status) setRequirements((items) => items.map((item) => item.id === requirement.id ? { ...item, status: advancedStatus } : item))
    }
    setCandidates((items) => items.map((person) => person.id === selected?.id ? { ...person, submissions: (person.submissions || []).map((submission) => submission.id === submissionId ? { ...submission, stage, updatedAt: at, stageHistory: [...(submission.stageHistory || []), { stage, at, by: user?.name || '' }] } : submission), activities: [{ id: 'ACT-' + timestampNow(), action: 'Submission stage changed', details: stage, at }, ...(person.activities || [])] } : person))
  }
  const recordConsentWithdrawal = (person) => {
    const at = isoNow()
    setCandidates((items) => items.map((candidate) => candidate.id === person.id ? { ...candidate, consentStatus: 'Withdrawn', consentWithdrawnAt: at, submissions: (candidate.submissions || []).map((submission) => ['Submitted', 'Screening', 'Shortlisted', 'Interview', 'Offer'].includes(submission.stage) ? { ...submission, stage: 'Withdrawn', updatedAt: at, stageHistory: [...(submission.stageHistory || []), { stage: 'Withdrawn', at, by: user?.name || '', reason: 'Candidate consent withdrawn' }] } : submission), activities: [{ id: 'ACT-' + timestampNow(), action: 'Candidate withdrew consent', details: 'Active role submissions were withdrawn. Review linked documents and retention obligations.', at }, ...(candidate.activities || [])] } : candidate))
    reviewWithdrawnCandidateDocuments(person, at)
  }

  const reviewWithdrawnCandidateDocuments = async (person, at) => {
    const linked = documents.filter((document) => document.type === 'Candidate CV' && String(linkedCandidateForDocument(document, candidates)?.id || '') === String(person.id))
    const updated = linked.filter((document) => document.retentionStatus !== 'Review Required').map((document) => ({ ...document, retentionStatus: 'Review Required', retentionReviewAt: at, retentionReason: 'Candidate consent withdrawn' }))
    if (!updated.length || !setDocuments) return
    try {
      const reviewed = await Promise.all(updated.map((document) => updateDocumentRetention(document.id, 'Review Required', 'Candidate consent withdrawn')))
      setDocuments((items) => items.map((document) => reviewed.find((next) => String(next.id) === String(document.id)) || document))
      setRetentionError('')
    } catch {
      setRetentionError('Consent withdrawal was recorded, but one or more linked CVs could not be flagged for retention review. Retry by opening that candidate’s CV documents.')
    }
  }

  const openCsvImport = async (file) => {
    if (!file) return
    setImportError('')
    if (file.size > 5 * 1024 * 1024) { setImportError('CSV import is limited to 5 MB. Split larger files into smaller batches.'); return }
    try {
      const parsed = parseCandidateCsv(await file.text())
      const existingKeys = new Set(candidates.flatMap(person => [person.email && 'e:' + person.email.trim().toLowerCase(), person.phone && 'p:' + person.phone.replace(/\D/g, '')].filter(Boolean)))
      const seenInFile = new Set()
      const duplicateRecords = []
      const uniqueRecords = parsed.records.map(record => {
        const keys = [record.email && 'e:' + record.email.trim().toLowerCase(), record.phone && 'p:' + record.phone.replace(/\D/g, '')].filter(Boolean)
        const duplicate = keys.some(key => existingKeys.has(key) || seenInFile.has(key))
        keys.forEach(key => seenInFile.add(key))
        if (duplicate) duplicateRecords.push(record)
        return { ...record, __duplicate: duplicate }
      })
      setImportPreview({ fileName: file.name, records: uniqueRecords, errors: parsed.errors, duplicateCount: duplicateRecords.length, invalidCount: parsed.errors.length, total: parsed.records.length })
    } catch (error) {
      setImportError(error.message || 'Could not read CSV file.')
    }
  }

  const confirmCsvImport = () => {
    if (!importPreview) return
    const importable = importPreview.records.filter(record => !record.__duplicate && record.name && record.role)
    if (!importable.length) { setImportError('No new valid candidate records to import.'); return }
    const at = new Date().toISOString()
    setCandidates(previous => {
      const known = new Set(previous.flatMap(person => [person.email && 'e:' + person.email.trim().toLowerCase(), person.phone && 'p:' + person.phone.replace(/\D/g, '')].filter(Boolean)))
      const accepted = []
      importable.forEach((record, index) => {
        const keys = [record.email && 'e:' + record.email.trim().toLowerCase(), record.phone && 'p:' + record.phone.replace(/\D/g, '')].filter(Boolean)
        if (keys.some(key => known.has(key))) return
        keys.forEach(key => known.add(key))
        const { __duplicate, ...candidate } = record
        const ownershipVendor = vendors.find(vendor => String(vendor.name || '').trim().toLowerCase() === String(candidate.ownershipVendorName || '').trim().toLowerCase())
        accepted.push({ ...candidate, ownershipVendorId: ownershipVendor?.id || null, ownershipVendorName: ownershipVendor?.name || candidate.ownershipVendorName || '', id: timestampNow() + index, recordCode: nextRecordCode([...previous, ...accepted], 'CND'), createdAt: at, updatedAt: at })
      })
      return [...accepted, ...previous]
    })
    setImportPreview(null)
    setImportError('')
  }

  const downloadCsvTemplate = () => {
    const blob = new Blob([candidateCsvTemplate], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url; link.download = 'RecruitOS-candidate-import-template.csv'; link.click()
    URL.revokeObjectURL(url)
  }

  const exportCandidatesCsv = () => {
    const columns = ['recordCode','name','role','email','phone','location','experience','skills','status','source','recruiter','consentStatus','consentDate','retentionUntil','ownershipVendorName','ownershipStartDate','ownershipValidUntil','ownershipStatus']
    const quote = value => { const text = String(Array.isArray(value) ? value.join('; ') : value ?? ''); const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text; return '"' + safe.replace(/"/g, '""') + '"' }
    const rows = [columns, ...filtered.map(person => columns.map(column => person[column]))]
    const csv = rows.map(row => row.map(quote).join(',')).join('\n')
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url; link.download = 'RecruitOS-candidates-' + new Date().toISOString().slice(0,10) + '.csv'; link.click()
    URL.revokeObjectURL(url)
  }

  const toggleCandidateSelection = (id, checked) => setBulkSelectedIds(previous => checked ? [...new Set([...previous, id])] : previous.filter(value => value !== id))
  const togglePageSelection = (checked) => setBulkSelectedIds(previous => checked ? [...new Set([...previous, ...pageSelectedIds])] : previous.filter(id => !pageSelectedIds.includes(id)))
  const toggleFilteredSelection = (checked) => setBulkSelectedIds(previous => checked ? [...new Set([...previous, ...filtered.map(person => person.id)])] : previous.filter(id => !filtered.some(person => person.id === id)) )
  const applyBulkStatus = () => {
    if (!bulkStatus || !bulkSelectedCount) return
    const at = isoNow()
    const nextStatus = bulkStatus
    setCandidates(items => items.map(person => bulkSelectedIds.includes(person.id) ? {
      ...person, status: nextStatus, updatedAt: at,
      activities: [{ id: 'ACT-' + timestampNow() + '-' + person.id, action: 'Bulk pipeline status update', details: 'Status changed to ' + nextStatus, at, by: user?.name || '' }, ...(person.activities || [])],
    } : person))
    setBulkSelectedIds([])
    setBulkStatus('')
  }

  const applyBulkRecruiter = () => {
    if (bulkRecruiterId === '' || !bulkSelectedCount) return
    const recruiter = bulkRecruiterId === '__unassigned__' ? null : recruiters.find(item => String(item.id) === String(bulkRecruiterId))
    if (bulkRecruiterId !== '__unassigned__' && !recruiter) return
    const at = isoNow()
    const selectedIds = new Set(bulkSelectedIds)
    const affected = candidates.filter(person => selectedIds.has(person.id))
    setCandidates(items => items.map(person => selectedIds.has(person.id) ? {
      ...person,
      recruiterId: recruiter?.id || null,
      recruiter: recruiter?.name || '',
      updatedAt: at,
      activities: [{ id: 'ACT-' + timestampNow() + '-' + person.id, action: 'Bulk recruiter assignment', details: recruiter?.name || 'Unassigned', at, by: user?.name || '' }, ...(person.activities || [])],
    } : person))
    setBulkActionNotice(`${affected.length} candidate(s) ${recruiter ? 'assigned to ' + recruiter.name : 'unassigned from recruiter'}.`)
    setBulkSelectedIds([])
    setBulkRecruiterId('')
  }

  const applyBulkVendor = () => {
    if (bulkVendorId === '' || !bulkSelectedCount) return
    const vendor = bulkVendorId === '__unassigned__' ? null : vendors.find(item => String(item.id) === String(bulkVendorId))
    if (bulkVendorId !== '__unassigned__' && !vendor) return
    const at = isoNow()
    const selectedIds = new Set(bulkSelectedIds)
    const affected = candidates.filter(person => selectedIds.has(person.id))
    setCandidates(items => items.map(person => selectedIds.has(person.id) ? {
      ...person,
      vendorId: vendor?.id || null,
      vendorName: vendor?.name || '',
      updatedAt: at,
      activities: [{ id: 'ACT-' + timestampNow() + '-' + person.id, action: 'Bulk vendor assignment', details: vendor?.name || 'Unassigned', at, by: user?.name || '' }, ...(person.activities || [])],
    } : person))
    setBulkActionNotice(`${affected.length} candidate(s) ${vendor ? 'mapped to vendor ' + vendor.name : 'unmapped from vendor'}.`)
    setBulkSelectedIds([])
    setBulkVendorId('')
  }

  const applyBulkOwnership = () => {
    if (!bulkSelectedCount || !bulkOwnershipStatus) return
    const ownershipVendor = bulkOwnershipVendorId && bulkOwnershipVendorId !== '__none__' ? vendors.find(item => String(item.id) === String(bulkOwnershipVendorId)) : null
    if (bulkOwnershipVendorId && bulkOwnershipVendorId !== '__none__' && !ownershipVendor) return
    if (bulkOwnershipStatus === 'Active' && (!ownershipVendor || !bulkOwnershipValidUntil)) { window.alert('Active ownership requires a vendor and valid-until date.'); return }
    if (bulkOwnershipValidUntil && bulkOwnershipValidUntil < retentionToday && bulkOwnershipStatus === 'Active') { window.alert('The ownership valid-until date is in the past. Choose Expired or a future date.'); return }
    const at = isoNow(), ids = new Set(bulkSelectedIds)
    const affected = candidates.filter(person => ids.has(person.id))
    setCandidates(items => items.map(person => ids.has(person.id) ? {
      ...person, ownershipVendorId: ownershipVendor?.id || null, ownershipVendorName: ownershipVendor?.name || '',
      ownershipStartDate: bulkOwnershipStatus === 'Active' ? person.ownershipStartDate || retentionToday : person.ownershipStartDate || '',
      ownershipValidUntil: bulkOwnershipValidUntil || person.ownershipValidUntil || '', ownershipStatus: bulkOwnershipStatus,
      updatedAt: at, activities: [{ id: 'ACT-' + timestampNow() + '-' + person.id, action: 'Bulk candidate ownership update', details: [ownershipVendor?.name || 'No ownership vendor', bulkOwnershipStatus, bulkOwnershipValidUntil || 'No expiry date'].join(' · '), at, by: user?.name || '' }, ...(person.activities || [])],
    } : person))
    setBulkActionNotice(`${affected.length} candidate(s) ownership updated.`)
    setBulkSelectedIds([]); setBulkOwnershipVendorId(''); setBulkOwnershipStatus(''); setBulkOwnershipValidUntil('')
  }

  const bulkSubmitCandidates = () => {
    const requirement = requirements.find(item => String(item.id) === String(bulkRequirementId))
    if (!requirement || !bulkSelectedCount) return
    const at = isoNow()
    const selectedCandidates = candidates.filter(person => bulkSelectedIds.includes(person.id))
    const eligible = selectedCandidates.filter(person => person.consentStatus === 'Captured' && Boolean(person.consentDate) && !(person.submissions || []).some(submission => String(submission.requirementId) === String(requirement.id) && submission.stage !== 'Withdrawn'))
    const skipped = selectedCandidates.length - eligible.length
    const eligibleIds = new Set(eligible.map(person => person.id))
    setCandidates(items => items.map(person => {
      if (!eligibleIds.has(person.id)) return person
      const submission = { id: 'SUB-' + timestampNow() + '-' + person.id, requirementId: requirement.id, requirementCode: requirement.recordCode || '', requirement: requirement.role, client: requirement.client || '', stage: 'Submitted', notes: '', createdAt: at, updatedAt: at, stageHistory: [{ stage: 'Submitted', at, by: user?.name || '' }] }
      return { ...person, submissions: [...(person.submissions || []), submission], updatedAt: at, activities: [{ id: 'ACT-' + timestampNow() + '-' + person.id, action: 'Bulk submitted to requirement', details: requirement.role + ' · ' + (requirement.client || 'Client not set'), at, by: user?.name || '' }, ...(person.activities || [])] }
    }))
    if (eligible.length) setRequirements(items => items.map(item => String(item.id) === String(requirement.id) && ['Active', 'In Progress'].includes(item.status) ? { ...item, status: 'Candidates Submitted' } : item))
    setBulkActionNotice(`${eligible.length} candidate(s) submitted${skipped ? `; ${skipped} skipped (already submitted or consent not captured or dated)` : ''}.`)
    setBulkSelectedIds([])
    setBulkRequirementId('')
  }

  const openForm = (person = null) => {
    setEditing(person)
    setForm(person ? { ...blankCandidate, ...person, recruiterId: person.recruiterId || recruiters.find((item) => item.name === person.recruiter)?.id || '', ownershipVendorId: person.ownershipVendorId || vendors.find((item) => String(item.name || '').trim().toLowerCase() === String(person.ownershipVendorName || '').trim().toLowerCase())?.id || '', workHistoryText: (person.workHistory || []).join('\n'), educationText: (person.education || []).join('\n') } : { ...blankCandidate, recordCode: nextRecordCode(candidates, 'CND') })
    setFormOpen(true)
  }

  const saveCandidate = (event) => {
    event.preventDefault()
    if (form.ownershipStartDate && form.ownershipValidUntil && form.ownershipValidUntil < form.ownershipStartDate) { window.alert('Ownership validity end date cannot be earlier than the ownership start date.'); return }
    if (form.ownershipStatus === 'Active' && (!form.ownershipVendorId || !form.ownershipStartDate || !form.ownershipValidUntil)) { window.alert('Active ownership requires an ownership vendor, start date, and valid-until date.'); return }
    if (potentialDuplicates.length && !window.confirm('Possible existing candidate: ' + potentialDuplicates.map((person) => person.name + ' (' + (person.recordCode || person.email || person.phone) + ')').join(', ') + '. Save as a separate profile anyway?')) return
    const at = isoNow()
    const consentChanged = editing && (editing.consentStatus !== form.consentStatus || editing.consentDate !== form.consentDate || editing.retentionUntil !== form.retentionUntil)
    const ownershipChanged = editing && (editing.ownershipVendorId !== form.ownershipVendorId || editing.ownershipStartDate !== form.ownershipStartDate || editing.ownershipValidUntil !== form.ownershipValidUntil || editing.ownershipStatus !== form.ownershipStatus)
    const recruiter = recruiters.find((item) => String(item.id) === String(form.recruiterId) || item.name === form.recruiter)
    const ownerChanged = editing && String(editing.recruiterId || '') !== String(recruiter?.id || '')
    const activity = { id: 'ACT-' + timestampNow(), action: consentChanged && form.consentStatus === 'Withdrawn' && editing?.consentStatus !== 'Withdrawn' ? 'Candidate withdrew consent' : consentChanged ? 'Candidate consent or retention updated' : ownershipChanged ? 'Candidate ownership updated' : ownerChanged ? 'Candidate recruiter assigned' : editing ? 'Candidate profile updated' : 'Candidate profile created', details: ownershipChanged ? [form.ownershipVendorName || 'Owner vendor not set', form.ownershipStatus || 'Not claimed', form.ownershipValidUntil || 'No expiry date'].join(' · ') : ownerChanged ? recruiter?.name || 'Unassigned' : form.consentStatus === 'Withdrawn' ? 'Review linked documents and retention obligations.' : '', at }
    const vendor = vendors.find((item) => String(item.id) === String(form.vendorId))
    const ownershipVendor = vendors.find((item) => String(item.id) === String(form.ownershipVendorId))
    const ownershipStatus = form.ownershipStatus === 'Active' && form.ownershipValidUntil && form.ownershipValidUntil < retentionToday ? 'Expired' : form.ownershipStatus || 'Not claimed'
    const record = { ...form, ownershipVendorId: ownershipVendor?.id || null, ownershipVendorName: ownershipVendor?.name || form.ownershipVendorName || '', ownershipStatus, recruiterId: recruiter?.id || null, recruiter: recruiter?.name || '', consentWithdrawnAt: editing?.consentWithdrawnAt || (form.consentStatus === 'Withdrawn' ? at : ''), submissions: form.consentStatus === 'Withdrawn' && editing?.consentStatus !== 'Withdrawn' ? (form.submissions || []).map((submission) => ['Submitted', 'Screening', 'Shortlisted', 'Interview', 'Offer'].includes(submission.stage) ? { ...submission, stage: 'Withdrawn', updatedAt: at, stageHistory: [...(submission.stageHistory || []), { stage: 'Withdrawn', at, by: user?.name || '', reason: 'Candidate consent withdrawn' }] } : submission) : (form.submissions || []), vendorId: vendor?.id || null, vendorName: vendor?.name || '', skills: (typeof form.skills === 'string' ? form.skills : (form.skills || []).join(',')).split(',').map((skill) => skill.trim()).filter(Boolean), workHistory: form.workHistoryText.split('\n').map((line) => line.trim()).filter(Boolean), education: form.educationText.split('\n').map((line) => line.trim()).filter(Boolean), activities: [activity, ...(editing?.activities || [])], updatedAt: activity.at }
    delete record.workHistoryText
    delete record.educationText
    if (editing) {
      setCandidates((items) => items.map((person) => person.id === editing.id ? { ...person, ...record } : person))
      if (record.consentStatus === 'Withdrawn' && editing.consentStatus !== 'Withdrawn') reviewWithdrawnCandidateDocuments(record, at)
    } else {
      const id = timestampNow()
      setCandidates((items) => [{ ...record, id, recordCode: record.recordCode || nextRecordCode(items, 'CND'), createdAt: record.createdAt || isoNow() }, ...items])
      setSelectedId(id)
    }
    setFormOpen(false)
    setEditing(null)
  }

  return (
    <section className="candidates-module">
      {retentionError && <div className="document-error" role="alert">{retentionError}</div>}
      <div className="candidates-summary">
        {[
          ['Total candidates', counts.total, 'Profiles in your directory', 'blue'],
          ['In pipeline', counts.active, 'Moving through recruitment', 'purple'],
          ['Interviews', counts.interviews, 'Currently at interview stage', 'orange'],
          ['Placed', counts.placed, 'Successful placements', 'green'],
          ['Retention reviews due', counts.retentionDue, 'Review consent and retention dates', 'orange'],
        ].map(([label, value, detail, tone]) => (
          <div className="candidate-stat panel" key={label}>
            <div className="candidate-stat-top"><span>{label}</span><i className={'candidate-dot ' + tone} /></div>
            <strong>{value}</strong><small>{detail}</small>
          </div>
        ))}
      </div>

      <div className="candidates-layout">
        <section className="panel candidate-directory">
          <div className="candidate-heading">
            <div><h2>Candidate directory</h2><p>Profiles and progress across your talent pipeline.</p></div>
            <div className="candidate-actions"><button className="secondary-button" onClick={exportCandidatesCsv}>↓ Export CSV</button><button className="secondary-button" onClick={downloadCsvTemplate}>↓ CSV template</button><button className="secondary-button" onClick={() => csvInputRef.current?.click()}>↑ Import CSV</button><input ref={csvInputRef} type="file" accept=".csv,text/csv" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) openCsvImport(file); event.target.value = '' }} /><button className="primary-button" onClick={() => openForm()}>＋ Add candidate</button></div>
          </div>
          <div className="candidate-filters">
            <label className="candidate-search"><span>⌕</span><input value={search} onChange={(event) => { setPage(1); setSearch(event.target.value) }} placeholder="Search name, role, skills or location" /></label>
            <select aria-label="Filter candidates by status" value={statusFilter} onChange={(event) => { setPage(1); setStatusFilter(event.target.value) }}>
              <option>All</option><option>Sourced</option><option>Screening</option><option>Interview</option><option>Offered</option><option>Placed</option><option>Rejected</option>
            </select>
          </div>
          {bulkActionNotice && <p role='status' className='candidate-bulk-notice'>{bulkActionNotice}</p>}
          {bulkSelectedCount > 0 && <div className='candidate-bulk-toolbar'><strong>{bulkSelectedCount} selected</strong><button className='text-button' onClick={() => toggleFilteredSelection(true)}>Select all {filtered.length} matching</button><button className='text-button' onClick={() => toggleFilteredSelection(false)}>Unselect matching</button><select aria-label='Bulk update candidate status' value={bulkStatus} onChange={event => setBulkStatus(event.target.value)}><option value=''>Change status…</option><option>Sourced</option><option>Screening</option><option>Interview</option><option>Offered</option><option>Placed</option><option>Rejected</option></select><button className='primary-button' disabled={!bulkStatus} onClick={applyBulkStatus}>Apply status</button><select aria-label='Bulk assign selected candidates to recruiter' value={bulkRecruiterId} onChange={event => setBulkRecruiterId(event.target.value)}><option value=''>Assign recruiter…</option><option value='__unassigned__'>Unassigned</option>{recruiters.map(recruiter => <option key={recruiter.id} value={recruiter.id}>{recruiter.name}</option>)}</select><button className='secondary-button' disabled={!bulkRecruiterId} onClick={applyBulkRecruiter}>Apply recruiter</button><select aria-label='Bulk map selected candidates to vendor' value={bulkVendorId} onChange={event => setBulkVendorId(event.target.value)}><option value=''>Map vendor…</option><option value='__unassigned__'>Unassigned</option>{vendors.map(vendor => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</select><button className='secondary-button' disabled={!bulkVendorId} onClick={applyBulkVendor}>Apply vendor</button><select aria-label='Bulk ownership vendor' value={bulkOwnershipVendorId} onChange={event => setBulkOwnershipVendorId(event.target.value)}><option value=''>Ownership vendor…</option><option value='__none__'>No ownership vendor</option>{vendors.map(vendor => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</select><select aria-label='Bulk ownership status' value={bulkOwnershipStatus} onChange={event => setBulkOwnershipStatus(event.target.value)}><option value=''>Ownership status…</option><option>Not claimed</option><option>Active</option><option>Expired</option><option>Released</option><option>Disputed</option></select><input type='date' aria-label='Bulk ownership valid until' value={bulkOwnershipValidUntil} onChange={event => setBulkOwnershipValidUntil(event.target.value)} /><button className='secondary-button' disabled={!bulkOwnershipStatus} onClick={applyBulkOwnership}>Apply ownership</button><select aria-label='Bulk submit selected candidates to requirement' value={bulkRequirementId} onChange={event => setBulkRequirementId(event.target.value)}><option value=''>Submit to requirement…</option>{requirements.filter(requirement => ['Active','In Progress','Candidates Submitted','Interview','Offer'].includes(requirement.status)).map(requirement => <option key={requirement.id} value={requirement.id}>{requirement.role} · {requirement.client || 'Client'}</option>)}</select><button className='secondary-button' disabled={!bulkRequirementId} onClick={bulkSubmitCandidates}>Submit selected</button><button className='text-button' onClick={() => setBulkSelectedIds([])}>Clear selection</button></div>}
          {filtered.length ? (
            <div className="table-wrap">
              <table className="candidates-table">
                <thead><tr><th><input type='checkbox' aria-label='Select candidates on this page' checked={allPageSelected} onChange={event => togglePageSelection(event.target.checked)} /></th><th>CANDIDATE</th><th>ROLE</th><th>LOCATION</th><th>EXPERIENCE</th><th>STATUS</th><th /></tr></thead>
                <tbody>
                  {pageRows.map((person) => (
                    <tr className={person.id === selectedId ? 'candidate-selected' : ''} key={person.id} onClick={() => setSelectedId(person.id)}>
                      <td><input type='checkbox' aria-label={'Select ' + person.name} checked={bulkSelectedIds.includes(person.id)} onClick={event => event.stopPropagation()} onChange={event => toggleCandidateSelection(person.id, event.target.checked)} /></td><td><strong>{person.name}</strong><small>{person.recordCode} · {person.email}</small></td>
                      <td>{person.role}</td><td>{person.location}</td><td>{person.experience || '—'}</td>
                      <td><span className={'candidate-status candidate-status-' + person.status.toLowerCase()}>{person.status}</span></td>
                      <td><button className="text-button" onClick={(event) => { event.stopPropagation(); openForm(person) }}>Edit</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            {filtered.length > pageSize && <div className="workspace-pagination"><span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length}</span><div><button className="secondary-button" disabled={currentPage === 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="secondary-button" disabled={currentPage === pageCount} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>}
            </div>
          ) : <div className="crm-empty"><strong>No candidates found</strong><span>Try another search or add a candidate profile.</span></div>}
        </section>

        <aside className="panel candidate-profile">
          {selected ? (
            <>
              <div className="candidate-profile-top">
                <div className="candidate-avatar">{selected.name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</div>
                {selected.consentStatus === 'Captured' && <button className="text-button" onClick={() => recordConsentWithdrawal(selected)}>Record consent withdrawal</button>}
                <button className="text-button" onClick={() => openForm(selected)}>Edit profile</button>
              </div>
              <h2>{selected.name}</h2><p className="candidate-role">{selected.role}</p>
              <span className={'candidate-status candidate-status-' + selected.status.toLowerCase()}>{selected.status}</span>
              <div className="candidate-divider" />
              <div className="candidate-detail"><span>Email</span><strong>{selected.email || '—'}</strong></div>
              <div className="candidate-detail"><span>Phone</span><strong>{selected.phone || '—'}</strong></div>
              <div className="candidate-detail"><span>Location</span><strong>{selected.location || '—'}</strong></div>
              <div className="candidate-detail"><span>Experience</span><strong>{selected.experience || '—'}</strong></div>
              <div className="candidate-detail"><span>Recruiter</span><strong>{selected.recruiter || 'Unassigned'}</strong></div>
              <div className="candidate-detail"><span>Source</span><strong>{selected.source || '—'}</strong></div><div className="candidate-detail"><span>Ownership vendor</span><strong>{selected.ownershipVendorName || '—'}</strong></div><div className="candidate-detail"><span>Ownership period</span><strong>{selected.ownershipStartDate || '—'} → {selected.ownershipValidUntil || 'No expiry'}</strong></div><div className="candidate-detail"><span>Ownership status</span><strong>{selected.ownershipStatus === 'Active' && selected.ownershipValidUntil && selected.ownershipValidUntil < retentionToday ? 'Expired' : selected.ownershipStatus || 'Not claimed'}</strong></div>
              <div className="candidate-submissions"><div className="candidate-submissions-heading"><span>Requirement submissions</span><strong>{(selected.submissions || []).length}</strong><button className="text-button" onClick={() => setSubmissionOpen((value) => !value)} disabled={!availableRequirements.length}>{submissionOpen ? 'Cancel' : '+ Submit to role'}</button></div>{selected.consentStatus === 'Withdrawn' && <small role="status">Consent withdrawn{selected.consentWithdrawnAt ? ' · ' + new Date(selected.consentWithdrawnAt).toLocaleDateString('en-IN') : ''}. Active submissions are withdrawn; fresh dated consent is required before processing can resume.</small>}{selected.consentStatus !== 'Captured' && selected.consentStatus !== 'Withdrawn' && <small role="status">Consent has not been captured with a date. Record valid consent before submitting this candidate to a new role.</small>}{submissionOpen && <form className="candidate-submission-form" onSubmit={submitCandidate}><select aria-label="Requirement" value={submissionForm.requirementId} onChange={(event) => setSubmissionForm({ ...submissionForm, requirementId: event.target.value })} required><option value="">Select active requirement</option>{availableRequirements.map((requirement) => <option key={requirement.id} value={requirement.id}>{requirement.recordCode || ''} · {requirement.role} · {requirement.client || 'Client not set'}</option>)}</select><textarea aria-label="Submission notes" rows="2" placeholder="Optional recruiter notes" value={submissionForm.notes} onChange={(event) => setSubmissionForm({ ...submissionForm, notes: event.target.value })} /><button className="secondary-button" type="submit">Save submission</button></form>}{(selected.submissions || []).length ? <div className="candidate-submission-list">{selected.submissions.map((submission) => <article key={submission.id}><div><strong>{submission.requirement}</strong><small>{[submission.requirementCode, submission.client].filter(Boolean).join(' · ')}</small></div><select aria-label={'Stage for ' + submission.requirement} value={submission.stage} disabled={selected.consentStatus !== 'Captured' || ['Placed', 'Rejected', 'Withdrawn'].includes(submission.stage)} onChange={(event) => updateSubmissionStage(submission.id, event.target.value)}>{submissionStages.filter((stage) => { if (['Rejected', 'Withdrawn'].includes(stage)) return true; if (['Placed', 'Rejected', 'Withdrawn'].includes(submission.stage)) return stage === submission.stage; return submissionStages.indexOf(stage) >= submissionStages.indexOf(submission.stage) }).map((stage) => <option key={stage}>{stage}</option>)}</select>{submission.notes && <p>{submission.notes}</p>}<details><summary>Stage history · {(submission.stageHistory || []).length}</summary><div>{(submission.stageHistory || []).map((entry, index) => <small key={index}>{entry.stage} · {entry.at ? new Date(entry.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Date not recorded'}{entry.by ? ' · ' + entry.by : ''}</small>)}</div></details></article>)}</div> : <small className="candidate-submissions-empty">No roles submitted yet.</small>}</div>
              <div className="candidate-skills"><span>Skills</span><div>{(Array.isArray(selected.skills) ? selected.skills : []).length ? (Array.isArray(selected.skills) ? selected.skills : []).map((skill) => <i key={skill}>{skill}</i>) : <small>No skills added</small>}</div></div>
<div className="candidate-detail"><span>Consent</span><strong>{selected.consentStatus || 'Not captured'}{selected.consentDate ? ' · ' + selected.consentDate : ''}</strong></div>{selected.consentHistory?.length > 0 && <details className="candidate-activity"><summary>Consent history · {selected.consentHistory.length}</summary>{selected.consentHistory.map((entry, index) => <small key={'consent' + index}>{entry.status}{entry.consentDate ? ' · ' + entry.consentDate : ''}{entry.recordedAt ? ' · ' + new Date(entry.recordedAt).toLocaleString('en-IN') : ''}{entry.recordedBy ? ' · ' + entry.recordedBy : ''}</small>)}</details>}{selected.retentionUntil && <div className="candidate-detail"><span>Data retention review</span><strong>{selected.retentionUntil}</strong></div>}{(selected.workHistory?.length > 0 || selected.education?.length > 0) && <details className="candidate-activity"><summary>Work & education history</summary>{(selected.workHistory || []).map((item, index) => <small key={'work' + index}>Work · {item}</small>)}{(selected.education || []).map((item, index) => <small key={'edu' + index}>Education · {item}</small>)}</details>}{selected.activities?.length > 0 && <div className="candidate-activity"><span>Recent activity</span>{selected.activities.slice(0, 4).map((activity) => <small key={activity.id}>{activity.action} · {activity.at ? new Date(activity.at).toLocaleDateString('en-IN') : ''}</small>)}</div>}
            </>
          ) : <div className="candidate-profile-empty"><div className="candidate-profile-icon">♙</div><strong>Select a candidate</strong><span>Choose a profile to see their details.</span></div>}
        </aside>
      </div>

      {importPreview && (
        <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setImportPreview(null) }}>
          <section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="candidate-import-title">
            <div className="candidate-heading"><div><h2 id="candidate-import-title">Import candidates from CSV</h2><p>{importPreview.fileName}</p></div><button className="crm-row-action" aria-label="Close" onClick={() => setImportPreview(null)}>×</button></div>
            <div className="candidate-import-summary"><div><strong>{importPreview.records.length}</strong><span>Rows parsed</span></div><div><strong>{importPreview.records.filter(record => !record.__duplicate).length}</strong><span>New candidates</span></div><div><strong>{importPreview.duplicateCount}</strong><span>Possible duplicates</span></div></div>
            {importPreview.errors.length > 0 && <div className="document-error" role="alert"><strong>Rows requiring attention</strong>{importPreview.errors.slice(0, 8).map((error, index) => <small key={index}>{error}</small>)}{importPreview.errors.length > 8 && <small>And {importPreview.errors.length - 8} more row errors.</small>}</div>}
            {importPreview.duplicateCount > 0 && <div className="document-error"><strong>Duplicate rows will be skipped</strong><span>Existing email or phone matches, including duplicate entries in this file, are excluded.</span></div>}
            <div className="table-wrap candidate-import-table"><table><thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Phone</th><th>Import</th></tr></thead><tbody>{importPreview.records.slice(0, 8).map((record, index) => <tr key={index}><td>{record.name || 'Missing'}</td><td>{record.role || 'Missing'}</td><td>{record.email || '—'}</td><td>{record.phone || '—'}</td><td>{record.__duplicate ? 'Duplicate' : 'Ready'}</td></tr>)}</tbody></table></div>
            {importError && <div className="document-error" role="alert">{importError}</div>}
            <div className="crm-form-actions"><button className="secondary-button" onClick={() => setImportPreview(null)}>Cancel</button><button className="primary-button" onClick={confirmCsvImport} disabled={!importPreview.records.some(record => !record.__duplicate && record.name && record.role)}>Import new candidates</button></div>
          </section>
        </div>
      )}
      {importError && !importPreview && <div className="document-error" role="alert">{importError}</div>}
      {formOpen && (
        <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormOpen(false) }}>
          <section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="candidate-form-title">
            <div className="candidate-heading">
              <div><h2 id="candidate-form-title">{editing ? 'Edit candidate' : 'Add candidate'}</h2><p>Keep candidate contact and pipeline details together.</p></div>
              <button className="crm-row-action" aria-label="Close" onClick={() => setFormOpen(false)}>×</button>
            </div>
            <form onSubmit={saveCandidate}>
              <div className="crm-form-grid">
                <label>Candidate ID<input readOnly value={form.recordCode || editing?.recordCode || ''} /></label>
                <label>Full name<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
                <label>Target role<input required value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })} /></label>
                <label>Work email<input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
                <label>Phone<input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
                <label>Location<input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></label>
                <label>Experience<input value={form.experience} onChange={(event) => setForm({ ...form, experience: event.target.value })} placeholder="e.g. 5 years" /></label>
                <label>Pipeline status<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option>Sourced</option><option>Screening</option><option>Interview</option><option>Offered</option><option>Placed</option><option>Rejected</option></select></label>
                <label>Candidate source<select value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })}><option>Referral</option><option>LinkedIn</option><option>Job board</option><option>Careers page</option><option>Direct</option><option>Vendor</option><option>Other</option></select></label>
                <label>Assigned recruiter<select value={form.recruiterId || ''} onChange={(event) => { const recruiter = recruiters.find((item) => String(item.id) === event.target.value); setForm({ ...form, recruiterId: recruiter?.id || '', recruiter: recruiter?.name || '' }) }}><option value="">Unassigned</option>{recruiters.filter((item) => item.status === 'Active' || String(item.id) === String(form.recruiterId)).map((item) => <option key={item.id} value={item.id}>{item.name} · {item.email || item.specialty || 'Recruiter'}</option>)}</select></label>
                <label>Source vendor<select value={form.vendorId || ''} onChange={(event) => { const vendor = vendors.find((item) => String(item.id) === event.target.value); setForm({ ...form, vendorId: vendor?.id || '', vendorName: vendor?.name || '', source: vendor ? 'Vendor' : form.source }) }}><option value="">No vendor</option>{vendors.filter((vendor) => vendor.status === 'Active' || String(vendor.id) === String(form.vendorId)).map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name} · {vendor.recordCode || 'Vendor'}</option>)}</select></label><label>Ownership vendor<select value={form.ownershipVendorId || ''} onChange={(event) => { const vendor = vendors.find((item) => String(item.id) === event.target.value); setForm({ ...form, ownershipVendorId: vendor?.id || '', ownershipVendorName: vendor?.name || '' }) }}><option value="">No ownership claim</option>{vendors.filter((vendor) => vendor.status === 'Active' || String(vendor.id) === String(form.ownershipVendorId)).map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name} · {vendor.recordCode || 'Vendor'}</option>)}</select></label><label>Ownership start date<input type="date" value={form.ownershipStartDate || ''} onChange={(event) => setForm({ ...form, ownershipStartDate: event.target.value })} /></label><label>Ownership valid until<input type="date" value={form.ownershipValidUntil || ''} onChange={(event) => setForm({ ...form, ownershipValidUntil: event.target.value })} /></label><label>Ownership status<select value={form.ownershipStatus || 'Not claimed'} onChange={(event) => setForm({ ...form, ownershipStatus: event.target.value })}><option>Not claimed</option><option>Active</option><option>Expired</option><option>Released</option><option>Disputed</option></select></label>
                <label>Consent status<select value={form.consentStatus || 'Not captured'} onChange={(event) => setForm({ ...form, consentStatus: event.target.value, consentDate: event.target.value === 'Captured' && form.consentStatus !== 'Captured' ? new Date().toISOString().slice(0, 10) : form.consentDate })}><option>Not captured</option><option>Captured</option>{editing?.consentStatus === 'Withdrawn' && <option>Withdrawn</option>}</select></label>{form.consentStatus === 'Withdrawn' && <small className="form-wide">Capture a new consent date to resume candidate submissions.</small>}{form.consentStatus === 'Captured' && <label>Consent date<input type="date" value={form.consentDate || ''} onChange={(event) => setForm({ ...form, consentDate: event.target.value })} /></label>}<label>Retention review date<input type="date" value={form.retentionUntil || ''} onChange={(event) => setForm({ ...form, retentionUntil: event.target.value })} /></label><label className="form-wide">Work history (one role per line)<textarea rows="3" value={form.workHistoryText} onChange={(event) => setForm({ ...form, workHistoryText: event.target.value })} placeholder="Company · title · dates" /></label><label className="form-wide">Education (one qualification per line)<textarea rows="2" value={form.educationText} onChange={(event) => setForm({ ...form, educationText: event.target.value })} placeholder="Qualification · institution · year" /></label>{potentialDuplicates.length > 0 && <div className="document-error form-wide" role="status"><strong>Possible duplicate match</strong><span>{potentialDuplicates.map((person) => `${person.name} · ${person.recordCode || person.email || person.phone}`).join(' | ')}. Review the profile before saving another record.</span></div>}<label className="form-wide">Skills (comma separated)<input value={Array.isArray(form.skills) ? form.skills.join(', ') : form.skills} onChange={(event) => setForm({ ...form, skills: event.target.value })} placeholder="React, SQL, stakeholder management" /></label>
              </div>
              <div className="crm-form-actions"><button type="button" className="secondary-button" onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" className="primary-button">{editing ? 'Save changes' : 'Save candidate'}</button></div>
            </form>
          </section>
        </div>
      )}
    </section>
  )
}

export default Candidates
