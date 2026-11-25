// AI usage is measured as one credit per successful local AI generation request.
// This is a draft SaaS meter, not a provider-cost measurement.
const validMonth = (value) => typeof value === 'string'
  && /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(value)
  && value.slice(0, 4) !== '0000'

const safeCount = (value) => {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (typeof value === 'string' && !/^(0|[1-9][0-9]*)$/.test(value.trim())) return null
  const count = Number(value)
  return Number.isSafeInteger(count) && count >= 0 ? count : null
}

export function getAiUsageMonth(date = new Date()) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new TypeError('AI usage date must be a valid Date.')
  }
  const month = date.toISOString().slice(0, 7)
  if (!validMonth(month)) throw new TypeError('AI usage date must be within the supported calendar range.')
  return month
}

export function normalizeAiMonthlyUsage(billing = {}, month = getAiUsageMonth()) {
  if (!validMonth(month)) throw new TypeError('AI usage month must be a valid YYYY-MM value.')
  const stored = billing?.aiUsageMonthly?.[month]
  const rawCreditsUsed = stored?.creditsUsed === undefined ? 0 : stored.creditsUsed
  const creditsUsed = safeCount(rawCreditsUsed)
  if (creditsUsed === null) throw new TypeError('Stored AI monthly usage must be a non-negative safe integer.')
  return {
    month,
    creditsUsed,
    byTask: stored?.byTask && typeof stored.byTask === 'object' && !Array.isArray(stored.byTask) ? { ...stored.byTask } : {},
    updatedAt: stored?.updatedAt || null,
  }
}

export function recordAiCreditUsage(billing = {}, task, month = getAiUsageMonth(), at = new Date()) {
  if (typeof task !== 'string' || !task.trim() || task.trim().length > 50) {
    throw new TypeError('AI usage task must be a non-empty string of at most 50 characters.')
  }
  const usage = normalizeAiMonthlyUsage(billing, month)
  const rawTaskUsed = usage.byTask[task] === undefined ? 0 : usage.byTask[task]
  const taskUsed = safeCount(rawTaskUsed)
  if (taskUsed === null) throw new TypeError('Stored AI task usage must be a non-negative safe integer.')
  const nextCreditsUsed = usage.creditsUsed + 1
  const nextTaskUsed = taskUsed + 1
  if (!Number.isSafeInteger(nextCreditsUsed) || !Number.isSafeInteger(nextTaskUsed)) {
    throw new TypeError('AI usage counter exceeds the supported safe integer range.')
  }
  const timestamp = new Date(at)
  if (!Number.isFinite(timestamp.getTime())) throw new TypeError('AI usage timestamp is invalid.')
  const byTask = { ...usage.byTask, [task]: nextTaskUsed }
  const aiUsageMonthly = { ...(billing.aiUsageMonthly || {}) }
  aiUsageMonthly[month] = { month, creditsUsed: nextCreditsUsed, byTask, updatedAt: timestamp.toISOString() }
  // Keep the latest 12 monthly buckets to prevent the settings store growing forever.
  const months = Object.keys(aiUsageMonthly).sort()
  for (const oldMonth of months.slice(0, Math.max(0, months.length - 12))) delete aiUsageMonthly[oldMonth]
  return { ...billing, aiUsageMonthly }
}

export function evaluateAiCreditLimit(includedCredits, usedCredits, reservedCredits = 0) {
  // Only an explicit null plan limit means unlimited. Missing, malformed or
  // fractional limits fail closed so a bad override cannot bypass enforcement.
  const unlimited = includedCredits === null
  const limit = unlimited ? null : safeCount(includedCredits)
  const used = safeCount(usedCredits)
  const reserved = safeCount(reservedCredits)
  const valid = (unlimited || limit !== null)
    && used !== null
    && reserved !== null
    && Number.isSafeInteger((used ?? 0) + (reserved ?? 0))
  return {
    allowed: valid && (unlimited || used + reserved < limit),
    valid,
    limit: valid ? limit : null,
    used,
    reserved,
    remaining: valid && !unlimited ? Math.max(0, limit - used - reserved) : null,
  }
}
