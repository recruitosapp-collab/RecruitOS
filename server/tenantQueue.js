export function enqueueTenantQueue(queueMap, tenantKey, operation) {
  if (!(queueMap instanceof Map)) throw new TypeError('A tenant queue Map is required.')
  if (typeof tenantKey !== 'string' || !tenantKey) throw new TypeError('A tenant queue key is required.')
  if (typeof operation !== 'function') throw new TypeError('A queue operation callback is required.')

  const previous = queueMap.get(tenantKey) || Promise.resolve()
  const next = previous.then(operation)
  const settled = next.catch(() => {})
  queueMap.set(tenantKey, settled)
  settled.then(() => {
    if (queueMap.get(tenantKey) === settled) queueMap.delete(tenantKey)
  })
  return next
}
