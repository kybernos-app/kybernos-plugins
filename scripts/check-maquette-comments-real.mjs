#!/usr/bin/env node
// Comments on Kaby's mockups with a REAL model (Kybernos Cloud), on the sandbox: the twin of check-maquette-comments-live.mjs, whose stub
// model scripts every answer. Here Kaby decides: the checks look at what she did (the file, the threads, the versions), and the run says
// whether she answered with the tool maquette_comment_reply or with the fallback line.
//
//   source scripts/sandbox/env.sh && KYBERNOS_API_KEY=… node scripts/check-maquette-comments-real.mjs --out <dir> [--lang fr|en] [--model deepseek-v4.1-flash]
//
// It costs a few model calls (three turns of Kaby, each a handful of steps). It plays:
//   1  Kaby writes a small page with her write tool: the card under her answer.
//   2  « Comment » on the card: the Maquettes page in comment mode.
//   3  Two comments with real clicks: « add a word to the title », « remove this paragraph ».
//   4  Sent: Kaby edits the file and answers each thread; the removed paragraph's thread says what became of its element.
//   5  v2 and « See the changes ».
//   6  A reply in a thread, answered again.
//   7  « Go back to v1 » makes a new version holding v1's text.
// The sandbox profile gets the model as default and a no-approval preset (and the UI language); a backup is put back. Exit 0 / 1 / 3.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openGui, sleep } from './lib-e2e-gui.mjs'
import { connect } from './cdp-lib.mjs'

const args = process.argv.slice(2)
const argOf = (name, dflt) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : dflt }
const OUT = argOf('--out', null)
const LANG = argOf('--lang', 'en') === 'fr' ? 'fr' : 'en'
const MODEL = argOf('--model', 'deepseek-v4.1-flash')
const MODEL_NAME = argOf('--model-name', 'DeepSeek V4.1 Flash')
if (OUT === null) { console.error('usage: --out <evidence dir> [--lang fr|en]'); process.exit(3) }
mkdirSync(join(OUT, 'shots'), { recursive: true })
const here = dirname(fileURLToPath(import.meta.url))
const home = process.env.DSH_HOME || ''
if (!home.includes('.kybernos-sandbox')) { console.error('○ inconclusive: needs the sandbox (source scripts/sandbox/env.sh).'); process.exit(3) }
if (!process.env.KYBERNOS_API_KEY) { console.error('○ inconclusive: KYBERNOS_API_KEY is not set (the Kybernos Cloud model needs it).'); process.exit(3) }
let host = ''

let failed = 0
const notes = []
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log((ok ? '  ✓ ' : '  ✗ ') + name + (!ok && detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '')) }
const note = (s) => { notes.push(s); console.log('    · ' + s) }
const fr = LANG === 'fr'
const STAMP = Date.now().toString(36)
const REL = 'maq-real-' + STAMP + '/index.html'
const SAY = {
  draw: fr
    ? `Crée le fichier ${REL} avec ton outil d’écriture de fichier : une petite page HTML avec un titre <h1>Bienvenue chez Atelier</h1>, un paragraphe <p>Une petite page pour tester les commentaires.</p> et un bouton <button id="cta">Commencer</button>. Rien d’autre, aucun autre fichier, pas de CSS externe.`
    : `Create the file ${REL} with your file write tool: a small HTML page with a title <h1>Welcome to Atelier</h1>, a paragraph <p>A small page to test the comments.</p> and a button <button id="cta">Start</button>. Nothing else, no other file, no external CSS.`,
  c1: fr ? 'Ajoute le mot « Lumière » à la fin du titre.' : 'Add the word “Lumière” at the end of the title.',
  c2: fr ? 'Supprime ce paragraphe.' : 'Remove this paragraph.',
  reply: fr ? 'Merci. Mets aussi le bouton en bleu (#2563eb).' : 'Thanks. Also make the button blue (#2563eb).',
}

// ── the sandbox profile ──────────────────────────────────────────────────────────────────────────────────────────
const profile = join(home, 'profiles', 'web', 'cordis.patch.yml')
const backup = profile + '.bak-maq-real'
const original = existsSync(backup) ? readFileSync(backup, 'utf8') : readFileSync(profile, 'utf8')
let patched = original.replace(/(- id: agent-default-model\n {2}name: [^\n]*\n {2}config:\n {4}provider: )[^\n]*\n( {4}model: )[^\n]*\n/, '$1kybernos\n$2' + MODEL + '\n')
patched = patched.replace(/defaultPreset: read-only/, 'defaultPreset: danger-full-access')
patched = patched.replace(/(- id: locale\n {2}name: [^\n]*\n {2}config:\n {4}preference: )\S+/, '$1' + LANG)
if (patched.indexOf('provider: kybernos\n    model: ' + MODEL) < 0) { console.error('○ inconclusive: no agent-default-model block to set'); process.exit(3) }
// Auto Mode (kybernos-auto) routes a chat to a model of its own choosing until the person picks one; in the sandbox it picked a free model whose
// quota was used up. The run is about Kaby on the model named here: the Auto bundle is left out of the sandbox for the run, and put back.
const pkg = join(home, 'profiles', 'web', 'package.json')
const pkgBackup = pkg + '.bak-maq-real'
const pkgOriginal = existsSync(pkgBackup) ? readFileSync(pkgBackup, 'utf8') : readFileSync(pkg, 'utf8')
const pkgPatched = pkgOriginal.replace(/\n\s*"@local\/kybernos-auto",/, '')
const sandbox = (script, extraEnv) => spawnSync('bash', [join(here, 'sandbox', script)], { env: Object.assign({}, process.env, { KB_SANDBOX_TTL: '3600' }, extraEnv || {}), encoding: 'utf8', timeout: 240000 })

let g = null
let fconn = null
let fid = ''
let absPath = ''
const shot = async (name) => { try { await g.shot(join(OUT, 'shots', LANG + '-' + name + '.png')) } catch (e) { /* no shot */ } }
const val = (js) => g.val(js)
const api = (path, body) => val(body === undefined
  ? `fetch(${JSON.stringify('/kybernos-maquettes' + path)}).then((r) => r.json()).then((j) => JSON.stringify(j))`
  : `fetch(${JSON.stringify('/kybernos-maquettes' + path)}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json()).then((j) => JSON.stringify(j))`).then((s) => { try { return JSON.parse(s) } catch (e) { return { raw: s } } })
const frame = async () => {
  try {
    const base = 'http://' + new URL(g.page.info.webSocketDebuggerUrl.replace(/^ws/, 'http')).host
    const list = await (await fetch(base + '/json/list')).json()
    const t = list.find((x) => /\/kybernos-maquettes\/v\//.test(x.url) && x.type !== 'page' && x.type !== 'service_worker')
    if (!t) return null
    if (fconn === null || fid !== t.id) { try { if (fconn) fconn.close() } catch (e) { /* gone */ } fconn = await connect(t); fid = t.id }
    return fconn
  } catch (e) { return null }
}
const fval = async (js) => { const c = await frame(); if (c === null) return { err: 'no frame' }; const r = await c.evalJs(js, 9000); return r.err ? { err: r.err } : r.val }
const SHADOW = `(document.querySelector('div[data-ky-ui]') || {}).shadowRoot`
const inShadow = (sel) => `(${SHADOW} ? ${SHADOW}.querySelector(${JSON.stringify(sel)}) : null)`
const pointIn = async (inFrame) => {
  const box = await val(`(() => { const r = document.querySelector('[data-kb="maquettes-frame"]').getBoundingClientRect(); return { x: r.left, y: r.top } })()`)
  const c = await fval(`(() => { const e = ${inFrame}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 14) } })()`)
  return c && !c.err && box ? { x: box.x + c.x, y: box.y + c.y } : null
}
const mouse = async (p) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await g.page.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }) }
const pressIn = async (inFrame) => { const p = await pointIn(inFrame); if (p === null) return false; await g.page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y }); await sleep(250); await mouse(p); return true }
const wait = async (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v && !(v && v.err)) return v; if (Date.now() > end) return null; await sleep(500) } }
const threadsOf = async (folder) => { const r = await api('/comments?folder=' + encodeURIComponent(folder)); return r && Array.isArray(r.threads) ? r : { threads: [], versions: [] } }
const fileNow = () => { try { return readFileSync(absPath, 'utf8') } catch (e) { return '' } }
const chatText = () => val('document.body.innerText')
const busy = () => val(`!!document.querySelector('button[aria-label*="Stop" i], button[aria-label*="Arrêter" i]')`)
const KABY = Number(argOf("--wait-min", "8")) * 60 * 1000

try {
  writeFileSync(backup, original)
  writeFileSync(profile, patched)
  writeFileSync(pkgBackup, pkgOriginal)
  writeFileSync(pkg, pkgPatched)
  console.log('\n── set up: the sandbox, Kaby on Kybernos Cloud (' + MODEL + '), UI in ' + LANG + ' ──')
  sandbox('stop.sh')
  const started = sandbox('start.sh', { KYBERNOS_API_KEY: process.env.KYBERNOS_API_KEY })
  check('the sandbox starts', started.status === 0, (started.stdout || '').slice(-400))
  const portFile = join(process.env.KB_SANDBOX_STATE || '', 'sandbox.port')
  const settled = existsSync(portFile) ? readFileSync(portFile, 'utf8').trim() : ''
  if (!/^\d+$/.test(settled) || settled === '3080') throw new Error('the sandbox port is unknown: ' + settled)
  host = '127.0.0.1:' + settled
  g = await openGui(host, { width: 1500, height: 950 })
  await g.reload()
  check('the UI is in ' + LANG, (await val('document.documentElement.lang')).startsWith(LANG), await val('document.documentElement.lang'))
  // Picking the model in the composer turns Auto Mode off for this chat (kybernos-auto): otherwise Auto routes the turn to a model of its choice.
  try { await g.selectModel(MODEL_NAME) } catch (e) { note('model picker: ' + e.message.slice(0, 200)) }
  const mb = await g.modelButton()
  note('model shown in the composer: ' + (mb && (mb.current || mb.shown)))

  console.log('\n── 1  Kaby writes a page ──')
  await g.send(SAY.draw)
  const card = await wait(() => val(`(() => { const c = [...document.querySelectorAll('[data-kb="maquettes-chat-pages"] .kbmq-pc-row')].find((r) => (r.getAttribute('data-path') || '').includes(${JSON.stringify(REL)})); return c ? c.getAttribute('data-path') : null })()`), KABY)
  check('the card « Open / Comment » shows under her answer', typeof card === 'string', card)
  absPath = typeof card === 'string' ? card : ''
  if (absPath === '') { note('Kaby’s turn: ' + String(await val(`(() => { const a = [...document.querySelectorAll('[data-chat-flow-kind="assistant-step"], [data-chat-flow-kind="turn-process"]')]; return a.length ? a[a.length - 1].innerText.slice(0, 300) : '' })()`)).replace(/\s+/g, ' ')); await shot('1-card'); throw new Error('no page written: nothing else can be checked') }
  const v1 = fileNow()
  check('the page is on disk with a title, a paragraph and the button', /<h1[^>]*>/.test(v1) && /<p[^>]*>/.test(v1) && /id="cta"/.test(v1), v1.slice(0, 300))
  const chatUrl = await val('location.href')
  await shot('1-card')

  console.log('\n── 2-3  comment mode, two comments ──')
  await g.press('[data-kb="maquettes-chat-pages"] [data-act="comment"]')
  check('the Maquettes page opens with its rail', (await wait(() => val(`!!document.querySelector('[data-kb="maquettes-frame"]') && !!document.querySelector('[data-kb="maquettes-rail"]')`), 20000)) === true)
  const folders = await api('/folders')
  const folder = (Array.isArray(folders.folders) ? folders.folders : []).find((f) => absPath.startsWith(f.dir + '/'))
  const fId = folder ? folder.id : ''
  check('the folder is registered and linked', !!folder && (await val(`!document.querySelector('[data-kb="maquettes-unlinked"]')`)) === true)
  check('the editor is ready in comment mode', (await wait(() => fval(`!!${inShadow('#cpill')} && ${inShadow('#cpill')}.classList.contains('active')`), 20000)) === true)
  const pill = await fval(`${inShadow('#cpill')}.innerText.trim()`)
  check('the editor speaks ' + LANG + ' (« ' + pill + ' »)', fr ? /Terminer/.test(pill) : /Done/.test(pill), pill)
  const comment = async (sel, text) => {
    if (!(await pressIn(`document.querySelector(${JSON.stringify(sel)})`))) return 'no element ' + sel
    if ((await wait(() => fval(`(() => { const b = ${inShadow('#cbub')}; return b && !b.hidden && !!b.querySelector('#cb-t') })()`), 6000)) !== true) return 'no bubble'
    await fval(`${inShadow('#cb-t')}.focus()`)
    await (await frame()).send('Input.insertText', { text })
    await sleep(200)
    if (!(await pressIn(inShadow('#cb-ok')))) return 'no ok button'
    return wait(() => fval(`${inShadow('#cbub')}.hidden === true`), 8000)
  }
  check('comment 1 on the title', (await comment('h1', SAY.c1)) === true)
  check('comment 2 on the paragraph', (await comment('p', SAY.c2)) === true)
  const sendLabel = await g.text('[data-kb="maquettes-drafts"] [data-act="send"]')
  check('the send button reads ' + (fr ? '« Envoyer 2 commentaires à Kaby »' : '« Send 2 comments to Kaby »'), fr ? /Envoyer 2 commentaires/.test(sendLabel) : /Send 2 comments/.test(sendLabel), sendLabel)
  await shot('2-drafts')

  console.log('\n── 4  sent: Kaby edits and answers ──')
  await g.press('[data-kb="maquettes-drafts"] [data-act="send"]')
  const t0 = Date.now()
  const answered = await wait(async () => { const t = (await threadsOf(fId)).threads; return t.length === 2 && t.every((x) => x.status !== 'draft' && x.status !== 'sent') ? t : null }, KABY)
  note('both answers came in ' + Math.round((Date.now() - t0) / 1000) + ' s')
  check('Kaby answered both threads', !!answered, (await threadsOf(fId)).threads.map((t) => [t.id, t.status]))
  const th = answered || (await threadsOf(fId)).threads
  const tTitle = th.find((t) => /h1/.test(t.anchor.selector))
  const tPara = th.find((t) => /> p/.test(t.anchor.selector))
  for (const t of th) note('thread ' + t.id + ' → ' + t.status + (t.anchor && t.anchor.gone ? ' (element gone)' : '') + ' · Kaby: « ' + ((t.messages.filter((m) => m.who === 'kaby').pop() || {}).text || '') + ' »')
  // Versions are taken when Kaby's turn ENDS (turn/end), which can come well after her answers: wait for v2 before reading what it changed.
  const hasV2 = await wait(async () => (await threadsOf(fId)).versions.some((v) => v.n === 2), KABY)
  check('v2 is taken when Kaby’s turn ends', !!hasV2)
  const th2 = (await threadsOf(fId)).threads
  const tParaNow = th2.find((t) => tPara && t.id === tPara.id) || tPara
  const v2 = fileNow()
  check('the title now ends with « Lumière »', /Lumi[eè]re\s*<\/h1>/.test(v2), (v2.match(/<h1[^>]*>[^<]*<\/h1>/) || [])[0])
  check('the paragraph is gone', !/<p[\s>]/.test(v2))
  check('the title thread is « applied »', tTitle && tTitle.status === 'applied', tTitle && tTitle.status)
  check('the paragraph thread says applied with its element gone (or lost)', tParaNow && ((tParaNow.status === 'applied' && tParaNow.anchor.gone === true) || tParaNow.status === 'lost'), tParaNow && { status: tParaNow.status, anchor: tParaNow.anchor })
  // Settled after the turn's end (versions are taken at turn/end): the chat text then holds the whole answer.
  await wait(async () => !(await busy()), 60000)
  await sleep(1500)
  const usedFallback = /\[\[kb-maq-reply/.test(await chatText().catch(() => '')) || (await (async () => { await g.page.send('Page.navigate', { url: chatUrl }); await sleep(6000); const t = await chatText(); return /\[\[kb-maq-reply/.test(t) })())
  note('Kaby answered with ' + (usedFallback ? 'the FALLBACK line' : 'the tool maquette_comment_reply'))
  check('Kaby used the tool (not the fallback line)', !usedFallback)
  const sent = await wait(() => val(`document.querySelectorAll('[data-kb="maquettes-chat-sent"]').length`), 15000)
  check('the comments message is a card in the chat', sent >= 1, sent)
  await shot('3-chat-after-answers')

  console.log('\n── 5  v2 and its changes ──')
  await g.press('[data-kb="maquettes-chat-sent"] [data-act="open-mockup"]')
  await wait(() => val(`!!document.querySelector('[data-kb="maquettes-rail"]')`), 20000)
  const st = await threadsOf(fId)
  const vs = Array.isArray(st.versions) ? st.versions : []
  note('versions: ' + vs.map((v) => 'v' + v.n + ' ' + v.by).join(', '))
  check('v2 by Kaby exists', vs.some((v) => v.n === 2 && v.by === 'kaby'), vs)
  await sleep(1500)
  await g.press('[data-kb="maquettes-versions"] [data-act="diff"]')
  const marks = await wait(() => fval(`(() => { const d = ${inShadow('#cdiff')}; const n = d ? d.querySelectorAll('.cdiff').length : 0; return n > 0 ? n : null })()`), 15000)
  check('« See the changes » highlights what Kaby changed', typeof marks === 'number' && marks >= 1, marks)
  const noteText = await g.text('[data-kb="maquettes-note"]')
  note('the note says: ' + noteText)
  await shot('4-diff')

  console.log('\n── 6  a reply in the title thread ──')
  const sel = `[data-kb="maquettes-thread"][data-id="${tTitle ? tTitle.id : 'c1'}"]`
  await val(`(() => { const ta = document.querySelector(${JSON.stringify(sel + ' [data-kb="maquettes-reply"]')}); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(ta, ${JSON.stringify(SAY.reply)}); ta.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
  await sleep(300)
  await val(`document.querySelector(${JSON.stringify(sel + ' [data-act="reply"]')}).scrollIntoView({ block: 'center' })`)
  await sleep(400)
  await g.press(sel + ' [data-act="reply"]')
  const after = await wait(async () => { const t = (await threadsOf(fId)).threads.find((x) => tTitle && x.id === tTitle.id); return t && t.status !== 'sent' && t.messages.filter((m) => m.who === 'kaby').length >= 2 ? t : null }, KABY)
  check('Kaby answered in the thread', !!after, (await threadsOf(fId)).threads.find((x) => tTitle && x.id === tTitle.id))
  if (after) note('thread ' + after.id + ' → ' + after.status + ' · Kaby: « ' + after.messages.filter((m) => m.who === 'kaby').pop().text + ' »')
  const v3 = fileNow()
  check('the button is blue in the file', /2563eb/i.test(v3))
  await wait(async () => (await threadsOf(fId)).versions.length >= 3, 30000)
  await shot('5-thread-reply')

  console.log('\n── 7  go back to v1 ──')
  const before = (await threadsOf(fId)).versions.length
  await g.press('[data-kb="maquettes-new-version"] [data-act="show-latest"]').catch(() => {})
  await sleep(1000)
  await val(`(() => { const s = document.querySelector('[data-kb="maquettes-version"]'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, '1'); s.dispatchEvent(new Event('change', { bubbles: true })); return true })()`)
  const ro = await wait(() => val(`!!document.querySelector('[data-kb="maquettes-readonly"]')`), 10000)
  check('v1 opens read-only', ro === true)
  const roTitle = await wait(async () => { const t = await fval(`document.querySelector('h1') && document.querySelector('h1').textContent`); return typeof t === 'string' && !/Lumi/.test(t) ? t : null }, 10000)
  check('the frame shows v1’s title', typeof roTitle === 'string', roTitle)
  await shot('6-v1-readonly')
  await g.press('[data-kb="maquettes-readonly"] [data-act="restore"]')
  const back = await wait(async () => { const s = await threadsOf(fId); return s.versions.length > before ? s.versions[s.versions.length - 1] : null }, 15000)
  check('« Go back » makes a new version marked as a return to v1', back && back.by === 'restore', back)
  check('the file holds v1’s text again', fileNow() === v1)
  await shot('7-restored')
} catch (e) {
  check('the run finished without an exception', false, e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : String(e))
  await shot('x-exception')
} finally {
  try { if (fconn) fconn.close() } catch (e) { /* gone */ }
  try { if (g) await g.close() } catch (e) { /* gone */ }
  writeFileSync(profile, original)
  writeFileSync(pkg, pkgOriginal)
  if (absPath !== '' && new RegExp('/maq-real-' + STAMP + '/index\\.html$').test(absPath)) rmSync(dirname(absPath), { recursive: true, force: true })
  console.log('\n── tear down: profile put back (' + (readFileSync(profile, 'utf8') === original && readFileSync(pkg, 'utf8') === pkgOriginal ? 'same bytes' : 'DIFFERENT') + ')')
  sandbox('stop.sh')
}
console.log('\n' + (failed === 0 ? 'all checks passed' : failed + ' check(s) failed') + ' · ' + notes.length + ' notes · shots in ' + join(OUT, 'shots'))
process.exit(failed === 0 ? 0 : 1)
