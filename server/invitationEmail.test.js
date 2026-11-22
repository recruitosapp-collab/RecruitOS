import test from 'node:test'
import assert from 'node:assert/strict'
import { sendInvitationEmail } from './invitationEmail.js'

function withEnv(values, callback) {
  const keys = Object.keys(values)
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  return Promise.resolve().then(callback).finally(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
  })
}

test('invitation email uses HTTPS acceptance link and safely encodes token', async () => {
  const originalFetch = globalThis.fetch
  let payload
  try {
    await withEnv({
      NODE_ENV: 'production',
      RESEND_API_KEY: 'test-key',
      RECRUITOS_EMAIL_FROM: 'RecruitOS <invite@example.test>',
      RECRUITOS_APP_URL: 'https://app.example.test/subpath',
      RECRUITOS_EMAIL_BRAND: 'RecruitOS',
    }, async () => {
      globalThis.fetch = async (_url, options) => {
        payload = JSON.parse(options.body)
        return new Response(JSON.stringify({ id: 'email-1' }), { status: 200 })
      }
      const result = await sendInvitationEmail({
        email: 'person@example.test',
        tenantName: 'Agency & <Team>',
        roleName: 'Recruiter',
        token: 'token+/with space',
        expiresAt: '2026-12-01T10:00:00.000Z',
        invitedByName: 'Owner',
      })
      assert.equal(result.sent, true)
      assert.match(payload.html, /https:\/\/app\.example\.test\/invite\/accept\?token=token%2B%2Fwith%20space/)
      assert.match(payload.text, /https:\/\/app\.example\.test\/invite\/accept\?token=token%2B%2Fwith%20space/)
      assert.match(payload.html, /Agency &amp; &lt;Team&gt;/)
      assert.doesNotMatch(payload.html, /Agency & <Team>/)
    })
  } finally { globalThis.fetch = originalFetch }
})

test('production invitation email refuses insecure or malformed application URLs', async () => {
  const originalFetch = globalThis.fetch
  try {
    await withEnv({
      NODE_ENV: 'production',
      RESEND_API_KEY: 'test-key',
      RECRUITOS_EMAIL_FROM: 'RecruitOS <invite@example.test>',
      RECRUITOS_APP_URL: 'javascript:alert(1)',
    }, async () => {
      globalThis.fetch = async (_url, options) => {
        const payload = JSON.parse(options.body)
        assert.doesNotMatch(payload.html, /href="javascript:/i)
        assert.match(payload.text, /Open the RecruitOS invitation acceptance page and enter the token below/)
        return new Response('{}', { status: 200 })
      }
      const result = await sendInvitationEmail({
        email: 'person@example.test', tenantName: 'Workspace', roleName: 'Viewer',
        token: 'secure-token', expiresAt: '2026-12-01T10:00:00.000Z',
      })
      assert.equal(result.sent, true)
    })
  } finally { globalThis.fetch = originalFetch }
})

test('production invitation email does not generate HTTP acceptance links', async () => {
  const originalFetch = globalThis.fetch
  try {
    await withEnv({
      NODE_ENV: 'production',
      RESEND_API_KEY: 'test-key',
      RECRUITOS_EMAIL_FROM: 'RecruitOS <invite@example.test>',
      RECRUITOS_APP_URL: 'http://app.example.test',
    }, async () => {
      globalThis.fetch = async (_url, options) => {
        const payload = JSON.parse(options.body)
        assert.doesNotMatch(payload.html, /href="http:/i)
        assert.match(payload.text, /enter the token below/)
        return new Response('{}', { status: 200 })
      }
      assert.equal((await sendInvitationEmail({
        email: 'person@example.test', tenantName: 'Workspace', roleName: 'Viewer',
        token: 'secure-token', expiresAt: '2026-12-01T10:00:00.000Z',
      })).sent, true)
    })
  } finally { globalThis.fetch = originalFetch }
})

test('email provider failures return manual-delivery fallback without throwing', async () => {
  const originalFetch = globalThis.fetch
  try {
    await withEnv({
      NODE_ENV: 'test',
      RESEND_API_KEY: 'test-key',
      RECRUITOS_EMAIL_FROM: 'RecruitOS <invite@example.test>',
      RECRUITOS_APP_URL: 'http://localhost:5173',
    }, async () => {
      globalThis.fetch = async () => new Response('rate limited', { status: 429 })
      assert.deepEqual(await sendInvitationEmail({
        email: 'person@example.test', tenantName: 'Workspace', roleName: 'Viewer',
        token: 'secure-token', expiresAt: '2026-12-01T10:00:00.000Z',
      }), { sent: false, reason: 'provider_error', status: 429 })
    })
  } finally { globalThis.fetch = originalFetch }
})
