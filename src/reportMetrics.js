function utcDay(value) {
  if (!value) return null
  const text = String(value).slice(0, 10)
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(text)) return null
  const [year, month, day] = text.split('-').map(Number)
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  date.setUTCHours(0, 0, 0, 0)
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return date.getTime()
}

export function calculateAverageTimeToHire(placements, requirements) {
  const requirementById = new Map((Array.isArray(requirements) ? requirements : [])
    .filter((item) => item?.id != null)
    .map((item) => [String(item.id), item]))
  const days = []
  for (const placement of Array.isArray(placements) ? placements : []) {
    if (placement?.status !== 'Joined' || placement.requirementId == null) continue
    const requirement = requirementById.get(String(placement.requirementId))
    const start = utcDay(requirement?.createdAt) ?? utcDay(requirement?.createdDate)
    const end = utcDay(placement.joiningDate)
    if (start === null || end === null || end < start) continue
    days.push(Math.floor((end - start) / 86_400_000))
  }
  return {
    averageDays: days.length ? Math.round(days.reduce((sum, value) => sum + value, 0) / days.length) : null,
    sampleSize: days.length,
  }
}
