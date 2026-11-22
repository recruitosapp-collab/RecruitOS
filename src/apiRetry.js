const RETRYABLE_STATUS = new Set([429, 502, 503, 504])

function retryDelayMs(response, attempt, maxDelayMs) {
  const retryAfter = response?.headers?.get('retry-after')
  if (retryAfter) {
    const seconds = Number(retryAfter)
    const dateDelay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - Date.now()
    if (Number.isFinite(dateDelay) && dateDelay >= 0) return Math.min(dateDelay, maxDelayMs)
  }
  return Math.min(500 * (2 ** attempt), maxDelayMs)
}

export async function fetchWithRetry(url, options = {}) {
  const {
    fetchImpl = fetch,
    maxAttempts = 3,
    maxDelayMs = 5000,
    wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    ...fetchOptions
  } = options

  let response
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    response = await fetchImpl(url, fetchOptions)
    if (!RETRYABLE_STATUS.has(response.status) || attempt === maxAttempts - 1) return response
    await wait(retryDelayMs(response, attempt, maxDelayMs))
  }
  return response
}
