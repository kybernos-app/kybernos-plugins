// kybernos-theme: host half.
//
// The browser half does the theming itself (design tokens, wallpaper, font, thinking
// loader), and keeps its settings in localStorage. This half exists because
// localStorage is not durable enough for what the user builds there (DSH Desktop
// uses random ports, so every launch can be a new origin) and because three things
// need the host:
//
//   GET|POST /kybernos-theme/loader-store   the user's loaders, loader settings and
//        loading words, on disk under <dsh home>/kybernos (see loader-store.mjs)
//   GET|POST /kybernos-theme/preset-store   the user's theme library ("My themes"), one
//        JSON document under <dsh home>/kybernos (see preset-store.mjs)
//   GET|POST /kybernos-theme/gallery   the theme gallery: the shipped catalogue (gallery.json) or the
//        signed online one, verified and cached under <dsh home>/kybernos (see themes-gallery.mjs)
//   POST     /kybernos-theme/boot   what the browser half applies (token layer, font), kept under
//        <dsh home>/kybernos and put into every index render through DSH's `webserver/index-inject`
//        seam as a `<style id="kbth-boot">`, so a themed page paints its own colours on the first
//        frame instead of flashing DSH's default (see boot-store.mjs); a few lines of script go through the same
//        seam and keep the stored light/dark mode through the first 2.5 s of the load, so the engine's brief
//        « system » resolution never paints a frame (see theme-hold.mjs)
//   GET      /kybernos-theme/vendor/lottie.js   the vendored Lottie runtime
//        (vendor/lottie_light.min.js, MIT, see vendor/NOTICES.md), served locally so
//        nothing is fetched from a CDN
//   GET      /kybernos-theme/vendor/figtree/<file>.woff2   the four files of Figtree, the default
//        font (vendor/figtree/, SIL OFL 1.1), served locally: no request to a font service
//   GET      /kybernos-theme/covers/<id>.jpg   the picture of each of the twelve themes (covers/)
//   (at start) the `loader` and `loading-text` skills are copied into
//        <dsh home>/skills (see seed-skills.mjs)
//
// Rules this file keeps: it only touches the plugin seams (ctx.inject, ctx.effect),
// patches nothing in the engine, and no failure escapes apply(): a missing service, a
// route that cannot be registered or a skill that cannot be copied is logged and the
// rest still starts. Not yet built: the wallpaper in the boot sheet (it is a div the browser
// half adds, so it still appears with the bundle).
import { studioPage } from './studio-page.mjs'
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serveLoaderStore } from './loader-store.mjs'
import { servePresetStore } from './preset-store.mjs'
import { loadKeys, loadShipped, serveGallery } from './themes-gallery.mjs'
import { THEME_POINT } from './themes-catalogue.mjs'
import { seedSkills } from './seed-skills.mjs'
import { BOOT_ID, readBoot, renderBootCss, serveBoot } from './boot-store.mjs'
import { holdRows } from './theme-hold.mjs'
import { FIGTREE_FILES, FIGTREE_ROUTE } from './figtree.mjs'
// Hosted instance: also accept the authorities declared to DSH with --trusted-host. The core bundle publishes the predicate
// (kybernos-plugin/trusted-authority.mjs); absent or failing, it answers false and the guard stays loopback-only.
const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }
// Host fence (scripts/test-route-hosts.mjs). DSH before 0.2.3 serves plugin routes BEFORE its own authentication, and a page that rebinds its own name to this machine
// (DNS rebinding) reaches them with its own name as Host, no cookie and, on a same-origin GET, no Origin (a browser sends none): a guard that looks at the
// Origin alone lets every read through. Every route of this bundle refuses a Host that is not this listener's (the port the socket is bound to, on
// 127.0.0.1 / localhost / [::1], or an authority declared with --trusted-host) before its own guard runs. A request with no socket (a test) is not judged.
const kbHostOK = (req) => {
  try {
    const host = req.headers !== null && req.headers !== undefined && typeof req.headers.host === 'string' ? req.headers.host : null
    const sock = req.socket !== null && req.socket !== undefined ? req.socket : null
    if (host === null || sock === null || typeof sock.localPort !== 'number') return true
    const port = ':' + sock.localPort
    return ['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].indexOf(host) >= 0 || kbTrusted(host)
  } catch (e) { return false }
}
const kbFenced = (service) => {
  if (service === null || service === undefined || typeof service.register !== 'function') return service
  const fence = (route) => (route !== null && typeof route === 'object' && typeof route.handler === 'function'
    ? Object.assign({}, route, {
      handler: (req, res, ...rest) => {
        if (kbHostOK(req) !== true) {
          try { res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' }); res.end('{"ok":false,"error":"origin refused"}') } catch (e) { /* closed */ }
          return undefined
        }
        return route.handler(req, res, ...rest)
      },
    })
    : route)
  return new Proxy(service, { get: (target, key) => (key === 'register' ? (route) => target.register(fence(route)) : (typeof target[key] === 'function' ? target[key].bind(target) : target[key])) })
}

const here = dirname(fileURLToPath(import.meta.url))
export const LOTTIE_FILE = join(here, 'vendor', 'lottie_light.min.js')
export const SKILLS_DIR = join(here, 'skills')
export const GALLERY_FILE = join(here, 'gallery.json')
export const THEMES_KEYS_FILE = join(here, 'themes-pubkey.json')
export const SEEDED_SKILLS = ['loader', 'loading-text']
/** The ids of the twelve themes (the page's catalogue, client.js THEMES): one picture and one exact route each. */
export const THEME_IDS = ['assistant', 'cowork', 'creator', 'edu', 'sante', 'immo', 'droit', 'fin', 'com', 'mkt', 'dev', 'recrutement']
export const COVERS_DIR = join(here, 'covers')
export const COVER_ROUTES = THEME_IDS.map((id) => ({ id, path: '/kybernos-theme/covers/' + id + '.jpg', file: join(COVERS_DIR, id + '.jpg') }))
export const ROUTES = { studio: '/kybernos-theme/studio-v8', store: '/kybernos-theme/loader-store', presets: '/kybernos-theme/preset-store', gallery: '/kybernos-theme/gallery', boot: '/kybernos-theme/boot', lottie: '/kybernos-theme/vendor/lottie.js' }
export const FIGTREE_DIR = join(here, 'vendor', 'figtree')
/** The font routes, one exact route per file (the names are the route table: nothing else of the folder is reachable). */
export const FIGTREE_ROUTES = FIGTREE_FILES.map((name) => ({ name, path: FIGTREE_ROUTE + name, file: join(FIGTREE_DIR, name) }))

const logError = (what, e) => { try { if (e === undefined) console.error('[kybernos-theme] ' + what); else console.error('[kybernos-theme] ' + what, e) } catch (e2) { /* console unavailable */ } }
const str = (v) => (typeof v === 'string' && v.length > 0 ? v : null)

/**
 * The DSH home, the way DSH resolves it (dsh-home-paths) and kybernos-plugin does:
 * DSH_HOME when set (`~` expanded), else <home of the OS user>/.dsh. null only when
 * even that is unknown.
 */
export function resolveDshHome(env = process.env, osHome = homedir) {
  try {
    const fromEnv = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
    if (fromEnv !== '') {
      if (fromEnv === '~') return osHome()
      return resolve(fromEnv.startsWith('~/') ? join(osHome(), fromEnv.slice(2)) : fromEnv)
    }
    const base = str(env.HOME) ?? str(osHome())
    return base === null ? null : join(base, '.dsh')
  } catch (e) { return null }
}
export const dshHomeOrNull = async () => resolveDshHome()

// ── local copies of the helpers the other Kybernos plugins use ──────────────────
const sendJson = (res, status, payload) => {
  try {
    const body = JSON.stringify(payload === undefined ? null : payload)
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(body)
  } catch (e) { try { res.writeHead(500); res.end('{}') } catch (e2) { /* socket closed */ } }
}
// DSH before 0.2.3 serves a plugin route BEFORE its own authentication, so each route guards itself.
// Strict (writes): an Origin or Referer is required and must be this server's own address.
// Lax (reads): no Origin/Referer is fine (direct navigation, <script src>); a foreign one is not.
const hostsOf = (req) => {
  const port = req.socket && typeof req.socket.localPort === 'number' ? ':' + req.socket.localPort : ''
  return ['127.0.0.1' + port, 'localhost' + port, '[::1]' + port]
}
const sourceOf = (req) => {
  const h = req && req.headers ? req.headers : {}
  return str(h.origin) ?? str(h.referer)
}
export const sameOriginStrict = (req) => {
  try {
    const source = sourceOf(req)
    if (source === null) return false
    const u = new URL(source)
    return (u.protocol === 'http:' || u.protocol === 'https:') && (hostsOf(req).indexOf(u.host) >= 0 || kbTrusted(u.host))
  } catch (e) { return false }
}
export const sameOriginLax = (req) => {
  try {
    const source = sourceOf(req)
    if (source === null) return true
    const u = new URL(source)
    return (u.protocol === 'http:' || u.protocol === 'https:') && (hostsOf(req).indexOf(u.host) >= 0 || kbTrusted(u.host))
  } catch (e) { return true }
}
const readJsonBody = async (req, maxBytes) => {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBytes) throw new Error('request body too large')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch (e) { return {} }
}

// ── the plugin registry ──────────────────────────────────────────────────────────
// This bundle owns the point `kybernos/theme#theme` (a pack contributes `themes/<id>.json`). The registry is
// reached through a global, never imported (packages/kybernos-registry/host.mjs: the host halves of two bundles
// import nothing from each other), and it may mount after this one: the point is told at boot and again on this
// bundle's own host surfaces (the preset-store and gallery routes).
const registrySeam = () => { try { const r = globalThis[Symbol.for('kybernos.registry')]; return r !== undefined && r !== null && r.version === 1 ? r : null } catch (e) { return null } }
/** Tells the registry what `kybernos/theme#theme` is. A missing registry, or a throwing one, is never a reason not to serve. */
export const tellThemePoint = () => { try { const r = registrySeam(); if (r !== null) r.definePoint(THEME_POINT) } catch (e) { logError('theme point not declared', e) } }

// ── the files served as they are: the Lottie runtime, the default font, the theme pictures ──
const vendorCache = new Map()
const etagMatches = (header, etag) => typeof header === 'string' && header.split(',').some((t) => {
  const v = t.trim().replace(/^W\//, '')
  return v === '*' || v === etag
})
function serveVendor(req, res, file, type, missing) {
  if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'GET expected' })
  if (sameOriginLax(req) === false) return sendJson(res, 403, { ok: false, error: 'origin refused' })
  let cached = null
  try {
    const st = statSync(file)
    const key = st.mtimeMs + ':' + st.size
    cached = vendorCache.get(file)
    if (cached === undefined || cached.key !== key) {
      const body = readFileSync(file)
      cached = { key, body, etag: '"' + createHash('sha256').update(body).digest('hex').slice(0, 32) + '"' }
      vendorCache.set(file, cached)
    }
  } catch (e) { return sendJson(res, 404, { ok: false, error: missing }) }
  // Revalidated by ETag after a week: the URL carries no version, so an immutable year would pin an old file.
  const headers = { 'content-type': type, 'cache-control': 'public, max-age=604800', etag: cached.etag, 'x-content-type-options': 'nosniff' }
  try {
    if (etagMatches(req.headers && req.headers['if-none-match'], cached.etag)) {
      res.writeHead(304, headers)
      res.end()
      return
    }
    res.writeHead(200, Object.assign({ 'content-length': String(cached.body.length) }, headers))
    res.end(cached.body)
  } catch (e) { /* socket closed */ }
}
export const serveLottie = (req, res, file = LOTTIE_FILE) => serveVendor(req, res, file, 'application/javascript; charset=utf-8', 'lottie runtime not found')
export const serveFont = (req, res, file) => serveVendor(req, res, file, 'font/woff2', 'font file not found')
export const serveCover = (req, res, file) => serveVendor(req, res, file, 'image/jpeg', 'theme picture not found')

// ── the boot sheet ─────────────────────────────────────────────────────────────
// The CSS text of the last snapshot the browser half posted (read from disk on the first index render, then kept).
// `null` = not read yet; `''` = nothing to paint early.
let bootCss = null
export const resetBootSheet = () => { bootCss = null }
const loadBootCss = () => {
  const home = resolveDshHome()
  if (home === null) return ''
  const snapshot = readBoot(join(home, 'kybernos'))
  return snapshot === null ? '' : renderBootCss(snapshot)
}
/** One row per index render, straight after `<head>`: DSH's own theme bootstrap uses the same seam. */
export function bootSheetRows() {
  if (bootCss === null) bootCss = loadBootCss()
  return bootCss === '' ? [] : [{ kind: 'html', placement: 'head', html: '<style id="' + BOOT_ID + '">' + bootCss + '</style>' }]
}
function mountBootSheet(ctx) {
  ctx.effect(() => ctx.on('webserver/index-inject', (table) => {
    // The page must still be served when the sheet cannot be read or built.
    try { table.push(...bootSheetRows()) } catch (e) { logError('boot sheet not injected', e) }
    // The stored colour mode, held through the first 2.5 s of the load (theme-hold.mjs): the engine briefly resolves « system » at about 350 ms.
    try { table.push(...holdRows()) } catch (e) { logError('theme hold not injected', e) }
  }), 'kybernos-theme: boot sheet')
}

// ── wiring ───────────────────────────────────────────────────────────────────────
function mountRoutes(ctx, webServerSvc) {
  webServerSvc = kbFenced(webServerSvc)
  if (webServerSvc === undefined || webServerSvc === null || typeof webServerSvc.register !== 'function') {
    logError('webServer service missing: routes /kybernos-theme/* not mounted')
    return
  }
  // The exact-route table is keyed by path alone, so GET and POST share one handler.
  const mount = (path, handler, label) => {
    try {
      ctx.effect(() => webServerSvc.register({ kind: 'exact', path, handler }), label)
    } catch (e) { logError('route ' + path + ' not mounted', e) }
  }
  mount(ROUTES.studio, (req, res) => {
    if (req.method !== 'GET' || !sameOriginLax(req)) return sendJson(res, 403, { ok: false })
    try { return sendJson(res, 200, studioPage(/[?&]lang=en(?:&|$)/.test(String(req.url)) ? 'en' : 'fr')) } catch (e) { logError('studio unavailable', e); return sendJson(res, 503, { ok: false }) }
  }, 'kybernos-theme: studio assets')
  mount(ROUTES.store, (req, res) => serveLoaderStore(req, res, {
    home: dshHomeOrNull, sameOriginStrict, sameOriginLax, readJson: readJsonBody, send: sendJson,
  }), 'kybernos-theme: route loader-store')
  mount(ROUTES.presets, (req, res) => {
    tellThemePoint() // the registry may mount after this bundle: the point is told again where a pack's themes are read
    return servePresetStore(req, res, {
      home: dshHomeOrNull, sameOriginStrict, sameOriginLax, readJson: readJsonBody, send: sendJson,
    })
  }, 'kybernos-theme: route preset-store')
  mount(ROUTES.gallery, (req, res) => {
    tellThemePoint()
    return serveGallery(req, res, {
      home: dshHomeOrNull, sameOriginStrict, sameOriginLax, readJson: readJsonBody, send: sendJson,
      shipped: () => loadShipped(GALLERY_FILE), keys: () => loadKeys(THEMES_KEYS_FILE),
    })
  }, 'kybernos-theme: route gallery')
  mount(ROUTES.boot, (req, res) => serveBoot(req, res, {
    home: dshHomeOrNull, sameOriginStrict, readJson: readJsonBody, send: sendJson, changed: (css) => { bootCss = css },
  }), 'kybernos-theme: route boot')
  mount(ROUTES.lottie, (req, res) => serveLottie(req, res), 'kybernos-theme: route vendor lottie')
  for (const font of FIGTREE_ROUTES) mount(font.path, (req, res) => serveFont(req, res, font.file), 'kybernos-theme: route font ' + font.name)
  for (const cover of COVER_ROUTES) mount(cover.path, (req, res) => serveCover(req, res, cover.file), 'kybernos-theme: route cover ' + cover.id)
}

function seedOwnSkills() {
  const home = resolveDshHome()
  if (home === null) return
  for (const r of seedSkills({ home, sourceDir: SKILLS_DIR, names: SEEDED_SKILLS })) {
    if (r.action === 'created' || r.action === 'updated') console.log('[kybernos-theme] skill ' + r.name + ' ' + r.action)
    else if (r.action === 'error' || r.action === 'no-source' || r.action === 'invalid-name') logError('skill ' + r.name + ' not installed: ' + (r.error ?? r.action))
  }
}

export function apply(ctx) {
  // A failure here must never stop DSH from starting: log it and let the rest go on.
  try {
    tellThemePoint()
  } catch (e) { logError('theme point not declared', e) }
  try {
    ctx.inject(['webServer'], (hostCtx) => {
      try {
        mountRoutes(hostCtx, hostCtx.get('webServer'))
      } catch (e) { logError('route mounting failed', e) }
    })
  } catch (e) { logError('start failed: routes /kybernos-theme/* not mounted', e) }
  try {
    mountBootSheet(ctx)
  } catch (e) { logError('boot sheet not mounted', e) }
  try {
    seedOwnSkills()
  } catch (e) { logError('skills not installed', e) }
}
