const PRODUCTION_WORKER_HOST = 'recruitos.recruitos-app.workers.dev';

export function isPreviewDeployment({ hostname, deploymentEnvironment } = {}) {
  const normalizedHostname = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  const normalizedEnvironment = String(deploymentEnvironment || '').trim().toLowerCase();

  // A Production marker is trusted only on the exact known Production host.
  // A marker inherited by a branch Preview or custom hostname must never
  // override hostname isolation and select Production credentials.
  if (normalizedHostname !== PRODUCTION_WORKER_HOST) return true;

  // Preserve the exact Production workers.dev fallback when the marker is
  // absent. Any explicit non-Production or unknown marker fails closed.
  return normalizedEnvironment !== '' && normalizedEnvironment !== 'production';
}
