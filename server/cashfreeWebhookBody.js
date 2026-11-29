export async function readCashfreeRawBody(request, maxBytes = 128_000) {
  const declaredLength = request.headers?.['content-length'];
  if (declaredLength !== undefined) {
    const normalizedLength = String(Array.isArray(declaredLength) ? declaredLength[0] : declaredLength).trim();
    if (!/^\d+$/.test(normalizedLength)) throw Object.assign(new Error('Invalid Content-Length.'), { status: 400 });
    if (Number(normalizedLength) > maxBytes) throw Object.assign(new Error('Request is too large.'), { status: 413 });
  }
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += bytes.byteLength;
    if (totalBytes > maxBytes) throw Object.assign(new Error('Request is too large.'), { status: 413 });
    chunks.push(bytes);
  }
  return Buffer.concat(chunks, totalBytes);
}
