# RecruitOS — Review-first structured resume profile validation

## Scope

After the user reviews the extracted PDF/DOCX/TXT preview and explicitly generates a local Ollama CV draft, the AI Assistant can validate the structured JSON against the reviewed source text. This is a second, explicit, provider-independent check; it does not call the model again.

## Supported profile schema

The profile contains name, email, phone, location, current role, years of experience, skills, employment history, education, notice period, current CTC and expected CTC. Unknown fields and invalid types are rejected. Collections and text lengths are bounded.

The model is asked to return one JSON object with:
- profile: normalized candidate fields;
- evidence: one {path,value,quote} item for every populated scalar or nested field;
- uncertainties: unresolved facts for a human to confirm.

Evidence paths use stable indexes such as skills.0, employment.0.employer and education.0.year.

## Validation rules

- Model output must be one JSON object (a single JSON code fence is accepted).
- Every populated value must have exactly one evidence item.
- The evidence value must equal the structured field.
- The quoted text must occur in the reviewed resume preview after Unicode, case and whitespace normalization.
- The quote must contain the claimed value.
- Evidence paths must match the fixed profile schema; model-controlled paths are never echoed into warnings.
- Duplicate, missing, mismatched and orphan evidence is surfaced as a warning.
- Empty profiles, malformed JSON, unsupported fields, invalid types and oversized inputs are not marked review-ready.
- Warning messages contain field paths and reason codes, never resume values or quoted personal data.

A successful check means that the model supplied matching source quotations. It does not prove semantic correctness, employment authenticity, identity, qualification validity or suitability for a job. Human review against the original resume remains mandatory.

## API and privacy

POST /api/ai/validate-resume-profile is inside the existing authenticated AI Assistant route guard. Source text is limited to 80,000 characters and model output to 120,000 characters. The endpoint does not call Ollama, reserve or spend AI credits, persist the resume/profile, write a candidate record or trigger any hiring action. Audit evidence contains only validation counts and local-only metadata.

The browser retains the editable model output. Editing the output or source clears the previous validation result. No candidate import action is exposed by this flow.

## Verification

server/resumeProfileValidation.test.js covers valid evidence, fenced JSON, Unicode/whitespace normalization, missing and fabricated quotes, value mismatch, duplicate/orphan evidence, unknown keys, invalid types, malformed JSON, empty profiles, size limits and warning PII minimisation.

server/aiResumeExtractionApi.test.js checks authentication ordering, request bounds, metadata-only audit and the absence of file persistence or credit spending. Full repository tests/build/lint and signed-in browser verification remain pending.
