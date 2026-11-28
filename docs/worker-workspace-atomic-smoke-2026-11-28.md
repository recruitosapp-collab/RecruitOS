# Worker generic workspace atomicity preview — 2026-11-28

Worker: `recruitos-workspace-atomic-smoke-20261128-r11`

The preview harness imports the committed `worker-api/workspaceRoutes.js` and its local dependency graph. It uses only synthetic in-memory users, roles, workspace records and a fake atomic repository. It has no Supabase, R2, D1, KV, production secret or Render binding.

Scenarios:
1. Generic workspace snapshot + audit uses one atomic repository call.
2. Missing atomic adapter fails closed (HTTP 503) with no separate write.
3. Optimistic conflict returns HTTP 409 and preserves the current snapshot.
4. RPC failure returns HTTP 503 with no non-atomic fallback.
5. No-op update uses compare-and-swap and appends no audit.
6. Cross-origin write is rejected before persistence.

The scheduled handler emits a structured `RECRUITOS_WORKSPACE_ATOMIC_SMOKE` event for Cloudflare Observability. Deployment acceptance alone is not a runtime pass; record edge execution only after a direct HTTP response or a scheduled invocation/log is observed.

The SQL migration is source-only and unapplied. No production Worker or Supabase configuration is changed by this preview.
