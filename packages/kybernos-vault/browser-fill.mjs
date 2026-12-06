// kybernos-vault — the PRIVATE FILL: a login typed into a page of the dedicated Chrome without the model being able to see or catch the value (lot 4).
// Built over raw CDP (browser-cdp.mjs). Every property was measured on fixtures first: docs/dev/vault-and-payments/lot4-browser-probe.md (S3-S10), kept as tests in test-browser-fill.mjs.
//
//   privateFill(pg, { origins, username?, password? | values(), submitWaitMs?, navWaitMs? }) -> { ok: true, navigated, finalOrigin, documentChanged, stage }
//                                                                                  | { ok: false, reason, message }          (nothing was typed, or what was typed is wiped)
//   `pg` comes from `openPage(cdp, targetId)`. `origins` are the sites the entry is saved for (the same rule as the checker: exact origin, `www` and the bare domain are one site).
//
// What it does, in this order:
//   1. every frame, with the origin THE BROWSER says it has (`Page.getFrameTree`, a cross-origin frame is its own target), and its document id (`loaderId`);
//   2. in each frame whose origin is one of the entry's sites, in an ISOLATED WORLD of ours (the page's scripts cannot see its objects, its prototypes or its events), find the form:
//      exactly one visible password field in a `<form>` that is sent with POST, to one of the entry's sites, in this window (a GET form would put the password in the address; a
//      form the page's own script must send is refused, see below). A step that asks only for the user name is filled the same way (`stage: 'username'`);
//   3. wait up to `submitWaitMs` (30 s) for a disabled submit button to be enabled by the page itself; never force it;
//   4. PAUSE the page's scripts (`Emulation.setScriptExecutionDisabled`) in every frame, so nothing the model put in the page can run while the value is there;
//   5. in ONE turn of the isolated world: check `location.origin` again, set the values (no key, input or focus event fires), `requestSubmit()` the form: the browser posts it natively;
//   6. wait for the frame to load a new document (its `loaderId` changes). If it did not (a wrong password the page answers in place, a script that stops the form), the fields are
//      WIPED before the scripts run again, and the answer says « stayed on the page »;
//   7. scripts resume. The answer is only `{ ok, navigated, finalOrigin, documentChanged, stage }`: no text, no value, no page content.
// A login whose page has no `<form>` (a click handler that calls fetch) cannot be sent while the page's scripts are paused: it is refused with a plain message (no_form).
import { randomBytes } from 'node:crypto'
import { CdpError } from './browser-cdp.mjs'

/** The name of the isolated world Hands works in. Chrome gives a world with an existing name to whoever asks for it, so the name is random for each Hands process (the relay hides it from the model). */
export const HANDS_WORLD_PREFIX = 'kb-hands-'
export const HANDS_WORLD = HANDS_WORLD_PREFIX + randomBytes(8).toString('hex')
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const fail = (reason, message, extra = {}) => ({ ok: false, reason, message, ...extra })

/** The plain sentence of each refusal (the model reads it; the owner sees it in the journal). */
export const MESSAGES = Object.freeze({
  no_page: 'No page is open in the browser for this site. Open the sign-in page first, then try again.',
  no_form: 'This page has no sign-in form the vault can send without running the page\'s own scripts (the login is done by a script of the page). The owner can sign in themselves from Settings › Vault › Browser.',
  origin_mismatch: 'The sign-in field is on a different website than the one this entry is saved for. Nothing was typed.',
  form_not_post: 'The sign-in form would put the password in the address (it is not sent with POST). Nothing was typed.',
  action_origin: 'The sign-in form sends its data to a website this entry is not saved for. Nothing was typed.',
  form_target: 'The sign-in form opens its answer in another window, which the vault cannot follow. Nothing was typed.',
  several_password_fields: 'The form has several password fields (a registration or a password change, not a sign-in). Nothing was typed.',
  submit_disabled: 'The page keeps its sign-in button disabled (it needs its own scripts to enable it). Nothing was typed.',
  document_changed: 'The page changed while the vault was about to type. Nothing was typed; try again.',
  origin_changed: 'The page changed website while the vault was about to type. Nothing was typed.',
  no_field: 'The vault found no sign-in field on this page.',
  nothing_to_fill: 'This entry has no value for the field the page asks for.',
  error: 'The page could not be driven, so the sign-in may or may not have been sent. Check the result before trying again.'
})
const refuse = (reason, extra) => fail(reason, MESSAGES[reason] ?? MESSAGES.error, extra)

// ── origins ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The origins a page may have for an entry saved for `saved`: the saved ones, and the `www`/bare-domain twin on the same protocol and port (vault-origin.mjs's rule, as a list of exact strings). */
export function acceptableOrigins (saved) {
  const out = new Set()
  for (const s of saved ?? []) {
    let u
    try { u = new URL(s) } catch (e) { continue }
    out.add(u.origin)
    const host = u.hostname
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[') || !host.includes('.') || host === 'localhost') continue
    const twin = host.startsWith('www.') ? host.slice(4) : 'www.' + host
    if (twin.includes('.')) out.add(u.protocol + '//' + twin + (u.port !== '' ? ':' + u.port : ''))
  }
  return [...out]
}

// ── the page and its frames ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * A session on a page target of ours, with its cross-process frames attached (a cross-site iframe is a target of its own): `{ cdp, targetId, sessionId, children, paused, detach() }`.
 * A child starts paused (`waitForDebuggerOnStart`): it is set up, then let run.
 */
export async function openPage (cdp, targetId) {
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true })
  const pg = { cdp, targetId, sessionId, children: new Map(), paused: false, ready: [] }
  const off = cdp.on((m) => {
    if (m.method === 'Target.attachedToTarget' && m.sessionId === sessionId && m.params.targetInfo.type === 'iframe') {
      const cs = m.params.sessionId
      pg.children.set(m.params.targetInfo.targetId, cs)
      pg.ready.push((async () => {
        try {
          await cdp.send('Page.enable', {}, cs)
          await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, cs)
          if (pg.paused) await cdp.send('Emulation.setScriptExecutionDisabled', { value: true }, cs)
        } catch (e) { /* the frame went away */ } finally { await cdp.send('Runtime.runIfWaitingForDebugger', {}, cs).catch(() => {}) }
      })())
    }
    if (m.method === 'Target.detachedFromTarget') for (const [k, v] of pg.children) if (v === m.params.sessionId) pg.children.delete(k)
  })
  pg.detach = async () => { off(); try { await cdp.send('Target.detachFromTarget', { sessionId }) } catch (e) { /* gone */ } }
  await cdp.send('Page.enable', {}, sessionId)
  await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sessionId)
  await settle(pg)
  return pg
}

/** Wait until the frames that were being attached are set up (a short pause lets a late one announce itself first). */
export async function settle (pg) {
  await sleep(150)
  for (let i = 0; i < 5 && pg.ready.length > 0; i++) await Promise.all(pg.ready.splice(0))
}

/** Every frame, with the browser's own answer for its origin and its document id (`loaderId`). A frame that lives in its own target is described by that target's session. */
export async function frames (pg) {
  const out = new Map()
  const walk = (tree, sessionId) => {
    const f = tree.frame
    const cur = { id: f.id, parentId: f.parentId || null, url: f.url, origin: f.securityOrigin, loaderId: f.loaderId, sessionId }
    if (!out.has(f.id) || sessionId !== pg.sessionId) out.set(f.id, cur)
    for (const c of tree.childFrames || []) walk(c, sessionId)
  }
  walk((await pg.cdp.send('Page.getFrameTree', {}, pg.sessionId)).frameTree, pg.sessionId)
  for (const [, cs] of pg.children) { try { walk((await pg.cdp.send('Page.getFrameTree', {}, cs)).frameTree, cs) } catch (e) { /* a frame that left */ } }
  return [...out.values()]
}

const allSessions = (pg) => [pg.sessionId, ...pg.children.values()]

/** Stop (or resume) the page's own scripts in every frame: what the model put in a page cannot run while a value is in it. */
export async function setPaused (pg, on) {
  pg.paused = on
  for (const s of allSessions(pg)) { try { await pg.cdp.send('Emulation.setScriptExecutionDisabled', { value: on }, s) } catch (e) { /* a frame that left */ } }
}

/** Navigate to an address. A reload after a form was posted must be a navigation, never `Page.reload` (which sends the POST again). */
export async function navigate (pg, url, waitMs = 15_000) {
  const done = pg.cdp.waitFor((m) => m.sessionId === pg.sessionId && m.method === 'Page.loadEventFired', waitMs).catch(() => null)
  await pg.cdp.send('Page.navigate', { url }, pg.sessionId)
  await done
  await settle(pg)
}
export async function reloadByNavigation (pg) {
  const hist = await pg.cdp.send('Page.getNavigationHistory', {}, pg.sessionId)
  await navigate(pg, hist.entries[hist.currentIndex].url)
}

// ── what runs inside the page, in our isolated world ────────────────────────────────────────────────────────────────────────────────────

export async function isolatedWorld (pg, f) {
  const { executionContextId } = await pg.cdp.send('Page.createIsolatedWorld', { frameId: f.id, worldName: HANDS_WORLD }, f.sessionId)
  return executionContextId
}
export const evalIn = async (pg, f, contextId, expression) => {
  const r = await pg.cdp.send('Runtime.evaluate', { contextId, expression, returnByValue: true }, f.sessionId)
  if (r.exceptionDetails) throw new CdpError('The page script failed: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text), 'page_error')
  return r.result.value
}

// The helpers are plain text because they are run in the page's isolated world. The page's own (main world) scripts and prototypes are not reachable from here.
export const PAGE_LIB = `
const deepAll = (root, sel, out = []) => { for (const e of root.querySelectorAll(sel)) out.push(e); for (const h of root.querySelectorAll('*')) if (h.shadowRoot) deepAll(h.shadowRoot, sel, out); return out };
const visible = (e) => { if (e.disabled || e.readOnly || e.type === 'hidden') return false; if (!e.getClientRects().length) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' };
const attr = (e, n) => Element.prototype.getAttribute.call(e, n);
const formProblem = (form, accepted) => {
  if ((attr(form, 'method') || 'get').toLowerCase() !== 'post') return 'form_not_post';
  const t = (attr(form, 'target') || '_self').toLowerCase();
  if (t !== '_self' && t !== '') return 'form_target';
  let o; try { o = new URL(attr(form, 'action') || location.href, document.baseURI).origin } catch (e) { return 'action_origin' }
  return accepted.includes(o) ? null : 'action_origin';
};
const submitOf = (form) => form.querySelector('button[type=submit], input[type=submit], button:not([type])');
`

const LOCATE = (accepted) => `(() => { ${PAGE_LIB}
  const accepted = ${JSON.stringify(accepted)};
  if (!accepted.includes(location.origin)) return { kind: 'origin', origin: location.origin };
  const pws = deepAll(document, 'input[type=password]').filter(visible);
  let target = null, kind = 'none';
  if (pws.length > 0) {
    const forms = new Set(pws.map((p) => p.form));
    if (pws.length > 1 && forms.size === 1) return { kind: 'several_password_fields' };
    if (pws.length > 1) return { kind: 'several_password_fields' };
    const pw = pws[0], form = pw.form;
    if (!form) return { kind: 'no_form' };
    const ins = Array.from(form.querySelectorAll('input')).filter((i) => visible(i) && /^(text|email|tel|)$/i.test(attr(i, 'type') || '') && (pw.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_PRECEDING));
    target = { pw, user: ins.length ? ins[ins.length - 1] : null, form }; kind = 'login';
  } else {
    const cands = deepAll(document, 'input').filter((i) => visible(i) && /^(text|email|tel|)$/i.test(attr(i, 'type') || '') && (/(^|\\s)(username|email)(\\s|$)/i.test(attr(i, 'autocomplete') || '') || /user|login|email|ident|account/i.test(attr(i, 'name') || attr(i, 'id') || '')));
    const forms = new Set(cands.map((i) => i.form));
    if (cands.length === 1 && cands[0].form) { target = { pw: null, user: cands[0], form: cands[0].form }; kind = 'username' }
    else if (cands.length >= 1 && forms.size === 1 && !cands[0].form) return { kind: 'no_form' };
    else if (cands.length === 0 && document.querySelector('input,button')) return { kind: 'none' };
  }
  if (target === null) return { kind: 'none' };
  const problem = formProblem(target.form, accepted);
  if (problem) return { kind: problem };
  globalThis.__kb = target;
  const sub = submitOf(target.form);
  return { kind, hasUser: !!target.user, submitDisabled: !!(sub && sub.disabled) };
})()`

const SUBMIT_STATE = `(() => { const t = globalThis.__kb; if (!t) return 'gone'; ${PAGE_LIB} const s = submitOf(t.form); return s && s.disabled ? 'disabled' : 'ready' })()`

// One turn: origin again, values, submit. The page's scripts are paused: nothing runs between these lines but this.
const WRITE = (accepted, username, password) => `(() => { ${PAGE_LIB}
  const accepted = ${JSON.stringify(accepted)};
  if (!accepted.includes(location.origin)) return { ok: false, why: 'origin_changed' };
  const t = globalThis.__kb; if (!t || !t.form.isConnected) return { ok: false, why: 'document_changed' };
  if (t.pw && ${JSON.stringify(password !== undefined)}) t.pw.value = ${JSON.stringify(password ?? '')};
  if (t.user && ${JSON.stringify(username !== undefined)}) t.user.value = ${JSON.stringify(username ?? '')};
  HTMLFormElement.prototype.requestSubmit.call(t.form);
  return { ok: true };
})()`

const CLEAR = `(() => { const t = globalThis.__kb; if (!t) return false; if (t.pw) t.pw.value = ''; if (t.user) t.user.value = ''; return true })()`

// ── the private fill ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const PROBLEM_KINDS = new Set(['no_form', 'form_not_post', 'action_origin', 'form_target', 'several_password_fields'])

/** See the header. `username` / `password`: the values (strings) or undefined; a login with neither is `nothing_to_fill`. */
export async function privateFill (pg, { origins, username, password, values, submitWaitMs = 30_000, navWaitMs = 10_000, _afterLocate } = {}) {
  const { cdp } = pg
  const accepted = acceptableOrigins(origins)
  if (accepted.length === 0) return refuse('origin_mismatch')
  let before
  try { before = await frames(pg) } catch (e) { return refuse('error') }
  const idBefore = new Map(before.map((f) => [f.id, f.loaderId]))

  // 1-2. where is the form, in a frame the browser says belongs to the entry's sites?
  let hit = null
  const problems = []
  let foreign = false
  for (const f of before) {
    let contextId
    try { contextId = await isolatedWorld(pg, f) } catch (e) { continue }
    let found
    try { found = await evalIn(pg, f, contextId, LOCATE(accepted)) } catch (e) { continue }
    if (found.kind === 'origin') {
      // A frame of another website with a password field: say so, but never type there.
      try { if (await evalIn(pg, f, contextId, `!!document.querySelector('input[type=password]')`)) foreign = true } catch (e) { /* ignore */ }
      continue
    }
    if (found.kind === 'login' || found.kind === 'username') { if (hit === null || (hit.found.kind === 'username' && found.kind === 'login')) hit = { f, contextId, found } } else if (PROBLEM_KINDS.has(found.kind)) problems.push(found.kind)
  }
  if (hit === null) return refuse(problems[0] ?? (foreign ? 'origin_mismatch' : 'no_field'))
  const stage = hit.found.kind
  const { f, contextId } = hit

  if (typeof _afterLocate === 'function') await _afterLocate() // a test seam: widens the window between the examination and the write

  // 3. a disabled submit is waited for with the page running and nothing in it, never forced
  if (hit.found.submitDisabled) {
    const until = Date.now() + submitWaitMs
    let state = 'disabled'
    while (state === 'disabled' && Date.now() < until) {
      await sleep(Math.min(250, Math.max(10, until - Date.now())))
      try { state = await evalIn(pg, f, contextId, SUBMIT_STATE) } catch (e) { return refuse('document_changed') }
    }
    if (state === 'gone') return refuse('document_changed')
    if (state === 'disabled') return refuse('submit_disabled')
  }

  // the document must still be the one that was examined
  const now0 = (await frames(pg)).find((x) => x.id === f.id)
  if (now0 === undefined || now0.loaderId !== f.loaderId) return refuse('document_changed')

  // The values are asked for only now that the page has passed every check (a refusal above opened nothing of the vault): `values()` gives `{ username, password }`.
  if (typeof values === 'function') { const v = await values(); username = v?.username; password = v?.password }
  if ((stage === 'login' && password === undefined) || (stage === 'username' && username === undefined)) return refuse('nothing_to_fill')

  // 4-7. pause, write and submit in one turn, wait for a new document, wipe if there is none, resume
  await setPaused(pg, true)
  try {
    let wrote
    try { wrote = await evalIn(pg, f, contextId, WRITE(accepted, username, stage === 'login' ? password : undefined)) } catch (e) { await wipe(pg, f, contextId); return refuse('document_changed') }
    if (!wrote.ok) { await wipe(pg, f, contextId); return refuse(wrote.why) }
    const until = Date.now() + navWaitMs
    let changed = false
    while (!changed && Date.now() < until) {
      await sleep(100)
      const cur = (await frames(pg).catch(() => [])).find((x) => x.id === f.id)
      changed = cur !== undefined && cur.loaderId !== f.loaderId
    }
    if (!changed) await wipe(pg, f, contextId)
    const after = await frames(pg).catch(() => [])
    const top = after.find((x) => x.parentId === null) ?? after[0]
    return {
      ok: true, stage, navigated: changed, finalOrigin: top?.origin ?? null,
      documentChanged: after.some((x) => idBefore.has(x.id) && idBefore.get(x.id) !== x.loaderId)
    }
  } catch (e) {
    await wipe(pg, f, contextId)
    return refuse('error')
  } finally {
    await setPaused(pg, false).catch(() => {})
  }
}

async function wipe (pg, f, contextId) { try { await evalIn(pg, f, contextId, CLEAR) } catch (e) { /* the document is gone: so is the value */ } }

// ── choosing the page ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const originOf = (url) => { try { const u = new URL(url); return u.origin } catch (e) { return null } }

/**
 * The page to fill: with `url`, the open page that already shows it, else an open page of the same site navigated to it, else the blank tab, else a new page; without `url`, the last open page whose origin
 * is one of the entry's sites. Resolves to `{ targetId }` or `{ reason: 'no_page' }`.
 */
export async function pickPage (cdp, { origins, url } = {}) {
  const accepted = acceptableOrigins(origins)
  const { targetInfos } = await cdp.send('Target.getTargets')
  const pages = targetInfos.filter((t) => t.type === 'page')
  if (typeof url === 'string' && url !== '') {
    const same = pages.filter((t) => t.url.split('#')[0] === url.split('#')[0])
    if (same.length > 0) return { targetId: same[same.length - 1].targetId, navigated: false }
    const site = pages.filter((t) => accepted.includes(originOf(t.url)))
    if (site.length > 0) return { targetId: site[site.length - 1].targetId, navigated: true, url }
    // The model's driver takes the FIRST page it sees as its current tab and keeps it until that tab closes: a second tab next to the blank one would leave the model looking at
    // the empty page. So the blank tab the browser started with is used, and a new tab only when there is none.
    const blank = pages.find((t) => t.url === 'about:blank')
    if (blank !== undefined) return { targetId: blank.targetId, navigated: true, url }
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' })
    return { targetId, navigated: true, url }
  }
  const site = pages.filter((t) => accepted.includes(originOf(t.url)))
  if (site.length === 0) return { reason: 'no_page' }
  return { targetId: site[site.length - 1].targetId, navigated: false }
}

// ── what the owner typed (the « save this login » of a window the owner signed in by hand) ───────────────────────────────────────────────

const CAPTURE = `(() => { ${PAGE_LIB}
  const pws = deepAll(document, 'input[type=password]').filter((p) => !p.disabled && p.getClientRects().length > 0 && p.value !== '');
  if (pws.length !== 1) return { count: pws.length };
  const pw = pws[0], form = pw.form;
  const scope = form || document;
  const ins = Array.from(scope.querySelectorAll('input')).filter((i) => visible(i) && /^(text|email|tel|)$/i.test(attr(i, 'type') || '') && (pw.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_PRECEDING));
  return { count: 1, origin: location.origin, username: ins.length ? ins[ins.length - 1].value : '', password: pw.value };
})()`

/**
 * What a person typed into a page of the dedicated browser, read INSIDE Hands: `{ origin, username, password }` (origin from the browser's own frame tree, never the page's claim),
 * or `{ reason }`: `nothing_typed` (no password field holds a value) or `several_password_fields`. The values go nowhere but into the vault entry Hands is about to make.
 */
export async function captureLogin (pg) {
  for (const f of await frames(pg)) {
    let contextId
    try { contextId = await isolatedWorld(pg, f) } catch (e) { continue }
    let r
    try { r = await evalIn(pg, f, contextId, CAPTURE) } catch (e) { continue }
    if (r.count === 1 && f.origin === r.origin) return { origin: r.origin, username: r.username, password: r.password }
    if (r.count > 1) return { reason: 'several_password_fields' }
  }
  return { reason: 'nothing_typed' }
}
