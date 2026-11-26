const MAX_FILE_BYTES = 15 * 1024 * 1024
const MAX_ZIP_ENTRIES = 4096
const MAX_DOCX_XML_BYTES = 20 * 1024 * 1024
const MAX_DOCX_COMPRESSION_RATIO = 200
const MAX_EXTRACTED_TEXT_CHARS = 200_000
const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index++) {
    let value = index
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1
    table[index] = value >>> 0
  }
  return table
})()

function crc32(bytes) {
  let value = 0xffffffff
  for (const byte of bytes) value = crcTable[(value ^ byte) & 0xff] ^ (value >>> 8)
  return (value ^ 0xffffffff) >>> 0
}

function readUtf8(bytes, message) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new Error(message)
  }
}

function normalizeExtractedText(text, label) {
  const normalized = String(text || '').replace(/\r\n?/g, '\n').trim()
  if (!normalized) throw new Error('No readable text was found in this ' + label + '.')
  if (normalized.length > MAX_EXTRACTED_TEXT_CHARS) throw new Error('Extracted CV text is too large. Reduce the document to 200,000 characters or less.')
  if (normalized.includes('\u0000')) throw new Error('The selected file contains binary data, not readable text.')
  return normalized
}

function decodeRtf(raw) {
  if (!/^\s*\{\\rtf\d/i.test(raw)) throw new Error('The selected RTF file does not have a valid RTF header.')
  const decoded = raw
    .replace(/\\'[0-9a-f]{2}/gi, match => String.fromCharCode(parseInt(match.slice(2), 16)))
    .replace(/\\par[d]?/gi, '\n')
    .replace(/\\tab/gi, ' ')
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/[{}]/g, '')
    .replace(/\\\\/g, '\\')
  return normalizeExtractedText(decoded, 'RTF document')
}

function findEndOfCentralDirectory(bytes, view) {
  const lowerBound = Math.max(0, bytes.byteLength - 65_557)
  for (let offset = bytes.byteLength - 22; offset >= lowerBound; offset--) {
    if (view.getUint32(offset, true) !== 0x06054b50) continue
    const commentLength = view.getUint16(offset + 20, true)
    if (offset + 22 + commentLength === bytes.byteLength) return offset
  }
  throw new Error('This DOCX file has an invalid ZIP directory.')
}

async function inflateRaw(compressed, DecompressionStreamImpl, declaredSize) {
  if (typeof DecompressionStreamImpl !== 'function') {
    throw new Error('This browser cannot decompress this DOCX file. Save it as TXT or RTF instead.')
  }

  let reader
  try {
    reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStreamImpl('deflate-raw')).getReader()
  } catch {
    throw new Error('This browser does not support the DOCX compression format. Save the CV as TXT or RTF instead.')
  }

  const chunks = []
  let total = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_DOCX_XML_BYTES || total > declaredSize) {
        await reader.cancel()
        throw new Error('DOCX document expands beyond its declared safe size.')
      }
      chunks.push(value)
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('declared safe size')) throw error
    throw new Error('Could not safely decompress the DOCX document text.')
  } finally {
    reader.releaseLock()
  }

  if (total !== declaredSize) throw new Error('DOCX document size does not match its ZIP directory.')
  const output = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

async function extractDocxText(file, options = {}) {
  const DOMParserImpl = options.DOMParserImpl || globalThis.DOMParser
  const DecompressionStreamImpl = options.DecompressionStreamImpl || globalThis.DecompressionStream
  if (typeof DOMParserImpl !== 'function') throw new Error('This browser cannot parse DOCX files. Save the CV as TXT or RTF instead.')

  const buffer = await file.arrayBuffer()
  if (buffer.byteLength !== file.size || buffer.byteLength < 22) throw new Error('The DOCX file is incomplete or unreadable.')
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  if (view.getUint32(0, true) !== 0x04034b50) throw new Error('The selected file is not a valid DOCX ZIP archive.')

  const eocd = findEndOfCentralDirectory(bytes, view)
  const diskNumber = view.getUint16(eocd + 4, true)
  const centralDirectoryDisk = view.getUint16(eocd + 6, true)
  const entriesOnDisk = view.getUint16(eocd + 8, true)
  const entryCount = view.getUint16(eocd + 10, true)
  const directorySize = view.getUint32(eocd + 12, true)
  const directoryOffset = view.getUint32(eocd + 16, true)
  const directoryEnd = directoryOffset + directorySize

  if (diskNumber !== 0 || centralDirectoryDisk !== 0 || entriesOnDisk !== entryCount) {
    throw new Error('Multi-disk DOCX archives are not supported.')
  }
  if (entryCount < 1 || entryCount > MAX_ZIP_ENTRIES) throw new Error('DOCX archive contains an unsafe number of ZIP entries.')
  if (directoryOffset > eocd || directoryEnd > eocd || directoryEnd < directoryOffset) {
    throw new Error('DOCX archive has an invalid central directory range.')
  }

  let cursor = directoryOffset
  let documentEntry = null
  for (let index = 0; index < entryCount; index++) {
    if (cursor + 46 > directoryEnd || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('DOCX archive has an invalid directory entry.')
    }

    const flags = view.getUint16(cursor + 8, true)
    const method = view.getUint16(cursor + 10, true)
    const checksum = view.getUint32(cursor + 16, true)
    const compressedSize = view.getUint32(cursor + 20, true)
    const uncompressedSize = view.getUint32(cursor + 24, true)
    const nameLength = view.getUint16(cursor + 28, true)
    const extraLength = view.getUint16(cursor + 30, true)
    const commentLength = view.getUint16(cursor + 32, true)
    const startDisk = view.getUint16(cursor + 34, true)
    const localOffset = view.getUint32(cursor + 42, true)
    const recordEnd = cursor + 46 + nameLength + extraLength + commentLength

    if (recordEnd > directoryEnd) throw new Error('DOCX archive directory entry is truncated.')
    if (startDisk !== 0) throw new Error('Multi-disk DOCX archives are not supported.')
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new Error('ZIP64 DOCX archives are not supported by this browser extractor.')
    }

    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLength)
    const name = readUtf8(nameBytes, 'DOCX archive contains an invalid file name.')
    cursor = recordEnd

    if (name !== 'word/document.xml') continue
    if (documentEntry) throw new Error('DOCX archive contains duplicate document bodies.')
    documentEntry = { flags, method, checksum, compressedSize, uncompressedSize, localOffset, nameBytes }
  }

  if (cursor !== directoryEnd) throw new Error('DOCX archive central directory size is inconsistent.')
  if (!documentEntry) throw new Error('The DOCX archive does not contain a readable document body.')

  const { flags, method, checksum, compressedSize, uncompressedSize, localOffset, nameBytes } = documentEntry
  if (flags & (0x41 | 0x2020)) throw new Error('Encrypted or unsupported DOCX flags are not supported.')
  if (method !== 0 && method !== 8) throw new Error('DOCX uses an unsupported compression method.')
  if (uncompressedSize > MAX_DOCX_XML_BYTES) throw new Error('DOCX document text expands beyond the 20 MB safety limit.')
  if (uncompressedSize > 0 && (compressedSize === 0 || uncompressedSize / compressedSize > MAX_DOCX_COMPRESSION_RATIO)) {
    throw new Error('DOCX compression ratio exceeds the safe extraction limit.')
  }
  if (localOffset + 30 > directoryOffset || view.getUint32(localOffset, true) !== 0x04034b50) {
    throw new Error('DOCX document entry has an invalid local header.')
  }

  const localFlags = view.getUint16(localOffset + 6, true)
  const localMethod = view.getUint16(localOffset + 8, true)
  const localNameLength = view.getUint16(localOffset + 26, true)
  const localExtraLength = view.getUint16(localOffset + 28, true)
  const dataOffset = localOffset + 30 + localNameLength + localExtraLength
  const localNameEnd = localOffset + 30 + localNameLength

  if (localFlags !== flags || localMethod !== method || localNameEnd > directoryOffset) {
    throw new Error('DOCX local and central directory headers do not match.')
  }
  const localName = bytes.subarray(localOffset + 30, localNameEnd)
  if (localName.length !== nameBytes.length || localName.some((byte, index) => byte !== nameBytes[index])) {
    throw new Error('DOCX document entry name does not match its directory.')
  }
  if (dataOffset + compressedSize > directoryOffset) throw new Error('DOCX document entry is truncated.')

  const compressed = bytes.subarray(dataOffset, dataOffset + compressedSize)
  let xmlBytes
  if (method === 0) {
    if (compressedSize !== uncompressedSize) throw new Error('Stored DOCX document size is inconsistent.')
    xmlBytes = compressed
  } else {
    xmlBytes = await inflateRaw(compressed, DecompressionStreamImpl, uncompressedSize)
  }
  if (crc32(xmlBytes) !== checksum) throw new Error('DOCX document checksum validation failed.')

  const xmlText = readUtf8(xmlBytes, 'DOCX document XML is not valid UTF-8.')
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xmlText)) throw new Error('DOCX document XML declarations are not supported.')
  let xml
  try {
    xml = new DOMParserImpl().parseFromString(xmlText, 'application/xml')
  } catch {
    throw new Error('DOCX document XML could not be parsed.')
  }
  if (!xml || xml.querySelector?.('parsererror') || xml.getElementsByTagName?.('parsererror')?.length) {
    throw new Error('DOCX document XML could not be parsed.')
  }

  const paragraphs = Array.from(xml.getElementsByTagNameNS(WORD_NS, 'p'))
  const text = paragraphs.map(paragraph => Array.from(paragraph.getElementsByTagNameNS(WORD_NS, 't'))
    .map(node => node.textContent || '').join('')).join('\n')
  return normalizeExtractedText(text, 'DOCX document')
}

export async function extractCvFileText(file, options = {}) {
  if (!file || !Number.isSafeInteger(file.size) || file.size <= 0) throw new Error('The selected CV file is empty or unreadable.')
  if (file.size > MAX_FILE_BYTES) throw new Error('CV file size must be 15 MB or less.')

  const extension = String(file.name || '').split('.').pop().toLowerCase()
  if (extension === 'txt') {
    const buffer = await file.arrayBuffer()
    if (buffer.byteLength !== file.size) throw new Error('The selected text file is incomplete.')
    const text = readUtf8(new Uint8Array(buffer), 'The selected text file is not valid UTF-8.')
    return normalizeExtractedText(text, 'text file')
  }
  if (extension === 'rtf') {
    const raw = await file.text()
    return decodeRtf(raw)
  }
  if (extension === 'docx') return extractDocxText(file, options)
  throw new Error('Supported CV uploads for text extraction are TXT, RTF and DOCX. PDF and legacy DOC files must be converted or pasted as text.')
}
