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
