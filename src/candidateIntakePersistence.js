export async function persistCandidateWithPrivateCv({ candidate, existingCandidates, persistCandidates, writePrivateCv, rollbackCandidates }) {
  const nextCandidates = [candidate, ...existingCandidates]
  try { await persistCandidates(nextCandidates) }
  catch (error) { return { ok: false, stage: 'candidate', candidateSaved: false, rolledBack: false, nextCandidates: existingCandidates, error } }
  try {
    await writePrivateCv()
    return { ok: true, stage: 'complete', candidateSaved: true, cvSaved: true, nextCandidates }
  } catch (error) {
    try {
      await rollbackCandidates(existingCandidates)
      return { ok: false, stage: 'private_cv', candidateSaved: false, rolledBack: true, nextCandidates: existingCandidates, error }
    } catch (rollbackError) {
      return { ok: false, stage: 'private_cv', candidateSaved: true, cvSaved: false, rolledBack: false, nextCandidates, error, rollbackError }
    }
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
