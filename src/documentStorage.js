const DATABASE = 'recruitos-document-library'
const STORE = 'documents'

async function responseError(response, fallback) {
  try {
    const payload = await response.json()
    return payload.error || payload.message || `${fallback} (HTTP ${response.status})`
  } catch {
    return `${fallback} (HTTP ${response.status})`
  }
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function readLegacyDocuments() {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE, 'readonly').objectStore(STORE).getAll()
    request.onsuccess = () => resolve(request.result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)))
    request.onerror = () => reject(request.error)
  })
}

async function sendDocuments(documents) {
  const response = await fetch('/api/documents', {
    method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ documents }),
  })
  if (!response.ok) throw new Error(await responseError(response, 'Could not migrate documents.'))
}

export async function readDocuments() {
  const response = await fetch('/api/documents', { credentials: 'same-origin' })
  if (!response.ok) throw new Error(await responseError(response, 'Could not load documents.'))
  const result = await response.json()
  if (result.initialized) return result.documents.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
  const legacy = await readLegacyDocuments()
  await sendDocuments(legacy)
  return legacy
}

export async function writeDocument(record) {
  const response = await fetch('/api/documents', {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ document: record }),
  })
  if (!response.ok) throw new Error(await responseError(response, 'Could not save document.'))
}

export async function removeDocument(id) {
  const response = await fetch(`/api/documents/${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'same-origin' })
  if (!response.ok) throw new Error(await responseError(response, 'Could not delete document.'))
}

export async function updateDocumentRetention(id, status, reason = '') {
  const response = await fetch('/api/documents/' + encodeURIComponent(id) + '/retention', {
    method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, reason }),
  })
  if (!response.ok) throw new Error(await responseError(response, 'Could not update the CV retention review.'))
  const result = await response.json()
  return result.document
}
