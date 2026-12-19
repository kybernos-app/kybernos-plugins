// Live check of kybernos-pii on a SANDBOX with no key (never the owner's :3080): a stand-in « cloud » provider records what it receives, and the
// chat is read on the screen. People and addresses are invented. R4f to R4j of docs/tests/user-journey/auto-mode-routing.md.
//   scripts/sandbox/setup.sh; source scripts/sandbox/env.sh; node scripts/check-pii-live.mjs --prepare      (writes the stand-in in the sandbox's profile)
//   scripts/sandbox/start.sh; node scripts/check-pii-live.mjs [--rules] [--shots <dir>]
// With a model for names in the sandbox (Settings › Personal data › Install): names too. --rules: the sandbox has none; the rules and the contacts work alone.
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chooseWorkspace, goToSettingsPage, openLivePage, openSettings, waitFor } from './live-page.mjs'

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null }
if ((process.env.KB_HOST || '127.0.0.1:3080') === '127.0.0.1:3080' || !/sandbox/.test(process.env.DSH_HOME || '')) { console.error('refused: run it on a sandbox (source scripts/sandbox/env.sh)'); process.exit(2) }
const PORT = 18998
const patch = join(process.env.DSH_HOME, 'profiles', 'web', 'cordis.patch.yml')
if (process.argv.includes('--prepare')) {
  // A name that resolves to this computer but reads as a web address: the app takes it for an online provider.
  const route = (id, host) => `      ${id}:\n        api: openai-completions\n        baseURL: http://${host}:${PORT}/v1\n        apiKeyEnv: PII_STAND_IN_KEY\n        models:\n          - id: stand-in\n            name: Stand-in ${id}\n            contextWindow: 200000\n            maxTokens: 8000\n            input:\n              - text\n`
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
  const two = await turn('Now a FILE with that, please')
  ok('the next message and the result of the tool are masked too', two.length >= 2 && real.every((v) => two.every((c) => !c.raw.includes(v))), two.length + ' calls')
  ok('the file written holds the real values', existsSync(out) && real.every((v) => readFileSync(out, 'utf8').includes(v)), existsSync(out) ? readFileSync(out, 'utf8') : 'no file')
  const known = await turn('ask basile quenneville if the meeting still suits him')
  ok('a contact is hidden without its capitals, model or not', known.length > 0 && known.every((c) => !/basile quenneville/i.test(c.raw)) && /basile quenneville\. End|and basile quenneville/i.test(await flow()), known.map((c) => c.raw.slice(-300)).join('\n'))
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
