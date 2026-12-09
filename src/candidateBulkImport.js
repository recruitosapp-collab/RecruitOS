import { parseCsv, parseXlsx } from '../worker-api/dataMigrationFormats.js'
import { preflightBiff8Workbook } from './candidateBiff8Preflight.js'
import { normalizeCandidateBiff8Rows } from './candidateBiff8Import.js'
export const MAX_CANDIDATE_IMPORT_FILE_BYTES = 10 * 1024 * 1024
export const MAX_CANDIDATE_IMPORT_ROWS = 5_000
export const CANDIDATE_IMPORT_FIELDS = Object.freeze([
  { key: 'name', label: 'Full name', aliases: ['name', 'fullname', 'candidate', 'candidatename'] },
  { key: 'email', label: 'Email', aliases: ['email', 'workemail', 'emailaddress'] },
  { key: 'phone', label: 'Phone', aliases: ['phone', 'mobile', 'contact', 'phonenumber', 'mobilenumber'] },
  { key: 'role', label: 'Target role', aliases: ['role', 'targetrole', 'position', 'jobtitle', 'designation', 'currentrole'] },
  { key: 'location', label: 'Location', aliases: ['location', 'city', 'address'] },
  { key: 'experience', label: 'Experience', aliases: ['experience', 'yearsofexperience', 'totalexperience', 'experienceyears'] },
  { key: 'skills', label: 'Skills', aliases: ['skills', 'keyskills', 'technicalskills'] },
  { key: 'workHistory', label: 'Work history', aliases: ['workhistory', 'employment', 'employmenthistory', 'workexperience'] },
  { key: 'education', label: 'Education', aliases: ['education', 'qualification', 'academics'] },
  { key: 'recruiter', label: 'Assigned recruiter', aliases: ['recruiter', 'recruitername', 'assignedrecruiter', 'recruiteremail'] },
  { key: 'vendor', label: 'Source vendor', aliases: ['vendor', 'vendorname', 'sourcevendor', 'agency'] },
  { key: 'source', label: 'Source', aliases: ['source', 'candidatesource'] },
])
function normalizeHeader(value) { return String(value || '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g, '') }
export function normalizeCandidateEmail(value) {
  const email = String(value || '').normalize('NFKC').trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : ''
}
export function normalizeCandidatePhone(value) {
  const digits = String(value || '').replace(/\D/g, '')
  return digits.length >= 7 && digits.length <= 15 ? digits : ''
}
export function suggestCandidateColumnMapping(headers) {
  const normalized = headers.map((header) => normalizeHeader(header))
  return Object.fromEntries(CANDIDATE_IMPORT_FIELDS.map((field) => {
    const index = normalized.findIndex((header) => field.aliases.includes(header))
    return [field.key, index < 0 ? '' : headers[index]]
  }))
}
export async function parseCandidateImportFile(file) {
  if (!file || !Number.isSafeInteger(file.size) || file.size <= 0) throw new TypeError('Choose a non-empty CSV or Excel file.')
  if (file.size > MAX_CANDIDATE_IMPORT_FILE_BYTES) throw new Error('Candidate import files must be 10 MB or smaller.')
  const extension = String(file.name || '').split('.').pop().toLowerCase()
  let parsed
  if (extension === 'csv') parsed = parseCsv(await file.text())
  else if (extension === 'xlsx') parsed = await parseXlsx(new Uint8Array(await file.arrayBuffer()))
  else if (extension === 'xls') {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) parsed = await parseXlsx(bytes)
    else if (bytes.length >= 8 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0
      && bytes[4] === 0xa1 && bytes[5] === 0xb1 && bytes[6] === 0x1a && bytes[7] === 0xe1) {
      parsed = normalizeCandidateBiff8Rows(preflightBiff8Workbook(bytes, { includeRows: true }))
    } else {
      throw new Error('The selected .xls file is not a valid CFB/BIFF8 workbook. Save it as .xlsx or CSV; no rows were imported.')
    }
  } else throw new Error('Choose a CSV, XLSX or XLS workbook.')
  if (!Array.isArray(parsed.headers) || !Array.isArray(parsed.records) || !parsed.headers.length) throw new Error('The selected file does not contain a header row and candidate records.')
  const normalizedHeaders = parsed.headers.map((header) => normalizeHeader(header)).filter(Boolean)
  if (new Set(normalizedHeaders).size !== normalizedHeaders.length) throw new Error('The import file contains duplicate column headings. Rename the columns before importing.')
  if (!parsed.records.length) throw new Error('The selected file contains headers but no candidate rows.')
  if (parsed.records.length > MAX_CANDIDATE_IMPORT_ROWS) throw new Error('Candidate import is limited to 5,000 rows per batch.')
  return parsed
}
export function findCandidateDuplicates(candidate, existingCandidates = []) {
  const email = normalizeCandidateEmail(candidate?.email)
  const phone = normalizeCandidatePhone(candidate?.phone)
  const emailMatches = email ? existingCandidates.filter((item) => normalizeCandidateEmail(item?.email) === email) : []
  const phoneMatches = phone ? existingCandidates.filter((item) => normalizeCandidatePhone(item?.phone) === phone) : []
  const matches = new Map([...emailMatches, ...phoneMatches].map((item) => [String(item.id), {
    id: item.id, name: item.name || 'Existing candidate', recordCode: item.recordCode || '',
    matchedOn: [
      ...(emailMatches.some((match) => String(match.id) === String(item.id)) ? ['email'] : []),
      ...(phoneMatches.some((match) => String(match.id) === String(item.id)) ? ['phone'] : []),
    ],
  }]))
  return { matches: [...matches.values()], ambiguous: matches.size > 1 }
}
export function buildCandidateImportPreview({ records, mapping, existingCandidates = [], edits = {}, recruiters = [], vendors = [] }) {
  if (!Array.isArray(records) || records.length > MAX_CANDIDATE_IMPORT_ROWS) throw new TypeError('Candidate import rows are invalid or exceed the batch limit.')
  const mappedColumns = new Map()
  for (const field of CANDIDATE_IMPORT_FIELDS) {
    const header = mapping?.[field.key]
    if (!header) continue
    const key = normalizeHeader(header)
    if (!key) continue
    const fields = mappedColumns.get(key) || []
    fields.push(field.label)
    mappedColumns.set(key, fields)
  }
  const mappingErrors = [...mappedColumns.entries()]
    .filter(([, fields]) => fields.length > 1)
    .map(([key, fields]) => {
      const header = CANDIDATE_IMPORT_FIELDS.map((field) => mapping?.[field.key]).find((value) => value && normalizeHeader(value) === key)
      return 'Source column \"' + header + '\" is mapped to multiple candidate fields (' + fields.join(', ') + '). Map each source column only once.'
    })
  const seenEmails = new Map()
  const seenPhones = new Map()
  return records.map((row, index) => {
    const source = row?.record && typeof row.record === 'object' ? row.record : {}
    const candidate = {}
    for (const field of CANDIDATE_IMPORT_FIELDS) {
      const header = mapping?.[field.key]
      const raw = header ? source[header] : ''
      candidate[field.key] = String(edits?.[index]?.[field.key] ?? raw ?? '').trim()
    }
    const errors = [...mappingErrors]
    const warnings = []
    const resolveActiveAssignment = (items, value) => {
      const normalized = normalizeHeader(value)
      if (!normalized) return []
      return items.filter((item) => item?.status === 'Active' && (normalizeHeader(item.name) === normalized || normalizeHeader(item.email) === normalized))
    }
    const recruiterMatches = resolveActiveAssignment(recruiters, candidate.recruiter)
    const vendorMatches = resolveActiveAssignment(vendors, candidate.vendor)
    if (candidate.recruiter && recruiterMatches.length !== 1) errors.push('Assigned recruiter must match exactly one active recruiter in this workspace.')
    if (candidate.vendor && vendorMatches.length !== 1) errors.push('Source vendor must match exactly one active vendor in this workspace.')
    candidate.recruiterId = recruiterMatches.length === 1 ? recruiterMatches[0].id : null
    candidate.recruiter = recruiterMatches.length === 1 ? recruiterMatches[0].name : candidate.recruiter
    candidate.vendorId = vendorMatches.length === 1 ? vendorMatches[0].id : null
    candidate.vendorName = vendorMatches.length === 1 ? vendorMatches[0].name : candidate.vendor
    const email = normalizeCandidateEmail(candidate.email)
    const phone = normalizeCandidatePhone(candidate.phone)
    if (!candidate.name) errors.push('Full name is required.')
    if (!candidate.role) errors.push('Target role is required.')
    if (!candidate.email && !candidate.phone) errors.push('Email or phone is required.')
    if (candidate.email && !email) errors.push('Email format is invalid.')
    if (candidate.phone && !phone) errors.push('Phone must contain 7–15 digits.')
    const existing = findCandidateDuplicates(candidate, existingCandidates)
    if (existing.matches.length) {
      const names = existing.matches.map((item) => item.name + (item.recordCode ? ' (' + item.recordCode + ')' : '')).join(', ')
      errors.push(existing.ambiguous
        ? 'Email and phone match different existing candidates: ' + names + '. Review manually; no automatic merge is allowed.'
        : 'Possible existing candidate: ' + names + '. Correct the identifiers or skip this row.')
    }
    const within = new Set()
    if (email && seenEmails.has(email)) within.add(seenEmails.get(email))
    if (phone && seenPhones.has(phone)) within.add(seenPhones.get(phone))
    if (within.size) errors.push('Duplicate email or phone within this upload (row ' + [...within].join(', ') + ').')
    if (!errors.length) {
      if (email) seenEmails.set(email, row.rowNumber || index + 2)
      if (phone) seenPhones.set(phone, row.rowNumber || index + 2)
    }
    if (!existing.matches.length) {
      const name = candidate.name.normalize('NFKC').toLowerCase()
      const role = candidate.role.normalize('NFKC').toLowerCase()
      const weakMatch = existingCandidates.find((item) => String(item.name || '').normalize('NFKC').toLowerCase() === name
        && String(item.role || '').normalize('NFKC').toLowerCase() === role)
      if (weakMatch) warnings.push('Name and role resemble an existing candidate. Confirm this is not a duplicate before importing.')
    }
    return { index, rowNumber: row.rowNumber || index + 2, candidate, errors: [...new Set(errors)], warnings, duplicateMatches: existing.matches }
  })
}
