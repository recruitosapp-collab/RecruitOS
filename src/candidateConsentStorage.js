export async function updateCandidateConsent(candidateId, action, details = {}) {
  const id = String(candidateId ?? '').trim();
  if (!id || !['capture', 'withdraw'].includes(action)) throw new Error('Candidate consent request is invalid.');
  const response = await fetch(`/api/candidates/${encodeURIComponent(id)}/consent`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...details, action }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not update candidate consent.');
  if (!result.candidate || String(result.candidate.id) !== id || (result.interviews !== null && !Array.isArray(result.interviews))) throw new Error('The server returned an invalid candidate consent record.');
  return { candidate: result.candidate, interviews: result.interviews };
}
