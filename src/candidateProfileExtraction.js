const FIELD_KEYS = ['name', 'email', 'phone', 'location', 'role', 'experience', 'skills', 'workHistoryText', 'educationText']
const SECTION_HEADING = /^(?:work\s+experience|professional\s+experience|employment(?:\s+history)?|experience|education|academics|skills|key\s+skills|technical\s+skills|projects|certifications|summary|profile|objective|personal\s+details|contact(?:\s+details)?|languages|references)\s*:?\s*$/i
function cleanLine(value) { return String(value || '').replace(/^[\s•●▪◦\-–—*]+/, '').trim() }
function isSectionHeading(value) { return SECTION_HEADING.test(cleanLine(value)) }
function captureLabeled(lines, pattern) {
  for (const line of lines) {
    const match = line.match(pattern)
    if (match && match[1]?.trim()) return { value: match[1].trim(), quote: line.trim(), confidence: 'high' }
  }
  return null
}
function sectionText(lines, pattern) {
  const start = lines.findIndex((line) => pattern.test(line.trim()))
  if (start < 0) return null
  const first = lines[start].replace(pattern, '').replace(/^[:\s-]+/, '').trim()
  const collected = first ? [first] : []
  for (let index = start + 1; index < lines.length; index += 1) {
    if (isSectionHeading(lines[index])) break
    if (lines[index].trim()) collected.push(cleanLine(lines[index]))
  }
  const value = collected.join('\n').trim()
  return value ? { value, quote: collected.slice(0, 3).join(' · '), confidence: 'medium' } : null
}
function normalizeSkills(value) {
  return [...new Set(String(value || '').split(/[,;|•·\n]+/).map((item) => cleanLine(item)).filter(Boolean))].slice(0, 80)
}
function likelyNameLine(lines) {
  const ignored = /^(?:resume|curriculum vitae|cv|profile|professional profile|candidate profile|personal details|contact details)$/i
  for (const line of lines.slice(0, 6)) {
    const value = cleanLine(line)
    const words = value.split(/\s+/)
    if (value.length < 3 || value.length > 80 || words.length < 2 || words.length > 5) continue
    if (ignored.test(value) || /[@\d]|https?:\/\/|www\./i.test(value)) continue
    if (!/^[\p{L}\p{M}][\p{L}\p{M} .'-]+$/u.test(value)) continue
    return { value, quote: line.trim(), confidence: 'medium' }
  }
  return null
}
export function extractCandidateProfileFromText(input) {
  if (typeof input !== 'string' || !input.trim()) throw new TypeError('Provide readable CV text before extracting a candidate draft.')
  if (input.length > 200_000) throw new TypeError('CV text exceeds the 200,000-character review limit.')
  const lines = input.replace(/\r\n?/g, '\n').split('\n').map((line) => line.trim()).filter(Boolean)
  const candidate = { name: '', email: '', phone: '', location: '', role: '', experience: '', skills: '', workHistoryText: '', educationText: '' }
  const evidence = {}
  const name = captureLabeled(lines, /^(?:full\s+name|candidate\s+name|name)\s*[:\-]\s*(.+)$/i) || likelyNameLine(lines)
  if (name) { candidate.name = name.value; evidence.name = name }
  const emailMatch = input.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)
  if (emailMatch) {
    candidate.email = emailMatch[0].trim()
    evidence.email = { value: candidate.email, quote: lines.find((line) => line.includes(emailMatch[0])) || emailMatch[0], confidence: 'high' }
  }
  const phone = captureLabeled(lines, /^(?:mobile|phone|telephone|contact\s*(?:number|no\.?)?)\s*[:\-]\s*(.+)$/i)
  const phoneMatch = phone || (() => {
    for (const line of lines) {
      const matches = line.match(/(?:\+\s?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?)?\d[\d\s().-]{5,}\d/g) || []
      const value = matches.find((item) => {
        const digits = item.replace(/\D/g, '')
        const compact = item.replace(/\s/g, '')
        return digits.length >= 7 && digits.length <= 15 && !/^(?:19|20)\d{2}(?:[-/](?:19|20)?\d{2})?$/.test(compact)
      })
      if (value) return { value: value.trim(), quote: line, confidence: 'medium' }
    }
    return null
  })()
  if (phoneMatch) { candidate.phone = phoneMatch.value; evidence.phone = phoneMatch }
  const location = captureLabeled(lines, /^(?:current\s+)?(?:location|city|address|based\s+in)\s*[:\-]\s*(.+)$/i)
  if (location) { candidate.location = location.value; evidence.location = location }
  const role = captureLabeled(lines, /^(?:current\s+)?(?:role|position|designation|job\s+title|target\s+role)\s*[:\-]\s*(.+)$/i)
  if (role) { candidate.role = role.value; evidence.role = role }
  const experience = captureLabeled(lines, /^(?:total\s+)?(?:experience|work\s+experience)\s*[:\-]\s*(.+)$/i)
    || (() => {
      for (const line of lines) {
        const match = line.match(/(\d+(?:\.\d+)?\s*\+?\s*(?:years?|yrs?)(?:\s+\d+\s+months?)?)\s+(?:of\s+)?experience/i)
        if (match) return { value: match[1].replace(/\s+/g, ' ').trim(), quote: line, confidence: 'high' }
      }
      return null
    })()
  if (experience) { candidate.experience = experience.value; evidence.experience = experience }
  const skills = sectionText(lines, /^(?:technical\s+)?(?:key\s+)?skills\s*:?\s*/i)
  if (skills) {
    candidate.skills = normalizeSkills(skills.value).join(', ')
    if (candidate.skills) evidence.skills = skills
  }
  const work = sectionText(lines, /^(?:professional\s+|work\s+)?(?:work\s+)?experience(?:\s+history)?\s*:?\s*/i)
    || sectionText(lines, /^employment(?:\s+history)?\s*:?\s*/i)
  if (work) { candidate.workHistoryText = work.value; evidence.workHistoryText = work }
  const education = sectionText(lines, /^(?:education|academic\s+background|qualifications?)\s*:?\s*/i)
  if (education) { candidate.educationText = education.value; evidence.educationText = education }
  const uncertainFields = FIELD_KEYS.filter((field) => !candidate[field] || evidence[field]?.confidence !== 'high')
  const warnings = []
  if (uncertainFields.length) warnings.push('Review missing or uncertain fields manually. No value has been invented.')
  if (!candidate.name || !candidate.role) warnings.push('Full name and target role must be confirmed before creating the candidate.')
  return { candidate, evidence, uncertainFields, warnings }
}
