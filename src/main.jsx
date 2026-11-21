import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

const nativeFetch = window.fetch.bind(window)
window.fetch = (input, init = {}) => {
  const url = typeof input === 'string' ? input : input?.url || ''
  if (!url.startsWith('/api/')) return nativeFetch(input, init)
  const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined))
  try {
    const tenantId = localStorage.getItem('recruitos-tenant-id')
    if (tenantId && !headers.has('x-recruitos-tenant-id')) headers.set('x-recruitos-tenant-id', tenantId)
  } catch {}
  return nativeFetch(input, { ...init, headers }).then(async (response) => {
    const contentType = response.headers.get('content-type') || ''
    if (contentType.includes('application/json') || [204, 205, 304].includes(response.status)) return response
    const body = await response.clone().text().catch(() => '')
    const retryAfter = response.headers.get('retry-after')
    const error = response.status === 429
      ? `RecruitOS API is temporarily rate-limited. ${retryAfter ? `Retry in ${retryAfter} seconds.` : 'Please wait and retry.'}`
      : `API returned a non-JSON response (HTTP ${response.status}).`
    const headers = new Headers(response.headers)
    headers.delete('content-encoding')
    headers.delete('content-length')
    headers.delete('transfer-encoding')
    headers.set('content-type', 'application/json; charset=utf-8')
    return new Response(JSON.stringify({ error, detail: body.slice(0, 500) }), {
      status: response.ok ? 502 : response.status, statusText: response.ok ? 'Bad Gateway' : response.statusText, headers,
    })
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
