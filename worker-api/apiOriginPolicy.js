export function validApiOrigin(value, allowedHost) {
  try {
    const url = new URL(value);
    const expectedHost = String(allowedHost || '').trim().toLowerCase();
    return url.protocol === 'https:'
      && Boolean(expectedHost)
      && url.hostname.toLowerCase() === expectedHost
      && !url.port
      && !url.username && !url.password
      && url.pathname === '/' && !url.search && !url.hash;
  } catch {
    return false;
  }
}

export function sameUrlOrigin(left, right) {
  try {
    return new URL(left).origin === new URL(right).origin;
  } catch {
    return false;
  }
}

export function isRenderHostname(value) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return hostname === 'onrender.com' || hostname.endsWith('.onrender.com');
  } catch {
    return false;
  }
}

export function hasPreviewApiOriginCollision(previewOrigin, productionOrigin = '') {
  return Boolean(previewOrigin && (
    isRenderHostname(previewOrigin)
    || (productionOrigin && sameUrlOrigin(previewOrigin, productionOrigin))
  ));
}
