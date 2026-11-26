# RecruitOS — Review-first resume candidate import planning

## Scope

This increment adds a provider-independent, read-only planner after PDF/DOCX/TXT extraction and source-evidence validation. It prepares a candidate-shaped draft and duplicate/ownership review signals, but does not call the ATS write path.

## Validation and duplicate matching

- The planner reruns `validateResumeProfileDraft` against the reviewed source text and structured output. A browser-supplied `ok` flag is not trusted.
- Exact normalized email and exact digit-normalized phone matches are strong duplicate signals, consistent with the existing Candidates form. Email and phone matches that point to different records remain separate and block the new import as ambiguous.
- Same normalized name plus target role is only a weak manual-review signal; it is not treated as an identity match.
- Invalid contact formats are withheld from the proposed candidate fields and preserved in the unmapped review data. Valid contact formatting is preserved in the draft while normalized values are used only for duplicate matching.
- Match summaries contain candidate ID, record code, name, matched identifier types and recruiter ownership status, but do not return stored email or phone values. At most 100 match details are returned while the total count and truncation flag preserve the fact that more matches exist.

## Ownership and consent

- Existing recruiter assignment is classified as assigned, inactive, unassigned or unresolved from the current candidate/recruiter references.
- An assigned, inactive or unresolved owner requires owner review. Conflicting recruiter ID/name references and unknown recruiter status are unresolved. The planner never changes an existing recruiter assignment and never reassigns a duplicate to the current actor.
- New drafts do not infer recruiter/vendor attribution, consent, consent date or retention date. Consent remains `Not captured`.

## Candidate draft mapping

The planner maps the fields supported by the current Candidates form: name, current role, valid email/phone, location, experience, skills, work history (including extracted highlights) and education. Malformed contact values are withheld and require manual correction. Notice period and current/expected CTC are preserved in `unmappedFields` because the current form does not provide corresponding fields. They are not silently discarded or written elsewhere.

## Hard safety boundary

Every result sets `approvalRequired=true`, `canCreateCandidate=false` and `writePerformed=false`. No candidate ID or record code is generated. No candidate, submission, document, recruiter, vendor or consent record is created or modified. The caller must provide only candidates and recruiters visible in the actor's authorized workspace; this pure helper does not establish tenant isolation or replace server authorization.

## Verification

`server/resumeCandidateImportReview.test.js` covers source-evidence revalidation, exact email/phone duplicate matches, cross-record ambiguity, recruiter ownership status, stale ownership references, unsupported field preservation, invalid contact handling, consent defaults, no generated IDs, weak name/role signals, failed evidence validation, bounded inputs and capped match output.

Full API integration, candidate UI review screen, authenticated tenant-scoped reads, signed-in browser testing and the final human-approved ATS write path remain separate work. No candidate import or database mutation is performed by this increment.
