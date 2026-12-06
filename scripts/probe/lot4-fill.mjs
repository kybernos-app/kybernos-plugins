// Lot 4 probe: a prototype of the "private fill" step Hands would run over raw CDP (no Playwright).
// It is the thing under test, not shipped code. One call = origin check + (optional) script pause + insert + submit.
import { sleep } from './lot4-lib.mjs'

// A page target with automatic attachment of cross-process frames (site isolation puts a cross-site iframe in its own target).
export async function openPage (cdp, url = 'about:blank') {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true })
  const pg = { cdp, targetId, sessionId, children: new Map() } // children: targetId(=frameId) -> sessionId
  cdp.on((m) => {
    if (m.method === 'Target.attachedToTarget' && m.sessionId === sessionId && m.params.targetInfo.type === 'iframe') {
      const cs = m.params.sessionId
      pg.children.set(m.params.targetInfo.targetId, cs)
      // child starts paused (waitForDebuggerOnStart): set it up, then let it run
      ;(async () => {
        try {
          await cdp.send('Page.enable', {}, cs)
          await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, cs)
          if (pg.paused) await cdp.send('Emulation.setScriptExecutionDisabled', { value: true }, cs)
          await cdp.send('Runtime.runIfWaitingForDebugger', {}, cs)
        } catch {}
      })()
    }
    if (m.method === 'Target.detachedFromTarget') for (const [k, v] of pg.children) if (v === m.params.sessionId) pg.children.delete(k)
  })
  await cdp.send('Page.enable', {}, sessionId)
  await cdp.send('Runtime.enable', {}, sessionId)
  await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sessionId)
  if (url !== 'about:blank') await goto(pg, url)
  return pg
}
export async function goto (pg, url) {
  const done = pg.cdp.waitFor((m) => m.sessionId === pg.sessionId && m.method === 'Page.loadEventFired', 15000)
  await pg.cdp.send('Page.navigate', { url }, pg.sessionId)
  await done
  await sleep(250) // let child frames attach
}

// Every frame, with the browser's own answer for its origin and its document id (loaderId).
// A frame that lives in its own target is described by that target's session (authoritative).
export async function frames (pg) {
  const out = new Map()
  const walk = (tree, sessionId) => {
    const f = tree.frame
    const cur = { id: f.id, parentId: f.parentId || null, url: f.url, origin: f.securityOrigin, loaderId: f.loaderId, sessionId }
    if (!out.has(f.id) || sessionId !== pg.sessionId) out.set(f.id, cur)
    for (const c of tree.childFrames || []) walk(c, sessionId)
  }
  walk((await pg.cdp.send('Page.getFrameTree', {}, pg.sessionId)).frameTree, pg.sessionId)
  for (const [, cs] of pg.children) { try { walk((await pg.cdp.send('Page.getFrameTree', {}, cs)).frameTree, cs) } catch {} }
  return [...out.values()]
}
const allSessions = (pg) => [pg.sessionId, ...pg.children.values()]
export async function setPaused (pg, on) {
  pg.paused = on
  for (const s of allSessions(pg)) { try { await pg.cdp.send('Emulation.setScriptExecutionDisabled', { value: on }, s) } catch {} }
}
async function isolatedWorld (pg, f) {
  const { executionContextId } = await pg.cdp.send('Page.createIsolatedWorld', { frameId: f.id, worldName: 'kb-hands' }, f.sessionId)
  return executionContextId
}
async function findIn (pg, f, selector) {
  const contextId = await isolatedWorld(pg, f)
  const r = await pg.cdp.send('Runtime.evaluate', { contextId, expression: `document.querySelector(${JSON.stringify(selector)})`, returnByValue: false }, f.sessionId)
  return r.result && r.result.objectId ? { objectId: r.result.objectId, contextId, frame: f } : null
}
// Run in the frame's isolated world, on the element: check the real origin of THAT document, then act, in one JS turn.
const call = (pg, hit, fn, args = []) => pg.cdp.send('Runtime.callFunctionOn', {
  objectId: hit.objectId, functionDeclaration: fn, arguments: args.map((value) => ({ value })), returnByValue: true
}, hit.frame.sessionId).then((r) => r.result.value)

const SET_FN = `function (bound, secret, mode) {
  if (location.origin !== bound) return { ok: false, why: 'origin', origin: location.origin }
  if (mode === 'set') { this.value = secret; return { ok: true, len: this.value.length } }
  this.focus(); if (document.activeElement !== this) return { ok: false, why: 'focus' }
  return { ok: true, focused: true }
}`
const CLEAR_FN = `function () { this.value = ''; return true }`
const SUBMIT_FN = `function () { const f = this.form; if (!f) return false; f.requestSubmit(); return true }`

// opts: { boundOrigin, fields: [{ selector, value }], submitFrom: selector of a field whose form is submitted,
//         mode: 'insert' (Input.insertText, trusted events) | 'set' (value set from the isolated world, no events),
//         pause: stop the page's scripts while the secret is in the page, waitMs }
export async function secureFill (pg, opts) {
  const { cdp } = pg
  const res = { ok: false }
  const before = await frames(pg)
  const idBefore = Object.fromEntries(before.map((f) => [f.id, f.loaderId]))
  // 1. where is each field, and what origin does the BROWSER say that frame has?
  const hits = []
  for (const fd of opts.fields) {
    let found = null; const wrong = []
    for (const f of before) {
      const h = await findIn(pg, f, fd.selector).catch(() => null)
      if (!h) continue
      if (f.origin === opts.boundOrigin) { found = h; break } else wrong.push(f.origin)
    }
    if (!found) return { ...res, reason: wrong.length ? 'origin_mismatch' : 'no_field', frameOrigins: wrong }
    hits.push({ fd, hit: found })
  }
  if (opts.delayAfterLocate) await sleep(opts.delayAfterLocate) // test hook: widen the window between the check and the write
  // 2. pause the page's own scripts (and any script the model injected) for the time the secret is in the page
  if (opts.pause) await setPaused(pg, true)
  try {
    // 3. insert; every insertion re-checks the live document origin in the same JS turn
    for (const { fd, hit } of hits) {
      const r = await call(pg, hit, SET_FN, [opts.boundOrigin, fd.value, opts.mode === 'set' ? 'set' : 'focus'])
      if (!r.ok) { await cleanup(pg, hits, opts); return { ...res, reason: 'origin_changed_' + r.why, liveOrigin: r.origin } }
      if (opts.mode !== 'set') await cdp.send('Input.insertText', { text: fd.value }, hit.frame.sessionId)
    }
    // 4. the document must still be the same one
    const mid = await frames(pg)
    const changed = mid.filter((f) => idBefore[f.id] !== undefined && idBefore[f.id] !== f.loaderId).map((f) => f.id)
    if (changed.length) { await cleanup(pg, hits, opts); return { ...res, reason: 'document_changed' } }
    // 5. submit in the same step, nothing returned to the model but a verdict
    const last = hits[hits.length - 1].hit
    const navP = cdp.waitFor((m) => m.sessionId === last.frame.sessionId && (m.method === 'Page.frameNavigated' || m.method === 'Page.navigatedWithinDocument'), opts.waitMs || 4000).then(() => true, () => false)
    if (opts.submit !== false) await call(pg, last, SUBMIT_FN)
    const navigated = opts.submit === false ? false : await navP
    if (opts.submit === false) { /* the caller owns the fields (test only) */ }
    else if (!navigated) await cleanup(pg, hits, opts)   // still on the page: wipe the fields before anything can read them
    else if (opts.pause) await setPaused(pg, false)      // a new document: scripts may run again
    const finalFrames = await frames(pg)
    return { ok: true, navigated, finalOrigin: (finalFrames.find((f) => !f.parentId) || {}).origin, documentChanged: finalFrames.some((f) => idBefore[f.id] !== undefined && idBefore[f.id] !== f.loaderId) }
  } catch (e) { await cleanup(pg, hits, opts).catch(() => {}); return { ...res, reason: 'error: ' + e.message } }
}
async function cleanup (pg, hits, opts) {
  for (const { hit } of hits) { try { await call(pg, hit, CLEAR_FN) } catch {} }
  if (opts.pause) await setPaused(pg, false)
}

// The model's side of the experiment: a main-world evaluation (what browser_evaluate does).
export async function mainEval (pg, expression) {
  const r = await pg.cdp.send('Runtime.evaluate', { expression, returnByValue: true }, pg.sessionId)
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''))
  return r.result.value
}
