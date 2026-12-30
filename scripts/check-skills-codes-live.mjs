// What the Skills screen says when the host half refuses, on the REAL GUI: a code in `error` becomes a sentence in the screen's language.
//
//   node scripts/check-skills-codes-live.mjs
//
// Two renderings: the kybernos-skills client page (.kbs-root, legacy fallback) and the kybernos-db module screen screens/skills.html in an iframe.
// In the first the faked route (GET /kybernos-skills/skills) feeds the catalogue call; in the second the screen reads GET /kybernos-skills/app/list
// and words the same codes with its own dictionary (SAY of kybernos-db/screens/skills.js). What is faked: ONE answer, that read route.
// The language is NOT changed (that would write the user's settings): the check reads which one the GUI is in and expects the sentence of that language.
// Exit 0 all good, 1 a check failed, 3 not run (no GUI).
import { openLivePage, waitFor } from './live-page.mjs'
import { swapBundles } from './lib-bundle-swap.mjs'
import { openSkillsScreen, skillsDocument } from './lib-skills-screen-live.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// The legacy page opens on Featured; the catalogue of the user's own skills (and the refusals of its host route) belong to the Yours segment.
const openYours = async (page, waitFor) => {
  await waitFor(page, "!!document.querySelector('.kbsub-group [role=tab]')", 20000)
  // Pressed until it is the selected segment: the page may still be settling (it picks its first tab when its lists arrive) and take an early click back.
  for (let i = 0; i < 40; i += 1) {
    const on = (await page.evalJs("(() => { const t = Array.from(document.querySelectorAll('.kbsub-group [role=tab]')).find((b) => /^Yours/.test(b.innerText.trim())); if (!t) return false; if (t.getAttribute('aria-selected') === 'true') return true; t.click(); return false })()")).val
    if (on === true) return
    await sleep(250)
  }
}
let pass = 0
let fail = 0
const check = (label, ok, detail) => {
  if (ok) { pass += 1; console.log('  ✓ ' + label) } else { fail += 1; console.log('  ✗ ' + label + (detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 300))) }
}

const live = await openLivePage().catch((e) => { console.error('○ not run: ' + e.message); process.exit(3) })
const { page } = live
const errors = []
try {
  await page.send('Runtime.enable', {})
  page.on('Runtime.exceptionThrown', (p) => errors.push(String((p.exceptionDetails && p.exceptionDetails.exception && p.exceptionDetails.exception.description) || 'exception').slice(0, 200)))

  const fx = { answer: null, calls: 0, path: '/kybernos-skills/skills' }
  page.on('Fetch.requestPaused', (p) => {
    if (p.responseStatusCode !== undefined) return   // the bundle swap's business
    const path = p.request.url.split('?')[0]
    if (!path.endsWith(fx.path) || fx.answer === null) { page.send('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {}); return }
    fx.calls += 1
    page.send('Fetch.fulfillRequest', {
      requestId: p.requestId, responseCode: 200,
      responseHeaders: [{ name: 'content-type', value: 'application/json' }],
      body: Buffer.from(JSON.stringify(fx.answer), 'utf8').toString('base64')
    }).catch(() => {})
  })
  const swap = await swapBundles(page, [{ name: 'kybernos-skills' }], { extraPatterns: [{ urlPattern: '*kybernos-skills/*', requestStage: 'Request' }] })

  // First load: which rendering does this instance draw? It fixes the route to fake and the expected wording.
  await page.send('Page.reload', { ignoreCache: true })
  await sleep(2500)
  await waitFor(page, 'document.body && document.body.innerText.length > 80', 30000)
  const firstKind = await openSkillsScreen(page, 20000)
  if (firstKind === null) { check('the Skills page opens', false, 'neither .kbs-root nor the kybernos-db skills iframe was found'); throw new Error('Skills page did not open') }
  const kind = firstKind
  fx.path = kind === 'iframe' ? '/kybernos-skills/app/list' : '/kybernos-skills/skills'
  console.log('Skills rendering: ' + kind + (kind === 'iframe' ? ' (kybernos-db screens/skills.html)' : ' (kybernos-skills client)'))

  const show = async (answer) => {
    fx.answer = answer
    fx.calls = 0
    await page.send('Page.reload', { ignoreCache: true })
    await sleep(2500)
    await waitFor(page, 'document.body && document.body.innerText.length > 80', 30000)
    await openSkillsScreen(page, 20000)
    if (kind === 'legacy') {
      await openYours(page, waitFor)
      for (let i = 0; i < 80 && fx.calls === 0; i += 1) await sleep(250)
      await page.evalJs('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 150))))')
      return (await page.evalJs("(document.querySelector('.kbs-root') || document.body).innerText")).val || ''
    }
    for (let i = 0; i < 80 && fx.calls === 0; i += 1) await sleep(250)
    await sleep(300)
    return (await page.evalJs(`(() => { const D = ${skillsDocument('iframe')}; return D && D.body ? (D.body.innerText || '') : '' })()`)).val || ''
  }

  console.log('Host refusals — this checkout\'s client in the real GUI, one faked answer')
  const first = await show({ ok: false, error: 'index_unavailable', http: 503 })
  check('the client was found in the served bundle and swapped', swap.report().every((r) => r.replaced === true), swap.report())
  check('the faked route was asked for', fx.calls > 0, fx.calls)
  const lang = (await page.evalJs("String(document.documentElement.lang || '').slice(0, 2).toLowerCase()")).val
  const en = lang === 'en'
  console.log('  (the GUI is in ' + (en ? 'English' : 'French') + ')')

  const cases = [
    { name: 'a code with facts', answer: { ok: false, error: 'index_unavailable', http: 503 },
      legacy: { fr: 'L’index n’a pas répondu (HTTP 503).', en: 'The index did not answer (HTTP 503).' },
      iframe: { fr: 'L’index public n’a pas répondu.', en: 'The public index did not answer.' } },
    { name: 'a code with the relay\'s own words', answer: { ok: false, error: 'index_unavailable', http: 502, detail: 'relay down' },
      legacy: { fr: 'L’index n’a pas répondu (HTTP 502). — relay down', en: 'The index did not answer (HTTP 502). — relay down' },
      iframe: { fr: 'L’index public n’a pas répondu.', en: 'The public index did not answer.' } },
    { name: 'a refused folder', answer: { ok: false, error: 'root_not_allowed' },
      legacy: { fr: 'Ce dossier n’est pas l’un de vos dossiers de skills modifiables.', en: 'That folder is not one of your writable skills folders.' },
      iframe: { fr: 'Ce dossier n’est pas l’un de tes dossiers de skills.', en: 'That folder is not one of your skills folders.' } }
  ]
  for (const c of cases) {
    const text = c.name === cases[0].name ? first : await show(c.answer)
    const want = en ? c[kind].en : c[kind].fr
    check(c.name + ': the screen says "' + want + '"', text.includes(want), text.slice(0, 300))
    check(c.name + ': the code itself is not shown', text.includes(c.answer.error) === false, c.answer.error)
  }
  const unknown = await show({ ok: false, error: 'a_word_nobody_planned' })
  check('a code with no sentence is shown as it came, not hidden', unknown.includes('a_word_nobody_planned'), unknown.slice(0, 300))
  const old = await show({ ok: false, error: 'requete impossible' })
  check('an answer in French from a host that was not restarted is shown as it came', old.includes('requete impossible'), old.slice(0, 300))
  const none = await show({ ok: false })
  check('no error at all falls back to the screen\'s own sentence', none.length > 0 && none.includes('undefined') === false, none.slice(0, 300))
  check('no script error was thrown during the run', errors.length === 0, errors)
} catch (e) {
  fail += 1
  console.log('  ✗ the check stopped: ' + (e && e.message ? e.message : e))
} finally {
  await live.close()
}
console.log('\n' + pass + ' checks passed' + (fail > 0 ? ', ' + fail + ' FAILED' : ''))
process.exit(fail === 0 ? 0 : 1)
