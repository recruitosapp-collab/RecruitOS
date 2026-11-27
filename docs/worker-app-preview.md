# RecruitOS full-application Cloudflare preview plan

This checked-in preview entrypoint/config is intended for a separate Worker script in the RecruitOS Cloudflare account. It imports the actual `worker.js` application entrypoint and all of its local Worker modules. It has not yet been deployed.

## Isolation

- Script: `recruitos-platform-app-preview-20261127`
- Main module: `worker-app-preview.js`
- Tenant bindings are synthetic, distinct UUID fixtures; they are not RecruitOS or Preview agency IDs.
- All native route flags are enabled only to exercise configuration gates.
- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`.
- No Supabase URL/key, Gemini key, Cashfree credentials, document encryption key or backup signing key is bound.
- No Supabase query, write, provider call or Render upstream is intended. Routes requiring unavailable dependencies must return 503; unsupported routes must return 501.
- No production Worker, route flags, domains or traffic are changed.

## Runtime smoke

The scheduled smoke invokes the actual application Worker's `fetch` handler with synthetic requests inside the Cloudflare runtime. It checks health, preview tenant selector rejection, unsupported route fallback blocking, and missing-binding gates for auth, workspace, team, settings, documents, backup, Platform Admin, AI and Cashfree.

This is a real Worker-runtime execution of the application entrypoint, but not a live external HTTPS request, Supabase staging E2E or proof of full route parity. The `/__runtime-smoke` POST endpoint is also available for a direct HTTP invocation when the execution client can reach workers.dev.

## Deployment

Not yet deployed. The currently deployed Cloudflare preview is the synthetic route-contract harness documented in `docs/worker-preview-smoke.md`; it is not this full application Worker. The full application preview can be deployed with `wrangler preview-app` using `wrangler.preview-app.jsonc`. Keep this config separate from production `wrangler.jsonc`. Never add production secrets or bind the production tenant to this preview.
