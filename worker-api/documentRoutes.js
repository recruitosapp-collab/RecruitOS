import { hasCandidateDocumentChanges, normalizeCandidateDocumentLinks } from '../server/candidateDocumentPersistence.js';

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
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) return { error: 'Request is too large.', status: 413 };
  try { return { value: raw ? JSON.parse(raw) : {} }; } catch { return { error: 'Invalid JSON.', status: 400 }; }
}

function roleFor(user, roles) {
  return roles.find((role) => role.id === user.roleId) || roles.find((role) => role.name === user.role) || roles.find((role) => role.id === 'viewer');
}

function roleCan(user, roles, module, action = 'read') {
  const role = roleFor(user, roles);
  if (!role?.modules?.includes(module)) return false;
  if (action === 'read') return true;
  return Boolean(user.isOwner || role.canEdit);
}

function documentAllowed(document, user, roles, action = 'read') {
  const module = documentModule[document?.type];
  return Boolean(module && roleCan(user, roles, module, action));
}

function candidateRetentionMetadataChanged(document, existing) {
  return candidateRetentionFields.some((field) => Object.hasOwn(document, field)
    && JSON.stringify(existing?.[field] ?? null) !== JSON.stringify(document[field] ?? null));
}

function preserveCandidateRetentionFields(document, existing) {
  if (document.type !== 'Candidate CV') return document;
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

function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function candidateCvLinkError(document, existing, candidates = []) {
  if (document?.type !== 'Candidate CV') return '';
  if (document.relatedRecordType != null && document.relatedRecordType !== 'Candidates') {
    return 'Candidate CVs must link to a candidate record, not another record type.';
  }
  if (document.relatedRecordType === 'Candidates' && !String(document.relatedRecordId ?? '').trim()) {
    return 'Candidate CVs must include the linked candidate record ID.';
  }
  if (document.candidateIds != null && (!Array.isArray(document.candidateIds) || document.candidateIds.length > 1)) {
    return 'A candidate CV can link to exactly one candidate.';
  }

  const ids = [
    document.relatedRecordType === 'Candidates' ? document.relatedRecordId : null,
    document.candidateId,
    ...(Array.isArray(document.candidateIds) ? document.candidateIds : []),
  ].filter((id) => id != null).map((id) => String(id).trim()).filter(Boolean);
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length > 1) return 'All candidate CV link fields must reference the same candidate.';

  if (!uniqueIds.length) {
    if (!existing || existing.type !== 'Candidate CV') return 'Link this candidate CV to a candidate profile by record ID.';
    const linkFields = ['relatedRecordType', 'relatedRecordId', 'candidateId', 'candidateIds', 'candidate', 'relatedTo'];
    const linkChanged = linkFields.some((field) => JSON.stringify(existing[field] ?? null) !== JSON.stringify(document[field] ?? null));
    if (linkChanged) return 'A legacy candidate CV cannot change its candidate link until the link is verified by record ID.';
    if (!candidateForDocument(existing, candidates)) return 'Link this legacy CV to one unambiguous candidate before changing it.';
    return '';
  }

  const candidateId = uniqueIds[0];
  const matches = candidates.filter((candidate) => String(candidate?.id) === candidateId);
  if (matches.length !== 1) return 'The linked candidate must exist exactly once in this workspace.';

  if (existing?.type === 'Candidate CV') {
    const previousIds = [
      existing.relatedRecordType === 'Candidates' ? existing.relatedRecordId : null,
      existing.candidateId,
      ...(Array.isArray(existing.candidateIds) ? existing.candidateIds : []),
    ].filter((id) => id != null).map((id) => String(id).trim()).filter(Boolean);
    const previousUniqueIds = [...new Set(previousIds)];
    if (previousUniqueIds.length > 1) return 'The existing candidate CV has conflicting candidate links; resolve them before editing.';
    if (previousUniqueIds.length === 1 && previousUniqueIds[0] !== candidateId) {
      return 'A candidate CV cannot be reassigned to another candidate.';
    }
    if (previousUniqueIds.length === 0) {
      const legacyCandidate = candidateForDocument(existing, candidates);
      if (!legacyCandidate || String(legacyCandidate.id) !== candidateId) {
        return 'The legacy candidate CV link cannot be verified against the selected candidate.';
      }
    }
  }
  return '';
}

function auditEvent(actor, action, entityType, entityId, changedFields = [], at = new Date().toISOString()) {
  return {
    id: globalThis.crypto.randomUUID(),
    actorId: actor.id,
    actorName: actor.name || 'Workspace member',
    action,
    entityType,
    entityId: String(entityId || ''),
    changedFields: [...new Set(changedFields)],
    at,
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
        (previous.fileData !== document.fileData || previous.privateFile !== document.privateFile || previous.fileSize !== document.fileSize) ? ['file'] : [],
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
    protectedDocument.fileSize = existing.fileSize ?? null;
    protectedDocument.mimeType = existing.mimeType ?? null;
    if (existing.contentSha256) protectedDocument.contentSha256 = existing.contentSha256;
    else delete protectedDocument.contentSha256;
  } else {
    if (protectedDocument.privateFile || protectedDocument.privateFileKey) {
      throw new Error('Private document references can only be retained from an existing document.');
    }
    delete protectedDocument.contentSha256;
    delete protectedDocument.fileSize;
    delete protectedDocument.mimeType;
  }
  return protectedDocument;
}

async function secureDocumentList(documents, files) {
  return Promise.all(documents.map((document) => {
    if (document.privateFile && typeof document.fileData === 'string') {
      const { fileData, ...withoutInlineBytes } = document;
      return protectDocumentFile(withoutInlineBytes, document, files);
    }
    return protectDocumentFile(document, document, files);
  }));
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

async function cleanupNewPrivateFiles(previous, next, files) {
  const previousKeys = new Set(previous.filter((document) => document.privateFile).map((document) => String(document.privateFileKey || document.id)));
  const newKeys = [...new Set(next
    .filter((document) => document.privateFile && document.privateFileKey && !previousKeys.has(String(document.privateFileKey)))
    .map((document) => String(document.privateFileKey)))];
  await Promise.allSettled(newKeys.map((key) => files.remove(key)));
}

async function persistDocumentSnapshot({
  stores, expectedDocuments, previousDocuments, nextDocuments, candidates, actor, at, files, auditEvents,
  expectedWorkspace, workspace,
}) {
  let persistedDocuments = nextDocuments;
  const candidateChanged = hasCandidateDocumentChanges(previousDocuments, nextDocuments);
  if (candidateChanged) {
    try {
      persistedDocuments = normalizeCandidateDocumentLinks(nextDocuments, candidates);
    } catch (error) {
      await cleanupNewPrivateFiles(previousDocuments, nextDocuments, files);
      return { error: error.message || 'Candidate CV link is invalid.', status: error.status || 409 };
    }
    if (typeof stores.recordCandidateDocuments !== 'function') {
      await cleanupNewPrivateFiles(previousDocuments, persistedDocuments, files);
      return {
        error: 'Candidate document relational persistence is not installed. Apply the candidate document migration before changing candidate CVs.',
        status: 503,
      };
    }
    try {
      const result = await stores.recordCandidateDocuments({
        expectedDocuments, documents: persistedDocuments, candidates, actor, at, auditEvents, expectedWorkspace, workspace,
      });
      if (!result?.saved) {
        await cleanupNewPrivateFiles(previousDocuments, persistedDocuments, files);
        return { error: 'Candidate documents changed in another request. Reload and retry.', status: 409 };
      }
    } catch (error) {
      await cleanupNewPrivateFiles(previousDocuments, persistedDocuments, files);
      return {
        error: error.status ? error.message : 'Candidate document relational persistence is unavailable. Apply the candidate document migration before changing candidate CVs.',
        status: error.status || 503,
      };
    }
  } else {
    await stores.writeStore('documents', persistedDocuments);
    await persistAudit(stores, auditEvents);
  }

  try {
    await deleteRemovedFiles(previousDocuments, persistedDocuments, files);
    return { ok: true, documents: persistedDocuments, cleanupPending: false };
  } catch {
    return { ok: true, documents: persistedDocuments, cleanupPending: true };
  }
}

async function authenticate(request, sessions, stores, now) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const users = await stores.readStore('users');
  if (users == null) return { fallback: true };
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
  if (auth.fallback) return null;
  if (auth.response) return auth.response;
  const { actor, roles, users } = auth;
  const canEdit = Boolean(roleFor(actor, roles)?.canEdit);

  try {
    const current = await stores.readStore('documents');
    let documents = current == null ? [] : current;
    if (!Array.isArray(documents)) return json({ error: 'Workspace document store is unavailable.' }, 503);

    if (url.pathname === '/api/documents' && request.method === 'GET') {
      if (current !== null && documents.some((document) => typeof document.fileData === 'string')) {
        const secured = await secureDocumentList(documents, files);
        const workspace = await stores.readStore('workspace') ?? {};
        const candidates = Array.isArray(workspace.candidates) ? workspace.candidates : [];
        const auditEvents = documentAuditDiff(documents, secured, actor);
        const saved = await persistDocumentSnapshot({
          stores, expectedDocuments: current, previousDocuments: documents, nextDocuments: secured,
          candidates, actor, at: new Date(now()).toISOString(), files, auditEvents,
          expectedWorkspace: workspace, workspace,
        });
        if (saved.error) return json({ error: saved.error }, saved.status);
        documents = saved.documents;
      }
      const visible = documents.filter((document) => documentAllowed(document, actor, roles));
      return json({ documents: await hydrateDocuments(visible, files), initialized: current !== null });
    }

    if (url.pathname === '/api/documents' && request.method === 'PUT') {
      if (!canEdit) return json({ error: 'This role has read-only access.' }, 403);
      const parsed = await readJson(request);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      if (!Array.isArray(parsed.value.documents)) return json({ error: 'Document list is invalid.' }, 400);
      if (parsed.value.documents.some((document) => typeof document?.fileData === 'string' && document.fileData.length > MAX_FILE_DATA_URL_CHARS)) return json({ error: 'Uploaded file exceeds the 15 MB limit.' }, 413);
      if (parsed.value.documents.some((document) => !existingPrivateReferenceAllowed(document, documents))) return json({ error: 'Private document references can only be retained from an existing document.' }, 400);
      const existingById = new Map(documents.filter((document) => document?.id != null).map((document) => [String(document.id), document]));
      if (parsed.value.documents.some((document) => existingById.has(String(document?.id)) && existingById.get(String(document.id)).type !== document.type)) {
        return json({ error: 'Document type is immutable; create a new document ID for a different document type.' }, 409);
      }
      let candidates = [];
      const writableCandidateDocuments = parsed.value.documents.filter((document) => document?.type === 'Candidate CV' && documentAllowed(document, actor, roles, 'write'));
      if (writableCandidateDocuments.length || (actor.isOwner && documents.some((document) => document?.type === 'Candidate CV'))) {
        const workspace = await stores.readStore('workspace') ?? {};
        if (!Array.isArray(workspace.candidates ?? [])) return json({ error: 'Workspace candidate records are unavailable.' }, 503);
        candidates = workspace.candidates || [];
        for (const document of writableCandidateDocuments) {
          const existing = existingById.get(String(document.id));
          if (existing?.type === 'Candidate CV' && typeof document.fileData === 'string') {
            return json({ error: 'Candidate CV file content is immutable; upload a new document ID for a replacement.' }, 409);
          }
          const linkError = candidateCvLinkError(document, existing, candidates);
          if (linkError) return json({ error: linkError }, 409);
          if (candidateRetentionMetadataChanged(document, existing)) {
            return json({ error: 'Candidate CV retention metadata can only be changed through the retention review action.' }, 400);
          }
        }
      }
      let next;
      if (current == null) {
        const allowed = parsed.value.documents
          .filter((document) => documentAllowed(document, actor, roles, 'write'))
          .map((document) => preserveCandidateRetentionFields(document, null));
        next = await secureDocumentList(allowed, files);
      } else {
        const preserved = documents.filter((document) => !documentAllowed(document, actor, roles, 'write') || (document.type === 'Candidate CV' && !actor.isOwner));
        const allowed = await Promise.all(parsed.value.documents
          .filter((document) => documentAllowed(document, actor, roles, 'write'))
          .map((document) => protectDocumentFile(preserveCandidateRetentionFields(document, existingById.get(String(document.id))), existingById.get(String(document.id)), files)));
        const allowedIds = new Set(allowed.filter((document) => document?.id != null).map((document) => String(document.id)));
        const retained = preserved.filter((document) => !documentAllowed(document, actor, roles, 'write') || !allowedIds.has(String(document.id)));
        next = [...allowed, ...retained];
      }
      const auditEvents = documentAuditDiff(documents, next, actor);
      const saved = await persistDocumentSnapshot({
        stores, expectedDocuments: current, previousDocuments: documents, nextDocuments: next,
        candidates, actor, at: new Date(now()).toISOString(), files, auditEvents,
        expectedWorkspace: (await stores.readStore('workspace')) ?? {}, workspace: (await stores.readStore('workspace')) ?? {},
      });
      if (saved.error) return json({ error: saved.error }, saved.status);
      return json({ ok: true, cleanupPending: saved.cleanupPending === true });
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
      if (existing && existing.type !== document.type) return json({ error: 'Document type is immutable; create a new document ID for a different document type.' }, 409);
      let candidates = [];
      if (document.type === 'Candidate CV') {
        if (existing?.type === 'Candidate CV' && typeof document.fileData === 'string') {
          return json({ error: 'Candidate CV file content is immutable; upload a new document ID for a replacement.' }, 409);
        }
        const workspace = await stores.readStore('workspace') ?? {};
        if (!Array.isArray(workspace.candidates ?? [])) return json({ error: 'Workspace candidate records are unavailable.' }, 503);
        candidates = workspace.candidates || [];
        const linkError = candidateCvLinkError(document, existing, candidates);
        if (linkError) return json({ error: linkError }, 409);
        if (candidateRetentionMetadataChanged(document, existing)) {
          return json({ error: 'Candidate CV retention metadata can only be changed through the retention review action.' }, 400);
        }
      }
      const safe = await protectDocumentFile(preserveCandidateRetentionFields(document, existing), existing, files);
      const next = [safe, ...documents.filter((item) => String(item.id) !== String(document.id))];
      const auditEvents = documentAuditDiff(documents, next, actor);
      const saved = await persistDocumentSnapshot({
        stores, expectedDocuments: current, previousDocuments: documents, nextDocuments: next,
        candidates, actor, at: new Date(now()).toISOString(), files, auditEvents,
        expectedWorkspace: workspace, workspace,
      });
      if (saved.error) return json({ error: saved.error }, saved.status);
      return json({ ok: true, cleanupPending: saved.cleanupPending === true });
    }

    const retentionMatch = url.pathname.match(/^\/api\/documents\/([^/]+)\/retention$/);
    if (retentionMatch && request.method === 'PATCH') {
      const parsed = await readJson(request);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      if (!['Reviewed', 'Review Required'].includes(parsed.value.status)) return json({ error: 'Choose a valid candidate CV review status.' }, 400);
      if (parsed.value.status === 'Reviewed' && !actor.isOwner) return json({ error: 'Only the workspace owner can complete a candidate CV review.' }, 403);
      if (parsed.value.status === 'Review Required' && !roleCan(actor, roles, 'Candidates', 'write')) return json({ error: 'This role cannot manage candidate CV retention.' }, 403);
      const id = decodeURIComponent(retentionMatch[1]);
      const target = documents.find((item) => String(item.id) === id);
      if (!target || target.type !== 'Candidate CV' || !documentAllowed(target, actor, roles, 'write')) return json({ error: 'Candidate CV not found.' }, 404);
      const workspace = await stores.readStore('workspace') ?? {};
      if (!Array.isArray(workspace.candidates ?? [])) return json({ error: 'Workspace candidate records are unavailable.' }, 503);
      if (!candidateForDocument(target, workspace.candidates || [])) return json({ error: 'Link this CV to one unambiguous candidate before recording a retention review.' }, 409);
      const at = new Date(now()).toISOString();
      const updated = {
        ...target, retentionStatus: parsed.value.status, retentionReviewAt: at,
        retentionReviewBy: parsed.value.status === 'Reviewed' ? actor.id : null,
        retentionReason: parsed.value.status === 'Reviewed' ? 'Owner completed review' : parsed.value.reason === 'Candidate consent withdrawn' ? 'Candidate consent withdrawn' : 'Review reopened',
      };
      const next = documents.map((item) => String(item.id) === id ? updated : item);
      const events = documentAuditDiff(documents, next, actor);
      events.push(auditEvent(
        actor,
        parsed.value.status === 'Reviewed'
          ? 'candidate_cv_retention_reviewed'
          : target.retentionStatus === 'Reviewed'
            ? 'candidate_cv_retention_review_reopened'
            : 'candidate_cv_retention_review_requested',
        'Document',
        id,
        ['retentionStatus', 'retentionReviewAt', 'retentionReviewBy', 'retentionReason'],
        at,
      ));
      const saved = await persistDocumentSnapshot({
        stores, expectedDocuments: current, previousDocuments: documents, nextDocuments: next,
        candidates: workspace.candidates || [], actor, at, files, auditEvents: events,
        expectedWorkspace: workspace, workspace,
      });
      if (saved.error) return json({ error: saved.error }, saved.status);
      return json({ document: updated, cleanupPending: saved.cleanupPending === true });
    }

    const documentMatch = url.pathname.match(/^\/api\/documents\/([^/]+)$/);
    if (documentMatch && request.method === 'DELETE') {
      if (!canEdit) return json({ error: 'This role has read-only access.' }, 403);
      const id = decodeURIComponent(documentMatch[1]);
      const target = documents.find((item) => String(item.id) === id);
      if (!target) return json({ error: 'Document not found.' }, 404);
      if (!documentAllowed(target, actor, roles, 'write')) return json({ error: 'This role cannot manage this document type.' }, 403);
      if (target.type === 'Candidate CV') {
        if (!actor.isOwner) return json({ error: 'Only the workspace owner can delete candidate CVs.' }, 403);
        const workspace = await stores.readStore('workspace') ?? {};
        const candidate = candidateForDocument(target, workspace.candidates || []);
        if (!candidate) return json({ error: 'Link this CV to one candidate before deletion.' }, 409);
        const instant = now();
        const today = new Date(instant).toISOString().slice(0, 10);
        if (!validDateOnly(candidate.retentionUntil)) return json({ error: 'Set a valid candidate retention review date before deleting this CV.' }, 409);
        if (candidate.retentionUntil > today) return json({ error: 'The candidate retention review date has not been reached.' }, 409);
        const reviewer = users.find((user) => user.id === target.retentionReviewBy && user.isOwner && user.active === true);
        const reviewedAt = Date.parse(target.retentionReviewAt);
        const auditEvents = await stores.readStore('audit-events') ?? [];
        const hasReviewAudit = Array.isArray(auditEvents) && auditEvents.some((event) =>
          event?.action === 'candidate_cv_retention_reviewed'
          && event.entityType === 'Document'
          && String(event.entityId) === id
          && event.actorId === target.retentionReviewBy
          && event.at === target.retentionReviewAt);
        if (target.retentionStatus !== 'Reviewed' || !reviewer || !Number.isFinite(reviewedAt) || reviewedAt > instant || !hasReviewAudit) {
          return json({ error: 'An active workspace owner must complete an audited server-recorded CV review before deletion.' }, 409);
        }
      }
      const next = documents.filter((item) => String(item.id) !== id);
      const workspace = target.type === 'Candidate CV' ? await stores.readStore('workspace') ?? {} : {};
      const candidates = Array.isArray(workspace.candidates) ? workspace.candidates : [];
      const auditEvents = documentAuditDiff(documents, next, actor);
      const saved = await persistDocumentSnapshot({
        stores, expectedDocuments: current, previousDocuments: documents, nextDocuments: next,
        candidates, actor, at: new Date(now()).toISOString(), files, auditEvents,
      });
      if (saved.error) return json({ error: saved.error }, saved.status);
      return json({ ok: true, cleanupPending: saved.cleanupPending === true });
    }

    return json({ error: 'Not found.' }, 404);
  } catch {
    return json({ error: 'Document operation could not be completed. Try again.' }, 503);
  }
}
