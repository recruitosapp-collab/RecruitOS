# RecruitOS Cloudflare-native migration audit

Date: 2027-01-02
Repository: recruitosapp-collab/RecruitOS
Target: existing `main` branch

## Verified current-main baseline

The current `worker.js` handles native Cloudflare routes for:
- Authentication/session
- Private documents
- Workspace
- Team read operations
- Settings

The Worker still contains a legacy API proxy fallback to `https://recruitos-api.onrender.com` for API paths when no configured origin overrides it. Preview hosts use `RECRUITOS_PREVIEW_API_ORIGIN`.

The current Worker does not import or register the AI generation, Gemini model discovery, AI credit/billing, Cashfree billing, or AI resume extraction route modules identified in the supplied historical branch snapshots.

## Historical source audit

The supplied source/config snapshots contain separate implementations for:
- Gemini/AI generation and model discovery
- AI credit reservation and billing reads
- Cashfree billing lifecycle
- Resume text extraction
- Interview requirement/status synchronization
- Candidate consent and local-AI matching

These snapshots are not a single compatible release. Their Worker entrypoints differ in imports, route registration, environment flags, and supporting modules. They must not be copied wholesale over the current Worker.

## Integration gates

Before enabling any additional native route:
1. Confirm every imported module exists on current `main` and its imports resolve.
2. Reconcile package dependencies and runtime compatibility.
3. Confirm the complete ordered Supabase migration chain is present and applied in the intended environment; source files alone do not prove migration application.
4. Verify tenant scoping, authenticated session checks, candidate consent, idempotency, and credit reserve/settle/release behavior where applicable.
5. Keep feature flags disabled until the route has passed focused tests and end-to-end preview checks.
6. Run the full test suite, production build, and lint on the integrated tree.
7. Verify the stable Cloudflare preview before changing fallback behavior.

## Safe implementation order

1. AI credit ledger/reservation foundation and tenant isolation.
2. Consent and entitlement/plan snapshot checks.
3. Gemini generation and authenticated model discovery.
4. Resume extraction (validate Worker-supported formats separately; do not assume PDF/DOCX parity).
5. Cashfree billing/subscription lifecycle.
6. Interview lifecycle synchronization; do not describe this as AI voice/video interviewing unless that capability is separately implemented and tested.

## Current status

This commit records the verified integration baseline and safety gates only. It does not enable new AI/billing routes, alter production routing, remove the Render fallback, or claim that historical branch migrations have been applied. Those code changes require dependency reconciliation and full validation first.
