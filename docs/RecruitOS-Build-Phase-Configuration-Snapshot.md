# RecruitOS build-phase configuration snapshot

**Read-only check:** 2026-11-27  
**Scope:** `recruitosapp-collab/RecruitOS` and the connected RecruitOS Supabase project only.

The owner confirmed that RecruitOS is still in build phase and has no client/customer production data. This snapshot records only essential configuration and aggregate test-fixture counts. It does not copy Preview tenant payloads, personal data, secrets, or private file contents.

## Supabase project

- Project: `RecruitOS`
- Project ref: `smabksaqfsnycavanyyv`
- Region: `ap-south-1`
- PostgreSQL: `17.12`
- Status: `ACTIVE_HEALTHY`
- Applied migrations: 10
- Disposable development branches: 0

## Aggregate workspace/test fixtures

| Item | Count |
|---|---:|
| Agency records | 2 |
| Workspace store rows | 7 |
| Active memberships | 0 |
| Durable sessions | 0 |
| AI credit ledger entries | 0 |
| Private objects in `recruitos-private-documents` | 0 |
| User arrays | 0 entries |
| Audit-event arrays | 0 entries |
| Role arrays | 9 entries in each of 2 stores |
| Settings stores | 1 object with 1 top-level key |
| Workspace stores | 1 object |

Only store-key names were inspected: `audit-events`, `roles`, `sessions`, `settings`, `users`, `workspace`. No workspace payload, settings value, user identity, agency UUID, candidate, client, or document content was copied.

## Migration inventory

1. `20261118131529` — `recruitos_workspace_store`
2. `20261120093942` — `recruitos_ai_credit_ledger_atomic`
3. `20261120094115` — `recruitos_ai_credit_rpc_validation`
4. `20261120095807` — `recruitos_tenant_admin_foundation`
5. `20261124092324` — `platform_workspace_controls`
6. `20261124094010` — `recruitos_worker_sessions`
7. `20261124115813` — `recruitos_atomic_owner_setup`
8. `20261124121244` — `recruitos_atomic_user_updates`
9. `20261125063529` — `recruitos_cashfree_worker_payments`
10. `20261125063811` — `recruitos_cashfree_worker_payment_fix`

## Preservation and cutover decision

- No customer-data export/restore workflow was started.
- No Preview tenant data was copied.
- No configuration values or secrets were exported.
- No encrypted backup was created because no essential test-user/file payload was found and the owner confirmed the build-phase/no-customer-data state.
- The two agency rows remain unclassified; their IDs and payloads were not read or copied.
- The new Worker billing migration in this branch is draft only and has not been applied to Supabase.
- Cloudflare production deployment and Render deletion remain gated on route parity and isolated Worker runtime verification.
