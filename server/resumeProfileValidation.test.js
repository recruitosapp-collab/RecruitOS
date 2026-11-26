import test from "node:test"
import assert from "node:assert/strict"
import { validateResumeProfileDraft, resumeProfileValidationLimits } from "./resumeProfileValidation.js"

const sourceText = [
  "Rajesh Yadav", "Email: rajesh@example.com", "Phone: +91 98765 43210",
  "Location: Bareilly, Uttar Pradesh",
  "Senior Talent Acquisition Manager with 8 years of experience",
  "Skills: React, Node.js and PostgreSQL",
  "ABC Technologies — Senior Recruiter — 2020 to Present",
  "Managed technical hiring and vendor coordination",
  "MBA, Human Resources, Bareilly University, 2018",
].join("\n")

function validOutput() {
  return {
    profile: {
      name: "Rajesh Yadav", email: "rajesh@example.com", phone: "+91 98765 43210",
      location: "Bareilly, Uttar Pradesh", currentRole: "Senior Talent Acquisition Manager",
      yearsExperience: 8, skills: ["React", "Node.js", "PostgreSQL"],
      employment: [{ employer: "ABC Technologies", title: "Senior Recruiter", start: "2020", end: "Present", highlights: ["Managed technical hiring"] }],
      education: [{ institution: "Bareilly University", qualification: "MBA, Human Resources", year: "2018" }],
      noticePeriod: null, currentCtc: null, expectedCtc: null,
    },
    evidence: [
      { path: "name", value: "Rajesh Yadav", quote: "Rajesh Yadav" },
      { path: "email", value: "rajesh@example.com", quote: "Email: rajesh@example.com" },
      { path: "phone", value: "+91 98765 43210", quote: "Phone: +91 98765 43210" },
      { path: "location", value: "Bareilly, Uttar Pradesh", quote: "Location: Bareilly, Uttar Pradesh" },
      { path: "currentRole", value: "Senior Talent Acquisition Manager", quote: "Senior Talent Acquisition Manager with 8 years of experience" },
      { path: "yearsExperience", value: 8, quote: "with 8 years of experience" },
      { path: "skills.0", value: "React", quote: "Skills: React, Node.js and PostgreSQL" },
      { path: "skills.1", value: "Node.js", quote: "Skills: React, Node.js and PostgreSQL" },
      { path: "skills.2", value: "PostgreSQL", quote: "Skills: React, Node.js and PostgreSQL" },
      { path: "employment.0.employer", value: "ABC Technologies", quote: "ABC Technologies — Senior Recruiter — 2020 to Present" },
      { path: "employment.0.title", value: "Senior Recruiter", quote: "ABC Technologies — Senior Recruiter — 2020 to Present" },
      { path: "employment.0.start", value: "2020", quote: "ABC Technologies — Senior Recruiter — 2020 to Present" },
      { path: "employment.0.end", value: "Present", quote: "ABC Technologies — Senior Recruiter — 2020 to Present" },
      { path: "employment.0.highlights.0", value: "Managed technical hiring", quote: "Managed technical hiring and vendor coordination" },
      { path: "education.0.institution", value: "Bareilly University", quote: "Bareilly University, 2018" },
      { path: "education.0.qualification", value: "MBA, Human Resources", quote: "MBA, Human Resources, Bareilly University, 2018" },
      { path: "education.0.year", value: "2018", quote: "Bareilly University, 2018" },
    ],
    uncertainties: ["Notice period was not stated."],
  }
}

test("accepts a fully source-supported structured profile", () => {
  const result = validateResumeProfileDraft({ content: JSON.stringify(validOutput()), sourceText })
  assert.equal(result.ok, true)
  assert.equal(result.evidence.verifiedFields, 17)
  assert.equal(result.evidence.totalFields, 17)
  assert.deepEqual(result.warnings, [])
  assert.equal(result.profile.email, "rajesh@example.com")
})
test("accepts a single fenced JSON block from local models", () => {
  const fence = String.fromCharCode(96).repeat(3)
  const result = validateResumeProfileDraft({ content: fence + "json\n" + JSON.stringify(validOutput()) + "\n" + fence, sourceText })
  assert.equal(result.ok, true)
})
test("normalizes whitespace and Unicode before checking exact source quotations", () => {
  const output = validOutput(); output.evidence[0].quote = "  RAJESH   YADAV "
  assert.equal(validateResumeProfileDraft({ content: JSON.stringify(output), sourceText }).ok, true)
})
test("flags populated values without source evidence", () => {
  const output = validOutput(); output.evidence = output.evidence.filter((entry) => entry.path !== "email")
  const result = validateResumeProfileDraft({ content: JSON.stringify(output), sourceText })
  assert.equal(result.ok, false)
  assert.ok(result.warnings.some((entry) => entry.code === "MISSING_EVIDENCE" && entry.path === "email"))
})
test("flags quotations not present in the source", () => {
  const output = validOutput(); output.evidence[0].quote = "Rajesh Yadav is a certified surgeon"
  const result = validateResumeProfileDraft({ content: JSON.stringify(output), sourceText })
  assert.ok(result.warnings.some((entry) => entry.code === "QUOTE_NOT_IN_SOURCE" && entry.path === "name"))
})
test("flags evidence values that differ from profile values", () => {
  const output = validOutput(); output.evidence[0].value = "Rajesh Kumar"
  const result = validateResumeProfileDraft({ content: JSON.stringify(output), sourceText })
  assert.ok(result.warnings.some((entry) => entry.code === "EVIDENCE_VALUE_MISMATCH" && entry.path === "name"))
})
test("flags quotations that do not contain the claimed value", () => {
  const output = validOutput(); output.evidence[0].quote = "Bareilly University, 2018"
  const result = validateResumeProfileDraft({ content: JSON.stringify(output), sourceText })
  assert.ok(result.warnings.some((entry) => entry.code === "VALUE_NOT_IN_QUOTE" && entry.path === "name"))
})
test("rejects duplicate and orphan evidence paths", () => {
  const output = validOutput(); output.evidence.push(output.evidence[0], { path: "skills.99", value: "Rust", quote: "Rust" })
  const result = validateResumeProfileDraft({ content: JSON.stringify(output), sourceText })
  assert.ok(result.warnings.some((entry) => entry.code === "DUPLICATE_EVIDENCE"))
  assert.ok(result.warnings.some((entry) => entry.code === "ORPHAN_EVIDENCE"))
})
test("rejects unknown profile keys and unsafe field types", () => {
  const output = validOutput(); output.profile.bankAccount = "123456"
  let result = validateResumeProfileDraft({ content: JSON.stringify(output), sourceText })
  assert.ok(result.warnings.some((entry) => entry.code === "INVALID_PROFILE"))
  const invalid = validOutput(); invalid.profile.yearsExperience = "eight"
  result = validateResumeProfileDraft({ content: JSON.stringify(invalid), sourceText })
  assert.ok(result.warnings.some((entry) => entry.code === "INVALID_PROFILE"))
})
test("rejects malformed JSON and non-object output", () => {
  assert.equal(validateResumeProfileDraft({ content: "not json", sourceText }).warnings[0].code, "INVALID_JSON")
  assert.equal(validateResumeProfileDraft({ content: "[]", sourceText }).warnings[0].code, "INVALID_SHAPE")
})
test("does not mark an empty profile as review-ready", () => {
  const result = validateResumeProfileDraft({ content: JSON.stringify({ profile: {}, evidence: [], uncertainties: [] }), sourceText })
  assert.equal(result.ok, false)
  assert.ok(result.warnings.some((entry) => entry.code === "EMPTY_PROFILE"))
})
test("rejects oversized and empty source or model output", () => {
  assert.equal(validateResumeProfileDraft({ content: "{}", sourceText: "" }).warnings[0].code, "INVALID_SOURCE_TEXT")
  assert.equal(validateResumeProfileDraft({ content: " ", sourceText }).warnings[0].code, "INVALID_MODEL_OUTPUT")
  assert.equal(resumeProfileValidationLimits.maxSourceTextChars, 80_000)
  assert.equal(resumeProfileValidationLimits.maxModelOutputChars, 120_000)
})
test("bounds arrays and evidence entry counts", () => {
  const output = validOutput(); output.profile.skills = Array.from({ length: 81 }, (_, i) => "Skill " + i)
  let result = validateResumeProfileDraft({ content: JSON.stringify(output), sourceText })
  assert.ok(result.warnings.some((entry) => entry.code === "INVALID_PROFILE"))
  output.profile.skills = ["React"]
  output.evidence = Array.from({ length: 501 }, (_, i) => ({ path: "skills." + i, value: "React", quote: "React" }))
  result = validateResumeProfileDraft({ content: JSON.stringify(output), sourceText })
  assert.ok(result.warnings.some((entry) => entry.code === "EVIDENCE_REQUIRED"))
})
test("validation warnings never echo resume values or evidence quotations", () => {
  const output = validOutput(); output.evidence[0].quote = "Private value not in source"
  const result = validateResumeProfileDraft({ content: JSON.stringify(output), sourceText })
  const serialized = JSON.stringify(result.warnings)
  assert.equal(serialized.includes("rajesh@example.com"), false)
  assert.equal(serialized.includes("Private value not in source"), false)
})


test('does not echo arbitrary model-controlled evidence paths into warnings', () => {
  const output = validOutput()
  output.evidence[0].path = 'email: rajesh@example.com'
  const result = validateResumeProfileDraft({ content: JSON.stringify(output), sourceText })
  assert.ok(result.warnings.some((entry) => entry.code === 'INVALID_EVIDENCE_PATH'))
  assert.equal(JSON.stringify(result.warnings).includes('rajesh@example.com'), false)
})
