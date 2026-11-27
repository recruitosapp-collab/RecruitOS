import { createDefaultRoles } from './defaultRoles.js';

const WORKSPACE_ARRAYS = ['clients', 'requirements', 'candidates', 'interviews'];
const WORKSPACE_DATA = ['Agreements', 'Placements', 'Invoices', 'Collections', 'Recruiters', 'Vendors'];
const MODULES = ['Dashboard', 'Leads & CRM', 'Agreements', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Invoices', 'Documents', 'Collections', 'Recruiters', 'Vendors', 'Reports', 'AI Assistant', 'Settings'];
const DOCUMENT_TYPES = new Set(['Client Agreement', 'Vendor Agreement', 'Job Description', 'Candidate CV', 'Placement Offer Letter', 'Invoice']);
const MAX_BACKUP_BYTES = 50_000_000;
const MAX_FILE_DATA_URL_CHARS = 22_000_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeTenantId(value) {
  const tenantId = String(value || '').trim();
  return UUID_PATTERN.test(tenantId) ? tenantId.toLowerCase() : '';
}

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request, name) {
  const item = String(request.headers.get('cookie') || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

async function authenticate(request, sessions, stores, now) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const users = await stores.readStore('users');
  if (users == null) return { fallback: true };
  if (!Array.isArray(users)) return { response: json({ error: 'Workspace user store is unavailable.' }, 503) };
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return { response: json({ error: 'Sign in required.' }, 401) };
  const actor = users.find((user) => user.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  return { actor, users };
}

async function readJson(request) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BACKUP_BYTES) return { error: 'Backup exceeds the 50 MB limit.', status: 413 };
  try {
    const value = raw ? JSON.parse(raw) : {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'JSON body must be an object.', status: 400 };
    return { value };
  } catch { return { error: 'Invalid JSON.', status: 400 }; }
}

function validLedgerEntry(entry) {
  const types = new Set(['included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration']);
  const buckets = new Set(['included', 'purchased', 'admin', 'unmetered']);
  return Boolean(entry && typeof entry === 'object'
    && typeof entry.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(entry.id)
    && types.has(entry.type) && buckets.has(entry.bucket)
    && Number.isInteger(entry.creditsDelta) && entry.creditsDelta !== 0
    && typeof entry.idempotencyKey === 'string' && entry.idempotencyKey.length > 0 && entry.idempotencyKey.length <= 128
    && typeof entry.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(entry.month)
    && (entry.createdAt === undefined || Number.isFinite(Date.parse(entry.createdAt)))
    && (entry.expiresAt === undefined || entry.expiresAt === null || Number.isFinite(Date.parse(entry.expiresAt)))
    && (entry.task === undefined || typeof entry.task === 'string')
    && (entry.referenceId === undefined || typeof entry.referenceId === 'string')
    && (entry.reason === undefined || (typeof entry.reason === 'string' && entry.reason.length <= 300))
    && (entry.actorId === undefined || entry.actorId === null || typeof entry.actorId === 'string'));
}

function validateBackup(payload, users) {
  if (!payload || payload.schemaVersion !== 'recruitos-backup-v2' || !normalizeTenantId(payload.tenantId) || !payload.workspace || typeof payload.workspace !== 'object' || Array.isArray(payload.workspace)) return false;
  if (!WORKSPACE_ARRAYS.every((key) => Array.isArray(payload.workspace[key]))) return false;
  if (!payload.workspace.workspaceData || typeof payload.workspace.workspaceData !== 'object' || Array.isArray(payload.workspace.workspaceData)) return false;
  if (!WORKSPACE_DATA.every((key) => Array.isArray(payload.workspace.workspaceData[key]))) return false;
  if (!Array.isArray(payload.documents) || payload.documents.some((doc) => !doc || !['string', 'number'].includes(typeof doc.id) || typeof doc.title !== 'string' || !DOCUMENT_TYPES.has(doc.type))) return false;
  if (payload.documents.some((doc) => typeof doc.fileData === 'string' && doc.fileData.length > MAX_FILE_DATA_URL_CHARS)) return false;
  if (payload.documents.some((doc) => (doc.privateFile || doc.privateFileKey) && typeof doc.fileData !== 'string')) return false;
  if (!Array.isArray(payload.roles) || !payload.roles.some((role) => role?.id === 'owner')) return false;
  if (payload.settings !== undefined && (!payload.settings || typeof payload.settings !== 'object' || Array.isArray(payload.settings))) return false;
  if (payload.aiCreditLedger !== undefined && (!Array.isArray(payload.aiCreditLedger) || payload.aiCreditLedger.length > 10_000 || payload.aiCreditLedger.some((entry) => !validLedgerEntry(entry)))) return false;
  const roleIds = new Set();
  const roleNames = new Set();
  for (const role of payload.roles) {
    if (!role || typeof role.id !== 'string' || typeof role.name !== 'string' || !Array.isArray(role.modules) || role.modules.some((module) => !MODULES.includes(module))) return false;
    if (roleIds.has(role.id) || roleNames.has(role.name.toLowerCase())) return false;
    roleIds.add(role.id);
    roleNames.add(role.name.toLowerCase());
  }
  return users.every((user) => roleIds.has(user.roleId));
}

function auditEvent(actor, action, entityType, entityId, changedFields, now) {
  return {
    id: globalThis.crypto.randomUUID(),
    actorId: actor.id,
    actorName: actor.name || 'Workspace owner',
    action,
    entityType,
    entityId: String(entityId || ''),
    changedFields,
    at: new Date(now()).toISOString(),
  };
}

async function restoreStore(stores, key, value) {
  if (value === null) {
    if (typeof stores.deleteStore !== 'function') throw new Error('Workspace store rollback is unavailable.');
    await stores.deleteStore(key);
    return;
  }
  await stores.writeStore(key, value);
}

async function stageRestoredDocuments(documents, files, stagedFiles, stageState) {
  // allSettled is deliberate: Promise.all rejects on the first failed upload
  // while sibling uploads may still finish after compensation has started.
  const results = await Promise.allSettled(documents.map(async (doc) => {
    if (typeof doc.fileData !== 'string') return doc;
    let metadata;
    try {
      metadata = await files.write(doc.fileData);
    } catch (error) {
      // A transport failure can occur after Storage accepted the object. The
      // adapter did not return its key, so require manual recovery rather than
      // claiming that every staged object was removed.
      stageState.unresolvedFileStages += 1;
      throw error;
    }
    const privateFileKey = metadata?.privateFileKey;
    if (typeof privateFileKey === 'string' && UUID_PATTERN.test(privateFileKey)) {
      stagedFiles.push(privateFileKey);
    } else {
      stageState.unresolvedFileStages += 1;
    }
    if (!metadata || metadata.privateFile !== true || !UUID_PATTERN.test(String(privateFileKey || ''))) {
      throw new Error('Private document staging returned invalid metadata.');
    }
    const safe = { ...doc, ...metadata };
    delete safe.fileData;
    return safe;
  }));
  const rejected = results.filter((result) => result.status === 'rejected');
  if (rejected.length) throw new Error('One or more private documents could not be staged.');
  return results.map((result) => result.value);
}

async function compensateRestore({ stores, previousValues, touchedStores, stagedFiles, files, unresolvedFileStages, unresolvedLedgerImport }) {
  const storeKeys = [...touchedStores];
  const storeResults = await Promise.allSettled(
    storeKeys.map((key) => restoreStore(stores, key, previousValues[key])),
  );
  const documentsIndex = storeKeys.indexOf('documents');
  const documentsRollbackFailed = documentsIndex >= 0 && storeResults[documentsIndex]?.status === 'rejected';

  // Keep staged files if the documents store could still reference them. A
  // failed/ambiguous documents rollback must not turn a recoverable reference
  // into a dangling pointer by deleting its object.
  const deferredFileCleanup = documentsRollbackFailed ? stagedFiles.length : 0;
  const fileResults = documentsRollbackFailed
    ? []
    : await Promise.allSettled(stagedFiles.map((id) => files.remove(id)));
  const failedCompensations = storeResults.filter((result) => result.status === 'rejected').length
    + fileResults.filter((result) => result.status === 'rejected').length
    + unresolvedFileStages
    + (unresolvedLedgerImport ? 1 : 0);
  return {
    complete: failedCompensations === 0,
    failedCompensations,
    deferredFileCleanup,
    ledgerImportOutcomeUncertain: unresolvedLedgerImport,
  };
}

/** Owner-only backup export and validated restore, preserving user credentials and tenant isolation. */
export async function handleBackupRoute(request, { sessions, stores, files, tenantId = '', backupIntegrity, now = () => Date.now() }) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/backup' && url.pathname !== '/api/backup/restore') return null;
  const currentTenantId = normalizeTenantId(tenantId);
  if (!currentTenantId || typeof backupIntegrity?.sign !== 'function' || typeof backupIntegrity?.verify !== 'function') {
    return json({ error: 'Tenant-bound backup integrity is not configured.', code: 'BACKUP_INTEGRITY_NOT_CONFIGURED' }, 503);
  }
  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }

  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'Backup access could not be verified. Try again.' }, 503); }
  if (auth.fallback) {
    // Once the Worker-native backup route is enabled, a missing tenant user
    // store is a hard configuration failure. Never let a signed backup or
    // restore request fall through to the legacy API origin.
    return json({
      error: 'Workspace user store is unavailable for Worker-native backup access.',
      code: 'BACKUP_AUTH_STORE_UNAVAILABLE',
    }, 503);
  }
  if (auth.response) return auth.response;
  const { actor, users } = auth;
  if (!actor.isOwner) return json({ error: 'Only the workspace owner can manage backups.' }, 403);

  if (request.method === 'GET' && url.pathname === '/api/backup') {
    try {
      const [workspaceValue, documentsValue, rolesValue, settings, auditEvents, aiCreditLedger] = await Promise.all([
        stores.readStore('workspace'), stores.readStore('documents'), stores.readStore('roles'),
        stores.readStore('settings'), stores.readStore('audit-events'), stores.readAiCreditLedger(),
      ]);
      const workspace = workspaceValue || { clients: [], requirements: [], candidates: [], interviews: [], workspaceData: Object.fromEntries(WORKSPACE_DATA.map((key) => [key, []])) };
      const documents = documentsValue || [];
      const roles = rolesValue == null ? createDefaultRoles() : rolesValue;
      if (!Array.isArray(documents) || !Array.isArray(roles) || !Array.isArray(aiCreditLedger)) throw new Error('Workspace backup stores are invalid.');
      const hydrated = await Promise.all(documents.map(async (doc) => doc.privateFile
        ? { ...doc, fileData: await files.read(doc.privateFileKey || doc.id, doc.mimeType) }
        : doc));
      const directory = users.map((user) => {
        const role = roles.find((item) => item.id === user.roleId);
        return {
          id: user.id, name: user.name, email: user.email, role: role?.name || 'Viewer',
          roleId: role?.id || 'viewer', isOwner: Boolean(user.isOwner), reportsToId: user.reportsToId || null,
          permissions: { modules: role?.modules || [], canEdit: Boolean(role?.canEdit), canManageTeam: Boolean(role?.canManageTeam) || Boolean(user.isOwner) },
          active: user.active, createdAt: user.createdAt,
        };
      });
      const backupData = {
        schemaVersion: 'recruitos-backup-v2', tenantId: currentTenantId,
        exportedAt: new Date(now()).toISOString(),
        workspace, documents: hydrated, roles, settings: settings || {}, aiCreditLedger,
        auditEvents: Array.isArray(auditEvents) ? auditEvents : [], userDirectory: directory,
      };
      const integrity = await backupIntegrity.sign(backupData);
      const audit = Array.isArray(auditEvents) ? auditEvents : [];
      await stores.writeStore('audit-events', [...audit, auditEvent(actor, 'exported', 'Workspace backup', 'main', ['workspace', 'documents', 'settings', 'roles', 'audit_history', 'user_directory', 'ai_credit_ledger'], now)]);
      return json({ backup: { ...backupData, integrity } });
    } catch {
      return json({ error: 'Workspace backup could not be created. Try again.' }, 503);
    }
  }

  if (request.method === 'POST' && url.pathname === '/api/backup/restore') {
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const payload = parsed.value.backup;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return json({ error: 'Backup payload is invalid.', code: 'BACKUP_PAYLOAD_INVALID' }, 400);
    }
    if (payload.schemaVersion !== 'recruitos-backup-v2') {
      return json({ error: 'This backup is not tenant-bound or uses an unsupported version. Export a new Worker backup before restoring.', code: 'BACKUP_VERSION_UNSUPPORTED' }, 400);
    }
    const sourceTenantId = normalizeTenantId(payload.tenantId);
    if (!sourceTenantId) return json({ error: 'Backup tenant binding is missing or invalid.', code: 'BACKUP_TENANT_INVALID' }, 400);
    if (sourceTenantId !== currentTenantId) {
      return json({ error: 'This backup belongs to a different workspace.', code: 'BACKUP_TENANT_MISMATCH' }, 403);
    }
    const { integrity, ...backupData } = payload;
    let integrityValid = false;
    try { integrityValid = await backupIntegrity.verify(backupData, integrity); } catch { integrityValid = false; }
    if (!integrityValid) return json({ error: 'Backup integrity verification failed; no workspace data was changed.', code: 'BACKUP_INTEGRITY_INVALID' }, 400);
    if (!validateBackup(backupData, users)) return json({ error: 'This backup is invalid, incomplete, or incompatible with the current workspace.', code: 'BACKUP_PAYLOAD_INVALID' }, 400);

    // Verify the ledger-import RPC before reading/staging restore state. An
    // unapplied migration or missing service-role grant must not begin a restore.
    if (Array.isArray(backupData.aiCreditLedger)) {
      if (typeof stores.importAiCreditLedger !== 'function') {
        return json({ error: 'AI credit ledger restore is not available; no workspace data was changed.', code: 'BACKUP_LEDGER_IMPORT_UNAVAILABLE' }, 503);
      }
      try {
        const readiness = await stores.importAiCreditLedger([]);
        if (!readiness || readiness.imported !== 0 || readiness.skipped !== 0) throw new Error('Unexpected ledger readiness result.');
      } catch {
        return json({ error: 'AI credit ledger restore is not ready; no workspace data was changed.', code: 'BACKUP_LEDGER_IMPORT_UNAVAILABLE' }, 503);
      }
    }

    let previousValues;
    const touchedStores = new Set();
    const stagedFiles = [];
    const stageState = { unresolvedFileStages: 0 };
    let ledgerImportAttempted = false;
    try {
      const [workspace, documents, roles, settings, auditEvents] = await Promise.all([
        stores.readStore('workspace'), stores.readStore('documents'), stores.readStore('roles'),
        stores.readStore('settings'), stores.readStore('audit-events'),
      ]);
      const previousAudit = Array.isArray(auditEvents) ? auditEvents : [];
      previousValues = {
        workspace,
        documents,
        roles,
        settings,
        'audit-events': previousAudit,
      };
      const restoredRoles = backupData.roles.map((role) => role.id === 'owner'
        ? { ...role, modules: MODULES, canEdit: true, canManageTeam: true }
        : role);
      const restoredDocuments = await stageRestoredDocuments(backupData.documents, files, stagedFiles, stageState);
      const restoredSettings = { ...(backupData.settings || settings || {}) };
      restoredSettings.billing = { ...(restoredSettings.billing || {}) };
      if (Array.isArray(backupData.aiCreditLedger)) delete restoredSettings.billing.aiCreditLedger;

      const persistRestoreStore = async (key, value) => {
        // Track before the request: a network failure may happen after the
        // remote write committed, so compensation must include this key.
        touchedStores.add(key);
        await restoreStore(stores, key, value);
      };
      await persistRestoreStore('workspace', backupData.workspace);
      await persistRestoreStore('documents', restoredDocuments);
      await persistRestoreStore('roles', restoredRoles);
      await persistRestoreStore('settings', restoredSettings);
      await persistRestoreStore('audit-events', [...previousValues['audit-events'], auditEvent(actor, 'restored', 'Workspace', 'main', ['workspace', 'documents', 'role_definitions', 'ai_credit_ledger'], now)]);
      if (Array.isArray(backupData.aiCreditLedger)) {
        if (typeof stores.importAiCreditLedger !== 'function') throw new Error('AI credit ledger restore is not available.');
        // The RPC is atomic and append-only, but a lost HTTP response can make
        // its commit outcome unknowable. Never report a full rollback then.
        ledgerImportAttempted = true;
        await stores.importAiCreditLedger(backupData.aiCreditLedger);
      }

      const retained = new Set(restoredDocuments.filter((doc) => doc.privateFile).map((doc) => String(doc.privateFileKey || doc.id)));
      const supersededFiles = (Array.isArray(documents) ? documents : [])
        .filter((doc) => doc.privateFile && !retained.has(String(doc.privateFileKey || doc.id)));
      const cleanupResults = await Promise.allSettled(supersededFiles.map((doc) => files.remove(doc.privateFileKey || doc.id)));
      const cleanupPending = cleanupResults.filter((result) => result.status === 'rejected').length;
      return json({ ok: true, restoredAt: new Date(now()).toISOString(), cleanupPending });
    } catch {
      const compensation = await compensateRestore({
        stores,
        previousValues,
        touchedStores,
        stagedFiles,
        files,
        unresolvedFileStages: stageState.unresolvedFileStages,
        unresolvedLedgerImport: ledgerImportAttempted,
      });
      return json({
        error: compensation.complete
          ? 'Workspace restore failed; all attempted changes were rolled back.'
          : 'Workspace restore failed and compensating cleanup was incomplete; manual recovery is required.',
        code: compensation.complete ? 'BACKUP_RESTORE_ROLLED_BACK' : 'BACKUP_RESTORE_ROLLBACK_INCOMPLETE',
        recoveryRequired: !compensation.complete,
        failedCompensations: compensation.failedCompensations,
        deferredFileCleanup: compensation.deferredFileCleanup,
        ledgerImportOutcomeUncertain: compensation.ledgerImportOutcomeUncertain,
      }, 503);
    }
  }

  return json({ error: 'Not found.' }, 404);
}
