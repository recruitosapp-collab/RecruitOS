const EMAIL_PATTERN = /^\\S+@\\S+\\.\\S+$/;

function projectOrigin(value) {
  let url;
  try { url = new URL(String(value || '').trim()); }
  catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

/** Read-only, service-role access to the global RecruitOS platform-admin registry. */
export function createPlatformAdminRepository({ supabaseUrl, serviceRoleKey, fetchImpl = globalThis.fetch } = {}) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  if (!secret || secret.length > 4096 || /[\\r\\n]/.test(secret)) {
    throw new Error('RecruitOS Supabase service key is invalid.');
  }
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS platform-admin transport is unavailable.');

  return Object.freeze({
    async isPlatformAdmin(email) {
      const normalized = String(email || '').trim().toLowerCase();
      if (!normalized || normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) return false;
      const url = new URL('/rest/v1/platform_admins', origin);
      url.searchParams.set('select', 'email,status');
      url.searchParams.set('email', 'eq.' + normalized);
      url.searchParams.set('limit', '2');
      const response = await fetchImpl(url, {
        method: 'GET',
        headers: {
          apikey: secret,
          Authorization: 'Bearer ' + secret,
          Accept: 'application/json',
        },
      });
      if (!response?.ok) throw new Error('RecruitOS platform-admin lookup failed.');
      let rows;
      try { rows = await response.json(); }
      catch { throw new Error('RecruitOS platform-admin lookup returned invalid JSON.'); }
      if (!Array.isArray(rows) || rows.length > 1) throw new Error('RecruitOS platform-admin lookup returned an unexpected result.');
      const row = rows[0];
      return Boolean(row && row.status === 'active' && String(row.email || '').trim().toLowerCase() === normalized);
    },
  });
}
