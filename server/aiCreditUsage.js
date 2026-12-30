// AI usage is measured as one credit per successful local AI generation request.
// This is a draft SaaS meter, not a provider-cost measurement.
export function getAiUsageMonth(date = new Date()) {
  return date.toISOString().slice(0, 7)
}

function assertAiUsageMonth(month) {
  if (typeof month !== 'string' || !/^(?!0000)\\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new TypeError('AI usage month must be a valid YYYY-MM calendar month')
  }
}

export function normalizeAiMonthlyUsage(billing = {}, month = getAiUsageMonth()) {
  assertAiUsageMonth(month)
  const stored = billing?.aiUsageMonthly?.[month]
  return {
    month,
    creditsUsed: Number.isFinite(Number(stored?.creditsUsed)) && Number(stored.creditsUsed) >= 0 ? Number(stored.creditsUsed) : 0,
    byTask: stored?.byTask && typeof stored.byTask === 'object' && !Array.isArray(stored.byTask) ? { ...stored.byTask } : {},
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
