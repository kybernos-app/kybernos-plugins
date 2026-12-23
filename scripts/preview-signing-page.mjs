// The signing page of kybernos-db (esign, lot 3), to look at, on invented data only.
//
//   node scripts/preview-signing-page.mjs [--port 4319]
//
// It is not Kybernos: a small server of its own on 127.0.0.1, a throw-away folder deleted on Ctrl+C, an invented quote and invented people. It reads nothing of the person's (no DSH home,
// no session, no database) and no real signing link is ever opened. The routes and the page are the shipped ones.
//
// The terminal prints the address of a menu, never a token: each link of the menu makes a fresh sample request and sends the browser to it.
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeService } from '../packages/kybernos-db/agent/service.mjs'
import { makeSignatures } from '../packages/kybernos-db/esign/index.mjs'
import { makeLimiter, mountSigningRoutes, signingPath } from '../packages/kybernos-db/esign/sign-routes.mjs'
import { TYPED, fixturePdf } from '../packages/kybernos-db/lib-esign-test.mjs'
import { pathsOf } from '../packages/kybernos-db/modules/host.mjs'

const FIELDS = [
  { signerIndex: 0, kind: 'name', page: 1, x: 10, y: 38, w: 38, h: 4 }, { signerIndex: 0, kind: 'text', page: 1, x: 10, y: 45, w: 38, h: 4 },
  { signerIndex: 0, kind: 'signature', page: 2, x: 10, y: 45, w: 40, h: 9 }, { signerIndex: 0, kind: 'date', page: 2, x: 56, y: 48, w: 24, h: 4 },
]
const MENU = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Signing page preview</title><h1>Signing page preview</h1><p>Invented data only.</p><ul>
<li><a href="/new?lang=en&theme=light">English, light</a></li><li><a href="/new?lang=en&theme=dark">English, dark</a></li><li><a href="/new?lang=fr&theme=light">Français, clair</a></li><li><a href="/new?lang=fr&theme=dark">Français, sombre</a></li>
<li><a href="/new?lang=en&case=second">Second signer (the first has signed)</a></li><li><a href="/new?lang=en&case=waiting">First of two signers</a></li><li><a href="/new?lang=en&case=bare">Signature only, turned page, long title</a></li><li><a href="/new?lang=en&case=dead">A link that no longer works</a></li>
<li><a href="/signed.pdf">The last signed copy, with its certificate</a></li></ul></html>`

/** Starts the preview: `{ url, close, signatures }`. */
export async function startPreview ({ port = 0 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kb-signing-preview-'))
  const service = makeService({ dir: join(dir, 'kybernos-db', 'dbs') })
  const signatures = makeSignatures({ service, paths: pathsOf(service.dir) })
  const routes = new Map()
  // a person looking around opens many samples in a minute: the preview counts, but far higher than the product
  mountSigningRoutes({ register: (r) => { routes.set(r.path, r) } }, signatures, { limiter: makeLimiter(), limits: { calls: 5000, refused: 5000, submit: 500 } })
  const sample = async (kind) => {
    const two = kind === 'second' || kind === 'waiting'
    const bare = kind === 'bare'
    const r = await signatures.create({
      document: await fixturePdf({ pages: bare ? 1 : 2, rotate: bare ? 90 : 0 }),
      title: bare ? 'Sample agreement with a title that is long enough to need several lines on a phone, whatever its width' : 'Sample quote 42',
      signers: [{ name: 'Dana Example', email: 'dana@example.com' }, ...(two ? [{ name: 'Sam Sample', email: 'sam@example.com' }] : [])],
      fields: bare ? [{ signerIndex: 0, kind: 'signature', page: 1, x: 55, y: 70, w: 35, h: 14 }] : kind === 'second' ? [{ signerIndex: 0, kind: 'signature', page: 2, x: 10, y: 45, w: 34, h: 9 }, { signerIndex: 1, kind: 'signature', page: 2, x: 52, y: 45, w: 34, h: 9 }] : FIELDS,
    })
    const s = signatures.send(r.requestId)
    const tokens = r.signers.map((x) => s.tokens[x.id])
    if (kind === 'second') await signatures.signer.sign(tokens[0], { signature: TYPED, consent: true })
    if (kind === 'dead') signatures.cancel(r.requestId)
    return kind === 'second' ? tokens[1] : tokens[0]
  }
  const send = (res, status, headers, body) => { res.writeHead(status, { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...headers }); res.end(body) }
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1')
      const route = routes.get(url.pathname)
      if (route !== undefined) return await route.handler(req, res)
      if (url.pathname === '/') return send(res, 200, { 'content-type': 'text/html; charset=utf-8' }, MENU)
      if (url.pathname === '/new') {
        const extra = ['lang', 'theme'].filter((k) => /^[a-z]{2,5}$/.test(url.searchParams.get(k) || '')).map((k) => '&' + k + '=' + url.searchParams.get(k)).join('')
        return send(res, 302, { location: signingPath(await sample(url.searchParams.get('case'))) + extra })
      }
      if (url.pathname === '/signed.pdf') {
        const list = signatures.list()
        const last = (list.records || []).filter((r) => r.values.status === 'completed').sort((a, b) => (a.modified.at < b.modified.at ? 1 : -1))[0]
        if (last === undefined) return send(res, 404, { 'content-type': 'text/plain; charset=utf-8' }, 'Nothing is signed yet: sign a sample first.')
        return send(res, 200, { 'content-type': 'application/pdf' }, signatures.evidence().sealed(last.values.request_ref).bytes)
      }
      return send(res, 404, {}, '')
    } catch (e) { console.log('preview: ' + (e && e.name)); return send(res, 500, {}, '') }
  })
  await new Promise((done, fail) => { server.once('error', fail); server.listen(port, '127.0.0.1', done) })
  const close = () => { server.close(); server.closeAllConnections(); signatures.close(); service.close(); rmSync(dir, { recursive: true, force: true }) }
  return { url: 'http://127.0.0.1:' + server.address().port + '/', close, signatures }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--port')
  const preview = await startPreview({ port: at > 0 ? Number(process.argv[at + 1]) : 4319 })
  console.log('Signing page preview (invented data): ' + preview.url + '\nCtrl+C stops it and deletes its folder.')
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { preview.close(); process.exit(0) })
}
