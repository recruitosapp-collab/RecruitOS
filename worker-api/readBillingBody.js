/**
 * Read bounded request bodies while preserving the exact original bytes.
 * Cashfree webhook HMAC verification must use the provider's original bytes.
 */
export async function readRawBody(request, maxBytes = 16_384) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new TypeError('RecruitOS request body limit must be a non-negative safe integer.');
  }
  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null) {
    if (!/^\\d+$/.test(declaredLength)) {
      try { await request.body?.cancel(); } catch { /* body may already be locked */ }
      return { error: 'Invalid Content-Length.', status: 400 };
    }
    const parsedLength = Number(declaredLength);
    if (!Number.isSafeInteger(parsedLength) || parsedLength > maxBytes) {
      try { await request.body?.cancel(); } catch { /* body may already be locked */ }
      return { error: 'Request is too large.', status: 413 };
    }
  }
  const body = request.body;
  if (!body) return { bytes: new Uint8Array(0) };
  let reader;
  try { reader = body.getReader(); }
  catch { return { error: 'Request body could not be read.', status: 400 }; }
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
      chunks.push(part.value);
    }
  } catch {
    if (!cancelled) {
      try { await reader.cancel(); } catch { /* stream may already be closed */ }
    }
    return { error: 'Request body could not be read.', status: 400 };
  } finally {
    try { reader.releaseLock(); } catch { /* reader may already be released */ }
  }
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes };
}
