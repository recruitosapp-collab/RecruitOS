export async function readApiResponse(response) {
  const text = await response.text()
  if (!text) return {}
  try { return JSON.parse(text) } catch {
    const retryAfter = response.headers.get('retry-after')
    if (response.status === 429) {
      const wait = retryAfter ? ` Please retry in ${retryAfter} seconds.` : ' Please wait a moment before retrying.'
      return { error: `RecruitOS API is rate-limited (HTTP 429).${wait}`, rateLimited: true }
    }
    return { error: `API returned a non-JSON response (HTTP ${response.status}).` }
  }
}

export function apiErrorMessage(response, result, fallback) {
  if (response.status === 429) {
    const retryAfter = response.headers.get('retry-after')
    return result?.error || `RecruitOS is temporarily rate-limited. ${retryAfter ? `Retry in ${retryAfter} seconds.` : 'Please wait and retry.'}`
  }
  return result?.error || fallback || `API request failed (HTTP ${response.status}).`
}
