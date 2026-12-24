// Disposable loopback fixture. Only the gate can access its workspace store.
export function localShares (hosts, items) {
  const pending = new Set()
  return async (req, res, person, confirm) => {
    const host = req.headers.host
    const h = req.headers
    const send = (status, data, headers = {}) => {
      res.writeHead(status, {
        'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox", 'cross-origin-resource-policy': 'same-origin',
        'content-type': 'application/json', ...headers
      })
      res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data))
    }
    if (!hosts.some(name => host === `${name}:${req.socket.localPort}`) || h['x-team-share'] !== '1' ||
        (h['sec-fetch-site'] && h['sec-fetch-site'] !== 'same-origin') ||
        ((req.method !== 'GET' || h.origin !== undefined) && h.origin !== `http://${host}`)) return send(403)
    const match = /^\/__gate\/shares(?:\/([a-f0-9-]{36}))?$/u.exec(req.url)
    if (!match) return send(404)
    const id = match[1]
    if (!id && req.method === 'POST') {
      if (h['content-type'] !== 'application/octet-stream' || h['content-encoding']) return send(415)
      if (!h['content-length']) return send(411)
      const size = Number(h['content-length'])
      if (!size || size > 65536) return send(413)
      const current = items.list()
      if (pending.has(person) || current.length + pending.size >= 12 ||
          current.filter(item => item.owner === person).length >= 4) return send(429)
      pending.add(person)
      const timer = setTimeout(() => req.destroy(), 10000)
      try {
        const bytes = Buffer.alloc(size)
        let offset = 0
        for await (const chunk of req) {
          if (offset + chunk.length > size) return send(413)
          offset += chunk.copy(bytes, offset)
        }
        clearTimeout(timer)
        if (!req.complete || offset !== size) return send(400)
        if (!await confirm() || res.destroyed) return send(401)
        const key = items.add(person, bytes)
        return key === null ? send(429) : send(201, { id: key })
      } finally { clearTimeout(timer); pending.delete(person) }
    }
    if (!await confirm()) return send(401)
    if (!id && req.method === 'GET') return send(200, items.list().map(({ id, owner, size }) => ({ id, mine: owner === person, size })))
    if (!id) return send(405)
    if (req.method === 'DELETE') return send(items.remove(id, person) ? 204 : 404)
    if (req.method !== 'GET') return send(405)
    const bytes = items.get(id)
    if (!bytes) return send(404)
    return send(200, Buffer.from(bytes), { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="snapshot.bin"' })
  }
}
