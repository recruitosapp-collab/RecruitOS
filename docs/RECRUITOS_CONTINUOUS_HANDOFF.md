# RecruitOS Continuous Execution Handoff

Last verified: 2026-11-30 21:26 IST (Asia/Kolkata)
Scope: RecruitOS only
Repository: `recruitosapp-collab/RecruitOS`
Working branch: `codex/candidate-intake-cv-bulk-281`
PR: [#282](https://github.com/recruitosapp-collab/RecruitOS/pull/282)
PR base: `codex/recruitos-clean-consolidation-20261129` (`cd1b014badfa050fdf91e8ed2acec613d41e069b`)
PR head at start of this run: `982bc8fb1680f34a09163ca3f307b0b8445dd812`
Latest implementation commit before this handoff refresh: `ed2de0f7cd061a5be2d33187248713fb13dac979`

## Verified state

- PR #282 remains open. Keep it Draft; do not mark ready or close Issue #281 until every parser, test, build, lint and isolated Preview acceptance gate passes.
- Follow-on core-module regression PR [#285](https://github.com/recruitosapp-collab/RecruitOS/pull/285) remains open and Draft on `codex/core-reporting-regressions-20261130`; last verified head `0fdf388c4d8d4df3338d6efab6749ccf801cc48b`.
- Existing intake supports PDF, DOCX, RTF and UTF-8 TXT CV extraction; CSV and XLSX bulk import; editable review/mapping; row validation; existing/in-upload duplicate checks; active recruiter/vendor assignment checks; explicit confirmation; private CV linking; and partial-failure reporting.
- `src/candidateBulkImport.js` still explicitly rejects legacy binary BIFF8 `.xls` with a conversion message. Do not describe binary `.xls` as supported.
- `package.json` still has no Excel/BIFF parser dependency. `worker-api/dataMigrationFormats.js` handles XLSX ZIP/XML, not BIFF8.
- Candidate Intake keeps consent at Not captured and retains the existing review/confirmation, tenant, ownership, private-file and partial-failure behavior.
- Branch-scoped Cloudflare Preview build/deployment succeeded for commit `41c9a595` on 2026-11-30 at 12:10 UTC. Preview URL: `https://codex-candidate-intake-cv-bulk-281-recruitos.recruitos-app.workers.dev`. This does not establish database isolation: Preview and Production share Supabase, so no write-capable E2E or data mutation was performed.
- No isolated Preview Supabase database has been proven. No migrations, RLS changes, shared Supabase writes, Production changes, DNS, credentials, Render or paid resources were touched.

## BIFF8 parser evaluation and source/security decision

- Exact upstream source revision inspected: [TabularJS commit `9df4cda6933f8f98f28ac471246e127577a6d5d9`](https://github.com/jspreadsheet/tabularjs/commit/9df4cda6933f8f98f28ac471246e127577a6d5d9). Its package metadata declares `tabularjs@2.2.0`, MIT, with runtime dependencies `@lemonadejs/html-to-json` and `jszip`; optional `chardet` and `iconv-lite`.
- **Decision: NO-GO for direct TabularJS 2.2.0 use on untrusted candidate uploads.** The package advertises BIFF8 support and 540 tests, but source inspection found concrete fail-open and denial-of-service behaviors incompatible with RecruitOS's all-or-nothing import contract.
- `src/utils/cfb.js` `buildMiniFAT` follows an untrusted header-declared MiniFAT sector count without a visited-sector set or physical-sector bound. A cyclic chain can repeat reads for a very large declared count.
- `src/utils/cfb.js` `buildPaths` recursively follows child/left/right directory links without a visited-node set. Multi-node directory cycles can recurse until stack exhaustion.
- `readSector` zero-pads a partial final sector and `readChain` returns a readable prefix when a later sector is missing. Upstream `test/cfb-limits.test.js` explicitly expects a truncated Workbook chain to return partial bytes without throwing.
- `src/parser/xls.js` `parseBIFFRecords` stops at a record whose declared length exceeds remaining bytes and returns the parsed prefix. It does not require exact stream consumption or balanced BOF/EOF substreams. `parseSST` catches truncation and returns strings parsed before the failure.
- Full findings and exact source links: [Candidate BIFF8 parser security review](https://github.com/recruitosapp-collab/RecruitOS/blob/codex/candidate-intake-cv-bulk-281/docs/CANDIDATE_BIFF8_PARSER_SECURITY_REVIEW.md).
- No parser dependency was installed and no runtime import was added. Do not use stale public npm `xlsx@0.18.5`, republished forks or runtime CDN imports. SheetJS CE remains unevaluated at exact source/artifact level.
- The no-go decision is deliberate: a strict RecruitOS preflight or a different fully audited parser is required before any binary `.xls` input can be accepted.

## Fixtures and guarded behavior

- `server/fixtures/candidate-intake-biff8-fixtures.js`: compressed synthetic valid BIFF8 workbook plus malformed CFB MiniFAT self-loop and malformed BIFF BOF-length fixtures.
- `server/candidateBiff8Fixtures.test.js`: three fixture-integrity tests. These validate fixture structure only; they do not claim a production parser passed the files.
- `server/fixtures/CANDIDATE_INTAKE_BIFF8.md`: fixture generation provenance, hashes and acceptance gates.
- Positive workbook was generated with LibreOffice 25.2.3.2, round-tripped to XLSX and read back with openpyxl as two synthetic candidate rows.
- Malformed CFB fixture points MiniFAT entry 0 back to itself. LibreOffice recovered it as an empty sheet; RecruitOS must reject it rather than accept an empty/partial result. Malformed BIFF fixture sets the first BOF record length to `0xffff`, beyond the 2,165-byte Workbook stream.
- New `server/candidateBiff8Unsupported.test.js` keeps the valid BIFF8 fixture and both malformed binary fixtures explicitly rejected by the current unsupported-`.xls` path until a hardened parser is approved. These are guard tests, not parser-success tests.
- Earlier focused isolated Node fixture-integrity harness: 3/3 passed. This run did not execute the new test file or full repository test runner.

## Known core-module defect audit

- Document saving: the client uses `POST /api/documents`; Worker route configuration allows POST and `worker-api/documentRoutes.js` persists private metadata with rollback. `worker-api/documentRoutes.test.js` already covers encrypted upload, failed persistence cleanup and lost-response commit. Runtime verification remains pending; no code change was justified from source inspection alone.
- Collections invoice selection: `WorkspaceModules.jsx` already renders an invoice dropdown and only offers `Sent`, `Partially Paid` or `Overdue` invoices. Draft invoices are intentionally not collectible until approved and sent. The earlier demo invoice was Draft, so its absence was expected; do not weaken this billing rule.
- Interview-to-requirement linking: `Interviews.jsx` already has a Requirement selector bound to `requirementId`, populated from active requirements. Runtime verification remains pending.
- Reporting: follow-on PR #285 extracts `calculateAverageTimeToHire` into `src/reportMetrics.js`, uses validated UTC calendar-day arithmetic, and returns a null average for missing/unlinked/invalid/negative dates. `scheduledInterviewsInPeriod` excludes undated scheduled rows. The existing `dedupeRecentActivities` helper is covered by a dedicated regression suite in PR #285. Previous focused Node tests: 11/11 passed across interview filtering, dashboard activity de-duplication and average time-to-hire, including invalid-createdAt fallback.
- Duplicate dashboard activity: `App.jsx` applies `dedupeRecentActivities` before rendering; PR #285 adds tests for exact duplicate removal, invalid timestamps, ordering and limits.
- Vendors sidebar badge: `App.jsx` derives the badge from `(workspaceData.Vendors || []).length`, not a stale hard-coded count.

## Work performed in this run

- Re-inspected Issue #281, PR #282, PR #285, the current handoff, Candidate Intake source/tests, parser package metadata and fixture source.
- Audited exact TabularJS 2.2.0 source at commit `9df4cda6933f8f98f28ac471246e127577a6d5d9`, including CFB traversal, BIFF record framing, SST truncation handling and upstream truncated-chain tests. Recorded the no-go decision in `docs/CANDIDATE_BIFF8_PARSER_SECURITY_REVIEW.md`.
- Added `server/candidateBiff8Unsupported.test.js` to assert that the positive BIFF8 fixture and both malformed binary fixtures remain rejected until a hardened parser is approved.
- Commits on the Candidate Intake branch in this run:
  - `62a88d3845fee720bbbaa4b658fa108f82742a67` — document BIFF8 parser source/security review and no-go decision.
  - `ed2de0f7cd061a5be2d33187248713fb13dac979` — add binary XLS unsupported guard tests for all three fixtures.
- Attempted `git ls-remote` for the RecruitOS branch; the local environment could not resolve `github.com`. No local repository checkout or dependencies were available, so the new test file, full `npm test`, build and lint were not executed in this run.
- No GitHub Actions were manually rerun to conserve quota. The latest previously observed PR #282 runs #806 (RecruitOS CI) and #1405 (Quality checks) failed before job steps (`steps=null`, `logs_url=null`); they provide no source-test result. PR #285 runs #804 and #1403 had the same pre-step failure. Full `npm test`, `npm run build` and `npm run lint` remain unverified on the current heads.
- No parser dependency, application import path, Worker entrypoint, database migration, RLS or deployment configuration was changed.

## Next concrete actions

1. Implement or evaluate a strict CFB/BIFF preflight inside RecruitOS before any third-party parser is invoked. It must reject cycles, out-of-range sectors, malformed directory graphs, truncated chains, incomplete BIFF records/SST and missing or unbalanced EOF markers.
2. Bound workbook size (10 MiB), physical sectors, sheet count, rows, columns, cells and BIFF record count before untrusted coordinates can drive allocations.
3. Only after source review and preflight tests, run the positive fixture through the actual parser and require exactly two preview rows; malformed CFB and BIFF fixtures must reject before staging. Add truncated-chain and directory-cycle fixtures.
4. Preserve explicit review/confirmation, duplicate detection, recruiter/vendor ownership, tenant boundaries, private CV linking and partial-failure reporting. Keep `.xls` rejection until all parser gates pass.
5. Run focused Candidate Intake tests, then full `npm test`, `npm run build` and `npm run lint` locally when a checkout is available. Do not spend Actions quota on blind retries.
6. Keep PR #285 Draft until full checks complete. Verify document/interview workflows only in an isolated environment; keep Collections limited to issued invoices.

## Latest CI verification

- After the parser review/test commits and handoff refresh, automatic PR checks for head `a895e6549ce5bc0aae0c4616f656d0b58fd94a7c` ran as RecruitOS CI #813 and Quality checks #1412.
- Both jobs completed with failure before any steps: `verify` and `checks` each returned `steps=[]`, `logs_url=null`; log retrieval returned Azure `BlobNotFound`. These are GitHub Actions artifact/log infrastructure failures, not evidence of source test failures or passes.
- No manual rerun was performed. The next handoff-only update uses `[skip ci]` to conserve Actions quota.
 
## Safety gates

- Do not apply migrations or write to the shared Supabase project.
- Do not perform write-capable E2E while Preview shares Production Supabase.
- Do not deploy to stable Preview or Production until database isolation, tenant isolation, backup and rollback are proven.
- Do not change DNS, credentials, Render, paid resources or Production data.
- Preserve all existing branches and PRs; no blind merges or deletions.
- Keep all changes within `recruitosapp-collab/RecruitOS`.
