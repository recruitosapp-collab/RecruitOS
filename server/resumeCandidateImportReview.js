import { validateResumeProfileDraft } from './resumeProfileValidation.js'

const MAX_EXISTING_CANDIDATES = 10_000
const MAX_RECRUITERS = 2_000
const MAX_REVIEW_MATCHES = 100

function normalizeText(value) {
  return typeof value === 'string'
    ? value.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g, '').trim().toLocaleLowerCase('en')
    : ''
}

function normalizeName(value) {
  return normalizeText(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function normalizeEmail(value) {
  const email = normalizeText(value)
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return ''
  return email
}

function normalizePhone(value) {
  const digits = typeof value === 'string' ? value.replace(/\D/g, '') : ''
  return digits.length >= 7 && digits.length <= 15 ? digits : ''
}

function recruiterOwnership(candidate, recruiters) {
  const recruiterId = candidate?.recruiterId == null ? '' : String(candidate.recruiterId).trim()
  const recruiterName = typeof candidate?.recruiter === 'string' ? candidate.recruiter.trim() : ''
  let matches = []

  if (recruiterId) {
    matches = recruiters.filter((item) => item?.id != null && String(item.id) === recruiterId)
    if (matches.length === 1 && recruiterName && normalizeName(matches[0]?.name) !== normalizeName(recruiterName)) {
      return { status: 'unresolved', recruiterId, recruiterName }
    }
  } else if (recruiterName) {
    const target = normalizeName(recruiterName)
    matches = recruiters.filter((item) => normalizeName(item?.name) === target)
  }

  if (!recruiterId && !recruiterName) return { status: 'unassigned', recruiterId: null, recruiterName: null }
  if (matches.length !== 1) return { status: 'unresolved', recruiterId: recruiterId || null, recruiterName: recruiterName || null }

  const recruiter = matches[0]
  const status = normalizeText(recruiter.status)
  return {
    status: status === 'active' ? 'assigned' : status === 'inactive' ? 'inactive' : 'unresolved',
    recruiterId: recruiter.id == null ? recruiterId || null : String(recruiter.id),
    recruiterName: typeof recruiter.name === 'string' ? recruiter.name : recruiterName || null,
  }
}

function formatExperience(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return ''
  return `${value} ${value === 1 ? 'year' : 'years'}`
}

function formatEmployment(item) {
  const dates = [item.start, item.end].filter(Boolean).join(' – ')
  const highlights = item.highlights.length ? 'Highlights: ' + item.highlights.join('; ') : ''
  return [item.employer, item.title, dates, highlights].filter(Boolean).join(' · ')
}

function formatEducation(item) {
  return [item.qualification, item.institution, item.year].filter(Boolean).join(' · ')
}

function candidateDraftFromProfile(profile, { email, phone }) {
  return {
    name: profile.name || '',
    role: profile.currentRole || '',
    email: email ? profile.email.trim() : '',
    phone: phone ? profile.phone.trim() : '',
    location: profile.location || '',
    experience: formatExperience(profile.yearsExperience),
    skills: [...profile.skills],
    status: 'Sourced',
    source: 'Other',
    recruiterId: null,
    recruiter: '',
    vendorId: '',
    vendorName: '',
    consentStatus: 'Not captured',
    consentDate: '',
    retentionUntil: '',
    workHistory: profile.employment.map(formatEmployment).filter(Boolean),
    education: profile.education.map(formatEducation).filter(Boolean),
  }
}

function matchSummary(candidate, matchedOn, recruiters) {
  const ownership = recruiterOwnership(candidate, recruiters)
  return {
    candidateId: candidate?.id == null ? null : String(candidate.id),
    recordCode: typeof candidate?.recordCode === 'string' ? candidate.recordCode : null,
    name: typeof candidate?.name === 'string' ? candidate.name : '',
    matchedOn: [...matchedOn].sort(),
    ownership,
    requiresOwnerReview: ownership.status === 'assigned' || ownership.status === 'inactive' || ownership.status === 'unresolved',
  }
}

/**
 * Builds a read-only, review-first import plan. It never writes candidates,
 * generates IDs, assigns recruiters, changes consent, or merges records.
 * The caller must pass only candidates visible in the actor's authorized workspace.
 */
export function prepareResumeCandidateImportReview({ sourceText, content, existingCandidates, recruiters = [] }) {
  if (!Array.isArray(existingCandidates) || existingCandidates.length > MAX_EXISTING_CANDIDATES) {
    throw new TypeError('Provide a bounded, authorized candidate list for duplicate review.')
  }
  if (!Array.isArray(recruiters) || recruiters.length > MAX_RECRUITERS) {
    throw new TypeError('Provide a bounded recruiter list for ownership review.')
  }

  const validation = validateResumeProfileDraft({ sourceText, content })
  if (!validation.ok || !validation.profile) {
    return {
      ok: false,
      reviewStatus: 'validation_failed',
      validation,
      proposedCandidate: null,
      duplicateMatches: [],
      weakReviewSignals: [],
      warnings: [{ code: 'PROFILE_VALIDATION_REQUIRED', message: 'Resolve resume evidence warnings before preparing a candidate import review.' }],
      approvalRequired: true,
      canCreateCandidate: false,
      writePerformed: false,
    }
  }

  const profile = validation.profile
  const email = normalizeEmail(profile.email)
  const phone = normalizePhone(profile.phone)
  const name = normalizeName(profile.name)
  const role = normalizeName(profile.currentRole)
  const matches = new Map()
  const weakReviewSignals = []

  existingCandidates.forEach((candidate, index) => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return
    const matchedOn = []
    const existingEmail = normalizeEmail(candidate.email)
    const existingPhone = normalizePhone(candidate.phone)
    if (email && existingEmail && email === existingEmail) matchedOn.push('email')
    if (phone && existingPhone && phone === existingPhone) matchedOn.push('phone')

    if (matchedOn.length) {
      matches.set(index, matchSummary(candidate, matchedOn, recruiters))
      return
    }

    const existingName = normalizeName(candidate.name)
    const existingRole = normalizeName(candidate.role)
    if (name && role && existingName === name && existingRole === role) {
      const ownership = recruiterOwnership(candidate, recruiters)
      weakReviewSignals.push({
        candidateId: candidate.id == null ? null : String(candidate.id),
        recordCode: typeof candidate.recordCode === 'string' ? candidate.recordCode : null,
        name: typeof candidate.name === 'string' ? candidate.name : '',
        ownership,
        requiresOwnerReview: ['assigned', 'inactive', 'unresolved'].includes(ownership.status),
        code: 'NAME_AND_ROLE_MATCH',
        message: 'A candidate has the same normalized name and target role. Compare the profiles manually; this is not an identity match.',
      })
    }
  })

  const allDuplicateMatches = [...matches.values()]
  const duplicateMatchCount = allDuplicateMatches.length
  const duplicateMatches = allDuplicateMatches.slice(0, MAX_REVIEW_MATCHES)
  const weakReviewSignalCount = weakReviewSignals.length
  const limitedWeakReviewSignals = weakReviewSignals.slice(0, MAX_REVIEW_MATCHES)
  const unmappedFields = {
    noticePeriod: profile.noticePeriod,
    currentCtc: profile.currentCtc,
    expectedCtc: profile.expectedCtc,
    ...(profile.email && !email ? { email: profile.email } : {}),
    ...(profile.phone && !phone ? { phone: profile.phone } : {}),
  }
  const unmappedFieldNames = Object.entries(unmappedFields).filter(([, value]) => value !== null && value !== '').map(([key]) => key)
  const warnings = []
  if (!profile.name || !profile.currentRole) warnings.push({ code: 'REQUIRED_PROFILE_FIELDS_MISSING', message: 'Full name and target role must be reviewed and supplied before a candidate can be created.' })
  if (!email && !phone) warnings.push({ code: 'NO_STRONG_IDENTITY_KEY', message: 'No valid email or phone was extracted; duplicate detection is incomplete.' })
  if ((profile.email && !email) || (profile.phone && !phone)) warnings.push({ code: 'INVALID_CONTACT_FORMAT', fields: ['email', 'phone'].filter((field) => profile[field] && (field === 'email' ? !email : !phone)), message: 'An extracted contact value has an invalid format and has been withheld from the candidate draft.' })
  if (unmappedFieldNames.length) warnings.push({ code: 'UNMAPPED_PROFILE_FIELDS', fields: unmappedFieldNames, message: 'Some extracted fields are not represented in the current candidate form and must be reviewed separately.' })
  if (weakReviewSignalCount) warnings.push({ code: 'WEAK_IDENTITY_SIGNALS', count: weakReviewSignalCount, message: 'Name-and-role matches require manual comparison; do not treat them as confirmed duplicates.' })
  warnings.push({ code: 'CONSENT_NOT_CAPTURED', message: 'Candidate consent remains Not captured. Record a valid consent basis through the existing candidate workflow before any consent-dependent use.' })
  warnings.push({ code: 'RECRUITER_NOT_ASSIGNED', message: 'No recruiter or vendor attribution is inferred from the resume.' })

  const invalidContact = Boolean((profile.email && !email) || (profile.phone && !phone))
  let reviewStatus = 'ready_for_human_review'
  if (!profile.name || !profile.currentRole || (!email && !phone)) reviewStatus = 'blocked_incomplete_identity'
  if ((weakReviewSignalCount || invalidContact) && reviewStatus === 'ready_for_human_review') reviewStatus = 'manual_identity_review'
  if (duplicateMatchCount) reviewStatus = 'blocked_duplicate_review'

  return {
    ok: true,
    reviewStatus,
    validation: {
      evidence: validation.evidence,
      uncertaintyCount: validation.uncertainties.length,
      warningCount: validation.warnings.length,
    },
    proposedCandidate: candidateDraftFromProfile(profile, { email, phone }),
    unmappedFields,
    duplicateMatches,
    duplicateMatchCount,
    duplicateMatchesTruncated: duplicateMatchCount > duplicateMatches.length,
    weakReviewSignals: limitedWeakReviewSignals,
    weakReviewSignalCount,
    weakReviewSignalsTruncated: weakReviewSignalCount > limitedWeakReviewSignals.length,
    warnings,
    approvalRequired: true,
    canCreateCandidate: false,
    writePerformed: false,
  }
}

export const resumeCandidateImportReviewLimits = Object.freeze({
  maxExistingCandidates: MAX_EXISTING_CANDIDATES,
  maxRecruiters: MAX_RECRUITERS,
  maxReviewMatches: MAX_REVIEW_MATCHES,
})
