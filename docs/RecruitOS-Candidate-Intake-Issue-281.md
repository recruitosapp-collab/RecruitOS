# RecruitOS candidate intake — Issue #281

## Scope

This review-first candidate intake change adds local CV text extraction and controlled CSV/XLSX bulk import to the existing Candidates workspace. It is kept in PR #282 as a separate reviewable change based on the canonical consolidation branch.

## CV-assisted profile creation

- Supported extraction inputs: PDF, DOCX, RTF and UTF-8 TXT.
- Text extraction runs locally in the browser; no CV is sent to an AI provider.
- PDF extraction reads common embedded text operators. Scanned/image-only PDFs, OCR and complex font maps may be incomplete; the UI warns the reviewer.
- Extracted values are evidence-backed heuristics. Missing or uncertain fields are flagged; the code does not fabricate values.
- Full name, email, phone, location, role, experience, skills, work history and education are editable before save.
- If extraction fails, the same review form opens blank so the user can complete it manually.
- No candidate or document is persisted until the user confirms candidate creation.

## Private original CV handling

- The original file is held in browser memory during review.
- After explicit confirmation, the candidate workspace record is persisted, then the original CV is sent through the existing authenticated /api/documents private-file flow.
- The document is linked by candidate ID and relatedRecordType=Candidates.
- The existing Worker document service encrypts the private file and applies the existing role/tenant document access controls.
- Consent defaults to Not captured; upload does not imply consent to share.
- No retention date or review status is inferred. Existing owner-only retention review and deletion gates remain authoritative.
- If the document write is ambiguous or fails, the candidate is kept visible and the same document ID can be retried. The UI reports the partial state instead of claiming the CV was saved.

## Bulk CSV / Excel import

- CSV and .xlsx use the existing bounded data-migration parser; legacy binary BIFF8 .xls uses the bounded in-repository adapter described below.
- File limit: 10 MB. Batch limit: 5,000 rows.
- A header-only CSV template is available.
- Column mapping covers name, email, phone, role, location, experience, skills, work history, education, recruiter assignment, vendor assignment and source.
- Recruiter/vendor mappings must resolve to exactly one active workspace record; unknown or ambiguous assignments are row errors, not new records.
- The preview supports row editing, validation messages, duplicate checks against existing candidates and within the upload, weak name/role warnings, and skip controls.
- Required fields: name, role, and at least one valid email or phone.
- Exact duplicates are blocked; there is no automatic merge.
- The import is persisted as one workspace batch only after a final confirmation. A failed workspace write reports zero imported rows.

### Legacy BIFF8 `.xls` parsing — implementation in review, not yet release-accepted

- The binary CFB/BIFF8 path now uses the in-repository dependency-free structural preflight, bounded SST/CONTINUE decoding, worksheet bounds and opt-in cell-value/row decoding. No third-party parser dependency was installed; TabularJS remains rejected by the separate source/security review.
- The parser is connected to the existing candidate import parser and returns the same `{ headers, records }` contract used by CSV/XLSX. The existing Candidates UI therefore opens the same editable column-mapping and row-review flow; no candidate is saved during parsing or preview.
- The current BIFF8 adapter accepts exactly one decoded worksheet and requires the first physical worksheet row (row 1) to contain non-empty, unique, mappable headings. It preserves source row numbers and skips blank rows.
- Additional import bounds: 10 MiB file, 5,000 candidate rows, 256 columns, 4,096 characters per cell, and 1,000,000 aggregate text characters. Multi-sheet workbooks, malformed CFB/FAT/MiniFAT/DIFAT/BIFF/SST records, invalid row/cell coordinates, formulas/inline-string records, unsupported cell values, duplicate headings and oversized text are rejected before candidate staging.
- Candidate row decoding rejects hidden/very-hidden worksheets, non-canonical BOF lengths, malformed BOUNDSHEET flags/names, and password-encrypted BIFF8 workbooks carrying FILEPASS record `0x002f`; encrypted legacy workbooks must be unprotected or exported as non-encrypted `.xlsx`/CSV.
- The shared CSV/XLSX preview validator continues to enforce required name/role and email-or-phone fields, identifier formats, existing and within-file duplicate detection, row-level correction, and active workspace recruiter/vendor assignment. Final import still requires explicit confirmation and uses the existing single workspace batch persistence path. CV upload/private-document linking is unchanged.
- This is an implementation milestone, not Issue #281 acceptance. The exact parser-to-import integration tests and full repository `npm test`, Vite build and oxlint still need execution on the current head. Keep PR #282 Draft until all security, privacy, ownership, tenant and partial-failure acceptance checks pass.
- Other legacy binary XLS variants and unsupported BIFF cell records remain rejected. The ZIP-based XLSX path remains handled by the existing XLSX parser.

## Tests added

server/candidateIntake.test.js covers:

- TXT, DOCX, embedded PDF and Flate-compressed PDF extraction.
- Scanned/invalid/oversized CV handling.
- Evidence-backed profile extraction and missing-field flags.
- CSV and XLSX parsing.
- Header mapping and row correction.
- Active recruiter/vendor assignment resolution and rejection of unknown or ambiguous workspace assignments.
- Duplicate normalized heading rejection.
- Existing-record and within-upload duplicate detection.
- Weak name/role duplicate warnings.
- Batch persistence failure.
- Candidate persistence failure before private CV upload.
- Ambiguous private CV upload failure reporting.

## Safety and release gates

- No database migrations or RLS changes are included.
- No candidate data is created by extraction or preview.
- No Production database, Worker, DNS or Render changes are included.
- Do not deploy or run write-capable E2E until the stable Preview Worker has a proven isolated Preview database, tenant isolation and backup/rollback evidence.
- Full repository tests, lint, Vite build and isolated Preview E2E remain required before the PR can be considered complete.
