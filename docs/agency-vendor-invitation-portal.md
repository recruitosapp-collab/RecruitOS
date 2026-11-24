# RecruitOS Agency Vendor Invitation & Portal

## Product rule
RecruitOS customers are recruitment agencies. Agency owners/admins empanel external recruitment vendors and invite vendor users; there is no public vendor signup. Vendor access is bound to one agency tenant and one vendor relationship. A vendor working with multiple agencies receives separate memberships and authorization scopes.

## Hierarchy
- RecruitOS Platform Super Admin (Recruzant)
- Agency tenant / agency owner-admin
- Agency internal team (members invited by agency)
- Empanelled vendor partner (invited by agency)
- Vendor team members (invited by vendor owner/admin only after that capability is enabled)

## Security invariants
- Invitation tokens are random, one-time, expiry-limited, and stored only as SHA-256 digests.
- Invitation acceptance checks email, tenant, vendor relationship, status, and expiry atomically.
- Vendor users must never receive broad access to agency Candidates, Requirements, CRM, Finance, Documents, or all Vendors rows; even their own vendor record must be field-allowlisted to avoid leaking commission, payout, bank, or internal notes.
- Vendor data queries must be filtered by tenant_id AND vendor_partner_id server-side; never trust a vendor ID from the browser.
- Suspension/removal revokes vendor membership and sessions; invitations can be revoked.
- Agency admins can manage invitations; vendor owner can only manage users attached to their own vendor relationship after vendor-team management is enabled.
- The vendor portal must use a separate limited role, not reuse recruiter/admin roles.

## Draft database foundation
Migration `20261121261000_recruitos_vendor_invitation_foundation.sql` adds:
- agency-specific vendor partner relationship registry
- vendor members table
- vendor invitation table
- vendor role codes in tenant memberships and invitations
- service-role-only RLS policies
- atomic vendor invitation creation and acceptance RPCs

The migration is **draft and unapplied**. The acceptance RPC now locks and checks any existing tenant membership and refuses to convert an agency staff account into a vendor; it also requires a non-null authenticated app-user ID and matching invited email. Membership creation is race-safe: an existing vendor membership can be reactivated, while a concurrent membership insert fails on the tenant/user unique key rather than being rewritten as a vendor. Static migration regression tests cover these safeguards. A read-only staging verification script is available at `supabase/verification/tenant_sessions_vendor_security.sql`. API routes and an agency-side invitation management panel are now connected to the Vendor directory. Agency admins can create invitations with vendor roles, view invitation history, and revoke pending invitations; when email delivery is unavailable, the UI exposes the one-time token and acceptance link for secure manual sharing. The vendor-facing portal and candidate submission workflow remain incomplete.

## API/UI implementation backlog
1. Synchronize existing workspace Vendor records into `platform_tenant_vendor_partners` without inventing identities; reconcile by tenant + existing vendor record ID.
2. Agency Vendor directory: invitation panel supports contact email + vendor role, invitation history, pending-invitation revocation, expiry status, and audit; a fresh invitation can be created after the prior pending invite is revoked or expires.
3. Vendor invite acceptance: validate token, create vendor-specific account/member, tenant context, vendor-partner association, session; recover safely if session/audit persistence fails.
4. Vendor portal: only shared requirements, candidate submission form, submission status, communications and vendor-specific metrics. No unrestricted agency candidate/vendor list.
5. Agency-side candidate submission review and ownership/deduplication, preventing duplicate submissions and respecting candidate consent/retention.
6. Vendor owner team invitations (optional later): vendor owner can invite team users only to their vendor partner; agency admin can suspend/remove all vendor users.
7. Test tenant cross-isolation, vendor-to-vendor isolation, revoked/expired/replayed tokens, email mismatch, disabled vendor, role restrictions, duplicate candidate submission and membership/session revocation.

## Status
The schema foundation and agency-side invitation API/UI are committed on the tenant-isolation draft branch. Vendor-facing portal pages, candidate submission workflow, vendor-team invitation capability, and end-to-end security tests remain incomplete. Do not deploy or apply the migration until these are implemented and validated in a non-production Supabase environment.
