function dateOnly(value) {
  if (typeof value !== 'string') return ''
  const candidate = value.slice(0, 10)
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(candidate)) return ''
  const date = new Date(candidate + 'T00:00:00.000Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== candidate) return ''
  return candidate
}

export function requirementDeadline(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return ''
  if (item.dueDate) return dateOnly(item.dueDate)

  const createdDate = dateOnly(typeof item.createdAt === 'string' ? item.createdAt : '')
  const tatDays = Number(item.tatDays)
  if (!createdDate || !Number.isSafeInteger(tatDays) || tatDays <= 0) return ''

  const date = new Date(createdDate + 'T00:00:00.000Z')
  date.setUTCDate(date.getUTCDate() + tatDays)
  if (!Number.isFinite(date.getTime())) return ''
  return date.toISOString().slice(0, 10)
}
