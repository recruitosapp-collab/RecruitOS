export function isApiRequestPath(pathname) {
  return pathname === '/api' || pathname.startsWith('/api/');
}

function isWorkerOnlyPublicApiPath(pathname) {
  const raw = String(pathname || '').toLowerCase();
  const candidates = [raw];
  let decoded = raw;
  for (let pass = 0; pass < 2; pass += 1) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      candidates.push(next);
      decoded = next;
    } catch {
      break;
    }
  }
  return candidates.some((candidate) => {
    const normalized = '/' + candidate.replaceAll(String.fromCharCode(92), '/').split('/').filter(Boolean).join('/');
    return normalized.startsWith('/api/v1') || normalized.startsWith('/api/integrations');
  });
}

/**
 * Public API v1 and integration-management paths are Worker-only. Reserve
 * them before the legacy proxy even when the public-api route flag is off,
 * so a disabled native route can never fall through to Node/Render.
 *
 * Other /api paths retain the existing opt-in global fallback guard to
 * preserve the explicit rollback path while the broader Worker migration
 * is incomplete.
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
