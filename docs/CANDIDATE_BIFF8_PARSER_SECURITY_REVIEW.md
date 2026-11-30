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
