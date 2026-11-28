export const PRIVACY_REQUEST_TYPES = Object.freeze(['access', 'correction', 'erasure', 'consent_withdrawal', 'grievance'])
export const PRIVACY_DATA_CATEGORIES = Object.freeze(['profile', 'resume', 'applications', 'interviews', 'communications', 'consent_records', 'documents', 'financial_references', 'audit_metadata'])

const CHANNELS = new Set(['portal', 'email', 'phone', 'written', 'other'])
const REQUESTERS = new Set(['data_subject', 'authorised_representative', 'agency_initiated'])
const VERIFY_METHODS = new Set(['existing_account', 'verified_email', 'signed_authority', 'manual_review'])
const TERMINAL = new Set(['fulfilled', 'rejected', 'cancelled'])
const CLARIFY = new Set(['missing_scope', 'identity_evidence', 'authority_evidence', 'ambiguous_request', 'other'])
const REJECT = new Set(['identity_not_verified', 'authority_not_verified', 'out_of_scope', 'duplicate', 'other'])
const DELETE = new Set(['no_longer_required', 'retention_expired', 'consent_withdrawn'])
const RETAIN = new Set(['statutory_accounting', 'contractual_obligation', 'legal_claim', 'security_audit', 'other_approved'])
const REDACT = new Set(['minimise_personal_data', 'pseudonymise_identifier', 'retain_non_personal_transaction'])
const PROTECTED = new Set(['financial_references', 'audit_metadata'])
const REASONS = new Set([...CLARIFY, ...REJECT, ...DELETE, ...RETAIN, ...REDACT, 'requester_cancelled', 'superseded', 'legal_hold_required', 'hold_released', 'policy_review', 'agency_initiated'])
const FULFILMENT = Object.freeze({ access: 'export_delivered', correction: 'correction_applied', erasure: 'erasure_plan_executed', consent_withdrawal: 'withdrawal_recorded', grievance: 'grievance_responded' })

function need(ok, message) { if (!ok) throw new Error(message) }
function secureUuid() {
  need(globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function', 'Secure UUID generation is unavailable.')
  return globalThis.crypto['randomUUID']()
}
function text(value, label, max = 160) {
  need(typeof value === 'string', label + ' is required.')
  const result = value.trim()
  need(result.length > 0 && result.length <= max && !/[\u0000-\u001f\u007f]/.test(result), label + ' is invalid.')
  return result
}
function ref(value, label, max = 160) {
  const result = text(value, label, max)
  need(/^[A-Za-z0-9][A-Za-z0-9:._/-]*$/.test(result) && !/^\d{10,}$/.test(result), label + ' must be an opaque reference, not personal data.')
  return result
}
function reason(value, allowed = REASONS) {
  const result = text(value, 'Reason code', 80)
  need(allowed.has(result), 'Reason code is unsupported.')
  return result
}
function time(value, label) {
  need(typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value, label + ' must be a canonical UTC ISO timestamp.')
  return value
}
function actorFor(request, actor) {
  need(actor && typeof actor === 'object', 'An authenticated actor is required.')
  need(ref(actor.id, 'Actor ID') && actor.tenantId === request.tenantId, 'Actor belongs to another tenant.')
  return actor
}
function allow(actor, permission) { return actor.isOwner === true || (Array.isArray(actor.permissions) && actor.permissions.includes(permission)) }
function requirePermission(actor, permission) { need(allow(actor, permission), 'Missing permission: ' + permission + '.') }
function event(request, type, actor, at, changedFields, details = {}) {
  return {
    id: secureUuid(), type, at, actorId: actor.id,
    actorRole: typeof actor.roleId === 'string' && /^[A-Za-z0-9][A-Za-z0-9:._/-]*$/.test(actor.roleId) ? actor.roleId : null,
    changedFields,
    ...(details.reasonCode ? { reasonCode: details.reasonCode } : {}),
    ...(details.evidenceRef ? { evidenceRef: details.evidenceRef } : {}),
    ...(details.completionRef ? { completionRef: details.completionRef } : {}),
  }
}
function copy(request) {
  need(request && typeof request === 'object' && !Array.isArray(request) && Array.isArray(request.events), 'Privacy request is invalid.')
  return { ...request, events: request.events.map((item) => ({ ...item, changedFields: [...(item.changedFields || [])] })), legalHold: request.legalHold ? { ...request.legalHold } : null }
}
function append(request, type, actor, at, fields, details) {
  request.events.push(event(request, type, actor, at, fields, details))
  request.updatedAt = at
  return request
}

export function createPrivacyRequest(input, actor, now = new Date().toISOString()) {
  need(input && typeof input === 'object' && !Array.isArray(input), 'Privacy request input is required.')
  const allowed = new Set(['id', 'tenantId', 'subjectRef', 'requesterRef', 'requesterType', 'authorityEvidenceRef', 'requestType', 'channel', 'requestedCategories', 'policyVersion', 'privacyNoticeVersion', 'sourceReference', 'dueAt', 'reasonCode'])
  need(Object.keys(input).every((key) => allowed.has(key)), 'Unsupported request fields; personal values must stay in approved records.')
  const at = time(now, 'Current time')
  const tenantId = ref(input.tenantId, 'Tenant ID')
  need(actor && actor.tenantId === tenantId, 'Actor belongs to another tenant.')
  requirePermission(actor, 'privacy:receive')
  const requestType = text(input.requestType, 'Request type')
  const requesterType = text(input.requesterType, 'Requester type')
  need(PRIVACY_REQUEST_TYPES.includes(requestType), 'Request type is unsupported.')
  need(REQUESTERS.has(requesterType), 'Requester type is unsupported.')
  const authorityEvidenceRef = input.authorityEvidenceRef == null ? null : ref(input.authorityEvidenceRef, 'Authority evidence reference')
  if (requesterType === 'authorised_representative') need(authorityEvidenceRef, 'Representative authority evidence is required.')
  const categories = input.requestedCategories
  need(Array.isArray(categories) && categories.length > 0 && categories.length <= PRIVACY_DATA_CATEGORIES.length, 'At least one supported data category is required.')
  need(categories.every((item) => PRIVACY_DATA_CATEGORIES.includes(item)) && new Set(categories).size === categories.length, 'Requested data categories are invalid or duplicated.')
  const channel = text(input.channel, 'Request channel')
  need(CHANNELS.has(channel), 'Request channel is unsupported.')
  const dueAt = input.dueAt == null ? null : time(input.dueAt, 'Due date')
  need(dueAt === null || Date.parse(dueAt) >= Date.parse(at), 'Due date cannot precede receipt.')
  const request = {
    id: input.id == null ? secureUuid() : ref(input.id, 'Request ID'), tenantId,
    subjectRef: ref(input.subjectRef, 'Subject reference'), requesterRef: ref(input.requesterRef, 'Requester reference'),
    requesterType, authorityEvidenceRef, requestType, channel, requestedCategories: [...categories],
    policyVersion: ref(input.policyVersion, 'Policy version', 80), privacyNoticeVersion: ref(input.privacyNoticeVersion, 'Privacy notice version', 80),
    sourceReference: input.sourceReference == null ? null : ref(input.sourceReference, 'Source reference'),
    reasonCode: input.reasonCode == null ? null : reason(input.reasonCode), status: 'received', verificationStatus: 'pending',
    receivedAt: at, dueAt, identityVerifiedAt: null, identityVerifiedBy: null, legalHold: null,
    fulfilledAt: null, fulfilledBy: null, completionRef: null, createdBy: actor.id, createdAt: at, updatedAt: at, events: [],
  }
  return append(request, 'request_received', actor, at, ['status', 'verificationStatus'], { reasonCode: request.reasonCode })
}

export function transitionPrivacyRequest(current, command, actor, now = new Date().toISOString()) {
  const request = copy(current)
  const at = time(now, 'Current time')
  actorFor(request, actor)
  need(command && typeof command === 'object' && !Array.isArray(command), 'A privacy request command is required.')
  need(!TERMINAL.has(request.status), 'A terminal privacy request cannot be changed.')
  need(Date.parse(at) >= Date.parse(request.updatedAt), 'Privacy request events must be chronological.')
  const type = text(command.type, 'Command type')
  const why = command.reasonCode == null ? null : reason(command.reasonCode)
  const evidenceRef = command.evidenceRef == null ? null : ref(command.evidenceRef, 'Evidence reference')

  if (type === 'verify_identity') {
    requirePermission(actor, 'privacy:verify')
    need(request.verificationStatus === 'pending' && ['received', 'awaiting_clarification'].includes(request.status), 'Identity verification is not available in this state.')
    need(VERIFY_METHODS.has(command.method) && evidenceRef, 'A supported verification method and evidence reference are required.')
    if (request.requesterType === 'authorised_representative') need(request.authorityEvidenceRef && ['signed_authority', 'manual_review'].includes(command.method), 'Representative authority evidence must be verified.')
    request.verificationStatus = 'verified'; request.identityVerifiedAt = at; request.identityVerifiedBy = actor.id; request.verificationMethod = command.method
    return append(request, 'identity_verified', actor, at, ['verificationStatus', 'identityVerifiedAt', 'identityVerifiedBy'], { evidenceRef })
  }
  if (type === 'fail_identity') {
    requirePermission(actor, 'privacy:verify')
    need(request.verificationStatus === 'pending' && ['received', 'awaiting_clarification'].includes(request.status) && ['identity_not_verified', 'authority_not_verified'].includes(why), 'Identity failure reason or state is invalid.')
    request.verificationStatus = 'failed'; request.status = 'rejected'
    return append(request, 'identity_verification_failed', actor, at, ['verificationStatus', 'status'], { reasonCode: why, evidenceRef })
  }
  if (type === 'start_review') {
    requirePermission(actor, 'privacy:review')
    need(request.verificationStatus === 'verified' && ['received', 'awaiting_clarification'].includes(request.status), 'Identity must be verified before review.')
    request.status = 'in_review'
    return append(request, 'review_started', actor, at, ['status'])
  }
  if (type === 'request_clarification') {
    requirePermission(actor, 'privacy:review')
    need(request.status === 'in_review' && CLARIFY.has(why), 'A supported clarification reason is required during review.')
    request.status = 'awaiting_clarification'
    return append(request, 'clarification_requested', actor, at, ['status'], { reasonCode: why, evidenceRef })
  }
  if (type === 'approve') {
    requirePermission(actor, 'privacy:approve')
    need(request.status === 'in_review' && request.verificationStatus === 'verified', 'Only verified requests under review can be approved.')
    request.status = 'approved'
    return append(request, 'request_approved', actor, at, ['status'], { reasonCode: why })
  }
  if (type === 'reject') {
    requirePermission(actor, 'privacy:approve')
    need(['received', 'in_review', 'awaiting_clarification'].includes(request.status) && REJECT.has(why), 'Request rejection reason or state is invalid.')
    request.status = 'rejected'
    return append(request, 'request_rejected', actor, at, ['status'], { reasonCode: why, evidenceRef })
  }
  if (type === 'cancel') {
    requirePermission(actor, 'privacy:manage')
    need(why, 'A supported cancellation reason is required.')
    request.status = 'cancelled'
    return append(request, 'request_cancelled', actor, at, ['status'], { reasonCode: why })
  }
  if (type === 'place_legal_hold' || type === 'release_legal_hold') {
    requirePermission(actor, 'privacy:manage_hold')
    need(why && evidenceRef, 'Legal hold changes require a reason and evidence reference.')
    if (type === 'place_legal_hold') {
      need(!request.legalHold?.active, 'An active legal hold already exists.')
      request.legalHold = { active: true, reasonCode: why, evidenceRef, placedAt: at, placedBy: actor.id }
      const changed = ['legalHold']
      if (request.erasurePlanRef) {
        delete request.erasurePlanRef; delete request.erasurePlanApprovedAt; delete request.erasurePlanApprovedBy
        changed.push('erasurePlanRef', 'erasurePlanApprovedAt', 'erasurePlanApprovedBy')
      }
      return append(request, 'legal_hold_placed', actor, at, changed, { reasonCode: why, evidenceRef })
    }
    need(request.legalHold?.active, 'No active legal hold exists.')
    request.legalHold = { ...request.legalHold, active: false, releasedAt: at, releasedBy: actor.id, releaseReasonCode: why, releaseEvidenceRef: evidenceRef }
    return append(request, 'legal_hold_released', actor, at, ['legalHold'], { reasonCode: why, evidenceRef })
  }
  if (type === 'fulfill') {
    requirePermission(actor, 'privacy:fulfill')
    need(request.status === 'approved' && request.verificationStatus === 'verified', 'Only approved, verified requests can be fulfilled.')
    need(FULFILMENT[request.requestType] === command.actionType, 'Fulfilment action does not match the request type.')
    const completionRef = ref(command.completionRef, 'Completion evidence reference')
    if (request.requestType === 'erasure') {
      need(!request.legalHold?.active, 'An active legal hold prevents erasure fulfilment.')
      need(request.erasurePlanRef && ref(command.erasurePlanRef, 'Erasure plan reference') === request.erasurePlanRef && request.erasurePlanApprovedBy, 'A separately approved erasure plan is required.')
    }
    if (request.requestType === 'access') need(['secure_portal', 'encrypted_archive'].includes(command.deliveryMode), 'Access exports require a secure delivery mode.')
    request.status = 'fulfilled'; request.fulfilledAt = at; request.fulfilledBy = actor.id; request.completionRef = completionRef; request.fulfilmentAction = command.actionType
    request.deliveryMode = request.requestType === 'access' ? command.deliveryMode : null
    return append(request, 'request_fulfilled', actor, at, ['status', 'fulfilledAt', 'fulfilledBy', 'completionRef'], { completionRef, evidenceRef: request.erasurePlanRef || null })
  }
  throw new Error('Privacy request command is unsupported.')
}

function approved(request, type, blockHold = false) {
  need(request && request.requestType === type && request.status === 'approved' && request.verificationStatus === 'verified', 'An approved, identity-verified ' + type + ' request is required.')
  if (blockHold) need(!request.legalHold?.active, 'An active legal hold prevents this operation.')
}
function recordRefs(records) {
  need(Array.isArray(records) && records.length <= 500, 'At most 500 record references can be reviewed at once.')
  const seen = new Set()
  return records.map((item) => {
    need(item && typeof item === 'object' && !Array.isArray(item), 'Record review is invalid.')
    const recordRef = ref(item.recordRef, 'Record reference')
    need(PRIVACY_DATA_CATEGORIES.includes(item.category) && !seen.has(recordRef), 'Record category is invalid or reference is duplicated.')
    seen.add(recordRef)
    return { recordRef, category: item.category, disposition: item.disposition, reasonCode: item.reasonCode ?? null }
  })
}

export function buildErasurePlan(request, records, actor, now = new Date().toISOString()) {
  actorFor(request, actor); requirePermission(actor, 'privacy:approve'); approved(request, 'erasure', true)
  const generatedAt = time(now, 'Plan time'), scope = new Set(request.requestedCategories)
  const deleteCandidates = [], redactCandidates = [], retainExceptions = []
  for (const item of recordRefs(records)) {
    need(scope.has(item.category), 'Erasure plan contains a category outside the approved request scope.')
    if (item.disposition === 'delete') {
      need(!PROTECTED.has(item.category) && DELETE.has(item.reasonCode), 'Unsafe deletion candidate or reason.')
      deleteCandidates.push({ recordRef: item.recordRef, category: item.category, reasonCode: item.reasonCode })
    } else if (item.disposition === 'redact') {
      need(REDACT.has(item.reasonCode), 'Redaction reason is unsupported.')
      redactCandidates.push({ recordRef: item.recordRef, category: item.category, reasonCode: item.reasonCode })
    } else if (item.disposition === 'retain') {
      need(RETAIN.has(item.reasonCode), 'Retention reason is unsupported.')
      retainExceptions.push({ recordRef: item.recordRef, category: item.category, reasonCode: item.reasonCode })
    } else throw new Error('Every record must be reviewed as delete, redact or retain.')
  }
  return { planId: secureUuid(), requestId: request.id, tenantId: request.tenantId, subjectRef: request.subjectRef, generatedAt, reviewedBy: actor.id, deleteCandidates, redactCandidates, retainExceptions, requiresHumanExecution: true, databaseMutationPerformed: false, privateFileDeletionPerformed: false }
}

export function approveErasurePlan(request, plan, actor, now = new Date().toISOString()) {
  const next = copy(request), at = time(now, 'Approval time')
  actorFor(next, actor); requirePermission(actor, 'privacy:approve'); approved(next, 'erasure', true)
  need(!next.erasurePlanRef, 'An erasure plan is already approved for this request.')
  need(plan && plan.requestId === next.id && plan.tenantId === next.tenantId && plan.subjectRef === next.subjectRef, 'Erasure plan does not match the request.')
  need(plan.requiresHumanExecution === true && plan.databaseMutationPerformed === false && plan.privateFileDeletionPerformed === false, 'Erasure plan is not review-only.')
  const groups = [['deleteCandidates', DELETE], ['redactCandidates', REDACT], ['retainExceptions', RETAIN]], scope = new Set(next.requestedCategories), seen = new Set()
  need(groups.every(([key]) => Array.isArray(plan[key])) && groups.reduce((total, [key]) => total + plan[key].length, 0) <= 500, 'Erasure plan is incomplete or exceeds the review limit.')
  need(ref(plan.reviewedBy, 'Plan reviewer ID') && Date.parse(time(plan.generatedAt, 'Plan time')) <= Date.parse(at), 'Plan review metadata is invalid.')
  for (const [key, codes] of groups) {
    for (const item of plan[key]) {
      const recordRef = ref(item.recordRef, 'Plan record reference')
      need(scope.has(item.category) && !seen.has(recordRef) && codes.has(item.reasonCode), 'Erasure plan contains an invalid or duplicate item.')
      need(key !== 'deleteCandidates' || !PROTECTED.has(item.category), 'Financial and audit references cannot be deleted by the default planner.')
      seen.add(recordRef)
    }
  }
  need(Date.parse(at) >= Date.parse(next.updatedAt), 'Privacy request events must be chronological.')
  next.erasurePlanRef = ref(plan.planId, 'Erasure plan reference'); next.erasurePlanApprovedAt = at; next.erasurePlanApprovedBy = actor.id
  next.events.push(event(next, 'erasure_plan_approved', actor, at, ['erasurePlanRef', 'erasurePlanApprovedAt', 'erasurePlanApprovedBy'], { evidenceRef: next.erasurePlanRef }))
  next.updatedAt = at
  return next
}

export function buildAccessExportManifest(request, records, actor, now = new Date().toISOString()) {
  actorFor(request, actor); requirePermission(actor, 'privacy:fulfill'); approved(request, 'access')
  const items = recordRefs(records), scope = new Set(request.requestedCategories)
  need(items.every((item) => scope.has(item.category)), 'Export manifest contains a category outside the approved request scope.')
  return { manifestId: secureUuid(), requestId: request.id, tenantId: request.tenantId, subjectRef: request.subjectRef, generatedAt: time(now, 'Manifest time'), generatedBy: actor.id, schemaVersion: 'recruitos-privacy-export-manifest-v1', items: items.map(({ recordRef, category }) => ({ recordRef, category })), requiresEncryptedDelivery: true, payloadGenerated: false, deliveryPerformed: false }
}

export function summarizePrivacyRequest(request) {
  need(request && typeof request === 'object', 'Privacy request is invalid.')
  return { id: request.id, requestType: request.requestType, status: request.status, verificationStatus: request.verificationStatus, requestedCategories: [...(request.requestedCategories || [])], receivedAt: request.receivedAt, dueAt: request.dueAt || null, updatedAt: request.updatedAt, eventCount: Array.isArray(request.events) ? request.events.length : 0, legalHoldActive: request.legalHold?.active === true }
}