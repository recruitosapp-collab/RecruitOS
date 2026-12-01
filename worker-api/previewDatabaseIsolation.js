function validHttpsOrigin(value) {
  try {
    const url = new URL(String(value || '').trim());
    if (url.protocol !== 'https:' || !url.hostname || url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin.toLowerCase();
  } catch {
    return null;
  }
}

export function previewDatabaseIsolationStatus({ previewSupabaseUrl, productionSupabaseUrl } = {}) {
  if (!String(previewSupabaseUrl || '').trim()) return Object.freeze({ ready: false, code: 'PREVIEW_SUPABASE_ORIGIN_MISSING' });
  const previewOrigin = validHttpsOrigin(previewSupabaseUrl);
  if (!previewOrigin) return Object.freeze({ ready: false, code: 'PREVIEW_SUPABASE_ORIGIN_INVALID' });
  if (!String(productionSupabaseUrl || '').trim()) return Object.freeze({ ready: false, code: 'PREVIEW_PRODUCTION_SUPABASE_REFERENCE_MISSING' });
  const productionOrigin = validHttpsOrigin(productionSupabaseUrl);
  if (!productionOrigin) return Object.freeze({ ready: false, code: 'PREVIEW_PRODUCTION_SUPABASE_REFERENCE_INVALID' });
  if (previewOrigin === productionOrigin) return Object.freeze({ ready: false, code: 'PREVIEW_SUPABASE_PROJECT_COLLISION' });
  return Object.freeze({ ready: true, code: null });
}
