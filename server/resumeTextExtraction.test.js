import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateRawSync, deflateSync } from 'node:zlib'
import { extractResumeText, MAX_RESUME_BYTES } from './resumeTextExtraction.js'

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    table[n] = c >>> 0
  }
  return table
})()
function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
function makeZip(name, content, method = 8) {
  const nameBytes = Buffer.from(name), plain = Buffer.from(content)
  const compressed = method === 8 ? deflateRawSync(plain) : plain
  const crc = crc32(plain), local = Buffer.alloc(30 + nameBytes.length)
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(method, 8)
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(plain.length, 22); local.writeUInt16LE(nameBytes.length, 26); nameBytes.copy(local, 30)
  const central = Buffer.alloc(46 + nameBytes.length)
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(method, 10)
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(plain.length, 24); central.writeUInt16LE(nameBytes.length, 28); nameBytes.copy(central, 46)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10); eocd.writeUInt32LE(central.length, 12); eocd.writeUInt32LE(local.length + compressed.length, 16)
  return Buffer.concat([local, compressed, central, eocd])
}
function dataUrl(bytes, mime) { return 'data:' + mime + ';base64,' + bytes.toString('base64') }
function makePdf(content, compressed = false) {
  const stream = compressed ? deflateSync(Buffer.from(content, 'latin1')) : Buffer.from(content, 'latin1')
  const dictionary = compressed ? '/Length ' + stream.length + ' /Filter /FlateDecode' : '/Length ' + stream.length
  return Buffer.from('%PDF-1.7\n1 0 obj\n<< ' + dictionary + ' >>\nstream\n' + stream.toString('latin1') + '\nendstream\nendobj\n%%EOF', 'latin1')
}

test('extracts UTF-8 plain text without invoking AI', () => {
  const result = extractResumeText({ dataUrl: dataUrl(Buffer.from('Rajesh Yadav\nSenior Recruiter'), 'text/plain'), fileName: 'resume.txt' })
  assert.equal(result.format, 'txt')
  assert.equal(result.text, 'Rajesh Yadav\nSenior Recruiter')
  assert.equal(result.charCount, result.text.length)
  assert.deepEqual(result.warnings, [])
})
test('extracts DOCX paragraphs, tabs and XML entities from a deflated archive', () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>Rajesh &amp; Co &#x2019;</w:t></w:r></w:p><w:p><w:r><w:t>Recruitment Lead</w:t><w:tab/><w:t>India</w:t></w:r></w:p></w:body></w:document>'
  const bytes = makeZip('word/document.xml', xml)
  const result = extractResumeText({ dataUrl: dataUrl(bytes, DOCX_MIME), fileName: 'resume.docx' })
  assert.equal(result.format, 'docx')
  assert.equal(result.text, 'Rajesh & Co ’\nRecruitment Lead\tIndia')
})
test('extracts stored DOCX entries', () => {
  const bytes = makeZip('word/document.xml', '<w:document><w:p><w:r><w:t>Stored entry</w:t></w:r></w:p></w:document>', 0)
  assert.match(extractResumeText({ dataUrl: dataUrl(bytes, DOCX_MIME), fileName: 'stored.docx' }).text, /Stored entry/)
})
test('rejects encrypted DOCX entries', () => {
  const bytes = makeZip('word/document.xml', '<w:document/>')
  const central = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
  bytes.writeUInt16LE(1, central + 8)
  assert.throws(() => extractResumeText({ dataUrl: dataUrl(bytes, DOCX_MIME), fileName: 'locked.docx' }), /Encrypted DOCX/)
})
test('rejects DOCX CRC corruption', () => {
  const bytes = makeZip('word/document.xml', '<w:document><w:p><w:r><w:t>CRC</w:t></w:r></w:p></w:document>')
  const central = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
  bytes.writeUInt32LE(0, central + 16)
  assert.throws(() => extractResumeText({ dataUrl: dataUrl(bytes, DOCX_MIME), fileName: 'corrupt.docx' }), /integrity check/)
})
test('rejects multi-disk DOCX archives', () => {
  const bytes = makeZip('word/document.xml', '<w:document/>')
  bytes.writeUInt16LE(1, bytes.length - 22 + 4)
  assert.throws(() => extractResumeText({ dataUrl: dataUrl(bytes, DOCX_MIME), fileName: 'multi.docx' }), /Multi-disk/)
})

test('rejects unsupported DOCX compression methods', () => {
  const bytes = makeZip('word/document.xml', '<w:document/>')
  const central = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
  bytes.writeUInt16LE(99, 8)
  bytes.writeUInt16LE(99, central + 10)
  assert.throws(() => extractResumeText({ dataUrl: dataUrl(bytes, DOCX_MIME), fileName: 'unsupported.docx' }), /unsupported compression/)
})

test('extracts literal PDF text and text-array operators', () => {
  const pdf = makePdf('BT /F1 12 Tf 72 720 Td (Rajesh Yadav) Tj [(Senior ) -220 (Recruiter)] TJ ET')
  const result = extractResumeText({ dataUrl: dataUrl(pdf, 'application/pdf'), fileName: 'resume.pdf' })
  assert.match(result.text, /Rajesh Yadav/)
  assert.match(result.text, /Senior Recruiter/)
  assert.ok(result.warnings.some((warning) => warning.includes('scanned pages')))
})
test('extracts FlateDecode PDF streams', () => {
  const pdf = makePdf('BT /F1 12 Tf (Compressed resume) Tj ET', true)
  assert.match(extractResumeText({ dataUrl: dataUrl(pdf, 'application/pdf'), fileName: 'compressed.pdf' }).text, /Compressed resume/)
})
test('extracts basic hexadecimal PDF text', () => {
  const pdf = makePdf('BT /F1 12 Tf <52616A657368> Tj ET')
  assert.match(extractResumeText({ dataUrl: dataUrl(pdf, 'application/pdf'), fileName: 'hex.pdf' }).text, /Rajesh/)
})
test('skips unsupported PDF filters and keeps an explicit warning', () => {
  const skipped = Buffer.from('BT /F1 12 Tf (Unsupported text) Tj ET', 'latin1')
  const readable = Buffer.from('BT /F1 12 Tf (Readable text) Tj ET', 'latin1')
  const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Length ' + skipped.length + ' /Filter /DCTDecode >>\nstream\n' + skipped.toString('latin1') + '\nendstream\n2 0 obj\n<< /Length ' + readable.length + ' >>\nstream\n' + readable.toString('latin1') + '\nendstream\n%%EOF', 'latin1')
  const result = extractResumeText({ dataUrl: dataUrl(pdf, 'application/pdf'), fileName: 'filters.pdf' })
  assert.match(result.text, /Readable text/)
  assert.doesNotMatch(result.text, /Unsupported text/)
  assert.ok(result.warnings.some((warning) => warning.includes('unsupported filters')))
})

test('rejects scanned PDFs rather than returning empty AI input', () => {
  const pdf = makePdf('/Type /XObject /Subtype /Image /Width 100 /Height 100')
  assert.throws(() => extractResumeText({ dataUrl: dataUrl(pdf, 'application/pdf'), fileName: 'scan.pdf' }), /scanned PDFs require OCR, which is not enabled/)
})
test('rejects mismatched extension and MIME type', () => {
  assert.throws(() => extractResumeText({ dataUrl: dataUrl(Buffer.from('%PDF-1.7'), 'text/plain'), fileName: 'resume.pdf' }), /does not match/)
})
test('rejects malformed DOCX and unsupported extensions', () => {
  assert.throws(() => extractResumeText({ dataUrl: dataUrl(Buffer.from('PK\x03\x04'), DOCX_MIME), fileName: 'broken.docx' }), /malformed|directory/i)
  assert.throws(() => extractResumeText({ dataUrl: dataUrl(Buffer.from('anything'), 'text/plain'), fileName: 'resume.rtf' }), /Only PDF, DOCX/)
})
test('enforces the 15 MB limit before parsing', () => {
  const bytes = Buffer.alloc(MAX_RESUME_BYTES + 1, 0x61)
  assert.throws(() => extractResumeText({ dataUrl: dataUrl(bytes, 'text/plain'), fileName: 'large.txt' }), (error) => error.status === 413 && error.code === 'RESUME_TOO_LARGE')
})
