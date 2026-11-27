# AI Interview Evidence Summaries

Status: local-only, review-first Phase 2 draft capability.

## Scope

RecruitOS can prepare an editable summary draft from interview feedback notes using the already configured local Ollama service. The user pastes one source note per line in AI Assistant. The server assigns stable source IDs and builds the prompt; client-supplied prompt text is not used for this task.

## Output contract

The local model must return JSON containing:
- `evidence`: exact quotations linked to a source-note ID;
- `summary`, `strengths`, `concerns` and `conflicts`: factual statements that reference one or more evidence IDs;
- `unknowns` and `followUpQuestions`: items for human follow-up;
- `recommendation`: always `null`.

The server rejects unknown fields, unknown source IDs, non-verbatim quotations, unsupported statements without evidence references, unused evidence, malformed JSON, oversized output and any non-null recommendation. Invalid model output is not returned to the UI.

## Guardrails

- Both AI Assistant and Interviews read permission are required.
- Processing uses only the local Ollama endpoint; no external provider is called.
- Maximum 40 notes, 2,400 characters per note and 24,000 combined source characters.
- Source notes are not persisted. Audit metadata records the task/model/local-only/credit and evidence-validation event only, never note text or quotations.
- The task consumes one existing AI generation credit on a successful local model response, including a response rejected by evidence validation. This matches the current per-generation metering behaviour.
- No candidate score, ranking, hiring/rejection/shortlisting recommendation, outcome selection or interview/candidate record update is produced.
- The result is an editable draft. It is not saved back to the interview record.

## Human review and limitations

A verbatim quotation check proves only that a quote occurs in a supplied note; it does not prove the note is accurate, complete, fair or correctly interpreted. Reviewers must compare every summary item with the original feedback, resolve conflicts, and assess missing evidence themselves. Do not include unnecessary personal identifiers or sensitive details in pasted notes.

Agreement/invoice extraction, persistent interview-summary history, structured feedback imports and signed-in browser verification remain separate work. No production migration or deployment is required for this local AI-only increment.
