const PRODUCTION_HOST = 'recruitos.recruitos-app.workers.dev';
const PRODUCTION_API_ORIGIN = 'https://recruitos-api.onrender.com';

let cloudflareApiModulePromise;

function hasCloudflareApiConfiguration(env) {
  return env.RECRUITOS_CLOUDFLARE_API === 'true';
}

async function dispatchToCloudflareApi(request, env) {
  const requiredBindings = [
    'SUPABASE_URL',
    'SUPABASE_SECRET_KEY',
    'RECRUITOS_PLATFORM_ADMIN_TENANT_ID',
    'RECRUITOS_DOCUMENT_ENCRYPTION_KEY',
  ];
  const missingBindings = requiredBindings.filter((name) => typeof env[name] !== 'string' || !env[name].trim());
  if (missingBindings.length) {
    return Response.json(
      { error: 'RecruitOS Cloudflare API is not configured with all required secure persistence bindings.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    if (!globalThis.process?.env) {
      return Response.json({ error: 'Cloudflare Node.js compatibility is not enabled for the RecruitOS API runtime.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }

    // Bindings are copied before importing the API module because its existing
    // configuration modules read process.env during module initialization.
    for (const [key, value] of Object.entries(env)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        process.env[key] = String(value);
      }
    }
    process.env.NODE_ENV = 'production';
    process.env.RECRUITOS_CLOUDFLARE = 'true';

    cloudflareApiModulePromise ||= import('./server/index.js');
    const api = await cloudflareApiModulePromise;
    return await api.handleCloudflareRequest(request);
  } catch (error) {
    console.error('RecruitOS Cloudflare API initialization failed:', error);
    return Response.json(
      { error: 'RecruitOS Cloudflare API is not ready. Check its runtime bindings and Supabase configuration.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

async function dispatchToRender(request, apiOrigin) {
  const upstreamUrl = new URL(new URL(request.url).pathname + new URL(request.url).search, apiOrigin);
  try {
    const upstreamRequest = new Request(upstreamUrl, request);
    let upstreamResponse;
    const retryableRead = ['GET', 'HEAD'].includes(request.method);
    const maxAttempts = retryableRead ? 3 : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      upstreamResponse = await fetch(upstreamRequest.clone());
      if (![429, 502, 503, 504].includes(upstreamResponse.status) || attempt === maxAttempts - 1) break;
      const retryAfter = Number(upstreamResponse.headers.get('retry-after'));
      const delayMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1000, 5000)
        : 500 * (2 ** attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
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

export default {
  async fetch(request, env) {
    const incomingUrl = new URL(request.url);
    const isApiRequest = incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/');

    if (isApiRequest) {
      if (hasCloudflareApiConfiguration(env)) return dispatchToCloudflareApi(request, env);

      const isPreviewHost = incomingUrl.hostname.endsWith('.recruitos-app.workers.dev') && incomingUrl.hostname !== PRODUCTION_HOST;
      const configuredApiOrigin = isPreviewHost
        ? env.RECRUITOS_PREVIEW_API_ORIGIN
        : (env.RECRUITOS_API_ORIGIN || PRODUCTION_API_ORIGIN);

      if (!configuredApiOrigin) {
        return Response.json({
          error: 'This RecruitOS preview is not connected to an isolated test API yet. Production API access is intentionally blocked.',
        }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
      }
      return dispatchToRender(request, configuredApiOrigin);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status !== 404 || request.method !== 'GET' || incomingUrl.pathname.includes('.')) return assetResponse;
    return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
  },
};
