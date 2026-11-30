export async function persistCandidateWithPrivateCv({ candidate, existingCandidates, persistCandidates, writePrivateCv }) {
  const nextCandidates = [candidate, ...existingCandidates]
  try {
    await persistCandidates(nextCandidates)
  } catch (error) {
    return { ok: false, stage: 'candidate', candidateSaved: false, cvSaved: false, nextCandidates: existingCandidates, error }
  }
  try {
    await writePrivateCv()
    return { ok: true, stage: 'complete', candidateSaved: true, cvSaved: true, nextCandidates }
  } catch (error) {
    // A failed HTTP response can be ambiguous: the private document may have
    // committed before the connection failed. Keep the candidate visible and
    // require an explicit attachment retry rather than risk an orphaned file.
    return { ok: false, stage: 'private_cv', candidateSaved: true, cvSaved: false, nextCandidates, error }
  }
}
export async function persistCandidateBatch({ records, existingCandidates, persistCandidates }) {
  if (!Array.isArray(records) || !records.length) return { ok: false, imported: 0, failed: 0, nextCandidates: existingCandidates, error: new Error('No valid candidate rows were selected.') }
  const nextCandidates = [...records, ...existingCandidates]
  try {
    await persistCandidates(nextCandidates)
    return { ok: true, imported: records.length, failed: 0, nextCandidates }
  } catch (error) {
    return { ok: false, imported: 0, failed: records.length, nextCandidates: existingCandidates, error }
  }
}
