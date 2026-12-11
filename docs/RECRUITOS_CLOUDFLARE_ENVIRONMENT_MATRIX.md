# RecruitOS Cloudflare Environment Configuration Matrix

Audit date: 2026-12-07
Repository: `recruitosapp-collab/RecruitOS`
Scope: read-only configuration inventory; no live settings changed.

## Evidence and interpretation

Worker settings were retrieved through Cloudflare GET requests for the four named RecruitOS Workers. Only binding names, non-secret plain-text configuration values, and binding types are recorded. Secret values were not requested or read. Supabase project health and migration ledgers were separately read from the RecruitOS Supabase projects.

This matrix records observed configuration, not proof that a route is safe or that an environment is isolated. A distinct tenant UUID alone does not establish database isolation.

## Environment matrix

| Environment / Worker | Supabase target | Legacy fallback disabled | Tenant binding | Secret binding types | Route exposure / status |
|---|---|---:|---|---|---|
| Production / `recruitos` | Production project `smabksaqfsnycavanyyv` | `false` (fallback remains enabled) | Production tenant configured | Encryption key, setup token and Supabase service key are `secret_text` | Production runtime; cutover blocked until fallback and environment marker are reviewed |
| Stable Preview / `recruitos-platform-preview` | **Production project** `smabksaqfsnycavanyyv` | `true` | Separate Preview tenant UUID; Production tenant reference also present | Preview setup token and Preview Supabase key are `secret_text` | Auth, Workspace and Health enabled; Billing, Cashfree, Backup, Gemini, Local AI and Platform Admin disabled. **Not isolated; no tenant-backed writes or E2E.** |
| Synthetic cutover / `recruitos-cutover-pr188-20261128-run11` | Invalid synthetic URL `https://recruitos-staging.invalid` | `true` | Synthetic tenant | Secret-named bindings are `plain_text` synthetic placeholders | Synthetic-only. Never use with customer data or promote. |
| Synthetic cutover staging / `recruitos-cutover-staging-20261128-r11` | Invalid synthetic URL `https://recruitos-staging.invalid` | `true` | Synthetic tenant | Secret-named bindings are `plain_text` synthetic placeholders | Auth, Document, Settings, Team and Workspace flags are enabled despite invalid synthetic dependencies. Do not use or promote. |

## Supabase project status

| Project | Project ref | Status | PostgreSQL | Applied migrations |
|---|---|---|---|---:|
| RecruitOS Production | `smabksaqfsnycavanyyv` | `ACTIVE_HEALTHY` | 17.12 | 11 |
| RecruitOS-Development | `pwgmfghqmujgvofjmyqf` | `ACTIVE_HEALTHY` | 17.12 | 0 |

Development is a separate, healthy project but remains blank. Do not initialize it until the pinned migration chain has passed disposable PostgreSQL replay, rollback and recovery, and the migration provenance discrepancy has been resolved.

## Release gates

1. **Preview database isolation:** change only through a separately reviewed configuration/deployment plan. Preview must target the dedicated Development project, not Production.
2. **Tenant/workspace isolation:** prove two independent tenants cannot read, mutate, enumerate or infer each other's records; verify membership revocation and owner/session boundaries.
3. **Preview route safety:** keep tenant-backed routes non-write-capable until database isolation and authorization are proven. Health-only checks must not exercise data writes.
4. **Synthetic Workers:** replace all synthetic plain-text secret-named bindings with proper secret bindings only in a reviewed, isolated deployment; never promote current placeholders.
5. **Production fallback:** verify Worker-native route parity, authentication/password compatibility, observability, rollback and explicit environment marker before considering disabling legacy fallback.
6. **Private documents:** prove encryption, private bucket access, key handling, backup and restore with isolated synthetic data.
7. **Render rollback:** retain Render until all cutover gates and a tested rollback pass.

## Explicit non-actions

- No Worker settings, scripts, routes, deployments, DNS records or traffic were changed.
- No secret values were retrieved, logged or committed.
- No Supabase SQL, schema, data, grants or RLS policies were changed.
- No payment/provider requests or paid resources were created.
- No Render configuration was changed.

## Next safe action

Recover the nine Production-only migration SQL sources and establish a provenance-backed candidate chain. Run replay and rollback only in disposable local PostgreSQL. Keep the blank Development project and Stable Preview tenant-backed writes on hold until those checks and isolation gates pass.


## Exact live revalidation — 2026-12-08 06:00 IST

Read-only Cloudflare Worker settings and deployment-history GETs were repeated for all four RecruitOS Workers. Secret values were not requested. The observed plain-text flag values and Supabase hostnames were inspected; values unrelated to route safety were not copied into this document.

| Worker | Legacy fallback disabled | Supabase host | Route flags observed | Secret binding types |
|---|---:|---|---|---|
| Production `recruitos` | `false` | `smabksaqfsnycavanyyv.supabase.co` | No `RECRUITOS_WORKER_*` route flags present in the settings response | Document encryption, setup token and Supabase service key: `secret_text` |
| Stable Preview `recruitos-platform-preview` | `true` | `smabksaqfsnycavanyyv.supabase.co` | Auth `true`; Workspace `true`; Health `true`; Billing Read, Cashfree, Backup Read, AI Generation, Gemini, Local AI and Platform Admin `false` | Preview setup token and Preview Supabase key: `secret_text` |
| Synthetic cutover PR188 | `true` | `recruitos-staging.invalid` | No Worker route flags present in the settings response | Encryption key, setup token and Supabase service key: `plain_text` placeholders |
| Synthetic cutover staging | `true` | `recruitos-staging.invalid` | Auth, Document, Settings, Team and Workspace `true` | Encryption key, setup token and Supabase service key: `plain_text` placeholders |

The Stable Preview Supabase hostname is exactly the Production project hostname. The separate Preview tenant binding and the `RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE=true` setting do not make this a separate database. Do not run tenant-backed Preview reads or writes, and do not infer safety from the fact that Billing/Cashfree flags are off: Auth and Workspace are on while the backing project is shared.

Deployment-history GETs reconfirmed the active 100% deployment IDs: Production `4146ca2d-2405-4c8d-a228-719352364bbf`; Stable Preview `8ca3ae70-cf15-4cff-895f-21ca921fd4fa`; synthetic PR188 `f62733b3-cf88-4ed1-8564-28141b098da7`; synthetic staging `61a5ad0d-4d9d-4e9b-8615-25a0aea1671c`. These are configuration/deployment inventory observations only, not smoke-test or application-readiness evidence.

The PR #313 Cloudflare bot comment records a branch Preview deployment for code commit `3cc2736073c613940a1c2b021dbb54030e24a215` (deployment `89ed9267-b0a7-4c69-b153-0ed0a4793dc9`). The currently fetched PR head is a later documentation-only commit, so this earlier deployment must not be represented as deployment evidence for the current head. No Preview URL request was sent.

No Worker setting, deployment, route, DNS record, traffic, secret or Supabase resource was changed.
