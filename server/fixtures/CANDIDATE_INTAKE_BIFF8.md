# Candidate Intake BIFF8 fixtures

These are synthetic, non-personal test fixtures for the remaining Issue #281 legacy `.xls` acceptance item.

## Fixture provenance

- Positive workbook: created from a two-row synthetic Candidates CSV with LibreOffice 25.2.3.2 using the “MS Excel 97” export filter. It was reopened and round-tripped to XLSX with LibreOffice; the values were independently read back with openpyxl.
- Container: CFB v3, 512-byte sectors, 64-byte mini-sectors.
- Workbook stream: 2,031 bytes, BIFF8 BOF version `0x0600`, 108 bounded records and two EOF records (workbook globals and worksheet).
- The test fixture module stores zlib-compressed base64 to keep the binary fixtures reviewable as UTF-8 source.

## Malformed fixtures

- `malformedCfbMiniFatLoop`: the CFB MiniFAT entry for mini-sector 0 is changed from sector 1 to sector 0, creating a self-referential chain. LibreOffice 25.2.3.2 recovered this malformed file as an empty worksheet rather than rejecting it; the RecruitOS importer must reject it and must never treat partial/empty recovery as a successful import.
- `malformedBiffBofLength`: the first BIFF BOF record length is changed to `0xffff`, which exceeds the 2,165-byte Workbook stream. LibreOffice reports that the source file cannot be loaded.

## Fixture SHA-256

| Fixture | SHA-256 |
|---|---|
| Valid BIFF8 workbook | `ee8218f4d3b77967f7a978ef56ab4f9030cf1f663f235077a77ffd8ee39c0838` |
| CFB MiniFAT self-loop | `fb6659efa53f34e14d4e87670a9cc6e55badef07421de7998ea0d0777ebc8e75` |
| BIFF BOF length overflow | `f1026f7fbe4e3e264732b26c155215f6657b3c8b9524a3cd4344cb0ce41be962` |

## Parser evaluation (not an approval)

- **TabularJS 2.2.0** is a plausible current candidate: MIT licensed, released 2026-10-29, advertises BIFF8 `.xls` support, 540 automated tests, CFB allocation limits and sector-chain loop rejection. Its documentation also says truncated `.xls` input can return the portion that was readable. That behavior is unsafe for bulk intake unless RecruitOS adds an independent completeness check and refuses partial imports. The parser source has not yet been audited and the package could not be downloaded in this environment, so no dependency or support claim is added.
- **SheetJS Community Edition 0.20.3** is Apache-2.0 and its official documentation identifies the CDN tarball as authoritative; the public npm `xlsx` registry entry is stale at 0.18.5. The official docs recommend vendoring the exact tarball for stability. It was not selected because the exact artifact/source could not be fetched and integrity-pinned in this environment.
- Do not use the stale npm `xlsx@0.18.5`, republished forks, or a runtime CDN import.

References:
- [TabularJS 2.2.0 changelog](https://tabularjs.com/docs/changelog/)
- [TabularJS API and XLS reader behavior](https://tabularjs.com/docs/api/)
- [TabularJS repository and MIT license](https://github.com/jspreadsheet/tabularjs)
- [SheetJS official Node installation and vendoring guidance](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/)

## Required parser acceptance

Before enabling `.xls`:
1. Complete a source-level review of the exact pinned parser artifact, including CFB FAT/DIFAT/MiniFAT chain bounds, cycle detection, BIFF record length/EOF checks, and allocation behavior.
2. Pin the exact artifact and verify its SHA-512 integrity; prefer a vendored artifact over a mutable or runtime CDN dependency.
3. Enforce RecruitOS limits before/while parsing: 10 MiB maximum input, bounded sheet/row/column/cell/record counts, no macros or external links, and no formula evaluation.
4. Parse the positive fixture into exactly two preview rows with source-backed values.
5. Reject both malformed fixtures before rows are staged; do not silently accept an empty/partial workbook.
6. Preserve explicit user review/confirmation, existing duplicate checks, tenant/recruiter/vendor ownership, private CV linking, and partial-failure reporting.
7. Keep the existing `.xls` rejection until every parser and import regression test passes.

These fixtures validate their own CFB/BIFF structure; they do **not** claim that a production parser has passed them yet.

## Worksheet bounds added

The structural preflight enforces at most 5,001 rows (including the header), 256 columns and 100,000 recognized cells per worksheet. It validates BIFF8 DIMENSION and ROW record lengths/ranges, recognized cell-record coordinates, FORMULA token lengths and MULRK/MULBLANK spans. The positive fixture's two candidate rows remain within the bounds. These checks do not decode values or enable binary .xls import.


## Shared strings

The preflight decodes the BIFF8 SST into plain strings only when the caller explicitly opts in with `includeSharedStrings: true`. It supports compressed and UTF-16LE characters, including CONTINUE record width switches; rich-text formatting and bounded extension payloads are validated/skipped. Default preflight output does not include candidate strings. This fixture contains the synthetic candidate names and emails used by the focused decoding tests.


## Opt-in cell preview

Calling `preflightBiff8Workbook(bytes, { includeRows: true })` returns `worksheets[].rows` and `rowIndexes` only after structural and coordinate checks. The positive fixture decodes exactly:
- Header: `Name, Email, Phone, Role`
- Candidate 1: `Riya Sharma, riya@example.com, 9876543210, Recruiter`
- Candidate 2: `Aman Verma, aman@example.com, 9876543211, Sourcer`

Supported preview records are LABELSST, NUMBER, RK, MULRK, BOOLERR, BLANK and MULBLANK. Formula and inline LABEL/RSTRING records fail closed. Default preflight output does not include strings or worksheet rows.
