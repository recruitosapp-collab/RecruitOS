export function formatReportMetricValue(value, locale = 'en-IN') {
  if (typeof value === 'number') return Number.isFinite(value) ? value.toLocaleString(locale) : '—'
  if (typeof value === 'string') {
    const normalized = value.trim()
    if (!normalized) return '—'
    const numeric = Number(normalized)
    return Number.isFinite(numeric) ? numeric.toLocaleString(locale) : normalized
  }
  return '—'
}

export function reportMetricBarWidth(value, maxValue) {
  const numeric = typeof value === 'number'
    ? value
    : typeof value === 'string' && value.trim() ? Number(value) : Number.NaN
  const maximum = typeof maxValue === 'number' ? maxValue : Number(maxValue)
  if (!Number.isFinite(numeric) || !Number.isFinite(maximum) || maximum <= 0 || numeric <= 0) return 0
  return Math.min(100, Math.max(5, numeric / maximum * 100))
}
