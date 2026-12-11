# RecruitOS Node-to-Cloudflare Worker route parity — Run 24

Source snapshot: PR #188 integration head `505466a09b54d913df7c9ef5a48410684de6827e`.

## Summary

- Node API method/path combinations in `server/index.js`: 43.
- Native Worker registrations for those same Node routes: 24.
- Native registration coverage: 24/43 (55.8%).
- Remaining Node method/path gaps: 19.
- Production native route flags currently configured: 0; production continues to permit the legacy Node/Render fallback.
- Public API v1 and Data Migration are Worker-only additions and are not counted as Node parity routes.

A native registration is not production acceptance. Every native family remains default-off in Wrangler, and the live production Worker has no route flags configured.

## Exact Node route inventory

| # | Node method | Route template | Node source line | Worker status |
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

## Gap totals

| Family | Missing combinations |
|---|---:|
| Platform Admin | 9 |
| Backup/restore | 2 |
| Billing/Cashfree | 6 |
| AI generation/models | 2 |
| **Total** | **19** |

## Canonical Worker route families

The single `worker-api/routeConfig.js` registry and single `worker.js` dispatcher contain these families in order:

1. `health`
2. `auth-session`
3. `documents`
4. `workspace`
5. `team` (roles, users, audit)
6. `settings`
7. `data-migration`
8. `public-api`

Data Migration is deliberately registered before the broader `/api/integrations` Public API family. Its disabled state is reserved and returns 501 rather than falling through to Node/Render. `legacyFallback.js` separately reserves `/api/v1` and `/api/integrations`, so Worker-only paths never proxy to Render.

## Worker-only additions (not part of the 43 Node routes)

- Public REST: `GET /api/v1` and bounded `GET /api/v1/:resource` reads.
- Owner-only integrations: roles, API keys, key rotation/revocation, webhook events/subscriptions, test enqueue and delivery listing.
- Data Migration: job list/create, chunk upload, preview, commit, download, cancel, events and errors.
- Public API and Data Migration flags are default-off in Wrangler.
- Webhook delivery has no scheduled dispatcher; DNS-pinned egress is still required before enabling outbound delivery.

## Runtime acceptance blockers

- Production has no `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED` or `RECRUITOS_ALLOWED_ORIGINS`; native health is not ready.
- Production has no native route-family flags; registered handlers are not live.
- Data Migration additionally requires a distinct backup signing key and document encryption key.
- Public API webhook create/rotate requires dedicated webhook encryption and hostname policy bindings.
- Generic document CRUD still needs proven metadata/audit atomicity and private-file compensation/recovery.
- No authenticated two-tenant Cloudflare E2E has been completed.
