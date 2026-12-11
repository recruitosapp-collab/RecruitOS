# RecruitOS Node-to-Worker route parity — Run 11 (2026-11-29)

Source of truth: `server/index.js` on `main`, blob `3c88910bdd8b1a3c3adacecf091836c0f36818ec`. The inventory counts exact HTTP method + route-template combinations, not route families.

## Coverage

- Node routes: 43 method/path combinations.
- Native Worker registrations in the current #188 branch: 24/43 (55.8%).
- Remaining Node parity gaps: 19.
- Worker-only Public API v1 and Data Migration endpoints are intentionally excluded from the 43 Node routes.
- Current Worker architecture: one `worker.js` dispatcher, one `worker-api/routeConfig.js` registry, eight route groups; one generic legacy Render upstream fetch remains behind the fallback guard.

## Node route inventory

| # | Node method | Node route | Current Worker status |
|---:|---|---|---|
| 1 | GET | `/api/health` | Native: health |
| 2 | POST | `/api/auth/setup` | Native: auth-session |
| 3 | POST | `/api/auth/login` | Native: auth-session |
| 4 | GET | `/api/auth/setup-status` | Native: auth-session |
| 5 | GET | `/api/auth/session` | Native: auth-session |
| 6 | POST | `/api/auth/logout` | Native: auth-session |
| 7 | GET | `/api/audit` | Native: team |
| 8 | GET | `/api/platform-admin/status` | Gap: Platform Admin |
| 9 | GET | `/api/platform-admin/workspaces` | Gap: Platform Admin |
| 10 | GET | `/api/platform-admin/workspaces/{id}/controls` | Gap: Platform Admin |
| 11 | PATCH | `/api/platform-admin/workspaces/{id}/controls` | Gap: Platform Admin |
| 12 | PATCH | `/api/platform-admin/workspaces/{id}/plan` | Gap: Platform Admin |
| 13 | PATCH | `/api/platform-admin/workspaces/{id}/trial` | Gap: Platform Admin |
| 14 | POST | `/api/platform-admin/workspaces/{id}/credits` | Gap: Platform Admin |
| 15 | GET | `/api/platform-admin/workspaces/{id}/audit` | Gap: Platform Admin |
| 16 | GET | `/api/platform-admin/workspaces/{id}/details` | Gap: Platform Admin |
| 17 | GET | `/api/roles` | Native: team |
| 18 | POST | `/api/roles` | Native: team |
| 19 | PATCH | `/api/roles/{id}` | Native: team |
| 20 | DELETE | `/api/roles/{id}` | Native: team |
| 21 | GET | `/api/users` | Native: team |
| 22 | POST | `/api/users` | Native: team |
| 23 | PATCH | `/api/users/{id}` | Native: team |
| 24 | DELETE | `/api/users/{id}` | Native: team |
| 25 | GET | `/api/backup` | Gap: backup/restore |
| 26 | POST | `/api/backup/restore` | Gap: backup/restore |
| 27 | POST | `/api/billing/cashfree/webhook` | Gap: billing/Cashfree |
| 28 | GET | `/api/billing/subscription` | Gap: billing |
| 29 | POST | `/api/billing/subscription` | Gap: billing |
| 30 | GET | `/api/billing/ai-ledger` | Gap: billing |
| 31 | POST | `/api/billing/ai-ledger` | Gap: billing |
| 32 | GET | `/api/billing/entitlements` | Gap: billing |
| 33 | GET | `/api/settings` | Native: settings |
| 34 | PUT | `/api/settings` | Native: settings |
| 35 | GET | `/api/ai/models` | Gap: AI |
| 36 | POST | `/api/ai/generate` | Gap: AI |
| 37 | GET | `/api/workspace` | Native: workspace |
| 38 | PUT | `/api/workspace` | Native: workspace |
| 39 | GET | `/api/documents` | Native: documents |
| 40 | PUT | `/api/documents` | Native: documents |
| 41 | POST | `/api/documents` | Native: documents |
| 42 | PATCH | `/api/documents/{id}/retention` | Native: documents |
| 43 | DELETE | `/api/documents/{id}` | Native: documents |

## Gap totals

| Family | Missing Node method/path combinations |
|---|---:|
| Platform Admin | 9 |
| Backup/restore | 2 |
| Billing/Cashfree | 6 |
| AI models/generation | 2 |
| **Total** | **19** |

## Dispatch and fallback notes

- The canonical Worker registry contains the health, auth-session, documents, workspace, team, settings, Data Migration and Public API groups.
- Data Migration is registered before the broad Public API `/api/integrations` family.
- Public API and Data Migration are Worker-only route families and remain default-off.
- The Public API list handler now rejects repeated `page`, `per_page`, `q`, `status`, `client_id` and `requirement_id` parameters with HTTP 400 / `INVALID_QUERY`; unknown parameters and existing bounds remain enforced.
- The Cashfree route work in PR #270 preserves the Node-parity webhook path through the guarded, sandbox-only Render fallback while checkout/top-up paths remain Worker-reserved. That PR is not yet integrated.
- No claim is made that a registered native route has passed authenticated production or staging E2E.
