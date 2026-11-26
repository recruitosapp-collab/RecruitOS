# RecruitOS Cloudflare cutover checklist

## Worker-native route coverage

| API area | Worker implementation | Current rollout |
|---|---|---|
| Auth setup/login/session/logout | Durable Supabase sessions, atomic owner setup | Flag off |
| Workspace and documents | Tenant-scoped stores and encrypted private files | Flags off |
| Roles, users and audit | Atomic user/membership updates and role APIs | Flag off |
| Agency settings | Owner/finance-aware settings API | Flag off |
| Billing entitlements, subscription metadata and AI ledger read | Worker billing read routes | Flag off |
| Backup and restore | Existing recruitos-backup-v1 format, encrypted file rehydration, count-verified tenant ledger paging (max 10,000) and one bounded ledger import statement (max 10 MB) | Flag off; PR #21 + ledger-integrity follow-up |
| Platform admin | Workspace directory/details, controls, plan, trial, credits, audit | Flag off; PR #21 |
| AI text generation | Browser-local Ollama; Worker records successful usage via Supabase RPC | Code added in PR #21; usage flag off |
| Cashfree order/verification/webhook | Worker-native routes + atomic Supabase RPCs | Code/migrations added in PR #21; secrets and flag pending |

## Required before enabling native authentication

1. Merge and validate PR #20, then PR #21; GitHub Actions must actually execute tests/build/lint. A failed job with `runner_id=0`, no assigned runner, no steps and no logs is not a code test result.
2. Reconcile the current tenant's user directory before enabling native auth. If there are no existing legacy users to import, configure a one-time `RECRUITOS_SETUP_TOKEN` Worker secret and create the owner account through the setup screen using a new password.
3. The signed Worker-to-legacy session bridge is optional during a staged rollout only. If any legacy endpoint remains, deploy `server/workerProxyAuth.js` to Render and configure the same random 32+ byte `RECRUITOS_WORKER_PROXY_AUTH_SECRET` in Render and Cloudflare. Do not store it in source control.
4. If every API route is native and the fallback is disabled, do not enable the session bridge and do not configure its secret; Render is no longer in the request path.
5. Confirm the production tenant's `users` store is populated and matches the intended owner/team records. Current production audit shows only `roles` and `sessions`; no `users` store or workspace memberships exist. Do not fabricate an owner or copy credentials from an unverified source.
6. Confirm the document encryption key and Supabase service-role secret are configured in Cloudflare; keep secrets out of logs and source.
7. Configure Ollama `OLLAMA_ORIGINS` for the production app origin on each user's computer, then verify model discovery and a local generation from the browser.
8. Enable `RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED=true` only after the Worker session store is populated and the AI usage RPC test passes.
9. Run real browser/API tests for owner setup, login, logout, expired/revoked sessions, roles, users, workspace, settings, documents, backup/restore, billing entitlements, AI credit ledger, platform admin, AI generation and Cashfree payment/webhook.
10. Verify backup export and restore on a non-production tenant, then prove rollback.
11. Enable native route flags incrementally, one API group at a time. Monitor errors and audit events.
12. Switch production API routing to Worker-native only after parity and rollback tests pass. Set `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true` to make unimplemented API routes fail closed instead of reaching Render.
13. Keep Render available as rollback until the observation window completes; then remove the Render service after production Worker traffic is stable and all rollback tests pass.

## Current blockers

- GitHub Actions jobs are failing before runner assignment; tests have not executed.
- Backup ledger export/restore now has source-level pagination, overflow and single-request import safeguards with regression tests; GitHub CI and a non-production signed-in restore/rollback drill still need to execute before enabling the backup route.
- Production Cloudflare Worker is still on version 20 with only the ASSETS binding, no Supabase/Cashfree secrets, and no Cloudflare Builds configuration attached to the `recruitos` script. The new code is not deployed. No Worker-native routes can be enabled until a verified deploy path and the Supabase service-role key, document encryption key, one-time setup token (if a first owner must be created), Cashfree sandbox secrets and tenant settings are securely configured.
- The production tenant has no `users` store or memberships, so owner/user reconciliation cannot be completed without verified account details.
- The signed session bridge secret is not configured. It is only required if a staged rollout still proxies any authenticated route to Render; it is not required for the final all-native cutover.
- AI inference has been moved in code to the user's browser and local Ollama, preserving the local-only privacy model. The Worker usage route is gated and requires the Supabase service-role secret and verified durable sessions. Configure Ollama's exact `OLLAMA_ORIGINS` value as documented in `docs/local-ollama-browser.md`.
- Worker-native Cashfree checkout, verification and webhook routes plus atomic payment finalization RPCs are now implemented behind a feature flag. The production Worker has no Cashfree secrets configured, so sandbox checkout/webhook end-to-end testing and activation remain pending. See `docs/cloudflare-cashfree-rollout.md`.
- Render remains active and must not be deleted or suspended yet.

## Rollback

If the final cutover switch is active, first set `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false` and confirm the legacy Render API is healthy. Then set the affected Worker-native feature flag(s) to `false` so requests return to the configured legacy API origin. Keep Render and its data available until Cloudflare production traffic is stable and a tested rollback has been completed.
