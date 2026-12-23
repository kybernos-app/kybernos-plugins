// The owner's side of the e-signature in a real, headless Chrome, on the invented data of scripts/preview-signatures-owner.mjs: from « New app » to the signed copy, clicked and measured,
// no picture taken. It does not replace a look at the page.
//
//   KB_REACT=<folder of the two React 18 files> node scripts/check-signatures-owner.mjs        (KB_CHROME names another Chrome)
import { openSite, sleep } from './lib-site-browser.mjs'
import { startOwnerPreview } from './preview-signatures-owner.mjs'

if (!process.env.KB_REACT) { console.log('skipped: set KB_REACT (see scripts/preview-signatures-owner.mjs)'); process.exit(0) }
let failed = 0
const check = (label, ok, detail) => { console.log((ok ? '  ok   ' : '  FAIL ') + label + (ok || detail === undefined ? '' : '  -- ' + JSON.stringify(detail))); if (!ok) failed += 1 }
const preview = await startOwnerPreview({ react: process.env.KB_REACT })
const site = await openSite({ width: 1280, height: 900 })
const problems = []
site.page.on('Runtime.exceptionThrown', (p) => problems.push(String(p.exceptionDetails && (p.exceptionDetails.exception?.description || p.exceptionDetails.text)).slice(0, 300)))
const js = (expr) => site.evalJs(expr)
const q = (hook) => `document.querySelector('[data-kb="${hook}"]')`
const until = async (expr, ms = 10000) => { for (let i = 0; i < ms / 150; i += 1) { if (await js('Boolean(' + expr + ')') === true) return true; await sleep(150) } return false }
const click = async (hook) => { if (!await until(q(hook) + ' && !' + q(hook) + '.disabled')) throw new Error('no ' + hook); await js(q(hook) + '.click()') }
const type = (hook, value) => js(`(() => { const e = ${q(hook)}; Object.getOwnPropertyDescriptor(e.constructor.prototype, 'value').set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) })()`)
const saved = () => until(q('esign-state') + "?.dataset.state === 'saved'")
const CONTRAST = `(() => { const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); const rgb = (c, under) => { cv.fillStyle = 'rgb(' + under.join(',') + ')'; cv.fillRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3) }
  const lum = (v) => { const [r, g, b] = v.map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4 }); return .2126 * r + .7152 * g + .0722 * b }
  const behind = (e) => { const chain = []; for (; e; e = e.parentElement) chain.unshift(getComputedStyle(e).backgroundColor); return chain.reduce((u, c) => rgb(c, u), [255, 255, 255]) }
  let worst = [99, '']; for (const e of document.querySelectorAll('.kbes *')) { if (e.closest('.kbes-pages') || e.disabled || !e.checkVisibility() || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue; const u = behind(e); const a = lum(rgb(getComputedStyle(e).color, u)), b = lum(u); const r = (Math.max(a, b) + .05) / (Math.min(a, b) + .05); if (r < worst[0]) worst = [Math.round(r * 100) / 100, e.textContent.trim().slice(0, 40)] } return JSON.stringify(worst) })()`
const looks = async (where) => {
  const over = await js('document.documentElement.scrollWidth - innerWidth')
  check(where + ': nothing wider than the screen', over <= 0, over)
  const worst = JSON.parse(await js(CONTRAST))
  check(where + ': every text has a contrast of 4.5 or more', worst[0] >= 4.5, worst)
}
const addFile = () => js(`(async () => { const b = await (await fetch('/sample.pdf')).blob(); const t = new DataTransfer(); t.items.add(new File([b], 'Sample quote.pdf', { type: 'application/pdf' })); const e = ${q('esign-file')}; e.files = t.files; e.dispatchEvent(new Event('change', { bubbles: true })) })()`)

try {
  await site.goto(preview.url + '?lang=en&theme=light')
  // the preview starts on an empty gallery
  await click('apps-none-new')
  await click('apps-esign-start')
  check('« E-signatures » is added from New app, and opens on its own screen', await until(q('esign-none')))
  await looks('empty list, 1280 px')

  await click('esign-new')
  await until(q('esign-file'))
  await addFile()
  check('the title is taken from the file', await until(q('esign-title') + ".value === 'Sample quote'"))
  await click('esign-create')
  check('the document shows, page by page', await until("document.querySelectorAll('.kbes-page canvas').length === 2 && document.querySelector('.kbes-page canvas').width > 300"))
  check('nothing can be sent with no signer', await js(q('esign-review') + '.disabled'))
  for (const [name, email] of [['Dana Example', 'dana@example.com'], ['Sam Sample', 'sam@example.com']]) { await type('esign-name', name); await type('esign-email', email); await click('esign-add-person') }
  check('two signers', await until("document.querySelectorAll('[data-kb=\"esign-signer\"]').length === 2"))
  await js("document.querySelectorAll('[data-kb=\"esign-signer\"]')[0].click()")
  await js("document.querySelector('[data-kb=\"esign-add\"][data-kind=\"signature\"]').click()")
  check('a place is added on the page in view and takes the focus', await until("document.activeElement.dataset.kb === 'esign-box'"))

  const box = () => js("(() => { const r = document.querySelector('.kbes-box.on').getBoundingClientRect(); return JSON.stringify([r.x, r.y, r.width, r.height]) })()").then(JSON.parse)
  await js("document.querySelector('.kbes-box.on').scrollIntoView({ block: 'center' })")
  const before = await box()
  const mouse = (kind, x, y) => site.page.send('Input.dispatchMouseEvent', { type: kind, x, y, button: 'left', buttons: 1, clickCount: 1 })
  const drag = async (x, y, dx, dy) => { await mouse('mousePressed', x, y); for (let i = 1; i <= 5; i += 1) await mouse('mouseMoved', x + dx * i / 5, y + dy * i / 5); await mouse('mouseReleased', x + dx, y + dy); await sleep(120) }
  await drag(before[0] + 20, before[1] + 10, 90, 60)
  const moved = await box()
  check('it follows the pointer', Math.abs(moved[0] - before[0] - 90) < 3 && Math.abs(moved[1] - before[1] - 60) < 3, [before, moved])
  await drag(moved[0] + moved[2] - 5, moved[1] + moved[3] - 5, 40, 20)
  const grown = await box()
  check('its corner resizes it', Math.abs(grown[2] - moved[2] - 40) < 3 && Math.abs(grown[3] - moved[3] - 20) < 3 && Math.abs(grown[0] - moved[0]) < 1, [moved, grown])
  const key = async (k, modifiers = 0) => { await site.page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, modifiers }); await site.page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, modifiers }); await sleep(80) }
  await js("document.querySelector('.kbes-box.on').focus()")
  await key('ArrowRight')
  check('the arrows move it', (await box())[0] > grown[0] + 2)
  await js("document.querySelectorAll('[data-kb=\"esign-signer\"]')[1].click()")
  await js("document.querySelector('[data-kb=\"esign-add\"][data-kind=\"text\"]').click()")
  await until("document.querySelectorAll('.kbes-box').length === 2 && document.activeElement.dataset.kb === 'esign-box'")
  await key('Delete')
  check('Delete takes a place off', await js("document.querySelectorAll('.kbes-box').length === 1"))
  await js("document.querySelector('[data-kb=\"esign-add\"][data-kind=\"signature\"]').click()")
  await until("document.querySelectorAll('.kbes-box').length === 2")
  await type('esign-page', '2')
  check('a place goes to another page', await until("document.querySelectorAll('.kbes-page')[1].querySelectorAll('.kbes-box').length === 1"))
  check('the draft saves itself', await saved())
  await looks('draft, 1280 px')
  await site.resize(390, 844, true)
  await sleep(400)
  await looks('draft, 390 px')
  await site.resize(1280, 900, false)

  await site.goto(preview.url + '?lang=fr&theme=dark')
  check('the draft is there after a reload', await until(q('esign-row')))
  await looks('list, dark, French')
  await click('esign-row')
  await until("document.querySelectorAll('.kbes-box').length === 2")
  check('its signers and places too', await js("document.querySelectorAll('[data-kb=\"esign-signer\"]').length === 2 && document.querySelectorAll('.kbes-box').length === 2"))
  await looks('draft, dark')

  await click('esign-review')
  check('the approval names the signers and what each has', await until(q('esign-approve') + "?.textContent.includes('Dana Example') && " + q('esign-approve') + ".textContent.includes('Signature p. 2')"))
  check('it cannot be given without a tick', await js(q('esign-approve-yes') + '.disabled'))
  await looks('approval, dark')
  await key('Escape')
  check('Escape goes back, nothing sent', await until('!' + q('esign-approve')) && await js(q('esign-review') + ' !== null'))
  await click('esign-review')
  await click('esign-approve-read')
  await click('esign-approve-yes')
  check('the links are given once, one per signer', await until("document.querySelectorAll('[data-kb=\"esign-open-link\"]').length === 2"))
  check('no link and no token stands in the page', await js("!/#t=|esign\\/sign/.test(document.documentElement.outerHTML)"))
  await looks('sent, dark')

  // sign as each of the two, in this browser, on the signing page the button opens (its address is caught, not opened in a tab)
  await js("window.__opened = []; window.open = (u) => { window.__opened.push(u); return null }; document.querySelectorAll('[data-kb=\"esign-open-link\"]').forEach((b) => b.click())")
  const links = JSON.parse(await js('JSON.stringify(window.__opened)'))
  check('each button opens a signing page of this computer', links.length === 2 && links.every((l) => l.startsWith(preview.url + 'kybernos-db/esign/sign#t=')))
  const sign = async (link) => { await site.goto('about:blank'); await site.goto(link + '&lang=en'); await until("document.getElementById('work').hidden === false"); await js("document.getElementById('consent').click()"); await js("document.getElementById('sign').click()"); return until("document.getElementById('message-title').textContent === 'Signed'") }
  check('the first signs', await sign(links[0]))
  check('and is told to keep their download link, with nothing to download yet', await js("!document.getElementById('copy').hidden && document.getElementById('copy-save').hidden && !document.getElementById('copy-look').hidden"))
  check('the last one signs', await sign(links[1]))
  check('and their copy is ready', await js("!document.getElementById('copy-save').hidden"))
  await js("document.getElementById('copy-save').click()")
  check('the download starts', await until("document.getElementById('copy-note').textContent === 'The download has started.'"))
  await site.resize(390, 844, true)
  check('the end page fits a phone', await js('document.documentElement.scrollWidth <= innerWidth'))
  await site.resize(1280, 900, false)

  await site.goto(preview.url + '?lang=en&theme=light')
  await until(q('esign-row') + "?.dataset.status === 'completed'")
  await click('esign-row')
  check('the owner has the two documents', await until(q('esign-final') + ' && ' + q('esign-original')))
  await click('esign-verify')
  check('and the evidence checks', await until(q('esign-proof') + "?.dataset.intact === '1'"))
  await looks('completed, 1280 px')
  await js("document.querySelector('[data-kb=\"esign-back\"]').click()")
  await click('esign-plain')
  check('the plain table is one click away, and back', await until(q('esign-screen')))
  await click('esign-screen')
  check('back on the screen', await until(q('esign-list')))
  check('no request to another host', site.requests.every((r) => r.url.startsWith(preview.url) || /^(data|blob|about|chrome)/.test(r.url)), [...new Set(site.requests.map((r) => new URL(r.url).host))])
  check('no script error', problems.length === 0, problems)
} catch (e) { check('the walk went to its end', false, String(e && e.message).slice(0, 300)); if (problems.length > 0) console.log(problems) } finally { await site.close(); preview.close() }
console.log(failed === 0 ? '\nsignatures, owner side: all checks passed' : '\nsignatures, owner side: ' + failed + ' FAILED')
process.exit(failed === 0 ? 0 : 1)
