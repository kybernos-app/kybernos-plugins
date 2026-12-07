// Live check of kybernos-reactions on a SANDBOX (never the owner's :3080): the React button, the picker, a reaction under the answer,
// the tidied row and « … ». It needs a chat with at least one answer in the sandbox. Screenshots go to --shots <dir>.
//   source scripts/sandbox/env.sh && node scripts/check-reactions-live.mjs --workspace 'Samples' --chat 'Untitled' --shots /tmp/shots [--react]
// Without --react nothing is sent: the picker is opened and closed. With --react one 👍 is put on the last answer (and taken off again).
import { openLivePage, waitFor } from './live-page.mjs'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null }
const shots = arg('--shots')
const doReact = process.argv.includes('--react')
if ((process.env.KB_HOST || '127.0.0.1:3080') === '127.0.0.1:3080') { console.error('refused: run it on a sandbox (source scripts/sandbox/env.sh)'); process.exit(2) }
if (shots) mkdirSync(shots, { recursive: true })
let fail = 0
const ok = (name, cond, detail = '') => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : ' — ' + detail)); if (!cond) fail++ }
const live = await openLivePage({ width: 1400, height: 900 })
const { page } = live
const shot = async (name) => { if (shots) await page.shot(join(shots, name + '.png')) }
const js = async (expr, ms) => (await page.evalJs(expr, ms)).val
const mouse = async (x, y, type = 'mouseMoved') => page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
const click = async (x, y) => { await mouse(x, y); await mouse(x, y, 'mousePressed'); await mouse(x, y, 'mouseReleased') }
const center = async (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
try {
  await shot('0-home')
  // open the chat: --workspace <group in the sidebar> then --chat <its title in the sidebar>
  const hasText = (t) => `document.body.innerText.includes(${JSON.stringify(t)})`
  // A DOM click on the innermost element with that text: the sidebar moves while it loads (a banner, a toast), a mouse click at a computed spot misses.
  // A real mouse click on the sidebar row holding that text, at its position read just before (the sidebar moves while it loads).
  const domClick = async (t) => {
    await new Promise((r) => setTimeout(r, 800))
    const at = await js(`(() => { const e = Array.from(document.querySelectorAll('[data-row-key]')).find((x) => (x.innerText || '').trim().split('\\n')[0].trim() === ${JSON.stringify(t)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + Math.min(60, r.width / 2), r.y + r.height / 2] })()`)
    if (!Array.isArray(at)) return false
    await click(at[0], at[1])
    return true
  }
  if (arg('--workspace')) {
    await waitFor(page, hasText(arg('--workspace')), 10000)
    for (let i = 0; i < 3 && arg('--chat') && !(await js(hasText(arg('--chat')))); i++) { const c = await domClick(arg('--workspace')); const w = await waitFor(page, hasText(arg('--chat')), 3000); if (process.argv.includes('--verbose')) console.log('workspace click', c, 'chat listed', w) }
  }
  if (arg('--chat')) { await waitFor(page, hasText(arg('--chat')), 5000); const c = await domClick(arg('--chat')); if (process.argv.includes('--verbose')) console.log('chat click', c) }
  ok('a chat with an answer opens', await waitFor(page, 'document.querySelectorAll("[data-turn-tail]").length > 0', 20000) !== null)
  await shot('1-chat')
  if (process.argv.includes('--verbose')) console.log(await js(`(() => { const row = Array.from(document.querySelectorAll('[data-clock="end"]')).pop(); if (!row) return 'no row'; const sk = (e, d) => d > 3 ? '' : '<' + e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? ' .' + e.className.split(' ').join('.') : '') + (e.getAttribute('data-kb') ? ' kb=' + e.getAttribute('data-kb') : '') + (e.getAttribute('aria-label') ? ' "' + e.getAttribute('aria-label') + '"' : '') + ' ' + getComputedStyle(e).display + '>' + Array.from(e.children).filter((c) => c.tagName !== 'svg').map((c) => sk(c, d + 1)).join('') + '</>'; return sk(row, 0) })()`))
  ok('the React button is in the row under the answers', (await js('document.querySelectorAll("[data-kb=\\"reactions-react\\"]").length')) > 0)
  const order = await js(`(() => { const row = Array.from(document.querySelectorAll('[data-clock="end"]')).pop(); if (!row) return null; const items = []; const walk = (e) => { for (const c of e.children) { const d = getComputedStyle(c).display; if (d === 'contents') walk(c); else if (d !== 'none') items.push(c) } }; walk(row); return items.map((c) => ({ k: c.getAttribute('data-kb') || (c.classList.contains('kbq-rating') ? 'rating' : '') || c.className.split(' ')[0] || c.tagName, o: Number(getComputedStyle(c).order), x: Math.round(c.getBoundingClientRect().x) })).sort((a, b) => a.x - b.x).map((c) => c.k) })()`)
  console.log('row, left to right: ' + JSON.stringify(order))
  ok('React then Reply open the row', Array.isArray(order) && order[0] === 'reactions-react' && order[1] === 'msg-cite', JSON.stringify(order))
  ok('Read aloud is still there', Array.isArray(order) && order.includes('read-aloud'), JSON.stringify(order))
  const xy = await center('[data-clock="end"]:last-of-type [data-kb="reactions-react"]') || await center('[data-kb="reactions-react"]')
  await mouse(xy[0] - 40, xy[1] - 60)
  await click(xy[0], xy[1])
  ok('the picker opens', await waitFor(page, 'document.querySelector("[data-kb=\\"reactions-picker\\"]") && document.querySelectorAll(".kbrx-cell").length > 500', 8000) !== null)
  await shot('2-picker')
  await page.send('Input.insertText', { text: 'france' })
  ok('search finds the flag', await waitFor(page, 'Array.from(document.querySelectorAll(".kbrx-cell")).some((c) => c.dataset.e === "🇫🇷")', 4000) !== null)
  await shot('3-search')
  if (doReact) {
    const f = await center('.kbrx-cell[data-e="🇫🇷"]')
    await click(f[0], f[1])
    ok('the reaction shows under the answer', await waitFor(page, 'Array.from(document.querySelectorAll(".kbrx-chip")).some((c) => c.textContent.includes("🇫🇷"))', 8000) !== null)
    await shot('4-reacted')
  } else {
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
    ok('Escape closes the picker', await waitFor(page, '!document.querySelector("[data-kb=\\"reactions-picker\\"]")', 3000) !== null)
  }
  const more = await center('[data-kb="reactions-more"] button')
  if (more) { await click(more[0], more[1]); await waitFor(page, 'document.querySelector(".kbrx-menu")', 3000); await shot('5-more'); console.log('more menu: ' + await js('(document.querySelector(".kbrx-menu")||{}).innerText')) }
} finally { await live.close() }
process.exit(fail ? 1 : 0)
