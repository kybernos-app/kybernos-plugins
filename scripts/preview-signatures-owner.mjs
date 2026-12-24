// The owner's side of the e-signature (kybernos-db, lot 4), to look at, on invented data only: the real Apps page and the real host half of the bundle, over a throw-away home.
//
//   KB_REACT=<folder with react.production.min.js and react-dom.production.min.js (version 18)> node scripts/preview-signatures-owner.mjs [--port 4320]
//
// It is not Kybernos: a server of its own on 127.0.0.1, a folder deleted on Ctrl+C, a session secret made for the run, no account, no cloud, no e-mail. It reads nothing of the person's.
// The page is drawn outside the shell, so the menu, the toolbar and the fonts around it are not there. `?theme=dark`, `?lang=fr`.
//
// The terminal prints an address, never a token.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const PACKAGES = fileURLToPath(new URL('../packages/', import.meta.url))
const load = (path) => import(pathToFileURL(join(PACKAGES, path)).href)

/** Starts it: `{ url, home, close }`. `react` is the folder of the two React files. */
export async function startOwnerPreview ({ react, port = 0 }) {
  const files = ['react.production.min.js', 'react-dom.production.min.js'].map((f) => readFileSync(join(react, f)))
  const home = mkdtempSync(join(tmpdir(), 'kb-owner-preview-'))
  process.env.DSH_HOME = home // set before anything of the bundle is read: no path of it can fall back to the person's
  const { apply } = await load('kybernos-db/index.js')
  const { unavailableHosting } = await load('kybernos-db/remote/hosting.mjs')
  const { sessionSource } = await load('kybernos-db/session-guard.mjs')
  const { SESSION_SECRET, sessionCookie } = await load('kybernos-db/lib-session-test.mjs')
  const { fixturePdf } = await load('kybernos-db/lib-esign-test.mjs')
  const { DSH_TOKENS_CSS } = await load('kybernos-sessions/dsh-css.js')
  sessionSource.secret = () => SESSION_SECRET
  const routes = []
  const undo = []
  apply({
    get: (name) => (name === 'webServer' ? { register: (r) => { routes.push(r); return () => {} } } : undefined),
    inject () {}, on () {}, effect (fn) { undo.push(fn()) },
  }, { home, remote: { hosting: unavailableHosting() } })
  const page = (url) => `<!doctype html><html lang="${url.searchParams.get('lang') === 'fr' ? 'fr' : 'en'}" class="${url.searchParams.get('theme') === 'dark' ? 'dark' : 'light'}" data-theme="${url.searchParams.get('theme') === 'dark' ? 'dark' : 'light'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Signatures preview</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/preview.css"></head><body${url.searchParams.get('theme') === 'dark' ? ' data-ds-dark-theme' : ''}><div id="root"></div><script src="/react.js"></script><script src="/react-dom.js"></script><script src="/preview.js"></script><script src="/client.js"></script><script src="/start.js"></script></body></html>`
  const text = {
    '/preview.css': ['text/css', () => DSH_TOKENS_CSS + '\nbody{margin:0;background:var(--dsw-alias-bg-base,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary);font:14px/1.5 system-ui,sans-serif}#root{padding:20px;max-width:1240px;margin:0 auto}@media(max-width:600px){#root{padding:12px}}'],
    '/react.js': ['text/javascript', () => files[0]],
    '/react-dom.js': ['text/javascript', () => files[1]],
    '/preview.js': ['text/javascript', () => "window.__KB_LANG_RESOLVE__=()=>document.documentElement.lang;window.__ModuleLoader__={load:(m)=>{window.__plugin=m.factory((n)=>{if(n==='react')return React;throw new Error(n)})}}"],
    '/client.js': ['text/javascript', () => readFileSync(join(PACKAGES, 'kybernos-db', 'client.js'))],
    '/start.js': ['text/javascript', () => "ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(window.__plugin.__test.build(React),{}))"],
    '/sample.pdf': ['application/pdf', () => fixturePdf({ pages: 2 })],
  }
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1')
      const route = routes.find((r) => r.path === url.pathname || (r.kind === 'prefix' && url.pathname.startsWith(r.path + '/')))
      if (route !== undefined) return await route.handler(req, res)
      if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'set-cookie': sessionCookie(req.headers.host) + '; Path=/; HttpOnly; SameSite=Strict' }); return res.end(page(url)) }
      const file = text[url.pathname]
      if (file === undefined) { res.writeHead(404); return res.end() }
      const body = await file[1]()
      res.writeHead(200, { 'content-type': file[0] + '; charset=utf-8', 'cache-control': 'no-store' })
      return res.end(body)
    } catch (e) { console.log('preview: ' + (e && e.name)); try { res.writeHead(500); res.end() } catch (x) { /* sent */ } }
  })
  await new Promise((done, fail) => { server.once('error', fail); server.listen(port, '127.0.0.1', done) })
  const close = () => { server.close(); server.closeAllConnections(); for (const off of undo) { try { if (typeof off === 'function') off() } catch (e) { /* gone */ } } rmSync(home, { recursive: true, force: true }) }
  return { url: 'http://127.0.0.1:' + server.address().port + '/', home, close }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.env.KB_REACT) { console.log('Set KB_REACT to a folder with react.production.min.js and react-dom.production.min.js (React 18).'); process.exit(1) }
  const at = process.argv.indexOf('--port')
  const preview = await startOwnerPreview({ react: process.env.KB_REACT, port: at > 0 ? Number(process.argv[at + 1]) : 4320 })
  console.log('Signatures preview (invented data): ' + preview.url + '\nStart with « New app », then « E-signatures ». A sample PDF to add: ' + preview.url + 'sample.pdf\nCtrl+C stops it and deletes its folder.')
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { preview.close(); process.exit(0) })
}
