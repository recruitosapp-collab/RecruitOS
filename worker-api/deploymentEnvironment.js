const PRODUCTION_WORKER_HOST = 'recruitos.recruitos-app.workers.dev';
const WORKERS_DEV_SUFFIX = '.recruitos-app.workers.dev';

export function isPreviewDeployment({ hostname, deploymentEnvironment } = {}) {
  const normalizedEnvironment = String(deploymentEnvironment || '').trim().toLowerCase();
  if (normalizedEnvironment) {
    // Only the explicit Production marker opts out of Preview isolation. Any
    // unknown non-empty marker is treated as Preview so a typo cannot silently
    // select Production credentials on a custom hostname.
    return normalizedEnvironment !== 'production';
  }

  // Preserve automatic detection for ephemeral branch Preview Workers that do
  // not inherit the stable Preview Wrangler configuration.
  const normalizedHostname = String(hostname || '').trim().toLowerCase().replace(/\\.$/, '');
  return normalizedHostname.endsWith(WORKERS_DEV_SUFFIX)
    && normalizedHostname !== PRODUCTION_WORKER_HOST;
}
