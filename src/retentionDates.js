export function isValidRetentionDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function validateCandidatePrivacyDates(candidates) {
  if (!Array.isArray(candidates)) return 'Candidate list is invalid.'
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return 'Candidate record is invalid.'
    if (candidate.consentDate && !isValidRetentionDate(candidate.consentDate)) {
      return 'Candidate consent date must be a valid YYYY-MM-DD calendar date.'
    }
    if (candidate.retentionUntil && !isValidRetentionDate(candidate.retentionUntil)) {
      return 'Candidate retention review date must be a valid YYYY-MM-DD calendar date.'
    }
  }
  return ''
}
