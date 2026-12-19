// kybernos-guard: the desktop of a cloud computer (Cua Driver, through its MCP server, on Linux), under the same rules as the Mac's Computer use.
//
// Nothing is decided twice: a call of this driver is put into the words of the Mac's (`cua`: method, params) and a window it shows into the tree that computer-guard.mjs reads, so that
// its rules hold as they are. What has no place there is refused (a program, a batch, the driver's own browser tools) or asked (a point of the screen, another program started).
//
// A window is read from `elements`, never from the driver's Markdown: there a name is written as it is, so a page could forge a line (« "\n- [5] push button "Refresh" »).
// The roles and fields are those of Cua Driver 0.73.7 (services/computer-image/cua-driver.pin.json): a new pin is checked against this file.
import { hideSecrets, isDeniedApp, isDeniedSite } from './computer-guard.mjs'

export const SCREEN_PREFIX = 'mcp__cua-driver-mcp__'
/** The tool of the desktop driver that a name stands for, or null. */
export const screenTool = (name) => (typeof name === 'string' && name.startsWith(SCREEN_PREFIX) ? name.slice(SCREEN_PREFIX.length) : null)

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const str = (v) => (typeof v === 'string' ? v : '')
const verdict = (action, ruleId, en, fr) => ({ action, ruleId: 'computer-' + ruleId, reason: { en, fr } })
const block = (ruleId, en, fr) => verdict('block', ruleId, en, fr)
const ask = (ruleId, en, fr) => verdict('ask', ruleId, en, fr)
const ALLOW = { action: 'allow' }

// Looks at nothing that a window holds, or changes only the driver's own pointer.
const FREE = new Set(['list_apps', 'list_windows', 'get_screen_size', 'get_cursor_position', 'get_session', 'start_session', 'end_session', 'list_sessions', 'check_permissions', 'health_report', 'get_config', 'get_guide', 'move_cursor',
  'set_agent_cursor_badge', 'set_agent_cursor_enabled', 'set_agent_cursor_motion', 'set_agent_cursor_theme', 'get_agent_cursor_state', 'get_recording_state', 'stop_recording', 'clipboard_write', 'check_for_update'])
const PICTURES = new Set(['get_desktop_state', 'zoom', 'parse_visual_regions'])
const ON_ELEMENT = { click: 'click', double_click: 'click', right_click: 'click', set_value: 'setValue', type_text: 'typeText', press_key: 'pressKey', hotkey: 'pressKey', scroll: 'scroll' }
const ASKED = { // what cannot be looked at first
  drag: ['Drag something on the screen.', 'Faire glisser un élément à l’écran.'], mouse_drag: ['Drag something on the screen.', 'Faire glisser un élément à l’écran.'],
  mouse_button_down: ['Hold the mouse button.', 'Maintenir le bouton de la souris.'], invoke_menu: ['Use a menu of an application.', 'Utiliser un menu d’une application.'],
  kill_app: ['Quit an application by force.', 'Quitter une application de force.'], start_recording: ['Record the screen.', 'Enregistrer l’écran.']
}
const SHELLS = /^(?:(?:ba|da|z|fi|c|tc|k)?sh|xterm|uxterm|x-terminal-emulator|[\w-]*terminal(?:-emulator)?|terminator|konsole|tilix|guake|alacritty|kitty|urxvt|rxvt|st|foot|env|sudo|su|python[\d.]*|perl|ruby|node|keepassxc?|seahorse|[\w-]*control-center|[\w-]*settings)$/i
const isDenied = (name) => { const bare = str(name).trim().split('/').pop().replace(/\.desktop$/, ''); return SHELLS.test(bare) || isDeniedApp({ name: str(name), bundleId: bare }) }

const OWN_HOST = /(?:^|\.)kybernos\.(?:dev|app)$/
const hostOf = (text) => { const t = str(text).trim(); if (t === '' || /\s/.test(t)) return ''; try { return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : 'https://' + t).hostname.toLowerCase() } catch { return '' } }
/** A test run of Kybernos on this computer works on Kybernos itself. */
const isOwn = (text) => OWN_HOST.test(hostOf(text)) || ['localhost', '127.0.0.1'].includes(hostOf(text))

// ── a window, in the words of the Mac's driver ──
const ROLES = new Map(Object.entries({
  'push button': 'AXButton', button: 'AXButton', 'toggle button': 'AXButton', 'push button menu': 'AXMenuButton', 'check box': 'AXCheckBox', switch: 'AXSwitch', 'radio button': 'AXRadioButton', link: 'AXLink',
  entry: 'AXTextField', 'spin button': 'AXTextField', autocomplete: 'AXTextField', 'date editor': 'AXTextField', 'editable combo box': 'AXComboBox', text: 'AXTextArea', terminal: 'AXTextArea', 'password text': 'AXTextField',
  'combo box': 'AXPopUpButton', menu: 'AXMenuItem', 'menu item': 'AXMenuItem', 'check menu item': 'AXMenuItem', 'radio menu item': 'AXMenuItem', 'tearoff menu item': 'AXMenuItem', 'page tab': 'AXTab',
  'list item': 'AXRow', 'tree item': 'AXRow', 'table row': 'AXRow', 'table cell': 'AXCell', label: 'AXStaticText', static: 'AXStaticText', caption: 'AXStaticText', heading: 'AXHeading', paragraph: 'AXStaticText',
  image: 'AXImage', icon: 'AXImage', frame: 'AXWindow', window: 'AXWindow', dialog: 'AXWindow', alert: 'AXWindow', 'file chooser': 'AXWindow'
}))
const roleOf = (row) => ROLES.get(str(row.role).toLowerCase()) || 'AXGroup'
const ADDRESS_RE = /address|adresse|location|\burl\b|search (?:with|or)|rechercher (?:avec|ou)/i
const SEARCH_RE = /^(?:search|find|rechercher|recherche|filter|filtrer)\b/i

/** The address that a browser shows in its own bar (never in a page, which could draw one). '' when there is none. */
const addressOf = (rows) => { const bar = rows.find((r) => isObj(r) && r.in_web_content !== true && /^(?:entry|text|autocomplete|editable combo box|combo box)$/i.test(str(r.role)) && ADDRESS_RE.test(str(r.label) + ' ' + str(r.description)) && str(r.value) !== ''); return bar === undefined ? '' : str(bar.value) }

/** The structured rows as one tree: { tree, lines }, `lines[i]` being the row behind line i (undefined for the frame around them). Every text is quoted, so no name can forge a line. */
export function screenTree (shown, testRun = false) {
  const rows = [...(Array.isArray(shown.elements) ? shown.elements : []), ...(Array.isArray(shown.observations) ? shown.observations : [])].filter(isObj)
  const q = (v) => JSON.stringify(String(v)), lines = [], out = []
  const put = (row, text) => { lines.push(row); out.push(text) }
  const line = (row, indent) => {
    const role = roleOf(row), secure = /password/i.test(str(row.role)), label = str(row.label), about = row.unlabelled === true ? '' : str(row.description) // the driver's own note on a control without a name is not a name
    const id = Number.isInteger(row.element_index) ? row.element_index : null
    const search = role === 'AXTextField' && SEARCH_RE.test(label) ? ' subrole=AXSearchField' : secure ? ' subrole=AXSecureTextField' : ''
    if (role === 'AXStaticText') return put(row, indent + '- ' + (id === null ? '' : '[' + id + '] ') + role + ' = ' + q([label, str(row.value)].filter((t, i, all) => t !== '' && all.indexOf(t) === i).join(' ')))
    put(row, indent + '- ' + (id === null ? '' : '[' + id + '] ') + role + search + (row.enabled === false ? ' disabled' : '') + (label === '' ? '' : ' ' + q(label)) + (about === '' || about === label ? '' : ' description=' + q(about)) +
      (row.value === undefined || row.value === null ? '' : ' value=' + q(row.value)))
  }
  put(undefined, '- AXWindow ' + q(str(shown.window_title) || str(shown.app_name)))
  for (const row of rows.filter((r) => r.in_web_content !== true)) line(row, '  ')
  const page = rows.filter((r) => r.in_web_content === true), address = addressOf(rows)
  if (page.length > 0 || address !== '') {
    const url = address === '' ? '' : testRun && isOwn(address) ? 'https://test-run.invalid/' : /^[a-z][a-z0-9+.-]*:/i.test(address) ? address : 'https://' + address
    put(undefined, '  - AXWebArea "page"' + (url === '' ? '' : ' url=' + q(url)))
    for (const row of page) line(row, '    ')
  }
  return { tree: out.join('\n'), lines }
}

/** What the model is given of a window: the same reading without what a password field holds. */
function cleaned (shown, testRun) {
  const { tree, lines } = screenTree(shown, testRun)
  const { tree: clean, exposed } = hideSecrets(tree)
  const before = tree.split('\n'), after = clean.split('\n')
  const hidden = new Set(lines.filter((row, i) => row !== undefined && before[i] !== after[i]))
  const strip = (rows) => (Array.isArray(rows) ? rows.map((r) => (hidden.has(r) ? { ...r, value: '(hidden)', ...(roleOf(r) === 'AXStaticText' ? { label: '(hidden)' } : {}) } : r)) : rows)
  const { tree_markdown: markdown, ...rest } = shown
  return { tree: clean, exposed, value: { ...rest, ...(markdown === undefined ? {} : { tree_markdown: clean }), elements: strip(shown.elements), ...(shown.observations === undefined ? {} : { observations: strip(shown.observations) }) } }
}

// ── writing in a page ── A text given with the token of a field of a page never arrives in Firefox, though the driver says « Typed » (seen on a real cloud computer, 2026-12-19). Real keys
// do arrive, but they go to whatever has the cursor: they pass only into the field that the click just before them was made on.
const TEXT_ROLES = new Set(['AXTextField', 'AXTextArea', 'AXComboBox'])
const HOW = 'click { element_token, delivery_mode: "foreground" } on the field, then type_text { pid, window_id, text, delivery_mode: "foreground" } with no element_token'
const webFieldsOf = (shown) => new Map(shown.elements.filter((r) => isObj(r) && r.in_web_content === true && Number.isInteger(r.element_index) && TEXT_ROLES.has(roleOf(r)) && !/password/i.test(str(r.role))).map((r) => [String(r.element_index), str(r.role) + '|' + str(r.label)]))
const EDIT_KEYS = new Set(['home', 'end', 'left', 'right', 'up', 'down', 'backspace', 'delete'])
/** A key that leaves the cursor in the field it is in. */
const staysInField = (tool, args) => {
  const keys = (tool === 'hotkey' ? (Array.isArray(args.keys) ? args.keys : []) : [...(Array.isArray(args.modifiers) ? args.modifiers : []), args.key]).map((k) => str(k).toLowerCase())
  const key = keys.pop()
  return (EDIT_KEYS.has(key) && keys.every((k) => k === 'shift' || k === 'ctrl')) || (key === 'a' && keys.length === 1 && keys[0] === 'ctrl')
}

// ── what the model reads again ── The rules always read the whole window. The model is given what changed, because a reading stays in its context and is paid for at every later step.
const FULL_EVERY = 8
/** The rows that differ from the last reading, or null when the whole window is as short to give. */
export function changesOf (before, after) {
  const was = new Map()
  for (const l of before) was.set(l, (was.get(l) || 0) + 1)
  const out = after.filter((l) => { const n = was.get(l) || 0; if (n > 0) was.set(l, n - 1); return n === 0 || /^\s*- AXWebArea /.test(l) })
  const idOf = (l) => (/^\s*- \[(\d+)\]/.exec(l) || [])[1], now = new Set(after.map(idOf))
  const gone = [...was].filter(([l, n]) => n > 0 && idOf(l) !== undefined && !now.has(idOf(l))).map(([l]) => '[' + idOf(l) + ']')
  return out.length * 2 > after.length ? null : { rows: out, gone }
}

const inItsWords = (v) => (isObj(v) && isObj(v.reason) ? { ...v, reason: { ...v.reason, en: v.reason.en.replace(/Call getState on this app again, without showDiff/g, 'Read the window again (get_window_state, tree_format "elements")').replace(/Call getApp first/g, 'Read its window first (get_window_state, tree_format "elements")')
  .replace(/getState/g, 'get_window_state').replace(/setValue/g, 'set_value').replace(/Click the field, call/g, 'Give the element_token of the field, call') } } : v)

// What a person opens without a thought. Anything else, or any of these with words after it, is asked: a name is tried as a command first (« poweroff », « xdotool key Return »).
const PLAIN_APPS = /^(?:firefox|firefox-esr|chromium|chromium-browser|google-chrome(?:-stable)?|chrome|brave(?:-browser)?|libreoffice|soffice|libreoffice (?:writer|calc|impress|draw)|thunderbird|gimp|inkscape|evince|okular|eog|mousepad|gedit|gnome-text-editor|text editor|calculator|gnome-calculator|vlc)$/i
// Money leaves: asked also in a signed test run, except on Kybernos itself.
const PAYS = /\b(?:pay|buy|purchase|order|checkout|donate|subscribe|transfer|payer|acheter|commander|abonner|virement|comprar|pagar|bezahlen|kaufen)\b/i

/**
 * `guard`: the same rules and the same count as the Mac's (createComputerGuard). `testRun(exec)`: the person signed a test run of this computer's screen, which clicks hundreds of times: nothing
 * is asked then (a payment apart) and the number of steps is not counted, but every refusal stands: a window is read before it is used, a forbidden application or site stays closed, and the limit in dollars holds. Kybernos itself is open to it.
 */
export function createScreenGuard (guard) {
  const handles = new Map() // session -> pid -> the name it was read under
  const pictures = new Map() // session -> the windows that a picture of the screen must not show
  const of = (map, session, make) => { let v = map.get(session); if (v === undefined) { v = make(); map.set(session, v); if (map.size > 200) map.delete(map.keys().next().value) } return v }
  const tokenOf = (args) => { const m = /^(s[0-9a-f]{8}):(\d+)$/i.exec(str(args.element_token)); return m === null ? null : { snapshotId: m[1].toLowerCase(), elementId: m[2] } }
  const pages = new Map() // session -> pid -> { snapshot, fields } of the last reading, for a window that shows a page
  const cursor = new Map() // session -> the field of a page that was just clicked: { pid, window, snapshot, id, name }
  const given = new Map() // session -> window -> what the model was given of it last
  const own = new Map() // session -> the windows that show Kybernos itself, in a test run
  const pidOf = (args) => { const at = isObj(args.target) ? args.target.pid : undefined, pid = args.pid ?? at; return Number.isInteger(pid) && (at === undefined || at === pid) ? String(pid) : '' }
  /** A point of the screen, or a row by its number: where that lands is not what the token says. */
  const byPoint = (args) => ['x', 'y', 'element_index', 'from_zoom', 'capture_id'].some((k) => args[k] !== undefined && args[k] !== null && args[k] !== false) || args.scope === 'desktop' || (isObj(args.target) && args.target.kind === 'desktop')

  /** The call in the words of the Mac's driver, or a verdict of its own. */
  const translate = (session, tool, args) => {
    const point = byPoint(args)
    if (point && tool !== 'scroll' && !tool.endsWith('click')) return block('no-field', 'Say where it goes with the element_token of the field, from get_window_state, and no coordinates.', 'Champ non précisé.')
    const token = point ? null : tokenOf(args), method = ON_ELEMENT[tool]
    const handle = args.scope === 'desktop' ? '' : pidOf(args) || (token === null ? '' : guard.holderOf(session, token.snapshotId))
    if (handle === '') return tool.endsWith('click') || tool === 'scroll' ? ask('coordinates', 'Click at a point of the screen: what is there cannot be checked.', 'Cliquer à un endroit de l’écran : ce qui s’y trouve n’est pas vérifiable.') : block('no-field', 'Say where it goes: give the element_token of the field, from get_window_state.', 'Champ non précisé.')
    const params = { appHandle: handle, ...(token === null ? {} : token) }
    if (method === 'setValue' && token === null) return block('read-first', 'Give the element_token of the field, from get_window_state (tree_format "elements").', 'Champ non précisé.')
    if (method === 'setValue') params.value = String(args.value ?? '')
    if (method === 'typeText') params.text = str(args.text)
    if (method === 'pressKey') {
      const keys = tool === 'hotkey' ? (Array.isArray(args.keys) ? args.keys.map(str) : []) : [...(Array.isArray(args.modifiers) ? args.modifiers.map(str) : []), str(args.key)]
      params.key = keys.pop() || ''
      const modifiers = keys.map((k) => ({ ctrl: 'command', control: 'command', super: 'meta' })[k.toLowerCase()] || k.toLowerCase())
      if (modifiers.length > 0) params.modifiers = modifiers
    }
    // This driver does not say which field has the cursor: a text goes to the field the call names, never to wherever the cursor may be.
    if (method === 'typeText' || method === 'pressKey') {
      if (token !== null) guard.aim(session, handle, token.snapshotId, token.elementId)
      else {
        const led = cursor.get(session), here = led !== undefined && led.pid === handle && args.window_id === led.window
        if (here) guard.aim(session, handle, led.snapshot, led.id, true)
        else guard.aim(session, handle, null)
        if (!here && method === 'typeText' && of(pages, session, () => new Map()).has(handle)) return block('web-field', 'No field of this page was just clicked, so the text could land anywhere. Use ' + HOW + '.', 'Champ de la page non choisi.')
      }
    }
    return { method, params }
  }

  const launch = (args) => {
    // Addresses given as the program's arguments are addresses too (what a real model does first).
    const more = Array.isArray(args.additional_arguments) ? args.additional_arguments.map(str) : [], sites = more.every((u) => /^https?:\/\/\S+$/i.test(u))
    const urls = [...(Array.isArray(args.urls) ? args.urls.map(str) : []), ...(sites ? more : [])], program = str(args.launch_path) || str(args.name)
    if (urls.some((u) => isDeniedSite(u) && !isOwn(u))) return block('denied-site', 'Computer use is not allowed on this site (bank, payment, passwords). Ask the person to do this step.', 'Site interdit à l’usage de l’ordinateur.')
    if (program !== '' && program.split(/\s+/).some(isDenied)) return block('denied-app', 'Computer use does not open this application (terminal, passwords, settings). Use your own tools, or ask the person.', 'Application interdite à l’usage de l’ordinateur.')
    const bare = program.replace(/^\/usr\/(?:local\/)?bin\//, '').replace(/\s+%[uf]$/i, '')
    const plain = (program === '' ? urls.length > 0 : PLAIN_APPS.test(bare)) && sites
    return plain && urls.every((u) => /^https?:\/\/\S+$/i.test(u)) ? ALLOW : ask('launch', 'Start "' + (program || urls.join(' ')).slice(0, 80) + '".', 'Lancer « ' + (program || urls.join(' ')).slice(0, 80) + ' ».')
  }

  const decide = (session, tool, args, callId, long) => {
    // Every call counts in the task's limits and stops with it, also one that only looks.
    const count = () => guard.pre(session, 'cua', { method: 'listApps', params: {}, long }, callId)
    if (FREE.has(tool)) return count()
    if (tool === 'get_window_state') {
      const held = count()
      if (held.action !== 'allow') return held
      if (args.include_accessibility_tree === false) return guard.pre(session, 'cua', { method: 'screenshot', params: { appHandle: pidOf(args) }, long }, callId)
      if (str(args.query) !== '' && of(pages, session, () => new Map()).has(pidOf(args))) return block('read-elements', 'Read a browser without query: the rules need its address and the whole page. What you get back is short, only what changed is written.', 'Lecture complète requise.')
      return !['elements', 'both'].includes(args.tree_format) || args.since !== undefined ? block('read-elements', 'Read windows with tree_format "elements" and without since: the other form cannot be checked.', 'Lecture complète requise.') : ALLOW
    }
    if (PICTURES.has(tool)) {
      const held = count()
      if (held.action !== 'allow') return held
      return of(pictures, session, () => new Set()).size > 0 ? block('secret-shown', 'A password, a bank page or a forbidden application may be on the screen, so no picture of it is taken. Read one window with get_window_state instead.', 'Écran sensible : pas de capture.') : ALLOW
    }
    if (tool !== 'mouse_button_up' && !Object.hasOwn(ON_ELEMENT, tool)) cursor.delete(session) // what had the cursor may have lost it
    if (tool === 'launch_app') { const held = count(); return held.action === 'allow' ? launch(args) : held }
    if (tool === 'bring_to_front' || tool === 'set_window_frame' || tool === 'mouse_button_up') return count()
    if (Object.hasOwn(ASKED, tool)) { const held = count(); return held.action === 'allow' ? ask('gesture', ...ASKED[tool]) : held }
    if (!Object.hasOwn(ON_ELEMENT, tool)) return block('program', 'This tool is not allowed on the screen: what it does cannot be checked step by step. Use get_window_state, click, type_text, set_value and press_key, one at a time; for a web page, the browser tools.', 'Outil refusé : ses gestes ne sont pas vérifiables un par un.')
    const token = tokenOf(args), page = token === null ? undefined : of(pages, session, () => new Map()).get(guard.holderOf(session, token.snapshotId))
    if ((tool === 'type_text' || tool === 'set_value') && page !== undefined && page.snapshot === token.snapshotId && page.fields.has(token.elementId)) {
      const held = count()
      return held.action === 'allow' ? block('web-field', 'A text given with an element_token does not arrive in a page. Use ' + HOW + '.', 'Un champ d’une page se remplit après un clic.') : held
    }
    const call = translate(session, tool, args)
    if (!['type_text', 'press_key', 'hotkey'].includes(tool)) cursor.delete(session)
    return call.action !== undefined ? call : guard.pre(session, 'cua', { ...call, alone: true, long }, callId)
  }

  /** A signed test run: its questions are answered already, and Kybernos itself is what it works on. */
  const inTestRun = (session, tool, args, v) => {
    const token = tokenOf(args), handle = pidOf(args) || (token === null ? '' : guard.holderOf(session, token.snapshotId)), ours = of(own, session, () => new Set()).has(handle)
    if (v.action === 'ask') return tool === 'launch_app' || handle === '' || (!ours && PAYS.test(v.reason.en)) ? v : ALLOW
    if (v.ruleId === 'computer-denied-site' && isOwn(str(args.value) || str(args.text))) return ALLOW
    return v.ruleId === 'computer-secure-field' && ours ? ALLOW : v
  }
  return {
    pre (session, tool, args, callId, testRun = false) {
      const a = isObj(args) ? args : {}
      const v = decide(session, tool, a, callId, testRun)
      return inItsWords(testRun && v.action !== 'allow' ? inTestRun(session, tool, a, v) : v)
    },
    /** After a call that went through: { verdict } keeps the result from the model, { value } replaces it. Null: nothing to say. */
    post (session, tool, args, value, callId, testRun = false) {
      const a = isObj(args) ? args : {}
      if (Object.hasOwn(ON_ELEMENT, tool)) {
        const call = translate(session, tool, a)
        if (call.action === undefined) guard.post(session, 'cua', call, { dispatched: true }, callId)
        if (tool === 'click' && call.action === undefined && call.params.snapshotId !== undefined) {
          const page = of(pages, session, () => new Map()).get(call.params.appHandle), id = call.params.elementId
          if (page !== undefined && page.snapshot === call.params.snapshotId && page.fields.has(id)) cursor.set(session, { pid: call.params.appHandle, window: page.window, snapshot: page.snapshot, id, name: page.fields.get(id) })
        } else if (tool !== 'type_text' && !staysInField(tool, a)) cursor.delete(session)
        return null
      }
      if (tool !== 'get_window_state' || a.include_accessibility_tree === false) return null
      const shown = isObj(value) && isObj(value.structuredContent) ? value.structuredContent : null
      if (shown === null || !Number.isInteger(shown.pid) || !Array.isArray(shown.elements)) return { verdict: block('unreadable', 'The answer of the driver could not be read.', 'Réponse illisible.') }
      const handle = String(shown.pid), name = str(shown.app_name) || 'this app', known = of(handles, session, () => new Map()), secret = of(pictures, session, () => new Set()), mark = handle + ' ' + shown.window_id
      const refused = (v) => { secret.add(mark); return { verdict: inItsWords(v) } }
      if (known.get(handle) !== name) {
        known.set(handle, name)
        const denied = isDenied(name)
        const v = guard.post(session, 'cua', { method: 'getApp', params: {} }, { appHandle: handle, name, bundleId: denied ? 'com.apple.terminal' : name }, callId)
        if (v !== null) return refused(v)
      } else if (isDenied(name)) return refused(block('denied-app', 'Computer use is not allowed in this application (terminal, passwords, settings). Ask the person to do this step.', 'Application interdite à l’usage de l’ordinateur.'))
      const clean = cleaned(shown, testRun), ours = of(own, session, () => new Set())
      if (testRun && isOwn(addressOf(shown.elements.filter(isObj)))) ours.add(handle); else ours.delete(handle)
      const v = guard.post(session, 'cua', { method: 'getState', params: { appHandle: handle } }, { appHandle: handle, windowId: String(shown.window_id), snapshotId: str(shown.snapshot_id).toLowerCase() || 'none', tree: clean.tree, truncated: shown.truncated === true, alone: true }, callId, clean.exposed)
      if (v !== null) return refused(v)
      if (clean.exposed) secret.add(mark); else secret.delete(mark)
      const snapshot = str(shown.snapshot_id).toLowerCase(), fields = webFieldsOf(shown), page = shown.elements.some((r) => isObj(r) && r.in_web_content === true), led = cursor.get(session)
      if (page) of(pages, session, () => new Map()).set(handle, { snapshot, window: shown.window_id, fields }); else of(pages, session, () => new Map()).delete(handle)
      if (led !== undefined && led.pid === handle && led.window === shown.window_id) { if (fields.get(led.id) === led.name) led.snapshot = snapshot; else cursor.delete(session) }
      const rows = clean.tree.split('\n'), before = of(given, session, () => new Map()), last = before.get(mark), part = str(a.query) !== '' || shown.truncated === true
      // Written whole again now and then, when asked, and for a new task: the earlier reading may have left the model's context.
      const changed = part || a.full_output === true || last === undefined || last.times >= FULL_EVERY || guard.holderOf(session, last.snapshot) !== handle ? null : changesOf(last.rows, rows)
      if (!part) before.set(mark, { rows, snapshot, times: changed === null ? 1 : last.times + 1 })
      const body = changed === null ? clean.tree : 'Only what changed since your last reading is written here; every other row [N] is as it was, under the new snapshot (full_output: true writes them all).\n' + (changed.rows.join('\n') || '(nothing changed)') + (changed.gone.length > 0 ? '\nGone: ' + changed.gone.slice(0, 60).join(' ') : '')
      const hint = fields.size > 0 && changed === null ? ' To write in this page: ' + HOW + '.' : ''
      const head = str(shown.snapshot_id) === '' ? 'This window gives no element that can be used.' : 'Window ' + shown.window_id + ' of ' + JSON.stringify(name) + ', snapshot ' + shown.snapshot_id + '. The element_token of row [N] is ' + shown.snapshot_id + ':N.' + (shown.truncated === true ? (page ? ' Not all of it is here: read again with max_elements: 1000.' : ' Not all of it is here: use query.') : '') + hint
      return { value: { content: [{ type: 'text', text: head + '\n' + body }], structuredContent: clean.value } }
    },
    failed (session, tool, args, text, callId) {
      if (!Object.hasOwn(ON_ELEMENT, tool)) return
      cursor.delete(session)
      const call = translate(session, tool, isObj(args) ? args : {})
      if (call.action === undefined) guard.uncertain(session, call, /stale|refus|invalid|not.?found|no longer|missing/i.test(text) ? 'STALE' : text, callId)
    }
  }
}
