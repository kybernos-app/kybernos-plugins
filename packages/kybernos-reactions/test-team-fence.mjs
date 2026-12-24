// kybernos-reactions — targeted test for the `kaby-team` Markdown fence layer.
// The bundle is read from disk and evaluated against a minimal loader/React stub; no browser needed.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

let fail = 0
const ok = (name, cond, detail = '') => { if (cond) console.log('ok   ' + name); else { fail++; console.log('FAIL ' + name + (detail !== '' ? ' — ' + detail : '')) } }

let LANG = 'fr'
let captured = null
globalThis.window = { __ModuleLoader__: { load: (m) => { captured = m } }, __KB_LANG_RESOLVE__: () => LANG, innerWidth: 1200, innerHeight: 800 }
globalThis.document = {
  documentElement: { lang: 'fr' }, head: { appendChild () {} }, body: {}, visibilityState: 'visible',
  createElement: () => ({ setAttribute () {}, remove () {} }),
  querySelector: () => null,
  addEventListener: () => {},
  removeEventListener: () => {},
}
globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, reactions: [] }) })

const React = {
  Fragment: 'Fragment',
  createElement: (type, props, ...kids) => ({ type, props: props === null || props === undefined ? {} : props, kids: kids.flat(9) }),
  useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
  useEffect: () => {},
  useRef: (v) => ({ current: v }),
}
const walk = (node, out = []) => {
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) { for (const k of node) walk(k, out); return out }
  if (node.type !== undefined) { out.push(node); for (const k of node.kids) walk(k, out) }
  return out
}

const src = readFileSync(join(import.meta.dirname, 'client.js'), 'utf8')
// eslint-disable-next-line no-new-func
new Function(src)()
const plugin = captured.factory((n) => (n === 'react' ? React : n === 'react-dom' ? null : undefined))
const X = plugin.__test
const parse = X.parseTeamFence

// ── parser ──────────────────────────────────────────────────────────────────
{
  const two = parse('Alice: vérifie les tests\nBob: rédige la note')
  ok('parses Name: status lines', two !== null && two.length === 2 && two[0].name === 'Alice' && two[0].status === 'vérifie les tests' && two[1].name === 'Bob' && two[1].status === 'rédige la note')
  const messy = parse('  - Chloé :  relit le contrat \r\n\r\n  • Max:  corrige : deux lignes\n')
  ok('tolerates bullets, CRLF, blank lines and a colon inside the status',
    messy !== null && messy.length === 2 && messy[0].name === 'Chloé' && messy[0].status === 'relit le contrat' && messy[1].name === 'Max' && messy[1].status === 'corrige : deux lignes')
  ok('rejects malformed fences so the caller can keep the raw code block',
    parse('Alice sans statut') === null && parse(': pas de nom') === null && parse('Alice:') === null && parse('') === null && parse('   \n ') === null)
  ok('caps rows, names and statuses instead of swallowing a huge block',
    parse(Array.from({ length: 13 }, (_, i) => 'Agent' + i + ': ok').join('\n')) === null &&
    parse('A'.repeat(61) + ': ok') === null &&
    parse('Alice: ' + 'x'.repeat(281)) === null)
  ok('never invents rows', parse('Alice: ok') !== null && parse('Alice: ok')[0].name === 'Alice' && parse('Alice: ok')[0].status === 'ok' && parse('Alice: ok').length === 1)
}

// ── component rendering ─────────────────────────────────────────────────────
{
  const RAW = { type: 'pre', props: { className: 'raw-fence' }, kids: [] }
  const code = 'Alice: vérifie les tests\nBob: rédige la note'
  LANG = 'fr'
  const fr = X.TeamDiscussion({ code, streaming: false, children: RAW })
  const frNodes = walk(fr)
  const byClass = (nodes, cls) => nodes.find((n) => n.props && n.props.className === cls)
  ok('renders a collapsed native <details> marked as reported',
    fr.type === 'details' && fr.props.className === 'kbrx-team' && fr.props['data-kb'] === 'team-discussion' &&
    fr.props['data-kb-reported'] === '1' && fr.props.open === undefined)
  ok('French labels and the non-verified note are present',
    byClass(frNodes, 'kbrx-team-title')?.kids[0] === 'Discussion de l’équipe' &&
    byClass(frNodes, 'kbrx-team-badge')?.kids[0] === 'Rapporté' &&
    byClass(frNodes, 'kbrx-team-count')?.kids[0] === '2' &&
    /non vérifié/.test(String(byClass(frNodes, 'kbrx-team-note')?.kids[0])))
  const rows = frNodes.filter((n) => n.props && n.props.className === 'kbrx-team-row')
  ok('one row per declared contribution, names and statuses as plain text nodes',
    rows.length === 2 &&
    byClass(rows[0].kids, 'kbrx-team-name')?.kids[0] === 'Alice' &&
    byClass(rows[0].kids, 'kbrx-team-status')?.kids[0] === 'vérifie les tests' &&
    byClass(rows[1].kids, 'kbrx-team-name')?.kids[0] === 'Bob')

  LANG = 'en'
  const en = X.TeamDiscussion({ code, streaming: false, children: RAW })
  const enNodes = walk(en)
  ok('English labels and the non-verified note are present',
    byClass(enNodes, 'kbrx-team-title')?.kids[0] === 'Team discussion' &&
    byClass(enNodes, 'kbrx-team-badge')?.kids[0] === 'Reported' &&
    /not independently verified/.test(String(byClass(enNodes, 'kbrx-team-note')?.kids[0])))
  LANG = 'fr'

  ok('streaming shows the engine’s plain code block until the fence settles',
    X.TeamDiscussion({ code: 'Alice: en cours', streaming: true, children: RAW }) === RAW)
  ok('a malformed fence falls back to the engine’s plain code block',
    X.TeamDiscussion({ code: 'Alice sans statut', streaming: false, children: RAW }) === RAW &&
    X.TeamDiscussion({ code: '', streaming: false, children: RAW }) === RAW)

  const hostile = X.TeamDiscussion({ code: 'Mallory: <img src=x onerror=alert(1)>\nBob: <script>alert(2)</script>', streaming: false, children: RAW })
  const hostileNodes = walk(hostile)
  const statuses = hostileNodes.filter((n) => n.props && n.props.className === 'kbrx-team-status')
  ok('untrusted text stays text (no HTML element, no dangerouslySetInnerHTML)',
    !hostileNodes.some((n) => n.type === 'img' || n.type === 'script') &&
    statuses.length === 2 && typeof statuses[0].kids[0] === 'string' && statuses[0].kids[0].includes('<img') &&
    !/dangerouslySetInnerHTML/.test(src))
}

// ── registration & styles ───────────────────────────────────────────────────
{
  const registered = []
  let effects = 0
  const ctx = {
    effect: (fn) => { effects++; try { fn() } catch (e) { /* stubs */ } },
    slots: { inject: (name, fn) => fn(), register: (spec, component) => { registered.push({ ...spec, component }); return () => {} } },
    get: () => ({ userText: { register: () => () => {} } }),
    inject: () => {},
  }
  plugin.apply(ctx)
  const entry = registered.find((r) => r.name === 'conversation.chat.markdown.fence' && r.key === 'kaby-team')
  ok('registers the real conversation.chat.markdown.fence slot for kaby-team', entry !== undefined && entry.id === 'kybernos-reactions-team' && entry.component === X.TeamDiscussion && effects > 0)
  ok('existing registrations are untouched', ['kybernos-reactions-react', 'kybernos-reactions-more', 'kybernos-reactions-mine', 'kybernos-reactions-queue-guard', 'kybernos-reactions-reply'].every((id) => registered.some((r) => r.id === id)))

  let threw = false
  try {
    plugin.apply({ effect: (fn) => fn(), slots: { inject: (name, fn) => { if (name === 'conversation.chat.markdown.fence') throw new Error('no fence slot'); return fn() }, register: () => () => {} }, get: () => ({ userText: { register: () => () => {} } }), inject: () => {} })
  } catch (e) { threw = true }
  ok('a GUI without the fence slot still loads the bundle', threw === false)

  ok('styles ship the details rules and no unscoped raw selector',
    /\.kbrx-team\{[^}]*border-radius:12px/.test(X.CSS) &&
    /\.kbrx-team-summary\{[^}]*list-style:none/.test(X.CSS) &&
    /\.kbrx-team\[open\]>\s*\.kbrx-team-summary::before\{transform:rotate\(45deg\)\}/.test(X.CSS))
}

process.exit(fail ? 1 : 0)
