// ── « Kaby needs your answer », « Kaby has answered »: the host's half of the Android app's notifications ──
//
// The app gives its notification address to the page, and the page gives it here with each sign of presence (`POST /kybernos-mobile/phone`: from the cloud computer's own page, or through the phone link).
// This half keeps the addresses (one small file of this computer), knows which chats the phone has looked at, and when one of them asks something or finishes an answer WHILE NOBODY LOOKS at it on the
// phone, asks the server to send one of two fixed sentences. No word of a chat, no name, no number ever leaves here: the server is told `{ token, kind, lang }` and nothing else.
//
// Presence: a page in front says so every 15 s, and says when it leaves. A phone that freezes the page says nothing at all, so a sign older than 30 s is nobody. Pure: index.js gives it the file, the
// clock, the timers and the way to the server.
export const PHONE_ROUTE = '/kybernos-mobile/phone'
export const PRESENT_MS = 30000
export const ASK_GRACE_MS = 3000
const KEEP_MS = 60 * 24 * 3600 * 1000
const MAX_PHONES = 5
const MAX_CHATS = 60
const POLL_MS = 5000
const TOKEN = /^[A-Za-z0-9_:-]{20,1024}$/u
const CHAT = /^[A-Za-z0-9_.-]{1,120}$/u
const isObj = (v) => v !== null && typeof v === 'object' && Array.isArray(v) === false

/** What a page may say: `{ token, lang, visible, session }`, or null when it is not that. `token: null` with `off: true` forgets this phone. */
export const readHello = (b) => {
  if (!isObj(b) || typeof b.token !== 'string' || !TOKEN.test(b.token)) return null
  return { token: b.token, lang: b.lang === 'fr' ? 'fr' : 'en', visible: b.visible === true, off: b.off === true, session: typeof b.session === 'string' && CHAT.test(b.session) ? b.session : null }
}

/**
 * @param io { load(): string|null, save(text), send(body): Promise<{status, body}>, waits(sessionId): boolean, now(), setTimeout, clearTimeout }
 */
export function createNotifier (io) {
  const now = io.now ?? (() => Date.now())
  const later = (f, ms) => { const t = (io.setTimeout ?? setTimeout)(f, ms); try { t.unref() } catch (e) { /* a test's */ } return t }
  const drop = io.clearTimeout ?? clearTimeout
  let phones = []
  try { const d = JSON.parse(io.load() ?? ''); phones = (Array.isArray(d.phones) ? d.phones : []).filter((p) => isObj(p) && TOKEN.test(String(p.token)) && now() - p.at < KEEP_MS).slice(0, MAX_PHONES).map((p) => ({ token: p.token, lang: p.lang === 'fr' ? 'fr' : 'en', linked: p.linked === true, at: p.at })) } catch (e) { phones = [] }
  const save = () => { try { io.save(JSON.stringify({ version: 1, phones })) } catch (e) { /* known until the next start */ } }
  const seen = new Map() // token -> { at, visible }
  const chats = new Map() // the chats a phone looked at -> when
  const running = new Set() // of those, the ones with a turn going
  const pending = new Map() // chat:kind -> timer
  const asked = new Set() // the chats already told to wait for an answer, until the question is gone
  let poll = null

  const lookedAt = (token) => { const s = seen.get(token); return s !== undefined && s.visible && now() - s.at < PRESENT_MS ? s.at : null }
  const cancel = (key) => { const t = pending.get(key); if (t !== undefined) { drop(t); pending.delete(key) } }
  const sendAll = async (kind) => {
    for (const p of phones.slice()) {
      if (lookedAt(p.token) !== null) continue
      try {
        const r = await io.send({ token: p.token, kind, lang: p.lang })
        if (r !== null && r !== undefined && r.status === 200 && isObj(r.body) && r.body.result === 'gone') { phones = phones.filter((x) => x.token !== p.token); save() }
      } catch (e) { /* a notification is only a help */ }
    }
  }
  /** Sends once nobody is looking: at once, or when the last sign of presence has run out with no newer one (a frozen page). A page that speaks in between was there: nothing is sent. */
  const tell = (chat, kind, wait = 0) => {
    const key = chat + ':' + kind
    cancel(key)
    const since = Math.max(0, ...phones.map((p) => lookedAt(p.token) ?? 0))
    const delay = since === 0 ? wait : Math.max(wait, since + PRESENT_MS - now() + 50)
    pending.set(key, later(() => { pending.delete(key); void sendAll(kind) }, delay))
  }
  const ask = (chat) => { if (asked.has(chat)) return; asked.add(chat); tell(chat, 'approval', ASK_GRACE_MS) }
  const answered = (chat) => { asked.delete(chat); cancel(chat + ':approval') }
  // Kaby's own questions (a connected app, under Full access) are no event of the engine: while a watched chat works, the cloud half is asked whether it waits.
  const look = () => {
    poll = null
    for (const chat of running) { let w = false; try { w = io.waits(chat) === true } catch (e) { w = false } if (w) ask(chat); else if (asked.has(chat) && !engineAsks.has(chat)) answered(chat) }
    if (running.size > 0) poll = later(look, POLL_MS)
  }
  const engineAsks = new Set()

  return {
    phones: () => phones.length,
    hello (h, linked) {
      if (h.off) { const n = phones.length; phones = phones.filter((p) => p.token !== h.token); seen.delete(h.token); if (n !== phones.length) save(); return }
      const old = phones.find((p) => p.token === h.token)
      if (old === undefined || old.lang !== h.lang || old.linked !== linked || now() - old.at > 24 * 3600 * 1000) {
        phones = [{ token: h.token, lang: h.lang, linked, at: now() }, ...phones.filter((p) => p.token !== h.token)].slice(0, MAX_PHONES)
        save()
      }
      seen.set(h.token, { at: now(), visible: h.visible })
      if (h.session !== null) {
        chats.delete(h.session); chats.set(h.session, now())
        if (chats.size > MAX_CHATS) { const first = chats.keys().next().value; chats.delete(first); running.delete(first) }
        // What this chat had to say has just been seen.
        if (h.visible) { cancel(h.session + ':reply'); cancel(h.session + ':approval') }
      }
    },
    /** One event of a chat's log. `root` is the chat itself (a helper's question is asked in its chat), `own` whether the event is the chat's and not a helper's. */
    event (root, own, event) {
      if (phones.length === 0 || !isObj(event)) return
      if (event.type === 'turn/start' && own) { running.add(root); cancel(root + ':reply'); if (chats.has(root) && poll === null) poll = later(look, POLL_MS) } else if (event.type === 'turn/end' && own) {
        running.delete(root); engineAsks.delete(root); answered(root)
        const kind = isObj(event.data) && isObj(event.data.reason) ? event.data.reason.kind : ''
        // Stopped by the person: they know. (`stop` is the engine's word for an answer that ended by itself.)
        if (chats.has(root) && !['aborted', 'interrupted', 'cancelled', 'user', 'tool-calls'].includes(kind)) tell(root, 'reply')
      } else if (event.type === 'approval/asked' && chats.has(root)) { engineAsks.add(root); ask(root) } else if (event.type === 'approval/decided') { engineAsks.delete(root); answered(root) }
    },
    /** A linked phone was removed on this computer: its address goes with it. Another one says itself again at its next sign of presence. */
    forgetLinked () { const n = phones.length; phones = phones.filter((p) => !p.linked); if (n !== phones.length) save() },
    stop () { for (const t of pending.values()) drop(t); pending.clear(); if (poll !== null) drop(poll); poll = null },
  }
}
