const CFB_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
const FREE = 0xffffffff
const EOC = 0xfffffffe
const FATSECT = 0xfffffffd
const DIFSECT = 0xfffffffc
const MAXREGSECT = 0xfffffffa
const MAX_FILE_BYTES = 10 * 1024 * 1024
const MAX_DIRECTORY_ENTRIES = 10_000
const MAX_BIFF_RECORDS = 100_000
const MAX_BIFF_RECORD_BYTES = 8_224
const MAX_SHEETS = 16
const MAX_SST_STRINGS = 100_000
const MAX_SST_STRING_CHARS = 32_767
const MAX_SST_RICH_RUNS = 8_192
const MAX_SST_EXT_BYTES = 1024 * 1024
const MAX_WORKSHEET_ROWS = 5_001
const MAX_WORKSHEET_COLUMNS = 256
const MAX_WORKSHEET_CELLS = 100_000

function fail(message) { throw new Error('Invalid legacy Excel workbook: ' + message) }
function bytesOf(input) {
  if (input instanceof Uint8Array) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  if (input instanceof ArrayBuffer) return new Uint8Array(input)
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  throw new TypeError('A binary workbook byte array is required.')
}
function viewOf(bytes) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) }
function u16(view, offset) { if (offset < 0 || offset + 2 > view.byteLength) fail('truncated 16-bit field'); return view.getUint16(offset, true) }
function u32(view, offset) { if (offset < 0 || offset + 4 > view.byteLength) fail('truncated 32-bit field'); return view.getUint32(offset, true) }
function u64(view, offset) {
  const low = u32(view, offset)
  const high = u32(view, offset + 4)
  const value = high * 0x100000000 + low
  if (!Number.isSafeInteger(value)) fail('stream size is outside the safe integer range')
  return value
}
function isSectorId(value, physicalCount) { return Number.isInteger(value) && value >= 0 && value < physicalCount }
function readSector(bytes, sectorSize, sectorId) {
  const offset = (sectorId + 1) * sectorSize
  if (!Number.isSafeInteger(offset) || offset < sectorSize || offset + sectorSize > bytes.length) fail('sector points outside the uploaded file')
  return bytes.subarray(offset, offset + sectorSize)
}
function walkChain(table, start, physicalCount, label, expectedCount, forbidden = new Set()) {
  if (expectedCount === 0) {
    if (start !== EOC && start !== FREE) fail(label + ' has a start sector but declares no sectors')
    return []
  }
  if (!isSectorId(start, physicalCount)) fail(label + ' start sector is invalid')
  const chain = []
  const visited = new Set()
  let current = start
  while (true) {
    if (!isSectorId(current, physicalCount)) fail(label + ' references an out-of-range sector')
    if (visited.has(current)) fail(label + ' contains a cyclic sector chain')
    if (forbidden.has(current)) fail(label + ' overlaps another allocated CFB structure')
    visited.add(current)
    chain.push(current)
    if (chain.length > physicalCount || (expectedCount != null && chain.length > expectedCount)) fail(label + ' exceeds its declared sector bound')
    const next = table[current]
    if (next === EOC) break
    if (next === FREE || next === FATSECT || next === DIFSECT || next >= MAXREGSECT) fail(label + ' terminates with an invalid FAT marker')
    current = next
  }
  if (expectedCount != null && chain.length !== expectedCount) fail(label + ' sector count does not match its declared size')
  return chain
}
function readChainBytes(bytes, sectorSize, chain, size) {
  const result = new Uint8Array(size)
  let cursor = 0
  for (const sectorId of chain) {
    if (cursor >= size) break
    const sector = readSector(bytes, sectorSize, sectorId)
    const length = Math.min(sector.length, size - cursor)
    result.set(sector.subarray(0, length), cursor)
    cursor += length
  }
  if (cursor !== size) fail('stream chain is shorter than its declared size')
  return result
}
function createSstCursor(stream, continuationRecords) {
  const chunks = continuationRecords.map((record) => stream.subarray(record.offset + 4, record.offset + 4 + record.length))
  if (chunks.some((chunk) => chunk.length === 0)) fail('SST contains an empty continuation record')
  let chunkIndex = 0
  let offset = 0
  function readByte() {
    while (chunkIndex < chunks.length && offset >= chunks[chunkIndex].length) {
      chunkIndex += 1
      offset = 0
    }
    if (chunkIndex >= chunks.length) fail('SST string data is truncated')
    return chunks[chunkIndex][offset++]
  }
  function readRaw(count) {
    if (!Number.isSafeInteger(count) || count < 0 || count > MAX_FILE_BYTES) fail('SST auxiliary data exceeds the safety limit')
    for (let i = 0; i < count; i += 1) readByte()
  }
  function readU16() { return readByte() | (readByte() << 8) }
  function readU32() { return (readByte() + readByte() * 0x100 + readByte() * 0x10000 + readByte() * 0x1000000) >>> 0 }
  function readCharacters(count, wide) {
    const units = []
    let remaining = count
    while (remaining > 0) {
      if (chunkIndex >= chunks.length) fail('SST character data is truncated')
      if (offset === chunks[chunkIndex].length) {
        chunkIndex += 1
        offset = 0
        if (chunkIndex >= chunks.length || chunks[chunkIndex].length === 0) fail('SST character continuation is missing')
        const option = readByte()
        if ((option & 0xfe) !== 0) fail('SST continuation character flags are invalid')
        wide = (option & 1) !== 0
        if (offset === chunks[chunkIndex].length) fail('SST character continuation contains no characters')
        continue
      }
      const available = chunks[chunkIndex].length - offset
      const width = wide ? 2 : 1
      const fit = Math.floor(available / width)
      if (fit === 0) fail('SST UTF-16 character is split across a continuation boundary')
      const take = Math.min(remaining, fit)
      for (let i = 0; i < take; i += 1) {
        if (wide) {
          units.push(chunks[chunkIndex][offset] | (chunks[chunkIndex][offset + 1] << 8))
          offset += 2
        } else {
          units.push(chunks[chunkIndex][offset++])
        }
      }
      remaining -= take
      if (remaining > 0 && offset !== chunks[chunkIndex].length) fail('SST character continuation boundary is inconsistent')
    }
    let value = ''
    for (let i = 0; i < units.length; i += 4096) value += String.fromCharCode(...units.slice(i, i + 4096))
    return value
  }
  function assertEnd() {
    while (chunkIndex < chunks.length && offset === chunks[chunkIndex].length) {
      chunkIndex += 1
      offset = 0
    }
    if (chunkIndex !== chunks.length) fail('SST contains trailing or unparsed continuation data')
  }
  return { readByte, readRaw, readU16, readU32, readCharacters, assertEnd }
}
function validateSharedStringTable(stream, records) {
  const sstRecords = records.filter((record) => record.id === 0x00fc)
  const labelRecords = records.filter((record) => record.id === 0x00fd)
  if (sstRecords.length > 1) fail('workbook contains more than one SST record')
  if (sstRecords.length === 0) {
    if (labelRecords.length > 0) fail('LABELSST records exist without a shared string table')
    return []
  }
  const sst = sstRecords[0]
  if (sst.substreamType !== 0x0005 || sst.length < 8) fail('SST must be a complete workbook-globals record')
  const sstIndex = records.indexOf(sst)
  const continuationRecords = [sst]
  let nextIndex = sstIndex + 1
  while (nextIndex < records.length && records[nextIndex].id === 0x003c && records[nextIndex].substreamType === 0x0005) {
    continuationRecords.push(records[nextIndex])
    nextIndex += 1
  }
  const cursor = createSstCursor(stream, continuationRecords)
  const total = cursor.readU32()
  const unique = cursor.readU32()
  if (total > MAX_SST_STRINGS || unique > MAX_SST_STRINGS || unique > total || ((total === 0) !== (unique === 0))) fail('SST string counts are inconsistent or exceed the safety limit')
  const view = viewOf(stream)
  let references = 0
  for (const record of labelRecords) {
    if (record.substreamType !== 0x0010 || record.length !== 10) fail('LABELSST record is outside a worksheet or has an invalid length')
    const index = u32(view, record.offset + 10)
    if (index >= unique) fail('LABELSST references a missing shared string')
    references += 1
    if (references > total || references > MAX_BIFF_RECORDS) fail('LABELSST reference count exceeds the SST declaration')
  }
  const sharedStrings = []
  for (let index = 0; index < unique; index += 1) {
    const characterCount = cursor.readU16()
    const flags = cursor.readByte()
    if ((flags & 0xf2) !== 0 || characterCount > MAX_SST_STRING_CHARS) fail('SST string header is invalid or exceeds the character limit')
    const richRunCount = (flags & 0x08) !== 0 ? cursor.readU16() : 0
    const extendedBytes = (flags & 0x04) !== 0 ? cursor.readU32() : 0
    if (richRunCount > MAX_SST_RICH_RUNS || extendedBytes > MAX_SST_EXT_BYTES) fail('SST rich-text or extension data exceeds the safety limit')
    sharedStrings.push(cursor.readCharacters(characterCount, (flags & 1) !== 0))
    cursor.readRaw(richRunCount * 4)
    cursor.readRaw(extendedBytes)
  }
  cursor.assertEnd()
  return sharedStrings
}
function validateWorksheetBounds(stream, records) {
  const view = viewOf(stream)
  const sheets = new Map()
  const stateFor = (record) => {
    if (!Number.isInteger(record.worksheetIndex) || record.worksheetIndex < 0) fail('worksheet record has no valid worksheet index')
    let state = sheets.get(record.worksheetIndex)
    if (!state) {
      state = { dimension: null, rows: [], rowIndexes: new Set(), cells: [], cellCount: 0 }
      sheets.set(record.worksheetIndex, state)
    }
    return state
  }
  const addCellRange = (state, row, firstColumn, lastColumn, count) => {
    if (row >= MAX_WORKSHEET_ROWS || firstColumn >= MAX_WORKSHEET_COLUMNS || lastColumn >= MAX_WORKSHEET_COLUMNS || firstColumn > lastColumn) fail('worksheet cell coordinate exceeds the row or column safety limit')
    state.cellCount += count
    if (state.cellCount > MAX_WORKSHEET_CELLS) fail('worksheet cell count exceeds the safety limit')
    state.cells.push({ row, firstColumn, lastColumn })
  }
  for (const record of records) {
    if (record.substreamType !== 0x0010) continue
    const state = stateFor(record)
    const offset = record.offset
    if (record.id === 0x0200) {
      if (record.length !== 14 || state.dimension) fail('worksheet DIMENSION record is duplicated or malformed')
      const dimension = {
        firstRow: u32(view, offset + 4),
        lastRow: u32(view, offset + 8),
        firstColumn: u16(view, offset + 12),
        lastColumn: u16(view, offset + 14),
      }
      const reserved = u16(view, offset + 16)
      if (dimension.firstRow > dimension.lastRow || dimension.lastRow > MAX_WORKSHEET_ROWS || dimension.firstColumn > dimension.lastColumn || dimension.lastColumn > MAX_WORKSHEET_COLUMNS || reserved !== 0) fail('worksheet DIMENSION exceeds the row or column safety limit')
      state.dimension = dimension
      continue
    }
    if (record.id === 0x0208) {
      if (record.length !== 16) fail('worksheet ROW record has an invalid length')
      const row = u16(view, offset + 4)
      const firstColumn = u16(view, offset + 6)
      const lastColumn = u16(view, offset + 8)
      if (row >= MAX_WORKSHEET_ROWS || firstColumn >= lastColumn || lastColumn > MAX_WORKSHEET_COLUMNS || state.rowIndexes.has(row)) fail('worksheet ROW range is invalid or duplicated')
      state.rowIndexes.add(row)
      state.rows.push({ row, firstColumn, lastColumn })
      continue
    }
    let row
    let column
    if (record.id === 0x00fd || record.id === 0x0203 || record.id === 0x027e || record.id === 0x0205 || record.id === 0x0201) {
      const expectedLength = record.id === 0x0203 ? 14 : record.id === 0x0205 ? 8 : record.id === 0x0201 ? 6 : 10
      if (record.length !== expectedLength) fail('worksheet cell record has an invalid length')
      row = u16(view, offset + 4)
      column = u16(view, offset + 6)
      addCellRange(state, row, column, column, 1)
      continue
    }
    if (record.id === 0x0006) {
      if (record.length < 22 || record.length !== 22 + u16(view, offset + 24)) fail('worksheet FORMULA record has an invalid token length')
      row = u16(view, offset + 4)
      column = u16(view, offset + 6)
      addCellRange(state, row, column, column, 1)
      continue
    }
    if (record.id === 0x00bd || record.id === 0x00be) {
      const stride = record.id === 0x00bd ? 6 : 2
      if (record.length < 6 + stride || (record.length - 6) % stride !== 0) fail('worksheet MULRK/MULBLANK record has an invalid length')
      row = u16(view, offset + 4)
      const firstColumn = u16(view, offset + 6)
      const count = (record.length - 6) / stride
      const lastColumn = u16(view, offset + 4 + record.length - 2)
      if (lastColumn !== firstColumn + count - 1) fail('worksheet MULRK/MULBLANK column span is inconsistent')
      addCellRange(state, row, firstColumn, lastColumn, count)
    }
  }
  for (const state of sheets.values()) {
    if (!state.dimension) continue
    const dimension = state.dimension
    for (const row of state.rows) {
      if (row.row < dimension.firstRow || row.row >= dimension.lastRow || row.firstColumn < dimension.firstColumn || row.lastColumn > dimension.lastColumn) fail('worksheet ROW range exceeds its DIMENSION')
    }
    for (const cell of state.cells) {
      if (cell.row < dimension.firstRow || cell.row >= dimension.lastRow || cell.firstColumn < dimension.firstColumn || cell.lastColumn >= dimension.lastColumn) fail('worksheet cell lies outside its DIMENSION')
    }
  }
}
function decodeRkValue(view, offset) {
  const raw = u32(view, offset)
  let value
  if (raw & 1) {
    value = raw >>> 2
    if (value & 0x20000000) value -= 0x40000000
  } else {
    const bytes = new Uint8Array(8)
    const data = new DataView(bytes.buffer)
    data.setUint32(4, raw & 0xfffffffc, true)
    value = data.getFloat64(0, true)
  }
  if (raw & 2) value /= 100
  if (!Number.isFinite(value)) fail('worksheet RK cell contains a non-finite value')
  return value
}
function decodeWorksheetRows(stream, records, sharedStrings) {
  const view = viewOf(stream)
  const sheets = new Map()
  const setCell = (record, row, column, value) => {
    if (!Number.isInteger(row) || row < 0 || row >= MAX_WORKSHEET_ROWS || !Number.isInteger(column) || column < 0 || column >= MAX_WORKSHEET_COLUMNS) fail('worksheet cell coordinate exceeds the row or column safety limit')
    let sheet = sheets.get(record.worksheetIndex)
    if (!sheet) { sheet = new Map(); sheets.set(record.worksheetIndex, sheet) }
    let rowCells = sheet.get(row)
    if (!rowCells) { rowCells = { cells: new Map(), maxColumn: -1 }; sheet.set(row, rowCells) }
    if (rowCells.cells.has(column)) fail('worksheet contains duplicate cell coordinates')
    rowCells.cells.set(column, value)
    rowCells.maxColumn = Math.max(rowCells.maxColumn, column)
  }
  for (const record of records) {
    if (record.substreamType !== 0x0010) continue
    const offset = record.offset
    if (record.id === 0x00fd) {
      const row = u16(view, offset + 4)
      const column = u16(view, offset + 6)
      const index = u32(view, offset + 10)
      if (index >= sharedStrings.length) fail('worksheet LABELSST references an unavailable shared string')
      setCell(record, row, column, sharedStrings[index])
    } else if (record.id === 0x0203) {
      const row = u16(view, offset + 4)
      const column = u16(view, offset + 6)
      const value = view.getFloat64(offset + 10, true)
      if (!Number.isFinite(value)) fail('worksheet NUMBER cell contains a non-finite value')
      setCell(record, row, column, value)
    } else if (record.id === 0x027e) {
      const row = u16(view, offset + 4)
      const column = u16(view, offset + 6)
      setCell(record, row, column, decodeRkValue(view, offset + 10))
    } else if (record.id === 0x0205) {
      const row = u16(view, offset + 4)
      const column = u16(view, offset + 6)
      const value = stream[offset + 10]
      const isError = stream[offset + 11]
      if (isError > 1) fail('worksheet BOOLERR error flag is invalid')
      if (isError === 1) fail('worksheet BOOLERR contains an Excel error cell')
      if (value > 1) fail('worksheet BOOLERR boolean value is invalid')
      setCell(record, row, column, value === 1)
    } else if (record.id === 0x0201) {
      const row = u16(view, offset + 4)
      const column = u16(view, offset + 6)
      setCell(record, row, column, '')
    } else if (record.id === 0x00bd) {
      const row = u16(view, offset + 4)
      const column = u16(view, offset + 6)
      const count = (record.length - 6) / 6
      for (let i = 0; i < count; i += 1) {
        const itemOffset = offset + 8 + i * 6
        setCell(record, row, column + i, decodeRkValue(view, itemOffset + 2))
      }
    } else if (record.id === 0x00be) {
      const row = u16(view, offset + 4)
      const column = u16(view, offset + 6)
      const count = (record.length - 6) / 2
      for (let i = 0; i < count; i += 1) setCell(record, row, column + i, '')
    } else if ([0x0006, 0x0204, 0x00d6].includes(record.id)) {
      fail('worksheet contains an unsupported formula or inline-string cell record')
    }
  }
  return [...sheets.entries()].sort((a, b) => a[0] - b[0]).map(([worksheetIndex, rowMap]) => {
    const rowIndexes = [...rowMap.keys()].sort((a, b) => a - b)
    const rows = rowIndexes.map((row) => {
      const rowCells = rowMap.get(row)
      return Array.from({ length: rowCells.maxColumn + 1 }, (_, column) => rowCells.cells.has(column) ? rowCells.cells.get(column) : '')
    })
    return { worksheetIndex, rowIndexes, rows }
  })
}
function parseBiff8Stream(stream, options = {}) {
  const view = viewOf(stream)
  const records = []
  const sheetOffsets = new Set()
  const boundSheets = []
  let offset = 0
  let openSubstream = false
  let globalSubstream = false
  let worksheetCount = 0
  let activeSubstreamType = null
  let activeWorksheetIndex = null
  while (offset < stream.length) {
    if (records.length >= MAX_BIFF_RECORDS) fail('BIFF record count exceeds the safety limit')
    if (offset + 4 > stream.length) fail('truncated BIFF record header')
    const id = u16(view, offset)
    const length = u16(view, offset + 2)
    const end = offset + 4 + length
    let recordSubstreamType = activeSubstreamType
    let recordWorksheetIndex = activeWorksheetIndex
    if (length > MAX_BIFF_RECORD_BYTES || end > stream.length) fail('BIFF record length exceeds the available Workbook stream')
    // BIFF FILEPASS means following workbook content is encrypted; never interpret ciphertext as candidate cells.
    if (id === 0x002f) fail('encrypted BIFF8 workbooks are not supported')
    if (records.length === 0 && id !== 0x0809) fail('Workbook stream must begin with a BIFF8 BOF record')
    if (id === 0x0809) {
      if (openSubstream || length !== 16 || u16(view, offset + 4) !== 0x0600) fail('BIFF8 BOF record is malformed or nested')
      const type = u16(view, offset + 6)
      if (records.length === 0 && (offset !== 0 || type !== 0x0005)) fail('Workbook stream must begin with workbook globals')
      if (records.length > 0) {
        if (type !== 0x0010) fail('only worksheet substreams are accepted for candidate import')
        if (options.singleWorksheetOnly === true && worksheetCount >= 1) fail('candidate row decoding requires exactly one worksheet')
        worksheetCount += 1
        activeWorksheetIndex = worksheetCount - 1
        recordWorksheetIndex = activeWorksheetIndex
        sheetOffsets.add(offset)
      }
      openSubstream = true
      globalSubstream = type === 0x0005
      activeSubstreamType = type
      recordSubstreamType = type
    } else if (id === 0x000a) {
      if (length !== 0 || !openSubstream) fail('BIFF EOF is malformed or unbalanced')
      recordSubstreamType = activeSubstreamType
      recordWorksheetIndex = activeWorksheetIndex
      openSubstream = false
      globalSubstream = false
      activeSubstreamType = null
      activeWorksheetIndex = null
    } else if (id === 0x0085) {
      if (!openSubstream || !globalSubstream || length < 8) fail('BIFF BOUNDSHEET record is malformed')
      const sheetOffset = u32(view, offset + 4)
      const sheetState = stream[offset + 8]
      const sheetType = stream[offset + 9]
      const nameLength = stream[offset + 10]
      const flags = stream[offset + 11]
      const nameBytes = nameLength * ((flags & 1) ? 2 : 1)
      // Candidate imports must never silently select hidden worksheet data.
      // BIFF8 worksheet names are 1-31 characters and only grbit bit 0 is defined.
      if (sheetState !== 0 || sheetType !== 0 || nameLength === 0 || nameLength > 31 || (flags & 0xfe) !== 0 || 8 + nameBytes !== length) fail('BIFF BOUNDSHEET metadata is invalid or the worksheet is hidden')
      if (boundSheets.some((item) => item.offset === sheetOffset)) fail('BIFF BOUNDSHEET offsets are duplicated')
      boundSheets.push({ offset: sheetOffset })
      if (boundSheets.length > MAX_SHEETS) fail('workbook contains too many worksheets')
    } else if (id !== 0x0809 && id !== 0x000a && !openSubstream) {
      fail('BIFF record appears outside a BOF/EOF substream')
    }
    records.push({ id, offset, length, substreamType: recordSubstreamType, worksheetIndex: recordWorksheetIndex })
    offset = end
  }
  if (offset !== stream.length || openSubstream || worksheetCount < 1 || worksheetCount > MAX_SHEETS) fail('BIFF substreams are incomplete or unbalanced')
  if (boundSheets.length !== worksheetCount || boundSheets.some((sheet) => !sheetOffsets.has(sheet.offset))) fail('BIFF worksheet offsets do not match worksheet BOF records')
  const sharedStrings = validateSharedStringTable(stream, records)
  validateWorksheetBounds(stream, records)
  return { recordCount: records.length, sheetCount: worksheetCount, sharedStrings, records }
}

/** Strict bounded CFB/BIFF8 preflight; worksheet cell rows are decoded only when explicitly requested. */
export function preflightBiff8Workbook(input, options = {}) {
  const bytes = bytesOf(input)
  const maxFileBytes = Math.min(Number(options?.maxFileBytes) || MAX_FILE_BYTES, MAX_FILE_BYTES)
  if (bytes.length < 512 || bytes.length > maxFileBytes) fail('file size is outside the allowed 512-byte to 10-MiB range')
  for (let i = 0; i < CFB_SIGNATURE.length; i += 1) if (bytes[i] !== CFB_SIGNATURE[i]) fail('Compound File Binary signature is invalid')
  const header = viewOf(bytes)
  const minorVersion = u16(header, 24)
  const majorVersion = u16(header, 26)
  const sectorShift = u16(header, 30)
  const miniSectorShift = u16(header, 32)
  if (minorVersion !== 0x003b && minorVersion !== 0x003e) fail('CFB minor version is unsupported')
  if (u16(header, 28) !== 0xfffe || !((majorVersion === 3 && sectorShift === 9) || (majorVersion === 4 && sectorShift === 12)) || miniSectorShift !== 6) fail('CFB byte order or sector geometry is unsupported')
  for (let i = 34; i < 40; i += 1) if (bytes[i] !== 0) fail('CFB reserved header bytes must be zero')
  const sectorSize = 2 ** sectorShift
  if (bytes.length % sectorSize !== 0) fail('CFB file ends with a partial sector')
  const physicalCount = bytes.length / sectorSize - 1
  if (physicalCount < 4 || physicalCount > Math.floor(maxFileBytes / sectorSize)) fail('CFB physical sector count is outside the safety limit')
  const numDirectorySectors = u32(header, 40)
  const numFatSectors = u32(header, 44)
  const firstDirectorySector = u32(header, 48)
  const miniStreamCutoff = u32(header, 56)
  const firstMiniFatSector = u32(header, 60)
  const numMiniFatSectors = u32(header, 64)
  const firstDifatSector = u32(header, 68)
  const numDifatSectors = u32(header, 72)
  if ((majorVersion === 3 && numDirectorySectors !== 0) || numFatSectors === 0 || numFatSectors > physicalCount || miniStreamCutoff !== 4096 || numMiniFatSectors > physicalCount || numDifatSectors > physicalCount) fail('CFB allocation counts or mini-stream cutoff are invalid')

  const fatSectorIds = []
  const headerDifat = new Set()
  let headerDifatEnded = false
  for (let i = 0; i < 109; i += 1) {
    const id = u32(header, 76 + i * 4)
    if (id === FREE) {
      headerDifatEnded = true
      continue
    }
    if (headerDifatEnded) fail('CFB header DIFAT contains a FAT sector after an unused slot')
    if (!isSectorId(id, physicalCount) || headerDifat.has(id)) fail('CFB header DIFAT contains an invalid or duplicate FAT sector')
    headerDifat.add(id)
    fatSectorIds.push(id)
  }
  if (fatSectorIds.length > numFatSectors) fail('CFB header DIFAT contains more FAT sectors than declared')
  const entriesPerSector = sectorSize / 4
  const requiredDifatSectors = Math.ceil(Math.max(0, numFatSectors - 109) / (entriesPerSector - 1))
  if (numDifatSectors !== requiredDifatSectors) fail('CFB DIFAT sector count is inconsistent with its FAT sector count')
  const difatSectorIds = []
  const difatSeen = new Set()
  let difatCurrent = firstDifatSector
  if (numDifatSectors === 0 && difatCurrent !== EOC && difatCurrent !== FREE) fail('CFB declares a DIFAT start without DIFAT sectors')
  for (let i = 0; i < numDifatSectors; i += 1) {
    if (!isSectorId(difatCurrent, physicalCount) || difatSeen.has(difatCurrent) || headerDifat.has(difatCurrent)) fail('CFB DIFAT chain is cyclic, overlapping or out of range')
    difatSeen.add(difatCurrent)
    difatSectorIds.push(difatCurrent)
    const sector = viewOf(readSector(bytes, sectorSize, difatCurrent))
    const difatEntriesPerSector = sectorSize / 4
    let difatEntriesEnded = false
    for (let j = 0; j < difatEntriesPerSector - 1; j += 1) {
      const id = u32(sector, j * 4)
      if (id === FREE) {
        difatEntriesEnded = true
        continue
      }
      if (difatEntriesEnded) fail('CFB DIFAT sector contains a FAT sector after an unused slot')
      if (!isSectorId(id, physicalCount)) fail('CFB DIFAT references an invalid FAT sector')
      fatSectorIds.push(id)
    }
    difatCurrent = u32(sector, (difatEntriesPerSector - 1) * 4)
  }
  if (numDifatSectors > 0 && difatCurrent !== EOC) fail('CFB DIFAT chain length does not match its header count')
  if (fatSectorIds.length !== numFatSectors || new Set(fatSectorIds).size !== fatSectorIds.length || fatSectorIds.some((id) => difatSeen.has(id))) fail('CFB FAT sector directory is incomplete or overlapping')

  const fat = new Uint32Array(numFatSectors * entriesPerSector)
  if (fat.length < physicalCount) fail('CFB FAT does not cover every physical sector')
  let fatCursor = 0
  for (const id of fatSectorIds) {
    const sector = viewOf(readSector(bytes, sectorSize, id))
    for (let i = 0; i < entriesPerSector; i += 1) fat[fatCursor++] = u32(sector, i * 4)
  }
  for (const id of fatSectorIds) if (fat[id] !== FATSECT) fail('CFB FAT sector is not marked FATSECT')
  for (const id of difatSectorIds) if (fat[id] !== DIFSECT) fail('CFB DIFAT sector is not marked DIFSECT')
  const declaredFatSectors = new Set(fatSectorIds)
  const declaredDifatSectors = new Set(difatSectorIds)
  for (let i = 0; i < physicalCount; i += 1) {
    const value = fat[i]
    if (value !== FREE && value !== EOC && value !== FATSECT && value !== DIFSECT && value >= MAXREGSECT) fail('CFB FAT contains an unknown reserved marker')
    if (value < MAXREGSECT && value >= physicalCount) fail('CFB FAT contains an out-of-range sector pointer')
    if (value === FATSECT && !declaredFatSectors.has(i)) fail('CFB FAT marks an undeclared FAT sector')
    if (value === DIFSECT && !declaredDifatSectors.has(i)) fail('CFB FAT marks an undeclared DIFAT sector')
  }

  const claimed = new Set([...declaredFatSectors, ...declaredDifatSectors])
  const directoryChain = walkChain(fat, firstDirectorySector, physicalCount, 'directory stream', majorVersion === 4 ? numDirectorySectors : null, claimed)
  for (const id of directoryChain) claimed.add(id)
  const directoryBytes = readChainBytes(bytes, sectorSize, directoryChain, directoryChain.length * sectorSize)
  if (directoryBytes.length % 128 !== 0 || directoryBytes.length / 128 > MAX_DIRECTORY_ENTRIES) fail('CFB directory entry count is invalid or excessive')
  const directoryView = viewOf(directoryBytes)
  const entryCount = directoryBytes.length / 128
  const entries = []
  for (let i = 0; i < entryCount; i += 1) {
    const offset = i * 128
    const type = directoryBytes[offset + 66]
    if (type === 0) { entries.push(null); continue }
    if (![1, 2, 5].includes(type)) fail('CFB directory contains an unsupported entry type')
    const nameLength = u16(directoryView, offset + 64)
    // CFB nameLength is measured from the start of the directory entry; offset + 64 stores only the length field.
    if (nameLength < 2 || nameLength > 64 || nameLength % 2 !== 0 || u16(directoryView, offset + nameLength - 2) !== 0) fail('CFB directory entry name is malformed')
    let name = ''
    for (let j = 0; j < nameLength - 2; j += 2) name += String.fromCharCode(u16(directoryView, offset + j))
    const left = u32(directoryView, offset + 68)
    const right = u32(directoryView, offset + 72)
    const child = u32(directoryView, offset + 76)
    const start = u32(directoryView, offset + 116)
    const size = u64(directoryView, offset + 120)
    if (directoryBytes[offset + 67] > 1 || (type === 2 && child !== FREE) || (type === 1 && (size !== 0 || (start !== EOC && start !== FREE))) || size > maxFileBytes || (majorVersion === 3 && u32(directoryView, offset + 124) !== 0)) fail('CFB directory entry metadata is invalid')
    for (const pointer of [left, right, child]) if (pointer !== FREE && (pointer >= entryCount || pointer === i)) fail('CFB directory graph contains an invalid reference')
    entries.push({ index: i, type, name, left, right, child, start, size })
  }
  if (!entries[0] || entries[0].type !== 5 || entries[0].left !== FREE || entries[0].right !== FREE || entries.filter((entry) => entry?.type === 5).length !== 1) fail('CFB root directory entry is missing or malformed')
  const visited = new Set()
  const stack = entries[0].child === FREE ? [] : [entries[0].child]
  while (stack.length) {
    const id = stack.pop()
    if (id === FREE) continue
    if (id === 0 || id >= entryCount || !entries[id] || visited.has(id)) fail('CFB directory tree contains a cycle, duplicate or invalid node')
    visited.add(id)
    const entry = entries[id]
    if (entry.left !== FREE) stack.push(entry.left)
    if (entry.right !== FREE) stack.push(entry.right)
    if (entry.type === 1 && entry.child !== FREE) stack.push(entry.child)
  }
  for (let i = 1; i < entries.length; i += 1) if (entries[i] && !visited.has(i)) fail('CFB directory contains an unreachable live entry')

  const root = entries[0]
  const rootSectorCount = root.size === 0 ? 0 : Math.ceil(root.size / sectorSize)
  const rootChain = walkChain(fat, root.start, physicalCount, 'root mini stream', rootSectorCount, claimed)
  for (const id of rootChain) claimed.add(id)
  const rootMiniStream = root.size ? readChainBytes(bytes, sectorSize, rootChain, root.size) : new Uint8Array(0)
  const miniFatChain = walkChain(fat, firstMiniFatSector, physicalCount, 'MiniFAT stream', numMiniFatSectors, claimed)
  for (const id of miniFatChain) claimed.add(id)
  const miniFatBytes = miniFatChain.length ? readChainBytes(bytes, sectorSize, miniFatChain, miniFatChain.length * sectorSize) : new Uint8Array(0)
  const miniFatView = viewOf(miniFatBytes)
  const miniFat = new Uint32Array(miniFatBytes.length / 4)
  for (let i = 0; i < miniFat.length; i += 1) miniFat[i] = u32(miniFatView, i * 4)
  const rootMiniSectorCount = Math.ceil(root.size / 64)
  const usedMiniSectors = new Set()
  let workbookStream = null
  let workbookCount = 0
  for (const entry of entries) {
    if (!entry || entry.type !== 2) continue
    const isWorkbookStream = /^(workbook|book)$/i.test(entry.name)
    if (isWorkbookStream) {
      // Count both BIFF stream aliases before skipping empty streams; an empty duplicate must not hide ambiguity.
      workbookCount += 1
      if (workbookCount > 1) fail('CFB contains duplicate Workbook streams')
      if (entry.size === 0) fail('CFB Workbook stream is empty')
    }
    if (entry.size === 0) {
      if (entry.start !== EOC && entry.start !== FREE) fail('empty CFB stream has an allocated start sector')
      continue
    }
    let streamBytes
    if (entry.size >= miniStreamCutoff) {
      const count = Math.ceil(entry.size / sectorSize)
      const chain = walkChain(fat, entry.start, physicalCount, 'stream ' + entry.name, count, claimed)
      for (const id of chain) claimed.add(id)
      streamBytes = readChainBytes(bytes, sectorSize, chain, entry.size)
    } else {
      if (!miniFat.length || rootMiniSectorCount === 0) fail('small CFB stream has no MiniFAT or root mini stream')
      const count = Math.ceil(entry.size / 64)
      const chain = []
      const localSeen = new Set()
      let current = entry.start
      while (chain.length < count) {
        if (!Number.isInteger(current) || current < 0 || current >= rootMiniSectorCount || current >= miniFat.length || localSeen.has(current) || usedMiniSectors.has(current)) fail('stream ' + entry.name + ' has a cyclic, overlapping or out-of-range mini-sector chain')
        localSeen.add(current); usedMiniSectors.add(current); chain.push(current)
        const next = miniFat[current]
        if (chain.length < count) {
          if (next >= rootMiniSectorCount || next >= miniFat.length) fail('stream ' + entry.name + ' mini-sector chain is truncated')
          current = next
        } else if (next !== EOC) fail('stream ' + entry.name + ' mini-sector chain exceeds its declared size')
      }
      streamBytes = new Uint8Array(entry.size)
      let cursor = 0
      for (const miniSector of chain) {
        const start = miniSector * 64
        const length = Math.min(64, entry.size - cursor)
        if (start + length > rootMiniStream.length) fail('stream ' + entry.name + ' exceeds the root mini stream')
        streamBytes.set(rootMiniStream.subarray(start, start + length), cursor)
        cursor += length
      }
    }
    if (isWorkbookStream) workbookStream = streamBytes
  }
  if (workbookCount !== 1 || !workbookStream) fail('CFB must contain exactly one non-empty Workbook stream')
  const biff = parseBiff8Stream(workbookStream, { singleWorksheetOnly: options?.includeRows === true })
  const result = { format: 'BIFF8', byteLength: bytes.length, workbookByteLength: workbookStream.length, recordCount: biff.recordCount, sheetCount: biff.sheetCount }
  if (options?.includeSharedStrings === true) result.sharedStrings = biff.sharedStrings
  if (options?.includeRows === true) {
    // Candidate Intake accepts one worksheet. Reject extra sheets before decoding/materializing rows.
    if (biff.sheetCount !== 1) fail('candidate row decoding requires exactly one worksheet')
    result.worksheets = decodeWorksheetRows(workbookStream, biff.records, biff.sharedStrings)
  }
  return Object.freeze(result)
}
