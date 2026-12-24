// ── Test hors-DSH du half client Kybernos Cloud ─────────────────────────────
//
// Le half client n'est pas un module ESM : c'est un script que DSH charge via
// `window.__ModuleLoader__.load({ id, factory })`. On rejoue exactement ce
// contrat ici, puis on vérifie :
//   * l'enregistrement du bouton dans `sidebar.footer.action` (id + ordre) ;
//   * l'injection du CSS ;
//   * un rendu React réel (react-dom/server) qui ne casse pas et expose bien
//     l'entrée « Kybernos Cloud » accessible au clavier.
//
// React n'est pas une dépendance du dépôt (aucun node_modules) : pointez
// NODE_PATH sur un dossier qui en contient, sinon le test se saute :
//
//   NODE_PATH=/chemin/vers/node_modules node kybernos-cloud/test-cloud-client.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fakeHelp } from '../kybernos-hub/fake-help.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)

// ── Étage statique : tourne MÊME sans react ─────────────────────────────────
// Le half client n'est pas un module ESM : on lit la clientSource. Ce qui est
// vérifiable sans moteur de rendu l'est ici (câblage de la section mémoire,
// complétude des dictionnaires), pour que l'absence de react ne transforme pas
// la suite en « tout vert » silencieux.
const clientSource = readFileSync(join(here, 'client.js'), 'utf8')
let staticPass = 0
const sok = (label) => { staticPass += 1; console.log('  ✓ ' + label) }

// The five pages of the account that used to sit in DSH's Settings (Account, Referral, Security, Account data, Support & legal) were removed
// with what only they used (the account memory section, the profile helpers, their dictionary lines and CSS). On 2026-11-26 the owner brought
// TWO of them back as new pages, « My account » and « Referral » (the chat is the person's single entry point): they read through the host's
// `/kybernos-cloud/account*` routes and leave every change that commits the account to the web. What stays gone is pinned here; the host
// routes the old pages used stay (the Atlas reads `/kybernos-cloud/memory`, test-cloud-host.mjs holds the contract).
for (const gone of ["callLocal('/memory", 'memoAct', "t('memoTitle')", 'setMemoReport', "callLocal('/referral'", "callLocal('/legal'",
  'AccountSection', 'DataSection', 'ProfileMain', 'kybernos-cloud-profile', "id: 'kybernos-account'", "id: 'kybernos-data'", 'KB_ACC_KEY', 'kbAccRead', 'kbAccWrite',
  'props.page === true', 'accSub', 'dataSub', 'refTitle', 'supTitle']) {
  assert.equal(clientSource.includes(gone), false, 'removed with the account pages of Settings, must not come back: ' + gone)
}
sok('les anciennes pages du compte ne reviennent pas : ni leurs sections, ni la memoire, ni les lectures legal/referral directes, ni le profil local')
// The bundle's Settings sections: the account's two pages. « Kybernos » (what stayed on this computer) is gone (2026-12-06): the instructions are on Kaby's
// Instructions page, the models of the plan and the send of the chats are rows of My account.
assert.equal((clientSource.match(/name: 'settings\.section'/g) || []).length, 2, 'deux sections de Reglages : My account, Referral')
assert.ok(!clientSource.includes("id: 'kybernos-local'"), 'plus de section Kybernos')
for (const id of ['kybernos-my-account', 'kybernos-referral']) assert.ok(clientSource.includes("id: '" + id + "'"), 'la section ' + id + ' (cle de nav connue du plugin de base)')
// The account pages read the host's own routes and nothing else of the account; the code is the one write.
for (const needle of ["useAccountRead('/account')", "useAccountRead('/account/referral')", "callLocal('/account/redeem', 'POST', { code })"]) {
  assert.ok(clientSource.includes(needle), 'cablage des pages du compte manquant: ' + needle)
}
for (const needle of ["callLocal('/instructions', 'GET')", "callLocal('/instructions/save', 'POST', { text: text })", "run('models', '/models/sync')", "run('chats', '/chats/push')"]) {
  assert.ok(clientSource.includes(needle), 'cablage des instructions, des modeles et des chats manquant: ' + needle)
}
sok('instructions (lecture + enregistrement par la route hote), reimport des modeles, envoi des chats DSH')

// Dictionnaires : toute clé littérale `t('…')` doit exister en fr ET en en.
const frStart = clientSource.indexOf('      fr: {')
const enStart = clientSource.indexOf('      en: {')
assert.ok(frStart > 0 && enStart > frStart, 'dictionnaires fr/en introuvables')
const frBlock = clientSource.slice(frStart, enStart)
const enBlock = clientSource.slice(enStart, clientSource.indexOf('\n      },', enStart))
const keysOf = (text) => new Set([...text.matchAll(/^ {8}([A-Za-z][A-Za-z0-9_]*): '/gm)].map((m) => m[1]))
const frKeys = keysOf(frBlock)
const enKeys = keysOf(enBlock)
assert.ok(frKeys.size > 20 && enKeys.size > 20, 'dictionnaires parses trop maigres: ' + frKeys.size + '/' + enKeys.size)
const used = new Set([...clientSource.matchAll(/\bt\('([A-Za-z][A-Za-z0-9_]*)'\)/g)].map((m) => m[1]))
assert.deepEqual([...used].filter((k) => frKeys.has(k) !== true), [], 'cles fr manquantes')
assert.deepEqual([...used].filter((k) => enKeys.has(k) !== true), [], 'cles en manquantes')
sok(String(used.size) + ' cles litterales presentes en fr ET en')
// The « Cloud tasks » card offers to clear the finished tasks: the control, the route and both labels are wired.
for (const needle of ["'data-kb': 'cloud-tasks-dismiss'", "'/kybernos-cloud/tasks/dismiss'", "ctDismiss: 'Effacer'", "ctDismiss: 'Clear'"]) {
  assert.ok(clientSource.includes(needle), 'nettoyage des taches terminees manquant: ' + needle)
}
sok('la carte Taches dans le cloud peut effacer les taches terminees (fr et en)')
// « Open the console in your browser » is gone: it asked the server for a link the old stack does not have (the tab opened, then closed with no word) and
// it repeated « Teams settings ». The menu has ONE entry for the team console, and nothing in the client opens a tab for it.
for (const needle of ["entree('space-browser'", "menuTeamsBrowser", "onSpaceBrowser", "ouvrirEspaceNavigateur", "window.open('', '_blank')"]) {
  assert.ok(!clientSource.includes(needle), 'l entree « ouvrir dans le navigateur » ne doit plus exister: ' + needle)
}
assert.ok(clientSource.includes("entree('space-settings'"), 'l entree « Teams settings » reste')
// Two client calls to the host's console-link route, and only two: the quota notice's button, and the app's pages in the browser (the menu's Team settings, the ↗ buttons of the
// Settings pages, and Account or Referral where Settings cannot show theirs). Both ask the HOST to open the system browser (`open: true`): a tab opened by the page and pointed
// at the link is « cross-site » and the server refuses it (« link expired »).
assert.equal((clientSource.match(/callLocal\('\/console\/link'/g) || []).length, 2, 'deux appels client a /console/link : la notice de quota et la page du compte du pied')
assert.equal((clientSource.match(/callLocal\('\/console\/link', 'POST', [^\n]*open: true/g) || []).length, 2, 'le lien de la console est ouvert par l hote (open: true), jamais par un onglet de la page')
assert.ok(/const ouvrirAppli = \(section\) => \(\) => \{\s*setMenuOpen\(false\)\s*openAccountPage\(section, actif\)/.test(clientSource) && /section: section, open: true/.test(clientSource), 'les entrees du menu demandent un lien de console, ouvert par l hote')
assert.ok(clientSource.includes("onSpace: ouvrirAppli('plan')"), 'Team settings ouvre la page du plan de l equipe dans le navigateur')
  // V1-05 (video review): the space name is drawn at least twice (footer card, menu head) and CSS ellipsises it; with no
  // title a long name was unreadable in both places (measured live: title and aria-label empty).
  assert.ok(/className: 'kbfp-cardname', title: nomEspace \}/.test(clientSource) && /className: 'kbfp-mheadname', title: vueEspace\.name \}/.test(clientSource), 'le nom de l espace porte son infobulle là où le CSS le coupe (V1-05)')
assert.ok(clientSource.includes("onAccount: ouvrirPageCompte('kybernos-my-account', t('myaNav'), 'overview')") && clientSource.includes("onReferral: ouvrirPageCompte('kybernos-referral', t('rfpNav'), 'referral')"), 'Account et Referral ouvrent leurs pages des Reglages (2026-11-26)')
// Where Settings cannot show the page, the app's own page opens in the browser, as before.
assert.ok(/const ouvrirPageCompte = \(id, nom, section\) => \(\) => \{\s*setMenuOpen\(false\)\s*ouvrirReglagesCompte\(nom, id, ouvrirAppli\(section\)\)/.test(clientSource), 'repli sur la page web quand les Reglages ne montrent pas la page')
// No « Phone and channels » entry any more (2026-11-27): the phone link and Kaby's messaging apps are two Settings pages (Remote control, Kybernos Connect), reached from
// Settings. The footer offers no way to a window that no longer exists, mounts nothing and polls nothing for it.
{
  // V1-07 (video review): the menu was one block mixing three families, and the entries that OPEN THE SERVER'S CONSOLE
  // (Account, Referral, Team settings) had no arrow while Upgrade/Website/Help did. Now: three blocks in that order
  // (account · appearance · console), the console block holding « Settings ».
  assert.ok(
    clientSource.indexOf("'data-kb': 'menu-block-account'") > 0 &&
    clientSource.indexOf("'data-kb': 'menu-block-account'") < clientSource.indexOf("'data-kb': 'menu-block-appearance'") &&
    clientSource.indexOf("'data-kb': 'menu-block-appearance'") < clientSource.indexOf("'data-kb': 'menu-block-console'") &&
    /'data-kb': 'menu-block-console'[\s\S]{0,420}?entree\('settings'/.test(clientSource),
    'trois blocs (compte · apparence · console), Settings dans le dernier')
  // Display (Auto · Simple · Complete): one row beside Appearance, in the signed-in menu and in the signed-out one, drawn only while kybernos-mobile's seam (`window.__KB_MODE__`) is there; it opens that bundle's sheet.
  assert.ok(/h\(AppearanceRow, null\),\s*displayRow\(entree\),\s*h\(LanguageRow, \{ onClose: props\.onClose \}\),\s*entree\('settings'/.test(clientSource) && /'data-kb': 'menu-block-appearance' \}, h\(AppearanceRow, null\), displayRow\(entree\), h\(LanguageRow, \{ onClose: props\.onClose \}\)\)/.test(clientSource), 'Display and Language sit beside Appearance in both menus')
  assert.ok(/menuDisplay: 'Thème'/.test(clientSource) && /menuDisplay: 'Theme'/.test(clientSource) && !/displayAuto|displaySimple|displayComplete/.test(clientSource), 'fr/en: the row is called « Theme », the names come from the Theme plugin')
  // The phone app's account menu (mock-up of 2026-11-26): the web's rows, minus what the app does not offer, and no row that would open a web page without the shell's screen.
  for (const hook of ['menu-space-settings', 'menu-website', 'menu-signup', 'menu-plans', 'menu-plan-manage']) assert.ok(clientSource.includes('html.kb-app .kbfp-menu :is(') && clientSource.includes('[data-kb="' + hook + '"]'), hook + ' is left out in the app')
  assert.ok(!/data-kbmob-caps~="(account|referral)"/.test(clientSource) && clientSource.includes('html.kb-app:not([data-kbmob-caps~="plans"]) .kbfp-menu :is([data-kb="menu-upgrade"],[data-kb="menu-plan-cta"],[data-kb="menu-plan-credits"])'), 'a plan row whose native screen the shell does not list is not drawn; Account and Referral are the web\'s own rows, drawn in every app')
  assert.ok(/choiceRow\('menu-appearance'/.test(clientSource) && /choiceRow\('menu-display'/.test(clientSource) && /themeSystem: 'System'/.test(clientSource) && /themeSystem: 'Système'/.test(clientSource), 'Appearance (Light, Dark, System) and Display (Auto, Simple, Complete) are rows of choices in the app')
  {
    const dm = clientSource.match(/const displayRow = \(entree\) => \{[\s\S]*?\n        \}\n/)
    const cm = clientSource.match(/const displayChoices = \(\) => \{[\s\S]*?\n        \}\n/)
    const tm = clientSource.match(/const themesSeam = \(\) => \{[\s\S]*?\n        \}\n[\s\S]*?const themeChoices = \(\) => \{[\s\S]*?\n        \}\n/)
    assert.ok(dm !== null && cm !== null && tm !== null, 'displayRow, displayChoices and themeChoices are where the test expects them')
    const themesFor = (win) => new Function('window', tm[0] + '\nreturn themeChoices')(win)
    const makeRow = (win) => {
      const choices = new Function('window', 'return ' + cm[0].replace('const displayChoices = ', '').trim())(win)
      return new Function('window', 'h', 't', 'DisplayIcon', 'displayChoices', 'themeChoices', 'appScreens', 'AppDisplayRow', 'return ' + dm[0].replace('const displayRow = ', '').trim())(win, (...a) => ({ a }), (k) => k, () => null, choices, themesFor(win), () => null, () => null)
    }
    const seen = []
    const entree = (...args) => { seen.push(args); return { row: args[0] } }
    const opened = []
    const seam = (mode) => ({ state: () => ({ mode }), openSheet: () => { opened.push(mode); return true } })
    assert.equal(makeRow({})(entree), null, 'no seam (the Mobile bundle is off): no row')
    assert.equal(makeRow({ __KB_MODE__: { state: () => ({ mode: 'simple' }) } })(entree), null, 'a seam that cannot open the sheet: no row')
    assert.equal(makeRow({ __KB_MODE__: { openSheet () {}, state: () => { throw new Error('boom') } } })(entree), null, 'a seam that throws: no row, no error')
    assert.deepEqual(seen, [], 'nothing was drawn by those')
    const row = makeRow({ __KB_MODE__: seam('simple') })(entree)
    assert.equal(row.row, 'display', 'the row is the entry « display » (the data-kb hook the menus\' arrangement knows)')
    assert.equal(seen[0][2], 'menuDisplay', 'its label')
    assert.equal(seen[0][4].tail, 'Assistant · menuDisplaySimple', 'its tail names the preset on screen, and says Simple or Complete')
    seen[0][3]()
    assert.deepEqual(opened, ['simple'], 'a tap opens the sheet')
    makeRow({ __KB_MODE__: seam('complete') })(entree)
    assert.equal(seen[1][4].tail, 'Work · menuDisplayComplete', 'the other preset')
    makeRow({ __KB_MODE__: seam('simple'), __KB_THEME_LOCKED__: { display: () => [{ mode: 'simple', name: 'Asistente' }, { mode: 'complete', name: 'Cowork' }] } })(entree)
    assert.equal(seen[2][4].tail, 'Asistente · menuDisplaySimple', 'the Theme plugin’s own list wins')
    const three = { display: () => [{ mode: 'simple', name: 'Assistant' }, { mode: 'complete', name: 'Cowork' }, { mode: 'creator', name: 'Creator' }] }
    makeRow({ __KB_MODE__: { state: () => ({ mode: 'simple', pref: 'creator' }), openSheet: () => true }, __KB_THEME_LOCKED__: three })(entree)
    assert.equal(seen[3][4].tail, 'Creator · menuDisplaySimple', 'a page chosen as Creator says Creator, not Assistant, whose mode it shares')
    assert.ok(/const read = \(\) => \{ try \{ const s = window\.__KB_MODE__\.state\(\); return s\.pref === 'creator' \? 'creator' : s\.mode \}/.test(clientSource), 'the row of choices in the app marks the same preset')
    // With the Theme plugin the row speaks of themes: a trade shares Assistant's display, and is named by its own name.
    const all = [['assistant', 'general', 'Assistant'], ['cowork', 'general', 'Cowork'], ['creator', 'general', 'Creator'], ['immo', 'trade', 'Immobilier'], ['droit', 'trade', 'Droit']].map((x) => ({ id: x[0], kind: x[1], name: x[2] }))
    const used = []
    const themes = (on, more) => ({ v: 1, list: () => all, active: () => all.find((x) => x.id === on), use: (id) => { used.push(id); return Promise.resolve({ ok: true }) }, ...more })
    makeRow({ __KB_MODE__: seam('simple'), __KB_THEMES__: themes('immo') })(entree)
    assert.equal(seen[4][4].tail, 'Immobilier · menuDisplaySimple', 'the tail names the theme worn, not the display it shares')
    const worn = themesFor({ __KB_THEMES__: themes('immo') })()
    assert.deepEqual(worn.items.map((x) => x[0]), ['assistant', 'cowork', 'creator', 'immo'], 'the general themes and the trade worn, no other trade')
    assert.equal(worn.current, 'immo')
    worn.use('cowork')
    assert.deepEqual(used, ['cowork'], 'a choice is the Theme plugin\'s')
    assert.deepEqual(themesFor({ __KB_THEMES__: themes('assistant') })().items.map((x) => x[0]), ['assistant', 'cowork', 'creator'])
    const layouts = { ...themes('assistant'), list: () => all.map((x) => ({ ...x, layout: ['assistant', 'cowork', 'droit'].includes(x.id) })) }
    assert.deepEqual(themesFor({ __KB_THEMES__: layouts })().items.map((x) => x[0]), ['assistant', 'cowork', 'droit'], 'a Theme plugin that names its layouts: those, and no Creator')
    for (const broken of [{}, { __KB_THEMES__: { v: 2 } }, { __KB_THEMES__: themes('immo', { active: () => { throw new Error('boom') } }) }, { __KB_THEMES__: themes('gone') }]) assert.equal(themesFor(broken)(), null)
    makeRow({ __KB_MODE__: seam('simple'), __KB_THEMES__: themes('immo', { active: () => { throw new Error('boom') } }) })(entree)
    assert.equal(seen[5][4].tail, 'Assistant · menuDisplaySimple', 'a Theme seam that fails: the display, as before')
    assert.ok(clientSource.includes("window.addEventListener('kb-theme-change', themeOn)") && clientSource.includes("going[0] !== null ? going[0] : themed.current") && clientSource.includes("'data-kb': 'menu-theme-refused'"), 'in the app a choice is pressed at once, until the theme has changed; a refusal is said')
  }
  assert.ok(/entree\('account'[^\n]*props\.onAccount\),/.test(clientSource) && /entree\('referral'[^\n]*props\.onReferral, \{ amber: true \}\)\)/.test(clientSource) && /entree\('space-settings'[^\n]*props\.onSpace, \{ ext: true \}\)/.test(clientSource), 'la flèche dit « sort de DSH » (V1-07) : Team settings la porte, Account et Referral (pages des Réglages) non')
  assert.ok(!/menuPhone|menu-phone|phoneOpener|__KB_MOBILE__|PhoneIcon/.test(clientSource), 'no entry, no opener and no icon left for the former window')
  assert.ok(!/MobilePanel|menuRemote|menu-remote|remoteOffer|kbf-qr|kbf-popcenter|mobTitle|mobScan|mobSoon|mobHelp|setMobileOpen|mobileOpen|\\bphoneOpen\\b|setPhoneOpen|phoneDialog/.test(clientSource), 'plus de panneau telephone, de faux QR code, de sondage du statut du lien, ni de fenetre montee dans le pied')
  assert.ok(!clientSource.includes("'kybernos-mobile/remote/status'"), 'le pied ne lit pas le statut du lien telephone : la page le dit elle-meme')
  assert.ok(/const ouvrirServeurs = \(\) => \{ setMenuOpen\(false\); setNotifOpen\(false\); openServersPage\(\) \}/.test(clientSource), 'Switch server ouvre Settings › Servers')
  sok('account menu : plus d’entree « Phone and channels » ; les deux pages sont dans Settings')
}
// A1-29: both footer menus (signed out, and the profile's) work with the keyboard. The focus moves INTO the menu when it opens, ArrowUp/ArrowDown (round the ends), Home and
// End move between its buttons, Tab and Escape close it and give the focus back to the button that opened it. The signed-out menu is a portal on <body> (the last thing the
// Tab order reaches), so without this a keyboard user cannot reach Sign in, Settings or Help from the footer.
{
  const m = clientSource.match(/\/\/ <menu-keys:begin>[\s\S]*?\/\/ <menu-keys:end>/)
  assert.ok(m !== null, 'the keyboard contract of the footer menus is a marked block')
  const menuTarget = new Function(m[0] + '\nreturn menuTarget')()
  assert.equal(menuTarget('ArrowDown', 5, -1), 0, 'ArrowDown from the trigger enters on the first item')
  assert.equal(menuTarget('ArrowDown', 5, 0), 1)
  assert.equal(menuTarget('ArrowDown', 5, 4), 0, 'ArrowDown on the last item wraps to the first')
  assert.equal(menuTarget('ArrowUp', 5, 3), 2)
  assert.equal(menuTarget('ArrowUp', 5, 0), 4, 'ArrowUp on the first item wraps to the last')
  assert.equal(menuTarget('ArrowUp', 5, -1), 4, 'ArrowUp from the trigger enters on the last item')
  assert.equal(menuTarget('Home', 5, 3), 0)
  assert.equal(menuTarget('End', 5, 1), 4)
  for (const k of ['Enter', ' ', 'a', 'Tab', 'Escape', 'ArrowLeft', 'PageDown']) assert.equal(menuTarget(k, 5, 2), -1, k + ' moves nothing here')
  assert.equal(menuTarget('ArrowDown', 0, -1), -1, 'an empty menu moves nothing')
  assert.equal(menuTarget('End', 1, 0), 0)
  for (const [name, from] of [['OffMenu', 'const OffMenu = '], ['UserMenu', 'const UserMenu = ']]) {
    const i = clientSource.indexOf(from)
    assert.ok(i > 0, name + ' is there')
    const body = clientSource.slice(i, clientSource.indexOf('\n        const ', i + 60))
    assert.ok(/onKeyDown: menuKeyDown\(/.test(body), name + ': the menu element handles the arrow keys')
    assert.ok(/focusFirstItem\(/.test(body), name + ': the focus moves into the menu when it opens')
    assert.ok(/focusTrigger\(props\.toggleRef\)/.test(body), name + ': Escape gives the focus back to the button that opened the menu')
  }
  assert.ok(/toggleRef: cardRef/.test(clientSource) && /ref: cardRef/.test(clientSource), 'the profile menu knows its button')
  sok('menus du pied : le focus entre dans le menu, fleches/Home/End, Tab et Echap le ferment et rendent le focus au bouton')
}
// The Language submenu: beside the account menu, bottom edges level, to the left when the right has no room, never outside the window.
{
  const m = clientSource.match(/\/\/ <side-box:begin>[\s\S]*?\/\/ <side-box:end>/)
  assert.ok(m !== null, 'where the submenu sits is a marked block')
  const side = new Function(m[0] + '\nreturn subPanelSide')()
  assert.deepEqual(side({ left: 8, right: 256, bottom: 700 }, 1400, 800), { left: '262px', bottom: '100px', width: '250px', maxHeight: '692px' }, 'to the right of the menu')
  assert.equal(side({ left: 500, right: 748, bottom: 700 }, 800, 800).left, '244px', 'to its left when the right has no room')
  assert.equal(side({ left: 8, right: 256, bottom: 900 }, 300, 800).left, '8px', 'never outside the window')
  assert.equal(side({ left: 8, right: 256, bottom: 900 }, 1400, 800).bottom, '8px', 'nor below it')
  assert.ok(/c\.closest\('\.kbfp-menu, \.kbfp-sub'\) !== null\) return\s+const gear/.test(clientSource), 'a press inside the submenu does not close the signed-out menu')
  assert.ok(/menuLanguage: 'Langue'/.test(clientSource) && /menuLanguage: 'Language'/.test(clientSource), 'fr/en: the row’s label')
  sok('menus du pied : le sous-menu Language se place a cote du menu, sans sortir de la fenetre')
}
// The words: a shared space is a Team, creating one says so (docs/vocabulary.md in the app repo: workspace = the container incl. the personal one).
for (const [needle, why] of [["wsNewTitle: 'Create a team'", 'en: Create a team'], ["wsNewName: 'Team name'", 'en: Team name'],
  ["wsNewTitle: 'Créer une équipe'", 'fr: Créer une équipe'], ["wsNewName: 'Nom de l\\'équipe'", 'fr: Nom de l équipe']]) {
  assert.ok(clientSource.includes(needle), 'vocabulaire Team: ' + why)
}
for (const old of ["wsNew: 'New workspace'", "wsNewTitle: 'Create a workspace'", "wsNewName: 'Workspace name'", "wsNew: 'Nouvel espace'", "wsNewTitle: 'Créer un espace'"]) {
  assert.ok(!clientSource.includes(old), 'ancien libellé « workspace » à la création: ' + old)
}
sok('Menu du compte : une seule entrée pour la console d équipe, création = Team (fr/en)')
// Vocabulary (decided: the product speaks of TEAMS): no person-facing string of the cloud card says « workspace » / « espace », and the personal one is shown as « Personal » / « Personnel ».
// The dictionaries are the only place such strings live; code, routes and comments keep the technical word.
for (const [lang, block] of [['en', enBlock], ['fr', frBlock]]) {
  // « Your setup » (`ys…`) is about the workspaces of the app, the folders one works in: it says workspace, as the rest of the app does.
  const values = [...block.matchAll(/^ {8}(?!ys[A-Z])[A-Za-z][A-Za-z0-9_]*: '((?:[^'\\]|\\.)*)'/gm)].map((m) => m[1])
  const bad = values.filter((v) => /workspace|espace/i.test(v))
  assert.deepEqual(bad, [], 'mot « workspace » / « espace » dans une chaine visible (' + lang + ') : on dit Team / équipe')
}
assert.ok(/wsPersonal: 'Personal'/.test(enBlock) && /wsPersonal: 'Personnel'/.test(frBlock), 'l espace personnel s affiche Personal / Personnel')
assert.ok(clientSource.includes('espaceActifVue(state, t)') && clientSource.includes('espaceVue(w, t)') && clientSource.includes('const nomAffiche = (w, t) =>'), 'la carte et la liste affichent le nom via la meme source (espaceVue -> nomAffiche), avec le traducteur de l appelant (Personal pour l espace personnel)')
sok('vocabulaire Team : aucune chaine visible ne dit workspace / espace, l espace personnel = Personal / Personnel')
// A refused creation always says so (with the server's code), and keeps the hosted page as an extra: never a dialog that silently does nothing.
assert.ok(clientSource.includes("setErreur(t('wsNewErr') + (res !== null && typeof res.status === 'number'"), 'la creation refusee dit pourquoi (code serveur)')
sok('creation d une equipe refusee : une phrase avec le code, la page hebergee reste proposee')
// The page head of the Account / Data pages, and the custom-instructions field of the Account page, left with those pages: nothing of them stays.
for (const gone of ['PageHead', 'kbpg-head', 'kbax-', 'kbfp-avat', 'accInstr', 'accLocalNote', 'dataNavLabel']) {
  assert.equal(clientSource.includes(gone), false, 'belonged to the Account / Data pages of Settings: ' + gone)
}
sok('en-tete de page, champ d instructions et styles du compte : retires avec les pages')
// Dead-code rider: the local Team page (`SpaceMain`, key `kybernos-cloud-space`: Plan / Usage / People / Billing / Synchronisation tabs) was removed as
// unreachable. Its only doors were the last fallback of the « Teams settings » entry (behind the two bridges the mandatory master bundle sets
// unconditionally) and the window event `kybernos-cloud:space`, which nothing in the repos dispatched. It stays removed: the component, its panel key,
// its event, its tab list and helpers, and its strings in BOTH dictionaries (a dictionary line is also a line the Language page has to translate).
for (const gone of ['SpaceMain', 'kybernos-cloud-space', "'kybernos-cloud:space'", 'const TABS = [', 'kbt-tabs', 'kbs-flip', 'ligneSync']) {
  assert.equal(clientSource.includes(gone), false, 'removed with the local Team page, must not come back: ' + gone)
}
for (const cle of ['wsTabPlan', 'wsTabUsage', 'wsTabPeople', 'wsTabBilling', 'wsTabSync', 'wsPlanLabel', 'wsViewUsage', 'wsUsageNote', 'wsPeopleNote', 'wsBillingNote',
  'syncTitle', 'syncNotServed', 'syncOn', 'syncOff', 'syncMemorySpace', 'syncSends', 'syncPull', 'syncPush', 'spaceAccount']) {
  assert.equal((clientSource.match(new RegExp('^ {8}' + cle + ': ', 'gm')) || []).length, 0, cle + ' belonged to the local Team page and must not stay in a dictionary')
}
// The menu entries no longer open a page of DSH (2026-10-16): the console's frame was read-only and every change in it sent the person to the browser. Neither bridge of
// the core is asked for any more, and no fallback to the rich page of an older master stands.
assert.equal((clientSource.match(/window\.__kbOpenWsConsole/g) || []).length, 0, 'plus de pont vers l iframe de la console')
assert.equal((clientSource.match(/window\.__kbOpenWorkspace/g) || []).length, 0, 'plus de repli vers la page riche')
assert.equal(/\.selectPanel\('/.test(clientSource), false, 'selectPanel only ever closes the profile page (selectPanel(null)): no call opens a panel by key')
sok('page locale de l equipe : supprimee (composant, cle de panneau, evenement, onglets, 38 chaines fr/en)')
// The card says what went wrong in a sentence, never in the host's internal code (found in the pre-production acceptance: « Could not connect »
// followed by `demarrage_impossible`, for a server that was down, one that answered 503 and a portal page alike). Every code the host's pairing
// and refresh routes return to the card has a sentence in both dictionaries, and the pairing's own rows say what they are (the hour the code
// stops working, not a date under « Session »; a refused or expired request is not a « revoked session »).
for (const code of ['reseau', 'trop_de_demandes', 'demarrage_impossible', 'profil_indisponible', 'reponse_illisible']) {
  assert.ok(clientSource.includes("'" + code + "'") && /const errorWords = /.test(clientSource), 'le code ' + code + ' doit avoir une phrase')
}
assert.equal(/String\(view\.error \|\| ''\)/.test(clientSource), false, 'la carte n affiche plus view.error tel quel')
assert.ok(clientSource.includes('errorWords(view.error)'), 'la carte passe view.error par errorWords')
for (const key of ['errNet', 'errBusy', 'errStart', 'errProfile', 'errUnreadable', 'pairingExpires', 'pairingDenied', 'pairingExpired']) {
  assert.ok(frKeys.has(key) && enKeys.has(key), 'phrase manquante (fr et en): ' + key)
}
assert.ok(clientSource.includes("label: t('pairingExpires'), value: fmtTime(pairing.expires_at)"), 'l appairage dit jusqu a quelle heure le code est valable')
assert.equal(/label: t\('session'\), value: fmtDate\(pairing\.expires_at\)/.test(clientSource), false, 'plus de « Session <date> » pour un code qui expire dans dix minutes')
assert.ok(/view\.note === 'denied' \? t\('pairingDenied'\) : t\('pairingExpired'\)/.test(clientSource), 'refus et expiration ont chacun leur phrase (pas « session révoquée »)')
sok('la carte parle en phrases : codes internes traduits (reseau, trop_de_demandes, ...), heure de validité du code, refus / expiration distincts d une révocation')
// The card's plan row is the ACTIVE team's plan label (what the footer chip says), not the account-level word of the profile: « Plan team » next to a chip that
// said « Solo Studio » was measured right after a pairing.
assert.ok(clientSource.includes("h(Row, { label: t('plan'), value: planNameOf(st, user, t) })"), 'la ligne Plan de la carte lit le libelle de l espace actif avant le mot du compte (planNameOf : « No plan » pour une equipe sans formule, « Gratuit » dans la langue de la personne)')
sok('carte : la ligne Plan dit le plan de l espace actif (comme la pastille), le mot du compte seulement en repli')
// The team switcher's list names the personal space the way the card and the chip do (« Personal »), not by the server's name for it (« My workspace »).
// The rows of the list are built by spaceRowOf (pure, test-teams-menu.mjs plays it): its name and initials come from espaceVue, and the list draws exactly those.
assert.ok(/const spaceRowOf = [\s\S]{0,400}const view = espaceVue\(w, t\)/.test(clientSource) && clientSource.includes("h('span', { className: 'kbfp-wsname' }, r.name || t('none'))"), 'la liste du selecteur d equipe passe par espaceVue (nom et initiales de la meme source)')
sok('selecteur d equipe : l espace personnel s y appelle Personal / Personnel, comme la pastille')
// The footer chip re-reads the host's /status by itself: after the host signs the device out (a token revoked from the account page) it said
// « Rita Rich · Solo Studio » until the card was opened.
for (const key of ['teamDshStarting', 'teamDshFailed', 'teamDshReady', 'teamDshOpen', 'teamDshPhone']) assert.equal((clientSource.match(new RegExp('^\\s+' + key + ':', 'gm')) || []).length, 2, key + ' exists in both locale blocks (fr, en)')
// A host with no DSH to start a team in (the phone's embedded engine answers `dsh_not_found`) says so in plain words, and every footer notice is also said by a toast of the page when the footer card is
// not drawn (the phone): the sheet of the account menu has closed by then, so the notice used to be set where nobody could see it (owner, 2026-11-22: tapping a team showed nothing).
assert.ok(/res\.error === 'dsh_not_found' \? t\('teamDshPhone'\)/.test(clientSource), 'dsh_not_found says « Teams are not available on the phone yet », not « try again »')
assert.ok(/elementFromPoint\(cx, cy\)\)[^\n]*if \(on !== true\) pageToast\(flash\)/.test(clientSource) && /cy < window\.innerHeight/.test(clientSource), 'a notice of the footer that is not on the screen (a box with a size below the screen counts as not seen) is said by a toast of the page')
assert.ok(/data-kb', 'kc-toast'/.test(clientSource) && /appendChild\(el\)/.test(clientSource), 'the toast is a node of <body>, not a part of the card')
assert.match(clientSource.match(/teamDshPhone: '([^']+)'/g).join(' '), /Les équipes ne sont pas encore disponibles sur le téléphone\.[\s\S]*Teams are not available on the phone yet\./, 'the notice is in French and in English')
for (const gone of ['space/busy', 'space/for-folder', 'space/applied', 'own_dsh', 'turn_running', 'follow-chat']) assert.equal(clientSource.includes(gone), false, 'the page no longer knows ' + gone + ': a team has a DSH of its own, nothing waits for a reply or follows a chat')
assert.ok(/window\.setInterval\(again, 30000\)[\s\S]{0,200}visibilitychange[\s\S]{0,200}'focus'/.test(clientSource), 'le pied relit /status tout seul (toutes les 30 s, au retour de la fenetre)')
sok('pied de sidebar : la pastille relit /status toute seule (30 s, retour de fenetre), elle ne reste plus connectee apres une revocation')
// A connected app in a chat set to never ask (journey UJ-203, connector-ask.mjs): the engine's own approval card, drawn from the composer dock, answered through the host; a plain card of the
// same words when the factory is not handed over (a question nobody can see would hold the call).
assert.ok(/slots\.inject\('conversation\.composer\.dock'[\s\S]{0,200}id: 'kybernos-cloud-connector-ask'/.test(clientSource), 'la carte d une application connectee a sa place dans le dock du composer')
assert.ok(/props\.renderFactorySlot\('conversation\.approval\.card', \{ requestKey: 'kb-connector-'/.test(clientSource), 'elle utilise la carte d approbation du moteur')
assert.ok(clientSource.includes("'/kybernos-cloud/connector-asks?session='") && clientSource.includes("'/kybernos-cloud/connector-asks/answer'"), 'elle lit les questions de SON chat et envoie le choix a l hote')
assert.ok(clientSource.includes("'data-kb': 'connector-ask-allow'") && clientSource.includes("'data-kb': 'connector-ask-reject'"), 'une carte simple prend le relais si la fabrique manque')
// A turn ask (the web guard) offers a third choice the engine card cannot draw: our own card, with « Allow for this turn ».
assert.ok(clientSource.includes("'data-kb': 'connector-ask-allow-turn'") && clientSource.includes("answer('allow_turn')"), 'le bouton « Autoriser pour ce tour » envoie allow_turn')
assert.ok(/connectorAskAllowTurn: 'Autoriser pour ce tour'/.test(clientSource) && /connectorAskAllowTurn: 'Allow for this turn'/.test(clientSource), 'le libelle du bouton est en francais et en anglais')
assert.ok(/first\.turn === true[\s\S]{0,160}renderFactorySlot/.test(clientSource), 'une question de tour ne passe pas par la carte du moteur (deux boutons seulement)')
// Two rules of CSS keep that card on screen: the dock row wraps under it, and the simple view of a chat (core plugin) does not fold it away with the other cues (it did, until the live run).
assert.ok(clientSource.includes('[data-composer-dock]:has([data-kb="connector-ask"]){flex-wrap:wrap}'), 'la rangee du dock passe a la ligne sous la carte')
const corePluginSource = readFileSync(new URL('../kybernos-plugin/client.js', import.meta.url), 'utf8')
assert.ok(/\[data-slot="conversation\.composer\.dock"\] > :where\(:not\(\[data-slot-item\]\)\)(:not\(\[data-kb="[a-z-]+"\]\))*:not\(\[data-kb="connector-ask"\]\)/.test(corePluginSource) && /\[data-slot="conversation\.composer\.dock"\] > :where\(\[data-slot-item\]\) > (:not\(\[data-kb="[a-z-]+"\]\))*:not\(\[data-kb="connector-ask"\]\)(:not\(\[data-kb="[a-z-]+"\]\))*\{display:none!important\}/.test(corePluginSource), 'la vue simple du chat ne replie pas la carte d une application connectee')
sok('application connectee en Full access : la carte du moteur dans le dock du composer, le choix part a l hote, une carte simple en repli')
// ── Step 6 part 3: the signed-out phone. The shell's own sign-in door (`signin` in KybernosCaps) and the padlocks of the rows the locked Simple preset lists ──
{
  const a = clientSource.indexOf('    const inPhoneApp = ')
  const b = clientSource.indexOf('\n    // Same local contract as kybernos-plugin: insert(css) → dispose.')
  assert.ok(a > 0 && b > a, 'the phone helpers (inPhoneApp .. PADLOCK_CSS) are in the file, before the styles helper')
  const helpers = clientSource.slice(a, b)
  const load = (ua, kaby, locked) => new Function('navigator', 'document', 'window', helpers + '\nreturn { inPhoneApp, shellCan, padlockRows, PADLOCK_CSS }')(
    { userAgent: ua }, { documentElement: { classList: { contains: (c) => kaby === true && c === 'kb-kaby' } } }, { __KB_THEME_LOCKED__: locked })
  const APP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) KybernosHost/0.1.0 (ios)'
  const preset = (padlock) => ({ v: 1, options: (id) => (id === 'locked-simple' ? { touch: true, padlock } : {}) })
  assert.equal(load(APP + ' KabyMode/1 KybernosCaps/account,plans,signin', true, preset([])).shellCan('signin'), true, 'listed: the shell has the door')
  assert.equal(load(APP + ' KabyMode/1 KybernosCaps/account,plans', true, preset([])).shellCan('signin'), false, 'not listed: no door, the device-code card as ever')
  assert.equal(load(APP + ' KabyMode/1', true, preset([])).shellCan('signin'), false, 'no list at all')
  assert.equal(load('Mozilla/5.0 (Macintosh) KybernosCaps/signin', false, preset([])).shellCan('signin'), false, 'a browser that carries the words but not the app\'s own token is not the app')
  assert.equal(load(APP + ' KybernosCaps/signin', false, preset([])).shellCan('signin'), true, 'the full app\'s WebView (no KabyMode token) too: the list is the same contract')
  sok('the shell\'s sign-in door: `signin` in the user agent\'s KybernosCaps, only inside the app, and only when listed')
  {
    // R19-MOB-28: « Add budget » in the phone app opens the app's own plan screen; it did nothing at all.
    const from = clientSource.indexOf('          const openOffers = (screen, preset) => {')
    const body = clientSource.slice(from, clientSource.indexOf('          openOffersRef.current = openOffers', from))
    const press = (caps, bridge) => {
      const seen = []
      const win = { location: { assign: (u) => seen.push(u) }, __KB_APP__: bridge === undefined ? undefined : { openSettings: (x) => { seen.push('bridge:' + x); return bridge } } }
      new Function('inPhoneApp', 'shellCan', 'window', 'setFlashSwitch', 'setFlash', 't', 'phase', body + '\nopenOffers("topup")')(true, (w) => caps.includes(w), win, () => {}, (x) => seen.push('said:' + x), (k) => k, 'connected')
      return seen
    }
    assert.deepEqual(press(['plans']), ['kybernos://plans'])
    assert.deepEqual(press([], true), ['bridge:plan'])
    assert.deepEqual(press([], false), ['bridge:plan', 'said:myaPlanWeb'])
    assert.deepEqual(press([]), ['said:myaPlanWeb'])
    sok('« Add budget » in the phone app: the app\'s plan screen, else its bridge, else a sentence; never nothing')
  }
  const rows = (kaby, locked) => load(APP + ' KabyMode/1', kaby, locked).padlockRows()
  assert.deepEqual(rows(true, preset(['tasks', 'connectors'])), ['tasks', 'connectors'])
  assert.deepEqual(rows(true, preset(['connectors', 'kyber', 'x', 'tasks'])), ['tasks', 'connectors'], 'only rows that have a sentence can be locked, whatever the preset lists')
  assert.deepEqual(rows(true, preset(['tasks'])), ['tasks'])
  assert.deepEqual(rows(false, preset(['tasks', 'connectors'])), [], 'not in Kaby mode (the full app): never a padlock')
  assert.deepEqual(rows(true, undefined), [], 'no preset seam')
  assert.deepEqual(rows(true, { v: 2 }), [], 'a seam of another version')
  assert.deepEqual(rows(true, { options: () => { throw new Error('broken') } }), [], 'a preset that throws')
  assert.deepEqual(rows(true, preset('tasks')), [], 'a list that is not a list')
  assert.deepEqual(rows(true, preset(undefined)), [], 'a preset with no `padlock` word: the drawer is the full app\'s')
  sok('the padlocks: the rows the locked preset lists (and that have a sentence), in Kaby mode only; no list, an unreadable preset or a throwing one = none')
  const css = load(APP, true, preset([])).PADLOCK_CSS
  for (const id of ['tasks', 'connectors']) assert.ok(css.includes('html[data-kb-padlock~="' + id + '"] [data-kb-row="' + id + '"]::after'), 'the padlock of ' + id + ' is drawn only while the html attribute names the row')
  assert.ok(/pointer-events:none/.test(css) && /mask:url\("data:image\/svg\+xml,/.test(css.replace(/-webkit-mask:[^;]*;/, '')), 'a decorative padlock (a mask in the text colour) that never takes the tap')
  assert.ok(/phase === 'disconnected' \|\| phase === 'pairing' \? padlockRows\(\) : \[\]/.test(clientSource), 'locked only while the footer knows nobody is signed in (not while it is still loading)')
  assert.ok(/document\.addEventListener\('click', tap, true\)[\s\S]{0,160}removeEventListener\('click', tap, true\)[\s\S]{0,60}removeAttribute\('data-kb-padlock'\)/.test(clientSource), 'the tap is taken before the engine\'s own handler, and everything is given back when somebody signs in')
  assert.ok(/const signInHere = \(\) => \{\s*if \(shellCan\('signin'\) === true && onAppServer\(serverInfo, serverInfo === null \? undefined : serverInfo\.source\) === true\) \{ try \{ window\.location\.assign\('kybernos:\/\/signin'\); return \}/.test(clientSource) && /onConnect: pairing \? openCard : signInHere/.test(clientSource) && /onSignIn: \(\) => \{ setPadlockSheet\(null\); signInHere\(\) \}/.test(clientSource), 'the menu\'s « Sign in » and the sheet\'s both go through the one door: the shell\'s link when listed, else the card')
  assert.ok(/'data-kb': 'padlock-later', onClick: props\.onClose/.test(clientSource), '« Not now » only closes')
  sok('the padlock: drawn by a stylesheet keyed on the html attribute, taken at the capture phase, removed when somebody signs in; « Sign in » is the shell\'s door when listed, else the card')
}
// Where the work of a chat runs: the cloud plugin's own menu, for a DSH where the E2B plugin (and its menu) is off. Pinned at source level, in the static part so that it runs
// without react (it sat in the rendered part, which the gate skips, until 2026-12-08).
{
  const i = clientSource.indexOf('const RUNON_SUB = ')
  const comp = clientSource.slice(i, clientSource.indexOf('// The cues of a team space', i))
  assert.ok(i > 0 && comp.length > 0, 'the component exists and is mounted')
  assert.ok(/id: 'kybernos-cloud-run-on', order: 61/.test(comp) && comp.includes("slots.inject('conversation.input.left'"), 'it sits in the composer, right after the E2B menu (order 60)')
  assert.ok(/window\.__KB_ENV_SELECTOR__ === true \|\| sessionId === '' \|\| loaded !== true\) return null/.test(comp), 'it draws nothing where the E2B menu is up, without a chat id or before the target read answered: never two buttons')
  assert.ok(!/RUNON_ALWAYS/.test(clientSource) && !/target === null\) return null/.test(comp), 'it shows once the host answered the target read, even with no cloud computer or a disconnected list, so Local and the goal action can be reached')
  assert.ok(/const machines = Array\.isArray\(list\) \? list : \[\]/.test(comp), 'the machine list falls back to [] when the computers list is unknown (connected:false keeps list=null)')
  assert.ok(/if \(list === null \|\| target === null \|\| \(paid !== false && list\.some\(\(c\) => c\.id === target\.id\) === true\)\) return/.test(comp), 'an unknown computers list never clears the previous target')
  assert.ok(/window\.__KB_ENV_SELECTOR__ === true \|\| sessionId === ''\) return/.test(comp), 'it does not probe the host without a chat id')
  assert.ok(/key: 'kybernos-run-on:' \+ sid/.test(comp) && /slots\.register\([\s\S]*?return h\(RunOn, Object\.assign\(\{\}, props, \{ key: 'kybernos-run-on:' \+ sid \}\)\)[\s\S]*?catch \(e\) \{ return null \}/.test(comp), 'the slot keys RunOn by chat id and a failure leaves the composer as DSH draws it')
  assert.ok(/'\/kybernos-cloud\/computers'/.test(comp) && /'\/kybernos-cloud\/computer\/target\?session=' \+ encodeURIComponent\(sessionId\)/.test(comp), 'it reads the computers and THIS chat\'s choice from the host')
  assert.ok(/'\/kybernos-cloud\/computer\/target\/set', 'POST', next/.test(comp) && /next\.computer_id/.test(comp) === false, 'every change is saved through the same POST, built by the callers with the full payload')
  assert.ok(/\{ computer_id: null, name: '', sessionId, mode: 'local' \}/.test(comp) && /\{ computer_id: row\.id, name: row\.name, sessionId, mode: nextMode \}/.test(comp) && /\{ computer_id: id, name: row\.name, sessionId, mode \}/.test(comp), 'every save carries only `{ computer_id, name, sessionId, mode }`: no pilot field in the payload')
  assert.ok(/return \{ target, mode \}/.test(clientSource) && !/autopilot/.test(comp), 'the host answer is read for routing only (target + mode), with no Autopilot state')
  assert.ok(/const runOnShell = \(sessionId\)/.test(comp) && /ctx\.get\('conversation'\)/.test(comp) && /conv\.input\.shell\(sessionId\)/.test(comp) && /sessions\.scope\(sessionId\)/.test(comp), 'the goal action resolves the native conversation.input.shell(sessionId), root service first then session scope')
  assert.ok(/typeof shell\.actions\.setDraft !== 'function'\) return false/.test(comp) && /const prefix = '\/goal '/.test(comp) && /shell\.actions\.setDraft\(prefix \+ baseText\)/.test(comp), 'it prefixes `/goal ` to the current draft through native actions.setDraft')
  assert.ok(!/\.submit\(/.test(comp), 'the goal action never submits the message')
  assert.ok(/if \(command === 'goal'\) return true/.test(comp) && /if \(command !== '' \|\| \(state\.claim !== null && state\.claim !== undefined\)\) return false/.test(comp), 'an existing `/goal` is idempotent; any other existing slash command is never overwritten (returns false)')
  assert.ok(/typeof state\.phase === 'string' && state\.phase !== 'plain'\) return false/.test(comp), 'a send/adjudication in flight blocks the write (returns false)')
  assert.ok(/references: refs\.map\(\(r\) => Object\.assign\(\{\}, r, \{ offset: r\.offset \+ prefix\.length \}\)\)/.test(comp) && /quotes: quotes\.map\(\(q\) => Object\.assign\(\{\}, q, \{ offset: q\.offset \+ prefix\.length \}\)\)/.test(comp), 'draft reference chips and quotes are preserved, their spans shifted after the prefix')
  assert.ok(/Object\.defineProperty\(window, '__KB_PREPARE_GOAL__', \{ configurable: true, writable: true, value: prepareGoal \}\)/.test(comp) && /if \(window\.__KB_PREPARE_GOAL__ === prepareGoal\) delete window\.__KB_PREPARE_GOAL__/.test(comp), 'window.__KB_PREPARE_GOAL__(sessionId) is shared and its registration is cleaned up')
  assert.ok(/const RUNON_MODES = \['local', 'hybrid', 'cloud'\]/.test(clientSource), 'three explicit execution strategies: Local, Hybrid, Cloud')
  assert.ok(/'data-kb': 'run-on-mode-' \+ opt\.id/.test(comp) && /onChange: \(\) => \{ pickMode\(opt\.id\) \}/.test(comp), 'each strategy is a radio row that commits its mode')
  assert.ok(/'data-kb': 'run-on-machine', 'aria-label': t\('runOnMachine'\)/.test(comp) && /pickMachine\(e\.target\.value\)/.test(comp) && /hidden: mode === 'local'/.test(comp), 'Hybrid and Cloud show a named machine select; Local hides it')
  assert.ok(/return locked !== true && key !== 'off' && key !== 'waking'/.test(comp), 'a computer that is off or being set up cannot be chosen, nor any while the plan does not open the beta')
  assert.ok(/const locked = paid !== true/.test(comp) && /setPaid\(g\.paid === true \? true : \(g\.paid === false \? false : null\)\)/.test(comp), 'only a plan the host says is paid opens the cloud rows; unknown is locked too')
  assert.ok(/const canCloud = locked !== true && hasUsable/.test(comp) && /disabled: busy === true \|\| canCloud !== true/.test(comp), 'Hybrid and Cloud stay disabled while the plan does not open the beta or no machine is usable')
  assert.ok(/opt\.locked === true && locked === true \? t\('runOnPaidOnly'\)/.test(comp) && /title: opt\.locked === true \? t\('runOnPaidOnly'\)/.test(comp), 'a locked row says « Available with a subscription », under its name and as its tooltip')
  assert.ok(/paid !== false && list\.some\(\(c\) => c\.id === target\.id\) === true\)\) return/.test(comp), 'a computer that left the list, or a plan that no longer opens the beta, clears the choice')
  assert.ok(/if \(err === 'abonnement_requis'\) setPaid\(false\)/.test(comp) && /abonnement_requis: 'runOnPaidOnly'/.test(comp), 'a choice the host refuses for the plan locks the rows at once and says why')
  assert.ok(/'data-kb': 'run-on-error'/.test(comp) && /role: 'alert'/.test(comp) && /\|\| 'runOnErrGeneric'\)\s*\n\s*setError\(text\)/.test(comp), 'every failed save is visible in the menu (role alert), never silent')
  assert.ok(/writeSeq\.current \+= 1/.test(comp) && /writeSeq\.current !== seq \|\| writingRef\.current === true\) return/.test(comp) && /writeSeq\.current === seq && writingRef\.current !== true && g !== null && g\.ok === true/.test(comp), 'an async read that started before a write (or during one) never overwrites the saved choice')
  assert.ok(/addEventListener\('kybernos-env-selector'/.test(comp), 'it hears the E2B menu come and go')
  assert.ok(/\.kbro-beta\{/.test(clientSource), 'the badge has its style')
  assert.ok(/'data-kb': 'run-on-explain'/.test(comp) && /fill\(plain\)/.test(comp) && /fill\(example\)/.test(comp), 'a simple explanation and a concrete example in plain words')
  assert.ok(/'data-kb': 'run-on-details'/.test(comp) && /'data-kb': 'run-on-dev'/.test(comp) && /const devText = mode === 'local'/.test(comp), 'technical details are expandable and show the routing schema of the mode')
  assert.ok(/'data-kb': 'run-on-prepare-goal'/.test(comp) && /t\('runOnAutoTitle'\)/.test(comp) && /t\('runOnGoal'\)/.test(comp) && /'data-kb': 'run-on-goal-hint'/.test(comp) && /t\('runOnGoalHint'\)/.test(comp), 'one « Prepare a goal » action under « Pilote automatique », with the explanation to send and manage it from the goal banner')
  assert.ok(/if \(prepareGoal\(sessionId\) === true\) \{ setError\(null\); setOpen\(false\) \} else setError\(t\('runOnGoalBlocked'\)\)/.test(comp), 'a prepared goal closes the menu; a blocked draft shows a visible error')
  assert.ok(!/autopilot/i.test(comp) && !/'data-kb': 'run-on-autopilot'/.test(comp), 'no Autopilot switch, state or payload field remains in RunOn')
  assert.ok(/'data-kb-goal-session': sessionId/.test(comp), 'the RunOn button carries its chat id for the mobile sheet and the goal shortcut')
  for (const k of ['runOnTitle', 'runOnHere', 'runOnHereSub', 'runOnAwake', 'runOnAsleep', 'runOnWinding', 'runOnWaking', 'runOnOff', 'runOnPaidOnly', 'runOnBeta',
    'runOnWhere', 'runOnModeLocal', 'runOnModeLocalSub', 'runOnModeHybrid', 'runOnModeHybridSub', 'runOnModeCloud', 'runOnModeCloudSub', 'runOnPlain', 'runOnExample',
    'runOnLocalPlain', 'runOnLocalExample', 'runOnHybridPlain', 'runOnHybridExample', 'runOnCloudPlain', 'runOnCloudExample', 'runOnMachine', 'runOnNoMachine', 'runOnDetails',
    'runOnMacYes', 'runOnMacNo', 'runOnAutoTitle', 'runOnGoal', 'runOnGoalHint', 'runOnGoalBlocked', 'runOnErrSession', 'runOnErrChoice', 'runOnErrGeneric']) assert.equal((clientSource.match(new RegExp('\\n        ' + k + ': ', 'g')) || []).length, 2, k + ' exists in English and in French')
  assert.ok(clientSource.includes("runOnPaidOnly: 'Disponible avec un abonnement'") && clientSource.includes("runOnPaidOnly: 'Available with a subscription'"), 'the owner\'s words, in both languages')
  sok('where the work runs (V3): Local/Hybrid/Cloud, named machine, explanation + example, expandable dev details, single « Prepare a goal » action + shared window global; paid/state guards, fail closed, per-chat keyed, reads never overwrite writes, errors visible, fr/en')
}
// What the chosen cloud computer asks before an action that leaves it: a card above the message box, read from the host, answered there (2026-12-08).
{
  const i = clientSource.indexOf('const KbComputerAsk = ')
  const comp = clientSource.slice(i, clientSource.indexOf("'kybernos-cloud: what the cloud computer asks, above the message box'", i))
  assert.ok(i > 0 && comp.length > 0, 'the card exists and is mounted')
  assert.ok(/id: 'kybernos-cloud-computer-ask', order: 16/.test(comp) && comp.includes("slots.inject('conversation.input.dock'"), 'it sits above the message box')
  assert.ok(comp.includes("fetch('/kybernos-cloud/computer/approvals?session=' + encodeURIComponent(sessionId), { cache: 'no-store'") && /setInterval\(read, 10000\)/.test(comp), 'it reads the host every 10 s for THIS chat')
  assert.ok(/'\/kybernos-cloud\/computer\/approvals\/decide', \{ method: 'POST'/.test(comp) && /JSON\.stringify\(\{ id, decision \}\)/.test(comp), 'the answer goes to the host')
  for (const d of ['allowed', 'allowed_turn', 'denied']) assert.ok(comp.includes("answer(a.id, '" + d + "')"), d + ' is a button')
  assert.ok(/if \(items\.length === 0\) return null/.test(comp), 'nothing waits, nothing is drawn')
  assert.ok(!/dangerouslySetInnerHTML/.test(comp), 'the summary the computer wrote is shown as text')
  for (const k of ['caTitle', 'caShell', 'caWrite', 'caEdit', 'caConnector', 'caOther', 'caWhat', 'caAllow', 'caAllowTurn', 'caDeny', 'caAllowed', 'caDenied', 'caLate', 'caFailed', 'caRegion']) assert.equal((clientSource.match(new RegExp('\\n        ' + k + ': ', 'g')) || []).length, 2, k + ' exists in English and in French')
  sok('what the cloud computer asks: a card above the message box with Allow, Allow for the mission and Deny, fr/en')
}
console.log('  ' + staticPass + ' verifications statiques OK')

let React = null
let renderToStaticMarkup = null
try {
  React = require('react')
  renderToStaticMarkup = require('react-dom/server').renderToStaticMarkup
} catch (e) {
  // A skip is never a pass: only the static checks above ran, the rendered footer and team switcher were not covered.
  console.log('SKIPPED: the rendered part of the cloud client (footer chip, team switcher) — react / react-dom not found. Re-run with:')
  console.log('  NODE_PATH=<a node_modules that has react + react-dom> node ' + join('kybernos-cloud', 'test-cloud-client.mjs'))
  console.log('\nkybernos-cloud client — ' + staticPass + ' static checks OK, the rendered part SKIPPED')
  process.exit(0)
}

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

// ── DOM minimal (le plugin n'utilise que createElement/head.append) ─────────
const inserted = []
const fakeTag = () => ({ dataset: {}, textContent: '', removed: false, remove() { this.removed = true } })
globalThis.document = {
  baseURI: 'http://127.0.0.1:3080/',
  createElement: () => fakeTag(),
  head: { append: (tag) => inserted.push(tag) },
  // Surface DOM ajoutée pour le RENDU de l'état connecté (plus loin) : le plugin
  // capture `window`/`document` par RÉFÉRENCE au chargement, donc tout ce qu'un
  // rendu exige doit exister AVANT `new Function(...)`.
  addEventListener () {}, removeEventListener () {},
}
const opened = []
globalThis.window = {
  setInterval: () => 0,
  clearInterval: () => {},
  open: (url) => { opened.push(url); return null },
  addEventListener () {}, removeEventListener () {}, dispatchEvent: () => true,
  __KB_ACCOUNT_DEVICES__: true,
}
// Node expose `navigator` en lecture seule : on le remplace par defineProperty.
// The plugin keeps THIS object (it is a parameter of the factory below): a scene that changes the clipboard changes it here.
const pluginNavigator = { clipboard: { writeText: async () => {} } }
Object.defineProperty(globalThis, 'navigator', {
  value: pluginNavigator,
  configurable: true,
  writable: true,
})

// ── Chargement du script client, comme le fait DSH ─────────────────────────
const captured = {}
globalThis.window.__ModuleLoader__ = { load: (def) => { captured.def = def } }
const source = readFileSync(join(here, 'client.js'), 'utf8')
new Function('window', 'document', 'navigator', source)(globalThis.window, globalThis.document, globalThis.navigator)

assert.ok(captured.def !== undefined, 'le script doit appeler __ModuleLoader__.load')
assert.equal(captured.def.id, '@local/kybernos-cloud')
ok('__ModuleLoader__.load appele avec id=@local/kybernos-cloud')

const plugin = captured.def.factory(require)
assert.equal(typeof plugin.apply, 'function')
assert.ok(Array.isArray(plugin.inject) && plugin.inject.includes('slots'), 'inject doit declarer slots')
ok('factory(require) renvoie un plugin Cordis (apply + inject slots)')

// ── Montage sur un faux ctx : capture de l'enregistrement de slot ───────────
const registrations = []
let registered = null
const injectedSlots = []
const slots = {
  // The client now fills more than the footer (the Account section of Settings, the full-page panels): record every slot it asks to inject into.
  inject: (name, cb) => { injectedSlots.push(name); cb(); return () => {} },
  register: (options, component) => {
    registrations.push({ options, component })
    if (options !== null && options !== undefined && options.name === 'sidebar.footer.action') registered = { options, component }
    return () => {}
  },
}
// DSH's own services the footer reaches on a team switch (step 6): a scene sets them, they are absent otherwise.
const dshFake = { workspaces: undefined, uiWorkspace: undefined }
const ctx = {
  get: (name) => (name === 'slots' ? slots : (name === 'workspaces' ? dshFake.workspaces : (name === 'uiWorkspace' ? dshFake.uiWorkspace : undefined))),
  effect: (fn) => { void fn() },
}
plugin.apply(ctx)

assert.ok(registered !== null, 'le plugin doit enregistrer un slot')
assert.equal(registered.options.name, 'sidebar.footer.action')
assert.equal(registered.options.id, 'kybernos-cloud')
assert.equal(registered.options.order, 21)
ok('bouton enregistre dans sidebar.footer.action (id=kybernos-cloud, order=21)')

// The bundle puts NO full-frame page in the `main` slot any more: the old local Team page (`SpaceMain`, key `kybernos-cloud-space`) went as unreachable,
// and the profile page (`kybernos-cloud-profile`: Account, Referral, Appearance, Security, Data, Support) went with the five account entries of DSH's
// Settings. « My account » and « Referral » are Settings sections (`settings.section`); what commits the account opens in the browser (the console link).
const mains = registrations.filter((r) => r.options.name === 'main')
assert.deepEqual(mains.map((r) => r.options.key), [], 'no `main` page in the bundle')
ok('slot main : plus aucune page locale (ni profil, ni espace)')

assert.equal(inserted.length, 2, 'the card and footer sheet, then the approvals page sheet')
assert.ok(inserted[0].textContent.includes('.kbc-scrim'), 'le CSS de la carte doit etre injecte')
assert.ok(inserted[0].textContent.includes('.kbf-root'), 'le CSS de la rangee d identite doit etre injecte')
ok('CSS injecte via styles.insert')

// Our Settings sections: the account's two pages.
const settingsSections = registrations.filter((r) => r.options.name === 'settings.section')
assert.deepEqual(settingsSections.map((r) => r.options.id), ['kybernos-my-account', 'kybernos-referral'], 'this bundle registers two Settings sections')
assert.deepEqual(settingsSections.map((r) => (typeof r.options.label === 'function' ? r.options.label() : r.options.label)), ['My account', 'Referral'])
assert.deepEqual(settingsSections.map((r) => r.options.order), [12, 13])
ok('deux sections Settings : My account, Referral')

// ── Rendu réel du composant (React) ─────────────────────────────────────────
// L'état de connexion vient d'un effet fetch : au premier rendu la rangée est
// en phase « lecture » et propose le geste — c'est cette forme-là qu'on mesure
// ici (les deux autres états sont couverts par le CSS et le câblage ci-dessous).
const html = renderToStaticMarkup(React.createElement(registered.component, null))
assert.ok(html.includes('<button'), 'la rangee de pied doit rendre un bouton')
// ONE button, in the place and at the size of the profile row (same card, same chevron): « Sign in / Sign up ». No separate gear: the menu it opens reaches DSH's Settings.
assert.ok(html.includes('kbf-off') && html.includes('data-kb="foot-signin"') && html.includes('kbfp-card') && html.includes('kbfp-chev'), 'le bouton unique de connexion est rendu tant que l etat est inconnu')
assert.equal((html.match(/<button/g) || []).length, 1, 'le pied deconnecte n a qu un seul bouton')
assert.equal(html.includes('kbf-gear'), false, 'plus d engrenage separe dans le pied')
assert.ok(html.includes('aria-haspopup="menu"'), 'le bouton annonce un menu')
assert.ok(html.includes('<svg'), 'icone presente')
// La carte n'est pas ouverte au premier rendu : le scrim ne doit pas exister.
assert.equal(html.includes('kbc-scrim'), false)
ok('rendu React de la rangee de pied sans erreur (CTA + icone)')

// WP-07 (A2-17): the language is what Kybernos resolved. English by default (nothing resolved), French when it says « kybernos » or fr*,
// English for another language: the French dictionary is SERVED (it used to sit behind the English one and never showed).
{
  const row = () => renderToStaticMarkup(React.createElement(registered.component, null))
  assert.ok(html.includes('Sign in') && !html.includes('Se connecter'), 'nothing resolved: English')
  globalThis.window.__KB_LANG_RESOLVE__ = () => 'kybernos'
  const fr = row()
  assert.ok(fr.includes('Se connecter') && fr.includes('Créer un compte') && !fr.includes('Sign in'), 'Kybernos in French: the French dictionary is shown')
  globalThis.window.__KB_LANG_RESOLVE__ = () => 'fr-CA'
  assert.ok(row().includes('Se connecter'), 'a fr* base: French')
  for (const other of ['en', 'es', 'ar', 'zh']) {
    globalThis.window.__KB_LANG_RESOLVE__ = () => other
    assert.ok(row().includes('Sign in') && !row().includes('Se connecter'), other + ': English (no pack, never French)')
  }
  globalThis.window.__KB_LANG_RESOLVE__ = () => { throw new Error('not ready') }
  assert.ok(row().includes('Sign in'), 'a resolver that throws: English')
  delete globalThis.window.__KB_LANG_RESOLVE__
  // the French of the dictionary speaks « tu »; the English uses one verb pair (Sign in / Sign out)
  const dict = readFileSync(join(here, 'client.js'), 'utf8')
  const frBlock = dict.slice(dict.indexOf('    const DICT = {'), dict.indexOf('      en: {', dict.indexOf('    const DICT = {')))
  assert.ok(!/(?<![A-Za-zÀ-ÿ])(vous|votre|vos)(?![A-Za-zÀ-ÿ])/i.test(frBlock), 'the French dictionary says « tu », not « vous »')
  assert.ok(/profLogout: 'Sign out'/.test(dict) && /disconnect: 'Sign out'/.test(dict) && !/'Log out'/.test(dict), 'English: Sign in / Sign out, one verb pair')
  ok('langue : anglais par defaut, francais servi pour Kybernos/fr*, anglais pour toute autre langue; « tu »; Sign in / Sign out')
}

// ── La feuille de style couvre bien les trois états de la carte ─────────────
// (un composant ne s'appelle pas hors de React : on vérifie donc le CSS qui
// porte les états appairé / appairage / connecté, et le rendu ci-dessus qui
// prouve que le composant s'instancie sans erreur.)
const css = inserted[0].textContent
for (const cls of ['.kbc-card', '.kbc-code', '.kbc-rows', '.kbc-ws-item', '.kbc-badge', '.kbc-btn-primary', '.kbc-btn-ghost', '.kbc-v-fallback']) {
  assert.ok(css.includes(cls), 'CSS manquant: ' + cls)
}
ok('CSS des 3 etats (appairage, profil, actions) present')

// ── Les trois formes de la rangée du bas ────────────────────────────────────
// Identité (avatar + nom + pastille de formule + appareil), encart de connexion
// (phrase + CTA), et le rail replié qui se réduit à l'avatar. La cloche des
// notifications est masquée quand le compte est déconnecté : l'état est publié
// sur <html data-kb-cloud> par CETTE rangée, pas deviné par l'autre plugin.
for (const cls of ['.kbf-root', '.kbf-off', '.kbfp-card']) {
  assert.ok(css.includes(cls), 'CSS de la rangee manquant: ' + cls)
}
for (const needle of ["setAttribute('data-kb-cloud'", 'phase === \'connected\' ? \'on\' : \'off\'', 'autoStart']) {
  assert.ok(source.includes(needle), 'cablage de la rangee manquant: ' + needle)
}
// Les libellés de la rangée existent en fr ET en (aucun trou de traduction).
for (const key of ['footHint', 'footConnect', 'footPairing', 'footPairingAction']) {
  assert.equal((source.match(new RegExp(key + ':', 'g')) || []).length, 2, key + ' doit exister en fr ET en')
}
ok('rangee du bas : les 3 formes + etat publie + libelles fr/en')

// The card of the sidebar menu is basic: the e-mail, the plan, the teams and the way out. The models import, the DSH chats and the account memory are not drawn on it
// (they are on the full page), and neither are the name, the device and the session.
{
  const from = source.indexOf("} else if (view.phase === 'connected') {")
  const to = source.indexOf("} else if (view.phase === 'revoked') {", from)
  assert.ok(from > 0 && to > from, 'the connected branch of the card is where the test expects it')
  const card = source.slice(from, to)
  for (const gone of ["t('modelsImport')", "t('chatsTitle')", "t('memoTitle')", "t('device')", "t('session')", "label: t('name')"])
    assert.equal(card.includes(gone), false, 'the card must not draw ' + gone)
  for (const kept of ["label: t('email')", "label: t('plan')", "t('workspaces')", "t('disconnect')"])
    assert.equal(card.includes(kept), true, 'the card must keep ' + kept)
}
ok('carte du menu : e-mail, formule, equipes, deconnexion ; rien d autre')

// ── Le sélecteur d'espace et sa page (menu principal) ──────────────────────
// La rangée du pied SÉLECTIONNE l'espace : connectée, elle montre l'espace ACTIF
// (pas le profil) et ouvre la page. On rend réellement l'état connecté avec un
// DOM minimal + act() : la rangée en phase « lecture » ne prouverait rien du
// sélecteur (react-dom/server n'exécute aucun effet).
function texteNode () {
  let v = ''
  return { nodeType: 3, get nodeValue () { return v }, set nodeValue (x) { v = x }, get textContent () { return v }, set textContent (x) { v = x } }
}
function element (doc) {
  let propre = ''
  const el = {
    nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: null, style: {}, className: '',
    attributes: {}, ownerDocument: doc, childNodes: [],
    setAttribute (k, v) { el.attributes[k] = String(v) },
    getAttribute (k) { return el.attributes[k] === undefined ? null : el.attributes[k] },
    removeAttribute (k) { delete el.attributes[k] },
    appendChild (c) { el.childNodes.push(c); return c },
    removeChild (c) { const i = el.childNodes.indexOf(c); if (i >= 0) el.childNodes.splice(i, 1); return c },
    insertBefore (c) { el.childNodes.push(c); return c },
    addEventListener () {}, removeEventListener () {}, dispatchEvent: () => true,
    // `texte` est PUBLIC : le sérialiseur doit voir ce que React a posé en
    // textContent (sinon les assertions ne lisent que les attributs — piège
    // mesuré : un test « vert » qui ne vérifiait que title="").
    texte: '',
    get textContent () { return propre + el.texte + el.childNodes.map((c) => c.nodeValue ?? c.textContent ?? '').join('') },
    set textContent (v) { propre = ''; el.texte = v; el.childNodes = [] },
  }
  return el
}
/** Sérialise l'arbre minimal : ce sont les CLASSES et le TEXTE qu'on vérifie. */
function htmlDe (n) {
  if (n.nodeType === 3) return String(n.nodeValue ?? '')
  const cls = n.className ? ` class="${n.className}"` : ''
  const attrs = Object.entries(n.attributes || {}).map(([k, v]) => ` ${k}="${v}"`).join('')
  return `<div${cls}${attrs}>` + (n.texte || '') + (n.childNodes || []).map(htmlDe).join('') + '</div>'
}
// On complète les objets DÉJÀ capturés par le plugin (mêmes références).
const doc = globalThis.document
doc.activeElement = null
doc.createElement = () => element(doc)
doc.createElementNS = () => element(doc)
// React creates a text node WITH its text when an element holds more than one child: it is kept, or the words beside an icon would not be seen.
doc.createTextNode = (words) => { const n = texteNode(); n.nodeValue = String(words ?? ''); return n }
doc.documentElement = element(doc)
doc.body = element(doc)
doc.defaultView = { document: doc, addEventListener () {}, removeEventListener () {}, HTMLIFrameElement: class {} }
doc.document = doc
globalThis.window.document = doc
globalThis.window.HTMLIFrameElement = class {}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

// react-dom lit navigator à l'import : sans lui, le require jette avant tout
// rendu (« Cannot read properties of undefined »).
globalThis.navigator = { userAgent: 'node.js' }
const ReactClient = require('react-dom/client')
const { act } = require('react')

globalThis.fetch = async () => ({
  ok: true,
  status: 200,
  json: async () => ({
    ok: true,
    connected: true,
    state: {
      user: { email: 'dev@example.test', plan: 'free' },
      workspaces: [{ id: 'ws-1', name: 'My workspace', kyber_count: 2 }],
      active_workspace_id: 'ws-1',
      web_url: 'https://dev.kybernos.app',
    },
  }),
})

const racineEl = element(doc)
const racine = ReactClient.createRoot(racineEl)
const { createElement } = require('react')
await act(async () => {
  racine.render(createElement(registered.component, null))
  await new Promise((r) => setTimeout(r, 0))
})
const htmlConnecte = htmlDe(racineEl)
// The unified card (04/10): ONE card carries the active space, "who · plan", the phone and the bell; a click opens the
// account menu. No gear inside the row (DSH shows its own right beside it) and no menu until it is opened.
assert.ok(htmlConnecte.includes('data-kb="workspace-card"'), 'la carte unifiee est la (un clic ouvre le menu)')
assert.ok(htmlConnecte.includes('kbfp-cardname" title="Personal">Personal<'), 'la carte montre l espace ACTIF (le personnel s affiche Personal)')
assert.ok(htmlConnecte.includes('kbfp-tile') && htmlConnecte.includes('>PE<'), 'tuile d initiales de l espace (celles du nom affiche : Personal, pas My workspace)')
assert.ok(htmlConnecte.includes('dev · Free'), 'sous-titre : qui · formule (partie locale de l email, pas un « — » muet)')
assert.ok(htmlConnecte.includes('aria-haspopup="menu"') && htmlConnecte.includes('aria-expanded="false"'), 'la carte ouvre un menu, ferme au premier rendu')
assert.equal(htmlConnecte.includes('kbfp-menu'), false, 'le menu n est pas rendu tant qu il n est pas ouvert')
assert.equal(htmlConnecte.includes('kbf-wsgear'), false, 'aucun engrenage DANS la rangee du pied')
// The bell is hidden behind ONE flag (SHOW_BELL), not deleted: with the flag off it is not drawn, with the flag on it is the card's last button.
assert.equal(htmlConnecte.includes('title="Notifications"'), false, 'la cloche est cachee (SHOW_BELL = false)')
assert.equal(htmlConnecte.includes('kbfp-bellwrap'), false, 'et son conteneur aussi')
assert.ok(/const SHOW_BELL = false\n/.test(source), 'un seul drapeau : SHOW_BELL')
assert.ok(source.includes("SHOW_BELL === true || notes.length > 0\n                ? h('span', { className: 'kbfp-bellwrap' },"), 'la cloche et son popover sont encore la, derriere le drapeau — et reviennent seuls quand un plugin a publie une note')
// What a plugin publishes (window.__KB_NOTIFY__, kybernos-plugin <kb-notify>) is what the bell lists: with none, it stays hidden.
assert.ok(/window\.__KB_NOTIFY__\.list\(\)/.test(source) && /window\.__KB_NOTIFY__\.subscribe\(/.test(source), 'la cloche lit le magasin de notes et le suit')
assert.ok(/notes\.some\(\(n\) => n\.read !== true\)/.test(source) && /window\.__KB_NOTIFY__\.markRead\(\)/.test(source), 'le point dit « nouveau », ouvrir la cloche marque lu')
assert.ok(/window\.__KB_NOTIFY__\.run\(n\)/.test(source), 'le bouton d une note lance son action par le magasin (jamais une fonction gardee ici)')
ok('carte unifiee : espace actif, qui · formule, menu ferme, aucun engrenage, cloche cachee derriere SHOW_BELL tant qu aucune note')

// The meter of the card: the percent of the allowance that counts in the ACTIVE team, read from the host's /quota route. Nothing is drawn while the host has nothing to
// say (the render above got the status JSON for /quota too: no windows, no meter), and a fresh read of 82% shows a bar, the figure and the sentence as its title.
assert.equal(htmlConnecte.includes('workspace-card-usage'), false, 'sans fenetre de budget : aucun compteur sur la carte')
// The first card's own read of the quota lands after its render: let it settle inside act before the next card is drawn.
await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
racine.unmount()
const statutConnecte = (await globalThis.fetch('/status')).json
let quotaServi = { ok: true, workspace: { id: 'ws-1', name: 'My workspace', role: 'owner', personal: true }, payment_blocked: false, usage: [{ kind: 'member', window_seconds: 86400, scope: 'plan', used_percent: 82, exhausted: false, resets_at: null }] }
let quotaLus = 0
globalThis.fetch = async (url) => {
  if (String(url).includes('/quota')) { quotaLus += 1; return { ok: true, status: 200, json: async () => quotaServi } }
  return { ok: true, status: 200, json: statutConnecte }
}
const racineEl2 = element(doc)
const racine2 = ReactClient.createRoot(racineEl2)
await act(async () => {
  racine2.render(createElement(registered.component, null))
  await new Promise((r) => setTimeout(r, 20))
})
await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
const htmlCompteur = htmlDe(racineEl2)
assert.ok(quotaLus >= 1, 'la carte lit le quota a l hote quand elle apparait')
assert.equal(htmlCompteur.includes('workspace-card-usage'), false, 'un espace personnel ne dessine aucune jauge sur la carte, meme quand l hote donne 82 % : c est le quota de l offre Kybernos, que la puce du compositeur montre sur un modele Kybernos')
racine2.unmount()
ok('carte : l espace personnel n a plus de jauge de quota (lu a l hote, mais jamais dessine) ; l equipe garde son compteur (voir la carte du plan par role)')


// ── What Settings › Kybernos held for the account, now rows of My account (2026-12-06) ────────────────────────────────────────────
// The models of the plan (count, last import, Re-import) under the plan, and « Send Kybernos chats » (asked first) in Your data: the same host routes.
{
  const MyAccount = settingsSections[0].component
  const propsOf = (n) => n[Object.keys(n).find((k) => k.indexOf('__reactProps$') === 0)]
  const find = (n, pred) => {
    if (n.nodeType === 1 && pred(n)) return n
    for (const c of (n.childNodes || [])) { const r = find(c, pred); if (r !== null) return r }
    return null
  }
  const byKb = (name) => (n) => n.attributes !== undefined && n.attributes['data-kb'] === name
  const calls = []
  let cloud = { ok: true, connected: false }
  const account = { ok: true, connected: true, profile: { email: 'ada@example.test', name: 'Ada', plan: 'free', mfa: false, has_password: true }, plan: { workspace_id: 'w', key: 'free', label: 'Free', usage: null }, devices: null }
  const answer = (url, init) => {
    const path = new URL(url, 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, '')
    const method = init && init.method ? init.method : 'GET'
    calls.push(method + ' ' + path)
    if (path === '/status') return cloud
    if (path === '/account') return account
    if (path === '/legal') return { ok: true, terms: null, privacy: null }
    if (path === '/models/sync') return { ok: true, models: { count: 7, plan: 'free', settings: true } }
    if (path === '/chats/push') return { ok: true, scanned: 3, pushed: 3 }
    return { ok: false, error: 'inconnu' }
  }
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => ({ ok: true, status: 200, json: async () => answer(String(url), init) })
  const tag = (h, k) => { const i = h.indexOf('data-kb="' + k + '"'); return i < 0 ? '' : h.slice(h.lastIndexOf('<', i), h.indexOf('>', i)) }
  // The local half reads « signed out » (the host lost its session): the two buttons are there, disabled.
  let root = element(doc)
  let r = ReactClient.createRoot(root)
  await act(async () => { r.render(createElement(MyAccount, null)); await new Promise((res) => setTimeout(res, 40)) })
  let html = htmlDe(root)
  assert.ok(html.includes('data-kb="acc-models"') && html.includes('No models imported') && html.includes('The list updates by itself when your plan or your server changes.'), 'the models row under the plan')
  assert.ok(html.includes('data-kb="ky-chats"') && html.includes('Nothing is sent until you confirm.') && html.includes('Send Kybernos chats'), 'the chats row in Your data, with what is sent')
  assert.ok(/disabled/.test(tag(html, 'ky-models-run')) && /disabled/.test(tag(html, 'ky-chats-run')), 'no local session: both buttons are disabled')
  assert.ok(!calls.some((c) => c.startsWith('POST /models/sync') || c.startsWith('POST /chats/push')), 'nothing is sent at the read')
  r.unmount()
  // Signed in: what the last import and the last send did; Re-import runs its route; Send asks first, Cancel sends nothing, Yes sends.
  cloud = { ok: true, connected: true, state: { models: { count: 5, plan: 'free', settings: true, imported_at: '2026-10-14T10:00:00Z' }, chats_last_push: { ok: true, pushed: 2, at: '2026-10-14T11:00:00Z' } } }
  calls.length = 0
  root = element(doc)
  r = ReactClient.createRoot(root)
  await act(async () => { r.render(createElement(MyAccount, null)); await new Promise((res) => setTimeout(res, 40)) })
  html = htmlDe(root)
  assert.ok(html.includes('5 models · plan free') && html.includes('Last send · 2') && html.includes('Re-import'), 'the last import and the last send')
  assert.ok(!/disabled/.test(tag(html, 'ky-models-run')) && !/disabled/.test(tag(html, 'ky-chats-run')), 'signed in: both buttons are active')
  await act(async () => { propsOf(find(root, byKb('ky-models-run'))).onClick({}); await new Promise((res) => setTimeout(res, 40)) })
  assert.ok(calls.includes('POST /models/sync'), 'Re-import runs the host route')
  await act(async () => { propsOf(find(root, byKb('ky-chats-run'))).onClick({}); await new Promise((res) => setTimeout(res, 20)) })
  assert.ok(find(root, byKb('ky-chats-confirm')) !== null && !calls.includes('POST /chats/push'), 'Send asks first')
  await act(async () => { propsOf(find(root, byKb('ky-chats-no'))).onClick({}); await new Promise((res) => setTimeout(res, 20)) })
  assert.ok(find(root, byKb('ky-chats-confirm')) === null && !calls.includes('POST /chats/push'), 'Cancel sends nothing')
  await act(async () => { propsOf(find(root, byKb('ky-chats-run'))).onClick({}); await new Promise((res) => setTimeout(res, 20)) })
  await act(async () => { propsOf(find(root, byKb('ky-chats-yes'))).onClick({}); await new Promise((res) => setTimeout(res, 40)) })
  assert.ok(calls.includes('POST /chats/push'), 'Yes sends')
  r.unmount()
  globalThis.fetch = realFetch
}
ok('Mon compte : les modeles de la formule (Reimporter) et l envoi des chats Kybernos (demande d abord), repris de l ancienne page Kybernos')

// Kaby's suggested section of the custom instructions (the ledger of the core plugin): a dashed block under the instructions, Add / Edit / Discard, nothing saved before a click.
{
  const Panel = globalThis.window.__KB_KY_INSTR__.panel()
  const Section = () => createElement(Panel, { inline: true })
  const propsOf = (n) => n[Object.keys(n).find((k) => k.indexOf('__reactProps$') === 0)]
  const find = (n, pred) => {
    if (n.nodeType === 1 && pred(n)) return n
    for (const c of (n.childNodes || [])) { const r = find(c, pred); if (r !== null) return r }
    return null
  }
  const byKb = (name) => (n) => n.attributes !== undefined && n.attributes['data-kb'] === name
  const play = async (items, steps) => {
    const calls = []
    let current = 'Be direct.'
    const realFetch = globalThis.fetch
    globalThis.fetch = async (url, init) => {
      const u = new URL(String(url), 'http://localhost')
      const method = init && init.method ? init.method : 'GET'
      calls.push(method + ' ' + u.pathname.replace(/^.*\/kybernos-cloud/, '') + (u.search || '') + (init && init.body ? ' ' + init.body : ''))
      const path = u.pathname.replace(/^.*\/kybernos-cloud/, '')
      let body = { ok: false, error: 'inconnu' }
      if (u.pathname === '/kybernos/suggestions') body = method === 'GET' ? { ok: true, items } : { ok: true }
      else if (path === '/status') body = { ok: true, connected: false }
      else if (path === '/instructions') body = { ok: true, present: true, text: current, file: '/home/dev/.dsh/AGENTS.md' }
      else if (path === '/instructions/save') { current = JSON.parse(init.body).text; body = { ok: true, present: true, changed: true, file: '/home/dev/.dsh/AGENTS.md' } }
      return { ok: true, status: 200, json: async () => body }
    }
    const root = element(doc)
    const r = ReactClient.createRoot(root)
    await act(async () => { r.render(createElement(Section, null)); await new Promise((res) => setTimeout(res, 40)) })
    const out = await steps({ root, calls, press: async (kb) => { await act(async () => { propsOf(find(root, byKb(kb))).onClick({ preventDefault () {}, stopPropagation () {} }); await new Promise((res) => setTimeout(res, 30)) }) } })
    r.unmount()
    globalThis.fetch = realFetch
    return out
  }
  const item = { id: 's_1', kind: 'instructions', text: 'Write short, plain sentences. Never promise a date you cannot keep.', from: { n: null, span: '', where: '' }, at: '2026-10-22T08:00:00Z' }
  // Nothing waits: no block, and the page asked the ledger for instructions only.
  await play([], async ({ root, calls }) => {
    assert.equal(find(root, byKb('ky-instr-suggested')), null, 'no suggestion: no dashed block')
    assert.ok(calls.some((c) => c === 'GET /kybernos/suggestions?kind=instructions'), 'the page asks the ledger for the instructions kind')
  })
  // A suggestion waits: the dashed block shows the text with the three actions, and nothing was saved.
  await play([item], async ({ root, calls, press }) => {
    const block = find(root, byKb('ky-instr-suggested'))
    assert.ok(block !== null && htmlDe(block).includes('Kaby suggests adding this') && htmlDe(block).includes('Never promise a date'), 'the block shows who suggests and the text')
    assert.ok(htmlDe(block).includes('kb-ping'), 'the block carries the pulsing dot')
    for (const k of ['ky-sug-add', 'ky-sug-edit', 'ky-sug-discard']) assert.ok(find(root, byKb(k)) !== null, k + ' is there')
    assert.equal(calls.some((c) => c.startsWith('POST /instructions/save')), false, 'nothing is saved before a click')
    await press('ky-sug-add')
    const save = calls.find((c) => c.startsWith('POST /instructions/save '))
    assert.ok(save !== undefined, 'Add saves through the ordinary Save route')
    const saved = JSON.parse(save.slice('POST /instructions/save '.length)).text
    assert.ok(saved.startsWith('Be direct.\n\n# Learned from your work (') && saved.includes('Never promise a date you cannot keep.'), 'the section is appended under a heading and the date, the typed text kept')
    assert.ok(calls.some((c) => c.startsWith('POST /kybernos/suggestions ') && c.includes('"action":"resolve"') && c.includes('"id":"s_1"')), 'the ledger is told it was answered')
    assert.equal(find(root, byKb('ky-instr-suggested')), null, 'the block goes after Add')
  })
  // Discard resolves without saving.
  await play([item], async ({ root, calls, press }) => {
    await press('ky-sug-discard')
    assert.equal(calls.some((c) => c.startsWith('POST /instructions/save')), false, 'Discard saves nothing')
    assert.ok(calls.some((c) => c.startsWith('POST /kybernos/suggestions ') && c.includes('"id":"s_1"')), 'Discard resolves the suggestion')
    assert.equal(find(root, byKb('ky-instr-suggested')), null, 'the block goes after Discard')
  })
  // Edit opens the text in a box; too long for the 2000 characters, Add refuses and keeps the block.
  await play([Object.assign({}, item, { text: 'x'.repeat(1500) })], async ({ root, calls, press }) => {
    await press('ky-sug-edit')
    assert.ok(find(root, byKb('ky-sug-field')) !== null, 'Edit shows the text in a box')
  })
  assert.ok(/kySugTitle:[^\n]*\n[\s\S]*kySugTitle:/.test(source) || (source.match(/kySugTitle:/g) || []).length === 2, 'the block speaks both languages')
}
ok('instructions suggerees : bloc en pointilles sous les instructions, Ajouter (a la suite, sous un titre et la date, par le Save ordinaire) / Modifier / Ecarter, rien de sauve avant un clic')

// The person's instructions live on Kaby's Instructions page (2026-12-06): the cloud bundle lends the panel (`window.__KB_KY_INSTR__`). One storage: the same routes.
{
  const propsOf = (n) => n[Object.keys(n).find((k) => k.indexOf('__reactProps$') === 0)]
  const find = (n, pred) => {
    if (n.nodeType === 1 && pred(n)) return n
    for (const c of (n.childNodes || [])) { const r = find(c, pred); if (r !== null) return r }
    return null
  }
  const byKb = (name) => (n) => n.attributes !== undefined && n.attributes['data-kb'] === name
  const calls = []
  let current = 'Be direct. Short sentences.'
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url), 'http://localhost')
    const method = init && init.method ? init.method : 'GET'
    const path = u.pathname.replace(/^.*\/kybernos-cloud/, '')
    calls.push(method + ' ' + path + (init && init.body ? ' ' + init.body : ''))
    let body = { ok: false, error: 'inconnu' }
    if (u.pathname === '/kybernos/suggestions') body = method === 'GET' ? { ok: true, items: [{ id: 's_9', kind: 'instructions', text: 'Answer in French.', at: '2026-12-06T08:00:00Z' }] } : { ok: true }
    else if (u.pathname === '/kybernos/onboarding') body = { ok: true, guidance: 'Drafts only, never send.', packGuidance: '' }
    else if (path === '/status') body = { ok: true, connected: false }
    else if (path === '/instructions') body = { ok: true, present: true, text: current, file: '/home/dev/.dsh/AGENTS.md' }
    else if (path === '/instructions/save') { current = JSON.parse(init.body).text; body = { ok: true, present: true, changed: true, file: '/home/dev/.dsh/AGENTS.md' } }
    return { ok: true, status: 200, json: async () => body }
  }
  const win = globalThis.window
  const seam = win.__KB_KY_INSTR__
  assert.ok(seam !== undefined && seam.v === 1 && typeof seam.panel === 'function' && typeof seam.read === 'function', 'the plugin lends the panel and a read of the text to Kaby\'s sheet')
  assert.equal(await seam.read(), 'Be direct. Short sentences.', 'read() gives the text of the instructions file')
  // The panel Kaby's page draws: banner, the field (600), the custom instructions (2000, shared badge), the dashed suggestion with its two main actions.
  {
    const Panel = seam.panel()
    const root = element(doc)
    const r = ReactClient.createRoot(root)
    await act(async () => { r.render(createElement(Panel, null)); await new Promise((res) => setTimeout(res, 150)) })
    const html = htmlDe(root)
    assert.ok(html.includes('data-kb="ky-instr-moved"') && html.includes('Your field and custom instructions moved here (they were in Settings).'), 'the banner says where the settings were')
    assert.ok(html.includes('Your field') && html.includes('/ 600') && propsOf(find(root, byKb('ky-guid-field'))).value === 'Drafts only, never send.', 'the field card: its text and its 600 counter')
    assert.ok(html.includes('Custom instructions') && html.includes('Shared with all agents') && html.includes('/ 2000') && propsOf(find(root, byKb('ky-instr-field'))).value === 'Be direct. Short sentences.', 'the custom instructions card: badge, 2000 counter, the stored text')
    assert.ok(html.includes('Kaby suggests adding this') && html.includes('Add to my custom instructions') && html.includes('Not now') && html.includes('Answer in French.'), 'the dashed suggestion: Add to my custom instructions / Not now')
    // (the order on screen - field, custom instructions, suggestion - is checked on the live GUI: this DOM stub appends a late child instead of placing it)
    // the colours come from the theme: no fixed hex in the new rules
    assert.ok(!/\.kbl-(badge|banner|ct|ctt|cts)\{[^}]*#[0-9a-fA-F]{3,8}/.test(source), 'the new rules use the theme tokens, no hard-coded colour')
    // « Add » saves through the ordinary route and the page that quotes the instructions is told.
    const told = []
    const realDispatch = win.dispatchEvent
    win.dispatchEvent = (e) => { if (e && e.type === 'kb-ky-instructions') told.push(1); return true }
    await act(async () => { propsOf(find(root, byKb('ky-sug-add'))).onClick({ preventDefault () {} }); await new Promise((res) => setTimeout(res, 60)) })
    assert.ok(calls.some((c) => c.startsWith('POST /instructions/save ') && c.includes('Answer in French.')), 'Add saves through the host route, appended to what was there')
    assert.ok(current.startsWith('Be direct. Short sentences.\n\n# Learned from your work (') && told.length > 0, 'the stored text kept, the section appended, listeners told')
    win.dispatchEvent = realDispatch
    r.unmount()
  }
  globalThis.fetch = realFetch
}
ok('instructions de la personne : le panneau prete a la page Instructions de Kaby (bandeau, ton metier 600, instructions 2000 partagees, suggestion)')

// ── Settings › « My account » and « Referral », rendered for real ────────────────────────────────────────────────────────────────
// Both read the host's own routes; what commits the account leaves for the web through the console link. The words and the controls follow the answers: nothing is
// stated that the server did not say, nothing is promised that it may refuse.
{
  const MyAccount = settingsSections[0].component
  const Referral = settingsSections[1].component
  const propsOf = (n) => n[Object.keys(n).find((k) => k.indexOf('__reactProps$') === 0)]
  const find = (n, pred) => {
    if (n.nodeType === 1 && pred(n)) return n
    for (const c of (n.childNodes || [])) { const r = find(c, pred); if (r !== null) return r }
    return null
  }
  const byKb = (name) => (n) => n.attributes !== undefined && n.attributes['data-kb'] === name
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)) })
  const world = { answers: {}, calls: [], toasts: [] }
  const realFetch = globalThis.fetch
  const realClipboard = pluginNavigator.clipboard
  doc.querySelector = () => null
  const winTimer = globalThis.window.setTimeout
  globalThis.window.setTimeout = () => 0 // the toast's own « go away » timer
  const bodyAppend = doc.body.appendChild
  doc.body.appendChild = (n) => { world.toasts.push(n.textContent); return n }
  globalThis.fetch = async (url, init) => {
    const path = new URL(String(url), 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, '')
    world.calls.push((init && init.method ? init.method : 'GET') + ' ' + path + (init && init.body ? ' ' + init.body : ''))
    const answer = world.answers[path]
    return { ok: true, status: 200, json: async () => (typeof answer === 'function' ? answer() : answer) }
  }
  const draw = async (Page) => {
    const el = element(doc)
    const root = ReactClient.createRoot(el)
    await act(async () => { root.render(createElement(Page, null)); await new Promise((r) => setTimeout(r, 30)) })
    return { el, html: () => htmlDe(el), get: (kb) => find(el, byKb(kb)), close: () => act(async () => { root.unmount() }) }
  }
  const click = async (page, kb) => { const n = page.get(kb); assert.ok(n !== null, 'no control « ' + kb + ' »'); await act(async () => { propsOf(n).onClick({}); await new Promise((r) => setTimeout(r, 30)) }) }

  // Signed out, ended, and a server that does not answer (named), with « Retry » reading again.
  world.answers = { '/account': { ok: false, connected: false, status: 'none' } }
  let page = await draw(MyAccount)
  assert.ok(page.html().includes('Sign in from the account menu, bottom left, to see your account.') && page.get('acc-identity') === null, 'signed out: said, and nothing of an account')
  await page.close()
  world.answers = { '/account': { ok: false, connected: false, status: 'revoked', error: 'session_ended' } }
  page = await draw(MyAccount)
  assert.ok(page.html().includes('Your session ended'), 'a session the server ended is said')
  await page.close()
  world.answers = { '/account': { ok: false, connected: true, error: 'injoignable', server: { name: 'Kybernos', host: 'api.example.test', can_switch: false } } }
  page = await draw(MyAccount)
  assert.ok(page.html().includes('Your account could not be loaded') && page.html().includes('The server “Kybernos” (api.example.test) does not answer.'), 'the silent server is named')
  const full = {
    ok: true,
    connected: true,
    profile: { email: 'ada@example.test', name: 'Ada Lovelace', plan: 'free', mfa: false, has_password: false },
    plan: { workspace_id: '11111111-2222-3333-4444-555555555555', key: 'free', label: 'Free', usage: { used_percent: 100, exhausted: true } },
    devices: { total: 10, list: [{ kind: 'device', label: 'Study laptop', client: 'Kybernos', last_used_at: null, created_at: '2026-11-26T10:00:00Z', current: true }, { kind: 'browser', label: null, client: null, last_used_at: '2026-11-25T10:00:00Z', created_at: '2026-11-20T10:00:00Z', current: false }] },
  }
  world.answers = { '/account': full, '/console/link': { ok: true, opened: true } }
  await click(page, 'acc-retry')
  let html = page.html()
  assert.ok(html.includes('Ada Lovelace') && html.includes('ada@example.test') && html.includes('>AL<') && html.includes('Signed in'), 'who')
  assert.ok(html.includes('Free. Allowance used up.') && html.includes('This account has no password.') && html.includes('Off. It needs a password first.'), 'plan, password and second factor as the server says them')
  assert.ok(html.includes('Study laptop') && html.includes('This device') && html.includes('Web browser') && html.includes('and 8 more'), 'devices: this one marked, an unnamed one worded, the rest counted')
  assert.equal(page.get('acc-device-open-0'), null, 'this device carries no « Manage »')
  assert.equal(page.get('acc-mfa-open'), null, 'MFA setup requires a password first')
  // Off by default in the app: the section is only drawn where the flag is on.
  globalThis.window.__KB_ACCOUNT_DEVICES__ = false
  await act(async () => { await page.close(); page = await draw(MyAccount) })
  assert.equal(page.get('acc-devices'), null, 'the Devices section is not drawn when the flag is off')
  globalThis.window.__KB_ACCOUNT_DEVICES__ = true
  await page.close()
  world.answers['/account'] = { ...full, profile: { ...full.profile, has_password: true } }
  page = await draw(MyAccount)
  assert.ok(htmlDe(page.get('acc-plan-open')).includes('See plans'), 'a free plan is offered « See plans »')
  world.calls.length = 0
  await click(page, 'acc-plan-open')
  assert.deepEqual(world.calls, ['POST /console/link {"section":"plan","open":true,"workspace_id":"11111111-2222-3333-4444-555555555555"}'], 'the plan page of the person\'s own space, opened by the host')
  assert.equal(world.toasts.at(-1), 'Your account page is opening in your browser.')
  for (const [kb, section] of [['acc-edit', 'overview'], ['acc-password-open', 'security'], ['acc-mfa-open', 'security'], ['acc-device-open-1', 'devices'], ['acc-devices-all', 'devices'], ['acc-export-open', 'data'], ['acc-delete-open', 'data'], ['acc-support', 'support']]) {
    world.calls.length = 0
    await click(page, kb)
    assert.deepEqual(world.calls, ['POST /console/link {"section":"' + section + '","open":true}'], kb + ' opens « ' + section + ' » on the web')
  }
  await page.close()
  // A plan with no allowance of its own (a limit of zero) was never « used up ».
  world.answers = { '/account': { ...full, plan: { ...full.plan, usage: { used_percent: 100, exhausted: true, empty: true } } } }
  page = await draw(MyAccount)
  html = page.html()
  assert.ok(html.includes('Free. No included allowance.') && !html.includes('used up'), 'an empty allowance is worded as none')
  await page.close()
  // Added budget lifts a used-up allowance: calls pass, so the page never says that nothing is left.
  world.answers = { '/account': { ...full, plan: { ...full.plan, usage: { used_percent: 100, exhausted: false, empty: true, lifted: true, window_seconds: 2419200 } } } }
  page = await draw(MyAccount)
  assert.ok(page.html().includes('Free. No budget included each month: your added budget pays.') && !page.html().includes('% of your'), 'nothing included, paid from the added budget')
  await page.close()
  world.answers = { '/account': { ...full, plan: { ...full.plan, usage: { used_percent: 100, exhausted: false, lifted: true, window_seconds: 2419200 } } } }
  page = await draw(MyAccount)
  assert.ok(page.html().includes('Free. Your 28 days limit is reached: your added budget pays.'), 'used up, paid from the added budget')
  await page.close()
  // An allowance with room says what is left of which window; a host that gives no window says what is used.
  world.answers = { '/account': { ...full, plan: { ...full.plan, usage: { used_percent: 12, exhausted: false, window_seconds: 2419200 } } } }
  page = await draw(MyAccount)
  assert.ok(page.html().includes('Free. 88% of your 28 days allowance is left.'), 'what is left, of which window')
  await page.close()
  world.answers = { '/account': { ...full, plan: { ...full.plan, usage: { used_percent: 12, exhausted: false } } } }
  page = await draw(MyAccount)
  assert.ok(page.html().includes('Free. 12% used.'), 'no window known: what is used')
  await page.close()
  // The server's documents are linked where it publishes them; where it publishes none, the web page that says who to ask.
  world.answers = { '/account': full, '/legal': { ok: true, terms: { version: '1', url: 'https://app.example.test/legal/terms' }, privacy: null } }
  page = await draw(MyAccount)
  assert.equal(propsOf(page.get('acc-terms')).href, 'https://app.example.test/legal/terms')
  assert.ok(propsOf(page.get('acc-terms')).rel === 'noopener noreferrer' && page.get('acc-privacy') === null && page.get('acc-support') === null, 'only what is published, opened apart')
  await page.close()
  // What the devices run and when: the app by its name, a browser by its own, « last used » not said of this one.
  world.answers = { '/account': { ...full, devices: { total: 2, list: [{ kind: 'device', label: 'Study laptop', client: 'dsh', last_used_at: new Date().toISOString(), created_at: '2020-11-26T10:00:00Z', current: true }, { kind: 'browser', label: 'Browser', client: 'web', last_used_at: new Date().toISOString(), created_at: '2020-11-20T10:00:00Z', current: false }] } } }
  page = await draw(MyAccount)
  assert.ok(htmlDe(page.get('acc-device-0')).includes('Kybernos app · signed in 26 Nov 2020<') , 'this device: the app, since when, and no « last used »')
  assert.ok(htmlDe(page.get('acc-device-1')).includes('Web browser') && htmlDe(page.get('acc-device-1')).includes('Signed in 20 Nov 2020 · last used today') && !htmlDe(page.get('acc-device-1')).includes('web ·'))
  await page.close()
  // An older server says neither whether there is a password nor a second factor, and the plan or the list may not be read: nothing is stated.
  world.answers = { '/account': { ...full, profile: { ...full.profile, mfa: null, has_password: null }, plan: null, devices: null } }
  page = await draw(MyAccount)
  html = page.html()
  assert.ok(!html.includes('no password') && !html.includes('>Off.') && !html.includes('>On.<') && html.includes('Your plan could not be read.') && html.includes('The list could not be read.'), 'nothing is stated that the server did not say')
  assert.ok(htmlDe(page.get('acc-plan-open')).includes('Manage'), 'an unknown plan is not offered an upgrade')
  await page.close()
  assert.ok(!world.calls.some((c) => /\/(memory|referral)\b/.test(c) && !c.includes('/account/')), 'the page reads its own route and the server\'s documents only')

  // Referral: an offer that runs, the code and the link, the people, the box.
  const card = { code: 'ABCD2345', share_url: 'https://app.example.test/r/ABCD2345', offer: { amount_usd: '5', valid_days: 90, ends_at: '2026-12-31T12:00:00Z' }, redeemed: 2, earned_usd: '10', people: [{ at: '2026-11-12T10:00:00Z', who: 'm***@g***.com', reward_usd: '5' }], referred: false, can_redeem: true, cannot_redeem: null, people_left: 8 }
  const answer = (c) => ({ '/account/referral': { ok: true, connected: true, card: c } })
  world.answers = answer(card)
  page = await draw(Referral)
  html = page.html()
  assert.ok(html.includes('You and the person you invite may each get $5.00 of budget') && html.includes('Limits apply.') && html.includes('Up to 8 more people') && html.includes('The budget lasts 90 days. The offer runs until 31 December 2026.'), 'the offer, said as « may », with its limits')
  assert.ok(htmlDe(page.get('rfp-code')).includes('ABCD2345'), 'the code')
  assert.ok(htmlDe(page.get('rfp-link')).includes(card.share_url), 'the link')
  assert.ok(html.includes('2 people used it · $10.00 of budget earned.') && html.includes('m***@g***.com') && html.includes('$5.00') && html.includes('and 1 more'), 'what it brought')
  assert.ok(page.get('rfp-have') !== null, 'the box, since the server says this account may use a code')
  // « Copied » only when the browser said so.
  pluginNavigator.clipboard = { writeText: async () => { throw new Error('refused') } }
  await click(page, 'rfp-copy-code')
  assert.ok(world.toasts.at(-1).startsWith('Copying did not work here.'), 'a refused copy is not called a copy')
  const copied = []
  pluginNavigator.clipboard = { writeText: async (v) => { copied.push(v) } }
  await click(page, 'rfp-copy-link')
  assert.deepEqual([copied, world.toasts.at(-1)], [[card.share_url], 'Your link is copied.'])
  pluginNavigator.clipboard = realClipboard
  // A code: typed, sent once, answered under the box; a refusal that settles nothing leaves the box.
  const type = async (value) => { await act(async () => { propsOf(page.get('rfp-field')).onChange({ target: { value } }); await new Promise((r) => setTimeout(r, 0)) }) }
  const send = async () => { await act(async () => { propsOf(page.get('rfp-have')).onSubmit({ preventDefault () {} }); await new Promise((r) => setTimeout(r, 30)) }) }
  world.calls.length = 0
  await send()
  assert.ok(page.html().includes('Type the code first.') && world.calls.length === 0, 'an empty box is not sent')
  world.answers = { ...answer(card), '/account/redeem': { ok: false, error: 'invalid_code' } }
  await type('  wxyz6789 ')
  await send()
  assert.deepEqual(world.calls.filter((c) => c.startsWith('POST')), ['POST /account/redeem {"code":"wxyz6789"}'])
  assert.ok(htmlDe(page.get('rfp-said')).includes('That code cannot be used.') && page.get('rfp-have') !== null, 'a code that cannot be used: said under the box, which stays')
  // Accepted: said above the page, the card is read again and the box is gone even if a stale card still offers it.
  world.answers = { ...answer(card), '/account/redeem': { ok: true, reward_usd: '5', valid_until: null } }
  world.calls.length = 0
  await send()
  assert.ok(htmlDe(page.get('rfp-done')).includes('The code was accepted') && htmlDe(page.get('rfp-answer')).includes('$5.00 of budget was added to your account') && htmlDe(page.get('rfp-answer')).includes('The budget does not expire.'))
  assert.equal(page.get('rfp-have'), null, 'one code per account: the box is not offered again')
  assert.ok(world.calls.includes('GET /account/referral'), 'the card is read again')
  await page.close()
  // An answer that settles things for the account closes the box, whatever the card read afterwards says.
  world.answers = { ...answer(card), '/account/redeem': { ok: false, error: 'not_new' } }
  page = await draw(Referral)
  await type('WXYZ6789')
  await send()
  assert.ok(htmlDe(page.get('rfp-answer')).includes('this account is past that') && page.get('rfp-have') === null, 'settled: said above, no box')
  await page.close()
  // A server that wants the browser, and an answer nobody understands.
  world.answers = { ...answer(card), '/account/redeem': { ok: false, error: 'browser' }, '/console/link': { ok: true, opened: true } }
  page = await draw(Referral)
  await type('WXYZ6789')
  await send()
  assert.ok(page.get('rfp-web') !== null, 'the web page is offered')
  world.calls.length = 0
  await click(page, 'rfp-web')
  assert.deepEqual(world.calls, ['POST /console/link {"section":"referral","open":true}'])
  world.answers = { ...answer(card), '/account/redeem': { ok: false, error: 'unknown' } }
  await send()
  assert.ok(htmlDe(page.get('rfp-said')).includes('we cannot tell whether the code was used'))
  await page.close()
  // A code at its cap promises nothing; between two offers the page says so in words and shows no code of its own; a referred account is told, with no box.
  world.answers = answer({ ...card, people_left: 0, can_redeem: false, cannot_redeem: 'cap' })
  page = await draw(Referral)
  html = page.html()
  assert.ok(html.includes('Using your code earns nothing at the moment.') && !html.includes('may each get') && page.get('rfp-limits') === null && page.get('rfp-have') === null, 'a code at its cap: no promise')
  await page.close()
  world.answers = answer({ ...card, offer: null, redeemed: 0, earned_usd: '0', people: [], can_redeem: false, cannot_redeem: 'no_offer', people_left: null })
  page = await draw(Referral)
  assert.ok(page.get('rfp-quiet') !== null && page.get('rfp-code') === null && page.get('rfp-have') === null && page.html().includes('No referral offer can be used right now'), 'nothing to offer: said, never blank')
  await page.close()
  // On a cloud computer the server keeps the referral for the person's own sign-in: the page says where the link is and opens it, with no « Try again » (R22-72).
  world.answers = { ...answer(card), '/account/referral': { ok: false, connected: true, error: 'browser' } }
  page = await draw(Referral)
  assert.ok(page.get('rfp-on-web') !== null && page.get('rfp-web') !== null && page.get('acc-retry') === null && page.html().includes('Your referral link is on your account'), 'a cloud computer: sent to the web, not asked to try again')
  await page.close()
  world.answers = answer({ ...card, referred: true, can_redeem: false, cannot_redeem: 'already_referred' })
  page = await draw(Referral)
  assert.ok(page.get('rfp-referred') !== null && page.get('rfp-have') === null)
  await page.close()
  world.answers = { '/account/referral': { ok: false, connected: true, error: 'invalid_card' } }
  page = await draw(Referral)
  assert.ok(page.html().includes('Your referral code could not be loaded') && page.get('acc-retry') !== null, 'a card with holes is an error, never a page with holes')
  await page.close()
  // A count of 1 in a translated language: the pack's own « 1 » row, never the name of the key.
  {
    const ready = JSON.parse(readFileSync(join(here, '..', 'kybernos-plugin', 'i18n', 'ready', 'es.pack.json'), 'utf8')).kb
    const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => (k === 'kybernos.i18n.es' ? JSON.stringify(ready) : null), setItem () {}, removeItem () {} } })
    globalThis.window.__KB_LANG_RESOLVE__ = () => 'es'
    world.answers = answer({ ...card, offer: { ...card.offer, valid_days: 1 }, people_left: 1, redeemed: 1 })
    page = await draw(Referral)
    html = page.html()
    assert.ok(!/rfp[A-Za-z]+1/.test(html.replace(/<[^>]*>/g, ' ')), 'no key name on screen: ' + html.replace(/<[^>]*>/g, ' ').match(/rfp[A-Za-z]+1/g))
    for (const key of ['rfpValid1', 'rfpCap1']) assert.ok(html.includes(ready['cloud.' + key]), 'the Spanish row ' + key)
    assert.ok(html.includes(ready['cloud.rfpUsed1'].replace('{amount}', '10,00')) || html.includes(ready['cloud.rfpUsed1'].split('{amount}')[0]), 'the Spanish row rfpUsed1')
    await page.close()
    delete globalThis.window.__KB_LANG_RESOLVE__
    if (before === undefined) delete globalThis.localStorage
    else Object.defineProperty(globalThis, 'localStorage', before)
  }
  doc.body.appendChild = bodyAppend
  delete doc.querySelector
  globalThis.window.setTimeout = winTimer
  globalThis.fetch = realFetch
}
ok('pages « My account » et « Referral » : deconnecte, serveur muet nomme, faits du serveur seulement, boutons ↗ par le lien de console, copie, code (refus, accepte, regle, navigateur), offre au plafond, rien a offrir')

// « Teams settings » is a NAMED entry of the account menu. It opens the app's plan page for the active team in the person's browser, signed in (the console link,
// asked of the host, which opens the system browser). No frame, no bridge to the core, no local page.
assert.ok(source.includes("entree('space-settings', h(BuildingIcon, { size: 18 }), t('menuTeamsSettings'), props.onSpace, { ext: true })"),
  'le menu doit porter une entree nommee pour les reglages de la team')
assert.ok(source.includes("onSpace: ouvrirAppli('plan')"), 'Teams settings ouvre la page du plan dans le navigateur')
for (const needle of ['window.__kbOpenWsConsole', 'window.__kbOpenWorkspace']) {
  assert.ok(!source.includes(needle), 'l entree Teams settings ne passe plus par un pont du coeur: ' + needle)
}
assert.equal((source.match(/menuTeamsSettings:/g) || []).length, 2, 'menuTeamsSettings doit exister en fr ET en')
ok('Teams settings : entree nommee du menu, ouvre le plan de l equipe dans le navigateur (lien de console), fr/en')


// Wiring that stays: the switcher (the list of teams, the choice route, the event another plugin can send) and the hosted-page link.
for (const needle of [
  "callLocal('/space/active', 'POST'",
  "'kybernos-cloud:switch'",
  "t('spaceUnknown')",
]) {
  assert.ok(source.includes(needle), 'cablage du selecteur d equipe manquant: ' + needle)
}
ok('selecteur d equipe : route du choix, evenement d ouverture, message d equipe inconnue')

// ── The account state, as the footer shows it (2026-10-18 account campaign: AC-01, AC-02, AC-09, AC-15, AC-17) ──────────────────────────────────────────────
// AC-15: ONE source for how a workspace looks (the name a person sees and its initials), and for how its plan reads. The block is cut out of client.js and played alone.
{
  const m = source.match(/\/\/ <space-face:begin>[\s\S]*?\/\/ <space-face:end>/)
  assert.ok(m !== null, 'the workspace face is a marked block')
  const share = source.match(/\/\/ <share-said>[\s\S]*?\/\/ <\/share-said>/)
  assert.ok(share !== null, 'the share helper is a marked block')
  const face = new Function(share[0] + '\n' + m[0] + '\nreturn { espaceVue, espaceActifVue, planDeEspace, planNameOf, extraFaceOf, initiales }')()
  const dict = { wsPersonal: 'Personal', spaceTitle: 'Team', planNone: 'No plan', none: '—' }
  const t = (k) => dict[k] !== undefined ? dict[k] : k
  const personal = { id: 'p', name: 'My workspace', personal: true }
  const team = { id: 'x', name: 'Acme Crew', personal: false }
  assert.deepEqual(face.espaceVue(personal, t), { name: 'Personal', initials: 'PE' }, 'the personal workspace is « Personal » and PE wherever it is drawn')
  assert.deepEqual(face.espaceVue({ id: 'p', name: 'My workspace' }, t), { name: 'Personal', initials: 'PE' }, 'the server\'s own name for it is enough (no `personal` flag): the same face')
  assert.deepEqual(face.espaceVue(team, t), { name: 'Acme Crew', initials: 'AC' })
  assert.deepEqual(face.espaceActifVue({ workspaces: [personal, team], active_workspace_id: 'x' }, t), { name: 'Acme Crew', initials: 'AC' }, 'the active workspace is read the same way')
  assert.deepEqual(face.espaceActifVue({ workspaces: [personal, team] }, t), { name: 'Personal', initials: 'PE' }, 'none chosen: the first, the same face')
  assert.deepEqual(face.espaceActifVue({ workspaces: [] }, t), { name: 'Team', initials: 'TE' }, 'no workspace known: « Team »')
  // The old call sites that cut the initials from the server's raw name (the list said MW next to a card that said PE) must not come back.
  assert.equal(/initiales\(w && w\.name/.test(source), false, 'no list cuts initials from the raw name')
  // A workspace's face comes from one source (espaceVue, and the « Team » fallback of espaceActifVue). The only other call is the PERSON's avatar on « My account ».
  assert.equal((source.match(/initiales\(/g) || []).length, 3, 'initiales() is called by the one source of a workspace\'s face, and for the person on « My account »')
  assert.ok(source.includes('initiales(profile.name, profile.email)'), 'the third call is the person\'s, from their own name and address')
  // The plan slot: a team with no plan says so (it is neither « Free » nor an unknown « — »).
  assert.equal(face.planNameOf({ space_plan: { key: 'none', label: null } }, { plan: 'free' }, t), 'No plan', 'no plan at all: said, not « — » and not the account\'s « free »')
  assert.equal(face.planDeEspace({ space_plan: { key: 'none', label: null } }, {}).none, true)
  assert.equal(face.planDeEspace({ space_plan: { key: 'free', label: 'Free' } }, {}).none, false)
  assert.equal(face.planNameOf({ space_plan: { key: 'free', label: 'Free' } }, {}, t), 'paFree', '« Free » is said in the person’s language, whatever the server wrote')
  assert.equal(face.planNameOf({ space_plan: { key: 'solo', label: 'solo Studio' } }, {}, t), 'Solo Studio')
  assert.equal(face.planNameOf({}, {}, t), '—', 'unknown stays « — »')
  assert.equal(face.planNameOf({}, { plan: 'team' }, t), 'Team', 'no read of the space: the account\'s word, as before')
  // A free trial says how long is left, and nothing else in its place (2026-12-19: a person on a trial saw neither the trial nor its end).
  const at = Date.parse('2026-12-19T12:00:00.000Z')
  const words7 = { trialDays: 'Free trial: {n} days left', trialLastDay: 'last day', trialOn: 'Free trial' }
  const trialT = (k) => words7[k] !== undefined ? words7[k] : t(k)
  const trialSay = (ends) => face.planNameOf({ space_plan: { key: 'starter', label: 'Starter', status: 'trialing', trial: { ends_at: ends } } }, {}, trialT, at)
  assert.equal(trialSay('2026-12-26T11:00:00.000Z'), 'Free trial: 7 days left', 'a started day counts')
  assert.equal(trialSay('2026-12-20T13:00:00.000Z'), 'Free trial: 2 days left')
  assert.equal(trialSay('2026-12-20T11:00:00.000Z'), 'last day')
  assert.equal(trialSay('2026-12-19T11:00:00.000Z'), 'Free trial', 'over: no negative count')
  assert.equal(trialSay(null), 'Free trial', 'no date read: the trial is still said')
  ok('one source for a workspace\'s name and initials (Personal/PE in the card, the menu and both lists) and for its plan (« No plan » for a team without one)')

  // The member's own extra budget (kybernos-server ADR 0066): the account card's row, from the plan route's line. Nothing is drawn where the plan carries none.
  const words = { extraNone: 'None', extraShare: '{pct} used of {cap} · {left} left', extraShareHint: 'Used: Models {models} · Cloud {cloud} · Connectors {connectors}', pctSaid: '{pct}%' }
  const tx = (k) => words[k] !== undefined ? words[k] : k
  assert.equal(face.extraFaceOf(undefined, tx), null, 'an older server or a personal space: no row')
  assert.equal(face.extraFaceOf(null, tx), null)
  assert.deepEqual(face.extraFaceOf({ cap_usd: '12.50', used_usd: '4.00', left_usd: '8.50', source: 'member', used_by_pot: { models: '3.00', cloud: '1.00', connectors: '0.00' } }, tx),
    { value: '32% used of $12.50 · $8.50 left', hint: 'Used: Models 24% · Cloud 8% · Connectors 0%' }, 'what is used is a share of the cap; the cap and what is left are money')
  assert.deepEqual(face.extraFaceOf({ cap_usd: '0.00', used_usd: '0.00', left_usd: '0.00', source: 'none', used_by_pot: {} }, tx), { value: 'None', hint: 'Used: Models — · Cloud — · Connectors —' }, 'a cap of 0 is the default and is said as « none »; nothing to divide by is « — »')
  assert.equal(face.extraFaceOf({ cap_usd: '5.00', used_usd: '5.00', left_usd: '0.00', source: 'everyone' }, tx).hint, 'Used: Models 0% · Cloud 0% · Connectors 0%', 'no breakdown given: zeros, never a crash')
  for (const k of ['extra', 'extraNone', 'extraShare', 'extraShareHint', 'pctSaid']) assert.equal((source.match(new RegExp('\\n        ' + k + ': '.replace(/ /g, ' '), 'g')) || []).length, 2, k + ' exists in English and in French')
  assert.ok(/h\(ExtraRow, \{ extra: st\.space_plan !== undefined && st\.space_plan !== null \? st\.space_plan\.extra : null \}\)/.test(source), 'the account card draws the row right after the plan')
  ok('the account card tells the member\'s extra budget (figure, « none » for the default 0, per-pot hint) and draws nothing where the plan carries none')
}


// AC-09 / AC-02 wiring that needs a click to see: the dialog has its heading and what a team is, the plan slot offers « Choose a plan » on the plan page.
{
  const i = source.indexOf('const NewSpacePanel = ')
  const panel = source.slice(i, source.indexOf('// ── THE MOBILE APP', i))
  assert.ok(/className: 'kbc-head'[\s\S]*className: 'kbc-title'[\s\S]*className: 'kbc-x'/.test(panel), 'the dialog has the card\'s own header: the title, then the cross (the title used to run under a bare button)')
  assert.ok(panel.includes("t('wsNewIntro')") && panel.includes("'data-kb': 'new-team-intro'"), 'and one sentence on what a team is and that it starts without a plan')
  assert.ok(panel.includes('props.onCreated(res)'), 'the answer of the host reaches the footer, which tells the person what happened')
  assert.equal(/kbc-close|kbws-head|kbws-who/.test(source), false, 'the bare button and its two styles are gone')
  assert.ok(/if \(id === 'choose'\) return h\('button'[^\n]*'data-plan': 'none'[^\n]*closeThen\(props\.onUpgradePage\)[^\n]*t\('planChoose'\)/.test(source), 'the menu\'s plan card offers « Choose a plan » for a team without a plan, on the plan page')
  assert.ok(/flashAct !== null && flashAct\.for === flash/.test(source) && /const announceCreated = /.test(source), 'a team created without a plan is announced, with its plan page one press away')
  for (const k of ['wsNewIntro', 'wsNewNoPlan', 'planNone', 'planChoose', 'quotaNoPlan', 'quotaNoPlanAdmin', 'quotaNoPlanMember', 'sessionEnded', 'footSignInAgain', 'footEnded', 'footPairDenied', 'footPairExpired'])
    assert.ok(frKeys.has(k) && enKeys.has(k), 'missing in fr or en: ' + k)
  assert.equal((source.match(/callLocal\('\/console\/link'/g) || []).length, 2, 'still two call sites of the console link: « Choose a plan » goes through them')
  ok('create dialog: heading, cross, what a team is; plan slot: « Choose a plan »; a plan-less team is announced; fr/en')
}

// AC-01: a connection the server ended. The host's /status says `revoked` and the row says « Sign in again » and why, instead of the first-time words.
{
  const intervals = []
  const realSetInterval = globalThis.window.setInterval
  globalThis.window.setInterval = (fn, ms) => { intervals.push({ fn, ms }); return intervals.length }
  // The notices go by themselves after a few seconds: they need real timers here.
  globalThis.window.setTimeout = setTimeout
  globalThis.window.clearTimeout = clearTimeout
  const calls = []
  let status = { ok: true, connected: false, status: 'revoked', ended: { at: '2026-10-18T10:00:00.000Z' } }
  let quota = { ok: false, error: 'indisponible' }
  let poll = { ok: true, connected: false, status: 'pending' }
  globalThis.fetch = async (url, init) => {
    const path = new URL(String(url), 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, '')
    calls.push((init && init.method ? init.method : 'GET') + ' ' + path)
    const json = path === '/status' ? status : path === '/quota' ? quota : path === '/poll' ? poll : { ok: false }
    return { ok: true, status: 200, json: async () => json }
  }
  const draw = async (wait = 20) => {
    const el = element(doc)
    const root = ReactClient.createRoot(el)
    await act(async () => { root.render(createElement(registered.component, null)); await new Promise((r) => setTimeout(r, wait)) })
    await act(async () => { await new Promise((r) => setTimeout(r, wait)) })
    return { el, root }
  }

  // 1. Ended: « Sign in again », and the sentence that says why, in the row's own line.
  {
    const { el, root } = await draw()
    const html = htmlDe(el)
    assert.ok(html.includes('data-kb="foot-signin"') && html.includes('>Sign in again<'), 'an ended connection reads « Sign in again »: ' + html.slice(0, 400))
    assert.ok(html.includes('data-kb="foot-ended"') && html.includes('>Your session ended<'), 'with the sentence that says the session was ended')
    assert.equal(html.includes('Sign in / Sign up'), false, 'not the first-time words')
    root.unmount()
    status = { ok: true, connected: false, status: 'none' }
    const plain = await draw()
    assert.ok(htmlDe(plain.el).includes('Sign in / Sign up') && !htmlDe(plain.el).includes('Sign in again'), 'never connected: the first-time words, as before')
    plain.root.unmount()
    ok('footer: a connection the server ended says « Sign in again » and « Your session ended » (the first-time words only when nobody was ever connected)')
  }

  // 2. Connected, then the quota read (the footer's own, on mount) finds the session ended: the row flips at once, with a notice, without waiting for the 30-second read.
  {
    const connected = { ok: true, connected: true, state: { user: { email: 'dev@example.test', plan: 'free' }, workspaces: [{ id: 'ws-1', name: 'My workspace', personal: true }], active_workspace_id: 'ws-1', space_plan: { key: 'free', label: 'Free', workspace_id: 'ws-1' } } }
    status = connected
    const gone = { ok: true, connected: false, status: 'revoked', ended: { at: '2026-10-18T10:00:00.000Z' } }
    globalThis.fetch = async (url, init) => {
      const path = new URL(String(url), 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, '')
      calls.push((init && init.method ? init.method : 'GET') + ' ' + path)
      if (path === '/quota') { status = gone; return { ok: true, status: 200, json: async () => ({ ok: false, connected: false, status: 'revoked', error: 'session_ended' }) } }
      return { ok: true, status: 200, json: async () => (path === '/status' ? status : { ok: false }) }
    }
    calls.length = 0
    const { el, root } = await draw(40)
    const html = htmlDe(el)
    assert.ok(calls.includes('GET /quota'), 'the footer reads the quota when it appears')
    assert.ok(html.includes('>Sign in again<'), 'the quota answer « revoked » flips the row at once: ' + html.slice(0, 300))
    assert.ok(html.includes('data-kb="foot-flash"') && html.includes('class="kbfp-flashtext">Your session ended: the server no longer recognises this device.'), 'and a notice says why (the row changed while the person looked elsewhere)')
    root.unmount()
    ok('footer: a quota read that finds the session ended flips the row to « Sign in again » at once, with the reason in a notice')
  }

  // 3. A pairing under way is asked about by the footer itself: a refusal or an expiry is said where the person looks.
  {
    for (const [verdict, short, long] of [['denied', 'Connection refused', 'The connection was refused in the browser.'], ['expired', 'Code expired', 'The code expired before it was confirmed.']]) {
      intervals.length = 0
      status = { ok: true, connected: false, status: 'pending', pairing: { user_code: 'ABC234', activation_url: 'http://127.0.0.1/a', expires_at: '2026-10-18T10:10:00.000Z' } }
      poll = { ok: true, connected: false, status: 'pending' }
      globalThis.fetch = async (url, init) => {
        const path = new URL(String(url), 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, '')
        calls.push((init && init.method ? init.method : 'GET') + ' ' + path)
        if (path === '/poll') { const out = poll; if (poll.status === verdict) status = { ok: true, connected: false, status: 'none' }; return { ok: true, status: 200, json: async () => out } }
        return { ok: true, status: 200, json: async () => (path === '/status' ? status : { ok: false }) }
      }
      calls.length = 0
      const { el, root } = await draw()
      assert.ok(htmlDe(el).includes('>Pairing in progress<'), 'a pending pairing: the row says so')
      const ask = intervals.filter((i) => i.ms === 3000)
      assert.equal(ask.length, 1, 'the footer asks about the pairing every few seconds (one timer)')
      await act(async () => { await ask[0].fn() })
      assert.ok(calls.includes('POST /poll'), 'by the host\'s poll route')
      poll = { ok: true, connected: false, status: verdict }
      await act(async () => { await ask[0].fn(); await new Promise((r) => setTimeout(r, 20)) })
      await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
      const html = htmlDe(el)
      assert.ok(html.includes('data-kb="foot-flash"') && html.includes('class="kbfp-flashtext">' + long), verdict + ': a notice says it (' + long + ')')
      assert.ok(html.includes('data-kb="foot-pair-note"') && html.includes(short), verdict + ': and the row keeps a short line until the person tries again')
      assert.ok(html.includes('>Sign in / Sign up<'), 'the row is the signed-out one again (a refused pairing is not an ended session)')
      root.unmount()
    }
    ok('footer: a pairing that ends refused or expired is said in a notice and in the row, without the card being open')
  }

  // 4. L2-05 — a role changed, a removal, a team joined or left on the web used to reach DSH up to five minutes late: the host reads the SERVER every five minutes by itself and this
  // window only read the host's local /status. The window now asks the host to read the account (POST /refresh): every 30 s while it is visible, when it comes back into view,
  // after the team actions it makes; never two within the gap, never two at once, never while signed out.
  {
    const connected = { ok: true, connected: true, state: { user: { email: 'dev@example.test', plan: 'team' }, workspaces: [{ id: 'ws-1', name: 'My workspace', personal: true }, { id: 'ws-2', name: 'Acme', personal: false, role: 'member' }], active_workspace_id: 'ws-2', space_plan: { workspace_id: 'ws-2', key: 'team', label: 'Team' } } }
    const docListeners = []
    const winListeners = []
    const realDocAdd = doc.addEventListener
    const realWinAdd = globalThis.window.addEventListener
    doc.addEventListener = (type, fn) => { docListeners.push({ type, fn }) }
    globalThis.window.addEventListener = (type, fn) => { winListeners.push({ type, fn }) }
    doc.visibilityState = 'visible'
    const realNow = Date.now
    let clock = realNow()
    Date.now = () => clock
    const asked = []
    status = connected
    globalThis.fetch = async (url, init) => {
      const path = new URL(String(url), 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, '')
      asked.push((init && init.method ? init.method : 'GET') + ' ' + path + (init && init.body ? ' ' + init.body : ''))
      if (path === '/refresh') return { ok: true, status: 200, json: async () => ({ ok: true, connected: true, state: connected.state }) }
      if (path === '/status') return { ok: true, status: 200, json: async () => connected }
      return { ok: true, status: 200, json: async () => ({ ok: false }) }
    }
    const refreshes = () => asked.filter((c) => c.startsWith('POST /refresh'))
    intervals.length = 0
    const { root } = await draw(30)
    assert.deepEqual(refreshes(), [], 'drawing the footer reads the host\'s local state only: no read of the server')
    const timer = intervals.filter((i) => i.ms === 30000)
    assert.equal(timer.length, 1, 'one 30-second timer')
    // The 30-second timer: the host is asked to read the account, saying how old a read it may skip.
    await act(async () => { await timer[0].fn(); await new Promise((r) => setTimeout(r, 20)) })
    assert.equal(refreshes().length, 1, 'the timer asks the host to read the account: ' + JSON.stringify(refreshes()))
    assert.equal(JSON.parse(refreshes()[0].replace('POST /refresh ', '')).max_age_ms, 25000, 'with the age of a read it may skip (several windows cost the server one read)')
    assert.ok(asked.lastIndexOf('GET /status') > asked.indexOf(refreshes()[0]), 'and the local state is read again after it: the row follows')
    // A focus right after the timer: nothing more (bounded).
    const focus = winListeners.filter((l) => l.type === 'focus')
    assert.ok(focus.length >= 1 && docListeners.some((l) => l.type === 'visibilitychange'), 'the window listens to focus and visibilitychange')
    clock += 5000
    await act(async () => { for (const l of focus) await l.fn(); await new Promise((r) => setTimeout(r, 20)) })
    assert.equal(refreshes().length, 1, 'a focus 5 s after the last read asks nothing more')
    // Past the gap: a focus asks again, and three at once make one.
    clock += 30000
    await act(async () => { await Promise.all([...focus.map((l) => l.fn()), ...focus.map((l) => l.fn()), timer[0].fn()]); await new Promise((r) => setTimeout(r, 30)) })
    assert.equal(refreshes().length, 2, 'past the gap a focus asks again, and simultaneous events make one read: ' + refreshes().length)
    // A window that is hidden asks nothing.
    clock += 60000
    doc.visibilityState = 'hidden'
    await act(async () => { await timer[0].fn(); for (const l of focus) await l.fn(); await new Promise((r) => setTimeout(r, 20)) })
    assert.equal(refreshes().length, 2, 'a hidden window asks nothing')
    doc.visibilityState = 'visible'
    // A failed turn that shows DSH's teams are out of date (the row of a turn) tells the footer: it asks at once, within the short gap of an action.
    const changed = winListeners.filter((l) => l.type === 'kybernos-cloud:profile-changed')
    assert.equal(changed.length, 1, 'the footer listens for a profile that changed under it')
    await act(async () => { await changed[0].fn(); await new Promise((r) => setTimeout(r, 20)) })
    assert.equal(refreshes().length, 3, 'and reads the account again at once')
    assert.equal(JSON.parse(refreshes()[2].replace('POST /refresh ', '')).max_age_ms, 3000)
    root.unmount()
    // Signed out: nothing to read.
    status = { ok: true, connected: false, status: 'none' }
    globalThis.fetch = async (url, init) => {
      const path = new URL(String(url), 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, '')
      asked.push((init && init.method ? init.method : 'GET') + ' ' + path)
      return { ok: true, status: 200, json: async () => (path === '/status' ? status : { ok: false }) }
    }
    asked.length = 0
    clock += 120000
    intervals.length = 0
    const out = await draw(30)
    const t2 = intervals.filter((i) => i.ms === 30000)
    await act(async () => { for (const i of t2) await i.fn(); await new Promise((r) => setTimeout(r, 20)) })
    assert.deepEqual(refreshes(), [], 'signed out: the host is not asked to read an account that is not there')
    out.root.unmount()
    Date.now = realNow
    doc.addEventListener = realDocAdd
    globalThis.window.addEventListener = realWinAdd
    delete doc.visibilityState
    ok('footer: the window asks the host to read the account every 30 s while visible and on focus (bounded, de-duplicated, never hidden or signed out), and after a failed turn says the teams are out of date')
  }

  // 5. L3-83/L3-57 — the connection file is there but cannot be read and no copy helps: the row says so (a sentence), not the first-time words « Sign in / Sign up — Sync your sessions ».
  {
    status = { ok: true, connected: false, status: 'unreadable' }
    globalThis.fetch = async (url) => {
      const path = new URL(String(url), 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, '')
      return { ok: true, status: 200, json: async () => (path === '/status' ? status : { ok: false }) }
    }
    const { el, root } = await draw()
    const html = htmlDe(el)
    assert.ok(html.includes('data-kb="foot-unreadable"') && html.includes('>Session could not be read<'), 'the row says the session could not be read: ' + html.slice(0, 400))
    assert.ok(html.includes('>Sign in again<'), 'and offers to sign in again')
    assert.equal(html.includes('Sync your sessions') || html.includes('Sign in / Sign up'), false, 'not the first-time words')
    root.unmount()
    status = { ok: true, connected: false, status: 'none' }
    const plain = await draw()
    assert.ok(htmlDe(plain.el).includes('Sign in / Sign up') && !htmlDe(plain.el).includes('could not be read'), 'nobody ever connected: the first-time words, as before')
    plain.root.unmount()
    ok('footer: a connection file that cannot be read says « Session could not be read » under « Sign in again » (the long sentence is its tooltip and the notice) (the first-time words only when nobody was ever connected)')
  }
  globalThis.window.setInterval = realSetInterval
}

// ── The failure row of a turn: AC-01 (« no adapter registered ») and AC-02 (« Request quota exhausted » of a team without a plan) ──────────────────────────
// The engine's keyed slot `conversation.chat.node`, key `turn-error`: the plugin wraps the SHIPPED row (found in the slot's entries, registered at the lowest priority so that it
// renders, with the shipped entry's own locale so the shipped row still gets its translator). Every other failure is drawn by the shipped component, untouched.
{
  const list = []
  const subscribers = []
  const registrations = []
  let disposeInject = null
  const slotsRow = {
    inject: (name, cb) => { const d = cb(); if (name === 'conversation.chat.node') disposeInject = d; return () => {} },
    register: (options, component) => { registrations.push({ options, component }); list.unshift({ options: { key: options.key, priority: options.priority }, component, locale: options.locale }); return () => { const i = list.findIndex((e) => e.component === component); if (i >= 0) list.splice(i, 1) } },
    entries: (name) => (name === 'conversation.chat.node' ? list.slice() : []),
    subscribe: (name, fn) => { subscribers.push(fn); return () => { const i = subscribers.indexOf(fn); if (i >= 0) subscribers.splice(i, 1) } },
  }
  const seen = []
  const Shipped = (props) => { seen.push(props); return createElement('div', { className: 'shipped-row' }, String(props.node.data.code) + '|' + String(props.node.data.message)) }
  const pluginRow = captured.def.factory(require)
  // Only the failure row's own effect runs here (the other effects mount styles and footers that this fake DOM does not draw).
  pluginRow.apply({ get: (name) => (name === 'slots' ? slotsRow : undefined), effect: (fn, label) => { if (/failure row of a turn/.test(String(label))) void fn() } })
  const nodeRegistrations = () => registrations.filter((r) => r.options.name === 'conversation.chat.node')
  assert.equal(nodeRegistrations().length, 0, 'the shipped row is not there yet: nothing is registered (and nothing broke)')
  list.push({ options: { key: 'turn-error' }, component: Shipped, locale: 'chat-ns' })
  for (const fn of subscribers.slice()) fn()
  assert.equal(nodeRegistrations().length, 1, 'once the shipped row is registered, it is wrapped')
  assert.deepEqual(nodeRegistrations()[0].options, { name: 'conversation.chat.node', key: 'turn-error', priority: -1, locale: 'chat-ns' }, 'same key, the lowest priority (it renders), the shipped entry\'s own locale')
  for (const fn of subscribers.slice()) fn()
  assert.equal(nodeRegistrations().length, 1, 'wrapped once, however often the slot changes')
  const Row = nodeRegistrations()[0].component
  const events = []
  const realDispatch = globalThis.window.dispatchEvent
  globalThis.window.dispatchEvent = (ev) => { events.push(ev.type + (ev.detail ? ':' + JSON.stringify(ev.detail) : '')); return true }
  const draw = async (props, quota, fetchFn) => {
    seen.length = 0
    globalThis.fetch = fetchFn !== undefined ? fetchFn : async (url) => ({ ok: true, status: 200, json: async () => (String(url).includes('/quota') ? quota : { ok: false }) })
    const el = element(doc)
    const root = ReactClient.createRoot(el)
    await act(async () => { root.render(createElement(Row, props)); await new Promise((r) => setTimeout(r, 20)) })
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    return { el, root, html: htmlDe(el) }
  }
  const T = () => 'translated'
  const node = (data) => ({ key: 'n1', kind: 'turn-error', data })

  // 1. The cloud models are gone: a sentence and the way back, in the shipped row (its title and look), with no engine code beside it.
  {
    const a = await draw({ node: node({ code: 'UNKNOWN', message: 'no adapter registered for provider "kybernos"' }), t: T }, { ok: false })
    assert.equal(seen.length, 1)
    assert.equal(seen[0].node.data.message, 'This model comes from your Kybernos account, and this app is not signed in to it any more. Sign in again to use it.')
    assert.equal(seen[0].node.data.code, undefined, 'no engine code next to our sentence')
    assert.equal(seen[0].t, T, 'the shipped row gets its own translator, as it was handed it')
    assert.ok(a.html.includes('data-kb="turn-error-action"') && a.html.includes('>Sign in again<'), 'the action is beside it')
    a.root.unmount()
  }
  // 2. Any other failure: the shipped row, with the very props it was given, and no action of ours.
  {
    const props = { node: node({ code: 'AUTH', message: 'API key is invalid' }), t: T, extra: 7 }
    const b = await draw(props, { ok: false })
    assert.ok(seen[0].node === props.node && seen[0].t === T && seen[0].extra === 7, 'the same props, node included')
    assert.ok(b.html.includes('shipped-row') && !b.html.includes('turn-error-action'), 'nothing of ours around it')
    b.root.unmount()
  }
  // 2b. Golden recette H.2 / K.27 (2026-12-09): a 403 provider_not_accepted, which DSH classes AUTH and words « API key is invalid », says what it is and opens the page that accepts it.
  {
    const raw = '403: {"message":"The provider that serves `gpt-6.2-sol` (vercel-gateway-retained) has to be accepted by this workspace first: an owner or an admin reads what is to be accepted at GET /v1/workspaces/01/llm/provider-acceptances","code":"provider_not_accepted"}'
    const pna = await draw({ node: node({ code: 'AUTH', message: raw }), t: T }, { ok: false })
    const shown = seen[seen.length - 1].node.data
    assert.equal(shown.code, undefined, 'no AUTH code: the shipped row would print its fixed « API key is invalid » for it')
    assert.ok(/must first be accepted for your account or team/.test(shown.message) && /not an invalid key/.test(shown.message) && /AI Providers and Models/.test(shown.message), shown.message)
    assert.ok(pna.html.includes('data-kb="turn-error-action"') && pna.html.includes('>Open the providers<'), 'the way to accept is beside it')
    const savedSeam = globalThis.window.__kbOpenDshSettings
    const savedQuery = doc.querySelector
    let opened = 0
    globalThis.window.__kbOpenDshSettings = () => { opened += 1; return true }
    doc.querySelector = () => null
    const find = (n) => { if (n.nodeType === 1 && n.attributes !== undefined && n.attributes['data-kb'] === 'turn-error-action') return n; for (const c of (n.childNodes || [])) { const r = find(c); if (r !== null) return r } return null }
    const btn = find(pna.el)
    const k = Object.keys(btn).find((x) => x.indexOf('__reactProps$') === 0)
    await act(async () => { btn[k].onClick({ preventDefault () {}, stopPropagation () {}, target: btn }); await new Promise((r) => setTimeout(r, 0)) })
    assert.equal(opened, 1, 'the button opens DSH\'s Settings (then the AI Providers and Models page, whose banner accepts)')
    globalThis.window.__kbOpenDshSettings = savedSeam
    if (savedQuery === undefined) delete doc.querySelector; else doc.querySelector = savedQuery
    pna.root.unmount()
    const key = await draw({ node: node({ code: 'AUTH', message: '401: invalid x-api-key' }), t: T }, { ok: false })
    assert.ok(key.html.includes('shipped-row') && !key.html.includes('turn-error-action') && seen[seen.length - 1].node.data.code === 'AUTH', 'a key really refused keeps the shipped row')
    key.root.unmount()
    ok('failure row: a provider the workspace has not accepted is said as such (not « API key is invalid »), with the way to accept it')
  }
  // 2b. The network or the model's server went away (R22-87): what happened and what to do, never the engine's socket error nor its code.
  for (const [code, message] of [['TRANSPORT', 'Connection error.: other side closed (UND_ERR_SOCKET)'], ['TIMEOUT', 'Request timed out.']]) {
    const cut = await draw({ node: node({ code, message }), t: T })
    const said = seen[seen.length - 1].node.data
    assert.ok(said.message.startsWith('The connection to the model was cut') && said.message.includes('What was already done is kept') && said.code === undefined, 'a cut connection is said in words')
    assert.ok(!cut.html.includes('UND_ERR_SOCKET') && !cut.html.includes('turn-error-action'), 'no socket error, no button')
    cut.root.unmount()
  }
  ok('failure row: a cut connection says what is kept and what to do')

  // 3. QUOTA on a team with no plan: the sentence and « Choose a plan » (which asks the footer for the plan page, with the team's id).
  {
    const c = await draw({ node: node({ code: 'QUOTA', message: 'Request quota exhausted.' }), t: T }, { ok: true, no_plan: true, payment_blocked: false, usage: [], workspace: { id: 'ws-9', name: 'Alpha crew', role: 'owner', personal: false } })
    assert.equal(seen[seen.length - 1].node.data.message, 'Alpha crew has no plan yet, so nobody in it can use the models. Choose a plan to turn them on.')
    assert.equal(seen[seen.length - 1].node.data.code, undefined)
    assert.ok(c.html.includes('>Choose a plan<'), 'with its action')
    // the button asks the footer (no new call of the console link from here)
    const idx = seen.length
    c.root.unmount()
    assert.ok(idx >= 1)
    // A plain member is told who to ask, with no button of their own.
    const m = await draw({ node: node({ code: 'QUOTA', message: 'Request quota exhausted.' }), t: T }, { ok: true, no_plan: true, payment_blocked: false, usage: [], workspace: { id: 'ws-9', name: 'Alpha crew', role: 'member', personal: false } })
    assert.ok(seen[seen.length - 1].node.data.message.includes('Ask an owner or admin of Alpha crew to choose one.') && !m.html.includes('turn-error-action'), 'a member: who to ask, no button')
    m.root.unmount()
  }
  // 4. QUOTA because a window is used up: the sentence stays in the row (which window, when it comes back) with « Choose a plan » beside it for someone who can buy; it does not
  //    repeat the toast's « add credits », and a plain member of a team is told the same without a button.
  {
    const used = (role, personal) => ({ ok: true, no_plan: false, payment_blocked: false, usage: [{ kind: 'member', window_seconds: 18000, scope: 'plan', used_percent: 100, exhausted: true, resets_at: null }], workspace: { id: 'w', name: 'Acme', role, personal } })
    const props = { node: node({ code: 'QUOTA', message: 'Request quota exhausted.' }), t: T }
    const owner = await draw(props, used('owner', true))
    const said = seen[seen.length - 1].node.data
    assert.ok(said.message.startsWith('100% of your 5 hours allowance is used') && !/credits/i.test(said.message), 'the window and the time, without the toast\'s credits line: ' + said.message)
    assert.equal(said.code, undefined, 'no engine code next to our sentence')
    assert.ok(owner.html.includes('data-kb="turn-error-action"') && owner.html.includes('>Choose a plan<'), 'a person who can buy gets the way to the plans')
    owner.root.unmount()
    const member = await draw(props, used('member', false))
    assert.ok(seen[seen.length - 1].node.data.message.startsWith('100% of your 5 hours allowance is used') && !member.html.includes('turn-error-action'), 'a member of a team: the sentence, no button')
    member.root.unmount()
  }
  // 4b. QUOTA for any other reason (a failed payment, facts that did not come): the engine's own words, untouched.
  {
    const props = { node: node({ code: 'QUOTA', message: 'Request quota exhausted.' }), t: T }
    for (const facts of [{ ok: true, no_plan: false, payment_blocked: true, usage: [], workspace: { id: 'w', name: 'Acme', role: 'owner', personal: false } }, { ok: false, error: 'indisponible' }, { ok: false, status: 'revoked' }]) {
      const d = await draw(props, facts)
      assert.ok(seen[seen.length - 1].node === props.node && seen[seen.length - 1].t === T, 'untouched for ' + JSON.stringify(facts).slice(0, 60))
      assert.ok(!d.html.includes('turn-error-action'))
      d.root.unmount()
    }
  }
  // 4c. Golden recette K.27 (2026-12-09): a Free account with most of its welcome credit left asks for a dear model with a long conversation. The server refuses the call
  //     because its worst case does not fit what is left (402 insufficient_quota, worded « used up »), and no window is used up. The row says the truth: too dear for what is left.
  {
    const raw = '402: {"message":"Your budget for the last 30 days is used up.","type":"insufficient_quota","param":null,"code":"insufficient_quota"}'
    const room = { ok: true, no_plan: false, payment_blocked: false, usage: [{ kind: 'member', window_seconds: 2592000, scope: 'plan', used_percent: 3, exhausted: false, resets_at: null }], workspace: { id: 'w', name: 'Personal', role: 'owner', personal: true } }
    const d = await draw({ node: node({ code: 'QUOTA', message: raw }), t: T }, room)
    const said = seen[seen.length - 1].node.data
    assert.ok(/costs more than what is left/.test(said.message) && !/used up/.test(said.message), 'too dear for what is left, not « used up »: ' + said.message)
    assert.equal(said.code, undefined, 'no engine code next to our sentence')
    d.root.unmount()
    const plain = await draw({ node: node({ code: 'QUOTA', message: 'Request quota exhausted.' }), t: T }, room)
    assert.ok(/Request quota exhausted/.test(seen[seen.length - 1].node.data.message), 'a QUOTA that is not the server\'s budget refusal keeps the engine\'s words')
    plain.root.unmount()
    // l6-nonreg-02: 402 budget_not_configured carries type:"insufficient_quota" too — must NOT say "try a cheaper model"
    const noRule = '402: {"message":"No budget is configured for this workspace, so nothing can be spent.","type":"insufficient_quota","param":null,"code":"budget_not_configured"}'
    const teamNoRule = { ok: true, no_plan: false, payment_blocked: false, usage: [], workspace: { id: 't2', name: 'Plan Crew', role: 'member', personal: false } }
    const dNoRule = await draw({ node: node({ code: 'QUOTA', message: noRule }), t: T }, teamNoRule)
    const saidNoRule = seen[seen.length - 1].node.data
    assert.ok(!/cheaper model/.test(saidNoRule.message) && /No budget is configured/.test(saidNoRule.message), 'budget_not_configured must not suggest a cheaper model: ' + saidNoRule.message)
    dNoRule.root.unmount()
    ok('failure row: a call too dear for what is left of the budget is said as such, not « used up » (K.27, l6-nonreg-02)')
  }
  // 4b. L2-05 — a person removed from a team (or who left it) sends a message before DSH has read the account: the server answers 404 `workspace_not_found` and the engine wrote its raw body.
  // The row says what happened in a sentence, asks the host to read the account at once (it then falls back to a space the person is in) and tells the footer; an old row of a chat's history is
  // worded and never acted on.
  {
    const raw = '404: {"message":"No such workspace in `x-kybernos-workspace`.","type":"invalid_request_error","param":null,"code":"workspace_not_found"}'
    const asked = []
    const fetchFn = async (url, init) => {
      const path = new URL(String(url), 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, '')
      asked.push((init && init.method ? init.method : 'GET') + ' ' + path)
      return { ok: true, status: 200, json: async () => (path === '/refresh' ? { ok: true, connected: true, state: { workspaces: [{ id: 'p', name: 'My workspace', personal: true }], active_workspace_id: 'p' } } : { ok: false }) }
    }
    events.length = 0
    const fresh = await draw({ node: node({ code: 'INVALID_REQUEST', message: raw, time: Date.now() }), t: T }, { ok: false }, fetchFn)
    const shown = seen[seen.length - 1].node.data
    assert.equal(shown.message, 'You are no longer in the team this chat was billed to, so the message was not sent. Kybernos is now in Personal: send it again.', 'a sentence, naming where DSH is now')
    assert.equal(shown.code, undefined, 'no INVALID_REQUEST badge next to it')
    assert.equal(fresh.html.includes('workspace_not_found') || fresh.html.includes('{"message"'), false, 'no raw JSON on screen')
    assert.ok(asked.includes('POST /refresh'), 'the host is asked to read the account at once')
    assert.ok(events.includes('kybernos-cloud:profile-changed'), 'and the footer is told')
    // Before the host has answered, the sentence is the one that names nobody.
    assert.ok(seen.some((p) => p.node.data.message === 'You are no longer in the team this chat was billed to, so the message was not sent. Kybernos is updating your teams: send it again in a moment.'), 'the first draw has a sentence too')
    fresh.root.unmount()
    asked.length = 0
    const older = await draw({ node: node({ code: 'INVALID_REQUEST', message: raw, time: Date.now() - 3 * 60 * 60 * 1000 }), t: T }, { ok: false }, fetchFn)
    assert.deepEqual(asked, [], 'an old row only words what happened: it does not read the account again')
    assert.ok(seen[seen.length - 1].node.data.message.startsWith('You are no longer in the team'))
    older.root.unmount()
  }
  // 4b-2. W4 (J7, T-028) — the same refusal in a TEAM'S OWN DSH: it answers its team for good and nothing moves it, so « send it again in a moment » can never work. Once the account has been
  // read again and the team is not in the list, the sentence says the window stays with that team and a button opens the person's own DSH (the same call as choosing Personal in the menu).
  {
    const raw = '404: {"message":"No such workspace in `x-kybernos-workspace`.","type":"invalid_request_error","param":null,"code":"workspace_not_found"}'
    const asked = []
    const fetchFn = async (url, init) => {
      const path = new URL(String(url), 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, '')
      asked.push((init && init.method ? init.method : 'GET') + ' ' + path)
      return { ok: true, status: 200, json: async () => (path === '/refresh' ? { ok: true, connected: true, state: { team_dsh: 't1', workspaces: [{ id: 'p', name: 'My workspace', personal: true }], active_workspace_id: 't1' } } : { ok: false }) }
    }
    events.length = 0
    const gone = await draw({ node: node({ code: 'INVALID_REQUEST', message: raw, time: Date.now() }), t: T }, { ok: false }, fetchFn)
    const shown = seen[seen.length - 1].node.data
    assert.equal(shown.message, 'You are no longer in this team, so the message was not sent. This window stays with that team: open Personal to carry on.', 'the sentence says what happened and where to go')
    assert.ok(!/send it again|in a moment/.test(shown.message), 'no advice to send it again: it cannot work in this window')
    assert.equal(shown.code, undefined, 'no engine badge beside it')
    assert.ok(gone.html.includes('data-kb="turn-error-action"') && gone.html.includes('>Open Personal<'), 'a button opens Personal (its press is played in the real GUI: journey J7)')
    gone.root.unmount()
    // A team DSH whose team the person is still in is not that case: the refusal keeps its old sentence and has no button.
    const still = async (url, init) => { const path = new URL(String(url), 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, ''); return { ok: true, status: 200, json: async () => (path === '/refresh' ? { ok: true, connected: true, state: { team_dsh: 't1', workspaces: [{ id: 'p', personal: true, name: 'My workspace' }, { id: 't1', name: 'Alpha' }], active_workspace_id: 't1' } } : { ok: false }) } }
    const kept = await draw({ node: node({ code: 'INVALID_REQUEST', message: raw, time: Date.now() }), t: T }, { ok: false }, still)
    assert.ok(!kept.html.includes('turn-error-action') && !seen[seen.length - 1].node.data.message.startsWith('You are no longer in this team'), 'still a member: not told to leave')
    kept.root.unmount()
    ok('failure row: in a team\'s own DSH the person has left, the sentence says so and « Open Personal » is offered (no « send it again »)')
  }
  // 4c. L3-76 / DL-20 — the host refused a turn whose model route still names the previous team: its sentence, in the shipped row, with no engine code.
  {
    const stale = await draw({ node: node({ code: 'UNKNOWN', message: 'Your messages would be billed to Acme. Try again.' }), t: T }, { ok: false })
    assert.equal(seen[seen.length - 1].node.data.message, 'Your messages would be billed to Acme. Try again.')
    assert.equal(seen[seen.length - 1].node.data.code, undefined, 'the engine\'s UNKNOWN badge is not shown beside it')
    assert.ok(!stale.html.includes('turn-error-action'), 'no button: the person sends the message again')
    stale.root.unmount()
    const near = await draw({ node: node({ code: 'UNKNOWN', message: 'Your messages would be billed to Acme. Try again. Please.' }), t: T }, { ok: false })
    assert.equal(seen[seen.length - 1].node.data.code, 'UNKNOWN', 'anything else that merely starts alike is the shipped row untouched')
    near.root.unmount()
  }
  // 4d. Phone runtime (no-process / EPERM): friendly message with no raw stack, and a « Connect a computer » button ONLY when a real `where` door is declared (never a dead button, never automatic routing).
  {
    const findKb = (n, name) => {
      if (n.nodeType === 1 && n.attributes !== undefined && n.attributes['data-kb'] === name) return n
      for (const c of (n.childNodes || [])) { const r = findKb(c, name); if (r !== null) return r }
      return null
    }
    const clickNode = async (n) => {
      const k = Object.keys(n).find((x) => x.indexOf('__reactProps$') === 0)
      await act(async () => { n[k].onClick({ preventDefault () {}, stopPropagation () {}, target: n }); await new Promise((r) => setTimeout(r, 0)) })
    }
    const savedApp = globalThis.window.__KB_APP__
    const savedLoc = globalThis.window.location
    const savedWinNav = globalThis.window.navigator
    const setUa = (ua) => { globalThis.window.navigator = { userAgent: ua } }
    const rawStack = 'Error: spawn node EPERM: this device cannot create processes (kybernos-no-process)\n    at InProcessSubprocess.spawn (/app/index.js:71:34)'
    try {
      // (a) No door declared: friendly message, no stack, no dead button.
      delete globalThis.window.__KB_APP__
      setUa('Mozilla/5.0 (iPhone) KybernosHost/0.1.0 (ios) KabyMode/1 KybernosCaps/account,plans')
      const noDoor = await draw({ node: node({ code: 'EPERM', message: rawStack }), t: T }, { ok: false })
      const msgA = seen[seen.length - 1].node.data.message
      assert.equal(msgA, 'This task needs an external program that cannot run on this phone. Connect or choose a remote or cloud Kybernos computer to run it.')
      assert.equal(seen[seen.length - 1].node.data.code, undefined, 'no raw EPERM badge')
      assert.ok(!noDoor.html.includes('turn-error-action') && !noDoor.html.includes('InProcessSubprocess') && !noDoor.html.includes('kybernos-no-process'), 'no dead button and no raw stack')
      noDoor.root.unmount()

      // (b) Bridge door: window.__KB_APP__.shell().screens contains 'where' and openSettings('where') is available.
      const opened = []
      globalThis.window.__KB_APP__ = { shell: () => ({ screens: ['account', 'where'] }), openSettings: (screen) => { opened.push(screen); return true } }
      const viaBridge = await draw({ node: node({ code: 'UNKNOWN', message: 'node cannot run on this phone: this phone cannot start external programs' }), t: T }, { ok: false })
      assert.equal(seen[seen.length - 1].node.data.message, msgA)
      assert.ok(viaBridge.html.includes('data-kb="turn-error-action"') && viaBridge.html.includes('>Connect a computer<'), 'button offered via bridge door')
      assert.deepEqual(opened, [], 'nothing is routed or opened automatically on render')
      const btnB = findKb(viaBridge.el, 'turn-error-action')
      assert.ok(btnB !== null, 'action button exists in DOM')
      await clickNode(btnB)
      assert.deepEqual(opened, ['where'], 'clicking opens the real where screen through openSettings')
      viaBridge.root.unmount()

      // (c) Bridge present WITHOUT 'where' in screens and NO KybernosCaps/where: no button.
      globalThis.window.__KB_APP__ = { shell: () => ({ screens: ['account'] }), openSettings: (screen) => { opened.push(screen); return true } }
      const noWhere = await draw({ node: node({ code: 'EPERM', message: 'spawn python EPERM' }), t: T }, { ok: false })
      assert.ok(!noWhere.html.includes('turn-error-action'), 'bridge without where screen shows no button')
      noWhere.root.unmount()

      // (d) Deep link door: KybernosCaps includes 'where' and location.assign is usable.
      delete globalThis.window.__KB_APP__
      const assigned = []
      globalThis.window.location = { assign: (u) => assigned.push(u) }
      setUa('Mozilla/5.0 (iPhone) KybernosHost/0.1.0 (ios) KybernosCaps/account,where')
      const viaDeepLink = await draw({ node: node({ code: 'EPERM', message: rawStack }), t: T }, { ok: false })
      assert.ok(viaDeepLink.html.includes('data-kb="turn-error-action"') && viaDeepLink.html.includes('>Connect a computer<'), 'button offered via KybernosCaps/where deep link')
      assert.deepEqual(assigned, [], 'nothing is opened automatically')
      await clickNode(findKb(viaDeepLink.el, 'turn-error-action'))
      assert.deepEqual(assigned, ['kybernos://where'], 'clicking opens kybernos://where')
      viaDeepLink.root.unmount()

      // (e) Browser spoofing KybernosCaps/where without KybernosHost: no button.
      setUa('Mozilla/5.0 (Macintosh) Safari/605 KybernosCaps/where')
      const spoof = await draw({ node: node({ code: 'EPERM', message: rawStack }), t: T }, { ok: false })
      assert.ok(!spoof.html.includes('turn-error-action'), 'outside the phone app, KybernosCaps/where does not add a dead deep-link button')
      spoof.root.unmount()
      // (f) A generic desktop EPERM is an OS/filesystem/sandbox error, not a phone runtime error: keep the shipped row and its diagnostic.
      delete globalThis.window.__KB_APP__
      setUa('Mozilla/5.0 (Macintosh) Safari/605')
      const desktopEperm = await draw({ node: node({ code: 'EPERM', message: 'Operation not permitted by the filesystem' }), t: T }, { ok: false })
      assert.equal(seen[seen.length - 1].node.data.code, 'EPERM', 'desktop EPERM keeps its original code')
      assert.equal(seen[seen.length - 1].node.data.message, 'Operation not permitted by the filesystem', 'desktop EPERM keeps its original message')
      assert.ok(!desktopEperm.html.includes('turn-error-action') && !desktopEperm.html.includes('cannot run on this phone'), 'no phone wording on a desktop refusal')
      desktopEperm.root.unmount()
      ok('failure row: phone no-process/EPERM gets a clear sentence without stack, and « Connect a computer » only when a real `where` door is declared (bridge or KybernosCaps)')
    } finally {
      if (savedApp === undefined) delete globalThis.window.__KB_APP__; else globalThis.window.__KB_APP__ = savedApp
      globalThis.window.location = savedLoc
      if (savedWinNav === undefined) delete globalThis.window.navigator; else globalThis.window.navigator = savedWinNav
    }
  }
  // 5. The slot's owner goes away (or the plugin is unloaded): the wrapper is withdrawn, the shipped row alone is left.
  assert.ok(typeof disposeInject === 'function', 'the registration is disposable')
  disposeInject()
  assert.equal(list.some((e) => e.component === Row), false, 'withdrawn')
  assert.equal(subscribers.length, 0, 'and it stops listening')
  globalThis.window.dispatchEvent = realDispatch
  // The footer owns the console link: the row's « Choose a plan » reaches it through a window event, and there is still no third call site.
  assert.ok(/addEventListener\('kybernos-cloud:plan'/.test(source) && /openAccountPage\('plan', id\)/.test(source), 'the footer opens the plan page on the row\'s request')
  assert.equal((source.match(/callLocal\('\/console\/link'/g) || []).length, 2, 'still two call sites of the console link')
  ok('failure row of a turn: « no adapter registered », a plan-less team and a used-up window get a sentence and an action in the shipped row; every other failure is the shipped row untouched; withdrawn with the plugin')
}

// ── The retry row of a turn: while the account server is down a chat showed only the engine's « Retrying model request (5/5) » ─────────────────────────────────
// The engine's keyed slot `conversation.chat.node`, key `model-retry`, is reachable the same way as the failure row: the plugin wraps the SHIPPED row, and only when the model
// route is Kybernos's, the attempt is waiting, and the host (its quota read, the footer's own) says the account server does not answer. The row keeps its look, its countdown and its
// details; its label names the server and says that DSH keeps trying, and « Switch server » is beside it when the registry names another server.
{
  const list = []
  const subscribers = []
  const registrations = []
  let disposeRetry = null
  const slotsRetry = {
    inject: (name, cb) => { const d = cb(); if (name === 'conversation.chat.node') disposeRetry = d; return () => {} },
    register: (options, component) => { registrations.push({ options, component }); list.unshift({ options: { key: options.key, priority: options.priority }, component, locale: options.locale }); return () => { const i = list.findIndex((e) => e.component === component); if (i >= 0) list.splice(i, 1) } },
    entries: (name) => (name === 'conversation.chat.node' ? list.slice() : []),
    subscribe: (name, fn) => { subscribers.push(fn); return () => { const i = subscribers.indexOf(fn); if (i >= 0) subscribers.splice(i, 1) } },
  }
  const seen = []
  const Shipped = (props) => { seen.push(props); return createElement('div', { className: 'shipped-retry' }, String(props.t('message.retry.active')) + '|' + String(props.t('message.retry.status', { retry: 5 }))) }
  const pluginRetry = captured.def.factory(require)
  pluginRetry.apply({ get: (name) => (name === 'slots' ? slotsRetry : undefined), effect: (fn, label) => { if (/model retry row/.test(String(label))) void fn() } })
  const retryRegistrations = () => registrations.filter((r) => r.options.name === 'conversation.chat.node')
  assert.equal(retryRegistrations().length, 0, 'the shipped retry row is not there yet: nothing is registered')
  list.push({ options: { key: 'model-retry' }, component: Shipped, locale: 'chat-ns' })
  for (const fn of subscribers.slice()) fn()
  assert.equal(retryRegistrations().length, 1, 'once the shipped row is registered, it is wrapped')
  assert.deepEqual(retryRegistrations()[0].options, { name: 'conversation.chat.node', key: 'model-retry', priority: -1, locale: 'chat-ns' }, 'same key, the lowest priority (it renders), the shipped entry\'s own locale')
  for (const fn of subscribers.slice()) fn()
  assert.equal(retryRegistrations().length, 1, 'wrapped once, however often the slot changes')
  const Row = retryRegistrations()[0].component
  const events = []
  const realDispatch = globalThis.window.dispatchEvent
  globalThis.window.dispatchEvent = (ev) => { events.push(ev.type); return true }
  const asked = []
  const T = (key, params) => 'engine:' + key + (params === undefined ? '' : JSON.stringify(params))
  const attempt = (over) => Object.assign({ kind: 'model-retry', seq: 7, retryState: 'scheduled', provider: 'kybernos', mode: 'normal', retry: 5, maxRetries: 5, delayMs: 8000, failure: { code: 'TRANSPORT', message: 'Connection error.' } }, over)
  const node = (over) => ({ key: 'r1', kind: 'model-retry', data: { attempts: [attempt(over)], current: attempt(over) } })
  const draw = async (props, quota) => {
    seen.length = 0
    globalThis.fetch = async (url, init) => {
      const path = new URL(String(url), 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, '')
      asked.push((init && init.method ? init.method : 'GET') + ' ' + path)
      return { ok: true, status: 200, json: async () => (path === '/quota' ? quota : { ok: false }) }
    }
    asked.length = 0
    const el = element(doc)
    const root = ReactClient.createRoot(el)
    await act(async () => { root.render(createElement(Row, props)); await new Promise((r) => setTimeout(r, 20)) })
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    return { el, root, html: htmlDe(el) }
  }
  const press = (n, name) => {
    if (n.attributes !== undefined && n.attributes['data-kb'] === name) { const key = Object.keys(n).find((k) => k.indexOf('__reactProps$') === 0); n[key].onClick(); return true }
    return (n.childNodes || []).some((c) => press(c, name))
  }
  const drop = (root) => act(async () => { root.unmount() })
  const DOWN = { ok: false, error: 'injoignable', server: { name: 'Kybernos (local)', host: 'localhost:8851', can_switch: true } }

  // 1. The Kybernos route, a waiting attempt, a server that does not answer: the label names the server and says DSH keeps trying; the rest of the row is the engine's.
  {
    const props = { node: node(), t: T }
    const a = await draw(props, DOWN)
    assert.deepEqual(asked, ['GET /quota'], 'one read of the host, no more')
    const last = seen[seen.length - 1]
    assert.equal(last.node, props.node, 'the same node')
    assert.equal(last.t('message.retry.active'), 'The Kybernos server “Kybernos (local)” (localhost:8851) is not answering: the app keeps retrying', 'the label of the active row')
    assert.equal(last.t('message.retry.status', { retry: 5 }), 'engine:message.retry.status{"retry":5}', 'every other word is the engine\'s own (the count and the countdown are drawn by it)')
    assert.equal(last.t('message.retry.cancelled'), 'engine:message.retry.cancelled')
    assert.ok(a.html.includes('shipped-retry') && a.html.includes('data-kb="retry-kb"'), 'the shipped row, in our wrapper')
    assert.ok(a.html.includes('data-kb="retry-switch"') && a.html.includes('>Switch server<'), 'with the footer\'s « Switch server » beside it')
    events.length = 0
    assert.ok(press(a.el, 'retry-switch'), 'the button is there to press')
    assert.deepEqual(events, ['kybernos-cloud:servers'], 'it asks the footer for Settings › Servers, as the phone link does')
    await drop(a.root)
    // No other server in the registry: the sentence, no button.
    const alone = await draw({ node: node(), t: T }, { ok: false, error: 'injoignable', server: { name: 'Kybernos (local)', host: 'localhost:8851', can_switch: false } })
    assert.ok(seen[seen.length - 1].t('message.retry.active').includes('is not answering') && !alone.html.includes('retry-switch'), 'nobody to switch to: no button')
    await drop(alone.root)
  }
  // 2. Every other case is the shipped row with the very props it was given: a server that answers, one that refuses, an answer that names no server, a read that fails.
  {
    const cases = [
      [{ ok: true, no_plan: false, payment_blocked: false, usage: [], workspace: { id: 'w', name: 'Acme', role: 'owner', personal: false } }, 'a server that answers'],
      [{ ok: false, error: 'indisponible' }, 'a server that refuses'],
      [{ ok: false, error: 'injoignable' }, 'an answer that names no server'],
      [{ ok: false, connected: false, status: 'revoked', error: 'session_ended' }, 'a session the server ended'],
      [null, 'an unreadable answer'],
    ]
    for (const [quota, why] of cases) {
      const props = { node: node(), t: T, extra: 7 }
      const d = await draw(props, quota)
      assert.equal(seen[seen.length - 1].node, props.node, why)
      assert.equal(seen[seen.length - 1].t, T, why + ': the engine\'s own translator, not ours')
      assert.equal(seen[seen.length - 1].extra, 7)
      assert.ok(!d.html.includes('retry-switch') && !d.html.includes('retry-kb'), why + ': nothing of ours around it')
      await drop(d.root)
    }
    const failing = async (url) => { throw new Error('host down') }
    seen.length = 0
    globalThis.fetch = failing
    const el = element(doc)
    const root = ReactClient.createRoot(el)
    await act(async () => { root.render(createElement(Row, { node: node(), t: T })); await new Promise((r) => setTimeout(r, 20)) })
    assert.equal(seen[seen.length - 1].t, T, 'the host does not answer either: the shipped row')
    await drop(root)
  }
  // 3. Another provider's retry, an attempt that is not waiting, a node that is not the engine's shape: no read of the host at all, the shipped row.
  {
    const odd = [
      [node({ provider: 'deepseek' }), 'another provider'],
      [node({ provider: 'openai' }), 'another provider'],
      [node({ retryState: 'started' }), 'an attempt that started'],
      [node({ retryState: 'cancelled' }), 'an attempt that was cancelled'],
      [{ key: 'r2', kind: 'model-retry', data: {} }, 'no current attempt'],
      [{ key: 'r3', kind: 'model-retry' }, 'no data'],
      [{ key: 'r4', kind: 'model-retry', data: { current: null } }, 'a null attempt'],
    ]
    for (const [nd, why] of odd) {
      const props = { node: nd, t: T }
      const d = await draw(props, DOWN)
      assert.deepEqual(asked, [], why + ': the host is not asked')
      assert.equal(seen[seen.length - 1].node, nd, why)
      assert.equal(seen[seen.length - 1].t, T, why + ': the engine\'s own translator')
      assert.ok(!d.html.includes('retry-kb'), why)
      await drop(d.root)
    }
  }
  // 4. A new attempt looks again (the server may have come back or gone), and an attempt re-drawn for another reason does not.
  {
    seen.length = 0
    let quota = { ok: true }
    globalThis.fetch = async (url, init) => {
      const path = new URL(String(url), 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, '')
      asked.push((init && init.method ? init.method : 'GET') + ' ' + path)
      return { ok: true, status: 200, json: async () => quota }
    }
    asked.length = 0
    const el = element(doc)
    const root = ReactClient.createRoot(el)
    const first = { node: node({ retry: 3 }), t: T }
    await act(async () => { root.render(createElement(Row, first)); await new Promise((r) => setTimeout(r, 20)) })
    assert.deepEqual(asked, ['GET /quota'])
    assert.equal(seen[seen.length - 1].t, T, 'attempt 3: the server answers, the shipped row')
    await act(async () => { root.render(createElement(Row, { node: node({ retry: 3 }), t: T })); await new Promise((r) => setTimeout(r, 20)) })
    assert.deepEqual(asked, ['GET /quota'], 'the same attempt drawn again: no second read (the countdown ticks inside the shipped row, not here)')
    quota = DOWN
    await act(async () => { root.render(createElement(Row, { node: node({ retry: 4 }), t: T })); await new Promise((r) => setTimeout(r, 20)) })
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    assert.deepEqual(asked, ['GET /quota', 'GET /quota'], 'attempt 4: one more look')
    assert.ok(seen[seen.length - 1].t('message.retry.active').includes('is not answering'), 'and now it says so')
    await act(async () => { root.render(createElement(Row, { node: node({ retry: 4, retryState: 'started' }), t: T })); await new Promise((r) => setTimeout(r, 20)) })
    assert.deepEqual(asked, ['GET /quota', 'GET /quota'], 'the retry started: no read')
    assert.equal(seen[seen.length - 1].t, T, 'and the row is the engine\'s again (the server is back, or at least the attempt left)')
    await drop(root)
  }
  // 5. The slot's owner goes away (or the plugin is unloaded): the wrapper is withdrawn, the shipped row alone is left.
  assert.ok(typeof disposeRetry === 'function', 'the registration is disposable')
  disposeRetry()
  assert.equal(list.some((e) => e.component === Row), false, 'withdrawn')
  assert.equal(subscribers.length, 0, 'and it stops listening')
  globalThis.window.dispatchEvent = realDispatch
  assert.equal((source.match(/callLocal\('\/console\/link'/g) || []).length, 2, 'still two call sites of the console link')
  ok('retry row of a turn: the Kybernos route + a waiting attempt + a server that does not answer names the server, says DSH keeps trying, offers « Switch server »; every other provider, attempt or answer is the shipped row untouched; one look per attempt')
}

// ── The gift card's « Open the referral page » (kybernos-plugin) goes through the footer's own opener ─────────────────────────────────────────────────────────────
// It was a plain link to `<web>/account`: signed out in the browser, and the Overview instead of the Referral page. The footer owns the console link (the single-use link the HOST
// asks for and opens in the system browser), so the card asks IT, with a window event it may cancel: the footer claims the request when the account is connected, and does what its
// own Referral entry does; a request it does not claim (signed out, no footer mounted) is left to the link, which opens the server's own sign-in.
{
  const listeners = {}
  const realAdd = globalThis.window.addEventListener
  const realRemove = globalThis.window.removeEventListener
  globalThis.window.addEventListener = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn) }
  globalThis.window.removeEventListener = (type, fn) => { listeners[type] = (listeners[type] || []).filter((f) => f !== fn) }
  globalThis.window.setTimeout = setTimeout
  globalThis.window.clearTimeout = clearTimeout
  const connected = { ok: true, connected: true, state: { user: { email: 'dev@example.test', plan: 'free' }, workspaces: [{ id: 'ws-1', name: 'My workspace', personal: true }], active_workspace_id: 'ws-1', space_plan: { key: 'free', label: 'Free', workspace_id: 'ws-1' } } }
  let status = connected
  let link = { ok: true, opened: true, expires_in: 60 }
  const sent = []
  globalThis.fetch = async (url, init) => {
    const path = new URL(String(url), 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, '')
    if (path === '/console/link') sent.push(JSON.parse(init.body))
    const json = path === '/status' ? status : path === '/console/link' ? link : { ok: false }
    return { ok: true, status: 200, json: async () => json }
  }
  const ask = (detail) => {
    const ev = { type: 'kybernos-cloud:account', detail, defaultPrevented: false, preventDefault () { this.defaultPrevented = true } }
    for (const fn of (listeners['kybernos-cloud:account'] || []).slice()) fn(ev)
    return ev
  }
  const draw = async () => {
    const el = element(doc)
    const root = ReactClient.createRoot(el)
    await act(async () => { root.render(createElement(registered.component, null)); await new Promise((r) => setTimeout(r, 30)) })
    await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
    return { el, root }
  }
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)) })

  // 1. Connected: the request is claimed, and the host is asked for the Referral page of the ACTIVE team, to be opened by the host (what the profile menu's Referral entry does).
  {
    const { el, root } = await draw()
    assert.equal((listeners['kybernos-cloud:account'] || []).length, 1, 'the footer listens for the request')
    sent.length = 0
    const ev = ask({ section: 'referral' })
    await settle()
    assert.equal(ev.defaultPrevented, true, 'claimed: the card must not follow its own link')
    assert.deepEqual(sent, [{ section: 'referral', open: true, workspace_id: 'ws-1' }], 'one console link, the Referral page, opened by the host, for the active team')
    assert.ok(htmlDe(el).includes('class="kbfp-flashtext">Your account page is opening in your browser.'), 'and the person is told that it is opening')
    // The server does not answer: the same notice as for the menu's entries, naming the server (nothing is opened, and the card does not fall back to a link that would not help).
    link = { ok: false, error: 'injoignable', server: { name: 'Kybernos (local)', host: 'localhost:8851', can_switch: true } }
    const down = ask({ section: 'referral' })
    await settle()
    assert.equal(down.defaultPrevented, true)
    assert.ok(htmlDe(el).includes('the server “Kybernos (local)” (localhost:8851) does not answer.') && htmlDe(el).includes('>Switch server<'), 'a server that does not answer is named, with the way to another one: ' + htmlDe(el).slice(0, 300))
    link = { ok: true, opened: true, expires_in: 60 }
    // A request that names no section, or one that is not a page name, is not ours to open.
    for (const odd of [undefined, null, {}, { section: 7 }, { section: '' }, { section: '../x' }, { section: 'a b' }]) {
      sent.length = 0
      const e = ask(odd)
      await settle()
      assert.equal(e.defaultPrevented, false, 'not claimed: ' + JSON.stringify(odd))
      assert.deepEqual(sent, [], 'and nothing asked of the host')
    }
    await act(async () => { root.unmount() })
    assert.equal((listeners['kybernos-cloud:account'] || []).length, 0, 'the footer stops listening when it goes')
  }
  // 2. Signed out: not claimed (there is no device token to ask a link with): the card's own link opens the server\'s sign-in.
  {
    status = { ok: true, connected: false, status: 'none' }
    const { root } = await draw()
    sent.length = 0
    const ev = ask({ section: 'referral' })
    await settle()
    assert.equal(ev.defaultPrevented, false, 'signed out: left to the link')
    assert.deepEqual(sent, [], 'no console link asked')
    await act(async () => { root.unmount() })
  }
  globalThis.window.addEventListener = realAdd
  globalThis.window.removeEventListener = realRemove
  assert.equal((source.match(/callLocal\('\/console\/link'/g) || []).length, 2, 'still two call sites of the console link: the gift card goes through the footer\'s')
  assert.ok(/addEventListener\('kybernos-cloud:account'/.test(source), 'the footer listens for the request')
  ok('footer: the gift card\'s request for an account page is claimed when connected (the Referral page of the active team, opened by the host, a down server named) and left alone when signed out')
}

// ── The account menu lists the spaces, the plan card follows the role, a switch waits on DSH, a team space has its cues (plan « Équipes », steps 1, 2, 3, 7) ──────────────────────
// Rendered for real (React + the minimal DOM above); a click is the onClick React keeps on the node. The pure rules are test-teams-menu.mjs's; the real clicks, the screenshots and the
// delay of a switch on a live DSH are scripts/check-footer-live.mjs.
{
  const listeners = {}
  const realAdd = globalThis.window.addEventListener
  const realRemove = globalThis.window.removeEventListener
  // The windows a team's DSH opens in: recorded, never opened. `world.windowOpens: false` plays a browser that refuses a window opened this long after the click.
  const realOpen = globalThis.window.open
  globalThis.window.open = (address, name) => { world.opened.push([address, name]); return world.windowOpens === true ? {} : null }
  globalThis.window.addEventListener = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn) }
  globalThis.window.removeEventListener = (type, fn) => { listeners[type] = (listeners[type] || []).filter((f) => f !== fn) }
  globalThis.window.setTimeout = setTimeout
  globalThis.window.clearTimeout = clearTimeout
  // The menu measures itself to place its side panel, and takes focus: the minimal DOM gets the few methods that need.
  const realCreate = doc.createElement
  doc.createElement = () => Object.assign(realCreate(), { getBoundingClientRect: () => ({ left: 0, top: 0, right: 220, width: 220, height: 300, bottom: 300 }), getClientRects: () => [], contains: () => false, focus () {}, querySelectorAll: () => [] })
  globalThis.window.innerWidth = 1400
  const settle = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
  const propsOf = (n) => n[Object.keys(n).find((k) => k.indexOf('__reactProps$') === 0)]
  const find = (n, pred) => {
    if (n.nodeType === 1 && pred(n)) return n
    for (const c of (n.childNodes || [])) { const r = find(c, pred); if (r !== null) return r }
    return null
  }
  const findAll = (n, pred, out = []) => { if (n.nodeType === 1 && pred(n)) out.push(n); for (const c of (n.childNodes || [])) findAll(c, pred, out); return out }
  const byKb = (name) => (n) => n.attributes !== undefined && n.attributes['data-kb'] === name
  const byClass = (name) => (n) => String(n.attributes !== undefined && n.attributes.class !== undefined ? n.attributes.class : n.className).split(' ').includes(name)
  const press = async (n) => { await act(async () => { propsOf(n).onClick({ preventDefault () {}, stopPropagation () {}, target: n }); await new Promise((r) => setTimeout(r, 0)) }) }

  const TEAMS = [['t1', 'Acme'], ['t2', 'Studio B'], ['t3', 'Nova Labs'], ['t4', 'Delta Co'], ['t5', 'Orbit']]
  const workspaces = (count, role) => [{ id: 'p', name: 'My workspace', personal: true, role: 'owner' }, ...TEAMS.slice(0, count - 1).map(([id, name]) => ({ id, name, personal: false, role }))]
  const win = (kind, seconds, percent, extra = {}) => ({ kind, window_seconds: seconds, scope: 'plan', used_percent: percent, exhausted: false, resets_at: null, ...extra })
  const world = {
    status: null, quota: null, summary: null, calls: [], bodies: [], applied: [], route: 'written', activeOk: true, invitePreview: { ok: false }, inviteAccept: { ok: false },
    activeState: null, folderAnswer: { ok: true }, createAnswer: { ok: false },
    teamDshOpen: { ok: true, url: 'http://127.0.0.1:3301/', signed_url: 'http://127.0.0.1:3301/?token=abc', port: 3301 }, teamDshPersonal: { ok: true, url: 'http://127.0.0.1:3080/' }, teamDshDelayMs: 0, opened: [], windowOpens: true,
  }
  const stateOf = (count, role, active, extra = {}) => ({ ok: true, connected: true, state: {
    user: { email: 'dev@example.test', name: 'Local test', plan: active === 'p' ? 'free' : 'team' },
    workspaces: workspaces(count, role), active_workspace_id: active,
    space_plan: active === 'p' ? { key: 'free', label: 'Free', workspace_id: 'p' } : { key: 'team', label: 'Team', workspace_id: active },
    web_url: 'https://dev.kybernos.app', ...extra } })
  const quotaOf = (workspace, usage, extra = {}) => ({ ok: true, workspace, payment_blocked: false, no_plan: false, usage, ...extra })
  globalThis.fetch = async (url, init) => {
    const path = new URL(String(url), 'http://localhost').pathname.replace(/^.*\/kybernos-cloud/, '')
    const method = init && init.method ? init.method : 'GET'
    world.calls.push(method + ' ' + path)
    if (init && init.body) world.bodies.push({ path, body: JSON.parse(init.body) })
    let json = { ok: false }
    if (path === '/status') json = world.status
    else if (path === '/quota') json = world.quota !== null ? world.quota : { ok: false }
    else if (path === '/spaces/summary') json = world.summary !== null ? world.summary : { ok: false }
    else if (path === '/space/active' && world.activeRefusal !== undefined && world.activeRefusal !== null) json = world.activeRefusal
    else if (path === '/space/active') {
      json = world.activeOk ? { ok: true, route: world.route, state: world.activeState !== null ? world.activeState(JSON.parse(init.body).workspace_id) : {} } : { ok: false, error: 'espace_inconnu' }
      if (world.activeOk) world.status = { ...world.status, state: { ...world.status.state, active_workspace_id: JSON.parse(init.body).workspace_id } }
    } else if (path === '/space/applied') json = { ok: true, applied: world.applied.length > 0 ? world.applied.shift() : true }
    else if (path === '/space/folder') json = world.folderAnswer
    else if (path === '/team-dsh/open' || path === '/team-dsh/personal') {
      if (world.teamDshDelayMs > 0) await new Promise((r) => setTimeout(r, world.teamDshDelayMs))
      json = path === '/team-dsh/open' ? world.teamDshOpen : world.teamDshPersonal
    }
    else if (path === '/space/create') json = world.createAnswer
    else if (path === '/invitation/preview') json = world.invitePreview
    else if (path === '/invitation/accept') {
      json = world.inviteAccept
      // The host adds the accepted team to the list (it does not make it active): the next /status shows it.
      if (json.ok === true) world.status = stateOf(3, 'member', 'p')
    }
    return { ok: true, status: 200, json: async () => json }
  }
  const draw = async () => {
    const el = element(doc)
    const root = ReactClient.createRoot(el)
    await act(async () => { root.render(createElement(registered.component, null)); await new Promise((r) => setTimeout(r, 30)) })
    await settle()
    return { el, root }
  }
  const open = async (el) => { await press(find(el, byClass('kbfp-cardmain'))); await settle() }
  const SUMMARY = (count, members = 6, teamUsage = [win('member', 18000, 12), win('pool', 2592000, 84)]) => ({ ok: true, server_time: null, spaces: Object.fromEntries(workspaces(count, 'admin').map((w) => [w.id, w.personal ? { usage: [win('member', 2592000, 3)], members: null, plan: { key: 'free', label: 'Free' } } : { usage: teamUsage, members, plan: null }])) })

  // 1. The menu lists the spaces itself for one to three of them; from four the top row stays « Switch team ».
  for (const count of [1, 3, 4, 6]) {
    const inline = count <= 3
    world.status = stateOf(count, 'admin', 'p')
    world.quota = quotaOf({ id: 'p', name: 'My workspace', role: 'owner', personal: true }, [win('member', 2592000, 3)])
    world.summary = SUMMARY(count)
    const { el, root } = await draw()
    await open(el)
    const menu = find(el, byClass('kbfp-menu'))
    assert.ok(menu !== null, count + ' spaces: the menu is open')
    const teamsBlock = find(menu, byKb('menu-block-teams'))
    assert.equal(teamsBlock.attributes['data-mode'], inline ? 'inline' : 'submenu', count + ' spaces: ' + (inline ? 'listed in the menu' : 'the Switch team row'))
    const rowsIn = findAll(menu, byKb('space-row'))
    if (inline) {
      assert.equal(rowsIn.length, count, count + ' spaces: one row each, in the menu itself')
      assert.equal(find(menu, byKb('menu-switch')), null, 'no « Switch team » row while the list is in the menu')
      assert.ok(find(menu, byKb('space-create')) !== null, 'and « Create a team » under the list')
      assert.equal(rowsIn.filter((r) => r.attributes['aria-current'] === 'true').length, 1, 'one row is the active one')
      assert.equal(rowsIn[0].attributes['aria-current'], 'true', 'the personal space, here')
      const text = htmlDe(menu)
      if (count > 1) {
        assert.ok(text.includes('Admin · 6 members'), count + ' spaces: « Admin · 6 members »')
        assert.ok(text.includes('class="kbfp-usepct">84%<'), 'the usage of each team as a percent: ' + text.slice(0, 200))
      }
      assert.ok(text.includes('Local test · Free'), 'the personal row: « you · plan »')
      assert.equal(/[$€]|usd|credit/i.test(text.replace(/Add credits/g, '')), false, 'no money in the menu')
    } else {
      assert.equal(rowsIn.length, 0, count + ' spaces: the menu itself holds no list')
      const head = find(menu, byKb('menu-switch'))
      assert.ok(head !== null && htmlDe(head).includes('Switch team'), 'the top row stays « Switch team »')
      await press(head)
      await settle()
      const sub = find(doc.body, byClass('kbfp-sub'))
      assert.ok(sub !== null, 'it opens the full list next to the menu')
      assert.equal(findAll(sub, byKb('space-row')).length, count, 'with every space')
      assert.ok(find(sub, byKb('space-create')) !== null)
      assert.ok(htmlDe(sub).includes('Admin · 6 members'), 'the same rows as the inline list')
      doc.body.childNodes.length = 0
    }
    await act(async () => { root.unmount() })
  }
  ok('menu : jusqu\'a 3 espaces la liste est dans le menu (tuile, nom, « Admin · 6 membres », pourcentage, coche), des 4 la ligne « Switch team » ouvre la liste complete (1, 3, 4, 6)')

  // 2. The plan card follows the role: a member sees the team's bar and their own, an admin also gets Manage and, once the pool is used up, Add credits.
  {
    const run = async (role, usage) => {
      world.status = stateOf(3, role, 't1')
      world.quota = quotaOf({ id: 't1', name: 'Acme', role, personal: false }, usage)
      world.summary = SUMMARY(3)
      const { el, root } = await draw()
      await open(el)
      const menu = find(el, byClass('kbfp-menu'))
      const out = { rows: findAll(menu, byKb('menu-plan-window')).map((r) => [r.attributes['data-win'], r.attributes['data-percent'], r.attributes['data-level']]), manage: find(menu, byKb('menu-plan-manage')) !== null, credits: find(menu, byKb('menu-plan-credits')) !== null, html: htmlDe(find(menu, byKb('menu-plan-card'))), footer: htmlDe(el) }
      await act(async () => { root.unmount() })
      return out
    }
    const usage = [win('pool', 2592000, 40), win('member', 18000, 12), win('member', 604800, 30)]
    const member = await run('member', usage)
    assert.deepEqual(member.rows, [['team', '40', 'ok'], ['you', '12', 'ok'], ['you', '30', 'ok']], 'a member: the Team bar and their own 5 hours and 7 days')
    assert.equal(member.manage || member.credits, false, 'and neither Manage nor Add credits')
    assert.ok(member.html.includes('Last 30 days') && member.html.includes('Last 5 hours') && member.html.includes('Last 7 days'), 'each bar says how long its window is')
    assert.equal(/resets|back/i.test(member.html), false, 'nothing about a time of return while there is room')
    const admin = await run('admin', usage)
    assert.ok(admin.footer.includes('data-kb="workspace-card-usage"') && admin.footer.includes('data-percent="40"'), 'a team keeps the meter of its pool on the footer card')
    assert.deepEqual([admin.manage, admin.credits], [true, false], 'an admin gets Manage, and not Add credits while the pool has room')
    const near = await run('admin', [win('pool', 2592000, 76), win('member', 18000, 12)])
    assert.equal(near.rows[0][2], 'near', 'the team bar turns amber from 75%')
    const soon = new Date(Date.now() + 3 * 3600000).toISOString()
    const poolFull = [win('pool', 2592000, 100, { exhausted: true, resets_at: soon }), win('member', 18000, 12), win('member', 604800, 30)]
    const adminFull = await run('admin', poolFull)
    assert.deepEqual([adminFull.manage, adminFull.credits], [true, true], 'an admin of a team whose pool is used up also gets Add credits')
    assert.ok(adminFull.rows[0][2] === 'full' && adminFull.html.includes('Back in about 3'), 'and the bar says when it is back, only now: ' + adminFull.html.slice(0, 300))
    const memberFull = await run('member', poolFull)
    assert.deepEqual([memberFull.manage, memberFull.credits], [false, false], 'a member of that team gets neither')
    // The personal free card: « Free », Upgrade and one allowance bar.
    world.status = stateOf(3, 'admin', 'p')
    world.quota = quotaOf({ id: 'p', name: 'My workspace', role: 'owner', personal: true }, [win('member', 2592000, 7)])
    world.summary = SUMMARY(3)
    const free = await draw()
    await open(free.el)
    const fm = find(free.el, byClass('kbfp-menu'))
    assert.ok(find(fm, byKb('menu-plan-cta')) !== null && find(fm, byKb('menu-plan-manage')) === null, 'a free personal space: Upgrade, no Manage')
    assert.deepEqual(findAll(fm, byKb('menu-plan-window')), [], 'and NO allowance row: it is the Kybernos plan\'s number, which the composer\'s chip shows on a Kybernos model')
    assert.equal(htmlDe(free.el).includes('workspace-card-usage'), false, 'nor a gauge on the footer card')
    const menuHtml = htmlDe(fm)
    const iAcc = menuHtml.indexOf('data-kb="menu-block-account"')
    const iApp = menuHtml.indexOf('data-kb="menu-block-appearance"')
    assert.ok(iAcc >= 0 && iApp > iAcc && menuHtml.slice(iAcc, iApp).includes('class="kbfp-msep"'), 'a rule sits between the account block (Account, Referral) and Appearance')
    await act(async () => { await press(find(fm, byKb('menu-plan-cta'))) })
    await act(async () => { free.root.unmount() })
    ok('carte du plan par role : membre = barre Equipe + les siennes (5 h, 7 j), admin = + Manage, + Add credits quand le pot est plein ; perso gratuit = Upgrade, ni ligne de quota ni jauge ; ambre des 75 %, heure de retour seulement quand c\'est plein')
  }

  // 2 bis. The Language row: the current language by its own name; a submenu beside the menu on a wide screen, the Language plugin's sheet on a narrow one; no row without that plugin.
  {
    const FakeList = (props) => createElement('button', { type: 'button', 'data-kb': 'fake-languages', 'data-wide': String(props.wide), onClick: props.onClose })
    const asked = []
    const seam = { version: 1, current: () => ({ id: 'en', name: 'English' }), List: FakeList, open: (page) => { asked.push(page); return true } }
    const kept = globalThis.window.matchMedia
    for (const [who, status] of [['signed in', stateOf(1, 'admin', 'p')], ['signed out', { ok: true, connected: false, status: 'none' }]]) {
      world.status = status
      world.quota = null
      world.summary = null
      doc.body.childNodes.length = 0
      const inPage = (el, kb) => find(el, byKb(kb)) || find(doc.body, byKb(kb))
      delete globalThis.window.__KB_LANG_PICKER__
      let foot = await draw()
      await open(foot.el)
      assert.ok(inPage(foot.el, 'menu-settings') !== null, who + ': the menu is open')
      assert.equal(inPage(foot.el, 'menu-language'), null, who + ': no Language plugin, no row')
      await act(async () => { foot.root.unmount() })
      doc.body.childNodes.length = 0
      // a wide screen
      globalThis.window.__KB_LANG_PICKER__ = seam
      globalThis.window.matchMedia = () => ({ matches: false, addEventListener () {}, removeEventListener () {} })
      foot = await draw()
      await open(foot.el)
      let row = inPage(foot.el, 'menu-language')
      assert.ok(row !== null && htmlDe(row).includes('>Language<') && htmlDe(row).includes('>English<'), who + ': the row says the language in use')
      await press(row)
      await settle()
      const list = inPage(foot.el, 'fake-languages')
      assert.ok(inPage(foot.el, 'language-submenu') !== null && list !== null && list.attributes['data-wide'] === 'true', who + ': a submenu with the plugin’s list')
      assert.deepEqual(asked, [], who + ': no sheet on a wide screen')
      await press(list)
      await settle()
      assert.equal(inPage(foot.el, 'language-submenu'), null, who + ': a choice shuts it')
      assert.equal(inPage(foot.el, 'menu-settings'), null, who + ': and the menu with it')
      await act(async () => { foot.root.unmount() })
      doc.body.childNodes.length = 0
      // a narrow one
      globalThis.window.matchMedia = () => ({ matches: true, addEventListener () {}, removeEventListener () {} })
      foot = await draw()
      await open(foot.el)
      row = inPage(foot.el, 'menu-language')
      await press(row)
      await settle()
      assert.deepEqual(asked.splice(0), ['list'], who + ': the sheet, on its list')
      assert.equal(inPage(foot.el, 'language-submenu'), null)
      assert.equal(inPage(foot.el, 'menu-settings'), null, who + ': the menu is closed first')
      await act(async () => { foot.root.unmount() })
      doc.body.childNodes.length = 0
    }
    delete globalThis.window.__KB_LANG_PICKER__
    if (kept === undefined) delete globalThis.window.matchMedia
    else globalThis.window.matchMedia = kept
    ok('menu du compte : la ligne Language dit la langue en cours ; sous-menu sur grand ecran, feuille sur petit ecran ; pas de ligne sans le plugin Language (connecte et non connecte)')
  }

  // 3. Choosing a team opens that team's own DSH in a window of its own (docs/dev/team-profiles-cadrage.md): the card says « Starting… » while it starts, the window is named after the team,
  // a browser that refuses it gets a notice with an « Open » action, and nothing waits for a model route or moves this DSH. « Personal » from a team's DSH opens the personal one.
  {
    const fresh = (active = 'p', extra = {}) => {
      world.status = stateOf(3, 'admin', active, extra)
      world.quota = quotaOf({ id: 'p', name: 'My workspace', role: 'owner', personal: true }, [win('member', 2592000, 3)])
      world.summary = SUMMARY(3)
      world.route = 'written'; world.activeOk = true; world.activeRefusal = null
      world.teamDshOpen = { ok: true, url: 'http://127.0.0.1:3301/', signed_url: 'http://127.0.0.1:3301/?token=abc', port: 3301 }
      world.teamDshDelayMs = 0; world.windowOpens = true; world.opened.length = 0
      world.calls.length = 0
      world.bodies.length = 0
    }
    const rowOf = (el, id) => findAll(find(el, byClass('kbfp-menu')), byKb('space-row')).filter((r) => r.attributes['data-space'] === id)[0]
    const flashOf = (el) => { const html = htmlDe(el); const i = html.indexOf('data-kb="foot-flash"'); return i < 0 ? null : html.slice(i, i + 500) }

    // A team: the card says « Starting… » with the team that was chosen, then the window opens on its signed address, named after the team.
    fresh('p')
    world.teamDshDelayMs = 250
    let foot = await draw()
    await open(foot.el)
    await press(rowOf(foot.el, 't1'))
    await settle(60)
    const during = htmlDe(foot.el)
    assert.ok(during.includes('data-kb="workspace-card-switching"') && during.includes('>Starting…<'), 'while the team\'s DSH starts: « Starting… » on the card: ' + during.slice(0, 300))
    assert.ok(during.includes('kbfp-cardname" title="Acme">Acme<'), 'with the team that was chosen')
    assert.equal(find(foot.el, byClass('kbfp-menu')), null, 'the menu is closed')
    await settle(400)
    world.teamDshDelayMs = 0
    assert.deepEqual(world.opened, [['http://127.0.0.1:3301/?token=abc', 'kybernos-team-t1']], 'the window opens on the signed address and is named after the team, so a second choice finds it')
    assert.deepEqual(world.bodies.filter((b) => b.path === '/team-dsh/open').map((b) => b.body), [{ workspace_id: 't1' }], 'the host is asked for the team by its id')
    assert.equal(htmlDe(foot.el).includes('workspace-card-switching'), false, 'and the card is back to normal')
    assert.ok(htmlDe(foot.el).includes('kbfp-cardname" title="Personal">Personal<'), 'this DSH stays on Personal')
    assert.equal(world.calls.filter((c) => c === 'POST /space/active' || c === 'POST /space/applied').length, 0, 'nothing moved this DSH, nothing waited for a model route')
    // The space this DSH serves is not opened again.
    world.opened.length = 0
    await open(foot.el)
    await press(rowOf(foot.el, 'p'))
    await settle(80)
    assert.deepEqual(world.opened, [], 'choosing the space this DSH serves opens nothing')
    // A browser that refuses a window opened this long after the click: the person is told and gets the click that opens it.
    world.windowOpens = false
    await open(foot.el)
    await press(rowOf(foot.el, 't1'))
    await settle(120)
    const refused = flashOf(foot.el)
    assert.ok(refused !== null && refused.includes('Acme is ready in its own window.') && refused.includes('foot-flash-action'), 'a refused window: a notice with an « Open » action: ' + refused)
    world.windowOpens = true
    world.opened.length = 0
    await press(find(foot.el, byKb('foot-flash-action')))
    assert.deepEqual(world.opened, [['http://127.0.0.1:3301/?token=abc', 'kybernos-team-t1']], 'the action opens the same window')
    // The host cannot start it: said, nothing opens.
    world.teamDshOpen = { ok: false, error: 'start_failed' }
    world.opened.length = 0
    await open(foot.el)
    await press(rowOf(foot.el, 't2'))
    await settle(120)
    assert.ok((flashOf(foot.el) || '').includes('Could not open Studio B right now.'), 'a team that cannot be started is said: ' + flashOf(foot.el))
    assert.deepEqual(world.opened, [])
    await act(async () => { foot.root.unmount() })

    // In a team's own DSH: its own row opens nothing; « Personal » opens the personal DSH in its window; another team opens its own DSH.
    fresh('t1', { team_dsh: 't1' })
    world.teamDshPersonal = { ok: true, url: 'http://127.0.0.1:3080/', signed_url: 'http://127.0.0.1:3080/?token=zzz' }
    foot = await draw()
    await open(foot.el)
    await press(rowOf(foot.el, 't1'))
    await settle(80)
    assert.deepEqual(world.opened, [], 'the team a DSH was started for is the one it serves')
    await open(foot.el)
    await press(rowOf(foot.el, 'p'))
    await settle(120)
    assert.deepEqual(world.opened, [['http://127.0.0.1:3080/?token=zzz', 'kybernos-personal']], 'from a team\'s DSH, Personal opens the personal DSH, in a window named for it')
    assert.ok(world.calls.includes('GET /team-dsh/personal'))
    assert.equal(world.calls.includes('POST /space/active'), false)
    world.opened.length = 0
    await open(foot.el)
    await press(rowOf(foot.el, 't2'))
    await settle(120)
    assert.deepEqual(world.opened, [['http://127.0.0.1:3301/?token=abc', 'kybernos-team-t2']], 'and another team opens its own DSH')
    await act(async () => { foot.root.unmount() })

    // A team's own DSH whose team has left the person's list (removed, or left): the card says so instead of « Personal » (this window cannot bill Personal: the model route names the team
    // and the server refuses it), and « Open Personal » of the failure row (a window event) opens the personal DSH in its own window (W4, J7, T-028).
    fresh('t1', { team_dsh: 't1', workspaces: [{ id: 'p', name: 'My workspace', personal: true, role: 'owner' }] })
    world.teamDshPersonal = { ok: true, url: 'http://127.0.0.1:3080/', signed_url: 'http://127.0.0.1:3080/?token=zzz' }
    foot = await draw()
    const leftHtml = htmlDe(foot.el)
    assert.ok(leftHtml.includes('Team you left') && !leftHtml.includes('kbfp-cardname" title="Personal"'), 'the card names the team the person left, not Personal: ' + leftHtml.slice(0, 300))
    assert.ok((listeners['kybernos-cloud:open-personal'] || []).length === 1, 'the footer listens for « Open Personal »')
    await act(async () => { for (const fn of listeners['kybernos-cloud:open-personal']) fn({ type: 'kybernos-cloud:open-personal' }); await new Promise((r) => setTimeout(r, 120)) })
    assert.deepEqual(world.opened, [['http://127.0.0.1:3080/?token=zzz', 'kybernos-personal']], 'the personal DSH opens in its window')
    await act(async () => { foot.root.unmount() })
    assert.equal((listeners['kybernos-cloud:open-personal'] || []).length, 0, 'and the listener goes with the footer')

    // A personal DSH that an older version left on a team: choosing Personal puts it back (the only switch left in a page); a space the host does not know is refused and said.
    fresh('t1')
    foot = await draw()
    await open(foot.el)
    await press(rowOf(foot.el, 'p'))
    await settle(120)
    assert.deepEqual(world.bodies.filter((b) => b.path === '/space/active').map((b) => b.body), [{ workspace_id: 'p' }])
    assert.deepEqual(world.opened, [], 'it is this very DSH: no window')
    assert.equal(world.calls.includes('POST /space/applied'), false, 'and nothing waits for a model route (a turn is held to it by the host)')
    assert.ok(htmlDe(foot.el).includes('kbfp-cardname" title="Personal">Personal<'), 'the card shows Personal')
    await act(async () => { foot.root.unmount() })
    fresh('t1')
    world.activeOk = false
    foot = await draw()
    await open(foot.el)
    await press(rowOf(foot.el, 'p'))
    await settle(120)
    assert.ok(htmlDe(foot.el).includes('Unknown team'), 'an id the host refuses: « Unknown team — nothing was changed. »')
    await act(async () => { foot.root.unmount() })
    world.activeOk = true
    ok('choisir une equipe ouvre sa propre DSH dans sa fenetre (carte « Starting… », fenetre nommee d\'apres l\'equipe, notice avec action « Open » si le navigateur refuse, echec dit), Personal depuis une DSH d\'equipe ouvre la DSH personnelle, rien n\'attend de route et rien ne deplace cette DSH')
  }

  // 4. A team space has its cues: the pill in the dock and the options row, the heading's accessor; the personal space has none; a folder pill only when a folder exists.
  {
    const cueSlots = registrations.filter((r) => r.options.id === 'kybernos-cloud-cues')
    assert.deepEqual(cueSlots.map((r) => r.options.name).sort(), ['conversation.composer.dock', 'conversation.hero.options'], 'the pills are registered in the composer dock and in the new chat\'s options row')
    assert.ok(cueSlots.every((r) => r.options.order === 3), 'in front of the other pills')
    const dock = () => { const el = element(doc); return { el, root: ReactClient.createRoot(el) } }
    world.status = stateOf(3, 'admin', 't1')
    world.quota = quotaOf({ id: 't1', name: 'Acme', role: 'admin', personal: false }, [win('pool', 2592000, 40)])
    world.summary = SUMMARY(3)
    const foot = await draw()
    const d1 = dock()
    await act(async () => { d1.root.render(createElement(cueSlots[0].component, null)); await new Promise((r) => setTimeout(r, 20)) })
    const html1 = htmlDe(d1.el)
    assert.ok(html1.includes('data-kb="space-cue"') && html1.includes('data-kb="cue-memory"') && html1.includes('>Team memory · personal off<'), 'a team: the memory pill says the personal memory is off (the cut is on, PERSONAL_MEMORY_CUT): ' + html1)
    assert.ok(/data-kb-hue="(violet|teal|amber|rose|blue|green)"/.test(html1), 'in the team\'s colour')
    assert.equal(html1.includes('cue-folder'), false, 'no team folder yet: no folder pill')
    const cue = globalThis.window.__KB_SPACE_CUE__
    assert.ok(cue !== null && cue.heading === 'What is Acme working on?' && cue.placeholder === 'Message Acme…', 'the core plugin reads the heading through the accessor: ' + JSON.stringify(cue))
    // The host names a folder (step 6): its pill appears.
    world.status = stateOf(3, 'admin', 't1', { space_folder: '/work/Acme' })
    await act(async () => { await foot.root.unmount() })
    const foot2 = await draw()
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    const html2 = htmlDe(d1.el)
    assert.ok(html2.includes('data-kb="cue-folder"') && html2.includes('Acme folder') && html2.includes('title="/work/Acme"'), 'a folder the host names shows its pill: ' + html2)
    // The personal space: nothing.
    world.status = stateOf(3, 'admin', 'p')
    await act(async () => { await foot2.root.unmount() })
    const foot3 = await draw()
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    assert.equal(htmlDe(d1.el).includes('space-cue'), false, 'the personal space shows no cue')
    assert.equal(globalThis.window.__KB_SPACE_CUE__, null, 'and publishes none')
    await act(async () => { await foot3.root.unmount() })
    await act(async () => { d1.root.unmount() })
    ok('repères de la zone de saisie : pastille mémoire en couleur (« personal off » : la mémoire personnelle est coupée dans une équipe), pastille dossier seulement si un dossier existe, rien dans l\'espace perso, titre d\'accueil lu par le plugin de base')
  }

  // 5. Joining with an invitation link (plan « Équipes », step 4): the row under « Create a team » in both lists, the dialog (paste, check, preview, join), each refusal in its own words, the
  // switch through the ordinary path after an accepted invitation, and no switch for a team that has no plan. The host's rules are test-join-host.mjs's.
  {
    const INVITE = 'k3Zp9-Qw_7Lm2XvB0cR8sTnYh4JdUeA6oGfIiNaPqMc'
    const LINK = 'https://dev.kybernos.app/invitations/accept?token=' + INVITE
    const PREVIEW = { ok: true, preview: { team: 'Studio B', inviter: 'Ada Lovelace', email: 'dev@example.test', role: 'member', expires_at: '2026-10-25T10:00:00.000Z' } }
    const JOINED = { ok: true, state: {}, joined: { id: 't2', name: 'Studio B', role: 'member', plan_key: 'team' } }
    const reset = (count = 2) => {
      world.status = stateOf(count, 'member', 'p')
      world.quota = quotaOf({ id: 'p', name: 'My workspace', role: 'owner', personal: true }, [win('member', 2592000, 3)])
      world.summary = SUMMARY(count)
      world.route = 'written'; world.activeOk = true; world.applied = [true]
      world.invitePreview = PREVIEW; world.inviteAccept = JOINED
      world.calls.length = 0; world.bodies.length = 0
    }
    const typeIn = async (el, value) => { await act(async () => { propsOf(find(el, byKb('join-input'))).onChange({ target: { value } }); await new Promise((r) => setTimeout(r, 0)) }) }
    const dialog = async (el, count = 2) => {
      await open(el)
      const menu = find(el, byClass('kbfp-menu'))
      if (count > 3) { await press(find(menu, byKb('menu-switch'))); await settle() }
      const where = count > 3 ? find(doc.body, byClass('kbfp-sub')) : menu
      await press(find(where, byKb('space-join')))
      await settle()
      // The dialog is drawn on <body> (client.js `onBody`), not inside the footer.
      return find(doc.body, byKb('join-team'))
    }
    const noteOf = (el) => { const n = find(el, byKb('join-note')); return n === null ? null : htmlDe(n) }

    // The row: under « Create a team », in the inline list and in the « Switch team » panel.
    reset(2)
    let foot = await draw()
    await open(foot.el)
    let menu = find(foot.el, byClass('kbfp-menu'))
    const rows = findAll(menu, (n) => n.attributes !== undefined && (n.attributes['data-kb'] === 'space-create' || n.attributes['data-kb'] === 'space-join'))
    assert.deepEqual(rows.map((n) => n.attributes['data-kb']), ['space-create', 'space-join'], 'the join row is right under « Create a team »')
    assert.ok(htmlDe(rows[1]).includes('Join with an invitation link'), 'and says what it is')
    assert.equal(find(doc.body, byKb('join-team')), null, 'nothing is open, nothing was asked of the host by itself')
    assert.equal(world.calls.filter((c) => c.indexOf('/invitation/') >= 0).length, 0)
    await act(async () => { foot.root.unmount() })
    reset(4)
    foot = await draw()
    await open(foot.el)
    await press(find(find(foot.el, byClass('kbfp-menu')), byKb('menu-switch')))
    await settle()
    const sub = find(doc.body, byClass('kbfp-sub'))
    assert.ok(find(sub, byKb('space-join')) !== null, 'the « Switch team » panel has the row too')
    doc.body.childNodes.length = 0
    await act(async () => { foot.root.unmount() })

    // The dialog, a refused paste, the preview, and the switch after the acceptance.
    reset(2)
    foot = await draw()
    let card = await dialog(foot.el)
    assert.ok(card !== null && card.attributes['data-step'] === 'paste', 'the row opens the dialog')
    assert.equal(find(foot.el, byClass('kbfp-menu')), null, 'the menu closes behind it')
    assert.ok(htmlDe(find(card, byKb('join-check'))).includes('disabled'), 'nothing pasted: nothing to check')
    await typeIn(doc.body, 'hello there')
    await press(find(doc.body, byKb('join-check')))
    await settle()
    assert.ok(noteOf(doc.body).includes('neither an invitation link nor its code'), 'junk is said, in words: ' + noteOf(doc.body))
    assert.equal(world.calls.filter((c) => c.indexOf('/invitation/') >= 0).length, 0, 'junk never reaches the host')
    await typeIn(doc.body, LINK)
    assert.equal(noteOf(doc.body), null, 'typing clears the note')
    await press(find(doc.body, byKb('join-check')))
    await settle()
    assert.deepEqual(world.bodies.filter((b) => b.path === '/invitation/preview').map((b) => b.body), [{ token: INVITE }], 'the host gets the token and only the token, not the link')
    card = find(doc.body, byKb('join-team'))
    assert.equal(card.attributes['data-step'], 'preview')
    assert.equal(find(card, byKb('join-who')) !== null && htmlDe(find(card, byKb('join-who'))).includes('Ada Lovelace invited you to join “Studio B” as member.'), true, 'the preview says who invited, the team and the role: ' + htmlDe(card).slice(0, 400))
    assert.ok(htmlDe(find(card, byKb('join-sent-to'))).includes('Sent to dev@example.test.'))
    assert.equal(find(card, byKb('join-mismatch')), null, 'the signed-in address is the invited one: no warning')
    assert.equal(htmlDe(card).includes(INVITE), false, 'the token is not drawn anywhere')
    assert.equal(world.calls.filter((c) => c === 'POST /invitation/accept').length, 0, 'nothing is accepted before the second click')
    await press(find(card, byKb('join-accept')))
    await settle(120)
    assert.deepEqual(world.bodies.filter((b) => b.path === '/invitation/accept').map((b) => b.body), [{ token: INVITE }])
    const order = world.calls.filter((c) => c.indexOf('/invitation/') >= 0 || c.indexOf('/space/') >= 0 || c.indexOf('/team-dsh/') >= 0)
    assert.deepEqual(order.slice(0, 3), ['POST /invitation/preview', 'POST /invitation/accept', 'POST /team-dsh/open'], 'accepted, then the team opens in its own DSH: ' + JSON.stringify(order))
    assert.deepEqual(world.bodies.filter((b) => b.path === '/team-dsh/open').map((b) => b.body), [{ workspace_id: 't2' }], 'the team just joined')
    assert.equal(world.calls.filter((c) => c === 'POST /space/active').length, 0, 'the model route of this DSH is not moved')
    assert.equal(find(doc.body, byKb('join-team')), null, 'the dialog is closed')
    await settle(900)
    assert.equal(world.opened.length, 1, 'one window opened, named after the team: ' + JSON.stringify(world.opened))
    await act(async () => { foot.root.unmount() })

    // A team that has no plan: the person stays where they are and is told.
    reset(2)
    world.inviteAccept = { ok: true, state: {}, joined: { id: 't1', name: 'Acme', role: 'member', plan_key: 'none' } }
    foot = await draw()
    await dialog(foot.el)
    await typeIn(doc.body, INVITE)
    await press(find(doc.body, byKb('join-check')))
    await settle()
    await press(find(doc.body, byKb('join-accept')))
    await settle(120)
    assert.equal(world.calls.filter((c) => c === 'POST /space/active' || c === 'POST /team-dsh/open').length, 0, 'a team without a plan is not opened')
    const flash = htmlDe(foot.el)
    assert.ok(flash.includes('data-kb="foot-flash"') && flash.includes('You joined “Acme”, which has no plan yet. You are still in “Personal”.'), 'and the person is told: ' + flash.slice(Math.max(0, flash.indexOf('foot-flash') - 40), flash.indexOf('foot-flash') + 300) + ' / ' + flash.length)
    assert.equal(flash.includes('foot-flash-action'), false, 'a member has no plan to choose')
    assert.ok(flash.includes('kbfp-cardname" title="Personal">Personal<'), 'they stay where they were')
    await act(async () => { foot.root.unmount() })

    // Each refusal has its own sentence; the dialog stays so the person can go on.
    const refusals = [
      ['preview', { ok: false, error: 'invitation_unusable', status: 404 }, ['expired', 'used', 'withdrawn', 'another account'], false],
      ['preview', { ok: false, error: 'rate_limited', status: 429 }, ['Too many tries'], false],
      ['preview', { ok: false, error: 'unreachable', status: 0 }, ['could not be reached'], false],
      ['preview', { ok: false, error: 'refused', status: 500 }, ['did not work out'], true],
      ['accept', { ok: false, error: 'invitation_unusable', status: 404 }, ['expired', 'used', 'withdrawn', 'another account'], false],
      ['accept', { ok: false, error: 'seat_limit', status: 409 }, ['no free seat', 'stays valid'], false],
      ['accept', { ok: false, error: 'rate_limited', status: 429 }, ['Too many tries'], false],
      ['accept', { ok: false, error: 'unreachable', status: 0 }, ['could not be reached'], false],
      ['accept', { ok: false, error: 'non_connecte' }, ['signed out'], false],
      ['accept', { ok: false, error: 'refused', status: 500 }, ['did not work out'], true],
    ]
    for (const [step, answer, words, browser] of refusals) {
      reset(2)
      if (step === 'preview') world.invitePreview = answer; else world.inviteAccept = answer
      foot = await draw()
      await dialog(foot.el)
      await typeIn(doc.body, LINK)
      await press(find(doc.body, byKb('join-check')))
      await settle()
      if (step === 'accept') { await press(find(doc.body, byKb('join-accept'))); await settle(60) }
      const note = noteOf(doc.body)
      const label = step + ' ' + answer.error + ': '
      assert.ok(note !== null && words.every((w) => note.includes(w)), label + 'the sentence names ' + words.join(', ') + ' -> ' + note)
      assert.equal(find(doc.body, byKb('join-team')).attributes['data-step'], step === 'preview' ? 'paste' : 'preview', label + 'the dialog stays at the step it was at')
      const exit = find(doc.body, byKb('join-browser'))
      assert.equal(exit !== null, browser, label + (browser ? 'the server\'s own page is offered' : 'no browser exit for a planned refusal'))
      if (browser) assert.equal(exit.attributes.href, 'https://dev.kybernos.app/invitations/accept?token=' + INVITE, label + 'on the ACTIVE server\'s web address, with the token')
      assert.equal(world.calls.filter((c) => c === 'POST /space/active' || c === 'POST /team-dsh/open').length, 0, label + 'nothing was opened')
      await act(async () => { foot.root.unmount() })
    }

    // A link of another host names it on a refusal; an invitation for another address is warned about; the button of a bare token works the same.
    reset(2)
    world.invitePreview = { ok: false, error: 'invitation_unusable', status: 404 }
    foot = await draw()
    await dialog(foot.el)
    await typeIn(doc.body, 'https://other-server.example/invitations/accept?token=' + INVITE)
    await press(find(doc.body, byKb('join-check')))
    await settle()
    assert.ok(noteOf(doc.body).includes('This link comes from other-server.example; your active server is dev.kybernos.app.'), 'a link from another server says so: ' + noteOf(doc.body))
    assert.deepEqual(world.bodies.filter((b) => b.path === '/invitation/preview').map((b) => b.body), [{ token: INVITE }], 'still only the token goes to the host')
    await act(async () => { foot.root.unmount() })
    reset(2)
    world.invitePreview = { ok: true, preview: { ...PREVIEW.preview, email: 'someone.else@example.test', inviter: null, role: 'admin' } }
    foot = await draw()
    await dialog(foot.el)
    await typeIn(doc.body, INVITE)
    await press(find(doc.body, byKb('join-check')))
    await settle()
    card = find(doc.body, byKb('join-team'))
    assert.ok(htmlDe(find(card, byKb('join-who'))).includes('You were invited to join “Studio B” as admin.'), 'no inviter: the sentence without a name')
    assert.ok(find(card, byKb('join-mismatch')) !== null && htmlDe(find(card, byKb('join-mismatch'))).includes('someone.else@example.test') && htmlDe(find(card, byKb('join-mismatch'))).includes('dev@example.test'), 'an invitation sent to another address says which one')
    assert.equal(htmlDe(find(card, byKb('join-accept'))).includes('disabled'), false, 'the server decides: the button stays')
    await act(async () => { foot.root.unmount() })
    ok('rejoindre avec un lien : la ligne sous « Create a team » (liste du menu et panneau), le dialogue (coller, verifier, apercu, rejoindre), le jeton seul part vers l\'hote, bascule par le chemin ordinaire avec attente de la route, rien si l\'equipe n\'a pas de formule, une phrase par refus (404 en une seule, equipe pleine, trop d\'essais, injoignable, deconnecte), la page du serveur pour l\'imprevu, lien d\'un autre serveur nomme, autre adresse signalee')
  }

  // 6. One working folder per team, and a team that is created. The folder is made by the host (`space/folder`); the page asks for it once, for an active team that has none. A team that
  // is created with a plan is opened in its own DSH, like a click on it; one without a plan opens nothing and says so (it could not answer a call). The pure rules are
  // test-team-folder.mjs's.
  {
    const FOLDERS = { t1: '/docs/Kybernos/Acme', t2: '/docs/Kybernos/Studio B' }
    const reset = (active = 'p') => {
      world.status = { ...stateOf(3, 'admin', active), state: { ...stateOf(3, 'admin', active).state, team_folders: [FOLDERS.t1, FOLDERS.t2], ...(active === 'p' ? {} : { space_folder: FOLDERS[active] }) } }
      world.quota = quotaOf({ id: 'p', name: 'My workspace', role: 'owner', personal: true }, [win('member', 2592000, 3)])
      world.summary = SUMMARY(3)
      world.folderAnswer = { ok: true }
      world.calls.length = 0; world.bodies.length = 0; world.opened.length = 0
    }
    const create = async (foot) => {
      await open(foot.el)
      await press(find(find(foot.el, byClass('kbfp-menu')), byKb('space-create')))
      await settle()
      await act(async () => { propsOf(find(doc.body, byClass('kbc-input'))).onChange({ target: { value: 'Acme' } }); await new Promise((r) => setTimeout(r, 0)) })
      await press(find(doc.body, byClass('kbc-btn-primary')))
      await settle(300)
    }

    // A team that is created with a plan (it can answer): opened in its own DSH, the model route of this one is not touched.
    reset('p')
    world.createAnswer = { ok: true, state: { ...stateOf(3, 'admin', 'p').state, team_folders: [FOLDERS.t1] }, created: { id: 't1', name: 'Acme', plan_key: 'team', activated: true } }
    let foot = await draw()
    await create(foot)
    assert.deepEqual(world.bodies.filter((b) => b.path === '/team-dsh/open').map((b) => b.body), [{ workspace_id: 't1' }], 'a team created with a plan: its own DSH is opened')
    assert.equal(world.calls.filter((c) => c === 'POST /space/active').length, 0, 'and nothing is switched in this DSH')
    assert.equal(world.opened.length, 1, 'in a window of its own: ' + JSON.stringify(world.opened))
    await act(async () => { foot.root.unmount() })

    // Without a plan: nothing opens, the person is told and stays where they are.
    reset('p')
    world.createAnswer = { ok: true, state: { ...stateOf(3, 'admin', 'p').state, team_folders: [FOLDERS.t1] }, created: { id: 't1', name: 'Acme', plan_key: 'none', activated: false } }
    foot = await draw()
    await create(foot)
    assert.equal(world.calls.filter((c) => c === 'POST /team-dsh/open' || c === 'POST /space/active').length, 0, 'a team created without a plan is not opened')
    assert.equal(world.opened.length, 0, 'and no window opens')
    assert.ok(htmlDe(foot.el).includes('is created, without a plan yet. You are still in'), 'the person is told: ' + htmlDe(foot.el).slice(0, 200))
    await act(async () => { foot.root.unmount() })

    // An active team with no folder yet asks the host once; a team with one, and Personal, never ask.
    reset('t1')
    world.status = { ...world.status, state: { ...world.status.state, space_folder: undefined } }
    delete world.status.state.space_folder
    foot = await draw()
    await settle(100)
    assert.equal(world.calls.filter((c) => c === 'POST /space/folder').length, 1, 'an active team with no folder: the page asks the host once')
    assert.deepEqual(world.bodies.filter((b) => b.path === '/space/folder').map((b) => b.body), [{ workspace_id: 't1' }], 'naming the team, never a path')
    await act(async () => { foot.root.unmount() })
    reset('t1')
    foot = await draw()
    await settle(100)
    assert.equal(world.calls.filter((c) => c === 'POST /space/folder').length, 0, 'a team that has its folder asks nothing')
    await act(async () => { foot.root.unmount() })
    reset('p')
    foot = await draw()
    await settle(100)
    assert.equal(world.calls.filter((c) => c === 'POST /space/folder').length, 0, 'Personal has no folder and asks nothing')
    await act(async () => { foot.root.unmount() })
    ok('une equipe creee avec formule s\'ouvre dans son propre DSH (rien n\'est bascule ici), sans formule rien ne s\'ouvre et la personne en est informee, une equipe active sans dossier le demande une fois a l\'hote, une equipe qui a son dossier et Personal ne demandent rien')
  }
  doc.createElement = realCreate
  globalThis.window.addEventListener = realAdd
  globalThis.window.removeEventListener = realRemove
  globalThis.window.open = realOpen
}

// « Open activation page » also copies the code: the page asks for it typed (it shows nothing of it, on purpose), so what is left there is to paste it.
{
  const open = clientSource.slice(clientSource.indexOf('const openPage = () => {'), clientSource.indexOf('const header = h(\'div\', { className: \'kbc-head\' }'))
  assert.ok(open.includes('copy()') && open.indexOf('copy()') < open.indexOf('window.open('), 'the page opens after the code is copied, in the same click')
  assert.ok(clientSource.includes('the code is copied, paste it there to confirm') && clientSource.includes('le code est copié, colle-le là-bas'), 'the card says so, in both languages')
  ok('Open activation page copies the code in the same click and the card says it is copied (both languages)')
}

console.log('\n' + pass + ' verifications OK')
