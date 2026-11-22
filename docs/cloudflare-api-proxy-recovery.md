# Cloudflare API Proxy Recovery

## Incident

The live RecruitOS frontend loaded from Cloudflare, but its API request returned the SPA HTML document instead of JSON. The browser then failed with an `Unexpected token '<'` JSON parse error.

Inspection of the connected Cloudflare account found that the live `recruitos` Worker deployment was older than the API deployment and did not have the API proxy route. There was no Workers Builds configuration, repository trigger, or preview deployment configured for the Worker.

## Fix

- The Worker now sends `/api` and `/api/*` requests to the Render API origin and leaves static assets/SPA routes on the Cloudflare assets binding.
- A non-JSON upstream response is converted to a no-store JSON gateway error (HTTP 502 for an upstream 200 HTML response) instead of returning HTML to the frontend.
- Upstream 429 responses preserve `Retry-After`.
- Network failures return a no-store JSON 502.
- Preview Workers cannot silently use the production API. They return 503 until `RECRUITOS_PREVIEW_API_ORIGIN` points to an isolated test API.
- Unit tests cover proxy forwarding, HTML response protection, rate limits, network errors, assets, and preview isolation.

## Release safeguards

- PR CI runs `npm test`, `npm run build`, and `npm run lint`.
- Production deploy is manual, restricted to the `main` branch, and uses the GitHub `production` environment.
- Required secrets: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
- Deployment workflow checks the Render API health endpoint before deployment and verifies the deployed Worker API health/setup-status endpoints after deployment.
- Do not merge or deploy until CI passes and the production environment approval/secrets are configured.

## Current limitation

These changes are in the API-proxy PR branch and are not live yet. The existing Cloudflare production Worker must be redeployed with the updated source and built static assets before the live site can recover.
