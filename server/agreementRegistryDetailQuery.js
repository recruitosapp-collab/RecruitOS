const STATUSES = new Set(['Draft', 'Pending', 'Active', 'Expired']);
const TYPES = new Set(['MSA', 'NDA', 'SOW', 'Retainer', 'Contingency', 'Contract Staffing', 'Other']);
const FEE_MODELS = new Set(['Contingency percentage', 'Fixed fee per placement', 'Retained search', 'Contract staffing', 'Custom']);
const CURRENCIES = /^[A-Z]{3}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fail(field) {
  throw new Error('RecruitOS agreement detail registry returned invalid ' + field + '.');
}

function object(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(field);
  return value;
}

function onlyKeys(value, allowed, field) {
  if (Object.keys(value).some((key) => !allowed.has(key))) fail(field + ' fields');
}

function text(value, max, field, optional = false) {
  if (optional && value === null) return null;
  if (typeof value !== 'string' || value.length > max || value.trim() !== value || /[\u0000-\u001f\u007f]/.test(value)) fail(field);
  if (!optional && !value) fail(field);
  return value;
}

function integer(value, min, max, field) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(field);
  return value;
}

function decimal(value, field) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1000000000000) fail(field);
  return value;
}

function dateOnly(value, field, optional = true) {
  if (optional && value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(field);
  const date = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) fail(field);
  return value;
}

function timestamp(value, field, optional = true) {
  if (optional && value === null) return null;
  if (typeof value !== 'string' || value.length > 40 || !Number.isFinite(Date.parse(value))) fail(field);
  return value;
}

function normalizeTerms(value) {
  const terms = object(value, 'version terms');
  onlyKeys(terms, new Set([
    'agreement', 'type', 'fee_model', 'fee_rate', 'fixed_fee', 'retainer_amount',
    'shortlist_amount', 'completion_amount', 'staffing_rate', 'staffing_unit',
    'payment_terms', 'replacement_days', 'notice_period', 'start_date', 'end_date',
    'annual_value', 'currency', 'status',
  ]), 'version terms');
  if (!TYPES.has(terms.type) || !FEE_MODELS.has(terms.fee_model) || !STATUSES.has(terms.status)
    || typeof terms.currency !== 'string' || !CURRENCIES.test(terms.currency)
    || !['', 'Days', 'Hours', 'Months'].includes(terms.staffing_unit)) fail('version terms enum');
  return {
    agreement: text(terms.agreement, 200, 'version agreement'),
    type: terms.type,
    feeModel: terms.fee_model,
    feeRate: decimal(terms.fee_rate, 'version fee rate'),
    fixedFee: decimal(terms.fixed_fee, 'version fixed fee'),
    retainerAmount: decimal(terms.retainer_amount, 'version retainer amount'),
    shortlistAmount: decimal(terms.shortlist_amount, 'version shortlist amount'),
    completionAmount: decimal(terms.completion_amount, 'version completion amount'),
    staffingRate: decimal(terms.staffing_rate, 'version staffing rate'),
    staffingUnit: terms.staffing_unit,
    paymentTerms: text(terms.payment_terms, 500, 'version payment terms', true),
    replacementDays: integer(terms.replacement_days, 0, 3650, 'version replacement days'),
    noticePeriod: text(terms.notice_period, 120, 'version notice period', true),
    startDate: dateOnly(terms.start_date, 'version start date'),
    endDate: dateOnly(terms.end_date, 'version end date'),
    annualValue: decimal(terms.annual_value, 'version annual value'),
    currency: terms.currency,
    status: terms.status,
  };
}

/** Strictly validates the service-role-only agreement detail RPC envelope and projection. */
export function normalizeAgreementRegistryRecord(data) {
  const envelope = object(data, 'RPC envelope');
  onlyKeys(envelope, new Set(['projection_ready', 'record']), 'RPC envelope');
  if (typeof envelope.projection_ready !== 'boolean') fail('projection marker');
  if (!envelope.projection_ready) {
    if (envelope.record !== null) fail('incomplete projection marker');
    return { projectionReady: false, record: null };
  }
  if (envelope.record === null) return { projectionReady: true, record: null };

  const row = object(envelope.record, 'record');
  onlyKeys(row, new Set([
    'id', 'agreement_code', 'client_id', 'client_name', 'agreement_name', 'agreement_type',
    'status', 'currency', 'fee_model', 'fee_rate_basis_points', 'fixed_fee_minor',
    'retainer_amount_minor', 'shortlist_amount_minor', 'completion_amount_minor',
    'staffing_rate_minor', 'staffing_unit', 'payment_terms', 'replacement_days',
    'notice_period', 'effective_date', 'expiry_date', 'annual_value_minor',
    'current_version', 'approved_at', 'created_at', 'updated_at', 'version_count',
    'event_count', 'latest_event_at', 'versions', 'history',
  ]), 'record');

  if (!STATUSES.has(row.status) || !TYPES.has(row.agreement_type) || !FEE_MODELS.has(row.fee_model)
    || typeof row.currency !== 'string' || !CURRENCIES.test(row.currency)
    || !['', 'Days', 'Hours', 'Months'].includes(row.staffing_unit)) fail('record enum');

  const feeRateBasisPoints = integer(row.fee_rate_basis_points, 0, 10000, 'fee rate');
  const fixedFeeMinor = integer(row.fixed_fee_minor, 0, Number.MAX_SAFE_INTEGER, 'fixed fee');
  const retainerAmountMinor = integer(row.retainer_amount_minor, 0, Number.MAX_SAFE_INTEGER, 'retainer amount');
  const shortlistAmountMinor = integer(row.shortlist_amount_minor, 0, Number.MAX_SAFE_INTEGER, 'shortlist amount');
  const completionAmountMinor = integer(row.completion_amount_minor, 0, Number.MAX_SAFE_INTEGER, 'completion amount');
  const staffingRateMinor = integer(row.staffing_rate_minor, 0, Number.MAX_SAFE_INTEGER, 'staffing rate');
  const annualValueMinor = integer(row.annual_value_minor, 0, Number.MAX_SAFE_INTEGER, 'annual value');
  const currentVersion = integer(row.current_version, 1, 10000, 'current version');
  const versionCount = integer(row.version_count, 1, 10000, 'version count');
  const eventCount = integer(row.event_count, 0, 10000, 'event count');
  const versionsInput = row.versions;
  const historyInput = row.history;
  if (!Array.isArray(versionsInput) || versionsInput.length > 50 || versionsInput.length > versionCount
    || !Array.isArray(historyInput) || historyInput.length > 50 || historyInput.length > eventCount) fail('history bounds');

  const versions = versionsInput.map((item) => {
    const version = object(item, 'version row');
    onlyKeys(version, new Set(['version_no', 'status', 'created_at', 'terms']), 'version row');
    if (!STATUSES.has(version.status)) fail('version status');
    return {
      version: integer(version.version_no, 1, 10000, 'version number'),
      status: version.status,
      createdAt: timestamp(version.created_at, 'version created time', false),
      terms: normalizeTerms(version.terms),
    };
  });
  const seenVersions = new Set();
  for (const version of versions) {
    if (seenVersions.has(version.version)) fail('duplicate version number');
    seenVersions.add(version.version);
  }
  if (!seenVersions.has(currentVersion)) fail('current version history');

  const history = historyInput.map((item) => {
    const event = object(item, 'history row');
    onlyKeys(event, new Set(['event_id', 'status', 'occurred_at']), 'history row');
    if (!UUID.test(event.event_id) || !STATUSES.has(event.status)) fail('history event');
    return {
      eventId: event.event_id.toLowerCase(),
      status: event.status,
      occurredAt: timestamp(event.occurred_at, 'history time', false),
    };
  });
  const seenEvents = new Set();
  for (const event of history) {
    if (seenEvents.has(event.eventId)) fail('duplicate history event');
    seenEvents.add(event.eventId);
  }

  const record = {
    id: text(row.id, 120, 'agreement id'),
    agreementCode: text(row.agreement_code, 120, 'agreement code', true),
    clientId: text(row.client_id, 120, 'client id'),
    clientName: text(row.client_name, 200, 'client name', true),
    name: text(row.agreement_name, 200, 'agreement name'),
    type: row.agreement_type,
    status: row.status,
    currency: row.currency,
    feeModel: row.fee_model,
    feePercent: feeRateBasisPoints / 100,
    fixedFee: fixedFeeMinor / 100,
    retainerAmount: retainerAmountMinor / 100,
    shortlistAmount: shortlistAmountMinor / 100,
    completionAmount: completionAmountMinor / 100,
    staffingRate: staffingRateMinor / 100,
    staffingUnit: row.staffing_unit,
    paymentTerms: text(row.payment_terms, 500, 'payment terms', true),
    replacementDays: integer(row.replacement_days, 0, 3650, 'replacement days'),
    noticePeriod: text(row.notice_period, 120, 'notice period', true),
    effectiveDate: dateOnly(row.effective_date, 'effective date'),
    expiryDate: dateOnly(row.expiry_date, 'expiry date'),
    annualValue: annualValueMinor / 100,
    currentVersion,
    approvedAt: timestamp(row.approved_at, 'approval time'),
    createdAt: timestamp(row.created_at, 'created time', false),
    updatedAt: timestamp(row.updated_at, 'updated time', false),
    versionCount,
    eventCount,
    latestEventAt: timestamp(row.latest_event_at, 'latest event time'),
    versions,
    history,
  };
  if (record.expiryDate && record.effectiveDate && record.expiryDate < record.effectiveDate) fail('date ordering');
  return { projectionReady: true, record };
}
