import { subscriptionSummary, switchToFree } from '../server/subscriptionLifecycle.js';

const TENANT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLAN_IDS = new Set(['free', 'starter', 'growth', 'professional', 'enterprise']);
const FEATURE_KEYS = new Set([
  'dashboard', 'crm', 'agreements', 'requirements', 'ats', 'interviews', 'placements',
  'replacementTracking', 'invoices', 'collections', 'recruiterManagement', 'vendorManagement',
  'hierarchy', 'rolePermissions', 'reports', 'exports', 'bulkOperations', 'automation',
]);

function validTenantId(value) { return TENANT_ID.test(String(value || '')); }
function cleanEmail(value) { return String(value || '').trim().toLowerCase(); }\n\nfunction ledgerEntryFromRow(row) {
  if (!row || typeof row !== 'object') return null;
  return {
    id: row.id, type: row.entry_type, bucket: row.bucket, creditsDelta: row.credits_delta,
    month: row.month, ...(row.task ? { task: row.task } : {}),
    idempotencyKey: row.idempotency_key, ...(row.reference_id ? { referenceId: row.reference_id } : {}),
    ...(row.reason ? { reason: row.reason } : {}), ...(row.actor_id ? { actorId: row.actor_id } : {}),
    createdAt: row.created_at, ...(row.expires_at ? { expiresAt: row.expires_at } : {}),
  };
}


export function createPlatformAdminRepository({ supabaseUrl, serviceRoleKey, fetchImpl = globalThis.fetch, now = () => new Date() }) {
  let projectUrl;
  try { projectUrl = new URL(String(supabaseUrl || '').trim()); } catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (projectUrl.protocol !== 'https:' || projectUrl.username || projectUrl.password || projectUrl.pathname !== '/' || projectUrl.search || projectUrl.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  const secret = String(serviceRoleKey || '').trim();
  if (!secret || typeof fetchImpl !== 'function') throw new Error('RecruitOS platform administration is not configured.');

  async function call(path, init = {}) {
    let response;
    try {
      response = await fetchImpl(new URL(path, projectUrl), {
        ...init,
        headers: {
          apikey: secret,
          Authorization: 'Bearer ' + secret,
          Accept: 'application/json',
          ...init.headers,
        },
      });
    } catch {
      throw new Error('RecruitOS platform administration connection failed.');
    }
    if (!response.ok) throw new Error('RecruitOS platform administration request failed (HTTP ' + (Number(response.status) || 502) + ').');
    const raw = await response.text();
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { throw new Error('RecruitOS platform administration returned an invalid response.'); }
  }

  function tableUrl(table, params = {}) {
    const url = new URL('/rest/v1/' + table, projectUrl);
    for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    return url.pathname + url.search;
  }

  async function one(table, params) {
    const rows = await call(tableUrl(table, { ...params, limit: 2 }));
    if (!Array.isArray(rows) || rows.length > 1) throw new Error('RecruitOS platform administration returned an unexpected result.');
    return rows[0] || null;
  }

  async function upsert(table, row, onConflict) {
    return call(tableUrl(table, { on_conflict: onConflict }), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify([row]),
    });
  }

  async function writeAudit({ actorEmail, action, entityType, entityId = null, targetTenantId = null, details = {} }) {
    await call('/rest/v1/platform_admin_audit_events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify([{
        actor_email: cleanEmail(actorEmail), action, entity_type: entityType,
        entity_id: entityId == null ? 'platform' : String(entityId),
        target_tenant_id: targetTenantId, details,
      }]),
    });
  }

  async function ensureWorkspace(targetTenantId) {
    if (!validTenantId(targetTenantId)) throw new TypeError('Invalid workspace ID.');
    const agency = await one('agencies', { select: 'id,name,created_at,updated_at', id: 'eq.' + targetTenantId });
    if (!agency) throw Object.assign(new Error('Workspace not found.'), { status: 404 });
    return agency;
  }

  async function readTargetStore(targetTenantId, storeKey) {
    const row = await one('workspace_stores', { select: 'payload,updated_at', tenant_id: 'eq.' + targetTenantId, store_key: 'eq.' + storeKey });
    return row || null;
  }

  async function saveTargetStore(targetTenantId, storeKey, payload) {
    await upsert('workspace_stores', { tenant_id: targetTenantId, store_key: storeKey, payload, updated_at: now().toISOString() }, 'tenant_id,store_key');
  }

  async function getControls(targetTenantId) {
    await ensureWorkspace(targetTenantId);
    return await one('platform_workspace_controls', { select: '*', tenant_id: 'eq.' + targetTenantId })
      || { tenant_id: targetTenantId, status: 'active', feature_overrides: {}, reason: null, suspended_at: null, suspended_by_email: null };
  }

  return Object.freeze({
    async isActiveAdmin(email) {
      const normalized = cleanEmail(email);
      if (!normalized) return false;
      const row = await one('platform_admins', { select: 'email,status', email: 'eq.' + normalized });
      return Boolean(row && row.status === 'active' && cleanEmail(row.email) === normalized);
    },

    async listWorkspaces(currentTenantId) {
      const [agencies, stores, memberships] = await Promise.all([
        call(tableUrl('agencies', { select: 'id,name,created_at,updated_at', order: 'created_at.desc', limit: 1000 })),
        call(tableUrl('workspace_stores', { select: 'tenant_id,store_key,updated_at', limit: 10000 })),
        call(tableUrl('workspace_memberships', { select: 'tenant_id,status', limit: 10000 })),
      ]);
      if (!Array.isArray(agencies) || !Array.isArray(stores) || !Array.isArray(memberships)) throw new Error('RecruitOS workspace directory is unavailable.');
      const byTenant = new Map();
      for (const row of stores) {
        const current = byTenant.get(row.tenant_id) || { storeKeys: [], lastUpdatedAt: null };
        current.storeKeys.push(row.store_key);
        if (!current.lastUpdatedAt || row.updated_at > current.lastUpdatedAt) current.lastUpdatedAt = row.updated_at;
        byTenant.set(row.tenant_id, current);
      }
      const memberCounts = new Map();
      for (const row of memberships) if (row.status === 'active') memberCounts.set(row.tenant_id, (memberCounts.get(row.tenant_id) || 0) + 1);
      return agencies.map((agency) => ({
        id: agency.id, name: agency.name, createdAt: agency.created_at, updatedAt: agency.updated_at,
        activeMembers: memberCounts.get(agency.id) || 0, stores: byTenant.get(agency.id)?.storeKeys || [],
        lastUpdatedAt: byTenant.get(agency.id)?.lastUpdatedAt || agency.updated_at || null,
        isCurrentTenant: agency.id === currentTenantId,
      }));
    },

    async getWorkspaceDetails(targetTenantId) {
      const agency = await ensureWorkspace(targetTenantId);
      const [stores, memberships, ledger] = await Promise.all([
        call(tableUrl('workspace_stores', { select: 'store_key,payload,updated_at', tenant_id: 'eq.' + targetTenantId, limit: 100 })),
        call(tableUrl('workspace_memberships', { select: 'role_key,status', tenant_id: 'eq.' + targetTenantId, limit: 10000 })),
        call(tableUrl('ai_credit_ledger', { select: 'entry_type,bucket,credits_delta,month,created_at,expires_at', tenant_id: 'eq.' + targetTenantId, order: 'created_at.asc', limit: 10000 })),
      ]);
      if (!Array.isArray(stores) || !Array.isArray(memberships) || !Array.isArray(ledger)) throw new Error('RecruitOS workspace summary is unavailable.');
      const storeMap = new Map(stores.map((row) => [row.store_key, row.payload]));
      const settings = storeMap.get('settings') || {};
      const workspace = storeMap.get('workspace') || {};
      const raw = settings.billing?.subscription || null;
      const subscription = raw ? subscriptionSummary(raw) : null;
      const planId = subscription?.planId || settings.billing?.planId || settings.billingPlanId || 'free';
      const active = memberships.filter((row) => row.status === 'active');
      const roleCounts = active.reduce((result, row) => { const role = row.role_key || 'unknown'; result[role] = (result[role] || 0) + 1; return result; }, {});
      const currentTime = now().toISOString();
      const validLedger = ledger.filter((entry) => !entry.expires_at || entry.expires_at > currentTime);
      const buckets = { included: 0, purchased: 0, admin: 0, unmetered: 0 };
      for (const entry of validLedger) if (Object.hasOwn(buckets, entry.bucket)) buckets[entry.bucket] += Number(entry.credits_delta) || 0;
      const month = currentTime.slice(0, 7);
      const used = ledger.filter((entry) => entry.entry_type === 'usage' && entry.month === month).reduce((sum, entry) => sum + Math.abs(Number(entry.credits_delta) || 0), 0);
      const requirements = Array.isArray(workspace.requirements) ? workspace.requirements : [];
      const candidates = Array.isArray(workspace.candidates) ? workspace.candidates : [];
      const activeJobs = requirements.filter((item) => !['Closed', 'Filled', 'Cancelled', 'On Hold'].includes(item?.status)).length;
      return {
        workspace: { id: agency.id, name: agency.name, createdAt: agency.created_at, updatedAt: agency.updated_at },
        plan: { planId, subscriptionStatus: subscription?.status || 'free', billingInterval: subscription?.billingInterval || null, trialStartedAt: subscription?.trialStartedAt || null, trialEndsAt: subscription?.trialEndsAt || null, trialUsed: Boolean(subscription?.trialUsed || subscription?.trialStartedAt), periodEnd: subscription?.currentPeriodEnd || null },
        members: { active: active.length, suspended: memberships.filter((row) => row.status === 'suspended').length, roleCounts },
        usage: { activeJobs, candidates: candidates.length, stores: stores.map((row) => row.store_key), lastUpdatedAt: stores.reduce((latest, row) => !latest || row.updated_at > latest ? row.updated_at : latest, null) },
        aiCredits: { totalBalance: Object.values(buckets).reduce((sum, value) => sum + value, 0), buckets, usedThisMonth: used, ledgerEntries: ledger.length },
      };
    },

    async getControls(targetTenantId) { return getControls(targetTenantId); },

    async updateControls({ targetTenantId, actorEmail, status, featureOverrides, reason }) {
      if (!validTenantId(targetTenantId)) throw new TypeError('Invalid workspace ID.');
      if (status !== undefined && !['active', 'suspended'].includes(status)) throw new TypeError('Choose active or suspended status.');
      if (featureOverrides !== undefined && (!featureOverrides || typeof featureOverrides !== 'object' || Array.isArray(featureOverrides)
        || Object.keys(featureOverrides).some((key) => !FEATURE_KEYS.has(key))
        || Object.values(featureOverrides).some((value) => typeof value !== 'boolean' && !['basic', 'limited', 'standard', 'full', 'configurable', 'advanced'].includes(value)))) {
        throw new TypeError('Feature overrides contain an invalid key or value.');
      }
      const cleanReason = reason == null ? null : String(reason).trim().slice(0, 300);
      if ((status !== undefined || (featureOverrides && Object.keys(featureOverrides).length)) && (!cleanReason || cleanReason.length < 3)) {
        throw new TypeError('A reason of at least 3 characters is required for this control change.');
      }
      const prior = await getControls(targetTenantId);
      const next = {
        tenant_id: targetTenantId, status: status ?? prior.status,
        feature_overrides: featureOverrides ?? prior.feature_overrides ?? {},
        reason: cleanReason ?? prior.reason ?? null,
        suspended_at: status === 'suspended' ? (prior.status === 'suspended' ? prior.suspended_at : now().toISOString()) : null,
        suspended_by_email: status === 'suspended' ? cleanEmail(actorEmail) : null,
        updated_at: now().toISOString(), updated_by_email: cleanEmail(actorEmail),
      };
      await upsert('platform_workspace_controls', next, 'tenant_id');
      if (featureOverrides !== undefined) {
        const store = await readTargetStore(targetTenantId, 'settings');
        const settings = store?.payload || {};
        const billing = settings.billing || {};
        await saveTargetStore(targetTenantId, 'settings', { ...settings, billing: { ...billing, platformEntitlementOverrides: { ...(billing.platformEntitlementOverrides || {}), features: next.feature_overrides } } });
      }
      return next;
    },

    async setPlan({ targetTenantId, planId, actorEmail, reason }) {
      await ensureWorkspace(targetTenantId);
      if (!PLAN_IDS.has(planId)) throw new TypeError('Choose a valid RecruitOS plan.');
      const cleanReason = String(reason || '').trim();
      if (cleanReason.length < 3 || cleanReason.length > 300) throw new TypeError('Plan change reason must be between 3 and 300 characters.');
      const store = await readTargetStore(targetTenantId, 'settings');
      const settings = store?.payload || {};
      const billing = settings.billing || {};
      const stamp = now().toISOString();
      const prior = billing.subscription || {};
      const subscription = planId === 'free' ? switchToFree(prior, new Date(stamp)) : {
        ...subscriptionSummary(prior), status: 'active', planId, billingInterval: null,
        startedAt: prior.startedAt || stamp, currentPeriodStart: stamp, currentPeriodEnd: null,
        cancelledAt: null, updatedAt: stamp,
      };
      await saveTargetStore(targetTenantId, 'settings', { ...settings, billing: { ...billing, planId, subscription, platformPlanOverrideReason: cleanReason, platformPlanOverrideByEmail: cleanEmail(actorEmail) } });
      return { planId, subscriptionStatus: subscription.status, updatedAt: stamp };
    },

    async manageTrial({ targetTenantId, action, days, actorEmail, reason }) {
      await ensureWorkspace(targetTenantId);
      const store = await readTargetStore(targetTenantId, 'settings');
      const settings = store?.payload || {};
      const billing = settings.billing || {};
      const current = subscriptionSummary(billing.subscription || {});
      const cleanReason = String(reason || '').trim();
      if (cleanReason.length < 3 || cleanReason.length > 300) throw new TypeError('Trial management reason must be between 3 and 300 characters.');
      const stamp = now();
      let subscription;
      if (action === 'end') {
        if (current.status !== 'trialing') throw new TypeError('Only an active trial can be ended.');
        subscription = switchToFree(current, stamp);
      } else if (action === 'extend') {
        const extensionDays = Number(days);
        if (current.status !== 'trialing' || !current.trialEndsAt) throw new TypeError('Only an active trial can be extended.');
        if (!Number.isInteger(extensionDays) || extensionDays < 1 || extensionDays > 30) throw new TypeError('Trial extension must be 1 to 30 days.');
        const end = new Date(new Date(current.trialEndsAt).getTime() + extensionDays * 86400000).toISOString();
        subscription = { ...current, trialEndsAt: end, currentPeriodEnd: end, updatedAt: stamp.toISOString() };
      } else throw new TypeError('Choose extend or end.');
      await saveTargetStore(targetTenantId, 'settings', { ...settings, billing: { ...billing, planId: subscription.planId, subscription, platformTrialOverrideReason: cleanReason, platformTrialOverrideByEmail: cleanEmail(actorEmail) } });
      return { action, trialEndsAt: subscription.trialEndsAt, status: subscription.status, updatedAt: subscription.updatedAt };
    },

    async adjustCredits({ targetTenantId, creditsDelta, reason, actorEmail }) {
      await ensureWorkspace(targetTenantId);
      const delta = Number(creditsDelta);
      const cleanReason = String(reason || '').trim();
      if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 10000) throw new TypeError('Credit adjustment must be a non-zero integer between -10,000 and 10,000.');
      if (cleanReason.length < 3 || cleanReason.length > 300) throw new TypeError('Reason must be between 3 and 300 characters.');
      if (delta < 0) {
        const entries = await call(tableUrl('ai_credit_ledger', { select: 'bucket,credits_delta,expires_at', tenant_id: 'eq.' + targetTenantId, limit: 10000 }));
        const stamp = now().toISOString();
        const adminBalance = (entries || []).filter((entry) => entry.bucket === 'admin' && (!entry.expires_at || entry.expires_at > stamp)).reduce((sum, entry) => sum + (Number(entry.credits_delta) || 0), 0);
        if (Math.abs(delta) > adminBalance) throw new TypeError('Cannot remove more than the existing platform-admin granted credit balance.');
      }
      const idempotencyKey = 'platform-admin:' + globalThis.crypto.randomUUID();
      const result = await call('/rest/v1/rpc/recruitos_ai_credit_adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: targetTenantId, p_credits_delta: delta, p_reason: cleanReason, p_actor_id: cleanEmail(actorEmail), p_idempotency_key: idempotencyKey }),
      });
      return { ...result, entry: ledgerEntryFromRow(result?.entry) };
    },

    async listAudit(targetTenantId, limit = 100) {
      await ensureWorkspace(targetTenantId);
      const bounded = Math.min(500, Math.max(1, Number(limit) || 100));
      const rows = await call(tableUrl('platform_admin_audit_events', { select: '*', target_tenant_id: 'eq.' + targetTenantId, order: 'created_at.desc', limit: bounded }));
      if (!Array.isArray(rows)) throw new Error('Workspace audit history is unavailable.');
      return rows;
    },

    writeAudit,
  });
}
