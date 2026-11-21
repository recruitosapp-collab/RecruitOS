const API_ORIGIN = 'https://recruitos-api.onrender.com';

export default {
  async fetch(request, env) {
    const incomingUrl = new URL(request.url);

    if (incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/')) {
      const upstreamUrl = new URL(incomingUrl.pathname + incomingUrl.search, API_ORIGIN);

      try {
        const upstreamRequest = new Request(upstreamUrl, request);
        const upstreamResponse = await fetch(upstreamRequest);
        if ([204, 205, 304].includes(upstreamResponse.status)) return upstreamResponse;
        const upstreamBody = await upstreamResponse.clone().text().catch(() => '');
        try { JSON.parse(upstreamBody); return upstreamResponse; } catch {}
        const retryAfter = upstreamResponse.headers.get('retry-after');
        const status = upstreamResponse.ok ? 502 : upstreamResponse.status;
        const error = upstreamResponse.status === 429
          ? `RecruitOS API is rate-limited. ${retryAfter ? `Retry in ${retryAfter} seconds.` : 'Please wait and retry.'}`
          : `RecruitOS API returned a non-JSON response (HTTP ${upstreamResponse.status}).`;
        return Response.json({ error }, {
          status,
          headers: {
            'Cache-Control': 'no-store',
            ...(retryAfter ? { 'Retry-After': retryAfter } : {}),
            ...(upstreamResponse.headers.get('x-request-id') ? { 'X-Request-Id': upstreamResponse.headers.get('x-request-id') } : {}),
          },
        });
      } catch {
        return Response.json(
          { error: 'RecruitOS API is temporarily unavailable.' },
          { status: 502, headers: { 'Cache-Control': 'no-store' } },
        );
      }
    }

    const assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status !== 404 || request.method !== 'GET' || incomingUrl.pathname.includes('.')) return assetResponse;
    return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
  },
};
