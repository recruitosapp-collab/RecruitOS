import test from 'node:test'
import assert from 'node:assert/strict'
import { extractCvFileText } from '../src/aiDocumentExtraction.js'

const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const encoder = new TextEncoder()

function crc32(bytes) {
  let value = 0xffffffff
  for (const byte of bytes) {
    value ^= byte
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1
  }
  return (value ^ 0xffffffff) >>> 0
}

function storedZip(entries, overrides = {}) {
  const localParts = []
  const centralParts = []
  let localOffset = 0
  for (const entry of entries) {
    const name = encoder.encode(entry.name)
    const data = entry.data ? Buffer.from(entry.data) : encoder.encode(entry.content)
    const uncompressed = entry.uncompressedContent ? encoder.encode(entry.uncompressedContent) : data
    const checksum = crc32(uncompressed)
    const flags = entry.flags ?? 0
    const method = entry.method ?? 0
    const compressedSize = entry.compressedSize ?? data.length
    const uncompressedSize = entry.uncompressedSize ?? uncompressed.length

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(flags, 6)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(compressedSize, 18)
    local.writeUInt32LE(uncompressedSize, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    localParts.push(local, Buffer.from(name), Buffer.from(data))

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(flags, 8)
    central.writeUInt16LE(method, 10)
    central.writeUInt32LE(checksum, 16)
    central.writeUInt32LE(compressedSize, 20)
    central.writeUInt32LE(uncompressedSize, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt32LE(localOffset, 42)
    centralParts.push(central, Buffer.from(name))
    localOffset += local.length + name.length + data.length
  }

  const localData = Buffer.concat(localParts)
  const centralData = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(overrides.entriesOnDisk ?? entries.length, 8)
  eocd.writeUInt16LE(overrides.entryCount ?? entries.length, 10)
  eocd.writeUInt32LE(centralData.length, 12)
  eocd.writeUInt32LE(localData.length, 16)
  eocd.writeUInt16LE(0, 20)
  return Buffer.concat([localData, centralData, eocd])
}

function fileFromBuffer(name, buffer, type = '') {
  return {
    name,
    type,
    size: buffer.length,
    async arrayBuffer() { return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) },
    async text() { return buffer.toString('utf8') },
  }
}

function fakeDomParser() {
  return class FakeDOMParser {
    parseFromString(xmlText) {
      const paragraphs = [...xmlText.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)].map((match) => {
        const body = match[1]
        return {
          getElementsByTagNameNS(namespace, localName) {
            if (namespace !== WORD_NS || localName !== 't') return []
            return [...body.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((item) => ({
              textContent: item[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'"),
            }))
          },
        }
      })
      return {
        querySelector() { return null },
        getElementsByTagName() { return [] },
        getElementsByTagNameNS(namespace, localName) {
          return namespace === WORD_NS && localName === 'p' ? paragraphs : []
        },
      }
    }
  }
}

const parserOptions = { DOMParserImpl: fakeDomParser() }
const documentXml = '<w:document xmlns:w="' + WORD_NS + '"><w:body><w:p><w:r><w:t>Rajesh &amp; RecruitOS</w:t></w:r></w:p><w:p><w:r><w:t>Senior Engineer</w:t></w:r></w:p></w:body></w:document>'

test('extracts UTF-8 TXT content and normalizes line endings', async () => {
  const file = fileFromBuffer('resume.txt', Buffer.from('  Riya\r\nSoftware Engineer  '))
  assert.equal(await extractCvFileText(file), 'Riya\nSoftware Engineer')
})

test('extracts RTF text and rejects a file without an RTF signature', async () => {
  const valid = fileFromBuffer('resume.rtf', Buffer.from('{\\rtf1\\ansi Riya\\par Engineer}'))
  assert.equal(await extractCvFileText(valid), 'Riya\n Engineer')
  const invalid = fileFromBuffer('fake.rtf', Buffer.from('plain text'))
  await assert.rejects(extractCvFileText(invalid), /valid RTF header/)
})

test('extracts DOCX paragraphs after ZIP directory and checksum validation', async () => {
  const archive = storedZip([{ name: 'word/document.xml', content: documentXml }])
  const file = fileFromBuffer('resume.docx', archive)
  assert.equal(await extractCvFileText(file, parserOptions), 'Rajesh & RecruitOS\nSenior Engineer')
})

test('rejects a DOCX archive with an excessive entry count before parsing it', async () => {
  const archive = storedZip([{ name: 'word/document.xml', content: documentXml }], { entryCount: 4097, entriesOnDisk: 4097 })
  await assert.rejects(extractCvFileText(fileFromBuffer('resume.docx', archive), parserOptions), /unsafe number of ZIP entries/)
})

test('rejects DOCX expansion beyond the declared XML safety limit', async () => {
  const archive = storedZip([{ name: 'word/document.xml', content: documentXml, uncompressedSize: 20 * 1024 * 1024 + 1 }])
  await assert.rejects(extractCvFileText(fileFromBuffer('resume.docx', archive), parserOptions), /20 MB safety limit/)
})


test('extracts deflated DOCX text through a bounded streaming decompressor', async () => {
  const compressed = Buffer.from('compressed-payload')
  const archive = storedZip([{ name: 'word/document.xml', content: '', data: compressed, uncompressedContent: documentXml, method: 8 }])
  const decompressor = class {
    constructor(format) {
      assert.equal(format, 'deflate-raw')
      return new TransformStream({ transform(_chunk, controller) { controller.enqueue(encoder.encode(documentXml)) } })
    }
  }
  assert.equal(await extractCvFileText(fileFromBuffer('resume.docx', archive), { ...parserOptions, DecompressionStreamImpl: decompressor }), 'Rajesh & RecruitOS\\nSenior Engineer')
})

test('stops DOCX decompression when output exceeds the declared size', async () => {
  const compressed = Buffer.from('xx')
  const archive = storedZip([{ name: 'word/document.xml', content: '', data: compressed, uncompressedContent: documentXml, method: 8, uncompressedSize: encoder.encode(documentXml).length - 1 }])
  const decompressor = class {
    constructor() {
      return new TransformStream({ transform(_chunk, controller) { controller.enqueue(encoder.encode(documentXml)) } })
    }
  }
  await assert.rejects(extractCvFileText(fileFromBuffer('resume.docx', archive), { ...parserOptions, DecompressionStreamImpl: decompressor }), /declared safe size/)
})

test('rejects extreme DOCX compression ratios before decompression', async () => {
  const archive = storedZip([{ name: 'word/document.xml', content: 'x', compressedSize: 1, uncompressedSize: 1000 }])
  await assert.rejects(extractCvFileText(fileFromBuffer('resume.docx', archive), parserOptions), /compression ratio exceeds/)
})

test('rejects encrypted DOCX document entries', async () => {
  const archive = storedZip([{ name: 'word/document.xml', content: documentXml, flags: 1 }])
  await assert.rejects(extractCvFileText(fileFromBuffer('resume.docx', archive), parserOptions), /Encrypted DOCX/)
})

test('rejects a corrupted DOCX document checksum', async () => {
  const archive = storedZip([{ name: 'word/document.xml', content: documentXml }])
  const corrupted = Buffer.from(archive)
  corrupted[30 + Buffer.byteLength('word/document.xml')] ^= 0x01
  await assert.rejects(extractCvFileText(fileFromBuffer('resume.docx', corrupted), parserOptions), /checksum validation failed/)
})

test('rejects XML document type and entity declarations', async () => {
  const archive = storedZip([{ name: 'word/document.xml', content: '<!DOCTYPE w:document [<!ENTITY x "unsafe">]><w:document xmlns:w="' + WORD_NS + '"><w:body><w:p><w:r><w:t>&x;</w:t></w:r></w:p></w:body></w:document>' }])
  await assert.rejects(extractCvFileText(fileFromBuffer('resume.docx', archive), parserOptions), /XML declarations are not supported/)
})

test('rejects oversized files and unsupported PDF files explicitly', async () => {
  const oversized = { name: 'resume.txt', size: 15 * 1024 * 1024 + 1 }
  await assert.rejects(extractCvFileText(oversized), /15 MB or less/)
  const pdf = fileFromBuffer('resume.pdf', Buffer.from('%PDF-1.7'))
  await assert.rejects(extractCvFileText(pdf), /PDF and legacy DOC files must be converted/)
})
