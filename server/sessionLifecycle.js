import { randomBytes } from 'node:crypto'

export async function createSession({ user, sessions, digestToken, ttlMs, persist }) {
  const token = randomBytes(32).toString('base64url')
  const digest = digestToken(token)
  const session = { userId: user.id, expiresAt: Date.now() + ttlMs }
  sessions.set(digest, session)
  try {
    await persist(digest, session, 'upsert')
  } catch (error) {
    sessions.delete(digest)
    throw error
  }
  return token
}

export function revokeUserSessions({ userId, sessions }) {
  let changed = false
  const revokedDigests = []
  for (const [digest, session] of sessions) {
    if (session.userId === userId) {
      sessions.delete(digest)
      revokedDigests.push(digest)
      changed = true
    }
  }
  return { changed, revokedDigests }
}

export async function resolveSessionUser({ token, sessions, digestToken, users, persist, load }) {
  const digest = token ? digestToken(token) : ''
  let session = sessions.get(digest)
  if (typeof load === 'function') {
    session = await load(digest)
    if (session) sessions.set(digest, session)
    else sessions.delete(digest)
  }
  if (!session || session.expiresAt <= Date.now()) {
    if (sessions.delete(digest)) await persist(digest, null, 'delete').catch(() => {})
    return null
  }
  return users.find((candidate) => candidate.id === session.userId && candidate.active) || null
}

export async function revokeSession({ token, sessions, digestToken, persist, durable = false }) {
  const digest = token ? digestToken(token) : ''
  const revoked = sessions.delete(digest)
  // Durable tenant sessions must be revoked even when this process has no cached copy.
  if (token && (revoked || durable)) await persist(digest, null, 'delete')
  return revoked
}
