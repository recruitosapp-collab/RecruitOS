import { MAX_AGREEMENT_EXPORT_ROWS } from './agreementRegistryQuery.js';

const COLUMNS = [
  ['Agreement ID', 'id'], ['Agreement Code', 'recordCode'], ['Agreement', 'agreement'],
  ['Client ID', 'clientId'], ['Client', 'client'], ['Type', 'type'], ['Status', 'status'],
  ['Fee Model', 'feeModel'], ['Fee Rate (%)', 'feeRate'], ['Fixed Fee', 'fixedFee'],
  ['Retainer Amount', 'retainerAmount'], ['Shortlist Amount', 'shortlistAmount'],
  ['Completion Amount', 'completionAmount'], ['Staffing Rate', 'staffingRate'],
  ['Staffing Unit', 'staffingUnit'], ['Payment Terms', 'paymentTerms'],
  ['Replacement Days', 'replacementDays'], ['Notice Period', 'noticePeriod'],
  ['Effective Date', 'startDate'], ['Expiry Date', 'endDate'], ['Annual Value', 'value'],
  ['Currency', 'currency'], ['Current Version', 'currentVersion'], ['Version Count', 'versionCount'],
  ['Event Count', 'eventCount'], ['Latest Event At', 'latestEventAt'], ['Approved At', 'approvedAt'],
  ['Created At', 'createdAt'], ['Updated At', 'updatedAt'],
];

function csvCell(value) {
  let raw = String(value ?? '');
  if (/^[\u0000-\u0020]*[=+\-@]/.test(raw)) raw = "'" + raw;
  return '"' + raw.replaceAll('"', '""') + '"';
}

export function buildAgreementRegistryCsv(rows) {
  if (!Array.isArray(rows) || rows.length > MAX_AGREEMENT_EXPORT_ROWS) throw new Error('Agreement CSV export exceeds the allowed record limit.');
  const lines = [COLUMNS.map(([label]) => csvCell(label)).join(',')];
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || !String(row.id || '').trim()) throw new Error('Agreement CSV export contains an invalid record.');
    lines.push(COLUMNS.map(([, key]) => csvCell(row[key])).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function agreementRegistryCsvFilename(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(date.getTime())) throw new Error('Agreement CSV export date is invalid.');
  return 'RecruitOS-agreements-' + date.toISOString().slice(0, 10) + '.csv';
}
