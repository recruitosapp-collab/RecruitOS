# RecruitOS SQL Migration Source Manifest

- Repository: `recruitosapp-collab/RecruitOS`
- Source branch: `codex/recruitos-phase0-baseline-20261205`
- Pinned source commit: `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6`
- Source tree: `336e744dc302f581a7404425795d3c98064cc36a`
- Directory: `supabase/migrations/`
- Inventory captured: 2026-12-06
- Files enumerated from GitHub Contents API: 41
- Version format: 14-digit filename prefix
- Duplicate version prefixes: 0
- Ordering: ascending lexical filename order (equivalent to ascending numeric version order for this fixed-width prefix).

This is a source inventory, not a replay certificate or a replacement for the SQL files. Each value below is the Git blob object ID reported by GitHub for that exact file at the pinned source commit. Re-fetch and compare every blob before packaging or replay. Do not apply this chain to Production. Do not apply it to the blank RecruitOS-Development project until a disposable PostgreSQL instance has passed full replay, rollback, and recovery validation.

| # | Migration file | Git blob object ID |
|---:|---|---|
| 1 | `20261118131529_recruitos_workspace_store.sql` | `600553a734b461b5a0253e78bb05589c7adb0a31` |
| 2 | `20261120150000_ai_credit_ledger_atomic.sql` | `4b65bacaf82770742cfd3469a5161b9083375bf8` |
| 3 | `20261120152000_ai_credit_rpc_validation.sql` | `4e420b70300c517c98e1b19a8dd97993bfe55173` |
| 4 | `20261120170000_recruitos_tenant_admin_foundation.sql` | `aa881e1406a43ccae2f1b7b7a50666872a54e4d8` |
| 5 | `20261120190000_platform_workspace_controls.sql` | `b79c0c6265c4dda64aaea8756977e9040fad349a` |
| 6 | `20261124100000_recruitos_worker_sessions.sql` | `4d2c70f4d3ba3d12f328e9900ad6c5aa61d0ff77` |
| 7 | `20261124120000_recruitos_atomic_owner_setup.sql` | `6ee22d6985a2b1a46d43fdd78c21052d39e26cc0` |
| 8 | `20261124123000_recruitos_atomic_user_updates.sql` | `9082f62f454cc3e8333030cb1fc0bb6269cf9b99` |
| 9 | `20261128100000_recruitos_data_migration_jobs.sql` | `743b860f8db062363642918e6cf91cdab3c6942c` |
| 10 | `20261128110000_recruitos_data_migration_chunk_context_aad.sql` | `f31b90f8482899a647569cbcebcd133478643a02` |
| 11 | `20261128120000_recruitos_migration_version_collision_marker.sql` | `4cc8a496d22884cbef26a08c99b78a7a9f68f669` |
| 12 | `20261128121000_recruitos_atomic_team_store_audit.sql` | `75f82690841879bc0fb460b7f74faebdbc866a15` |
| 13 | `20261128122000_recruitos_data_migration_commit_reconciliation.sql` | `a86ced58fe0eba4bd57ff5e3eefc7996e3c1f0e2` |
| 14 | `20261128130000_recruitos_atomic_settings_store_audit.sql` | `d053cd45074e5db42e04c9c409f15d4b376feef7` |
| 15 | `20261128140000_recruitos_atomic_workspace_store_audit.sql` | `eccaea980616e3ff5c3f65a0d40fe3da5cbb5424` |
| 16 | `20261128150000_recruitos_atomic_owner_setup_audit.sql` | `c9135d2155445b0b343ebd3949032059efa5b2d4` |
| 17 | `20261128160000_recruitos_public_api_credentials.sql` | `21487cc080e140e1013077340a69330ec8f80b8c` |
| 18 | `20261128161000_recruitos_webhook_delivery.sql` | `72e34fff80eef893359ffd86dcf327c66f9dd6cb` |
| 19 | `20261128162000_recruitos_webhook_workspace_outbox_trigger.sql` | `d95df4edf3f29ba89b1e1db11b9800b33e460b62` |
| 20 | `20261128210000_recruitos_data_migration_source_manifest_guard.sql` | `0b0b56850497526c7c42d31b7be6df1e3a86376b` |
| 21 | `20261129160000_recruitos_integration_owner_membership_check.sql` | `e1635f98fbf27161b655cd3486e1d730d3595940` |
| 22 | `20261129170000_recruitos_data_migration_atomic_owner_guard.sql` | `b29530838b51bb5116c51fd60da766acded479c0` |
| 23 | `20261129180000_recruitos_data_migration_attachment_manifest.sql` | `ff0ec39d64ef5f6ce5404862e047885618669317` |
| 24 | `20261129182000_recruitos_oauth_client_credentials.sql` | `d9d2cebd42bc5c2f6b343da722af3348e261bb9a` |
| 25 | `20261129190000_recruitos_ai_credit_reservations.sql` | `7e7fc2b6c46bc9336e7247a1614b9fd374d41941` |
| 26 | `20261129191000_recruitos_ai_credit_ledger_semantics.sql` | `8ad44c446088ca9e6880314e6eda63aabbd5b927` |
| 27 | `20261129192000_recruitos_worker_ai_entitlement_consent.sql` | `e0b207ff1c50a783313d66c615be81af63c34147` |
| 28 | `20261129193000_recruitos_worker_ai_tenant_consent.sql` | `284dc0c52d683ffa2634029f42ad5c3d213382c0` |
| 29 | `20261129194000_recruitos_ai_credit_refund_owner_guard.sql` | `6fa11ef127ab91f2b4f36f1864525d8e249626c1` |
| 30 | `20261129195000_recruitos_worker_subscription_cashfree_lifecycle.sql` | `085057de2b0e684c6e5ebd9016f88a1e605111ab` |
| 31 | `20261129196000_recruitos_worker_billing_read_projection.sql` | `5e0d968ee2f4b7f44e296c5d406fbcaa65d495b1` |
| 32 | `20261129197000_recruitos_ai_credit_fifo_admin_adjustments.sql` | `3a04a84b1d93beded32abfa8056fe79b2dde8443` |
| 33 | `20261129198000_recruitos_cashfree_ai_credit_topups.sql` | `07a19fec2d2cda31d20d76d558f261fa37813966` |
| 34 | `20261129199000_recruitos_subscription_owner_role_guard.sql` | `97f79471c61c3a0163332e65272c5a4e0cc0e7bd` |
| 35 | `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql` | `2322d3aebd7a0afc38df9f39e63d0b80f6b0393a` |
| 36 | `20261130100000_recruitos_ai_entitlement_period_fail_closed.sql` | `9eb9ae1fd21ae42f85f4ae78643a7020677b2d5c` |
| 37 | `20261130110000_recruitos_ai_credit_adjust_owner_atomic.sql` | `a0ade3732cdff1fc539eda8004e5552ba86734ba` |
| 38 | `20261130120000_recruitos_platform_admin_controls_atomic.sql` | `f3fb0ab84cb2d1940e07e568519efea85ec1a604` |
| 39 | `20261130130000_recruitos_platform_admin_subscription_atomic.sql` | `81879216ab12b652c0bf61d842a8bcef4413fa6d` |
| 40 | `20261130140000_recruitos_owner_subscription_atomic.sql` | `fa9c4ac92e00b3082c9b45b4db50677941654842` |
| 41 | `20261130150000_recruitos_backup_restore_atomic.sql` | `2e6f692a29a40898e353e6806f6fb4fea2508118` |

## Verification

- Inventory count: 41.
- Prefix uniqueness: verified by exact filename-prefix comparison.
- Chronological ordering: verified by sorted fixed-width prefixes.
- Production migration ledger: 11 already-applied versions; separately recorded in `docs/RECRUITOS_CONTINUOUS_HANDOFF.md`.
- Development migration ledger at inspection: 0 versions; Development remains blank.
- SQL syntax, dependency order, replay, rollback, grants, RLS, and runtime behavior: **not validated by this manifest**.

## Safe next step

Materialize the exact pinned SQL files into a disposable local PostgreSQL test environment, verify hashes against this manifest, then run the documented ordered replay and rollback/recovery suite. Only after that evidence is reviewed should a separate change propose initialization of RecruitOS-Development.
