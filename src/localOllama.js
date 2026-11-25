const DEFAULT_OLLAMA_ORIGIN = 'http://127.0.0.1:11434';

function normalizeOrigin(value = DEFAULT_OLLAMA_ORIGIN) {
  let url;
  try { url = new URL(String(value)); } catch { throw new Error('Local Ollama address is invalid.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
    || url.pathname !== '/' || url.search || url.hash) throw new Error('Local Ollama address must be an HTTP(S) origin.');
  return url.origin;
}

async function requestJson(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { ...options, signal: controller.signal, mode: 'cors', credentials: 'omit' });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || payload.message || 'Local Ollama request failed.');
    return payload;
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('Local Ollama took too long to respond. Try a smaller model or shorter prompt.');
    if (error instanceof TypeError) throw new Error('Could not connect to Ollama on this computer. Start Ollama and allow the RecruitOS site origin in OLLAMA_ORIGINS.');
    throw error;
  } finally { clearTimeout(timeout); }
}

export async function listLocalOllamaModels({ fetchImpl = globalThis.fetch, origin = DEFAULT_OLLAMA_ORIGIN } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('Browser fetch is unavailable.');
  const payload = await requestJson(fetchImpl, normalizeOrigin(origin) + '/api/tags', { method: 'GET' }, 5_000);
  return (Array.isArray(payload.models) ? payload.models : []).map((model) => model?.name).filter((name) => typeof name === 'string' && name.length > 0);
}

export async function generateWithLocalOllama({ model, prompt, fetchImpl = globalThis.fetch, origin = DEFAULT_OLLAMA_ORIGIN } = {}) {
  if (typeof model !== 'string' || !model || model.length > 200) throw new Error('Choose an installed local model.');
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 250_000) throw new Error('Enter a prompt within the size limit.');
  const base = normalizeOrigin(origin);
  const available = await listLocalOllamaModels({ fetchImpl, origin: base });
  if (!available.includes(model)) throw new Error('That model is not installed in local Ollama. Refresh the model list.');
  const payload = await requestJson(fetchImpl, base + '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], stream: false }),
  }, 120_000);
  const content = String(payload.message?.content || '');
  if (!content.trim()) throw new Error('Local Ollama returned an empty response.');
  return { content, model };
}
