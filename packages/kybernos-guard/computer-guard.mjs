// kybernos-guard: the rules of Computer use (the engine's own `cua` tool on macOS).
//
// Fail closed, the opposite of the rest of this package: what is not recognised is refused, and an error in here is a refusal (guard-host.mjs). It does not follow
// the guard's mode either: "audit" and "off" are choices about shell and browser rules, not about a program that holds the mouse and the keyboard.
//
// How it decides. A `cua` call names an element by a number, never by what it is. So the guard keeps the last accessibility trees it saw go by (results of `getState`)
// and looks the number up: role, label, secure or not, which element has the focus, which site a browser shows. No tree, no action.
//
// What it refuses: programs (`cua_run_code`: Node code inside can start osascript, which no tool hook sees; proven 2026-12-19), the other driver's tools, forbidden
// applications and sites, password fields, typing when the focused field is not known, a task over its budget.
// What it asks the person: send, delete, pay, confirm (by the label, in several languages, or by Enter), anything aimed by coordinates, a control with no name.
// With approvals off (Full access) the engine turns an `ask` into a refusal, so these never run silently.

// Money is counted on every model call of the task, whatever its outcome: a task that fails has used its tokens too. `maxTokens` stands in when the model has no known price.
export const BUDGET = Object.freeze({ maxSteps: 120, maxMs: 15 * 60 * 1000, maxUsd: 2, maxTokens: 3000000 })
export const FRESH_MS = 60 * 1000 // a focus or a site older than this is no longer known: the person uses the same computer
export const SNAPSHOT_MS = 3 * 60 * 1000
const MAX_SESSIONS = 200
const MAX_SNAPSHOTS = 8

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const str = (v) => (typeof v === 'string' ? v : '')
const fold = (v) => str(v).normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase().trim()

/** What to tell a model that sent `params` as text: the same call with `params` as an object when the text holds one, else the shape. */
export const paramsHint = (method, text) => {
  let p = null
  try { p = JSON.parse(text) } catch { /* not JSON: the shape alone is given */ }
  if (isObj(p) && p.method === method && isObj(p.params)) p = p.params
  const shape = isObj(p) && text.length <= 2000 ? JSON.stringify({ method, params: p }) : '{"method":"getApp","params":{"selector":"<bundle id>"}}'
  return 'params was sent as quoted text; it must be a JSON object. Use the computer_do tool instead, it takes { app, steps }. If you do not have it, send exactly: ' + shape
}

/** The tools of the engine's driver, its program tool, and the second driver's (trycua), which this guard does not know how to read. */
// The second driver is refused on a Mac only: on a cloud computer it is the one that works Kaby's own virtual screen (kybernos-cloud, SCREEN_PREFIXES), which is nobody's desktop.
export const computerToolKind = (name, platform = process.platform) => {
  const n = str(name)
  if (n === 'cua') return 'cua'
  if (n === 'cua_run_code') return 'program'
  if (platform === 'darwin' && (/^cua_/.test(n) || /^mcp__[^_]*cua/.test(n))) return 'other'
  return null
}

// ── the same thing through a shell ── While Computer use is on, a command that drives applications goes around every rule below, so it is refused. Quotes and backslashes inside a
// word are removed first (`os""ascript`). Writing such a script to a file asks the person first, because the command that runs it later does not say what it is. What it cannot see: a script already on the disk, or one put together in pieces.
const SHELL_LIKE = /^(?:bash|sh|zsh|pwsh|shell|terminal|exec|run_code|code_|python|node|workflow)/i
const FILE_TOOL = /^(?:write|edit|create|str_replace|multi_?edit|file_|apply_patch|notebook)/i
const SCRIPT_FILE = /\.(?:sh|bash|zsh|command|py|js|mjs|cjs|ts|rb|pl|swift|applescript|scptd?|jxa|lua)$/i
const DRIVES_APPS = /\b(?:osascript|osacompile|osalang|automator|cliclick|pyautogui|pynput|appscript|robotjs|hammerspoon|yabai|skhd|cua-mcp|cua-driver|dsh-cua[\w-]*|AXUIElement\w*|CGEvent\w*|NSAppleScript|OSAScript|ScriptingBridge)\b|\btell\s+app(?:lication)?\b|\bSystem\s+Events\b|\bshortcuts\s+(?:run|sign|view)\b|\b(?:import|from)\s+(?:Quartz|AppKit)\b|\bhs\s+-c\b|\b(?:shortcuts|applescript|hammerspoon|keyboardmaestro|raycast|alfred):\/\/|\bopen\b[^|;&\n]*\.(?:scpt|scptd|applescript|workflow|shortcut|command|terminal)\b/i
export const shellDrivesApps = (text) => { const t = str(text); return DRIVES_APPS.test(t) || DRIVES_APPS.test(t.replace(/(?<=\w)(?:""|''|\\)(?=\w)/g, '').replace(/["'](?=\w)|(?<=\w)["']/g, '')) }

/** The verdict on a shell-like call, or null. `isOn` says whether Computer use is on; when it cannot say, it is on. */
export function shellVerdict (name, args, isOn) {
  if (!isObj(args)) return null
  const shell = SHELL_LIKE.test(str(name))
  if (!shell && !FILE_TOOL.test(str(name))) return null
  const texts = Object.values(args).map((v) => (typeof v === 'string' ? v : JSON.stringify(v) || ''))
  if (!texts.some(shellDrivesApps)) return null
  if (!shell && !texts.some((v) => SCRIPT_FILE.test(v) || /^#!/.test(v) || /\*\*\* (?:Add|Update) File: \S+\.(?:sh|py|m?js|command|applescript|swift|rb)\b/.test(v))) return null
  let on = true
  try { on = isOn() !== false } catch { on = true }
  if (on && !shell) return ask('script', 'Write a script that can drive your apps without the Computer use checks.', 'Écrire un script qui peut piloter tes apps sans les contrôles.')
  return on ? block('shell', 'This command drives applications without the Computer use checks. Use the cua tool, one call at a time, or ask the person.', 'Commande refusée : elle piloterait une application sans contrôle.') : null
}

// ── forbidden applications ──
const DENIED_BUNDLES = [
  // passwords and system prompts
  'com.apple.keychainaccess', 'com.apple.passwords', 'com.apple.securityagent', 'com.apple.localauthentication', 'com.1password', 'com.agilebits', 'com.bitwarden', 'com.dashlane',
  'com.lastpass', 'org.keepassxc', 'in.sinew.enpass', 'me.proton.pass', 'com.nordpass', 'com.nordsec.nordpass', 'com.callpod.keeper',
  // the computer's settings, and whatever runs commands
  'com.apple.systempreferences', 'com.apple.terminal', 'com.apple.scripteditor', 'com.apple.automator', 'com.apple.shortcuts', 'com.googlecode.iterm2', 'dev.warp', 'com.mitchellh.ghostty',
  'net.kovidgoyal.kitty', 'org.alacritty', 'com.github.wez.wezterm', 'co.zeit.hyper',
  // Kybernos itself: the approval cards are there, and an agent must not answer its own
  'app.kybernos',
  // banks and wallets
  'com.revolut', 'com.n26', 'com.paypal', 'com.transferwise', 'com.apple.passbook'
]
const DENIED_NAMES = /(?:^|[^\p{L}])(?:keychain|trousseaux?|1password|bitwarden|dashlane|lastpass|keepass\w*|enpass|proton pass|nordpass|mots de passe|passwords|system settings|system preferences|reglages systeme|preferences systeme|terminal|iterm2?|warp|ghostty|kitty|alacritty|wezterm|script editor|editeur de script|automator|shortcuts|raccourcis|kybernos|revolut|n26|paypal|qonto|wise)(?:[^\p{L}]|$)|bank(?:ing)?(?:[^\p{L}]|$)|banque|banco/iu

export const isDeniedApp = ({ name = '', bundleId = '' }) => {
  const id = str(bundleId).toLowerCase()
  return DENIED_BUNDLES.some((b) => id === b || id.startsWith(b + '.') || id.startsWith(b + '-')) || /\.(?:[a-z0-9-]*bank|banque)[a-z0-9-]*(?:\.|$)/.test(id) || DENIED_NAMES.test(fold(name))
}

const BROWSER_BUNDLES = /^(?:com\.apple\.safari|com\.google\.chrome|org\.chromium|org\.mozilla|com\.microsoft\.edgemac|com\.brave\.browser|company\.thebrowser|com\.operasoftware|com\.vivaldi|com\.kagi|app\.zen-browser|com\.duckduckgo|ai\.perplexity\.comet|com\.openai\.atlas)/
const BROWSER_NAMES = /\b(?:safari|chrome|chromium|firefox|edge|brave|arc|dia|opera|vivaldi|orion|zen|duckduckgo|comet|atlas|browser|navigateur)\b/
const isBrowserApp = ({ name = '', bundleId = '' }) => BROWSER_BUNDLES.test(str(bundleId).toLowerCase()) || BROWSER_NAMES.test(fold(name))

// ── forbidden sites ── « bank » anywhere in the host also refuses a food bank: a refusal too many is the side to err on here.
const DENIED_HOST_RE = /bank|banque|banco|sparkasse|boursorama|fortuneo|bnpparibas|societegenerale|societe-generale|credit-?agricole|credit-?mutuel|caisse-epargne|(?:^|\.)(?:lcl|cic)\.fr$|(?:^|\.)(?:ing|hsbc|n26|revolut|qonto|wise|paypal|chase|wellsfargo|citi|barclays|lloyds|natwest|santander|bbva|bunq|1password|bitwarden|lastpass|dashlane|nordpass)\.[a-z.]{2,}$|^passwords\.google\.com$|(?:^|\.)kybernos\.dev$/
export const isDeniedSite = (raw, { ownPorts = ['3080'] } = {}) => {
  let u
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(str(raw)) && !/^[^/:]+:\d/.test(str(raw)) ? raw : 'https://' + str(raw).trim()) } catch { return false }
  const host = u.hostname.toLowerCase()
  if (['localhost', '127.0.0.1', '[::1]'].includes(host)) return ownPorts.includes(u.port) // the Kybernos page, with its approval cards
  return DENIED_HOST_RE.test(host)
}

// ── words that send, delete, pay or confirm ── compared after accents are removed
const word = (list) => '(?:' + list.join('|') + ')'
const SENSITIVE_RE = new RegExp('(?<!\\p{L})' + word([
  'send', 'envoyer', 'envoi', 'enviar', 'senden', 'absenden', 'invia(?:re)?', 'verzenden', 'verstuur', 'отправить',
  'post', 'publish', 'publier', 'publicar', 'veroffentlichen', 'pubblica(?:re)?', 'share', 'partager', 'compartir', 'teilen', 'condividi', 'submit', 'soumettre', 'valider', 'call', 'appeler',
  'delete', 'supprimer', 'suppr', 'eliminar?', 'borrar', 'loschen', 'excluir', 'apagar', 'verwijderen', 'удалить', 'remove', 'retirer', 'effacer', 'erase', 'trash', 'bin', 'corbeille', 'papelera', 'papierkorb', 'vider', 'discard', 'don[\'’]?t save', 'ne pas enregistrer',
  'pay', 'payer', 'paiement', 'payment', 'pagar?', 'bezahlen', 'betalen', 'оплатить', 'buy', 'acheter', 'comprar', 'kaufen', 'acquista', 'kopen', 'order', 'commander', 'checkout', 'subscribe', 's[\'’]abonner', 'abonnieren', 'transfer', 'virement', 'uberweisen', 'donate',
  'confirm', 'confirmer', 'confirmar?', 'bestatigen', 'conferma(?:re)?', 'bevestigen', 'подтвердить', 'approve', 'approuver', 'allow', 'autoriser', 'accept', 'accepter', 'agree', 'sign', 'signer', 'install', 'installer', 'uninstall', 'desinstaller', 'reset', 'reinitialiser'
]) + '(?!\\p{L})|发送|傳送|删除|刪除|支付|付款|购买|確認|确认|送信|削除|支払|購入|보내기|삭제|결제|확인|ارسال|إرسال|حذف|دفع|تاكيد|تأكيد', 'iu')
const YES_RE = /^(?:ok|yes|oui|si|ja|sim|да|是|はい|نعم)[.!]?$/iu
export const isSensitiveLabel = (label) => { const l = fold(label); return SENSITIVE_RE.test(l) || YES_RE.test(l) }

// ── the accessibility tree ──
const TEXT_ROLES = new Set(['AXTextField', 'AXTextArea', 'AXComboBox'])
const CONTENT_ROLES = new Set(['AXStaticText', 'AXCell', 'AXRow', 'AXOutlineRow', 'AXWindow', 'AXHeading'])
const unquote = (s) => { try { return JSON.parse(s.replace(/\\u\{([0-9a-fA-F]+)\}/g, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\'/g, "'").replace(/\\0/g, '')) } catch { return s.slice(1, -1) } }

/** One line of the driver's tree (`- [5] AXButton "Send" description="…"`), or null. Quoted text is escaped by the driver, so a page cannot forge a line. */
export function parseTreeLine (line) {
  const m = /^(\s*)- (?:\[([^\]]+)\] )?(AX\w+|\S+)(.*)$/.exec(line)
  if (m === null) return null
  const texts = {}
  // The advertised actions (`actions=["AXPress"]`) are not words of the element: read as its name, they made a button with no name look named.
  const rest = m[4].replace(/("(?:[^"\\]|\\.)*")|\sactions=\[(?:"(?:[^"\\]|\\.)*"|[^\]"])*\]/g, (all, quoted) => quoted || '')
  const bare = rest.replace(/(?:([A-Za-z]+)=|(= ))?("(?:[^"\\]|\\.)*")/g, (all, key, eq, quoted) => { const k = key || (eq ? 'value' : 'title'); if (texts[k] === undefined) texts[k] = unquote(quoted); return ' ' })
  const subrole = (/\bsubrole=(\S+)/.exec(bare) || [])[1] || ''
  const isText = TEXT_ROLES.has(m[3])
  return {
    level: m[1].length / 2,
    id: m[2] === undefined ? null : m[2],
    role: m[3],
    subrole,
    secure: /secure/i.test(subrole) || /secure/i.test(m[3]),
    focused: /(?:^|\s)focused(?=\s|$)/.test(bare),
    text: isText,
    url: texts.url || '',
    value: texts.value || '',
    label: [texts.title, texts.description, texts.help, texts.placeholder, isText ? '' : texts.value].filter(Boolean).join(' ').slice(0, 400),
    identifier: texts.id || ''
  }
}

export function readTree (tree) {
  const elements = new Map()
  const open = []
  let focus = null
  const sites = []
  let sensitive = false
  for (const line of str(tree).split('\n')) {
    const el = parseTreeLine(line)
    if (el === null) continue
    while (open.length > 0 && open[open.length - 1].level >= el.level) open.pop()
    // A web button often carries its words in a child: a control without words of its own borrows them.
    for (const up of open) if (up.own === '' && !up.text && el.label !== '' && up.label.length < 200) up.label = (up.label + ' ' + el.label).trim()
    el.own = el.label
    el.inPage = open.some((up) => up.role === 'AXWebArea')
    open.push(el)
    if (el.id !== null) elements.set(el.id, el)
    if (el.focused) focus = el // the deepest one wins: a window or a web area can be "focused" around it
    if (el.role === 'AXWebArea' && el.url !== '') sites.push(el.url)
  }
  for (const el of elements.values()) if (!el.text && !CONTENT_ROLES.has(el.role) && isSensitiveLabel(el.label)) sensitive = true
  return { elements, focus, sites, sensitive }
}

// ── verdicts ──
const ALLOW = Object.freeze({ action: 'allow' })
const verdict = (action, ruleId, en, fr) => ({ action, ruleId: 'computer-' + ruleId, kind: 'computer', reason: { en, fr } })
const block = (ruleId, en, fr) => verdict('block', ruleId, en, fr)
const ask = (ruleId, en, fr) => verdict('ask', ruleId, en, fr)

const FREE = new Set(['getCapabilities', 'listApps', 'findApps', 'getActionSchema'])
const READS = new Set(['listWindows', 'listActions', 'mouseMove', 'scroll', 'launchApp', 'show', 'activate'])
const BY_STEPS = new Set(['getCapabilities', 'getApp', 'listWindows', 'getState', 'invoke', 'setValue', 'typeText'])
const SAFE_ACTIONS = new Set(['showmenu', 'scrolltovisible', 'raise', 'increment', 'decrement', 'cancel', 'showdefaultui', 'showalternateui'])
const FREE_KEYS = new Set(['escape', 'esc', 'up', 'down', 'left', 'right', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'uparrow', 'downarrow', 'leftarrow', 'rightarrow', 'pageup', 'pagedown', 'home', 'end', 'tab'])
const ENTER_KEYS = new Set(['return', 'enter', 'kpenter', 'numpadenter'])
const ADDRESS_RE = /address|adresse|url|search|recherche|rechercher|buscar|suche/

export function createComputerGuard ({ now = () => Date.now(), budget = BUDGET, ownPorts = [process.env.DSH_WEB_PORT, '3080'].filter(Boolean), maxUsd = () => budget.maxUsd, platform = process.platform } = {}) {
  const sessions = new Map()
  let halted = false
  const stateOf = (session) => {
    const key = str(session) || 'none'
    let s = sessions.get(key)
    if (s === undefined) {
      s = { apps: new Map(), snapshots: new Map(), seen: new Map(), steps: 0, since: null, usd: 0, tokens: 0, unpriced: 0, driving: false, app: null, stopped: false, told: false }
      sessions.set(key, s)
      if (sessions.size > MAX_SESSIONS) for (const [k, old] of sessions) if (!old.driving && k !== key) { sessions.delete(k); break }
    }
    return s
  }
  const deniedSite = (url) => isDeniedSite(url, { ownPorts })

  const overBudget = (s) => {
    if (s.since === null) s.since = now()
    s.steps += 1
    if (s.steps > budget.maxSteps || now() - s.since > budget.maxMs) {
      return block('budget', 'This task reached its Computer use limit (' + budget.maxSteps + ' steps or ' + Math.round(budget.maxMs / 60000) + ' minutes). Stop here and tell the person what is done and what is left; their next message starts a new allowance.',
        'Cette tâche a atteint sa limite d’usage de l’ordinateur (' + budget.maxSteps + ' étapes ou ' + Math.round(budget.maxMs / 60000) + ' minutes).')
    }
    const limit = maxUsd()
    if (s.usd >= limit || s.unpriced >= budget.maxTokens) {
      return block('money', 'This task reached its Computer use spending limit (' + (s.usd >= limit ? '$' + limit : budget.maxTokens + ' tokens on a model with no known price') + '). Stop here and tell the person what is done and what is left; their next message starts a new allowance.',
        'Cette tâche a atteint sa limite de dépense pour l’usage de l’ordinateur.')
    }
    return null
  }

  /** What pressing this element means: allowed, asked, or refused. */
  const press = (el, app) => {
    if (el.secure) return secureField()
    if (el.url !== '' && deniedSite(el.url)) return siteRefused()
    if (el.text) return ALLOW
    if (el.label === '') return ask('unnamed', 'Click a control that has no name in ' + app.name + '.', 'Cliquer sur un bouton sans nom dans ' + app.name + '.')
    if (CONTENT_ROLES.has(el.role) && el.label.length > 40) return ALLOW // a message or a file in a list, not a command
    if (isSensitiveLabel(el.label)) {
      const what = el.label.slice(0, 60)
      return ask('sensitive', 'Click "' + what + '" in ' + app.name + '.', 'Cliquer sur « ' + what + ' » dans ' + app.name + '.')
    }
    return ALLOW
  }
  const secureField = () => block('secure-field', 'This is a password field. Computer use never reads or fills one: ask the person to type it themselves.', 'Champ de mot de passe : à remplir par la personne elle-même.')
  const siteRefused = () => block('denied-site', 'Computer use is not allowed on this site (bank, payment, passwords, or Kybernos itself). Ask the person to do this step.', 'Site interdit à l’usage de l’ordinateur (banque, paiement, mots de passe, ou Kybernos).')
  const readFirst = (why) => block('read-first', why + ' Call getState on this app again, without showDiff, then retry.', 'L’écran doit être relu avant cette action.')

  const enter = (seen, app, modifiers) => {
    const q = () => ask('enter', 'Press Enter in ' + app.name + ': it may send or confirm.', 'Appuyer sur Entrée dans ' + app.name + ' : cela peut envoyer ou valider.')
    const f = seen.focus
    if (modifiers.some((m) => m !== 'shift')) return q()
    if (!f.text) return press(f, app)
    if (f.subrole === 'AXSearchField' || (app.browser && !f.inPage && ADDRESS_RE.test(fold(f.label)))) return ALLOW
    if (f.role === 'AXTextArea' && !app.browser && !seen.sensitive && !seen.truncated) return ALLOW
    return q()
  }

  const decide = (s, method, p) => {
    if (FREE.has(method)) return ALLOW
    if (method === 'getApp') return isDeniedApp({ name: p.selector, bundleId: p.selector }) ? appRefused() : ALLOW
    const app = s.apps.get(str(p.appHandle))
    if (app === undefined) return block('unknown-app', 'This app was not selected in this task. Call getApp first.', 'Application non sélectionnée.')
    if (app.denied) return appRefused()
    if (p.useSystemInput === true) return ask('system-input', 'Take over the real mouse or keyboard in ' + app.name + '.', 'Prendre la main sur la vraie souris ou le vrai clavier dans ' + app.name + '.')
    if (method === 'getState') return p.showDiff === true ? block('diff', 'Read the whole tree: showDiff is not available with Computer use in Kybernos.', 'Lecture complète requise.') : ALLOW
    if (READS.has(method)) return ALLOW

    const seen = s.seen.get(p.appHandle)
    const fresh = seen !== undefined && seen.stale !== true && now() - seen.at <= FRESH_MS
    if (app.browser) {
      if (!fresh) return readFirst('The page shown by this browser may have changed.')
      if (seen.sites.length === 0) return block('unknown-site', 'The site shown by this browser cannot be read, so nothing is done in it.', 'Site affiché inconnu.')
      if (seen.sites.some(deniedSite)) return siteRefused()
      const typed = str(p.text) || str(p.value)
      if (/^\S+$/.test(typed.trim()) && !/^[^/]*@/.test(typed.trim()) && deniedSite(typed.trim())) return siteRefused()
    }
    if (method === 'screenshot') return ALLOW
    if (method === 'drag') return ask('drag', 'Drag something in ' + app.name + '.', 'Faire glisser un élément dans ' + app.name + '.')
    if (method === 'toggleMouse') return p.direction === 'up' ? ALLOW : ask('mouse-hold', 'Hold the mouse button in ' + app.name + '.', 'Maintenir le bouton de la souris dans ' + app.name + '.')

    if (method === 'click' && p.elementId === undefined) return ask('coordinates', 'Click at a point of the screen in ' + app.name + ': what is there cannot be checked.', 'Cliquer à un endroit de l’écran dans ' + app.name + ' : ce qui s’y trouve n’est pas vérifiable.')
    if (['click', 'invoke', 'performAction', 'setValue', 'selectText'].includes(method)) {
      const snap = s.snapshots.get(str(p.snapshotId))
      if (snap === undefined || snap.appHandle !== p.appHandle || now() - snap.at > SNAPSHOT_MS) return readFirst('This screen reading is too old or unknown.')
      const el = snap.elements.get(String(p.elementId))
      if (el === undefined) return readFirst('This element is not in the last screen reading.')
      if (el.secure) return secureField()
      if (method === 'setValue' || method === 'selectText') return ALLOW
      if (method === 'performAction') {
        const name = fold(p.action).replace(/^ax/, '')
        if (SAFE_ACTIONS.has(name)) return ALLOW
        if (name === 'confirm' && el.subrole === 'AXSearchField') return ALLOW
        if (!['press', 'pick', 'open'].includes(name)) return ask('action', 'Run "' + str(p.action).slice(0, 60) + '" in ' + app.name + '.', 'Lancer « ' + str(p.action).slice(0, 60) + ' » dans ' + app.name + '.')
      }
      return press(el, app)
    }

    if (method === 'typeText' || method === 'paste' || method === 'pressKey' || method === 'sendKeyEvent') {
      if (method === 'sendKeyEvent') return p.direction === 'up' ? ALLOW : ask('key-hold', 'Hold a key down in ' + app.name + '.', 'Maintenir une touche dans ' + app.name + '.')
      const parts = str(p.key).length > 1 ? str(p.key).split('+') : [str(p.key)]
      const key = ['\r', '\n'].includes(p.key) ? 'enter' : fold(parts[parts.length - 1]).replace(/[^a-z0-9]/g, '')
      const modifiers = [...(Array.isArray(p.modifiers) ? p.modifiers : []), ...parts.slice(0, -1)].map(fold)
      if (method === 'pressKey' && modifiers.length === 0 && FREE_KEYS.has(key)) return ALLOW
      if (!fresh || seen.focus === null) return readFirst('Which field has the cursor is not known.')
      const f = seen.focus
      if (f.secure) return secureField()
      if (method !== 'pressKey') {
        if (!f.text) return block('no-field', 'The cursor is not in a text field. Click the field, call getState, then type; or use setValue on the field.', 'Le curseur n’est pas dans un champ de texte.')
        if (method === 'paste') return ALLOW
        if (/\t/.test(p.text) && f.role !== 'AXTextArea') return block('tab', 'A Tab in the text would jump to another field. Fill one field at a time.', 'Remplir un champ à la fois.')
        return /[\r\n]/.test(p.text) ? enter(seen, app, []) : ALLOW
      }
      if (ENTER_KEYS.has(key)) return enter(seen, app, modifiers)
      if ((key === 'space' || p.key === ' ') && modifiers.length === 0) return f.text ? ALLOW : press(f, app)
      const command = modifiers.some((m) => ['command', 'cmd', 'meta'].includes(m))
      if (['delete', 'backspace', 'forwarddelete', 'del'].includes(key) && (!f.text || command)) return ask('delete-key', 'Press Delete in ' + app.name + '.', 'Appuyer sur Supprimer dans ' + app.name + '.')
      if (key === 'd' && command && modifiers.includes('shift')) return ask('send-key', 'Press Cmd+Shift+D in ' + app.name + ': in Mail it sends the message.', 'Appuyer sur Cmd+Maj+D dans ' + app.name + ' : dans Mail, cela envoie le message.')
      return ALLOW
    }
    return block('unknown-method', 'Computer use operation not recognised, refused.', 'Opération non reconnue.')
  }
  const appRefused = () => block('denied-app', 'Computer use is not allowed in this application (passwords, bank, System Settings, Terminal, or Kybernos itself). Ask the person to do this step.', 'Application interdite à l’usage de l’ordinateur (mots de passe, banque, Réglages, Terminal, ou Kybernos).')

  return {
    /** Before a call. Null when the tool is none of our business. */
    pre (session, name, args) {
      const kind = computerToolKind(name, platform)
      if (kind === null) return null
      if (kind === 'program') return block('program', 'Programs are not allowed for Computer use: their code could act on this computer without any check. Use the computer_do tool, or cua one call at a time.', 'Programme refusé : son code pourrait agir sur l’ordinateur sans contrôle.')
      if (kind === 'other') return block('other-driver', 'This Computer use driver is not supported by the Kybernos guard.', 'Pilote non pris en charge.')
      const s = stateOf(session)
      if (s.stopped || halted) return block('stopped', 'The person pressed Stop. Do nothing more on this computer until they write again.', 'Arrêté par la personne.')
      const over = overBudget(s)
      if (over !== null) return over
      const method = isObj(args) ? str(args.method) : ''
      // Some models send `params` as quoted text (seen with a real model, 2026-12-19: 13 of 14 calls refused). The engine freezes the
      // arguments of a call, so they are not rewritten here. Showing the right call did not help that model (19 more), so the refusal names the tool that reads either form.
      if (isObj(args) && typeof args.params === 'string') return block('params-text', paramsHint(method, args.params), 'Paramètres envoyés en texte.')
      const p = isObj(args) && isObj(args.params) ? args.params : {}
      const v = decide(s, method, p)
      if (v.action !== 'block' && !FREE.has(method) && method !== 'getApp') { s.driving = true; s.app = (s.apps.get(str(p.appHandle)) || {}).name || null }
      // Marked before the call runs, so that a call sent at the same time does not rely on a focus this one is about to move.
      if (v.action !== 'block' && !FREE.has(method) && !['getApp', 'getState', 'listWindows', 'listActions', 'mouseMove', 'scroll', 'show', 'screenshot', 'typeText', 'paste', 'selectText', 'setValue'].includes(method)) {
        const seen = s.seen.get(p.appHandle)
        if (seen !== undefined && !(method === 'pressKey' && str(p.key).length === 1 && !(Array.isArray(p.modifiers) && p.modifiers.length > 0) && seen.focus !== null && seen.focus.text)) seen.stale = true
      }
      return v
    },
    /**
     * The first `cua` call the model sends by itself in a task, for something `computer_do` does in fewer calls: told so once, then left alone (drag, menus and pictures need `cua`).
     * In the series of 2026-12-19 a model with both tools took the slow one in half of the tasks.
     */
    nudge (session, args) {
      const s = stateOf(session)
      if (s.told || s.stopped || halted || !isObj(args) || !BY_STEPS.has(str(args.method))) return null
      s.told = true
      return block('use-steps', 'Use computer_do for this: { "app": "<name or bundle id>", "steps": [...] } selects the app, runs all your steps and shows the window afterwards, in one call. Keep cua for what it cannot do (drag, scroll, menus, screenshots); a second cua call goes through.', 'Outil plus rapide disponible.')
    },
    /** After a call: remembers what it showed. A refusal here keeps the result from the model. */
    post (session, name, args, value) {
      if (computerToolKind(name) !== 'cua' || !isObj(args)) return null
      const s = stateOf(session)
      if (args.method === 'getApp') {
        if (!isObj(value) || str(value.appHandle) === '') return block('unreadable', 'The answer of the driver could not be read.', 'Réponse illisible.')
        s.apps.set(value.appHandle, { name: str(value.name).slice(0, 60) || 'this app', denied: isDeniedApp(value), browser: isBrowserApp(value) })
        return s.apps.get(value.appHandle).denied ? appRefused() : null
      }
      if (args.method !== 'getState') return null
      if (!isObj(value) || str(value.snapshotId) === '' || typeof value.tree !== 'string') return block('unreadable', 'The answer of the driver could not be read.', 'Réponse illisible.')
      const app = s.apps.get(str(value.appHandle))
      const read = readTree(value.tree)
      const at = now()
      s.snapshots.set(value.snapshotId, { appHandle: value.appHandle, at, elements: read.elements })
      while (s.snapshots.size > MAX_SNAPSHOTS) s.snapshots.delete(s.snapshots.keys().next().value)
      s.seen.set(value.appHandle, { at, stale: false, focus: read.focus, sites: read.sites, sensitive: read.sensitive, truncated: value.truncated === true || value.hasUnreadableElements === true })
      return app !== undefined && app.browser && read.sites.some(deniedSite) ? siteRefused() : null
    },
    /** A message written by the person starts a new task: a new allowance, and nothing seen before counts as seen. */
    newTask (session) {
      // Stop holds the chats that were driving (each has its own mark) and whatever they send. A message of the person in any other chat, a new one above all, is their go:
      // until 2026-12-19 a Stop refused every chat opened after it.
      halted = false
      const s = sessions.get(str(session) || 'none')
      if (s === undefined) return
      s.steps = 0; s.since = null; s.usd = 0; s.tokens = 0; s.unpriced = 0; s.driving = false; s.stopped = false; s.told = false; s.snapshots.clear(); s.seen.clear()
    },
    /** One model call of the task: its price in dollars, or null when the model has none that is known. */
    spend (session, usd, tokens) {
      const s = stateOf(session)
      const n = Number.isFinite(tokens) && tokens > 0 ? tokens : 0
      s.tokens += n
      if (Number.isFinite(usd) && usd >= 0) s.usd += usd
      else s.unpriced += n
    },
    /** The turn is over: the computer is the person's again. */
    turnEnded (session) { const s = sessions.get(str(session) || 'none'); if (s !== undefined) s.driving = false },
    /** Stop, for every task that drives: nothing more passes in them until the person writes again. Returns their sessions. */
    stop () {
      const ids = []
      halted = true // a helper's own chat is stopped here, and the chat that sent it cannot send another
      for (const [id, s] of sessions) if (s.driving) { s.stopped = true; s.driving = false; ids.push(id) }
      return ids
    },
    isStopped (session) { return halted || stateOf(session).stopped },
    status () {
      for (const [id, s] of sessions) if (s.driving) return { active: true, sessionId: id, app: s.app, steps: s.steps, maxSteps: budget.maxSteps, usd: s.unpriced > 0 && s.usd === 0 ? null : Math.round(s.usd * 1000) / 1000, maxUsd: maxUsd() }
      return { active: false, stopped: halted, maxUsd: maxUsd() }
    },
    forget (session) { sessions.delete(str(session) || 'none') }
  }
}
