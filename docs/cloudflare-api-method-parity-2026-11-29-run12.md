# RecruitOS Node / Cloudflare Worker route parity — Run 12

**Snapshot:** 2026-11-29 18:02 IST  
**Node source:** server/index.js on the integration branch; blob SHA 885d5dd34fe1cff049478f4972e070bdd52223ec. This differs from main's server/index.js blob 3c88910bdd8b1a3c3adacecf091836c0f36818ec.  
**Worker sources:** worker.js blob 17cafc14ee8e00a15afb88aa2e7361077d109a48; worker-api/routeConfig.js blob 3d6090a3287294fd8b05cec26c25a525ccf5a796; wrangler.jsonc blob 333e381646b87de5620389827f0f03b328d84e51.

## Method/path coverage

The current integration branch server/index.js has exactly 43 explicit request.method route checks. The native Worker route registry has 24 matching method/path registrations (55.8%); 19 Node combinations remain missing.

| # | Node method | Node path/template | Current Worker status |
|---:|---|---|---|
| 1 | GET | /api/health | Native health group; flag/bindings gated |
| 2 | GET | /api/auth/setup-status | Native auth-session group; flag gated |
| 3 | GET | /api/audit | Native team group; flag gated |
| 4 | POST | /api/auth/setup | Native auth-session group; flag/bindings gated |
| 5 | POST | /api/auth/login | Native auth-session group; flag gated |
| 6 | GET | /api/auth/session | Native auth-session group; flag gated |
| 7 | GET | /api/platform-admin/status | Missing — legacy Node fallback |
| 8 | GET | /api/platform-admin/workspaces | Missing — legacy Node fallback |
| 9 | GET | /api/platform-admin/workspaces/{tenantId}/controls | Missing — legacy Node fallback |
| 10 | PATCH | /api/platform-admin/workspaces/{tenantId}/controls | Missing — legacy Node fallback |
| 11 | PATCH | /api/platform-admin/workspaces/{tenantId}/plan | Missing — legacy Node fallback |
| 12 | PATCH | /api/platform-admin/workspaces/{tenantId}/trial | Missing — legacy Node fallback |
| 13 | POST | /api/platform-admin/workspaces/{tenantId}/credits | Missing — legacy Node fallback |
| 14 | GET | /api/platform-admin/workspaces/{tenantId}/audit | Missing — legacy Node fallback |
| 15 | GET | /api/platform-admin/workspaces/{tenantId}/details | Missing — legacy Node fallback |
| 16 | GET | /api/roles | Native team group; flag gated |
| 17 | POST | /api/roles | Native team group; flag gated |
| 18 | PATCH | /api/roles/{id} | Native team group; flag gated |
| 19 | DELETE | /api/roles/{id} | Native team group; flag gated |
| 20 | GET | /api/users | Native team group; flag gated |
| 21 | POST | /api/users | Native team group; flag gated |
| 22 | PATCH | /api/users/{id} | Native team group; flag gated |
| 23 | DELETE | /api/users/{id} | Native team group; flag gated |
| 24 | GET | /api/backup | Missing — legacy Node fallback |
| 25 | POST | /api/backup/restore | Missing — legacy Node fallback |
| 26 | POST | /api/billing/cashfree/webhook | Missing — guarded sandbox-only Node fallback |
| 27 | GET | /api/billing/subscription | Missing — legacy Node fallback |
| 28 | POST | /api/billing/subscription | Missing — legacy Node fallback |
| 29 | GET | /api/billing/ai-ledger | Missing — legacy Node fallback |
| 30 | POST | /api/billing/ai-ledger | Missing — legacy Node fallback |
| 31 | GET | /api/billing/entitlements | Missing — legacy Node fallback |
| 32 | GET | /api/settings | Native settings group; flag gated |
| 33 | PUT | /api/settings | Native settings group; flag gated |
| 34 | GET | /api/ai/models | Missing — Node uses local Ollama; Worker Gemini is a separate API |
| 35 | POST | /api/ai/generate | Missing — Node uses local Ollama; Worker Gemini is a separate API |
| 36 | GET | /api/workspace | Native workspace group; flag gated |
| 37 | PUT | /api/workspace | Native workspace group; flag gated |
| 38 | GET | /api/documents | Native documents group; flag/bindings gated |
| 39 | PUT | /api/documents | Native documents group; flag/bindings gated |
| 40 | POST | /api/documents | Native documents group; flag/bindings gated |
| 41 | PATCH | /api/documents/{id}/retention | Native documents group; flag/bindings gated |
| 42 | DELETE | /api/documents/{id} | Native documents group; flag/bindings gated |
| 43 | POST | /api/auth/logout | Native auth-session group; flag gated |

## Summary by family

| Node family | Node combinations | Native Worker | Missing |
|---|---:|---:|---:|
| Health | 1 | 1 | 0 |
| Auth/session | 5 | 5 | 0 |
| Audit | 1 | 1 | 0 |
| Platform Admin | 9 | 0 | 9 |
| Roles | 4 | 4 | 0 |
| Users | 4 | 4 | 0 |
| Backup/restore | 2 | 0 | 2 |
| Billing/Cashfree | 6 | 0 | 6 |
| Settings | 2 | 2 | 0 |
| AI models/generation | 2 | 0 | 2 |
| Workspace | 2 | 2 | 0 |
| Documents/private files | 5 | 5 | 0 |
| **Total** | **43** | **24** | **19** |

This is registration coverage, not end-to-end acceptance. A route is not considered cut over merely because it appears in a registry; authentication, tenant isolation, persistence, error semantics, file compensation and frontend behavior still require isolated Preview verification.

## Current PR #188 Worker structure

- One worker.js dispatcher.
- One canonical worker-api/routeConfig.js registry.
- Eight route families: health, auth/session, documents/private files, workspace, team, settings, Data Migration and Public API.
- One generic legacy upstream fetch remains behind the fallback guard.
- No duplicate Data Migration path matcher was found.
- Data Migration is registered before the broader Public API /api/integrations family.
- Disabled Data Migration and Public API paths are reserved according to their route-family fallback contract.

## Run 12 Public API validation addition

PR #271's four-file patch was selectively ported as commit 593f208d4d4f4ddf3bcaba1dece5a82e72bd45a8. It does not add a route family or change the 24/43 count.

For Public API detail GETs:

- Any query parameter is rejected with HTTP 400 INVALID_QUERY.
- The path identifier is decoded once.
- IDs over 256 characters, encoded slash/backslash and control characters are rejected with HTTP 400 INVALID_ID.
- Validation occurs before tenant-store reads; regression tests assert zero reads for invalid detail queries/IDs.

## Legacy Render fallback

The source default remains https://recruitos-api.onrender.com. RECRUITOS_API_ORIGIN can override the origin, but it is not declared in the checked-in wrangler.jsonc. The Worker validates HTTPS and an exact allowed hostname before the single generic upstream fetch.

Public API v1 and integration-management paths are reserved as Worker-only by legacyFallback.js. Other /api paths continue through the explicit fallback guard until route parity is accepted.

## Cutover blockers

1. Implement and validate the remaining Platform Admin, backup, billing/Cashfree and AI method/path combinations.
2. Complete generic document CRUD atomicity, private-file compensation and authenticated upload/download tests.
3. Run full Node tests, Vite production build and oxlint.
4. Replay all relevant migrations in a disposable PostgreSQL database; verify rollback, RLS, grants, concurrency and idempotency.
5. Prove authenticated two-tenant Preview behavior for auth/password compatibility, CRUD, billing, documents, imports/exports and webhooks.
6. Prove frontend E2E against the same isolated Preview runtime.
7. Verify rollback to the active Render standby before any fallback disablement.

No production route flags or fallback bindings were changed in Run 12.
