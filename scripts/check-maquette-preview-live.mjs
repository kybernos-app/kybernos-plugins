#!/usr/bin/env node
// The bar « Comment · Edit · Share · ⋯ » of DSH's file preview, and the comments made there, end to end on a real GUI with a scripted stub model
// (no paid call, nothing leaves the machine: « Share » is opened and its confirmation read, never clicked).
//
//   source scripts/sandbox/env.sh && node scripts/check-maquette-preview-live.mjs --out <evidence dir>
//   source scripts/sandbox/env.sh && KYBERNOS_API_KEY=… node scripts/check-maquette-preview-live.mjs --out <dir> --real [--model flint-v1.1] [--model-name 'Flint v1.1']
//
// --real: Kaby on a real Kybernos Cloud model instead of the stub (a few paid calls). The page and the four files are put beside each other by
// the script; Kaby is asked to read them, then answers the comments as she decides. The checks look at what she did, and the run says whether
// she answered with the tool maquette_comment_reply or with the fallback line. With Kybernos Office's editors in the sandbox
// (<sandbox DSH home>/kybernos/kybernos-office/editors), the PDF, Word and Markdown files open in its own tab: the bar is checked there too.
//
// What it plays, on the SANDBOX only (it refuses :3080 and any DSH home that is not a sandbox's):
//   1  Kaby (the stub) writes a page, copies four files beside it (PDF, picture, Markdown, Word) and reads them: her turn links them.
//   2  Each file opened in the preview on the right shows the bar; the page is drawn by this plugin, read-only, no editor before the click.
//   3  « Comment ▾ » on the page, « Comment on the page »: the folder is registered and linked, the page opens again with the editor, pins mode on.
//   4  A pin on the title with a real click and real typing; « Send »; Kaby answers with the tool; the answer shows in the panel.
//   5  « Comment ▾ » on the PDF: a whole-file thread, sent; Kaby answers it with the tool; the chat card has no « Open the mockup ».
//   6  « Edit ▾ » on the page: « Edit on the page » turns the editor's Edit mode on in the frame.
//   7  « Share » shows what will happen (Kybernos Cloud, a public link, 7 days) and sends nothing by itself.
// It adds a stub model and a no-approval preset to the sandbox profile (a backup is put back) and restarts the sandbox. Screenshots go to <out>/shots.
// Exit code 0: every check passed, 1: a check failed, 3: it cannot start. Named check-* on purpose: CI must not run it.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { deflateSync, crc32 } from 'node:zlib'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openGui, sleep } from './lib-e2e-gui.mjs'
import { connect } from './cdp-lib.mjs'
import { docx, pdf } from '../packages/kybernos-office/lib-test-files.mjs'

const args = process.argv.slice(2)
const argOf = (name, dflt) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : dflt }
const OUT = argOf('--out', null)
const REAL = args.includes('--real')
const MODEL = argOf('--model', 'flint-v1.1')
const MODEL_NAME = argOf('--model-name', 'Flint v1.1')
const KABY_MS = Number(argOf('--wait-min', REAL ? '8' : '1')) * 60 * 1000
if (REAL && !process.env.KYBERNOS_API_KEY) { console.error('○ inconclusive: --real needs KYBERNOS_API_KEY (the Kybernos Cloud model).'); process.exit(3) }
if (OUT === null) { console.error('usage: --out <evidence dir>'); process.exit(3) }
mkdirSync(join(OUT, 'shots'), { recursive: true })
const here = dirname(fileURLToPath(import.meta.url))
let host = process.env.KB_HOST || '127.0.0.1:3080'
const home = process.env.DSH_HOME || ''
if (/:3080$/.test(host) || !home.includes('.kybernos-sandbox')) { console.error('○ inconclusive: needs a sandbox DSH (source scripts/sandbox/env.sh), not :3080.'); process.exit(3) }

let failed = 0
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log((ok ? '  ✓ ' : '  ✗ ') + name + (!ok && detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 700) : '')) }

// ── the files ────────────────────────────────────────────────────────────────────────────────────────────────────
const STAMP = Date.now().toString(36)
const DIR = 'maq-prev-' + STAMP
const REL = DIR + '/index.html'
const PAGE = '<!doctype html>\n<html lang="fr"><head><meta charset="utf-8"><title>Atelier</title>\n<style>body{font-family:system-ui,sans-serif;padding:48px;max-width:640px} button{background:#444;color:#fff;padding:12px 20px;border:0;border-radius:8px;font-size:16px}</style></head>\n<body>\n<h1>Bienvenue chez Atelier</h1>\n<p>Une petite page pour tester les commentaires.</p>\n<button id="cta">Commencer</button>\n</body></html>\n'
const PAGE2 = PAGE.replace('Bienvenue chez Atelier', 'Bienvenue chez Atelier Lumière')
/** A small PNG made here (a coloured square), so no picture is kept in git. */
const png = (w, h) => {
  const chunk = (type, data) => { const t = Buffer.from(type, 'ascii'); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])) >>> 0); return Buffer.concat([len, t, data, crc]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  const rows = []
  for (let y = 0; y < h; y++) { rows.push(Buffer.from([0])); const row = Buffer.alloc(w * 3); for (let x = 0; x < w; x++) { row[x * 3] = 37 + x; row[x * 3 + 1] = 99 + y; row[x * 3 + 2] = 235 } rows.push(row) }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))])
}
const STAGE = join(OUT, 'stage-' + STAMP)
mkdirSync(STAGE, { recursive: true })
writeFileSync(join(STAGE, 'report.pdf'), pdf({ text: 'Rapport Atelier' }))
writeFileSync(join(STAGE, 'photo.png'), png(120, 80))
writeFileSync(join(STAGE, 'notes.md'), '# Notes\n\nUne liste :\n\n- un\n- deux\n')
writeFileSync(join(STAGE, 'lettre.docx'), docx({ text: 'Bonjour de la lettre' }))
const OTHERS = ['report.pdf', 'photo.png', 'notes.md', 'lettre.docx']

// ── the stub model ───────────────────────────────────────────────────────────────────────────────────────────────
const seen = []
let cwd = ''
const textOf = (m) => (typeof m.content === 'string' ? m.content : Array.isArray(m.content) ? m.content.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('\n') : '')
const BASE = { id: 'chatcmpl-stub', object: 'chat.completion.chunk', created: 1, model: 'stub-1' }
const say = (res, text) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  res.write('data: ' + JSON.stringify({ ...BASE, choices: [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }] }) + '\n\n')
  res.write('data: ' + JSON.stringify({ ...BASE, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }) + '\n\n')
  res.end('data: [DONE]\n\n')
}
const call = (res, calls) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const tool_calls = calls.map((c, i) => ({ index: i, id: 'call_' + STAMP + '_' + Math.random().toString(36).slice(2, 8), type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } }))
  res.write('data: ' + JSON.stringify({ ...BASE, choices: [{ index: 0, delta: { role: 'assistant', content: null, tool_calls }, finish_reason: null }] }) + '\n\n')
  res.write('data: ' + JSON.stringify({ ...BASE, choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }) + '\n\n')
  res.end('data: [DONE]\n\n')
}
const server = createServer((req, res) => {
  let body = ''
  req.on('data', (d) => { body += d })
  req.on('end', () => {
    let j = {}
    try { j = JSON.parse(body) } catch (e) { j = {} }
    if (String(req.url).indexOf('/chat/completions') < 0) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data: [{ id: 'kbstub/stub-1', object: 'model' }] })); return }
    if (!Array.isArray(j.tools) || j.tools.length === 0) { say(res, 'Stub'); return }
    const msgs = Array.isArray(j.messages) ? j.messages : []
    const tools = j.tools.map((t) => (t.function ? t.function : t))
    const names = tools.map((t) => t.name)
    const writer = tools.find((t) => t.parameters && t.parameters.properties && t.parameters.properties.file_path && t.parameters.properties.content)
    const shell = tools.find((t) => t.parameters && t.parameters.properties && t.parameters.properties.command && !t.parameters.properties.file_path)
    const reader = tools.find((t) => /read/i.test(t.name) && t.parameters && t.parameters.properties && t.parameters.properties.file_path && !t.parameters.properties.content)
    const all = msgs.map(textOf).join('\n')
    const cw = /Current working directory:\s*"([^"]+)"/.exec(all) || /working directory[^\n"]*"([^"]+)"/i.exec(all)
    if (cw && cwd === '') cwd = cw[1]
    let lastUser = -1
    for (let i = msgs.length - 1; i >= 0; i -= 1) if (msgs[i].role === 'user' && /\[P1\]|\[\[kb-maq-comments/.test(textOf(msgs[i]))) { lastUser = i; break }
    const ask = lastUser >= 0 ? textOf(msgs[lastUser]) : ''
    const step = msgs.slice(lastUser + 1).filter((m) => m.role === 'assistant').length
    const context = msgs.filter((m) => m.role !== 'assistant' && m.role !== 'tool').map(textOf).join('\n')
    const marker = (ask.match(/\[\[kb-maq-comments ([^\]]*)\]\]/) || [])[1] || ''
    const folder = (marker.match(/folder="?([^"\s]+)"?/) || [])[1] || ''
    const ids = ((marker.match(/ids="?([^"\s]+)"?/) || [])[1] || '').split(',').filter(Boolean)
    const kind = /\[P1\]/.test(ask) ? 'draw' : /^f-/.test(folder) ? 'file' : ids.length ? 'page' : 'other'
    seen.push({ kind, step, tools: names, context, ask })
    if (kind === 'draw') {
      if (writer === undefined || shell === undefined) { say(res, 'Missing a tool: ' + names.join(',')); return }
      if (step === 0) { call(res, [{ name: writer.name, args: { file_path: REL, content: PAGE } }]); return }
      if (step === 1) { call(res, [{ name: shell.name, args: { description: 'Copy four files beside the page', command: 'cp ' + OTHERS.map((n) => JSON.stringify(join(STAGE, n))).join(' ') + ' ' + JSON.stringify(DIR + '/') } }]); return }
      // Each file read once, so its row in the turn names it with a link that opens the preview (as a person sees a file Kaby looked at).
      if (step === 2 && reader !== undefined) { call(res, OTHERS.map((n) => ({ name: reader.name, args: { file_path: DIR + '/' + n } }))); return }
      say(res, 'Voici la page et quatre fichiers.'); return
    }
    if (kind === 'page') {
      if (step === 0) { call(res, [{ name: writer.name, args: { file_path: REL, content: PAGE2 } }]); return }
      if (step === 1) { call(res, [{ name: 'maquette_comment_reply', args: { folderId: folder, commentId: ids[0], status: 'applied', text: 'J’ai ajouté « Lumière » au titre.' } }]); return }
      say(res, 'Titre changé.'); return
    }
    if (kind === 'file') {
      if (step === 0) { call(res, [{ name: 'maquette_comment_reply', args: { folderId: folder, commentId: ids[0], status: 'question', text: 'Quelle page veux-tu en premier ?' } }]); return }
      say(res, 'Une question sur le PDF.'); return
    }
    say(res, 'Stub answer.')
  })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const stubPort = server.address().port

// ── the sandbox profile: a stub provider, the stub as default model, no approval ─────────────────────────────────
const profile = join(home, 'profiles', 'web', 'cordis.patch.yml')
const backup = profile + '.bak-maq-preview'
const anchor = '- id: llm-pi-ai\n  config:\n    providers:\n'
const original = existsSync(backup) ? readFileSync(backup, 'utf8') : (existsSync(profile) ? readFileSync(profile, 'utf8') : '')
if (original.indexOf(anchor) < 0) { console.error('○ inconclusive: the sandbox profile has no llm-pi-ai providers block'); process.exit(3) }
const sandbox = (script, extraEnv) => spawnSync('bash', [join(here, 'sandbox', script)], { env: Object.assign({}, process.env, { KB_SANDBOX_TTL: '3600' }, extraEnv || {}), encoding: 'utf8', timeout: 240000 })
const restart = (extraEnv) => { sandbox('stop.sh'); const r = sandbox('start.sh', extraEnv); if (r.status !== 0) console.log(r.stdout.slice(-800), r.stderr.slice(-800)); return r.status === 0 }
const provider = '      kbstub:\n        api: openai-completions\n        baseURL: http://127.0.0.1:' + stubPort + '/v1\n        apiKeyEnv: KB_STUB_KEY\n        models:\n          - id: kbstub/stub-1\n            name: Stub\n'
let patched = REAL ? original : original.replace(anchor, anchor + provider)
patched = patched.replace(/(- id: agent-default-model\n {2}name: [^\n]*\n {2}config:\n {4}provider: )[^\n]*\n( {4}model: )[^\n]*\n/, REAL ? '$1kybernos\n$2' + MODEL + '\n' : '$1kbstub\n$2stub-1\n')
patched = patched.replace(/defaultPreset: read-only/, 'defaultPreset: danger-full-access')
// Auto Mode would pick a model of its own: left out for the run, put back after.
const pkg = join(home, 'profiles', 'web', 'package.json')
const pkgBackup = pkg + '.bak-maq-preview'
const pkgOriginal = existsSync(pkgBackup) ? readFileSync(pkgBackup, 'utf8') : readFileSync(pkg, 'utf8')
const pkgPatched = pkgOriginal.replace(/\n\s*"@local\/kybernos-auto",/, '')

let g = null
let fconn = null
let fid = ''
const shot = async (name) => { try { await g.shot(join(OUT, 'shots', name + '.png')) } catch (e) { /* no shot */ } }
const val = (js) => g.val(js)
const api = (path, body) => val(body === undefined
  ? `fetch(${JSON.stringify('/kybernos-maquettes' + path)}).then((r) => r.json()).then((j) => JSON.stringify(j))`
  : `fetch(${JSON.stringify('/kybernos-maquettes' + path)}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json()).then((j) => JSON.stringify(j))`).then((s) => { try { return JSON.parse(s) } catch (e) { return { raw: s } } })
const frame = async () => {
  try {
    const base = 'http://' + new URL(g.page.info.webSocketDebuggerUrl.replace(/^ws/, 'http')).host
    const list = await (await fetch(base + '/json/list')).json()
    // The frame on screen now (a preview opened again gets a new frame; Chrome may still list the old one).
    const src = await val(`(() => { const f = [...document.querySelectorAll('[data-kb="preview-frame"]')].find((x) => x.getBoundingClientRect().width > 0); return f ? f.src : null })()`)
    const tok = typeof src === 'string' ? (src.match(/\/v\/([0-9a-f]+)\//) || [])[1] : null
    const t = list.filter((x) => /\/kybernos-maquettes\/v\//.test(x.url) && x.type !== 'page' && x.type !== 'service_worker').find((x) => tok ? x.url.includes('/v/' + tok + '/') : true)
    if (!t) return null
    if (fconn === null || fid !== t.id) { try { if (fconn) fconn.close() } catch (e) { /* gone */ } fconn = await connect(t); fid = t.id }
    return fconn
  } catch (e) { return null }
}
const fval = async (js) => { const c = await frame(); if (c === null) return { err: 'no frame' }; const r = await c.evalJs(js, 9000); return r.err ? { err: r.err } : r.val }
const SHADOW = `(document.querySelector('div[data-ky-ui]') || {}).shadowRoot`
const inShadow = (sel) => `(${SHADOW} ? ${SHADOW}.querySelector(${JSON.stringify(sel)}) : null)`
const pointIn = async (inFrame) => {
  const box = await val(`(() => { const r = document.querySelector('[data-kb="preview-frame"]').getBoundingClientRect(); return { x: r.left, y: r.top } })()`)
  const c = await fval(`(() => { const e = ${inFrame}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 14) } })()`)
  return c && !c.err && box && !box.err ? { x: box.x + c.x, y: box.y + c.y } : null
}
const mouse = async (p) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await g.page.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }) }
const pressIn = async (inFrame) => { const p = await pointIn(inFrame); if (p === null) return false; await g.page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y }); await sleep(250); await mouse(p); return true }
const wait = async (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v && !(v && v.err)) return v; if (Date.now() > end) return null; await sleep(300) } }
const threads = async (folder) => { const r = await api('/comments?folder=' + encodeURIComponent(folder)); return r && Array.isArray(r.threads) ? r.threads : [] }
/**
 * Opens a file in the preview on the right as a person does: the link of the file in Kaby's turn (« Read … », « Write … »), else a row of the
 * preview's file tree (« Show file tree »), which replaces the preview in place.
 */
const preview = async (name) => {
  const viaTree = async () => {
    const shown = await val(`!![...document.querySelectorAll('input')].find((i) => /Search files|Rechercher/i.test(i.placeholder || '') && i.getBoundingClientRect().width > 0)`)
    if (shown !== true) { await g.press('button[aria-label="Show file tree"]'); await sleep(1200) }
    return g.pressText(name)
  }
  const link = await val(`(() => { const l = [...document.querySelectorAll('button')].find((b) => /fileLink/.test(b.className) && (b.innerText || '').trim().endsWith('/' + ${JSON.stringify(name)})); if (!l) return false; l.click(); return true })()`)
  if (link === true) return true
  const treeToggle = async () => (await val(`[...document.querySelectorAll('button[aria-label="Show file tree"], button[aria-label="Hide file tree"]')].some((b) => b.getBoundingClientRect().width > 0)`)) === true
  if (await treeToggle()) return viaTree()
  // Kybernos Office's tab has no file tree: back to the page (DSH's preview), whose tree has the file.
  if (name !== 'index.html' && (await preview('index.html')) === true) { await sleep(1500); if (await treeToggle()) return viaTree() }
  // The turn's steps are folded: unfold them, then the link.
  await val(`(() => { const b = [...document.querySelectorAll('button, [role=button]')].find((x) => /^(Read files|Wrote files)/.test((x.innerText || '').trim())); if (b) b.click(); return !!b })()`)
  await sleep(800)
  return (await val(`(() => { const l = [...document.querySelectorAll('button')].find((b) => /fileLink/.test(b.className) && (b.innerText || '').trim().endsWith('/' + ${JSON.stringify(name)})); if (!l) return false; l.click(); return true })()`)) === true
}
const busy = () => val(`!!document.querySelector('button[aria-label*="Stop" i], button[aria-label*="Arrêter" i]')`)
/** Kaby's answers in the chat that used the fallback line instead of the tool. */
const fallbackLines = () => val(`(document.body.innerText.match(/\\[\\[kb-maq-reply/g) || []).length`)
const barShown = () => wait(() => val(`(() => { const b = [...document.querySelectorAll('[data-kb="preview-bar"]')].filter((x) => x.getBoundingClientRect().width > 0); return b.length ? b.map((x) => x.getAttribute('data-kind')).join(',') : null })()`), 15000)
/** The bar of the tab on screen: Kybernos Office keeps its tabs mounted, each with a bar, hidden while another tab shows. */
const pressBar = async (which) => {
  await val(`(() => { document.querySelectorAll('[data-kbt-bar]').forEach((e) => e.removeAttribute('data-kbt-bar')); const b = [...document.querySelectorAll('[data-kb="preview-bar"] [data-kb="${which}"]')].find((x) => x.getBoundingClientRect().width > 0); if (b) b.setAttribute('data-kbt-bar', '1'); return !!b })()`)
  return g.press('[data-kbt-bar="1"]')
}
let absDir = ''
const officeSeen = []

try {
  writeFileSync(backup, original)
  writeFileSync(profile, patched)
  writeFileSync(pkgBackup, pkgOriginal)
  writeFileSync(pkg, pkgPatched)
  console.log('\n── set up: the sandbox with ' + (REAL ? 'Kaby on Kybernos Cloud (' + MODEL + ')' : 'a stub model') + ' ──')
  check('the sandbox restarts', restart(REAL ? { KYBERNOS_API_KEY: process.env.KYBERNOS_API_KEY } : { KB_STUB_KEY: 'stub' }) === true)
  const portFile = join(process.env.KB_SANDBOX_STATE || dirname(dirname(home)), 'sandbox.port')
  const settled = existsSync(portFile) ? readFileSync(portFile, 'utf8').trim() : ''
  if (!/^\d+$/.test(settled) || settled === '3080') throw new Error('the sandbox port is unknown: ' + settled)
  host = '127.0.0.1:' + settled
  console.log('  (sandbox on ' + host + ')')
  // A fake microphone that plays a spoken sentence made here with « say » into a file (nothing is played aloud, the real microphone is never opened).
  const voiceWav = join(OUT, 'voice-' + STAMP + '.wav')
  const said = spawnSync('say', ['-o', voiceWav, '--data-format=LEI16@48000', 'Mets le bouton en vert.'], { encoding: 'utf8', timeout: 30000 })
  const fakeMic = said.status === 0 && existsSync(voiceWav) ? ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + voiceWav] : ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
  g = await openGui(host, { width: 1600, height: 950, args: fakeMic })
  await g.reload()
  // Picking the model in the composer turns Auto Mode off for this chat.
  try { await g.selectModel(REAL ? MODEL_NAME : 'Stub') } catch (e) { console.log('  (model picker: ' + e.message + ')') }
  if (REAL) { const mb = await g.modelButton(); console.log('  (model shown in the composer: ' + (mb && (mb.current || mb.shown)) + ')') }
  for (let i = 0; i < 2; i += 1) {
    const mode = await val(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(Read Only|Full access|Workspace write|Lecture seule|Accès complet)/i.test((x.innerText || '').trim())); return b ? b.innerText.trim() : null })()`)
    if (mode === null || /Full access|Accès complet/i.test(mode)) break
    await g.pressText(mode); await sleep(500)
    if (!(await g.pressText('Full access'))) await g.pressText('Accès complet')
    await sleep(500)
  }

  console.log('\n── 1  ' + (REAL ? 'the page and four files beside it; Kaby reads them' : 'Kaby writes a page and four files') + ' ──')
  if (REAL) {
    // The sandbox's chats work in the worktree it serves: the files go there, in a folder of this run only (removed at the end).
    cwd = process.env.KB_WORKTREE || ''
    if (cwd === '') throw new Error('KB_WORKTREE is unknown')
    absDir = join(cwd, DIR)
    mkdirSync(absDir, { recursive: true })
    writeFileSync(join(absDir, 'index.html'), PAGE)
    for (const n of OTHERS) writeFileSync(join(absDir, n), readFileSync(join(STAGE, n)))
    await g.send(`Lis le fichier ${DIR}/index.html et le fichier ${DIR}/notes.md avec ton outil de lecture, puis dis-moi en une phrase ce qu’ils contiennent. Ne modifie rien.`)
    const read = await wait(() => val(`[...document.querySelectorAll('button')].some((b) => /fileLink/.test(b.className) && (b.innerText || '').trim().endsWith('/index.html'))`), KABY_MS)
    check('Kaby read the page (its link shows in her turn)', read === true)
    await wait(async () => (await busy()) === false, KABY_MS)
  } else {
    await g.send('[P1] Dessine-moi une page et range quatre fichiers à côté.')
    const done = await wait(() => val(`/Voici la page et quatre fichiers/.test(document.body.innerText)`), 90000)
    check('Kaby’s turn ends', done === true)
    absDir = cwd !== '' ? join(cwd, DIR) : ''
  }
  check('the files are on disk', absDir !== '' && OTHERS.every((n) => existsSync(join(absDir, n))) && existsSync(join(absDir, 'index.html')), { cwd })
  await shot('1-turn')

  console.log('\n── 2  the bar in the preview, for each type ──')
  for (const name of ['index.html', 'report.pdf', 'photo.png', 'notes.md', 'lettre.docx', 'index.html']) {
    const opened = await preview(name)
    const kinds = opened ? await barShown() : null
    check('« ' + name + ' » opens in the preview with the bar', typeof kinds === 'string', { opened, kinds })
    const inOffice = await wait(() => val(`[...document.querySelectorAll('[data-kb="office-pane-bar"] [data-kb="preview-bar"]')].some((b) => b.getBoundingClientRect().width > 0)`), /\.(pdf|docx|md)$/.test(name) ? 4000 : 300)
    if (inOffice === true) console.log('    (' + name + ': in Kybernos Office’s tab)')
    officeSeen.push([name, inOffice === true])
    await sleep(800)
    await shot('2-' + name.replace(/\W/g, '-'))
  }
  const ro = await wait(() => val(`(() => { const p = document.querySelector('[data-kb="preview-page"]'); return p ? p.getAttribute('data-registered') : null })()`), 15000)
  check('the page is drawn by the plugin, read-only (its folder not registered)', ro === '0', ro)
  check('nothing is registered before the click', ((await api('/folders')).folders || []).every((f) => !absDir.startsWith(f.dir)))
  check('no editor pill in the frame (the bar drives it)', (await wait(() => fval(`!!document.querySelector('h1')`), 15000)) === true && (await fval(`!${inShadow('#cpill')} || ${inShadow('#cpill')}.hidden || getComputedStyle(${inShadow('#cpill')}).display === 'none'`)) === true)

  console.log('\n── 3  « Commenter » on the page: the click is the consent ──')
  // The file tree takes half of the preview: closed, as a person does to look at a page.
  if ((await val(`[...document.querySelectorAll('button[aria-label="Hide file tree"]')].some((b) => b.getBoundingClientRect().width > 0)`)) === true) { await g.press('button[aria-label="Hide file tree"]'); await sleep(800) }
  await pressBar('preview-comment')
  const reg = await wait(() => val(`(() => { const p = document.querySelector('[data-kb="preview-page"]'); return p && p.getAttribute('data-registered') === '1' ? true : null })()`), 15000)
  check('the page opens again with the editor (folder registered)', reg === true)
  const folder = ((await api('/folders')).folders || []).find((f) => absDir === f.dir)
  check('the folder is registered and linked to this chat', !!folder)
  const fId = folder ? folder.id : ''
  check('« Commenter » is lit, the panel is open', (await wait(() => val(`(() => { const b = [...document.querySelectorAll('[data-kb="preview-comment"]')].find((x) => x.getBoundingClientRect().width > 0); return b && b.getAttribute('aria-pressed') === 'true' && !!document.querySelector('[data-kb="preview-comment-panel"]') ? true : null })()`), 8000)) === true)
  const cmode = await wait(() => fval(`(() => { const h = ${inShadow('#chint')}; return h && !h.hidden ? true : null })()`), 10000)
  check('pins mode is on in the frame (its hint shows)', cmode === true)
  await shot('3-comment-on')

  console.log('\n── 4  a pin on the title: @ lists who can answer, « Envoyer à Kaby » sends it at once, Kaby answers ──')
  const pinned = await (async () => {
    if (!(await pressIn(`document.querySelector('h1')`))) return 'no element'
    const bub = await wait(() => fval(`(() => { const b = ${inShadow('#cbub')}; return b && !b.hidden && !!b.querySelector('#cb-t') })()`), 6000)
    if (bub !== true) return 'no bubble'
    await fval(`${inShadow('#cb-t')}.focus()`)
    const c = await frame()
    await c.send('Input.insertText', { text: '@' })
    const listed = await wait(() => fval(`(() => { const l = ${inShadow('.cb-ml')}; return l && !l.hidden ? [...l.querySelectorAll('.cb-mo')].map((x) => x.querySelectorAll('span')[1].textContent).join(',') : null })()`), 4000)
    check('« @ » lists Kaby first', typeof listed === 'string' && listed.startsWith('Kaby'), listed)
    await shot('4a-mention-list')
    await fval(`(() => { const t = ${inShadow('#cb-t')}; t.value = ''; t.dispatchEvent(new Event('input')); })()`)
    await pressIn(inShadow('#cb-k'))
    await sleep(200)
    check('ticking « Envoyer à Kaby » shows the @Kaby chip', (await fval(`!${inShadow('.cb-chip')}.hidden`)) === true)
    await fval(`${inShadow('#cb-t')}.focus()`)
    await c.send('Input.insertText', { text: 'Ajoute « Lumière » au nom.' })
    await sleep(200)
    await shot('4b-bubble')
    await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
    await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    return wait(() => fval(`${inShadow('#cbub')}.hidden === true`), 8000)
  })()
  check('Enter sends the comment pinned on the title', pinned === true, pinned)
  const sentNow = await wait(async () => { const t = await threads(fId); return t.length === 1 && t[0].status !== 'draft' ? t : null }, 8000)
  check('stored for Kaby at once (no « Send » step), anchored on h1', !!sentNow && /h1/.test(sentNow[0].anchor.selector) && sentNow[0].to === 'Kaby', sentNow || await threads(fId))
  if (await wait(() => g.exists('[data-kb="preview-live"]'), 3000)) await shot('4c-kaby-reading')
  const fb0 = REAL ? await fallbackLines() : 0
  const answered = await wait(async () => { const t = await threads(fId); return t[0] && (REAL ? ['applied', 'question', 'declined'].includes(t[0].status) : t[0].status === 'applied') ? t : null }, REAL ? KABY_MS : 60000)
  if (REAL) {
    check('Kaby answered the pin (status ' + (answered ? answered[0].status : '—') + ')', !!answered && answered[0].messages.some((m) => m.who === 'kaby'), await threads(fId))
    await wait(async () => (await busy()) === false, KABY_MS)
    const fb = (await fallbackLines()) - fb0
    console.log('    · she answered with ' + (fb > 0 ? 'the FALLBACK line' : 'the tool maquette_comment_reply'))
    const now = absDir !== '' ? readFileSync(join(absDir, 'index.html'), 'utf8') : ''
    check('the page changed on disk (the title says « Lumière »)', /<h1>[^<]*Lumière/.test(now), (now.match(/<h1>[^<]*<\/h1>/) || [''])[0])
  } else {
    check('Kaby answered with the tool (applied)', !!answered && answered[0].messages.some((m) => m.who === 'kaby' && /Lumière/.test(m.text)), await threads(fId))
    check('the page changed on disk', absDir !== '' && readFileSync(join(absDir, 'index.html'), 'utf8') === PAGE2)
  }
  const shown = await wait(() => val(`[...document.querySelectorAll('[data-kb="preview-comment-panel"] .kbmq-av.k')].length >= 1`), 10000)
  check('her answer shows in the panel', shown === true)
  check('the resolve and ⋯ icons carry tooltips', (await val(`(() => { const p = document.querySelector('[data-kb="preview-comment-panel"]'); const r = p && p.querySelector('[data-act="resolve"], [data-act="reopen"]'); return !!r && !!r.getAttribute('data-tip') })()`)) === true)
  await sleep(1200)
  await shot('5-answer')
  const overlap = () => val(`(() => { const f = document.querySelector('[data-kb="preview-frame"]'); const r = document.querySelector('[data-kb="preview-rail"]'); if (!f || !r) return 'missing'; const a = f.getBoundingClientRect(); const b = r.getBoundingClientRect(); return a.right <= b.left + 1 || a.bottom <= b.top + 1 ? 'apart' : 'over' })()`)
  check('the comments sit beside the page, not over it', (await overlap()) === 'apart', await overlap())
  await g.page.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 950, deviceScaleFactor: 1, mobile: false })
  await sleep(900)
  check('in a narrow window they go under the page, still not over it', (await overlap()) === 'apart', await overlap())
  await shot('5a-narrow')
  await g.page.send('Emulation.clearDeviceMetricsOverride', {})
  await sleep(900)

  console.log('\n── 4v  a voice comment on the button, with a fake microphone ──')
  const voice = await (async () => {
    if (!(await pressIn(`document.querySelector('button')`))) return { step: 'no element' }
    if ((await wait(() => fval(`(() => { const b = ${inShadow('#cbub')}; return b && !b.hidden ? true : null })()`), 6000)) !== true) return { step: 'no bubble' }
    await pressIn(inShadow('#cb-k'))
    await pressIn(inShadow('#cb-mic'))
    const rec = await wait(() => fval(`(() => { const r = ${inShadow('.cb-rec')}; return r && !r.hidden ? true : null })()`), 6000)
    if (rec !== true) return { step: 'not recording', toast: await fval(`(${inShadow('#toast')} || {}).textContent || ''`) }
    await sleep(2500)
    await shot('4v-recording')
    await pressIn(inShadow('#cb-stop'))
    // Dictation only (owner decision 2026-12-18): the words land in the box to be read, nothing is sent and no sound is kept.
    const t0 = (await threads(fId)).length
    const words = await wait(() => fval(`(() => { const t = ${inShadow('#cb-t')}; const toast = (${inShadow('#toast')} || {}).textContent || ''; return t && t.value.trim() !== '' ? 'text:' + t.value : toast !== '' ? 'toast:' + toast : null })()`), 30000)
    return { step: String(words || '').startsWith('text:') ? 'dictated' : 'not dictated', words: String(words || ''), sent: (await threads(fId)).length > t0 }
  })()
  check('the microphone records (fake device) and the bubble shows it', voice.step === 'dictated' || voice.step === 'not dictated', voice)
  check('dictation sends nothing by itself (the words wait in the box)', voice.sent === false, voice)
  console.log('    · voice: ' + voice.step + ' — ' + String(voice.words).slice(0, 100))
  if (voice.step === 'dictated') await shot('4v-dictated')

  await g.press('[data-kb="preview-comment-panel"] [data-act="rail-close"]')
  check('✕ hides the panel, the pins stay', (await wait(() => val(`!document.querySelector('[data-kb="preview-comment-panel"]') && !!document.querySelector('[data-kb="preview-rail-btn"]')`), 4000)) === true)
  await shot('5b-rail-hidden')
  await pressBar('preview-comment')
  check('a second click on « Commenter » turns it off', (await wait(() => val(`(() => { const b = [...document.querySelectorAll('[data-kb="preview-comment"]')].find((x) => x.getBoundingClientRect().width > 0); return b && b.getAttribute('aria-pressed') === 'false' ? true : null })()`), 4000)) === true)

  console.log('\n── 5  a whole-file comment on the PDF ──')
  await preview('report.pdf'); await barShown()
  await pressBar('preview-comment')
  const compose = await wait(() => g.exists('[data-kb="preview-compose"]'), 8000)
  check('the PDF gets a box to write in', compose === true)
  await val(`(() => { const ta = document.querySelector('[data-kb="preview-comment-text"]'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(ta, 'Mets les totaux en première page.'); ta.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
  await g.press('[data-kb="compose-kaby"]')
  await sleep(300)
  await shot('6-pdf-compose')
  await g.press('[data-kb="preview-compose"] [data-act="add"]')
  const st = await wait(async () => { const s = await api('/preview/state?sessionId=' + encodeURIComponent(await val(`(location.pathname.match(/session-[0-9a-f-]+/) || [''])[0]`)) + '&path=' + encodeURIComponent(join(absDir, 'report.pdf'))); return s && s.attached && s.threads && s.threads.length ? s : null }, 8000)
  check('a whole-file thread (id f-…) sent to Kaby', !!st && /^f-[0-9a-f]{12}$/.test(st.id) && st.threads[0].anchor.whole === true && st.threads[0].to === 'Kaby', st)
  const fb1 = REAL ? await fallbackLines() : 0
  const fileAnswer = st ? await wait(async () => { const t = await threads(st.id); return t[0] && (REAL ? ['applied', 'question', 'declined'].includes(t[0].status) : t[0].status === 'question') ? t : null }, REAL ? KABY_MS : 60000) : null
  check('Kaby answered the PDF thread' + (fileAnswer ? ' (status ' + fileAnswer[0].status + ')' : ''), !!fileAnswer, st ? await threads(st.id) : null)
  if (REAL) {
    await wait(async () => (await busy()) === false, KABY_MS)
    console.log('    · she answered with ' + ((await fallbackLines()) - fb1 > 0 ? 'the FALLBACK line' : 'the tool maquette_comment_reply'))
    if (fileAnswer) console.log('    · her answer: ' + fileAnswer[0].messages.filter((m) => m.who === 'kaby').map((m) => m.text).join(' / ').slice(0, 240))
  } else {
    const fileMsg = seen.find((s) => s.kind === 'file')
    check('the message names the file, the whole file', !!fileMsg && /on the file « report\.pdf »/.test(fileMsg.ask) && /the whole file/.test(fileMsg.ask), fileMsg && fileMsg.ask.slice(0, 300))
  }
  await sleep(1200)
  await shot('7-pdf-answer')
  await g.key('Escape', 'Escape', 27)

  console.log('\n── 6  « Modifier » on the page: a switch, no menu ──')
  await preview('index.html'); await barShown()
  await pressBar('preview-edit')
  const editing = await wait(() => fval(`(() => { const b = ${inShadow('#bar')}; return b && b.style.display === 'flex' ? true : null })()`), 10000)
  check('the editor’s Edit mode is on in the frame (its toolbar shows)', editing === true)
  check('« Modifier » is lit', (await val(`(() => { const b = [...document.querySelectorAll('[data-kb="preview-edit"]')].find((x) => x.getBoundingClientRect().width > 0); return b ? b.getAttribute('aria-pressed') : null })()`)) === 'true')
  await shot('8-editing')
  await pressBar('preview-edit')
  check('a second click turns it off', (await wait(() => fval(`(() => { const b = ${inShadow('#bar')}; return b && b.style.display !== 'flex' ? true : null })()`), 6000)) === true)

  console.log('\n── 7  « Partager »: who, the access, the link said first; « Exporter » ──')
  const before = (await val(`performance.getEntriesByType('resource').filter((r) => /kybernos-cloud|share-bytes/.test(r.name)).length`))
  await pressBar('preview-share')
  check('the Share panel shows the invite (soon), the owner and the access', (await wait(() => g.exists('[data-kb="preview-share-main"] [data-kb="share-invite"]'), 6000)) === true)
  await shot('9-share')
  await g.press('[data-kb="preview-share-main"] [data-act="access"]')
  await sleep(300)
  await shot('9b-share-access')
  await g.press('[data-act="acc-link"]')
  const what = await wait(() => g.text('[data-kb="preview-share-what"]'), 6000)
  check('the link access says Kybernos Cloud, a public link and 7 days', typeof what === 'string' && /Kybernos Cloud/.test(what) && /7/.test(what), what)
  check('opening Share sent nothing', (await val(`performance.getEntriesByType('resource').filter((r) => /kybernos-cloud|share-bytes/.test(r.name)).length`)) === before)
  await shot('9c-share-link')
  await g.press('[data-kb="preview-share-main"] [data-act="export"]')
  check('« Exporter » shows HTML, Markdown, PDF', (await wait(() => g.exists('[data-kb="preview-share-export"] [data-act="export-md"]'), 4000)) === true)
  await shot('9d-share-export')
  await g.key('Escape', 'Escape', 27)
  await pressBar('preview-more-btn')
  check('« ⋯ » holds the Creations actions', (await wait(() => g.exists('[data-kb="preview-more"] [data-act="duplicate"]'), 4000)) === true)
  await shot('10-more')
  await g.key('Escape', 'Escape', 27)

  console.log('\n── 8  the full view of Creations carries the same bar ──')
  await g.pressText('Creations')
  const card = `[...document.querySelectorAll('.kb6-card')].find((c) => (c.title || '').endsWith(${JSON.stringify('/' + REL)}))`
  const cardShown = await wait(() => val(`!!(${card})`), 20000)
  check('the page has its card in Creations', cardShown === true)
  if (cardShown === true) {
    await val(`(() => { const b = (${card}).querySelector('[data-kb="art-prev"]') || ${card}; b.click(); return true })()`)
    const inPop = await wait(() => val(`(() => { const p = document.querySelector('[data-kb="art-popup"]'); return p && p.querySelector('[data-kb="preview-bar"]') && p.querySelector('[data-kb="preview-page"]') ? true : null })()`), 15000)
    check('its full view shows the bar and the page drawn by the plugin', inPop === true)
    check('no second Edit or Share button in the view', (await val(`!document.querySelector('[data-kb="art-popup-share"]') && !document.querySelector('[data-kb="art-popup-edit"]')`)) === true)
    await sleep(1500)
    await shot('11-creations-view')
    await g.press('[data-kb="art-popup"] [data-kb="preview-comment"]')
    const railPop = await wait(() => val(`!!document.querySelector('[data-kb="art-popup"] [data-kb="preview-rail"]')`), 8000)
    check('« Commenter » there opens the comments beside the page, with the thread', railPop === true && (await wait(() => val(`document.querySelectorAll('[data-kb="art-popup"] [data-kb="maquettes-thread"]').length >= 1`), 8000)) === true)
    await sleep(1200)
    await shot('12-creations-comments')
    await g.key('Escape', 'Escape', 27)
    check('Esc turns the mode off first, the view stays', (await wait(() => val(`!!document.querySelector('[data-kb="art-popup"]') && !document.querySelector('[data-kb="art-popup"] [data-kb="preview-rail"]')`), 4000)) === true)
    await g.key('Escape', 'Escape', 27)
    check('a second Esc closes the view', (await wait(() => val(`!document.querySelector('[data-kb="art-popup"]')`), 4000)) === true)
  }

  console.log('\n── Kybernos Office’s tab ──')
  const office = officeSeen.filter((x) => x[1]).map((x) => x[0])
  console.log('    · the bar was drawn in Kybernos Office’s tab for: ' + (office.length ? office.join(', ') : 'none (its editors are not in this sandbox)'))
  if (REAL) throw new Error('done')
  console.log('\n── what the model received ──')
  const draw = seen.find((s) => s.kind === 'draw')
  check('the tool maquette_comment_reply is in the model’s list', !!draw && draw.tools.includes('maquette_comment_reply'))
  check('the brief names the file while its comment waits', seen.some((s) => s.kind === 'file' && /file [^\n]*report\.pdf/.test(s.context)))
} catch (e) {
  if (e && e.message === 'done') { /* a real run has no stub to read */ } else {
  check('the run finished without an exception', false, e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : String(e))
  await shot('x-exception')
  }
} finally {
  try { if (fconn) fconn.close() } catch (e) { /* gone */ }
  try { if (g) await g.close() } catch (e) { /* gone */ }
  writeFileSync(profile, original)
  writeFileSync(pkg, pkgOriginal)
  if (absDir !== '' && new RegExp('/maq-prev-' + STAMP + '$').test(absDir)) rmSync(absDir, { recursive: true, force: true })
  rmSync(STAGE, { recursive: true, force: true })
  console.log('\n── tear down: the sandbox profile is put back (' + (readFileSync(profile, 'utf8') === original && readFileSync(pkg, 'utf8') === pkgOriginal ? 'same bytes' : 'DIFFERENT') + ')')
  sandbox('stop.sh')
  server.close()
}
console.log('\n' + (failed === 0 ? 'all checks passed' : failed + ' check(s) failed') + ' · shots in ' + join(OUT, 'shots'))
process.exit(failed === 0 ? 0 : 1)
