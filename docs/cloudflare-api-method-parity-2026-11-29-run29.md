# RecruitOS Node-to-Cloudflare Worker route parity — Run 29

Repository: `recruitosapp-collab/RecruitOS` only. Source snapshot is the PR #188 integration tree immediately before Run 29 audit documents (`24bf676a47a70d2b2316b48137842758173dad0e`).

## Source identity
| File | Blob SHA |
|---|---|
| `server/index.js` | `885d5dd34fe1cff049478f4972e070bdd52223ec` |
| `worker.js` | `17cafc14ee8e00a15afb88aa2e7361077d109a48` |
| `worker-api/routeConfig.js` | `3d6090a3287294fd8b05cec26c25a525ccf5a796` |
| `worker-api/legacyFallback.js` | `494fbf9c9c0a6c989fae21fdbf9c560a419ae102` |
| `wrangler.jsonc` | `333e381646b87de5620389827f0f03b328d84e51` |

## Summary
- Node `server/index.js` method/path combinations: **43**.
- Native Worker registrations for those same Node routes: **24/43 (55.8%)**.
- Remaining Node method/path gaps: **19**.
- Canonical route registry: one `worker-api/routeConfig.js`.
- Dispatcher: one `worker.js`; health is handled in its explicit health branch, the other seven groups have one switch case.
- Current route groups: `health`, `auth-session`, `documents`, `workspace`, `team`, `settings`, `data-migration`, `public-api`.
- No AI-generation or Cashfree route group is present in current PR #188. Those changes remain in separate dependency PRs #265 and #267.

## Exact Node method/path inventory
| # | Method | Route template | Node source line | Worker status |
|---:|---|---|---:|---|
| 1 | GET | `/api/health` | 545 | Native — health |
| 2 | GET | `/api/auth/setup-status` | 546 | Native — auth-session |
| 3 | POST | `/api/auth/setup` | 556 | Native — auth-session |
| 4 | POST | `/api/auth/login` | 593 | Native — auth-session |
| 5 | GET | `/api/auth/session` | 615 | Native — auth-session |
| 6 | POST | `/api/auth/logout` | 1336 | Native — auth-session |
| 7 | GET | `/api/audit` | 547 | Native — team |
| 8 | GET | `/api/platform-admin/status` | 625 | Gap — Platform Admin |
| 9 | GET | `/api/platform-admin/workspaces` | 630 | Gap — Platform Admin |
| 10 | GET | `/api/platform-admin/workspaces/:id/controls` | 636 | Gap — Platform Admin |
| 11 | PATCH | `/api/platform-admin/workspaces/:id/controls` | 641 | Gap — Platform Admin |
| 12 | PATCH | `/api/platform-admin/workspaces/:id/plan` | 648 | Gap — Platform Admin |
| 13 | PATCH | `/api/platform-admin/workspaces/:id/trial` | 655 | Gap — Platform Admin |
| 14 | POST | `/api/platform-admin/workspaces/:id/credits` | 662 | Gap — Platform Admin |
| 15 | GET | `/api/platform-admin/workspaces/:id/audit` | 669 | Gap — Platform Admin |
| 16 | GET | `/api/platform-admin/workspaces/:id/details` | 674 | Gap — Platform Admin |
| 17 | GET | `/api/roles` | 687 | Native — team |
| 18 | POST | `/api/roles` | 688 | Native — team |
| 19 | PATCH | `/api/roles/:id` | 700 | Native — team |
| 20 | DELETE | `/api/roles/:id` | 723 | Native — team |
| 21 | GET | `/api/users` | 740 | Native — team |
| 22 | POST | `/api/users` | 743 | Native — team |
| 23 | PATCH | `/api/users/:id` | 771 | Native — team |
| 24 | DELETE | `/api/users/:id` | 809 | Native — team |
| 25 | GET | `/api/backup` | 829 | Gap — backup/restore |
| 26 | POST | `/api/backup/restore` | 833 | Gap — backup/restore |
| 27 | POST | `/api/billing/cashfree/webhook` | 868 | Gap — billing/Cashfree |
| 28 | GET | `/api/billing/subscription` | 895 | Gap — billing/Cashfree |
| 29 | POST | `/api/billing/subscription` | 912 | Gap — billing/Cashfree |
| 30 | GET | `/api/billing/ai-ledger` | 1014 | Gap — billing/Cashfree |
| 31 | POST | `/api/billing/ai-ledger` | 1019 | Gap — billing/Cashfree |
| 32 | GET | `/api/billing/entitlements` | 1052 | Gap — billing/Cashfree |
| 33 | GET | `/api/settings` | 1091 | Native — settings |
| 34 | PUT | `/api/settings` | 1099 | Native — settings |
| 35 | GET | `/api/ai/models` | 1118 | Gap — AI generation |
| 36 | POST | `/api/ai/generate` | 1126 | Gap — AI generation |
| 37 | GET | `/api/workspace` | 1168 | Native — workspace |
| 38 | PUT | `/api/workspace` | 1174 | Native — workspace |
| 39 | GET | `/api/documents` | 1207 | Native — documents |
| 40 | PUT | `/api/documents` | 1219 | Native — documents |
| 41 | POST | `/api/documents` | 1248 | Native — documents |
| 42 | PATCH | `/api/documents/:id/retention` | 1275 | Native — documents |
| 43 | DELETE | `/api/documents/:id` | 1298 | Native — documents |

## Coverage by native family
| Family | Node parity methods registered | Count |
|---|---|---:|
| Health | `GET /api/health` | 1 |
| Auth/session | setup-status, setup, login, session, logout | 5 |
| Team | audit + roles GET/POST/PATCH/DELETE + users GET/POST/PATCH/DELETE | 9 |
| Settings | GET/PUT `/api/settings` | 2 |
| Workspace | GET/PUT `/api/workspace` | 2 |
| Documents | GET/PUT/POST `/api/documents`, PATCH retention, DELETE by ID | 5 |
| **Total** | | **24** |

## Remaining 19 Node route gaps
| Family | Missing method/path combinations | Count |
|---|---|---:|
| Platform Admin | status; workspaces; controls GET/PATCH; plan PATCH; trial PATCH; credits POST; audit GET; details GET | 9 |
| Backup/restore | GET `/api/backup`; POST `/api/backup/restore` | 2 |
| Billing/Cashfree | POST webhook; GET/POST subscription; GET/POST AI ledger; GET entitlements | 6 |
| AI generation/models | GET models; POST generate | 2 |
| **Total** | | **19** |

## Worker-only additions (not counted in the 43 Node routes)
- Data Migration: job list/create, chunk upload, preview, commit, download, cancel, events and errors. Registered before the broad Public API `/api/integrations` family. Disabled Data Migration paths are reserved and return 501 rather than proxying to Render.
- Public API v1 and owner-only integrations: `/api/v1` and `/api/integrations`; the fallback helper reserves both roots even while the route flag is disabled.

## Fallback contract
- `worker.js` has one generic upstream fetch behind `legacyApiFallbackDisabledResponse` and the exact-origin validation.
- Source default remains `https://recruitos-api.onrender.com` (`PRODUCTION_API_ORIGIN`).
- `RECRUITOS_API_ORIGIN` and `RECRUITOS_API_ORIGIN_ALLOWED_HOST` are read by the Worker but are not declared in checked-in `wrangler.jsonc`; no override is committed in the source snapshot.
- `legacyFallback.js` reserves `/api/v1` and `/api/integrations`; other `/api/*` paths can still use the explicit Node/Render fallback while `RECRUITOS_DISABLE_LEGACY_API_FALLBACK` is not the exact string `true`.
- Malformed/case-variant/encoded/repeated-separator API prefixes are rejected before either fallback or SPA assets. Case-sensitive resource IDs are preserved.

## Cashfree follow-up defect found in PR #267
- Node already serves `POST /api/billing/cashfree/webhook` at `server/index.js:868`.
- PR #267 adds one `cashfree-billing` route family with `reserveWhenDisabled: true` for checkout, top-ups and webhook together. `worker.js` returns `CASHFREE_ROUTES_DISABLED` before legacy fallback when the flag is false.
- This would shadow the existing sandbox-only Node webhook endpoint after deploying the PR with its default-off flag. It is a Node parity route, unlike Worker-only checkout/top-ups.
- A blocking compatibility comment was posted on [PR #267](https://github.com/recruitosapp-collab/RecruitOS/pull/267), comment ID `7254563540`. Requested split route policy and a disabled-flag regression test. PR #267 remains open and Draft; no source PR was merged/closed.

## Integration decisions
- PR #264 Admin > API & Webhooks UI is selectively ported to #188 in commit `24bf676a47a70d2b2316b48137842758173dad0e`. It changes `src/App.jsx`, adds the owner-only UI/CSS and UI test, rejects both `x-recruitos-tenant-id` and `x-tenant-id` selectors in Public API v1, and updates docs. It does not change `worker.js` or `routeConfig.js`; exact source base was the prior #188 head (`8 ahead / 0 behind`). Source PR #264 remains open.
- PRs #263 → #265 → #266 → #267 remain a separate exact dependency chain. Do not integrate the Cashfree route until Data Migration owner authorization/resumable attachment, Gemini credit, subscription/FIFO persistence and PostgreSQL gates are validated in order.

## Runtime acceptance status
- 24/43 is source registration only, not production readiness.
- No authenticated current-head Cloudflare Preview E2E, two-tenant isolation, CRUD, billing, documents, imports/exports or frontend E2E was verified in this run.
- Full `npm test`, `npm run build`, `npm run lint`, and disposable PostgreSQL replay/rollback are pending.
- No SQL was applied to Production or Preview.
