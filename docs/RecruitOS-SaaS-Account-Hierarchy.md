# RecruitOS SaaS Account Hierarchy

## Product account types

### Platform Admin (RecruitOS internal)
- Operates the RecruitOS SaaS platform, not an agency's recruitment workspace.
- Manages tenant/workspace registry, plan/subscription state, credit usage, platform configuration, support access and audit trail.
- Platform Admin identity is allowlisted through server-side `RECRUITOS_PLATFORM_ADMIN_EMAILS`; customer signup must never grant this role.
- Platform-admin access to customer data should be explicit, time-limited where practical, and audited.

### Agency / Company Owner (customer)
- Owns exactly one tenant/workspace by default; future support for multiple workspaces must be explicit.
- Manages agency profile, billing, plan, team members, roles, data exports, retention settings and workspace settings.
- Cannot access platform-level tenant registry, pricing controls, platform credits, or other customers' data.

### Team users
- Belong to a tenant through membership records.
- Roles and permissions are tenant-scoped and owner-managed.
- Recruiter, recruitment manager, account manager, finance manager, operations, vendor users and viewer permissions are evaluated within the tenant.
- Users must not gain cross-tenant access by changing IDs or request payloads.

## Signup and provisioning

1. RecruitOS Platform Admin account is provisioned through protected first-run bootstrap (production requires setup token and allowlisted platform-admin email).
2. Platform Admin creates/approves a tenant, assigns plan and initial entitlements.
3. Tenant Owner receives an invite/activation flow and sets their own credentials.
4. Tenant Owner invites team members and assigns tenant roles.
5. All tenant data requests resolve tenant context from the authenticated membership/server session. Client-provided tenant IDs are hints only and must not authorize access.

## Data isolation requirements

- Tenant registry separate from tenant data.
- Membership model: user ID, tenant ID, role ID, status, created/updated timestamps.
- Every tenant-owned row/table includes tenant ID and composite unique keys where appropriate.
- RLS policies enforce tenant boundaries; service-role access must always include server-validated tenant scope.
- Private files must be tenant-prefixed and authorization checked before download.
- Sessions and audit events must include tenant context (platform events may have null tenant).
- Plans, subscriptions, invoices, credits, usage and limits are tenant-scoped; platform-level billing records are controlled by Platform Admin.
- No hard-coded/default tenant ID in production.
- Separate preview/staging database/project or isolated tenant; never bootstrap test accounts against production tenant data.

## Migration sequence

1. Build platform tables: tenants, users/identity mapping, memberships, plans, subscriptions, entitlements, credit ledger, platform audit events.
2. Establish a tenant-context resolver from authenticated membership and make API authorization fail closed.
3. Migrate existing workspace stores and document metadata to tenant-aware schema/storage.
4. Add Supabase RLS and automated cross-tenant denial tests.
5. Add Platform Admin console and tenant provisioning.
6. Add customer signup/invite and Agency Owner onboarding.
7. Validate with two synthetic tenants plus Platform Admin before production data migration.
8. Migrate existing RecruitOS workspace only after backup, mapping and rollback plan are reviewed.

## Current implementation boundary

The current API still uses a fixed tenant ID in `server/cloudStore.js` and stores a whole workspace in per-tenant JSON payloads. The Platform Admin allowlist/bootstrap identity guard is an initial safeguard, **not multi-tenant isolation**. Do not create a customer account or upload real agency/candidate data until the tenant-isolation foundation is complete and verified.
