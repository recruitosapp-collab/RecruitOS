# Worker request-scoped tenant selection

## Purpose

The Worker previously created every tenant repository from the deployment-wide
`RECRUITOS_TENANT_ID`. That is a safe single-tenant default, but it cannot
select a different agency for each request. This change adds an opt-in request
tenant selector without treating a client-supplied tenant ID as authorization.

## Request contract

- Header: `X-RecruitOS-Tenant-ID`.
- Feature flag: `RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED=true`.
- The header value must be a valid UUID. It is trimmed and normalized to
  lowercase before it becomes repository context.
- If the header is absent, the Worker keeps the configured
  `RECRUITOS_TENANT_ID` as the backwards-compatible production default.
- An explicitly supplied invalid header is rejected with HTTP 400 and
  `INVALID_TENANT_SELECTOR`; it never falls back to the default tenant.
- If the feature flag is absent or not exactly `true`, an explicit selector is
  rejected with HTTP 403 and `TENANT_SELECTION_DISABLED`.

## Authorization boundary

The header is only an untrusted tenant selector. It does not grant access to
that tenant. The selected tenant is resolved once at the start of each API
request and passed to every tenant-backed Worker repository created for that
request, including workspace stores, durable sessions and encrypted private
documents. Existing route handlers must still validate the session in that
tenant and load the active user from the same tenant's store before returning
protected data.

A token belonging to tenant A therefore cannot authenticate a request selected
for tenant B: the durable session lookup is filtered by tenant B and the
tenant-B user store must contain the session's user. PostgreSQL RLS and
server-side authorization remain required; this adapter boundary is not a
replacement for them.

## Login throttling boundary

Worker-native failed-login throttling is keyed by the normalized request tenant
UUID plus the source IP. A burst of failed attempts against one agency therefore
does not consume another agency's in-memory attempt budget, even when both
requests originate from the same IP. Successful login clears only that tenant/IP
bucket.

This counter is isolate-local, best-effort state. It is not globally coordinated
across Cloudflare isolates or points of presence and may reset when an isolate
is evicted. It does not replace a Cloudflare distributed rate-limiting rule or a
tenant-keyed Durable Object for production-grade brute-force controls.

## Durable session response integrity

The Worker session repository is constructed from the request's already-resolved
tenant UUID. Session lookup remains filtered by both that tenant and the
SHA-256 digest of the HttpOnly cookie. The adapter also selects and independently
checks the returned `tenant_id` and `token_hash`; a row that does not match
both values is rejected before its user ID can be used for authentication.

Returned user IDs must be valid UUIDs, and the expiry must be a valid future
timestamp relative to the same request-time check used in the PostgREST filter.
Tenant UUIDs are normalized to lowercase before reads, creates and revocations.
The raw session token is never selected from or persisted to the database.

These checks are defense in depth around the tenant-scoped query. They do not
replace PostgreSQL RLS or real two-tenant staging verification; the service-role
credential bypasses ordinary RLS policies, so adapter-level scope checks remain
important.

## Workspace and ledger response integrity

The Worker tenant-store repository normalizes the request-scoped tenant UUID once and reuses it for workspace filters, writes, deletes, and tenant-bound RPC arguments. A tenant ID from a cookie or request body is never substituted for this closed-over repository context.

Workspace reads select `tenant_id,store_key,payload` and verify both returned scope columns before exposing the payload. AI credit-ledger reads retain the tenant filter and reject the entire response if any returned row has a different or missing `tenant_id`, before mapping entries into a backup/export shape.

These adapter checks are defense in depth around service-role PostgREST access. They do not replace PostgreSQL RLS, tenant-aware RPC authorization, or disposable two-tenant database verification.

## Routes that cannot use the selector

- One-time owner setup (`POST /api/auth/setup`) remains pinned to the configured tenant because it uses a shared one-time setup credential; tenant onboarding must use a separately authorized provisioning flow.
- Preview always uses `RECRUITOS_PREVIEW_TENANT_ID`; any selector header is
  rejected with HTTP 403. The checked-in Preview database URL remains empty
  and tenant-backed Preview routes remain disabled.
- Platform Admin authentication remains pinned to the configured administrator
  tenant. A selector header is rejected with HTTP 400 so a caller cannot change
  the tenant used to authenticate the administrator.
- Cashfree webhook requests cannot choose a tenant from an unsigned header.
  They remain pinned to the configured default tenant until a verified payment
  reference can resolve the owning tenant safely.

## Rollout status and manual validation

The feature flag is explicitly `false` in both Wrangler Preview and production
variables. Do not enable it until all of the following are complete:

1. The browser/API client sends the selected agency UUID on every tenant-scoped
   request after the user chooses an agency.
2. A disposable Supabase staging project contains two independent tenants,
   users, memberships and durable sessions.
3. Verify tenant-A session + tenant-A header succeeds.
4. Verify tenant-A session + tenant-B header is rejected before tenant-B data
   is returned; repeat in the opposite direction.
5. Verify concurrent tenant-A and tenant-B requests do not share repository
   context or payloads.
6. Verify malformed selectors, disabled selector rollout, Preview overrides,
   Platform Admin overrides and Cashfree webhook overrides are rejected before
   any Supabase request.
7. Verify RLS and RPC permissions independently with anon/authenticated roles;
   service-role adapter tests alone do not prove RLS.
8. Only then enable the selector flag in a non-production environment and
   perform signed-in browser/API verification.

No migration is required for the selector itself. No shared or production
database was modified for this change.
