// The signing page in a real, headless Chrome, on the invented data of scripts/preview-signing-page.mjs: measured and clicked, no picture taken. It does not replace a look at the page.
//
//   node scripts/check-signing-page.mjs        (KB_CHROME names another Chrome)
import { openSite, sleep } from './lib-site-browser.mjs'
import { startPreview } from './preview-signing-page.mjs'

let failed = 0
const check = (label, ok, detail) => { console.log((ok ? '  ok   ' : '  FAIL ') + label + (ok || detail === undefined ? '' : '  -- ' + JSON.stringify(detail))); if (!ok) failed += 1 }
const preview = await startPreview()
const site = await openSite({ width: 1280, height: 900 })
const problems = []
site.page.on('Runtime.exceptionThrown', (p) => problems.push(String(p.exceptionDetails && p.exceptionDetails.text)))
site.page.on('Log.entryAdded', (p) => { if (p.entry.level === 'error' && !/status of (4|5)\d\d/.test(p.entry.text)) problems.push(p.entry.text) })
await site.page.send('Log.enable', {})
const js = (expr) => site.evalJs(expr)
const until = async (expr, ms = 10000) => { for (let i = 0; i < ms / 200; i += 1) { if (await js(expr) === true) return true; await sleep(200) } return false }
const $ = (id) => 'document.getElementById(' + JSON.stringify(id) + ')'
const open = async (query) => { await site.goto(preview.url + 'new?' + query); return until($('work') + '.hidden === false') }
/** The lowest contrast of the visible texts of the page against what is behind them (the paper of the document left out). */
const CONTRAST = `(() => { const rgb = (c) => (c.match(/[\\d.]+/g) || [0,0,0,0]).map(Number); const lum = ([r,g,b]) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126*f(r)+.7152*f(g)+.0722*f(b) }
  const behind = (e) => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length < 4 || c[3] === 1) return c } return [255,255,255] }
  let worst = [99, '']; for (const e of document.querySelectorAll('body *')) { if (e.closest('.ks-doc') || !e.checkVisibility() || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue; const a = lum(rgb(getComputedStyle(e).color)), b = lum(behind(e)); const r = (Math.max(a,b)+.05)/(Math.min(a,b)+.05); if (r < worst[0]) worst = [Math.round(r*100)/100, e.textContent.trim().slice(0,40)] } return worst })()`
const LAYOUT = `(() => { const small = [...document.querySelectorAll('main:not([hidden]) button:not(.ks-spot), main:not([hidden]) input[type=text]')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().height < 40).map((e) => e.id); return { over: document.documentElement.scrollWidth - innerWidth, small } })()`

try {
  for (const width of [1280, 390]) {
    for (const lang of ['en', 'fr']) {
      for (const theme of ['light', 'dark']) {
        const name = width + ' px, ' + lang + ', ' + theme
        await site.resize(width, 844, width < 768)
        check(name + ': the document opens', await open('lang=' + lang + '&theme=' + theme))
        check(name + ': the first page is drawn', await until(`(() => { const c = document.querySelector('.ks-page canvas'); if (!c || !c.width) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, Math.round(c.height / 3)).data; let ink = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 120) ink += 1; return ink > 50 })()`))
        const layout = JSON.parse(await js('JSON.stringify(' + LAYOUT + ')'))
        check(name + ': nothing wider than the screen, every control large enough', layout.over <= 0 && layout.small.length === 0, layout)
        const worst = JSON.parse(await js('JSON.stringify(' + CONTRAST + ')'))
        check(name + ': every text has a contrast of 4.5 or more', worst[0] >= 4.5, worst)
        check(name + ': the address holds no token', await js('location.hash === "" && document.documentElement.lang === ' + JSON.stringify(lang)))
      }
    }
  }

  console.log('typed signature, at 390 px')
  await open('lang=en&theme=light')
  await js($('sign') + '.click()')
  check('an empty field is said and marked', await js($('error') + '.textContent === "Fill in every field." && document.querySelectorAll("#fields [aria-invalid]").length === 1'))
  await js(`(() => { const x = [...document.querySelectorAll('#fields input')].find((e) => e.value === ''); x.value = 'Blue paint'; x.dispatchEvent(new Event('input')) })()`)
  await js($('sign') + '.click()')
  check('consent is asked for, never assumed', await js($('consent') + '.checked === false && ' + $('error') + '.hidden === false && document.activeElement.id === "consent"'))
  await js($('consent') + '.click()')
  await js($('sign') + '.click()')
  check('signed', await until($('message') + '.hidden === false && ' + $('message-title') + '.textContent === "Signed"'))
  check('the document is gone from the page once signed', await js('document.querySelectorAll(".ks-page").length === 0 && ' + $('work') + '.hidden'))

  console.log('drawn signature, French')
  await open('lang=fr&theme=dark&case=bare')
  await js($('mode-drawn') + '.click()')
  await js($('pad') + '.scrollIntoView({ block: "center" })')
  await sleep(300)
  const [x, y, w, h] = JSON.parse(await js('(() => { const r = ' + $('pad') + '.getBoundingClientRect(); return JSON.stringify([r.x, r.y, r.width, r.height]) })()'))
  const mouse = (type, u, v) => site.page.send('Input.dispatchMouseEvent', { type, x: x + u * w, y: y + v * h, button: 'left', buttons: 1, clickCount: 1 })
  await mouse('mousePressed', 0.1, 0.6)
  for (let i = 1; i <= 20; i += 1) await mouse('mouseMoved', 0.1 + i * 0.035, 0.5 + Math.sin(i) * 0.3)
  await mouse('mouseReleased', 0.8, 0.5)
  await sleep(200)
  check('the drawing shows in its place on the page', await js('document.querySelector(".ks-spot.done canvas") !== null'))
  await js($('consent') + '.click()')
  await js($('sign') + '.click()')
  check('signed', await until($('message-title') + '.textContent === "Signé"'))
  const done = preview.signatures.list().records.filter((r) => r.values.status === 'completed')
  check('both sealed copies check, and their rows hold them', done.length === 2 && done.every((r) => preview.signatures.verify(r.values.request_ref).ok && r.values.signed_document.length === 1))

  console.log('declining, and a dead link')
  await open('lang=en&theme=light')
  await js($('decline') + '.click()')
  check('declining asks once more', await js($('declining') + '.hidden === false && document.activeElement.id === "reason"'))
  await js($('decline-yes') + '.click()')
  check('declined', await until($('message-title') + '.textContent === "You declined to sign"'))
  await site.goto(preview.url + 'new?lang=fr&case=dead')
  check('a dead link says so', await until($('message-title') + '.textContent === "Ce lien ne fonctionne pas"'))
  check('no request to another host', site.requests.every((r) => r.url.startsWith(preview.url) || /^(data|blob|about|chrome)/.test(r.url)), site.requests.map((r) => new URL(r.url).host))
  check('no request line carries a token', site.requests.every((r) => !/t=[\w-]{43}/.test(r.url.split('#')[0])))
  check('no script error, nothing blocked by the page’s policy', problems.length === 0, problems)
} finally { await site.close(); preview.close() }
console.log(failed === 0 ? '\nsigning page: all checks passed' : '\nsigning page: ' + failed + ' FAILED')
process.exit(failed === 0 ? 0 : 1)
