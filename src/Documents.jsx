import { useMemo, useRef, useState } from 'react'
import { documentTypes } from './DocumentTypes'
import { removeDocument, updateDocumentRetention, writeDocument } from './documentStorage'
import { candidateCvDeletionBlock, linkedCandidateForDocument } from './candidateCvRetention'

const fieldsByType = {
  'Client Agreement': [['agency', 'Agency legal name'], ['client', 'Client legal name'], ['clientAddress', 'Client address'], ['effectiveDate', 'Effective date', 'date'], ['fee', 'Placement fee / rate'], ['paymentTerms', 'Payment terms'], ['guarantee', 'Replacement guarantee'], ['ownership', 'Candidate introduction period'], ['term', 'Agreement term / notice'], ['signatory', 'Client signatory'] ],
  'Vendor Agreement': [['agency', 'Agency legal name'], ['vendor', 'Vendor legal name'], ['effectiveDate', 'Effective date', 'date'], ['commission', 'Vendor commission / split'], ['paymentTerms', 'Payout trigger and terms'], ['ownership', 'Candidate ownership / duplicate submissions'], ['confidentiality', 'Confidentiality and data handling'], ['term', 'Term / termination notice'], ['signatory', 'Vendor signatory'] ],
  'Job Description': [['role', 'Job title'], ['client', 'Client'], ['location', 'Location / work mode'], ['manager', 'Reports to'], ['summary', 'Role summary', 'textarea'], ['responsibilities', 'Key responsibilities', 'textarea'], ['requirements', 'Required qualifications and skills', 'textarea'], ['compensation', 'Compensation / benefits'], ['employment', 'Employment type'] ],
  'Candidate CV': [['candidate', 'Candidate name'], ['contact', 'Email and phone'], ['location', 'Location'], ['summary', 'Professional summary', 'textarea'], ['experience', 'Experience and achievements', 'textarea'], ['education', 'Education'], ['skills', 'Skills'], ['consent', 'Candidate consent / sharing note'] ],
  'Placement Offer Letter': [['employer', 'Employer legal name'], ['candidate', 'Candidate name'], ['role', 'Position'], ['issueDate', 'Offer date', 'date'], ['compensation', 'Compensation and components'], ['startDate', 'Expected start date', 'date'], ['location', 'Work location'], ['manager', 'Reporting to'], ['responseDate', 'Response deadline', 'date'], ['signatory', 'Employer signatory'] ],
  Invoice: [['agency', 'Supplier legal name'], ['agencyAddress', 'Supplier address'], ['gstin', 'Supplier GSTIN (if registered)'], ['client', 'Bill to / client legal name'], ['clientAddress', 'Client billing address'], ['clientGstin', 'Client GSTIN (if applicable)'], ['invoiceNumber', 'Invoice number'], ['issueDate', 'Issue date', 'date'], ['dueDate', 'Due date', 'date'], ['description', 'Service description'], ['candidate', 'Candidate / placement reference'], ['amount', 'Taxable amount (INR)', 'number'], ['taxRate', 'GST rate (%)', 'number'], ['tdsRate', 'TDS rate (%)', 'number'], ['paymentTerms', 'Payment terms'], ['bank', 'Bank and remittance details'] ],
}

const formatsByType = {
  'Client Agreement': [['contingency', 'Contingency placement', 'Fee due on candidate start; includes introduction and guarantee terms.'], ['retained', 'Retained search', 'Milestone fee schedule, exclusivity and delivery checkpoints.'], ['contract', 'Contract staffing', 'Assignment scope, timesheets, invoicing cycle and extension terms.'], ['executive', 'Executive search', 'Confidential search, staged shortlist and senior level fee basis.']],
  'Vendor Agreement': [['split', 'Split-fee partner', 'Fee split, client payment trigger and ownership trail.'], ['referral', 'Candidate referral', 'Referral scope, consent and referral payout conditions.'], ['sourcing', 'Sourcing subcontractor', 'Sourcing deliverables, data handling and service standards.'], ['exclusive', 'Exclusive partner', 'Role exclusivity, submission controls and review period.']],
  'Job Description': [['corporate', 'Corporate standard', 'Balanced overview, responsibilities and requirements.'], ['technical', 'Technical role', 'Technical stack, delivery scope and engineering skills.'], ['sales', 'Sales and customer roles', 'Targets, territory, customer segment and incentives.'], ['leadership', 'Leadership role', 'Mandate, team scope, outcomes and executive experience.']],
  'Candidate CV': [['ats', 'ATS-friendly', 'Simple chronological profile with searchable headings.'], ['modern', 'Modern profile', 'Profile summary, strengths, experience and education.'], ['executive', 'Executive profile', 'Leadership outcomes, scale, strategy and board level scope.'], ['anonymized', 'Anonymized submission', 'Candidate profile without direct contact identifiers.']],
  'Placement Offer Letter': [['permanent', 'Permanent employee', 'Role, compensation, start date and standard acceptance.'], ['executive', 'Executive appointment', 'Senior role, compensation components and reporting scope.'], ['fixedterm', 'Fixed-term employment', 'Appointment dates, term, compensation and renewal fields.'], ['contractor', 'Contract engagement', 'Engagement scope, rate, duration and invoicing fields.']],
  Invoice: [['placement', 'Placement fee invoice', 'Candidate, role, joining date and placement fee.'], ['retained', 'Retained search invoice', 'Search milestone, agreed schedule and balance due.'], ['contract', 'Contract staffing invoice', 'Billing period, approved days/hours and rate.'], ['credit', 'Credit / adjustment note', 'Linked invoice, adjustment reason and revised balance.']],
}

function applyPlaceholders(content, data) {
  const values = { ...data, date: data.date || data.issueDate || data.effectiveDate || data.startDate || '' }
  return String(content || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (token, key) => String(values[key] ?? token))
}

function loadCustomTemplates() {
  try { return JSON.parse(localStorage.getItem('recruitos-custom-document-templates') || '[]') } catch { return [] }
}

function templateContent(type, data, format) {
  let content = renderContent(type, data, format)
  if (type === 'Invoice' && format === 'credit') return content
  const labels = Object.fromEntries((formatsByType[type] || []).map(([key, label]) => [key, label]))
  const label = labels[format]
  if (label) content = content.replace(/^([^\n]+)/, `$1  -  ${label.toUpperCase()}`)
  const descriptor = (formatsByType[type] || []).find(([key]) => key === format)?.[2]
  if (descriptor) content += `\n\nFORMAT NOTES\n${descriptor}\n[Edit these terms and add any role or commercial details required.]`
  const clauses = {
    'Client Agreement:contingency': 'PLACEMENT MODEL\nThe fee is earned when the introduced candidate starts employment. Fee basis and any replacement or rebate conditions must be completed above and agreed in writing.',
    'Client Agreement:retained': 'RETAINED SEARCH MILESTONES\nInitial retainer: [Amount and due date]\nShortlist milestone: [Amount and due date]\nCompletion balance: [Amount and trigger]\nExclusivity / search window: [Enter details]',
    'Client Agreement:contract': 'ASSIGNMENT AND BILLING\nRole / assignment: [Enter scope]\nRate and approved hours: [Enter rate and cap]\nTimesheet approver: [Enter contact]\nInvoice cycle and extension terms: [Enter details]',
    'Client Agreement:executive': 'CONFIDENTIAL EXECUTIVE SEARCH\nSearch mandate and target profile: [Enter details]\nConfidentiality / announcement timing: [Enter details]\nFee basis and search milestones: [Enter details]',
    'Vendor Agreement:split': 'SPLIT-FEE TERMS\nAgency share: [Percent or amount]\nVendor share: [Percent or amount]\nVendor payout is due after the agreed client receipt trigger: [Enter number of days and other conditions].',
    'Vendor Agreement:referral': 'REFERRAL TERMS\nReferral fee: [Amount or percentage]\nReferral is eligible when: [Define accepted submission and hire trigger]\nCandidate consent and referral date evidence: [Enter process].',
    'Vendor Agreement:sourcing': 'SUBCONTRACTED SOURCING\nDeliverables and service level: [Enter details]\nApproved channels / sourcing restrictions: [Enter details]\nCandidate ownership, consent and data return/deletion process: [Enter details].',
    'Vendor Agreement:exclusive': 'EXCLUSIVE PARTNER TERMS\nCovered roles and exclusivity period: [Enter details]\nService targets and review dates: [Enter details]\nExceptions and termination of exclusivity: [Enter details].',
    'Job Description:technical': 'TECHNICAL SCOPE\nTechnology / tools: [Enter stack]\nSystem scale / architecture: [Enter context]\nTechnical interview process: [Enter stages].',
    'Job Description:sales': 'COMMERCIAL SCOPE\nTerritory / customer segment: [Enter details]\nQuota / success measures: [Enter targets]\nCommission and travel expectations: [Enter details].',
    'Job Description:leadership': 'LEADERSHIP MANDATE\nTeam / budget scope: [Enter details]\nFirst year outcomes: [Enter outcomes]\nDecision authority and stakeholders: [Enter details].',
    'Placement Offer Letter:fixedterm': 'FIXED-TERM APPOINTMENT\nContract period: [Start date] to [End date]\nRenewal conditions: [Enter conditions]\nNotice during the term: [Enter notice period].',
    'Placement Offer Letter:contractor': 'CONTRACT ENGAGEMENT\nEngagement period: [Start date] to [End date]\nRate and invoicing schedule: [Enter details]\nDeliverables and termination notice: [Enter details].',
    'Placement Offer Letter:executive': 'EXECUTIVE APPOINTMENT DETAILS\nIncentive / equity components: [Enter details]\nExecutive benefits: [Enter details]\nConfidentiality / restrictive terms: [Add approved employer wording].',
    'Invoice:placement': 'PLACEMENT DETAIL\nCandidate: [Candidate name]\nPosition: [Role]\nJoining date: [Start date]\nAgreed fee basis: [Enter percentage or fixed fee].',
    'Invoice:retained': 'SEARCH MILESTONE\nSearch / mandate: [Enter reference]\nMilestone billed: [Retainer / shortlist / completion]\nAgreed milestone amount: [Enter amount].',
    'Invoice:contract': 'CONTRACT BILLING PERIOD\nBilling period: [Start date] to [End date]\nApproved days / hours: [Quantity]\nAgreed rate: [Rate and unit].',
    'Invoice:credit': 'CREDIT / ADJUSTMENT DETAIL\nOriginal invoice reference: [Invoice number]\nAdjustment reason: [Enter reason]\nCredit amount: [Amount]\nRevised balance: [Amount].',
  }[`${type}:${format}`]
  if (clauses) content += `\n\n${clauses}`
  if (type === 'Candidate CV' && format === 'anonymized') content = content.replace(data.contact || '[Enter details]', '[Candidate contact details withheld]')
  return content
}

function mapPrefill(type, record) {
  const fullName = record.candidate || record.name || record.client || record.vendor || record.role || record.invoice || ''
  const mapped = { relatedTo: fullName }
  if (type === 'Invoice') Object.assign(mapped, { client: record.client || '', clientAddress: record.clientAddress || '', clientGstin: record.clientGstin || '', invoiceNumber: record.invoice || '', issueDate: record.issued || '', dueDate: record.dueDate || '', amount: record.subtotal ?? record.amount ?? '', taxRate: record.taxRate || '', tdsRate: record.tdsRate || '', paymentTerms: record.paymentTerms || '', description: Array.isArray(record.lineItems) && record.lineItems.length ? record.lineItems.map((line) => `${line.description || line.candidateName}: INR ${(Number(line.amount) || 0).toFixed(2)}`).join('\n') : `Recruitment / placement services${record.candidate ? ` for ${record.candidate}` : ''}`, candidate: [record.candidate, record.role].filter(Boolean).join('  -  ') })
  if (type === 'Invoice' && record.kind) Object.assign(mapped, { noteNumber: record.number || '', noteDate: record.date || '', noteKind: record.kind, adjustmentReason: record.reason || '', adjustmentAmount: record.amount || 0, originalInvoiceAmount: record.originalInvoiceAmount || 0, adjustedBalance: record.adjustedBalance || 0 })
  if (type === 'Client Agreement') Object.assign(mapped, { client: record.client || '', clientAddress: record.clientAddress || '', fee: record.feeModel === 'Contingency percentage' ? `${record.feeRate || 0}% of agreed salary` : record.feeModel === 'Fixed fee per placement' ? `INR ${Number(record.fixedFee || 0).toLocaleString('en-IN')} per placement` : record.feeModel || '', paymentTerms: record.paymentTerms || '', guarantee: record.replacementDays ? `${record.replacementDays} calendar days, subject to agreed terms` : '', term: [record.startDate, record.endDate].filter(Boolean).join(' to ') + (record.noticePeriod ? ` · Notice: ${record.noticePeriod}` : ''), effectiveDate: record.startDate || '' })
  if (type === 'Vendor Agreement') Object.assign(mapped, { vendor: record.name || record.vendor || '', signatory: record.contact || '', commission: record.commissionRate ? `${record.commissionRate}% of agreed placement fees` : record.commission ? `INR ${Number(record.commission).toLocaleString('en-IN')}` : '', paymentTerms: record.payoutTerms || '', confidentiality: record.email || '' })
  if (type === 'Job Description') Object.assign(mapped, { role: record.role || record.position || '', client: record.client || '', location: record.location || '', manager: record.manager || '', summary: record.summary || '', responsibilities: record.responsibilities || '', requirements: record.requirements || '', compensation: record.compensation || '' })
  if (type === 'Candidate CV') Object.assign(mapped, { candidate: record.name || record.candidate || '', contact: [record.email, record.phone].filter(Boolean).join(' / '), location: record.location || '', summary: record.summary || '', experience: record.experience || '', skills: Array.isArray(record.skills) ? record.skills.join(', ') : (record.skills || '') })
  if (type === 'Placement Offer Letter') Object.assign(mapped, { employer: record.client || '', candidate: record.candidate || '', role: record.role || record.position || '', compensation: record.compensation || '', startDate: record.startDate || record.joiningDate || '', location: record.location || '', manager: record.manager || '', signatory: record.signatory || '' })
  return mapped
}

function prefillLabel(record) {
  return [record.invoice, record.company, record.client, record.candidate, record.name, record.role, record.position].filter(Boolean).join('  |  ')
}

function normalizeCandidateFileKey(value, stripExtension = false) {
  const raw = String(value || '')
  return (stripExtension ? raw.replace(/\.[^.]+$/, '') : raw).toLowerCase().replace(/[^a-z0-9]/g, '')
}
const supportedCvExtensions = new Set(['pdf','doc','docx','rtf','txt','png','jpg','jpeg'])
const isSupportedCvFile = (file) => supportedCvExtensions.has(String(file?.name || '').split('.').pop().toLowerCase())

const cvMimeByExtension = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', rtf: 'application/rtf', txt: 'text/plain', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' }
async function expandBulkCvSelection(files) {
  const output = []
  for (const file of files) {
    if (!/\.zip$/i.test(file.name)) { output.push(file); continue }
    if (file.size > 100 * 1024 * 1024) throw new Error('ZIP archive exceeds 100 MB.')
    const bytes = await file.arrayBuffer(), view = new DataView(bytes)
    let eocd = -1
    const searchStart = Math.max(0, bytes.byteLength - 65557)
    for (let offset = bytes.byteLength - 22; offset >= searchStart; offset--) { if (view.getUint32(offset, true) === 0x06054b50) { eocd = offset; break } }
    if (eocd < 0) throw new Error('Could not read ZIP archive directory.')
    const entries = view.getUint16(eocd + 10, true), directoryOffset = view.getUint32(eocd + 16, true)
    let cursor = directoryOffset, extractedBytes = 0
    for (let index = 0; index < entries; index++) {
      if (cursor + 46 > bytes.byteLength || view.getUint32(cursor, true) !== 0x02014b50) throw new Error('ZIP archive has an invalid directory entry.')
      const flags = view.getUint16(cursor + 8, true), method = view.getUint16(cursor + 10, true), compressedSize = view.getUint32(cursor + 20, true), uncompressedSize = view.getUint32(cursor + 24, true)
      const nameLength = view.getUint16(cursor + 28, true), extraLength = view.getUint16(cursor + 30, true), commentLength = view.getUint16(cursor + 32, true), localOffset = view.getUint32(cursor + 42, true)
      const name = new TextDecoder().decode(new Uint8Array(bytes, cursor + 46, nameLength)).replace(/\\/g, '/')
      cursor += 46 + nameLength + extraLength + commentLength
      if (!name || name.endsWith('/')) continue
      const safeName = name.split('/').filter(Boolean).pop() || ''
      if (!isSupportedCvFile({ name: safeName })) continue
      if (flags & 1) throw new Error('Encrypted ZIP files are not supported.')
      if (uncompressedSize > 15 * 1024 * 1024) throw new Error('A CV inside the ZIP exceeds the 15 MB per-file limit.')
      extractedBytes += uncompressedSize
      if (extractedBytes > 100 * 1024 * 1024) throw new Error('Extracted ZIP contents exceed the 100 MB batch limit.')
      if (output.length >= 25) throw new Error('Select up to 25 CV files per batch.')
      if (localOffset + 30 > bytes.byteLength || view.getUint32(localOffset, true) !== 0x04034b50) throw new Error('ZIP archive contains an invalid file header.')
      const dataOffset = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true)
      if (dataOffset + compressedSize > bytes.byteLength) throw new Error('ZIP archive has truncated file data.')
      const compressed = bytes.slice(dataOffset, dataOffset + compressedSize)
      let data
      if (method === 0) data = compressed
      else if (method === 8) {
        if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot extract deflated ZIP files. Extract manually and upload CV files.')
        try { data = await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() }
        catch { throw new Error('Could not decompress a ZIP entry. Try extracting the archive manually.') }
      } else throw new Error('ZIP uses an unsupported compression method.')
      if (data.byteLength !== uncompressedSize) throw new Error('ZIP entry size validation failed.')
      output.push(new File([data], safeName, { type: cvMimeByExtension[safeName.split('.').pop().toLowerCase()] || '' }))
    }
  }
  return output
}

function candidateForCvFilename(fileName, candidates = []) {
  const fileKey = normalizeCandidateFileKey(fileName, true)
  if (!fileKey) return null
  const matches = candidates.filter((candidate) => [candidate.name, candidate.recordCode].some((value) => normalizeCandidateFileKey(value) === fileKey))
  return matches.length === 1 ? matches[0] : null
}
async function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

function splitBlocks(content) {
  return String(content || '').split(/\n\s*\n/).filter(Boolean).map((text, index) => ({ id: `${index}-${text.slice(0, 12)}`, text }))
}

function CustomDocumentBuilder({ content, onChange }) {
  const [blocks, setBlocks] = useState(() => splitBlocks(content))
  const [dragged, setDragged] = useState(null)
  const sync = (next) => { setBlocks(next); onChange(next.map((block) => block.text).join('\n\n')) }
  const reorder = (targetId) => {
    if (!dragged || dragged === targetId) return
    const next = [...blocks]; const from = next.findIndex((block) => block.id === dragged); const to = next.findIndex((block) => block.id === targetId)
    if (from < 0 || to < 0) return
    next.splice(to, 0, next.splice(from, 1)[0]); sync(next); setDragged(null)
  }
  return <div className="document-block-builder"><div className="document-builder-title"><strong>Arrange and edit document blocks</strong><button type="button" className="secondary-button" onClick={() => sync([...blocks, { id: `new-${Date.now()}`, text: 'NEW SECTION\n[Enter your content here]' }])}> +  Add block</button></div>{blocks.map((block, index) => <div className="document-builder-block" key={block.id} draggable onDragStart={() => setDragged(block.id)} onDragOver={(event) => event.preventDefault()} onDrop={() => reorder(block.id)}><span className="document-drag-handle" title="Drag to reorder">DRAG {index + 1}</span><textarea aria-label={`Document block ${index + 1}`} value={block.text} onChange={(event) => sync(blocks.map((item) => item.id === block.id ? { ...item, text: event.target.value } : item))} rows={Math.max(3, Math.min(8, block.text.split('\n').length + 1))} /><button type="button" className="text-button document-delete" aria-label={`Remove block ${index + 1}`} onClick={() => sync(blocks.filter((item) => item.id !== block.id))}>Remove</button></div>)}</div>
}

const defaultsFor = (type, settings = {}) => {
  const today = new Date().toISOString().slice(0, 10)
  const common = { agency: settings.legalName || settings.workspace || '', paymentTerms: settings.paymentTerms || 'Payment due within 30 days of invoice date.', effectiveDate: today, issueDate: today }
  if (type === 'Invoice') return { ...common, invoiceNumber: `INV-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`, dueDate: today, description: 'Recruitment / placement services', amount: '', taxRate: '', tdsRate: '', agencyAddress: settings.businessAddress || '', gstin: settings.gstin || '', bank: settings.bankDetails || '', paymentTerms: settings.paymentTerms || '' }
  if (type === 'Client Agreement') return { ...common, fee: 'As agreed in writing for each role', guarantee: 'As agreed in writing for each placement', ownership: '90 days from candidate introduction', term: '12 months; either party may terminate on 30 days written notice' }
  if (type === 'Vendor Agreement') return { ...common, commission: 'As agreed in writing for each placement', ownership: 'Notify the agency of duplicate submissions within 5 business days', term: '12 months; either party may terminate on 30 days written notice' }
  return common
}

const esc = (value) => String(value ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
const value = (data, key, fallback = '[Enter details]') => String(data[key] || fallback)

function renderContent(type, data, format) {
  const v = (key) => value(data, key)
  if (type === 'Invoice' && format === 'credit') return `${v('agency')}\n${v('agencyAddress')}\nGSTIN: ${v('gstin', '[Add if registered]')}\n\n${v('noteKind').toUpperCase()} NOTE\nNote no.: ${v('noteNumber')}\nNote date: ${v('noteDate')}\nOriginal invoice no.: ${v('invoiceNumber')}\n\nISSUED TO\n${v('client')}\n${v('clientAddress')}\nGSTIN: ${v('clientGstin', '[If applicable]')}\n\nReason for adjustment: ${v('adjustmentReason')}\nOriginal invoice amount: INR ${Number(data.originalInvoiceAmount || 0).toFixed(2)}\n${v('noteKind')} amount (gross): INR ${Number(data.adjustmentAmount || 0).toFixed(2)}\nRevised invoice balance: INR ${Number(data.adjustedBalance || 0).toFixed(2)}\n\nTax treatment / original tax reference: [Confirm with your accountant and complete applicable statutory details.]\n\nAuthorised signatory: ____________________     Date: __________`
  if (type === 'Invoice') {
    const amount = Number(data.amount) || 0; const rate = Number(data.taxRate) || 0; const tax = amount * rate / 100; const tdsRate = Number(data.tdsRate) || 0; const tds = amount * tdsRate / 100
    return `${v('agency')}\n${v('agencyAddress')}\nGSTIN: ${v('gstin', '[Add if registered]')}\n\nTAX INVOICE\nInvoice no.: ${v('invoiceNumber')}\nIssue date: ${v('issueDate')}     Due date: ${v('dueDate')}\n\nBILL TO\n${v('client')}\n${v('clientAddress')}\nGSTIN: ${v('clientGstin', '[If applicable]')}\n\nService and candidate fee details:\n${v('description')}\nPlacement reference: ${v('candidate')}\n\nTaxable amount: INR ${amount.toFixed(2)}\nGST (${rate}%): INR ${tax.toFixed(2)}\nTDS withholding (${tdsRate}%): INR ${tds.toFixed(2)}\nTOTAL DUE: INR ${(amount + tax - tds).toFixed(2)}\n\nPayment terms: ${v('paymentTerms')}\nRemittance details: ${v('bank')}\n\nAuthorised signatory: ____________________     Date: __________`
  }
  if (type === 'Client Agreement') return `CLIENT RECRUITMENT SERVICES AGREEMENT\n\nThis agreement is made on ${v('effectiveDate')} between ${v('agency')} ("Agency") and ${v('client')} ("Client"), whose address is ${v('clientAddress')}.\n\n1. SERVICES\nAgency will source, assess and introduce candidates for roles confirmed by the Client. The Client will provide accurate role requirements and timely hiring decisions.\n\n2. FEES AND PAYMENT\nPlacement fee / rate: ${v('fee')}. Payment terms: ${v('paymentTerms')}. The parties should confirm the fee trigger and applicable taxes in writing before work begins.\n\n3. CANDIDATE INTRODUCTIONS\nCandidate introduction period: ${v('ownership')}. The Client should notify the Agency promptly of prior contact or duplicate submissions.\n\n4. REPLACEMENT TERMS\n${v('guarantee')}. Any replacement conditions, exclusions and notice requirements should be agreed in writing.\n\n5. CONFIDENTIALITY AND DATA\nEach party will protect confidential business and candidate information and use it only for the recruitment purpose, subject to applicable privacy requirements.\n\n6. TERM AND TERMINATION\n${v('term')}. Accrued payment obligations survive termination.\n\n7. GENERAL\nChanges to this agreement must be recorded in writing and accepted by both parties. Governing law / jurisdiction: [Specify].\n\nFor the Client\nName / title: ${v('signatory')}\nSignature: ____________________   Date: __________\n\nFor the Agency\nName / title: ${v('agency')}\nSignature: ____________________   Date: __________`
  if (type === 'Vendor Agreement') return `RECRUITMENT VENDOR / PARTNER AGREEMENT\n\nThis agreement is made on ${v('effectiveDate')} between ${v('agency')} ("Agency") and ${v('vendor')} ("Vendor").\n\n1. SCOPE\nVendor may identify and submit candidates for vacancies expressly shared by the Agency. No exclusivity is created unless agreed in writing.\n\n2. SUBMISSION AND OWNERSHIP\n${v('ownership')}. Submissions should include candidate consent and the role reference. The parties should resolve duplicate submissions promptly using documented submission dates.\n\n3. COMMISSION AND PAYOUT\nCommission / split: ${v('commission')}. Payout trigger and terms: ${v('paymentTerms')}. Confirm treatment of client non-payment, taxes and any replacement before accepting a submission.\n\n4. CONFIDENTIALITY AND DATA HANDLING\n${v('confidentiality')}. Candidate data must be shared only with appropriate consent and handled securely for the agreed hiring purpose.\n\n5. TERM AND TERMINATION\n${v('term')}. Earned amounts and confidentiality obligations survive termination.\n\n6. GENERAL\nChanges must be in writing. Governing law / jurisdiction: [Specify].\n\nFor the Vendor\nName / title: ${v('signatory')}\nSignature: ____________________   Date: __________\n\nFor the Agency\nName / title: ${v('agency')}\nSignature: ____________________   Date: __________`
  if (type === 'Job Description') return `JOB DESCRIPTION\n\nPosition: ${v('role')}\nClient: ${v('client')}\nLocation / work mode: ${v('location')}\nReports to: ${v('manager')}\nEmployment type: ${v('employment')}\nCompensation / benefits: ${v('compensation')}\n\nROLE SUMMARY\n${v('summary')}\n\nKEY RESPONSIBILITIES\n${v('responsibilities')}\n\nREQUIRED QUALIFICATIONS AND SKILLS\n${v('requirements')}\n\nApplication instructions: [Add application contact / process]\nEqual opportunity statement: [Add agency / client policy]`
  if (type === 'Candidate CV') return `CANDIDATE PROFILE / CV\n\n${v('candidate')}\n${v('contact')}\n${v('location')}\n\nPROFESSIONAL SUMMARY\n${v('summary')}\n\nEXPERIENCE AND ACHIEVEMENTS\n${v('experience')}\n\nEDUCATION\n${v('education')}\n\nSKILLS\n${v('skills')}\n\nCONSENT / SHARING NOTE\n${v('consent')}\n\nReferences available on request.`
  return `EMPLOYMENT OFFER LETTER\n\nDate: ${v('issueDate')}\nTo: ${v('candidate')}\n\nDear ${v('candidate')},\n\n${v('employer')} is pleased to offer you the position of ${v('role')}, subject to the terms below.\n\nCompensation: ${v('compensation')}\nExpected start date: ${v('startDate')}\nWork location: ${v('location')}\nReporting to: ${v('manager')}\n\nThis offer is subject to the employer's stated background checks and onboarding requirements. Please respond by ${v('responseDate')}. Detailed employment terms should be included in the employer's employment contract.\n\nFor ${v('employer')}\nAuthorised signatory: ${v('signatory')}\nSignature: ____________________   Date: __________\n\nACCEPTANCE\nI, ${v('candidate')}, accept this offer.\nSignature: ____________________   Date: __________`
}

function safeName(text) { return (text || 'recruitos-document').replace(/[<>:"/\\|?*]/g, '-').trim().replace(/\s+/g, '-').slice(0, 80) }

function downloadWord(doc) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(doc.title)}</title><style>body{font:11pt Arial;max-width:760px;margin:48px auto;color:#202a3b}h1{font-size:20pt;border-bottom:2px solid #3769c9;padding-bottom:10px}.meta{color:#59677c;font-size:10pt}pre{white-space:pre-wrap;font:11pt/1.55 Arial}</style></head><body><h1>${esc(doc.title)}</h1><p class="meta">${esc(doc.type)}  |  ${esc(doc.relatedTo || 'Workspace')}  |  ${esc(doc.reference || '')}</p><pre>${esc(doc.content)}</pre></body></html>`
  const blob = new Blob([html], { type: 'application/msword' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = safeName(doc.title) + '.doc'; a.click(); URL.revokeObjectURL(url)
}

function downloadPdf(doc) {
  const plain = (doc.content || '').normalize('NFKD').replace(/[^\x20-\x7E\n]/g, '').split('\n').flatMap((row) => { const lines = []; while (row.length > 92) { const cut = row.lastIndexOf(' ', 92); const n = cut > 20 ? cut : 92; lines.push(row.slice(0, n)); row = row.slice(n).trimStart() } lines.push(row); return lines })
  const rows = []; plain.forEach((line) => { if (rows.length && line === '' && rows[rows.length - 1] === '') return; rows.push(line) })
  const pages = []; for (let i = 0; i < Math.max(rows.length, 1); i += 48) pages.push(rows.slice(i, i + 48))
  const objects = []; const add = (s) => { objects.push(s); return objects.length }
  const catalogId = add(''); const pagesId = add(''); const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'); const pageIds = []
  pages.forEach((page) => { const stream = ['BT', '/F1 10 Tf', '54 790 Td', '14 TL', ...page.map((line) => `(${line.replace(/[\\()]/g, '\\$&')}) Tj T*`), 'ET'].join('\n'); const streamId = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`); const pageId = add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${streamId} 0 R >>`); pageIds.push(pageId) })
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`; objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`
  let pdf = '%PDF-1.4\n'; const offsets = [0]; objects.forEach((obj, index) => { offsets.push(pdf.length); pdf += `${index + 1} 0 obj\n${obj}\nendobj\n` }); const xref = pdf.length; pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`; offsets.slice(1).forEach((offset) => { pdf += `${String(offset).padStart(10, '0')} 00000 n \n` }); pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF`; const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' })); const a = document.createElement('a'); a.href = url; a.download = safeName(doc.title) + '.pdf'; a.click(); URL.revokeObjectURL(url)
}

export function InlineDocumentActions({ documents, setDocuments, settings = {}, documentsReady = true, type, contextType, record, clients = [], candidates = [], placements = [], user = null, lockedDocumentIds = [] }) {
  const [mode, setMode] = useState('')
  const [clientId, setClientId] = useState(String(record.clientId || clients.find((c) => c.company === record.client)?.id || ''))
  const [candidateIds, setCandidateIds] = useState((record.candidateIds || (record.candidateId ? [record.candidateId] : [])).map(String))
  const [file, setFile] = useState(null)
  const [invoiceAmount, setInvoiceAmount] = useState('')
  const [invoiceReference, setInvoiceReference] = useState('')
  const [format, setFormat] = useState(record.templateVariant && formatsByType[type]?.some(([key]) => key === record.templateVariant) ? record.templateVariant : formatsByType[type]?.[0]?.[0] || '')
  const [content, setContent] = useState('')
  const [editingDoc, setEditingDoc] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const relatedDocs = documents.filter((d) => d.type === type && (d.relatedRecordId === record.id && d.relatedRecordType === contextType || d.relatedTo === record.client && contextType === 'Agreements' || d.relatedTo === record.name && contextType === 'Vendors'))
  const isLocked = (doc) => lockedDocumentIds.some((id) => String(id) === String(doc.id))
  const isVendorInvoice = contextType === 'Vendors' && type === 'Invoice'
  const vendorInvoiceMetadataError = () => {
    const amount = Number(invoiceAmount)
    if (!invoiceReference.trim() || invoiceReference.trim().length > 100) return 'Enter the vendor invoice reference (up to 100 characters).'
    if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) return 'Enter the vendor invoice amount with no more than two decimal places.'
    return ''
  }
  const client = clients.find((item) => String(item.id) === clientId)
  const options = [...new Map(placements.filter((p) => !client || p.client === client.company).map((placement) => [placement.candidate, placement])).values()]
  const selectedCandidateItems = () => candidateIds.map((id) => options.find((placement) => String(candidates.find((candidate) => candidate.name === placement.candidate)?.id || placement.id) === id)).filter(Boolean)
  const applyCandidateDetails = (text, selected) => {
    const lines = selected.map((item) => `${item.candidate} - ${item.role}`)
    const reference = `Placement reference: ${lines.join('; ') || '[Enter details]'}`
    const detail = selected.map((item) => `Candidate: ${item.candidate}\nPosition: ${item.role}\nJoining date: ${item.joiningDate || '[Start date]'}\nAgreed fee basis: ${item.fee ? `INR ${Number(item.fee).toLocaleString('en-IN')}` : '[Enter percentage or fixed fee]'}`).join('\n\n') || 'Candidate: [Candidate name]\nPosition: [Role]\nJoining date: [Start date]\nAgreed fee basis: [Enter percentage or fixed fee]'
    return text.replace(/Placement reference:.*/, reference).replace(/PLACEMENT DETAIL\n[\s\S]*$/, `PLACEMENT DETAIL\n${detail}`)
  }
  const start = (next) => { setError(''); setMode(next); if (next === 'Create' || next === 'Upload') { setEditingDoc(null); setFile(null); if (isVendorInvoice) { setInvoiceAmount(''); setInvoiceReference('') } } if (next === 'Create') { const selected = selectedCandidateItems(); const data = { ...defaultsFor(type, settings), ...mapPrefill(type, record), client: client?.company || record.client || '', vendor: record.name || '', candidate: selected.map((item) => item.candidate + ' - ' + item.role).join('; ') || record.candidate || '', invoiceNumber: record.invoice || '', amount: isVendorInvoice ? '' : invoiceAmount || record.amount || '', reference: isVendorInvoice ? '' : invoiceReference || record.reference || '', title: record.title || (type + ' - ' + (record.invoice || record.agreement || record.name || record.candidate || 'Document')) }; setContent(applyCandidateDetails(templateContent(type, data, format), selected)) } }
  const selectCandidates = (id, checked) => { const next = checked ? [...new Set([...candidateIds, id])] : candidateIds.filter((value) => value !== id); setCandidateIds(next); const selected = next.map((value) => options.find((placement) => String(candidates.find((candidate) => candidate.name === placement.candidate)?.id || placement.id) === value)).filter(Boolean); setContent((text) => applyCandidateDetails(text, selected)) }
  const linkedCandidateId = contextType === 'Candidates' ? record.id : (candidateIds[0] || record.candidateId || null)
  const metadata = () => ({ relatedRecordType: contextType, relatedRecordId: record.id, relatedTo: contextType === 'Vendors' ? record.name : (client?.company || record.client || record.candidate || record.name || ''), clientId: client?.id || record.clientId || null, candidateId: linkedCandidateId, candidateIds: contextType === 'Candidates' ? [String(record.id)] : candidateIds, candidateNames: contextType === 'Candidates' ? [record.name] : selectedCandidateItems().map((item) => item.candidate), vendorId: contextType === 'Vendors' ? (record.vendorId || record.id) : null })
  const saveCreated = async (e) => {
    e.preventDefault()
    if (isVendorInvoice) { const validation = vendorInvoiceMetadataError(); if (validation) return setError(validation) }
    setBusy(true)
    try {
      const selected = selectedCandidateItems()
      const fields = {
        ...defaultsFor(type, settings), ...mapPrefill(type, record),
        client: client?.company || record.client || '', vendor: record.name || '',
        candidate: selected.map((item) => item.candidate + ' - ' + item.role).join('; ') || record.candidate || (contextType === 'Candidates' ? record.name : ''),
        invoiceNumber: record.invoice || '',
        amount: isVendorInvoice ? Number(invoiceAmount) : invoiceAmount || record.amount || '',
        reference: isVendorInvoice ? invoiceReference.trim() : invoiceReference || record.reference || '',
        title: record.title || (type + ' - ' + (record.invoice || record.agreement || record.name || 'Document')),
        content,
      }
      const doc = { ...fields, ...metadata(), id: editingDoc?.id || Date.now(), type, format, createdAt: editingDoc?.createdAt || new Date().toISOString(), fileData: editingDoc?.fileData || null, fileName: editingDoc?.fileName || '' }
      await writeDocument(doc)
      setDocuments((items) => editingDoc ? items.map((item) => item.id === editingDoc.id ? doc : item) : [doc, ...items])
      setEditingDoc(null)
      setMode('')
    } catch (caught) { setError(caught.message || 'Could not save the document.') }
    finally { setBusy(false) }
  }
  const upload = async (e) => {
    e.preventDefault()
    if (isVendorInvoice) { const validation = vendorInvoiceMetadataError(); if (validation) return setError(validation) }
    if (!file) return setError('Choose a document file first.')
    if (file.size > 15 * 1024 * 1024) return setError('Files must be 15 MB or smaller.')
    setBusy(true)
    try {
      const fileData = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file) })
      const doc = { ...metadata(), id: Date.now(), type, title: file.name.replace(/\.[^.]+$/, ''), fileName: file.name, fileSize: file.size, mimeType: file.type, fileData, amount: isVendorInvoice ? Number(invoiceAmount) : invoiceAmount ? Number(invoiceAmount) : undefined, reference: invoiceReference.trim(), createdAt: new Date().toISOString() }
      await writeDocument(doc)
      setDocuments((items) => [doc, ...items])
      setMode('')
    } catch (caught) { setError(caught.message || 'Could not upload the document to the workspace server.') }
    finally { setBusy(false) }
  }
  const remove = async (doc) => { if (isLocked(doc)) { setError('Vendor invoice documents linked to payout records cannot be deleted.'); return } const block = candidateCvDeletionBlock(doc, candidates, user); if (block) { setError(block); return } const message = doc.type === 'Candidate CV' ? 'Permanently delete the reviewed candidate CV "' + doc.title + '" from this workspace?' : 'Delete "' + doc.title + '"?'; if (!window.confirm(message)) return; setError(''); try { await removeDocument(doc.id); setDocuments((items) => items.filter((item) => item.id !== doc.id)) } catch (caught) { setError(caught.message || 'Could not delete this document.') } }
  const updateRetention = async (doc, status) => { setBusy(true); setError(''); try { const updated = await updateDocumentRetention(doc.id, status); setDocuments((items) => items.map((item) => String(item.id) === String(doc.id) ? updated : item)) } catch (caught) { setError(caught.message || 'Could not update the CV retention review status.') } finally { setBusy(false) } }
  return <><div className="inline-document-actions"><button className="text-button" onClick={() => start('List')}>Docs {relatedDocs.length}</button><button className="text-button" onClick={() => { setEditingDoc(null); start('Create') }}>+ Create</button><button className="text-button" onClick={() => start('Upload')}>Upload</button></div>{mode && <div className="crm-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setMode('') }}><section className="crm-modal inline-document-modal" role="dialog" aria-modal="true"><div className="workspace-module-heading"><div><h2>{mode === 'List' ? `${type} documents` : `${mode} ${type}`}</h2><p>{contextType === 'Invoices' ? 'Linked to this invoice, client and candidate.' : 'Linked to this record.'}</p></div><button className="crm-row-action" onClick={() => setMode('')}>×</button></div>{!documentsReady ? <p>Loading documents…</p> : mode === 'List' ? <div className="inline-document-list">{relatedDocs.map((doc) => <div key={doc.id}><strong>{doc.title}</strong><span>{doc.fileName || doc.type}{type === 'Candidate CV' && doc.retentionStatus ? ` · ${doc.retentionStatus}` : ''}</span>{type === 'Candidate CV' && (record.consentStatus?.toLowerCase().includes('withdraw') || doc.retentionStatus === 'Review Required') && <small role="status">{doc.retentionStatus === 'Reviewed' ? 'Consent is withdrawn; this CV was reviewed. Confirm access and sharing remain restricted.' : 'Consent has been withdrawn or this CV is flagged. Review access and retention.'}</small>}<div><button className="text-button" onClick={() => { const url = doc.fileData || URL.createObjectURL(new Blob([doc.content || ''], { type: 'text/plain' })); window.open(url, '_blank', 'noopener,noreferrer'); if (!doc.fileData) window.setTimeout(() => URL.revokeObjectURL(url), 60000) }}>View</button>{doc.fileData ? <button className="text-button" onClick={() => { const a = document.createElement('a'); a.href = doc.fileData; a.download = doc.fileName || doc.title; a.click() }}>Download</button> : <><button className="text-button" onClick={() => downloadWord(doc)}>Word</button><button className="text-button" onClick={() => downloadPdf(doc)}>PDF</button></>}<button className="text-button" disabled={isLocked(doc)} title={isLocked(doc) ? 'This vendor invoice is referenced by a payout record and is locked.' : undefined} onClick={() => { setEditingDoc(doc); setContent(doc.content || ""); setClientId(String(doc.clientId || clientId)); setCandidateIds((doc.candidateIds || (doc.candidateId ? [doc.candidateId] : [])).map(String)); if (isVendorInvoice) { setInvoiceAmount(String(doc.amount ?? '')); setInvoiceReference(doc.reference || '') } setMode("Edit") }}>Edit</button><button className="text-button document-delete" disabled={isLocked(doc) || Boolean(candidateCvDeletionBlock(doc, candidates, user))} title={isLocked(doc) ? 'This vendor invoice is referenced by a payout record and is locked.' : candidateCvDeletionBlock(doc, candidates, user) || undefined} onClick={() => remove(doc)}>Delete</button>{type === 'Candidate CV' && user?.isOwner && doc.retentionStatus === 'Review Required' && <button className="text-button" disabled={busy} onClick={() => updateRetention(doc, 'Reviewed')}>Mark reviewed</button>}{type === 'Candidate CV' && user?.isOwner && doc.retentionStatus === 'Reviewed' && <button className="text-button" disabled={busy} onClick={() => updateRetention(doc, 'Review Required')}>Reopen review</button>}{type === 'Candidate CV' && !['Review Required', 'Reviewed'].includes(doc.retentionStatus) && <button className="text-button" disabled={busy} onClick={() => updateRetention(doc, 'Review Required')}>Flag for review</button>}</div></div>)}{!relatedDocs.length && <p>No documents linked yet. Create or upload one here.</p>}</div> : mode === 'Upload' ? <form onSubmit={upload}><div className="crm-form-grid">{['Agreements','Invoices'].includes(contextType) && <label>Client<select required value={clientId} onChange={(e) => { setClientId(e.target.value); setCandidateIds([]) }}><option value="">Select client</option>{clients.map((c) => <option value={c.id} key={c.id}>{c.company}</option>)}</select></label>}{contextType === 'Invoices' && <label className="form-wide">Candidates billed<div className="invoice-candidate-picker">{options.map((p) => { const id = String(candidates.find((c) => c.name === p.candidate)?.id || p.id); return <label key={p.id}><input type="checkbox" checked={candidateIds.includes(id)} onChange={(e) => selectCandidates(id, e.target.checked)} />{p.candidate} - {p.role}</label> })}</div></label>}{contextType === 'Vendors' && <label>Vendor<input readOnly value={record.name} /></label>}{contextType === 'Vendors' && type === 'Invoice' && <><label>Vendor invoice reference<input required value={invoiceReference} onChange={(event) => setInvoiceReference(event.target.value)} placeholder="Invoice number on bill" maxLength="100" /></label><label>Vendor invoice amount (₹)<input required type="number" min="0.01" step="0.01" value={invoiceAmount} onChange={(event) => setInvoiceAmount(event.target.value)} placeholder="Amount shown on vendor invoice" /></label></>}<label className="form-wide">Choose file<input required type="file" accept=".pdf,.doc,.docx,.rtf,.txt,.png,.jpg,.jpeg" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label></div>{error && <p role="alert">{error}</p>}<div className="crm-form-actions"><button type="button" className="secondary-button" onClick={() => setMode('')}>Cancel</button><button className="primary-button" disabled={busy}>Upload and link</button></div></form> : <form onSubmit={saveCreated}><div className="crm-form-grid">{['Agreements','Invoices'].includes(contextType) && <label>Client<select required value={clientId} onChange={(e) => { setClientId(e.target.value); setCandidateIds([]) }}><option value="">Select client</option>{clients.map((c) => <option value={c.id} key={c.id}>{c.company}</option>)}</select></label>}{contextType === 'Invoices' && <label className="form-wide">Candidates billed<div className="invoice-candidate-picker">{options.map((p) => { const id = String(candidates.find((c) => c.name === p.candidate)?.id || p.id); return <label key={p.id}><input type="checkbox" checked={candidateIds.includes(id)} onChange={(e) => selectCandidates(id, e.target.checked)} />{p.candidate} - {p.role}</label> })}</div></label>}{contextType === 'Vendors' && <label>Vendor<input readOnly value={record.name} /></label>}{contextType === 'Vendors' && type === 'Invoice' && <><label>Vendor invoice reference<input required value={invoiceReference} onChange={(event) => setInvoiceReference(event.target.value)} placeholder="Invoice number on bill" maxLength="100" /></label><label>Vendor invoice amount (₹)<input required type="number" min="0.01" step="0.01" value={invoiceAmount} onChange={(event) => setInvoiceAmount(event.target.value)} placeholder="Amount shown on vendor invoice" /></label></>}<label>Template<select value={format} onChange={(e) => { const f = e.target.value; setFormat(f); const d = { ...defaultsFor(type, settings), ...mapPrefill(type, record), client: client?.company || record.client || '', vendor: record.name || '', candidate: record.candidate || '', invoiceNumber: record.invoice || '', amount: record.amount || '' }; setContent(applyCandidateDetails(templateContent(type, d, f), selectedCandidateItems())) }}>{formatsByType[type].map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label><label className="form-wide">Document text and terms<textarea rows="12" value={content} onChange={(e) => setContent(e.target.value)} /></label></div>{error && <p role="alert">{error}</p>}<div className="crm-form-actions"><button type="button" className="secondary-button" onClick={() => setMode('')}>Cancel</button><button className="primary-button" disabled={busy}>{editingDoc ? 'Save changes' : 'Create and link'}</button></div></form>}</section></div>}</>
}

function Documents({ documents, setDocuments, settings = {}, documentsReady = true, allowedTypes = null, embedded = false, prefillRecords = [], user = null }) {
  const availableTypes = allowedTypes || documentTypes
  const [view, setView] = useState('Library'); const [typeFilter, setTypeFilter] = useState(allowedTypes?.length === 1 ? allowedTypes[0] : 'All'); const [search, setSearch] = useState(''); const [selected, setSelected] = useState(null)
  const [draftType, setDraftType] = useState(availableTypes[0]); const [draft, setDraft] = useState({}); const [editingId, setEditingId] = useState(null)
  const [uploadType, setUploadType] = useState(availableTypes[0]); const [uploadRelated, setUploadRelated] = useState(''); const [uploadCandidateId, setUploadCandidateId] = useState(''); const [uploadFile, setUploadFile] = useState(null); const [bulkCvFiles, setBulkCvFiles] = useState([]); const [bulkCvBusy, setBulkCvBusy] = useState(false); const [bulkCvResult, setBulkCvResult] = useState(null); const [error, setError] = useState(''); const [retentionBusy, setRetentionBusy] = useState(false); const fileInputRef = useRef(null)
  const [savedTemplates, setSavedTemplates] = useState(loadCustomTemplates); const [templateName, setTemplateName] = useState('')
  const [page, setPage] = useState(1)
  const activeFilter = allowedTypes?.length === 1 ? allowedTypes[0] : typeFilter
  const visibleDocuments = documents.filter((d) => availableTypes.includes(d.type))
  const filtered = useMemo(() => { const q = search.trim().toLowerCase(); return visibleDocuments.filter((d) => (activeFilter === 'All' || d.type === activeFilter) && (!q || [d.title, d.type, d.relatedTo, d.reference, d.fileName].some((x) => String(x || '').toLowerCase().includes(q)))) }, [visibleDocuments, activeFilter, search])
  const pageSize = 25
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pageDocs = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const typeCounts = availableTypes.map((type) => [type, visibleDocuments.filter((d) => d.type === type).length])
  const updateDraft = (key, val) => setDraft((prev) => { const next = { ...prev, [key]: val }; if (!prev.fileData && key !== 'title' && key !== 'content') { next.revision = (prev.revision || 0) + 1; if (next.format === 'custom') next.content = applyPlaceholders(prev.content, next); else if (next.format?.startsWith('saved:')) { const saved = savedTemplates.find((item) => item.id === next.format.slice(6)); next.content = applyPlaceholders(saved?.content || prev.content, next) } else next.content = templateContent(draftType, next, next.format || formatsByType[draftType][0][0]) } return next })
  const chooseType = (type) => { setDraftType(type); const format = formatsByType[type][0][0]; const fields = defaultsFor(type, settings); setDraft({ ...fields, title: type, format, content: templateContent(type, fields, format) }) }
  const chooseFormat = (format) => setDraft((prev) => {
    const revision = (prev.revision || 0) + 1
    if (format === 'custom') return { ...prev, format, revision }
    if (format.startsWith('saved:')) { const saved = savedTemplates.find((item) => item.id === format.slice(6)); return { ...prev, format, revision, content: applyPlaceholders(saved?.content, prev) } }
    return { ...prev, format, revision, content: templateContent(draftType, prev, format) }
  })
  const choosePrefill = (index) => { const record = prefillRecords[Number(index)]; if (!record) return; setDraft((prev) => { const fields = { ...prev, ...mapPrefill(draftType, record) }; fields.title = `${draftType} — ${prefillLabel(record)}`; fields.revision = (prev.revision || 0) + 1; const saved = fields.format?.startsWith('saved:') ? savedTemplates.find((item) => item.id === fields.format.slice(6)) : null; fields.content = saved ? applyPlaceholders(saved.content, fields) : fields.format === 'custom' ? applyPlaceholders(prev.content, fields) : templateContent(draftType, fields, fields.format || formatsByType[draftType][0][0]); return fields }) }
  const saveCustomTemplate = () => { const name = templateName.trim(); if (!name) return setError('Enter a name for this reusable format.'); const item = { id: String(Date.now()), type: draftType, name, content: draft.content || '', updatedAt: new Date().toISOString() }; const next = [item, ...savedTemplates.filter((entry) => !(entry.type === draftType && entry.name.toLowerCase() === name.toLowerCase()))]; setSavedTemplates(next); localStorage.setItem('recruitos-custom-document-templates', JSON.stringify(next)); setTemplateName(''); setError('') }
  const deleteSavedTemplate = () => { const savedId = draft.format?.startsWith('saved:') ? draft.format.slice(6) : null; const saved = savedTemplates.find((item) => item.id === savedId); if (!saved || !window.confirm(`Delete reusable format “${saved.name}”?`)) return; const next = savedTemplates.filter((item) => item.id !== savedId); setSavedTemplates(next); localStorage.setItem('recruitos-custom-document-templates', JSON.stringify(next)); chooseFormat(formatsByType[draftType][0][0]) }
  const openCreate = () => { setEditingId(null); setError(''); chooseType(availableTypes[0]); setView('Create') }
  const openEdit = (doc) => { setSelected(doc.id); setEditingId(doc.id); setDraftType(doc.type); setDraft({ ...doc }); setView('Edit') }
  const saveDocument = async (event) => { event.preventDefault(); const existing = editingId ? documents.find((d) => d.id === editingId) : null; const candidate = draftType === 'Candidate CV' ? linkedCandidateForDocument({ ...draft, candidate: draft.candidate || draft.relatedTo }, prefillRecords) : null; if (draftType === 'Candidate CV' && !candidate) { setError('Link this CV to one candidate profile before saving.'); return } const record = { ...draft, ...(candidate ? { relatedRecordType: 'Candidates', relatedRecordId: candidate.id, candidate: candidate.name, candidateId: candidate.id, candidateIds: [String(candidate.id)], relatedTo: candidate.name, retentionUntil: candidate.retentionUntil || '' } : {}), id: editingId || Date.now(), type: draftType, content: existing?.fileData ? existing.content : draft.content || templateContent(draftType, draft, draft.format), createdAt: existing?.createdAt || new Date().toISOString(), fileData: existing?.fileData || null }; try { await writeDocument(record); setDocuments((items) => editingId ? items.map((d) => d.id === editingId ? record : d) : [record, ...items]); setSelected(record.id); setView('Library'); setTypeFilter(allowedTypes?.length === 1 ? allowedTypes[0] : 'All'); setSearch(''); setEditingId(null) } catch { setError('Could not save this document in the browser. Check available storage and try again.') } }
  const retentionBlock = (doc) => candidateCvDeletionBlock(doc, prefillRecords, user)
  const updateRetention = async (doc, status) => { setRetentionBusy(true); setError(''); try { const updated = await updateDocumentRetention(doc.id, status); setDocuments((items) => items.map((item) => String(item.id) === String(doc.id) ? updated : item)) } catch (caught) { setError(caught.message || 'Could not update the CV retention review.') } finally { setRetentionBusy(false) } }
  const deleteDocument = async (doc) => { const block = retentionBlock(doc); if (block) { setError(block); return } const message = doc.type === 'Candidate CV' ? 'Permanently delete the reviewed candidate CV "' + doc.title + '" from this workspace?' : 'Delete "' + doc.title + '" from the document library?'; if (!window.confirm(message)) return; try { await removeDocument(doc.id); setDocuments((items) => items.filter((d) => d.id !== doc.id)); if (selected === doc.id) setSelected(null) } catch (caught) { setError(caught.message || 'Could not delete this document. Please try again.') } }
  const uploadBulkCvs = async (event) => {
    event.preventDefault()
    if (!bulkCvFiles.length) return setError('Choose CV files first.')
    if (bulkCvFiles.reduce((sum, file) => sum + file.size, 0) > 100 * 1024 * 1024) return setError('The selected batch/archive must be 100 MB or smaller.')
    setBulkCvBusy(true); setError(''); setBulkCvResult(null)
    const created = []; const results = []; let currentFile = null
    try {
      const expandedFiles = await expandBulkCvSelection(bulkCvFiles)
      if (!expandedFiles.length) throw new Error('No supported CV files were found in the selection or ZIP archive.')
      if (expandedFiles.length > 25) throw new Error('Upload up to 25 CVs per batch, including files extracted from ZIP archives.')
      if (expandedFiles.reduce((sum, file) => sum + file.size, 0) > 100 * 1024 * 1024) throw new Error('The extracted batch size must be 100 MB or smaller.')
      for (const file of expandedFiles) {
        currentFile = file
        if (!isSupportedCvFile(file)) { results.push({ file: file.name, status: 'Skipped', reason: 'Unsupported file type. Use PDF, Word, RTF, text, or image files.' }); continue }
        if (!file.name || file.size <= 0) { results.push({ file: file.name || 'Unnamed file', status: 'Skipped', reason: 'File is empty or has no name.' }); continue }
        if (file.size > 15 * 1024 * 1024) { results.push({ file: file.name, status: 'Skipped', reason: 'File exceeds 15 MB.' }); continue }
        const candidate = candidateForCvFilename(file.name, prefillRecords)
        if (!candidate) { results.push({ file: file.name, status: 'Skipped', reason: 'Filename must exactly match one candidate name or candidate code.' }); continue }
        const duplicate = [...documents, ...created].some((doc) => doc.type === 'Candidate CV' && String(doc.candidateId || doc.relatedRecordId || '') === String(candidate.id) && doc.fileName === file.name)
        if (duplicate) { results.push({ file: file.name, status: 'Skipped', reason: 'This CV is already linked to the candidate.' }); continue }
        const fileData = await readFileAsDataUrl(file)
        const record = {
          id: globalThis.crypto?.randomUUID?.() || ('cv-' + Date.now() + '-' + Math.random().toString(36).slice(2)),
          title: file.name.replace(/\.[^.]+$/, ''),
          type: 'Candidate CV',
          relatedTo: candidate.name,
          relatedRecordType: 'Candidates',
          relatedRecordId: candidate.id,
          candidate: candidate.name,
          candidateId: candidate.id,
          candidateIds: [String(candidate.id)],
          candidateNames: [candidate.name],
          retentionUntil: candidate.retentionUntil || '',
          reference: '',
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type,
          fileData,
          createdAt: new Date().toISOString(),
        }
        await writeDocument(record)
        created.push(record)
        results.push({ file: file.name, status: 'Uploaded', reason: candidate.name + (candidate.retentionUntil ? '' : ' · retention review date not set') })
      }
      if (created.length) setDocuments((items) => [...created.reverse(), ...items])
      setBulkCvResult({ uploaded: created.length, skipped: results.filter((result) => result.status === 'Skipped').length, failed: results.filter((result) => result.status === 'Failed').length, results })
      setBulkCvFiles([])
      if (fileInputRef.current) fileInputRef.current.value = ''
      setView('Bulk Upload')
    } catch (uploadError) {
      if (created.length) setDocuments((items) => [...created.reverse(), ...items])
      results.push({ file: currentFile?.name || 'Batch', status: 'Failed', reason: uploadError.message || 'File could not be saved; remaining files were not processed.' })
      setBulkCvResult({ uploaded: created.length, skipped: results.filter((result) => result.status === 'Skipped').length, failed: results.filter((result) => result.status === 'Failed').length, results, error: 'Upload stopped after a save/read failure. Previously successful files were retained.' })
    } finally { setBulkCvBusy(false) }
  }
  const uploadDocument = async (event) => { event.preventDefault(); if (!uploadFile) return setError('Choose a document file first.'); if (uploadFile.size > 15 * 1024 * 1024) return setError('Files must be 15 MB or smaller.'); try { const fileData = await readFileAsDataUrl(uploadFile); const candidate = uploadType === 'Candidate CV' ? prefillRecords.find((item) => String(item.id) === String(uploadCandidateId)) : null; if (uploadType === 'Candidate CV' && !candidate) { setError('Select the candidate profile this CV belongs to.'); return } const record = { id: Date.now(), title: uploadFile.name.replace(/\.[^.]+$/, ''), type: uploadType, relatedTo: candidate?.name || uploadRelated, ...(candidate ? { relatedRecordType: 'Candidates', relatedRecordId: candidate.id, candidate: candidate.name, candidateId: candidate.id, candidateIds: [String(candidate.id)], retentionUntil: candidate.retentionUntil || '' } : {}), reference: '', fileName: uploadFile.name, fileSize: uploadFile.size, mimeType: uploadFile.type, fileData, createdAt: new Date().toISOString() }; await writeDocument(record); setDocuments((items) => [record, ...items]); setSelected(record.id); setView('Library'); setUploadFile(null); setUploadRelated(''); if (fileInputRef.current) fileInputRef.current.value = '' } catch { setError('File could not be read or saved on the workspace server. Check server storage and try again.') } }
  const fieldRows = fieldsByType[draftType] || []
  return <section className={'documents-module' + (embedded ? ' embedded-documents' : '')}>
    {!documentsReady ? <section className="panel document-library"><p>Loading your document library...</p></section> : <>{!embedded && <div className="documents-summary"><div className="document-stat panel"><span>All documents</span><strong>{documents.length}</strong><small>Created and uploaded files</small></div>{typeCounts.slice(0, 3).map(([t, n]) => <div className="document-stat panel" key={t}><span>{t}</span><strong>{n}</strong><small>In the document library</small></div>)}</div>}
    <section className="panel document-library"><div className="documents-heading"><div><h2>{embedded ? 'Documents  |  ' + availableTypes.join(' & ') : 'Document center'}</h2><p>{embedded ? 'Create, edit, upload and download documents for this workflow.' : 'Choose a recruitment template or build your own; edit terms and blocks before saving.'}</p></div><div className="documents-actions"><button className='secondary-button' onClick={exportDocumentRegisterCsv}>↓ Export CSV</button><button className="secondary-button" onClick={() => { setError(''); setView('Upload') }}> Upload document</button>{availableTypes.includes('Candidate CV') && <button className="secondary-button" onClick={() => { setError(''); setBulkCvResult(null); setView('Bulk Upload') }}>Bulk CV upload</button>}<button className="primary-button" onClick={openCreate}> +  Create document</button></div></div>
      {availableTypes.length > 1 && <div className="document-type-list">{availableTypes.map((t) => <button className={'document-type-chip ' + (activeFilter === t ? 'selected' : '')} key={t} onClick={() => { setPage(1); setTypeFilter(activeFilter === t ? 'All' : t); setView('Library') }}>{t}<b>{documents.filter((d) => d.type === t).length}</b></button>)}</div>}
      <div className="document-filters"><label><span>Search</span><input value={search} onChange={(e) => { setPage(1); setSearch(e.target.value) }} placeholder="Search documents, type or related record" /></label>{allowedTypes?.length !== 1 && <select aria-label="Filter document type" value={activeFilter} onChange={(e) => { setPage(1); setTypeFilter(e.target.value) }}><option>All</option>{availableTypes.map((t) => <option key={t}>{t}</option>)}</select>}</div>
      {error && <p className="document-error" role="alert">{error}</p>}
      {['Create', 'Edit'].includes(view) && <form className="document-editor panel" onSubmit={saveDocument}><div className="document-form-heading"><div><h3>{editingId ? 'Edit document' : 'Create a document'}</h3><p>Choose one of four recruitment formats or use your own block builder. All text and terms remain editable.</p></div><button type="button" className="text-button" onClick={() => setView('Library')}>Back to library</button></div><div className="document-form-grid"><label>Document type<select value={draftType} disabled={Boolean(editingId) || availableTypes.length === 1} onChange={(e) => chooseType(e.target.value)}>{availableTypes.map((t) => <option key={t}>{t}</option>)}</select></label><label>Template format<select value={draft.format || formatsByType[draftType][0][0]} onChange={(e) => chooseFormat(e.target.value)}>{formatsByType[draftType].map(([key, label, desc]) => <option key={key} value={key}>{label}  -  {desc}</option>)}<option value="custom">Custom drag-and-drop builder</option>{savedTemplates.filter((item) => item.type === draftType).map((item) => <option key={item.id} value={'saved:' + item.id}>My format — {item.name}</option>)}</select></label>{!editingId && prefillRecords.length > 0 && <label>Auto-fill from existing record<select defaultValue="" onChange={(e) => choosePrefill(e.target.value)}><option value="">Start with template defaults</option>{prefillRecords.map((record, index) => <option key={record.id || index} value={index}>{prefillLabel(record) || `Record ${index + 1}`}</option>)}</select></label>}<label>Document title<input required value={draft.title || ''} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label><label>Related client, vendor, role or candidate<input value={draft.relatedTo || ''} onChange={(e) => setDraft({ ...draft, relatedTo: e.target.value })} placeholder="Optional" /></label><label>Reference / ID<input value={draft.reference || ''} onChange={(e) => setDraft({ ...draft, reference: e.target.value })} placeholder="Optional" /></label>{fieldRows.map(([key, label, kind]) => <label className={kind === 'textarea' ? 'document-content-field' : ''} key={key}>{label}{kind === 'textarea' ? <textarea rows="3" value={draft[key] || ''} onChange={(e) => updateDraft(key, e.target.value)} /> : <input type={kind || 'text'} min={kind === 'number' ? 0 : undefined} value={draft[key] ?? ''} onChange={(e) => updateDraft(key, e.target.value)} />}</label>)}</div><div className="document-content-editor"><h4>Edit full document text and terms</h4><p>Changes here appear in the saved document and its downloads.</p>{(draft.format === 'custom' || draft.format?.startsWith('saved:')) ? <CustomDocumentBuilder key={`${draft.format}-${draft.revision || 0}`} content={draft.content} onChange={(content) => setDraft((prev) => ({ ...prev, content }))} /> : <textarea aria-label="Edit document content and terms" rows="18" value={draft.content || ''} onChange={(e) => setDraft({ ...draft, content: e.target.value })} />}</div><div className="document-save-template"><input aria-label="Reusable format name" value={templateName} onChange={(e) => setTemplateName(e.target.value)} placeholder="Name this reusable format" /><button type="button" className="secondary-button" onClick={saveCustomTemplate}>Save as reusable format</button>{draft.format?.startsWith('saved:') && <button type="button" className="text-button document-delete" onClick={deleteSavedTemplate}>Delete reusable format</button>}<small>Optional placeholders: &#123;&#123;agency&#125;&#125;, &#123;&#123;client&#125;&#125;, &#123;&#123;candidate&#125;&#125;, &#123;&#123;role&#125;&#125;, &#123;&#123;amount&#125;&#125;, &#123;&#123;date&#125;&#125;, &#123;&#123;invoiceNumber&#125;&#125;.</small></div>{error && <p className="document-error" role="alert">{error}</p>}<div className="document-form-footer"><span>Agreement clauses are starting terms; confirm commercial/legal details before signing.</span><button className="primary-button" type="submit">{editingId ? 'Save changes' : 'Create document'}</button></div><h4>Live document preview</h4><pre className="document-preview-content">{draft.content}</pre></form>}
      {view === 'Bulk Upload' && <form className="document-editor panel" onSubmit={uploadBulkCvs}><div className="document-form-heading"><div><h3>Bulk CV upload</h3><p>ZIP archives are extracted in-browser. Files are matched to candidate profiles by exact filename (candidate name or record code), to avoid linking a CV to the wrong person</p></div><button type="button" className="text-button" onClick={() => setView('Library')}>Back to library</button></div><div className="document-form-grid"><label className="document-file-field form-wide">Choose CV files<input type="file" ref={fileInputRef} multiple accept=".zip,.pdf,.doc,.docx,.rtf,.txt,.png,.jpg,.jpeg" onChange={(e) => { setBulkCvFiles(Array.from(e.target.files || [])); setError(''); setBulkCvResult(null) }} />{bulkCvFiles.length > 0 && <small>{bulkCvFiles.length} files selected · {(bulkCvFiles.reduce((sum,file)=>sum+file.size,0)/1024/1024).toFixed(2)} MB total</small>}</label></div>{error && <p className="document-error" role="alert">{error}</p>}{bulkCvResult && <section className="bulk-cv-result" role="status"><strong>{bulkCvResult.uploaded} uploaded · {bulkCvResult.skipped} skipped · {bulkCvResult.failed || 0} failed</strong>{bulkCvResult.error && <p className="document-error">{bulkCvResult.error}</p>}<ul>{bulkCvResult.results.map((result,index)=><li key={index}><span>{result.file}</span><strong className={result.status==='Uploaded'?'status-active':'status-hold'}>{result.status}</strong><small>{result.reason}</small></li>)}</ul></section>}<div className="document-form-footer"><span>ZIP archives plus supported CV files · 25 files and 100 MB per batch · 15 MB per CV. Exact filename match required. CVs without a retention review date will need one set before deletion.</span><button className="primary-button" disabled={bulkCvBusy||!bulkCvFiles.length}>{bulkCvBusy?'Uploading…':'Upload matched CVs'}</button></div></form>}{view === 'Upload' && <form className="document-editor panel" onSubmit={uploadDocument}><div className="document-form-heading"><div><h3>Upload a document</h3><p>Attach an existing file to a type and related record.</p></div><button type="button" className="text-button" onClick={() => setView('Library')}>Back to library</button></div><div className="document-form-grid"><label>Document type<select value={uploadType} onChange={(e) => { setUploadType(e.target.value); setUploadCandidateId('') }}>{availableTypes.map((t) => <option key={t}>{t}</option>)}</select></label>{uploadType === 'Candidate CV' ? <label>Candidate<select required value={uploadCandidateId} onChange={(e) => setUploadCandidateId(e.target.value)}><option value="">Select candidate</option>{prefillRecords.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name} · {candidate.recordCode || 'Candidate'}</option>)}</select></label> : <label>Related client, vendor or role<input value={uploadRelated} onChange={(e) => setUploadRelated(e.target.value)} /></label>}<label className="document-file-field">Choose file<input required type="file" ref={fileInputRef} accept=".pdf,.doc,.docx,.rtf,.txt,.png,.jpg,.jpeg" onChange={(e) => { setUploadFile(e.target.files?.[0] || null); setError('') }} />{uploadFile && <small>{uploadFile.name}  |  {(uploadFile.size / 1024).toFixed(0)} KB</small>}</label></div>{error && <p className="document-error" role="alert">{error}</p>}<div className="document-form-footer"><span>PDF, Word, RTF, text and image files up to 15 MB.</span><button className="primary-button" type="submit">Add to library</button></div></form>}
      {view === 'Library' && <div className="table-wrap"><table className="documents-table"><thead><tr><th>DOCUMENT</th><th>TYPE</th><th>RELATED TO</th><th>REFERENCE</th><th>ADDED</th><th>ACTIONS</th></tr></thead><tbody>{pageDocs.map((doc) => <tr key={doc.id} className={selected === doc.id ? 'document-selected' : ''} onClick={() => setSelected(doc.id)}><td><strong>{doc.title}</strong>{doc.fileName && <small>{doc.fileName}  |  {Math.max(1, Math.round((doc.fileSize || 0) / 1024))} KB</small>}{doc.type === 'Candidate CV' && <small>Retention review: {linkedCandidateForDocument(doc, prefillRecords)?.retentionUntil || 'Date not set'} · {doc.retentionStatus || 'Review required'}</small>}</td><td><span className="document-type-label">{doc.type}</span></td><td>{doc.relatedTo || ' - '}</td><td>{doc.reference || ' - '}</td><td>{new Date(doc.createdAt).toLocaleDateString('en-IN')}</td><td><button className="text-button" onClick={(e) => { e.stopPropagation(); setSelected(doc.id) }}>View</button><button className="text-button" onClick={(e) => { e.stopPropagation(); openEdit(doc) }}>Edit</button>{doc.type === 'Candidate CV' && user?.isOwner && <button className="text-button" disabled={retentionBusy} onClick={(e) => { e.stopPropagation(); updateRetention(doc, doc.retentionStatus === 'Reviewed' ? 'Review Required' : 'Reviewed') }}>{doc.retentionStatus === 'Reviewed' ? 'Reopen review' : 'Mark reviewed'}</button>}{doc.type !== 'Candidate CV' || user?.isOwner ? <button className="text-button document-delete" disabled={retentionBusy || Boolean(retentionBlock(doc))} title={retentionBlock(doc) || undefined} onClick={(e) => { e.stopPropagation(); deleteDocument(doc) }}>Delete</button> : null}</td></tr>)}</tbody></table>
            {filtered.length > pageSize && <div className="workspace-pagination"><span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length}</span><div><button className="secondary-button" disabled={currentPage === 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="secondary-button" disabled={currentPage === pageCount} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>}
{!filtered.length && <div className="crm-empty"><strong>No documents yet</strong><span>Create a document from a template or upload an existing file.</span></div>}</div>}
    </section>
    {view === 'Library' && selected && (() => { const doc = documents.find((d) => d.id === selected); if (!doc) return null; return <section className="panel document-preview"><div className="documents-heading"><div><span className="document-type-label">{doc.type}</span><h2>{doc.title}</h2><p>{doc.relatedTo || 'No related record'}{doc.reference ? '  |  ' + doc.reference : ''}</p>{doc.type === 'Candidate CV' && <small>Retention review: {linkedCandidateForDocument(doc, prefillRecords)?.retentionUntil || 'Date not set'} · {doc.retentionStatus || 'Review required'}</small>}</div><div className="documents-actions"><button className="secondary-button" onClick={() => openEdit(doc)}>Edit</button><button className="secondary-button" disabled={Boolean(retentionBlock(doc))} title={retentionBlock(doc) || undefined} onClick={() => deleteDocument(doc)}>Delete</button>{doc.type === 'Candidate CV' && user?.isOwner && <button className="secondary-button" disabled={retentionBusy} onClick={() => updateRetention(doc, doc.retentionStatus === 'Reviewed' ? 'Review Required' : 'Reviewed')}>{doc.retentionStatus === 'Reviewed' ? 'Reopen review' : 'Mark reviewed'}</button>}{doc.fileData ? <button className="primary-button" onClick={() => { const a = document.createElement('a'); a.href = doc.fileData; a.download = doc.fileName || safeName(doc.title); a.click() }}>Download original</button> : <><button className="secondary-button" onClick={() => downloadWord(doc)}>Download Word</button><button className="primary-button" onClick={() => downloadPdf(doc)}>Download PDF</button></>}<button className="text-button" onClick={() => setSelected(null)}>Close</button></div></div>{doc.fileData ? <div className="uploaded-document-preview"><div className="document-file-icon">File</div><strong>{doc.fileName}</strong><span>{doc.mimeType || 'Document'}  |  {Math.max(1, Math.round((doc.fileSize || 0) / 1024))} KB</span></div> : <pre className="document-preview-content">{doc.content}</pre>}</section> })()}
    </>}</section>
}

export default Documents
