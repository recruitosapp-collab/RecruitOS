import { readJsonObject } from './readJsonBody.js';
import { resolveWorkspaceEntitlements, isModuleEnabled } from '../server/entitlementService.js';
import { encryptWebhookSecret, isSafeWebhookEndpoint, parseWebhookAllowedHosts } from './webhookDelivery.js';
import { normalizeTenantId } from './requestTenant.js';
import { listRequirementsFromWorkspace, parseRequirementListQuery } from '../server/requirementRegistryQuery.js';
import { listCandidatesFromWorkspace, parseCandidateListQuery } from '../server/candidateRegistryQuery.js';
import { listInterviewsFromWorkspace, parseInterviewListQuery } from '../server/interviewRegistryQuery.js';
import { listPlacementsFromWorkspace, parsePlacementListQuery } from '../server/placementRegistryQuery.js';
import { listAgreementsFromWorkspace, parseAgreementListQuery } from '../server/agreementRegistryQuery.js';
import { listFinanceRegistryFromWorkspace, parseFinanceRegistryQuery } from '../server/financeRegistryQuery.js';
import { listClientsFromWorkspace, parseClientListQuery } from '../server/clientRegistryQuery.js';
import { listSubmissionsFromWorkspace, parseSubmissionListQuery } from '../server/submissionRegistryQuery.js';
import { listPartnerRegistryFromWorkspace, parsePartnerRegistryQuery } from '../server/partnerRegistryQuery.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RESOURCE_DEFINITIONS = Object.freeze({
  clients: {
    module: 'Leads & CRM', scope: 'clients:read', store: 'clients',
    fields: ['id', 'clientCode', 'companyName', 'name', 'industry', 'companySize', 'status', 'pipelineStage', 'ownerId', 'source', 'createdAt', 'updatedAt'],
  },
  requirements: {
    module: 'Requirements', scope: 'requirements:read', store: 'requirements',
    fields: ['id', 'requirementCode', 'code', 'title', 'clientId', 'agreementId', 'status', 'priority', 'openings', 'location', 'minExperience', 'maxExperience', 'minSalary', 'maxSalary', 'skills', 'assignedRecruiterId', 'accountManagerId', 'createdAt', 'updatedAt'],
    detailFields: ['id', 'requirementCode', 'code', 'title', 'clientId', 'client', 'agreementId', 'agreementVersion', 'agreementName', 'status', 'priority', 'openings', 'location', 'minExperience', 'maxExperience', 'minSalary', 'maxSalary', 'salaryMinMinor', 'salaryMaxMinor', 'currency', 'skills', 'billingTerms', 'tatDays', 'dueDate', 'description', 'assignedRecruiterId', 'accountManagerId', 'candidateSubmissionCount', 'interviewCount', 'history', 'createdAt', 'updatedAt'],
  },
  candidates: {
    module: 'Candidates', scope: 'candidates:read', store: 'candidates',
    fields: ['id', 'candidateCode', 'code', 'status', 'skills', 'experience', 'consentStatus', 'consentDate', 'recruiterId', 'vendorId', 'needsReview', 'createdAt', 'updatedAt'],
    detailFields: ['id', 'candidateCode', 'code', 'role', 'status', 'source', 'recruiterId', 'vendorId', 'skills', 'experience', 'consentStatus', 'consentDate', 'needsReview', 'history', 'createdAt', 'updatedAt'],
    piiFields: ['name', 'email', 'phone', 'mobile', 'alternatePhone', 'location', 'workHistory', 'education', 'consentWithdrawnAt', 'retentionUntil'],
  },
  submissions: {
    module: 'Candidates', scope: 'submissions:read', store: 'submissions',
    fields: ['id', 'submissionId', 'candidateId', 'requirementId', 'requirementCode', 'clientId', 'recruiterId', 'vendorId', 'source', 'stage', 'status', 'submittedAt', 'updatedAt', 'pipelineHistory'],
    detailFields: ['id', 'submissionId', 'candidateId', 'requirementId', 'requirementCode', 'clientId', 'recruiterId', 'vendorId', 'source', 'stage', 'status', 'submittedAt', 'createdAt', 'updatedAt', 'pipelineHistory'],
    piiFields: ['candidateName'],
  },
  interviews: {
    module: 'Interviews', scope: 'interviews:read', store: 'interviews',
    fields: ['id', 'recordCode', 'candidateId', 'candidateCode', 'requirementId', 'clientId', 'client', 'role', 'round', 'submissionId', 'scheduledAt', 'date', 'time', 'timeZone', 'durationMinutes', 'startAtUtc', 'endAtUtc', 'type', 'interviewer', 'meetingLink', 'status', 'outcome', 'feedbackStatus', 'createdAt', 'updatedAt'],
    detailFields: ['id', 'recordCode', 'candidateId', 'candidateCode', 'requirementId', 'clientId', 'client', 'role', 'round', 'date', 'time', 'timeZone', 'durationMinutes', 'startAtUtc', 'endAtUtc', 'type', 'interviewer', 'meetingLink', 'status', 'outcome', 'feedback', 'followUpDate', 'cancelReason', 'history', 'createdAt', 'updatedAt'],
    piiFields: ['candidate'],
  },
  placements: {
    module: 'Placements', scope: 'placements:read', store: 'Placements',
    fields: ['id', 'placementCode', 'candidateId', 'requirementId', 'clientId', 'recruiterId', 'vendorId', 'status', 'offeredCtc', 'offerDate', 'joiningDate', 'placementFee', 'currency', 'guaranteeDays', 'guaranteeEndDate', 'replacementCaseStatus', 'createdAt', 'updatedAt'],
    detailFields: ['id', 'placementCode', 'recordCode', 'candidateId', 'candidateCode', 'clientId', 'clientName', 'requirementId', 'role', 'recruiterId', 'vendorId', 'status', 'offeredCtc', 'offerDate', 'joiningDate', 'placementFee', 'currency', 'guaranteeDays', 'guaranteeEndDate', 'offerChecklist', 'offerChecklistHistory', 'replacementCaseStatus', 'replacementCaseId', 'replacementReportedAt', 'replacementOpenedAt', 'replacementClosedAt', 'replacementCaseHistory', 'createdAt', 'updatedAt'],
    piiFields: ['candidateName'],
  },
  invoices: {
    module: 'Invoices', scope: 'invoices:read', store: 'Invoices',
    fields: ['id', 'invoiceNumber', 'clientId', 'agreementId', 'issueDate', 'dueDate', 'currency', 'subtotal', 'tax', 'tds', 'total', 'balance', 'creditBalance', 'status', 'createdAt', 'updatedAt'],
    detailFields: ['id', 'invoiceNumber', 'clientId', 'agreementId', 'issueDate', 'dueDate', 'currency', 'subtotal', 'tax', 'tds', 'total', 'balance', 'creditBalance', 'status', 'lineItemCount', 'adjustmentCount', 'createdAt', 'updatedAt'],
  },
  collections: {
    module: 'Collections', scope: 'collections:read', store: 'Collections',
    fields: ['id', 'invoiceId', 'clientId', 'reference', 'amount', 'currency', 'method', 'status', 'receivedAt', 'collectionOwnerId', 'nextFollowUpAt', 'createdAt', 'updatedAt'],
    detailFields: ['id', 'invoiceId', 'clientId', 'reference', 'amount', 'currency', 'method', 'status', 'receivedAt', 'collectionOwnerId', 'nextFollowUpAt', 'createdAt', 'updatedAt'],
  },
  agreements: {
    module: 'Agreements', scope: 'agreements:read', store: 'Agreements',
    fields: ['id', 'agreementCode', 'clientId', 'name', 'type', 'status', 'effectiveDate', 'expiryDate', 'currency', 'feeModel', 'feePercent', 'fixedFee', 'paymentTerms', 'replacementDays', 'currentVersion', 'createdAt', 'updatedAt'],
    detailFields: ['id', 'agreementCode', 'clientId', 'clientName', 'name', 'type', 'status', 'currency', 'feeModel', 'feePercent', 'fixedFee', 'retainerAmount', 'shortlistAmount', 'completionAmount', 'staffingRate', 'staffingUnit', 'paymentTerms', 'replacementDays', 'noticePeriod', 'effectiveDate', 'expiryDate', 'annualValue', 'currentVersion', 'approvedAt', 'versionCount', 'eventCount', 'latestEventAt', 'versions', 'history', 'createdAt', 'updatedAt'],
  },
  recruiters: {
    module: 'Recruiters', scope: 'recruiters:read', store: 'Recruiters',
    fields: ['id', 'recruiterCode', 'status', 'specialties', 'target', 'createdAt', 'updatedAt'],
  },
  vendors: {
    module: 'Vendors', scope: 'vendors:read', store: 'Vendors',
    fields: ['id', 'vendorCode', 'companyName', 'status', 'specialty', 'commissionPercent', 'createdAt', 'updatedAt'],
  },
});

export const PUBLIC_API_SCOPES = Object.freeze([
  'clients:read', 'requirements:read', 'candidates:read', 'candidates:pii:read',
  'submissions:read', 'interviews:read', 'placements:read', 'invoices:read',
  'collections:read', 'agreements:read', 'recruiters:read', 'vendors:read',
]);

export const WEBHOOK_EVENT_REGISTRY = Object.freeze([
  { type: 'client.created', description: 'A client record was created.' },
  { type: 'client.updated', description: 'A client record was updated.' },
  { type: 'agreement.created', description: 'A client agreement was created.' },
  { type: 'agreement.updated', description: 'A client agreement was updated.' },
  { type: 'agreement.status_changed', description: 'A client agreement status changed.' },
  { type: 'requirement.created', description: 'A job requirement was created.' },
  { type: 'requirement.updated', description: 'A job requirement was updated.' },
  { type: 'candidate.created', description: 'A candidate profile was created.' },
  { type: 'candidate.updated', description: 'A candidate profile was updated.' },
  { type: 'candidate.consent_withdrawn', description: 'Candidate consent was withdrawn.' },
  { type: 'submission.created', description: 'A candidate submission was created.' },
  { type: 'submission.stage_changed', description: 'A submission pipeline stage changed.' },
  { type: 'interview.scheduled', description: 'An interview was scheduled.' },
  { type: 'interview.updated', description: 'An interview was updated or rescheduled.' },
  { type: 'interview.completed', description: 'An interview outcome was recorded.' },
  { type: 'placement.created', description: 'A placement was created.' },
  { type: 'placement.updated', description: 'A placement was updated.' },
  { type: 'placement.joined', description: 'A candidate joining was confirmed.' },
  { type: 'invoice.created', description: 'An invoice was created.' },
  { type: 'invoice.updated', description: 'An invoice was updated.' },
  { type: 'invoice.status_changed', description: 'An invoice status changed.' },
  { type: 'invoice.adjustment.status_changed', description: 'A credit or debit adjustment approval status changed.' },
  { type: 'collection.received', description: 'A payment or collection was recorded.' },
  { type: 'collection.voided', description: 'A recorded payment receipt was voided.' },
  { type: 'recruiter.created', description: 'A recruiter profile was created.' },
  { type: 'recruiter.updated', description: 'A recruiter public profile or attribution changed.' },
  { type: 'recruiter.status_changed', description: 'A recruiter status changed.' },
  { type: 'recruiter.archived', description: 'A recruiter profile was removed from the active workspace register.' },
  { type: 'vendor.created', description: 'A vendor profile was created.' },
  { type: 'vendor.updated', description: 'A vendor public profile or attribution changed.' },
  { type: 'vendor.status_changed', description: 'A vendor status changed.' },
  { type: 'vendor.archived', description: 'A vendor profile was removed from the active workspace register.' },
  { type: 'test.ping', description: 'A test delivery requested by the workspace owner.' },
]);

const SCOPE_TO_MODULE = Object.freeze({
  'clients:read': 'Leads & CRM',
  'requirements:read': 'Requirements',
  'candidates:read': 'Candidates',
  'candidates:pii:read': 'Candidates',
  'submissions:read': 'Candidates',
  'interviews:read': 'Interviews',
  'placements:read': 'Placements',
  'invoices:read': 'Invoices',
  'collections:read': 'Collections',
  'agreements:read': 'Agreements',
  'recruiters:read': 'Recruiters',
  'vendors:read': 'Vendors',
});

function json(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  });
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

function base64Url(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function sha256Hex(value, cryptoImpl) {
  const digest = await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function makeSecret(cryptoImpl) {
  return base64Url(cryptoImpl.getRandomValues(new Uint8Array(32)));
}

function apiToken(keyId, secret, credentialType = 'api_key', environment = 'production') {
  const prefix = credentialType === 'oauth_access_token' ? 'oauth' : (environment === 'preview' ? 'test' : 'live');
  return 'ros_' + prefix + '_' + keyId + '_' + secret;
}

function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

async function ownerContext(request, { sessions, stores, now }) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  try {
    const session = await sessions.get(token);
    if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return { response: json({ error: 'Sign in required.' }, 401) };
    const [users, roles] = await Promise.all([stores.readStore('users'), stores.readStore('roles')]);
    if (!Array.isArray(users) || !Array.isArray(roles)) return { response: json({ error: 'Workspace identity configuration is unavailable.' }, 503) };
    const actor = users.find((user) => user?.id === session.userId && user.active === true);
    if (!actor) return { response: json({ error: 'Sign in required.' }, 401) };
    if (actor.isOwner !== true) return { response: json({ error: 'Only the workspace owner can manage integrations.' }, 403) };
    return { actor, roles };
  } catch {
    return { response: json({ error: 'Workspace owner authorization could not be verified.' }, 503) };
  }
}

function validateScopes(scopes, roles, roleId) {
  if (!Array.isArray(scopes) || !scopes.length || scopes.length > 20) return 'Choose one or more supported read scopes.';
  const unique = [...new Set(scopes)];
  if (unique.length !== scopes.length || unique.some((scope) => !PUBLIC_API_SCOPES.includes(scope))) return 'One or more API scopes are unsupported.';
  if (unique.includes('candidates:pii:read') && !unique.includes('candidates:read')) return 'Candidate PII scope also requires candidates:read.';
  const role = roles.find((item) => item?.id === roleId && item.active !== false);
  if (!role || !Array.isArray(role.modules)) return 'Choose an active workspace role.';
  if (unique.some((scope) => !role.modules.includes(SCOPE_TO_MODULE[scope]))) return 'The selected role does not include every requested API module.';
  return null;
}

function validateExpiry(value, now) {
  if (value === null || value === undefined || value === '') return null;
  const expiry = Date.parse(value);
  if (!Number.isFinite(expiry) || expiry <= now || expiry > now + 365 * 24 * 60 * 60 * 1000) return false;
  return new Date(expiry).toISOString();
}

function parseApiCredential(request) {
  const authorization = request.headers.get('authorization') || '';
  const match = authorization.match(/^Bearer ros_(live|test|oauth)_([0-9a-f-]{36})_([A-Za-z0-9_-]{43})$/i);
  if (!match || !UUID.test(match[2])) return null;
  return {
    keyId: match[2].toLowerCase(),
    secret: match[3],
    credentialType: match[1] === 'oauth' ? 'oauth_access_token' : 'api_key',
    environmentTag: match[1] === 'test' ? 'preview' : match[1] === 'live' ? 'production' : null,
  };
}

function resourceRows(workspace, definition) {
  if (definition.store === 'clients' || definition.store === 'requirements'
    || definition.store === 'candidates' || definition.store === 'interviews') {
    return Array.isArray(workspace?.[definition.store]) ? workspace[definition.store] : [];
  }
  if (definition.store === 'submissions') {
    if (Array.isArray(workspace?.submissions)) return workspace.submissions;
    return (Array.isArray(workspace?.candidates) ? workspace.candidates : []).flatMap((candidate) => (
      (Array.isArray(candidate?.submissions) ? candidate.submissions : []).map((submission) => ({
        ...submission,
        candidateId: submission.candidateId || candidate.id,
        candidateName: submission.candidateName || candidate.name,
      }))
    ));
  }
  return Array.isArray(workspace?.workspaceData?.[definition.store]) ? workspace.workspaceData[definition.store] : [];
}

function projectRecord(row, definition, allowPii, detail = false) {
  const baseFields = detail && Array.isArray(definition.detailFields) ? definition.detailFields : definition.fields;
  const fields = allowPii && definition.piiFields ? [...baseFields, ...definition.piiFields] : baseFields;
  const projected = Object.fromEntries(fields.filter((field) => Object.prototype.hasOwnProperty.call(row || {}, field)).map((field) => [field, row[field]]));
  if (detail && definition === RESOURCE_DEFINITIONS.requirements && Object.prototype.hasOwnProperty.call(projected, 'history')) {
    projected.history = Array.isArray(projected.history)
      ? projected.history.slice(0, 50).map((event) => ({
        eventId: event?.eventId,
        type: event?.type,
        fromStatus: event?.fromStatus,
        toStatus: event?.toStatus,
        changedFields: Array.isArray(event?.changedFields) ? event.changedFields.slice(0, 80) : [],
        occurredAt: event?.occurredAt,
      }))
      : undefined;
  }
  if (detail && definition === RESOURCE_DEFINITIONS.candidates && Object.prototype.hasOwnProperty.call(projected, 'history')) {
    projected.history = Array.isArray(projected.history)
      ? projected.history.slice(0, 50).map((event) => ({
        eventId: event?.eventId,
        action: event?.action,
        changedFields: Array.isArray(event?.changedFields) ? event.changedFields.slice(0, 80) : [],
        occurredAt: event?.occurredAt,
      }))
      : [];
  }
  if (detail && definition === RESOURCE_DEFINITIONS.submissions && Object.prototype.hasOwnProperty.call(projected, 'pipelineHistory')) {
    projected.pipelineHistory = Array.isArray(projected.pipelineHistory)
      ? projected.pipelineHistory.slice(-50).map((event) => ({
        eventId: event?.eventId || event?.id,
        fromStage: event?.fromStage || null,
        toStage: event?.toStage || event?.stage,
        action: event?.action,
        occurredAt: event?.occurredAt || event?.at,
      })).filter((event) => typeof event.eventId === 'string' && typeof event.toStage === 'string'
        && typeof event.action === 'string' && typeof event.occurredAt === 'string')
      : [];
  }
  if (detail && definition === RESOURCE_DEFINITIONS.interviews && Object.prototype.hasOwnProperty.call(projected, 'history')) {
    projected.history = Array.isArray(projected.history)
      ? projected.history.slice(0, 50).map((event) => ({
        eventId: event?.eventId || event?.id,
        action: event?.action,
        changedFields: Array.isArray(event?.changedFields) ? event.changedFields.slice(0, 20)
          : Array.isArray(event?.changes) ? event.changes.slice(0, 20) : [],
        occurredAt: event?.occurredAt || event?.at,
      }))
      : [];
  }
  if (detail && definition === RESOURCE_DEFINITIONS.agreements) {
    projected.versions = Array.isArray(projected.versions)
      ? projected.versions.slice(-50).map((version) => ({
        version: version?.version,
        status: version?.status,
        createdAt: version?.createdAt,
        terms: version?.terms && typeof version.terms === 'object' ? {
          agreement: version.terms.agreement,
          type: version.terms.type,
          feeModel: version.terms.feeModel,
          feeRate: version.terms.feeRate,
          fixedFee: version.terms.fixedFee,
          retainerAmount: version.terms.retainerAmount,
          shortlistAmount: version.terms.shortlistAmount,
          completionAmount: version.terms.completionAmount,
          staffingRate: version.terms.staffingRate,
          staffingUnit: version.terms.staffingUnit,
          paymentTerms: version.terms.paymentTerms,
          replacementDays: version.terms.replacementDays,
          noticePeriod: version.terms.noticePeriod,
          startDate: version.terms.startDate,
          endDate: version.terms.endDate,
          annualValue: version.terms.annualValue,
          currency: version.terms.currency,
          status: version.terms.status,
        } : undefined,
      })).filter((version) => Number.isInteger(version.version) && typeof version.status === 'string'
        && typeof version.createdAt === 'string' && version.terms)
      : [];
    projected.history = Array.isArray(projected.history)
      ? projected.history.slice(-50).map((event) => ({
        eventId: event?.eventId,
        status: event?.status,
        occurredAt: event?.occurredAt,
      })).filter((event) => typeof event.eventId === 'string'
        && typeof event.status === 'string' && typeof event.occurredAt === 'string')
      : [];
  }
  if (detail && definition === RESOURCE_DEFINITIONS.placements) {
    projected.offerChecklist = Array.isArray(projected.offerChecklist)
      ? projected.offerChecklist.slice(0, 100).map((item) => ({
        id: item?.id,
        label: item?.label,
        required: item?.required === true,
        done: item?.done === true,
        completedAt: item?.completedAt || item?.completed_at || null,
      })).filter((item) => typeof item.id === 'string' && typeof item.label === 'string')
      : [];
    projected.offerChecklistHistory = Array.isArray(projected.offerChecklistHistory)
      ? projected.offerChecklistHistory.slice(-20).map((event) => ({
        eventId: event?.eventId || event?.event_id || event?.id,
        documentId: event?.documentId || event?.document_id,
        action: event?.action,
        label: event?.label,
        occurredAt: event?.occurredAt || event?.occurred_at || event?.at,
      })).filter((event) => typeof event.eventId === 'string' && typeof event.documentId === 'string'
        && typeof event.action === 'string' && typeof event.occurredAt === 'string')
      : [];
    projected.replacementCaseHistory = Array.isArray(projected.replacementCaseHistory)
      ? projected.replacementCaseHistory.slice(-20).map((event) => ({
        eventId: event?.eventId || event?.event_id || event?.id,
        action: event?.action,
        fromStatus: event?.fromStatus || event?.from_status,
        toStatus: event?.toStatus || event?.to_status,
        occurredAt: event?.occurredAt || event?.occurred_at || event?.at,
      })).filter((event) => typeof event.eventId === 'string' && typeof event.action === 'string'
        && typeof event.fromStatus === 'string' && typeof event.toStatus === 'string'
        && typeof event.occurredAt === 'string')
      : [];
  }
  return projected;
}

const RESOURCE_QUERY_KEYS = Object.freeze({
  clients: ['q', 'page', 'per_page', 'status', 'lead_stage', 'owner_id', 'follow_up_from', 'follow_up_to'],
  requirements: ['q', 'page', 'per_page', 'status', 'priority', 'client_id', 'recruiter_id', 'account_manager_id', 'due_from', 'due_to'],
  candidates: ['q', 'page', 'per_page', 'status', 'recruiter_id', 'vendor_id'],
  submissions: ['page', 'per_page', 'status', 'client_id', 'requirement_id', 'candidate_id', 'recruiter_id', 'vendor_id'],
  interviews: ['page', 'per_page', 'status', 'outcome', 'type', 'candidate_id', 'requirement_id', 'interviewer', 'date_from', 'date_to'],
  placements: ['q', 'page', 'per_page', 'status', 'case_status', 'client_id', 'candidate_id', 'requirement_id', 'recruiter_id', 'vendor_id', 'date_from', 'date_to'],
  invoices: ['q', 'page', 'per_page', 'status', 'client_id', 'invoice_id', 'agreement_id', 'candidate_id', 'date_from', 'date_to'],
  collections: ['q', 'page', 'per_page', 'status', 'client_id', 'invoice_id', 'owner_id', 'owner', 'date_from', 'date_to', 'follow_up_from', 'follow_up_to'],
  agreements: ['q', 'page', 'per_page', 'status', 'type', 'client_id', 'effective_from', 'effective_to', 'expiry_from', 'expiry_to'],
  recruiters: ['q', 'page', 'per_page', 'status'],
  vendors: ['q', 'page', 'per_page', 'status'],
});

const REGISTRY_READERS = Object.freeze({
  clients: { method: 'listClientRegistry', parse: parseClientListQuery, fallback: listClientsFromWorkspace },
  requirements: {
    method: 'listRequirementRegistry',
    parse: parseRequirementListQuery,
    fallback: listRequirementsFromWorkspace,
  },
  candidates: {
    method: 'listCandidateRegistry',
    parse: parseCandidateListQuery,
    fallback: listCandidatesFromWorkspace,
  },
  submissions: {
    method: 'listSubmissionRegistry',
    parse: parseSubmissionListQuery,
    fallback: listSubmissionsFromWorkspace,
  },
  interviews: {
    method: 'listInterviewRegistry',
    parse: parseInterviewListQuery,
    fallback: listInterviewsFromWorkspace,
  },
  placements: {
    method: 'listPlacementRegistry',
    parse: parsePlacementListQuery,
    fallback: listPlacementsFromWorkspace,
  },
  agreements: {
    method: 'listAgreementRegistry',
    parse: parseAgreementListQuery,
    fallback: listAgreementsFromWorkspace,
  },
  invoices: {
    method: 'listFinanceRegistry',
    parse: (params) => parseFinanceRegistryQuery(params, 'invoices'),
    fallback: listFinanceRegistryFromWorkspace,
  },
  collections: {
    method: 'listFinanceRegistry',
    parse: (params) => parseFinanceRegistryQuery(params, 'collections'),
    fallback: listFinanceRegistryFromWorkspace,
  },
  recruiters: {
    method: 'listPartnerRegistry',
    parse: (params) => parsePartnerRegistryQuery(params, 'recruiters'),
    fallback: listPartnerRegistryFromWorkspace,
  },
  vendors: {
    method: 'listPartnerRegistry',
    parse: (params) => parsePartnerRegistryQuery(params, 'vendors'),
    fallback: listPartnerRegistryFromWorkspace,
  },
});

const PII_SEARCH_RESOURCES = new Set(['candidates', 'submissions', 'placements', 'invoices']);

function parseListQuery(url, resource) {
  const allowed = new Set(RESOURCE_QUERY_KEYS[resource] || ['q', 'page', 'per_page', 'status']);
  for (const key of url.searchParams.keys()) {
    if (!allowed.has(key)) return { error: 'Unsupported query parameter: ' + key };
    if (url.searchParams.getAll(key).length !== 1) {
      return { error: 'Query parameters must not be repeated: ' + key };
    }
  }
  const pageRaw = url.searchParams.get('page') || '1';
  const sizeRaw = url.searchParams.get('per_page') || '25';
  if (!/^[1-9]\d{0,4}$/.test(pageRaw) || !/^(?:[1-9]|[1-4]\d|50)$/.test(sizeRaw)) {
    return { error: 'Pagination values are invalid. page must be 1–10000 and per_page must be 1–50.' };
  }
  const page = Number(pageRaw);
  const perPage = Number(sizeRaw);
  if (page > 10_000) return { error: 'Requested page exceeds the supported range.' };
  const offset = (page - 1) * perPage;
  if (!Number.isSafeInteger(offset) || offset > 500_000) return { error: 'Requested page exceeds the supported range.' };
  const value = {
    page,
    perPage,
    query: String(url.searchParams.get('q') || '').trim().toLowerCase(),
    status: String(url.searchParams.get('status') || '').trim(),
    leadStage: String(url.searchParams.get('lead_stage') || '').trim(),
    priority: String(url.searchParams.get('priority') || '').trim(),
    clientId: String(url.searchParams.get('client_id') || '').trim(),
    recruiterId: String(url.searchParams.get('recruiter_id') || '').trim(),
    accountManagerId: String(url.searchParams.get('account_manager_id') || '').trim(),
    vendorId: String(url.searchParams.get('vendor_id') || '').trim(),
    requirementId: String(url.searchParams.get('requirement_id') || '').trim(),
    candidateId: String(url.searchParams.get('candidate_id') || '').trim(),
    invoiceId: String(url.searchParams.get('invoice_id') || '').trim(),
    agreementId: String(url.searchParams.get('agreement_id') || '').trim(),
    ownerId: String(url.searchParams.get('owner_id') || '').trim(),
    owner: String(url.searchParams.get('owner') || '').trim(),
    outcome: String(url.searchParams.get('outcome') || '').trim(),
    type: String(url.searchParams.get('type') || '').trim(),
    caseStatus: String(url.searchParams.get('case_status') || '').trim(),
    interviewer: String(url.searchParams.get('interviewer') || '').trim(),
    dueFrom: String(url.searchParams.get('due_from') || '').trim(),
    dueTo: String(url.searchParams.get('due_to') || '').trim(),
    dateFrom: String(url.searchParams.get('date_from') || '').trim(),
    dateTo: String(url.searchParams.get('date_to') || '').trim(),
    followUpFrom: String(url.searchParams.get('follow_up_from') || '').trim(),
    followUpTo: String(url.searchParams.get('follow_up_to') || '').trim(),
    effectiveFrom: String(url.searchParams.get('effective_from') || '').trim(),
    effectiveTo: String(url.searchParams.get('effective_to') || '').trim(),
    expiryFrom: String(url.searchParams.get('expiry_from') || '').trim(),
    expiryTo: String(url.searchParams.get('expiry_to') || '').trim(),
  };
  if (value.query.length > 120 || value.status.length > 64 || value.priority.length > 32
    || value.caseStatus.length > 64 || value.type.length > 64 || value.owner.length > 128 || value.leadStage.length > 64
    || [value.clientId, value.recruiterId, value.accountManagerId, value.vendorId, value.requirementId, value.candidateId, value.invoiceId, value.agreementId, value.ownerId].some((item) => item.length > 128)
    || value.outcome.length > 32 || value.interviewer.length > 120
    || [value.dueFrom, value.dueTo, value.dateFrom, value.dateTo, value.followUpFrom, value.followUpTo, value.effectiveFrom, value.effectiveTo, value.expiryFrom, value.expiryTo].some((item) => item.length > 10)) {
    return { error: 'A filter exceeds its length limit.' };
  }
  return { value };
}

function registrySearchParams(resource, filters) {
  const params = new URLSearchParams();
  const values = {
    q: filters.query,
    status: filters.status,
    page: String(filters.page),
    pageSize: String(filters.perPage),
  };
  const resourceValues = {
    clients: { leadStage: filters.leadStage, ownerId: filters.ownerId, followUpFrom: filters.followUpFrom, followUpTo: filters.followUpTo },
    requirements: {
      priority: filters.priority,
      clientId: filters.clientId,
      recruiterId: filters.recruiterId,
      accountManagerId: filters.accountManagerId,
      dueFrom: filters.dueFrom,
      dueTo: filters.dueTo,
    },
    candidates: {
      recruiterId: filters.recruiterId,
      vendorId: filters.vendorId,
    },
    submissions: {
      clientId: filters.clientId,
      requirementId: filters.requirementId,
      candidateId: filters.candidateId,
      recruiterId: filters.recruiterId,
      vendorId: filters.vendorId,
    },
    interviews: {
      outcome: filters.outcome,
      type: filters.type,
      candidateId: filters.candidateId,
      requirementId: filters.requirementId,
      interviewer: filters.interviewer,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
    },
    placements: {
      caseStatus: filters.caseStatus,
      candidateId: filters.candidateId,
      clientId: filters.clientId,
      requirementId: filters.requirementId,
      recruiterId: filters.recruiterId,
      vendorId: filters.vendorId,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
    },
    agreements: {
      type: filters.type,
      clientId: filters.clientId,
      effectiveFrom: filters.effectiveFrom,
      effectiveTo: filters.effectiveTo,
      expiryFrom: filters.expiryFrom,
      expiryTo: filters.expiryTo,
    },
    invoices: {
      clientId: filters.clientId,
      invoiceId: filters.invoiceId,
      agreementId: filters.agreementId,
      candidateId: filters.candidateId,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
    },
    collections: {
      clientId: filters.clientId,
      invoiceId: filters.invoiceId,
      ownerId: filters.ownerId,
      owner: filters.owner,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      followUpFrom: filters.followUpFrom,
      followUpTo: filters.followUpTo,
    },
  }[resource] || {};
  if (resource === 'invoices' || resource === 'collections') {
    params.set('view', resource);
  }
  for (const [key, value] of Object.entries({ ...values, ...resourceValues })) {
    if (value !== '' && value != null) params.set(key, value);
  }
  return params;
}

async function readNormalizedRegistryPage(resource, stores, filters) {
  const definition = REGISTRY_READERS[resource];
  if (!definition) return null;
  const parsed = definition.parse(registrySearchParams(resource, filters));
  if (!parsed.ok) return { invalid: parsed.error };
  const reader = stores?.[definition.method];
  if (typeof reader !== 'function') throw new Error('The tenant registry read adapter is unavailable.');
  const page = await reader.call(stores, parsed.value);
  if (!page || typeof page !== 'object' || !Array.isArray(page.rows)
    || !Number.isSafeInteger(page.total) || page.total < 0
    || typeof page.projectionReady !== 'boolean') {
    throw new Error('The tenant registry returned an invalid page.');
  }
  if (page.projectionReady) return page;
  if (page.rows.length !== 0 || page.total !== 0) throw new Error('The tenant registry returned an inconsistent compatibility marker.');
  if (resource === 'invoices' || resource === 'collections') {
    throw new Error('The normalized finance projection is not ready; workspace fallback is disabled.');
  }
  const workspace = await stores.readStore('workspace');
  if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace)) {
    throw new Error('The tenant compatibility workspace is unavailable.');
  }
  return definition.fallback(workspace, parsed.value);
}

const CANDIDATE_PROFILE_HISTORY_FIELDS = new Set([
  'recordCode', 'name', 'role', 'email', 'phone', 'location', 'experience', 'skills',
  'status', 'source', 'recruiterId', 'recruiter', 'vendorId', 'vendorName',
  'workHistory', 'education', 'consentStatus', 'consentDate', 'retentionUntil',
]);
const CANDIDATE_ACTIVITY_ID = /^ACT-([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

function normalizeCandidateProfileHistory(activities) {
  if (!Array.isArray(activities)) return [];
  return activities.filter((activity) => {
    const match = CANDIDATE_ACTIVITY_ID.exec(String(activity?.id || ''));
    return match && ['Candidate profile created', 'Candidate profile updated'].includes(activity?.action)
      && Number.isFinite(Date.parse(String(activity?.at || '')));
  }).slice(0, 50).map((activity) => {
    const match = CANDIDATE_ACTIVITY_ID.exec(String(activity.id));
    const changedFields = String(activity.details || '').split(',')
      .map((field) => field.trim())
      .filter((field) => CANDIDATE_PROFILE_HISTORY_FIELDS.has(field))
      .slice(0, 80);
    return {
      eventId: match[1].toLowerCase(),
      action: activity.action === 'Candidate profile created' ? 'created' : 'updated',
      changedFields: [...new Set(changedFields)],
      occurredAt: new Date(activity.at).toISOString(),
    };
  });
}

function normalizePublicRecord(row, resource) {
  const normalized = { ...(row || {}) };
  if (resource === 'clients') {
    normalized.clientCode = normalized.clientCode || normalized.recordCode || '';
    normalized.companyName = normalized.companyName || normalized.company || normalized.name || '';
    normalized.name = normalized.name || normalized.companyName || normalized.company || '';
    normalized.pipelineStage = normalized.pipelineStage || normalized.leadStage || normalized.lead_stage || '';
  } else if (resource === 'requirements') {
    normalized.requirementCode = normalized.requirementCode || normalized.recordCode || '';
    normalized.code = normalized.code || normalized.recordCode || '';
    normalized.title = normalized.title || normalized.role || '';
    normalized.minSalary = normalized.minSalary ?? normalized.salaryMin;
    normalized.maxSalary = normalized.maxSalary ?? normalized.salaryMax;
    normalized.assignedRecruiterId = normalized.assignedRecruiterId || normalized.recruiterId || null;
  } else if (resource === 'candidates') {
    normalized.candidateCode = normalized.candidateCode || normalized.recordCode || '';
    normalized.code = normalized.code || normalized.recordCode || '';
    normalized.role = normalized.role || normalized.roleTitle || '';
    if (!Array.isArray(normalized.history)) normalized.history = normalizeCandidateProfileHistory(normalized.activities);
  } else if (resource === 'submissions') {
    normalized.submissionId = normalized.submissionId || normalized.id || '';
    normalized.stage = normalized.stage || normalized.status || '';
    normalized.status = normalized.status || normalized.stage;
  } else if (resource === 'interviews') {
    normalized.scheduledAt = normalized.scheduledAt || normalized.startAtUtc || null;
  } else if (resource === 'placements') {
    normalized.recordCode = normalized.recordCode || normalized.placementCode || normalized.code || '';
    normalized.placementCode = normalized.placementCode || normalized.recordCode || '';
    normalized.candidateName = normalized.candidateName || normalized.candidate || '';
    normalized.clientName = normalized.clientName || normalized.client || '';
    normalized.offeredCtc = normalized.offeredCtc ?? normalized.offerAmount ?? null;
    normalized.placementFee = normalized.placementFee ?? normalized.fee ?? null;
    normalized.guaranteeEndDate = normalized.guaranteeEndDate || normalized.guaranteeUntil || null;
  } else if (resource === 'agreements') {
    normalized.agreementCode = normalized.agreementCode || normalized.recordCode || '';
    normalized.name = normalized.name || normalized.agreement || '';
    normalized.effectiveDate = normalized.effectiveDate || normalized.startDate || null;
    normalized.expiryDate = normalized.expiryDate || normalized.endDate || null;
    normalized.feePercent = normalized.feePercent ?? normalized.feeRate ?? null;
  } else if (resource === 'invoices') {
    normalized.invoiceNumber = normalized.invoiceNumber || normalized.invoice || '';
    normalized.issueDate = normalized.issueDate || normalized.issued || null;
    normalized.lineItemCount = Number.isSafeInteger(normalized.lineItemCount) ? normalized.lineItemCount : (Array.isArray(normalized.lineItems) ? normalized.lineItems.length : 0);
    normalized.adjustmentCount = Number.isSafeInteger(normalized.adjustmentCount) ? normalized.adjustmentCount : (Array.isArray(normalized.adjustments) ? normalized.adjustments.length : 0);
  } else if (resource === 'collections') {
    normalized.reference = normalized.reference || normalized.paymentReference || '';
    normalized.amount = normalized.amount ?? normalized.received ?? null;
    normalized.method = normalized.method || normalized.paymentMethod || '';
    normalized.collectionOwnerId = normalized.collectionOwnerId || normalized.followUpOwnerId || normalized.ownerId || null;
    normalized.nextFollowUpAt = normalized.nextFollowUpAt || normalized.followUpDate || null;
  } else if (resource === 'recruiters') {
    normalized.recruiterCode = normalized.recruiterCode || normalized.recordCode || normalized.code || '';
  } else if (resource === 'vendors') {
    normalized.vendorCode = normalized.vendorCode || normalized.recordCode || normalized.code || '';
    normalized.companyName = normalized.companyName || normalized.company || '';
  }
  return normalized;
}

function matchesFilters(row, filters) {
  if (filters.status && String(row?.status || row?.stage || '').toLowerCase() !== filters.status.toLowerCase()) return false;
  if (filters.clientId && String(row?.clientId || '') !== filters.clientId) return false;
  if (filters.requirementId && String(row?.requirementId || '') !== filters.requirementId) return false;
  if (filters.query) {
    const haystack = ['id', 'code', 'clientCode', 'candidateCode', 'requirementCode', 'invoiceNumber', 'agreementCode', 'name', 'title', 'companyName', 'candidateName']
      .map((key) => String(row?.[key] || '')).join(' ').toLowerCase();
    if (!haystack.includes(filters.query)) return false;
  }
  return true;
}

function errorResponse(code, message, status, requestId, headers = {}) {
  return json({ error: { code, message }, request_id: requestId }, status, headers);
}

async function handleVersionedApi(request, { repository, createStoresForTenant, env, runtimeTenantId, isPreview, cryptoImpl, now }) {
  const requestId = cryptoImpl.randomUUID();
  const url = new URL(request.url);
  const tenantSelectorParams = ['tenant_id', 'tenantId', 'agency_id', 'agencyId', 'workspace_id', 'workspaceId'];
  if (request.headers.has('x-recruitos-tenant-id') || tenantSelectorParams.some((key) => url.searchParams.has(key))) {
    return errorResponse('PUBLIC_API_TENANT_SELECTOR_NOT_ALLOWED', 'Public API tenant identity is resolved only from the verified bearer credential.', 400, requestId);
  }
  if (request.method !== 'GET') return errorResponse('METHOD_NOT_ALLOWED', 'Only GET is currently supported by the public v1 data API.', 405, requestId, { Allow: 'GET' });
  const credential = parseApiCredential(request);
  if (!credential) return errorResponse('UNAUTHORIZED', 'Provide a valid RecruitOS Bearer API credential.', 401, requestId, { 'WWW-Authenticate': 'Bearer realm="RecruitOS API"' });
  if (credential.environmentTag && credential.environmentTag !== (isPreview ? 'preview' : 'production')) return errorResponse('TENANT_ENVIRONMENT_MISMATCH', 'Credential environment does not match this API endpoint.', 403, requestId);
  let authenticated;
  try {
    authenticated = await repository.authenticateCredential({
      keyId: credential.keyId,
      secretHash: await sha256Hex(credential.secret, cryptoImpl),
      credentialType: credential.credentialType,
      environment: isPreview ? 'preview' : 'production',
    });
  } catch {
    return errorResponse('AUTHENTICATION_UNAVAILABLE', 'API authentication is temporarily unavailable.', 503, requestId);
  }
  if (!authenticated || typeof authenticated !== 'object' || !UUID.test(String(authenticated.tenant_id || ''))
    || String(authenticated.key_id || '').toLowerCase() !== credential.keyId
    || authenticated.environment !== (isPreview ? 'preview' : 'production')
    || !Array.isArray(authenticated.scopes)) {
    return errorResponse('UNAUTHORIZED', 'The API credential is invalid, expired, or revoked.', 401, requestId, { 'WWW-Authenticate': 'Bearer realm="RecruitOS API"' });
  }
  const tenantId = String(authenticated.tenant_id).toLowerCase();
  if (isPreview && tenantId !== String(runtimeTenantId || '').toLowerCase()) {
    return errorResponse('TENANT_ENVIRONMENT_MISMATCH', 'This Preview endpoint accepts only credentials issued for its isolated Preview tenant.', 403, requestId);
  }
  const previewTenantId = normalizeTenantId(env?.RECRUITOS_PREVIEW_TENANT_ID);
  if (!isPreview && previewTenantId && tenantId === previewTenantId) {
    return errorResponse('TENANT_ENVIRONMENT_MISMATCH', 'Production API credentials cannot access the isolated Preview tenant.', 403, requestId);
  }
  let rate;
  try {
    rate = await repository.consumeRateLimit({
      tenantId,
      keyId: credential.keyId,
      limit: Number(authenticated.rate_limit_per_minute) || 60,
    });
  } catch {
    return errorResponse('RATE_LIMIT_UNAVAILABLE', 'API rate limiting could not be verified.', 503, requestId);
  }
  const rateHeaders = {
    'X-RateLimit-Limit': String(Number(authenticated.rate_limit_per_minute) || 60),
    'X-RateLimit-Remaining': String(Math.max(0, Number(rate?.remaining) || 0)),
    ...(rate?.reset_at ? { 'X-RateLimit-Reset': String(Math.floor(Date.parse(rate.reset_at) / 1000)) } : {}),
    'X-Request-Id': requestId,
  };
  if (rate?.allowed !== true) {
    const retryAfter = Math.max(1, Math.min(60, Number(rate?.retry_after_seconds) || 60));
    return errorResponse('RATE_LIMITED', 'API request limit reached. Retry after the indicated interval.', 429, requestId, { ...rateHeaders, 'Retry-After': String(retryAfter) });
  }

  if (url.pathname === '/api/v1' || url.pathname === '/api/v1/') {
    try {
      const rootStores = createStoresForTenant(tenantId);
      const [rootRoles, rootSettings] = await Promise.all([rootStores.readStore('roles'), rootStores.readStore('settings')]);
      const rootRole = Array.isArray(rootRoles) ? rootRoles.find((item) => item?.id === authenticated.role_id && item.active !== false) : null;
      if (!rootRole || !Array.isArray(rootRole.modules)) return errorResponse('ROLE_FORBIDDEN', 'The API credential role is unavailable.', 403, requestId, rateHeaders);
      const rootPlan = resolveWorkspaceEntitlements(rootSettings || {}, new Date(now()));
      const enforcePlan = rootSettings?.billing?.enforcementEnabled === true;
      const visible = Object.entries(RESOURCE_DEFINITIONS)
        .filter(([, definition]) => authenticated.scopes.includes(definition.scope)
          && rootRole.modules.includes(definition.module)
          && (!enforcePlan || isModuleEnabled(rootPlan.entitlements, definition.module)))
        .map(([name]) => name);
      return json({ version: 'v1', resources: visible, request_id: requestId }, 200, rateHeaders);
    } catch {
      return errorResponse('TENANT_DATA_UNAVAILABLE', 'Tenant role configuration could not be loaded.', 503, requestId, rateHeaders);
    }
  }
  const match = url.pathname.match(/^\/api\/v1\/([a-z-]+)(?:\/([^/]+))?$/);
  if (!match || !RESOURCE_DEFINITIONS[match[1]]) return errorResponse('NOT_FOUND', 'Public API resource was not found.', 404, requestId, rateHeaders);
  const resource = match[1];
  const definition = RESOURCE_DEFINITIONS[resource];
  if (!authenticated.scopes.includes(definition.scope)) return errorResponse('INSUFFICIENT_SCOPE', 'The API credential does not include ' + definition.scope + '.', 403, requestId, rateHeaders);

  let stores;
  let roles;
  let settings;
  try {
    stores = createStoresForTenant(tenantId);
    [roles, settings] = await Promise.all([
      stores.readStore('roles'),
      stores.readStore('settings'),
    ]);
  } catch {
    return errorResponse('TENANT_DATA_UNAVAILABLE', 'Tenant role configuration could not be loaded.', 503, requestId, rateHeaders);
  }
  if (!Array.isArray(roles)) return errorResponse('TENANT_DATA_UNAVAILABLE', 'Tenant role configuration is unavailable.', 503, requestId, rateHeaders);
  const role = roles.find((item) => item?.id === authenticated.role_id && item.active !== false);
  if (!role || !Array.isArray(role.modules) || !role.modules.includes(definition.module)) {
    return errorResponse('ROLE_FORBIDDEN', 'The API credential role does not permit this module.', 403, requestId, rateHeaders);
  }
  const plan = resolveWorkspaceEntitlements(settings || {}, new Date(now()));
  if (settings?.billing?.enforcementEnabled === true && !isModuleEnabled(plan.entitlements, definition.module)) {
    return errorResponse('PLAN_RESTRICTED', 'This module is not available on the tenant plan.', 403, requestId, rateHeaders);
  }
  const allowPii = ['candidates', 'submissions', 'interviews', 'placements'].includes(resource)
    && authenticated.scopes.includes('candidates:read') && authenticated.scopes.includes('candidates:pii:read')
    && role.modules.includes('Candidates')
    && (settings?.billing?.enforcementEnabled !== true || isModuleEnabled(plan.entitlements, 'Candidates'));
  if (match[2]) {
    let id;
    try { id = decodeURIComponent(match[2]); } catch { return errorResponse('INVALID_ID', 'Resource ID is invalid.', 400, requestId, rateHeaders); }
    if (resource === 'requirements') {
      if (!id || id.length > 120 || id !== id.trim()
        || [...id].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
        return errorResponse('INVALID_ID', 'Requirement ID is invalid.', 400, requestId, rateHeaders);
      }
      let detail;
      try {
        if (typeof stores.getRequirementRegistryRecord !== 'function') throw new Error('Requirement detail adapter is unavailable.');
        detail = await stores.getRequirementRegistryRecord(id);
      } catch {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The requirement detail registry could not be loaded. Retry after the registry is available.', 503, requestId, rateHeaders);
      }
      if (!detail || typeof detail !== 'object' || typeof detail.projectionReady !== 'boolean'
        || (detail.projectionReady && detail.record !== null && (!detail.record || typeof detail.record !== 'object' || Array.isArray(detail.record)))
        || (!detail.projectionReady && detail.record !== null)) {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The requirement detail registry returned an invalid response.', 503, requestId, rateHeaders);
      }
      if (detail.projectionReady) {
        if (!detail.record) return errorResponse('NOT_FOUND', 'Resource was not found.', 404, requestId, rateHeaders);
        const record = projectRecord(normalizePublicRecord(detail.record, resource), definition, false, true);
        return json({ version: 'v1', data: record, request_id: requestId }, 200, rateHeaders);
      }
      // Only an explicit empty incomplete-projection marker permits the complete same-tenant compatibility fallback.
    }
    if (resource === 'candidates') {
      if (!id || id.length > 128 || id !== id.trim()
        || [...id].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
        return errorResponse('INVALID_ID', 'Candidate ID is invalid.', 400, requestId, rateHeaders);
      }
      let detail;
      try {
        if (typeof stores.getCandidateRegistryRecord !== 'function') throw new Error('Candidate detail adapter is unavailable.');
        detail = await stores.getCandidateRegistryRecord(id, { includePii: allowPii });
      } catch {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The candidate detail registry could not be loaded. Retry after the registry is available.', 503, requestId, rateHeaders);
      }
      if (!detail || typeof detail !== 'object' || typeof detail.projectionReady !== 'boolean'
        || (detail.projectionReady && detail.record !== null && (!detail.record || typeof detail.record !== 'object' || Array.isArray(detail.record)))
        || (!detail.projectionReady && detail.record !== null)) {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The candidate detail registry returned an invalid response.', 503, requestId, rateHeaders);
      }
      if (detail.projectionReady) {
        if (!detail.record) return errorResponse('NOT_FOUND', 'Resource was not found.', 404, requestId, rateHeaders);
        const record = projectRecord(normalizePublicRecord(detail.record, resource), definition, allowPii, true);
        return json({ version: 'v1', data: record, request_id: requestId }, 200, rateHeaders);
      }
      // Only the explicit empty incomplete-projection marker permits the complete same-tenant compatibility snapshot fallback.
    }
    if (resource === 'submissions') {
      if (!id || id.length > 128 || id !== id.trim() || id.includes('/') || id.includes('\\')
        || [...id].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
        return errorResponse('INVALID_ID', 'Submission ID is invalid.', 400, requestId, rateHeaders);
      }
      let detail;
      try {
        if (typeof stores.getSubmissionRegistryRecord !== 'function') throw new Error('Submission detail adapter is unavailable.');
        detail = await stores.getSubmissionRegistryRecord(id, { includeCandidatePii: allowPii });
      } catch {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The submission detail registry could not be loaded. Retry after the registry is available.', 503, requestId, rateHeaders);
      }
      if (!detail || typeof detail !== 'object' || typeof detail.projectionReady !== 'boolean'
        || (detail.projectionReady && detail.record !== null && (!detail.record || typeof detail.record !== 'object' || Array.isArray(detail.record)))
        || (!detail.projectionReady && detail.record !== null)) {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The submission detail registry returned an invalid response.', 503, requestId, rateHeaders);
      }
      if (detail.projectionReady) {
        if (!detail.record) return errorResponse('NOT_FOUND', 'Resource was not found.', 404, requestId, rateHeaders);
        const record = projectRecord(normalizePublicRecord(detail.record, resource), definition, allowPii, true);
        return json({ version: 'v1', data: record, request_id: requestId }, 200, rateHeaders);
      }
      // Only the explicit empty incomplete-projection marker permits the complete same-tenant compatibility snapshot fallback.
    }
    if (resource === 'interviews') {
      if (!id || id.length > 100 || id !== id.trim() || id.includes('/') || id.includes('\\')
        || [...id].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
        return errorResponse('INVALID_ID', 'Interview ID is invalid.', 400, requestId, rateHeaders);
      }
      let detail;
      try {
        if (typeof stores.getInterviewRegistryRecord !== 'function') throw new Error('Interview detail adapter is unavailable.');
        detail = await stores.getInterviewRegistryRecord(id, { includeCandidatePii: allowPii });
      } catch {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The interview detail registry could not be loaded. Retry after the registry is available.', 503, requestId, rateHeaders);
      }
      if (!detail || typeof detail !== 'object' || typeof detail.projectionReady !== 'boolean'
        || (detail.projectionReady && detail.record !== null && (!detail.record || typeof detail.record !== 'object' || Array.isArray(detail.record)))
        || (!detail.projectionReady && detail.record !== null)) {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The interview detail registry returned an invalid response.', 503, requestId, rateHeaders);
      }
      if (detail.projectionReady) {
        if (!detail.record) return errorResponse('NOT_FOUND', 'Resource was not found.', 404, requestId, rateHeaders);
        const record = projectRecord(normalizePublicRecord(detail.record, resource), definition, allowPii, true);
        return json({ version: 'v1', data: record, request_id: requestId }, 200, rateHeaders);
      }
      // Only an explicit empty incomplete-projection marker permits the complete same-tenant compatibility snapshot fallback.
    }
    if (resource === 'placements') {
      if (!id || id.length > 100 || id !== id.trim() || id.includes('/') || id.includes('\\')
        || [...id].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
        return errorResponse('INVALID_ID', 'Placement ID is invalid.', 400, requestId, rateHeaders);
      }
      let detail;
      try {
        if (typeof stores.getPlacementRegistryRecord !== 'function') throw new Error('Placement detail adapter is unavailable.');
        detail = await stores.getPlacementRegistryRecord(id, { includeCandidatePii: allowPii });
      } catch {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The placement detail registry could not be loaded. Retry after the registry is available.', 503, requestId, rateHeaders);
      }
      if (!detail || typeof detail !== 'object' || typeof detail.projectionReady !== 'boolean'
        || (detail.projectionReady && detail.record !== null && (!detail.record || typeof detail.record !== 'object' || Array.isArray(detail.record)))
        || (!detail.projectionReady && detail.record !== null)) {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The placement detail registry returned an invalid response.', 503, requestId, rateHeaders);
      }
      if (detail.projectionReady) {
        if (!detail.record) return errorResponse('NOT_FOUND', 'Resource was not found.', 404, requestId, rateHeaders);
        if (detail.record.id !== id) return errorResponse('REGISTRY_UNAVAILABLE', 'The placement detail registry returned a different record ID.', 503, requestId, rateHeaders);
        const record = projectRecord(normalizePublicRecord(detail.record, resource), definition, allowPii, true);
        return json({ version: 'v1', data: record, request_id: requestId }, 200, rateHeaders);
      }
      // Only the explicit empty incomplete-projection marker permits the complete same-tenant compatibility fallback.
    }
    if (resource === 'agreements') {
      if (!id || id.length > 120 || id !== id.trim() || id.includes('/') || id.includes('\\')
        || [...id].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
        return errorResponse('INVALID_ID', 'Agreement ID is invalid.', 400, requestId, rateHeaders);
      }
      let detail;
      try {
        if (typeof stores.getAgreementRegistryRecord !== 'function') throw new Error('Agreement detail adapter is unavailable.');
        detail = await stores.getAgreementRegistryRecord(id);
      } catch {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The agreement detail registry could not be loaded. Retry after the registry is available.', 503, requestId, rateHeaders);
      }
      if (!detail || typeof detail !== 'object' || typeof detail.projectionReady !== 'boolean'
        || (detail.projectionReady && detail.record !== null && (!detail.record || typeof detail.record !== 'object' || Array.isArray(detail.record)))
        || (!detail.projectionReady && detail.record !== null)) {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The agreement detail registry returned an invalid response.', 503, requestId, rateHeaders);
      }
      if (detail.projectionReady) {
        if (!detail.record) return errorResponse('NOT_FOUND', 'Resource was not found.', 404, requestId, rateHeaders);
        if (detail.record.id !== id) return errorResponse('REGISTRY_UNAVAILABLE', 'The agreement detail registry returned a different record ID.', 503, requestId, rateHeaders);
        const record = projectRecord(normalizePublicRecord(detail.record, resource), definition, false, true);
        return json({ version: 'v1', data: record, request_id: requestId }, 200, rateHeaders);
      }
      // Only an explicit empty incomplete-projection marker permits the complete same-tenant compatibility snapshot fallback.
    }
    if (resource === 'invoices' || resource === 'collections') {
      if (!id || id.length > 128 || id !== id.trim() || id.includes('/') || id.includes('\\')
        || [...id].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
        return errorResponse('INVALID_ID', 'Finance record ID is invalid.', 400, requestId, rateHeaders);
      }
      let detail;
      try {
        if (typeof stores.getFinanceRegistryRecord !== 'function') throw new Error('Finance detail adapter is unavailable.');
        detail = await stores.getFinanceRegistryRecord(resource, id);
      } catch {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The finance detail registry could not be loaded. Retry after the registry is available.', 503, requestId, rateHeaders);
      }
      if (!detail || typeof detail !== 'object' || typeof detail.projectionReady !== 'boolean'
        || (detail.projectionReady && detail.record !== null && (!detail.record || typeof detail.record !== 'object' || Array.isArray(detail.record)))
        || (!detail.projectionReady && detail.record !== null)) {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The finance detail registry returned an invalid response.', 503, requestId, rateHeaders);
      }
      // An incomplete finance marker is unavailable, not permission to load the full workspace.
      if (!detail.projectionReady) return errorResponse('REGISTRY_UNAVAILABLE', 'The finance detail projection is not ready.', 503, requestId, rateHeaders);
      if (!detail.record) return errorResponse('NOT_FOUND', 'Resource was not found.', 404, requestId, rateHeaders);
      if (detail.record.id !== id) return errorResponse('REGISTRY_UNAVAILABLE', 'The finance detail registry returned a different record ID.', 503, requestId, rateHeaders);
      const record = projectRecord(normalizePublicRecord(detail.record, resource), definition, false, true);
      return json({ version: 'v1', data: record, request_id: requestId }, 200, rateHeaders);
    }
    if (resource === 'clients') {
      let detail;
      try {
        if (typeof stores.getClientRegistryRecord !== 'function') throw new Error('Client detail adapter is unavailable.');
        detail = await stores.getClientRegistryRecord(id);
      } catch {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The client detail registry could not be loaded. Retry after the registry is available.', 503, requestId, rateHeaders);
      }
      if (!detail || typeof detail !== 'object' || typeof detail.projectionReady !== 'boolean'
        || (detail.projectionReady && detail.record !== null && (!detail.record || typeof detail.record !== 'object' || Array.isArray(detail.record)))
        || (!detail.projectionReady && detail.record !== null)) {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The client detail registry returned an invalid response.', 503, requestId, rateHeaders);
      }
      if (detail.projectionReady) {
        if (!detail.record) return errorResponse('NOT_FOUND', 'Resource was not found.', 404, requestId, rateHeaders);
        const record = projectRecord(normalizePublicRecord(detail.record, resource), definition, false);
        return json({ version: 'v1', data: record, request_id: requestId }, 200, rateHeaders);
      }
      // Only an explicit empty incomplete-projection marker permits the complete same-tenant snapshot fallback.
    }
    if (resource === 'recruiters' || resource === 'vendors') {
      let detail;
      try {
        if (typeof stores.getPartnerRegistryRecord !== 'function') throw new Error('Partner detail adapter is unavailable.');
        detail = await stores.getPartnerRegistryRecord(resource, id);
      } catch {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The partner detail registry could not be loaded. Retry after the registry is available.', 503, requestId, rateHeaders);
      }
      if (!detail || typeof detail !== 'object' || typeof detail.projectionReady !== 'boolean'
        || (detail.projectionReady && detail.record !== null && (!detail.record || typeof detail.record !== 'object' || Array.isArray(detail.record)))
        || (!detail.projectionReady && detail.record !== null)) {
        return errorResponse('REGISTRY_UNAVAILABLE', 'The partner detail registry returned an invalid response.', 503, requestId, rateHeaders);
      }
      if (detail.projectionReady) {
        if (!detail.record) return errorResponse('NOT_FOUND', 'Resource was not found.', 404, requestId, rateHeaders);
        const record = projectRecord(normalizePublicRecord(detail.record, resource), definition, allowPii);
        return json({ version: 'v1', data: record, request_id: requestId }, 200, rateHeaders);
      }
      // Only the explicit empty projection marker permits the complete same-tenant
      // compatibility snapshot fallback. RPC errors and malformed responses fail closed.
    }
    let workspace;
    try { workspace = await stores.readStore('workspace'); }
    catch { return errorResponse('TENANT_DATA_UNAVAILABLE', 'Tenant resource data could not be loaded.', 503, requestId, rateHeaders); }
    if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace)) {
      return errorResponse('TENANT_DATA_UNAVAILABLE', 'Tenant workspace is not initialized for API access.', 503, requestId, rateHeaders);
    }
    const record = resourceRows(workspace, definition)
      .map((row) => projectRecord(normalizePublicRecord(row, resource), definition, allowPii, Boolean(definition.detailFields)))
      .find((row) => String(row.id || row.submissionId || '') === id);
    if (!record) return errorResponse('NOT_FOUND', 'Resource was not found.', 404, requestId, rateHeaders);
    return json({ version: 'v1', data: record, request_id: requestId }, 200, rateHeaders);
  }

  const parsed = parseListQuery(url, resource);
  if (parsed.error) return errorResponse('INVALID_QUERY', parsed.error, 400, requestId, rateHeaders);
  if (parsed.value.query && PII_SEARCH_RESOURCES.has(resource) && !authenticated.scopes.includes('candidates:pii:read')) {
    return errorResponse('PII_SEARCH_SCOPE_REQUIRED', 'Searching candidate-identifying fields requires candidates:pii:read.', 403, requestId, rateHeaders);
  }

  const registryReader = REGISTRY_READERS[resource];
  if (registryReader) {
    let page;
    try { page = await readNormalizedRegistryPage(resource, stores, parsed.value); }
    catch {
      return errorResponse('REGISTRY_UNAVAILABLE', 'The normalized tenant registry could not be loaded. Retry after the registry is available.', 503, requestId, rateHeaders);
    }
    if (page?.invalid) return errorResponse('INVALID_QUERY', page.invalid, 400, requestId, rateHeaders);
    const data = page.rows.map((row) => projectRecord(normalizePublicRecord(row, resource), definition, allowPii));
    return json({
      version: 'v1',
      data,
      pagination: {
        page: parsed.value.page,
        per_page: parsed.value.perPage,
        total: page.total,
        total_pages: Math.ceil(page.total / parsed.value.perPage),
      },
      request_id: requestId,
    }, 200, rateHeaders);
  }

  let workspace;
  try { workspace = await stores.readStore('workspace'); }
  catch { return errorResponse('TENANT_DATA_UNAVAILABLE', 'Tenant resource data could not be loaded.', 503, requestId, rateHeaders); }
  if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace)) {
    return errorResponse('TENANT_DATA_UNAVAILABLE', 'Tenant workspace is not initialized for API access.', 503, requestId, rateHeaders);
  }
  const allRows = resourceRows(workspace, definition);
  const projected = allRows.map((row) => projectRecord(normalizePublicRecord(row, resource), definition, allowPii));
  const filtered = projected.filter((row) => matchesFilters(row, parsed.value));
  const offset = (parsed.value.page - 1) * parsed.value.perPage;
  const data = filtered.slice(offset, offset + parsed.value.perPage);
  return json({
    version: 'v1',
    data,
    pagination: {
      page: parsed.value.page,
      per_page: parsed.value.perPage,
      total: filtered.length,
      total_pages: Math.ceil(filtered.length / parsed.value.perPage),
    },
    request_id: requestId,
  }, 200, rateHeaders);
}

async function handleIntegrationRoleList(request, context) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/integrations/roles') return null;
  const { sessions, stores, now } = context;
  const owner = await ownerContext(request, { sessions, stores, now });
  if (owner.response) return owner.response;
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' });
  const roles = owner.roles
    .filter((role) => role && role.active !== false && typeof role.id === 'string' && Array.isArray(role.modules))
    .map((role) => ({
      id: role.id,
      name: typeof role.name === 'string' && role.name.trim() ? role.name.trim() : role.id,
      modules: [...new Set(role.modules.filter((module) => typeof module === 'string' && module.length <= 80))],
    }));
  return json({ roles });
}

async function handleApiKeyManagement(request, context) {
  const { tenantId, sessions, stores, repository, cryptoImpl, now } = context;
  const url = new URL(request.url);
  const base = '/api/integrations/api-keys';
  if (url.pathname !== base && !url.pathname.startsWith(base + '/')) return null;
  const owner = await ownerContext(request, { sessions, stores, now });
  if (owner.response) return owner.response;
  const actor = owner.actor;
  if (request.method === 'GET' && url.pathname === base) {
    const result = await repository.listApiKeys({ tenantId, actorId: actor.id });
    return json({ keys: Array.isArray(result) ? result : result?.keys || [] });
  }
  if (!sameOrigin(request)) return json({ error: 'A same-origin request is required.' }, 403);
  if (request.method === 'POST' && url.pathname === base) {
    const parsed = await readJsonObject(request, 16_384);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const input = parsed.value;
    const name = String(input.name || '').trim();
    const roleId = String(input.roleId || '').trim();
    const scopes = input.scopes;
    const scopeError = validateScopes(scopes, owner.roles, roleId);
    const expiry = validateExpiry(input.expiresAt, now());
    const rateLimit = input.rateLimitPerMinute === undefined ? 60 : Number(input.rateLimitPerMinute);
    if (!name || name.length > 80 || scopeError || expiry === false || !Number.isInteger(rateLimit) || rateLimit < 1 || rateLimit > 600) {
      return json({ error: scopeError || 'API key name, expiry or rate limit is invalid.' }, 400);
    }
    const keyId = cryptoImpl.randomUUID();
    const secret = makeSecret(cryptoImpl);
    const token = apiToken(keyId, secret, 'api_key', context.isPreview ? 'preview' : 'production');
    const created = await repository.createApiKey({
      tenantId, actorId: actor.id, keyId, name, keyPrefix: token.slice(0, 20),
      secretHash: await sha256Hex(secret, cryptoImpl), scopes: [...new Set(scopes)],
      roleId, environment: context.isPreview ? 'preview' : 'production',
      rateLimitPerMinute: rateLimit, expiresAt: expiry,
    });
    return json({ key: created, token, warning: 'Copy this token now. It will not be shown again.' }, 201);
  }
  const rotate = url.pathname.match(/^\/api\/integrations\/api-keys\/([0-9a-f-]{36})\/rotate$/i);
  if (request.method === 'POST' && rotate && UUID.test(rotate[1])) {
    const keyId = cryptoImpl.randomUUID();
    const secret = makeSecret(cryptoImpl);
    const token = apiToken(keyId, secret, 'api_key', context.isPreview ? 'preview' : 'production');
    const rotated = await repository.rotateApiKey({
      tenantId, actorId: actor.id, oldKeyId: rotate[1].toLowerCase(),
      newKeyId: keyId, newKeyPrefix: token.slice(0, 20), newSecretHash: await sha256Hex(secret, cryptoImpl),
    });
    if (!rotated || rotated.revoked !== true) return json({ error: 'API key could not be rotated.' }, 409);
    return json({ key: rotated.key || rotated, token, warning: 'Copy this token now. It will not be shown again.' }, 201);
  }
  const revoke = url.pathname.match(/^\/api\/integrations\/api-keys\/([0-9a-f-]{36})$/i);
  if (request.method === 'DELETE' && revoke && UUID.test(revoke[1])) {
    const result = await repository.revokeApiKey({ tenantId, actorId: actor.id, keyId: revoke[1].toLowerCase() });
    return result?.revoked === true ? json({ ok: true }) : json({ error: 'API key was not found or is already revoked.' }, 404);
  }
  return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET, POST, DELETE' });
}

async function handleWebhookManagement(request, context) {
  const { tenantId, sessions, stores, repository, cryptoImpl, now, env, isPreview } = context;
  const url = new URL(request.url);
  const base = '/api/integrations/webhooks';
  if (url.pathname !== base && !url.pathname.startsWith(base + '/')) return null;
  const owner = await ownerContext(request, { sessions, stores, now });
  if (owner.response) return owner.response;
  const actor = owner.actor;
  if (request.method === 'GET' && url.pathname === base + '/events') return json({ events: WEBHOOK_EVENT_REGISTRY });
  if (request.method === 'GET' && url.pathname === base) {
    const result = await repository.listWebhookSubscriptions({ tenantId, actorId: actor.id });
    return json({ subscriptions: Array.isArray(result) ? result : result?.subscriptions || [] });
  }
  if (!sameOrigin(request)) return json({ error: 'A same-origin request is required.' }, 403);
  if (request.method === 'POST' && url.pathname === base) {
    const parsed = await readJsonObject(request, 16_384);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const input = parsed.value;
    const name = String(input.name || '').trim();
    const endpointUrl = String(input.url || '').trim();
    const events = input.events;
    const allowedHosts = parseWebhookAllowedHosts(env?.RECRUITOS_WEBHOOK_ALLOWED_HOSTS);
    if (!allowedHosts) return json({
      error: 'Webhook creation is disabled until the platform configures a valid exact-host egress allowlist.',
      code: 'WEBHOOK_EGRESS_POLICY_NOT_CONFIGURED',
    }, 503);
    if (!name || name.length > 80 || !isSafeWebhookEndpoint(endpointUrl, allowedHosts)
      || !Array.isArray(events) || !events.length || events.length > 20
      || new Set(events).size !== events.length
      || events.some((event) => !WEBHOOK_EVENT_REGISTRY.some((item) => item.type === event))) {
      return json({ error: 'Webhook name, HTTPS destination or event selection is invalid.' }, 400);
    }
    const secret = makeSecret(cryptoImpl);
    const encrypted = await encryptWebhookSecret(secret, env.RECRUITOS_WEBHOOK_ENCRYPTION_KEY, cryptoImpl);
    const subscription = await repository.createWebhookSubscription({
      tenantId, actorId: actor.id, subscriptionId: cryptoImpl.randomUUID(),
      environment: isPreview ? 'preview' : 'production', name,
      endpointUrl, eventTypes: events, secretCiphertext: encrypted.ciphertext,
      secretIv: encrypted.iv, secretFingerprint: encrypted.fingerprint, secretKeyVersion: encrypted.keyVersion,
    });
    return json({ subscription, signingSecret: secret, warning: 'Copy this signing secret now. It will not be shown again.' }, 201);
  }
  const rotate = url.pathname.match(/^\/api\/integrations\/webhooks\/([0-9a-f-]{36})\/rotate-secret$/i);
  if (request.method === 'POST' && rotate && UUID.test(rotate[1])) {
    const secret = makeSecret(cryptoImpl);
    const encrypted = await encryptWebhookSecret(secret, env.RECRUITOS_WEBHOOK_ENCRYPTION_KEY, cryptoImpl);
    const subscription = await repository.rotateWebhookSecret({
      tenantId, actorId: actor.id, subscriptionId: rotate[1].toLowerCase(),
      secretCiphertext: encrypted.ciphertext, secretIv: encrypted.iv,
      secretFingerprint: encrypted.fingerprint, secretKeyVersion: encrypted.keyVersion,
    });
    if (!subscription || subscription.rotated !== true) return json({ error: 'Webhook signing secret could not be rotated.' }, 409);
    return json({ subscription: subscription.subscription || subscription, signingSecret: secret, warning: 'Copy this signing secret now. It will not be shown again.' }, 201);
  }
  const testDelivery = url.pathname.match(/^\/api\/integrations\/webhooks\/([0-9a-f-]{36})\/test$/i);
  if (request.method === 'POST' && testDelivery && UUID.test(testDelivery[1])) {
    const allowedHosts = parseWebhookAllowedHosts(env?.RECRUITOS_WEBHOOK_ALLOWED_HOSTS);
    if (!allowedHosts) return json({
      error: 'Webhook test delivery is disabled until the platform configures a valid exact-host egress allowlist.',
      code: 'WEBHOOK_EGRESS_POLICY_NOT_CONFIGURED',
    }, 503);
    const listed = await repository.listWebhookSubscriptions({ tenantId, actorId: actor.id });
    const subscriptions = Array.isArray(listed) ? listed : listed?.subscriptions || [];
    const subscription = subscriptions.find((item) => String(item?.id || '').toLowerCase() === testDelivery[1].toLowerCase());
    if (!subscription) return json({ error: 'Webhook subscription was not found.' }, 404);
    if (!isSafeWebhookEndpoint(subscription.endpoint_url, allowedHosts)) {
      return json({ error: 'Webhook destination is not approved by the platform egress policy.', code: 'WEBHOOK_DESTINATION_NOT_ALLOWED' }, 409);
    }
    const eventId = cryptoImpl.randomUUID();
    const queued = await repository.enqueueWebhookEvent({
      tenantId, subscriptionId: testDelivery[1].toLowerCase(), eventId,
      eventType: 'test.ping', resourceType: 'webhook_subscription', resourceId: testDelivery[1].toLowerCase(),
      idempotencyKey: 'test:' + eventId,
      // A ping is a transport check, not an audit event. Keep actor identity in
      // the owner-only integration audit table, never in the receiver payload.
      payload: { message: 'RecruitOS webhook test delivery.' },
    });
    return json({ ok: true, queued: Number(queued?.queued) || 0, event_id: eventId }, 202);
  }
  const deliveries = url.pathname.match(/^\/api\/integrations\/webhooks\/([0-9a-f-]{36})\/deliveries$/i);
  if (request.method === 'GET' && deliveries && UUID.test(deliveries[1])) {
    const result = await repository.listWebhookDeliveries({
      tenantId, actorId: actor.id, subscriptionId: deliveries[1].toLowerCase(), limit: 100,
    });
    return json({ deliveries: Array.isArray(result) ? result : result?.deliveries || [] });
  }
  const revoke = url.pathname.match(/^\/api\/integrations\/webhooks\/([0-9a-f-]{36})$/i);
  if (request.method === 'DELETE' && revoke && UUID.test(revoke[1])) {
    const result = await repository.revokeWebhookSubscription({ tenantId, actorId: actor.id, subscriptionId: revoke[1].toLowerCase() });
    return result?.revoked === true ? json({ ok: true }) : json({ error: 'Webhook subscription was not found or is already inactive.' }, 404);
  }
  return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET, POST, DELETE' });
}

/** Worker-native public REST API and owner-only integration management routes. */
export async function handlePublicApiRoute(request, context) {
  const url = new URL(request.url);
  if (url.pathname === '/api/v1' || url.pathname.startsWith('/api/v1/')) {
    return handleVersionedApi(request, context);
  }
  if (url.pathname === '/api/integrations/roles') return handleIntegrationRoleList(request, context);
  if (url.pathname === '/api/integrations/api-keys' || url.pathname.startsWith('/api/integrations/api-keys/')) return handleApiKeyManagement(request, context);
  if (url.pathname === '/api/integrations/webhooks' || url.pathname.startsWith('/api/integrations/webhooks/')) return handleWebhookManagement(request, context);
  return null;
}
