# RecruitOS Cloudflare cutover checklist

## Worker-native route coverage

| API area | Worker implementation | Current rollout |
|---|---|---|
| Auth setup/login/session/logout | Durable Supabase sessions, atomic owner setup | Flag off |
| Workspace and documents | Tenant-scoped stores and encrypted private files | Flags off |
| Roles, users and audit | Atomic user/membership updates and role APIs | Flag off |
| Agency settings | Owner/finance-aware settings API | Flag off |
| Billing entitlements, subscription metadata and AI ledger read | Worker billing read routes | Flag off |
| Backup and restore | Tenant-bound recruitos-backup-v2 envelope, HMAC-SHA-256 integrity, encrypted file rehydration and bounded tenant-ledger import | Flag off; PR #21 + signed-envelope follow-up |
| Platform admin | Workspace directory/details, controls, plan, trial, credits, audit | Flag off; PR #21 |
| AI text generation | Browser-local Ollama; Worker records successful usage via Supabase RPC | Code added in PR #21; usage flag off |
| Cashfree order/verification/webhook | Worker-native routes + atomic Supabase RPCs | Code/migrations added in PR #21; secrets and flag pending |

## Worker routing contract

The current `worker.js` has no legacy API origin and no `fetch()` proxy to Render. Native feature flags gate only the Worker handlers. If a request is not handled by an enabled native route, it ends in a fail-closed `501 CLOUDFLARE_ROUTE_NOT_IMPLEMENTED` response. The deprecated `RECRUITOS_DISABLE_LEGACY_API_FALLBACK` variable does not control routing; Preview diagnostics report the fixed no-fallback state.

Preview tenant isolation is also enforced: both `RECRUITOS_PREVIEW_TENANT_ID` and `RECRUITOS_TENANT_ID` must be valid UUIDs and must differ (case-insensitive comparison). Missing, invalid, or colliding values make Preview diagnostics report `tenantConfigured: false` with a specific `tenantSource`; tenant-backed Preview API requests return `503 PREVIEW_TENANT_NOT_ISOLATED` before any Supabase call. See `docs/worker-preview-tenant-isolation.md` for safe manual validation.

Enabled Worker-native route groups now share a configuration preflight. When a route flag is enabled but its Supabase URL, service-role key, request runtime tenant UUID, document encryption key, or Cashfree credentials are missing/invalid, the Worker returns HTTP 503 before constructing the handler or reaching upstream/asset fallback. Disabled routes remain 501. See `docs/worker-route-config-validation.md`; this is configuration validation, not proof of live staging connectivity or RLS.

The checked-in Wrangler Preview configuration is intentionally **not a database-backed staging environment**: `previews.vars.SUPABASE_URL` is empty and every tenant-backed route flag is `false`. The Preview tenant UUID remains separate; `RECRUITOS_TENANT_ID` is only the production comparison reference used by the guard. Preview health/config diagnostics can be checked, but no tenant data route should be enabled until a separate disposable Supabase project and Preview-only service-role secret are provisioned and the RLS/session/cross-tenant postflight passes.

## Request-scoped tenant selection

The Worker can resolve an opt-in `X-RecruitOS-Tenant-ID` selector once per
request and pass the normalized UUID to every tenant-backed repository used by
that request. The header is an untrusted selector, not authorization: the
durable session lookup and active-user lookup must both succeed inside the
selected tenant. With no header, the configured production tenant remains the
backwards-compatible default.

`RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED` is explicitly `false` in both
checked-in Wrangler environments. Preview always rejects selector overrides.
One-time owner setup, Platform Admin authentication and Cashfree webhooks reject
the header: owner setup uses a shared one-time credential, Platform Admin stays
pinned to its configured administrator tenant, and payment webhooks must resolve
the owner from a verified payment reference. Browser tenant switching, disposable two-tenant Supabase
verification, cross-tenant session replay tests and RLS checks are required
before enabling the flag. See
`docs/worker-request-tenant-selection.md`.

## Required before enabling native authentication

1. Merge and validate PR #20, then PR #21; GitHub Actions must actually execute tests/build/lint. A failed job with `runner_id=0`, no assigned runner, no steps and no logs is not a code test result.
2. Reconcile the current tenant's user directory before enabling native auth. If there are no existing legacy users to import, configure a one-time `RECRUITOS_SETUP_TOKEN` Worker secret and create the owner account through the setup screen using a new password.
3. The Worker-to-legacy session bridge is **not active or wired** in this revision: `worker.js` does not call the signing helper, and the bridge proxy tests are skipped. Do not deploy/configure `RECRUITOS_WORKER_PROXY_AUTH_SECRET` on the assumption that a bridge exists.
4. This Worker has no legacy API fallback at all. Enabled native handlers serve their routes; an unimplemented or flag-disabled API route returns `501 CLOUDFLARE_ROUTE_NOT_IMPLEMENTED`. Do not interpret a disabled feature flag as routing back to Render.
5. Confirm the production tenant's `users` store is populated and matches the intended owner/team records. Current production audit shows only `roles` and `sessions`; no `users` store or workspace memberships exist. Do not fabricate an owner or copy credentials from an unverified source.
6. Confirm the document encryption key, separate 32-byte base64 `RECRUITOS_BACKUP_SIGNING_KEY`, and Supabase service-role secret are configured as Cloudflare secrets; keep secrets out of logs and source. Changing the signing key invalidates older backups, so export and verify fresh backups before rotation.
7. Configure Ollama `OLLAMA_ORIGINS` for the production app origin on each user's computer, then verify model discovery and a local generation from the browser.
8. Enable `RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED=true` only after the Worker session store is populated and the AI usage RPC test passes.
9. Run real browser/API tests for owner setup, login, logout, expired/revoked sessions, roles, users, workspace, settings, documents, backup/restore, billing entitlements, AI credit ledger, platform admin, AI generation and Cashfree payment/webhook.
10. Verify backup export and restore on a non-production tenant, then prove rollback.
11. Enable native route flags incrementally, one API group at a time. Monitor errors and audit events.
12. Switch production API routing to Worker-native only after parity and rollback tests pass. The router already fails closed for unimplemented routes with `501`; `RECRUITOS_DISABLE_LEGACY_API_FALLBACK` is not a routing control and must not be used as a cutover switch.
13. Keep Render running and healthy during the observation window, but note that this Worker cannot switch back to it by environment flag. A rollback requires restoring a previously validated Cloudflare Worker version or the prior edge routing configuration. Only decommission Render after Worker-native parity, production observation and that rollback procedure have been tested.

## Current blockers

- GitHub Actions jobs are failing before runner assignment; tests have not executed.
- Production Cloudflare Worker is still on version 20 with only the ASSETS binding, no Supabase/Cashfree/backup-signing secrets, and no Cloudflare Builds configuration attached to the `recruitos` script. The new code is not deployed. No Worker-native routes can be enabled until a verified deploy path and the Supabase service-role key, document encryption key, backup signing key, one-time setup token (if a first owner must be created), Cashfree sandbox secrets and tenant settings are securely configured.
- The production tenant has no `users` store or memberships, so owner/user reconciliation cannot be completed without verified account details.
- Worker backup restore now requires a tenant-bound HMAC-signed v2 envelope and rejects cross-tenant/tampered or unbound v1 backups before workspace/file writes; a disposable signed-in restore and rollback drill remains pending.
- The session bridge is not wired into this Worker, so no bridge secret is required or consumed. Unsupported API paths return 501 instead of being proxied to Render.
- AI inference has been moved in code to the user's browser and local Ollama, preserving the local-only privacy model. The Worker usage route is gated and requires the Supabase service-role secret and verified durable sessions. Configure Ollama's exact `OLLAMA_ORIGINS` value as documented in `docs/local-ollama-browser.md`.
- Worker-native Cashfree checkout, verification and webhook routes plus atomic payment finalization RPCs are now implemented behind a feature flag. The production Worker has no Cashfree secrets configured, so sandbox checkout/webhook end-to-end testing and activation remain pending. See `docs/cloudflare-cashfree-rollout.md`.
- Render remains active and must not be deleted or suspended yet.

## Rollback

This Worker revision has no Render proxy fallback. Setting `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false` does not restore one; the router does not use that variable. Turning a native route flag off makes that route return `501 CLOUDFLARE_ROUTE_NOT_IMPLEMENTED`.

Before any production cutover, rehearse rollback in non-production by restoring a previously validated Cloudflare Worker version (or the previous edge routing configuration) and confirming the old route is healthy. Keep Render and its data available during the observation window. Do not treat feature-flag disablement as a legacy rollback.
