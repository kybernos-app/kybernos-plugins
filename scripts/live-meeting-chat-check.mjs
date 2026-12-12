// The meeting assistant asked FROM THE CHAT, live, on the DEVELOPMENT install (never the owner's :3080), with real messages to Kaby:
//   1. « Kaby, join the meeting <link> and tell me if Delta comes up »: the bot joins a stand-in meeting on the loopback (its Chrome is muted:
//      nothing is heard on the Mac), its steps and the live transcript show above the message box, the chat is told when « Delta » is said,
//      a question in the chat is answered from the transcript, « end the meeting » files the summary and the chat says where.
//   2. « Listen to what plays on my Mac »: the consent card shows above the message box; the test answers « No », so nothing is listened to
//      (no listener is started, no permission is asked, nothing is drawn on the screen).
// Screenshots of each step go to the folder given. It spends a few turns of the install's model and ≈ $0.01 of its Groq key.
//
//   DSH_HOME=~/.kybernos-dev/home/.dsh KB_HOST=127.0.0.1:3098 node scripts/live-meeting-chat-check.mjs <screenshot folder> [--model "Muse Ember 1.1"]
//
// --model: the chat's model, picked by its name in the composer's model menu (a free one when the install's plan window is used up: « Auto » may pick a paid one).
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openLivePage, waitFor, chooseWorkspace, clickText } from './live-page.mjs'

const out = process.argv[2]
if (!out) { console.error('usage: node scripts/live-meeting-chat-check.mjs <screenshot folder>'); process.exit(64) }
const host = process.env.KB_HOST || ''
if (host === '' || host.endsWith(':3080')) { console.error('refused: set KB_HOST to the development install (127.0.0.1:3098), never the app in use'); process.exit(64) }
mkdirSync(out, { recursive: true })

// the stand-in meeting: a page that sends itself a recorded sentence over a real WebRTC connection (made silently with `say -o`)
const dir = mkdtempSync(join(tmpdir(), 'kb-standin-'))
execFileSync('say', ['-v', 'Thomas', '-o', join(dir, 'a.aiff'), 'Bonjour à tous. Pour le projet Delta, le budget est de quarante mille euros, et la date limite est le quinze janvier.'])
execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', join(dir, 'a.aiff'), join(dir, 'a.wav')])
const wav = readFileSync(join(dir, 'a.wav'))
const room = '<!doctype html><title>stand-in meeting</title><body>Stand-in meeting<button aria-label="Leave call">Leave</button><script>(async () => { const ctx = new AudioContext({ sampleRate: 48000 }); const dest = ctx.createMediaStreamDestination(); const buf = await ctx.decodeAudioData(await (await fetch(\'/a.wav\')).arrayBuffer()); const src = ctx.createBufferSource(); src.buffer = buf; src.connect(dest); src.start(3); const a = new RTCPeerConnection(), b = new RTCPeerConnection(); a.onicecandidate = (e) => { if (e.candidate) b.addIceCandidate(e.candidate) }; b.onicecandidate = (e) => { if (e.candidate) a.addIceCandidate(e.candidate) }; b.ontrack = (e) => { const el = new Audio(); el.srcObject = e.streams[0]; el.play().catch(() => {}) }; dest.stream.getTracks().forEach((t) => a.addTrack(t, dest.stream)); const o = await a.createOffer(); await a.setLocalDescription(o); await b.setRemoteDescription(o); const an = await b.createAnswer(); await b.setLocalDescription(an); await a.setRemoteDescription(an) })()</script>'
const standIn = createServer((req, res) => { if (req.url === '/a.wav') { res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(wav) } else { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(room) } })
await new Promise((resolve) => standIn.listen(0, '127.0.0.1', resolve))
const link = 'http://127.0.0.1:' + standIn.address().port + '/room'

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
const send = async (text) => {
  await press('[contenteditable="true"], textarea')
  await page.send('Input.insertText', { text })
  await sleep(300)
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
}
const shot = async (name) => { await page.shot(join(out, name)) }
// the chat's own text, without the meeting strip above the message box
const CHAT = `(() => { const c = document.body.cloneNode(true); c.querySelectorAll('[data-kb="meeting-dock"], [data-kb="meeting-ask"]').forEach((e) => e.remove()); return c.innerText })()`
try {
  await sleep(6000)
  await clickText(page, 'Nouveau chat') || await clickText(page, 'New chat')
  await sleep(1500)
  await chooseWorkspace(page)
  await sleep(800)
  const mi = process.argv.indexOf('--model')
  if (mi > 0 && process.argv[mi + 1]) {
    await press('button[aria-label^="Select model"]')
    await sleep(1200)
    const name = process.argv[mi + 1]
    const item = await page.evalJs(`(() => { const e = [...document.querySelectorAll('[role=menuitem],[role=option],[role=menuitemradio]')].find((x) => (x.textContent || '').startsWith(${JSON.stringify(name)}) && x.getBoundingClientRect().width > 0); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`, 5000)
    if (item.val) for (const t of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type: t, x: item.val.x, y: item.val.y, button: 'left', clickCount: 1 })
    await sleep(800)
    const now = (await page.evalJs(`(document.querySelector('button[aria-label^="Select model"]') || {}).getAttribute?.('aria-label') || ''`, 4000)).val || ''
    step('the chat runs on ' + name, now.includes(name) && !/current Auto/.test(now), now)
  }

  // 1. join by link
  await send('Kaby, rejoins la réunion « Essai Delta » et dis-moi si on parle du projet Delta : ' + link)
  const dock = await waitFor(page, `document.querySelector('[data-kb="meeting-dock"]') !== null`, 120000)
  step('Kaby takes the link from the message and sends the bot: the meeting shows above the message box', dock !== null)
  await shot('01-joining.png')
  const heard = await waitFor(page, `(() => { const d = document.querySelector('[data-kb="meeting-dock"]'); return d !== null && /Delta/i.test(d.innerText) && /(40|quarante)/i.test(d.innerText) })()`, 120000)
  step('the bot is in, and what is said is written live above the message box', heard !== null)
  await shot('02-live.png')
  const told = await waitFor(page, `/\\[Réunion\\][^\\n]*Delta[^\\n]*vient d’être dit/.test(${CHAT})`, 90000)
  step('the chat is told when « Delta » is said', told !== null)
  await sleep(15000)
  await shot('03-alert.png')
  await send('Quelle est la date limite du projet Delta ?')
  const answered = await waitFor(page, `(() => { const t = ${CHAT}; const i = t.lastIndexOf('Quelle est la date limite'); return i >= 0 && /(15|quinze) janvier/i.test(t.slice(i + 30)) })()`, 120000)
  step('a question in the chat is answered from the transcript', answered !== null)
  await shot('04-answer.png')
  await send('Termine la réunion.')
  const filed = await waitFor(page, `(() => { const d = document.querySelector('[data-kb="meeting-dock"][data-phase="done"]'); return d !== null && /Documents ›/.test(d.innerText) })()`, 240000)
  step('« end the meeting » in the chat ends it: the summary is filed in Documents', filed !== null)
  const said = await waitFor(page, `/\\[Réunion\\][^\\n]*est terminée/.test(${CHAT})`, 60000)
  step('the chat is told the meeting is over and where the summary is', said !== null)
  await sleep(15000)
  await shot('05-filed.png')
  await press('[data-act="meeting-dock-close"]')
  await sleep(4000)

  // 2. listen on this Mac: the card, answered « No »
  await send('Écoute ce qui passe sur mon Mac, je regarde une vidéo.')
  const card = await waitFor(page, `document.querySelector('[data-kb="meeting-ask"]') !== null`, 120000)
  step('« listen on my Mac » shows the consent card above the message box', card !== null)
  await sleep(800)
  await shot('06-consent.png')
  const opts = (await page.evalJs(`[...document.querySelectorAll('[data-kb="meeting-ask"] .kbmeet-opt b')].map((b) => b.textContent).join(', ')`, 4000)).val || ''
  step('the card offers the applications that run, and the whole computer', /Tout l’ordinateur|The whole computer/.test(opts), opts)
  await press('[data-act="meeting-deny"]')
  const gone = await waitFor(page, `document.querySelector('[data-kb="meeting-ask"]') === null`, 15000)
  step('« No » closes the card; nothing is listened to', gone !== null && (await page.evalJs(`document.querySelector('[data-kb="meeting-dock"]') === null`, 4000)).val === true)
  await sleep(15000)
  await shot('07-refused.png')
} finally {
  await live.close()
  standIn.close()
}
const red = results.filter((r) => !r.ok).length
console.log('\n' + (results.length - red) + '/' + results.length + ' steps passed')
process.exit(red === 0 ? 0 : 1)
