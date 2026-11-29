# RecruitOS Worker PR and branch ancestry — Run 12

**Snapshot:** 2026-11-29 18:02 IST  
**Repository:** recruitosapp-collab/RecruitOS  
**Method:** GitHub REST open-PR collection and branch collection, exact SHA matching, then compare each independent root against main.

## Census

| Inventory | Count |
|---|---:|
| Open repository PRs | 248 |
| Relevant open Worker/API/Cloudflare/tenant/migration/webhook/billing/auth/document/session/Supabase PRs | 196 |
| Exact PR dependency edges | 146 |
| Independent PR graph roots | 50 |
| Repository branches | 294 |
| Relevant branch refs | 188 |
| Relevant branch refs matching an open PR head | 154 |
| Orphan relevant branch refs without an open PR head | 34 |

An edge exists only when a parent's exact head.sha equals a child's exact base.sha. Branch names alone are not considered ancestry evidence.

## Root comparison against main

All 50 independent PR root heads were compared with main:

- 42 had merge base b714c7a6840ca05a1760b106e3437d2c2667beba and zero commits behind.
- 8 were diverged and are excluded from blind integration.

### Diverged PR roots

| PR | Ahead | Behind | Exact merge base |
|---:|---:|---:|---|
| #116 | 1,291 | 190 | 49da3a27bcbf6578707fc375585223d3f5024480 |
| #98 | 1,279 | 190 | 49da3a27bcbf6578707fc375585223d3f5024480 |
| #92 | 1,161 | 190 | 49da3a27bcbf6578707fc375585223d3f5024480 |
| #37 | 941 | 190 | 49da3a27bcbf6578707fc375585223d3f5024480 |
| #36 | 810 | 190 | 49da3a27bcbf6578707fc375585223d3f5024480 |
| #32 | 896 | 190 | 49da3a27bcbf6578707fc375585223d3f5024480 |
| #5 | 7 | 14 | 0cd97f2836372dc1ab495c0718feb73c46d7b749 |
| #3 | 804 | 190 | 49da3a27bcbf6578707fc375585223d3f5024480 |

The current integration PR #188 is itself main-based: base b714c7a6840ca05a1760b106e3437d2c2667beba; Run 12 code head 593f208d4d4f4ddf3bcaba1dece5a82e72bd45a8; 367 ahead / 0 behind.

## Orphan branch refs

All 34 relevant branch refs without a matching open-PR head were compared with main:

- 21 had the exact main merge base and zero behind.
- 13 were diverged.

### Diverged orphan refs

| Branch | Ahead | Behind | Exact merge base |
|---|---:|---:|---|
| codex/cloudflare-edge-health-route | 2 | 11 | 7017a2a8e05f3e1eea9d2b910cceeff1cf89ebbd |
| codex/core-offer-document-completion-guard | 912 | 190 | 49da3a27bcbf6578707fc375585223d3f5024480 |
| codex/worker-api-origin-hardening | 2 | 14 | 0cd97f2836372dc1ab495c0718feb73c46d7b749 |
| codex/worker-auth-session-routes | 8 | 7 | c0c2e4ff5eb0769bccf07afb0688b88a7efa70be |
| codex/worker-document-api | 7 | 4 | c48b519249a2c467da38671e75799c68a61b5c56 |
| codex/worker-native-login | 23 | 5 | 844b43e158036f92c7ba70dda871f8fa6e41b03e |
| codex/worker-password-compatibility | 2 | 6 | 9eec0319f74ac692be08160dc9e5e212ae7a3e40 |
| codex/worker-private-document-storage | 7 | 9 | 6213e82fe23ce3970be7962d68431e0f17903bd3 |
| codex/worker-session-store | 3 | 8 | 651b3edc45803db6bd2fff5a0c914da281cb518a |
| codex/worker-settings-api | 3 | 1 | dc1c55e057bad5e3959deab03a0c4fb7a8de751d |
| codex/worker-supabase-tenant-store | 3 | 10 | da13155dd5d87ddb37da4762bd0fc71655c70c1d |
| codex/worker-team-read-routes | 16 | 2 | 12140fa9835e581b6b1420c02e3e6257a7abf3e4 |
| codex/worker-workspace-api | 4 | 3 | a417a537283ea4959e5bf259a9c57b60d063eabd |

## Current integration dependency chain

| PR | Base SHA | Head SHA | Exact relation |
|---:|---|---|---|
| #188 | b714c7a6840ca05a1760b106e3437d2c2667beba | 593f208d4d4f4ddf3bcaba1dece5a82e72bd45a8 | Main-based integration |
| #271 | afb3688dc5bdb75e1692d450b7971515ca02d518 | d1a7998376c4372bd9aaf8fbcb6f97e5d8a79f8e | Six commits on prior #188 head; patch selectively ported to #188 |
| #269 | dff287bc0527034171720f20397907ffa10b2061 | 0094bb907267c2cee92581fab922dfeff2b967de | Root on earlier #188 head |
| #270 | 0094bb907267c2cee92581fab922dfeff2b967de | 218b33782eeb457b24fc6c09e953d2fc813ec9b4 | Exact child of #269 |
| #272 | 218b33782eeb457b24fc6c09e953d2fc813ec9b4 | c130d8a711b1e1eb04cdbdfc012d86b8f005871f | Exact child of #270 |
| #273 | 218b33782eeb457b24fc6c09e953d2fc813ec9b4 | 366beaaec78b8647adcd24c3f2ad73763801bc12 | Exact child of #270 |

At the code-integration snapshot before the Run 12 documentation commits, comparisons against #188 were: #269 11 ahead / 10 behind; #270 14 / 10; #272 21 / 10; #273 19 / 10; merge base dff287bc0527034171720f20397907ffa10b2061.

## Handling rule

Do not merge any of the 21 diverged roots or 13 diverged orphan refs wholesale. Reconcile file-level patches only after exact dependencies, route ownership, migrations, tests and isolated Preview behavior are verified. No source PR was merged or closed in Run 12.
