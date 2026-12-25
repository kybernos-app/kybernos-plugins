// The modules that are not built yet, as mock-ups to click through (launcher/demo/): their names, their icons, and the frame they run in.
// A mock-up saves nothing and reaches nothing: its frame has no origin, and its policy lets no request out.
import { FRAME_AGENT } from './comments.js'

const BASE = '/kybernos-technique/launcher/demo/'
export const DEMOS = Object.freeze([
  { id: 'projects', page: 'Projets', en: 'Project', fr: 'Projets', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M9 35l26-14 28 14v14L36 64 9 49" fill="#2643b6"></path><path d="M9 34l27-14 27 14-27 15" fill="#438fff"></path><path d="M9 19L36 5l27 14v10L36 44 9 29" fill="#2860df"></path><path d="M9 19L36 5l27 14-27 15" fill="#48c9ff"></path><path d="M26 19l7 4 13-7" fill="none" stroke="white" stroke-width="4" stroke-linecap="round"></path></svg>' },
  { id: 'discussions', page: 'Discussions', en: 'Discussions', fr: 'Discussions', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M6 16q0-9 9-9h30q9 0 9 9v16q0 9-9 9H27L14 52V41q-8 0-8-9Z" fill="#9042ab"></path><path d="M26 35q0-8 8-8h24q8 0 8 8v14q0 8-8 8v10L46 57H34q-8 0-8-8Z" fill="#ffb132"></path><circle cx="38" cy="42" r="3.200" fill="#fff"></circle><circle cx="46" cy="42" r="3.200" fill="#fff"></circle><circle cx="54" cy="42" r="3.200" fill="#fff"></circle></svg>' },
  { id: 'shop', page: 'Boutique', en: 'eCommerce', fr: 'Boutique', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M23 27V20a13 13 0 0 1 26 0v7" fill="none" stroke="#9042ab" stroke-width="6"></path><path fill="#fc6180" d="M11 23h50l4 34q0 7-7 7H14q-7 0-7-7z"></path><path fill="#9042ab" d="M11 23H44Q42 55 7 57Z"></path><path fill="#b52472" d="M7 57Q42 55 44 23L31 64H14Q7 64 7 57"></path></svg>' },
  { id: 'pos', page: 'Caisse', en: 'Point of Sale', fr: 'Caisse', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="10" y="27" width="52" height="36" rx="5" fill="#9042ab"></rect><rect x="19" y="42" width="15" height="21" rx="2" fill="#ffffff"></rect><rect x="40" y="42" width="14" height="12" rx="2" fill="#ffb132"></rect><path fill="#ffb132" d="M14 10h11L21 30a7.5 7.5 0 0 1-15 0Z"></path><path fill="#fc6180" d="M25 10h11L36 30a7.5 7.5 0 0 1-15 0Z"></path><path fill="#ffb132" d="M36 10h11L51 30a7.5 7.5 0 0 1-15 0Z"></path><path fill="#fc6180" d="M47 10h11L66 30a7.5 7.5 0 0 1-15 0Z"></path></svg>' },
  { id: 'website', page: 'Site-web', en: 'Website', fr: 'Site web', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><circle cx="36" cy="36" r="29" fill="#16bedc"></circle><path fill="#3869ef" d="M7 36a29 29 0 0 0 58 0Q52 12 36 36T7 36"></path><path fill="#0bc6ab" d="M7 36Q18 17 36 32T65 36A29 29 0 0 0 7 36"></path><path fill="#007f82" d="M15 28Q24 14 46 20Q27 20 15 28"></path></svg>' },
  { id: 'blog', page: 'Blog', en: 'Blog', fr: 'Blog', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="11" y="7" width="43" height="57" rx="7" fill="#3869ef"></rect><rect x="19" y="18" width="26" height="5" rx="2" fill="#ffffff"></rect><rect x="19" y="29" width="16" height="5" rx="2" fill="#ffffff"></rect><path fill="#ffb132" d="M29 52L57 24l9 9-28 28-13 4z"></path><path fill="#ff772a" d="M29 52l9 9-13 4z"></path></svg>' },
  { id: 'helpdesk', page: 'Demandes', en: 'HelpDesk', fr: 'HelpDesk', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M10 14q0-7 7-7h38q7 0 7 7v26H10Z" fill="#ffb132"></path><rect x="18" y="16" width="30" height="5" rx="2.5" fill="#fff"></rect><rect x="18" y="26" width="20" height="5" rx="2.5" fill="#fff"></rect><path d="M6 36h17q3 11 13 11t13-11h17v22q0 8-8 8H14q-8 0-8-8Z" fill="#ff7641"></path></svg>' },
  { id: 'chat', page: 'Chat-direct', en: 'Live Chat', fr: 'Chat en direct', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path fill="#3869ef" d="M6 17q0-9 10-9h29q10 0 10 10v17q0 10-10 10H25L10 56V44Q6 42 6 36Z"></path><path fill="#0bc6ab" d="M26 27h31q9 0 9 10v12q0 8-7 9v9L45 58H32q-10 0-10-10V35q0-8 4-8"></path><rect x="22" y="27" width="33" height="18" rx="7" fill="#007f82"></rect><circle cx="30" cy="36" r="2" fill="#fff"></circle><circle cx="38" cy="36" r="2" fill="#fff"></circle><circle cx="46" cy="36" r="2" fill="#fff"></circle></svg>' },
  { id: 'phone', page: 'Telephone', en: 'Phone', fr: 'Téléphone', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path fill="#0bc6ab" d="M10 10q5-4 14-4l9 18-10 9q6 12 17 16l9-10 18 9q0 17-13 18C28 63 8 41 6 18Z"></path><path fill="#007f82" d="M24 6l9 18-10 9-8-24zM40 49l9-10 18 9-12 9Z"></path><path fill="#16bedc" d="M40 6q24 2 26 26h-7Q56 15 40 13zM40 19q12 1 13 13h-7q0-5-6-6z"></path></svg>' },
  { id: 'appointments', page: 'Rendez-vous', en: 'Appointments', fr: 'Rendez-vous', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="8" y="12" width="56" height="52" rx="10" fill="#0bc6ab"></rect><path d="M8 22q0-10 10-10h36q10 0 10 10v7H8Z" fill="#3869ef"></path><rect x="20" y="5" width="7" height="15" rx="3.5" fill="#263aa6"></rect><rect x="45" y="5" width="7" height="15" rx="3.5" fill="#263aa6"></rect><path d="M24 46l8 8 16-16" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"></path></svg>' },
  { id: 'knowledge', page: 'Connaissances', en: 'Knowledge', fr: 'Connaissances', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path fill="#0bc6ab" d="M5 11Q21 7 36 18V63Q20 53 5 56Z"></path><path fill="#3869ef" d="M67 11Q51 7 36 18V63Q52 53 67 56Z"></path><path fill="#263aa6" d="M36 18L45 14V58L36 63Z"></path><path fill="#ffb132" d="M48 13l10-2v25l-5-4-5 5z"></path></svg>' },
  { id: 'purchases', page: 'Achats', en: 'Purchases', fr: 'Achats', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M4 18h40v32H4Z" fill="#0bc6ab"></path><path d="M44 28h13l11 12v10H44Z" fill="#007f82"></path><circle cx="18" cy="53" r="9" fill="#263aa6"></circle><circle cx="54" cy="53" r="9" fill="#263aa6"></circle><circle cx="18" cy="53" r="3.5" fill="#fff"></circle><circle cx="54" cy="53" r="3.5" fill="#fff"></circle></svg>' },
  { id: 'contracts', page: 'Contrats', en: 'Contracts', fr: 'Contrats', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="10" y="5" width="44" height="60" rx="7" fill="#9042ab"></rect><rect x="18" y="16" width="28" height="5" rx="2.5" fill="#fff"></rect><rect x="18" y="27" width="20" height="5" rx="2.5" fill="#fff"></rect><path d="M22 54q6-12 10-3t9-4l19-22 7 6-20 22q-8 7-14 3t-11-2Z" fill="#fc6180"></path></svg>' },
  { id: 'people', en: 'People', fr: 'Équipe', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><circle cx="17" cy="45" r="10" fill="#0bc6ab"></circle><rect x="3" y="56" width="28" height="10" rx="5" fill="#0bc6ab"></rect><circle cx="55" cy="45" r="10" fill="#3869ef"></circle><rect x="41" y="56" width="28" height="10" rx="5" fill="#3869ef"></rect><circle cx="36" cy="19" r="10" fill="#9042ab"></circle><rect x="22" y="30" width="28" height="10" rx="5" fill="#9042ab"></rect><path fill="#ffb132" d="M56 3l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z"></path></svg>' },
  { id: 'expenses', en: 'Expenses', fr: 'Dépenses', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M12 6h40v58l-7-5-7 5-6-5-7 5-6-5-7 5Z" fill="#fff" stroke="#263aa6" stroke-width="4" stroke-linejoin="round"></path><rect x="20" y="17" width="24" height="5" rx="2.5" fill="#263aa6"></rect><rect x="20" y="28" width="15" height="5" rx="2.5" fill="#16bedc"></rect><circle cx="52" cy="47" r="16" fill="#ffb132"></circle><path d="M58 41a8 8 0 1 0 0 12M42 45h10M42 50h9" fill="none" stroke="#263aa6" stroke-width="3.500" stroke-linecap="round"></path></svg>' },
  { id: 'signatures', en: 'Signatures', fr: 'Signatures', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="9" y="5" width="42" height="56" rx="7" fill="#3869ef"></rect><rect x="17" y="15" width="26" height="5" rx="2.500" fill="#fff"></rect><rect x="17" y="25" width="17" height="5" rx="2.500" fill="#fff"></rect><path d="M12 55q8-15 13-6t10-3" fill="none" stroke="#fff" stroke-width="4.500" stroke-linecap="round"></path><path d="M36 50L57 23l9 7-21 27-11 4Z" fill="#ffb132"></path><path d="M36 50l9 7-11 4Z" fill="#263aa6"></path></svg>' },
  { id: 'forms', en: 'Forms', fr: 'Formulaires', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="10" y="4" width="52" height="64" rx="9" fill="#0bc6ab"></rect><rect x="19" y="14" width="34" height="7" rx="3.5" fill="#fff"></rect><circle cx="24" cy="35" r="5.500" fill="#fff"></circle><circle cx="24" cy="35" r="2.800" fill="#263aa6"></circle><rect x="34" y="32" width="19" height="6" rx="3" fill="#fff"></rect><circle cx="24" cy="52" r="5.500" fill="#fff"></circle><rect x="34" y="49" width="19" height="6" rx="3" fill="#fff"></rect></svg>' },
  { id: 'recruiting', en: 'Recruiting', fr: 'Recrutement', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="5" y="12" width="62" height="42" rx="10" fill="#263aa6"></rect><rect x="12" y="19" width="48" height="28" rx="6" fill="#16bedc"></rect><circle cx="29" cy="31" r="4" fill="#fff"></circle><circle cx="43" cy="31" r="4" fill="#fff"></circle><path d="M28 39q8 6 16 0" fill="none" stroke="#fff" stroke-width="3.500" stroke-linecap="round"></path><path d="M24 62h24" stroke="#ffb132" stroke-width="7" stroke-linecap="round"></path></svg>' },
  { id: 'resources', en: 'Resources', fr: 'Ressources', art: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="16" y="16" width="40" height="40" rx="9" fill="#263aa6"></rect><rect x="26" y="26" width="20" height="20" rx="5" fill="#16bedc"></rect><path d="M26 6v10M36 6v10M46 6v10M26 56v10M36 56v10M46 56v10M6 26h10M6 36h10M6 46h10M56 26h10M56 36h10M56 46h10" stroke="#ffb132" stroke-width="5" stroke-linecap="round"></path><circle cx="36" cy="36" r="4.500" fill="#fff"></circle></svg>' },
])
export const demoSrc = (d) => 'data:image/svg+xml,' + encodeURIComponent(d.art)

let shared = null
const text = async (file) => { const r = await fetch(BASE + file, { credentials: 'same-origin' }); if (!r.ok) throw Error(file); return r.text() }
const POLICY = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:"
/** What the page around a mock-up already has goes (its title, its way back, its own « Comment »), and it wears the theme chosen in Settings. */
const worn = (tokens) => 'main>header>:is(h1,.back,.cbt),aside>.brand,aside .foot>a[href="Main.dc.html"]{display:none!important}main>header{justify-content:flex-start}main>header>.btn.p{margin-inline-start:auto}.k{' +
  Object.entries(tokens).filter(([k, v]) => /^[\w-]+$/.test(k) && /^[#\w(),.%/ -]+$/.test(v)).map(([k, v]) => '--' + k + ':' + v + '!important;').join('') + (tokens.accent ? '--accent-soft:color-mix(in srgb,var(--accent) 12%,transparent)!important' : '') + '}.k[data-t=Sombre] :is(.rw,.fxl,.th9,.edl,.qv){background:var(--surface-2)}'
/** The whole document of a mock-up, for the `srcdoc` of its frame. */
export async function demoPage (id, dark, tokens = {}) {
  // Projects and HelpDesk own their view renderer. Do not mount the legacy demo runtime alongside it.
  if (id === 'projects' || id === 'helpdesk') {
    const body = await text(id + '.html')
    return `<!doctype html><html lang="fr" data-theme="${dark ? 'dark' : 'light'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="${POLICY}">${body}${FRAME_AGENT}</body></html>`
  }
  shared ??= Promise.all([text('demo.css'), text('demo.js')])
  let parts
  try { parts = await shared } catch (e) { shared = null; throw e }
  const own = await text(id + '.html')
  return '<!doctype html><html lang="fr" data-theme="' + (dark ? 'dark' : 'light') + '" style="color-scheme:' + (dark ? 'dark' : 'light') + '"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="' + POLICY + '"><style>' + parts[0] + '</style><div id="demo"></div><script>' + parts[1] + '</script>' + '<style id="worn">' + worn(tokens) + '</style>' + own + FRAME_AGENT
}

const isDark = () => document.body.hasAttribute('data-ds-dark-theme')
const plain = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '') // the name of a page holds no accent

// One ephemeral stock per launcher. No names, prices, orders or business records cross the frame.
export function demoStock () {
  const stock = new Map()
  return function connect (port) {
    let last = 0, reversible = null, ready = false
    port.onmessage = ({ data }) => {
      const { seq, op, lines } = data ?? {}
      const reply = ok => port.postMessage({ seq, ok, stock: Object.fromEntries(stock) })
      if (!Number.isSafeInteger(seq) || seq !== last + 1) return reply(false)
      last = seq
      if (op === 'void') {
        if (!reversible || reversible.seq !== data.sale) return reply(false)
        for (const [ref, q] of reversible.items) stock.set(ref, stock.get(ref) + q)
        reversible = null
        return reply(true)
      }
      if (!Array.isArray(lines) || !lines.length || lines.length > 50) return reply(false)
      const items = new Map()
      for (const row of lines) {
        const { ref, q } = row ?? {}
        if (typeof ref !== 'string' || !/^FC-[A-Z]{3}-\d{2}$/.test(ref) || !Number.isSafeInteger(q) || q < (op === 'init' ? 0 : 1) || q > 10000) return reply(false)
        items.set(ref, (items.get(ref) ?? 0) + q)
      }
      if (op === 'init' && seq === 1 && items.size === lines.length) {
        if (!stock.size) for (const [ref, q] of items) stock.set(ref, q)
        ready = items.size === stock.size && [...items.keys()].every(ref => stock.has(ref))
        return reply(ready)
      } else if (op === 'sell' && ready) {
        for (const [ref, q] of items) if (!stock.has(ref) || q > stock.get(ref)) return reply(false)
        for (const [ref, q] of items) stock.set(ref, stock.get(ref) - q)
        reversible = { seq, items }
      } else return reply(false)
      reply(true)
    }
  }
}

// The sandbox may identify the displayed project, never a Session or a recipient.
const projectTitles = new Map([['pri', 'Collection de printemps'], ['mar', 'Boutique rue du Marché'], ['noe', 'Retours de Noël'], ['ang', 'Fiches en anglais']])
export const projectLabel = id => projectTitles.get(id) || (typeof id === 'string' && /^p\d{13}$/.test(id) ? id : null)
const activeThreads = new Map()
export async function projectSession (sessions, ws, project, storage) {
  if (!projectLabel(project) || !ws?.workspaceId || !Array.isArray(ws.sessionIds)) throw Error('project')
  const key = 'kb.project.private.v1:' + JSON.stringify([ws.workspaceId, project])
  const acquire = async () => {
    const id = storage.getItem(key)
    if (id && ws.sessionIds.includes(id) && sessions.list.getSnapshot().byId[id]) return id
    const result = await sessions.create({ workspaceId: ws.workspaceId })
    const sid = typeof result === 'string' ? result : (result?.ok === true ? result.value : result)?.sessionId
    if (!sid || typeof sid !== 'string') throw Error('creation')
    storage.setItem(key, sid)
    return sid
  }
  if (!activeThreads.has(key)) activeThreads.set(key, acquire().finally(() => activeThreads.delete(key)))
  return activeThreads.get(key)
}

export function makeDemo ({ React, kbe: say, Kaby = null, tokens = () => ({}) }) {
  const connect = demoStock()
  const kbe = (en, fr) => say(en, fr)
  const h = React.createElement
  const Thread = ({ project, runtime, sessions, workspace, dismiss }) => {
    const [ref, setRef] = React.useState(null)
    const [status, setStatus] = React.useState('idle')
    const held = React.useRef(null)
    const alive = React.useRef(true)
    const title = projectLabel(project)
    React.useEffect(() => {
      alive.current = true
      return () => { alive.current = false; held.current?.release() }
    }, [])
    const connectChat = async () => {
      if (held.current || status === 'loading') return
      setStatus('loading')
      try {
        if (!runtime?.SessionProvider || !runtime.renderSlot || !sessions?.retain) throw Error('runtime')
        const items = workspace.workspaces.list.getSnapshot().items
        const current = workspace.sessions.list.getSnapshot().current
        const ws = items.find(w => w.sessionIds?.includes(current)) || (items.length === 1 ? items[0] : null)
        if (!ws) { setStatus('folder'); return }
        const sid = await projectSession(sessions, ws, project, localStorage)
        if (!alive.current || held.current) return
        const reference = sessions.retain(sid, { source: 'sidebarChat', facets: { conversation: true } })
        held.current = reference
        setRef({ reference, sid })
      } catch { if (alive.current) setStatus('failed') }
    }
    const addContext = (onlyEmpty = false) => {
      try {
        const shell = sessions.scope(ref.sid).get('conversation').input.shell(ref.sid)
        const text = shell.draftSnapshot.text
        if (typeof text !== 'string') throw Error('draft')
        const prefix = kbe('Sample project: ', 'Projet fictif : ') + title + '\n'
        if (!text.startsWith(prefix) && (!onlyEmpty || !text)) shell.actions.setDraft(prefix + text)
        setStatus('ready')
      } catch { if (!onlyEmpty) setStatus('context') }
    }
    React.useEffect(() => {
      if (ref && sessions.list.getSnapshot().byId[ref.sid]?.blank) addContext(true)
    }, [ref])
    const loading = status === 'loading'
    const note = status === 'folder' ? kbe('Open a chat in the intended workspace first.', 'Ouvre d’abord un chat dans le dossier souhaité.') : status === 'failed' ? kbe('Could not open this conversation.', 'Impossible d’ouvrir cette conversation.') : kbe('Real chat, saved in your workspace. The sample team has no access.', 'Vrai chat enregistré dans ton espace. L’équipe fictive n’y a pas accès.')
    return h('section', { 'data-kb': 'project-thread', 'aria-label': title, style: { display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden', position: 'absolute', inset: '0 0 0 auto', width: 'min(100%, 560px)', zIndex: 5, background: 'var(--dsw-alias-bg-base, Canvas)', color: 'var(--dsw-alias-text-primary, CanvasText)', boxShadow: '0 6px 36px #0002' } },
      h('style', null, `
        [data-kb="project-thread"] :is([data-kb="ncs"],[data-kb="newchat"]){display:none!important}
        [data-kb="project-thread"] .kb-thread-head{display:flex;align-items:center;padding:14px;gap:12px;flex-wrap:wrap;border-bottom:1px solid color-mix(in srgb,currentColor 14%,transparent)}
        [data-kb="project-thread"] .kb-thread-head strong{flex:1 1 190px;overflow-wrap:anywhere}
        [data-kb="project-thread"] .kb-thread-head button{width:auto!important;min-height:36px;padding:6px 10px;border-radius:9px;color:inherit;background:color-mix(in srgb,currentColor 7%,transparent);cursor:pointer}
        [data-kb="project-thread"] .kb-thread-head button:hover{background:color-mix(in srgb,currentColor 13%,transparent)}
        .khh-demo:has(>[data-kb="project-thread"])>header .khh-tag{white-space:nowrap}
        .khh-demo:has(>[data-kb="project-thread"])>header p{display:none}
        @media(max-width:480px){[data-kb="project-thread"] .kb-thread-head strong{flex-basis:100%}}
        @media(min-width:1440px){.khh-demo:has(>[data-kb="project-thread"])>:is(iframe,header){width:calc(100% - 560px)!important}}
      `),
      h('div', { className: 'kb-thread-head' },
        h('strong', null, title + kbe(' · Private', ' · Privé')),
        ref ? h('button', { type: 'button', onClick: () => addContext() }, kbe('Insert project', 'Insérer le projet')) : null,
        h('button', { type: 'button', onClick: dismiss }, kbe('Close', 'Fermer'))),
      status === 'context' ? h('p', { role: 'alert' }, kbe('Composer not ready.', 'Saisie indisponible.')) : null,
      !ref ? h('div', { style: { margin: 'auto', padding: '24px', textAlign: 'center', maxWidth: 350 } }, h('p', { role: 'status', style: { marginBottom: 18 } }, note), h('button', { type: 'button', className: 'kb-ask', disabled: loading, onClick: connectChat }, loading ? '…' : kbe('Open private chat', 'Ouvrir le chat privé'))) :
        h('div', { 'data-sidebar-chat': '', style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } }, h(runtime.SessionProvider, { session: ref.reference }, runtime.renderSlot('main.kybernos-project-chat', {}))))
  }
  /** One mock-up over the whole page, always under the line that says what it is. */
  return function KbDemo ({ id, close, open, runtime, sessions, workspace }) {
    const [project, select] = React.useState(null)
    const [thread, show] = React.useState(false)
    const active = id === 'projects' && projectLabel(project)
    const [doc, setDoc] = React.useState(null)
    const frame = React.useRef(null)
    const stockPort = React.useRef(null)
    const loaded = (event) => {
      const target = event.currentTarget.contentWindow
      target?.postMessage({ kbWear: { dark: isDark(), css: worn(tokens()) } }, '*')
      if (!target || (id !== 'shop' && id !== 'pos')) return
      stockPort.current?.close()
      const { port1, port2 } = new MessageChannel()
      stockPort.current = port1
      connect(port1)
      target.postMessage({ kbStock: true }, '*', [port2])
    }
    const demo = DEMOS.find((d) => d.id === id)
    React.useEffect(() => {
      let on = true
      let pending = null
      setDoc(null); select(null); show(false)
      demoPage(id, isDark(), tokens()).then((t) => { if (on) setDoc(t) }, () => { if (on) setDoc('') })
      const go = (e) => {
        if (!frame.current || e.source !== frame.current.contentWindow) return
        if (id === 'projects' && e.data?.kbView === true && e.ports?.length === 1) {
          const port = e.ports[0]
          const { table, text, local, call } = e.data
          const reply = result => { port.postMessage(result); port.close() }
          if (pending) return reply({ ok: false, error: 'busy' })
          if (!['Projets', 'Tâches'].includes(table) || typeof text !== 'string' || !text.trim() || text.length > 700) return reply({ ok: false, error: 'invalid' })
          const controller = new AbortController()
          const mine = pending = { call, controller }
          const timer = setTimeout(() => controller.abort(), 30000)
          fetch('/kybernos/project/view', {
            method: 'POST', credentials: 'same-origin', signal: controller.signal,
            headers: { 'content-type': 'application/json' }, body: JSON.stringify({ table, text, local: local === true })
          }).then(r => [401, 403].includes(r.status) ? { error: 'denied' } : r.json()).then(result => {
            if (on && pending === mine) reply(result.ok === true ? { patch: result.patch, local: result.local === true } : { error: result.error || 'failed' })
          }).catch(() => { if (on && pending === mine) reply({ error: 'failed' }) })
            // A cancelled call settles after its successor started: it only ever releases its own lock.
            .finally(() => { clearTimeout(timer); if (pending === mine) pending = null; port.close() })
          return
        }
        // Sent on the window, like the requests, so it always arrives before the next one. A late or unknown number does nothing.
        if (id === 'projects' && Number.isSafeInteger(e.data?.kbViewCancel)) {
          if (pending?.call === e.data.kbViewCancel) { pending.controller.abort(); pending = null }
          return
        }
        if (id === 'projects' && Object.hasOwn(e.data || {}, 'kbProject')) {
          const pid = e.data.kbProject
          select(projectLabel(pid) ? pid : null)
          show(e.data.chat === true)
          return
        }
        if (typeof e.data?.kbDemo !== 'string') return
        const to = DEMOS.find((d) => (d.page ?? plain(d.fr)) === e.data.kbDemo)
        if (to) open(to.id); else if (e.data.kbDemo === 'Main') close()
      }
      window.addEventListener('message', go)
      return () => { on = false; pending?.controller.abort(); window.removeEventListener('message', go) }
    }, [id])
    // The theme can change while the mock-up is open, or arrive after it: what the person was doing in it stays.
    React.useEffect(() => {
      const el = frame.current
      if (!el) return undefined
      const wear = () => el.contentWindow?.postMessage({ kbWear: { dark: isDark(), css: worn(tokens()) } }, '*')
      const watch = new MutationObserver(wear)
      for (const root of [document.documentElement, document.body, document.head]) watch.observe(root, root === document.head ? { childList: true } : { attributes: true, attributeFilter: ['class', 'style', 'data-ds-dark-theme', 'data-kb-theme', 'data-kbth-brand'] })
      return () => { stockPort.current?.close(); watch.disconnect() }
    }, [doc])
    const name = kbe(demo.en, demo.fr)
    return h('section', { className: 'khh-demo', 'aria-label': name },
      h('header', null, h('button', { type: 'button', className: 'kb-home', 'data-kb': 'module-home', autoFocus: true, title: kbe('Home: all the applications', 'Home : toutes les applications'), 'aria-label': kbe('Home: all the applications', 'Home : toutes les applications'), onClick: close }, h('svg', { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'currentColor', 'aria-hidden': 'true' }, [3, 9, 15].flatMap((y) => [3, 9, 15].map((x) => h('circle', { key: x + '-' + y, cx: x, cy: y, r: 1.9 }))))), h('h1', { className: 'kb6-title' }, name), h('span', { className: 'khh-tag' }, kbe('Mock-up', 'Maquette')),
        h('p', null, active ? kbe('Sample project. Private chats are saved.', 'Projet fictif. Les discussions privées sont enregistrées.') : kbe('This module is not built yet. The figures are invented and nothing is saved.', 'Ce module n’est pas encore développé. Les chiffres sont inventés et rien n’est enregistré.')), h('span', { className: 'khh-gap' }),
        active ? h('button', { type: 'button', className: 'kb-ask', onClick: () => show(true) }, kbe('Ask Kaby', 'Demander à Kaby')) : Kaby && doc ? h(Kaby, { id: 'demo:' + id, title: kbe('Mock-up: ' + demo.en, 'Maquette : ' + demo.fr), target: frame }) : null),
      doc === '' ? h('p', { className: 'khh-note', role: 'alert' }, kbe('The mock-up could not be read. Go back and try again.', 'La maquette n’a pas pu être lue. Reviens en arrière et réessaie.'))
        : doc === null ? null : h('iframe', { ref: frame, title: name, sandbox: 'allow-scripts', onLoad: loaded, srcDoc: doc }),
      active && thread ? h(Thread, { key: project, project, runtime, sessions, workspace, dismiss: () => show(false) }) : null)
  }
}
