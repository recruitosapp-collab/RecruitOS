import { randomBytes } from 'node:crypto'

export async function createSession({ user, sessions, digestToken, ttlMs, persist }) {
  const token = randomBytes(32).toString('base64url')
  const digest = digestToken(token)
  sessions.set(digest, { userId: user.id, expiresAt: Date.now() + ttlMs })
  try {
    await persist()
  } catch (error) {
    sessions.delete(digest)
    throw error
  }
  return token
}

export function revokeUserSessions({ userId, sessions }) {
  let changed = false
  for (const [digest, session] of sessions) {
    if (session.userId === userId) {
      sessions.delete(digest)
      changed = true
    }
  }
  return changed
}

export async function resolveSessionUser({ token, sessions, digestToken, users, persist }) {
  const digest = token ? digestToken(token) : ''
  const session = sessions.get(digest)
  if (!session || session.expiresAt <= Date.now()) {
    if (sessions.delete(digest)) persist().catch(() => {})
    return null
  }
  return users.find((candidate) => candidate.id === session.userId && candidate.active) || null
}

export async function revokeSession({ token, sessions, digestToken, persist }) {
  const digest = token ? digestToken(token) : ''
  const revoked = sessions.delete(digest)
  if (revoked) await persist()
  return revoked
}
