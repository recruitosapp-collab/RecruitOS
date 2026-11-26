import { evaluateActiveJobLimit, isModuleEnabled, resolveWorkspaceEntitlements } from '../server/entitlementService.js';
import { validateFinanceWorkspace } from '../server/financeValidation.js';
import { validateCandidatePrivacyDates } from '../src/retentionDates.js';
import { applyCandidateConsentAction, enforceCandidateConsentBoundary } from '../src/candidateConsent.js';

const MAX_BODY_BYTES = 10_000_000;
const workspaceDataFields = ['Agreements', 'Placements', 'Invoices', 'Collections', 'Recruiters', 'Vendors'];
const workspaceModuleForField = {
  clients: 'Leads & CRM',
  requirements: 'Requirements',
  candidates: 'Candidates',
  interviews: 'Interviews',
};
const workspaceModuleForRecord = {
  Agreements: 'Agreements',
  Placements: 'Placements',
  Invoices: 'Invoices',
  Collections: 'Collections',
  Recruiters: 'Recruiters',
  Vendors: 'Vendors',
};
let writeQueue = Promise.resolve();

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

async function readJson(request) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return { error: 'Request is too large.', status: 413 };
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

function workspaceVisibleTo(workspace, user, roles, planEnforcement = null) {
  if (!workspace) return null;
  const planAllows = (module) => planEnforcement?.enabled !== true || isModuleEnabled(planEnforcement.entitlements, module);
  return {
    clients: roleCan(user, roles, workspaceModuleForField.clients) && planAllows(workspaceModuleForField.clients) ? workspace.clients || [] : [],
    requirements: roleCan(user, roles, workspaceModuleForField.requirements) && planAllows(workspaceModuleForField.requirements) ? workspace.requirements || [] : [],
    candidates: roleCan(user, roles, workspaceModuleForField.candidates) && planAllows(workspaceModuleForField.candidates) ? workspace.candidates || [] : [],
    interviews: roleCan(user, roles, workspaceModuleForField.interviews) && planAllows(workspaceModuleForField.interviews) ? workspace.interviews || [] : [],
    workspaceData: Object.fromEntries(workspaceDataFields.map((key) => [
      key,
      roleCan(user, roles, workspaceModuleForRecord[key]) && planAllows(workspaceModuleForRecord[key])
        ? workspace.workspaceData?.[key] || []
        : [],
    ])),
  };
}

function mergeWorkspaceForRole(input, current, user, roles, planEnforcement = null) {
  const planAllows = (module) => planEnforcement?.enabled !== true || isModuleEnabled(planEnforcement.entitlements, module);
  if (!current) {
    if (!user.isOwner) return null;
    const initial = { ...input };
    for (const [key, module] of Object.entries(workspaceModuleForField)) if (!planAllows(module)) initial[key] = [];
    initial.workspaceData = { ...(input.workspaceData || {}) };
    for (const [key, module] of Object.entries(workspaceModuleForRecord)) if (!planAllows(module)) initial.workspaceData[key] = [];
    return initial;
  }
  if (user.isOwner) {
    const merged = { ...current };
    for (const [key, module] of Object.entries(workspaceModuleForField)) if (planAllows(module) && Array.isArray(input[key])) merged[key] = input[key];
    merged.workspaceData = { ...(current.workspaceData || {}) };
    for (const [key, module] of Object.entries(workspaceModuleForRecord)) if (planAllows(module) && Array.isArray(input.workspaceData?.[key])) merged.workspaceData[key] = input.workspaceData[key];
    return merged;
  }
  const merged = { ...current };
  for (const [key, module] of Object.entries(workspaceModuleForField)) {
    if (roleCan(user, roles, module, 'write') && planAllows(module) && Array.isArray(input[key])) merged[key] = input[key];
  }
  merged.workspaceData = { ...(current.workspaceData || {}) };
  for (const [key, module] of Object.entries(workspaceModuleForRecord)) {
    if (roleCan(user, roles, module, 'write') && planAllows(module) && Array.isArray(input.workspaceData?.[key])) merged.workspaceData[key] = input.workspaceData[key];
  }
  return merged;
}

function auditEvent(actor, action, entityType, entityId, changedFields = []) {
  return {
    id: globalThis.crypto.randomUUID(),
    actorId: actor?.id || null,
    actorName: actor?.name || 'System',
    action,
    entityType,
    entityId: String(entityId || ''),
    changedFields: [...new Set(changedFields)],
    at: new Date().toISOString(),
  };
}

function workspaceAuditDiff(before, after, actor) {
  if (!before) return [auditEvent(actor, 'initialized', 'Workspace', 'main', Object.keys(after || {}))];
  const events = [];
  const collections = [
    ...[['clients', 'Client'], ['requirements', 'Requirement'], ['candidates', 'Candidate'], ['interviews', 'Interview']]
      .map(([key, label]) => [key, label, before[key], after?.[key]]),
    ...[['Agreements', 'Agreement'], ['Placements', 'Placement'], ['Invoices', 'Invoice'], ['Collections', 'Collection'], ['Recruiters', 'Recruiter'], ['Vendors', 'Vendor']]
      .map(([key, label]) => [key, label, before.workspaceData?.[key], after?.workspaceData?.[key]]),
  ];
  for (const [, label, oldRows, newRows] of collections) {
    if (!Array.isArray(oldRows) || !Array.isArray(newRows)) continue;
    const oldById = new Map(oldRows.filter((row) => row?.id != null).map((row) => [String(row.id), row]));
    const newById = new Map(newRows.filter((row) => row?.id != null).map((row) => [String(row.id), row]));
    for (const [id, record] of newById) {
      const previous = oldById.get(id);
      if (!previous) events.push(auditEvent(actor, 'created', label, id, Object.keys(record)));
      else {
        const changedFields = [...new Set([...Object.keys(previous), ...Object.keys(record)])]
          .filter((field) => JSON.stringify(previous[field]) !== JSON.stringify(record[field]));
        if (changedFields.length) events.push(auditEvent(actor, 'updated', label, id, changedFields));
      }
    }
    for (const id of oldById.keys()) if (!newById.has(id)) events.push(auditEvent(actor, 'deleted', label, id));
  }
  return events;
}

async function persistAudit(stores, events) {
  if (!events.length) return;
  const current = await stores.readStore('audit-events') ?? [];
  if (!Array.isArray(current)) throw new Error('RecruitOS audit store is unavailable.');
  await stores.writeStore('audit-events', [...current, ...events]);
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
  const roles = await stores.readStore('roles') ?? [];
  if (!Array.isArray(roles)) return { response: json({ error: 'Workspace role store is unavailable.' }, 503) };
  return { actor, roles };
}

/** Tenant-scoped Worker implementation of the RecruitOS workspace read/write API. */
export async function handleWorkspaceRoute(request, { sessions, stores, now = () => Date.now() }) {
  const url = new URL(request.url);
  const isConsentRoute = /^\/api\/candidates\/[^/]+\/consent$/.test(url.pathname);
  if (url.pathname !== '/api/workspace' && !isConsentRoute) return null;
  if (isConsentRoute && request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }

  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'Workspace access could not be verified. Try again.' }, 503); }
  if (auth.fallback) return null;
  if (auth.response) return auth.response;
  const { actor, roles } = auth;

  const consentRoute = url.pathname.match(/^\/api\/candidates\/([^/]+)\/consent$/);
  if (consentRoute && request.method === 'POST') {
    if (!roleCan(actor, roles, 'Candidates', 'write')) return json({ error: 'This role cannot manage candidate consent.' }, 403);
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    let candidateId;
    try { candidateId = decodeURIComponent(consentRoute[1]); }
    catch { return json({ error: 'Candidate ID is invalid.' }, 400); }
    const operation = writeQueue.then(async () => {
      const current = await stores.readStore('workspace');
      const settings = await stores.readStore('settings') ?? {};
      const { entitlements } = resolveWorkspaceEntitlements(settings, new Date(now()));
      const enforcementEnabled = settings.billing?.enforcementEnabled === true;
      if (enforcementEnabled && !isModuleEnabled(entitlements, 'Candidates')) {
        return { status: 403, body: { error: 'Candidate consent management is not included in this workspace plan.' } };
      }
      const result = applyCandidateConsentAction(current, candidateId, parsed.value, actor, now, settings.timezone || 'Asia/Kolkata');
      if (!result.ok) return { status: result.status, body: { error: result.error } };
      const historyEvent = result.candidate.consentHistory?.at(-1);
      if (!historyEvent || !['captured', 'withdrawn'].includes(historyEvent.action)
        || historyEvent.actorId !== actor.id || !historyEvent.id || !historyEvent.at) {
        return { status: 409, body: { error: 'Candidate consent event could not be verified.' } };
      }
      if (typeof stores.writeCandidateConsentAndAudit !== 'function') {
        return { status: 503, body: { error: 'Atomic candidate consent persistence is not configured.' } };
      }
      const consentEvent = {
        event_id: historyEvent.id,
        candidate_record_id: candidateId,
        action: historyEvent.action,
        method: historyEvent.method || null,
        purpose_codes: Array.isArray(historyEvent.purposes) ? historyEvent.purposes : [],
        notice_version: historyEvent.noticeVersion || null,
        evidence_reference: historyEvent.evidenceReference || null,
        consent_date: historyEvent.consentDate || null,
        reason: historyEvent.reason || null,
        actor_id: actor.id,
        actor_name: String(actor.name || 'Workspace member').slice(0, 120),
        occurred_at: historyEvent.at,
      };
      const persisted = await stores.writeCandidateConsentAndAudit(current, result.workspace, result.auditEvents, consentEvent);
      if (!persisted?.saved) {
        return { status: 409, body: { error: 'Candidate workspace changed while recording consent. Reload and retry.' } };
      }
      const canReadInterviews = roleCan(actor, roles, 'Interviews')
        && (!enforcementEnabled || isModuleEnabled(entitlements, 'Interviews'));
      return { status: 200, body: { candidate: result.candidate, interviews: canReadInterviews ? result.interviews : null } };
    });
    writeQueue = operation.catch(() => {});
    try {
      const result = await operation;
      return json(result.body, result.status);
    } catch {
      return json({ error: 'Candidate consent could not be saved. Try again.' }, 503);
    }
  }

  if (request.method === 'GET') {
    try {
      const billingSettings = await stores.readStore('settings') ?? {};
      const { entitlements } = resolveWorkspaceEntitlements(billingSettings, new Date(now()));
      const planEnforcement = { enabled: billingSettings.billing?.enforcementEnabled === true, entitlements };
      const workspace = await stores.readStore('workspace');
      return json({ workspace: workspaceVisibleTo(workspace, actor, roles, planEnforcement) });
    } catch {
      return json({ error: 'Workspace could not be loaded. Try again.' }, 503);
    }
  }

  if (request.method === 'PUT') {
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    if (!parsed.value.workspace || typeof parsed.value.workspace !== 'object' || Array.isArray(parsed.value.workspace)) {
      return json({ error: 'Workspace data is invalid.' }, 400);
    }

    const operation = writeQueue.then(async () => {
      const current = await stores.readStore('workspace');
      const billingSettings = await stores.readStore('settings') ?? {};
      const { entitlements } = resolveWorkspaceEntitlements(billingSettings, new Date(now()));
      const planEnforcement = { enabled: billingSettings.billing?.enforcementEnabled === true, entitlements };
      const merged = mergeWorkspaceForRole(parsed.value.workspace, current, actor, roles, planEnforcement);
      if (!merged) return { status: 403, body: { error: 'This role cannot modify workspace records or initialize the workspace.' } };
      const consentBoundary = enforceCandidateConsentBoundary(merged, current);
      if (consentBoundary.error) return { status: 400, body: { error: consentBoundary.error } };
      const safeMerged = consentBoundary.workspace;
      const candidateDateError = validateCandidatePrivacyDates(safeMerged.candidates || []);
      if (candidateDateError) return { status: 400, body: { error: candidateDateError } };
      if (billingSettings.billing?.enforcementEnabled === true) {
        const check = evaluateActiveJobLimit(entitlements, current?.requirements || [], merged.requirements || []);
        if (!check.allowed) return {
          status: 409,
          body: {
            error: 'Active job limit reached for this plan. Close, fill, cancel, or put a job on hold before adding another.',
            code: 'ACTIVE_JOB_LIMIT',
            limit: check.limit,
            current: check.current,
            requested: check.next,
          },
        };
      }
      const financeError = validateFinanceWorkspace(safeMerged, current);
      if (financeError) return { status: 400, body: { error: financeError } };
      await stores.writeStore('workspace', safeMerged);
      await persistAudit(stores, workspaceAuditDiff(current, safeMerged, actor));
      return { status: 200, body: { ok: true } };
    });
    writeQueue = operation.catch(() => {});
    try {
      const result = await operation;
      return json(result.body, result.status);
    } catch {
      return json({ error: 'Workspace changes could not be saved. Try again.' }, 503);
    }
  }

  return json({ error: 'Method not allowed.' }, 405);
}
