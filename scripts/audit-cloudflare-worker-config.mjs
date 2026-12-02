import process from 'node:process';
import { pathToFileURL } from 'node:url';

const API_ORIGIN = 'https://api.cloudflare.com/client/v4';

export const WORKER_TARGETS = Object.freeze([
  { name: 'recruitos', role: 'production', required: true },
  { name: 'recruitos-platform-preview', role: 'stable-preview', required: true },
  { name: 'recruitos-cutover-pr188-20261128-run11', role: 'preserved-cutover', required: false },
  { name: 'recruitos-cutover-staging-20261128-r11', role: 'preserved-staging', required: false },
]);

export const TENANT_ROUTE_FLAGS = Object.freeze([
  ['auth', 'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED'],
  ['workspace', 'RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED'],
  ['team', 'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED'],
  ['settings', 'RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED'],
  ['documents', 'RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED'],
  ['dataMigration', 'RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED'],
  ['publicApi', 'RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED'],
  ['platformAdmin', 'RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED'],
  ['billingRead', 'RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED'],
  ['backupRead', 'RECRUITOS_WORKER_BACKUP_READ_ROUTES_ENABLED'],
  ['localAiCompatibility', 'RECRUITOS_WORKER_LOCAL_AI_COMPAT_ROUTES_ENABLED'],
  ['gemini', 'RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED'],
  ['cashfree', 'RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED'],
]);

const PRODUCTION_ONLY_BINDINGS = Object.freeze([
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
  'RECRUITOS_DOCUMENT_ENCRYPTION_KEY',
  'RECRUITOS_SETUP_TOKEN',
  'RECRUITOS_WEBHOOK_ENCRYPTION_KEY',
  'RECRUITOS_BACKUP_SIGNING_KEY',
  'GEMINI_API_KEY',
  'CASHFREE_ENV',
  'CASHFREE_CLIENT_ID',
  'CASHFREE_CLIENT_SECRET',
  'CASHFREE_WEBHOOK_SECRET',
]);

const PRODUCTION_REQUIRED_SECRET_BINDINGS = Object.freeze([
  'SUPABASE_SECRET_KEY',
  'RECRUITOS_DOCUMENT_ENCRYPTION_KEY',
  'RECRUITOS_SETUP_TOKEN',
]);

const SECRET_BINDING_PATTERN = /(?:SECRET(?:_KEY)?|TOKEN|ENCRYPTION_KEY|SIGNING_KEY|API_KEY)$/i;

function bindingIndex(settings) {
  const bindings = Array.isArray(settings?.bindings) ? settings.bindings : [];
  const byName = new Map();
  for (const binding of bindings) {
    if (typeof binding?.name === 'string' && binding.name) byName.set(binding.name, binding);
  }
  return byName;
}

function plainValue(bindings, name) {
  const binding = bindings.get(name);
  if (binding?.type !== 'plain_text') return null;
  const value = binding.text ?? binding.value;
  return typeof value === 'string' ? value.trim() : null;
}

function validSupabaseHost(value) {
  try {
    const url = new URL(String(value || '').trim());
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.hostname.toLowerCase();
  } catch {
    return null;
  }
}

function validSupabaseProjectRef(value) {
  const host = validSupabaseHost(value);
  const match = host?.match(/^([a-z0-9]{20})\.supabase\.co$/);
  return match?.[1] || null;
}

function summarizeWorker(target, settings, subdomain, deployments) {
  const bindings = bindingIndex(settings);
  const vars = new Map([...bindings].map(([name, binding]) => [name, plainValue(bindings, name)]));
  const deploymentEnvironment = vars.get('RECRUITOS_DEPLOYMENT_ENVIRONMENT') || null;
  const legacyFallbackValue = vars.get('RECRUITOS_DISABLE_LEGACY_API_FALLBACK');
  const routeFlags = Object.fromEntries(TENANT_ROUTE_FLAGS.map(([group, name]) => {
    const value = vars.get(name);
    return [group, {
      enabled: value === 'true',
      explicit: value === 'true' || value === 'false',
    }];
  }));
  const secretBindingTypeMismatches = [...bindings.values()]
    .filter((binding) => SECRET_BINDING_PATTERN.test(binding.name) && binding.type !== 'secret_text')
    .map((binding) => binding.name)
    .sort();
  const deploymentHistory = Array.isArray(deployments?.deployments)
    ? deployments.deployments
    : Array.isArray(deployments) ? deployments : [];
  const latestDeployment = deploymentHistory[0] || null;
  const recentDeployments = deploymentHistory.slice(0, 10).map((deployment) => {
    const message = String(deployment.annotations?.['workers/message'] || '');
    return {
      id: deployment.id || null,
      createdOn: deployment.created_on || null,
      source: deployment.source || null,
      strategy: deployment.strategy || null,
      triggeredBy: deployment.annotations?.['workers/triggered_by'] || null,
      messagePresent: Boolean(message.trim()),
      messageMentionsRouteEnablement: /(?:enable|enabled|activate|activated).{0,40}(?:auth|workspace|route|document|billing|cashfree)|(?:auth|workspace|route|document|billing|cashfree).{0,40}(?:enable|enabled|activate|activated)/i.test(message),
      versions: (Array.isArray(deployment.versions) ? deployment.versions : []).map((version) => ({
        versionId: version.version_id || null,
        trafficPercentage: version.percentage ?? null,
      })),
    };
  });
  const latestVersion = Array.isArray(latestDeployment?.versions) ? latestDeployment.versions[0] : null;
  const supabaseUrlBinding = target.role === 'stable-preview' ? 'RECRUITOS_PREVIEW_SUPABASE_URL' : 'SUPABASE_URL';
  const supabaseHost = validSupabaseHost(vars.get(supabaseUrlBinding));
  const supabaseProjectRef = validSupabaseProjectRef(vars.get(supabaseUrlBinding));
  const productionSupabaseReferenceHost = target.role === 'stable-preview'
    ? validSupabaseHost(vars.get('RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL'))
    : null;
  const productionSupabaseReferenceProjectRef = target.role === 'stable-preview'
    ? validSupabaseProjectRef(vars.get('RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL'))
    : null;
  const syntheticSupabaseHost = Boolean(supabaseHost && (supabaseHost.endsWith('.invalid') || supabaseHost.endsWith('.example')));

  return {
    name: target.name,
    role: target.role,
    deploymentEnvironment,
    available: true,
    deploymentHistoryCount: deploymentHistory.length,
    recentDeployments,
    deployment: latestDeployment ? {
      id: latestDeployment.id || null,
      createdOn: latestDeployment.created_on || null,
      versionId: latestVersion?.version_id || null,
      trafficPercentage: latestVersion?.percentage ?? null,
    } : null,
    subdomainEnabled: subdomain?.enabled === true,
    previewUrlsEnabled: subdomain?.previews_enabled === true,
    previewUrlsExplicit: typeof subdomain?.previews_enabled === 'boolean',
    legacyFallbackDisabled: legacyFallbackValue === 'true',
    legacyFallbackDisableExplicit: legacyFallbackValue === 'true' || legacyFallbackValue === 'false',
    tenantIdConfigured: Boolean(vars.get('RECRUITOS_TENANT_ID')),
    requiredSecretBindingStates: target.role === 'production'
      ? PRODUCTION_REQUIRED_SECRET_BINDINGS.map((name) => ({
        name,
        configured: bindings.get(name)?.type === 'secret_text',
      }))
      : [],
    healthRouteEnabled: vars.get('RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED') === 'true',
    routeFlags,
    enabledRouteFamilies: Object.entries(routeFlags).filter(([, flag]) => flag.enabled).map(([name]) => name),
    routeFamiliesWithoutExplicitValue: Object.entries(routeFlags).filter(([, flag]) => !flag.explicit).map(([name]) => name),
    supabaseHost,
    supabaseProjectRef,
    productionSupabaseReferenceHost,
    productionSupabaseReferenceProjectRef,
    syntheticSupabaseHost,
    previewTenantConfigured: Boolean(vars.get('RECRUITOS_PREVIEW_TENANT_ID')),
    productionTenantReferenceConfigured: Boolean(vars.get('RECRUITOS_TENANT_ID')),
    previewTenantDistinctFromProductionReference: Boolean(
      vars.get('RECRUITOS_PREVIEW_TENANT_ID')
      && vars.get('RECRUITOS_TENANT_ID')
      && vars.get('RECRUITOS_PREVIEW_TENANT_ID') !== vars.get('RECRUITOS_TENANT_ID'),
    ),
    tenantIdForComparison: target.role === 'production' ? vars.get('RECRUITOS_TENANT_ID') : null,
    productionTenantReferenceForComparison: target.role === 'stable-preview' ? vars.get('RECRUITOS_TENANT_ID') : null,
    productionBindingsPresent: target.role === 'stable-preview'
      ? PRODUCTION_ONLY_BINDINGS.filter((name) => bindings.has(name))
      : [],
    secretBindingTypeMismatches,
    bindingTypes: [...bindings.values()].map((binding) => ({ name: binding.name, type: binding.type })).sort((a, b) => a.name.localeCompare(b.name)),
    previewOriginAllowed: target.role === 'stable-preview'
      ? (vars.get('RECRUITOS_PREVIEW_ALLOWED_ORIGINS') || '').split(',').map((value) => value.trim()).includes('https://recruitos-platform-preview.recruitos-app.workers.dev')
      : null,
    productionTenantReferenceRequired: target.role === 'stable-preview'
      ? vars.get('RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE') === 'true'
      : null,
    previewSupabaseSecretIsSecret: target.role === 'stable-preview'
      ? bindings.get('RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY')?.type === 'secret_text'
      : null,
    previewSetupTokenIsSecret: target.role === 'stable-preview'
      ? bindings.get('RECRUITOS_PREVIEW_SETUP_TOKEN')?.type === 'secret_text'
      : null,
  };
}

async function cloudflareGet(fetchImpl, apiToken, path) {
  const response = await fetchImpl(`${API_ORIGIN}${path}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      Accept: 'application/json',
    },
  });
  if (!response?.ok) throw new Error(`Cloudflare GET failed (HTTP ${Number(response?.status) || 0}).`);
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Cloudflare GET returned invalid JSON.');
  }
  if (payload?.success !== true || payload?.result == null) {
    throw new Error('Cloudflare GET returned an unsuccessful or incomplete response.');
  }
  return payload.result;
}

async function fetchWorker(fetchImpl, apiToken, accountId, target) {
  const prefix = `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(target.name)}`;
  const [settings, subdomain, deployments] = await Promise.all([
    cloudflareGet(fetchImpl, apiToken, `${prefix}/settings`),
    cloudflareGet(fetchImpl, apiToken, `${prefix}/subdomain`),
    cloudflareGet(fetchImpl, apiToken, `${prefix}/deployments?per_page=20`),
  ]);
  return summarizeWorker(target, settings, subdomain, deployments);
}

export function evaluatePreviewSafety(preview, production) {
  const blockers = [];
  if (!preview?.available) return ['stable_preview_unavailable'];
  if (preview.deploymentEnvironment !== 'preview') blockers.push('stable_preview_deployment_environment_not_preview');
  if (!production?.available) blockers.push('production_worker_unavailable_for_comparison');
  if (!preview.subdomainEnabled) blockers.push('stable_preview_workers_dev_subdomain_disabled');
  if (!preview.previewUrlsExplicit) blockers.push('stable_preview_version_preview_setting_missing');
  if (preview.previewUrlsEnabled) blockers.push('stable_preview_version_preview_urls_enabled');
  if (!preview.healthRouteEnabled) blockers.push('stable_preview_health_route_disabled');
  if (!preview.legacyFallbackDisabled) blockers.push('stable_preview_legacy_fallback_not_disabled');
  for (const family of preview.enabledRouteFamilies) blockers.push(`stable_preview_tenant_route_enabled:${family}`);
  for (const family of preview.routeFamiliesWithoutExplicitValue) blockers.push(`stable_preview_route_flag_not_explicitly_false:${family}`);
  if (!production?.supabaseHost) blockers.push('production_supabase_origin_missing_or_invalid');
  if (!preview.supabaseHost) blockers.push('stable_preview_supabase_origin_missing_or_invalid');
  if (!preview.productionSupabaseReferenceHost) blockers.push('stable_preview_production_supabase_reference_missing_or_invalid');
  if (!production?.supabaseProjectRef) blockers.push('production_supabase_project_reference_unverifiable');
  if (!preview.supabaseProjectRef) blockers.push('stable_preview_supabase_project_reference_unverifiable');
  if (!preview.productionSupabaseReferenceProjectRef) blockers.push('stable_preview_production_supabase_project_reference_unverifiable');
  if (preview.productionSupabaseReferenceHost && production?.supabaseHost
    && preview.productionSupabaseReferenceHost !== production.supabaseHost) {
    blockers.push('stable_preview_production_supabase_reference_mismatch');
  }
  if (preview.supabaseHost && preview.productionSupabaseReferenceHost
    && preview.supabaseHost === preview.productionSupabaseReferenceHost) {
    blockers.push('stable_preview_database_isolation_reference_collision');
  }
  if (preview.supabaseProjectRef && preview.productionSupabaseReferenceProjectRef
    && preview.supabaseProjectRef === preview.productionSupabaseReferenceProjectRef) {
    blockers.push('stable_preview_database_isolation_project_reference_collision');
  }
  if (preview.supabaseHost && production?.supabaseHost && preview.supabaseHost === production.supabaseHost) {
    blockers.push('stable_preview_shares_production_supabase_project');
  }
  if (preview.supabaseProjectRef && production?.supabaseProjectRef
    && preview.supabaseProjectRef === production.supabaseProjectRef) {
    blockers.push('stable_preview_shares_production_supabase_project_reference');
  }
  if (preview.productionSupabaseReferenceProjectRef && production?.supabaseProjectRef
    && preview.productionSupabaseReferenceProjectRef !== production.supabaseProjectRef) {
    blockers.push('stable_preview_production_supabase_project_reference_mismatch');
  }
  if (!preview.previewTenantConfigured || !preview.productionTenantReferenceConfigured
    || !preview.previewTenantDistinctFromProductionReference) {
    blockers.push('stable_preview_tenant_reference_missing_or_not_distinct');
  }
  if (preview.productionTenantReferenceMatchesProduction !== true) {
    blockers.push('stable_preview_production_tenant_reference_mismatch');
  }
  if (preview.productionBindingsPresent?.length) {
    blockers.push(...preview.productionBindingsPresent.map((name) => `stable_preview_has_production_binding:${name}`));
  }
  if (preview.secretBindingTypeMismatches?.length) {
    blockers.push(...preview.secretBindingTypeMismatches.map((name) => `stable_preview_secret_binding_not_secret:${name}`));
  }
  if (!preview.previewSupabaseSecretIsSecret) blockers.push('stable_preview_supabase_service_key_not_secret_binding');
  if (!preview.previewSetupTokenIsSecret) blockers.push('stable_preview_setup_token_not_secret_binding');
  if (!preview.previewOriginAllowed) blockers.push('stable_preview_origin_not_allowlisted');
  if (!preview.productionTenantReferenceRequired) blockers.push('stable_preview_production_tenant_reference_not_required');
  return [...new Set(blockers)].sort();
}


export function evaluateProductionCutoverConfig(production, preservedWorkers = []) {
  const blockers = [];
  if (!production?.available) return ['production_worker_unavailable'];
  if (production.deploymentEnvironment !== 'production') blockers.push('production_deployment_environment_not_production');
  if (!production.supabaseHost || !production.supabaseProjectRef) {
    blockers.push('production_supabase_project_reference_unverifiable');
  }
  if (!production.tenantIdConfigured) blockers.push('production_tenant_id_missing');
  if (!production.legacyFallbackDisableExplicit) blockers.push('production_legacy_fallback_disable_flag_not_explicit');
  if (!production.legacyFallbackDisabled) blockers.push('production_legacy_api_fallback_not_disabled');
  if (!production.previewUrlsExplicit) blockers.push('production_version_preview_setting_missing');
  if (production.previewUrlsEnabled) blockers.push('production_version_preview_urls_enabled');
  for (const name of production.secretBindingTypeMismatches || []) {
    blockers.push(`production_secret_binding_not_secret:${name}`);
  }
  for (const binding of production.requiredSecretBindingStates || []) {
    if (!binding.configured) blockers.push(`production_required_secret_missing_or_not_secret:${binding.name}`);
  }

  for (const worker of preservedWorkers) {
    if (!worker.available) {
      blockers.push(`preserved_worker_unavailable:${worker.name}`);
      continue;
    }
    if (worker.subdomainEnabled) blockers.push(`preserved_worker_public_workers_dev_enabled:${worker.name}`);
    if (!worker.previewUrlsExplicit) blockers.push(`preserved_worker_version_preview_setting_missing:${worker.name}`);
    if (worker.previewUrlsEnabled) blockers.push(`preserved_worker_version_preview_urls_enabled:${worker.name}`);
    if (worker.syntheticSupabaseHost) blockers.push(`preserved_worker_synthetic_upstream:${worker.name}`);
    for (const name of worker.secretBindingTypeMismatches || []) {
      blockers.push(`preserved_worker_secret_binding_not_secret:${worker.name}:${name}`);
    }
    if (worker.enabledRouteFamilies?.length) {
      blockers.push(`preserved_worker_enabled_tenant_routes:${worker.name}`);
    }
  }
  return [...new Set(blockers)].sort();
}

export async function auditCloudflareWorkerConfig({ accountId, apiToken, fetchImpl = globalThis.fetch } = {}) {
  if (!String(accountId || '').trim()) throw new Error('CLOUDFLARE_ACCOUNT_ID is required.');
  if (!String(apiToken || '').trim()) throw new Error('CLOUDFLARE_API_TOKEN is required.');
  if (typeof fetchImpl !== 'function') throw new Error('Fetch implementation is unavailable.');

  const workers = await Promise.all(WORKER_TARGETS.map(async (target) => {
    try {
      return await fetchWorker(fetchImpl, apiToken, accountId, target);
    } catch (error) {
      if (target.required) throw new Error(`${target.name} audit failed: ${error.message}`);
      return { name: target.name, role: target.role, available: false, error: error.message };
    }
  }));

  const production = workers.find((worker) => worker.role === 'production');
  const preview = workers.find((worker) => worker.role === 'stable-preview');
  const preservedWorkers = workers.filter((worker) => worker.role.startsWith('preserved-'));
  if (preview) {
    preview.productionTenantReferenceMatchesProduction = Boolean(
      preview.productionTenantReferenceForComparison
      && production?.tenantIdForComparison
      && preview.productionTenantReferenceForComparison === production.tenantIdForComparison,
    );
    delete preview.productionTenantReferenceForComparison;
  }
  if (production) delete production.tenantIdForComparison;
  const blockers = evaluatePreviewSafety(preview, production);
  const productionCutoverConfigBlockers = evaluateProductionCutoverConfig(production, preservedWorkers);
  const warnings = [];
  if (production?.previewUrlsEnabled) warnings.push('production_worker_version_preview_urls_enabled');
  if (production && !production.legacyFallbackDisabled) warnings.push('production_legacy_api_fallback_not_disabled');
  if (preview?.recentDeployments?.some((deployment) => deployment.messageMentionsRouteEnablement)) {
    warnings.push('stable_preview_deployment_history_contains_route_enablement_annotation');
  }
  for (const worker of preservedWorkers) {
    if (!worker.available) {
      warnings.push(`preserved_worker_unavailable:${worker.name}`);
      continue;
    }
    if (worker.subdomainEnabled) {
      warnings.push(`preserved_worker_workers_dev_subdomain_enabled:${worker.name}`);
    }
    if (worker.previewUrlsEnabled) {
      warnings.push(`preserved_worker_version_preview_urls_enabled:${worker.name}`);
    }
    if (worker.syntheticSupabaseHost) {
      warnings.push(`preserved_worker_synthetic_upstream:${worker.name}`);
    }
    for (const bindingName of worker.secretBindingTypeMismatches || []) {
      warnings.push(`preserved_worker_secret_binding_not_secret:${worker.name}:${bindingName}`);
    }
    if (worker.syntheticSupabaseHost && worker.secretBindingTypeMismatches.length) {
      warnings.push(`preserved_worker_has_synthetic_upstream_and_plain_text_secret_named_bindings:${worker.name}`);
    }
    if (worker.enabledRouteFamilies.length) {
      warnings.push(`preserved_worker_has_enabled_route_families:${worker.name}`);
      if (worker.subdomainEnabled) {
        warnings.push(`preserved_worker_public_tenant_routes_enabled:${worker.name}`);
      }
    }
  }

  return {
    auditMode: 'read-only',
    observedAt: new Date().toISOString(),
    previewSafe: blockers.length === 0,
    blockers,
    productionCutoverConfigReady: productionCutoverConfigBlockers.length === 0,
    productionCutoverConfigBlockers,
    warnings,
    production,
    stablePreview: preview,
    preservedWorkers,
  };
}

async function main() {
  const report = await auditCloudflareWorkerConfig({
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
    apiToken: process.env.CLOUDFLARE_API_TOKEN,
  });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (process.argv.includes('--strict') && !report.previewSafe) process.exitCode = 1;
  if (process.argv.includes('--strict-production-config') && !report.productionCutoverConfigReady) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
