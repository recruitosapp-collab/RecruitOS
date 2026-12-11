# RecruitOS Worker PR and branch ancestry — Run 13

Snapshot: 2026-11-29. Repository: `recruitosapp-collab/RecruitOS`.

## Integration PR

- PR #188: Open, Draft, GitHub mergeable.
- Base: `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Current head: `eeaaafd8e7ba54b80c48ce89f82497107bfca696`.
- Exact compare: 383 commits ahead / 0 behind; merge base equals main.
- 136 changed files; 27,555 additions; 348 deletions.
- Existing #188 remains the single main-based integration/release PR. No duplicate PR was created.

## Open-PR search census

Eight repository-scoped open-PR searches were run for Worker, Cloudflare, tenant, migration, webhook, billing, session and document terms. The union contained 207 unique PR matches. This is a keyword-search census, not a claim that the repository has only 207 open PRs.

Six branch searches (worker, cloudflare, tenant, migration, api and session) produced 163 unique relevant branch refs. All 163 refs were compared against the exact main SHA above with GitHub compare. Results:

- 143 branches: main is the exact merge base, 0 commits behind.
- 20 branches: diverged from main and require selective reconciliation.
- No branch was force-pushed, rebased or closed by this audit.

## Diverged branch ledger

| Branch | Ahead | Behind | Exact merge-base SHA |
|---|---:|---:|---|
| `codex/worker-api-origin-hardening` | 2 | 14 | `0cd97f2836372dc1ab495c0718feb73c46d7b749` |
| `codex/worker-auth-session-routes` | 8 | 7 | `c0c2e4ff5eb0769bccf07afb0688b88a7efa70be` |
| `codex/worker-document-api` | 7 | 4 | `c48b519249a2c467da38671e75799c68a61b5c56` |
| `codex/worker-native-login` | 23 | 5 | `844b43e158036f92c7ba70dda871f8fa6e41b03e` |
| `codex/worker-password-compatibility` | 2 | 6 | `9eec0319f74ac692be08160dc9e5e212ae7a3e40` |
| `codex/worker-private-document-storage` | 7 | 9 | `6213e82fe23ce3970be7962d68431e0f17903bd3` |
| `codex/worker-session-store` | 3 | 8 | `651b3edc45803db6bd2fff5a0c914da281cb518a` |
| `codex/worker-settings-api` | 3 | 1 | `dc1c55e057bad5e3959deab03a0c4fb7a8de751d` |
| `codex/worker-supabase-tenant-store` | 3 | 10 | `da13155dd5d87ddb37da4762bd0fc71655c70c1d` |
| `codex/worker-team-read-routes` | 16 | 2 | `12140fa9835e581b6b1420c02e3e6257a7abf3e4` |
| `codex/worker-workspace-api` | 4 | 3 | `a417a537283ea4959e5bf259a9c57b60d063eabd` |
| `codex/tenant-isolation-foundation` | 804 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-registry-preflight` | 813 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-session-rpc-active-membership-guard-20261127` | 821 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-session-rpc-membership-guard` | 819 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/cloudflare-edge-health-route` | 2 | 11 | `7017a2a8e05f3e1eea9d2b910cceeff1cf89ebbd` |
| `codex/api-rate-limit-recovery` | 7 | 14 | `0cd97f2836372dc1ab495c0718feb73c46d7b749` |
| `codex/atomic-vendor-partner-session-revocation-20261127` | 839 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/harden-tenant-membership-sync-search-path-20261127` | 830 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/membership-disable-durable-session-revocation-20261127` | 837 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |

The large 190-behind group shares the older merge base `49da3a27bcbf6578707fc375585223d3f5024480`; do not merge those branches as a group. The small-divergence route/session branches each have distinct merge bases and require file-level reconciliation.

## Exact active Data Migration / AI-Billing dependency chain

| PR | Base SHA | Head SHA | Relationship |
|---|---|---|---|
| #269 | `dff287bc0527034171720f20397907ffa10b2061` | `0094bb907267c2cee92581fab922dfeff2b967de` | Based on an older #188 head; at the ancestry-snapshot time #188 was 26 commits beyond that base; two later [skip ci] audit-document commits followed |
| #270 | `0094bb907267c2cee92581fab922dfeff2b967de` | `218b33782eeb457b24fc6c09e953d2fc813ec9b4` | Exact child of #269 |
| #272 | `218b33782eeb457b24fc6c09e953d2fc813ec9b4` | `c130d8a711b1e1eb04cdbdfc012d86b8f005871f` | Exact child of #270 |
| #273 | `218b33782eeb457b24fc6c09e953d2fc813ec9b4` | `366beaaec78b8647adcd24c3f2ad73763801bc12` | Exact child of #270 |
| #274 | `366beaaec78b8647adcd24c3f2ad73763801bc12` | `b8bd60c2acd51865cbaf779cdb98e488699e9a2e` | Exact child of #273 |

PR #269 is not mergeable against the current #188 head because its recorded base is stale. #270/#272/#273/#274 are exact dependency descendants of that older stack. Keep the stack separate until atomic owner authorization, migration replay/rollback, RLS, concurrency, Cashfree sandbox behavior and authenticated Preview tests pass.

## Selectively ported source PRs

- #268 duplicate Public API query parameters — previously ported selectively; source PR remains open.
- #271 Public API detail query/identifier guards — previously ported selectively; source PR remains open.
- #274 CSV spreadsheet formula injection protection — ported in Run 13 as three new commits; source PR remains open.
- The Run 13 selective port did not merge or close any source PR.

## Review rule

A branch being zero-behind main is not proof that it is compatible with the current integration head. Check exact parent/child SHAs, overlapping files and runtime contracts. Use selective one-parent commits on #188 only after validating dependencies. No force-pushes, blind merges or source-PR closures.
