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
  return nativeFetch(input, { ...init, headers })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
