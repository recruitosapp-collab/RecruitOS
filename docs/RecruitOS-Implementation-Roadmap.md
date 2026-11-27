# RecruitOS Implementation Roadmap

## SaaS backend foundation — current branch implementation
- [ ] Agency vendor portal: draft registry/member/invitation schema added (migration `20261121261000_recruitos_vendor_invitation_foundation.sql`; unapplied); agency-side invite/list/revoke panel, shared acceptance support, restricted vendor portal, opt-in shared requirements, consent-confirmed candidate submission, tenant + requirement + email-digest duplicate guard, agency review queue, vendor-visible review notes, candidate-specific two-way messages, explicit import into the agency Candidates pipeline with optional ownership-valid-until, and review notifications are coded. Vendor record, partner and membership must all be active on every authenticated vendor API request. Live PostgreSQL cross-vendor authorization tests, migration validation and CI verification remain; optional PDF/DOC/DOCX CV attachments use tenant-keyed encrypted private storage, candidate-specific two-way messaging is enabled for vendor members and agency admins, reviewed submissions can be imported into the agency Candidates pipeline with vendor attribution, and agency vendor suspension synchronizes memberships and revokes durable sessions.

- [x] Frontend startup, login, workspace/settings persistence now safely handles non-JSON API responses and HTTP 429 rate limits with a readable retry message instead of a JSON parse crash; added shared API response/error parsing.
- [x] Cloudflare Worker and browser API wrappers validate response bodies (not just content-type), convert malformed/plain-text/HTML errors and rate-limit responses into JSON, preserve `Retry-After`, map non-JSON 2xx responses to HTTP 502, and pass through no-content responses.
- [x] Platform Admin sign-in and initial setup-code attempts are rate-limited per IP and by separate endpoint scope (8 attempts per 60-second window); tenant login throttling also returns `Retry-After`, and successful authentication clears the corresponding counter; throttle maps are bounded.
- [x] Tenant auth-state memory cache is bounded (1,000 tenant states) and evicts least-recently-used inactive tenant contexts; active contexts are protected during concurrent requests.

- [x] Tenant request context and tenant-scoped auth/session state foundation.
- [x] Platform tenant registry, owner provisioning reservation/finalization, and draft schema reconciliation migrations.
- [x] Team-member create/update/deactivate/remove now synchronizes platform membership rows; API rolls back local user changes when membership synchronization fails.
- [x] Tenant invitation API: list/create/revoke; one-time random invitation token with SHA-256 digest persistence; seven-day expiry; atomic invitation acceptance RPC; invited email enforced; tenant must be active; accepted user is provisioned in tenant-local auth state and receives a session.
- [x] Seat reservation and membership synchronization are serialized by tenant-row locks; pending invites reserve seats and direct member creation/reactivation uses atomic membership RPCs.
- [x] Tenant creation atomically creates a 14-day trial subscription through a service-role RPC.
- [x] Platform Admin plan/status/billing-email updates synchronize tenant and subscription records atomically; plan downgrades that exceed active/reserved seats are rejected.
- [x] Platform Admin plan catalog supports create, update, activate/deactivate, and safe seat-limit changes; deactivation is blocked while tenants remain assigned.
- [x] Plan catalog includes Free/Starter/Growth/Professional/Enterprise pricing, annual pricing, active-job/candidate limits, and feature flags; workspace additions enforce job and candidate caps while allowing grandfathered over-limit records. See `docs/RecruitOS-SaaS-Plan-Catalog.md` for the catalog and credit costs.
- [x] Platform Admin audit and usage-summary endpoints expose tenant/subscription counts, plan distribution, active seats, invitations, and monthly AI credits.
- [x] Tenant in-app notification inbox, read/unread APIs, team-member/invitation lifecycle notification events, unread badge refresh on workspace startup and window focus.
- [x] Tenant owners can submit/cancel plan-change requests; Platform Admin can review/approve/reject them. Approval is recorded separately from payment and activation.
- [x] Tenant request authorization resolves plan, subscription, seat limit, storage limit, and AI credit entitlement metadata.
- [x] Tenant subscription/usage endpoint reports seats, pending invitations, AI usage, storage, active jobs, candidates, limits, and feature entitlements.
- [x] Tenant request middleware applies consistent security headers to success/error paths, blocks expired/inactive subscription workspaces from normal tenant APIs while leaving subscription/billing recovery endpoints reachable, and rejects missing tenant context whenever cloud persistence is enabled.
- [x] AI Suite routes are blocked when the tenant plan/subscription does not include AI.

### Security follow-up — draft, not applied
- Durable session creation now requires an active tenant and active membership under tenant-first row locks (migration `20261121266000_recruitos_tenant_session_membership_guard.sql`).
- Membership synchronization now uses a pinned SECURITY DEFINER search path and retains tenant-first row locking (migration `20261127080000_recruitos_membership_sync_search_path_hardening.sql`).
- Both changes are review artifacts only. PostgreSQL execution, cross-tenant runtime authorization, and two-session race tests remain pending because isolated Supabase staging is unavailable.
