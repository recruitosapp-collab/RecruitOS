export function isApiRequestPath(pathname) {
  return pathname === '/api' || pathname.startsWith('/api/');
}

/**
 * Return a no-upstream response when an environment explicitly disables the
 * legacy API proxy. A null result means the request is not an API request or
 * the environment has not opted into the cutover guard.
 */
export function legacyApiFallbackDisabledResponse(request, env = {}) {
  const pathname = new URL(request.url).pathname;
  if (!isApiRequestPath(pathname) || env.RECRUITOS_DISABLE_LEGACY_API_FALLBACK !== 'true') return null;
  return Response.json({
    error: 'This API route is not available on the Worker yet.',
    code: 'WORKER_LEGACY_FALLBACK_DISABLED',
  }, {
    status: 501,
    headers: { 'Cache-Control': 'no-store' },
  });
}
