# RecruitOS — Local Resume File Extraction

## Scope

The AI Assistant CV task accepts pasted text or a PDF, DOCX or UTF-8 TXT file. The authenticated same-origin Node API extracts a bounded text preview only. The browser displays that preview in the existing editable CV text field. The user must separately choose **Generate draft** before the configured local Ollama model receives the text.

This flow does not create a candidate, update an ATS record, send an email, persist the uploaded binary, or call an external AI provider. The extraction endpoint does not reserve or spend AI credits. A metadata-only audit event records the format, character-count field and local-preview action; it does not record the filename, extracted text or file bytes.

## Limits and validation

- Maximum input file: 15 MiB.
- Maximum returned preview: 80,000 characters; truncation is explicitly warned.
- DOCX: reads only `word/document.xml`, validates ZIP entry bounds and CRC, rejects encrypted/ZIP64 archives, and supports stored/deflate entries.
- PDF: extracts common embedded text-showing operators from unfiltered or FlateDecode streams, with bounded decompression.
- TXT: requires valid UTF-8.
- Extension, declared MIME type and file signature are checked.
- Unsupported formats, malformed archives, invalid streams and empty/scanned-only documents fail closed.
- The API is behind the existing authenticated AI Assistant permission and a bounded request-body limit.

## Known limitations

This is a conservative text-preview extractor, not a full PDF/DOCX rendering engine. It does not perform OCR, extract text from images, parse PDF object streams, fully resolve ToUnicode CMaps, support every PDF filter, or include DOCX headers/footers and embedded objects. Complex fonts, nested PDF literal strings and unsupported compression may yield incomplete text or a visible warning. Review the original resume against the preview before generation.

## Human review

Extraction never triggers AI generation. The preview remains editable. AI output remains a draft and must be checked by a human before any candidate profile, requirement, communication or hiring decision is changed.

## Verification

- `server/resumeTextExtraction.test.js`: 15 focused cases covering text, DOCX ZIP/CRC/encryption/multi-disk/unsupported compression, PDF literal/hex/Flate, unsupported-filter warning, scanned-PDF rejection, MIME mismatch and size-limit handling.
- `server/aiResumeExtractionApi.test.js`: authentication ordering, metadata-only audit, no file persistence/credit spend and UI separation.
- Full repository test/build/lint and a signed-in local browser walkthrough remain release-validation items.
