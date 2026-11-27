# RecruitOS Submission and Pipeline Registry Read API

The authenticated GET /api/workspace route accepts view=submissions in Node compatibility and Cloudflare Worker. It requires Candidates module permission and plan entitlement; the browser cannot choose a tenant.

Filters: q, stage, source, candidateId, requirementId, clientId, recruiterId, vendorId, dateFrom, dateTo, page and pageSize. Page size is 1–50 (default 25), offset is capped at 500,000, search at 120 characters, source at 80, and record IDs at 128.

Rows include submission identity, candidate/requirement/client summaries, recruiter/vendor IDs, source, current stage, server timestamps and actor attribution, and the latest 20 append-only pipeline events. Candidate contact details are not projected.

Migration 20261128033000_recruitos_submission_registry_read_api.sql adds tenant-prefixed indexes and the service-role-only recruitos_list_submission_registry RPC. It pins search_path to pg_catalog, pg_temp, locks agency/workspace in shared mode, verifies exact candidate/requirement/submission/event projection coverage and performs no mutation. An incomplete projection returns an explicit empty marker; the API may then use only the complete validated workspace compatibility register. Missing RPC, malformed data, duplicate IDs, orphan requirements or database errors return a safe 503.

Focused tests:
node --test server/submissionRegistryQuery.test.js server/submissionRegistryReadMigration.test.js worker-api/submissionRegistryReadRoute.test.js worker-api/submissionRegistryAdapter.test.js

Required before release: full Node tests/build/lint, disposable PostgreSQL migration replay/query plan/rollback/concurrency, and signed-in two-tenant Worker E2E. Do not apply to shared Supabase before disposable staging passes.
