// AI usage is measured as one credit per successful local AI generation request.
// This is a draft SaaS meter, not a provider-cost measurement.
export function getAiUsageMonth(date = new Date()) {
  return date.toISOString().slice(0, 7)
}

function assertAiUsageMonth(month) {
  if (typeof month !== 'string' || !/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new TypeError('AI usage month must be a valid YYYY-MM calendar month')
  }
}

function normalizeAiTaskUsage(byTask) {
  if (!byTask || typeof byTask !== 'object' || Array.isArray(byTask)) {
    throw new TypeError('AI monthly usage byTask must be an object')
  }
  const normalized = {}
  for (const [task, rawCount] of Object.entries(byTask)) {
    const count = typeof rawCount === 'number'
      ? rawCount
      : typeof rawCount === 'string' && rawCount.trim() !== ''
        ? Number(rawCount)
        : Number.NaN
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new TypeError('AI monthly usage task counters must be non-negative safe integers')
    }
    // Define counters as own data properties so a JSON task named __proto__ cannot mutate the accumulator prototype.
    Object.defineProperty(normalized, task, { value: count, enumerable: true, configurable: true, writable: true })
  }
  return normalized
}

export function normalizeAiMonthlyUsage(billing = {}, month = getAiUsageMonth()) {
  assertAiUsageMonth(month)
  const monthlyUsage = billing?.aiUsageMonthly
  const hasStoredBucket = monthlyUsage != null
    && typeof monthlyUsage === 'object'
    && Object.hasOwn(monthlyUsage, month)
  const stored = hasStoredBucket ? monthlyUsage[month] : undefined
  let creditsUsed = 0

  if (hasStoredBucket) {
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
      throw new TypeError('AI monthly usage bucket must be an object')
    }
    if (Object.hasOwn(stored, 'creditsUsed')) {
      const rawCreditsUsed = stored.creditsUsed
      const parsedCreditsUsed = typeof rawCreditsUsed === 'number'
        ? rawCreditsUsed
        : typeof rawCreditsUsed === 'string' && rawCreditsUsed.trim() !== ''
          ? Number(rawCreditsUsed)
          : Number.NaN
      if (!Number.isFinite(parsedCreditsUsed) || parsedCreditsUsed < 0) {
        throw new TypeError('AI monthly usage creditsUsed must be a non-negative finite number')
      }
      creditsUsed = parsedCreditsUsed
    }
  }

  const byTask = hasStoredBucket && Object.hasOwn(stored, 'byTask')
    ? normalizeAiTaskUsage(stored.byTask)
    : {}
  return {
    month,
    creditsUsed,
    byTask,
    updatedAt: stored?.updatedAt || null,
  }
}

export function recordAiCreditUsage(billing = {}, task, month = getAiUsageMonth(), at = new Date()) {
  const usage = normalizeAiMonthlyUsage(billing, month)
  const byTask = { ...usage.byTask, [task]: (Number(usage.byTask[task]) || 0) + 1 }
  const aiUsageMonthly = { ...(billing.aiUsageMonthly || {}) }
  aiUsageMonthly[month] = { month, creditsUsed: usage.creditsUsed + 1, byTask, updatedAt: at.toISOString() }
  // Keep the latest 12 monthly buckets to prevent the settings store growing forever.
  const months = Object.keys(aiUsageMonthly).sort()
  for (const oldMonth of months.slice(0, Math.max(0, months.length - 12))) delete aiUsageMonthly[oldMonth]
  return { ...billing, aiUsageMonthly }
}

export function evaluateAiCreditLimit(includedCredits, usedCredits, reservedCredits = 0) {
  const unlimited = includedCredits === null
  const validLimit = unlimited || (Number.isInteger(includedCredits) && includedCredits >= 0)
  const limit = unlimited || !validLimit ? null : includedCredits
  const used = Number(usedCredits)
  const reserved = Number(reservedCredits)
  const validUsage = Number.isFinite(used) && used >= 0 && Number.isFinite(reserved) && reserved >= 0
  return {
    allowed: validUsage && validLimit && (unlimited || used + reserved < limit),
    limit,
    used: validUsage ? used : null,
    reserved: validUsage ? reserved : null,
    remaining: validUsage && validLimit && !unlimited ? Math.max(0, limit - used - reserved) : null,
  }
}