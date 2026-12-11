import { inflateRawSync, inflateSync } from 'node:zlib'

export const MAX_RESUME_BYTES = 15 * 1024 * 1024
export const MAX_RESUME_TEXT_CHARS = 80_000
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const MAX_EXPANDED_BYTES = 24 * 1024 * 1024

function fail(message, status = 422) {
  throw Object.assign(new Error(message), { status, code: status === 413 ? 'RESUME_TOO_LARGE' : 'RESUME_EXTRACTION_FAILED' })
}
function cleanText(value) {
  const text = value.replace(/\u0000/g, '').replace(/\r\n?/g, '\n').replace(/[\t ]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  if (!text) fail('No extractable text was found. Check that the file contains readable text; scanned PDFs require OCR, which is not enabled.')
  return { text: text.slice(0, MAX_RESUME_TEXT_CHARS), truncated: text.length > MAX_RESUME_TEXT_CHARS }
}
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
  return crc >>> 0
})
function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
function getDocxXml(bytes) {
  const min = Math.max(0, bytes.length - 65_557)
  let end = -1
  for (let i = bytes.length - 22; i >= min; i -= 1) if (bytes.readUInt32LE(i) === 0x06054b50) { end = i; break }
  if (end < 0 || end + 22 > bytes.length) fail('The DOCX archive is malformed.')
  const entriesOnDisk = bytes.readUInt16LE(end + 8)
  const entries = bytes.readUInt16LE(end + 10)
  const commentLength = bytes.readUInt16LE(end + 20)
  const size = bytes.readUInt32LE(end + 12)
  const offset = bytes.readUInt32LE(end + 16)
  if (bytes.readUInt16LE(end + 4) || bytes.readUInt16LE(end + 6) || entriesOnDisk !== entries || end + 22 + commentLength > bytes.length || entries === 0xffff || size === 0xffffffff || offset === 0xffffffff || entries > 4096 || offset + size > end) fail('Multi-disk and ZIP64 DOCX archives are not supported.')
  let cursor = offset, xml = null
  for (let i = 0; i < entries; i += 1) {
    if (cursor + 46 > bytes.length || bytes.readUInt32LE(cursor) !== 0x02014b50) fail('The DOCX archive directory is malformed.')
    const flags = bytes.readUInt16LE(cursor + 8), method = bytes.readUInt16LE(cursor + 10)
    const expectedCrc = bytes.readUInt32LE(cursor + 16), compressedSize = bytes.readUInt32LE(cursor + 20), plainSize = bytes.readUInt32LE(cursor + 24)
    const nameLength = bytes.readUInt16LE(cursor + 28), extraLength = bytes.readUInt16LE(cursor + 30), commentLength = bytes.readUInt16LE(cursor + 32), localOffset = bytes.readUInt32LE(cursor + 42)
    const next = cursor + 46 + nameLength + extraLength + commentLength
    if (next > bytes.length || compressedSize === 0xffffffff || plainSize === 0xffffffff || localOffset === 0xffffffff) fail('The DOCX archive uses unsupported ZIP64 entries.')
    const name = bytes.subarray(cursor + 46, cursor + 46 + nameLength).toString(flags & 0x0800 ? 'utf8' : 'latin1')
    cursor = next
    if (name !== 'word/document.xml') continue
    if (xml) fail('The DOCX archive contains duplicate document XML entries.')
    if (flags & 1) fail('Encrypted DOCX files are not supported.')
    if (plainSize > 12 * 1024 * 1024 || compressedSize > 12 * 1024 * 1024 || (compressedSize && plainSize / compressedSize > 150)) fail('The DOCX document XML exceeds safe extraction limits.', 413)
    if (localOffset + 30 > bytes.length || bytes.readUInt32LE(localOffset) !== 0x04034b50) fail('The DOCX local file header is invalid.')
    const localFlags = bytes.readUInt16LE(localOffset + 6), localMethod = bytes.readUInt16LE(localOffset + 8)
    const localNameLength = bytes.readUInt16LE(localOffset + 26), localExtraLength = bytes.readUInt16LE(localOffset + 28)
    const localName = bytes.subarray(localOffset + 30, localOffset + 30 + localNameLength).toString(localFlags & 0x0800 ? 'utf8' : 'latin1')
    if (localName !== name || localFlags !== flags || localMethod !== method) fail('The DOCX local and central directory entries do not match.')
    const start = localOffset + 30 + localNameLength + localExtraLength
    if (start + compressedSize > bytes.length) fail('The DOCX document entry is truncated.')
    const compressed = bytes.subarray(start, start + compressedSize)
    if (method !== 0 && method !== 8) fail('This DOCX uses an unsupported compression method.')
    try { xml = method === 0 ? Buffer.from(compressed) : method === 8 ? inflateRawSync(compressed, { maxOutputLength: 12 * 1024 * 1024 }) : null }
    catch { fail('The DOCX document stream is invalid or exceeds extraction limits.') }
    if (!xml || xml.length !== plainSize || crc32(xml) !== expectedCrc) fail('The DOCX document failed its integrity check.')
  }
  if (!xml) fail('The DOCX archive does not contain word/document.xml.')
  return xml.toString('utf8')
}
function extractDocx(bytes) {
  const paragraphs = []
  for (const paragraph of getDocxXml(bytes).matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
    const parts = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/?\s*>|<w:br\b[^>]*\/?\s*>/g
    let text = '', part
    while ((part = parts.exec(paragraph[1]))) text += part[1] !== undefined
      ? part[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, value) => String.fromCodePoint(Number(value))).replace(/&#x([\da-f]+);/gi, (_, value) => String.fromCodePoint(Number.parseInt(value, 16)))
      : /^<w:tab\b/.test(part[0]) ? '\t' : '\n'
    if (text) paragraphs.push(text)
  }
  return cleanText(paragraphs.join('\n'))
}
function decodePdfLiteral(value) {
  const bytes = []
  for (let i = 0; i < value.length; i += 1) {
    if (value[i] !== '\\') { bytes.push(value.charCodeAt(i) & 255); continue }
    const next = value[++i], escapes = { n: 10, r: 13, t: 9, b: 8, f: 12, '(': 40, ')': 41, '\\': 92 }
    if (Object.hasOwn(escapes, next)) bytes.push(escapes[next])
    else if (next === '\r' || next === '\n') { if (next === '\r' && value[i + 1] === '\n') i += 1 }
    else if (/[0-7]/.test(next || '')) { let octal = next; for (let j = 0; j < 2 && /[0-7]/.test(value[i + 1] || ''); j += 1) octal += value[++i]; bytes.push(Number.parseInt(octal, 8) & 255) }
    else if (next !== undefined) bytes.push(next.charCodeAt(0) & 255)
  }
  return new TextDecoder('windows-1252').decode(Buffer.from(bytes))
}
function decodePdfHex(value) {
  let hex = value.replace(/\s/g, '').replace(/[^\da-f]/gi, '')
  if (hex.length % 2) hex += '0'
  const bytes = Buffer.from(hex, 'hex')
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    const swapped = Buffer.alloc(bytes.length - 2)
    for (let i = 2; i + 1 < bytes.length; i += 2) { swapped[i - 2] = bytes[i + 1]; swapped[i - 1] = bytes[i] }
    return swapped.toString('utf16le')
  }
  return new TextDecoder('windows-1252').decode(bytes)
}
function textFromPdfStream(stream) {
  const source = stream.toString('latin1'), parts = []
  const operator = /\(((?:\\.|[^\\)])*)\)\s*Tj|<([\da-f\s]+)>\s*Tj|\[((?:\\.|[^\]])*)\]\s*TJ|(?:T\*|Td|TD|Tm)/gi
  let match
  while ((match = operator.exec(source))) {
    if (match[1] !== undefined) parts.push(decodePdfLiteral(match[1]))
    else if (match[2] !== undefined) parts.push(decodePdfHex(match[2]))
    else if (match[3] !== undefined) for (const item of match[3].matchAll(/\(((?:\\.|[^\\)])*)\)|<([\da-f\s]+)>/gi)) parts.push(item[1] !== undefined ? decodePdfLiteral(item[1]) : decodePdfHex(item[2]))
    else parts.push('\n')
  }
  return parts.join('')
}
function extractPdf(bytes) {
  const source = bytes.toString('latin1'), streams = []
  let expanded = 0, cursor = 0, skippedFilters = false
  while ((cursor = source.indexOf('stream', cursor)) >= 0) {
    const dictStart = source.lastIndexOf('<<', cursor), dictEnd = source.lastIndexOf('>>', cursor)
    if (dictStart < 0 || dictEnd < dictStart || !/>>\s*$/.test(source.slice(dictEnd, cursor))) { cursor += 6; continue }
    const dictionary = source.slice(dictStart, dictEnd + 2)
    let start = cursor + 6
    if (source[start] === '\r' && source[start + 1] === '\n') start += 2
    else if (source[start] === '\r' || source[start] === '\n') start += 1
    const length = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dictionary)
    const end = length ? start + Number(length[1]) : source.indexOf('endstream', start)
    if (end < start || end > bytes.length) { cursor += 6; continue }
    let data = bytes.subarray(start, end)
    const flate = /\/FlateDecode\b/.test(dictionary)
    const unsupportedFilter = /\/Filter\s*\[/.test(dictionary) || /\/DecodeParms\b/.test(dictionary) || (/\/Filter\s*\//.test(dictionary) && !flate)
    if (unsupportedFilter) skippedFilters = true
    else if (flate) { try { data = inflateSync(data, { maxOutputLength: 12 * 1024 * 1024 }) } catch { fail('A compressed PDF stream could not be decoded.') } }
    if (!unsupportedFilter) {
      expanded += data.length
      if (expanded > MAX_EXPANDED_BYTES || streams.length >= 4096) fail('The PDF exceeds safe extraction limits.', 413)
      if (/\bBT\b/.test(data.toString('latin1'))) streams.push(data)
    }
    const marker = source.indexOf('endstream', end)
    cursor = marker < 0 ? end + 1 : marker + 9
  }
  const result = cleanText(streams.map(textFromPdfStream).join('\n'))
  const warnings = ['PDF extraction supports common embedded text operators and Flate streams. scanned pages and complex font encodings may be incomplete; OCR is not enabled.']
  if (skippedFilters) warnings.push('Some PDF streams used unsupported filters and were omitted.')
  return { ...result, warnings }
}
export function extractResumeText({ dataUrl, fileName }) {
  if (typeof dataUrl !== 'string' || dataUrl.length > Math.ceil(MAX_RESUME_BYTES * 4 / 3) + 256) fail('The resume file exceeds the 15 MB limit.', 413)
  const match = /^data:([\w.+-]+\/[\w.+-]+)?;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)
  if (!match) fail('Upload a valid PDF, DOCX or plain-text file.')
  const bytes = Buffer.from(match[2], 'base64')
  if (!bytes.length || bytes.toString('base64').replace(/=+$/, '') !== match[2].replace(/=+$/, '')) fail('The uploaded file encoding is invalid.')
  if (bytes.length > MAX_RESUME_BYTES) fail('The resume file exceeds the 15 MB limit.', 413)
  const mime = (match[1] || '').toLowerCase()
  const ext = typeof fileName === 'string' ? fileName.trim().toLowerCase().split('.').at(-1) : ''
  let result, format
  if (ext === 'pdf') {
    if (mime && !['application/pdf', 'application/octet-stream'].includes(mime)) fail('The selected file type does not match a PDF document.')
    if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') fail('The uploaded file is not a valid PDF document.')
    result = extractPdf(bytes); format = 'pdf'
  } else if (ext === 'docx') {
    if (mime && ![DOCX_MIME, 'application/octet-stream', 'application/zip'].includes(mime)) fail('The selected file type does not match a DOCX document.')
    if (bytes.length < 4 || bytes.readUInt32LE(0) !== 0x04034b50) fail('The uploaded file is not a valid DOCX document.')
    result = extractDocx(bytes); format = 'docx'
  } else if (ext === 'txt') {
    if (mime && !['text/plain', 'application/octet-stream'].includes(mime)) fail('The selected file type does not match a text document.')
    try { result = cleanText(new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '')) }
    catch (error) { if (error.status) throw error; fail('The text resume must use valid UTF-8 encoding.') }
    format = 'txt'
  } else fail('Only PDF, DOCX and UTF-8 TXT resumes are supported.')
  const warnings = [...(result.warnings || [])]
  if (result.truncated) warnings.push('Only the first ' + MAX_RESUME_TEXT_CHARS.toLocaleString('en-US') + ' characters are shown; review the original file for omitted content.')
  return { text: result.text, format, charCount: result.text.length, truncated: result.truncated, warnings }
}
