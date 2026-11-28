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


## Deployment evidence

- RecruitOS Cloudflare account: `580d769765b42c5eded0b415a5e7ea02` (the only account exposed by the dedicated RecruitOS Cloudflare connection).
- Script upload accepted on 2026-11-28 at `03:38:13Z`; Cloudflare reported startup time 4 ms.
- Deployment ID: `b8c675d4-b9d6-4323-a058-1ce87f320358`.
- Version ID: `ac6e1342-fb2c-422d-97de-d98613d19d3b`.
- Version tag: `279aa608d4f747b38161ca224ea1a810`.
- 19 JavaScript modules uploaded; `nodejs_compat` enabled; no bindings or secrets.
- workers.dev enabled and Preview URLs disabled.
- Direct HTTP invocation from the available web and Cloudflare execution clients was rejected before reaching the Worker (HTTP 403). The temporary `* * * * *` Cron schedule was accepted, but the Observability events/invocations queries returned no matching execution. The schedule was then removed and the schedules API verified an empty list.
- **Result:** upload/deployment and module compilation are verified; the six route scenarios have not been observed executing at the Cloudflare edge and are not reported as passed.
