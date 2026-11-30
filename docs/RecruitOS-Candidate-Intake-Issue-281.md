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

- CSV and .xlsx are parsed through the existing bounded data-migration parser.
- File limit: 10 MB. Batch limit: 5,000 rows.
- A header-only CSV template is available.
- Column mapping covers name, email, phone, role, location, experience, skills, work history, education, recruiter assignment, vendor assignment and source.
- Recruiter/vendor mappings must resolve to exactly one active workspace record; unknown or ambiguous assignments are row errors, not new records.
- The preview supports row editing, validation messages, duplicate checks against existing candidates and within the upload, weak name/role warnings, and skip controls.
- Required fields: name, role, and at least one valid email or phone.
- Exact duplicates are blocked; there is no automatic merge.
- The import is persisted as one workspace batch only after a final confirmation. A failed workspace write reports zero imported rows.

### Known format limitation

Legacy binary BIFF .xls files are not yet supported because the repository has no XLS/BIFF parser dependency. The UI accepts .xls selection only to show a clear conversion error; users must save those workbooks as .xlsx or CSV. .xlsx and CSV are supported. This limitation must be resolved before Issue #281 can be closed.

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
