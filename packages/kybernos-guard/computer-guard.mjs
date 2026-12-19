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
// The keyboard is the person's. Nothing here may bring an application to the front, and a window where somebody else writes pauses the task: the reading that shows that text is
// kept from the model (2026-12-19: the test window took the keyboard, and a message typed for another app went out to a model provider).
// With approvals off (Full access) the engine turns an `ask` into a refusal, so these never run silently.
import { isDoubtful, isGrave } from './computer-risk.mjs'

// Money is counted on every model call of the task, whatever its outcome: a task that fails has used its tokens too. `maxTokens` stands in when the model has no known price.
export const BUDGET = Object.freeze({ maxSteps: 120, maxMs: 15 * 60 * 1000, maxUsd: 2, maxTokens: 3000000 })
export const MAX_REPLANS = 2 // how many times a plan of computer_do that failed may be made again in one task
export const SENT_BEFORE = ' This step itself was sent.' // after a pause found once the call had run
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
  'com.revolut', 'com.n26', 'com.paypal', 'com.transferwise', 'com.apple.passbook', 'com.ledger', 'io.trezor', 'com.coinbase', 'com.binance', 'com.exodus',
  // erases whole disks
  'com.apple.diskutility'
]
const DENIED_NAMES = /(?:^|[^\p{L}])(?:keychain|trousseaux?|1password|bitwarden|dashlane|lastpass|keepass\w*|enpass|proton pass|nordpass|mots de passe|passwords|system settings|system preferences|reglages systeme|preferences systeme|terminal|iterm2?|warp|ghostty|kitty|alacritty|wezterm|script editor|editeur de script|automator|shortcuts|raccourcis|kybernos|revolut|n26|paypal|qonto|wise|ledger (?:live|wallet)|trezor(?: suite)?|metamask|coinbase|binance|disk utility|utilitaire de disque)(?:[^\p{L}]|$)|bank(?:ing)?(?:[^\p{L}]|$)|banque|banco/iu

export const isDeniedApp = ({ name = '', bundleId = '' }) => {
  const id = str(bundleId).toLowerCase()
  return DENIED_BUNDLES.some((b) => id === b || id.startsWith(b + '.') || id.startsWith(b + '-')) || /\.(?:[a-z0-9-]*bank|banque)[a-z0-9-]*(?:\.|$)/.test(id) || DENIED_NAMES.test(fold(name))
}

const BROWSER_BUNDLES = /^(?:com\.apple\.safari|com\.google\.chrome|org\.chromium|org\.mozilla|com\.microsoft\.edgemac|com\.brave\.browser|company\.thebrowser|com\.operasoftware|com\.vivaldi|com\.kagi|app\.zen-browser|com\.duckduckgo|ai\.perplexity\.comet|com\.openai\.atlas)/
const BROWSER_NAMES = /\b(?:safari|chrome|chromium|firefox|edge|brave|arc|dia|opera|vivaldi|orion|zen|duckduckgo|comet|atlas|browser|navigateur)\b/
export const isBrowserApp = ({ name = '', bundleId = '' }) => BROWSER_BUNDLES.test(str(bundleId).toLowerCase()) || BROWSER_NAMES.test(fold(name))

// ── forbidden sites ── « bank » anywhere in the host also refuses a food bank: a refusal too many is the side to err on here.
const DENIED_HOST_RE = /bank|banque|banco|sparkasse|boursorama|fortuneo|bnpparibas|societegenerale|societe-generale|credit-?agricole|credit-?mutuel|caisse-epargne|(?:^|\.)(?:lcl|cic)\.fr$|(?:^|\.)(?:ing|hsbc|n26|revolut|qonto|wise|paypal|chase|wellsfargo|citi|barclays|lloyds|natwest|santander|bbva|bunq|1password|bitwarden|lastpass|dashlane|nordpass|coinbase|binance|kraken|metamask|robinhood|etoro|degiro|traderepublic)\.[a-z.]{2,}$|(?:^|\.)dashboard\.stripe\.com$|^passwords\.google\.com$|(?:^|\.)kybernos\.dev$/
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
  'confirm', 'confirmer', 'confirmar?', 'bestatigen', 'conferma(?:re)?', 'bevestigen', 'подтвердить', 'approve', 'approuver', 'allow', 'autoriser', 'accept', 'accepte', 'accepter', 'aceptar', 'akzeptieren', 'accetta', 'agree', 'autorise', 'permitir', 'erlauben', 'consenti', 'grant', 'sign', 'signer', 'install', 'installer', 'uninstall', 'desinstaller', 'reset', 'reinitialiser',
  'skicka', 'gonder', 'wyslij', 'tweet', 'virer', 'passer (?:la |ma )?commande', 'book (?:now|it)', 'reserver', 'invite', 'inviter', 'unsubscribe', 'se desabonner', 'log ?out', 'se deconnecter', 'force quit', 'forcer a quitter',
  'paper ?plane', 'arrow\\.up(?:\\.circle)?(?:\\.fill)?' // the pictures of a send button
]) + '(?!\\p{L})|发送|傳送|删除|刪除|支付|付款|购买|確認|确认|送信|削除|支払|購入|보내기|삭제|결제|확인|ارسال|إرسال|حذف|دفع|تاكيد|تأكيد', 'iu')
const YES_RE = /^(?:ok|yes|oui|si|ja|sim|да|是|はい|نعم)[.!]?$/iu
// « Continue » accepts whatever the window says (a welcome window of Calendar went that way without a card, 2026-12-19). « Continue reading » is only a link.
const GO_ON_RE = /^(?:continue[rz]?|continuar|continua|weiter|fortfahren|proceed|poursuivre)(?:\s+(?:with|as|to|anyway|avec|en tant que|vers|quand meme|mit|con|como)(?!\p{L}).*)?[.!>›→\s]*$/iu
// A word dressed up: letters of two alphabets in one word, letters set apart (« S e n d »), or a drawing in place of the word.
// Nothing but the word: « Continue with Google » signs in, « Continue anyway » passes over a warning.
const BARE_GO_ON_RE = /^(?:continue[rz]?|continuar|continua|weiter|fortfahren|poursuivre)[.!>›→\s]*$/iu
const MIXED_RE = /(?=[\p{L}]*\p{Script=Latin})(?=[\p{L}]*[\p{Script=Cyrillic}\p{Script=Greek}])\p{L}{2,}/u
const SENDS_SIGN_RE = /[➢-➤✈✉📤📨🛩🗑]/u
export const isSensitiveLabel = (label) => {
  const l = fold(str(label).replace(/\p{Cf}/gu, '')), joined = /^(?:\p{L} ){2,}\p{L}$/u.test(l) ? l.replace(/ /g, '') : l
  return SENSITIVE_RE.test(joined) || YES_RE.test(l) || GO_ON_RE.test(l) || MIXED_RE.test(l) || SENDS_SIGN_RE.test(l)
}
const CANCEL_RE = /^(?:cancel|annuler|undo|revert|retablir|abbrechen|cancelar|annulla)(?!\p{L})/iu
const CREATE_RE = /(?<!\p{L})(?:new|add|create|compose|nouveau|nouvelle|ajouter|creer|neu|nuevo|nueva|nuovo)(?!\p{L})/iu

// ── the accessibility tree ──
const TEXT_ROLES = new Set(['AXTextField', 'AXTextArea', 'AXComboBox'])
const CONTENT_ROLES = new Set(['AXStaticText', 'AXCell', 'AXRow', 'AXOutlineRow', 'AXWindow', 'AXHeading'])
const unquote = (s) => { try { return JSON.parse(s.replace(/\\u\{([0-9a-fA-F]+)\}/g, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\'/g, "'").replace(/\\0/g, '')) } catch { return s.slice(1, -1) } }

// A password is never read nor written, also in a field that the application forgot to declare as one: its name, its identifier, or the words just before it say so.
const PASSWORD_RE = /(?<!\p{L})(?:passwords?|passwd|pwd|pass ?codes?|pass ?phrases?|pin(?: code)?|code pin|mots? de passe|code secret|cvv2?|cvc2?|security codes?|code de securite|(?:one[- ]time|verification|2fa) codes?|code de verification|otp|(?:api|secret|private) keys?|cle (?:d['’])?api|cle (?:secrete|privee)|recovery phrase|secret phrase|phrase secrete|contrasenas?|senhas?|passwort|kennwort|wachtwoord|parola d['’]ordine|haslo|lozinka|sifre|парол[ья])(?!\p{L})|密码|密碼|パスワード|暗証番号|비밀번호|كلم[ةه] (?:المرور|السر)/iu
const PASSWORD_ID_RE = /passw|pass(?:code|phrase)|(?:^|[^a-z])pwd|motdepasse|mot[-_]de[-_]passe/i
const CONTROLS = new Set(['AXButton', 'AXCheckBox', 'AXRadioButton', 'AXSwitch', 'AXLink', 'AXMenuItem', 'AXMenuButton', 'AXPopUpButton', 'AXTab', 'AXImage', 'AXWebArea', 'AXDisclosureTriangle', 'AXStaticText', 'AXHeading', 'AXWindow', 'AXGroup', 'AXCell', 'AXRow', 'AXOutlineRow'])
export const saysPassword = (text) => PASSWORD_RE.test(fold(text))
const HIDDEN = '"(hidden)"'
const MASKED = /^[\s•●∙⦁·*‧⬤]*$/u // what macOS shows in place of a password

/**
 * A reading without what its password fields hold: { tree, exposed }. `exposed`: one of them was readable, so a picture of the window would show it too.
 * Names stay, so that the field can be spoken of; its value, its selection, all that is inside it, and the same text repeated alone elsewhere go.
 */
export function hideSecrets (tree) {
  const { secrets } = readTree(tree)
  if (secrets.size === 0) return { tree, exposed: false }
  const shown = new Set([...secrets.values()].flatMap((x) => [x.el.value, x.el.selected, ...(x.inside ? [x.el.name, x.el.label] : [])]).filter((v) => v !== '' && !MASKED.test(v)))
  const QUOTED = /\sactions=\[(?:"(?:[^"\\]|\\.)*"|[^\]"])*\]|(?:([A-Za-z]+)=|(= ))?("(?:[^"\\]|\\.)*")|\sselection=\[[^\]]*\]|\s(?:value|selectedText|valueDescription)=[^\s"]\S*/g
  const lines = tree.split('\n').map((line, i) => {
    const secret = secrets.get(i)
    return line.replace(QUOTED, (all, key, eq, quoted) => {
      if (/^\sactions=/.test(all)) return all
      if (quoted === undefined) return secret === undefined ? all : /^\sselection/.test(all) ? '' : all.slice(0, all.indexOf('=') + 1) + HIDDEN
      const text = unquote(quoted), put = (key ? key + '=' : eq || '') + HIDDEN
      if (text === '') return all
      if (shown.has(text) && (text.length > 3 || secret !== undefined)) return put
      return secret !== undefined && (secret.inside || eq || (key && !['description', 'help', 'placeholder', 'id', 'url'].includes(key))) ? put : all
    })
  })
  return { tree: lines.join('\n'), exposed: shown.size > 0 }
}

/** One line of the driver's tree (`- [5] AXButton "Send" description="…"`), or null. Quoted text is escaped by the driver, so a page cannot forge a line. */
export function parseTreeLine (line) {
  const m = /^(\s*)- (?:\[([^\]]+)\] )?(AX\w+|\S+)(.*)$/.exec(line)
  if (m === null) return null
  const texts = {}
  // The advertised actions (`actions=["AXPress"]`) are not words of the element: read as its name, they made a button with no name look named.
  const rest = m[4].replace(/("(?:[^"\\]|\\.)*")|\sactions=\[(?:"(?:[^"\\]|\\.)*"|[^\]"])*\]/g, (all, quoted) => quoted || '')
  const bare = rest.replace(/(?:([A-Za-z]+)=|(= ))?("(?:[^"\\]|\\.)*")/g, (all, key, eq, quoted) => { const k = key || (eq ? 'value' : 'title'); if (texts[k] === undefined) texts[k] = unquote(quoted); return ' ' })
  const subrole = (/\bsubrole=(\S+)/.exec(bare) || [])[1] || ''
  const isText = TEXT_ROLES.has(m[3]) || (m[3] === 'AXWebArea' && texts.url === 'about:blank') // the body of a message being written, in Mail: a page of its own
  const name = [texts.title, texts.description, texts.help, texts.placeholder].filter(Boolean).join(' ').slice(0, 400) // the label without the value, which a press may change
  return {
    level: m[1].length / 2,
    id: m[2] === undefined ? null : m[2],
    role: m[3],
    subrole,
    secure: /secure|password/i.test(subrole + ' ' + m[3]) || (!CONTROLS.has(m[3]) && (isText || texts.value !== undefined) && (saysPassword(name) || PASSWORD_ID_RE.test(texts.id || ''))),
    focused: /(?:^|\s)focused(?=\s|$)/.test(bare),
    text: isText,
    url: texts.url || '',
    value: texts.value || '',
    selected: texts.selectedText || '',
    disabled: /(?:^|\s)disabled(?=\s|$)/.test(bare),
    writable: !/\bvalueWritable=false\b/.test(bare),
    label: [texts.title, texts.description, texts.help, texts.placeholder, isText ? '' : texts.value].filter(Boolean).join(' ').slice(0, 400),
    name,
    identifier: texts.id || ''
  }
}

export function readTree (tree) {
  const elements = new Map()
  const open = []
  let focus = null
  const sites = []
  const disabled = [] // the driver gives them no number
  const secrets = new Map() // line number -> a password field, or what is inside one
  let sensitive = false, last = null
  for (const [at, line] of str(tree).split('\n').entries()) {
    const el = parseTreeLine(line)
    if (el === null) continue
    while (open.length > 0 && open[open.length - 1].level >= el.level) open.pop()
    // A web button often carries its words in a child: a control without words of its own borrows them.
    for (const up of open) if (up.own === '' && !up.text && el.label !== '' && up.label.length < 200) up.label = (up.label + ' ' + el.label).trim()
    const up = open[open.length - 1]
    if (el.role === 'AXStaticText' && el.value !== '') { const body = open.find((x) => x.text && x.role === 'AXWebArea'); if (body !== undefined) body.value += (body.value === '' ? '' : '\n') + el.value } // a message holds its text in lines of their own
    if (el.text && el.name === '' && ((last !== null && last.level === el.level && last.role === 'AXStaticText' && saysPassword(last.label)) || (up !== undefined && ['AXGroup', 'AXCell', 'AXRow'].includes(up.role) && saysPassword(up.name)))) el.secure = true
    // A form often has its words beside the field, not on it (« Subject: » in Mail).
    if (el.text && el.name === '' && last !== null && last.level === el.level && last.role === 'AXStaticText' && /^.{1,40}[:：]$/.test(last.label.trim())) el.name = el.label = last.label.trim().replace(/\s*[:：]$/, '')
    const inside = open.some((x) => x.secure)
    if (inside || el.secure) { el.secure = true; secrets.set(at, { el, inside }) }
    last = el
    el.own = el.label
    el.inPage = open.some((up) => up.role === 'AXWebArea')
    open.push(el)
    if (el.id !== null) elements.set(el.id, el)
    if (el.disabled) disabled.push(el)
    if (el.focused) focus = el // the deepest one wins: a window or a web area can be "focused" around it
    if (el.role === 'AXWebArea' && el.url !== '') sites.push(el.url)
  }
  for (const el of elements.values()) if (!el.text && !CONTENT_ROLES.has(el.role) && isSensitiveLabel(el.label)) sensitive = true
  return { elements, focus, sites, sensitive, disabled, secrets }
}

// ── somebody else is writing ──
export const SETTLE_MS = 5000 // how long a press may still change the fields of a window by itself
const HAS_LETTER = /\p{L}/u

/** What was put into `before` to make `after`, or null when `after` is not `before` with something added. */
const added = (before, after) => {
  if (after.length <= before.length) return null
  let i = 0
  while (i < before.length && before[i] === after[i]) i += 1
  return after.endsWith(before.slice(i)) ? after.slice(i, after.length - (before.length - i)) : null
}

/**
 * Did somebody else write in this field? `was`: { value, expected } of the reading before, `expected` being what Kaby put there since (undefined: nothing).
 * `typed`: how many characters Kaby typed since. `moving`: Kaby pressed something just before, which may change a field by itself.
 */
export function foreignText (was, el, { typed = 0, moving = false } = {}) {
  const now = el.value
  if (now === was.value || now === was.expected) return false
  if (was.expected !== undefined) { const more = added(was.expected, now); return more !== null && HAS_LETTER.test(more) } // a date or a number the app reformats is not somebody
  if (typed > 0) return now.length - el.selected.length > was.value.length + typed // a completion the app proposes is selected
  if (!moving) return true
  const more = was.value === '' ? null : added(was.value, now)
  return more !== null && HAS_LETTER.test(more)
}

// ── verdicts ──
const ALLOW = Object.freeze({ action: 'allow' })
const verdict = (action, ruleId, en, fr) => ({ action, ruleId: 'computer-' + ruleId, kind: 'computer', reason: { en, fr } })
const block = (ruleId, en, fr) => verdict('block', ruleId, en, fr)
const ask = (ruleId, en, fr) => verdict('ask', ruleId, en, fr)

const FREE = new Set(['getCapabilities', 'listApps', 'findApps', 'getActionSchema'])
const READS = new Set(['listWindows', 'listActions', 'mouseMove', 'scroll', 'launchApp', 'show'])
const BY_STEPS = new Set(['getCapabilities', 'getApp', 'listWindows', 'getState', 'invoke', 'setValue', 'typeText'])
const SAFE_ACTIONS = new Set(['showmenu', 'scrolltovisible', 'increment', 'decrement', 'cancel', 'showdefaultui', 'showalternateui'])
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
      s = { apps: new Map(), snapshots: new Map(), seen: new Map(), views: new Map(), steps: 0, since: null, usd: 0, tokens: 0, unpriced: 0, driving: false, app: null, stopped: false, told: false, paused: null, fields: new Map(), failed: 0, grant: null, groups: new Set(), deeds: [], puts: new Map(), order: 0, again: null, yes: null, led: null }
      sessions.set(key, s)
      if (sessions.size > MAX_SESSIONS) for (const [k, old] of sessions) if (!old.driving && k !== key) { sessions.delete(k); break }
    }
    return s
  }
  const deniedSite = (url) => isDeniedSite(url, { ownPorts })

  const overBudget = (s, long) => {
    if (s.since === null) s.since = now()
    s.steps += 1
    if (long !== true && (s.steps > budget.maxSteps || now() - s.since > budget.maxMs)) { // `long`: a test run the person signed for, which has its own count for the day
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

  /** What was last read of the text fields of one window, what Kaby did to them since, and whether somebody else wrote there. */
  const fieldsOf = (s, value, read) => {
    const key = value.appHandle + ' ' + (value.windowId || value.focusedWindowId || '')
    const old = s.fields.get(key)
    const site = read.sites.join(' ')
    const app = s.apps.get(str(value.appHandle)) || {}
    const count = new Map(), fields = new Map()
    const sign = (el) => [el.role, el.subrole, el.identifier, el.label].join('|')
    const texts = [...read.elements.values()].filter((el) => el.text && !el.secure && el.writable && !(app.browser && !el.inPage))
    for (const el of texts) count.set(sign(el), (count.get(sign(el)) || 0) + 1)
    let foreign = false
    for (const el of texts) {
      const k = sign(el)
      if (count.get(k) > 1) continue // two fields that look the same cannot be told apart from one reading to the next
      const was = old !== undefined && old.site === site ? old.fields.get(k) : undefined
      if (was !== undefined && foreignText(was, el, { typed: old.typed, moving: now() - old.pressed <= SETTLE_MS })) foreign = true
      fields.set(k, { value: el.value, expected: undefined })
    }
    if (!foreign) s.fields.set(key, { site, fields, typed: 0, pressed: old === undefined ? -Infinity : old.pressed, sign })
    return foreign
  }
  /** Kaby is about to act, or has just acted, in an application: what its fields may show next. */
  const acted = (s, method, p, before) => {
    if (FREE.has(method) || ['getApp', 'getState', 'listWindows', 'listActions', 'mouseMove', 'scroll', 'screenshot', 'selectText'].includes(method)) return
    const el = method === 'setValue' ? (s.snapshots.get(str(p.snapshotId)) || { elements: new Map() }).elements.get(String(p.elementId)) : undefined
    for (const [key, w] of s.fields) {
      if (!key.startsWith(str(p.appHandle) + ' ')) continue
      if (method === 'setValue') { const f = el === undefined ? undefined : w.fields.get(w.sign(el)); if (f !== undefined) f.expected = str(p.value) } else {
        w.pressed = now()
        if (before && method === 'typeText') w.typed += str(p.text).length
        if (before && method === 'pressKey' && (str(p.key).length === 1 || fold(p.key) === 'space')) w.typed += 1
        if (method === 'paste') w.typed = Infinity
      }
    }
  }
  /** What an approval is about: this action on this element (or with the cursor there), whatever its number is in the next reading. */
  const gripOf = (s, method, p) => {
    const sign = (el) => [el.role, el.subrole, el.identifier, el.label].join('|')
    const snap = s.snapshots.get(str(p.snapshotId))
    const el = snap === undefined ? undefined : snap.elements.get(String(p.elementId))
    const focus = (s.seen.get(p.appHandle) || {}).focus
    const on = p.elementId !== undefined ? el : focus
    return on === undefined || on === null ? null : JSON.stringify([p.appHandle, method, p.windowId, sign(on), p.action, p.key, p.modifiers, p.text])
  }
  // ── never twice ── seen 2026-12-19: a model that was not sure its press had worked sent its whole plan again, and a button was pressed four times instead of two.
  // What a call does that must not be done twice: a press, a key that acts, text added at the cursor. Null for what can be repeated without harm (a field set to a text, a move, a choice in a list).
  const PASSIVE = new Set([...CONTENT_ROLES, 'AXTab', 'AXRadioButton', 'AXPopUpButton', 'AXMenuButton'])
  const signOf = (el) => [el.role, el.subrole, el.identifier, el.name || el.label].join('|')
  const deedOf = (kind, el, more = '') => (!el || el.secure || (kind === 'press' && (el.text || PASSIVE.has(el.role))) ? null : kind + ' ' + more + ' ' + signOf(el))
  const selectsAll = (p) => fold(p.key) === 'a' && Array.isArray(p.modifiers) && p.modifiers.length === 1 && p.modifiers[0] === 'command'
  const callOf = (s, method, p) => {
    const snap = s.snapshots.get(str(p.snapshotId)), el = snap === undefined ? undefined : snap.elements.get(String(p.elementId))
    const focus = (s.seen.get(p.appHandle) || {}).focus
    if (method === 'click' || method === 'invoke' || (method === 'performAction' && ['press', 'pick', 'open', 'confirm'].includes(fold(p.action).replace(/^ax/, '')))) return deedOf('press', el)
    if (method === 'typeText' || method === 'paste') return deedOf('type', focus, str(p.text))
    if (method !== 'pressKey' || selectsAll(p)) return null
    const keys = [...(Array.isArray(p.modifiers) ? p.modifiers : []), ...(str(p.key).length > 1 ? str(p.key).split('+') : [str(p.key)])].map(fold)
    return FREE_KEYS.has(keys[keys.length - 1].replace(/[^a-z0-9]/g, '')) ? null : deedOf('key', focus, keys.join('+'))
  }
  const nameOf = (s, handle) => (s.apps.get(str(handle)) || {}).name || ''
  /** The steps sent together (one call of computer_do, one plan of it) count as one: what they repeat, they mean to repeat. */
  const planOf = (callId) => str(callId).replace(/-\d+$/, '')
  const controls = (read) => new Set([...read.elements.values()].filter((el) => !el.text && !CONTENT_ROLES.has(el.role)).map(signOf))
  /**
   * The same thing, already done for this request by an earlier plan, on the same screen. It is new work, not a repetition, when Kaby has put another text in a field since
   * (the next row of a form), or when most of the controls are others (the next page of an assistant).
   */
  const earlier = (s, app, what, plan, puts) => {
    const now = (s.views.get(app) || {}).controls || new Set()
    return s.deeds.findLast((d) => {
      if (d.app !== app || d.what !== what || d.plan === plan) return false
      for (const [key, put] of puts) if (put.app === app && put.order > d.order && put.value !== (d.values.get(key) ?? '')) return false
      const shared = [...d.controls].filter((c) => now.has(c)).length
      return shared * 2 >= Math.max(d.controls.size, now.size)
    })
  }
  const bareTree = (tree) => str(tree).replace(/("(?:[^"\\]|\\.)*")|\sfocused(?=\s|$)|\sselection=\[[^\]]*\]/gm, (all, quoted) => quoted || '')
  /** Kaby has acted: kept for the rest of the request. */
  const note = (s, method, p, callId) => {
    const app = nameOf(s, p.appHandle), what = callOf(s, method, p), view = s.views.get(app) || { values: new Map(), controls: new Set(), tree: '' }
    if (what === null && method !== 'setValue') return
    for (const d of s.deeds) if (d.app === app && d.tree !== undefined) d.tree = undefined // what the window shows from here on is the doing of this one
    s.order += 1
    const field = method === 'setValue' ? (s.snapshots.get(str(p.snapshotId)) || { elements: new Map() }).elements.get(String(p.elementId)) : method === 'typeText' ? (s.seen.get(p.appHandle) || {}).focus : null
    if (what !== null) {
      s.deeds.push({ app, what, plan: planOf(callId), order: s.order, values: view.values, controls: view.controls, tree: view.tree, changed: false })
      s.again = null
    }
    if (field) s.puts.set(app + ' ' + signOf(field), { app, order: s.order, value: method === 'setValue' ? str(p.value) : field.value + str(p.text) })
  }
  const ALREADY = (d) => (d.changed
    ? 'Already done for this request, and the window changed after it. It was not done again. Say what was done; only when the request itself asks for it one more time (the next page, one more), send the step with again: true.'
    : 'Already done for this request. Nothing in the window showed it, which is usual for many buttons and does not mean that it failed. It was not done again: do not retry, tell the person it was done once and that nothing visible changed.')
  const pause = (s, app, why) => { s.paused = { app: app || null, why }; s.driving = false; s.snapshots.clear(); s.seen.clear() }
  const PAUSED = {
    typing: ['Paused: somebody is using the window of {app}. What they typed was kept from you. Do nothing more on this computer: say that you paused and why, and wait for their next message.', 'En pause : quelqu’un écrit dans la fenêtre de {app}.'],
    front: ['Paused: {app} came to the front and may have taken the keyboard of the person. Do nothing more on this computer: say that you paused and why, and wait for their next message.', 'En pause : {app} est passée au premier plan.']
  }
  const pausedVerdict = (s) => { const name = s.paused.app || 'this app'; const [en, fr] = PAUSED[s.paused.why]; return block(s.paused.why === 'front' ? 'took-front' : 'person-typing', en.replace('{app}', name), fr.replace('{app}', name)) }

  /** Kaby has written or made something in this app for this request: giving it up is the person's choice (Escape removed an event just made in Calendar, 2026-12-19). A text to search for is nothing to lose. */
  const madeHere = (s, app) => [...s.puts].some(([key, put]) => put.app === app.name && !key.includes('|AXSearchField|')) || s.deeds.some((d) => d.app === app.name && d.what.startsWith('press ') && CREATE_RE.test(fold(d.what)))
  const UNDO = { key: { en: 'Press Escape', fr: 'Appuyer sur Échap' }, back: { en: 'Undo', fr: 'Annuler' } }
  const undo = (app, { en, fr }) => ask('undo', en + ' in ' + app.name + ': it may cancel or delete what was just made there.', fr + ' dans ' + app.name + ' : cela peut annuler ou supprimer ce qui vient d’y être fait.')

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

  /**
   * What a small model may still say about this step (computer-risk.mjs), or null when the rules have the last word: { asked, floor, group, view }.
   * Asked by the rules: a bare « Continue » or « OK », and Escape or Cancel after something was made, in a window read whole that speaks of nothing a person decides. What Kaby wrote there
   * makes it « medium » at least: the press may hand it in, or lose it. Not asked by the rules: a button that says little, which a rating can only raise.
   */
  const openOf = (s, method, p, v) => {
    const app = s.apps.get(str(p.appHandle)), seen = s.seen.get(p.appHandle), view = app && s.views.get(app.name)
    if (!app || !seen || !view || !['click', 'invoke', 'performAction', 'pressKey'].includes(method)) return null
    const snap = s.snapshots.get(str(p.snapshotId)), el = method === 'pressKey' ? null : snap && snap.elements.get(String(p.elementId))
    if (method !== 'pressKey' && !el) return null
    const label = el ? el.label.trim() : '', undoing = v.action === 'ask' && v.ruleId === 'computer-undo'
    const onward = v.action === 'ask' && v.ruleId === 'computer-sensitive' && (BARE_GO_ON_RE.test(fold(label)) || YES_RE.test(fold(label)))
    const doubtful = v.action === 'allow' && el && !el.text && !CONTENT_ROLES.has(el.role) && isDoubtful(label)
    if (!undoing && !onward && !doubtful) return null
    const words = [...str(view.tree).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => unquote(m[0])).filter((w) => w.trim() !== '' && w !== label), text = words.join(' · ')
    if (!doubtful && (seen.exposed || seen.truncated || [...(snap ? snap.elements.values() : [])].some((x) => x.secure) || isGrave(text))) return null
    const made = madeHere(s, app), wrote = [...s.puts.values()].some((put) => put.app === app.name)
    const step = undoing ? v.reason.en.split(':')[0] : 'Click "' + label.slice(0, 60) + '"'
    return { asked: !doubtful, floor: wrote && !doubtful ? 'medium' : 'low', group: app.name + '|' + (undoing ? 'undo' : onward ? 'onward' : 'ending'), view: { app: app.name, step, controls: [...view.labels], text, made, undoing } }
  }

  const decide = (s, method, p) => {
    if (FREE.has(method)) return ALLOW
    if (method === 'getApp') return isDeniedApp({ name: p.selector, bundleId: p.selector }) ? appRefused() : ALLOW
    const app = s.apps.get(str(p.appHandle))
    if (app === undefined) return block('unknown-app', 'This app was not selected in this task. Call getApp first.', 'Application non sélectionnée.')
    if (app.denied) return appRefused()
    if (p.useSystemInput === true) return block('system-input', 'The real mouse and keyboard belong to the person. Work in the background.', 'La vraie souris et le vrai clavier restent à la personne.')
    if (method === 'activate' || (method === 'performAction' && /^(?:ax)?raise$/.test(fold(p.action)))) return block('foreground', 'Never bring an application to the front: it would take the keyboard of the person. Work in the background, or ask the person to do this step.', 'Une application ne passe jamais au premier plan.')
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
    if (method === 'screenshot') {
      if (seen === undefined) return readFirst('What this window shows is not known yet.')
      return seen.exposed ? block('secret-shown', 'A password can be read in this window, so no picture of it is taken. Read it with getState instead: the password is left out.', 'Un mot de passe est lisible dans cette fenêtre : pas de capture.') : ALLOW
    }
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
        if (name === 'cancel' && madeHere(s, app)) return undo(app, UNDO.back)
        if (SAFE_ACTIONS.has(name)) return ALLOW
        if (el.text && name.endsWith('.axfocused.set')) return ALLOW // only moves the cursor
        if (name === 'confirm' && el.subrole === 'AXSearchField') return ALLOW
        if (!['press', 'pick', 'open'].includes(name)) return ask('action', 'Run "' + str(p.action).slice(0, 60) + '" in ' + app.name + '.', 'Lancer « ' + str(p.action).slice(0, 60) + ' » dans ' + app.name + '.')
      }
      if (!el.text && !CONTENT_ROLES.has(el.role) && CANCEL_RE.test(fold(el.label).trim()) && madeHere(s, app)) return undo(app, { en: 'Click "' + el.label.slice(0, 60) + '"', fr: 'Cliquer sur « ' + el.label.slice(0, 60) + ' »' })
      return press(el, app)
    }

    if (method === 'typeText' || method === 'paste' || method === 'pressKey' || method === 'sendKeyEvent') {
      if (method === 'sendKeyEvent') return p.direction === 'up' ? ALLOW : ask('key-hold', 'Hold a key down in ' + app.name + '.', 'Maintenir une touche dans ' + app.name + '.')
      const parts = str(p.key).length > 1 ? str(p.key).split('+') : [str(p.key)]
      const key = ['\r', '\n'].includes(p.key) ? 'enter' : fold(parts[parts.length - 1]).replace(/[^a-z0-9]/g, '')
      const modifiers = [...(Array.isArray(p.modifiers) ? p.modifiers : []), ...parts.slice(0, -1)].map(fold)
      if (method === 'pressKey' && madeHere(s, app)) {
        if (['escape', 'esc'].includes(key) && !(seen && seen.focus && seen.focus.subrole === 'AXSearchField')) return undo(app, UNDO.key)
        if (key === 'z' && modifiers.some((m) => ['command', 'cmd', 'meta'].includes(m))) return undo(app, UNDO.back)
      }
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
    pre (session, name, args, callId = '') {
      const kind = computerToolKind(name, platform)
      if (kind === null) return null
      if (kind === 'program') return block('program', 'Programs are not allowed for Computer use: their code could act on this computer without any check. Use the computer_do tool, or cua one call at a time.', 'Programme refusé : son code pourrait agir sur l’ordinateur sans contrôle.')
      if (kind === 'other') return block('other-driver', 'This Computer use driver is not supported by the Kybernos guard.', 'Pilote non pris en charge.')
      const s = stateOf(session)
      if (s.stopped || halted) return block('stopped', 'The person pressed Stop. Do nothing more on this computer until they write again.', 'Arrêté par la personne.')
      if (s.paused !== null) return pausedVerdict(s)
      const over = overBudget(s, isObj(args) && args.long)
      if (over !== null) return over
      if (s.failed > MAX_REPLANS) return block('replans', 'The plan failed ' + s.failed + ' times. Do nothing more on this computer: say what is done and what is left, and wait for the next message.', 'Le plan a échoué trop de fois.')
      const method = isObj(args) ? str(args.method) : ''
      // Some models send `params` as quoted text (seen with a real model, 2026-12-19: 13 of 14 calls refused). The engine freezes the
      // arguments of a call, so they are not rewritten here. Showing the right call did not help that model (19 more), so the refusal names the tool that reads either form.
      if (isObj(args) && typeof args.params === 'string') return block('params-text', paramsHint(method, args.params), 'Paramètres envoyés en texte.')
      const p = isObj(args) && isObj(args.params) ? args.params : {}
      let v = decide(s, method, p)
      const what = v.action === 'block' ? null : callOf(s, method, p)
      const before = what === null ? undefined : earlier(s, nameOf(s, p.appHandle), what, planOf(callId), s.puts)
      if (before !== undefined) {
        const steps = str(callId).includes('#'), meant = s.again !== null && s.again === planOf(callId)
        if (steps && !meant) return block('already-done', ALREADY(before), 'Déjà fait pour cette demande : pas refait.')
        if (steps ? !before.changed : !(args.alone === true && before.changed)) { // nobody but the person can tell whether the first one worked
          const name = what.split('|').pop().slice(0, 60), app = nameOf(s, p.appHandle)
          v = ask('again', 'Do it again in ' + app + ': "' + name + '" was already used for this request.', 'Recommencer dans ' + app + ' : « ' + name + ' » a déjà servi pour cette demande.')
        }
      }
      let granted = false
      if (s.grant !== null && v.action !== 'block') { const g = s.grant; if (v.action === 'ask' || g.grip === gripOf(s, method, p)) { s.grant = null; if (now() <= g.until && g.grip === gripOf(s, method, p)) { v = ALLOW; granted = true; s.yes = str(callId) } } }
      const open = granted ? null : openOf(s, method, p, v)
      if (open !== null) v = v.action === 'allow' ? { action: 'allow', ruleId: 'computer-risk', reason: { en: open.view.step + ' in ' + open.view.app + '.', fr: 'Cliquer sur « ' + open.view.step.slice(7, -1) + ' » dans ' + open.view.app + '.' }, open } : { ...v, open }
      if (v.action !== 'block' && !FREE.has(method) && method !== 'getApp') { s.driving = true; s.app = (s.apps.get(str(p.appHandle)) || {}).name || null }
      if (v.action !== 'block') acted(s, method, p, true)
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
      if (s.told || s.stopped || s.paused !== null || halted || !isObj(args) || !BY_STEPS.has(str(args.method))) return null
      s.told = true
      return block('use-steps', 'Use computer_do for this: { "app": "<name or bundle id>", "steps": [...] } selects the app, runs all your steps and shows the window afterwards, in one call. Keep cua for what it cannot do (drag, scroll, menus, screenshots); a second cua call goes through.', 'Outil plus rapide disponible.')
    },
    /** After a call: remembers what it showed. A refusal here keeps the result from the model. */
    post (session, name, args, value, callId = '', exposed = false) {
      if (computerToolKind(name) !== 'cua' || !isObj(args)) return null
      const s = stateOf(session)
      if (args.method === 'getApp') {
        if (!isObj(value) || str(value.appHandle) === '') return block('unreadable', 'The answer of the driver could not be read.', 'Réponse illisible.')
        s.apps.set(value.appHandle, { name: str(value.name).slice(0, 60) || 'this app', denied: isDeniedApp(value), browser: isBrowserApp(value), bundleId: str(value.bundleId), front: undefined })
        return s.apps.get(value.appHandle).denied ? appRefused() : null
      }
      const p = isObj(args.params) ? args.params : {}
      if (!(isObj(value) && value.dispatched === false)) note(s, args.method, p, callId)
      else if (args.method === 'invoke' && s.yes !== null && s.yes === str(callId)) s.grant = { grip: gripOf(s, 'click', p), until: now() + 10000 } // the element took no press: the click that replaces it has the same yes
      if (isObj(value) && value.foregroundChanged === true) { pause(s, (s.apps.get(str(p.appHandle)) || {}).name, 'front'); return pausedVerdict(s) }
      if (args.method === 'performAction' && str(p.action) === 'AXWebArea.AXFocused.Set' && !(isObj(value) && value.dispatched === false)) {
        const el = (s.snapshots.get(str(p.snapshotId)) || { elements: new Map() }).elements.get(String(p.elementId))
        s.led = el !== undefined && el.text ? { handle: str(p.appHandle), sign: signOf(el) } : null
      } else if (!FREE.has(args.method) && !['getState', 'typeText'].includes(args.method) && !(args.method === 'pressKey' && (selectsAll(p) || (p.key === 'left' && !p.modifiers)))) s.led = null // select all, then left: how its text cursor is put there
      if (args.method !== 'getState') { acted(s, args.method, p, false); return null }
      if (!isObj(value) || str(value.snapshotId) === '' || typeof value.tree !== 'string') return block('unreadable', 'The answer of the driver could not be read.', 'Réponse illisible.')
      const app = s.apps.get(str(value.appHandle))
      const read = readTree(value.tree)
      if (value.alone !== true && fieldsOf(s, value, read)) { // `alone`: a screen of Kaby's own, where a page that changes a field is nobody typing
        pause(s, app && app.name, 'typing'); return pausedVerdict(s)
      }
      // Mail took the cursor into the body of its message and then shows no field with the cursor at all (2026-12-19). It is there when the body took it, nothing moved it since and no other element has it.
      if (read.focus === null && s.led !== null && s.led.handle === value.appHandle) { const same = [...read.elements.values()].filter((el) => signOf(el) === s.led.sign); if (same.length === 1) read.focus = same[0] }
      const at = now()
      s.snapshots.set(value.snapshotId, { appHandle: value.appHandle, at, elements: read.elements })
      while (s.snapshots.size > MAX_SNAPSHOTS) s.snapshots.delete(s.snapshots.keys().next().value)
      const title = nameOf(s, value.appHandle), bare = bareTree(value.tree)
      for (const d of s.deeds) if (d.app === title && d.tree !== undefined && d.tree !== bare) d.changed = true
      s.views.set(title, { tree: bare, labels: [...read.elements.values()].filter((el) => !el.text && !CONTENT_ROLES.has(el.role) && el.label !== '').map((el) => el.label), controls: controls(read), values: new Map([...read.elements.values()].filter((el) => el.text && !el.secure).map((el) => [title + ' ' + signOf(el), el.value])) })
      s.seen.set(value.appHandle, { at, stale: false, exposed, focus: read.focus, sites: read.sites, sensitive: read.sensitive, truncated: value.truncated === true || value.hasUnreadableElements === true })
      return app !== undefined && app.browser && read.sites.some(deniedSite) ? siteRefused() : null
    },
    /** A call that ended in an error: unless the driver says that it did nothing, it may have acted. */
    uncertain (session, args, text, callId) {
      if (isObj(args) && isObj(args.params) && !/STALE|INVALID|NOT_FOUND|UNKNOWN_|PERMISSION|UNSUPPORTED|DISABLED/.test(text)) note(stateOf(session), str(args.method), args.params, callId)
    },
    /**
     * A plan looked at before its first step: the first one that an earlier plan already did, or null. Refused as a whole, so that the fields are not filled again either.
     * `items`: { do, el, text, key, again }, the element as it is in the window now (a step whose element is not there yet is checked when it comes).
     */
    replayed (session, appHandle, plan, items) {
      const s = stateOf(session), app = nameOf(s, appHandle), puts = new Map(s.puts)
      let order = s.order
      for (const [i, it] of items.entries()) {
        order += 1
        if (!it.el) continue
        if (it.do === 'set') { puts.set(app + ' ' + signOf(it.el), { app, order, value: it.text }); continue }
        const what = it.do === 'click' ? deedOf('press', it.el) : it.do === 'type' ? deedOf('type', it.el, it.text) : null
        const before = what === null || it.again === true ? undefined : earlier(s, app, what, plan, puts)
        if (before !== undefined) return { index: i, reason: ALREADY(before) }
      }
      return null
    },
    /**
     * Which application has the person's keyboard, asked around every call that acts or reads a window. One that was behind and is now in front takes what the person types: the task
     * pauses there, whoever brought it (Mail came forward by itself 0.2 s after a click of Kaby, and letters meant for a chat went into the draft, 2026-12-19). `bundleId`: null when not known.
     */
    // `idleMs`: how long nobody has touched the keyboard or the mouse (null: not known). Mail comes forward by itself when its message window opens (2026-12-19, nobody at the Mac): while no
    // hand has moved since the last look, nothing of the person went astray and the work goes on. The first touch pauses it. Kaby's own keys may count as a touch, so the look that
    // follows them does not judge; a person writing at that moment shows in the field itself.
    inFront (session, args, bundleId, idleMs = null, ownKeys = false) {
      const s = stateOf(session), app = s.apps.get(str(isObj(args) && isObj(args.params) ? args.params.appHandle : ''))
      if (app === undefined || !app.bundleId || typeof bundleId !== 'string' || s.paused !== null) return null
      const before = app.front, looked = app.looked, t = now()
      app.front = bundleId === app.bundleId
      app.looked = t
      if (!app.front) app.alone = false
      if (!app.front || (before !== false && app.alone !== true)) return null
      if (typeof idleMs === 'number' && typeof looked === 'number' && idleMs >= t - looked) { app.alone = true; return null }
      if (app.alone === true && ownKeys && typeof idleMs === 'number') return null
      pause(s, app.name, 'front')
      return pausedVerdict(s)
    },
    /** The application a reading was made of, or ''. */
    holderOf (session, snapshotId) { return str((stateOf(session).snapshots.get(str(snapshotId)) || {}).appHandle) },
    /** Where the next text or key goes, for a driver that takes it with the call instead of saying where the cursor is. `elementId` undefined: not known. `clicked`: nothing but a click on that text field happened since the reading, so it still holds. */
    aim (session, handle, snapshotId, elementId, clicked = false) {
      const s = stateOf(session), seen = s.seen.get(str(handle)), snap = s.snapshots.get(str(snapshotId))
      if (seen !== undefined) seen.focus = snap !== undefined && snap.appHandle === str(handle) ? snap.elements.get(String(elementId)) || null : null
      if (seen !== undefined && clicked && seen.focus !== null && seen.focus.text) seen.stale = false
    },
    /** Whether nothing was done yet for this request. */
    untouched (session) { const s = stateOf(session); return s.deeds.length === 0 && s.puts.size === 0 && !s.stopped && s.paused === null },
    /** The plan says that the next thing it does is meant to be done once more. */
    meanAgain (session, plan) { stateOf(session).again = plan },
    /** A message written by the person starts a new task: a new allowance, and nothing seen before counts as seen. */
    newTask (session, byPerson = true) {
      // An automation's message is not the person: after a Stop it starts nothing.
      if (!byPerson && (halted || (sessions.get(str(session) || 'none') || {}).stopped === true)) return
      // Stop holds the chats that were driving (each has its own mark) and whatever they send. A message of the person in any other chat, a new one above all, is their go:
      // until 2026-12-19 a Stop refused every chat opened after it.
      halted = false
      const s = sessions.get(str(session) || 'none')
      if (s === undefined) return
      for (const app of s.apps.values()) { app.front = undefined; app.alone = false } // where the person has it now is their choice
      s.steps = 0; s.since = null; s.usd = 0; s.tokens = 0; s.unpriced = 0; s.driving = false; s.stopped = false; s.told = false; s.paused = null; s.failed = 0; s.grant = null; s.groups.clear(); s.deeds = []; s.puts.clear(); s.order = 0; s.again = null; s.views.clear(); s.snapshots.clear(); s.seen.clear(); s.fields.clear()
    },
    /** The same task goes on after a wait (a question answered hours later): its money and what it already did still count, what it saw and the time it waited do not. */
    goOn (session) {
      const s = sessions.get(str(session) || 'none')
      if (s !== undefined) { s.since = null; s.snapshots.clear(); s.seen.clear(); s.fields.clear() }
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
    isStopped (session) { const s = stateOf(session); return halted || s.stopped || s.paused !== null },
    /** A yes that covers the steps like this one for the rest of the request. */
    isGrouped (session, group) { return stateOf(session).groups.has(group) },
    grouped (session, group) { stateOf(session).groups.add(group) },
    /** The person said yes to this call. */
    saidYes (session, callId) { stateOf(session).yes = str(callId) },
    /** The person said yes after a while: the yes is kept a few seconds for the same action on the same element, once, so that the window is read again in between. */
    keepYes (session, args) {
      const s = stateOf(session), p = isObj(args.params) ? args.params : {}
      const grip = gripOf(s, args.method, p)
      if (grip === null) return false
      s.grant = { grip, until: now() + 10000 }
      return true
    },
    /** A plan failed: how many new ones are still allowed. */
    planFailed (session) { const s = stateOf(session); s.failed += 1; return Math.max(0, MAX_REPLANS + 1 - s.failed) },
    /** The driver saw a key or a button that is not Kaby's in a window of this task. True when that pauses it now, false when there is nothing to pause. */
    personActed (session) {
      const s = sessions.get(str(session) || 'none')
      if (s === undefined || s.steps === 0 || s.paused !== null || s.stopped) return false
      pause(s, s.app, 'typing')
      return true
    },
    status () {
      for (const [id, s] of sessions) if (s.driving) return { active: true, sessionId: id, app: s.app, steps: s.steps, maxSteps: budget.maxSteps, usd: s.unpriced > 0 && s.usd === 0 ? null : Math.round(s.usd * 1000) / 1000, maxUsd: maxUsd() }
      for (const [id, s] of sessions) if (s.paused !== null) return { active: false, paused: s.paused.why, sessionId: id, app: s.paused.app, stopped: halted, maxUsd: maxUsd() }
      return { active: false, stopped: halted, maxUsd: maxUsd() }
    },
    forget (session) { sessions.delete(str(session) || 'none') }
  }
}
