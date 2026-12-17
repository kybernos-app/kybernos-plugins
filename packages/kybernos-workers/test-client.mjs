// Workers — the client's pure parts and its guards, outside a browser.
//   node packages/kybernos-workers/test-client.mjs
//
// client.js is a file in the DSH module-loader format. It is given a fake loader and a fake `react`, then its
// pure helpers are reached through `__test`: which status a row shows, which dots are lit, the sentences, the
// language rule. Static checks guard what a browser test would only find late: every French text has an English
// one, every worker has a logo, and the page makes no request other than to its own host.
import { readFileSync } from 'node:fs'
import { WORKERS } from './workers-host.mjs'

let failures = 0
let total = 0
const ok = (name, cond, detail) => { total++; if (cond) console.log('  ✓ ' + name); else { failures++; console.log('  ✗ ' + name + (detail !== undefined ? ' — ' + detail : '')) } }

const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
let definition = null
let resolved = 'kybernos'
globalThis.window = { __ModuleLoader__: { load: (def) => { definition = def } }, __KB_LANG_RESOLVE__: () => resolved }
await import(new URL('./client.js', import.meta.url).href)
ok('the client loads in the module-loader format', definition !== null && definition.id === '@local/kybernos-workers')
const plugin = definition.factory((name) => { if (name === 'react') return { createElement: () => null }; throw new Error('unexpected require ' + name) })
const T = plugin.__test
ok('it exposes its pure parts', typeof T.statusOf === 'function' && typeof T.stepsOf === 'function' && typeof T.kt === 'function')

console.log('── language ──')
{
  const fr = (l) => { resolved = l; return T.kt('un', 'one') === 'un' }
  ok('French only for the Kybernos default or a French base', fr('kybernos') && fr('fr') && fr('fr-CA') && fr('fr_FR'))
  ok('every other language, translated or not, gets English — never French', !fr('es') && !fr('de-DE') && !fr('en') && !fr('zh-Hans'))
  globalThis.window.__KB_LANG_RESOLVE__ = () => { throw new Error('resolver not ready') }
  ok('a language resolver that throws falls back on English (WP-07: English is the base)', T.kt('un', 'one') === 'one')
  globalThis.window.__KB_LANG_RESOLVE__ = () => resolved
  resolved = 'kybernos'
}

console.log('── the status of a row ──')
{
  const w = (over) => Object.assign({ id: 'x', nom: 'X', genre: 'connexion', connexion: true, dernier: null, connect: { mode: 'cli' } }, over)
  const dernier = (statut, controles = []) => ({ quand: '2026-10-08T01:00:00Z', statut, controles })
  ok('not mounted → "not turned on", whatever the last check said', T.statusOf(w({ connexion: false }), undefined) === 'inactive' && T.statusOf(w({ connexion: false, dernier: dernier('pret') }), undefined) === 'inactive')
  ok('mounted, never checked → "to check", NOT ready', T.statusOf(w(), undefined) === 'unknown')
  ok('a check running wins over the last answer', T.statusOf(w({ dernier: dernier('pret') }), 'check') === 'checking')
  ok('an activation or an apply running does not hide the status', T.statusOf(w({ dernier: dernier('pret') }), 'activate') === 'pret' && T.statusOf(w({ dernier: dernier('pret') }), 'apply') === 'pret')
  ok('the host’s "connection missing" is the same thing as not mounted', T.statusOf(w({ dernier: dernier('a-connecter') }), undefined) === 'inactive')
  for (const statut of ['pret', 'incomplet', 'a-relancer', 'binaire-absent', 'non-connecte', 'ecriture-impossible', 'serveur-absent']) {
    const s = T.statusOf(w({ dernier: dernier(statut) }), undefined)
    ok('host status "' + statut + '" has a row status with a dot, a French and an English word', typeof T.STATUS[s] === 'object' && typeof T.STATUS[s].dot === 'string' && T.STATUS[s].fr !== T.STATUS[s].en, s)
  }
  ok('only "ready" is green, only the two real problems are red', Object.entries(T.STATUS).filter(([, v]) => v.dot === 'ok').map(([k]) => k).join() === 'pret' && Object.entries(T.STATUS).filter(([, v]) => v.dot === 'bad').map(([k]) => k).sort().join() === 'ecriture-impossible,serveur-absent')
}

console.log('── the connection word (A3-48) ──')
{
  resolved = 'en'
  const sign = (id) => T.authLabel(WORKERS.find((x) => x.id === id))
  ok('an agent that takes an API key says « Add the key », not « Sign in » (Gemini CLI, Qwen Code)', sign('gemini') === 'Add the key' && sign('qwen') === 'Add the key', [sign('gemini'), sign('qwen')].join())
  ok('an agent that signs in with an account still says « Sign in » (Claude Code, Codex, Hermes)', sign('claude-code') === 'Sign in' && sign('codex') === 'Sign in' && sign('hermes') === 'Sign in')
  ok('the word is used by the row button and by the step, from the same function', /ctl = toDetail\(authLabel\(w\), 'wk-todo-row-' \+ w\.id\)/.test(source) && /done: authOk, t: authLabel\(w\),/.test(source))
  resolved = 'kybernos'
  ok('and in French', T.authLabel({ connect: { mode: 'key' } }) === 'Ajouter la clé' && T.authLabel({ connect: { mode: 'cli' } }) === 'Se connecter' && T.authLabel(undefined) === 'Se connecter')
}

console.log('── the four dots ──')
{
  const c = (id, etat, code = 'x') => ({ id, etat, code })
  const w = (controles, over = {}) => Object.assign({ id: 'x', genre: 'connexion', connexion: true, dernier: controles === null ? null : { statut: 'x', controles } }, over)
  ok('mounted, nothing checked: only the first dot is lit', T.stepsOf(w(null)).join() === 'ok,,,')
  ok('not mounted: no dot', T.stepsOf(w(null, { connexion: false })).join() === ',,,')
  ok('program missing: the install dot is amber, the later ones are empty', T.stepsOf(w([c('connexion', 'ok'), c('binaire', 'ko'), c('auth', 'inconnu')])).join() === 'ok,warn,,')
  ok('installed but not signed in: install green, sign-in amber', T.stepsOf(w([c('binaire', 'ok'), c('auth', 'ko')])).join() === 'ok,ok,warn,')
  ok('all good and ready: four green dots', T.stepsOf(Object.assign(w([c('binaire', 'ok'), c('auth', 'ok'), c('worktree', 'ok')]), { dernier: { statut: 'pret', controles: [c('binaire', 'ok'), c('auth', 'ok')] } })).join() === 'ok,ok,ok,ok')
  ok('a check running: the fourth dot is not green', T.stepsOf(Object.assign(w([c('binaire', 'ok'), c('auth', 'ok')]), { dernier: { statut: 'pret', controles: [c('binaire', 'ok'), c('auth', 'ok')] } }), 'check')[3] === '')
  ok('ZCode (MCP): its server stands for the program, and its sign-in can never be confirmed (amber, not green)', T.stepsOf(w([c('paquet', 'ok'), c('auth', 'inconnu', 'coffre-propre')], { genre: 'mcp' })).join() === 'ok,ok,warn,')
}

console.log('── the sentences ──')
{
  const key = { id: 'gemini', nom: 'Gemini CLI', genre: 'connexion', connect: { mode: 'key', env: 'GEMINI_API_KEY' } }
  const cli = { id: 'codex', nom: 'Codex', genre: 'connexion', connect: { mode: 'cli', cmd: 'codex' } }
  ok('the line under the name follows the status: install, then sign in, then key', /pas encore sur cet ordinateur/.test(T.sublineOf(cli, 'binaire-absent')) && /te connecter à ton compte/.test(T.sublineOf(cli, 'non-connecte')) && /clé API/.test(T.sublineOf(key, 'non-connecte')))
  ok('otherwise the line says who it is: vendor · what it signs in with (also before the worker is turned on)', T.sublineOf(cli, 'pret') === 'OpenAI · compte ChatGPT' && T.sublineOf(key, 'pret') === 'Google · clé API Google' && T.sublineOf(cli, 'inactive') === 'OpenAI · compte ChatGPT')
  ok('a worker the page does not know still renders (no logo identity, no crash)', T.sublineOf({ id: 'new-one', nom: 'New', genre: 'connexion' }, 'pret') === '' && T.sublineOf({ id: 'new-one', nom: 'New', genre: 'connexion' }, 'inactive') === '')
  resolved = 'en'
  ok('the same lines in English', T.sublineOf(cli, 'pret') === 'OpenAI · ChatGPT account' && T.sublineOf(key, 'non-connecte') === 'Installed. Your API key is missing.')
  resolved = 'kybernos'

  const label = (code, id, w) => T.controlLabel({ id, code }, w)
  ok('a key-based worker says "API key", not "CLI"', /clé API/i.test(label('connecte', 'auth', key)) && /Aucune clé API/.test(label('non-connecte', 'auth', key)) && /CLI/.test(label('connecte', 'auth', cli)))
  ok('an evidence line the page does not know shows its raw code, never an invented sentence', label('weird', 'binaire', cli) === 'binaire · weird')
  // every code the host can emit has a sentence
  const codes = { connexion: ['montee', 'non-montee'], paquet: ['installe', 'non-installe', 'serveur-present', 'serveur-absent'], binaire: ['trouve', 'absent'], auth: ['connecte', 'non-connecte', 'non-verifiable', 'binaire-absent', 'coffre-propre'], worktree: ['ecriture-ok', 'ecriture-ko'] }
  const missing = []
  for (const [id, list] of Object.entries(codes)) for (const code of list) if (label(code, id, cli).includes(' · ')) missing.push(id + ':' + code)
  ok('every check the host can report has a French and English sentence', missing.length === 0, missing.join())

  ok('an install that timed out, was refused (permissions) or failed each get their own words', /trop de temps/.test(T.failureText({ raison: 'timeout' })) && /droits/.test(T.failureText({ raison: 'exit', code: 243, journal: ['npm ERR! code EACCES'] })) && /code 7/.test(T.failureText({ raison: 'exit', code: 7, journal: ['boom'] })) && T.failureText(null) === '')
  ok('refusals of the host are said in words, with a prefix only for the ones nobody foresaw', /Workers connectors/.test(T.refusalText({ error: 'package-missing' }, 'x', 'x')) && /changé/.test(T.refusalText({ error: 'command-changed' }, 'x', 'x')) && T.refusalText({ error: 'weird' }, 'Raté : ', 'Failed: ') === 'Raté : weird' && T.refusalText({ error: 'network' }, 'Raté : ', 'Failed: ') === 'Raté : network')
  ok('a missing npm is explained (it comes with Node.js), another missing tool is named', /Node\.js/.test(T.refusalText({ error: 'missing-tool', tool: 'npm' }, 'x', 'x')) && /« curl »/.test(T.refusalText({ error: 'missing-tool', tool: 'curl' }, 'x', 'x')))
  ok('the policy of a row: the profile line, or off when there is none', T.currentPolicy({ ligne: null }).expose === false && T.currentPolicy({ ligne: { expose: true, arrierePlan: true } }).background === true && T.currentPolicy({ ligne: { expose: false, arrierePlan: true } }).expose === false)
}

console.log('── the connection of Claude Code, Codex and ZCode (the controls Settings › Tools used to carry) ──')
{
  const tools = {
    ok: true,
    entries: [
      { id: 'codex', mounted: true, disabled: false, canSwitch: true, switchWhy: null },
      { id: 'claude-code', mounted: true, disabled: true, canSwitch: true, switchWhy: null },
      { id: 'zcode', mounted: true, disabled: false, canSwitch: false, switchWhy: 'expression' },
      { id: 'browser-use', mounted: true, disabled: false, canSwitch: true, switchWhy: null }
    ],
    backups: ['cordis.patch.yml.bak-outils-codex-20261003-190501', 'cordis.patch.yml.bak-outils-onoff-claude-code-20261102-101010']
  }
  const of = (id, activation = 'outils') => T.connectionOf(tools, { id, activation })
  ok('a worker mounted by Settings › Tools gets its switch state from the Tools route', of('codex').disabled === false && of('codex').canSwitch === true && of('claude-code').disabled === true)
  ok('« Remove » needs the add-time backup: the backup of a switch is never offered for restore', of('codex').revertable === true && of('claude-code').revertable === false && of('zcode').revertable === false)
  ok('a line the page cannot edit safely (an expression) keeps its switch greyed, with the reason', of('zcode').canSwitch === false && of('zcode').why === 'expression')
  ok('no connection controls for a worker this page mounts itself, for an unknown one, or when the Tools route did not answer', of('gemini', 'workers') === null && of('nobody') === null && T.connectionOf(null, { id: 'codex', activation: 'outils' }) === null && T.connectionOf({ ok: true }, { id: 'codex', activation: 'outils' }) === null)
  resolved = 'en'
  ok('the answers: switched off keeps the line and installs nothing, back on, already, removed names the backup', /nothing is uninstalled/.test(T.linkMessage('disable', { ok: true })) && /Back on/.test(T.linkMessage('enable', { ok: true })) && /nothing to do/.test(T.linkMessage('disable', { ok: true, already: true })) && /bak-outils-codex-1/.test(T.linkMessage('revert', { ok: true, backup: 'bak-outils-codex-1' })))
  ok('a connection switched off reads as a state of its own, never as something to do in Settings › Tools', !/Tools/.test(T.sublineOf({ id: 'codex', nom: 'Codex', genre: 'connexion', desactivee: true }, 'inactive')) && /switched off/i.test(T.sublineOf({ id: 'codex', nom: 'Codex', genre: 'connexion', desactivee: true }, 'inactive')))
  resolved = 'kybernos'
  ok('…and in French', /désactivée/i.test(T.sublineOf({ id: 'codex', nom: 'Codex', genre: 'connexion', desactivee: true }, 'inactive')) && !/Outils/.test(T.sublineOf({ id: 'codex', nom: 'Codex', genre: 'connexion', desactivee: true }, 'inactive')))
  const block = source.slice(source.indexOf('const connectionBlock = (w) =>'), source.indexOf('const policyBlock = ('))
  ok('the detail of a row draws the connection block between the checklist and the permissions', /detail\(w, status, job\),\s*connectionBlock\(w\),\s*policyBlock\(w, draft, current, changed\)/.test(source))
  ok('the block has the switch, Remove and nothing else of Tools: it writes through the Tools route only (switch off, on, revert)', /kb: 'wk-' \+ w\.id \+ '-link'/.test(block) && /link\(w, on \? 'disable' : 'enable'\)/.test(block) && /link\(w, 'revert'\)/.test(block) && /post\('\/kybernos\/tools\/apply', \{ family: w\.id, profile: profileRef\.current, action \}\)/.test(source))
  ok('Remove asks first: the whole file goes back, so what was written since is lost too, and the box says so', /'data-kb': 'wk-remove-confirm-' \+ w\.id/.test(block) && /perdu aussi/.test(block) && /lost too/.test(block) && /setRemoving\(\(o\) => Object\.assign\(\{\}, o, \{ \[w\.id\]: true \}\)\)/.test(block))
  ok('Remove is greyed with the reason when there is no add-time backup, and so is the switch when the line is an expression', /disabled: occ !== undefined \|\| !c\.revertable \|\| asking/.test(block) && /disabled: occ !== undefined \|\| !c\.canSwitch/.test(block))
  ok('ZCode has no « Allowed » switch: the permissions block is for connections only, and the block says why in one plain line', /if \(w\.genre !== 'connexion' \|\| w\.connexion !== true\) return null/.test(source) && /w\.genre === 'mcp' \? h\('p', \{ className: 'kbwk-note', 'data-kb': 'wk-nopolicy-' \+ w\.id \}/.test(block) && /No "Allowed" switch for/.test(block))
  ok('the block only shows for a connection that is in the file (switched on or off)', /w\.connexion !== true && w\.desactivee !== true\)\) return null/.test(block))
  const dry = source.slice(source.indexOf('const preview = async (w) =>'), source.indexOf('const apply = async (w, wanted)'))
  ok('the dry run asks the host to preview the install and writes nothing; its box offers Turn on and Close', /action: 'install', dry: true/.test(dry) && /'data-kb': 'wk-preview-' \+ w\.id/.test(source) && /'data-kb': 'wk-preview-apply-' \+ w\.id/.test(source) && /'data-kb': 'wk-preview-close-' \+ w\.id/.test(source))
  ok('the dry-run button only exists before the connection is in the file (the three Tools-mounted workers), next to Turn on', /const outils = w\.activation === 'outils' && w\.connexion !== true && w\.desactivee !== true/.test(source) && /outils \? h\('button', \{ type: 'button', className: 'kbwk-btn ghost', 'data-kb': 'wk-dry-' \+ w\.id/.test(source))
  ok('a missing package is said with the command that adds it, as the Tools card did', /dsh plugin --profile ' \+ String\(profileRef\.current\) \+ ' add ' \+ w\.paquet/.test(source) && /w\.installe !== true && typeof w\.paquet === 'string'/.test(source))
}

console.log('── every worker the host knows is dressed ──')
{
  const known = []
  const noLogo = []
  for (const w of WORKERS) {
    if (T.identityLine(w) === '') known.push(w.id)
    const sym = w.id === 'zcode' ? 'term' : { 'claude-code': 'claude', codex: 'codex', gemini: 'gemini', antigravity: 'antigravity', opencode: 'opencode', qwen: 'qwen', hermes: 'hermes' }[w.id]
    if (!source.includes('id="kbwk-lg-' + sym + '"') && !source.includes('id=\\"kbwk-lg-' + sym + '\\"')) noLogo.push(w.id)
  }
  ok('each worker has a vendor · account line', known.length === 0, known.join())
  ok('each worker has a logo symbol in the sprite (ZCode: the terminal glyph)', noLogo.length === 0, noLogo.join())
  ok('the sprite also carries the fallback glyph for a worker added later', source.includes('id="kbwk-lg-term"'))
  const sprite = source.match(/const LOGOS = '(<svg[^']*<\/svg>)'/)
  ok('the sprite is one inline SVG, free of scripts and external references, and not bloated', sprite !== null && sprite[1].length < 40000 && !/<script|onload|xlink:href="http|href="http/i.test(sprite[1]), sprite && String(sprite[1].length))
  ok('gradient ids of the sprite are this page’s own (kbwk-), so they cannot clash with another bundle', [...(source.match(/<linearGradient id="([^"]+)"/g) || [])].every((m) => /id="kbwk-/.test(m)))
}

console.log('── the text: every French sentence has its English ──')
{
  const pairs = [...source.matchAll(/kt\('((?:[^'\\]|\\.)*)',\s*'((?:[^'\\]|\\.)*)'\)/g)].map((m) => [m[1], m[2]])
  ok('the page has a few hundred translated sentences (the scan found them)', pairs.length > 150, String(pairs.length))
  ok('none is empty on either side', pairs.every(([a, b]) => a.trim() !== '' && b.trim() !== ''))
  const same = pairs.filter(([a, b]) => a === b && a.length > 24).map(([a]) => a.slice(0, 50))
  ok('no long sentence is the same in both languages (nobody translated it)', same.length === 0, same.slice(0, 3).join(' | '))
  const french = /\b(le|la|les|des|votre|vous|est|une|pour|sur|dans)\b/i
  const english = pairs.filter(([, b]) => french.test(b) && !/[A-Z]{2}|DSH|Terminal/.test(b) && /\b(votre|vous|est|dans)\b/i.test(b)).map(([, b]) => b.slice(0, 50))
  ok('no English side is French', english.length === 0, english.slice(0, 3).join(' | '))
}

console.log('── what the page may talk to ──')
{
  const fetched = [...source.matchAll(/(?:lireJson|post)\(\s*'([^']+)'/g)].map((m) => m[1])
  ok('every request goes to this host: /kybernos-workers/… or the Tools screen of the main plugin', fetched.length >= 6 && fetched.every((u) => u.startsWith('/kybernos-workers/') || u.startsWith('/kybernos/tools/')), fetched.join())
  ok('no image, script or stylesheet is loaded from anywhere (logos are inline)', !/<img\b|new Image\(|\.src\s*=(?!=)|createElement\('(script|link|iframe)'\)/.test(source))
  ok('the only external addresses in the file are links to the vendors’ own guides and the demo command', [...source.matchAll(/https?:\/\/[^\s'"`)]+/g)].map((m) => m[0]).every((u) => /claude\.ai\/install\.sh$|^http:\/\/www\.w3\.org/.test(u)), [...source.matchAll(/https?:\/\/[^\s'"`)]+/g)].map((m) => m[0]).join())
  ok('an API key is read from an input and handed to the credentials service, nowhere else (never logged, never fetched)', !/console\.\w+\([^)]*typed/.test(source) && !/fetch\([^)]*typed/.test(source) && /creds\.get\(\)\.set\(w\.connect\.env, value\)/.test(source))
  ok('the section asks for the Settings slots only; the credentials service is asked for on its own and is optional', /ctx\.inject\(\['slots'\]/.test(source) && /ctx\.inject\(\['remote', 'remote\.credentials'\]/.test(source))
  ok('the page draws its head through the Suite\'s Title (one title style, the « ? » right after the text), with the description as its lead, the title, and an action for the guide', /pageHead\(\{ id: 'kybernos-workers', lead: pageLead\(\), title: 'Workers', action: \{ label: kt\('Essayer la démo', 'Try the demo'\), onClick: \(\) => setGuide\(true\) \} \}\)/.test(source) && /const pageHead = \(props\) => \{ try \{ if \(window\.__KB_HELP__ && window\.__KB_HELP__\.Title\) return h\(window\.__KB_HELP__\.Title, props\)/.test(source))
  ok('the three states of the page (loading, unreachable, loaded) draw the same title, and none has a title style of its own (no rule sizes the old heading)', (source.match(/pageHead\(\{[^}]*title: 'Workers'/g) || []).length === 3 && !/\.kbwk-head h4\{/.test(source) && !/kbwk-titlerow/.test(source) && !/h\('h4', null, 'Workers'\)/.test(source))
}

// Tools and Workers list some of the same assistants (V-32): each page says what it is for and names the other.
{
  const lead = source.slice(source.indexOf('const pageLead = () =>'), source.indexOf('const pageLead = () =>') + 1500)
  ok('the lead says what the page is for, with the one noun: workers are the coding assistants the main agent can hand tasks to', /Workers are the coding assistants installed on your computer/.test(lead) && /Les workers sont les assistants de code installés/.test(lead))
  // The description lives in the « ? » card (the Suite's Help takes it as `lead`): the page no longer draws it under the title, and without the Suite a guarded fallback does (the loading skeleton and the loaded page alike).
  const fallback = source.slice(source.indexOf('const leadFallback = () =>'), source.indexOf('\n', source.indexOf('const leadFallback = () =>')))
  ok('the description is written once; the only lines that draw it are the guarded fallback, in the loading skeleton and in the page', (source.match(/Les workers sont les assistants de code/g) || []).length === 1 && (source.match(/leadFallback\(\)/g) || []).length === 2 && !/h\('p', null, kt\('Les workers sont/.test(source), (source.match(/leadFallback\(\)/g) || []).length)
  ok('the fallback draws nothing when the Suite\'s Help is there, and the description when it is not', /window\.__KB_HELP__ && window\.__KB_HELP__\.Help \? null : h\('p', null, pageLead\(\)\)/.test(fallback))
  ok('the guide button of an older Suite (no help action) is untouched', /!helpHasAction \? h\('button', \{ type: 'button', className: 'kbwk-btn ghost big', 'data-kb': 'wk-guide'/.test(source))
  ok('…and names Settings › Tools as the other door, in both languages', /Settings › Tools/.test(lead) && /Réglages › Outils/.test(lead) && /mounts abilities in a profile/.test(lead) && /monte des capacités dans un profil/.test(lead), lead.slice(0, 300))
}

// The French of the page speaks « tu » (WP-07, A2-25), the row words are objects with a French and an English word, and
// the status chip and the refusal prefixes go through the pair helper (no French outside it).
{
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')
  ok('no « vous », « votre », « vos » in the page', !/(?<![A-Za-zÀ-ÿ])(vous|votre|vos)(?![A-Za-zÀ-ÿ])/i.test(code), (code.match(/.{30}(?<![A-Za-zÀ-ÿ])(vous|votre|vos)(?![A-Za-zÀ-ÿ]).{20}/i) || [''])[0])
  const helpFr = JSON.parse(readFileSync(new URL('./help.json', import.meta.url), 'utf8'))
  const frTexts = [helpFr.what.fr, ...helpFr.steps.map((x) => x.fr), helpFr.good && helpFr.good.fr].filter(Boolean)
  ok('…nor in the French help', frTexts.length >= 4 && !frTexts.some((t) => /(?<![A-Za-zÀ-ÿ])(vous|votre|vos)(?![A-Za-zÀ-ÿ])/i.test(t) || /(?<![A-Za-zÀ-ÿ])(?!chez|assez)[a-zà-ÿ]{3,}ez(?![A-Za-zÀ-ÿ])/i.test(t)))
  resolved = 'en'
  globalThis.window.__KB_LANG_RESOLVE__ = () => resolved
  ok('a write refusal is said in English, and in French for the French page', T.refusalText({ error: 'whatever' }, 'Écriture refusée : ', 'Write refused: ') === 'Write refused: whatever' && (resolved = 'kybernos', T.refusalText({ error: 'whatever' }, 'Écriture refusée : ', 'Write refused: ')) === 'Écriture refusée : whatever')
  ok('the status words are objects: a dot, a French word, an English word', Object.values(T.STATUS).every((v) => typeof v.dot === 'string' && v.fr.length > 1 && v.en.length > 1))
  resolved = 'kybernos'
}

console.log('── contrast: the dark-scheme AA misses measured in QA17 ──')
{
  // QA17 measured (Settings › Workers, warm dark): the wait row's opacity .6 dimmed its link to 2.57:1, its p to 4.04:1 and
  // its summary to 4.2:1; the unmounted card's opacity .78 dimmed its .kbwk-note to 4.2:1. Text must stop being dimmed as a whole.
  const cssStart = source.indexOf('const CSS = [')
  const css = source.slice(cssStart, source.indexOf("].join('\\n')", cssStart))
  const ruleOf = (selector) => {
    const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const m = new RegExp(esc + '\\{([^}]*)\\}').exec(css)
    return m === null ? null : m[1]
  }
  const decl = (body, prop) => {
    if (body === null) return null
    const m = new RegExp('(?:^|;)' + prop + '\\s*:\\s*([^;]+)').exec(body)
    return m === null ? null : m[1].trim()
  }
  const TOK = {
    dark: { accent: '#ff7a1a', label: '#f2f1ec', secondary: '#cfcdc4', tertiary: '#a9a79e', layer1: '#2b2b29', layer2: '#30302e' },
    light: { accent: '#db6916', label: '#0f1115', secondary: '#61666b', tertiary: '#61666b', layer1: '#ffffff', layer2: '#ffffff' }
  }
  const PROP = { '--kybernos-accent': 'accent', '--dsw-alias-brand-primary': 'label', '--dsw-alias-label-primary': 'label', '--dsw-alias-label-secondary': 'secondary', '--dsw-alias-label-tertiary': 'tertiary', '--dsw-alias-bg-layer-1': 'layer1', '--dsw-alias-bg-layer-2': 'layer2' }
  const parse = (expr, scheme) => {
    const e = String(expr).trim()
    if (e === 'transparent') return [0, 0, 0, 0]
    let m = /^#([0-9a-f]{6})$/i.exec(e)
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1)
    m = /^var\((--[\w-]+)(?:,\s*([\s\S]+))?\)$/.exec(e)
    if (m) { const k = PROP[m[1]]; if (k !== undefined) return parse(TOK[scheme][k], scheme); return parse(m[2], scheme) }
    m = /^color-mix\(in srgb,([\s\S]+)\)$/.exec(e)
    if (m) {
      const parts = []
      let depth = 0, from = 0
      for (let i = 0; i < m[1].length; i += 1) { const c = m[1][i]; if (c === '(') depth += 1; else if (c === ')') depth -= 1; else if (c === ',' && depth === 0) { parts.push(m[1].slice(from, i)); from = i + 1 } }
      parts.push(m[1].slice(from))
      const op = (p) => { const t = /^([\s\S]*?)(?:\s+([\d.]+)%)?\s*$/.exec(p.trim()); return { c: parse(t[1], scheme), p: t[2] === undefined ? null : Number(t[2]) / 100 } }
      const a = op(parts[0]), b = op(parts[1])
      const pa = a.p !== null ? a.p : (b.p !== null ? 1 - b.p : 0.5)
      const aa = a.c[3] * pa, bb = b.c[3] * (1 - pa), al = aa + bb
      if (al === 0) return [0, 0, 0, 0]
      return [0, 1, 2].map((i) => (a.c[i] * aa + b.c[i] * bb) / al).concat(al)
    }
    throw new Error('cannot resolve ' + expr)
  }
  const over = (top, back) => { const a = top[3] + back[3] * (1 - top[3]); return a === 0 ? [0, 0, 0, 0] : [0, 1, 2].map((i) => (top[i] * top[3] + back[i] * back[3] * (1 - top[3])) / a).concat(a) }
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
  const ratio = (fg, bg) => { const x = lum(over(fg, bg)), y = lum(bg); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const wait = ruleOf('.kbwk-todo>li.wait')
  ok('the wait step no longer dims its whole row with opacity (link, p and summary keep their own ink)', wait === null || !/opacity\s*:\s*0?\.\d/.test(wait), wait)
  const card = source.slice(source.indexOf("key: w.id, type: 'button', className: 'kbwk-icard'"), source.indexOf("key: w.id, type: 'button', className: 'kbwk-icard'") + 300)
  ok('an unmounted worker card no longer dims its note with opacity', !/opacity\s*:\s*isUnmSel\s*\?\s*1\s*:\s*0?\.\d+/.test(card), card)
  const link = decl(ruleOf('.kbwk-link'), 'color')
  const linkBg = decl(ruleOf('.kbwk-link'), 'background')
  const hoverBg = decl(ruleOf('.kbwk-link:hover'), 'background')
  for (const scheme of ['light', 'dark']) {
    const page = parse('var(--dsw-alias-bg-layer-2)', scheme)
    const rest = ratio(parse(link, scheme), over(parse(linkBg, scheme), page))
    const hover = ratio(parse(link, scheme), over(parse(hoverBg, scheme), page))
    ok('.kbwk-link reads at 4.5:1 on its tint in the ' + scheme + ' scheme, at rest (' + rest.toFixed(2) + ':1) and hovered (' + hover.toFixed(2) + ':1)', rest >= 4.5 && hover >= 4.5)
  }
  for (const [name, fg, bg, need] of [
    ['p', 'var(--dsw-alias-label-secondary)', 'var(--dsw-alias-bg-layer-2)', 4.5],
    ['summary', 'var(--dsw-alias-label-secondary)', 'var(--dsw-alias-bg-layer-1)', 4.5],
    ['.kbwk-note', 'var(--dsw-alias-label-tertiary)', 'var(--dsw-alias-bg-layer-1)', 4.5]
  ]) {
    const got = ratio(parse(fg, 'dark'), parse(bg, 'dark'))
    ok(name + ' reads at 4.5:1 in the dark scheme (' + got.toFixed(2) + ':1)', got >= need)
  }
}

console.log('\n' + (failures === 0 ? '✓ ' : '✗ ') + (total - failures) + '/' + total + ' checks')
process.exit(failures === 0 ? 0 : 1)
