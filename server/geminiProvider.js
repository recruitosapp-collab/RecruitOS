const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions'

export async function generateGeminiText({ apiKey, model, prompt, signal, fetchImpl = fetch }) {
  if (typeof apiKey !== 'string' || !apiKey.trim()) {
    const error = new Error('Google Gemini is not configured on the RecruitOS API service.')
    error.code = 'GEMINI_NOT_CONFIGURED'
    throw error
  }
  const safeModel = typeof model === 'string' ? model.trim() : ''
  if (!safeModel || !/^[a-zA-Z0-9._-]{1,120}$/.test(safeModel)) {
    const error = new Error('The selected Google Gemini model is invalid.')
    error.code = 'GEMINI_INVALID_MODEL'
    throw error
  }
  const response = await fetchImpl(GEMINI_INTERACTIONS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    signal,
    body: JSON.stringify({ model: safeModel, input: prompt }),
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(response.status === 429
      ? 'Google Gemini rate limit reached. Please retry later.'
      : response.status === 401 || response.status === 403
        ? 'Google Gemini authentication or project access failed. Check the server-side API key and Google AI Studio project.'
        : 'Google Gemini could not complete this request.')
    error.status = response.status
    error.code = 'GEMINI_REQUEST_FAILED'
    throw error
  }
  const textFromSteps = Array.isArray(payload.steps)
    ? payload.steps
      .filter((step) => step?.type === 'model_output' && Array.isArray(step.content))
      .flatMap((step) => step.content)
      .filter((part) => part?.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text)
      .join('')
    : ''
  const content = typeof payload.output_text === 'string' ? payload.output_text : textFromSteps
  if (!content.trim()) {
    const error = new Error('Google Gemini returned no text output.')
    error.code = 'GEMINI_EMPTY_RESPONSE'
    throw error
  }
  return { content, model: payload.model || safeModel, usage: payload.usage || null }
}
