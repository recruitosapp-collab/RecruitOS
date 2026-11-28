export function isApiRequestPath(pathname) {
  return normalizedPathCandidates(pathname).some((candidate) => (
    candidate === '/api' || candidate.startsWith('/api/')
  ));
}

const WORKER_ONLY_PUBLIC_API_ROOTS = ['/api/v1', '/api/integrations'];

export function normalizedPathCandidates(pathname) {
  let candidate = String(pathname || '');
  const candidates = [];

  // Normalize up to four encoding layers so encoded separators/prefixes cannot
  // evade the Worker-only reservation. This is deliberately bounded.
  for (let pass = 0; pass < 4; pass += 1) {
    const normalized = '/' + candidate
      .replace(/\\/g, '/')
      .split('/')
      .filter(Boolean)
      .join('/')
      .toLowerCase();
    candidates.push(normalized);

    try {
      const decoded = decodeURIComponent(candidate);
      if (decoded === candidate) break;
      candidate = decoded;
    } catch {
      break;
    }
  }

  return candidates;
}

export function isWorkerOnlyPublicApiPath(pathname) {
  return normalizedPathCandidates(pathname).some((candidate) => (
    WORKER_ONLY_PUBLIC_API_ROOTS.some((root) => (
      candidate === root || candidate.startsWith(root + '/')
    ))
  ));
}

/**
 * Public API v1 and integration-management paths are Worker-only. Reserve
 * them before the legacy proxy even when their native route group is disabled,
 * so these paths can never fall through to Node/Render.
 *
 * Other /api paths retain the explicit opt-in fallback guard while the wider
 * Worker migration remains incomplete.
 */
export function legacyApiFallbackDisabledResponse(request, env = {}) {
  const pathname = new URL(request.url).pathname;

  if (isWorkerOnlyPublicApiPath(pathname)) {
    return Response.json({
      error: 'This public API route is Worker-only and is not enabled on this deployment.',
      code: 'WORKER_PUBLIC_API_NOT_ENABLED',
    }, {
      status: 501,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  if (!isApiRequestPath(pathname) || env.RECRUITOS_DISABLE_LEGACY_API_FALLBACK !== 'true') return null;

  return Response.json({
    error: 'This API route is not available on the Worker yet.',
    code: 'WORKER_LEGACY_FALLBACK_DISABLED',
  }, {
    status: 501,
    headers: { 'Cache-Control': 'no-store' },
  });
}
