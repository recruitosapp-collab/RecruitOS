# RecruitOS Agreement Registry Persistence

## Scope

This increment adds a tenant-scoped relational write-side projection for the existing workspace agreement register. The workspace remains the compatibility read model; this is not a relational read cutover and does not apply a database migration automatically.

## Tables

- `agreements`: client-linked current terms, status, currency, fee model, paise-denominated commercial amounts, effective/expiry dates, replacement guarantee, approval metadata and server audit attribution.
- `agreement_versions`: immutable, append-only terms snapshots. Version numbers cannot be reused with different terms.
- `agreement_events`: append-only submission, approval, revision-submission and expiry history with actor and timestamp.

All tables use tenant-aware primary/foreign keys, RLS is enabled, and direct table access is revoked. Agreement identity, client mapping, assigned code and creation attribution are immutable. Agreements are retained; delete is not a supported lifecycle action.

## Lifecycle and permissions

- New agreements start in Draft.
- Editors may submit Draft → Pending.
- Only a role with `canApproveAgreements` may approve Pending → Active. The default capability is enabled for Agency Owner and Super Admin; the owner can grant it to other roles.
- Editing material terms on an Active agreement creates a new version and returns the record to Pending. Existing invoices keep their captured agreement terms snapshot.
- Expired agreements are not reopened; create a new agreement for renewal.
- Browser-supplied approval/version actors and timestamps are ignored. The server stamps new history entries.
- Existing legacy agreements without client IDs are not guessed by company name. They can remain untouched; editing/projection requires an explicit client selection.

## Atomic persistence

The Node workspace handler validates and server-stamps agreements. When the agreement register changes, it calls the service-role-only `recruitos_record_agreement_registry` RPC. That RPC first composes `recruitos_record_client_registry`, which persists the client register and any changed payment/bank-statement data. It then projects agreements, versions and approval events in the same PostgreSQL transaction.

A missing migration/RPC, unresolved client mapping, invalid terms or concurrent workspace change fails closed. There is no non-atomic cloud JSON fallback for agreement changes.

## Money and dates

Money is stored as integer paise plus ISO currency. Percentage rates are stored as basis points. Effective/expiry dates are SQL dates; audit timestamps are UTC. The UI renders dates in the agency's configured locale.

## Legacy rollout

No migration-time backfill occurs. Run `agreement_registry_preflight.sql` before applying the migration in a disposable non-production database. It reports issue codes and counts only. Missing client IDs are blockers for projection and require explicit mapping; active legacy agreements without approval metadata are warnings that require review. Do not infer client identity from company-name text.

After applying the migration, run `agreement_registry_postflight.sql`. The first subsequent agreement mutation projects the complete agreement register. A malformed or unresolved legacy row blocks the transaction rather than being silently discarded.

## Read cutover and remaining gates

Agreement list/detail reads still come from workspace JSON. Relational search/pagination, client detail agreement tabs, requirement foreign keys, and invoice foreign keys are separate release gates. The current schema does not yet have normalized requirements or invoice tables, so no such foreign key is claimed.

## Verification and safety

- Focused validation, permission, persistence and migration-contract tests are committed.
- Full repository tests, Vite build, oxlint, PostgreSQL migration/rollback/concurrency tests and signed-in browser E2E remain pending.
- CI was intentionally deferred under the runner-quota hold. No workflow was dispatched, rerun or retried.
- No production/shared database, deployment, secrets or customer data were accessed.


## Requirement linkage

New requirements can link to an Active agreement only when their stable client ID matches the agreement client ID. The server records the current agreement version, immutable terms snapshot, linking actor and timestamp. Existing requirement links cannot be removed, reassigned or silently changed. When an Active agreement is revised, existing requirements keep the earlier terms snapshot; new requirements must wait for the revised agreement to be approved. Requirement records remain in workspace JSON pending a normalized requirements read/write migration.


## Invoice version capture

New agreement-linked invoices are validated against the Active agreement and receive a server-stamped agreement version plus canonical terms snapshot after the agreement lifecycle has been audited. Existing invoices preserve their original agreement version/snapshot when the agreement is revised or expires. The API revalidates finance after agreement approval/versioning so an invoice cannot be created against a version that became Pending in the same write.
