# Cloudflare API Proxy Recovery

## Incident and root cause

The live RecruitOS frontend loaded from Cloudflare, but its API request returned the SPA HTML document instead of JSON, producing the browser error `Unexpected token '<'`.

Cloudflare account inspection showed the production Worker deployment was older than the Render API deployment. The Worker had no API proxy in its deployed version. There was also no Cloudflare Workers Builds configuration, repository trigger, or preview deployment for the Worker. Consequently, requests to `/api/auth/setup-status` fell through to the static SPA assets.

## Fix

- Route `/api` and `/api/*` through the Worker to the Render API.
- Keep frontend assets and SPA navigation on the Cloudflare assets binding.
- Convert non-JSON upstream responses into no-store JSON errors; an upstream 200 HTML response becomes 502 instead of breaking JSON parsing.
- Preserve upstream 429 and `Retry-After`.
- Return a no-store JSON 502 for network failures.
- Preview Workers require `RECRUITOS_PREVIEW_API_ORIGIN`; they never silently use the production API.
- Add regression tests for proxy forwarding, HTML responses, rate limits, network errors, static assets, and preview isolation.

## Deployment controls

- PR CI runs `npm test`, `npm run build`, and `npm run lint`.
- Production deployment is manual, restricted to the `production-readiness` branch, and uses the GitHub `production` environment.
- Configure GitHub environment secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
- The deploy workflow verifies the Render API health and setup-status endpoints with the production Worker Origin header before deploying, then checks the Worker health and setup-status endpoints.
- Do not deploy until CI passes and the production environment is configured/approved.

## Live status

This fix is not live until the release branch is reviewed/merged into `main` and the manual production workflow is run. The existing live Worker needs the updated source and built assets.
