function validHttpsOrigin(value) {
  try {
    const url = new URL(String(value || '').trim());
    if (url.protocol !== 'https:' || !url.hostname || url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin.toLowerCase();
  } catch {
    return null;
  }
}

function supabaseProjectRef(origin) {
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    const match = hostname.match(/^([a-z0-9]{20})\.supabase\.co$/);
    return match?.[1] || null;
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

  // Different HTTPS origins are not sufficient proof: Supabase custom domains
  // can alias the same physical project. Accept only canonical project-ref
  // hostnames; unknown/custom hosts remain blocked until a verifiable project
  // identity mechanism is available.
  const previewProjectRef = supabaseProjectRef(previewOrigin);
  if (!previewProjectRef) {
    return Object.freeze({ ready: false, code: 'PREVIEW_SUPABASE_PROJECT_REFERENCE_UNVERIFIABLE' });
  }
  const productionProjectRef = supabaseProjectRef(productionOrigin);
  if (!productionProjectRef) {
    return Object.freeze({ ready: false, code: 'PREVIEW_PRODUCTION_SUPABASE_PROJECT_REFERENCE_UNVERIFIABLE' });
  }
  if (previewProjectRef === productionProjectRef) {
    return Object.freeze({ ready: false, code: 'PREVIEW_SUPABASE_PROJECT_COLLISION' });
  }
  return Object.freeze({ ready: true, code: null });
}
