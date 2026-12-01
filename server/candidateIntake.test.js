import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { extractCvFilePreview, extractCvFileText } from '../src/aiDocumentExtraction.js'
import { extractCandidateProfileFromText } from '../src/candidateProfileExtraction.js'
import { buildCandidateImportPreview, parseCandidateImportFile, suggestCandidateColumnMapping } from '../src/candidateBulkImport.js'
import { serializeXlsx } from '../worker-api/dataMigrationFormats.js'
import { persistCandidateBatch, persistCandidateWithPrivateCv } from '../src/candidateIntakePersistence.js'
function fileFromBuffer(name, buffer, type = '') {
  const bytes = Buffer.from(buffer)
  return { name, type, size: bytes.length, async arrayBuffer() { return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }, async text() { return bytes.toString('utf8') } }
}
function storedZip(entries) {
  const local = [], central = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name), data = Buffer.from(entry.content)
    let crc = 0xffffffff
    for (const byte of data) { crc ^= byte; for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)) }
    crc = (crc ^ 0xffffffff) >>> 0
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26)
    local.push(lh, name, data)
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42)
    central.push(ch, name); offset += lh.length + name.length + data.length
  }
  const localBytes = Buffer.concat(local), centralBytes = Buffer.concat(central), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(centralBytes.length, 12); end.writeUInt32LE(localBytes.length, 16)
  return Buffer.concat([localBytes, centralBytes, end])
}
function fakeDomParser() {
  return class FakeDOMParser {
    parseFromString(xmlText) {
      const paragraphs = [...xmlText.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)].map((match) => ({
        getElementsByTagNameNS(namespace, localName) {
          if (namespace !== 'http://schemas.openxmlformats.org/wordprocessingml/2006/main' || localName !== 't') return []
          return [...match[1].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((part) => ({ textContent: part[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'") }))
        },
      }))
      return { querySelector() { return null }, getElementsByTagName() { return [] }, getElementsByTagNameNS(namespace, localName) { return namespace === 'http://schemas.openxmlformats.org/wordprocessingml/2006/main' && localName === 'p' ? paragraphs : [] } }
    }
  }
}
test('extracts UTF-8 TXT and DOCX text', async () => {
  assert.equal(await extractCvFileText(fileFromBuffer('resume.txt', Buffer.from('Riya Sharma\nSenior Recruiter'))), 'Riya Sharma\nSenior Recruiter')
  const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Riya Sharma</w:t></w:r></w:p><w:p><w:r><w:t>Senior Recruiter</w:t></w:r></w:p></w:body></w:document>'
  const docx = fileFromBuffer('resume.docx', storedZip([{ name: 'word/document.xml', content: xml }]))
  assert.equal(await extractCvFileText(docx, { DOMParserImpl: fakeDomParser() }), 'Riya Sharma\nSenior Recruiter')
})
test('extracts embedded PDF text and warns that OCR/font mappings may be incomplete', async () => {
  const stream = 'BT\n(Rajesh Yadav) Tj\nT*\n(Senior Recruiter) Tj\nET'
  const pdf = '%PDF-1.4\n1 0 obj\n<< /Length ' + Buffer.byteLength(stream) + ' >>\nstream\n' + stream + '\nendstream\nendobj\n%%EOF'
  const preview = await extractCvFilePreview(fileFromBuffer('resume.pdf', Buffer.from(pdf, 'latin1'), 'application/pdf'))
  assert.match(preview.text, /Rajesh Yadav/); assert.match(preview.text, /Senior Recruiter/)
  assert.ok(preview.warnings.some((item) => /OCR/i.test(item)))
})
test('extracts Flate-compressed PDF text', async () => {
  const stream = 'BT\n(RecruitOS Candidate) Tj\nET', compressed = deflateSync(Buffer.from(stream))
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length ' + compressed.length + ' /Filter /FlateDecode >>\nstream\n', 'latin1'), compressed, Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1')])
  const preview = await extractCvFilePreview(fileFromBuffer('resume.pdf', pdf, 'application/pdf'))
  assert.match(preview.text, /RecruitOS Candidate/)
})
test('rejects PDFs with excessive stream counts', async () => {
  const stream = '1 0 obj\n<< /Length 1 >>\nstream\nx\nendstream\n'
  const pdf = '%PDF-1.4\n' + stream.repeat(4097) + '%%EOF'
  await assert.rejects(extractCvFileText(fileFromBuffer('many-streams.pdf', Buffer.from(pdf, 'latin1'), 'application/pdf')), /too many streams/)
})
test('rejects scanned PDFs with no extractable text and invalid PDF signatures', async () => {
  const scan = '%PDF-1.4\n1 0 obj\n<< /Length 10 >>\nstream\nq Q q Q\nendstream\nendobj\n%%EOF'
  await assert.rejects(extractCvFileText(fileFromBuffer('scan.pdf', Buffer.from(scan, 'latin1'), 'application/pdf')), /No readable text/)
  await assert.rejects(extractCvFileText(fileFromBuffer('fake.pdf', Buffer.from('not a PDF'))), /valid PDF/)
})
test('rejects oversized CV files before reading them', async () => {
  await assert.rejects(extractCvFileText({ name: 'large.pdf', size: 15 * 1024 * 1024 + 1 }), /15 MB or less/)
})
test('extracts source-backed profile values and flags heuristic name confidence', () => {
  const result = extractCandidateProfileFromText([
    'Rajesh Yadav', 'Email: rajesh@example.com', 'Phone: +91 98765 43210',
    'Location: Bareilly, Uttar Pradesh', 'Current Role: Senior Recruiter', 'Total Experience: 5 years',
    'Skills:', 'Recruitment, Sourcing, Screening', 'Work Experience:',
    'ABC Pvt Ltd | Recruiter | 2021-2024', 'Education:', 'MBA | ABC University | 2020',
  ].join('\n'))
  assert.equal(result.candidate.name, 'Rajesh Yadav'); assert.equal(result.candidate.email, 'rajesh@example.com')
  assert.equal(result.candidate.phone, '+91 98765 43210'); assert.equal(result.candidate.location, 'Bareilly, Uttar Pradesh')
  assert.equal(result.candidate.role, 'Senior Recruiter'); assert.equal(result.candidate.experience, '5 years')
  assert.match(result.candidate.skills, /Recruitment/); assert.match(result.candidate.workHistoryText, /ABC Pvt Ltd/)
  assert.match(result.candidate.educationText, /ABC University/); assert.ok(result.uncertainFields.includes('name'))
})
test('does not invent missing profile values', () => {
  const result = extractCandidateProfileFromText('A short unstructured note without contact or job details.')
  assert.equal(result.candidate.email, ''); assert.equal(result.candidate.phone, ''); assert.equal(result.candidate.location, '')
  assert.equal(result.candidate.role, ''); assert.ok(result.uncertainFields.includes('email')); assert.ok(result.uncertainFields.includes('role'))
})
test('suggests mappings for common CSV and Excel headings', () => {
  assert.deepEqual(suggestCandidateColumnMapping(['Full Name', 'Work Email', 'Mobile Number', 'Job Title', 'City']), {
    name: 'Full Name', email: 'Work Email', phone: 'Mobile Number', role: 'Job Title', location: 'City',
    experience: '', skills: '', workHistory: '', education: '', recruiter: '', vendor: '', source: '',
  })
})
test('parses quoted CSV values and preserves row numbers', async () => {
  const file = { name: 'candidates.csv', size: 80, async text() { return '"Full Name","Email","Role"\r\n"Riya, Sharma","riya@example.com","Recruiter"\r\n' }, async arrayBuffer() { return new ArrayBuffer(0) } }
  const parsed = await parseCandidateImportFile(file)
  assert.equal(parsed.records[0].record['Full Name'], 'Riya, Sharma'); assert.equal(parsed.records[0].rowNumber, 2)
})
test('parses XLSX through the existing bounded ZIP/XML parser', async () => {
  const bytes = serializeXlsx([{ name: 'Riya Sharma', email: 'riya@example.com', role: 'Recruiter' }])
  const parsed = await parseCandidateImportFile(fileFromBuffer('candidates.xlsx', bytes))
  assert.equal(parsed.records[0].record.name, 'Riya Sharma')
})
test('rejects legacy binary XLS with a clear conversion message', async () => {
  await assert.rejects(parseCandidateImportFile(fileFromBuffer('candidates.xls', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))), /Legacy binary .xls workbooks are not supported/)
})
test('maps rows, validates required fields and detects existing candidate duplicates', () => {
  const mapping = suggestCandidateColumnMapping(['Full Name', 'Email', 'Phone', 'Role'])
  const rows = buildCandidateImportPreview({
    mapping, records: [
      { rowNumber: 2, record: { 'Full Name': 'Riya Sharma', Email: 'RIYA@example.com', Phone: '', Role: 'Recruiter' } },
      { rowNumber: 3, record: { 'Full Name': 'Duplicate', Email: 'existing@example.com', Phone: '9876543210', Role: 'Recruiter' } },
    ],
    existingCandidates: [{ id: 7, name: 'Existing', recordCode: 'CND-007', email: 'existing@example.com', phone: '9876543210' }],
  })
  assert.equal(rows[0].errors.length, 0); assert.ok(rows[1].errors.some((item) => /Possible existing candidate/.test(item)))
  assert.equal(rows[1].duplicateMatches[0].id, 7)
})
test('detects duplicate identifiers within the same upload', () => {
  const mapping = suggestCandidateColumnMapping(['Name', 'Email', 'Phone', 'Role'])
  const rows = buildCandidateImportPreview({ mapping, records: [
    { rowNumber: 2, record: { Name: 'One Person', Email: 'one@example.com', Phone: '9876543210', Role: 'Recruiter' } },
    { rowNumber: 3, record: { Name: 'Second Person', Email: 'ONE@example.com', Phone: '9876543210', Role: 'Manager' } },
  ] })
  assert.equal(rows[0].errors.length, 0); assert.ok(rows[1].errors.some((item) => /Duplicate email or phone within this upload/.test(item)))
})
test('row corrections can resolve validation errors before import', () => {
  const mapping = suggestCandidateColumnMapping(['Name', 'Email', 'Role'])
  const rows = buildCandidateImportPreview({ mapping, records: [{ rowNumber: 2, record: { Name: '', Email: 'bad', Role: 'Recruiter' } }], edits: { 0: { name: 'Corrected Name', email: 'fixed@example.com' } } })
  assert.equal(rows[0].errors.length, 0); assert.equal(rows[0].candidate.name, 'Corrected Name')
})
test('warns on a weak name/role match without blocking a distinct contact', () => {
  const mapping = suggestCandidateColumnMapping(['Name', 'Email', 'Role'])
  const rows = buildCandidateImportPreview({ mapping, records: [{ rowNumber: 2, record: { Name: 'Riya Sharma', Email: 'new@example.com', Role: 'Recruiter' } }], existingCandidates: [{ id: 1, name: 'Riya Sharma', role: 'Recruiter', email: 'old@example.com' }] })
  assert.equal(rows[0].errors.length, 0); assert.ok(rows[0].warnings.some((item) => /resemble an existing candidate/.test(item)))
})
test('an invalid earlier row does not block a later corrected duplicate contact', () => {
  const mapping = suggestCandidateColumnMapping(['Name', 'Email', 'Role'])
  const rows = buildCandidateImportPreview({
    mapping,
    records: [
      { rowNumber: 2, record: { Name: '', Email: 'same@example.com', Role: 'Recruiter' } },
      { rowNumber: 3, record: { Name: 'Valid Candidate', Email: 'same@example.com', Role: 'Recruiter' } },
    ],
  })
  assert.ok(rows[0].errors.some((item) => /Full name is required/.test(item)))
  assert.equal(rows[1].errors.length, 0)
})
test('batch persistence failure reports zero imported rows', async () => {
  const result = await persistCandidateBatch({ records: [{ id: 1 }, { id: 2 }], existingCandidates: [], async persistCandidates() { throw new Error('workspace unavailable') } })
  assert.equal(result.ok, false); assert.equal(result.imported, 0); assert.equal(result.failed, 2)
})
test('CV attachment failure is surfaced as a partial save without unsafe compensation', async () => {
  let persisted = null
  const result = await persistCandidateWithPrivateCv({
    candidate: { id: 2, name: 'New' },
    existingCandidates: [{ id: 1, name: 'Existing' }],
    async persistCandidates(next) { persisted = next },
    async writePrivateCv() { throw new Error('connection lost after upload request') },
  })
  assert.equal(result.ok, false)
  assert.equal(result.candidateSaved, true)
  assert.equal(result.cvSaved, false)
  assert.equal(persisted[0].id, 2)
})

test('candidate persistence failure prevents CV upload', async () => {
  let uploadCalled = false
  const result = await persistCandidateWithPrivateCv({
    candidate: { id: 2 }, existingCandidates: [],
    async persistCandidates() { throw new Error('workspace unavailable') },
    async writePrivateCv() { uploadCalled = true }, async rollbackCandidates() {},
  })
  assert.equal(result.ok, false); assert.equal(result.candidateSaved, false); assert.equal(uploadCalled, false)
})

test('maps active recruiter and vendor assignments without inventing workspace records', () => {
  const mapping = suggestCandidateColumnMapping(['Name', 'Email', 'Role', 'Recruiter', 'Vendor'])
  const recruiters = [{ id: 'rec-1', name: 'Asha Recruiter', email: 'asha@example.com', status: 'Active' }]
  const vendors = [{ id: 'ven-1', name: 'North Agency', status: 'Active' }]
  const rows = buildCandidateImportPreview({
    mapping, recruiters, vendors,
    records: [{ rowNumber: 2, record: { Name: 'Riya Sharma', Email: 'riya@example.com', Role: 'Recruiter', Recruiter: 'asha@example.com', Vendor: 'North Agency' } }],
  })
  assert.equal(rows[0].errors.length, 0)
  assert.equal(rows[0].candidate.recruiterId, 'rec-1')
  assert.equal(rows[0].candidate.vendorId, 'ven-1')
  const invalid = buildCandidateImportPreview({ mapping, records: [{ rowNumber: 2, record: { Name: 'Riya Sharma', Email: 'riya@example.com', Role: 'Recruiter', Recruiter: 'Unknown', Vendor: 'Unknown' } }] })
  assert.ok(invalid[0].errors.some((item) => /active recruiter/.test(item)))
  assert.ok(invalid[0].errors.some((item) => /active vendor/.test(item)))
})

test('rejects duplicate import headings before mapping can overwrite a column', async () => {
  const file = { name: 'duplicate.csv', size: 60, async text() { return 'Name,Email,email\nRiya,riya@example.com,other@example.com\n' }, async arrayBuffer() { return new ArrayBuffer(0) } }
  await assert.rejects(parseCandidateImportFile(file), /CSV headers must be unique/)
})
