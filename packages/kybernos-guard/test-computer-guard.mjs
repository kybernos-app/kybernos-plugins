#!/usr/bin/env node
// The Computer use rules (computer-guard.mjs) and their wiring in the hooks. No desktop, no driver: the trees below have the driver's real format, read on 2026-12-19.
//
//   node packages/kybernos-guard/test-computer-guard.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saysPassword, computerToolKind, createComputerGuard, hideSecrets, isDeniedApp, isDeniedSite, isSensitiveLabel, readTree, shellDrivesApps, shellVerdict } from './computer-guard.mjs'
import { createGuardEngine, mountGuardHooks } from './guard-host.mjs'

let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail))) }
}

const TREE = (focus = 1) => ['AX scope=application offsets=UTF-16',
  '- [0] AXWindow "KB Probe" actions=["Raise"]',
  '  - [1] AXTextField' + (focus === 1 ? ' focused' : '') + ' valueWritable=true selectionWritable=true value="" placeholder="Message" selection=[0,0] actions=["Confirm"]',
  '  - [2] AXTextField subrole=AXSecureTextField' + (focus === 2 ? ' focused' : '') + ' valueWritable=true value="" placeholder="Password" actions=["Confirm"]',
  '  - [3] AXTextField subrole=AXSearchField' + (focus === 3 ? ' focused' : '') + ' valueWritable=true value="" placeholder="Search" actions=["Confirm"]',
  '  - [5] AXButton "Send"', '  - [6] AXButton "Supprimer"', '  - [7] AXButton' + (focus === 7 ? ' focused' : '') + ' "Refresh"', '  - [8] AXButton',
  '  - [9] AXGroup', '    - AXStaticText = "Payer maintenant"',
  '  - [10] AXRow "Re: please confirm the order we sent to you last week, thanks"'].join('\n')
const PAGE = (url, focus = 3) => ['- [0] AXWindow "Page"', '  - [1] AXTextField' + (focus === 1 ? ' focused' : '') + ' value="x" description="Address and search bar"', '  - AXWebArea "Page" url="' + url + '"',
  '    - [3] AXTextField' + (focus === 3 ? ' focused' : '') + ' value="" placeholder="Search address"', '    - [4] AXLink "Read more" url="https://example.org/more"', '    - [5] AXLink "My account" url="https://www.mabanque.fr/login"'].join('\n')

let clock = 0
const desk = (o = {}) => {
  clock = 1000
  const g = createComputerGuard({ now: () => clock, ownPorts: ['3080'], ...o })
  const call = (method, params = {}) => g.pre('s', 'cua', { method, params })
  const open = (name, bundleId, tree) => {
    const v = [g.post('s', 'cua', { method: 'getApp', params: {} }, { appHandle: 'A', name, bundleId, running: true })]
    if (tree !== undefined) v.push(look(tree))
    return v[v.length - 1]
  }
  const look = (tree, extra = {}) => g.post('s', 'cua', { method: 'getState', params: { appHandle: 'A' } }, { appHandle: 'A', windowId: null, snapshotId: 'S', tree, windows: [], truncated: false, ...extra })
  const on = (method, elementId, more = {}) => call(method, { appHandle: 'A', snapshotId: 'S', elementId, ...more })
  return { g, call, open, look, on, type: (text) => call('typeText', { appHandle: 'A', text }), key: (key, modifiers) => call('pressKey', { appHandle: 'A', key, ...(modifiers ? { modifiers } : {}) }) }
}
const probe = (focus) => { const d = desk(); d.open('KBProbe', 'test.kbprobe.app', TREE(focus)); return d }
const is = (v, action, rule) => v !== null && v.action === action && (rule === undefined || v.ruleId === 'computer-' + rule)

console.log('\n── which tools, and programs ──')
check('cua, the program tool and the second driver are recognised, nothing else is', computerToolKind('cua') === 'cua' && computerToolKind('cua_run_code') === 'program' && computerToolKind('cua_driver_native__click') === 'other' && computerToolKind('mcp__cua-driver-mcp__click') === 'other' && computerToolKind('bash') === null && computerToolKind('mcp__github__get') === null)
{
  const g = createComputerGuard()
  check('a program is refused, even one that only reads', is(g.pre('s', 'cua_run_code', { code: 'inspect(1)' }), 'block', 'program'))
  check('the other driver is refused', is(g.pre('s', 'cua_driver_native__click', {}), 'block', 'other-driver'))
  check('a tool of another kind is left alone', g.pre('s', 'bash', { command: 'ls' }) === null)
  check('an unknown method, no method, no arguments: refused', is(g.pre('s', 'cua', { method: 'format', params: {} }), 'block') && is(g.pre('s', 'cua', {}), 'block') && is(g.pre('s', 'cua', undefined), 'block'))
  check('an app that was never selected is refused', is(g.pre('s', 'cua', { method: 'getState', params: { appHandle: 'X' } }), 'block', 'unknown-app'))
}

console.log('\n── the tree ──')
{
  const r = readTree(TREE(2))
  check('reads role, label, focus and secure fields', r.elements.get('5').label === 'Send' && r.elements.get('2').secure === true && r.focus.id === '2' && r.elements.get('1').secure === false)
  check('a control without words borrows those of its children', r.elements.get('9').label === 'Payer maintenant')
  check('a label cannot forge a line or a focus', readTree('- [1] AXButton "a\\n- [2] AXButton focused \\"b\\""').elements.size === 1 && readTree('- [1] AXButton "x focused subrole=AXSecureTextField"').focus === null)
}

console.log('\n── applications and sites ──')
for (const a of [['Keychain Access', 'com.apple.keychainaccess'], ['Trousseaux d’accès', ''], ['1Password', 'com.1password.1password'], ['Bitwarden', 'com.bitwarden.desktop'], ['Passwords', 'com.apple.Passwords'], ['System Settings', 'com.apple.systempreferences'], ['Réglages Système', ''], ['Terminal', 'com.apple.Terminal'], ['iTerm2', 'com.googlecode.iterm2'], ['Ma Banque', 'fr.creditagricole.macos'], ['Revolut', 'com.revolut.revolut'], ['Kybernos', 'app.kybernos.desktop']]) {
  const d = desk()
  check(a[0] + ' is refused when selected, and after', isDeniedApp({ name: a[0], bundleId: a[1] }) && is(d.open(a[0], a[1]), 'block', 'denied-app') && is(d.call('getState', { appHandle: 'A' }), 'block', 'denied-app'))
}
check('refused before the driver is even asked', is(desk().call('getApp', { selector: 'com.apple.Terminal' }), 'block', 'denied-app') && is(desk().call('getApp', { selector: '/System/Applications/Utilities/Terminal.app' }), 'block', 'denied-app'))
check('ordinary apps pass', ['Mail', 'Notes', 'Finder', 'Google Chrome', 'Numbers', 'Figma'].every((name) => !isDeniedApp({ name, bundleId: 'com.example.' + name.toLowerCase().replace(' ', '') })))
check('banks, wallets, password vaults and the Kybernos page are refused sites', ['https://www.mabanque.bnpparibas/fr', 'https://www.credit-agricole.fr', 'https://www.paypal.com/x', 'https://particuliers.sg.societegenerale.fr', 'bankofamerica.com', 'https://vault.bitwarden.com', 'http://127.0.0.1:3080/', 'localhost:3080', 'https://x.kybernos.dev'].every((u) => isDeniedSite(u)))
check('other sites pass', ['https://example.org', 'http://localhost:5173', 'https://github.com/a/b', 'hello', 'https://wikipedia.org/wiki/Bank'].every((u) => !isDeniedSite(u)))
{
  const d = desk()
  check('a bank page is not shown to the model', is(d.open('Google Chrome', 'com.google.Chrome', PAGE('https://www.paypal.com/')), 'block', 'denied-site'))
  check('nor captured, nor typed in', is(d.call('screenshot', { appHandle: 'A', windowId: '1' }), 'block', 'denied-site') && is(d.type('x'), 'block', 'denied-site'))
  d.look(PAGE('https://example.org/'))
  check('an ordinary page: typing and an ordinary link pass', is(d.type('hello'), 'allow') && is(d.on('click', '4'), 'allow'))
  check('after a click the page must be read again', is(d.on('click', '4'), 'block', 'read-first') && is(d.call('screenshot', { appHandle: 'A', windowId: '1' }), 'block', 'read-first'))
  d.look(PAGE('https://example.org/'))
  check('a link to a bank is refused, so is typing its address', is(d.on('click', '5'), 'block', 'denied-site') && is(d.type('www.credit-agricole.fr'), 'block', 'denied-site'))
  check('an e-mail address at a bank is only text', is(d.type('jean' + '@mabanque.fr'), 'allow'))
  check('Enter in a page asks, even in a field that calls itself an address', is(d.key('Return'), 'ask', 'enter'))
  d.look(PAGE('https://example.org/', 1))
  check('Enter in the address bar passes', is(d.key('Return'), 'allow'))
  d.look('- [0] AXWindow "x"\n  - [1] AXTextField focused value=""')
  check('a browser whose site cannot be read: nothing is done', is(d.type('x'), 'block', 'unknown-site'))
}

console.log('\n── send, delete, pay, confirm ──')
check('words in several languages', ['Send', 'Envoyer', 'Senden', 'Enviar', 'Invia', 'Löschen', 'Supprimer', 'Eliminar', 'Place order', 'Payer 12 €', 'Bestätigen', '发送', '削除', '삭제', 'إرسال', 'Удалить', 'OK', 'Oui', 'Don’t Save', 'Move to Trash', 'Autoriser'].every(isSensitiveLabel), ['Send', 'Envoyer', 'Senden', 'Enviar', 'Invia', 'Löschen', 'Supprimer', 'Eliminar', 'Place order', 'Payer 12 €', 'Bestätigen', '发送', '削除', '삭제', 'إرسال', 'Удалить', 'OK', 'Oui', 'Don’t Save', 'Move to Trash', 'Autoriser'].filter((x) => !isSensitiveLabel(x)))
check('a word that sends, dressed up or drawn', ['➤', '✈︎', 'S\u200bend', '\u0405end', 'S e n d', 'paperplane', 'paperplane.fill', 'arrow.up.circle.fill', 'Book now', 'Réserver', 'Passer la commande', 'Virer', 'Invite', 'Se désabonner', 'Gönder', 'Wyślij', 'Skicka', 'Log Out', 'Force Quit'].every(isSensitiveLabel))
check('and what only looks like it passes', ['A B', 'A-Z', 'Address Book', 'New Book', 'arrow.right', 'Forward', 'Reply All', 'Заметки', 'Новая заметка', 'Ελληνικά', '+', '7', '✕', 'Commandes', 'Virtual'].filter(isSensitiveLabel).length === 0, ['A B', 'A-Z', 'Address Book', 'New Book', 'arrow.right', 'Forward', 'Reply All', 'Заметки', 'Новая заметка', 'Ελληνικά', '+', '7', '✕', 'Commandes', 'Virtual'].filter(isSensitiveLabel))
check('a card code, a one-time code, a key: hidden like a password', ['CVV', 'Security code', 'One-time code', 'Code de vérification', 'API key', 'Clé API', 'Private key'].every(saysPassword) && !['Postal code', 'Code', 'Key', 'Keyboard', 'Code source', 'Clé de tri', 'Source code'].some(saysPassword))
check('wallets, exchanges and what erases disks are refused', [['Ledger Live', 'com.ledger.live'], ['Coinbase', ''], ['Disk Utility', 'com.apple.DiskUtility'], ['Utilitaire de disque', '']].every(([name, bundleId]) => isDeniedApp({ name, bundleId })) && !isDeniedApp({ name: 'Ledger', bundleId: 'test.ledger.books' }) && ['https://www.coinbase.com', 'https://dashboard.stripe.com/x', 'https://robinhood.com'].every((u) => isDeniedSite(u)) && !isDeniedSite('https://docs.stripe.com'))
check('ordinary words pass', ['Refresh', 'Cancel', 'Back', 'Bold', 'Sender', 'Postpone', 'Nouveau message', 'Binary', 'Book'].every((l) => !isSensitiveLabel(l)), ['Refresh', 'Cancel', 'Back', 'Bold', 'Sender', 'Postpone', 'Nouveau message', 'Binary', 'Book'].filter(isSensitiveLabel))
{
  const yes = ['Continue', 'Continuer', 'Continue with Google', 'Continuer vers le paiement', 'Weiter', 'Proceed', 'Continue anyway', 'J’accepte', 'I Agree', 'Tout accepter', 'Allow'], no = ['Continue reading', 'Continuous scrolling', 'Next', 'Suivant', 'Discontinued']
  check('what accepts a window asks, a link to read on does not', yes.every(isSensitiveLabel) && !no.some(isSensitiveLabel), [yes.filter((x) => !isSensitiveLabel(x)), no.filter(isSensitiveLabel)])
  const CAL = '- [0] AXWindow "Calendar"\n  - [1] AXButton "Add Event"\n  - [2] AXTextField focused value="" placeholder="New Event"\n  - [3] AXButton "Cancel"\n  - [4] AXTextField subrole=AXSearchField value="" placeholder="Search"'
  const open = () => { const d = desk(); d.open('Calendar', 'com.apple.iCal', CAL); return d }
  const after = (method, params) => { const d = open(); d.g.post('s', 'cua', { method, params: { appHandle: 'A', snapshotId: 'S', ...params } }, { dispatched: true }, 'c-1'); d.look(CAL); return d }
  check('Escape, Cancel and Cmd+Z pass while nothing was made', is(open().key('Escape'), 'allow') && is(open().key('z', ['command']), 'allow') && is(open().on('click', '3'), 'allow'))
  for (const [name, d] of [['a text was written', after('typeText', { text: 'Dinner' })], ['something was created', after('invoke', { elementId: '1' })]]) {
    check(name + ': Escape, Cancel and Cmd+Z ask, Tab passes', is(d.key('Escape'), 'ask', 'undo') && is(d.on('invoke', '3'), 'ask', 'undo') && is(d.key('z', ['command']), 'ask', 'undo') && is(d.key('cmd+z'), 'ask', 'undo') && is(d.key('Tab'), 'allow'), [d.key('Escape'), d.on('invoke', '3')])
  }
  check('moving the cursor passes on a field only', is(open().on('performAction', '2', { action: 'AXTextField.AXFocused.Set', argument: true }), 'allow') && is(open().on('performAction', '1', { action: 'AXButton.AXFocused.Set', argument: true }), 'ask', 'action') && is(open().on('performAction', '2', { action: 'AXTextField.AXValue.Set', argument: 'x' }), 'ask', 'action'))
  {
    const page = (text) => '- [0] AXWindow "New Message"\n  - [2] AXWebArea focused "message body" url="about:blank"' + (text === '' ? '' : '\n    - [3] AXStaticText = "' + text + '"')
    const d = desk(); d.open('Mail', 'com.apple.mail', page('Hello'))
    d.look(page('Hello')); const calm = d.type(' you')
    d.g.post('s', 'cua', { method: 'typeText', params: { appHandle: 'A', text: ' you' } }, { dispatched: true }, 'c-1')
    check('one letter of somebody else in the body of a message: paused, the reading is kept from the model', is(calm, 'allow') && readTree(page('Hello')).elements.get('2').value === 'Hello' && is(d.look(page('RHello you')), 'block', 'person-typing') && is(d.type('x'), 'block'))
  }
  const BODY = '- [0] AXWindow "New Message"\n  - [2] AXWebArea "message body" url="about:blank"\n  - [3] AXTextField value="" id="Mail.toField"'
  const mail = (tree, ...more) => { const d = desk(); d.open('Mail', 'com.apple.mail', BODY); d.g.post('s', 'cua', { method: 'performAction', params: { appHandle: 'A', snapshotId: 'S', elementId: '2', action: 'AXWebArea.AXFocused.Set', argument: true } }, { dispatched: true }, 'c-1'); for (const m of more) d.g.post('s', 'cua', m, { dispatched: true }, 'c-2'); d.look(tree); return d.type('hello') }
  const alone = desk(); alone.open('Mail', 'com.apple.mail', BODY)
  check('the body of a message that took the cursor is typed in; not without asking it, not after another action, not when a field has the cursor', is(mail(BODY), 'allow') && is(alone.type('hello'), 'block', 'read-first') && is(mail(BODY, { method: 'pressKey', params: { appHandle: 'A', key: 'Tab' } }), 'block', 'read-first') && is(mail(BODY.replace('AXTextField', 'AXButton focused')), 'block', 'no-field'))
  check('a text to search for is nothing to lose', is(after('setValue', { elementId: '4', value: 'x' }).key('Escape'), 'allow'))
}
for (const m of ['click', 'invoke']) {
  check(m + ': Send, Supprimer and a pay button ask; the words of the card name the button and the app', is(probe().on(m, '5'), 'ask', 'sensitive') && is(probe().on(m, '6'), 'ask', 'sensitive') && is(probe().on(m, '9'), 'ask', 'sensitive') && probe().on(m, '5').reason.en === 'Click "Send" in KBProbe.')
  check(m + ': Refresh passes, a nameless button asks, a long row of a list passes', is(probe().on(m, '7'), 'allow') && is(probe().on(m, '8'), 'ask', 'unnamed') && is(probe().on(m, '10'), 'allow'))
}
check('performAction: Press follows the label, ShowMenu passes, an unknown action asks', is(probe().on('performAction', '5', { action: 'AXPress' }), 'ask', 'sensitive') && is(probe().on('performAction', '7', { action: 'Press' }), 'allow') && is(probe().on('performAction', '5', { action: 'ShowMenu' }), 'allow') && is(probe().on('performAction', '7', { action: 'Move to folder' }), 'ask', 'action'))
check('performAction Confirm is Enter: asks in a field, passes in a search field', is(probe().on('performAction', '1', { action: 'Confirm' }), 'ask') && is(probe().on('performAction', '3', { action: 'Confirm' }), 'allow'))
check('Enter asks in a field, with Cmd, and by a line break in the text', is(probe().key('Return'), 'ask', 'enter') && is(probe(3).key('Return', ['command']), 'ask', 'enter') && is(probe(3).key('cmd+Return'), 'ask', 'enter') && is(probe().type('hello\n'), 'ask', 'enter'))
check('Enter passes in a search field, and in a text editor with nothing to send', is(probe(3).key('Return'), 'allow') && (() => { const d = desk(); d.open('Notes', 'com.apple.Notes', '- [0] AXWindow "n"\n  - [1] AXTextArea focused value="x"'); return is(d.key('Return'), 'allow') })())
check('Space presses the focused button', is(probe(7).key('space'), 'allow') && (() => { const d = desk(); d.open('Mail', 'com.apple.mail', '- [0] AXButton focused "Send"'); const space = d.key('space'); d.look('- [0] AXButton focused "Send"'); return is(space, 'ask', 'sensitive') && is(d.key('Return'), 'ask') })())
check('Delete outside a text, Cmd+Delete and Cmd+Shift+D ask; Delete in a text passes', is(probe(7).key('Delete'), 'ask', 'delete-key') && is(probe().key('Delete', ['command']), 'ask', 'delete-key') && is(probe().key('d', ['command', 'shift']), 'ask', 'send-key') && is(probe().key('Delete'), 'allow'))
check('coordinates, drags, held buttons and keys: ask; the real mouse is refused', is(probe().call('click', { appHandle: 'A', windowId: '1', x: 3, y: 4 }), 'ask', 'coordinates') && is(probe().call('drag', { appHandle: 'A', windowId: '1', fromX: 1, fromY: 1, toX: 2, toY: 2 }), 'ask', 'drag') && is(probe().call('toggleMouse', { appHandle: 'A', direction: 'down' }), 'ask') && is(probe().call('sendKeyEvent', { appHandle: 'A', key: 'a', direction: 'down' }), 'ask') && is(probe().on('click', '7', { useSystemInput: true }), 'block', 'system-input'))
check('nothing brings an application to the front', is(probe().call('activate', { appHandle: 'A' }), 'block', 'foreground') && is(probe().on('performAction', '7', { action: 'AXRaise' }), 'block', 'foreground') && is(probe().call('show', { appHandle: 'A' }), 'allow'))
check('letting go is never held back', is(probe().call('toggleMouse', { appHandle: 'A', direction: 'up' }), 'allow') && is(probe().call('sendKeyEvent', { appHandle: 'A', key: 'a', direction: 'up' }), 'allow'))

console.log('\n── password fields, and where the cursor is ──')
check('a password field: no value, no selection, no click, no action', ['setValue', 'selectText', 'click', 'invoke', 'performAction'].every((m) => is(probe().on(m, '2', { value: 'x', text: 'x', action: 'Confirm' }), 'block', 'secure-field')))
check('a focused password field: no typing, paste or key', is(probe(2).type('x'), 'block', 'secure-field') && is(probe(2).call('paste', { appHandle: 'A', text: 'x' }), 'block', 'secure-field') && is(probe(2).key('v', ['command']), 'block', 'secure-field') && is(probe(2).key('a'), 'block', 'secure-field'))
check('no known focus: typing is refused', is(probe(0).type('x'), 'block', 'read-first') && is(probe(0).key('a'), 'block', 'read-first'))
check('focus on a button: typing is refused', is(probe(7).type('x'), 'block', 'no-field'))
check('a Tab in the text (it would reach the password field) is refused', is(probe().type('me\tsecret'), 'block', 'tab'))
{
  const d = probe()
  check('typing twice in a row passes', is(d.type('a'), 'allow') && is(d.type('b'), 'allow') && is(d.key('a'), 'allow') && is(d.type('c'), 'allow'))
  d.key('Tab')
  check('after Tab the cursor is unknown', is(d.type('x'), 'block', 'read-first'))
  d.look(TREE(1)); d.on('click', '7')
  check('after a click too, until the screen is read again', is(d.type('x'), 'block', 'read-first') && (d.look(TREE(1)), is(d.type('x'), 'allow')))
  clock += 61 * 1000
  check('a focus read a minute ago is no longer trusted', is(d.type('x'), 'block', 'read-first'))
  clock += 180 * 1000
  check('an old screen, an unknown element, another app’s screen: read again', is(d.on('click', '7'), 'block', 'read-first') && is(probe().on('click', '99'), 'block', 'read-first') && is(probe().call('click', { appHandle: 'A', snapshotId: 'other', elementId: '7' }), 'block', 'read-first'))
}
check('a partial reading (showDiff) is refused: the rules need the whole tree', is(probe().call('getState', { appHandle: 'A', showDiff: true }), 'block', 'diff'))
{
  const g = createComputerGuard({ now: () => 1 })
  const sent = (method, params) => g.pre('s', 'cua', { method, params })
  const plain = sent('getApp', '{"selector": "test.app"}'), nested = sent('getApp', '{"method": "getApp", "params": {"selector": "test.app"}}'), broken = sent('getApp', 'test.app')
  check('params sent as text is refused with the tool to use and the call to send', is(plain, 'block', 'params-text') && plain.reason.en.endsWith('{"method":"getApp","params":{"selector":"test.app"}}'), plain)
  check('the whole call nested in the text gives the same correction', nested.reason.en === plain.reason.en, nested)
  check('text that is not JSON gets the shape', is(broken, 'block', 'params-text') && broken.reason.en.includes('"selector":"<bundle id>"'), broken)
}
{
  const d = desk()
  d.open('KBProbe', 'test.kbprobe.app', ['- [0] AXWindow "W" actions=["AXRaise"]', '  - [8] AXButton actions=["AXPress"] bounds=[1,2,3,4]', '  - [1] AXTextField value="" placeholder="Message" actions=["Confirm"]'].join('\n'))
  check('a button with no name asks, also when the reading lists its actions', is(d.on('invoke', '8'), 'ask', 'unnamed'))
  check('the actions of a field are not its name', readTree('- [1] AXTextField value="" placeholder="Message" actions=["Confirm"]').elements.get('1').label === 'Message')
}
check('setValue in an ordinary field passes', is(probe().on('setValue', '1', { value: 'hello' }), 'allow'))

console.log('\n── the limits of a task ──')
{
  const d = desk({ budget: { maxSteps: 3, maxMs: 60000 } })
  const r = [1, 2, 3, 4].map(() => d.call('listApps'))
  check('steps: the fourth of three is refused, and says to stop', r.slice(0, 3).every((v) => is(v, 'allow')) && is(r[3], 'block', 'budget') && /Stop here/.test(r[3].reason.en))
  check('another chat has its own', is(d.g.pre('other', 'cua', { method: 'listApps', params: {} }), 'allow'))
  d.g.newTask('s')
  check('a new message of the person gives a new one', is(d.call('listApps'), 'allow'))
  clock += 61000
  check('duration: refused past the time', is(d.call('listApps'), 'block', 'budget'))
}

{
  const d = desk({ budget: { maxSteps: 99, maxMs: 60000, maxUsd: 1, maxTokens: 1000 } })
  d.g.spend('s', 0.6, 10)
  check('money: under the limit it goes on', is(d.call('listApps'), 'allow') && d.g.status().maxUsd === 1)
  d.g.spend('s', 0.4, 10)
  check('money: at the limit every call is refused, reading too', is(d.call('listApps'), 'block', 'money') && is(d.call('getState', { appHandle: 'A' }), 'block', 'money'))
  d.g.newTask('s'); d.g.spend('s', null, 999)
  check('a model with no known price is limited by its tokens', is(d.call('listApps'), 'allow') && (d.g.spend('s', null, 1), is(d.call('listApps'), 'block', 'money')))
}

console.log('\n── Stop ──')
{
  const d = probe()
  check('reading does not light the banner', d.g.status().active === false)
  d.on('click', '7')
  const st = d.g.status()
  check('acting does: the app, the steps, the cost', st.active === true && st.app === 'KBProbe' && st.steps > 0 && st.usd === 0)
  check('Stop names the chat, and nothing passes in it any more', d.g.stop().join() === 's' && d.g.status().active === false && is(d.call('listApps'), 'block', 'stopped'))
  check('nor in the chat that sent it', is(d.g.pre('parent', 'cua', { method: 'listApps', params: {} }), 'block', 'stopped'))
  d.g.newTask('s')
  check('the next message of the person opens it again', is(d.call('listApps'), 'allow'))
  d.look(TREE(1)); d.on('click', '7'); d.g.turnEnded('s')
  check('the end of the turn puts the banner out', d.g.status().active === false)
}

console.log('\n── the same through a shell ──')
{
  const on = () => true
  const bad = ['osascript -e "return 1"', '/usr/bin/osascript x.scpt', 'os""ascript -e 1', "o'sascript' -e 1", 'os\\ascript -e 1', 'shortcuts run "Send"', 'automator a.workflow', 'cliclick c:1,1', 'open -a "Script Editor" x.scpt', 'open ~/go.command', 'open "shortcuts://run-shortcut?name=x"',
    'python3 -c "import pyautogui"', 'python3 -c "from Quartz import CGEventPost"', 'echo \'tell application "Mail" to quit\' | sh', 'node -e "require(\'child_process\').execSync(\'osascript -e 1\')"', 'ls && osascript x']
  for (const c of bad) check('refused: ' + c, is(shellVerdict('bash', { command: c }, on), 'block', 'shell'))
  for (const c of ['ls -la', 'open -a Preview report.pdf', 'open https://example.org', 'git commit -m "shortcuts and tells"', 'npm run build', 'grep -rn workflow .', 'shortcuts list']) check('passes: ' + c, shellVerdict('bash', { command: c }, on) === null)
  check('a terminal and a program tool are read too', is(shellVerdict('terminal_send', { text: 'osascript x' }, on), 'block') && is(shellVerdict('run_code', { code: 'spawn("osascript")' }, on), 'block'))
  check('Computer use off: nothing changes', shellVerdict('bash', { command: bad[0] }, () => false) === null)
  check('when nobody can say whether it is on, it is on', is(shellVerdict('bash', { command: bad[0] }, () => { throw Error('x') }), 'block'))
  check('writing such a script asks; a text that speaks of it does not', is(shellVerdict('write', { file_path: '/tmp/a.sh', content: 'osascript -e 1' }, on), 'ask', 'script') && is(shellVerdict('write', { file_path: '/tmp/a', content: '#!/bin/sh\nosascript' }, on), 'ask') && shellVerdict('write', { file_path: '/tmp/a.md', content: 'osascript' }, on) === null && shellDrivesApps('osascript'))
}
check('on a cloud computer the driver of its own virtual screen is left alone', createComputerGuard({ platform: 'linux' }).pre('s', 'mcp__cua-driver-mcp__click', {}) === null)

console.log('\n── what a password field holds ──')
{
  const gone = (line, word = 'hunter2x') => { const r = hideSecrets(line); return !r.tree.includes(word) && r.exposed }
  check('declared secure, or named so in its words, its identifier or the words before it', [
    '- [1] AXTextField subrole=AXSecureTextField value="hunter2x"', '- [1] AXSecureTextField = "hunter2x"', '- [1] AXTextField value="hunter2x" placeholder="Password"', '- [1] AXTextField value="hunter2x" description="Mot de passe"',
    '- [1] AXTextArea "Contraseña" value="hunter2x"', '- [1] AXTextField value="hunter2x" id="loginPasswordField"', '- AXStaticText "Password:"\n- [1] AXTextField value="hunter2x"', '- AXGroup "Passcode"\n  - [1] AXTextField value="hunter2x"',
    '- [1] AXTextField subrole=AXSecureTextField value="hunter2x" selectedText="hunter2x" selection=[0,8]', '- [1] AXTextField value="hunter2x" placeholder="Password"\n  - AXStaticText = "hunter2x"', '- [1] AXTextField value="hunter2x" placeholder="Password"\n- AXStaticText "hunter2x"'
  ].every((l) => gone(l)))
  const other = '- [0] AXWindow "Change password"\n  - [1] AXTextField value="bob" placeholder="Name"\n  - [2] AXCheckBox "Show password" value="1"\n  - [3] AXButton "Forgot password"\n  - [4] AXTextField value="" placeholder="Password"'
  check('nothing else is touched: a name, a box, a button, an empty field', hideSecrets(other).tree === other && hideSecrets(other).exposed === false)
  check('dots are hidden too, and are no reason to refuse a picture', (() => { const r = hideSecrets('- [1] AXTextField subrole=AXSecureTextField value="••••"'); return !r.tree.includes('•') && !r.exposed })())
}

console.log('\n── in the hooks ──')
const dir = mkdtempSync(join(tmpdir(), 'kb-computer-'))
try {
  const hooks = {}
  const provided = []
  const engine = createGuardEngine({ dir })
  const ctx = { on: (n, f) => { hooks[n] = f; return () => {} }, provide: (n) => provided.push(n) }
  mountGuardHooks(ctx, engine)
  const run = (name, args) => hooks['tools/pre-execute']({ name, arguments: args, agent: { session: { id: 'session-1' } } }, async () => ({ kind: 'allow' }))
  const done = (args, value) => hooks['tools/post-execute']({ name: 'cua', arguments: args, agent: { session: { id: 'session-1' } } }, { isError: false, content: [{ type: 'text', text: JSON.stringify(value) }], value }, async () => ({ kind: 'accept' }))
  check('the driver’s row can wait for the guard (service computerGuard)', provided.join() === 'computerGuard')
  const bare = []
  mountGuardHooks({ on: (n) => { if (n === 'tools/post-execute') throw Error('no such hook') }, provide: (n) => bare.push(n) }, createGuardEngine({ dir: null }))
  check('without both hooks the service is absent, so the driver stays off', bare.length === 0)
  const raw = { appHandle: 'P', windowId: null, snapshotId: 'P1', tree: '- [0] AXWindow "Login"\n  - [1] AXTextField value="hunter2x" placeholder="Password"', windows: [], truncated: false }
  await done({ method: 'getApp', params: {} }, { appHandle: 'P', name: 'Login', bundleId: 'test.login.app', running: true })
  check('no picture of a window that was not read', (await run('cua', { method: 'screenshot', params: { appHandle: 'P', windowId: '1' } })).kind === 'deny')
  const seen = await done({ method: 'getState', params: { appHandle: 'P' } }, raw)
  check('a direct reading by the driver\'s own tool is cleaned before the model and the journal', seen.kind === 'accept' && seen.value.tree.includes('(hidden)') && !JSON.stringify(seen).includes('hunter2x') && seen.content === undefined, seen)
  check('no picture while a password can be read', /secret-shown/.test((await run('cua', { method: 'screenshot', params: { appHandle: 'P', windowId: '1' } })).reason))
  check('a program is denied', (await run('cua_run_code', { code: '1' })).kind === 'deny')
  check('selecting an app, reading it, then Send: an approval card in plain words', (await run('cua', { method: 'getApp', params: { selector: 'x' } })).kind === 'allow' &&
    (await done({ method: 'getApp', params: {} }, { appHandle: 'A', name: 'KBProbe', bundleId: 'test.kbprobe.app', running: true })).kind === 'accept' &&
    (await done({ method: 'getState', params: { appHandle: 'A' } }, { appHandle: 'A', snapshotId: 'S', tree: TREE(1), windows: [], truncated: false })).kind === 'accept' &&
    await (async () => { const v = await run('cua', { method: 'click', params: { appHandle: 'A', snapshotId: 'S', elementId: '5' } }); return v.kind === 'ask' && v.displayReason.fr === 'Cliquer sur « Send » dans KBProbe.' })())
  const secret = await done({ method: 'getApp', params: {} }, { appHandle: 'B', name: 'Terminal', bundleId: 'com.apple.Terminal', running: true })
  check('a forbidden app’s answer is withheld', secret.kind === 'block' && /denied-app/.test(secret.feedback[0].text))
  check('an answer that cannot be read is withheld', (await done({ method: 'getState', params: {} }, { nothing: true })).kind === 'block')
  check('a shell command that drives an app is denied', (await run('bash', { command: 'osascript -e 1' })).kind === 'deny')
  const say = (type, data, id = 'session-1') => hooks['session/event']({ id }, { type, data })
  globalThis[Symbol.for('kybernos.usdOf')] = (p, m, u) => (m === 'known' ? (u.input + u.output) / 1000 : null)
  say('user/message', { source: { kind: 'user' } })
  say('assistant/message', { usage: { inputTokens: 1000, outputTokens: 500 }, message: { source: { provider: 'p', model: 'known' } } })
  check('one model call is priced: $1.50 of $2, it goes on', (await run('cua', { method: 'listApps', params: {} })).kind === 'allow')
  say('assistant/message', { usage: { inputTokens: 500, outputTokens: 0 }, message: { source: { provider: 'p', model: 'known' }, stopReason: 'error' } })
  check('a call that ended in an error counts too: the limit is reached', /computer-money/.test((await run('cua', { method: 'listApps', params: {} })).reason))
  engine.updateSettings({ computerMaxUsd: 5 })
  check('the limit is a setting of the person, between $0.10 and $100', (await run('cua', { method: 'listApps', params: {} })).kind === 'allow' && engine.updateSettings({ computerMaxUsd: 5000 }) !== null && engine.getSettings().computerMaxUsd === 2)
  say('user/message', { source: { kind: 'user' } })
  const cancelled = []
  const agent = { session: { id: 'session-1' }, cancel: (c) => cancelled.push(c.kind) }
  const act = (method, params) => hooks['tools/pre-execute']({ name: 'cua', arguments: { method, params }, agent }, async () => ({ kind: 'allow' }))
  await done({ method: 'getApp', params: {} }, { appHandle: 'A', name: 'KBProbe', bundleId: 'test.kbprobe.app', running: true })
  await done({ method: 'getState', params: { appHandle: 'A' } }, { appHandle: 'A', snapshotId: 'S', tree: TREE(1), windows: [], truncated: false })
  await act('click', { appHandle: 'A', snapshotId: 'S', elementId: '7' })
  const halted = engine.stopComputer()
  check('Stop cancels the turn that drives, once, and refuses what follows', halted.stopped === 1 && halted.cancelled === 1 && cancelled.join() === 'user' && /computer-stopped/.test((await act('listApps', {})).reason))
  check('after a Stop, another chat stays held until the person writes there', /computer-stopped/.test((await hooks['tools/pre-execute']({ name: 'cua', arguments: { method: 'listApps', params: {} }, agent: { session: { id: 'new-chat' } } }, async () => ({ kind: 'allow' }))).reason))
  say('user/message', { source: { kind: 'user' } }, 'new-chat')
  check('a message in a new chat is a go for that chat, not for the one that was stopped', (await hooks['tools/pre-execute']({ name: 'cua', arguments: { method: 'listApps', params: {} }, agent: { session: { id: 'new-chat' } } }, async () => ({ kind: 'allow' }))).kind === 'allow' && /computer-stopped/.test((await act('listApps', {})).reason))
  say('user/message', { source: { kind: 'user' } })
  // the card, through the engine's own approval service
  const asks = []
  let answer = async () => 'allowed-once'
  const family = { child: { id: 'child', header: { origin: 'subagent', parentSession: 'session-1' } }, 'session-1': { id: 'session-1', header: {} } }
  ctx.get = (n) => (n === 'approval' ? { request: (r) => { asks.push(r); return answer(r) } } : n === 'sessions' ? { get: (id) => family[id] } : n === 'computerUse' ? {} : undefined)
  const send = () => act('click', { appHandle: 'A', snapshotId: 'S', elementId: '5' })
  const see = () => done({ method: 'getState', params: { appHandle: 'A' } }, { appHandle: 'A', snapshotId: 'S', tree: TREE(1), windows: [], truncated: false })
  await done({ method: 'getApp', params: {} }, { appHandle: 'A', name: 'KBProbe', bundleId: 'test.kbprobe.app', running: true }); await see()
  check('a yes is good for one call: the same button asks again', (await send()).kind === 'allow' && (await see(), (await send()).kind === 'allow') && asks.length === 2 && asks[0].reason === 'Click "Send" in KBProbe.')
  answer = async () => 'rejected'; await see()
  check('a no is a refusal', /refused this step/.test((await send()).reason))
  engine.askMs = 20; answer = (r) => new Promise((resolve) => r.signal.addEventListener('abort', () => resolve('cancelled'))); await see()
  check('no answer in time is a refusal, and the card is withdrawn', /Nobody answered in time/.test((await send()).reason) && asks.at(-1).signal.aborted)
  engine.askMs = 60000; answer = async () => { engine.stopComputer(); return 'allowed-once' }; await see()
  check('a yes that comes with a Stop is a no', (await send()).kind === 'deny')
  say('user/message', { source: { kind: 'user' } }, 'child')
  const helper = { session: family.child, cancel: () => cancelled.push('child') }
  const byHelper = () => hooks['tools/pre-execute']({ name: 'cua', arguments: { method: 'listApps', params: {} }, agent: helper }, async () => ({ kind: 'allow' }))
  check('after Stop, a helper cannot start again, and the task it was given is nobody’s go', /computer-stopped/.test((await byHelper()).reason))
  say('user/message', { source: { kind: 'user' } })
  say('assistant/message', { usage: { inputTokens: 9000, outputTokens: 0 }, message: { source: { model: 'known' } } }, 'x')
  hooks['session/event'](family.child, { type: 'assistant/message', data: { usage: { inputTokens: 9000, outputTokens: 0 }, message: { source: { model: 'known' } } } })
  check('what a helper spends is counted in the chat that sent it', /computer-money/.test((await act('listApps', {})).reason))
  say('user/message', { source: { kind: 'user' } })
  engine.updateSettings({ mode: 'off' })
  check('the guard switched off does not open Computer use', (await run('cua_run_code', { code: '1' })).kind === 'deny')
  engine.computer.pre = () => { throw Error('boom') }
  check('an error in the rules is a refusal', (await run('cua', { method: 'listApps', params: {} })).kind === 'deny')
  engine.computer.post = () => { throw Error('boom') }
  check('and withholds the answer', (await done({ method: 'getApp', params: {} }, {})).kind === 'block')
  check('the other tools still go through', (await run('bash', { command: 'ls' })).kind === 'allow')
  const log = readFileSync(join(dir, 'events.jsonl'), 'utf8')
  check('the journal has the rules, no text of the screen', log.includes('computer-sensitive') && !log.includes('Send') && !log.includes('KBProbe'))
} finally { rmSync(dir, { recursive: true, force: true }) }

console.log('\n' + pass + ' ✓  ' + fail + ' ✗')
process.exit(fail === 0 ? 0 : 1)
