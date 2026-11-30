# RecruitOS Candidate AI Processing Consent

## Scope

This control applies to local-Ollama candidate CV parsing and candidate-to-requirement matching. It does not grant consent for Google Gemini, other external AI providers, interview recording, video capture, voice analysis or transcription.

## Consent requirements

- General candidate processing consent and AI-assisted processing consent are separate records.
- AI-assisted processing requires both statuses to be \`Captured\`, both dates to be valid and not more than one day ahead of the server UTC date (to allow a local-calendar timezone boundary), and a non-empty evidence reference.
- Only the workspace Owner can capture or change AI-processing consent. Any authorized Candidate-module editor can record withdrawal.
- Withdrawal of general consent also withdraws AI-processing consent. Resetting general consent to \`Not captured\` clears the AI-processing consent so it cannot silently reactivate later.
- The evidence reference is a manual reference to a signed form or recorded consent evidence. RecruitOS stores the reference but does not digitally verify a signature or candidate identity. Do not mark consent captured until the candidate has explicitly agreed and the evidence is retained under the organization's process.
- Non-Owner workspace responses expose only whether an evidence reference exists; the reference itself is Owner-only.

## Local candidate matching

- The browser sends a requirement ID and candidate IDs, not a client-built prompt.
- The server resolves all records from the current tenant's workspace and rechecks consent before reserving credits or calling Ollama.
- A maximum of 50 candidates is allowed and the requirement must be active.
- The prompt includes only candidate record code, skills, experience, current role, location and notice period. Names, email addresses, phone numbers, compensation and CV text are excluded. Contact-like patterns in included profile fields are redacted.
- The prompt instructs the model to treat profile fields as untrusted data, use only supplied evidence and never make a hiring decision.

## Local CV parsing

- The browser must select a candidate with current AI-processing consent and sends the candidate ID plus CV text (maximum 80,000 characters).
- The server resolves the candidate in the tenant workspace and rechecks both consent records and the evidence reference before reserving credits.
- CV text is sent only to the configured local Ollama endpoint. The Gemini route continues to accept job-description generation only.
- The raw CV prompt is not written to the RecruitOS audit event. The route records a processing-start event before calling Ollama; if audit persistence fails, the reservation is released and the model is not called.
- Recruiters must verify that pasted CV text belongs to the selected candidate. The application cannot independently prove that relationship.

## Credit and audit controls

- Existing durable Node reservation RPCs are used: reserve before local model execution, settle after successful generation, and release the same generation ID on failure.
- Idempotency header/body conflicts are rejected and duplicate generation IDs are rejected before a second provider call.
- Audit records include task, model, local-only marker, credit marker, requirement/candidate record code and candidate count where applicable. They do not include prompts or CV text.
- Candidate matching is assistive only. A human recruiter must review the evidence and make all hiring decisions.

## Limitations and release gates

- There is no candidate self-service signed-consent portal or cryptographic signature verification in this batch.
- Voice/video interview recording, voice analysis and transcription are not implemented by this control. The existing Interviews module schedules interviews; it is not an AI recording route.
- The route is local-Ollama only and remains subject to the Node tenant-binding and durable credit reservation release gates.
- Do not deploy or run write-capable Preview E2E until a separate Preview Supabase project and tenant isolation are proven.
