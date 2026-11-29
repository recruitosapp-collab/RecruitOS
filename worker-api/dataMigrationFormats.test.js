import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { DATA_MIGRATION_ENTITY_TYPES, parseCsv, serializeCsv, parseXlsx, serializeXlsx } from './dataMigrationFormats.js';
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeDeflatedZip(name, text, declaredSize = undefined) {
  const nameBytes = Buffer.from(name, 'utf8');
  const data = Buffer.from(text, 'utf8');
  const compressed = deflateRawSync(data);
  const checksum = crc32(data);
  const expectedSize = declaredSize ?? data.length;
  const local = Buffer.alloc(30 + nameBytes.length + compressed.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(checksum, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(expectedSize, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  nameBytes.copy(local, 30);
  compressed.copy(local, 30 + nameBytes.length);

  const central = Buffer.alloc(46 + nameBytes.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(checksum, 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(expectedSize, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  central.writeUInt32LE(0, 42);
  nameBytes.copy(central, 46);

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  return new Uint8Array(Buffer.concat([local, central, end]));
}


function makeStoredZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = Buffer.from(name, 'utf8');
    const data = Buffer.from(text, 'utf8');
    const checksum = crc32(data);
    const local = Buffer.alloc(30 + nameBytes.length + data.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    nameBytes.copy(local, 30);
    data.copy(local, 30 + nameBytes.length);
    localParts.push(local);

    const central = Buffer.alloc(46 + nameBytes.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBytes.copy(central, 46);
    centralParts.push(central);
    offset += local.length;
  }
  const centralLength = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(centralParts.length, 8);
  end.writeUInt16LE(centralParts.length, 10);
  end.writeUInt32LE(centralLength, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...localParts, ...centralParts, end]));
}

test('CSV parser preserves quoted commas, quotes, Unicode and embedded newlines', () => {
  const parsed = parseCsv('\uFEFFname,email,note\r\n"Asha, Rao",asha@example.test,"said ""hello""\nthen joined"\r\n');
  assert.deepEqual(parsed.headers, ['name', 'email', 'note']);
  assert.equal(parsed.records[0].record.name, 'Asha, Rao');
  assert.equal(parsed.records[0].record.note, 'said "hello"\nthen joined');
});

test('CSV parser preserves physical source lines across blank rows and quoted newlines', () => {
  const parsed = parseCsv('id,note\r\n\r\ncandidate-1,"first\r\nsecond"\r\ncandidate-2,plain\r\n');
  assert.deepEqual(parsed.records.map((row) => row.rowNumber), [3, 5]);
  assert.equal(parsed.records[0].record.note, 'first\r\nsecond');
  assert.throws(
    () => parseCsv('name,email\n\nAsha,asha@example.test,unexpected'),
    /CSV row 3 contains more columns/,
  );
});

test('CSV parser rejects unterminated quotes and duplicate headers', () => {
  assert.throws(() => parseCsv('name,note\nAsha,"unfinished'), /unterminated/);
  assert.throws(() => parseCsv('Name,name\nA,B'), /unique/);
});

test('CSV parser rejects malformed quote placement instead of silently changing fields', () => {
  assert.throws(() => parseCsv('name,note\nAsha,ab"cd'), /quote must begin/);
  assert.throws(() => parseCsv('name,note\nAsha,"ok"x'), /after a closing quote/);
});

test('CSV parser rejects overflow columns and pads omitted trailing values', () => {
  assert.throws(
    () => parseCsv('name,email\nAsha,asha@example.test,unexpected'),
    /CSV row 2 contains more columns/,
  );
  const parsed = parseCsv('name,email\nAsha\n');
  assert.equal(parsed.records[0].record.email, '');
});

test('CSV parser enforces column, row and total-cell limits while parsing', () => {
  const tooWide = Array.from({ length: 257 }, (_, index) => 'field_' + index).join(',');
  assert.throws(() => parseCsv(tooWide), /256 column limit/);

  const tooManyRows = ['id', ...Array.from({ length: 100_001 }, (_, index) => 'row-' + index)].join('\n');
  assert.throws(() => parseCsv(tooManyRows), /100,000 row limit/);

  const header = Array.from({ length: 256 }, (_, index) => 'field_' + index).join(',');
  const dataRows = Array.from({ length: 1_953 }, () => Array(256).fill('x').join(','));
  assert.throws(() => parseCsv([header, ...dataRows].join('\n')), /500,000 cell limit/);
});

test('CSV and XLSX serializers refuse tabular output outside parser limits', () => {
  const tooWide = Object.fromEntries(Array.from({ length: 256 }, (_, index) => ['field_' + index, 'x']));
  assert.throws(() => serializeCsv([tooWide]), /256 column limit/);
  assert.throws(() => serializeXlsx([tooWide]), /256 column limit/);
  assert.throws(() => serializeCsv(Array.from({ length: 100_001 }, (_, index) => ({ id: 'row-' + index }))), /100,000 row limit/);
});

test('CSV serializer includes record_json for stable relationship and field preservation', () => {
  const records = [{ id: 'candidate-1', name: 'Asha', clientId: 'client-1', skills: ['SQL', 'React'], amount: 25000, formula: '=1+1' }];
  const csv = serializeCsv(records);
  const parsed = parseCsv(csv);
  assert.equal(parsed.records.length, 1);
  assert.equal(JSON.parse(parsed.records[0].record.record_json).clientId, 'client-1');
  assert.ok(csv.includes(`"'=1+1"`));
});

test('XLSX writer and reader round-trip generic records in a valid OOXML ZIP', async () => {
  const records = [
    { id: 'candidate-1', name: 'Asha Rao', email: 'asha@example.test', clientId: 'client-1', skills: ['SQL', 'React'] },
    { id: 'candidate-2', name: 'Mohan', email: 'mohan@example.test', clientId: 'client-2' },
  ];
  const bytes = serializeXlsx(records);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes[0], 0x50);
  const parsed = await parseXlsx(bytes);
  assert.deepEqual(parsed.headers.slice(0, 4), ['id', 'name', 'email', 'clientId']);
  assert.equal(parsed.records.length, 2);
  assert.equal(parsed.records[0].record.name, 'Asha Rao');
  assert.equal(JSON.parse(parsed.records[0].record.record_json).skills[1], 'React');
});

test('XLSX parser rejects invalid ZIP and corrupt entry checksums', async () => {
  await assert.rejects(() => parseXlsx(new Uint8Array([1, 2, 3, 4])), /ZIP workbook/);
  const bytes = serializeXlsx([{ id: 'one', name: 'One' }]);
  const corrupted = new Uint8Array(bytes);
  corrupted[corrupted.length - 30] ^= 1;
  await assert.rejects(() => parseXlsx(corrupted));
});


test('XLSX DEFLATE reader rejects a ZIP entry that expands beyond its declared size', async () => {
  const xml = '<worksheet>' + 'A'.repeat(4 * 1024 * 1024) + '</worksheet>';
  const bytes = makeDeflatedZip('xl/worksheets/sheet1.xml', xml, 64);
  await assert.rejects(() => parseXlsx(bytes), /declared or supported size/);
});

test('XLSX parser rejects sparse worksheet references beyond the 256-column limit', async () => {
  const xml = '<worksheet><sheetData><row r="1"><c r="XFD1" t="inlineStr"><is><t>Header</t></is></c></row></sheetData></worksheet>';
  const bytes = makeDeflatedZip('xl/worksheets/sheet1.xml', xml);
  await assert.rejects(() => parseXlsx(bytes), /256 column limit/);
});

test('XLSX parser rejects cells whose row reference disagrees with the containing worksheet row', async () => {
  const xml = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>id</t></is></c></row><row r="2"><c r="A3" t="inlineStr"><is><t>candidate-1</t></is></c></row></sheetData></worksheet>';
  const bytes = makeDeflatedZip('xl/worksheets/sheet1.xml', xml);
  await assert.rejects(() => parseXlsx(bytes), /does not match its worksheet row/);
});

test('XLSX parser matches row, cell-reference and cell-type attributes exactly', async () => {
  const xml = '<worksheet><sheetData><row custom-r="9" r="1"><c custom-r="A99" r="A1" custom-t="b" t="inlineStr"><is><t>id</t></is></c></row><row custom-r="8" r="2"><c custom-r="B99" r="A2" custom-t="b" t="inlineStr"><is><t>candidate-1</t></is></c></row></sheetData></worksheet>';
  const parsed = await parseXlsx(makeStoredZip({ 'xl/worksheets/sheet1.xml': xml }));
  assert.equal(parsed.records[0].record.id, 'candidate-1');
});

test('XLSX parser rejects duplicate and out-of-order worksheet row references', async () => {
  const duplicate = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>id</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>one</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>two</t></is></c></row></sheetData></worksheet>';
  const outOfOrder = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>id</t></is></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>three</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>two</t></is></c></row></sheetData></worksheet>';
  await assert.rejects(() => parseXlsx(makeDeflatedZip('xl/worksheets/sheet1.xml', duplicate)), /strictly increasing/);
  await assert.rejects(() => parseXlsx(makeDeflatedZip('xl/worksheets/sheet1.xml', outOfOrder)), /strictly increasing/);
});

test('XLSX parser preserves sparse worksheet row numbers and infers omitted row indexes', async () => {
  const xml = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>id</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>candidate-1</t></is></c></row><row r="4"><c r="A4" t="inlineStr"><is><t>candidate-2</t></is></c></row></sheetData></worksheet>';
  const parsed = await parseXlsx(makeDeflatedZip('xl/worksheets/sheet1.xml', xml));
  assert.deepEqual(parsed.records.map((row) => row.rowNumber), [2, 4]);
  const implicit = '<worksheet><sheetData><row custom-r="7"><c r="A1" t="inlineStr"><is><t>id</t></is></c></row><row custom-r="9"><c r="A2" t="inlineStr"><is><t>candidate-3</t></is></c></row></sheetData></worksheet>';
  const inferred = await parseXlsx(makeDeflatedZip('xl/worksheets/sheet1.xml', implicit));
  assert.deepEqual(inferred.records.map((row) => row.rowNumber), [2]);
});

test('XLSX parser rejects missing, malformed and out-of-range shared-string indexes', async () => {
  const sharedStrings = '<sst><si><t>first-value</t></si></sst>';
  const values = ['', '<v>not-an-index</v>', '<v>1</v>'];
  for (const value of values) {
    const xml = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>name</t></is></c></row><row r="2"><c r="A2" t="s">' + value + '</c></row></sheetData></worksheet>';
    await assert.rejects(
      () => parseXlsx(makeStoredZip({
        'xl/sharedStrings.xml': sharedStrings,
        'xl/worksheets/sheet1.xml': xml,
      })),
      /shared-string cell index/,
    );
  }
});

test('XLSX parser accepts valid shared-string indexes and rejects invalid boolean values', async () => {
  const sharedStrings = '<sst><si><t>candidate-1</t></si></sst>';
  const validXml = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>id</t></is></c><c r="B1" t="inlineStr"><is><t>active</t></is></c></row><row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2" t="b"><v>1</v></c></row><row r="3"><c r="A3" t="s"><v>0</v></c><c r="B3" t="b"><v>0</v></c></row></sheetData></worksheet>';
  const parsed = await parseXlsx(makeStoredZip({
    'xl/sharedStrings.xml': sharedStrings,
    'xl/worksheets/sheet1.xml': validXml,
  }));
  assert.equal(parsed.records[0].record.id, 'candidate-1');
  assert.equal(parsed.records[0].record.active, true);
  assert.equal(parsed.records[1].record.active, false);

  const invalidBoolean = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>active</t></is></c></row><row r="2"><c r="A2" t="b"><v>2</v></c></row></sheetData></worksheet>';
  await assert.rejects(
    () => parseXlsx(makeStoredZip({ 'xl/worksheets/sheet1.xml': invalidBoolean })),
    /boolean cell value is invalid/,
  );
});

test('XLSX parser accepts bounded DEFLATE worksheets and preserves cell values', async () => {
  const xml = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>id</t></is></c><c r="B1" t="inlineStr"><is><t>name</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>candidate-1</t></is></c><c r="B2" t="inlineStr"><is><t>Asha Rao</t></is></c></row></sheetData></worksheet>';
  const bytes = makeDeflatedZip('xl/worksheets/sheet1.xml', xml);
  const parsed = await parseXlsx(bytes);
  assert.deepEqual(parsed.headers, ['id', 'name']);
  assert.equal(parsed.records[0].record.id, 'candidate-1');
  assert.equal(parsed.records[0].record.name, 'Asha Rao');
});


test('XLSX parser rejects comments, CDATA and DTD/entity declarations before reading rows', async () => {
  const fakeRow = '<row r="2"><c r="A2" t="inlineStr"><is><t>injected-candidate</t></is></c></row>';
  const markup = [
    '<!-- ' + fakeRow + ' -->',
    '<![CDATA[' + fakeRow + ']]>',
    '<!DOCTYPE worksheet [<!ENTITY injected "candidate">]>',
  ];
  for (const unsupported of markup) {
    const xml = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>id</t></is></c></row>'
      + unsupported + '</sheetData></worksheet>';
    await assert.rejects(
      () => parseXlsx(makeStoredZip({ 'xl/worksheets/sheet1.xml': xml })),
      /unsupported XML markup/,
    );
  }
  const sharedStrings = '<sst><!-- <si><t>injected-candidate</t></si> --><si><t>safe</t></si></sst>';
  const worksheet = '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>';
  await assert.rejects(
    () => parseXlsx(makeStoredZip({
      'xl/sharedStrings.xml': sharedStrings,
      'xl/worksheets/sheet1.xml': worksheet,
    })),
    /unsupported XML markup/,
  );
});

test('XLSX parser accepts single-quoted attributes and infers omitted cell references left-to-right', async () => {
  const xml = "<worksheet><sheetData>"
    + "<row r = '1'><c t = 'inlineStr'><is><t>id</t></is></c><c r = 'B1' t = 'inlineStr'><is><t>name</t></is></c></row>"
    + "<row r = '2'><c t = 'inlineStr'><is><t>candidate-1</t></is></c><c t = 'inlineStr'><is><t>Asha Rao</t></is></c></row>"
    + '</sheetData></worksheet>';
  const parsed = await parseXlsx(makeStoredZip({ 'xl/worksheets/sheet1.xml': xml }));
  assert.deepEqual(parsed.headers, ['id', 'name']);
  assert.deepEqual(parsed.records[0].record, { id: 'candidate-1', name: 'Asha Rao' });
});

test('XLSX parser rejects unknown entities and invalid XML character references', async () => {
  for (const text of ['A&unknown;B', 'A&#x1;B', 'A&#55296;B']) {
    const xml = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>name</t></is></c></row>'
      + '<row r="2"><c r="A2" t="inlineStr"><is><t>' + text + '</t></is></c></row>'
      + '</sheetData></worksheet>';
    await assert.rejects(
      () => parseXlsx(makeStoredZip({ 'xl/worksheets/sheet1.xml': xml })),
      /XML entity reference|XML character reference/,
    );
  }
  const invalidCharacter = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>bad'
    + String.fromCharCode(1) + '</t></is></c></row></sheetData></worksheet>';
  await assert.rejects(
    () => parseXlsx(makeStoredZip({ 'xl/worksheets/sheet1.xml': invalidCharacter })),
    /invalid XML character/,
  );
});

test('XLSX parser rejects duplicate XML attributes and rows outside sheetData', async () => {
  const duplicateAttribute = '<worksheet><sheetData><row r="1" r="2"><c r="A1" t="inlineStr"><is><t>id</t></is></c></row></sheetData></worksheet>';
  const outsideRows = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>id</t></is></c></row></sheetData>'
    + '<extLst><row r="2"><c r="A2" t="inlineStr"><is><t>candidate-1</t></is></c></row></extLst></worksheet>';
  await assert.rejects(
    () => parseXlsx(makeStoredZip({ 'xl/worksheets/sheet1.xml': duplicateAttribute })),
    /duplicate XML attribute/,
  );
  await assert.rejects(
    () => parseXlsx(makeStoredZip({ 'xl/worksheets/sheet1.xml': outsideRows })),
    /rows outside sheetData/,
  );
});


test('XLSX parser accepts an empty self-closing sheetData element', async () => {
  const xml = '<worksheet><sheetData/></worksheet>';
  const parsed = await parseXlsx(makeStoredZip({ 'xl/worksheets/sheet1.xml': xml }));
  assert.deepEqual(parsed, { headers: [], records: [] });
});


test('submissions are a first-class portable entity type', () => {
  assert.ok(DATA_MIGRATION_ENTITY_TYPES.includes('submissions'));
});


test('CSV serializer neutralizes formula markers after whitespace and control prefixes', () => {
  const values = [
    '=1+1', '+SUM(A1:A2)', '-1+2', '@SUM(A1:A2)',
    '\t=1+1', '\r=1+1', '\n=1+1', ' \t=1+1', '\uFEFF=1+1',
    '＝1+1', '＋1+1', '－1+1', '＠SUM(A1:A2)',
  ];
  const records = values.map((value, index) => ({ id: 'formula-' + index, value }));
  const parsed = parseCsv(serializeCsv(records));
  assert.equal(parsed.records.length, values.length);
  for (let index = 0; index < values.length; index += 1) {
    assert.equal(parsed.records[index].record.value, "'" + values[index]);
    // The canonical record_json column preserves the original business value
    // for a RecruitOS-to-RecruitOS round-trip.
    assert.equal(JSON.parse(parsed.records[index].record.record_json).value, values[index]);
  }
});

test('CSV serializer also neutralizes formula-like column headers', () => {
  const header = '\t=HYPERLINK("https://example.invalid","open")';
  const parsed = parseCsv(serializeCsv([{ [header]: 'safe' }]));
  assert.equal(parsed.headers[0], "'" + header);
});
