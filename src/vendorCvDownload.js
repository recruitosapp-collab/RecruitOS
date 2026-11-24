import { readApiResponse } from './apiResponse'

export async function downloadVendorCv(submissionId, fallbackName = 'candidate-cv') {
  const response = await fetch('/api/vendor/submissions/' + encodeURIComponent(submissionId) + '/cv', { credentials: 'same-origin' })
  const result = await readApiResponse(response)
  if (!response.ok) throw new Error(result.error || 'Candidate CV could not be downloaded.')
  const match = /^data:([^;]+);base64,([A-Za-z0-9+/]*={0,2})$/.exec(String(result.dataUrl || ''))
  if (!match) throw new Error('The downloaded CV data is invalid.')
  const binary = atob(match[2])
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
  const blob = new Blob([bytes], { type: result.mimeType || match[1] })
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = result.fileName || fallbackName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}
