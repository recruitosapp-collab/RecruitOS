# RecruitOS Cloudflare Configuration Matrix

Last read-only observation: 2026-12-02 03:04 IST
Scope: the existing RecruitOS Cloudflare account and the RecruitOS Supabase project only.

## Safety summary

The stable Preview Worker is not safe for tenant-backed testing or a new deployment. Its current live settings enable authentication and workspace route families, enable version Preview URLs, and point to the same Supabase project as Production. Different tenant UUIDs do not create physical database isolation.

No Worker setting, binding, secret, route, deployment, DNS record, Supabase object, migration, RLS policy or grant was changed during this inspection.

## Observed Worker matrix

| Worker | Role | Latest recorded version | workers.dev | Version Preview URLs |
|---|---|---|---|---|
| `recruitos` | Production | `825ce64e-25af-46d2-b423-0546b0b0b0b8` | Enabled | Enabled |
| `recruitos-platform-preview` | Stable Preview | `73d019df-cc4e-4f6d-9c8c-82e3191fce39` | Enabled | Enabled |
| `recruitos-cutover-pr188-20261128-run11` | Preserved cutover artifact | Present | Enabled | Disabled |
| `recruitos-cutover-staging-20261128-r11` | Preserved staging artifact | Present | Enabled | Disabled |

Stable Preview deployment ID: `8ca3ae70-cf15-4cff-895f-21ca921fd4fa` (100% traffic; created `2026-11-30T09:17:59Z`).

Production deployment ID: `4146ca2d-2405-4c8d-a228-719352364bbf` (100% traffic; version shown above).

### Deployment history evidence
- The read-only Cloudflare deployments endpoint returned 27 Production Worker deployment records and 12 stable Preview Worker deployment records.
- Stable Preview deployment `41482bfd-f9de-403c-960e-ce56f24299a5` was created `2026-11-30T06:29:52.597058Z`, source `api`, with 100% traffic to version `d784f62f-e774-49f3-9d93-3a226056645b`. Its Cloudflare annotation was truncated but began `Enable Preview auth-session routes after isolat...`. This annotation is not proof that the database was isolated; the live Supabase host comparison still shows a shared project.
- The latest stable Preview deployment is the later Wrangler deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa` at `2026-11-30T09:17:59.859869Z`, version `73d019df-cc4e-4f6d-9c8c-82e3191fce39`.
- PR #288's Cloudflare bot comment also records a separate successful branch Preview for commit `5ac8c3e` at `https://b1bda260-recruitos.recruitos-app.workers.dev` (created `2026-11-30T19:02:33.125Z`); the later PR head `9f36dcf` had a build skipped. This is a branch Preview under the `recruitos/production/previews` service, not the stable Preview Worker and not a Production traffic change.
- The new audit now requests up to 20 deployment records per fixed Worker and returns only IDs, dates, sources, trigger labels, version IDs/traffic and booleans indicating whether an annotation mentions route enablement. It never prints annotation text. It does not query the separate Cloudflare Builds/branch-Preview API; PR bot evidence must still be reviewed when integrating PRs.
These are Cloudflare deployment metadata observations, not HTTP smoke-test evidence. No homepage or API response was tested in this inspection.

## Stable Preview binding and route state

- Health route: enabled.
- Authentication/session routes: enabled.
- Workspace routes: enabled.
- Team, settings, document, Data Migration and Public API route flags: not explicitly present in the live binding list; runtime defaults must not be treated as an explicit safety control.
- Platform Admin, billing-read, backup, local-AI compatibility, Gemini and Cashfree route families: disabled in the observed binding set.
- Legacy API fallback: explicitly disabled.
- Preview Supabase URL host: `smabksaqfsnycavanyyv.supabase.co`.
- Production Supabase URL host: `smabksaqfsnycavanyyv.supabase.co`.
- Preview and Production tenant identifiers are different; the Preview production-tenant reference matches the Production tenant identifier. This is not database isolation.
- Preview Supabase service-key and setup-token bindings are `secret_text` bindings. Their values were not read or copied.
- The Preview origin allowlist includes `https://recruitos-platform-preview.recruitos-app.workers.dev`.
- Production-only Supabase, document-encryption, setup-token, Cashfree and AI binding names were not present on the stable Preview Worker.

## Production state

- Production Worker remains `recruitos`; no settings or deployment were changed.
- Production still points to the same Supabase host as Preview.
- Legacy API fallback remains enabled in Production; do not remove it before route parity, authentication, tenant isolation, backup/restore, rollback and Preview E2E pass.
- Production version Preview URLs are enabled. This is recorded as a warning for a separately approved hardening change; it was not changed here.
- Production Supabase service key, document encryption key and setup token are configured as secret bindings. No secret values were read.

## Preserved cutover/staging Workers

- Both historical cutover/staging Workers remain in the account and were not modified or deleted.
- Their observed Supabase hosts use the reserved `.invalid` placeholder domain.
- Some secret-named bindings on these preserved artifacts are `plain_text` synthetic placeholders rather than secret bindings. Their values are deliberately not recorded.
- The staging artifact has several tenant-backed route flags enabled, but its upstream is the synthetic invalid host. Do not expose it, repurpose it, or delete it until code, configuration, data and rollback value are fully audited and preserved.

### Fresh preserved-worker exposure audit — 2026-12-02 03:04 IST

A fresh RecruitOS Cloudflare API GET inspection confirmed the following for both preserved artifacts:

- `workers.dev` subdomain is enabled, so each Worker has a public workers.dev hostname configured. No HTTP request was sent to either hostname.
- Version Preview URLs are disabled on both preserved Workers.
- Both have no custom route patterns in the returned script settings; this does not disable their workers.dev hostname.
- Both use a synthetic `.invalid` Supabase upstream.
- The secret-named bindings `SUPABASE_SECRET_KEY`, `RECRUITOS_SETUP_TOKEN`, and `RECRUITOS_DOCUMENT_ENCRYPTION_KEY` are `plain_text` bindings. Their values were not recorded or copied.
- `recruitos-cutover-pr188-20261128-run11` has no enabled tenant-backed route flags in the observed binding set.
- `recruitos-cutover-staging-20261128-r11` has auth, document, settings, team and workspace route flags enabled while retaining the synthetic upstream and plain-text secret-named bindings.

The read-only audit now emits separate warnings for workers.dev exposure, version Preview URLs, synthetic upstreams, each mismatched secret binding name, and public tenant routes. These warnings do not change stable Preview readiness and do not mutate, disable or delete preserved Workers. Keep both artifacts quarantined until their code, bindings, data and rollback value are reviewed.

Production and stable Preview also currently have `workers.dev` and version Preview URLs enabled. Stable Preview still shares Production Supabase; its live environment marker and explicit Production-reference binding are missing. Production legacy API fallback remains enabled because its disable flag is `false`.

## Supabase state rechecked

- Project `RecruitOS`, ID `smabksaqfsnycavanyyv`, region `ap-south-1`, status `ACTIVE_HEALTHY`.
- Applied migration ledger: 11 entries.
- Supabase development branches: 0.
- Preview and Production share this one physical project.
- Private bucket `recruitos-private-documents`: `public=false`, 15 MiB size limit, `application/octet-stream` allowlist.
- `storage.buckets` and `storage.objects`: RLS enabled, FORCE RLS disabled, zero policies.
- `anon` and `authenticated` have table-level grants on those Storage tables, but no RLS policy permits row access. `service_role` has BYPASSRLS; Worker authorization and tenant/document ownership checks remain mandatory.
- The read-only query accessed bucket configuration and PostgreSQL catalogs only; it did not read Storage object rows or candidate/document data.

## New read-only audit and deployment gate

`scripts/audit-cloudflare-worker-config.mjs` reads only the fixed four RecruitOS Worker names and makes only GET requests for script settings, workers.dev subdomain settings and recent deployment metadata. It reports binding names/types, non-secret route booleans, Supabase hostnames, tenant-reference equality, subdomain Preview state and deployment IDs/version IDs. It never emits binding values or reads secret values.

Commands:

```bash
npm run worker:config-audit
npm run worker:config-audit:strict
```

Strict mode audits the exact 13 tenant-backed route flags defined by `worker-api/previewDiagnostics.js` and `wrangler.preview.jsonc`; it blocks stable Preview readiness if any route is enabled or lacks an explicit false value, if version Preview URLs are enabled, if Preview and Production share a Supabase host, if tenant references are missing/mismatched, if legacy fallback is not disabled, if Production-only bindings appear in Preview, if secret-named bindings are not secret bindings, or if required health/origin/secret checks fail.

Preserved cutover Workers are reported as warnings; they are not deleted or mutated. Production version Preview URLs are reported as a warning and are not changed by this gate.

The stable Preview deploy workflow runs this strict, read-only audit after build and before the existing health preflight and deployment. It uses the workflow's existing `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets. No new secret is required. If the API token cannot read the required settings, the audit fails closed.

Given the observed shared Supabase host, enabled auth/workspace routes, missing explicit route flags and enabled version Preview URLs, the strict gate is expected to fail today. That is intentional: do not bypass it or deploy until an isolated Preview database exists and the live Preview configuration has been safely corrected under the required approval.

## Validation and limits

- Local Node.js 22.16.0 fixture validation: `node --check scripts/audit-cloudflare-worker-config.mjs` passed; `node --test server/cloudflareWorkerConfigAudit.test.js` passed 10/10 in an isolated temporary fixture.
- The fixture tests cover GET-only requests, shared-database detection, enabled/missing route flags, version Preview URL settings, Production tenant-reference matching, secret-binding type enforcement, secret-value non-disclosure, preserved synthetic Worker warnings, missing credentials and sanitized API errors.
- The new Node script was not run with the real Cloudflare API token from this local fixture. Live state above was independently inspected through the connected RecruitOS Cloudflare account using read-only GET operations.
- Full repository `npm test`, lint and Vite build were not run because a complete local RecruitOS checkout/dependency tree was unavailable.

## Required next steps

1. Do not run write-capable Preview tests or deploy while Preview and Production share the same Supabase project.
2. Obtain an already-available isolated Preview database without paid resource creation.
3. Safely correct stable Preview route flags and disable version Preview URLs only through an explicitly approved Preview-only configuration change; do not change Production.
4. Run `npm run worker:config-audit:strict` and verify it reports `previewSafe=true` before the stable Preview deploy workflow is dispatched.
5. Validate tenant isolation, private document encryption, backup/restore and rollback in isolated Preview before enabling any database-dependent route.
6. Preserve both cutover/staging Workers until their code/config/data/rollback value is audited; keep Render fallback until all cutover gates pass.

New spend: $0.
## Runtime database-isolation guard — source-only change (2026-12-01)

The Worker now requires an explicit non-secret `RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL` reference in addition to `RECRUITOS_PREVIEW_SUPABASE_URL`.

- Both values must be valid HTTPS origins with no credentials, port, path, query or fragment.
- Missing or malformed references fail closed.
- If the Preview and Production origins match, the Worker blocks every Preview API path except the explicitly configured Worker `/api/health` route and the two non-data-plane diagnostics/liveness endpoints (`/api/edge-config-health` and `/api/edge-health`).
- The static Preview frontend remains available so UI assets can still be inspected without enabling tenant-backed APIs.
- The Preview diagnostics report the isolation reason without exposing either URL or any secret.
- The stable Preview deploy audit independently compares the configured Production reference with the actual Production Worker Supabase host and blocks missing, mismatched or colliding references.
- `wrangler.preview.jsonc` records the currently observed Production project URL as a non-secret comparison reference. When a genuinely isolated Preview project becomes available, only the Preview Supabase URL should differ; the Production reference must remain pointed at the Production Worker project.
- The source change has not been deployed. Current live Preview still shares the Production project and has auth/workspace routes enabled; no write-capable test is safe. No Cloudflare Worker settings or bindings were changed.
### Stable Preview URL exposure
- The Wrangler Preview config now explicitly keeps the stable `workers.dev` hostname enabled while setting `preview_urls: false` to disable public versioned/aliased version URLs on future approved deployments.
- This does not alter the existing Cloudflare setting until a deployment applies the config. The live stable Preview currently reports `previews_enabled=true`; the strict audit continues to block deployment until the live setting is reconciled.
- Cloudflare documents `preview_urls` as the Wrangler field for disabling versioned and aliased Preview URLs while `workers_dev` remains a separate setting: https://developers.cloudflare.com/workers/versions-and-deployments/preview-urls/.

## Supabase project identity verification — source-only hardening (2026-12-01)

Different HTTPS origins are not sufficient proof of separate Supabase databases: a custom domain can be an alias for the same underlying project. The Preview runtime gate and Cloudflare strict audit now accept only canonical Supabase project-reference hostnames matching the 20-character `<project-ref>.supabase.co` form.

- Runtime isolation compares the extracted Preview and Production project references, not only URL origins.
- Identical project references are blocked even if URL text/casing differs.
- Custom domains, aliases, ports and other non-canonical Supabase hostnames are reported as unverifiable and fail closed.
- The read-only Cloudflare audit checks the Preview URL, explicit Production reference and actual Production Worker project reference independently.
- No project ID, URL or secret value is added to diagnostic responses; the audit report includes only the non-secret project reference needed for review.
- This deliberately requires a standard Supabase project URL until a separately verifiable custom-domain-to-project identity source is implemented.
- Source-only; no Worker deployment, binding update or database operation was performed.


## Explicit Preview deployment classification — source-only (2026-12-01)

The Worker no longer relies only on a `workers.dev` hostname to recognize Preview traffic.

- Stable Preview Wrangler configuration sets the non-secret `RECRUITOS_DEPLOYMENT_ENVIRONMENT=preview` marker.
- The Worker treats every request to that deployment as Preview, including requests arriving through a future custom domain.
- Ephemeral branch Preview Workers retain the existing `*.recruitos-app.workers.dev` hostname detection when they do not inherit the stable Preview marker.
- The read-only Cloudflare strict audit requires the stable Preview binding to exist as a plain-text value exactly equal to `preview`; missing, secret-typed or different values block deployment.
- The runtime still requires distinct canonical Supabase project references before tenant-backed Preview APIs can proceed. The marker does not itself prove database isolation.
- The current live stable Preview does not yet have this binding and still shares the Production Supabase project. No Worker setting or deployment was changed; this remains source-only.

### Deployment marker fail-closed semantics — source-only follow-up (2026-12-02)

- An explicit `RECRUITOS_DEPLOYMENT_ENVIRONMENT=production` marker is authoritative and classifies the Worker as Production even if the hostname resembles an ephemeral branch Preview.
- Any other non-empty marker except the exact normalized value `production` is conservatively classified as Preview. A typo such as `prod` or `stagin` therefore enters the Preview isolation gate rather than silently selecting Production bindings.
- An absent or whitespace-only marker preserves the existing hostname fallback for ephemeral RecruitOS `workers.dev` branch Previews.
- The strict Cloudflare audit still requires the stable Preview marker to be exactly `preview`; this runtime rule is defense in depth for unexpected marker values.
- Source-only; no live Worker setting or deployment was changed.

## Production Render-cutover signal — source-only (2026-12-02)

- The read-only Worker audit now emits `production_legacy_api_fallback_not_disabled` whenever the actual Production Worker does not have `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`.
- This is a Production cutover warning, not a stable Preview blocker. It does not change `previewSafe` and does not authorize Render removal.
- The warning clears only when the Production Worker reports the explicit plain-text disable flag as `true`.
- Production fallback remains unchanged in Cloudflare. Do not disable it until Worker API parity, existing-password authentication, tenant isolation, data reconciliation, backup/restore and rollback gates have all passed.



## Production cutover configuration gate — 2026-12-02 06:01 IST

A separate source-only Production configuration gate now complements the stable Preview gate. It is deliberately named **configuration readiness**, not full cutover readiness: passing it is necessary but does not prove API/adapter parity, password compatibility, tenant isolation, migration replay, private-document round-trip, backup/restore or rollback.

New command:

```bash
npm run worker:config-audit:production-strict
```

The command exits non-zero unless all of these configuration checks pass:

- Production Supabase URL resolves to a canonical 20-character Supabase project reference.
- Production tenant ID is explicitly configured.
- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK` is explicitly present and exactly `true`; missing and `false` are distinct blockers.
- Production version Preview URLs are explicitly disabled.
- The core Supabase service key, document-encryption key and setup token exist as `secret_text` bindings.
- No secret-named Production binding is a plain-text binding.
- Both preserved cutover/staging Workers are available for audit, have workers.dev and version Preview exposure disabled, use no synthetic `.invalid`/`.example` upstream, have no enabled tenant-backed routes, and contain no secret-named plain-text bindings.

This gate is separate from `npm run worker:config-audit:strict`, which checks stable Preview safety. A Production configuration blocker does not change the Preview result, and a Preview blocker does not by itself decide Production configuration readiness.

### Fresh read-only Cloudflare evidence — 2026-12-02 06:01 IST

The connected Cloudflare identity was verified as the RecruitOS account. The account inventory returned exactly the four RecruitOS Workers in scope. All inspection calls were GET-only; no settings, secrets, deployments, traffic or DNS were changed.

| Worker | Latest deployment | Latest version | workers.dev | Version Preview URLs |
|---|---|---|---|---|
| `recruitos` | `4146ca2d-2405-4c8d-a228-719352364bbf` | `825ce64e-25af-46d6-b423-0546b0b0b0b8` | Enabled | Enabled |
| `recruitos-platform-preview` | `8ca3ae70-cf15-4cff-895f-21ca921fd4fa` | `73d019df-cc4e-4f6d-9c8c-82e3191fce39` | Enabled | Enabled |
| `recruitos-cutover-pr188-20261128-run11` | `f62733b3-cf88-4ed1-8564-28141b098da7` | `1ea98a58-dc6f-4fa1-84eb-76a08961ab34` | Enabled | Disabled |
| `recruitos-cutover-staging-20261128-r11` | `61a5ad0d-4d9d-4e9b-8615-25a0aea1671c` | `17dc47a0-ef63-4de7-9c07-81658e0e1ad2` | Enabled | Disabled |

- Production fallback flag is `false`, so legacy fallback remains enabled.
- Production and stable Preview both use `smabksaqfsnycavanyyv.supabase.co`.
- Stable Preview has no explicit `RECRUITOS_DEPLOYMENT_ENVIRONMENT` marker and no `RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL` binding.
- Stable Preview auth and workspace route flags are explicitly `true`; team, settings, document, data-migration and public-API flags are absent; health is `true`; the remaining observed feature flags are `false`.
- Stable Preview version Preview URLs are enabled. Its fallback-disable flag is `true`.
- The preserved cutover Worker uses a synthetic `recruitos-staging.invalid` upstream, has workers.dev enabled, and has secret-named plain-text bindings.
- The preserved staging Worker has the same synthetic upstream and binding-type issues, plus auth, document, settings, team and workspace routes explicitly enabled. Both preserved Workers remain untouched and must stay quarantined.

The new gate is expected to fail against the current live configuration. That is intentional. Do not disable Production fallback, change Worker bindings, disable public hosts, deploy or remove Render as part of this audit-only increment.

### Fresh Supabase evidence — 2026-12-02 06:01 IST

- RecruitOS project `smabksaqfsnycavanyyv`: `ACTIVE_HEALTHY`, region `ap-south-1`, PostgreSQL 17.12.
- Applied migration ledger: 11 entries; development branches: 0.
- Supabase issue checks: 8 INFO findings for RLS-enabled public tables without policies and 3 INFO unused-index findings; security/performance/health checks completed.
- The two historical Cashfree migration versions `20261125063529` and `20261125063811` remain applied but their original source files remain unrecovered.
- No database writes, migrations, RLS/grant changes or Storage operations were performed.



## Worker route-flag source parity test — 2026-12-02

The Preview configuration test now imports the authoritative `TENANT_ROUTE_FLAGS` list from `scripts/audit-cloudflare-worker-config.mjs` and compares it with:

- Every `RECRUITOS_WORKER_*_ROUTES_ENABLED` reference in `worker-api/previewDiagnostics.js`.
- Every `RECRUITOS_WORKER_*_ROUTES_ENABLED` variable in `wrangler.preview.jsonc`.

This prevents the audit, runtime diagnostics and Preview configuration from silently drifting to different route inventories. The test also continues to require all 13 tenant-backed Preview route flags to be explicitly `false`; missing flags are not accepted as safe.

This is a source/test-only contract. It does not alter any live Worker route or setting.


## Explicit Production deployment identity — source-only (2026-12-02 08:56 IST)

- The Production Wrangler source now declares `RECRUITOS_DEPLOYMENT_ENVIRONMENT=production`. This matches the Worker runtime classifier's explicit marker contract; the live Production Worker is not changed by this source edit.
- `evaluateProductionCutoverConfig` now requires the observed Production Worker binding to be exactly the normalized plain-text value `production`. Missing, Preview, staging, shorthand or whitespace-padded values block the Production configuration gate.
- The production marker is read through the audit's plain-text binding inventory; a secret or non-plain-text binding is treated as missing and fails closed.
- This is configuration readiness only. It does not authorize a Worker deployment, disable Render fallback, or replace API parity, existing-password, tenant-isolation, migration, document-encryption, backup/restore and rollback gates.
