// The Remote computers page and the composer's « Run on » menu, in the real GUI of a SANDBOX (never the owner's app), against an OpenSandbox played on this machine.
//   source scripts/sandbox/env.sh && node scripts/check-remote-computers-live.mjs [--shots <dir>] [--chat]
// --chat also sends a message and waits for the agent to run a command on the remote computer: the sandbox's default model must be a scripted one that answers
// « E2E-CALL <tool> <json> » with that tool call, so no model is paid for.
import { join } from 'node:path'
import { chooseWorkspace, openLivePage, openSettings, waitFor } from './live-page.mjs'
import { KEY, fakeServer } from '../packages/kybernos-remote-computers/test/fake-servers.mjs'

if (!/^127\.0\.0\.1:(?!3080$)\d+$/.test(process.env.KB_HOST || '')) { console.error('○ sandbox only: source scripts/sandbox/env.sh first'); process.exit(3) }
const args = process.argv.slice(2)
const shots = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null
let failed = 0
const check = (name, ok, detail) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!ok) failed += 1 }
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const fake = await fakeServer('opensandbox')
const live = await openLivePage({ width: 1400, height: 1000 }).catch((e) => { fake.close(); console.error('○ inconclusive: ' + e.message); process.exit(3) })
const { page } = live
const ev = async (js) => { const r = await page.evalJs(js); return r.err ? null : r.val }
const sel = (kb) => '[data-kb="remote-' + kb + '"]'
const has = (s) => ev(`!!document.querySelector(${JSON.stringify(s)})`)
const text = (s) => ev(`document.querySelector(${JSON.stringify(s)})?.textContent ?? ''`)
const until = async (expr, ms = 12000) => (await waitFor(page, expr, ms)) !== null
const shot = async (name) => { if (shots !== null) await page.shot(join(shots, name + '.png')) }
const press = async (s) => {
  const at = await ev(`(() => { const e = document.querySelector(${JSON.stringify(s)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  if (at === null) return false
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 })
  await sleep(250)
  return true
}
const type = async (s, value) => { await press(s); await page.send('Input.insertText', { text: value }); await sleep(100) }
const key = async (name, code) => { for (const t of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type: t, key: name, code: name, windowsVirtualKeyCode: code, ...(t === 'keyDown' && name === 'Enter' ? { text: '\r' } : {}) }) }
const api = (name, body) => ev(`fetch('/kybernos-remote-computers/${name}', { method: ${body === undefined ? "'GET'" : "'POST'"}, headers: { 'content-type': 'application/json' }, body: ${body === undefined ? 'undefined' : JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`)

try {
  await until(`document.readyState === 'complete'`)
  await sleep(2500)
  const before = await api('status')
  if (before === null || before.ok !== true) { console.error('○ inconclusive: the bundle is not loaded in this DSH'); process.exit(3) }
  for (const s of before.servers) await api('remove', { id: s.id })
  await ev(`window.dispatchEvent(new Event('kybernos-remote-computers:changed'))`)
  await until(`!document.querySelector('${sel('run-on')}')`, 5000)
  check('no server: no menu of ours in the composer', !(await has(sel('run-on'))))

  console.log('the page')
  if ((await openSettings(page, { minCells: 3 })) !== true) { console.error('○ inconclusive: Settings did not open'); process.exit(3) }
  await sleep(600)
  const opened = await ev(`(() => { if (typeof window.__KB_SETTINGS_PAGE__ !== 'function') return false; window.__KB_SETTINGS_PAGE__(['kybernos-remote-computers']); return true })()`)
  check('Settings opens the Remote computers page through the official seam', opened === true)
  check('it opens on the empty state', await until(`!!document.querySelector('${sel('empty')}')`))
  await shot('1-empty')
  await press(sel('add'))
  await type('#kbrc-name', 'Lab')
  await type('#kbrc-address', fake.url)
  await type('#kbrc-key', 'a-wrong-key')
  await press(sel('save'))
  check('a wrong key is said, and the dialog stays', await until(`/key/i.test(document.querySelector('${sel('form-error')}')?.textContent ?? '')`), await text(sel('form')))
  await shot('2-wrong-key')
  await key('Escape', 27)
  await sleep(300)
  check('Escape closes the dialog and leaves Settings open', !(await has(sel('form'))) && (await has('[data-kb="remote-computers-page"]')))
  await press(sel('add'))
  await type('#kbrc-name', 'Lab')
  await type('#kbrc-address', fake.url)
  await type('#kbrc-key', KEY)
  await press(sel('profile-gpu'))
  await type('#kbrc-memoryGb', '64')
  await press(sel('save'))
  check('the right key connects the server', await until(`!!document.querySelector('${sel('server')}')`), await text(sel('form')))
  await press(sel('try'))
  check('« Try it » goes the whole way', await until(`document.querySelector('${sel('says')}')?.dataset.tone === 'ok' && /\\d s/.test(document.querySelector('${sel('says')}').textContent)`, 30000), await text(sel('says')))
  check('and leaves no computer running', fake.computers.size === 0)
  await shot('3-connected')
  await key('Escape', 27)
  await sleep(800)
  // The popup page of Remote computers lives in the Settings window: close it before the composer pass, or Settings stays in front of the chat.
  await ev(`(() => { const b = [...document.querySelectorAll('button, a, [role=button]')].find((x) => /Back to workspace|Retour au workspace/.test(x.innerText || x.textContent || '')); if (b) b.click(); return !!b })()`)
  await sleep(600)
  if (await has('[data-shortcut-modal="settings"]')) { await key('Escape', 27); await sleep(500) }
  check('Settings is closed before the composer is checked', await until(`!document.querySelector('[data-shortcut-modal="settings"]') && !document.querySelector('[data-kb="remote-computers-page"]')`, 6000))

  console.log('the menu')
  check('the menu is in the composer, and the cloud plugin\'s has stepped aside', (await until(`!!document.querySelector('${sel('run-on-button')}')`)) && !(await has('.kbro-root')))
  await press(sel('run-on-button'))
  check('it lists this machine and the server', (await has(sel('run-on-here'))) && /Lab/.test(await text(sel('run-on-remote'))))
  await shot('4-menu')
  await press(sel('run-on-remote'))
  check('the choice is kept', await until(`/Lab/.test(document.querySelector('${sel('run-on-button')}')?.textContent ?? '')`)) // kept per chat: the status asked for no chat names none

  if (args.includes('--chat')) {
    console.log('a chat')
    await chooseWorkspace(page)
    await sleep(800)
    const say = async (tool, a) => {
      await press('[contenteditable="true"], textarea')
      await page.send('Input.insertText', { text: 'E2E-CALL ' + tool + ' ' + JSON.stringify(a) })
      await sleep(300)
      await key('Enter', 13)
    }
    const answered = (words, ms = 60000) => until(`(document.querySelector('main') || document.body).innerText.split('RESULT:').slice(1).join(' ').includes(${JSON.stringify(words)})`, ms)
    await press('[contenteditable="true"], textarea')
    await page.send('Input.insertText', { text: 'hello' })
    await key('Enter', 13)
    await until(`document.body.innerText.includes('PONG')`, 30000) // the engine adds its own context to a first message
    await say('computer_exec', { command: 'echo made $((20 + 3)) afar > out.txt; cat out.txt' })
    check('the agent runs a command on the remote computer', await answered('made 23 afar'), await ev(`document.body.innerText.slice(-600)`))
    await shot('5-chat')
    await sleep(800)
    await say('computer_read', { files: ['out.txt'] })
    check('and brings the file back into the chat\'s folder', await answered('remote/'), await ev(`document.body.innerText.slice(-600)`))
    await shot('6-file')
  }
  console.log('leaving')
  const status = await api('status')
  for (const s of status.servers) await api('remove', { id: s.id })
  await ev(`window.dispatchEvent(new Event('kybernos-remote-computers:changed'))`)
  check('the last server removed, the menu goes and no computer is left', (await until(`!document.querySelector('${sel('run-on')}')`)) && fake.computers.size === 0)
} finally { await live.close(); fake.close() }
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
