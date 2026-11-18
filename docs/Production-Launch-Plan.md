# RecruitOS Production Launch Plan

Status: preparation only. No production services or user data have been changed.

## Current state verified

- The app is a Vite/React front end with a custom Node HTTP API.
- The API persists workspace, users, sessions, roles, settings, audit events, and document metadata as local JSON files.
- Private files and the encryption key live under the local data directory. Sessions are process-local as well as persisted.
- The API listens on 127.0.0.1, and production has no configured static-file hosting, database, object storage, bootstrap secret, or health/readiness policy.
- The local data directory contains saved workspace files. It must stay out of Git and must not be uploaded during staging setup.
- Render account access is available, but its workspace currently has no services.
- Supabase project RecruitOS is verified as ACTIVE_HEALTHY in Mumbai and linked to recruitosapp-collab/RecruitOS. The production branch currently has no migrations or public tables. Cloudflare's active connector still reports the Primary account, although a separate RecruitOS account is shown as connected in account settings.

## Recommended deployment shape

- Render: one Node web service for the API and built front end, initially on a Render-provided URL.
- Supabase: PostgreSQL for business data, Auth for identity/session lifecycle, and a private Storage bucket for candidate and agreement files. Every business table and file path must be tenant-scoped and protected by RLS/policies.
- Cloudflare: DNS and edge proxy only after the correct RecruitOS account and domain zone are verified. Do not expose the local development API directly.
- GitHub: CI checks on pull requests and main. Deployment stays manual until staging passes the release gates.

This recommendation is contingent on verifying that the intended Supabase project is healthy and confirming the service plans before creating billable resources.

## Work sequence and release gates

### 1. Repository safety and repeatable checks

- Keep changes on a separate branch.
- Run tests, build, and lint before each release candidate.
- Add CI that runs the same checks without secrets.
- Keep data/, local env files, keys, service-role credentials, and real CVs excluded from commits.

Gate: clean tracked diff with all three checks green.

### 2. Production persistence and identity

- Finalize agency membership and tenant-aware schema from the database blueprint.
- Migrate API reads/writes from JSON files to PostgreSQL transactions, with tenant_id enforced in every query and by database RLS.
- Replace local password/session setup with a verified production identity flow; prevent an unauthenticated visitor from claiming the first owner account.
- Move documents to private object storage with tenant-scoped authorization, short-lived downloads, retention review, and a deliberate key-management model.
- Add an idempotent, validated import path. Preserve the local data directory as the recovery source until migration is explicitly approved and reconciled.

Gate: two-agency isolation tests; owner/recruiter role tests; document access tests; session expiry/revocation tests; import/export and restore drill.

### 3. Staging

- Create or verify a dedicated RecruitOS Supabase project in the intended organization and Mumbai region.
- Apply reviewed, versioned migrations; enable RLS and storage policies; inspect Supabase security advisors.
- Link a Render staging service to the GitHub repository. Store secrets only in Render/Supabase dashboards, never in Git or chat.
- Use a fresh empty staging database and synthetic records only. Do not copy local users, clients, candidates, CVs, agreements, or invoices.
- Verify login, all core modules, upload/download/delete authorization, backups, logs, HTTPS, and restart behavior.

Gate: staging smoke checklist passes and no cross-tenant reads/writes are possible.

### 4. Production launch

- Confirm domain ownership and the intended Cloudflare account; start with the Render URL if domain setup is not ready.
- Confirm any paid plan or usage charge before provisioning it.
- Create production resources separately from staging, add secrets directly in provider dashboards, and deploy a reviewed release.
- Start with an empty production workspace. Import local records only after the owner explicitly approves the data transfer and a backup/restore plan is tested.
- Monitor health, error logs, backups, storage limits, and account access after launch.

Gate: owner can create the first account safely; production smoke tests pass; backup restore is demonstrated; rollback path is documented.

## Current blockers before a safe online deployment

1. The application still uses local-file persistence and process-local session state, so deploying the current build would risk data loss or inconsistent sessions.
2. Supabase is healthy but has no schema yet. Build and validate the app migration before applying any schema to this production project.
3. Cloudflare's active connector identity does not yet match the RecruitOS account; DNS cannot be safely configured until that is resolved.
4. The local data directory contains private records. It will remain local unless a separate data migration is explicitly authorized.
5. Any paid provider plan must be reviewed before provisioning.

## Explicitly out of this preparation

- No external services created or modified.
- No DNS changes or public deployment.
- No local data or secrets copied to GitHub, Render, Cloudflare, or Supabase.

