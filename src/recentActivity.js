export function dedupeRecentActivities(items, limit = 5) {
  const map = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    if (!item?.at || !Number.isFinite(new Date(item.at).getTime())) continue;
    const key = `${item.id || ''}|${item.title}|${item.detail}|${item.at}`;
    map.set(key, item);
  }
  const safeLimit = Number.isInteger(limit) && limit >= 0 ? limit : 5;
  return [...map.values()]
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, safeLimit);
}
