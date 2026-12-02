# Candidate Intake BIFF8 parser security review

Reviewed: 2026-11-30 21:20 IST
Repository: `recruitosapp-collab/RecruitOS`
Scope: Issue #281 / PR #282 only

## Decision

**NO-GO: do not install or call TabularJS 2.2.0 directly for untrusted candidate .xls uploads.**

The package is maintained enough to evaluate and its published package metadata declares MIT. The exact source at commit `9df4cda6933f8f98f28ac471246e127577a6d5d9` was inspected. The source audit found behaviors incompatible with RecruitOS's all-or-nothing import requirement: an attacker-controlled MiniFAT chain can consume excessive CPU, directory-tree cycles can recurse, and truncated CFB/BIFF input can be returned as partial content instead of rejected. No package dependency or runtime import was added.

## Candidate metadata verified

- Package: `tabularjs@2.2.0`
- Upstream: https://github.com/jspreadsheet/tabularjs
- Source revision inspected: https://github.com/jspreadsheet/tabularjs/commit/9df4cda6933f8f98f28ac471246e127577a6d5d9
- Package metadata at that revision declares `license: MIT`, with runtime dependencies `@lemonadejs/html-to-json` and `jszip`, and optional `chardet` / `iconv-lite`.
- The package advertises Excel 97-2003 .xls support and 540 upstream tests. Those facts do not override the source-level fail-closed findings below.

## Source findings

### 1. CFB MiniFAT chain is not cycle-bounded

In `src/utils/cfb.js`, `buildMiniFAT` follows the FAT pointer while `count < miniFatSectors`. `miniFatSectors` comes from the untrusted CFB header. The loop has no visited-sector set and no bound tied to the physical number of sectors in the uploaded file. A self-referential or short cyclic chain can therefore repeat reads up to the header-declared count rather than failing promptly.

Source: https://github.com/jspreadsheet/tabularjs/blob/9df4cda6933f8f98f28ac471246e127577a6d5d9/src/utils/cfb.js#L179-L209

### 2. Directory-tree traversal has no visited set

The recursive `buildPaths` traversal follows each directory entry's child, left-sibling and right-sibling indexes. It checks the index range and direct self-reference, but it does not track visited nodes. A two-node or longer cycle can recurse until the JavaScript stack is exhausted.

Source: https://github.com/jspreadsheet/tabularjs/blob/9df4cda6933f8f98f28ac471246e127577a6d5d9/src/utils/cfb.js#L356-L399

### 3. Truncated CFB chains are deliberately accepted as partial data

`readSector` zero-pads a final partial sector. `readChain` stops when a later sector is unavailable and returns the bytes collected so far. The upstream changelog documents this as a behavior change. The upstream `test/cfb-limits.test.js` test explicitly expects a truncated Workbook chain to return its readable prefix without throwing.

That behavior is useful for best-effort file inspection, but it is unsafe for candidate import: a partial workbook must never become a valid preview.

Sources:
- https://github.com/jspreadsheet/tabularjs/blob/9df4cda6933f8f98f28ac471246e127577a6d5d9/src/utils/cfb.js#L124-L155
- https://github.com/jspreadsheet/tabularjs/blob/9df4cda6933f8f98f28ac471246e127577a6d5d9/src/utils/cfb.js#L211-L246
- https://github.com/jspreadsheet/tabularjs/blob/9df4cda6933f8f98f28ac471246e127577a6d5d9/test/cfb-limits.test.js#L115-L124
- https://github.com/jspreadsheet/tabularjs/blob/9df4cda6933f8f98f28ac471246e127577a6d5d9/CHANGELOG.md

### 4. BIFF record parsing silently stops at an incomplete record

In `src/parser/xls.js`, `parseBIFFRecords` breaks when a record's declared length exceeds the remaining Workbook stream, then returns the records parsed so far. It does not require complete stream consumption or require all expected BOF/EOF substreams to balance before returning the record prefix.

The SST parser also catches a truncation exception and returns strings parsed before the failure. A caller can therefore receive partial workbook structures rather than a hard rejection.

Sources:
- https://github.com/jspreadsheet/tabularjs/blob/9df4cda6933f8f98f28ac471246e127577a6d5d9/src/parser/xls.js#L60-L112
- https://github.com/jspreadsheet/tabularjs/blob/9df4cda6933f8f98f28ac471246e127577a6d5d9/src/parser/xls.js#L166-L188
- https://github.com/jspreadsheet/tabularjs/blob/9df4cda6933f8f98f28ac471246e127577a6d5d9/src/parser/xls.js#L1147-L1165

## RecruitOS decision and current behavior

- Do not add `tabularjs` to `package.json` or import it from the browser until the above issues are independently mitigated and tested.
- Do not replace it with the stale public npm `xlsx@0.18.5`, a republished fork, or a runtime CDN import.
- Legacy binary BIFF8 .xls remains explicitly unsupported in `src/candidateBulkImport.js`; users must convert to .xlsx or CSV.
- CSV and XLSX behavior, explicit preview/confirmation, duplicate checks, active recruiter/vendor ownership checks, private CV linking and partial-failure reporting remain unchanged.
- The valid and malformed BIFF8 fixtures remain synthetic test inputs. Fixture integrity is not evidence that a parser has safely parsed them.

## Required gate before enabling .xls

Either select a different parser whose exact source and artifact integrity are verified, or put a strict RecruitOS preflight in front of any parser and test the combined boundary. At minimum:

1. Validate CFB v3/v4 header geometry, physical sector count, FAT/DIFAT/MiniFAT sector counts and all sector indexes.
2. Bound every FAT/DIFAT/MiniFAT traversal by actual file sectors and reject cycles, duplicate/overlapping chains and out-of-range pointers.
3. Validate the directory red-black sibling/child graph with visited-node and depth/count bounds.
4. Require every Workbook stream chain to produce exactly its declared size; reject zero-padded or partial sectors and truncated chains.
5. Validate BIFF record framing to exact end-of-stream, bounded record count/length, BOF/EOF balance, valid BOUNDSHEET offsets and complete SST continuation data.
6. Bound sheets, rows, columns, cells and output bytes before the parser can allocate based on untrusted coordinates.
7. Test the positive fixture to yield exactly two preview rows and both malformed fixtures to reject before any candidate rows can be staged. Add truncated-chain and cycle fixtures as well.
8. Keep the final human review/confirmation step and all existing tenant, duplicate, recruiter/vendor ownership, private-file and partial-failure controls.

## Verification in this review

- Exact package metadata and MIT license were read from the inspected upstream source revision.
- CFB and BIFF parser source plus upstream CFB-limit tests were inspected; no dependency was installed and no application code was changed to enable .xls.
- The execution environment has no local RecruitOS checkout and cannot resolve `github.com` for `git ls-remote`; no local parser execution or full repository test/build/lint run was possible in this review.


## Strict RecruitOS structural preflight foundation (2026-12-01)

A dependency-free structural preflight prototype now exists at \`src/candidateBiff8Preflight.js\`, with isolated synthetic regression coverage in \`server/candidateBiff8Preflight.test.js\`.

The helper currently enforces:
- 10 MiB maximum file size and CFB v3/v4 sector geometry.
- Exact physical-sector alignment, bounded FAT/DIFAT/MiniFAT counts and valid sector indexes.
- Visited-set FAT and DIFAT chain traversal, exact declared chain lengths and overlap rejection.
- Bounded directory entry count and iterative child/left/right graph traversal with cycle, duplicate, invalid-reference and unreachable-live-entry rejection.
- Exact root mini-stream, regular-stream and mini-stream chain sizes; no partial-sector padding, cycles or cross-stream sector reuse.
- BIFF8 record framing to exact end-of-stream, a 100,000-record limit, 8,224-byte record limit, BOF/EOF balance, worksheet-only substreams (maximum 16) and BOUNDSHEET offset consistency.

This is deliberately **structural preflight only**, not a complete spreadsheet parser. It does not decode cell values, validate SST/CONTINUE string payload semantics, enforce row/column/cell-count limits, or produce candidate rows. It is not yet wired into \`src/candidateBulkImport.js\`; legacy binary \`.xls\` remains explicitly unsupported and the current import behavior is unchanged.

Local isolated Node harness: 10/10 tests passed against a synthetic minimal BIFF8/CFB workbook and mutated malformed copies (partial sector, directory self-reference, FAT cycle, MiniFAT cycle, oversized BIFF record, over-limit file, multi-node directory cycle, invalid DIFAT sector and missing EOF / incorrect BOUNDSHEET offset). This is not the full repository test suite and does not yet prove the existing LibreOffice-generated positive fixture passes this preflight.

Before integration, run the helper against the existing positive and malformed fixtures in the repository's real test runner; then add SST continuation and worksheet dimension/cell bounds. Keep \`.xls\` rejected until the combined parser produces exactly the expected two preview rows and all existing review, duplicate, private-CV, recruiter/vendor ownership, tenant and partial-failure gates pass.


## SST / CONTINUE validation batch (2026-12-01)

The structural preflight now validates the BIFF8 Shared String Table before returning a structurally valid workbook:

- Exactly one SST is allowed, and it must belong to the workbook-globals substream.
- Consecutive BIFF CONTINUE records are treated as SST continuation chunks; empty chunks and unconsumed trailing bytes are rejected.
- Total/unique string counts are bounded to 100,000 and must be internally consistent.
- Each XLUnicodeRichExtendedString header is checked for reserved flags, a 32,767-character limit, bounded rich-text runs and bounded extension bytes.
- Character data is consumed with BIFF8 continuation-option semantics, including compressed-to-wide transitions. Missing continuation flags, invalid flags, split UTF-16 code units and truncated characters reject the workbook.
- Every LABELSST record must be a worksheet record with the exact BIFF8 payload length and an index within the declared unique-string table.

This is validation only: it does not decode candidate cell values or produce preview rows. Worksheet DIMENSION/ROW/cell coordinate and aggregate cell-count limits are still pending. The import path remains unchanged and binary .xls remains unsupported.


## CFB directory-name correction and worksheet bounds — 2026-12-01

The regenerated LibreOffice fixture exposed an offset error in the preflight's CFB directory name terminator check. CFB `nameLength` is stored at entry offset 64, but its byte count is measured from the beginning of the 128-byte directory entry. The check now reads the UTF-16 NUL terminator at `entryOffset + nameLength - 2`, not `entryOffset + 64 + nameLength - 2`. This accepts valid short stream names such as `Ole` while still rejecting missing/invalid terminators.

The BIFF preflight now also applies worksheet structure limits:
- Maximum 5,001 rows (header included) and 256 columns per sheet.
- Maximum 100,000 recognized cells per sheet.
- Validates the single 14-byte DIMENSION record, exclusive row/column bounds and reserved field.
- Validates 16-byte ROW records, row/column ranges and duplicate row entries.
- Validates coordinate/record lengths for LABELSST, NUMBER, RK, BOOLERR, BLANK and FORMULA records.
- Validates FORMULA token length and MULRK/MULBLANK payload stride/column spans.
- Ensures recognized cell and ROW ranges fall within DIMENSION when present.

The focused preflight test file now has 25 cases. The exact copied source/test snapshot and regenerated fixture were executed in a temporary Node ESM harness: 25/25 passed. This is not the full repository test suite and does not yet decode cell values or enable .xls import.


## Bounded shared-string decoding — 2026-12-01

The preflight now decodes BIFF8 SST strings after validating the SST structure:
- Compressed 8-bit and UTF-16LE character data.
- Character continuation across CONTINUE records, including compressed-to-wide transitions.
- Bounded rich-text run and extension data are skipped after validation; formatting is not returned.
- Decoded strings are omitted from the default preflight result. Callers must explicitly pass `{ includeSharedStrings: true }` to receive the `sharedStrings` array, avoiding accidental PII propagation in routine validation/logging paths.

The positive fixture test confirms the two synthetic candidate rows' names and email strings are present in the decoded SST. This is still not a cell-value/row decoder: LABELSST-to-cell mapping, NUMBER/RK values, header mapping, exactly two candidate preview rows and Candidate Intake integration remain pending. Binary .xls remains unsupported.


## Bounded worksheet cell decoding — 2026-12-01

Opt-in row decoding is now available after CFB, BIFF, SST and worksheet-bound validation:
- `LABELSST` resolves only validated SST indexes.
- `NUMBER` and `RK` decode finite numeric values; `MULRK` expands validated contiguous RK cells.
- `BOOLERR` decodes boolean cells and rejects Excel error cells.
- `BLANK` / `MULBLANK` produce empty cells.
- Formula (`FORMULA`) and inline string (`LABEL`, `RSTRING`) records are rejected when row decoding is requested rather than silently dropped.
- Duplicate cell coordinates are rejected.
- Sparse row indexes are preserved separately in each worksheet result.
- Decoded rows are omitted from default preflight output. Callers must explicitly request `{ includeRows: true }`.

The LibreOffice positive fixture now decodes to exactly three rows (header + two synthetic candidates): Name / Email / Phone / Role, with the two expected names, email addresses, numeric phone cells and role values. This is parser-level preview data only; no Candidate Intake staging, review or save occurs.


## RecruitOS in-repository parser integration — 2026-12-01

The TabularJS 2.2.0 direct-integration decision remains **NO-GO**; its source-level CFB/BIFF truncation and traversal findings are unchanged. RecruitOS now has a separate dependency-free CFB/BIFF8 parser with bounded sector traversal, BIFF/SST validation, worksheet coordinate limits and opt-in cell-row decoding. The import adapter converts only a single decoded worksheet into the existing review-only `{ headers, records }` contract; it does not persist candidates.

The adapter adds a second layer of import bounds (5,000 rows, 256 columns, 4,096 characters per cell, 1,000,000 aggregate text characters), rejects empty/duplicate/unmappable headings and preserves physical row numbers. The existing shared preview pipeline remains responsible for required fields, email/phone validation, duplicate detection and active recruiter/vendor ownership resolution. Explicit confirmation and existing batch persistence are unchanged.

The integration is **not yet release-accepted**. The eight new pure row-normalization tests passed in an isolated local Node harness. The repository integration tests against the positive LibreOffice BIFF8 fixture and malformed CFB/BIFF fixtures are authored but have not yet been executed on the current head. Full repository tests, build, lint and isolated Preview database acceptance remain release gates. Keep PR #282 Draft.


## Candidate preview allocation guard — 2026-12-01

A source review of the opt-in worksheet decoder found that it padded every decoded row to the maximum column used anywhere in that worksheet and recomputed that maximum by flattening every cell map for every row. Sparse input therefore caused avoidable O(rows × cells) work and dense-array allocation despite the 100,000-cell parser limit.

The decoder now tracks each row's maximum populated column as cells are inserted and materializes only that row's width. Candidate Intake's includeRows=true path also rejects a workbook with more than one worksheet before any worksheet rows are decoded. The downstream adapter already requires exactly one worksheet, so the same contract is enforced at the earliest allocation boundary.

Regression coverage verifies sparse row widths and rejects a two-sheet workbook whose only cells are at the maximum supported row/column coordinates. Default metadata-only preflight continues to report the workbook's sheet count without returning candidate rows. This is source/test coverage only; the repository Node test runner was not available in this environment.


## Additional CFB header strictness — 2026-12-01

- The bounded preflight accepts only the two recognized CFB minor-version values exercised by the supported fixtures: `0x003e` (the standard synthetic CFB header) and `0x003b` (the checked-in LibreOffice BIFF8 export fixture). Other values, including `0x003d`, are rejected before allocation-table traversal. This keeps the compatibility exception narrow and fixture-backed rather than accepting arbitrary minor versions.
- Added a regression that mutates the synthetic valid CFB header minor version to `0x003d` and asserts rejection before allocation-table traversal.
- This is strict format validation, not a third-party parser approval. The in-repository parser remains the only BIFF8 implementation; full current-head test/build/lint and isolated Preview acceptance remain outstanding.


## CFB allocation-metadata overlap regression — 2026-12-02

- Added a focused regression that mutates the synthetic valid CFB workbook's root mini-stream start sector to point at the FAT sector and, separately, the directory-stream sector.
- Both cases must fail at the existing `walkChain` allocation-ownership boundary with an overlap error. The parser's `claimed` set includes FAT, DIFAT and directory sectors before the root mini-stream chain is traversed, so these metadata sectors cannot be reinterpreted as user stream data.
- Regression test commit: `c4efd38c6a582e55d3b471f269afada4dc730c2b`.
- The test is authored on the current PR #282 head but was **not executed** because this runtime has no local RecruitOS checkout/dependency tree and GitHub DNS resolution fails. No Node test pass is claimed. The parser remains Draft pending actual current-head regression, full repository test/build/lint and isolated Preview tenant/privacy acceptance.


## Early multi-worksheet rejection for candidate decoding — 2026-12-02

- Candidate Intake requests decoded rows only with `includeRows: true` and accepts exactly one worksheet. Previously, the parser checked the sheet count after `parseBiff8Stream` had parsed and validated every worksheet. A multi-sheet workbook could therefore force unnecessary SST/worksheet validation work before the candidate-specific single-sheet rejection.
- `parseBiff8Stream` now receives a private `singleWorksheetOnly` option for row-decoding calls and rejects as soon as it encounters a second worksheet BOF, before validating/materializing that worksheet's records. Metadata-only preflight keeps its existing multi-sheet inspection behavior.
- Added a two-sheet CFB/BIFF regression whose second worksheet has an intentionally over-limit DIMENSION. Candidate row decoding must return the single-worksheet rejection before reaching the second worksheet's invalid dimension. This makes the early-rejection boundary observable rather than merely asserting the final sheet count.
- Exact commits: parser `67c703c2cb42b6b2b4b3ec0b14a8b3535f406828`; regression `6f89438c5894d4d4d681cdbb2f3c611a83623fe2`.
- The new Node regression is authored but **not executed**. This runtime has no local RecruitOS checkout; `git ls-remote` fails because `github.com` cannot be resolved. No current-head test pass is claimed. PR #282 remains Draft pending exact-head tests, full repository test/build/lint and isolated Preview tenant/privacy acceptance.


## BIFF8 substream and worksheet metadata strictness (2026-12-02)

- BIFF8 BOF records are now required to have the exact 16-byte payload; oversized BOF payloads are rejected rather than treated as an extensible record.
- Candidate row decoding rejects hidden and very-hidden worksheets. The only worksheet must be visible so an upload cannot silently import data from a hidden sheet.
- BOUNDSHEET names are limited to the BIFF8 1–31 character range, the sheet type must be a worksheet, and only the defined high-byte encoding flag is accepted; reserved flag bits reject.
- Regression coverage mutates the synthetic valid CFB/BIFF8 workbook to exercise an oversized BOF, hidden and very-hidden worksheet states, reserved BOUNDSHEET flags and an overlong worksheet name.
- These checks are authored on the PR #282 branch. The Node test runner has not been executed in this environment; do not treat source assertions or committed tests as a passing runtime result.


## Password-encrypted workbook rejection (2026-12-02)

- BIFF8 `FILEPASS` record ID `0x002f` is now rejected explicitly before any worksheet cell decoding. The parser does not attempt to interpret encrypted workbook bytes as candidate values.
- Password-protected legacy workbooks remain unsupported. Users must remove workbook protection or export a non-encrypted `.xlsx`/CSV copy before import.
- Added a synthetic CFB/BIFF8 workbook-globals fixture containing a FILEPASS record and a regression asserting rejection on the candidate row-decoding path.
- Exact parser/test commit is recorded in `docs/RECRUITOS_CONTINUOUS_HANDOFF.md`. The new Node test is authored but not executed in this runtime.


## Workbook stream alias validation (2026-12-02)

- The CFB directory scan now counts the BIFF8 stream aliases `Workbook` and `Book` before the empty-stream fast path. A second alias is rejected even if it declares zero bytes; a zero-length workbook stream is rejected explicitly.
- This closes an ambiguity where an empty duplicate alias could previously be skipped before the parser counted workbook streams, allowing a separate non-empty alias to be selected.
- Added a synthetic malformed directory-tree regression with an empty `Book` sibling beside the valid `Workbook` stream, plus a zero-length-only Workbook case.
- The change is fail-closed and does not alter candidate preview, mapping, confirmation or persistence behavior. The repository Node test has been authored but was not executed in this runtime.


## CFB v4 sector-geometry regression fixtures (2026-12-02)

- The parser accepts CFB major version 4 with 4096-byte sectors and validates the v4 directory-sector count against the actual directory FAT chain. Prior fixtures exercised only the 512-byte CFB v3 path, leaving the v4 branch without a positive regression.
- Generalized the synthetic CFB fixture builder to generate v3 and v4 containers without changing the BIFF8 Workbook stream.
- Added a positive CFB v4 preflight case and a malformed v4 case whose header declares two directory sectors while the FAT chain contains one. The malformed case must reject at the exact directory-chain count check.
- Exact fixture/test commit: `cc362c4b8c545d0eb06ee0878043b3d2b2629b38`.
- These new repository Node tests are authored but **not executed** in this run. No current-head parser or full-suite test pass is claimed. Keep PR #282 Draft pending execution of all Candidate Intake suites, full repository tests, build/lint and isolated Preview tenant/privacy acceptance.


## Alternative parser review — SheetJS Community Edition (2026-12-02)

- Evaluated SheetJS Community Edition as a maintained, license-compatible alternative. Its official CDN identifies version **0.20.3** as the current release; the official license page identifies Community Edition as **Apache-2.0**, permitting commercial use subject to attribution and notice preservation. The project documentation lists legacy Excel 97–2004 BIFF8 `.xls` read support.
- The npm-registry `xlsx` package line at 0.18.5 is not an acceptable substitute: the official installation guidance directs users to the authoritative SheetJS CDN for current releases. The 0.20.2 changelog records the ReDoS fix for CVE-2024-22363; 0.19.3 records the earlier prototype-pollution fix. Do not install the stale npm-registry build.
- Source/security review found a material concern in the CFB sector-walk implementation: the reviewed `get_sector_list` loop advances through FAT pointers without an explicit visited-sector or physical-sector-count termination check in the loop itself. The related `SheetJS/js-cfb` issue #15 documents an infinite loop in `get_sector_list` on a damaged `.doc` container. The DIFAT traversal is also recursive. These behaviors are not acceptable for direct parsing of untrusted candidate uploads without additional bounded wrappers or a verified upstream fix.
- Decision: **NO-GO for direct SheetJS CE integration in Candidate Intake at this time**, despite its acceptable license and BIFF8 format coverage. Keep the dependency-free in-repository parser with explicit sector, chain, record, worksheet and aggregate bounds. Reconsider only after reviewing the exact vendored release source and adding adversarial CFB/DIFAT cycle and resource-limit tests against that exact artifact.
- References:
  - [SheetJS CE official release CDN](https://cdn.sheetjs.com/)
  - [SheetJS CE license](https://docs.sheetjs.com/docs/miscellany/license/)
  - [SheetJS CE v0.20.3 changelog](https://git.sheetjs.com/sheetjs/sheetjs/src/tag/v0.20.3/CHANGELOG.md)
  - [SheetJS CFB parser source](https://git.sheetjs.com/sheetjs/sheetjs/src/branch/master/xlsx.mjs)
  - [js-cfb issue #15: infinite loop in get_sector_list](https://github.com/SheetJS/js-cfb/issues/15)


### Exact-release source-review limitation

- The official SheetJS CDN metadata and license documentation were verified, and the public CFB source path was reviewed. The official Git source UI required sign-in and the exact `xlsx-0.20.3.tgz` artifact was not downloaded or inspected byte-for-byte in this runtime.
- Therefore, the `get_sector_list` concern is a conservative upstream source-path risk signal, corroborated by the related `js-cfb` infinite-loop issue, not a claim that the exact 0.20.3 CDN artifact has been proven vulnerable.
- Direct integration remains NO-GO until the exact release artifact is acquired, hash-pinned, source-reviewed and tested against malformed CFB/DIFAT cycles and resource limits. No SheetJS dependency or package-lock change was made.


## Orphan CFB allocation-marker rejection (2026-12-03)

- The parser now validates the inverse allocation-table invariant as well as the forward header mapping: every physical sector marked `FATSECT` in the FAT must be listed by the header/DIFAT, and every sector marked `DIFSECT` must be present in the traversed DIFAT chain.
- This rejects orphan FAT/DIFAT allocation markers that were previously recognized as reserved values but were not cross-checked against the declared allocation structures. Declared FAT and DIFAT sectors continue to be checked for their required markers.
- Added a bounded synthetic fixture option for one unused physical sector and two regressions: an undeclared `FATSECT` marker and an undeclared `DIFSECT` marker. Both must reject before directory/stream parsing.
- Implementation commit: `a6b784fc07ac253f8bf47c5c9002014b25035c66`.
- Regression commit: `1698d2cb7932e2963391dc3b74a232da008e0039`.
- The tests are authored but were not executed in this runtime. No parser test pass is claimed. The local RecruitOS checkout/dependency tree is unavailable; current-head combined status was empty at the start of this run. Keep PR #282 Draft until exact-head Candidate Intake suites, full tests/build/lint, and isolated Preview tenant/privacy acceptance pass.
