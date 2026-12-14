#!/usr/bin/env node
// Comments on Kaby's mockups, end to end on a real GUI with a scripted stub model (no paid call, nothing leaves the machine).
//
//   source scripts/sandbox/env.sh && node scripts/check-maquette-comments-live.mjs --out <evidence dir>
//
// What it plays, on the SANDBOX only (it refuses :3080 and any DSH home that is not a sandbox's):
//   1  Kaby (the stub) writes a small .html page with her write tool: a card « Open / Comment » shows under that turn.
//   2  « Comment » on the card links the folder to the chat and opens the Maquettes page in comment mode.
//   3  Two comments with real clicks in the sandboxed frame (the title, the button) and real typing in the bubble.
//   4  « Send 2 comments to Kaby »: one framed user message ([[kb-maq-comments …]]), drawn as a card in the chat.
//   5  Kaby edits the file and answers each comment with the tool maquette_comment_reply (one applied, one question).
//   6  v2 appears; « See the changes » highlights the changed elements in the frame.
//   7  A reply in the « question » thread; Kaby answers it with the fallback line [[kb-maq-reply …]] (not the tool).
//   8  What the model received: the tool in its list, the brief (an injected context) only while comments wait.
// Known limit, reported and not failed: the fallback line stays visible in Kaby's answer (no seam redraws an answer's text).
// It adds a stub model and a no-approval preset to the sandbox profile (a backup is put back) and restarts the sandbox. Screenshots go to <out>/shots.
// Exit code 0: every check passed, 1: a check failed, 3: it cannot start. Named check-* on purpose: CI must not run it.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openGui, sleep } from './lib-e2e-gui.mjs'
import { connect } from './cdp-lib.mjs'

const args = process.argv.slice(2)
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : null
if (OUT === null) { console.error('usage: --out <evidence dir>'); process.exit(3) }
mkdirSync(join(OUT, 'shots'), { recursive: true })
const here = dirname(fileURLToPath(import.meta.url))
let host = process.env.KB_HOST || '127.0.0.1:3080'
const home = process.env.DSH_HOME || ''
if (/:3080$/.test(host) || !home.includes('.kybernos-sandbox')) { console.error('○ inconclusive: needs a sandbox DSH (source scripts/sandbox/env.sh), not :3080.'); process.exit(3) }

let failed = 0
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log((ok ? '  ✓ ' : '  ✗ ') + name + (!ok && detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 700) : '')) }

// ── the pages Kaby writes ────────────────────────────────────────────────────────────────────────────────────────
const STAMP = Date.now().toString(36)
const REL = 'maq-live-' + STAMP + '/index.html'
const page = (title, cta) => '<!doctype html>\n<html lang="fr"><head><meta charset="utf-8"><title>Atelier</title>\n<style>body{font-family:system-ui,sans-serif;padding:48px;max-width:640px} button{background:#444;color:#fff;padding:12px 20px;border:0;border-radius:8px;font-size:16px}</style></head>\n<body>\n<h1>' + title + '</h1>\n<p>Une petite page pour tester les commentaires.</p>\n<button id="cta">' + cta + '</button>\n</body></html>\n'
const V1 = page('Bienvenue chez Atelier', 'Commencer')
const V2 = page('Bienvenue chez Atelier Lumière', 'Commencer')
const V3 = page('Bienvenue chez Atelier Lumière', 'Prendre rendez-vous')

// ── the stub model ───────────────────────────────────────────────────────────────────────────────────────────────
const seen = [] // { kind, tools, system }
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
    let lastUser = -1
    // DSH may add a user message of its own (« Injected context ») after the person's: the ask is the last user message that carries one of the markers.
    for (let i = msgs.length - 1; i >= 0; i -= 1) if (msgs[i].role === 'user' && /\[M1\]|\[\[kb-maq-comments/.test(textOf(msgs[i]))) { lastUser = i; break }
    const ask = lastUser >= 0 ? textOf(msgs[lastUser]) : ''
    const step = msgs.slice(lastUser + 1).filter((m) => m.role === 'assistant').length
    const system = msgs.filter((m) => m.role === 'system').map(textOf).join('\n')
    const context = msgs.filter((m) => m.role !== 'assistant' && m.role !== 'tool').map(textOf).join('\n')
    const marker = (ask.match(/\[\[kb-maq-comments ([^\]]*)\]\]/) || [])[1] || ''
    const folder = (marker.match(/folder="?([^"\s]+)"?/) || [])[1] || ''
    const ids = ((marker.match(/ids="?([^"\s]+)"?/) || [])[1] || '').split(',').filter(Boolean)
    const kind = /\[M1\]/.test(ask) ? 'draw' : ids.length >= 2 ? 'comments' : ids.length === 1 ? 'thread' : 'other'
    seen.push({ kind, step, tools: names, system, context, ask })
    if (writer === undefined && kind !== 'other') { say(res, 'No write tool in the list.'); return }
    if (kind === 'draw') {
      if (step === 0) { call(res, [{ name: writer.name, args: { file_path: REL, content: V1 } }]); return }
      say(res, 'Voici la maquette de la page d’accueil.'); return
    }
    if (kind === 'comments') {
      if (step === 0) { call(res, [{ name: writer.name, args: { file_path: REL, content: V2 } }]); return }
      if (step === 1) {
        call(res, [
          { name: 'maquette_comment_reply', args: { folderId: folder, commentId: ids[0], status: 'applied', text: 'J’ai ajouté « Lumière » au titre.' } },
          { name: 'maquette_comment_reply', args: { folderId: folder, commentId: ids[1], status: 'question', text: 'Quel texte veux-tu sur le bouton ?' } },
        ]); return
      }
      say(res, 'Titre changé ; une question sur le bouton.'); return
    }
    if (kind === 'thread') {
      if (step === 0) { call(res, [{ name: writer.name, args: { file_path: REL, content: V3 } }]); return }
      say(res, '[[kb-maq-reply folder="' + folder + '" id="' + ids[0] + '" status="applied"]] Le bouton dit maintenant « Prendre rendez-vous ».\nBouton changé.'); return
    }
    say(res, 'Stub answer.')
  })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const stubPort = server.address().port

// ── the sandbox profile: a stub provider, the stub as default model, no approval for writes ─────────────────────────
const profile = join(home, 'profiles', 'web', 'cordis.patch.yml')
const backup = profile + '.bak-maq-comments'
const anchor = '- id: llm-pi-ai\n  config:\n    providers:\n'
const original = existsSync(backup) ? readFileSync(backup, 'utf8') : (existsSync(profile) ? readFileSync(profile, 'utf8') : '')
if (original.indexOf(anchor) < 0) { console.error('○ inconclusive: the sandbox profile has no llm-pi-ai providers block'); process.exit(3) }
const sandbox = (script, extraEnv) => spawnSync('bash', [join(here, 'sandbox', script)], { env: Object.assign({}, process.env, { KB_SANDBOX_TTL: '3600' }, extraEnv || {}), encoding: 'utf8', timeout: 240000 })
const restart = (extraEnv) => { sandbox('stop.sh'); const r = sandbox('start.sh', extraEnv); if (r.status !== 0) console.log(r.stdout.slice(-800), r.stderr.slice(-800)); return r.status === 0 }
const provider = '      kbstub:\n        api: openai-completions\n        baseURL: http://127.0.0.1:' + stubPort + '/v1\n        apiKeyEnv: KB_STUB_KEY\n        models:\n          - id: kbstub/stub-1\n            name: Stub\n'
let patched = original.replace(anchor, anchor + provider)
patched = patched.replace(/(- id: agent-default-model\n {2}name: [^\n]*\n {2}config:\n {4}provider: )[^\n]*\n( {4}model: )[^\n]*\n/, '$1kbstub\n$2stub-1\n')
patched = patched.replace(/defaultPreset: read-only/, 'defaultPreset: danger-full-access')

let g = null
let fconn = null
let fid = ''
const shot = async (name) => { try { await g.shot(join(OUT, 'shots', name + '.png')) } catch (e) { /* no shot */ } }
const val = (js) => g.val(js)
const api = (path, body) => val(body === undefined
  ? `fetch(${JSON.stringify('/kybernos-maquettes' + path)}).then((r) => r.json()).then((j) => JSON.stringify(j))`
  : `fetch(${JSON.stringify('/kybernos-maquettes' + path)}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json()).then((j) => JSON.stringify(j))`).then((s) => { try { return JSON.parse(s) } catch (e) { return { raw: s } } })
// The mockup's frame is a sandboxed page Chrome keeps in a process of its own: driven through its own connection.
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
const wait = async (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v && !(v && v.err)) return v; if (Date.now() > end) return null; await sleep(300) } }
const threads = async (folder) => { const r = await api('/comments?folder=' + encodeURIComponent(folder)); return r && Array.isArray(r.threads) ? r.threads : [] }
const fileNow = () => { try { return readFileSync(absPath, 'utf8') } catch (e) { return '' } }
let absPath = ''

try {
  writeFileSync(backup, original)
  writeFileSync(profile, patched)
  console.log('\n── set up: the sandbox with a stub model ──')
  check('the sandbox restarts with the stub model', restart({ KB_STUB_KEY: 'stub' }) === true)
  // start.sh moves to the next free port when the one asked is busy (the development install sits on 3098): drive the port it settled on, never the one guessed.
  const portFile = join(process.env.KB_SANDBOX_STATE || dirname(dirname(home)), 'sandbox.port')
  const settled = existsSync(portFile) ? readFileSync(portFile, 'utf8').trim() : ''
  if (!/^\d+$/.test(settled) || settled === '3080') throw new Error('the sandbox port is unknown: ' + settled)
  host = '127.0.0.1:' + settled
  console.log('  (sandbox on ' + host + ')')
  g = await openGui(host, { width: 1500, height: 950 })
  await g.reload()
  try { await g.selectModel('Stub') } catch (e) { console.log('  (model picker: ' + e.message + ')') }

  // The chat's permission is what the composer shows (it may keep an earlier choice): Kaby's write needs « Full access », chosen here like a person would.
  for (let i = 0; i < 2; i += 1) {
    const mode = await val(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(Read Only|Full access|Workspace write|Lecture seule|Accès complet)/i.test((x.innerText || '').trim())); return b ? b.innerText.trim() : null })()`)
    if (mode === null || /Full access|Accès complet/i.test(mode)) break
    await g.pressText(mode)
    await sleep(500)
    if (!(await g.pressText('Full access'))) await g.pressText('Accès complet')
    await sleep(500)
  }
  check('the chat is in « Full access » (Kaby may write the page)', /Full access|Accès complet/i.test(String(await val(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(Read Only|Full access|Workspace write|Lecture seule|Accès complet)/i.test((x.innerText || '').trim())); return b ? b.innerText.trim() : null })()`))))

  console.log('\n── 1  Kaby draws a page: the card under her answer ──')
  await g.send('[M1] Dessine-moi une page d’accueil simple.')
  const card = await wait(() => val(`(() => { const c = document.querySelector('[data-kb="maquettes-chat-pages"] .kbmq-pc-row'); return c ? c.getAttribute('data-path') : null })()`), 60000)
  check('a « page drawn by Kaby » card shows under the turn that wrote it', typeof card === 'string' && card.endsWith(REL), card)
  absPath = typeof card === 'string' ? card : ''
  check('the file is on disk as Kaby wrote it', fileNow() === V1)
  const chatUrl = await val('location.href')
  await shot('1-chat-card')

  console.log('\n── 2  « Comment » links the folder and opens the page in comment mode ──')
  await g.press('[data-kb="maquettes-chat-pages"] [data-act="comment"]')
  const opened = await wait(() => val(`!!document.querySelector('[data-kb="maquettes-frame"]') && !!document.querySelector('[data-kb="maquettes-rail"]')`), 20000)
  check('the Maquettes page opens with the frame and the comments rail', opened === true)
  const folders = await api('/folders')
  const folder = (Array.isArray(folders.folders) ? folders.folders : []).find((f) => absPath.startsWith(f.dir + '/'))
  check('the folder is registered by that click', !!folder, folders)
  const fId = folder ? folder.id : ''
  check('the rail does not say « linked to no chat »', (await val(`!document.querySelector('[data-kb="maquettes-unlinked"]')`)) === true)
  const ready = await wait(() => fval(`!!${inShadow('#cpill')}`), 20000)
  check('the editor in the frame is ready', ready === true)
  const modeOn = await wait(() => fval(`(${inShadow('#cpill')} || {}).classList ? ${inShadow('#cpill')}.classList.contains('active') : false`), 8000)
  check('comment mode is on (opened from « Comment »)', modeOn === true)
  await shot('2-page-comment-mode')

  console.log('\n── 3  two comments with real clicks and typing ──')
  const comment = async (sel, text) => {
    if (!(await pressIn(`document.querySelector(${JSON.stringify(sel)})`))) return 'no element'
    const bub = await wait(() => fval(`(() => { const b = ${inShadow('#cbub')}; return b && !b.hidden && !!b.querySelector('#cb-t') })()`), 6000)
    if (bub !== true) return 'no bubble'
    await fval(`${inShadow('#cb-t')}.focus()`)
    const c = await frame()
    await c.send('Input.insertText', { text })
    await sleep(200)
    if (!(await pressIn(inShadow('#cb-ok')))) return 'no ok button'
    return wait(() => fval(`${inShadow('#cbub')}.hidden === true`), 8000)
  }
  check('comment 1 on the title', (await comment('h1', 'Ajoute « Lumière » au nom.')) === true)
  check('comment 2 on the button', (await comment('#cta', 'Le bouton devrait dire autre chose.')) === true)
  const drafts = await wait(async () => { const t = await threads(fId); return t.filter((x) => x.status === 'draft').length === 2 ? t : null }, 8000)
  check('two drafts are stored, anchored on h1 and on the button', drafts && /h1/.test(drafts[0].anchor.selector) && /#cta|button/.test(drafts[1].anchor.selector), drafts && drafts.map((t) => t.anchor))
  const pins = await wait(() => fval(`(() => { const p = ${inShadow('#cpins')}; return p && p.querySelectorAll('.cpin').length === 2 })()`), 6000)
  check('two pins are drawn on the page', pins === true)
  const sendLabel = await g.text('[data-kb="maquettes-drafts"] [data-act="send"]')
  check('the button reads « Send 2 comments to Kaby »', /2 (commentaires|comments)/.test(String(sendLabel)), sendLabel)
  await shot('3-two-drafts')

  console.log('\n── 4-5  send: Kaby edits the page and answers each thread with the tool ──')
  await g.press('[data-kb="maquettes-drafts"] [data-act="send"]')
  const answered = await wait(async () => { const t = await threads(fId); return t.length === 2 && t.every((x) => x.status !== 'draft' && x.status !== 'sent') ? t : null }, 60000)
  check('both threads got an answer', !!answered, await threads(fId))
  const t1 = answered ? answered.find((t) => /h1/.test(t.anchor.selector)) : null
  const t2 = answered ? answered.find((t) => t !== t1) : null
  check('the title thread is « applied » with Kaby’s sentence', t1 && t1.status === 'applied' && t1.messages.some((m) => m.who === 'kaby' && /Lumière/.test(m.text)), t1)
  check('the button thread is « question » with her question', t2 && t2.status === 'question' && t2.messages.some((m) => m.who === 'kaby' && /bouton/.test(m.text)), t2)
  check('the file changed on disk', fileNow() === V2)
  const railKaby = await wait(() => val(`[...document.querySelectorAll('[data-kb="maquettes-thread"] .kbmq-msg.kaby')].length >= 2`), 10000)
  check('the rail shows Kaby’s two answers', railKaby === true)
  const vs = await api('/versions/diff?folder=' + encodeURIComponent(fId) + '&n=2&page=index.html')
  check('v2 exists and its diff names the changed title (and not the button)', vs && vs.ok === true && t1 && Array.isArray(vs.changed) && vs.changed.includes(t1.anchor.kyId) && !vs.changed.includes(t2.anchor.kyId), vs)
  await shot('4-answers')

  console.log('\n── 6  the new version and its highlights ──')
  const fresh = await wait(() => val(`(() => { const b = document.querySelector('[data-kb="maquettes-new-version"]'); return b ? b.innerText : null })()`), 15000)
  check('a « New version » banner shows', typeof fresh === 'string' && /v\d/.test(fresh), fresh)
  const diffBtn = (await g.exists('[data-kb="maquettes-new-version"] [data-act="diff-latest"]')) ? '[data-kb="maquettes-new-version"] [data-act="diff-latest"]' : '[data-kb="maquettes-versions"] [data-act="diff"]'
  await g.press(diffBtn)
  const marks = await wait(() => fval(`(() => { const d = ${inShadow('#cdiff')}; const n = d ? d.querySelectorAll('.cdiff').length : 0; return n > 0 ? n : null })()`), 15000)
  check('« See the changes » highlights the changed elements in the frame', typeof marks === 'number' && marks >= 1, marks)
  const frameTitle = await fval(`document.querySelector('h1') && document.querySelector('h1').textContent`)
  check('the frame shows the new title', frameTitle === 'Bienvenue chez Atelier Lumière', frameTitle)
  await shot('5-diff-highlights')

  console.log('\n── 7  a reply in the « question » thread, answered by the fallback line ──')
  const sel = t2 ? `[data-kb="maquettes-thread"][data-id="${t2.id}"]` : '[data-kb="maquettes-thread"][data-status="question"]'
  await val(`(() => { const ta = document.querySelector(${JSON.stringify(sel + ' [data-kb="maquettes-reply"]')}); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(ta, 'Mets « Prendre rendez-vous ».'); ta.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
  await sleep(300)
  await val(`document.querySelector(${JSON.stringify(sel + ' [data-act="reply"]')}).scrollIntoView({ block: 'center' })`)
  await sleep(400)
  check('the reply box keeps a small height (not a tall empty box)', (await val(`Math.round(document.querySelector(${JSON.stringify(sel + ' [data-kb="maquettes-reply"]')}).getBoundingClientRect().height)`)) < 120)
  await g.press(sel + ' [data-act="reply"]')
  const after = await wait(async () => { const t = (await threads(fId)).find((x) => t2 && x.id === t2.id); return t && t.status === 'applied' ? t : null }, 60000)
  check('the thread got Kaby’s answer and is « applied » (fallback line)', !!after && after.messages.filter((m) => m.who === 'kaby').length === 2 && after.messages.some((m) => m.who === 'me' && /rendez-vous/.test(m.text)), after || (await threads(fId)))
  check('the file changed again', fileNow() === V3)
  await shot('6-thread-reply')

  console.log('\n── 8  the chat: the framed messages are cards ──')
  await g.page.send('Page.navigate', { url: chatUrl })
  await g.waitFor(`document.readyState === 'complete'`, 30000)
  const sent = await wait(() => val(`(() => { const c = [...document.querySelectorAll('[data-kb="maquettes-chat-sent"]')]; return c.length >= 2 ? c.map((x) => x.innerText.replace(/\\s+/g, ' ').slice(0, 120)) : null })()`), 30000)
  check('both framed messages are drawn as « comments sent » cards (2 then 1)', Array.isArray(sent) && /2 (commentaires|comments)/.test(sent[0]) && /1 (commentaire|comment)/.test(sent[1]), sent)
  check('the raw marker is not shown in the chat', (await val(`!document.body.innerText.includes('[[kb-maq-comments')`)) === true)
  // Known limit, reported and not failed: DSH 0.3.0-rc.1 has a seam to redraw a USER message (userText), none for an answer's text, so the fallback
  // line of a model without tool calling stays visible as written (rule 1: no engine patch). The tool, the normal way, leaves nothing in the chat.
  console.log('    (known limit: the fallback line is ' + ((await val(`document.body.innerText.includes('[[kb-maq-reply')`)) === true ? 'visible as written' : 'not visible') + ' in Kaby’s answer)')
  const cards = await wait(() => val(`(() => { const n = document.querySelectorAll('[data-kb="maquettes-chat-pages"]').length; return n >= 3 ? n : null })()`), 15000)
  check('a « pages Kaby wrote » card under each of the three turns that wrote the page', cards === 3, cards)
  await shot('7-chat-cards')

  console.log('\n── what the model received ──')
  const draw = seen.find((s) => s.kind === 'draw')
  const com = seen.find((s) => s.kind === 'comments')
  check('the tool maquette_comment_reply is in the model’s list', !!draw && draw.tools.includes('maquette_comment_reply'), draw && draw.tools)
  const BRIEF = /Mockup comments wait for your answer/
  check('no comment brief before any comment', !!draw && !BRIEF.test(draw.context))
  check('the brief reaches the model while comments wait', !!com && BRIEF.test(com.context), com && { inSystem: BRIEF.test(com.system) })
  console.log('    (brief found in ' + (com && BRIEF.test(com.system) ? 'the system prompt' : 'an injected context message') + ')')
  check('the framed message carries the marker and both comments', !!com && /\[\[kb-maq-comments folder=/.test(com.ask) && /Lumière/.test(com.ask) && /bouton/.test(com.ask))
} catch (e) {
  check('the run finished without an exception', false, e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : String(e))
  await shot('x-exception')
} finally {
  try { if (fconn) fconn.close() } catch (e) { /* gone */ }
  try { if (g) await g.close() } catch (e) { /* gone */ }
  writeFileSync(profile, original)
  // The page Kaby wrote sits in the chat's folder (the sandbox's workspace): take this run's folder out, and only it.
  if (absPath !== '' && new RegExp('/maq-live-' + STAMP + '/index\\.html$').test(absPath)) rmSync(dirname(absPath), { recursive: true, force: true })
  console.log('\n── tear down: the sandbox profile is put back (' + (readFileSync(profile, 'utf8') === original ? 'same bytes' : 'DIFFERENT') + ')')
  sandbox('stop.sh')
  server.close()
}
console.log('\n' + (failed === 0 ? 'all checks passed' : failed + ' check(s) failed') + ' · shots in ' + join(OUT, 'shots'))
process.exit(failed === 0 ? 0 : 1)
