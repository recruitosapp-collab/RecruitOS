import { readApiResponse, apiErrorMessage } from './apiResponse'

const DATABASE = 'recruitos-workspace-data'
const STORE = 'workspace-records'
const WORKSPACE_KEY = 'main-workspace'

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function readLegacyWorkspace() {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE, 'readonly').objectStore(STORE).get(WORKSPACE_KEY)
    request.onsuccess = () => resolve(request.result?.value || null)
    request.onerror = () => reject(request.error)
  })
}

async function putWorkspace(value) {
  const response = await fetch('/api/workspace', {
    method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace: value }),
  })
  const result = await readApiResponse(response)
  if (!response.ok) throw new Error(apiErrorMessage(response, result, 'Could not save workspace records.'))
  return result
}

export async function readWorkspace() {
  const response = await fetch('/api/workspace', { credentials: 'same-origin' })
  if (!response.ok) throw new Error(apiErrorMessage(response, await readApiResponse(response), 'Could not load workspace records.'))
  const result = await readApiResponse(response)
  if (result.workspace) return result.workspace
  const legacy = await readLegacyWorkspace()
  if (legacy) await putWorkspace(legacy)
  return legacy
}

export async function writeWorkspace(value) {
  return putWorkspace(value)
}

export async function readWorkspaceSettings() {
  const response = await fetch('/api/settings', { credentials: 'same-origin' })
  if (!response.ok) throw new Error(apiErrorMessage(response, await readApiResponse(response), 'Could not load agency defaults.'))
  const result = await readApiResponse(response)
  return result.settings || {}
}

export async function writeWorkspaceSettings(value) {
  const response = await fetch('/api/settings', {
    method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings: value }),
  })
  if (!response.ok) throw new Error(apiErrorMessage(response, await readApiResponse(response), 'Could not save agency defaults.'))
}
