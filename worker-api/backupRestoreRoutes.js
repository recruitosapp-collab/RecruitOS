import { readJsonObject } from './readJsonBody.js';
import { authenticateBackupOwner } from './backupRoutes.js';

const MAX_BACKUP_REQUEST_BYTES = 50_500_000;
const MAX_FILE_DATA_URL_CHARS = 22_000_000;
const MAX_LEDGER_ENTRIES = 10_000;
const MAX_BACKUP_ATTACHMENTS = 500;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALL_MODULES = Object.freeze([
  'Dashboard', 'Leads & CRM', 'Agreements', 'Requirements', 'Candidates', 'Interviews',
  'Placements', 'Invoices', 'Documents', 'Collections', 'Recruiters', 'Vendors',
  'Reports', 'AI Assistant', 'Settings',
]);
const WORKSPACE_DATA_FIELDS = Object.freeze([
  'Agreements', 'Placements', 'Invoices', 'Collections', 'Recruiters', 'Vendors',
]);
const DOCUMENT_TYPES = new Set([
  'Client Agreement', 'Vendor Agreement', 'Job Description',
  'Candidate CV', 'Placement Offer Letter', 'Invoice',
]);

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function sameOrigin(request, url) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).origin === url.origin; } catch { return false; }
}

function validLedgerEntry(entry) {
  if (!isRecord(entry)
    || !UUID_PATTERN.test(String(entry.id || ''))
    || !['included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration'].includes(entry.type)
    || !['included', 'purchased', 'admin', 'unmetered'].includes(entry.bucket)
    || !Number.isSafeInteger(entry.creditsDelta)
    || entry.creditsDelta === 0
    || Math.abs(entry.creditsDelta) > 1_000_000
    || typeof entry.month !== 'string'
    || !/^\d{4}-(0[1-9]|1[0-2])$/.test(entry.month)
    || typeof entry.idempotencyKey !== 'string'
    || !entry.idempotencyKey.trim()
    || entry.idempotencyKey.length > 128
    || typeof entry.createdAt !== 'string'
    || !Number.isFinite(Date.parse(entry.createdAt))) return false;

  if (entry.expiresAt != null
    && (typeof entry.expiresAt !== 'string' || !Number.isFinite(Date.parse(entry.expiresAt)))) return false;
  for (const [key, limit] of [['task', 128], ['reason', 300], ['referenceId', 256], ['actorId', 128]]) {
    if (entry[key] != null && (typeof entry[key] !== 'string' || entry[key].length > limit)) return false;
  }
  if (entry.type === 'included_grant' && !(entry.bucket === 'included' && entry.creditsDelta > 0)) return false;
  if (entry.type === 'purchase' && !(entry.bucket === 'purchased' && entry.creditsDelta > 0)) return false;
  if (entry.type === 'usage' && entry.creditsDelta >= 0) return false;
  if (entry.type === 'admin_adjustment' && entry.bucket !== 'admin') return false;
  if (entry.type === 'expiration' && !(['included', 'purchased', 'admin'].includes(entry.bucket) && entry.creditsDelta < 0)) return false;
  return true;
}

function validBackupPayload(payload, actor, tenantId) {
  if (!isRecord(payload)
    || payload.schemaVersion !== 'recruitos-backup-v2'
    || String(payload.tenantId || '').toLowerCase() !== String(tenantId || '').toLowerCase()
    || !UUID_PATTERN.test(String(payload.tenantId || ''))
    || typeof payload.exportedAt !== 'string'
    || !Number.isFinite(Date.parse(payload.exportedAt))
    || !isRecord(payload.workspace)
    || !['clients', 'requirements', 'candidates', 'interviews'].every((key) => Array.isArray(payload.workspace[key]))
    || !isRecord(payload.workspace.workspaceData)
    || !WORKSPACE_DATA_FIELDS.every((key) => Array.isArray(payload.workspace.workspaceData[key]))
    || !Array.isArray(payload.documents)
    || payload.documents.length > 50_000
    || !Array.isArray(payload.roles)
    || payload.roles.length > 100
    || !isRecord(payload.settings)
    || !Array.isArray(payload.aiCreditLedger)
    || payload.aiCreditLedger.length > MAX_LEDGER_ENTRIES
    || !Array.isArray(payload.auditEvents)
    || payload.auditEvents.length > 100_000
    || !Array.isArray(payload.userDirectory)
    || payload.userDirectory.length > 1_000) return false;

  const ownerSnapshot = payload.userDirectory.find((user) =>
    user?.id === actor.id && user.active === true && user.isOwner === true);
  if (!ownerSnapshot) return false;
  if (typeof actor.email === 'string'
    && String(ownerSnapshot.email || '').trim().toLowerCase() !== actor.email.trim().toLowerCase()) return false;

  const documentIds = new Set();
  let privateAttachmentCount = 0;
  for (const document of payload.documents) {
    if (!isRecord(document)
      || (typeof document.id !== 'string' && typeof document.id !== 'number')
      || String(document.id).length === 0
      || typeof document.title !== 'string'
      || !document.title.trim()
      || document.title.length > 500
      || !DOCUMENT_TYPES.has(document.type)) return false;
    const id = String(document.id);
    if (documentIds.has(id)) return false;
    documentIds.add(id);
    if (typeof document.fileData === 'string') privateAttachmentCount += 1;
    if (privateAttachmentCount > MAX_BACKUP_ATTACHMENTS) return false;
    if (Object.hasOwn(document, 'fileData')
      && (typeof document.fileData !== 'string'
        || document.fileData.length > MAX_FILE_DATA_URL_CHARS
        || !/^data:([\w.+-]+\/[\w.+-]+)?;base64,[A-Za-z0-9+/]*={0,2}$/.test(document.fileData))) return false;
    if (document.privateFile === true && typeof document.fileData !== 'string') return false;
  }

  const roleIds = new Set();
  const roleNames = new Set();
  let ownerRoleFound = false;
  for (const role of payload.roles) {
    if (!isRecord(role)
      || typeof role.id !== 'string' || !role.id.trim() || role.id.length > 128
      || typeof role.name !== 'string' || !role.name.trim() || role.name.length > 128
      || !Array.isArray(role.modules)
      || role.modules.some((module) => !ALL_MODULES.includes(module))) return false;
    const name = role.name.toLowerCase();
    if (roleIds.has(role.id) || roleNames.has(name)) return false;
    roleIds.add(role.id);
    roleNames.add(name);
    if (role.id === 'owner') ownerRoleFound = true;
  }
  if (!ownerRoleFound) return false;

  const ledgerKeys = new Set();
  for (const entry of payload.aiCreditLedger) {
    if (!validLedgerEntry(entry) || ledgerKeys.has(entry.idempotencyKey)) return false;
    ledgerKeys.add(entry.idempotencyKey);
  }
  return true;
}

async function cleanupFileIds(files, ids) {
  let pending = 0;
  let removed = 0;
  for (const id of new Set(ids)) {
    if (!UUID_PATTERN.test(String(id || ''))) {
      pending += 1;
      continue;
    }
    try {
      const result = await files.remove(id);
      if (result?.deleted === false && result?.missing !== true) pending += 1;
      else removed += 1;
    } catch {
      pending += 1;
    }
  }
  return { pending, removed };
}

function auditEvent(actor, now) {
  return {
    id: globalThis.crypto.randomUUID(),
    actorId: actor.id,
    actorName: String(actor.name || 'Workspace owner').slice(0, 100),
    action: 'restored',
    entityType: 'Workspace',
    entityId: 'main',
    changedFields: ['workspace', 'documents', 'role_definitions', 'settings', 'ai_credit_ledger'],
    at: new Date(now()).toISOString(),
  };
}

export async function handleBackupRestoreRoute(request, {
  sessions, stores, files, backupIntegrity, tenantId, now = () => Date.now(),
} = {}) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/backup/restore') return json({ error: 'Not found.' }, 404);
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (!sameOrigin(request, url)) return json({ error: 'Origin is not allowed.' }, 403);
  if (!UUID_PATTERN.test(String(tenantId || ''))) return json({ error: 'Preview tenant is not configured.' }, 503);
  if (typeof stores?.restoreWorkspaceBackupWithAudit !== 'function'
    || typeof files?.write !== 'function' || typeof files?.remove !== 'function'
    || typeof backupIntegrity?.verify !== 'function') {
    return json({ error: 'Backup restore dependencies are not ready.' }, 503);
  }

  try {
    const auth = await authenticateBackupOwner(request, { sessions, stores, now });
    if (auth.response) return auth.response;

    const body = await readJsonObject(request, MAX_BACKUP_REQUEST_BYTES);
    if (body.error) return json({ error: body.error }, body.status);
    const backup = body.value?.backup;
    if (!isRecord(backup)) return json({ error: 'A signed RecruitOS backup is required.' }, 400);
    const { integrity, ...payload } = backup;
    if (!validBackupPayload(payload, auth.actor, tenantId)) {
      return json({ error: 'This backup is invalid, incomplete, legacy or belongs to another workspace.' }, 400);
    }

    let verified = false;
    try { verified = await backupIntegrity.verify(payload, integrity); }
    catch { return json({ error: 'Backup signing verification is unavailable.' }, 503); }
    if (verified !== true) return json({ error: 'Backup signature is invalid.' }, 400);

    const [workspaceValue, documentsValue, rolesValue, settingsValue] = await Promise.all([
      stores.readStore('workspace'),
      stores.readStore('documents'),
      stores.readStore('roles'),
      stores.readStore('settings'),
    ]);
    if ((workspaceValue !== null && !isRecord(workspaceValue))
      || (documentsValue !== null && !Array.isArray(documentsValue))
      || (rolesValue !== null && !Array.isArray(rolesValue))
      || (settingsValue !== null && !isRecord(settingsValue))) {
      return json({ error: 'Current workspace stores are unavailable or invalid; nothing was changed.' }, 503);
    }

    const currentDocuments = documentsValue || [];
    const currentSettings = settingsValue || {};
    const restoredSettings = {
      ...payload.settings,
      billing: isRecord(currentSettings.billing) ? currentSettings.billing : {},
    };
    const restoredRoles = payload.roles.map((role) => role.id === 'owner'
      ? { ...role, modules: [...ALL_MODULES], canEdit: true, canManageTeam: true, builtIn: true }
      : { ...role });

    const uploadedFileIds = [];
    const restoredDocuments = [];
    try {
      for (const document of payload.documents) {
        const { fileData, privateFileKey, privateFile, fileSize, mimeType, ...safeDocument } = document;
        if (typeof fileData === 'string') {
          const fileId = globalThis.crypto.randomUUID();
          uploadedFileIds.push(fileId);
          const metadata = await files.write(fileData, fileId);
          if (!metadata || metadata.privateFile !== true || metadata.privateFileKey !== fileId) {
            throw new Error('Private attachment upload returned unexpected metadata.');
          }
          restoredDocuments.push({ ...safeDocument, ...metadata });
        } else {
          restoredDocuments.push(safeDocument);
        }
      }
    } catch {
      const cleanup = await cleanupFileIds(files, uploadedFileIds);
      return json({
        error: 'Private attachments could not be prepared; the workspace was not changed.',
        cleanupPending: cleanup.pending > 0,
      }, 503);
    }

    const event = auditEvent(auth.actor, now);
    let result;
    try {
      result = await stores.restoreWorkspaceBackupWithAudit({
        expectedWorkspace: workspaceValue,
        workspace: payload.workspace,
        expectedDocuments: documentsValue,
        documents: restoredDocuments,
        expectedRoles: rolesValue,
        roles: restoredRoles,
        expectedSettings: settingsValue,
        settings: restoredSettings,
        aiCreditLedger: payload.aiCreditLedger,
        auditEvent: event,
      });
    } catch {
      return json({
        error: 'Restore outcome could not be confirmed. Newly uploaded attachments were retained for safety.',
        restoreOutcomeUnknown: true,
      }, 503);
    }

    if (result?.saved !== true) {
      const cleanup = await cleanupFileIds(files, uploadedFileIds);
      return json({
        error: 'Workspace changed while the backup was being prepared. Reload and retry the restore.',
        cleanupPending: cleanup.pending > 0,
      }, cleanup.pending > 0 ? 503 : 409);
    }

    const retainedFileIds = new Set(restoredDocuments
      .filter((document) => document.privateFile === true)
      .map((document) => String(document.privateFileKey || document.id)));
    const previousFileIds = currentDocuments
      .filter((document) => document?.privateFile === true)
      .map((document) => String(document.privateFileKey || document.id))
      .filter((id) => !retainedFileIds.has(id));
    const cleanup = await cleanupFileIds(files, previousFileIds);

    return json({ ok: true, restoredAt: event.at, cleanupPending: cleanup.pending > 0 });
  } catch {
    return json({ error: 'Workspace backup restore could not be completed.' }, 503);
  }
}
