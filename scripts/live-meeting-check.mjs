// The meeting assistant, live, on the DEVELOPMENT install (never the owner's :3080): open a chat, « Meeting assistant… » from the chat's
// « More actions » menu, start listening to the computer's sound, let the Mac speak a short meeting (macOS `say`), ask a private question,
// end the meeting and check the summary filed in Documents › Meetings. Screenshots of each step go to the folder given.
//
//   DSH_HOME=~/.kybernos-dev/home/.dsh KB_HOST=127.0.0.1:3098 node scripts/live-meeting-check.mjs <screenshot folder> [--mic | --bot]
//
// `--bot`: option B instead. A stand-in meeting is served on the loopback (a page that sends itself a recorded sentence over a real WebRTC
// connection, made silently with `say -o`), and « A bot joins the meeting » is given its link: nothing is played out loud (the bot's Chrome is muted).
// Without it the Mac speaks a short meeting with `say` at a low volume: it is heard on the Mac.
//
// It spends a little of the Groq key of that install (≈ $0.01) and one or two turns of its model. `--mic` also ticks the microphone
// (macOS then asks for it the first time, in the name of « Kybernos Listen »).
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openLivePage, waitFor, chooseWorkspace, clickText } from './live-page.mjs'

const out = process.argv[2]
if (!out) { console.error('usage: node scripts/live-meeting-check.mjs <screenshot folder> [--mic]'); process.exit(64) }
const host = process.env.KB_HOST || ''
if (host === '' || host.endsWith(':3080')) { console.error('refused: set KB_HOST to the development install (127.0.0.1:3098), never the app in use'); process.exit(64) }
const withMic = process.argv.includes('--mic')
const withBot = process.argv.includes('--bot')
let standIn = null
if (withBot) {
  const dir = mkdtempSync(join(tmpdir(), 'kb-standin-'))
  execFileSync('say', ['-v', 'Thomas', '-o', join(dir, 'a.aiff'), 'Bonjour à tous. Le budget du projet Delta est de quarante mille euros, et la date limite est le quinze janvier.'])
  execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', join(dir, 'a.aiff'), join(dir, 'a.wav')])
  const wav = readFileSync(join(dir, 'a.wav'))
  const page = '<!doctype html><title>stand-in meeting</title><body>Stand-in meeting<button aria-label="Leave call">Leave</button><script>(async () => { const ctx = new AudioContext({ sampleRate: 48000 }); const dest = ctx.createMediaStreamDestination(); const buf = await ctx.decodeAudioData(await (await fetch(\'/a.wav\')).arrayBuffer()); const src = ctx.createBufferSource(); src.buffer = buf; src.connect(dest); src.start(1); const a = new RTCPeerConnection(), b = new RTCPeerConnection(); a.onicecandidate = (e) => { if (e.candidate) b.addIceCandidate(e.candidate) }; b.onicecandidate = (e) => { if (e.candidate) a.addIceCandidate(e.candidate) }; b.ontrack = (e) => { const el = new Audio(); el.srcObject = e.streams[0]; el.play().catch(() => {}) }; dest.stream.getTracks().forEach((t) => a.addTrack(t, dest.stream)); const o = await a.createOffer(); await a.setLocalDescription(o); await b.setRemoteDescription(o); const an = await b.createAnswer(); await b.setLocalDescription(an); await a.setRemoteDescription(an) })()</script>'
  standIn = createServer((req, res) => { if (req.url === '/a.wav') { res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(wav) } else { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page) } })
  await new Promise((resolve) => standIn.listen(0, '127.0.0.1', resolve))
}
mkdirSync(out, { recursive: true })
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const results = []
const step = (label, okay, detail) => { results.push({ label, ok: okay === true, detail }); console.log((okay ? '  ✓ ' : '  ✗ ') + label + (detail ? ' — ' + detail : '')) }

const live = await openLivePage({ authority: host, width: 1400, height: 900 })
const { page } = live
const press = async (selector) => {
  const r = await page.evalJs(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`, 5000)
  if (!r.val) return false
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: r.val.x, y: r.val.y, button: 'left', clickCount: 1 })
  return true
}
const type = async (selector, text) => { if (!(await press(selector))) return false; await page.send('Input.insertText', { text }); return true }
const shot = async (name) => { await page.shot(join(out, name)) }
let volume = null
try {
  // a new chat (the page settles its language and sidebar first)
  await sleep(6000)
  await clickText(page, 'Nouveau chat') || await clickText(page, 'New chat')
  await sleep(1500)
  await chooseWorkspace(page)
  await sleep(800)
  await type('[contenteditable="true"], textarea', 'Bonjour, réponds juste OK.')
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  step('a chat is open', (await waitFor(page, `[...document.querySelectorAll('button[aria-label]')].some((b) => /^(Autres actions|More actions)$/.test(b.getAttribute('aria-label')))`, 30000)) !== null)
  await sleep(4000)
  // the chat's « More actions » menu (the header hides while the chat scrolls: a wheel up and the pointer at the top bring it back), then the row
  await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 400, deltaX: 0, deltaY: -800 })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 8 })
  await sleep(900)
  await press('button[aria-label="Autres actions"], button[aria-label="More actions"]')
  await sleep(600)
  await shot('01-menu.png')
  const row = await page.evalJs(`(() => { const e = [...document.querySelectorAll('button, [role="menuitem"]')].find((x) => /Assistant de réunion|Meeting assistant/.test(x.textContent || '') && x.getBoundingClientRect().width > 0); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`, 5000)
  step('« Meeting assistant… » is in the chat menu', row.val !== null && row.val !== undefined)
  if (row.val) for (const t of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type: t, x: row.val.x, y: row.val.y, button: 'left', clickCount: 1 })
  step('the meeting card opens on its set-up', (await waitFor(page, `document.querySelector('[data-kb="kybernos-meeting-panel"][data-phase="setup"]') !== null`, 8000)) !== null)
  await shot('02-setup.png')
  // a stale meeting from an earlier run: end or clear it first
  if (withBot) {
    await press('[data-act="meeting-source-bot"]')
    await sleep(300)
    await type('[data-act="meeting-url"]', 'http://127.0.0.1:' + standIn.address().port + '/room')
  }
  await type('[data-act="meeting-title"]', withBot ? 'Essai Delta' : 'Essai ACME')
  if (!withMic && !withBot) await press('[data-act="meeting-mic"]')
  await shot('02b-ready.png')
  await press('[data-act="meeting-start"]')
  const listening = await waitFor(page, `document.querySelector('[data-kb="kybernos-meeting-panel"][data-phase="listening"]') !== null`, 240000)
  step('the listener starts (built the first time, then opened)', listening !== null)
  await shot('03-listening.png')
  let heard = null
  if (withBot) {
    heard = await waitFor(page, `(() => { const t = document.querySelector('[data-kb="kybernos-meeting-transcript"]'); return t !== null && /Delta/i.test(t.innerText) && /(40|quarante)/.test(t.innerText) })()`, 90000)
  } else {
    try { volume = execFileSync('osascript', ['-e', 'output volume of (get volume settings)']).toString().trim(); execFileSync('osascript', ['-e', 'set volume output volume 8']) } catch (e) { volume = null }
    execFileSync('say', ['-v', 'Thomas', 'Bonjour à tous. Pour le contrat ACME, le prix est de douze mille euros par an, et la livraison est prévue en mars.'])
    await sleep(800)
    execFileSync('say', ['-v', 'Amelie', 'Très bien. Marc enverra le contrat vendredi, et Julie prépare la facture.'])
    heard = await waitFor(page, `(() => { const t = document.querySelector('[data-kb="kybernos-meeting-transcript"]'); return t !== null && /douze|12/.test(t.innerText) && /vendredi/i.test(t.innerText) })()`, 60000)
  }
  step('what the computer played is written down live, under « Meeting »', heard !== null)
  await shot('04-transcript.png')
  await type('[data-act="meeting-question"]', withBot ? 'Quel est le budget du projet Delta ?' : 'Quel est le prix du contrat ACME ?')
  await press('[data-act="meeting-ask"]')
  const answered = await waitFor(page, `(() => { const q = document.querySelector('[data-kb="kybernos-meeting-answers"] [data-state="answered"]'); return q !== null && ${withBot ? '/40|quarante/' : '/12|douze/'}.test(q.innerText) })()`, 180000)
  step('a private question gets its answer in the card, from the transcript', answered !== null)
  await shot('05-answer.png')
  await press('[data-act="meeting-stop"]')
  const done = await waitFor(page, `document.querySelector('[data-kb="kybernos-meeting-filed"]') !== null`, 240000)
  step('ending writes the summary and files it', done !== null)
  await shot('06-filed.png')
  const filed = (await page.evalJs(`(document.querySelector('[data-kb="kybernos-meeting-filed"]') || {}).innerText || ''`, 4000)).val || ''
  const rel = filed.replace(/^.*?Documents › /s, '').split(' › ').join('/').trim()
  const doc = join(process.env.DSH_HOME || '', 'kybernos/kyby/knowledge', rel)
  const text = existsSync(doc) ? readFileSync(doc, 'utf8') : ''
  step('the document is in Documents › Réunions, summary first, transcript under it', (withBot ? /^# Essai Delta/.test(text) && /40|quarante/.test(text) : /^# Essai ACME/.test(text) && /12|douze/.test(text)) && /## Transcription/.test(text), rel)
} finally {
  if (volume !== null) { try { execFileSync('osascript', ['-e', 'set volume output volume ' + volume]) } catch (e) { /* left as is */ } }
  await live.close()
  if (standIn !== null) standIn.close()
}
const red = results.filter((r) => !r.ok).length
console.log('\n' + (results.length - red) + '/' + results.length + ' steps passed')
process.exit(red === 0 ? 0 : 1)
