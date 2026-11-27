/**
 * Read a bounded JSON object without buffering an unbounded request body.
 * The limit is enforced against UTF-8 bytes while the stream is consumed.
 */
export async function readJsonObject(request, maxBytes = 16_384) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new TypeError('RecruitOS JSON body limit must be a non-negative safe integer.');
  }

  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null) {
    if (!/^\\d+$/.test(declaredLength)) {
      try { await request.body?.cancel(); } catch { /* body may already be locked */ }
      return { error: 'Invalid Content-Length.', status: 400 };
    }
    if (Number(declaredLength) > maxBytes) {
      try { await request.body?.cancel(); } catch { /* body may already be locked */ }
      return { error: 'Request is too large.', status: 413 };
    }
  }

  const body = request.body;
  if (!body) return { value: {} };

  let reader;
  try {
    reader = body.getReader();
  } catch {
    return { error: 'Request body could not be read.', status: 400 };
  }

  const decoder = new TextDecoder('utf-8', { fatal: true });
  const chunks = [];
  let totalBytes = 0;
  let cancelled = false;

  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      if (!(part.value instanceof Uint8Array)) {
        try { await reader.cancel(); } catch { /* stream may already be closed */ }
        cancelled = true;
        return { error: 'Request body could not be read.', status: 400 };
      }
      totalBytes += part.value.byteLength;
      if (totalBytes > maxBytes) {
        try { await reader.cancel(); } catch { /* stream may already be closed */ }
        cancelled = true;
        return { error: 'Request is too large.', status: 413 };
      }
      chunks.push(decoder.decode(part.value, { stream: true }));
    }
    chunks.push(decoder.decode());
  } catch {
    if (!cancelled) {
      try { await reader.cancel(); } catch { /* stream may already be closed */ }
    }
    return { error: 'Invalid JSON.', status: 400 };
  } finally {
    try { reader.releaseLock(); } catch { /* reader may already be released */ }
  }

  const raw = chunks.join('');
  if (!raw) return { value: {} };

  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return { error: 'Invalid JSON.', status: 400 };
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { error: 'JSON body must be an object.', status: 400 };
  }
  return { value };
}
