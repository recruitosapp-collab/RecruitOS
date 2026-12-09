export function dedupeRecentActivities(items, limit = 5) {
  const rows = Array.isArray(items) ? items : []
  const safeLimit = Number.isInteger(limit) && limit >= 0 ? limit : 5
  const seen = new Set()
  return rows
    .filter((item) => {
      if (!item || typeof item !== 'object' || !Number.isFinite(Date.parse(item.at))) return false
      const key = JSON.stringify([item.id ?? null, item.title ?? '', item.detail ?? '', item.at])
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, safeLimit)
}
