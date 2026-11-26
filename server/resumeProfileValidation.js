const MAX_SOURCE_TEXT_CHARS = 80_000
const MAX_MODEL_OUTPUT_CHARS = 120_000
const MAX_EVIDENCE_ITEMS = 500
const SCALAR_FIELDS = ["name", "email", "phone", "location", "currentRole", "yearsExperience", "noticePeriod", "currentCtc", "expectedCtc"]
const PROFILE_KEYS = new Set([...SCALAR_FIELDS, "skills", "employment", "education"])
const EMPLOYMENT_KEYS = new Set(["employer", "title", "start", "end", "highlights"])
const EDUCATION_KEYS = new Set(["institution", "qualification", "year"])

function issue(code, path, message) { return { code, path: path || null, message } }
function isRecord(value) { return Boolean(value && typeof value === "object" && !Array.isArray(value)) }
function rejectUnknownKeys(value, allowed, path) {
  if (Object.keys(value).some((key) => !allowed.has(key))) throw new TypeError(path + " contains unsupported fields.")
}
function nullableText(value, path, maxLength = 500) {
  if (value === undefined || value === null) return null
  if (typeof value !== "string") throw new TypeError(path + " must be text or null.")
  const result = value.trim()
  if (result.length > maxLength || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(result)) throw new TypeError(path + " exceeds its safe text limit.")
  return result || null
}
function textList(value, path, maxItems, maxLength = 500) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.length > maxItems) throw new TypeError(path + " must be a bounded list.")
  return value.map((item, index) => {
    const result = nullableText(item, path + "." + index, maxLength)
    if (!result) throw new TypeError(path + "." + index + " cannot be empty.")
    return result
  })
}
function normaliseProfile(input) {
  if (!isRecord(input)) throw new TypeError("profile must be an object.")
  rejectUnknownKeys(input, PROFILE_KEYS, "profile")
  const profile = Object.fromEntries(SCALAR_FIELDS.map((field) => [field, null]))
  for (const field of SCALAR_FIELDS) {
    if (field === "yearsExperience") {
      const value = input[field]
      if (value === undefined || value === null || value === "") profile[field] = null
      else if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 60) throw new TypeError("profile.yearsExperience must be a number from 0 to 60 or null.")
      else profile[field] = value
    } else profile[field] = nullableText(input[field], "profile." + field)
  }
  profile.skills = textList(input.skills, "profile.skills", 80)
  const employment = input.employment == null ? [] : input.employment
  if (!Array.isArray(employment) || employment.length > 30) throw new TypeError("profile.employment must be a bounded list.")
  profile.employment = employment.map((item, index) => {
    const path = "profile.employment." + index
    if (!isRecord(item)) throw new TypeError(path + " must be an object.")
    rejectUnknownKeys(item, EMPLOYMENT_KEYS, path)
    return {
      employer: nullableText(item.employer, path + ".employer"),
      title: nullableText(item.title, path + ".title"),
      start: nullableText(item.start, path + ".start", 100),
      end: nullableText(item.end, path + ".end", 100),
      highlights: textList(item.highlights, path + ".highlights", 20, 1_000),
    }
  })
  const education = input.education == null ? [] : input.education
  if (!Array.isArray(education) || education.length > 30) throw new TypeError("profile.education must be a bounded list.")
  profile.education = education.map((item, index) => {
    const path = "profile.education." + index
    if (!isRecord(item)) throw new TypeError(path + " must be an object.")
    rejectUnknownKeys(item, EDUCATION_KEYS, path)
    return {
      institution: nullableText(item.institution, path + ".institution"),
      qualification: nullableText(item.qualification, path + ".qualification"),
      year: nullableText(item.year, path + ".year", 100),
    }
  })
  return profile
}
function collectProfileValues(profile) {
  const values = []
  for (const field of SCALAR_FIELDS) if (profile[field] !== null) values.push({ path: field, value: String(profile[field]) })
  profile.skills.forEach((value, index) => values.push({ path: "skills." + index, value }))
  profile.employment.forEach((item, index) => {
    for (const field of ["employer", "title", "start", "end"]) if (item[field] !== null) values.push({ path: "employment." + index + "." + field, value: item[field] })
    item.highlights.forEach((value, i) => values.push({ path: "employment." + index + ".highlights." + i, value }))
  })
  profile.education.forEach((item, index) => {
    for (const field of ["institution", "qualification", "year"]) if (item[field] !== null) values.push({ path: "education." + index + "." + field, value: item[field] })
  })
  return values
}
function allowedEvidencePath(path) {
  return /^(?:name|email|phone|location|currentRole|yearsExperience|noticePeriod|currentCtc|expectedCtc|skills\.(?:0|[1-9]\d?)|employment\.(?:0|[1-9]\d?)\.(?:employer|title|start|end)|employment\.(?:0|[1-9]\d?)\.highlights\.(?:0|[1-9]\d?)|education\.(?:0|[1-9]\d?)\.(?:institution|qualification|year))$/.test(path)
}

function normaliseEvidenceText(value) {
  return value.normalize("NFKC").replace(/[\u200b-\u200d\ufeff]/g, "").replace(/\s+/g, " ").trim().toLocaleLowerCase("en")
}
function parseModelJson(content) {
  let source = content.trim().replace(/^\uFEFF/, "")
  const fence = String.fromCharCode(96).repeat(3)
  if (source.startsWith(fence)) {
    const firstLine = source.indexOf("\n")
    const closing = source.lastIndexOf(fence)
    const header = firstLine > 0 ? source.slice(0, firstLine).slice(fence.length).trim().toLowerCase() : ""
    if (firstLine > 0 && closing > firstLine && closing === source.length - fence.length && (!header || header === "json")) {
      source = source.slice(firstLine + 1, closing).trim()
    }
  }
  return JSON.parse(source)
}

export function validateResumeProfileDraft({ content, sourceText }) {
  if (typeof sourceText !== "string" || !sourceText.trim() || sourceText.length > MAX_SOURCE_TEXT_CHARS) {
    return { ok: false, profile: null, evidence: { verifiedFields: 0, totalFields: 0 }, uncertainties: [], warnings: [issue("INVALID_SOURCE_TEXT", null, "Provide a reviewed resume text preview within the 80,000-character limit.")] }
  }
  if (typeof content !== "string" || !content.trim() || content.length > MAX_MODEL_OUTPUT_CHARS) {
    return { ok: false, profile: null, evidence: { verifiedFields: 0, totalFields: 0 }, uncertainties: [], warnings: [issue("INVALID_MODEL_OUTPUT", null, "The structured model output is empty or exceeds its safe size limit.")] }
  }
  let parsed
  try { parsed = parseModelJson(content) }
  catch { return { ok: false, profile: null, evidence: { verifiedFields: 0, totalFields: 0 }, uncertainties: [], warnings: [issue("INVALID_JSON", null, "The model output is not one complete JSON object. Keep the editable draft and try again.")] } }
  if (!isRecord(parsed)) {
    return { ok: false, profile: null, evidence: { verifiedFields: 0, totalFields: 0 }, uncertainties: [], warnings: [issue("INVALID_SHAPE", null, "The model output must be a JSON object with profile, evidence and uncertainties.")] }
  }
  let profile
  try {
    rejectUnknownKeys(parsed, new Set(["profile", "evidence", "uncertainties"]), "output")
    profile = normaliseProfile(parsed.profile)
  } catch (error) {
    return { ok: false, profile: null, evidence: { verifiedFields: 0, totalFields: 0 }, uncertainties: [], warnings: [issue("INVALID_PROFILE", null, error.message || "The profile fields do not match the supported schema.")] }
  }
  let uncertainties
  try { uncertainties = textList(parsed.uncertainties, "uncertainties", 50, 500) }
  catch (error) {
    return { ok: false, profile, evidence: { verifiedFields: 0, totalFields: 0 }, uncertainties: [], warnings: [issue("INVALID_UNCERTAINTIES", null, error.message || "Uncertainty notes are invalid.")] }
  }
  const warnings = []
  if (!Array.isArray(parsed.evidence) || parsed.evidence.length > MAX_EVIDENCE_ITEMS) warnings.push(issue("EVIDENCE_REQUIRED", null, "The model must provide a bounded evidence list for populated profile fields."))
  const values = collectProfileValues(profile)
  if (!values.length) warnings.push(issue("EMPTY_PROFILE", null, "No candidate profile values were extracted; review the original resume and model output."))
  const expectedByPath = new Map(values.map((entry) => [entry.path, entry.value]))
  const evidenceByPath = new Map()
  const source = normaliseEvidenceText(sourceText)
  for (const entry of Array.isArray(parsed.evidence) ? parsed.evidence : []) {
    if (!isRecord(entry) || typeof entry.path !== "string" || (typeof entry.value !== "string" && typeof entry.value !== "number") || typeof entry.quote !== "string") {
      warnings.push(issue("INVALID_EVIDENCE_ENTRY", null, "An evidence entry has an invalid shape."))
      continue
    }
    const path = entry.path.trim()
    if (path.length > 160 || entry.quote.length > 1_000 || !entry.quote.trim()) {
      warnings.push(issue("INVALID_EVIDENCE_ENTRY", null, "An evidence path or quote exceeds its safe limit."))
      continue
    }
    if (!allowedEvidencePath(path)) {
      warnings.push(issue("INVALID_EVIDENCE_PATH", null, "An evidence path is outside the supported profile schema."))
      continue
    }
    if (evidenceByPath.has(path)) {
      warnings.push(issue("DUPLICATE_EVIDENCE", path, "A profile field has more than one evidence entry."))
      continue
    }
    evidenceByPath.set(path, { value: String(entry.value).trim(), quote: entry.quote.trim() })
  }
  let verifiedFields = 0
  for (const expected of values) {
    const evidence = evidenceByPath.get(expected.path)
    if (!evidence) { warnings.push(issue("MISSING_EVIDENCE", expected.path, "This populated value has no source quotation.")); continue }
    if (evidence.value !== expected.value) { warnings.push(issue("EVIDENCE_VALUE_MISMATCH", expected.path, "The evidence value does not match the structured profile value.")); continue }
    const quote = normaliseEvidenceText(evidence.quote)
    if (!source.includes(quote)) { warnings.push(issue("QUOTE_NOT_IN_SOURCE", expected.path, "The quoted evidence cannot be found in the reviewed resume text.")); continue }
    if (!quote.includes(normaliseEvidenceText(expected.value))) { warnings.push(issue("VALUE_NOT_IN_QUOTE", expected.path, "The quoted evidence does not contain the structured value.")); continue }
    verifiedFields += 1
  }
  for (const path of evidenceByPath.keys()) if (!expectedByPath.has(path)) warnings.push(issue("ORPHAN_EVIDENCE", path, "Evidence refers to a field that is not populated in the profile."))
  return { ok: warnings.length === 0 && values.length > 0, profile, evidence: { verifiedFields, totalFields: values.length }, uncertainties, warnings: warnings.slice(0, 100) }
}

export const resumeProfileValidationLimits = Object.freeze({
  maxSourceTextChars: MAX_SOURCE_TEXT_CHARS,
  maxModelOutputChars: MAX_MODEL_OUTPUT_CHARS,
  maxEvidenceItems: MAX_EVIDENCE_ITEMS,
})
