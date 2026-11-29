export const DATA_MIGRATION_ENTITY_TYPES = Object.freeze([
  'clients', 'requirements', 'candidates', 'submissions', 'interviews',
  'agreements', 'placements', 'invoices', 'collections',
  'recruiters', 'vendors', 'documents',
]);

const MAX_ROWS = 100_000;
const MAX_ZIP_ENTRIES = 200;
const MAX_XML_BYTES = 25_000_000;
const MAX_COLUMNS = 256;
const MAX_CELLS = 500_000;

function isValidXmlCodePoint(codePoint) {
  return codePoint === 0x9 || codePoint === 0xa || codePoint === 0xd
    || (codePoint >= 0x20 && codePoint <= 0xd7ff)
    || (codePoint >= 0xe000 && codePoint <= 0xfffd)
    || (codePoint >= 0x10000 && codePoint <= 0x10ffff);
}

function assertSupportedXml(xml) {
  const source = String(xml ?? '');
  const withoutDeclaration = source.replace(/^\uFEFF?\s*<\?xml\b[^?]*\?>/i, '');
  if (/<[!?]/.test(withoutDeclaration)) {
    throw new Error('XLSX contains unsupported XML markup (comments, CDATA, DTDs and processing instructions are not accepted).');
  }
  for (const character of source) {
    if (!isValidXmlCodePoint(character.codePointAt(0))) {
      throw new Error('XLSX contains an invalid XML character.');
    }
  }
}

function readXmlAttribute(attributes, name) {
  const pattern = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27)', 'g');
  const matches = [...String(attributes || '').matchAll(pattern)];
  if (matches.length > 1) throw new Error('XLSX contains a duplicate XML attribute.');
  return matches.length ? (matches[0][1] ?? matches[0][2]) : null;
}

function decodeXml(value) {
  const source = String(value ?? '');
  const entityPattern = /&([^;\s<&]+);/g;
  const decoded = source.replace(entityPattern, (match, entity) => {
    if (entity === 'lt') return '<';
    if (entity === 'gt') return '>';
    if (entity === 'quot') return '"';
    if (entity === 'apos') return "'";
    if (entity === 'amp') return '&';
    let number = null;
    if (/^#x[0-9a-f]+$/i.test(entity)) number = Number.parseInt(entity.slice(2), 16);
    else if (/^#[0-9]+$/.test(entity)) number = Number.parseInt(entity.slice(1), 10);
    if (!Number.isSafeInteger(number) || !isValidXmlCodePoint(number)) {
      throw new Error('XLSX contains an invalid XML character reference.');
    }
    return String.fromCodePoint(number);
  });
  if (source.replace(entityPattern, '').includes('&')) {
    throw new Error('XLSX contains an invalid or unsupported XML entity reference.');
  }
  return decoded;
}

function encodeXml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

export function parseCsv(text) {
  if (typeof text !== 'string') throw new Error('CSV input must be UTF-8 text.');
  const source = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let afterQuote = false;
  let totalCells = 0;
  let physicalLine = 1;
  let rowStartLine = 1;

  function appendField() {
    if (row.length >= MAX_COLUMNS) throw new Error('CSV exceeds the 256 column limit.');
    totalCells += 1;
    if (totalCells > MAX_CELLS) throw new Error('CSV exceeds the 500,000 cell limit.');
    row.push(field);
  }

  function finishRow() {
    appendField();
    if (row.some((value) => value !== '')) {
      if (rows.length >= MAX_ROWS + 1) throw new Error('CSV exceeds the 100,000 row limit.');
      rows.push({ values: row, rowNumber: rowStartLine });
    }
    row = [];
    field = '';
    afterQuote = false;
  }

  function finishPhysicalLine() {
    physicalLine += 1;
    rowStartLine = physicalLine;
  }

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') { field += '"'; i += 1; }
        else { quoted = false; afterQuote = true; }
      } else {
        field += char;
        if (char === '\r' || char === '\n') {
          if (char === '\r' && source[i + 1] === '\n') { field += '\n'; i += 1; }
          physicalLine += 1;
        }
      }
      continue;
    }
    if (afterQuote) {
      if (char === ',') { appendField(); field = ''; afterQuote = false; }
      else if (char === '\n' || char === '\r') {
        if (char === '\r' && source[i + 1] === '\n') i += 1;
        finishRow();
        finishPhysicalLine();
      } else {
        throw new Error('CSV contains unexpected characters after a closing quote.');
      }
      continue;
    }
    if (char === '"' && field.length === 0) quoted = true;
    else if (char === '"') throw new Error('CSV quote must begin at the start of a field.');
    else if (char === ',') { appendField(); field = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      finishRow();
      finishPhysicalLine();
    } else field += char;
  }
  if (quoted) throw new Error('CSV contains an unterminated quoted field.');
  if (row.length || field.length || afterQuote) {
    appendField();
    if (row.some((value) => value !== '')) {
      if (rows.length >= MAX_ROWS + 1) throw new Error('CSV exceeds the 100,000 row limit.');
      rows.push({ values: row, rowNumber: rowStartLine });
    }
  }
  if (!rows.length) return { headers: [], records: [] };
  const headerRow = rows.shift();
  const headers = headerRow.values.map((value) => value.trim());
  if (!headers.length || headers.some((value) => !value)) throw new Error('CSV headers must be non-empty.');
  if (new Set(headers.map((value) => value.toLowerCase())).size !== headers.length) throw new Error('CSV headers must be unique.');
  return {
    headers,
    records: rows.map(({ values, rowNumber }) => {
      if (values.length > headers.length) {
        throw new Error('CSV row ' + rowNumber + ' contains more columns than the header row.');
      }
      const record = {};
      headers.forEach((header, column) => { record[header] = values[column] ?? ''; });
      return { rowNumber, record };
    }),
  };
}
function collectTabularHeaders(records, format) {
  const safe = Array.isArray(records) ? records : [];
  if (safe.length > MAX_ROWS) throw new Error(format + ' exceeds the 100,000 row limit.');
  const headers = new Set();
  for (const record of safe) {
    for (const key of Object.keys(record || {})) {
      headers.add(key);
      if (headers.size > MAX_COLUMNS) throw new Error(format + ' exceeds the 256 column limit.');
    }
  }
  if (!headers.has('record_json')) headers.add('record_json');
  const columns = [...headers];
  if (columns.length > MAX_COLUMNS) throw new Error(format + ' exceeds the 256 column limit.');
  const totalCells = (safe.length + 1) * columns.length;
  if (!Number.isSafeInteger(totalCells) || totalCells > MAX_CELLS) {
    throw new Error(format + ' exceeds the 500,000 cell limit.');
  }
  return { safe, headers: columns };
}
function escapeCsvSpreadsheetFormula(value) {
  const text = String(value ?? '');
  // Spreadsheet applications may ignore leading whitespace/control characters
  // before formula markers. Prefix the complete cell with an apostrophe so
  // CSV exports remain inert when opened directly in Excel/LibreOffice.
  const startsWithControl = /^[\\u0000-\\u001f\\u007f]/u.test(text);
  const firstMeaningful = text.replace(/^[\\s\\u0000-\\u001f\\u007f\\ufeff]+/u, '');
  return startsWithControl || /^[=+\\-@＝＋－＠]/u.test(firstMeaningful) ? "'" + text : text;
}

export function serializeCsv(records) {
  const { safe, headers } = collectTabularHeaders(records, 'CSV');
  const rows = [headers];
  for (const record of safe) {
    rows.push(headers.map((header) => {
      if (header === 'record_json') return JSON.stringify(record);
      const value = record?.[header];
      return value && typeof value === 'object' ? 'json:' + JSON.stringify(value) : value == null ? '' : String(value);
    }));
  }
  return '\uFEFF' + rows.map((row) => row.map((value) => '"' + escapeCsvSpreadsheetFormula(value).replace(/"/g, '""') + '"').join(',')).join('\r\n');
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function write16(view, offset, value) { view.setUint16(offset, value, true); }
function write32(view, offset, value) { view.setUint32(offset, value >>> 0, true); }

async function readBoundedStream(stream, maxBytes) {
  const reader = stream.getReader();
  const parts = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
      total += bytes.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('XLSX entry expands beyond its declared or supported size.');
      }
      parts.push(bytes);
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.byteLength;
  }
  return result;
}

function zipStored(files) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const data = typeof text === 'string' ? encoder.encode(text) : text;
    const checksum = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const localView = new DataView(local.buffer);
    write32(localView, 0, 0x04034b50);
    write16(localView, 4, 20);
    write16(localView, 6, 0x0800);
    write16(localView, 8, 0);
    write32(localView, 14, checksum);
    write32(localView, 18, data.length);
    write32(localView, 22, data.length);
    write16(localView, 26, nameBytes.length);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    write32(centralView, 0, 0x02014b50);
    write16(centralView, 4, 20);
    write16(centralView, 6, 20);
    write16(centralView, 8, 0x0800);
    write16(centralView, 10, 0);
    write32(centralView, 16, checksum);
    write32(centralView, 20, data.length);
    write32(centralView, 24, data.length);
    write16(centralView, 28, nameBytes.length);
    write32(centralView, 42, offset);
    central.set(nameBytes, 46);
    centralParts.push(central);
    offset += local.length;
  }
  const centralLength = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  write32(endView, 0, 0x06054b50);
  write16(endView, 8, centralParts.length);
  write16(endView, 10, centralParts.length);
  write32(endView, 12, centralLength);
  write32(endView, 16, offset);
  const parts = [...localParts, ...centralParts, end];
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(total);
  let cursor = 0;
  for (const part of parts) { result.set(part, cursor); cursor += part.length; }
  return result;
}

async function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let endOffset = -1;
  const floor = Math.max(0, bytes.length - 65_557);
  for (let i = bytes.length - 22; i >= floor; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { endOffset = i; break; }
  }
  if (endOffset < 0) throw new Error('XLSX is not a valid ZIP workbook.');
  const count = view.getUint16(endOffset + 10, true);
  let cursor = view.getUint32(endOffset + 16, true);
  if (!count || count > MAX_ZIP_ENTRIES) throw new Error('XLSX contains an unsupported number of files.');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const entries = new Map();
  let totalUncompressed = 0;
  for (let index = 0; index < count; index += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) throw new Error('XLSX ZIP directory is invalid.');
    const method = view.getUint16(cursor + 10, true);
    const checksum = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    if (cursor < 0 || cursor + 46 + nameLength + extraLength + commentLength > bytes.length) {
      throw new Error('XLSX ZIP directory entry is truncated.');
    }
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    cursor += 46 + nameLength + extraLength + commentLength;
    totalUncompressed += uncompressedSize;
    if (!name || entries.has(name) || uncompressedSize > MAX_XML_BYTES || totalUncompressed > 50_000_000 || localOffset + 30 > bytes.length) {
      throw new Error('XLSX entry exceeds the supported size or has an invalid path.');
    }
    if (view.getUint32(localOffset, true) !== 0x04034b50) throw new Error('XLSX local file header is invalid.');
    const localMethod = view.getUint16(localOffset + 8, true);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const localName = decoder.decode(bytes.subarray(localOffset + 30, localOffset + 30 + localNameLength));
    const start = localOffset + 30 + localNameLength + localExtraLength;
    if (localMethod !== method || localName !== name || start + compressedSize > bytes.length) {
      throw new Error('XLSX local file header does not match its directory entry.');
    }
    const compressed = bytes.subarray(start, start + compressedSize);
    let data;
    if (method === 0) {
      if (compressedSize !== uncompressedSize) throw new Error('XLSX stored entry size does not match its directory entry.');
      data = new Uint8Array(compressed);
    } else if (method === 8 && typeof DecompressionStream === 'function') {
      const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      data = await readBoundedStream(stream, Math.min(uncompressedSize, MAX_XML_BYTES));
    } else throw new Error('XLSX compression method is not supported by this Worker runtime.');
    if (data.length !== uncompressedSize || crc32(data) !== checksum) throw new Error('XLSX entry checksum or size is invalid.');
    entries.set(name, data);
  }
  return entries;
}

function columnName(index) {
  let value = index + 1;
  let result = '';
  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

function columnIndex(reference) {
  const letters = String(reference || '').match(/^[A-Z]+/i)?.[0]?.toUpperCase() || 'A';
  let result = 0;
  for (const char of letters) result = result * 26 + char.charCodeAt(0) - 64;
  return result - 1;
}

export function serializeXlsx(records) {
  const { safe, headers } = collectTabularHeaders(records, 'XLSX');
  const rows = [headers, ...safe.map((record) => headers.map((header) => {
    if (header === 'record_json') return JSON.stringify(record);
    const value = record?.[header];
    return value && typeof value === 'object' ? 'json:' + JSON.stringify(value) : value == null ? '' : String(value);
  }))];
  const sheetRows = rows.map((row, rowIndex) => '<row r="' + (rowIndex + 1) + '">' + row.map((value, columnIndexValue) => {
    const reference = columnName(columnIndexValue) + (rowIndex + 1);
    return '<c r="' + reference + '" t="inlineStr"><is><t xml:space="preserve">' + encodeXml(value) + '</t></is></c>';
  }).join('') + '</row>').join('');
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Records" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + sheetRows + '</sheetData></worksheet>',
  };
  return zipStored(files);
}

export async function parseXlsx(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new Error('XLSX input must be bytes.');
  const entries = await unzip(bytes);
  const sheetName = [...entries.keys()].find((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name));
  if (!sheetName) throw new Error('XLSX does not contain a worksheet.');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const sharedXml = entries.has('xl/sharedStrings.xml') ? decoder.decode(entries.get('xl/sharedStrings.xml')) : '';
  if (sharedXml) assertSupportedXml(sharedXml);
  const sharedStrings = [...sharedXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/gi)].map((match) =>
    [...match[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gi)].map((part) => decodeXml(part[1])).join(''));
  const xml = decoder.decode(entries.get(sheetName));
  assertSupportedXml(xml);
  const sheetDataMatches = [...xml.matchAll(/<sheetData\b([^>]*?)(?:\/>|>([\s\S]*?)<\/sheetData>)/gi)];
  if (sheetDataMatches.length !== 1) {
    throw new Error('XLSX worksheet must contain exactly one sheetData element.');
  }
  const sheetDataMatch = sheetDataMatches[0];
  const outsideSheetData = xml.slice(0, sheetDataMatch.index)
    + xml.slice(sheetDataMatch.index + sheetDataMatch[0].length);
  if (/<row\b/i.test(outsideSheetData)) {
    throw new Error('XLSX worksheet contains rows outside sheetData.');
  }
  const sheetData = sheetDataMatch[2] ?? '';
  const rowMatches = [...sheetData.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/gi)];
  const remainingSheetData = sheetData.replace(/<row\b[^>]*?(?:\/>|>[\s\S]*?<\/row>)/gi, '').trim();
  if (remainingSheetData) throw new Error('XLSX sheetData contains unsupported or malformed row markup.');
  const matrix = [];
  let totalCells = 0;
  let previousWorksheetRow = 0;
  for (const rowMatch of rowMatches) {
    const rowAttributes = rowMatch[1];
    const rowContent = rowMatch[2] ?? '';
    const declaredRow = readXmlAttribute(rowAttributes, 'r');
    if (declaredRow !== null && !/^[1-9]\d*$/.test(declaredRow)) {
      throw new Error('XLSX contains an invalid worksheet row reference.');
    }
    const worksheetRow = declaredRow === null ? previousWorksheetRow + 1 : Number(declaredRow);
    if (!Number.isSafeInteger(worksheetRow) || worksheetRow < 1 || worksheetRow > MAX_ROWS + 1
      || worksheetRow <= previousWorksheetRow) {
      throw new Error('XLSX worksheet row references must be strictly increasing and within the 100,000 row limit.');
    }
    previousWorksheetRow = worksheetRow;
    const cells = new Map();
    const cellMatches = [...rowContent.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gi)];
    const remainingRowContent = rowContent.replace(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/gi, '').trim();
    if (remainingRowContent) throw new Error('XLSX worksheet row contains unsupported or malformed cell markup.');
    let previousCellColumn = -1;
    for (const cellMatch of cellMatches) {
      totalCells += 1;
      if (totalCells > MAX_CELLS) throw new Error('XLSX exceeds the 500,000 cell limit.');
      const attributes = cellMatch[1];
      const body = cellMatch[2] ?? '';
      const declaredReference = readXmlAttribute(attributes, 'r');
      let cellWorksheetRow = worksheetRow;
      let index;
      if (declaredReference === null) {
        index = previousCellColumn + 1;
      } else {
        const referenceMatch = /^([A-Z]{1,3})([1-9]\d*)$/i.exec(declaredReference);
        if (!referenceMatch) throw new Error('XLSX contains an invalid cell reference.');
        cellWorksheetRow = Number(referenceMatch[2]);
        index = columnIndex(declaredReference);
      }
      if (!Number.isSafeInteger(cellWorksheetRow) || cellWorksheetRow > MAX_ROWS + 1) {
        throw new Error('XLSX exceeds the 100,000 row limit.');
      }
      if (cellWorksheetRow !== worksheetRow) {
        throw new Error('XLSX cell reference does not match its worksheet row.');
      }
      if (!Number.isInteger(index) || index < 0 || index >= MAX_COLUMNS) {
        throw new Error('XLSX exceeds the 256 column limit.');
      }
      if (index <= previousCellColumn) throw new Error('XLSX cell references must be strictly increasing without duplicates.');
      previousCellColumn = index;
      if (cells.has(index)) throw new Error('XLSX contains a duplicate cell reference.');
      const type = readXmlAttribute(attributes, 't') || '';
      let value = '';
      if (type === 'inlineStr') value = [...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gi)].map((part) => decodeXml(part[1])).join('');
      else {
        const raw = body.match(/<v>([\s\S]*?)<\/v>/i)?.[1] ?? '';
        if (type === 's') {
          const sharedIndexText = raw.trim();
          if (!/^(0|[1-9]\d*)$/.test(sharedIndexText)) {
            throw new Error('XLSX shared-string cell index is invalid.');
          }
          const sharedIndex = Number(sharedIndexText);
          if (!Number.isSafeInteger(sharedIndex) || sharedIndex >= sharedStrings.length) {
            throw new Error('XLSX shared-string cell index is out of range.');
          }
          value = sharedStrings[sharedIndex];
        } else if (type === 'b') {
          const booleanValue = raw.trim();
          if (booleanValue !== '0' && booleanValue !== '1') {
            throw new Error('XLSX boolean cell value is invalid.');
          }
          value = booleanValue === '1';
        } else {
          value = decodeXml(raw);
        }
      }
      cells.set(index, value);
    }
    matrix.push({ rowNumber: worksheetRow, cells });
    if (matrix.length > MAX_ROWS + 1) throw new Error('XLSX exceeds the 100,000 row limit.');
  }
  if (!matrix.length) return { headers: [], records: [] };
  const headerRow = matrix.shift();
  const headerCells = headerRow.cells;
  if (!headerCells.size) throw new Error('XLSX headers must be non-empty.');
  const maxHeaderColumn = Math.max(...headerCells.keys());
  const headers = Array.from({ length: maxHeaderColumn + 1 }, (_, column) => String(headerCells.get(column) ?? '').trim());
  if (!headers.length || headers.some((value) => !value)) throw new Error('XLSX headers must be non-empty.');
  if (new Set(headers.map((value) => value.toLowerCase())).size !== headers.length) throw new Error('XLSX headers must be unique.');
  return {
    headers,
    records: matrix.map(({ rowNumber, cells: values }) => {
      if ([...values.keys()].some((column) => column >= headers.length)) {
        throw new Error('XLSX data row contains a column without a matching header.');
      }
      const record = {};
      headers.forEach((header, column) => { record[header] = values.get(column) ?? ''; });
      return { rowNumber, record };
    }),
  };
}
