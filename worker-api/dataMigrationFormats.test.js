import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, serializeCsv, parseXlsx, serializeXlsx } from './dataMigrationFormats.js';

test('CSV parser preserves quoted commas, quotes, Unicode and embedded newlines', () => {
  const parsed = parseCsv('\uFEFFname,email,note\r\n"Asha, Rao",asha@example.test,"said ""hello""\nthen joined"\r\n');
  assert.deepEqual(parsed.headers, ['name', 'email', 'note']);
  assert.equal(parsed.records[0].record.name, 'Asha, Rao');
  assert.equal(parsed.records[0].record.note, 'said "hello"\nthen joined');
});

test('CSV parser rejects unterminated quotes and duplicate headers', () => {
  assert.throws(() => parseCsv('name,note\nAsha,"unfinished'), /unterminated/);
  assert.throws(() => parseCsv('Name,name\nA,B'), /unique/);
});

test('CSV serializer includes record_json for stable relationship and field preservation', () => {
  const records = [{ id: 'candidate-1', name: 'Asha', clientId: 'client-1', skills: ['SQL', 'React'], amount: 25000, formula: '=1+1' }];
  const csv = serializeCsv(records);
  const parsed = parseCsv(csv);
  assert.equal(parsed.records.length, 1);
  assert.equal(JSON.parse(parsed.records[0].record.record_json).clientId, 'client-1');
  assert.match(csv, /'=1\\+1/);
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
