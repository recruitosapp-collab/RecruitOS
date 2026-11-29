# RecruitOS Worker branch ancestry — Run 11 (2026-11-29)

This is a read-only ancestry census for the Worker/API/Cloudflare/cutover workstream. It does not claim every repository PR was returned by GitHub search.

## Census

- 10 GitHub PR search terms: worker, cloudflare, tenant, data migration, public API, webhook, billing, auth session, document storage, cutover.
- 189 unique open PR matches returned across those searches.
- 130 unique related branch refs returned by 11 branch-name searches.
- 129 branch refs resolved and compared against `main`; one stale search result, `codex/agreement-registry-worker-read-api`, returned 404 and could not be compared.
- Of the 129 resolved refs, 108 have merge base `b714c7a6840ca05a1760b106e3437d2c2667beba` and zero commits behind `main`.
- 21 refs are diverged and require selective reconciliation. Exact head SHA, merge base and ahead/behind counts are below.

The branch comparison uses GitHub's compare endpoint against `main`; branch names are not treated as proof of ancestry.

## Diverged branches

| Branch | Head SHA | Ahead | Behind | Exact merge base |
|---|---|---:|---:|---|
| `codex/harden-tenant-membership-sync-search-path-20261127` | `726bfad3e51273ae892ebf532ef68494804befb2` | 830 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-isolation-foundation` | `669808e2373fc6a8729bff1a3ea7269cd6a061e9` | 804 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-registry-preflight` | `e5fcb06a05d42ad53ef441448a98efabf04283ea` | 813 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-session-rpc-active-membership-guard-20261127` | `a2046f7af7a29dc949855c0726dbca8ad7715b31` | 821 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/tenant-session-rpc-membership-guard` | `f1d5e766392f9d8785c7e2304a782214955cdd76` | 819 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/worker-supabase-tenant-store` | `71696a10a801d79c20b198f2ef80c99c0ad7ed5f` | 3 | 10 | `da13155dd5d87ddb37da4762bd0fc71655c70c1d` |
| `codex/core-agreement-invoice-billing-models` | `3ec99bd91c783273846799c08884148fd59186ff` | 896 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/worker-auth-session-routes` | `d9058931da99ab0181cd2c9713913cc65c081b87` | 8 | 7 | `c0c2e4ff5eb0769bccf07afb0688b88a7efa70be` |
| `codex/core-offer-document-completion-guard` | `c19af4edca0b2fcc9a9a0673b2d1f90321aa3a24` | 912 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/harden-ai-cv-document-extraction` | `38a98bab9244147591435184b522c86335ec74cd` | 817 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/worker-document-api` | `7c4f698b7d857fa45608bb95f1f8973058eff356` | 7 | 4 | `c48b519249a2c467da38671e75799c68a61b5c56` |
| `codex/worker-private-document-storage` | `07cf7d38afbdfb64d27ebba3519f53e824538eef` | 7 | 9 | `6213e82fe23ce3970be7962d68431e0f17903bd3` |
| `codex/atomic-vendor-partner-session-revocation-20261127` | `70078f63de95578befe9d75fa7e154d094ee4b14` | 839 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/membership-disable-durable-session-revocation-20261127` | `f5250dc514f72def1316857bb32fd77dbb992a1a` | 837 | 190 | `49da3a27bcbf6578707fc375585223d3f5024480` |
| `codex/worker-session-store` | `39da20bf4b057d91354da33d1826b21376659bae` | 3 | 8 | `651b3edc45803db6bd2fff5a0c914da281cb518a` |
| `codex/worker-api-origin-hardening` | `9db19d1492bb5258ad88c45c51a1cc64afc34347` | 2 | 14 | `0cd97f2836372dc1ab495c0718feb73c46d7b749` |
| `codex/worker-native-login` | `404cc9f6821fc2aa857767643a22d1effdabf324` | 23 | 5 | `844b43e158036f92c7ba70dda871f8fa6e41b03e` |
| `codex/worker-password-compatibility` | `fba8d5442172ed6ebfc0fd56409c4e288d8e0d8a` | 2 | 6 | `9eec0319f74ac692be08160dc9e5e212ae7a3e40` |
| `codex/worker-settings-api` | `f925c9a1d597daeda157b28dea551ab293c1205c` | 3 | 1 | `dc1c55e057bad5e3959deab03a0c4fb7a8de751d` |
| `codex/worker-team-read-routes` | `ac36fd512e2db97d886a910d26bec7ad79c15632` | 16 | 2 | `12140fa9835e581b6b1420c02e3e6257a7abf3e4` |
| `codex/worker-workspace-api` | `f3f9b3abb702a0760d4f95419a23ba6b1d82ac1a` | 4 | 3 | `a417fa537283ea4959e5bf259a9c57b60d063eabd` |

## Current integration dependency chain

- PR #188 current integration head: `4b2854eae152da686ae1b58abca71b7823a04d15`; base `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`; 364 ahead / 0 behind.
- PR #269: base #188's earlier head `dff287bc0527034171720f20397907ffa10b2061`; head `0094bb907267c2cee92581fab922dfeff2b967de`; 11 ahead / 0 behind that original base. Against current #188 it is 11 ahead / 7 behind, merge base `dff287bc0527034171720f20397907ffa10b2061`.
- PR #270: base #269 head `0094bb907267c2cee92581fab922dfeff2b967de`; head `218b33782eeb457b24fc6c09e953d2fc813ec9b4`; 3 ahead / 0 behind #269. Against current #188 it is 14 ahead / 7 behind, same merge base `dff287bc0527034171720f20397907ffa10b2061`.
- PR #268 duplicate-query guard: original base #188 head `dff287bc0527034171720f20397907ffa10b2061`; source head `259a5be999cb6883d19f430808d38001e7880509`; 4 ahead / 0 behind its original base. The reviewed four-file patch has been selectively ported to #188; source PR #268 remains open. Against the updated integration branch the source branch is 4 ahead / 7 behind from the same merge base.

No diverged branch was merged wholesale. The only stale branch search result was not treated as a zero-behind branch.
