const PRODUCTION_WORKER_HOST = 'recruitos.recruitos-app.workers.dev';

export function isPreviewDeployment({ hostname, deploymentEnvironment } = {}) {
  const normalizedEnvironment = String(deploymentEnvironment || '').trim().toLowerCase();
  if (normalizedEnvironment) {
    // Only the explicit Production marker opts out of Preview isolation. Any
    // unknown non-empty marker is treated as Preview so a typo cannot silently
    // select Production credentials on a custom hostname.
    return normalizedEnvironment !== 'production';
  }

  // The exact known Production workers.dev hostname retains its legacy
  // classification. Every other hostname is treated as Preview when the
  // marker is absent, so a custom-domain Preview cannot silently select
  // Production credentials because its environment marker was omitted.
  const normalizedHostname = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  return normalizedHostname !== PRODUCTION_WORKER_HOST;
}
