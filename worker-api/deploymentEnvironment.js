const PRODUCTION_WORKER_HOST = 'recruitos.recruitos-app.workers.dev';
const WORKERS_DEV_SUFFIX = '.recruitos-app.workers.dev';

export function isPreviewDeployment({ hostname, deploymentEnvironment } = {}) {
  // An explicit Preview marker protects custom domains as well as workers.dev.
  // Treat it as authoritative even if the hostname resembles Production: a
  // misconfigured Preview deployment must fail closed, not inherit Production.
  if (String(deploymentEnvironment || '').trim().toLowerCase() === 'preview') return true;

  // Preserve automatic detection for ephemeral branch Preview Workers that do
  // not inherit the stable Preview Wrangler configuration.
  const normalizedHostname = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  return normalizedHostname.endsWith(WORKERS_DEV_SUFFIX)
    && normalizedHostname !== PRODUCTION_WORKER_HOST;
}
