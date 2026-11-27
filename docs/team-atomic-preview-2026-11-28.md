# RecruitOS Worker team/audit runtime smoke — 2026-11-28

This isolated Workers.dev script imports the exact committed `worker-api/teamReadRoutes.js`, `readJsonBody.js`, `passwordAuth.js` and entitlement modules from PR #177. It uses synthetic in-memory repository/session adapters only.

Scenarios:
1. Owner role create writes role + audit through the atomic repository contract.
2. User create executes the existing scrypt password-hash path in the Cloudflare runtime and appends audit through the atomic repository contract.
3. User deactivation exercises the membership-trigger contract; the route does not issue a second session-revoke request.
4. Optimistic role conflict returns 409 without changing the snapshot.
5. Audit-RPC failure returns 503 without partially changing role/audit state.
6. Non-owner role mutation is denied.
7. Unauthenticated team access is denied.
8. Oversized JSON is rejected before persistence.

The in-memory adapters model the transaction boundary; they do **not** execute PostgreSQL or prove the new SQL migration. No Supabase binding, production secret, tenant data or Render upstream is present. The preview is not the production application Worker.


## Deployment record

- RecruitOS Cloudflare account: the separate account authenticated as `recruitos.app@gmail.com`.
- Worker: `recruitos-team-atomic-runtime-smoke-20261128-r11`.
- Deployment ID: `5d24687207f742ce89b655e2e244004a`.
- Version ID: `5d246872-07f7-42ce-89b6-55e2e244004a`.
- `workers.dev` enabled; Preview URLs disabled.
- Compatibility date: `2026-11-19`; no bindings, Supabase credentials, production secrets, or Render upstream.
- The Worker upload and deployment were accepted by Cloudflare. The script contains the committed route handler and uses synthetic in-memory repositories.

## Runtime verification result

- A direct HTTPS request from the available execution environment was blocked before reaching the Worker with `403 Forbidden: requests ... are not allowed`.
- Cloudflare Observability queries for the Worker over the inspected one-hour window returned 0 events, 0 request records and 0 invocation records.
- A separate public-web open attempt also reported the workers.dev URL inaccessible.

Therefore the preview deployment is verified, but the eight handler scenarios have **not** been executed on the edge. The harness is deployed and ready for an allowed external HTTP invocation. This is not the full RecruitOS application Worker and does not prove PostgreSQL RPC behavior.
