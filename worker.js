const API_ORIGIN = 'https://recruitos-api.onrender.com';

export default {
  async fetch(request, env) {
    const incomingUrl = new URL(request.url);

    if (incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/')) {
      const upstreamUrl = new URL(incomingUrl.pathname + incomingUrl.search, API_ORIGIN);

      try {
        const upstreamRequest = new Request(upstreamUrl, request);
        return await fetch(upstreamRequest);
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
