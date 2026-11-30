# RecruitOS Platform Admin — global plan catalogue workflow

## Purpose

The Platform Admin console can create and revise draft plan versions, validate their terms, and publish an immutable version only after a separate business-owner approval record has been provisioned and verified. This is a global RecruitOS catalogue, not a tenant workspace override.

## Routes

- `GET /api/platform-admin/plan-catalogue` — list plans and versions, including only matching unused approval metadata.
- `POST /api/platform-admin/plan-catalogue/drafts` — create a new draft version.
- `PATCH /api/platform-admin/plan-catalogue/versions/{uuid}` — update a draft using `expectedRevision`.
- `POST /api/platform-admin/plan-catalogue/versions/{uuid}/validate` — validate draft fields and return the exact approval terms snapshot.
- `POST /api/platform-admin/plan-catalogue/versions/{uuid}/publish` — publish only with a matching independent approval record.

All routes require a durable session and an active `platform_admins` registry entry. Mutations require same-origin requests. New catalogue paths are Worker-reserved and fail closed while the existing Platform Admin Worker route flag is disabled; no Node/Render fallback is used for these new paths.

## Draft and version rules

- Plan IDs are lowercase slugs; versions are allocated monotonically per plan.
- Draft saves require an audit reason and UUID idempotency key.
- Updating a draft requires the current `draft_revision`; stale revisions return a conflict.
- At least one billing interval price is required. Amounts are stored as integer paise.
- Included AI credits, trial days, entitlements, public visibility and signup availability are bounded and validated server-side.
- `signup_enabled` cannot be true when `is_public` is false.
- Published and retired versions remain immutable under the existing plan-version trigger. Changes require a new draft version.
- No plans, prices, credit quantities, approvers or approvals are seeded by this migration.

## Independent business-owner approval gate

There is intentionally no application endpoint for creating approvers or approval records.

A trusted database owner must provision an active row in `recruitos_billing_business_owner_approvers` only after independently verifying the business-owner identity. After the owner approves the exact draft terms, the trusted operator provisions one row in `recruitos_billing_commercial_approvals` with:

- The exact `plan_version_id`.
- `approved_by_email` matching an active allowlisted business owner and different from the publishing platform admin.
- `approved_at` no more than 90 days old.
- A bounded approval reference.
- `approved_terms` copied from the validation response's exact `approvalTerms` JSON object.
- `evidence_sha256` containing the lowercase SHA-256 digest of the independently reviewed approval artifact.

The publish RPC locks and verifies the approval row, active approver, exact terms JSON, version identity, freshness and unused status in the same transaction. It consumes the approval record exactly once and records the publishing platform admin, reason, approver, reference and evidence digest in `platform_admin_audit_events`.

The application stores the evidence digest as a reference to the operator-reviewed artifact; it does not claim to cryptographically validate the underlying external document. No approval row or approver is currently provisioned, so publication must remain blocked.

## Safety and release gates

- All catalogue RPCs are source-only until disposable PostgreSQL replay/rollback is complete.
- Do not apply this migration to Production or shared stable Preview.
- Do not enable the Platform Admin Worker route flag until genuine Preview DB isolation and tenant isolation are proven.
- Do not publish any plan until commercial terms are explicitly approved and the exact approval record is independently verified.
- Cashfree remains sandbox-only and checkout remains blocked when no published signup-enabled plan exists.
