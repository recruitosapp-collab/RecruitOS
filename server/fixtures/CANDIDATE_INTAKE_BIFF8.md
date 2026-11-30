# Candidate Intake BIFF8 fixtures

These are synthetic, non-personal test fixtures for the remaining Issue #281 legacy \`.xls\` acceptance item.

## Fixture provenance

- Positive workbook: created from a two-row synthetic Candidates sheet with LibreOffice 25.2.3.2 using the “MS Excel 97” export filter. It was reopened and round-tripped to XLSX with LibreOffice; the values were independently read back with openpyxl.
- Container: CFB v3, 512-byte sectors, 64-byte mini-sectors.
- Workbook stream: 2,165 bytes, BIFF8 BOF version \`0x0600\`, 113 bounded records and two EOF records (workbook globals and worksheet).
- The test fixture module stores zlib-compressed base64 to keep the binary fixtures reviewable as UTF-8 source.

## Malformed fixtures

- \`malformedCfbMiniFatLoop\`: the CFB MiniFAT entry for mini-sector 0 is changed from sector 1 to sector 0, creating a self-referential chain. LibreOffice 25.2.3.2 recovered this malformed file as an empty worksheet rather than rejecting it; the RecruitOS importer must reject it and must never treat partial/empty recovery as a successful import.
- \`malformedBiffBofLength\`: the first BIFF BOF record length is changed to \`0xffff\`, which exceeds the 2,165-byte Workbook stream. LibreOffice reports that the source file cannot be loaded.

## Fixture SHA-256

| Fixture | SHA-256 |
|---|---|
| Valid BIFF8 workbook | \`f9d61368c345b7b8cfc3375136df768f66da50ad2897823b968a83a8fd7c1301\` |
| CFB MiniFAT self-loop | \`c72888e4237d0acf8432ff274a45bbe25f8a497f962861c61a70ca011d439711\` |
| BIFF BOF length overflow | \`cd9b44887c53512527825420510a216471b5d2e3f885ff529ff1a595fde95e5a\` |

## Parser evaluation (not an approval)

- **TabularJS 2.2.0** is a plausible current candidate: MIT licensed, released 2026-10-29, advertises BIFF8 \`.xls\` support, 540 automated tests, CFB allocation limits and sector-chain loop rejection. Its documentation also says truncated \`.xls\` input can return the portion that was readable. That behavior is unsafe for bulk intake unless RecruitOS adds an independent completeness check and refuses partial imports. The parser source has not yet been audited and the package could not be downloaded in this environment, so no dependency or support claim is added.
- **SheetJS Community Edition 0.20.3** is Apache-2.0 and its official documentation identifies the CDN tarball as authoritative; the public npm \`xlsx\` registry entry is stale at 0.18.5. The official docs recommend vendoring the exact tarball for stability. It was not selected because the exact artifact/source could not be fetched and integrity-pinned in this environment.
- Do not use the stale npm \`xlsx@0.18.5\`, republished forks, or a runtime CDN import.

References:
- [TabularJS 2.2.0 changelog](https://tabularjs.com/docs/changelog/)
- [TabularJS API and XLS reader behavior](https://tabularjs.com/docs/api/)
- [TabularJS repository and MIT license](https://github.com/jspreadsheet/tabularjs)
- [SheetJS official Node installation and vendoring guidance](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/)

## Required parser acceptance

Before enabling \`.xls\`:
1. Complete a source-level review of the exact pinned parser artifact, including CFB FAT/DIFAT/MiniFAT chain bounds, cycle detection, BIFF record length/EOF checks, and allocation behavior.
2. Pin the exact artifact and verify its SHA-512 integrity; prefer a vendored artifact over a mutable or runtime CDN dependency.
3. Enforce RecruitOS limits before/while parsing: 10 MiB maximum input, bounded sheet/row/column/cell/record counts, no macros or external links, and no formula evaluation.
4. Parse the positive fixture into exactly two preview rows with source-backed values.
5. Reject both malformed fixtures before rows are staged; do not silently accept an empty/partial workbook.
6. Preserve explicit user review/confirmation, existing duplicate checks, tenant/recruiter/vendor ownership, private CV linking, and partial-failure reporting.
7. Keep the existing \`.xls\` rejection until every parser and import regression test passes.

These fixtures validate their own CFB/BIFF structure; they do **not** claim that a production parser has passed them yet.
