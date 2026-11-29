# RecruitOS Node / Cloudflare Worker route parity — Run 12

**Snapshot:** 2026-11-29 18:02 IST  
**Node source:** server/index.js on main SHA b714c7a6840ca05a1760b106e3437d2c2667beba.  
**Worker source:** PR #188 integration branch at code head 593f208d4d4f4ddf3bcaba1dece5a82e72bd45a8.

## Method/path coverage

| Measure | Count |
|---|---:|
| Node method/path combinations in the existing source inventory | 43 |
| Native Worker method/path registrations | 24 |
| Remaining Node combinations | 19 |
| Native registration coverage | 55.8% |

| Remaining Node API family | Missing method/path combinations |
|---|---:|
| Platform Admin | 9 |
| Backup/restore | 2 |
| Billing/Cashfree | 6 |
| AI models/generation | 2 |
| **Total** | **19** |

This is registration coverage, not end-to-end acceptance. A route is not considered cut over merely because it appears in a registry; auth, tenant isolation, data persistence, error semantics and frontend behavior still require isolated Preview verification.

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
