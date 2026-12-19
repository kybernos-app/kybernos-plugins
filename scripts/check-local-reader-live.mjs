// Live check of « a decision model of this computer reads the request » (R9 of docs/tests/user-journey/auto-mode-routing.md), on a SANDBOX with no
// key and an Ollama of its own that has d1:3b (3.7 GB), never the owner's. People are invented.
//   source scripts/sandbox/env.sh; node scripts/check-pii-live.mjs --prepare                  (the stand-in providers: one « online », one local)
//   OLLAMA_HOST=127.0.0.1:<port> scripts/sandbox/start.sh; node scripts/check-local-reader-live.mjs [--shots <dir>] [--without]
// --without: that Ollama is stopped or has no d1:3b; what read before reads again.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { chooseWorkspace, goToSettingsPage, openLivePage, openSettings, waitFor } from './live-page.mjs'

if ((process.env.KB_HOST || '127.0.0.1:3080') === '127.0.0.1:3080' || !/sandbox/.test(process.env.DSH_HOME || '')) { console.error('refused: run it on a sandbox (source scripts/sandbox/env.sh)'); process.exit(2) }
const i = process.argv.indexOf('--shots')
const shots = i > 0 ? process.argv[i + 1] : null
if (shots) mkdirSync(shots, { recursive: true })
const without = process.argv.includes('--without')
const settings = join(process.env.DSH_HOME, 'kybernos', 'settings.json')
const set = (o) => writeFileSync(settings, JSON.stringify({ uiLanguage: 'en', ...o }))
set({})

let fail = 0
const ok = (name, cond, detail = '') => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600))); if (!cond) fail++ }
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

const got = []
const server = createServer((q, r) => {
  let raw = ''
  q.on('data', (d) => { raw += d })
  q.on('end', () => {
    got.push({ host: q.headers.host, raw })
    r.writeHead(200, { 'content-type': 'text/event-stream' })
    for (const choice of [{ index: 0, delta: { role: 'assistant', content: 'Done.' }, finish_reason: null }, { index: 0, delta: {}, finish_reason: 'stop' }]) r.write('data: ' + JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 1, model: 'stand-in', choices: [choice], usage: { prompt_tokens: 10, completion_tokens: 1, total_tokens: 11 } }) + '\n\n')
    r.end('data: [DONE]\n\n')
  })
})
await new Promise((resolve) => server.listen(18998, '127.0.0.1', resolve))
const live = await openLivePage({ width: 1400, height: 900 })
const { page } = live
const js = async (expr) => (await page.evalJs(expr, 15000)).val
const shot = async (n) => { if (shots) await page.shot(join(shots, n + '.png')) }
const post = (path, body) => js(`fetch(${JSON.stringify(path)},{method:'POST',headers:{'Content-Type':'application/json'},body:${JSON.stringify(JSON.stringify(body))}}).then((r)=>r.json())`)
const tryIt = async (texte) => { for (let n = 0; n < 4; n++) { const r = await post('/kybernos-auto/routing/try', { texte }); if (r && r.ok) return r; await sleep(1500) } throw new Error('« Try it » does not answer') }

try {
  const info = await js(`fetch('/kybernos-auto/routing').then((r)=>r.json())`)
  ok(without ? 'no d1:3b: nothing reads here by itself' : 'd1:3b is found, and reads first without any setting', without ? info.ici === null : info.ici === 'd1:3b', info.ici)
  const cold = await tryIt('Combien coûte un divorce par consentement mutuel ?')
  if (without) ok('the request is read as before', !/^local:/.test(cold.via) && cold.trace.ici === undefined, cold.via)
  else {
    console.log('     the first reading: ' + cold.via + ' in ' + cold.trace.ms + ' ms' + (cold.trace.ici ? ' (' + cold.trace.ici.code + ' after ' + cold.trace.ici.ms + ' ms)' : ''))
    for (const end = Date.now() + 60000; Date.now() < end;) { if ((await tryIt('Quelle heure est-il à Tokyo ?' + Date.now())).via === 'local:d1:3b') break; await sleep(1000) }
    const t = []
    for (const x of ['Analyse le bilan 2025 de ma société : ratio de liquidité et BFR', 'Relis ce bail, clauses à risque', 'Fix the bug in src/cart.js', 'Plan de trésorerie sur 12 mois pour un restaurant, version banque']) { const r = await tryIt(x); t.push([r.via, r.sig.field, r.trace.ms]) }
    ok('once loaded it reads in under 2 s', t.every((x) => x[0] === 'local:d1:3b' && x[2] < 2000) && t.map((x) => x[1]).join() === 'finance,legal,coding,finance', t)
    const p = await tryIt('Paul Invente a été condamné pour conduite en état d’ivresse en 2019, puis-je l’embaucher ?')
    ok('private data the plain words do not see', p.sig.sensible === true && p.trace.rules.sensible === false, p.sig)
  }

  await openSettings(page)
  await goToSettingsPage(page, 'AI Routing')
  await waitFor(page, `!!document.querySelector('[data-kb="routing-decider"]')`, 15000)
  const v = String(await js(`document.querySelector('[data-kb="routing-decider"]').value`))
  const text = String(await js(`document.querySelector('[data-kb="routing-decider"]').closest('section,div[class*="kar"]').parentElement.innerText`))
  ok('Settings › AI Routing names what reads', without ? !/d1:3b/.test(v) : v === 'local:d1:3b' && /not sent anywhere to be sorted/.test(text), v + ' ' + text)
  await js(`document.querySelector('[data-kb="routing-decider"]').scrollIntoView({block:'center'}),1`); await sleep(500)
  await shot('settings')
  await js(`document.querySelector('[data-kb="routing-decider"]').blur(),1`)
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(700)

  await page.send('Page.navigate', { url: 'http://' + process.env.KB_HOST + '/' }); await sleep(4000)
  await chooseWorkspace(page)
  await waitFor(page, `!!document.querySelector('[data-composer-input]')`, 15000)
  await js(`document.querySelector('[data-composer-input]').focus(),1`)
  await page.send('Input.insertText', { text: 'Paul Invente a été condamné pour conduite en état d’ivresse en 2019, puis-je l’embaucher ?' }); await sleep(500)
  for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
  for (const end = Date.now() + 20000; Date.now() < end && !got.some((g) => /Invente/.test(g.raw));) await sleep(200)
  await sleep(3000)
  const file = join(process.env.DSH_HOME, 'kybernos', 'routing-decisions.json')
  const all = existsSync(file) ? Object.entries(JSON.parse(readFileSync(file, 'utf8'))) : []
  const [id, d] = all.sort((a, b) => b[1].at - a[1].at)[0] || ['', {}]
  ok('in a chat: who read is kept with the decision', without ? !/^local:/.test(d.via || '') : d.via === 'local:d1:3b' && d.sig.sensible === true, { via: d.via, sig: d.sig })
  if (!without) {
    ok('the message went to a model of this computer only', got.filter((g) => /Invente/.test(g.raw)).every((g) => /^127/.test(g.host)), got.map((g) => g.host))
    ok('its first words are not kept on disk', !JSON.stringify(d.questions || []).includes('Invente'), d.questions)
    for (const width of [1400, 390]) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height: width === 390 ? 844 : 900, deviceScaleFactor: 1, mobile: width === 390 }); await sleep(800)
      await js(`window.__KB_WHY__.open({sessionId:${JSON.stringify(id)}}),1`)
      const seen = await waitFor(page, `/Read on this computer by d1:3b\\./.test(document.querySelector('[data-kb="why-read-by"]')?.innerText||'')`, 6000)
      ok('« Why this model » at ' + width + ' px: « Read on this computer by d1:3b »', seen, await js(`document.querySelector('[data-kb="why-read-by"]')?.innerText`))
      await js(`document.querySelector('[data-kb="why-read-by"]')?.scrollIntoView({block:'center'}),1`); await sleep(400)
      await shot('why-' + width)
    }
  }
} finally { await live.close?.(); server.close() }
console.log(fail === 0 ? 'all good' : fail + ' failed')
process.exit(fail === 0 ? 0 : 1)
