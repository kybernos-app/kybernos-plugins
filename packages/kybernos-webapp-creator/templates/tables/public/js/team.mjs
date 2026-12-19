// team.mjs — what a page of an App does in the browser of a colleague (lib/team-pages.mjs draws it): it applies the calculated styles, which the policy of this app does not let the
// markup carry; a press changes the page in place; and a page left open stays up to date, a minute at most behind, until nobody has touched it for half an hour.
const EVERY = 60 * 1000
const STILL = 30 * 60 * 1000
const $ = (q) => document.querySelector(q)
const plain = (v) => v.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
let touched = Date.now()
let busy = false

function paint () {
  for (const el of document.querySelectorAll('[data-css]')) el.style.cssText = el.dataset.css
}
function search () {
  const want = plain($('.kapg-find')?.value ?? '')
  for (const el of document.querySelectorAll('.kapg-shop > article')) el.hidden = !plain(el.querySelector('b').textContent).includes(want)
}

/** Draws the page again from an answer, where the person was in it. Anything but this page (a session that ended, a page taken off) is for the browser to show. */
async function show (res) {
  if (!res.ok || new URL(res.url).pathname !== location.pathname) return location.reload()
  const next = new DOMParser().parseFromString(await res.text(), 'text/html').querySelector('.kapg-full')
  const at = ['.kapg-page', '.kapg-cols', '.kapg-side'].map((q) => [q, $(q)?.scrollLeft, $(q)?.scrollTop])
  const find = $('.kapg-find')?.value
  $('.kapg-full').replaceWith(document.adoptNode(next))
  paint()
  if ($('.kapg-find') && find) { $('.kapg-find').value = find; search() }
  for (const [q, x, y] of at) if ($(q)) { $(q).scrollLeft = x; $(q).scrollTop = y }
}
function say (text) {
  $('.kapg-dock')?.remove()
  const dock = document.createElement('div')
  dock.className = 'kapg-dock'
  dock.setAttribute('role', 'alert')
  dock.append(Object.assign(document.createElement('p'), { textContent: text }))
  $('.kapg-full').append(dock)
}

async function refresh () {
  if (busy || document.hidden || Date.now() - touched > STILL || document.activeElement === $('.kapg-find')) return
  busy = true
  try { await show(await fetch(location.pathname, { cache: 'no-store' })) } catch (e) { /* no network for now: the page stays as it was */ }
  busy = false
}

document.addEventListener('submit', async (e) => {
  e.preventDefault()
  if (busy) return
  busy = true
  const button = e.target.querySelector('button')
  button.disabled = true
  try {
    const res = await fetch(e.target.action, { method: 'POST', body: new URLSearchParams(new FormData(e.target)) })
    if (res.status >= 500) throw new Error('later')
    await show(res)
    $('.kapg-dock button')?.focus({ preventScroll: true })
  } catch (err) {
    button.disabled = false
    say('Rien n’a été modifié. Réessaie dans un moment.')
  }
  busy = false
})
document.addEventListener('input', search)
for (const kind of ['pointerdown', 'keydown']) document.addEventListener(kind, () => { const back = Date.now() - touched > STILL; touched = Date.now(); if (back) refresh() })
document.addEventListener('visibilitychange', () => { if (!document.hidden) { touched = Date.now(); refresh() } })
setInterval(refresh, EVERY)
paint()
$('.kapg-side [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
