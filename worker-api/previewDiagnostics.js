const TENANT_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function normalizeTenantId(value) {
  const tenantId = String(value || '').trim();
  return TENANT_UUID_PATTERN.test(tenantId) ? tenantId.toLowerCase() : '';
}

function validSupabaseOrigin(value) {
  try {
    const url = new URL(String(value || '').trim());
    return url.protocol === 'https:'
      && Boolean(url.hostname)
      && !url.username
      && !url.password
      && url.pathname === '/'
      && !url.search
      && !url.hash;
  } catch {
    return false;
  }
}

function validBase64Key(value) {
  const encoded = String(value || '').trim();
  return /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/.test(encoded);
}

function validApiOrigin(value, allowedHost) {
  try {
    const url = new URL(String(value || '').trim());
    const expectedHost = String(allowedHost || '').trim().toLowerCase();
    return url.protocol === 'https:'
      && Boolean(expectedHost)
      && url.hostname.toLowerCase() === expectedHost
      && !url.port
      && !url.username
      && !url.password
      && url.pathname === '/'
      && !url.search
      && !url.hash;
  } catch {
    return false;
  }
}

function sameOrigin(left, right) {
  try {
    return new URL(left).origin === new URL(right).origin;
  } catch {
    return false;
  }
}

/**
 * Return non-secret Preview readiness diagnostics. Secret values and full
 * upstream/Supabase URLs are never returned.
 */
export function buildPreviewDiagnostics(env = {}, previewOrigin = '', isolationError = '', productionApiOrigin = '') {
  const previewTenantId = normalizeTenantId(env.RECRUITOS_PREVIEW_TENANT_ID);
  const productionTenantId = normalizeTenantId(env.RECRUITOS_TENANT_ID);
  const rawPreviewTenant = String(env.RECRUITOS_PREVIEW_TENANT_ID || '').trim();
  const rawProductionTenant = String(env.RECRUITOS_TENANT_ID || '').trim();
  const tenantSource = !rawProductionTenant
    ? 'missing-production-tenant'
    : !productionTenantId
      ? 'invalid-production-tenant'
      : !rawPreviewTenant
        ? 'missing-preview-tenant'
        : !previewTenantId
          ? 'invalid-preview-tenant'
          : previewTenantId === productionTenantId
            ? 'production-tenant-collision'
            : 'preview';
  const tenantIdsDistinct = Boolean(previewTenantId && productionTenantId && previewTenantId !== productionTenantId);

  const previewSupabaseUrlConfigured = hasText(env.RECRUITOS_PREVIEW_SUPABASE_URL);
  const previewSupabaseUrlValid = validSupabaseOrigin(env.RECRUITOS_PREVIEW_SUPABASE_URL);
  const previewSupabaseSecretConfigured = hasText(env.RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY);
  const previewApiOriginConfigured = hasText(env.RECRUITOS_PREVIEW_API_ORIGIN);
  const previewApiOriginValid = validApiOrigin(
    env.RECRUITOS_PREVIEW_API_ORIGIN,
    env.RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST,
  );
  const allowedOrigins = String(env.RECRUITOS_PREVIEW_ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const previewAllowedOriginConfigured = Boolean(previewOrigin) && allowedOrigins.includes(previewOrigin);

  const documentKeyConfigured = hasText(env.RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY);
  const documentKeyValid = validBase64Key(env.RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY);
  const backupSigningKeyConfigured = hasText(env.RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY);
  const backupSigningKeyValid = validBase64Key(env.RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY);
  const webhookKeyConfigured = hasText(env.RECRUITOS_PREVIEW_WEBHOOK_ENCRYPTION_KEY);
  const webhookKeyValid = validBase64Key(env.RECRUITOS_PREVIEW_WEBHOOK_ENCRYPTION_KEY);
  const geminiApiKeyConfigured = hasText(env.RECRUITOS_PREVIEW_GEMINI_API_KEY);
  const cashfreeSandboxConfigured = env.RECRUITOS_PREVIEW_CASHFREE_ENV === 'sandbox'
    && hasText(env.RECRUITOS_PREVIEW_CASHFREE_CLIENT_ID)
    && hasText(env.RECRUITOS_PREVIEW_CASHFREE_CLIENT_SECRET);
  const cashfreeWebhookSecretConfigured = hasText(env.RECRUITOS_PREVIEW_CASHFREE_WEBHOOK_SECRET);

  const productionBindingsPresent = [
    env.SUPABASE_URL,
    env.SUPABASE_SECRET_KEY,
    env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY,
    env.RECRUITOS_SETUP_TOKEN,
    env.RECRUITOS_WEBHOOK_ENCRYPTION_KEY,
    env.RECRUITOS_BACKUP_SIGNING_KEY,
    env.GEMINI_API_KEY,
    env.CASHFREE_ENV,
    env.CASHFREE_CLIENT_ID,
    env.CASHFREE_CLIENT_SECRET,
    env.CASHFREE_WEBHOOK_SECRET,
  ].some(hasText);
  const supabaseProjectCollision = previewSupabaseUrlConfigured && hasText(env.SUPABASE_URL)
    && sameOrigin(env.RECRUITOS_PREVIEW_SUPABASE_URL, env.SUPABASE_URL);
  const apiOriginCollision = previewApiOriginConfigured
    && sameOrigin(env.RECRUITOS_PREVIEW_API_ORIGIN, env.RECRUITOS_API_ORIGIN || productionApiOrigin);
  const documentKeyCollision = documentKeyConfigured && hasText(env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY)
    && env.RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY === env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY;
  const backupKeyCollision = backupSigningKeyConfigured && hasText(env.RECRUITOS_BACKUP_SIGNING_KEY)
    && env.RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY === env.RECRUITOS_BACKUP_SIGNING_KEY;
  const webhookKeyCollision = webhookKeyConfigured && hasText(env.RECRUITOS_WEBHOOK_ENCRYPTION_KEY)
    && env.RECRUITOS_PREVIEW_WEBHOOK_ENCRYPTION_KEY === env.RECRUITOS_WEBHOOK_ENCRYPTION_KEY;
  const geminiKeyCollision = geminiApiKeyConfigured && hasText(env.GEMINI_API_KEY)
    && env.RECRUITOS_PREVIEW_GEMINI_API_KEY === env.GEMINI_API_KEY;
  const migrationKeysCollision = documentKeyConfigured && backupSigningKeyConfigured
    && env.RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY === env.RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY;

  const collision = isolationError
    || (tenantSource === 'production-tenant-collision' ? 'TENANT_BINDING_COLLISION' : '')
    || (supabaseProjectCollision ? 'PREVIEW_SUPABASE_PROJECT_COLLISION' : '')
    || (apiOriginCollision ? 'PREVIEW_API_ORIGIN_COLLISION' : '')
    || (documentKeyCollision ? 'PREVIEW_DOCUMENT_KEY_COLLISION' : '')
    || (backupKeyCollision ? 'PREVIEW_BACKUP_SIGNING_KEY_COLLISION' : '')
    || (webhookKeyCollision ? 'PREVIEW_WEBHOOK_KEY_COLLISION' : '')
    || (geminiKeyCollision ? 'PREVIEW_GEMINI_KEY_COLLISION' : '')
    || (productionBindingsPresent ? 'PREVIEW_PRODUCTION_BINDINGS_PRESENT' : '');

  const healthRouteEnabled = env.RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED === 'true';
  const authRoutesEnabled = env.RECRUITOS_WORKER_AUTH_ROUTES_ENABLED === 'true';
  const workspaceRoutesEnabled = env.RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED === 'true';
  const teamRoutesEnabled = env.RECRUITOS_WORKER_TEAM_ROUTES_ENABLED === 'true';
  const settingsRoutesEnabled = env.RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED === 'true';
  const platformAdminRoutesEnabled = env.RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED === 'true';
  const documentRoutesEnabled = env.RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED === 'true';
  const dataMigrationRoutesEnabled = env.RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED === 'true';
  const publicApiRoutesEnabled = env.RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED === 'true';
  const geminiRoutesEnabled = env.RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED === 'true';
  const localAiCompatibilityRoutesEnabled = env.RECRUITOS_WORKER_LOCAL_AI_COMPAT_ROUTES_ENABLED === 'true';
  const billingReadRoutesEnabled = env.RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED === 'true';
  const backupReadRoutesEnabled = env.RECRUITOS_WORKER_BACKUP_READ_ROUTES_ENABLED === 'true';
  const cashfreeRoutesEnabled = env.RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED === 'true';
  const legacyFallbackDisabled = env.RECRUITOS_DISABLE_LEGACY_API_FALLBACK === 'true';

  const tenantIsolationReady = tenantSource === 'preview'
    && tenantIdsDistinct
    && previewSupabaseUrlValid
    && previewSupabaseSecretConfigured
    && !collision;
  // Liveness stays available while tenant/data-plane readiness is blocked.
  const healthReady = healthRouteEnabled && previewAllowedOriginConfigured;
  const authReady = authRoutesEnabled && tenantIsolationReady;
  const platformAdminReady = platformAdminRoutesEnabled && tenantIsolationReady;
  const documentsReady = documentRoutesEnabled && authReady && documentKeyValid;
  const dataMigrationReady = dataMigrationRoutesEnabled && documentsReady
    && backupSigningKeyValid
    && !documentKeyCollision
    && !backupKeyCollision
    && !migrationKeysCollision;
  const publicApiReady = publicApiRoutesEnabled && tenantIsolationReady;
  const geminiReady = geminiRoutesEnabled && tenantIsolationReady && geminiApiKeyConfigured;
  const cashfreeReady = cashfreeRoutesEnabled && tenantIsolationReady && cashfreeSandboxConfigured;

  const missingBindings = [];
  const invalidBindings = [];
  if (!rawPreviewTenant) missingBindings.push('RECRUITOS_PREVIEW_TENANT_ID');
  else if (!previewTenantId) invalidBindings.push('RECRUITOS_PREVIEW_TENANT_ID');
  if (!rawProductionTenant) missingBindings.push('RECRUITOS_TENANT_ID');
  else if (!productionTenantId) invalidBindings.push('RECRUITOS_TENANT_ID');
  if (!previewSupabaseUrlConfigured) missingBindings.push('RECRUITOS_PREVIEW_SUPABASE_URL');
  else if (!previewSupabaseUrlValid) invalidBindings.push('RECRUITOS_PREVIEW_SUPABASE_URL');
  if (!previewSupabaseSecretConfigured) missingBindings.push('RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY');
  if (!previewAllowedOriginConfigured) missingBindings.push('RECRUITOS_PREVIEW_ALLOWED_ORIGINS');
  if (authRoutesEnabled && !authReady) missingBindings.push('PREVIEW_AUTH_ISOLATION_GATE');
  if (platformAdminRoutesEnabled && !tenantIsolationReady) missingBindings.push('PREVIEW_PLATFORM_ADMIN_ISOLATION_GATE');
  if (documentRoutesEnabled && !documentKeyValid) missingBindings.push('RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY');
  if (dataMigrationRoutesEnabled && !backupSigningKeyValid) missingBindings.push('RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY');
  if (geminiRoutesEnabled && !geminiApiKeyConfigured) missingBindings.push('RECRUITOS_PREVIEW_GEMINI_API_KEY');
  if (cashfreeRoutesEnabled && !cashfreeSandboxConfigured) missingBindings.push('RECRUITOS_PREVIEW_CASHFREE_SANDBOX_BINDINGS');
  if (previewApiOriginConfigured && !previewApiOriginValid) invalidBindings.push('RECRUITOS_PREVIEW_API_ORIGIN');
  if (documentKeyCollision) invalidBindings.push('PREVIEW_DOCUMENT_KEY_COLLISION');
  if (backupKeyCollision) invalidBindings.push('PREVIEW_BACKUP_SIGNING_KEY_COLLISION');
  if (webhookKeyCollision) invalidBindings.push('PREVIEW_WEBHOOK_KEY_COLLISION');
  if (migrationKeysCollision) invalidBindings.push('DATA_MIGRATION_KEYS_MUST_BE_DISTINCT');

  return Object.freeze({
    runtime: 'cloudflare-workers',
    isPreview: true,
    tenantConfigured: Boolean(previewTenantId),
    tenantSource,
    productionTenantReferenceConfigured: Boolean(productionTenantId),
    tenantIdsDistinct,
    tenantIsolationReady,
    supabaseUrlConfigured: previewSupabaseUrlConfigured,
    supabaseUrlValid: previewSupabaseUrlValid,
    supabaseSecretConfigured: previewSupabaseSecretConfigured,
    allowedOriginConfigured: previewAllowedOriginConfigured,
    apiOriginConfigured: previewApiOriginConfigured,
    apiOriginValid: previewApiOriginValid,
    documentEncryptionKeyConfigured: documentKeyConfigured,
    documentEncryptionKeyValid: documentKeyValid,
    backupSigningKeyConfigured,
    backupSigningKeyValid,
    webhookEncryptionKeyConfigured: webhookKeyConfigured,
    webhookEncryptionKeyValid: webhookKeyValid,
    webhookAllowedHostsConfigured: hasText(env.RECRUITOS_PREVIEW_WEBHOOK_ALLOWED_HOSTS),
    geminiApiKeyConfigured,
    cashfreeSandboxConfigured,
    cashfreeWebhookSecretConfigured,
    productionBindingsPresent,
    isolationError: collision || null,
    legacyFallbackDisabled,
    healthRouteEnabled,
    healthReady,
    authRoutesEnabled,
    authReady,
    workspaceRoutesEnabled,
    teamRoutesEnabled,
    settingsRoutesEnabled,
    platformAdminRoutesEnabled,
    platformAdminReady,
    documentRoutesEnabled,
    documentsReady,
    dataMigrationRoutesEnabled,
    dataMigrationReady,
    publicApiRoutesEnabled,
    publicApiReady,
    geminiRoutesEnabled,
    geminiReady,
    localAiCompatibilityRoutesEnabled,
    billingReadRoutesEnabled,
    backupReadRoutesEnabled,
    cashfreeRoutesEnabled,
    cashfreeReady,
    missingBindings: [...new Set(missingBindings)],
    invalidBindings: [...new Set(invalidBindings)],
  });
}
