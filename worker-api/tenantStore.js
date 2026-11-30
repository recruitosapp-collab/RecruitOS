const STORE_KEYS = new Set([
  'users',
  'workspace',
  'documents',
  'roles',
  'sessions',
  'audit-events',
  'settings',
]);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeProjectUrl(value) {
  let url;
  try {
    url = new URL(String(value || '').trim());
  } catch {
    throw new Error('RecruitOS Supabase URL is invalid.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

function validateStoreKey(storeKey) {
  if (!STORE_KEYS.has(storeKey)) throw new Error('Unknown RecruitOS persistence store.');
}

async function assertSuccessful(response) {
  if (!response?.ok) {
    throw new Error(`RecruitOS cloud store request failed (HTTP ${Number(response?.status) || 502}).`);
  }
}

/**
 * Worker-native, tenant-scoped access to RecruitOS workspace_stores.
 * The service-role key stays inside this server-side closure and is never
 * returned, logged, or copied into client-visible response data.
 */
export function createTenantStoreRepository({
  supabaseUrl,
  serviceRoleKey,
  tenantId,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
}) {
  const projectUrl = normalizeProjectUrl(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  if (!secret) throw new Error('RecruitOS Supabase service key is required.');
  if (!UUID_PATTERN.test(String(tenantId || '').trim())) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS cloud store fetch implementation is unavailable.');

  async function request(path, init) {
    const response = await fetchImpl(new URL(path, projectUrl), {
      ...init,
      headers: {
        apikey: secret,
        Authorization: `Bearer ${secret}`,
        Accept: 'application/json',
        ...init?.headers,
      },
    });
    await assertSuccessful(response);
    return response;
  }

  return Object.freeze({
    async readStore(storeKey) {
      validateStoreKey(storeKey);
      const url = new URL('/rest/v1/workspace_stores', projectUrl);
      url.searchParams.set('select', 'payload');
      url.searchParams.set('tenant_id', `eq.${tenantId}`);
      url.searchParams.set('store_key', `eq.${storeKey}`);
      const response = await request(url.pathname + url.search, { method: 'GET' });
      let rows;
      try {
        rows = await response.json();
      } catch {
        throw new Error('RecruitOS cloud store returned an invalid response.');
      }
      if (!Array.isArray(rows) || rows.length > 1) throw new Error('RecruitOS cloud store returned an unexpected result.');
      return rows[0]?.payload ?? null;
    },


    async reconcileSubscriptionExpiry() {
      const response = await request('/rest/v1/rpc/recruitos_subscription_reconcile_expiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenantId }),
      });
      let result;
      try { result = await response.json(); }
      catch { throw new Error('RecruitOS subscription expiry reconciliation returned invalid JSON.'); }
      const statuses = new Set(['free', 'trialing', 'active', 'past_due', 'grace_period', 'cancelled', 'expired']);
      if (!result || typeof result !== 'object' || Array.isArray(result) || result.ok !== true
        || typeof result.changed !== 'boolean'
        || (result.status != null && !statuses.has(result.status))
        || (result.revision != null && (!Number.isSafeInteger(result.revision) || result.revision < 1))) {
        throw new Error('RecruitOS subscription expiry reconciliation returned an unexpected result.');
      }
      return {
        changed: result.changed,
        status: result.status || null,
        revision: result.revision ?? null,
        reason: result.reason || null,
      };
    },

    async readBillingProjection(actorId, limit = 50) {
      const actor = String(actorId || '').trim().toLowerCase();
      if (!UUID_PATTERN.test(actor)) throw new TypeError('RecruitOS billing projection actor ID is invalid.');
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new TypeError('RecruitOS billing projection limit is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_billing_read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenantId, p_actor_id: actor, p_limit: limit }),
      });
      let result;
      try { result = await response.json(); }
      catch { throw new Error('RecruitOS billing projection returned invalid JSON.'); }
      const isRecord = (value) => value && typeof value === 'object' && !Array.isArray(value);
      const validDate = (value) => value == null || (typeof value === 'string' && Number.isFinite(Date.parse(value)));
      if (!isRecord(result) || result.available !== true
        || typeof result.subscriptionAvailable !== 'boolean'
        || typeof result.entitlementActive !== 'boolean'
        || !isRecord(result.aiCredits)
        || !Array.isArray(result.entries) || result.entries.length > limit
        || !Number.isSafeInteger(result.totalEntries) || result.totalEntries < result.entries.length) {
        throw new Error('RecruitOS billing projection returned an unexpected result.');
      }
      if (!result.subscriptionAvailable) {
        if (result.subscription != null || result.plan != null) {
          throw new Error('RecruitOS billing projection returned inconsistent empty subscription data.');
        }
        return result;
      }

      const subscription = result.subscription;
      const plan = result.plan;
      const statuses = new Set(['free', 'trialing', 'active', 'past_due', 'grace_period', 'cancelled', 'expired']);
      const nullableInteger = (value) => value == null || (Number.isSafeInteger(value) && value >= 0);
      const entitlements = isRecord(plan?.entitlements) ? plan.entitlements : null;
      const limits = isRecord(entitlements?.limits) ? entitlements.limits : null;
      const features = isRecord(entitlements?.features) ? entitlements.features : null;
      if (!isRecord(subscription) || !isRecord(plan) || !entitlements || !limits || !features
        || !statuses.has(subscription.status)
        || !UUID_PATTERN.test(String(subscription.planVersionId || ''))
        || ![null, 'monthly', 'annual'].includes(subscription.billingInterval)
        || typeof subscription.trialUsed !== 'boolean'
        || typeof subscription.cancelAtPeriodEnd !== 'boolean'
        || !Number.isSafeInteger(subscription.revision) || subscription.revision < 1
        || !['trialStartedAt', 'trialEndsAt', 'currentPeriodStart', 'currentPeriodEnd', 'graceEndsAt', 'cancelledAt'].every((key) => validDate(subscription[key]))
        || !/^[a-z][a-z0-9_-]{0,63}$/.test(String(plan.id || ''))
        || typeof plan.name !== 'string' || !plan.name.trim() || plan.name.length > 100
        || plan.currency !== 'INR' || typeof plan.status !== 'string' || !plan.status.trim()
        || !Number.isSafeInteger(plan.version) || plan.version < 1
        || !nullableInteger(plan.monthlyPricePaise) || !nullableInteger(plan.annualPricePaise)
        || !nullableInteger(plan.includedAiCredits)
        || !Number.isSafeInteger(plan.trialDays) || plan.trialDays < 0 || plan.trialDays > 30) {
        throw new Error('RecruitOS billing projection contains invalid subscription or plan data.');
      }
      return {
        ...result,
        subscription: { ...subscription, planVersionId: subscription.planVersionId.toLowerCase() },
        plan: { ...plan, entitlements: { ...entitlements, limits, features } },
      };
    },

    async readPublishedPlanCatalog(limit = 50) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
        throw new TypeError('RecruitOS published plan catalogue limit is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_published_plan_catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_limit: limit }),
      });
      let rows;
      try { rows = await response.json(); }
      catch { throw new Error('RecruitOS published plan catalogue returned invalid JSON.'); }
      if (!Array.isArray(rows) || rows.length > limit) {
        throw new Error('RecruitOS published plan catalogue returned an unexpected result.');
      }
      const seen = new Set();
      return rows.map((row) => {
        const id = typeof row?.id === 'string' ? row.id.trim() : '';
        const planVersionId = typeof row?.planVersionId === 'string' ? row.planVersionId.trim().toLowerCase() : '';
        const name = typeof row?.name === 'string' ? row.name.trim() : '';
        const monthlyPriceInr = row?.monthlyPriceInr == null ? null : Number(row.monthlyPriceInr);
        const annualPriceInr = row?.annualPriceInr == null ? null : Number(row.annualPriceInr);
        const includedAiCredits = row?.includedAiCredits == null ? null : Number(row.includedAiCredits);
        const trialDays = Number(row?.trialDays);
        const limits = row?.limits && typeof row.limits === 'object' && !Array.isArray(row.limits) ? row.limits : {};
        const features = row?.features && typeof row.features === 'object' && !Array.isArray(row.features) ? row.features : {};
        if (!/^[a-z][a-z0-9_-]{0,63}$/.test(id) || !UUID_PATTERN.test(planVersionId)
          || !name || name.length > 100 || row?.currency !== 'INR'
          || (monthlyPriceInr !== null && (!Number.isFinite(monthlyPriceInr) || monthlyPriceInr < 0 || monthlyPriceInr > 10_000_000))
          || (annualPriceInr !== null && (!Number.isFinite(annualPriceInr) || annualPriceInr < 0 || annualPriceInr > 10_000_000))
          || (includedAiCredits !== null && (!Number.isSafeInteger(includedAiCredits) || includedAiCredits < 0 || includedAiCredits > 1_000_000))
          || !Number.isInteger(trialDays) || trialDays < 0 || trialDays > 30
          || row?.status !== 'published' || seen.has(id)) {
          throw new Error('RecruitOS published plan catalogue contains an invalid or duplicate plan version.');
        }
        seen.add(id);
        return {
          id,
          planVersionId,
          name,
          currency: 'INR',
          monthlyPriceInr,
          annualPriceInr,
          limits,
          includedAiCredits,
          features,
          trialDays,
          status: 'published',
        };
      });
    },

    async bootstrapOwner(user, auditEvent, session) {
      if (!user || typeof user !== 'object' || Array.isArray(user)) throw new Error('RecruitOS owner account is invalid.');
      if (!auditEvent || typeof auditEvent !== 'object' || Array.isArray(auditEvent)) throw new Error('RecruitOS owner audit event is invalid.');
      if (!session || !/^[0-9a-f]{64}$/.test(session.tokenHash || '') || !Number.isFinite(Date.parse(session.expiresAt))) {
        throw new Error('RecruitOS owner session preparation is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_bootstrap_workspace_owner_with_audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenantId,
          p_user: user,
          p_audit_event: auditEvent,
          p_session: { token_hash: session.tokenHash, expires_at: session.expiresAt },
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS owner bootstrap returned an invalid response.'); }
      if (!result || typeof result !== 'object' || typeof result.created !== 'boolean' || !Array.isArray(result.users)) {
        throw new Error('RecruitOS owner bootstrap returned an unexpected result.');
      }
      if (result.created && result.session_created !== true) {
        throw new Error('RecruitOS owner bootstrap did not persist the prepared session.');
      }
      return { created: result.created, reason: result.reason || null, users: result.users, sessionCreated: result.session_created === true };
    },


    async replaceUsers(expectedUsers, users) {
      if (!Array.isArray(expectedUsers) || !Array.isArray(users)) throw new Error('RecruitOS user collections must be arrays.');
      const response = await request('/rest/v1/rpc/recruitos_replace_workspace_users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenantId, p_expected_users: expectedUsers, p_users: users }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS user update returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS user update returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null };
    },

    async replaceUsersWithAudit(expectedUsers, users, auditEvents) {
      if (!Array.isArray(expectedUsers) || !Array.isArray(users)
        || !Array.isArray(auditEvents) || auditEvents.length !== 1) {
        throw new Error('RecruitOS atomic user/audit payload is invalid.');
      }
      const actorId = String(auditEvents[0]?.actorId || '').trim().toLowerCase();
      if (!UUID_PATTERN.test(actorId)) {
        throw new Error('RecruitOS audit actor ID is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_replace_workspace_users_with_audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenantId,
          p_actor_id: actorId,
          p_expected_users: expectedUsers,
          p_users: users,
          p_audit_events: auditEvents,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS atomic user/audit update returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS atomic user/audit update returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null };
    },

    async replaceRolesWithAudit(expectedRoles, roles, auditEvents) {
      if (!Array.isArray(expectedRoles) || !Array.isArray(roles)
        || !Array.isArray(auditEvents) || auditEvents.length !== 1) {
        throw new Error('RecruitOS atomic role/audit payload is invalid.');
      }
      const actorId = String(auditEvents[0]?.actorId || '').trim().toLowerCase();
      if (!UUID_PATTERN.test(actorId)) throw new Error('RecruitOS role audit actor ID is invalid.');
      const response = await request('/rest/v1/rpc/recruitos_replace_workspace_roles_with_audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenantId,
          p_actor_id: actorId,
          p_expected_roles: expectedRoles,
          p_roles: roles,
          p_audit_events: auditEvents,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS atomic role/audit update returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS atomic role/audit update returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null };
    },

    async replaceSettingsWithAudit(expectedSettings, settings, auditEvents) {
      const isRecord = (value) => value && typeof value === 'object' && !Array.isArray(value);
      if (!isRecord(expectedSettings) || !isRecord(settings)
        || !Array.isArray(auditEvents) || auditEvents.length !== 1) {
        throw new Error('RecruitOS atomic settings/audit payload is invalid.');
      }
      const actorId = String(auditEvents[0]?.actorId || '').trim().toLowerCase();
      if (!UUID_PATTERN.test(actorId)) throw new Error('RecruitOS settings audit actor ID is invalid.');
      const response = await request('/rest/v1/rpc/recruitos_replace_workspace_settings_with_audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenantId,
          p_actor_id: actorId,
          p_expected_settings: expectedSettings,
          p_settings: settings,
          p_audit_events: auditEvents,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS atomic settings/audit update returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS atomic settings/audit update returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null };
    },

    async replaceWorkspaceWithAudit(expectedWorkspace, workspace, auditEvents, actorId, actorRoleId) {
      const isRecord = (value) => value && typeof value === 'object' && !Array.isArray(value);
      const normalizedActorId = String(actorId || '').trim().toLowerCase();
      const normalizedRoleId = String(actorRoleId || '').trim();
      if (!(expectedWorkspace === null || isRecord(expectedWorkspace))
        || !isRecord(workspace)
        || !Array.isArray(auditEvents) || auditEvents.length > 5000
        || !UUID_PATTERN.test(normalizedActorId)
        || !normalizedRoleId || normalizedRoleId.length > 128
        || auditEvents.some((event) => !event || typeof event !== 'object' || Array.isArray(event)
          || String(event.actorId || '').trim().toLowerCase() !== normalizedActorId)) {
        throw new Error('RecruitOS atomic workspace/audit payload is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_replace_workspace_with_audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenantId,
          p_actor_id: normalizedActorId,
          p_actor_role_id: normalizedRoleId,
          p_expected_workspace: expectedWorkspace,
          p_workspace: workspace,
          p_audit_events: auditEvents,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS atomic workspace/audit update returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS atomic workspace/audit update returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null, changed: result.changed === true };
    },

    async updateSubscriptionWithAudit(action, planId, auditEvent) {
      if (!['start_trial', 'switch_to_free', 'expire_trial'].includes(action)
        || (action === 'start_trial' && !['starter', 'growth', 'professional'].includes(planId))
        || ((action === 'switch_to_free' || action === 'expire_trial') && planId !== null && planId !== undefined)) {
        throw new Error('RecruitOS subscription mutation action is invalid.');
      }
      if (!auditEvent || typeof auditEvent !== 'object' || Array.isArray(auditEvent)) {
        throw new Error('RecruitOS subscription audit event is invalid.');
      }
      const actorId = String(auditEvent.actorId || '').trim().toLowerCase();
      if (!UUID_PATTERN.test(actorId)) throw new Error('RecruitOS subscription audit actor ID is invalid.');
      const response = await request('/rest/v1/rpc/recruitos_owner_update_workspace_subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenantId,
          p_actor_id: actorId,
          p_action: action,
          p_plan_id: action === 'start_trial' ? planId : null,
          p_audit_event: auditEvent,
        }),
      });
      let result;
      try { result = await response.json(); }
      catch { throw new Error('RecruitOS atomic subscription update returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') {
        throw new Error('RecruitOS atomic subscription update returned an unexpected result.');
      }
      if (!result.saved) return { saved: false, reason: result.reason || 'conflict', subscription: null };
      const subscription = result.subscription;
      if (!subscription || typeof subscription !== 'object' || Array.isArray(subscription)
        || (action === 'start_trial' && (subscription.status !== 'trialing' || subscription.planId !== planId))
        || (action === 'switch_to_free' && (subscription.status !== 'free' || subscription.planId !== 'free'))
        || (action === 'expire_trial' && (subscription.status !== 'expired' || subscription.planId !== 'free'
          || !Number.isFinite(Date.parse(subscription.trialEndsAt || ''))
          || subscription.currentPeriodEnd !== subscription.trialEndsAt))) {
        throw new Error('RecruitOS atomic subscription update returned an unexpected subscription.');
      }
      return { saved: true, reason: null, subscription };
    },

    async restoreWorkspaceBackupWithAudit(input) {
      const isRecord = (value) => value && typeof value === 'object' && !Array.isArray(value);
      const actorId = String(input?.auditEvent?.actorId || '').trim().toLowerCase();
      const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
      if (!input
        || !(input.expectedWorkspace === null || isRecord(input.expectedWorkspace))
        || !isRecord(input.workspace)
        || !(input.expectedDocuments === null || Array.isArray(input.expectedDocuments))
        || !Array.isArray(input.documents)
        || !(input.expectedRoles === null || Array.isArray(input.expectedRoles))
        || !Array.isArray(input.roles)
        || !(input.expectedSettings === null || isRecord(input.expectedSettings))
        || !isRecord(input.settings)
        || !Array.isArray(input.aiCreditLedger) || input.aiCreditLedger.length > 10000
        || !validUuid.test(actorId)
        || !isRecord(input.auditEvent)
        || String(input.auditEvent.actorId || '').trim().toLowerCase() !== actorId
        || !validUuid.test(String(input.auditEvent.id || '').toLowerCase())
        || input.auditEvent.action !== 'restored'
        || input.auditEvent.entityType !== 'Workspace'
        || input.auditEvent.entityId !== 'main') {
        throw new Error('RecruitOS atomic backup restore payload is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_restore_workspace_backup_atomic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenantId,
          p_actor_id: actorId,
          p_expected_workspace: input.expectedWorkspace,
          p_workspace: input.workspace,
          p_expected_documents: input.expectedDocuments,
          p_documents: input.documents,
          p_expected_roles: input.expectedRoles,
          p_roles: input.roles,
          p_expected_settings: input.expectedSettings,
          p_settings: input.settings,
          p_ai_credit_ledger: input.aiCreditLedger,
          p_audit_event: input.auditEvent,
        }),
      });
      let result;
      try { result = await response.json(); }
      catch { throw new Error('RecruitOS atomic backup restore returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') {
        throw new Error('RecruitOS atomic backup restore returned an unexpected result.');
      }
      return { saved: result.saved, reason: result.reason || null, restoredAt: result.restored_at || null };
    },

    async writeStore(storeKey, payload) {
      validateStoreKey(storeKey);
      const url = new URL('/rest/v1/workspace_stores', projectUrl);
      url.searchParams.set('on_conflict', 'tenant_id,store_key');
      const body = JSON.stringify([{
        tenant_id: tenantId,
        store_key: storeKey,
        payload,
        updated_at: now().toISOString(),
      }]);
      await request(url.pathname + url.search, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body,
      });
    },
  });
}

export { STORE_KEYS };
