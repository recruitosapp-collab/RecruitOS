import { evaluateActiveJobLimit, isModuleEnabled, resolveWorkspaceEntitlements } from '../server/entitlementService.js';
import { validateFinanceWorkspace } from '../server/financeValidation.js';
import { applyReplacementGuaranteeLifecycle } from '../server/replacementGuarantees.js';
import { applyOfferDocumentLifecycle } from '../server/offerDocumentLifecycle.js';
import { applyInterviewLifecycle } from '../server/interviewLifecycle.js';
import { applyCandidateSubmissionLifecycle } from '../server/candidateSubmissionLifecycle.js';
import { listRequirementsFromWorkspace, parseRequirementListQuery } from '../server/requirementRegistryQuery.js';
import { applyCandidateRegistryLifecycle } from '../server/candidateRegistryValidation.js';
import { listCandidatesFromWorkspace, parseCandidateListQuery } from '../server/candidateRegistryQuery.js';
import { listSubmissionsFromWorkspace, parseSubmissionListQuery } from '../server/submissionRegistryQuery.js';
import { listInterviewsFromWorkspace, parseInterviewListQuery } from '../server/interviewRegistryQuery.js';
import { listPlacementsFromWorkspace, parsePlacementListQuery } from '../server/placementRegistryQuery.js';
import { listFinanceRegistryFromWorkspace, parseFinanceRegistryQuery } from '../server/financeRegistryQuery.js';
import { exportAgreementsFromWorkspace, listAgreementsFromWorkspace, parseAgreementExportQuery, parseAgreementListQuery } from '../server/agreementRegistryQuery.js';
import { agreementRegistryCsvFilename, buildAgreementRegistryCsv } from '../server/agreementRegistryExport.js';
import { toPlacementPersistenceRows } from '../server/placementPersistence.js';
import { applyRecruiterIncentiveLifecycle } from '../server/recruiterIncentiveLifecycle.js';
import { toRecruiterIncentivePersistenceRows } from '../server/recruiterIncentivePersistence.js';
import { applyVendorPayoutLifecycle } from '../server/vendorPayoutLifecycle.js';
import { toVendorPayoutPersistenceRows } from '../server/vendorPayoutPersistence.js';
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

function agreementCsvResponse(rows) {
  return new Response(buildAgreementRegistryCsv(rows), { status: 200, headers: {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="' + agreementRegistryCsvFilename() + '"',
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  } });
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
  if (users == null) return { response: json({ error: 'Workspace user store is unavailable for Worker-native access.', code: 'WORKER_AUTH_STORE_UNAVAILABLE' }, 503) };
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
  const consentRoute = url.pathname.match(/^\/api\/candidates\/([^/]+)\/consent$/);
  if (url.pathname !== '/api/workspace' && !consentRoute) return null;
  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }

  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'Workspace access could not be verified. Try again.' }, 503); }
  if (auth.response) return auth.response;
  const { actor, roles } = auth;


  if (consentRoute) {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    if (!roleCan(actor, roles, 'Candidates', 'write')) return json({ error: 'This role cannot manage candidate consent.' }, 403);
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    let candidateId;
    try { candidateId = decodeURIComponent(consentRoute[1]); }
    catch { return json({ error: 'Candidate ID is invalid.' }, 400); }
    if (!candidateId.trim() || candidateId.length > 128) return json({ error: 'Candidate ID is invalid.' }, 400);
    const operation = writeQueue.then(async () => {
      const current = await stores.readStore('workspace');
      if (!current || typeof current !== 'object' || Array.isArray(current)) {
        return { status: 503, body: { error: 'Candidate workspace is unavailable.' } };
      }
      const settings = await stores.readStore('settings') ?? {};
      const { entitlements } = resolveWorkspaceEntitlements(settings, new Date(now()));
      const enforcementEnabled = settings.billing?.enforcementEnabled === true;
      if (enforcementEnabled && !isModuleEnabled(entitlements, 'Candidates')) {
        return { status: 403, body: { error: 'Candidate consent management is not included in this workspace plan.' } };
      }
      const instant = new Date(now());
      if (!Number.isFinite(instant.getTime())) return { status: 503, body: { error: 'Candidate consent clock is unavailable.' } };
      const consentResult = applyCandidateConsentAction(current, candidateId, parsed.value, actor, () => instant.getTime(), settings.timezone || 'Asia/Kolkata');
      if (!consentResult.ok) return { status: consentResult.status || 400, body: { error: consentResult.error } };
      let today;
      try { today = new Intl.DateTimeFormat('en-CA', { timeZone: settings.timezone || 'Asia/Kolkata' }).format(instant); }
      catch { return { status: 400, body: { error: 'Workspace time zone is invalid.' } }; }
      const idFactory = () => globalThis.crypto.randomUUID();
      const submissionResult = applyCandidateSubmissionLifecycle(consentResult.workspace, current, actor, {
        at: instant.toISOString(), today, idFactory,
      });
      if (!submissionResult.ok) return { status: submissionResult.status || 400, body: { error: submissionResult.error } };
      const interviewResult = applyInterviewLifecycle(submissionResult.workspace, current, actor, {
        at: instant.toISOString(), today, timeZone: String(settings.timezone || 'Asia/Kolkata'), idFactory,
      });
      if (!interviewResult.ok) return { status: interviewResult.status || 400, body: { error: interviewResult.error } };
      const candidateResult = applyCandidateRegistryLifecycle(interviewResult.workspace, current, actor, {
        at: instant.toISOString(), idFactory, allowConsentEvidenceChange: true,
      });
      if (!candidateResult.ok) return { status: candidateResult.status || 400, body: { error: candidateResult.error } };
      if (candidateResult.candidateEvents.length) {
        if (typeof stores.listCandidateRegistry !== 'function') {
          return { status: 503, body: { error: 'Candidate registry projection is unavailable. Apply and verify its migration before recording consent.', code: 'CANDIDATE_REGISTRY_UNAVAILABLE' } };
        }
        const registry = await stores.listCandidateRegistry({ page: 1, pageSize: 1, offset: 0, query: '' });
        if (!registry?.projectionReady) {
          return { status: 503, body: { error: 'Candidate registry projection is incomplete. Reconcile it in staging before recording consent.', code: 'CANDIDATE_REGISTRY_INCOMPLETE' } };
        }
      }
      const historyEvent = consentResult.candidate.consentHistory?.at(-1);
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
      const interviewAuditEvents = workspaceAuditDiff(current, candidateResult.workspace, actor)
        .filter((event) => String(event.entityType || '').toLowerCase() === 'interview');
      const persisted = await stores.writeCandidateConsentAndAudit({
        expectedWorkspace: current,
        workspace: candidateResult.workspace,
        auditEvents: consentResult.auditEvents,
        consentEvent,
        candidateRows: candidateResult.candidateRows,
        candidateSkills: candidateResult.candidateSkills,
        candidateEmployments: candidateResult.candidateEmployments,
        candidateEducation: candidateResult.candidateEducation,
        candidateEvents: candidateResult.candidateEvents,
        submissions: submissionResult.changedSubmissions,
        pipelineEvents: submissionResult.events,
        interviews: interviewResult.changedInterviews,
        interviewEvents: interviewResult.events,
        interviewAuditEvents,
      });
      if (!persisted?.saved) return { status: 409, body: { error: 'Candidate, consent, pipeline or interview data changed concurrently. Reload and retry.' } };
      const finalCandidate = candidateResult.workspace.candidates.find((candidate) => String(candidate?.id ?? '') === candidateId);
      const canReadInterviews = roleCan(actor, roles, 'Interviews')
        && (!enforcementEnabled || isModuleEnabled(entitlements, 'Interviews'));
      return { status: 200, body: { candidate: finalCandidate, interviews: canReadInterviews ? candidateResult.workspace.interviews : null } };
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
      if (url.searchParams.get('view') === 'submissions') {
        if (!roleCan(actor, roles, 'Candidates')) return json({ error: 'Your role cannot read candidate submission records.' }, 403);
        if (planEnforcement.enabled && !isModuleEnabled(entitlements, 'Candidates')) return json({ error: 'Candidate submission records are not available on the current plan.' }, 403);
        const parsed = parseSubmissionListQuery(url.searchParams);
        if (!parsed.ok) return json({ error: parsed.error }, 400);
        if (typeof stores.listSubmissionRegistry !== 'function') return json({ error: 'Submission registry read persistence is not installed. Apply the submission registry read migration.', code: 'SUBMISSION_REGISTRY_READ_UNAVAILABLE' }, 503);
        try {
          const page = await stores.listSubmissionRegistry(parsed.value);
          if (page.projectionReady) return json(page);
          return json(listSubmissionsFromWorkspace(await stores.readStore('workspace'), parsed.value));
        } catch {
          return json({ error: 'Submission registry could not be loaded. Apply the submission registry read migration and reconcile the pipeline projection.', code: 'SUBMISSION_REGISTRY_READ_UNAVAILABLE' }, 503);
        }
      }
      if (url.searchParams.get('view') === 'candidates') {
        if (!roleCan(actor, roles, 'Candidates')) return json({ error: 'Your role cannot read candidate records.' }, 403);
        if (planEnforcement.enabled && !isModuleEnabled(entitlements, 'Candidates')) {
          return json({ error: 'Candidate records are not available on the current plan.' }, 403);
        }
        const parsed = parseCandidateListQuery(url.searchParams);
        if (!parsed.ok) return json({ error: parsed.error }, 400);
        if (typeof stores.listCandidateRegistry !== 'function') {
          return json({ error: 'Candidate registry read persistence is not installed. Apply the candidate registry read migration.', code: 'CANDIDATE_REGISTRY_READ_UNAVAILABLE' }, 503);
        }
        try {
          const registryPage = await stores.listCandidateRegistry(parsed.value);
          if (registryPage.projectionReady) return json(registryPage);
          const compatibilityWorkspace = await stores.readStore('workspace');
          return json(listCandidatesFromWorkspace(compatibilityWorkspace, parsed.value));
        } catch {
          return json({ error: 'Candidate registry could not be loaded. Apply the candidate registry read migration and retry.', code: 'CANDIDATE_REGISTRY_READ_UNAVAILABLE' }, 503);
        }
      }
      if (url.searchParams.get('view') === 'requirements') {
        if (!roleCan(actor, roles, 'Requirements')) return json({ error: 'Your role cannot read requirement records.' }, 403);
        if (planEnforcement.enabled && !isModuleEnabled(entitlements, 'Requirements')) {
          return json({ error: 'Requirement records are not available on the current plan.' }, 403);
        }
        const parsed = parseRequirementListQuery(url.searchParams);
        if (!parsed.ok) return json({ error: parsed.error }, 400);
        if (typeof stores.listRequirementRegistry !== 'function') {
          return json({ error: 'Requirement registry read persistence is not installed. Apply the requirement registry read migration.', code: 'REQUIREMENT_REGISTRY_READ_UNAVAILABLE' }, 503);
        }
        try {
          const registryPage = await stores.listRequirementRegistry(parsed.value);
          if (registryPage.projectionReady) return json(registryPage);
          const compatibilityWorkspace = await stores.readStore('workspace');
          return json(listRequirementsFromWorkspace(compatibilityWorkspace, parsed.value));
        } catch {
          return json({ error: 'Requirement registry could not be loaded. Apply the requirement registry read migration and retry.', code: 'REQUIREMENT_REGISTRY_READ_UNAVAILABLE' }, 503);
        }
      }
      if (url.searchParams.get('view') === 'interviews') {
        if (!roleCan(actor, roles, 'Interviews')) return json({ error: 'Your role cannot read interview records.' }, 403);
        if (planEnforcement.enabled && !isModuleEnabled(entitlements, 'Interviews')) {
          return json({ error: 'Interview records are not available on the current plan.' }, 403);
        }
        const parsed = parseInterviewListQuery(url.searchParams);
        if (!parsed.ok) return json({ error: parsed.error }, 400);
        if (typeof stores.listInterviewRegistry !== 'function') {
          return json({ error: 'Interview registry read persistence is not installed. Apply the interview registry read migration.', code: 'INTERVIEW_REGISTRY_READ_UNAVAILABLE' }, 503);
        }
        try {
          const registryPage = await stores.listInterviewRegistry(parsed.value);
          if (registryPage.projectionReady) return json(registryPage);
          const compatibilityWorkspace = await stores.readStore('workspace');
          return json(listInterviewsFromWorkspace(compatibilityWorkspace, parsed.value));
        } catch {
          return json({ error: 'Interview registry could not be loaded. Apply the interview registry read migration and retry.', code: 'INTERVIEW_REGISTRY_READ_UNAVAILABLE' }, 503);
        }
      }
      if (url.searchParams.get('view') === 'placements') {
        if (!roleCan(actor, roles, 'Placements')) return json({ error: 'Your role cannot read placement records.' }, 403);
        if (planEnforcement.enabled && !isModuleEnabled(entitlements, 'Placements')) {
          return json({ error: 'Placement records are not available on the current plan.' }, 403);
        }
        const parsed = parsePlacementListQuery(url.searchParams);
        if (!parsed.ok) return json({ error: parsed.error }, 400);
        if (typeof stores.listPlacementRegistry !== 'function') {
          return json({ error: 'Placement registry read persistence is not installed. Apply the placement registry read migration.', code: 'PLACEMENT_REGISTRY_READ_UNAVAILABLE' }, 503);
        }
        try {
          const registryPage = await stores.listPlacementRegistry(parsed.value);
          if (registryPage.projectionReady) return json(registryPage);
          const compatibilityWorkspace = await stores.readStore('workspace');
          return json(listPlacementsFromWorkspace(compatibilityWorkspace, parsed.value));
        } catch {
          return json({ error: 'Placement registry could not be loaded. Apply the placement registry read migration and retry.', code: 'PLACEMENT_REGISTRY_READ_UNAVAILABLE' }, 503);
        }
      }
      if (url.searchParams.get('view') === 'agreements') {
        if (!roleCan(actor, roles, 'Agreements')) return json({ error: 'Your role cannot read agreement records.' }, 403);
        if (planEnforcement.enabled && !isModuleEnabled(entitlements, 'Agreements')) return json({ error: 'Agreement records are not available on the current plan.' }, 403);
        if (url.searchParams.has('export')) {
          if (url.searchParams.get('export') !== 'csv') return json({ error: 'Agreement export format is invalid.' }, 400);
          if (!roleCan(actor, roles, 'Agreements', 'export')) return json({ error: 'Your role cannot export agreement records.' }, 403);
          const parsedExport = parseAgreementExportQuery(url.searchParams);
          if (!parsedExport.ok) return json({ error: parsedExport.error }, 400);
          if (typeof stores.exportAgreementRegistry !== 'function') return json({ error: 'Agreement export persistence is not installed. Apply the agreement export migration.', code: 'AGREEMENT_EXPORT_UNAVAILABLE' }, 503);
          try {
            const exportResult = await stores.exportAgreementRegistry(parsedExport.value);
            if (exportResult.tooMany) return json({ error: 'Agreement export exceeds the 5000-record limit. Narrow the filters and retry.', code: 'AGREEMENT_EXPORT_LIMIT_EXCEEDED', maxRows: 5000 }, 413);
            let exportRows = exportResult.rows;
            if (!exportResult.projectionReady) {
              const compatibility = exportAgreementsFromWorkspace(await stores.readStore('workspace'), parsedExport.value);
              if (compatibility.tooMany) return json({ error: 'Agreement export exceeds the 5000-record limit. Narrow the filters and retry.', code: 'AGREEMENT_EXPORT_LIMIT_EXCEEDED', maxRows: 5000 }, 413);
              exportRows = compatibility.rows;
            }
            await persistAudit(stores, [auditEvent(actor, 'exported', 'Agreement Registry', 'agreements', ['csv', 'records:' + exportRows.length])]);
            return agreementCsvResponse(exportRows);
          } catch {
            return json({ error: 'Agreement CSV export could not be generated. Verify the export migration and audit store, then retry.', code: 'AGREEMENT_EXPORT_UNAVAILABLE' }, 503);
          }
        }
        const parsed = parseAgreementListQuery(url.searchParams);
        if (!parsed.ok) return json({ error: parsed.error }, 400);
        if (typeof stores.listAgreementRegistry !== 'function') return json({ error: 'Agreement registry read persistence is not installed. Apply the agreement registry read migration.', code: 'AGREEMENT_REGISTRY_READ_UNAVAILABLE' }, 503);
        try {
          const registryPage = await stores.listAgreementRegistry(parsed.value);
          if (registryPage.projectionReady) return json(registryPage);
          const compatibilityWorkspace = await stores.readStore('workspace');
          return json(listAgreementsFromWorkspace(compatibilityWorkspace, parsed.value));
        } catch {
          return json({ error: 'Agreement registry could not be loaded. Apply the agreement registry read migration and reconcile legacy records before paging.', code: 'AGREEMENT_REGISTRY_READ_UNAVAILABLE' }, 503);
        }
      }
      for (const view of ['invoices', 'collections']) {
        if (url.searchParams.get('view') !== view) continue;
        const module = view === 'invoices' ? 'Invoices' : 'Collections';
        if (!roleCan(actor, roles, module)) return json({ error: 'Your role cannot read ' + view + ' records.' }, 403);
        if (planEnforcement.enabled && !isModuleEnabled(entitlements, module)) {
          return json({ error: view === 'invoices' ? 'Invoice records are not available on the current plan.' : 'Collection records are not available on the current plan.' }, 403);
        }
        const parsed = parseFinanceRegistryQuery(url.searchParams, view);
        if (!parsed.ok) return json({ error: parsed.error }, 400);
        if (typeof stores.listFinanceRegistry !== 'function') {
          return json({ error: 'Finance registry read persistence is not installed. Apply the finance workspace registry read migration.', code: 'FINANCE_REGISTRY_READ_UNAVAILABLE' }, 503);
        }
        try {
          const registryPage = await stores.listFinanceRegistry(parsed.value);
          if (registryPage.projectionReady) return json(registryPage);
          const compatibilityWorkspace = await stores.readStore('workspace');
          return json(listFinanceRegistryFromWorkspace(compatibilityWorkspace, parsed.value));
        } catch {
          return json({ error: 'Finance registry could not be loaded. Reconcile the workspace register and verify the finance registry read migration.', code: 'FINANCE_REGISTRY_READ_UNAVAILABLE' }, 503);
        }
      }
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
      let merged = mergeWorkspaceForRole(parsed.value.workspace, current, actor, roles, planEnforcement);
      if (!merged) return { status: 403, body: { error: 'This role cannot modify workspace records or initialize the workspace.' } };
      const consentBoundary = enforceCandidateConsentBoundary(merged, current);
      if (consentBoundary.error) return { status: 400, body: { error: consentBoundary.error } };
      merged = consentBoundary.workspace;
      const candidateDateError = validateCandidatePrivacyDates(merged.candidates || []);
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
      const instant = new Date(now());
      let today = instant.toISOString().slice(0, 10);
      try { today = new Intl.DateTimeFormat('en-CA', { timeZone: String(billingSettings.timezone || 'Asia/Kolkata') }).format(instant); } catch {}
      const replacementResult = applyReplacementGuaranteeLifecycle(merged, current, actor, {
        at: instant.toISOString(),
        today,
        idFactory: () => globalThis.crypto.randomUUID(),
      });
      if (!replacementResult.ok) return { status: replacementResult.status || 400, body: { error: replacementResult.error } };
      const offerResult = applyOfferDocumentLifecycle(replacementResult.workspace, current, actor, {
        at: instant.toISOString(),
        idFactory: () => globalThis.crypto.randomUUID(),
      });
      if (!offerResult.ok) return { status: offerResult.status || 400, body: { error: offerResult.error } };
      const submissionResult = applyCandidateSubmissionLifecycle(offerResult.workspace, current, actor, {
        at: instant.toISOString(),
        today,
        idFactory: () => globalThis.crypto.randomUUID(),
      });
      if (!submissionResult.ok) return { status: submissionResult.status || 400, body: { error: submissionResult.error } };
      const interviewResult = applyInterviewLifecycle(submissionResult.workspace, current, actor, {
        at: instant.toISOString(),
        today,
        timeZone: String(billingSettings.timezone || 'Asia/Kolkata'),
        idFactory: () => globalThis.crypto.randomUUID(),
      });
      if (!interviewResult.ok) return { status: interviewResult.status || 400, body: { error: interviewResult.error } };
      const candidateResult = applyCandidateRegistryLifecycle(interviewResult.workspace, current, actor, {
        at: instant.toISOString(),
        idFactory: () => globalThis.crypto.randomUUID(),
      });
      if (!candidateResult.ok) return { status: candidateResult.status || 400, body: { error: candidateResult.error } };
      const incentiveResult = applyRecruiterIncentiveLifecycle(candidateResult.workspace, current, actor, {
        at: instant.toISOString(),
        idFactory: () => globalThis.crypto.randomUUID(),
      });
      if (!incentiveResult.ok) return { status: incentiveResult.status || 400, body: { error: incentiveResult.error } };
      const vendorPayoutResult = applyVendorPayoutLifecycle(incentiveResult.workspace, current, actor, {
        at: instant.toISOString(),
        today,
        idFactory: () => globalThis.crypto.randomUUID(),
        documents: [],
      });
      if (!vendorPayoutResult.ok) return { status: vendorPayoutResult.status || 400, body: { error: vendorPayoutResult.error, code: 'VENDOR_PAYOUT_INVALID' } };
      const validatedWorkspace = vendorPayoutResult.workspace;
      const financeError = validateFinanceWorkspace(validatedWorkspace, current);
      if (financeError) return { status: 400, body: { error: financeError } };
      const auditEvents = workspaceAuditDiff(current, validatedWorkspace, actor);
      let placementProjection;
      let incentiveProjection = null;
      let vendorPayoutProjection = null;
      try {
        placementProjection = toPlacementPersistenceRows({
          previousWorkspace: current,
          workspace: validatedWorkspace,
          actor,
          at: instant.toISOString(),
        });
        if (incentiveResult.hasChanges) incentiveProjection = toRecruiterIncentivePersistenceRows(incentiveResult);
        if (vendorPayoutResult.hasChanges) vendorPayoutProjection = toVendorPayoutPersistenceRows(vendorPayoutResult);
      } catch (error) {
        return { status: 400, body: { error: error?.message || 'Placement, recruiter incentive or vendor payout persistence validation failed.' } };
      }
      if (candidateResult.candidateEvents.length
        && (interviewResult.events.length || placementProjection.hasChanges || incentiveProjection?.hasChanges || vendorPayoutProjection?.hasChanges)) {
        return { status: 409, body: { error: 'Save candidate profile and pipeline changes separately from interview, placement or incentive changes so each relational transaction remains atomic.', code: 'CANDIDATE_WORKFLOW_COMBINATION_UNSUPPORTED' } };
      }
      if (!candidateResult.candidateEvents.length
        && (interviewResult.events.length || placementProjection.hasChanges || incentiveProjection?.hasChanges || vendorPayoutProjection?.hasChanges)) {
        if (typeof stores.listCandidateRegistry !== 'function') {
          return { status: 503, body: { error: 'Candidate registry readiness cannot be verified. Apply the candidate registry read migration before recording interview or placement changes.', code: 'CANDIDATE_REGISTRY_READ_UNAVAILABLE' } };
        }
        try {
          const candidatePage = await stores.listCandidateRegistry({ query: '', status: null, recruiterId: null, vendorId: null, page: 1, pageSize: 1, offset: 0 });
          if (!candidatePage.projectionReady) {
            return { status: 503, body: { error: 'Candidate registry reconciliation is incomplete. Backfill and verify candidate profile IDs before recording interview, placement or incentive changes.', code: 'CANDIDATE_REGISTRY_RECONCILIATION_REQUIRED' } };
          }
        } catch {
          return { status: 503, body: { error: 'Candidate registry readiness could not be verified. Apply and verify the candidate registry read migration before recording interview or placement changes.', code: 'CANDIDATE_REGISTRY_READ_UNAVAILABLE' } };
        }
      }
      if (placementProjection.hasChanges || incentiveProjection?.hasChanges || vendorPayoutProjection?.hasChanges) {
        if (typeof stores.recordPlacementWorkflow !== 'function') {
          if (vendorPayoutProjection?.hasChanges && !placementProjection.hasChanges && !incentiveProjection?.hasChanges) {
            return { status: 503, body: { error: 'Vendor payout relational persistence is not installed. Apply the vendor payout ledger migration before changing payouts.', code: 'VENDOR_PAYOUT_PERSISTENCE_UNAVAILABLE' } };
          }
          if (incentiveProjection?.hasChanges && !placementProjection.hasChanges) {
            return { status: 503, body: { error: 'Recruiter incentive relational persistence is not installed. Apply the recruiter incentive ledger migration before changing incentives.', code: 'RECRUITER_INCENTIVE_PERSISTENCE_UNAVAILABLE' } };
          }
          return { status: 503, body: { error: 'Offer and placement relational persistence is not installed. Apply the placement lifecycle migration before changing placements.', code: 'PLACEMENT_PERSISTENCE_UNAVAILABLE' } };
        }
        let persisted;
        try {
          persisted = await stores.recordPlacementWorkflow({
            expectedWorkspace: current,
            workspace: validatedWorkspace,
            auditEvents,
            submissions: submissionResult.changedSubmissions,
            pipelineEvents: submissionResult.events,
            interviews: interviewResult.changedInterviews,
            interviewEvents: interviewResult.events,
            placementRows: placementProjection.placementRows,
            offerDocumentRows: placementProjection.offerDocumentRows,
            offerDocumentEvents: placementProjection.offerDocumentEvents,
            guaranteeRows: placementProjection.guaranteeRows,
            guaranteeEvents: placementProjection.guaranteeEvents,
            deletedPlacementIds: placementProjection.deletedPlacementIds,
            incentiveRows: incentiveProjection?.incentiveRows || [],
            incentiveEvents: incentiveProjection?.incentiveEventRows || [],
            vendorPayoutRows: vendorPayoutProjection?.payoutRows || [],
            vendorPayoutEvents: vendorPayoutProjection?.eventRows || [],
            vendorPayoutPayments: vendorPayoutProjection?.paymentRows || [],
          });
        } catch {
          if (vendorPayoutProjection?.hasChanges && !placementProjection.hasChanges && !incentiveProjection?.hasChanges) {
            return { status: 503, body: { error: 'Vendor payout relational persistence is unavailable. Apply and verify the vendor payout ledger migration.', code: 'VENDOR_PAYOUT_PERSISTENCE_UNAVAILABLE' } };
          }
          if (incentiveProjection?.hasChanges && !placementProjection.hasChanges) {
            return { status: 503, body: { error: 'Recruiter incentive relational persistence is unavailable. Apply and verify the recruiter incentive ledger migration.', code: 'RECRUITER_INCENTIVE_PERSISTENCE_UNAVAILABLE' } };
          }
          return { status: 503, body: { error: 'Offer, placement and replacement guarantee changes could not be persisted atomically. Apply and verify the placement lifecycle migration.', code: 'PLACEMENT_PERSISTENCE_UNAVAILABLE' } };
        }
        if (!persisted.saved && persisted.reason === 'vendor_payout_invalid') return { status: 400, body: { error: 'Vendor payout ledger rejected invalid terms, payment facts or event metadata.', code: 'VENDOR_PAYOUT_INVALID' } };
        if (!persisted.saved && ['vendor_payout_conflict', 'vendor_payout_link_conflict'].includes(persisted.reason)) return { status: 409, body: { error: 'Vendor payout or payment changed concurrently or conflicts with its joined placement. Reload and resolve the conflict.', code: 'VENDOR_PAYOUT_CONFLICT' } };
        if (!persisted.saved && persisted.reason === 'incentive_invalid') {
          return { status: 400, body: { error: 'Recruiter incentive ledger rejected an invalid amount, status or event snapshot.', code: 'RECRUITER_INCENTIVE_INVALID' } };
        }
        if (!persisted.saved && ['incentive_conflict', 'incentive_link_conflict'].includes(persisted.reason)) {
          return { status: 409, body: { error: 'Recruiter incentive changed concurrently or conflicts with its joined placement. Reload and resolve the conflict.', code: 'RECRUITER_INCENTIVE_CONFLICT' } };
        }
        if (!persisted.saved && ['placement_conflict', 'placement_link_conflict', 'placement_event_conflict'].includes(persisted.reason)) {
          return { status: 409, body: { error: 'A placement, offer-document or replacement guarantee record changed concurrently or conflicts with existing history. Reload and resolve the conflict.', code: 'PLACEMENT_RECORD_CONFLICT' } };
        }
        if (!persisted.saved) {
          return { status: 409, body: { error: 'Workspace changed while offer or placement changes were being saved. Reload and retry.', code: 'WORKSPACE_CONFLICT' } };
        }
      } else if (interviewResult.events.length) {
        if (typeof stores.recordRecruitmentWorkflow !== 'function') return {status:503,body:{error:'Interview relational persistence is not installed. Apply the interview lifecycle migration before changing interviews.',code:'INTERVIEW_PERSISTENCE_UNAVAILABLE'}};
        let persisted;
        try { persisted=await stores.recordRecruitmentWorkflow({expectedWorkspace:current,workspace:validatedWorkspace,auditEvents,
          submissions:submissionResult.changedSubmissions,pipelineEvents:submissionResult.events,interviews:interviewResult.changedInterviews,interviewEvents:interviewResult.events}); }
        catch { return {status:503,body:{error:'Interview changes could not be persisted atomically. Apply and verify the interview lifecycle migration.',code:'INTERVIEW_PERSISTENCE_UNAVAILABLE'}}; }
        if(!persisted.saved&&persisted.reason==='schedule_conflict') return {status:409,body:{error:'The interview slot conflicts with another scheduled candidate or interviewer. Choose a different slot.',code:'INTERVIEW_SCHEDULE_CONFLICT'}};
        if(!persisted.saved&&persisted.reason==='interview_conflict') return {status:409,body:{error:'The interview reference or event already exists with different data. Reload and resolve the conflict.',code:'INTERVIEW_RECORD_CONFLICT'}};
        if(!persisted.saved) return {status:409,body:{error:'Workspace changed while interview or pipeline changes were being saved. Reload and retry.',code:'WORKSPACE_CONFLICT'}};
      } else if (candidateResult.candidateEvents.length || submissionResult.events.length) {
        if(typeof stores.recordCandidatePipeline!=='function') return {status:503,body:{error:'Candidate profile and pipeline relational persistence is not installed. Apply the candidate registry and pipeline migrations before changing profiles or submissions.',code:'CANDIDATE_PIPELINE_PERSISTENCE_UNAVAILABLE'}};
        const persisted = await stores.recordCandidatePipeline({
          expectedWorkspace: current,
          workspace: validatedWorkspace,
          auditEvents,
          submissions: submissionResult.changedSubmissions,
          pipelineEvents: submissionResult.events,
          candidateRows: candidateResult.candidateRows,
          candidateSkills: candidateResult.candidateSkills,
          candidateEmployments: candidateResult.candidateEmployments,
          candidateEducation: candidateResult.candidateEducation,
          candidateEvents: candidateResult.candidateEvents,
        });
        if(!persisted.saved) return {status:409,body:{error:'Workspace changed while the candidate pipeline was being saved. Reload and retry.',code:'WORKSPACE_CONFLICT'}};
      } else {
        await stores.writeStore('workspace',validatedWorkspace);
        await persistAudit(stores,auditEvents);
      }
      return { status: 200, body: { ok: true, workspace: workspaceVisibleTo(validatedWorkspace, actor, roles, planEnforcement) } };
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
