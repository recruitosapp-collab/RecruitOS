# RecruitOS Continuous Execution Handoff

Last verified: 2026-11-30 18:24 IST (Asia/Kolkata)
Scope: RecruitOS only
Repository: `recruitosapp-collab/RecruitOS`
Working branch: `codex/candidate-intake-cv-bulk-281`
PR: [#282](https://github.com/recruitosapp-collab/RecruitOS/pull/282)
PR base: `codex/recruitos-clean-consolidation-20261129` (`cd1b014badfa050fdf91e8ed2acec613d41e069b`)
PR head at start of this run: `41c9a595ff0a56481dfa99281d6e93249ec5b715`
Latest head after this run: `3e9e94135c3a299d8bc1688619b4fd24e257f909`

## Verified state

- PR #282 remains open and Draft. GitHub currently reports `mergeable: false`; do not merge or mark ready. Issue #281 remains open.
- Existing intake supports PDF, DOCX, RTF and UTF-8 TXT CV extraction; CSV and XLSX bulk import; editable review/mapping; row validation; duplicate checks; active recruiter/vendor assignment checks; explicit confirmation; private CV linking; and partial-failure reporting.
- `src/candidateBulkImport.js` still explicitly rejects legacy binary BIFF8 `.xls` with a conversion message. Do not describe `.xls` as supported.
- `package.json` still has no Excel/BIFF parser dependency. `worker-api/dataMigrationFormats.js` handles XLSX ZIP/XML, not BIFF8.
- `server/candidateIntake.test.js` still contains the regression test expecting legacy binary XLS rejection.
- Branch-scoped Cloudflare Preview build and deployment succeeded for commit `41c9a595` on 2026-11-30 at 12:10 UTC. Preview URL: `https://codex-candidate-intake-cv-bulk-281-recruitos.recruitos-app.workers.dev`. This does not establish database isolation: Preview and Production share Supabase, so no write-capable E2E or data mutation was performed.
- No isolated Preview Supabase database has been proven. No migrations, RLS changes, shared Supabase writes, Production changes, DNS, credentials, Render or paid resources were touched.

## BIFF8 parser evaluation

- `tabularjs@2.2.0` is a plausible candidate: MIT license, release dated 2026-10-29, advertised BIFF8 `.xls` support, 540 automated tests, and documented CFB allocation/sector-chain protections. Its documentation also says truncated `.xls` input may return the portion that was readable. RecruitOS must independently reject incomplete/partial workbooks. The exact parser source/artifact could not be downloaded and audited in this environment, so it is not approved or installed.
- SheetJS Community Edition `0.20.3` is Apache-2.0; its official docs identify the CDN tarball as authoritative and recommend vendoring. The public npm `xlsx` package is stale at `0.18.5`. The exact official tarball/source could not be fetched and integrity-pinned here, so it is not approved or installed. Do not use `xlsx@0.18.5`, republished forks, or runtime CDN imports.
- Source-level audit remains a hard gate: inspect CFB FAT/DIFAT/MiniFAT chain bounds and cycle detection, BIFF record lengths/EOF handling, allocation behavior, and partial/truncated-file behavior before integration.

## Fixtures added

- `server/fixtures/candidate-intake-biff8-fixtures.js`: compressed synthetic valid BIFF8 workbook plus malformed CFB MiniFAT self-loop and malformed BIFF BOF length fixtures.
- `server/candidateBiff8Fixtures.test.js`: three fixture-integrity tests; they validate the fixture structure only and do not claim a production parser has passed the files.
- `server/fixtures/CANDIDATE_INTAKE_BIFF8.md`: generation provenance, hashes, parser evaluation and acceptance gates.
- Positive workbook was generated with LibreOffice 25.2.3.2, round-tripped to XLSX, and read back with openpyxl as two synthetic candidate rows.
- Malformed CFB fixture points MiniFAT entry 0 back to itself. LibreOffice recovered it as an empty sheet; the importer must reject it rather than accept an empty/partial result. Malformed BIFF fixture sets the first BOF record length to `0xffff`, beyond the 2,165-byte Workbook stream.
- Focused isolated Node fixture-integrity harness: 3/3 passed. This was not a full repository `npm test`, build or lint run.

## Known core-module defect audit

- Document saving: the client uses `POST /api/documents`; Worker route configuration allows POST and `worker-api/documentRoutes.js` persists private metadata with rollback. `worker-api/documentRoutes.test.js` already covers encrypted upload, failed persistence cleanup and lost-response commit. Runtime verification remains pending; no code change was justified from source inspection alone.
- Collections invoice selection: `WorkspaceModules.jsx` already renders an invoice dropdown and only offers `Sent`, `Partially Paid` or `Overdue` invoices. Draft invoices are intentionally not collectible until approved and sent. The earlier demo invoice was Draft, so its absence was expected; verify with an issued invoice rather than weakening the billing rule.
- Interview-to-requirement linking: `Interviews.jsx` already has a Requirement selector bound to `requirementId`, populated from active requirements. Runtime verification remains pending.
- Reporting: `WorkspaceModules.jsx` already computes average time-to-hire only from joined placements with linked requirement dates and guards invalid/negative intervals with a `—` placeholder. Scheduled interviews use `scheduledInterviewsInPeriod`; `server/reportMetricFormatting.test.js` covers NaN/placeholder formatting.
- Duplicate dashboard activity: `App.jsx` already applies `dedupeRecentActivities` before rendering the recent activity feed. A dedicated regression test for the helper is still desirable.
- Vendors sidebar badge: `App.jsx` already derives the badge from `(workspaceData.Vendors || []).length`, not a stale hard-coded count.

## Work performed this run

- Re-inspected Issue #281, PR #282, its head/base, current parser, package manifest, intake tests and existing core-module implementations.
- Reviewed current parser candidates from their published documentation/changelog and license metadata. No parser was selected because the exact source/artifact could not be audited and run locally.
- Generated one positive BIFF8/CFB fixture and two malformed fixtures; added their integrity tests and provenance documentation.
- Updated this handoff with exact PR head, Preview deployment evidence, parser findings, tests and remaining gates.
- No parser dependency, application import path, Worker entrypoint, database migration, RLS, or deployment configuration was changed.
- GitHub Actions were not manually rerun to conserve quota. Full `npm test`, `npm run build` and `npm run lint` remain unverified on the latest head.

## Next concrete actions

1. Obtain the exact TabularJS 2.2.0 source/artifact and complete the CFB/BIFF security review; if source access or completeness guarantees are inadequate, evaluate a vendored SheetJS CE 0.20.3 artifact with verified SHA-512 instead.
2. Integrate only after source review. Keep 10 MiB file limit and add bounded sheet/row/column/cell/record counts, reject CFB cycles, out-of-range sectors, malformed record lengths and missing EOF, and reject partial/truncated workbooks.
3. Add parser tests using all three fixtures: valid fixture yields exactly two preview rows; both malformed fixtures reject before staging. Preserve review/confirmation, duplicate checks, ownership, tenant boundaries, private CV linking and partial-failure reporting. Keep `.xls` rejection until these tests pass.
4. Run focused Candidate Intake tests and full `npm test`, build and lint locally if the repository can be obtained; do not spend Actions quota on blind retries.
5. Continue independent core-module regression coverage for scheduled-interview filtering, duplicate activity suppression and average-time-to-hire date handling. Keep Collections limited to issued invoices; verify document/interview workflows only in an isolated test environment.

## Safety gates

- Do not apply migrations or write to the shared Supabase project.
- Do not perform write-capable E2E while Preview shares Production Supabase.
- Do not deploy to stable Preview or Production until database isolation, tenant isolation, backup and rollback are proven.
- Do not change DNS, credentials, Render, paid resources or Production data.
- Preserve all existing branches and PRs; no blind merges or deletions.
- Keep all changes within `recruitosapp-collab/RecruitOS`.