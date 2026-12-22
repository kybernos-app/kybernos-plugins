// Live check of kybernos-pii on a SANDBOX with no key (never the owner's :3080): a stand-in « cloud » provider records what it receives, and the
// chat is read on the screen. People and addresses are invented. R4f to R4o of docs/tests/user-journey/auto-mode-routing.md.
//   scripts/sandbox/setup.sh; source scripts/sandbox/env.sh; node scripts/check-pii-live.mjs --prepare      (writes the stand-in in the sandbox's profile)
//   scripts/sandbox/start.sh; node scripts/check-pii-live.mjs [--rules] [--shots <dir>]
// With a model for names in the sandbox (Settings › Personal data › Install): names too. --rules: the sandbox has none; the rules and the contacts work alone.
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readText } from '../packages/kybernos-modeles-locaux/read-text.mjs'
import { chooseWorkspace, goToSettingsPage, openLivePage, openSettings, waitFor } from './live-page.mjs'

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null }
if ((process.env.KB_HOST || '127.0.0.1:3080') === '127.0.0.1:3080' || !/sandbox/.test(process.env.DSH_HOME || '')) { console.error('refused: run it on a sandbox (source scripts/sandbox/env.sh)'); process.exit(2) }
// --contact: somebody already in the sandbox's business base (once there is one, the CRM's old file written by --prepare is not read any more).
const CONTACT = arg('--contact') ?? 'Basile Quenneville'
const PORT = 18998
const patch = join(process.env.DSH_HOME, 'profiles', 'web', 'cordis.patch.yml')
if (process.argv.includes('--prepare')) {
  // A name that resolves to this computer but reads as a web address: the app takes it for an online provider.
  const route = (id, host) => `      ${id}:\n        api: openai-completions\n        baseURL: http://${host}:${PORT}/v1\n        apiKeyEnv: PII_STAND_IN_KEY\n        models:\n          - id: stand-in\n            name: Stand-in ${id}\n            contextWindow: 200000\n            maxTokens: 8000\n            input:\n              - text\n              - image\n`
  let s = readFileSync(patch, 'utf8')
  if (!s.includes('pii-cloud:')) s = s.replace(/(- id: llm-pi-ai\n  config:\n    providers:\n)/, (m) => m + route('pii-cloud', 'cloud.localtest.me') + route('pii-here', '127.0.0.1'))
  if (!s.includes('pii-cloud:')) { console.error('no « llm-pi-ai » row in the sandbox profile'); process.exit(2) }
  s += '\n- id: agent-default-model\n  config:\n    provider: pii-cloud\n    model: stand-in\n'
  writeFileSync(patch, s)
  const env = join(process.env.DSH_HOME, '.env')
  const held = existsSync(env) ? readFileSync(env, 'utf8') : ''
  if (!held.includes('PII_STAND_IN_KEY')) writeFileSync(env, held + '\nPII_STAND_IN_KEY=stand-in\n')
  mkdirSync(join(process.env.DSH_HOME, 'kybernos'), { recursive: true })
  writeFileSync(join(process.env.DSH_HOME, 'kybernos', 'settings.json'), JSON.stringify({ uiLanguage: 'en', routingAuto: false, routingDecider: 'rules' }))
  writeFileSync(join(process.env.DSH_HOME, 'kybernos', 'crm-data.json'), JSON.stringify({ version: 1, companies: [], contacts: [{ id: 'ct_live', name: 'Basile Quenneville' }], activities: [] }))
  console.log('prepared: start the sandbox now'); process.exit(0)
}

let fail = 0
const ok = (name, cond, detail = '') => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : ' — ' + String(detail).slice(0, 600))); if (!cond) fail++ }
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const rules = process.argv.includes('--rules')
const shots = arg('--shots')
if (shots) mkdirSync(shots, { recursive: true })

// ── the stand-in: it repeats the tags it was given, cut in pieces of three letters, and writes a file with them when the message says FILE
const got = []
const out = join(tmpdir(), 'kb-pii-live-' + process.pid + '.txt')
const server = createServer((q, r) => {
  let raw = ''
  q.on('data', (d) => { raw += d })
  q.on('end', () => {
    let m = {}
    try { m = JSON.parse(raw) } catch (e) { /* counted as empty */ }
    if (process.env.PII_LOG) appendFileSync(process.env.PII_LOG, raw + '\n')
    got.push({ raw, tools: (m.tools || []).length })
    r.writeHead(200, { 'content-type': 'text/event-stream' })
    const say = (o) => r.write('data: ' + JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 1, model: 'stand-in', ...o }) + '\n\n')
    const msgs = m.messages || []
    const said = msgs.filter((x) => x.role === 'user').map((x) => JSON.stringify(x.content)).join(' ')
    const tags = [...new Set(said.match(/\[[A-Z]+_\d+[a-z]?\]/g) || [])].join(' and ')
    const write = (m.tools || []).find((t) => /^write/i.test(t.function.name))
    const since = msgs.slice(msgs.findLastIndex((x) => x.role === 'assistant') + 1)
    const usage = { prompt_tokens: 1000, completion_tokens: 5, total_tokens: 1005 }
    if (write && since.some((x) => x.role === 'user' && /FILE/.test(JSON.stringify(x.content)))) {
      const props = Object.keys(write.function.parameters.properties)
      const a = JSON.stringify({ [props.find((p) => /path/i.test(p)) || props[0]]: out, [props.find((p) => /content|text/i.test(p)) || props[1]]: 'For ' + tags })
      say({ choices: [{ index: 0, delta: { role: 'assistant', tool_calls: [{ index: 0, id: 'call_' + Date.now(), type: 'function', function: { name: write.function.name, arguments: '' } }] }, finish_reason: null }] })
      for (let i = 0; i < a.length; i += 3) say({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: a.slice(i, i + 3) } }] }, finish_reason: null }] })
      say({ choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }], usage })
    } else {
      const t = 'Noted for ' + (tags || 'nobody') + '. End.'
      for (let i = 0; i < t.length; i += 3) say({ choices: [{ index: 0, delta: { role: 'assistant', content: t.slice(i, i + 3) }, finish_reason: null }] })
      say({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage })
    }
    r.end('data: [DONE]\n\n')
  })
})
await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve))
const live = await openLivePage({ width: 1400, height: 900 })
const { page } = live
const js = async (expr) => (await page.evalJs(expr, 15000)).val
const shot = async (n) => { if (shots) await page.shot(join(shots, n + '.png')) }
const box = `document.querySelector('[data-composer-input]')`
const send = async (text) => {
  await js(`${box}.focus(),1`); await page.send('Input.insertText', { text }); await sleep(500)
  for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
}
const flow = () => js(`(document.querySelector('[data-chat-flow]')||document.querySelector('main')||document.body).innerText`)
const turn = async (text, wait = 15000) => { const n = got.length; await send(text); for (const end = Date.now() + wait; Date.now() < end && got.length === n;) await sleep(200); await sleep(3000); return got.slice(n) }
// ── pictures: drawn here, on a canvas, and pasted in the composer. Read on a Mac (Windows reads too, but says neither « doubtful » nor « unreadable »).
const paste = async (how) => {
  await js(`(async()=>{const c=document.createElement('canvas');c.width=900;c.height=620;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,900,620);if(${how === 'blur'}){g.filter='blur(7px)';g.translate(40,0);g.rotate(0.06)}
    g.fillStyle='#111';['FICHE DE RENDEZ-VOUS','Client : Élodie Marchand','14 rue des Lilas, 69003 Lyon','06 12 34 56 78','elodie@example.com','Jeudi 10 h : devis pour la cuisine'].forEach((l,i)=>{g.font=(i?'22px':'bold 28px')+' Helvetica';g.fillText(l,40,80+i*56)})
    if(${how === 'signed'}){g.font='16px Helvetica';g.fillText('Signature du client :',40,450);g.strokeStyle='#24438a';g.lineWidth=3;g.beginPath();g.moveTo(50,520);g.bezierCurveTo(64,474,82,546,104,510);g.bezierCurveTo(120,480,126,534,150,502);g.bezierCurveTo(166,474,178,524,200,492);g.bezierCurveTo(216,466,230,512,260,486);g.bezierCurveTo(280,464,294,500,314,474);g.stroke()}
    const b=await new Promise((r)=>c.toBlob(r,'image/png'));const d=new DataTransfer();d.items.add(new File([b],'sheet.png',{type:'image/png'}));const e=${box};e.focus();e.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}));return 1})()`)
  return waitFor(page, `!!document.querySelector('[data-composer-card] button > img[src^="blob:"]')`, 8000)
}
const PRIVATE = /Marchand|Lilas|06 12|elodie@/i
/** What the provider's copy of the picture still says. */
const readGot = async (calls) => { for (const c of calls.slice().reverse()) { const m = /data:image\/[a-z]+;base64,([A-Za-z0-9+/=]+)/.exec(c.raw); if (m) return (await readText(Buffer.from(m[1], 'base64'))).lines.map((l) => l.text).join(' | ') } return null }
const boxesIn = (sel) => js(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
const pictures = async () => {
  if (process.platform !== 'darwin') { console.log('note: the pictures are checked on a Mac only'); return }
  const COMPOSER = '[data-composer-card] [data-kb="picture-box"]'
  ok('a picture is pasted in the composer', await paste('clean'))
  ok('its boxes are on the thumbnail: name, address, phone, e-mail', await waitFor(page, `document.querySelectorAll('${COMPOSER}').length===${rules ? 3 : 4}`, 70000), await boxesIn(COMPOSER) + ' boxes')
  ok('everything was read: not a word is said', (await js(`!document.querySelector('[data-kb="picture-say"],[data-kb="picture-ring"]')`)) === true)
  await shot('4-picture')
  const clean = await turn('Prepare the quote for this appointment')
  const left = await readGot(clean)
  ok('the copy that left: the private lines are black, the rest is readable', left !== null && /RENDEZ-VOUS/.test(left) && /cuisine/.test(left) && !PRIVATE.test(rules ? left.replace(/Marchand/, '') : left), left)
  ok('its note tells the model what the boxes are', clean.some((c) => c.raw.includes('black boxes in the attached pictures')))
  const last = `[...document.querySelectorAll('[data-chat-flow-kind="user"]')].at(-1)`
  ok('in the chat: the same boxes on the picture, and their number', await waitFor(page, `${last}.querySelectorAll('[data-kb="picture-box"]').length===${rules ? 3 : 4}&&/^${rules ? 3 : 4} details hidden/.test(${last}.querySelector('[data-kb="masked-count"]')?.innerText||'')`, 15000), await js(`${last}.innerText`))
  await shot('4b-sent')
  await js(`${last}.querySelector('button > img').closest('button').click(),1`); await sleep(700)
  ok('opened large: the boxes follow, nothing to press', (await boxesIn('body > [role="dialog"] i[data-kb="picture-box"]')) === (rules ? 3 : 4) && /as it left/.test(String(await js(`document.querySelector('[data-kb="picture-caption"]')?.innerText`))))
  await shot('4c-sent-large')
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(400)
  await js(`${last}.querySelector('[data-kb="masked-count"]').click(),1`); await waitFor(page, `!!document.querySelector('[data-kb="why-masked"]')`, 8000); await sleep(600)
  const listed = String(await js(`document.querySelector('[data-kb="why-masked"]')?.innerText`))
  ok('the pane lists what is under the boxes', /06 12 34 56 78/.test(listed) && /black box/.test(listed) && /got the picture with these boxes/.test(listed), listed)
  await shot('4d-pane'); await js(`document.querySelector('[data-kb="why-close"]')?.click(),1`); await sleep(500)

  // A doubtful zone: hidden, said, and taken off by hand.
  await paste('signed')
  await waitFor(page, `!!document.querySelector('[data-kb="picture-say"]')`, 30000)
  ok('a signature: hidden to be safe, and said', /^1 doubtful zone, hidden to be safe\. Show$/.test(String(await js(`document.querySelector('[data-kb="picture-say"]')?.innerText`)).trim()) && (await boxesIn('[data-kb="picture-ring"]')) === 1, await js(`document.querySelector('[data-kb="picture-say"]')?.innerText`))
  await shot('5-doubt')
  await js(`document.querySelector('[data-kb="picture-see"]').click(),1`); await sleep(700)
  const large = await boxesIn('body > [role="dialog"] button[data-kb="picture-box"]')
  ok('« Show » opens the picture with its boxes as buttons', large === (rules ? 4 : 5), large)
  await shot('5b-doubt-large')
  await js(`document.querySelector('body > [role="dialog"] button[data-sure="false"]').click(),1`); await sleep(600)
  ok('one press takes the box off', (await js(`document.querySelector('body > [role="dialog"] button[data-sure="false"]').dataset.open`)) === 'true')
  for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  ok('the keyboard reaches the boxes', (await js(`document.activeElement.tagName==='BUTTON'&&!!document.activeElement.closest('[role="dialog"]')`)) === true)
  await shot('5c-off')
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(500)
  ok('back in the composer, nothing is doubtful any more', (await js(`!document.querySelector('[data-kb="picture-say"],[data-kb="picture-ring"]')`)) === true)
  const signed = await turn('And this signed one')
  ok('the message says what left hidden, without the box that was taken off', await waitFor(page, `/^${rules ? 3 : 4} details hidden/.test(${last}.querySelector('[data-kb="masked-count"]')?.innerText||'')`, 15000) && !PRIVATE.test(rules ? '' : await readGot(signed)), await js(`${last}.innerText`))

  const drawn = () => js(`JSON.stringify([...document.querySelectorAll('[data-chat-flow-kind="user"]')].map((r)=>[r.querySelectorAll('button > img').length,[...r.querySelectorAll('[data-kb="picture-box"]')].filter((b)=>{const p=r.querySelector('button > img').getBoundingClientRect(),q=b.getBoundingClientRect();return q.left>=p.left-1&&q.right<=p.right+1&&q.top>=p.top-1&&q.bottom<=p.bottom+1}).length]).filter((x)=>x[0]>0))`)
  const two = `[[1,${rules ? 3 : 4}],[1,${rules ? 3 : 4}]]`
  ok('each picture of the chat wears its boxes', (await drawn()) === two, await drawn())

  // Pasted and sent at once: the message waits for the reading, then leaves covered, by itself.
  await js(`(${box}).focus(),1`); await page.send('Input.insertText', { text: 'One more, quickly' }); await sleep(400)
  const quick = got.length
  await paste('signed')
  for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
  for (const end = Date.now() + 20000; Date.now() < end && got.length === quick;) await sleep(100)
  await sleep(2500)
  const fast = await readGot(got.slice(quick))
  ok('sent at once: it waits for the reading, then leaves covered by itself', fast !== null && /RENDEZ-VOUS/.test(fast) && !PRIVATE.test(rules ? fast.replace(/Marchand/, '') : fast), fast)

  // A page nobody can read, at the width of a phone: the first press is held, the second one sends.
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await sleep(1500)
  // The box taken off this very picture stays off in this chat.
  const three = `[[1,${rules ? 3 : 4}],[1,${rules ? 3 : 4}],[1,${rules ? 3 : 4}]]`
  ok('phone: the pictures keep them', (await drawn()) === three, await drawn())
  await paste('blur')
  ok('a page that cannot be read: said at once', await waitFor(page, `/cannot read this picture/.test(document.querySelector('[data-kb="picture-say"]')?.innerText||'')`, 30000))
  await shot('6-unread-phone')
  const fits = await js(`document.documentElement.scrollWidth`)
  ok('phone: nothing sticks out', fits <= 390, fits)
  const held = got.length
  await send('What does it say?'); await sleep(2500)
  ok('the first press sends nothing', got.length === held, (got.length - held) + ' calls')
  await js(`[...document.querySelectorAll('[data-composer-card] button[aria-busy]')].find((b)=>!b.querySelector('img')).click(),1`)
  for (const end = Date.now() + 15000; Date.now() < end && got.length === held;) await sleep(200)
  ok('the second one does, by the button', got.length > held); await sleep(2500)
  if ((await js(`document.documentElement.getAttribute('data-kb-msg-actions')`)) === 'tap') { await js(`${last}.scrollIntoView({block:'center'}),1`); await js(`(${last}.querySelector('p')||${last}).click(),1`); await sleep(600) }
  ok('and the message says so', await waitFor(page, `(${last}.querySelector('[data-kb="masked-count"]')?.innerText||'')==='Picture sent as it is'`, 12000), await js(`${last}.innerText`))
  await shot('6b-sent-phone')
  await js(`${last}.querySelector('[data-kb="masked-count"]')?.click(),1`); await sleep(1500)
  ok('the pane says why', /Nothing was hidden/.test(String(await js(`document.querySelector('[data-kb="why-pane"]')?.innerText`))) && /could not be read/.test(String(await js(`document.querySelector('[data-kb="why-pane"]')?.innerText`))), await js(`document.querySelector('[data-kb="why-pane"]')?.innerText`))
  await shot('6c-pane-phone'); await js(`document.querySelector('[data-kb="why-close"]')?.click(),1`)
  await page.send('Emulation.clearDeviceMetricsOverride', {}); await sleep(1200)
}
try {
  if (!(await waitFor(page, `!!${box}`, 25000))) { await chooseWorkspace(page); await waitFor(page, `!!${box}`, 20000) }
  const state = await js(`fetch('/kybernos-pii/state').then((r) => r.json())`)
  ok(rules ? 'the app says the rules work alone' : 'the app says names are read', state !== undefined && state.mode === (rules ? 'rules' : 'names'), JSON.stringify(state))
  await js(`[...document.querySelectorAll('button,a')].find((e)=>/^New chat$/.test((e.innerText||'').trim()))?.click(),1`); await sleep(1800)
  await waitFor(page, `document.body.innerText.includes('Stand-in pii-cloud')`, 15000)
  // The sandbox opens a chat « Read Only »: the file of the second message needs the next mode.
  const press = async (re) => {
    const at = await js(`(()=>{const e=[...document.querySelectorAll('button,[role^=menuitem],[role=option]')].find((x)=>${re}.test((x.innerText||'').trim())&&x.getBoundingClientRect().width>0);if(!e)return null;const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`)
    if (!Array.isArray(at)) return false
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 })
    await sleep(900); return true
  }
  if (await press('/^Read Only/')) { await shot('0-mode'); if (!(await press('/^Workspace Write/'))) console.log('note: no writing mode found in the menu') }
  const real = rules ? ['elodie@example.com'] : ['Élodie Marchand', 'elodie@example.com']
  const one = await turn('Write two lines to Élodie Marchand at elodie@example.com: the meeting moves to Friday')
  ok('the provider was called and read no real value, in any call', one.length > 0 && real.every((v) => one.every((c) => !c.raw.includes(v))), one.map((c) => c.raw.slice(-500)).join('\n'))
  ok('it read tags, and what they are', one.some((c) => c.raw.includes('[EMAIL_1]') && c.raw.includes('Privacy: personal details')))
  const began = Date.now()
  await waitFor(page, `/End\\./.test((document.querySelector('[data-chat-flow]')||document.body).innerText)`, 15000) // the model is loaded at the first message
  console.log('     the first answer came ' + (Date.now() - began) + ' ms later')
  const said = await flow()
  ok('the chat shows the answer with the real values and no tag', real.every((v) => said.split(v).length >= 3) && /Noted for .*End\./.test(said) && !/\[(?:PERSON|EMAIL)_\d/.test(said), said.slice(-400))
  await shot('1-answer')
  // Under the message: « 2 details hidden », beside the time, which opens « Why this model » on the list; the Session panel counts the chat.
  const n = real.length
  const words = n === 1 ? '1 detail hidden' : n + ' details hidden'
  const press1 = async (sel) => { const at = await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return r.width>0?[r.left+r.width/2,r.top+r.height/2]:null})()`); if (!Array.isArray(at)) return false; for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 }); await sleep(900); return true }
  const pane = () => js(`document.querySelector('[data-kb="why-masked"]')?.innerText ?? null`)
  const closePane = async () => { await press1('[data-kb="why-close"]'); return (await js(`!document.querySelector('[data-kb="why-pane"]')`)) === true }
  await waitFor(page, `!!document.querySelector('[data-kb="masked-count"]')`, 15000)
  ok('under the message: how many values left hidden', (await js(`document.querySelector('[data-kb="masked-count"]')?.innerText`)) === words, await js(`document.querySelector('[data-kb="masked-count"]')?.outerHTML`))
  ok('it sits before the time, on its line', (await js(`(()=>{const e=document.querySelector('[data-kb="masked-count"]');const row=e.closest('[data-clock="start"]');const t=[...row.querySelectorAll('*')].find((x)=>x.children.length===0&&/\\d:\\d\\d/.test(x.textContent));if(!t)return 'no time';const a=e.getBoundingClientRect(),b=t.getBoundingClientRect();return a.right<=b.left&&Math.abs((a.top+a.bottom)/2-(b.top+b.bottom)/2)<6?'ok':JSON.stringify([a,b])})()`)) === 'ok', await js(`document.querySelector('[data-clock="start"]')?.outerHTML`))
  ok('it opens', await press1('[data-kb="masked-count"]'))
  await waitFor(page, `!!document.querySelector('[data-kb="why-masked"]')`, 8000)
  const listed = String(await pane())
  ok('the pane lists each value and the tag that went instead', /Hidden before sending/.test(listed) && real.every((v) => listed.includes(v)) && listed.includes('[EMAIL_1]') && /only saw the tags/.test(listed), listed)
  await shot('1b-pane')
  ok('and closes', await closePane())
  await waitFor(page, `!!document.querySelector('[data-kb="chat-metrics-why-h"]')`, 20000)
  ok('the Session panel counts them', String(await js(`document.querySelector('[data-kb="chat-metrics-why-h"]')?.innerText`)).startsWith(n + ' hidden'), await js(`document.querySelector('[data-kb="chat-metrics"]')?.innerText`))
  if (await press1('[data-kb="chat-metrics-why-h"]')) { await waitFor(page, `!!document.querySelector('[data-kb="why-masked"]')`, 8000); ok('its row opens the list of the chat', /Hidden in this chat/.test(String(await pane())), await pane()); await shot('1c-chat'); await closePane() } else ok('its row opens the list of the chat', false, 'no row to press')
  // The same at the width of a phone: a tap on the message shows its line (the rule of that layout), the pane takes the whole screen.
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await sleep(1500)
  if ((await js(`document.documentElement.getAttribute('data-kb-msg-actions')`)) === 'tap') await press1('[data-chat-flow-kind="user"] p,[data-chat-flow-kind="user"]')
  await shot('1d-phone')
  ok('phone: the line is there and opens', await press1('[data-kb="masked-count"]'))
  await waitFor(page, `!!document.querySelector('[data-kb="why-masked"]')`, 8000)
  const fits = await js(`(()=>{const r=document.querySelector('[data-kb="why-pane"]')?.getBoundingClientRect();return r?[r.left,r.width,document.documentElement.scrollWidth]:null})()`)
  ok('phone: the pane takes the width, nothing sticks out', Array.isArray(fits) && fits[0] === 0 && fits[1] === 390 && fits[2] <= 390, JSON.stringify(fits))
  await shot('1e-phone-pane'); await closePane()
  await page.send('Emulation.clearDeviceMetricsOverride', {}); await sleep(1200); await shot('1f-back')
  await pictures()
  const two = await turn('Now a FILE with that, please')
  ok('the next message and the result of the tool are masked too', two.length >= 2 && real.every((v) => two.every((c) => !c.raw.includes(v))), two.length + ' calls')
  ok('the file written holds the real values', existsSync(out) && real.every((v) => readFileSync(out, 'utf8').includes(v)), existsSync(out) ? readFileSync(out, 'utf8') : 'no file')
  const known = await turn('ask ' + CONTACT.toLowerCase() + ' if the meeting still suits them')
  ok('a contact is hidden without its capitals, model or not', known.length > 0 && known.every((c) => !c.raw.toLowerCase().includes(CONTACT.toLowerCase())) && (await flow()).toLowerCase().includes(CONTACT.toLowerCase()), known.map((c) => c.raw.slice(-300)).join('\n'))
  const three = await turn('Marie Exemple, born 12/03/1971, is diabetic: one sentence about her.', 6000)
  ok('« Private data » still holds a private message: nothing of it left', three.every((c) => !c.raw.includes('diabetic')) && /holds private data/.test(await flow()), three.length + ' calls; ' + (await flow()).slice(-300))
  ok('and nothing is said hidden of it', (await js(`(()=>{const m=[...document.querySelectorAll('[data-chat-flow-kind="user"]')].filter((e)=>/diabetic/.test(e.innerText)).at(-1);return m?m.querySelectorAll('[data-kb="masked-count"]').length:'no message'})()`)) === 0)
  await shot('2-held')
  await openSettings(page); await goToSettingsPage(page, 'Personal data'); await sleep(1500)
  const mode = await js(`document.querySelector('[data-kb="pii-state"]')?.innerText`)
  ok('Settings › Personal data says the same', String(mode).includes(rules ? 'Protection by rules only' : 'Full protection'), mode)
  if (rules) ok('and offers the installation', (await js(`!!document.querySelector('[data-act="pii-install"]')`)) === true)
  await shot('3-settings')
  const errors = (live.errors || []).filter((e) => /kybernos-pii/.test(String(e)))
  ok('no page error of this plugin', errors.length === 0, errors.join('\n'))
} catch (e) { ok('the check ran to its end', false, e.stack) } finally { await live.close(); server.close(); rmSync(out, { force: true }) }
process.exit(fail ? 1 : 0)
