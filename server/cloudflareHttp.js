import { Buffer } from 'node:buffer'

/**
 * Adapts the Fetch API request lifecycle to the small Node IncomingMessage /
 * ServerResponse surface used by the existing RecruitOS route handlers.
 * This keeps route/business logic shared while Cloudflare owns the runtime.
 */
export async function dispatchNodeHandler(request, handler) {
  const headers = Object.fromEntries(request.headers.entries())
  const url = new URL(request.url)
  const requestChunks = async function* () {
    if (!request.body) return
    const reader = request.body.getReader()
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        yield Buffer.from(value)
      }
    } finally {
      reader.releaseLock()
    }
  }

  const nodeRequest = {
    method: request.method,
    url: url.pathname + url.search,
    headers,
    socket: { remoteAddress: headers['cf-connecting-ip'] || 'cloudflare-edge' },
    tenantEntitlements: null,
    [Symbol.asyncIterator]: requestChunks,
  }

  let statusCode = 200
  let ended = false
  const responseHeaders = new Headers()
  const finishListeners = []
  let resolveResponse
  const responsePromise = new Promise((resolve) => { resolveResponse = resolve })

  const nodeResponse = {
    statusCode,
    setHeader(name, value) {
      if (Array.isArray(value)) {
        responseHeaders.delete(name)
        for (const item of value) responseHeaders.append(name, String(item))
      } else {
        responseHeaders.set(name, String(value))
      }
    },
    getHeader(name) { return responseHeaders.get(name) },
    writeHead(status, suppliedHeaders = {}) {
      statusCode = Number(status) || 200
      nodeResponse.statusCode = statusCode
      for (const [name, value] of Object.entries(suppliedHeaders)) nodeResponse.setHeader(name, value)
      return nodeResponse
    },
    on(event, callback) {
      if (event === 'finish' && typeof callback === 'function') finishListeners.push(callback)
      return nodeResponse
    },
    end(body = '') {
      if (ended) return nodeResponse
      ended = true
      const noBody = request.method === 'HEAD' || [204, 205, 304].includes(statusCode)
      const response = new Response(noBody ? null : body, { status: statusCode, headers: responseHeaders })
      resolveResponse(response)
      for (const callback of finishListeners) {
        try { callback() } catch (error) { console.error('RecruitOS response finish hook failed:', error) }
      }
      return nodeResponse
    },
  }

  try {
    await handler(nodeRequest, nodeResponse)
    if (!ended) nodeResponse.end()
  } catch (error) {
    console.error('RecruitOS Fetch adapter failed:', error)
    if (!ended) {
      nodeResponse.writeHead(error?.status || 500, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      nodeResponse.end(JSON.stringify({ error: error?.status ? error.message : 'Request could not be completed.' }))
    }
  }
  return responsePromise
}
