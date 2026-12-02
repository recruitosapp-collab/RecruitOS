import { readJsonObject } from './readJsonBody.js';
import { isWorkspaceOwner, roleCanEdit, roleHasModule } from './authorization.js';
import { withPrivateFileWriteRollback } from './privateFileWriteRollback.js';
const MAX_FILE_DATA_URL_CHARS = 22_000_000;
const MAX_DOCUMENT_BODY_BYTES = 24_000_000;
const candidateRetentionFields = ['retentionStatus', 'retentionReviewAt', 'retentionReviewBy', 'retentionReason'];
const documentModule = {
  'Client Agreement': 'Agreements',
  'Vendor Agreement': 'Vendors',
  'Job Description': 'Requirements',
  'Candidate CV': 'Candidates',
  'Placement Offer Letter': 'Placements',
  Invoice: 'Invoices',
};

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

async function readJson(request, maxBytes = MAX_DOCUMENT_BODY_BYTES) {
  return readJsonObject(request, maxBytes);
}

function roleFor(user, roles) {
  return roles.find((role) => role.id === user.roleId) || roles.find((role) => role.name === user.role) || roles.find((role) => role.id === 'viewer');
}

function roleCan(user, roles, module, action = 'read') {
  const role = roleFor(user, roles);
  if (!roleHasModule(role, module)) return false;
  if (action === 'read') return true;
  return isWorkspaceOwner(user) || roleCanEdit(role);
}

function documentAllowed(document, user, roles, action = 'read') {
  const module = documentModule[document?.type];
  return Boolean(module && roleCan(user, roles, module, action));
}

function validDocumentListItem(document) {
  if (!document || typeof document !== 'object' || Array.isArray(document)) return false;
  const validId = (typeof document.id === 'string' && document.id.trim().length > 0)
    || (typeof document.id === 'number' && Number.isFinite(document.id));
  return validId
    && typeof document.title === 'string'
    && document.title.trim().length > 0
    && typeof document.type === 'string'
    && Object.hasOwn(documentModule, document.type)
    && (document.fileData == null || typeof document.fileData === 'string');
}

function preserveCandidateRetentionFields(document, existing, actor) {
  if (document.type !== 'Candidate CV' || isWorkspaceOwner(actor)) return document;
  const safe = { ...document };
  for (const field of candidateRetentionFields) {
    if (existing && Object.hasOwn(existing, field)) safe[field] = existing[field];
    else delete safe[field];
  }
  return safe;
}

function candidateForDocument(document, candidates = []) {
  const linkedIds = [
    document.relatedRecordType === 'Candidates' ? document.relatedRecordId : null,
    document.candidateId,
    ...(Array.isArray(document.candidateIds) ? document.candidateIds : []),
  ].filter((id) => id != null).map(String);
  const idMatches = candidates.filter((candidate) => linkedIds.includes(String(candidate.id)));
  if (linkedIds.length) return idMatches.length === 1 ? idMatches[0] : null;
  const names = new Set([document.candidate, document.relatedTo].filter(Boolean).map((value) => String(value).trim().toLowerCase()));
  const nameMatches = candidates.filter((candidate) => names.has(String(candidate.name || '').trim().toLowerCase()));
  return nameMatches.length === 1 ? nameMatches[0] : null;
}

function auditEvent(actor, action, entityType, entityId, changedFields = []) {
  return {
    id: globalThis.crypto.randomUUID(),
    actorId: actor.id,
    actorName: actor.name || 'Workspace member',
    action,
    entityType,
    entityId: String(entityId || ''),
    changedFields: [...new Set(changedFields)],
    at: new Date().toISOString(),
  };
}

function documentAuditDiff(before = [], after = [], actor) {
  const oldById = new Map(before.filter((row) => row?.id != null).map((row) => [String(row.id), row]));
  const newById = new Map(after.filter((row) => row?.id != null).map((row) => [String(row.id), row]));
  const events = [];
  const safeFields = ['type', 'relatedRecordType', 'relatedRecordId', 'clientId', 'candidateId', 'vendorId', 'retentionStatus', 'retentionReviewAt', 'retentionReviewBy', 'retentionReason'];
  for (const [id, document] of newById) {
    const previous = oldById.get(id);
    if (!previous) {
      events.push(auditEvent(actor, 'uploaded_or_created', 'Document', id, safeFields.filter((key) => document[key] != null)));
    } else {
      const changed = safeFields.filter((key) => JSON.stringify(previous[key]) !== JSON.stringify(document[key]));
      const fields = [
        ...changed,
        ...(previous.content !== document.content ? ['content'] : []),
        (previous.fileData !== document.fileData || previous.privateFile !== document.privateFile || previous.privateFileKey !== document.privateFileKey || previous.fileSize !== document.fileSize || previous.mimeType !== document.mimeType || previous.fileName !== document.fileName) ? ['file'] : [],
      ].flat();
      if (fields.length) events.push(auditEvent(actor, 'updated', 'Document', id, fields));
    }
  }
  for (const [id] of oldById) if (!newById.has(id)) events.push(auditEvent(actor, 'deleted', 'Document', id, ['type', 'relatedRecordType', 'relatedRecordId']));
  return events;
}

async function persistAudit(stores, events) {
  if (!events.length) return;
  const current = await stores.readStore('audit-events') ?? [];
  if (!Array.isArray(current)) throw new Error('RecruitOS audit store is unavailable.');
  await stores.writeStore('audit-events', [...current, ...events]);
}


function existingPrivateReferenceAllowed(document, documents) {
  if (typeof document.fileData === 'string') return true;
  if (!document.privateFile && !document.privateFileKey) return true;
  return documents.some((existing) => String(existing.id) === String(document.id) && existing.privateFile
    && String(existing.privateFileKey || existing.id) === String(document.privateFileKey || existing.id));
}

async function protectDocumentFile(document, existing, files) {
  const protectedDocument = { ...document };
  if (typeof protectedDocument.fileData === 'string') {
    const metadata = await files.write(protectedDocument.fileData);
    delete protectedDocument.fileData;
    Object.assign(protectedDocument, metadata);
  } else if (existing?.privateFile) {
    protectedDocument.privateFile = true;
    protectedDocument.privateFileKey = existing.privateFileKey || existing.id;
  } else if (protectedDocument.privateFile || protectedDocument.privateFileKey) {
    throw new Error('Private document references can only be retained from an existing document.');
  }
  return protectedDocument;
}

function stableDocumentValue(value) {
  if (Array.isArray(value)) return value.map(stableDocumentValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort()
      .filter((key) => value[key] !== undefined)
      .map((key) => [key, stableDocumentValue(value[key])]));
  }
  return value;
}

function sameDocumentSnapshot(actual, expected) {
  if (actual == null || expected == null) return actual == null && expected == null;
  if (!Array.isArray(actual) || !Array.isArray(expected) || actual.length !== expected.length) return false;
  const actualById = new Map(actual.filter((document) => document?.id != null).map((document) => [String(document.id), document]));
  const expectedById = new Map(expected.filter((document) => document?.id != null).map((document) => [String(document.id), document]));
  if (actualById.size !== actual.length || expectedById.size !== expected.length) return false;
  return [...expectedById].every(([id, document]) => actualById.has(id)
    && JSON.stringify(stableDocumentValue(actualById.get(id))) === JSON.stringify(stableDocumentValue(document)));
}

function documentStoreWriteCommitted(persisted, expected, createdKeys = [], previous = null) {
  const persistedPrivateKeys = new Set(Array.isArray(persisted)
    ? persisted.filter((document) => document?.privateFile).map((document) => String(document.privateFileKey || document.id))
    : []);
  if (sameDocumentSnapshot(persisted, expected) && createdKeys.every((key) => persistedPrivateKeys.has(String(key)))) return true;
  if (sameDocumentSnapshot(persisted, previous)) return false;
  throw new Error('Document persistence outcome is unknown; metadata differs from both the previous and expected snapshots.');
}

async function secureDocumentList(documents, files) {
  const results = await Promise.allSettled(documents.map((document) => protectDocumentFile(document, null, files)));
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
  return results.map((result) => result.value);
}

async function hydrateDocuments(documents, files) {
  return Promise.all(documents.map(async (document) => document.privateFile
    ? { ...document, fileData: await files.read(document.privateFileKey || document.id, document.mimeType) }
    : document));
}

async function deleteRemovedFiles(previous, next, files) {
  const retained = new Set(next.filter((document) => document.privateFile).map((document) => String(document.privateFileKey || document.id)));
  await Promise.all(previous
    .filter((document) => document.privateFile && !retained.has(String(document.privateFileKey || document.id)))
    .map((document) => files.remove(document.privateFileKey || document.id)));
}

async function authenticate(request, sessions, stores, now) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const users = await stores.readStore('users');
  if (users == null) return { response: json({ error: 'Workspace user store is unavailable for Worker-native access.', code: 'WORKER_AUTH_STORE_UNAVAILABLE' }, 503) };
  if (!Array.isArray(users)) return { response: json({ error: 'Workspace user store is unavailable.' }, 503) };
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  const actor = users.find((user) => user.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  const roles = await stores.readStore('roles') ?? [];
  if (!Array.isArray(roles)) return { response: json({ error: 'Workspace role store is unavailable.' }, 503) };
  return { actor, roles, users };
}

/**
 * Worker-native document API. All private files use the tenant-scoped encrypted
 * Supabase Storage adapter; the API never returns object paths or credentials.
 */
export async function handleDocumentRoute(request, { sessions, stores, files, now = () => Date.now() }) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/documents')) return null;

  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }

  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'Document access could not be verified. Try again.' }, 503); }
  if (auth.response) return auth.response;
  const { actor, roles, users } = auth;
  const canEdit = roleCanEdit(roleFor(actor, roles));

  try {
    const current = await stores.readStore('documents');
    const documents = current == null ? [] : current;
    if (!Array.isArray(documents)) return json({ error: 'Workspace document store is unavailable.' }, 503);

    if (url.pathname === '/api/documents' && request.method === 'GET') {
      const visible = documents.filter((document) => documentAllowed(document, actor, roles));
      return json({ documents: await hydrateDocuments(visible, files), initialized: current !== null });
    }

    if (url.pathname === '/api/documents' && request.method === 'PUT') {
      if (!canEdit) return json({ error: 'This role has read-only access.' }, 403);
      const parsed = await readJson(request);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      if (!Array.isArray(parsed.value.documents)) return json({ error: 'Document list is invalid.' }, 400);
      if (parsed.value.documents.some((document) => !validDocumentListItem(document))) return json({ error: 'Document list contains an invalid document record.' }, 400);
      const submittedIds = parsed.value.documents.filter((document) => document?.id != null).map((document) => String(document.id));
      if (new Set(submittedIds).size !== submittedIds.length) return json({ error: 'Document list contains duplicate IDs.' }, 400);
      if (parsed.value.documents.some((document) => typeof document?.fileData === 'string' && document.fileData.length > MAX_FILE_DATA_URL_CHARS)) return json({ error: 'Uploaded file exceeds the 15 MB limit.' }, 413);
      if (parsed.value.documents.some((document) => !existingPrivateReferenceAllowed(document, documents))) return json({ error: 'Private document references can only be retained from an existing document.' }, 400);
      const existingById = new Map(documents.filter((document) => document?.id != null).map((document) => [String(document.id), document]));
      const submittedById = new Map(parsed.value.documents.filter((document) => document?.id != null).map((document) => [String(document.id), document]));
      for (const submitted of parsed.value.documents) {
        const existing = existingById.get(String(submitted.id));
        if (!existing) continue;
        const existingWritable = documentAllowed(existing, actor, roles, 'write');
        const submittedWritable = documentAllowed(submitted, actor, roles, 'write');
        if (existingWritable !== submittedWritable) {
          return json({ error: 'This role cannot change a document across module permissions.' }, 403);
        }
      }
      for (const existing of documents.filter((document) => document?.type === 'Candidate CV')) {
        const submitted = submittedById.get(String(existing.id));
        if (submitted && submitted.type !== 'Candidate CV') return json({ error: 'Candidate CV documents cannot be reclassified; use the retention-reviewed delete workflow.' }, 409);
        if (submitted && !isWorkspaceOwner(actor)) return json({ error: 'Only the workspace owner can replace an existing Candidate CV through the document-list save.' }, 403);
      }
      let expectedNext = null;
      const { next } = await withPrivateFileWriteRollback(files, async (trackedFiles) => {
        let next;
        if (current == null) {
          const allowed = parsed.value.documents.filter((document) => documentAllowed(document, actor, roles, 'write'));
          next = await secureDocumentList(allowed, trackedFiles);
        } else {
          const preserved = documents.filter((document) => !documentAllowed(document, actor, roles, 'write') || (document.type === 'Candidate CV' && !submittedById.has(String(document.id))));
          const protectedResults = await Promise.allSettled(parsed.value.documents
            .filter((document) => documentAllowed(document, actor, roles, 'write'))
            .map((document) => protectDocumentFile(preserveCandidateRetentionFields(document, existingById.get(String(document.id)), actor), existingById.get(String(document.id)), trackedFiles)));
          const failed = protectedResults.find((result) => result.status === 'rejected');
          if (failed) throw failed.reason;
          const allowed = protectedResults.map((result) => result.value);
          const allowedIds = new Set(allowed.filter((document) => document?.id != null).map((document) => String(document.id)));
          const retained = preserved.filter((document) => !documentAllowed(document, actor, roles, 'write') || !allowedIds.has(String(document.id)));
          next = [...allowed, ...retained];
        }
        expectedNext = next;
        await stores.writeStore('documents', next);
        return { next };
      }, async (createdKeys) => {
        const persisted = await stores.readStore('documents');
        return { committed: documentStoreWriteCommitted(persisted, expectedNext, createdKeys, current), value: { next: expectedNext } };
      });
      await deleteRemovedFiles(documents, next, files);
      await persistAudit(stores, documentAuditDiff(documents, next, actor));
      return json({ ok: true });
    }

    if (url.pathname === '/api/documents' && request.method === 'POST') {
      if (!canEdit) return json({ error: 'This role has read-only access.' }, 403);
      const parsed = await readJson(request);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const document = parsed.value.document;
      if (!document || (typeof document.id !== 'string' && typeof document.id !== 'number') || typeof document.title !== 'string') return json({ error: 'Document record is invalid.' }, 400);
      if (!documentAllowed(document, actor, roles, 'write')) return json({ error: 'This role cannot manage this document type.' }, 403);
      if (typeof document.fileData === 'string' && document.fileData.length > MAX_FILE_DATA_URL_CHARS) return json({ error: 'Uploaded file exceeds the 15 MB limit.' }, 413);
      if (!existingPrivateReferenceAllowed(document, documents)) return json({ error: 'Private document references can only be retained from an existing document.' }, 400);
      const existing = documents.find((item) => String(item.id) === String(document.id));
      if (existing && !documentAllowed(existing, actor, roles, 'write')) return json({ error: 'This role cannot manage the existing document type.' }, 403);
      if (existing?.type === 'Candidate CV' && document.type !== 'Candidate CV') return json({ error: 'Candidate CV documents cannot be reclassified; use the retention-reviewed delete workflow.' }, 409);
      if (document.type === 'Candidate CV' && !isWorkspaceOwner(actor) && candidateRetentionFields.some((field) => JSON.stringify(existing?.[field] ?? null) !== JSON.stringify(document[field] ?? null))) {
        return json({ error: 'Only the workspace owner can update candidate CV retention reviews.' }, 403);
      }
      let expectedSafe = null;
      let expectedNext = null;
      const { safe, next } = await withPrivateFileWriteRollback(files, async (trackedFiles) => {
        const safe = await protectDocumentFile(preserveCandidateRetentionFields(document, existing, actor), existing, trackedFiles);
        const next = [safe, ...documents.filter((item) => String(item.id) !== String(document.id))];
        expectedSafe = safe;
        expectedNext = next;
        await stores.writeStore('documents', next);
        return { safe, next };
      }, async (createdKeys) => {
        const persisted = await stores.readStore('documents');
        return { committed: documentStoreWriteCommitted(persisted, expectedNext, createdKeys, current), value: { safe: expectedSafe, next: expectedNext } };
      });
      await deleteRemovedFiles(documents, next, files);
      await persistAudit(stores, documentAuditDiff(documents, next, actor));
      return json({ ok: true });
    }

    const retentionMatch = url.pathname.match(/^\/api\/documents\/([^/]+)\/retention$/);
    if (retentionMatch && request.method === 'PATCH') {
      const parsed = await readJson(request);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      if (!['Reviewed', 'Review Required'].includes(parsed.value.status)) return json({ error: 'Choose a valid candidate CV review status.' }, 400);
      if (parsed.value.status === 'Reviewed' && !isWorkspaceOwner(actor)) return json({ error: 'Only the workspace owner can complete a candidate CV review.' }, 403);
      if (parsed.value.status === 'Review Required' && !roleCan(actor, roles, 'Candidates', 'write')) return json({ error: 'This role cannot manage candidate CV retention.' }, 403);
      const id = decodeURIComponent(retentionMatch[1]);
      const target = documents.find((item) => String(item.id) === id);
      if (!target || target.type !== 'Candidate CV' || !documentAllowed(target, actor, roles, 'write')) return json({ error: 'Candidate CV not found.' }, 404);
      const at = new Date(now()).toISOString();
      const updated = {
        ...target, retentionStatus: parsed.value.status, retentionReviewAt: at,
        retentionReviewBy: parsed.value.status === 'Reviewed' ? actor.id : null,
        retentionReason: parsed.value.status === 'Reviewed' ? 'Owner completed review' : parsed.value.reason === 'Candidate consent withdrawn' ? 'Candidate consent withdrawn' : 'Review reopened',
      };
      const next = documents.map((item) => String(item.id) === id ? updated : item);
      await stores.writeStore('documents', next);
      await persistAudit(stores, documentAuditDiff(documents, next, actor));
      return json({ document: updated });
    }

    const documentMatch = url.pathname.match(/^\/api\/documents\/([^/]+)$/);
    if (documentMatch && request.method === 'DELETE') {
      if (!canEdit) return json({ error: 'This role has read-only access.' }, 403);
      const id = decodeURIComponent(documentMatch[1]);
      const target = documents.find((item) => String(item.id) === id);
      if (!target) return json({ error: 'Document not found.' }, 404);
      if (!documentAllowed(target, actor, roles, 'write')) return json({ error: 'This role cannot manage this document type.' }, 403);
      if (target.type === 'Candidate CV') {
        if (!isWorkspaceOwner(actor)) return json({ error: 'Only the workspace owner can delete candidate CVs.' }, 403);
        const workspace = await stores.readStore('workspace') ?? {};
        const candidate = candidateForDocument(target, workspace.candidates || []);
        if (!candidate) return json({ error: 'Link this CV to one candidate before deletion.' }, 409);
        const today = new Date(now()).toISOString().slice(0, 10);
        if (!candidate.retentionUntil) return json({ error: 'Set the candidate retention review date before deleting this CV.' }, 409);
        if (candidate.retentionUntil > today) return json({ error: 'The candidate retention review date has not been reached.' }, 409);
        const reviewer = users.find((user) => user.id === target.retentionReviewBy && isWorkspaceOwner(user) && user.active === true);
        if (target.retentionStatus !== 'Reviewed' || !reviewer) return json({ error: 'An active workspace owner must review this CV before deletion.' }, 409);
      }
      const next = documents.filter((item) => String(item.id) !== id);
      await stores.writeStore('documents', next);
      await deleteRemovedFiles(documents, next, files);
      await persistAudit(stores, documentAuditDiff(documents, next, actor));
      return json({ ok: true });
    }

    return json({ error: 'Not found.' }, 404);
  } catch (error) {
    if (String(error?.message || '').startsWith('Document persistence outcome is unknown')) {
      return json({
        error: 'Document storage outcome is unknown. Check the document library before retrying.',
        code: 'DOCUMENT_PERSISTENCE_UNKNOWN',
      }, 503);
    }
    return json({ error: 'Document operation could not be completed. Try again.' }, 503);
  }
}
