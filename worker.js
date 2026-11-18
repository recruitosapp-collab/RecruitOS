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

    return env.ASSETS.fetch(request);
  },
};
