const resendEndpoint = 'https://api.resend.com/emails'

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
}

export function invitationEmailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.RECRUITOS_EMAIL_FROM)
}

export async function sendInvitationEmail({ email, inviteeName = '', tenantName, roleName, token, expiresAt, invitedByName = '' }) {
  if (!invitationEmailConfigured()) return { sent: false, reason: 'not_configured' }

  const from = process.env.RECRUITOS_EMAIL_FROM.trim()
  const appName = process.env.RECRUITOS_EMAIL_BRAND || 'RecruitOS'
  const appUrlValue = String(process.env.RECRUITOS_APP_URL || '').trim()
  let appUrl = ''
  try {
    const parsedAppUrl = new URL(appUrlValue)
    const isLocalHttp = parsedAppUrl.protocol === 'http:' && ['localhost','127.0.0.1'].includes(parsedAppUrl.hostname)
    if (['https:','http:'].includes(parsedAppUrl.protocol) && !parsedAppUrl.username && !parsedAppUrl.password && (process.env.NODE_ENV !== 'production' || parsedAppUrl.protocol === 'https:' || isLocalHttp)) {
      appUrl = parsedAppUrl.origin
    }
  } catch {}
  const acceptUrl = appUrl ? new URL('/invite/accept', appUrl).href + '?token=' + encodeURIComponent(token) : ''
  const expiryLabel = new Date(expiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
  const safeName = escapeHtml(inviteeName || email)
  const safeTenant = escapeHtml(tenantName || 'your workspace')
  const safeRole = escapeHtml(roleName || 'team member')
  const safeInviter = escapeHtml(invitedByName || appName)
  const safeToken = escapeHtml(token)
  const text = [
    `Hello ${inviteeName || email},`,
    '',
    `${invitedByName || appName} invited you to join ${tenantName || 'a RecruitOS workspace'} as ${roleName || 'a team member'}.`,
    acceptUrl ? 'Accept invitation: ' + acceptUrl : 'Open the RecruitOS invitation acceptance page and enter the token below.',
    'Invitation token:',
    token,
    '',
    `This invitation expires ${expiryLabel} (India time).`,
    'If you were not expecting this invitation, you can ignore this email.',
  ].filter(Boolean).join('\n')
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#172033;line-height:1.6"><div style="max-width:560px;margin:24px auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px"><h2>${escapeHtml(appName)} invitation</h2><p>Hello ${safeName},</p><p>${safeInviter} invited you to join <strong>${safeTenant}</strong> as <strong>${safeRole}</strong>.</p><p>${acceptUrl ? '<a href="' + escapeHtml(acceptUrl) + '" style="display:inline-block;padding:12px 18px;background:#2563eb;color:#fff;text-decoration:none;border-radius:8px">Accept invitation</a>' : 'Open the RecruitOS invitation acceptance page and enter the token below.'}</p><p>Invitation token:</p><p style="font-family:monospace;word-break:break-all;background:#f3f4f6;padding:12px;border-radius:8px">${safeToken}</p><p>This invitation expires <strong>${escapeHtml(expiryLabel)} (India time)</strong>.</p><p>If you were not expecting this invitation, you can ignore this email.</p></div></body></html>`

  try {
    const response = await fetch(resendEndpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [email], subject: `Invitation to join ${tenantName || 'RecruitOS'}`, html, text }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) return { sent: false, reason: 'provider_error', status: response.status }
    return { sent: true, provider: 'resend' }
  } catch {
    return { sent: false, reason: 'delivery_error' }
  }
}
