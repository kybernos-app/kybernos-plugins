// Signed out, the sidebar footer has no account menu to carry the "Update available" line, and the card at launch comes once per version
// and session (then "Later" hides it for a day). The reminder that must not go away lives in the footer itself, in both signed-out
// layouts, and opens the same dialog as the menu line of a signed-in user.
//   node packages/kybernos-cloud/test-footer-update.mjs
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'client.js'), 'utf8')
let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + detail))
  if (!ok) failed += 1
}
const bloc = (from, to) => { const a = source.indexOf(from); const b = source.indexOf(to, a + 1); return a < 0 || b < 0 ? '' : source.slice(a, b) }

console.log('the footer keeps the reminder')
const pied = bloc('const [majInfo, setMajInfo] = React.useState', "ctx.effect(() => styles.insert(CLOUD_CSS), 'kybernos-cloud: styles')")
check('the footer reads the whole signal (which version), not only that something is available', /const \[majInfo, setMajInfo\] = React\.useState\(\(\) => lireMaj\(\)\)/.test(pied) && /const majDispo = majInfo !== null/.test(pied))
check('it follows the kybernos:update event of the maintenance bundle', /addEventListener\('kybernos:update', sur\)/.test(pied) && /removeEventListener\('kybernos:update', sur\)/.test(pied))
check('the line is absent when there is no update', /const ligneMaj = majInfo === null \? null : h\('button'/.test(pied))
check('it opens the same dialog as the menu line (kybernos:menu:update)', /ouvrirMaj = \(\) => \{ try \{ window\.dispatchEvent\(new Event\('kybernos:menu:update'\)\)/.test(pied) && /onClick: ouvrirMaj/.test(pied))
// One layout serves « signed out » and « pairing » (the gear opens the same menu in both): it carries the reminder for both.
check('the signed-out and pairing layout carries it', /const pairing = phase === 'pairing'[\s\S]*?corps = h\('div', \{ className: 'kbf-off' \},\s*ligneMaj,/.test(pied))
check('and it is the only « kbf-off » layout (no second copy to forget it in)', (pied.match(/className: 'kbf-off'/g) || []).length === 1)
check('it says "Update available" and the version, with the engine named when it is the engine', /t\('menuUpdate'\)/.test(pied) && /majInfo\.kind === 'moteur' \? 'Kybernos ' : ''/.test(pied))
check('the signed-in menu line and the tile dot are still there', /entree\('update', h\(UpdateIcon/.test(source) && /'data-update': majDispo === true \? 'true' : undefined/.test(source))
const both = (k) => new RegExp("menuUpdate: '[^']+'").test(source) && source.split("menuUpdate: '").length === 3
check('the words exist in French and in English', both())

console.log('the look')
const css = source.split('\n').filter((l) => l.startsWith('.kbf-maj') || /^\[class\*="collapsed"\] \.kbf-maj/.test(l))
check('the styles exist, with a collapsed-rail variant', css.length >= 6 && css.some((l) => /collapsed/.test(l)), String(css.length))
check('no colour but the amber the update dot already uses (#f5a524), and design tokens for the rest', css.every((l) => (l.match(/#[0-9a-fA-F]{3,8}\b/g) || []).every((c) => c.toLowerCase() === '#f5a524')) && !css.some((l) => /rgba?\(/.test(l)))

console.log('the menu line carries the button (owner, 2026-12-03: « one button next to Update available »)')
// Only where one click can do the whole update (the maintenance bundle says so with `mode`): a laptop the Suite updates, the engine fix, a cloud computer. On a development
// checkout or an unpacked archive no button can, so the line stays as it was (the version) and the dialog explains.
const unClic = /const majUnClic = (\(m\) => [^\n]+)\n/.exec(source)
check('a pure rule says when the line carries a button', unClic !== null)
if (unClic !== null) {
  const f = new Function('return ' + unClic[1])()
  check('suite, moteur, ordinateur and promu (a promoted copy): a button', ['suite', 'moteur', 'ordinateur', 'promu'].every((mode) => f({ mode }) === true))
  check('git, archive, heberge, nothing, an old signal without a mode: no button', ['git', 'archive', 'heberge', null, undefined, 'other'].every((mode) => f({ mode }) === false) && f(null) === false && f(undefined) === false && f({}) === false)
}
const ligne = bloc("entree('update', h(UpdateIcon", "h('div', { className: 'kbfp-msep' })")
check('the menu line passes the button label, and drops the version it replaces', /pill: majUnClic\(maj\) \? t\('menuUpdateGo'\) : undefined/.test(ligne) && /tail: majUnClic\(maj\) \? undefined : /.test(ligne), ligne.slice(0, 200))
check('the pill is a span inside the line (a button never holds a button) and the line still opens the dialog', /opts\.pill === 'string' \? h\('span', \{ className: 'kbfp-mpill' \}, opts\.pill\)/.test(source) && /\(\) => envoyer\('update'\)/.test(ligne))
check('the label exists in French and in English', source.split("menuUpdateGo: '").length === 3)
const pille = source.split('\n').filter((l) => l.startsWith('.kbfp-mpill'))
check('the pill is styled with tokens and the update amber only', pille.length >= 1 && pille.every((l) => (l.match(/#[0-9a-fA-F]{3,8}\b/g) || []).every((c) => c.toLowerCase() === '#f5a524')) && !pille.some((l) => /rgba?\(/.test(l)), String(pille.length))

console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)
