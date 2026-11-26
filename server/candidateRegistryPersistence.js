const TENANT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function persistenceError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function durableErrorCode(code) {
  const value = String(code || '');
  return ['22023', '23503', '23505', '23514', '40001', '42501', '55000'].includes(value)
    ? value
    : 'CANDIDATE_REGISTRY_PERSISTENCE_UNAVAILABLE';
}

/** Atomically persist candidate profiles and the client/agreement/requirement compatibility snapshot. */
export async function persistCandidateRegistryWorkspace({
  rpc,
  tenantId,
  actorId,
  expectedWorkspace = null,
  nextWorkspace,
  auditEvents = [],
} = {}) {
  if (typeof rpc !== 'function') {
    throw persistenceError('CANDIDATE_REGISTRY_RPC_UNAVAILABLE', 'A durable candidate registry adapter is required.');
  }
  const normalizedTenantId = String(tenantId || '').trim().toLowerCase();
  if (!TENANT_UUID.test(normalizedTenantId)) {
    throw persistenceError('CANDIDATE_REGISTRY_TENANT_INVALID', 'A valid request-scoped tenant is required for candidate persistence.');
  }
  const normalizedActorId = String(actorId || '').trim();
  if (!normalizedActorId || normalizedActorId.length > 120) {
    throw persistenceError('CANDIDATE_REGISTRY_ACTOR_INVALID', 'An authenticated candidate actor is required.');
  }
  if (expectedWorkspace !== null && !isRecord(expectedWorkspace)) {
    throw persistenceError('CANDIDATE_REGISTRY_SNAPSHOT_INVALID', 'The expected workspace snapshot is invalid.');
  }
  if (!isRecord(nextWorkspace) || !Array.isArray(nextWorkspace.candidates)
    || !Array.isArray(nextWorkspace.clients) || !Array.isArray(nextWorkspace.requirements)
    || !isRecord(nextWorkspace.workspaceData) || !Array.isArray(nextWorkspace.workspaceData.Agreements)
    || !Array.isArray(auditEvents)) {
    throw persistenceError('CANDIDATE_REGISTRY_SNAPSHOT_INVALID', 'A workspace with candidate, client, agreement, requirement and audit registers is required.');
  }
  if (nextWorkspace.candidates.length > 10000) {
    throw persistenceError('CANDIDATE_REGISTRY_LIMIT_EXCEEDED', 'The candidate register exceeds the supported 10,000-record limit.');
  }

  let response;
  try {
    response = await rpc('recruitos_record_candidate_registry', {
      p_tenant_id: normalizedTenantId,
      p_expected_workspace: expectedWorkspace,
      p_next_workspace: nextWorkspace,
      p_audit_events: auditEvents,
      p_actor_id: normalizedActorId,
    });
  } catch (cause) {
    throw persistenceError(durableErrorCode(cause?.code), 'Candidate changes could not be saved atomically.');
  }
  if (response?.error) {
    throw persistenceError(durableErrorCode(response.error.code), 'Candidate changes could not be saved atomically.');
  }
  if (response?.data?.ok !== true || Number(response?.data?.candidate_count) !== nextWorkspace.candidates.length) {
    throw persistenceError('CANDIDATE_REGISTRY_PERSISTENCE_INVALID', 'The candidate registry persistence service returned an invalid result.');
  }
  return response.data;
}
