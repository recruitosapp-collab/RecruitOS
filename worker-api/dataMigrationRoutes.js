import { DATA_MIGRATION_ENTITY_TYPES, parseCsv, parseXlsx, serializeCsv, serializeXlsx } from './dataMigrationFormats.js';
import { DATA_MIGRATION_SOURCE_SYSTEMS, resolveDataMigrationFieldMapping } from '../shared/dataMigrationTemplates.js';

const MAX_BODY_BYTES = 420_000;
const MAX_FILE_BYTES = 50_000_000;
const CHUNK_BYTES = 256 * 1024;
const MAX_CHUNKS = 200;
const MAX_IMPORT_RECORDS = 100_000;
const SOURCE_ROW_NUMBER = Symbol('dataMigrationSourceRowNumber');
const MAX_PREVIEW_CHUNK_BYTES = 220_000;
const MAX_ERROR_CHUNK_BYTES = 220_000;
const MAX_ERROR_CHUNK_ITEMS = 500;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isForbiddenField(key, allowAttachmentData = false, entityType = null, root = false) {
  const normalized = String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const attachmentField = /(attachmentdataurl|filedata|filebytes|contentbase64|base64data|binarydata)/.test(normalized);
  if (attachmentField) return !(allowAttachmentData && entityType === 'documents' && root && normalized === 'attachmentdataurl');
  // clients.ownerId is a business link to a RecruitOS recruiter record, not an
  // authentication owner/user identity. Keep this exception entity- and root-scoped.
  const sourceKey = String(key || '').trim();
  if (entityType === 'clients' && root
    && (sourceKey === 'ownerId' || sourceKey.toLowerCase() === 'recruiter owner id')) return false;
  const exactProtectedIds = new Set(['agencyid','organizationid','orgid','tenantuserid','tenantuuid','workspaceuuid','useruuid','actoruserid','actoruuid','owneruserid','owneruuid','membershipid','roleid','rolekey','userroleid','userrolekey','ownerroleid','ownerrolekey','assigneeid']);
  return exactProtectedIds.has(normalized)
    || /(password|passhash|salt|session|token|jwt|cookie|apikey|credential|authorization|privatekey|servicerolekey|servicekey|supabasekey|accesskey|signingkey|encryptionkey|privatefilekey|privatefileurl|signedurl|fileurl|downloadurl|storageurl|objectkey|filepath|documentpath|storagepath|tenantid|userid|workspaceid|actorid|ownerid|createdby|updatedby|assignedtouserid|isowner|permissions|membership|platformadmin)/.test(normalized)
    || normalized === 'secret' || normalized.endsWith('secret') || normalized.includes('secretkey');
}
const RELATIONSHIP_FIELDS = {
  clientId: 'clients', candidateId: 'candidates', requirementId: 'requirements',
  recruiterId: 'recruiters', assignedRecruiterId: 'recruiters', accountManagerId: 'recruiters',
  ownerId: 'recruiters', vendorId: 'vendors', agreementId: 'agreements',
  invoiceId: 'invoices', placementId: 'placements', submissionId: 'submissions',
  interviewId: 'interviews', documentId: 'documents', replacementPlacementId: 'placements',
};
const RELATED_TYPE_MAP = {
  client: 'clients', clients: 'clients', candidate: 'candidates', candidates: 'candidates',
  requirement: 'requirements', requirements: 'requirements', recruiter: 'recruiters',
  recruiters: 'recruiters', vendor: 'vendors', vendors: 'vendors', agreement: 'agreements',
  agreements: 'agreements', invoice: 'invoices', invoices: 'invoices', placement: 'placements',
  placements: 'placements', interview: 'interviews', interviews: 'interviews', document: 'documents',
  documents: 'documents', submission: 'submissions', submissions: 'submissions',
};

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request, name) {
  const item = String(request.headers.get('cookie') || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

function validOrigin(request, url) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try { return new URL(origin).origin === url.origin; } catch { return false; }
}

async function readBoundedJson(request, limit = MAX_BODY_BYTES) {
  const length = request.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) return { error: 'Request body exceeds the data migration limit.', status: 413 };
  const reader = request.body?.getReader();
  if (!reader) return { value: {} };
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      const bytes = part.value instanceof Uint8Array ? part.value : new Uint8Array(part.value);
      total += bytes.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => {});
        return { error: 'Request body exceeds the data migration limit.', status: 413 };
      }
      chunks.push(bytes);
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }
  const all = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.length; }
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(all); }
  catch { return { error: 'Request body is not valid UTF-8.', status: 400 }; }
  try {
    const value = text ? JSON.parse(text) : {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'Request body must be a JSON object.', status: 400 };
    return { value };
  } catch { return { error: 'Request body contains invalid JSON.', status: 400 }; }
}

async function authenticateOwner(request, sessions, stores, now) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  let users;
  try { users = await stores.readStore('users'); } catch { return { response: json({ error: 'Workspace user store is unavailable.' }, 503) }; }
  if (!Array.isArray(users)) return { response: json({ error: 'Workspace user store is unavailable.' }, 503) };
  let session;
  try { session = await sessions.get(token); } catch { return { response: json({ error: 'Session could not be verified.' }, 503) }; }
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return { response: json({ error: 'Sign in required.' }, 401) };
  const actor = users.find((user) => user.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token).catch(() => {});
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  if (actor.isOwner !== true) return { response: json({ error: 'Only the workspace owner can manage data migration jobs.' }, 403) };
  return { actor };
}

function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}';
}

async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
}

function normalizeSourceManifest(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some((key) => !['totalBytes','chunkCount','chunkSha256s','sha256'].includes(key))) return null;
  const { totalBytes, chunkCount, chunkSha256s, sha256: digest } = value;
  if (!Number.isSafeInteger(totalBytes) || totalBytes < 1 || totalBytes > MAX_FILE_BYTES
    || !Number.isInteger(chunkCount) || chunkCount < 1 || chunkCount > MAX_CHUNKS
    || chunkCount !== Math.ceil(totalBytes / CHUNK_BYTES)
    || !Array.isArray(chunkSha256s) || chunkSha256s.length !== chunkCount
    || chunkSha256s.some((item) => typeof item !== 'string' || !/^[0-9a-f]{64}$/.test(item))
    || typeof digest !== 'string' || !/^[0-9a-f]{64}$/.test(digest)) return null;
  return { totalBytes, chunkCount, chunkSha256s: [...chunkSha256s], sha256: digest };
}

function toBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
}

function fromBase64(value) {
  if (typeof value !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw new Error('Chunk base64 is not canonical.');
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function concatBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  if (total > MAX_FILE_BYTES) throw new Error('Import file exceeds the 50 MB limit.');
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}

function stripSensitive(value, entityType = null, depth = 0) {
  if (Array.isArray(value)) return value.map((item) => stripSensitive(item, entityType, depth + 1));
  if (!value || typeof value !== 'object') return value;
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (isForbiddenField(key, false, entityType, depth === 0)) continue;
    result[key] = stripSensitive(item, entityType, depth + 1);
  }
  return result;
}

function rejectSensitive(value, path = 'record', depth = 0, allowAttachmentData = false, entityType = null) {
  if (depth > 32) throw new Error('Imported record nesting exceeds the supported depth.');
  if (Array.isArray(value)) {
    value.forEach((item, index) => rejectSensitive(item, path + '[' + index + ']', depth + 1, allowAttachmentData, entityType));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, item] of Object.entries(value)) {
    if (isForbiddenField(key, allowAttachmentData, entityType, depth === 0)) throw new Error('Sensitive credential/session or attachment field is not authorized: ' + path + '.' + key);
    rejectSensitive(item, path + '.' + key, depth + 1, allowAttachmentData, entityType);
  }
}

function workspaceDefaults(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const workspaceData = source.workspaceData && typeof source.workspaceData === 'object' && !Array.isArray(source.workspaceData) ? source.workspaceData : {};
  return {
    ...source,
    clients: Array.isArray(source.clients) ? source.clients : [],
    requirements: Array.isArray(source.requirements) ? source.requirements : [],
    candidates: Array.isArray(source.candidates) ? source.candidates : [],
    interviews: Array.isArray(source.interviews) ? source.interviews : [],
    workspaceData: {
      ...workspaceData,
      Agreements: Array.isArray(workspaceData.Agreements) ? workspaceData.Agreements : [],
      Placements: Array.isArray(workspaceData.Placements) ? workspaceData.Placements : [],
      Invoices: Array.isArray(workspaceData.Invoices) ? workspaceData.Invoices : [],
      Collections: Array.isArray(workspaceData.Collections) ? workspaceData.Collections : [],
      Recruiters: Array.isArray(workspaceData.Recruiters) ? workspaceData.Recruiters : [],
      Vendors: Array.isArray(workspaceData.Vendors) ? workspaceData.Vendors : [],
    },
  };
}

function mergeSubmissionRows(rows) {
  const merged = [];
  const indexes = new Map();
  for (const record of rows) {
    const id = recordId(record);
    if (!id) {
      merged.push(record);
      continue;
    }
    const existingIndex = indexes.get(id);
    if (existingIndex === undefined) {
      indexes.set(id, merged.length);
      merged.push(record);
      continue;
    }
    const combined = { ...merged[existingIndex] };
    for (const [field, value] of Object.entries(record || {})) {
      if (value === undefined || value === null || value === '') continue;
      const current = combined[field];
      if (current === undefined || current === null || current === '') {
        combined[field] = value;
      } else if (canonicalJson(current) !== canonicalJson(value)) {
        throw new Error('Conflicting duplicate submission ID: ' + id + '.');
      }
    }
    merged[existingIndex] = combined;
  }
  return merged;
}

function getRows(workspace, documents, entityType) {
  const normalized = workspaceDefaults(workspace);
  if (entityType === 'submissions') {
    const topLevel = Array.isArray(normalized.submissions) ? normalized.submissions : [];
    const nested = normalized.candidates.flatMap((candidate) => (
      Array.isArray(candidate?.submissions)
        ? candidate.submissions.map((submission) => ({
          ...submission,
          candidateId: submission?.candidateId || candidate.id,
        }))
        : []
    ));
    return mergeSubmissionRows([...topLevel, ...nested]);
  }
  if (['clients','requirements','candidates','interviews'].includes(entityType)) return normalized[entityType];
  if (entityType === 'documents') return Array.isArray(documents) ? documents : [];
  const key = entityType[0].toUpperCase() + entityType.slice(1);
  return normalized.workspaceData[key] || [];
}

function setRows(workspace, entityType, rows) {
  const next = workspaceDefaults(workspace);
  if (entityType === 'submissions') {
    next.submissions = rows;
    next.candidates = next.candidates.map((candidate) => {
      if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.submissions)) return candidate;
      const normalized = { ...candidate };
      delete normalized.submissions;
      return normalized;
    });
  } else if (['clients','requirements','candidates','interviews'].includes(entityType)) {
    next[entityType] = rows;
  } else {
    const key = entityType[0].toUpperCase() + entityType.slice(1);
    next.workspaceData[key] = rows;
  }
  return next;
}

function duplicateKey(entityType, record) {
  const value = (item) => String(item ?? '').trim().toLowerCase();
  if (entityType === 'candidates') return value(record.email) || value(record.phone).replace(/\D/g, '');
  if (entityType === 'clients') return value(record.gstin) || (value(record.company) && value(record.email) ? value(record.company) + '|' + value(record.email) : '');
  if (entityType === 'requirements') return value(record.title) && value(record.clientId) ? value(record.title) + '|' + value(record.clientId) : '';
  if (entityType === 'documents') return value(record.id) || (value(record.title) && value(record.relatedTo) ? value(record.title) + '|' + value(record.relatedTo) : '');
  return value(record.id);
}

// Candidate identity has two independent matching signals. Prefer neither: an email
// match must not hide a phone match (or vice versa) when the source contains both.
function duplicateKeys(entityType, record) {
  if (entityType === 'candidates') {
    const email = String(record.email ?? '').trim().toLowerCase();
    const phone = String(record.phone ?? '').replace(/\D/g, '');
    return [
      ...(email ? ['email:' + email] : []),
      ...(phone ? ['phone:' + phone] : []),
    ];
  }
  const key = duplicateKey(entityType, record);
  return key ? [key] : [];
}
function recordId(record) {
  return record?.id === undefined || record?.id === null ? '' : String(record.id);
}

function makeRecord(raw, mapping, sourceSystem, preserveId = false, allowAttachmentData = false, entityType = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Each imported row must be an object.');
  rejectSensitive(raw, 'record', 0, allowAttachmentData, entityType);
  const recordJson = raw.record_json || raw.recordJson;
  const recordJsonPresent = typeof recordJson === 'string' && recordJson.trim().length > 0;
  const relationshipIdFields = new Set(Object.keys(RELATIONSHIP_FIELDS));
  let result = {};
  if (recordJsonPresent) {
    const text = recordJson.startsWith('json:') ? recordJson.slice(5) : recordJson;
    try { result = JSON.parse(text); } catch { throw new Error('record_json is not valid JSON.'); }
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('record_json must contain an object.');
    rejectSensitive(result, 'record_json', 0, allowAttachmentData, entityType);
  }
  for (const [source, value] of Object.entries(raw)) {
    if (source === 'record_json' || source === 'recordJson') continue;
    const explicitMapping = Object.prototype.hasOwnProperty.call(mapping || {}, source);
    const target = mapping?.[source] || source.replace(/[_\s-]+([a-z0-9])/gi, (_, letter) => letter.toUpperCase());
    if (recordJsonPresent && !explicitMapping && (target === 'id' || relationshipIdFields.has(target)) && Object.prototype.hasOwnProperty.call(result, target)) continue;
    if (!/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(target)) throw new Error('Mapped field ' + source + ' has an invalid RecruitOS field name.');
    if (isForbiddenField(target, allowAttachmentData, entityType, true)) throw new Error('Credential/session or attachment fields cannot be imported without authorization.');
    if (value === '' || value === undefined) continue;
    let normalized = value;
    if (typeof value === 'string' && value.startsWith('json:')) {
      try { normalized = JSON.parse(value.slice(5)); } catch { throw new Error('Mapped JSON field ' + source + ' is invalid.'); }
    }
    result[target] = normalized;
  }
  const hasExternalId = result.externalId !== undefined && result.externalId !== null;
  if (hasExternalId && (!['string','number'].includes(typeof result.externalId)
    || !String(result.externalId).trim() || String(result.externalId).length > 128
    || /[\u0000-\u001f]/.test(String(result.externalId)))) {
    throw new Error('Imported external record ID is invalid.');
  }
  const hasId = result.id !== undefined && result.id !== null && String(result.id).trim() !== '';
  const stableId = hasId ? result.id : result.externalId;
  if (stableId !== undefined && stableId !== null
    && (!['string','number'].includes(typeof stableId) || !String(stableId).trim()
      || String(stableId).length > 128 || /[\u0000-\u001f]/.test(String(stableId)))) {
    throw new Error('Imported stable record ID is invalid.');
  }
  if (!hasId) result.id = hasExternalId ? String(result.externalId) : crypto.randomUUID();
  else if (!preserveId && !recordJsonPresent) result.id = String(result.id);
  if (!result.recordCode) result.recordCode = 'IMP-' + String(result.id).replace(/[^a-z0-9]/gi, '').slice(0, 10).toUpperCase();
  result.externalRefs = {
    ...(result.externalRefs && typeof result.externalRefs === 'object' ? result.externalRefs : {}),
    [sourceSystem || 'generic']: String(result.externalId || result.id),
  };
  delete result.externalId;
  rejectSensitive(result, 'record', 0, allowAttachmentData, entityType);
  return result;
}

function validateArchiveProvenance(source, isPreview) {
  const allowedKeys = new Set(['system','environment']);
  if (source?.system !== 'RecruitOS' || !['preview','production'].includes(source?.environment)
    || Object.keys(source || {}).some((key) => !allowedKeys.has(key))) {
    throw new Error('RecruitOS archive provenance is invalid or contains a protected tenant/user/actor identifier.');
  }
  const targetEnvironment = isPreview ? 'preview' : 'production';
  if (source.environment !== targetEnvironment) {
    const previewToProduction = source.environment === 'preview' && targetEnvironment === 'production';
    const error = new Error(previewToProduction
      ? 'Preview tenant archives cannot be imported into a production Worker.'
      : 'Production tenant archives cannot be imported into a Preview Worker.');
    error.status = 403;
    error.code = previewToProduction
      ? 'PREVIEW_ARCHIVE_TO_PRODUCTION_BLOCKED'
      : 'PRODUCTION_ARCHIVE_TO_PREVIEW_BLOCKED';
    throw error;
  }
}

function normalizeArchiveRecords(parsed, job) {
  if (parsed?.archiveType === 'recruitos-data-archive') {
    if (parsed.schemaVersion !== '1.0.0' || !parsed.source || !parsed.records || typeof parsed.records !== 'object') throw new Error('RecruitOS archive schema version is unsupported.');
    const records = { ...parsed.records };
    const documents = Array.isArray(parsed.documents) ? parsed.documents : (Array.isArray(records.documents) ? records.documents : []);
    delete records.documents;
    return { records, documents, source: parsed.source };
  }
  const source = parsed?.records && typeof parsed.records === 'object' ? parsed.records
    : parsed?.entityType && Array.isArray(parsed.rows) ? { [parsed.entityType]: parsed.rows } : null;
  if (!source) throw new Error('JSON import must contain a records object or a generic entityType/rows template.');
  const records = { ...source };
  const documents = Array.isArray(parsed.documents) ? parsed.documents : (Array.isArray(records.documents) ? records.documents : []);
  delete records.documents;
  return { records, documents, source: { system: job.source_system || 'generic', environment: 'external' } };
}

function mapArchiveRecords(records, documents, mapping, sourceSystem, options = {}, isRecruitOsArchive = false) {
  const normalized = {};
  let totalRows = documents.length;
  for (const [entityType, rows] of Object.entries(records || {})) {
    if (!Array.isArray(rows)) throw new Error('Archive entity ' + entityType + ' must be an array.');
    totalRows += rows.length;
  }
  for (const candidate of Array.isArray(records?.candidates) ? records.candidates : []) {
    totalRows += Array.isArray(candidate?.submissions) ? candidate.submissions.length : 0;
    if (totalRows > MAX_IMPORT_RECORDS) throw new Error('JSON archive exceeds the 100,000 record limit.');
  }
  if (totalRows > MAX_IMPORT_RECORDS) throw new Error('JSON archive exceeds the 100,000 record limit.');
  const allowed = new Set([...DATA_MIGRATION_ENTITY_TYPES.filter((value) => value !== 'documents'), 'documents']);
  if (Object.keys(records || {}).some((key) => !allowed.has(key))) throw new Error('JSON import contains unsupported entity collections.');
  const nestedSubmissions = [];
  for (const entityType of DATA_MIGRATION_ENTITY_TYPES.filter((value) => value !== 'documents' && value !== 'submissions')) {
    const rows = records?.[entityType];
    if (rows === undefined) continue;
    if (!Array.isArray(rows)) throw new Error('Archive entity ' + entityType + ' must be an array.');
    const fieldMapping = resolveDataMigrationFieldMapping(sourceSystem, entityType, mapping);
    const mappedRows = rows.map((record) => makeRecord(record, fieldMapping, sourceSystem, true, false, entityType));
    if (entityType === 'candidates') {
      for (const candidate of mappedRows) {
        if (candidate.submissions !== undefined && !Array.isArray(candidate.submissions)) {
          throw new Error('Candidate submissions must be an array.');
        }
        if (!Array.isArray(candidate.submissions)) continue;
        for (const submission of candidate.submissions) {
          if (!submission || typeof submission !== 'object' || Array.isArray(submission)) {
            throw new Error('Nested candidate submissions must be objects.');
          }
          if (submission.candidateId !== undefined && submission.candidateId !== null
            && String(submission.candidateId) !== String(candidate.id)) {
            throw new Error('Nested submission candidateId does not match its parent candidate.');
          }
          nestedSubmissions.push({ ...submission, candidateId: candidate.id });
        }
        delete candidate.submissions;
      }
    }
    normalized[entityType] = mappedRows;
  }
  const topLevelSubmissions = records?.submissions;
  if (topLevelSubmissions !== undefined && !Array.isArray(topLevelSubmissions)) {
    throw new Error('Archive entity submissions must be an array.');
  }
  if (topLevelSubmissions !== undefined || nestedSubmissions.length) {
    const fieldMapping = resolveDataMigrationFieldMapping(sourceSystem, 'submissions', mapping);
    const mappedSubmissions = [
      ...(Array.isArray(topLevelSubmissions) ? topLevelSubmissions : []),
      ...nestedSubmissions,
    ].map((record) => makeRecord(record, fieldMapping, sourceSystem, true, false, 'submissions'));
    // Normalize the legacy nested and current top-level representations before
    // duplicate detection. Identical IDs merge only when populated fields agree;
    // conflicting representations must fail closed instead of silently skipping one.
    normalized.submissions = mergeSubmissionRows(mappedSubmissions);
  }
  if (documents.length) {
    const fieldMapping = resolveDataMigrationFieldMapping(sourceSystem, 'documents', mapping);
    const allowAttachmentData = isRecruitOsArchive && options.includeDocuments === true
      && options.includeAttachments === true && options.confirmSensitiveData === true;
    normalized.documents = documents.map((record) => makeRecord(record, fieldMapping, sourceSystem, true, allowAttachmentData, 'documents'));
  }
  return normalized;
}

function collectTopLevelIds(rows, set) {
  for (const record of Array.isArray(rows) ? rows : []) {
    const id = recordId(record);
    if (id) set.add(id);
  }
}
function collectSubmissionIds(candidates, set) {
  for (const candidate of Array.isArray(candidates) ? candidates : []) collectTopLevelIds(candidate?.submissions, set);
}
function validateRelationships(records, workspace, documents) {
  const existing = {}, incoming = {};
  for (const entityType of DATA_MIGRATION_ENTITY_TYPES) {
    existing[entityType] = new Set();
    incoming[entityType] = new Set();
    collectTopLevelIds(getRows(workspace, documents, entityType), existing[entityType]);
    collectTopLevelIds(records[entityType] || [], incoming[entityType]);
  }
  if (!incoming.submissions.size) collectSubmissionIds(records.candidates || [], incoming.submissions);
  const errors = [];
  const allTypes = DATA_MIGRATION_ENTITY_TYPES;
  function inspect(value, entityType, rowNumber, path) {
    if (Array.isArray(value)) { value.forEach((item,index)=>inspect(item,entityType,rowNumber,path+'['+index+']')); return; }
    if (!value || typeof value !== 'object') return;
    for (const [field, child] of Object.entries(value)) {
      if (field === 'relatedId' && child !== undefined && child !== null && child !== '') {
        const relatedType = RELATED_TYPE_MAP[String(value.relatedType || '').toLowerCase()];
        const relatedId = String(child);
        const matches = allTypes.filter(type=>existing[type].has(relatedId)||incoming[type].has(relatedId));
        const valid = relatedType ? existing[relatedType].has(relatedId)||incoming[relatedType].has(relatedId) : matches.length === 1;
        if (!valid) errors.push({row:rowNumber,entityType,field:path?path+'.relatedId':'relatedId',message:'Related record was not found or its type is ambiguous in this import or workspace.'});
      } else if (RELATIONSHIP_FIELDS[field] && child !== undefined && child !== null && child !== '') {
        const targetType = RELATIONSHIP_FIELDS[field];
        if (!existing[targetType].has(String(child)) && !incoming[targetType].has(String(child))) {
          errors.push({row:rowNumber,entityType,field:path?path+'.'+field:field,message:'Related '+targetType+' record was not found in this import or workspace.'});
        }
      }
      if (child && typeof child === 'object') inspect(child,entityType,rowNumber,path?path+'.'+field:field);
    }
  }
  for (const [entityType, rows] of Object.entries(records)) rows.forEach((record,index)=>inspect(
    record, entityType, record?.[SOURCE_ROW_NUMBER] ?? index + 1, '',
  ));
  return errors;
}

function detectDuplicates(records, workspace, documents) {
  const duplicates = [];
  const accepted = {};
  for (const entityType of DATA_MIGRATION_ENTITY_TYPES) {
    const existingRows = getRows(workspace, documents, entityType);
    const ids = new Set(existingRows.map(recordId).filter(Boolean));
    const keys = new Set(existingRows.flatMap((record) => duplicateKeys(entityType, record)));
    accepted[entityType] = [];
    for (const [index, record] of (records[entityType] || []).entries()) {
      const id = recordId(record);
      const recordKeys = duplicateKeys(entityType, record);
      const matchingKey = recordKeys.find((key) => keys.has(key));
      if ((id && ids.has(id)) || matchingKey) {
        duplicates.push({ row: record?.[SOURCE_ROW_NUMBER] ?? index + 1, entityType, id, duplicateKey: matchingKey || recordKeys[0] || null, action: 'skipped' });
        continue;
      }
      if (id) ids.add(id);
      for (const key of recordKeys) keys.add(key);
      accepted[entityType].push(record);
    }
  }
  return { accepted, duplicates };
}

function encodeDownloadRecord(record, entityType = null) {
  const safe = stripSensitive(record, entityType);
  const result = { ...safe };
  if (result.privateFileKey) delete result.privateFileKey;
  if (result.privateFile === true) result.attachmentAvailable = false;
  return result;
}

function exportRows(workspace, documents, entityType) {
  return getRows(workspace, documents, entityType).map((record) => encodeDownloadRecord(record, entityType));
}

async function assembleChunks(repository, jobId, kind, actorUserId) {
  const chunks = [];
  let after = -1;
  while (true) {
    const batch = await repository.readChunks(jobId, kind, after, 100, actorUserId);
    if (!batch.length) break;
    for (const chunk of batch) chunks.push(chunk);
    after = batch[batch.length - 1].chunkIndex;
    if (batch.length < 100) break;
  }
  chunks.sort((a, b) => a.chunkIndex - b.chunkIndex);
  for (let index = 0; index < chunks.length; index += 1) {
    if (chunks[index].chunkIndex !== index) throw new Error('Migration job chunks are incomplete; resume the upload before continuing.');
  }
  return chunks;
}

async function loadOrCreateAttachmentManifest(repository, jobId, actor, documents) {
  const attachments = documents.filter((document) => typeof document?.attachmentDataUrl === 'string');
  if (!attachments.length) return new Map();
  const expected = new Map();
  for (const document of attachments) {
    const documentId = String(recordId(document) || '').trim();
    if (!documentId || expected.has(documentId)) throw new Error('Attachment import requires unique stable document IDs.');
    expected.set(documentId, {
      documentId,
      checksum: await sha256(new TextEncoder().encode(document.attachmentDataUrl)),
    });
  }

  function parseManifest(chunks) {
    const manifest = new Map();
    const fileKeys = new Set();
    for (const chunk of chunks) {
      if (!Array.isArray(chunk.payload?.items)) throw new Error('Stored attachment manifest is invalid.');
      for (const item of chunk.payload.items) {
        const documentId = String(item?.documentId || '').trim();
        const fileKey = String(item?.fileKey || '').trim().toLowerCase();
        const checksum = String(item?.checksum || '').trim().toLowerCase();
        const source = expected.get(documentId);
        if (!source || source.checksum !== checksum || !UUID_PATTERN.test(fileKey)
          || manifest.has(documentId) || fileKeys.has(fileKey)) {
          throw new Error('Stored attachment manifest does not match the immutable import preview.');
        }
        manifest.set(documentId, { documentId, fileKey, checksum });
        fileKeys.add(fileKey);
      }
    }
    return manifest;
  }

  let chunks = await assembleChunks(repository, jobId, 'attachments', actor.id);
  let manifest = parseManifest(chunks);
  while (manifest.size < expected.size) {
    if (chunks.length >= MAX_CHUNKS) throw new Error('Attachment manifest exceeds the supported 200-page limit.');
    const missing = [...expected.values()].filter((item) => !manifest.has(item.documentId)).slice(0, 500);
    const batch = missing.map((item) => ({ ...item, fileKey: crypto.randomUUID() }));
    const checksum = await sha256(new TextEncoder().encode(canonicalJson(batch)));
    try {
      await repository.appendChunk(jobId, 'attachments', chunks.length, checksum, { items: batch }, actor.id);
    } catch (error) {
      const refreshed = await assembleChunks(repository, jobId, 'attachments', actor.id).catch(() => []);
      if (refreshed.length <= chunks.length) throw error;
    }
    const refreshed = await assembleChunks(repository, jobId, 'attachments', actor.id);
    if (refreshed.length <= chunks.length) throw new Error('Attachment manifest could not be durably resumed.');
    chunks = refreshed;
    manifest = parseManifest(chunks);
  }
  if (manifest.size !== expected.size) throw new Error('Attachment manifest contains unexpected document references.');
  return manifest;
}

async function readAttachmentManifestFileKeys(repository, jobId, actor) {
  const chunks = await assembleChunks(repository, jobId, 'attachments', actor.id);
  const keys = new Set();
  for (const chunk of chunks) {
    for (const item of chunk.payload.items) {
      if (UUID_PATTERN.test(String(item?.fileKey || ''))) keys.add(String(item.fileKey).toLowerCase());
    }
  }
  return [...keys];
}

async function cleanupAttachmentManifest(repository, files, jobId, actor) {
  const fileKeys = await readAttachmentManifestFileKeys(repository, jobId, actor);
  const results = await Promise.allSettled(fileKeys.map((fileKey) => files.remove(fileKey)));
  const failed = results.filter((result) => result.status === 'rejected').length;
  return { attempted: fileKeys.length, removed: fileKeys.length - failed, failed };
}

function splitErrorReport(errors) {
  const parts = []; let current = [];
  for (const error of errors) {
    const candidate = [...current,error];
    const size = new TextEncoder().encode(canonicalJson(candidate)).length;
    if (candidate.length > MAX_ERROR_CHUNK_ITEMS || size > MAX_ERROR_CHUNK_BYTES) {
      if (!current.length) throw new Error('A single validation error exceeds the safe report chunk limit.');
      parts.push(current); current = [error];
      if (new TextEncoder().encode(canonicalJson(current)).length > MAX_ERROR_CHUNK_BYTES) throw new Error('A single validation error exceeds the safe report chunk limit.');
    } else current = candidate;
  }
  if (current.length) parts.push(current);
  if (parts.length > MAX_CHUNKS) throw new Error('Validation error report exceeds the 200-page limit; reduce the import size and preview again.');
  return parts;
}

async function assertExportSnapshotUnchanged(repository, workspaceSnapshot, documentsSnapshot, actorUserId, includeDocuments) {
  const [workspaceCurrent, documentsCurrent] = await Promise.all([
    repository.readStoreSnapshot('workspace', actorUserId),
    includeDocuments
      ? repository.readStoreSnapshot('documents', actorUserId)
      : Promise.resolve(documentsSnapshot),
  ]);
  if ((workspaceCurrent.updatedAt ?? null) !== (workspaceSnapshot.updatedAt ?? null)
    || (includeDocuments && (documentsCurrent.updatedAt ?? null) !== (documentsSnapshot.updatedAt ?? null))) {
    const error = new Error('Workspace or included document data changed while the export was being assembled. Create a new export job to obtain a consistent snapshot.');
    error.status = 409;
    error.code = 'DATA_MIGRATION_EXPORT_SNAPSHOT_STALE';
    throw error;
  }
}

async function buildExport(job, repository, stores, files, isPreview, backupIntegrity, actorUserId) {
  const options = job.options || {};
  const includeDocuments = options.includeDocuments === true;
  const [workspaceSnapshot, documentsSnapshot] = await Promise.all([
    repository.readStoreSnapshot('workspace', actorUserId),
    includeDocuments
      ? repository.readStoreSnapshot('documents', actorUserId)
      : Promise.resolve({ payload: [], updatedAt: null }),
  ]);
  const workspace = workspaceDefaults(workspaceSnapshot.payload);
  const documents = Array.isArray(documentsSnapshot.payload) ? documentsSnapshot.payload : [];
  let bytes;
  let fileName;
  let contentType;
  let recordCount = 0;

  if (options.includeAttachments === true && (options.includeDocuments !== true || options.confirmSensitiveData !== true)) {
    throw new Error('Including document attachments requires explicit sensitive-data confirmation.');
  }

  if (job.format === 'json') {
    const records = {};
    for (const entityType of DATA_MIGRATION_ENTITY_TYPES.filter((value) => value !== 'documents')) {
      records[entityType] = getRows(workspace, documents, entityType).map((record) => {
        const safe = encodeDownloadRecord(record, entityType);
        if (entityType === 'candidates') delete safe.submissions;
        return safe;
      });
      recordCount += records[entityType].length;
    }
    let exportedDocuments = [];
    if (options.includeDocuments === true) {
      exportedDocuments = documents.map((doc) => encodeDownloadRecord(doc, 'documents'));
      if (options.includeAttachments === true) {
        exportedDocuments = await Promise.all(exportedDocuments.map(async (doc, index) => {
          const source = documents[index];
          if (!source.privateFile || !source.privateFileKey) return doc;
          const fileData = await files.read(source.privateFileKey, source.mimeType || 'application/octet-stream');
          return { ...doc, attachmentDataUrl: fileData, attachmentAvailable: true, attachmentMissing: false };
        }));
      }
      recordCount += exportedDocuments.length;
    }
    const archive = {
      archiveType: 'recruitos-data-archive',
      schemaVersion: '1.0.0',
      exportedAt: new Date().toISOString(),
      source: { system: 'RecruitOS', environment: isPreview ? 'preview' : 'production' },
      recordCounts: Object.fromEntries(Object.entries(records).map(([key, value]) => [key, value.length])),
      records,
      documents: exportedDocuments,
      relationshipMode: 'stable-record-ids',
    };
    const integrity = await backupIntegrity.sign(archive);
    bytes = new TextEncoder().encode(JSON.stringify({ ...archive, integrity }));
    fileName = 'RecruitOS-data-archive-v1.json';
    contentType = 'application/json';
  } else {
    if (!job.entity_type || !DATA_MIGRATION_ENTITY_TYPES.includes(job.entity_type) || job.entity_type === 'documents') throw new Error('CSV and XLSX export requires one supported non-document entity type; document metadata requires a signed JSON archive with explicit authorization.');
    const rows = exportRows(workspace, documents, job.entity_type);
    recordCount = rows.length;
    const manifest = { archiveType: 'recruitos-tabular-manifest', schemaVersion: '1.0.0', source: { system: 'RecruitOS', environment: isPreview ? 'preview' : 'production' }, entityType: job.entity_type, exportedAt: new Date().toISOString() };
    const integrity = await backupIntegrity.sign(manifest);
    const tabularRows = [{ __recruitos_meta: JSON.stringify(manifest), __recruitos_integrity: JSON.stringify(integrity) }, ...rows];
    if (job.format === 'csv') {
      bytes = new TextEncoder().encode(serializeCsv(tabularRows));
      fileName = 'RecruitOS-' + job.entity_type + '.csv';
      contentType = 'text/csv;charset=utf-8';
    } else {
      bytes = serializeXlsx(tabularRows);
      fileName = 'RecruitOS-' + job.entity_type + '.xlsx';
      contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    }
  }

  await assertExportSnapshotUnchanged(repository, workspaceSnapshot, documentsSnapshot, actorUserId, includeDocuments);
  if (bytes.length > MAX_FILE_BYTES) throw new Error('Export exceeds the 50 MB artifact limit.');
  const chunks = Math.ceil(bytes.length / CHUNK_BYTES);
  if (chunks > MAX_CHUNKS) throw new Error('Export exceeds the resumable chunk limit.');
  for (let index = 0; index < chunks; index += 1) {
    const part = bytes.slice(index * CHUNK_BYTES, Math.min(bytes.length, (index + 1) * CHUNK_BYTES));
    await repository.appendChunk(job.id, 'artifact', index, await sha256(part), { base64: toBase64(part) }, actorUserId);
  }
  const result = {
    fileName, contentType, totalBytes: bytes.length, sha256: await sha256(bytes),
    chunkCount: chunks, recordCount, entityType: job.entity_type || null,
  };
  await repository.updateJob(job.id, actorUserId, 'completed',
    { artifactChunks: chunks, totalBytes: bytes.length, recordCount },
    [], result, 'export_completed');
  return result;
}

async function verifyTabularManifest(rows, isPreview, backupIntegrity) {
  const first = rows[0]?.record;
  if (!first?.__recruitos_meta) return rows;
  let manifest, integrity;
  try { manifest = JSON.parse(first.__recruitos_meta); integrity = JSON.parse(first.__recruitos_integrity || 'null'); }
  catch { throw new Error('RecruitOS tabular export manifest is invalid.'); }
  let verified = false;
  try { verified = await backupIntegrity.verify(manifest, integrity); } catch { verified = false; }
  if (!verified || manifest?.archiveType !== 'recruitos-tabular-manifest' || manifest.schemaVersion !== '1.0.0') throw new Error('RecruitOS tabular export signature is invalid.');
  validateArchiveProvenance(manifest.source, isPreview);
  return rows.slice(1);
}

function mapTabularRows(rows, job) {
  const records = [];
  const errors = [];
  const mapping = resolveDataMigrationFieldMapping(job.source_system, job.entity_type, job.mapping);
  for (const item of rows) {
    try {
      const record = makeRecord(item.record, mapping, job.source_system, false, false, job.entity_type);
      Object.defineProperty(record, SOURCE_ROW_NUMBER, { value: item.rowNumber, enumerable: false });
      records.push(record);
    } catch (error) {
      errors.push({ row: item.rowNumber, entityType: job.entity_type, message: error.message || 'Invalid row.' });
    }
  }
  return { records, errors };
}

async function parseImport(job, bytes, workspace, documents, isPreview, backupIntegrity) {
  if (job.format === 'csv') {
    const parsed = parseCsv(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!job.entity_type || !DATA_MIGRATION_ENTITY_TYPES.includes(job.entity_type) || job.entity_type === 'documents') throw new Error('CSV import requires a supported non-document entity type; document metadata requires a signed JSON archive with explicit authorization.');
    if (job.options?.includeAttachments === true) throw new Error('CSV cannot carry private attachments; use a signed JSON archive.');
    const rows = await verifyTabularManifest(parsed.records, isPreview, backupIntegrity);
    const mapped = mapTabularRows(rows, job);
    return { records: { [job.entity_type]: mapped.records }, documents: [], rowCount: rows.length, errors: mapped.errors, source: null };
  }
  if (job.format === 'xlsx') {
    const parsed = await parseXlsx(bytes);
    if (!job.entity_type || !DATA_MIGRATION_ENTITY_TYPES.includes(job.entity_type) || job.entity_type === 'documents') throw new Error('XLSX import requires a supported non-document entity type; document metadata requires a signed JSON archive with explicit authorization.');
    if (job.options?.includeAttachments === true) throw new Error('XLSX cannot carry private attachments; use a signed JSON archive.');
    const rows = await verifyTabularManifest(parsed.records, isPreview, backupIntegrity);
    const mapped = mapTabularRows(rows, job);
    return { records: { [job.entity_type]: mapped.records }, documents: [], rowCount: rows.length, errors: mapped.errors, source: null };
  }
  let parsed;
  try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw new Error('JSON import file is invalid or not UTF-8.'); }
  const normalized = normalizeArchiveRecords(parsed, job);
  if (parsed.archiveType === 'recruitos-data-archive') {
    const { integrity, ...payload } = parsed;
    let verified = false;
    try { verified = await backupIntegrity.verify(payload, integrity); } catch { verified = false; }
    if (!verified) throw new Error('RecruitOS archive signature is invalid.');
    validateArchiveProvenance(normalized.source, isPreview);
  }
  if (normalized.documents.length && job.options?.includeDocuments !== true) throw new Error('Importing documents requires explicit document authorization.');
  if (normalized.documents.some((doc) => doc?.attachmentDataUrl) && (job.options?.includeAttachments !== true || job.options?.confirmSensitiveData !== true)) throw new Error('Importing document attachments requires explicit sensitive-data confirmation.');
  const isRecruitOsArchive = parsed.archiveType === 'recruitos-data-archive';
  const records = mapArchiveRecords(normalized.records, normalized.documents, isRecruitOsArchive ? {} : job.mapping, isRecruitOsArchive ? 'RecruitOS' : job.source_system, job.options, isRecruitOsArchive);
  return { records, documents: records.documents || [], rowCount: Object.values(records).reduce((sum, rows) => sum + rows.length, 0), errors: [], source: normalized.source };
}

function makeAuditEvent(actor, job, counts) {
  return {
    id: crypto.randomUUID(),
    actorId: actor.id,
    actorName: actor.name || 'Workspace owner',
    action: 'imported',
    entityType: 'Data migration job',
    entityId: job.id,
    changedFields: Object.keys(counts),
    details: { jobId: job.id, counts },
    at: new Date().toISOString(),
  };
}

/** Owner-only, tenant-scoped and resumable CSV/XLSX/JSON data migration API. */
export async function handleDataMigrationRoute(request, {
  sessions, stores, repository, files, tenantId = '', isPreview = false, backupIntegrity,
  now = () => Date.now(),
} = {}) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/integrations/data-migration' && !url.pathname.startsWith('/api/integrations/data-migration/')) return null;
  const currentTenant = String(tenantId || '').trim().toLowerCase();
  if (!UUID_PATTERN.test(currentTenant) || repository?.tenantId !== currentTenant
    || typeof backupIntegrity?.sign !== 'function' || typeof backupIntegrity?.verify !== 'function') {
    return json({ error: 'Tenant-bound data migration is not configured.', code: 'DATA_MIGRATION_NOT_CONFIGURED' }, 503);
  }
  if (!validOrigin(request, url) || (request.method === 'POST' && !request.headers.get('origin'))) return json({ error: 'A same-origin request is required.' }, 403);
  let auth;
  try { auth = await authenticateOwner(request, sessions, stores, now); }
  catch { return json({ error: 'Data migration access could not be verified.' }, 503); }
  if (auth.response) return auth.response;
  const actor = auth.actor;
  if (typeof repository.assertOwner !== 'function') {
    return json({ error: 'Workspace owner membership verification is unavailable.' }, 503);
  }
  try {
    await repository.assertOwner(actor.id);
  } catch (error) {
    const status = [400, 401, 403].includes(Number(error?.status)) ? 403 : 503;
    return json({
      error: status === 403
        ? 'An active workspace owner membership is required.'
        : 'Workspace owner membership could not be verified.',
    }, status);
  }
  const path = url.pathname;

  if (path === '/api/integrations/data-migration/jobs' && request.method === 'GET') {
    try { return json({ jobs: await repository.listJobs(Number(url.searchParams.get('limit')) || 25, actor.id) }); }
    catch { return json({ error: 'Could not load data migration jobs.' }, 503); }
  }

  if (path === '/api/integrations/data-migration/jobs' && request.method === 'POST') {
    const parsed = await readBoundedJson(request, 32_768);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const body = parsed.value;
    const operation = body.operation;
    const format = body.format;
    const entityType = body.entityType || null;
    const requestedSourceSystem = String(body.sourceSystem || 'generic').trim();
    const sourceSystem = operation === 'export' ? 'generic' : requestedSourceSystem;
    const headerKey = String(request.headers.get('idempotency-key') || '').trim();
    const bodyKey = String(body.idempotencyKey || '').trim();
    const idempotencyKey = headerKey || bodyKey;
    let mapping = body.mapping && typeof body.mapping === 'object' && !Array.isArray(body.mapping) ? body.mapping : {};
    const options = body.options && typeof body.options === 'object' && !Array.isArray(body.options) ? body.options : {};
    const optionKeys = Object.keys(options);
    const booleanOptionKeys = optionKeys.filter((key) => key !== 'sourceManifest');
    const sourceManifest = options.sourceManifest === undefined ? null : normalizeSourceManifest(options.sourceManifest);
    if ((body.mapping !== undefined && (!body.mapping || typeof body.mapping !== 'object' || Array.isArray(body.mapping)))
      || (body.options !== undefined && (!body.options || typeof body.options !== 'object' || Array.isArray(body.options)))
      || optionKeys.some((key) => !['includeDocuments','includeAttachments','confirmSensitiveData','sourceManifest'].includes(key))
      || booleanOptionKeys.some((key) => typeof options[key] !== 'boolean')
      || (options.sourceManifest !== undefined && !sourceManifest)
      || (operation === 'import' && !sourceManifest)
      || (operation === 'export' && options.sourceManifest !== undefined)
      || !['import','export'].includes(operation) || !['csv','xlsx','json'].includes(format)
      || (format !== 'json' && (!entityType || !DATA_MIGRATION_ENTITY_TYPES.includes(entityType)))
      || (entityType && !DATA_MIGRATION_ENTITY_TYPES.includes(entityType))
      || (entityType === 'documents' && (format !== 'json' || options.includeDocuments !== true))
      || !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)
      || (headerKey && bodyKey && headerKey !== bodyKey)
      || (operation === 'import' && !DATA_MIGRATION_SOURCE_SYSTEMS.includes(sourceSystem))
      || (operation === 'export' && requestedSourceSystem && requestedSourceSystem !== 'generic' && requestedSourceSystem !== 'RecruitOS')
      || (format !== 'json' && (options.includeDocuments === true || options.includeAttachments === true))
      || (options.confirmSensitiveData === true && options.includeAttachments !== true)) {
      return json({ error: 'Operation, format, entity type, generic source adapter, options or idempotency key are invalid.' }, 400);
    }
    const mappingEntries = Object.entries(mapping);
    if (mappingEntries.length > 200 || mappingEntries.some(([source, target]) =>
      !source.trim() || source.length > 120 || source === 'record_json' || source === 'recordJson'
      || typeof target !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(target.trim())
      || target === 'record_json' || target === 'recordJson'
      // ownerId is a business relationship only for root-level client records.
      // JSON jobs defer this one target to makeRecord's per-entity check.
      || isForbiddenField(target, false, format === 'json' ? 'clients' : entityType, true))) {
      return json({ error: 'Field mapping contains an invalid or protected source/target field.' }, 400);
    }
    mapping = Object.fromEntries(mappingEntries.map(([source, target]) => [source, target.trim()]));
    if (options.includeAttachments === true && (options.includeDocuments !== true || options.confirmSensitiveData !== true)) {
      return json({ error: 'Attachment export requires explicit document and sensitive-data confirmation.' }, 400);
    }
    if (options.includeAttachments === true && format !== 'json') return json({ error: 'Document attachments are available only in signed JSON archives.' }, 400);
    if (sourceManifest) options.sourceManifest = sourceManifest;
    const requestValue = { operation, format, entityType, sourceSystem, mapping, options };
    const requestHash = await sha256(new TextEncoder().encode(canonicalJson(requestValue)));
    let job;
    try {
      job = await repository.createJob({
        actorUserId: actor.id, operation, format, entityType, sourceSystem, idempotencyKey, requestHash, mapping, options,
      });
    } catch (error) {
      return json({ error: error.message || 'Could not create data migration job.' }, error.status === 409 ? 409 : 503);
    }
    if (operation === 'export' && job.status !== 'completed') {
      try {
        const result = await buildExport(job, repository, stores, files, isPreview, backupIntegrity, actor.id);
        job = await repository.getJob(job.id, actor.id);
        return json({ job, download: result });
      } catch (error) {
        await repository.updateJob(job.id, actor.id, 'failed', job.progress || {}, [{ message: error.message || 'Export failed.' }], {}, 'export_failed').catch(() => {});
        return json({
          error: error.message || 'Export could not be created.',
          code: error.code || 'DATA_MIGRATION_EXPORT_FAILED',
        }, error.status || 400);
      }
    }
    return json({ job, idempotent: job.created === false });
  }

  const match = path.match(/^\/api\/integrations\/data-migration\/jobs\/([0-9a-f-]{36})(?:\/(chunks|preview|commit|download|cancel|events|errors))?$/i);
  if (!match) return json({ error: 'Data migration route was not found.' }, 404);
  const jobId = match[1].toLowerCase();
  const action = match[2] || '';
  let job;
  try { job = await repository.getJob(jobId, actor.id); } catch { return json({ error: 'Could not load data migration job.' }, 503); }
  if (!job || String(job.tenant_id).toLowerCase() !== currentTenant) return json({ error: 'Data migration job was not found.' }, 404);
  if (String(job.actor_user_id) !== String(actor.id) && actor.isOwner !== true) return json({ error: 'Data migration job was not found.' }, 404);
  const jobExpiredByTime = new Date(job.expires_at).getTime() <= now();
  if (jobExpiredByTime && !(action === 'cancel' && request.method === 'POST')) {
    return json({ error: 'Data migration job has expired.' }, 410);
  }

  if (action === 'errors' && request.method === 'GET') {
    if (job.operation !== 'import' || !['previewed','failed'].includes(job.status)) return json({ error: 'Validation errors are available only after an import preview.' }, 409);
    const afterParam = url.searchParams.get('after'), limitParam = url.searchParams.get('limit');
    const after = afterParam === null || afterParam === '' ? -1 : Number(afterParam);
    const limit = limitParam === null || limitParam === '' ? 1 : Number(limitParam);
    if (!Number.isInteger(after) || after < -1 || !Number.isInteger(limit) || limit < 1 || limit > 10) return json({ error: 'Validation error page cursor or limit is invalid.' }, 400);
    const totalErrors = Number(job.progress?.errorRows ?? job.error_report?.length ?? 0);
    const errorChunkCount = Number(job.progress?.errorChunks || 0);
    if (errorChunkCount <= 0) return json({ errors: Array.isArray(job.error_report) ? job.error_report : [], nextAfter: after, done: true, totalErrors });
    try {
      const chunks = await repository.readChunks(job.id, 'errors', after, limit, actor.id);
      let expectedIndex = after + 1; const errors = [];
      for (const chunk of chunks) {
        if (chunk.chunkIndex !== expectedIndex || !Array.isArray(chunk.payload?.items)) throw new Error('Validation error report pages are incomplete.');
        expectedIndex += 1; errors.push(...chunk.payload.items);
      }
      const nextAfter = chunks.length ? chunks[chunks.length - 1].chunkIndex : after;
      const done = chunks.length < limit || nextAfter >= errorChunkCount - 1;
      return json({ errors, nextAfter, done, totalErrors });
    } catch { return json({ error: 'Validation error report page is unavailable.' }, 503); }
  }

  if (action === 'events' && request.method === 'GET') {
    try { return json({ events: await repository.listEvents(job.id, Number(url.searchParams.get('limit')) || 100, actor.id) }); }
    catch { return json({ error: 'Could not load data migration audit history.' }, 503); }
  }

  if (!action && request.method === 'GET') {
    const sourceCount = Number(job.progress?.sourceChunks || 0);
    const artifactCount = Number(job.progress?.artifactChunks || 0);
    return json({
      job,
      uploadedChunkIndexes: Array.from({ length: sourceCount }, (_, index) => index),
      availableArtifactChunks: Array.from({ length: artifactCount }, (_, index) => index),
    });
  }

  if (action === 'chunks' && request.method === 'POST') {
    if (job.operation !== 'import' || !['created','uploading'].includes(job.status)) return json({ error: 'This job is not accepting import chunks.' }, 409);
    const parsed = await readBoundedJson(request, MAX_BODY_BYTES);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const { chunkIndex, contentBase64 } = parsed.value;
    const sourceManifest = normalizeSourceManifest(job.options?.sourceManifest);
    if (!sourceManifest) return json({ error: 'This import job has no valid immutable source manifest. Create a new job before uploading.', code: 'DATA_MIGRATION_SOURCE_MANIFEST_REQUIRED' }, 409);
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= sourceManifest.chunkCount || typeof contentBase64 !== 'string') {
      return json({ error: 'Chunk index or base64 content is invalid for this source manifest.' }, 400);
    }
    const uploadedCount = Number(job.progress?.sourceChunks || 0);
    if (chunkIndex > uploadedCount) {
      return json({ error: 'Upload chunks sequentially so interrupted jobs can resume from the first missing chunk.', code: 'DATA_MIGRATION_SOURCE_CHUNK_OUT_OF_ORDER' }, 409);
    }
    let bytes;
    try { bytes = fromBase64(contentBase64); } catch (error) { return json({ error: error.message }, 400); }
    if (!bytes.length) return json({ error: 'Empty migration chunks are not allowed.' }, 400);
    if (bytes.length > CHUNK_BYTES) return json({ error: 'Each import chunk is limited to 256 KiB.' }, 413);
    const expectedLength = chunkIndex === sourceManifest.chunkCount - 1
      ? sourceManifest.totalBytes - (sourceManifest.chunkCount - 1) * CHUNK_BYTES
      : CHUNK_BYTES;
    if (bytes.length !== expectedLength) return json({ error: 'Chunk byte length does not match the immutable source manifest.' }, 400);
    const checksum = await sha256(bytes);
    if (checksum !== sourceManifest.chunkSha256s[chunkIndex]) {
      return json({ error: 'Chunk checksum does not match the immutable source manifest.', code: 'DATA_MIGRATION_SOURCE_CHUNK_MISMATCH' }, 400);
    }
    if (parsed.value.sha256 && String(parsed.value.sha256).toLowerCase() !== checksum) return json({ error: 'Chunk checksum does not match its content.' }, 400);
    try {
      const result = await repository.appendChunk(job.id, 'source', chunkIndex, checksum, { base64: contentBase64 }, actor.id);
      return json(result, result.duplicate ? 200 : 201);
    } catch (error) { return json({ error: error.message || 'Chunk could not be stored.' }, error.status || 503); }
  }

  if (action === 'preview' && request.method === 'POST') {
    if (job.operation !== 'import' || !['created','uploading'].includes(job.status)) {
      if (job.status === 'previewed') return json({ job, summary: job.result, alreadyPreviewed: true });
      return json({ error: 'This job cannot be previewed.' }, 409);
    }
    const sourceManifest = normalizeSourceManifest(job.options?.sourceManifest);
    if (!sourceManifest) return json({ error: 'This import job has no valid immutable source manifest. Create a new job before previewing.', code: 'DATA_MIGRATION_SOURCE_MANIFEST_REQUIRED' }, 409);
    let sourceChunks;
    try { sourceChunks = await assembleChunks(repository, job.id, 'source', actor.id); }
    catch {
      return json({ error: 'Import chunks are incomplete or out of order. Resume the upload before previewing.', code: 'DATA_MIGRATION_SOURCE_UPLOAD_INCOMPLETE' }, 409);
    }
    if (sourceChunks.length !== sourceManifest.chunkCount) {
      return json({ error: 'Import upload is incomplete. Resume the upload before previewing.', code: 'DATA_MIGRATION_SOURCE_UPLOAD_INCOMPLETE' }, 409);
    }
    try {
      const chunkBytes = sourceChunks.map((chunk) => fromBase64(chunk.payload.base64));
      for (let index = 0; index < chunkBytes.length; index += 1) {
        if (await sha256(chunkBytes[index]) !== sourceManifest.chunkSha256s[index]) {
          throw Object.assign(new Error('Uploaded chunk does not match the immutable source manifest.'), { status: 400, code: 'DATA_MIGRATION_SOURCE_CHUNK_MISMATCH' });
        }
      }
      const bytes = concatBytes(chunkBytes);
      if (bytes.length !== sourceManifest.totalBytes || await sha256(bytes) !== sourceManifest.sha256) {
        throw Object.assign(new Error('Uploaded file does not match the immutable source manifest.'), { status: 400, code: 'DATA_MIGRATION_SOURCE_FILE_MISMATCH' });
      }
      const [workspaceSnapshot, documentsSnapshot] = await Promise.all([
        repository.readStoreSnapshot('workspace', actor.id), repository.readStoreSnapshot('documents', actor.id),
      ]);
      const workspace = workspaceDefaults(workspaceSnapshot.payload);
      const documents = Array.isArray(documentsSnapshot.payload) ? documentsSnapshot.payload : [];
      const parsedImport = await parseImport(job, bytes, workspace, documents, isPreview, backupIntegrity);
      for (const [entityType, rows] of Object.entries(parsedImport.records)) {
        if (!DATA_MIGRATION_ENTITY_TYPES.includes(entityType) || !Array.isArray(rows)) throw new Error('Import contains an unsupported entity type.');
        const allowAttachmentData = entityType === 'documents'
          && job.options?.includeDocuments === true
          && job.options?.includeAttachments === true
          && job.options?.confirmSensitiveData === true;
        rows.forEach((record, index) => rejectSensitive(
          record, 'records.' + entityType + '[' + index + ']', 0, allowAttachmentData, entityType,
        ));
      }
      const { accepted, duplicates } = detectDuplicates(parsedImport.records, workspace, documents);
      const relationshipErrors = validateRelationships(accepted, workspace, documents);
      const errors = [...(parsedImport.errors || []), ...relationshipErrors];
      const items = [];
      for (const [entityType, rows] of Object.entries(accepted)) {
        rows.forEach((record) => items.push({ entityType, record }));
      }
      const previewItems = items;
      const previewParts = [];
      let currentPart = [];
      for (const item of previewItems) {
        const candidate = [...currentPart, item];
        const candidateBytes = new TextEncoder().encode(canonicalJson(candidate)).length;
        if (candidate.length > 100 || candidateBytes > MAX_PREVIEW_CHUNK_BYTES) {
          if (!currentPart.length) throw new Error('A single imported record exceeds the safe preview chunk limit.');
          previewParts.push(currentPart);
          currentPart = [item];
          if (new TextEncoder().encode(canonicalJson(currentPart)).length > MAX_PREVIEW_CHUNK_BYTES) {
            throw new Error('A single imported record exceeds the safe preview chunk limit.');
          }
        } else {
          currentPart = candidate;
        }
      }
      if (currentPart.length) previewParts.push(currentPart);
      const previewChunks = previewParts.length;
      for (let index = 0; index < previewParts.length; index += 1) {
        const part = previewParts[index];
        await repository.appendChunk(job.id, 'preview', index, await sha256(new TextEncoder().encode(canonicalJson(part))), { items: part }, actor.id);
      }
      const errorParts = splitErrorReport(errors);
      for (let index = 0; index < errorParts.length; index += 1) {
        const part = errorParts[index];
        await repository.appendChunk(job.id, 'errors', index,
          await sha256(new TextEncoder().encode(canonicalJson(part))), { items: part }, actor.id);
      }
      const counts = Object.fromEntries(Object.entries(parsedImport.records).map(([key, rows]) => [key, rows.length]));
      const duplicateSamples = duplicates.slice(0, 200).map(({ row, entityType, id, action }) => ({ row, entityType, id, action }));
      const summary = {
        totalRows: parsedImport.rowCount,
        validRows: previewItems.length,
        duplicateRows: duplicates.length,
        errorRows: errors.length,
        counts,
        duplicateSamples,
        duplicatePolicy: 'skip',
        sourceSystem: job.source_system,
        sourceEnvironment: parsedImport.source?.environment || 'external',
        errorChunks: errorParts.length,
      };
      const updated = await repository.updateJob(job.id, actor.id, 'previewed',
        {
          ...summary,
          previewChunks,
          errorChunks: errorParts.length,
          sourceChunks: sourceChunks.length,
          snapshotVersions: {
            workspace: workspaceSnapshot.updatedAt ?? null,
            documents: documentsSnapshot.updatedAt ?? null,
          },
        },
        errors.slice(0, 20), summary, 'import_previewed');
      return json({ job: updated, summary, duplicates: duplicates.slice(0, 200), errors: errors.slice(0, 20) });
    } catch (error) {
      if (error.code === 'DATA_MIGRATION_SOURCE_UPLOAD_INCOMPLETE') {
        return json({ error: error.message, code: error.code }, 409);
      }
      await repository.updateJob(job.id, actor.id, 'failed', job.progress || {}, [{ message: error.message || 'Import preview failed.' }], {}, 'import_preview_failed').catch(() => {});
      return json({ error: error.message || 'Import preview failed.', code: error.code || 'DATA_MIGRATION_PREVIEW_FAILED' }, error.status || 400);
    }
  }

  if (action === 'commit' && request.method === 'POST') {
    if (job.operation !== 'import') return json({ error: 'Only import jobs can be committed.' }, 409);
    if (job.status === 'completed') return json({ job, duplicate: true });
    if (job.status !== 'previewed') return json({ error: 'Preview this import before committing it.' }, 409);
    const parsed = await readBoundedJson(request, 16_384);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    if (parsed.value.confirm !== true) return json({ error: 'Explicit import confirmation is required.' }, 400);
    const validationErrorCount = Number(job.progress?.errorRows ?? job.error_report?.length ?? 0);
    if (validationErrorCount > 0) return json({ error: 'Resolve all validation errors before committing this import.', code: 'DATA_MIGRATION_VALIDATION_ERRORS', errorCount: validationErrorCount, errorReportUrl: '/api/integrations/data-migration/jobs/' + job.id + '/errors' }, 409);

    let attachmentManifestCount = 0;
    let applyStarted = false;
    try {
      const previewChunks = await assembleChunks(repository, job.id, 'preview', actor.id);
      const previewItems = previewChunks.flatMap((chunk) => Array.isArray(chunk.payload.items) ? chunk.payload.items : []);
      if (!previewItems.length && Number(job.progress?.previewChunks || 0) > 0) throw new Error('Import preview chunks are incomplete.');
      const [workspaceSnapshot, documentsSnapshot, auditSnapshot] = await Promise.all([
        repository.readStoreSnapshot('workspace', actor.id),
        repository.readStoreSnapshot('documents', actor.id),
        repository.readStoreSnapshot('audit-events', actor.id),
      ]);
      const previewVersions = job.progress?.snapshotVersions;
      if (!previewVersions
        || previewVersions.workspace !== (workspaceSnapshot.updatedAt ?? null)
        || previewVersions.documents !== (documentsSnapshot.updatedAt ?? null)) {
        const error = new Error('Workspace or document data changed after import preview. Create a fresh import job and run preview again.');
        error.status = 409;
        error.code = 'DATA_MIGRATION_PREVIEW_STALE';
        throw error;
      }
      let workspace = workspaceDefaults(workspaceSnapshot.payload);
      let documents = Array.isArray(documentsSnapshot.payload) ? [...documentsSnapshot.payload] : [];
      const counts = {};
      const seen = {};
      for (const item of previewItems) {
        const entityType = item.entityType;
        if (!DATA_MIGRATION_ENTITY_TYPES.includes(entityType)) throw new Error('Preview contains an unsupported entity type.');
        if (!seen[entityType]) seen[entityType] = [];
        seen[entityType].push(item.record);
      }
      const importedDocuments = seen.documents || [];
      const options = job.options || {};
      const attachmentManifest = await loadOrCreateAttachmentManifest(repository, job.id, actor, importedDocuments);
      attachmentManifestCount = attachmentManifest.size;
      for (const document of importedDocuments) {
        if (document.attachmentDataUrl) {
          if (options.includeAttachments !== true || options.confirmSensitiveData !== true) throw new Error('Document attachment import requires explicit sensitive-data confirmation.');
          const documentId = String(recordId(document) || '').trim();
          const manifestEntry = attachmentManifest.get(documentId);
          if (!manifestEntry) throw new Error('Private attachment is missing its durable migration manifest entry.');
          const metadata = await files.write(document.attachmentDataUrl, manifestEntry.fileKey);
          if (metadata?.privateFile !== true || metadata.privateFileKey !== manifestEntry.fileKey
            || !UUID_PATTERN.test(String(metadata.privateFileKey || ''))) {
            throw new Error('Imported private attachment storage returned invalid metadata.');
          }
          document.privateFile = true;
          document.privateFileKey = metadata.privateFileKey;
          document.fileSize = metadata.fileSize;
          document.mimeType = metadata.mimeType;
          document.attachmentAvailable = true;
          delete document.attachmentMissing;
          delete document.attachmentDataUrl;
        } else if (document.privateFile || document.privateFileKey || document.attachmentAvailable) {
          document.privateFile = false;
          document.attachmentMissing = true;
          delete document.privateFileKey;
          delete document.attachmentAvailable;
        }
      }
      for (const entityType of Object.keys(seen)) {
        if (entityType === 'documents') continue;
        const current = getRows(workspace, documents, entityType);
        const ids = new Set(current.map(recordId));
        const keySet = new Set(current.flatMap((record) => duplicateKeys(entityType, record)));
        const additions = [];
        for (const record of seen[entityType]) {
          const id = recordId(record);
          const recordKeys = duplicateKeys(entityType, record);
          if ((id && ids.has(id)) || recordKeys.some((key) => keySet.has(key))) continue;
          additions.push(record);
          if (id) ids.add(id);
          for (const key of recordKeys) keySet.add(key);
        }
        if (entityType === 'documents') documents = [...documents, ...additions];
        else workspace = setRows(workspace, entityType, [...current, ...additions]);
        counts[entityType] = additions.length;
      }
      if (importedDocuments.length) {
        const ids = new Set(documents.map(recordId));
        const additions = importedDocuments.filter((record) => !ids.has(recordId(record)));
        documents = [...documents, ...additions];
        counts.documents = additions.length;
      }
      const auditEvents = Array.isArray(auditSnapshot.payload) ? [...auditSnapshot.payload] : [];
      auditEvents.push(makeAuditEvent(actor, job, counts));
      const result = { imported: counts, totalImported: Object.values(counts).reduce((sum, value) => sum + value, 0), skippedDuplicates: job.progress?.duplicateRows || 0 };
      applyStarted = true;
      const applied = await repository.applyImport(job.id, actor.id, {
        workspace: workspaceSnapshot, documents: documentsSnapshot, audit: auditSnapshot,
      }, workspace, documents, auditEvents, result);
      if (!applied || applied.status !== 'completed') {
        throw Object.assign(new Error('Import transaction did not confirm completion.'), { code: 'DATA_MIGRATION_COMMIT_OUTCOME_UNKNOWN' });
      }
      return json({ job: applied, result: applied.result || result, duplicate: applied.duplicate === true });
    } catch (error) {
      // Attachment manifests are persisted as encrypted, tenant/job-bound chunks
      // before any object write. Keep them on retryable failures so the same
      // storage IDs can be safely upserted after a Worker restart or lost response.
      let reconciledJob = null;
      if (applyStarted) {
        let reconciliation = null;
        try { reconciliation = await repository.reconcileImportCommit(job.id, actor.id); } catch {}
        reconciledJob = reconciliation?.job || null;
        if (reconciledJob?.status === 'completed') {
          return json({
            job: reconciledJob,
            result: reconciledJob.result || {},
            duplicate: true,
            recoveredCommitResponse: true,
          });
        }
        const settledNonCommit = reconciliation?.settled === true
          && reconciledJob?.operation === 'import'
          && ['previewed','failed','cancelled','expired'].includes(reconciledJob.status);
        if (!settledNonCommit) {
          return json({
            error: 'Import commit outcome could not be confirmed. The encrypted attachment manifest and private objects were retained; retry the same job or cancel it for cleanup.',
            code: 'DATA_MIGRATION_COMMIT_OUTCOME_UNKNOWN',
            jobId: job.id,
            stagedFileCount: attachmentManifestCount,
            attachmentsRetainedForRetry: true,
            observedJobStatus: reconciledJob?.status || null,
          }, 503);
        }
      }
      const retainedFileCount = await readAttachmentManifestFileKeys(repository, job.id, actor)
        .then((keys) => keys.length).catch(() => attachmentManifestCount);
      if (error.code === 'DATA_MIGRATION_PREVIEW_STALE') {
        return json({
          error: error.message,
          code: error.code,
          jobId: job.id,
          stagedFileCount: retainedFileCount,
          attachmentsRetainedForRetry: retainedFileCount > 0,
        }, 409);
      }
      if (error.code === 'DATA_MIGRATION_CONCURRENT_MODIFICATION' || String(error.message || '').includes('changed after import preview')) {
        return json({
          error: 'Workspace data changed during import commit. Create a fresh import job; cancel this job to clean its staged private attachments.',
          code: 'DATA_MIGRATION_CONCURRENT_MODIFICATION',
          jobId: job.id,
          stagedFileCount: retainedFileCount,
          attachmentsRetainedForRetry: retainedFileCount > 0,
        }, 409);
      }
      if (applyStarted && reconciledJob) {
        const code = error.code === 'DATA_MIGRATION_COMMIT_OUTCOME_UNKNOWN'
          ? 'DATA_MIGRATION_COMMIT_NOT_APPLIED' : (error.code || 'DATA_MIGRATION_COMMIT_NOT_APPLIED');
        return json({
          error: 'The import transaction was confirmed not committed. Encrypted attachment manifests and private objects were retained for same-job retry; cancel the job to clean them.',
          code,
          jobId: job.id,
          observedJobStatus: reconciledJob.status,
          stagedFileCount: retainedFileCount,
          attachmentsRetainedForRetry: retainedFileCount > 0,
        }, error.status === 409 ? 409 : error.status === 400 ? 400 : 503);
      }
      if (error.status === 409) return json({ error: error.message, stagedFileCount: retainedFileCount, attachmentsRetainedForRetry: retainedFileCount > 0 }, 409);
      if (error.status === 400) return json({ error: error.message, stagedFileCount: retainedFileCount, attachmentsRetainedForRetry: retainedFileCount > 0 }, 400);
      return json({
        error: error.message || 'Import commit failed.',
        code: 'DATA_MIGRATION_ATTACHMENT_STAGING_RETRYABLE',
        jobId: job.id,
        stagedFileCount: retainedFileCount,
        attachmentsRetainedForRetry: retainedFileCount > 0,
      }, 503);
    }
  }

  if (action === 'download' && request.method === 'GET') {
    if (job.operation !== 'export' || job.status !== 'completed') return json({ error: 'Export artifact is not ready.' }, 409);
    const afterParam = url.searchParams.get('after');
    const requestedAfter = afterParam === null || afterParam === '' ? -1 : Number(afterParam);
    const after = Number.isInteger(requestedAfter) ? Math.max(-1, requestedAfter) : -1;
    try {
      const chunks = await repository.readChunks(job.id, 'artifact', after, 10, actor.id);
      return json({ jobId: job.id, chunks, nextAfter: chunks.length ? chunks[chunks.length - 1].chunkIndex : after, done: chunks.length < 10 });
    } catch { return json({ error: 'Export download chunk is unavailable.' }, 503); }
  }

  if (action === 'cancel' && request.method === 'POST') {
    if (job.status === 'completed') return json({ error: 'Completed migration jobs cannot be cancelled.' }, 409);
    try {
      let updated = job;
      const expiredByTime = jobExpiredByTime;
      if (!['cancelled','expired'].includes(job.status) && !expiredByTime) {
        updated = await repository.updateJob(job.id, actor.id, 'cancelled', job.progress || {}, job.error_report || [], job.result || {}, 'job_cancelled');
      }
      if (updated.progress?.attachmentsCleanedAt) return json({ job: updated, jobExpired: expiredByTime || updated.status === 'expired', attachmentCleanup: { removed: 0, alreadyCleaned: true } });
      const cleanup = await cleanupAttachmentManifest(repository, files, job.id, actor);
      if (cleanup.failed) {
        return json({
          error: 'Migration job was cancelled, but some staged private attachments still need cleanup. Retry cancellation to resume cleanup.',
          code: 'DATA_MIGRATION_FILE_CLEANUP_PENDING',
          cleanupFailed: cleanup.failed,
        }, 503);
      }
      if (updated.status === 'cancelled' && cleanup.attempted > 0
        && Number.isFinite(Date.parse(updated.expires_at)) && Date.parse(updated.expires_at) > Date.now()) {
        updated = await repository.updateJob(
          job.id, actor.id, 'cancelled',
          { ...(updated.progress || {}), attachmentsCleanedAt: new Date().toISOString() },
          updated.error_report || [], updated.result || {}, 'private_attachments_cleaned',
        );
      }
      return json({ job: updated, jobExpired: expiredByTime || updated.status === 'expired', attachmentCleanup: { removed: cleanup.removed } });
    } catch { return json({ error: 'Migration job cancellation or private attachment cleanup failed.' }, 503); }
  }

  return json({ error: 'Method not allowed.' }, 405);
}
