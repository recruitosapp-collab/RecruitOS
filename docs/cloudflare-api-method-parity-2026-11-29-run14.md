# RecruitOS Node / Cloudflare Worker route parity — Run 14

**Snapshot:** 2026-11-29 Run 14  
**Node source:** server/index.js on the integration branch; blob SHA 885d5dd34fe1cff049478f4972e070bdd52223ec. This differs from main's server/index.js blob 3c88910bdd8b1a3c3adacecf091836c0f36818ec.  
**Worker sources:** worker.js blob 17cafc14ee8e00a15afb88aa2e7361077d109a48; worker-api/routeConfig.js blob 1da197eb2bf3e74cbb4068761355dff544c895ff; wrangler.jsonc blob 333e381646b87de5620389827f0f03b328d84e51.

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

## Run 13 — spreadsheet formula safety

PR #274's three-file CSV export hardening was selectively ported to the current integration branch without merging or closing source PR #274. Integration commits:

- `f3c26bfc04be7cd01825f120e365d7b061938464` — serializer guard.
- `d5a8c203adecf474435eb64a109d5995be461a5c` — regression tests.
- `56e13b725fa7a9750f728089cc16f045d2e168aa` — documentation.

The serializer neutralizes formula-leading ASCII and full-width markers (=, +, -, @, ＝, ＋, －, ＠) after whitespace, BOM and control prefixes. Leading C0/DEL control characters are also prefixed with an apostrophe. Both headers and cells are covered. The canonical `record_json` cell retains the original business value for RecruitOS round-trip imports; XLSX continues to emit explicit OOXML inline strings.

Current blob SHAs: `worker-api/dataMigrationFormats.js` 93db80469c145e1bedd085a4975f35b1ad4dc508; `worker-api/dataMigrationFormats.test.js` 86ae154806c12d4ef8cd03ee4b0199a44e098285; `docs/data-migration-jobs.md` 9c72c675cd102d4e0ab7abd0dc9e136c78c2d3d8.

A Node 22.16.0 focused harness passed 13/13 formula-marker cases, 5/5 ordinary-value cases and 1/1 non-formula control-prefix case. The repository's actual full Node test suite, Vite build and oxlint remain pending because no complete local checkout is available.

## Run 13 source snapshot

- Integration PR #188 head: `56e13b725fa7a9750f728089cc16f045d2e168aa`.
- `server/index.js`: `885d5dd34fe1cff049478f4972e070bdd52223ec`.
- `worker.js`: `17cafc14ee8e00a15afb88aa2e7361077d109a48`.
- `worker-api/routeConfig.js`: `1da197eb2bf3e74cbb4068761355dff544c895ff`.
- `worker-api/legacyFallback.js`: `494fb9c9c0a6c989fae21fdbf9c560a419ae102`.
- `wrangler.jsonc`: `333e381646b87de5620389827f0f03b328d84e51`.

The 43 Node method/path combinations and 24/43 native Worker registration count are unchanged. This remains registration coverage, not authenticated end-to-end cutover acceptance.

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


## Run 14 — Public API list-query preflight (PR #275)

PR #275 was an exact 8-commit child of the prior #188 head `f329d6dfb4e06ec8086f68a4d8d8c4f29c9241c0`. Its five changed files were selectively ported as one-parent commit `c0153427df7bd61d0710bd545b30e453652a9e77`; source PR #275 remains open/Draft.

- List query parameters are parsed and validated before tenant-store construction/read.
- Unknown and repeated query parameters, invalid pagination, overlong filters and offsets above 500,000 are rejected before tenant data reads.
- Candidate/submission text search requires the explicit `candidates:pii:read` scope because normalized search indexes may contain identifying fields.
- OpenAPI and API docs now state the same PII-search contract and pagination boundary.
- Extracted Node 22.16.0 source harness: 4/4 focused cases passed (invalid/repeated parameters before store creation; PII scope gate; valid candidate/non-PII searches; 500,000 offset boundary). This is not the repository Node test runner.

Current Public API blobs: `worker-api/publicApiRoutes.js` 442cd704d5651a294731b9cb7476b5e7e7872efa; `worker-api/publicApiRoutes.test.js` 427ef0f982ae7388858fa62a3ee71c705c2241f0; `worker-api/publicApiContract.test.js` afa7a3bd7133b0e636b75b5da9eb1effb8e09b5a.

## Run 14 — Data Migration owner preflight grant correction

The base migration `20261128160000_recruitos_public_api_credentials.sql` revokes `EXECUTE` on `recruitos_assert_integration_owner(uuid,uuid)` from `service_role`. The granted Worker entry point is `recruitos_verify_integration_owner(uuid,uuid)` from `20261129160000_recruitos_integration_owner_membership_check.sql`, which returns a boolean and grants execute to `service_role`.

The prior Data Migration repository preflight incorrectly called the revoked assertion function directly. Integration commit `e9c0c07eae29758d6e49b65158354e59da1c5607` changes `assertOwner` to call the granted boolean verifier, maps `false` to HTTP 403 and preserves database outages as failures. Tests were added for true, false and 500 responses. PR #276 still carries the older call and must not overwrite this correction when its owner-guard/attachment work is selectively integrated.

The route count remains 43 Node combinations / 24 native Worker registrations; the new preflight changes behavior, not route registration.


**Current branch head clarification:** code head `e9c0c07eae29758d6e49b65158354e59da1c5607`; latest documentation-only commit `5439d3fe18f3277262ad6400d2aa3b8cd8c2dad5` is the branch head at 390 ahead / 0 behind.
