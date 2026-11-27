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
