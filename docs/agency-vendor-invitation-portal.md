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
- A vendor account is denied authenticated API access unless its agency vendor record, partner relationship and vendor membership are all active. When an agency owner/admin changes a vendor record away from Active, the workspace update synchronizes partner/member/tenant membership status and revokes durable user sessions; reactivation restores membership but requires a fresh sign-in. Invitations can be revoked.
- Agency admins can manage invitations; vendor owner can invite recruiter/viewer users only to their own vendor relationship. Vendor recruiters can submit candidates; vendor viewers are read-only.
- The vendor portal must use a separate limited role, not reuse recruiter/admin roles.

## Draft database foundation
Migration `20261121261000_recruitos_vendor_invitation_foundation.sql` adds:
- agency-specific vendor partner relationship registry
- vendor members table
- vendor invitation table
- vendor role codes in tenant memberships and invitations
- service-role-only RLS policies
- atomic vendor invitation creation and acceptance RPCs

The migration is **draft and unapplied**. The acceptance RPC now locks and checks any existing tenant membership and refuses to convert an agency staff account into a vendor; it also requires a non-null authenticated app-user ID and matching invited email. Membership creation is race-safe: an existing vendor membership can be reactivated, while a concurrent membership insert fails on the tenant/user unique key rather than being rewritten as a vendor. Static migration regression tests cover these safeguards. A read-only staging verification script is available at `supabase/verification/tenant_sessions_vendor_security.sql`. API routes and an agency-side invitation management panel are connected to the Vendor directory. Agency admins can create invitations with vendor roles, view invitation history, and revoke pending invitations; when email delivery is unavailable, the UI exposes the one-time token and acceptance link for secure manual sharing. The restricted vendor portal now lists only requirements explicitly shared by the agency, supports consent-confirmed candidate submissions, and shows vendor-specific submission statuses. Agency admins can review submissions, update status with a note visible to the submitting vendor, and explicitly import accepted profiles into the agency Candidates pipeline. Import maps vendor attribution and submission history; the reviewer can optionally set an ownership-valid-until date, otherwise ownership remains unclaimed. Authenticated vendor API requests also re-check active vendor record, partner and membership state. Changing the agency Vendor record away from Active synchronizes durable partner/member/tenant membership state and revokes each vendor member’s durable sessions; reactivation requires a fresh sign-in.

## API/UI implementation backlog
1. Synchronize existing workspace Vendor records into `platform_tenant_vendor_partners` without inventing identities; reconcile by tenant + existing vendor record ID.
2. Agency Vendor directory: invitation panel supports contact email + vendor role, invitation history, pending-invitation revocation, expiry status, and audit; a fresh invitation can be created after the prior pending invite is revoked or expires.
3. Vendor invite acceptance: validate token, create vendor-specific account/member, tenant context, vendor-partner association, session; recover safely if session/audit persistence fails.
4. Vendor portal: implemented for shared requirements, consent-confirmed candidate submissions, vendor-specific submission history and status visibility. No unrestricted agency candidate/vendor list is exposed. Optional PDF/DOC/DOCX CV upload (15 MB maximum) now uses the existing tenant-keyed AES-GCM encrypted private-file storage adapter; only the submitting vendor relationship and agency owners/admins can download the file; agency owners/admins can permanently remove the encrypted attachment from the review queue. Candidate-specific two-way messages are available to the submitting vendor relationship and agency owners/admins; vendor viewers remain read-only. Messages are tenant/vendor scoped, length-limited and trigger in-app notifications to the other side.
5. Agency-side review queue is implemented with status, vendor-visible review notes, candidate-specific messages, and an explicit Import to Candidates action. Import links the vendor submission to the agency candidate record, carries vendor attribution and submission history, and accepts an optional ownership-valid-until date. Duplicate protection blocks an existing agency candidate with conflicting vendor attribution and enforces a tenant + requirement + normalized candidate-email digest unique key across vendors; consent confirmation and timestamp are mandatory.
6. Vendor owner team invitations are implemented for vendor recruiter and read-only viewer roles, scoped to the owner’s own vendor partner; agency admin retains control of the overall vendor relationship.
7. Static regression coverage now asserts tenant/vendor scoping, active vendor membership, explicit requirement sharing, consent, duplicate checks, service-role-only RLS and agency-only review. Runtime PostgreSQL cross-tenant/vendor-to-vendor tests, revoked/expired/replayed tokens, email mismatch, disabled vendor, and membership/session revocation still require staging validation.

## Status
The schema foundation, agency invitation controls, restricted vendor portal, vendor-owner team invitations, candidate submission API/UI, encrypted CV upload/download, agency review queue, candidate-to-pipeline import, optional ownership validity, candidate-specific two-way messages, duplicate guards and static security tests are committed on the tenant-isolation draft branch. Live PostgreSQL cross-tenant/vendor-to-vendor security and concurrency validation remain incomplete. All vendor migrations are draft and unapplied; review and apply them only on an isolated non-production Supabase branch after the earlier tenant foundation has been reconciled. Do not deploy or apply any draft migration to production.
