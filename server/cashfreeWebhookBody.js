export async function readCashfreeRawBody(request, maxBytes = 128_000) {
  const declaredLength = request.headers?.['content-length'];
  if (declaredLength !== undefined) {
    const normalizedLength = String(Array.isArray(declaredLength) ? declaredLength[0] : declaredLength).trim();
    if (!/^\d+$/.test(normalizedLength)) throw Object.assign(new Error('Invalid Content-Length.'), { status: 400 });
    if (Number(normalizedLength) > maxBytes) {
      request.resume?.();
      throw Object.assign(new Error('Request is too large.'), { status: 413 });
    }
  }
  const chunks = [];
  let totalBytes = 0;
  let oversized = false;
  for await (const chunk of request) {
    if (oversized) continue;
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += bytes.byteLength;
    if (totalBytes > maxBytes) {
      oversized = true;
      chunks.length = 0;
      continue;
    }
    chunks.push(bytes);
  }
  if (oversized) throw Object.assign(new Error('Request is too large.'), { status: 413 });
  return Buffer.concat(chunks, totalBytes);
}
