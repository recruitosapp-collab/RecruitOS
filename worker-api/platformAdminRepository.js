import { subscriptionSummary } from '../server/subscriptionLifecycle.js';

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLATFORM_FEATURE_KEYS = new Set([
  'dashboard', 'crm', 'agreements', 'requirements', 'ats', 'interviews', 'placements',
  'replacementTracking', 'invoices', 'collections', 'recruiterManagement', 'vendorManagement',
  'hierarchy', 'rolePermissions', 'reports', 'exports', 'bulkOperations', 'automation',
]);
const PLATFORM_FEATURE_VALUES = new Set(['basic', 'limited', 'standard', 'full', 'configurable', 'advanced']);

function projectOrigin(value) {
  let url;
  try { url = new URL(String(value || '').trim()); }
  catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

/** Read-only, service-role access to the global RecruitOS platform-admin registry. */
export function createPlatformAdminRepository({ supabaseUrl, serviceRoleKey, tenantId, fetchImpl = globalThis.fetch, cryptoImpl = globalThis.crypto } = {}) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  if (!secret || secret.length > 4096 || /[\r\n]/.test(secret)) {
    throw new Error('RecruitOS Supabase service key is invalid.');
  }
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS platform-admin transport is unavailable.');

  async function readRows(table, columns, order) {
    const rows = [];
    const pageSize = 500;
    const maximumRows = 10_000;
    for (let offset = 0; offset <= maximumRows; offset += pageSize) {
      const url = new URL('/rest/v1/' + table, origin);
      url.searchParams.set('select', columns);
      if (order) url.searchParams.set('order', order);
      const response = await fetchImpl(url, {
        method: 'GET',
        headers: {
          apikey: secret,
          Authorization: 'Bearer ' + secret,
          Accept: 'application/json',
          Range: offset + '-' + (offset + pageSize - 1),
          'Range-Unit': 'items',
        },
      });
      if (!response?.ok) throw new Error('RecruitOS platform workspace query failed.');
      let page;
      try { page = await response.json(); }
      catch { throw new Error('RecruitOS platform workspace query returned invalid JSON.'); }
      if (!Array.isArray(page) || page.length > pageSize) {
        throw new Error('RecruitOS platform workspace query returned an unexpected result.');
      }
      if (offset === maximumRows) {
        if (page.length) throw new Error('RecruitOS platform workspace listing exceeded the supported row limit.');
        return rows;
      }
      rows.push(...page);
      if (page.length < pageSize) return rows;
    }
    throw new Error('RecruitOS platform workspace listing exceeded the supported row limit.');
  }

  async function readSingle(table, columns, filter, value) {
    const url = new URL('/rest/v1/' + table, origin);
    url.searchParams.set('select', columns);
    url.searchParams.set(filter, 'eq.' + value);
    url.searchParams.set('limit', '2');
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        apikey: secret,
        Authorization: 'Bearer ' + secret,
        Accept: 'application/json',
      },
    });
    if (!response?.ok) throw new Error('RecruitOS platform workspace lookup failed.');
    let rows;
    try { rows = await response.json(); }
    catch { throw new Error('RecruitOS platform workspace lookup returned invalid JSON.'); }
    if (!Array.isArray(rows) || rows.length > 1) {
      throw new Error('RecruitOS platform workspace lookup returned an unexpected result.');
    }
    return rows[0] || null;
  }

  async function getWorkspaceControls(targetTenantId) {
    const id = String(targetTenantId || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new TypeError('Invalid workspace ID.');
    }
    const agency = await readSingle('agencies', 'id', 'id', id);
    if (!agency) return null;
    const controls = await readSingle(
      'platform_workspace_controls',
      'tenant_id,status,feature_overrides,reason,suspended_at,suspended_by_email,updated_at,updated_by_email',
      'tenant_id',
      id,
    );
    return controls || {
      tenant_id: id,
      status: 'active',
      feature_overrides: {},
      reason: null,
      suspended_at: null,
      suspended_by_email: null,
    };
  }

  async function readTenantRows(table, columns, targetTenantId, order, limit) {
    const url = new URL('/rest/v1/' + table, origin);
    url.searchParams.set('select', columns);
    url.searchParams.set('tenant_id', 'eq.' + targetTenantId);
    if (order) url.searchParams.set('order', order);
    url.searchParams.set('limit', String(limit));
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { apikey: secret, Authorization: 'Bearer ' + secret, Accept: 'application/json' },
    });
    if (!response?.ok) throw new Error('RecruitOS workspace detail query failed.');
    let rows;
    try { rows = await response.json(); }
    catch { throw new Error('RecruitOS workspace detail query returned invalid JSON.'); }
    if (!Array.isArray(rows) || rows.length > limit) throw new Error('RecruitOS workspace detail query returned an unexpected result.');
    return rows;
  }

  async function getWorkspaceDetails(targetTenantId, now = new Date()) {
    const id = String(targetTenantId || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new TypeError('Invalid workspace ID.');
    }
    const agency = await readSingle('agencies', 'id,name,created_at,updated_at', 'id', id);
    if (!agency) return null;
    const [stores, memberships, ledger] = await Promise.all([
      readTenantRows('workspace_stores', 'store_key,payload,updated_at', id, null, 1000),
      readTenantRows('workspace_memberships', 'role_key,status', id, null, 10_000),
      readTenantRows('ai_credit_ledger', 'entry_type,bucket,credits_delta,month,created_at,expires_at', id, 'created_at.asc', 10_000),
    ]);
    const storeMap = new Map(stores.map((row) => [row.store_key, row.payload]));
    const settings = storeMap.get('settings') || {};
    const workspace = storeMap.get('workspace') || {};
    const rawSubscription = settings.billing?.subscription || null;
    const summary = rawSubscription ? subscriptionSummary(rawSubscription, new Date(now)) : null;
    const billingPlanId = summary?.planId || settings.billing?.planId || settings.billingPlanId || 'free';
    const activeMemberships = memberships.filter((row) => row.status === 'active');
    const roleCounts = activeMemberships.reduce((result, row) => {
      const role = row.role_key || 'unknown';
      result[role] = (result[role] || 0) + 1;
      return result;
    }, {});
    const nowIso = new Date(now).toISOString();
    const validLedger = ledger.filter((entry) => !entry.expires_at || entry.expires_at > nowIso);
    const creditBuckets = { included: 0, purchased: 0, admin: 0, unmetered: 0 };
    for (const entry of validLedger) {
      if (Object.hasOwn(creditBuckets, entry.bucket)) creditBuckets[entry.bucket] += Number(entry.credits_delta) || 0;
    }
    const month = nowIso.slice(0, 7);
    const currentMonthUsage = ledger.filter((entry) => entry.entry_type === 'usage' && entry.month === month)
      .reduce((sum, entry) => sum + Math.abs(Number(entry.credits_delta) || 0), 0);
    const requirements = Array.isArray(workspace.requirements) ? workspace.requirements : [];
    const candidates = Array.isArray(workspace.candidates) ? workspace.candidates : [];
    const activeJobs = requirements.filter((item) => !['Closed', 'Filled', 'Cancelled', 'On Hold'].includes(item?.status)).length;
    return {
      workspace: { id: agency.id, name: agency.name, createdAt: agency.created_at, updatedAt: agency.updated_at },
      plan: {
        planId: billingPlanId,
        subscriptionStatus: summary?.status || 'free',
        billingInterval: summary?.billingInterval || null,
        trialStartedAt: summary?.trialStartedAt || null,
        trialEndsAt: summary?.trialEndsAt || null,
        trialUsed: Boolean(summary?.trialUsed || summary?.trialStartedAt),
        periodEnd: summary?.currentPeriodEnd || null,
      },
      members: {
        active: activeMemberships.length,
        suspended: memberships.filter((row) => row.status === 'suspended').length,
        roleCounts,
      },
      usage: {
        activeJobs,
        candidates: candidates.length,
        stores: stores.map((row) => row.store_key),
        lastUpdatedAt: stores.reduce((latest, row) => !latest || row.updated_at > latest ? row.updated_at : latest, null),
      },
      aiCredits: {
        totalBalance: Object.values(creditBuckets).reduce((sum, value) => sum + value, 0),
        buckets: creditBuckets,
        usedThisMonth: currentMonthUsage,
        ledgerEntries: ledger.length,
      },
    };
  }

  async function recordWorkspaceDetailsAudit({ actorEmail, targetTenantId } = {}) {
    const normalized = String(actorEmail || '').trim().toLowerCase();
    const id = String(targetTenantId || '').trim();
    if (!normalized || normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) {
      throw new TypeError('RecruitOS platform audit actor email is invalid.');
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new TypeError('RecruitOS platform audit workspace ID is invalid.');
    }
    const response = await fetchImpl(new URL('/rest/v1/platform_admin_audit_events', origin), {
      method: 'POST',
      headers: { apikey: secret, Authorization: 'Bearer ' + secret, Accept: 'application/json', 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({
        actor_email: normalized,
        action: 'view_workspace_details',
        entity_type: 'Workspace',
        entity_id: id,
        target_tenant_id: id,
        details: {},
      }),
    });
    if (!response?.ok) throw new Error('RecruitOS workspace details audit could not be recorded.');
    return true;
  }

  async function listWorkspaceAudit(targetTenantId, requestedLimit = 100) {
    const id = String(targetTenantId || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new TypeError('Invalid workspace ID.');
    }
    const agency = await readSingle('agencies', 'id', 'id', id);
    if (!agency) return null;
    const numericLimit = Number(requestedLimit);
    const boundedLimit = Math.min(500, Math.max(1, numericLimit || 100));
    const url = new URL('/rest/v1/platform_admin_audit_events', origin);
    url.searchParams.set('select', 'id,actor_email,action,entity_type,entity_id,target_tenant_id,details,created_at');
    url.searchParams.set('target_tenant_id', 'eq.' + id);
    url.searchParams.set('order', 'created_at.desc');
    url.searchParams.set('limit', String(boundedLimit));
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { apikey: secret, Authorization: 'Bearer ' + secret, Accept: 'application/json' },
    });
    if (!response?.ok) throw new Error('RecruitOS workspace audit lookup failed.');
    let rows;
    try { rows = await response.json(); }
    catch { throw new Error('RecruitOS workspace audit lookup returned invalid JSON.'); }
    if (!Array.isArray(rows) || rows.length > boundedLimit) {
      throw new Error('RecruitOS workspace audit lookup returned an unexpected result.');
    }
    return rows;
  }

  async function recordWorkspaceControlsAudit({ actorEmail, targetTenantId } = {}) {
    const normalized = String(actorEmail || '').trim().toLowerCase();
    const id = String(targetTenantId || '').trim();
    if (!normalized || normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) {
      throw new TypeError('RecruitOS platform audit actor email is invalid.');
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new TypeError('RecruitOS platform audit workspace ID is invalid.');
    }
    const response = await fetchImpl(new URL('/rest/v1/platform_admin_audit_events', origin), {
      method: 'POST',
      headers: {
        apikey: secret,
        Authorization: 'Bearer ' + secret,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        actor_email: normalized,
        action: 'view_workspace_controls',
        entity_type: 'WorkspaceControls',
        entity_id: id,
        target_tenant_id: id,
        details: {},
      }),
    });
    if (!response?.ok) throw new Error('RecruitOS workspace controls audit could not be recorded.');
    return true;
  }

  async function updateWorkspaceControls({ targetTenantId, actorEmail, status, featureOverrides, reason } = {}) {
    const id = String(targetTenantId || '').trim();
    const actor = String(actorEmail || '').trim().toLowerCase();
    if (!UUID_PATTERN.test(id)) throw new TypeError('Invalid workspace ID.');
    if (!actor || actor.length > 254 || !EMAIL_PATTERN.test(actor)) throw new TypeError('Invalid platform-admin actor email.');
    if (status !== undefined && !['active', 'suspended'].includes(status)) {
      throw new TypeError('Choose active or suspended workspace status.');
    }
    let overrides = null;
    if (featureOverrides !== undefined) {
      if (!featureOverrides || typeof featureOverrides !== 'object' || Array.isArray(featureOverrides)
        || Object.keys(featureOverrides).length > PLATFORM_FEATURE_KEYS.size
        || Object.keys(featureOverrides).some((key) => !PLATFORM_FEATURE_KEYS.has(key))
        || Object.values(featureOverrides).some((value) => typeof value !== 'boolean' && !PLATFORM_FEATURE_VALUES.has(value))) {
        throw new TypeError('Feature overrides contain an invalid key or value.');
      }
      overrides = featureOverrides;
    }
    if (reason !== undefined && reason !== null && typeof reason !== 'string') throw new TypeError('Control change reason must be text.');
    const cleanReason = reason == null ? null : reason.trim().slice(0, 300);
    if (cleanReason !== null && (cleanReason.length < 3
      || Array.from(cleanReason).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127))) {
      throw new TypeError('Control change reason must be between 3 and 300 characters.');
    }
    const hasFeatureChanges = overrides !== null && Object.keys(overrides).length > 0;
    if (((status !== undefined && status !== null) || hasFeatureChanges) && !cleanReason) {
      throw new TypeError('A reason is required for workspace control changes.');
    }
    if ((status === undefined || status === null) && overrides === null) {
      throw new TypeError('At least one workspace control change is required.');
    }
    const response = await fetchImpl(new URL('/rest/v1/rpc/recruitos_platform_admin_update_workspace_controls', origin), {
      method: 'POST',
      headers: { apikey: secret, Authorization: 'Bearer ' + secret, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_actor_email: actor,
        p_target_tenant_id: id,
        p_status: status ?? null,
        p_feature_overrides: overrides,
        p_reason: cleanReason,
      }),
    });
    if (!response?.ok) {
      const error = new Error('RecruitOS workspace controls update failed.');
      error.status = response?.status || 503;
      throw error;
    }
    let result;
    try { result = await response.json(); }
    catch { throw new Error('RecruitOS workspace controls update returned invalid JSON.'); }
    const controls = result?.controls;
    const auditEventId = String(result?.auditEventId || '');
    const overridesMatch = overrides === null || (
      controls?.feature_overrides && typeof controls.feature_overrides === 'object'
      && !Array.isArray(controls.feature_overrides)
      && Object.keys(controls.feature_overrides).length === Object.keys(overrides).length
      && Object.entries(overrides).every(([key, value]) => controls.feature_overrides[key] === value)
    );
    if (!controls || String(controls.tenant_id || '').toLowerCase() !== id.toLowerCase()
      || !['active', 'suspended'].includes(controls.status)
      || (status !== undefined && controls.status !== status)
      || String(controls.updated_by_email || '').trim().toLowerCase() !== actor
      || !overridesMatch
      || !controls.feature_overrides || typeof controls.feature_overrides !== 'object'
      || Array.isArray(controls.feature_overrides) || !UUID_PATTERN.test(auditEventId)) {
      throw new Error('RecruitOS workspace controls update returned an unexpected result.');
    }
    return { controls, auditEventId };
  }

  async function mutateWorkspaceSubscription({ targetTenantId, actorEmail, action, planId = null, days = null, reason } = {}) {
    const id = String(targetTenantId || '').trim();
    const actor = String(actorEmail || '').trim().toLowerCase();
    const cleanReason = typeof reason === 'string' ? reason.trim() : '';
    if (!UUID_PATTERN.test(id)) throw new TypeError('Invalid workspace ID.');
    if (!actor || actor.length > 254 || !EMAIL_PATTERN.test(actor)) throw new TypeError('Invalid platform-admin actor email.');
    if (cleanReason.length < 3 || cleanReason.length > 300
      || Array.from(cleanReason).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
      throw new TypeError('A reason between 3 and 300 characters is required.');
    }
    if (!['set_plan', 'extend_trial', 'end_trial'].includes(action)) throw new TypeError('Unsupported workspace subscription action.');
    if (action === 'set_plan' && !['free', 'starter', 'growth', 'professional', 'enterprise'].includes(planId)) {
      throw new TypeError('Choose a valid RecruitOS plan.');
    }
    const trialDays = Number(days);
    if (action === 'extend_trial' && (!Number.isInteger(trialDays) || trialDays < 1 || trialDays > 30)) {
      throw new TypeError('Trial extension must be 1 to 30 days.');
    }
    if (action !== 'extend_trial' && days !== null && days !== undefined) throw new TypeError('Trial days are not accepted for this action.');
    if (action !== 'set_plan' && planId !== null && planId !== undefined) throw new TypeError('Plan ID is not accepted for this action.');

    const response = await fetchImpl(new URL('/rest/v1/rpc/recruitos_platform_admin_update_workspace_subscription', origin), {
      method: 'POST',
      headers: { apikey: secret, Authorization: 'Bearer ' + secret, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_actor_email: actor,
        p_target_tenant_id: id,
        p_action: action,
        p_plan_id: action === 'set_plan' ? planId : null,
        p_trial_days: action === 'extend_trial' ? trialDays : null,
        p_reason: cleanReason,
      }),
    });
    if (!response?.ok) {
      const error = new Error('RecruitOS platform workspace subscription mutation failed.');
      error.status = Number(response?.status) || 503;
      throw error;
    }
    let payload;
    try { payload = await response.json(); }
    catch { throw new Error('RecruitOS platform workspace subscription mutation returned invalid JSON.'); }
    const result = payload?.result;
    const auditEventId = String(payload?.auditEventId || '');
    if (!result || typeof result !== 'object' || Array.isArray(result) || !UUID_PATTERN.test(auditEventId)) {
      throw new Error('RecruitOS platform workspace subscription mutation returned an unexpected result.');
    }
    if (action === 'set_plan') {
      if (result.planId !== planId || !['free', 'active'].includes(result.subscriptionStatus)
        || !Number.isFinite(Date.parse(result.updatedAt || ''))) {
        throw new Error('RecruitOS platform workspace plan mutation returned an unexpected result.');
      }
    } else if (action === 'extend_trial') {
      if (result.action !== 'extend' || result.status !== 'trialing'
        || !Number.isFinite(Date.parse(result.trialEndsAt || ''))
        || !Number.isFinite(Date.parse(result.updatedAt || ''))) {
        throw new Error('RecruitOS platform workspace trial extension returned an unexpected result.');
      }
    } else if (result.action !== 'end' || result.status !== 'free'
      || !Number.isFinite(Date.parse(result.updatedAt || ''))) {
      throw new Error('RecruitOS platform workspace trial end returned an unexpected result.');
    }
    return { result, auditEventId };
  }

  async function updateWorkspacePlan(input = {}) {
    return mutateWorkspaceSubscription({ ...input, action: 'set_plan' });
  }

  async function manageWorkspaceTrial({ targetTenantId, actorEmail, action, days, reason } = {}) {
    if (!['extend', 'end'].includes(action)) throw new TypeError('Choose extend or end.');
    return mutateWorkspaceSubscription({
      targetTenantId,
      actorEmail,
      action: action === 'extend' ? 'extend_trial' : 'end_trial',
      days: action === 'extend' ? days : null,
      reason,
    });
  }

  async function adjustWorkspaceCredits({ targetTenantId, actorEmail, creditsDelta, reason } = {}) {
    const id = String(targetTenantId || '').trim();
    const actor = String(actorEmail || '').trim().toLowerCase();
    const delta = typeof creditsDelta === 'number' || typeof creditsDelta === 'string' ? Number(creditsDelta) : NaN;
    const cleanReason = typeof reason === 'string' ? reason.trim() : '';
    if (!UUID_PATTERN.test(id)) throw new TypeError('Invalid workspace ID.');
    if (!actor || actor.length > 254 || !EMAIL_PATTERN.test(actor)) throw new TypeError('Invalid platform-admin actor email.');
    if (!Number.isSafeInteger(delta) || delta === 0 || Math.abs(delta) > 10_000) {
      throw new TypeError('Credit adjustment must be a non-zero integer between -10,000 and 10,000.');
    }
    if (cleanReason.length < 3 || cleanReason.length > 300
      || Array.from(cleanReason).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
      throw new TypeError('A reason between 3 and 300 characters is required.');
    }
    if (typeof cryptoImpl?.randomUUID !== 'function') throw new Error('RecruitOS platform credit idempotency is unavailable.');
    const idempotencyKey = 'platform-admin:' + cryptoImpl.randomUUID();
    const response = await fetchImpl(new URL('/rest/v1/rpc/recruitos_platform_admin_adjust_workspace_ai_credits', origin), {
      method: 'POST',
      headers: { apikey: secret, Authorization: 'Bearer ' + secret, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_actor_email: actor,
        p_target_tenant_id: id,
        p_credits_delta: delta,
        p_reason: cleanReason,
        p_idempotency_key: idempotencyKey,
      }),
    });
    if (!response?.ok) {
      const error = new Error('RecruitOS platform AI credit adjustment failed.');
      error.status = Number(response?.status) || 503;
      throw error;
    }
    let payload;
    try { payload = await response.json(); }
    catch { throw new Error('RecruitOS platform AI credit adjustment returned invalid JSON.'); }
    const entry = payload?.entry;
    const auditEventId = String(payload?.auditEventId || '');
    if (typeof payload?.duplicate !== 'boolean' || !entry || typeof entry !== 'object' || Array.isArray(entry)
      || String(entry.tenant_id || '').toLowerCase() !== id.toLowerCase()
      || entry.entry_type !== 'admin_adjustment' || entry.bucket !== 'admin'
      || Number(entry.credits_delta) !== delta || String(entry.reason || '') !== cleanReason
      || String(entry.actor_id || '').trim().toLowerCase() !== actor
      || entry.idempotency_key !== idempotencyKey
      || !UUID_PATTERN.test(String(entry.id || '')) || !UUID_PATTERN.test(auditEventId)) {
      throw new Error('RecruitOS platform AI credit adjustment returned an unexpected result.');
    }
    return { result: { duplicate: payload.duplicate, entry }, auditEventId };
  }

  async function listWorkspaces() {
    const [agencies, stores, memberships] = await Promise.all([
      readRows('agencies', 'id,name,created_at,updated_at', 'created_at.desc'),
      readRows('workspace_stores', 'tenant_id,store_key,updated_at'),
      readRows('workspace_memberships', 'tenant_id,status'),
    ]);
    const storesByTenant = new Map();
    for (const row of stores) {
      const current = storesByTenant.get(row.tenant_id) || { storeKeys: [], lastUpdatedAt: null };
      if (typeof row.store_key === 'string' && row.store_key) current.storeKeys.push(row.store_key);
      if (typeof row.updated_at === 'string' && (!current.lastUpdatedAt || row.updated_at > current.lastUpdatedAt)) {
        current.lastUpdatedAt = row.updated_at;
      }
      storesByTenant.set(row.tenant_id, current);
    }
    const memberCounts = new Map();
    for (const row of memberships) {
      if (row.status === 'active') memberCounts.set(row.tenant_id, (memberCounts.get(row.tenant_id) || 0) + 1);
    }
    const currentTenantId = String(tenantId || '').trim().toLowerCase();
    return agencies.map((agency) => ({
      id: agency.id,
      name: agency.name,
      createdAt: agency.created_at,
      updatedAt: agency.updated_at,
      activeMembers: memberCounts.get(agency.id) || 0,
      stores: storesByTenant.get(agency.id)?.storeKeys || [],
      lastUpdatedAt: storesByTenant.get(agency.id)?.lastUpdatedAt || agency.updated_at || null,
      isCurrentTenant: Boolean(currentTenantId && String(agency.id).toLowerCase() === currentTenantId),
    }));
  }

  async function recordWorkspaceListAudit({ actorEmail, count } = {}) {
    const normalized = String(actorEmail || '').trim().toLowerCase();
    if (!normalized || normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) {
      throw new TypeError('RecruitOS platform audit actor email is invalid.');
    }
    if (!Number.isInteger(count) || count < 0 || count > 10_000) {
      throw new TypeError('RecruitOS platform workspace audit count is invalid.');
    }
    const response = await fetchImpl(new URL('/rest/v1/platform_admin_audit_events', origin), {
      method: 'POST',
      headers: {
        apikey: secret,
        Authorization: 'Bearer ' + secret,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        actor_email: normalized,
        action: 'list_workspaces',
        entity_type: 'Workspace',
        entity_id: 'platform',
        target_tenant_id: null,
        details: { count },
      }),
    });
    if (!response?.ok) throw new Error('RecruitOS platform workspace audit could not be recorded.');
    return true;
  }

  return Object.freeze({
    async isPlatformAdmin(email) {
      const normalized = String(email || '').trim().toLowerCase();
      if (!normalized || normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) return false;
      const url = new URL('/rest/v1/platform_admins', origin);
      url.searchParams.set('select', 'email,status');
      url.searchParams.set('email', 'eq.' + normalized);
      url.searchParams.set('limit', '2');
      const response = await fetchImpl(url, {
        method: 'GET',
        headers: {
          apikey: secret,
          Authorization: 'Bearer ' + secret,
          Accept: 'application/json',
        },
      });
      if (!response?.ok) throw new Error('RecruitOS platform-admin lookup failed.');
      let rows;
      try { rows = await response.json(); }
      catch { throw new Error('RecruitOS platform-admin lookup returned invalid JSON.'); }
      if (!Array.isArray(rows) || rows.length > 1) throw new Error('RecruitOS platform-admin lookup returned an unexpected result.');
      const row = rows[0];
      return Boolean(row && row.status === 'active' && String(row.email || '').trim().toLowerCase() === normalized);
    },
    listWorkspaces,
    recordWorkspaceListAudit,
    getWorkspaceControls,
    updateWorkspaceControls,
    updateWorkspacePlan,
    manageWorkspaceTrial,
    adjustWorkspaceCredits,
    recordWorkspaceControlsAudit,
    listWorkspaceAudit,
    getWorkspaceDetails,
    recordWorkspaceDetailsAudit,
  });
}
